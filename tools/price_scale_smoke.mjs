#!/usr/bin/env node
// 価格の桁差スモーク（2026-12-20、ダッコフ参考）。
// 日常品の購入は数百、武器は数千、高額品（貴重品）の売却は
// 1万〜2万級。「高額品1つ＝武器数丁分」の桁差を固定する。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const base = read("efr_base_integration.js");
const design = read("EFR_GAME_DESIGN.md");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

const table = (src, name) => {
  const m = src.match(new RegExp(name + "=Object\\.freeze\\(\\{([\\s\\S]*?)\\}\\);"));
  if (!m) return null;
  const out = {};
  for (const e of m[1].matchAll(/(?:"([^"]+)"|(\d+)):(\d+)/g)) {
    out[e[1] ?? e[2]] = Number(e[3]);
  }
  return out;
};

const sell = v => Math.floor(v * 0.30);
const buy = v => Math.ceil(v * 1.50);

const material = table(base, "MATERIAL_BASE_VALUES");
check("material base values found", !!material);
check("daily material buy is hundreds (★1=150)",
  buy(material[1]) === 150, String(buy(material[1])));
check("top material buy reaches thousands (★5=7500)",
  buy(material[5]) === 7500, String(buy(material[5])));
check("material rarity spread is 50x base value",
  material[5] / material[1] === 50, String(material[5] / material[1]));

const valuable = table(base, "VALUABLE_BASE_VALUES");
check("valuable base values found", !!valuable);
const valuableSells = Object.values(valuable).map(sell);
check("valuable sell prices are 3,000-24,000",
  Math.min(...valuableSells) === 3000 && Math.max(...valuableSells) === 24000,
  valuableSells.join(","));
check("one top valuable sells for several weapons worth",
  Math.max(...valuableSells) >= buy(material[5]) * 3);

check("sell/buy rates unchanged (brake kept)",
  base.includes("ECONOMY_SELL_RATE=0.30") &&
  base.includes("ECONOMY_BUY_RATE=1.50"));
check("warehouse expansion currency scaled to same digits",
  base.includes("currency:2000}") && base.includes("currency:33000}"));
check("core shop stays core-denominated",
  base.includes("CORE_SHOP_EQUIPMENT_PRICES=Object.freeze([2,3,4,6,9])") &&
  base.includes("CORE_SHOP_RELIC_PRICES=Object.freeze([1,2,3,5,8])"));
check("design doc records the price policy",
  design.includes("高額品1つ＝武器数丁分") &&
  design.includes("貴重品の売却は3,000〜24,000"));

console.log(`price_scale_smoke: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
