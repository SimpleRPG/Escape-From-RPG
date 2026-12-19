// efr_spec_tables.js — 散らばっていた仕様の表置き場（2026-12-12）。
// 読み込み順: index.html で利用側（game.js / efr_*.js）より前に読むこと。
// トップレベルでは定義のみ（window への登録を除く）。
//
// なぜ必要か:
//   spec_coverage（仕様列挙から検証項目を自動生成）は、仕様が表に
//   なっている範囲しか列挙できない。コード内に散らばった分岐や
//   リテラルの繰り返しは列挙できず、欠け検出の対象外になる。
//   きりあ提案:「なら仕様を表にするのもつけたら？」
//   欠けを埋めるのはスクリプト側（tools/spec_table_scan.mjs が
//   散在を検出し、安全な範囲だけ表へ抽出する）。ここは抽出先の表。
//
// 表化の安全基準（spec_table_scan.mjs --extract が守る）:
//   - 純粋な所属判定だけ（配列 includes / === の || 連鎖）。
//     副作用のある分岐（kind/type ディスパッチ等）は変換しない。
//   - 集合が表と完全一致する箇所だけ。部分一致・追加要素ありは残す。
//   - 判定対象は単純なメンバアクセスだけ（関数呼び出しは評価回数が
//     変わるため変換しない）。
//   抽出前後の等価性は tools/spec_table_smoke.mjs が値プローブで検証する。
(function(){
  "use strict";

  // 農産物の品質段階。旧: ["normal","silver","gold"].includes(...) が
  // efr_garden.js に5箇所、efr_base_integration.js に1箇所散在していた。
  const PRODUCE_QUALITIES=Object.freeze(["normal","silver","gold"]);

  // 鍵の種類。旧: 同じ配列リテラルが efr_hub.js / game.js に3箇所。
  const KEY_TYPES=Object.freeze(
    ["military","research","factory","storage","security","special"]);

  // 詳細表示（レアリティ詳細・詳細ボタン）の対象になる装備系 kind。
  // 旧: item.kind==="armor"||item.kind==="backpack"||
  //     item.kind==="weaponPart" の連鎖が5箇所（efr_loadout.js x3、
  //     efr_hub.js、game.js）。+material 等の別集合は意味が違うため
  //     変換せず候補として残してある（spec_table_scan の報告参照）。
  const DETAIL_GEAR_KINDS=Object.freeze(["armor","backpack","weaponPart"]);
  const DETAIL_GEAR_KIND_SET=new Set(DETAIL_GEAR_KINDS);

  // 装備スロット。旧: ["weapon1","weapon2"] の所属判定と
  // ["head","chest","legs"] の繰り返しが各所に散在していた。
  const WEAPON_SLOTS=Object.freeze(["weapon1","weapon2"]);
  const ARMOR_SLOTS=Object.freeze(["head","chest","legs"]);

  // アイテムとして持ち運ぶ kind の正本（2026-12-13 表化）。
  // 魔法の内部種（attack/debuff/support/behavior）・ペット種・
  // 描画形（arc/line/grid/list）等はアイテムではないので含めない。
  // 新しい kind を作ったらここへ足すこと。足し忘れは
  // ui_spec_coverage の discoveredKind 軸が未分類としてFAILにする。
  // 各 kind には足跡・重量・アイコン・スタック・意味チェックの
  // 面が要求される（同 smoke の itemKind 軸）。
  const ITEM_KINDS=Object.freeze([
    "weapon","firearm","armor","backpack","material","heal","mpRestore",
    "ammo","throwable","placeable","spellPart","behaviorPart",
    "weaponPart","key","blueprint","loot","pet","tool",
    "storageCase","repair","relic"
  ]);
  const ITEM_KIND_SET=new Set(ITEM_KINDS);

  // 雨天扱いの天気。旧: ["rain","storm"].includes(...) が game.js に2箇所。
  const RAINY_WEATHERS=Object.freeze(["rain","storm"]);

  // 犬科系ペットの体型グループ。旧: 同じ10種配列が
  // efr_pet_renderer.js に2箇所。
  const CANINE_PET_BODIES=Object.freeze(
    ["wolf","hound","dog","golden","fox","weasel","badger",
     "raccoon","raccoonDog","otter"]);

  // 装備系kind（武器・銃・防具・バッグ）。旧: 等値連鎖が
  // efr_loot.js / game.js に2箇所。
  const EQUIPMENT_KINDS=Object.freeze(
    ["weapon","firearm","armor","backpack","relic"]);
  const EQUIPMENT_KIND_SET=new Set(EQUIPMENT_KINDS);

  // 消耗品系kind。旧: 等値連鎖が efr_market.js / game.js に2箇所。
  const CONSUMABLE_KINDS=Object.freeze(["heal","mpRestore","throwable"]);
  const CONSUMABLE_KIND_SET=new Set(CONSUMABLE_KINDS);

  // 敵の予備動作フェーズ。旧: 等値連鎖が game.js に2箇所。
  const WINDUP_PHASES=Object.freeze(["windup","windup2","windup3"]);
  const WINDUP_PHASE_SET=new Set(WINDUP_PHASES);

  // ペット描画の体型グループ（efr_pet_renderer.js の所属判定）。
  const FELINE_PET_BODIES=Object.freeze(["cat","lynx"]);
  const DOG_PET_BODIES=Object.freeze(["wolf","hound","dog","golden"]);
  const BIG_CAT_PET_BODIES=Object.freeze(["tiger","leopard","cat"]);
  const SMALL_MAMMAL_PET_BODIES=Object.freeze(["rabbit","capybara"]);
  const HOOFED_PET_BODIES=Object.freeze(
    ["horse","ox","camel","alpaca","deer","goat"]);
  const FLYING_PET_BODIES=Object.freeze(["eagle","kite","cormorant"]);

  // 杖を含む装備系kind（efr_base_integration.js）。
  const EQUIPMENT_KINDS_WITH_STAFF=Object.freeze(
    ["weapon","firearm","armor","backpack","staff"]);

  // ペットが運べるkind（efr_pet.js）。
  const PET_CARRY_KINDS=Object.freeze(["material","heal","ammo"]);

  // 属性補正のある三属性（efr_magic.js）。
  const ELEMENTAL_TRIO=Object.freeze(["fire","ice","lightning"]);

  // 拠点ハブのタブ一覧（efr_hub.js）。
  const HUB_TABS=Object.freeze(
    ["garden","base","storage","craft","shop","market","upgrade",
     "research","wishlist","character","commissions"]);

  const api={
    PRODUCE_QUALITIES,
    KEY_TYPES,
    DETAIL_GEAR_KINDS,
    DETAIL_GEAR_KIND_SET,
    WEAPON_SLOTS,
    ARMOR_SLOTS,
    ITEM_KINDS,
    ITEM_KIND_SET,
    RAINY_WEATHERS,
    CANINE_PET_BODIES,
    EQUIPMENT_KINDS,
    EQUIPMENT_KIND_SET,
    CONSUMABLE_KINDS,
    CONSUMABLE_KIND_SET,
    WINDUP_PHASES,
    WINDUP_PHASE_SET,
    FELINE_PET_BODIES,
    DOG_PET_BODIES,
    BIG_CAT_PET_BODIES,
    SMALL_MAMMAL_PET_BODIES,
    HOOFED_PET_BODIES,
    FLYING_PET_BODIES,
    EQUIPMENT_KINDS_WITH_STAFF,
    PET_CARRY_KINDS,
    ELEMENTAL_TRIO,
    HUB_TABS
  };

  if(typeof window!=="undefined"){
    window.EFRSpecTables=api;
  }
  if(typeof module!=="undefined"&&module.exports){
    module.exports=api;
  }
})();
