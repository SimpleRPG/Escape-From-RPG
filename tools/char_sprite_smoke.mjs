#!/usr/bin/env node
// Char sprite smoke (2027-01-02): 4方向の描き分け退行防止。
// - 主人公・敵4種の4方向が実在し 16x20
// - 真横(left/right)は正面(down)より細く、左右は鏡像
// - 後ろ(up)の頭部に肌色が残らない（顔が見えない）
// - 孤立した1ドット（浮いた点）が無い
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "assets/char/svg");
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};
function pixels(file) {
  const s = readFileSync(join(DIR, file), "utf8");
  const px = new Map();
  for (const m of s.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="(#[0-9a-fA-F]{6})"/g)) {
    const [x, y, w, h] = [1, 2, 3, 4].map(i => Math.round(parseFloat(m[i])));
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++)
      px.set(xx + "," + yy, m[5].toLowerCase());
  }
  return px;
}
const SKIN = new Set(["#f0c8a0", "#f8d3b2", "#fee4c5", "#fcdbba", "#fcdebd", "#cc978a", "#fee2c1", "#fee4c3", "#fee4c5"]);
for (const name of ["player", "enemy_raider", "enemy_scout", "enemy_rifle", "enemy_sniper", "farmer", "merchant"]) {
  const dirs = {};
  for (const d of ["down", "left", "right", "up"]) {
    const f = `${name}_${d}.svg`;
    check(`${f} exists`, existsSync(join(DIR, f)));
    dirs[d] = pixels(f);
    check(`${f} filled>=100`, dirs[d].size >= 100, String(dirs[d].size));
    const iso = [...dirs[d].keys()].filter(k => {
      const [x, y] = k.split(",").map(Number);
      return ![[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) => dirs[d].has((x+dx)+","+(y+dy)));
    });
    check(`${f} no isolated dot`, iso.length === 0, iso.join(" "));
  }
  // 胴の幅（y=11..13）で比べる。帽子のつば・歩幅・銃の張り出しは除く。
  const width = px => { const xs = [...px.keys()].filter(k => { const y = +k.split(",")[1]; return y >= 11 && y <= 13; }).map(k => +k.split(",")[0]); return Math.max(...xs) - Math.min(...xs) + 1; };
  check(`${name} side torso narrower than front`, width(dirs.right) < width(dirs.down),
    `side=${width(dirs.right)} front=${width(dirs.down)}`);
  const mirrorOk = [...dirs.left].every(([k, c]) => {
    const [x, y] = k.split(",").map(Number);
    return dirs.right.get((15 - x) + "," + y) === c;
  }) && dirs.left.size === dirs.right.size;
  check(`${name} left is mirror of right`, mirrorOk);
  const upSkin = [...dirs.up].filter(([k, c]) => +k.split(",")[1] <= 9 && SKIN.has(c));
  check(`${name} up has no face skin`, upSkin.length === 0, upSkin.map(([k]) => k).join(" "));
}
console.log(`char_sprite_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
