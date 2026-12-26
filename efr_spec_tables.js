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
     "research","museum","wishlist","character","commissions"]);

  // 以下2026-12-24表化: 12-19のbaseline設定後に増えた散在
  // （inline 8→14、等値連鎖 17→19）を表へ寄せた分。意味は各旧箇所の
  // 文脈そのまま（等価性は spec_table_smoke のオラクルで固定）。

  // レベル・レアリティを持つ装備kind（バッグ・レリック除く）。
  // 旧: efr_hub.js の hasLevel 連鎖と efr_miki_autonomous.js の
  // 市場出品レアリティ判定。
  const LEVELED_GEAR_KINDS=Object.freeze(["weapon","firearm","armor"]);
  const LEVELED_GEAR_KIND_SET=new Set(LEVELED_GEAR_KINDS);

  // 個数(amount)を持つkind。旧: efr_market.js の等値連鎖2箇所
  // （出品生成の amount 設定と一覧表示の個数）。
  const STACKABLE_KINDS=Object.freeze(
    ["material","ammo","heal","mpRestore","throwable"]);
  const STACKABLE_KIND_SET=new Set(STACKABLE_KINDS);

  // 羽毛構造を描くペット体型（efr_pet_renderer.js）。
  const FEATHERED_PET_BODIES=Object.freeze(
    ["bird","eagle","owl","crow","kite","cormorant","penguin","bat"]);
  // 移動時に浮遊ボブするペット体型（efr_pet_renderer.js）。
  const AIRBORNE_PET_BODIES=Object.freeze(
    ["bird","eagle","crow","kite","cormorant","bat"]);
  // 移動時にゆっくりボブするペット体型（efr_pet_renderer.js）。
  const SLOW_BOB_PET_BODIES=Object.freeze(["turtle","crocodile","penguin"]);

  // みきの資金作り売却から守るkind（efr_miki_autonomous.js）。
  const SHOP_SELL_PROTECTED_KINDS=Object.freeze(
    ["weapon","staff","heal","mpRestore","blueprint"]);
  // みきが市場へ出品しないkind（efr_miki_autonomous.js。
  // クラフト品の出品禁止は市場側の全員共通ルールで別）。
  const MARKET_LISTING_EXCLUDED_KINDS=Object.freeze(
    ["heal","mpRestore","blueprint","key","pet"]);
  // 高レア時に売却保護を付けるkind（efr_miki_autonomous.js）。
  const RARITY_PROTECTED_KINDS=Object.freeze(
    ["weapon","firearm","armor","relic"]);
  // 実API/実UIボタン経由で実行する同行者アクションkind
  // （efr_miki_autonomous.js）。
  const DIRECT_ACTION_KINDS=Object.freeze(
    ["pet_command","pet_ability","pet_fetch","wild_release",
     "fish","strip_use","strip_unequip","quick_clear"]);
  // イベント地点で実行する同行者アクションkind
  // （efr_miki_autonomous.js）。
  const EVENT_ACTION_KINDS=Object.freeze(
    ["event_buy","event_sell","event_heal","event_escort"]);

  // 出血を止める回復アイテム名（game.js healItemStopsBleeding）。
  const BLEED_STOPPING_HEAL_NAMES=Object.freeze(
    ["応急包帯","包帯","止血剤","救急キット"]);
  // 出血させる刃物武器クラス（game.js。鈍器・素手・魔法は含めない）。
  const BLADE_WEAPON_CLASSES=Object.freeze(
    ["dagger","sword","axe","spear","katana","greatsword","special"]);
  // 偵察兵の軽量サイドアーム名（efr_loot.js enemyFirearmPools）。
  const LIGHT_SIDEARM_NAMES=Object.freeze(
    ["ハンドガン","Glock 26","M1911","Glock 18"]);

  // 以下2026-12-26表化: baseline後に増えた散在（inline 1→4）。
  // 生存準備の門で探索より先に進める準備候補kind
  // （efr_miki_autonomous.js）。
  const SURVIVAL_PREP_KINDS=Object.freeze(
    ["stash_consumable","equip","loadout_carry"]);
  // 目標材料確保後に探索継続を止める対象kind（同上）。
  const EXPLORE_CONTINUE_KINDS=Object.freeze(
    ["collect","explore","mission_accept"]);

  // 博物館カテゴリ判定のkind集合（efr_museum.js、2026-12-24）。
  const MUSEUM_MAGIC_KINDS=Object.freeze(
    ["staff","spell","spellPart","behaviorPart"]);
  const MUSEUM_FOOD_KINDS=Object.freeze(["mpRestore","heal"]);
  const MUSEUM_GEAR_KINDS=Object.freeze(
    ["weapon","firearm","armor","backpack","tool","weaponPart",
     "throwable","ammo","placeable","storageCase","pet"]);
  // 目的の今の一手として探索より先に進める候補kind
  // （efr_miki_autonomous.js）。
  const PURPOSE_READY_KINDS=Object.freeze(
    ["craft","equip","facility","research","blueprint","museum_exhibit",
     "shared_put","shared_take"]);
  const PURPOSE_READY_KINDS_WITH_BUY=Object.freeze(
    ["craft","equip","facility","research","blueprint","museum_exhibit",
     "shared_put","shared_take","commission_exchange",
     "shop_buy","market_buy"]);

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
    HUB_TABS,
    MUSEUM_MAGIC_KINDS,
    MUSEUM_FOOD_KINDS,
    MUSEUM_GEAR_KINDS,
    PURPOSE_READY_KINDS,
    PURPOSE_READY_KINDS_WITH_BUY,
    LEVELED_GEAR_KINDS,
    LEVELED_GEAR_KIND_SET,
    STACKABLE_KINDS,
    STACKABLE_KIND_SET,
    FEATHERED_PET_BODIES,
    AIRBORNE_PET_BODIES,
    SLOW_BOB_PET_BODIES,
    SHOP_SELL_PROTECTED_KINDS,
    MARKET_LISTING_EXCLUDED_KINDS,
    RARITY_PROTECTED_KINDS,
    DIRECT_ACTION_KINDS,
    EVENT_ACTION_KINDS,
    BLEED_STOPPING_HEAL_NAMES,
    BLADE_WEAPON_CLASSES,
    LIGHT_SIDEARM_NAMES,
    SURVIVAL_PREP_KINDS,
    EXPLORE_CONTINUE_KINDS
  };

  if(typeof window!=="undefined"){
    window.EFRSpecTables=api;
  }
  if(typeof module!=="undefined"&&module.exports){
    module.exports=api;
  }
})();
