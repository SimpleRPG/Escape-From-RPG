// Market logic smoke test (node tools/market_smoke.mjs)
// Stubs the game globals efr_market.js depends on and checks the
// deterministic listings, fee curve, sell probability, pressure
// dynamics, expiry return and old-save defaults.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, "..", "efr_market.js"), "utf8");
// 実読み込み順どおり spec_tables を先に評価する（ITEM_KINDS 正本）。
const specTablesSource =
  readFileSync(join(here, "..", "efr_spec_tables.js"), "utf8");

let failures = 0;
function check(name, condition) {
  console.log((condition ? "PASS " : "FAIL ") + name);
  if (!condition) failures++;
}

const RARITY_VALUES = { 1: 10, 2: 25, 3: 50, 4: 100, 5: 200 };
const materialRarities = { "木材": 1, "鉄くず": 1, "布": 1, "加工金属": 3, "ダイヤモンド": 5 };

function unitValue(item) {
  if (!item) return 0;
  if (item.kind === "material") return RARITY_VALUES[materialRarities[item.name] || item.rarity || 1];
  if (item.kind === "ammo") return 10 * (item.ammoLevel || 1);
  if (item.kind === "key") return 1000;
  if (item.kind === "loot") return item.name === "宝石" ? 1200 : 500;
  if (item.kind === "blueprint") return 100;
  if (item.kind === "spellPart") return 200;
  return 100;
}
function basicValue(item) {
  const amount = item.kind === "material" || item.kind === "ammo"
    ? Math.max(1, item.amount || 1) : 1;
  return unitValue(item) * amount;
}

function makeWorld(saveOverrides = {}) {
  const save = {
    currency: 100000,
    stash: [
      { name: "宝石", kind: "loot", rarity: 2, slots: 1 },
      { name: "木材", kind: "material", amount: 20, rarity: 1, slots: 1 }
    ],
    base: {
      level: 3,
      facilities: { market: 1 },
      garden: { completedExpeditions: 10, objects: [] }
    },
    ...saveOverrides
  };
  const game = {
    save,
    logs: [],
    logMessage(msg) { this.logs.push(msg); },
    persist() {}
  };
  globalThis.window = {
    EFRGame: game,
    EFRContentExpansion: {
      materialRarity: name => materialRarities[name] || 1,
      catalog: {
        materialLootPool: () => Object.keys(materialRarities),
        materials: Object.keys(materialRarities)
      },
      __recipes: [
        { name: "ナイフ", id: "recipe.x", researchable: true,
          make: () => ({ name: "ナイフ", kind: "weapon", damage: 22, slots: 1 }) },
        { name: "応急包帯", id: "recipe.y", researchable: false,
          make: () => ({ name: "応急包帯", kind: "heal", value: 30, slots: 1 }) }
      ]
    },
    EFRMagic: { spellCatalog: () => [{ id: "fire", name: "ファイア" }] },
    EFRHub: { render() {} },
    EFRItemIcons: { markup: () => "" },
    EFRBaseCore: {
      itemUnitBaseValue: unitValue,
      itemBasicValue: basicValue,
      itemSellPrice: item => Math.max(1, Math.floor(basicValue(item) * 0.3)),
      currency: () => save.currency,
      addCurrency: n => { save.currency += n; return true; },
      spendCurrency: n => {
        if (save.currency < n) return false;
        save.currency -= n; return true;
      },
      canAddStashItems: () => true,
      addStashItem: item => { save.stash.push(item); return true; },
      facilityLevel: () => save.base.facilities.market || 0,
      materialCount: name => save.stash
        .filter(i => i.kind === "material" && i.name === name)
        .reduce((sum, i) => sum + (i.amount || 1), 0)
    }
  };
  eval(specTablesSource);
  eval(source);
  return { save, game, market: globalThis.window.EFRMarket };
}

// 1. Deterministic listings, count in 30..60 range for a full pool is
//    pool-limited here; check same-day identity and non-empty instead.
{
  const { market } = makeWorld();
  const a = market.npcListings(10);
  const b = market.npcListings(10);
  check("listings deterministic same day",
    JSON.stringify(a.map(l => [l.id, l.price])) ===
    JSON.stringify(b.map(l => [l.id, l.price])));
  check("listings non-empty", a.length > 0);
  const c = market.npcListings(11);
  check("listings change next day",
    JSON.stringify(a.map(l => l.id)) !== JSON.stringify(c.map(l => l.id)));
}

// 2. Fee curve: 5% at market price, 12.5% at 1.5x, 20% at 2x.
{
  const { market } = makeWorld();
  const t = market._test;
  check("fee rate at 1x = 5%", Math.abs(t.feeRate(1) - 0.05) < 1e-9);
  check("fee rate at 1.5x = 12.5%", Math.abs(t.feeRate(1.5) - 0.125) < 1e-9);
  check("fee rate at 2x = 20%", Math.abs(t.feeRate(2) - 0.20) < 1e-9);
  check("fee minimum 1", t.listingFee(3, 100) === 1);
}

// 3. Sell probability monotonic decreasing in price ratio.
{
  const { market } = makeWorld();
  const t = market._test;
  const ratios = [0.5, 0.8, 1, 1.25, 1.5, 2, 3];
  const probs = ratios.map(r => t.sellProbability(r));
  check("sell probability monotonic",
    probs.every((p, i) => i === 0 || p <= probs[i - 1]));
  check("sell probability high at market price", t.sellProbability(1) >= 0.8);
  check("sell probability near zero at 2x", t.sellProbability(2) <= 0.05);
}

// 4. Multiplier stays inside rarity bands.
{
  const { market } = makeWorld();
  const t = market._test;
  let ok = true;
  for (const rarity of [1, 2, 3, 4, 5]) {
    const [lo, hi] = t.bandFor(rarity);
    for (let day = 0; day <= 200; day += 7) {
      const m = t.baseMultiplier("material:木材", rarity, day);
      if (m < lo - 1e-9 || m > hi + 1e-9) ok = false;
    }
  }
  check("multiplier within bands", ok);
}

// 5. Buy flow + pressure rises; bought diff stored; re-buy rejected.
{
  const { save, market } = makeWorld();
  const listing = market.npcListings(10)[0];
  const before = save.currency;
  const stashBefore = save.stash.length;
  check("buy succeeds", market.buyNpcListing(listing.id) === true);
  check("buy charges price", save.currency === before - listing.price);
  check("buy adds item to stash", save.stash.length === stashBefore + 1);
  const state = market._test.marketState();
  check("bought diff stored", (state.bought[10] || []).includes(listing.id));
  check("pressure rises on buy",
    market._test.pressureOf(state, market._test.itemKey(listing.item)) > 0);
  check("re-buy rejected", market.buyNpcListing(listing.id) === false);
}

// 6. Player listing: fee charged, item leaves stash, slot limit, expiry
//    returns the item, pressure decays on day advance.
{
  const { save, market } = makeWorld();
  const state = market._test.marketState();
  // Seed pressure to observe decay.
  market._test.addPressure(state, "material:木材", 0.5);
  const before = save.currency;
  // List the gem at 3x reference: near-zero sell chance, should expire.
  const gem = save.stash[0];
  const reference = market.referencePrice(gem, 10, state);
  check("list succeeds", market.listPlayerItem(0, reference * 3) === true);
  check("fee charged at listing", save.currency < before);
  check("item left stash", !save.stash.some(i => i.name === "宝石"));
  check("one active listing", state.listings.length === 1);
  // Advance 8 days: expiry (listed day 10, expires day 17, return day 18).
  save.base.garden.completedExpeditions = 18;
  market.reconcile();
  check("expiry returns item", save.stash.some(i => i.name === "宝石"));
  check("listing cleared after expiry", state.listings.length === 0);
  check("pressure decays on day advance",
    market._test.pressureOf(state, "material:木材") < 0.5 * 0.7 ** 8 + 0.01);
}

// 7. Sold listing pays out and pressure falls.
{
  const { save, market } = makeWorld();
  const state = market._test.marketState();
  // List the wood stack (pressure delta is large for cheap materials).
  const woodIndex = save.stash.findIndex(i => i.name === "木材");
  const wood = save.stash[woodIndex];
  const reference = market.referencePrice(wood, 10, state);
  // Price at half the reference: 95% daily sell chance; advance days
  // until sold (deterministic rolls, should sell within the window).
  market.listPlayerItem(woodIndex, Math.max(1, Math.floor(reference / 2)));
  const afterList = save.currency;
  save.base.garden.completedExpeditions = 17;
  market.reconcile();
  check("cheap listing sells within window", state.listings.length === 0);
  check("sale pays asking price", save.currency > afterList);
  check("pressure falls on sell",
    market._test.pressureOf(state, "material:木材") < 0);
}

// 8. Old save without market state gets safe defaults.
{
  const { save, market } = makeWorld();
  delete save.base.market;
  const state = market._test.marketState();
  check("old-save defaults",
    state && Array.isArray(state.listings) &&
    typeof state.pressure === "object" &&
    Number.isFinite(state.lastDay));
  check("render works on old save", typeof market.render() === "string");
  check("price line shows grid size", /価格：\d+（相場比\d+%） \/ \d+×\d+マス/.test(market.render()));
}

// 9. Crafted items cannot be listed; looted twins can (2026-12-24).
{
  const { save, game, market } = makeWorld({
    stash: [
      { name: "ナイフ", kind: "weapon", damage: 22, slots: 1, crafted: true },
      { name: "ナイフ", kind: "weapon", damage: 22, slots: 1 },
      { name: "加工金属", kind: "material", amount: 3, rarity: 3, slots: 1, crafted: true },
      { name: "加工金属", kind: "material", amount: 2, rarity: 3, slots: 1 }
    ]
  });
  const targets = market._test.listableStashItems();
  check("crafted excluded from listable",
    targets.length === 2 && targets.every(t => t.item.crafted !== true));
  const before = save.currency;
  check("crafted listing rejected", market.listPlayerItem(0, 100) === false);
  check("crafted stays in stash", save.stash.length === 4);
  check("no fee on crafted rejection", save.currency === before);
  check("crafted rejection logged",
    game.logs.some(m => m.includes("クラフト品は市場に出品できません")));
  const lootedIndex = save.stash.findIndex(i => i.name === "ナイフ" && !i.crafted);
  check("looted twin listable", market.listPlayerItem(lootedIndex, 100) === true);
  // Material stacks: crafted and looted never merge into one stack.
  eval(readFileSync(join(here, "..", "efr_material_stack.js"), "utf8"));
  const stack = globalThis.window.EFRMaterialStack;
  const list = [{ name: "加工金属", kind: "material", amount: 2, weight: 1 }];
  check("crafted material does not merge into looted stack",
    stack.mergeInto(list,
      { name: "加工金属", kind: "material", amount: 3, weight: 1.5, crafted: true }) === false
    && list[0].amount === 2);
  list.push({ name: "加工金属", kind: "material", amount: 3, weight: 1.5, crafted: true });
  check("split-stack merge keeps crafted separate",
    stack.mergeSplitStacks(list) === 0 && list.length === 2);
}

console.log(failures === 0 ? "ALL PASS" : failures + " FAIL");
process.exit(failures === 0 ? 0 : 1);
