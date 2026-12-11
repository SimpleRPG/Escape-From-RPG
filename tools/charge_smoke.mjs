// Player charge-weapon smoke test (stage 5).
// Usage: node tools/charge_smoke.mjs
// Checks the pure charge profiles / shot params in
// efr_weapon_class.js (bow draw scaling, sniper convergence +
// pierce, min-charge cancel, sway) and the wiring in the
// browser sources (release fires, swap/reload cancel, move slow,
// convergence indicator, crossbow stays uncharged).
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
const BOW_NAMES = ["狩猟弓", "コンポジットボウ", "クロスボウ", "ヘビークロスボウ"];
const profileOf = name =>
  WC.playerChargeProfile({
    name, kind: "firearm", isBow: BOW_NAMES.includes(name)
  });
const params = (name, heldMs) =>
  WC.chargeShotParams(profileOf(name), heldMs);

// --- who charges, who does not ---
check("bow/sniper/bolt charge; crossbow and guns do not",
  WC.playerFireMode({ name: "狩猟弓", isBow: true }).mode === "charge" &&
  WC.playerFireMode({ name: "AWP" }).mode === "charge" &&
  WC.playerFireMode({ name: "Kar98k" }).mode === "charge" &&
  WC.playerFireMode({ name: "クロスボウ", isBow: true }).mode === "semi" &&
  profileOf("クロスボウ") === null &&
  WC.playerChargeProfile({ name: "AK-47" }) === null);

// --- min-charge cancel (misfire guard), consistent bow/sniper ---
check("release before min-charge cancels (bow 180ms, sniper 200ms)",
  params("狩猟弓", 0) === null &&
  params("狩猟弓", 179) === null &&
  params("狩猟弓", 180) !== null &&
  params("スナイパーライフル", 199) === null &&
  params("スナイパーライフル", 200) !== null);

// --- bow scaling to 1.5x ---
{
  const half = params("狩猟弓", 450);
  const full = params("狩猟弓", 900);
  const over = params("コンポジットボウ", 5000);
  check("bow half charge: power x1.25, speed x1.175",
    near(half.ratio, .5) && near(half.powerMult, 1.25) &&
    near(half.speedMult, 1.175));
  check("bow full charge: power x1.5, speed x1.35, spread x0.35",
    full.full && near(full.powerMult, 1.5) &&
    near(full.speedMult, 1.35) && near(full.spreadMult, .35));
  check("bow holds at max (no overcharge past 1.5x)",
    near(over.ratio, 1) && near(over.powerMult, 1.5));
  check("bow long hold sways back toward spread x0.8",
    params("狩猟弓", 900 + 1200).spreadMult === .35 &&
    near(params("狩猟弓", 900 + 1200 + 1000).spreadMult, .8));
  check("bow move slow x0.45 while drawing",
    profileOf("狩猟弓").moveMult === .45);
  // DPS anchors: 狩猟弓 38, cycle = charge + max(cd .75, reload .65)
  const fullDps = 38 * 1.5 / (.9 + .75);
  const minDps = 38 * params("狩猟弓", 180).powerMult / (.18 + .75);
  check(`bow DPS full ${fullDps.toFixed(1)} / min-charge ${minDps.toFixed(1)} in 32-69 band`,
    fullDps >= 32 && minDps <= 69);
}

// --- sniper/bolt convergence + pierce ---
{
  const half = params("AWP", 550);
  const full = params("AWP", 1100);
  const quick = params("AWP", 200);
  check("sniper spread converges to ~0 at full charge",
    full.spreadMult === 0 && near(half.spreadMult, .5));
  check("sniper pierce: none quick, 2 at half, 3 at full",
    quick.pierce === null &&
    half.pierce.count === 2 && half.pierce.ratio === .85 &&
    full.pierce.count === 3 && full.pierce.ratio === .9);
  check("sniper power max x1.3, move slow x0.4, no sway",
    near(full.powerMult, 1.3) &&
    profileOf("AWP").moveMult === .4 &&
    params("AWP", 10000).spreadMult === 0);
  check("bolt shares the sniper charge profile shape",
    profileOf("モシン・ナガン").fullChargeMs === 1100 &&
    params("モシン・ナガン", 1100).pierce.count === 3);
  // DPS: スナイパーライフル 95 cd1.15; charge overlaps cooldown
  // only when pressed early, so sustained cycle = charge + cd.
  const fullDps = 95 * 1.3 / (1.1 + 1.15);
  const quickDps = 95 * quick.powerMult / (.2 + 1.15);
  check(`sniper DPS full ${fullDps.toFixed(1)} / quick ${quickDps.toFixed(1)} (trade for pierce+zero spread)`,
    fullDps > 50 && quickDps > fullDps);
}

// --- crossbow character: pierce + long reload, no charge ---
{
  const expansion = read("efr_expansion.js");
  check("crossbow reload stays long (2.0s vs bow 0.65s)",
    expansion.includes('if(name==="クロスボウ")return 2.0;') &&
    expansion.includes('if(name==="狩猟弓")return .65;'));
}

// --- wiring in browser sources ---
const expansion = read("efr_expansion.js");
const game = read("game.js");
check("release fires via chargeShotParams in update",
  expansion.includes("chargeShotParams(") &&
  expansion.includes("fire({chargeParams:params})"));
check("min-charge release cancels without consuming ammo",
  expansion.includes("if(!params){") &&
  expansion.includes("C.charge=null;"));
check("swap/reload cancel charge (cancelFireInput clears it)",
  expansion.includes("C.charge=null;\n    C.chargePending=null;") &&
  game.includes("cancelFireInput"));
check("move slow while charging wired into movement",
  game.includes("chargeMoveMult") &&
  expansion.includes("function chargeMoveMult()"));
check("convergence indicator drawn while charging",
  expansion.includes("チャージ収束インジケータ") &&
  expansion.includes("chargeRatio()"));
check("charge power/speed/spread/pierce applied to the shot",
  expansion.includes("chargeParams?.powerMult") &&
  expansion.includes("chargeParams?.speedMult") &&
  expansion.includes("chargeParams.spreadMult") &&
  expansion.includes("chargeParams?.pierce"));
check("charge can start during cooldown, release waits for it",
  expansion.includes("C.chargePending=params"));

console.log(`\ncharge_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
