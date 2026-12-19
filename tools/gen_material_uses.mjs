#!/usr/bin/env node
/* EFR 素材の使い道データ生成スクリプト
 * 使い方: node tools/gen_material_uses.mjs
 * 出力: efr_material_uses.js（window.EFRMaterialUses: 素材名→使い道ラベル配列）
 *       tools/material_uses_summary.json（集計）
 * 収集元（すべて決定的にソース解析）:
 *  - クラフトレシピ（efr_base_integration.js の {name,facility,level,cost}）
 *  - 施設の建設・強化コスト（同 FACILITIES / FACILITY_BUILD_COSTS）
 *  - 装備のLv強化・レア度強化コスト表と系統別アクセント（同）
 *  - 装備の修理（repair() が消費する 鉄くず / 高品質金属）
 *  - 畑の強化段階コストと設置コスト（efr_garden.js）
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const integration = read("efr_base_integration.js");
const garden = read("efr_garden.js");

const FACILITY_NAMES = {
  storage: "倉庫", shop: "ショップ", market: "市場", workbench: "工作台", workshop: "工房",
  maintenance: "整備台", medical: "医療設備", kitchen: "調理台",
  research: "研究所", alchemy: "錬金台", training: "訓練場", hand: "手作業",
  command: "指示台", barn: "動物小屋", relicWorkshop: "遺物工房",
  keyRegistry: "鍵登録施設",
};

const uses = new Map(); // material -> Map(label -> order)
let orderSeq = 0;
function addUse(material, label, rank) {
  if (!material) return;
  if (!uses.has(material)) uses.set(material, new Map());
  const m = uses.get(material);
  if (!m.has(label)) m.set(label, rank * 100000 + (orderSeq++));
}
function costKeys(costLiteral) {
  return [...costLiteral.matchAll(/"([^"]+)"\s*:/g)].map(m => m[1]);
}
function balanced(src, startIdx) {
  // startIdx は "{" の位置。前方へ対応する "}" までを返す
  let depth = 0;
  for (let i = startIdx; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(startIdx, i + 1); }
  }
  throw new Error("unbalanced braces");
}

// ---- クラフトレシピ ----
let recipeCount = 0;
for (const m of integration.matchAll(/\{\s*name:"([^"]+)",\s*facility:"([a-z]+)",\s*level:(\d+),\s*(?:researchable:(?:true|false),\s*)?cost:(\{[^{}]*\})/g)) {
  const [, product, facility, level, cost] = m;
  const fac = FACILITY_NAMES[facility] || facility;
  for (const mat of costKeys(cost)) {
    addUse(mat, `クラフト：${product}（${fac} Lv.${level}）`, 1);
  }
  recipeCount++;
}

// 堆肥は costAlternatives（収穫物50種どれでも×2）で作るため、
// 上の cost 解析では素材が拾えない。作物一覧から使い道を足す。
{
  const cropsBlock = integration.match(/const FARM_COMPOST_CROPS=\[(.*?)\];/s)?.[1] || "";
  for (const m of cropsBlock.matchAll(/"([^"]+)"/g)) {
    addUse(m[1], "クラフト：堆肥（工作台 Lv.1）", 1);
  }
}

// ---- 施設コスト ----
function parseFacilities(src) {
  const result = {};
  const re = /\n    (\w+):\{\n      name:"([^"]+)"/g;
  let m;
  const starts = [];
  while ((m = re.exec(src))) starts.push({ key: m[1], name: m[2], idx: m.index });
  for (let i = 0; i < starts.length; i++) {
    const chunk = src.slice(starts[i].idx, i + 1 < starts.length ? starts[i + 1].idx : undefined);
    const costIdx = chunk.indexOf("cost:[");
    if (costIdx < 0) { result[starts[i].key] = { name: starts[i].name, costs: [] }; continue; }
    const arrStart = chunk.indexOf("[", costIdx);
    let depth = 0, arrEnd = -1;
    for (let j = arrStart; j < chunk.length; j++) {
      if (chunk[j] === "[") depth++;
      else if (chunk[j] === "]") { depth--; if (depth === 0) { arrEnd = j; break; } }
    }
    const arrText = chunk.slice(arrStart, arrEnd + 1);
    const costs = [];
    for (let j = 0; j < arrText.length; j++) {
      if (arrText[j] === "{") { const obj = balanced(arrText, j); costs.push(obj); j += obj.length - 1; }
    }
    result[starts[i].key] = { name: starts[i].name, costs };
  }
  return result;
}
const facBlock = integration.slice(integration.indexOf("const FACILITIES={"), integration.indexOf("// Training is a placeable"));
const facilities = parseFacilities(facBlock);
const alchemySlice = integration.slice(integration.indexOf("FACILITIES.alchemy={"), integration.indexOf("// Training is a placeable"));
{
  const nameM = alchemySlice.match(/name:"([^"]+)"/);
  const costIdx = alchemySlice.indexOf("cost:[");
  const arrStart = alchemySlice.indexOf("[", costIdx);
  let depth = 0, arrEnd = -1;
  for (let j = arrStart; j < alchemySlice.length; j++) {
    if (alchemySlice[j] === "[") depth++;
    else if (alchemySlice[j] === "]") { depth--; if (depth === 0) { arrEnd = j; break; } }
  }
  const arrText = alchemySlice.slice(arrStart, arrEnd + 1);
  const costs = [];
  for (let j = 0; j < arrText.length; j++) {
    if (arrText[j] === "{") { const obj = balanced(arrText, j); costs.push(obj); j += obj.length - 1; }
  }
  facilities.alchemy = { name: nameM[1], costs };
}
// ショップ・市場は初期解放・レベル無し（always）。建設・強化の
// 使い道として出さない。
const ALWAYS_FACILITIES = new Set(["shop", "market"]);
for (const [key, f] of Object.entries(facilities)) {
  if (ALWAYS_FACILITIES.has(key)) continue;
  f.costs.forEach((cost, i) => {
    // facilityCost(): storage は cost[lv]（Lv0起点）、他は cost[lv-1]（Lv1起点）
    const target = key === "storage" ? i + 1 : i + 2;
    for (const mat of costKeys(cost)) addUse(mat, `${f.name}の強化 Lv.${target}`, 2);
  });
}
// 建設コスト
{
  const idx = integration.indexOf("const FACILITY_BUILD_COSTS=");
  const objText = balanced(integration, integration.indexOf("{", idx));
  for (const m of objText.matchAll(/(\w+):Object\.freeze\((\{[^{}]*\})\)/g)) {
    if (ALWAYS_FACILITIES.has(m[1])) continue;
    const fac = FACILITY_NAMES[m[1]] || m[1];
    for (const mat of costKeys(m[2])) addUse(mat, `${fac}の建設`, 2);
  }
}

// ---- 装備強化 ----
function tableAfter(src, anchor) {
  const i = src.indexOf(anchor);
  if (i < 0) throw new Error("anchor not found: " + anchor);
  const t = src.indexOf("const table=", i);
  return balanced(src, src.indexOf("{", t));
}
for (const mat of costKeys(tableAfter(integration, "function equipmentLevelCost"))) {
  addUse(mat, "装備のLv強化", 3);
}
for (const mat of costKeys(tableAfter(integration, "function equipmentRarityCost"))) {
  addUse(mat, "装備のレア度強化", 3);
}
{
  const i = integration.indexOf("function adjustEquipmentUpgradeCost");
  const body = balanced(integration, integration.indexOf("{", i));
  for (const m of body.matchAll(/addUpgradeCost\(cost,"([^"]+)"/g)) {
    addUse(m[1], "装備のLv強化", 3);
    addUse(m[1], "装備のレア度強化", 3);
  }
}

// ---- 修理（repair(): 鉄くず＋高品質金属を消費） ----
addUse("鉄くず", "装備の修理", 4);
addUse("高品質金属", "装備の修理", 4);

// ---- 畑 ----
{
  const i = garden.indexOf("const GARDEN_UPGRADE_COSTS=");
  const objText = balanced(garden, garden.indexOf("{", i));
  // キーは到達Lv（2..10）。外側オブジェクト自体を段階として数えない。
  for (const m of objText.matchAll(/(\d+):Object\.freeze\((\{[^{}]*\})\)/g)) {
    for (const mat of costKeys(m[2])) addUse(mat, `敷地拡張 Lv.${m[1]}`, 5);
  }
  const typesIdx = garden.indexOf("const TYPES={");
  const typesText = balanced(garden, garden.indexOf("{", typesIdx));
  for (const m of typesText.matchAll(/\n    (\w+):\{\n      name:"([^"]+)",[\s\S]*?cost:(\{[^{}]*\})/g)) {
    for (const mat of costKeys(m[3])) addUse(mat, `畑の設置：${m[2]}`, 5);
  }
}

// ---- 出力 ----
const out = {};
let totalLabels = 0;
for (const [mat, labelMap] of [...uses.entries()].sort((a, b) => a[0].localeCompare(b[0], "ja"))) {
  const labels = [...labelMap.entries()].sort((a, b) => a[1] - b[1]).map(([l]) => l);
  out[mat] = labels;
  totalLabels += labels.length;
}
const header = `/* 自動生成: tools/gen_material_uses.mjs（手で編集しないこと）
 * 素材名 → 使い道（消費先）の一覧。詳細モーダルの「使い道」表示で使う。
 * 収集元: クラフトレシピ / 施設の建設・強化 / 装備のLv・レア度強化 / 修理 / 畑
 */
`;
const body = header +
  "window.EFRMaterialUses=" + JSON.stringify(out) + ";\n" +
  "window.EFRMaterialUseList=function(name){return window.EFRMaterialUses[String(name||\"\")]||[];};\n";
writeFileSync(join(ROOT, "efr_material_uses.js"), body);
writeFileSync(join(ROOT, "tools", "material_uses_summary.json"),
  JSON.stringify({ recipes: recipeCount, materialsWithUses: Object.keys(out).length, totalLabels }, null, 1) + "\n");
console.log(`recipes=${recipeCount} materialsWithUses=${Object.keys(out).length} totalLabels=${totalLabels}`);
