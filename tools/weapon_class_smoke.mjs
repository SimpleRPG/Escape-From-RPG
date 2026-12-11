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

console.log(`\nweapon_class_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
