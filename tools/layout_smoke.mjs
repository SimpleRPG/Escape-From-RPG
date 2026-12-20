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
 *  5. 幅×フォントシミュレーション（2026-12-11 きりあ指示）:
 *     コードが確定していればレイアウト結果も確定する。描画は不要で、
 *     画面幅・フォント拡大率・文字幅（フォールバック差）を入力として
 *     列挙し、テキスト折り返しと flex/grid の高さ・flex縮小配分を
 *     決定的に計算して、主要セクションが押しつぶされる組み合わせを検出する。
 *     想定と違うフォント代替が実機で出たら、その時その幅係数を表に足す。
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
  const walk = (text, media = null) => {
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
      if (sel.startsWith("@")) {
        let m = media;
        if (sel.startsWith("@media")) {
          const mx = sel.match(/max-width:\s*(\d+)px/), mn = sel.match(/min-width:\s*(\d+)px/);
          m = { max: mx ? +mx[1] : (media?.max ?? null), min: mn ? +mn[1] : (media?.min ?? null) };
        }
        walk(body, m);
      }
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
        for (const s of sel.split(",")) rules.push({ sel: s.trim().replace(/\s+/g, " "), decl, order: order++, media });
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
      const w = wrappers.filter(x => x.at < m.index && !x._filled).pop();
      if (w) { w._filled = true; for (const r of roots) { r.parent = w; w.children.push(r); } }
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
const FORCE_SHOW = new Set();
let EXPANDED_STATE = false; // details展開状態 // ボタン押下で表示される窓は display:none でも表示状態で評価
const ruleIndex = new Map();
for (const r of rules) {
  const last = r.parts[r.parts.length - 1];
  const keys = last.ids.map(i => "#" + i)
    .concat(last.classes.map(c => "." + c));
  if (!keys.length) keys.push(last.tag || "*");
  for (const k of keys) {
    if (!ruleIndex.has(k)) ruleIndex.set(k, []);
    ruleIndex.get(k).push(r);
  }
}
function styleOf(el, width = null) {
  if (width === null && el._style) return el._style;
  if (width !== null) { el._simStyles ??= new Map(); if (el._simStyles.has(width)) return el._simStyles.get(width); }
  const cand = new Set();
  for (const k of [el.id && "#" + el.id, ...el.classes.map(c => "." + c), el.tag, "*"])
    if (k && ruleIndex.has(k)) for (const r of ruleIndex.get(k)) cand.add(r);
  const matched = [...cand].filter(r => matchSelector(el, r.parts) &&
    (width === null || !r.media ||
      ((r.media.max === null || width <= r.media.max) && (r.media.min === null || width >= r.media.min))));
  matched.sort((a, b) =>
    a.spec[0] - b.spec[0] || a.spec[1] - b.spec[1] || a.spec[2] - b.spec[2] || a.order - b.order);
  const st = {};
  for (const r of matched) Object.assign(st, r.decl);
  if (width === null) el._style = st; else el._simStyles.set(width, st);
  return st;
}
const overflowY = (st) => st["overflow-y"] || st["overflow"] || "";
const flexShrink = (st) => {
  if (st["flex-shrink"] !== undefined) return parseFloat(st["flex-shrink"]);
  if (st["flex"]) {
    const p = st["flex"].split(/\s+/);
    if (p[0] === "none") return 0;
    if (p.length >= 1 && !isNaN(parseFloat(p[1]))) return parseFloat(p[1]);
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


/* ---------- 5. 幅×フォント シミュレーション ----------
 * 入力の列挙: viewport（S25級スマホ〜デスクトップ）× フォント拡大率
 * （システム文字サイズ設定）× 文字幅係数（フォント代替で太る/細る差）。
 * 各組み合わせで @media を幅で評価し、テキスト折り返し・flex/grid 高さ・
 * 縦flex窓の縮小配分を計算する。窓がスクロール可能（overflow auto/scroll）
 * なら子は自然高を保つので潰れない。overflow:hidden の窓で、縮める主要
 * セクションの配分高が自然高の35%未満かつ200px未満なら「隠れた」と判定。
 */
const VIEWPORTS = [
  ["small-phone", 320, 568], ["galaxy-s25", 360, 780], ["phone-384", 384, 854],
  ["phone-412", 412, 915], ["large-phone", 480, 800], ["small-tablet", 700, 900],
  ["tablet", 768, 1024], ["laptop", 1024, 768], ["desktop", 1280, 800],
];
const FONT_SCALES = [0.85, 1, 1.15, 1.3];
const WIDTH_FACTORS = [0.95, 1, 1.08]; // フォールバックで文字が太る分も含む

const charEm = (ch) => {
  const c = ch.codePointAt(0);
  if ((c >= 0x1100 && c <= 0x11ff) || (c >= 0x2e80 && c <= 0x9fff) ||
      (c >= 0xa000 && c <= 0xa4ff) || (c >= 0xac00 && c <= 0xd7a3) ||
      (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) ||
      (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6)) return 1; // 全角
  if (ch === " ") return 0.28;
  if (/[0-9]/.test(ch)) return 0.55;
  if (/[A-Z]/.test(ch)) return 0.68;
  if (/[iljtf.,:;!|']/.test(ch)) return 0.3;
  if (/[mw]/.test(ch)) return 0.85;
  if (/[a-z]/.test(ch)) return 0.5;
  return 0.4;
};
const textWidth = (text, fs, wf) =>
  [...text].reduce((a, ch) => a + charEm(ch), 0) * fs * wf;
function textLines(text, avail, fs, wf) {
  if (!text || avail <= 0) return text ? 1 : 0;
  // 全角はどこでも折り返し可、半角語は語単位で折り返す近似
  const tokens = text.match(/[A-Za-z0-9][A-Za-z0-9_.\-]*/g) && /[A-Za-z0-9]/.test(text)
    ? text.split(/(\s+|[A-Za-z0-9][A-Za-z0-9_.\-]*)/).filter(Boolean)
    : [...text];
  let lines = 1, cur = 0;
  for (const tok of tokens) {
    const w = textWidth(tok, fs, wf);
    if (cur > 0 && cur + w > avail) { lines++; cur = Math.min(w, avail); }
    else cur += w;
    while (cur > avail) { lines++; cur -= avail; }
  }
  return lines;
}
const px = (val, ctx, fs = 16, pctBase = null) => {
  if (val === undefined || val === null) return null;
  val = String(val).trim();
  if (val.startsWith("calc(") && val.endsWith(")")) {
    val = val.replace(/env\([^)]*\)/g, "0px");
    if (/var\(|[*\/]/.test(val)) return null;
    const terms = val.slice(5, -1).match(/[+-]?[^+-]+/g) || [];
    let sum = 0;
    for (const t of terms) {
      const sign = t.trim().startsWith("-") ? -1 : 1;
      const v = px(t.trim().replace(/^[+-]/, ""), ctx, fs, pctBase);
      if (v === null) return null;
      sum += sign * v;
    }
    return sum;
  }
  const mm = val.match(/^(min|max)\((.+)\)$/);
  if (mm) {
    const vs = mm[2].split(",").map(v => px(v, ctx, fs, pctBase)).filter(v => v !== null);
    return vs.length ? (mm[1] === "min" ? Math.min(...vs) : Math.max(...vs)) : null;
  }
  const m = val.match(/^(-?[\d.]+)(px|em|rem|%|vh|dvh|vw)?$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  switch (m[2]) {
    case "em": case "rem": return n * fs;
    case "%": return pctBase === null ? null : n / 100 * pctBase;
    case "vh": case "dvh": return n / 100 * ctx.vh;
    case "vw": return n / 100 * ctx.vw;
    default: return n;
  }
};
const sides = (st, prop, ctx, fs, pctBase) => {
  const v = st[prop];
  let t = 0, r = 0, b = 0, l = 0;
  if (v) {
    const p = v.split(/\s+/).map(x => px(x, ctx, fs, pctBase) ?? 0);
    [t, r = t, b = t, l = r] = p;
  }
  const one = (k, d) => px(st[`${prop}-${k}`], ctx, fs, pctBase) ?? d;
  return { t: one("top", t), r: one("right", r), b: one("bottom", b), l: one("left", l) };
};
const TAG_FS = { h1: 2, h2: 1.5, h3: 1.17, h4: 1, small: 0.83 };
function fontSizeOf(el, st, parentFs, ctx) {
  const v = px(st["font-size"], ctx, parentFs, parentFs);
  if (v !== null) return v;
  if (el.tag === "button" || el.tag === "input" || el.tag === "select") return 15 * ctx.fontScale;
  return parentFs * (TAG_FS[el.tag] || 1);
}
/* JSで生成される動的中身の代表注入（空コンテナのままでは高さ0になるため）。
 * 件数はコード由来: プリセット PRESET_MAX、装備スロット6種。リスト類は代表4行。 */
const presetMax = +(loadoutJs.match(/PRESET_MAX\s*=\s*(\d+)/)?.[1] || 5);
const fake = (tag, classes, text = "", children = []) => {
  const el = { tag, id: "", source: "(sim)", classes, children, parent: null, text, hiddenAttr: false };
  children.forEach(c => c.parent = el);
  return el;
};
function syntheticChildren(el, ctx = null) {
  if (el.children.length || el.text) return null;
  const key = el.id + " " + el.classes.join(" ");
  if (/loadoutPresets/.test(key))
    return Array.from({ length: presetMax }, (_, i) => fake("div", ["loadoutPresetRow"], "", [
      fake("span", ["loadoutPresetName"], `プリセット${i + 1}（空き）`),
      fake("div", ["loadoutPresetButtons"], "", [fake("button", [], "現在の装備を保存")]),
    ]));
  if (/loadoutEquip/.test(key))
    return ["頭", "胴", "脚", "武器1", "武器2", "バッグ"].map(t =>
      fake("div", ["loadoutSlot"], "", [fake("strong", [], t), fake("span", [], "なし")]));
  if (/efrPetCage/.test(key))
    return Array.from({ length: 8 }, () => fake("div", ["efrPetCageSlot"], "空き"));
  if (/loadoutList|loadoutCarry|loadoutStash/.test(key))
    return Array.from({ length: 4 }, () => fake("div", ["loadoutItem"], "", [
      fake("span", [], "アイテム名サンプル"), fake("small", [], "x3")]));
  if (/loadoutTotals/.test(key))
    return ["装備重量 0.0kg", "武器1 攻 —", "武器2 攻 —"].map(t => fake("span", [], t));
  if (/loadoutMeta/.test(key)) return [fake("span", [], "重量 0.0 / 20.0 kg　今日の世界：ボスの日")];
  if (/raidInventoryStatus/.test(key))
    return [fake("div", ["raidStatusChips"], "", ["Lv 12", "職業 斥候", "仮クレジット 1200"].map(t => fake("span", ["raidStatusChip"], t))),
      ...["HP 80/100", "MP 30/40", "重量 12.0kg", "攻撃 45"].map(t => fake("div", ["raidStatusCell"], t))];
  if (/Tabs|TabGroup|ModeSwitch|CategorySwitch/.test(key))
    return ["拠点", "店", "市場", "工房", "状態", "倉庫"].map(t => fake("button", [], t));
  if (ctx && styleOf(el, ctx.vw)["display"] === "grid")
    return Array.from({ length: 8 }, (_, i) => fake("div", [], `項目${i + 1}`));
  if (/List|Grid|Rows|Items|Cards|Shop|Market|Craft|Inventory|Stash|Body|Content|Sections|Slots|Menu|Options|Recipes|Facilities/.test(key))
    return Array.from({ length: 6 }, (_, i) => fake("div", [], "", [
      fake("span", [], `項目サンプル${i + 1} 説明テキスト`),
      fake("small", [], "x3 / 価格 120"),
      fake("button", [], "選択"),
    ]));
  if (/efrWishlistPreview|loadoutWishlistContent/.test(key))
    return [fake("div", [], "欲しいものリストの素材進捗サンプル"), fake("div", [], "鉄 x12 / 20")];
  return null;
}
function minContentWidth(el, ctx, parentFs) {
  const st = styleOf(el, ctx.vw);
  if (!FORCE_SHOW.has(el) && (st["display"] === "none" || el.hiddenAttr)) return 0;
  const fs = fontSizeOf(el, st, parentFs, ctx);
  const pad = sides(st, "padding", ctx, fs, ctx.vw);
  const basis = px(st["flex-basis"], ctx, fs, ctx.vw);
  const w = px(st["width"], ctx, fs, ctx.vw);
  const kids = el.children.length ? el.children : (syntheticChildren(el, ctx) || []);
  const kidW = kids.map(k => minContentWidth(k, ctx, fs));
  const gap = px(st["gap"]?.split(/\s+/)[0], ctx, fs, ctx.vw) ?? 0;
  let content = textWidth(el.text, fs, ctx.wf);
  if (kidW.length)
    content = Math.max(content, (st["display"] === "flex" && st["flex-direction"] !== "column")
      ? kidW.reduce((a, b) => a + b, 0) + gap * (kidW.length - 1)
      : Math.max(...kidW));
  return Math.max(w ?? 0, basis ?? 0, content + pad.l + pad.r + (st["border"] ? 2 : 0));
}
function estimateHeight(el, availW, ctx, parentFs) {
  const st = styleOf(el, ctx.vw);
  if (!FORCE_SHOW.has(el) && (st["display"] === "none" || el.hiddenAttr)) return 0;
  const fs = fontSizeOf(el, st, parentFs, ctx);
  const pad = sides(st, "padding", ctx, fs, availW);
  const borderY = st["border"] && !/^0|none/.test(st["border"]) ? 2 : 0;
  const borderX = borderY;
  let w = px(st["width"], ctx, fs, availW) ?? availW;
  const maxW = px(st["max-width"], ctx, fs, availW);
  if (maxW !== null) w = Math.min(w, maxW);
  const minW = px(st["min-width"], ctx, fs, availW);
  if (minW !== null) w = Math.max(w, minW);
  const innerW = Math.max(10, w - pad.l - pad.r - borderX);
  const lh = st["line-height"]
    ? (px(st["line-height"], ctx, fs, fs) ?? parseFloat(st["line-height"]) * fs)
    : 1.4 * fs;
  let content = el.text ? textLines(el.text, innerW, fs, ctx.wf) * lh : 0;
  const kids = (el.children.length ? el.children : (syntheticChildren(el, ctx) || []))
    .filter(k => styleOf(k, ctx.vw)["display"] !== "none" && !k.hiddenAttr &&
      !["absolute", "fixed"].includes(styleOf(k, ctx.vw)["position"]) &&
      !(el.tag === "details" && !EXPANDED_STATE && k.tag !== "summary"));
  const gap = px(st["gap"]?.split(/\s+/).pop(), ctx, fs, innerW) ?? 0;
  const kidH = (k, kw) => {
    const ks = styleOf(k, ctx.vw);
    const mar = sides(ks, "margin", ctx, fs, kw);
    return estimateHeight(k, kw, ctx, fs) + mar.t + mar.b;
  };
  if (kids.length) {
    if (st["display"] === "grid") {
      const tpl = st["grid-template-columns"] || "1fr";
      const rep = tpl.match(/repeat\((\d+),(.+)\)/);
      const tracks = rep ? Array(+rep[1]).fill(rep[2].trim())
        : tpl.split(/\s+(?![^()]*\))/).filter(Boolean);
      const fixed = tracks.reduce((a, t) => a + (px(t, ctx, fs, innerW) ?? 0), 0);
      const frTotal = tracks.reduce((a, t) => {
        const m = t.match(/([\d.]+)fr/); return a + (m ? +m[1] : 0);
      }, 0) || 1;
      const colW = tracks.map(t => {
        const m = t.match(/([\d.]+)fr/);
        return m ? Math.max(10, (innerW - fixed - gap * (tracks.length - 1)) * +m[1] / frTotal)
                 : (px(t, ctx, fs, innerW) ?? innerW / tracks.length);
      });
      let rowsH = 0;
      for (let i = 0; i < kids.length; i += colW.length) {
        const row = kids.slice(i, i + colW.length);
        rowsH += Math.max(...row.map((k, j) => kidH(k, colW[j])));
        if (i + colW.length < kids.length) rowsH += gap;
      }
      content += rowsH;
    } else if (st["display"] === "flex" && st["flex-direction"] !== "column") {
      // 横flex: 子の幅（basis/最小内容/伸長）を決め、wrapなら行に詰める
      const widths = kids.map(k => {
        const ks = styleOf(k, ctx.vw);
        const basis = px(ks["flex-basis"], ctx, fs, innerW);
        const kw = px(ks["width"], ctx, fs, innerW);
        return Math.min(innerW, basis ?? kw ?? minContentWidth(k, ctx, fs));
      });
      const grow = kids.map(k => {
        const ks = styleOf(k, ctx.vw);
        if (ks["flex-grow"] !== undefined) return parseFloat(ks["flex-grow"]);
        const p = (ks["flex"] || "").split(/\s+/);
        return p[0] && !isNaN(parseFloat(p[0])) ? parseFloat(p[0]) : 0;
      });
      const free = innerW - widths.reduce((a, b) => a + b, 0) - gap * (kids.length - 1);
      const gTotal = grow.reduce((a, b) => a + b, 0);
      if (free > 0 && gTotal > 0)
        widths.forEach((_, i) => widths[i] += free * grow[i] / gTotal);
      if (st["flex-wrap"] === "wrap") {
        let rowsH = 0, rowW = 0, rowH = 0;
        kids.forEach((k, i) => {
          if (rowW > 0 && rowW + gap + widths[i] > innerW) {
            rowsH += rowH + gap; rowW = 0; rowH = 0;
          }
          rowW += (rowW ? gap : 0) + widths[i];
          rowH = Math.max(rowH, kidH(k, widths[i]));
        });
        content += rowsH + rowH;
      } else {
        content += Math.max(...kids.map((k, i) => kidH(k, widths[i])));
      }
    } else {
      content += kids.reduce((a, k) => a + kidH(k, innerW), 0) +
        (st["display"] === "flex" ? gap * (kids.length - 1) : 0);
    }
  }
  let h = pad.t + pad.b + borderY + content;
  const fixedH = px(st["height"], ctx, fs, ctx.vh);
  if (fixedH !== null) h = fixedH;
  const minH = px(st["min-height"], ctx, fs, ctx.vh);
  if (minH !== null) h = Math.max(h, minH);
  if ((el.tag === "button") && minH === null) h = Math.max(h, 44);
  if ((el.tag === "input" || el.tag === "select") && minH === null) h = Math.max(h, 36);
  const maxH = px(st["max-height"], ctx, fs, ctx.vh);
  if (maxH !== null) h = Math.min(h, maxH);
  return h;
}
/* 縦flex窓の縮小配分を1組み合わせ分シミュレーションする */
function simulateWindow(win, ctx) {
  const st = styleOf(win, ctx.vw);
  const pad = sides(st, "padding", ctx, 16 * ctx.fontScale, ctx.vw);
  // 親パネルのpadding分を差し引いた窓幅（loadoutPanel padding:10px等）
  const parentPad = win.parent ? sides(styleOf(win.parent, ctx.vw), "padding", ctx, 16, ctx.vw) : { l: 0, r: 0 };
  const winW = Math.min(ctx.vw - parentPad.l - parentPad.r,
    px(st["width"], ctx, 16, ctx.vw) ?? ctx.vw);
  const innerW = Math.max(10, winW - pad.l - pad.r - (st["border"] ? 2 : 0));
  const maxH = px(st["max-height"], ctx, 16, ctx.vh) ?? px(st["height"], ctx, 16, ctx.vh);
  if (maxH === null) return null;
  const kids = win.children.filter(k =>
    styleOf(k, ctx.vw)["display"] !== "none" && !k.hiddenAttr);
  const gap = px(st["gap"]?.split(/\s+/).pop(), ctx, 16, innerW) ?? 0;
  const items = kids.map(k => {
    const ks = styleOf(k, ctx.vw);
    const mar = sides(ks, "margin", ctx, 16 * ctx.fontScale, innerW);
    const natural = estimateHeight(k, innerW, ctx, 16 * ctx.fontScale) + mar.t + mar.b;
    const shrinkable = flexShrink(ks) >= 1 &&
      (ks["min-height"] === "0" || ks["min-height"] === "0px" ||
       ["auto", "scroll"].includes(overflowY(ks)));
    return { el: k, natural, shrinkable, shrink: flexShrink(ks),
             headings: descendants(k).filter(e => e.tag === "h3").length };
  });
  const total = items.reduce((a, i) => a + i.natural, 0) + gap * (items.length - 1) + pad.t + pad.b;
  const scrollable = ["auto", "scroll"].includes(overflowY(st));
  const deficit = Math.max(0, total - maxH);
  const crushed = [];
  if (!scrollable && deficit > 0) {
    const shrinkTotal = items.filter(i => i.shrinkable)
      .reduce((a, i) => a + i.shrink * i.natural, 0);
    for (const i of items) {
      if (!i.shrinkable || i.headings < 1 || shrinkTotal === 0) continue;
      const allocated = Math.max(0, i.natural - deficit * (i.shrink * i.natural / shrinkTotal));
      if (allocated < 60 || (allocated < 0.35 * i.natural && allocated < 200))
        crushed.push({ label: label(i.el), natural: Math.round(i.natural),
                       allocated: Math.round(allocated) });
    }
  }
  return { total: Math.round(total), maxH: Math.round(maxH), crushed,
           items: items.map(i => `${label(i.el)}=${Math.round(i.natural)}`) };
}
const simWindows = all.filter(el => {
  const st = styleOf(el);
  return st["display"] === "flex" && st["flex-direction"] === "column" &&
    /vh|dvh/.test(st["max-height"] || st["height"] || "") &&
    el.children.some(c => descendants(c).filter(e => e.tag === "h3").length >= 1);
});
const simVariants = [["default", () => {}]];
if (presetBox && presetBox.classes.includes("presetCollapsed"))
  simVariants.push(["presets-expanded", () => {
    presetBox.classes = presetBox.classes.filter(c => c !== "presetCollapsed");
    all.forEach(e => { delete e._style; e._simStyles?.clear(); });
  }]);
let simCombos = 0;
const simFailures = [];
for (const [vname, apply] of simVariants) {
  apply();
  for (const win of simWindows)
    for (const [vpName, vw, vh] of VIEWPORTS)
      for (const fontScale of FONT_SCALES)
        for (const wf of WIDTH_FACTORS) {
          simCombos++;
          const r = simulateWindow(win, { vw, vh, fontScale, wf });
          if (process.env.LAYOUT_SIM_DEBUG && vpName === "galaxy-s25" && fontScale === 1 && wf === 1)
            console.log(`[sim-debug] ${label(win)} [${vname}] total=${r?.total} maxH=${r?.maxH} items: ${r?.items.join(" ")}`);
          if (r && r.crushed.length)
            simFailures.push(`${label(win)} [${vname}] ${vpName} ${vw}x${vh} ` +
              `font x${fontScale} charW x${wf}: ` +
              r.crushed.map(c => `${c.label} natural ${c.natural}px -> allocated ${c.allocated}px`).join(", ") +
              ` (content ${r.total}px > window ${r.maxH}px)`);
        }
  if (vname === "presets-expanded" && presetBox) {
    presetBox.classes.push("presetCollapsed");
    all.forEach(e => { delete e._style; e._simStyles?.clear(); });
  }
}
check(`width/font simulation: no crushed primary section (${simWindows.length} windows x ` +
  `${VIEWPORTS.length} viewports x ${FONT_SCALES.length} font scales x ${WIDTH_FACTORS.length} char widths` +
  ` x ${simVariants.length} states = ${simCombos} combos)`,
  simFailures.length === 0,
  simFailures.slice(0, 4).join(" | ") +
  (simFailures.length > 4 ? ` | ... ${simFailures.length} combos crushed` : ""));


/* ---------- 6. 全画面・全窓・全パネル シミュレーション ----------
 * きりあ指示（2026-12-11）: モーダル中心ではなく全部やる。
 * 候補 = クラス/id が Window|Modal|Dialog|Panel|Overlay|Backdrop|Sheet|
 * Drawer|Popup|Screen に一致する要素、position:fixed の要素、
 * 縦flex＋vh制約の窓。ボタン押下で出る窓は hidden/display:none でも
 * 表示状態（FORCE_SHOW）で評価する。状態は既定／展開（collapsed・hidden
 * 除去＋active/open付与）の2状態 × 108組み合わせ = 216通り/窓。
 * 判定: 窓自体がスクロール可能なら到達可能。overflow:hidden 等で
 * スクロール不可かつ、内部スクロール子が吸収しきれない超過が残る場合は
 * 中身・ボタンが到達不能として FAIL。主要セクション（見出し付き）が
 * 60px未満に潰れる場合も FAIL。高さ制約が無く固定でもないパネルは
 * ページ／親スクロールで到達可能として構造検証のみ（件数を明示）。
 */
const WINDOW_RE = /(Window|Modal|Dialog|Panel|Overlay|Backdrop|Sheet|Drawer|Popup|Screen)/;
const candMap = new Map();
for (const el of all) {
  const st = styleOf(el);
  const named = WINDOW_RE.test(el.id) || el.classes.some(c => WINDOW_RE.test(c));
  const fixed = st["position"] === "fixed";
  const flexVh = st["display"] === "flex" && st["flex-direction"] === "column" &&
    /vh|dvh/.test(st["max-height"] || st["height"] || "");
  if (!named && !fixed && !flexVh) continue;
  const key = label(el) + "|" + el.source;
  const prev = candMap.get(key);
  if (!prev || descendants(el).length > descendants(prev).length) candMap.set(key, el);
}
const candidates = [...candMap.values()];
function simulateGeneric(win, ctx) {
  const st = styleOf(win, ctx.vw);
  const fs = 16 * ctx.fontScale;
  const pad = sides(st, "padding", ctx, fs, ctx.vw);
  const parentPad = win.parent
    ? sides(styleOf(win.parent, ctx.vw), "padding", ctx, 16, ctx.vw) : { l: 0, r: 0 };
  let winW = px(st["width"], ctx, fs, ctx.vw) ?? (ctx.vw - parentPad.l - parentPad.r);
  const maxW = px(st["max-width"], ctx, fs, ctx.vw);
  if (maxW !== null) winW = Math.min(winW, maxW);
  winW = Math.min(winW, ctx.vw);
  const innerW = Math.max(10, winW - pad.l - pad.r - (st["border"] ? 2 : 0));
  let bound = px(st["max-height"], ctx, fs, ctx.vh) ?? px(st["height"], ctx, fs, ctx.vh);
  if (bound === null && (st["position"] === "fixed" || st["inset"] !== undefined))
    bound = ctx.vh;
  if (bound === null) return null; // 制約なし: 親/ページスクロールで到達可能
  if (["auto", "scroll"].includes(overflowY(st))) return { bound, unreachable: 0, crushed: [] };
  const kids = (win.children.length ? win.children : (syntheticChildren(win, ctx) || []))
    .filter(k => (FORCE_SHOW.has(k) ||
      (styleOf(k, ctx.vw)["display"] !== "none" && !k.hiddenAttr)) &&
      !["absolute", "fixed"].includes(styleOf(k, ctx.vw)["position"]));
  const gap = (st["display"] === "flex" || st["display"] === "grid")
    ? (px(st["gap"]?.split(/\s+/).pop(), ctx, fs, innerW) ?? 0) : 0;
  const isRow = (st["display"] === "flex" && st["flex-direction"] !== "column") ||
    st["display"] === "grid";
  const items = kids.map(k => {
    const ks = styleOf(k, ctx.vw);
    const mar = sides(ks, "margin", ctx, fs, innerW);
    const natural = estimateHeight(k, innerW, ctx, fs) + mar.t + mar.b;
    const scrollChild = ["auto", "scroll"].includes(overflowY(ks));
    const shrinkable = scrollChild &&
      (ks["min-height"] === "0" || ks["min-height"] === "0px" ||
       flexShrink(ks) >= 1 && st["display"] === "flex");
    const floor = px(ks["min-height"], ctx, fs, ctx.vh) ?? 0;
    return { el: k, natural, shrinkable, floor,
             headings: descendants(k).filter(e => e.tag === "h3").length,
             buttons: descendants(k).filter(e => e.tag === "button").length +
               (k.tag === "button" ? 1 : 0) };
  });
  const textH = win.text ? textLines(win.text, innerW, fs, ctx.wf) * 1.4 * fs : 0;
  const contentH = isRow
    ? Math.max(0, ...items.map(i => i.natural))
    : items.reduce((a, i) => a + i.natural, 0) + gap * Math.max(0, items.length - 1);
  const total = pad.t + pad.b + textH + contentH;
  let deficit = Math.max(0, total - bound);
  const crushed = [];
  if (!isRow && deficit > 0) {
    for (const i of items) {
      if (deficit <= 0) break;
      if (!i.shrinkable) continue;
      const absorb = Math.min(deficit, Math.max(0, i.natural - i.floor));
      const allocated = i.natural - absorb;
      deficit -= absorb;
      if ((i.headings >= 1 || i.buttons >= 3) && allocated < 60 && i.natural >= 120)
        crushed.push({ label: label(i.el), natural: Math.round(i.natural),
                       allocated: Math.round(allocated) });
    }
  }
  return { bound: Math.round(bound), total: Math.round(total),
           unreachable: Math.round(deficit), crushed,
           buttons: items.reduce((a, i) => a + i.buttons, 0),
           items: items.map(i => `${label(i.el)}=${Math.round(i.natural)}${i.shrinkable?"(scroll)":""}`) };
}
let genCombos = 0, genBounded = 0;
const genFailures = [], genUnbounded = [], genEmpty = [];
for (const win of candidates) {
  const hasContent = descendants(win).length > 0 || win.text || syntheticChildren(win);
  if (!hasContent) { genEmpty.push(`${label(win)} (${win.source})`); continue; }
  let boundedHere = false;
  for (const state of ["default", "expanded"]) {
    EXPANDED_STATE = state === "expanded";
    const touched = [];
    if (win.classes.some(c => /hidden/i.test(c))) {
      touched.push([win, win.classes]);
      win.classes = win.classes.filter(c => !/hidden/i.test(c));
      all.forEach(e => { delete e._style; e._simStyles?.clear(); });
    }
    if (state === "expanded") {
      for (const e of [win, ...descendants(win)]) {
        const before = e.classes;
        const after = before.filter(c => !/collapsed|hidden/i.test(c));
        if (after.length !== before.length) { touched.push([e, before]); e.classes = after; }
      }
      if (!win.classes.includes("active")) { touched.push([win, win.classes]); win.classes = [...win.classes, "active", "open"]; }
      all.forEach(e => { delete e._style; e._simStyles?.clear(); });
    }
    FORCE_SHOW.add(win);
    for (const [vpName, vw, vh] of VIEWPORTS)
      for (const fontScale of FONT_SCALES)
        for (const wf of WIDTH_FACTORS) {
          genCombos++;
          const r = simulateGeneric(win, { vw, vh, fontScale, wf });
          if (r === null) continue;
          boundedHere = true;
          if (process.env.LAYOUT_SIM_DEBUG && vpName === "galaxy-s25" && fontScale === 1 && wf === 1)
            console.log(`[sim-all] ${label(win)} (${win.source}) [${state}] total=${r.total ?? "-"} bound=${r.bound} unreachable=${r.unreachable} items=${(r.items||[]).join(" ")}`);
          if (r.unreachable > 8 || r.crushed.length)
            genFailures.push(`${label(win)} (${win.source}) [${state}] ${vpName} ${vw}x${vh} ` +
              `font x${fontScale} charW x${wf}: content ${r.total}px > bound ${r.bound}px, ` +
              `unreachable ${r.unreachable}px (${r.buttons} buttons in window)` +
              (r.crushed.length ? ", crushed " + r.crushed.map(c =>
                `${c.label} ${c.natural}px->${c.allocated}px`).join(", ") : ""));
        }
    FORCE_SHOW.delete(win);
    EXPANDED_STATE = false;
    for (const [e, before] of touched) e.classes = before;
    if (touched.length) all.forEach(e => { delete e._style; e._simStyles?.clear(); });
  }
  if (boundedHere) genBounded++;
  else genUnbounded.push(`${label(win)} (${win.source})`);
}
if (process.env.LAYOUT_SIM_DEBUG) {
  console.log(`[sim-all] candidates=${candidates.length} bounded=${genBounded} ` +
    `unbounded(parent/page scroll)=${genUnbounded.length} empty-template=${genEmpty.length}`);
  console.log("[sim-all] unbounded:", genUnbounded.join(", "));
  console.log("[sim-all] empty:", genEmpty.join(", "));
}
check(`all-window simulation: no unreachable/crushed content (${candidates.length} windows/panels, ` +
  `${genBounded} height-bounded x 216 combos = ${genCombos} evaluated, ` +
  `${genUnbounded.length} unbounded via parent/page scroll, ${genEmpty.length} empty templates)`,
  genFailures.length === 0,
  [...new Set(genFailures.map(f => f.split(" [")[0]))].slice(0, 6).join(" | ") +
  (genFailures.length ? ` || first: ${genFailures[0]} | ${genFailures.length} combos failing` : ""));


/* 固定モーダル直下の窓は max-height＋スクロール必須（無いと長い中身が
 * 小画面で到達不能になる。KeyDetail/Confirm/Resume が該当していた） */
const unboundedModalWindows = [];
for (const win of candidates) {
  if (styleOf(win)["position"] !== "fixed") continue;
  for (const kid of win.children) {
    if (!kid.classes.some(c => /(Window|Dialog)$/.test(c))) continue;
    const ks = styleOf(kid);
    const hasBound = (ks["max-height"] && ks["max-height"] !== "none") ||
      (ks["height"] && ks["height"] !== "auto");
    // 窓自体がスクロールしなくても、内部スクロール領域があれば到達可能
    const innerScroll = descendants(kid).some(e => {
      const es = styleOf(e);
      return ["auto", "scroll"].includes(overflowY(es)) &&
        (es["min-height"] === "0" || es["min-height"] === "0px" || es["flex"] !== undefined);
    });
    if (!hasBound || (!["auto", "scroll"].includes(overflowY(ks)) && !innerScroll))
      unboundedModalWindows.push(`${label(kid)} in ${label(win)} (${win.source})`);
  }
}
check(`fixed-modal windows have max-height + scroll (${unboundedModalWindows.length} violations)`,
  unboundedModalWindows.length === 0, unboundedModalWindows.slice(0, 6).join(" | "));

/* ---------- 7. スロットグリッドのセル実寸・均一性 ----------
 * 2026-12-12 の戦利品画面バッググリッドズレで発覚した穴:
 * 従来の検証は高さ方向（crush/unreachable）だけを見ており、
 * 横方向の溢れ・見切れ、セル寸法の均一性、JS生成セル
 * （${cells} はテンプレート除去で消える）の実寸を見ていなかった。
 * 固定セル寸法（--efr-cell-size）×最大列数が表示領域幅を超えると、
 * 右列・下行が見切れて「セルが不揃い」に見える。
 * ここでは戦利品画面のバッググリッドについて、最終スタイルの
 * 列寸法が固定か可変かを判定し、固定なら必要幅と表示幅を比べる。
 * あわせて列と行の寸法指定が同じ形か（セルが正方形に保たれるか）
 * を見る。 */
{
  const gameSrc = read("game.js");
  const maxCols = Math.max(...[...gameSrc.matchAll(/\{cols:(\d+),caps:/g)].map(m => +m[1]));
  const cellVar = [...read("style.css").matchAll(/--efr-cell-size:\s*(\d+)px/g)].map(m => +m[1]);
  const cellPx = Math.min(...cellVar); // スマホ幅の値
  // 戦利品画面の表示幅（S25 360px）: 窓inset・装備帯・詳細パネルを引く
  const vw = 360;
  const stripEl = all.find(e => e.classes.includes("raidInspectGrid"));
  const stripCols = stripEl ? (styleOf(stripEl, vw)["grid-template-columns"] || "") : "";
  const stripPx = parseFloat((stripCols.match(/^(\d+(?:\.\d+)?)px/) || [])[1]) || 0;
  const detailEl = all.find(e => e.classes.includes("raidInspectDetail"));
  const detailFlex = detailEl ? (styleOf(detailEl, vw)["flex"] || "") : "";
  const detailPx = parseFloat((detailFlex.match(/(\d+(?:\.\d+)?)px\s*$/) || [])[1]) || 0;
  const areaW = vw - 10 - stripPx - detailPx - 24; // inset・gap・padding分
  // バッググリッド要素を合成して最終スタイルを取る
  const areaEl = all.find(e => e.id === "inventoryContents");
  const gridEl = { tag: "div", id: "", classes: ["efrSlotGrid", "efrBagGrid"],
    children: [], parent: areaEl || null, text: "", hiddenAttr: false, source: "synthetic" };
  const gst = styleOf(gridEl, vw);
  const colTpl = gst["grid-template-columns"] || "";
  const rowTpl = gst["grid-template-rows"] || "";
  const fixedCell = /var\(--efr-cell-size\)|\d+px/.test(colTpl) && !/minmax\(0,\s*1fr\)/.test(colTpl);
  const needW = maxCols * cellPx;
  const fits = !fixedCell || needW <= areaW;
  check(`slot grid cells fit display area (bag grid: ${fixedCell ? `fixed ${cellPx}px x max ${maxCols} cols = ${needW}px vs area ~${areaW}px at ${vw}px viewport` : "fluid columns capped by max-width"})`,
    fits,
    fixedCell ? `grid overflows by ${needW - areaW}px; right columns clipped (colTpl=${colTpl})` : "");
  const colKind = /minmax\(0,\s*1fr\)/.test(colTpl) ? "fluid" : "fixed";
  const rowKind = /minmax\(0,\s*1fr\)/.test(rowTpl) ? "fluid" : "fixed";
  const square = colKind === rowKind && (colKind === "fixed" || /var\(--efr-grid-cols\)\s*\/\s*var\(--efr-grid-rows\)/.test(gst["aspect-ratio"] || ""));
  check(`slot grid cells stay square/uniform (cols=${colKind}, rows=${rowKind}, aspect-ratio=${gst["aspect-ratio"] || "none"})`,
    square,
    "column and row sizing differ or fluid grid lacks aspect-ratio; cells become rectangles");
}


/* ---------- 8. 探索画面の全画面オーバーレイ ----------
 * 2026-12-12 きりあ指示: 画面全部が探索画面で、操作エリアの下も
 * 探索エリアが見える。Canvas全面＋HUD/スティック/ボタンの
 * 半透明オーバーレイであること、ボタンが画面内に収まり重ならない
 * こと、入力配線（移動/照準/攻撃）が残っていることを見る。
 * 実機の見た目・操作感はこの静的検証では分からない。 */
{
  const raidEl = all.find(e => e.id === "raidPanel");
  const hudEl = all.find(e => e.classes.includes("hud") && e.parent === raidEl);
  const wrapEl = all.find(e => e.classes.includes("efrGameWrap"));
  const controlsEl = all.find(e => e.classes.includes("controls") && e.parent === raidEl);
  const stickEl = all.find(e => e.id === "stickArea");
  const attackEl = all.find(e => e.id === "attackBtn");
  const durabilityEl = all.find(e => e.id === "durabilityWarnings");
  const petEl = { tag: "div", id: "efrPetHud", classes: ["efrPetHud"],
    children: [], parent: raidEl || null, text: "", hiddenAttr: false, source: "synthetic" };
  const st = (el) => el ? styleOf(el) : {};
  const alphaOf = (value) => {
    const alphas = [...String(value || "").matchAll(/rgba\([^)]*?,\s*([0-9.]+)\)/g)]
      .map(m => parseFloat(m[1]));
    return alphas.length ? Math.max(...alphas) : null;
  };
  const semi = (el, prop = "background") => {
    const a = alphaOf(st(el)[prop]);
    return a !== null && a < 0.85;
  };

  check("fullscreen raid: canvas wrap covers the whole raid panel",
    st(wrapEl).position === "absolute" && st(wrapEl).inset === "0",
    `wrap position=${st(wrapEl).position} inset=${st(wrapEl).inset}`);
  check("fullscreen raid: HUD overlays canvas and lets look-drag pass through",
    st(hudEl).position === "absolute" && st(hudEl)["pointer-events"] === "none" &&
    semi(hudEl?.children.find(e => e.tag === "span")),
    `hud position=${st(hudEl).position} pointer=${st(hudEl)["pointer-events"]}`);
  check("fullscreen raid: controls overlay whole screen without a deck background",
    st(controlsEl).position === "absolute" && st(controlsEl).inset === "0" &&
    st(controlsEl)["pointer-events"] === "none" &&
    ["none", "transparent"].includes(st(controlsEl).background),
    `controls position=${st(controlsEl).position} inset=${st(controlsEl).inset} bg=${st(controlsEl).background}`);
  check("fullscreen raid: floating stick area is left-bottom and touchable",
    st(stickEl).position === "absolute" && st(stickEl).left === "0" &&
    st(stickEl).bottom === "0" && st(stickEl).width === "50%" &&
    parseFloat(st(stickEl).height) >= 50 &&
    st(stickEl)["pointer-events"] === "auto",
    `stick ${JSON.stringify({position:st(stickEl).position,left:st(stickEl).left,bottom:st(stickEl).bottom,width:st(stickEl).width,height:st(stickEl).height,pointer:st(stickEl)["pointer-events"]})}`);
  check("fullscreen raid: attack button is a semi-transparent overlay button",
    st(attackEl).position === "absolute" &&
    st(attackEl)["pointer-events"] === "auto" && semi(attackEl),
    `attack position=${st(attackEl).position} bg=${st(attackEl).background}`);
  check("fullscreen raid: durability warnings sit below HUD, not on top of it",
    durabilityEl?.parent === hudEl &&
    st(durabilityEl).position === "absolute" &&
    /100%\s*\+\s*6px/.test(st(durabilityEl).top || "") &&
    st(durabilityEl)["pointer-events"] === "none",
    `parent=${label(durabilityEl?.parent || {})} top=${st(durabilityEl).top}`);
  check("fullscreen raid: pet HUD overlays instead of taking a layout strip",
    st(petEl).position === "absolute" && semi(petEl),
    `pet position=${st(petEl).position} bg=${st(petEl).background}`);

  // ボタン配置の幾何: CSS変数の基準値で代表ビューポートを評価する。
  const css = read("style.css");
  const varPx = (name) => parseFloat(
    (css.match(new RegExp(name + ":\\s*([0-9.]+)px")) || [])[1]);
  const attackSize = varPx("--efr-attack-size");
  const specialSize = varPx("--efr-special-size");
  const right = varPx("--efr-control-right");
  const bottom = varPx("--efr-control-bottom");
  const rectsFor = (vw, vh) => ({
    attack: { x: vw - right - attackSize, y: vh - bottom - attackSize,
      w: attackSize, h: attackSize },
    special: { x: vw - right - attackSize - 10 - specialSize,
      y: vh - bottom + 4 - specialSize, w: specialSize, h: specialSize },
    reload: { x: vw - right - 104, y: vh - bottom - attackSize - 14 - 42,
      w: 104, h: 42 },
    interact: { x: vw - right - 92, y: vh - bottom - attackSize - 64 - 42,
      w: 92, h: 42 },
    stick: { x: 0, y: vh * 0.36, w: vw / 2, h: vh * 0.64 },
  });
  const overlaps = (a, b) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const geometryFailures = [];
  for (const [vw, vh] of [[320, 640], [360, 740], [412, 915], [800, 360]]) {
    const r = rectsFor(vw, vh);
    for (const [name, rect] of Object.entries(r))
      if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > vw || rect.y + rect.h > vh)
        geometryFailures.push(`${name} outside ${vw}x${vh}`);
    if (overlaps(r.attack, r.special)) geometryFailures.push(`attack/special overlap ${vw}x${vh}`);
    if (overlaps(r.attack, r.reload)) geometryFailures.push(`attack/reload overlap ${vw}x${vh}`);
    if (overlaps(r.reload, r.interact)) geometryFailures.push(`reload/interact overlap ${vw}x${vh}`);
    if (overlaps(r.attack, r.stick)) geometryFailures.push(`attack/stick-area overlap ${vw}x${vh}`);
  }
  check("fullscreen raid: overlay buttons fit viewports without overlapping",
    geometryFailures.length === 0, geometryFailures.join(" | "));

  const index = read("index.html");
  const game = read("game.js");
  const gamepad = read("efr_gamepad.js");
  check("fullscreen raid: attack button uses an icon, not the attack text",
    /id="attackBtn"[^>]*aria-label="攻撃"[^>]*>\s*<svg class="attackButtonIcon"/.test(index) &&
    !/id="attackBtn"[^>]*>\s*攻撃\s*<\/button>/.test(index) &&
    game.includes("ATTACK_BUTTON_ICONS") &&
    game.includes('btn.setAttribute("aria-label",label)'),
    "attack button icon / aria-label wiring missing");
  check("fullscreen raid: throwable state swaps to a throw icon",
    game.includes('"投げる":') && game.includes('btn.dataset.attackMode'),
    "throw icon wiring missing");
  check("fullscreen raid: movement, look and attack input wiring remains",
    game.includes('stickArea.addEventListener(\n  "pointerdown"') &&
    game.includes('stickArea.addEventListener(\n  "pointermove"') &&
    game.includes("placeStickBase(event.clientX,event.clientY)") &&
    game.includes('event.target.closest("#stickArea")') &&
    game.includes('event.target.closest(".efrPetHud")') &&
    game.includes('event.target.closest("#inventoryPanel")') &&
    game.includes("attackButton.addEventListener(\n    \"pointerdown\""),
    "input wiring missing");
  check("fullscreen raid: gamepad connection fades touch controls",
    gamepad.includes('classList.add("efr-gamepad-connected")') &&
    gamepad.includes('classList.remove("efr-gamepad-connected")') &&
    css.includes("body.efr-gamepad-connected #raidPanel .controls"),
    "gamepad fade wiring missing");
}

/* ---------- 9. ルート／バッググリッド右端の半端列 ----------
 * 2026-12-12 きりあ指摘: 空グリッド右端に細い列が微妙に出る。
 * 原因は lootContents の padding がグリッド自身に残り、背景格子が
 * padding 帯へ繰り返されていたことと、グループグリッドが
 * max-width:100% で親幅に潰され固定トラックがはみ出すこと。
 * 外形は列数×セル寸法＋border ちょうど、padding は0、背景格子は
 * content-box 内だけに描く。代表ビューポートのセル寸法で実寸も
 * 計算し、右端の余りが0であることを見る。 */
{
  const lootEl = all.find(e => e.id === "lootContents");
  const groupGridEl = { tag: "div", id: "", classes: ["efrLootGroupGrid", "efrLootGrid"],
    children: [], parent: lootEl || null, text: "", hiddenAttr: false, source: "synthetic" };
  const bagHostEl = { tag: "div", id: "", classes: ["efrLootGroupGrid", "efrLootBagGridHost"],
    children: [], parent: lootEl || null, text: "", hiddenAttr: false, source: "synthetic" };
  const enemyBagGridEl = { tag: "div", id: "", classes: ["efrSlotGrid", "efrBagGrid"],
    children: [], parent: bagHostEl, text: "", hiddenAttr: false, source: "synthetic" };
  const norm = (v) => String(v || "").replace(/\s+/g, "");
  const exactWidth = "calc(var(--raid-loot-cell-size)*6+2px)";
  const styleCss = read("style.css");
  const cellAt = (vw) => {
    const base = parseFloat((styleCss.match(/--efr-cell-size:\s*([0-9.]+)px/) || [])[1]);
    const steps = [...styleCss.matchAll(
      /@media\(min-width:(\d+)px\)\{\s*:root\{\s*--efr-cell-size:\s*([0-9.]+)px/g)]
      .map(m => [+m[1], +m[2]]).sort((a, b) => a[0] - b[0]);
    return steps.reduce((cell, [min, px]) => vw >= min ? px : cell, base);
  };
  const failures = [];
  for (const vw of [320, 360, 384, 412, 480, 700, 768, 1024, 1280]) {
    const cell = cellAt(vw);
    const borderBox = cell * 6 + 2;
    const content = borderBox - 2; // padding 0 + border 1px×2
    if (!cell || content % cell !== 0)
      failures.push(`${vw}px: cell=${cell} content=${content} remainder=${content % cell}`);
    for (const [name, el, minRows] of [
      ["loot", lootEl, 2],
      ["loot-group", groupGridEl, 1],
    ]) {
      const st = styleOf(el, vw);
      // 実DOMの lootContents は efrLootGrid クラスがJSで付くため、
      // 合成側と同じ条件で評価できるよう一時的に付ける。
      if (name === "loot" && !el.classes.includes("efrLootGrid")) {
        el.classes.push("efrLootGrid");
        delete el._style; el._simStyles?.clear();
      }
      const s = styleOf(el, vw);
      if (norm(s.padding) !== "0" && norm(s.padding) !== "0px")
        failures.push(`${name} ${vw}px: padding=${s.padding}`);
      if (norm(s.width) !== exactWidth || norm(s["min-width"]) !== exactWidth)
        failures.push(`${name} ${vw}px: width=${s.width} min-width=${s["min-width"]}`);
      if (s["max-width"] !== "none")
        failures.push(`${name} ${vw}px: max-width=${s["max-width"]} can cap grid inside parent`);
      const expectedMinHeight = minRows === 1
        ? "calc(var(--raid-loot-cell-size)+2px)"
        : `calc(var(--raid-loot-cell-size)*${minRows}+2px)`;
      if (norm(s["min-height"]) !== expectedMinHeight)
        failures.push(`${name} ${vw}px: min-height=${s["min-height"]}`);
      if (norm(s["background-clip"]) !== "content-box,content-box,border-box")
        failures.push(`${name} ${vw}px: background-clip=${s["background-clip"]}`);
      if (name === "loot" && el.classes.includes("efrLootGrid")) {
        el.classes = el.classes.filter(c => c !== "efrLootGrid");
        delete el._style; el._simStyles?.clear();
      }
      void st;
    }
  }
  check("loot grid edge: width is exactly 6 cells + border, no partial right column " +
    "(320/360/384/412/480/700/768/1024/1280px viewports)",
    failures.length === 0, failures.slice(0, 6).join(" | "));

  const bagAreaEl = all.find(e => e.id === "inventoryContents");
  const bagGridEl = { tag: "div", id: "", classes: ["efrSlotGrid", "efrBagGrid"],
    children: [], parent: bagAreaEl || null, text: "", hiddenAttr: false, source: "synthetic" };
  const bagStyle = styleOf(bagGridEl, 360);
  check("bag grid edge: fluid columns fill the area exactly (no fixed-track remainder)",
    norm(bagStyle.width) ===
      "min(100%,calc(var(--efr-grid-cols)*var(--efr-cell-size))," +
      "calc(100cqh*var(--efr-grid-cols)/var(--efr-grid-rows)))" &&
    norm(bagStyle["grid-template-columns"]) ===
      "repeat(var(--efr-grid-cols),minmax(0,1fr))" &&
    norm(bagStyle["aspect-ratio"]) === "var(--efr-grid-cols)/var(--efr-grid-rows)",
    `width=${bagStyle.width} cols=${bagStyle["grid-template-columns"]} ` +
    `aspect=${bagStyle["aspect-ratio"]}`);
  // 高さ方向の収まり（2026-12-13 きりあ指摘: バッグ27/30で下段が切れる）。
  // 幅だけ見ていたのが検証の欠け。領域をコンテナにし、幅に高さ逆算の
  // 上限が入っていることと、全バッグ形状（列数x容量から行数を
  // 空行込みで多めに見積もる）が代表領域に正方形セルのまま収まる
  // ことを列挙して見る。
  const areaStyle = styleOf(bagAreaEl, 360);
  const heightFailures = [];
  if (areaStyle["container-type"] !== "size")
    heightFailures.push(
      `grid area container-type=${areaStyle["container-type"]} (cqh term cannot resolve)`);
  const maskShapes = [...read("game.js").matchAll(/\{cols:(\d+),caps:\[([\d,]+)\]/g)]
    .flatMap(m => m[2].split(",").map(cap => ({
      cols: +m[1],
      // 容量目標はバッグ容量＋ボーナス。ボーナス分として9と空行1行分を足して多めに見る。
      rows: Math.ceil((+cap + 9) / +m[1]) + 1,
    })));
  if (!maskShapes.length) heightFailures.push("no backpack masks enumerated");
  for (const { cols, rows } of maskShapes) {
    for (const [areaW, areaH] of [[124, 150], [172, 165], [260, 220], [360, 300]]) {
      const gridW = Math.min(areaW, cols * 26, areaH * cols / rows);
      const gridH = gridW * rows / cols;
      if (gridH > areaH + 0.01 || gridW > areaW + 0.01)
        heightFailures.push(
          `${cols}x${rows} in ${areaW}x${areaH}: grid ${gridW.toFixed(1)}x${gridH.toFixed(1)}`);
    }
  }
  check("bag grid height fit: whole grid fits area height with square cells " +
    `(all ${maskShapes.length} backpack shapes x representative areas)`,
    heightFailures.length === 0, heightFailures.slice(0, 6).join(" | "));
  check("enemy bag grid edge: host scrolls instead of capping the grid into a partial column",
    styleOf(bagHostEl, 360)["overflow-x"] === "auto" &&
    styleOf(enemyBagGridEl, 360)["max-width"] === "none",
    `host overflow-x=${styleOf(bagHostEl, 360)["overflow-x"]} ` +
    `grid max-width=${styleOf(enemyBagGridEl, 360)["max-width"]}`);
  const version = (read("index.html").match(
    /efr_raid_inventory\.css\?v=(\d{8})-(\d+)/) || []);
  check("loot grid edge: raid inventory CSS cache version bumped for the fix",
    version[1] > "20261212" || (version[1] === "20261212" && +version[2] >= 2),
    version[0] || "no version");
}


/* ---------- 8. 見出し短縮＋1列（2026-12-12） ----------
 * 「自分のバッグ」→「バッグ」、「車の中身」→「車」のように見出しを
 * 名前だけにし、折りたたみボタンまで見出し行1列に収める。
 * 実測（headless Chrome、320/360/384/412/480px）: バッグ見出しは
 * 全幅で1列・溢れなし（400px以下は見込み額ピルを落とす）。
 * ここでは文言と実効スタイルが戻らないことを固定する。 */
{
  const indexHtml = read("index.html");
  const gameJs = read("game.js");
  const eventsJs = read("efr_events.js");
  check("head shorten: bag heading is just バッグ (no 自分のバッグ)",
    indexHtml.includes("<strong>バッグ</strong>") &&
    !indexHtml.includes("自分のバッグ"),
    "index.html heading");
  check("head shorten: container heading is the name only (no ○○の中身 suffix)",
    !/lootTitle\.textContent=[^;]*の中身/.test(gameJs) &&
    gameJs.includes("lootTitle.textContent=title;") &&
    gameJs.includes("lootTitle.textContent=String(openContainer.name);"),
    "game.js lootTitle assignments");
  check("head shorten: merchant headings are 売る（バッグ）/買う（行商人）",
    eventsJs.includes("売る（バッグ）") &&
    eventsJs.includes("買う（行商人）") &&
    !eventsJs.includes("バッグの中身") &&
    !eventsJs.includes("行商人の品"),
    "efr_events.js merchant headings");

  const bagSection = all.find(e => e.classes.includes("raidInspectBag"));
  const bagHead = bagSection?.children.find(
    e => e.classes.includes("raidInspectSectionHead"));
  const bagValue = all.find(e => e.id === "raidInventoryBagValue");
  const lootTitleEl = all.find(e => e.id === "lootTitle");
  const headFailures = [];
  for (const vw of [320, 360, 384, 412, 480]) {
    if (!bagHead || styleOf(bagHead, vw)["flex-wrap"] !== "nowrap")
      headFailures.push(`bag head ${vw}px flex-wrap=${bagHead && styleOf(bagHead, vw)["flex-wrap"]}`);
    const valueDisplay = bagValue && styleOf(bagValue, vw)["display"];
    if (vw <= 400 && valueDisplay !== "none")
      headFailures.push(`bag value pill ${vw}px display=${valueDisplay} (must drop to keep one row)`);
    if (vw > 400 && valueDisplay === "none")
      headFailures.push(`bag value pill ${vw}px display=none (must show when it fits)`);
  }
  if (!lootTitleEl || styleOf(lootTitleEl, 412)["text-overflow"] !== "ellipsis")
    headFailures.push("loot title does not ellipsize inside the head row");
  check("head one row: bag head nowrap at 320/360/384/412/480px, value pill drops only <=400px",
    headFailures.length === 0, headFailures.join(" | "));
}


/* ---------- 9. 戦利品画面の被り・切れ（2026-12-20 実機スクショ） ----------
 * 実機で確認された型: (a) ステータス5列で重量「21.9/24.0」が
 * セル右端で切れる、(b) 下部情報バーのアクション列（使用／
 * クイック1に登録／クイック2に登録／ルートへ戻す／×）が
 * 画面幅を超え、左のアイテムアイコンと被って右端も切れる、
 * (c) 装備帯84px＋詳細118pxがバッグ幅を圧迫する。
 * ここでは実効スタイルで、切れない構造（3列＋重量2列分、
 * 情報バー縦積み＋アクションの自動折り返しグリッド、
 * 装備帯/詳細の上限）を固定する。 */
{
  const mk=(tag,id,classes,parent)=>{
    const el={tag,id,classes,children:[],parent:parent||null,text:"",hiddenAttr:false,source:"synthetic"};
    if(parent)parent.children.push(el);
    return el;
  };
  const panel=mk("section","inventoryPanel",["lootPanel","efrRaidInventoryModal"],null);
  const win=mk("div","",["raidInspectWindow"],panel);
  const statusPanel=mk("section","",["raidInspectSection","raidInspectStatusPanel"],win);
  const statusHost=mk("div","raidInventoryStatus",["raidInventoryStatus"],statusPanel);
  const cells=mk("div","",["raidStatusCells"],statusHost);
  const weightCard=mk("div","",["raidInventoryStatusCard","raidStatusVital","raidStatusWeight"],cells);
  const weightBar=mk("i","",[],weightCard);
  const grid=mk("div","",["raidInspectGrid"],win);
  const bagBody=mk("div","",["raidInspectBagBody"],grid);
  const detail=mk("aside","raidInspectDetail",["raidInspectDetail"],bagBody);
  const strip=mk("div","efrItemStrip",["efrItemStrip"],win);
  const stripMain=mk("div","",["efrItemStripMain"],strip);
  const stripIcon=mk("span","",["efrItemIcon"],stripMain);
  const stripActions=mk("div","",["efrItemStripActions"],strip);
  const stripButton=mk("button","",[],stripActions);
  const failures=[];
  for(const vw of [360,412]){
    const cols=styleOf(cells,vw)["grid-template-columns"]||"";
    if(!/repeat\(\s*6\s*,/.test(cols))
      failures.push(`status cells ${vw}px columns=${cols} (weight needs 2 of 6 cols)`);
    const span=styleOf(weightCard,vw)["grid-column"]||"";
    if(!/span\s*2/.test(span))
      failures.push(`weight cell ${vw}px grid-column=${span} (must span 2 of 6 cols)`);
    const barH=parseFloat(styleOf(weightBar,vw)["height"])||0;
    if(barH<5) failures.push(`status bar ${vw}px height=${barH} (too thin to read)`);
    if(styleOf(strip,vw)["flex-direction"]!=="column")
      failures.push(`item strip ${vw}px flex-direction=${styleOf(strip,vw)["flex-direction"]} (actions overlap icon)`);
    const act=styleOf(stripActions,vw);
    if(act["display"]!=="flex"||act["flex-wrap"]!=="wrap")
      failures.push(`strip actions ${vw}px display=${act["display"]} wrap=${act["flex-wrap"]} (must wrap inside window)`);
    if(styleOf(stripMain,vw)["display"]!=="none")
      failures.push(`strip main ${vw}px display=${styleOf(stripMain,vw)["display"]} (duplicates detail panel, overlaps actions)`);
    if(styleOf(stripButton,vw)["min-width"]!=="0")
      failures.push(`strip button ${vw}px min-width=${styleOf(stripButton,vw)["min-width"]} (must shrink inside grid)`);
    const gridCols=styleOf(grid,vw)["grid-template-columns"]||"";
    const stripPx=parseFloat((gridCols.match(/^(\d+(?:\.\d+)?)px/)||[])[1])||0;
    if(!stripPx||stripPx>80)
      failures.push(`equip strip ${vw}px=${stripPx} (bag area too narrow)`);
    const detailFlex=styleOf(detail,vw)["flex"]||"";
    const detailPx=parseFloat((detailFlex.match(/(\d+(?:\.\d+)?)px\s*$/)||[])[1])||0;
    if(!detailPx||detailPx>110)
      failures.push(`detail panel ${vw}px=${detailPx} (bag area too narrow)`);
  }
  const version=(read("index.html").match(
    /efr_raid_inventory\.css\?v=(\d{8})-(\d+)/)||[]);
  if(!(version[1]>"20261220"||(version[1]==="20261220"&&+version[2]>=1)))
    failures.push(`raid inventory CSS cache version=${version[0]||"none"}`);
  check("loot screen overlap/clip fix: status 6 cols + weight span, strip wraps without duplicate main, bag area widened (360/412px)",
    failures.length===0, failures.join(" | "));
}

/* ---------- 10. クラフト画面 上部グリッド＋下部詳細（2026-12-20） ----------
 * ダッコフ型: 上部はレシピ3列スクロール（名前中心）、下部は選択中
 * レシピの情報と製作。グリッドだけがスクロールし、詳細は下部に
 * 残る構造（縦flex＋グリッドflex:1/overflow-y:auto、詳細flex:none）が
 * 崩れると、詳細が画面外へ押し出されるかグリッドが押しつぶされる。
 * グリッドには最低高さ132px（1行＋次行の覗き）を保証する:
 * min-height:0だと360x740＋キュー5件でグリッドが49pxまで潰れた
 * （2026-12-20ヘッドレス実測）。溢れた分はセクション側がスクロールする。検索・台タブ・作れるものだけ・
 * 製作キューとIME変換中保護が維持されていることも固定する。 */
{
  const hubJs = read("efr_hub.js");
  const craftSrc = hubJs.slice(
    hubJs.indexOf("function renderCraft()"),
    hubJs.indexOf("function renderShop()"));
  const mk = (tag, classes, parent) => {
    const el = { tag, id: "", classes, children: [], parent: parent || null,
      text: "", hiddenAttr: false, source: "synthetic" };
    if (parent) parent.children.push(el);
    return el;
  };
  const section = mk("div", ["hubSection", "hubCraftSection"], null);
  const grid = mk("div", ["hubCraftGrid"], section);
  const cell = mk("div", ["hubCraftCell", "ready", "selected"], grid);
  const detail = mk("section", ["hubCraftDetail"], section);
  const failures = [];
  for (const vw of [320, 360, 412]) {
    const sec = styleOf(section, vw);
    if (sec.display !== "flex" || sec["flex-direction"] !== "column" ||
        sec.height !== "100%")
      failures.push(`craft section ${vw}px display=${sec.display} dir=${sec["flex-direction"]} height=${sec.height} (must fill window as column)`);
    const g = styleOf(grid, vw);
    if (g.display !== "grid" ||
        !/repeat\(\s*3\s*,\s*minmax\(0,\s*1fr\)\)/.test(g["grid-template-columns"] || ""))
      failures.push(`craft grid ${vw}px display=${g.display} cols=${g["grid-template-columns"]} (must be 3 fluid columns)`);
    if (g["overflow-y"] !== "auto" || g["min-height"] !== "132px" ||
        !/^1\s+1\s+auto$/.test(g.flex || ""))
      failures.push(`craft grid ${vw}px overflow-y=${g["overflow-y"]} min-height=${g["min-height"]} flex=${g.flex} (grid must scroll and keep >=132px, not crush under queue)`);
    if (sec["overflow-y"] !== "auto")
      failures.push(`craft section ${vw}px overflow-y=${sec["overflow-y"]} (section must scroll when grid min-height overflows)`);
    const d = styleOf(detail, vw);
    if (!/^0\s+0\s+auto$/.test(d.flex || ""))
      failures.push(`craft detail ${vw}px flex=${d.flex} (detail must stay at bottom, not shrink away)`);
    const c = styleOf(cell, vw);
    if (!c["border-color"] && !c["box-shadow"])
      failures.push(`craft cell ${vw}px selected state has no border/shadow`);
    if (c.display !== "flex" || c["flex-direction"] !== "row" ||
        c["align-items"] !== "center" || c["text-align"] !== "left")
      failures.push(`craft cell ${vw}px display=${c.display} dir=${c["flex-direction"]} align=${c["align-items"]} text=${c["text-align"]} (icon and name must be side by side)`);
  }
  const gridAt = craftSrc.indexOf('<div class="hubCraftGrid">');
  const detailAt = craftSrc.indexOf("${detail}");
  if (!(gridAt >= 0 && detailAt > gridAt))
    failures.push("craft markup order is not grid (top) then detail (bottom)");
  if (!craftSrc.includes('data-action="selectCraftRecipe"') ||
      !hubJs.includes('type==="selectCraftRecipe"'))
    failures.push("craft cell selection action missing");
  if (!craftSrc.includes("data-craft-search") ||
      !craftSrc.includes("hubCraftTabs") ||
      !craftSrc.includes('data-action="craftToggleCraftable"') ||
      !craftSrc.includes("hubCraftQueue"))
    failures.push("craft search/tabs/craftable-only/queue not maintained");
  if (!hubJs.includes("searchComposing"))
    failures.push("IME composing guard missing");
  // レシピLv（必要台Lv）は作れるセルでは情報にならないので常時出さない。
  // 台Lv不足の時だけ status の「○○ Lv.Nが必要」で出す。
  if (craftSrc.includes('"Lv."+st.level') || craftSrc.includes("Lv.${st.level}"))
    failures.push("recipe Lv is shown on every cell/detail (only facility-lacking status may show it)");
  if (!craftSrc.includes('+" Lv."+level+"が必要"'))
    failures.push("facility level requirement status missing");
  if (!craftSrc.includes('class="hubCraftCellMain"'))
    failures.push("craft cell name/status wrapper missing (icon+name side by side)");
  // 上のメニューグリッド（拠点ナビ3段）とクラフト内の台タブ・検索は
  // 畳めること。畳み状態はモジュール状態で持ち、再描画・タブ遷移で
  // 勝手に戻らない（renderのたびにクラスを当て直す）。
  const cssText = cssFiles.map(f => read(f)).join("\n");
  if (!hubJs.includes("let hubMenuCollapsed=false") ||
      !hubJs.includes('id="efrHubMenuToggle"') ||
      !hubJs.includes("hubMenuCollapsed=!hubMenuCollapsed") ||
      !hubJs.includes('classList.toggle("collapsed",hubMenuCollapsed)') ||
      !/\.efrHubTabs\.collapsed\{display:none(!important)?\}/.test(cssText))
    failures.push("hub menu grid is not collapsible with kept state");
  if (!hubJs.includes("let craftMenuCollapsed=false") ||
      !craftSrc.includes("hubCraftMenu") ||
      !craftSrc.includes('data-action="craftToggleMenu"') ||
      !hubJs.includes('type==="craftToggleMenu"') ||
      !/\.hubCraftMenu\.collapsed\{display:none\}/.test(cssText))
    failures.push("craft facility/search menu is not collapsible with kept state");
  const version = (read("index.html").match(
    /efr_hub\.js\?v=(\d{8})-(\d+)/) || []);
  if (!(version[1] > "20261220" ||
        (version[1] === "20261220" && +version[2] >= 7)))
    failures.push(`hub JS cache version=${version[0] || "none"}`);
  const cssVersion = (read("index.html").match(
    /style\.css\?v=(\d{8})-(\d+)/) || []);
  if (!(cssVersion[1] > "20261220" ||
        (cssVersion[1] === "20261220" && +cssVersion[2] >= 5)))
    failures.push(`style CSS cache version=${cssVersion[0] || "none"}`);
  check("craft screen: 3-col scroll grid on top, detail pinned bottom, search/tabs/queue/IME kept (320/360/412px)",
    failures.length === 0, failures.join(" | "));
}

console.log(`(skipped unsupported selectors: ${skippedSelectors})`);
console.log(`\nlayout_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
