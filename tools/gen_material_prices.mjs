#!/usr/bin/env node
/* EFR 素材の品目別基礎価値 生成スクリプト
 * 使い方: node tools/gen_material_prices.mjs
 * 出力: efr_material_prices.js（window.EFRMaterialPrices: 素材名→基礎価値）
 *       tools/material_prices_summary.json（分布・裁定チェック集計）
 *
 * 付け方（2026-12-20 きりあ「アイテムごとに単価は変えていいと思うけど
 * 全部レア毎に同じなの？」）:
 *  - 錨はレアリティ基礎価値（★1=100 ★2=300 ★3=800 ★4=2000 ★5=5000）。
 *    品目係数は原則 0.5〜2.0 倍で、桁差の設計は維持する。
 *  - 係数の材料: 用途の広さ（efr_material_uses.js の使い道数、対数）、
 *    入手経路（建物プロファイル出現数。多いほど入手しやすく安い、
 *    無いものは特殊経路として高い）、加工段階（中間素材・素材レシピ
 *    出力は高い）、重さ（ITEM_WEIGHT_SPECS / materialItem の weight。
 *    重いものは運搬コスト分だけ高い）、品目固有の需給差（名前ハッシュ
 *    ±8% の決定的な微差。同条件の品目が全部同額になるのを避ける）。
 *  - 種は使い道表に載らない（植える用途）ため、作物基礎価値から付ける。
 *  - レアリティごとに中央値で正規化し、全体の価格水準は変えない
 *    （種は正規化の母集団から除く）。
 *  - 裁定上限: 素材レシピ出力は「材料を店で買って作って売ると利益」に
 *    ならないよう、基礎価値 ≦ 4×（製作原価/完成数）で頭を打つ
 *    （売却30%・購入150% なので損益分岐は5倍。余裕を持って4倍）。
 *    実効価値は従来どおり max(品目基礎価値, 製作原価/完成数)。
 *  - 市場価格はこの基礎価値に需給変動（基本0.8〜1.3倍、★3は
 *    0.65〜1.8倍、希少0.5〜2.5倍）と圧力が掛かる（efr_market.js
 *    referencePrice = itemBasicValue × baseMultiplier × pressure）。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const expansion = read("efr_expansion.js");
const integration = read("efr_base_integration.js");
const garden = read("efr_garden.js");
const game = read("game.js");

const RARITY_BASE = { 1: 100, 2: 300, 3: 800, 4: 2000, 5: 5000 };
const SELL_RATE = 0.30;
const BUY_RATE = 1.50;

// ---- 素材カタログ（レアリティ・素材一覧・中間素材・建物プロファイル） ----
const rarities = {};
{
  const start = expansion.indexOf("materialRarities: Object.freeze({");
  const block = expansion.slice(start, expansion.indexOf("}),", start));
  for (const m of block.matchAll(/"([^"]+)":(\d)/g)) rarities[m[1]] = +m[2];
}
function listAfter(src, anchor) {
  const i = src.indexOf(anchor);
  if (i < 0) throw new Error("anchor not found: " + anchor);
  const s = src.indexOf("[", i);
  let depth = 0, end = -1;
  for (let j = s; j < src.length; j++) {
    if (src[j] === "[") depth++;
    else if (src[j] === "]") { depth--; if (!depth) { end = j; break; } }
  }
  return [...src.slice(s, end).matchAll(/"([^"]+)"/g)].map(m => m[1]);
}
const materials = listAfter(expansion, "materials: [");
const intermediates = new Set(listAfter(expansion, "intermediateMaterials: Object.freeze(["));
const catalog = [...new Set([...materials, ...intermediates, ...Object.keys(rarities)])];
const rarityOf = name => Math.max(1, Math.min(5, rarities[name] || 1));

const profileCount = {};
{
  const start = expansion.indexOf("materialProfiles: {");
  const end = expansion.indexOf("},", expansion.indexOf('"管理棟"', start));
  for (const m of expansion.slice(start, end).matchAll(/"([^"]+)":\[([^\]]*)\]/g)) {
    for (const n of m[2].matchAll(/"([^"]+)"/g)) {
      profileCount[n[1]] = (profileCount[n[1]] || 0) + 1;
    }
  }
}

// ---- 使い道数（生成済みデータ表を読む） ----
const uses = (() => {
  const src = read("efr_material_uses.js");
  const m = src.match(/window\.EFRMaterialUses=(\{.*\});\nwindow\.EFRMaterialUseList/s);
  if (!m) throw new Error("EFRMaterialUses not found; run tools/gen_material_uses.mjs first");
  return JSON.parse(m[1]);
})();

// ---- 種→作物基礎価値 ----
const seedCropValue = {};
for (const m of garden.matchAll(
  /make(Cash)?Crop\("([^"]+)","([^"]+)","[^"]+",\[[^\]]*\],(\d+),(?:(\d+),)?(\d+)(?:,|\))/g)) {
  seedCropValue[m[3]] = +m[6]; // baseValue 引数（作物基礎価値はこの10倍）
}

// ---- 重さ（ITEM_WEIGHT_SPECS と素材レシピの materialItem weight） ----
const weights = {};
{
  const start = game.indexOf("ITEM_WEIGHT_SPECS");
  const block = game.slice(start, game.indexOf("});", start));
  for (const m of block.matchAll(/"([^"]+)":([\d.]+)/g)) weights[m[1]] = +m[2];
}

// ---- 素材レシピ（出力が素材のもの。findRecipeForItem と同じく先勝ち） ----
// クラフト進行素材（施設Lvで追加される材料）も原価に入れる。
const progressMaterials = {};
{
  const start = integration.indexOf("const CRAFT_PROGRESS_MATERIALS=");
  const block = integration.slice(start, integration.indexOf("\n  };", start));
  for (const fac of block.matchAll(/(\w+):Object\.freeze\(\{([\s\S]*?)\n    \}\)/g)) {
    progressMaterials[fac[1]] = {};
    for (const lv of fac[2].matchAll(/(\d+):Object\.freeze\((\{[^{}]*\})\)/g)) {
      const cost = {};
      for (const c of lv[2].matchAll(/"([^"]+)":(\d+)/g)) cost[c[1]] = +c[2];
      progressMaterials[fac[1]][+lv[1]] = cost;
    }
  }
}
const materialRecipes = {}; // 出力素材名 -> {cost, quantity}
{
  const re = /\{\s*name:"([^"]+)",\s*facility:"([a-z]+)",\s*level:(\d+),\s*(?:researchable:(?:true|false),\s*)?cost:(\{[^{}]*\})(?:\s*,\s*description:"[^"]*")?\s*,\s*make:\(\)=>(?:\(\{\.\.\.materialItem\("([^"]+)"(?:,([\d.]+))?(?:,\d+)?\)\s*,\s*amount:(\d+)\}\)|materialItem\("([^"]+)"(?:,([\d.]+))?(?:,\d+)?\)|\(\{name:"([^"]+)",kind:"material",amount:(\d+)[^}]*?weight:([\d.]+))/g;
  for (const m of integration.matchAll(re)) {
    const [, , facility, level, costText,
      spreadName, spreadWeight, spreadAmount,
      plainName, plainWeight,
      literalName, literalAmount, literalWeight] = m;
    const output = spreadName || plainName || literalName;
    if (!output || materialRecipes[output]) continue;
    const quantity = Math.max(1, +(spreadAmount || literalAmount || 1));
    const weight = +(spreadWeight || plainWeight || literalWeight || 0);
    if (weight > 0 && weights[output] === undefined) weights[output] = weight;
    const cost = {};
    for (const c of costText.matchAll(/"([^"]+)":(\d+(?:\.\d+)?)/g)) cost[c[1]] = +c[2];
    const extras = progressMaterials[facility]?.[+level];
    if (extras) {
      for (const [name, count] of Object.entries(extras)) {
        cost[name] = (cost[name] || 0) + count;
      }
    }
    materialRecipes[output] = { cost, quantity };
  }
  // 堆肥は costAlternatives（収穫物どれでも2個）。実行時の recipe.cost は
  // 先頭作物×2 で、作物は素材表外（基礎価値は★1扱い100）になる。
  if (!materialRecipes["堆肥"]) {
    materialRecipes["堆肥"] = { cost: { "小麦": 2 }, quantity: 1 };
  }
}

// ---- 係数 ----
function hash01(text) {
  let h = 2166136261;
  for (const ch of String(text)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}
const isSeed = name => name.endsWith("の種");
function rawFactor(name) {
  const useCount = (uses[name] || []).length;
  let factor = 0.62 + 0.16 * Math.log2(1 + useCount); // 用途の広さ
  const profiles = profileCount[name] || 0;           // 入手経路
  factor *= 1.12 - 0.02 * Math.min(profiles, 8);
  if (intermediates.has(name)) factor *= 1.12;        // 加工段階
  else if (materialRecipes[name]) factor *= 1.06;
  const weight = weights[name] || 0.5;                // 重さ
  if (weight > 7) factor *= 1.25;
  else if (weight > 2) factor *= 1.10;
  factor *= 0.92 + 0.16 * hash01(name);              // 品目固有の需給差
  return factor;
}
const factors = {};
for (let rarity = 1; rarity <= 5; rarity++) {
  const names = catalog.filter(n => rarityOf(n) === rarity && !isSeed(n));
  const sorted = names.map(rawFactor).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  for (const name of names) {
    // 中央値を1に保ったまま開きを広げる（0.5〜2倍の幅を使う）。
    factors[name] = Math.max(0.5, Math.min(2.0,
      Math.pow(rawFactor(name) / median, 1.25)));
  }
}
for (const name of catalog.filter(isSeed)) {
  const cropValue = seedCropValue[name];
  factors[name] = cropValue
    ? Math.max(0.5, Math.min(2.0, 0.5 + cropValue / 40))
    : 0.7; // 野菜の種（旧セーブ移行用）
}

function roundPrice(value) {
  const step = value < 200 ? 5 : value < 1000 ? 10 : value < 3000 ? 25 : 50;
  return Math.max(step, Math.round(value / step) * step);
}
const prices = {};
for (const name of catalog) {
  prices[name] = roundPrice(RARITY_BASE[rarityOf(name)] * factors[name]);
}

// ---- 裁定上限（買って作って売る利益を出さない） ----
function effectiveValue(name, trail = new Set()) {
  const fallback = prices[name] ?? RARITY_BASE[rarityOf(name)];
  const recipe = materialRecipes[name];
  if (!recipe || trail.has(name)) return fallback;
  const next = new Set(trail);
  next.add(name);
  let cost = 0;
  for (const [mat, count] of Object.entries(recipe.cost)) {
    cost += effectiveValue(mat, next) * count;
  }
  return Math.max(fallback, Math.ceil(cost / recipe.quantity));
}
const capped = [];
for (let iteration = 0; iteration < 20; iteration++) {
  let changed = false;
  for (const name of Object.keys(materialRecipes)) {
    if (!(name in prices)) continue;
    const recipe = materialRecipes[name];
    let cost = 0;
    for (const [mat, count] of Object.entries(recipe.cost)) {
      cost += effectiveValue(mat, new Set([name])) * count;
    }
    const cap = Math.floor(4 * cost / recipe.quantity);
    if (prices[name] > cap) {
      const before = prices[name];
      prices[name] = Math.max(5, cap - (cap % 5));
      if (!capped.some(c => c.name === name)) {
        capped.push({ name, before, after: prices[name], recipeCost: cost });
      }
      changed = true;
    }
  }
  if (!changed) break;
}

// ---- 検証集計 ----
const arbitrage = [];
for (const [name, recipe] of Object.entries(materialRecipes)) {
  if (!(name in prices)) continue;
  let cost = 0;
  for (const [mat, count] of Object.entries(recipe.cost)) {
    cost += effectiveValue(mat, new Set([name])) * count;
  }
  const sellTotal = SELL_RATE * effectiveValue(name) * recipe.quantity;
  const buyTotal = BUY_RATE * cost;
  if (sellTotal > buyTotal) {
    arbitrage.push({ name, sellTotal: Math.round(sellTotal), buyTotal: Math.round(buyTotal) });
  }
}
const byRarity = {};
for (let rarity = 1; rarity <= 5; rarity++) {
  const names = catalog.filter(n => rarityOf(n) === rarity);
  const values = names.map(n => prices[n]).sort((a, b) => a - b);
  const facs = names.map(n => prices[n] / RARITY_BASE[rarity]).sort((a, b) => a - b);
  const nonSeedValues = names.filter(n => !isSeed(n))
    .map(n => prices[n]).sort((a, b) => a - b);
  byRarity[rarity] = {
    count: names.length,
    base: RARITY_BASE[rarity],
    min: values[0],
    median: values[Math.floor(values.length / 2)],
    medianExcludingSeeds: nonSeedValues[Math.floor(nonSeedValues.length / 2)],
    max: values[values.length - 1],
    factorMin: +facs[0].toFixed(3),
    factorMedian: +facs[Math.floor(facs.length / 2)].toFixed(3),
    factorMax: +facs[facs.length - 1].toFixed(3),
    distinctPrices: new Set(values).size,
    cheapest: names.reduce((a, b) => prices[a] <= prices[b] ? a : b),
    priciest: names.reduce((a, b) => prices[a] >= prices[b] ? a : b),
  };
}
const summary = {
  materials: catalog.length,
  materialRecipes: Object.keys(materialRecipes).length,
  byRarity,
  cappedByArbitrage: capped,
  arbitrageViolations: arbitrage,
  cores: {
    "毒性核": prices["毒性核"],
    "エネルギー核": prices["エネルギー核"],
    "変異核": prices["変異核"],
  },
};

// ---- 出力 ----
const sortedPrices = {};
for (const name of [...catalog].sort((a, b) => a.localeCompare(b, "ja"))) {
  sortedPrices[name] = prices[name];
}
const header = `/* 自動生成: tools/gen_material_prices.mjs（手で編集しないこと）
 * 素材名 → 品目別基礎価値。錨はレアリティ基礎価値
 * （★1=100 ★2=300 ★3=800 ★4=2000 ★5=5000）で、品目係数は
 * 用途の広さ・入手経路・加工段階・重さ・品目固有の需給差から
 * 決定的に算出し、レアリティ内中央値で正規化する（原則0.5〜2倍）。
 * 種は作物基礎価値から付ける。素材レシピ出力は裁定上限
 * （基礎価値 ≦ 4×製作原価/完成数）で頭を打つ。
 * 売却=基礎価値×0.30、購入=基礎価値×1.50。市場価格はこの基礎価値に
 * 需給変動（基本0.8〜1.3倍、希少0.5〜2.5倍）と圧力が掛かる。
 * 再生成: node tools/gen_material_prices.mjs
 */
`;
const body = header +
  "window.EFRMaterialPrices=" + JSON.stringify(sortedPrices) + ";\n" +
  "window.EFRMaterialPrice=function(name){var v=window.EFRMaterialPrices[String(name||\"\")];return Number.isFinite(v)?v:0;};\n";
writeFileSync(join(ROOT, "efr_material_prices.js"), body);
writeFileSync(join(ROOT, "tools", "material_prices_summary.json"),
  JSON.stringify(summary, null, 1) + "\n");
console.log(`materials=${catalog.length} recipes=${Object.keys(materialRecipes).length} ` +
  `capped=${capped.length} arbitrage=${arbitrage.length}`);
for (let rarity = 1; rarity <= 5; rarity++) {
  const s = byRarity[rarity];
  console.log(`★${rarity} base=${s.base} count=${s.count} min=${s.min}(${s.cheapest}) ` +
    `median=${s.median} max=${s.max}(${s.priciest}) distinct=${s.distinctPrices}`);
}
if (arbitrage.length) {
  console.error("arbitrage violations:", JSON.stringify(arbitrage));
  process.exit(1);
}
