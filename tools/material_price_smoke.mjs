#!/usr/bin/env node
// 素材の品目別基礎価値スモーク（2026-12-20）。
// きりあ「アイテムごとに単価は変えていいと思うけど全部レア毎に同じなの？」
// 「そのアイテム毎の基礎価値プラス市場のランダムの価格になるから
// いい感じにならない？」への検証:
//  1. 価格表が素材カタログ全品目を覆い、係数は原則0.5〜2倍、
//     レアリティ内中央値（種除く）は錨の近くに保たれる
//  2. 同じレアリティ内でも単価が実際にばらける
//  3. 売却30%・購入150%の歯止めと、買って作って売る裁定が出ないこと
//  4. フリーマーケットの相場 = 品目別基礎価値 × 需給変動
//     （基本0.8〜1.3倍、★3は0.65〜1.8倍、希少0.5〜2.5倍）× 圧力
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const expansion = read("efr_expansion.js");
const base = read("efr_base_integration.js");
const market = read("efr_market.js");
const commissions = read("efr_commissions.js");
const design = read("EFR_GAME_DESIGN.md");
const html = read("index.html");
const summary = JSON.parse(read("tools/material_prices_summary.json"));

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

// 価格表を実際に読み込む
globalThis.window = {};
eval(read("efr_material_prices.js"));
const prices = window.EFRMaterialPrices;
check("price table loads with lookup helper",
  prices && typeof window.EFRMaterialPrice === "function" &&
  window.EFRMaterialPrice("鉄くず") === prices["鉄くず"] &&
  window.EFRMaterialPrice("存在しない素材") === 0);

// カタログ（素材一覧＋中間素材＋レアリティ表）を独立に洗い出す
const rarities = {};
{
  const start = expansion.indexOf("materialRarities: Object.freeze({");
  const block = expansion.slice(start, expansion.indexOf("}),", start));
  for (const m of block.matchAll(/"([^"]+)":(\d)/g)) rarities[m[1]] = +m[2];
}
function listAfter(anchor) {
  const i = expansion.indexOf(anchor);
  const s = expansion.indexOf("[", i);
  let depth = 0, end = -1;
  for (let j = s; j < expansion.length; j++) {
    if (expansion[j] === "[") depth++;
    else if (expansion[j] === "]") { depth--; if (!depth) { end = j; break; } }
  }
  return [...expansion.slice(s, end).matchAll(/"([^"]+)"/g)].map(m => m[1]);
}
const catalog = [...new Set([
  ...listAfter("materials: ["),
  ...listAfter("intermediateMaterials: Object.freeze(["),
  ...Object.keys(rarities),
])];
const rarityOf = n => Math.max(1, Math.min(5, rarities[n] || 1));
const RARITY_BASE = { 1: 100, 2: 300, 3: 800, 4: 2000, 5: 5000 };
const isSeed = n => n.endsWith("の種");

check("every catalog material has a per-item price",
  catalog.every(n => Number.isFinite(prices[n]) && prices[n] > 0),
  catalog.filter(n => !(prices[n] > 0)).join(","));
check("price table has no stray entries",
  Object.keys(prices).every(n => catalog.includes(n)),
  Object.keys(prices).filter(n => !catalog.includes(n)).join(","));

const factors = catalog.map(n => prices[n] / RARITY_BASE[rarityOf(n)]);
check("per-item factors stay within 0.5-2.0x of rarity anchor",
  Math.min(...factors) >= 0.5 && Math.max(...factors) <= 2.0,
  `min=${Math.min(...factors)} max=${Math.max(...factors)}`);

for (let rarity = 1; rarity <= 5; rarity++) {
  const names = catalog.filter(n => rarityOf(n) === rarity);
  const values = names.map(n => prices[n]);
  const nonSeed = names.filter(n => !isSeed(n)).map(n => prices[n])
    .sort((a, b) => a - b);
  const median = nonSeed[Math.floor(nonSeed.length / 2)];
  check(`★${rarity} median (excl. seeds) stays near anchor ${RARITY_BASE[rarity]}`,
    median >= RARITY_BASE[rarity] * 0.9 && median <= RARITY_BASE[rarity] * 1.1,
    `median=${median}`);
  check(`★${rarity} prices actually vary per item`,
    new Set(values).size >= 12 && Math.max(...values) > Math.min(...values) * 1.5,
    `distinct=${new Set(values).size}/${values.length} ` +
    `min=${Math.min(...values)} max=${Math.max(...values)}`);
}
check("basic shop materials are not all the same price",
  new Set(["木材", "鉄くず", "布", "ネジ", "ボルト", "ガラス", "ケーブル"]
    .map(n => prices[n])).size >= 5);
check("seeds differ by crop value",
  prices["古代の種"] > prices["小麦の種"] &&
  prices["スターフルーツの種"] > prices["ブルージャズの種"]);
check("cores have distinct per-item values",
  new Set([prices["毒性核"], prices["エネルギー核"], prices["変異核"]]).size === 3);

// 歯止め: 売却30% < 購入150%、裁定なし
check("sell 30% stays below buy 150% for every material",
  catalog.every(n =>
    Math.floor(prices[n] * 0.30) < Math.ceil(prices[n] * 1.50)));
check("generator reports zero craft arbitrage violations",
  summary.arbitrageViolations.length === 0,
  JSON.stringify(summary.arbitrageViolations));
check("spot arbitrage check: 加工金属 sell <= buy 鉄くずx3",
  Math.floor(prices["加工金属"] * 0.30) <=
    Math.ceil(prices["鉄くず"] * 1.50) * 3,
  `sell=${Math.floor(prices["加工金属"] * 0.30)} ` +
  `buy=${Math.ceil(prices["鉄くず"] * 1.50) * 3}`);
check("sell/buy rates unchanged in base integration",
  base.includes("ECONOMY_SELL_RATE=0.30") &&
  base.includes("ECONOMY_BUY_RATE=1.50"));
check("core shop stays core-denominated (汚染商会)",
  base.includes("CORE_SHOP_EQUIPMENT_PRICES=Object.freeze([2,3,4,6,9])") &&
  base.includes("CORE_SHOP_RELIC_PRICES=Object.freeze([1,2,3,5,8])"));
check("commission rewards ride on itemBasicValue (per-item value)",
  commissions.includes("core.itemBasicValue({ name, kind: \"material\""));
check("mass recipes still substitute a core (量産レシピ)",
  base.includes("CORE_MASS_RECIPES") && prices["毒性核"] > 0);

// 配線: 本体が価格表を引く、読み込み順、金策作物の基礎価値
check("base integration reads per-item price table",
  base.includes("window.EFRMaterialPrice?.(materialName)"));
check("cash-crop farmBaseValue feeds itemBasicValue (market base)",
  base.includes("const farmBaseValue=Number(item.farmBaseValue);"));
check("index.html loads price table before base integration",
  html.indexOf("efr_material_prices.js") >= 0 &&
  html.indexOf("efr_material_prices.js") < html.indexOf("efr_base_integration.js"));
check("price table is generated, not hand-listed",
  read("efr_material_prices.js").includes("tools/gen_material_prices.mjs") &&
  design.includes("品目別基礎価値"));

// 市場: 相場 = 品目別基礎価値 × 需給変動 × 圧力
check("market referencePrice multiplies itemBasicValue by fluctuation",
  market.includes("baseValue*mult*pressureFactor"));
window.EFRBaseCore = {
  itemBasicValue: item =>
    (prices[item.name] || 0) * Math.max(1, item.amount || 1),
  itemUnitBaseValue: item => prices[item.name] || 0,
};
eval(market);
const M = window.EFRMarket;
check("market bands: basic 0.8-1.3, ★3 0.65-1.8, rare 0.5-2.5",
  JSON.stringify(M._test.bandFor(1)) === "[0.8,1.3]" &&
  JSON.stringify(M._test.bandFor(2)) === "[0.8,1.3]" &&
  JSON.stringify(M._test.bandFor(3)) === "[0.65,1.8]" &&
  JSON.stringify(M._test.bandFor(4)) === "[0.5,2.5]" &&
  JSON.stringify(M._test.bandFor(5)) === "[0.5,2.5]");

for (const [name, rarity] of [["鉄くず", 1], ["革", 2], ["火薬", 3],
                              ["加工金属", 4], ["変異核", 5]]) {
  const item = { name, kind: "material", amount: 1, rarity };
  const key = M._test.itemKey(item);
  const [lo, hi] = M._test.bandFor(rarity);
  const mults = [];
  let formulaOk = true;
  for (let day = 0; day <= 60; day++) {
    const mult = M._test.baseMultiplier(key, rarity, day);
    mults.push(mult);
    const expected = Math.max(1, Math.round(prices[name] * mult));
    if (M.referencePrice(item, day, { pressure: {} }) !== expected) {
      formulaOk = false;
    }
  }
  check(`market price for ${name} = per-item base ${prices[name]} x fluctuation`,
    formulaOk);
  check(`market fluctuation for ${name} stays in band and actually moves`,
    Math.min(...mults) >= lo && Math.max(...mults) <= hi &&
    new Set(mults.map(m => m.toFixed(4))).size > 10,
    `min=${Math.min(...mults).toFixed(3)} max=${Math.max(...mults).toFixed(3)}`);
}
// 同じ★1でも基礎価値が違えば相場の水準が違う
{
  const day = 10;
  const iron = M.referencePrice(
    { name: "鉄くず", kind: "material", amount: 1, rarity: 1 }, day, { pressure: {} });
  const bait = M.referencePrice(
    { name: "練り餌", kind: "material", amount: 1, rarity: 1 }, day, { pressure: {} });
  check("same-rarity materials keep different market levels",
    prices["鉄くず"] > prices["練り餌"] * 2 && iron > bait,
    `鉄くず=${iron} 練り餌=${bait}`);
  // 圧力（買い圧力）が相場を押し上げる
  const key = M._test.itemKey({ name: "鉄くず", kind: "material" });
  const pressured = M.referencePrice(
    { name: "鉄くず", kind: "material", amount: 1, rarity: 1 },
    day, { pressure: { [key]: 0.5 } });
  check("buying pressure pushes market price above fluctuation-only price",
    pressured > iron, `pressured=${pressured} base=${iron}`);
}

console.log(`\nmaterial_price_smoke: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
