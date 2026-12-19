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
// - 茂みに入ると見つかりにくい（視界・検知の溜まりが下がる）が、
//   至近まで近づかれる・攻撃する、では見つかる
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

// --- 木の遮蔽: 視線・弾だけ少し広く、移動は幹のまま ---
// 幹 tree.r=14 はプレイヤー半径14と同じで盾としては細い。
// 遮蔽半径20（blocked の余白+2込みで視線の点判定22）なら、
// 真後ろ（中心間30）に立ったプレイヤーの体の幅より影が広い。
// 移動まで広げると木立（中心間46以上）が壁になるので分ける。
const magic = read("efr_magic.js");
const expansion = read("efr_expansion.js");
check("tree cover radius widens the trunk a little",
  S.treeCoverRadius({ r: 14 }) === 20 &&
  S.TREE_COVER_RADIUS_BONUS === 6);
check("tree cover radius falls back to the standard trunk",
  S.treeCoverRadius({}) === 20 && S.treeCoverRadius(null) === 20);
check("tree cover is wider than the player but not leaf-wide",
  S.treeCoverRadius({ r: 14 }) > 14 &&
  S.treeCoverRadius({ r: 14 }) <= 22);
// blocked() の木判定を写した述語: 半径+2の余白込み。
const treeHit = (px, py, r, cover) => {
  const rr = r + 2 + (cover ? S.treeCoverRadius({ r: 14 }) : 14);
  return px * px + py * py < rr * rr;
};
check("sight point beside the trunk is covered only with cover",
  treeHit(0, 20, 0, true) === true &&
  treeHit(0, 20, 0, false) === false);
check("sight point clear of the widened cover stays clear",
  treeHit(0, 24, 0, true) === false);
check("bullet beside the trunk stops only with cover",
  treeHit(0, 25, 5, true) === true &&
  treeHit(0, 25, 5, false) === false);
check("bullet clear of the widened cover passes",
  treeHit(0, 29, 5, true) === false);
// 敵(-200,0)から木(0,0)の後ろのプレイヤーへの視線。
// 横ずれ24では幹だけなら通るが、広げた遮蔽では切れる。
const coverCircle = p =>
  Math.hypot(p.x, p.y) < S.treeCoverRadius({ r: 14 }) + 2;
const trunkCircle = p => Math.hypot(p.x, p.y) < 14 + 2;
check("player offset behind a tree is hidden by the wider cover",
  S.segmentBlocked({ x: -200, y: 0 }, { x: 30, y: 24 },
    coverCircle) === true &&
  S.segmentBlocked({ x: -200, y: 0 }, { x: 30, y: 24 },
    trunkCircle) === false);
check("player stepped out from behind the tree is visible",
  S.segmentBlocked({ x: -200, y: 0 }, { x: 30, y: 30 },
    coverCircle) === false);
// 移動は幹のまま: 中心間46の2本の間を、少し迂回すれば通れる。
// 遮蔽半径で移動まで塞ぐとこの点も塞がって木立が壁になる。
const groveMoveBlocked = (px, py, cover) =>
  [[0, 0], [46, 0]].some(([tx, ty]) => {
    const rr = 14 + 2 + (cover ? S.treeCoverRadius({ r: 14 }) : 14);
    return (px - tx) ** 2 + (py - ty) ** 2 < rr * rr;
  });
check("grove stays passable because movement keeps the trunk radius",
  groveMoveBlocked(23, 20, false) === false &&
  groveMoveBlocked(23, 20, true) === true);
check("player can stand right behind the trunk",
  treeHit(30, 0, 14, false) === false);
check("game.js blocked widens trees only for cover checks",
  game.includes("window.EFRStealth?.TREE_COVER_RADIUS_BONUS") &&
  game.includes("const rr=radius+tree.r+treeCoverBonus;"));
check("line of sight and vision cone use cover checks",
  game.includes("blocked({x:point.x,y:point.y,r:0,cover:true})") &&
  (game.match(/cover:true/g) || []).length >= 4);
check("magic and gun projectiles use cover checks",
  magic.includes("g.blocked?.({x:nextX,y:nextY,r:5,cover:true})") &&
  expansion.includes(
    "a.blocked?.({x:nextX,y:nextY,r:radius,cover:true,pierceCover:!!projectile.pierceCover,ignoreLowCover})"));
check("aim telegraph rays match the bullet cover",
  (expansion.match(/cover:true/g) || []).length >= 3);

// --- 茂み: 入ると見つかりにくいが、至近・攻撃では見つかる ---
const world = read("efr_world.js");
check("bush vision range multiplier matches the trench factor",
  near(S.bushVisionRangeMultiplier(true), 0.75) &&
  S.bushVisionRangeMultiplier(false) === 1);
check("bush detection gain is slowest when far",
  near(S.bushDetectionGainMultiplier(200, true), 0.3) &&
  near(S.bushDetectionGainMultiplier(S.BUSH_FULL_CONCEAL_DISTANCE, true), 0.3));
check("bush concealment fades out at close range",
  S.bushDetectionGainMultiplier(S.BUSH_CLOSE_DISTANCE, true) === 1 &&
  S.bushDetectionGainMultiplier(20, true) === 1);
const bushMidGain = S.bushDetectionGainMultiplier(
  (S.BUSH_CLOSE_DISTANCE + S.BUSH_FULL_CONCEAL_DISTANCE) / 2, true);
check("bush concealment interpolates between close and far",
  bushMidGain > 0.3 && bushMidGain < 1 && near(bushMidGain, 0.65));
check("outside a bush there is no concealment bonus",
  S.bushDetectionGainMultiplier(200, false) === 1);
// 検知の溜まり実測: 視野中ほど（ratio .5）で1秒見られても、
// 茂みの中なら満タンにならず、外なら満タンを超える。
const openRate = S.detectionGainRate(0.5, 1);
const bushRate = S.detectionGainRate(
  0.5, S.bushDetectionGainMultiplier(150, true));
check("detection fills much slower inside a bush",
  openRate > 1 && bushRate < 0.5 && bushRate < openRate * 0.35,
  `open=${openRate} bush=${bushRate}`);
// 至近（48px、茂みで縮んだ視界210pxの ratio 約.23）では
// 茂みの効きが消え、0.5秒で気づかれる速さに戻る。
const closeRate = S.detectionGainRate(
  S.BUSH_CLOSE_DISTANCE / (280 * S.BUSH_VISION_RANGE_MULTIPLIER),
  S.bushDetectionGainMultiplier(S.BUSH_CLOSE_DISTANCE, true));
check("close approach still gets spotted quickly in a bush",
  closeRate > 2 && 1 / closeRate < 0.5, `rate=${closeRate}`);
check("efr_world knows whether the player is in a bush",
  world.includes("function bushAt(x,y)") &&
  world.includes("function playerInBush()") &&
  world.includes("world.bushes"));
check("bushes stay passable slow terrain, not walls",
  world.includes("if(bushAt(x,y))mult=Math.min(mult,.8);") &&
  !/blocked\(\)[^\n]*bush/.test(game));
check("enemy vision range shrinks while the player is in a bush",
  game.includes("bushVisionRangeMultiplier(playerInBush())"));
check("detection gain uses the bush multiplier with distance",
  game.includes(
    "stealthRules.bushDetectionGainMultiplier(d,playerInBush())") &&
  game.includes("stealthRules.detectionGainRate("));
// 攻撃したら見つかる: 命中した敵は検知満タン＋警戒、
// 空振りでも近接・銃の音が警戒に繋がる（従来経路の確認）。
check("hitting an enemy still fully alerts it from a bush",
  game.includes("target.detection=1;") &&
  game.includes("target.alerted=true;"));
check("attack noise still alerts nearby enemies",
  game.includes('pattern?.noise||90') &&
  game.includes('"melee"') &&
  read("efr_expansion.js").includes('"gunshot"'));
check("being in a bush is visible to the player",
  game.includes("function drawBushConcealment()") &&
  game.includes("drawBushConcealment();") &&
  game.includes("茂み・隠密") &&
  game.includes("bushAt(player.x,player.y)===b"));

// --- 読み込み順: game.js より前に規則が入る ---
check("index.html loads efr_stealth.js before game.js",
  index.indexOf("efr_stealth.js") >= 0 &&
  index.indexOf("efr_stealth.js") < index.indexOf("game.js"));

console.log(`\nstealth_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
