/*
 * efr_companion_miki.js — 探索同行者「みき」(系統B: 探索だけ一緒に)
 *
 * きりあの訂正 (2026-12-23): みきは裏で自分のEFRを自律プレイし (系統A)、
 * 探索だけきりあと一緒にやる。本モジュールはその同行の入口。
 *
 * 層の区別 (重要):
 * - 判断回路は教師足場の試作。みき自身の増分は0。
 * - みき本体が判断できるようになったら setDecider(fn) で差し替える。
 *   decider(observation, candidates) -> candidateId | {id, confidence}
 *   候補には予測 (被ダメージ/戦利品/与ダメージ) と確信度が付く。
 * - きりあのセーブは壊さない: 追加は save.companionMiki (任意フィールド)
 *   のみ。旧セーブは ensureSave() で既定値を補い、旧コードは未知
 *   フィールドを無視する。みきの回収品は専用ポーチに入り、脱出成功時に
 *   バッグへ入る分だけ移る (入らない分は置いていく)。
 *
 * 既存挙動への介入は最小: game.js 側のフックは
 * prepareRaid / update / draw / onExtract / onFail / snapshot の6点だけ。
 * 敵AIの aggroTarget ("pet"/player) には触らない。みきへの被ダメージは
 * 専用タイマー (enemy.mikiHitTimer) で、プレイヤーへの攻撃を奪わない。
 */
(function () {
  "use strict";
  const root = typeof window !== "undefined" ? window : globalThis;
  const G = () => root.EFRGame;

  const PARAMS = Object.freeze({
    maxHp: 80,
    radius: 13,
    speed: 172,
    catchUpSpeed: 235,
    catchUpDistance: 520,
    followDistance: 54,
    decisionInterval: 0.5,
    reflectWindow: 2.0,
    attackRange: 48,
    attackCooldown: 0.9,
    attackDamageMin: 9,
    attackDamageMax: 14,
    senseRange: 320,
    collectRange: 240,
    pouchCapacity: 6,
    retreatHpRatio: 0.35,
    reviveSeconds: 15,
    reviveHpRatio: 0.4,
    enemyHitRange: 42,
    enemyHitCooldown: 0.8,
    enemyHitMultiplier: 0.7
  });

  const KIND_LABEL = {
    follow: "追従",
    attack: "攻撃",
    retreat: "撤退",
    collect: "回収"
  };

  /* ---------- セーブ (任意フィールド、移行は既定値補完のみ) ---------- */
  function defaultSave() {
    return {
      enabled: true,
      stats: {
        raids: 0, extracts: 0, downs: 0,
        damageDealt: 0, damageTaken: 0,
        lootCount: 0, lootValue: 0,
        decisions: 0, predictionHits: 0, predictionMae: 0
      },
      lastRaid: null
    };
  }
  function ensureSave(save) {
    if (!save || typeof save !== "object") return defaultSave();
    if (!save.companionMiki || typeof save.companionMiki !== "object") {
      save.companionMiki = defaultSave();
    }
    const cm = save.companionMiki;
    if (typeof cm.enabled !== "boolean") cm.enabled = true;
    const d = defaultSave().stats;
    if (!cm.stats || typeof cm.stats !== "object") cm.stats = { ...d };
    for (const k of Object.keys(d)) {
      if (!Number.isFinite(Number(cm.stats[k]))) cm.stats[k] = d[k];
    }
    if (!("lastRaid" in cm)) cm.lastRaid = null;
    return cm;
  }
  // 2人探索 (きりあ 2026-12-23): みきがプレイヤーの時はビービーが同行し、
  // ビービーがプレイヤーの時はみきが同行する。きりあの時はみきが同行。
  // 性格: ビービーは戦士寄り (近接・前衛)、みきは魔法使い寄り (遠距離)。
  function companionPersona() {
    const profile = G()?.profile;
    if (profile === "miki") return { id: "beebe", name: "ビービー",
      style: "戦士寄り", attackRange: 48, damageScale: 1.3,
      followDistance: 40, attackScoreScale: 1.4 };
    return { id: "miki", name: "みき", style: "魔法使い寄り",
      attackRange: 140, damageScale: 0.85, followDistance: 90,
      attackScoreScale: 0.8 };
  }
  function enabled() {
    const g = G();
    if (!g || !g.save) return true;
    return ensureSave(g.save).enabled;
  }

  /* ---------- 状態 ---------- */
  let state = null;      // 同行者本体 (レイド内のみ)
  let metrics = null;    // レイド内測定
  let learner = freshLearner();
  let decider = null;    // みき本体の判断差し替え口
  let hudEl = null, toggleEl = null;

  function freshLearner() {
    // kind別の予測バイアスと残差sigma。反省で更新する教師足場。
    const kinds = {};
    for (const k of Object.keys(KIND_LABEL)) kinds[k] = { bias: 0, sigma: 6, n: 0 };
    return { kinds };
  }
  function freshMetrics() {
    return {
      startedAt: Date.now(), aliveSeconds: 0, downs: 0, revives: 0,
      damageDealt: 0, damageTaken: 0, kills: 0,
      lootCount: 0, lootValue: 0, retreats: 0,
      decisions: 0, reflections: 0, predictionHits: 0, predictionAbsErr: 0,
      byKind: { follow: 0, attack: 0, retreat: 0, collect: 0 }
    };
  }

  /* ---------- 観測と候補 (純粋関数: スモークで検証する) ----------
   * obs: { self:{x,y,hp,maxHp}, player:{x,y,hp,maxHp,facingX,facingY},
   *        enemies:[{id,x,y,hp,maxHp,alerted,contactDamage}],
   *        items:[{id,x,y,name,value}], pouchFree }
   * candidate: { id, kind, label, targetX, targetY, enemyId?, itemId?,
   *              predicted:{damageTaken, damageDealt, lootValue},
   *              confidence, score }
   */
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function buildCandidates(obs, learn) {
    const self = obs.self, player = obs.player;
    const hpRatio = self.hp / Math.max(1, self.maxHp);
    const enemies = (obs.enemies || []).filter(e => e.hp > 0);
    const near = enemies
      .map(e => ({ e, d: dist(self, e), dp: dist(player, e) }))
      .filter(v => v.d <= PARAMS.senseRange)
      .sort((a, b) => a.d - b.d);
    const threat = near.reduce((s, v) =>
      s + (v.e.alerted ? 1 : 0.35) * Math.max(0, 1 - v.d / PARAMS.senseRange), 0);
    const out = [];

    const push = (c) => {
      const L = (learn || learner).kinds[c.kind];
      c.predicted.damageTaken = Math.max(0, c.predicted.damageTaken + L.bias);
      c.confidence = Math.max(0.15, Math.min(0.95,
        1 / (1 + L.sigma / 10) - (c.kind === "attack" ? threat * 0.08 : 0)));
      // 得点: 戦利品と与ダメージを益、被ダメージを損として数える。
      // HPが低いほど被ダメージの重みが増える (生存優先)。
      const hurtWeight = 2.2 + (1 - hpRatio) * 4;
      const danger = hpRatio < PARAMS.retreatHpRatio;
      c.score = c.predicted.lootValue * (danger ? 0.08 : 0.6)
        + c.predicted.damageDealt * (danger ? 0.25 : 1.1) *
          companionPersona().attackScoreScale
        - c.predicted.damageTaken * hurtWeight
        + (c.kind === "follow" ? 2 : 0)
        + (c.kind === "retreat" && danger ? 22 : 0);
      out.push(c);
    };

    // 追従: プレイヤーの斜め後ろ
    const fx = player.facingX || 1, fy = player.facingY || 0;
    push({
      id: "follow", kind: "follow", label: KIND_LABEL.follow,
      targetX: player.x - fx * companionPersona().followDistance - fy * 26,
      targetY: player.y - fy * companionPersona().followDistance + fx * 26,
      predicted: { damageTaken: threat * 3, damageDealt: 0, lootValue: 0 }
    });

    // 攻撃: 近い順に最大3体。弱った敵・プレイヤーを狙う敵を優先気味に予測する
    for (const v of near.slice(0, 3)) {
      const dps = (PARAMS.attackDamageMin + PARAMS.attackDamageMax) / 2
        / PARAMS.attackCooldown;
      const windowSec = PARAMS.reflectWindow;
      const dealt = Math.min(v.e.hp, dps * companionPersona().damageScale *
        windowSec * (v.d > companionPersona().attackRange ? 0.55 : 1));
      const taken = (Number(v.e.contactDamage) || 8) * PARAMS.enemyHitMultiplier
        * (windowSec / PARAMS.enemyHitCooldown)
        * (v.e.alerted ? 0.75 : 0.3)
        * (v.dp < v.d ? 0.45 : 1);
      push({
        id: "attack:" + v.e.id, kind: "attack",
        label: KIND_LABEL.attack, enemyId: v.e.id,
        targetX: v.e.x, targetY: v.e.y,
        predicted: { damageTaken: taken, damageDealt: dealt, lootValue: 0 }
      });
    }

    // 撤退: 最寄りの敵から離れ、プレイヤーの反対側へ
    if (near.length) {
      const v = near[0];
      const ax = self.x - v.e.x, ay = self.y - v.e.y;
      const len = Math.hypot(ax, ay) || 1;
      push({
        id: "retreat", kind: "retreat", label: KIND_LABEL.retreat,
        targetX: player.x + (ax / len) * 90,
        targetY: player.y + (ay / len) * 90,
        predicted: { damageTaken: threat * 1.2, damageDealt: 0, lootValue: 0 }
      });
    }

    // 回収: ポーチに空きがある時、近い地面アイテム最大2件
    if ((obs.pouchFree ?? PARAMS.pouchCapacity) > 0) {
      const items = (obs.items || [])
        .map(it => ({ it, d: dist(self, it) }))
        .filter(v => v.d <= PARAMS.collectRange)
        .sort((a, b) => (b.it.value || 0) - (a.it.value || 0) || a.d - b.d)
        .slice(0, 2);
      for (const v of items) {
        push({
          id: "collect:" + v.it.id, kind: "collect",
          label: KIND_LABEL.collect, itemId: v.it.id,
          targetX: v.it.x, targetY: v.it.y,
          predicted: {
            damageTaken: threat * 2.5, damageDealt: 0,
            lootValue: Number(v.it.value) || 10
          }
        });
      }
    }
    return out;
  }

  function chooseCandidate(candidates, obs) {
    if (!candidates.length) return null;
    if (decider) {
      try {
        const r = decider(obs, candidates);
        const id = typeof r === "string" ? r : r && r.id;
        const hit = candidates.find(c => c.id === id);
        if (hit) {
          if (r && Number.isFinite(r.confidence)) hit.confidence = r.confidence;
          hit.decidedBy = "miki";
          return hit;
        }
      } catch (e) { /* みき側の失敗で探索を止めない。足場へ戻る */ }
    }
    const best = candidates.reduce((a, b) => (b.score > a.score ? b : a));
    best.decidedBy = "scaffold";
    return best;
  }

  // 反省: 予測被ダメージと実測の差で kind別バイアス/sigma を更新する
  function reflect(learn, kind, predictedTaken, actualTaken) {
    const L = learn.kinds[kind];
    if (!L) return { err: 0, hit: false };
    const err = actualTaken - predictedTaken;
    L.n += 1;
    L.bias += err * 0.18;
    L.sigma = Math.max(1.5, L.sigma * 0.85 + Math.abs(err) * 0.15);
    return { err, hit: Math.abs(err) <= Math.max(5, L.sigma) };
  }

  /* ---------- レイド内駆動 ---------- */
  function prepareRaid() {
    const g = G();
    if (!g || !enabled()) { state = null; metrics = null; renderHud(); return; }
    const p = g.player;
    state = {
      x: p.x - 40, y: p.y + 30, r: PARAMS.radius,
      hp: PARAMS.maxHp, maxHp: PARAMS.maxHp,
      facingX: 1, facingY: 0, downed: false, reviveTimer: 0,
      attackTimer: 0, decisionTimer: 0, intent: null,
      pending: null, pouch: [], swingPulse: 0, hitPulse: 0
    };
    if (g.blocked && g.blocked(state)) { state.x = p.x; state.y = p.y + 34; }
    metrics = freshMetrics();
    learner = freshLearner();
    renderHud();
  }

  function observation() {
    const g = G();
    return {
      self: { x: state.x, y: state.y, hp: state.hp, maxHp: state.maxHp },
      player: {
        x: g.player.x, y: g.player.y, hp: g.player.hp,
        maxHp: g.player.maxHp || 100,
        facingX: g.player.facingX, facingY: g.player.facingY
      },
      enemies: (g.enemies || [])
        .filter(e => !e.dead && e.hp > 0)
        .map((e, i) => ({
          id: e.__mikiId ?? (e.__mikiId = "e" + i + "-" + Math.round(e.x) + "-" + Math.round(e.y)),
          x: e.x, y: e.y, hp: e.hp, maxHp: e.maxHp,
          alerted: !!e.alerted, contactDamage: e.contactDamage
        })),
      items: (g.items || [])
        .filter(it => !it.taken)
        .map((it, i) => ({
          id: it.__mikiId ?? (it.__mikiId = "i" + i + "-" + (it.name || "?")),
          x: it.x, y: it.y, name: it.name,
          value: Number(it.value) || (Number(it.rarity) || 1) * 30
        })),
      pouchFree: PARAMS.pouchCapacity - state.pouch.length
    };
  }

  function decide() {
    const obs = observation();
    const candidates = buildCandidates(obs, learner);
    const chosen = chooseCandidate(candidates, obs);
    if (!chosen) return;
    state.intent = chosen;
    // 反省ウィンドウ (2秒) は判断間隔 (0.5秒) より長いので、
    // 開いている間は上書きしない。閉じてから次の判断で開く。
    if (!state.pending) {
      state.pending = {
        kind: chosen.kind,
        predictedTaken: chosen.predicted.damageTaken,
        hpAtStart: state.hp, until: PARAMS.reflectWindow
      };
    }
    metrics.decisions += 1;
    metrics.byKind[chosen.kind] += 1;
    if (chosen.kind === "retreat") metrics.retreats += 1;
    renderHud();
  }

  function moveToward(tx, ty, dt, speed) {
    const g = G();
    const dx = tx - state.x, dy = ty - state.y;
    const d = Math.hypot(dx, dy);
    if (d < 4) return d;
    state.facingX = dx / d; state.facingY = dy / d;
    const step = Math.min(d, speed * dt);
    const nx = state.x + (dx / d) * step;
    const ny = state.y + (dy / d) * step;
    const blocked = g.blocked ? (x, y) => g.blocked({ x, y, r: state.r }) : () => false;
    if (!blocked(nx, ny)) { state.x = nx; state.y = ny; }
    else if (!blocked(nx, state.y)) state.x = nx;
    else if (!blocked(state.x, ny)) state.y = ny;
    return d;
  }

  function update(dt) {
    const g = G();
    if (!g || !g.running || !state || !enabled()) return;
    state.swingPulse = Math.max(0, state.swingPulse - dt * 5);
    state.hitPulse = Math.max(0, state.hitPulse - dt * 6);
    state.attackTimer = Math.max(0, state.attackTimer - dt);

    if (state.downed) {
      state.reviveTimer -= dt;
      if (state.reviveTimer <= 0) {
        state.downed = false;
        state.hp = Math.round(state.maxHp * PARAMS.reviveHpRatio);
        state.x = g.player.x - 36; state.y = g.player.y + 28;
        metrics.revives += 1;
        g.logMessage?.(companionPersona().name + "が起き上がった");
        renderHud();
      }
      return;
    }
    metrics.aliveSeconds += dt;

    // 反省ウィンドウの締め
    if (state.pending) {
      state.pending.until -= dt;
      if (state.pending.until <= 0) {
        const actual = Math.max(0, state.pending.hpAtStart - state.hp);
        const r = reflect(learner, state.pending.kind,
          state.pending.predictedTaken, actual);
        metrics.reflections += 1;
        metrics.predictionAbsErr += Math.abs(r.err);
        if (r.hit) metrics.predictionHits += 1;
        state.pending = null;
      }
    }

    state.decisionTimer -= dt;
    if (state.decisionTimer <= 0) {
      state.decisionTimer = PARAMS.decisionInterval;
      decide();
    }
    const intent = state.intent;
    if (!intent) return;

    const distToPlayer = Math.hypot(g.player.x - state.x, g.player.y - state.y);
    if (distToPlayer > PARAMS.catchUpDistance) {
      state.x = g.player.x - 40; state.y = g.player.y + 30;
      return;
    }
    const speed = distToPlayer > 190 ? PARAMS.catchUpSpeed : PARAMS.speed;

    if (intent.kind === "attack") {
      const enemy = (g.enemies || []).find(e => e.__mikiId === intent.enemyId && !e.dead && e.hp > 0);
      if (!enemy) { state.decisionTimer = 0; return; }
      const d = Math.hypot(enemy.x - state.x, enemy.y - state.y);
      if (d > companionPersona().attackRange) moveToward(enemy.x, enemy.y, dt, speed);
      else if (state.attackTimer <= 0) {
        state.attackTimer = PARAMS.attackCooldown;
        state.swingPulse = 1;
        state.facingX = (enemy.x - state.x) / (d || 1);
        state.facingY = (enemy.y - state.y) / (d || 1);
        const dmg = (PARAMS.attackDamageMin
          + Math.random() * (PARAMS.attackDamageMax - PARAMS.attackDamageMin)) *
          companionPersona().damageScale;
        const res = g.resolveEnemyDamage
          ? g.resolveEnemyDamage(enemy, dmg, {})
          : { applied: 0, killed: false };
        metrics.damageDealt += res.applied || 0;
        if (res.killed || enemy.hp <= 0) metrics.kills += 1;
        g.emitNoise?.(state.x, state.y, 60, "miki-attack");
      }
    } else if (intent.kind === "collect") {
      const item = (g.items || []).find(it => it.__mikiId === intent.itemId && !it.taken);
      if (!item) { state.decisionTimer = 0; return; }
      const d = moveToward(item.x, item.y, dt, speed);
      if (d < 26 && state.pouch.length < PARAMS.pouchCapacity) {
        item.taken = true;
        const { x, y, taken, buildingId, __mikiId, ...loot } = item;
        state.pouch.push(loot);
        metrics.lootCount += 1;
        metrics.lootValue += Number(item.value) || (Number(item.rarity) || 1) * 30;
        g.logMessage?.(companionPersona().name + "が「" + (item.name || "アイテム") + "」を拾った");
        state.decisionTimer = 0;
        renderHud();
      }
    } else {
      moveToward(intent.targetX, intent.targetY, dt, speed);
    }

    // 被ダメージ: 敵がみきに近く、プレイヤーより近い時だけ。専用タイマーで
    // プレイヤーへの攻撃 (meleeDamageTimer) は奪わない。
    for (const e of g.enemies || []) {
      if (e.dead || e.hp <= 0 || !e.alerted) continue;
      e.mikiHitTimer = Math.max(0, (Number(e.mikiHitTimer) || 0) - dt);
      const dSelf = Math.hypot(e.x - state.x, e.y - state.y);
      if (dSelf > PARAMS.enemyHitRange || e.mikiHitTimer > 0) continue;
      const dPlayer = Math.hypot(e.x - g.player.x, e.y - g.player.y);
      if (dPlayer < dSelf) continue;
      e.mikiHitTimer = PARAMS.enemyHitCooldown;
      const dmg = Math.round((Number(e.contactDamage) || 8) * PARAMS.enemyHitMultiplier);
      state.hp -= dmg;
      state.hitPulse = 1;
      metrics.damageTaken += dmg;
      if (state.hp <= 0) {
        state.hp = 0; state.downed = true;
        state.reviveTimer = PARAMS.reviveSeconds;
        metrics.downs += 1;
        g.logMessage?.(companionPersona().name + "が倒れた…少しで起き上がる");
        renderHud();
        break;
      }
      renderHud();
    }
  }

  /* ---------- 描画 (game.js draw() のワールド変換の中で呼ばれる) ---------- */
  function draw() {
    const g = G();
    if (!g || !g.ctx || !state || !enabled()) return;
    const ctx = g.ctx, s = state;
    ctx.save();
    ctx.translate(s.x, s.y);
    // 影
    ctx.fillStyle = "rgba(0,0,0,.30)";
    ctx.beginPath(); ctx.ellipse(0, 12, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
    const bob = s.downed ? 0 : Math.sin(performance.now() * 0.008) * 1.5;
    ctx.translate(0, bob);
    if (s.downed) ctx.rotate(Math.PI / 2.4);
    // 体 (空色、博物館の着替えがあればその色) と羊毛の頭
    const outfit = window.EFRMuseum?.equippedOutfit?.(
      g.save, companionPersona().id);
    ctx.fillStyle = s.hitPulse > 0.4 ? "#ffb3b3"
      : (outfit?.primary || "#8ecdf0");
    ctx.beginPath(); ctx.arc(0, 2, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#eef7ff";
    for (const [ox, oy, r] of [[-7, -8, 6], [0, -11, 7], [7, -8, 6], [-3, -6, 6], [4, -6, 6]]) {
      ctx.beginPath(); ctx.arc(ox, oy, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#f6d9c8";
    ctx.beginPath(); ctx.arc(0, -4, 5.5, 0, Math.PI * 2); ctx.fill();
    if (outfit) {
      ctx.fillStyle = outfit.accent;
      ctx.fillRect(-7, -15, 14, 3.5);
      ctx.fillStyle = outfit.secondary;
      ctx.fillRect(-8, 8, 16, 3);
      if (outfit.decorated) {
        ctx.strokeStyle = outfit.accent;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.fillStyle = "#333";
    ctx.beginPath(); ctx.arc(-2 + s.facingX * 1.6, -4.5, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(2 + s.facingX * 1.6, -4.5, 1.1, 0, Math.PI * 2); ctx.fill();
    // 攻撃の振り
    if (s.swingPulse > 0) {
      ctx.strokeStyle = "rgba(255,240,180," + (s.swingPulse * 0.9) + ")";
      ctx.lineWidth = 3;
      ctx.beginPath();
      const a = Math.atan2(s.facingY, s.facingX);
      ctx.arc(0, 0, 26, a - 0.8 * s.swingPulse, a + 0.8 * (1 - s.swingPulse));
      ctx.stroke();
    }
    ctx.restore();
    // 名前・HP・意図
    ctx.save();
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(0,0,0,.55)";
    const label = companionPersona().name + (s.downed ? " (ダウン)" :
      s.intent ? "・" + s.intent.label : "");
    const w = ctx.measureText(label).width + 10;
    ctx.beginPath(); ctx.roundRect(s.x - w / 2, s.y - 34, w, 15, 7); ctx.fill();
    ctx.fillStyle = "#dff2ff";
    ctx.fillText(label, s.x, s.y - 23);
    ctx.fillStyle = "rgba(0,0,0,.55)";
    ctx.fillRect(s.x - 15, s.y - 18, 30, 4);
    ctx.fillStyle = s.hp / s.maxHp < PARAMS.retreatHpRatio ? "#ff8a7a" : "#8fe3a8";
    ctx.fillRect(s.x - 15, s.y - 18, 30 * Math.max(0, s.hp / s.maxHp), 4);
    ctx.restore();
  }

  /* ---------- HUD (タッチ完結: トグル+状態チップ) ---------- */
  function mountHud() {
    if (typeof document === "undefined" || hudEl) return;
    const hud = document.querySelector("#raidPanel .hud");
    if (!hud) return;
    toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.id = "mikiCompanionToggle";
    toggleEl.style.cssText =
      "min-height:44px;padding:6px 12px;border-radius:10px;border:1px solid #6fb6dd;" +
      "background:rgba(20,40,60,.85);color:#dff2ff;font-weight:700;touch-action:manipulation";
    toggleEl.addEventListener("click", () => {
      const g = G();
      const cm = ensureSave(g.save);
      cm.enabled = !cm.enabled;
      g.persist?.();
      if (!cm.enabled) { state = null; }
      else if (g.running && !state) prepareRaid();
      renderHud();
    });
    hudEl = document.createElement("span");
    hudEl.id = "mikiCompanionStatus";
    hudEl.style.cssText =
      "color:#dff2ff;font-size:12px;white-space:nowrap;align-self:center;" +
      "background:rgba(20,40,60,.75);border-radius:8px;padding:4px 8px";
    hud.appendChild(toggleEl);
    hud.appendChild(hudEl);
    renderHud();
  }
  function renderHud() {
    if (typeof document === "undefined") return;
    if (!hudEl) mountHud();
    if (!hudEl) return;
    const on = enabled();
    toggleEl.textContent = "みき同行 " + (on ? "ON" : "OFF");
    if (!on) { hudEl.textContent = ""; return; }
    if (!state) { hudEl.textContent = "探索で一緒に行くよ"; return; }
    hudEl.textContent =
      "みき" + Math.ceil(state.hp) +
      (state.downed ? " ダウン" : state.intent ? " " + state.intent.label : "") +
      " 袋" + state.pouch.length;
  }

  /* ---------- 終了・スナップショット ---------- */
  function settle(success) {
    const g = G();
    if (!g || !metrics) { state = null; metrics = null; renderHud(); return; }
    const cm = ensureSave(g.save);
    let transferred = 0, leftBehind = 0;
    if (success && state) {
      for (const item of state.pouch) {
        const ok = g.addToBackpack ? g.addToBackpack(item) : false;
        if (ok) transferred += 1; else leftBehind += 1;
      }
      if (transferred) g.logMessage?.("みきのポーチから" + transferred + "個受け取った");
      if (leftBehind) g.logMessage?.("バッグに入らず、みきの回収品" + leftBehind + "個を置いてきた");
    }
    const mae = metrics.reflections
      ? metrics.predictionAbsErr / metrics.reflections : 0;
    const summary = {
      success: !!success, at: Date.now(),
      aliveSeconds: Math.round(metrics.aliveSeconds),
      downs: metrics.downs, revives: metrics.revives,
      damageDealt: Math.round(metrics.damageDealt),
      damageTaken: metrics.damageTaken, kills: metrics.kills,
      lootCount: metrics.lootCount, lootValue: metrics.lootValue,
      lootTransferred: transferred, lootLeftBehind: leftBehind,
      retreats: metrics.retreats, decisions: metrics.decisions,
      byKind: { ...metrics.byKind },
      predictionHits: metrics.predictionHits,
      reflections: metrics.reflections,
      predictionHitRate: metrics.reflections
        ? +(metrics.predictionHits / metrics.reflections).toFixed(3) : 0,
      predictionMae: +mae.toFixed(2),
      decidedBy: decider ? "miki" : "scaffold"
    };
    cm.stats.raids += 1;
    if (success) cm.stats.extracts += 1;
    cm.stats.downs += summary.downs;
    cm.stats.damageDealt += summary.damageDealt;
    cm.stats.damageTaken += summary.damageTaken;
    cm.stats.lootCount += transferred;
    cm.stats.lootValue += success ? summary.lootValue : 0;
    cm.stats.decisions += summary.decisions;
    cm.stats.predictionHits += summary.predictionHits;
    cm.lastRaid = summary;
    state = null; metrics = null;
    renderHud();
    return summary;
  }
  function snapshotRaidState() {
    if (!state) return null;
    return {
      x: state.x, y: state.y, hp: state.hp, downed: state.downed,
      pouch: state.pouch, metrics
    };
  }
  function restoreRaidState(snap) {
    if (!snap || !enabled()) return;
    prepareRaid();
    if (!state) return;
    state.x = snap.x; state.y = snap.y;
    state.hp = Math.max(0, Math.min(state.maxHp, Number(snap.hp) || state.maxHp));
    state.downed = !!snap.downed;
    if (state.downed) state.reviveTimer = PARAMS.reviveSeconds;
    state.pouch = Array.isArray(snap.pouch) ? snap.pouch : [];
    if (snap.metrics) metrics = { ...freshMetrics(), ...snap.metrics };
    renderHud();
  }

  root.EFRCompanionMiki = {
    PARAMS, KIND_LABEL, companionPersona,
    prepareRaid, update, draw,
    onExtract: () => settle(true),
    onFail: () => settle(false),
    snapshotRaidState, restoreRaidState,
    ensureSave, defaultSave,
    buildCandidates, chooseCandidate, reflect, freshLearner,
    // みき本体の判断差し替え口 (系統Aの彼女がここへ接続する)
    setDecider(fn) { decider = typeof fn === "function" ? fn : null; },
    get state() { return state; },
    get metrics() { return metrics; },
    get learner() { return learner; },
    mountHud, renderHud
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.EFRCompanionMiki;
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mountHud);
    } else mountHud();
  }
})();
