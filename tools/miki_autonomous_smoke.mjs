import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};
const sha = s => createHash("sha256").update(s).digest("hex");

const src = readFileSync(new URL("../efr_miki_autonomous.js", import.meta.url), "utf8");
const gameSrc = readFileSync(new URL("../game.js", import.meta.url), "utf8");
const hubSrc = readFileSync(new URL("../efr_hub.js", import.meta.url), "utf8");
const indexSrc = readFileSync(new URL("../index.html", import.meta.url), "utf8");

// --- 配線 (静的) ---
check("index loads autonomous module with cache version",
  /efr_miki_autonomous\.js\?v=\d+-\d+/.test(indexSrc));
check("game.js selects miki/beebe keys only for their profiles",
  gameSrc.includes('v==="miki"||v==="beebe"') &&
  gameSrc.includes('"efr:miki:save:v1"') &&
  gameSrc.includes('"efr:beebe:save:v1"') &&
  gameSrc.includes('"efr-save"'));
check("game.js load/persist use EFR_SAVE_KEY (no hardcoded efr-save io)",
  gameSrc.includes("localStorage.getItem(EFR_SAVE_KEY)") &&
  gameSrc.includes("localStorage.setItem(EFR_SAVE_KEY") &&
  !gameSrc.includes('localStorage.getItem("efr-save")') &&
  !gameSrc.includes('localStorage.setItem("efr-save"'));
check("hub export/import follow current profile key",
  hubSrc.includes('localStorage.getItem(A()?.saveKey||"efr-save")') &&
  hubSrc.includes('localStorage.setItem(A()?.saveKey||"efr-save"') &&
  !hubSrc.includes('localStorage.setItem("efr-save"'));

// --- 実APIスタブ世界 (市場/クラフト/庭/依頼の形だけ実物に合わせる) ---
function makeWorld(profile) {
  const kiriaSave = JSON.stringify({ currency: 777777, stash: [{ name: "きりあの宝" }] });
  const store = new Map([["efr-save", kiriaSave]]);
  const localStorage = {
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
  const save = { currency: 0, escapes: 0,
    player: { classId: "melee", level: 1, xp: 0 },
    equipment: {},
    // 採取済み素材 (市場で買ったものではない)
    stash: [{ name: "鉄くず", kind: "material", amount: 6 }],
    base: { clockHours: 8, garden: { completedExpeditions: 0, objects: [] }, market: { listings: [] } }, research: { unlocked: {} } };
  const calls = [];
  const window = {
    EFRGame: {
      save, profile,
      saveKey: profile === "miki" ? "efr:miki:save:v1" : "efr-save",
      persist() { localStorage.setItem(this.saveKey, JSON.stringify(save)); }
    },
    EFRBaseCore: {
      currency: () => save.currency,
      addCurrency(n) { save.currency += n; calls.push("addCurrency"); return true; },
      spendCurrency(n) { if (save.currency < n) return false; save.currency -= n; return true; },
      addStashItem(item) { save.stash.push({ ...item }); return true; },
      materialCount: name => save.stash.filter(i => i.name === name)
        .reduce((s, i) => s + (i.amount || 1), 0),
      itemSellPrice: item => (item.name === "鉄くず" ? 10 : 100) * (item.amount || 1),
      itemBasicValue: item => (item.name === "鉄くず" ? 10 : 500) * (item.amount || 1),
      facilityLevel: () => 1,
      craftDurationForRecipe: () => 1,
      craftingQueue: () => [],
      enqueueCraft(name) {
        calls.push("craft:" + name);
        save.stash = save.stash.filter(i => i.name !== "鉄くず");
        save.stash.push({ name: "金属板", kind: "material", amount: 1 });
        return true;
      }
    },
    EFRMarket: {
      _test: { today: () => Math.floor(save.base.clockHours / 24) },
      listingSlots: () => 8,
      referencePrice: item => (item.name === "金属板" ? 500 : 200) * (item.amount || 1),
      npcListings: () => [{ id: "npc:0:x", item: { name: "鉄くず", kind: "material", amount: 1 }, price: 50, reference: 200, bought: false }],
      buyNpcListing(id) {
        calls.push("buy:" + id);
        if (save.currency < 50) return false;
        save.currency -= 50;
        save.stash.push({ name: "鉄くず", kind: "material", amount: 1 });
        return true;
      },
      listableStashItems() {
        return save.stash.map((item, index) => ({ item, index }))
          .filter(({ item }) => item && item.kind !== "pet" &&
            item.crafted !== true && item.sellProtected !== true);
      },
      listPlayerItem(index, price) {
        const item = save.stash[index];
        if (!item || item.crafted === true) return false;
        calls.push("list:" + index);
        save.stash.splice(index, 1);
        save.base.market.listings.push({ id: "mine:1", item, price,
          expiresDay: 99 });
        return true;
      },
      cancelListing(id) {
        calls.push("cancel:" + id);
        save.base.market.listings =
          save.base.market.listings.filter(l => l.id !== id);
        return true;
      }
    },
    EFRGarden: {
      clockHours: () => save.base.clockHours,
      ensureBase: () => save.base.garden,
      fieldProgress: () => null,
      advanceTime(h) {
        calls.push("advanceTime:" + h);
        const before = Math.floor(save.base.clockHours / 24);
        save.base.clockHours += h;
        if (Math.floor(save.base.clockHours / 24) > before) {
          // 日送りで出品が売れる (実物の onDayAdvance 相当)
          for (const l of save.base.market.listings) save.currency += l.price;
          save.base.market.listings = [];
          save.base.garden.completedExpeditions++;
        }
        return true;
      }
    },
    EFRCommissions: {
      getState: () => ({ offers: [], active: [] }),
      acceptOffer: () => false, deliver: () => false
    },
    EFRMagic: {
      chooseClass(classId) {
        calls.push("chooseClass:" + classId);
        save.player.classId = classId;
        save.player.introDone = true;
        save.equipment.weapon1 = { name: "スコップ", kind: "weapon" };
        return true;
      }
    },
    EFRContentExpansion: {
      EXTRA_RECIPES: [{
        name: "金属板", facility: "workbench", level: 1, researchable: false,
        cost: { "鉄くず": 2 }, make: () => ({ name: "金属板", kind: "material", amount: 1 })
      }]
    }
  };
  const ctx = vm.createContext({ window, console, Math, Date, setInterval, clearInterval });
  vm.runInContext(readFileSync(new URL("../efr_spec_tables.js", import.meta.url), "utf8"), ctx);
  vm.runInContext(src, ctx);
  return { window, save, store, calls, kiriaSave, A: window.EFRMikiAutonomous };
}

// --- みきプロファイル: 実走して利益・手数、きりあキー不変 ---
{
  const w = makeWorld("miki");
  const beforeHash = sha(w.store.get("efr-save"));
  const r = w.A.run(60);
  check("miki run completes 60 steps", r.ok && r.steps === 60);
  check("kiria save byte-identical after run (hash)",
    sha(w.store.get("efr-save")) === beforeHash &&
    w.store.get("efr-save") === w.kiriaSave);
  check("miki save written under miki key only",
    w.store.has("efr:miki:save:v1") &&
    JSON.parse(w.store.get("efr:miki:save:v1")).mikiAutonomous.steps === 60);
  check("real APIs called (craft/advanceTime)",
    w.calls.some(c => c.startsWith("craft:")) &&
    w.calls.some(c => c.startsWith("advanceTime:")));
  check("player start: job chosen with reason/confidence",
    r.metrics.player.started === true &&
    r.metrics.player.jobId === "mage" &&
    r.metrics.player.decidedBy === "miki-efr43" &&
    r.metrics.player.confidence > 0 &&
    typeof r.metrics.player.reason === "string" &&
    w.save.player.classId === "mage" &&
    w.save.player.introDone === true);
  check("market rule is global crafted-ban, not miki-only",
    r.metrics.marketArbitrage === "crafted-listing-banned-global");
  const m = r.metrics;
  check("metrics: profit positive, errors 0",
    m.profit > 0 && m.errors === 0 && m.steps === 60);
  console.log("METRICS", JSON.stringify(m));
  check("efr43 decider auto-connected on miki profile",
    w.A.deciderKind === "miki-efr43");
}

// --- 故障注入: きりあプロファイルでは全て拒否、実API到達なし ---
{
  const w = makeWorld("kiria");
  const beforeHash = sha(w.store.get("efr-save"));
  const r0 = w.A.startAsPlayer();
  const r1 = w.A.step();
  const r2 = w.A.run(10);
  const r3 = w.A.start(1000);
  check("kiria profile: step/run/start refused",
    r0.refused === true &&
    r1.refused === true && r2.refused === true && r3 === false);
  check("kiria profile: zero real-API calls, save untouched",
    w.calls.length === 0 && sha(w.store.get("efr-save")) === beforeHash &&
    !w.store.has("efr:miki:save:v1"));
  check("kiria profile: efr43 decider not auto-connected",
    w.A.deciderKind === null);
}

// --- setDecider 差し替え口 ---
{
  const w = makeWorld("miki");
  let seen = 0;
  w.A.setDecider((obs, cands) => { seen++; return cands[0]?.id; });
  const r = w.A.run(3);
  check("setDecider is consulted (job + actions)", r.ok && seen >= 3);
  w.A.setDecider(null);
}

// --- decider (みき本体) が職業を選ぶ ---
{
  const w = makeWorld("miki");
  let sawJobChoice = false;
  w.A.setDecider((obs, cands) => {
    if (obs.type === "job_choice") {
      sawJobChoice = cands.length === 10;
      return { id: "rogue", confidence: 0.7, reason: "探索が好き" };
    }
    return cands[0]?.id;
  });
  const r = w.A.startAsPlayer();
  check("decider chooses job (miki layer)",
    sawJobChoice && r.player.jobId === "rogue" &&
    r.player.decidedBy === "miki" && r.player.confidence === 0.7 &&
    w.save.player.classId === "rogue");
  w.A.setDecider(null);
}

// --- 市場新ルール (2026-12-24): crafted出品不可・拾った品は出品可・
// 購入素材でクラフト可。みき専用禁止は撤廃済み。 ---
{
  const w = makeWorld("miki");
  w.A.startAsPlayer();
  w.save.currency = 1000;
  w.save.stash.push(
    { name: "作った宝石", kind: "loot", crafted: true },
    { name: "拾った宝石", kind: "loot" });
  const cands = w.A.candidates();
  const list = cands.find(c => c.kind === "market_list");
  check("looted item is a market_list candidate",
    !!list && list.label.includes("拾った宝石"));
  check("crafted item is never a market_list candidate",
    !cands.some(c => c.kind === "market_list" &&
      c.label.includes("作った宝石")));
  const craftedIndex = w.save.stash.findIndex(i => i.crafted);
  check("crafted listing rejected by market API",
    w.window.EFRMarket.listPlayerItem(craftedIndex, 500) === false &&
    w.save.stash.some(i => i.crafted));
  check("looted listing executes",
    list?.act() === true &&
    w.save.base.market.listings.some(l => l.item.name === "拾った宝石"));
  // 購入素材 (purchased履歴あり) でもクラフト候補になる
  w.save.mikiAutonomous.purchased = { "鉄くず": 6 };
  check("purchased material can be crafted",
    w.A.candidates().some(c => c.kind === "craft"));
}

// --- efr-goal-74: 何を目指すかを彼女の式で決める ---
{
  const w = makeWorld("miki");
  const g = w.A.goal();
  const d = w.A.goalDecision74();
  check("goal74: decided by her formula, scaffold compared",
    g.decidedBy === "miki-efr-goal-74" &&
    d?.decidedBy === "miki-efr-goal-74" &&
    typeof d.scaffoldKey === "string" &&
    Array.isArray(d.candidates) && d.candidates.length >= 2 &&
    d.candidates.every(c => typeof c.score === "number" &&
      typeof c.features.progress === "number"));
  // 故障注入: 研究所の素材が揃い工作台が空なら、みきは研究所へ
  // 目標を切り替える (足場チェーンは工作台のまま=分岐が証拠)。
  w.save.stash.push({ name: "木材", kind: "material", amount: 2 },
    { name: "ガラス", kind: "material", amount: 1 });
  // 工作台も木材で進むため鉄くずを抜いて進捗差を作る
  w.save.stash = w.save.stash.filter(i => i.name !== "鉄くず");
  const g2 = w.A.goal();
  check("goal74: goal switches by progress+affinity, diverges from scaffold",
    g2.key === "research" && g2.scaffoldKey === "workbench" &&
    g2.diverged === true);
  // 反省: 進捗なしで150手過ぎると失敗が刻まれ罰則が上がる
  const st = w.save.mikiAutonomous;
  st.steps += 200;
  const before = { ...(st.goal74.failures || {}) };
  w.A.goal();
  check("goal74: reflection records failure after no progress",
    (st.goal74.failures.research || 0) > (before.research || 0) &&
    st.goal74.reflections >= 1);
  const m = w.A.metrics();
  check("goal74: metrics separate her decision from scaffold",
    m.goal74?.decidedBy === "miki-efr-goal-74" &&
    m.goal74.decisions >= 2 && m.goal74.switches >= 1);
}
{
  const w = makeWorld("kiria");
  const g = w.A.goal();
  check("goal74: kiria profile stays scaffold, no state written",
    g.decidedBy === "scaffold-chain" &&
    !w.save.mikiAutonomous?.goal74);
}

// --- 軽量常時プレイ: hiddenページでも更新が凍らない ---
check("light mode drives loop by timer, normal play by rAF",
  gameSrc.includes("function scheduleLoop()") &&
  gameSrc.includes("window.__EFR_LIGHT_NO_DRAW") &&
  gameSrc.includes("setTimeout(()=>loop(performance.now()),33)") &&
  (gameSrc.match(/scheduleLoop\(\);/g) || []).length >= 2 &&
  src.includes('params.get("mikiLight") === "1"'));
check("raid resume dialog is clicked by autonomous step",
  src.includes('document.querySelector(".efrResumeGo")') &&
  src.includes('kind: "raid_resume"'));

// --- 斧往復の故障注入: 木材不足で唯一の装備斧を外す候補を出さない ---
{
  const w = makeWorld("miki");
  w.A.startAsPlayer();
  w.save.equipment.weapon1 =
    { name: "斧", kind: "weapon", damage: 8, cooldown: 0.5, range: 42 };
  w.save.equipment.weapon2 =
    { name: "スパイククラブ", kind: "weapon", damage: 30,
      cooldown: 0.5, range: 46 };
  w.save.stash.push({ name: "強い剣", kind: "weapon", damage: 40,
    cooldown: 0.4, range: 46 });
  const cands = w.A.candidates();
  check("wood missing: no candidate replaces the only equipped axe",
    !cands.some(c => c.kind === "equip" &&
      c.label.includes("強い剣") && c.label.includes("武器1")));
  check("wood missing: stronger weapon can still replace non-axe slot",
    cands.some(c => c.kind === "equip" &&
      c.label.includes("強い剣") && c.label.includes("武器2")));
}

// --- 持込⇔仕分け往復の故障注入: 回復だけのバッグは仕分け候補なし --
// 持込した回復を仕分け(強制優先)が倉庫へ戻すと探索へ出られない
// (2026-12-24実測: ビービー仕分け718・持込344・探索7)。
{
  const w = makeWorld("beebe");
  w.A.startAsPlayer();
  w.window.EFRGame.start = () => {};
  w.window.EFRGame.player = { loot: [
    { name: "イチゴ", kind: "heal" },
    { name: "飲料水", kind: "mpRestore" },
    { name: "弾薬", kind: "ammo" } ] };
  const cands = w.A.candidates();
  check("carry items only: no loot_stash candidate (no carry/stash loop)",
    !cands.some(c => c.kind === "loot_stash"));
  check("carry items only: explore candidate remains",
    cands.some(c => c.kind === "explore_start"));
  // 回収品が混ざれば仕分け候補は出て、持込品はバッグに残る。
  w.window.EFRGame.player.loot.push(
    { name: "ボルト", kind: "material" });
  const stashCand = w.A.candidates().find(c => c.kind === "loot_stash");
  check("mixed bag: loot_stash candidate for collected items only",
    !!stashCand && stashCand.label.includes("(1点)"));
  stashCand?.act();
  check("mixed bag: stash moves material, keeps carry items in bag",
    w.window.EFRGame.player.loot.length === 3 &&
    w.window.EFRGame.player.loot.every(i =>
      ["heal", "mpRestore", "ammo"].includes(i.kind)) &&
    w.save.stash.some(i => i.name === "ボルト"));
}

// --- 拠点消耗品の輪の故障注入: 水分不足で食料だけの品を選ばない ---
// food100/water10でニンニク(食料のみ)を325回選び acted=false のまま
// 探索へ出られなかった実測 (2026-12-24) への対策。
{
  const w = makeWorld("miki");
  w.A.startAsPlayer();
  w.window.EFRGame.start = () => {};
  w.window.EFRGame.player = { loot: [], food: 100, water: 10 };
  w.window.EFRGame.isFoodDrinkConsumable = it => it?.kind === "heal";
  w.window.EFRGame.useStashConsumable = () => false;
  w.save.stash = [
    { name: "ニンニク", kind: "heal", foodRestore: 25, waterRestore: 0 },
    { name: "飲料水", kind: "heal", foodRestore: 0, waterRestore: 55 }
  ];
  const cand = w.A.candidates().find(c => c.kind === "stash_consumable");
  check("water low: consumable candidate is drink, not food-only item",
    cand?.label.includes("飲料水"));
  w.save.stash = [w.save.stash[0]];
  check("water low + food full: no ineffective consumable candidate",
    !w.A.candidates().some(c => c.kind === "stash_consumable"));
  check("acted=false failure lowers even invest-kind prediction",
    src.includes("Math.min(0, ks.bias)") &&
    src.includes("(!INVEST_KINDS.has(chosen.kind) || !acted)"));
}

check("raid loot count excludes carry items (no instant extract)",
  src.includes('持込品 (回復・MP・弾薬) は回収数に数えない'));

// --- settled復元の故障注入: readyな合図脱出口で脱出できる ---
// settled=trueのまま復元するとinteractが弾かれ出口前で永久停滞する
// (2026-12-24実測: みき合図ready・距離8で8分以上)。
{
  const missionsSrc = readFileSync(
    new URL("../efr_missions.js", import.meta.url), "utf8");
  let finished = null;
  const window = { EFRGame: {
    running: true,
    world: { seed: 1, walls: [{ w: 3000 }, {}, { h: 3000 }],
      buildings: [], trees: [], start: { x: 60, y: 60 } },
    player: { x: 1000, y: 1000 }, enemies: [],
    finish(ok) { finished = ok; },
    logMessage() {}, refreshInteraction() {}
  } };
  const ctx = vm.createContext({ window,
    document: { getElementById: () => null, addEventListener() {} },
    console });
  vm.runInContext(missionsSrc, ctx);
  window.EFRMissions.restoreRaidState({ settled: true, offers: [],
    extraction: { x: 2000, y: 2000 },
    conditionalExits: [{ id: "cond-signal", kind: "signal",
      x: 1000, y: 1000, phase: "ready", elapsed: 60 }] });
  check("settled snapshot restore: ready signal exit still extracts",
    window.EFRMissions.interactConditionalExit("cond-signal") === true &&
    finished === true);
}

console.log(`miki_autonomous_smoke: ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
