// Spec-table smoke: scattered specs get tabled by the script, not by hand.
//
// Usage: node tools/spec_table_smoke.mjs [rootDir]
//
// 2026-12-12、spec_coverage（仕様列挙から検証項目を自動生成）の限界
// 「表になっていない仕様は列挙できない」への対策。きりあ提案:
// 「なら仕様を表にするのもつけたら？」
// tools/spec_table_scan.mjs が散在を検出し、安全な範囲（純粋な所属判定
// かつ集合完全一致）だけを efr_spec_tables.js の表へ抽出する。
// この smoke は:
//   1. 抽出前後の等価性（値プローブ: 旧述語 vs 表述語）
//   2. 変換済みリテラルが散在に戻っていないこと・読み込み順
//   3. 散在ラチェット（baseline より増えたらFAIL、減ったら更新促し）
//   4. 表化した仕様を spec_coverage の軸に接続（欠け検出の対象化）
//   5. スキャナ/抽出器自体の自己検証（合成ソース）
// を検証する。
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateChecks, runGeneratedChecks } from "./spec_coverage.mjs";
import {
  scanRoot, scanSources, ratchetCounts, loadTables, extractSource, gameFiles,
} from "./spec_table_scan.mjs";

const ROOT = process.argv[2] ||
  join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

const tables = loadTables(ROOT);
const tableNames = Object.keys(tables).filter(k => Array.isArray(tables[k]));

// --- 1. 抽出前後の等価性（オラクル = 抽出前のリテラル集合） ---
// 表を書き換えたら、意味変更としてここで落ちる（オラクル更新は意図的な
// 仕様変更として明示すること）。
const ORACLE = {
  PRODUCE_QUALITIES: ["normal", "silver", "gold"],
  KEY_TYPES: ["military", "research", "factory", "storage", "security", "special"],
  DETAIL_GEAR_KINDS: ["armor", "backpack", "weaponPart"],
  WEAPON_SLOTS: ["weapon1", "weapon2"],
  ARMOR_SLOTS: ["head", "chest", "legs"],
  ITEM_KINDS: ["weapon", "firearm", "armor", "backpack", "material",
    "heal", "mpRestore", "ammo", "throwable", "placeable",
    "spellPart", "behaviorPart", "weaponPart", "key", "blueprint",
    "loot", "pet", "tool", "storageCase", "repair", "relic"],
  RAINY_WEATHERS: ["rain", "storm"],
  CANINE_PET_BODIES: ["wolf", "hound", "dog", "golden", "fox",
    "weasel", "badger", "raccoon", "raccoonDog", "otter"],
  EQUIPMENT_KINDS: ["weapon", "firearm", "armor", "backpack", "relic"],
  CONSUMABLE_KINDS: ["heal", "mpRestore", "throwable"],
  WINDUP_PHASES: ["windup", "windup2", "windup3"],
  FELINE_PET_BODIES: ["cat", "lynx"],
  DOG_PET_BODIES: ["wolf", "hound", "dog", "golden"],
  BIG_CAT_PET_BODIES: ["tiger", "leopard", "cat"],
  SMALL_MAMMAL_PET_BODIES: ["rabbit", "capybara"],
  HOOFED_PET_BODIES: ["horse", "ox", "camel", "alpaca", "deer", "goat"],
  FLYING_PET_BODIES: ["eagle", "kite", "cormorant"],
  EQUIPMENT_KINDS_WITH_STAFF: ["weapon", "firearm", "armor",
    "backpack", "staff"],
  PET_CARRY_KINDS: ["material", "heal", "ammo"],
  ELEMENTAL_TRIO: ["fire", "ice", "lightning"],
  HUB_TABS: ["garden", "base", "storage", "craft", "shop", "market",
    "upgrade", "research", "museum", "wishlist", "character", "commissions"],
  MUSEUM_MAGIC_KINDS: ["staff", "spell", "spellPart", "behaviorPart"],
  MUSEUM_FOOD_KINDS: ["mpRestore", "heal"],
  MUSEUM_GEAR_KINDS: ["weapon", "firearm", "armor", "backpack", "tool",
    "weaponPart", "throwable", "ammo", "placeable", "storageCase", "pet"],
  PURPOSE_READY_KINDS: ["craft", "equip", "facility", "research",
    "blueprint", "museum_exhibit", "shared_put", "shared_take"],
  PURPOSE_READY_KINDS_WITH_BUY: ["craft", "equip", "facility", "research",
    "blueprint", "museum_exhibit", "shared_put", "shared_take",
    "commission_exchange", "shop_buy", "market_buy"],
  // 2026-12-24表化分（抽出前の散在集合そのまま）。
  LEVELED_GEAR_KINDS: ["weapon", "firearm", "armor"],
  STACKABLE_KINDS: ["material", "ammo", "heal", "mpRestore", "throwable"],
  FEATHERED_PET_BODIES: ["bird", "eagle", "owl", "crow", "kite",
    "cormorant", "penguin", "bat"],
  AIRBORNE_PET_BODIES: ["bird", "eagle", "crow", "kite", "cormorant", "bat"],
  SLOW_BOB_PET_BODIES: ["turtle", "crocodile", "penguin"],
  SHOP_SELL_PROTECTED_KINDS: ["weapon", "staff", "heal", "mpRestore",
    "blueprint"],
  MARKET_LISTING_EXCLUDED_KINDS: ["heal", "mpRestore", "blueprint", "key",
    "pet"],
  RARITY_PROTECTED_KINDS: ["weapon", "firearm", "armor", "relic"],
  DIRECT_ACTION_KINDS: ["pet_command", "pet_ability", "pet_fetch",
    "wild_release", "fish", "strip_use", "strip_unequip", "quick_clear"],
  EVENT_ACTION_KINDS: ["event_buy", "event_sell", "event_heal",
    "event_escort"],
  BLEED_STOPPING_HEAL_NAMES: ["応急包帯", "包帯", "止血剤", "救急キット"],
  BLADE_WEAPON_CLASSES: ["dagger", "sword", "axe", "spear", "katana",
    "greatsword", "special"],
  LIGHT_SIDEARM_NAMES: ["ハンドガン", "Glock 26", "M1911", "Glock 18"],
  // 2026-12-26表化分（抽出前の散在集合そのまま）。
  SURVIVAL_PREP_KINDS: ["stash_consumable", "equip", "loadout_carry"],
  EXPLORE_CONTINUE_KINDS: ["collect", "explore", "mission_accept"],
};
const PROBES = [undefined, null, "", 0, 1, true, {}, [], "normal", "silver",
  "gold", "platinum", "military", "special", "unknown", "armor", "backpack",
  "weaponPart", "material", "weapon", "NORMAL", " armor",
  "weapon1", "weapon2", "weapon3", "head", "chest", "legs", "backpack",
  "behaviorPart", "spellPart", "attack", "arc", "grid",
  // オラクルの全要素もプローブにする（表の要素を書き換えたら
  // 等価性で必ず落ちる。手書き列挙だと新表の要素が漏れる）。
  ...Object.values(ORACLE).flat()];
for (const [name, oracle] of Object.entries(ORACLE)) {
  const table = tables[name];
  check(`table ${name} exists`, Array.isArray(table));
  if (!Array.isArray(table)) continue;
  const oldPred = v => oracle.includes(v);
  const newPred = v => table.includes(v);
  check(`table ${name}: includes equivalent to pre-extraction literal`,
    PROBES.every(v => oldPred(v) === newPred(v)));
  const set = tables[`${name.replace(/S$/, "")}_SET`];
  if (set) {
    const oldChain = v => oracle.some(o => v === o);
    check(`table ${name}: Set.has equivalent to pre-extraction === chain`,
      PROBES.every(v => oldChain(v) === set.has(v)));
  }
}

// --- 2. 変換済みリテラルの散在戻りと読み込み順 ---
{
  const files = gameFiles(ROOT);
  const allSrc = files.map(f => [f, read(f)]);
  for (const [name, oracle] of Object.entries(ORACLE)) {
    const literal = `[${oracle.map(v => `"${v}"`).join(",")}]`;
    const back = allSrc.filter(([, s]) => s.includes(literal)).map(([f]) => f);
    check(`extracted literal ${name} does not reappear inline`,
      back.length === 0, back.join(","));
    // 上位集合の連鎖（+material 等）は別仕様なので対象外。集合完全一致だけ。
    const chainBack = scanSources(new Map(allSrc)).chains
      .filter(c => c.values.length === oracle.length &&
        [...c.values].sort().join("|") === [...oracle].sort().join("|"))
      .map(c => c.file);
    check(`extracted chain ${name} does not reappear inline`,
      chainBack.length === 0, chainBack.join(","));
    const users = allSrc.filter(([, s]) =>
      s.includes(`EFRSpecTables.${name}`) ||
      s.includes(`EFRSpecTables.${name.replace(/S$/, "")}_SET`)).length;
    check(`table ${name} is actually used`, users >= 1, `users=${users}`);
  }
  const html = read("index.html");
  const tablePos = html.indexOf("efr_spec_tables.js");
  const firstUserPos = Math.min(...allSrc
    .filter(([, s]) => s.includes("EFRSpecTables."))
    .map(([f]) => html.indexOf(f))
    .filter(p => p >= 0));
  check("index.html loads efr_spec_tables.js before its users",
    tablePos >= 0 && tablePos < firstUserPos,
    `table=${tablePos} firstUser=${firstUserPos}`);
  // 単体ハーネスも実ページと同じ読み込み順にする。表依存の所属判定が
  // 増えた時、表なしハーネスは step で落ちる (2026-12-26
  // miki_talk46_smoke が SURVIVAL_PREP_KINDS 表化で実測FAIL)。
  const harnessDir = join(ROOT, "tools");
  const badHarness = readdirSync(harnessDir)
    .filter(f => f.endsWith("_smoke.mjs"))
    .filter(f => {
      const s = readFileSync(join(harnessDir, f), "utf8");
      return s.includes("efr_miki_autonomous.js") &&
        !s.includes("efr_spec_tables.js");
    });
  check("harnesses loading autonomous also load spec tables",
    badHarness.length === 0, badHarness.join(","));
}

// --- 3. 散在ラチェット ---
{
  const scan = scanRoot(ROOT);
  const now = ratchetCounts(scan.counts);
  const baselinePath = join(ROOT, "tools", "spec_table_baseline.json");
  check("spec table baseline exists", existsSync(baselinePath));
  if (existsSync(baselinePath)) {
    const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
    for (const key of Object.keys(now)) {
      check(`scatter ratchet ${key}: not increased (${now[key]} <= ${baseline[key]})`,
        now[key] <= baseline[key],
        "new scattered spec: table it via efr_spec_tables.js + spec_table_scan --extract, or justify");
      check(`scatter ratchet ${key}: baseline not stale (${now[key]} == ${baseline[key]})`,
        now[key] === baseline[key],
        "if scatter decreased legitimately: run node tools/spec_table_scan.mjs --write-baseline");
    }
  }
  console.log(`scatter: inlineMembership=${scan.counts.inlineArrayMembership} ` +
    `eqChain=${scan.counts.equalityChain} nameEq=${scan.counts.nameEquality} ` +
    `switch=${scan.counts.switchDispatch} kindType=${scan.counts.kindTypeDispatch} ` +
    `candidates=${scan.candidates.length}`);
}

// --- 4. 表化した仕様を spec_coverage の軸に接続 ---
{
  const gameSrc = gameFiles(ROOT).map(f => read(f)).join("\n");
  const axes = [
    {
      name: "specTable",
      keys: tableNames,
      facets: [
        { name: "frozen", check: k =>
            Object.isFrozen(tables[k]) || `${k} is not frozen` },
        { name: "nonEmptyUnique", check: k =>
            (tables[k].length > 0 &&
             new Set(tables[k]).size === tables[k].length) ||
            `${k} is empty or has duplicates` },
        { name: "usedInGame", check: k =>
            gameSrc.includes(`EFRSpecTables.${k}`) ||
            gameSrc.includes(`EFRSpecTables.${k.replace(/S$/, "")}_SET`) ||
            `${k} is tabled but never used` },
        // 等価性オラクルの存在: 表を足して抽出前集合のオラクルを
        // 書かなければFAIL（意味変更を検出できない表を作らない）。
        { name: "equivalenceOracleExists", check: k =>
            k in ORACLE ||
            `${k} has no equivalence oracle in spec_table_smoke` },
      ],
    },
    // 各表の要素も軸にする: 表に足した要素が実装側で参照されていなければ
    // 「表だけ増えて実体がない」欠けとしてFAIL。
    ...tableNames.map(name => ({
      name: `specTableEntry:${name}`,
      keys: [...tables[name]],
      facets: [
        { name: "referencedOutsideTable", check: entry =>
            gameSrc.includes(`"${entry}"`) ||
            `${name} entry "${entry}" is not referenced anywhere in game code` },
      ],
    })),
  ];
  // 面カタログ: 表の軸も定義・挙動・表示・意味・逆向きを持つか免除する。
  const catalog = { spec: ["definition", "behavior", "display",
    "semantic", "reverse"] };
  for (const axis of axes) {
    axis.domain = "spec";
    if (axis.name === "specTable") {
      const covers = {
        frozen: ["definition"], nonEmptyUnique: ["definition"],
        usedInGame: ["behavior", "reverse"],
        equivalenceOracleExists: ["semantic"],
      };
      for (const f of axis.facets) f.covers = covers[f.name] || [];
      axis.facetExemptions = {
        display: "仕様表自体に表示は無い（使う側の表示面で見る）",
      };
    } else {
      for (const f of axis.facets)
        f.covers = ["definition", "behavior", "reverse"];
      axis.facetExemptions = {
        display: "表要素の表示は使う側の表示面で見る",
        semantic: "表要素の意味は等価性オラクルと使う側の意味チェックで見る",
      };
    }
  }
  const result = runGeneratedChecks(
    generateChecks(axes, { facetCatalog: catalog }));
  for (const [axis, stat] of result.byAxis)
    console.log(`generated[${axis}]: ${stat.generated} checks, ${stat.failed} failed`);
  check(`spec table coverage: ${result.generated} generated checks all pass`,
    result.failed === 0, result.problems.join(" | "));
}

// --- 5. スキャナ/抽出器の自己検証（合成ソース） ---
{
  const synthetic = new Map([["synthetic.js", `
    if (["normal","silver","gold"].includes(item.produceQuality)) {}
    if (item.kind==="armor" || item.kind==="backpack" || item.kind==="weaponPart") {}
    if (item.kind==="armor" || item.kind==="backpack" || item.kind==="weaponPart" || item.kind==="material") {}
    if (["normal","silver"].includes(x)) {}
    if (getKind()==="armor" || getKind()==="backpack" || getKind()==="weaponPart") {}
    switch (kind) { case "a": break; }
  `]]);
  const scan = scanSources(synthetic);
  check("scanner counts synthetic scatter",
    scan.counts.inlineArrayMembership === 2 &&
    scan.counts.equalityChain === 2 &&
    scan.counts.switchDispatch === 1,
    JSON.stringify(scan.counts));
  const { text, sites } = extractSource(synthetic.get("synthetic.js"), tables);
  check("extractor converts only exact-set pure membership (2 of 5 sites)",
    sites.length === 2, `sites=${sites.length}`);
  check("extractor leaves partial set / superset / call subject untouched",
    text.includes('["normal","silver"].includes(x)') &&
    text.includes('item.kind==="material"') &&
    text.includes('getKind()==="armor"'));
  const again = extractSource(text, tables);
  check("extractor is idempotent", again.sites.length === 0);
}

console.log(`\nspec_table_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
