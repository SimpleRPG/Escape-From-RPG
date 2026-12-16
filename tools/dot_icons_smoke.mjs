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

console.log(`\ndot_icons_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
