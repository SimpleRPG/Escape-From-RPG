// UI・配置系の仕様網羅 smoke: スクリプトが欠けを名指しする。
//
// Usage: node tools/ui_spec_coverage_smoke.mjs [rootDir] [--list]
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
import { generateChecks, runGeneratedChecks } from "./spec_coverage.mjs";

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
const cssMerged = new Map();
for (const f of ["efr_raid_inventory.css", "style.css"]) {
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
    }
  }
}
const gridSurfaces = [...cssMerged.keys()].filter(s =>
  /(efrLootGrid|efrSlotGrid)(\.[\w-]+)?$/.test(s) &&
  (cssMerged.get(s)["grid-template-columns"] ||
    cssMerged.get(s)["background-size"]));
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
            // 流動トラックは領域をちょうど埋めるか、列数×セル寸法の
            // 上限式を持つこと（固定セル幅の余りが出ない形）。
            const cols = d["grid-template-columns"] || "";
            return cols.includes("minmax(0,1fr)") ||
              cols.includes("var(--efr-grid-cols)") ||
              `grid tracks "${cols}" are neither fluid nor ` +
              `formula-capped (remainder column risk)`;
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
        appliesTo: s =>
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
        // 自分のバッグ面は全マス常時見える設計。幅だけでなく
        // 高さから逆算した幅上限（cqh）が無いと下段が見切れる
        // （2026-12-13 バッグ27/30）。
        appliesTo: s => s.includes("raidInventoryGridArea"),
        check: s => {
          const width = (surfaceDecls(s).width || "").replace(/\s+/g, "");
          return width.includes(
            "100cqh*var(--efr-grid-cols)/var(--efr-grid-rows)") ||
            `bag grid width "${surfaceDecls(s).width}" has no ` +
            `height-derived cap (100cqh term); bottom rows clip ` +
            `when the section is shorter than cols*cell aspect height`;
        } },
      { name: "semanticVerification",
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

const checks = generateChecks(axes);
if (listOnly) {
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
