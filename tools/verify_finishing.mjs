#!/usr/bin/env node
/* EFR 仕上げ3点の機械検証
 * 使い方: node tools/verify_finishing.mjs
 * 検証内容:
 *  1. 全 *.js の node --check
 *  2. 全装備名（カタログ＋C.weapons）が itemIconKey の exact 登録を持ち、
 *     解決先キーが shapes 辞書に実在し、汎用フォールバックでないこと
 *  3. 改名で消えたはずの名前（原名 old／中間名 prev）が残っていないこと／
 *     レシピ生成物・ルート表の名前がカタログ等へ全件解決すること
 *  4. 消費先のある素材すべてに使い道リストが引けること（コスト側を再解析して照合）
 *  5. 近接・防具の最終名に接頭辞（語彙バンク）が残っていないこと（銃器は対象外）
 *  6. 全装備名に『銘』・「・銘」が残っていないこと（v3: 銘の全面撤去）。
 *     銘の語彙は tools/gen_rename_map.mjs の MEI_* バンクから読み取る。
 *  7. レイアウト構造（tools/layout_smoke.mjs）: セクションが押しつぶされて
 *     隠れる型・ゼロ高さ・見出し付き非表示・プリセット折りたたみ＋
 *     幅×フォント拡大×文字幅の決定的シミュレーション（描画なし）。
 *     2026-12-11、出撃準備で現在の装備がプリセットに潰されて隠れたバグを
 *     1〜6が一切検出できなかったため追加（CSS/DOMを見ていなかった）。
 *  8. 全レシピ素材が定義済みか。
 *  9. 仕様カバレッジ（tools/spec_coverage_smoke.mjs）: 仕様表の列挙
 *     （武器・クラス・family・モーション・パターン）から検証項目を
 *     スクリプトが自動生成し、判定・モーション・必殺技・意味チェックの
 *     対応が欠けていたらFAIL。2026-12-12、武器モーションが3種類に
 *     潰れていたのにチェック項目自体が無くて見逃したため追加。
 *     チェックを人が足すのではなく、仕様が増えればチェックも増える。
 * 10. UI仕様カバレッジ（tools/ui_spec_coverage_smoke.mjs）: 面カタログ
 *     （定義・配線・幅・高さ・意味・逆向き・表示文）で全軸の形を見て、
 *     全CSS grid/scroll面・item kind・ソースファイルを列挙する。
 *     2026-12-13、幅だけ見て高さの面が無く下段が見切れたため追加。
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
// 消えたはずの名前: 原名 old（最終名と異なる場合）と中間名 prev（最終名と異なる場合）
const remaining = [];
for (const e of map) {
  if (e.iconOnly) continue;
  for (const gone of [e.old, e.prev]) {
    if (gone && gone !== e.new && (allSrc.includes('"' + gone + '"') || allSrc.includes("'" + gone + "'"))) {
      remaining.push(gone);
    }
  }
}
check("no superseded names remain", remaining.length === 0, remaining.slice(0, 5).join(","));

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

// 5. 接頭辞の残存チェック（近接・防具のみ。銃器のメーカー造語は接頭辞ではないので対象外）
const PREFIX_BANK = [
  "樫の", "青竹の", "手打ちの", "山仕事の", "鍛冶の", "皮巻きの", "野戦の", "素仕上げの",
  "鍛鉄の", "真鍮の", "黒染めの", "荒打ちの", "実戦の", "軍払い下げの", "重厚の", "銀装の",
  "名工の", "業物の", "秘伝の", "古刀の", "龍紋の", "月影の", "疾風の", "岩鉄の",
  "作業場の", "手縫いの", "支給品の", "布補強の", "革張りの", "中古の",
  "工房製の", "防護仕立ての", "鉄板入りの", "現場用の", "軍支給の", "重ね縫いの",
  "特注の", "複合素材の", "多層構造の", "職人仕立ての", "改良型の", "高密度の",
];
const prefixLeft = map
  .filter(e => e.category === "melee" || e.category.startsWith("armor:"))
  .filter(e => PREFIX_BANK.some(p => e.new.startsWith(p)));
check("no prefix remains in melee/armor names", prefixLeft.length === 0, prefixLeft.map(e => e.new).slice(0, 5).join(","));

// 6. 銘の残存チェック（全装備名。銘バンクは gen_rename_map.mjs の MEI_* から取得）
const genSrc = read("tools/gen_rename_map.mjs");
const MEI_BANK = new Set();
for (const m of genSrc.matchAll(/const MEI_\w+ = \[([^\]]*)\]/g)) {
  for (const w of m[1].matchAll(/"([^"]+)"/g)) MEI_BANK.add(w[1]);
}
const meiLeft = allEquipment.filter(n =>
  [...MEI_BANK].some(mei => n.includes("『" + mei + "』") || n.includes("・" + mei)));
check(`no mei remains in equipment names (bank: ${MEI_BANK.size} words)`, MEI_BANK.size > 0 && meiLeft.length === 0, meiLeft.slice(0, 5).join(","));

// 7. レイアウト構造検証
try {
  const out = execFileSync("node", [join(ROOT, "tools/layout_smoke.mjs")], { encoding: "utf8" });
  const m = out.match(/layout_smoke: (\d+) passed, (\d+) failed/);
  check(`layout structure (${m ? m[1] : "?"} checks)`, !!m && m[2] === "0");
} catch (e) {
  check("layout structure", false, String(e.stdout || e.message).split("\n").filter(l => l.startsWith("FAIL")).join(" | "));
}

// 8. 全レシピ素材が定義済みか（実行時の Undefined recipe material を事前に捕捉）
// 既知集合は実行時 KNOWN_RECIPE_INGREDIENTS と同じ構成:
// catalog.materials + intermediateMaterials + 収穫物名 + EXTERNAL（飲料水）。
// 2026-12-11、釣り魚種9種が materials 未登録で拠点描画が落ちたため追加。
{
  const block = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a)));
  const quoted = (s) => [...s.matchAll(/"([^"]+)"/g)].map(m => m[1]);
  const known = new Set([
    ...quoted(block(expansion, "materials: [", "materialRarities:")),
    ...quoted(block(expansion, "intermediateMaterials: Object.freeze([", "materialLootPool")),
    ...[...garden.matchAll(/(?:harvestName|fruitName):"([^"]+)"/g)].map(m => m[1]),
    ...[...garden.matchAll(/make(?:Cash)?Crop\("([^"]+)"/g)].map(m => m[1]),
    ...quoted(block(integration, "EXTERNAL_RECIPE_INGREDIENTS=Object.freeze([", "]);")),
  ]);
  const undef = new Map();
  let recipeCount = 0;
  for (const m of integration.matchAll(/\{name:"([^"]+)",facility:"[a-z]+",level:\d+,(?:researchable:(?:true|false),)?cost:(\{[^{}]*\})/g)) {
    recipeCount++;
    for (const k of m[2].matchAll(/"([^"]+)"\s*:/g)) {
      if (!known.has(k[1])) undef.set(k[1], m[1]);
    }
  }
  check(`all recipe materials defined (${recipeCount} recipes, ${known.size} known)`,
    recipeCount > 0 && undef.size === 0,
    [...undef.entries()].map(([k, v]) => `${v} -> ${k}`).slice(0, 8).join(", "));
}

// 9. 仕様カバレッジ（チェック項目の自動生成）
try {
  const out = execFileSync("node", [join(ROOT, "tools/spec_coverage_smoke.mjs")], { encoding: "utf8" });
  const m = out.match(/\((\d+) checks generated from spec\)/);
  check(`spec coverage (${m ? m[1] : "?"} generated checks)`, !!m);
} catch (e) {
  check("spec coverage", false, String(e.stdout || e.message).split("\n").filter(l => l.startsWith("FAIL")).join(" | "));
}

// 10. UI仕様カバレッジ（面カタログ＋全grid/scroll/kind/ファイル列挙）
try {
  const out = execFileSync("node", [join(ROOT, "tools/ui_spec_coverage_smoke.mjs")], { encoding: "utf8" });
  const m = out.match(/\((\d+) checks generated from spec\)/);
  check(`ui spec coverage (${m ? m[1] : "?"} generated checks)`, !!m);
} catch (e) {
  check("ui spec coverage", false, String(e.stdout || e.message).split("\n").filter(l => l.startsWith("FAIL")).join(" | "));
}

console.log(`\nverify_finishing: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
