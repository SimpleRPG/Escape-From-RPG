#!/usr/bin/env node
/* EFR 装備改名マップ生成スクリプト
 * 使い方: node tools/gen_rename_map.mjs
 * 出力: tools/rename_map.json（旧名→新名、カテゴリ、帯域、アイコンキー）
 * 方式: 規則ベースのテンプレート生成（決定的シード乱数＋語彙バンク）。
 *   銃器 = 造語メーカー名＋型番（高帯域は『銘』付き）
 *   近接 = 形状名詞に工房・素材系の接頭辞（高帯域は『銘』付き）
 *   防具 = 形状名詞に仕立て・用途系の接頭辞（高帯域は『銘』付き）
 * 対象: 装備大量追加分（近接40・銃器40・防具60）。バックパックは改名せず
 * アイコン登録のみ（iconOnly としてマップに含める）。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");

// ---- 決定的乱数 (mulberry32) ----
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261129);
const pick = (arr, used) => {
  let i = Math.floor(rng() * arr.length);
  for (let k = 0; k < arr.length; k++) {
    const v = arr[(i + k) % arr.length];
    if (!used || !used.has(v)) return v;
  }
  return arr[i % arr.length];
};

// ---- ソース解析 ----
const game = read("game.js");
const expansion = read("efr_expansion.js");
const integration = read("efr_base_integration.js");

function sliceBetween(src, startMark, endMark) {
  const s = src.indexOf(startMark);
  if (s < 0) throw new Error("marker not found: " + startMark);
  const e = endMark ? src.indexOf(endMark, s) : src.length;
  if (e < 0) throw new Error("end marker not found: " + endMark);
  return src.slice(s, e);
}

// 近接40（カタログ）
const meleeSection = sliceBetween(game, "装備大量追加（近接武器 +40）", "装備大量追加（防具 +60）");
const meleeNames = [...meleeSection.matchAll(/\{name:"([^"]+)",kind:"weapon"/g)].map(m => m[1]);

// 近接の帯域（ルート振り替え表）
const bandTableMatch = game.match(/melee:\[((?:\{name:"[^"]+",band:\d\},?)+)\]/);
if (!bandTableMatch) throw new Error("melee band table not found");
const meleeBand = {};
for (const m of bandTableMatch[1].matchAll(/\{name:"([^"]+)",band:(\d)\}/g)) meleeBand[m[1]] = Number(m[2]);

// 防具60（カタログ、slotType付き）
const armorSection = sliceBetween(game, "装備大量追加（防具 +60）", "装備大量追加（バックパック +21）");
const armorItems = [...armorSection.matchAll(/\{name:"([^"]+)",kind:"armor",slotType:"(head|chest|legs)"/g)]
  .map(m => ({ name: m[1], slot: m[2] }));

// バックパック21（改名なし・アイコンのみ）
const packSection = sliceBetween(game, "装備大量追加（バックパック +21）", "\n];");
const packItems = [...packSection.matchAll(/\{name:"([^"]+)",kind:"backpack",slotType:"backpack",capacity:(\d+)/g)]
  .map(m => ({ name: m[1], capacity: Number(m[2]) }));

// 銃器40（C.weapons の追加行：弾薬あり＆既存7種でないもの）
const weaponsBlock = sliceBetween(expansion, "weapons: [", "],\n    ammo:");
const ORIGINAL_FIREARMS = new Set(["ハンドガン", "SMG", "ショットガン", "アサルトライフル", "マークスマンライフル", "スナイパーライフル", "ボルトアクション"]);
const firearmRows = [];
for (const m of weaponsBlock.matchAll(/\["([^"]+)",([^\]]+)\]/g)) {
  const fields = m[2].split(",").map(s => s.trim());
  const ammo = fields[4];
  if (ammo && ammo !== "null" && !ORIGINAL_FIREARMS.has(m[1])) {
    firearmRows.push({ name: m[1], damage: Number(fields[0]) });
  }
}
const FIREARM_CLASS = [
  ["ハンドガン", "HG", "pistol"], ["SMG", "SMG", "smg"], ["ショットガン", "SG", "shotgun"],
  ["アサルトライフル", "AR", "rifle"], ["マークスマン", "MR", "marksman"],
  ["スナイパー", "SR", "sniper"], ["ボルトアクション", "BA", "bolt"],
];
function firearmClass(name) {
  for (const [key, code, icon] of FIREARM_CLASS) if (name.includes(key)) return { code, icon };
  throw new Error("firearm class unknown: " + name);
}

// レシピ（帯域＝施設レベルとして使う）
const recipeLevel = {};
for (const m of integration.matchAll(/\{name:"([^"]+)",facility:"[a-z]+",level:(\d+),cost:/g)) {
  recipeLevel[m[1]] = Number(m[2]);
}

// 予約名（既存アイテム名と衝突させない）
const reserved = new Set();
for (const m of game.matchAll(/\{name:"([^"]+)",kind:"/g)) reserved.add(m[1]);
for (const m of weaponsBlock.matchAll(/\["([^"]+)",/g)) reserved.add(m[1]);
const materialsBlock = sliceBetween(expansion, "materials: [", "// 栽培用の種");
for (const m of materialsBlock.matchAll(/"([^"]+)"/g)) reserved.add(m[1]);
for (const m of game.matchAll(/^\s+"([^"]+)":(?:"[a-zA-Z_0-9]+"|\[)/gm)) reserved.add(m[1]);

// ---- 語彙バンク ----
const MAKERS = ["ヴァルグ", "ケストレル", "オルカ", "ゼファー", "グランツ", "フェンリス", "コバルト", "タラント", "ミストラル", "ハヴォック", "レイヴン", "ストリガ", "ブレイズ", "ノクス", "ヴェスパー", "ガルーダ", "オニキス", "シルフィー", "ドラグーン", "ファルコン"];
const MEI_FIREARM = ["疾風", "雷霆", "残月", "暁月", "黒曜", "白夜", "紅蓮", "蒼玉", "朧月", "金剛", "雪華", "烈火"];
const MEI_MELEE = ["残月", "雷霆", "紅蓮", "蒼玉", "白夜", "暁月", "黒曜", "金剛", "朧月", "雪華", "烈火", "疾風"];
const MEI_ARMOR = ["不抜", "堅牢", "金剛", "守護", "鉄壁", "静寂", "不屈", "岩牢"];
const MELEE_PREFIX = {
  1: ["樫の", "青竹の", "手打ちの", "山仕事の", "鍛冶の", "皮巻きの", "野戦の", "素仕上げの"],
  2: ["鍛鉄の", "真鍮の", "黒染めの", "荒打ちの", "実戦の", "軍払い下げの", "重厚の", "銀装の"],
  3: ["名工の", "業物の", "秘伝の", "古刀の", "龍紋の", "月影の", "疾風の", "岩鉄の"],
  4: ["名工の", "業物の", "龍紋の", "月影の", "秘伝の", "岩鉄の"],
  5: ["業物の", "龍紋の", "名工の", "秘伝の", "月影の", "岩鉄の"],
};
const ARMOR_PREFIX = {
  1: ["作業場の", "手縫いの", "支給品の", "布補強の", "革張りの", "中古の"],
  2: ["工房製の", "防護仕立ての", "鉄板入りの", "現場用の", "軍支給の", "重ね縫いの"],
  3: ["特注の", "複合素材の", "多層構造の", "職人仕立ての", "改良型の", "高密度の"],
  4: ["特注の", "多層構造の", "職人仕立ての", "高密度の", "複合素材の"],
  5: ["職人仕立ての", "特注の", "多層構造の", "高密度の", "複合素材の"],
};

// ---- アイコン分類 ----
function meleeIcon(form) {
  if (/チェーンソー/.test(form)) return "chainsaw";
  if (/剪定鋏/.test(form)) return "shears";
  if (/鎌/.test(form)) return "sickle";
  if (/ハルバード|グレイブ|パルチザン/.test(form)) return "halberd";
  if (/三叉槍|竹槍/.test(form)) return "spear";
  if (/フレイル/.test(form)) return "flail";
  if (/戦鎚/.test(form)) return "warhammer";
  if (/金槌/.test(form)) return "hammer";
  if (/バール/.test(form)) return "crowbar";
  if (/警棒/.test(form)) return "tonfa";
  if (/クラブ/.test(form)) return "club";
  if (/ククリ/.test(form)) return "machete";
  if (/クレイモア|ツヴァイヘンダー/.test(form)) return "greatsword";
  if (/レイピア|エストック/.test(form)) return "shortsword";
  if (/ダガー|タントー/.test(form)) return "knife";
  if (/ナイフ/.test(form)) return "knife";
  if (/包丁/.test(form)) return "knife";
  if (/鉈/.test(form)) return "machete";
  return "katana"; // 刀・剣系の残り
}
function armorIcon(item, band) {
  const n = item.name;
  if (item.slot === "head") {
    if (/マスク/.test(n)) return "gasMask";
    if (/ゴーグル|ヘッドセット/.test(n)) return "goggles";
    if (/帽|キャップ|フード|頭巾/.test(n)) return "helmetLight";
    return band <= 1 ? "helmetLight" : band === 2 ? "helmet" : band === 3 ? "helmet" : band === 4 ? "helmetArmor" : "helmetTactical";
  }
  if (item.slot === "chest") return band <= 2 ? "armorLight" : band === 3 ? "vest" : "armorHeavy";
  return band <= 2 ? "bootsLight" : band === 3 ? "boots" : "bootsTactical";
}

// ---- 生成 ----
const out = [];
const usedNew = new Set();
function claim(name) {
  if (usedNew.has(name) || reserved.has(name)) return false;
  usedNew.add(name);
  return true;
}

// 近接
for (const name of meleeNames) {
  const band = meleeBand[name];
  if (!band) throw new Error("melee band missing: " + name);
  const pool = MELEE_PREFIX[band];
  const usedPrefix = new Set();
  let candidate = null;
  for (let t = 0; t < 40 && !candidate; t++) {
    const prefix = pick(pool, usedPrefix); usedPrefix.add(prefix);
    let c = prefix + name;
    if (band >= 4) c += "『" + pick(MEI_MELEE) + "』";
    if (claim(c)) candidate = c;
  }
  if (!candidate) throw new Error("melee name exhausted: " + name);
  out.push({ old: name, new: candidate, category: "melee", band, icon: meleeIcon(name) });
}

// 銃器
const classSeq = {};
for (const row of firearmRows) {
  const { code, icon } = firearmClass(row.name);
  const band = recipeLevel[row.name];
  if (!band) throw new Error("firearm recipe level missing: " + row.name);
  classSeq[code] = (classSeq[code] || 0) + 1;
  const maker = MAKERS[(out.length * 7 + band * 3) % MAKERS.length];
  const model = code + "-" + (band * 10 + classSeq[code]);
  let candidate = maker + " " + model;
  if (band === 3) candidate += "・" + pick(MEI_FIREARM);
  if (band >= 4) candidate += "『" + pick(MEI_FIREARM) + "』";
  if (!claim(candidate)) { candidate += "II"; claim(candidate); }
  out.push({ old: row.name, new: candidate, category: "firearm", band, icon });
}

// 防具
for (const item of armorItems) {
  const band = recipeLevel[item.name];
  if (!band) throw new Error("armor recipe level missing: " + item.name);
  const pool = ARMOR_PREFIX[band];
  const usedPrefix = new Set();
  let candidate = null;
  for (let t = 0; t < 40 && !candidate; t++) {
    const prefix = pick(pool, usedPrefix); usedPrefix.add(prefix);
    let c = prefix + item.name;
    if (band >= 4) c += "『" + pick(MEI_ARMOR) + "』";
    if (claim(c)) candidate = c;
  }
  if (!candidate) throw new Error("armor name exhausted: " + item.name);
  out.push({ old: item.name, new: candidate, category: "armor:" + item.slot, band, icon: armorIcon(item, band) });
}

// バックパック（改名なし・アイコンのみ）
for (const item of packItems) {
  out.push({
    old: item.name, new: item.name, category: "backpack", band: 0,
    icon: item.capacity <= 12 ? "packSmall" : item.capacity <= 24 ? "pack" : "packLarge",
    iconOnly: true,
  });
}

const counts = {};
for (const e of out) counts[e.category] = (counts[e.category] || 0) + 1;
console.log("counts:", JSON.stringify(counts));
if (meleeNames.length !== 40 || firearmRows.length !== 40 || armorItems.length !== 60 || packItems.length !== 21) {
  throw new Error(`unexpected counts melee=${meleeNames.length} firearm=${firearmRows.length} armor=${armorItems.length} pack=${packItems.length}`);
}
writeFileSync(join(ROOT, "tools", "rename_map.json"), JSON.stringify(out, null, 1) + "\n");
console.log("wrote tools/rename_map.json:", out.length, "entries");
