// Player fire-mode + input-edge smoke test (stage 4).
// Usage: node tools/fire_mode_smoke.mjs
// Drives the pure attack-input tracker and fire gate in
// efr_weapon_class.js (semi/pump = fire on release, burst = 3,
// full-auto repeats, press buffering) and checks the wiring /
// dead-hook connections in the browser sources.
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
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

const sandbox = { window: {}, module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(read("efr_weapon_class.js"), sandbox);
const WC = sandbox.module.exports;
const modeOf = name => WC.playerFireMode({ name, kind: "firearm" });

// --- mode resolution ---
check("pistol is semi, Glock 18 is the full-auto exception",
  modeOf("ハンドガン").mode === "semi" &&
  modeOf("CZ 75").mode === "semi" &&
  modeOf("Glock 18").mode === "auto");
check("rifle is auto, M16 alone is 3-round burst",
  modeOf("AK-47").mode === "auto" &&
  modeOf("M4A1").mode === "auto" &&
  modeOf("M16").mode === "burst" &&
  modeOf("M16").burstCount === 3);
check("smg auto, marksman semi with fast settle",
  modeOf("MP5").mode === "auto" &&
  modeOf("SR-25").mode === "semi" &&
  modeOf("SR-25").settleMult === 2.2);
check("pump shotguns vs semi vs AA-12 auto",
  ["ショットガン", "モスバーグ 500", "M870", "M870 バックショット",
   "SPAS-12", "ベネリ M3 スラッグ"].every(n => modeOf(n).mode === "pump") &&
  modeOf("Saiga-12").mode === "semi" &&
  modeOf("ベネリ M4").mode === "semi" &&
  modeOf("AA-12").mode === "auto");
check("crossbow semi with pierce 3, slug pierce 2",
  modeOf("クロスボウ").mode === "semi" &&
  modeOf("クロスボウ").pierce.count === 3 &&
  WC.SLUG_PIERCE.count === 2 && WC.SLUG_PIERCE.ratio === .85);
check("melee/staff have no fire mode (hold-repeat unchanged)",
  WC.playerFireMode({ name: "日本刀", kind: "weapon" }) === null &&
  WC.playerFireMode(null) === null);
check("burst cycle DPS anchor: 25x3 / (.075x2+.28) = 174",
  near(75 / (modeOf("M16").burstInterval * 2 + modeOf("M16").burstLockout),
    174.4, .1));
check("smg moving-spread floor lowered for run-and-gun",
  WC.WEAPON_CLASS_PROFILES.smg.aimProfile.moveFloorSpread === 0.058);

// --- input tracker: multi-source edges + held duration ---
{
  const input = WC.createAttackInput();
  check("first source press is an edge, second source is not",
    input.press("touch", 1000) === true &&
    input.press("pad", 1050) === false &&
    input.press("touch", 1060) === false);
  check("releasing one of two sources keeps held, no release edge",
    input.release("touch", 1200) === false &&
    input.state(1200).held === true);
  check("last release gives held duration from first press",
    input.release("pad", 1600) === true &&
    input.state(1600).held === false &&
    input.state(1600).lastHeldMs === 600 &&
    input.state(1600).releaseSeq === 1);
  check("releaseAll only fires when something was held",
    input.releaseAll(2000) === false &&
    input.press("keyboard", 2000) === true &&
    input.releaseAll(2300) === true &&
    input.state(2300).lastHeldMs === 300);
}

// --- gate: semi fires on release, not press (Kiria 2026-12-18) ---
{
  const input = WC.createAttackInput();
  const gate = WC.createFireGate();
  const semi = modeOf("ハンドガン");
  input.press("touch", 0);
  check("semi does not fire on press or while held",
    gate.begin(semi, input.state(0), 0) === false &&
    gate.begin(semi, input.state(500), 500) === false &&
    gate.hasPending(semi, input.state(500), 500) === false);
  input.release("touch", 600);
  check("semi fires on release",
    gate.hasPending(semi, input.state(600), 600) === true &&
    gate.begin(semi, input.state(600), 600) === true);
  gate.shotFired(semi, input.state(600));
  check("semi does not repeat after release consumed",
    gate.begin(semi, input.state(700), 700) === false);
  input.press("touch", 1000);
  input.release("touch", 1100);
  check("semi fires again on next release",
    gate.begin(semi, input.state(1100), 1100) === true);
  gate.shotFailed(input.state(1100));
  check("failed shot (empty mag) consumes the release",
    gate.begin(semi, input.state(1150), 1150) === false);
  const pump = modeOf("ショットガン");
  input.press("touch", 2000);
  const pumpHeld = gate.begin(pump, input.state(2000), 2000);
  input.release("touch", 2100);
  check("pump also fires on release, not press",
    pumpHeld === false &&
    gate.begin(pump, input.state(2100), 2100) === true);
}

// --- gate: release buffering window ---
{
  const input = WC.createAttackInput();
  const gate = WC.createFireGate();
  const semi = modeOf("マークスマンライフル");
  input.press("pad", 0);
  input.release("pad", 60);
  check("release during cooldown is buffered for 250ms",
    gate.hasPending(semi, input.state(200), 200) === true &&
    gate.begin(semi, input.state(200), 200) === true);
  gate.shotFired(semi, input.state(200));
  input.press("pad", 1000);
  input.release("pad", 1100);
  check("release older than the buffer window expires unfired",
    gate.begin(semi, input.state(1400), 1400) === false &&
    gate.hasPending(semi, input.state(1400), 1400) === false);
}

// --- gate: burst = exactly 3, finishes after release ---
{
  const input = WC.createAttackInput();
  const gate = WC.createFireGate();
  const burst = modeOf("M16");
  input.press("touch", 0);
  const intervals = [];
  let shots = 0;
  let now = 0;
  while (gate.begin(burst, input.state(now), now) && shots < 10) {
    intervals.push(gate.shotFired(burst, input.state(now)));
    shots++;
    now += 75;
    if (shots === 1) input.release("touch", 40); // let go mid-burst
  }
  check("burst fires exactly 3 even if released mid-burst",
    shots === 3, `shots=${shots}`);
  check("burst intervals .075/.075 then .28 lockout",
    intervals[0] === .075 && intervals[1] === .075 &&
    intervals[2] === .28);
  input.press("touch", 1000);
  check("burst re-arms on next press",
    gate.begin(burst, input.state(1000), 1000) === true &&
    gate.burstLeft === 3);
  gate.invalidate(input.state(1000));
  check("invalidate (weapon swap) drops burst and press",
    gate.burstLeft === 0 &&
    gate.begin(burst, input.state(1000), 1000) === false);
}

// --- gate: full-auto repeats while held ---
{
  const input = WC.createAttackInput();
  const gate = WC.createFireGate();
  const auto = modeOf("MP5");
  input.press("keyboard", 0);
  let shots = 0;
  for (let t = 0; t < 1000; t += 120) {
    if (gate.begin(auto, input.state(t), t)) {
      gate.shotFired(auto, input.state(t));
      shots++;
    }
  }
  check("full-auto gate passes every cooldown tick while held",
    shots === 9, `shots=${shots}`);
}

// --- pistol first-shot spread cap ---
{
  const profile = WC.weaponClassInfo({ name: "ハンドガン" }).aimProfile;
  check("first shot spread capped near minimum when still",
    near(WC.firstShotSpread(profile, 0, .09, 1.5),
      profile.minSpread * 1.5));
  check("first shot while running keeps half the move floor",
    near(WC.firstShotSpread(profile, 1, .09, 1.5),
      Math.max(profile.minSpread * 1.5,
        profile.moveFloorSpread * .5)));
  check("already-tight spread is untouched",
    WC.firstShotSpread(profile, 0, .01, 1.5) === .01);
}

// --- wiring / dead-hook connections in browser sources ---
const expansion = read("efr_expansion.js");
const game = read("game.js");
const gamepad = read("efr_gamepad.js");
check("ammo-save reads ammoSaveChance (dead hook connected)",
  expansion.includes("optMods?.ammoSaveChance"));
check("fire() damage goes through characterWeaponDamage (job correction)",
  expansion.includes("a.characterWeaponDamage(w)"));
check("projectiles carry knockback and merged pierce",
  expansion.includes("knockback:pelletKnockback") &&
  expansion.includes("optPierce:pierce"));
check("duplicate expansion attack-button handlers removed",
  !expansion.includes("btn.dataset.efrV3=\"1\";\n\n    let active") &&
  !expansion.includes("stopImmediatePropagation();fire()"));
check("keyboard Space press/release edges, repeat ignored",
  game.includes("attackPress?.(\"keyboard\")") &&
  game.includes("attackRelease?.(\"keyboard\")") &&
  game.includes("!event.repeat"));
check("touch and pad feed the unified input",
  game.includes("attackPress?.(\"touch\")") &&
  game.includes("attackRelease?.(\"touch\")") &&
  gamepad.includes("attackPress?.(\"pad\")") &&
  gamepad.includes("attackRelease?.(\"pad\")"));
check("weapon swap and reload invalidate the gate",
  game.includes("cancelFireInput") &&
  expansion.includes("cancelFireInput();\n    C.reloadState={"));

console.log(`\nfire_mode_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
