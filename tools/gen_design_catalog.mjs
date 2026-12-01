#!/usr/bin/env node
/* EFR 設計書カタログ自動生成スクリプト
 * 使い方: node tools/gen_design_catalog.mjs [--check]
 * 目的: EFR_GAME_DESIGN.md の定義カタログ節を、コード側の定義から再生成し、
 *       設計書とコードの乖離（定義↔参照の名前の食い違い、重複キー、
 *       手書き表とコード値の不一致）を機械的に炙り出す。
 * 生成対象（EFR_GAME_DESIGN.md 内の AUTO マーカー区間）:
 *   - options-catalog      : 装備オプション80種（efr_options.js の DEFS）
 *   - garden-upgrade-costs : 畑の拡張コスト表（efr_garden.js の GARDEN_UPGRADE_COSTS）
 *   - facility-costs       : 施設の建設・強化コスト（efr_base_integration.js の
 *                            FACILITIES / FACILITY_BUILD_COSTS）
 * マーカーが無い場合はアンカー見出しの位置へ初回挿入する。
 * あわせて定義↔参照の相互チェックを行い、結果を stdout と
 * tools/design_catalog_summary.json に出す。
 * --check: 書き込まず、差分と異常の一覧だけを出す（異常があれば exit 1）。
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const CHECK_ONLY = process.argv.includes("--check");
const anomalies = [];
const note = (kind, detail) => anomalies.push({ kind, detail });

/* ---------- 小物: 文字列とコメントを尊重する括弧スキャナ ---------- */
function matchBracket(src, start) {
  // src[start] が開き括弧であること。前提として対応する閉じ位置を返す。
  const open = src[start];
  const close = { "{": "}", "[": "]", "(": ")" }[open];
  let depth = 0, i = start, mode = null; // null | "'" | '"' | '`' | 'line' | 'block'
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (mode === "line") { if (c === "\n") mode = null; }
    else if (mode === "block") { if (c === "*" && n === "/") { mode = null; i++; } }
    else if (mode === "'" || mode === '"' || mode === "`") {
      if (c === "\\") i++;
      else if (c === mode) mode = null;
    } else {
      if (c === "/" && n === "/") mode = "line";
      else if (c === "/" && n === "*") mode = "block";
      else if (c === "'" || c === '"' || c === "`") mode = c;
      else if (c === open) depth++;
      else if (c === close) { depth--; if (depth === 0) return i; }
    }
    i++;
  }
  throw new Error("括弧が閉じていません");
}
function literalAfter(src, anchor) {
  const at = src.indexOf(anchor);
  if (at < 0) throw new Error(`アンカーが見つかりません: ${anchor}`);
  let i = at + anchor.length;
  while (/\s/.test(src[i])) i++;
  const end = matchBracket(src, i);
  return src.slice(i, end + 1);
}
const evalLiteral = (text) => new Function(`"use strict"; return (${text});`)();
const fmtCost = (obj) =>
  Object.entries(obj ?? {}).map(([k, v]) => `${k}${v}`).join("、") || "（なし）";

/* ---------- 1. 装備オプション（efr_options.js の DEFS） ---------- */
const optionsSrc = read("efr_options.js");
const DEFS = evalLiteral(literalAfter(optionsSrc, "const DEFS ="));
const defsEnd = optionsSrc.indexOf("const DEFS =") + literalAfter(optionsSrc, "const DEFS =").length;
const optionsTail = optionsSrc.slice(defsEnd); // 集計側（DEFS の後ろ全部）

/* ---------- 2. 畑の拡張コスト（キーの重複を潰さないようテキストで読む） ---------- */
const gardenSrc = read("efr_garden.js");
const gardenBlock = literalAfter(gardenSrc, "GARDEN_UPGRADE_COSTS=Object.freeze(");
const gardenEntries = []; // [{key, cost}] 出現順（重複キーも保持）
{
  const re = /(\d+)\s*:\s*Object\.freeze\(/g;
  let m;
  while ((m = re.exec(gardenBlock)) !== null) {
    const openAt = gardenBlock.indexOf("{", m.index);
    const end = matchBracket(gardenBlock, openAt);
    gardenEntries.push({ key: Number(m[1]), cost: evalLiteral(gardenBlock.slice(openAt, end + 1)) });
  }
}
{
  const seen = new Map();
  for (const e of gardenEntries) seen.set(e.key, (seen.get(e.key) ?? 0) + 1);
  for (const [k, c] of seen) if (c > 1)
    note("garden.duplicate-key", `GARDEN_UPGRADE_COSTS のキー ${k} が ${c} 回定義されている（JS では最後の1件だけが残り、他の到達レベルのコストが消える）`);
}

/* ---------- 3. 施設（efr_base_integration.js） ---------- */
const integSrc = read("efr_base_integration.js");
const FACILITIES = evalLiteral(literalAfter(integSrc, "const FACILITIES="));
const FACILITY_BUILD_COSTS = evalLiteral(literalAfter(integSrc, "const FACILITY_BUILD_COSTS=Object.freeze("));

/* ---------- 4. 定義↔参照の相互チェック ---------- */
const jsFiles = readdirSync(ROOT).filter((f) => f.endsWith(".js") && f !== "efr_options.js");
const otherSrc = jsFiles.map((f) => read(f)).join("\n");
const countRefs = (hay, name) => (hay.match(new RegExp(`\\b${name}\\b`, "g")) ?? []).length;

// fx キー → 集計側が読んでいるか / 集計先フィールドが消費されているか。
// 消費の形は3通り: (a) 他ファイルが mods フィールドを読む
// (b) efr_options.js 自身が applyStatMods 等で mods フィールドを読み戻す
// (c) 集計先フィールド名そのものが他ファイルに現れる
const fxKeys = new Set();
for (const d of DEFS) for (const k of Object.keys(d.fx ?? {})) fxKeys.add(k);
// 集計文から fx.<key> → m.<field> の対応を抽出する
const fxToMod = new Map();
for (const stmt of optionsTail.split(";")) {
  const fxm = stmt.match(/fx\.([A-Za-z_][A-Za-z0-9_]*)/);
  const mm = stmt.match(/\bm\.([A-Za-z_][A-Za-z0-9_]*)\s*(?:[+\-*/]?=)/);
  if (fxm && mm) {
    if (!fxToMod.has(fxm[1])) fxToMod.set(fxm[1], new Set());
    fxToMod.get(fxm[1]).add(mm[1]);
  }
}
// mods フィールドの内部読み戻し回数。そのフィールドへ代入している文の
// 中での読み（Math.max(m.x, ...) 型の累積イディオム）は消費に数えない。
function internalReads(field) {
  let n = 0;
  for (const stmt of optionsTail.split(";")) {
    if (new RegExp(`\\bm\\.${field}\\s*(?:[+\\-*/]?=)`).test(stmt)) continue;
    n += (stmt.match(new RegExp(`\\bm\\.${field}\\b`, "g")) ?? []).length;
  }
  return n;
}
const modFields = new Set();
for (const m of optionsTail.matchAll(/\bm\.([A-Za-z_][A-Za-z0-9_]*)\s*(?:[+\-*/]?=)/g)) modFields.add(m[1]);
const modReport = [];
for (const f of [...modFields].sort()) {
  modReport.push({ field: f, externalRefs: countRefs(otherSrc, f), internalReads: internalReads(f) });
}
const fxReport = [];
for (const key of [...fxKeys].sort()) {
  // 集計は fx.<key> の直接参照のほか、倍率キーの一覧（"damageMult", ... を
  // fx[key] で回す形）でも行われる。後者は同名フィールドへの集計とする。
  const agg = countRefs(optionsTail, `fx.${key}`) > 0 || fxToMod.has(key) || optionsTail.includes(`"${key}"`);
  if (!fxToMod.has(key) && optionsTail.includes(`"${key}"`)) fxToMod.set(key, new Set([key]));
  const targets = fxToMod.has(key) ? [...fxToMod.get(key)] : [key];
  const ext = Math.max(countRefs(otherSrc, key), ...targets.map((t) => countRefs(otherSrc, t)));
  const internal = Math.max(...targets.map((t) => internalReads(t)));
  fxReport.push({ key, aggregated: agg, modTargets: targets, externalRefs: ext, internalReads: internal });
  if (!agg) note("option.fx-not-aggregated", `fx.${key} は DEFS にあるが集計側（modsFor 等）が読んでいない`);
  else if (ext === 0 && internal === 0)
    note("option.fx-no-consumer", `fx.${key}（集計先: ${targets.join("/")}）は集計されるが、消費側の参照が内外どちらにも無い（効果が消費されていない疑い）`);
}
for (const r of modReport)
  if (r.externalRefs === 0 && r.internalReads === 0)
    note("option.mod-no-consumer", `集計フィールド ${r.field} は消費側の参照が内外どちらにも無い`);

/* ---------- 5. 設計書の手書き表（畑コスト）との照合 ---------- */
const design = read("EFR_GAME_DESIGN.md");
{
  const sec = design.slice(design.indexOf("### 強化コスト"), design.indexOf("### 強化UI・実行経路"));
  const rows = [...sec.matchAll(/\|\s*Lv(\d+)\s*\|\s*([^|]+)\|/g)];
  rows.forEach((r, i) => {
    const lv = Number(r[1]);
    const docNums = [...r[2].matchAll(/([^\s、]+?)(\d+)/g)].map((x) => [x[1], Number(x[2])]);
    const code = gardenEntries[i]; // 出現順が Lv2..Lv10 に対応する前提
    if (!code) { note("garden.doc-row-extra", `設計書に Lv${lv} の行があるがコードに対応エントリが無い`); return; }
    const codePairs = Object.entries(code.cost);
    const same = docNums.length === codePairs.length && docNums.every(([k, v], j) => codePairs[j][0] === k && codePairs[j][1] === v);
    if (!same) note("garden.doc-code-mismatch", `畑コスト Lv${lv}: 設計書「${r[2].trim()}」≠ コード出現順${i + 1}件目「${fmtCost(code.cost)}」（キー=${code.key}）`);
  });
}

/* ---------- 6. 生成ブロック ---------- */
const GEN_NOTE = "この節は tools/gen_design_catalog.mjs がコードから自動生成します。手で編集しないでください。";
function fxText(fx) {
  return Object.entries(fx ?? {}).map(([k, v]) =>
    typeof v === "object" && v !== null ? `${k}=${JSON.stringify(v)}` : `${k}=${v}`).join(" ");
}
function optionsBlock() {
  const poolName = { melee: "近接", gun: "銃器", magic: "魔法", armor: "防具" };
  let out = `${GEN_NOTE}\n\n`;
  out += `全${DEFS.length}種。付与ルール・保存形式は efr_options.js 先頭のコメントが正本。\n`;
  for (const pool of ["melee", "gun", "magic", "armor"]) {
    const defs = DEFS.filter((d) => d.pool === pool);
    if (!defs.length) continue;
    out += `\n#### ${poolName[pool] ?? pool}（${defs.length}種）\n\n| ID | 名前 | 説明 | 効果（fx） |\n|---|---|---|---|\n`;
    for (const d of defs) out += `| ${d.id} | ${d.name} | ${d.desc} | ${fxText(d.fx)} |\n`;
  }
  const dead = fxReport.filter((r) => !r.aggregated || (r.externalRefs === 0 && r.internalReads === 0));
  if (dead.length) {
    out += `\n> ⚠ 接続が確認できない効果キー: ${dead.map((r) => `\`${r.key}\``).join(" ")}（集計・消費のどちらかで参照が無い。tools/design_catalog_summary.json 参照）\n`;
  }
  return out;
}
function gardenBlockMd() {
  let out = `${GEN_NOTE}\n\nコード側 \`GARDEN_UPGRADE_COSTS\`（出現順、キーは購入するレベル）:\n\n| # | キー | 必要素材 |\n|---|---|---|\n`;
  gardenEntries.forEach((e, i) => { out += `| ${i + 1} | ${e.key} | ${fmtCost(e.cost)} |\n`; });
  const dup = anomalies.filter((a) => a.kind === "garden.duplicate-key");
  if (dup.length) out += `\n> ⚠ ${dup.map((d) => d.detail).join(" / ")}\n`;
  return out;
}
function facilityBlock() {
  let out = `${GEN_NOTE}\n\n| 施設 | 最大Lv | 解放（拠点Lv） | 建設コスト | 強化コスト（Lv到達ごと） |\n|---|---|---|---|---|\n`;
  for (const [id, f] of Object.entries(FACILITIES)) {
    const build = FACILITY_BUILD_COSTS[id];
    const ups = (f.cost ?? []).map((c, i) => `Lv${i + 2}: ${fmtCost(c)}`).join(" ／ ");
    out += `| ${f.name}（${id}） | ${f.max} | ${f.unlock} | ${fmtCost(build)} | ${ups || "（なし）"} |\n`;
  }
  return out;
}
const BLOCKS = [
  { id: "options-catalog", make: optionsBlock, anchor: "# 6. 武器・銃器・弓・弾薬", heading: "## 装備オプション一覧（コードから自動生成）\n\n" },
  { id: "garden-upgrade-costs", make: gardenBlockMd, anchor: "### 強化UI・実行経路", heading: "" },
  { id: "facility-costs", make: facilityBlock, anchor: "## 出撃準備・動物ケージ統合管理", heading: "" },
];

/* ---------- 7. 設計書へ反映 ---------- */
let doc = design;
const changed = [];
for (const b of BLOCKS) {
  const open = `<!-- AUTO:${b.id} -->`, close = `<!-- /AUTO:${b.id} -->`;
  const body = `${open}\n${b.make()}${close}`;
  const oi = doc.indexOf(open), ci = doc.indexOf(close);
  if (oi >= 0 && ci > oi) {
    const prev = doc.slice(oi, ci + close.length);
    if (prev !== body) { doc = doc.slice(0, oi) + body + doc.slice(ci + close.length); changed.push(b.id); }
  } else {
    const at = doc.indexOf(b.anchor);
    if (at < 0) { note("doc.anchor-missing", `挿入アンカーが見つかりません: ${b.anchor}`); continue; }
    doc = doc.slice(0, at) + `${b.heading}${body}\n\n` + doc.slice(at);
    changed.push(`${b.id}（新規挿入）`);
  }
}

const summary = {
  generatedAt: new Date().toISOString(),
  options: { total: DEFS.length, fxKeys: fxReport, modFields: modReport },
  garden: { entries: gardenEntries.map((e) => ({ key: e.key, cost: e.cost })) },
  facilities: Object.keys(FACILITIES),
  docChanged: changed,
  anomalies,
};
if (!CHECK_ONLY) {
  if (doc !== design) writeFileSync(join(ROOT, "EFR_GAME_DESIGN.md"), doc);
  writeFileSync(join(ROOT, "tools/design_catalog_summary.json"), JSON.stringify(summary, null, 2) + "\n");
}
console.log(`オプション定義: ${DEFS.length}件 / fxキー: ${fxKeys.size}種 / mods提供: ${modFields.size}種`);
console.log(`畑コスト: ${gardenEntries.length}エントリ（キー: ${gardenEntries.map((e) => e.key).join(",")}）`);
console.log(`施設: ${Object.keys(FACILITIES).length}件`);
console.log(`設計書の変更: ${changed.length ? changed.join(", ") : "なし"}`);
if (anomalies.length) {
  console.log(`\n⚠ 異常 ${anomalies.length} 件:`);
  for (const a of anomalies) console.log(`  [${a.kind}] ${a.detail}`);
} else console.log("\n異常なし");
if (CHECK_ONLY && (changed.length || anomalies.length)) process.exit(1);
