#!/usr/bin/env node
// Contamination danger smoke (2026-12-19, §21.2実装順序3):
// 形の型違い（帯状・環状）と巣・縄張り、封鎖区画を固定する。
// - 帯状: 芯に沿って濃く縁で0、核は濃度最大点（中心）
// - 環状: 中心は安全（濃度0）で環上が濃く外で0、核は環上の最大点
// - 形の頻度: 塊状が主で帯状・環状は時々（seed決定）
// - 巣: 湧きは間隔・同時上限・総数上限つき、壊すと止まり通常戦利品
// - 封鎖: 全幅を塞がず端を迂回できる、区画ごとに壊せる、守備敵つき
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const source = read("efr_contamination.js");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

const WORLD_W = 960 * 3 * Math.sqrt(3), WORLD_H = 540 * 3 * Math.sqrt(3);
function stubGame(seed) {
  return {
    running: true,
    world: {
      seed,
      walls: [{ w: WORLD_W }, {}, { h: WORLD_H }, {}],
      buildings: [
        { x: 700, y: 300, w: 220, h: 160 },
        { x: WORLD_W - 1000, y: WORLD_H - 500, w: 260, h: 180 }
      ],
      roads: [{ x: 0, y: WORLD_H / 2, w: WORLD_W, h: 46 }],
      start: { x: 60, y: 400 },
      exit: { x: WORLD_W - 70, y: WORLD_H / 2, w: 35, h: 70 }
    },
    player: { x: 60, y: 400, hp: 1000 },
    enemies: [], containers: [],
    save: { equipment: {} },
    damages: [],
    applyDamage(target, amount) { this.damages.push(amount); target.hp -= amount; },
    logMessage() {},
    emitNoise() {}
  };
}
const combatStub = {
  spawnFreshEnemy: (game, x, y) => ({
    x, y, r: 15, hp: 60, maxHp: 60, speed: 45,
    dead: false, detection: 0, alerted: false,
    alertX: null, alertY: null, alertConfidence: 0, alertTimer: 0
  })
};
const catalogStub = {
  catalog: {
    materialLootPool: () => ["鉄くず", "高品質金属", "試薬"],
    materialRarity: name => ({ "鉄くず": 1, "高品質金属": 3, "試薬": 4 })[name] || 1
  }
};
function loadModule(game, garden = null) {
  const window = {
    EFRGame: game, EFRHooks: {}, EFRGarden: garden,
    EFRCombat: combatStub, EFRContentExpansion: catalogStub
  };
  const context = vm.createContext({ window, performance, console });
  vm.runInContext(source, context);
  return { api: window.EFRContamination, hooks: window.EFRHooks, window };
}

const { api } = loadModule(null);
const { makeZoneShape, concentrationInZone, zoneContains, zoneCorePoint } = api.shape;

// ---- 形の頻度（seed決定、塊状が主） ----
{
  const counts = { blob: 0, band: 0, ring: 0 };
  const total = 3000;
  for (let seed = 1; seed <= total; seed++) counts[makeZoneShape(seed).kind]++;
  const rate = kind => counts[kind] / total;
  check("shape kinds: blob is main, band/ring occasional",
    rate("blob") > 0.62 && rate("blob") < 0.78 &&
    rate("band") > 0.09 && rate("band") < 0.21 &&
    rate("ring") > 0.09 && rate("ring") < 0.21,
    JSON.stringify(counts));
  check("shape kind is seed-determined",
    makeZoneShape(424242).kind === makeZoneShape(424242).kind &&
    makeZoneShape(424242).angle === makeZoneShape(424242).angle);
}

// ---- 帯状の濃度 ----
{
  const zone = { x: 1000, y: 800, radius: 150, shape: makeZoneShape(777, "band") };
  const angle = zone.shape.angle;
  const along = d => [zone.x + Math.cos(angle) * d, zone.y + Math.sin(angle) * d];
  const across = d => [zone.x - Math.sin(angle) * d, zone.y + Math.cos(angle) * d];
  const core = zoneCorePoint(zone);
  check("band: core point is centre with concentration 1",
    core.x === zone.x && core.y === zone.y &&
    concentrationInZone(zone, core.x, core.y) === 1);
  check("band: spine stays concentrated along its length",
    concentrationInZone(zone, ...along(150 * 1.08)) > 0.7 &&
    concentrationInZone(zone, ...along(-150 * 1.08)) > 0.7);
  check("band: edge across the spine falls to 0",
    concentrationInZone(zone, ...across(150 * 0.42 * 0.5)) > 0.5 &&
    concentrationInZone(zone, ...across(150 * 0.42 * 1.35)) === 0 &&
    !zoneContains(zone, ...across(150 * 0.42 * 1.35)));
  check("band: beyond the caps is outside",
    concentrationInZone(zone, ...along(150 * 1.08 + 150 * 0.42 * 1.3)) === 0);
  // 標本格子で核が最大付近にあること
  let sampledMax = 0;
  for (let x = zone.x - 280; x <= zone.x + 280; x += 8) {
    for (let y = zone.y - 280; y <= zone.y + 280; y += 8) {
      sampledMax = Math.max(sampledMax, concentrationInZone(zone, x, y));
    }
  }
  check("band: core concentration is the sampled maximum",
    concentrationInZone(zone, core.x, core.y) >= sampledMax - 1e-9,
    `core=1 sampled=${sampledMax}`);
}

// ---- 環状の濃度 ----
{
  const zone = { x: 1000, y: 800, radius: 150, shape: makeZoneShape(888, "ring") };
  const core = zoneCorePoint(zone);
  check("ring: centre is safe (concentration 0, not contained)",
    concentrationInZone(zone, zone.x, zone.y) === 0 &&
    !zoneContains(zone, zone.x, zone.y));
  check("ring: core sits on the ring at maximum concentration",
    Math.hypot(core.x - zone.x, core.y - zone.y) > 150 * 0.5 &&
    concentrationInZone(zone, core.x, core.y) > 0.99 &&
    zoneContains(zone, core.x, core.y),
    `coreDist=${Math.hypot(core.x - zone.x, core.y - zone.y)}`);
  const angle = zone.shape.coreAngle;
  const at = d => [zone.x + Math.cos(angle) * d, zone.y + Math.sin(angle) * d];
  check("ring: outside the ring is 0, hole edge is 0",
    concentrationInZone(zone, ...at(150 * 1.45)) === 0 &&
    concentrationInZone(zone, ...at(150 * 0.2)) === 0);
  let sampledMax = 0, sampledAt = null;
  for (let x = zone.x - 220; x <= zone.x + 220; x += 6) {
    for (let y = zone.y - 220; y <= zone.y + 220; y += 6) {
      const c = concentrationInZone(zone, x, y);
      if (c > sampledMax) { sampledMax = c; sampledAt = [x, y]; }
    }
  }
  check("ring: sampled maximum is on the ring, not the centre",
    sampledMax > 0.95 &&
    Math.hypot(sampledAt[0] - zone.x, sampledAt[1] - zone.y) > 150 * 0.45,
    `max=${sampledMax} at=${sampledAt}`);
  // 活発日1.4倍でも中心安全・環上最大の関係は同じ
  const active = { ...zone, radius: Math.round(zone.radius * 1.4) };
  const activeCore = zoneCorePoint(active);
  check("ring: active-day 1.4x keeps safe centre and ring core",
    concentrationInZone(active, active.x, active.y) === 0 &&
    concentrationInZone(active, activeCore.x, activeCore.y) > 0.99);
}

// ---- 配置統合: 巣・封鎖・守備敵 ----
{
  const game = stubGame(20261219);
  const { api: a } = loadModule(game);
  const zones = a.zones();
  const danger = a.dangerState();
  check("danger: nest and blockade placed with 3 segments",
    zones.length === 3 && !!danger &&
    danger.blockade.segments.length === 3 &&
    danger.nest.hp === a.danger.nestHp,
    JSON.stringify(danger && { nest: danger.nest, blockade: danger.blockade }));
  const nestGuards = game.enemies.filter(e => e.efrDangerGroup === "nest");
  const blockadeGuards = game.enemies.filter(e => e.efrDangerGroup === "blockade");
  check("danger: nest and blockade each have guards",
    nestGuards.length === a.danger.nestGuardCount &&
    blockadeGuards.length === a.danger.blockadeGuardCount,
    `nest=${nestGuards.length} blockade=${blockadeGuards.length}`);
  check("danger: objects registered for collision (world.efrDangerObjects)",
    Array.isArray(game.world.efrDangerObjects) &&
    game.world.efrDangerObjects.length === 4);
  // 封鎖は全幅を塞がない: 長さがマップ寸法の1/4未満で、両端の先が空く
  const totalLength = danger.blockade.segments.reduce(
    (sum, seg) => sum + (danger.blockade.axis === "vertical" ? seg.h : seg.w), 0);
  const half = totalLength / 2 + 46;
  const ends = danger.blockade.axis === "vertical"
    ? [[danger.blockade.x, danger.blockade.y - half],
       [danger.blockade.x, danger.blockade.y + half]]
    : [[danger.blockade.x - half, danger.blockade.y],
       [danger.blockade.x + half, danger.blockade.y]];
  const endBlocked = ends.some(([x, y]) =>
    danger.blockade.segments.some(seg =>
      x >= seg.x && x <= seg.x + seg.w && y >= seg.y && y <= seg.y + seg.h));
  check("blockade: does not seal the map (short, ends open for detour)",
    totalLength <= a.danger.blockadeLength + 1 &&
    totalLength < Math.min(WORLD_W, WORLD_H) / 4 && !endBlocked,
    `length=${totalLength}`);
  check("blockade: away from start and exit",
    Math.hypot(danger.blockade.x - 60, danger.blockade.y - 400) >= 400 &&
    Math.hypot(danger.nest.x - 60, danger.nest.y - 400) >= 400);
  check("blockade: normal loot container behind it",
    game.containers.some(c => c.id === "efr-danger-blockade-loot" &&
      c.type === "木箱" && !(c.preloadedLoot || []).some(i => i.name.endsWith("核"))));
}

// ---- 巣の湧き上限と破壊で停止 ----
{
  const game = stubGame(31337);
  const { api: a, hooks } = loadModule(game);
  a.zones();
  const danger = a.dangerState();
  game.player.x = danger.nest.x + 220;
  game.player.y = danger.nest.y;
  // 間隔前は湧かない
  for (let i = 0; i < 50; i++) hooks.update(0.1);
  check("nest: no spawn before the interval",
    a.dangerState().spawnedTotal === 0,
    `spawned=${a.dangerState().spawnedTotal}`);
  // 長く回し、湧いた敵を倒し続けても総数上限で止まる
  let maxAlive = 0;
  for (let i = 0; i < 4000; i++) {
    hooks.update(0.1);
    const alive = game.enemies.filter(e => e.efrNestSpawned && !e.dead);
    maxAlive = Math.max(maxAlive, alive.length);
    if (i % 120 === 119) for (const e of alive) e.dead = true;
  }
  check("nest: spawning is capped (alive and total)",
    maxAlive <= a.danger.nestAliveCap &&
    a.dangerState().spawnedTotal <= a.danger.nestTotalCap &&
    a.dangerState().spawnedTotal === a.danger.nestTotalCap,
    `maxAlive=${maxAlive} total=${a.dangerState().spawnedTotal}`);
}
{
  const game = stubGame(2718);
  const { api: a, hooks } = loadModule(game);
  a.zones();
  const danger = a.dangerState();
  game.player.x = danger.nest.x + 220;
  game.player.y = danger.nest.y;
  const hit = a.damageDangerObjectAt(danger.nest.x, danger.nest.y, 9999);
  check("nest: can be destroyed by damage",
    hit && a.dangerState().nest.destroyed);
  const loot = game.containers.find(c => c.id === "efr-danger-nest-loot");
  check("nest: destroyed nest drops normal loot, never a core",
    !!loot && !(loot.preloadedLoot || []).some(i => i.name.endsWith("核")) &&
    (loot.preloadedLoot || []).every(i => (i.rarity || 1) <= 3));
  for (let i = 0; i < 600; i++) hooks.update(0.1);
  check("nest: spawning stops after destruction",
    a.dangerState().spawnedTotal === 0);
  // 封鎖区画は個別に壊せる
  const seg = a.dangerState().blockade.segments[1];
  const segHit = a.damageDangerObjectSegment(
    seg.x - 30, seg.y + seg.h / 2, seg.x + seg.w + 30, seg.y + seg.h / 2, 9999);
  const after = a.dangerState().blockade.segments;
  check("blockade: a segment can be broken open, others remain",
    segHit && after[1].destroyed && !after[0].destroyed && !after[2].destroyed);
}

// ---- 警戒伝播 ----
{
  const game = stubGame(161);
  const { api: a, hooks } = loadModule(game);
  a.zones();
  const guards = game.enemies.filter(e => e.efrDangerGroup === "nest");
  guards[0].alerted = true;
  guards[0].alertConfidence = 1;
  guards[0].alertX = game.player.x;
  guards[0].alertY = game.player.y;
  for (let i = 0; i < 8; i++) hooks.update(0.1);
  check("danger: alert propagates within the nest group",
    guards.slice(1).every(e => e.alerted && e.detection >= 0.7),
    JSON.stringify(guards.map(e => [e.alerted, e.detection])));
}

// ---- 途中再開（HP・破壊・二重配置なし） ----
{
  const game = stubGame(999);
  const { api: a } = loadModule(game);
  a.zones();
  const danger = a.dangerState();
  a.damageDangerObjectAt(danger.nest.x, danger.nest.y, 100);
  const flags = a.snapshotFlags();
  const game2 = stubGame(999);
  const { api: a2 } = loadModule(game2);
  a2.restoreFlags(flags);
  a2.zones();
  const restored = a2.dangerState();
  check("danger: snapshot restores nest HP without duplicating guards",
    restored.nest.hp === danger.nest.hp - 100 &&
    game2.enemies.filter(e => e.efrDangerGroup).length === 0,
    `hp=${restored.nest.hp} enemies=${game2.enemies.length}`);
}

// ---- 環状配置時の核と中心コンテナ ----
{
  let found = null;
  for (let seed = 1; seed <= 400 && !found; seed++) {
    const game = stubGame(seed);
    const { api: a } = loadModule(game);
    const ring = a.zones().find(z => z.kind === "ring");
    if (ring) found = { game, a, ring, seed };
  }
  check("ring: a ring zone appears in sampled expeditions", !!found);
  if (found) {
    const { game, ring } = found;
    const centerContainer = game.containers.find(
      c => c.id === `efr-contamination-ring-center-${ring.type}`);
    check("ring: safe centre holds only a normal container",
      !!centerContainer && centerContainer.type === "隠しキャッシュ" &&
      centerContainer.outdoor === true &&
      !(centerContainer.preloadedLoot || []).some(i => i.name.endsWith("核")));
    const coreHolders = game.containers.filter(c =>
      (c.preloadedLoot || []).some(i => i.name.endsWith("核")));
    const ringCore = coreHolders.find(c =>
      Math.hypot(c.x - ring.corePoint.x, c.y - ring.corePoint.y) < 1);
    check("ring: core is on the ring at max concentration, not the centre",
      !!ringCore && ring.concentrationAt(ringCore.x, ringCore.y) > 0.99 &&
      Math.hypot(ringCore.x - ring.x, ringCore.y - ring.y) > ring.radius * 0.5);
  }
}

// ---- 接続（衝突・弾・魔法・近接） ----
{
  const gameJs = read("game.js");
  const expansion = read("efr_expansion.js");
  const magic = read("efr_magic.js");
  check("wiring: blocked() collides with danger objects",
    gameJs.includes("world.efrDangerObjects") &&
    gameJs.includes("obj.destroyed"));
  check("wiring: player projectiles and magic damage danger objects",
    expansion.includes("damageDangerObjectSegment") &&
    magic.includes("damageDangerObjectSegment"));
  check("wiring: melee damages danger objects",
    gameJs.includes("damageDangerObjectInArc"));
}

console.log(`contamination_danger: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
