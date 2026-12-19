// Stage 6 smoke: enemy->player penetration, enemy status riders,
// player staff element modifiers, dead magic options, ranged boss
// telegraphs. Pure logic from efr_weapon_class.js + wiring checks
// in the browser sources.
// Usage: node tools/asymmetry_smoke.mjs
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
vm.runInContext(read("efr_weapon_class.js"), sandbox);
const WC = sandbox.module.exports;

// --- penetration ratio table (both directions share it) ---
check("slip ratio 0/50/75/100 by pen-protection diff",
  WC.armorPenetrationRatio(1, 3) === 0 &&
  WC.armorPenetrationRatio(3, 3) === .5 &&
  WC.armorPenetrationRatio(4, 3) === .75 &&
  WC.armorPenetrationRatio(5, 3) === 1 &&
  WC.armorPenetrationRatio(6, 3) === 1);

// --- penetrated damage: blocked portion + 8% blunt + min 1 ---
{
  const full = WC.penetratedArmorDamage(8, 6, 1, 3); // rifle vs mid
  const half = WC.penetratedArmorDamage(8, 6, 2, 2);
  const slip = WC.penetratedArmorDamage(8, 6, 3, 2);
  const through = WC.penetratedArmorDamage(8, 6, 4, 2);
  const min1 = WC.penetratedArmorDamage(3, 12, 1, 6);
  check("pen below protection: full reduction + percent 20% ((8-6)*.8=1.6)",
    full.damage === 1.6 && full.blocked === 6 && full.blunt === 0 &&
    full.percentReduction === .2,
    JSON.stringify(full));
  check("pen = protection: half slips (8-3+0=5)",
    half.damage === 5 && half.ratio === .5);
  check("pen +1: 75% slips (8-1.5+0=6.5)",
    slip.damage === 6.5 && slip.ratio === .75);
  check("pen +2: all slips (8)",
    through.damage === 8 && through.ratio === 1);
  check("min 1 through heavy armor (3 vs red12 prot6 -> 1+blunt)",
    min1.damage === Math.max(1, 3 - 12 + 1) && min1.blunt === 1);
  const noPen = WC.penetratedArmorDamage(14, 6, null, 3);
  check("no pen (staff magic): plain reduction",
    noPen.damage === 8 && noPen.ratio === 0);
  const unarmored = WC.penetratedArmorDamage(8, 0, 2, 0);
  check("unarmored unchanged (anchor DPS preserved)",
    unarmored.damage === 8);
}

// --- enemy pen levels by class + tier ---
check("enemy pen table pistol/smg/shotgun1 rifle2 marksman3 sniper/bolt4 bow2 crossbow3 staff null",
  WC.enemyPenLevel("pistol", 1) === 1 &&
  WC.enemyPenLevel("smg", 1) === 1 &&
  WC.enemyPenLevel("shotgun", 1) === 1 &&
  WC.enemyPenLevel("rifle", 1) === 2 &&
  WC.enemyPenLevel("marksman", 1) === 3 &&
  WC.enemyPenLevel("sniper", 1) === 4 &&
  WC.enemyPenLevel("bolt", 1) === 4 &&
  WC.enemyPenLevel("bow", 1) === 2 &&
  WC.enemyPenLevel("crossbow", 1) === 3 &&
  WC.enemyPenLevel("staff", 1) === null);
check("tier pen bonus +1 every 3 tiers, capped 6",
  WC.enemyTierParams(1).penBonus === 0 &&
  WC.enemyPenLevel("rifle", 4) === 3 &&
  WC.enemyPenLevel("sniper", 7) === 6 &&
  WC.enemyPenLevel("sniper", 30) === 6);
{
  const rifle = WC.deriveEnemyWeaponProfile(
    { name: "AK-47", kind: "firearm", damage: 25, range: 340, magSize: 30 },
    { baseDamage: 8 });
  const bow = WC.deriveEnemyWeaponProfile(
    { name: "狩猟弓", kind: "firearm", isBow: true, damage: 38, range: 360, magSize: 1 },
    { baseDamage: 6 });
  check("derived profiles carry penLevel (rifle2, bow2)",
    rifle.penLevel === 2 && bow.penLevel === 2);
}

// --- enemy melee blunt ignore ---
check("enemy blunt ignores 50% of part reduction, cap 4; others 0",
  WC.enemyMeleeArmorIgnore("blunt", 6) === 3 &&
  WC.enemyMeleeArmorIgnore("blunt", 12) === 4 &&
  WC.enemyMeleeArmorIgnore("sword", 6) === 0 &&
  WC.enemyMeleeArmorIgnore("unarmed", 6) === 0 &&
  WC.enemyMeleeArmorIgnore(null, 6) === 0);

// --- riders: params, caps, no stacking ---
{
  const fire = WC.enemyRiderParams("fire", 34, 1);
  const ice = WC.enemyRiderParams("ice", 28, 1);
  const bolt = WC.enemyRiderParams("lightning", 52, 1);
  const poison = WC.enemyRiderParams("poison", 20, 1);
  const earth = WC.enemyRiderParams("earth", 60, 1);
  check("rider params fire burn2s/tick2, ice freeze.5, lightning slow2x.7, poison4s, earth knockback18",
    fire.effect === "burn" && fire.duration === 2 && fire.tickDamage === 2 &&
    ice.effect === "freeze" && ice.duration === .5 &&
    bolt.effect === "slow" && bolt.duration === 2 && bolt.slowMultiplier === .7 &&
    poison.effect === "poison" && poison.duration === 4 &&
    earth.effect === "knockback" && earth.knockback === 18);
  check("no rider for arcane/shadow/star/holy/water",
    ["arcane", "shadow", "star", "holy", "water"]
      .every(el => WC.enemyRiderParams(el, 50, 1).effect === null));
  check("tier scales rider duration (t3 x1.2, cap x1.5)",
    Math.abs(WC.enemyRiderParams("fire", 34, 3).duration - 2.4) < 1e-9 &&
    WC.enemyTierParams(20).statusDurationScale === 1.5);

  const target = {};
  WC.applyEnemyRider(target, fire);
  WC.applyEnemyRider(target, fire);
  WC.applyEnemyRider(target, { effect: "burn", duration: 99, tickDamage: 99 });
  check("burn refresh does not stack; caps 3s / tick3",
    target.burnTimer === 3 && target.burnDamage === 3 &&
    target.burnSource === "enemy");
  const frozen = {};
  for (let i = 0; i < 5; i++) WC.applyEnemyRider(frozen, ice);
  check("freeze capped at 0.8s under repeated hits",
    frozen.freezeTimer === .5);
  WC.applyEnemyRider(frozen, { effect: "freeze", duration: 99 });
  check("freeze absolute cap 0.8", frozen.freezeTimer === .8);
  const slowed = {};
  WC.applyEnemyRider(slowed, bolt);
  WC.applyEnemyRider(slowed, { effect: "slow", duration: 99, slowMultiplier: .9 });
  check("slow cap 3s, multiplier keeps the stronger .7",
    slowed.slowTimer === 3 && slowed.slowMultiplier === .7);
  const poisoned = {};
  WC.applyEnemyRider(poisoned, poison);
  WC.applyEnemyRider(poisoned, { effect: "poison", duration: 99, tickDamage: 99 });
  check("poison caps 6s / tick2",
    poisoned.poisonTimer === 6 && poisoned.poisonDamage === 2);
  check("knockback rider returns push, sets no timer",
    WC.applyEnemyRider({}, earth).knockback === 18);
  const staff = WC.deriveEnemyWeaponProfile(
    { name: "魔法の杖", magicStaff: true, damage: 24, range: 330,
      spells: [{ id: "ice", power: 28 }] },
    { baseDamage: 14 });
  check("enemy staff profile carries rider + null pen",
    staff.rider.effect === "freeze" && staff.penLevel === null);
}

// --- player staff element modifiers ---
check("staff modifiers fire aoe1.25 / ice frost1.4 / lightning chain+1 / arcane mp.9",
  WC.staffElementModifier({ name: "炎の杖", magicStaff: true }).aoeMult === 1.25 &&
  WC.staffElementModifier({ name: "氷の杖", magicStaff: true }).frostDurationMult === 1.4 &&
  WC.staffElementModifier({ name: "雷の杖", magicStaff: true }).chainBonus === 1 &&
  WC.staffElementModifier(
    { name: "魔法の杖", magicStaff: true, spells: [{ id: "heal" }] })
    .mpCostMult === .9);
check("element from spell; earth staff and non-staff get no modifier",
  WC.staffElementModifier(
    { name: "魔法の杖", magicStaff: true, spells: [{ id: "fireball" }] })
    .element === "fire" &&
  WC.staffElementModifier(
    { name: "魔法の杖", magicStaff: true, spells: [{ id: "earth" }] }) === null &&
  WC.staffElementModifier({ name: "AK-47" }) === null);
check("spellElement covers elemental families, null for heal",
  WC.spellElement("inferno") === "fire" &&
  WC.spellElement("blizzard") === "ice" &&
  WC.spellElement("plasmaBolt") === "lightning" &&
  WC.spellElement("heal") === null);

// --- boss telegraph params ---
check("ranged boss telegraphs nest.7/.8 summoner.6/.8 commander.55, melee none",
  WC.bossTelegraphParams("nest").shotWindup === .7 &&
  WC.bossTelegraphParams("nest").summonWindup === .8 &&
  WC.bossTelegraphParams("summoner").shotWindup === .6 &&
  WC.bossTelegraphParams("commander").shotWindup === .55 &&
  WC.bossTelegraphParams("brute") === null &&
  WC.bossTelegraphParams("shifter") === null);

// --- wiring ---
const expansion = read("efr_expansion.js");
const game = read("game.js");
const magic = read("efr_magic.js");
const durability = read("efr_durability.js");
check("enemy projectile carries penLevel + rider; hit applies both",
  expansion.includes("penLevel:profile.penLevel") &&
  expansion.includes("penetratedArmorDamage(") &&
  expansion.includes("getArmorProtectionLevel") &&
  expansion.includes("applyEnemyRider("));
check("boss shots carry pen/rider through spawnEnemyShot",
  expansion.includes("penLevel:opts.penLevel") &&
  expansion.includes("rider:opts.rider"));
check("protection level from hit part + shield 3",
  durability.includes("getArmorProtectionLevel") &&
  durability.includes("level=Math.max(level,3)"));
check("enemy melee blunt ignore wired in applyEnemyAttackToPlayer",
  game.includes("enemyMeleeArmorIgnore"));
check("player->enemy penetration uses the shared formula",
  game.includes("window.EFRWeaponClass.penetratedArmorDamage("));
check("boss telegraph state exists before shot; burst uses locked angle",
  game.includes("startBossShotTelegraph") &&
  game.includes("bossTelegraph={") &&
  game.includes("enemy.bossBurstAngle=angle") &&
  game.includes("startBossSummonTelegraph") &&
  expansion.includes("bossSummonTelegraph"));
check("no ranged boss fires without telegraph (no direct bossShootAtPlayer)",
  !game.includes("bossShootAtPlayer"));
check("staff modifiers wired (aoe/frost/chain/mp)",
  magic.includes("aoeMultiplier()") &&
  magic.includes("frostMultiplier()") &&
  magic.includes("staffModifier()?.chainBonus") &&
  magic.includes("staffMod?.mpCostMult"));
check("dead magic options connected; dead field names gone",
  magic.includes("burnDurationAdd") &&
  magic.includes("burnPowerMult") &&
  magic.includes("frostDurationMult") &&
  magic.includes("elementalMult") &&
  magic.includes("stationaryMult") &&
  magic.includes("spellPowerMult") &&
  !magic.includes("?.burnBoost") &&
  !magic.includes("?.freezeBoost"));
check("player poison/blind timers reset + snapshot",
  game.includes("player.poisonTimer=0") &&
  game.includes('"poisonTimer","poisonDamage","poisonTick","blindTimer"'));

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
