#!/usr/bin/env node
// 上位量産レシピ（2026-12-19きりあ提案）: 通常レシピの材料1種を
// 対応する核1個に置き換えると完成数が5倍になる。核の本命は
// 恒常用途で、これは余った核の出口。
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

const mat = (name, amount) => ({
  name, kind: "material", amount, weight: amount * 0.5, slots: 1
});

function makeWorld({ stash = [] } = {}) {
  const game = {
    save: {
      stash,
      currency: 10000,
      equipment: { relic: null },
      research: { available: {}, unlocked: {} },
      base: {
        level: 5, xp: 0,
        facilities: { alchemy: 5, medical: 5 },
        garden: {
          completedExpeditions: 10,
          objects: [
            { type: "facility", facilityKey: "alchemy" },
            { type: "facility", facilityKey: "medical" }
          ]
        }
      },
      warehouse: { level: 10, cases: [] }
    },
    player: { loot: [] },
    logMessage() {},
    persist() {},
    renderInventory() {},
    renderBase() {}
  };
  const ingredientNames = [...new Set(
    [...read("efr_base_integration.js").matchAll(/"([^"]+)"/g)]
      .map(m => m[1])
  )];
  const sandbox = {
    window: {
      EFRGame: game,
      EFRContentExpansion: {
        catalog: { materials: ingredientNames, intermediateMaterials: [] }
      },
      EFRSpecTables: { PRODUCE_QUALITIES: ["normal"], ARMOR_SLOTS: ["head", "chest", "legs"] }
    },
    console,
    setInterval: () => 0,
    setTimeout: () => 0
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(read("efr_options.js"), sandbox);
  vm.runInContext(read("efr_relic.js"), sandbox);
  vm.runInContext(read("efr_garden.js"), sandbox);
  vm.runInContext(read("efr_base_integration.js"), sandbox);
  // 施設配置は庭の初期化で上書きされうるので、読み込み後に固定する。
  game.save.base.garden.objects = [
    { type: "facility", facilityKey: "alchemy" },
    { type: "facility", facilityKey: "medical" }
  ];
  game.save.base.facilities = { alchemy: 5, medical: 5 };
  const recipes = sandbox.window.EFRContentExpansion.__recipes || [];
  // 研究対象の上位量産（高性能医療キット）は研究済みにしておく。
  for (const r of recipes) {
    if (r.coreMassProduction) game.save.research.unlocked[r.id] = true;
  }
  return { game, core: sandbox.window.EFRBaseCore, recipes };
}

// --- 表の整合: 6件、核3種×2、置換対応、施設Lvは通常+1 ---
{
  const { core, recipes } = makeWorld();
  const spec = core.coreMassRecipeSpec;
  check("output count is 5", spec.outputCount === 5);
  check("6 mass recipes", spec.recipes.length === 6,
    `count=${spec.recipes.length}`);
  for (const coreName of ["毒性核", "エネルギー核", "変異核"]) {
    check(`${coreName} has 2 recipes`,
      spec.recipes.filter(s => s.coreName === coreName).length === 2);
  }
  for (const s of spec.recipes) {
    const base = recipes.find(r => r.name === s.baseName);
    const mass = recipes.find(r => r.name === s.name);
    check(`${s.name}: base and mass exist`, Boolean(base && mass));
    if (!base || !mass) continue;
    check(`${s.name}: facility level = base + 1`,
      mass.facility === base.facility && mass.level === base.level + 1,
      `${mass.facility} Lv.${mass.level} vs ${base.facility} Lv.${base.level}`);
    check(`${s.name}: replaced material was in base cost`,
      Number(base.cost[s.replacedMaterial]) > 0);
    check(`${s.name}: mass cost has core x1 and no replaced material`,
      mass.cost[s.coreName] === 1 && !(s.replacedMaterial in mass.cost),
      JSON.stringify(mass.cost));
    // 置換材料と核・進行素材を除けば、残り材料は通常レシピと同量。
    const restOk = Object.entries(s.cost)
      .filter(([n]) => n !== s.coreName)
      .every(([n, c]) => base.cost[n] === c);
    check(`${s.name}: other materials unchanged`, restOk,
      JSON.stringify({ mass: s.cost, base: base.cost }));
    const made = mass.make();
    check(`${s.name}: makes 5 of ${s.baseName}`,
      made.name === s.baseName && made.amount === 5,
      JSON.stringify({ name: made.name, amount: made.amount }));
    check(`${s.name}: output quantity recorded`,
      mass.output?.quantity === 5 && mass.output?.name === s.baseName);
  }
}

// --- 実クラフト: 核を消費して5個スタックが倉庫に入る ---
{
  const { game, core } = makeWorld({
    stash: [mat("化学薬品", 1), mat("毒性核", 1)]
  });
  check("enqueue mass recipe",
    core.enqueueCraft("耐毒の薬（上位量産）", 1) === true);
  core.advanceCrafting(24);
  const item = game.save.stash.find(i => i.name === "耐毒の薬");
  check("5 antidotes in stash as one stack",
    Boolean(item) && item.amount === 5,
    JSON.stringify(game.save.stash.map(i => [i.name, i.amount])));
  check("core consumed",
    !game.save.stash.some(i => i.name === "毒性核"));
  check("queue empty after completion",
    core.craftingQueue().length === 0);
}

// --- 核が無いと作れない（通常材料だけでは代替にならない） ---
{
  const { core } = makeWorld({
    stash: [mat("化学薬品", 5), mat("山菜", 10)]
  });
  check("cannot craft mass recipe without core",
    core.enqueueCraft("耐毒の薬（上位量産）", 1) === false);
  check("normal recipe still craftable",
    core.enqueueCraft("耐毒の薬", 1) === true);
}

// --- 医療系: 進行素材込みでも完成し、回復薬スタックになる ---
{
  const { game, core } = makeWorld({
    stash: [
      mat("布", 2), mat("医療素材", 3), mat("接着剤", 2),
      mat("医療キット素材", 1), mat("変異核", 1)
    ]
  });
  check("enqueue medical mass recipe",
    core.enqueueCraft("高性能医療キット（上位量産）", 1) === true);
  core.advanceCrafting(24);
  const item = game.save.stash.find(i => i.name === "高性能医療キット");
  check("5 medical kits in stash",
    Boolean(item) && item.amount === 5 && item.kind === "heal",
    JSON.stringify(game.save.stash.map(i => [i.name, i.amount])));
}

// --- UI配線: 上位量産チップと完成品アイコン、スタック消費 ---
{
  const hub = read("efr_hub.js");
  check("hub shows mass production chip",
    hub.includes("上位量産 ×") && hub.includes("coreMassProduction"));
  check("hub icon uses output name",
    hub.includes("r?.output?.name"));
  const gameJs = read("game.js");
  check("heal stack consumed one by one",
    gameJs.includes('isPotionItem(item)||item.kind==="heal"||item.kind==="mpRestore"'));
  check("throwable stack consumed one by one",
    gameJs.includes('item.kind==="throwable"&&amount>1'));
}

console.log(`\n${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
