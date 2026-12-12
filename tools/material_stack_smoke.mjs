#!/usr/bin/env node
// Material stack smoke: acquisition merge, split-stack consolidation,
// empty-slot text removal, autocollect amount editor, grid line origin.
//
// 2026-12-12 (Kiria): materials had no merge (each woodcut made a new
// 1-2 stack), empty slots showed "空です" text, the autocollect amount
// was input-only, and the empty-cell background grid lines were offset
// from item frames by the loot grid padding.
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

const sandbox = { window: {}, module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(read("efr_material_stack.js"), sandbox);
const M = sandbox.module.exports;

const wood = (amount, extra = {}) => ({
  name: "木材", kind: "material", amount,
  weight: amount * 0.5, rarity: 1, ...extra
});

// --- acquisition merge: 1 + 2 becomes one stack of 3, weight summed ---
{
  const bag = [wood(1)];
  const merged = M.mergeInto(bag, wood(2));
  check("material merges into existing stack",
    merged && bag.length === 1 && bag[0].amount === 3,
    JSON.stringify(bag));
  check("merged weight is the sum (no loss)",
    bag[0].weight === 1.5, String(bag[0].weight));
  // No stack cap: a large acquisition still merges.
  check("no stack cap on materials",
    M.mergeInto(bag, wood(500)) && bag[0].amount === 503 &&
    bag.length === 1);
}

// --- identity: quality / variety / origin / protection never mix ---
for (const [label, extra] of [
  ["produceQuality", { produceQuality: "gold" }],
  ["varietyId", { varietyId: "v2" }],
  ["wildOrigin", { wildOrigin: true }],
  ["sellProtected", { sellProtected: true }],
]) {
  const bag = [wood(1)];
  check(`different ${label} does not merge`,
    M.mergeInto(bag, wood(2, extra)) === false &&
    bag[0].amount === 1);
}
check("non-material does not merge",
  M.mergeInto([wood(1)], { name: "木材", kind: "ammo", amount: 2 }) === false &&
  M.stackKey({ name: "x", kind: "weapon" }) === null);

// --- split stacks consolidate on organize, order/weight preserved ---
{
  const bag = [
    wood(1),
    { name: "鉄くず", kind: "material", amount: 1, weight: 0.5 },
    wood(2),
    { name: "鉄くず", kind: "material", amount: 2, weight: 1 },
    { name: "包帯", kind: "heal", amount: 1, weight: 0.2 },
  ];
  const removed = M.mergeSplitStacks(bag);
  check("split material stacks consolidate to first stack",
    removed === 2 && bag.length === 3 &&
    bag[0].name === "木材" && bag[0].amount === 3 &&
    bag[1].name === "鉄くず" && bag[1].amount === 3 &&
    bag[2].name === "包帯",
    JSON.stringify(bag));
  check("consolidation preserves total weight",
    bag[0].weight === 1.5 && bag[1].weight === 1.5);
}

// --- wiring: acquisition paths go through the merge ---
const game = read("game.js");
const loadout = read("efr_loadout.js");
const hub = read("efr_hub.js");
const index = read("index.html");
check("backpackCanFit uses material plan (merge fits a full bag)",
  /backpackPotionPlan\(item\) \?\?\s*backpackMaterialPlan\(item\) \?\?\s*backpackAmmoPlan\(item\)/.test(game));
check("addToBackpack uses material plan",
  game.includes("backpackMaterialPlan(item) ?? backpackAmmoPlan(item)"));
check("woodcutting acquires through addToBackpack",
  game.includes("if(!addToBackpack(wood)){") &&
  !game.includes("inventoryGridAdd(player.loot,wood"));
check("organize consolidates split material stacks",
  game.includes("EFRMaterialStack?.mergeSplitStacks(clones)"));
check("loadout carry transfer merges materials (both paths)",
  (loadout.match(/EFRMaterialStack\?\.mergeInto/g) || []).length >= 2);
check("material stack module loads before game.js",
  index.indexOf("efr_material_stack.js") > -1 &&
  index.indexOf("efr_material_stack.js") < index.indexOf("game.js?v="));

// --- empty slots: no visible empty text, empty grid only ---
for (const [label, src] of [["game.js", game], ["efr_loadout.js", loadout], ["efr_hub.js", hub]]) {
  check(`${label} has no empty-slot text`,
    !src.includes("空です") &&
    !src.includes("（空き）") &&
    !/weapon2\?\.name \|\| "空き"/.test(src));
}
check("empty loot renders an empty grid, not a message",
  game.includes('lootContents.innerHTML="";'));

// --- autocollect amount: slider + steppers + OFF, empty/0 = OFF kept ---
for (const id of [
  "lootAutoCollectRange", "lootAutoCollectMinusBtn",
  "lootAutoCollectPlusBtn", "lootAutoCollectOffBtn",
  "lootAutoCollectInput", "lootAutoCollectSetBtn",
]) {
  check(`amount editor has ${id}`, index.includes(`id="${id}"`));
}
check("amount editor slider/stepper/OFF are wired",
  game.includes("lootAutoCollectSyncEditor") &&
  game.includes("lootAutoCollectEditorValue()-10") &&
  game.includes("lootAutoCollectEditorValue()+10") &&
  game.includes("lootAutoCollectApply(0)"));
check("empty/0 still saves OFF (null)",
  game.includes("save.autoCollectMinValue=value>0 ? value : null"));

// --- grid lines: background origin matches track origin ---
const raidCss = read("efr_raid_inventory.css");
check("loot grid background lines start at track origin",
  /\.raidContainerGridArea\.efrLootGrid,[\s\S]{0,200}background-origin:content-box/.test(raidCss));
check("decorative area graph paper removed (it never aligned)",
  /\.raidInventoryGridArea,[\s\S]{0,200}background-image:none/.test(raidCss));

// --- cache busting: assets changed 2026-12-12 carry a fresh version ---
for (const asset of [
  "efr_raid_inventory.css", "style.css", "game.js",
  "efr_loadout.js", "efr_hub.js", "efr_material_stack.js",
]) {
  const m = index.match(new RegExp(asset.replace(".", "\\.") + "\\?v=(\\d{8})-\\d+"));
  check(`${asset} version is 20261212 or later`,
    Boolean(m) && m[1] >= "20261212", m ? m[0] : "no version");
}

console.log(`\nmaterial_stack_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
