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
  const BEEBE_SAVE_KEY = "efr:beebe:save:v1";
  // 性格 (きりあ 2026-12-23): みきは魔法使い寄り、ビービーは戦士寄り。
  // 固定ではなく職業・武器・行動の重み付け (傾向) として効かせる。
  const PERSONAS = {
    miki: { id: "miki", name: "みき", partner: "ビービー",
      style: "魔法使い寄り",
      jobBonus: { mage: 10, support: 7, alchemist: 5, farmer: 2 },
      attackEvScale: 0.85, collectEvScale: 1.1, extractEvScale: 1.1,
      preferRanged: true },
    beebe: { id: "beebe", name: "ビービー", partner: "みき",
      style: "戦士寄り",
      jobBonus: { melee: 7, rogue: 4, gunner: 3, trainer: 2 },
      attackEvScale: 1.25, collectEvScale: 0.95, extractEvScale: 0.9,
      preferRanged: false }
  };
  function persona() {
    return PERSONAS[G()?.profile] || PERSONAS.miki;
  }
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
  let timer = null;
  let errors = 0;

  function isMikiProfile() {
    const g = G();
    return !!g && ((g.profile === "miki" && g.saveKey === MIKI_SAVE_KEY) ||
      (g.profile === "beebe" && g.saveKey === BEEBE_SAVE_KEY));
  }

  function ensureState() {
    const g = G();
    if (!g || !g.save) return null;
    if (!g.save.mikiAutonomous || typeof g.save.mikiAutonomous !== "object") {
      g.save.mikiAutonomous = {
        version: 1, seeded: false, steps: 0, scored: 0, signHits: 0,
        absErr: 0, startWorth: null, startClockHours: null,
        kinds: {}, history: [], mix: {}, playLog: [],
        player: { started: false, jobId: null, jobName: null,
          reason: null, confidence: null, decidedBy: null,
          candidates: [], explorations: 0 }
      };
    }
    const st = g.save.mikiAutonomous;
    if (!st.kinds || typeof st.kinds !== "object") st.kinds = {};
    if (!Array.isArray(st.history)) st.history = [];
    if (!st.mix || typeof st.mix !== "object") st.mix = {};
    if (!Array.isArray(st.playLog)) st.playLog = [];
    if (!st.player || typeof st.player !== "object") {
      st.player = { started: false, jobId: null, jobName: null,
        reason: null, confidence: null, decidedBy: null,
        candidates: [], explorations: 0 };
    }
    return st;
  }

  /* ---------- プレイログと会話 ----------
   * アイテム使用・クラフト・施設・探索・戦闘・回収・脱出・依頼・庭・
   * レベル・資産を、時刻・判断理由・確信度・性格の効き付きで残す。
   * 差分イベントだけ記録し上限2000件 (古いものから落とす)。 */
  const PLAY_LOG_CAP = 2000;
  const lastTalkAt = {};
  function logEvent(type, detail) {
    const st = ensureState(); const g = G();
    if (!st || !g) return;
    const pe = persona();
    st.playLog.push({
      t: new Date().toISOString(),
      clockHours: Math.round(clockHours() * 100) / 100,
      persona: pe.id, partner: pe.partner, style: pe.style,
      goal: goal().label, goalMissing: goal().missing,
      type, ...detail,
      level: g.save?.player?.level || 1,
      xp: g.save?.player?.xp || 0,
      worth: Math.round(worth()),
      hp: Math.round(g.player?.hp ?? 0),
      loot: (g.player?.loot || []).length,
      escapes: g.save?.escapes || 0
    });
    if (st.playLog.length > PLAY_LOG_CAP) {
      st.playLog.splice(0, st.playLog.length - PLAY_LOG_CAP);
    }
  }
  // 2人の会話: 現状は足場の定型文 (generatedBy で分けて数える)。
  // 彼女自身の生成は efr-talk-46 課題で、解けたら setTalkGenerator
  // で差し替える。定型は l0 全通過が引退条件。
  let talkGenerator = null;
  function talk(event, ctx) {
    // 同じ節目の会話を連呼しない (30秒に1回まで)。
    const now = Date.now();
    if (now - (lastTalkAt[event] || 0) < 30000) return;
    lastTalkAt[event] = now;
    const pe = persona();
    const me = pe.name, you = pe.partner;
    const n = ctx?.n ?? "";
    let lines = {
      job: pe.id === "miki"
        ? [[me, `私は${ctx.job}でいくね。遠くから援護する`],
           [you, "じゃあ前は任せて。近づく敵は私が止める"]]
        : [[me, `私は${ctx.job}。前で受け止めるよ`],
           [you, "助かる。私は後ろから魔法で援護するね"]],
      collect: [[me, `「${ctx.name}」見つけたよ`],
        [you, pe.id === "miki" ? "いいね、持ち帰ろう" : "よし、帰るまで守る"]],
      extract: [[me, `回収${n}点。そろそろ帰ろう`],
        [you, "うん、出口まで気を抜かないで"]],
      escaped: [[me, "帰れたね"], [you, `戦利品${n}点、仕分けしよう`]],
      lowhp: [[me, "ちょっと危ないかも"], [you, "下がって。私が前に出る"]],
      kill: [[me, "倒したよ"], [you, pe.id === "miki" ? "さすが前衛" : "援護ありがとう"]],
      craft: [[me, `${ctx.name}を作るね`], [you, "素材は足りてる？"]],
      facility: [[me, `${ctx.name}を整えよう`], [you, "拠点が育つと探索も楽になるね"]],
      base: [[me, "拠点の様子を見よう"], [you, "探索の準備も忘れずに"]]
    }[event];
    if (!lines) return;
    let generatedBy = "scaffold-template";
    if (talkGenerator) {
      try {
        const gen = talkGenerator({ event, ctx: ctx || {},
          persona: pe, hp: Math.round(G()?.player?.hp ?? 0),
          loot: (G()?.player?.loot || []).length,
          worth: Math.round(worth()),
          level: G()?.save?.player?.level || 1 });
        if (Array.isArray(gen) && gen.length) {
          lines = gen; generatedBy = "miki-talk-46";
        }
      } catch { errors++; }
    }
    logEvent("conversation", { event, lines, generatedBy,
      reason: ctx?.reason || null, confidence: ctx?.confidence ?? null });
    try { G()?.logMessage?.(lines.map(([w, t]) => `${w}「${t}」`).join(" ")); }
    catch { /* 会話表示の失敗でプレイを止めない */ }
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
    const pe = persona();
    const ranked = [...JOB_CANDIDATES]
      .map(j => ({ ...j, total: j.total + (pe.jobBonus[j.id] || 0),
        personalityBonus: pe.jobBonus[j.id] || 0 }))
      .sort((a, b) => b.total - a.total);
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
          { type: "job_choice", profile: pe.id, style: pe.style,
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
      persona: pe.id, style: pe.style,
      candidates: ranked.map(j => ({ id: j.id, name: j.name, total: j.total,
        personalityBonus: j.personalityBonus })),
      explorations: 0
    };
    if (st.startWorth == null) {
      st.startWorth = worth();
      st.startClockHours = clockHours();
    }
    // みきのプレイヤー設定: 調査で判明した戦利品は自動回収する
    // (ゲーム内の自動回収機能。判明前の品は取れない)。
    if (!(Number(g.save.autoCollectMinValue) > 0)) {
      g.save.autoCollectMinValue = 1;
    }
    logEvent("job_choice", { job: chosen.name, jobId: chosen.id,
      reason, confidence, decidedBy,
      personalityBonus: pe.jobBonus[chosen.id] || 0 });
    talk("job", { job: chosen.name, reason, confidence });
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

  /* ---------- 目標: プレイヤーと同じように目標を立てて動く ----------
   * 拠点の詰まり (施設未建設214レシピ・研究未解放280レシピ) を
   * 解く順に目標を立てる: 工作台→調理台→研究所→工房。
   * 目標資材が足りなければ探索で集め、揃えば建設/クラフトを優先。
   * 判断は彼女の部品 (efr43 decider) が候補から選び、目標は
   * 候補のevと回収対象に効く。足場と彼女の分は decidedBy で分ける。 */
  const GOAL_CHAIN = [
    { key: "workbench", label: "工作台を建てる", cost: { "木材": 2, "鉄くず": 1 } },
    { key: "kitchen", label: "調理台を建てる", cost: { "木材": 2, "石材": 1 } },
    { key: "research", label: "研究所を建てる", cost: { "木材": 2, "ガラス": 1 } },
    { key: "workshop", label: "工房を建てる", cost: { "木材": 2, "革": 1 } },
  ];
  function goal() {
    const b = B();
    for (const stepDef of GOAL_CHAIN) {
      if (b?.isFacilityBuilt?.(stepDef.key)) continue;
      const missing = {};
      for (const [name, count] of Object.entries(stepDef.cost)) {
        const held = Number(b?.materialCount?.(name) || 0);
        if (held < count) missing[name] = count - held;
      }
      return { ...stepDef, missing,
        ready: !Object.keys(missing).length };
    }
    return { key: "craft", label: "資材で作って使う", cost: {},
      missing: {}, ready: true };
  }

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
        id: "explore_start", kind: "explore_start", dur: 2,
        ev: 300 + (Object.keys(goal().missing).length ? 150 : 0),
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
    // 施設: 建設・強化できるもの (素材が揃う時だけ候補にする)。
    if (b.facilities && b.materialCount) {
      for (const [key, f] of Object.entries(b.facilities)) {
        if (!f || f.always || key === "training") continue;
        const built = b.isFacilityBuilt?.(key);
        const cost = built ? b.facilityCost?.(key) : b.facilityBuildCost?.(key);
        if (!cost || !Object.keys(cost).length) continue;
        if (!Object.entries(cost).every(([name, count]) =>
            Number(b.materialCount(name) || 0) >= count)) continue;
        const garden = GD()?.ensureBase?.();
        let spot = null;
        if (!built && garden) {
          outer: for (let y = 0; y < garden.height; y++) {
            for (let x = 0; x < garden.width; x++) {
              if (!garden.objects.some(o => o.x === x && o.y === y)) {
                spot = { x, y }; break outer;
              }
            }
          }
          if (!spot) continue;
        }
        out.push({
          id: "facility:" + key, kind: "facility", dur: 1,
          ev: 150 + (goal().key === key ? 250 : 0),
          label: built ? `施設強化 ${f.name}` : `施設建設 ${f.name}`,
          act: () => built ? b.upgradeFacility(key)
            : b.buildFacility(key, spot.x, spot.y)
        });
        break; // 1手に1施設まで
      }
    }
    // 待つ: 時間を進めてクラフト完成・作物の成長を回す。
    out.push({
      id: "wait", kind: "wait", dur: 6,
      ev: (b.craftingQueue?.() || []).length ? 80 : -50,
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
    if ((G().save.escapes || 0) > (st.player.lastEscapes || 0)) {
      logEvent("escaped", { count: G().save.escapes,
        loot: (G().player?.loot || []).length });
      talk("escaped", { n: (G().player?.loot || []).length });
      st.player.lastEscapes = G().save.escapes;
    }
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
    let chosen = cands.find(cand => cand.kind === "loot_stash") || null;
    if (!chosen && decider) {
      try {
        const picked = decider({ type: "action_choice", goal: goal(), ...observe() },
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
    logEvent(chosen.kind, { action: chosen.label,
      reason: "ev=" + Math.round(chosen.ev) + " predicted=" +
        Math.round(chosen.predicted),
      confidence: Math.round(chosen.confidence * 1000) / 1000,
      delta: Math.round(delta), acted,
      decidedBy: chosen.kind === "loot_stash" ? "scaffold" :
        (decider === efr43Decider ? "miki-efr43" :
          decider ? "miki" : "scaffold") });
    if (chosen.kind === "craft") talk("craft",
      { name: chosen.label.replace("クラフト ", "") });
    if (chosen.kind === "facility") talk("facility",
      { name: chosen.label.replace(/施設(建設|強化) /, "") });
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


  /* ---------- 経路追従: 既存の敵ナビ格子 (全障害物+扉対応・ヒープA*) を使う ----------
   * 旧実装は壁+建物だけの粗い格子A*を毎tick最大10本・線形探索で回し、
   * 建物を固体扱いして室内目標に届かず壁際で往復していた (2026-12-23実測:
   * raidTick 24ms・60秒で回収0・方向反転19回)。経路は目標が動いた時だけ
   * 再計算し、ウェイポイントは見通しで間引いて追う。 */
  let raidNav = null; // {points, index, tx, ty, version, tick}
  let raidCollectTarget = null;
  let raidAttackTarget = null;
  const raidCooldown = new Map();
  let raidTickCount = 0;
  let raidAnchor = null; // 詰まり検出の窓 {x, y, tick, strikes}
  let raidPrevChoice = null; // 候補フリップ防止 {kind, tx, ty, ev}
  let raidSidestep = null; // 詰まり脱出の横移動 {until, dx, dy} (方向は固定、交互反転しない)
  let raidPanelTicks = 0, raidPanelIdle = 0, raidPanelLoot = -1; // 調査画面の待ち
  let raidCollectSince = null; // 同じ回収目標を追い始めた tick と回収数

  function navPathTo(p, tx, ty) {
    const grid = root.getEnemyNavigationGrid?.();
    const find = root.findEnemyNavigationPath;
    if (!grid || typeof find !== "function") return null;
    const cells = find(grid, p.x, p.y, tx, ty);
    if (!cells?.length) return null;
    return {
      points: cells.map(c => ({
        x: (c % grid.cols + 0.5) * grid.cellSize,
        y: (Math.floor(c / grid.cols) + 0.5) * grid.cellSize
      })),
      index: 0, tx, ty, version: grid.version, tick: raidTickCount
    };
  }
  function segmentClear(p, tx, ty) {
    const blockedFn = root.blocked;
    if (typeof blockedFn !== "function") return true;
    const d = Math.hypot(tx - p.x, ty - p.y);
    const steps = Math.max(1, Math.ceil(d / 6));
    for (let i = 1; i < steps; i++) {
      const x = p.x + (tx - p.x) * i / steps;
      const y = p.y + (ty - p.y) * i / steps;
      if (blockedFn({ x, y, r: 16, isPlayer: true })) return false;
    }
    return true;
  }
  // 目標までの経路長 (目標選択時にだけ呼ぶ。毎tickは呼ばない)。
  function pathLengthTo(p, tx, ty) {
    const nav = navPathTo(p, tx, ty);
    if (!nav) return Infinity;
    let len = 0, prev = p;
    for (const pt of nav.points) { len += Math.hypot(pt.x - prev.x, pt.y - prev.y); prev = pt; }
    return len + Math.hypot(tx - prev.x, ty - prev.y);
  }
  function steerTo(p, tx, ty) {
    const dist = Math.hypot(tx - p.x, ty - p.y);
    if (dist < 70 && segmentClear(p, tx, ty)) { raidNav = null; return { x: tx, y: ty }; }
    const grid = root.getEnemyNavigationGrid?.();
    const stale = !raidNav ||
      Math.hypot(tx - raidNav.tx, ty - raidNav.ty) > 48 ||
      (grid && raidNav.version !== grid.version) ||
      raidTickCount - raidNav.tick > 80;
    if (stale) raidNav = navPathTo(p, tx, ty);
    if (!raidNav?.points?.length) return { x: tx, y: ty };
    const pts = raidNav.points;
    // 通過済みウェイポイントを進める (近接 or 通り過ぎ)。
    while (raidNav.index < pts.length - 1) {
      const wp = pts[raidNav.index];
      const d = Math.hypot(wp.x - p.x, wp.y - p.y);
      const next = pts[raidNav.index + 1];
      const passed = (next.x - wp.x) * (p.x - wp.x) +
        (next.y - wp.y) * (p.y - wp.y) > 0 && d < 30;
      if (d < 14 || passed) raidNav.index++;
      else break;
    }
    // 見通しの効く範囲で一番遠いウェイポイントを狙い、格子の階段を消す。
    let aim = pts[raidNav.index];
    for (let i = raidNav.index + 1; i < pts.length; i++) {
      if (Math.hypot(pts[i].x - p.x, pts[i].y - p.y) > 150) break;
      if (!segmentClear(p, pts[i].x, pts[i].y)) break;
      aim = pts[i];
      raidNav.index = i;
    }
    if (raidNav.index >= pts.length - 1 &&
        Math.hypot(aim.x - p.x, aim.y - p.y) < 20) {
      return { x: tx, y: ty };
    }
    return aim;
  }
  // 閉扉が経路上にある時だけ開ける (開いた扉は二度と触らない)。
  function openDoorIfBlocking(p, tx, ty) {
    const g = G();
    for (const b of g?.world?.buildings || []) {
      const door = b.door;
      if (!door || door.open || (b.locked && !door.unlocked)) continue;
      const cx = door.x + door.w / 2, cy = door.y + door.h / 2;
      if (Math.hypot(cx - p.x, cy - p.y) > 54) continue;
      const targetInside = tx > b.x && tx < b.x + b.w && ty > b.y && ty < b.y + b.h;
      const playerInside = p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;
      if (targetInside === playerInside) continue;
      try { g.refreshInteraction?.(); g.interact?.(); } catch { errors++; }
      return;
    }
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
    // コンテナ/死体の調査画面: 判明した品の自動回収を待ってから閉じる。
    // 開いたままだと interact が全部塞がれて回収も脱出も進まない。
    const lootPanelEl = typeof document !== "undefined"
      ? document.getElementById("lootPanel") : null;
    if (lootPanelEl && !lootPanelEl.classList.contains("hidden")) {
      g.setMoveInput?.(0, 0);
      raidPanelTicks++;
      const lootNow = (p.loot || []).length;
      if (lootNow !== raidPanelLoot) {
        raidPanelLoot = lootNow;
        raidPanelIdle = 0;
      } else raidPanelIdle++;
      if (raidPanelTicks > 70 || (raidPanelTicks > 25 && raidPanelIdle > 20)) {
        document.getElementById("closeLootBtn")?.click();
        raidPanelTicks = 0; raidPanelIdle = 0; raidPanelLoot = -1;
      }
      st.player.raidTicks = (st.player.raidTicks || 0) + 1;
      st.player.lastRaidAction = "戦利品を調べる";
    st.player.lastRaidDebug = { kind: "loot_panel",
        tx: Math.round(p.x), ty: Math.round(p.y),
        steerX: Math.round(p.x), steerY: Math.round(p.y),
        targetDist: 0, navIndex: null, navLen: null, strikes: null };
      return { ok: true, action: "戦利品を調べる", kind: "loot_panel",
        decidedBy: "scaffold", hp: p.hp,
        x: Math.round(p.x), y: Math.round(p.y) };
    }
    raidPanelTicks = 0; raidPanelIdle = 0; raidPanelLoot = -1;
    // アイテム使用: HPが減ったら回復薬を使う (クイックスロット経由)。
    if (hpRatio < 0.45 && raidTickCount > (st.player.lastItemUseTick || 0) + 100) {
      const healIdx = (p.loot || []).findIndex(it =>
        it && (it.kind === "heal" || it.kind === "mpRestore"));
      if (healIdx >= 0 && g.registerQuickUseSlot && g.useQuickUseSlot) {
        const name = p.loot[healIdx].name;
        try {
          g.registerQuickUseSlot(0, p.loot[healIdx]);
          if (g.useQuickUseSlot(0)) {
            st.player.lastItemUseTick = raidTickCount;
            logEvent("item_use", { name, hpRatio: Math.round(hpRatio * 100) / 100,
              reason: "HP低下", confidence: 0.8 });
          }
        } catch { errors++; }
      }
    }
    const cooled = (x, y) => (raidCooldown.get(
      Math.round(x / 96) + "," + Math.round(y / 96)) || 0) > raidTickCount;
    const enemies = (g.enemies || []).filter(e => !e.dead && e.hp > 0 && !cooled(e.x, e.y))
      .map(e => ({ e, d: Math.hypot(e.x - p.x, e.y - p.y) }))
      .sort((a, b) => a.d - b.d);
    const reachable = (x, y, buildingId) => {
      if (cooled(x, y)) return false;
      // 施錠建物の中の物は外から壁越しに張り付くだけなので除く。
      if (buildingId != null && p.inside?.id !== buildingId) {
        const b = (g.world?.buildings || []).find(bb => bb.id === buildingId);
        if (b?.locked && !b.door?.unlocked) return false;
      }
      return true;
    };
    // 回収対象は床アイテムだけではない。コンテナと倒した敵の死体が
    // 主な戦利品源で、床だけ見ていると回収ほぼ0になる (2026-12-23実測)。
    const items = [
      ...(g.items || []).filter(it => !it.taken &&
        reachable(it.x, it.y, it.buildingId))
        .map(it => ({ it, name: it.name || "アイテム" })),
      ...(g.containers || []).filter(cn => !cn.searched && !cn.explosive &&
        reachable(cn.x, cn.y, cn.buildingId))
        .map(cn => ({ it: cn, name: cn.type || "コンテナ" })),
      ...(g.enemies || []).filter(e => (e.dead || e.hp <= 0) &&
        !e.lootedByMiki && reachable(e.x, e.y, e.buildingId))
        .map(e => ({ it: e, name: "死体" }))
    ]
      .map(o => ({ ...o, d: Math.hypot(o.it.x - p.x, o.it.y - p.y) }))
      .sort((a, b) => a.d - b.d);
    // 経路長での目標選択は掴み直す時だけ (毎tickのA*連打がfpsを殺していた)。
    const pickByPath = (arr, get) => {
      let best = null, bestLen = Infinity;
      for (const o of arr.slice(0, 8)) {
        const t = get(o);
        const len = pathLengthTo(p, t.x, t.y);
        if (len < bestLen) { bestLen = len; best = o; }
      }
      // 経路が無い目標 (閉扉の向こう等) を掴むと壁に張り付く。
      // 有限経路の目標が無ければ候補にしない。
      return Number.isFinite(bestLen) ? best : null;
    };
    const cands = [];
    // 脱出判断: 回収が溜まった / 長く探索した / HPが減ったら
    // 使える脱出口へ向かう (これが無いと探索が終わらない)。
    const lootCount = (p.loot || []).length;
    const raidTicks = st.player.raidTicks || 0;
    const wantExtract = lootCount >= 2 || raidTicks > 1200 || hpRatio < 0.55;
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
      // 出口は直線距離でなく経路長で選ぶ。合図は60秒防衛が要るので
      // 即時脱出 (軽装/有料) を距離換算で優遇する。
      for (const ex of exits) {
        ex.pathLen = pathLengthTo(p, ex.x, ex.y);
        ex.score = ex.pathLen + (ex.exitKind === "signal" ? 1500 : 0);
      }
      exits.sort((a, b2) => a.score - b2.score);
      if (exits.length && Number.isFinite(exits[0].pathLen)) {
        const ex = exits[0];
        cands.push({ id: "extract", kind: "extract",
          label: "脱出口へ向かう (" + ex.exitKind + ")",
          ev: Math.round(400 * persona().extractEvScale),
          predicted: Math.round(400 * persona().extractEvScale),
          confidence: 0.65,
          tx: ex.x, ty: ex.y, exitId: ex.id, exitKind: ex.exitKind,
          exitDist: Math.hypot(ex.x - p.x, ex.y - p.y) });
      }
    }
    if (enemies.length && hpRatio < 0.35) {
      cands.push({ id: "retreat", kind: "retreat", label: "撤退",
        ev: 350, predicted: 350, confidence: 0.7,
        tx: p.x + (p.x - enemies[0].e.x), ty: p.y + (p.y - enemies[0].e.y) });
    }
    if (items.length) {
      // 目標の固定: 最寄りが入れ替わるたびに行き先を変えると
      // どれにも着かない。掴んだアイテムが残る間はそれを追う。
      let sticky = items.find(({ it }) =>
        raidCollectTarget &&
        Math.hypot(it.x - raidCollectTarget.x, it.y - raidCollectTarget.y) < 4);
      if (sticky && !Number.isFinite(
          pathLengthTo(p, sticky.it.x, sticky.it.y))) sticky = null;
      // 同じ目標を35秒追って回収が増えなければ諦めて次へ
      // (壁際で往復し続ける実測への対策)。
      if (sticky && raidCollectSince &&
          raidTickCount - raidCollectSince.tick > 350 &&
          lootCount <= raidCollectSince.loot) {
        raidCooldown.set(Math.round(sticky.it.x / 96) + "," +
          Math.round(sticky.it.y / 96), raidTickCount + 600);
        sticky = null;
        raidCollectTarget = null;
        raidCollectSince = null;
      }
      const goalMissing = goal().missing;
      const goalItems = items.filter(o => goalMissing[o.name]);
      const target = sticky
        || (goalItems.length ? pickByPath(goalItems, o => o.it) : null)
        || pickByPath(items, o => o.it);
      if (target && (!raidCollectSince ||
          Math.hypot(target.it.x - raidCollectSince.x,
            target.it.y - raidCollectSince.y) > 4)) {
        raidCollectSince = { x: target.it.x, y: target.it.y,
          tick: raidTickCount, loot: lootCount };
      }
      if (!target) { raidCollectTarget = null; }
      else raidCollectTarget = { x: target.it.x, y: target.it.y };
      if (target) {
      // 回収は攻撃より優先する (敵が至近の時だけ迎撃が上)。
      // 旧evでは攻撃145-170 > 回収80-130 で回収候補が一度も選ばれなかった。
      const collectEv = Math.round((target.d < 220 ? 300 : 190) *
        persona().collectEvScale)
        + (goal().missing[target.name] ? 150 : 0);
      cands.push({ id: "collect", kind: "collect", label: "回収 " + target.name,
        ev: collectEv, predicted: collectEv, confidence: 0.6,
        tx: target.it.x, ty: target.it.y, itemDist: target.d,
        targetRef: target.it });
      }
    } else raidCollectTarget = null;
    const nearEnemy = enemies.find(({ e }) =>
      raidAttackTarget && e === raidAttackTarget) ||
      (enemies[0]?.d < 180 ? pickByPath(enemies, o => o.e) : null);
    if (nearEnemy && nearEnemy.d < 220 && hpRatio >= 0.35) {
      raidAttackTarget = nearEnemy.e;
      const atkEv = Math.round((nearEnemy.d < 70 ? 320 :
        nearEnemy.d < 90 ? 170 : 145) * persona().attackEvScale);
      cands.push({ id: "attack", kind: "attack", label: "攻撃",
        ev: atkEv, predicted: atkEv, confidence: 0.55,
        tx: nearEnemy.e.x, ty: nearEnemy.e.y, enemyDist: nearEnemy.d });
    } else raidAttackTarget = null;
    const grid = root.getEnemyNavigationGrid?.();
    const worldW = grid ? grid.cols * grid.cellSize : 4800;
    const worldH = grid ? grid.rows * grid.cellSize : 2700;
    const quad = [[0.75, 0.3], [0.75, 0.7], [0.3, 0.7], [0.3, 0.3]][
      Math.floor(raidTicks / 600) % 4];
    cands.push({ id: "explore", kind: "explore", label: "探索を進める",
      ev: 40, predicted: 40, confidence: 0.5,
      tx: worldW * quad[0], ty: worldH * quad[1] });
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
        if (hit) { chosen = hit; decidedBy = decider === efr43Decider ? "miki-efr43" : "miki"; }
      } catch { errors++; }
    }
    // 候補フリップ防止は操舵層として decider 経路にも効かせる
    // (efr43のUCB値は候補間で近く、距離変化で毎tick入れ替わって往復した)。
    if (raidPrevChoice) {
      const prev = cands.find(c => c.kind === raidPrevChoice.kind &&
        Math.hypot(c.tx - raidPrevChoice.tx, c.ty - raidPrevChoice.ty) < 96);
      if (prev && chosen !== prev && chosen.ev < prev.ev + 25 &&
          chosen.kind !== "retreat" && prev.kind !== "extract") {
        chosen = prev;
        if (decider) decidedBy = "scaffold-hysteresis";
      }
    }
    raidPrevChoice = { kind: chosen.kind, tx: chosen.tx, ty: chosen.ty, ev: chosen.ev };
    openDoorIfBlocking(p, chosen.tx, chosen.ty);
    const steer = raidSidestep && raidTickCount < raidSidestep.until
      ? { x: p.x + raidSidestep.dx * 70, y: p.y + raidSidestep.dy * 70 }
      : chosen.kind === "retreat"
        ? { x: chosen.tx, y: chosen.ty }
        : steerTo(p, chosen.tx, chosen.ty);
    let dx = steer.x - p.x, dy = steer.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    // 詰まり検出: 3秒窓の変位で見る (低fpsでは1tickの変位が小さく、
    // 旧来の横移動交互反転そのものが壁際往復になっていた)。
    // 1回目は経路を引き直し、2回続いたらその目標を外す。
    // 攻撃で止まっている場合も、敵HPが減らなければ壁越し空振りとして
    // 詰まり扱いにする (HPが減っていれば下で窓をリセット)。
    const tryingToMove = chosen.kind !== "retreat";
    if (!raidAnchor || raidAnchor.kind !== chosen.kind ||
        Math.hypot(chosen.tx - raidAnchor.tx, chosen.ty - raidAnchor.ty) > 96) {
      raidAnchor = { x: p.x, y: p.y, tick: raidTickCount,
        kind: chosen.kind, tx: chosen.tx, ty: chosen.ty, strikes: 0,
        enemyHp: raidAttackTarget?.hp ?? null };
    } else if (raidTickCount - raidAnchor.tick >= 30) {
      const moved = Math.hypot(p.x - raidAnchor.x, p.y - raidAnchor.y);
      const enemyDamaged = chosen.kind === "attack" &&
        raidAnchor.enemyHp != null && raidAttackTarget &&
        raidAttackTarget.hp < raidAnchor.enemyHp;
      if (tryingToMove && !enemyDamaged && moved < 25 &&
          (Math.hypot(chosen.tx - p.x, chosen.ty - p.y) > 24 ||
           chosen.kind === "collect")) {
        raidAnchor.strikes++;
        raidNav = null;
        if (raidAnchor.strikes === 1) {
          // 角に張り付いたら、見通しの効く側へ一定方向に横移動して抜ける。
          const adx = chosen.tx - p.x, ady = chosen.ty - p.y;
          const alen = Math.hypot(adx, ady) || 1;
          const px = -ady / alen, py = adx / alen;
          const side = segmentClear(p, p.x + px * 70, p.y + py * 70) ? 1 : -1;
          raidSidestep = { until: raidTickCount + 20,
            dx: px * side, dy: py * side };
        }
        if (raidAnchor.strikes >= 2) {
          if (chosen.kind === "collect" || chosen.kind === "attack") {
            raidCooldown.set(Math.round(chosen.tx / 96) + "," +
              Math.round(chosen.ty / 96), raidTickCount + 300);
          }
          if (chosen.kind === "collect") raidCollectTarget = null;
          if (chosen.kind === "attack") raidAttackTarget = null;
          raidPrevChoice = null;
          raidAnchor = null;
        } else {
          raidAnchor.x = p.x; raidAnchor.y = p.y;
          raidAnchor.tick = raidTickCount;
          raidAnchor.enemyHp = raidAttackTarget?.hp ?? null;
        }
      } else {
        raidAnchor.x = p.x; raidAnchor.y = p.y;
        raidAnchor.tick = raidTickCount; raidAnchor.strikes = 0;
        raidAnchor.enemyHp = raidAttackTarget?.hp ?? null;
      }
    }
    if (chosen.kind === "attack") {
      const alen = Math.hypot(chosen.tx - p.x, chosen.ty - p.y) || 1;
      g.setAim?.((chosen.tx - p.x) / alen, (chosen.ty - p.y) / alen);
    } else g.setAim?.(dx, dy);
    // 目標に着いたら止まる (行き過ぎて戻る往復を消す)。
    if ((chosen.kind === "collect" && chosen.itemDist < 14) ||
        (chosen.kind === "extract" && chosen.exitDist < 18)) {
      g.setMoveInput?.(0, 0);
    } else g.setMoveInput?.(dx, dy);
    if (chosen.kind === "extract" && chosen.exitDist < 52) {
      try { g.refreshInteraction?.(); g.interact?.(); } catch { errors++; }
      // 近くの別対象 (扉/コンテナ) が interact を横取りすると
      // 出口の前で止まり続ける (2026-12-23実測: 距離28で90秒)。
      // 出口に着いている時は脱出APIを直接呼ぶ (プレイヤーの脱出操作と同等)。
      if (g.save.raidActive) {
        try {
          if (chosen.exitKind === "paid") {
            root.EFRMissions?.extractAtPoint?.();
          } else if (chosen.exitId) {
            root.EFRMissions?.interactConditionalExit?.(chosen.exitId);
          }
        } catch { errors++; }
      }
    }
    if (chosen.kind === "collect" && chosen.itemDist < 36) {
      const lootBefore = (p.loot || []).length;
      try { g.refreshInteraction?.(); g.interact?.(); } catch { errors++; }
      // 死体は一度調べたら対象から外す (空の死体に張り付かない)。
      if (chosen.targetRef && (chosen.targetRef.dead ||
          chosen.targetRef.hp <= 0)) {
        chosen.targetRef.lootedByMiki = true;
      }
      if ((p.loot || []).length > lootBefore) raidCollectTarget = null;
    }
    if (chosen.kind === "attack") {
      // 武器射程(農家スコップ52/斧42)内でのみ振る。射程外で振ると
      // 空振りでクールダウンだけ消費し撃破0になるのが旧欠陥。
      let range = 46;
      try {
        const w1 = g.equippedWeapon?.(1), w2 = g.equippedWeapon?.(2);
        const cur = g.equippedWeapon?.();
        const best = [w1, w2].filter(w => w && w.kind === "weapon")
          .sort((a, b) => {
            const score = w => (w.damage || 0) +
              (persona().preferRanged
                ? ((w.range || 0) >= 80 ? 30 : 0)
                : ((w.range || 0) < 80 ? 30 : 0));
            return score(b) - score(a);
          })[0];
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
      if (chosen.kind !== st.player.lastRaidKind) {
      logEvent("raid_" + chosen.kind, { action: chosen.label,
        reason: "ev=" + Math.round(chosen.ev),
        confidence: chosen.confidence, decidedBy,
        targetDist: Math.round(Math.hypot(chosen.tx - p.x, chosen.ty - p.y)) });
      if (chosen.kind === "extract") talk("extract", { n: lootCount });
      if (chosen.kind === "retreat") talk("lowhp", {});
      st.player.lastRaidKind = chosen.kind;
    }
    if (lootCount > (st.player.lastLootCount || 0)) {
      const got = (p.loot || []).slice(-1)[0];
      logEvent("collect", { name: got?.name || "アイテム",
        count: lootCount, decidedBy });
      talk("collect", { name: got?.name || "アイテム" });
    }
    st.player.lastLootCount = lootCount;
    st.player.lastRaidDebug = {
      kind: chosen.kind, tx: Math.round(chosen.tx), ty: Math.round(chosen.ty),
      steerX: Math.round(steer.x), steerY: Math.round(steer.y),
      targetDist: Math.round(Math.hypot(chosen.tx - p.x, chosen.ty - p.y)),
      weight: Math.round((g.carriedWeight?.() || 0) * 10) / 10,
      loot: (p.loot || []).length,
      navIndex: raidNav?.index ?? null,
      navLen: raidNav?.points?.length ?? null,
      strikes: raidAnchor?.strikes ?? null
    };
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
  function useEfr43Decider() {
    decider = efr43Decider;
    // 同行者 (2人目の判断) にも同じ彼女の部品を接続する。
    try { root.EFRCompanionMiki?.setDecider?.(decider); } catch { /* 同行者未読込でも止めない */ }
    return true;
  }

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
    persona, goal, playLog: () => ensureState()?.playLog || [],
    talk,
    setTalkGenerator(fn) {
      talkGenerator = typeof fn === "function" ? fn : null;
      return !!talkGenerator;
    },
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
