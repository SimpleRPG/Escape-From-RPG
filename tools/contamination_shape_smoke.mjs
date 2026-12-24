#!/usr/bin/env node
// Contamination shape smoke (2026-12-19, §21.2実装順序1):
// 汚染区域を円からseed決定の不定形（塊状ポリゴン）＋濃度勾配描画へ
// 変えた第1段階を固定する。効果値（毒4/6・1.5秒、散布0.38/0.55、
// 活発日1.4倍）は現行どおりで、濃度はまだ効果に接続しない。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(ROOT, "efr_contamination.js"), "utf8");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

// 実コードをwindowスタブで読み込み、公開された形・濃度APIを検証する。
function loadModule(game, garden) {
  const window = { EFRGame: game, EFRHooks: {}, EFRGarden: garden };
  const context = vm.createContext({ window, performance, console });
  vm.runInContext(source, context);
  return window.EFRContamination;
}
const api = loadModule(null, null);
const { makeZoneShape, shapeFactorAt, radiusAtAngle, outerRadius,
  zoneContains, concentrationInZone } = api.shape;

// seed再現性: 同じseedでは同じ形、違うseedでは違う形。
const shapeA = makeZoneShape(12345);
const shapeA2 = makeZoneShape(12345);
const shapeB = makeZoneShape(67890);
const angles = Array.from({ length: 36 }, (_, i) => (i / 36) * Math.PI * 2);
check("same seed reproduces same shape",
  angles.every(a => shapeFactorAt(shapeA, a) === shapeFactorAt(shapeA2, a)));
check("different seed gives different shape",
  angles.some(a => Math.abs(shapeFactorAt(shapeA, a) - shapeFactorAt(shapeB, a)) > 0.01));

// 円でない: 半径が角度で十分に変動し、倍率は [0.70, 1.30] に収まる。
for (const seed of [1, 42, 12345, 987654321, 20261219]) {
  const shape = makeZoneShape(seed);
  check(`shape seed ${seed} radius varies (not a circle)`,
    shape.maxFactor - shape.minFactor > 0.15,
    `min=${shape.minFactor} max=${shape.maxFactor}`);
  check(`shape seed ${seed} factor within [0.70, 1.30]`,
    shape.minFactor >= 0.70 - 1e-9 && shape.maxFactor <= 1.30 + 1e-9,
    `min=${shape.minFactor} max=${shape.maxFactor}`);
  // 滑らかさ: 隣り合う角度で半径が跳ばない（自己交差しない星型）。
  let maxStep = 0;
  for (let i = 0; i < 360; i++) {
    const a = (i / 360) * Math.PI * 2;
    maxStep = Math.max(maxStep,
      Math.abs(shapeFactorAt(shape, a + Math.PI / 180) - shapeFactorAt(shape, a)));
  }
  check(`shape seed ${seed} boundary is smooth`, maxStep < 0.02, `step=${maxStep}`);
}

// 内外判定と濃度: 中心>縁>外(=0)。膨らんだ方向・凹んだ方向の両方で
// 境界の内側は区域内、外側は区域外（見た目と効果の判定が一致する）。
const zone = { x: 1000, y: 800, radius: 150, shape: shapeA };
check("centre is inside with concentration 1",
  zoneContains(zone, zone.x, zone.y) &&
  concentrationInZone(zone, zone.x, zone.y) === 1);
let insideOk = true, outsideOk = true, orderOk = true;
for (const a of angles) {
  const boundary = radiusAtAngle(zone, a);
  const at = t => [zone.x + Math.cos(a) * boundary * t,
    zone.y + Math.sin(a) * boundary * t];
  const [ix, iy] = at(0.95), [ox, oy] = at(1.05), [mx, my] = at(0.5);
  if (!zoneContains(zone, ix, iy)) insideOk = false;
  if (zoneContains(zone, ox, oy)) outsideOk = false;
  const cEdge = concentrationInZone(zone, ix, iy);
  const cMid = concentrationInZone(zone, mx, my);
  if (!(1 > cMid && cMid > cEdge && cEdge > 0 &&
    concentrationInZone(zone, ox, oy) === 0)) orderOk = false;
}
check("just inside boundary is inside in every direction", insideOk);
check("just outside boundary is outside in every direction", outsideOk);
check("concentration order centre > mid > edge > outside(0)", orderOk);
check("outer radius covers the bulge (placement safety side)",
  outerRadius(zone) >= Math.max(...angles.map(a => radiusAtAngle(zone, a))) - 1e-9);

// 活発な日の1.4倍: 同じ形のまま基準半径だけ拡大する。
const activeZone = { ...zone, radius: Math.round(zone.radius * api.effects.activeRadiusMultiplier) };
check("active day multiplier is 1.4", api.effects.activeRadiusMultiplier === 1.4);
check("active zone is the same shape scaled by ~1.4",
  angles.every(a => Math.abs(
    radiusAtAngle(activeZone, a) / radiusAtAngle(zone, a) - 1.4) < 0.01));

// 効果値は現行どおり（濃度連動は次段階）。
check("toxic damage stays 4 / active 6 every 1.5s",
  api.effects.toxicDamage === 4 && api.effects.toxicDamageActive === 6 &&
  api.effects.toxicIntervalSeconds === 1.5);
check("energy spread floor stays 0.38 / active 0.55",
  api.effects.energySpreadFloor === 0.38 &&
  api.effects.energySpreadFloorActive === 0.55);
// 効果判定が半径だけの円判定に戻っていないこと（形と一致させる）。
check("player/enemy zone checks use the shape, not radius only",
  /zoneContains\(item, player\.x, player\.y\)/.test(source) &&
  /zoneContains\(biologicalZone, enemy\.x, enemy\.y\)/.test(source) &&
  !/Math\.hypot\(player\.x - item\.x/.test(source));
// 描画は段階塗りで、半透明の単一円に戻っていないこと。ラベル維持。
// 帯状・環状は型ごとの帯塗り（§21.2実装順序3）。
check("drawing uses gradient bands of the shape, label kept",
  /trace\(ctx, zone, band\.scale\)/.test(source) &&
  /traceBandPath/.test(source) && /traceRingBandPath/.test(source) &&
  /scale: 0\.34/.test(source) &&
  !/ctx\.arc\(zone\.x, zone\.y, Math\.max\(0, zone\.radius\)/.test(source) &&
  /ctx\.fillText\(zone\.label, zone\.x, zone\.y\)/.test(source));

// 配置: 実ワールド寸法のスタブで3区域が置け、開始・脱出への安全距離が
// 縁基準で現行（中心距離350/290・基準半径）より弱まらないこと。
const WORLD_W = 960 * 3 * Math.sqrt(3), WORLD_H = 540 * 3 * Math.sqrt(3);
function stubGame(seed) {
  return {
    running: true,
    world: {
      seed,
      walls: [{ w: WORLD_W }, {}, { h: WORLD_H }, {}],
      buildings: [],
      start: { x: 60, y: 400 },
      exit: { x: WORLD_W - 70, y: WORLD_H / 2, w: 35, h: 70 }
    },
    player: { x: 60, y: 400, hp: 100 },
    enemies: [], containers: [],
    logMessage() {}
  };
}
let placedAll = true, safetyOk = true, shapesDiffer = false;
let firstShapes = null;
for (const seed of [11, 222, 3333, 44444, 555555]) {
  const game = stubGame(seed);
  const zones = loadModule(game, null).zones();
  if (zones.length !== 3) { placedAll = false; continue; }
  for (const z of zones) {
    // 縁から安全地点までの距離が、現行の円の縁基準以上（型によらず）。
    if (z.distanceTo(60, 400) < 350 - z.radius - 1e-9) safetyOk = false;
    if (z.distanceTo(WORLD_W - 52.5, WORLD_H / 2 + 35) < 290 - z.radius - 1e-9) safetyOk = false;
    // 核の点（濃度最大点）は区域内で濃度が最大付近。環状の中心は安全。
    if (!z.contains(z.corePoint.x, z.corePoint.y) ||
        z.concentrationAt(z.corePoint.x, z.corePoint.y) < 0.99) safetyOk = false;
    if (z.kind === "ring" && z.concentrationAt(z.x, z.y) !== 0) safetyOk = false;
  }
  const signature = zones.map(z => z.maxRadius.toFixed(3)).join(",");
  if (firstShapes === null) firstShapes = signature;
  else if (signature !== firstShapes) shapesDiffer = true;
}
check("three zones placed for sampled world seeds", placedAll);
check("start/exit safety distance not weakened at the edge", safetyOk);
check("zone shapes change between expeditions (seeds)", shapesDiffer);

// 建物84棟の混雑ワールドでも区域が丸ごと消えないこと。
// 厳密条件で置けないseedでは配置失敗を毎フレーム再探索して
// 探索tickが1/15まで落ちた実測 (2026-12-24) への故障注入。
const crowded = stubGame(372955228);
crowded.world.buildings = [];
for (let i = 0; i < 84; i++) {
  crowded.world.buildings.push({
    x: 180 + (i % 12) * 390, y: 140 + Math.floor(i / 12) * 360,
    w: 260, h: 240
  });
}
const crowdedApi = loadModule(crowded, null);
const crowdedStart = Date.now();
const crowdedZones = crowdedApi.zones();
const crowdedMs = Date.now() - crowdedStart;
check("crowded world still places three zones (relaxed fallback)",
  crowdedZones.length === 3, `zones=${crowdedZones.length}`);
const repeatStart = Date.now();
crowdedApi.zones(); crowdedApi.zones(); crowdedApi.zones();
check("placement result is cached per world (no per-frame research)",
  Date.now() - repeatStart < Math.max(50, crowdedMs / 4),
  `first=${crowdedMs}ms repeat=${Date.now() - repeatStart}ms`);
check("placement failure is cached too (observedWorld short-circuit)",
  /if \(observedWorld === game\.world\) return runtimeState;/.test(source));

// 活発な日: 対象種別だけ基準半径が1.4倍になる。
const activeGame = stubGame(777);
const activeZones = loadModule(activeGame,
  { dayState: () => ({ id: "toxic" }) }).zones();
const toxic = activeZones.find(z => z.type === "toxic");
const energy = activeZones.find(z => z.type === "energy");
check("active toxic day enlarges only toxic zone by 1.4x",
  toxic?.radius === Math.round(138 * 1.4) && energy?.radius === 145,
  `toxic=${toxic?.radius} energy=${energy?.radius}`);

console.log(`contamination_shape: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
