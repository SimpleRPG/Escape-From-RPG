#!/usr/bin/env node
// Craft UI smoke (2026-12-17 きりあ): 台タブ・未建設非表示・
// 斧/ナイフ手元→工作台・高密度行を固定する。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const hub = readFileSync(join(ROOT, "efr_hub.js"), "utf8");
const css = readFileSync(join(ROOT, "style.css"), "utf8");
const market = readFileSync(join(ROOT, "efr_market.js"), "utf8");
let pass = 0, fail = 0;
const check = (name, ok) => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};
const craft = hub.slice(hub.indexOf("function renderCraft()"), hub.indexOf("function renderShop()"));

check("recipes grouped by facility tabs",
  craft.includes("hubCraftTabs") && craft.includes('data-action="setCraftFacility"') &&
  hub.includes('type==="setCraftFacility"'));
check("unbuilt facility recipes hidden",
  craft.includes("return facilityBuilt(String(r?.facility"));
check("axe/knife hand group until workbench, then workbench",
  craft.includes('facility==="hand")return workbenchBuilt?"workbench":"hand"'));
check("original axe/knife duplicates hidden",
  craft.includes('(name==="斧"||name==="ナイフ")&&r?.facility!=="hand")return false'));
check("no unbuilt-facility status text in recipe rows",
  !craft.includes("が未建設"));
check("compact rows with icon, chips, quantity, queue, craft, wishlist",
  craft.includes("hubCraftRow") && craft.includes("itemIconMarkup") &&
  craft.includes("hubCraftChip") && craft.includes("data-craft-quantity") &&
  craft.includes('data-action="craftQueueAdd"') &&
  craft.includes('data-action="craft"') &&
  craft.includes('data-action="wishlistRecipe"'));
check("craftable-first sort",
  craft.includes("(b.st.canCraft?1:0)-(a.st.canCraft?1:0)"));
check("row grid fits 390px (40 icon + fluid + 100 actions)",
  /\.hubCraftRow\{display:grid;grid-template-columns:40px minmax\(0,1fr\) auto/.test(css) &&
  /\.hubCraftActions\{display:grid;grid-template-columns:44px 52px/.test(css));
check("name truncates instead of overflowing",
  /\.hubCraftName strong\{[^}]*text-overflow:ellipsis/.test(css));

check("market compact rows with price then grid size",
  market.includes("hubMarketRow") && market.includes("gridSizeSuffix(item)") &&
  market.includes("gridSizeSuffix(listing.item)") &&
  /\.hubMarketRow\{display:grid;grid-template-columns:40px minmax\(0,1fr\) auto/.test(css));
check("market category tabs scroll in one row",
  /\.hubShopCategorySwitch\{flex-wrap:nowrap;overflow-x:auto/.test(css));

console.log(`\ncraft_ui_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
