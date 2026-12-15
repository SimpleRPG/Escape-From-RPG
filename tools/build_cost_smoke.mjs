#!/usr/bin/env node
// Build cost smoke: base material payments count warehouse + inventory,
// and a failed tap-to-build leaves no lingering build intent.
//
// 2026-12-16 (Kiria): build cost only looked at the warehouse, so a
// build failed while materials sat in the inventory; after moving them
// to the warehouse the building appeared without pressing build again
// (the facility selection lingered and a later empty-cell tap built it).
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

const mat = (name, amount) => ({ name, kind: "material", amount, weight: amount * 0.5, rarity: 1 });
const countIn = (items, name) => items
  .filter(i => i?.name === name)
  .reduce((s, i) => s + Math.max(1, Number(i.amount || 1)), 0);

function makeWorld({ stash = [], loot = [] } = {}) {
  const game = {
    save: {
      stash,
      currency: 10000,
      base: { level: 5, xp: 0, facilities: {}, garden: null },
      warehouse: { level: 1, cases: [] },
    },
    player: { loot },
    logMessage() {},
    persist() {},
    renderInventory() {},
    renderBase() {},
  };
  // Recipe-ingredient validation only needs membership; feed every
  // "name":count key in the integration source as the catalog.
  const ingredientNames = [...new Set(
    [...read("efr_base_integration.js").matchAll(/"([^"]+)"/g)]
      .map(m => m[1])
  )];
  const sandbox = {
    window: {
      EFRGame: game,
      EFRContentExpansion: {
        catalog: { materials: ingredientNames, intermediateMaterials: [] },
      },
      EFRSpecTables: { PRODUCE_QUALITIES: ["normal"] },
    },
    console,
    setInterval: () => 0,
    setTimeout: () => 0,
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(read("efr_garden.js"), sandbox);
  vm.runInContext(read("efr_base_integration.js"), sandbox);
  return { game, core: sandbox.window.EFRBaseCore, garden: sandbox.window.EFRGarden };
}

// --- materialCount / consumeMaterials see warehouse + inventory ---
{
  const { game, core } = makeWorld({
    stash: [mat("木材", 1)],
    loot: [mat("木材", 2), mat("鉄くず", 1)],
  });
  check("materialCount sums warehouse + inventory",
    core.materialCount("木材") === 3 && core.materialCount("鉄くず") === 1,
    `wood=${core.materialCount("木材")}`);
  check("consumeMaterials pays mixed warehouse + inventory",
    core.consumeMaterials({ "木材": 2, "鉄くず": 1 }) === true &&
    countIn(game.save.stash, "木材") === 0 &&
    countIn(game.player.loot, "木材") === 1 &&
    countIn(game.player.loot, "鉄くず") === 0,
    JSON.stringify({ stash: game.save.stash, loot: game.player.loot }));
  check("insufficient consumeMaterials consumes nothing",
    core.consumeMaterials({ "木材": 5 }) === false &&
    countIn(game.player.loot, "木材") === 1);
}

// --- buildFacility pays from inventory when warehouse is short ---
{
  const { game, core, garden } = makeWorld({
    stash: [mat("木材", 1)],
    loot: [mat("木材", 1), mat("鉄くず", 1)],
  });
  garden.ensureBase();
  // workbench build cost: 木材2 + 鉄くず1
  check("build succeeds with inventory covering the shortfall",
    core.buildFacility("workbench", 0, 0) === true &&
    countIn(game.save.stash, "木材") === 0 &&
    countIn(game.player.loot, "木材") === 0 &&
    countIn(game.player.loot, "鉄くず") === 0,
    JSON.stringify({ stash: game.save.stash, loot: game.player.loot }));
}

// --- insufficient build: nothing built, nothing consumed, no intent left ---
{
  const { game, core, garden } = makeWorld({
    stash: [mat("木材", 1)],
    loot: [],
  });
  garden.ensureBase();
  garden.selectEmptyCell(0, 0);
  garden.selectFacility("workbench"); // tap-to-build, insufficient
  const objects = game.save.base.garden.objects;
  check("insufficient tap-to-build builds nothing and consumes nothing",
    objects.length === 0 && countIn(game.save.stash, "木材") === 1,
    JSON.stringify(objects));
  check("failed build clears the facility selection (no lingering intent)",
    garden.selectedFacilityKey === null,
    String(garden.selectedFacilityKey));
  // Materials arrive in the warehouse afterwards: that alone, and a
  // later empty-cell tap, must not build anything.
  game.save.stash.push(mat("木材", 1), mat("鉄くず", 1));
  garden.selectEmptyCell(1, 0);
  check("material arrival + empty-cell tap builds nothing",
    objects.length === 0, JSON.stringify(objects));
  // Explicit press with payable cost builds.
  garden.selectFacility("workbench");
  check("explicit build press with payable cost builds",
    objects.length === 1 && objects[0].facilityKey === "workbench",
    JSON.stringify(objects));
}

// --- facility upgrade also pays from inventory ---
{
  const { game, core, garden } = makeWorld({
    stash: [mat("木材", 2), mat("鉄くず", 1)],
    loot: [],
  });
  garden.ensureBase();
  core.buildFacility("workbench", 0, 0);
  // Lv2 cost starts with 鉄くず4; put everything in inventory only.
  const cost = core.facilityCost("workbench");
  game.player.loot = Object.entries(cost).map(([n, c]) => mat(n, c));
  check("facility upgrade pays from inventory",
    core.upgradeFacility("workbench") === true &&
    core.facilityLevel("workbench") === 2 &&
    game.player.loot.every(i => countIn(game.player.loot, i.name) === 0),
    JSON.stringify(game.player.loot));
}

console.log(`\n${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
