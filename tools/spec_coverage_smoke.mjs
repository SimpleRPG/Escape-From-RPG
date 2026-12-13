// Spec-coverage smoke: the script grows its own checks.
//
// Usage: node tools/spec_coverage_smoke.mjs [rootDir] [--list]
//
// 2026-12-12 の見逃し（武器モーションが3種類に潰れていたのに
// 検証は全PASS）への対策。チェック項目を人が思いついて足す形では
// 次の欠けも見逃すので、仕様表（efr_weapon_class.js の武器表・
// クラス表・family・名前固有パターン・モーションモード、game.js の
// 必殺技表）を機械的に列挙し、「各キーに対応する判定・モーション・
// 必殺技・意味チェックがあるか」という検証項目を
// tools/spec_coverage.mjs のエンジンが自動生成して実行する。
// 新しい family / クラス / 武器 / パターンを足せばチェックも自動で
// 増え、対応を決め忘れた分がFAILになる。
//
// 他領域への適用: 軸（列挙できる仕様）と面（要求する対応）を
// 宣言すれば同じエンジンで回る。敵種・スキル・画面など、表から
// 列挙できるものは同じ形で足せる（過剰な抽象化はせず、まず武器で
// 実証する）。
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { generateChecks, runGeneratedChecks, coverageMatrix } from "./spec_coverage.mjs";

const args = process.argv.slice(2).filter(a => a !== "--list");
const listOnly = process.argv.includes("--list");
const ROOT = args[0] || join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

// --- エンジン自体の自己検証（合成仕様） ---
// 欠けのある合成仕様を渡すと、エンジンがチェックを生やして
// 欠けをFAILとして捕まえることを毎回実測する。これが通らない
// 限り「自動生成が欠けを捕まえる」とは言えない。
{
  const synthetic = generateChecks([{
    name: "synthetic",
    keys: ["alpha", "beta", "gamma"],
    facets: [
      { name: "defined", check: k => k === "beta" ? "beta has no definition" : true },
      { name: "verified", check: () => true, exempt: { gamma: "declared exception" } },
      { name: "stale", check: () => true, exempt: { delta: "key already gone" } },
    ],
  }]);
  const r = runGeneratedChecks(synthetic);
  check("engine generates checks from spec enumeration (3 keys x 3 facets + stale)",
    r.generated === 10, `generated=${r.generated}`);
  check("engine catches a missing facet as FAIL",
    r.problems.some(p => p.startsWith("synthetic:beta:defined")));
  check("engine accepts a declared exemption with a reason",
    !r.problems.some(p => p.includes("gamma")));
  check("engine fails a stale exemption (key no longer in spec)",
    r.problems.some(p => p.includes("delta") && p.includes("stale")));
  // 面カタログ: 面そのものを省略したら欠けが生成チェックになる。
  const catalog = { spec: ["definition", "behavior", "display", "semantic"] };
  const missing = runGeneratedChecks(generateChecks([{
    name: "widthOnly", domain: "spec", keys: ["grid"],
    facets: [{ name: "widthFit", covers: ["definition"], check: () => true }],
  }], { facetCatalog: catalog }));
  check("engine catches an omitted facet (height/display/semantic missing)",
    ["behavior", "display", "semantic"].every(m =>
      missing.problems.some(p => p.includes(`missing-facet:${m}`))),
    missing.problems.join(" | "));
  const declared = runGeneratedChecks(generateChecks([{
    name: "declared", domain: "spec", keys: ["grid"],
    facets: [
      { name: "widthFit", covers: ["definition", "behavior"], check: () => true },
      { name: "heightFit", covers: ["display"], check: () => true },
    ],
    facetExemptions: { semantic: "declared: no meaning to verify" },
  }], { facetCatalog: catalog }));
  check("engine accepts covered facets + reasoned facet exemption",
    declared.failed === 0, declared.problems.join(" | "));
  const stale = runGeneratedChecks(generateChecks([{
    name: "staleFacet", domain: "spec", keys: ["grid"],
    facets: [{ name: "all", covers: ["definition", "behavior", "display", "semantic"],
      check: () => true }],
    facetExemptions: { semantic: "already covered", bogus: "not required" },
  }], { facetCatalog: catalog }));
  check("engine fails stale/unknown facet exemptions",
    stale.problems.filter(p => p.includes("stale-facet-exemption")).length === 2,
    stale.problems.join(" | "));
  const shapeBad = runGeneratedChecks(generateChecks([
    { name: "dup", domain: "spec", keys: ["a", "a"],
      facets: [{ name: "x", check: () => true }] },
    { name: "empty", domain: "nope", keys: [], facets: [] },
  ], { facetCatalog: catalog }));
  check("engine fails duplicate keys / empty axis / unknown domain / no covers",
    ["duplicate-keys", "empty-axis", "unknown-domain", "facet-without-covers"]
      .every(t => shapeBad.problems.some(p => p.includes(t))),
    shapeBad.problems.join(" | "));
  const matrix = coverageMatrix([{
    name: "widthOnly", domain: "spec", keys: ["grid"],
    facets: [{ name: "widthFit", covers: ["definition"], check: () => true }],
    facetExemptions: { semantic: "declared" },
  }], catalog);
  check("coverage matrix shows covered/exempt/missing for every facet",
    matrix.map(r => r.status).join(",") === "covered,missing,missing,exempt",
    JSON.stringify(matrix));
}

// --- 仕様の列挙（正本は efr_weapon_class.js / game.js） ---
const sandbox = { window: {}, module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(read("efr_weapon_class.js"), sandbox);
const WC = sandbox.module.exports;
const game = read("game.js");
const style = read("style.css");

// 耐久の仕様表（カテゴリ・状態）も列挙対象にする。
// 新しいカテゴリ/状態を足してアイコン・色・倍率・意味チェックを
// 決め忘れると、生成チェックがFAILになる。
const durabilitySandbox = {
  window: {
    EFRGame: { save: { equipment: {
      weapon1: null, weapon2: null, head: null, chest: null, legs: null
    } } }
  },
  module: { exports: {} },
  console,
  setTimeout
};
vm.createContext(durabilitySandbox);
vm.runInContext(read("efr_spec_tables.js"), durabilitySandbox);
vm.runInContext(read("efr_durability.js"), durabilitySandbox);
const DUR = durabilitySandbox.module.exports;
const durabilityItemForState = state => ({
  name: "probe", kind: "weapon", maxDurability: 100,
  durability: { normal: 100, warn: 40, danger: 10, broken: 0 }[state]
});

// 遮蔽・位置取りの仕様表（警戒探索フェーズ）も列挙対象にする。
// 新しいフェーズを足して game.js 側の処理や意味チェックを
// 決め忘れると、生成チェックがFAILになる。
const stealthSandbox = { window: {}, module: { exports: {} }, console };
vm.createContext(stealthSandbox);
vm.runInContext(read("efr_stealth.js"), stealthSandbox);
const STEALTH = stealthSandbox.module.exports;

const table = WC.WEAPON_CLASS_TABLE;
const weaponNames = Object.keys(table);
const classNames = Object.keys(WC.WEAPON_CLASS_PROFILES);
const meleeClasses = classNames.filter(
  c => WC.WEAPON_CLASS_PROFILES[c].category === "melee");
const rangedClasses = classNames.filter(
  c => WC.WEAPON_CLASS_PROFILES[c].category === "ranged");
const families = [...new Set([
  ...Object.values(table).map(e => e.family).filter(Boolean),
  ...Object.values(WC.CLASS_DEFAULT_FAMILY),
])];
const namedPatterns = [...new Set([
  ...Object.values(table).map(e => e.pattern).filter(Boolean),
  ...Object.keys(WC.PLAYER_MELEE_NAME_PATTERNS),
])];
const motionModes = [...WC.MELEE_MOTION_MODES];

// game.js の必殺技表（family -> 必殺技）。表が見つからなければ
// 全 family が「必殺技なし」でFAILになる（無言で素通りしない）。
const specialsBlock = game.slice(
  game.indexOf("const MELEE_SPECIALS={"),
  game.indexOf("};", game.indexOf("const MELEE_SPECIALS={")));
const specialFamilies = new Set(
  [...specialsBlock.matchAll(/^\s+(\w+):\{name:/gm)].map(m => m[1]));

// 意味チェックの存在: このファイル以外の smoke にキー名が
// 文字列リテラルとして現れるか。新しい family / モード /
// パターンを足して意味チェックを書かなければここがFAILになり、
// 「チェック項目自体が無い」欠けをスクリプトが指摘する。
const otherSmokeSource = readdirSync(join(ROOT, "tools"))
  .filter(f => f.endsWith("_smoke.mjs") && f !== "spec_coverage_smoke.mjs")
  .map(f => read(join("tools", f)))
  .join("\n");
const hasSemanticCheck = key =>
  otherSmokeSource.includes(JSON.stringify(key)) ||
  `no semantic check mentions "${key}" in tools/*_smoke.mjs ` +
  `(add one; structural coverage alone does not verify meaning)`;

// 代表武器: そのキーを持つ最初の武器。
const repByFamily = new Map(), repByClass = new Map(), repByPattern = new Map();
for (const name of weaponNames) {
  const e = table[name];
  if (e.family && !repByFamily.has(e.family)) repByFamily.set(e.family, name);
  if (!repByClass.has(e.class)) repByClass.set(e.class, name);
  if (e.pattern && !repByPattern.has(e.pattern)) repByPattern.set(e.pattern, name);
}
const infoOf = name => WC.weaponClassInfo({ name, kind: "weapon" });
const motionOf = name => WC.playerMeleeMotionMode({ name, kind: "weapon" });

// モーション軌跡（melee_pattern_smoke と同じ物差し）。
const trajectory = mode => Array.from({ length: 101 }, (_, i) =>
  WC.playerMeleeMotionPose(mode, i / 100, 1, 1));
const trajectories = new Map(motionModes.map(m => [m, trajectory(m)]));
const apart = (a, b) => Math.max(...trajectories.get(a).map((pose, k) =>
  Math.abs(pose.rot - trajectories.get(b)[k].rot) +
  Math.abs(pose.poke - trajectories.get(b)[k].poke) / 20));
const rotTurns = mode => {
  const rots = trajectories.get(mode).map(p => p.rot);
  let turns = 0;
  for (let i = 1; i < rots.length - 1; i++)
    if ((rots[i] - rots[i - 1]) * (rots[i + 1] - rots[i]) < 0) turns++;
  return turns;
};

// 定義表の逆向き列挙（孤児定義の検出）。定義だけあって仕様側に
// 対応が無いものも欠けとして生やす。
const definitionKeys = [
  ...Object.keys(WC.PLAYER_MELEE_PATTERNS).map(k => `PLAYER_MELEE_PATTERNS:${k}`),
  ...Object.keys(WC.PLAYER_MELEE_NAME_PATTERNS).map(k => `PLAYER_MELEE_NAME_PATTERNS:${k}`),
  ...Object.keys(WC.CLASS_DEFAULT_FAMILY).map(k => `CLASS_DEFAULT_FAMILY:${k}`),
  ...Object.keys(WC.PLAYER_FIRE_MODES).map(k => `PLAYER_FIRE_MODES:${k}`),
  ...Object.keys(WC.PLAYER_CHARGE_PROFILES).map(k => `PLAYER_CHARGE_PROFILES:${k}`),
  ...Object.keys(WC.ENEMY_CLASS_DERIVATION).map(k => `ENEMY_CLASS_DERIVATION:${k}`),
  ...[...specialFamilies].map(k => `MELEE_SPECIALS:${k}`),
];
const definitionHasSpec = key => {
  const [tableName, k] = key.split(":");
  switch (tableName) {
    case "PLAYER_MELEE_PATTERNS":
    case "CLASS_DEFAULT_FAMILY":
      return meleeClasses.includes(k) || `${k} is not a melee class`;
    case "PLAYER_MELEE_NAME_PATTERNS":
      return repByPattern.has(k) || `no weapon uses pattern "${k}"`;
    case "PLAYER_FIRE_MODES":
      return rangedClasses.includes(k) || `${k} is not a ranged class`;
    case "PLAYER_CHARGE_PROFILES":
      return WC.PLAYER_FIRE_MODES[k]?.mode === "charge" ||
        `${k} has a charge profile but its fire mode is not charge`;
    case "ENEMY_CLASS_DERIVATION":
      return classNames.includes(k) || `${k} is not a weapon class`;
    case "MELEE_SPECIALS":
      return families.includes(k) || `"${k}" is not a family in the weapon table`;
    default:
      return `unknown definition table ${tableName}`;
  }
};

const axes = [
  {
    name: "weapon",
    keys: weaponNames,
    facets: [
      { name: "classResolves",
        check: n => (infoOf(n).class && !infoOf(n).unregistered) ||
          `class does not resolve from the table (unregistered fallback)` },
      { name: "profileDefined",
        check: n => !!infoOf(n).profile || "no class profile" },
      { name: "familyDefined",
        appliesTo: n => infoOf(n).category === "melee",
        check: n => !!infoOf(n).family || "melee weapon without a family" },
      { name: "judgmentDefined",
        appliesTo: n => infoOf(n).category === "melee",
        check: n => !!WC.playerMeleePattern({ name: n, kind: "weapon" }) ||
          "melee weapon without a hit pattern" },
      { name: "motionDefined",
        appliesTo: n => infoOf(n).category === "melee",
        check: n => motionModes.includes(motionOf(n)) ||
          `motion mode "${motionOf(n)}" is not a known mode` },
      { name: "namedPatternDefined",
        appliesTo: n => !!table[n].pattern,
        check: n => !!WC.PLAYER_MELEE_NAME_PATTERNS[table[n].pattern] ||
          `pattern "${table[n].pattern}" used but not defined` },
    ],
  },
  {
    name: "class",
    keys: classNames,
    facets: [
      { name: "enemyDerivationDefined",
        check: c => !!WC.ENEMY_CLASS_DERIVATION[c] ||
          "enemy side has no derivation for this class" },
      { name: "judgmentDefined",
        check: c => WC.WEAPON_CLASS_PROFILES[c].category === "melee"
          ? !!WC.PLAYER_MELEE_PATTERNS[c] ||
            "melee class without a hit pattern"
          : WC.WEAPON_CLASS_PROFILES[c].category === "ranged"
            ? !!WC.PLAYER_FIRE_MODES[c] ||
              "ranged class without a fire mode (declare an exemption if intended)"
            : true,
        exempt: {
          staff: "杖は保持リピートで撃つ（射撃モード表の対象外、段階4）",
          throwable: "投擲は保持リピート（射撃モード表の対象外、段階4）",
        } },
      { name: "chargeConsistent",
        check: c => (WC.PLAYER_FIRE_MODES[c]?.mode === "charge") ===
            !!WC.PLAYER_CHARGE_PROFILES[c] ||
          "fire mode charge and charge profile disagree" },
      { name: "defaultFamilyDefined",
        appliesTo: c => meleeClasses.includes(c),
        check: c => families.includes(WC.CLASS_DEFAULT_FAMILY[c]) ||
          "melee class without a default family" },
      { name: "representativeResolves",
        check: c => {
          const rep = repByClass.get(c);
          return (rep && infoOf(rep).class === c) ||
            "no weapon in the table resolves to this class";
        } },
      // 生成される行動プローブ: 近接は正面の敵に当たって背後の敵に
      // 当たらないこと、チャージ武器は最小溜め未満で撃てず最大溜めで
      // 撃てること。クラスが増えればプローブも自動で増える。
      { name: "semanticVerification", check: hasSemanticCheck },
      { name: "behaviorProbe",
        check: c => {
          const rep = repByClass.get(c);
          if (!rep) return "no representative weapon to probe";
          if (meleeClasses.includes(c)) {
            const pattern = WC.playerMeleePattern({ name: rep, kind: "weapon" });
            const front = WC.selectPlayerMeleeTargets(
              pattern, { x: 0, y: 0 }, 0, 60, [{ x: 30, y: 0, r: 12 }]);
            const behind = WC.selectPlayerMeleeTargets(
              pattern, { x: 0, y: 0 }, 0, 60, [{ x: -30, y: 0, r: 12 }]);
            return (front.length === 1 && behind.length === 0) ||
              `probe failed: front=${front.length} behind=${behind.length}`;
          }
          const charge = WC.playerChargeProfile({ name: rep, kind: "weapon" });
          if (charge) {
            return (WC.chargeShotParams(charge, charge.minChargeMs - 1) === null &&
              WC.chargeShotParams(charge, charge.fullChargeMs) !== null) ||
              "charge probe failed (min-charge cancel / full-charge shot)";
          }
          return true;
        } },
    ],
  },
  {
    name: "family",
    keys: families,
    facets: [
      { name: "representativeWeapon",
        check: f => !!repByFamily.get(f) ||
          "family declared (default table) but no weapon uses it" },
      { name: "specialDefined",
        check: f => specialFamilies.has(f) ||
          "family without a special in game.js MELEE_SPECIALS" },
      { name: "motionDefined",
        check: f => {
          const rep = repByFamily.get(f);
          return (rep && motionModes.includes(motionOf(rep))) ||
            "representative weapon has no known motion mode";
        } },
      // 今回の見逃しの核: family のモーションが通常の振り（swing）に
      // 潰れていないこと。swing 自身だけが免除で、理由つき。
      { name: "motionNotCollapsed",
        check: f => {
          const rep = repByFamily.get(f);
          if (!rep) return "no representative weapon";
          const mode = motionOf(rep);
          if (mode === "swing")
            return `family motion collapsed to plain swing (rep ${rep})`;
          return apart(mode, "swing") > .15 ||
            `motion "${mode}" trajectory is indistinguishable from swing`;
        },
        exempt: { swing: "swing は通常の振りそのもの（潰れの基準側）" } },
      { name: "singleAttack",
        check: f => {
          const rep = repByFamily.get(f);
          if (!rep) return "no representative weapon";
          const mode = motionOf(rep);
          return mode === "chainsaw" || rotTurns(mode) <= 2 ||
            `motion "${mode}" swings more than once (rot turns ${rotTurns(mode)})`;
        } },
      { name: "semanticVerification", check: hasSemanticCheck },
    ],
  },
  {
    name: "motionMode",
    keys: motionModes,
    facets: [
      { name: "reachableFromWeapon",
        check: m => weaponNames.some(n => motionOf(n) === m) ||
          "motion mode defined but no weapon reaches it" },
      { name: "poseDefined",
        check: m => WC.playerMeleeMotionPose(m, .5, 1, 1).mode === m ||
          "pose falls back to another mode (switch case missing)" },
      { name: "distinctFromOthers",
        check: m => {
          const collapsed = motionModes.filter(
            o => o !== m && apart(m, o) <= .15);
          return collapsed.length === 0 ||
            `trajectory collapsed with: ${collapsed.join(",")}`;
        } },
      { name: "durationPositive",
        check: m => WC.playerMeleeMotionDuration(m, .35) > 0 ||
          "motion duration is not positive" },
      { name: "semanticVerification", check: hasSemanticCheck },
    ],
  },
  {
    name: "namedPattern",
    keys: namedPatterns,
    facets: [
      { name: "defined",
        check: p => !!WC.PLAYER_MELEE_NAME_PATTERNS[p] ||
          "pattern used in the weapon table but not defined" },
      { name: "usedByWeapon",
        check: p => !!repByPattern.get(p) ||
          "pattern defined but no weapon uses it" },
      { name: "motionDefined",
        check: p => motionModes.includes(p) ||
          "named pattern has no motion mode of its own" },
      { name: "semanticVerification", check: hasSemanticCheck },
    ],
  },
  {
    name: "durabilityCategory",
    keys: [...DUR.DURABILITY_CATEGORIES],
    facets: [
      { name: "categoryResolves",
        check: c => {
          const probe = {
            melee: { name: "probe", kind: "weapon" },
            magic: { name: "probe", kind: "weapon", magicStaff: true },
            gun: { name: "probe", kind: "firearm" },
            armor: { name: "probe", kind: "armor" },
          }[c];
          return (probe && DUR.durabilityCategory(probe) === c) ||
            `no probe item resolves to durability category "${c}" ` +
            `(category declared but unreachable from real items)`;
        } },
      { name: "iconDefined",
        check: c => DUR.iconMarkup(
          { name: "probe", kind: "weapon", durability: 40, maxDurability: 100 },
          { category: c, label: "probe" }
        ).includes(`data-durability-category="${c}"`) ||
          "durability category without an icon" },
      { name: "semanticVerification", check: hasSemanticCheck },
    ],
  },
  {
    name: "durabilityState",
    keys: [...DUR.DURABILITY_STATES],
    facets: [
      { name: "stateResolves",
        check: s => DUR.durabilityState(durabilityItemForState(s)) === s ||
          "durability state does not resolve from its boundary value" },
      { name: "colorDefined",
        check: s => style.includes(`.efrDurabilityIcon-${s}`) ||
          "durability state without a color class" },
      { name: "performanceRule",
        check: s => {
          const item = durabilityItemForState(s);
          const weapon = DUR.weaponDamageMultiplier(item);
          const armor = DUR.armorEffectMultiplier(
            { ...item, kind: "armor" });
          return s === "broken"
            ? (weapon === .6 && armor === 0) ||
              `broken must be weapon x0.6 / armor none (got ${weapon}/${armor})`
            : (weapon === 1 && armor === 1) ||
              `${s} is warning only and must not change performance`;
        } },
      { name: "warningVisibility",
        check: s => {
          const warnings = DUR.equippedWarnings({
            weapon1: durabilityItemForState(s),
            weapon2: null, head: null, chest: null, legs: null
          });
          return s === "normal"
            ? warnings.length === 0 ||
              "normal durability must not show a warning icon"
            : warnings.length === 1 ||
              `${s} durability must show exactly one warning icon`;
        } },
      { name: "semanticVerification", check: hasSemanticCheck },
    ],
  },
  {
    name: "stealthPhase",
    keys: [...STEALTH.ALERT_SEARCH_PHASES],
    facets: [
      { name: "handledInGame",
        check: p => game.includes(`searchPhase="${p}"`) ||
          game.includes(`phase==="${p}"`) ||
          `alert search phase "${p}" is declared but game.js never enters/handles it` },
      { name: "semanticVerification", check: hasSemanticCheck },
    ],
  },
  {
    name: "definition",
    keys: definitionKeys,
    facets: [
      { name: "hasSpec", check: definitionHasSpec },
    ],
  },
];

// 面カタログ: 全軸が定義・挙動・表示・意味・逆向きの5面を持つか、
// 理由つきで免除するか。面の省略は missing-facet でFAILになる。
const FACET_CATALOG = {
  spec: ["definition", "behavior", "display", "semantic", "reverse"],
};
const AXIS_META = {
  weapon: {
    covers: {
      classResolves: ["definition"], profileDefined: ["definition"],
      familyDefined: ["definition"], judgmentDefined: ["behavior"],
      motionDefined: ["display"], namedPatternDefined: ["definition"],
    },
    facetExemptions: {
      semantic: "武器ごとの意味は family/class の意味チェックと生成プローブで見る（個別名の意味チェックは表データの言及にしかならない）",
      reverse: "定義側の孤児は definition 軸と verify_finishing のアイコン/名前解決で見る",
    },
  },
  class: {
    covers: {
      enemyDerivationDefined: ["definition", "reverse"],
      judgmentDefined: ["behavior"], chargeConsistent: ["behavior"],
      defaultFamilyDefined: ["definition"],
      representativeResolves: ["reverse"], behaviorProbe: ["behavior"],
      semanticVerification: ["semantic"],
    },
    facetExemptions: {
      display: "表示は family/motionMode 軸のモーション面で見る（クラス単体に表示は無い）",
    },
  },
  family: {
    covers: {
      representativeWeapon: ["definition", "reverse"],
      specialDefined: ["behavior"], motionDefined: ["display"],
      motionNotCollapsed: ["display"], singleAttack: ["behavior"],
      semanticVerification: ["semantic"],
    },
  },
  motionMode: {
    covers: {
      reachableFromWeapon: ["reverse"], poseDefined: ["definition", "display"],
      distinctFromOthers: ["display", "behavior"],
      durationPositive: ["behavior"], semanticVerification: ["semantic"],
    },
  },
  namedPattern: {
    covers: {
      defined: ["definition"], usedByWeapon: ["reverse"],
      motionDefined: ["display"], semanticVerification: ["semantic"],
    },
    facetExemptions: {
      behavior: "判定は family/class の判定面で見る（名前パターンはモーション差分が本体）",
    },
  },
  durabilityCategory: {
    covers: {
      categoryResolves: ["definition", "behavior", "reverse"],
      iconDefined: ["display"], semanticVerification: ["semantic"],
    },
  },
  durabilityState: {
    covers: {
      stateResolves: ["definition", "reverse"], colorDefined: ["display"],
      performanceRule: ["behavior"], warningVisibility: ["display", "behavior"],
      semanticVerification: ["semantic"],
    },
  },
  stealthPhase: {
    covers: {
      handledInGame: ["definition", "behavior", "reverse"],
      semanticVerification: ["semantic"],
    },
    facetExemptions: {
      display: "警戒フェーズ自体に表示は無い（敵の動きとして現れる。意味チェック側で見る）",
    },
  },
  definition: {
    covers: { hasSpec: ["definition", "reverse"] },
    facetExemptions: {
      behavior: "定義表の孤児検出が本体。挙動は各軸の behavior 面で見る",
      display: "定義表の孤児検出が本体。表示は各軸の display 面で見る",
      semantic: "定義表の孤児検出が本体。意味は各軸の semantic 面で見る",
    },
  },
};
for (const axis of axes) {
  axis.domain = "spec";
  const meta = AXIS_META[axis.name] || {};
  axis.facetExemptions = meta.facetExemptions || {};
  for (const facet of axis.facets)
    facet.covers = meta.covers?.[facet.name] || [];
}
const checks = generateChecks(axes, { facetCatalog: FACET_CATALOG });
if (listOnly) {
  for (const row of coverageMatrix(axes, FACET_CATALOG))
    console.log(`matrix ${row.axis} ${row.facet}: ${row.status}` +
      (row.covering.length ? ` (${row.covering.join(",")})` : "") +
      (row.exemption ? ` — ${row.exemption}` : ""));
  for (const c of checks) console.log(c.id);
}
const result = runGeneratedChecks(checks);
for (const [axis, stat] of result.byAxis) {
  console.log(`generated[${axis}]: ${stat.generated} checks, ${stat.failed} failed`);
}
check(`spec coverage: ${result.generated} generated checks all pass`,
  result.failed === 0, result.problems.join(" | "));

console.log(`\nspec_coverage_smoke: ${pass} passed, ${fail} failed ` +
  `(${result.generated} checks generated from spec)`);
process.exit(fail ? 1 : 0);
