#!/usr/bin/env node
/* EFR レイアウト構造検証（layout_smoke）
 * 使い方: node tools/layout_smoke.mjs [rootDir]
 *
 * なぜ必要か（2026-12-11 の出撃準備バグ）:
 *  verify_finishing / gamepad / 各 smoke は構文・名前解決・論理だけを見ており、
 *  CSS と DOM の組み合わせで起きる「セクションが押しつぶされて隠れる」型を
 *  一切検出できなかった。現在の装備グリッドだけが min-height:0 で縮む構造で、
 *  プリセット5行（内容以下に縮めない兄弟）に押しつぶされて高さ0になっていた。
 *
 * 検証内容（描画エンジンなしの静的構造解析）:
 *  1. crush: overflow:hidden の縦flex窓の中で、min-height:0＋スクロールで
 *     0まで縮める子が主要セクション（h3複数）を抱え、内容以下に縮めない
 *     大きな兄弟が同居している → 縮む側が隠れる危険として FAIL。
 *     （単一リストだけがスクロールする通常パターンは対象外）
 *  2. zero-height: collapsed/hidden 状態でないのに height:0 / max-height:0
 *     ＋ overflow:hidden で中身が消える要素。
 *  3. hidden-section: h3見出しを持つセクションが、hidden/collapsed 系クラス
 *     なしに display:none になっている。
 *  4. loadout invariants: プリセットは折りたためる（トグル＋既定collapsed＋
 *     CSSで非表示化）こと、現在の装備がプリセットより前にあり隠れていないこと。
 *
 * CSSセレクタは tag/#id/.class/:not(.class)/子孫/子 のみ対応。
 * それ以外（:has、属性、:hover等）はスキップし件数を表示する。
 * @media 内のルールも含める（スマホ幅が主対象のため最悪ケースとして評価）。
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

/* ---------- CSS parse ---------- */
function parseCss(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  let order = 0;
  // @media/@supports の中身も平坦化して拾う（波括弧の対応を数える）
  const walk = (text) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf("{", i);
      if (open < 0) break;
      const sel = text.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === "{") depth++;
        else if (text[j] === "}") depth--;
        j++;
      }
      const body = text.slice(open + 1, j - 1);
      if (sel.startsWith("@")) walk(body);
      else if (sel) {
        const decl = {};
        for (const d of body.split(";")) {
          const k = d.indexOf(":");
          if (k <= 0) continue;
          const prop = d.slice(0, k).trim();
          const val = d.slice(k + 1).trim().replace(/!important$/, "").trim();
          decl[prop] = val;
          if (prop === "overflow") { decl["overflow-x"] = val; decl["overflow-y"] = val; }
        }
        for (const s of sel.split(",")) rules.push({ sel: s.trim().replace(/\s+/g, " "), decl, order: order++ });
      }
      i = j;
    }
  };
  walk(css);
  return rules;
}

/* ---------- selector match (subset) ---------- */
let skippedSelectors = 0;
function parseSelector(sel) {
  // returns [{compound, combinator}] or null if unsupported
  if (/[:[\]+~]/.test(sel.replace(/:not\(\.[a-zA-Z0-9_-]+\)/g, ""))) return null;
  const parts = [];
  let combinator = " ";
  for (const tok of sel.split(/\s+/)) {
    if (tok === ">") { combinator = ">"; continue; }
    for (const piece of tok.split(">")) {
      if (!piece) { combinator = ">"; continue; }
      const nots = [...piece.matchAll(/:not\(\.([a-zA-Z0-9_-]+)\)/g)].map(m => m[1]);
      const core = piece.replace(/:not\(\.[a-zA-Z0-9_-]+\)/g, "");
      const m = core.match(/^([a-zA-Z][a-zA-Z0-9]*)?((?:[.#][a-zA-Z0-9_-]+)*)$/);
      if (!m && core !== "*") return null;
      const classes = [], ids = [];
      if (m) for (const c of m[2].matchAll(/([.#])([a-zA-Z0-9_-]+)/g))
        (c[1] === "." ? classes : ids).push(c[2]);
      parts.push({ tag: m && m[1] ? m[1].toLowerCase() : null, classes, ids, nots, combinator });
      combinator = " ";
    }
  }
  return parts.length ? parts : null;
}
const specificity = (parts) => parts.reduce((a, p) =>
  [a[0] + p.ids.length, a[1] + p.classes.length + p.nots.length, a[2] + (p.tag ? 1 : 0)], [0, 0, 0]);
function matchCompound(el, p) {
  if (p.tag && el.tag !== p.tag) return false;
  if (p.ids.some(id => el.id !== id)) return false;
  if (p.classes.some(c => !el.classes.includes(c))) return false;
  if (p.nots.some(c => el.classes.includes(c))) return false;
  return true;
}
function matchSelector(el, parts) {
  let idx = parts.length - 1;
  if (!matchCompound(el, parts[idx])) return false;
  let cur = el;
  while (idx > 0) {
    const comb = parts[idx].combinator;
    idx--;
    if (comb === ">") {
      cur = cur.parent;
      if (!cur || !matchCompound(cur, parts[idx])) return false;
    } else {
      let anc = cur.parent, found = null;
      while (anc) { if (matchCompound(anc, parts[idx])) { found = anc; break; } anc = anc.parent; }
      if (!found) return false;
      cur = found;
    }
  }
  return true;
}

/* ---------- DOM from templates ---------- */
function parseHtml(html, source) {
  const roots = [];
  const stack = [];
  const VOID = new Set(["br", "hr", "img", "input", "meta", "link"]);
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) {
      const t = m[5].trim();
      if (t && stack.length) stack[stack.length - 1].text += t;
      continue;
    }
    const [, close, tagRaw, attrs, selfClose] = m;
    const tag = tagRaw.toLowerCase();
    if (close) {
      for (let i = stack.length - 1; i >= 0; i--)
        if (stack[i].tag === tag) { stack.length = i; break; }
      continue;
    }
    const cls = (attrs.match(/class\s*=\s*"([^"]*)"/) || attrs.match(/class\s*=\s*'([^']*)'/) || [, ""])[1];
    const id = (attrs.match(/id\s*=\s*"([^"]*)"/) || [, ""])[1];
    const el = {
      tag, id, source,
      classes: cls.split(/\s+/).filter(c => /^[a-zA-Z0-9_-]+$/.test(c)),
      children: [], parent: stack[stack.length - 1] || null, text: "",
      hiddenAttr: /\shidden(\s|=|$)/.test(attrs),
    };
    if (el.parent) el.parent.children.push(el); else roots.push(el);
    if (!selfClose && !VOID.has(tag)) stack.push(el);
  }
  return roots;
}
function extractTrees() {
  const trees = [];
  if (existsSync(join(ROOT, "index.html")))
    trees.push(...parseHtml(read("index.html"), "index.html"));
  for (const f of readdirSync(ROOT).filter(f => f.endsWith(".js"))) {
    const src = read(f);
    // JSで作るパネル祖先（panel.id / panel.className）を再現する。
    // これが無いと #efrLoadoutPanel:not(...) のような上書きが効かず誤判定する。
    const wrappers = [];
    for (const m of src.matchAll(/(\w+)\.id\s*=\s*"([^"]+)";\s*\1\.className\s*=\s*"([^"]*)"/g))
      wrappers.push({ tag: "div", id: m[2], source: f, classes: m[3].split(/\s+/).filter(Boolean),
        children: [], parent: null, text: "", hiddenAttr: false, isWrapper: true, at: m.index });
    for (const m of src.matchAll(/`([^`]*)`/g)) {
      if (!m[1].includes("class=")) continue;
      // ${...} は除去（入れ子テンプレート内は対象外）
      const html = m[1].replace(/\$\{[^}]*\}/g, "");
      const roots = parseHtml(html, f);
      // 直前に定義されたパネル祖先へ結び付ける
      const w = wrappers.filter(x => x.at < m.index).pop();
      if (w) for (const r of roots) { r.parent = w; w.children.push(r); }
      else trees.push(...roots);
    }
    trees.push(...wrappers);
  }
  return trees;
}
const walkEls = (el, fn) => { fn(el); el.children.forEach(c => walkEls(c, fn)); };
const descendants = (el) => { const out = []; el.children.forEach(c => walkEls(c, e => out.push(e))); return out; };
const label = (el) => el.tag + (el.id ? "#" + el.id : "") + el.classes.map(c => "." + c).join("");

/* ---------- effective style ---------- */
const cssFiles = readdirSync(ROOT).filter(f => f.endsWith(".css"));
const rules = [];
for (const f of cssFiles) for (const r of parseCss(read(f))) {
  const parts = parseSelector(r.sel);
  if (!parts) { skippedSelectors++; continue; }
  rules.push({ ...r, parts, spec: specificity(parts) });
}
function styleOf(el) {
  if (el._style) return el._style;
  const matched = rules.filter(r => matchSelector(el, r.parts));
  matched.sort((a, b) =>
    a.spec[0] - b.spec[0] || a.spec[1] - b.spec[1] || a.spec[2] - b.spec[2] || a.order - b.order);
  const st = {};
  for (const r of matched) Object.assign(st, r.decl);
  el._style = st;
  return st;
}
const overflowY = (st) => st["overflow-y"] || st["overflow"] || "";
const flexShrink = (st) => {
  if (st["flex-shrink"] !== undefined) return parseFloat(st["flex-shrink"]);
  if (st["flex"]) {
    const p = st["flex"].split(/\s+/);
    if (p[0] === "none") return 0;
    if (p.length >= 2 && !isNaN(parseFloat(p[1]))) return parseFloat(p[1]);
    return 1;
  }
  return 1; // 既定
};
const isStateHidden = (el) =>
  el.hiddenAttr || el.classes.some(c => /hidden|collapsed/i.test(c));

const trees = extractTrees();
const all = [];
trees.forEach(t => walkEls(t, e => all.push(e)));
const wrappers = all.filter(e => e.isWrapper);

/* ---------- 1-3. structural checks (per panel-state variant) ---------- */
function structural(isBase) {
const crush = [];
for (const el of all) {
  const st = styleOf(el);
  if (st["display"] !== "flex" || st["flex-direction"] !== "column") continue;
  if (overflowY(st) !== "hidden") continue; // 窓自体がスクロールすれば潰れない
  const kids = el.children.filter(c => styleOf(c)["display"] !== "none" && !isStateHidden(c));
  const shrinkable = kids.filter(c => {
    const s = styleOf(c);
    return s["min-height"] === "0" && flexShrink(s) >= 1 &&
      ["auto", "scroll"].includes(overflowY(s));
  });
  for (const victim of shrinkable) {
    const headings = descendants(victim).filter(e => e.tag === "h3").length;
    if (headings < 2) continue; // 単一リストのスクロールは通常パターン
    const blockers = kids.filter(c => c !== victim &&
      styleOf(c)["min-height"] !== "0" && descendants(c).length >= 5);
    if (blockers.length)
      crush.push(`${label(el)} (${el.source}): ${label(victim)} (h3 x${headings}) can shrink to 0 beside ${blockers.map(label).join(", ")}`);
  }
}
/* ---------- 2. zero-height ---------- */
const zero = all.filter(el => {
  const st = styleOf(el);
  return !isStateHidden(el) && overflowY(st) === "hidden" &&
    (st["height"] === "0" || st["height"] === "0px" ||
     st["max-height"] === "0" || st["max-height"] === "0px") &&
    descendants(el).length > 0;
});
/* ---------- 3. hidden section ---------- */
// .efrStatusPanel{display:none} + .efrStatusPanel.active{display:block} のような
// 状態クラスで表示に戻るタブ型は対象外。
const hasStateShow = (el) => rules.some(r =>
  r.parts.length === 1 && r.decl["display"] && r.decl["display"] !== "none" &&
  el.classes.length && el.classes.every(c => r.parts[0].classes.includes(c)) &&
  r.parts[0].classes.length > el.classes.length);
// 状態クラス付き表示（インライン等）で意図的に隠す欄があるため基本状態のみ評価
const hiddenSec = !isBase ? [] : all.filter(el =>
  styleOf(el)["display"] === "none" && !isStateHidden(el) && !hasStateShow(el) &&
  descendants(el).some(e => e.tag === "h3"));
return { crush,
  zero: zero.map(e => `${label(e)} (${e.source})`),
  hiddenSec: hiddenSec.map(e => `${label(e)} (${e.source})`) };
}
// パネル状態クラス（.efrLoadoutInline 等）の有無で上書きが変わるため両状態を評価
const agg = { crush: new Set(), zero: new Set(), hiddenSec: new Set() };
const variants = [null];
for (const w of wrappers) {
  const toggles = new Set();
  for (const r of rules) for (const p of r.parts)
    if (p.ids.includes(w.id)) p.classes.forEach(c => toggles.add(c));
  for (const c of toggles) variants.push({ w, c });
}
for (const v of variants) {
  const added = v && !v.w.classes.includes(v.c);
  if (added) v.w.classes.push(v.c);
  all.forEach(e => delete e._style);
  const r = structural(v === null);
  for (const k of Object.keys(agg)) r[k].forEach(x => agg[k].add(x));
  if (added) v.w.classes = v.w.classes.filter(c => c !== v.c);
}
all.forEach(e => delete e._style);
check(`no crushable primary section in overflow:hidden flex window (${all.length} elements, ${variants.length} panel states)`,
  agg.crush.size === 0, [...agg.crush].slice(0, 4).join(" | "));
check("no zero-height hidden content", agg.zero.size === 0,
  [...agg.zero].slice(0, 4).join(", "));
check("no display:none section with heading (outside collapsed/hidden/state-toggle)",
  agg.hiddenSec.size === 0, [...agg.hiddenSec].slice(0, 4).join(", "));

/* ---------- 4. loadout invariants ---------- */
const loadoutJs = existsSync(join(ROOT, "efr_loadout.js")) ? read("efr_loadout.js") : "";
const presetBox = all.find(e => e.classes.includes("loadoutPresetBox"));
const equipBox = all.find(e => e.classes.includes("loadoutGrid"));
check("loadout: current equipment section exists and is not hidden",
  !!equipBox && styleOf(equipBox)["display"] !== "none" && !isStateHidden(equipBox));
check("loadout: presets collapsible (toggle + default collapsed + CSS hide)",
  loadoutJs.includes("loadoutPresetToggle") &&
  !!presetBox && presetBox.classes.includes("presetCollapsed") &&
  cssFiles.some(f => /presetCollapsed[^{]*\{[^}]*display\s*:\s*none/.test(read(f))));
if (equipBox && presetBox && equipBox.parent === presetBox.parent) {
  const sibs = equipBox.parent.children;
  check("loadout: equipment appears before presets",
    sibs.indexOf(equipBox) < sibs.indexOf(presetBox));
} else check("loadout: equipment appears before presets", false, "structure not found");

console.log(`(skipped unsupported selectors: ${skippedSelectors})`);
console.log(`\nlayout_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
