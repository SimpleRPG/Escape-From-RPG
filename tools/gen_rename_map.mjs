#!/usr/bin/env node
/* EFR 装備改名マップ生成スクリプト（v2: 接頭辞廃止）
 * 使い方: node tools/gen_rename_map.mjs
 * 出力: tools/rename_map.json（{old: 原名, prev: 現在のゲーム内名, new: 最終名,
 *        category, band, icon}）
 * 方式: 既存の rename_map.json（原名→v1名）を入力に、v2 規則で最終名を導出する。
 *   きりあ決定（2026-11-29）「接頭辞は外して、銘と型番だけ残す」:
 *   近接・防具 = 形状名（原名）のみ＋高帯域の『銘』（v1で付いた銘をそのまま維持）
 *   銃器       = 造語メーカー＋型番（v1のまま、・銘／『銘』も維持）
 *   バックパック = 改名なし（iconOnly）
 * 検証: v1名が「接頭辞＋原名＋『銘』」の形であることを語彙バンクで照合し、
 *       最終名の一意性も確認する。不一致があれば例外で止まる。
 * 冪等: 適用後に再実行しても prev=new=最終名 となり、結果は変わらない。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAP_PATH = join(ROOT, "tools", "rename_map.json");

// ---- 接頭辞の語彙バンク（v1で使用。v2では生成に使わず、剥がし照合専用） ----
const MELEE_PREFIX = [
  "樫の", "青竹の", "手打ちの", "山仕事の", "鍛冶の", "皮巻きの", "野戦の", "素仕上げの",
  "鍛鉄の", "真鍮の", "黒染めの", "荒打ちの", "実戦の", "軍払い下げの", "重厚の", "銀装の",
  "名工の", "業物の", "秘伝の", "古刀の", "龍紋の", "月影の", "疾風の", "岩鉄の",
];
const ARMOR_PREFIX = [
  "作業場の", "手縫いの", "支給品の", "布補強の", "革張りの", "中古の",
  "工房製の", "防護仕立ての", "鉄板入りの", "現場用の", "軍支給の", "重ね縫いの",
  "特注の", "複合素材の", "多層構造の", "職人仕立ての", "改良型の", "高密度の",
];
const PREFIX_BANK = [...new Set([...MELEE_PREFIX, ...ARMOR_PREFIX])];

const prev = JSON.parse(readFileSync(MAP_PATH, "utf8"));
const out = [];
const usedNew = new Set();

for (const e of prev) {
  const cur = e.new; // 現在のゲーム内名（前回適用済みの名前）
  let final;
  if (e.iconOnly || e.category === "backpack" || e.category === "firearm") {
    // バックパック・銃器は v1 の名前をそのまま維持
    final = cur;
  } else if (e.category === "melee" || e.category.startsWith("armor:")) {
    // 『銘』サフィックスを維持し、接頭辞だけを剥がす: 最終名 = 原名 + 『銘』
    const mei = (cur.match(/『[^』]+』$/) || [""])[0];
    const tail = e.old + mei;
    if (!cur.endsWith(tail)) throw new Error(`v1名の形が想定外: ${e.old} -> ${cur}`);
    const stripped = cur.slice(0, cur.length - tail.length);
    if (stripped !== "" && !PREFIX_BANK.includes(stripped)) {
      throw new Error(`接頭辞バンクに無い接頭辞: "${stripped}" (${e.old} -> ${cur})`);
    }
    final = tail;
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
console.log("names changed by v2 rules:", changed.length);
writeFileSync(MAP_PATH, JSON.stringify(out, null, 1) + "\n");
console.log("wrote tools/rename_map.json:", out.length, "entries");
