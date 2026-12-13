#!/usr/bin/env node
// Loadout warehouse-upgrade + carry-grid smoke (2026-12-13, Kiria):
// 1) 「出撃準備のとこで強化は出さなくていい」「倉庫のとこには
//    強化は出さなくていい施設のとこあるしいいかな」: the warehouse
//    upgrade button appears only in the facility screen (the storage
//    facility upgrade modal in efr_hub.js) — not on sortie prep and
//    not on the hub storage tab. Every upgrade-button rendering site
//    in the root scripts is enumerated, so a new site elsewhere
//    fails here by name.
// 2) 「20マスじゃなくない？あとなんか変では？」: the carry grid is an
//    exact-capacity rectangle of uniform square cells (shape itself is
//    enumerated in backpack_capacity_smoke.mjs), and the inventory
//    heading shows used/capacity so bag-only capacity (20) vs total
//    carry capacity (基礎9+20=29) does not look like a mismatch.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const loadout = read("efr_loadout.js");
const hub = read("efr_hub.js");
const style = read("style.css");
const index = read("index.html");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

/* ---- 1) upgrade button: facility only ---- */

// Enumerate every warehouse-upgrade button site in root scripts:
// exactly one, in the hub (facility) code, none in loadout.
const sites = [];
for (const f of readdirSync(ROOT).filter(f => f.endsWith(".js")).sort()) {
  const src = read(f);
  for (const m of src.matchAll(/data-action="warehouseUpgrade"/g))
    sites.push(f);
  for (const m of src.matchAll(/data-warehouse-action="upgrade"/g))
    sites.push(f + " (legacy loadout site)");
}
check("exactly one warehouse upgrade button site, in efr_hub.js",
  sites.length === 1 && sites[0] === "efr_hub.js",
  JSON.stringify(sites));

// Loadout (sortie prep + hub storage tab share the panel) has no
// upgrade affordance or routing at all.
check("loadout panel has no warehouse upgrade button or routing",
  !loadout.includes("warehouseUpgrade") &&
  !loadout.includes("へ強化"));

// The one site lives in the facility upgrade modal, storage facility
// only, with cost/capacity/case-slot changes shown.
check("warehouse upgrade is in the storage facility modal only",
  /const warehouseHtml=facilityUpgradeKey==="storage"/.test(hub) &&
  hub.includes('data-action="warehouseUpgrade"') &&
  /倉庫をLv\.\$\{wCost\.level\}へ強化/.test(hub) &&
  /基本容量/.test(hub) && /ケース枠/.test(hub));

// Upgrading itself still works from the facility: the hub handler
// routes the action to EFRBaseCore.upgradeWarehouse.
check("facility handler routes to upgradeWarehouse",
  /if\(type==="warehouseUpgrade"\)\{[\s\S]*?window\.EFRBaseCore\?\.upgradeWarehouse\?\.\(\);/
    .test(hub));

// Facility-level upgrade must not promise a capacity increase it does
// not deliver (capacity is warehouse level, shown in its own section).
check("facility upgrade changes make no false capacity claim",
  !/if\(key==="storage"\)\{\s*const before=storageCapacity\(\);\s*const after=before\+10;/
    .test(hub));

// Warehouse level/capacity info itself stays visible in the loadout
// panel on both screens (only the upgrade affordance moved out).
check("warehouse level info remains in loadout panel",
  /<span>倉庫Lv\.\$\{level\}（基本容量 \$\{baseCap\}マス／ケース枠 \$\{slotCount\}）<\/span>/
    .test(loadout));

/* ---- 2) carry grid heading + uniform square cells ---- */

check("inventory heading shows used/capacity cells",
  loadout.includes('<span id="loadoutCarryCount"') &&
  /carryCount\.textContent=used\+"\/"\+carryCapacity\+"マス";/
    .test(loadout));

// Cells are uniform squares: one shared cell size drives both the
// column and row tracks of every slot grid.
check("slot grid tracks use one shared square cell size",
  /\.efrSlotGrid\{\s*grid-template-columns:\s*repeat\(var\(--efr-grid-cols\),var\(--efr-cell-size\)\);\s*grid-template-rows:\s*repeat\(var\(--efr-grid-rows\),var\(--efr-cell-size\)\);/
    .test(style));

for (const asset of ["efr_loadout.js", "efr_hub.js", "game.js", "style.css"]) {
  const m = index.match(
    new RegExp(asset.replace(".", "\\.") + "\\?v=(\\d{8})-(\\d+)")
  );
  check(`${asset} cache version is bumped for this change`,
    Boolean(m) && m[1] === "20261213" && Number(m[2]) >= 2,
    m ? m[0] : "no version");
}

console.log(`\nloadout_warehouse_upgrade_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
