#!/usr/bin/env node
// 防具バランス調整スモーク（2026-12-20、きりあ指示
// 「防具のバランス調整と敵にも適用されるようにして」）。
// 1) 割合軽減: 防護-貫通の差1で10%・差2で20%・差3以上で上限30%、
//    貫通≧防護ではなし。固定軽減の後に乗算する二段構え。
// 2) 頭防具の防護帯: 帯4（フルフェイス/重装）=防護4、
//    帯5（アサルト）=防護5。夜視ゴーグルは上げない。
// 3) 敵防具分布: 武装兵・狙撃兵級は防護2〜3が中央値になり、
//    被弾はプレイヤーと同じ部位抽選で当たった部位だけが効く。
// 4) ティアで敵防具レア度も上がり、ドロップはレア度-1。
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
const near = (a, b) => Math.abs(a - b) < 1e-9;

// --- 割合軽減の式（efr_weapon_class.js 正本） ---
const sandbox = { window: {}, module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(read("efr_weapon_class.js"), sandbox);
const WC = sandbox.module.exports;

check("percent reduction 0/0/10/20/30/30 by protection-pen diff",
  WC.armorPercentReduction(4, 3) === 0 &&
  WC.armorPercentReduction(3, 3) === 0 &&
  near(WC.armorPercentReduction(3, 4), .10) &&
  near(WC.armorPercentReduction(2, 4), .20) &&
  near(WC.armorPercentReduction(1, 4), .30) &&
  near(WC.armorPercentReduction(1, 6), .30) &&
  WC.armorPercentReduction(null, 6) === 0);

// スナイパー51（貫通4）: 帯5胴（軽減12・防護6）は
// (51-12+鈍器1)*0.8=32。帯3胴（軽減7・防護3）は貫通が上なので
// 割合なしで 51-1.75=49.25（序盤の危なさは残る）。
const sniperBand5 = WC.penetratedArmorDamage(51, 12, 4, 6);
const sniperBand3 = WC.penetratedArmorDamage(51, 7, 4, 3);
check("sniper 51 vs band5 chest (red12/prot6) = 32",
  near(sniperBand5.damage, 32) && near(sniperBand5.percentReduction, .2),
  JSON.stringify(sniperBand5));
check("sniper 51 vs band3 chest (red7/prot3) = 49.25, no percent",
  near(sniperBand3.damage, 49.25) && sniperBand3.percentReduction === 0,
  JSON.stringify(sniperBand3));
// 小ダメージは固定軽減が主: ピストル12（貫通1）vs 帯3胴は
// (12-7+1)*0.8=4.8。最低1は割合適用後も守る。
check("pistol 12 vs band3 chest = 4.8, min 1 kept",
  near(WC.penetratedArmorDamage(12, 7, 1, 3).damage, 4.8) &&
  WC.penetratedArmorDamage(3, 12, 1, 6).damage === 1);
// 杖（貫通なし）は割合なしで固定軽減のみ。
check("staff (no pen) keeps plain fixed reduction",
  WC.penetratedArmorDamage(22, 12, null, 6).damage === 10);

// --- 頭防具の防護帯（game.js armorProtectionLevelFor 正本） ---
const game = read("game.js");
const protFnSrc = game.slice(
  game.indexOf("function armorProtectionLevelFor(item){"),
  game.indexOf("\nfunction ensureArmorProgression"));
const armorProtectionLevelFor =
  vm.runInNewContext(protFnSrc + "\narmorProtectionLevelFor;");
check("head band4 = protection 4, band5 = protection 5",
  armorProtectionLevelFor({ name: "フルフェイスヘルメット", reduction: 6 }) === 4 &&
  armorProtectionLevelFor({ name: "重装ヘルメット", reduction: 7 }) === 4 &&
  armorProtectionLevelFor({ name: "アサルトヘルメット", reduction: 7 }) === 5);
check("head band3 stays 3, night vision not raised",
  armorProtectionLevelFor({ name: "防弾ヘルメット", reduction: 5 }) === 3 &&
  armorProtectionLevelFor({ name: "戦術ヘルメット", reduction: 6 }) === 3 &&
  armorProtectionLevelFor({ name: "夜視ゴーグル", reduction: 1 }) === 1);
check("existing save protection only raised, never lowered (wiring)",
  game.includes("item.protectionLevel=Math.max(") &&
  read("efr_durability.js").includes("armorProtectionLevelFor"));

// --- 敵防具分布（efr_loot.js を vm で実行） ---
function extractLiteral(src, marker) {
  const start = src.indexOf(marker);
  let i = start + marker.length;
  while (/\s/.test(src[i])) i++;
  const open = src[i], close = open === "{" ? "}" : "]";
  let depth = 0, inStr = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (inStr) {
      if (c === "\\") j++;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return src.slice(i, j + 1);
    }
  }
  throw new Error("unterminated: " + marker);
}
const equipmentCatalog = vm.runInNewContext(
  "(" + extractLiteral(game, "const equipmentCatalog=") + ")");
const catalogByName = new Map(equipmentCatalog.map(x => [x.name, x]));
const RARITY_MULT = [1, 1.08, 1.18, 1.30, 1.45];

const lootSandbox = {
  console,
  window: {
    EFRWeaponClass: WC,
    EFRCombat: { weapons: [] },
    EFRMagic: { makeStaff: () => ({ name: "魔法の杖", kind: "weapon",
      magicStaff: true, damage: 24, baseDamage: 24, range: 330,
      spells: [{ id: "ice", power: 28 }] }) }
  },
  weaponClassOf: WC.weaponClassOf,
  catalogItem: name => {
    const base = catalogByName.get(name);
    if (!base) return { name, kind: "weapon", damage: 30, range: 50,
      cooldown: .4, knockback: 8, rarity: 1, baseDamage: 30 };
    const item = { ...base, rarity: 1 };
    if (item.kind === "armor") {
      item.baseReduction = item.reduction;
      item.protectionLevel = armorProtectionLevelFor(item);
    }
    return item;
  },
  applyWeaponProgression: item => item,
  applyArmorProgression: item => {
    if (item && item.kind === "armor") {
      item.reduction = Math.round(
        (item.baseReduction ?? item.reduction) *
        RARITY_MULT[(item.rarity || 1) - 1]);
    }
    return item;
  },
  applyBackpackProgression: item => item
};
lootSandbox.window.window = lootSandbox.window;
vm.createContext(lootSandbox);
vm.runInContext(read("efr_spec_tables.js"), lootSandbox);
vm.runInContext(
  read("efr_loot.js") +
  ";globalThis.__loot={assignEnemyGear,enemyGearReduction," +
  "enemyGearLootItems};",
  lootSandbox);
const loot = lootSandbox.__loot;

let seed = 20261220;
const rand = () => {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

function sampleEnemies(role, name, hp, tier = 1, n = 4000) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const e = { role, key: role, name, hp, maxHp: hp,
      damage: 8, contactDamage: 10, range: 300,
      elite: rand() < .06 };
    loot.assignEnemyGear(e, rand, { tier });
    out.push(e);
  }
  return out;
}
function armorStats(enemies) {
  const any = enemies.filter(e =>
    ["head", "chest", "legs"].some(s => e.gear.armor[s])).length /
    enemies.length;
  const maxProt = enemies.map(e => Math.max(0,
    ...["head", "chest", "legs"].map(s =>
      e.gear.armor[s]?.protectionLevel || 0)));
  // 部位抽選（頭20/胴60/脚20）でのハンドガン28・貫通1の期待値
  let dmg = 0;
  for (const e of enemies) {
    for (const [slot, w] of [["head", .2], ["chest", .6], ["legs", .2]]) {
      const piece = e.gear.armor[slot];
      dmg += w * WC.penetratedArmorDamage(
        28, piece?.reduction || 0, 1,
        piece?.protectionLevel || 0).damage;
    }
  }
  return { any, medianProt: median(maxProt), handgun: dmg / enemies.length };
}

const rifle = armorStats(sampleEnemies("rifle", "武装兵", 90));
const sniper = armorStats(sampleEnemies("sniper", "狙撃兵", 70));
console.log("rifle:", JSON.stringify(rifle), "sniper:", JSON.stringify(sniper));
check("soldier armor: worn >=80%, median max protection >=2",
  rifle.any >= .80 && rifle.medianProt >= 2, JSON.stringify(rifle));
check("sniper armor: worn >=90%, median max protection >=3",
  sniper.any >= .90 && sniper.medianProt >= 3, JSON.stringify(sniper));
check("enemy armor is not decoration: handgun 28 expected < 25 both",
  rifle.handgun < 25 && sniper.handgun < 25,
  `rifle=${rifle.handgun} sniper=${sniper.handgun}`);

// 部位指定の軽減（合計ではなく当たった部位だけ）
{
  const e = { gear: { armor: {
    head: { name: "防弾ヘルメット", reduction: 5, protectionLevel: 3 },
    chest: { name: "防弾チョッキ", reduction: 7, protectionLevel: 3 },
    legs: null } } };
  check("enemyGearReduction hit-slot vs total",
    loot.enemyGearReduction(e, "head") === 5 &&
    loot.enemyGearReduction(e, "chest") === 7 &&
    loot.enemyGearReduction(e, "legs") === 0 &&
    loot.enemyGearReduction(e) === 12);
}

// ティアで防具レア度が上がり、ドロップはレア度-1
{
  const tiered = sampleEnemies("sniper", "狙撃兵", 70, 5, 2000);
  const rarities = tiered.flatMap(e =>
    ["head", "chest", "legs"].map(s => e.gear.armor[s]?.rarity || 0))
    .filter(r => r > 0);
  check("tier 5 enemy armor rarity rises above 1 sometimes",
    rarities.some(r => r > 1),
    `max=${Math.max(...rarities)}`);
  const dropEnemy = { gear: { weapon: null, backpack: null, armor: {
    head: null, legs: null,
    chest: { name: "防弾チョッキ", kind: "armor", reduction: 8,
      baseReduction: 7, rarity: 3, protectionLevel: 3 } } } };
  const dropped = loot.enemyGearLootItems(dropEnemy, []);
  const droppedAgain = loot.enemyGearLootItems(dropEnemy, []);
  check("armor drop rarity = equipped rarity - 1, not twice",
    dropped[0].rarity === 2 && droppedAgain[0].rarity === 2);
}

// 配線: 敵被弾も部位抽選＋共通式
check("enemy damage uses hit-slot roll + shared formula (wiring)",
  game.includes("enemyGearReduction(target,hitSlot)") &&
  game.includes("enemyArmorProtectionLevel(target,hitSlot)") &&
  game.includes("resolveHitLocation"));

console.log(`\narmor_balance_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
