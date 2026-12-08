(function(){
  "use strict";

  const A=()=>window.EFRGame;

  const BASE_GARDEN_WIDTH=6;
  const BASE_GARDEN_HEIGHT=4;
  const MAX_GARDEN_LEVEL=10;

  const gardenWidth=level=>BASE_GARDEN_WIDTH+Number(level)-1;
  const gardenHeight=level=>BASE_GARDEN_HEIGHT+Number(level)-1;

  // Keyed by the level being purchased. Costs intentionally rise sharply.
  const GARDEN_UPGRADE_COSTS=Object.freeze({
    2:Object.freeze({"木材":15,"鉄くず":10,"ボルト":8,"ネジ":8}),
    3:Object.freeze({"木材":30,"鉄くず":20,"ボルト":15,"ネジ":15,"高品質金属":3}),
    4:Object.freeze({"木材":65,"鉄くず":40,"ボルト":25,"ネジ":25,"高品質金属":8,"電子部品":5,"加工金属":5}),
    5:Object.freeze({"木材":120,"鉄くず":75,"ボルト":40,"ネジ":40,"高品質金属":18,"加工金属":15,"電子部品":12,"回路基板":4,"ケーブル":8,"バッテリー":8}),
    6:Object.freeze({"木材":220,"鉄くず":140,"ボルト":70,"ネジ":70,"高品質金属":35,"加工金属":35,"電子部品":30,"回路基板":12,"ケーブル":18,"バッテリー":14,"ガラス":15,"接着剤":18}),
    7:Object.freeze({"木材":400,"鉄くず":260,"ボルト":100,"ネジ":100,"高品質金属":70,"加工金属":70,"電子部品":60,"回路基板":25,"ケーブル":35,"バッテリー":30,"ガラス":30,"強化布":20,"合成皮革":20,"精密機械部品":6}),
    8:Object.freeze({"木材":720,"鉄くず":470,"ボルト":160,"ネジ":160,"高品質金属":140,"加工金属":150,"電子部品":120,"回路基板":55,"ケーブル":75,"バッテリー":65,"ガラス":65,"強化布":50,"合成皮革":50,"精密機械部品":20,"駆動ユニット":12,"高性能電池":10,"合成補強材":12}),
    9:Object.freeze({"木材":1300,"鉄くず":850,"ボルト":250,"ネジ":250,"高品質金属":280,"加工金属":300,"電子部品":250,"回路基板":130,"ケーブル":160,"バッテリー":140,"ガラス":130,"強化布":110,"合成皮革":110,"精密機械部品":50,"駆動ユニット":30,"高性能電池":28,"電子制御部品":25,"センサーユニット":12,"強化素材":10}),
    10:Object.freeze({"木材":2400,"鉄くず":1600,"ボルト":400,"ネジ":400,"高品質金属":500,"加工金属":550,"電子部品":500,"回路基板":300,"ケーブル":350,"バッテリー":300,"ガラス":300,"強化布":250,"合成皮革":250,"精密機械部品":150,"駆動ユニット":90,"高性能電池":90,"電子制御部品":80,"センサーユニット":50,"光学ユニット":20,"化学試薬セット":30,"合成補強材":50,"強化素材":25})
  });

  const TYPES={
    field:{
      name:"畑",
      icon:"🌱",
      desc:"作物を育てるための区画",
      cost:{"木材":2}
    },
    tree:{
      name:"木",
      icon:"🌳",
      desc:"苗木を育て、探索3回終了後に木材を収穫できる",
      cost:{"木の苗":1}
    },
    flower:{
      name:"花",
      icon:"🌷",
      desc:"拠点を彩る花壇",
      cost:{"木材":1}
    },
    pond:{
      name:"池",
      icon:"💧",
      desc:"水辺の生き物が暮らせる池",
      cost:{"木材":5}
    },
    bed:{
      name:"ベッド",
      icon:"🛏️",
      desc:"寝ると1日進む",
      cost:{"木材":5,"布":2}
    },
    sprinkler_basic:{
      name:"基本スプリンクラー",
      icon:"💦",
      desc:"上下左右に隣接する畑へ毎日、自動で水やりする",
      cost:{"木材":10,"鉄くず":4,"ボルト":2}
    },
    sprinkler_advanced:{
      name:"高品質スプリンクラー",
      icon:"🚿",
      desc:"周囲8マスの畑へ毎日、自動で水やりする",
      cost:{"加工金属":4,"高性能電池":1,"電子部品":2}
    },
    greenhouse:{
      name:"温室",
      icon:"🏡",
      desc:"5×5範囲内の畑を季節制限から保護する",
      cost:{"木材":30,"ガラス":12,"加工金属":8}
    },
    seed_maker:{
      name:"種製造機",
      icon:"🌾",
      desc:"農産物1個から対応する種を1～3個作る",
      cost:{"木材":10,"ガラス":2,"電子部品":2},
      farmMachine:true
    },
    preserving_jar:{
      name:"保存ジャー",
      icon:"🫙",
      desc:"農産物を保存食へ加工する（3日）",
      cost:{"木材":10,"ガラス":3,"ボルト":2},
      farmMachine:true
    },
    flour_mill:{
      name:"製粉機",
      icon:"⚙️",
      desc:"小麦・トウモロコシを粉類へ加工する（1日）",
      cost:{"木材":15,"鉄くず":4,"ボルト":4},
      farmMachine:true
    },
    fruit_cherry:{
      name:"サクランボの木",icon:"🍒",
      desc:"苗木を植える。成熟後、春に結実する",
      cost:{"サクランボの苗木":1},fruitTree:true
    },
    fruit_orange:{
      name:"オレンジの木",icon:"🍊",
      desc:"苗木を植える。成熟後、夏に結実する",
      cost:{"オレンジの苗木":1},fruitTree:true
    },
    fruit_peach:{
      name:"モモの木",icon:"🍑",
      desc:"苗木を植える。成熟後、夏に結実する",
      cost:{"モモの苗木":1},fruitTree:true
    },
    fruit_apple:{
      name:"リンゴの木",icon:"🍎",
      desc:"苗木を植える。成熟後、秋に結実する",
      cost:{"リンゴの苗木":1},fruitTree:true
    },
    fruit_pomegranate:{
      name:"ザクロの木",icon:"🔴",
      desc:"苗木を植える。成熟後、秋に結実する",
      cost:{"ザクロの苗木":1},fruitTree:true
    },
    fruit_apricot:{
      name:"アプリコットの木",icon:"🟠",
      desc:"苗木を植える。成熟後、春に結実する",
      cost:{"アプリコットの苗木":1},fruitTree:true
    },
    fruit_banana:{
      name:"バナナの木",icon:"🍌",
      desc:"苗木を植える。成熟後、夏に結実する",
      cost:{"バナナの苗木":1},fruitTree:true
    },
    fruit_mango:{
      name:"マンゴーの木",icon:"🥭",
      desc:"苗木を植える。成熟後、夏に結実する",
      cost:{"マンゴーの苗木":1},fruitTree:true
    },
    fruit_lemon:{
      name:"レモンの木",icon:"🍋",
      desc:"苗木を植える。成熟後、夏に結実する",
      cost:{"レモンの苗木":1},fruitTree:true
    }
  };

  const REQUIRED_CROP_EXPEDITIONS=3;
  const REQUIRED_TREE_EXPEDITIONS=3;
  const TREE_WOOD_YIELD=3;
  const LEGACY_SEED_NAME="野菜の種";
  function makeCrop(label,seedName,icon,seasons,days,regrowDays,baseValue,size){
    return Object.freeze({
      label,
      seedName,
      seedIcon:icon,
      icon,
      harvestName:label,
      seasons:Object.freeze(seasons.slice()),
      requiredExpeditions:days,
      requiredDays:days,
      regrowDays:regrowDays||0,
      baseValue,
      healValue:15,
      harvestItem:Object.freeze({
        name:label,
        kind:"heal",
        value:15,
        foodRestore:25,
        waterRestore:0,
        weight:.25,
        slots:1,
        gridW:size?size[0]:1,
        gridH:size?size[1]:1
      })
    });
  }

  const FARM_SEASONS=Object.freeze(["春","夏","秋","冬"]);

  const CROP=Object.freeze({
    wheat:makeCrop("小麦","小麦の種","🌾",["夏","秋"],4,0,10,[1,2]),
    carrot:makeCrop("ニンジン","ニンジンの種","🥕",["春"],3,0,15,[1,2]),
    potato:makeCrop("ジャガイモ","ジャガイモの種","🥔",["春"],6,0,15),
    tomato:makeCrop("トマト","トマトの種","🍅",["夏"],11,4,20),
    corn:makeCrop("トウモロコシ","トウモロコシの種","🌽",["夏","秋"],14,4,20,[1,2]),
    strawberry:makeCrop("イチゴ","イチゴの種","🍓",["春"],8,3,25),
    cabbage:makeCrop("キャベツ","キャベツの種","🥬",["春"],6,0,20),
    melon:makeCrop("メロン","メロンの種","🍈",["夏"],12,0,35,[2,2]),
    blueberry:makeCrop("ブルーベリー","ブルーベリーの種","🫐",["夏"],9,3,25),
    pumpkin:makeCrop("カボチャ","カボチャの種","🎃",["秋"],13,0,40,[2,2]),
    eggplant:makeCrop("ナス","ナスの種","🍆",["秋"],8,4,30,[1,2]),
    cranberry:makeCrop("クランベリー","クランベリーの種","🫐",["秋"],10,3,30),
    bluejazz:makeCrop("ブルージャズ","ブルージャズの種","💠",["春"],7,0,8),
    cauliflower:makeCrop("カリフラワー","カリフラワーの種","☁️",["春"],12,0,22,[2,1]),
    coffeebean:makeCrop("コーヒー豆","コーヒーの種","☕",["春","夏"],10,2,8),
    garlic:makeCrop("ニンニク","ニンニクの種","🧄",["春"],4,0,8),
    greenbean:makeCrop("サヤエンドウ","サヤエンドウの種","🫛",["春"],10,3,8),
    kale:makeCrop("ケール","ケールの種","🥬",["春"],6,0,14,[2,1]),
    parsnip:makeCrop("パースニップ","パースニップの種","🥖",["春"],4,0,8,[1,2]),
    rhubarb:makeCrop("ルバーブ","ルバーブの種","🍡",["春"],13,0,28,[1,2]),
    tulip:makeCrop("チューリップ","チューリップの種","🌷",["春"],6,0,8),
    unmilledrice:makeCrop("玄米","玄米の種","🍚",["春"],8,0,8,[2,1]),
    hops:makeCrop("ホップ","ホップの種","🍀",["夏"],11,1,8),
    hotpepper:makeCrop("トウガラシ","トウガラシの種","🌶️",["夏"],5,3,8),
    poppy:makeCrop("ポピー","ポピーの種","🌺",["夏"],7,0,18),
    radish:makeCrop("ラディッシュ","ラディッシュの種","🔴",["夏"],6,0,11),
    redcabbage:makeCrop("赤キャベツ","赤キャベツの種","🟣",["夏"],9,0,32,[2,1]),
    starfruit:makeCrop("スターフルーツ","スターフルーツの種","⭐",["夏"],13,0,60),
    summerspangle:makeCrop("サマースパングル","サマースパングルの種","🌼",["夏"],8,0,11),
    summersquash:makeCrop("サマースクワッシュ","サマースクワッシュの種","🥒",["夏"],6,3,8),
    sunflower:makeCrop("ヒマワリ","ヒマワリの種","🌻",["夏","秋"],8,0,10,[1,2]),
    amaranth:makeCrop("アマランサス","アマランサスの種","🌸",["秋"],7,0,19,[1,2]),
    artichoke:makeCrop("アーティチョーク","アーティチョークの種","🫒",["秋"],8,0,20),
    beet:makeCrop("ビーツ","ビーツの種","🍒",["秋"],6,0,12),
    bokchoy:makeCrop("チンゲンサイ","チンゲンサイの種","🌱",["秋"],4,0,10,[2,1]),
    broccoli:makeCrop("ブロッコリー","ブロッコリーの種","🥦",["秋"],8,4,9),
    fairyrose:makeCrop("フェアリーローズ","フェアリーローズの種","🌹",["秋"],12,0,36),
    grape:makeCrop("ブドウ","ブドウの種","🍇",["秋"],10,3,10),
    yam:makeCrop("サツマイモ","サツマイモの種","🍠",["秋"],10,0,20),
    powdermelon:makeCrop("パウダーメロン","パウダーメロンの種","❄️",["冬"],7,0,8),
    ancientfruit:makeCrop("古代のフルーツ","古代の種","🔮",["春","夏","秋"],28,7,60),
    cactusfruit:makeCrop("サボテンフルーツ","サボテンの種","🌵",["夏","秋"],12,3,9),
    pineapple:makeCrop("パイナップル","パイナップルの種","🍍",["夏"],14,7,38,[1,2]),
    sweetgemberry:makeCrop("スイートジェムベリー","スイートジェムベリーの種","💎",["秋"],24,0,60),
    taroroot:makeCrop("タロイモの根","タロイモの根の種","🌱",["夏"],10,0,12),
    tealeaves:makeCrop("茶葉","茶の種","🍵",["春","夏","秋"],20,1,8),
    daikon:makeCrop("大根","大根の種","🧊",["冬"],7,0,20,[1,2]),
    hakusai:makeCrop("白菜","白菜の種","🥗",["冬"],10,0,25),
    spinach:makeCrop("ほうれん草","ほうれん草の種","🌿",["冬"],5,3,20),
    negi:makeCrop("ネギ","ネギの種","🎍",["冬"],6,4,18),
  });

  const FRUIT_TREES=Object.freeze({
    cherry:Object.freeze({
      name:"サクランボの木",icon:"🍒",
      fruitName:"サクランボ",harvestName:"サクランボ",saplingName:"サクランボの苗木",
      saplingBaseValue:50,season:"春",growthDays:28,baseValue:25,
      harvestItem:Object.freeze({
        name:"サクランボ",kind:"heal",value:15,
        foodRestore:25,waterRestore:0,weight:.25,
        slots:1,gridW:1,gridH:1,farmBaseValue:25
      })
    }),
    orange:Object.freeze({
      name:"オレンジの木",icon:"🍊",
      fruitName:"オレンジ",harvestName:"オレンジ",saplingName:"オレンジの苗木",
      saplingBaseValue:50,season:"夏",growthDays:28,baseValue:25,
      harvestItem:Object.freeze({
        name:"オレンジ",kind:"heal",value:15,
        foodRestore:25,waterRestore:0,weight:.25,
        slots:1,gridW:1,gridH:1,farmBaseValue:25
      })
    }),
    peach:Object.freeze({
      name:"モモの木",icon:"🍑",
      fruitName:"モモ",harvestName:"モモ",saplingName:"モモの苗木",
      saplingBaseValue:50,season:"夏",growthDays:28,baseValue:25,
      harvestItem:Object.freeze({
        name:"モモ",kind:"heal",value:15,
        foodRestore:25,waterRestore:0,weight:.25,
        slots:1,gridW:1,gridH:1,farmBaseValue:25
      })
    }),
    apple:Object.freeze({
      name:"リンゴの木",icon:"🍎",
      fruitName:"リンゴ",harvestName:"リンゴ",saplingName:"リンゴの苗木",
      saplingBaseValue:50,season:"秋",growthDays:28,baseValue:30,
      harvestItem:Object.freeze({
        name:"リンゴ",kind:"heal",value:15,
        foodRestore:25,waterRestore:0,weight:.25,
        slots:1,gridW:1,gridH:1,farmBaseValue:30
      })
    }),
    pomegranate:Object.freeze({
      name:"ザクロの木",icon:"🔴",
      fruitName:"ザクロ",harvestName:"ザクロ",saplingName:"ザクロの苗木",
      saplingBaseValue:50,season:"秋",growthDays:28,baseValue:30,
      harvestItem:Object.freeze({
        name:"ザクロ",kind:"heal",value:15,
        foodRestore:25,waterRestore:0,weight:.25,
        slots:1,gridW:1,gridH:1,farmBaseValue:30
      })
    }),
    apricot:Object.freeze({
      name:"アプリコットの木",icon:"🟠",
      fruitName:"アプリコット",harvestName:"アプリコット",saplingName:"アプリコットの苗木",
      saplingBaseValue:50,season:"春",growthDays:28,baseValue:20,
      harvestItem:Object.freeze({
        name:"アプリコット",kind:"heal",value:15,
        foodRestore:25,waterRestore:0,weight:.25,
        slots:1,gridW:1,gridH:1,farmBaseValue:20
      })
    }),
    banana:Object.freeze({
      name:"バナナの木",icon:"🍌",
      fruitName:"バナナ",harvestName:"バナナ",saplingName:"バナナの苗木",
      saplingBaseValue:50,season:"夏",growthDays:28,baseValue:30,
      harvestItem:Object.freeze({
        name:"バナナ",kind:"heal",value:15,
        foodRestore:25,waterRestore:0,weight:.25,
        slots:1,gridW:1,gridH:2,farmBaseValue:30
      })
    }),
    mango:Object.freeze({
      name:"マンゴーの木",icon:"🥭",
      fruitName:"マンゴー",harvestName:"マンゴー",saplingName:"マンゴーの苗木",
      saplingBaseValue:50,season:"夏",growthDays:28,baseValue:28,
      harvestItem:Object.freeze({
        name:"マンゴー",kind:"heal",value:15,
        foodRestore:25,waterRestore:0,weight:.25,
        slots:1,gridW:1,gridH:1,farmBaseValue:28
      })
    }),
    lemon:Object.freeze({
      name:"レモンの木",icon:"🍋",
      fruitName:"レモン",harvestName:"レモン",saplingName:"レモンの苗木",
      saplingBaseValue:50,season:"夏",growthDays:28,baseValue:25,
      harvestItem:Object.freeze({
        name:"レモン",kind:"heal",value:15,
        foodRestore:25,waterRestore:0,weight:.25,
        slots:1,gridW:1,gridH:1,farmBaseValue:25
      })
    }),
  });

  const FERTILIZER_TYPES=Object.freeze({
    none:Object.freeze({
      label:"肥料なし",
      itemName:null,
      icon:"🌱",
      effect:"通常の成長・品質"
    }),
    growth:Object.freeze({
      label:"成長肥料",
      itemName:"成長肥料",
      icon:"⚡",
      effect:"初回収穫まで1日短縮"
    }),
    quality:Object.freeze({
      label:"品質肥料",
      itemName:"品質肥料",
      icon:"✨",
      effect:"銀・金品質の確率上昇"
    })
  });

  const PRESERVED_FOOD_NAMES=Object.freeze({
    "小麦":"保存小麦",
    "ニンジン":"保存ニンジン",
    "ジャガイモ":"保存ジャガイモ",
    "トマト":"トマトの保存食",
    "トウモロコシ":"保存トウモロコシ",
    "イチゴ":"イチゴジャム",
    "キャベツ":"保存キャベツ",
    "メロン":"メロンの保存食",
    "ブルーベリー":"ブルーベリージャム",
    "カボチャ":"カボチャの保存食",
    "ナス":"ナスの保存食",
    "クランベリー":"クランベリージャム",
    "ブルージャズ":"保存ブルージャズ",
    "カリフラワー":"保存カリフラワー",
    "コーヒー豆":"保存コーヒー豆",
    "ニンニク":"保存ニンニク",
    "サヤエンドウ":"保存サヤエンドウ",
    "ケール":"保存ケール",
    "パースニップ":"保存パースニップ",
    "ルバーブ":"保存ルバーブ",
    "チューリップ":"保存チューリップ",
    "玄米":"保存玄米",
    "ホップ":"保存ホップ",
    "トウガラシ":"保存トウガラシ",
    "ポピー":"保存ポピー",
    "ラディッシュ":"保存ラディッシュ",
    "赤キャベツ":"保存赤キャベツ",
    "スターフルーツ":"スターフルーツジャム",
    "サマースパングル":"保存サマースパングル",
    "サマースクワッシュ":"保存サマースクワッシュ",
    "ヒマワリ":"保存ヒマワリ",
    "アマランサス":"保存アマランサス",
    "アーティチョーク":"保存アーティチョーク",
    "ビーツ":"保存ビーツ",
    "チンゲンサイ":"保存チンゲンサイ",
    "ブロッコリー":"保存ブロッコリー",
    "フェアリーローズ":"保存フェアリーローズ",
    "ブドウ":"ブドウジャム",
    "サツマイモ":"保存サツマイモ",
    "パウダーメロン":"パウダーメロンの保存食",
    "古代のフルーツ":"古代のフルーツジャム",
    "サボテンフルーツ":"サボテンフルーツジャム",
    "パイナップル":"パイナップルジャム",
    "スイートジェムベリー":"スイートジェムベリージャム",
    "タロイモの根":"保存タロイモの根",
    "茶葉":"保存茶葉",
    "大根":"保存大根",
    "白菜":"保存白菜",
    "ほうれん草":"保存ほうれん草",
    "ネギ":"保存ネギ"
  });

  const FARM_MACHINE_DAYS=Object.freeze({
    seed_maker:1,
    preserving_jar:3,
    flour_mill:1
  });

  const FACILITY_ICONS=Object.freeze({
    storage:"📦",
    shop:"🛒",
    workbench:"🛠️",
    workshop:"⚒️",
    maintenance:"🔧",
    medical:"🩺",
    research:"🔬",
    kitchen:"🍳"
  });

  // 拠点グリッドはアイコンだけで判別する（2026-12-07 きりあ）。
  // 施設・農機・温室はドット絵アイコン（assets/items/svg/icon/）を
  // 使い、絵文字はフォールバックに回す。錬金台・訓練場は
  // FACILITY_ICONS に無く 🏠 に化けていたため、ここで全施設を
  // 個別アイコンに揃える。
  const FACILITY_PIXEL_ICONS=Object.freeze({
    storage:"fac_storage",
    shop:"fac_shop",
    workbench:"fac_workbench",
    workshop:"fac_workshop",
    maintenance:"fac_maintenance",
    medical:"fac_medical",
    research:"fac_research",
    kitchen:"fac_kitchen",
    alchemy:"fac_alchemy",
    training:"fac_training",
    seed_maker:"fac_seed_maker",
    preserving_jar:"fac_preserving_jar",
    flour_mill:"fac_flour_mill",
    greenhouse:"fac_greenhouse"
  });

  function facilityPixelIcon(key){
    const icon=FACILITY_PIXEL_ICONS[key];
    return icon
      ? `<img class="gardenFacilityIcon" src="assets/items/svg/icon/${icon}.svg" alt="" draggable="false">`
      : null;
  }

  let selectedType="field";
  let selectedFacilityKey=null;
  let selectedFacilityId=null;
  let selectedEmptyCell=null;
  let movingFacilityId=null;
  let pendingFacilityRemoveId=null;
  let selectedFieldId=null;
  let selectedTreeId=null;
  let selectedFarmMachineId=null;
  let selectedFruitTreeId=null;
  let selectedSeedName=null;
  let selectedFertilizerKey="none";
  let activeExpedition=false;

  function ensureBase(){
    const a=A();
    if(!a)return null;

    a.save.base=a.save.base||{
      level:1,
      xp:0,
      facilities:{}
    };

    const garden=a.save.base.garden;

    if(!garden || typeof garden!=="object"){
      a.save.base.garden={
        version:4,
        level:1,
        width:BASE_GARDEN_WIDTH,
        height:BASE_GARDEN_HEIGHT,
        objects:[]
      };
    }

    const g=a.save.base.garden;
    const savedLevel=Number(g.level??1);
    g.level=Number.isFinite(savedLevel)
      ? Math.min(MAX_GARDEN_LEVEL,Math.max(1,Math.trunc(savedLevel)))
      : 1;
    g.version=4;
    g.width=gardenWidth(g.level);
    g.height=gardenHeight(g.level);

    if(!Array.isArray(g.objects)){
      g.objects=[];
    }

    // Convert previous generic crop items/states without discarding saved progress.
    if(Array.isArray(a.save.stash)){
      for(let i=0;i<a.save.stash.length;i++){
        const item=a.save.stash[i];
        if(item===LEGACY_SEED_NAME){
          a.save.stash[i]={
            name:"小麦の種",kind:"material",amount:1,rarity:1,
            value:0,slots:1,gridW:1,gridH:1,weight:.1
          };
        }else if(item&&typeof item==="object"&&item.name===LEGACY_SEED_NAME&&item.kind==="material"){
          item.name="小麦の種";
          item.gridW=1;
          item.gridH=1;
          item.slots=1;
        }else if(item&&typeof item==="object"&&item.name==="収穫野菜"&&item.kind==="heal"){
          item.name="小麦";
          item.gridW=1;
          item.gridH=1;
          item.slots=1;
        }
      }
    }
    for(const field of g.objects){
      if(field?.type==="field"&&field.crop?.type==="vegetable"){
        field.crop.type="wheat";
      }
    }

    const completed=Number(g.completedExpeditions||0);
    g.completedExpeditions=Number.isFinite(completed)
      ? Math.max(0,Math.trunc(completed))
      : 0;

    // Existing crops are migrated in-place. Old mature crops stay harvestable.
    for(const field of g.objects){
      if(field?.type!=="field"||!field.crop)continue;
      const crop=field.crop;
      const definition=CROP[crop.type];
      if(!definition)continue;

      if(crop.growthDays===undefined||crop.growthDays===null||
         !Number.isFinite(Number(crop.growthDays))){
        const plantedAtRaw=Number(crop.plantedAtExpedition||0);
        const plantedAt=Number.isFinite(plantedAtRaw)
          ? Math.max(0,Math.trunc(plantedAtRaw))
          : g.completedExpeditions;
        const oldElapsed=Math.max(0,g.completedExpeditions-plantedAt);
        crop.growthDays=oldElapsed>=REQUIRED_CROP_EXPEDITIONS
          ? definition.requiredExpeditions
          : Math.min(definition.requiredExpeditions,oldElapsed);
      }

      if(!Number.isFinite(Number(crop.targetDays))||Number(crop.targetDays)<1){
        crop.targetDays=definition.requiredExpeditions;
      }
      crop.targetDays=Math.max(1,Math.trunc(Number(crop.targetDays)));
      crop.growthDays=Math.max(0,Math.trunc(Number(crop.growthDays)||0));

      if(crop.wateredOnDay===undefined)crop.wateredOnDay=-1;
      if(crop.wilted!==true)crop.wilted=false;

      if(crop.growthDays>=crop.targetDays&&!crop.produceQuality){
        crop.produceQuality="normal";
      }else if(
        crop.produceQuality&&
        !["normal","silver","gold"].includes(crop.produceQuality)
      ){
        crop.produceQuality="normal";
      }
    }

    // Existing decorative trees have no growth timestamp; start them from this count.
    for(const tree of g.objects){
      if(tree?.type!=="tree")continue;
      const plantedAt=Number(tree.plantedAtExpedition);
      tree.plantedAtExpedition=Number.isFinite(plantedAt)
        ? Math.max(0,Math.min(g.completedExpeditions,Math.trunc(plantedAt)))
        : g.completedExpeditions;
    }

    // Normalize fruit-tree state in the existing garden object store.
    for(const fruitTree of g.objects){
      if(fruitTree?.type!=="fruitTree")continue;
      const plantedAt=Number(fruitTree.plantedAtExpedition);
      fruitTree.plantedAtExpedition=Number.isFinite(plantedAt)
        ? Math.max(0,Math.min(g.completedExpeditions,Math.trunc(plantedAt)))
        : g.completedExpeditions;
      if(!Array.isArray(fruitTree.fruits))fruitTree.fruits=[];
      for(const fruit of fruitTree.fruits){
        if(!fruit||typeof fruit!=="object")continue;
        if(!["normal","silver","gold"].includes(fruit.produceQuality)){
          fruit.produceQuality="normal";
        }
      }
    }

    // Facilities are placed only when the player chooses an empty base-grid cell.
    delete g.pendingFacilityKeys;
    g.buildingSchemaVersion=1;

    return g;
  }

  function materialCount(name){
    return Number(window.EFRBaseCore?.materialCount?.(name)||0);
  }

  function objectAt(x,y){
    const g=ensureBase();

    return g?.objects?.find(o=>
      Number(o.x)===Number(x) &&
      Number(o.y)===Number(y)
    )||null;
  }

  function calendarAt(expeditionCount){
    const count=Math.max(0,Math.trunc(Number(expeditionCount)||0));
    const year=Math.floor(count/112)+1;
    const yearDay=count%112;
    const seasonIndex=Math.floor(yearDay/28);
    const day=yearDay%28+1;
    return {
      dayIndex:count,
      year,
      season:FARM_SEASONS[seasonIndex],
      seasonIndex,
      day,
      daysUntilSeasonChange:28-day,
      nextSeason:FARM_SEASONS[(seasonIndex+1)%FARM_SEASONS.length]
    };
  }

  // その日の世界の状態。日付から決定的に決まるため、両プレイヤーで一致し、
  // 予報として先の日も見られる。ボスの日はボス実装時にここへ足す。
  const DAY_STATES=Object.freeze([
    {id:"calm",label:"平穏",weight:34,hint:""},
    {id:"horde",label:"敵が多い日",weight:10,hint:"敵の数が多い"},
    {id:"quiet",label:"静かな日",weight:10,hint:"敵が少なく、探索も農場も安全"},
    {id:"treasure",label:"お宝の日",weight:8,hint:"コンテナからレアな物が出やすい"},
    {id:"longnight",label:"夜が長い日",weight:7,hint:"レイドの夜が長く、夜光石の狙い目"},
    {id:"harvest",label:"豊作の日",weight:7,hint:"水やりした作物がよく育ち、品質も上がりやすい"},
    {id:"toxic",label:"毒性汚染が活発",weight:6,hint:"毒性汚染区域が広く、ダメージも大きい"},
    {id:"energy",label:"エネルギー汚染が活発",weight:6,hint:"エネルギー汚染区域が広く、照準の散布も大きい"},
    {id:"bio",label:"生物汚染が活発",weight:6,hint:"生物汚染区域が広く、変異敵が多い。変異核の狙い目"},
    {id:"market",label:"市の日",weight:6,hint:"ショップ全品15%引き"},
    {id:"boss",label:"ボスの日",weight:5,hint:"強大なボスがどこかに現れる"}
  ]);

  function dayStateHash(dayIndex){
    let h=2166136261;
    const text="efr-day-state:"+Math.max(0,Math.trunc(Number(dayIndex)||0));
    for(let i=0;i<text.length;i++){
      h^=text.charCodeAt(i);
      h=Math.imul(h,16777619);
    }
    return h>>>0;
  }

  function dayStateAt(dayIndex){
    const total=DAY_STATES.reduce((sum,entry)=>sum+entry.weight,0);
    let r=dayStateHash(dayIndex)%total;
    for(const entry of DAY_STATES){
      r-=entry.weight;
      if(r<0)return {...entry};
    }
    return {...DAY_STATES[0]};
  }

  function dayState(offset=0){
    const g=ensureBase();
    return dayStateAt((g?.completedExpeditions||0)+offset);
  }

  // 天候は日状態とは別軸。日付から決定的に決まる。
  const WEATHERS=Object.freeze([
    {id:"clear",label:"晴れ",weight:55},
    {id:"rain",label:"雨",weight:20},
    {id:"fog",label:"霧",weight:13},
    {id:"storm",label:"嵐",weight:12}
  ]);

  function weatherAt(dayIndex){
    let h=2166136261;
    const text="efr-weather:"+Math.max(0,Math.trunc(Number(dayIndex)||0));
    for(let i=0;i<text.length;i++){
      h^=text.charCodeAt(i);
      h=Math.imul(h,16777619);
    }
    const total=WEATHERS.reduce((sum,entry)=>sum+entry.weight,0);
    let r=(h>>>0)%total;
    for(const entry of WEATHERS){
      r-=entry.weight;
      if(r<0)return {...entry};
    }
    return {...WEATHERS[0]};
  }

  function weather(offset=0){
    const g=ensureBase();
    return weatherAt((g?.completedExpeditions||0)+offset);
  }

  function calendar(){
    const g=ensureBase();
    return calendarAt(g?.completedExpeditions||0);
  }

  function plantingWindowDays(definition,date=calendar()){
    if(!definition||!date||!definition.seasons.includes(date.season))return 0;
    let available=Math.max(0,Math.trunc(Number(date.daysUntilSeasonChange)||0));
    for(let offset=1;offset<FARM_SEASONS.length;offset++){
      const nextSeason=FARM_SEASONS[(date.seasonIndex+offset)%FARM_SEASONS.length];
      if(!definition.seasons.includes(nextSeason))break;
      available+=28;
    }
    return available;
  }

  function targetGrowthDays(definition,fertilizerKey=selectedFertilizerKey){
    const required=Math.max(1,Math.trunc(Number(definition?.requiredExpeditions)||1));
    return Math.max(1,required-(fertilizerKey==="growth"?1:0));
  }

  function isFieldGreenhouseProtected(field,g=ensureBase()){
    if(!field||field.type!=="field"||!g)return false;
    return (Array.isArray(g.objects)?g.objects:[]).some(object=>
      object?.type==="greenhouse"&&
      Math.abs(Number(object.x)-Number(field.x))<=2&&
      Math.abs(Number(object.y)-Number(field.y))<=2
    );
  }

  function produceQualityLabel(value){
    return ({normal:"通常",silver:"銀",gold:"金"})[value]||"通常";
  }

  function rollProduceQuality(qualityBoosted=false){
    const roll=Math.random();
    if(qualityBoosted){
      if(roll<0.50)return "normal";
      if(roll<0.85)return "silver";
      return "gold";
    }
    if(roll<0.70)return "normal";
    if(roll<0.92)return "silver";
    return "gold";
  }

  function fieldProgress(field,g=ensureBase()){
    const crop=field?.crop;
    if(!crop){
      return {
        planted:false,
        ready:false,
        wilted:false,
        wateredToday:false,
        remaining:REQUIRED_CROP_EXPEDITIONS,
        elapsed:0
      };
    }

    const definition=CROP[crop.type];
    if(!definition){
      return {
        planted:true,
        ready:false,
        wilted:crop.wilted===true,
        unsupported:true,
        wateredToday:false,
        remaining:0,
        elapsed:0
      };
    }

    const current=Math.max(0,Math.trunc(Number(g?.completedExpeditions||0)));
    const target=Math.max(
      1,
      Math.trunc(Number(crop.targetDays||definition.requiredExpeditions))
    );
    const growth=Math.max(0,Math.trunc(Number(crop.growthDays)||0));
    const remaining=Math.max(0,target-growth);
    const wilted=crop.wilted===true;

    return {
      planted:true,
      ready:!wilted&&remaining===0,
      wilted,
      remaining,
      elapsed:growth,
      growthDays:growth,
      targetDays:target,
      wateredToday:Number(crop.wateredOnDay)===current,
      produceQuality:crop.produceQuality||null,
      definition
    };
  }

  function treeProgress(tree,g=ensureBase()){
    if(!tree||tree.type!=="tree"){
      return {planted:false,ready:false,remaining:REQUIRED_TREE_EXPEDITIONS,elapsed:0};
    }

    const current=Math.max(0,Math.trunc(Number(g?.completedExpeditions||0)));
    const rawPlantedAt=Number(tree.plantedAtExpedition);
    const plantedAt=Number.isFinite(rawPlantedAt)
      ? Math.max(0,Math.trunc(rawPlantedAt))
      : current;
    const elapsed=Math.max(0,current-plantedAt);
    const remaining=Math.max(0,REQUIRED_TREE_EXPEDITIONS-elapsed);

    return {planted:true,ready:remaining===0,remaining,elapsed};
  }

  function fruitTreeProgress(tree,g=ensureBase(),completedCount=null){
    const definition=FRUIT_TREES[tree?.fruitTreeType];
    if(!tree||tree.type!=="fruitTree"||!definition){
      return {planted:false,ready:false,remaining:28,elapsed:0,fruitCount:0};
    }

    const rawCurrent=completedCount===null||completedCount===undefined
      ? Number(g?.completedExpeditions||0)
      : Number(completedCount);
    const current=Math.max(
      0,Math.trunc(Number.isFinite(rawCurrent)?rawCurrent:0)
    );
    const rawPlantedAt=Number(tree.plantedAtExpedition);
    const plantedAt=Number.isFinite(rawPlantedAt)
      ? Math.max(0,Math.trunc(rawPlantedAt))
      : current;
    const elapsed=Math.max(0,current-plantedAt);
    const remaining=Math.max(0,definition.growthDays-elapsed);

    return {
      planted:true,ready:remaining===0,remaining,elapsed,
      fruitCount:Array.isArray(tree.fruits)?tree.fruits.length:0,
      season:definition.season,fruitName:definition.fruitName,definition
    };
  }

  function advanceFruitTrees(g,farmDay){
    const date=calendarAt(farmDay);
    const completedThroughThisDay=farmDay+1;

    for(const tree of (g?.objects||[])){
      if(tree?.type!=="fruitTree")continue;
      const definition=FRUIT_TREES[tree.fruitTreeType];
      if(!definition)continue;
      if(!Array.isArray(tree.fruits))tree.fruits=[];
      if(tree.fruits.length>=7)continue;
      if(date.season!==definition.season)continue;

      // Day 28 is mature when that agricultural day finishes, not one day later.
      if(!fruitTreeProgress(tree,g,completedThroughThisDay).ready)continue;

      tree.fruits.push({
        name:definition.fruitName,
        produceQuality:rollProduceQuality(false)
      });
    }
  }

  function farmMachineInputNames(machineType){
    if(machineType==="flour_mill")return ["小麦","トウモロコシ"];
    if(machineType==="seed_maker"||machineType==="preserving_jar"){
      return Object.values(CROP).map(crop=>crop.harvestName);
    }
    return [];
  }

  function farmMachineById(id,g=ensureBase()){
    return (g?.objects||[]).find(object=>
      object?.type==="farmMachine"&&String(object.id)===String(id)
    )||null;
  }

  function selectFarmMachine(x,y){
    const machine=objectAt(x,y);
    if(!machine||machine.type!=="farmMachine")return false;

    selectedFruitTreeId=null;
    selectedFarmMachineId=machine.id;
    selectedFieldId=null;
    selectedTreeId=null;
    selectedFacilityId=null;
    selectedFacilityKey=null;
    selectedType=null;
    movingFacilityId=null;
    pendingFacilityRemoveId=null;

    window.EFRHub?.render?.();
    return true;
  }

  function startFarmMachine(machineId,inputName){
    const a=A();
    const g=ensureBase();
    const machine=farmMachineById(machineId,g);
    const name=String(inputName||"");

    if(!a||!g||!machine)return false;
    if(machine.processing||machine.outputItem){
      a.logMessage?.("処理中または未回収の完成品があるため投入できません");
      return false;
    }
    if(!farmMachineInputNames(machine.machineType).includes(name)){
      a.logMessage?.("この設備では加工できない素材です");
      return false;
    }

    const stash=Array.isArray(a.save.stash)?a.save.stash:[];
    const inputItem=stash.slice().reverse().find(item=>
      (typeof item==="string"?item:item?.name)===name
    );
    if(!inputItem||materialCount(name)<1){
      a.logMessage?.(name+"が倉庫にありません");
      return false;
    }

    const inputQuality=
      typeof inputItem==="object"&&
      ["normal","silver","gold"].includes(inputItem.produceQuality)
        ? inputItem.produceQuality
        : "normal";

    if(!window.EFRBaseCore?.consumeMaterials?.({[name]:1})){
      a.logMessage?.("投入素材の一括消費に失敗しました");
      return false;
    }

    machine.processing={
      inputName:name,
      inputQuality,
      remainingDays:FARM_MACHINE_DAYS[machine.machineType]||1
    };
    selectedFarmMachineId=machine.id;
    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    a.logMessage?.(TYPES[machine.machineType].name+"の加工を開始しました");
    return true;
  }

  function buildFarmMachineOutput(machine){
    const process=machine?.processing;
    if(!process)return null;

    const crop=Object.values(CROP).find(definition=>
      definition.harvestName===process.inputName
    );
    const inputQuality=
      ["normal","silver","gold"].includes(process.inputQuality)
        ? process.inputQuality
        : "normal";

    if(machine.machineType==="seed_maker"&&crop){
      const roll=Math.random();
      const amount=roll<0.30?1:roll<0.80?2:3;
      return {
        name:crop.seedName,
        kind:"material",
        amount,
        rarity:1,
        value:0,
        slots:1,
        gridW:1,
        gridH:1,
        weight:.1
      };
    }

    if(machine.machineType==="preserving_jar"&&crop){
      const outputName=PRESERVED_FOOD_NAMES[crop.harvestName];
      if(!outputName)return null;
      return {
        name:outputName,
        kind:"heal",
        amount:1,
        value:15,
        foodRestore:40,
        waterRestore:0,
        slots:1,
        gridW:1,
        gridH:1,
        weight:.25,
        produceQuality:inputQuality,
        farmBaseValue:Math.max(1,Number(crop.baseValue)||1)*2
      };
    }

    if(machine.machineType==="flour_mill"&&process.inputName==="小麦"){
      return {
        name:"小麦粉",kind:"material",amount:1,rarity:1,
        slots:1,gridW:1,gridH:1,weight:.2
      };
    }
    if(machine.machineType==="flour_mill"&&process.inputName==="トウモロコシ"){
      return {
        name:"コーンミール",kind:"material",amount:1,rarity:1,
        slots:1,gridW:1,gridH:1,weight:.2
      };
    }
    return null;
  }

  function advanceFarmMachines(g){
    for(const machine of (g?.objects||[])){
      if(machine?.type!=="farmMachine"||!machine.processing)continue;

      machine.processing.remainingDays=Math.max(
        0,
        Math.trunc(Number(machine.processing.remainingDays)||1)-1
      );
      if(machine.processing.remainingDays>0)continue;

      const output=buildFarmMachineOutput(machine);
      if(!output){
        machine.processing.remainingDays=1;
        A()?.logMessage?.("加工結果を確定できないため、投入状態を保持しました");
        continue;
      }

      machine.outputItem=output;
      delete machine.processing;
      A()?.logMessage?.(
        TYPES[machine.machineType].name+
        "の加工が完了しました。完成品を回収してください"
      );
    }
  }

  function collectFarmMachine(machineId){
    const a=A();
    const g=ensureBase();
    const machine=farmMachineById(machineId,g);
    if(!a||!g||!machine?.outputItem)return false;

    if(!window.EFRBaseCore?.addStashItem?.(
      machine.outputItem,
      {allOrNothing:true,silent:true}
    )){
      a.logMessage?.("倉庫に空きがありません。完成品は設備内に保持されています");
      return false;
    }

    const outputName=machine.outputItem.name;
    const outputAmount=Math.max(1,Math.floor(Number(machine.outputItem.amount)||1));
    delete machine.outputItem;
    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    a.logMessage?.(outputName+"×"+outputAmount+"を倉庫へ回収しました");
    return true;
  }

  function beginExpedition(){
    activeExpedition=true;
    return true;
  }

  function applySprinklerWatering(g,farmDay){
    const sprinklers=(g?.objects||[]).filter(object=>
      object?.type==="sprinkler_basic"||
      object?.type==="sprinkler_advanced"
    );
    if(!sprinklers.length)return;

    for(const field of g.objects){
      if(field?.type!=="field"||!field.crop)continue;
      const crop=field.crop;
      const definition=CROP[crop.type];
      if(!definition||crop.wilted===true)continue;

      const target=Math.max(
        1,
        Math.trunc(Number(crop.targetDays||definition.requiredExpeditions))
      );
      const growth=Math.max(0,Math.trunc(Number(crop.growthDays)||0));
      if(growth>=target||Number(crop.wateredOnDay)===farmDay)continue;

      const covered=sprinklers.some(sprinkler=>{
        const dx=Math.abs(Number(sprinkler.x)-Number(field.x));
        const dy=Math.abs(Number(sprinkler.y)-Number(field.y));
        if(sprinkler.type==="sprinkler_basic")return dx+dy===1;
        return dx<=1&&dy<=1&&dx+dy>0;
      });
      if(covered)crop.wateredOnDay=farmDay;
    }
  }

  function onRaidFinished(success){
    if(!activeExpedition)return false;
    activeExpedition=false;
    return advanceFarmDay();
  }

  function sleep(){
    if(activeExpedition)return false;
    const a=A();
    const g=ensureBase();
    if(!a||!g)return false;
    if(!g.objects.some(object=>object?.type==="bed")){
      a.logMessage?.("ベッドが配置されていません");
      return false;
    }
    if(!advanceFarmDay())return false;
    const cal=calendar();
    a.logMessage?.("寝て1日が過ぎた（"+cal.year+"年目・"+cal.season+" "+cal.day+"日目）");
    return true;
  }

  function advanceFarmDay(){
    const a=A();
    const g=ensureBase();
    if(!a||!g)return false;

    const farmDay=g.completedExpeditions;
    const previousCalendar=calendarAt(farmDay);

    // Sprinklers set today's watering state before the single growth pass.
    applySprinklerWatering(g,farmDay);

    // Progress only crops watered for this agricultural day.
    for(const field of g.objects){
      if(field?.type!=="field"||!field.crop)continue;
      const crop=field.crop;
      const definition=CROP[crop.type];
      if(!definition||crop.wilted===true)continue;

      const target=Math.max(
        1,
        Math.trunc(Number(crop.targetDays||definition.requiredExpeditions))
      );
      const growth=Math.max(0,Math.trunc(Number(crop.growthDays)||0));
      if(growth>=target)continue;
      if(Number(crop.wateredOnDay)!==farmDay)continue;

      const harvestBonus=dayStateAt(farmDay).id==="harvest"?1:0;
      crop.growthDays=Math.min(target,growth+1+harvestBonus);
      if(crop.growthDays>=target&&!crop.produceQuality){
        crop.produceQuality=rollProduceQuality(
          crop.appliedFertilizer==="quality"||harvestBonus>0
        );
      }
    }

    // Farm machines and fruit trees share the existing agricultural clock.
    advanceFarmMachines(g);
    advanceFruitTrees(g,farmDay);

    // The current day is processed first; the calendar advances afterward.
    g.completedExpeditions=farmDay+1;
    const nextCalendar=calendarAt(g.completedExpeditions);

    if(nextCalendar.season!==previousCalendar.season){
      for(const field of g.objects){
        if(field?.type!=="field"||!field.crop)continue;
        const crop=field.crop;
        const definition=CROP[crop.type];
        if(!definition||crop.wilted===true)continue;
        if((!definition.seasons.includes(previousCalendar.season)||!definition.seasons.includes(nextCalendar.season))&&!isFieldGreenhouseProtected(field,g)){
          crop.wilted=true;
        }
      }
    }

    a.persist?.();
    window.EFRHub?.render?.();
    return true;
  }

  function selectField(x,y){
    const field=objectAt(x,y);
    if(!field||field.type!=="field")return false;
    selectedFruitTreeId=null;
    selectedFieldId=field.id;
    selectedTreeId=null;
    selectedFarmMachineId=null;
    selectedFacilityId=null;
    selectedFacilityKey=null;
    movingFacilityId=null;
    pendingFacilityRemoveId=null;
    window.EFRHub?.render?.();
    return true;
  }

  function selectTree(x,y){
    const tree=objectAt(x,y);
    if(!tree||tree.type!=="tree")return false;
    selectedFruitTreeId=null;
    selectedTreeId=tree.id;
    selectedFarmMachineId=null;
    selectedFieldId=null;
    selectedFacilityId=null;
    selectedFacilityKey=null;
    movingFacilityId=null;
    pendingFacilityRemoveId=null;
    window.EFRHub?.render?.();
    return true;
  }

  function selectFruitTree(x,y){
    const tree=objectAt(x,y);
    if(!tree||tree.type!=="fruitTree"||!FRUIT_TREES[tree.fruitTreeType]){
      return false;
    }
    selectedFruitTreeId=tree.id;
    selectedType=null;
    selectedFieldId=null;
    selectedTreeId=null;
    selectedFarmMachineId=null;
    selectedFacilityId=null;
    selectedFacilityKey=null;
    movingFacilityId=null;
    pendingFacilityRemoveId=null;
    window.EFRHub?.render?.();
    return true;
  }

  function seedCrop(name){
    return Object.entries(CROP)
      .find(([,definition])=>definition.seedName===String(name||""))||null;
  }

  function selectSeed(name){
    const entry=seedCrop(name);
    if(!entry){
      A()?.logMessage?.("種を選択してください");
      return false;
    }
    const definition=entry[1];
    if(materialCount(definition.seedName)<1){
      A()?.logMessage?.("種の所持数がありません");
      return false;
    }
    const today=calendar();
    const garden=ensureBase();
    const selectedField=garden?.objects?.find(field=>
      field?.type==="field"&&field.id===selectedFieldId
    )||null;
    const greenhouseProtected=isFieldGreenhouseProtected(selectedField,garden);
    if(!greenhouseProtected&&!definition.seasons.includes(today.season)){
      A()?.logMessage?.("現在の季節には"+definition.label+"を植えられません");
      return false;
    }
    if(!greenhouseProtected&&targetGrowthDays(definition)>plantingWindowDays(definition,today)){
      A()?.logMessage?.(definition.label+"は季節終了までに成熟できないため、今は植えられません");
      return false;
    }
    selectedSeedName=definition.seedName;
    window.EFRHub?.render?.();
    return true;
  }

  function canPlantSeed(name=selectedSeedName,fieldOverride=null){
    const entry=seedCrop(name);
    if(!entry)return false;
    const definition=entry[1];
    const today=calendar();
    const garden=ensureBase();
    const field=fieldOverride||garden?.objects?.find(object=>
      object?.type==="field"&&object.id===selectedFieldId
    )||null;
    const greenhouseProtected=isFieldGreenhouseProtected(field,garden);
    return materialCount(definition.seedName)>=1&&
      (greenhouseProtected||definition.seasons.includes(today.season))&&
      (greenhouseProtected||targetGrowthDays(definition)<=plantingWindowDays(definition,today));
  }

  function selectFertilizer(key){
    const fertilizerKey=String(key||"");
    const definition=FERTILIZER_TYPES[fertilizerKey];
    if(!definition){
      A()?.logMessage?.("肥料の種類が不正です");
      return false;
    }
    if(definition.itemName&&materialCount(definition.itemName)<1){
      A()?.logMessage?.(definition.itemName+"がありません");
      return false;
    }
    selectedFertilizerKey=fertilizerKey;
    window.EFRHub?.render?.();
    return true;
  }

  function canStoreHarvest(field){
    const definition=CROP[field?.crop?.type];
    const produceQuality=field?.crop?.produceQuality||"normal";
    return !!definition&&!!window.EFRBaseCore?.canAddStashItems?.([
      {...definition.harvestItem,amount:1,produceQuality}
    ]);
  }

  function treeWoodItem(){
    return {
      name:"木材",
      kind:"material",
      amount:TREE_WOOD_YIELD,
      rarity:1,
      value:0,
      slots:1,
      gridW:1,
      gridH:3,
      weight:1
    };
  }

  function canStoreTree(){
    return !!window.EFRBaseCore?.canAddStashItems?.([treeWoodItem()]);
  }

  function waterField(x,y){
    const a=A();
    const g=ensureBase();
    const field=objectAt(x,y);
    if(!a||!g||!field||field.type!=="field"||!field.crop)return false;

    const progress=fieldProgress(field,g);
    if(progress.unsupported)return false;
    if(progress.wilted){
      a.logMessage?.("枯れた作物は成長しません。先に片付けてください");
      return false;
    }
    if(progress.ready){
      a.logMessage?.("収穫可能な作物に水やりは必要ありません");
      return false;
    }
    if(progress.wateredToday){
      a.logMessage?.("この畑は今日すでに水やり済みです");
      return false;
    }

    field.crop.wateredOnDay=g.completedExpeditions;
    a.persist?.();
    window.EFRHub?.render?.();
    a.logMessage?.("畑に水やりしました");
    return true;
  }

  function waterAll(){
    const a=A();
    const g=ensureBase();
    if(!a||!g)return 0;
    const day=g.completedExpeditions;
    let watered=0;

    for(const field of g.objects){
      if(field?.type!=="field"||!field.crop)continue;
      const progress=fieldProgress(field,g);
      if(
        progress.unsupported||
        progress.wilted||
        progress.ready||
        Number(field.crop.wateredOnDay)===day
      )continue;

      field.crop.wateredOnDay=day;
      watered++;
    }

    if(watered){
      a.persist?.();
      window.EFRHub?.render?.();
      a.logMessage?.("未水やりの畑に水やりしました（"+watered+"区画）");
    }else{
      a.logMessage?.("水やりできる作物はありません");
    }
    return watered;
  }

  function clearWiltedCrop(x,y){
    const a=A();
    const g=ensureBase();
    const field=objectAt(x,y);
    if(!a||!g||!field||field.type!=="field"||field.crop?.wilted!==true){
      return false;
    }

    field.crop=null;
    selectedFieldId=field.id;
    a.persist?.();
    window.EFRHub?.render?.();
    a.logMessage?.("枯れた作物を片付けました。畑は再利用できます");
    return true;
  }

  function plantSeed(x,y){
    const a=A();
    const g=ensureBase();
    const field=objectAt(x,y);
    const entry=seedCrop(selectedSeedName);

    if(!a||!g||!field||field.type!=="field")return false;
    if(field.crop){
      a.logMessage?.("この畑では作物が育っています");
      return false;
    }
    if(!entry||!canPlantSeed(entry[1].seedName,field)){
      a.logMessage?.(
        "種の所持数・栽培季節・季節終了までの日数を確認してください"
      );
      return false;
    }

    const [cropType,definition]=entry;
    const fertilizerKey=Object.prototype.hasOwnProperty.call(FERTILIZER_TYPES,selectedFertilizerKey)
      ?selectedFertilizerKey
      :"none";
    const fertilizerDefinition=FERTILIZER_TYPES[fertilizerKey];
    const targetDays=targetGrowthDays(definition,fertilizerKey);
    const materialCost={[definition.seedName]:1};
    if(fertilizerDefinition.itemName){
      materialCost[fertilizerDefinition.itemName]=1;
    }
    if(!window.EFRBaseCore?.consumeMaterials?.(materialCost)){
      a.logMessage?.("種・肥料の素材が不足しているか、まとめて消費できませんでした");
      return false;
    }

    field.crop={
      type:cropType,
      plantedAtExpedition:g.completedExpeditions,
      growthDays:0,
      targetDays,
      wateredOnDay:-1,
      produceQuality:null,
      wilted:false,
      harvestCount:0,
      appliedFertilizer:fertilizerKey==="none"?null:fertilizerKey
    };
    selectedSeedName=null;
    selectedFertilizerKey="none";
    selectedFieldId=field.id;
    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    a.logMessage?.(
      definition.seedName+"を植えました。"+
      "収穫まで水やり済みの日が"+
      targetDays+"日必要です"
    );
    return true;
  }

  function harvest(x,y){
    const a=A();
    const g=ensureBase();
    const field=objectAt(x,y);

    if(!a||!g||!field||field.type!=="field"||!field.crop)return false;
    const progress=fieldProgress(field,g);
    if(progress.wilted){
      a.logMessage?.("枯れた作物から収穫物は得られません");
      return false;
    }
    if(!progress.ready){
      a.logMessage?.("まだ収穫できません。水やり済みの日があと"+
        progress.remaining+"日必要です");
      return false;
    }

    const definition=CROP[field.crop.type];
    if(!definition){
      a.logMessage?.("この畑の作物データを収穫できません");
      return false;
    }

    // Quality is generated at maturity, never at each harvest attempt.
    const quality=field.crop.produceQuality||"normal";
    if(!window.EFRBaseCore?.addStashItem?.(
      {
        ...definition.harvestItem,
        amount:1,
        produceQuality:quality
      },
      {silent:true}
    )){
      a.logMessage?.("倉庫に空きがないため収穫できません。空きを作ってください");
      return false;
    }

    if(definition.regrowDays>0){
      field.crop.harvestCount=Math.max(0,Number(field.crop.harvestCount)||0)+1;
      field.crop.growthDays=0;
      field.crop.targetDays=definition.regrowDays;
      field.crop.produceQuality=null;
      field.crop.wateredOnDay=-1;
      field.crop.plantedAtExpedition=g.completedExpeditions;
      field.crop.wilted=false;
    }else{
      field.crop=null;
    }

    selectedFieldId=field.id;
    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    a.logMessage?.(
      definition.harvestName+"を倉庫に保管しました（品質："+
      produceQualityLabel(quality)+"）"+
      (definition.regrowDays>0
        ? "。株は残り、次の収穫まで"+definition.regrowDays+"日です"
        : "")
    );
    return true;
  }

  function harvestTree(x,y){
    const a=A();
    const g=ensureBase();
    const tree=objectAt(x,y);

    if(!a||!g||!tree||tree.type!=="tree")return false;

    const progress=treeProgress(tree,g);
    if(!progress.ready){
      a.logMessage?.("まだ伐採できません。あと"+progress.remaining+"回の探索が必要です");
      return false;
    }

    const index=g.objects.findIndex(o=>o?.id===tree.id);
    if(index<0)return false;

    if(!window.EFRBaseCore?.addStashItem?.(
      treeWoodItem(),
      {allOrNothing:true,silent:true}
    )){
      a.logMessage?.("倉庫に空きがないため伐採できません。空きを作ってから再試行してください");
      return false;
    }

    g.objects.splice(index,1);
    if(selectedTreeId===tree.id)selectedTreeId=null;
    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    a.logMessage?.("木材×"+TREE_WOOD_YIELD+"を倉庫に保管し、木を伐採しました");
    return true;
  }

  function harvestFruitTree(x,y){
    const a=A();
    const g=ensureBase();
    const tree=objectAt(x,y);
    if(!a||!g||!tree||tree.type!=="fruitTree")return false;

    const definition=FRUIT_TREES[tree.fruitTreeType];
    if(!definition)return false;
    if(!Array.isArray(tree.fruits)||!tree.fruits.length){
      a.logMessage?.("回収できる果実はありません");
      return false;
    }

    let collected=0;
    while(tree.fruits.length){
      const buffered=tree.fruits[0];
      const quality=["normal","silver","gold"].includes(buffered?.produceQuality)
        ? buffered.produceQuality
        : "normal";
      const item={
        ...definition.harvestItem,
        amount:1,
        produceQuality:quality,
        farmBaseValue:definition.baseValue
      };

      if(!window.EFRBaseCore?.addStashItem?.(
        item,{allOrNothing:true,silent:true}
      )){
        break;
      }
      // Remove only after the common stash API confirms successful storage.
      tree.fruits.shift();
      collected++;
    }

    if(collected>0){
      selectedFruitTreeId=tree.id;
      a.persist?.();
      a.renderInventory?.();
      window.EFRHub?.render?.();
      a.logMessage?.(
        definition.fruitName+"×"+collected+
        "を倉庫へ回収しました。残り："+tree.fruits.length+"個"
      );
      return true;
    }

    a.logMessage?.("倉庫に空きがないため、果実は木に保持されています");
    return false;
  }

  function canBuild(type){
    const def=TYPES[type];

    if(!def)return false;

    return Object.entries(def.cost||{})
      .every(([name,count])=>
        materialCount(name)>=Number(count||0)
      );
  }

  function nextUpgradeCost(){
    const g=ensureBase();
    if(!g||g.level>=MAX_GARDEN_LEVEL)return null;
    return GARDEN_UPGRADE_COSTS[g.level+1]||null;
  }

  function canUpgrade(){
    const cost=nextUpgradeCost();
    return !!cost&&Object.entries(cost).every(([name,count])=>
      materialCount(name)>=Number(count||0)
    );
  }

  function upgrade(){
    const a=A();
    const g=ensureBase();
    if(!a||!g)return false;

    if(g.level>=MAX_GARDEN_LEVEL){
      a.logMessage?.("拠点の敷地は最大レベルです");
      return false;
    }

    const nextLevel=g.level+1;
    const cost=GARDEN_UPGRADE_COSTS[nextLevel];
    if(!cost||!canUpgrade()){
      a.logMessage?.("敷地拡張の素材が不足しています");
      return false;
    }

    if(!window.EFRBaseCore?.consumeMaterials?.(cost)){
      a.logMessage?.("敷地拡張の素材を消費できませんでした");
      return false;
    }

    // Commit the level only after the shared stash transaction succeeds.
    g.level=nextLevel;
    ensureBase();
    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    a.logMessage?.(
      `拠点の敷地をLv${g.level}に拡張しました（${g.width} × ${g.height}）`
    );
    return true;
  }

  function place(type,x,y){
    const a=A();
    const g=ensureBase();
    const def=TYPES[type];

    x=Number(x);
    y=Number(y);

    if(!a||!g||!def)return false;

    if(
      !Number.isInteger(x)||
      !Number.isInteger(y)||
      x<0||
      y<0||
      x>=g.width||
      y>=g.height
    ){
      return false;
    }

    if(type==="greenhouse"&&g.objects.some(object=>object?.type==="greenhouse")){
      a.logMessage?.("温室は1台までです");
      return false;
    }

    if(objectAt(x,y)){
      a.logMessage?.("そのマスには既に設備があります");
      return false;
    }

    if(!canBuild(type)){
      a.logMessage?.(
        def.name+"を作るための素材が不足しています"
      );
      return false;
    }

    if(!window.EFRBaseCore?.consumeMaterials?.(def.cost||{})){
      a.logMessage?.("建設素材の消費に失敗しました");
      return false;
    }

    const placed={
      id:"garden-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),
      type:def.fruitTree?"fruitTree":def.farmMachine?"farmMachine":type,
      x,
      y
    };
    selectedFruitTreeId=null;
    if(def.farmMachine)placed.machineType=type;
    if(def.fruitTree){
      placed.fruitTreeType=type.replace(/^fruit_/,"");
      placed.plantedAtExpedition=g.completedExpeditions;
      placed.fruits=[];
      selectedFruitTreeId=placed.id;
      selectedFieldId=null;
      selectedTreeId=null;
      selectedFarmMachineId=null;
      selectedFacilityId=null;
      selectedFacilityKey=null;
    }
    if(type==="tree"){
      placed.plantedAtExpedition=g.completedExpeditions;
      selectedTreeId=placed.id;
      selectedFieldId=null;
    }
    g.objects.push(placed);

    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();

    a.logMessage?.(def.name+"を拠点に配置しました");

    return true;
  }

  function remove(x,y){
    const a=A();
    const g=ensureBase();

    const index=g?.objects?.findIndex(o=>
      Number(o.x)===Number(x)&&
      Number(o.y)===Number(y)
    );

    if(index===undefined||index<0)return false;

    const target=g.objects[index];
    if(target?.type==="facility"){
      a?.logMessage?.("施設は選択して詳細画面から撤去してください");
      return false;
    }
    if(target?.type==="field"&&target.crop){
      a?.logMessage?.("作物が残っている畑は撤去できません。先に収穫してください");
      return false;
    }
    if(target?.type==="farmMachine"&&(target.processing||target.outputItem)){
      a?.logMessage?.("処理中または完成品が残っている設備は撤去できません");
      return false;
    }
    if(target?.type==="fruitTree"&&Array.isArray(target.fruits)&&target.fruits.length){
      a?.logMessage?.("未回収の果実が残っている果樹は撤去できません");
      return false;
    }

    const removed=g.objects.splice(index,1)[0];
    if(selectedFieldId===removed?.id)selectedFieldId=null;
    if(selectedTreeId===removed?.id)selectedTreeId=null;
    if(selectedFarmMachineId===removed?.id)selectedFarmMachineId=null;
    if(selectedFruitTreeId===removed?.id)selectedFruitTreeId=null;

    a?.persist?.();
    window.EFRHub?.render?.();

    a?.logMessage?.(
      (TYPES[removed?.machineType||removed?.type]?.name||"設備")+
      "を拠点から撤去しました"
    );

    return true;
  }

  function select(type){
    if(TYPES[type]){
      if(selectedEmptyCell){
        const cell=selectedEmptyCell;
        if(place(type,cell.x,cell.y)){
          selectedEmptyCell=null;
          window.EFRHub?.render?.();
        }
        return;
      }
      selectedFarmMachineId=null;
      selectedFruitTreeId=null;
      selectedType=type;
      selectedFacilityKey=null;
      selectedFacilityId=null;
      movingFacilityId=null;
      pendingFacilityRemoveId=null;
      selectedFieldId=null;
      selectedTreeId=null;
      window.EFRHub?.render?.();
    }
  }

  function facilityBuilt(key){
    return Boolean(window.EFRBaseCore?.isFacilityBuilt?.(key));
  }

  function facilityLevel(key){
    return Number(window.EFRBaseCore?.facilityLevel?.(key)??0);
  }

  function facilityBuildCost(key){
    return window.EFRBaseCore?.facilityBuildCost?.(key)||{};
  }

  function selectFacility(key){
    const facility=window.EFRBaseFacilities?.[String(key||"")];
    if(!facility)return false;
    const g=ensureBase();
    if(!g)return false;
    selectedFruitTreeId=null;
    const existing=g.objects.find(object=>
      object?.type==="facility"&&String(object.facilityKey||"")===String(key)
    );
    selectedType=null;
    selectedFarmMachineId=null;
    selectedFieldId=null;
    selectedTreeId=null;
    pendingFacilityRemoveId=null;
    movingFacilityId=null;
    if(existing){
      selectedFacilityId=existing.id;
      selectedFacilityKey=null;
      selectedEmptyCell=null;
    }else if(selectedEmptyCell){
      const cell=selectedEmptyCell;
      selectedFacilityId=null;
      selectedFacilityKey=String(key);
      placeFacility(key,cell.x,cell.y);
      window.EFRHub?.render?.();
      return true;
    }else{
      selectedFacilityId=null;
      selectedFacilityKey=String(key);
    }
    window.EFRHub?.render?.();
    return true;
  }

  function selectEmptyCell(x,y){
    const g=ensureBase();
    x=Number(x); y=Number(y);
    if(!g||!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=g.width||y>=g.height)return false;
    if(objectAt(x,y))return false;
    selectedEmptyCell={x,y};
    selectedType=null;
    selectedFacilityKey=null;
    selectedFacilityId=null;
    selectedFieldId=null;
    selectedTreeId=null;
    selectedFarmMachineId=null;
    selectedFruitTreeId=null;
    movingFacilityId=null;
    pendingFacilityRemoveId=null;
    window.EFRHub?.render?.();
    return true;
  }

  function selectFacilityObject(x,y){
    const object=objectAt(x,y);
    if(!object||object.type!=="facility")return false;
    selectedFruitTreeId=null;
    selectedFacilityId=object.id;
    selectedFacilityKey=null;
    selectedEmptyCell=null;
    selectedType=null;
    selectedFarmMachineId=null;
    selectedFieldId=null;
    selectedTreeId=null;
    movingFacilityId=null;
    pendingFacilityRemoveId=null;
    window.EFRHub?.render?.();
    return true;
  }

  function placeFacility(key,x,y){
    const success=Boolean(window.EFRBaseCore?.buildFacility?.(key,Number(x),Number(y)));
    if(success){
      const g=ensureBase();
      const object=g?.objects?.find(entry=>
        entry?.type==="facility"&&String(entry.facilityKey||"")===String(key)
      );
      selectedFacilityId=object?.id||null;
      selectedFacilityKey=null;
      selectedEmptyCell=null;
      selectedType=null;
      selectedFieldId=null;
      selectedTreeId=null;
      movingFacilityId=null;
      pendingFacilityRemoveId=null;
      window.EFRHub?.render?.();
    }
    return success;
  }

  function startFacilityMove(){
    const g=ensureBase();
    const object=g?.objects?.find(entry=>entry?.id===selectedFacilityId&&entry?.type==="facility");
    if(!object)return false;
    movingFacilityId=object.id;
    pendingFacilityRemoveId=null;
    window.EFRHub?.render?.();
    A()?.logMessage?.("移動先の空きマスをタップしてください");
    return true;
  }

  function cancelFacilityMove(){
    movingFacilityId=null;
    window.EFRHub?.render?.();
  }

  function moveSelectedFacility(x,y){
    const a=A();
    const g=ensureBase();
    const object=g?.objects?.find(entry=>entry?.id===movingFacilityId&&entry?.type==="facility");
    x=Number(x); y=Number(y);
    if(!a||!g||!object||!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=g.width||y>=g.height)return false;
    if(g.objects.some(entry=>entry!==object&&Number(entry?.x)===x&&Number(entry?.y)===y)){
      a.logMessage?.("移動先には既に設備があります");
      return false;
    }
    object.x=x;
    object.y=y;
    movingFacilityId=null;
    selectedFacilityId=object.id;
    a.persist?.();
    window.EFRHub?.render?.();
    a.logMessage?.((window.EFRBaseFacilities?.[object.facilityKey]?.name||"施設")+"を移動しました");
    return true;
  }

  function requestFacilityRemoval(){
    const object=ensureBase()?.objects?.find(entry=>entry?.id===selectedFacilityId&&entry?.type==="facility");
    if(!object)return false;
    pendingFacilityRemoveId=object.id;
    movingFacilityId=null;
    window.EFRHub?.render?.();
    return true;
  }

  function cancelFacilityRemoval(){
    pendingFacilityRemoveId=null;
    window.EFRHub?.render?.();
  }

  function confirmFacilityRemoval(){
    const g=ensureBase();
    const object=g?.objects?.find(entry=>entry?.id===pendingFacilityRemoveId&&entry?.type==="facility");
    if(!object)return false;
    const success=Boolean(window.EFRBaseCore?.demolishFacility?.(object.facilityKey));
    if(success){
      selectedFacilityId=null;
      selectedFacilityKey=null;
      pendingFacilityRemoveId=null;
      movingFacilityId=null;
      window.EFRHub?.render?.();
    }
    return success;
  }

  function costHtml(cost){
    return Object.entries(cost||{})
      .map(([name,count])=>{
        const owned=materialCount(name);
        const missing=Math.max(
          0,
          Number(count||0)-owned
        );

        return `
          <span class="${missing?"gardenMaterialMissing":""}">
            ${escapeHtml(name)} ×${count}
            <small>所持 ${owned}</small>
          </span>
        `;
      })
      .join("");
  }

  function escapeHtml(value){
    return String(value??"")
      .replace(/&/g,"&amp;")
      .replace(/</g,"&lt;")
      .replace(/>/g,"&gt;")
      .replace(/"/g,"&quot;");
  }

  function render(){
    const g=ensureBase();
    if(!g){
      return `<div class="hubSection"><p>拠点の配置を読み込めません。</p></div>`;
    }

    const farmCalendar=calendar();
    const hasBed=(g?.objects||[]).some(object=>object?.type==="bed");
    const nextSeason=FARM_SEASONS[
      (farmCalendar.seasonIndex+1)%FARM_SEASONS.length
    ];
    const seasonRisk=g.objects
      .filter(object=>{
        if(object?.type!=="field"||!object.crop||object.crop.wilted===true){
          return false;
        }
        const definition=CROP[object.crop.type];
        return !!definition&&!isFieldGreenhouseProtected(object,g)&&(!definition.seasons.includes(farmCalendar.season)||!definition.seasons.includes(nextSeason));
      })
      .map(object=>CROP[object.crop.type]?.label)
      .filter(Boolean);
    const seasonWarningHtml=
      farmCalendar.daysUntilSeasonChange<=3&&seasonRisk.length
        ? `<p class="gardenFacilityWarning">季節の切り替わりが近づいています。${seasonRisk.map(escapeHtml).join("、")}は次の季節に育たないため、切り替わり前の収穫を検討してください。</p>`
        : "";

    const selector=Object.entries(TYPES)
      .map(([key,def])=>{
        const active=key===selectedType;
        const enough=canBuild(key);

        return `
          <button
            type="button"
            class="gardenBuildOption ${active?"active":""}"
            data-action="gardenSelect"
            data-garden-type="${escapeHtml(key)}"
          >
            <strong>${def.icon} ${escapeHtml(def.name)}</strong>
            <small>${escapeHtml(def.desc)}</small>
            <span>${costHtml(def.cost)}</span>
            ${enough?"":"<em>素材不足</em>"}
          </button>
        `;
      })
      .join("");

    const facilitySelector=Object.entries(window.EFRBaseFacilities||{})
      .map(([key,facility])=>{
        const built=facilityBuilt(key);
        const level=facilityLevel(key);
        const active=selectedFacilityKey===key||Boolean(selectedFacilityId&&g.objects.some(object=>
          object?.id===selectedFacilityId&&object?.type==="facility"&&String(object.facilityKey||"")===String(key)
        ));
        const cost=facilityBuildCost(key);
        const unlocked=Number(A()?.save?.base?.level||1)>=Number(facility.unlock||1);
        return `
          <button
            type="button"
            class="gardenBuildOption gardenFacilityBuildOption ${active?"active":""} ${built?"built":""}"
            data-action="gardenSelectFacility"
            data-facility-key="${escapeHtml(key)}"
            ${!built&&!unlocked?"disabled":""}
          >
            <strong>${FACILITY_ICONS[key]||"🏠"} ${escapeHtml(facility.name)}</strong>
            <small>${built?"設置済み・Lv."+level:escapeHtml(facility.desc)}</small>
            ${built?"<em>設置済み</em>":`<span>${costHtml(cost)}</span>${unlocked?"":"<em>拠点Lv."+Number(facility.unlock||1)+"で解放</em>"}`}
          </button>
        `;
      })
      .join("");

    const cells=[];

    for(let y=0;y<g.height;y++){
      for(let x=0;x<g.width;x++){
        const object=objectAt(x,y);
        const def=object?TYPES[object.type==="farmMachine"?object.machineType:object.type]:null;
        const facilityDef=object?.type==="facility"
          ? window.EFRBaseFacilities?.[object.facilityKey]
          : null;
        const cropState=object?.type==="field"
          ? fieldProgress(object,g)
          : null;
        const treeState=object?.type==="tree"
          ? treeProgress(object,g)
          : null;
        const fruitTreeState=object?.type==="fruitTree"
          ? fruitTreeProgress(object,g)
          : null;
        const fruitTreeDef=fruitTreeState?.definition||null;
        const action=movingFacilityId
          ? (object?"gardenMoveBlocked":"gardenMoveFacility")
          : object
            ? (object.type==="facility"
              ? "gardenFacilitySelect"
              : object.type==="field"
                ? "gardenFieldSelect"
                : object.type==="tree"
                  ? "gardenTreeSelect"
                  : object.type==="fruitTree"
                    ? "gardenFruitTreeSelect"
                    : object.type==="farmMachine"
                    ? "gardenFarmMachineSelect"
                    : selectedFacilityKey
                    ? "gardenOccupiedBlocked"
                    : "gardenRemove")
            : selectedFacilityKey
              ? "gardenPlaceFacility"
              : "gardenSelectEmptyCell";
        const cellClass="gardenCell"+
          (object?" occupied":"")+
          (!object&&selectedEmptyCell&&selectedEmptyCell.x===x&&selectedEmptyCell.y===y?" active":"")+
          (cropState?.ready?" gardenCropReady":"")+
          (treeState?.ready?" gardenTreeReady":"")+
          (fruitTreeState?.ready?" gardenTreeReady":"")+
          (object?.type==="farmMachine"&&object.processing?" gardenMachineBusy":"")+
          (object?.type==="farmMachine"&&!object.processing&&object.outputItem?" gardenMachineReady":"");

        // グリッドのマスはアイコンのみ（名前・状態テキストは
        // タップ後の詳細側に残す）。施設・農機・温室はドット絵。
        const pixelIconKey=
          object?.type==="facility"
            ? object.facilityKey
            : object?.type==="farmMachine"
              ? object.machineType
              : object?.type==="greenhouse"
                ? "greenhouse"
                : null;
        const objectIcon=
          (pixelIconKey?facilityPixelIcon(pixelIconKey):null)||
          (object?.type==="facility"
            ? (FACILITY_ICONS[object.facilityKey]||"🏠")
            : object?.type==="farmMachine"
              ? (def?.icon||"⚙️")
              : fruitTreeState
                ? (fruitTreeDef?.icon||"🌳")
                : cropState
                ? (!cropState.planted?"🌱":(cropState.definition?.icon||"🌿"))
                : treeState
                  ? (treeState.ready?"🌳":"🌱")
                  : (def?.icon||"🌿"));

        cells.push(`
          <button
            type="button"
            class="${cellClass}"
            data-action="${action}"
            data-garden-type="${escapeHtml(selectedType)}"
            data-garden-x="${x}"
            data-garden-y="${y}"
            ${object?`aria-label="${escapeHtml(facilityDef?.name||fruitTreeDef?.name||def?.name||"設備")}"`:""}
          >
            ${
              object
                ? `
                  <span class="gardenObjectIcon">${objectIcon}</span>
                `
                : `
                  <span>＋</span>
                `
            }
          </button>
        `);
      }
    }

    const objectCount=g.objects.length;
    const upgradeCost=nextUpgradeCost();
    const upgradeAffordable=!!upgradeCost&&canUpgrade();
    const selectedField=g.objects.find(o=>
      o?.type==="field"&&o.id===selectedFieldId
    )||null;
    const selectedFieldProgress=selectedField
      ? fieldProgress(selectedField,g)
      : null;
    const selectedFieldGreenhouseProtected=isFieldGreenhouseProtected(selectedField,g);
    const selectedTree=g.objects.find(o=>
      o?.type==="tree"&&o.id===selectedTreeId
    )||null;
    const selectedTreeProgress=selectedTree
      ? treeProgress(selectedTree,g)
      : null;
    const selectedFruitTree=(
      selectedFieldId===null&&selectedTreeId===null&&
      selectedFarmMachineId===null&&selectedFacilityId===null&&
      selectedFacilityKey===null
    )
      ? g.objects.find(o=>o?.type==="fruitTree"&&o.id===selectedFruitTreeId)||null
      : null;
    const selectedFruitTreeDef=FRUIT_TREES[selectedFruitTree?.fruitTreeType]||null;
    const selectedFruitTreeProgress=selectedFruitTree
      ? fruitTreeProgress(selectedFruitTree,g)
      : null;
    const selectedFarmMachine=farmMachineById(selectedFarmMachineId,g);
    const selectedFarmMachineDef=selectedFarmMachine?TYPES[selectedFarmMachine.machineType]:null;
    const selectedFarmMachineInputOptions=selectedFarmMachine
      ? farmMachineInputNames(selectedFarmMachine.machineType).map(name=>{
          const count=materialCount(name);
          const crop=Object.values(CROP).find(entry=>entry.harvestName===name);
          const resultName=selectedFarmMachine.machineType==="seed_maker"
            ? (crop?.seedName||"種")
            : selectedFarmMachine.machineType==="preserving_jar"
              ? (PRESERVED_FOOD_NAMES[name]||"保存食")
              : name==="小麦"?"小麦粉":"コーンミール";
          return `
            <button type="button" class="gardenSeedOption" data-action="gardenFarmMachineStart"
              data-machine-id="${escapeHtml(selectedFarmMachine.id)}"
              data-machine-input="${escapeHtml(name)}" ${count>0?"":"disabled"}>
              <strong>${escapeHtml(name)} → ${escapeHtml(resultName)}</strong>
              <small>倉庫：${count}個</small>
            </button>
          `;
        }).join("")
      : "";
    const selectedFacilityObject=g.objects.find(object=>
      object?.type==="facility"&&object.id===selectedFacilityId
    )||null;
    const facilityKeyForDetails=selectedFacilityObject?.facilityKey||selectedFacilityKey;
    const selectedFacilityDef=facilityKeyForDetails
      ? window.EFRBaseFacilities?.[facilityKeyForDetails]
      : null;
    const selectedFacilityBuilt=Boolean(selectedFacilityObject);
    const selectedFacilityLevel=selectedFacilityBuilt?facilityLevel(facilityKeyForDetails):0;
    const selectedFacilityBuildCost=facilityKeyForDetails?facilityBuildCost(facilityKeyForDetails):{};
    const selectedFacilityUnlocked=Number(A()?.save?.base?.level||1)>=Number(selectedFacilityDef?.unlock||1);
    const treeHarvestFits=!!selectedTree&&!!selectedTreeProgress?.ready&&canStoreTree();
    const selectedSeedDefinition=seedCrop(selectedSeedName)?.[1]||null;
    const selectedSeedCount=selectedSeedDefinition
      ? materialCount(selectedSeedDefinition.seedName)
      : 0;
    const selectedSeedLabel=selectedSeedDefinition
      ? selectedSeedDefinition.label+"の種"
      : "未選択";
    const selectedFertilizerDefinition=FERTILIZER_TYPES[selectedFertilizerKey]||FERTILIZER_TYPES.none;
    const selectedFertilizerAvailable=!selectedFertilizerDefinition.itemName||materialCount(selectedFertilizerDefinition.itemName)>0;
    const selectedSeedCanPlant=!!selectedSeedDefinition&&selectedSeedCount>0&&canPlantSeed(selectedSeedDefinition.seedName)&&selectedFertilizerAvailable;
    const selectedSeedStatus=selectedSeedDefinition
      ? selectedSeedCount<1
        ? "選択中の種がありません"
        : !selectedFieldGreenhouseProtected&&!selectedSeedDefinition.seasons.includes(farmCalendar.season)
          ? "現在の季節には植えられません"
          : !selectedFertilizerAvailable&&selectedFertilizerDefinition.itemName
            ? "選択した肥料がありません"
            : !selectedSeedCanPlant
              ? "季節終了までに成熟できないため植えられません"
            : `選択中：<strong>${escapeHtml(selectedSeedLabel)}</strong>（所持 ${selectedSeedCount}個）`
      : "（種を選択してください）";
    const canPlantSelectedSeed=selectedSeedCanPlant;
    const fertilizerOptions=Object.entries(FERTILIZER_TYPES).map(([key,definition])=>{
      const count=definition.itemName?materialCount(definition.itemName):null;
      const available=!definition.itemName||count>0;
      const active=selectedFertilizerKey===key;
      const amountText=definition.itemName?"所持 "+count+"個":"追加消費なし";
      return `
        <button
          type="button"
          class="gardenSeedOption ${active?"active":""}"
          data-action="gardenSelectFertilizer"
          data-fertilizer="${key}"
          aria-pressed="${active}"
          ${available?"":"disabled"}
        >
          <span>${definition.icon}</span>
          <strong>${definition.label}</strong>
          <small>${amountText}・${definition.effect}</small>
        </button>
      `;
    }).join("");

    const seedOptions=Object.values(CROP).map(definition=>{
      const count=materialCount(definition.seedName);
      const active=selectedSeedName===definition.seedName;
      const inSeason=definition.seasons.includes(farmCalendar.season);
      const enoughSeasonTime=targetGrowthDays(definition)<=plantingWindowDays(definition,farmCalendar);
      const seasonalPlantingAllowed=selectedFieldGreenhouseProtected||(inSeason&&enoughSeasonTime);
      return `
        <button
          type="button"
          class="gardenSeedOption ${active?"active":""}"
          data-action="gardenSelectSeed"
          data-garden-seed="${escapeHtml(definition.seedName)}"
          ${count<1||!seasonalPlantingAllowed?"disabled":""}
        >
          <span>${definition.seedIcon}</span>
          <strong>${escapeHtml(definition.seedName)}</strong>
          <small>所持 ${count}個・栽培季節 ${definition.seasons.join("・")}${selectedFieldGreenhouseProtected?"・温室保護":!inSeason?"・現在は季節外":!enoughSeasonTime?"・季節内に成熟できません":""}</small>
        </button>
      `;
    }).join("");
    const harvestFits=canStoreHarvest(selectedField);
    const buildCell=selectedEmptyCell&&!objectAt(selectedEmptyCell.x,selectedEmptyCell.y)&&!selectedFieldId&&!selectedTreeId&&!selectedFarmMachineId&&!selectedFruitTreeId&&!selectedFacilityId
      ? selectedEmptyCell
      : null;
    const gridSection=`
        <section class="hubSection">
          <h3>拠点グリッド</h3>
          <p class="gardenHint">
            ${movingFacilityId?"移動先の空きマスをタップしてください。":selectedFacilityKey?"空いている場所をタップすると「"+escapeHtml(selectedFacilityDef?.name||"施設")+"」を建設します。":buildCell?"下の建設画面から、選んだマスに建てるものを選んでください。":"空いている場所をタップすると建設画面が出ます。"}
            建物・畑・木のタップでは詳細を表示します。
          </p>
          <div class="gardenGridViewport">
            <div class="gardenGrid" style="grid-template-columns:repeat(${g.width},var(--efr-cell-size))">
              ${cells.join("")}
            </div>
          </div>
        </section>
    `;
    const buildSection=buildCell?`
        <section class="hubSection">
          <h3>(${buildCell.x+1}, ${buildCell.y+1})に建てる</h3>
          <p class="gardenHint">建てるものを選ぶと、このマスに配置されます。</p>
          <h4>拠点施設</h4>
          <div class="gardenBuildOptions gardenFacilityBuildOptions">${facilitySelector}</div>
          <h4>設備</h4>
          <div class="gardenBuildOptions">${selector}</div>
        </section>
    `:"";

    return `
      <div class="hubSection efrGardenPanel">
        ${gridSection}
        ${buildSection}
        <section class="efrGardenStatus">
          <div>
            <strong>敷地サイズ</strong>
            <span>${g.width} × ${g.height}</span>
          </div>
          <div>
            <strong>配置数</strong>
            <span>${objectCount} / ${g.width*g.height}</span>
          </div>
          <div>
            <strong>選択中</strong>
            <span>${escapeHtml(selectedFarmMachineDef?.name||selectedFacilityDef?.name||TYPES[selectedType]?.name||"なし")}</span>
          </div>
        </section>

        <section class="hubSection gardenCalendarStatus">
          <h3>カレンダー</h3>
          <p>
            ${farmCalendar.year}年目・${farmCalendar.season} ${farmCalendar.day}日目
            （季節切替まで${farmCalendar.daysUntilSeasonChange}日）
          </p>
          ${[0,1,2,3].map(offset=>{
            const state=dayStateAt(farmCalendar.dayIndex+offset);
            const when=offset===0?"今日":offset===1?"明日":offset===2?"明後日":"3日後";
            return `<p class="gardenDayState">${when}：${escapeHtml(state.label)}${state.hint?`（${escapeHtml(state.hint)}）`:""}</p>`;
          }).join("")}
          ${seasonWarningHtml}
          <div class="gardenFieldActions">
            <button type="button" data-action="gardenWaterAll">
              未水やりの畑にまとめて水やり
            </button>
            <button type="button" data-action="gardenSleep" ${hasBed?"":"disabled"}>
              ベッドで寝る（1日進む）
            </button>
          </div>
          ${hasBed?"":"<p>ベッドを配置すると、出撃しなくても1日進められます。</p>"}
        </section>

        ${(selectedFacilityKey||selectedFacilityObject)?`
          <section class="hubSection gardenFieldManagement gardenFacilityManagement">
            <h3>${selectedFacilityBuilt?escapeHtml(selectedFacilityDef?.name||"施設")+"の管理":escapeHtml(selectedFacilityDef?.name||"施設")+"を建設"}</h3>
            ${selectedFacilityBuilt?`
              <p class="gardenFieldStatus">${facilityKeyForDetails==="training"?"設置型設備・強化なし":"施設Lv."+selectedFacilityLevel} / 拠点Lv.${Number(A()?.save?.base?.level||1)}</p>
              <p>${escapeHtml(selectedFacilityDef?.desc||"")}</p>
              ${movingFacilityId===selectedFacilityObject.id
                ? `<p>移動モード中です。移動先の空きマスをタップしてください。</p>`
                : ""}
              ${pendingFacilityRemoveId===selectedFacilityObject.id
                ? `<p class="gardenFacilityWarning">撤去すると利用できなくなります。施設レベルは保存され、再設置後に引き継がれます。</p>
                   <div class="gardenFieldActions">
                     <button type="button" data-action="gardenFacilityRemoveConfirm">撤去を確定</button>
                     <button type="button" data-action="gardenFacilityRemoveCancel">キャンセル</button>
                   </div>`
                : `<div class="gardenFieldActions">
                     <button type="button" data-action="gardenFacilityOpen" data-facility-key="${escapeHtml(facilityKeyForDetails)}">機能を開く</button>
                     ${facilityKeyForDetails!=="training"?`<button type="button" data-action="gardenFacilityUpgrade" data-facility-key="${escapeHtml(facilityKeyForDetails)}" ${selectedFacilityLevel>=Number(selectedFacilityDef?.max||0)||Number(A()?.save?.base?.level||1)<Number(selectedFacilityDef?.unlock||1)?"disabled":""}>強化</button>`:""}
                     <button type="button" data-action="gardenFacilityMove">${movingFacilityId===selectedFacilityObject.id?"移動中":"配置変更"}</button>
                     ${movingFacilityId===selectedFacilityObject.id?`<button type="button" data-action="gardenFacilityMoveCancel">移動をキャンセル</button>`:""}
                     <button type="button" data-action="gardenFacilityRemoveRequest">撤去</button>
                   </div>`}
            `:`
              <p>${escapeHtml(selectedFacilityDef?.desc||"")}</p>
              <p>${selectedFacilityUnlocked?"空いているマスをタップすると建設します。":"拠点Lv."+Number(selectedFacilityDef?.unlock||1)+"で建設できます。"}</p>
              <div class="gardenUpgradeCost">${costHtml(selectedFacilityBuildCost)}</div>
              <div class="gardenFieldActions">
                <button type="button" data-action="gardenFacilitySelectionCancel">建設選択を解除</button>
              </div>
            `}
          </section>
        `:""}

        <section class="hubSection efrGardenUpgrade">
          <h3>拠点の敷地を拡張</h3>
          <p class="gardenHint">
            現在：Lv ${g.level} / ${MAX_GARDEN_LEVEL}（${g.width} × ${g.height}）
          </p>
          ${
            upgradeCost
              ? `
                <div class="gardenUpgradeSummary">
                  <span>拡張後 <strong>${g.width+1} × ${g.height+1}</strong></span>
                  <span>最大まであと <strong>${MAX_GARDEN_LEVEL-g.level}</strong> 回</span>
                </div>
                <div class="gardenUpgradeCost">${costHtml(upgradeCost)}</div>
                <button
                  type="button"
                  class="gardenUpgradeButton"
                  data-action="gardenUpgrade"
                  ${upgradeAffordable?"":"disabled"}
                >Lv ${g.level+1} へ拡張</button>
              `
              : `<p class="gardenMaxLevel">最大レベルに到達しました。</p>`
          }
        </section>

        <section class="hubSection gardenFieldManagement">
          <h3>畑の管理</h3>
          ${
            selectedField
              ? `
                <p class="gardenFieldStatus">
                  畑（${Number(selectedField.x)+1}, ${Number(selectedField.y)+1}） /
                  ${farmCalendar.year}年目・${farmCalendar.season}${farmCalendar.day}日目
                </p>
                ${
                  !selectedFieldProgress?.planted
                    ? `
                      <p>種と肥料を選択してください。作物は水やり済みの日だけ成長します。</p>
                      <strong>肥料の選択</strong>
                      <div class="gardenSeedOptions gardenFertilizerOptions">${fertilizerOptions}</div>
                      <p class="gardenSeedSelected">選択中：${escapeHtml(selectedFertilizerDefinition.label)}（${escapeHtml(selectedFertilizerDefinition.effect)}）</p>
                      <div class="gardenSeedOptions">${seedOptions}</div>
                      <p class="gardenSeedSelected">${selectedSeedStatus}</p>
                      <div class="gardenFieldActions">
                        <button type="button" data-action="gardenPlantSeed" data-garden-x="${selectedField.x}" data-garden-y="${selectedField.y}" ${canPlantSelectedSeed?"":"disabled"}>選択した種を植える</button>
                        <button type="button" data-action="gardenRemove" data-garden-x="${selectedField.x}" data-garden-y="${selectedField.y}">畑を撤去</button>
                      </div>
                    `
                    : selectedFieldProgress.unsupported
                      ? `<p>この作物データは現在の栽培システムでは扱えません。</p>`
                      : selectedFieldProgress.wilted
                        ? `
                          <p>季節が合わなくなり、${escapeHtml(selectedFieldProgress.definition.label)}は枯れています。収穫物は得られません。</p>
                          <div class="gardenFieldActions">
                            <button type="button" data-action="gardenClearWiltedCrop" data-garden-x="${selectedField.x}" data-garden-y="${selectedField.y}">枯れた作物を片付ける</button>
                          </div>
                        `
                        : selectedFieldProgress.ready
                          ? `
                            <p>
                              ${escapeHtml(selectedFieldProgress.definition.harvestName)}を収穫できます。
                              品質：<strong>${produceQualityLabel(selectedFieldProgress.produceQuality)}</strong>
                            </p>
                            <div class="gardenFieldActions">
                              <button type="button" data-action="gardenHarvest" data-garden-x="${selectedField.x}" data-garden-y="${selectedField.y}" ${harvestFits?"":"disabled"}>収穫する</button>
                            </div>
                            ${harvestFits?"":"<p>倉庫に空きがありません。空きを作ると収穫できます。</p>"}
                          `
                          : `
                            <p>
                              ${escapeHtml(selectedFieldProgress.definition.label)}を栽培中です。
                              あと <strong>${selectedFieldProgress.remaining}日</strong> の水やり済み日が必要です。
                            </p>
                            <p>今日の水やり：${selectedFieldProgress.wateredToday?"済み":"未実施"}。成熟後は水やり不要です。</p>
                            <div class="gardenFieldActions">
                              <button type="button" data-action="gardenWater" data-garden-x="${selectedField.x}" data-garden-y="${selectedField.y}" ${selectedFieldProgress.wateredToday?"disabled":""}>今日の水やり</button>
                            </div>
                          `
                }
              `
              : `<p>畑のマスをタップすると、種まき・水やり・成長状況・収穫を管理できます。</p>`
          }
        </section>

        ${selectedFarmMachine ? `
          <section class="hubSection gardenFieldManagement">
            <h3>${escapeHtml(selectedFarmMachineDef?.name||"農業加工設備")}</h3>
            <p class="gardenFieldStatus">設置位置（${Number(selectedFarmMachine.x)+1}, ${Number(selectedFarmMachine.y)+1}）</p>
            ${selectedFarmMachine.processing
              ? `<p>${escapeHtml(selectedFarmMachine.processing.inputName)}を加工中です。残り <strong>${Math.max(0,Number(selectedFarmMachine.processing.remainingDays)||0)}日</strong> です。</p>`
              : selectedFarmMachine.outputItem
                ? `<p>完成品：<strong>${escapeHtml(selectedFarmMachine.outputItem.name)} × ${Math.max(1,Number(selectedFarmMachine.outputItem.amount)||1)}</strong></p>
                   ${selectedFarmMachine.outputItem.produceQuality?`<p>品質：${produceQualityLabel(selectedFarmMachine.outputItem.produceQuality)}</p>`:""}
                   <div class="gardenFieldActions"><button type="button" data-action="gardenFarmMachineCollect" data-machine-id="${escapeHtml(selectedFarmMachine.id)}">完成品を倉庫へ回収</button></div>`
                : `<p>入力素材を1個消費して加工を開始します。処理は探索終了で進み、完成品を回収するまで次の素材は投入できません。</p>
                   <div class="gardenSeedOptions">${selectedFarmMachineInputOptions}</div>
                   <div class="gardenFieldActions"><button type="button" data-action="gardenRemove" data-garden-x="${selectedFarmMachine.x}" data-garden-y="${selectedFarmMachine.y}">設備を撤去</button></div>`
            }
          </section>
        ` : ""}
        <section class="hubSection gardenFieldManagement gardenTreeManagement">
          <h3>木の管理</h3>
          ${selectedTree
            ? `
              <p class="gardenFieldStatus">
                木（${Number(selectedTree.x)+1}, ${Number(selectedTree.y)+1}） /
                累計探索回数 ${g.completedExpeditions}
              </p>
              ${selectedTreeProgress?.ready
                ? `
                  <p>成熟しました。伐採すると木材×${TREE_WOOD_YIELD}を回収し、木は撤去されます。</p>
                  <div class="gardenFieldActions">
                    <button type="button" data-action="gardenTreeHarvest" data-garden-x="${selectedTree.x}" data-garden-y="${selectedTree.y}" ${treeHarvestFits?"":"disabled"}>伐採して木材×${TREE_WOOD_YIELD}を回収</button>
                    <button type="button" data-action="gardenRemove" data-garden-x="${selectedTree.x}" data-garden-y="${selectedTree.y}">木を撤去</button>
                  </div>
                  ${treeHarvestFits?"":"<p>倉庫に空きがないため伐採できません。空きを作ると再試行できます。</p>"}
                `
                : `
                  <p>木を育てています。あと <strong>${selectedTreeProgress?.remaining??REQUIRED_TREE_EXPEDITIONS} 回</strong> の探索終了で伐採できます。</p>
                  <p>探索結果が成功・失敗のどちらでも1回として数えます。現実時間では成長しません。</p>
                  <div class="gardenFieldActions">
                    <button type="button" data-action="gardenRemove" data-garden-x="${selectedTree.x}" data-garden-y="${selectedTree.y}">木を撤去</button>
                  </div>
                `}
            `
            : `<p>木のマスをタップすると、植え付けからの探索回数と伐採操作を管理できます。</p>`
          }
        </section>

        ${selectedFruitTree ? `
          <section class="hubSection gardenFieldManagement gardenTreeManagement">
            <h3>${escapeHtml(selectedFruitTreeDef?.name||"果樹")}の管理</h3>
            <p class="gardenFieldStatus">
              設置位置（${Number(selectedFruitTree.x)+1}, ${Number(selectedFruitTree.y)+1}） /
              ${farmCalendar.year}年目・${farmCalendar.season}${farmCalendar.day}日目
            </p>
            ${selectedFruitTreeProgress?.ready
              ? `<p>成熟済みです。結実季節は<strong>${escapeHtml(selectedFruitTreeDef?.season||"")}</strong>です。水やり・肥料は不要で、季節外でも枯れません。</p>`
              : `<p>成熟まであと <strong>${selectedFruitTreeProgress?.remaining??28}日</strong> です。探索終了時か、ベッドで寝ると1日進みます。</p>`
            }
            <p>未回収の果実：<strong>${selectedFruitTreeProgress?.fruitCount||0} / 7</strong></p>
            ${selectedFruitTreeProgress?.fruitCount>0
              ? `
                <div class="gardenFieldActions">
                  <button type="button" data-action="gardenFruitTreeHarvest"
                    data-garden-x="${selectedFruitTree.x}"
                    data-garden-y="${selectedFruitTree.y}">
                    果実を倉庫へ回収（×${selectedFruitTreeProgress.fruitCount}）
                  </button>
                </div>
                <p>倉庫が満杯の場合、回収できなかった果実は木に残ります。果実が残っている間は撤去できません。</p>
              `
              : `
                <div class="gardenFieldActions">
                  <button type="button" data-action="gardenRemove"
                    data-garden-x="${selectedFruitTree.x}"
                    data-garden-y="${selectedFruitTree.y}">
                    果樹を撤去
                  </button>
                </div>
              `
            }
          </section>
        ` : ""}

      </div>
    `;
  }

  window.EFRGarden={
    dayState,
    dayStateAt,
    weather,
    weatherAt,
    TYPES,
    FACILITY_ICONS,
    ensureBase,
    render,
    place,
    placeFacility,
    remove,
    select,
    selectFacility,
    selectEmptyCell,
    selectFacilityObject,
    startFacilityMove,
    cancelFacilityMove,
    moveSelectedFacility,
    requestFacilityRemoval,
    cancelFacilityRemoval,
    confirmFacilityRemoval,
    selectField,
    selectTree,
    selectFruitTree,
    fruitTreeProgress,
    harvestFruitTree,
    selectFarmMachine,
    startFarmMachine,
    collectFarmMachine,
    selectSeed,
    selectFertilizer,
    plantSeed,
    waterField,
    waterAll,
    clearWiltedCrop,
    fieldProgress,
    calendar,
    get cropCatalog(){return CROP;},
    get fruitTreeCatalog(){return FRUIT_TREES;},
    harvest,
    harvestTree,
    beginExpedition,
    onRaidFinished,
    sleep,
    nextUpgradeCost,
    canUpgrade,
    upgrade,
    sizeLabel(){
      const g=ensureBase();
      return g?`${g.width} × ${g.height}`:"6 × 4";
    },
    get harvestItemNames(){
      return [
        ...Object.values(CROP).map(crop=>crop.harvestName),
        ...Object.values(FRUIT_TREES).map(tree=>tree.fruitName)
      ].filter(name=>typeof name==="string"&&name.length>0);
    },
    get selectedFacilityKey(){
      return selectedFacilityKey;
    },
    get selectedType(){
      return selectedType;
    }
  };
})();
