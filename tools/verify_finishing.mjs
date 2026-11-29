#!/usr/bin/env node
/* EFR 仕上げ3点の機械検証
 * 使い方: node tools/verify_finishing.mjs
 * 検証内容:
 *  1. 全 *.js の node --check
 *  2. 全装備名（カタログ＋C.weapons）が itemIconKey の exact 登録を持ち、
 *     解決先キーが shapes 辞書に実在し、汎用フォールバックでないこと
 *  3. 改名後の旧名が残っていないこと／レシピ生成物・ルート表の名前が
 *     カタログ等へ全件解決すること
 *  4. 消費先のある素材すべてに使い道リストが引けること（コスト側を再解析して照合）
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

// 1. node --check
const jsFiles = readdirSync(ROOT).filter(f => f.endsWith(".js"));
for (const f of jsFiles) {
  try { execFileSync("node", ["--check", join(ROOT, f)], { stdio: "pipe" }); }
  catch { check("node --check " + f, false); }
}
check(`node --check all (${jsFiles.length} files)`, fail === 0);

// 2. アイコン解決
const game = read("game.js");
const expansion = read("efr_expansion.js");
const exactBlock = game.slice(game.indexOf("const exact={"), game.indexOf("return exact[name]"));
const exact = {};
for (const m of exactBlock.matchAll(/"([^"]+)":"([a-zA-Z0-9_]+)"/g)) exact[m[1]] = m[2];
const shapesBlock = game.slice(game.indexOf("const shapes={"), game.indexOf("const shape=shapes[key]"));
const shapeKeys = new Set([...shapesBlock.matchAll(/^    ([a-zA-Z0-9_]+):'/gm)].map(m => m[1]));
// 汎用フォールバック扱いのキー（weapon/armor は kind 既定の素シルエット）。
// "rifle" は AR 専用シェイプ（ピクセルマスター付き）、"pack" は鞄の中型シェイプで、
// exact 登録済みなら専用として扱う。主判定は exact 登録の有無＋シェイプ実在。
const GENERIC = new Set(["weapon", "armor", "material", "item"]);

const catalogNames = [...game.matchAll(/\{name:"([^"]+)",kind:"(weapon|armor|backpack)"/g)].map(m => m[1]);
const weaponsBlock = expansion.slice(expansion.indexOf("weapons: ["), expansion.indexOf("],\n    ammo:"));
const firearmNames = [...weaponsBlock.matchAll(/\["([^"]+)",/g)].map(m => m[1]);
const allEquipment = [...new Set([...catalogNames, ...firearmNames])];
const badIcon = allEquipment.filter(n => !exact[n] || !shapeKeys.has(exact[n]) || GENERIC.has(exact[n]));
check(`equipment icon resolution (${allEquipment.length} items)`, badIcon.length === 0, badIcon.slice(0, 8).join(","));

// 3. 改名の残存と名前解決
const map = JSON.parse(read("tools/rename_map.json"));
const allSrc = jsFiles.map(f => read(f)).join("\n");
const remaining = map.filter(e => !e.iconOnly && (allSrc.includes('"' + e.old + '"') || allSrc.includes("'" + e.old + "'")));
check("no old names remain", remaining.length === 0, remaining.map(e => e.old).slice(0, 5).join(","));

const integration = read("efr_base_integration.js");
const catalogSet = new Set(catalogNames);
const firearmSet = new Set(firearmNames);
// 弓など、efr_expansion.js が名前で個別処理する武器も解決先として認める
const expansionHandled = new Set();
for (const m of expansion.matchAll(/name==="([^"]+)"/g)) expansionHandled.add(m[1]);
for (const m of expansion.matchAll(/n\.includes\("([^"]+)"\)/g)) expansionHandled.add(m[1]);
// レシピ生成物のうち装備 kind のものがカタログ/銃器/個別処理へ解決すること
let recipeBad = [];
for (const m of integration.matchAll(/\{name:"([^"]+)",facility:"[a-z]+",level:\d+,(?:researchable:(?:true|false),)?cost:\{[^{}]*\},make:\(\)=>\(\{name:"([^"]+)",kind:"(weapon|firearm|armor|backpack)"/g)) {
  const product = m[2];
  if (!catalogSet.has(product) && !firearmSet.has(product) && !expansionHandled.has(product)) recipeBad.push(product);
}
check("equipment recipe products resolve", recipeBad.length === 0, recipeBad.slice(0, 5).join(","));
// ルート振り替え表の名前解決
const lootBad = [];
for (const m of game.matchAll(/\{(?:name:)"([^"]+)",band:\d\}/g)) {
  if (!catalogSet.has(m[1])) lootBad.push(m[1]);
}
check("loot band table names resolve", lootBad.length === 0, lootBad.slice(0, 5).join(","));

// 4. 素材の使い道
global.window = {};
await import(join(ROOT, "efr_material_uses.js")).catch(() => {
  // window 代入のみのファイルなので eval で読み込む
  const src = read("efr_material_uses.js");
  new Function("window", src)(global.window);
});
const usesData = global.window.EFRMaterialUses || {};
// コスト側を再解析：全コストリテラルに出る素材集合
const costMaterials = new Set();
for (const m of integration.matchAll(/cost:(\{[^{}]*\})/g)) {
  for (const k of m[1].matchAll(/"([^"]+)"\s*:/g)) costMaterials.add(k[1]);
}
for (const m of integration.matchAll(/addUpgradeCost\(cost,"([^"]+)"/g)) costMaterials.add(m[1]);
const garden = read("efr_garden.js");
for (const m of garden.matchAll(/cost:(\{[^{}]*\})/g)) {
  for (const k of m[1].matchAll(/"([^"]+)"\s*:/g)) costMaterials.add(k[1]);
}
const missingUses = [...costMaterials].filter(n => !(usesData[n] && usesData[n].length));
check(`materials with costs have uses (${costMaterials.size} materials)`, missingUses.length === 0, missingUses.slice(0, 8).join(","));
const emptyEntries = Object.entries(usesData).filter(([, v]) => !v.length);
check("no empty use lists", emptyEntries.length === 0);

console.log(`\nverify_finishing: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
