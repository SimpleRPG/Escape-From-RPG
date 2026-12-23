/*
 * efr_miki_autonomous.js — みき裏自律プレイ (系統A) の実ゲーム配線
 *
 * きりあの訂正 (2026-12-23): みきは裏で自分のEFRセーブを自律プレイし
 * (拠点/経済/クラフト/市場/庭/依頼、予測→行動→反省)、探索だけ
 * きりあと一緒にやる (系統B = efr_companion_miki.js)。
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
 * 候補は実APIのみ: EFRMarket.buyNpcListing/listPlayerItem、
 * EFRBaseCore.enqueueCraft/sellStashItem/purchaseShopProduct/
 * upgradeFacility、EFRGarden.harvest/waterAll/advanceTime、
 * EFRCommissions.acceptOffer/deliver。市場価格の修正はしない。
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
  // 初回だけの開始キット (sim側 miki_autonomous.py の初期条件と同等)。
  // みきのセーブにだけ入る。きりあのセーブには一切触れない。
  const SEED_CASH = 5000;
  const SEED_MATERIALS = { "鉄くず": 5, "電子部品": 2, "布": 3 };

  let decider = null;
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
        kinds: {}, history: [], mix: {}
      };
    }
    const st = g.save.mikiAutonomous;
    if (!st.kinds || typeof st.kinds !== "object") st.kinds = {};
    if (!Array.isArray(st.history)) st.history = [];
    if (!st.mix || typeof st.mix !== "object") st.mix = {};
    return st;
  }

  function seedIfFresh(st) {
    if (st.seeded) return false;
    const b = B();
    if (!b) return false;
    b.addCurrency?.(SEED_CASH);
    for (const [name, amount] of Object.entries(SEED_MATERIALS)) {
      b.addStashItem?.({ name, kind: "material", amount, slots: 1, weight: 1 },
        { silent: true });
    }
    st.seeded = true;
    st.startWorth = worth();
    st.startClockHours = clockHours();
    G()?.persist?.();
    return true;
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

  // 純資産の近似: 現金 + 倉庫の店売り価値 + 出品中 (売れる見込み 0.9)。
  function worth() {
    const g = G(), b = B();
    if (!g || !b) return 0;
    let v = Number(b.currency?.() || 0);
    for (const item of g.save.stash || []) {
      if (item && typeof item === "object") {
        v += Number(b.itemSellPrice?.(item) || 0);
      }
    }
    const listings = g.save.base?.market?.listings || [];
    for (const l of listings) v += Number(l.price || 0) * 0.9;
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

    // 市場: 参照価格より安いNPC出品を買う (転売/素材用)。
    if (m?.npcListings && m?.buyNpcListing) {
      for (const l of m.npcListings(day) || []) {
        if (l.bought || l.price > cash) continue;
        const ev = l.reference * 0.93 - l.price;
        if (ev <= 0) continue;
        out.push({
          id: "market_buy:" + l.id, kind: "market_buy", dur: 0.25, ev,
          label: `市場買い ${l.item?.name} ${l.price} (参照${l.reference})`,
          act: () => m.buyNpcListing(l.id)
        });
      }
    }
    // 市場: 倉庫品を参照価格で出品 (店売りより高ければ)。
    if (m?.listPlayerItem && m?.referencePrice) {
      const slots = Number(m.listingSlots?.() || 8);
      const used = (g.save.base?.market?.listings || []).length;
      if (used < slots) {
        (g.save.stash || []).forEach((item, index) => {
          if (!item || typeof item !== "object" || item.kind === "pet") return;
          if (item.sellProtected === true) return;
          const ref = Number(m.referencePrice(item, day) || 0);
          const sell = Number(b.itemSellPrice?.(item) || 0);
          const ev = ref * 0.93 - sell; // 手数料・売れ残り込みの近似
          if (ref <= 0 || ev <= 0) return;
          out.push({
            id: "market_list:" + index + ":" + item.name,
            kind: "market_list", dur: 0.25, ev,
            label: `市場出品 ${item.name} ${ref} (店売り${sell})`,
            act: () => m.listPlayerItem(index, ref)
          });
        });
      }
    }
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
    // 待つ: 時間を進めて市場判定・クラフト完成を回す。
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
      craftQueue: (b?.craftingQueue?.() || []).length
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
    seedIfFresh(st);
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
        const picked = decider(observe(),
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
    const ms = Math.max(1000, Number(intervalMs) || 60000);
    timer = setInterval(() => { try { step(); } catch { errors++; } }, ms);
    return true;
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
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
      recent: st.history.slice(-5)
    };
  }

  root.EFRMikiAutonomous = {
    MIKI_SAVE_KEY, isMikiProfile, observe, candidates, step, run,
    start, stop, metrics, worth,
    setDecider(fn) { decider = typeof fn === "function" ? fn : null; },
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
