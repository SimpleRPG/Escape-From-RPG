#!/usr/bin/env node
// Craft UI smoke (2026-12-17 きりあ、2026-12-20 上部グリッド＋
// 下部詳細へ作り替え): 台タブ・未建設非表示・斧/ナイフ手元→
// 工作台・3列グリッド選択と下部詳細を固定する。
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
check("3-col grid cells select recipe, detail below has chips/quantity/queue/craft/wishlist",
  craft.includes("hubCraftGrid") && craft.includes("hubCraftCell") &&
  craft.includes('data-action="selectCraftRecipe"') &&
  hub.includes('type==="selectCraftRecipe"') &&
  craft.indexOf('<div class="hubCraftGrid">') < craft.indexOf("${detail}") &&
  craft.includes("itemIconMarkup") &&
  craft.includes("hubCraftChip") && craft.includes("data-craft-quantity") &&
  craft.includes('data-action="craftQueueAdd"') &&
  craft.includes('data-action="craft"') &&
  craft.includes('data-action="wishlistRecipe"'));
check("detail chips show owned/required with lack marking",
  craft.includes("${owned}/${c}") && craft.includes('" lack"'));
check("craftable-first sort",
  craft.includes("(b.st.canCraft?1:0)-(a.st.canCraft?1:0)"));
check("grid scrolls alone, detail pinned at bottom",
  /\.hubCraftSection\{display:flex;flex-direction:column;height:100%/.test(css) &&
  /\.hubCraftGrid\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\);[^}]*flex:1 1 auto;min-height:132px;overflow-y:auto/.test(css) &&
  /\.hubCraftDetail\{flex:0 0 auto/.test(css));
check("ready cells green, selected cell gold frame",
  /\.hubCraftCell\.ready\{background:rgba\(74,122,52/.test(css) &&
  /\.hubCraftCell\.selected\{border-color:var\(--efr-gold\)/.test(css));
check("cell name clamps to 3 lines (4 on narrow screens) so longest name fits at 360px",
  /\.hubCraftCell strong\{[^}]*-webkit-line-clamp:3/.test(css) &&
  /@media \(max-width:380px\)\{[\s\S]*?\.hubCraftCell strong\{font-size:11px;-webkit-line-clamp:4\}/.test(css));
check("cell icon and name side by side, status under name",
  /\.hubCraftCell\{display:flex;flex-direction:row;align-items:center/.test(css) &&
  /\.hubCraftCellMain\{[^}]*flex:1 1 auto;min-width:0/.test(css) &&
  craft.includes('class="hubCraftCellMain"'));
check("recipe Lv shown only when facility level is lacking (in status), not on every cell/detail",
  !craft.includes('"Lv."+st.level') &&
  !craft.includes("Lv.${st.level}") &&
  craft.includes('+" Lv."+level+"が必要"'));
check("grid keeps min height and queue compacts on short screens",
  /\.hubCraftGrid\{[^}]*min-height:132px/.test(css) &&
  /@media \(max-height:820px\)\{[\s\S]*?\.hubCraftQueue\{max-height:78px\}/.test(css) &&
  /\.hubCraftSection\{[^}]*overflow-y:auto/.test(css));
check("grid scroll position kept across re-render",
  hub.includes("craftGridScroll=prevGrid.scrollTop") &&
  hub.includes("grid.scrollTop=craftGridScroll"));
check("hub menu grid and craft menu collapse with state kept across renders",
  hub.includes("let hubMenuCollapsed=false") &&
  hub.includes('id="efrHubMenuToggle"') &&
  hub.includes("hubMenuCollapsed=!hubMenuCollapsed") &&
  hub.includes('classList.toggle("collapsed",hubMenuCollapsed)') &&
  /\.efrHubTabs\.collapsed\{display:none(!important)?\}/.test(css) &&
  hub.includes("let craftMenuCollapsed=false") &&
  craft.includes("hubCraftMenu") &&
  craft.includes('data-action="craftToggleMenu"') &&
  hub.includes('type==="craftToggleMenu"') &&
  /\.hubCraftMenu\.collapsed\{display:none\}/.test(css));

check("market compact rows with price then grid size",
  market.includes("hubMarketRow") && market.includes("gridSizeSuffix(item)") &&
  market.includes("gridSizeSuffix(listing.item)") &&
  /\.hubMarketRow\{display:grid;grid-template-columns:40px minmax\(0,1fr\) auto/.test(css));
check("market category tabs scroll in one row",
  /\.hubShopCategorySwitch\{flex-wrap:nowrap;overflow-x:auto/.test(css));

console.log(`\ncraft_ui_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
