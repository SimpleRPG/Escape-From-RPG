// Weapon class table + enemy derivation smoke test.
// Usage: node tools/weapon_class_smoke.mjs
// Loads efr_weapon_class.js in a vm sandbox (it is a plain browser
// script) and cross-checks the class table against the weapon names
// that actually exist in game.js / efr_expansion.js /
// efr_base_integration.js, so a new weapon without a class entry
// fails here instead of silently falling back.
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
const info = WC.weaponClassInfo;

// --- collect the real weapon names from the game sources ---
const game = read("game.js");
const expansion = read("efr_expansion.js");
const integration = read("efr_base_integration.js");

const catalogBlock = game.slice(
  game.indexOf("const equipmentCatalog=["),
  game.indexOf("\n];", game.indexOf("const equipmentCatalog=["))
);
const meleeNames = [...catalogBlock.matchAll(/\{name:"([^"]+)",kind:"weapon"/g)]
  .map(m => m[1]);

const weaponsBlock = expansion.slice(
  expansion.indexOf("weapons: ["),
  expansion.indexOf("],\n    ammo:")
);
const gunRows = [...weaponsBlock.matchAll(
  /\["([^"]+)",([\d.]+),(\d+),([\d.]+),(\d+),(?:"([^"]+)"|null)/g
)];
const gunNames = gunRows.filter(r => r[6]).map(r => r[1]);

const bowNames = [...integration.matchAll(
  /make:\(\)=>\(\{name:"([^"]+)",kind:"firearm",isBow:true/g
)].map(m => m[1]);
const throwableNames = [...integration.matchAll(
  /make:\(\)=>\(\{name:"([^"]+)",kind:"throwable"/g
)].map(m => m[1]);
const shieldNames = [...integration.matchAll(
  /make:\(\)=>\(\{name:"([^"]+)",kind:"weapon",slotType:"weapon",isShield:true/g
)].map(m => m[1]);
const staffNames = [
  "魔法の杖",
  ...[...integration.matchAll(/makeElementalStaff\("([^"]+)"/g)].map(m => m[1])
];

const bowClass = bowNames.filter(n => info(n).class === "bow");
const crossbowClass = bowNames.filter(n => info(n).class === "crossbow");
const allWeapons = [
  ...meleeNames, ...gunNames, ...bowNames,
  ...staffNames, ...shieldNames, ...throwableNames
];

check(`melee catalog is 57 (${meleeNames.length})`, meleeNames.length === 57);
check(`guns are 53 (${gunNames.length})`, gunNames.length === 53);
check(`bow 2 / crossbow 2 (${bowClass.length}/${crossbowClass.length})`,
  bowClass.length === 2 && crossbowClass.length === 2);
check(`staff 4 (${staffNames.length})`, staffNames.length === 4);
check(`shield 1 (${shieldNames.length})`, shieldNames.length === 1);
check(`throwable 6 (${throwableNames.length})`, throwableNames.length === 6);
check(`total weapons 125 (${allWeapons.length})`,
  new Set(allWeapons).size === 125);

const unregistered = allWeapons.filter(n => {
  const i = info({ name: n, kind: "weapon" });
  return !i.class || i.unregistered;
});
check("class table covers all 125, zero unregistered",
  unregistered.length === 0, unregistered.join(","));

const counts = {};
for (const n of allWeapons) counts[info(n).class] = (counts[info(n).class] || 0) + 1;
console.log("class counts:", JSON.stringify(counts));
const expectedCounts = {
  dagger: 8, sword: 7, katana: 8, greatsword: 5, spear: 7,
  blunt: 16, axe: 3, special: 3,
  pistol: 8, smg: 8, shotgun: 9, rifle: 8,
  marksman: 7, sniper: 6, bolt: 7,
  bow: 2, crossbow: 2, staff: 4, shield: 1, throwable: 6
};
check("per-class counts match design",
  JSON.stringify(counts) === JSON.stringify(expectedCounts) ||
  Object.entries(expectedCounts).every(([k, v]) => counts[k] === v));

// --- spot checks: formerly inconsistent / default-falling weapons ---
check("AR-10 is marksman", info("AR-10").class === "marksman");
check("AR-10 aim profile is marksman profile",
  info("AR-10").aimProfile.maxSpread === 0.0885);
check("named pistol gets pistol profile (not default)",
  info("Glock 26").aimProfile.maxSpread === 0.09375 &&
  info("Glock 26").profile.noise === 240);
check("named shotgun pellets/falloff",
  info("M870").pellets === 6 &&
  info("M870 バックショット").pellets === 8 &&
  info("ベネリ M3 スラッグ").pellets === 1 &&
  info("SPAS-12").profile.falloff.start === .35);
check("bolt projectile speed/noise",
  info("Kar98k").projectileSpeed === 3400 &&
  info("Kar98k").profile.noise === 370);
check("composite bow keeps its own aim/speed",
  info("コンポジットボウ").projectileSpeed === 520 &&
  info("コンポジットボウ").aimProfile.maxSpread === 0.1888 &&
  info("狩猟弓").projectileSpeed === 420);

// --- two-handed set is exactly the old 16 ---
const twoHanded = meleeNames.filter(n => info(n).twoHanded);
check(`two-handed melee is 16 (${twoHanded.length})`, twoHanded.length === 16,
  twoHanded.join(","));

// --- melee family preserved from the old name inference ---
const oldFamily = n => {
  if (/ナイフ|短剣|ダガー/.test(n)) return "dash";
  if (/斧/.test(n)) return "spin";
  if (/ハンマー|モーニングスター/.test(n)) return "slam";
  if (/バット|棍棒|クラブ/.test(n)) return "swing";
  if (/パイプ|槍/.test(n)) return "thrust";
  if (/大剣|薙刀/.test(n)) return "cleave";
  if (/マチェット|剣|刀|トンファー/.test(n)) return "triple";
  return "swing";
};
const familyDiff = meleeNames.filter(n => info(n).family !== oldFamily(n));
check("melee family matches old inference for all 57",
  familyDiff.length === 0, familyDiff.join(","));

// --- fallback order: flags first, then table, then stat estimate ---
check("flag magicStaff wins over name",
  info({ name: "日本刀", kind: "weapon", magicStaff: true,
         spells: [{ id: "fire", power: 34 }] }).class === "staff" &&
  info({ name: "日本刀", kind: "weapon", magicStaff: true,
         spells: [{ id: "fire", power: 34 }] }).element === "fire");
check("flag isShield / isBow / throwable",
  info({ name: "x", kind: "weapon", isShield: true }).class === "shield" &&
  info({ name: "x", kind: "firearm", isBow: true }).class === "bow" &&
  info({ name: "x", kind: "firearm", isBow: true, ammoType: "ボルト" })
    .class === "crossbow" &&
  info({ name: "x", kind: "throwable", effect: "smoke" }).effect === "smoke");
check("staff element from spells / table",
  info("炎の杖").element === "fire" &&
  info({ name: "魔法の杖", kind: "weapon", magicStaff: true,
         spells: [{ id: "ice", power: 28 }] }).element === "ice");
const estimated = info({ name: "未知の銃", kind: "firearm", damage: 20,
  range: 280, cooldown: .12, magSize: 30 });
check("unknown weapon estimated with unregistered flag",
  estimated.class === "smg" && estimated.unregistered === true);
check("non-weapon has no class",
  info({ name: "鉄くず", kind: "material" }).class === null);
check("no weapon is unarmed", info(null).class === "unarmed");

// ===== stage 2: enemy derivation + tier =====
const derive = WC.deriveEnemyWeaponProfile;
const gun = (name, damage, range, magSize, extra = {}) =>
  ({ name, kind: "firearm", damage, range, magSize, ...extra });
const meleeW = (name, damage, range, extra = {}) =>
  ({ name, kind: "weapon", damage, range, ...extra });

const dagger = derive(meleeW("ナイフ", 22, 42), { baseContactDamage: 10 });
check("dagger: fast single swing, coeff .5",
  dagger.damage === 11 && dagger.swing.windup === .28 &&
  dagger.swing.arcDeg === 60 && dagger.swing.range === 48 &&
  dagger.swing.recover === .35 && dagger.burst === 1);
const great = derive(meleeW("大剣", 58, 56), { baseContactDamage: 10 });
check("greatsword swing",
  great.swing.windup === .62 && great.swing.arcDeg === 130 &&
  great.swing.range === 64 && great.swing.recover === .80);
const spear = derive(meleeW("槍", 30, 70), { baseContactDamage: 10 });
check("spear: line arc, weapon range, preferred 80%",
  spear.swing.arcDeg === 40 && spear.swing.range === 70 &&
  spear.preferredDistance === 56 && spear.retreatWhenClosed === true);
const blunt = derive(meleeW("ハンマー", 42, 42, { knockback: 18 }),
  { baseContactDamage: 10 });
check("blunt knockback", blunt.swing.knockback >= 12 &&
  blunt.swing.windup === .50 && blunt.swing.recover === .65);

const pistol = derive(gun("ハンドガン", 28, 250, 12), { baseDamage: 6 });
check("pistol aim/cycle/preferred",
  pistol.damage === 14 && pistol.aimTime === .3 &&
  pistol.cycleCooldown === 1.6 && pistol.preferredDistance === 160);
const smg = derive(gun("SMG", 18, 260, 30), { baseDamage: 8 });
check("smg coeff .35, 3-round burst, close no-retreat",
  smg.coefficient === .35 && smg.burst === 3 &&
  smg.damage === 6 && smg.noRetreat === true &&
  smg.preferredDistance >= 60 && smg.preferredDistance <= 140);
const shotgun = derive(gun("ショットガン", 52, 190, 6, { pellets: 6 }),
  { baseDamage: 8 });
check("shotgun pellets total ~x0.5, pump cycle, close no-retreat",
  shotgun.pellets === 6 && shotgun.totalDamage >= 24 &&
  shotgun.totalDamage <= 26 && shotgun.cycleCooldown === 1.6 &&
  shotgun.noRetreat === true);
const sniper = derive(gun("スナイパーライフル", 95, 650, 5),
  { baseDamage: 24 });
check("sniper aim line, clamped range/preferred",
  sniper.aimLine === true && sniper.aimTime === 1.4 &&
  sniper.cycleCooldown === 3.2 && sniper.range === 560 &&
  sniper.preferredDistance === 420 && sniper.preferredIndoor === 260);
const bolt = derive(gun("ボルトアクション", 125, 720, 4),
  { baseDamage: 24 });
check("bolt aim/cycle", bolt.aimTime === 1.2 && bolt.cycleCooldown === 3.6);
const bow = derive({ name: "狩猟弓", kind: "firearm", isBow: true,
  damage: 38, range: 360, magSize: 1 }, { baseDamage: 6 });
check("bow charge telegraph", bow.chargeTelegraph === true && bow.aimTime > 0);
const staff = derive({ name: "魔法の杖", kind: "weapon", magicStaff: true,
  damage: 24, range: 330, spells: [{ id: "fire", power: 34 }] },
  { baseDamage: 14 });
check("staff spell power x0.4 + element rider data",
  staff.coefficient === .4 && staff.damage === 14 &&
  staff.element === "fire" && staff.rider.effect === "burn" &&
  staff.aimTime === 1.1 && staff.preferredDistance === 240);
const staffCap = derive({ name: "魔法の杖", kind: "weapon",
  magicStaff: true, damage: 24, range: 330,
  spells: [{ id: "meteor", power: 120 }] }, { baseDamage: 14 });
check("staff spell power capped", staffCap.damage === 22);

// tier formula: normal identity, monotonic, coeff passes 1.0
const t1 = WC.enemyTierParams(1);
check("normal tier is identity",
  t1.damageCoeffScale === 1 && t1.hpScale === 1 &&
  t1.aimSpeedScale === 1 && t1.gearBandBonus === 0 &&
  t1.rarityAllowance === 1);
let monotonic = true;
for (let n = 2; n <= 12; n++) {
  const a = WC.enemyTierParams(n - 1), b = WC.enemyTierParams(n);
  if (!(b.damageCoeffScale > a.damageCoeffScale &&
        b.hpScale > a.hpScale &&
        b.aimSpeedScale >= a.aimSpeedScale &&
        b.gearBandBonus >= a.gearBandBonus &&
        b.rarityAllowance >= a.rarityAllowance)) monotonic = false;
}
check("tier formula monotonic to tier 12", monotonic);
check("damage coefficient passes 1.0 at high tier",
  derive(gun("アサルトライフル", 24, 300, 30), { tier: 7 })
    .coefficient > 1);
check("tier aim speed shortens aim but keeps floor",
  derive(gun("スナイパーライフル", 95, 650, 5), { tier: 10 }).aimTime >= .6 &&
  derive(gun("スナイパーライフル", 95, 650, 5), { tier: 10 }).aimTime < 1.4);

// ===== stage 2: pools + assignment (efr_loot.js in vm) =====
const lootSandbox = {
  console,
  window: {
    EFRWeaponClass: WC,
    EFRCombat: { weapons: gunRows.map(r => [
      r[1], Number(r[2]), Number(r[3]), Number(r[4]), Number(r[5]), r[6]
    ]) },
    EFRMagic: { makeStaff: () => ({ name: "魔法の杖", kind: "weapon",
      magicStaff: true, damage: 24, baseDamage: 24, range: 330,
      spells: [{ id: "ice", power: 28 }] }) }
  },
  weaponClassOf: WC.weaponClassOf,
  catalogItem: name => ({ name, kind: "weapon", damage: 30, range: 50,
    cooldown: .4, knockback: 8, rarity: 1, baseDamage: 30 }),
  applyWeaponProgression: item => item,
  applyArmorProgression: item => item,
  applyBackpackProgression: item => item
};
lootSandbox.window.window = lootSandbox.window;
vm.createContext(lootSandbox);
vm.runInContext(read("efr_spec_tables.js"), lootSandbox);
vm.runInContext(
  read("efr_loot.js") +
  ";globalThis.__loot={ENEMY_WEAPON_CLASS_WEIGHTS,rollEnemyWeaponClass," +
  "assignEnemyGear,enemyGearLootItems,setEnemyDifficultyTier};",
  lootSandbox);
const loot = lootSandbox.__loot;
check("pools include shotgun for soldier/raider",
  loot.ENEMY_WEAPON_CLASS_WEIGHTS.rifle.shotgun > 0 &&
  loot.ENEMY_WEAPON_CLASS_WEIGHTS.melee.shotgun > 0);
check("pools include bow/crossbow for scout/sniper",
  loot.ENEMY_WEAPON_CLASS_WEIGHTS.scout.bow > 0 &&
  loot.ENEMY_WEAPON_CLASS_WEIGHTS.scout.crossbow > 0 &&
  loot.ENEMY_WEAPON_CLASS_WEIGHTS.sniper.bow > 0 &&
  loot.ENEMY_WEAPON_CLASS_WEIGHTS.sniper.crossbow > 0);

// deterministic rng cycling through values
const seqRng = values => {
  let i = 0;
  return () => values[i++ % values.length];
};
const soldier = { role: "rifle", key: "rifle", name: "武装兵", hp: 90,
  maxHp: 90, speed: 34, range: 300, damage: 8, contactDamage: 10 };
loot.assignEnemyGear(soldier, seqRng([.01, .5, .5, .99, .99, .99, .99]));
check("assignment derives profile + keeps normal-tier HP",
  !!soldier.weaponProfile && soldier.maxHp === 90 &&
  soldier.hp === 90 && soldier.appliedTier === 1);
const bypass = { hp: 70, maxHp: 70, speed: 52, name: "召喚された眷属",
  contactDamage: 10, role: "melee" };
loot.assignEnemyGear(bypass, seqRng([.5, .5, .5, .99, .99, .99]));
check("bypass spawn (minion-like) gets gear + profile",
  !!bypass.gear && !!bypass.weaponProfile);
const tiered = { role: "rifle", key: "rifle", hp: 90, maxHp: 90,
  damage: 8, contactDamage: 10, range: 300 };
loot.assignEnemyGear(tiered, seqRng([.5, .5, .5, .99, .99, .99]),
  { tier: 3 });
check("tier 3 scales HP and rarity allowance applies",
  tiered.maxHp === Math.round(90 * 1.7) && tiered.appliedTier === 3);
const dropEnemy = { gear: { weapon: { name: "AK-47", kind: "firearm",
  damage: 24, baseDamage: 22, rarity: 3 }, armor: {}, backpack: null } };
const dropped = loot.enemyGearLootItems(dropEnemy, []);
check("drop weapon rarity is equipped rarity - 1",
  dropped[0].rarity === 2);
const droppedAgain = loot.enemyGearLootItems(dropEnemy, []);
check("drop rarity not decremented twice", droppedAgain[0].rarity === 2);

// ===== stage 2: enemyCombat aim line / burst / pellets / reload =====
const expSandbox = {
  console,
  setInterval: () => 0,
  performance: { now: () => 0 },
  window: { EFRWeaponClass: WC }
};
expSandbox.window.window = expSandbox.window;
vm.createContext(expSandbox);
vm.runInContext(read("efr_expansion.js"), expSandbox);
const combat = expSandbox.window.EFRCombat;
const player = { x: 300, y: 0, r: 12, hp: 100 };
expSandbox.window.EFRGame = {
  player, enemies: [], running: true,
  enemyCanSeePlayer: () => true,
  addScreenShake: () => {},
  equippedWeapon: () => ({ name: "素手", kind: "weapon", range: 38 })
};
const mkEnemy = (weapon, base) => {
  const e = { x: 0, y: 0, r: 15, hp: 80, maxHp: 80, detection: 1,
    gear: { weapon }, rangedTimer: 0, ...base };
  e.weaponProfile = derive(weapon, base);
  e.range = e.weaponProfile.range;
  return e;
};
combat.projectiles.length = 0;
const sniperEnemy = mkEnemy(gun("ボルトアクション", 125, 720, 4,
  { ammo: 4 }), { baseDamage: 24, baseContactDamage: 10 });
combat.enemyCombat(sniperEnemy, .01);
check("sniper aim line state exists while aiming",
  sniperEnemy.aiming === true && sniperEnemy.aimLine === true &&
  sniperEnemy.aimTimer > 1);
combat.enemyCombat(sniperEnemy, 2);
check("bolt fires one fast projectile after aim",
  combat.projectiles.length === 1 &&
  combat.projectiles[0].speed === 3400 &&
  sniperEnemy.aimLine === false);

combat.projectiles.length = 0;
const smgEnemy = mkEnemy(gun("SMG", 18, 260, 30, { ammo: 2 }),
  { baseDamage: 8, baseContactDamage: 10 });
player.x = 150;
combat.enemyCombat(smgEnemy, .01);       // start aim
combat.enemyCombat(smgEnemy, 1);         // fire round 1
combat.enemyCombat(smgEnemy, .2);        // burst round 2
combat.enemyCombat(smgEnemy, .2);        // burst round 3 -> empty -> reload
check("smg fires 3-round burst and consumes magazine",
  combat.projectiles.length === 3 && smgEnemy.gear.weapon.ammo === 0);
check("empty magazine starts reload, no aim during reload",
  smgEnemy.reloadTimer > 0);
combat.enemyCombat(smgEnemy, 5);
check("reload refills magazine", smgEnemy.gear.weapon.ammo === 30 &&
  !(smgEnemy.reloadTimer > 0));

combat.projectiles.length = 0;
const shotgunEnemy = mkEnemy(gun("ショットガン", 52, 190, 6,
  { pellets: 6, ammo: 6 }), { baseDamage: 8, baseContactDamage: 10 });
player.x = 100;
combat.enemyCombat(shotgunEnemy, .01);
combat.enemyCombat(shotgunEnemy, 1);
check("shotgun fires 6 pellets", combat.projectiles.length === 6 &&
  shotgunEnemy.gear.weapon.ammo === 5);

console.log(`\nweapon_class_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
