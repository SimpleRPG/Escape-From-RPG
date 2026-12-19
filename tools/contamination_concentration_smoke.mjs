#!/usr/bin/env node
// Contamination concentration smoke (2026-12-19, §21.2実装順序2):
// 濃度連動（効果倍率・散布・変異率）と中心報酬（汚染3種専用の核）を固定する。
// - 効果倍率: 濃度0で0、0.3で0.5、0.5で1.0、0.7以上で1.5（連続・単調）
// - 散布下限: 0.3で半分、中心（活発日 0.55→0.70）
// - 核3種（毒性核・エネルギー核・変異核）は各区域中心のコンテナ/巣に
//   1つだけ。通常Lootプール・死体・汚染嵐・補給ポッド・NPC市場には出ない。
//   プレイヤーの市場出品は可（出品制限に核を入れない）。
import { readFileSync, existsSync } from "node:fs";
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
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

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
    player: { x: 60, y: 400, hp: 1000 },
    enemies: [], containers: [],
    save: { equipment: {} },
    damages: [],
    applyDamage(target, amount) { this.damages.push(amount); target.hp -= amount; },
    logMessage() {}
  };
}
function loadModule(game, garden, extra = {}) {
  const window = { EFRGame: game, EFRHooks: {}, EFRGarden: garden, ...extra };
  const context = vm.createContext({ window, performance, console });
  vm.runInContext(source, context);
  return { api: window.EFRContamination, hooks: window.EFRHooks, window };
}

// 核の点（濃度最大点）から外へ辿り、目標濃度になる点を探す。
// 型（塊状・帯状・環状）によらず使える。
function pointAtConcentration(zone, target) {
  const core = zone.corePoint;
  if (target >= 1) return core;
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2;
    let prevDist = 0;
    let prevConc = zone.concentrationAt(core.x, core.y);
    for (let d = 2; d <= zone.maxRadius * 2; d += 2) {
      const x = core.x + Math.cos(angle) * d;
      const y = core.y + Math.sin(angle) * d;
      const conc = zone.concentrationAt(x, y);
      if (prevConc > target && conc <= target) {
        let lo = prevDist, hi = d;
        for (let k = 0; k < 40; k++) {
          const mid = (lo + hi) / 2;
          const c = zone.concentrationAt(
            core.x + Math.cos(angle) * mid,
            core.y + Math.sin(angle) * mid);
          if (c > target) lo = mid; else hi = mid;
        }
        const dist = (lo + hi) / 2;
        return {
          x: core.x + Math.cos(angle) * dist,
          y: core.y + Math.sin(angle) * dist
        };
      }
      prevDist = d;
      prevConc = conc;
    }
  }
  return core;
}

// ---- 濃度→効果倍率の式 ----
const { api } = loadModule(null, null);
const mult = api.concentrationMultiplier;
check("concentrationMultiplier is exposed", typeof mult === "function");
if (typeof mult === "function") {
  check("multiplier anchors 0->0, 0.3->0.5, 0.5->1.0, 0.7->1.5, 1->1.5",
    near(mult(0), 0) && near(mult(0.3), 0.5) && near(mult(0.5), 1.0) &&
    near(mult(0.7), 1.5) && near(mult(1), 1.5),
    [0, 0.3, 0.5, 0.7, 1].map(c => mult(c)).join(","));
  let mono = true, cont = true, prev = mult(0);
  for (let i = 1; i <= 1000; i++) {
    const v = mult(i / 1000);
    if (v < prev - 1e-12) mono = false;
    if (Math.abs(v - prev) > 0.01) cont = false;
    prev = v;
  }
  check("multiplier is monotonic and continuous (no jumps)", mono && cont);
  check("outer region (c<0.3) is at most half effect", mult(0.29) <= 0.5);
}
const spreadMult = api.spreadMultiplier;
check("spreadMultiplier is exposed", typeof spreadMult === "function");
if (typeof spreadMult === "function") {
  check("spread anchors 0.3->0.5, centre active floor 0.55->0.70",
    near(spreadMult(0.3), 0.5) && near(0.55 * spreadMult(0.7), 0.70, 1e-9) &&
    near(spreadMult(1), spreadMult(0.7)));
}
const mutChance = api.mutationChancePerSecond;
check("mutationChancePerSecond is exposed", typeof mutChance === "function");
if (typeof mutChance === "function") {
  check("mutation chance rises with concentration (centre > mid > edge)",
    mutChance(1) > mutChance(0.7) && mutChance(0.7) > mutChance(0.3) &&
    mutChance(0.3) > mutChance(0) && mutChance(1) <= 1);
}

// ---- 中心核の配置（3区域・各1つ・濃度0.7以上） ----
const CORE_BY_TYPE = { toxic: "毒性核", energy: "エネルギー核", biological: "変異核" };
check("centerCoreNames maps each zone type to its core",
  JSON.stringify(api.centerCoreNames || {}) === JSON.stringify(CORE_BY_TYPE),
  JSON.stringify(api.centerCoreNames));
for (const seed of [11, 222, 3333]) {
  const game = stubGame(seed);
  const { api: a } = loadModule(game, null);
  const zones = a.zones();
  let ok = zones.length === 3;
  const seen = [];
  for (const z of zones) {
    const coreName = CORE_BY_TYPE[z.type];
    const holders = game.containers.filter(c =>
      (c.preloadedLoot || []).some(i => i.name === coreName));
    if (holders.length !== 1) { ok = false; continue; }
    const holder = holders[0];
    const cores = holder.preloadedLoot.filter(i => i.name === coreName);
    if (cores.length !== 1) ok = false;
    if (z.concentrationAt(holder.x, holder.y) < 0.7) ok = false;
    const core = cores[0];
    if (!(core.kind === "material" && core.rarity === 5 &&
      core.weight === 8 && core.gridW === 3 && core.gridH === 3)) ok = false;
    seen.push(coreName);
  }
  // 他区域の核が混ざっていないこと
  const allCores = game.containers.flatMap(c => c.preloadedLoot || [])
    .filter(i => Object.values(CORE_BY_TYPE).includes(i.name));
  if (allCores.length !== 3) ok = false;
  check(`seed ${seed}: exactly one centre core per zone at concentration>=0.7`,
    ok, `cores=${allCores.map(i => i.name).join(",")}`);
}

// ---- 毒ダメージの濃度連動（実update経由） ----
function toxicDamageAt(concentrationTarget, garden) {
  const game = stubGame(4242);
  const { api: a, hooks } = loadModule(game, garden);
  const zone = a.zones().find(z => z.type === "toxic");
  const point = pointAtConcentration(zone, concentrationTarget);
  game.player.x = point.x;
  game.player.y = point.y;
  for (let i = 0; i < 15; i++) hooks.update(0.1);
  return game.damages;
}
check("toxic centre damage is 1.5x base (4->6 per 1.5s)",
  JSON.stringify(toxicDamageAt(1, null)) === "[6]",
  JSON.stringify(toxicDamageAt(1, null)));
check("toxic active centre damage is 6->9 per 1.5s",
  JSON.stringify(toxicDamageAt(1, { dayState: () => ({ id: "toxic" }) })) === "[9]");
check("toxic damage at concentration 0.3 is half base (4->2)",
  JSON.stringify(toxicDamageAt(0.3, null)) === "[2]",
  JSON.stringify(toxicDamageAt(0.3, null)));
check("toxic damage near edge (c=0.05) rounds to 0, no jump at boundary",
  toxicDamageAt(0.05, null).length === 0,
  JSON.stringify(toxicDamageAt(0.05, null)));

// ---- エネルギー散布下限の濃度連動 ----
function energySpreadAt(concentrationTarget, garden) {
  const game = stubGame(4242);
  const aim = { spreadState: 0, accuracy: 1 };
  const { api: a, hooks } = loadModule(game, garden, { EFRCombat: { aim } });
  const zone = a.zones().find(z => z.type === "energy");
  const point = pointAtConcentration(zone, concentrationTarget);
  game.player.x = point.x;
  game.player.y = point.y;
  hooks.update(0.1);
  return aim.spreadState;
}
check("energy spread floor at active centre is 0.70",
  near(energySpreadAt(1, { dayState: () => ({ id: "energy" }) }), 0.70, 1e-9),
  String(energySpreadAt(1, { dayState: () => ({ id: "energy" }) })));
check("energy spread floor at concentration 0.3 is half of base",
  near(energySpreadAt(0.3, null), 0.38 * 0.5, 1e-6),
  String(energySpreadAt(0.3, null)));

// ---- HUD用API: 現在濃度 ----
{
  const game = stubGame(99);
  const { api: a, hooks } = loadModule(game, null);
  const zone = a.zones().find(z => z.type === "toxic");
  game.player.x = zone.corePoint.x; game.player.y = zone.corePoint.y;
  hooks.update(0.1);
  const centre = a.playerConcentration?.();
  game.player.x = 60; game.player.y = 400;
  hooks.update(0.1);
  const outside = a.playerConcentration?.();
  check("playerConcentration is 1 at core point and 0 outside",
    centre === 1 && outside === 0, `centre=${centre} outside=${outside}`);
}

// ---- 変異率: 中心の敵の方が縁より変異しやすい（実update経由） ----
{
  const game = stubGame(777);
  const { api: a, hooks } = loadModule(game, null);
  const zone = a.zones().find(z => z.type === "biological");
  const mk = (x, y) => ({
    x, y, hp: 100, maxHp: 100, speed: 45, dead: false
  });
  const centreEnemies = [], edgeEnemies = [];
  for (let i = 0; i < 200; i++) {
    centreEnemies.push(mk(zone.corePoint.x, zone.corePoint.y));
  }
  // 縁（濃度~0.05）の点
  const edge = pointAtConcentration(zone, 0.05);
  for (let i = 0; i < 200; i++) edgeEnemies.push(mk(edge.x, edge.y));
  game.enemies = [...centreEnemies, ...edgeEnemies];
  for (let i = 0; i < 10; i++) hooks.update(0.1); // 1秒
  const centreMut = centreEnemies.filter(e => e.efrContaminationMutant).length;
  const edgeMut = edgeEnemies.filter(e => e.efrContaminationMutant).length;
  check("enemies at centre mutate far more than at edge within 1s",
    centreMut > 60 && edgeMut < centreMut / 3,
    `centre=${centreMut}/200 edge=${edgeMut}/200`);
}

// ---- 核が通常経路に出ないこと ----
{
  // 死体ボーナス・汚染嵐抽選: 何度回しても核が出ない
  const catalog = {
    materialLootPool: () => ["試薬", "強化素材"],
    materialRarity: () => 4
  };
  const { api: a } = loadModule(null, null,
    { EFRContentExpansion: { catalog } });
  let corpseCore = 0, stormCore = 0;
  for (let i = 0; i < 300; i++) {
    const corpse = { efrContaminationMutant: true, loot: [] };
    a.decorateCorpse(corpse);
    if (corpse.loot.some(item => item.name.endsWith("核"))) corpseCore++;
    const item = a.rollContaminationItem();
    if (item?.name?.endsWith("核")) stormCore++;
  }
  check("mutant corpse bonus never drops a core", corpseCore === 0, `hits=${corpseCore}`);
  check("contamination storm roll never gives a core", stormCore === 0, `hits=${stormCore}`);
}
const expansion = read("efr_expansion.js");
const lootPoolBlock = expansion.slice(expansion.indexOf("materialLootPool(){"));
check("cores are excluded from the normal material loot pool",
  /farmCraftOnly=new Set\(\[[\s\S]*?"毒性核"[\s\S]*?"エネルギー核"[\s\S]*?"変異核"/.test(lootPoolBlock));
check("new cores registered as rarity 5 materials",
  expansion.includes('"毒性核":5') && expansion.includes('"エネルギー核":5') &&
  expansion.includes('"毒性核","エネルギー核","変異核"'));
const events = read("efr_events.js");
check("supply pod does not drop a core", !events.includes('"変異核"') &&
  !events.includes('"毒性核"') && !events.includes('"エネルギー核"'));
const market = read("efr_market.js");
check("NPC market pool comes from loot pool (no cores) and player listing has no core ban",
  market.includes("catalog?.materialLootPool?.()") &&
  !/listPlayerItem[\s\S]{0,600}核/.test(market));

// ---- アイテム定義（格・重量・アイコン） ----
const gameJs = read("game.js");
check("new cores match mutant core footprint and weight in spec tables",
  gameJs.includes('"毒性核":[3,4]') && gameJs.includes('"エネルギー核":[3,4]') &&
  /"変異核":8,"毒性核":8,"エネルギー核":8/.test(gameJs));
check("new cores have dedicated icons (not generic fallback)",
  gameJs.includes('"毒性核":"toxicCore"') &&
  gameJs.includes('"エネルギー核":"energyCore"') &&
  existsSync(join(ROOT, "assets/items/svg/icon/toxicCore.svg")) &&
  existsSync(join(ROOT, "assets/items/svg/icon/energyCore.svg")) &&
  read("assets/items/svg/icon/toxicCore.svg") !==
    read("assets/items/svg/icon/energyCore.svg"));

// ---- HUD濃度メーター ----
check("HUD shows a concentration meter chip only inside a zone",
  gameJs.includes("playerConcentration") && gameJs.includes("concFill") &&
  read("style.css").includes(".concTrack"));

console.log(`contamination_concentration: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
