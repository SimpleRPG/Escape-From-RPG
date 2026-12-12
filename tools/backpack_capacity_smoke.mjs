#!/usr/bin/env node
// Backpack capacity smoke: total carry cells are pocket base + backpack
// capacity + bonuses. A common small backpack therefore shows 29 total
// cells (9 + 20), even though the backpack item itself says capacity 20.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const game = read("game.js");
const raidInventory = read("efr_raid_inventory.js");
const index = read("index.html");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

const slice = (start, end) => {
  const i = game.indexOf(start);
  const j = game.indexOf(end, i);
  if (i < 0 || j < 0) throw new Error(`slice not found: ${start}`);
  return game.slice(i, j);
};

const state = {
  exploration: 0,
  classBonus: 0,
  wheelBonus: 0,
  petBonus: 0,
  armorBonus: 0,
};

const sandbox = {
  console,
  window: {
    EFRMagic: {
      applyClassPlayerBonuses(target) {
        target.classBonus = {
          backpackCapacityBonus: state.classBonus,
        };
      },
    },
    EFREquipmentOptions: {
      statBonuses: () => ({ bagBonus: state.armorBonus }),
    },
  },
  save: {
    player: {
      classId: "fisher",
      skills: { exploration: 0 },
    },
    equipment: {},
  },
  player: { petCarryBonus: 0, loot: [] },
  cloneItem: item => ({ ...item }),
  jobWheelEffects: () => ({
    backpackCapacityBonus: state.wheelBonus,
  }),
};
vm.createContext(sandbox);

const code = [
  "const EFR_POCKET_GRID_COLUMNS=3;",
  "const isBackpackItem=item=>item?.kind==='backpack';",
  slice("function backpackGridColumnsForCapacity", "function backpackRarityName"),
  slice("const WEAPON_RARITY_MULTIPLIERS=", "function isWeaponItem"),
  slice("function backpackRarityMultiplier", "function backpackProgressionCapacity"),
  slice("function backpackProgressionCapacity", "function applyBackpackProgression"),
  slice("function applyBackpackProgression", "// 防具の防護レベル"),
  slice("const BACKPACK_GRID_MASKS=", "\n\n\n["),
  slice("function backpackCapacityParts", "function refreshBackpackCapacity"),
  slice("function backpackGridCols", "function carryGridColumnsFor"),
  slice("function gridShapeBuild", "/* 形状の区画"),
  slice("function gridShapeIsValid", "/* 形状を target"),
  slice("function extendGridShape", "function backpackMaskData"),
  slice("function backpackMaskData", "function rectGridShape"),
  slice("function rectGridShape", "const INVENTORY_GRID_SPECS"),
  `
    globalThis.__capacity = {
      backpackCapacityForItem,
      backpackCapacityBreakdown,
      backpackCarryShape,
    };
  `,
].join("\n");
vm.runInContext(code, sandbox);
const C = sandbox.__capacity;

const smallCommon = () => ({
  name: "小型バックパック",
  kind: "backpack",
  slotType: "backpack",
  baseCapacity: 20,
  capacity: 20,
  rarity: 1,
  slots: 4,
});

function setBonuses(next) {
  Object.assign(state, {
    exploration: 0,
    classBonus: 0,
    wheelBonus: 0,
    petBonus: 0,
    armorBonus: 0,
    ...next,
  });
  sandbox.save.player.skills.exploration = state.exploration;
  sandbox.player.petCarryBonus = state.petBonus;
}

// Screenshot case: Lv1 fisher, common small backpack, no bonuses.
setBonuses({});
{
  const item = smallCommon();
  const breakdown = C.backpackCapacityBreakdown(item);
  check("small common backpack capacity is 20",
    breakdown.backpack === 20, JSON.stringify(breakdown));
  check("pocket base is 9", breakdown.base === 9);
  check("no bonuses in screenshot case", breakdown.bonus === 0);
  check("total carry capacity is 9 + 20 = 29",
    breakdown.target === 29 && breakdown.total === 29,
    JSON.stringify(breakdown));
  check("shape cell count matches displayed total",
    C.backpackCarryShape(item).count === breakdown.total);
  check("capacity-for-item matches pre-armor target",
    C.backpackCapacityForItem(item) === 29);
}

// No backpack: pocket only.
{
  const breakdown = C.backpackCapacityBreakdown(null);
  check("no backpack leaves pocket 9",
    breakdown.base === 9 &&
    breakdown.backpack === 0 &&
    breakdown.total === 9,
    JSON.stringify(breakdown));
}

// Every bonus source is included once.
setBonuses({
  exploration: 2,
  classBonus: 1,
  wheelBonus: 1,
  petBonus: 1,
  armorBonus: 2,
});
{
  const breakdown = C.backpackCapacityBreakdown(smallCommon());
  check("skill/class/wheel/pet/armor bonuses are itemized",
    breakdown.skillBonus === 2 &&
    breakdown.classBonus === 1 &&
    breakdown.wheelBonus === 1 &&
    breakdown.petBonus === 1 &&
    breakdown.armorBonus === 2 &&
    breakdown.bonus === 7,
    JSON.stringify(breakdown));
  check("bonus target is 9 + 20 + 7 = 36",
    breakdown.target === 36, JSON.stringify(breakdown));
  check("breakdown sums to shape total",
    breakdown.base + breakdown.backpack + breakdown.bonus +
      breakdown.shapeAdjustment === breakdown.total,
    JSON.stringify(breakdown));
}

// Armor storage alone: target 31, shape rounds to a valid 32-cell pocket.
setBonuses({ armorBonus: 2 });
{
  const breakdown = C.backpackCapacityBreakdown(smallCommon());
  check("armor storage bonus enters shape target",
    breakdown.target === 31, JSON.stringify(breakdown));
  check("shape adjustment is exposed instead of hidden",
    breakdown.total === 32 && breakdown.shapeAdjustment === 1,
    JSON.stringify(breakdown));
}

// Display wiring: detail chip and bag header expose the same breakdown.
check("backpack detail shows carry breakdown",
  game.includes('"・携行"+breakdown.total') &&
  game.includes('"+バッグ"+breakdown.backpack'));
check("bag header title/aria shows capacity breakdown",
  raidInventory.includes("backpackCapacityBreakdown") &&
  raidInventory.includes("容量内訳: 基礎") &&
  raidInventory.includes('bagCount.setAttribute("aria-label",label)'));
check("breakdown is exported through EFRGame",
  game.includes("backpackCapacityBreakdown,"));

for (const asset of ["game.js", "efr_raid_inventory.js"]) {
  const m = index.match(
    new RegExp(asset.replace(".", "\\.") + "\\?v=(\\d{8})-\\d+")
  );
  check(`${asset} version is 20261212 or later`,
    Boolean(m) && m[1] >= "20261212", m ? m[0] : "no version");
}

console.log(`\nbackpack_capacity_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
