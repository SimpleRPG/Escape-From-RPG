#!/usr/bin/env node
// 絵の確認画面の判定: 村人・農場建物・4方向が載り、タッチ操作だけで完結すること。
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const check = (n, ok) => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", n); };
const html = readFileSync(join(ROOT, "art_preview.html"), "utf8");
for (const f of ["farmer_down.svg", "merchant_down.svg", "prop_farm_barn.svg",
  "prop_farm_house.svg", "prop_farm_hut.svg", "prop_farm_windmill.svg", "prop_farm_well.svg",
  "player_down.svg", "player_left.svg", "player_right.svg", "player_up.svg",
  "farmer_left.svg", "farmer_right.svg", "farmer_up.svg",
  "merchant_left.svg", "merchant_right.svg", "merchant_up.svg"])
  check(`preview lists ${f}`, html.includes(f));
check("touch tabs for char/villager/building/pet",
  ["キャラ", "村人", "建物", "ペット"].every(t => html.includes(`"${t}"`)));
check("direction buttons 前/左/右/後ろ", ["前", "左", "右", "後ろ"].every(t => html.includes(t)));
check("prev/next big buttons", html.includes("前へ") && html.includes("次へ"));
check("all-dirs view toggle", html.includes("4方向まとめて"));
check("no keyboard requirement", !/keydown|keyup/.test(html));
check("portrait viewport", html.includes("width=device-width"));
check("index links to preview", readFileSync(join(ROOT, "index.html"), "utf8").includes("art_preview.html"));
const refs = [...html.matchAll(/assets\/[\w/.-]+\.svg/g)].map(m => m[0]);
check(`all ${refs.length} referenced svg exist`, refs.every(r => existsSync(join(ROOT, r))));
console.log(`art_preview_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
