#!/usr/bin/env node
/*
 * gen_dot_icons.mjs — 汎用プレースホルダ（四角四つ等）と読めないアイコンの描き直し生成器
 * (2026-12-17、きりあ「四角四つみたいになってるヤツ全部ちゃんとドット絵にして」)
 *
 * 出所: スクリプト生成（教師著述）。みき生成ではない。
 * 対象:
 *  - item/material 汎用フォールバック本体の描き直し
 *  - 汎用に落ちていた実在アイテム（魚9・餌2・釣り竿・魚料理9・弾薬変種）の専用アイコン
 *  - ファイル欠落で壊れていたキー（oilBottle / チェーンソー等の正方形版 / mat_produce_01）
 *  - 施設アイコン fac_* 全15件の描き直し（読めないものが多かった）
 *  - 設計図 bp_* 全240件: 青地に製品アイコンのシルエットを収めて「何が作れるか」が読める形
 *  - 種袋 seed_* 全50件: 袋のラベルに作物のミニ絵を入れて区別可能に
 *  - 同形・色違いだけの素材群: 決定的な斑点パターンで個体区別可能に
 * 実行: node tools/gen_dot_icons.mjs
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICON = join(ROOT, "assets/items/svg/icon");
const WEAPON = join(ROOT, "assets/items/svg/武器");

/* ---------- 16x16 ピクセルキャンバス ---------- */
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
    // 既存ピクセルの周囲に輪郭を付ける（透明部分のみ）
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
    rows() { // auditIcon 用: 色ごとに文字を割る
      const map = new Map(); let n = 0;
      return px.map(row => row.map(c => {
        if (!c) return ".";
        if (!map.has(c)) map.set(c, String.fromCharCode(65 + (n++ % 26)));
        return map.get(c);
      }).join(""));
    },
  };
  return api;
}
function save(name, cv) {
  writeFileSync(join(ICON, name + ".svg"), cv.svg());
  return cv.rows();
}
const written = [];
function emit(name, cv) { written.push([name, save(name, cv)]); }

/* ---------- SVG 読み込み（rect 形式のみ） ---------- */
function loadSvg(path) {
  const s = readFileSync(path, "utf8");
  const vb = s.match(/viewBox="([\d. ]+)"/)[1].split(/\s+/).map(Number);
  const cv = canvas(Math.round(vb[2]), Math.round(vb[3]));
  for (const m of s.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="([^"]+)"/g)) {
    cv.rect(+m[1], +m[2], +m[3], +m[4], m[5]);
  }
  return cv;
}
function bbox(cv) {
  let x0 = 99, y0 = 99, x1 = -1, y1 = -1;
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) if (cv.px[y][x]) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/* ================= 汎用フォールバック本体 ================= */
{ // item: 開いた木箱から瓶と巻物が覗く
  const c = canvas();
  c.rect(6, 2, 3, 4, "#7fb069"); c.rect(7, 1, 1, 1, "#7fb069"); // 瓶
  c.rect(10, 3, 3, 3, "#e8dcc0"); c.set(11, 4, "#c9b48a");      // 巻物
  c.poly([[2, 7], [13, 7], [12, 14], [3, 14]], "#a06a3b");
  c.rect(2, 7, 12, 2, "#c08d54");
  c.line(3, 9, 12, 13, "#7a4e28"); c.line(12, 9, 3, 13, "#7a4e28");
  c.rect(2, 7, 1, 7, "#7a4e28"); c.rect(13, 7, 1, 7, "#7a4e28");
  c.outline(); emit("item", c);
}
{ // material: 麻袋＋歯車の印
  const c = canvas();
  c.poly([[5, 4], [10, 4], [13, 8], [12, 14], [3, 14], [2, 8]], "#b39b6d");
  c.rect(5, 3, 6, 2, "#8a744e"); c.rect(5, 5, 6, 1, "#6e5a3a");
  c.ellipse(7.5, 10, 2.6, 2.6, "#5d6b7a"); c.ellipse(7.5, 10, 1.1, 1.1, "#b39b6d");
  for (const [x, y] of [[7, 7], [7, 13], [4, 10], [11, 10]]) c.set(x, y, "#5d6b7a");
  c.outline(); emit("material", c);
}

/* ================= 魚 ================= */
function fish({ body, belly, fin, stripe, spots, eel = false, whisker = false, barbel = false, sparkle = false, slim = false }) {
  const c = canvas();
  if (eel) {
    for (let x = 1; x <= 13; x++) {
      const y = 8 + Math.round(Math.sin(x / 2.6) * 2.4);
      c.rect(x, y - 1, 1, 3, body); c.set(x, y + 1, belly);
    }
    c.ellipse(13.5, 6, 1.8, 1.6, body); c.set(14, 5, K);
    c.outline(); return c;
  }
  const ry = slim ? 2.4 : 3.4;
  c.poly([[3, 8], [0, 4], [1, 8], [0, 12]], fin);          // 尾びれ
  c.ellipse(8, 8, 6, ry, body);
  c.ellipse(8.5, 9.6, 5, ry - 1.2, belly);
  c.poly([[6, 5], [9, 3], [10, 5]], fin);                    // 背びれ
  c.poly([[8, 10], [10, 12], [7, 12]], fin);                 // 腹びれ
  if (stripe) for (let x = 4; x <= 10; x++) c.set(x, 8, stripe);
  if (spots) for (const [x, y] of [[5, 6], [7, 7], [9, 6], [6, 9], [10, 9], [8, 10]]) c.set(x, y, spots);
  c.set(12, 7, K); c.set(11, 8, fin);                        // 目・えら
  if (whisker) { c.line(13, 9, 15, 10, K); c.line(13, 8, 15, 7, K); c.line(12, 10, 14, 12, K); }
  if (barbel) { c.line(13, 9, 15, 11, K); }
  if (sparkle) for (const [x, y] of [[2, 3], [13, 3], [8, 1], [14, 12]]) { c.set(x, y, "#fff3b0"); }
  c.outline(); return c;
}
emit("fish_koi", fish({ body: "#c8b08a", belly: "#e8dcc0", fin: "#a8895c", barbel: true, spots: "#b09a70" }));
emit("fish_funa", fish({ body: "#9aa48e", belly: "#d8dcc8", fin: "#77806a" }));
emit("fish_ayu", fish({ body: "#8fb8a8", belly: "#eef4ea", fin: "#e8c84a", slim: true }));
emit("fish_bass", fish({ body: "#5d7a4a", belly: "#d8e0c0", fin: "#42562f", stripe: "#2f4023" }));
emit("fish_yamame", fish({ body: "#7a94a8", belly: "#e8eef2", fin: "#54687a", spots: "#3a4a58", slim: true }));
emit("fish_eel", fish({ body: "#4a5a52", belly: "#a8b8a4", fin: "#33423a", eel: true }));
emit("fish_catfish", fish({ body: "#5a5e6e", belly: "#c8c4b8", fin: "#3e424e", whisker: true }));
emit("fish_trout", fish({ body: "#8aa4b4", belly: "#f0e8e0", fin: "#5d7686", stripe: "#d86a7e", spots: "#3a4a58" }));
emit("fish_golden", fish({ body: "#e8b23a", belly: "#f8e08a", fin: "#c98a1e", sparkle: true }));

/* 餌・釣り竿 */
{ // ミミズ
  const c = canvas();
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, x = 2 + t * 11, y = 10 - Math.sin(t * Math.PI * 2) * 3.4;
    c.ellipse(x, y, 1.3, 1.3, i % 4 < 2 ? "#c97a7a" : "#b45f5f");
  }
  c.ellipse(13.5, 10, 1.6, 1.4, "#d88a8a");
  c.outline(); emit("bait_worm", c);
}
{ // 練り餌
  const c = canvas();
  c.ellipse(8, 9, 4.6, 4.2, "#d8b878");
  c.ellipse(6.5, 7.5, 2, 1.6, "#ecd09a");
  for (const [x, y] of [[6, 10], [9, 8], [10, 11], [7, 12]]) c.set(x, y, "#b8944e");
  c.outline(); emit("bait_dough", c);
}
{ // 釣り竿
  const c = canvas();
  c.line(2, 14, 13, 2, "#8a5e3c"); c.line(3, 14, 13, 3, "#a8763e");
  c.rect(1, 12, 3, 3, "#5d3d22");
  c.line(13, 2, 13, 9, "#d8d8d8"); c.set(13, 10, "#e2543e"); c.set(13, 11, "#c8ccd0");
  c.ellipse(5, 11, 1.6, 1.6, "#5d6b7a");
  c.outline(); emit("fishing_rod", c);
}

/* 魚料理 */
function dishFish(kind, main, accent) {
  const c = canvas();
  c.ellipse(8, 11, 7, 3.2, "#e8e4da"); c.ellipse(8, 11, 5.4, 2.2, "#cfc8b8"); // 皿
  if (kind === "sashimi") {
    for (let i = 0; i < 3; i++) c.poly([[3 + i * 3, 9], [6 + i * 3, 7], [7 + i * 3, 9], [4 + i * 3, 11]], i % 2 ? accent : main);
    c.set(12, 8, "#5d8a4a"); c.set(3, 8, "#5d8a4a");
  } else if (kind === "kabayaki") {
    c.rect(3, 7, 10, 4, main); c.rect(3, 7, 10, 1, accent);
    for (const x of [5, 8, 11]) c.line(x, 6, x, 12, "#c9a86a");
  } else if (kind === "fry") {
    c.ellipse(8, 8.5, 5.4, 2.8, main);
    for (const [x, y] of [[5, 7], [8, 9], [11, 7], [7, 10], [10, 10]]) c.set(x, y, accent);
    c.poly([[3, 8], [1, 6], [1, 11]], main);
  } else { // grilled / meuniere / karaage: 尾付き焼き魚
    c.poly([[3, 9], [1, 6], [1, 12]], accent);
    c.ellipse(8.5, 9, 5.2, 2.8, main);
    c.line(6, 7, 6, 11, accent); c.line(9, 7, 9, 11, accent);
    c.set(12, 8, K);
    if (kind === "karaage") for (const [x, y] of [[5, 6], [10, 6], [8, 12]]) c.set(x, y, "#e8c84a");
  }
  c.outline(); return c;
}
emit("dish_fish_trout_grill", dishFish("grilled", "#b48a5e", "#7a5a38"));
emit("dish_fish_golden_sashimi", dishFish("sashimi", "#f0c84a", "#f8e08a"));
emit("dish_fish_koi_grill", dishFish("grilled", "#a87a52", "#6e4e30"));
emit("dish_fish_ayu_grill", dishFish("grilled", "#9ab8a0", "#5d7a62"));
emit("dish_fish_funa_karaage", dishFish("karaage", "#c49a58", "#8a6838"));
emit("dish_fish_bass_meuniere", dishFish("grilled", "#d8c090", "#a8895c"));
emit("dish_fish_yamame_sashimi", dishFish("sashimi", "#e88a7a", "#f4b8a4"));
emit("dish_fish_eel_kabayaki", dishFish("kabayaki", "#8a5a34", "#5d3a1e"));
emit("dish_fish_catfish_fry", dishFish("fry", "#d8a858", "#a87a38"));

/* 弾薬変種 */
function ammoIcon(shell, tip, band, n = 3, tall = false) {
  const c = canvas();
  for (let i = 0; i < n; i++) {
    const x = 3 + i * 4, top = tall ? 2 : 4;
    c.poly([[x, top + 3], [x + 1, top], [x + 2, top + 3]], tip);
    c.rect(x, top + 3, 3, 2, band);
    c.rect(x, top + 5, 3, 11 - top - 5 + 3, shell);
    c.rect(x, 13, 3, 1, "#8a6a34");
  }
  c.outline(); return c;
}
emit("ammo_45acp", ammoIcon("#c9a84c", "#8a8f96", "#a8842e"));
emit("ammo_308", ammoIcon("#c9a84c", "#6e757c", "#8a6a34", 3, true));
emit("ammo_slug", ammoIcon("#b43a30", "#c8ccd0", "#e8b23a"));
emit("ammo_buckshot", ammoIcon("#b43a30", "#5d6b7a", "#e8e4da"));
emit("ammo_ap762", ammoIcon("#c9a84c", "#3a3f46", "#b43a30", 3, true));
emit("ammo_inc556", ammoIcon("#c9a84c", "#e2543e", "#e88a3a", 3, true));
emit("ammo_rip9", ammoIcon("#c9a84c", "#d8d8d8", "#3a3f46"));
for (let lv = 2; lv <= 5; lv++) { // ボルト Lv: 短い矢＋レベル帯
  const c = canvas();
  c.line(3, 13, 12, 4, "#a8763e"); c.poly([[12, 2], [14, 2], [13, 5]], "#c8ccd0");
  c.poly([[3, 13], [2, 10], [5, 11]], "#e2543e"); c.poly([[3, 13], [6, 14], [5, 11]], "#c93a2e");
  for (let i = 0; i < lv - 1; i++) c.rect(3 + i * 3, 14, 2, 1, "#e8b23a");
  c.outline(); emit(`ammo_bolt_lv${lv}`, c);
}
emit("ammo_bolt", (() => {
  const c = canvas();
  c.line(3, 13, 12, 4, "#a8763e"); c.poly([[12, 2], [14, 2], [13, 5]], "#c8ccd0");
  c.poly([[3, 13], [2, 10], [5, 11]], "#5d8ac9"); c.poly([[3, 13], [6, 14], [5, 11]], "#3a6ab0");
  c.outline(); return c;
})());

/* 欠落ファイル */
{ // 油瓶
  const c = canvas();
  c.rect(7, 2, 2, 2, "#5d3d22"); c.poly([[6, 5], [9, 5], [11, 8], [11, 13], [4, 13], [4, 8]], "#8a6a2e");
  c.rect(5, 9, 6, 4, "#c9982e"); c.set(6, 10, "#f0d078"); c.rect(4, 7, 8, 1, "#6e5220");
  c.outline(); emit("oilBottle", c);
}
{ // チェーンソー
  const c = canvas();
  c.poly([[8, 6], [15, 8], [15, 10], [8, 10]], "#c8ccd0");
  for (let x = 9; x < 15; x += 2) { c.set(x, 6, "#8a8f96"); c.set(x, 10, "#8a8f96"); }
  c.rect(1, 5, 7, 7, "#d86a2e"); c.rect(2, 3, 4, 2, "#3a3f46"); c.ellipse(4, 9, 1.6, 1.6, "#3a3f46");
  c.outline(); emit("chainsaw", c);
}
{ // バール
  const c = canvas();
  c.line(4, 13, 11, 5, "#b43a30"); c.line(5, 13, 12, 5, "#d85a4a");
  c.line(11, 5, 13, 3, "#b43a30"); c.line(13, 3, 14, 5, "#b43a30");
  c.line(4, 13, 3, 11, "#8a8f96");
  c.outline(); emit("crowbar", c);
}
{ // フレイル
  const c = canvas();
  c.line(3, 13, 8, 8, "#8a5e3c"); c.line(8, 8, 11, 6, "#8a8f96");
  c.ellipse(12, 5, 2.8, 2.8, "#5d6b7a");
  for (const [x, y] of [[12, 1], [15, 5], [12, 9], [9, 5], [14, 2], [14, 8]]) c.set(x, y, "#8a8f96");
  c.outline(); emit("flail", c);
}
{ // ハルバード
  const c = canvas();
  c.line(5, 14, 10, 4, "#8a5e3c");
  c.poly([[10, 1], [12, 4], [10, 7]], "#c8ccd0");
  c.poly([[10, 3], [14, 4], [13, 8], [10, 7]], "#a8aeb4");
  c.outline(); emit("halberd", c);
}
{ // 日本刀
  const c = canvas();
  c.line(4, 12, 12, 4, "#d8dee4"); c.line(5, 12, 13, 4, "#a8aeb4");
  c.poly([[12, 2], [14, 3], [12, 5]], "#eef3f8");
  c.line(3, 13, 5, 11, "#2c3550"); c.set(5, 11, "#e8b23a");
  c.outline(); emit("katana", c);
}
{ // 剪定鋏
  const c = canvas();
  c.poly([[8, 8], [13, 2], [14, 3], [9, 9]], "#c8ccd0");
  c.poly([[8, 8], [14, 6], [14, 8], [9, 9]], "#a8aeb4");
  c.line(8, 8, 4, 12, "#b43a30"); c.line(9, 9, 6, 13, "#b43a30");
  c.ellipse(3.5, 13, 1.6, 1.6, "#8a2e26"); c.ellipse(6.5, 13.5, 1.6, 1.6, "#8a2e26");
  c.outline(); emit("shears", c);
}
{ // シャベル
  const c = canvas();
  c.line(9, 7, 13, 3, "#8a5e3c"); c.rect(12, 1, 3, 3, "#5d3d22");
  c.poly([[3, 9], [9, 7], [10, 12], [6, 15], [3, 13]], "#8a94a0");
  c.poly([[4, 10], [8, 8], [8, 11], [5, 13]], "#b8c0c8");
  c.outline(); emit("shovel", c);
}
{ // 鎌
  const c = canvas();
  c.line(5, 14, 9, 7, "#8a5e3c");
  c.poly([[9, 7], [10, 3], [14, 2], [15, 5], [12, 6], [10, 8]], "#c8ccd0");
  c.outline(); emit("sickle", c);
}
{ // 戦鎚
  const c = canvas();
  c.line(5, 14, 9, 7, "#8a5e3c");
  c.rect(6, 2, 8, 5, "#5d6b7a"); c.rect(6, 2, 8, 1, "#8a94a0"); c.rect(13, 3, 2, 3, "#3e4a56");
  c.outline(); emit("warhammer", c);
}
{ // mat_produce_01: 野菜かご
  const c = canvas();
  c.ellipse(5, 6, 2.4, 2.4, "#7fb069"); c.ellipse(10, 5, 2.6, 2.6, "#e2543e"); c.ellipse(8, 7, 2.2, 2, "#e8a23a");
  c.poly([[2, 9], [13, 9], [12, 14], [3, 14]], "#a8763e");
  c.line(3, 11, 12, 11, "#7a5228"); c.line(5, 9, 5, 14, "#7a5228"); c.line(10, 9, 10, 14, "#7a5228");
  c.outline(); emit("mat_produce_01", c);
}

/* ================= 施設 fac_* 全15件 ================= */
const fac = {};
fac.fac_alchemy = () => { const c = canvas();
  c.rect(7, 2, 2, 3, "#a8c8d8"); c.poly([[6, 5], [9, 5], [12, 12], [3, 12]], "#cfe3ee");
  c.poly([[5, 9], [10, 9], [12, 12], [3, 12]], "#9a5fd0");
  c.set(7, 10, "#e8d8ff"); c.set(9, 11, "#e8d8ff"); c.set(6, 3, "#fff");
  c.rect(3, 13, 10, 1, "#5d6b7a"); c.outline(); return c; };
fac.fac_flour_mill = () => { const c = canvas();
  c.poly([[6, 15], [7, 7], [9, 7], [10, 15]], "#c9b48a");
  c.line(8, 6, 3, 2, "#8a94a0"); c.line(8, 6, 13, 2, "#8a94a0"); c.line(8, 6, 3, 10, "#8a94a0"); c.line(8, 6, 13, 10, "#8a94a0");
  c.rect(2, 1, 3, 2, "#e8e4da"); c.rect(11, 1, 3, 2, "#e8e4da"); c.rect(2, 9, 3, 2, "#e8e4da"); c.rect(11, 9, 3, 2, "#e8e4da");
  c.rect(7, 11, 2, 4, "#5d3d22"); c.outline(); return c; };
fac.fac_greenhouse = () => { const c = canvas();
  c.poly([[2, 13], [2, 7], [8, 3], [13, 7], [13, 13]], "#a8cdf0");
  c.line(8, 3, 8, 13, "#5d8ab0"); c.line(2, 9, 13, 9, "#5d8ab0");
  c.ellipse(5.5, 11, 1.8, 1.8, "#5d9a4a"); c.ellipse(10.5, 11, 1.8, 1.8, "#7fb069");
  c.rect(1, 13, 14, 1, "#6e5220"); c.outline(); return c; };
fac.fac_kitchen = () => { const c = canvas();
  c.set(5, 2, "#cfe3ee"); c.set(8, 1, "#cfe3ee"); c.set(11, 2, "#cfe3ee");
  c.rect(4, 5, 8, 1, "#3a3f46"); c.poly([[3, 6], [12, 6], [11, 12], [4, 12]], "#5d6b7a");
  c.rect(4, 7, 8, 1, "#e88a3a"); c.rect(1, 7, 2, 1, "#3a3f46"); c.rect(13, 7, 2, 1, "#3a3f46");
  c.rect(5, 13, 6, 1, "#e2543e"); c.set(7, 14, "#e8a23a"); c.set(9, 14, "#e2543e");
  c.outline(); return c; };
fac.fac_maintenance = () => { const c = canvas();
  c.ellipse(11, 11, 3.4, 3.4, "#8a94a0"); c.ellipse(11, 11, 1.4, 1.4, "#2c3138");
  for (const [x, y] of [[11, 7], [11, 15], [7, 11], [15, 11]]) c.set(x, y, "#8a94a0");
  c.line(3, 13, 9, 7, "#c8ccd0"); c.line(4, 13, 10, 7, "#a8aeb4");
  c.ellipse(4, 4, 2.6, 2.6, "#c8ccd0"); c.poly([[4, 4], [7, 1], [8, 3], [6, 5]], "#2c3138");
  c.outline(); return c; };
fac.fac_market = () => { const c = canvas();
  for (let i = 0; i < 6; i++) c.rect(1 + i * 2, 3, 2, 3, i % 2 ? "#e8e4da" : "#b43a30");
  c.rect(2, 6, 1, 7, "#6e5220"); c.rect(13, 6, 1, 7, "#6e5220");
  c.rect(3, 10, 10, 3, "#a8763e"); c.ellipse(5, 9, 1.8, 1.6, "#e2543e"); c.ellipse(8, 9, 1.8, 1.6, "#e8a23a"); c.ellipse(11, 9, 1.8, 1.6, "#7fb069");
  c.outline(); return c; };
fac.fac_medical = () => { const c = canvas();
  c.rect(2, 6, 12, 8, "#eef3f8"); c.rect(6, 4, 4, 2, "#8a94a0");
  c.rect(7, 7, 2, 6, "#d83a30"); c.rect(5, 9, 6, 2, "#d83a30");
  c.outline(); return c; };
fac.fac_preserving_jar = () => { const c = canvas();
  c.rect(5, 2, 6, 2, "#8a94a0"); c.rect(4, 4, 8, 10, "#cfe3ee");
  c.rect(5, 7, 6, 6, "#c94a3a");
  for (const [x, y] of [[6, 8], [9, 9], [7, 11], [10, 12]]) c.ellipse(x, y, 1.1, 1.1, "#e88a7a");
  c.set(5, 5, "#fff"); c.outline(); return c; };
fac.fac_research = () => { const c = canvas();
  c.line(10, 3, 7, 9, "#3a3f46"); c.line(11, 4, 8, 10, "#5d6b7a");
  c.rect(10, 1, 3, 3, "#8a94a0"); c.rect(5, 10, 6, 1, "#3a3f46");
  c.line(8, 11, 6, 14, "#3a3f46"); c.rect(3, 14, 10, 1, "#5d6b7a");
  c.set(7, 10, "#7fd0e8"); c.outline(); return c; };
fac.fac_seed_maker = () => { const c = canvas();
  c.rect(3, 4, 10, 8, "#7a8a5a"); c.rect(3, 4, 10, 2, "#5d6b42");
  c.ellipse(11, 8, 2.2, 2.2, "#c8ccd0"); c.ellipse(11, 8, 0.9, 0.9, "#3a3f46");
  c.poly([[5, 12], [7, 12], [6, 15]], "#5d6b42");
  for (const [x, y] of [[5, 14], [7, 15], [6, 13]]) c.set(x, y, "#e8c84a");
  c.set(5, 7, "#a8c87a"); c.set(6, 8, "#a8c87a");
  c.outline(); return c; };
fac.fac_shop = () => { const c = canvas();
  for (let i = 0; i < 6; i++) c.rect(1 + i * 2, 2, 2, 3, i % 2 ? "#3a6ab0" : "#e8e4da");
  c.rect(2, 6, 12, 8, "#c9b48a"); c.rect(4, 8, 4, 6, "#5d3d22"); c.rect(10, 8, 3, 3, "#a8cdf0");
  c.ellipse(12.5, 3.5, 1.4, 1.4, "#e8b23a");
  c.outline(); return c; };
fac.fac_storage = () => { const c = canvas();
  c.rect(4, 2, 8, 6, "#c08d54"); c.rect(4, 4, 8, 1, "#8a6238"); c.rect(7, 2, 2, 6, "#8a6238");
  c.rect(1, 9, 7, 6, "#a8763e"); c.rect(1, 11, 7, 1, "#7a5228"); c.rect(4, 9, 1, 6, "#7a5228");
  c.rect(9, 9, 6, 6, "#b98a52"); c.rect(9, 11, 6, 1, "#7a5228"); c.rect(11, 9, 2, 6, "#7a5228");
  c.outline(); return c; };
fac.fac_training = () => { const c = canvas();
  c.ellipse(6, 7, 4.4, 4.4, "#e8e4da"); c.ellipse(6, 7, 3, 3, "#d83a30"); c.ellipse(6, 7, 1.4, 1.4, "#e8e4da");
  c.line(6, 11, 4, 15, "#6e5220"); c.line(6, 11, 9, 15, "#6e5220");
  c.rect(11, 12, 4, 2, "#3a3f46"); c.rect(10, 11, 1, 4, "#3a3f46"); c.rect(15, 11, 1, 4, "#3a3f46");
  c.outline(); return c; };
fac.fac_workbench = () => { const c = canvas();
  c.rect(1, 8, 14, 2, "#a8763e"); c.rect(2, 10, 2, 5, "#6e5220"); c.rect(12, 10, 2, 5, "#6e5220");
  c.line(6, 7, 9, 4, "#8a5e3c"); c.rect(8, 2, 5, 3, "#8a94a0");
  c.rect(3, 6, 3, 2, "#5d6b7a");
  c.outline(); return c; };
fac.fac_workshop = () => { const c = canvas();
  c.poly([[2, 6], [10, 6], [13, 8], [10, 9], [9, 11], [10, 14], [4, 14], [5, 11], [4, 9], [2, 8]], "#5d6b7a");
  c.rect(3, 14, 9, 1, "#3a3f46"); c.set(12, 4, "#e8a23a"); c.set(13, 6, "#e2543e"); c.set(11, 2, "#e8c84a");
  c.outline(); return c; };
for (const [name, fn] of Object.entries(fac)) emit(name, fn());

/* ================= 設計図 bp_* 240件 ================= */
const gameSrc = readFileSync(join(ROOT, "game.js"), "utf8");
const exactStart = gameSrc.indexOf("const exact={");
const exactEnd = gameSrc.indexOf("\n  };", exactStart);
const exact = {};
for (const m of gameSrc.slice(exactStart, exactEnd).matchAll(/"([^"]*)":"([^"]+)"/g)) exact[m[1]] = m[2];
const AMMO_KEY = {
  "9mm弾 Lv.2": "ammo_9mm_lv2", "9mm弾 Lv.3": "ammo_9mm_lv3", "9mm弾 Lv.4": "ammo_9mm_lv4", "9mm弾 Lv.5": "ammo_9mm_lv5",
  "12ゲージ弾 Lv.2": "ammo_12g_lv2", "12ゲージ弾 Lv.3": "ammo_12g_lv3", "12ゲージ弾 Lv.4": "ammo_12g_lv4", "12ゲージ弾 Lv.5": "ammo_12g_lv5",
  "5.56mm弾 Lv.2": "ammo_556_lv2", "5.56mm弾 Lv.3": "ammo_556_lv3", "5.56mm弾 Lv.4": "ammo_556_lv4", "5.56mm弾 Lv.5": "ammo_556_lv5",
  "7.62mm弾 Lv.2": "ammo_762_lv2", "7.62mm弾 Lv.3": "ammo_762_lv3", "7.62mm弾 Lv.4": "ammo_762_lv4", "7.62mm弾 Lv.5": "ammo_762_lv5",
  "矢 Lv.2": "ammo_arrow_lv2", "矢 Lv.3": "ammo_arrow_lv3", "矢 Lv.4": "ammo_arrow_lv4", "矢 Lv.5": "ammo_arrow_lv5",
};
const gunSrc = readFileSync(join(ROOT, "efr_gun_model_icons.js"), "utf8");
const gunModels = {};
for (const m of gunSrc.matchAll(/"([^"]+)": \{"assetKey": "([^"]+)"/g)) gunModels[m[1]] = m[2];
function productPixels(product) {
  const key = gunModels[product] || exact[product] || AMMO_KEY[product];
  if (!key) return null;
  for (const dir of [ICON, WEAPON]) {
    const p = join(dir, key + ".svg");
    if (existsSync(p)) return loadSvg(p);
  }
  // 正方形版が無く占有比版だけある武器はそちらを使う
  const variant = readdirSync(ICON).find(f => f.startsWith(key + "__"));
  if (variant) return loadSvg(join(ICON, variant));
  return null;
}
let bpCount = 0, bpFallback = [];
for (const [name, bpKey] of Object.entries(exact)) {
  if (!name.startsWith("設計図：")) continue;
  const product = name.slice(4);
  const src = productPixels(product);
  const c = canvas();
  // 青い設計図用紙＋折り目＋寸法線
  c.rect(2, 2, 12, 12, "#2c5a8a");
  c.rect(2, 2, 12, 1, "#4a7dc9"); c.rect(2, 13, 12, 1, "#1e4066");
  c.rect(11, 2, 3, 3, "#7da8d8"); // 折れた角
  for (let x = 3; x <= 12; x += 2) c.set(x, 12, "#7da8d8");
  if (src) {
    const b = bbox(src);
    const scale = Math.min(10 / b.w, 9 / b.h);
    const dw = Math.max(1, Math.round(b.w * scale)), dh = Math.max(1, Math.round(b.h * scale));
    const ox = Math.round((16 - dw) / 2), oy = 2 + Math.round((10 - dh) / 2);
    // シルエット（白）＋元の明色は薄青で残す。縮小ブロック内に
    // 1ピクセルでもあれば塗る（槍・バット等の細い形が消えないように）
    const sil = [];
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let best = null;
      const sx0 = b.x0 + Math.floor(x / scale), sx1 = b.x0 + Math.floor((x + 1) / scale);
      const sy0 = b.y0 + Math.floor(y / scale), sy1 = b.y0 + Math.floor((y + 1) / scale);
      for (let sy = sy0; sy <= Math.max(sy0, sy1 - 1); sy++)
        for (let sx = sx0; sx <= Math.max(sx0, sx1 - 1); sx++) {
          const col = src.get(sx, sy);
          if (col) best = col;
        }
      if (!best) continue;
      // 色数を抑えるため64刻みに量子化（auditIconのパレット上限対策）
      const q = "#" + [1, 3, 5].map(i => Math.min(255, Math.round(parseInt(best.slice(i, i + 2), 16) / 96) * 96).toString(16).padStart(2, "0")).join("");
      sil.push([ox + x, oy + y, q]);
    }
    // 白い縁取り（ハロー）で青地から浮かせ、製品の色はそのまま残す
    for (const [x, y] of sil)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        if (x + dx >= 2 && x + dx < 14 && y + dy >= 2 && y + dy < 14) c.set(x + dx, y + dy, "#eaf4ff");
    for (const [x, y, col] of sil) c.set(x, y, col);
  } else {
    bpFallback.push(product);
    c.rect(4, 6, 8, 1, "#f4f9ff"); c.rect(4, 8, 6, 1, "#f4f9ff"); c.rect(4, 10, 7, 1, "#f4f9ff");
  }
  // 同系統で製品絵が同じ設計図同士は下辺の色帯パターンで区別する
  const bpNum = parseInt(bpKey.slice(3), 10) || 0;
  const accents = ["#e8b23a", "#e2543e", "#7fb069", "#e88ac9", "#7fd0e8", "#f0e0b0"];
  for (let i = 0; i < 6; i++) if ((bpNum >> i) & 1) c.rect(3 + i * 2, 13, 2, 1, accents[i]);
  c.outline("#16283e");
  emit(bpKey, c); bpCount++;
}
console.log(`blueprints: ${bpCount}, fallback: ${bpFallback.join("/") || "none"}`);

/* ================= 種袋 seed_* : ラベルに作物のミニ絵 ================= */
let seedCount = 0;
for (const f of readdirSync(ICON).filter(f => f.startsWith("seed_"))) {
  const cropFile = "crop_" + f.slice(5);
  if (!existsSync(join(ICON, cropFile))) continue;
  const c = loadSvg(join(ICON, f));
  const crop = loadSvg(join(ICON, cropFile));
  const b = bbox(crop);
  // 袋中央のラベル部（おおよそ x4-11,y5-12）に作物を縮小して描く
  const scale = Math.min(7 / b.w, 7 / b.h);
  const dw = Math.max(1, Math.round(b.w * scale)), dh = Math.max(1, Math.round(b.h * scale));
  const ox = Math.round((16 - dw) / 2), oy = 5 + Math.round((7 - dh) / 2);
  c.rect(ox - 1, oy - 1, dw + 2, dh + 2, "#f4ecd8");
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
    const col = crop.get(b.x0 + Math.floor(x / scale), b.y0 + Math.floor(y / scale));
    if (col) c.set(ox + x, oy + y, col);
  }
  emit(f.slice(0, -4), c); seedCount++;
}
console.log(`seed packets: ${seedCount}`);

/* ================= 同形・色違い素材群に斑点で個体差 ================= */
function hashStr(s) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const groups = new Map();
for (const f of readdirSync(ICON).filter(f => f.endsWith(".svg"))) {
  if (/^(bp_|seed_|fac_|fish_|dish_fish)/.test(f)) continue;
  const s = readFileSync(join(ICON, f), "utf8").replace(/fill="[^"]*"/g, 'fill="C"').replace(/\s+/g, "");
  const key = hashStr(s);
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(f);
}
let speckled = 0;
for (const files of groups.values()) {
  if (files.length < 3) continue;
  for (const f of files) {
    const c = loadSvg(join(ICON, f));
    let seed = hashStr(f);
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
    // 塗り内部（輪郭でない明部）に決定的な斑点を5点
    const spots = [];
    for (let y = 1; y < c.h - 1; y++) for (let x = 1; x < c.w - 1; x++) {
      const col = c.get(x, y);
      if (!col || col === K || col === "#241f26" || col === "#20242c") continue;
      if (c.get(x + 1, y) && c.get(x - 1, y) && c.get(x, y + 1) && c.get(x, y - 1)) spots.push([x, y, col]);
    }
    for (let i = 0; i < 5 && spots.length; i++) {
      const [x, y, col] = spots[Math.floor(rnd() * spots.length)];
      const v = parseInt(col.slice(1), 16);
      const dark = "#" + [16, 8, 0].map(s => Math.max(0, ((v >> s) & 255) - 46).toString(16).padStart(2, "0")).join("");
      c.set(x, y, dark);
    }
    emit(f.slice(0, -4), c); speckled++;
  }
}
console.log(`speckled same-shape icons: ${speckled}`);
console.log(`total written: ${written.length}`);
writeFileSync("/tmp/efr-icons/written.json", JSON.stringify(written));
