#!/usr/bin/env node
/* EFR 装備改名＋アイコン登録の適用スクリプト
 * 使い方: node tools/apply_rename_icons.mjs
 * 前提: tools/gen_rename_map.mjs で tools/rename_map.json を生成済みであること。
 * 処理:
 *  1. 全 *.js 内の "現在の名前（prev）" を "最終名（new）" へ置換
 *     （ID・内部キーは不変、表示名のみ。prev=new の項目は置換なし）。
 *  2. game.js の itemIconKey exact マップへ、生成ブロック（マーカー付き）で
 *     全装備分の 名前→アイコンキー を登録する。
 *  3. game.js の shapes 辞書へ、不足している武器形状（刀・槍・鎌など）を
 *     既存の SVG パス流儀で追加する（マーカー付き、再実行で置き換え＝冪等）。
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const map = JSON.parse(readFileSync(join(ROOT, "tools", "rename_map.json"), "utf8"));
const renames = map.filter(e => !e.iconOnly && e.prev && e.prev !== e.new);

// ---- 1. 改名置換 ----
const jsFiles = readdirSync(ROOT).filter(f => f.endsWith(".js"));
let totalReplacements = 0;
for (const f of jsFiles) {
  const path = join(ROOT, f);
  let src = readFileSync(path, "utf8");
  let changed = 0;
  for (const e of renames) {
    for (const q of ['"', "'"]) {
      const needle = q + e.prev + q;
      const parts = src.split(needle);
      if (parts.length > 1) {
        changed += parts.length - 1;
        src = parts.join(q + e.new + q);
      }
    }
  }
  if (changed) {
    writeFileSync(path, src);
    totalReplacements += changed;
    console.log(`renamed in ${f}: ${changed}`);
  }
}
// 置換漏れ確認（置換前の名前 prev が引用符付きで残っていないこと）
for (const e of renames) {
  for (const f of jsFiles) {
    const src = readFileSync(join(ROOT, f), "utf8");
    if (src.includes('"' + e.prev + '"') || src.includes("'" + e.prev + "'")) {
      throw new Error(`prev name remains: ${e.prev} in ${f}`);
    }
  }
}
console.log("total replacements:", totalReplacements);

// ---- 2. アイコン exact 登録 ----
const gamePath = join(ROOT, "game.js");
let game = readFileSync(gamePath, "utf8");

const EXACT_BEGIN = "    // ===== 装備アイコン（自動生成: tools/apply_rename_icons.mjs） =====\n";
function stripBlock(src, beginMark, endMark) {
  const s = src.indexOf(beginMark);
  if (s < 0) return src;
  const e = src.indexOf(endMark, s);
  if (e < 0) throw new Error("block end not found for: " + beginMark);
  return src.slice(0, s) + src.slice(e + endMark.length);
}

game = stripBlock(game, EXACT_BEGIN, "    // ===== /装備アイコン =====\n");
const exactLines = map.map(e => `    ${JSON.stringify(e.new)}:${JSON.stringify(e.icon)},`).join("\n");
const exactBlock = EXACT_BEGIN + exactLines + "\n    // ===== /装備アイコン =====\n";
const exactAnchor = '    "設計図":"blueprint"\n';
if (!game.includes(exactAnchor)) throw new Error("exact anchor not found");
game = game.replace(exactAnchor, exactBlock + exactAnchor);
console.log("icon exact entries registered:", map.length);

// ---- 3. shapes 追加 ----
const NEW_SHAPES = {
  shortsword: '<path d="M9 23L21 7l5-3-3 5L11 25z"/><path d="M8 20l4 4M6 26l2-2"/>',
  longsword: '<path d="M8 25L23 5l4-2-2 4L11 27z"/><path d="M7 21l5 5M4 28l4-4"/>',
  greatsword: '<path d="M7 26L24 4l4-1-1 4L10 28z"/><path d="M6 20l7 7M3 29l5-5"/>',
  katana: '<path d="M6 26C14 20 22 12 27 3c-2 10-9 19-17 24z"/><path d="M6 26l3 3M9 23l4 4"/>',
  spear: '<path d="M6 26L24 8"/><path d="M24 8l4-4-1 6-3 3z"/><path d="M6 26l-2 2"/>',
  halberd: '<path d="M5 27L23 9"/><path d="M20 4l7 7c-4 1-7 0-9-3z"/><path d="M23 9l4-5"/>',
  sickle: '<path d="M8 26L18 12"/><path d="M14 6c6-3 12 1 13 7-5-3-9-3-13 0z"/>',
  shears: '<circle cx="8" cy="24" r="3"/><circle cx="15" cy="27" r="3"/><path d="M10 22L26 6M16 24L27 12"/>',
  crowbar: '<path d="M8 26L20 10a5 5 0 0 1 7-3l-3 4a3 3 0 0 0-4 1L11 27z"/>',
  chainsaw: '<path d="M4 20h14l10-6v6H18l-2 6H8z"/><circle cx="10" cy="23" r="1"/><path d="M20 15l2 2m3-3l1 2"/>',
  flail: '<path d="M6 26L16 14"/><circle cx="22" cy="8" r="4"/><path d="M18 11l2 2M16 14l3-1"/>',
  warhammer: '<path d="M6 12h16l4 4-4 4H6z"/><path d="M14 16v12M10 28h8"/>',
  club: '<path d="M10 26L20 8a4 4 0 0 1 6 4L16 28z"/><path d="M10 26l3 2"/>',
  tonfa: '<path d="M7 25L25 9"/><path d="M13 16l-4-2 2 5"/>',
  battleaxe: '<path d="M7 26L19 10"/><path d="M14 6c5-4 11-2 14 3-5 3-10 2-14-3z"/><path d="M19 10l8-1"/>',
  morningstar: '<path d="M7 25L18 14"/><circle cx="23" cy="9" r="5"/><path d="M23 3v3m0 6v3M17 9h3m6 0h3"/>',
  naginata: '<path d="M5 27L20 10"/><path d="M18 4c5 1 8 4 9 9-5-1-8-4-9-9z"/>',
  goggles: '<path d="M4 13h24v8H4z"/><circle cx="11" cy="17" r="3"/><circle cx="21" cy="17" r="3"/><path d="M4 15l-2-3m30 1l-2 2"/>',
  axeLarge: '<path d="M6 27L17 9"/><path d="M13 5c6-4 12-2 16 4-6 3-12 2-16-4z"/><path d="M17 9l10-2"/>',
};
const SHAPE_BEGIN = "    // ===== 装備シェイプ（自動生成: tools/apply_rename_icons.mjs） =====\n";
game = stripBlock(game, SHAPE_BEGIN, "    // ===== /装備シェイプ =====\n");
const shapeLines = Object.entries(NEW_SHAPES).map(([k, v]) => `    ${k}:'${v}',`).join("\n");
const shapeBlock = SHAPE_BEGIN + shapeLines + "\n    // ===== /装備シェイプ =====\n";
const shapeAnchor = `    item:'<path d="M6 9l10-5 10 5v15l-10 5-10-5z"/><path d="M6 9l10 5 10-5M16 14v15"/>'\n`;
if (!game.includes(shapeAnchor)) throw new Error("shape anchor not found");
game = game.replace(shapeAnchor, shapeBlock + shapeAnchor);
console.log("new shapes added:", Object.keys(NEW_SHAPES).length);

writeFileSync(gamePath, game);
console.log("done");
