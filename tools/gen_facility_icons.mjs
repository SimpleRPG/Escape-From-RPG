#!/usr/bin/env node
/*
 * gen_facility_icons.mjs — 拠点施設のドット絵アイコン生成
 *
 * 拠点グリッドはアイコンのみ表示（2026-12-07 きりあ）。施設・農機・
 * 温室の判別用に、アイテムアイコンと同じ 16×16 ドット絵 SVG を
 * assets/items/svg/icon/fac_<key>.svg へ書き出す。
 * 使い方: node tools/gen_facility_icons.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "assets",
  "items",
  "svg",
  "icon"
);

const PALETTE = {
  K: "#232830", // 輪郭
  W: "#9c6b3f", // 木
  w: "#c08d54", // 明るい木
  M: "#9aa7b4", // 金属
  m: "#5f6a76", // 暗い金属
  L: "#eef3f8", // 白
  R: "#cf4433", // 赤
  r: "#e87a5e", // 明るい赤
  G: "#5da85f", // 緑
  g: "#8fd07e", // 明るい緑
  B: "#4a7dc9", // 青
  b: "#a8cdf0", // ガラス
  Y: "#e8b23a", // 金
  y: "#f2d06b", // 明るい金
  P: "#a678d8", // 紫
  p: "#c4a0ea", // 明るい紫
  T: "#4fb3a9", // ティール
  O: "#e07f3e", // 橙
  S: "#d8cf9e", // 砂
  F: "#f2ead8", // 粉・白生地
  N: "#7a4a2b", // 土・濃茶
  C: "#cfe3ee"  // 淡いガラス
};

const ICONS = {
  // 倉庫: 木箱＋金具
  fac_storage: [
    "................",
    "................",
    "..KKKKKKKKKKKK..",
    "..KwwwwwwwwwwK..",
    "..KwKKKKKKKKwK..",
    "..KwKWWWWWWKwK..",
    "..KwKWKYYKWKwK..",
    "..KwKWKYYKWKwK..",
    "..KwKWWWWWWKwK..",
    "..KwKKKKKKKKwK..",
    "..KwwwwwwwwwwK..",
    "..KKKKKKKKKKKK..",
    "................",
    "................",
    "................",
    "................"
  ],
  // ショップ: ひさし（赤白）＋カウンター
  fac_shop: [
    "................",
    "..KKKKKKKKKKKK..",
    ".KRWKRWKRWKRWK..",
    ".KKKKKKKKKKKKK..",
    "...K........K...",
    "...K...YY...K...",
    "...K..KYYK..K...",
    "..KKKKKKKKKKKK..",
    "..KWWWWWWWWWWK..",
    "..KWWWWWWWWWWK..",
    "..KKKKKKKKKKKK..",
    "................",
    "................",
    "................",
    "................",
    "................"
  ],
  // 工作台: 台＋上にハンマー
  fac_workbench: [
    "................",
    ".....KKK........",
    "....KMMMK...K...",
    ".....KKK...K....",
    "......K...K.....",
    ".....K...K......",
    "..KKKKKKKKKKKK..",
    "..KWWWWWWWWWWK..",
    "..KKKKKKKKKKKK..",
    "...K..K..K..K...",
    "...K..K..K..K...",
    "...K..K..K..K...",
    "..KK..K..K..KK..",
    "................",
    "................",
    "................"
  ],
  // 工房: 金床
  fac_workshop: [
    "................",
    "................",
    "................",
    "................",
    "....KKKKKKKK....",
    "..KKMMMMMMMMKK..",
    "....KMMMMMMK....",
    ".....KMMMMK.....",
    "......KMMK......",
    ".....KMMMMK.....",
    "....KKMMMMKK....",
    "...KKKKKKKKKK...",
    "................",
    "................",
    "................",
    "................"
  ],
  // 整備台: レンチ（斜め）
  fac_maintenance: [
    "................",
    "....KKK.........",
    "...KLLLK........",
    "...KL..KK.......",
    "...KLLLK.K......",
    "....KKKK..K.....",
    ".........K......",
    "........K.......",
    ".......K........",
    "......K.........",
    ".....K..........",
    "....K...........",
    "...K............",
    "..KK............",
    "................",
    "................"
  ],
  // 医療設備: ケース＋赤十字
  fac_medical: [
    "................",
    "................",
    ".....KKKKK......",
    "....K.....K.....",
    "..KKKKKKKKKKKK..",
    "..KLLLLLLLLLLK..",
    "..KLLLKRRKLLLK..",
    "..KLLLRRRRKLLK..",
    "..KLLLRRRRKLLK..",
    "..KLLLKRRKLLLK..",
    "..KLLLLLLLLLLK..",
    "..KKKKKKKKKKKK..",
    "................",
    "................",
    "................",
    "................"
  ],
  // 研究所: 三角フラスコ
  fac_research: [
    "................",
    "................",
    "......KKKK......",
    "......K..K......",
    "......K..K......",
    ".....K....K.....",
    ".....K....K.....",
    "....K......K....",
    "....K.TTTT.K....",
    "...K.TTTTTT.K...",
    "...KTTTTTTTTK...",
    "..KKKKKKKKKKKK..",
    "................",
    "................",
    "................",
    "................"
  ],
  // 調理台: 鍋＋湯気
  fac_kitchen: [
    "................",
    "....C..C..C.....",
    "....C..C..C.....",
    "................",
    "......KKKK......",
    "..KKKKKKKKKKKK..",
    ".K.KMMMMMMMMK.K.",
    ".KKMMMMMMMMMMKK.",
    "...KMMMMMMMMK...",
    "...KMMMMMMMMK...",
    "....KKKKKKKK....",
    "................",
    "................",
    "................",
    "................",
    "................"
  ],
  // 錬金台: 丸フラスコ＋紫の液体
  fac_alchemy: [
    "................",
    ".......KK.......",
    "......KYYK......",
    "......K..K......",
    ".....K....K.....",
    "....K......K....",
    "...K..PP...K....",
    "...K.PPPP..K....",
    "..K.PPPPPP.K....",
    "..KPPPPPPPPK....",
    "...KPPPPPPK.....",
    "....KKKKKKK.....",
    "................",
    "................",
    "................",
    "................"
  ],
  // 訓練場: 的
  fac_training: [
    "................",
    ".....KKKKKK.....",
    "...KKLLLLLLKK...",
    "..KLLRRRRRRLLK..",
    "..KLRRKKKKRRLK..",
    "..KLRRKLLKRRLK..",
    "..KLRRKLLKRRLK..",
    "..KLRRKKKKRRLK..",
    "..KLLRRRRRRLLK..",
    "...KKLLLLLLKK...",
    ".....KKKKKK.....",
    ".......KK.......",
    "......K..K......",
    ".....K....K.....",
    "................",
    "................"
  ],
  // 種製造機: ホッパー＋種
  fac_seed_maker: [
    "................",
    "..KKKKKKKKKKKK..",
    "..KYyKYyKYyKYK..",
    "..KKKKKKKKKKKK..",
    "...KKKKKKKKKK...",
    ".....KMMMMK.....",
    ".....KMMMMK.....",
    "....KKMMMMKK....",
    "....KMMMMMMK....",
    "....KMMMMMMK....",
    "....KKKKKKKK....",
    "................",
    "................",
    "................",
    "................",
    "................"
  ],
  // 保存ジャー: 蓋つき瓶＋橙の保存食
  fac_preserving_jar: [
    "................",
    "................",
    ".....KKKKKK.....",
    "....KMMMMMMK....",
    "....KKKKKKKK....",
    "...KCCCCCCCCK...",
    "..KC.OOOOOO.CK..",
    "..K.OOOOOOOO.K..",
    "..K.OOOOOOOO.K..",
    "..K.OOOOOOOO.K..",
    "...KOOOOOOOOK...",
    "....KKKKKKKK....",
    "................",
    "................",
    "................",
    "................"
  ],
  // 製粉機: 箱＋回転輪＋粉袋
  fac_flour_mill: [
    "................",
    "....K..K..K.....",
    ".....KKKKK......",
    "....K.M.M.K.....",
    ".....KKKKK......",
    "....K..K..K.....",
    "..KKKKKKKKKKK...",
    "..KMMMMMMMMMK...",
    "..KMMKFFFKMMK...",
    "..KMKFFFFFKMK...",
    "..K.KFFFFFK.K...",
    "..K..KKKKK..K...",
    "..KKKKKKKKKKK...",
    "................",
    "................",
    "................"
  ],
  // 温室: ガラス屋根＋中の苗
  fac_greenhouse: [
    "................",
    ".......KK.......",
    "......KbbK......",
    ".....KbbbbK.....",
    "....KbbKKbbK....",
    "...KbbKbbKbbK...",
    "..KbbKbbbbKbbK..",
    "..K.K..g...K.K..",
    "..K.K.gGg..K.K..",
    "..K.K..G...K.K..",
    "..KKKKKKKKKKKK..",
    "................",
    "................",
    "................",
    "................",
    "................"
  ]
};

function toSvg(rows) {
  if (rows.length !== 16 || rows.some((r) => r.length !== 16)) {
    throw new Error("icon rows must be 16x16");
  }
  let rects = "";
  for (let y = 0; y < 16; y++) {
    let x = 0;
    while (x < 16) {
      const ch = rows[y][x];
      if (ch === ".") { x++; continue; }
      const color = PALETTE[ch];
      if (!color) throw new Error(`unknown palette char: ${ch}`);
      let x2 = x + 1;
      while (x2 < 16 && rows[y][x2] === ch) x2++;
      rects += `<rect x="${x}" y="${y}" width="${x2 - x}" height="1" fill="${color}"/>`;
      x = x2;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" shape-rendering="crispEdges">${rects}</svg>\n`;
}

let count = 0;
for (const [key, rows] of Object.entries(ICONS)) {
  fs.writeFileSync(path.join(OUT_DIR, `${key}.svg`), toSvg(rows));
  count++;
}
console.log(`facility icons written: ${count}`);
