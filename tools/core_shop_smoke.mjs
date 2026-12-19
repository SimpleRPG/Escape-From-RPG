#!/usr/bin/env node
// 汚染商会（2026-12-19きりあ指示）: 核を通貨とし、核付与済み装備と
// 浄化済み遺物だけを売る。補充は1日毎ランダム（日付決定的・在庫1）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

const mat = (name, amount) => ({
  name, kind: "material", amount, weight: amount * 8, rarity: 5,
  slots: 1, gridW: 3, gridH: 4
});

function makeWorld({ stash = [], day = 10, equipment = { relic: null }, facilities = { shop: 1 }, objects = [] } = {}) {
  const game = {
    save: {
      stash,
      currency: 10000,
      equipment,
      base: {
        level: 5, xp: 0, facilities,
        garden: { completedExpeditions: day, objects }
      },
      warehouse: { level: 3, cases: [] }
    },
    player: { loot: [] },
    logMessage() {},
    persist() {},
    renderInventory() {},
    renderBase() {}
  };
  const ingredientNames = [...new Set(
    [...read("efr_base_integration.js").matchAll(/"([^"]+)"/g)]
      .map(m => m[1])
  )];
  const sandbox = {
    window: {
      EFRGame: game,
      EFRContentExpansion: {
        catalog: { materials: ingredientNames, intermediateMaterials: [] }
      },
      EFRSpecTables: { PRODUCE_QUALITIES: ["normal"], ARMOR_SLOTS: ["head", "chest", "legs"] }
    },
    console,
    setInterval: () => 0,
    setTimeout: () => 0
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(read("efr_options.js"), sandbox);
  vm.runInContext(read("efr_relic.js"), sandbox);
  vm.runInContext(read("efr_garden.js"), sandbox);
  vm.runInContext(read("efr_base_integration.js"), sandbox);
  sandbox.window.EFRGarden?.ensureBase?.();
  if (sandbox.window.EFRGarden?.ensureBase) {
    game.save.base.garden.completedExpeditions = day;
  }
  return { game, core: sandbox.window.EFRBaseCore, win: sandbox.window };
}

const coreProducts = core =>
  core.shopProducts().filter(p => p.store === "汚染商会");

// --- ラインナップ: 装備3＋遺物3、決定的、付与と浄化済み ---
{
  const { core, win } = makeWorld();
  const products = coreProducts(core);
  check("core shop has 6 products", products.length === 6,
    `count=${products.length}`);
  const equipment = products.filter(p => p.item.kind !== "relic");
  const relics = products.filter(p => p.item.kind === "relic");
  check("3 equipment + 3 relics",
    equipment.length === 3 && relics.length === 3);
  check("equipment all core-infused",
    equipment.every(p => p.item.coreInfusion?.optionId &&
      win.EFREquipmentOptions.definition(p.item.coreInfusion.optionId)));
  check("infusion effect wired into mods",
    equipment.every(p => win.EFREquipmentOptions.modsFor(p.item)));
  check("infusion shown in describe",
    equipment.every(p => win.EFREquipmentOptions.describe(p.item)
      .some(row => row.name.startsWith("核付与："))));
  check("relics purified with known effect",
    relics.every(p => p.item.purified === true &&
      !win.EFRRelic.effectLabel(p.item).includes("効果不明")));
  check("prices are core counts by rarity",
    products.every(p => p.corePrice >= 1 && p.corePrice <= 9 &&
      p.stock === 1));
  const again = coreProducts(core);
  check("same day lineup deterministic",
    JSON.stringify(products.map(p => [p.id, p.name, p.corePrice,
      p.item.rarity, p.item.coreInfusion?.optionId || p.item.effect?.type]))
    === JSON.stringify(again.map(p => [p.id, p.name, p.corePrice,
      p.item.rarity, p.item.coreInfusion?.optionId || p.item.effect?.type])));
}

// --- 日替わり: 翌日は別ラインナップ ---
{
  const a = coreProducts(makeWorld({ day: 10 }).core)
    .map(p => p.name + p.corePrice).join(",");
  const b = coreProducts(makeWorld({ day: 11 }).core)
    .map(p => p.name + p.corePrice).join(",");
  check("lineup changes next day", a !== b, `${a} vs ${b}`);
}

// --- 購入: 核の合計で払い、所持金は減らない、在庫は当日限り ---
{
  const { game, core } = makeWorld({
    stash: [mat("毒性核", 3), mat("エネルギー核", 3), mat("変異核", 3)]
  });
  const product = coreProducts(core)
    .sort((x, y) => x.corePrice - y.corePrice)[0];
  const moneyBefore = game.save.currency;
  const coresBefore = core.coreCount();
  const result = core.purchaseShopProduct(product.id);
  check("purchase succeeds paying cores",
    result.success === true &&
    core.coreCount() === coresBefore - product.corePrice,
    JSON.stringify(result));
  check("currency untouched", game.save.currency === moneyBefore);
  check("item in stash",
    game.save.stash.some(item => item.name === product.item.name &&
      item.kind === product.item.kind));
  const after = coreProducts(core).find(p => p.id === product.id);
  check("stock gone same day", after.stock === 0);
  const retry = core.purchaseShopProduct(product.id);
  check("cannot buy twice same day", retry.success === false);
}

// --- 核不足: 何も消費しない ---
{
  const { game, core } = makeWorld({ stash: [mat("毒性核", 0)] });
  game.save.stash = [];
  const product = coreProducts(core)[0];
  const result = core.purchaseShopProduct(product.id);
  check("insufficient cores rejected",
    result.success === false && result.reason === "cores" &&
    game.save.stash.length === 0,
    JSON.stringify(result));
}

// --- 種類を問わず合計で払える（多い核から使う） ---
{
  const { core } = makeWorld({
    stash: [mat("毒性核", 1), mat("エネルギー核", 5), mat("変異核", 1)]
  });
  const product = coreProducts(core)
    .find(p => p.corePrice <= 3) || coreProducts(core)[0];
  const result = core.purchaseShopProduct(product.id);
  check("mixed cores pay total", result.success === true,
    JSON.stringify(result));
  check("core total reduced by price",
    core.coreCount() === 7 - product.corePrice);
}

// --- 旧セーブ: shop状態なしでも生成できる ---
{
  const { game, core } = makeWorld();
  delete game.save.base.shop;
  check("old save without shop state works",
    coreProducts(core).length === 6);
}


// --- 自前付与: 整備台Lv4で核1個、系統抽選、上書き再消費 ---
{
  const weapon = { name: "テスト剣", kind: "weapon", rarity: 3, options: ["melee_bleed"] };
  const armor = { name: "テスト鎧", kind: "armor", rarity: 2, options: [] };
  const backpack = { name: "テスト鞄", kind: "backpack", rarity: 2, options: [] };
  const { game, core, win } = makeWorld({
    stash: [mat("毒性核", 2), mat("エネルギー核", 1), mat("変異核", 1)],
    equipment: { weapon1: weapon, chest: armor, backpack, relic: null },
    facilities: { shop: 1, maintenance: 3 },
    objects: [{ type: "facility", facilityKey: "maintenance", x: 0, y: 0 }]
  });
  const before = core.coreCount();
  check("infusion blocked below maintenance Lv4",
    core.infuseEquipmentCore("weapon1", "毒性核", () => 0) === false &&
    core.coreCount() === before && !weapon.coreInfusion);
  game.save.base.facilities.maintenance = 4;
  const info = core.coreInfusionInfo("weapon1", "毒性核");
  check("conflicting option excluded from candidates",
    info.canInfuse && info.candidates.length === 1 &&
    info.candidates[0] === "melee_burn",
    JSON.stringify(info.candidates));
  const result = core.infuseEquipmentCore("weapon1", "毒性核", () => 0);
  check("self infusion consumes one core",
    result.success === true && core.coreCount() === before - 1 &&
    weapon.coreInfusion.core === "毒性核" &&
    weapon.coreInfusion.optionId === "melee_burn");
  check("self infusion wired into mods/describe",
    Boolean(win.EFREquipmentOptions.modsFor(weapon)) &&
    win.EFREquipmentOptions.describe(weapon)
      .some(row => row.name.startsWith("核付与：")));
  const overwrite = core.infuseEquipmentCore("weapon1", "エネルギー核", () => 0);
  check("overwrite reconsumes and stays single",
    overwrite.success === true && core.coreCount() === before - 2 &&
    weapon.coreInfusion.core === "エネルギー核" &&
    ["melee_swift", "melee_light"].includes(weapon.coreInfusion.optionId));
  const armorResult = core.infuseEquipmentCore("chest", "変異核", () => 0);
  check("armor infusion from mutant pool",
    armorResult.success === true &&
    ["armor_regen", "armor_vitality"].includes(armor.coreInfusion.optionId));
  check("backpack not infusion target",
    core.coreInfusionInfo("backpack", "毒性核").target === false &&
    core.infuseEquipmentCore("backpack", "毒性核", () => 0) === false);
  check("insufficient core rejected without change",
    core.infuseEquipmentCore("chest", "変異核", () => 0) === false &&
    armor.coreInfusion.core === "変異核");
}

// --- 静的配線 ---
{
  const hub = read("efr_hub.js");
  const base = read("efr_base_integration.js");
  check("hub store switch includes core shop",
    hub.includes('"汚染商会"') && hub.includes("corePrice"));
  check("base generates core shop products",
    base.includes("coreShopProducts") && base.includes("CORE_SHOP_STORE"));
  check("hub maintenance has infusion buttons",
    hub.includes('data-action="coreInfusion"') &&
    hub.includes("coreInfusionInfo"));
}

console.log(`core_shop_smoke: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
