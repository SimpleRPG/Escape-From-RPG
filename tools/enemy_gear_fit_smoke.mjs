#!/usr/bin/env node
// Enemy gear fit + backpack swap smoke (2026-12-12, Kiria):
// 1) 敵装備6枚がルート画面で見切れないこと。主因だった
//    max-height:20dvh（分割スクロール追補）が後段規則で解除され、
//    区画は行いっぱいに伸び、見出し行は無く、カードは区画高さに
//    合わせて縮む（上限は従来寸法）。実測はヘッドレスChromeで
//    412x915/412x800/360x740/360x640 全て6枚表示を確認済みで、
//    ここでは規則の存在と順序を固定する。
// 2) バックパック変更時の容量は新バッグ容量のみで計算され
//    （基礎ポケット6は装備時無効）、旧バッグ分は二重計上されないこと。
//    あふれる場合は変更を止めて理由を出す経路があること。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const css = read("efr_raid_inventory.css");
const game = read("game.js");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

/* ---- 1) 敵装備の見切れ ---- */
const capIdx = css.indexOf("max-height:20dvh");
const fitIdx = css.indexOf("ENEMY GEAR FIT");
check("gear fit block exists after the 20dvh cap", fitIdx > capIdx && capIdx >= 0,
  `cap=${capIdx} fit=${fitIdx}`);
const fit = css.slice(fitIdx);
check("gear area max-height cap released", /\.raidLootGearGridArea\{\s*(?:\/\*[\s\S]*?\*\/\s*)?max-height:none;/.test(fit));
check("gear section stretches to the row", /\.raidInspectLootGear\{\s*align-self:stretch;/.test(fit));
check("gear heading row removed", /\.raidInspectLootGear \.raidInspectSectionHead\{\s*display:none;/.test(fit));
check("gear cards shrink to fit with legacy cap",
  /\.efrGearSlotRow\{[^}]*flex:1 1 0;[^}]*max-height:50\.86px;/.test(fit));
check("collapsed gear still shows contents",
  /\.raidInspectLootGear\.efrCollapsed>:not\(\.raidInspectSectionHead\)\{\s*display:flex;/.test(fit));

/* ---- 2) バックパック変更時の容量 ---- */
// 容量の正本: 装備中はバッグ容量 + ボーナス（基礎ポケット6は
// 未装備時だけ）。変更後は新バッグで同じ式を評価するので
// 旧バッグ分は残らない。
check("capacity parts base is pocket 6 only without a backpack",
  /base:hasBackpack \? 0 : 6,/.test(game));
check("capacity for item = base + backpack + bonuses",
  /parts\.base\+\s*parts\.backpack\+/.test(game));

// 敵装備バッグとの入れ替え: 新中身が新グリッド（新容量のみ）に
// 収まるかクローンで事前確認し、収まらなければ何も変えずに断る。
const swapStart = game.indexOf("function swapBagWithLootSource");
const swapEnd = game.indexOf("function collectLootItemFromSource", swapStart);
const swap = game.slice(swapStart, swapEnd);
check("worn-bag swap pre-checks fit on clones",
  swap.includes("carryGridShapeFor(bagItem)") &&
  swap.includes("nextCarry.map(item=>cloneItem(item))"));
check("worn-bag swap aborts with reason when contents do not fit",
  swap.includes('logMessage("バッグの中身が収まりません")') &&
  swap.indexOf("バッグの中身が収まりません") < swap.indexOf("save.equipment.backpack=bagItem"));
check("worn-bag swap keeps own contents on the corpse side",
  swap.includes("source.loot.splice(sourceIndex,1,oldBag,...overflow)"));

// バッグ内アイテムから装備: 初回装備は中身持ち越しで、収まらなければ
// 中止+理由。入替は中身と旧バッグを足元/倉庫へ退避し、拠点で
// 倉庫に入らなければ中止+理由（黙って消えない）。
const equipStart = game.indexOf("function equipItem(item)");
const equipEnd = game.indexOf("function equipLootItemFromSource", equipStart);
const equip = game.slice(equipStart, equipEnd);
check("first backpack equip aborts with reason when loot does not fit",
  equip.includes('logMessage("現在の荷物が新しいバッグに収まりません")'));
check("backpack swap spills contents to dropped pile in raid",
  equip.includes("createDroppedPile([...carryContents,old])"));
check("backpack swap aborts with reason when stash is full",
  (equip.match(/倉庫に空きがなく、バッグを入れ替えられませんでした/g) || []).length >= 2);

console.log(`\nenemy_gear_fit_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
