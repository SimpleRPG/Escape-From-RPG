/*
 * efr_miki_autonomous.js — みき裏自律プレイ (系統A) の実ゲーム配線
 *
 * きりあの指示 (2026-12-23): みきがプレイヤーとして遊び出す。
 * 職業選択から始め、裏で自分のEFRセーブを自律プレイし
 * (探索/採取/依頼/庭/装備/クラフト、予測→行動→反省)、探索は
 * きりあと一緒にやる同行者 (系統B = efr_companion_miki.js) と接続する。
 * 禁止 (きりあ 2026-12-23): 市場で買ってクラフトして市場で売る裁定は
 * しない。市場買い/市場出品は行動候補に入れず、測定の純資産にも
 * 出品価値を数えない。
 *
 * セーブ分離 (絶対条件):
 * - このモジュールは ?profile=miki で開いたページでしか動かない。
 *   game.js がそのときだけセーブキーを "efr:miki:save:v1" に切り替え、
 *   きりあの "efr-save" は読みも書きもしない (persist も同キー)。
 * - profile が miki でなければ step/run/start は何もせず拒否する。
 *   市場・クラフト等の実APIは全て現在の save (=みきのセーブ) に対して
 *   働くため、誤ってきりあのページで呼んでも実APIに到達しない。
 * - 学習状態はみきのセーブ内 save.mikiAutonomous (任意フィールド) のみ。
 *
 * 層の区別: 判断回路は教師足場。みき自身の増分は0。
 * setDecider(fn) でみき本体へ差し替え可 (同行者と同じ口)。
 * decider(observation, candidates) -> candidateId | {id, confidence}
 *
 * 候補は実APIのみ: EFRBaseCore.enqueueCraft/upgradeFacility、
 * EFRGarden.harvest/waterAll/advanceTime、EFRCommissions.acceptOffer/
 * deliver、EFRGame.start (探索開始)。市場APIは候補に使わない。
 */
(function () {
  "use strict";
  const root = typeof window !== "undefined" ? window : globalThis;
  const G = () => root.EFRGame;
  const B = () => root.EFRBaseCore;
  const M = () => root.EFRMarket;
  const GD = () => root.EFRGarden;
  const C = () => root.EFRCommissions;

  const MIKI_SAVE_KEY = "efr:miki:save:v1";
  const HISTORY_CAP = 200;
  // 職業候補 (efr_magic.js CLASS と同じ10職)。足場スコアは
  // 自給・探索適性・拠点ループ・消耗品非依存の4軸 (各0-5)。
  // みき本体の decider が居ればそちらの選択を優先し、足場は
  // 引退条件 (彼女の判断部品が職業選択を担う) 付きで分けて数える。
  const JOB_CANDIDATES = [
    { id: "melee", name: "戦士", starter: "ショートソード",
      scores: { selfSufficiency: 2, exploration: 4, baseLoop: 1, consumableIndependence: 5 },
      reason: "消耗品なしで戦えるが拠点で育てる要素が薄い" },
    { id: "gunner", name: "銃士", starter: "ハンドガン",
      scores: { selfSufficiency: 1, exploration: 4, baseLoop: 1, consumableIndependence: 1 },
      reason: "弾薬依存が強く自給しにくい" },
    { id: "rogue", name: "盗賊", starter: "狩猟弓",
      scores: { selfSufficiency: 3, exploration: 5, baseLoop: 2, consumableIndependence: 4 },
      reason: "探索と機動は最良だが拠点ループは弱い" },
    { id: "mage", name: "魔術師", starter: "ファイアの杖",
      scores: { selfSufficiency: 2, exploration: 4, baseLoop: 2, consumableIndependence: 3 },
      reason: "MP回復で戦えるが素材集めは探索頼み" },
    { id: "support", name: "支援", starter: "ヒールの杖",
      scores: { selfSufficiency: 2, exploration: 4, baseLoop: 2, consumableIndependence: 3 },
      reason: "一緒に探索する時の支援は強いが単独の自給は弱い" },
    { id: "alchemist", name: "錬金術師", starter: "火炎瓶",
      scores: { selfSufficiency: 3, exploration: 3, baseLoop: 4, consumableIndependence: 2 },
      reason: "クラフト中心で素材の自給が要る" },
    { id: "trainer", name: "ペット好き", starter: "ペットと一緒に出撃",
      scores: { selfSufficiency: 3, exploration: 5, baseLoop: 3, consumableIndependence: 3 },
      reason: "ペット連携は探索向きだが育成の手間がかかる" },
    { id: "farmer", name: "農家", starter: "スコップ・斧",
      scores: { selfSufficiency: 5, exploration: 3, baseLoop: 5, consumableIndependence: 5 },
      reason: "採取・栽培・品種改良で裏の拠点プレイが自給でき、探索でも採取が効く" },
    { id: "fisher", name: "釣り人", starter: "釣り竿",
      scores: { selfSufficiency: 4, exploration: 2, baseLoop: 4, consumableIndependence: 5 },
      reason: "食料自給は強いが探索の戦闘適性が低い" },
    { id: "cook", name: "料理人", starter: "包丁",
      scores: { selfSufficiency: 4, exploration: 2, baseLoop: 4, consumableIndependence: 4 },
      reason: "料理で回復を自給できるが材料は採取頼み" }
  ].map(j => ({ ...j,
    total: Object.values(j.scores).reduce((a, b) => a + b, 0) }));

  let decider = null;
  let stExplorations = 0;
  let explorePending = false;
  let raidLastPos = null;
  let raidStuck = 0;
  let timer = null;
  let errors = 0;

  function isMikiProfile() {
    const g = G();
    return !!g && g.profile === "miki" && g.saveKey === MIKI_SAVE_KEY;
  }

  function ensureState() {
    const g = G();
    if (!g || !g.save) return null;
    if (!g.save.mikiAutonomous || typeof g.save.mikiAutonomous !== "object") {
      g.save.mikiAutonomous = {
        version: 1, seeded: false, steps: 0, scored: 0, signHits: 0,
        absErr: 0, startWorth: null, startClockHours: null,
        kinds: {}, history: [], mix: {},
        player: { started: false, jobId: null, jobName: null,
          reason: null, confidence: null, decidedBy: null,
          candidates: [], explorations: 0 }
      };
    }
    const st = g.save.mikiAutonomous;
    if (!st.kinds || typeof st.kinds !== "object") st.kinds = {};
    if (!Array.isArray(st.history)) st.history = [];
    if (!st.mix || typeof st.mix !== "object") st.mix = {};
    if (!st.player || typeof st.player !== "object") {
      st.player = { started: false, jobId: null, jobName: null,
        reason: null, confidence: null, decidedBy: null,
        candidates: [], explorations: 0 };
    }
    return st;
  }

  // プレイヤーとして新規開始する。既に遊んでいるセーブは壊さず、
  // 現在の職業を記録だけする。職業選択は decider (みき本体) 優先、
  // 無ければ足場スコアで選ぶ (decidedBy で分けて数える)。
  function startAsPlayer() {
    if (!isMikiProfile()) {
      return { ok: false, refused: true,
        reason: "not miki profile (kiria save untouched)" };
    }
    const st = ensureState();
    const g = G();
    if (!st || !g?.save?.player) return { ok: false, reason: "no save" };
    if (st.player.started) return { ok: true, already: true, player: st.player };
    const ranked = [...JOB_CANDIDATES].sort((a, b) => b.total - a.total);
    let chosen = ranked[0];
    let decidedBy = "scaffold";
    let confidence = Math.round(
      (0.5 + (ranked[0].total - ranked[1].total) / (2 * ranked[0].total)) * 1000) / 1000;
    let reason = chosen.reason;
    if (g.save.player.introDone) {
      // 既存プレイ: 職業は変えず記録のみ。
      chosen = JOB_CANDIDATES.find(j => j.id === g.save.player.classId) || ranked[0];
      decidedBy = "existing";
      confidence = 1;
      reason = "既存セーブの職業をそのまま引き継ぐ";
    } else if (decider) {
      try {
        const picked = decider(
          { type: "job_choice", profile: "miki",
            note: "プレイヤーとして新規開始する職業を選ぶ" },
          JOB_CANDIDATES.map(({ id, name, starter, scores, total, reason: r }) =>
            ({ id, name, starter, scores, total, reason: r })));
        const id = typeof picked === "string" ? picked : picked?.id;
        const hit = JOB_CANDIDATES.find(j => j.id === id);
        if (hit) {
          chosen = hit;
          decidedBy = "miki";
          if (Number.isFinite(picked?.confidence)) confidence = picked.confidence;
          if (picked?.reason) reason = String(picked.reason);
        }
      } catch { errors++; }
    }
    if (!g.save.player.introDone) {
      const applied = root.EFRMagic?.chooseClass?.(chosen.id);
      if (!applied) {
        // EFRMagic 未読込時のフォールバック (初期装備は次回ロードで支給)。
        g.save.player.classId = chosen.id;
        g.save.player.introDone = true;
        delete g.save.player.introPending;
      }
    }
    st.player = {
      started: true, jobId: chosen.id, jobName: chosen.name,
      starter: chosen.starter, reason, confidence, decidedBy,
      candidates: ranked.map(j => ({ id: j.id, name: j.name, total: j.total })),
      explorations: 0
    };
    if (st.startWorth == null) {
      st.startWorth = worth();
      st.startClockHours = clockHours();
    }
    g.persist?.();
    return { ok: true, player: st.player };
  }

  function clockHours() {
    const h = Number(GD()?.clockHours?.());
    return Number.isFinite(h) ? h : Number(G()?.save?.base?.clockHours || 0);
  }
  function today() {
    const d = Number(M()?._test?.today?.());
    if (Number.isFinite(d)) return d;
    return Math.max(0, Math.trunc(
      Number(G()?.save?.base?.garden?.completedExpeditions || 0)));
  }

  // 純資産の近似: 現金 + 倉庫の店売り価値。市場出品の価値は
  // 裁定禁止のため数えない。
  function worth() {
    const g = G(), b = B();
    if (!g || !b) return 0;
    let v = Number(b.currency?.() || 0);
    for (const item of g.save.stash || []) {
      if (item && typeof item === "object") {
        v += Number(b.itemSellPrice?.(item) || 0);
      }
    }
    return v;
  }

  function kindState(st, kind) {
    if (!st.kinds[kind]) st.kinds[kind] = { bias: 0, sigma: 200, n: 0 };
    return st.kinds[kind];
  }

  /* ---------- 候補生成 (実APIの観測のみ、実行はしない) ---------- */
  function candidates() {
    const g = G(), b = B(), m = M(), gd = GD(), c = C();
    const out = [];
    if (!g || !b) return out;
    const cash = Number(b.currency?.() || 0);
    const day = today();

    // 市場買い・市場出品は裁定禁止のため候補に入れない。
    // クラフト: 素材が揃い、完成品の店売り価値が素材価値を上回るもの。
    const recipes = root.EFRContentExpansion?.EXTRA_RECIPES
      || root.EFRContentExpansion?.__recipes || [];
    const unlocked = g.save.research?.unlocked || {};
    for (const r of recipes) {
      if (!r || !r.name || !r.cost || typeof r.make !== "function") continue;
      if (r.researchable !== false && !unlocked[r.id]) continue;
      if (Number(b.facilityLevel?.(r.facility) ?? 0) < Number(r.level || 1)) {
        continue;
      }
      let inputValue = 0, ok = true;
      for (const [name, count] of Object.entries(r.cost)) {
        if (Number(b.materialCount?.(name) || 0) < count) { ok = false; break; }
        inputValue += Number(b.itemSellPrice?.(
          { name, kind: "material", amount: count }) || 0);
      }
      if (!ok) continue;
      let outputValue = 0;
      try {
        outputValue = Number(b.itemSellPrice?.(r.make()) || 0);
      } catch { continue; }
      const ev = outputValue - inputValue;
      if (ev <= 0) continue;
      const dur = Number(b.craftDurationForRecipe?.(r.name) || 1);
      out.push({
        id: "craft:" + r.name, kind: "craft", dur, ev,
        label: `クラフト ${r.name} (+${Math.round(ev)})`,
        act: () => b.enqueueCraft(r.name, 1)
      });
    }
    // 依頼: 納品できるもの / 受注 (納品系で素材が現実的なもの)。
    if (c?.getState) {
      const board = c.getState();
      for (const e of board?.active || []) {
        if (e.kind !== "delivery") continue;
        const held = Number(b.materialCount?.(e.materialName) || 0);
        if (held <= 0) continue;
        const completes = e.progress + held >= e.target;
        out.push({
          id: "commission_deliver:" + e.id, kind: "commission_deliver",
          dur: 0.25,
          ev: completes ? Number(e.rewardCredits || 0) : held,
          label: `依頼納品 ${e.label}`,
          act: () => c.deliver(e.id)
        });
      }
      if ((board?.active || []).length < 3) {
        for (const o of board?.offers || []) {
          if (o.kind !== "delivery") continue;
          out.push({
            id: "commission_accept:" + o.id, kind: "commission_accept",
            dur: 0.25, ev: Number(o.rewardCredits || 0) * 0.1,
            label: `依頼受注 ${o.label}`,
            act: () => c.acceptOffer(o.id)
          });
        }
      }
    }
    // 庭: 収穫できる畑 / 水やり。
    if (gd?.ensureBase) {
      const base = gd.ensureBase();
      for (const obj of base?.objects || []) {
        if (obj?.type !== "field" || !obj.crop) continue;
        const prog = gd.fieldProgress?.(obj, base);
        if (prog?.ready && !prog?.wilted) {
          out.push({
            id: `garden_harvest:${obj.x},${obj.y}`, kind: "garden_harvest",
            dur: 0.5, ev: 100, label: `収穫 (${obj.x},${obj.y})`,
            act: () => gd.harvest(obj.x, obj.y)
          });
        }
      }
    }
    // 庭: 水やり (作物がある畑)。
    if (gd?.waterAll && gd?.ensureBase) {
      const base = gd.ensureBase();
      const thirsty = (base?.objects || []).some(o => {
        if (o?.type !== "field" || !o.crop) return false;
        const prog = gd.fieldProgress?.(o, base);
        return prog && !prog.ready && !prog.wateredToday;
      });
      if (thirsty) {
        out.push({
          id: "garden_water", kind: "garden_water", dur: 0.5, ev: 60,
          label: "畑に水やり", act: () => gd.waterAll()
        });
      }
    }
    // 探索: 自分のセーブで出撃する (探索中は候補にしない)。
    if (!g.save.raidActive && !explorePending && typeof g.start === "function") {
      out.push({
        id: "explore_start", kind: "explore_start", dur: 2, ev: 300,
        label: "探索へ出撃",
        act: () => { stExplorations++; explorePending = true;
          g.start();
          setTimeout(() => { explorePending = false; }, 3000);
          return true; }
      });
    }
    // 戦利品の仕分け: 脱出後にバッグへ残った回収品を倉庫へ入れる
    // (プレイヤーが自分で仕分ける形。市場には出さない)。
    const loot = g.player?.loot || [];
    if (!g.save.raidActive && loot.length && b.addStashItem) {
      out.push({
        id: "loot_stash", kind: "loot_stash", dur: 0.25,
        ev: 1000 + loot.length * 20,
        label: `戦利品を倉庫へ仕分け (${loot.length}点)`,
        act: () => {
          let moved = 0;
          while (loot.length) {
            const item = loot.shift();
            if (item) { b.addStashItem(item); moved++; }
          }
          return moved > 0;
        }
      });
    }
    // 待つ: 時間を進めてクラフト完成・作物の成長を回す。
    out.push({
      id: "wait", kind: "wait", dur: 6, ev: 0,
      label: "待つ (6h)", act: () => true
    });
    return out;
  }

  function observe() {
    const g = G(), b = B();
    return {
      profile: g?.profile || null, saveKey: g?.saveKey || null,
      cash: Number(b?.currency?.() || 0), worth: Math.round(worth()),
      clockHours: clockHours(), day: today(),
      stashCount: (g?.save?.stash || []).length,
      listings: (g?.save?.base?.market?.listings || []).length,
      craftQueue: (b?.craftingQueue?.() || []).length,
      jobId: g?.save?.player?.classId || null,
      level: g?.save?.player?.level || 1,
      xp: g?.save?.player?.xp || 0,
      escapes: g?.save?.escapes || 0,
      raidActive: !!g?.save?.raidActive
    };
  }

  /* ---------- 1手: 予測→行動→反省 ---------- */
  function step() {
    if (!isMikiProfile()) {
      return { ok: false, refused: true,
        reason: "not miki profile (kiria save untouched)" };
    }
    const st = ensureState();
    if (!st) return { ok: false, refused: true, reason: "no save" };
    if (G()?.save?.raidActive) return raidTick();
    startAsPlayer();
    if (st.startWorth == null) {
      st.startWorth = worth();
      st.startClockHours = clockHours();
    }
    const cands = candidates();
    if (!cands.length) return { ok: false, reason: "no candidates" };
    for (const cand of cands) {
      const ks = kindState(st, cand.kind);
      cand.predicted = cand.ev + ks.bias;
      cand.confidence = 1 / (1 + ks.sigma / 500);
    }
    let chosen = null;
    if (decider) {
      try {
        const picked = decider({ type: "action_choice", ...observe() },
          cands.map(({ id, kind, label, ev, predicted, confidence }) =>
            ({ id, kind, label, ev, predicted, confidence })));
        const id = typeof picked === "string" ? picked : picked?.id;
        chosen = cands.find(cand => cand.id === id) || null;
      } catch { errors++; }
    }
    if (!chosen) {
      const epsilon = Math.max(0.05, 0.25 * Math.exp(-st.steps / 200));
      chosen = Math.random() < epsilon
        ? cands[Math.floor(Math.random() * cands.length)]
        : cands.reduce((a, cand) =>
            (cand.predicted > a.predicted ? cand : a), cands[0]);
    }
    const before = worth();
    let acted = false;
    try {
      acted = chosen.act() !== false;
    } catch { errors++; }
    // 行動の所要時間だけ実ゲームの時計を進める (市場日送り・完成を含む)。
    try { GD()?.advanceTime?.(chosen.dur); } catch { errors++; }
    const delta = worth() - before;
    // 反省: kind別バイアス/sigmaを実測誤差で更新。
    const ks = kindState(st, chosen.kind);
    const err = delta - chosen.predicted;
    // wait の delta は他行動の遅延結果 (市場売却等) なので bias に混ぜない。
    if (chosen.kind !== "wait") ks.bias += 0.1 * err;
    ks.sigma = Math.max(10, 0.9 * ks.sigma + 0.1 * Math.abs(err));
    ks.n++;
    st.steps++;
    st.scored++;
    st.absErr += Math.abs(err);
    if ((chosen.predicted > 0) === (delta > 0)) st.signHits++;
    st.mix[chosen.kind] = (st.mix[chosen.kind] || 0) + 1;
    if (chosen.kind === "explore_start") {
      st.player.explorations = (st.player.explorations || 0) + 1;
      st.player.raidTicks = 0;
    }
    st.history.push({
      step: st.steps, day: today(), action: chosen.label,
      predicted: Math.round(chosen.predicted),
      confidence: Math.round(chosen.confidence * 1000) / 1000,
      delta: Math.round(delta), acted,
      cash: Math.round(Number(B()?.currency?.() || 0)),
      worth: Math.round(worth())
    });
    if (st.history.length > HISTORY_CAP) {
      st.history.splice(0, st.history.length - HISTORY_CAP);
    }
    G()?.persist?.();
    return { ok: true, action: chosen.label, kind: chosen.kind,
      predicted: Math.round(chosen.predicted), delta: Math.round(delta),
      acted };
  }


  /* ---------- 経路探索: 壁矩形からグリッドA* (直進だと壁で詰まる) ---------- */
  let navCache = null;
  function navGrid() {
    const w = G()?.world;
    if (!w || !Array.isArray(w.walls)) return null;
    const key = (w.seed ?? "") + ":" + w.walls.length;
    if (navCache?.key === key) return navCache;
    let maxX = 0, maxY = 0;
    for (const r of w.walls) {
      maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h);
    }
    const cell = 24, cols = Math.ceil(maxX / cell), rows = Math.ceil(maxY / cell);
    const blocked = new Uint8Array(cols * rows);
    const rects = [...w.walls, ...(w.buildings || [])];
    for (const r of rects) {
      if (!Number.isFinite(r.x + r.y + r.w + r.h)) continue;
      const x0 = Math.max(0, Math.floor((r.x - 12) / cell));
      const x1 = Math.min(cols - 1, Math.floor((r.x + r.w + 12) / cell));
      const y0 = Math.max(0, Math.floor((r.y - 12) / cell));
      const y1 = Math.min(rows - 1, Math.floor((r.y + r.h + 12) / cell));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) blocked[y * cols + x] = 1;
    }
    navCache = { key, cell, cols, rows, blocked };
    return navCache;
  }
  function findPath(sx, sy, tx, ty) {
    const nav = navGrid();
    if (!nav) return null;
    const { cell, cols, rows, blocked } = nav;
    const idx = (x, y) => y * cols + x;
    const clampCell = (v, max) => Math.max(0, Math.min(max - 1, Math.floor(v / cell)));
    let start = idx(clampCell(sx, cols), clampCell(sy, rows));
    let goal = idx(clampCell(tx, cols), clampCell(ty, rows));
    const freeNear = (c) => {
      if (!blocked[c]) return c;
      const cx = c % cols, cy = Math.floor(c / cols);
      for (let r = 1; r < 8; r++)
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const x = cx + dx, y = cy + dy;
            if (x >= 0 && y >= 0 && x < cols && y < rows && !blocked[idx(x, y)])
              return idx(x, y);
          }
      return c;
    };
    start = freeNear(start); goal = freeNear(goal);
    const open = [start], came = new Map(), gScore = new Map([[start, 0]]);
    const gx = goal % cols, gy = Math.floor(goal / cols);
    const h = c => Math.abs(c % cols - gx) + Math.abs(Math.floor(c / cols) - gy);
    const seen = new Set();
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++)
        if (gScore.get(open[i]) + h(open[i]) < gScore.get(open[bi]) + h(open[bi])) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur === goal) {
        const path = [];
        let c = cur;
        while (c !== undefined) {
          path.push({ x: (c % cols) * cell + cell / 2,
            y: Math.floor(c / cols) * cell + cell / 2 });
          c = came.get(c);
        }
        return path.reverse();
      }
      if (seen.has(cur)) continue;
      seen.add(cur);
      const cx = cur % cols, cy = Math.floor(cur / cols);
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const n = idx(x, y);
        if (blocked[n]) continue;
        const g = gScore.get(cur) + 1;
        if (g < (gScore.get(n) ?? Infinity)) {
          gScore.set(n, g); came.set(n, cur); open.push(n);
        }
      }
    }
    return null;
  }
  let raidPath = null, raidPathTarget = null, raidCollectTarget = null;
  const raidCooldown = new Map(); let raidTickCount = 0;
  function steerTo(p, tx, ty) {
    const tKey = Math.round(tx / 192) + "," + Math.round(ty / 192);
    if (!raidPath || raidPathTarget !== tKey) {
      raidPath = findPath(p.x, p.y, tx, ty);
      if (raidPath?.length > 2) raidPath = raidPath.slice(1);
      raidPathTarget = tKey;
    }
    if (raidPath?.length) {
      while (raidPath.length > 1 &&
             Math.hypot(raidPath[0].x - p.x, raidPath[0].y - p.y) < 18)
        raidPath.shift();
      const wp = raidPath[0];
      if (Math.hypot(tx - p.x, ty - p.y) < 60) return { x: tx, y: ty };
      return wp;
    }
    return { x: tx, y: ty };
  }

  /* ---------- 探索中: プレイヤーとして自分で動く ---------- */
  function raidTick() {
    if (!isMikiProfile()) return { ok: false, refused: true };
    const g = G();
    if (!g?.save?.raidActive || !g.player) return { ok: false, reason: "not in raid" };
    const st = ensureState();
    const p = g.player;
    const hpRatio = (p.hp ?? 100) / Math.max(1, p.maxHp || 100);
    raidTickCount++;
    const cooled = (x, y) => (raidCooldown.get(
      Math.round(x / 96) + "," + Math.round(y / 96)) || 0) > raidTickCount;
    const enemies = (g.enemies || []).filter(e => !e.dead && e.hp > 0 && !cooled(e.x, e.y))
      .map(e => ({ e, d: Math.hypot(e.x - p.x, e.y - p.y) }))
      .sort((a, b) => a.d - b.d);
    const items = (g.items || []).filter(it => !it.taken && !cooled(it.x, it.y))
      .map(it => ({ it, d: Math.hypot(it.x - p.x, it.y - p.y) }))
      .sort((a, b) => a.d - b.d);
    // 壁越しの最寄りを追って詰まるのを避け、経路長で選び直す。
    const byPath = (arr, get) => arr.slice(0, 5).map(o => {
      const t = get(o); const path = findPath(p.x, p.y, t.x, t.y);
      return { o, plen: path ? path.length : 1e9 };
    }).sort((a, b) => a.plen - b.plen).map(x => x.o)
      .concat(arr.slice(5));
    const enemiesR = byPath(enemies, o => o.e);
    const itemsR = byPath(items, o => o.it);
    enemies.length = 0; enemies.push(...enemiesR);
    items.length = 0; items.push(...itemsR);
    const cands = [];
    // 脱出判断: 回収が溜まった / 長く探索した / HPが減ったら
    // 使える脱出口へ向かう (これが無いと探索が終わらない)。
    const lootCount = (p.loot || []).length;
    const raidTicks = st.player.raidTicks || 0;
    const wantExtract = lootCount >= 3 || raidTicks > 1800 || hpRatio < 0.5;
    if (wantExtract) {
      const exits = [];
      for (const pt of root.EFRMissions?.getConditionalExits?.() || []) {
        if (pt.kind === "light" && pt.weight != null &&
            pt.weight > pt.weightLimit) continue;
        if (pt.kind === "night" && !pt.isNight) continue;
        exits.push({ ...pt, exitKind: pt.kind });
      }
      const paid = root.EFRMissions?.getExtractionPoint?.();
      const credits = root.EFRMissions?.getRaidCredits?.() ?? 0;
      if (paid && credits >= paid.fee) {
        exits.push({ ...paid, id: "paid", exitKind: "paid" });
      }
      exits.sort((a, b2) =>
        Math.hypot(a.x - p.x, a.y - p.y) -
        Math.hypot(b2.x - p.x, b2.y - p.y));
      if (exits.length) {
        const ex = exits[0];
        cands.push({ id: "extract", kind: "extract",
          label: "脱出口へ向かう (" + ex.exitKind + ")",
          ev: 150, predicted: 150, confidence: 0.65,
          tx: ex.x, ty: ex.y,
          exitDist: Math.hypot(ex.x - p.x, ex.y - p.y) });
      }
    }
    if (enemies.length && hpRatio < 0.35) {
      cands.push({ id: "retreat", kind: "retreat", label: "撤退",
        ev: 120, predicted: 120, confidence: 0.7,
        tx: p.x + (p.x - enemies[0].e.x), ty: p.y + (p.y - enemies[0].e.y) });
    }
    if (items.length) {
      // 目標の固定: 最寄りが入れ替わるたびに行き先を変えると
      // どれにも着かない。掴んだアイテムが残る間はそれを追う。
      const sticky = items.find(({ it }) =>
        raidCollectTarget &&
        Math.hypot(it.x - raidCollectTarget.x, it.y - raidCollectTarget.y) < 4);
      const target = sticky || items[0];
      raidCollectTarget = { x: target.it.x, y: target.it.y };
      cands.push({ id: "collect", kind: "collect", label: "回収 " + (target.it.name || ""),
        ev: target.d < 160 ? 130 : 80,
        predicted: target.d < 160 ? 130 : 80, confidence: 0.6,
        tx: target.it.x, ty: target.it.y, itemDist: target.d });
    } else raidCollectTarget = null;
    if (enemies.length && enemies[0].d < 180 && hpRatio >= 0.35) {
      const atkEv = enemies[0].d < 90 ? 170 : 145;
      cands.push({ id: "attack", kind: "attack", label: "攻撃",
        ev: atkEv, predicted: atkEv, confidence: 0.55,
        tx: enemies[0].e.x, ty: enemies[0].e.y, enemyDist: enemies[0].d });
    }
    cands.push({ id: "explore", kind: "explore", label: "探索を進める",
      ev: 40, predicted: 40, confidence: 0.5, tx: p.x + 240, ty: p.y });
    let chosen = cands.reduce((a, c) => (c.ev > a.ev ? c : a), cands[0]);
    let decidedBy = "scaffold";
    if (decider) {
      try {
        const picked = decider({ type: "raid_choice", hpRatio,
          enemyDist: enemies[0]?.d ?? null, itemDist: items[0]?.d ?? null },
          cands.map(({ id, kind, label, ev, predicted, confidence }) =>
            ({ id, kind, label, ev, predicted, confidence })));
        const id = typeof picked === "string" ? picked : picked?.id;
        const hit = cands.find(c => c.id === id);
        if (hit) { chosen = hit; decidedBy = "miki"; }
      } catch { errors++; }
    }
    const steer = steerTo(p, chosen.tx, chosen.ty);
    let dx = steer.x - p.x, dy = steer.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    // 壁詰まり検出: 位置がほぼ変わらない tick が続いたら横へ回る。
    if (raidLastPos && Math.hypot(p.x - raidLastPos.x, p.y - raidLastPos.y) < 2) {
      raidStuck++;
    } else raidStuck = 0;
    raidLastPos = { x: p.x, y: p.y };
    if (raidStuck >= 8 && (chosen.kind === "attack" || chosen.kind === "collect")) {
      // 壁越しの目標に張り付く欠陥対策: その目標をしばらく外す。
      raidCooldown.set(Math.round(chosen.tx / 96) + "," +
        Math.round(chosen.ty / 96), raidTickCount + 120);
      raidPath = null; raidPathTarget = null; raidCollectTarget = null;
      raidStuck = 0;
    }
    if (raidStuck >= 3) {
      const side = raidStuck % 6 < 3 ? 1 : -1;
      const px = -dy * side, py = dx * side;
      dx = px; dy = py;
      if (raidStuck > 12) raidStuck = 0;
    }
    if (chosen.kind === "attack") {
      const alen = Math.hypot(chosen.tx - p.x, chosen.ty - p.y) || 1;
      g.setAim?.((chosen.tx - p.x) / alen, (chosen.ty - p.y) / alen);
    } else g.setAim?.(dx, dy);
    g.setMoveInput?.(dx, dy);
    if (chosen.kind === "extract" && chosen.exitDist < 48) {
      try { g.refreshInteraction?.(); g.interact?.(); } catch { errors++; }
    }
    if (chosen.kind === "collect" && chosen.itemDist < 44) {
      try { g.refreshInteraction?.(); g.interact?.(); } catch { errors++; }
    }
    if (chosen.kind === "attack") {
      // 武器射程(農家スコップ52/斧42)内でのみ振る。射程外で振ると
      // 空振りでクールダウンだけ消費し撃破0になるのが旧欠陥。
      let range = 46;
      try {
        const w1 = g.equippedWeapon?.(1), w2 = g.equippedWeapon?.(2);
        const cur = g.equippedWeapon?.();
        const best = [w1, w2].filter(w => w && w.kind === "weapon")
          .sort((a, b) => (b.damage || 0) - (a.damage || 0))[0];
        if (best && cur && (best.damage || 0) > (cur.damage || 0)) {
          g.toggleWeaponSlot?.();
        }
        range = Number(g.equippedWeapon?.()?.range) || range;
      } catch { errors++; }
      if (chosen.enemyDist <= range * 0.95) {
        g.setMoveInput?.(0, 0);
        try { g.attack?.(); } catch { errors++; }
      }
    }
    st.player.raidTicks = (st.player.raidTicks || 0) + 1;
    st.player.lastRaidAction = chosen.label;
    st.player.lastRaidDecidedBy = decidedBy;
    return { ok: true, action: chosen.label, kind: chosen.kind, decidedBy,
      hp: p.hp, x: Math.round(p.x), y: Math.round(p.y) };
  }

  function run(steps) {
    if (!isMikiProfile()) {
      return { ok: false, refused: true,
        reason: "not miki profile (kiria save untouched)", steps: 0 };
    }
    const n = Math.max(0, Math.min(1000, Math.trunc(Number(steps) || 0)));
    let done = 0;
    for (let i = 0; i < n; i++) {
      const r = step();
      if (!r.ok) break;
      done++;
    }
    return { ok: true, steps: done, metrics: metrics() };
  }

  // 裏で回し続ける入口 (みきプロファイルのページ内タイマー)。
  function start(intervalMs) {
    if (!isMikiProfile()) return false;
    if (timer) return true;
    const ms = Math.max(100, Number(intervalMs) || 60000);
    timer = setInterval(() => { try { step(); } catch { errors++; } }, ms);
    return true;
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    return true;
  }


  /* ---------- efr-play-43 部品の decider 接続 ----------
   * 彼女が解いた部品の式 (ucb-score / candidate-margin /
   * candidate-confidence / action-decision) で候補を選び直す。
   * 式の形は彼女の課題契約そのもの。足場の ev 順位付けと差し替え、
   * decidedBy="miki-efr43" で分けて数える。市場裁定は候補に無い。 */
  function efr43Decider(obs, cands) {
    if (!cands?.length) return null;
    const scored = cands.map(c => {
      const pred = Number(c.predicted ?? c.ev ?? 0) / 1000;
      const sigma = Math.max(0.05, (1 - Number(c.confidence ?? 0.5)) * 2);
      return { c, ucb: pred + 0.5 * sigma, sigma };
    }).sort((a, b) => b.ucb - a.ucb);
    const best = scored[0], second = scored[1];
    const margin = best.ucb - (second ? second.ucb : 0);
    const pos = Math.max(margin, 0);
    const conf = pos / (pos + best.sigma + 0.001);
    const wait = cands.find(c => c.kind === "wait");
    if (wait && best.c.kind !== "wait" &&
        !(best.ucb > 0) && obs?.type === "action_choice") {
      return { id: wait.id, confidence: conf, decidedBy: "miki-efr43" };
    }
    return { id: best.c.id, confidence: conf, decidedBy: "miki-efr43" };
  }
  function useEfr43Decider() { decider = efr43Decider; return true; }

  function metrics() {
    const st = ensureState();
    if (!st) return null;
    const hours = Math.max(0.01,
      clockHours() - Number(st.startClockHours ?? clockHours()));
    const scored = Math.max(1, st.scored);
    return {
      layer: "teacher_scaffold", mikiOwnIncrement: 0,
      profile: G()?.profile || null, saveKey: G()?.saveKey || null,
      steps: st.steps, errors,
      cash: Math.round(Number(B()?.currency?.() || 0)),
      worth: Math.round(worth()),
      startWorth: st.startWorth == null ? null : Math.round(st.startWorth),
      profit: st.startWorth == null ? null
        : Math.round(worth() - st.startWorth),
      simHours: Math.round(hours * 10) / 10, day: today(),
      profitPerHour: st.startWorth == null ? null
        : Math.round((worth() - st.startWorth) / hours),
      signAccuracy: Math.round(st.signHits / scored * 1000) / 1000,
      mae: Math.round(st.absErr / scored),
      mix: { ...st.mix },
      marketArbitrage: "banned",
      player: st.player,
      jobId: G()?.save?.player?.classId || null,
      level: G()?.save?.player?.level || 1,
      xp: G()?.save?.player?.xp || 0,
      escapes: G()?.save?.escapes || 0,
      recent: st.history.slice(-5)
    };
  }

  root.EFRMikiAutonomous = {
    MIKI_SAVE_KEY, isMikiProfile, observe, candidates, step, run,
    start, stop, metrics, worth,
    startAsPlayer, raidTick, jobCandidates: JOB_CANDIDATES,
    efr43Decider, useEfr43Decider,
    setDecider(fn) {
      decider = typeof fn === "function" ? fn : null;
      // 探索同行者 (系統B) と同じ判断口を共有する。
      try { root.EFRCompanionMiki?.setDecider?.(decider); } catch { /* 同行者未読込でも止めない */ }
    },
    get running() { return !!timer; }
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.EFRMikiAutonomous;
  }
  // ヘッドレス実走用: ?profile=miki&mikiSteps=N で N 手回して結果を残す。
  if (typeof document !== "undefined" && typeof location !== "undefined") {
    try {
      const params = new URLSearchParams(location.search);
      const n = Math.trunc(Number(params.get("mikiSteps")) || 0);
      if (params.get("mikiPlayer") === "1" && isMikiProfile()) {
        const bootPlayer = () => {
          const started = startAsPlayer();
          root.__mikiPlayerResult = started;
          document.title = "miki-player:" + JSON.stringify(started.player || started);
        };
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", () =>
            setTimeout(bootPlayer, 500));
        } else setTimeout(bootPlayer, 500);
      }
      if (n > 0 && isMikiProfile()) {
        const boot = () => {
          const result = run(n);
          root.__mikiAutonomousResult = result;
          document.title = "miki-autonomous:" + JSON.stringify(result.metrics);
        };
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", () =>
            setTimeout(boot, 500));
        } else setTimeout(boot, 500);
      }
    } catch { /* 実走フックの失敗でゲームを止めない */ }
  }
})();
