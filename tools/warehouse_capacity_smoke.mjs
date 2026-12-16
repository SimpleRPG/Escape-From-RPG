#!/usr/bin/env node
// Warehouse capacity smoke (2026-12-17, Kiria):
// 「倉庫初期200マスくらいないとキツくない？」
// Base capacity 40+(Lv-1)*10 (Lv.1=40 .. Lv.10=130) was too tight,
// so it is now 200+(Lv-1)*40 (Lv.1=200 .. Lv.10=560). Capacity is
// derived from save.warehouse.level only, so existing saves keep
// their level and items and simply gain room (no migration loss).
// The warehouse grid scrolls internally so 200-560 cells do not
// stretch the whole screen.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const base = read("efr_base_integration.js");
const style = read("style.css");
const design = read("EFR_GAME_DESIGN.md");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

// Curve: parse the live formula and evaluate every level.
const m = base.match(
  /function warehouseBaseCapacity\(\)\{\s*return (\d+)\+\(warehouseLevel\(\)-1\)\*(\d+);/
);
check("warehouseBaseCapacity formula found", !!m);
const capAt = lv => Number(m[1]) + (lv - 1) * Number(m[2]);
check("initial capacity (Lv.1) is 200 cells", capAt(1) === 200, String(capAt(1)));
check("Lv.10 capacity is 560 cells", capAt(10) === 560, String(capAt(10)));
check("every upgrade adds a meaningful 40 cells",
  Array.from({ length: 9 }, (_, i) => capAt(i + 2) - capAt(i + 1))
    .every(d => d === 40));
check("old 40+10/Lv formula is gone",
  !base.includes("40+(warehouseLevel()-1)*10") &&
  !design.includes("40 + (倉庫Lv - 1) × 10"));
check("design doc matches the live curve",
  design.includes("`200 + (倉庫Lv - 1) × 40`（倉庫Lv.1=200マス〜Lv.10=560マス）"));

// Migration: capacity is derived from the saved level, and the
// effective capacity never drops below what is already stored, so
// an existing save cannot lose items to the change.
check("capacity derives from saved warehouse level",
  /function warehouseLevel\(\)\{\s*return warehouseState\(\)\?\.level\|\|1;/.test(base));
check("effective capacity never below used cells",
  /function storageCapacity\(\)\{[\s\S]*?return Math\.max\(warehouseBaseCapacity\(\),used\);/.test(base));

// UI: the warehouse grid scrolls internally at a bounded height,
// keeping the shared square cell size.
check("warehouse grid has bounded internal scroll",
  /#loadoutStash \.efrSlotGrid\{\s*max-height:calc\(var\(--efr-cell-size\) \* 16\);\s*overflow:auto;\s*\}/
    .test(style));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
