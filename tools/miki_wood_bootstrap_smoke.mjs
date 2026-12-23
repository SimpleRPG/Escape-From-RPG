// Wood bootstrap smoke (node tools/miki_wood_bootstrap_smoke.mjs)
// 2026-12-24: 木材不足時に斧なしで木を追う循環の最小修正を、
// 新規セーブ相当のスタブ世界で単発シミュレーションする。
// 価格・コスト・レシピは実物 (efr_base_integration.js /
// efr_material_prices.js) の値: 木材基礎185・鉄くず200、購入1.5倍、
// 売却0.3倍、斧基礎520 (100+重量150+枠50+攻撃220)、
// 工作台 木材2+鉄くず1、手元斧 鉄くず2、工作台斧 木材1+鉄くず1。
// 層: 判定 (候補生成・選択・実行API到達) のみ。実機タッチ・
// モーション・配置は未検証 (きりあ確認)。
import { readFileSync } from "node:fs";
import vm from "node:vm";

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};
const src = readFileSync(
  new URL("../efr_miki_autonomous.js", import.meta.url), "utf8");

const SELL = { "木材": 55, "鉄くず": 60, "石材": 37, "斧": 156 };
const AXE = () => ({ name: "斧", kind: "weapon", damage: 11, range: 42,
  cooldown: 0.55, weight: 1.5, slots: 1, durability: 60,
  maxDurability: 60 });
const RECIPES = [
  { name: "斧（手元）", facility: "hand", level: 1,
    researchable: false, cost: { "鉄くず": 2 }, make: AXE },
  { name: "斧", facility: "workbench", level: 1,
    researchable: false, cost: { "木材": 1, "鉄くず": 1 }, make: AXE }
];
const BUILD_COST = { workbench: { "木材": 2, "鉄くず": 1 },
  kitchen: { "木材": 2, "石材": 1 }, research: { "木材": 2, "ガラス": 1 },
  workshop: { "木材": 2, "革": 1 } };

function makeWorld(profile = "miki", opts = {}) {
  const save = {
    currency: opts.currency || 0, escapes: 0, raidActive: false,
    player: { classId: profile === "beebe" ? "melee" : "mage",
      level: 1, xp: 0, introDone: true },
    equipment: { weapon1: profile === "beebe"
      ? { name: "ショートソード", kind: "weapon", damage: 14,
          range: 44, cooldown: 0.45 }
      : { name: "ファイアの杖", kind: "weapon", damage: 12,
          range: 220, cooldown: 0.8, magicStaff: true } },
    stash: opts.stash || [],
    base: { level: 1, clockHours: 8, facilities: {},
      garden: { objects: [], width: 6, height: 6,
        completedExpeditions: 0 },
      market: { listings: [] } },
    research: { unlocked: {} }
  };
  const calls = [];
  const queue = [];
  let explores = 0;
  const player = { x: 0, y: 0, hp: 100, maxHp: 100, mp: 100,
    maxMP: 100, loot: [] };
  const consume = cost => {
    for (const [name, n] of Object.entries(cost)) {
      let left = n;
      for (const item of save.stash) {
        if (item.name !== name || left <= 0) continue;
        const take = Math.min(left, item.amount || 1);
        item.amount = (item.amount || 1) - take; left -= take;
      }
      if (left > 0) return false;
    }
    save.stash = save.stash.filter(i => (i.amount || 1) > 0);
    return true;
  };
  const window = {
    EFRGame: {
      save, profile, player, activeWeaponSlot: 1,
      saveKey: profile === "beebe" ? "efr:beebe:save:v1"
        : "efr:miki:save:v1",
      persist() {}, logMessage() {},
      equippedWeapon(slot) {
        return save.equipment["weapon" + (slot || this.activeWeaponSlot)]
          || null;
      },
      toggleWeaponSlot(slot) { this.activeWeaponSlot = slot; },
      backpackCanFit: () => true,
      addToBackpack(item) { player.loot.push({ ...item }); return true; },
      equipItem(item) {
        const slot = "weapon" + this.activeWeaponSlot;
        const old = save.equipment[slot];
        player.loot = player.loot.filter(i => i !== item);
        if (old) player.loot.push(old);
        save.equipment[slot] = item;
        calls.push("equip:" + item.name + "@" + slot);
        return true;
      },
      setMoveInput() {}, setAim() {},
      attack() { calls.push("attack"); },
      interact() { calls.push("interact"); },
      refreshInteraction() {},
      start() {
        explores++;
        calls.push("explore:" + explores);
        // 1回目: コンテナから鉄くず3。2回目: 装備した斧で伐採した
        // 木材4+鉄くず2を持ち帰る (伐採成立は装備確認で別にassert)。
        player.loot = explores === 1
          ? [{ name: "鉄くず", kind: "material", amount: 3 }]
          : [{ name: "木材", kind: "material", amount: 4 },
             { name: "鉄くず", kind: "material", amount: 2 }];
        save.escapes++;
        return true;
      },
      items: [], containers: [], enemies: [],
      world: { trees: [], buildings: [] }
    },
    EFRBaseCore: {
      facilities: Object.fromEntries(Object.keys(BUILD_COST).map(k =>
        [k, { name: k, unlock: 1 }])),
      currency: () => save.currency,
      materialCount: name => save.stash.filter(i => i.name === name)
        .reduce((s, i) => s + (i.amount || 1), 0),
      itemSellPrice: item =>
        (SELL[item.name] || 100) * (item.amount || 1),
      itemBasicValue: item =>
        Math.round((SELL[item.name] || 100) / 0.3) * (item.amount || 1),
      facilityLevel: k => k === "hand" ? 1
        : Number(save.base.facilities[k] || 0),
      isFacilityBuilt: k => Number(save.base.facilities[k] || 0) >= 1,
      facilityBuildCost: k => ({ ...BUILD_COST[k] }),
      facilityCost: () => ({}),
      buildFacility(k, x, y) {
        if (!consume(BUILD_COST[k])) return false;
        save.base.facilities[k] = 1;
        save.base.garden.objects.push(
          { type: "facility", facilityKey: k, x, y });
        calls.push("build:" + k);
        return true;
      },
      upgradeFacility: () => false,
      addStashItem(item) { save.stash.push({ ...item }); return true; },
      canAddStashItems: () => true,
      craftingQueue: () => queue.map(j => ({ name: j.name })),
      craftDurationForRecipe: () => 1,
      enqueueCraft(name) {
        const recipe = RECIPES.find(r => r.name === name);
        if (!recipe || !consume(recipe.cost)) return false;
        queue.push(recipe);
        calls.push("craft:" + name);
        return true;
      },
      shopProducts: () => [
        { id: "material:木材", name: "木材", price: 278, stock: 4,
          item: { name: "木材", kind: "material", amount: 1 } },
        { id: "material:鉄くず", name: "鉄くず", price: 300, stock: 4,
          item: { name: "鉄くず", kind: "material", amount: 1 } },
        { id: "weapon:斧", name: "斧", price: 780, stock: 1,
          item: AXE() }
      ],
      purchaseShopProduct(id) {
        const p = this.shopProducts().find(e => e.id === id);
        if (!p || save.currency < p.price) return { success: false };
        save.currency -= p.price;
        save.stash.push({ ...p.item });
        calls.push("buy:" + p.name);
        return { success: true };
      },
      sellStashItem(index) {
        const item = save.stash[index];
        if (!item) return false;
        save.currency += this.itemSellPrice(item);
        save.stash.splice(index, 1);
        return true;
      }
    },
    EFRMarket: {
      _test: { today: () => 0 }, listingSlots: () => 8,
      referencePrice: item => (SELL[item.name] || 100) * 3,
      npcListings: () => [],
      listPlayerItem: () => false, cancelListing: () => false
    },
    EFRGarden: {
      clockHours: () => save.base.clockHours,
      ensureBase: () => save.base.garden,
      fieldProgress: () => null,
      advanceTime(h) {
        save.base.clockHours += h;
        while (queue.length) {
          const recipe = queue.shift();
          save.stash.push({ ...recipe.make(), crafted: true });
          calls.push("crafted:" + recipe.name);
        }
        return true;
      }
    },
    EFRCommissions: { getState: () => ({ offers: [], active: [] }) },
    EFRMagic: { chooseClass: () => true },
    EFRContentExpansion: { EXTRA_RECIPES: RECIPES },
    getEnemyNavigationGrid: () =>
      ({ cols: 50, rows: 30, cellSize: 96, version: 1 }),
    findEnemyNavigationPath: (grid, x, y, tx, ty) => [
      Math.floor(ty / grid.cellSize) * grid.cols +
      Math.floor(tx / grid.cellSize)]
  };
  const math = Object.assign(Object.create(Math),
    { random: () => 0.99 }); // epsilon探索を切って決定的に回す
  const ctx = vm.createContext({ window, console, Math: math, Date,
    setInterval, clearInterval, setTimeout: fn => { fn(); return 0; } });
  vm.runInContext(readFileSync(new URL("../efr_spec_tables.js", import.meta.url), "utf8"), ctx);
  vm.runInContext(src, ctx);
  return { window, save, player, calls, A: window.EFRMikiAutonomous };
}

// --- A: 新規セーブ相当 → 工作台建設 → 初クラフト (みき・杖) ---
{
  const w = makeWorld("miki");
  const kinds = [];
  let axeEquippedAtSecondExplore = false;
  for (let i = 0; i < 30; i++) {
    const r = w.A.step();
    if (!r.ok) break;
    kinds.push(r.kind + ":" + r.action);
    if (w.calls.filter(c => c.startsWith("explore:")).length === 2 &&
        !axeEquippedAtSecondExplore) {
      axeEquippedAtSecondExplore =
        [w.save.equipment.weapon1, w.save.equipment.weapon2]
          .some(it => it && /斧/.test(it.name));
    }
    if (w.calls.includes("crafted:斧")) break;
  }
  console.log("SIM", kinds.join(" -> "));
  check("sim reaches hand-axe craft (鉄くず予約に弾かれない)",
    w.calls.includes("craft:斧（手元）"));
  check("sim equips axe before second explore",
    axeEquippedAtSecondExplore);
  check("sim builds workbench",
    w.calls.includes("build:workbench") &&
    w.save.base.facilities.workbench === 1);
  check("sim reaches first workbench craft after building",
    w.calls.indexOf("craft:斧") > w.calls.indexOf("build:workbench") &&
    w.calls.includes("crafted:斧"));
  check("crafted axe carries crafted flag (market ban intact)",
    w.save.stash.some(i => i.name === "斧" && i.crafted === true));
  check("sim errors 0", w.A.metrics().errors === 0);
}

// --- B: 購入経路の競合実測 (ビービー・剣、現金あり) ---
{
  const w = makeWorld("beebe", { currency: 2000 });
  w.A.startAsPlayer();
  const cands = w.A.candidates();
  const buyWood = cands.find(c => c.kind === "shop_buy" &&
    c.buyName === "木材");
  const buyAxe = cands.find(c => c.kind === "shop_buy" &&
    c.buyName === "斧");
  console.log("BUY wood ev", buyWood?.ev, "axe ev", buyAxe?.ev);
  check("shop wood purchase candidate exists (ev520系)",
    !!buyWood && buyWood.ev > 450);
  check("shop axe purchase candidate exists when wood-short+no axe",
    !!buyAxe && buyAxe.ev > 450);
  check("axe purchase executes",
    buyAxe.act() === true &&
    w.save.stash.some(i => i.name === "斧"));
  const after = w.A.candidates();
  check("no second axe purchase once axe owned",
    !after.some(c => c.kind === "shop_buy" && c.buyName === "斧"));
}

// --- C: 故障注入 — 斧なしでは木を追わない / 斧ありでは伐採する ---
{
  const w = makeWorld("miki");
  w.A.startAsPlayer();
  w.save.raidActive = true;
  w.window.EFRGame.world.trees =
    [{ x: 30, y: 0, cut: false, r: 20 }];
  const noAxe = w.A.raidTick();
  check("no axe: tree is not a collect target",
    noAxe.kind !== "collect" && !w.calls.includes("attack"));
  w.save.equipment.weapon2 = AXE();
  const withAxe = w.A.raidTick();
  check("with axe equipped: tree collect + swing",
    withAxe.kind === "collect" && w.calls.includes("attack"));
}

// --- D: 手元斧の境界 (鉄くずちょうど2 / 斧所持時は出ない) ---
{
  const w = makeWorld("miki",
    { stash: [{ name: "鉄くず", kind: "material", amount: 2 }] });
  w.A.startAsPlayer();
  const c = w.A.candidates().find(c => c.id === "craft:斧（手元）");
  check("hand axe candidate at exactly iron=2 with ev560",
    !!c && c.ev === 560);
  w.save.stash.push(AXE());
  const after = w.A.candidates();
  check("hand axe bootstrap gone once axe owned",
    !after.some(c2 => c2.id === "craft:斧（手元）" && c2.ev === 560));
  check("stash axe equip candidate ev580 while wood-short",
    after.some(c2 => c2.kind === "equip" && c2.ev === 580));
}

// --- E: 会話課題化 (定型/生成/不正出力の数え分け) ---
{
  const w = makeWorld("miki");
  w.A.startAsPlayer();
  const task = w.A.talkTask();
  check("talkTask contract exposed (efr-talk-46, 9 events)",
    task.id === "efr-talk-46" && task.events.length === 9 &&
    task.mikiOwnIncrement === 0);
  w.A.talk("collect", { name: "木材" });
  w.A.setTalkGenerator(() => [["他人", "不正な話者"]]);
  w.A.talk("extract", { n: 1 });
  w.A.setTalkGenerator(() => [["みき", "木材が集まったね"],
    ["ビービー", "工作台を建てよう"]]);
  w.A.talk("facility", { name: "工作台" });
  const counts = w.A.talkTask().counts;
  console.log("TALK", JSON.stringify(counts));
  check("talk counts split template/generated/rejected",
    counts.generated === 1 && counts.rejected === 1 &&
    counts.template >= 2);
  const log = w.A.playLog().filter(e => e.type === "conversation");
  check("generatedBy separates scaffold from miki-talk-46",
    log.some(e => e.generatedBy === "scaffold-template") &&
    log.some(e => e.generatedBy === "miki-talk-46"));
}

console.log(`miki_wood_bootstrap_smoke: ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
