#!/usr/bin/env node
// spec_table_scan.mjs — 表になっていない仕様の検出と、安全な範囲の表化。
//
// 背景（2026-12-12）:
//   spec_coverage は仕様表を列挙して検証項目を自動生成するが、表に
//   なっていない仕様（コード内に散らばった分岐・リテラルの繰り返し）は
//   列挙できず欠け検出の対象外だった。きりあ提案:
//   「なら仕様を表にするのもつけたら？」欠けを埋めるのはスクリプト側。
//
// このスクリプトの仕事:
//   1. 検出: 散在パターンを数えて分類する（候補 / 挙動分岐 / 名前推論）。
//   2. 抽出 (--extract): efr_spec_tables.js に登録済みの表と集合が
//      完全一致する純粋な所属判定だけを、表参照へ機械的に書き換える。
//      副作用のある分岐・部分一致・関数呼び出し対象は変換しない。
//   3. ラチェット: 純粋所属判定の散在件数を baseline と比べ、
//      増えたら FAIL（新しい散在仕様の追加）、減ったら baseline 更新を
//      促して FAIL（--write-baseline）。散在は減る方向にしか動かない。
//
// 使い方:
//   node tools/spec_table_scan.mjs              報告
//   node tools/spec_table_scan.mjs --json       JSON報告
//   node tools/spec_table_scan.mjs --extract    安全な範囲を表へ抽出
//   node tools/spec_table_scan.mjs --write-baseline
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const BASELINE_PATH = join(ROOT, "tools", "spec_table_baseline.json");
const TABLE_FILE = "efr_spec_tables.js";

// 走査対象: ゲーム本体の JS（テストと表ファイル自体は除く）。
export function gameFiles(root = ROOT) {
  return readdirSync(root)
    .filter(f => f.endsWith(".js") && !f.endsWith(".test.js") && f !== TABLE_FILE)
    .sort();
}

const read = (root, f) => readFileSync(join(root, f), "utf8");

// --- 検出パターン -----------------------------------------------------
// A: ["a","b",...].includes(  インライン配列の所属判定
const INLINE_INCLUDES = /\[("[^"]*"(?:\s*,\s*"[^"]*")+)\]\s*\.\s*includes\(/g;
// B: subj==="a" || subj==="b" || ...  同一対象の等値連鎖（3つ以上）
const EQ_CHAIN = /([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)\s*===\s*"[^"]+"(?:\s*\|\|\s*\1\s*===\s*"[^"]+"){2,}/g;
// C: 同じ文字列集合のインライン配列の繰り返し
const INLINE_ARRAY = /\[("[^"]{1,30}"(?:\s*,\s*"[^"]{1,30}"){1,15})\]/g;
// D: 名前推論（.name=== / 日本語名との等値）
const NAME_EQ = /\.name\s*(?:===|!==)\s*"|\bname\s*(?:===|!==)\s*"[^"]*[ぁ-んァ-ヶ一-龠]/g;
// E: switch ディスパッチ
const SWITCH = /\bswitch\s*\(/g;
const SWITCH_CASE = /^\s*case\s+"/gm;
// F: kind/type 挙動分岐（副作用を持ちうるので表化対象外・情報のみ）
const KIND_TYPE_EQ = /\b(?:kind|type)\s*(?:===|!==)\s*"/g;

export function scanSources(sources) {
  // sources: Map<file, text>
  const counts = {
    inlineArrayMembership: 0,
    equalityChain: 0,
    nameEquality: 0,
    switchDispatch: 0,
    switchCase: 0,
    kindTypeDispatch: 0,
  };
  const arraySets = new Map(); // setKey -> {items, n, files:Set}
  const chains = [];           // {file, subject, values}
  const memberships = [];      // {file, values}
  for (const [file, src] of sources) {
    for (const m of src.matchAll(INLINE_INCLUDES)) {
      counts.inlineArrayMembership++;
      memberships.push({ file, values: [...m[1].matchAll(/"([^"]*)"/g)].map(x => x[1]) });
    }
    for (const m of src.matchAll(EQ_CHAIN)) {
      counts.equalityChain++;
      chains.push({
        file, subject: m[1],
        values: [...m[0].matchAll(/===\s*"([^"]*)"/g)].map(x => x[1]),
      });
    }
    for (const m of src.matchAll(INLINE_ARRAY)) {
      const items = [...m[1].matchAll(/"([^"]*)"/g)].map(x => x[1]);
      const key = [...items].sort().join("|");
      const e = arraySets.get(key) || { items, n: 0, files: new Set() };
      e.n++; e.files.add(file); arraySets.set(key, e);
    }
    counts.nameEquality += (src.match(NAME_EQ) || []).length;
    counts.switchDispatch += (src.match(SWITCH) || []).length;
    counts.switchCase += (src.match(SWITCH_CASE) || []).length;
    counts.kindTypeDispatch += (src.match(KIND_TYPE_EQ) || []).length;
  }
  const repeatedArrays = [...arraySets.values()]
    .filter(e => e.n >= 3)
    .sort((a, b) => b.n - a.n)
    .map(e => ({ items: e.items, n: e.n, files: [...e.files] }));
  // 表化候補: 同じ集合の所属判定・等値連鎖が繰り返されるもの。
  // 挙動分岐（kind/type ディスパッチ、switch）と名前推論は候補にしない。
  const clusterMap = new Map();
  const addCluster = (values, file, form) => {
    const key = [...values].sort().join("|");
    const e = clusterMap.get(key) || { values, n: 0, files: new Set(), forms: new Set() };
    e.n++; e.files.add(file); e.forms.add(form); clusterMap.set(key, e);
  };
  for (const m of memberships) addCluster(m.values, m.file, "includes");
  for (const c of chains) addCluster(c.values, c.file, "chain");
  const candidates = [...clusterMap.values()]
    .filter(e => e.n >= 2)
    .sort((a, b) => b.n - a.n)
    .map(e => ({ values: e.values, n: e.n, files: [...e.files], forms: [...e.forms] }));
  return { counts, repeatedArrays, candidates, chains, memberships };
}

export function scanRoot(root = ROOT) {
  const sources = new Map(gameFiles(root).map(f => [f, read(root, f)]));
  return scanSources(sources);
}

// ラチェット対象: 純粋所属判定の散在だけ。挙動分岐は通常の機能追加で
// 増えてよいので対象外（報告のみ）。
export function ratchetCounts(counts) {
  return {
    inlineArrayMembership: counts.inlineArrayMembership,
    equalityChain: counts.equalityChain,
  };
}

// --- 抽出 -------------------------------------------------------------
// efr_spec_tables.js の表を読み、集合が完全一致する所属判定だけを
// 表参照へ書き換える。安全基準は efr_spec_tables.js 冒頭参照。
export function loadTables(root = ROOT) {
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(read(root, TABLE_FILE), sandbox);
  return sandbox.window.EFRSpecTables;
}

const SIMPLE_SUBJECT = /^[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*$/;

export function extractSource(src, tables) {
  const arrays = Object.entries(tables)
    .filter(([, v]) => Array.isArray(v))
    .map(([name, values]) => ({ name, values: [...values] }));
  let out = src;
  const sites = [];
  // A: ["a","b"].includes(EXPR) -> window.EFRSpecTables.NAME.includes(EXPR)
  // EXPR は単純なメンバアクセスのみ（括弧・呼び出しを含まない）。
  out = out.replace(
    /\[("[^"]*"(?:\s*,\s*"[^"]*")+)\]\s*\.\s*includes\(\s*([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)\s*\)/g,
    (whole, list, expr) => {
      const values = [...list.matchAll(/"([^"]*)"/g)].map(x => x[1]);
      const table = arrays.find(t =>
        t.values.length === values.length &&
        t.values.every((v, i) => v === values[i]));
      if (!table || !SIMPLE_SUBJECT.test(expr)) return whole;
      sites.push({ form: "includes", table: table.name, expr });
      return `window.EFRSpecTables.${table.name}.includes(${expr})`;
    });
  // B: subj==="a" || subj==="b" || ... -> window.EFRSpecTables.NAME_SET.has(subj)
  // 集合完全一致（順序は問わない）かつ _SET が表ファイルに存在する場合のみ。
  out = out.replace(EQ_CHAIN, whole => {
    const subject = whole.match(/^([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)/)[1];
    const values = [...whole.matchAll(/===\s*"([^"]*)"/g)].map(x => x[1]);
    const table = arrays.find(t =>
      t.values.length === values.length &&
      [...t.values].sort().join("|") === [...values].sort().join("|") &&
      // vm 越しに読んだ Set は instanceof が効かないため has で判定する。
      typeof tables[`${t.name.replace(/S$/, "")}_SET`]?.has === "function");
    if (!table || !SIMPLE_SUBJECT.test(subject)) return whole;
    const setName = `${table.name.replace(/S$/, "")}_SET`;
    sites.push({ form: "chain", table: table.name, expr: subject });
    return `window.EFRSpecTables.${setName}.has(${subject})`;
  });
  return { text: out, sites };
}

export function extractRoot(root = ROOT) {
  const tables = loadTables(root);
  const changed = [];
  for (const file of gameFiles(root)) {
    const src = read(root, file);
    const { text, sites } = extractSource(src, tables);
    if (sites.length) {
      writeFileSync(join(root, file), text);
      changed.push({ file, sites });
    }
  }
  return changed;
}

// --- CLI --------------------------------------------------------------
function report(scan) {
  const c = scan.counts;
  console.log("表になっていない仕様の散在（検出のみ・挙動分岐は表化対象外）:");
  console.log(`  インライン配列の所属判定: ${c.inlineArrayMembership}  [ラチェット対象]`);
  console.log(`  等値連鎖 (|| 3つ以上)  : ${c.equalityChain}  [ラチェット対象]`);
  console.log(`  名前推論 (.name===等)  : ${c.nameEquality}  [候補提示のみ]`);
  console.log(`  switch ディスパッチ    : ${c.switchDispatch} (case ${c.switchCase})  [挙動分岐]`);
  console.log(`  kind/type 比較         : ${c.kindTypeDispatch}  [挙動分岐]`);
  console.log("\n表化候補（同じ集合の所属判定が2回以上）:");
  for (const cand of scan.candidates)
    console.log(`  x${cand.n} ${JSON.stringify(cand.values)} ${cand.forms.join("+")} ${cand.files.join(",")}`);
  console.log("\n繰り返されるインライン配列（同じ集合3回以上）:");
  for (const e of scan.repeatedArrays.slice(0, 15))
    console.log(`  x${e.n} ${JSON.stringify(e.items)} ${e.files.join(",")}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes("--extract")) {
    const changed = extractRoot();
    if (!changed.length) console.log("extract: 変換対象なし（冪等）");
    for (const { file, sites } of changed)
      for (const s of sites)
        console.log(`extract: ${file} ${s.form} -> ${s.table} (${s.expr})`);
  } else if (args.includes("--write-baseline")) {
    const baseline = ratchetCounts(scanRoot().counts);
    writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2) + "\n");
    console.log(`baseline written: ${JSON.stringify(baseline)}`);
  } else if (args.includes("--json")) {
    const scan = scanRoot();
    console.log(JSON.stringify({
      counts: scan.counts,
      ratchet: ratchetCounts(scan.counts),
      candidates: scan.candidates,
      repeatedArrays: scan.repeatedArrays,
      baseline: existsSync(BASELINE_PATH)
        ? JSON.parse(readFileSync(BASELINE_PATH, "utf8")) : null,
    }, null, 2));
  } else {
    report(scanRoot());
  }
}
