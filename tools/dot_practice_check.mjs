#!/usr/bin/env node
// ドット絵練習の数値門を、みきが自分で回せる形（2027-01-02 次便8153）。
// 使い方: node tools/dot_practice_check.mjs [候補フォルダ] [名前...]
//   例: node tools/dot_practice_check.mjs assets/miki_candidate/char farmer merchant
// 既定は候補フォルダの主人公・敵4種・農夫・商人。落ちた理由を1件ずつ名指しするので、
// みきはその点だけ直して同じ判定へ戻す（全部描き直して理由を消さない）。
// 数値門を通っても目視で読めない候補は差し替え不可（対比較は別）。
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = process.argv[2] || "assets/miki_candidate/char";
const names = process.argv.slice(3).length ? process.argv.slice(3)
  : ["player", "enemy_raider", "enemy_scout", "enemy_rifle", "enemy_sniper", "farmer", "merchant"];
const SKIN = new Set(["#f0c8a0", "#f8d3b2", "#fee4c5", "#fcdbba", "#fcdebd",
                      "#cc978a", "#fee2c1", "#fee4c3"]);
function pixels(file) {
  const px = new Map();
  for (const m of readFileSync(file, "utf8")
      .matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="(#[0-9a-fA-F]{6})"/g)) {
    const [x, y, w, h] = [1, 2, 3, 4].map(i => Math.round(parseFloat(m[i])));
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++)
      px.set(xx + "," + yy, m[5].toLowerCase());
  }
  return px;
}
let ng = 0;
for (const name of names) {
  const reasons = [], dirs = {};
  for (const d of ["down", "left", "right", "up"]) {
    const f = join(resolve(ROOT, dir), `${name}_${d}.svg`);
    if (!existsSync(f)) { reasons.push(`${d}が無い`); continue; }
    const px = dirs[d] = pixels(f);
    if (px.size < 100) reasons.push(`${d}が薄い（${px.size}ドット）`);
    const colors = new Set(px.values()).size;
    if (colors < 8 || colors > 16) reasons.push(`${d}の色数が${colors}（8〜16が目安）`);
    const iso = [...px.keys()].filter(k => {
      const [x, y] = k.split(",").map(Number);
      return ![[1,0],[-1,0],[0,1],[0,-1]].some(([dx, dy]) => px.has((x+dx)+","+(y+dy)));
    });
    if (iso.length) reasons.push(`${d}に浮いた点${iso.length}個`);
  }
  if (dirs.down && dirs.right) {
    const width = px => { const xs = [...px.keys()]
      .filter(k => { const y = +k.split(",")[1]; return y >= 11 && y <= 13; })
      .map(k => +k.split(",")[0]); return Math.max(...xs) - Math.min(...xs) + 1; };
    if (width(dirs.right) >= width(dirs.down))
      reasons.push(`横が正面と同じ幅（横${width(dirs.right)}／正面${width(dirs.down)}）＝横顔になっていない`);
  }
  if (dirs.left && dirs.right) {
    const mirror = dirs.left.size === dirs.right.size && [...dirs.left].every(([k, c]) => {
      const [x, y] = k.split(",").map(Number);
      return dirs.right.get((15 - x) + "," + y) === c;
    });
    if (!mirror) reasons.push("左が右の鏡像でない");
  }
  if (dirs.up) {
    const skin = [...dirs.up].filter(([k, c]) => +k.split(",")[1] <= 9 && SKIN.has(c));
    if (skin.length) reasons.push(`後ろ向きに顔の肌が出ている（${skin.length}ドット）`);
  }
  if (reasons.length) { ng++; console.log(`NG ${name}: ${reasons.join("／")}`); }
  else console.log(`OK ${name}（数値門のみ。目視の対比較は別）`);
}
console.log(ng ? `dot_practice_check: ${ng}件が門落ち` : "dot_practice_check: 全件 数値門通過");
process.exit(ng ? 1 : 0);
