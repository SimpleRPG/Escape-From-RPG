#!/usr/bin/env node
// Drag drop smoke: loot -> bag drag lands on the dropped cell.
//
// 2026-12-12 (Kiria): dragging an item from loot into the bag put it
// in an auto-placed cell, not where it was dropped. The loot target
// (bagCollect) carried no cell, unlike bagMove / bagFromEquip, so
// collectLootItemFromSource fell back to automatic layout.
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

// --- placeIntoGrid contract: dropped cell is honored, failure rolls back ---
// EFRGrid.move lives in game.js (browser globals), so drive the real
// EFRItemOps.placeIntoGrid with a move stub that mimics the real
// move's contract: direct placement when the footprint is free and
// inside the grid, false (and no coordinate change) otherwise.
const sandbox = { window: {}, module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(read("efr_item_ui.js"), sandbox);
const ops = sandbox.window.EFRItemOps;

const COLS = 5, CAP = 25;
sandbox.window.EFRGrid = {
  move(items, capacity, index, x, y, columns) {
    const item = items[index];
    if (!item) return false;
    const w = item.gridW || 1, h = item.gridH || 1;
    if (x < 0 || y < 0 || x + w > columns) return false;
    if ((y + h - 1) * columns + x >= capacity) return false;
    const clash = items.some((other, i) => {
      if (i === index) return false;
      const ow = other.gridW || 1, oh = other.gridH || 1;
      return !(x + w <= other.gridX || other.gridX + ow <= x ||
               y + h <= other.gridY || other.gridY + oh <= y);
    });
    if (clash) return false;
    if (item.gridX === x && item.gridY === y) return false;
    item.gridX = x;
    item.gridY = y;
    return true;
  },
};

{
  const bag = [{ name: "鉄くず", gridX: 0, gridY: 0, gridW: 1, gridH: 1 }];
  const loot = { name: "鉄パイプ", gridW: 1, gridH: 3 };
  const placed = ops.placeIntoGrid(bag, CAP, loot, 3, 1, COLS, null);
  check("dropped item lands on the dropped cell",
    placed && loot.gridX === 3 && loot.gridY === 1 && bag.length === 2,
    JSON.stringify(loot));
}
{
  const bag = [{ name: "鉄くず", gridX: 0, gridY: 0, gridW: 1, gridH: 1 }];
  const loot = { name: "包帯", gridW: 1, gridH: 1 };
  const placed = ops.placeIntoGrid(bag, CAP, loot, 0, 0, COLS, null);
  check("occupied cell rejects and rolls back (item stays out)",
    !placed && bag.length === 1 && loot.gridX === undefined,
    JSON.stringify(bag));
}
{
  const bag = [];
  const loot = { name: "槍", gridW: 1, gridH: 4 };
  const placed = ops.placeIntoGrid(bag, CAP, loot, 4, 3, COLS, null);
  check("footprint past the grid edge rejects and rolls back",
    !placed && bag.length === 0, JSON.stringify(bag));
}

// --- wiring: the dropped cell flows loot target -> collect -> add ---
const game = read("game.js");
check("loot drag target carries the dropped cell",
  /type:"bagCollect",\s*cell:/.test(game));
check("performItemDrop passes the cell to collect",
  /collectLootItemFromSource\(\s*source\.item,\s*target\.cell\s*\)/.test(game));
check("collect forwards the cell to addToBackpack",
  game.includes("function collectLootItemFromSource(item,cell)") &&
  game.includes("if(!addToBackpack(item,cell)){"));
check("addToBackpack accepts a cell",
  game.includes("function addToBackpack(item,cell)"));
check("single-addition plan places into the dropped cell",
  game.includes("function commitBackpackPlan(plan,cell,applyMerge)") &&
  game.includes("additions.length===1") &&
  game.includes("window.EFRItemOps.placeIntoGrid("));
check("source coordinates are dropped before placement",
  /addition\.gridX=undefined;\s*addition\.gridY=undefined;/.test(game));
check("failed placement does not run merges (atomic)",
  /if\(!placed\)\{\s*window\.EFRGrid\?\.flash\?\.\(\);\s*return false;\s*\}\s*merges\.forEach\(applyMerge\);/.test(game));
// The other raid paths already carried cells; keep them that way.
check("bag move and unequip still carry cells",
  /type:"bagMove",\s*cell:/.test(game) &&
  game.includes("unequipEquipmentToBag(\n      source.slot,\n      target.cell\n    )"));

// --- drag everywhere wiring (2026-12-17 inventory) ---
// Loadout: grid key item -> key slot drag stores the key (tap replay).
const loadout = read("efr_loadout.js");
check("loadout drag target includes key slot",
  loadout.includes('".loadoutKeySlot[data-key-index]"') &&
  loadout.includes("return {element:keySlotEl,keySlotEl};"));
check("loadout key slot drop replays key slot tap",
  loadout.includes(
    "handlePanelTapCore({target:target.keySlotEl});"));
// Hub: pet cage + storage fallback grid drag engine exists and
// delegates to the same move/swap functions as tap.
const hub = read("efr_hub.js");
check("hub drag engine covers cage and storage fallback",
  hub.includes("const hubDragEngine=") &&
  hub.includes('surface:"hubCage"') &&
  hub.includes('surface:"hubStash"'));
check("hub cage drop delegates to swap/move",
  hub.includes("window.EFRPet?.swapAnimals?.(") &&
  hub.includes("window.EFRPet?.moveAnimalToSlot?.("));
check("hub storage drop delegates to moveWithinGrid",
  hub.includes("window.EFRItemOps?.moveWithinGrid?.("));
check("hub suppresses tap replay after drag",
  (hub.match(/hubDragEngine\?\.suppressActive\(\)/g) || []).length >= 2);
check("hub cage tap re-renders (no dead renderHub call)",
  !hub.includes("renderHub"));
// Touch: drag tiles must not hand vertical pans to the scroller.
const style = read("style.css");
const petCss = read("efr_pet.css");
check("loadout/hub drag tiles have touch-action none",
  /#efrLoadoutPanel \.efrSlotItem,[\s\S]*?touch-action:none;/.test(style) &&
  style.includes("#efrLoadoutPanel .loadoutKeySlot,") &&
  style.includes("#efrHubPanel .efrSlotItem,"));
check("cage card touch-action is none (not pan-y)",
  !petCss.includes("touch-action:pan-y") &&
  /\.efrPetCageCard\{[\s\S]*?touch-action:none;/.test(petCss));

// --- cache busting: game.js changed 2026-12-12 carries a fresh version ---
const index = read("index.html");
const m = index.match(/game\.js\?v=(\d{8})-(\d+)/);
check("game.js version is 20261212-6 or later",
  Boolean(m) && (m[1] > "20261212" ||
    (m[1] === "20261212" && Number(m[2]) >= 6)),
  m ? m[0] : "no version");

console.log(`\ndrag_drop_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
