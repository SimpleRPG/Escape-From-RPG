#!/usr/bin/env node
// Icon fill smoke (2026-12-17 きりあ): 一覧・詳細アイコンの中の絵を
// 枠いっぱいに広げる。img寸法は占有マス×19pxで、1マス品は40px枠に
// 19pxしか出ていなかった。グリッド内は既に全面表示で対象外。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(ROOT, "style.css"), "utf8");
const raidCss = readFileSync(join(ROOT, "efr_raid_inventory.css"), "utf8");
const index = readFileSync(join(ROOT, "index.html"), "utf8");
let pass = 0, fail = 0;
const check = (name, ok) => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};

// 枠いっぱい表示の対象セレクタが揃っていること
const fillBlock = css.slice(css.indexOf("一覧・詳細アイコンの絵を枠いっぱいに"));
for (const sel of [
  ".hubCraftCell>.efrItemIcon img",
  ".hubCraftDetailHead>.efrItemIcon img",
  ".hubMarketRow>.efrItemIcon img",
  ".hubRecipe:has(>.efrItemIcon)>.efrItemIcon img",
  ".efrStatusEquipIcon .efrItemIcon img",
  ".loadoutEquipmentIcon>.efrItemIcon img",
  ".efrItemDetailIcon .efrItemIcon img",
  ".efrItemStripMain .efrItemIcon img",
]) {
  check(`fill selector ${sel}`, fillBlock.includes(sel));
}
check("fill keeps aspect ratio (contain, full frame)",
  /width:100%;\s*height:100%;\s*max-width:100%;\s*max-height:100%;\s*object-fit:contain;/.test(fillBlock));
check("detail/strip icon frame has a minimum size",
  /\.efrItemDetailIcon \.efrItemIcon,\s*\.efrItemStripMain \.efrItemIcon\{\s*min-width:44px;\s*min-height:44px;\s*\}/.test(fillBlock));

// 基本のimg寸法（占有マス×19px）とピクセル描画は変えていないこと。
// グリッド内は全面表示のままであること。
check("base pixel img sizing unchanged",
  css.includes("width:var(--efr-icon-pixel-w);") &&
  css.includes("image-rendering:pixelated;"));
check("grid icons still fill their footprint",
  /\.efrSlotGrid \.efrItemIcon img,\s*\.efrSlotGrid \.efrItemIcon svg\{\s*width:100%;\s*height:100%;/.test(css) &&
  /\.efrLootGrid \.efrItemIcon img,\s*\.efrLootGrid \.efrItemIcon svg\{\s*width:100%;\s*height:100%;/.test(css));

// レイド詳細も枠いっぱい
check("raid detail icon fills its frame",
  /\.raidDetailMain \.efrItemIcon img\{\s*width:100%;\s*height:100%;/.test(raidCss) &&
  raidCss.includes("object-fit:contain;"));

// キャッシュ版数が上がっていること（実機が新しいCSSを取りに行く）
const versionAtLeast=(file,date,n)=>{
  const m=index.match(new RegExp(file.replace(".","\\.")+"\\?v=(\\d{8})-(\\d+)"));
  return Boolean(m)&&(m[1]>date||(m[1]===date&&Number(m[2])>=n));
};
check("cache versions bumped",
  versionAtLeast("style.css","20261217",4) &&
  versionAtLeast("efr_raid_inventory.css","20261217",1));

console.log(`\nicon_fill_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
