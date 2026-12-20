#!/usr/bin/env node
// IME search smoke (2026-12-20 きりあ「即入力確定になる？かも」):
// 市場検索で変換中（composition中）に input が走ると、全体再描画で
// 入力欄が作り直されてIME変換が即確定してしまう。変換中は検索・
// 再描画を止め、確定後に1回だけ検索する形を固定する。
// レシピ検索（data-craft-search）も同種なので同じ型で守る。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const hub = readFileSync(join(ROOT, "efr_hub.js"), "utf8");
const marketSource = readFileSync(join(ROOT, "efr_market.js"), "utf8");
const specTablesSource =
  readFileSync(join(ROOT, "efr_spec_tables.js"), "utf8");
let pass = 0, fail = 0;
const check = (name, ok) => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};

// --- 市場側の振る舞い: 変換中は再描画しない ---
let renders = 0;
const save = {
  currency: 0, stash: [],
  base: { level: 1, facilities: {}, garden: { completedExpeditions: 1 } }
};
globalThis.window = {
  EFRGame: { save, logMessage() {}, persist() {} },
  EFRContentExpansion: {
    materialRarity: () => 1,
    catalog: { materialLootPool: () => [], materials: [] },
    __recipes: []
  },
  EFRMagic: { spellCatalog: () => [], behaviorCatalog: () => [] },
  EFRHub: { render() { renders++; } },
  EFRItemIcons: { markup: () => "" },
  EFRBaseCore: {
    itemUnitBaseValue: () => 100,
    itemBasicValue: () => 100,
    itemSellPrice: () => 30,
    currency: () => 0,
    canAddStashItems: () => true,
    materialCount: () => 0
  }
};
globalThis.document = { querySelector: () => null };
eval(specTablesSource);
eval(marketSource);
const market = globalThis.window.EFRMarket;

market.handleSearchInput("か", true);
check("market: no re-render while composing", renders === 0);
check("market: composing text not committed to query",
  market.render().includes('value=""'));

market.handleSearchInput("刀", false);
check("market: searches once after composition ends", renders === 1);
check("market: committed query applied",
  market.render().includes('value="刀"'));

// compositionend と直後の input で同じ値が二度来ても再描画は1回。
market.handleSearchInput("刀", false);
check("market: duplicate committed value does not re-render",
  renders === 1);

// 消去など値が変われば通常どおり検索する。
market.handleSearchInput("", false);
check("market: changed value searches again", renders === 2);

// --- ハブ側の配線: 変換中 input を止め、確定で検索する ---
check("hub: compositionstart tracked",
  hub.includes('addEventListener("compositionstart"'));
check("hub: compositionend tracked",
  hub.includes('addEventListener("compositionend"'));
check("hub: input guarded by isComposing",
  /addEventListener\("input"[\s\S]{0,400}isComposing/.test(hub));
check("hub: market search receives composing flag",
  hub.includes("handleSearchInput?.(e.target.value"));
check("hub: craft search guarded by same composition state",
  /data-craft-search[\s\S]{0,200}applyCraftFilter/.test(hub) &&
  hub.includes("searchComposing"));

console.log(`\nime_search_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
