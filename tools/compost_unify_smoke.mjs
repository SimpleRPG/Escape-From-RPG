#!/usr/bin/env node
// Compost unify smoke (2026-12-17, Kiria): per-crop compost variants
// 堆肥（作物名）x50 unified into a single 堆肥 item. One recipe with
// costAlternatives (any crop x2), fertilizer costs reference 堆肥,
// old saves convert with amounts preserved.
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const base = read("efr_base_integration.js");
const expansion = read("efr_expansion.js");
const game = read("game.js");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

const variant = /堆肥（(?!作物名）)[^）]+）/;
check("no per-crop compost names left in base/expansion",
  !variant.test(base) && !variant.test(expansion));
check("single compost recipe with crop alternatives",
  base.includes('name:"堆肥"') &&
  base.includes("costAlternatives:FARM_COMPOST_CROPS.map(crop=>({ [crop]:2 }))"));
const cropsBlock = base.match(/const FARM_COMPOST_CROPS=\[(.*?)\];/s)?.[1] || "";
check("all 50 crops accepted as compost input",
  (cropsBlock.match(/"[^"]+"/g) || []).length === 50);
check("fertilizer costs reference unified compost",
  base.includes('cost:{"堆肥":1,"木材":1}') &&
  base.includes('cost:{"堆肥":1,"トマト":1}'));
check("catalog has unified compost once, craft-only",
  (expansion.match(/"堆肥",/g) || []).length === 2);
check("grid size and icon for unified compost",
  game.includes('"堆肥":[2,1]') &&
  game.includes('"堆肥":"mat_compost_01"') &&
  existsSync(join(ROOT, "assets/items/svg/icon/mat_compost_01.svg")) &&
  !existsSync(join(ROOT, "assets/items/svg/icon/mat_compost_02.svg")));

// Migration: extract the live function and run it on a fake old save.
const fnText = game.match(
  /function migrateCompostVariants\(\)\{[\s\S]*?\n\}\n\nmigrateCompostVariants\(\);/
)?.[0];
check("migration function found", !!fnText);
if (fnText) {
  const save = {
    stash: [
      { name: "堆肥（スターフルーツ）", kind: "material", amount: 3 },
      { name: "堆肥（小麦）", kind: "material", amount: 2 },
      { name: "木材", kind: "material", amount: 5 }
    ],
    stagedLoot: [{ name: "堆肥（トマト）", amount: 1 }],
    base: {
      craftingQueue: [{
        name: "堆肥（ニンジン）",
        recipeId: "recipe." + encodeURIComponent("堆肥（ニンジン）"),
        cost: { "ニンジン": 2 }
      }, {
        name: "成長肥料",
        cost: { "堆肥（小麦）": 1, "堆肥（トマト）": 2, "木材": 1 }
      }],
      wishlist: [{ type: "recipe", recipeId: "recipe." + encodeURIComponent("堆肥（メロン）") }]
    },
    market: { listings: [{ item: { name: "堆肥（ブドウ）", amount: 4 } }] }
  };
  let persisted = 0;
  const run = new Function("save", "persist",
    fnText.replace(/\nmigrateCompostVariants\(\);$/, "\nreturn migrateCompostVariants();"));
  const changed = run(save, () => persisted++);
  const total = save.stash.filter(i => i.name === "堆肥")
    .reduce((n, i) => n + i.amount, 0);
  check("stash variants converted, amount preserved (3+2=5)",
    changed && total === 5 &&
    save.stash.some(i => i.name === "木材" && i.amount === 5));
  check("carried loot converted",
    save.stagedLoot[0].name === "堆肥" && save.stagedLoot[0].amount === 1);
  check("craft queue name/recipeId remapped to unified recipe",
    save.base.craftingQueue[0].name === "堆肥" &&
    save.base.craftingQueue[0].recipeId ===
      "recipe." + encodeURIComponent("堆肥"));
  check("reserved cost keys summed into unified compost (1+2=3)",
    save.base.craftingQueue[1].cost["堆肥"] === 3 &&
    save.base.craftingQueue[1].cost["木材"] === 1);
  check("wishlist recipeId remapped",
    save.base.wishlist[0].recipeId === "recipe." + encodeURIComponent("堆肥"));
  check("market listing converted, amount preserved",
    save.market.listings[0].item.name === "堆肥" &&
    save.market.listings[0].item.amount === 4);
  const again = run(save, () => persisted++);
  check("migration idempotent, persists only on change",
    again === false && persisted === 1);
}

console.log(`\ncompost_unify_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
