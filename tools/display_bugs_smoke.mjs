#!/usr/bin/env node
// Display bugs smoke (2026-12-13, Kiria 実機報告3件):
// 1) 「潰れてる」: 敵装備カードが8pxに潰れていた。実DOMは
//    #lootGearContents > .efrLootGroup > .efrGearSlotList の3段で、
//    間のグループが伸びないとリスト・カードも伸びない。グループの
//    flex 伸長規則を固定する（412x915実測: カード8px→50.86px上限）。
//    バッググリッドのセルは同実測で26x26正方形。aspect-ratio 規則と
//    行列テンプレートの存在も固定し、セルが潰れる形に戻らないようにする。
// 2) 「残弾FMJって何？」: 矢には弾種が無い。HUDの混ざり具合・次弾種と
//    装填ログは矢の時にkindを出さないこと。銃弾側の表示は残ること。
// 3) 「ルートの弾の数でてない」: ルートタイルの個数バッジが全面
//    アイコンアートより前面（z-index）に出ること。cellCore が
//    amount バッジを出すこと（判明済みのみ）も固定する。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const css = read("efr_raid_inventory.css");
const expansion = read("efr_expansion.js");
const itemUi = read("efr_item_ui.js");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

/* ---- 1) 敵装備の潰れ / バッグセルの正方形 ---- */
check("gear group stretches so cards are not squashed",
  /#lootGearContents \.efrLootGroup\{\s*flex:1 1 auto;\s*min-height:0;\s*\}/.test(css));
check("gear list stretches inside the group",
  /\.efrGearSlotList\{\s*flex:1 1 auto;\s*min-height:0;\s*\}/.test(css));
check("bag grid keeps square cells via aspect-ratio",
  /\.efrBagGrid\{[^}]*aspect-ratio:\s*var\(--efr-grid-cols\) \/ var\(--efr-grid-rows\);/.test(css) ||
  /aspect-ratio:\s*var\(--efr-grid-cols\) \/ var\(--efr-grid-rows\)/.test(css));

/* ---- 2) 矢のFMJ表示 ---- */
check("HUD hides ammo kind for arrows",
  /const showKind=family!=="矢";/.test(expansion) &&
  /const mixLabel=showKind&&mixGroups\.length/.test(expansion) &&
  /const nextKind=showKind&&mixGroups\.length/.test(expansion));
check("reload log hides ammo kind for arrows",
  /ammoFamily\(am\)==="矢"\s*\?\s*"Lv\."\+level\+"×"\+count/.test(expansion));
check("gun ammo kind display remains",
  expansion.includes('g.kind+"×"+g.count') &&
  expansion.includes('" 次:"+mixGroups[0].kind'));

/* ---- 3) ルートの個数バッジ ---- */
check("loot amount badge sits above full-cell icon art",
  /\.raidContainerGridArea \.efrLootCell \.efrSlotAmount\{\s*z-index:6;/.test(css));
check("cellCore emits amount badge when revealed",
  /item\?\.amount\s*\?\s*`<b class="efrSlotAmount efrSlotNum">\$\{item\.amount\}<\/b>`/.test(itemUi) &&
  /if\(options\.revealed===false\)\{\s*return icon;\s*\}/.test(itemUi));

console.log(`\ndisplay_bugs_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
