#!/usr/bin/env node
/* EFR 装備改名マップ生成スクリプト（v4: 銃器の実在モデル名化）
 * 使い方: node tools/gen_rename_map.mjs
 * 出力: tools/rename_map.json（{old: 原名, prev: 現在のゲーム内名, new: 最終名,
 *        category, band, icon}）
 * 方式: 既存の rename_map.json を入力に、v4 規則で最終名を導出する。
 *   きりあ決定（2026-11-30）「銃器は実在モデル名にする」:
 *   銃器（追加40件） = 実在モデル名（下記 REAL_MODELS 対応表、原名の役割に合わせる）
 *     例: 旧式ハンドガン -> M1911、リボルバーハンドガン -> コルト・パイソン、
 *         消音SMG -> MP5SD、消音アサルトライフル -> AS Val、
 *         バーストアサルトライフル -> M16、対物スナイパーライフル -> バレットM82
 *     既存の汎用7種（ハンドガン / SMG / ショットガン / アサルトライフル /
 *     マークスマンライフル / スナイパーライフル / ボルトアクション）は
 *     クラス名としてシステムが使うため、そもそもこのマップに含まれない。
 *   近接・防具 = v3 の最終名（種類名のみ）のまま変更なし。
 *   バックパック = 改名なし（iconOnly）。
 * 検証: 対応表が全銃器を覆うこと、最終名の一意性、汎用クラス名との衝突が
 *       無いことを確認する。不一致があれば例外で止まる。
 * 冪等: 適用後に再実行しても prev=new=最終名 となり、結果は変わらない。
 * 注: MEI_* バンクは v1〜v3 の照合用語彙。生成には使わないが、
 *     tools/verify_finishing.mjs が銘の残存チェックでこのバンクを読むため残す。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAP_PATH = join(ROOT, "tools", "rename_map.json");

// ---- 銘の語彙バンク（v1で使用。v3で全面撤去済み。検証側が参照するため残置） ----
const MEI_FIREARM = ["疾風", "雷霆", "残月", "暁月", "黒曜", "白夜", "紅蓮", "蒼玉", "朧月", "金剛", "雪華", "烈火"];
const MEI_MELEE = ["残月", "雷霆", "紅蓮", "蒼玉", "白夜", "暁月", "黒曜", "金剛", "朧月", "雪華", "烈火", "疾風"];
const MEI_ARMOR = ["不抜", "堅牢", "金剛", "守護", "鉄壁", "静寂", "不屈", "岩牢"];

// ---- 銃器の実在モデル対応表（原名 -> 実在モデル名） ----
// 原名の役割（小型/旧式/大型/精密/消音/連射/戦術/対物…）と帯域に合わせて選定。
// 同じ実在モデルが複数候補になる場合は型番違いのバリエーションで分ける。
const REAL_MODELS = {
  // ハンドガン
  "小型ハンドガン": "Glock 26", // サブコンパクト
  "旧式ハンドガン": "M1911", // 古典
  "大型ハンドガン": "デザートイーグル", // 大型フレーム
  "リボルバーハンドガン": "コルト・パイソン", // リボルバー
  "精密ハンドガン": "CZ 75", // 精密射撃で知られる
  "連射ハンドガン": "Glock 18", // フルオートマシンピストル
  // SMG
  "小型SMG": "MAC-10", // コンパクト
  "旧式SMG": "トンプソン", // 古典
  "大型SMG": "UMP45", // 大型・大口径
  "消音SMG": "MP5SD", // 一体型サプレッサー
  "精密SMG": "MP5", // 標準型（SDと型番違いで分離）
  "戦術SMG": "ベクター", // 近代戦術
  // ショットガン
  "短銃身ショットガン": "モスバーグ 500", // ショートバレル運用の定番
  "狩猟ショットガン": "M870", // 狩猟の定番ポンプ
  "大容量ショットガン": "Saiga-12", // ボックスマガジンで大容量
  "連射ショットガン": "AA-12", // フルオート
  "精密ショットガン": "ベネリ M4", // 軍用セミオート
  "戦術ショットガン": "SPAS-12", // 戦術の象徴
  // アサルトライフル
  "小型アサルトライフル": "AKS-74U", // 短縮カービン
  "旧式アサルトライフル": "AK-47", // 古典
  "大型アサルトライフル": "SCAR-H", // 大口径ヘビー
  "精密アサルトライフル": "HK416", // 精密・近代
  "消音アサルトライフル": "AS Val", // 一体型サプレッサー
  "バーストアサルトライフル": "M16", // 3点バーストの象徴
  "戦術アサルトライフル": "M4A1", // 戦術の標準
  // マークスマンライフル
  "小型マークスマンライフル": "SR-25", // 標準DMR
  "狩猟マークスマンライフル": "M14", // 狩猟銃の系譜を持つDMR
  "大型マークスマンライフル": "Mk 14 EBR", // 大型近代DMR
  "精密マークスマンライフル": "PSG-1", // 精密射撃特化
  "戦術マークスマンライフル": "SVD", // 戦術DMRの古典
  // スナイパーライフル
  "小型スナイパーライフル": "M24", // 標準スナイパーシステム
  "消音スナイパーライフル": "VSS", // 一体型サプレッサーの狙撃銃
  "大型スナイパーライフル": "AWP", // 大型・マグナム級の存在感
  "精密スナイパーライフル": "M200", // 長距離精密介入
  "対物スナイパーライフル": "バレットM82", // 対物
  // ボルトアクション
  "小型ボルトアクション": "M700", // 標準ボルトアクション
  "狩猟ボルトアクション": "ウィンチェスター M70", // 狩猟の定番
  "旧式ボルトアクション": "Kar98k", // 古典
  "大型ボルトアクション": "モシン・ナガン", // 長尺フルサイズ
  "精密ボルトアクション": "M40", // 精密狙撃仕様
};

// 変更してはいけない汎用クラス名（システムがクラス名として使用）
const GENERIC_CLASS_NAMES = new Set([
  "ハンドガン", "SMG", "ショットガン", "アサルトライフル",
  "マークスマンライフル", "スナイパーライフル", "ボルトアクション",
]);

const prev = JSON.parse(readFileSync(MAP_PATH, "utf8"));
const out = [];
const usedNew = new Set();
let firearmCount = 0;

for (const e of prev) {
  const cur = e.new; // 現在のゲーム内名（前回適用済みの名前）
  let final;
  if (e.category === "firearm") {
    firearmCount++;
    final = REAL_MODELS[e.old];
    if (!final) throw new Error(`実在モデル対応表に無い銃器: ${e.old} (現在名: ${cur})`);
    if (GENERIC_CLASS_NAMES.has(final)) throw new Error(`汎用クラス名と衝突: ${final}`);
  } else {
    // 近接・防具・バックパックは v4 では変更なし
    final = cur;
  }
  if (usedNew.has(final)) throw new Error("最終名が重複: " + final);
  usedNew.add(final);
  const entry = { old: e.old, prev: cur, new: final, category: e.category, band: e.band, icon: e.icon };
  if (e.iconOnly) entry.iconOnly = true;
  out.push(entry);
}

// 対応表の網羅性チェック（対応表側に余分なキーが無いこと）
const firearmOlds = new Set(prev.filter(e => e.category === "firearm").map(e => e.old));
for (const k of Object.keys(REAL_MODELS)) {
  if (!firearmOlds.has(k)) throw new Error("対応表に余分なキー: " + k);
}
if (firearmCount !== Object.keys(REAL_MODELS).length) {
  throw new Error(`銃器件数の不一致: map=${firearmCount} table=${Object.keys(REAL_MODELS).length}`);
}

const counts = {};
for (const e of out) counts[e.category] = (counts[e.category] || 0) + 1;
console.log("counts:", JSON.stringify(counts));
const changed = out.filter(e => e.prev !== e.new);
console.log("names changed by v4 rules:", changed.length);
writeFileSync(MAP_PATH, JSON.stringify(out, null, 1) + "\n");
console.log("wrote tools/rename_map.json:", out.length, "entries");
