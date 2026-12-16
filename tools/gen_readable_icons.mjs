#!/usr/bin/env node
/*
 * gen_readable_icons.mjs — 暗背景で潰れて読めない素材アイコンの描き直し
 * (2026-12-17、きりあ「ショウガ…？」市場スクリーンショット)
 *
 * 監査結果（全1302件、平均輝度・undefined fill・占有）:
 *  - fill="undefined" が主色に入り黒潰れ: mat_produce_03/04/06/08/12/13/15,
 *    mat_seed_01/05 の9件（ココナッツ/ショウガ/スピーカー/フェルト/海藻/
 *    石英/貝/コーヒーの種/野菜の種）
 *  - 平均輝度が最下位: rubber（ゴム片）
 *  - 絵がキャンバス中央に小さく固まる革系: mat_hide_01/02/05/06/08
 *    （ワニ革は緑の塊で鱗模様も読めなかった）
 *  - 小さすぎる: mat_produce_14（羊毛）、色が実物と違う mat_produce_05
 *    （シリコンウェハがピンクの塊）
 *  - 暗い木材 mat_lumber_10/12（紫檀材/黒檀材）は木目を明るくして輪郭を出す
 * セル背景は #171d25（.efrItemIcon）。主色は背景比で十分明るくし、
 * 何か分かるシルエット＋特徴模様で描く。キャンバス寸法は従来どおり
 * （グリッド占有と一致させるため変えない）。
 * 実行: node tools/gen_readable_icons.mjs
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICON = join(ROOT, "assets/items/svg/icon");
const K = "#232830"; // 輪郭

function canvas(w = 16, h = 16) {
  const px = Array.from({ length: h }, () => Array(w).fill(null));
  const api = {
    w, h, px,
    set(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < w && y < h) px[y][x] = c; },
    get(x, y) { return (x >= 0 && y >= 0 && x < w && y < h) ? px[y][x] : null; },
    rect(x, y, rw, rh, c) { for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) api.set(i, j, c); },
    line(x0, y0, x1, y1, c) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let i = 0; i <= n; i++) api.set(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), c);
    },
    ellipse(cx, cy, rx, ry, c) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (x - cx) / rx, dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1) api.set(x, y, c);
      }
    },
    poly(pts, c) {
      const ys = pts.map(p => p[1]);
      for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
        const xs = [];
        for (let i = 0; i < pts.length; i++) {
          const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
          if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) xs.push(x0 + (y - y0) * (x1 - x0) / (y1 - y0));
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2)
          for (let x = Math.ceil(xs[i]); x <= Math.floor(xs[i + 1]); x++) api.set(x, y, c);
      }
    },
    outline(c = K) {
      const add = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (px[y][x]) continue;
        if (api.get(x + 1, y) || api.get(x - 1, y) || api.get(x, y + 1) || api.get(x, y - 1)) add.push([x, y]);
      }
      for (const [x, y] of add) px[y][x] = c;
    },
    svg() {
      let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">`;
      for (let y = 0; y < h; y++) {
        let x = 0;
        while (x < w) {
          const c = px[y][x];
          if (!c) { x++; continue; }
          let x2 = x;
          while (x2 + 1 < w && px[y][x2 + 1] === c) x2++;
          out += `<rect x="${x}" y="${y}" width="${x2 - x + 1}" height="1" fill="${c}"/>`;
          x = x2 + 1;
        }
      }
      return out + "</svg>\n";
    },
  };
  return api;
}
const written = [];
function emit(name, cv) { writeFileSync(join(ICON, name + ".svg"), cv.svg()); written.push(name); }

/* ============ undefined 黒潰れ 9件 ============ */
{ // ショウガ mat_produce_04: 薄茶の根茎、節と芽
  const c = canvas();
  c.ellipse(6, 10, 4.2, 3.4, "#e3c493");
  c.ellipse(11, 7, 3.4, 2.8, "#ecd3a4");
  c.ellipse(9, 12, 3.6, 2.4, "#dcb982");
  c.ellipse(4.5, 6.5, 2.2, 2, "#ecd3a4");
  for (const [x, y] of [[5, 9], [8, 11], [11, 6], [6, 12], [12, 9]]) c.set(x, y, "#b8945e");
  c.line(4, 8, 7, 9, "#c9a86e"); c.line(9, 5, 12, 6, "#c9a86e");
  c.set(12, 4, "#a8c686"); c.set(13, 3, "#a8c686"); // 芽
  c.ellipse(5, 8.5, 1.6, 1.1, "#f6e6c2");
  c.outline(); emit("mat_produce_04", c);
}
{ // ココナッツ mat_produce_03: 茶色い殻＋白い果肉の断面
  const c = canvas();
  c.ellipse(8, 9, 5.6, 5.2, "#8a5e3c");
  c.ellipse(8, 8, 4.4, 3.8, "#f4ead6");
  c.ellipse(8, 8.5, 3, 2.4, "#e2d2b2");
  for (const [x, y] of [[6, 5], [8, 4.6], [10, 5]]) c.set(x | 0, y | 0, "#5d3d22");
  c.line(3, 12, 5, 13, "#6e4a2c"); c.line(11, 13, 13, 12, "#6e4a2c");
  c.outline(); emit("mat_produce_03", c);
}
{ // スピーカー mat_produce_06: 箱＋コーン＋音波
  const c = canvas();
  c.rect(2, 2, 9, 12, "#4a5568");
  c.rect(2, 2, 9, 1, "#6b7a90");
  c.ellipse(6.5, 9, 3.2, 3.2, "#2c3442");
  c.ellipse(6.5, 9, 2.2, 2.2, "#8fa3ba");
  c.ellipse(6.5, 9, 1, 1, "#d8e2ec");
  c.ellipse(6.5, 4.5, 1.4, 1.4, "#2c3442"); c.set(6, 4, "#8fa3ba");
  c.line(12, 6, 13, 8, "#e8c84a"); c.line(13, 8, 12, 10, "#e8c84a");
  c.line(14, 5, 15, 8, "#e8c84a"); c.line(15, 8, 14, 11, "#e8c84a");
  c.outline(); emit("mat_produce_06", c);
}
{ // フェルト mat_produce_08 (32x16): 重ねた布シート
  const c = canvas(32, 16);
  c.poly([[3, 11], [24, 11], [28, 14], [7, 14]], "#7a9e7e");
  c.poly([[3, 8], [24, 8], [28, 11], [7, 11]], "#a8c69a");
  c.poly([[3, 5], [24, 5], [28, 8], [7, 8]], "#d9e6c8");
  c.line(5, 6, 22, 6, "#b5cba4"); c.line(6, 9, 23, 9, "#8fb287");
  for (let x = 6; x <= 24; x += 3) c.set(x, 6, "#ffffff");
  c.outline(); emit("mat_produce_08", c);
}
{ // 海藻 mat_produce_12 (16x32): 波打つ葉
  const c = canvas(16, 32);
  for (const [ox, col, dark] of [[4, "#3f7d4e", "#2c5c38"], [8, "#57a05e", "#3f7d4e"], [12, "#7fbf6e", "#57a05e"]]) {
    for (let y = 2; y <= 29; y++) {
      const x = ox + Math.round(Math.sin(y / 4.2 + ox) * 1.8);
      c.rect(x - 1, y, 3, 1, col); c.set(x, y, dark);
    }
  }
  for (const [x, y] of [[3, 8], [13, 14], [5, 22], [11, 27]]) c.set(x, y, "#bfe3ae");
  c.outline(); emit("mat_produce_12", c);
}
{ // 石英 mat_produce_13 (16x32): 白い結晶クラスタ
  const c = canvas(16, 32);
  c.poly([[8, 2], [11, 8], [11, 24], [5, 24], [5, 8]], "#e8eef2");
  c.poly([[8, 2], [11, 8], [8, 10], [5, 8]], "#ffffff");
  c.line(8, 10, 8, 24, "#b9c9d4");
  c.poly([[3, 12], [5, 16], [5, 26], [2, 26], [2, 16]], "#c9d8e2");
  c.poly([[13, 12], [14, 16], [14, 26], [11, 26], [11, 16]], "#dbe7ee");
  c.poly([[2, 26], [14, 26], [13, 30], [3, 30]], "#8a7a68");
  c.set(7, 14, "#ffffff"); c.set(9, 19, "#ffffff");
  c.outline(); emit("mat_produce_13", c);
}
{ // 貝 mat_produce_15: 扇形の貝殻
  const c = canvas();
  c.poly([[8, 13], [2, 6], [4, 3], [8, 2], [12, 3], [14, 6]], "#f0dcc0");
  for (const [x, y] of [[4, 4], [6, 3], [8, 3], [10, 3], [12, 4], [3, 7], [13, 7]])
    c.line(8, 13, x, y, "#d8a878");
  c.ellipse(8, 13, 2.4, 1.6, "#e8b48a");
  c.set(6, 6, "#fff4e0"); c.set(10, 5, "#fff4e0");
  c.outline(); emit("mat_produce_15", c);
}
function seedPacket(label, sprout) { // 種袋: 明るい袋＋ラベル＋芽
  const c = canvas();
  c.rect(3, 2, 10, 12, "#e8dcc0");
  c.rect(3, 2, 10, 2, "#c96f4a");
  c.rect(4, 5, 8, 6, "#f7f0dc");
  c.line(8, 10, 8, 7, "#57a05e");
  c.ellipse(6.2, 6.8, 1.8, 1.1, sprout); c.ellipse(9.8, 6.8, 1.8, 1.1, sprout);
  c.rect(5, 12, 6, 1, label);
  c.outline(); return c;
}
emit("mat_seed_01", seedPacket("#6e4a2c", "#7fbf6e")); // コーヒーの種
emit("mat_seed_05", seedPacket("#57a05e", "#a8d88a")); // 野菜の種

/* ============ 暗すぎ・小さすぎ ============ */
{ // ゴム片 rubber: 明るい縁の黒ゴム板＋切り口
  const c = canvas();
  c.poly([[3, 5], [11, 3], [14, 8], [12, 13], [5, 14], [2, 10]], "#3d4450");
  c.poly([[3, 5], [11, 3], [12, 6], [5, 8], [3, 7]], "#5d6878");
  c.line(5, 8, 12, 6, "#8fa3ba"); c.line(5, 11, 11, 10, "#2c323c");
  c.set(6, 6, "#aebdd0"); c.set(9, 5, "#aebdd0");
  c.outline(); emit("rubber", c);
}
{ // 羊毛 mat_produce_14 (32x16): もこもこの毛玉
  const c = canvas(32, 16);
  for (const [x, y, r] of [[9, 9, 4.6], [15, 7, 5], [21, 9, 4.6], [12, 11, 4.2], [18, 11, 4.2], [15, 10, 4.6]])
    c.ellipse(x, y, r, r * 0.82, "#f2ead8");
  for (const [x, y] of [[10, 7], [16, 5], [22, 7], [13, 10], [19, 10], [15, 12]])
    c.ellipse(x, y, 1.7, 1.2, "#ffffff");
  for (const [x, y] of [[8, 11], [14, 13], [21, 12], [17, 8]]) c.set(x, y, "#d8cbb2");
  c.outline(); emit("mat_produce_14", c);
}
{ // シリコンウェハ mat_produce_05: 銀色円盤＋格子
  const c = canvas();
  c.ellipse(8, 8, 6.2, 6.2, "#9fb4c4");
  c.ellipse(8, 8, 5.4, 5.4, "#c3d4e0");
  for (let i = 4; i <= 12; i += 2) { c.line(i, 3, i, 13, "#7e97a8"); c.line(3, i, 13, i, "#7e97a8"); }
  // 円の外にはみ出した格子を消す
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const dx = (x - 8) / 6.2, dy = (y - 8) / 6.2;
    if (dx * dx + dy * dy > 1) c.px[y][x] = null;
  }
  c.set(5, 5, "#ffffff"); c.set(6, 4, "#ffffff");
  c.outline(); emit("mat_produce_05", c);
}

/* ============ 革系: キャンバスいっぱいに皮＋模様 ============ */
function hide(w, h, base, dark, light, pattern) {
  const c = canvas(w, h);
  const mx = Math.round(w * 0.08), my = Math.round(h * 0.1);
  // 皮らしい不整形シルエット（角に脚の出っ張り）
  c.poly([
    [mx + 2, my], [w - mx - 3, my + 1], [w - mx, my + 3], [w - mx - 2, h / 2],
    [w - mx, h - my - 2], [w - mx - 4, h - my], [mx + 4, h - my - 1],
    [mx, h - my - 3], [mx + 2, h / 2], [mx, my + 3],
  ], base);
  if (pattern === "scale") { // ワニ: 鱗の格子
    for (let y = my + 2; y < h - my - 1; y += 3)
      for (let x = mx + 2 + ((y / 3 | 0) % 2) * 2; x < w - mx - 1; x += 4) {
        c.rect(x, y, 3, 2, light); c.set(x + 1, y, dark);
      }
  } else if (pattern === "snake") { // 蛇: 菱形模様
    for (let y = my + 2; y < h - my - 1; y += 4)
      for (let x = mx + 3; x < w - mx - 2; x += 5) {
        c.set(x, y, dark); c.rect(x - 1, y + 1, 3, 1, dark); c.set(x, y + 2, dark);
        c.set(x, y + 1, light);
      }
  } else if (pattern === "fur") { // 毛皮: 毛束
    for (let y = my + 1; y < h - my; y += 2)
      for (let x = mx + 2; x < w - mx - 1; x += 3) {
        c.line(x, y, x + 1, y + 2, (x + y) % 6 ? dark : light);
      }
  } else { // なめし革: 縫い目＋光沢
    for (let x = mx + 3; x < w - mx - 2; x += 3) { c.set(x, my + 2, light); c.set(x, h - my - 3, light); }
    for (let y = my + 3; y < h - my - 3; y += 3) { c.set(mx + 2, y, light); c.set(w - mx - 3, y, light); }
    c.line(mx + 4, h - my - 4, w - mx - 6, my + 3, light);
  }
  c.outline();
  return c;
}
emit("mat_hide_01", hide(32, 16, "#6e8a52", "#43582e", "#93b06e", "scale")); // ワニ革
emit("mat_hide_02", hide(32, 16, "#a8845e", "#7a5c3c", "#c9a878", "fur"));    // 毛皮
emit("mat_hide_05", hide(32, 16, "#c09a68", "#96703e", "#e3c493", "plain"));  // 皮革シート
emit("mat_hide_06", hide(16, 32, "#7d9e5e", "#4a6e34", "#a8c686", "snake"));  // 蛇革
emit("mat_hide_08", hide(32, 16, "#b98d5f", "#8a653c", "#dcb982", "plain"));  // 鹿革

/* ============ 暗い木材: 木目を明るく ============ */
function lumber(base, grain, light) { // 16x48: 板材3枚
  const c = canvas(16, 48);
  for (let p = 0; p < 3; p++) {
    const x = 1 + p * 5;
    c.rect(x, 2, 4, 44, base);
    c.rect(x, 2, 1, 44, light);
    for (let y = 5; y < 45; y += 4) c.set(x + 2 + ((y + p) % 2), y, grain);
    c.ellipse(x + 2, 12 + p * 11, 1.1, 1.6, grain);
  }
  c.outline(); return c;
}
emit("mat_lumber_10", lumber("#6e4a52", "#4a2e38", "#9a6e78")); // 紫檀材
emit("mat_lumber_12", lumber("#4e4238", "#33291f", "#7a6a58")); // 黒檀材

console.log(`readable icons written: ${written.length} (${written.join(", ")})`);
