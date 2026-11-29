#!/usr/bin/env node
/* EFR 装備改名マップ生成スクリプト（v3: 銘の全面撤去）
 * 使い方: node tools/gen_rename_map.mjs
 * 出力: tools/rename_map.json（{old: 原名, prev: 現在のゲーム内名, new: 最終名,
 *        category, band, icon}）
 * 方式: 既存の rename_map.json を入力に、v3 規則で最終名を導出する。
 *   きりあ決定（2026-11-30）「銘は全部外す」
 *   （将来、銘が接頭語的に付く形へ崩れる懸念から『銘』そのものを撤去）:
 *   近接・防具 = 種類名（原名）のみ（例: 野太刀『黒曜』 -> 野太刀）
 *   銃器       = 造語メーカー＋型番のみ（例: ブレイズ SMG-34・疾風 -> ブレイズ SMG-34、
 *                ノクス SR-55『蒼玉』 -> ノクス SR-55）
 *   バックパック = 改名なし（iconOnly）
 * 検証: 現在名から剥がした銘が銘バンクに在ること、剥がした残りが想定形
 *       （近接・防具は原名、銃器は「メーカー 型番」）であること、
 *       最終名の一意性を確認する。不一致があれば例外で止まる
 *       （特に重複が出た場合は別途判断が要るため、ここで停止する）。
 * 冪等: 適用後に再実行しても prev=new=最終名 となり、結果は変わらない。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAP_PATH = join(ROOT, "tools", "rename_map.json");

// ---- 銘の語彙バンク（v1で使用。v3では生成に使わず、剥がし照合専用） ----
const MEI_FIREARM = ["疾風", "雷霆", "残月", "暁月", "黒曜", "白夜", "紅蓮", "蒼玉", "朧月", "金剛", "雪華", "烈火"];
const MEI_MELEE = ["残月", "雷霆", "紅蓮", "蒼玉", "白夜", "暁月", "黒曜", "金剛", "朧月", "雪華", "烈火", "疾風"];
const MEI_ARMOR = ["不抜", "堅牢", "金剛", "守護", "鉄壁", "静寂", "不屈", "岩牢"];

// 現在名の末尾『X』を、X がバンクに在る場合だけ剥がす。在るはずの形で無い場合は例外。
function stripBracketMei(cur, bank, label) {
  const m = cur.match(/『([^』]+)』$/);
  if (!m) return cur;
  if (!bank.includes(m[1])) throw new Error(`銘バンクに無い『銘』: "${m[1]}" (${label}: ${cur})`);
  return cur.slice(0, cur.length - m[0].length);
}
// 現在名の末尾「・X」を、X がバンクに在る場合だけ剥がす。
function stripDotMei(cur, bank, label) {
  const m = cur.match(/・([^・]+)$/);
  if (!m) return cur;
  if (!bank.includes(m[1])) throw new Error(`銘バンクに無い・銘: "${m[1]}" (${label}: ${cur})`);
  return cur.slice(0, cur.length - m[0].length);
}

const prev = JSON.parse(readFileSync(MAP_PATH, "utf8"));
const out = [];
const usedNew = new Set();

for (const e of prev) {
  const cur = e.new; // 現在のゲーム内名（前回適用済みの名前）
  let final;
  if (e.iconOnly || e.category === "backpack") {
    // バックパックは改名なし
    final = cur;
  } else if (e.category === "melee") {
    final = stripBracketMei(cur, MEI_MELEE, e.old);
    if (final !== e.old) throw new Error(`近接の最終名が原名と不一致: ${e.old} -> ${cur} -> ${final}`);
  } else if (e.category.startsWith("armor:")) {
    final = stripBracketMei(cur, MEI_ARMOR, e.old);
    if (final !== e.old) throw new Error(`防具の最終名が原名と不一致: ${e.old} -> ${cur} -> ${final}`);
  } else if (e.category === "firearm") {
    final = stripDotMei(stripBracketMei(cur, MEI_FIREARM, e.old), MEI_FIREARM, e.old);
    if (!/^[ァ-ヶー]+ [A-Z]+-\d+$/.test(final)) {
      throw new Error(`銃器の最終名が「メーカー 型番」の形でない: ${e.old} -> ${cur} -> ${final}`);
    }
  } else {
    throw new Error("unknown category: " + e.category);
  }
  if (usedNew.has(final)) throw new Error("最終名が重複: " + final);
  usedNew.add(final);
  const entry = { old: e.old, prev: cur, new: final, category: e.category, band: e.band, icon: e.icon };
  if (e.iconOnly) entry.iconOnly = true;
  out.push(entry);
}

const counts = {};
for (const e of out) counts[e.category] = (counts[e.category] || 0) + 1;
console.log("counts:", JSON.stringify(counts));
const changed = out.filter(e => e.prev !== e.new);
console.log("names changed by v3 rules:", changed.length);
writeFileSync(MAP_PATH, JSON.stringify(out, null, 1) + "\n");
console.log("wrote tools/rename_map.json:", out.length, "entries");
