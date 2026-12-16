#!/usr/bin/env node
// Dot icons smoke (2026-12-17): 汎用四角四つフォールバックへの退行防止。
// - item/material が同一絵でない
// - exact 対応表の全キーのアイコンファイルが実在する
// - 魚・餌・釣り竿・魚料理・弾薬変種の専用アイコンが実在する
// - 設計図 bp_* が全件ユニーク（同系統でも色帯で区別）
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICON = join(ROOT, "assets/items/svg/icon");
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

const read = f => readFileSync(join(ICON, f), "utf8");
check("item and material icons differ", read("item.svg") !== read("material.svg"));

const src = readFileSync(join(ROOT, "game.js"), "utf8");
const start = src.indexOf("const exact={");
const end = src.indexOf("\n  };", start);
const exact = {};
for (const m of src.slice(start, end).matchAll(/"([^"]*)":"([^"]+)"/g)) exact[m[1]] = m[2];
const missing = [...new Set(Object.values(exact))].filter(k => !existsSync(join(ICON, k + ".svg")));
check("all exact icon keys have files", missing.length === 0, missing.join(","));

for (const name of ["コイ", "ウナギ", "黄金魚", "ミミズ", "釣り竿", "ウナギの蒲焼き", ".45ACP", "ボルト Lv.5"]) {
  check(`dedicated icon for ${name}`, Boolean(exact[name]) && !["item", "material"].includes(exact[name]));
}

const bp = readdirSync(ICON).filter(f => /^bp_\d+\.svg$/.test(f));
const hashes = new Set(bp.map(f => createHash("md5").update(read(f)).digest("hex")));
check("all blueprint icons unique", bp.length === 240 && hashes.size === bp.length,
  `${bp.length} files, ${hashes.size} unique`);

// 暗背景（セル #171d25）で黒潰れするアイコンへの退行防止
// (2026-12-17 ショウガが fill="undefined" で黒い塊になっていた)
const lum = h => {
  const n = parseInt(h.slice(1, 7), 16);
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255);
};
const undef = [], tooDark = [];
for (const f of readdirSync(ICON).filter(f => f.endsWith(".svg"))) {
  const s = read(f);
  if (s.includes('fill="undefined"')) undef.push(f);
  let area = 0, weighted = 0, bright = 0;
  for (const m of s.matchAll(/<rect[^>]*width="([\d.]+)" height="([\d.]+)" fill="([^"]+)"/g)) {
    const a = +m[1] * +m[2];
    if (!/^#[0-9a-fA-F]{6}/.test(m[3])) { area += a; continue; }
    const L = lum(m[3]);
    area += a; weighted += a * L; if (L > 0.18) bright += a;
  }
  if (area && weighted / area < 0.035 && bright / area < 0.10) tooDark.push(f);
}
check("no undefined fill in icons", undef.length === 0, undef.join(","));
check("no black-blob icons on dark cell", tooDark.length === 0, tooDark.join(","));

console.log(`\ndot_icons_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
