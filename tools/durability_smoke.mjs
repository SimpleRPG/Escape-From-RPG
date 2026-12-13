#!/usr/bin/env node
// Durability smoke: warning thresholds, icons, broken performance.
//
// 2026-12-12 design:
// - Equipped items at <=40% durability show a simple icon at the
//   top-right of the raid screen; normal items show nothing.
// - Icons: "melee" / "magic" / "gun" / "armor".
// - Colors: <=40% yellow ("warn"), <=10% red ("danger"), 0% black
//   ("broken"). Above 40% is "normal" and is not displayed.
// - Performance changes only at 0%: weapon damage x0.6, armor no effect.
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

const sandbox = {
  window: {
    EFRGame: {
      save: {
        equipment: {
          weapon1: null, weapon2: null,
          head: null, chest: null, legs: null
        }
      }
    }
  },
  module: { exports: {} },
  console,
  setTimeout
};
vm.createContext(sandbox);
vm.runInContext(read("efr_spec_tables.js"), sandbox);
vm.runInContext(read("efr_durability.js"), sandbox);
const D = sandbox.module.exports;

const item = (durability, extra = {}) => ({
  name: "test", kind: "weapon",
  durability, maxDurability: 100, ...extra
});

// --- thresholds: performance/display state boundaries ---
check("41% is normal", D.durabilityState(item(41)) === "normal");
check("40% is warn", D.durabilityState(item(40)) === "warn");
check("11% is warn", D.durabilityState(item(11)) === "warn");
check("10% is danger", D.durabilityState(item(10)) === "danger");
check("1% is danger", D.durabilityState(item(1)) === "danger");
check("0% is broken", D.durabilityState(item(0)) === "broken");
check("no durability data is none",
  D.durabilityState({ name: "x", kind: "weapon" }) === "none" &&
  D.durabilityState(null) === "none");
check("ratio clamps to 0..1",
  D.durabilityRatio(item(150)) === 1 &&
  D.durabilityRatio(item(-5)) === 0);

// --- performance changes only at 0% ---
for (const pct of [100, 41, 40, 11, 10, 1]) {
  check(`weapon damage full at ${pct}%`,
    D.weaponDamageMultiplier(item(pct)) === 1);
  check(`armor effect full at ${pct}%`,
    D.armorEffectMultiplier(item(pct, { kind: "armor" })) === 1);
}
check("weapon damage x0.6 at 0%",
  D.weaponDamageMultiplier(item(0)) === 0.6);
check("armor effect none at 0%",
  D.armorEffectMultiplier(item(0, { kind: "armor" })) === 0);
check("unarmed / no-durability weapon damage full",
  D.weaponDamageMultiplier(null) === 1 &&
  D.weaponDamageMultiplier({ name: "素手", kind: "weapon" }) === 1);

// --- categories and icons ---
check("melee category", D.durabilityCategory(item(50)) === "melee");
check("magic category",
  D.durabilityCategory(item(50, { magicStaff: true })) === "magic");
check("gun category",
  D.durabilityCategory(item(50, { kind: "firearm" })) === "gun");
check("armor category",
  D.durabilityCategory(item(50, { kind: "armor" })) === "armor" &&
  D.durabilityCategory(item(50, { isShield: true })) === "armor" &&
  D.durabilityCategory(item(50), "head") === "armor");
for (const [category, extra] of [
  ["melee", {}],
  ["magic", { magicStaff: true }],
  ["gun", { kind: "firearm" }],
  ["armor", { kind: "armor" }]
]) {
  const markup = D.iconMarkup(item(40, extra), { label: "test" });
  check(`${category} icon markup is warn svg`,
    markup.includes(`data-durability-category="${category}"`) &&
    markup.includes('data-durability-state="warn"') &&
    markup.includes("efrDurabilityIcon-warn") &&
    markup.includes("<svg"));
}
check("broken icon markup is black state",
  D.iconMarkup(item(0), { label: "test" })
    .includes("efrDurabilityIcon-broken"));

// --- warnings: equipped and <=40% only ---
const warnings = D.equippedWarnings({
  weapon1: item(41, { name: "normal sword" }),
  weapon2: item(40, { name: "warn gun", kind: "firearm" }),
  head: item(10, { name: "danger helm", kind: "armor" }),
  chest: item(0, { name: "broken armor", kind: "armor" }),
  legs: item(100, { name: "normal boots", kind: "armor" })
});
check("warnings contain only <=40% equipped items",
  warnings.length === 3 &&
  warnings.map(w => w.slot).join(",") === "weapon2,head,chest",
  JSON.stringify(warnings.map(w => [w.slot, w.state])));
check("warning states are warn/danger/broken",
  warnings.map(w => w.state).join(",") === "warn,danger,broken");
check("no warnings when all normal",
  D.equippedWarnings({
    weapon1: item(100), weapon2: null,
    head: item(41, { kind: "armor" }), chest: null, legs: null
  }).length === 0);
check("pet/throwable slots produce no warning",
  D.equippedWarnings({
    weapon1: { name: "pet", kind: "pet", durability: 0, maxDurability: 100 },
    weapon2: { name: "bomb", kind: "throwable", durability: 0, maxDurability: 100 },
    head: null, chest: null, legs: null
  }).length === 0);

// --- armor effect actually stops at 0% ---
const eq = sandbox.window.EFRGame.save.equipment;
eq.head = item(0, { kind: "armor", reduction: 5, protectionLevel: 3 });
eq.chest = item(50, { kind: "armor", reduction: 7, protectionLevel: 4 });
eq.legs = null;
check("broken head armor gives no reduction",
  D.getArmorReduction("head") === 0);
check("healthy chest armor still reduces",
  D.getArmorReduction("chest") === 7);
check("broken head armor gives no protection level",
  D.getArmorProtectionLevel("head") === 0);
check("healthy chest armor keeps protection level",
  D.getArmorProtectionLevel("chest") === 4);
eq.weapon1 = item(0, { isShield: true, reduction: 6 });
eq.weapon2 = null;
check("broken shield gives no reduction",
  D.getArmorReduction("chest") === 7);

// --- wiring: attack paths use the multiplier and do not block at 0% ---
const game = read("game.js");
const expansion = read("efr_expansion.js");
const magic = read("efr_magic.js");
const index = read("index.html");
const css = read("style.css");

check("melee normal/special/combo use weaponDamageMultiplier",
  (game.match(/weaponDamageMultiplier/g) || []).length >= 3);
check("melee no longer blocks broken weapon",
  !game.includes('logMessage("武器が壊れています'));
check("gun uses weaponDamageMultiplier and does not block at 0%",
  expansion.includes("weaponDamageMultiplier") &&
  expansion.includes("durabilityDamageMult*") &&
  !expansion.includes('logMessage?.("武器が壊れています")'));
check("magic uses weaponDamageMultiplier and does not block at 0%",
  magic.includes("weaponDamageMultiplier") &&
  magic.includes("durabilityDamageMult") &&
  !magic.includes("杖が壊れています"));
check("headlamp/night vision gated by armor effect",
  game.includes("headArmorEffectActive") &&
  game.includes("armorEffectMultiplier(head)"));
check("raid screen has top-right durability warning overlay",
  index.includes('id="durabilityWarnings"') &&
  css.includes("#raidPanel .durabilityWarnings") &&
  css.includes("top:6px") && css.includes("right:6px") &&
  css.includes("pointer-events:none"));
check("warning colors are yellow/red/black",
  /\.efrDurabilityIcon-warn\{color:#ffd23f\}/.test(css) &&
  /\.efrDurabilityIcon-danger\{color:#ff4545\}/.test(css) &&
  /\.efrDurabilityIcon-broken\{[^}]*color:#000/.test(css));
check("HUD updates warnings from equippedWarnings",
  game.includes("updateDurabilityWarnings") &&
  game.includes("equippedWarnings?.(save.equipment)"));

console.log(`\ndurability_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
