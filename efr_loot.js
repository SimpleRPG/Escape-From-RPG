// efr_loot.js — コンテナ・loot・貴重品・レア度（game.js より分割）。
// 読み込み順: index.html で game.js より前に読むこと。
// 理由: game.js の window.EFRGame は読み込み時にこれらの関数への参照を掴むため。
// このファイルはトップレベルで何も実行しない（関数・データ定義のみ）。
// 関数本体から参照する game.js 側の共有変数・関数は呼び出し時に解決される。

// --- loot: rarity / catalogLootItem / EXPANDED_LOOT_POOLS / VALUABLE_ITEMS / container profiles / enemy gear / generateContainerLoot（game.js より移動） ---
function applyGeneratedLootRarity(item,outdoor=false){
  if(!item)return item;

  const equipment=
    isWeaponItem(item) ||
    isArmorItem(item) ||
    isBackpackItem(item);

  if(!equipment){
    return item;
  }

  // 野外コンテナは室内よりレアが出にくい（野外レア度分布）。
  item.rarity=outdoor
    ? (window.EFRBaseParts?.randomOutdoorRarity?.() || window.EFRBaseParts?.randomRarity?.() || 1)
    : (window.EFRBaseParts?.randomRarity?.() || 1);

  if(isWeaponItem(item)){
    applyWeaponProgression(item);
  }

  if(isArmorItem(item)){
    applyArmorProgression(item);
  }

  if(isBackpackItem(item)){
    applyBackpackProgression(item);
  }

  // 装備オプション：武器と防具にだけ、レア度に応じた個数を付与する。
  if(isWeaponItem(item) || isArmorItem(item)){
    window.EFREquipmentOptions?.ensureOptions?.(item);
  }

  return item;
}

function catalogLootItem(name){
  return applyGeneratedLootRarity(
    catalogItem(name)
  );
}

// 装備大量追加分：既存カテゴリの出現枠の中で、新規装備へ帯域重み付きで
// 振り替えるためのプールと振り替え処理。カテゴリ全体の出現率は変えない。
const EXPANDED_LOOT_POOLS={
  melee:[{name:"木刀",band:1},{name:"竹刀",band:1},{name:"警棒",band:1},{name:"包丁",band:1},{name:"肉切り包丁",band:1},{name:"鉈",band:1},{name:"剪定鋏",band:1},{name:"バール",band:2},{name:"金槌",band:2},{name:"鎌",band:2},{name:"草刈り鎌",band:2},{name:"サバイバルナイフ",band:2},{name:"ボウイナイフ",band:2},{name:"タントー",band:2},{name:"ダガー",band:2},{name:"ククリ",band:2},{name:"脇差",band:2},{name:"竹槍",band:2},{name:"打刀",band:3},{name:"日本刀",band:3},{name:"軍刀",band:3},{name:"居合刀",band:3},{name:"太刀",band:3},{name:"レイピア",band:3},{name:"エストック",band:3},{name:"三叉槍",band:3},{name:"ハルバード",band:3},{name:"グレイブ",band:3},{name:"ウォークラブ",band:3},{name:"パルチザン",band:4},{name:"野太刀",band:4},{name:"斬馬刀",band:4},{name:"クレイモア",band:4},{name:"ツヴァイヘンダー",band:4},{name:"スパイククラブ",band:4},{name:"フレイル",band:4},{name:"戦鎚",band:4},{name:"両手戦鎚",band:5},{name:"大金槌",band:5},{name:"チェーンソー",band:5}],
  head:[{name:"作業用ヘルメット",band:1},{name:"防塵マスク",band:1},{name:"登山ヘルメット",band:1},{name:"狩猟帽",band:1},{name:"バイザーキャップ",band:1},{name:"医療用キャップ",band:1},{name:"防寒フード",band:2},{name:"革の頭巾",band:2},{name:"タクティカルゴーグル",band:2},{name:"防音ヘッドセット",band:2},{name:"溶接マスク",band:2},{name:"消防ヘルメット",band:2},{name:"警備ヘルメット",band:3},{name:"鎖頭巾",band:3},{name:"防弾ヘルメット",band:3},{name:"鉄兜",band:3},{name:"夜視ゴーグル",band:4},{name:"フルフェイスヘルメット",band:4},{name:"重装ヘルメット",band:4},{name:"アサルトヘルメット",band:5}],
  chest:[{name:"作業着",band:1},{name:"医療用白衣",band:1},{name:"革ジャケット",band:1},{name:"防寒コート",band:2},{name:"狩猟ベスト",band:2},{name:"ライダースジャケット",band:2},{name:"消防服",band:2},{name:"チェーンメイル",band:3},{name:"防刃ベスト",band:3},{name:"防弾チョッキ",band:3},{name:"プレートキャリア",band:3},{name:"迷彩アーマー",band:4},{name:"ケブラーベスト",band:4},{name:"カーボンアーマー",band:4},{name:"爆発物処理スーツ",band:4},{name:"工兵アーマー",band:4},{name:"重装アーマー",band:5},{name:"セラミックアーマー",band:5},{name:"突撃アーマー",band:5},{name:"チタンアーマー",band:5}],
  legs:[{name:"作業ズボン",band:1},{name:"登山パンツ",band:1},{name:"革のレギンス",band:1},{name:"防寒ズボン",band:2},{name:"狩猟ズボン",band:2},{name:"膝当てセット",band:2},{name:"ライダースパンツ",band:2},{name:"消防ズボン",band:2},{name:"タクティカルパンツ",band:3},{name:"チェーンレギンス",band:3},{name:"防刃レギンス",band:3},{name:"ケブラーレギンス",band:3},{name:"迷彩レギンス",band:3},{name:"プレートレギンス",band:4},{name:"防弾レギンス",band:4},{name:"カーボンレギンス",band:4},{name:"工兵レギンス",band:4},{name:"重装レギンス",band:5},{name:"セラミックレギンス",band:5},{name:"チタンレギンス",band:5}],
  backpack:[{name:"ウエストポーチ",band:1},{name:"折りたたみバッグ",band:1},{name:"ショルダーバッグ",band:1},{name:"トートバッグ",band:1},{name:"デイパック",band:1},{name:"レザーバッグ",band:2},{name:"スカウトパック",band:2},{name:"ボストンバッグ",band:2},{name:"キャンバスリュック",band:2},{name:"医療リュック",band:2},{name:"ハイキングリュック",band:3},{name:"工事用バッグ",band:3},{name:"パトロールパック",band:3},{name:"防水ドライバッグ",band:3},{name:"登山リュック",band:3},{name:"軍用リュック",band:4},{name:"フレームリュック",band:4},{name:"サバイバルパック",band:4},{name:"遠征リュック",band:4},{name:"エクスペディションパック",band:4},{name:"タイタンパック",band:5}]
};

function expandedLootSubstitute(item){
  if(!item || typeof item!=="object")return item;

  let pool=null;

  if(item.kind==="weapon" && !item.magicStaff){
    pool=EXPANDED_LOOT_POOLS.melee;
  }else if(item.kind==="armor"){
    pool=EXPANDED_LOOT_POOLS[item.slotType];
  }else if(item.kind==="backpack"){
    pool=EXPANDED_LOOT_POOLS.backpack;
  }

  if(!pool || !pool.length)return item;
  if(Math.random()>=0.55)return item;

  let total=0;
  for(const entry of pool)total+=6-entry.band;

  let roll=Math.random()*total;
  let picked=pool[pool.length-1];

  for(const entry of pool){
    roll-=6-entry.band;
    if(roll<0){
      picked=entry;
      break;
    }
  }

  return catalogItem(picked.name) || item;
}

// 貴重品の階層化：単一の「貴重品」(2スロット・価値密度が低く判断が
// 動かない)を1スロット4品目に分割し、重さと価格帯に差をつける。
// 売却価格の正本は efr_base_integration.js の VALUABLE_BASE_VALUES。
// normalWeight=通常コンテナの貴重品枠、upperWeight=施錠区域の上位帯。
// 貴重品にもレア度を付ける（売値＝希少性の目安）。
// 懐中時計1 / 宝石2 / 金塊2 / 紋章板3 / 大型記録板3 / 金箔パネル4 / 極秘文書5。
const VALUABLE_ITEMS=[
  {name:"懐中時計",weight:.2,normalWeight:55,upperWeight:25,rarity:1},
  {name:"宝石",weight:.1,normalWeight:20,upperWeight:32,rarity:2},
  {name:"金塊",weight:1.2,normalWeight:17,upperWeight:30,rarity:2},
  {name:"極秘文書",weight:.1,normalWeight:8,upperWeight:13,rarity:5},
  {name:"紋章板",weight:2.5,normalWeight:4,upperWeight:10,rarity:3},
  {name:"金箔パネル",weight:3,normalWeight:3,upperWeight:8,rarity:4},
  {name:"大型記録板",weight:4,normalWeight:4,upperWeight:10,rarity:3}
];

function randomValuableItem(upperBand=false){
  const key=upperBand?"upperWeight":"normalWeight";

  let total=0;
  for(const entry of VALUABLE_ITEMS)total+=entry[key];

  let roll=Math.random()*total;
  let picked=VALUABLE_ITEMS[VALUABLE_ITEMS.length-1];

  for(const entry of VALUABLE_ITEMS){
    roll-=entry[key];
    if(roll<0){
      picked=entry;
      break;
    }
  }

  return {
    name:picked.name,
    kind:"loot",
    rarity:picked.rarity,
    value:0,
    slots:1,
    gridW:1,
    gridH:1,
    weight:picked.weight
  };
}

// ===== コンテナLootのテーマ設計（2026-12-06） =====
// 偏りは3層で付ける:
//  1) 建物 → コンテナ種別（BUILDING_CONTAINER_TYPES、重み付き）
//  2) コンテナ種別 → カテゴリ抽選・貴重品率・素材プールの偏り
//     （CONTAINER_LOOT_PROFILES）
//  3) 素材プール内のアイテム重み（[名前, 重み]）
// 旧仕様「全コンテナ一律30%で鉄くず×1」はこの設計へ置き換えた。
// 鉄くずは工具箱・部品棚に寄せ、全コンテナ平均は旧一律方式を
// 上限としてそれ以下に抑える（実測は Monte Carlo で検証）。

const BUILDING_CONTAINER_TYPES={
  "工場":[["部品棚",30],["工具箱",22],["棚",13],["箱",9],["ロッカー",8],["ゴミ箱",8],["車",10]],
  "整備室":[["工具箱",30],["部品棚",24],["棚",13],["キャビネット",10],["ロッカー",8],["ゴミ箱",6],["車",9]],
  "格納庫":[["部品棚",22],["武器庫",20],["工具箱",15],["棚",12],["箱",10],["ロッカー",8],["ゴミ箱",5],["車",8]],
  "倉庫":[["棚",24],["箱",20],["部品棚",12],["食料棚",10],["ロッカー",9],["工具箱",8],["ゴミ箱",8],["車",9]],
  "研究棟":[["書棚",24],["キャビネット",18],["薬品棚",13],["棚",14],["机",12],["箱",8],["金庫",4],["ゴミ箱",7]],
  "診療所":[["薬品棚",34],["キャビネット",16],["棚",14],["机",10],["ロッカー",10],["箱",8],["ゴミ箱",8]],
  "民家":[["棚",17],["冷蔵庫",16],["食料棚",14],["机",12],["箱",12],["ロッカー",10],["キャビネット",8],["ゴミ箱",11]],
  "住宅":[["棚",17],["冷蔵庫",16],["食料棚",14],["机",12],["箱",12],["ロッカー",10],["キャビネット",8],["ゴミ箱",11]],
  "事務所":[["机",24],["書棚",20],["キャビネット",18],["棚",12],["箱",8],["金庫",6],["ロッカー",6],["ゴミ箱",6]],
  "店舗":[["食料棚",22],["棚",20],["冷蔵庫",14],["箱",12],["金庫",8],["ロッカー",7],["キャビネット",8],["ゴミ箱",9]],
  "施設":[["棚",15],["ロッカー",14],["工具箱",12],["部品棚",12],["キャビネット",12],["箱",10],["武器庫",8],["ゴミ箱",8],["車",9]],
  "管理棟":[["キャビネット",20],["机",18],["書棚",16],["棚",12],["ロッカー",10],["金庫",8],["箱",8],["ゴミ箱",8]]
};

const DEFAULT_CONTAINER_TYPES=[["棚",22],["箱",16],["机",12],["ロッカー",12],["キャビネット",12],["工具箱",10],["ゴミ箱",8],["車",8]];

// [値, 重み] の配列から重み付きで1つ選ぶ（rng は 0..1 を返す関数）。
function pickWeightedEntry(entries,rng){
  if(!Array.isArray(entries)||!entries.length)return null;

  let total=0;
  for(const entry of entries)total+=Math.max(0,Number(entry?.[1])||0);
  if(total<=0)return entries[0]?.[0] ?? null;

  let roll=rng()*total;
  for(const entry of entries){
    roll-=Math.max(0,Number(entry?.[1])||0);
    if(roll<0)return entry[0];
  }
  return entries[entries.length-1][0];
}

function containerTypeForBuilding(buildingName,rng){
  const table=BUILDING_CONTAINER_TYPES[buildingName]||DEFAULT_CONTAINER_TYPES;
  return pickWeightedEntry(table,rng)||"棚";
}

// 主抽選テーブル（primaryLootRoll 0..1）のカテゴリ区間。
// favorSegments はこの区間名を指す。
const CONTAINER_PRIMARY_SEGMENTS={
  staff:[0,.12],
  mp:[.12,.18],
  weapon:[.18,.42],
  armor:[.42,.89],
  backpack:[.89,.98],
  heal:[.98,.99],
  parts:[.99,1]
};

// コンテナ種別ごとのLootプロファイル。
//  food/water: 食料・飲料水カテゴリの確率（実コンテナのみ）
//  favorChance/favorSegments: 主抽選を得意カテゴリへ寄せる確率と内訳
//  valuable/valuableUpper: 貴重品抽選の確率と、そのうち上位帯の割合
//  materialChance/materialPool/materialAmount2: 素材抽選の確率・プール・
//    2個になる確率
const CONTAINER_LOOT_PROFILES={
  "棚":{food:.10,water:.06,favorChance:0,favorSegments:[],valuable:.28,valuableUpper:0,materialChance:.45,materialAmount2:0,materialPool:[["鉄くず",30],["木材",13],["布",11],["プラスチック",10],["ガラス",9],["ケーブル",7],["接着剤",6],["革",5],["アルミ片",4],["樹脂",5]]},
  "机":{food:.04,water:.03,favorChance:.10,favorSegments:[["parts",100]],valuable:.34,valuableUpper:0,materialChance:.40,materialAmount2:0,materialPool:[["鉄くず",22],["プラスチック",14],["ケーブル",12],["電子部品",12],["ガラス",10],["バッテリー",8],["銅線",8],["接着剤",7],["布",4],["木材",3]]},
  "箱":{food:.06,water:.04,favorChance:0,favorSegments:[],valuable:.26,valuableUpper:0,materialChance:.50,materialAmount2:0,materialPool:[["鉄くず",26],["木材",14],["布",13],["プラスチック",11],["ガラス",9],["革",8],["繊維",7],["樹脂",6],["アルミ片",3],["ゴム片",3]]},
  "ロッカー":{food:.05,water:.03,favorChance:.45,favorSegments:[["armor",100]],valuable:.24,valuableUpper:0,materialChance:.35,materialAmount2:0,materialPool:[["鉄くず",20],["布",19],["革",14],["繊維",13],["プラスチック",10],["ゴム片",8],["アルミ片",6],["ケーブル",5],["接着剤",5]]},
  "工具箱":{food:.02,water:.01,favorChance:.15,favorSegments:[["parts",100]],valuable:.22,valuableUpper:0,materialChance:.95,materialAmount2:.25,materialPool:[["鉄くず",55],["ボルト",12],["ネジ",12],["釘",7],["ワイヤー",3],["スプリング",3],["金属板",3],["火薬",3],["金属パイプ",2],["歯車",1],["アルミ片",2]]},
  "キャビネット":{food:.02,water:.02,favorChance:.10,favorSegments:[["parts",100]],valuable:.32,valuableUpper:0,materialChance:.45,materialAmount2:0,materialPool:[["鉄くず",25],["電子部品",13],["ケーブル",12],["プラスチック",11],["バッテリー",8],["ガラス",8],["銅線",8],["絶縁材",6],["コネクタ",5],["ヒューズ",4]]},
  "車":{food:.05,water:.05,favorChance:.08,favorSegments:[["heal",100]],valuable:.22,valuableUpper:0,materialChance:.70,materialAmount2:.15,materialPool:[["鉄くず",30],["ゴム片",13],["バッテリー",10],["金属板",10],["ケーブル",9],["ワイヤー",7],["ボルト",6],["ネジ",6],["アルミ片",5],["モーター",2],["ヒューズ",2],["火薬",2]]},
  "部品棚":{food:.01,water:.01,favorChance:.18,favorSegments:[["parts",100]],valuable:.22,valuableUpper:0,materialChance:.95,materialAmount2:.25,materialPool:[["鉄くず",52],["ボルト",10],["ネジ",10],["金属板",6],["金属パイプ",5],["歯車",5],["スプリング",4],["軸受",3],["火薬",3],["モーター",2],["アルミ片",2],["電子部品",1]]},
  "薬品棚":{food:0,water:.03,favorChance:.50,favorSegments:[["heal",100]],valuable:.16,valuableUpper:0,materialChance:.55,materialAmount2:0,materialPool:[["医療素材",24],["医療テープ",16],["滅菌ガーゼ",16],["布",12],["医療キット素材",10],["医療繊維素材",8],["化学薬品",7],["ガラス",4],["プラスチック",3]]},
  "冷蔵庫":{food:.50,water:.22,favorChance:0,favorSegments:[],valuable:.14,valuableUpper:0,materialChance:.15,materialAmount2:0,materialPool:[["調味塩",22],["胡椒",18],["酵母",16],["だし素材",16],["醤油",14],["味噌",14]]},
  "食料棚":{food:.38,water:.10,favorChance:0,favorSegments:[],valuable:.18,valuableUpper:0,materialChance:.30,materialAmount2:0,materialPool:[["調味塩",16],["胡椒",12],["酵母",12],["だし素材",12],["醤油",10],["味噌",10],["香辛料",10],["木材",6],["布",6],["プラスチック",6]]},
  "武器庫":{food:.01,water:.01,favorChance:.58,favorSegments:[["weapon",78],["staff",22]],valuable:.30,valuableUpper:0,materialChance:.45,materialAmount2:0,materialPool:[["鉄くず",25],["火薬",25],["金属板",12],["金属パイプ",10],["歯車",8],["スプリング",8],["ボルト",7],["ネジ",7],["研磨材",4],["工具鋼",4]]},
  "書棚":{food:.02,water:.01,favorChance:0,favorSegments:[],valuable:.42,valuableUpper:.15,materialChance:.20,materialAmount2:0,materialPool:[["鉄くず",12],["プラスチック",17],["ガラス",14],["布",13],["木材",16],["革",12],["繊維",10],["接着剤",6]]},
  "金庫":{food:0,water:0,favorChance:0,favorSegments:[],valuable:.68,valuableUpper:.40,materialChance:.12,materialAmount2:0,materialPool:[["高品質金属",30],["金属板",24],["鉄くず",14],["ガラス",10],["プラスチック",8],["電子部品",14]]},
  "ゴミ箱":{food:.05,water:.02,favorChance:0,favorSegments:[],valuable:.05,valuableUpper:0,materialChance:.70,materialAmount2:0,materialPool:[["鉄くず",35],["プラスチック",15],["ガラス",13],["布",11],["アルミ片",10],["ゴム片",8],["樹脂",5],["接着剤",3]]},
  // 野外コンテナ用プロファイル（valuable は野外上限でさらに抑える）。
  "木箱":{food:.06,water:.04,favorChance:0,favorSegments:[],valuable:.10,valuableUpper:0,materialChance:.50,materialAmount2:0,materialPool:[["鉄くず",26],["木材",18],["布",13],["プラスチック",11],["ガラス",9],["革",8],["繊維",7],["樹脂",6],["アルミ片",2]]},
  "ドラム缶":{food:.02,water:.02,favorChance:.10,favorSegments:[["parts",100]],valuable:.10,valuableUpper:0,materialChance:.60,materialAmount2:.15,materialPool:[["鉄くず",30],["火薬",18],["金属板",14],["ボルト",10],["ネジ",10],["ケーブル",8],["ゴム片",6],["モーター",4]]},
  "自販機":{food:.30,water:.25,favorChance:0,favorSegments:[],valuable:.08,valuableUpper:0,materialChance:.10,materialAmount2:0,materialPool:[["プラスチック",30],["アルミ片",25],["鉄くず",20],["ガラス",15],["ケーブル",10]]},
  "隠しキャッシュ":{food:.04,water:.02,favorChance:.20,favorSegments:[["weapon",50],["armor",50]],valuable:.15,valuableUpper:0,materialChance:.30,materialAmount2:0,materialPool:[["鉄くず",20],["火薬",15],["金属板",12],["電子部品",12],["高品質金属",10],["バッテリー",10],["医療素材",10],["プラスチック",11]]}
};

// 野外コンテナの貴重品率の上限（種類別）。上位帯は野外では出ない。
const OUTDOOR_VALUABLE_RATES={
  "隠しキャッシュ":.15,
  "木箱":.10,
  "ドラム缶":.10,
  "自販機":.08,
  "ゴミ箱":.05,
  "車":.10
};

// 未知の種別（旧セーブ等）の実コンテナ用フォールバック。
const DEFAULT_LOOT_PROFILE={food:.10,water:.06,favorChance:0,favorSegments:[],valuable:.28,valuableUpper:0,materialChance:.30,materialAmount2:0,materialPool:[["鉄くず",24],["木材",13],["布",12],["プラスチック",11],["ガラス",10],["ケーブル",8],["アルミ片",8],["ゴム片",7],["樹脂",7]]};

// 敵の死体は建物のコンテナとは別プロファイルにする（工具箱ではない）。
// 主抽選・貴重品率は従来どおりで、素材だけ所持品らしい範囲に絞る。
const CORPSE_LOOT_PROFILE={food:0,water:0,favorChance:0,favorSegments:[],valuable:.28,valuableUpper:0,materialChance:.18,materialAmount2:0,materialPool:[["鉄くず",14],["ケーブル",14],["バッテリー",10],["布",14],["プラスチック",12],["電子部品",10],["ガラス",6],["アルミ片",8],["ゴム片",6],["火薬",6]]};

// 種別不明の呼び出し（パックボーナスの一時オブジェクト等）。
const GENERIC_LOOT_PROFILE={food:0,water:0,favorChance:0,favorSegments:[],valuable:.28,valuableUpper:0,materialChance:.30,materialAmount2:0,materialPool:[["鉄くず",24],["木材",13],["布",12],["プラスチック",11],["ガラス",10],["ケーブル",8],["アルミ片",8],["ゴム片",7],["樹脂",7]]};

// ===== 敵の装備（2026-12-06、武器クラス導出は2026-12-11段階2） =====
// 敵は実カタログの武器・防具・バッグを装備して戦い、倒せば死体から
// その装備そのものを回収できる（タルコフ式。ドロップの武器レア度は
// 装備時レア度-1、下限1）。付与は assignEnemyGear が一括で行い、
// 通常スポーン（efr_expansion の addWorldLoot）も迂回スポーン
// （ミッション・眷属・イベント・クローン）もここを通る。
// 攻撃・AIは装備武器のクラスから導出する（deriveEnemyWeaponProfile）。
// 武器ダメージはプレイヤー基準の値なので、敵の攻撃力へはクラス係数
// （通常ティアで近接/銃x0.5、SMG x0.35、杖はスペル威力x0.4）を掛け、
// 種別の基礎値との大きい方で統合する。防具はプレイヤーと同じ部位
// 抽選（頭20%/胴60%/脚20%）で当たった部位だけが効き、貫通判定と
// 防護差の割合軽減も両方向共通の式を使う（2026-12-20防具調整）。
//
// 難易度ティア（将来のHard/Expert/無限ティア用、選択UIは未実装）:
// 現在ティアはここが保持し、倍率の式は efr_weapon_class.js の
// enemyTierParams が単一の定義場所。ティア1=通常バランス。
let enemyDifficultyTier=1;
function setEnemyDifficultyTier(tier){
  enemyDifficultyTier=Math.max(1,Math.floor(Number(tier)||1));
  return enemyDifficultyTier;
}

// 拡張プール（EXPANDED_LOOT_POOLS）に無い基本カタログ分の帯域。
const ENEMY_GEAR_BASE_POOLS={
  melee:[
    {name:"ナイフ",band:1},{name:"棍棒",band:1},{name:"斧",band:1},
    {name:"ショートソード",band:2},{name:"鉄パイプ",band:2},{name:"バット",band:2},
    {name:"トンファー",band:2},
    {name:"ハンマー",band:3},{name:"手斧",band:3},
    {name:"マチェット",band:3},{name:"ロングソード",band:3},{name:"槍",band:3},
    {name:"戦斧",band:3},{name:"薙刀",band:3},
    {name:"モーニングスター",band:4},{name:"大剣",band:4}
  ],
  head:[
    {name:"軽量ヘルメット",band:1},{name:"防護ヘルメット",band:2},{name:"戦術ヘルメット",band:3}
  ],
  chest:[
    {name:"軽量アーマー",band:1},{name:"防護ベスト",band:2},{name:"戦闘アーマー",band:3}
  ],
  legs:[
    {name:"軽量ブーツ",band:1},{name:"防護ブーツ",band:2},{name:"戦術ブーツ",band:3}
  ],
  backpack:[
    {name:"小型バックパック",band:1},{name:"タクティカルバックパック",band:2},{name:"大型バックパック",band:3}
  ]
};

// 銃器は EFRCombat.weapons の行データから組み立てる（拡張側 weapon() と
// 同じ形。敵用はレア度1固定、装弾は残弾として持たせる）。
// プールは武器クラス表（efr_weapon_class.js）から生成する。名前の
// 手書きリストは持たない（クラス表に足せば敵プールにも入る）。
function enemyWeaponNamesByClass(cls){
  return window.EFRWeaponClass?.weaponNamesByClass?.(cls)||[];
}
function enemyFirearmPools(){
  const pistol=enemyWeaponNamesByClass("pistol");
  const smg=enemyWeaponNamesByClass("smg");
  return {
    // 偵察兵の軽量サイドアーム: ハンドガン級＋小型SMG（MAC-10）。
    sidearmLight:[
      ...pistol.filter(name=>
        window.EFRSpecTables.LIGHT_SIDEARM_NAMES.includes(name)),
      ...smg.filter(name=>name==="MAC-10")
    ],
    sidearm:[...pistol,...smg.filter(name=>name==="MAC-10")],
    auto:[...smg,...enemyWeaponNamesByClass("rifle")],
    marksman:enemyWeaponNamesByClass("marksman"),
    sniper:[
      ...enemyWeaponNamesByClass("sniper"),
      ...enemyWeaponNamesByClass("bolt")
    ]
  };
}

// 種別ごとの武器クラス重み（クラス抽選→クラス内の名前抽選）。
// ショットガンは武装兵・略奪者、弓/クロスボウは偵察兵・狙撃兵に入る。
// none は武器なし（素手の振りで戦う）。
const ENEMY_WEAPON_CLASS_WEIGHTS={
  unarmed:{none:75,dagger:10,blunt:8,sword:4,katana:2,axe:1},
  melee:{none:8,dagger:14,sword:16,katana:10,spear:10,blunt:20,axe:6,special:4,shotgun:12},
  rifle:{none:15,rifle:42,smg:21,shotgun:13,pistol:9},
  scout:{none:20,pistol:36,smg:20,bow:16,crossbow:8},
  sniper:{none:10,marksman:50,sniper:18,bolt:14,bow:4,crossbow:4},
  sniperElite:{none:10,marksman:27,sniper:27,bolt:23,bow:4,crossbow:9},
  caster:{none:20,staff:80}
};

// エリア／建物によるクラス重みの補正（出現文脈が分かる場合のみ）。
const ENEMY_AREA_CLASS_MULTIPLIERS={
  "工場":{shotgun:1.6,blunt:1.3},
  "格納庫":{shotgun:1.6,rifle:1.2},
  "公園":{bow:1.8,crossbow:1.5},
  "畑":{bow:1.8,spear:1.3},
  "商店街":{pistol:1.3,smg:1.3},
  "住宅街":{dagger:1.3,blunt:1.3,shotgun:.6},
  "研究":{staff:1.5}
};

function enemyTypeKey(enemy){
  if(enemy?.key)return enemy.key;
  if(String(enemy?.name||"").includes("非武装"))return "unarmed";
  switch(enemy?.role){
    case "rifle":return "rifle";
    case "sniper":return "sniper";
    case "scout":return "scout";
    case "caster":return "caster";
    default:return "melee";
  }
}

function enemyGearBandPool(poolName,band){
  const merged=[
    ...(EXPANDED_LOOT_POOLS[poolName]||[]),
    ...(ENEMY_GEAR_BASE_POOLS[poolName]||[])
  ];
  for(let b=Math.max(1,Math.floor(Number(band)||1));b>=1;b--){
    const names=merged.filter(entry=>entry.band===b).map(entry=>entry.name);
    if(names.length)return names;
  }
  return merged.map(entry=>entry.name);
}

function enemyGearPick(names,rand){
  if(!Array.isArray(names)||!names.length)return null;
  return names[Math.floor(rand()*names.length)]||names[0];
}

function buildEnemyFirearm(name,rand){
  const row=(window.EFRCombat?.weapons||[]).find(x=>x[0]===name);
  if(!row)return null;

  const magSize=Math.max(0,Number(row[4])||0);

  return {
    name:row[0],
    kind:"firearm",
    damage:row[1],
    baseDamage:row[1],
    weaponLevel:1,
    rarity:1,
    range:row[2],
    cooldown:row[3],
    magSize,
    ammoType:row[5],
    weight:row[6],
    durability:row[7],
    maxDurability:row[7],
    slots:row[8]||1,
    knockback:row[9]||0,
    ammo:magSize>0
      ? Math.max(1,Math.round(magSize*(0.3+rand()*0.7)))
      : 0,
    mods:[],
    ...(window.EFRWeaponClass?.weaponClassInfo?.(name)?.pellets>1
      ? {pellets:window.EFRWeaponClass.weaponClassInfo(name).pellets}
      : {})
  };
}

// 弓・クロスボウは EFRCombat.weapons に行が無いため、レシピ
// （efr_base_integration.js）の性能をここに写して組み立てる。
const ENEMY_BOW_STAT_ROWS={
  "狩猟弓":{damage:38,range:360,cooldown:.75,magSize:1,ammoType:"矢",weight:1.8,durability:80,slots:2},
  "コンポジットボウ":{damage:62,range:480,cooldown:.9,magSize:1,ammoType:"矢",weight:2.4,durability:100,slots:3},
  "クロスボウ":{damage:95,range:460,cooldown:1.5,magSize:1,ammoType:"矢",weight:3.2,durability:100,slots:2},
  "ヘビークロスボウ":{damage:64,range:300,cooldown:1.1,magSize:1,ammoType:"ボルト",weight:3.4,durability:90,slots:2}
};

function buildEnemyBow(name,rand){
  const row=ENEMY_BOW_STAT_ROWS[name];
  if(!row)return null;
  return {
    name,
    kind:"firearm",
    isBow:true,
    damage:row.damage,
    baseDamage:row.damage,
    weaponLevel:1,
    rarity:1,
    range:row.range,
    cooldown:row.cooldown,
    magSize:row.magSize,
    ammoType:row.ammoType,
    weight:row.weight,
    durability:row.durability,
    maxDurability:row.durability,
    slots:row.slots,
    knockback:0,
    ammo:row.magSize,
    mods:[]
  };
}

// 近接クラス1つ分の武器を帯域から選ぶ。その帯域にそのクラスの
// 名前が無ければ下の帯域へ下がって探す（無ければ null）。
function buildEnemyMeleeByClass(cls,band,rand){
  for(let b=Math.max(1,band);b>=1;b--){
    const names=enemyGearBandPool("melee",b)
      .filter(name=>weaponClassOf(name)===cls);
    if(names.length){
      const name=enemyGearPick(names,rand);
      return name?catalogItem(name):null;
    }
  }
  return null;
}

function buildEnemyWeaponByClass(cls,enemy,rand,bandShift){
  if(!cls||cls==="none")return null;
  if(cls==="staff"){
    return window.EFRMagic?.makeStaff?.()||null;
  }
  if(cls==="bow"||cls==="crossbow"){
    return buildEnemyBow(
      enemyGearPick(enemyWeaponNamesByClass(cls),rand),rand);
  }
  const category=window.EFRWeaponClass
    ?.WEAPON_CLASS_PROFILES?.[cls]?.category;
  if(category==="melee"){
    const typeKey=enemyTypeKey(enemy);
    const band=pickWeightedEntry(
      typeKey==="unarmed"?[[1,1]]:[[1,3],[2,1]],
      rand
    )+bandShift;
    return buildEnemyMeleeByClass(cls,band,rand);
  }
  return buildEnemyFirearm(
    enemyGearPick(enemyWeaponNamesByClass(cls),rand),rand);
}

// 種別・エリア文脈から武器クラスを1つ抽選する。
function rollEnemyWeaponClass(enemy,rand,meleeOnly=false){
  const typeKey=enemyTypeKey(enemy);
  const tableKey=
    typeKey==="sniper"&&enemy.elite ? "sniperElite" : typeKey;
  const weights={...(ENEMY_WEAPON_CLASS_WEIGHTS[tableKey]||
    ENEMY_WEAPON_CLASS_WEIGHTS.melee)};
  const areaMult=
    ENEMY_AREA_CLASS_MULTIPLIERS[enemy.spawnAreaKind]||
    ENEMY_AREA_CLASS_MULTIPLIERS[enemy.spawnBuildingName];
  if(areaMult){
    for(const cls of Object.keys(areaMult)){
      if(weights[cls]!==undefined)weights[cls]*=areaMult[cls];
    }
  }
  let entries=Object.entries(weights).filter(([,w])=>w>0);
  if(meleeOnly){
    // ボスの眷属は近接のみ（召喚直後の散弾は理不尽なため）。
    entries=entries.filter(([cls])=>
      cls==="none"||
      window.EFRWeaponClass?.WEAPON_CLASS_PROFILES?.[cls]
        ?.category==="melee");
  }
  return pickWeightedEntry(entries,rand)||"none";
}

// ロール（＝このゲームでの敵の格）から装備の格を決める。
function enemyGearTier(enemy){
  switch(enemy?.role){
    case "sniper":return 3;
    case "rifle":
    case "caster":return 2;
    case "scout":return 1;
    case "melee":
      return String(enemy?.name||"").includes("非武装")?0:1;
    default:return 1;
  }
}

function rollEnemyGear(enemy,rand,tierParams,opts={}){
  const tier=enemyGearTier(enemy);
  const elite=!!enemy.elite;
  const bandShift=(elite?1:0)+(tierParams?.gearBandBonus||0);
  const gear={
    weapon:null,
    armor:{head:null,chest:null,legs:null},
    backpack:null
  };

  // 武器: 種別ごとのクラス重みでクラスを決め、クラス内の実武器を持つ。
  // 帯域にそのクラスの名前が無く組み立てられない場合は引き直す
  // （例: 帯域1に槍・特殊は無い）。
  for(let attempt=0;attempt<4&&!gear.weapon;attempt++){
    const weaponClass=rollEnemyWeaponClass(enemy,rand,!!opts.meleeOnly);
    if(weaponClass==="none")break;
    gear.weapon=buildEnemyWeaponByClass(weaponClass,enemy,rand,bandShift);
  }
  if(gear.weapon){
    // ティアのレア度上限内でのみレア度が上がる（通常ティアは1固定）。
    // 低レア寄りの抽選。ドロップ時はレア度-1になる。
    const allowance=tierParams?.rarityAllowance||1;
    if(allowance>1){
      gear.weapon.rarity=Math.min(
        allowance,
        1+Math.floor(rand()*rand()*allowance)
      );
    }
    applyWeaponProgression(gear.weapon);
  }

  // 防具（部位ごとに抽選、2026-12-20防具調整で分布を引き上げ）。
  // 従来は装着率25〜74%・防護中央値0〜1で敵防具が飾りだった。
  // 武装兵・狙撃兵級は防護2〜3が中央値になる帯域にし、強個体と
  // ティア（gearBandBonus）で帯域が上がる。被弾はプレイヤーと同じ
  // 部位抽選で当たった部位だけが効くため、合計軽減の壁にはならない。
  const armorChance=Math.min(
    .90,[.08,.30,.50,.60][tier]+(elite?.20:0));
  const armorBandWeights=
    tier===0?[[1,1]]:
    tier===1?[[1,6],[2,3],[3,1]]:
    tier===2?[[2,5],[3,5]]:
    [[3,7],[4,3]];
  for(const slot of window.EFRSpecTables.ARMOR_SLOTS){
    if(rand()>=armorChance)continue;
    const band=pickWeightedEntry(armorBandWeights,rand)+bandShift;
    const name=enemyGearPick(enemyGearBandPool(slot,band),rand);
    const piece=name?catalogItem(name):null;
    if(piece){
      // ティアのレア度上限内でのみ防具レア度も上がる（武器と同じ
      // 低レア寄り抽選。ドロップ時はレア度-1）。
      const allowance=tierParams?.rarityAllowance||1;
      if(allowance>1){
        piece.rarity=Math.min(
          allowance,
          1+Math.floor(rand()*rand()*allowance)
        );
      }
      applyArmorProgression(piece);
      gear.armor[slot]=piece;
    }
  }

  // バッグ（確率で所持。中身は死亡時にバッグの容量・形状で生成する）
  const bagChance=[.04,.12,.22,.30][tier]+(elite?.12:0);
  if(rand()<bagChance){
    const bagBandWeights=
      tier<=1?[[1,1]]:
      tier===2?[[1,3],[2,2]]:
      [[2,3],[3,2]];
    const band=pickWeightedEntry(bagBandWeights,rand)+bandShift;
    const name=enemyGearPick(enemyGearBandPool("backpack",band),rand);
    const bag=name?catalogItem(name):null;
    if(bag){
      applyBackpackProgression(bag);
      gear.backpack=bag;
    }
  }

  return gear;
}

// 装備武器のクラスから敵の攻撃・AIを導出して反映する。
// 基礎値（種別ダメージ等）は初回に捕捉して保持するため、再付与
// （再開時の再適用・ティア変更）でも二重に乗らない。
function applyEnemyDerivation(enemy,tierParams){
  if(enemy.baseDamage===undefined){
    enemy.baseDamage=Number(enemy.damage)||0;
  }
  if(enemy.baseContactDamage===undefined){
    enemy.baseContactDamage=Number(enemy.contactDamage)||0;
  }
  if(enemy.baseMaxHp===undefined){
    enemy.baseMaxHp=Number(enemy.maxHp)||Number(enemy.hp)||60;
  }

  const profile=window.EFRWeaponClass.deriveEnemyWeaponProfile(
    enemy.gear?.weapon||null,
    {
      tier:tierParams.tier,
      elite:!!enemy.elite,
      baseDamage:enemy.baseDamage,
      baseContactDamage:enemy.baseContactDamage
    }
  );
  enemy.weaponProfile=profile;
  enemy.weaponClass=profile.class;

  if(profile.category==="ranged"){
    enemy.damage=profile.damage;
  }else{
    enemy.damage=enemy.baseDamage;
  }
  enemy.contactDamage=profile.contactDamage;
  enemy.range=profile.range;
  enemy.aimTime=profile.aimTime;
  enemy.aimSpread=profile.aimSpread;
  enemy.rangedCooldown=profile.cycleCooldown;
  enemy.preferredDistance=profile.preferredDistance;
  enemy.noRetreat=profile.noRetreat;
  enemy.strafeDistance=profile.strafeDistance;
  enemy.strafeCooldown=profile.strafeCooldown;
  if(profile.swing){
    enemy.swingWindup=profile.swing.windup;
    enemy.swingArc=profile.swing.arc;
    enemy.swingRange=profile.swing.range;
    enemy.swingCooldown=profile.swing.recover;
  }

  // ティアHP倍率（通常ティアは恒等）。ティアが変わった時だけ
  // 現在HPの割合を保って換算する。
  if(enemy.appliedTier!==tierParams.tier){
    const ratio=enemy.maxHp>0
      ? Math.max(0,Math.min(1,(Number(enemy.hp)||0)/enemy.maxHp))
      : 1;
    enemy.maxHp=Math.max(
      1,Math.round(enemy.baseMaxHp*tierParams.hpScale));
    enemy.hp=enemy.dead
      ? enemy.hp
      : Math.max(1,Math.round(enemy.maxHp*ratio));
    enemy.appliedTier=tierParams.tier;
  }
  return profile;
}

// 敵への装備付与＋クラス導出の単一入口。通常スポーンも迂回
// スポーン（ミッション・眷属・イベント・クローン）もここを通る。
// opts: {tier, areaKind, buildingName}（省略時は現在ティア・文脈なし）。
function assignEnemyGear(enemy,rng,opts={}){
  if(!enemy||typeof enemy!=="object")return enemy;
  if(enemy.boss||enemy.trainingDummy||enemy.efrContaminationMutant){
    return enemy;
  }

  const rand=typeof rng==="function"?rng:Math.random;
  const tierParams=window.EFRWeaponClass.enemyTierParams(
    opts.tier??enemyDifficultyTier
  );
  if(opts.areaKind)enemy.spawnAreaKind=opts.areaKind;
  if(opts.buildingName)enemy.spawnBuildingName=opts.buildingName;

  // 種別未設定の迂回スポーンは近接として扱う（基礎値は保持）。
  if(!enemy.role){
    enemy.role="melee";
    if(enemy.damage===undefined)enemy.damage=0;
    if(enemy.contactDamage===undefined)enemy.contactDamage=10;
    if(enemy.range===undefined)enemy.range=42;
  }

  if(!enemy.gear){
    enemy.gear=rollEnemyGear(enemy,rand,tierParams,opts);
  }
  applyEnemyDerivation(enemy,tierParams);

  return enemy;
}

// 敵の防具軽減。hitSlot指定時はその部位だけ（プレイヤーと同じ
// 部位抽選で当たった部位の防具だけが効く）。未指定は部位合計
// （防具あり表示などの概算用）。
function enemyGearReduction(enemy,hitSlot=null){
  const armor=enemy?.gear?.armor;
  if(!armor)return 0;

  const slots=window.EFRSpecTables.ARMOR_SLOTS.includes(hitSlot)
    ? [hitSlot]
    : window.EFRSpecTables.ARMOR_SLOTS;
  let total=0;
  for(const slot of slots){
    const piece=armor[slot];
    if(piece)total+=Math.max(0,Number(piece.reduction)||0);
  }
  return total;
}

function isEnemyGearKindItem(item){
  if(!item||typeof item!=="object")return false;
  return window.EFRSpecTables.EQUIPMENT_KIND_SET.has(item.kind)||
    item.magicStaff===true;
}

/* 敵の装備バッグ単体のグリッド形状（中身の生成・追加・表示の
 * 正本）。中身はバッグ単体の形状（★1マスク）で詰める。マスク
 * 未登録のバッグは従来の長方形で代替する。容量は形状のマス数
 * そのもの（バッグの実グリッド容量）。 */
function enemyBagGridShape(bag){
  if(!bag)return null;

  ensureBackpackProgression(bag);

  const capacity=Math.max(
    0,
    Number(bag.baseCapacity ?? bag.capacity)||0
  );
  if(capacity<=0)return null;

  return backpackMaskShape(bag,1)||
    rectGridShape(Math.max(1,Number(bag.gridCols)||3),capacity);
}

/* 候補を contents へ、形状に詰められる時だけ追加する（敵バッグ・
 * ポケット共通の詰め込み規則）。バッグの中にバッグは入れない。 */
function tryPlaceIntoGridList(contents,candidate,shape){
  if(!candidate||typeof candidate!=="object")return false;
  if(candidate.kind==="backpack")return false;

  const trial=[...contents,candidate];
  if(inventoryGridUsed(trial)>shape.count)return false;
  if(!inventoryGridPack(trial,shape.count,shape.cols,shape))return false;

  contents.push(candidate);
  return true;
}

/* 品々を渡された順のまま敵の装備バッグへ詰める。入った品だけを
 * 返す（入り切らない品は呼び出し側で「生成しない」扱いにする）。 */
function placeItemsIntoEnemyBag(bag,items){
  const placed=[];
  if(!bag||!Array.isArray(items))return placed;
  if(!Array.isArray(bag.contents))bag.contents=[];

  const shape=enemyBagGridShape(bag);
  if(!shape)return placed;

  for(const candidate of items){
    if(tryPlaceIntoGridList(bag.contents,candidate,shape)){
      placed.push(candidate);
    }
  }

  return placed;
}

/* バッグを持たない敵のポケット: プレイヤーのバッグなし携行と
 * 同じ 3 列 × 9 マス。持ち物は抽選順に詰め、入らない分は
 * 生成しない。 */
const CORPSE_POCKET_CELLS=9;

function packCorpsePocketItems(items){
  const shape=rectGridShape(
    EFR_POCKET_GRID_COLUMNS,
    CORPSE_POCKET_CELLS
  );
  const placed=[];

  for(const candidate of Array.isArray(items)?items:[]){
    tryPlaceIntoGridList(placed,candidate,shape);
  }

  return placed;
}

// バッグの中身: まず死体自身の抽選で出た持ち物（seedItems）を
// 抽選順のまま詰め、残りをコンテナ抽選（createPackBonusLootItem
// と同じ一時オブジェクト経由）の詰め増しで容量の 40〜75% まで
// 埋める。バッグ自身の容量・列数で実際に詰められる物だけを
// 残す。バッグの中にバッグは入れない。
function generateEnemyBagContents(bag,seedItems){
  const contents=[];
  if(!bag)return contents;

  const bagShape=enemyBagGridShape(bag);
  if(!bagShape)return contents;

  const capacity=bagShape.count;

  if(Array.isArray(seedItems)){
    for(const candidate of seedItems){
      tryPlaceIntoGridList(contents,candidate,bagShape);
    }
  }

  const targetCells=Math.max(
    1,
    Math.floor(capacity*(0.4+Math.random()*0.35))
  );

  for(
    let draw=0;
    draw<24&&inventoryGridUsed(contents)<targetCells;
    draw++
  ){
    const temp={loot:null};
    generateContainerLoot(temp);
    if(!Array.isArray(temp.loot))continue;

    for(const candidate of temp.loot){
      if(!tryPlaceIntoGridList(contents,candidate,bagShape))continue;
      if(inventoryGridUsed(contents)>=targetCells)break;
    }
  }

  return contents;
}

// 死体に出す装備一式（戦闘で使っていた物そのもの）＋バッグの中身。
// seedItems（死体自身の抽選で出た持ち物）はバッグの中へ詰める。
function enemyGearLootItems(enemy,seedItems){
  const gear=enemy?.gear;
  if(!gear)return [];

  const items=[];
  // 武器・防具にも装備バッグの enemyWornBag と同じ理由で印を付ける
  // （スナップショット復元後は gear との参照同一性が崩れるため、
  // 調査画面の装備／バッグ振り分けを品側の印でも判定できるように）。
  // 印はルート先を離れる時に消す（removeLootFromSource 等）。
  if(gear.weapon){
    gear.weapon.enemyGearSlot="weapon";
    // ドロップは装備時レア度-1（下限1）。通常ティアは装備レア度1
    // なので従来どおりコモン。二重適用防止の印を付ける。
    if(!gear.weapon.enemyDropRarityApplied){
      gear.weapon.enemyDropRarityApplied=true;
      const droppedRarity=Math.max(
        1,(Number(gear.weapon.rarity)||1)-1);
      if(droppedRarity!==(Number(gear.weapon.rarity)||1)){
        gear.weapon.rarity=droppedRarity;
        applyWeaponProgression(gear.weapon);
      }
    }
    items.push(gear.weapon);
  }
  for(const slot of window.EFRSpecTables.ARMOR_SLOTS){
    if(gear.armor?.[slot]){
      const piece=gear.armor[slot];
      piece.enemyGearSlot=slot;
      // 防具ドロップも武器と同じく装備時レア度-1（下限1、二重適用
      // 防止の印付き）。通常ティアはレア度1なので従来どおり。
      if(!piece.enemyDropRarityApplied){
        piece.enemyDropRarityApplied=true;
        const droppedRarity=Math.max(
          1,(Number(piece.rarity)||1)-1);
        if(droppedRarity!==(Number(piece.rarity)||1)){
          piece.rarity=droppedRarity;
          applyArmorProgression(piece);
        }
      }
      items.push(piece);
    }
  }
  if(gear.backpack){
    // 中身はバッグ自身に持たせる（「バッグごと入れ替え」で中身
    // ごと一緒に移動できるように）。ルート画面ではバッグの後ろに
    // 展開して表示され、個別の回収・装備も従来どおりできる。
    if(!Array.isArray(gear.backpack.contents)){
      gear.backpack.contents=
        generateEnemyBagContents(gear.backpack,seedItems);
    }else if(Array.isArray(seedItems)&&seedItems.length){
      // 中身が既にある場合は、入る分だけ持ち物を追加する
      // （通常の生成経路では到達しない防御的な分岐）。
      placeItemsIntoEnemyBag(gear.backpack,seedItems);
    }
    // 敵が装備していたバッグ本体の印。レイドスナップショットの
    // 復元では gear.backpack との参照同一性が崩れる（経路ごとに
    // 別コピーになる）ため、品側にも持たせて isEnemyWornBag で
    // 判定できるようにする。死体から離れる時に消す
    // （removeLootFromSource／バッグごと入れ替え）。
    gear.backpack.enemyWornBag=true;
    items.push(gear.backpack);
  }
  return items;
}

function containerLootProfileFor(container){
  if(!Array.isArray(container?.preloadedLoot)){
    if(container&&(container.dead===true||container.corpse===true)){
      return CORPSE_LOOT_PROFILE;
    }
    return GENERIC_LOOT_PROFILE;
  }
  return CONTAINER_LOOT_PROFILES[container.type]||DEFAULT_LOOT_PROFILE;
}

// 農家がコンテナから得る収穫物の品質（通常の食料抽選は常に通常品質）。
function rollFarmerLootQuality(){
  const roll=Math.random();
  if(roll<.20)return "gold";
  if(roll<.55)return "silver";
  return "normal";
}

function generateContainerLoot(container){
  if(container.loot)return;

  const profile=containerLootProfileFor(container);
  const outdoor=!!container.outdoor;
  // 野外は貴重品率を種類別の上限で抑え、上位帯は出さない。
  const valuableRate=outdoor
    ? Math.min(profile.valuable,OUTDOOR_VALUABLE_RATES[container.type] ?? .10)
    : profile.valuable;
  const valuableUpperRate=outdoor?0:profile.valuableUpper;
  const roll=Math.random();
  const isActualContainer=Array.isArray(container.preloadedLoot);
  // 農家：植物・食料系コンテナでは食料カテゴリに当たりやすく、
  // 収穫物の品質も上がる（素材の2個目率も底上げ）。
  const isFarmer=currentJobId()==="farmer";
  const farmerGatherBonus=isFarmer
    ? Number(jobWheelEffects().gatherBonus)||0
    : 0;
  const foodP=isActualContainer
    ? (isFarmer?Math.min(.9,profile.food*1.6):profile.food)
    : 0;
  const waterP=isActualContainer?profile.water:0;
  const foodCategoryRoll=isActualContainer&&roll<foodP;
  const waterCategoryRoll=isActualContainer&&roll>=foodP&&roll<foodP+waterP;
  let primaryLootRoll=isActualContainer
    ? (roll-foodP-waterP)/(1-foodP-waterP)
    : roll;

  // テーマ寄せ: 得意カテゴリの区間へ主抽選を寄せる（区間内の
  // アイテム内訳は従来テーブルそのまま）。
  if(
    !foodCategoryRoll&&
    !waterCategoryRoll&&
    profile.favorChance>0&&
    Math.random()<profile.favorChance
  ){
    const segmentName=pickWeightedEntry(profile.favorSegments,Math.random);
    const segment=CONTAINER_PRIMARY_SEGMENTS[segmentName];
    if(segment){
      primaryLootRoll=segment[0]+Math.random()*(segment[1]-segment[0]);
    }
  }
  const loot=[];
  const preloaded=Array.isArray(container.preloadedLoot)
    ? container.preloadedLoot.filter(Boolean)
    : [];

  if(foodCategoryRoll){
    const crops=Object.values(
      window.EFRGarden?.cropCatalog||{}
    ).filter(crop=>
      typeof crop?.seedName==="string" &&
      crop.seedName.length>0 &&
      typeof crop?.harvestName==="string" &&
      crop.harvestName.length>0 &&
      crop.harvestItem?.kind==="heal" &&
      crop.harvestItem.name===crop.harvestName
    );

    if(!crops.length){
      console.error("[EFR] 食料Loot用の作物カタログを取得できません");
    }else{
      const isSeed=Math.random()<.70;
      const crop=crops[Math.floor(Math.random()*crops.length)];

      if(isSeed){
        const name=crop.seedName;
        loot.push({
          name,
          kind:"material",
          amount:isFarmer&&Math.random()<.35?2:1,
          rarity:window.EFRCombat?.materialRarity?.(name)||1,
          value:0,
          slots:1,
          gridW:1,
          gridH:1,
          weight:.1
        });
      }else{
        loot.push({
          ...crop.harvestItem,
          amount:isFarmer&&Math.random()<.30+farmerGatherBonus?2:1,
          produceQuality:isFarmer?rollFarmerLootQuality():"normal"
        });
      }
    }
  }else if(waterCategoryRoll){
    loot.push({
      name:"飲料水",
      kind:"heal",
      value:0,
      foodRestore:0,
      waterRestore:55,
      drinkBuff:{name:"水分補給",duration:90,speedMultiplier:1.08},
      slots:1,
      gridW:1,
      gridH:1,
      weight:.5
    });
  }else if(primaryLootRoll<.12){
    loot.push(
      window.EFRMagic?.makeStaff?.() || {
        name:"魔法の杖",
        kind:"weapon",
        slotType:"weapon",
        magicStaff:true,
        damage:24,
        range:330,
        cooldown:1.2,
        durability:90,
        maxDurability:90,
        weight:2,
        slots:2,
        spells:[]
      }
    );
  }else if(primaryLootRoll<.18){
    loot.push({
      name:"魔力回復薬",
      kind:"mpRestore",
      value:50,
      slots:1,
      weight:.5
    });
  }else if(primaryLootRoll<.22){
    loot.push(catalogItem("ナイフ"));
  }else if(primaryLootRoll<.30){
    loot.push(catalogItem("鉄パイプ"));
  }else if(primaryLootRoll<.33){
    loot.push(catalogItem("バット"));
  }else if(primaryLootRoll<.35){
    loot.push(catalogItem("ハンマー"));
  }else if(primaryLootRoll<.36){
    loot.push(catalogItem("手斧"));
  }else if(primaryLootRoll<.38){
    loot.push(catalogItem("マチェット"));
  }else if(primaryLootRoll<.405){
    loot.push(catalogItem("ショートソード"));
  }else if(primaryLootRoll<.42){
    loot.push(catalogItem("ロングソード"));
  }else if(primaryLootRoll<.55){
    loot.push(catalogItem("軽量アーマー"));
  }else if(primaryLootRoll<.64){
    loot.push(catalogItem("防護ベスト"));
  }else if(primaryLootRoll<.68){
    loot.push(catalogItem("戦闘アーマー"));
  }else if(primaryLootRoll<.72){
    loot.push(catalogItem("軽量ヘルメット"));
  }else if(primaryLootRoll<.74){
    loot.push(catalogItem("戦術ヘルメット"));
  }else if(primaryLootRoll<.79){
    loot.push(catalogItem("防護ヘルメット"));
  }else if(primaryLootRoll<.84){
    loot.push(catalogItem("軽量ブーツ"));
  }else if(primaryLootRoll<.88){
    loot.push(catalogItem("防護ブーツ"));
  }else if(primaryLootRoll<.89){
    loot.push(catalogItem("戦術ブーツ"));
  }else if(primaryLootRoll<.93){
    loot.push(catalogItem("小型バックパック"));
  }else if(primaryLootRoll<.96){
    loot.push(catalogItem("タクティカルバックパック"));
  }else if(primaryLootRoll<.98){
    loot.push(catalogItem("大型バックパック"));
  }else if(primaryLootRoll<.99){
    loot.push({
      name:"回復薬",
      type:"回復薬",
      kind:"heal",
      value:25,
      slots:1
    });
  }else{
    loot.push({
      name:"部品",
      kind:"material",
      amount:1,
      value:0,
      slots:1
    });

    if(Math.random()>.55){
      loot.push({
        name:"電子部品",
        kind:"material",
        amount:1,
        rarity:window.EFRCombat?.materialRarity?.("電子部品")||1,
        value:0,
        slots:1
      });
    }
  }

  if(Math.random()<valuableRate){
    loot.push(randomValuableItem(
      valuableUpperRate>0&&Math.random()<valuableUpperRate
    ));
  }

  // 基本素材の供給: コンテナ種別ごとのテーマプールから出す。
  // 鉄くずは序盤のクラフト・施設・修理のほぼ全てに要る基幹素材で、
  // ワールド配置素材の抽選だけでは建物1棟あたり約0.02個しかなく
  // 実質入手できなかったため、コンテナ開封が主たる入手経路になる。
  // ただし全コンテナ一律ではなく、工具箱・部品棚などテーマに合う
  // コンテナへ寄せる（CONTAINER_LOOT_PROFILES）。
  if(
    profile.materialChance>0&&
    Math.random()<profile.materialChance
  ){
    const materialName=pickWeightedEntry(profile.materialPool,Math.random);

    if(materialName){
      const amount2Chance=isFarmer
        ? Math.max(profile.materialAmount2,.35)
        : profile.materialAmount2;
      loot.push({
        name:materialName,
        kind:"material",
        amount:amount2Chance>0&&Math.random()<amount2Chance?2:1,
        rarity:window.EFRCombat?.materialRarity?.(materialName)||1,
        value:0,
        slots:1
      });
    }
  }

  const standalonePart=
    window.EFRBaseParts?.randomStandalonePartItem?.();

  if(standalonePart){
    loot.push(standalonePart);
  }

  if(
    isActualContainer&&
    currentDayStateId()==="treasure"&&
    Math.random()<.4
  ){
    const rarePool=(window.EFRCombat?.materialLootPool?.()||[])
      .filter(name=>(window.EFRCombat?.materialRarity?.(name)||1)>=3);
    if(rarePool.length){
      const name=window.EFRCombat?.selectWeightedMaterial?.(rarePool,Math.random) ?? rarePool[Math.floor(Math.random()*rarePool.length)];
      loot.push({
        name,
        kind:"material",
        amount:1,
        rarity:window.EFRCombat?.materialRarity?.(name)||3,
        value:0,
        slots:1
      });
    }
  }

  addRareKeyLoot(loot);
  addLockedAreaLoot(container,loot);

  // 装備大量追加分：同カテゴリの新規装備へ一部を振り替える
  for(let i=0;i<loot.length;i++){
    loot[i]=expandedLootSubstitute(loot[i]);
  }

  for(let i=0;i<loot.length;i++){
    loot[i]=applyGeneratedLootRarity(loot[i],outdoor);
  }

  // マップ生成時に既存のワールド報酬が割り当てられている場合も、
  // 通常コンテナ報酬と同じUI・回収経路で扱う。
  // 敵の死体: ランダム抽選の装備品は出さず、実際に装備していた物を
  // そのまま出す。素材・貴重品・回復などの持ち物は、装備バッグの
  // 中へ抽選順に詰める（入り切らない分は生成しない＝死体の外に
  // 持ち物は出ない）。バッグを持たない敵の持ち物はポケット分
  // （3列×9マス）だけが残る。
  if(
    (container.dead===true||container.corpse===true) &&
    container.gear
  ){
    const belongings=
      loot.filter(item=>!isEnemyGearKindItem(item));

    container.loot=[
      ...preloaded,
      ...enemyGearLootItems(container,belongings),
      ...(container.gear.backpack
        ? []
        : packCorpsePocketItems(belongings))
    ];
    return;
  }

  // 野外コンテナは空っぽにしない。何も出なかった場合は鉄くずを1個入れる。
  if(outdoor && !loot.length && !preloaded.length){
    loot.push({name:"鉄くず",kind:"material",amount:1,rarity:1,value:0,slots:1});
  }

  container.loot=[...preloaded,...loot];
}

function createPackBonusLootItem(){
  const temp={loot:null};

  generateContainerLoot(temp);

  if(
    !Array.isArray(temp.loot) ||
    !temp.loot.length
  ){
    return {
      name:"部品",
      kind:"material",
      amount:1,
      value:0,
      slots:1
    };
  }

  const item=
    temp.loot[
      Math.floor(
        Math.random()*temp.loot.length
      )
    ];

  return cloneItem(item);
}

/* --- 釣り：餌ごとのアタリ待ち時間・アタリ猶予・釣れる魚 --- */
const FISHING_BAIT_STATS=Object.freeze({
  "":{minWait:4000,maxWait:7000,biteWindow:1000},
  "練り餌":{minWait:2500,maxWait:5000,biteWindow:1200},
  "ミミズ":{minWait:2000,maxWait:4000,biteWindow:1500}
});
/* 釣れる魚：水場（川・池）×餌の表。ニジマスは川だけ、黄金魚はどこでもごくまれに。
   川の魚：コイ（コモン）・アユ（アンコモン）・ヤマメ／ウナギ（レア）。
   池の魚：フナ（コモン）・ブラックバス（アンコモン）・ナマズ（レア）。 */
const FISHING_CATCH_TABLE=Object.freeze({
  river:{
    "":[["魚",.70],["コイ",.30]],
    "練り餌":[["魚",.55],["コイ",.20],["アユ",.15],["ニジマス",.08],["黄金魚",.02]],
    "ミミズ":[["魚",.35],["コイ",.20],["アユ",.15],["ヤマメ",.12],["ウナギ",.08],["ニジマス",.08],["黄金魚",.02]]
  },
  pond:{
    "":[["魚",.75],["フナ",.25]],
    "練り餌":[["魚",.60],["フナ",.20],["ブラックバス",.15],["ナマズ",.04],["黄金魚",.01]],
    "ミミズ":[["魚",.45],["フナ",.20],["ブラックバス",.20],["ナマズ",.10],["黄金魚",.05]]
  }
});
/* 釣り人の職業補正とホイール効果をまとめて読む。
   釣り人：待ち時間×0.7・猶予×1.5、素の魚なら1回だけ振り直す。
   ホイール：待ち時間倍率・猶予倍率・もう1匹確率・レア追加1匹。 */
function fishingClassMods(){
  const save=window.EFRGame?.save;
  const classId=save?.player?.classId||"";
  const fx=window.EFRGame?.jobWheelEffects?.()||{};
  const fisher=classId==="fisher";
  return {
    waitMultiplier:(fisher?0.7:1)*(Number(fx.fishingWaitMultiplier)||1),
    biteWindowMultiplier:(fisher?1.5:1)*(Number(fx.fishingBiteWindowMultiplier)||1),
    rerollCommon:fisher,
    doubleChance:Math.max(0,Math.min(0.6,Number(fx.fishingDoubleChance)||0)),
    rareDouble:!!fx.fishingRareDouble
  };
}
function fishingWaitMs(baitName){
  const s=FISHING_BAIT_STATS[baitName||""]||FISHING_BAIT_STATS[""];
  return (s.minWait+Math.random()*(s.maxWait-s.minWait))*fishingClassMods().waitMultiplier;
}
function fishingBiteWindowMs(baitName){
  const s=FISHING_BAIT_STATS[baitName||""]||FISHING_BAIT_STATS[""];
  return s.biteWindow*fishingClassMods().biteWindowMultiplier;
}
function fishingCatchTableFor(baitName,waterKind){
  const byWater=FISHING_CATCH_TABLE[waterKind]||FISHING_CATCH_TABLE.pond;
  return byWater[baitName||""]||byWater[""];
}
function rollFishingCatch(baitName,waterKind){
  return rollFishingCatchDetailed(baitName,waterKind).name;
}
/* 釣果の詳細：名前・レア度・大物かどうか。アタリ時に先に振っておき、
   大物なら「！！ 大物のアタリだ！」と分かるようにする。 */
function rollFishingCatchDetailed(baitName,waterKind){
  const table=fishingCatchTableFor(baitName,waterKind);
  const rollOnce=()=>{
    const roll=Math.random();
    let acc=0;
    for(const [name,chance] of table){
      acc+=chance;
      if(roll<acc)return name;
    }
    return table[table.length-1][0];
  };
  let name=rollOnce();
  // 釣り人：素の魚なら1回だけ振り直す（レアが出やすくなる）。
  if(name==="魚"&&fishingClassMods().rerollCommon)name=rollOnce();
  const rarity=Number(window.EFRCombat?.materialRarity?.(name)||1);
  return {name,rarity,big:rarity>=3};
}
/* 釣り上げ数：ホイールの「もう1匹」確率と、レア魚の追加1匹（大物釣り）。 */
function fishingCatchCount(caught){
  const mods=fishingClassMods();
  let count=1;
  if(mods.doubleChance>0&&Math.random()<mods.doubleChance)count++;
  if(caught&&mods.rareDouble&&Number(caught.rarity||0)>=3)count++;
  return count;
}
