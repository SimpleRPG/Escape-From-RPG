// ダブルタップ即移動（2026-12-18 きりあ）。
// 素早い2回目（320ms以内）だけ即移動し、ゆっくりした再タップは
// 従来どおり選択解除／選択のままになることを固定する。
import {readFileSync} from "node:fs";
import vm from "node:vm";

const itemUi=readFileSync(new URL("../efr_item_ui.js",import.meta.url),"utf8");
const loadout=readFileSync(new URL("../efr_loadout.js",import.meta.url),"utf8");
const game=readFileSync(new URL("../game.js",import.meta.url),"utf8");

let pass=0,fail=0;
const check=(name,ok)=>{ok?pass++:fail++;console.log((ok?"PASS ":"FAIL ")+name);};

// 共通判定の実挙動（時刻を差し替えて検証）
let now=1000000;
const sandbox={
  window:{},
  document:{addEventListener(){}},
  console,
  Date:{now:()=>now}
};
sandbox.window=sandbox;
vm.createContext(sandbox);
vm.runInContext(itemUi,sandbox);
const dt=sandbox.EFRItemUI?.doubleTap;
check("doubleTap exported",typeof dt==="function");
check("window is 320ms",sandbox.EFRItemUI?.DOUBLE_TAP_MS===320);

const itemA={name:"a"},itemB={name:"b"};
check("first tap is not double",dt("stash",itemA)===false);
now+=200;
check("quick second tap is double",dt("stash",itemA)===true);
now+=100;
check("third tap starts fresh (no misfire)",dt("stash",itemA)===false);
now+=1000;
check("slow retap is not double (deselect path)",dt("stash",itemA)===false);
now+=100;
check("different item is not double",dt("stash",itemB)===false);
now+=100;
check("different surface is not double",dt("carry",itemB)===false);

// 配線: 出撃準備 倉庫↔持込・ケース
check("loadout stash/carry double tap moves opposite",
  loadout.includes('window.EFRItemUI?.doubleTap?.(surface,tappedItem)') &&
  /wasSelected && itemDoubleTap/.test(loadout) &&
  loadout.includes('surface==="stash"') &&
  loadout.includes('"loadoutCarry"') &&
  loadout.includes('"loadoutStash"'));
check("loadout case double tap moves to carry then stash",
  loadout.includes('window.EFRItemUI?.doubleTap?.("case",caseItem)') &&
  /wasSelected && caseDoubleTap/.test(loadout));

// 配線: レイド ルート→バッグ／バッグ→ルート／装備外し
check("loot double tap collects",
  game.includes('window.EFRItemUI?.doubleTap?.("loot",item)') &&
  /wasSelected && lootDoubleTap/.test(game) &&
  game.includes("collectLootItemFromSource(item)"));
check("bag double tap returns to open loot",
  game.includes('window.EFRItemUI?.doubleTap?.("bag",bagItem)') &&
  /wasSelected &&\s*bagDoubleTap/.test(game) &&
  game.includes("returnBagItemToLootSource(bagItem)"));
check("equip double tap unequips, backpack excluded",
  game.includes('window.EFRItemUI?.doubleTap?.("equip:"+slot,equipped)') &&
  game.includes('slot!=="backpack"') &&
  game.includes("unequipEquipmentToBag(slot,null)"));

console.log(`${pass}/${pass+fail}`);
process.exit(fail?1:0);
