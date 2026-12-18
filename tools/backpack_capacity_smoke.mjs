#!/usr/bin/env node
// Backpack capacity smoke: the pocket base (9) is valid only with no
// backpack equipped (2026-12-13, Kiria correction). With a backpack,
// total carry cells are backpack capacity + bonuses only, so a common
// small backpack shows exactly its stated 20 cells.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const game = read("game.js");
const raidInventory = read("efr_raid_inventory.js");
const style = read("style.css");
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
  slice("function gridShapeBuild", "function gridShapeIsValid"),
  slice("function gridShapeIsValid", "/* 形状を target"),
  slice("function extendGridShape", "function backpackMaskData"),
  slice("function backpackMaskData", "function rectGridShape"),
  slice("function rectGridShape", "const INVENTORY_GRID_SPECS"),
  `
    globalThis.__capacity = {
      backpackCapacityForItem,
      backpackCapacityBreakdown,
      backpackCarryShape,
      BACKPACK_GRID_MASKS,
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
  check("small common backpack capacity is 12",
    breakdown.backpack === 12, JSON.stringify(breakdown));
  check("pocket base is disabled while a backpack is equipped",
    breakdown.base === 0, JSON.stringify(breakdown));
  check("no bonuses in screenshot case", breakdown.bonus === 0);
  check("total carry capacity is backpack-only 12",
    breakdown.target === 12 && breakdown.total === 12,
    JSON.stringify(breakdown));
  check("shape cell count matches displayed total",
    C.backpackCarryShape(item).count === breakdown.total);
  check("capacity-for-item matches pre-armor target",
    C.backpackCapacityForItem(item) === 12);
}

// No backpack: pocket only.
{
  const breakdown = C.backpackCapacityBreakdown(null);
  check("no backpack leaves pocket 6",
    breakdown.base === 6 &&
    breakdown.backpack === 0 &&
    breakdown.total === 6,
    JSON.stringify(breakdown));
}

// equippedBackpack() dummy ("バックパックなし") counts as no backpack:
// pocket 6 stays, and is not treated as an equipped bag.
{
  const dummy = {
    name: "バックパックなし", baseCapacity: 0, capacity: 0,
    kind: "backpack", slotType: "backpack", slots: 0, rarity: 1,
  };
  const breakdown = C.backpackCapacityBreakdown(dummy);
  check("no-backpack dummy keeps pocket 6",
    breakdown.base === 6 && breakdown.total === 6,
    JSON.stringify(breakdown));
  check("no-backpack dummy shape is pocket 3x2 = 6",
    C.backpackCarryShape(dummy).count === 6);
}

// Existing saves: capacity drops by 9, so the one-time repack migration
// must re-run (v6) and spill overflow to the stash instead of deleting.
check("save migration re-runs for pocket-base removal (v6)",
  game.includes("bagGridMaskVersion||0)>=6") &&
  game.includes("save.bagGridMaskVersion=6;") &&
  game.includes("倉庫へ") &&
  game.includes("gridOverflow=true"));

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
  check("bonus target is 12 + 7 = 19 (no pocket base)",
    breakdown.target === 19, JSON.stringify(breakdown));
  check("breakdown sums to shape total",
    breakdown.base + breakdown.backpack + breakdown.bonus +
      breakdown.shapeAdjustment === breakdown.total,
    JSON.stringify(breakdown));
}

// Armor storage alone: target 14, shape is exactly 14 cells
// (2026-12-13: no gap row / bottom-pocket band / shape rounding).
setBonuses({ armorBonus: 2 });
{
  const breakdown = C.backpackCapacityBreakdown(smallCommon());
  check("armor storage bonus enters shape target",
    breakdown.target === 14, JSON.stringify(breakdown));
  check("shape count equals capacity exactly, no adjustment",
    breakdown.total === 14 && breakdown.shapeAdjustment === 0,
    JSON.stringify(breakdown));
}

// Carry grid shape, enumerated over every mask bag x rarity x bonus:
// exactly capacity cells, row-major rectangle, no empty (gap) row,
// final row is only the capacity remainder. A new mask/bonus shape
// that breaks uniformity fails here by name.
{
  const uniform = (shape, cols, count) =>
    shape.cols === cols &&
    shape.count === count &&
    shape.rows === Math.ceil(count / cols) &&
    [...shape.cells].sort((a, b) => a - b)
      .every((idx, i) => idx === i);
  let bad = [];
  for (const [name, mask] of Object.entries(C.BACKPACK_GRID_MASKS)) {
    for (let rarity = 1; rarity <= 5; rarity++) {
      for (const armorBonus of [0, 1, 2, 5]) {
        setBonuses({ armorBonus });
        const item = {
          name, kind: "backpack", slotType: "backpack",
          baseCapacity: mask.caps[0], capacity: mask.caps[0],
          rarity, slots: 4,
        };
        const shape = C.backpackCarryShape(item);
        const want = Math.max(1, Math.round(mask.caps[rarity - 1] * 0.6)) + armorBonus;
        if (!uniform(shape, mask.cols, want))
          bad.push(`${name} r${rarity} +${armorBonus}: ` +
            `${shape.cols}x${shape.rows}=${shape.count} want ${want}`);
      }
    }
  }
  check("every carry shape is an exact-capacity rectangle, no gap row",
    bad.length === 0, bad.slice(0, 5).join("; "));

  setBonuses({});
  const pocket = C.backpackCarryShape(null);
  check("no backpack shape is pocket 3x2 = 6",
    uniform(pocket, 3, 6), JSON.stringify({ ...pocket, cells: [...pocket.cells] }));
  const unregistered = C.backpackCarryShape({
    name: "未登録バッグ", kind: "backpack", slotType: "backpack",
    baseCapacity: 10, capacity: 10, rarity: 1, gridCols: 4, slots: 4,
  });
  check("unregistered bag shape is exact rectangle at its columns",
    uniform(unregistered, 4, 6),
    JSON.stringify({ ...unregistered, cells: [...unregistered.cells] }));
  // Screenshot case shape: small bag = 5 cols, 20 cells, 4 rows
  // (pocket base disabled, so not 29 cells / 6 rows).
  const small = C.backpackCarryShape(smallCommon());
  check("small backpack grid is 5 cols x 3 rows, 12 cells",
    small.cols === 5 && small.rows === 3 && small.count === 12 &&
    uniform(small, 5, 12));
}

// No pocket frames: uneven 2/1/2-column frames over the cells are gone
// from both the renderer and the stylesheet.
check("renderer emits no pocket frames",
  !game.includes("efrSlotPocketFrame") &&
  !style.includes("efrSlotPocketFrame"));

// Display wiring: detail chip and bag header expose the same breakdown.
check("backpack detail shows carry breakdown without zero base",
  game.includes('"・携行"+breakdown.total') &&
  game.includes('breakdown.base>0 ? "基礎"+breakdown.base+"+" : ""') &&
  game.includes('"バッグ"+breakdown.backpack'));
check("bag header title/aria shows capacity breakdown without zero base",
  raidInventory.includes("backpackCapacityBreakdown") &&
  raidInventory.includes("容量内訳: ") &&
  raidInventory.includes("breakdown.base>0") &&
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
