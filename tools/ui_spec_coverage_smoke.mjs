// UI・配置系の仕様網羅 smoke: スクリプトが欠けを名指しする。
//
// Usage: node tools/ui_spec_coverage_smoke.mjs [rootDir] [--list]
//
// 2026-12-13「形全部見れるようにして」で拡張: 面カタログ
// （幅だけ見て高さの面が無い、を missing-facet でFAILにする）、
// 全CSSファイルの display:grid / スクロール面の列挙、item kind の
// 表化（efr_spec_tables ITEM_KINDS）と足跡・重量・アイコン・
// スタック面、全ソースファイルの分類。新しい grid 面・kind・
// ファイルが増えればチェックも増え、分類/面の省略が名指しでFAIL。
//
// 2026-12-12、UI・配置系の欠けは全部きりあの実機指摘で発覚した:
// バッググリッドのセル幅オーバーフロー、空マス背景格子の原点ずれ、
// グリッド右端の半端な列、素材マージの欠け、ドラッグが落とした
// 場所に入らない、敵装備の見切れ、空表示、冗長な見出し。
// 個別修正の再発防止チェック（layout / material_stack / drag_drop）
// はあるが、「経路の非対称」「表示と実体の不整合」「領域への
// 収まり」を列挙から突き合わせる層が無かった。武器系と同じ
// spec_coverage エンジンで、実物から機械的に列挙した軸×面の
// チェックを生成する。新しい amount 種・ドラッグ経路・グリッド面・
// 区画・表示ファイルが増えればチェックも自動で増え、対応を
// 決め忘れた分が名指しでFAILになる。
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateChecks, runGeneratedChecks, coverageMatrix }
  from "./spec_coverage.mjs";
import vm from "node:vm";

const args = process.argv.slice(2).filter(a => a !== "--list");
const listOnly = process.argv.includes("--list");
const ROOT = args[0] || join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

// コメントを落としたソース（表示文の走査でコメント内の言及を
// 誤検出しないため。行頭コメントとブロックコメントだけ落とす）。
const stripComments = src => src
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n")
  .filter(line => !line.trim().startsWith("//"))
  .join("\n");

// function name(...) { ... } の本体を波括弧対応で切り出す。
const functionBody = (src, name) => {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return "";
  let depth = 0;
  for (let i = src.indexOf("{", start); i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0)
      return src.slice(start, i + 1);
  }
  return src.slice(start);
};
// 位置 index を含む直近の function 名（迂回経路の帰属用）。
const enclosingFunction = (src, index) => {
  const before = src.slice(0, index);
  const matches = [...before.matchAll(/function\s+(\w+)\s*\(/g)];
  return matches.length ? matches[matches.length - 1][1] : "(top)";
};

const rootFiles = readdirSync(ROOT)
  .filter(f => f.endsWith(".js") || f.endsWith(".html"))
  .sort();
const jsFiles = rootFiles.filter(f => f.endsWith(".js"));
const sources = new Map(rootFiles.map(f => [f, read(f)]));
const game = sources.get("game.js");
const indexHtml = sources.get("index.html");

// 意味チェックの存在: このファイル以外の smoke にキー名が現れるか。
const otherSmokeSource = readdirSync(join(ROOT, "tools"))
  .filter(f => f.endsWith("_smoke.mjs") &&
    f !== "ui_spec_coverage_smoke.mjs")
  .map(f => read(join("tools", f)))
  .join("\n");
const hasSemanticCheck = key =>
  otherSmokeSource.includes(key) ||
  `no semantic check mentions "${key}" in tools/*_smoke.mjs ` +
  `(add one; structural coverage alone does not verify meaning)`;

// --- 軸1: amount を持つ品の kind（スタックする種） ---
// 品の生成箇所から kind:"X" ... amount の形を機械的に列挙する。
// 素材マージ欠けの型: 弾薬・薬には取得プランがあるのに素材に
// 無かった。新しい amount 種が増えてプランを決め忘れればFAIL。
const amountKinds = [...new Set(jsFiles.flatMap(f =>
  [...stripComments(sources.get(f))
    .matchAll(/kind:"(\w+)"[^}]{0,80}?\bamount\b/g)]
    .map(m => m[1])))].sort();
// kind -> 取得プラン名の対応宣言。ここに無い kind は未対応として
// FAILになる（対応を決めるのは人、欠けの指摘はスクリプト）。
const PLAN_FOR_KIND = { ammo: "Ammo", material: "Material", heal: "Potion" };
const planNameForKind = kind =>
  PLAN_FOR_KIND[kind] ? `backpack${PLAN_FOR_KIND[kind]}Plan` : null;
const canFitBody = functionBody(game, "backpackCanFit");
const addBody = functionBody(game, "addToBackpack");

// --- 軸2: 取得プラン関数そのもの ---
const planNames = [...new Set(
  [...game.matchAll(/function (backpack\w+Plan)\(/g)].map(m => m[1]))];

// --- 軸3: 取得の迂回経路 ---
// バッグへ直接 push する／inventoryGridAdd を直呼びする箇所は
// マージ・cell配置・原子性を迂回する。箇所を列挙し、宣言された
// 例外（装備品の一時置き等）以外はFAILにする。
const bypassSites = [];
for (const f of jsFiles) {
  const src = stripComments(sources.get(f));
  const counts = new Map();
  const site = (kind, index) => {
    const fn = enclosingFunction(src, index);
    const n = counts.get(`${kind}:${fn}`) || 0;
    counts.set(`${kind}:${fn}`, n + 1);
    bypassSites.push(`${kind}:${f}:${fn}#${n}`);
  };
  for (const m of src.matchAll(/player\.loot\.push\(/g))
    site("push", m.index);
  for (const m of src.matchAll(/(?<!function )inventoryGridAdd\(/g))
    site("gridAdd", m.index);
}

// --- 軸4: ドラッグの落下先経路 ---
// itemDragTargetAt が返す type を列挙し、performItemDrop の処理と
// cell の受け渡しを突き合わせる。ルート→バッグだけ cell を
// 渡していなかった非対称の型。
const dragTargetBody = functionBody(game, "itemDragTargetAt");
const performDropBody = functionBody(game, "performItemDrop");
const dragTargets = [...new Set(
  [...dragTargetBody.matchAll(/type:"(\w+)"/g)].map(m => m[1]))];
const dragTargetObject = type => {
  const at = dragTargetBody.indexOf(`type:"${type}"`);
  if (at < 0) return "";
  const next = dragTargetBody.indexOf('type:"', at + 10);
  return dragTargetBody.slice(at, next < 0 ? at + 400 : next);
};
const performBranch = type => {
  const at = performDropBody.indexOf(`target.type==="${type}"`);
  if (at < 0) return "";
  const next = performDropBody.indexOf('target.type==="', at + 10);
  return performDropBody.slice(at, next < 0 ? undefined : next);
};

// --- 軸5: グリッド面（CSS） ---
// .efrSlotGrid / .efrLootGrid で終わるセレクタを列挙し、最終
// カスケード（同一セレクタは後勝ちで統合）でトラック幅・
// 背景格子の原点と範囲・padding帯を突き合わせる。セル幅
// オーバーフロー／背景格子ずれ／右端の半端列の型。
const cssFiles = readdirSync(ROOT).filter(f => f.endsWith(".css")).sort();
const cssLoadOrder = [...indexHtml.matchAll(/href="([^"?]+\.css)/g)]
  .map(m => m[1]).filter(f => cssFiles.includes(f));
const cssMerged = new Map();
const cssRules = []; // {selector, decls} ルール単位（後勝ちマージで隠れる宣言も見る）
for (const f of [...cssLoadOrder,
  ...cssFiles.filter(f => !cssLoadOrder.includes(f))]) {
  const css = read(f).replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, sel, decl] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (let s of sel.split(",")) {
      s = s.trim().replace(/\s+/g, " ");
      if (!s || s.startsWith("@")) continue;
      const merged = cssMerged.get(s) || {};
      for (const d of decl.split(";")) {
        const i = d.indexOf(":");
        if (i > 0) merged[d.slice(0, i).trim()] = d.slice(i + 1).trim();
      }
      cssMerged.set(s, merged);
      const decls = {};
      for (const d of decl.split(";")) {
        const i = d.indexOf(":");
        if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
      }
      cssRules.push({ selector: s, decls });
    }
  }
}
// 全CSSの display:grid 面。以前は efrLootGrid/efrSlotGrid だけを
// 2ファイルから列挙しており、他ファイル・他grid面の幅/高さの
// 欠けは不可視だった。
const gridSurfaces = [...new Set(cssRules
  .filter(r => r.decls.display === "grid" ||
    r.decls["grid-template-columns"])
  .map(r => r.selector))];
// スクロール面: overflow auto/scroll の全セレクタ。
const scrollSurfaces = [...new Set(cssRules
  .filter(r => ["auto", "scroll"].includes(r.decls.overflow) ||
    ["auto", "scroll"].includes(r.decls["overflow-y"]) ||
    ["auto", "scroll"].includes(r.decls["overflow-x"]))
  .map(r => r.selector))];
// セレクタの最後の class/id が JS/HTML に現れるか（孤児CSS検出）。
const domSource = jsFiles.map(f => sources.get(f)).join("\n") + indexHtml;
const selectorUsed = s => {
  const tokens = [...s.matchAll(/[.#]([\w-]+)/g)].map(m => m[1]);
  const last = tokens[tokens.length - 1];
  return !last || domSource.includes(last) ||
    `selector "${s}" is never referenced from JS/HTML ` +
    `(dead CSS or a renamed class; remove it or wire it)`;
};
const surfaceDecls = s => cssMerged.get(s) || {};
// repeat(6,var(--cell)) の固定トラックか。{count, cellVar} を返す。
const fixedTracks = s => {
  const cols = surfaceDecls(s)["grid-template-columns"] || "";
  const m = cols.match(/repeat\((\d+),\s*var\((--[\w-]+)\)\)/);
  return m ? { count: Number(m[1]), cellVar: m[2] } : null;
};

// --- 軸6: ルート画面の区画 ---
// index.html の raidInspectSection 区画を列挙し、見出し1列と
// 区画が下段に縮んで中身を見切れさせないことを突き合わせる。
// 敵装備見切れ（align-self:start で区画が縮んだ）と見出し
// 2行落ちの型。
const inspectSectionIds = new Map();
for (const m of indexHtml.matchAll(/<section([^>]*)>/g)) {
  const cls = m[1].match(
    /class="raidInspectSection (raidInspect\w+)(?:\s|")/);
  if (!cls) continue;
  const id = m[1].match(/id="([\w-]+)"/);
  inspectSectionIds.set(cls[1], id ? id[1] : null);
}
const inspectSections = [...inspectSectionIds.keys()];
const sectionDecls = key => {
  const found = [...cssMerged.entries()]
    .filter(([s]) => s.endsWith(`.${key}`));
  return found.length ? found[found.length - 1][1] : {};
};
const sectionHeadDecls = key => {
  const found = [...cssMerged.entries()]
    .filter(([s]) => s.endsWith(`.${key} .raidInspectSectionHead`));
  return found.length ? found[found.length - 1][1] : {};
};
const sectionTitleShrinks = key =>
  [...cssMerged.entries()].some(([s, d]) =>
    (s.includes(`.${key}`) ||
      (inspectSectionIds.get(key) &&
        s.includes(`#${inspectSectionIds.get(key)}`))) &&
    (s.includes("efrInspectHeadTitle") || s.includes("#lootTitle")) &&
    (d["min-width"] === "0" || d.overflow === "hidden"));

// --- 軸7: 表示文の規律 ---
// 空表示（「空です」等）と冗長な見出し（「自分のバッグ」
// 「○○の中身」）を、表示ファイル全部から走査する。新しい
// ファイルが増えれば走査対象も自動で増える。理由を伝える
// ログ文（「バッグに空きがありません」等）は対象外。
const EMPTY_STATE = /空です|は空です|（空き）|>\s*空き\s*</;
const REDUNDANT_HEAD =
  /自分のバッグ|\+ ?"の中身"|> ?[^<]{0,20}の中身 ?</;

// --- 軸8: item kind（表化した正本と、生成箇所から発見した kind） ---
const specTablesSandbox = { window: {}, console };
vm.createContext(specTablesSandbox);
vm.runInContext(read("efr_spec_tables.js"), specTablesSandbox);
const ITEM_KINDS = [...specTablesSandbox.window.EFRSpecTables.ITEM_KINDS];
const discoveredKinds = [...new Set(jsFiles.flatMap(f =>
  [...stripComments(sources.get(f)).matchAll(/\bkind:"(\w+)"/g)]
    .map(m => m[1])))].sort();
// アイテムではない kind の分類（理由必須）。新しい kind がここにも
// ITEM_KINDS にも無ければ未分類としてFAILになる。
const NON_ITEM_KINDS = {
  attack: "魔法の内部種", debuff: "魔法の内部種", support: "魔法の内部種",
  behavior: "魔法の内部種", recipe: "魔法レシピの内部種",
  spell: "杖の構成ノード", ring: "演出FX", arc: "判定/描画形",
  line: "判定/描画形", grid: "UI面の種別", list: "UI面の種別",
  FMJ: "弾種", none: "魔法の無効値", items: "魔法の対象種別",
  valuable: "売却分類", mp: "チャネル種別", light: "表示種別",
  night: "表示種別", dash: "モーション名", spin: "モーション名",
  swing: "モーション名", slam: "モーション名", thrust: "モーション名",
  cleave: "モーション名", triple: "モーション名",
  staff: "武器クラス（アイテムkindはweapon）",
  wand: "武器クラス（アイテムkindはweapon）",
  commander: "敵種", summoner: "敵種", brute: "敵種",
  delivery: "依頼種別", extermination: "依頼種別",
  exploration: "依頼種別", production: "依頼種別",
  start: "汚染イベント種別", exit: "脱出種別", mission: "汚染イベント種別",
  paidExit: "脱出種別", magicCast: "音/演出種別", magicHit: "音/演出種別",
  playerHurt: "音/演出種別", dust: "演出種別", impact: "演出種別",
  muzzle: "演出種別", wall: "地形種別", death: "演出種別",
  kill: "音種別", crit: "音種別", melee: "音/設定種別",
  string: "入力種別", cells: "パッド面種別",
  explosion: "負傷種別", treatment: "チャネル種別",
  bigTree: "地物種別", fountain: "地物種別", ruins: "地物種別",
  stationSign: "地物種別", clockTower: "地物種別", nest: "地物種別",
};
// ペット種は kind:"<species>" の形で現れる。
for (const species of ["cat", "dog", "wolf", "hound", "golden", "fox",
  "weasel", "badger", "raccoon", "raccoonDog", "otter", "lynx", "mink",
  "squirrel", "horse", "deer", "camel", "ox", "boar", "capybara",
  "rabbit", "monkey", "tiger", "bear", "eagle", "kite", "crow",
  "cormorant", "owl", "penguin", "sheep", "alpaca", "goat", "pack",
  "standard"])
  NON_ITEM_KINDS[species] = "ペット種/ペット分類";
const gridSpecBody = functionBody(game, "inventoryGridSpec");
const weightBody = functionBody(game, "itemWeightBase");
const iconBody = functionBody(game, "itemIconKey");
const creationSites = kind => jsFiles.flatMap(f =>
  [...stripComments(sources.get(f))
    .matchAll(new RegExp(`\\{[^}]{0,300}?kind:"${kind}"[^}]{0,300}?\\}`, "g"))]
    .map(m => m[0]));
// 既定値でよい kind の宣言（足跡=slots面積/1x1、重量=0.5kg、
// アイコン=名前exact/汎用）。宣言が無ければ明示分岐を要求する。
const KIND_DEFAULTS_OK = {
  throwable: "slots面積の足跡・生成時weight・名前アイコンで足りる",
  placeable: "slots面積の足跡・生成時weight・名前アイコンで足りる",
  spellPart: "生成時gridW/weight・専用アイコン分岐あり",
  behaviorPart: "生成時gridW/weight・汎用アイコン（魔法パーツと同型の1x1）",
  weaponPart: "生成時gridW/weight・名前アイコンで足りる",
  tool: "生成時gridW/weight・名前アイコンで足りる",
  storageCase: "生成時gridW/weight・名前アイコンで足りる",
  relic: "生成時gridW/weight・専用アイコン分岐あり（efr_relic.js）",
};

// --- 軸9: ソースファイル分類 ---
const sourceFiles = [...rootFiles, ...cssFiles].sort();
// smoke に名前が出ないファイルの分類（理由必須）。新しいファイルは
// 分類か意味チェックのどちらかが無いとFAILになる。
const FILE_CLASSIFICATION = {
  "efr_base_unification.js": "拠点統合の実装。layout/asymmetryの構造走査とnode --check対象",
  "efr_commissions.js": "依頼の実装。表示文走査とnode --check対象",
  "efr_contamination.js": "汚染の実装。表示文走査とnode --check対象",
  "efr_error_handler.js": "エラー表示の実装。表示文走査とnode --check対象",
  "efr_garden.js": "畑の実装。layoutの全窓シミュレーションと表示文走査対象",
  "efr_gun_model_icons.js": "アイコン素材表。verify_finishingのアイコン解決対象",
  "efr_icon_variants.js": "アイコン素材表。verify_finishingのアイコン解決対象",
  "efr_map_art.js": "マップ描画。表示文走査とnode --check対象",
  "efr_material_uses.js": "生成データ表。verify_finishingの素材使い道照合対象",
  "efr_material_prices.js": "生成データ表。material_price_smokeの品目別基礎価値照合対象",
  "efr_missions.js": "任務の実装。表示文走査とnode --check対象",
  "efr_modal_layer.js": "モーダル層。layoutの全窓シミュレーション対象",
  "efr_options.js": "装備オプションの実装。表示文走査とnode --check対象",
  "efr_pet.js": "ペットの実装。layoutの全窓シミュレーションと表示文走査対象",
  "efr_pet_renderer.js": "ペット描画。表示文走査とnode --check対象",
  "efr_training.js": "訓練の実装。表示文走査とnode --check対象",
  "efr_weapon_storage.js": "武器保管の実装。layoutの全窓シミュレーション対象",
  "efr_expansion.css": "拡張CSS。layoutのCSS解析対象",
  "efr_garden.css": "畑CSS。layoutとgrid/scroll面列挙の対象",
  "efr_pet.css": "ペットCSS。layoutとgrid/scroll面列挙の対象",
  "efr_weapon_storage.css": "武器保管CSS。layoutとgrid/scroll面列挙の対象",
  "style.css": "本体CSS。layoutとgrid/scroll面列挙の対象",
  "index.html": "画面骨格。layoutのDOM列挙と表示文走査対象",
  "efr_gamepad.test.js": "単体テスト。run_smokes が *.test.js を列挙して実行する",
};

const axes = [
  {
    name: "stackKind",
    keys: amountKinds,
    facets: [
      { name: "mergePlanDefined",
        check: k => {
          const plan = planNameForKind(k);
          return (plan && planNames.includes(plan)) ||
            `amount kind "${k}" has no acquisition merge plan ` +
            `(declare PLAN_FOR_KIND and implement the plan; ` +
            `otherwise stacks split like materials did)`;
        } },
      { name: "planWiredIntoCanFit",
        check: k => {
          const plan = planNameForKind(k);
          return (plan && canFitBody.includes(`${plan}(item)`)) ||
            `backpackCanFit does not consult ${plan} ` +
            `(fit judgment and acquisition would disagree)`;
        } },
      { name: "planWiredIntoAdd",
        check: k => {
          const plan = planNameForKind(k);
          return (plan && addBody.includes(`${plan}(item)`)) ||
            `addToBackpack does not consult ${plan}`;
        } },
      { name: "semanticVerification",
        check: k => hasSemanticCheck(planNameForKind(k) || k) },
    ],
  },
  {
    name: "stackPlan",
    keys: planNames,
    facets: [
      { name: "wiredIntoCanFit",
        check: p => canFitBody.includes(`${p}(item)`) ||
          "plan defined but backpackCanFit never consults it" },
      { name: "wiredIntoAdd",
        check: p => addBody.includes(`${p}(item)`) ||
          "plan defined but addToBackpack never consults it" },
      { name: "returnsMergesAndAdditions",
        check: p => {
          const body = functionBody(game, p);
          return (body.includes("merges") && body.includes("additions")) ||
            "plan must return {merges, additions} like the others";
        } },
      { name: "semanticVerification", check: hasSemanticCheck },
    ],
  },
  {
    name: "acquisitionBypass",
    keys: bypassSites,
    facets: [
      { name: "declaredOrCommitPath",
        check: site =>
          site.includes(":commitBackpackPlan#") ||
          `direct bag insertion bypasses merge/cell/atomicity: ${site} ` +
          `(route it through addToBackpack or declare an exemption)`,
        exempt: {
          "push:game.js:equipLootItemFromSource#0":
            "装備品の一時置き（直後に装備枠へ移る。スタック品ではない）",
          "push:game.js:unequipEquipmentToBag#0":
            "装備解除のフォールバック配置（装備品。cell指定時はplaceIntoGrid）",
        } },
    ],
  },
  {
    name: "dragTarget",
    keys: dragTargets,
    facets: [
      { name: "handledInPerformDrop",
        check: t => performBranch(t) !== "" ||
          `drag target "${t}" is produced but performItemDrop ` +
          `never handles it (drop silently does nothing)` },
      { name: "carriesCell",
        appliesTo: t => t.startsWith("bag"),
        check: t => /\bcell:/.test(dragTargetObject(t)) ||
          `bag drag target "${t}" carries no cell ` +
          `(item lands wherever auto-layout puts it, not where dropped)` },
      { name: "cellForwarded",
        appliesTo: t => t.startsWith("bag"),
        check: t => performBranch(t).includes("target.cell") ||
          `performItemDrop branch for "${t}" drops target.cell` },
      { name: "semanticVerification",
        appliesTo: t => t.startsWith("bag"),
        check: hasSemanticCheck },
    ],
  },
  {
    name: "gridSurface",
    keys: gridSurfaces,
    facets: [
      { name: "trackWidthConsistent",
        check: s => {
          const fixed = fixedTracks(s);
          const d = surfaceDecls(s);
          if (!fixed) {
            // 幅の面: 素の 1fr は min-content で溢れるので
            // minmax(0,…) 必須。auto-fit の下限pxは 100% 上限付き。
            // 固定pxトラックだけの列は合計が小画面幅を超えないこと。
            // 後勝ちマージで隠れる宣言（media内等）も全部見る。
            const allCols = cssRules
              .filter(r => r.selector === s &&
                r.decls["grid-template-columns"])
              .map(r => r.decls["grid-template-columns"]
                .replace(/\s+/g, " ").trim());
            for (const cols of allCols) {
              const withoutMinmax = cols
                .replace(/minmax\(0,[^)]*\)/g, "")
                .replace(/minmax\(min\([^)]*\),[^)]*\)/g, "");
              if (/\d*\.?\d+fr/.test(withoutMinmax))
                return `grid tracks "${cols}" use bare fr ` +
                  `(min-content overflow; use minmax(0,1fr))`;
              if (/minmax\(\d+(\.\d+)?px,/.test(cols))
                return `grid tracks "${cols}" have a px floor ` +
                  `without a 100% cap (minmax(min(Npx,100%),1fr))`;
            }
            const cols = (d["grid-template-columns"] || "")
              .replace(/\s+/g, " ").trim();
            if (!cols) return true; // 単列: 容器幅に追随
            if (/\d*\.?\d+fr/.test(cols
                .replace(/minmax\(0,[^)]*\)/g, "")
                .replace(/minmax\(min\([^)]*\),[^)]*\)/g, "")))
              return `grid tracks "${cols}" use bare fr ` +
                `(min-content overflow; use minmax(0,1fr))`;
            if (/minmax\(\d+(\.\d+)?px,/.test(cols))
              return `grid tracks "${cols}" have a px floor without ` +
                `a 100% cap (minmax(min(Npx,100%),1fr)); a narrow ` +
                `container would overflow`;
            const fixedPx = [...cols.matchAll(/(\d+(?:\.\d+)?)px/g)]
              .reduce((a, m) => a + Number(m[1]), 0);
            if (!cols.includes("minmax(0,") &&
                !cols.includes("minmax(min(") && fixedPx > 300)
              return `grid tracks "${cols}" are fixed ${fixedPx}px ` +
                `with no fluid track (overflow on small screens)`;
            return true;
          }
          const width = (d.width || "").replace(/\s+/g, "");
          const minWidth = (d["min-width"] || "").replace(/\s+/g, "");
          const expected =
            `calc(var(${fixed.cellVar})*${fixed.count}+2px)`;
          return (width === expected &&
            (!minWidth || minWidth === expected) &&
            d["max-width"] === "none") ||
            `fixed ${fixed.count} tracks need width ${expected} and ` +
            `max-width:none (got width=${d.width} min-width=` +
            `${d["min-width"]} max-width=${d["max-width"]}; ` +
            `parent capping makes a partial column)`;
        } },
      { name: "noPaddingStrip",
        appliesTo: s => !!fixedTracks(s),
        check: s => {
          const d = surfaceDecls(s);
          return (!d.padding || d.padding === "0") ||
            `fixed-track grid has padding ${d.padding}: background ` +
            `graph paper repeats into the padding strip ` +
            `(partial column/row at the edge)`;
        } },
      { name: "graphPaperAligned",
        appliesTo: s => /(efrSlotGrid|efrLootGrid)$/.test(s) &&
          (surfaceDecls(s)["background-size"] || "").includes("var(--"),
        check: s => {
          const d = surfaceDecls(s);
          const bgVar = (d["background-size"] || "")
            .match(/var\((--[\w-]+)\)/)?.[1];
          const fixed = fixedTracks(s);
          return (d["background-origin"] === "content-box" &&
            (d["background-clip"] || "").startsWith("content-box") &&
            (!fixed || bgVar === fixed.cellVar)) ||
            `background graph paper must start at the track origin ` +
            `(background-origin/clip content-box, same cell var as ` +
            `tracks; got origin=${d["background-origin"]} ` +
            `clip=${d["background-clip"]} bgVar=${bgVar})`;
        } },
      { name: "heightFit",
        // 高さの面（全grid）: 自分のバッグ面は全マス常時見える設計で
        // 高さ逆算の幅上限（cqh）が必須（2026-12-13 バッグ27/30）。
        // 他のgridは、スクロールするか、高さ制約なしに伸びるか、
        // 行式/aspectで収まるか。固定高さ+overflow:hidden+行式なしは
        // 下段が見切れる形としてFAIL。
        check: s => {
          const d = surfaceDecls(s);
          if (s.includes("raidInventoryGridArea") &&
              s.endsWith(".efrSlotGrid")) {
            const width = (d.width || "").replace(/\s+/g, "");
            return width.includes(
              "100cqh*var(--efr-grid-cols)/var(--efr-grid-rows)") ||
              `bag grid width "${d.width}" has no height-derived ` +
              `cap (100cqh term); bottom rows clip when the section ` +
              `is shorter than cols*cell aspect height`;
          }
          const scrolls = ["auto", "scroll"].includes(d.overflow) ||
            ["auto", "scroll"].includes(d["overflow-y"]);
          if (scrolls) return true;
          const heightBound = (d.height && d.height !== "auto") ||
            (d["max-height"] && d["max-height"] !== "none");
          if (!heightBound) return true; // 伸びて親スクロールで到達
          if (d["aspect-ratio"] || d["grid-template-rows"] ||
              d["grid-auto-rows"])
            return true;
          // 固定正方形のアイコン面（単セル中央寄せ）は見切れ形ではない。
          if (d.width && d.width === d.height &&
              (d["place-items"] || "").includes("center"))
            return true;
          return `grid "${s}" has a height bound ` +
            `(${d.height || d["max-height"]}) with overflow ` +
            `${d.overflow || "visible"} and no row formula/aspect/` +
            `scroll (bottom rows clip invisibly)`;
        } },
      { name: "usedInDom", check: selectorUsed },
      { name: "semanticVerification",
        appliesTo: s => /(efrLootGrid|efrSlotGrid)/.test(s),
        check: s => hasSemanticCheck(
          s.match(/(efrLootGrid|efrSlotGrid)/)[1]) },
    ],
  },
  {
    name: "inspectSection",
    keys: inspectSections,
    facets: [
      { name: "headOneRow",
        check: k => {
          const head = sectionHeadDecls(k);
          return head.display === "none" ||
            head["flex-wrap"] !== "wrap" ||
            sectionTitleShrinks(k) ||
            `section head wraps to a second row and the title ` +
            `cannot shrink (shorten the heading / nowrap / ellipsis)`;
        } },
      { name: "sectionNotStartShrunk",
        check: k => {
          const d = sectionDecls(k);
          return (d["align-self"] !== "start" &&
            d["align-self"] !== "flex-start") ||
            `section align-self:${d["align-self"]} shrinks below ` +
            `its row and clips its contents (enemy gear cut off)`;
        } },
    ],
  },
  {
    name: "scrollSurface",
    keys: scrollSurfaces,
    facets: [
      { name: "heightBound",
        check: s => {
          const d = surfaceDecls(s);
          // 横スクロールだけの面は高さではなく幅の制約で見る。
          const xOnly = ["auto", "scroll"].includes(d["overflow-x"]) &&
            !["auto", "scroll"].includes(d.overflow) &&
            !["auto", "scroll"].includes(d["overflow-y"]);
          if (xOnly)
            return !!(d.width || d["max-width"] ||
              d["min-width"] === "0" || d.flex !== undefined) ||
              `horizontal scroll surface "${s}" has no width bound ` +
              `(width/max-width/min-width:0/flex)`;
          return (d["max-height"] && d["max-height"] !== "none") ||
            (d.height && d.height !== "auto") ||
            d["min-height"] === "0" || d["min-height"] === "0px" ||
            d.flex !== undefined || d.inset !== undefined ||
            d.position === "fixed" || d.position === "absolute" ||
            `scroll surface "${s}" has no height bound ` +
            `(max-height/height/min-height:0/flex); it either never ` +
            `scrolls or pushes its window out of reach`;
        },
        exempt: {
          ".efrLootGrid":
            "ルートgrid自体は伸び、親の raidContainerGridArea がスクロールする",
          "#inventoryPanel.efrRaidInventoryModal .raidContainerGridArea.efrLootGrid":
            "親区画 raidInspectContainer の max-height と区画flexが境界（layout全窓シミュレーション対象）",
          "#efrLoadoutPanel:not(.efrLoadoutInline) .loadoutWindow":
            "固定モーダル直下の窓。layout_smoke の fixed-modal 検査が max-height+scroll を見る",
        } },
      { name: "usedInDom", check: selectorUsed },
    ],
  },
  {
    name: "discoveredKind",
    keys: discoveredKinds,
    facets: [
      { name: "classified",
        check: k => ITEM_KINDS.includes(k) ||
          (NON_ITEM_KINDS[k] || "").trim() !== "" ||
          `kind "${k}" is neither in ITEM_KINDS ` +
          `(efr_spec_tables.js) nor classified as non-item ` +
          `(new kinds must declare footprint/weight/icon/stack ` +
          `facets via the itemKind axis, or a non-item reason)` },
    ],
  },
  {
    name: "itemKind",
    keys: ITEM_KINDS,
    facets: [
      { name: "footprintDeclared",
        check: k => gridSpecBody.includes(`kind==="${k}"`) ||
          creationSites(k).some(c => /gridW|slots/.test(c)) ||
          (KIND_DEFAULTS_OK[k] || "").trim() !== "" ||
          `item kind "${k}" has no grid footprint branch, no ` +
          `gridW/slots at creation, and no declared default ` +
          `(bag shape would be an accident of the fallback)` },
      { name: "weightDeclared",
        check: k => weightBody.includes(`kind==="${k}"`) ||
          creationSites(k).some(c => /weight/.test(c)) ||
          (KIND_DEFAULTS_OK[k] || "").trim() !== "" ||
          `item kind "${k}" has no weight branch, no creation ` +
          `weight, and no declared default (0.5kg fallback)` },
      { name: "iconHandled",
        check: k => iconBody.includes(`kind==="${k}"`) ||
          (KIND_DEFAULTS_OK[k] || "").trim() !== "" ||
          `item kind "${k}" has no icon branch and no declared ` +
          `name-exact/generic fallback` },
      { name: "stackDeclared",
        check: k => !amountKinds.includes(k) ||
          planNameForKind(k) !== null ||
          `amount kind "${k}" has no stack/merge plan declaration` },
      { name: "marketCategory",
        check: k => {
          const market = sources.get("efr_market.js");
          const at = market.indexOf("function categoryOf");
          const body = market.slice(at, market.indexOf("\n  }", at));
          return body.includes(`${k}:`) ||
            `item kind "${k}" has no market category ` +
            `(falls into その他 invisibly)`;
        } },
      { name: "semanticVerification",
        check: k => hasSemanticCheck(k),
        exempt: {
          placeable: "設置物の意味チェックは未整備（分類と面の存在はここで見る）",
          tool: "工具の意味チェックは未整備（分類と面の存在はここで見る）",
          storageCase: "保管ケースの意味チェックは未整備（分類と面の存在はここで見る）",
          repair: "修理品の意味チェックは未整備（分類と面の存在はここで見る）",
        } },
    ],
  },
  {
    name: "sourceFile",
    keys: sourceFiles,
    facets: [
      { name: "classifiedOrVerified",
        check: f => otherSmokeSource.includes(f) ||
          (FILE_CLASSIFICATION[f] || "").trim() !== "" ||
          `source file "${f}" is mentioned by no smoke and has ` +
          `no classification (declare what verifies it, or add a ` +
          `semantic check; an unclassified file is invisible)` },
      { name: "loadedOrLinked",
        check: f => f === "index.html" ||
          indexHtml.includes(f) ||
          f.endsWith(".test.js") ||
          `source file "${f}" is not loaded from index.html ` +
          `(dead file or missing script/link tag)` },
    ],
  },
  {
    name: "displayText",
    keys: rootFiles,
    facets: [
      { name: "noEmptyStateText",
        check: f => {
          const src = stripComments(sources.get(f));
          const m = src.match(EMPTY_STATE);
          return !m ||
            `empty-state text "${m[0]}" in ${f} ` +
            `(show the bare grid/frame, not a message)`;
        } },
      { name: "noRedundantHeading",
        check: f => {
          const src = stripComments(sources.get(f));
          const m = src.match(REDUNDANT_HEAD);
          return !m ||
            `redundant heading "${m[0]}" in ${f} ` +
            `(the name alone is enough: バッグ / 車)`;
        } },
    ],
  },
];

// 面カタログ: 全軸が定義・配線・幅・高さ・意味・逆向き・表示文の
// 7面を持つか、理由つきで免除するか。面の省略は missing-facet で
// FAILになる（幅だけ見て高さが無い、が再発しない形）。
const FACET_CATALOG = {
  ui: ["definition", "wiring", "fitWidth", "fitHeight",
    "semantic", "reverse", "text"],
};
const NO_FIT = "寸法を持たない軸（収まりは grid/scroll/inspect 軸で見る）";
const NO_TEXT = "表示文を持たない軸（表示文は displayText 軸で全ファイル走査）";
const AXIS_META = {
  stackKind: {
    covers: {
      mergePlanDefined: ["definition"], planWiredIntoCanFit: ["wiring"],
      planWiredIntoAdd: ["wiring"], semanticVerification: ["semantic"],
    },
    facetExemptions: {
      fitWidth: NO_FIT, fitHeight: NO_FIT, text: NO_TEXT,
      reverse: "プラン側の孤児は stackPlan 軸で見る",
    },
  },
  stackPlan: {
    covers: {
      wiredIntoCanFit: ["wiring"], wiredIntoAdd: ["wiring"],
      returnsMergesAndAdditions: ["definition"],
      semanticVerification: ["semantic"],
    },
    facetExemptions: {
      fitWidth: NO_FIT, fitHeight: NO_FIT, text: NO_TEXT,
      reverse: "kind側からの対応は stackKind 軸で見る",
    },
  },
  acquisitionBypass: {
    covers: { declaredOrCommitPath: ["definition", "wiring", "reverse"] },
    facetExemptions: {
      fitWidth: NO_FIT, fitHeight: NO_FIT, text: NO_TEXT,
      semantic: "迂回箇所の列挙そのものが意味（宣言例外以外はFAIL）",
    },
  },
  dragTarget: {
    covers: {
      handledInPerformDrop: ["definition", "wiring", "reverse"],
      carriesCell: ["definition"], cellForwarded: ["wiring"],
      semanticVerification: ["semantic"],
    },
    facetExemptions: { fitWidth: NO_FIT, fitHeight: NO_FIT, text: NO_TEXT },
  },
  gridSurface: {
    covers: {
      trackWidthConsistent: ["definition", "fitWidth"],
      noPaddingStrip: ["fitWidth", "fitHeight"],
      graphPaperAligned: ["definition", "fitWidth", "fitHeight"],
      heightFit: ["fitHeight"], usedInDom: ["reverse"],
      semanticVerification: ["semantic"],
    },
    facetExemptions: {
      wiring: "CSS面の配線は usedInDom（逆向き）と layout 全窓シミュレーションで見る",
      text: NO_TEXT,
    },
  },
  scrollSurface: {
    covers: {
      heightBound: ["definition", "fitHeight"], usedInDom: ["reverse"],
    },
    facetExemptions: {
      wiring: "CSS面の配線は usedInDom と layout 全窓シミュレーションで見る",
      fitWidth: "横スクロール面の幅は gridSurface の幅面と layout で見る",
      semantic: "スクロール面の意味は layout 全窓シミュレーション（到達可能性）で見る",
      text: NO_TEXT,
    },
  },
  inspectSection: {
    covers: {
      headOneRow: ["definition", "fitWidth"],
      sectionNotStartShrunk: ["fitHeight"],
    },
    facetExemptions: {
      wiring: "区画の配線は layout 全窓シミュレーションで見る",
      semantic: "区画の意味は layout 全窓シミュレーションと実機確認で見る",
      reverse: "index.html の区画列挙が正本（CSS側の孤児は grid/scroll の usedInDom で見る）",
      text: "見出し文は displayText 軸で走査する",
    },
  },
  discoveredKind: {
    covers: { classified: ["definition", "reverse"] },
    facetExemptions: {
      wiring: "アイテムkindの配線は itemKind 軸で見る",
      fitWidth: NO_FIT, fitHeight: NO_FIT, text: NO_TEXT,
      semantic: "分類そのものが意味（未分類はFAIL）",
    },
  },
  itemKind: {
    covers: {
      footprintDeclared: ["definition", "fitWidth", "fitHeight"],
      weightDeclared: ["definition"], iconHandled: ["definition"],
      stackDeclared: ["wiring"], marketCategory: ["wiring", "text"],
      semanticVerification: ["semantic"],
    },
    facetExemptions: {
      reverse: "発見kind側の分類は discoveredKind 軸で見る",
    },
  },
  sourceFile: {
    covers: {
      classifiedOrVerified: ["definition", "semantic"],
      loadedOrLinked: ["wiring", "reverse"],
    },
    facetExemptions: {
      fitWidth: NO_FIT, fitHeight: NO_FIT,
      text: "表示文は displayText 軸で走査する",
    },
  },
  displayText: {
    covers: {
      noEmptyStateText: ["text", "definition"],
      noRedundantHeading: ["text"],
    },
    facetExemptions: {
      wiring: NO_FIT, fitWidth: NO_FIT, fitHeight: NO_FIT,
      semantic: "表示文規律そのものが意味（空表示・冗長見出しはFAIL）",
      reverse: "全表示ファイル走査が正本（新しいファイルは自動で対象）",
    },
  },
};
for (const axis of axes) {
  axis.domain = "ui";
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
  console.log(
    `generated[${axis}]: ${stat.generated} checks, ${stat.failed} failed`);
}
check(`ui spec coverage: ${result.generated} generated checks all pass`,
  result.failed === 0, result.problems.join(" | "));

console.log(`\nui_spec_coverage_smoke: ${pass} passed, ${fail} failed ` +
  `(${result.generated} checks generated from spec)`);
process.exit(fail ? 1 : 0);
