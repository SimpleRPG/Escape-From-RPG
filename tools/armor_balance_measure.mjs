#!/usr/bin/env node
// armor_balance_measure.mjs — 防具バランス実測（2026-12-20）。
// 使い方: node tools/armor_balance_measure.mjs [--json <path>]
// ゲームコードは変更しない。現行ソースの表・式をそのまま読み込み、
// 敵生成（種別→武器クラス抽選→実武器→クラス導出）と被弾解決
// （部位抽選 頭20/胴60/脚20 → 貫通すり抜け → 鈍器8%・最低1）を
// 乱数シード固定で再現して、防具あり/なし・帯域・レア度・ティア別の
// 被ダメージと「HP100で何回（トリガー/振り）耐えるか」を出す。
//
// 前提（実機体感とは別物として読むこと）:
//  - 散弾は全ペレット命中、SMGは3点バースト全弾命中。
//  - 距離減衰はクラス別の好適距離（preferredDistance）で評価。
//  - 食事/スキル/オプション/魔法バフ等の%軽減は無し。盾なし（別枠で注記）。
//  - 強個体6%込み（addWorldLoot の順序: 基礎値x1.4 → 装備抽選）。
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const game = read("game.js");
const loot = read("efr_loot.js");
const expansion = read("efr_expansion.js");
const magic = read("efr_magic.js");

// --- 武器クラス表・導出・貫通式は正本モジュールをそのまま使う ---
const sandbox = { window: {}, module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(read("efr_weapon_class.js"), sandbox);
const WC = sandbox.module.exports;

// --- ソースから表を切り出して評価する（手書きコピーを持たない） ---
function extractLiteral(src, marker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error("marker not found: " + marker);
  let i = start + marker.length;
  while (/\s/.test(src[i])) i++;
  const open = src[i];
  const close = open === "{" ? "}" : "]";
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
    else if (c === close) { depth--; if (depth === 0) return src.slice(i, j + 1); }
  }
  throw new Error("unterminated literal: " + marker);
}
const evalLit = (src, marker) => vm.runInNewContext("(" + extractLiteral(src, marker) + ")");

const equipmentCatalog = evalLit(game, "const equipmentCatalog=");
const EXPANDED_LOOT_POOLS = evalLit(loot, "const EXPANDED_LOOT_POOLS=");
const ENEMY_GEAR_BASE_POOLS = evalLit(loot, "const ENEMY_GEAR_BASE_POOLS=");
const ENEMY_WEAPON_CLASS_WEIGHTS = evalLit(loot, "const ENEMY_WEAPON_CLASS_WEIGHTS=");
const ENEMY_BOW_STAT_ROWS = evalLit(loot, "const ENEMY_BOW_STAT_ROWS=");
const gunRows = evalLit(expansion, "weapons:");
const enemyTypes = evalLit(expansion, "enemyTypes:");
const ENEMY_COMPOSITION = evalLit(expansion, "const ENEMY_COMPOSITION=");
// 杖のスペル威力プール（SPELLS + EXTRA_SPELLS の power 一覧）
const spellPowers = [
  ...extractLiteral(magic, "const SPELLS=").matchAll(/power:(\d+)/g),
  ...extractLiteral(magic, "const EXTRA_SPELLS=").matchAll(/power:(\d+)/g),
].map(m => Number(m[1]));

// 防護レベルの決定関数も game.js の正本をそのまま評価する
const protFnSrc = game.slice(
  game.indexOf("function armorProtectionLevelFor(item){"),
  game.indexOf("\nfunction ensureArmorProgression")
);
const armorProtectionLevelFor = vm.runInNewContext(protFnSrc + "\narmorProtectionLevelFor;");

// --- 乱数（シード固定で再現可能に） ---
let seed = 20261220;
const rand = () => {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const pick = arr => arr[Math.floor(rand() * arr.length)];
function pickWeighted(entries) { // [[値,重み],...]
  let total = 0; for (const e of entries) total += e[1];
  let roll = rand() * total;
  for (const e of entries) { roll -= e[1]; if (roll < 0) return e[0]; }
  return entries[entries.length - 1][0];
}
const quantile = (sorted, q) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : NaN;
const median = a => quantile([...a].sort((x, y) => x - y), .5);
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const fmt = (v, d = 1) => Number.isFinite(v) ? v.toFixed(d) : "-";

// --- カタログ ---
const catalogByName = new Map(equipmentCatalog.map(x => [x.name, x]));
const RARITY_MULT = [1, 1.08, 1.18, 1.30, 1.45]; // armorRarityMultiplier / WEAPON_RARITY_MULTIPLIERS
const armorReduction = (piece, rarity = 1, level = 1) =>
  Math.round(piece.reduction * (1 + (level - 1) * .05) * RARITY_MULT[rarity - 1]);

function bandPool(poolName, band) {
  const merged = [
    ...(EXPANDED_LOOT_POOLS[poolName] || []),
    ...(ENEMY_GEAR_BASE_POOLS[poolName] || []),
  ];
  for (let b = Math.max(1, band); b >= 1; b--) {
    const names = merged.filter(e => e.band === b).map(e => e.name);
    if (names.length) return names;
  }
  return merged.map(e => e.name);
}

// 帯域ごとの代表防具セット（部位ごとに軽減の中央値の品、レア度1・Lv1）
function representativeSet(band, rarity = 1, level = 1) {
  const set = {};
  for (const slot of ["head", "chest", "legs"]) {
    const pieces = bandPool(slot, band)
      .map(n => catalogByName.get(n)).filter(Boolean)
      .sort((a, b) => a.reduction - b.reduction);
    const piece = pieces[Math.floor(pieces.length / 2)];
    set[slot] = {
      name: piece.name,
      reduction: armorReduction(piece, rarity, level),
      protection: armorProtectionLevelFor(piece),
      durability: piece.durability,
    };
  }
  return set;
}
const SETS = [
  ["なし", null],
  ["帯1", representativeSet(1)],
  ["帯2", representativeSet(2)],
  ["帯3", representativeSet(3)],
  ["帯4", representativeSet(4)],
  ["帯5", representativeSet(5)],
  ["帯5★5", representativeSet(5, 5, 1)],
  ["帯5★5Lv10", representativeSet(5, 5, 10)],
];

// --- 敵生成の再現（efr_loot.js rollEnemyGear / applyEnemyDerivation） ---
function buildWeapon(cls, bandShift, tierParams) {
  if (!cls || cls === "none") return null;
  let weapon = null;
  if (cls === "staff") {
    const count = 1 + Math.floor(rand() * 3);
    const spells = Array.from({ length: count }, () => ({ power: pick(spellPowers) }));
    weapon = { name: "魔法の杖", kind: "weapon", magicStaff: true, damage: 24, spells };
  } else if (cls === "bow" || cls === "crossbow") {
    const name = pick(WC.weaponNamesByClass(cls));
    const row = ENEMY_BOW_STAT_ROWS[name];
    weapon = { name, kind: "firearm", isBow: true, damage: row.damage, range: row.range, magSize: row.magSize, ammoType: row.ammoType };
  } else if (WC.WEAPON_CLASS_PROFILES[cls]?.category === "melee") {
    weapon = null; // 帯域は呼び出し側（種別依存）で決める
  } else {
    const name = pick(WC.weaponNamesByClass(cls));
    const row = gunRows.find(x => x[0] === name);
    if (!row) return null;
    weapon = { name: row[0], kind: "firearm", damage: row[1], range: row[2], magSize: row[4], ammoType: row[5] };
    const pellets = WC.weaponClassInfo(name).pellets;
    if (pellets > 1) weapon.pellets = pellets;
  }
  if (weapon && tierParams.rarityAllowance > 1) {
    const rarity = Math.min(tierParams.rarityAllowance,
      1 + Math.floor(rand() * rand() * tierParams.rarityAllowance));
    weapon.damage = Math.round(weapon.damage * RARITY_MULT[rarity - 1]);
  }
  return weapon;
}
function buildMelee(cls, typeKey, bandShift, tierParams) {
  const band = pickWeighted(typeKey === "unarmed" ? [[1, 1]] : [[1, 3], [2, 1]]) + bandShift;
  for (let b = Math.max(1, band); b >= 1; b--) {
    const names = bandPool("melee", b).filter(n => WC.weaponClassOf(n) === cls);
    if (names.length) {
      const item = catalogByName.get(pick(names));
      let damage = item.damage;
      if (tierParams.rarityAllowance > 1) {
        const rarity = Math.min(tierParams.rarityAllowance,
          1 + Math.floor(rand() * rand() * tierParams.rarityAllowance));
        damage = Math.round(damage * RARITY_MULT[rarity - 1]);
      }
      return { name: item.name, kind: "weapon", damage, range: item.range };
    }
  }
  return null;
}

function rollEnemy(type, tier = 1) {
  const tierParams = WC.enemyTierParams(tier);
  const elite = rand() < .06; // ELITE_CHANCE（addWorldLoot 経路）
  const bandShift = (elite ? 1 : 0) + tierParams.gearBandBonus;
  const baseDamage = elite && type.damage > 0 ? Math.max(1, Math.round(type.damage * 1.4)) : type.damage;
  const baseContact = elite && type.contactDamage > 0
    ? Math.max(1, Math.round(type.contactDamage * 1.4)) : type.contactDamage;
  const weights = ENEMY_WEAPON_CLASS_WEIGHTS[
    type.key === "sniper" && elite ? "sniperElite" : type.key] || ENEMY_WEAPON_CLASS_WEIGHTS.melee;
  let weapon = null;
  for (let attempt = 0; attempt < 4 && !weapon; attempt++) {
    const cls = pickWeighted(Object.entries(weights));
    if (cls === "none") break;
    weapon = WC.WEAPON_CLASS_PROFILES[cls]?.category === "melee"
      ? buildMelee(cls, type.key, bandShift, tierParams)
      : buildWeapon(cls, bandShift, tierParams);
  }
  const profile = WC.deriveEnemyWeaponProfile(weapon, {
    tier, elite, baseDamage, baseContactDamage: baseContact,
  });
  // 敵自身の防具（プレイヤー→敵の評価用。部位ごとに抽選、レア度1）
  const gearTier = type.key === "sniper" ? 3
    : (type.key === "rifle" || type.key === "caster") ? 2
    : type.key === "unarmed" ? 0 : 1;
  // 2026-12-20防具調整後の分布（efr_loot.js rollEnemyGear と同じ）
  const armorChance = Math.min(.90,
    [.08, .30, .50, .60][gearTier] + (elite ? .20 : 0));
  const armorBandWeights = gearTier === 0 ? [[1, 1]]
    : gearTier === 1 ? [[1, 6], [2, 3], [3, 1]]
    : gearTier === 2 ? [[2, 5], [3, 5]] : [[3, 7], [4, 3]];
  let enemyReductionSum = 0, enemyProtection = 0, enemyPieces = 0;
  const enemyArmor = { head: null, chest: null, legs: null };
  for (const slot of ["head", "chest", "legs"]) {
    if (rand() >= armorChance) continue;
    const band = pickWeighted(armorBandWeights) + bandShift;
    const piece = catalogByName.get(pick(bandPool(slot, band)));
    if (!piece) continue;
    // ティアの防具レア度（低レア寄り抽選、efr_loot.js と同じ）
    let reduction = piece.reduction;
    if (tierParams.rarityAllowance > 1) {
      const rarity = Math.min(tierParams.rarityAllowance,
        1 + Math.floor(rand() * rand() * tierParams.rarityAllowance));
      reduction = armorReduction(piece, rarity, 1);
    }
    enemyPieces++;
    enemyReductionSum += reduction;
    const protection = armorProtectionLevelFor(piece);
    enemyProtection = Math.max(enemyProtection, protection);
    enemyArmor[slot] = { name: piece.name, reduction, protection };
  }
  return { type, elite, weapon, profile, enemyReductionSum, enemyProtection, enemyPieces, enemyArmor };
}

// --- 被弾解決の再現 ---
function falloffAtPreferred(profile) {
  const f = profile.falloff;
  if (!f || f.start >= 1 || !profile.range) return 1;
  const ratio = Math.min(1, (profile.preferredDistance || 0) / profile.range);
  if (ratio <= f.start) return 1;
  const t = (ratio - f.start) / Math.max(.0001, 1 - f.start);
  return 1 - (1 - f.floor) * t;
}
function rollSlot() {
  const r = rand();
  return r < .20 ? "head" : r < .80 ? "chest" : "legs";
}
// 1トリガー（散弾全ペレット／バースト全弾）または近接1振りの被ダメージ
function damagePerPull(enemy, set) {
  const p = enemy.profile;
  if (p.category !== "ranged") {
    const slot = rollSlot();
    const red = set ? set[slot].reduction : 0;
    const ignore = WC.enemyMeleeArmorIgnore(p.class, red);
    return Math.max(1, p.damage - red + ignore);
  }
  const shots = (p.pellets || 1) * (p.burst || 1);
  const fall = falloffAtPreferred(p);
  let total = 0;
  for (let i = 0; i < shots; i++) {
    const slot = rollSlot();
    const red = set ? set[slot].reduction : 0;
    const prot = set ? set[slot].protection : 0;
    const dmg = p.penLevel != null
      ? WC.penetratedArmorDamage(p.damage * fall, red, p.penLevel, prot).damage
      : Math.max(1, p.damage * fall - red);
    total += Math.max(1, Math.round(dmg)); // expansion 側の最終丸め
  }
  return total;
}
function pullsToKill(enemy, set, hp = 100) {
  let taken = 0, pulls = 0;
  while (taken < hp && pulls < 1000) { taken += damagePerPull(enemy, set); pulls++; }
  return pulls;
}

const out = [];
const log = s => { out.push(s); console.log(s); };

// ===== A. 防具カタログの帯域別サマリ =====
log("## A. 防具カタログ（部位×帯域: 軽減 中央値[範囲] / 防護 中央値[最大]）");
for (const slot of ["head", "chest", "legs"]) {
  const cells = [];
  for (let band = 1; band <= 5; band++) {
    const pieces = bandPool(slot, band).map(n => catalogByName.get(n)).filter(Boolean);
    const reds = pieces.map(p => p.reduction).sort((a, b) => a - b);
    const prots = pieces.map(p => armorProtectionLevelFor(p)).sort((a, b) => a - b);
    cells.push(`帯${band}: 軽減${median(reds)}[${reds[0]}-${reds[reds.length - 1]}] 防護${median(prots)}[最大${prots[prots.length - 1]}] (n=${pieces.length})`);
  }
  log(`${slot}: ` + cells.join(" / "));
}
log("代表セット（部位ごとの中央値の品）:");
for (const [name, set] of SETS.slice(1, 6)) {
  log(`  ${name}: ` + ["head", "chest", "legs"]
    .map(s => `${set[s].name}(軽減${set[s].reduction}/防護${set[s].protection})`).join(" + "));
}

// ===== B. 敵の攻撃分布（ティア1） =====
const N = 20000;
const enemiesByType = new Map();
log("\n## B. 敵の攻撃分布（ティア1=現行、強個体6%込み、各種別 n=" + N + "）");
log("種別 | 武器クラス内訳(上位) | 1回生ダメージ 中央値/p90 (全弾命中・減衰込み) | 貫通分布");
for (const type of enemyTypes) {
  const enemies = Array.from({ length: N }, () => rollEnemy(type, 1));
  enemiesByType.set(type.key, enemies);
  const classCount = {};
  for (const e of enemies) classCount[e.profile.class] = (classCount[e.profile.class] || 0) + 1;
  const classStr = Object.entries(classCount).sort((a, b) => b[1] - a[1])
    .map(([c, n]) => `${c}${Math.round(n / N * 100)}%`).join(" ");
  const raw = enemies.map(e => damagePerPull(e, null)).sort((a, b) => a - b);
  const penCount = {};
  for (const e of enemies) {
    const k = e.profile.category !== "ranged" ? "近接" : e.profile.penLevel == null ? "杖" : "貫通" + e.profile.penLevel;
    penCount[k] = (penCount[k] || 0) + 1;
  }
  const penStr = Object.entries(penCount).sort((a, b) => b[1] - a[1])
    .map(([c, n]) => `${c}${Math.round(n / N * 100)}%`).join(" ");
  log(`${type.name} | ${classStr} | ${quantile(raw, .5)}/${quantile(raw, .9)} | ${penStr}`);
}

// ===== C. 何回耐えるか（種別×防具セット） =====
log("\n## C. HP100で何回耐えるか（中央値、1回=トリガー/振り、全弾命中前提）");
log("種別 | " + SETS.map(([n]) => n).join(" | "));
const killTable = {};
for (const type of enemyTypes) {
  const sample = enemiesByType.get(type.key).slice(0, 4000);
  const cells = [];
  killTable[type.key] = {};
  for (const [name, set] of SETS) {
    const pulls = sample.map(e => pullsToKill(e, set));
    const m = median(pulls);
    killTable[type.key][name] = m;
    cells.push(String(m));
  }
  log(`${type.name} | ` + cells.join(" | "));
}
// 編成加重（中建物+屋外の平均）での全体像
{
  const weights = {};
  for (const ctx of ["mid", "outdoor"])
    for (const [k, w] of Object.entries(ENEMY_COMPOSITION[ctx]))
      weights[k] = (weights[k] || 0) + w / 2;
  const total = Object.values(weights).reduce((s, v) => s + v, 0);
  const cells = SETS.map(([name]) => {
    let s = 0;
    for (const type of enemyTypes) s += weights[type.key] / total * killTable[type.key][name];
    return fmt(s);
  });
  log(`編成加重平均(中建物+屋外) | ` + cells.join(" | "));
}

// ===== D. クラス代表値（胴命中と部位平均） =====
log("\n## D. 武器クラス代表（ティア1、クラス内中央値の敵）: 生ダメージ→セット別 被ダメージ期待値/回");
const byClass = {};
for (const enemies of enemiesByType.values())
  for (const e of enemies) (byClass[e.profile.class] ||= []).push(e);
log("クラス | 貫通 | 生(中央値) | " + SETS.map(([n]) => n).join(" | "));
for (const cls of ["unarmed", "dagger", "sword", "blunt", "pistol", "smg", "shotgun",
  "rifle", "marksman", "sniper", "bolt", "bow", "crossbow", "staff"]) {
  const list = byClass[cls];
  if (!list?.length) continue;
  const sample = list.slice(0, 3000);
  const rawMedian = median(sample.map(e => damagePerPull(e, null)));
  const pen = sample[0].profile.penLevel;
  const cells = SETS.map(([, set]) =>
    fmt(mean(sample.map(e => mean(Array.from({ length: 20 }, () => damagePerPull(e, set)))))));
  log(`${cls} | ${pen == null ? "-" : pen} | ${rawMedian} | ` + cells.join(" | "));
}
// ボス（防具軽減をそのまま受ける近接モーション）
log("ボス振り20/叩きつけ34/突進24（重装の親玉）: セット別 被ダメージ期待値");
for (const [label, dmg] of [["振り", 20], ["叩きつけ", 34], ["突進", 24]]) {
  const cells = SETS.map(([, set]) => {
    let s = 0;
    for (const [slot, w] of [["head", .2], ["chest", .6], ["legs", .2]])
      s += w * Math.max(1, dmg - (set ? set[slot].reduction : 0));
    return fmt(s);
  });
  log(`  ${label}${dmg} | ` + cells.join(" | "));
}

// ===== E. レア度・Lvの効き（同じ品で比較） =====
log("\n## E. レア度/Lvスイープ（胴命中、ライフル弾13/貫通2・マークスマン25/貫通3・スナイパー55/貫通4）");
for (const name of ["防護ベスト", "チタンアーマー"]) {
  const piece = catalogByName.get(name);
  const prot = armorProtectionLevelFor(piece);
  for (const [label, rarity, level] of [
    ["★1Lv1", 1, 1], ["★2Lv1", 2, 1], ["★3Lv1", 3, 1], ["★4Lv1", 4, 1], ["★5Lv1", 5, 1],
    ["★1Lv5", 1, 5], ["★1Lv10", 1, 10], ["★5Lv10", 5, 10],
  ]) {
    const red = armorReduction(piece, rarity, level);
    const vs = [[13, 2], [25, 3], [55, 4]].map(([d, pen]) =>
      fmt(WC.penetratedArmorDamage(d, red, pen, prot).damage));
    log(`${name}(防護${prot}) ${label}: 軽減${red} → ライフル${vs[0]} / マークスマン${vs[1]} / スナイパー${vs[2]}`);
  }
}

// ===== F. ティア（将来Hard/Expert想定。現行プレイは常にティア1） =====
log("\n## F. ティア別（武装兵/狙撃兵/略奪者: 生ダメージ中央値・貫通・帯3/帯5で耐える回数中央値）");
for (const tier of [1, 2, 3, 5, 7]) {
  const tp = WC.enemyTierParams(tier);
  for (const key of ["melee", "rifle", "sniper"]) {
    const type = enemyTypes.find(t => t.key === key);
    const enemies = Array.from({ length: 6000 }, () => rollEnemy(type, tier));
    const raw = median(enemies.map(e => damagePerPull(e, null)));
    const pens = enemies.filter(e => e.profile.penLevel != null).map(e => e.profile.penLevel);
    const penStr = pens.length ? "貫通" + median(pens) : "近接";
    const k3 = median(enemies.slice(0, 2000).map(e => pullsToKill(e, SETS[3][1])));
    const k5 = median(enemies.slice(0, 2000).map(e => pullsToKill(e, SETS[5][1])));
    const k0 = median(enemies.slice(0, 2000).map(e => pullsToKill(e, null)));
    log(`ティア${tier}(係数x${fmt(tp.damageCoeffScale, 2)} 貫通+${tp.penBonus}) ${type.name}: 生${raw} ${penStr} 耐久回数 なし${k0}/帯3:${k3}/帯5:${k5}`);
  }
}

// ===== G. プレイヤー→敵の防具 =====
log("\n## G. 敵の防具（装着率・部位合計軽減・最大防護の分布。被弾は部位抽選で当たった部位だけ）とプレイヤー弾の通り");
for (const type of enemyTypes) {
  const enemies = enemiesByType.get(type.key);
  const withArmor = enemies.filter(e => e.enemyPieces > 0).length / N;
  const sums = enemies.map(e => e.enemyReductionSum).sort((a, b) => a - b);
  const prots = enemies.map(e => e.enemyProtection).sort((a, b) => a - b);
  log(`${type.name}: 防具あり${Math.round(withArmor * 100)}% 合計軽減 中央値${quantile(sums, .5)}/p90:${quantile(sums, .9)} 防護 中央値${quantile(prots, .5)}/p90:${quantile(prots, .9)}`);
}
{
  // プレイヤー弾: 貫通=弾Lv+弾種ボーナス、ダメージ倍率 Lv1:1/Lv3:1.2/Lv5:1.5。
  // 被弾部位はプレイヤーと同じ抽選（頭20/胴60/脚20）で、当たった
  // 部位の防具だけが効く（2026-12-20防具調整）。
  const hitDamage = (e, dmg, pen) => {
    const piece = e.enemyArmor[rollSlot()];
    return WC.penetratedArmorDamage(
      dmg, piece ? piece.reduction : 0, pen,
      piece ? piece.protection : 0).damage;
  };
  // 種別を均等に混ぜる（先頭種別だけに偏らないよう間引く）
  const all = [...enemiesByType.values()].flat()
    .filter((_, i) => i % 6 === 0);
  for (const [label, baseDmg] of [["ハンドガン28", 28], ["アサルトライフル24", 24], ["スナイパー95", 95]]) {
    const cells = [[1, 1], [3, 1.2], [5, 1.5]].map(([lv, mult]) =>
      fmt(mean(all.map(e =>
        mean(Array.from({ length: 10 }, () => hitDamage(e, baseDmg * mult, lv)))))));
    log(`${label}: 敵全体への期待ダメージ 弾Lv1:${cells[0]} / Lv3:${cells[1]} / Lv5:${cells[2]} (無防具なら${baseDmg}/${fmt(baseDmg * 1.2)}/${fmt(baseDmg * 1.5)})`);
  }
  // 種別ごとの倒すまでの弾数（中央値）。弾種は貫通だけが違う。
  log("種別(HP) | ハンドガン28 弾Lv1(貫通1) | ハンドガン28 弾Lv3(貫通3) | アサルトライフル24 弾Lv1 | アサルトライフル24 弾Lv3 | スナイパー95 弾Lv1 | スナイパー95 弾Lv3");
  const shotsToKill = (e, dmg, pen) => {
    let taken = 0, shots = 0;
    while (taken < e.type.hp && shots < 200) {
      taken += Math.max(1, Math.round(hitDamage(e, dmg, pen)));
      shots++;
    }
    return shots;
  };
  for (const type of enemyTypes) {
    const sample = enemiesByType.get(type.key).slice(0, 3000);
    const cells = [[28, 1], [28 * 1.2, 3], [24, 1], [24 * 1.2, 3], [95, 1], [95 * 1.2, 3]]
      .map(([dmg, pen]) => median(sample.map(e => shotsToKill(e, dmg, pen))));
    log(`${type.name}(${type.hp}) | ` + cells.join(" | "));
  }
}

// ===== H. 耐久 =====
log("\n## H. 防具耐久（被弾1回で当たった部位が-1、0で効果なし）");
for (const [name, set] of SETS.slice(1, 6)) {
  log(`${name}: 頭${set.head.durability}/胴${set.chest.durability}/脚${set.legs.durability}` +
    ` → 部位抽選込みで胴が壊れるまで約${Math.round(set.chest.durability / .6)}被弾、頭約${Math.round(set.head.durability / .2)}被弾`);
}

const jsonIdx = process.argv.indexOf("--json");
if (jsonIdx >= 0 && process.argv[jsonIdx + 1]) {
  writeFileSync(process.argv[jsonIdx + 1], JSON.stringify({ killTable, lines: out }, null, 2));
}
