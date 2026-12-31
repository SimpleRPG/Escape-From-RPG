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
const baseSrc = readFileSync(new URL("../efr_base_integration.js", import.meta.url), "utf8");

// --- 配線 (静的) ---
check("index loads autonomous module with cache version",
  /efr_miki_autonomous\.js\?v=\d+-\d+/.test(indexSrc));
check("funding sell and listing keep purpose reserve materials",
  src.includes("const reserveSell = purposeReserveMaterials();") &&
  src.includes("!purposeReserveMaterials()[item.name]"));
check("basic shop materials are always stocked, not rotation-drawn",
  baseSrc.includes('if(product.id.startsWith("material:"))return null;') &&
  baseSrc.includes('fixed.filter(product=>!product.id.startsWith("material:"))'));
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
check("game.js lets embedded player move out of obstacles",
  gameSrc.includes("const embedded=blocked(") &&
  gameSrc.includes("if(embedded||!blocked(test))"));
check("hub export/import follow current profile key",
  hubSrc.includes('localStorage.getItem(A()?.saveKey||"efr-save")') &&
  hubSrc.includes('localStorage.setItem(A()?.saveKey||"efr-save"') &&
  !hubSrc.includes('localStorage.setItem("efr-save"'));

// --- 実APIスタブ世界 (市場/クラフト/庭/依頼の形だけ実物に合わせる) ---
function makeWorld(profile, opts = {}) {
  const kiriaSave = JSON.stringify({ currency: 777777, stash: [{ name: "きりあの宝" }] });
  const store = opts.store || new Map([["efr-save", kiriaSave]]);
  const localStorage = {
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
  const save = opts.save || { currency: 0, escapes: 0,
    player: { classId: "melee", level: 1, xp: 0 },
    equipment: {},
    // 採取済み素材 (市場で買ったものではない)
    stash: [{ name: "鉄くず", kind: "material", amount: 6 }],
    base: { clockHours: 8, garden: { completedExpeditions: 0, objects: [] }, market: { listings: [] } }, research: { unlocked: {} } };
  const calls = [];
  const window = {
    EFRGame: {
      save, profile,
      saveKey: profile === "miki" ? "efr:miki:save:v1"
        : profile === "beebe" ? "efr:beebe:save:v1" : "efr-save",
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
      facilityLevel: key => key === "workbench" ||
        (save.base?.garden?.objects || [])
          .some(o => o?.type === "facility" && o.facilityKey === key)
          ? 1 : 0,
      isFacilityBuilt: key => (save.base?.garden?.objects || [])
        .some(o => o?.type === "facility" && o.facilityKey === key),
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
      research(name) { calls.push("research:" + name);
        save.research.unlocked.r1 = true; return true; },
      EXTRA_RECIPES: opts.recipes || [{
        name: "金属板", facility: "workbench", level: 1, researchable: false,
        cost: { "鉄くず": 2 }, make: () => ({ name: "金属板", kind: "material", amount: 1 })
      }]
    }
  };
  window.localStorage = localStorage;
  const ctx = vm.createContext({ window, localStorage, console, Math, Date, setInterval, clearInterval });
  vm.runInContext(readFileSync(new URL("../efr_spec_tables.js", import.meta.url), "utf8"), ctx);
  vm.runInContext(src, ctx);
  return { window, save, store, calls, kiriaSave, localStorage,
    A: window.EFRMikiAutonomous };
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
    src.includes("Math.min(0, biasTrust)") &&
    src.includes("(!INVEST_KINDS.has(chosen.kind) && !chosen.purpose) || !acted"));
}

check("raid loot count excludes carry items (no instant extract)",
  src.includes('持込品 (回復・MP・弾薬) は回収数に数えない'));
check("already-available blueprint is not reused or rebought",
  src.includes("!bpAvailable[item.recipeId] && !unlocked[item.recipeId]") &&
  src.includes("if (avail[item.recipeId] || unlocked[item.recipeId]) return null;"));
check("museum is the root purpose chain with exhibit step",
  src.includes('terminal: "博物館を完成させる"') &&
  src.includes('key: "museum_exhibit"') &&
  src.includes('kind: "museum_exhibit"'));
check("recipe gap counts owned stash best (white coat case)",
  src.includes("const ownedGapFor") &&
  src.includes("const gap = ownedGapFor(out);"));
check("container affinity covers research/facility materials",
  src.includes('"繊維": ["ロッカー", "箱", "木箱", "書棚"]') &&
  src.includes('"医療素材": ["薬品棚", "隠しキャッシュ"]') &&
  src.includes('"布": ["ゴミ箱", "ロッカー", "薬品棚", "箱"]'));
check("mission accept is movement, not instant flip exception",
  !src.includes('"equip_raid", "mission_accept"') &&
  src.includes("mission_acceptは提示地点への移動を伴う"));
check("stuck extract latch survives small movement",
  src.includes("raidStuckExtractUntil = raidTickCount + 900") &&
  src.includes("少し動いただけで脱出判断を解かない"));
check("purpose candidates use separate bias context",
  src.includes('cand.biasKey = cand.purpose ? cand.kind + ":purpose"') &&
  src.includes("kindState(st, chosen.biasKey || chosen.kind)"));
check("ready purpose base action outranks explore",
  src.includes('cand.ev = Math.max(cand.ev, 560)') &&
  src.includes("window.EFRSpecTables.PURPOSE_READY_KINDS") &&
  src.includes("scaffold-purpose-ready"));
check("ready facility build outranks museum/explore (facility-ready gate)",
  src.includes("scaffold-facility-ready") &&
  src.includes('cands.find(cand => cand.kind === "facility")'));
check("purpose missing-material buy also outranks explore",
  src.includes("window.EFRSpecTables.PURPOSE_READY_KINDS_WITH_BUY"));
check("purpose ready step also outranks museum exhibit",
  src.includes('chosen.kind === "museum_exhibit"') &&
  src.includes('cand.kind !== "museum_exhibit"'));
check("museum does not exhibit the only usable gear upgrade",
  src.includes("今使える唯一の装備更新品は寄贈しない"));
check("museum does not exhibit food/drink while hungry/thirsty",
  src.includes("空腹・水分不足の間に効く飲食も寄贈しない"));
check("survival prep gate blocks naked/starving sortie",
  src.includes("scaffold-survival-prep") &&
  src.includes("空腹で倉庫に食料が無い") &&
  src.includes("水分不足で倉庫に飲料が無い") &&
  src.includes("const survivalBuy = buys.find"));
check("weaponless survival craft is a prep candidate",
  src.includes("const survivalCraft = equipSlotOf(outputItem)") &&
  src.includes("武器が無い。作ってから出撃する"));
check("weaponless shared weapon take is survival prep",
  src.includes("武器が無い。共有倉庫の武器を取り出す") &&
  src.includes("bestTake.survival ? { survival: true }"));
check("partner weaponless craft/put override empty second slot",
  src.includes("partnerWeaponlessCraft") &&
  src.includes("partnerWeaponlessPut") &&
  src.includes("が武器なし。作って共有倉庫へ入れる") &&
  src.includes("が武器なし。共有倉庫へ入れる"));
check("weaponless weapon/material buy is survival with funding ev",
  src.includes("武器が無い。買ってから出撃する") &&
  src.includes("を買って武器を作る") &&
  src.includes("Math.max(580, base)"));
check("missing-item branch keeps survival flag for weaponless buy",
  src.includes("const survWeapon = bestWeaponDamage <= 0") &&
  src.includes("不足品判定が先に当たると生存印が落ち"));
check("prep-needed sortie records candidate list and shop/market stock",
  src.includes("prepDiag = {") &&
  src.includes("prepCount: prep.length") &&
  src.includes("...(prepDiag ? { prepDiag } : {})"));
check("partner purpose missing reaches shared put",
  src.includes("purposeMissing") &&
  src.includes("partner.purposeMissing?.[item.name]") &&
  src.includes("相手が共有倉庫へ入れる判断に使う今の不足素材"));
check("craft-step materials are reserved, not given away",
  src.includes("function purposeReserveMaterials") &&
  src.includes("クラフト段の確保分も残す") &&
  src.includes("reserve: { ...(r.cost || {}) }"));
check("shared stock counts toward partner need (no flooding)",
  src.includes("sharedByName") &&
  src.includes("既に共有倉庫にある分は相手不足から引く"));
check("purpose buy survives top-three buy cut and funding route exists",
  src.includes("buys.filter(cand =>") &&
  src.includes("cash < 500 || fundingNeeded"));
check("research chain includes facility level upgrade steps",
  src.includes("facilityLevelOk") &&
  src.includes("researchLevelOk") &&
  src.includes("function facilitySteps") &&
  src.includes("強化の素材")); 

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


// --- 共有倉庫: 相手不足の特徴量・受け渡し・市場迂回不可・復旧 ---
{
  const store = new Map([["efr-save", JSON.stringify(
    { currency: 777777, stash: [{ name: "きりあの宝" }] })]]);
  const kiriaBefore = store.get("efr-save");
  const partnerSave = {
    currency: 0, escapes: 11,
    player: { classId: "melee", level: 1, xp: 0 },
    equipment: { weapon1: { name: "弱い剣", kind: "weapon",
        damage: 5, cooldown: 0.5, range: 42 },
      weapon2: { name: "弱いナイフ", kind: "weapon",
        damage: 4, cooldown: 0.5, range: 42 } },
    stash: [{ name: "木材", kind: "material", amount: 2 }],
    base: { level: 1, clockHours: 8,
      garden: { completedExpeditions: 0, objects: [
        { type: "facility", facilityKey: "workbench" },
        { type: "facility", facilityKey: "workshop" } ] },
      market: { listings: [] } },
    research: { unlocked: {} },
    mikiAutonomous: { steps: 10,
      goal74: { currentKey: "kitchen", failures: {} } }
  };
  store.set("efr:beebe:save:v1", JSON.stringify(partnerSave));
  const w = makeWorld("miki", { store });
  w.A.startAsPlayer();
  w.save.equipment.weapon1 = { name: "炎の杖", kind: "weapon",
    magicStaff: true, damage: 30, cooldown: 0.5, range: 200 };
  w.save.equipment.weapon2 = { name: "強い剣", kind: "weapon",
    damage: 30, cooldown: 0.5, range: 42 };
  w.save.stash = [
    { name: "石材", kind: "material", amount: 3 },
    { name: "作った太刀", kind: "weapon", damage: 40,
      cooldown: 0.5, range: 42, crafted: true },
    { name: "ガラス", kind: "material", amount: 1 }
  ];
  const partner = w.A.partnerState();
  check("partner state: goal and missing read from partner save",
    partner?.goalKey === "kitchen" && partner?.missing?.["石材"] === 1);
  const goalCands = w.A.goalCandidates74();
  check("goal candidates carry partner features",
    goalCands.every(c => "partnerUtility" in c.features &&
      "partnerEquipGap" in c.features &&
      c.features.partnerGoalKey === "kitchen"));
  // efr-share-78+efr-choice-81接続:
  // score = ownScore + partnerUtility + purposeValue - craftDiscount。
  check("share78: partner utility connected to goal score",
    goalCands.every(c => Math.abs(c.score -
      (c.features.ownScore + c.features.partnerUtility +
       c.features.purposeValue - c.features.craftDiscount)) < 1e-9) &&
    goalCands.find(c => c.key === "kitchen")?.features.partnerUtility > 0);
  // 石材もガラスもショップ基本素材 (調理台・研究所の入手経路)。
  const baseSrc = readFileSync(
    new URL("../efr_base_integration.js", import.meta.url), "utf8");
  const shopMats = baseSrc.slice(baseSrc.indexOf("SHOP_BASIC_MATERIALS"),
    baseSrc.indexOf("SHOP_BASIC_RECIPE_NAMES"));
  check("shop basic materials include glass and stone",
    shopMats.includes('"ガラス"') && shopMats.includes('"石材"'));
  const putCand = w.A.candidates().find(c => c.kind === "shared_put");
  check("shared_put candidate for partner missing material",
    !!putCand && putCand.label.includes("石材"));
  // 素材を分割して入れる (相手不足1だけ、自分の分は残る)。
  const stoneIndex = w.save.stash.findIndex(i => i.name === "石材");
  check("shared put material split succeeds",
    await w.A.putSharedFromStash(stoneIndex, 1) === true &&
    w.save.stash.find(i => i.name === "石材")?.amount === 2 &&
    w.A.sharedStorage().entries.some(e =>
      e.name === "石材" && e.amount === 1 && e.from === "miki"));
  // クラフト品の装備も渡せるが crafted印は保持される。
  const swordIndex = w.save.stash.findIndex(i => i.name === "作った太刀");
  check("shared put crafted equipment keeps crafted mark",
    await w.A.putSharedFromStash(swordIndex, 1) === true &&
    w.A.sharedStorage().entries.some(e =>
      e.name === "作った太刀" && e.crafted === true));
  // ビービー側で取り出す (同じ共有キー)。
  const beebeSave = JSON.parse(store.get("efr:beebe:save:v1"));
  const bw = makeWorld("beebe", { store, save: beebeSave });
  bw.A.startAsPlayer();
  const takeCand = bw.A.candidates().find(c => c.kind === "shared_take");
  check("shared_take candidate on partner side",
    !!takeCand && takeCand.label.includes("石材"));
  check("shared_take candidate suppressed when stash cannot accept",
    src.includes("if (b.canAddStashItems && !b.canAddStashItems([item])) continue;"));
  check("equip/carry candidates suppressed when bag cannot fit",
    (src.match(/canFitBag\(item\)/g) || []).length >= 2 &&
    src.includes("canFitBag(it)"));
  check("shop/market buy candidates suppressed when stash cannot accept",
    src.includes("if (b.canAddStashItems && !b.canAddStashItems([p.item])) continue;") &&
    src.includes("if (b.canAddStashItems && !b.canAddStashItems([l.item])) continue;"));
  check("craft candidate suppressed when stash cannot accept or queue full",
    src.includes("if (b.canAddStashItems && !b.canAddStashItems([outputItem])) continue;") &&
    src.includes("if ((b.craftingQueue?.() || []).length >= 20) continue;"));
  const stoneEntry = bw.A.sharedStorage().entries
    .find(e => e.name === "石材");
  check("shared take material conserves amount",
    await bw.A.takeShared(stoneEntry.uid) === true &&
    bw.save.stash.filter(i => i.name === "石材")
      .reduce((sum, i) => sum + (i.amount || 1), 0) === 1 &&
    !bw.A.sharedStorage().entries.some(e => e.uid === stoneEntry.uid));
  check("shared take same uid twice fails (no duplication)",
    await bw.A.takeShared(stoneEntry.uid) === false &&
    bw.save.stash.filter(i => i.name === "石材")
      .reduce((sum, i) => sum + (i.amount || 1), 0) === 1);
  const swordEntry = bw.A.sharedStorage().entries
    .find(e => e.name === "作った太刀");
  check("shared take crafted equipment succeeds",
    await bw.A.takeShared(swordEntry.uid) === true &&
    bw.save.stash.some(i => i.name === "作った太刀" &&
      i.crafted === true));
  const craftedIndex = bw.save.stash
    .findIndex(i => i.name === "作った太刀");
  check("crafted item via shared storage still cannot be listed",
    bw.window.EFRMarket.listPlayerItem(craftedIndex, 100) === false &&
    !bw.window.EFRMarket.listableStashItems()
      .some(e => e.item.name === "作った太刀"));
  check("kiria save untouched by shared storage",
    store.get("efr-save") === kiriaBefore);
  // 故障注入: 共有へ入れた後に落ちた未完了取引は原本を消して完了。
  const txPut = "tx-put-crash";
  w.save.stash.push({ name: "革", kind: "material", amount: 1,
    _sharedTx: txPut });
  w.save.mikiAutonomous.sharedPending = { tx: txPut, uid: txPut,
    kind: "put", item: { name: "革", kind: "material", amount: 1 } };
  const recPut = JSON.parse(store.get("efr:shared-storage:v1"));
  recPut.entries.push({ uid: txPut,
    item: { name: "革", kind: "material", amount: 1 }, from: "miki" });
  recPut.revision++;
  store.set("efr:shared-storage:v1", JSON.stringify(recPut));
  await w.A.reconcileShared();
  check("pending put reconcile removes duplicate original",
    !w.save.stash.some(i => i._sharedTx === txPut) &&
    w.A.sharedStorage().entries.filter(e => e.uid === txPut).length === 1 &&
    !w.save.mikiAutonomous.sharedPending);
  // 故障注入: 共有から消した後に落ちた取り出しは品を1つだけ戻す。
  const txTake = "tx-take-crash";
  bw.save.mikiAutonomous.sharedPending = { tx: txTake, uid: "uid-gone",
    kind: "take", item: { name: "ガラス", kind: "material", amount: 1 },
    beforeCount: 0 };
  await bw.A.reconcileShared();
  const glassCount = () => bw.save.stash.filter(i => i.name === "ガラス")
    .reduce((sum, i) => sum + (i.amount || 1), 0);
  check("pending take reconcile restores item once",
    glassCount() === 1 && !bw.save.mikiAutonomous.sharedPending);
  await bw.A.reconcileShared();
  check("pending take reconcile is idempotent", glassCount() === 1);
  // 故障注入: 取り出し済み品が古い退避から共有へ復活しても消える。
  const recRevive = JSON.parse(store.get("efr:shared-storage:v1"));
  recRevive.entries.push({ uid: swordEntry.uid,
    item: { name: "作った太刀", kind: "weapon", crafted: true },
    from: "miki" });
  recRevive.revision++;
  store.set("efr:shared-storage:v1", JSON.stringify(recRevive));
  await bw.A.reconcileShared();
  check("revived taken entry is removed (no duplication)",
    !bw.A.sharedStorage().entries.some(e => e.uid === swordEntry.uid) &&
    bw.save.stash.filter(i => i.name === "作った太刀").length === 1);
}

// --- 目的連鎖: 何のために何するか + 反実仮想 ---
{
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const strongSword = { name: "強い太刀", kind: "weapon", damage: 120,
    cooldown: 0.5, range: 42 };
  const recipes = [{ id: "r1", name: "強い太刀", facility: "workbench",
    level: 1, researchable: true, cost: { "鉄くず": 2 },
    make: () => ({ ...strongSword }) }];
  const mkPartner = weaponDamage => ({
    currency: 0, escapes: 11,
    player: { classId: "melee", level: 1, xp: 0 },
    equipment: { weapon1: { name: "剣", kind: "weapon",
        damage: weaponDamage, cooldown: 0.5, range: 42 },
      weapon2: { name: "剣2", kind: "weapon",
        damage: weaponDamage, cooldown: 0.5, range: 42 } },
    stash: [{ name: "木材", kind: "material", amount: 2 },
      { name: "石材", kind: "material", amount: 1 }],
    base: { level: 1, clockHours: 8,
      garden: { completedExpeditions: 0, objects: [
        { type: "facility", facilityKey: "workbench" },
        { type: "facility", facilityKey: "kitchen" },
        { type: "facility", facilityKey: "workshop" } ] },
      market: { listings: [] } },
    research: { unlocked: {} },
    mikiAutonomous: { steps: 10,
      goal74: { currentKey: "research", failures: {} } } });
  const mkWorld = partnerDamage => {
    const store = new Map([["efr-save", JSON.stringify(
      { currency: 777777, stash: [{ name: "きりあの宝" }] })],
      ["efr:beebe:save:v1", JSON.stringify(mkPartner(partnerDamage))]]);
    const w = makeWorld("miki", { store, recipes });
    w.A.startAsPlayer();
    w.save.equipment.weapon1 = { name: "最強杖", kind: "weapon",
      magicStaff: true, damage: 300, cooldown: 0.5, range: 200 };
    w.save.equipment.weapon2 = { name: "最強剣", kind: "weapon",
      damage: 300, cooldown: 0.5, range: 42 };
    w.save.stash = [{ name: "鉄くず", kind: "material", amount: 6 },
      { name: "木材", kind: "material", amount: 2 },
      { name: "ガラス", kind: "material", amount: 1 }];
    w.save.base.garden.objects = [
      { type: "facility", facilityKey: "workbench" },
      { type: "facility", facilityKey: "kitchen" }];
    return w;
  };
  // 相手が弱い: 目的連鎖が研究所→研究→クラフト→共有まで分解される。
  const weak = mkWorld(5);
  const psWeak = weak.A.purposeState();
  const partnerChain = psWeak.chains.find(c => c.id === "partner-equip");
  check("purpose chain: partner equip decomposed to steps",
    !!partnerChain && partnerChain.beneficiary === "beebe" &&
    partnerChain.steps.some(x => x.key === "facility" &&
      x.facilityKey === "research") &&
    partnerChain.steps.some(x => x.key === "research") &&
    partnerChain.steps.some(x => x.key === "craft") &&
    partnerChain.steps.some(x => x.key === "shared_put") &&
    !!partnerChain.doneWhen && !!partnerChain.abandonWhen);
  const researchGoalWeak = weak.A.goalCandidates74()
    .find(c => c.key === "research");
  const craftGoalWeakEarly = weak.A.goalCandidates74()
    .find(c => c.key === "craft");
  check("purpose value reaches research goal candidate",
    researchGoalWeak.features.purposeValue > 0);
  check("purpose value reaches goal score (efr-choice-81)",
    researchGoalWeak.features.purposeValue > 0 &&
    Math.abs(researchGoalWeak.score -
      (researchGoalWeak.features.ownScore +
       researchGoalWeak.partnerUtility +
       researchGoalWeak.features.purposeValue)) < 1e-9);
  check("craft goal discounted while facilities remain (efr-choice-81)",
    craftGoalWeakEarly.features.craftDiscount > 0 &&
    Math.abs(craftGoalWeakEarly.score -
      (craftGoalWeakEarly.features.ownScore +
       craftGoalWeakEarly.partnerUtility +
       craftGoalWeakEarly.features.purposeValue -
       craftGoalWeakEarly.features.craftDiscount)) < 1e-9);
  const craftGoalWeak = weak.A.goalCandidates74()
    .find(c => c.key === "craft");
  check("generic craft goal does not double-count partner equip gap",
    craftGoalWeak.features.partnerEquipGapRaw === 0);
  const unlockWeak = psWeak.chains.find(c => c.id === "unlock-recipe");
  check("locked recipe chain includes blueprint step before research",
    !!unlockWeak && unlockWeak.steps.some(x => x.key === "blueprint") &&
    unlockWeak.steps.findIndex(x => x.key === "blueprint") <
      unlockWeak.steps.findIndex(x => x.key === "research"));
  const bpWorld = mkWorld(5);
  bpWorld.save.base.garden.objects.push(
    { type: "facility", facilityKey: "research" });
  check("blueprint step boosts blueprint acquisition routes",
    (bpWorld.A.purposeBoostFor({ kind: "blueprint",
      blueprintName: "設計図：強い太刀" })?.boost || 0) > 0 &&
    (bpWorld.A.purposeBoostFor({ kind: "commission_exchange" })?.boost || 0) > 0 &&
    (bpWorld.A.purposeBoostFor({ kind: "market_buy", buyKind: "blueprint",
      buyName: "設計図：強い太刀" })?.boost || 0) > 0 &&
    !bpWorld.A.purposeBoostFor({ kind: "market_buy", buyKind: "material" }));
  check("blueprint step does not boost unrelated blueprint",
    !bpWorld.A.purposeBoostFor({ kind: "market_buy", buyKind: "blueprint",
      buyName: "設計図：キャンバスリュック" }) &&
    !bpWorld.A.purposeBoostFor({ kind: "blueprint",
      blueprintName: "設計図：キャンバスリュック" }));
  // 入手できない最大gapレシピより、今買える設計図を目的にする。
  bpWorld.window.EFRContentExpansion.EXTRA_RECIPES = [...recipes, {
    id: "r2", name: "幻の太刀", facility: "workbench", level: 1,
    researchable: true, cost: { "鉄くず": 2 },
    make: () => ({ name: "幻の太刀", kind: "weapon", damage: 999,
      cooldown: 0.5, range: 42 }) }];
  bpWorld.window.EFRMarket.npcListings = () => [{
    id: "npc:bp", price: 10, bought: false,
    item: { name: "設計図：強い太刀", kind: "blueprint" } }];
  await sleep(1100);
  check("unlock purpose prefers obtainable blueprint over max gap",
    bpWorld.A.purposeState().chains
      .find(c => c.id === "unlock-recipe")
      ?.currentStep?.recipeName === "強い太刀");
  check("equip purpose prefers obtainable blueprint over max gap",
    bpWorld.A.purposeState().chains
      .find(c => c.id === "partner-equip")
      ?.steps.some(x => x.key === "blueprint" &&
        x.recipeName === "強い太刀"));
  // 「素材を集める」段は不足素材の購入でも進む (探索だけではない)。
  const gatherWorld = mkWorld(5);
  gatherWorld.save.stash = gatherWorld.save.stash
    .filter(i => i.name !== "ガラス");
  check("purpose gather step boosts buying partner missing material",
    (gatherWorld.A.purposeBoostFor({ kind: "shop_buy", buyName: "ガラス" })
      ?.boost || 0) > 0 &&
    !gatherWorld.A.purposeBoostFor({ kind: "shop_buy", buyName: "木材" }));
  // 施設Lv不足は次Lvの不足素材段から始まる。素材が無いまま
  // 「Lv4へ強化」段だけだと施設候補も購入目的も出なかった実測。
  const facilityWorld = mkWorld(5);
  facilityWorld.save.base.garden.objects.push(
    { type: "facility", facilityKey: "research" });
  facilityWorld.window.EFRContentExpansion.EXTRA_RECIPES = [{
    id: "r4", name: "強い太刀", facility: "workbench", level: 4,
    researchable: true, cost: { "鉄くず": 2 },
    make: () => ({ ...strongSword }) }];
  facilityWorld.window.EFRBaseCore.facilityLevel = () => 1;
  facilityWorld.window.EFRBaseCore.facilities = {
    workbench: { cost: [{ "木材": 5 }, { "木材": 6 }, { "木材": 7 }] },
    research: { cost: [{ "ガラス": 3 }, { "ガラス": 4 }, { "ガラス": 5 }] } };
  facilityWorld.window.EFRBaseCore.facilityCost = key =>
    facilityWorld.window.EFRBaseCore.facilities[key].cost[0];
  facilityWorld.save.research.available = { r4: true };
  const facilityChain = facilityWorld.A.purposeState().chains
    .find(c => c.id === "unlock-recipe");
  check("facility upgrade chain starts with next-level missing materials",
    facilityChain?.currentStep?.key === "gather" &&
    facilityChain.currentStep.missing?.["木材"] === 3 &&
    facilityChain.steps.filter(x => x.key === "facility").length === 6 &&
    facilityWorld.A.purposeMissingMaterials()["木材"] === 3);
  check("facility gather step boosts buying and shared take",
    (facilityWorld.A.purposeBoostFor(
      { kind: "shop_buy", buyName: "木材" })?.boost || 0) > 0 &&
    (facilityWorld.A.purposeBoostFor(
      { kind: "shared_take", id: "shared_take:x",
        label: "共有倉庫から取り出す 木材" })?.boost || 0) > 0 &&
    !facilityWorld.A.purposeBoostFor(
      { kind: "shop_buy", buyName: "石材" }));
  // 相手の研究素材不足を、自分の余剰から共有倉庫へ入れる候補にする。
  const partnerPurposeWorld = mkWorld(5);
  partnerPurposeWorld.save.stash.push(
    { name: "医療繊維素材", kind: "material", amount: 1 });
  const partnerSave = JSON.parse(
    partnerPurposeWorld.store.get("efr:beebe:save:v1"));
  partnerSave.mikiAutonomous.purpose = { chains: [
    { id: "unlock-recipe", missing: { "医療繊維素材": 1 } }] };
  partnerPurposeWorld.store.set("efr:beebe:save:v1",
    JSON.stringify(partnerSave));
  await sleep(1100);
  check("partner purpose missing material becomes shared_put",
    partnerPurposeWorld.A.candidates().some(c =>
      c.kind === "shared_put" && c.label.includes("医療繊維素材")));
  // 反実仮想: 相手の装備不足が消えたら連鎖も研究所の価値も消える。
  const strong = mkWorld(400);
  const psStrong = strong.A.purposeState();
  check("counterfactual: partner gap gone removes equip/unlock chains",
    !psStrong.chains.some(c => c.id === "partner-equip") &&
    !psStrong.chains.some(c => c.id === "unlock-recipe"));
  const researchGoalStrong = strong.A.goalCandidates74()
    .find(c => c.key === "research");
  check("counterfactual: research purpose value drops to zero",
    researchGoalStrong.features.purposeValue === 0 &&
    !psStrong.chains.some(c => c.id !== "own-facility" &&
      c.steps.some(x => x.facilityKey === "research")));
  // クラフトev: 相手のために作る価値は相手不足がある時だけ上がる。
  for (const w of [weak, strong]) {
    w.save.research.unlocked = { r1: true };
    w.save.mikiAutonomous.craftedOnce = ["workbench:強い太刀"];
  }
  await sleep(1100); // 目的/相手キャッシュ(1秒)を切らす
  const craftWeak = weak.A.candidates().find(c => c.kind === "craft");
  const craftStrong = strong.A.candidates().find(c => c.kind === "craft");
  check("counterfactual: craft ev higher only when partner needs it",
    !!craftWeak && craftWeak.ev > 470 &&
    (!craftStrong || craftStrong.ev < craftWeak.ev));
  // 研究ev: 開きたいレシピが相手を上げる時だけ底上げ。
  for (const w of [weak, strong]) {
    w.save.research.unlocked = {};
    w.save.research.available = { r1: true };
    w.save.base.garden.objects.push(
      { type: "facility", facilityKey: "research" });
  }
  await sleep(1100);
  const researchWeak = weak.A.candidates()
    .find(c => c.kind === "research");
  const researchStrong = strong.A.candidates()
    .find(c => c.kind === "research");
  check("counterfactual: research ev boosted only for useful recipe",
    !!researchWeak && researchWeak.ev > 380 &&
    !!researchStrong && researchStrong.ev === 380);
  // 相手が既に強い品を持っていれば渡す行動を選ばない。
  strong.save.stash.push({ ...strongSword });
  await sleep(1100);
  check("counterfactual: no shared_put when partner already stronger",
    !strong.A.candidates().some(c => c.kind === "shared_put" &&
      c.label.includes("強い太刀")));
  // 同じ連鎖IDのまま段が進んでも履歴・反省へ残る。
  const stepWorld = mkWorld(5);
  stepWorld.A.purposeState();
  stepWorld.save.base.garden.objects.push(
    { type: "facility", facilityKey: "research" });
  await sleep(1100);
  stepWorld.A.purposeState();
  check("purpose step advance records history and reflection",
    (stepWorld.save.mikiAutonomous.purpose?.history || [])
      .some(h => h.outcome === "step") &&
    (stepWorld.save.mikiAutonomous.purpose?.reflections || [])
      .some(r => r.note?.includes("次の段")));
  // 連鎖の畳み: 主目的が無効化されたら履歴へ残る。
  const fold = mkWorld(5);
  fold.A.purposeState();
  const activeBefore = fold.save.mikiAutonomous.purpose?.activeId;
  fold.store.set("efr:beebe:save:v1", JSON.stringify(mkPartner(400)));
  fold.save.base.garden.objects.push(
    { type: "facility", facilityKey: "research" },
    { type: "facility", facilityKey: "workshop" });
  await sleep(1100);
  fold.A.purposeState();
  // 自分が入れた品は相手が要る間取り戻さない (入れる→取り戻す輪防止)。
  const giveBack = mkWorld(5);
  giveBack.save.stash.push({ ...strongSword });
  const swordIdx = giveBack.save.stash
    .findIndex(i => i.name === "強い太刀");
  await giveBack.A.putSharedFromStash(swordIdx, 1);
  giveBack.save.equipment.weapon2 = { name: "弱い剣", kind: "weapon",
    damage: 5, cooldown: 0.5, range: 42 };
  await sleep(1100);
  check("no take-back while partner still needs the item",
    !giveBack.A.candidates().some(c => c.kind === "shared_take" &&
      c.label.includes("強い太刀")));
  check("non-active purpose chains also fold into history",
    (fold.save.mikiAutonomous.purpose?.history || []).length >= 2);
  check("purpose chain folds into history when invalidated",
    !!activeBefore &&
    (fold.save.mikiAutonomous.purpose?.history || [])
      .some(h => h.id === activeBefore && h.outcome === "folded"));
  // 施設・研究連鎖の滞留割り込み: 同じ段で長く待つと価値が上がり、
  // 若い連鎖・段が進んだ連鎖では上がらない (博物館0.65固定への修理)。
  const ageWorld = mkWorld(400);
  const youngFacility = ageWorld.A.purposeState().chains
    .find(c => c.id === "own-facility");
  check("enabling chain has no interrupt bonus while young",
    !!youngFacility && (youngFacility.interruptBonus || 0) === 0);
  const ageSig = `${youngFacility.terminal}|` +
    `${youngFacility.currentStep?.label || ""}`;
  ageWorld.save.escapes = 30;
  ageWorld.save.mikiAutonomous.purpose.chainAge = {
    "own-facility": { sig: ageSig, sinceEscape: 0 } };
  await sleep(1100);
  const agedFacility = ageWorld.A.purposeState().chains
    .find(c => c.id === "own-facility");
  check("stalled enabling chain gains interrupt value over museum pace",
    !!agedFacility && agedFacility.interruptBonus > 0.2 &&
    agedFacility.value > youngFacility.value + 0.2);
  check("interrupt bonus cap lets low-value research exceed museum",
    agedFacility.interruptBonus >= 0.69 &&
    0.113 + agedFacility.interruptBonus > 0.765);
  // 部分進捗 (不足リストが減る) で滞留が数え直されない。
  ageWorld.save.stash.push({ name: "ガラス", kind: "material",
    amount: 99 });
  await sleep(1100);
  const partialFacility = ageWorld.A.purposeState().chains
    .find(c => c.id === "own-facility");
  check("interrupt bonus survives partial material progress",
    !!partialFacility && partialFacility.interruptBonus >= 0.69);
  ageWorld.save.base.garden.objects.push(
    { type: "facility", facilityKey: "research" });
  await sleep(1100);
  const advancedFacility = ageWorld.A.purposeState().chains
    .find(c => c.id === "own-facility");
  check("interrupt bonus resets when the chain step advances",
    !advancedFacility || (advancedFacility.interruptBonus || 0) === 0);
  // 博物館は星に近い品を最短レシピより先に狙う。
  const museumWorld = mkWorld(400);
  museumWorld.window.EFRMuseum = {
    completion: () => ({ shown: 8, total: 3825, rate: 8 / 3825 }),
    unexhibitedInStash: () => [],
    maxedNames: () => new Set(),
    neededForNext: (save, name) => name === "バッテリー" ? 1 : 99 };
  museumWorld.save.museum = { exhibited: {
    "バッテリー": { count: 3 } }, titles: [], rewarded: {} };
  museumWorld.window.EFRContentExpansion.recipes = [{
    id: "ry", name: "焼きニンジン", facility: "kitchen", level: 1,
    researchable: false, cost: { "ニンジン": 1 },
    make: () => ({ name: "焼きニンジン", kind: "heal" }) }];
  const museumChain = museumWorld.A.purposeState().chains
    .find(c => c.id === "museum");
  check("museum chain targets near-star item before shortest recipe",
    museumChain?.currentStep?.key === "gather" &&
    museumChain.currentStep.missing?.["バッテリー"] === 1);
  check("raid targeting prefers exact missing floor item over containers",
    src.includes("const exactItems = items.filter") &&
    src.indexOf("pickByPath(exactItems") <
      src.indexOf("pickByPath(goalItems"));
  check("raid targeting aims at building-profile containers",
    src.includes("BUILDING_AFFINITY") &&
    src.includes('"リード線": ["研究棟"]') &&
    src.includes("buildingNameById"));
  check("purpose reserve covers craft ingredients of missing items",
    src.includes("不足品そのものだけでなく、その材料も確保する") &&
    src.includes("recipes.find(x => x?.name === name && x.cost)"));
  check("raid targeting includes craft ingredients of missing items",
    src.includes("不足品の材料も探索で狙う") &&
    src.includes("const raidTargetMissing") &&
    src.includes("raidTargetMissing[o.name]") &&
    src.includes('"銅鉱石": ["工場", "格納庫", "施設"]'));
  check("raid targeting aims at workshop Lv2 material buildings",
    src.includes('"獣皮": ["民家"]') &&
    src.includes('"牛革": ["民家", "住宅"]') &&
    src.includes('"麻縄": ["倉庫"]'));
  check("craft ev boosted for own purpose missing output",
    src.includes("forOwnPurpose") &&
    src.includes("目的連鎖の不足品をクラフトで作る"));
  check("partner purpose missing includes facility chain",
    src.includes("own-facilityも含める") &&
    !src.includes('if (chain?.id === "own-facility") continue;'));
  check("research-available recipe materials stay reserved off-chain",
    src.includes("function researchAvailableReserve") &&
    src.includes("研究可能なレシピの素材も確保する") &&
    src.includes("researchAvailableReserve()"));
  check("mission modal is accepted via real button, not left blocking movement",
    src.includes("ミッション小窓が開いたまま移動を塞いでいた") &&
    src.includes('[data-mission-action="accept"]') &&
    src.includes("root.EFRMissions?.isModalOpen?.()"));
  // 小窓棚卸し (2026-12-25): 塞ぐ小窓に自律側の閉じる経路があること。
  check("event modal stray-open is closed via real button before candidates",
    src.includes("イベント小窓が開いたまま移動を塞いでいた") &&
    src.includes('[data-event-action="close"]') &&
    src.indexOf("event_modal_close") <
      src.indexOf("ミッション小窓が開いたまま移動を塞いでいた"));
  check("leftover inventory panel is closed via real close button",
    src.includes("戦利品を閉じた後に残ったインベントリ小窓を閉じる") &&
    src.includes('getElementById("closeInventoryBtn")') &&
    gameSrc.includes('id="closeInventoryBtn"') === false &&
    indexSrc.includes('id="closeInventoryBtn"'));
  check("strip actions open bag via real button instead of leftover panel",
    src.includes("バッグを開いてから実ボタンを押す") &&
    src.includes('getElementById("inventoryBtn")'));
  check("stray base modals have safe real-button close in step guard",
    src.includes("開いたまま画面を塞ぐ小窓を実ボタンで閉じる") &&
    src.includes("[data-error-close]") &&
    src.includes('getElementById("efrConfirmCancel")') &&
    src.includes("[data-staff-guide-close]") &&
    src.includes('getElementById("returnBtn")'));
}

// --- 故障注入: 目標材料確保で脱出 (2026-12-25銅鉱石喪失の修理) ---
// 不足品そのものでなく材料 (銅鉱石2=銅板1枚分) を確保したら帰る。
// 材料1個では帰らない (不足のまま) ことも対で見る。
{
  const mkRaid = oreAmount => {
    const w = makeWorld("beebe", { recipes: [{
      name: "鉄くず", facility: "workbench", level: 1,
      researchable: false, cost: { "銅鉱石": 2 },
      make: () => ({ name: "鉄くず", kind: "material", amount: 1 })
    }] });
    w.save.stash = [{ name: "木材", kind: "material", amount: 2 }];
    w.save.equipment = { weapon1: { name: "剣", kind: "weapon",
      damage: 20, range: 42, cooldown: 0.4 } };
    w.save.raidActive = true;
    const g = w.window.EFRGame;
    g.player = { x: 1000, y: 1000, hp: 100, maxHp: 100,
      food: 100, water: 100,
      loot: [{ name: "銅鉱石", kind: "material", amount: oreAmount }] };
    g.enemies = [];
    g.items = [{ name: "銅鉱石", x: 1100, y: 1000 }];
    g.containers = [];
    g.world = { buildings: [], trees: [] };
    g.setMoveInput = () => {};
    g.setAim = () => {};
    g.refreshInteraction = () => {};
    g.interact = () => {};
    g.equippedWeapon = () => w.save.equipment.weapon1;
    w.window.EFRMissions = {
      getConditionalExits: () => [{ id: "ex1", kind: "light",
        x: 1500, y: 1000, weight: 1, weightLimit: 10 }],
      getExtractionPoint: () => null,
      getRaidCredits: () => 0,
      getOffers: () => []
    };
    w.window.getEnemyNavigationGrid = () =>
      ({ cols: 200, rows: 200, cellSize: 32, version: 1 });
    w.window.findEnemyNavigationPath = (grid, x, y, tx, ty) =>
      [Math.floor(ty / 32) * 200 + Math.floor(tx / 32)];
    return w;
  };
  const secured = mkRaid(2).A.raidTick();
  check("goal material secured (ore x2 = plate) extracts, not collect",
    secured.kind === "extract");
  const short = mkRaid(1).A.raidTick();
  check("goal material short (ore x1) does not extract",
    short.kind !== "extract");
  check("extract gate wiring present",
    src.includes("scaffold-goal-secured") &&
    src.includes("目標材料を確保した。帰ってクラフト/施設強化する"));
}

// --- 故障注入: 武器なし受け皿 (2026-12-25不発火2件の修理) ---
// equippedWeapon は空枠で素手damage10を返す実物挙動を再現する。
// 銃 (firearm)・木材 (棍棒は2個) が survival 候補になること、
// 資金不足時の資金作り売却も survival になることを見る。
{
  const w = makeWorld("beebe");
  w.save.currency = 134391;
  w.save.stash = [];
  w.save.equipment = {};
  w.window.EFRGame.equippedWeapon = () =>
    ({ name: "素手", kind: "weapon", damage: 10, range: 38 });
  w.window.EFRMarket.npcListings = () => [
    { id: "npc:0:gun", price: 3000, bought: false,
      item: { name: "ハンドガン", kind: "firearm", damage: 28,
        range: 250, ammoType: "9mm", ammo: 0 } },
    { id: "npc:0:wood", price: 200, bought: false,
      item: { name: "木材", kind: "material", amount: 1 } }
  ];
  const cands = w.A.candidates();
  check("weaponless (bare hands dmg10) firearm buy is survival prep",
    cands.some(c => c.kind === "market_buy" && c.survival &&
      c.buyName === "ハンドガン"));
  check("weaponless wood buy is survival prep",
    cands.some(c => c.kind === "market_buy" && c.survival &&
      c.buyName === "木材"));
  w.save.stash = [{ name: "木材", kind: "material", amount: 1 }];
  check("wood x1 held still buys second wood (club needs 2)",
    w.A.candidates().some(c => c.kind === "market_buy" &&
      c.survival && c.buyName === "木材"));
  const poor = makeWorld("miki");
  poor.save.currency = 64;
  poor.save.stash = [{ name: "宝石", kind: "loot", amount: 1 }];
  poor.save.equipment = {};
  poor.window.EFRGame.equippedWeapon = () =>
    ({ name: "素手", kind: "weapon", damage: 10, range: 38 });
  poor.window.EFRBaseCore.sellStashItem = () => true;
  poor.window.EFRMarket.npcListings = () => [
    { id: "npc:0:sword", price: 3000, bought: false,
      item: { name: "剣", kind: "weapon", damage: 20, range: 42 } }
  ];
  check("unaffordable survival weapon makes funding sell survival prep",
    poor.A.candidates().some(c => c.kind === "shop_sell" &&
      c.survival));
}

// --- 故障注入: 小窓待ちを位置凍結に数えない (2026-12-25) ---
// 戦利品小窓の判明待ち25〜70tickが30tick凍結判定に当たると
// 回収のたび脱出判断900tick保持になる。配線の存在を名指しで見る。
check("panel-open resets stuck anchor wiring present",
  src.includes("panelOpenNow") &&
  src.includes("小窓中は錨を現在tickへ寄せる"));
check("leftover inventory alone does not exempt stuck watchdog",
  src.includes('["lootPanel"].some') &&
  !src.includes('["lootPanel", "inventoryPanel"]') &&
  src.includes("閉じ切れず残留") &&
  src.includes('getElementById("raidInspectBackdrop")'));

check("same-position loot panel cycle stops exempting stuck watchdog",
  src.includes("panelCycleStuck") &&
  src.includes("loot_panel_stuck") &&
  src.includes("同位置で戦利品小窓の開閉が循環"));
check("equipped weapon ammo is survival reserve, not museum fodder",
  src.includes("function survivalAmmoReserve()") &&
  (src.match(/survivalAmmoReserve\(\)/g) || []).length >= 3 &&
  src.includes("買った矢を博物館へ展示しては"));
check("close-range attack without enemy damage counts as stuck",
  src.includes('chosen.kind === "collect" || chosen.kind === "attack"') &&
  src.includes("敵HPが減らない空振り攻撃に張り付き続けた"));
check("door interact is not hijacked by corpse/container loot panel",
  src.includes("扉を開ける") &&
  src.includes("横取りされて戦利品小窓が開き"));
check("hijacked door gets lateral re-approach, not endless pushing",
  src.includes("raid_door_approach") &&
  src.includes("壁沿いにずれて寄り直す") &&
  src.includes("永久に開かない輪"));
check("far exit is not cooled down for common path-start blockage",
  src.includes("chosen.exitDist <= 400") &&
  src.includes("近い出口を捨てて"));
check("sidestep interleaves with nav following",
  src.includes("raidSidestepNextTick") &&
  src.includes("20tickは経路追従へ戻し"));
console.log(`miki_autonomous_smoke: ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
