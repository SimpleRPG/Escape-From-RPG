#!/usr/bin/env node
// Rotating bars / yellow door / snagging smoke (2026-12-20 Kiria 実機報告):
// 1) 探索画面で長い茶色の棒が回転して建物を貫通する。
//    正体は敵武器アイコン（回転描画）が長さ方向へ引き伸ばされたもの。
//    銃アイコンSVGに width/height が無く固有サイズが不定なことと、
//    SVGを毎フレーム直接 drawImage で回転描画することが重なっていた。
//    武器SVG全件に固有サイズがあり、回転描画は事前ラスタライズ済み
//    ビットマップを使うことを固定する。
// 2) 黄色い矩形は夜間ドアマーカーのベタ塗り。遠くの扉まで残り、
//    扉スプライトと位置もずれていた。ベタ塗りをやめ、視界外では
//    消え、スプライト矩形に合わせることを固定する。
// 3) 引っかかり: 縦フェンスは当たり判定が縦長なのに描画が横線で
//    ほぼ見えなかった。低遮蔽・フェンスが扉前を塞ぐ生成もあった。
//    描画方向の一致と扉前空間の確保を固定する。
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const game = read("game.js");
const mapArt = read("efr_map_art.js");
const world = read("efr_world.js");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

/* ---- 1) 武器SVGの固有サイズ ---- */
const weaponDir = join(ROOT, "assets/items/svg/武器");
const weaponFiles = readdirSync(weaponDir).filter(f => f.endsWith(".svg"));
const missingSize = [];
const mismatched = [];
for (const f of weaponFiles) {
  const head = readFileSync(join(weaponDir, f), "utf8").slice(0, 400);
  const tag = head.match(/<svg[^>]*>/)?.[0] || "";
  const w = tag.match(/width="([\d.]+)"/)?.[1];
  const h = tag.match(/height="([\d.]+)"/)?.[1];
  const vb = tag.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  if (!w || !h) missingSize.push(f);
  else if (vb && (Number(w) !== Number(vb[1]) || Number(h) !== Number(vb[2]))) {
    mismatched.push(f);
  }
}
check("all weapon SVGs declare intrinsic width/height",
  missingSize.length === 0, missingSize.slice(0, 5).join(","));
check("weapon SVG intrinsic size matches viewBox",
  mismatched.length === 0, mismatched.slice(0, 5).join(","));

/* ---- 1b) 回転描画は事前ラスタライズ済みビットマップ ---- */
const enemyWeaponBody = mapArt.match(
  /function drawEnemyWeapon[\s\S]*?\n  function enemyIsArcaneVisual/)?.[0] || "";
check("enemy weapon draw uses rasterized bitmap, not direct SVG",
  enemyWeaponBody.includes("rasterized(") &&
  !enemyWeaponBody.includes("ctx.drawImage(image"));
const groundItemBody = mapArt.match(
  /function drawGroundItem[\s\S]*?\n  \/\* -+ 先読み/)?.[0] || "";
check("ground item draw uses rasterized bitmap, not direct SVG",
  groundItemBody.includes("rasterized(") &&
  !groundItemBody.includes("ctx.drawImage(image"));
const sizedBody = mapArt.match(
  /function drawImgSized[\s\S]*?\n  function directionFor/)?.[0] || "";
check("sized char/weapon draw uses rasterized bitmap",
  sizedBody.includes("rasterized(") &&
  !sizedBody.includes("ctx.drawImage(image"));

/* ---- 2) 夜間ドアマーカー ---- */
const markerBody = game.match(
  /function drawNightDoorMarkers[\s\S]*?\nfunction recoverRaidStall/)?.[0] || "";
check("night door marker has no solid yellow fill",
  markerBody.length > 0 && !markerBody.includes('"#d8a23a"'));
check("night door marker fades out completely when far",
  !markerBody.includes("Math.max(\n      .38,") &&
  markerBody.includes("if(fade<=0)continue;"));
check("night door marker aligns to door sprite rect",
  markerBody.includes("28*DOT") || markerBody.includes("doorSpriteRect"));

/* ---- 3) フェンス描画と扉前空間 ---- */
const terrainBody = game.match(
  /function drawTerrain\(ctx\)\{[\s\S]*?\nfunction draw\(\)/)?.[0] || "";
check("vertical fences are drawn vertically (visible collision)",
  terrainBody.includes("f.x+f.w/2") && terrainBody.includes("f.y+f.h"));
check("cover generation keeps door approach clear",
  world.includes("const doorApproach") &&
  world.slice(world.indexOf("const covers")).includes("blocksDoorApproach(box)"));
check("fence generation keeps door approach clear",
  world.slice(world.indexOf("const fences"), world.indexOf("const covers"))
    .includes("blocksDoorApproach(fence)"));

console.log(`\nrotating_bars_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
