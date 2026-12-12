#!/usr/bin/env node
// Stealth / cover smoke: line of sight, detection floor, movement
// noise, alert search, cover strafe.
//
// 2026-12-12 きりあ提案「遮蔽と位置取りはもうちょい詰めても
// いいんじゃない？」への対応の検証:
// - 遮蔽物で視線が切れる（segmentBlocked が hasLineOfSight の実体）
// - 視線が切れると検知が下がるが、警戒中は床までしか下がらない
// - 移動音はスティックの倒し量に連動する（静かな接近が可能）
// - 警戒した敵は最後の位置へ行き、左右の角を覗いて見回す
//   （探索フェーズ "approach" -> "search" -> "guard"）
// - 遠距離敵はリロード中に遮蔽の陰を優先する
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

const sandbox = { window: {}, module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(read("efr_stealth.js"), sandbox);
const S = sandbox.module.exports;
const game = read("game.js");
const index = read("index.html");

// --- 視線: 遮蔽物で切れる ---
const wall = { x: 40, y: -20, w: 20, h: 40 };
const inWall = p =>
  p.x > wall.x && p.x < wall.x + wall.w &&
  p.y > wall.y && p.y < wall.y + wall.h;
check("cover blocks line of sight",
  S.segmentBlocked({ x: 0, y: 0 }, { x: 100, y: 0 }, inWall) === true);
check("beside cover the line is clear",
  S.segmentBlocked({ x: 0, y: 0 }, { x: 100, y: 80 }, inWall) === false);
check("adjacent points are never blocked",
  S.segmentBlocked({ x: 0, y: 0 }, { x: 0.5, y: 0 }, () => true) === false);
check("game.js hasLineOfSight delegates to segmentBlocked",
  game.includes("stealth.segmentBlocked("));
check("enemy vision goes through line of sight (inVision)",
  /function enemyCanSeePlayer[\s\S]{0,200}inVision\(/.test(game));

// --- 検知: 切れたら下がるが警戒中は床がある ---
check("spotted alert floor is 0.75",
  near(S.detectionFloor(true, 1), 0.75));
check("no alert means no floor",
  S.detectionFloor(false, 1) === 0);
check("weak sound alert floor stays low",
  S.detectionFloor(true, 0.23) < 0.2);
check("detection decays while hidden",
  near(S.decayDetection(1, 0.5, 0), 0.8));
check("detection does not decay below the alert floor",
  near(S.decayDetection(1, 10, S.detectionFloor(true, 1)), 0.75));
check("decay never raises detection to the floor",
  near(S.decayDetection(0.1, 1, 0.75), 0.1));
check("game.js decays detection with the alert floor",
  game.includes("stealth.decayDetection(") &&
  game.includes("stealth.detectionFloor("));

// --- 移動音: 倒し量で半径が変わる ---
check("full tilt movement noise is the legacy 70",
  near(S.movementNoiseRadius(1, 1), 70));
check("light tilt is much quieter than full tilt",
  S.movementNoiseRadius(0.3, 1) < 40);
check("standing still makes no movement noise",
  S.movementNoiseRadius(0, 1) === 0);
check("armor noise multiplier still applies",
  near(S.movementNoiseRadius(1, 1.2), 84));
check("game.js movement noise uses input scale",
  game.includes("movementNoiseRadius(\n              scale,"));

// --- 警戒探索: 最後の位置の左右の角を覗く ---
check("search phases are approach/search/guard",
  JSON.stringify(S.ALERT_SEARCH_PHASES) ===
    JSON.stringify(["approach", "search", "guard"]));
const corners = S.searchPointsAround(200, 200, 0, () => false);
check("search visits both back corners of the alert point",
  corners.length === 2 &&
  corners.every(p => p.x < 200) &&
  Math.sign(corners[0].y - 200) !== Math.sign(corners[1].y - 200),
  JSON.stringify(corners));
check("search points sit at the search distance",
  corners.every(p =>
    near(Math.hypot(p.x - 200, p.y - 200), S.SEARCH_POINT_DISTANCE, 1e-6)));
const oneBlocked = S.searchPointsAround(
  200, 200, 0, p => p.y > 200);
check("blocked corner is skipped",
  oneBlocked.length === 1 && oneBlocked[0].y < 200);
const beyond = S.searchPointsAround(
  200, 200, 0, p => p.x < 200);
check("both corners blocked falls back to beyond the alert point",
  beyond.length === 1 && beyond[0].x > 200);
check("fully enclosed alert point yields no search points",
  S.searchPointsAround(200, 200, 0, () => true).length === 0);
check("scan facing sweeps across the arc",
  near(S.scanFacingAngle(1, 0, 1.9, 2.4), 1) &&
  near(S.scanFacingAngle(1, 0.6, 1.9, 2.4), 1 + 0.95, 1e-9) &&
  near(S.scanFacingAngle(1, 1.2, 1.9, 2.4), 1, 1e-9));
check("game.js alert AI runs approach then search then guard",
  game.includes('enemy.searchPhase="search"') &&
  game.includes('enemy.searchPhase="guard"') &&
  game.includes("stealth.searchPointsAround("));
check("guard scans instead of staring fixed",
  game.includes("stealth.scanFacingAngle(") &&
  game.includes("GUARD_SCAN_ARC"));

// --- 遠距離敵: リロード中は遮蔽の陰 ---
const candidates = [
  { x: 10, y: 0, cover: false },
  { x: 20, y: 0, cover: true },
  { x: 30, y: 0, cover: false }
];
check("reload strafe prefers cover",
  S.pickCoverStrafe(candidates, true) === candidates[1]);
check("normal strafe keeps the first candidate",
  S.pickCoverStrafe(candidates, false) === candidates[0]);
check("no cover candidate falls back to the first",
  S.pickCoverStrafe(candidates.filter(c => !c.cover), true) ===
    candidates[0]);
check("empty candidates yield null",
  S.pickCoverStrafe([], true) === null);
check("game.js strafe marks cover by line of sight",
  game.includes("cover:!hasLineOfSight({x:tx,y:ty},player)") &&
  game.includes("pickCoverStrafe(candidates,preferCover)"));
check("reloading ranged enemy holds instead of investigating",
  /Number\(enemy\.reloadTimer\|\|0\)>0 &&\s*\n\s*enemy\.weaponProfile\?\.category==="ranged"/
    .test(game));

// --- 読み込み順: game.js より前に規則が入る ---
check("index.html loads efr_stealth.js before game.js",
  index.indexOf("efr_stealth.js") >= 0 &&
  index.indexOf("efr_stealth.js") < index.indexOf("game.js"));

console.log(`\nstealth_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
