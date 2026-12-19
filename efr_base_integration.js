/* EFR base/crafting/equipment integration v1 */
(function(){
  "use strict";
  function G(){return window.EFRGame}
  function X(){return window.EFRContentExpansion}
  function clone(x){return x==null?x:JSON.parse(JSON.stringify(x))}
  function log(msg){G()?.logMessage?.(msg)}

  const FACILITIES={
    storage:{
      name:"倉庫",
      desc:"倉庫の運用設備（容量は倉庫Lvで拡張）",
      max:5,
      unlock:1,
      cost:[
        {"鉄くず":3,"木材":2},
        {"木材":5,"布":3,"松材":2,"麻縄":2,"ロープ":1,"釘":2},
        {"木材":6,"金属板":3,"金属部品":2,"杉材":3,"綿布":2,"革":2,"ヒンジ":2},
        {"加工金属":4,"木材":5,"革":3,"集成材":2,"収納ポーチ":2,"ヒンジ":3,"竹材":2,"補強ストラップ":2,"木製フレーム":2,"金属フレーム":1}
      ]
    },
    // ショップと市場は初期から解放し、設備枠（拠点グリッド）には
    // 入れない（2026-12-15 きりあ）。always の施設は建設不要で
    // 常に利用でき、建設パレットにも出ない。レベル・強化も無く、
    // 施設タブの一覧にも出さない（2026-12-17 きりあ）。利用は
    // 上部ナビ（物資：ショップ／市場）から。
    shop:{
      name:"ショップ",
      desc:"買い物画面を開く（雑貨屋・武具屋・魔法店・料理屋）",
      max:1,
      unlock:1,
      always:true,
      cost:[]
    },
    market:{
      name:"市場",
      desc:"相場で売買するフリーマーケット",
      max:1,
      unlock:1,
      always:true,
      cost:[]
    },
    workbench:{
      name:"工作台",
      desc:"簡易武器・消耗品・素材クラフトを強化する",
      max:5,
      unlock:1,
      cost:[
        {"鉄くず":4,"木材":3,"鉄鉱石":2,"釘":3,"鋲":2,"石材":1},
        {"鉄くず":6,"金属板":3,"金属部品":2,"石炭":3,"樫材":2,"ワイヤー":2,"歯車":1},
        {"加工金属":4,"金属パイプ":2,"精密機械部品":2,"鋼材":2,"木製グリップ":2,"リベット":3,"切削油":2,"銅板":2,"工具鋼":1},
        {"加工金属":6,"鉄くず":5,"強化素材":2,"駆動ユニット":2,"バネ鋼材":2,"金属フレーム":2,"潤滑剤":2,"黒檀材":2,"ニッケル合金材":1,"空圧バルブ":1,"タングステン鋼材":1,"金箔パネル":1}
      ]
    },
    workshop:{
      name:"工房",
      desc:"近接武器・銃器・弓・防具の製作設備を強化する",
      max:5,
      unlock:2,
      cost:[
        {"木材":5,"鉄くず":3,"革":2,"牛革":1,"麻布":2,"獣皮":1,"麻縄":1},
        {"木材":6,"高品質金属":3,"金属部品":2,"真鍮材":2,"皮革シート":2,"桐材":2,"染料":1,"特殊接着剤":1,"補強ストラップ":1},
        {"加工金属":4,"木材":5,"精密機械部品":2,"青銅材":2,"補強ベルト":2,"桜材":2,"チェーン":2,"複合繊維材":1,"木工部品":2,"皮革シート":1},
        {"加工金属":6,"木材":5,"強化素材":2,"回路基板":2,"ステンレス鋼":2,"防弾布材":2,"装甲板":1,"紫檀材":2,"チタン合金材":1,"断熱シート":2,"ダイヤモンド":1,"黒檀材":1,"紋章板":1}
      ]
    },
    maintenance:{
      name:"整備台",
      desc:"修理・分解・装備Lv/レアリティ強化と上限解放",
      max:5,
      unlock:1,
      cost:[
        {"鉄くず":5,"金属板":2,"砂鉄":3,"取っ手":1,"磁石":2,"釘":2},
        {"鉄くず":6,"歯車":3,"金属部品":2,"潤滑油":3,"グリース":2,"キャスター":2,"ボルト":2},
        {"加工金属":4,"精密機械部品":2,"工具鋼":2,"油圧シリンダー":1,"パッキン":3,"防錆剤":2,"鉛板":2,"ガスケット":2,"ホース":2,"銅板":1,"懐中時計":2},
        {"加工金属":6,"鉄くず":5,"強化素材":2,"回路基板":2,"タングステン鋼材":2,"サーボユニット":1,"防錆コーティング":2,"フィルター":2,"統合センサー":1,"圧力計":1,"駆動ユニット":1}
      ]
    },
    medical:{
      name:"医療設備",
      desc:"回復アイテムの製作設備を強化する",
      max:5,
      unlock:2,
      cost:[
        {"布":4,"プラスチック":3,"包帯":3,"消毒液":2,"綿布":1},
        {"医療素材":4,"滅菌ガーゼ":3,"金属部品":2,"ゴム手袋":3,"ラテックス":2,"滅菌パック":2,"応急処置素材":2,"ガラス":1},
        {"医療繊維素材":2,"医療素材":5,"精密機械部品":2,"縫合セット":2,"酸素マスク":1,"シリコーン":2,"保存液":2,"輸液チューブ":2,"冷却ジェル":2,"エタノール":1},
        {"加工金属":4,"医療素材":4,"医療キット素材":2,"化学試薬セット":2,"輸液セット":2,"防護スーツ素材":1,"血清":2,"培養キット":1,"ビタミン原末":2,"培養液":2,"絹布":2,"試薬":1}
      ]
    },
    kitchen:{
      name:"調理台",
      desc:"食材と飲料水から料理を作る",
      max:5,
      unlock:1,
      cost:[
        {"木材":4,"鉄くず":3,"調味塩":2,"木炭":2,"石材":1},
        {"金属板":3,"ガラス":3,"金属部品":2,"胡椒":2,"だし素材":2,"粘土":2,"コルク":2,"銅板":1},
        {"加工金属":3,"木材":5,"精密機械部品":2,"醤油":2,"味噌":2,"香辛料":2,"石材":2,"金属板":1},
        {"加工金属":5,"木材":4,"高品質金属":3,"強化素材":2,"金属ケース":2,"干し椎茸":2,"料理酒":2,"みりん":2,"酵母":2,"防水布":2,"ガラス":2}
      ]
    },
    research:{
      name:"研究所",
      desc:"アイテムごとの研究を行いレシピを解放する",
      max:5,
      unlock:1,
      cost:[
        {"ガラス":3,"ケーブル":3,"プラスチック":2,"抵抗器":3,"リード線":2,"銅板":1},
        {"電子部品":4,"ケーブル":3,"金属部品":2,"コンデンサ":3,"ダイオード":2,"記録ユニット":1,"石英":2,"ワイヤー":2},
        {"加工金属":4,"電子制御部品":2,"精密機械部品":2,"制御基板":2,"光ファイバー":2,"シリコンウェハ":1,"硫酸":2,"錫材":2,"電源ユニット":1,"塩酸":1,"真鍮材":1,"大型記録板":1},
        {"加工金属":5,"センサーユニット":2,"回路基板":2,"強化素材":2,"演算ユニット":1,"通信ユニット":1,"水晶":2,"アメジスト":1,"翡翠":1,"金材":1,"GPSモジュール":1,"エメラルド":1,"音響ユニット":1,"プラチナ材":1,"光学ユニット":1}
      ]
    }
  };

  FACILITIES.alchemy={
    name:"錬金台",
    desc:"素材の変換と、薬の調合を行う",
    max:5,
    unlock:2,
    cost:[
      {"ガラス":4,"鉄くず":3,"ワックス":2,"乾燥剤":2,"粘土":1},
      {"ガラス":4,"化学薬品":3,"金属部品":2,"エタノール":2,"硝石":3,"硫黄":2,"工業用塩":2,"コルク":2},
      {"加工金属":4,"精密機械部品":2,"試薬":2,"硬化樹脂材":2,"触媒":1,"黒曜石":1,"銀材":1,"過酸化水素":2,"アセトン":2,"石英":1},
      {"加工金属":6,"化学試薬セット":2,"強化素材":2,"爆薬素材":1,"導電ペースト":2,"琥珀":1,"真珠":1,"ルビー":1,"プラチナ塊":1,"サファイア":1,"ダイヤモンド":1,"極秘文書":1}
    ]
  };

  // 遺物工房（§21.2柱2）: Lv1=浄化、Lv2=再抽選、Lv3=強化。
  // 建設に毒性核、Lv2強化にエネルギー核、Lv3強化に変異核を使う。
  FACILITIES.relicWorkshop={
    name:"遺物工房",
    desc:"遺物の浄化・再抽選・強化",
    max:3,
    unlock:1,
    cost:[
      {"エネルギー核":1,"ガラス":2,"金属板":2},
      {"変異核":1,"加工金属":2,"試薬":2}
    ]
  };

  FACILITIES.command={
    name:"指示台",
    desc:"ペットの固定割り振りと仕事枠を増やす",
    max:5, unlock:1,
    cost:[
      {"木材":8,"鉄くず":4,"布":2},
      {"木材":14,"金属板":4,"革":3,"ボルト":4},
      {"加工金属":4,"木材":10,"電子部品":3,"革":4},
      {"加工金属":6,"高品質金属":4,"回路基板":2,"強化布":3}
    ]
  };
  FACILITIES.barn={
    name:"動物小屋",
    desc:"ペットの生産（牛乳・卵・素材収集）を行う",
    max:5, unlock:1,
    cost:[
      {"木材":12,"布":4,"麻縄":3},
      {"木材":20,"金属板":4,"革":4,"釘":6},
      {"加工金属":4,"木材":16,"ガラス":4,"革":5},
      {"加工金属":6,"高品質金属":4,"強化布":4,"金属フレーム":2}
    ]
  };

  // Training is a placeable, non-upgradable facility; its runtime does not store a level.
  FACILITIES.training={
    name:"訓練場",
    desc:"近接・銃器・弓・魔法を無消費で試せる訓練設備",
    max:1,
    unlock:1,
    cost:[]
  };

  // shop / market は建設対象外（always）。旧セーブで配置済みだった
  // オブジェクトを撤去する際の素材返却にだけ使うため残す。
  const FACILITY_BUILD_COSTS=Object.freeze({
    storage:Object.freeze({}),
    shop:Object.freeze({"木材":2,"鉄くず":1}),
    market:Object.freeze({"木材":6,"鉄くず":4,"布":3}),
    workbench:Object.freeze({"木材":2,"鉄くず":1}),
    workshop:Object.freeze({"木材":2,"革":1}),
    maintenance:Object.freeze({"木材":2,"鉄くず":1}),
    medical:Object.freeze({"木材":2,"布":1}),
    research:Object.freeze({"木材":2,"ガラス":1}),
    training:Object.freeze({"木材":2}),
    kitchen:Object.freeze({"木材":2,"石材":1}),
    alchemy:Object.freeze({"木材":2,"ガラス":1}),
    command:Object.freeze({"木材":6,"鉄くず":2}),
    barn:Object.freeze({"木材":10,"布":2}),
    relicWorkshop:Object.freeze({"毒性核":1,"木材":4,"石材":2})
  });

  const recipeId=name=>"recipe."+encodeURIComponent(String(name));

  function materialItem(name,weight=1,slots=1){
    const rarity=
      Number(
        X()?.materialRarity?.(name) ||
        X()?.catalog?.materialRarity?.(name) ||
        1
      );

    return {
      name,
      kind:"material",
      amount:1,
      slots,
      weight,
      rarity
    };
  }

  // 堆肥は作物別に分けず1種に統一（2026-12-17）。どの収穫物2個からでも作れる。
  const FARM_COMPOST_CROPS=[
    "小麦","ニンジン","ジャガイモ","トマト","トウモロコシ",
    "イチゴ","キャベツ","メロン","ブルーベリー","カボチャ",
    "ナス","クランベリー","ブルージャズ","カリフラワー","コーヒー豆",
    "ニンニク","サヤエンドウ","ケール","パースニップ","ルバーブ",
    "チューリップ","玄米","ホップ","トウガラシ","ポピー",
    "ラディッシュ","赤キャベツ","スターフルーツ","サマースパングル","サマースクワッシュ",
    "ヒマワリ","アマランサス","アーティチョーク","ビーツ","チンゲンサイ",
    "ブロッコリー","フェアリーローズ","ブドウ","サツマイモ","パウダーメロン",
    "古代のフルーツ","サボテンフルーツ","パイナップル","スイートジェムベリー","タロイモの根",
    "茶葉","大根","白菜","ほうれん草","ネギ"
  ];

  const FARM_COMPOST_RECIPES=[{
    name:"堆肥",
    facility:"workbench",
    level:1,
    researchable:false,
    cost:{[FARM_COMPOST_CROPS[0]]:2},
    costAlternatives:FARM_COMPOST_CROPS.map(crop=>({ [crop]:2 })),
    make:()=>materialItem("堆肥",.25,1)
  }];

  const FARM_FERTILIZER_RECIPES=[
    {
      name:"成長肥料",
      facility:"workbench",
      level:1,
      researchable:false,
      cost:{"堆肥":1,"木材":1},
      make:()=>({...materialItem("成長肥料",.25,1),amount:2})
    },
    {
      name:"品質肥料",
      facility:"workbench",
      level:1,
      researchable:false,
      cost:{"堆肥":1,"トマト":1},
      make:()=>({...materialItem("品質肥料",.25,1),amount:2})
    }
  ];

  // 属性の杖：魔法モジュールの杖生成を使い、属性スペルを固定で持たせる
  const makeElementalStaff=(name,spellIds,damage)=>()=>{
    const staff=window.EFRMagic?.makeStaff?.()||{
      name,kind:"weapon",slotType:"weapon",magicStaff:true,
      range:330,cooldown:1.2,weight:2,slots:2,gridW:1,gridH:3
    };
    staff.name=name;
    staff.damage=damage;
    staff.baseDamage=damage;
    staff.weaponLevel=1;
    staff.rarity=3;
    staff.durability=100;
    staff.maxDurability=100;
    staff.gridW=1;
    staff.gridH=3;
    staff.lockedSpells=spellIds.slice();
    staff.construction=spellIds.map(id=>({kind:"spell",id}));
    staff.spells=spellIds.map(id=>({id}));
    window.EFRMagic?.ensureStaff?.(staff);
    return staff;
  };

  const EXTRA_RECIPES=[
    /* --- 調理台の料理 --- */
    {name:"焼きニンジン",facility:"kitchen",level:1,researchable:false,cost:{"ニンジン":1},make:()=>({name:"焼きニンジン",kind:"heal",value:15,foodRestore:35,waterRestore:0,foodBuff:{name:"攻撃強化",duration:120,damageMultiplier:1.12},weight:.25,slots:1,gridW:1,gridH:1})},
    {name:"焼きジャガイモ",facility:"kitchen",level:1,researchable:false,cost:{"ジャガイモ":1},make:()=>({name:"焼きジャガイモ",kind:"heal",value:15,foodRestore:40,waterRestore:0,foodBuff:{name:"防御強化",duration:120,damageReduction:.12},weight:.25,slots:1,gridW:1,gridH:1})},
    {name:"小麦粥",facility:"kitchen",level:1,researchable:false,cost:{"小麦":1,"飲料水":1},make:()=>({name:"小麦粥",kind:"heal",value:15,foodRestore:35,waterRestore:20,foodBuff:{name:"活力",duration:120,speedMultiplier:1.10},weight:.35,slots:1,gridW:1,gridH:1})},
    {name:"野菜スープ",facility:"kitchen",level:1,researchable:false,cost:{"ニンジン":1,"ジャガイモ":1,"飲料水":1},make:()=>({name:"野菜スープ",kind:"heal",value:15,foodRestore:30,waterRestore:35,foodBuff:{name:"滋養",duration:120,damageMultiplier:1.05,damageReduction:.05,speedMultiplier:1.05},weight:.45,slots:1,gridW:1,gridH:1})},
    {name:"トマトスープ",facility:"kitchen",level:2,researchable:false,cost:{"トマト":1,"飲料水":1},make:()=>({name:"トマトスープ",kind:"heal",value:15,foodRestore:35,waterRestore:25,foodBuff:{name:"活性",duration:120,damageMultiplier:1.05},weight:.4,slots:1,gridW:1,gridH:1})},
    {name:"コーンポタージュ",facility:"kitchen",level:3,researchable:false,cost:{"トウモロコシ":1,"飲料水":1},make:()=>({name:"コーンポタージュ",kind:"heal",value:15,foodRestore:45,waterRestore:25,foodBuff:{name:"持久",duration:120,damageReduction:.08},weight:.4,slots:1,gridW:1,gridH:1})},
    {name:"野菜たっぷりシチュー",facility:"kitchen",level:4,researchable:false,cost:{"ニンジン":1,"ジャガイモ":1,"トマト":1,"飲料水":1},make:()=>({name:"野菜たっぷりシチュー",kind:"heal",value:15,foodRestore:50,waterRestore:30,foodBuff:{name:"滋養強化",duration:120,damageMultiplier:1.05,damageReduction:.05,speedMultiplier:1.05},weight:.55,slots:1,gridW:1,gridH:1})},
    {name:"特製サバイバル定食",facility:"kitchen",level:5,researchable:false,cost:{"小麦":1,"ニンジン":1,"トマト":1,"トウモロコシ":1,"飲料水":2},make:()=>({name:"特製サバイバル定食",kind:"heal",value:15,foodRestore:65,waterRestore:45,foodBuff:{name:"活力充填",duration:120,damageMultiplier:1.08,damageReduction:.08,speedMultiplier:1.08},weight:.75,slots:1,gridW:1,gridH:1})},
    {name:"パン",facility:"kitchen",level:2,researchable:false,cost:{"小麦粉":1,"飲料水":1},make:()=>({name:"パン",kind:"heal",value:15,foodRestore:50,waterRestore:10,foodBuff:{name:"持久",duration:120,damageReduction:.06},weight:.4,slots:1,gridW:1,gridH:1})},
    {name:"コーンブレッド",facility:"kitchen",level:2,researchable:false,cost:{"コーンミール":1,"飲料水":1},make:()=>({name:"コーンブレッド",kind:"heal",value:15,foodRestore:45,waterRestore:10,foodBuff:{name:"活力",duration:120,speedMultiplier:1.08},weight:.4,slots:1,gridW:1,gridH:1})},
    {name:"チーズ",facility:"kitchen",level:1,researchable:false,cost:{"牛乳":1},make:()=>materialItem("チーズ",.25,1)},
    {name:"マヨネーズ",facility:"kitchen",level:1,researchable:false,cost:{"卵":1,"油":1},make:()=>materialItem("マヨネーズ",.25,1)},
    {name:"酢",facility:"kitchen",level:1,researchable:false,cost:{"玄米":1},make:()=>materialItem("酢",.25,1)},
    {name:"砂糖",facility:"kitchen",level:1,researchable:false,cost:{"ビーツ":1},make:()=>materialItem("砂糖",.25,1)},
    {name:"油",facility:"kitchen",level:1,researchable:false,cost:{"ヒマワリ":1},make:()=>materialItem("油",.25,1)},
    {name:"目玉焼き",facility:"kitchen",level:1,researchable:false,cost:{"卵":1},make:()=>({"name":"目玉焼き","kind":"heal","value":7,"foodRestore":10,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"オムレツ",facility:"kitchen",level:3,researchable:false,cost:{"卵":1,"牛乳":1},make:()=>({"name":"オムレツ","kind":"heal","value":15,"foodRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"サラダ",facility:"kitchen",level:2,researchable:false,cost:{"山菜":2,"酢":1},make:()=>({"name":"サラダ","kind":"heal","value":17,"foodRestore":23,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"カリフラワーのチーズ焼き",facility:"kitchen",level:4,researchable:false,cost:{"カリフラワー":1,"チーズ":1},make:()=>({"name":"カリフラワーのチーズ焼き","kind":"heal","value":21,"foodRestore":28,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"焼き魚",facility:"kitchen",level:2,researchable:false,cost:{"魚":2,"小麦粉":1},make:()=>({"name":"焼き魚","kind":"heal","value":11,"foodRestore":15,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"パースニップのスープ",facility:"kitchen",level:3,researchable:false,cost:{"パースニップ":1,"牛乳":1,"酢":1},make:()=>({"name":"パースニップのスープ","kind":"heal","value":13,"foodRestore":17,"waterRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"野菜のシチュー",facility:"kitchen",level:3,researchable:false,cost:{"トマト":1,"ビーツ":1},make:()=>({"name":"野菜のシチュー","kind":"heal","value":25,"foodRestore":33,"waterRestore":20,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"朝食セット",facility:"kitchen",level:5,researchable:false,cost:{"卵":2,"牛乳":1,"ジャガイモ":1,"油":1,"小麦粉":1},make:()=>({"name":"朝食セット","kind":"heal","value":30,"foodRestore":50,"weight":0.7,"slots":1,"gridW":1,"gridH":1})},
    {name:"イカフライ",facility:"kitchen",level:3,researchable:false,cost:{"魚":1,"小麦粉":1,"油":1},make:()=>({"name":"イカフライ","kind":"heal","value":12,"foodRestore":16,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"おかしなパン",facility:"kitchen",level:4,researchable:false,cost:{"小麦粉":1,"貝":1,"マヨネーズ":1},make:()=>({"name":"おかしなパン","kind":"heal","value":15,"foodRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"ラッキーランチ",facility:"kitchen",level:4,researchable:false,cost:{"魚":1,"コーンミール":1,"ブルージャズ":1},make:()=>({"name":"ラッキーランチ","kind":"heal","value":15,"foodRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"ラッキーランチ","duration":600,damageMultiplier:1.06}})},
    {name:"キノコいため",facility:"kitchen",level:4,researchable:false,cost:{"キノコ":2,"油":1},make:()=>({"name":"キノコいため","kind":"heal","value":20,"foodRestore":27,"weight":0.5,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"キノコいため","duration":420,damageMultiplier:1.08}})},
    {name:"ピザ",facility:"kitchen",level:4,researchable:false,cost:{"小麦粉":1,"トマト":1,"チーズ":1},make:()=>({"name":"ピザ","kind":"heal","value":22,"foodRestore":30,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"マメのシチュー",facility:"kitchen",level:2,researchable:false,cost:{"サヤエンドウ":2},make:()=>({"name":"マメのシチュー","kind":"heal","value":19,"foodRestore":31,"waterRestore":20,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"サツマイモのミツがけ",facility:"kitchen",level:4,researchable:false,cost:{"サツマイモ":1,"砂糖":1},make:()=>({"name":"サツマイモのミツがけ","kind":"heal","value":30,"foodRestore":40,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"コイのびっくり揚げ",facility:"kitchen",level:3,researchable:false,cost:{"魚":4},make:()=>({"name":"コイのびっくり揚げ","kind":"heal","value":13,"foodRestore":18,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"ハッシュドポテト",facility:"kitchen",level:3,researchable:false,cost:{"ジャガイモ":1,"油":1},make:()=>({"name":"ハッシュドポテト","kind":"heal","value":13,"foodRestore":18,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"パンケーキ",facility:"kitchen",level:2,researchable:false,cost:{"小麦粉":1,"卵":1},make:()=>({"name":"パンケーキ","kind":"heal","value":13,"foodRestore":18,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"サーモンディナー",facility:"kitchen",level:4,researchable:false,cost:{"魚":1,"アマランサス":1,"ケール":1,"レモン":1},make:()=>({"name":"サーモンディナー","kind":"heal","value":19,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"フィッシュタコス",facility:"kitchen",level:5,researchable:false,cost:{"魚":1,"コーンミール":1,"赤キャベツ":1,"マヨネーズ":1},make:()=>({"name":"フィッシュタコス","kind":"heal","value":25,"foodRestore":33,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"バスのサクサク揚げ",facility:"kitchen",level:3,researchable:false,cost:{"魚":1,"小麦粉":1,"油":1},make:()=>({"name":"バスのサクサク揚げ","kind":"heal","value":13,"foodRestore":18,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"揚げトウガラシ",facility:"kitchen",level:4,researchable:false,cost:{"トウガラシ":1,"チーズ":1},make:()=>({"name":"揚げトウガラシ","kind":"heal","value":19,"foodRestore":26,"weight":0.5,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"揚げトウガラシ","duration":420,speedMultiplier:1.2}})},
    {name:"トムカーガイ",facility:"kitchen",level:4,researchable:false,cost:{"ココナッツ":1,"貝":1,"キノコ":1},make:()=>({"name":"トムカーガイ","kind":"heal","value":26,"foodRestore":41,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"マスのスープ",facility:"kitchen",level:2,researchable:false,cost:{"魚":1,"海藻":1},make:()=>({"name":"マスのスープ","kind":"heal","value":15,"foodRestore":20,"waterRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"チョコレートケーキ",facility:"kitchen",level:4,researchable:false,cost:{"小麦粉":1,"砂糖":1,"卵":1},make:()=>({"name":"チョコレートケーキ","kind":"heal","value":22,"foodRestore":30,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"ピンクのケーキ",facility:"kitchen",level:5,researchable:false,cost:{"メロン":1,"小麦粉":1,"砂糖":1,"卵":1},make:()=>({"name":"ピンクのケーキ","kind":"heal","value":37,"foodRestore":50,"weight":0.7,"slots":1,"gridW":1,"gridH":1})},
    {name:"ルバーブのパイ",facility:"kitchen",level:5,researchable:false,cost:{"ルバーブ":1,"小麦粉":1,"砂糖":1},make:()=>({"name":"ルバーブのパイ","kind":"heal","value":32,"foodRestore":43,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"クッキー",facility:"kitchen",level:3,researchable:false,cost:{"小麦粉":1,"砂糖":1,"卵":1},make:()=>({"name":"クッキー","kind":"heal","value":13,"foodRestore":18,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"スパゲッティ",facility:"kitchen",level:3,researchable:false,cost:{"小麦粉":1,"トマト":1},make:()=>({"name":"スパゲッティ","kind":"heal","value":11,"foodRestore":15,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"ウナギフライ",facility:"kitchen",level:3,researchable:false,cost:{"魚":1,"油":1},make:()=>({"name":"ウナギフライ","kind":"heal","value":11,"foodRestore":15,"weight":0.3,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"ウナギフライ","duration":420,damageMultiplier:1.02}})},
    {name:"ピリ辛ウナギ",facility:"kitchen",level:3,researchable:false,cost:{"魚":1,"トウガラシ":1},make:()=>({"name":"ピリ辛ウナギ","kind":"heal","value":17,"foodRestore":23,"weight":0.3,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"ピリ辛ウナギ","duration":420,damageMultiplier:1.02,speedMultiplier:1.2}})},
    {name:"刺し身",facility:"kitchen",level:2,researchable:false,cost:{"魚":1},make:()=>({"name":"刺し身","kind":"heal","value":11,"foodRestore":15,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"ニジマスの塩焼き",facility:"kitchen",level:3,researchable:false,cost:{"ニジマス":2},make:()=>({"name":"ニジマスの塩焼き","kind":"heal","value":18,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"黄金魚の刺し身",facility:"kitchen",level:4,researchable:false,cost:{"黄金魚":1},make:()=>({"name":"黄金魚の刺し身","kind":"heal","value":40,"foodRestore":30,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"コイの塩焼き",facility:"kitchen",level:2,researchable:false,cost:{"コイ":2},make:()=>({"name":"コイの塩焼き","kind":"heal","value":14,"foodRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"アユの塩焼き",facility:"kitchen",level:3,researchable:false,cost:{"アユ":2},make:()=>({"name":"アユの塩焼き","kind":"heal","value":17,"foodRestore":23,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"フナの唐揚げ",facility:"kitchen",level:2,researchable:false,cost:{"フナ":2},make:()=>({"name":"フナの唐揚げ","kind":"heal","value":13,"foodRestore":18,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"ブラックバスのムニエル",facility:"kitchen",level:3,researchable:false,cost:{"ブラックバス":1,"小麦粉":1},make:()=>({"name":"ブラックバスのムニエル","kind":"heal","value":18,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"ヤマメの刺し身",facility:"kitchen",level:3,researchable:false,cost:{"ヤマメ":1},make:()=>({"name":"ヤマメの刺し身","kind":"heal","value":20,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"ウナギの蒲焼き",facility:"kitchen",level:4,researchable:false,cost:{"ウナギ":1,"醤油":1},make:()=>({"name":"ウナギの蒲焼き","kind":"heal","value":28,"foodRestore":35,"weight":0.5,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"ウナギの蒲焼き","duration":420,"damageMultiplier":1.05}})},
    {name:"ナマズのフライ",facility:"kitchen",level:3,researchable:false,cost:{"ナマズ":1,"小麦粉":1,"油":1},make:()=>({"name":"ナマズのフライ","kind":"heal","value":22,"foodRestore":28,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"巻きずし",facility:"kitchen",level:4,researchable:false,cost:{"魚":1,"海藻":1,"玄米":1},make:()=>({"name":"巻きずし","kind":"heal","value":15,"foodRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"トルティーヤ",facility:"kitchen",level:1,researchable:false,cost:{"トウモロコシ":1},make:()=>({"name":"トルティーヤ","kind":"heal","value":7,"foodRestore":10,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"レッドサラダ",facility:"kitchen",level:5,researchable:false,cost:{"赤キャベツ":1,"ラディッシュ":1},make:()=>({"name":"レッドサラダ","kind":"heal","value":36,"foodRestore":58,"weight":0.7,"slots":1,"gridW":1,"gridH":1})},
    {name:"ナスのチーズ焼き",facility:"kitchen",level:4,researchable:false,cost:{"ナス":1,"トマト":1},make:()=>({"name":"ナスのチーズ焼き","kind":"heal","value":26,"foodRestore":35,"weight":0.5,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"ナスのチーズ焼き","duration":279,damageReduction:0.15}})},
    {name:"ライスプディング",facility:"kitchen",level:4,researchable:false,cost:{"牛乳":1,"砂糖":1,"玄米":1},make:()=>({"name":"ライスプディング","kind":"heal","value":17,"foodRestore":23,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"アイスクリーム",facility:"kitchen",level:3,researchable:false,cost:{"牛乳":1,"砂糖":1},make:()=>({"name":"アイスクリーム","kind":"heal","value":15,"foodRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"ブルーベリータルト",facility:"kitchen",level:3,researchable:false,cost:{"ブルーベリー":1,"小麦粉":1,"砂糖":1,"卵":1},make:()=>({"name":"ブルーベリータルト","kind":"heal","value":19,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"秋のめぐみ",facility:"kitchen",level:5,researchable:false,cost:{"サツマイモ":1,"カボチャ":1},make:()=>({"name":"秋のめぐみ","kind":"heal","value":33,"foodRestore":44,"weight":0.5,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"秋のめぐみ","duration":461,damageReduction:0.1}})},
    {name:"カボチャのスープ",facility:"kitchen",level:4,researchable:false,cost:{"カボチャ":1,"牛乳":1},make:()=>({"name":"カボチャのスープ","kind":"heal","value":30,"foodRestore":40,"waterRestore":20,"weight":0.5,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"カボチャのスープ","duration":461,damageMultiplier:1.04,damageReduction:0.1}})},
    {name:"パワフルいため",facility:"kitchen",level:4,researchable:false,cost:{"チンゲンサイ":1,"クランベリー":1,"アーティチョーク":1},make:()=>({"name":"パワフルいため","kind":"heal","value":24,"foodRestore":40,"weight":0.5,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"パワフルいため","duration":210,speedMultiplier:1.2}})},
    {name:"クランベリーソース",facility:"kitchen",level:3,researchable:false,cost:{"クランベリー":1,"砂糖":1},make:()=>({"name":"クランベリーソース","kind":"heal","value":19,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"肉づめ",facility:"kitchen",level:3,researchable:false,cost:{"小麦粉":1,"クランベリー":1,"木の実":1},make:()=>({"name":"肉づめ","kind":"heal","value":25,"foodRestore":34,"weight":0.5,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"肉づめ","duration":335,damageReduction:0.1}})},
    {name:"牧場主のランチ",facility:"kitchen",level:3,researchable:false,cost:{"卵":1,"牛乳":1,"パースニップ":1},make:()=>({"name":"牧場主のランチ","kind":"heal","value":30,"foodRestore":40,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"サバイバルバーガー",facility:"kitchen",level:3,researchable:false,cost:{"小麦粉":1,"山菜":1,"ナス":1},make:()=>({"name":"サバイバルバーガー","kind":"heal","value":19,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"おさかな定食",facility:"kitchen",level:4,researchable:false,cost:{"魚":2,"ジャガイモ":1,"油":1},make:()=>({"name":"おさかな定食","kind":"heal","value":22,"foodRestore":30,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"マインキャンディ",facility:"kitchen",level:4,researchable:false,cost:{"山菜":2,"砂糖":1,"牛乳":1},make:()=>({"name":"マインキャンディ","kind":"heal","value":19,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"根菜盛り",facility:"kitchen",level:2,researchable:false,cost:{"山菜":1,"大根":1},make:()=>({"name":"根菜盛り","kind":"heal","value":19,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"根菜盛り","duration":335,damageMultiplier:1.12}})},
    {name:"トリプルショットエスプレッソ",facility:"kitchen",level:5,researchable:false,cost:{"コーヒー豆":3},make:()=>({"name":"トリプルショットエスプレッソ","kind":"heal","value":5,"foodRestore":10,"waterRestore":10,"weight":0.3,"slots":1,"gridW":1,"gridH":1,"drinkBuff":{"name":"トリプルショットエスプレッソ","duration":252,speedMultiplier:1.2}})},
    {name:"海の泡プリン",facility:"kitchen",level:4,researchable:false,cost:{"魚":3},make:()=>({"name":"海の泡プリン","kind":"heal","value":26,"foodRestore":35,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"藻のスープ",facility:"kitchen",level:2,researchable:false,cost:{"海藻":4},make:()=>({"name":"藻のスープ","kind":"heal","value":11,"foodRestore":15,"waterRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"澄んだスープ",facility:"kitchen",level:3,researchable:false,cost:{"海藻":2},make:()=>({"name":"澄んだスープ","kind":"heal","value":19,"foodRestore":25,"waterRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"プラムプディング",facility:"kitchen",level:4,researchable:false,cost:{"スモモ":2,"小麦粉":1,"砂糖":1},make:()=>({"name":"プラムプディング","kind":"heal","value":26,"foodRestore":35,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"アーティチョークディップ",facility:"kitchen",level:4,researchable:false,cost:{"アーティチョーク":1,"牛乳":1},make:()=>({"name":"アーティチョークディップ","kind":"heal","value":15,"foodRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"野菜いため",facility:"kitchen",level:4,researchable:false,cost:{"山菜":1,"キノコ":1,"ケール":1,"油":1},make:()=>({"name":"野菜いため","kind":"heal","value":30,"foodRestore":40,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"焼きヘーゼルナッツ",facility:"kitchen",level:4,researchable:false,cost:{"木の実":3},make:()=>({"name":"焼きヘーゼルナッツ","kind":"heal","value":26,"foodRestore":35,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"パンプキンパイ",facility:"kitchen",level:5,researchable:false,cost:{"カボチャ":1,"小麦粉":1,"牛乳":1,"砂糖":1},make:()=>({"name":"パンプキンパイ","kind":"heal","value":34,"foodRestore":45,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"ラディッシュサラダ",facility:"kitchen",level:4,researchable:false,cost:{"油":1,"酢":1,"ラディッシュ":1},make:()=>({"name":"ラディッシュサラダ","kind":"heal","value":30,"foodRestore":40,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"フルーツサラダ",facility:"kitchen",level:5,researchable:false,cost:{"ブルーベリー":1,"メロン":1,"アプリコット":1},make:()=>({"name":"フルーツサラダ","kind":"heal","value":39,"foodRestore":53,"weight":0.7,"slots":1,"gridW":1,"gridH":1})},
    {name:"ブラックベリーパイ",facility:"kitchen",level:4,researchable:false,cost:{"クランベリー":2,"砂糖":1,"小麦粉":1},make:()=>({"name":"ブラックベリーパイ","kind":"heal","value":26,"foodRestore":35,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"クランベリーキャンディ",facility:"kitchen",level:3,researchable:false,cost:{"クランベリー":1,"リンゴ":1,"砂糖":1},make:()=>({"name":"クランベリーキャンディ","kind":"heal","value":19,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"ブルスケッタ",facility:"kitchen",level:4,researchable:false,cost:{"小麦粉":1,"油":1,"トマト":1},make:()=>({"name":"ブルスケッタ","kind":"heal","value":17,"foodRestore":23,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"コールスロー",facility:"kitchen",level:4,researchable:false,cost:{"赤キャベツ":1,"酢":1,"マヨネーズ":1},make:()=>({"name":"コールスロー","kind":"heal","value":32,"foodRestore":43,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"フィドルヘッドのリゾット",facility:"kitchen",level:5,researchable:false,cost:{"油":1,"山菜":1,"ニンニク":1},make:()=>({"name":"フィドルヘッドのリゾット","kind":"heal","value":34,"foodRestore":45,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"ポピーシードマフィン",facility:"kitchen",level:4,researchable:false,cost:{"ポピー":1,"小麦粉":1,"砂糖":1},make:()=>({"name":"ポピーシードマフィン","kind":"heal","value":22,"foodRestore":30,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"クラムチャウダー",facility:"kitchen",level:3,researchable:false,cost:{"貝":1,"牛乳":1},make:()=>({"name":"クラムチャウダー","kind":"heal","value":34,"foodRestore":45,"waterRestore":20,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"魚のシチュー",facility:"kitchen",level:3,researchable:false,cost:{"貝":3,"トマト":1},make:()=>({"name":"魚のシチュー","kind":"heal","value":34,"foodRestore":45,"waterRestore":20,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"エスカルゴ",facility:"kitchen",level:3,researchable:false,cost:{"貝":1,"ニンニク":1},make:()=>({"name":"エスカルゴ","kind":"heal","value":34,"foodRestore":45,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"ロブスターのビスク",facility:"kitchen",level:4,researchable:false,cost:{"貝":1,"牛乳":1},make:()=>({"name":"ロブスターのビスク","kind":"heal","value":34,"foodRestore":55,"waterRestore":20,"weight":0.7,"slots":1,"gridW":1,"gridH":1})},
    {name:"メープルバー",facility:"kitchen",level:4,researchable:false,cost:{"メープルシロップ":1,"砂糖":1,"小麦粉":1},make:()=>({"name":"メープルバー","kind":"heal","value":34,"foodRestore":45,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"クラブケーキ",facility:"kitchen",level:4,researchable:false,cost:{"貝":1,"小麦粉":1,"卵":1,"油":1},make:()=>({"name":"クラブケーキ","kind":"heal","value":34,"foodRestore":45,"weight":0.5,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"クラブケーキ","duration":600,damageReduction:0.05,speedMultiplier:1.2}})},
    {name:"エビのカクテル",facility:"kitchen",level:3,researchable:false,cost:{"トマト":1,"貝":1,"山菜":1},make:()=>({"name":"エビのカクテル","kind":"heal","value":34,"foodRestore":45,"weight":0.5,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"エビのカクテル","duration":600,damageMultiplier:1.02}})},
    {name:"ジンジャーエール",facility:"kitchen",level:4,researchable:false,cost:{"ショウガ":3,"砂糖":1},make:()=>({"name":"ジンジャーエール","kind":"heal","value":9,"foodRestore":13,"waterRestore":13,"weight":0.3,"slots":1,"gridW":1,"gridH":1,"drinkBuff":{"name":"ジンジャーエール","duration":300,damageMultiplier:1.02}})},
    {name:"バナナプリン",facility:"kitchen",level:4,researchable:false,cost:{"バナナ":1,"砂糖":1},make:()=>({"name":"バナナプリン","kind":"heal","value":19,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"バナナプリン","duration":301,damageMultiplier:1.02,damageReduction:0.05}})},
    {name:"マンゴーライス",facility:"kitchen",level:4,researchable:false,cost:{"マンゴー":1,"ココナッツ":1,"玄米":1},make:()=>({"name":"マンゴーライス","kind":"heal","value":17,"foodRestore":23,"weight":0.3,"slots":1,"gridW":1,"gridH":1,"foodBuff":{"name":"マンゴーライス","duration":301,damageReduction:0.15}})},
    {name:"ポイ",facility:"kitchen",level:5,researchable:false,cost:{"タロイモの根":4},make:()=>({"name":"ポイ","kind":"heal","value":11,"foodRestore":15,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"トロピカルカレー",facility:"kitchen",level:5,researchable:false,cost:{"ココナッツ":1,"パイナップル":1,"トウガラシ":1},make:()=>({"name":"トロピカルカレー","kind":"heal","value":22,"foodRestore":30,"weight":0.5,"slots":1,"gridW":1,"gridH":1})},
    {name:"イカスミのラビオリ",facility:"kitchen",level:3,researchable:false,cost:{"魚":1,"小麦粉":1,"トマト":1},make:()=>({"name":"イカスミのラビオリ","kind":"heal","value":19,"foodRestore":25,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},
    {name:"コケのスープ",facility:"kitchen",level:2,researchable:false,cost:{"山菜":20},make:()=>({"name":"コケのスープ","kind":"heal","value":10,"foodRestore":14,"waterRestore":20,"weight":0.3,"slots":1,"gridW":1,"gridH":1})},

    /* --- 弾薬 --- */
    {name:"矢",facility:"workbench",level:1,cost:{"木材":1,"鉄くず":1},make:()=>({name:"矢",kind:"ammo",ammoType:"矢",ammoLevel:1,ammoKind:"FMJ",ammoUnitWeight:.020,amount:12,weight:.24,slots:1})},
    {name:"釣り竿",facility:"workbench",level:1,researchable:false,cost:{"木材":3,"麻縄":2,"鉄くず":1},make:()=>({name:"釣り竿",kind:"tool",value:15,weight:.5,slots:1,gridW:1,gridH:1})},
    {name:"ミミズ",facility:"workbench",level:1,researchable:false,cost:{"木材":1},make:()=>({name:"ミミズ",kind:"material",amount:2,rarity:1,value:0,weight:.1,slots:1,gridW:1,gridH:1})},
    {name:"練り餌",facility:"workbench",level:1,researchable:false,cost:{"小麦粉":1},make:()=>({name:"練り餌",kind:"material",amount:3,rarity:1,value:0,weight:.1,slots:1,gridW:1,gridH:1})},
    {name:"棍棒",facility:"workbench",level:1,researchable:false,cost:{"木材":2},make:()=>({name:"棍棒",kind:"weapon",damage:12,range:40,cooldown:.48,knockback:2,weight:1.2,slots:1,durability:50,maxDurability:50})},
    {name:"斧",facility:"workbench",level:1,researchable:false,cost:{"木材":1,"鉄くず":1},make:()=>({name:"斧",kind:"weapon",damage:11,range:42,cooldown:.55,knockback:2,weight:1.5,slots:1,durability:60,maxDurability:60})},

    /* --- 近接武器 --- */
    {name:"ナイフ",facility:"workshop",level:1,researchable:false,cost:{"鉄くず":2},make:()=>({name:"ナイフ",kind:"weapon",damage:22,range:42,cooldown:.22,knockback:8,weight:.8,slots:1,durability:60,maxDurability:60})},
    {name:"ショートソード",facility:"workshop",level:1,researchable:false,cost:{"鉄くず":3,"革":1,"木材":1,"木製グリップ":1},make:()=>({name:"ショートソード",kind:"weapon",damage:26,range:46,cooldown:.3,knockback:8,weight:1.2,slots:1,durability:70,maxDurability:70})},
    {name:"鉄パイプ",facility:"workshop",level:1,researchable:false,cost:{"鉄くず":3},make:()=>({name:"鉄パイプ",kind:"weapon",damage:30,range:48,cooldown:.55,knockback:22,weight:1.8,slots:2,durability:70,maxDurability:70})},
    {name:"バット",facility:"workshop",level:2,cost:{"木材":3,"鉄くず":1,"竹材":1},make:()=>({name:"バット",kind:"weapon",damage:34,range:48,cooldown:.58,knockback:10,weight:2.2,slots:2,durability:80,maxDurability:80})},
    {name:"ハンマー",facility:"workshop",level:1,cost:{"木材":1,"鉄くず":4,"ボルト":2,"樫材":1},make:()=>({name:"ハンマー",kind:"weapon",damage:42,range:42,cooldown:.72,knockback:18,weight:2.8,slots:2,durability:75,maxDurability:75})},
    {name:"手斧",facility:"workshop",level:2,cost:{"木材":1,"鉄くず":5,"高品質金属":1,"鋼材":1},make:()=>({name:"手斧",kind:"weapon",damage:46,range:45,cooldown:.64,knockback:20,weight:2.5,slots:2,durability:70,maxDurability:70})},
    {name:"マチェット",facility:"workshop",level:2,cost:{"鉄くず":5,"高品質金属":1,"革":1,"牛革":1},make:()=>({name:"マチェット",kind:"weapon",damage:38,range:52,cooldown:.42,knockback:12,weight:2,durability:85,maxDurability:85,slots:2})},
    {name:"ロングソード",facility:"workshop",level:2,cost:{"鉄くず":4,"高品質金属":1,"革":1,"木材":2,"皮革シート":1},make:()=>({name:"ロングソード",kind:"weapon",damage:42,range:54,cooldown:.5,knockback:12,weight:2.2,slots:2,durability:90,maxDurability:90})},
    {name:"槍",facility:"workshop",level:2,cost:{"木材":2,"鉄くず":3,"籐材":1},make:()=>({name:"槍",kind:"weapon",damage:30,range:70,cooldown:0.6,knockback:6,weight:2.0,durability:70,maxDurability:70,slots:2})},
    {name:"トンファー",facility:"workshop",level:2,cost:{"木材":2,"革":1,"檜材":1},make:()=>({name:"トンファー",kind:"weapon",damage:24,range:40,cooldown:0.3,knockback:4,weight:1.2,durability:80,maxDurability:80,slots:1})},
    {name:"戦斧",facility:"workshop",level:3,cost:{"鉄くず":4,"高品質金属":2,"木材":1,"バネ鋼材":1},make:()=>({name:"戦斧",kind:"weapon",damage:52,range:46,cooldown:0.7,knockback:18,weight:3.0,durability:70,maxDurability:70,slots:2})},
    {name:"モーニングスター",facility:"workshop",level:3,cost:{"鉄くず":5,"高品質金属":1,"ボルト":2,"チェーン":1,"蛇革":1},make:()=>({name:"モーニングスター",kind:"weapon",damage:48,range:44,cooldown:0.8,knockback:20,weight:3.2,durability:75,maxDurability:75,slots:2})},
    {name:"大剣",facility:"workshop",level:3,cost:{"高品質金属":3,"鉄くず":3,"革":1,"真鍮材":1},make:()=>({name:"大剣",kind:"weapon",damage:58,range:56,cooldown:0.95,knockback:16,weight:3.6,durability:80,maxDurability:80,slots:2})},
    {name:"薙刀",facility:"workshop",level:4,cost:{"木材":2,"高品質金属":2,"鉄くず":2,"桜材":1},make:()=>({name:"薙刀",kind:"weapon",damage:44,range:62,cooldown:0.65,knockback:10,weight:2.4,durability:75,maxDurability:75,slots:2})},

    /* --- 銃器 --- */
    {name:"ハンドガン",facility:"workshop",level:1,cost:{"鉄くず":3,"金属板":1,"高品質金属":1,"ネジ":3,"グリース":1},make:()=>({name:"ハンドガン",kind:"firearm",damage:28,range:250,cooldown:.32,magSize:12,ammoType:"9mm",weight:1.4,durability:70,maxDurability:70,ammo:0,mods:[],slots:2})},
    {name:"SMG",facility:"workshop",level:2,cost:{"鉄くず":4,"金属パイプ":1,"高品質金属":2,"ネジ":4,"電子部品":1,"スイッチ":1},make:()=>({name:"SMG",kind:"firearm",damage:18,range:260,cooldown:.11,magSize:30,ammoType:"9mm",weight:2.8,durability:90,maxDurability:90,ammo:0,mods:[],slots:3})},
    {name:"ショットガン",facility:"workshop",level:2,cost:{"鉄くず":4,"金属板":1,"高品質金属":2,"木材":2,"ネジ":4,"金属パイプ":1,"リベット":2},make:()=>({name:"ショットガン",kind:"firearm",damage:52,range:190,cooldown:.8,magSize:6,ammoType:"12ゲージ",pellets:6,weight:4.2,durability:80,maxDurability:80,ammo:0,mods:[],slots:3})},
    {name:"アサルトライフル",facility:"workshop",level:3,cost:{"鉄くず":5,"高品質金属":4,"電子部品":2,"ネジ":5,"金属パイプ":2,"制御基板":1},make:()=>({name:"アサルトライフル",kind:"firearm",damage:24,range:300,cooldown:.14,magSize:30,ammoType:"5.56mm",weight:3.6,durability:100,maxDurability:100,ammo:0,mods:[],slots:3})},
    {name:"マークスマンライフル",facility:"workshop",level:3,cost:{"鉄くず":10,"高品質金属":5,"電子部品":2,"ボルト":4,"光ファイバー":1},make:()=>({name:"マークスマンライフル",kind:"firearm",damage:48,range:420,cooldown:.55,magSize:10,ammoType:"7.62mm",weight:4.4,durability:110,maxDurability:110,ammo:0,mods:[],slots:3})},
    {name:"スナイパーライフル",facility:"workshop",level:3,cost:{"鉄くず":12,"高品質金属":5,"電子部品":2,"ボルト":5,"工具鋼":1,"カメラモジュール":1},make:()=>({name:"スナイパーライフル",kind:"firearm",damage:95,range:650,cooldown:1.15,magSize:5,ammoType:"7.62mm",weight:6.2,durability:115,maxDurability:115,ammo:0,mods:[],slots:3})},
    {name:"ボルトアクション",facility:"workshop",level:3,cost:{"鉄くず":14,"高品質金属":6,"木材":2,"ボルト":6,"工具鋼":1,"強化木材":1},make:()=>({name:"ボルトアクション",kind:"firearm",damage:125,range:720,cooldown:1.45,magSize:4,ammoType:"7.62mm",weight:6.8,durability:120,maxDurability:120,ammo:0,mods:[],slots:3})},

    /* --- 弓 --- */
    {name:"狩猟弓",facility:"workshop",level:1,cost:{"木材":5,"革":2,"接着剤":1,"麻縄":2,"鹿革":1},make:()=>({name:"狩猟弓",kind:"firearm",isBow:true,damage:38,range:360,cooldown:.75,magSize:1,ammoType:"矢",weight:1.8,durability:80,maxDurability:80,ammo:0,mods:[],slots:2})},
    {name:"コンポジットボウ",facility:"workshop",level:3,cost:{"木材":3,"高品質金属":3,"革":2,"接着剤":2,"複合繊維材":1},make:()=>({name:"コンポジットボウ",kind:"firearm",isBow:true,damage:62,range:480,cooldown:.9,magSize:1,ammoType:"矢",weight:2.4,durability:100,maxDurability:100,ammo:0,mods:[],slots:3})},
    {name:"破片手榴弾",facility:"workshop",level:2,cost:{"火薬":2,"鉄くず":2},description:"前方に投げて爆発させる。範囲内の敵に最大95ダメージ（中心ほど大きい）。自分も巻き込まれる。",make:()=>({name:"破片手榴弾",kind:"throwable",effect:"explosion",damage:95,weight:.5,slots:1,description:"投擲：範囲ダメージ最大95"})},
    {name:"ガードシールド",facility:"workshop",level:3,cost:{"金属板":2,"革":2,"金属部品":1,"装甲板":1},description:"武器枠に装備する盾。もう片方の武器で戦いながら、全ての被弾を6軽減する。攻撃にも使えるが威力は低い。",make:()=>({name:"ガードシールド",kind:"weapon",slotType:"weapon",isShield:true,damage:12,range:55,cooldown:.9,weight:4.5,durability:150,maxDurability:150,reduction:6,slots:2,gridW:2,gridH:3,description:"被弾を6軽減（武器枠に装備中）"})},
    {name:"簡易バリケード",facility:"workshop",level:2,cost:{"木材":3,"鉄くず":2},description:"前方に土囊を積む。敵の移動・視界・弾を遮るが、自分は乗り越えられる。探索中は撤去できない。",make:()=>({name:"簡易バリケード",kind:"placeable",effect:"barricade",weight:2.5,slots:2,gridW:2,gridH:2,description:"設置：敵と弾を遮る土囊（自分は通過可）"})},
    {name:"簡易トラップ",facility:"workshop",level:2,cost:{"鉄くず":2,"スプリング":1,"歯車":1},description:"足元に設置する罠。踏んだ敵に65ダメージを与え、2.5秒 足止めする。",make:()=>({name:"簡易トラップ",kind:"placeable",effect:"trap",damage:65,hold:2.5,weight:1.2,slots:1,description:"設置：65ダメージ+2.5秒足止め"})},
    {name:"煙幕弾",facility:"workshop",level:2,cost:{"化学薬品":1,"布":1},description:"その場に煙幕を張り、10秒間 敵から見えなくなる。",make:()=>({name:"煙幕弾",kind:"throwable",effect:"smoke",weight:.4,slots:1,description:"投擲：10秒間 敵から見えなくなる"})},
    {name:"デコイ弾",facility:"workshop",level:2,cost:{"電子部品":1,"バッテリー":1},description:"投げた先で4秒間 音を鳴らし続け、敵の注意を引く。",make:()=>({name:"デコイ弾",kind:"throwable",effect:"decoy",weight:.4,slots:1,description:"投擲：音で敵を誘導する"})},
    {name:"クロスボウ",facility:"workshop",level:3,cost:{"木材":4,"金属部品":1,"スプリング":1,"革":1,"滑車":1},description:"一撃が重く精度も高いが、装填が遅い。矢を使う。",make:()=>({name:"クロスボウ",kind:"firearm",isBow:true,damage:95,range:460,cooldown:1.5,magSize:1,ammoType:"矢",weight:3.2,durability:100,maxDurability:100,ammo:0,mods:[],slots:2,gridW:3,gridH:2,description:"一撃が重く精度も高いが、装填が遅い"})},

    /* --- 防具追加 --- */
    {name:"戦術ヘルメット",facility:"workshop",level:3,cost:{"鉄くず":5,"高品質金属":2,"布":1,"断熱シート":1,"迷彩布":1},make:()=>({name:"戦術ヘルメット",kind:"armor",slotType:"head",reduction:6,slots:1,durability:100,maxDurability:100})},
    {name:"ランタン",facility:"workshop",level:1,cost:{"鉄くず":2,"ガラス":1,"バッテリー":1},description:"インベントリから使うと灯る（5分間）。消せば残り時間は減らない。光は弱いが、ヘッドライトほど敵に目立たない。",make:()=>({name:"ランタン",kind:"tool",lantern:true,lit:false,lightSeconds:300,weight:.6,slots:1,gridW:1,gridH:2})},
    {name:"ヘッドライト",facility:"workshop",level:2,cost:{"電子部品":2,"バッテリー":1,"ガラス":1,"照明ユニット":1},description:"周囲を照らす。夜でも近くが見えるが、敵からは見つかりやすくなる。",make:()=>({name:"ヘッドライト",kind:"armor",slotType:"head",headlamp:true,reduction:1,slots:1,durability:100,maxDurability:100,weight:.4,gridW:1,gridH:1})},
    {name:"夜視ゴーグル",facility:"workshop",level:3,cost:{"夜光石":2,"電子部品":2,"ガラス":1,"映像ユニット":1},description:"光らずに夜を見通せる。夜の暗さと索敵低下を受けない。",make:()=>({name:"夜視ゴーグル",kind:"armor",slotType:"head",nightVision:true,reduction:1,slots:1,durability:100,maxDurability:100,weight:.3,gridW:1,gridH:1})},
    {name:"戦闘アーマー",facility:"workshop",level:4,cost:{"鉄くず":6,"高品質金属":4,"布":2,"革":2,"合成補強材":1,"防弾布材":1,"ワニ革":1},make:()=>({name:"戦闘アーマー",kind:"armor",slotType:"chest",reduction:9,slots:2,durability:100,maxDurability:100})},
    {name:"化学防護スーツ",facility:"workshop",level:3,cost:{"絶縁材":2,"強化布":1,"合成皮革":1,"ゴム片":2,"防護フィルタ":1,"絶縁コーティング":1},description:"汚染への耐性60%。毒性ダメージとエネルギー区域の照準散開を軽減する。防護マスクと併用できる。",make:()=>({name:"化学防護スーツ",kind:"armor",slotType:"chest",reduction:4,weight:3.5,slots:2,gridW:2,gridH:3,durability:100,maxDurability:100,contaminationResistance:0.6,description:"汚染耐性60%。毒性ダメージと照準散開を軽減"})},
    {name:"戦術ブーツ",facility:"workshop",level:3,cost:{"革":3,"高品質金属":1,"布":2,"防水シート":1,"毛皮":1},make:()=>({name:"戦術ブーツ",kind:"armor",slotType:"legs",reduction:5,slots:1,durability:100,maxDurability:100})},

    /* --- 素材加工。工作台へ統一 --- */
    {name:"加工金属",facility:"workbench",level:1,researchable:false,cost:{"鉄くず":3},make:()=>materialItem("加工金属",1,1)},
    {name:"火薬",facility:"workbench",level:2,researchable:false,cost:{"硝石":2,"硫黄":1,"木炭":1},description:"硝石・硫黄・木炭から火薬を調合する（弾薬の圧力弁）。",make:()=>materialItem("火薬",1,1)},
    {name:"回路基板",facility:"workbench",level:2,researchable:false,cost:{"電子部品":2,"ガラス":1,"プラスチック":1},make:()=>materialItem("回路基板",.5,2)},
    {name:"医療キット素材",facility:"workbench",level:2,researchable:false,cost:{"医療素材":2,"布":2,"プラスチック":1},make:()=>materialItem("医療キット素材",.5,1)},

    // 追加中間素材。研究不要で、クラフトでも探索Lootでも入手できる。
    {name:"絶縁配線",facility:"workbench",level:2,researchable:false,cost:{"銅線":2,"絶縁材":1,"ケーブル":1},make:()=>materialItem("絶縁配線",.6,1)},
    {name:"金属部品",facility:"workbench",level:1,researchable:false,cost:{"金属板":1,"ボルト":2},make:()=>materialItem("金属部品",1,1)},
    {name:"精密機械部品",facility:"workbench",level:3,researchable:false,cost:{"精密部品":1,"軸受":1,"歯車":1},make:()=>materialItem("精密機械部品",.8,1)},
    {name:"駆動ユニット",facility:"workbench",level:3,researchable:false,cost:{"モーター":1,"歯車":1,"ケーブル":1,"軸受":1},make:()=>materialItem("駆動ユニット",1.2,2)},
    {name:"電子制御部品",facility:"workbench",level:3,researchable:false,cost:{"マイクロチップ":1,"半導体":1,"トランジスタ":1,"コネクタ":1},make:()=>materialItem("電子制御部品",.4,1)},
    {name:"センサーユニット",facility:"workbench",level:4,researchable:false,cost:{"センサー":1,"コネクタ":1,"絶縁材":1},make:()=>materialItem("センサーユニット",.5,1)},
    {name:"光学ユニット",facility:"workbench",level:5,researchable:false,cost:{"光学部品":1,"レンズ":1,"研磨材":1},make:()=>materialItem("光学ユニット",.5,1)},
    {name:"高性能電池",facility:"workbench",level:3,researchable:false,cost:{"電池セル":2,"バッテリー":1,"コバルト鉱石":1},make:()=>materialItem("高性能電池",.8,2)},
    {name:"化学試薬セット",facility:"workbench",level:4,researchable:false,cost:{"化学薬品":1,"試薬":2,"サンプル容器":1},make:()=>materialItem("化学試薬セット",.6,1)},
    {name:"医療繊維素材",facility:"workbench",level:3,researchable:false,cost:{"滅菌ガーゼ":2,"医療テープ":1,"強化布":1},make:()=>materialItem("医療繊維素材",.4,1)},
    {name:"合成補強材",facility:"workbench",level:4,researchable:false,cost:{"合成皮革":1,"強化布":1,"樹脂":1},make:()=>materialItem("合成補強材",.7,1)},
    {name:"強化素材",facility:"workbench",level:4,researchable:false,cost:{"加工金属":1,"強化布":1,"樹脂":1,"工具鋼":1},make:()=>materialItem("強化素材",1,2)},
    {name:"工具鋼",facility:"workbench",level:3,researchable:false,cost:{"加工金属":1,"鉄くず":2},make:()=>materialItem("工具鋼",1,1)},

    // 売却専用だった素材の加工先（2026-11-14 バランス調整）
    {name:"銅板",facility:"workbench",level:1,researchable:false,cost:{"銅鉱石":2},make:()=>materialItem("銅板",.8,1)},
    {name:"金属板",facility:"workbench",level:1,researchable:false,cost:{"アルミ片":2,"鉄くず":1},make:()=>materialItem("金属板",1,1)},
    {name:"絶縁材",facility:"workbench",level:1,researchable:false,cost:{"ゴム片":2,"樹脂":1},make:()=>materialItem("絶縁材",.5,1)},
    {name:"歯車",facility:"workbench",level:2,researchable:false,cost:{"鉄くず":2,"スプリング":1},make:()=>materialItem("歯車",.6,1)},
    {name:"モーター",facility:"workbench",level:2,researchable:false,cost:{"金属パイプ":1,"銅線":2,"歯車":1},make:()=>materialItem("モーター",1.2,1)},
    {name:"電池セル",facility:"workbench",level:2,researchable:false,cost:{"ヒューズ":1,"電子部品":1},make:()=>materialItem("電池セル",.4,1)},
    {name:"強化布",facility:"workbench",level:3,researchable:false,cost:{"繊維":2,"布":2,"接着剤":1},make:()=>materialItem("強化布",.7,1)},

    // 追加中間素材 第2弾（2026-11-29）。装備・施設の受け皿用に系統別に用意。
    {name:"鋼材",facility:"workbench",level:2,researchable:false,cost:{"鉄鉱石":2,"石炭":1},make:()=>materialItem("鋼材",1,1)},
    {name:"真鍮材",facility:"workbench",level:2,researchable:false,cost:{"銅板":1,"亜鉛鉱石":1},make:()=>materialItem("真鍮材",0.8,1)},
    {name:"青銅材",facility:"workbench",level:2,researchable:false,cost:{"銅板":1,"錫鉱石":1},make:()=>materialItem("青銅材",0.8,1)},
    {name:"ステンレス鋼",facility:"workbench",level:3,researchable:false,cost:{"鋼材":1,"ニッケル鉱石":1,"高品質金属":1},make:()=>materialItem("ステンレス鋼",1,1)},
    {name:"チタン合金材",facility:"workbench",level:4,researchable:false,cost:{"チタン鉱石":2,"高品質金属":1},make:()=>materialItem("チタン合金材",0.8,1)},
    {name:"タングステン鋼材",facility:"workbench",level:4,researchable:false,cost:{"タングステン鉱石":1,"鋼材":1},make:()=>materialItem("タングステン鋼材",1,1)},
    {name:"ニッケル合金材",facility:"workbench",level:3,researchable:false,cost:{"ニッケル鉱石":1,"銅板":1},make:()=>materialItem("ニッケル合金材",0.8,1)},
    {name:"装甲板",facility:"workbench",level:4,researchable:false,cost:{"鋼材":2,"加工金属":1},make:()=>materialItem("装甲板",1.5,2)},
    {name:"金属フレーム",facility:"workbench",level:2,researchable:false,cost:{"金属パイプ":1,"鋼材":1},make:()=>materialItem("金属フレーム",1.2,2)},
    {name:"金属メッシュ",facility:"workbench",level:1,researchable:false,cost:{"ワイヤー":2,"鉄くず":1},make:()=>materialItem("金属メッシュ",0.5,1)},
    {name:"金属ケース",facility:"workbench",level:2,researchable:false,cost:{"金属板":1,"ヒンジ":1},make:()=>materialItem("金属ケース",1,1)},
    {name:"バネ鋼材",facility:"workbench",level:3,researchable:false,cost:{"鋼材":1,"スプリング":1},make:()=>materialItem("バネ鋼材",0.7,1)},
    {name:"制御基板",facility:"workbench",level:3,researchable:false,cost:{"基板材":1,"コンデンサ":2,"抵抗器":2},make:()=>materialItem("制御基板",0.4,1)},
    {name:"電源ユニット",facility:"workbench",level:3,researchable:false,cost:{"電池セル":1,"リレー":1,"絶縁配線":1},make:()=>materialItem("電源ユニット",0.8,1)},
    {name:"通信ユニット",facility:"workbench",level:4,researchable:false,cost:{"通信モジュール":1,"アンテナ":1,"電子制御部品":1},make:()=>materialItem("通信ユニット",0.5,1)},
    {name:"映像ユニット",facility:"workbench",level:4,researchable:false,cost:{"ディスプレイ":1,"光学部品":1,"レンズ":1},make:()=>materialItem("映像ユニット",0.5,1)},
    {name:"音響ユニット",facility:"workbench",level:3,researchable:false,cost:{"スピーカー":1,"マイクロフォン":1,"電子部品":1},make:()=>materialItem("音響ユニット",0.4,1)},
    {name:"統合センサー",facility:"workbench",level:4,researchable:false,cost:{"ジャイロセンサー":1,"センサー":1,"センサーユニット":1},make:()=>materialItem("統合センサー",0.4,1)},
    {name:"サーボユニット",facility:"workbench",level:4,researchable:false,cost:{"サーボモーター":1,"駆動ユニット":1},make:()=>materialItem("サーボユニット",1,1)},
    {name:"演算ユニット",facility:"workbench",level:5,researchable:false,cost:{"マイクロチップ":2,"制御基板":1,"シリコンウェハ":1},make:()=>materialItem("演算ユニット",0.4,1)},
    {name:"記録ユニット",facility:"workbench",level:3,researchable:false,cost:{"基板材":1,"ダイオード":2,"コネクタ":1},make:()=>materialItem("記録ユニット",0.3,1)},
    {name:"照明ユニット",facility:"workbench",level:2,researchable:false,cost:{"LEDランプ":2,"ガラス":1,"スイッチ":1,"ソケット":1},make:()=>materialItem("照明ユニット",0.5,1)},
    {name:"皮革シート",facility:"workbench",level:2,researchable:false,cost:{"牛革":2,"木材接着剤":1},make:()=>materialItem("皮革シート",0.6,1)},
    {name:"補強ベルト",facility:"workbench",level:2,researchable:false,cost:{"革":1,"ベルト材":1,"金属部品":1},make:()=>materialItem("補強ベルト",0.5,1)},
    {name:"防弾布材",facility:"workbench",level:4,researchable:false,cost:{"ケブラー繊維":2,"強化布":1},make:()=>materialItem("防弾布材",0.6,1)},
    {name:"断熱シート",facility:"workbench",level:3,researchable:false,cost:{"断熱布":1,"絶縁材":1},make:()=>materialItem("断熱シート",0.5,1)},
    {name:"防水シート",facility:"workbench",level:2,researchable:false,cost:{"防水布":1,"樹脂":1},make:()=>materialItem("防水シート",0.5,1)},
    {name:"収納ポーチ",facility:"workbench",level:1,researchable:false,cost:{"綿布":2,"麻縄":1},make:()=>materialItem("収納ポーチ",0.3,1)},
    {name:"補強ストラップ",facility:"workbench",level:3,researchable:false,cost:{"ナイロン布":1,"ベルト材":1,"リベット":2},make:()=>materialItem("補強ストラップ",0.4,1)},
    {name:"複合繊維材",facility:"workbench",level:4,researchable:false,cost:{"カーボン繊維":1,"強化布":1,"樹脂":1},make:()=>materialItem("複合繊維材",0.6,1)},
    {name:"集成材",facility:"workbench",level:1,researchable:false,cost:{"松材":1,"杉材":1,"木材接着剤":1},make:()=>materialItem("集成材",0.8,1)},
    {name:"合板材",facility:"workbench",level:2,researchable:false,cost:{"檜材":1,"樫材":1},make:()=>materialItem("合板材",0.8,1)},
    {name:"木製フレーム",facility:"workbench",level:2,researchable:false,cost:{"集成材":1,"釘":2},make:()=>materialItem("木製フレーム",1,1)},
    {name:"木製グリップ",facility:"workbench",level:1,researchable:false,cost:{"樫材":1,"樹皮":1},make:()=>materialItem("木製グリップ",0.3,1)},
    {name:"強化木材",facility:"workbench",level:3,researchable:false,cost:{"黒檀材":1,"木材接着剤":1,"樹脂":1},make:()=>materialItem("強化木材",0.9,1)},
    {name:"木工部品",facility:"workbench",level:2,researchable:false,cost:{"桐材":1,"ヒンジ":1,"取っ手":1},make:()=>materialItem("木工部品",0.5,1)},
    {name:"特殊接着剤",facility:"alchemy",level:2,researchable:false,cost:{"接着剤":1,"硬化剤":1},make:()=>materialItem("特殊接着剤",0.4,1)},
    {name:"硬化樹脂材",facility:"alchemy",level:3,researchable:false,cost:{"樹脂":2,"硬化剤":1},make:()=>materialItem("硬化樹脂材",0.6,1)},
    {name:"潤滑剤",facility:"alchemy",level:2,researchable:false,cost:{"潤滑油":1,"グリース":1},make:()=>materialItem("潤滑剤",0.5,1)},
    {name:"防錆コーティング",facility:"alchemy",level:3,researchable:false,cost:{"防錆剤":1,"顔料":1},make:()=>materialItem("防錆コーティング",0.4,1)},
    {name:"爆薬素材",facility:"alchemy",level:4,researchable:false,cost:{"硝石":2,"硫黄":1,"木炭":1},make:()=>materialItem("爆薬素材",0.6,1)},
    {name:"冷却ジェル",facility:"alchemy",level:3,researchable:false,cost:{"冷媒":1,"シリコーン":1},make:()=>materialItem("冷却ジェル",0.4,1)},
    {name:"導電ペースト",facility:"alchemy",level:3,researchable:false,cost:{"銀材":1,"樹脂":1},make:()=>materialItem("導電ペースト",0.3,1)},
    {name:"絶縁コーティング",facility:"alchemy",level:2,researchable:false,cost:{"絶縁材":1,"ワックス":1},make:()=>materialItem("絶縁コーティング",0.4,1)},
    {name:"縫合セット",facility:"medical",level:2,researchable:false,cost:{"縫合糸":1,"注射針":1,"滅菌ガーゼ":1},make:()=>materialItem("縫合セット",0.3,1)},
    {name:"輸液セット",facility:"medical",level:3,researchable:false,cost:{"輸液チューブ":1,"注射針":1,"保存液":1},make:()=>materialItem("輸液セット",0.4,1)},
    {name:"防護スーツ素材",facility:"medical",level:3,researchable:false,cost:{"防護フィルタ":2,"防水シート":1},make:()=>materialItem("防護スーツ素材",0.6,1)},
    {name:"滅菌パック",facility:"medical",level:2,researchable:false,cost:{"滅菌ガーゼ":2,"消毒液":1},make:()=>materialItem("滅菌パック",0.3,1)},
    {name:"応急処置素材",facility:"medical",level:1,researchable:false,cost:{"包帯":2,"医療テープ":1},make:()=>materialItem("応急処置素材",0.3,1)},
    {name:"培養キット",facility:"medical",level:4,researchable:false,cost:{"培養液":1,"サンプル容器":1,"血清":1},make:()=>materialItem("培養キット",0.5,1)},
    {name:"錬成：ガラス",facility:"alchemy",level:1,researchable:false,cost:{"砂利":2,"石灰石":1},description:"砂利と石灰石からガラス1個を錬成する。",make:()=>materialItem("ガラス")},
    {name:"錬成：アルミ片",facility:"alchemy",level:2,researchable:false,cost:{"ボーキサイト":2},description:"ボーキサイト2個からアルミ片2個を錬成する。",make:()=>({...materialItem("アルミ片"),amount:2})},
    {name:"錬成：銀材",facility:"alchemy",level:3,researchable:false,cost:{"銀鉱石":2},description:"銀鉱石2個から銀材1個を錬成する。",make:()=>materialItem("銀材")},
    {name:"錬成：金材",facility:"alchemy",level:4,researchable:false,cost:{"金鉱石":2},description:"金鉱石2個から金材1個を錬成する。",make:()=>materialItem("金材")},
    {name:"錬成：プラチナ材",facility:"alchemy",level:5,researchable:false,cost:{"プラチナ塊":1,"金材":1},description:"プラチナ塊と金材からプラチナ材1個を錬成する。",make:()=>materialItem("プラチナ材")},


    {name:"9mm弾",facility:"workbench",level:1,cost:{"火薬":1,"鉄くず":1,"ネジ":1},make:()=>({name:"9mm",kind:"ammo",ammoType:"9mm",ammoLevel:1,ammoKind:"FMJ",ammoUnitWeight:.008,amount:12,weight:.096,slots:1})},
    {name:"12ゲージ弾",facility:"workbench",level:1,cost:{"火薬":2,"鉄くず":1,"布":1,"鉛鉱石":1},make:()=>({name:"12ゲージ",kind:"ammo",ammoType:"12ゲージ",ammoLevel:1,ammoKind:"FMJ",ammoUnitWeight:.035,amount:6,weight:.21,slots:1})},
    {name:"5.56mm弾",facility:"workbench",level:2,cost:{"火薬":2,"高品質金属":1,"ネジ":1},make:()=>({name:"5.56mm",kind:"ammo",ammoType:"5.56mm",ammoLevel:1,ammoKind:"FMJ",ammoUnitWeight:.012,amount:12,weight:.144,slots:1})},
    {name:"7.62mm弾",facility:"workbench",level:2,cost:{"火薬":2,"高品質金属":1,"ボルト":1,"銅板":1},make:()=>({name:"7.62mm",kind:"ammo",ammoType:"7.62mm",ammoLevel:1,ammoKind:"FMJ",ammoUnitWeight:.025,amount:10,weight:.25,slots:1})},
    {name:".45ACP弾",facility:"workbench",level:1,cost:{"火薬":1,"鉄くず":1,"ネジ":1},make:()=>({name:".45ACP",kind:"ammo",ammoType:".45ACP",ammoLevel:1,ammoKind:"FMJ",ammoUnitWeight:.010,amount:12,weight:.12,slots:1})},
    {name:".308弾",facility:"workbench",level:2,cost:{"火薬":2,"高品質金属":1,"ボルト":1},make:()=>({name:".308",kind:"ammo",ammoType:".308",ammoLevel:1,ammoKind:"FMJ",ammoUnitWeight:.028,amount:10,weight:.28,slots:1})},
    {name:"12ゲージ・スラッグ弾",facility:"workbench",level:2,cost:{"火薬":2,"鉄くず":1,"鉛鉱石":1},make:()=>({name:"12ゲージ・スラッグ",kind:"ammo",ammoType:"12ゲージ・スラッグ",ammoLevel:1,ammoKind:"SLUG",ammoUnitWeight:.045,amount:6,weight:.27,slots:1})},
    {name:"12ゲージ・バックショット弾",facility:"workbench",level:2,cost:{"火薬":2,"鉄くず":1,"布":1},make:()=>({name:"12ゲージ・バックショット",kind:"ammo",ammoType:"12ゲージ・バックショット",ammoLevel:1,ammoKind:"BUCK",ammoUnitWeight:.040,amount:6,weight:.24,slots:1})},
    {name:"ボルト",facility:"workbench",level:1,cost:{"木材":1,"鉄くず":1},make:()=>({name:"ボルト",kind:"ammo",ammoType:"ボルト",ammoLevel:1,ammoKind:"BOLT",ammoUnitWeight:.022,amount:12,weight:.264,slots:1})},
    {name:"7.62mm 徹甲弾",facility:"workshop",level:5,cost:{"火薬":3,"高品質金属":2,"タングステン鉱石":1},make:()=>({name:"7.62mm 徹甲弾",kind:"ammo",ammoType:"7.62mm",ammoLevel:5,ammoKind:"AP",ammoUnitWeight:.030,amount:6,weight:.18,slots:1})},
    {name:"5.56mm 焼夷弾",facility:"workshop",level:5,cost:{"火薬":3,"高品質金属":1,"化学薬品":2},make:()=>({name:"5.56mm 焼夷弾",kind:"ammo",ammoType:"5.56mm",ammoLevel:5,ammoKind:"INC",ammoUnitWeight:.016,amount:8,weight:.128,slots:1})},
    {name:"9mm RIP弾",facility:"workshop",level:3,cost:{"火薬":2,"鉄くず":1,"鉛鉱石":1},make:()=>({name:"9mm RIP弾",kind:"ammo",ammoType:"9mm",ammoLevel:3,ammoKind:"RIP",ammoUnitWeight:.009,amount:10,weight:.09,slots:1})},
    {name:".308 徹甲弾",facility:"workshop",level:5,cost:{"火薬":3,"高品質金属":2,"タングステン鉱石":1},make:()=>({name:".308 徹甲弾",kind:"ammo",ammoType:".308",ammoLevel:5,ammoKind:"AP",ammoUnitWeight:.034,amount:6,weight:.204,slots:1})},
    {name:"応急包帯",facility:"medical",level:1,researchable:false,cost:{"布":2,"医療素材":1,"接着剤":1},description:"HPを25回復し、出血を止める。",make:()=>({name:"応急包帯",kind:"heal",value:25,useSeconds:1,weight:.4,slots:1,gridW:1,gridH:1,description:"HP回復25＋止血"})},
    {name:"止血帯",facility:"medical",level:1,researchable:false,cost:{"布":2,"医療テープ":1},description:"2.5秒かけて出血だけを止める。回復はしない。",make:()=>({name:"止血帯",kind:"heal",value:0,treatment:"bleed",useSeconds:2.5,weight:.2,slots:1,gridW:1,gridH:1,description:"止血のみ（2.5秒）"})},
    {name:"副木",facility:"medical",level:2,researchable:false,cost:{"木材":1,"布":1},description:"3秒かけて脚の怪我を治す。",make:()=>({name:"副木",kind:"heal",value:0,treatment:"leg",useSeconds:3,weight:.4,slots:1,gridW:1,gridH:1,description:"脚の怪我を治す（3秒）"})},
    {name:"医療キット",facility:"medical",level:2,cost:{"布":2,"医療素材":2,"接着剤":1,"縫合糸":1},make:()=>({name:"医療キット",kind:"heal",value:50,useSeconds:1.5,weight:.6,slots:1})},
    {name:"高性能医療キット",facility:"medical",level:3,cost:{"布":2,"医療素材":3,"接着剤":2,"滅菌パック":1},make:()=>({name:"高性能医療キット",kind:"heal",value:75,useSeconds:2,weight:.8,slots:1})},
    {name:"戦闘用メディキット",facility:"medical",level:4,cost:{"布":3,"医療素材":4,"接着剤":2,"プラスチック":1},make:()=>({name:"戦闘用メディキット",kind:"heal",value:100,useSeconds:2.5,weight:1,slots:1})},
    {name:"完全回復剤",facility:"medical",level:5,cost:{"布":3,"医療素材":5,"接着剤":3,"プラスチック":2,"化学試薬セット":1,"輸液セット":1},make:()=>({name:"完全回復剤",kind:"heal",value:150,useSeconds:3,weight:1.2,slots:1})},
    {name:"再生薬",facility:"medical",level:4,cost:{"変異核":1,"試薬":1,"医療素材":2},description:"HPとMPを全回復する。変異核の力を借りた最上位の薬。",make:()=>({name:"再生薬",kind:"heal",value:999,mpRestore:999,weight:.8,slots:1,gridW:1,gridH:2,description:"HPとMPを全回復する"})},
    {name:"興奮剤",facility:"medical",level:2,cost:{"化学薬品":1,"医療素材":1,"ビタミン原末":1},description:"60秒間、移動速度が30%上昇する。痛みを解除し60秒予防する。",make:()=>({name:"興奮剤",kind:"heal",value:0,foodBuff:{name:"興奮",speedMultiplier:1.3,duration:60},weight:.3,slots:1,description:"60秒間、移動速度+30%・痛み解除"})},
    {name:"錬成：高品質金属",facility:"alchemy",level:1,researchable:false,cost:{"鉄くず":5},description:"鉄くず5個を高品質金属1個に錬成する。",make:()=>materialItem("高品質金属")},
    {name:"錬成：加工金属",facility:"alchemy",level:2,researchable:false,cost:{"高品質金属":3},description:"高品質金属3個を加工金属1個に錬成する。",make:()=>materialItem("加工金属")},
    {name:"錬成：精密機械部品",facility:"alchemy",level:2,researchable:false,cost:{"金属部品":2,"鉄くず":2},description:"金属部品と鉄くずから精密機械部品1個を錬成する。",make:()=>materialItem("精密機械部品")},
    {name:"錬成：強化素材（変異核）",facility:"alchemy",level:3,researchable:false,cost:{"変異核":1},description:"変異核1個を強化素材2個に分解する。",make:()=>({...materialItem("強化素材"),amount:2})},
    {name:"錬成：強化素材",facility:"alchemy",level:4,researchable:false,cost:{"加工金属":2,"回路基板":1},description:"加工金属と回路基板から強化素材1個を錬成する。",make:()=>materialItem("強化素材")},
    {name:"夜視の薬",facility:"alchemy",level:2,researchable:false,cost:{"夜光石":1,"化学薬品":1},description:"120秒間、夜でも目が利くようになる。",make:()=>({name:"夜視の薬",kind:"heal",value:0,foodBuff:{name:"夜視",duration:120,nightVision:true},weight:.3,slots:1,gridW:1,gridH:1,description:"120秒間、夜視が効く"})},
    {name:"耐毒の薬",facility:"alchemy",level:2,researchable:false,cost:{"化学薬品":1,"山菜":2},description:"180秒間、汚染ダメージを50%軽減する。",make:()=>({name:"耐毒の薬",kind:"heal",value:0,foodBuff:{name:"耐毒",duration:180,contaminationResistance:.5},weight:.3,slots:1,gridW:1,gridH:1,description:"180秒間、汚染耐性+50%"})},
    {name:"軽身の薬",facility:"alchemy",level:3,researchable:false,cost:{"試薬":1,"化学薬品":1},description:"180秒間、持てる重さの上限が15kg増える。",make:()=>({name:"軽身の薬",kind:"heal",value:0,foodBuff:{name:"軽身",duration:180,weightCapacityBonus:15},weight:.3,slots:1,gridW:1,gridH:1,description:"180秒間、重量上限+15kg"})},
    {name:"火炎瓶",facility:"alchemy",level:1,researchable:false,cost:{"油":1,"ガラス":1,"エタノール":1},description:"投げた先の地面が5秒間 燃え続け、踏んだ敵が燃焼する。自分も踏むと熱い。",make:()=>({name:"火炎瓶",kind:"throwable",effect:"fire",weight:.5,slots:1,gridW:1,gridH:1,description:"投擲：5秒間 燃える地面を作る"})},
    {name:"油瓶",facility:"alchemy",level:1,researchable:false,cost:{"油":2,"ガラス":1},description:"投げた先に12秒間 油が広がり、踏んだ敵が滑って遅くなる。火をつけると大きく燃える。店では売っていない。",make:()=>({name:"油瓶",kind:"throwable",effect:"oil",weight:.5,slots:1,gridW:1,gridH:1,description:"投擲：12秒間 油の地面を作る。火で着火"})},
    {name:"毒瓶",facility:"alchemy",level:2,researchable:false,cost:{"キノコ":2,"化学薬品":1},description:"投げた先に5秒間 毒の霧が残り、踏んだ敵が毒を受ける。",make:()=>({name:"毒瓶",kind:"throwable",effect:"poison",weight:.5,slots:1,gridW:1,gridH:1,description:"投擲：5秒間 毒の霧を作る"})},
    {name:"閃光弾",facility:"alchemy",level:3,researchable:false,cost:{"夜光石":1,"ガラス":1},description:"投げた先で強く光り、見ていた敵の目を5秒間 眩ませる。",make:()=>({name:"閃光弾",kind:"throwable",effect:"flash",weight:.4,slots:1,gridW:1,gridH:1,description:"投擲：敵を目眩ませする"})},
    {name:"微量魔力薬",facility:"medical",level:1,researchable:false,cost:{"布":1,"医療素材":1,"接着剤":1},make:()=>({name:"微量魔力薬",kind:"mpRestore",value:25,useSeconds:1,weight:.4,slots:1})},
    {name:"魔力回復薬",facility:"medical",level:2,cost:{"布":1,"医療素材":2,"接着剤":1},make:()=>({name:"魔力回復薬",kind:"mpRestore",value:50,weight:.5,slots:1})},
    {name:"高濃度魔力薬",facility:"medical",level:3,cost:{"布":1,"医療素材":3,"接着剤":2},make:()=>({name:"高濃度魔力薬",kind:"mpRestore",value:75,weight:.6,slots:1})},
    {name:"精製魔力エリクサー",facility:"medical",level:4,cost:{"布":2,"医療素材":4,"接着剤":2,"プラスチック":1},make:()=>({name:"精製魔力エリクサー",kind:"mpRestore",value:100,weight:.8,slots:1})},
    {name:"超濃縮魔力剤",facility:"medical",level:5,cost:{"布":2,"医療素材":5,"接着剤":3,"プラスチック":2,"試薬":1,"宝石":1},make:()=>({name:"超濃縮魔力剤",kind:"mpRestore",value:150,weight:1,slots:1})},
    {name:"簡易ヘルメット",facility:"workshop",level:1,cost:{"鉄くず":3,"布":2,"ボルト":1,"フェルト":1},make:()=>({name:"軽量ヘルメット",kind:"armor",slotType:"head",reduction:2,durability:80,maxDurability:80,slots:1,weight:1.5})},
    {name:"防護ヘルメット",facility:"workshop",level:2,cost:{"高品質金属":2,"布":2,"ボルト":2,"金属メッシュ":1},make:()=>({name:"防護ヘルメット",kind:"armor",slotType:"head",reduction:4,durability:100,maxDurability:100,slots:1,weight:2})},
    {name:"軽量アーマー",facility:"workshop",level:1,cost:{"鉄くず":4,"布":3,"革":2,"ボルト":2,"綿布":2,"羊毛":1},make:()=>({name:"軽量アーマー",kind:"armor",slotType:"chest",reduction:3,durability:100,maxDurability:100,slots:2,weight:3})},
    {name:"防護ベスト",facility:"workshop",level:3,cost:{"高品質金属":3,"布":4,"革":2,"ボルト":3,"補強ベルト":1},make:()=>({name:"防護ベスト",kind:"armor",slotType:"chest",reduction:6,durability:130,maxDurability:130,slots:2,weight:4})},
    {name:"防護マスク",facility:"medical",level:1,researchable:false,cost:{"布":3,"プラスチック":2,"医療素材":2,"活性炭":1},description:"毒性汚染ダメージを75%軽減。汚染ダメージごとに耐久値を1消費し、耐久0では効果がありません。頭防具枠を使用します。",make:()=>({name:"防護マスク",kind:"armor",slotType:"head",reduction:1,weight:1.8,durability:60,maxDurability:60,slots:1,gridW:2,gridH:2,contaminationResistance:0.75,description:"毒性汚染ダメージを75%軽減。汚染ダメージごとに耐久値を1消費し、耐久0では効果がありません。"})},
    {name:"小型バックパック",facility:"workshop",level:1,cost:{"布":3,"革":2,"ボルト":1,"麻布":2,"豚革":1},make:()=>({name:"小型バックパック",kind:"backpack",slotType:"backpack",capacity:8,gridCols:4,slots:2,weight:2})},
    {name:"タクティカルバックパック",facility:"workshop",level:2,cost:{"布":4,"革":3,"電子部品":1,"ボルト":2,"補強ストラップ":1,"デニム布":1},make:()=>({name:"タクティカルバックパック",kind:"backpack",slotType:"backpack",capacity:14,gridCols:4,slots:2,weight:3.5})},
    {name:"大型バックパック",facility:"workshop",level:4,cost:{"布":6,"革":4,"電子部品":2,"ボルト":4,"金属フレーム":1,"帆布":2},make:()=>({name:"大型バックパック",kind:"backpack",slotType:"backpack",capacity:22,gridCols:5,slots:3,weight:5})},
    ...FARM_COMPOST_RECIPES,
    ...FARM_FERTILIZER_RECIPES,
    {name:"修理キット・改",facility:"workbench",level:2,cost:{"鉄くず":3,"ネジ":2,"布":1,"接着剤":1},make:()=>({name:"修理キット・改",kind:"repair",weight:1,slots:1})},
    {name:"炎の杖",facility:"workshop",level:3,cost:{"木材":2,"化学薬品":1,"試薬":1,"琥珀":1},description:"ファイアとバーンを持つ杖（2スペル固定、追加は1つまで）。継続ダメージで削る。",make:makeElementalStaff("炎の杖",["fire","burn"],28)},
    {name:"氷の杖",facility:"workshop",level:2,cost:{"木材":2,"ガラス":1,"試薬":1,"水晶":1},description:"アイスとフリーズを持つ杖（2スペル固定、追加は1つまで）。足止めで時間を稼ぐ。",make:makeElementalStaff("氷の杖",["ice","freeze"],26)},
    {name:"雷の杖",facility:"workshop",level:4,cost:{"木材":2,"高性能電池":1,"銅線":2,"ネオジム磁石":1},description:"ライトニングとスローを持つ杖（2スペル固定、追加は1つまで）。一撃が重く、痺れで敵を遅くする。",make:makeElementalStaff("雷の杖",["lightning","slow"],32)},
    /* ===== 装備大量追加：近接武器レシピ ===== */
    {name:"木刀",facility:"workbench",level:1,cost:{"木材":2,"鉄くず":1,"松材":1},make:()=>({name:"木刀",kind:"weapon",damage:20,range:46,cooldown:0.38,knockback:8,weight:1.4,slots:1,durability:70,maxDurability:70})},
    {name:"竹刀",facility:"workbench",level:1,cost:{"木材":2,"鉄くず":1,"竹材":2},make:()=>({name:"竹刀",kind:"weapon",damage:16,range:48,cooldown:0.3,knockback:6,weight:1,slots:1,durability:60,maxDurability:60})},
    {name:"警棒",facility:"workbench",level:1,cost:{"木材":2,"鉄くず":1,"ゴム片":1},make:()=>({name:"警棒",kind:"weapon",damage:24,range:42,cooldown:0.32,knockback:10,weight:1.1,slots:1,durability:90,maxDurability:90})},
    {name:"包丁",facility:"workbench",level:1,cost:{"鉄くず":2,"研磨材":1},make:()=>({name:"包丁",kind:"weapon",damage:18,range:40,cooldown:0.24,knockback:4,weight:0.6,slots:1,durability:55,maxDurability:55})},
    {name:"肉切り包丁",facility:"workbench",level:1,cost:{"鉄くず":2,"樫材":1},make:()=>({name:"肉切り包丁",kind:"weapon",damage:27,range:42,cooldown:0.34,knockback:6,weight:1,slots:1,durability:65,maxDurability:65})},
    {name:"鉈",facility:"workbench",level:1,cost:{"鉄くず":2,"樹皮":1},make:()=>({name:"鉈",kind:"weapon",damage:29,range:44,cooldown:0.45,knockback:10,weight:1.6,slots:1,durability:75,maxDurability:75})},
    {name:"剪定鋏",facility:"workbench",level:1,cost:{"鉄くず":2,"スプリング":1},make:()=>({name:"剪定鋏",kind:"weapon",damage:22,range:40,cooldown:0.28,knockback:4,weight:0.9,slots:1,durability:60,maxDurability:60})},
    {name:"バール",facility:"workbench",level:2,cost:{"木材":3,"鉄くず":2,"鋼材":1},make:()=>({name:"バール",kind:"weapon",damage:31,range:46,cooldown:0.5,knockback:14,weight:2,slots:2,durability:95,maxDurability:95})},
    {name:"金槌",facility:"workbench",level:2,cost:{"木材":3,"鉄くず":2,"檜材":1,"釘":2},make:()=>({name:"金槌",kind:"weapon",damage:33,range:42,cooldown:0.55,knockback:16,weight:2.2,slots:2,durability:85,maxDurability:85})},
    {name:"鎌",facility:"workbench",level:2,cost:{"鉄くず":3,"木製グリップ":1,"杉材":1},make:()=>({name:"鎌",kind:"weapon",damage:30,range:48,cooldown:0.4,knockback:8,weight:1.5,slots:2,durability:70,maxDurability:70})},
    {name:"スコップ",facility:"workbench",level:2,cost:{"木材":3,"鉄くず":2},make:()=>({name:"スコップ",kind:"weapon",damage:26,range:52,cooldown:0.5,knockback:12,weight:2,slots:2,durability:80,maxDurability:80})},
    {name:"草刈り鎌",facility:"workbench",level:2,cost:{"鉄くず":3,"木製グリップ":1,"麻縄":1},make:()=>({name:"草刈り鎌",kind:"weapon",damage:36,range:50,cooldown:0.45,knockback:10,weight:1.8,slots:2,durability:75,maxDurability:75})},
    {name:"サバイバルナイフ",facility:"workbench",level:2,cost:{"鉄くず":3,"木製グリップ":1,"防水布":1},make:()=>({name:"サバイバルナイフ",kind:"weapon",damage:28,range:42,cooldown:0.26,knockback:6,weight:0.8,slots:1,durability:80,maxDurability:80})},
    {name:"ボウイナイフ",facility:"workbench",level:2,cost:{"鉄くず":3,"木製グリップ":1,"鹿革":1},make:()=>({name:"ボウイナイフ",kind:"weapon",damage:34,range:44,cooldown:0.3,knockback:8,weight:1.1,slots:1,durability:85,maxDurability:85})},
    {name:"タントー",facility:"workbench",level:2,cost:{"鉄くず":3,"木製グリップ":1,"籐材":1},make:()=>({name:"タントー",kind:"weapon",damage:32,range:42,cooldown:0.27,knockback:6,weight:0.9,slots:1,durability:85,maxDurability:85})},
    {name:"ダガー",facility:"workbench",level:2,cost:{"鉄くず":3,"木製グリップ":1,"真鍮材":1},make:()=>({name:"ダガー",kind:"weapon",damage:30,range:40,cooldown:0.22,knockback:4,weight:0.7,slots:1,durability:75,maxDurability:75})},
    {name:"ククリ",facility:"workbench",level:2,cost:{"鉄くず":3,"木製グリップ":1,"牛革":1},make:()=>({name:"ククリ",kind:"weapon",damage:40,range:46,cooldown:0.42,knockback:12,weight:1.7,slots:2,durability:90,maxDurability:90})},
    {name:"脇差",facility:"workbench",level:2,cost:{"鉄くず":3,"木製グリップ":1,"絹布":1},make:()=>({name:"脇差",kind:"weapon",damage:38,range:48,cooldown:0.32,knockback:8,weight:1.3,slots:1,durability:90,maxDurability:90})},
    {name:"竹槍",facility:"workbench",level:2,cost:{"木材":4,"鉄くず":2,"竹材":2},make:()=>({name:"竹槍",kind:"weapon",damage:34,range:68,cooldown:0.5,knockback:8,weight:1.8,slots:2,durability:65,maxDurability:65})},
    {name:"打刀",facility:"workshop",level:3,cost:{"鉄くず":4,"木製グリップ":1,"鋼材":1,"桐材":1},make:()=>({name:"打刀",kind:"weapon",damage:47,range:54,cooldown:0.42,knockback:10,weight:1.8,slots:2,durability:95,maxDurability:95})},
    {name:"日本刀",facility:"workshop",level:3,cost:{"鉄くず":4,"木製グリップ":1,"工具鋼":1,"桜材":1},make:()=>({name:"日本刀",kind:"weapon",damage:52,range:55,cooldown:0.45,knockback:12,weight:1.9,slots:2,durability:100,maxDurability:100})},
    {name:"軍刀",facility:"workshop",level:3,cost:{"鉄くず":4,"木製グリップ":1,"青銅材":1},make:()=>({name:"軍刀",kind:"weapon",damage:49,range:54,cooldown:0.44,knockback:10,weight:1.8,slots:2,durability:95,maxDurability:95})},
    {name:"居合刀",facility:"workshop",level:3,cost:{"鉄くず":4,"木製グリップ":1,"黒檀材":1},make:()=>({name:"居合刀",kind:"weapon",damage:55,range:56,cooldown:0.4,knockback:10,weight:1.7,slots:2,durability:95,maxDurability:95})},
    {name:"太刀",facility:"workshop",level:3,cost:{"鉄くず":4,"木製グリップ":1,"紫檀材":1,"銀材":1},make:()=>({name:"太刀",kind:"weapon",damage:58,range:57,cooldown:0.48,knockback:12,weight:2,slots:2,durability:100,maxDurability:100})},
    {name:"レイピア",facility:"workshop",level:3,cost:{"鉄くず":4,"木製グリップ":1,"バネ鋼材":1},make:()=>({name:"レイピア",kind:"weapon",damage:44,range:58,cooldown:0.3,knockback:6,weight:1.4,slots:2,durability:85,maxDurability:85})},
    {name:"エストック",facility:"workshop",level:3,cost:{"鉄くず":4,"木製グリップ":1,"ステンレス鋼":1},make:()=>({name:"エストック",kind:"weapon",damage:50,range:60,cooldown:0.38,knockback:8,weight:1.6,slots:2,durability:90,maxDurability:90})},
    {name:"三叉槍",facility:"workshop",level:3,cost:{"木材":5,"鉄くず":3,"樫材":2},make:()=>({name:"三叉槍",kind:"weapon",damage:48,range:70,cooldown:0.55,knockback:10,weight:2.2,slots:2,durability:80,maxDurability:80})},
    {name:"ハルバード",facility:"workshop",level:3,cost:{"木材":5,"鉄くず":3,"金属パイプ":1},make:()=>({name:"ハルバード",kind:"weapon",damage:62,range:66,cooldown:0.7,knockback:14,weight:3,slots:2,durability:90,maxDurability:90})},
    {name:"グレイブ",facility:"workshop",level:3,cost:{"木材":5,"鉄くず":3,"強化木材":1},make:()=>({name:"グレイブ",kind:"weapon",damage:60,range:68,cooldown:0.62,knockback:12,weight:2.6,slots:2,durability:90,maxDurability:90})},
    {name:"ウォークラブ",facility:"workshop",level:3,cost:{"木材":4,"鉄くず":3,"黒曜石":2},make:()=>({name:"ウォークラブ",kind:"weapon",damage:56,range:48,cooldown:0.6,knockback:20,weight:3,slots:2,durability:95,maxDurability:95})},
    {name:"パルチザン",facility:"workshop",level:4,cost:{"木材":6,"鉄くず":4,"チタン合金材":1},make:()=>({name:"パルチザン",kind:"weapon",damage:66,range:70,cooldown:0.66,knockback:12,weight:2.7,slots:2,durability:95,maxDurability:95})},
    {name:"野太刀",facility:"workshop",level:4,cost:{"鉄くず":5,"木製グリップ":1,"タングステン鋼材":1},make:()=>({name:"野太刀",kind:"weapon",damage:70,range:62,cooldown:0.6,knockback:14,weight:2.8,slots:2,durability:100,maxDurability:100})},
    {name:"斬馬刀",facility:"workshop",level:4,cost:{"鉄くず":5,"木製グリップ":1,"装甲板":1},make:()=>({name:"斬馬刀",kind:"weapon",damage:76,range:64,cooldown:0.68,knockback:16,weight:3.2,slots:2,durability:100,maxDurability:100})},
    {name:"クレイモア",facility:"workshop",level:4,cost:{"鉄くず":5,"木製グリップ":1,"ニッケル合金材":1},make:()=>({name:"クレイモア",kind:"weapon",damage:74,range:60,cooldown:0.72,knockback:16,weight:3.4,slots:2,durability:105,maxDurability:105})},
    {name:"ツヴァイヘンダー",facility:"workshop",level:4,cost:{"鉄くず":5,"木製グリップ":1,"高品質金属":2},make:()=>({name:"ツヴァイヘンダー",kind:"weapon",damage:84,range:62,cooldown:0.8,knockback:18,weight:3.8,slots:2,durability:110,maxDurability:110})},
    {name:"スパイククラブ",facility:"workshop",level:4,cost:{"木材":5,"鉄くず":4,"鋲":4},make:()=>({name:"スパイククラブ",kind:"weapon",damage:64,range:48,cooldown:0.65,knockback:22,weight:3.3,slots:2,durability:100,maxDurability:100})},
    {name:"フレイル",facility:"workshop",level:4,cost:{"木材":5,"鉄くず":4,"チェーン":1},make:()=>({name:"フレイル",kind:"weapon",damage:68,range:52,cooldown:0.7,knockback:20,weight:3.1,slots:2,durability:95,maxDurability:95})},
    {name:"戦鎚",facility:"workshop",level:4,cost:{"木材":5,"鉄くず":4,"工具鋼":2},make:()=>({name:"戦鎚",kind:"weapon",damage:72,range:46,cooldown:0.75,knockback:24,weight:3.6,slots:2,durability:105,maxDurability:105})},
    {name:"両手戦鎚",facility:"workshop",level:5,cost:{"木材":6,"鉄くず":5,"タングステン鋼材":1,"強化素材":1},make:()=>({name:"両手戦鎚",kind:"weapon",damage:88,range:50,cooldown:0.9,knockback:28,weight:4.4,slots:2,durability:110,maxDurability:110})},
    {name:"大金槌",facility:"workshop",level:5,cost:{"木材":6,"鉄くず":5,"チタン合金材":1,"樫材":2},make:()=>({name:"大金槌",kind:"weapon",damage:80,range:48,cooldown:0.85,knockback:26,weight:4.2,slots:2,durability:105,maxDurability:105})},
    {name:"チェーンソー",facility:"workshop",level:5,cost:{"鉄くず":6,"木製グリップ":1,"モーター":1,"火薬":1,"チェーン":1},make:()=>({name:"チェーンソー",kind:"weapon",damage:95,range:50,cooldown:0.5,knockback:14,weight:4.5,slots:2,durability:90,maxDurability:90})},
    /* ===== 装備大量追加：銃器レシピ ===== */
    {name:"Glock 26",facility:"workshop",level:1,cost:{"鉄くず":3,"ネジ":2,"火薬":1,"アルミ片":2},make:()=>({name:"Glock 26",kind:"firearm",damage:22,range:240,cooldown:0.3,magSize:8,ammoType:"9mm",weight:1.1,durability:65,maxDurability:65,ammo:0,mods:[],slots:1})},
    {name:"M1911",facility:"workshop",level:1,cost:{"鉄くず":3,"ネジ":2,"火薬":1,"真鍮材":1},make:()=>({name:"M1911",kind:"firearm",damage:26,range:230,cooldown:0.36,magSize:7,ammoType:"9mm",weight:1.3,durability:60,maxDurability:60,ammo:0,mods:[],slots:1})},
    {name:"デザートイーグル",facility:"workshop",level:2,cost:{"鉄くず":4,"ネジ":3,"火薬":2,"金属ケース":1},make:()=>({name:"デザートイーグル",kind:"firearm",damage:36,range:260,cooldown:0.38,magSize:10,ammoType:"9mm",weight:1.7,durability:80,maxDurability:80,ammo:0,mods:[],slots:2})},
    {name:"コルト・パイソン",facility:"workshop",level:2,cost:{"鉄くず":4,"ネジ":3,"火薬":2,"バネ鋼材":1},make:()=>({name:"コルト・パイソン",kind:"firearm",damage:44,range:270,cooldown:0.5,magSize:6,ammoType:"9mm",weight:1.6,durability:85,maxDurability:85,ammo:0,mods:[],slots:2})},
    {name:"CZ 75",facility:"workshop",level:2,cost:{"鉄くず":4,"ネジ":3,"火薬":2,"光学部品":1},make:()=>({name:"CZ 75",kind:"firearm",damage:32,range:290,cooldown:0.34,magSize:12,ammoType:"9mm",weight:1.5,durability:85,maxDurability:85,ammo:0,mods:[],slots:2})},
    {name:"Glock 18",facility:"workshop",level:2,cost:{"鉄くず":4,"ネジ":3,"火薬":2,"スプリング":2},make:()=>({name:"Glock 18",kind:"firearm",damage:20,range:245,cooldown:0.16,magSize:18,ammoType:"9mm",weight:1.5,durability:75,maxDurability:75,ammo:0,mods:[],slots:2})},
    {name:"MAC-10",facility:"workshop",level:1,cost:{"鉄くず":3,"ネジ":2,"火薬":1,"プラスチック":2},make:()=>({name:"MAC-10",kind:"firearm",damage:15,range:250,cooldown:0.09,magSize:24,ammoType:"9mm",weight:2.2,durability:85,maxDurability:85,ammo:0,mods:[],slots:2})},
    {name:"トンプソン",facility:"workshop",level:2,cost:{"鉄くず":4,"ネジ":3,"火薬":2,"木製グリップ":1},make:()=>({name:"トンプソン",kind:"firearm",damage:16,range:240,cooldown:0.11,magSize:32,ammoType:"9mm",weight:3,durability:80,maxDurability:80,ammo:0,mods:[],slots:3})},
    {name:"UMP45",facility:"workshop",level:2,cost:{"鉄くず":4,"ネジ":3,"火薬":2,"金属フレーム":1},make:()=>({name:"UMP45",kind:"firearm",damage:21,range:270,cooldown:0.1,magSize:36,ammoType:"9mm",weight:3.2,durability:95,maxDurability:95,ammo:0,mods:[],slots:3})},
    {name:"MP5SD",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"防錆コーティング":1,"繊維":2},make:()=>({name:"MP5SD",kind:"firearm",damage:17,range:255,cooldown:0.1,magSize:28,ammoType:"9mm",weight:2.6,durability:90,maxDurability:90,ammo:0,mods:[],slots:3})},
    {name:"MP5",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"センサー":1},make:()=>({name:"MP5",kind:"firearm",damage:19,range:285,cooldown:0.12,magSize:26,ammoType:"9mm",weight:2.9,durability:95,maxDurability:95,ammo:0,mods:[],slots:3})},
    {name:"ベクター",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"複合繊維材":1},make:()=>({name:"ベクター",kind:"firearm",damage:23,range:275,cooldown:0.1,magSize:34,ammoType:"9mm",weight:3.1,durability:105,maxDurability:105,ammo:0,mods:[],slots:3})},
    {name:"モスバーグ 500",facility:"workshop",level:2,cost:{"鉄くず":4,"ネジ":3,"火薬":2,"金属パイプ":1},make:()=>({name:"モスバーグ 500",kind:"firearm",damage:46,range:175,cooldown:0.75,magSize:4,ammoType:"12ゲージ",pellets:6,weight:3.6,durability:75,maxDurability:75,ammo:0,mods:[],slots:3})},
    {name:"M870",facility:"workshop",level:2,cost:{"鉄くず":4,"ネジ":3,"火薬":2,"樫材":2},make:()=>({name:"M870",kind:"firearm",damage:54,range:205,cooldown:0.85,magSize:5,ammoType:"12ゲージ",pellets:6,weight:4,durability:85,maxDurability:85,ammo:0,mods:[],slots:3})},
    {name:"Saiga-12",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"金属ケース":1},make:()=>({name:"Saiga-12",kind:"firearm",damage:55,range:195,cooldown:0.85,magSize:8,ammoType:"12ゲージ",pellets:6,weight:4.6,durability:85,maxDurability:85,ammo:0,mods:[],slots:3})},
    {name:"AA-12",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"駆動ユニット":1},make:()=>({name:"AA-12",kind:"firearm",damage:48,range:185,cooldown:0.45,magSize:7,ammoType:"12ゲージ",pellets:6,weight:4.4,durability:85,maxDurability:85,ammo:0,mods:[],slots:3})},
    {name:"ベネリ M4",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"レンズ":1},make:()=>({name:"ベネリ M4",kind:"firearm",damage:58,range:210,cooldown:0.9,magSize:5,ammoType:"12ゲージ",pellets:6,weight:4.3,durability:90,maxDurability:90,ammo:0,mods:[],slots:3})},
    {name:"SPAS-12",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"装甲板":1},make:()=>({name:"SPAS-12",kind:"firearm",damage:60,range:200,cooldown:0.8,magSize:7,ammoType:"12ゲージ",pellets:6,weight:4.5,durability:100,maxDurability:100,ammo:0,mods:[],slots:3})},
    {name:"AKS-74U",facility:"workshop",level:2,cost:{"鉄くず":4,"ネジ":3,"火薬":2,"アルミ片":3},make:()=>({name:"AKS-74U",kind:"firearm",damage:21,range:290,cooldown:0.12,magSize:24,ammoType:"5.56mm",weight:3.2,durability:95,maxDurability:95,ammo:0,mods:[],slots:3})},
    {name:"AK-47",facility:"workshop",level:2,cost:{"鉄くず":4,"ネジ":3,"火薬":2,"防錆剤":1},make:()=>({name:"AK-47",kind:"firearm",damage:22,range:280,cooldown:0.15,magSize:30,ammoType:"5.56mm",weight:3.8,durability:85,maxDurability:85,ammo:0,mods:[],slots:3})},
    {name:"SCAR-H",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"金属フレーム":1},make:()=>({name:"SCAR-H",kind:"firearm",damage:27,range:315,cooldown:0.15,magSize:34,ammoType:"5.56mm",weight:3.9,durability:105,maxDurability:105,ammo:0,mods:[],slots:3})},
    {name:"HK416",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"光学ユニット":1},make:()=>({name:"HK416",kind:"firearm",damage:26,range:340,cooldown:0.16,magSize:26,ammoType:"5.56mm",weight:3.8,durability:105,maxDurability:105,ammo:0,mods:[],slots:3})},
    {name:"AS Val",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"絶縁コーティング":1},make:()=>({name:"AS Val",kind:"firearm",damage:23,range:295,cooldown:0.13,magSize:28,ammoType:"5.56mm",weight:3.7,durability:100,maxDurability:100,ammo:0,mods:[],slots:3})},
    {name:"M16",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"電子制御部品":1},make:()=>({name:"M16",kind:"firearm",damage:25,range:305,cooldown:0.18,magSize:30,ammoType:"5.56mm",weight:3.7,durability:100,maxDurability:100,ammo:0,mods:[],slots:3})},
    {name:"M4A1",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"制御基板":1,"カーボン繊維":1},make:()=>({name:"M4A1",kind:"firearm",damage:29,range:320,cooldown:0.13,magSize:32,ammoType:"5.56mm",weight:3.9,durability:115,maxDurability:115,ammo:0,mods:[],slots:3})},
    {name:"SR-25",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"レンズ":2},make:()=>({name:"SR-25",kind:"firearm",damage:42,range:400,cooldown:0.5,magSize:8,ammoType:"7.62mm",weight:4,durability:105,maxDurability:105,ammo:0,mods:[],slots:3})},
    {name:"M14",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"黒檀材":1},make:()=>({name:"M14",kind:"firearm",damage:46,range:430,cooldown:0.55,magSize:9,ammoType:"7.62mm",weight:4.2,durability:100,maxDurability:100,ammo:0,mods:[],slots:3})},
    {name:"Mk 14 EBR",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"金属フレーム":1},make:()=>({name:"Mk 14 EBR",kind:"firearm",damage:54,range:440,cooldown:0.6,magSize:12,ammoType:"7.62mm",weight:4.8,durability:115,maxDurability:115,ammo:0,mods:[],slots:3})},
    {name:"PSG-1",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"光学ユニット":1,"石英":1},make:()=>({name:"PSG-1",kind:"firearm",damage:52,range:470,cooldown:0.58,magSize:10,ammoType:"7.62mm",weight:4.5,durability:115,maxDurability:115,ammo:0,mods:[],slots:3})},
    {name:"SVD",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"統合センサー":1},make:()=>({name:"SVD",kind:"firearm",damage:56,range:450,cooldown:0.52,magSize:14,ammoType:"7.62mm",weight:4.7,durability:120,maxDurability:120,ammo:0,mods:[],slots:3})},
    {name:"M24",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"光学部品":1},make:()=>({name:"M24",kind:"firearm",damage:82,range:620,cooldown:1.05,magSize:4,ammoType:"7.62mm",weight:5.6,durability:110,maxDurability:110,ammo:0,mods:[],slots:3})},
    {name:"VSS",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"硬化樹脂材":1},make:()=>({name:"VSS",kind:"firearm",damage:88,range:640,cooldown:1.15,magSize:5,ammoType:"7.62mm",weight:6.3,durability:115,maxDurability:115,ammo:0,mods:[],slots:3})},
    {name:"AWP",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"タングステン鋼材":1},make:()=>({name:"AWP",kind:"firearm",damage:108,range:690,cooldown:1.25,magSize:6,ammoType:"7.62mm",weight:6.8,durability:120,maxDurability:120,ammo:0,mods:[],slots:3})},
    {name:"M200",facility:"workshop",level:5,cost:{"鉄くず":7,"ネジ":6,"火薬":5,"高品質金属":4,"光学ユニット":1,"ネオジム磁石":1},make:()=>({name:"M200",kind:"firearm",damage:102,range:710,cooldown:1.2,magSize:5,ammoType:"7.62mm",weight:6.4,durability:120,maxDurability:120,ammo:0,mods:[],slots:3})},
    {name:"バレットM82",facility:"workshop",level:5,cost:{"鉄くず":7,"ネジ":6,"火薬":5,"高品質金属":4,"装甲板":1,"爆薬素材":1},make:()=>({name:"バレットM82",kind:"firearm",damage:130,range:740,cooldown:1.5,magSize:3,ammoType:"7.62mm",weight:7.6,durability:125,maxDurability:125,ammo:0,mods:[],slots:3})},
    {name:"M700",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"鋼材":2},make:()=>({name:"M700",kind:"firearm",damage:110,range:700,cooldown:1.35,magSize:3,ammoType:"7.62mm",weight:6.2,durability:115,maxDurability:115,ammo:0,mods:[],slots:3})},
    {name:"ウィンチェスター M70",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"紫檀材":1},make:()=>({name:"ウィンチェスター M70",kind:"firearm",damage:118,range:730,cooldown:1.45,magSize:4,ammoType:"7.62mm",weight:6.6,durability:115,maxDurability:115,ammo:0,mods:[],slots:3})},
    {name:"Kar98k",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"真鍮材":2},make:()=>({name:"Kar98k",kind:"firearm",damage:105,range:690,cooldown:1.55,magSize:5,ammoType:"7.62mm",weight:6.9,durability:105,maxDurability:105,ammo:0,mods:[],slots:3})},
    {name:"モシン・ナガン",facility:"workshop",level:5,cost:{"鉄くず":7,"ネジ":6,"火薬":5,"高品質金属":4,"チタン合金材":1},make:()=>({name:"モシン・ナガン",kind:"firearm",damage:140,range:760,cooldown:1.6,magSize:5,ammoType:"7.62mm",weight:7.4,durability:125,maxDurability:125,ammo:0,mods:[],slots:3})},
    {name:"M40",facility:"workshop",level:5,cost:{"鉄くず":7,"ネジ":6,"火薬":5,"高品質金属":4,"演算ユニット":1,"光学ユニット":1},make:()=>({name:"M40",kind:"firearm",damage:132,range:780,cooldown:1.5,magSize:4,ammoType:"7.62mm",weight:7,durability:125,maxDurability:125,ammo:0,mods:[],slots:3})},
    {name:"FNX-45",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":2,"高品質金属":2},make:()=>({name:"FNX-45",kind:"firearm",damage:30,range:250,cooldown:.34,magSize:15,ammoType:".45ACP",weight:1.5,durability:85,maxDurability:85,ammo:0,mods:[],slots:2})},
    {name:"KRISS Vector.45",facility:"workshop",level:4,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"駆動ユニット":1},make:()=>({name:"KRISS Vector.45",kind:"firearm",damage:24,range:275,cooldown:.10,magSize:25,ammoType:".45ACP",weight:3.0,durability:100,maxDurability:100,ammo:0,mods:[],slots:3})},
    {name:"AR-10",facility:"workshop",level:4,cost:{"鉄くず":6,"ネジ":5,"火薬":4,"高品質金属":3,"金属ケース":1},make:()=>({name:"AR-10",kind:"firearm",damage:52,range:460,cooldown:.55,magSize:10,ammoType:".308",weight:4.6,durability:110,maxDurability:110,ammo:0,mods:[],slots:3})},
    {name:"レミントン700",facility:"workshop",level:5,cost:{"鉄くず":7,"ネジ":6,"火薬":5,"高品質金属":4,"演算ユニット":1,"光学ユニット":1},make:()=>({name:"レミントン700",kind:"firearm",damage:115,range:720,cooldown:1.35,magSize:4,ammoType:".308",weight:6.4,durability:115,maxDurability:115,ammo:0,mods:[],slots:3})},
    {name:"ベネリ M3 スラッグ",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"高品質金属":2,"レンズ":1},make:()=>({name:"ベネリ M3 スラッグ",kind:"firearm",damage:62,range:210,cooldown:.9,magSize:5,ammoType:"12ゲージ・スラッグ",pellets:1,weight:4.4,durability:90,maxDurability:90,ammo:0,mods:[],slots:3})},
    {name:"M870 バックショット",facility:"workshop",level:3,cost:{"鉄くず":5,"ネジ":4,"火薬":3,"樫材":2},make:()=>({name:"M870 バックショット",kind:"firearm",damage:54,range:205,cooldown:.85,magSize:5,ammoType:"12ゲージ・バックショット",pellets:8,weight:4.0,durability:85,maxDurability:85,ammo:0,mods:[],slots:3})},
    {name:"ヘビークロスボウ",facility:"workshop",level:4,cost:{"木材":4,"金属部品":1,"スプリング":1,"革":1,"滑車":1,"高品質金属":1},description:"一撃が重い大型クロスボウ。専用のボルトを使う。",make:()=>({name:"ヘビークロスボウ",kind:"firearm",isBow:true,damage:64,range:300,cooldown:1.1,magSize:1,ammoType:"ボルト",weight:3.4,durability:90,maxDurability:90,ammo:0,mods:[],slots:2,gridW:3,gridH:2,description:"一撃が重い大型クロスボウ。専用のボルトを使う。"})},
    /* ===== 装備大量追加：防具レシピ ===== */
    {name:"作業用ヘルメット",facility:"workshop",level:1,cost:{"布":2,"繊維":1,"プラスチック":2},make:()=>({name:"作業用ヘルメット",kind:"armor",slotType:"head",reduction:2,durability:70,maxDurability:70,slots:1,weight:1.2})},
    {name:"防塵マスク",facility:"workshop",level:1,cost:{"布":2,"繊維":1,"防護フィルタ":1},make:()=>({name:"防塵マスク",kind:"armor",slotType:"head",reduction:1,durability:50,maxDurability:50,slots:1,weight:0.6,contaminationResistance:0.5})},
    {name:"登山ヘルメット",facility:"workshop",level:1,cost:{"布":2,"繊維":1,"樹脂":2},make:()=>({name:"登山ヘルメット",kind:"armor",slotType:"head",reduction:3,durability:80,maxDurability:80,slots:1,weight:1.3})},
    {name:"狩猟帽",facility:"workshop",level:1,cost:{"革":2,"布":1,"鹿革":1},make:()=>({name:"狩猟帽",kind:"armor",slotType:"head",reduction:2,durability:70,maxDurability:70,slots:1,weight:1})},
    {name:"バイザーキャップ",facility:"workshop",level:1,cost:{"布":2,"繊維":1,"綿布":2},make:()=>({name:"バイザーキャップ",kind:"armor",slotType:"head",reduction:1,durability:50,maxDurability:50,slots:1,weight:0.5})},
    {name:"医療用キャップ",facility:"workshop",level:1,cost:{"布":2,"繊維":1,"滅菌ガーゼ":2},make:()=>({name:"医療用キャップ",kind:"armor",slotType:"head",reduction:1,durability:40,maxDurability:40,slots:1,weight:0.4})},
    {name:"防寒フード",facility:"workshop",level:2,cost:{"布":3,"繊維":2,"羊毛":2},make:()=>({name:"防寒フード",kind:"armor",slotType:"head",reduction:2,durability:70,maxDurability:70,slots:1,weight:1.1})},
    {name:"革の頭巾",facility:"workshop",level:2,cost:{"革":3,"布":2,"牛革":2},make:()=>({name:"革の頭巾",kind:"armor",slotType:"head",reduction:2,durability:80,maxDurability:80,slots:1,weight:1.2})},
    {name:"タクティカルゴーグル",facility:"workshop",level:2,cost:{"布":3,"繊維":2,"レンズ":1},make:()=>({name:"タクティカルゴーグル",kind:"armor",slotType:"head",reduction:2,durability:70,maxDurability:70,slots:1,weight:0.7})},
    {name:"防音ヘッドセット",facility:"workshop",level:2,cost:{"電子部品":2,"布":2,"ケーブル":2,"スピーカー":1},make:()=>({name:"防音ヘッドセット",kind:"armor",slotType:"head",reduction:1,durability:70,maxDurability:70,slots:1,weight:0.8})},
    {name:"溶接マスク",facility:"workshop",level:2,cost:{"金属板":2,"ボルト":3,"鉄くず":2,"ガラス":1},make:()=>({name:"溶接マスク",kind:"armor",slotType:"head",reduction:3,durability:90,maxDurability:90,slots:1,weight:1.8})},
    {name:"消防ヘルメット",facility:"workshop",level:2,cost:{"布":3,"繊維":2,"断熱布":1},make:()=>({name:"消防ヘルメット",kind:"armor",slotType:"head",reduction:4,durability:100,maxDurability:100,slots:1,weight:1.9})},
    {name:"警備ヘルメット",facility:"workshop",level:3,cost:{"金属板":3,"ボルト":4,"鉄くず":3,"金属メッシュ":1},make:()=>({name:"警備ヘルメット",kind:"armor",slotType:"head",reduction:4,durability:100,maxDurability:100,slots:1,weight:1.8})},
    {name:"鎖頭巾",facility:"workshop",level:3,cost:{"金属板":3,"ボルト":4,"鉄くず":3,"チェーン":1},make:()=>({name:"鎖頭巾",kind:"armor",slotType:"head",reduction:4,durability:100,maxDurability:100,slots:1,weight:2})},
    {name:"防弾ヘルメット",facility:"workshop",level:3,cost:{"金属板":3,"ボルト":4,"鉄くず":3,"ケブラー繊維":1},make:()=>({name:"防弾ヘルメット",kind:"armor",slotType:"head",reduction:5,durability:110,maxDurability:110,slots:1,weight:2.1})},
    {name:"鉄兜",facility:"workshop",level:3,cost:{"金属板":3,"ボルト":4,"鉄くず":3,"鋼材":1},make:()=>({name:"鉄兜",kind:"armor",slotType:"head",reduction:6,durability:110,maxDurability:110,slots:1,weight:2.6})},
    {name:"フルフェイスヘルメット",facility:"workshop",level:4,cost:{"金属板":4,"ボルト":5,"鉄くず":4,"カーボン繊維":1},make:()=>({name:"フルフェイスヘルメット",kind:"armor",slotType:"head",reduction:6,durability:120,maxDurability:120,slots:1,weight:2.4})},
    {name:"重装ヘルメット",facility:"workshop",level:4,cost:{"金属板":4,"ボルト":5,"鉄くず":4,"装甲板":1},make:()=>({name:"重装ヘルメット",kind:"armor",slotType:"head",reduction:7,durability:130,maxDurability:130,slots:1,weight:3})},
    {name:"アサルトヘルメット",facility:"workshop",level:5,cost:{"金属板":5,"ボルト":6,"鉄くず":5,"チタン合金材":1,"通信モジュール":1},make:()=>({name:"アサルトヘルメット",kind:"armor",slotType:"head",reduction:7,durability:130,maxDurability:130,slots:1,weight:2.8})},
    {name:"作業着",facility:"workshop",level:1,cost:{"布":2,"繊維":1,"帆布":2},make:()=>({name:"作業着",kind:"armor",slotType:"chest",reduction:2,durability:70,maxDurability:70,slots:2,weight:2})},
    {name:"医療用白衣",facility:"workshop",level:1,cost:{"布":2,"繊維":1,"医療繊維素材":1},make:()=>({name:"医療用白衣",kind:"armor",slotType:"chest",reduction:1,durability:50,maxDurability:50,slots:2,weight:1.2})},
    {name:"革ジャケット",facility:"workshop",level:1,cost:{"革":2,"布":1,"牛革":2},make:()=>({name:"革ジャケット",kind:"armor",slotType:"chest",reduction:3,durability:90,maxDurability:90,slots:2,weight:2.8})},
    {name:"防寒コート",facility:"workshop",level:2,cost:{"布":3,"繊維":2,"フェルト":2},make:()=>({name:"防寒コート",kind:"armor",slotType:"chest",reduction:3,durability:90,maxDurability:90,slots:2,weight:3.2})},
    {name:"狩猟ベスト",facility:"workshop",level:2,cost:{"革":3,"布":2,"鹿革":2},make:()=>({name:"狩猟ベスト",kind:"armor",slotType:"chest",reduction:3,durability:90,maxDurability:90,slots:2,weight:2.4})},
    {name:"ライダースジャケット",facility:"workshop",level:2,cost:{"革":3,"布":2,"豚革":2,"ヒンジ":1},make:()=>({name:"ライダースジャケット",kind:"armor",slotType:"chest",reduction:4,durability:100,maxDurability:100,slots:2,weight:3})},
    {name:"消防服",facility:"workshop",level:2,cost:{"布":3,"繊維":2,"断熱シート":1},make:()=>({name:"消防服",kind:"armor",slotType:"chest",reduction:5,durability:110,maxDurability:110,slots:2,weight:4})},
    {name:"チェーンメイル",facility:"workshop",level:3,cost:{"金属板":3,"ボルト":4,"鉄くず":3,"チェーン":2},make:()=>({name:"チェーンメイル",kind:"armor",slotType:"chest",reduction:6,durability:120,maxDurability:120,slots:2,weight:5})},
    {name:"防刃ベスト",facility:"workshop",level:3,cost:{"布":4,"繊維":3,"防弾布材":1},make:()=>({name:"防刃ベスト",kind:"armor",slotType:"chest",reduction:6,durability:110,maxDurability:110,slots:2,weight:3.6})},
    {name:"防弾チョッキ",facility:"workshop",level:3,cost:{"布":4,"繊維":3,"ケブラー繊維":2},make:()=>({name:"防弾チョッキ",kind:"armor",slotType:"chest",reduction:7,durability:120,maxDurability:120,slots:2,weight:4.2})},
    {name:"プレートキャリア",facility:"workshop",level:3,cost:{"金属板":5,"ボルト":4,"鉄くず":3},make:()=>({name:"プレートキャリア",kind:"armor",slotType:"chest",reduction:8,durability:130,maxDurability:130,slots:2,weight:5.2})},
    {name:"迷彩アーマー",facility:"workshop",level:4,cost:{"布":5,"繊維":4,"迷彩布":2,"複合繊維材":1},make:()=>({name:"迷彩アーマー",kind:"armor",slotType:"chest",reduction:8,durability:130,maxDurability:130,slots:2,weight:4.8})},
    {name:"ケブラーベスト",facility:"workshop",level:4,cost:{"布":5,"繊維":4,"防弾布材":2},make:()=>({name:"ケブラーベスト",kind:"armor",slotType:"chest",reduction:7,durability:120,maxDurability:120,slots:2,weight:3.8})},
    {name:"カーボンアーマー",facility:"workshop",level:4,cost:{"金属板":4,"ボルト":5,"鉄くず":4,"カーボン繊維":2},make:()=>({name:"カーボンアーマー",kind:"armor",slotType:"chest",reduction:9,durability:140,maxDurability:140,slots:2,weight:4.4})},
    {name:"爆発物処理スーツ",facility:"workshop",level:4,cost:{"金属板":4,"ボルト":5,"鉄くず":4,"装甲板":1,"防護スーツ素材":1},make:()=>({name:"爆発物処理スーツ",kind:"armor",slotType:"chest",reduction:10,durability:150,maxDurability:150,slots:2,weight:7})},
    {name:"工兵アーマー",facility:"workshop",level:4,cost:{"金属板":4,"ボルト":5,"鉄くず":4,"金属フレーム":1,"工具鋼":1},make:()=>({name:"工兵アーマー",kind:"armor",slotType:"chest",reduction:10,durability:150,maxDurability:150,slots:2,weight:6.4})},
    {name:"重装アーマー",facility:"workshop",level:5,cost:{"金属板":5,"ボルト":6,"鉄くず":5,"装甲板":2},make:()=>({name:"重装アーマー",kind:"armor",slotType:"chest",reduction:11,durability:160,maxDurability:160,slots:2,weight:7.2})},
    {name:"セラミックアーマー",facility:"workshop",level:5,cost:{"金属板":5,"ボルト":6,"鉄くず":5,"硬化樹脂材":2},make:()=>({name:"セラミックアーマー",kind:"armor",slotType:"chest",reduction:11,durability:150,maxDurability:150,slots:2,weight:6})},
    {name:"突撃アーマー",facility:"workshop",level:5,cost:{"金属板":5,"ボルト":6,"鉄くず":5,"チタン合金材":2},make:()=>({name:"突撃アーマー",kind:"armor",slotType:"chest",reduction:12,durability:160,maxDurability:160,slots:2,weight:6.8})},
    {name:"チタンアーマー",facility:"workshop",level:5,cost:{"金属板":5,"ボルト":6,"鉄くず":5,"チタン合金材":1,"強化素材":1},make:()=>({name:"チタンアーマー",kind:"armor",slotType:"chest",reduction:12,durability:170,maxDurability:170,slots:2,weight:6.2})},
    {name:"作業ズボン",facility:"workshop",level:1,cost:{"布":2,"繊維":1,"デニム布":2},make:()=>({name:"作業ズボン",kind:"armor",slotType:"legs",reduction:2,durability:70,maxDurability:70,slots:1,weight:1.4})},
    {name:"登山パンツ",facility:"workshop",level:1,cost:{"布":2,"繊維":1,"防水布":1},make:()=>({name:"登山パンツ",kind:"armor",slotType:"legs",reduction:3,durability:80,maxDurability:80,slots:1,weight:1.5})},
    {name:"革のレギンス",facility:"workshop",level:1,cost:{"革":2,"布":1,"豚革":2},make:()=>({name:"革のレギンス",kind:"armor",slotType:"legs",reduction:3,durability:90,maxDurability:90,slots:1,weight:1.8})},
    {name:"防寒ズボン",facility:"workshop",level:2,cost:{"布":3,"繊維":2,"フェルト":1},make:()=>({name:"防寒ズボン",kind:"armor",slotType:"legs",reduction:3,durability:90,maxDurability:90,slots:1,weight:1.9})},
    {name:"狩猟ズボン",facility:"workshop",level:2,cost:{"革":3,"布":2,"獣皮":1},make:()=>({name:"狩猟ズボン",kind:"armor",slotType:"legs",reduction:3,durability:90,maxDurability:90,slots:1,weight:1.7})},
    {name:"膝当てセット",facility:"workshop",level:2,cost:{"布":3,"繊維":2,"ゴム片":2},make:()=>({name:"膝当てセット",kind:"armor",slotType:"legs",reduction:3,durability:80,maxDurability:80,slots:1,weight:1.2})},
    {name:"ライダースパンツ",facility:"workshop",level:2,cost:{"革":3,"布":2,"牛革":1,"補強ストラップ":1},make:()=>({name:"ライダースパンツ",kind:"armor",slotType:"legs",reduction:4,durability:100,maxDurability:100,slots:1,weight:2})},
    {name:"消防ズボン",facility:"workshop",level:2,cost:{"布":3,"繊維":2,"防水シート":1},make:()=>({name:"消防ズボン",kind:"armor",slotType:"legs",reduction:4,durability:100,maxDurability:100,slots:1,weight:2.4})},
    {name:"タクティカルパンツ",facility:"workshop",level:3,cost:{"布":4,"繊維":3,"ナイロン布":2,"収納ポーチ":1},make:()=>({name:"タクティカルパンツ",kind:"armor",slotType:"legs",reduction:4,durability:100,maxDurability:100,slots:1,weight:1.8})},
    {name:"チェーンレギンス",facility:"workshop",level:3,cost:{"金属板":3,"ボルト":4,"鉄くず":3,"リベット":3},make:()=>({name:"チェーンレギンス",kind:"armor",slotType:"legs",reduction:5,durability:110,maxDurability:110,slots:1,weight:3})},
    {name:"防刃レギンス",facility:"workshop",level:3,cost:{"布":4,"繊維":3,"防弾布材":1,"補強ベルト":1},make:()=>({name:"防刃レギンス",kind:"armor",slotType:"legs",reduction:5,durability:110,maxDurability:110,slots:1,weight:2.2})},
    {name:"ケブラーレギンス",facility:"workshop",level:3,cost:{"布":4,"繊維":3,"ケブラー繊維":1},make:()=>({name:"ケブラーレギンス",kind:"armor",slotType:"legs",reduction:5,durability:110,maxDurability:110,slots:1,weight:2.1})},
    {name:"迷彩レギンス",facility:"workshop",level:3,cost:{"布":4,"繊維":3,"迷彩布":2},make:()=>({name:"迷彩レギンス",kind:"armor",slotType:"legs",reduction:5,durability:110,maxDurability:110,slots:1,weight:2.3})},
    {name:"プレートレギンス",facility:"workshop",level:4,cost:{"金属板":5,"ボルト":5,"鉄くず":4},make:()=>({name:"プレートレギンス",kind:"armor",slotType:"legs",reduction:6,durability:120,maxDurability:120,slots:1,weight:3.4})},
    {name:"防弾レギンス",facility:"workshop",level:4,cost:{"布":5,"繊維":4,"ケブラー繊維":2},make:()=>({name:"防弾レギンス",kind:"armor",slotType:"legs",reduction:6,durability:120,maxDurability:120,slots:1,weight:2.8})},
    {name:"カーボンレギンス",facility:"workshop",level:4,cost:{"金属板":4,"ボルト":5,"鉄くず":4,"カーボン繊維":1,"金属メッシュ":1},make:()=>({name:"カーボンレギンス",kind:"armor",slotType:"legs",reduction:6,durability:130,maxDurability:130,slots:1,weight:2.6})},
    {name:"工兵レギンス",facility:"workshop",level:4,cost:{"金属板":4,"ボルト":5,"鉄くず":4,"補強ストラップ":1},make:()=>({name:"工兵レギンス",kind:"armor",slotType:"legs",reduction:6,durability:130,maxDurability:130,slots:1,weight:3.2})},
    {name:"重装レギンス",facility:"workshop",level:5,cost:{"金属板":5,"ボルト":6,"鉄くず":5,"装甲板":1},make:()=>({name:"重装レギンス",kind:"armor",slotType:"legs",reduction:7,durability:140,maxDurability:140,slots:1,weight:3.8})},
    {name:"セラミックレギンス",facility:"workshop",level:5,cost:{"金属板":5,"ボルト":6,"鉄くず":5,"硬化樹脂材":1},make:()=>({name:"セラミックレギンス",kind:"armor",slotType:"legs",reduction:7,durability:140,maxDurability:140,slots:1,weight:3.3})},
    {name:"チタンレギンス",facility:"workshop",level:5,cost:{"金属板":5,"ボルト":6,"鉄くず":5,"チタン合金材":1},make:()=>({name:"チタンレギンス",kind:"armor",slotType:"legs",reduction:7,durability:150,maxDurability:150,slots:1,weight:3.1})},
    /* ===== 装備大量追加：バックパックレシピ ===== */
    {name:"ウエストポーチ",facility:"workshop",level:1,cost:{"布":2,"革":1,"ボルト":1,"麻布":2},make:()=>({name:"ウエストポーチ",kind:"backpack",slotType:"backpack",capacity:10,gridCols:4,slots:2,weight:2.5})},
    {name:"折りたたみバッグ",facility:"workshop",level:1,cost:{"布":3,"革":1,"ボルト":1,"帆布":1},make:()=>({name:"折りたたみバッグ",kind:"backpack",slotType:"backpack",capacity:12,gridCols:4,slots:2,weight:2.6})},
    {name:"ショルダーバッグ",facility:"workshop",level:1,cost:{"布":3,"革":1,"ボルト":1,"デニム布":1},make:()=>({name:"ショルダーバッグ",kind:"backpack",slotType:"backpack",capacity:12,gridCols:5,slots:2,weight:2.7})},
    {name:"トートバッグ",facility:"workshop",level:1,cost:{"布":3,"革":1,"ボルト":1,"ナイロン布":2},make:()=>({name:"トートバッグ",kind:"backpack",slotType:"backpack",capacity:12,gridCols:5,slots:2,weight:2.7})},
    {name:"デイパック",facility:"workshop",level:1,cost:{"布":3,"革":1,"ボルト":1,"防水布":1},make:()=>({name:"デイパック",kind:"backpack",slotType:"backpack",capacity:14,gridCols:4,slots:2,weight:2.9})},
    {name:"レザーバッグ",facility:"workshop",level:1,cost:{"布":3,"革":2,"ボルト":2,"綿布":1},make:()=>({name:"レザーバッグ",kind:"backpack",slotType:"backpack",capacity:16,gridCols:4,slots:2,weight:3.2})},
    {name:"スカウトパック",facility:"workshop",level:2,cost:{"布":3,"革":2,"ボルト":2,"麻縄":2,"帆布":1},make:()=>({name:"スカウトパック",kind:"backpack",slotType:"backpack",capacity:18,gridCols:4,slots:2,weight:3.3})},
    {name:"ボストンバッグ",facility:"workshop",level:2,cost:{"布":3,"革":2,"ボルト":2,"ロープ":1,"麻縄":1},make:()=>({name:"ボストンバッグ",kind:"backpack",slotType:"backpack",capacity:19,gridCols:5,slots:2,weight:3.4})},
    {name:"キャンバスリュック",facility:"workshop",level:2,cost:{"布":3,"革":2,"ボルト":2,"補強ストラップ":1,"ヒンジ":1},make:()=>({name:"キャンバスリュック",kind:"backpack",slotType:"backpack",capacity:19,gridCols:5,slots:2,weight:3.4})},
    {name:"医療リュック",facility:"workshop",level:2,cost:{"布":4,"革":2,"ボルト":2,"収納ポーチ":2,"麻布":1},make:()=>({name:"医療リュック",kind:"backpack",slotType:"backpack",capacity:22,gridCols:5,slots:2,weight:3.7})},
    {name:"ハイキングリュック",facility:"workshop",level:2,cost:{"布":4,"革":2,"ボルト":2,"金属フレーム":1,"綿布":1},make:()=>({name:"ハイキングリュック",kind:"backpack",slotType:"backpack",capacity:24,gridCols:6,slots:3,weight:3.9})},
    {name:"工事用バッグ",facility:"workshop",level:3,cost:{"布":4,"革":2,"ボルト":2,"ヒンジ":1,"金属フレーム":1},make:()=>({name:"工事用バッグ",kind:"backpack",slotType:"backpack",capacity:26,gridCols:5,slots:3,weight:4.1})},
    {name:"パトロールパック",facility:"workshop",level:3,cost:{"布":4,"革":2,"ボルト":2,"取っ手":2,"補強ベルト":1},make:()=>({name:"パトロールパック",kind:"backpack",slotType:"backpack",capacity:26,gridCols:5,slots:3,weight:4.1})},
    {name:"防水ドライバッグ",facility:"workshop",level:3,cost:{"布":4,"革":2,"ボルト":2,"合成皮革":1,"防水布":1},make:()=>({name:"防水ドライバッグ",kind:"backpack",slotType:"backpack",capacity:28,gridCols:6,slots:3,weight:4.4})},
    {name:"登山リュック",facility:"workshop",level:3,cost:{"布":4,"革":3,"ボルト":2,"皮革シート":1,"収納ポーチ":1},make:()=>({name:"登山リュック",kind:"backpack",slotType:"backpack",capacity:32,gridCols:6,slots:3,weight:4.6})},
    {name:"軍用リュック",facility:"workshop",level:3,cost:{"布":5,"革":3,"ボルト":3,"補強ベルト":2,"皮革シート":1},make:()=>({name:"軍用リュック",kind:"backpack",slotType:"backpack",capacity:34,gridCols:6,slots:3,weight:4.9})},
    {name:"フレームリュック",facility:"workshop",level:4,cost:{"布":5,"革":3,"ボルト":3,"麻布":1,"ナイロン布":1,"金属フレーム":1},make:()=>({name:"フレームリュック",kind:"backpack",slotType:"backpack",capacity:36,gridCols:6,slots:3,weight:5.1})},
    {name:"サバイバルパック",facility:"workshop",level:4,cost:{"布":5,"革":3,"ボルト":3,"帆布":1,"補強ストラップ":1,"金属フレーム":1},make:()=>({name:"サバイバルパック",kind:"backpack",slotType:"backpack",capacity:38,gridCols:6,slots:3,weight:5.3})},
    {name:"遠征リュック",facility:"workshop",level:4,cost:{"布":5,"革":3,"ボルト":3,"デニム布":2,"合成皮革":1,"金属フレーム":1},make:()=>({name:"遠征リュック",kind:"backpack",slotType:"backpack",capacity:41,gridCols:7,slots:3,weight:5.6})},
    {name:"エクスペディションパック",facility:"workshop",level:4,cost:{"布":6,"革":3,"ボルト":3,"ナイロン布":1,"デニム布":1,"金属フレーム":1},make:()=>({name:"エクスペディションパック",kind:"backpack",slotType:"backpack",capacity:46,gridCols:7,slots:3,weight:6.1})},
    {name:"タイタンパック",facility:"workshop",level:4,cost:{"布":6,"革":4,"ボルト":3,"防水布":1,"ロープ":1,"金属フレーム":1},make:()=>({name:"タイタンパック",kind:"backpack",slotType:"backpack",capacity:48,gridCols:7,slots:3,weight:6.3})},
  ];

  const AMMO_TIER_RULES=Object.freeze({
    2:Object.freeze({costFactor:1.5,outputRatio:.85,weightMultiplier:1.05,extraCost:Object.freeze({"高品質金属":1})}),
    3:Object.freeze({costFactor:2,outputRatio:.70,weightMultiplier:1.10,extraCost:Object.freeze({"高品質金属":1,"電子部品":1})}),
    4:Object.freeze({costFactor:2.5,outputRatio:.55,weightMultiplier:1.15,extraCost:Object.freeze({"高品質金属":2,"電子部品":1,"化学薬品":1})}),
    5:Object.freeze({costFactor:3,outputRatio:.40,weightMultiplier:1.20,extraCost:Object.freeze({"高品質金属":3,"電子部品":2,"化学薬品":2})})
  });

  const ARROW_TIER_EXTRA_COSTS=Object.freeze({
    2:Object.freeze({"木材接着剤":1}),
    3:Object.freeze({"木材接着剤":1,"合成皮革":1}),
    4:Object.freeze({"木材接着剤":2,"合成皮革":1,"高品質金属":1}),
    5:Object.freeze({"木材接着剤":3,"合成皮革":2,"高品質金属":2,"強化布":1})
  });

  const AMMO_TIER_FAMILIES=Object.freeze([
    Object.freeze({caliber:"9mm",amount:12,unitWeight:.008,cost:Object.freeze({"火薬":1,"鉄くず":1,"ネジ":1})}),
    Object.freeze({caliber:"12ゲージ",amount:6,unitWeight:.035,cost:Object.freeze({"火薬":2,"鉄くず":1,"布":1})}),
    Object.freeze({caliber:"5.56mm",amount:12,unitWeight:.012,cost:Object.freeze({"火薬":2,"高品質金属":1,"ネジ":1})}),
    Object.freeze({caliber:"7.62mm",amount:10,unitWeight:.025,cost:Object.freeze({"火薬":2,"高品質金属":1,"ボルト":1})}),
    Object.freeze({caliber:".45ACP",amount:12,unitWeight:.010,cost:Object.freeze({"火薬":1,"鉄くず":1,"ネジ":1})}),
    Object.freeze({caliber:".308",amount:10,unitWeight:.028,cost:Object.freeze({"火薬":2,"高品質金属":1,"ボルト":1})}),
    Object.freeze({caliber:"12ゲージ・スラッグ",amount:6,unitWeight:.045,cost:Object.freeze({"火薬":2,"鉄くず":1,"鉛鉱石":1})}),
    Object.freeze({caliber:"12ゲージ・バックショット",amount:6,unitWeight:.040,cost:Object.freeze({"火薬":2,"鉄くず":1,"布":1})}),
    Object.freeze({caliber:"ボルト",amount:12,unitWeight:.022,cost:Object.freeze({"木材":1,"鉄くず":1}),tierExtraCost:ARROW_TIER_EXTRA_COSTS}),
    Object.freeze({caliber:"矢",amount:12,unitWeight:.020,cost:Object.freeze({"木材":1,"鉄くず":1}),tierExtraCost:ARROW_TIER_EXTRA_COSTS})
  ]);

  for(const family of AMMO_TIER_FAMILIES){
    for(const [tierText,rule] of Object.entries(AMMO_TIER_RULES)){
      const tier=Number(tierText);
      const cost={};

      for(const [material,count] of Object.entries(family.cost)){
        cost[material]=Math.ceil(Number(count||0)*rule.costFactor);
      }

      const extraCost=family.tierExtraCost?.[tier]||rule.extraCost;
      for(const [material,count] of Object.entries(extraCost)){
        cost[material]=(Number(cost[material])||0)+Number(count||0);
      }

      const amount=Math.max(1,Math.floor(family.amount*rule.outputRatio));
      const ammoUnitWeight=family.unitWeight*rule.weightMultiplier;
      const recipeName=(family.caliber==="矢"||family.caliber==="ボルト")
        ?family.caliber+" Lv."+tier
        :family.caliber+"弾 Lv."+tier;

      EXTRA_RECIPES.push({
        name:recipeName,
        facility:"workshop",
        level:tier,
        cost,
        make:()=>({
          name:family.caliber+" Lv."+tier,
          kind:"ammo",
          ammoType:family.caliber,
          ammoLevel:tier,
          ammoKind:family.caliber==="12ゲージ・スラッグ"
            ?"SLUG"
            :family.caliber==="12ゲージ・バックショット"
              ?"BUCK"
              :family.caliber==="ボルト"
                ?"BOLT"
                :"FMJ",
          ammoUnitWeight,
          amount,
          weight:amount*ammoUnitWeight,
          slots:1
        })
      });
    }
  }

  // 手元クラフト：施設なしで作れる最小限の入口（斧・ナイフのみ）。
  // 斧←工作台←木材←斧というブートストラップの循環を断つため、
  // どちらのレシピも木材を使わず鉄くずだけで作れる。
  // 成果物は既存レシピと同一（make を共有する）。
  for(const baseName of ["斧","ナイフ"]){
    const original=EXTRA_RECIPES.find(r=>r.name===baseName);
    if(!original)continue;
    EXTRA_RECIPES.push({
      name:baseName+"（手元）",
      facility:"hand",
      level:1,
      researchable:false,
      cost:{"鉄くず":2},
      make:original.make
    });
  }

  /* 量産レシピ（2026-12-19きりあ提案）: 通常レシピの量産版。
     材料のうち1種を対応する核1個に置き換えると、同じ1回の
     クラフトで完成数が5倍になる。核の本命は恒常用途で、これは
     余った核の出口。必要施設Lvは通常レシピ+1。
     cost は「通常コストから置換材料を除き核を足したもの」を
     明示し、tools/core_mass_recipe_smoke.mjs が通常レシピとの
     対応を検証する（素材の使い道生成もこの字面を読む）。 */
  const CORE_MASS_OUTPUT_COUNT=5;
  const CORE_MASS_RECIPES=[
    {name:"耐毒の薬（量産）",facility:"alchemy",level:3,cost:{"化学薬品":1,"毒性核":1},baseName:"耐毒の薬",replacedMaterial:"山菜",coreName:"毒性核"},
    {name:"毒瓶（量産）",facility:"alchemy",level:3,cost:{"化学薬品":1,"毒性核":1},baseName:"毒瓶",replacedMaterial:"キノコ",coreName:"毒性核"},
    {name:"魔力回復薬（量産）",facility:"medical",level:3,cost:{"布":1,"接着剤":1,"エネルギー核":1},baseName:"魔力回復薬",replacedMaterial:"医療素材",coreName:"エネルギー核"},
    {name:"閃光弾（量産）",facility:"alchemy",level:4,cost:{"ガラス":1,"エネルギー核":1},baseName:"閃光弾",replacedMaterial:"夜光石",coreName:"エネルギー核"},
    {name:"高性能医療キット（量産）",facility:"medical",level:4,cost:{"布":2,"医療素材":3,"接着剤":2,"変異核":1},baseName:"高性能医療キット",replacedMaterial:"滅菌パック",coreName:"変異核"},
    {name:"興奮剤（量産）",facility:"medical",level:3,cost:{"化学薬品":1,"医療素材":1,"変異核":1},baseName:"興奮剤",replacedMaterial:"ビタミン原末",coreName:"変異核"}
  ];
  for(const spec of CORE_MASS_RECIPES){
    const base=EXTRA_RECIPES.find(r=>r.name===spec.baseName);
    if(!base)throw new Error("Core mass recipe base missing: "+spec.baseName);
    EXTRA_RECIPES.push({
      name:spec.name,
      facility:spec.facility,
      level:spec.level,
      researchable:base.researchable,
      cost:{...spec.cost},
      coreMassProduction:Object.freeze({
        baseName:spec.baseName,
        replacedMaterial:spec.replacedMaterial,
        coreName:spec.coreName,
        outputCount:CORE_MASS_OUTPUT_COUNT
      }),
      make:()=>{
        const item=base.make();
        item.amount=Math.max(1,Math.floor(Number(item.amount)||1))*CORE_MASS_OUTPUT_COUNT;
        if(typeof item.weight==="number"){
          item.weight=Math.round(item.weight*CORE_MASS_OUTPUT_COUNT*1000)/1000;
        }
        return item;
      }
    });
  }

  const CRAFT_PROGRESS_MATERIALS=Object.freeze({
    workbench:Object.freeze({
      2:Object.freeze({"金属部品":1}),
      3:Object.freeze({"絶縁配線":1}),
      4:Object.freeze({"精密機械部品":1}),
      5:Object.freeze({"電子制御部品":1,"回路基板":1})
    }),
    workshop:Object.freeze({
      2:Object.freeze({"金属部品":1}),
      3:Object.freeze({"精密機械部品":1}),
      4:Object.freeze({"強化素材":1}),
      5:Object.freeze({"強化素材":2,"光学ユニット":1})
    }),
    medical:Object.freeze({
      2:Object.freeze({"医療繊維素材":1}),
      3:Object.freeze({"合成補強材":1}),
      4:Object.freeze({"医療キット素材":1}),
      5:Object.freeze({"医療キット素材":2,"化学試薬セット":1})
    })
  });

  function applyCraftProgressionCost(recipe){
    const level=Math.max(1,Number(recipe?.level||1));
    const extras=
      CRAFT_PROGRESS_MATERIALS[recipe?.facility]?.[level];

    if(!extras)return;

    recipe.cost=recipe.cost||{};

    for(const [name,count] of Object.entries(extras)){
      recipe.cost[name]=
        Math.max(0,Number(recipe.cost[name]||0))+
        Number(count||0);
    }
  }

  EXTRA_RECIPES.forEach(applyCraftProgressionCost);

  // 素材カタログ外だがレシピ材料として使えるもの（飲料水と貴重品8種）。
  const EXTERNAL_RECIPE_INGREDIENTS=Object.freeze([
    "飲料水",
    "懐中時計","宝石","金塊","紋章板",
    "大型記録板","金箔パネル","極秘文書","記念碑オブジェクト"
  ]);
  const recipeCatalog=X()?.catalog;
  const cropHarvestNames=window.EFRGarden?.harvestItemNames;

  if(
    !Array.isArray(recipeCatalog?.materials)||
    !Array.isArray(recipeCatalog?.intermediateMaterials)||
    !Array.isArray(cropHarvestNames)
  ){
    throw new Error("Recipe ingredient catalog is unavailable");
  }

  const KNOWN_RECIPE_INGREDIENTS=new Set([
    ...recipeCatalog.materials,
    ...recipeCatalog.intermediateMaterials,
    ...cropHarvestNames,
    ...EXTERNAL_RECIPE_INGREDIENTS
  ]);

  const RECIPE_IDS=new Set();
  EXTRA_RECIPES.forEach((r,index)=>{
    if(!r?.name){
      throw new Error("Recipe name is missing at index "+index);
    }

    const id=recipeId(r.name);

    if(RECIPE_IDS.has(id)){
      throw new Error("Duplicate recipe id: "+id);
    }

    if(r.facility!=="hand"&&!FACILITIES[r.facility]){
      throw new Error("Unknown recipe facility: "+r.facility);
    }

    const level=Number(r.level||1);
    if(!Number.isInteger(level)||level<1){
      throw new Error("Invalid recipe facility level: "+r.name);
    }

    if(!r.cost||typeof r.cost!=="object"){
      throw new Error("Recipe cost is missing: "+r.name);
    }

    const recipeCosts=[
      r.cost,
      ...(Array.isArray(r.costAlternatives)?r.costAlternatives:[])
    ];
    for(const candidateCost of recipeCosts){
      if(!candidateCost||typeof candidateCost!=="object"){
        throw new Error("Invalid recipe cost variant: "+r.name);
      }
      for(const materialName of Object.keys(candidateCost)){
        if(!KNOWN_RECIPE_INGREDIENTS.has(materialName)){
          throw new Error("Undefined recipe material: "+r.name+" -> "+materialName);
        }
      }
    }

    const preview=
      typeof r.make==="function"
        ? r.make()
        : null;

    if(!preview?.name||!preview?.kind){
      throw new Error("Recipe output is invalid: "+r.name);
    }

    r.id=id;
    r.displayName=String(r.name);
    r.output={
      name:String(preview.name),
      kind:String(preview.kind),
      quantity:Math.max(1,Number(preview.amount)||1)
    };

    RECIPE_IDS.add(id);
  });

  const ECONOMY_SELL_RATE=0.30;
  const ECONOMY_BUY_RATE=1.50;

  const SHOP_BASIC_MATERIALS=Object.freeze([
    "木材","鉄くず","布","革","ネジ","ボルト","接着剤",
    "プラスチック","ガラス","ケーブル","電子部品",
    "バッテリー","化学薬品","医療素材","火薬"
  ]);

  const SHOP_BASIC_RECIPE_NAMES=Object.freeze([
    "矢","9mm弾","12ゲージ弾","5.56mm弾","7.62mm弾",
    ".45ACP弾",".308弾","12ゲージ・スラッグ弾","12ゲージ・バックショット弾","ボルト",
    "応急包帯","止血帯","微量魔力薬","ランタン",
    "夜視の薬","耐毒の薬","軽身の薬","興奮剤"
  ]);

  // 価格の桁差（2026-12-20 ダッコフ参考）: 日常品は数百、武器は数千、
  // 高額品は1万〜2万級。売却=基本価値×0.30、購入=基本価値×1.50。
  // 素材の錨は★1=100 〜 ★5=5000。品目ごとの基礎価値は
  // efr_material_prices.js（tools/gen_material_prices.mjs 生成）が正本で、
  // 用途の広さ・入手経路・加工段階・重さから原則0.5〜2倍の幅を持つ。
  // 市場価格はこの品目別基礎価値に需給変動と圧力が掛かる。
  const MATERIAL_BASE_VALUES=Object.freeze({
    1:100,
    2:300,
    3:800,
    4:2000,
    5:5000
  });

  const AMMO_BASE_VALUES=Object.freeze({
    "9mm":30,
    "12ゲージ":100,
    "5.56mm":80,
    "7.62mm":100,
    "矢":15,
    ".45ACP":40,
    ".308":140,
    "12ゲージ・スラッグ":130,
    "12ゲージ・バックショット":120,
    "ボルト":25
  });

  const AMMO_TIER_VALUE_MULTIPLIERS=Object.freeze({
    1:1,
    2:1.4,
    3:1.8,
    4:2.4,
    5:3
  });

  // 貴重品（階層化）の基本価値。売却価格はこの値×ECONOMY_SELL_RATE。
  // 「小さい・軽い・高い」を作るための品目別価格帯（game.js の
  // VALUABLE_ITEMS と対応）。
  // 貴重品は売却専用ではなく素材としても使う（2026-12-15 きりあ
  // 「貴重品もなにかの素材にして」）。消費は名前一致なので kind は
  // loot（貴重品カテゴリ）のまま。割当は消費先ごとに分散し、
  // 希少なので必須量は1〜2個、後半の強化・レシピに置く：
  // 懐中時計→整備台Lv4×2 / 宝石→超濃縮魔力剤×1 / 金塊→売却専用（市場レベル廃止） /
  // 紋章板→工房Lv5×1 / 大型記録板→研究所Lv4×1 / 金箔パネル→工作台Lv5×1 /
  // 極秘文書→錬金台Lv5×1 / 記念碑オブジェクト→敷地拡張Lv10×1
  // （efr_garden.js）。装備強化は失敗時に素材が消えるため入れない。
  // 売却は代替として残し、売るか使うかの選択にする。
  // 売却価格は基本価値×0.30で3,000〜24,000。「高額品1つ＝武器数丁分」。
  const VALUABLE_BASE_VALUES=Object.freeze({
    "懐中時計":10000,
    "宝石":30000,
    "金塊":40000,
    "極秘文書":60000,
    "紋章板":36000,
    "金箔パネル":48000,
    "大型記録板":40000,
    "記念碑オブジェクト":80000
  });

  // 初期基本価値は現行の入手難易度に基づく共通値。
  const PET_BASE_VALUE=5000;
  const KEY_BASE_VALUES=Object.freeze({
    military:10000,
    research:10000,
    factory:10000,
    storage:10000,
    security:10000,
    special:10000
  });

  function findRecipeForItem(item){
    const name=String(item?.name||"");
    const kind=String(item?.kind||"");

    return EXTRA_RECIPES.find(recipe=>
      recipe?.output?.name===name &&
      recipe?.output?.kind===kind
    ) || null;
  }

  function recipeCostBaseValue(cost={},trail=new Set()){
    return Object.entries(cost||{}).reduce(
      (sum,[name,count])=>
        sum+
        materialUnitBaseValue(
          name,
          trail
        )*
        Math.max(0,Number(count)||0),
      0
    );
  }

  function materialUnitBaseValue(name,trail=new Set()){
    const materialName=String(name||"");
    const fruitTreeSapling=Object.values(window.EFRGarden?.fruitTreeCatalog||{})
      .find(tree=>tree.saplingName===materialName);
    if(fruitTreeSapling){
      return Math.max(1,Number(fruitTreeSapling.saplingBaseValue)||50);
    }
    const rarity=
      Number(
        X()?.materialRarity?.(materialName) ||
        X()?.catalog?.materialRarity?.(materialName) ||
        1
      );

    // 品目別基礎価値（生成表）が正本。表に無い素材はレアリティ錨へ落とす。
    const itemPrice=Number(window.EFRMaterialPrice?.(materialName)||0);
    const fallback=itemPrice>0
      ? itemPrice
      : Number(MATERIAL_BASE_VALUES[
          Math.max(1,Math.min(5,rarity))
        ]||10);

    if(trail.has(materialName)){
      return fallback;
    }

    const recipe=findRecipeForItem({
      name:materialName,
      kind:"material"
    });

    if(!recipe){
      return fallback;
    }

    const nextTrail=new Set(trail);
    nextTrail.add(materialName);

    const outputQuantity=Math.max(
      1,
      Number(recipe.output?.quantity||1)
    );

    const recipeValue=recipeCostBaseValue(
      recipe.cost,
      nextTrail
    );

    // 中間素材は品目別基礎価値と製作原価の両方を尊重する。
    return Math.max(
      fallback,
      Math.ceil(recipeValue/outputQuantity)
    );
  }

  function fallbackUnitBaseValue(item){
    const rarity=Math.max(
      1,
      Math.min(
        5,
        Number(item?.rarity||1)
      )
    );

    const rarityBase=
      Number(MATERIAL_BASE_VALUES[rarity]||10);

    const weight=Math.max(
      0,
      Number(item?.weight)||0
    );

    const slots=Math.max(
      1,
      Number(item?.slots||1)
    );

    const damage=Math.max(
      0,
      Number(item?.damage||item?.baseDamage||0)
    );

    const reduction=Math.max(
      0,
      Number(item?.reduction||0)
    );

    const capacity=Math.max(
      0,
      Number(item?.capacity||0)
    );

    const value=Math.max(
      0,
      Number(item?.value||0)
    );

    return Math.max(
      1,
      Math.ceil(
        rarityBase+
        weight*100+
        slots*50+
        damage*20+
        reduction*120+
        capacity*80+
        value*5
      )
    );
  }

  function itemUnitBaseValue(item,trail=new Set()){
    if(!item){
      return 0;
    }

    const kind=String(item.kind||"");
    const name=String(item.name||"");
    if(kind==="heal"){
      const farmBaseValue=Number(item.farmBaseValue);
      if(Number.isFinite(farmBaseValue)&&farmBaseValue>0)return farmBaseValue;
      const farmCrop=Object.values(window.EFRGarden?.cropCatalog||{})
        .find(crop=>crop.harvestName===name);
      if(farmCrop)return Math.max(0,Number(farmCrop.baseValue)||0);
    }

    if(kind==="pet"){
      return item?.petId ? PET_BASE_VALUE : 0;
    }

    if(kind==="key"){
      // 残り使用回数に比例（使いかけの鍵を満額で売る抜け道を防ぐ）
      const usesLeft=Math.max(
        1,
        Math.min(3,Math.floor(Number(item?.usesLeft))||3)
      );
      return Math.round(
        Number(KEY_BASE_VALUES[String(item?.keyType||"")]||0) *
        usesLeft / 3
      );
    }

    if(kind==="ammo"){
      const suffix=name.match(/ Lv\.([2-5])$/);
      const ammoType=String(
        item.ammoType||
        name.replace(/ Lv\.[2-5]$/,"")
      );
      const level=Math.max(
        1,
        Math.min(5,Math.floor(Number(item.ammoLevel||suffix?.[1]||1)))
      );
      const baseValue=Number(
        AMMO_BASE_VALUES[ammoType]||
        AMMO_BASE_VALUES[name]||
        5
      );
      return Math.ceil(
        baseValue*
        Number(AMMO_TIER_VALUE_MULTIPLIERS[level]||1)
      );
    }

    if(kind==="material"){
      // 金策作物の収穫物は作物表の基礎価値が正本（市場の相場もここに乗る）。
      const farmBaseValue=Number(item.farmBaseValue);
      if(Number.isFinite(farmBaseValue)&&farmBaseValue>0)return farmBaseValue;
      return materialUnitBaseValue(
        name,
        trail
      );
    }

    if(kind==="blueprint"){
      const recipe=EXTRA_RECIPES.find(
        entry=>
          String(entry?.id||"")===
          String(item?.recipeId||"")
      );

      if(recipe?.output){
        const outputItem={
          name:recipe.output.name,
          kind:recipe.output.kind
        };

        return Math.max(
          1,
          Math.floor(
            itemUnitBaseValue(
              outputItem,
              new Set([...trail,name])
            )*.20
          )
        );
      }

      return 10;
    }

    const recipe=findRecipeForItem(item);

    if(
      recipe &&
      !trail.has(name)
    ){
      const nextTrail=new Set(trail);
      nextTrail.add(name);

      const outputQuantity=Math.max(
        1,
        Number(recipe.output?.quantity||1)
      );

      const recipeValue=recipeCostBaseValue(
        recipe.cost,
        nextTrail
      );

      return Math.max(
        1,
        Math.ceil(recipeValue/outputQuantity)
      );
    }

    if(kind==="weaponPart"){
      const rarity=Math.max(
        1,
        Math.min(
          5,
          Number(item.rarity||1)
        )
      );

      return Number(
        MATERIAL_BASE_VALUES[rarity]||10
      )*4;
    }

    if(kind==="loot"){
      const valuableValue=Number(
        VALUABLE_BASE_VALUES[name]||0
      );

      if(valuableValue>0){
        return valuableValue;
      }

      const rarity=Math.max(
        1,
        Math.min(
          5,
          Number(item.rarity||1)
        )
      );

      return Number(
        MATERIAL_BASE_VALUES[rarity]||10
      );
    }

    if(kind==="storageCase"){
      return Math.max(0,Math.floor(Number(item.value)||0));
    }

    return fallbackUnitBaseValue(item);
  }

  // 残量制アイテム（医療キット・MP薬）の満量。game.js の itemPoolMax と同じ定義
  function poolMaxForValue(item){
    if(!item)return 0;
    if(item.kind==="mpRestore")return Math.max(0,Math.floor(Number(item.value)||0));
    if(
      item.kind==="heal" &&
      !item.foodBuff && !item.drinkBuff &&
      !(Number(item.foodRestore)||0) &&
      !(Number(item.waterRestore)||0) &&
      !(Number(item.mpRestore)||0)
    )return Math.max(0,Math.floor(Number(item.value)||0));
    return 0;
  }

  function itemBasicValue(item){
    if(!item){
      return 0;
    }

    const unit=itemUnitBaseValue(item);
    let amount=
      item.kind==="ammo" ||
      item.kind==="material" ||
      Boolean(item.produceQuality)
        ? Math.max(
            1,
            Math.floor(
              Number(item.amount)||1
            )
          )
        : 1;

    // 残量制アイテムは残りに応じて価値が下がる（スタックは本数分）
    const poolMax=poolMaxForValue(item);
    if(poolMax>0){
      const stacks=Math.max(1,Math.floor(Number(item.amount)||1));
      amount=item.charges===undefined
        ? stacks
        : (stacks-1)+Math.max(0,Math.min(1,(Number(item.charges)||0)/poolMax));
    }

    return Math.max(
      0,
      unit*amount
    );
  }

  function itemSellPrice(item){
    if(!item)return 0;

    // 金策作物は kind:"material" の収穫物にも品質が付くため、素材も作物表を引く。
    const farmCrop=(item.kind==="heal"||item.kind==="material")
      ? Object.values(window.EFRGarden?.cropCatalog||{})
          .find(crop=>crop.harvestName===String(item.name||""))
      : null;
    const storedFarmBaseValue=Number(item.farmBaseValue);
    const qualityBaseValue=farmCrop
      ? Number(farmCrop.baseValue||0)
      : Number.isFinite(storedFarmBaseValue)&&storedFarmBaseValue>0
        ? storedFarmBaseValue
        : 0;

    if((item.kind==="heal"||item.kind==="material")&&item.produceQuality&&qualityBaseValue>0){
      const multiplier=item.produceQuality==="gold"
        ? 2
        : item.produceQuality==="silver"
          ? 1.5
          : 1;
      const amount=Math.max(1,Math.floor(Number(item.amount)||1));
      const unitPrice=Math.max(
        1,
        Math.floor(
          qualityBaseValue*multiplier*ECONOMY_SELL_RATE
        )
      );
      return unitPrice*amount;
    }

    const baseValue=itemBasicValue(item);
    if(baseValue<=0)return 0;
    return Math.max(1,Math.floor(baseValue*ECONOMY_SELL_RATE));
  }

  function shopPurchasePrice(item){
    const baseValue=itemBasicValue(item);
    if(!item||baseValue<=0)return 0;
    let price=Math.max(
      itemSellPrice(item)+1,
      Math.ceil(baseValue*ECONOMY_BUY_RATE)
    );
    if(window.EFRGarden?.dayState?.(0)?.id==="market"){
      price=Math.max(1,Math.floor(price*0.85));
    }
    // レイドイベント（負傷した生存者）の恩返し：期限内は1割引。
    const favorUntil=Number(G()?.save?.survivorFavorUntilDay);
    const today=Number(
      window.EFRGarden?.calendar?.()?.dayIndex ??
      G()?.save?.base?.garden?.completedExpeditions ??
      0
    );
    if(Number.isFinite(favorUntil)&&today<favorUntil){
      price=Math.max(1,Math.floor(price*0.9));
    }
    return price;
  }

  // ---- 店舗・ラインナップ・在庫 ----
  // 雑貨屋・料理屋・武具屋・魔法店は日替わりラインナップ（日付から決定的に選出、在庫は持ち越さない）。
  // 武具屋と魔法店は枠ごとに在庫1、買われると翌日に次の品が入荷する。
  // 応急包帯だけは常時・無限（最低ランクの回復薬）。
  const SHOP_RESTOCK_DAYS=1;
  // 店舗再編（2026-12-10）：弾薬・投擲物は武具屋、MP回復は魔法店、
  // 雑貨屋はHP回復・素材・バッグ（倉庫ケース）の主軸に寄せた。
  // 武具屋の日替わり枠は弾薬の特価枠（常時在庫とは別枠）。
  // 店舗再編 Part 4（2026-12-10）：種苗店を廃止し種・苗は雑貨屋へ統合。
  // 雑貨屋の8枠の中で種が埋没しないよう、種・苗専用の確保枠を設ける。
  // 新店舗「料理屋」は料理（調理済み）と食材を日替わりで出す。
  // 料理と食材の両方が毎日並ぶよう、食材にも確保枠を設ける。
  // 枠構成（2026-12-15）: 武具屋=武具スロット4＋弾薬・投擲の日替わり6、
  // 魔法店=杖2（日替わり杖1＋固定の素杖1）＋魔法の日替わり4。
  // 常時弾薬とスペル/挙動パーツ提示（各3種）はこの日替わり枠とは別枠。
  const SHOP_ROTATION_SLOTS={"雑貨屋":8,"料理屋":8,"武具屋":6,"魔法店":4};
  const SHOP_SEED_RESERVE_SLOTS=4;
  const SHOP_INGREDIENT_RESERVE_SLOTS=3;
  const SHOP_INGREDIENT_MATERIALS=Object.freeze([
    "調味塩","胡椒","酵母","だし素材","醤油","味噌","料理酒","みりん","香辛料","干し椎茸"
  ]);
  // 弾薬は武具屋で常時販売（割高）。在庫は発数単位で管理し、
  // 日付が変わると上限まで補充される（rotationStock の日次リセットで吸収）。
  // 日替わり枠の弾薬（通常レート×1.5）は特価として別枠で共存する。
  const AMMO_ALWAYS_BUY_RATE=2.0;
  const AMMO_ALWAYS_STOCK_CAPS=Object.freeze({
    "9mm":120,"12ゲージ":60,"5.56mm":120,"7.62mm":80,"矢":240,
    ".45ACP":120,".308":60,"12ゲージ・スラッグ":40,"12ゲージ・バックショット":40,"ボルト":180
  });
  const AMMO_ALWAYS_RECIPE_NAMES=Object.freeze([
    "9mm弾","12ゲージ弾","5.56mm弾","7.62mm弾","矢",
    ".45ACP弾",".308弾","12ゲージ・スラッグ弾","12ゲージ・バックショット弾","ボルト"
  ]);

  function shopAmmoAlwaysPrice(item){
    const baseValue=itemBasicValue(item);
    if(!item||baseValue<=0)return 0;
    return Math.max(1,Math.ceil(baseValue*AMMO_ALWAYS_BUY_RATE));
  }
  const SHOP_SLOT_COUNTS={armory:4,magic:1,staff:1};
  const SHOP_STORE_OF_SLOT={armory:"武具屋",magic:"魔法店",staff:"魔法店"};
  // 食料・飲料は雑貨屋で常時販売。在庫は日替わり在庫と同じ枠で管理し、
  // 日付（出撃完了数）が変わると上限まで補充される。
  // 緊急用という位置づけで、回復量は控えめ・価格は高め（2026-11-27決定）。
  // 飲料水（戦利品・回復55）とは別物として、店売り専用の携帯飲料水にする。
  const SHOP_SUPPLY_STOCK=5;
  const SHOP_SUPPLIES=[
    {
      id:"supply:ration",
      price:800,
      item:{name:"携帯食糧",kind:"heal",value:15,foodRestore:25,waterRestore:0,amount:1,slots:1,gridW:1,gridH:1,weight:.4}
    },
    {
      id:"supply:water",
      price:600,
      item:{name:"携帯飲料水",kind:"heal",value:15,foodRestore:0,waterRestore:25,amount:1,slots:1,gridW:1,gridH:1,weight:.5}
    }
  ];

  function shopToday(){
    const g=window.EFRGarden?.ensureBase?.();
    const day=Number(g?.completedExpeditions||0);
    return Number.isFinite(day)?Math.max(0,Math.trunc(day)):0;
  }

  function shopState(){
    const a=G();
    if(!a?.save)return null;
    a.save.base=a.save.base||{level:1,xp:0,facilities:{}};
    let state=a.save.base.shop;
    if(!state||typeof state!=="object"){
      state=a.save.base.shop={rotationDay:-1,rotationStock:{},slots:{armory:[],magic:[]}};
    }
    if(typeof state.rotationDay!=="number")state.rotationDay=-1;
    if(!state.rotationStock||typeof state.rotationStock!=="object")state.rotationStock={};
    if(!state.slots||typeof state.slots!=="object")state.slots={armory:[],magic:[]};
    if(!Array.isArray(state.slots.armory))state.slots.armory=[];
    if(!Array.isArray(state.slots.magic))state.slots.magic=[];
    if(!Array.isArray(state.slots.staff))state.slots.staff=[];
    if(!state.spellOffer||typeof state.spellOffer!=="object")state.spellOffer={period:-1,ids:[],sold:[]};
    if(!Array.isArray(state.spellOffer.ids))state.spellOffer.ids=[];
    if(!Array.isArray(state.spellOffer.sold))state.spellOffer.sold=[];
    if(!state.behaviorOffer||typeof state.behaviorOffer!=="object")state.behaviorOffer={period:-1,ids:[],sold:[]};
    if(!Array.isArray(state.behaviorOffer.ids))state.behaviorOffer.ids=[];
    if(!Array.isArray(state.behaviorOffer.sold))state.behaviorOffer.sold=[];
    return state;
  }

  function shopHash(text){
    let h=2166136261;
    for(let i=0;i<text.length;i++){
      h^=text.charCodeAt(i);
      h=Math.imul(h,16777619);
    }
    return h>>>0;
  }

  function shopStoreFor(product){
    if(product.id.startsWith("dish:")||product.id.startsWith("ingredient:"))return "料理屋";
    if(product.item?.kind==="mpRestore")return "魔法店";
    if(product.item?.kind==="ammo")return "武具屋";
    if(product.item?.kind==="throwable")return "武具屋";
    if(
      product.item?.kind==="heal" &&
      (!!product.item?.foodBuff || !!product.item?.drinkBuff) &&
      !(Number(product.item?.foodRestore)||0) &&
      !(Number(product.item?.waterRestore)||0)
    )return "魔法店";
    return "雑貨屋";
  }

  function rotationStockFor(product){
    if(product.id==="recipe:応急包帯")return null;
    const kind=product.item?.kind;
    if(product.id.startsWith("seed:"))return 5;
    if(product.id.startsWith("fruit-tree-sapling:"))return 3;
    if(kind==="ammo")return 6;
    if(kind==="heal"||kind==="mpRestore")return 3;
    return 4;
  }

  function slotPool(slotKey){
    const pool=[];
    for(const recipe of EXTRA_RECIPES){
      if(!recipe||typeof recipe.make!=="function")continue;
      let item=null;
      try{item=normalizeStashItem(recipe.make());}catch(error){item=null;}
      if(!item)continue;
      const isStaff=item.magicStaff===true;
      const inPool=slotKey==="magic"
        ? isStaff
        : (item.kind==="weapon"&&!isStaff)||item.kind==="armor";
      if(inPool)pool.push(recipe.name);
    }
    return pool;
  }

  // 強い魔法ほど出にくい重み付き抽選（コストが高い魔法ほど重み小）
  function spellWeight(def){
    const cost=Number(def?.cost)||0;
    return cost>=26?1:cost>=19?2:3;
  }

  function spellPrice(def){
    return Math.ceil((1500+(Number(def?.cost)||0)*50)/100)*100;
  }

  // 挙動パーツも魔法パーツと同型: 魔法店で毎日3種を
  // 1個ずつ売る。価格はMPコストから魔法パーツと同じ式で決める。
  function behaviorPrice(def){
    return Math.ceil((1500+(Number(def?.mp)||0)*50)/100)*100;
  }

  function pickBehaviorOffer(period){
    const catalog=window.EFRMagic?.behaviorCatalog?.()||[];
    const rest=catalog.slice();
    const picks=[];
    for(let i=0;i<3&&rest.length;i++){
      const idx=shopHash("behaviorparts:"+period+":"+i)%rest.length;
      picks.push(rest[idx].id);
      rest.splice(idx,1);
    }
    return picks;
  }

  function pickSpellOffer(period){
    const catalog=window.EFRMagic?.spellCatalog?.()||[];
    const rest=catalog.slice();
    const picks=[];
    for(let i=0;i<3&&rest.length;i++){
      const total=rest.reduce((sum,def)=>sum+spellWeight(def),0);
      let r=shopHash("spellparts:"+period+":"+i)%total;
      let idx=0;
      for(let j=0;j<rest.length;j++){
        r-=spellWeight(rest[j]);
        if(r<0){idx=j;break;}
      }
      picks.push(rest[idx].id);
      rest.splice(idx,1);
    }
    return picks;
  }

  function reconcileShop(state,today){
    let changed=false;
    if(state.rotationDay!==today){
      state.rotationDay=today;
      state.rotationStock={};
      changed=true;
    }
    for(const slotKey of ["armory","magic","staff"]){
      const slots=state.slots[slotKey];
      while(slots.length<SHOP_SLOT_COUNTS[slotKey]){
        slots.push({restockDay:0});
        changed=true;
      }
      for(const slot of slots){
        if(Number(slot?.restockDay||0)>today+SHOP_RESTOCK_DAYS){
          slot.restockDay=today+SHOP_RESTOCK_DAYS;
          changed=true;
        }
      }
    }
    const spellPeriod=today;
    if(state.spellOffer.period!==spellPeriod){
      state.spellOffer.period=spellPeriod;
      state.spellOffer.ids=pickSpellOffer(spellPeriod);
      state.spellOffer.sold=[];
      changed=true;
    }
    if(state.behaviorOffer.period!==spellPeriod){
      state.behaviorOffer.period=spellPeriod;
      state.behaviorOffer.ids=pickBehaviorOffer(spellPeriod);
      state.behaviorOffer.sold=[];
      changed=true;
    }
    // 一時的に広げた店仕様のセーブが残っていても、提示3種・在庫1へ戻す。
    for(const offer of [state.spellOffer,state.behaviorOffer]){
      if(offer.ids.length>3){
        offer.ids=offer.ids.slice(0,3);
        changed=true;
      }
      const sold=[...new Set(offer.sold)];
      if(sold.length!==offer.sold.length){
        offer.sold=sold;
        changed=true;
      }
    }
    // 魔法の杖の固定枠：在庫がある間は同じ1本を出し続け、売れたら翌日入荷で新しい1本を用意する
    const staffSlot=state.slots.staff?.[0];
    if(
      staffSlot&&
      today>=Number(staffSlot.restockDay||0)&&
      !staffSlot.item&&
      typeof window.EFRMagic?.makeStaff==="function"
    ){
      try{staffSlot.item=normalizeStashItem(window.EFRMagic.makeBlankStaff?.()||window.EFRMagic.makeStaff());}catch(error){staffSlot.item=null;}
      if(staffSlot.item)changed=true;
    }
    return changed;
  }

  // 買われていない枠は1日ごとに品が入れ替わる（日付から決定的に選出）。
  // 前日と同じ品が同じ枠に残らないよう、前日の選出も避ける（プールに余裕がある場合）。
  function dailySlotPick(slotKey,index,day,pool,taken){
    const start=shopHash(slotKey+":"+index+":"+day)%pool.length;
    for(let k=0;k<pool.length;k++){
      const candidate=pool[(start+k)%pool.length];
      if(!taken.has(candidate))return candidate;
    }
    return pool[start];
  }

  function dailySlotLineup(slotKey,day,pool,avoidPrevious){
    const picks=[];
    const taken=new Set();
    const previous=avoidPrevious&&day>0
      ? dailySlotLineup(slotKey,day-1,pool,false)
      : [];
    for(let i=0;i<SHOP_SLOT_COUNTS[slotKey];i++){
      const banned=new Set(taken);
      if(avoidPrevious&&pool.length>SHOP_SLOT_COUNTS[slotKey]&&previous[i])banned.add(previous[i]);
      const chosen=dailySlotPick(slotKey,i,day,pool,banned);
      taken.add(chosen);
      picks.push(chosen);
    }
    return picks;
  }

  function slotProduct(state,slotKey,index,today,lineup){
    const slot=state.slots[slotKey][index];
    const store=SHOP_STORE_OF_SLOT[slotKey];
    const id="slot:"+slotKey+":"+index;
    if(today<Number(slot?.restockDay||0)){
      return {
        id,name:"入荷待ち",category:"入荷待ち",item:null,price:0,
        store,stock:0,placeholder:true,
        restockIn:Math.max(0,Number(slot?.restockDay||0)-today),
        slot:{key:slotKey,index}
      };
    }
    let item=null;
    let priceFloor=0;
    if(slotKey==="staff"){
      item=slot?.item?normalizeStashItem(slot.item):null;
      priceFloor=300;
    }else{
      const recipeName=lineup?lineup[index]:null;
      const recipe=recipeName?EXTRA_RECIPES.find(entry=>entry.name===recipeName):null;
      try{item=recipe?normalizeStashItem(recipe.make()):null;}catch(error){item=null;}
    }
    if(!item){
      return {
        id,name:"入荷待ち",category:"入荷待ち",item:null,price:0,
        store,stock:0,placeholder:true,restockIn:0,
        slot:{key:slotKey,index}
      };
    }
    return {
      id,name:String(item.name||""),
      category:item.kind==="armor"?"防具":item.magicStaff===true?"杖":"武器",
      item,price:priceFloor?Math.max(shopPurchasePrice(item),priceFloor):shopPurchasePrice(item),
      store,stock:1,
      slot:{key:slotKey,index}
    };
  }

  // ---- 汚染商会（2026-12-19きりあ指示） ----
  // 核（毒性・エネルギー・変異の合計個数）を通貨とする店。
  // 商品は核付与済み装備と浄化済み遺物だけ。補充は他の店と同じく
  // 1日毎にランダム（日付から決定的に選出、在庫は各1で持ち越さない）。
  const CORE_SHOP_STORE="汚染商会";
  const CORE_NAMES=Object.freeze(["毒性核","エネルギー核","変異核"]);
  const CORE_SHOP_EQUIPMENT_SLOTS=3;
  const CORE_SHOP_RELIC_SLOTS=3;
  // レアリティ分布の歯止めは緩めない（Legendary 2%）。
  const CORE_SHOP_RARITY_WEIGHTS=Object.freeze([50,28,14,6,2]);
  const CORE_SHOP_EQUIPMENT_PRICES=Object.freeze([2,3,4,6,9]);
  const CORE_SHOP_RELIC_PRICES=Object.freeze([1,2,3,5,8]);
  // 核付与は装備ごとに1つ、通常オプションとは別枠。
  // 効果は既存オプション定義を流用し、efr_options.js が集約する。
  const CORE_INFUSION_POOLS=Object.freeze({
    "毒性核":Object.freeze({
      melee:["melee_bleed","melee_burn"],
      gun:["gun_burn","gun_knock"],
      magic:["magic_burn","magic_frost"],
      armor:["armor_antitoxin","armor_dampen"]
    }),
    "エネルギー核":Object.freeze({
      melee:["melee_swift","melee_light"],
      gun:["gun_precision","gun_reload"],
      magic:["magic_power","magic_haste"],
      armor:["armor_swift","armor_mpcircuit"]
    }),
    "変異核":Object.freeze({
      melee:["melee_lifesteal","melee_adversity"],
      gun:["gun_lifesteal","gun_adversity"],
      magic:["magic_lifesteal","magic_mpsteal"],
      armor:["armor_regen","armor_vitality"]
    })
  });

  function coreShopRng(seedText){
    let state=shopHash(seedText)||1;
    return ()=>{
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      return state/4294967296;
    };
  }

  function coreShopRollRarity(rng){
    const total=CORE_SHOP_RARITY_WEIGHTS.reduce((a,b)=>a+b,0);
    let roll=rng()*total;
    for(let i=0;i<CORE_SHOP_RARITY_WEIGHTS.length;i++){
      roll-=CORE_SHOP_RARITY_WEIGHTS[i];
      if(roll<=0)return i+1;
    }
    return 1;
  }

  function coreCount(){
    return CORE_NAMES.reduce((sum,name)=>sum+materialCount(name),0);
  }

  // 支払いは核の合計個数。種類は問わず、所持の多い核から先に使う
  // （施設建設で特定の核が要るため、種類の偏りを増やさない）。
  function corePaymentCost(price){
    let rest=Math.max(0,Math.floor(Number(price)||0));
    if(rest<=0)return {};
    const owned=CORE_NAMES
      .map(name=>({name,count:materialCount(name)}))
      .sort((a,b)=>b.count-a.count);
    if(owned.reduce((sum,entry)=>sum+entry.count,0)<rest)return null;
    const cost={};
    for(const entry of owned){
      if(rest<=0)break;
      const pay=Math.min(rest,entry.count);
      if(pay>0){cost[entry.name]=pay;rest-=pay;}
    }
    return rest===0?cost:null;
  }

  // 自前付与（柱3）: 整備台Lv4で核1個を消費し、装備中の武器・防具に
  // 恒常付与を付ける。核の種類で効果系統が決まり、候補は汚染商会の
  // 付与プールと同じ。付与は装備ごとに1つで、上書きは核を再消費する。
  // 通常オプションと完全重複する候補だけ抽選から外す（核付与は別枠）。
  const CORE_INFUSION_REQUIRED_LEVEL=4;
  const CORE_INFUSION_COST=1;

  function coreInfusionCandidates(item,coreName){
    const itemPool=window.EFREquipmentOptions?.poolForItem?.(item);
    if(!itemPool)return [];
    const pool=CORE_INFUSION_POOLS[coreName]?.[itemPool]||[];
    const optionDefs=(item.options||[])
      .map(id=>window.EFREquipmentOptions?.definition?.(id))
      .filter(Boolean);
    return pool.filter(id=>{
      const def=window.EFREquipmentOptions?.definition?.(id);
      if(!def)return false;
      return !optionDefs.some(existing=>existing.id===id);
    });
  }

  function coreInfusionInfo(slot,coreName){
    const a=G();
    const item=a?.save?.equipment?.[slot]||null;
    const level=facilityLevel("maintenance");
    const owned=CORE_NAMES.includes(coreName)?materialCount(coreName):0;
    const candidates=item?coreInfusionCandidates(item,coreName):[];
    const currentDef=item?.coreInfusion?.optionId
      ? window.EFREquipmentOptions?.definition?.(item.coreInfusion.optionId)
      : null;
    let reason="";
    if(!item)reason="装備がありません";
    else if(!window.EFREquipmentOptions?.poolForItem?.(item))reason="付与対象外";
    else if(level<CORE_INFUSION_REQUIRED_LEVEL)reason="整備台Lv."+CORE_INFUSION_REQUIRED_LEVEL+"が必要";
    else if(owned<CORE_INFUSION_COST)reason=coreName+"不足";
    else if(!candidates.length)reason="付与できる効果がありません";
    return {
      slot,coreName,item,
      target:Boolean(item&&window.EFREquipmentOptions?.poolForItem?.(item)),
      level,requiredLevel:CORE_INFUSION_REQUIRED_LEVEL,
      owned,cost:CORE_INFUSION_COST,
      candidates:candidates.slice(),
      current:item?.coreInfusion?{...item.coreInfusion}:null,
      currentLabel:currentDef
        ? "核付与："+currentDef.name+"（"+currentDef.desc+"）"
        : "",
      canInfuse:!reason,
      reason
    };
  }

  function infuseEquipmentCore(slot,coreName,rng){
    const info=coreInfusionInfo(slot,coreName);
    if(!info.canInfuse){
      if(info.reason)log(info.reason);
      return false;
    }
    const random=typeof rng==="function"?rng:Math.random;
    const optionId=info.candidates[
      Math.floor(random()*info.candidates.length)%info.candidates.length
    ];
    if(!consumeMaterial(coreName,CORE_INFUSION_COST)){
      log(coreName+"不足");
      return false;
    }
    info.item.coreInfusion={core:coreName,optionId};
    const def=window.EFREquipmentOptions?.definition?.(optionId);
    G()?.persist?.();
    G()?.renderInventory?.();
    window.EFRHub?.render?.();
    log(String(info.item.name||"装備")+"に核付与："+(def?.name||optionId));
    return {success:true,slot,coreName,optionId};
  }

  function coreShopEquipmentPool(){
    const pool=[];
    for(const recipe of EXTRA_RECIPES){
      if(!recipe||typeof recipe.make!=="function")continue;
      let item=null;
      try{item=normalizeStashItem(recipe.make());}catch(error){item=null;}
      if(!item)continue;
      if(window.EFREquipmentOptions?.poolForItem?.(item)){
        pool.push(recipe.name);
      }
    }
    return pool;
  }

  function coreShopProducts(state,today){
    const products=[];
    const pool=coreShopEquipmentPool();
    const taken=new Set();
    for(let i=0;i<CORE_SHOP_EQUIPMENT_SLOTS&&pool.length;i++){
      const rng=coreShopRng("coreshop:equip:"+today+":"+i);
      let recipeName=null;
      const start=Math.floor(rng()*pool.length);
      for(let k=0;k<pool.length;k++){
        const candidate=pool[(start+k)%pool.length];
        if(!taken.has(candidate)){recipeName=candidate;break;}
      }
      if(!recipeName)break;
      taken.add(recipeName);
      const recipe=EXTRA_RECIPES.find(entry=>entry.name===recipeName);
      let item=null;
      try{item=normalizeStashItem(recipe.make());}catch(error){item=null;}
      if(!item)continue;
      item.rarity=coreShopRollRarity(rng);
      window.EFREquipmentOptions?.rollOptions?.(item,rng);
      const coreName=CORE_NAMES[Math.floor(rng()*CORE_NAMES.length)%CORE_NAMES.length];
      const itemPool=window.EFREquipmentOptions?.poolForItem?.(item)||"melee";
      const infusionPool=CORE_INFUSION_POOLS[coreName]?.[itemPool]||[];
      let infusionId=null;
      const infusionStart=infusionPool.length
        ? Math.floor(rng()*infusionPool.length) : 0;
      for(let k=0;k<infusionPool.length;k++){
        const candidate=infusionPool[(infusionStart+k)%infusionPool.length];
        const def=window.EFREquipmentOptions?.definition?.(candidate);
        const conflict=(item.options||[]).some(id=>{
          const existing=window.EFREquipmentOptions?.definition?.(id);
          return id===candidate||
            (def?.group&&existing?.group===def.group);
        });
        if(!conflict){infusionId=candidate;break;}
      }
      if(!infusionId&&infusionPool.length)infusionId=infusionPool[infusionStart];
      const infusionDef=infusionId
        ? window.EFREquipmentOptions?.definition?.(infusionId) : null;
      if(infusionId){
        item.coreInfusion={core:coreName,optionId:infusionId};
      }
      const price=CORE_SHOP_EQUIPMENT_PRICES[item.rarity-1];
      const id="coreshop:"+today+":equip:"+i;
      if(!(id in state.rotationStock))state.rotationStock[id]=1;
      products.push({
        id,
        name:String(item.name||recipeName),
        category:item.kind==="armor"?"防具":item.magicStaff===true?"杖":"武器",
        item,
        price,
        corePrice:price,
        store:CORE_SHOP_STORE,
        stock:state.rotationStock[id],
        detailLine:"レア度"+item.rarity+
          (infusionDef?" / 核付与："+infusionDef.name+"（"+infusionDef.desc+"）":"")
      });
    }
    const zones=["toxic","energy","biological"];
    for(let i=0;i<CORE_SHOP_RELIC_SLOTS;i++){
      if(typeof window.EFRRelic?.makeRelic!=="function")break;
      const rng=coreShopRng("coreshop:relic:"+today+":"+i);
      const zone=zones[Math.floor(rng()*zones.length)%zones.length];
      // 店の遺物は浄化済みで効果判明のものだけを売る。
      const item=window.EFRRelic.makeRelic(zone,0.25,rng);
      item.rarity=coreShopRollRarity(rng);
      item.effect.value*=0.85+rng()*0.3;
      item.purified=true;
      item.contaminated=false;
      item.description="浄化済みの遺物";
      window.EFRRelic.normalizeRelic?.(item);
      const price=CORE_SHOP_RELIC_PRICES[item.rarity-1];
      const id="coreshop:"+today+":relic:"+i;
      if(!(id in state.rotationStock))state.rotationStock[id]=1;
      products.push({
        id,
        name:String(item.name||"遺物"),
        category:"遺物",
        item,
        price,
        corePrice:price,
        store:CORE_SHOP_STORE,
        stock:state.rotationStock[id],
        detailLine:window.EFRRelic.effectLabel?.(item)||""
      });
    }
    return products;
  }

  function shopProducts(){
    const candidates=[];

    for(const name of SHOP_BASIC_MATERIALS){
      const item=normalizeStashItem({
        name,
        kind:"material",
        amount:1,
        slots:1
      });
      if(!item)continue;
      candidates.push({
        id:"material:"+name,
        name,
        category:"素材",
        item,
        price:shopPurchasePrice(item)
      });
    }

    for(const recipeName of SHOP_BASIC_RECIPE_NAMES){
      const recipe=EXTRA_RECIPES.find(entry=>entry.name===recipeName);
      if(!recipe||typeof recipe.make!=="function")continue;
      const item=normalizeStashItem(recipe.make());
      if(!item)continue;
      const category=item.kind==="ammo"
        ? "弾薬"
        : item.kind==="heal"||item.kind==="mpRestore"
          ? "回復"
          : item.lantern===true
            ? "工具"
            : "素材";
      candidates.push({
        id:"recipe:"+recipeName,
        name:String(item.name||recipeName),
        category,
        item,
        price:shopPurchasePrice(item)
      });
    }

    const farmCalendar=window.EFRGarden?.calendar?.();
    const cropCatalog=Object.values(window.EFRGarden?.cropCatalog||{});
    const greenhouseGarden=window.EFRGarden?.ensureBase?.();
    const greenhouseBuilt=Boolean(greenhouseGarden?.objects?.some(object=>object?.type==="greenhouse"));
    if(farmCalendar&&(farmCalendar.season!=="冬"||greenhouseBuilt)){
      for(const crop of cropCatalog){
        if(farmCalendar.season==="冬"?!greenhouseBuilt:!crop.seasons.includes(farmCalendar.season))continue;
        const item=normalizeStashItem({
          name:crop.seedName,
          kind:"material",
          amount:1,
          slots:1,
          gridW:1,
          gridH:1,
          weight:.1
        });
        if(!item)continue;
        candidates.push({
          id:"seed:"+crop.seedName,
          name:crop.seedName,
          category:"種",
          item,
          price:shopPurchasePrice(item)
        });
      }
    }

    // Fruit saplings use the common shop and stash transaction.
    for(const tree of Object.values(window.EFRGarden?.fruitTreeCatalog||{})){
      const item=normalizeStashItem({
        name:tree.saplingName,
        kind:"material",
        amount:1,
        slots:1,
        gridW:1,
        gridH:1,
        weight:.1
      });
      if(!item)continue;
      candidates.push({
        id:"fruit-tree-sapling:"+tree.saplingName,
        name:tree.saplingName,
        category:"果樹苗",
        item,
        price:shopPurchasePrice(item)
      });
    }

    // 料理屋の料理：調理台（kitchen）レシピのうち、調理済みアイテム
    // （kind:"heal"）を出すものを候補にする。価格は通常の購入レート。
    for(const recipe of EXTRA_RECIPES){
      if(!recipe||recipe.facility!=="kitchen"||typeof recipe.make!=="function")continue;
      let item=null;
      try{item=normalizeStashItem(recipe.make());}catch(error){item=null;}
      if(!item||item.kind!=="heal")continue;
      candidates.push({
        id:"dish:"+recipe.name,
        name:String(item.name||recipe.name),
        category:"料理",
        item,
        price:shopPurchasePrice(item)
      });
    }

    // 料理屋の食材：作物の収穫物・果物と、調味料などの食材素材。
    const ingredientNames=new Set();
    const pushIngredient=(harvestName,template)=>{
      if(!harvestName||ingredientNames.has(harvestName))return;
      ingredientNames.add(harvestName);
      const item=normalizeStashItem({...template,amount:1});
      if(!item)return;
      candidates.push({
        id:"ingredient:"+harvestName,
        name:harvestName,
        category:"食材",
        item,
        price:shopPurchasePrice(item)
      });
    };
    for(const crop of cropCatalog){
      if(crop.harvestItem)pushIngredient(crop.harvestName,crop.harvestItem);
    }
    for(const tree of Object.values(window.EFRGarden?.fruitTreeCatalog||{})){
      if(tree.harvestItem)pushIngredient(tree.harvestName,tree.harvestItem);
    }
    for(const name of SHOP_INGREDIENT_MATERIALS){
      pushIngredient(name,{name,kind:"material",slots:1,gridW:1,gridH:1,weight:.1});
    }

    const state=shopState();
    const today=shopToday();
    if(state&&reconcileShop(state,today))G()?.persist?.();

    const products=[];
    if(state){
      for(const store of ["雑貨屋","料理屋","武具屋","魔法店"]){
        const pool=candidates.filter(product=>shopStoreFor(product)===store);
        const fixed=pool.filter(product=>rotationStockFor(product)===null);
        const rotating=pool.filter(product=>rotationStockFor(product)!==null);
        const taken=new Set(fixed.map(product=>product.id));
        const lineup=[...fixed];
        const slotCount=Math.max(0,SHOP_ROTATION_SLOTS[store]-fixed.length);
        const pickRotating=(poolList,count,tag)=>{
          const picked=[];
          for(let i=0;i<count;i++){
            if(!poolList.length)break;
            const start=shopHash(store+":"+today+":"+tag+i)%poolList.length;
            let chosen=null;
            for(let k=0;k<poolList.length;k++){
              const candidate=poolList[(start+k)%poolList.length];
              if(!taken.has(candidate.id)){chosen=candidate;break;}
            }
            if(!chosen)break;
            taken.add(chosen.id);
            picked.push(chosen);
          }
          return picked;
        };
        if(store==="雑貨屋"){
          // 種・苗の確保枠：先に種プールから優先的に選び、
          // 余った枠（種が少ない日）は通常プールへ回す。
          const seedPool=rotating.filter(product=>
            product.id.startsWith("seed:")||product.id.startsWith("fruit-tree-sapling:")
          );
          const seedPicks=pickRotating(
            seedPool,
            Math.min(SHOP_SEED_RESERVE_SLOTS,slotCount),
            "seed"
          );
          lineup.push(...seedPicks);
          lineup.push(...pickRotating(rotating,slotCount-seedPicks.length,"main"));
        }else if(store==="料理屋"){
          // 食材の確保枠＋料理の主軸：食材を確保枠だけ先に取り、
          // 残りは料理プールから埋め、不足分は全体から補う。
          const ingredientPool=rotating.filter(product=>
            product.id.startsWith("ingredient:")
          );
          const dishPool=rotating.filter(product=>
            product.id.startsWith("dish:")
          );
          const ingredientPicks=pickRotating(
            ingredientPool,
            Math.min(SHOP_INGREDIENT_RESERVE_SLOTS,slotCount),
            "ingredient"
          );
          lineup.push(...ingredientPicks);
          lineup.push(...pickRotating(dishPool,slotCount-ingredientPicks.length,"dish"));
          if(lineup.length-fixed.length<slotCount){
            lineup.push(...pickRotating(
              rotating,
              slotCount-(lineup.length-fixed.length),
              "main"
            ));
          }
        }else{
          lineup.push(...pickRotating(rotating,slotCount,"main"));
        }
        for(const product of lineup){
          product.store=store;
          const spec=rotationStockFor(product);
          if(spec===null){
            product.stock=null;
          }else{
            if(!(product.id in state.rotationStock))state.rotationStock[product.id]=spec;
            product.stock=state.rotationStock[product.id];
          }
          products.push(product);
        }
      }
      for(const supply of SHOP_SUPPLIES){
        const item=normalizeStashItem(supply.item);
        if(!item)continue;
        if(!(supply.id in state.rotationStock))state.rotationStock[supply.id]=SHOP_SUPPLY_STOCK;
        products.push({
          id:supply.id,
          name:String(item.name||""),
          category:"回復",
          item,
          price:supply.price,
          store:"雑貨屋",
          stock:state.rotationStock[supply.id]
        });
      }
      // 弾薬は武具屋で常時販売（割高・基準価値×2.0）。在庫は発数単位で
      // rotationStock に持ち、日付が変わると上限まで補充される。
      // 1回の購入は1バッチ（item.amount 発）で、在庫はバッチ分だけ減る。
      // 日替わり枠の同種弾薬（通常レート）は特価として別枠で共存する。
      for(const recipeName of AMMO_ALWAYS_RECIPE_NAMES){
        const source=candidates.find(product=>product.id==="recipe:"+recipeName);
        if(!source)continue;
        const item=normalizeStashItem({...source.item});
        if(!item||item.kind!=="ammo")continue;
        const ammoType=String(item.ammoType||item.name||"");
        const cap=AMMO_ALWAYS_STOCK_CAPS[ammoType];
        if(!cap)continue;
        const id="ammo-always:"+ammoType;
        if(!(id in state.rotationStock))state.rotationStock[id]=cap;
        products.push({
          id,
          name:String(item.name||""),
          category:"弾薬",
          item,
          price:shopAmmoAlwaysPrice(item),
          store:"武具屋",
          stock:state.rotationStock[id],
          stockBatch:Math.max(1,Math.floor(Number(item.amount)||1)),
          always:true
        });
      }
      // 倉庫ケース（装着式スタッシュ）は雑貨屋で常時販売。
      // 在庫は日替わり在庫と同じ枠で管理し、上限1まで補充される。
      // 万能ケースは同レベルの専用ケースより高くする。
      // 購入には所持金のほかに、その日のオファーごとに決まる
      // 同レベル帯素材のランダム要求が付く（日付＋オファーIDで決定的。
      // 同じ日には変わらず、日替わりで組み替わる）。
      for(const caseType of Object.keys(CASE_TYPES)){
        for(let level=1;level<=CASE_LEVELS.length;level++){
          const caseItem=makeCaseItem(caseType,level);
          if(!caseItem)continue;
          const id="case:"+caseType+":"+level;
          if(!(id in state.rotationStock))state.rotationStock[id]=1;
          const spec=CASE_LEVELS[level-1];
          const materialCost=caseOfferMaterialCost(id,level,today);
          products.push({
            id,
            name:caseItem.name,
            category:"倉庫ケース",
            item:caseItem,
            price:caseType==="universal"
              ? Math.floor(spec.price*1.5)
              : spec.price,
            store:"雑貨屋",
            stock:state.rotationStock[id],
            materialCost,
            materialHave:Object.fromEntries(
              Object.keys(materialCost).map(name=>[name,materialCount(name)])
            ),
            materialShortage:Object.entries(materialCost)
              .filter(([name,count])=>materialCount(name)<count)
              .map(([name,count])=>({name,need:count,have:materialCount(name)}))
          });
        }
      }

      const partCatalog=window.EFRMagic?.spellCatalog?.()||[];
      for(const spellId of state.spellOffer.ids){
        const def=partCatalog.find(entry=>entry.id===spellId);
        if(!def)continue;
        products.push({
          id:"spellpart:"+spellId,
          spellPartId:spellId,
          name:"魔法パーツ「"+def.name+"」",
          category:"魔法",
          item:{name:def.name,kind:"spellPart",spellId,slots:1,weight:.1,gridW:1,gridH:1},
          price:spellPrice(def),
          store:"魔法店",
          stock:state.spellOffer.sold.includes(spellId)?0:1
        });
      }
      const behaviorCatalog=window.EFRMagic?.behaviorCatalog?.()||[];
      for(const behaviorId of state.behaviorOffer.ids){
        const def=behaviorCatalog.find(entry=>entry.id===behaviorId);
        if(!def)continue;
        products.push({
          id:"behaviorpart:"+behaviorId,
          behaviorPartId:behaviorId,
          name:"挙動パーツ「"+def.name+"」",
          category:"魔法",
          item:{name:def.name,kind:"behaviorPart",behaviorId,slots:1,weight:.1,gridW:1,gridH:1},
          price:behaviorPrice(def),
          store:"魔法店",
          stock:state.behaviorOffer.sold.includes(behaviorId)?0:1
        });
      }
      for(const slotKey of ["armory","magic","staff"]){
        if(slotKey==="staff"&&typeof window.EFRMagic?.makeStaff!=="function")continue;
        const pool=slotKey==="staff"?[]:slotPool(slotKey);
        const lineup=pool.length?dailySlotLineup(slotKey,today,pool,true):[];
        for(let i=0;i<SHOP_SLOT_COUNTS[slotKey];i++){
          products.push(slotProduct(state,slotKey,i,today,lineup));
        }
      }
      products.push(...coreShopProducts(state,today));
    }

    return products;
  }

  function purchaseShopProduct(productId){
    const a=G();
    const save=a?.save;
    if(!a||!save)return {success:false,reason:"save"};

    if(facilityLevel("shop")<1){
      log("ショップ施設を利用できません");
      return {success:false,reason:"facility"};
    }

    const product=shopProducts().find(entry=>entry.id===String(productId||""));
    if(!product||product.price<=0){
      log("購入商品が見つかりません");
      return {success:false,reason:"product"};
    }

    if(product.placeholder){
      log("入荷待ちです");
      return {success:false,reason:"stock"};
    }
    if(product.stock!==null&&product.stock!==undefined&&product.stock<=0){
      log("在庫切れです");
      return {success:false,reason:"stock"};
    }
    // 発数単位で在庫を持つ常時販売（弾薬）は、1バッチ分に満たなければ買えない。
    if(
      product.stockBatch&&
      product.stock!==null&&product.stock!==undefined&&
      product.stock<product.stockBatch
    ){
      log("在庫切れです");
      return {success:false,reason:"stock"};
    }

    const balance=currency();
    const isCoreProduct=Number(product.corePrice)>0;
    if(!isCoreProduct&&balance<product.price){
      log("所持金が不足しています");
      return {success:false,reason:"currency"};
    }
    if(isCoreProduct&&coreCount()<product.corePrice){
      log("核が不足しています");
      return {success:false,reason:"cores"};
    }

    if(!Array.isArray(save.stash))save.stash=[];
    // ケース購入には素材要求も伴う。素材の消費と商品の格納は
    // 同じ候補リスト上で行い、どちらか欠ければ何も消費しない。
    const materialCost=isCoreProduct
      ? corePaymentCost(product.corePrice)
      : product.materialCost&&typeof product.materialCost==="object"&&
        !Array.isArray(product.materialCost)
        ? product.materialCost
        : null;
    if(isCoreProduct&&!materialCost){
      log("核が不足しています");
      return {success:false,reason:"cores"};
    }
    let planBase=save.stash;
    let paymentPlan=null;
    if(materialCost&&Object.keys(materialCost).length){
      paymentPlan=planMaterialPayment(materialCost);
      if(!paymentPlan){
        const missing=Object.entries(materialCost)
          .filter(([name,count])=>materialCount(name)<Number(count||0))
          .map(([name,count])=>
            name+"×"+count+"（所持"+materialCount(name)+"）"
          );
        log("素材が不足しているため購入できません："+missing.join("、"));
        return {success:false,reason:"materials",missing};
      }
      planBase=paymentPlan.stash;
    }
    const plan=planStashAdditions(
      planBase,
      [product.item],
      storageCapacity()
    );
    if(!plan.acceptedIndices.includes(0)){
      window.EFRGrid?.flash?.();
      log(isCoreProduct
        ? "倉庫に空きがないため購入できません。核は消費していません"
        : materialCost
        ? "倉庫に空きがないため購入できません。所持金・素材は消費していません"
        : "倉庫に空きがないため購入できません。所持金は消費していません");
      return {success:false,reason:"stash"};
    }

    // Commit the accepted stash plan and currency change together.
    // 素材をインベントリから引いた分もここで初めて確定する。
    save.stash.splice(0,save.stash.length,...plan.items);
    if(paymentPlan&&Array.isArray(a.player?.loot)){
      a.player.loot.splice(0,a.player.loot.length,...paymentPlan.loot);
    }
    if(!isCoreProduct)save.currency=balance-product.price;

    // Consume shop stock: slot goods restock after SHOP_RESTOCK_DAYS,
    // rotating goods draw down today's lineup stock.
    const state=shopState();
    if(state){
      if(product.slot){
        const slot=state.slots[product.slot.key]?.[product.slot.index];
        if(slot){
          slot.name=null;
          slot.item=null;
          slot.restockDay=shopToday()+SHOP_RESTOCK_DAYS;
        }
      }else if(product.spellPartId){
        if(!state.spellOffer.sold.includes(product.spellPartId)){
          state.spellOffer.sold.push(product.spellPartId);
        }
      }else if(product.behaviorPartId){
        if(!state.behaviorOffer.sold.includes(product.behaviorPartId)){
          state.behaviorOffer.sold.push(product.behaviorPartId);
        }
      }else if(product.stock!==null&&product.stock!==undefined){
        const current=state.rotationStock[product.id];
        const units=product.stockBatch
          ? Math.max(1,Math.floor(Number(product.stockBatch)||1))
          : 1;
        state.rotationStock[product.id]=Math.max(
          0,
          (typeof current==="number"?current:rotationStockFor(product)||0)-units
        );
      }
    }
    a.persist?.();
    a.renderBase?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    window.EFRLoadout?.render?.();
    log(isCoreProduct
      ? product.name+"を購入しました（核×"+product.corePrice+"）"
      : product.name+"を購入しました（"+product.price+"）");
    return {
      success:true,
      id:product.id,
      price:product.price,
      corePrice:isCoreProduct?product.corePrice:0,
      currency:save.currency
    };
  }

  function currency(){
    const a=G();

    if(!a?.save){
      return 0;
    }

    a.save.currency=Math.max(
      0,
      Math.floor(
        Number(a.save.currency)||0
      )
    );

    return a.save.currency;
  }

  function addCurrency(amount){
    const a=G();

    if(!a?.save){
      return false;
    }

    const delta=Math.max(
      0,
      Math.floor(Number(amount)||0)
    );

    a.save.currency=
      Math.max(
        0,
        Math.floor(
          Number(a.save.currency)||0
        )+delta
      );

    a.persist?.();
    return true;
  }

  function spendCurrency(amount){
    const a=G();

    if(!a?.save){
      return false;
    }

    const cost=Math.max(
      0,
      Math.floor(Number(amount)||0)
    );

    const current=currency();

    if(current<cost){
      return false;
    }

    a.save.currency=current-cost;
    a.persist?.();
    return true;
  }

  function petSaleBlocked(a,petId){
    const id=String(petId||"");
    if(!id)return true;

    const equipped=Object.values(
      a?.save?.equipment||{}
    ).some(item=>
      item?.kind==="pet" &&
      String(item.petId||"")===id
    );

    const carried=(Array.isArray(a?.player?.loot)?a.player.loot:[])
      .some(item=>
        item?.kind==="pet" &&
        String(item.petId||"")===id
      );

    return equipped||carried;
  }

  function sellSelectedStorageItems(selection){
    const a=G();
    const save=a?.save;

    if(
      !save ||
      !Array.isArray(save.stash) ||
      !Array.isArray(selection) ||
      !selection.length
    ){
      return {success:false,count:0,total:0};
    }

    const stash=save.stash;
    const animals=Array.isArray(save.animals)?save.animals:[];
    const keys=Array.isArray(save.keys)?save.keys:[];
    const findAnimal=id=>animals.find(animal=>
      String(animal?.id||"")===String(id||"")
    )||null;
    const stashReferencesPet=id=>stash.some(item=>
      item?.kind==="pet" &&
      String(item.petId||"")===String(id||"")
    );
    const seenTargets=new Set();
    const seenPets=new Set();
    const plans=[];

    // Validate every entry before mutating any inventory or currency.
    for(const entry of selection){
      const source=String(entry?.source||"");
      let index=-1;
      let petId="";
      let item=null;
      let identity="";
      let caseSlot=-1;

      if(source==="stash"){
        index=Math.floor(Number(entry?.index));
        if(
          !Number.isInteger(index) ||
          index<0 ||
          index>=stash.length
        ){
          return {success:false,count:0,total:0};
        }

        item=stash[index];
        if(
          !item ||
          typeof item==="string" ||
          (entry?.item && item!==entry.item)
        ){
          return {success:false,count:0,total:0};
        }

        identity="stash:"+index;
        if(item.kind==="pet"){
          petId=String(item.petId||"");
          if(
            !petId ||
            !findAnimal(petId) ||
            petSaleBlocked(a,petId)
          ){
            return {success:false,count:0,total:0};
          }
        }
      }else if(source==="pet"){
        petId=String(entry?.petId||"");
        const animal=findAnimal(petId);
        if(
          !animal ||
          petSaleBlocked(a,petId) ||
          stashReferencesPet(petId)
        ){
          return {success:false,count:0,total:0};
        }

        item={
          kind:"pet",
          petId,
          name:String(animal.name||animal.type||"ペット")
        };
        identity="pet:"+petId;
      }else if(source==="key"){
        index=Math.floor(Number(entry?.index));
        if(
          !Array.isArray(save.keys) ||
          !Number.isInteger(index) ||
          index<0 ||
          index>=keys.length
        ){
          return {success:false,count:0,total:0};
        }

        const storedEntry=keys[index];
        const keyType=typeof storedEntry==="string"
          ? storedEntry
          : String(storedEntry?.keyType||"");
        if(
          (entry?.keyType && String(entry.keyType)!==keyType) ||
          !Number(KEY_BASE_VALUES[keyType]||0)
        ){
          return {success:false,count:0,total:0};
        }

        item={
          kind:"key",
          keyType,
          name:keyType,
          usesLeft:typeof storedEntry==="object" && storedEntry
            ? Math.max(1,Math.min(3,Math.floor(Number(storedEntry.usesLeft))||3))
            : 3
        };
        identity="key:"+index;
      }else if(/^case\d+$/.test(source)){
        caseSlot=Number(source.slice(4));
        const w=warehouseState();
        const caseItem=w&&Array.isArray(w.cases)?w.cases[caseSlot]:null;
        if(!isCaseItem(caseItem)||!Array.isArray(caseItem.items)){
          return {success:false,count:0,total:0};
        }

        index=Math.floor(Number(entry?.index));
        if(
          !Number.isInteger(index) ||
          index<0 ||
          index>=caseItem.items.length
        ){
          return {success:false,count:0,total:0};
        }

        item=caseItem.items[index];
        if(
          !item ||
          typeof item==="string" ||
          (entry?.item && item!==entry.item)
        ){
          return {success:false,count:0,total:0};
        }

        identity=source+":"+index;
      }else{
        return {success:false,count:0,total:0};
      }

      if(seenTargets.has(identity)){
        return {success:false,count:0,total:0};
      }
      seenTargets.add(identity);

      if(petId){
        if(seenPets.has(petId)){
          return {success:false,count:0,total:0};
        }
        seenPets.add(petId);
      }

      if(
        (
          (source==="stash"||caseSlot>=0) &&
          item.kind!=="pet" &&
          item.sellProtected===true
        ) ||
        (petId && findAnimal(petId)?.sellProtected===true) ||
        (
          source==="key" &&
          Array.isArray(save.protectedKeyTypes) &&
          save.protectedKeyTypes.includes(item.keyType)
        )
      ){
        return {success:false,count:0,total:0};
      }

      const price=itemSellPrice(item);
      if(price<=0){
        return {success:false,count:0,total:0};
      }

      plans.push({source,index,petId,item,price,caseSlot});
    }

    const soldMaterialTotals=Object.create(null);
    for(const plan of plans){
      if(plan.source!=="stash"||plan.item?.kind!=="material")continue;
      const name=String(plan.item.name||"");
      soldMaterialTotals[name]=(Number(soldMaterialTotals[name])||0)+Math.max(1,Number(plan.item.amount||1));
    }
    for(const [name,amount] of Object.entries(soldMaterialTotals)){
      if(materialCountIn(stash,name)+materialCountIn(inventoryItems(),name)-amount<reservedCraftMaterialCount(name)){
        log("製作キューに確保された素材は売却できません: "+name);
        return {success:false,count:0,total:0};
      }
    }

    const total=plans.reduce((sum,plan)=>sum+plan.price,0);
    if(total<=0)return {success:false,count:0,total:0};

    const stashIndices=new Set(
      plans.filter(plan=>plan.source==="stash")
        .map(plan=>plan.index)
    );
    const keyIndices=plans
      .filter(plan=>plan.source==="key")
      .map(plan=>plan.index)
      .sort((a,b)=>b-a);
    const soldPetIds=new Set(
      plans.filter(plan=>plan.petId).map(plan=>plan.petId)
    );

    // Remove selected case entries (per case, descending indices).
    const caseRemovals=new Map();
    for(const plan of plans){
      if(plan.caseSlot===undefined||plan.caseSlot<0)continue;
      if(!caseRemovals.has(plan.caseSlot))caseRemovals.set(plan.caseSlot,[]);
      caseRemovals.get(plan.caseSlot).push(plan.index);
    }
    if(caseRemovals.size){
      const w=warehouseState();
      for(const [slot,indices] of caseRemovals){
        const caseItem=w&&Array.isArray(w.cases)?w.cases[slot]:null;
        if(!isCaseItem(caseItem)||!Array.isArray(caseItem.items))continue;
        indices.sort((a,b)=>b-a);
        for(const index of indices){
          caseItem.items.splice(index,1);
        }
      }
    }

    // Remove selected stash entries and all references to a sold pet.
    for(let i=stash.length-1;i>=0;i--){
      const item=stash[i];
      const soldReference=
        item?.kind==="pet" &&
        soldPetIds.has(String(item.petId||""));
      if(stashIndices.has(i)||soldReference){
        stash.splice(i,1);
      }
    }

    if(Array.isArray(save.keys)){
      for(const index of keyIndices){
        save.keys.splice(index,1);
      }
    }

    if(Array.isArray(save.animals)){
      save.animals=save.animals.filter(animal=>
        !soldPetIds.has(String(animal?.id||""))
      );
    }

    // addCurrency persists the post-sale inventory, keys, pets and balance together.
    if(!addCurrency(total)){
      return {success:false,count:0,total:0};
    }

    a.renderBase?.();
    window.EFRHub?.render?.();
    window.EFRLoadout?.render?.();
    log(plans.length+"件を売却して"+total+"を獲得しました");

    return {
      success:true,
      count:plans.length,
      total
    };
  }

  function sellStashItem(index){
    const result=sellSelectedStorageItems([
      {source:"stash",index}
    ]);
    return Boolean(result?.success);
  }


  function base(){
    const a=G(); if(!a)return null;
    a.save.base=a.save.base||{level:1,xp:0,facilities:{}};
    a.save.base.level=Math.max(1,Math.min(5,Number(a.save.base.level||1)));
    a.save.base.xp=Math.max(0,Number(a.save.base.xp||0));
    a.save.base.facilities=Object.assign({
      storage:1,
      shop:1,
      market:1,
      workbench:1,
      workshop:1,
      maintenance:1,
      medical:1,
      research:1
    },a.save.base.facilities||{});
    delete a.save.base.facilities.shooting;
    return a.save.base;
  }
  function isFacilityBuilt(k){
    if(k==="hand")return true;
    if(FACILITIES[k]?.always)return true;
    const garden=window.EFRGarden?.ensureBase?.();
    return Boolean(garden?.objects?.some(object=>
      object?.type==="facility"&&String(object.facilityKey||"")===String(k||"")
    ));
  }

  function facilityLevel(k){
    if(k==="hand")return 1;
    const b=base();
    if(!b)return 0;
    if(FACILITIES[k]?.always){
      return Math.max(1,Math.min(
        Number(FACILITIES[k].max||1),
        Math.floor(Number(b.facilities?.[k]??1))||1
      ));
    }
    if(!isFacilityBuilt(k))return 0;
    if(k==="training")return 1;
    return Math.max(0,Number(b.facilities?.[k] ?? 1));
  }

  function facilityBuildCost(k){
    return clone(FACILITY_BUILD_COSTS[k]||{});
  }

  function hasFacility(k,l){
    const name=FACILITIES[k]?.name||k;
    if(!isFacilityBuilt(k)){
      log(name+"が未建設です。拠点の敷地に配置してください");
      return false;
    }
    if(facilityLevel(k)>=l)return true;
    log("必要設備: "+name+" Lv."+l);
    return false;
  }

  function maintenanceLimits(){
    const level=facilityLevel("maintenance");
    return {
      level,
      maxLevel:level>=5?10:level>=4?7:level>=3?5:0,
      maxRarity:level>=5?5:level>=4?3:level>=3?2:0
    };
  }

  function requireMaintenanceUpgrade(type,target){
    if(!hasFacility("maintenance",3))return false;
    const limits=maintenanceLimits();
    const cap=type==="level"?limits.maxLevel:limits.maxRarity;
    if(Number(target)<=cap)return true;
    const required=type==="level"
      ? (Number(target)<=7?4:5)
      : (Number(target)<=3?4:5);
    const currentCap=type==="level"?"Lv."+limits.maxLevel:String(limits.maxRarity);
    log("整備台Lv."+required+"で解放されます（現在の上限: "+currentCap+"）");
    return false;
  }

  function buildFacility(key,x,y){
    const a=G();
    const b=base();
    const facility=FACILITIES[key];
    const garden=window.EFRGarden?.ensureBase?.();
    x=Number(x); y=Number(y);
    if(!a||!b||!facility||!garden)return false;
    if(isFacilityBuilt(key)){
      log(facility.name+"は既に設置されています");
      return false;
    }
    if(b.level<Number(facility.unlock||1)){
      log("拠点Lv."+facility.unlock+"で"+facility.name+"を建設できます");
      return false;
    }
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=garden.width||y>=garden.height){
      log("建設位置が拠点区画の範囲外です");
      return false;
    }
    if(garden.objects.some(object=>Number(object?.x)===x&&Number(object?.y)===y)){
      log("建設先には既に設備があります");
      return false;
    }

    const cost=facilityBuildCost(key);
    const paymentPlan=planMaterialPayment(cost);
    if(!paymentPlan){
      log(facility.name+"の建設素材が不足しています");
      return false;
    }
    commitMaterialPayment(paymentPlan);
    if(key!=="training"){
      b.facilities[key]=key==="storage"?Math.max(0,Number(b.facilities[key]||0)):Math.max(1,Number(b.facilities[key]||1));
    }
    garden.objects.push({
      id:"facility-"+key,
      type:"facility",
      facilityKey:key,
      x,y
    });
    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    log(facility.name+"を建設しました");
    return true;
  }

  function demolishFacility(key){
    const a=G();
    const b=base();
    const garden=window.EFRGarden?.ensureBase?.();
    const facility=FACILITIES[key];
    if(!a||!b||!garden||!facility)return false;
    const index=garden.objects.findIndex(object=>
      object?.type==="facility"&&String(object.facilityKey||"")===String(key)
    );
    if(index<0){
      log(facility.name+"は設置されていません");
      return false;
    }
    garden.objects.splice(index,1);
    a.persist?.();
    window.EFRHub?.render?.();
    log(facility.name+"を撤去しました。施設レベルは保持され、再設置時に引き継がれます");
    return true;
  }
  function knownMaterialNames(){
    return new Set([
      ...(window.EFRCombat?.materials||[]),
      ...(window.EFRCombat?.materialLootPool?.()||[]),
      ...(window.EFRCombat?.intermediateMaterials||[])
    ]);
  }

  function normalizeStashItem(raw){
    let item;
    if(typeof raw==="string"){
      item={name:raw,kind:"material",amount:1,slots:1,weight:1};
    }else if(raw&&typeof raw==="object"){
      item=clone(raw);
    }else{
      return null;
    }

    if(!item.name&&item.type)item.name=String(item.type);
    const name=String(item.name||item.type||"");
    if(item.kind==="loot"&&knownMaterialNames().has(name)){
      item.name=name;
      item.kind="material";
      item.amount=Math.max(1,Math.floor(Number(item.amount)||1));
      item.rarity=Math.max(1,Math.min(5,Number(item.rarity||window.EFRCombat?.materialRarity?.(name)||1)));
      delete item.type;
    }
    if(item.kind==="material"){
      item.amount=Math.max(1,Math.floor(Number(item.amount)||1));
      item.rarity=Math.max(1,Math.min(5,Number(item.rarity||window.EFRCombat?.materialRarity?.(name)||1)));
    }
    const cropProduce=item.kind==="heal"&&
      Object.values(window.EFRGarden?.cropCatalog||{})
        .some(crop=>crop.harvestName===name);
    if(item.produceQuality||cropProduce){
      item.produceQuality=
        window.EFRSpecTables.PRODUCE_QUALITIES.includes(item.produceQuality)
          ? item.produceQuality
          : "normal";
      item.amount=Math.max(1,Math.floor(Number(item.amount)||1));
    }

    if(item.kind==="ammo"){
      item.amount=Math.max(0,Math.floor(Number(item.amount)||0));
    }
    window.EFRGrid?.size?.(item);
    G()?.ensureItemWeight?.(item);
    return item;
  }

  function appendStashItemToList(items,raw){
    const item=normalizeStashItem(raw);
    if(!item)return false;

    if(item.kind==="material"){
      const amount=Math.max(1,Math.floor(Number(item.amount)||1));
      const same=item.sellProtected===true
        ? null
        : items.find(existing=>
            existing?.kind==="material"&&
            existing.name===item.name&&
            existing.sellProtected!==true&&
            // 品質付き素材（金策作物の収穫物）は品質ごとに分けて積む。
            (existing.produceQuality||null)===(item.produceQuality||null)
          );
      if(same){
        same.amount=Math.max(1,Math.floor(Number(same.amount)||1))+amount;
        return true;
      }
      item.amount=amount;
      items.push(item);
      return true;
    }

    if(item.kind==="heal"&&item.produceQuality){
      let remaining=Math.max(1,Math.floor(Number(item.amount)||1));
      const limit=99;

      for(const existing of items){
        if(
          existing?.kind!=="heal"||
          existing.name!==item.name||
          existing.produceQuality!==item.produceQuality||
          // 品種・原種フラグが違う収穫物は混ぜない（種製造機・交配で意味が変わる）。
          (existing.varietyId||null)!==(item.varietyId||null)||
          (existing.wildOrigin===true)!==(item.wildOrigin===true)||
          existing.sellProtected!==item.sellProtected
        )continue;

        const current=Math.max(1,Math.floor(Number(existing.amount)||1));
        const free=Math.max(0,limit-current);
        if(free<=0)continue;

        const take=Math.min(free,remaining);
        existing.amount=current+take;
        G()?.ensureItemWeight?.(existing);
        remaining-=take;
        if(remaining<=0)return true;
      }

      while(remaining>0){
        const stack=clone(item);
        stack.amount=Math.min(limit,remaining);
        delete stack.gridX;
        delete stack.gridY;
        G()?.ensureItemWeight?.(stack);
        items.push(stack);
        remaining-=stack.amount;
      }
      return true;
    }

    if(item.kind==="ammo"){
      let remaining=Math.max(0,Math.floor(Number(item.amount)||0));
      if(remaining<=0)return false;
      const limit=Number(G()?.ammoStackLimit?.(item)||0);
      if(limit>0){
        for(const existing of items){
          if(
            existing?.kind!=="ammo"||
            existing.name!==item.name||
            existing.sellProtected===true||
            item.sellProtected===true
          )continue;
          const current=Math.max(0,Math.floor(Number(existing.amount)||0));
          const free=Math.max(0,limit-current);
          if(free<=0)continue;
          const take=Math.min(free,remaining);
          existing.amount=current+take;
          G()?.ensureItemWeight?.(existing);
          remaining-=take;
          if(remaining<=0)return true;
        }
        while(remaining>0){
          const stack=clone(item);
          stack.amount=Math.min(limit,remaining);
          delete stack.gridX;
          delete stack.gridY;
          G()?.ensureItemWeight?.(stack);
          items.push(stack);
          remaining-=stack.amount;
        }
        return true;
      }
      item.amount=remaining;
      items.push(item);
      return true;
    }

    items.push(item);
    return true;
  }

  function normalizeStashItems(items){
    const normalized=[];
    for(const item of Array.isArray(items)?items:[]){
      appendStashItemToList(normalized,item);
    }
    return normalized;
  }

  function planStashAdditions(baseItems,incomingItems,capacity){
    let candidate=normalizeStashItems(baseItems);
    const acceptedIndices=[];
    const rejectedIndices=[];
    const incoming=Array.isArray(incomingItems)?incomingItems:[];

    for(let index=0;index<incoming.length;index++){
      const trial=candidate.map(item=>clone(item));
      if(!appendStashItemToList(trial,incoming[index])){
        rejectedIndices.push(index);
        continue;
      }
      if(window.EFRGrid){
        try{
          if(!window.EFRGrid.canFit(trial,capacity)){
            rejectedIndices.push(index);
            continue;
          }
          window.EFRGrid.layout(trial,capacity);
        }catch(error){
          rejectedIndices.push(index);
          continue;
        }
      }
      candidate=trial;
      acceptedIndices.push(index);
    }

    return {items:candidate,acceptedIndices,rejectedIndices};
  }

  function migrateLegacyStashMaterials(){
    const a=G();
    if(!a||!Array.isArray(a.save?.stash))return false;
    const before=JSON.stringify(a.save.stash);
    let candidate=normalizeStashItems(a.save.stash);
    try{
      if(window.EFRGrid)window.EFRGrid.layout(candidate,storageCapacity());
    }catch(error){
      const known=knownMaterialNames();
      candidate=a.save.stash.map(raw=>{
        if(typeof raw==="string"){
          return {name:raw,kind:"material",amount:1,slots:1,weight:1};
        }
        if(!raw||typeof raw!=="object")return raw;
        const item=raw;
        const name=String(item.name||item.type||"");
        if(!item.name&&item.type)item.name=name;
        if(item.kind==="loot"&&known.has(name)){
          item.name=name;
          item.kind="material";
          item.amount=Math.max(1,Math.floor(Number(item.amount)||1));
          delete item.type;
        }
        return item;
      });
    }
    if(JSON.stringify(candidate)!==before){
      a.save.stash.splice(0,a.save.stash.length,...candidate);
      a.persist?.();
      return true;
    }
    return false;
  }

  function materialCountIn(items,name){
    let total=0;
    for(const item of Array.isArray(items)?items:[]){
      if(typeof item==="string"){
        if(item===name)total++;
      }else if(item?.name===name){
        total+=Math.max(1,Number(item.amount||1));
      }
    }
    return total;
  }

  const CRAFT_QUEUE_MAX_ENTRIES=20;
  const CRAFT_QUEUE_MAX_UNITS=99;

  function craftingQueueState(){
    const b=base();
    if(!b)return [];
    if(!Array.isArray(b.craftingQueue))b.craftingQueue=[];
    return b.craftingQueue;
  }

  // 表示専用名：手元レシピの内部名はレシピIDの元になるため変更できない。
  // プレイヤーに見せる文（ログ等）では「（手元）」を落とす。
  function recipeDisplayName(recipeOrName){
    const name=typeof recipeOrName==="string"
      ? recipeOrName
      : String(recipeOrName?.name||"");
    const suffix="（手元）";
    return name.endsWith(suffix)?name.slice(0,-suffix.length):name;
  }

  function findCraftRecipe(requested){
    const key=String(requested||"");
    const found=EXTRA_RECIPES.find(entry=>entry?.id===key||entry?.name===key);
    if(found)return found;
    // 旧名「（上位量産）」のセーブ（製作キュー等）互換。
    let legacyName=key;
    if(key.startsWith("recipe.")){
      try{legacyName=decodeURIComponent(key.slice("recipe.".length));}catch(error){}
    }
    if(legacyName.includes("（上位量産）")){
      const renamed=legacyName.replace("（上位量産）","（量産）");
      return EXTRA_RECIPES.find(entry=>entry?.name===renamed)||null;
    }
    return null;
  }

  function recipeOutputKind(recipe){
    try{return recipe?.make?.()?.kind||"";}catch{return "";}
  }

  /* スキルホイールの経済キー: クラフトコスト倍率（弾薬は専用倍率も重ねる）。
     1未満のときは素材ごとに max(1, round(個数×倍率)) で可視化する。 */
  function applyWheelCraftCost(recipe,cost){
    const fx=G()?.jobWheelEffects?.();
    if(!fx||!cost||typeof cost!=="object")return cost;
    let mult=Number(fx.craftCostMultiplier)||1;
    if(recipeOutputKind(recipe)==="ammo")mult*=Number(fx.ammoCraftCostMultiplier)||1;
    // 料理人：調理台のレシピは素材コスト −10%（ホイール倍率と重ねる）。
    if(recipe?.facility==="kitchen"&&G()?.save?.player?.classId==="cook")mult*=0.9;
    if(mult===1)return cost;
    const out={};
    for(const [name,count] of Object.entries(cost)){
      const c=Number(count)||0;
      out[name]=c>0?Math.max(1,Math.round(c*mult)):c;
    }
    return out;
  }

  function craftRecipeCost(recipe){
    if(Array.isArray(recipe))return recipe[1]||{};
    const alternatives=Array.isArray(recipe?.costAlternatives)
      ?recipe.costAlternatives.filter(cost=>cost&&typeof cost==="object")
      :[];
    if(!alternatives.length)return applyWheelCraftCost(recipe,recipe?.cost||{});
    return applyWheelCraftCost(recipe,clone(
      alternatives.find(cost=>canPay(cost))||
      alternatives[0]||
      recipe?.cost||
      {}
    ));
  }

  function craftDurationHours(cost){
    const total=Object.values(cost||{}).reduce(
      (sum,count)=>sum+Math.max(0,Number(count)||0),0
    );
    return Math.min(8,Math.max(0.5,0.5+total*0.25));
  }

  // 製作時間の内部単位はゲーム時間だが、表示は実際に待つ実時間にする。
  // 統一時計は実1秒=ゲーム48秒なので、ゲーム1時間=実75秒。
  function formatCraftHours(hours){
    const rate=Number(window.EFRGarden?.gameSecondsPerRealSecond)||48;
    const seconds=Math.ceil(
      Math.max(0,Number(hours)||0)*3600/(rate>0?rate:48)
    );
    if(seconds<60)return seconds+"秒";
    if(seconds<3600){
      const minutes=Math.floor(seconds/60);
      const rest=seconds%60;
      return minutes+"分"+(rest?rest+"秒":"");
    }
    const totalMinutes=Math.ceil(seconds/60);
    const wholeHours=Math.floor(totalMinutes/60);
    const restMinutes=totalMinutes%60;
    return wholeHours+"時間"+(restMinutes?restMinutes+"分":"");
  }

  // 旧セーブの予約（時間フィールド無し）へ所要時間を補う。
  function normalizeCraftJob(job){
    if(!job||typeof job!=="object")return job;
    if(!job.id){
      job.id="craftq-legacy-"+Math.random().toString(36).slice(2,8);
    }
    const recipe=findCraftRecipe(job.recipeId||job.name);
    const cost=job.cost&&typeof job.cost==="object"&&Object.keys(job.cost).length
      ?job.cost
      :craftRecipeCost(recipe);
    if(!Number.isFinite(Number(job.unitHours))||Number(job.unitHours)<=0){
      job.unitHours=craftDurationHours(cost);
    }
    if(!Number.isFinite(Number(job.remainingHours))||Number(job.remainingHours)<0){
      job.remainingHours=job.unitHours;
    }
    return job;
  }

  function craftJobTotalRemainingHours(job){
    normalizeCraftJob(job);
    const quantity=Math.max(
      1,Math.min(CRAFT_QUEUE_MAX_UNITS,Math.floor(Number(job?.quantity)||1))
    );
    return Math.max(0,Number(job.remainingHours)||0)+
      job.unitHours*(quantity-1);
  }

  function queuedCraftUnits(queue=craftingQueueState()){
    return (Array.isArray(queue)?queue:[]).reduce((sum,job)=>
      sum+Math.max(1,Math.min(CRAFT_QUEUE_MAX_UNITS,Math.floor(Number(job?.quantity)||1))),0
    );
  }

  function queuedCraftReservations(queue=craftingQueueState()){
    const totals=Object.create(null);
    for(const job of Array.isArray(queue)?queue:[]){
      const quantity=Math.max(1,Math.min(CRAFT_QUEUE_MAX_UNITS,Math.floor(Number(job?.quantity)||1)));
      const recipe=findCraftRecipe(job?.recipeId||job?.name);
      const savedCost=job?.cost&&typeof job.cost==="object"&&Object.keys(job.cost).length
        ?job.cost
        :craftRecipeCost(recipe);
      for(const [name,rawCount] of Object.entries(savedCost||{})){
        const count=Math.max(0,Number(rawCount)||0);
        totals[name]=(Number(totals[name])||0)+count*quantity;
      }
    }
    return totals;
  }

  function reservedCraftMaterialCount(name){
    return Math.max(0,Number(queuedCraftReservations()[String(name||"")])||0);
  }

  function consumeMaterialFromList(items,name,count){
    let left=Math.max(0,Number(count||0));
    if(left===0)return true;
    for(let i=(items||[]).length-1;i>=0&&left>0;i--){
      const item=items[i];
      if(!((typeof item==="string"&&item===name)||(item&&item.name===name)))continue;
      const amount=typeof item==="string"?1:Math.max(1,Number(item.amount||1));
      if(amount<=left){
        items.splice(i,1);
        left-=amount;
      }else{
        item.amount=amount-left;
        left=0;
      }
    }
    return left===0;
  }

  // 拠点での素材支払いは倉庫（stash）とインベントリ（player.loot）の
  // 合算で判定・消費する（2026-12-16 きりあ：インベントリの
  // アイテムも使って欲しい）。消費は倉庫を先に使い、足りない分を
  // インベントリから引く。製作キューの確保分は合算から差し引く。
  function inventoryItems(){
    const loot=G()?.player?.loot;
    return Array.isArray(loot)?loot:[];
  }

  function materialCount(n){
    return Math.max(
      0,
      materialCountIn(G()?.save?.stash||[],n)+
      materialCountIn(inventoryItems(),n)-
      reservedCraftMaterialCount(n)
    );
  }

  // 支払い計画を候補リスト上で作る。不足・配置不能なら null で、
  // 何も消費しない。確定は commitMaterialPayment で一括反映する。
  function planMaterialPayment(cost){
    const a=G();
    if(!a||!cost||typeof cost!=="object")return null;
    if(!Array.isArray(a.save.stash))a.save.stash=[];
    const stashCandidate=normalizeStashItems(a.save.stash);
    const lootCandidate=clone(inventoryItems());
    const reserved=queuedCraftReservations();
    for(const [name,rawCount] of Object.entries(cost)){
      const count=Math.max(0,Number(rawCount)||0);
      const available=
        materialCountIn(stashCandidate,name)+
        materialCountIn(lootCandidate,name)-
        (Number(reserved[name])||0);
      if(available<count)return null;
      const fromStash=Math.min(
        count,
        Math.max(0,materialCountIn(stashCandidate,name)-
          Math.max(0,(Number(reserved[name])||0)-
            materialCountIn(lootCandidate,name)))
      );
      if(fromStash>0&&
        !consumeMaterialFromList(stashCandidate,name,fromStash)){
        return null;
      }
      const rest=count-fromStash;
      if(rest>0&&!consumeMaterialFromList(lootCandidate,name,rest)){
        return null;
      }
    }
    try{
      window.EFRGrid?.layout?.(stashCandidate,storageCapacity());
    }catch(error){
      return null;
    }
    return {stash:stashCandidate,loot:lootCandidate};
  }

  function commitMaterialPayment(plan){
    const a=G();
    if(!a||!plan)return false;
    if(!Array.isArray(a.save.stash))a.save.stash=[];
    a.save.stash.splice(0,a.save.stash.length,...plan.stash);
    if(Array.isArray(a.player?.loot)){
      a.player.loot.splice(0,a.player.loot.length,...plan.loot);
    }
    return true;
  }

  function consumeMaterial(n,c){
    return consumeMaterials({[n]:c});
  }

  function consumeMaterials(cost){
    const plan=planMaterialPayment(cost);
    if(!plan)return false;
    return commitMaterialPayment(plan);
  }

  function canPay(cost){
    return Object.entries(cost||{}).every(([name,count])=>materialCount(name)>=count);
  }

  function upgradeFacility(key){
    const a=G();
    const b=base();
    const f=FACILITIES[key];
    if(!a||!b||!f)return false;
    if(key==="training"||f.always){
      log(f.name+"は強化対象外です");
      return false;
    }
    if(!isFacilityBuilt(key)){
      log(f.name+"を先に拠点の敷地へ配置してください");
      return false;
    }

    const lv=facilityLevel(key);
    if(lv>=f.max){
      log(f.name+"は最大レベルです");
      return false;
    }
    if(b.level<f.unlock){
      log("拠点Lv."+f.unlock+"で解放されます");
      return false;
    }

    const cost=facilityCost(key);
    const paymentPlan=planMaterialPayment(cost);
    if(!paymentPlan){
      log("施設強化に必要な素材が不足しています");
      return false;
    }
    commitMaterialPayment(paymentPlan);
    b.facilities[key]=lv+1;
    a.persist?.();
    log(f.name+"をLv."+(lv+1)+"へアップグレードしました");
    return true;
  }

  function facilityCost(key){
    const f=FACILITIES[key];
    if(!f||f.always||!isFacilityBuilt(key))return {};
    const lv=facilityLevel(key);
    if(lv>=Number(f.max||0))return {};
    return clone(f.cost?.[lv-1]||{});
  }

  // ---- 倉庫レベルと装着式スタッシュ（ケース） ----
  // 基本倉庫の容量は倉庫レベルで決まる（Lv.1=200マス、Lvごとに+40、
  // 最大Lv.10=560マス。2026-12-17きりあ「倉庫初期200マスくらい
  // ないとキツくない？」で40+10/Lvから引き上げ。既存セーブは
  // レベル据え置きで容量だけ増えるためアイテム喪失なし）。旧来の「倉庫施設レベル×6＋拠点Lv×4」式は
  // 廃止し、容量の正本はここに一本化する。倉庫施設そのものは設置・
  // 強化の対象として残るが、容量には関与しない。
  const WAREHOUSE_MAX_LEVEL=10;

  // 倉庫Lvの強化コスト（目標レベル→素材＋所持金）。素材は入手経路の
  // 異なるものを広く散らし、高Lvほど重くする（2026-12-09方針）。
  const WAREHOUSE_LEVEL_COSTS=Object.freeze({
    2:{materials:Object.freeze({"木材":4,"鉄くず":3,"布":2}),currency:20000},
    3:{materials:Object.freeze({"木材":5,"金属板":2,"麻縄":2,"釘":2}),currency:3500},
    4:{materials:Object.freeze({"金属板":3,"金属部品":2,"革":2,"松材":2}),currency:5500},
    5:{materials:Object.freeze({"加工金属":2,"杉材":3,"綿布":2,"ヒンジ":2,"ロープ":2}),currency:8000},
    6:{materials:Object.freeze({"加工金属":3,"金属部品":3,"集成材":2,"竹材":2,"補強ストラップ":2}),currency:11000},
    7:{materials:Object.freeze({"加工金属":4,"精密機械部品":2,"木製フレーム":2,"革":3,"金属フレーム":1}),currency:15000},
    8:{materials:Object.freeze({"強化素材":1,"加工金属":4,"鋼材":2,"収納ポーチ":2,"チェーン":2}),currency:2000},
    9:{materials:Object.freeze({"強化素材":2,"精密機械部品":3,"ステンレス鋼":2,"複合繊維材":2,"駆動ユニット":1}),currency:26000},
    10:{materials:Object.freeze({"強化素材":3,"加工金属":6,"チタン合金材":1,"装甲板":1,"統合センサー":1,"木製フレーム":3}),currency:33000}
  });

  function warehouseState(){
    const a=G();
    if(!a?.save)return null;
    const save=a.save;
    let w=save.warehouse;
    if(!w||typeof w!=="object"||Array.isArray(w)){
      // 旧セーブ移行：倉庫レベルは旧・倉庫施設レベルを引き継ぐ
      // （最低1）。ケース装着枠はレベルから導かれるため移行不要。
      const legacyLevel=Math.max(
        1,
        Math.floor(Number(save.base?.facilities?.storage)||1)
      );
      w=save.warehouse={
        level:Math.min(WAREHOUSE_MAX_LEVEL,legacyLevel),
        cases:[]
      };
    }
    w.level=Math.max(
      1,
      Math.min(WAREHOUSE_MAX_LEVEL,Math.floor(Number(w.level)||1))
    );
    if(!Array.isArray(w.cases))w.cases=[];
    return w;
  }

  function warehouseLevel(){
    return warehouseState()?.level||1;
  }

  function warehouseBaseCapacity(){
    return 120+(warehouseLevel()-1)*24; // 1x1化に合わせ一回り減らした（旧200+40/Lv）
  }

  function warehouseSlotCount(){
    return Math.floor(warehouseLevel()/2);
  }

  function storageCapacity(){
    const used=window.EFRGrid?.used?.(G()?.save?.stash||[])||0;
    return Math.max(warehouseBaseCapacity(),used);
  }

  function warehouseUpgradeCost(){
    const level=warehouseLevel();
    if(level>=WAREHOUSE_MAX_LEVEL)return null;
    const entry=WAREHOUSE_LEVEL_COSTS[level+1];
    if(!entry)return null;
    return {
      level:level+1,
      materials:clone(entry.materials),
      currency:entry.currency
    };
  }

  function upgradeWarehouse(){
    const a=G();
    if(!a?.save)return false;
    const w=warehouseState();
    const cost=warehouseUpgradeCost();
    if(!w||!cost){
      log("倉庫は最大レベルです");
      return false;
    }
    if(currency()<cost.currency){
      log("倉庫の強化に必要な所持金が不足しています");
      return false;
    }
    const paymentPlan=planMaterialPayment(cost.materials);
    if(!paymentPlan){
      log("倉庫の強化に必要な素材が不足しています");
      return false;
    }
    if(!spendCurrency(cost.currency)){
      log("倉庫の強化に必要な所持金が不足しています");
      return false;
    }
    commitMaterialPayment(paymentPlan);
    w.level=cost.level;
    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    window.EFRLoadout?.render?.();
    log(
      "倉庫をLv."+cost.level+"へ強化しました（基本容量"+
      warehouseBaseCapacity()+"マス／装着枠"+warehouseSlotCount()+"）"
    );
    return true;
  }

  // ケースの種別とレベル。レベルはアイテムのレア度に揃えた Lv.1〜5。
  // 専用ケースはレベル内で全て同サイズ・同形、万能ケースだけ
  // 制限なしの代償に小さい（2026-12-09決定。旧ティア制から移行）。
  const CASE_TYPES=Object.freeze({
    weapon:Object.freeze({
      name:"武器ケース",
      kinds:Object.freeze(["weapon","firearm","ammo","weaponPart"])
    }),
    material:Object.freeze({
      name:"素材箱",
      kinds:Object.freeze(["material","loot"])
    }),
    medical:Object.freeze({
      name:"医療箱",
      kinds:Object.freeze(["heal","mpRestore"])
    }),
    universal:Object.freeze({
      name:"万能ケース",
      kinds:null
    })
  });

  const CASE_LEVELS=Object.freeze([
    Object.freeze({level:1,cells:36,cols:6,universalCells:24,universalCols:6,price:8000}),
    Object.freeze({level:2,cells:48,cols:8,universalCells:32,universalCols:8,price:14000}),
    Object.freeze({level:3,cells:60,cols:10,universalCells:40,universalCols:8,price:20000}),
    Object.freeze({level:4,cells:72,cols:9,universalCells:48,universalCols:8,price:45000}),
    Object.freeze({level:5,cells:90,cols:10,universalCells:60,universalCols:10,price:90000})
  ]);

  // 旧ティア（0:初級/1:中級/2:上級/3:超級）→新レベル。
  // サイズが縮む移行にはしない（中級54→Lv.3の60、等）。
  const CASE_TIER_TO_LEVEL=Object.freeze({0:1,1:3,2:4,3:5});

  function caseLevelOf(item){
    const level=Math.floor(Number(item?.level));
    return Number.isInteger(level)&&level>=1&&level<=CASE_LEVELS.length
      ? level
      : 1;
  }

  function isCaseItem(item){
    return Boolean(
      item &&
      item.kind==="storageCase" &&
      CASE_TYPES[String(item.caseType||"")]
    );
  }

  function caseSpec(item){
    const spec=CASE_LEVELS[caseLevelOf(item)-1];
    if(!spec)return null;
    const base=item?.caseType==="universal"
      ? {cells:spec.universalCells,cols:spec.universalCols}
      : {cells:spec.cells,cols:spec.cols};
    // 実効容量は現在の中身の使用量を下回らない（移行時の安全弁）。
    const used=window.EFRGrid?.used?.(
      Array.isArray(item?.items)?item.items:[]
    )||0;
    return {cells:Math.max(base.cells,used),cols:base.cols};
  }

  function makeCaseItem(caseType,level){
    const type=CASE_TYPES[String(caseType||"")];
    const spec=CASE_LEVELS[Math.floor(Number(level))-1];
    if(!type||!spec)return null;
    return {
      name:type.name+" Lv."+spec.level,
      kind:"storageCase",
      caseType:String(caseType),
      level:spec.level,
      slots:4,
      gridW:2,
      gridH:2,
      weight:3,
      value:Math.floor(spec.price*(caseType==="universal"?1.5:1)*0.5),
      items:[]
    };
  }

  // 旧ティア制セーブの移行：所持ケース（基本倉庫・装着枠・持込と、
  // バッグ等の入れ物の中にあるもの）の tier を level へ読み替え、
  // 表示名と売却基礎値も新レベルへ揃える。中身には触らない。
  function migrateCaseLevels(){
    const a=G();
    if(!a?.save)return false;
    const w=warehouseState();
    if(!w)return false;
    if(Number(w.caseLevelVersion||1)>=2)return false;
    const remap=(item)=>{
      if(!isCaseItem(item))return;
      if(Number.isInteger(item.level))return;
      const oldTier=Math.floor(Number(item.tier));
      item.level=CASE_TIER_TO_LEVEL[oldTier]??1;
      delete item.tier;
      const fresh=makeCaseItem(item.caseType,item.level);
      if(fresh){
        item.name=fresh.name;
        item.value=fresh.value;
      }
    };
    const visit=(list)=>{
      for(const item of Array.isArray(list)?list:[]){
        remap(item);
        if(Array.isArray(item?.items))visit(item.items);
      }
    };
    visit(a.save.stash);
    visit(w.cases);
    visit(a.player?.loot);
    w.caseLevelVersion=2;
    a.persist?.();
    return true;
  }

  // ---- ケース購入の素材要求 ----
  // 要求素材はケースのレベルと同じレア度の素材プールから選ぶ。
  // プールの土台はゲーム既存の素材グレード（materialRarities）と
  // ルート素材プール（materialLootPool）で、調味料・食材クラスは
  // ケースの対価にそぐわないため除く。抽選は日付（shopToday）と
  // オファーIDから決定的に決まり、同じ日には何度開いても変わらず、
  // 日替わり（在庫リセット）で組み替わる。
  const CASE_COST_EXCLUDED=Object.freeze(new Set([
    "だし素材","キノコ","卵","牛乳","砂糖","油","胡椒","調味塩","酵母",
    "山菜","海藻","木の実",
    "みりん","料理酒","醤油","味噌","香辛料","酢","チーズ","マヨネーズ",
    "魚","貝","スモモ","ココナッツ","ショウガ","干し椎茸"
  ]));

  // カタログが読めない場合の保険（全て実在素材）。
  const CASE_COST_FALLBACK=Object.freeze({
    1:Object.freeze(["鉄くず","木材","布","ボルト","ネジ","ガラス","プラスチック","ケーブル"]),
    2:Object.freeze(["金属板","歯車","電子部品","接着剤","革","銅板"]),
    3:Object.freeze(["高品質金属","金属部品","鋼材","火薬","絶縁配線"]),
    4:Object.freeze(["加工金属","精密機械部品","チタン合金材","工具鋼","駆動ユニット"]),
    5:Object.freeze(["強化素材","回路基板","光学ユニット","演算ユニット"])
  });

  // レベルごとの1素材あたり要求数のレンジ（高レベルほど重い）。
  const CASE_COST_QTY=Object.freeze({
    1:Object.freeze([2,3]),
    2:Object.freeze([2,4]),
    3:Object.freeze([3,5]),
    4:Object.freeze([3,6]),
    5:Object.freeze([4,8])
  });

  function caseMaterialPool(level){
    const x=X();
    let pool=[];
    if(
      x&&
      typeof x.catalog?.materialLootPool==="function"&&
      typeof x.materialRarity==="function"
    ){
      pool=x.catalog.materialLootPool().filter(name=>
        !CASE_COST_EXCLUDED.has(name)&&
        x.materialRarity(name)===level
      );
    }
    if(pool.length<2)pool=[...(CASE_COST_FALLBACK[level]||[])];
    return [...new Set(pool)].sort();
  }

  function caseOfferMaterialCost(productId,level,today){
    const pool=caseMaterialPool(level);
    if(!pool.length)return {};
    const distinct=Math.min(
      pool.length,
      2+shopHash(String(productId)+":mats:"+today)%3
    );
    const used=new Set();
    const cost={};
    const [qMin,qMax]=CASE_COST_QTY[level]||[2,3];
    for(let k=0;k<distinct;k++){
      let index=shopHash(String(productId)+":mat:"+today+":"+k)%pool.length;
      while(used.has(index))index=(index+1)%pool.length;
      used.add(index);
      cost[pool[index]]=
        qMin+shopHash(String(productId)+":qty:"+today+":"+k)%(qMax-qMin+1);
    }
    return cost;
  }

  // ケースへ入れられる品かどうか。ケース自体はどのケースにも
  // 入れられない（入れ子防止）。杖（magicStaff）は武器として扱う。
  function caseAccepts(caseItem,item){
    if(!isCaseItem(caseItem)||!item)return false;
    if(item.kind==="storageCase")return false;
    // ペット参照はケージ／持込の管理対象なのでケースへは入れない。
    if(item.kind==="pet")return false;
    const kinds=CASE_TYPES[caseItem.caseType]?.kinds;
    if(!kinds)return true;
    if(kinds.includes(String(item.kind||"")))return true;
    if(item.magicStaff===true&&kinds.includes("weapon"))return true;
    return false;
  }

  function equippedCase(slot){
    const w=warehouseState();
    if(!w)return null;
    const index=Math.floor(Number(slot));
    if(!Number.isInteger(index)||index<0||index>=warehouseSlotCount()){
      return null;
    }
    const entry=w.cases[index];
    return isCaseItem(entry)?entry:null;
  }

  function equipCase(stashIndex){
    const a=G();
    if(!a?.save)return false;
    const w=warehouseState();
    if(!w)return false;
    const stash=Array.isArray(a.save.stash)?a.save.stash:[];
    const index=Math.floor(Number(stashIndex));
    const item=stash[index];
    if(!isCaseItem(item)){
      log("装着できるケースを選択してください");
      return false;
    }
    const slots=warehouseSlotCount();
    if(!slots){
      log("ケース装着枠は倉庫Lv.2で解放されます");
      return false;
    }
    let target=-1;
    for(let i=0;i<slots;i++){
      if(!isCaseItem(w.cases[i])){target=i;break;}
    }
    if(target<0){
      log("ケース装着枠に空きがありません");
      return false;
    }
    stash.splice(index,1);
    if(!Array.isArray(item.items))item.items=[];
    delete item.gridX;
    delete item.gridY;
    w.cases[target]=item;
    try{
      window.EFRGrid?.layout?.(a.save.stash,storageCapacity());
    }catch(error){
      // 倉庫側の再配置に失敗しても装着自体は成立させる
      // （容量は使用量を下回らないため配置は維持できるはず）。
    }
    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    window.EFRLoadout?.render?.();
    log(String(item.name||"ケース")+"を装着しました");
    return true;
  }

  function detachCase(slot){
    const a=G();
    if(!a?.save)return false;
    const w=warehouseState();
    if(!w)return false;
    const index=Math.floor(Number(slot));
    const entry=Number.isInteger(index)?w.cases[index]:null;
    if(!isCaseItem(entry)){
      log("取り外せるケースがありません");
      return false;
    }
    const contents=Array.isArray(entry.items)?entry.items:[];
    const caseAsStashItem=clone(entry);
    caseAsStashItem.items=[];
    delete caseAsStashItem.gridX;
    delete caseAsStashItem.gridY;
    // バッグ入替と同じ作法：中身を全て基本倉庫へ戻し、入らなければ
    // 取り外し自体を中止する。ケース本体も2×2として倉庫へ戻る。
    const added=addStashItems(
      [...contents.map(item=>clone(item)),caseAsStashItem],
      {allOrNothing:true,silent:true}
    );
    if(!added.success){
      window.EFRGrid?.flash?.();
      log("倉庫に空きがないため、ケースを取り外せません");
      return false;
    }
    w.cases[index]=null;
    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    window.EFRLoadout?.render?.();
    log(String(entry.name||"ケース")+"を取り外しました");
    return true;
  }

  function canAddStashItems(items){
    const a=G();
    if(!a||!Array.isArray(items)||!items.length)return false;
    const plan=planStashAdditions(a.save.stash||[],items,storageCapacity());
    return plan.acceptedIndices.length===items.length;
  }

  function addStashItems(items,options={}){
    const a=G();
    const incoming=Array.isArray(items)?items:[];
    if(!a||!incoming.length){
      return {success:false,added:0,acceptedIndices:[],rejectedIndices:incoming.map((_,i)=>i)};
    }
    if(!Array.isArray(a.save.stash))a.save.stash=[];
    const plan=planStashAdditions(a.save.stash,incoming,storageCapacity());
    if(options.allOrNothing&&plan.rejectedIndices.length){
      const rejectedIndices=incoming.map((_,i)=>i);
      if(options.silent!==true)log("倉庫の空きマスが足りません");
      return {success:false,added:0,acceptedIndices:[],rejectedIndices};
    }
    if(plan.acceptedIndices.length){
      a.save.stash.splice(0,a.save.stash.length,...plan.items);
    }
    if(plan.rejectedIndices.length&&options.silent!==true){
      window.EFRGrid?.flash?.();
      log("倉庫へ格納できないアイテムが"+plan.rejectedIndices.length+"個あります");
    }
    return {
      success:plan.rejectedIndices.length===0,
      added:plan.acceptedIndices.length,
      acceptedIndices:plan.acceptedIndices,
      rejectedIndices:plan.rejectedIndices
    };
  }

  function addStashItem(item,options={}){
    const result=addStashItems([item],options);
    return result.acceptedIndices.includes(0);
  }

  function isDismantleTarget(item){
    // 杖の実データは kind:"weapon"＋magicStaff:true（レベル字段も
    // weaponLevel）だが、kind:"staff" の個体が来ても対象に含める。
    return Boolean(item&&window.EFRSpecTables.EQUIPMENT_KINDS_WITH_STAFF.includes(item.kind));
  }

  function dismantleBlockReason(item){
    if(!isDismantleTarget(item))return "分解対象外";
    if(item.kind==="firearm"&&Number(item.ammo||0)>0)return "装填中の弾薬を抜いてください";
    const mods=item.mods;
    const hasMods=Array.isArray(mods)
      ? mods.some(Boolean)
      : Boolean(mods&&typeof mods==="object"&&Object.keys(mods).length>0);
    if(item.kind==="firearm"&&hasMods)return "装着パーツを外してください";
    return "";
  }

  function dismantleYieldRange(item){
    const rarity=Math.max(1,Math.min(5,Math.floor(Number(item?.rarity)||1)));
    const level=Math.max(1,Math.min(10,Math.floor(Number(item?.weaponLevel||item?.armorLevel||1))));
    const scrapBase=1+Math.floor((rarity-1)/2);
    const result={"鉄くず":{
      min:scrapBase,
      max:scrapBase+1+(level>=7?1:0)+(rarity>=4?1:0)
    }};
    if(level>=4||rarity>=3){
      result["高品質金属"]={min:1,max:1+(level>=7?1:0)+(rarity>=4?1:0)};
    }
    if(level>=7||rarity>=4){
      result["加工金属"]={min:1,max:1+(level>=9?1:0)+(rarity>=5?1:0)};
    }
    if(level>=9&&rarity>=4){
      result["精密機械部品"]={min:1,max:1+(level>=10?1:0)+(rarity>=5?1:0)};
    }
    if(level>=10&&rarity>=5){
      result["強化素材"]={min:1,max:2};
    }
    return result;
  }

  function dismantleYield(item){
    return Object.fromEntries(
      Object.entries(dismantleYieldRange(item)).map(([name,range])=>[
        name,
        range.min+Math.floor(Math.random()*(range.max-range.min+1))
      ])
    );
  }

  function dismantleYieldText(item,rolledYield){
    if(!isDismantleTarget(item))return "分解対象外";
    const rows=rolledYield&&typeof rolledYield==="object"
      ? Object.entries(rolledYield).map(([name,amount])=>[name,String(amount)])
      : Object.entries(dismantleYieldRange(item)).map(([name,range])=>[
          name,
          range.min===range.max?String(range.min):range.min+"～"+range.max
        ]);
    return rows.map(([name,amount])=>name+" ×"+amount).join(" / ");
  }

  function dismantleStashEquipment(index){
    const a=G();
    if(!a||!hasFacility("maintenance",1))return false;
    if(!Array.isArray(a.save?.stash)){
      log("倉庫の装備を確認できません");
      return false;
    }

    index=Number(index);
    if(!Number.isInteger(index)||index<0||index>=a.save.stash.length){
      log("分解する装備を選択してください");
      return false;
    }

    const item=a.save.stash[index];
    if(!isDismantleTarget(item)){
      log("分解できる装備を選択してください");
      return false;
    }

    const blockReason=dismantleBlockReason(item);
    if(blockReason){
      log("分解できません: "+blockReason);
      return false;
    }

    // 杖は分解前に、装備済みの魔法・挙動をパーツとして倉庫へ排出
    // する（銃の「パーツを外してください」式のブロックにはしない）。
    // 排出分も回収素材と一括で格納判定し、入らなければ分解自体を
    // 中止する。
    const ejecta=[];
    if(item.magicStaff===true||item.kind==="staff"){
      for(const spell of Array.isArray(item.spells)?item.spells:[]){
        const spellId=String(spell?.id||"");
        if(!spellId)continue;
        ejecta.push({
          name:String(spell?.name||spellId),
          kind:"spellPart",
          spellId,
          slots:1,
          weight:.1,
          gridW:1,
          gridH:1
        });
      }
      const behaviorCatalog=window.EFRMagic?.behaviorCatalog?.()||[];
      for(const node of Array.isArray(item.construction)?item.construction:[]){
        if(node?.kind!=="behavior")continue;
        const behaviorId=String(node.id||"");
        const def=behaviorCatalog.find(entry=>entry.id===behaviorId);
        if(!def)continue;
        ejecta.push({
          name:def.name,
          kind:"behaviorPart",
          behaviorId,
          slots:1,
          weight:.1,
          gridW:1,
          gridH:1
        });
      }
    }

    const materials=dismantleYield(item);
    const rewards=[
      ...ejecta,
      ...Object.entries(materials)
        .map(([name,amount])=>({...materialItem(name,1,1),amount}))
    ];
    const original=clone(a.save.stash);

    a.save.stash.splice(index,1);
    const added=addStashItems(rewards,{allOrNothing:true,silent:true});

    if(!added.success){
      a.save.stash.splice(0,a.save.stash.length,...original);
      log("回収素材を倉庫に格納できないため、分解を中止しました");
      return false;
    }

    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();
    log(
      String(item.name||"装備")+"を分解しました: "+
      dismantleYieldText(item,materials)+
      (ejecta.length?" ／ パーツ×"+ejecta.length+"を排出":"")
    );
    return true;
  }

  // 修理できるか・費用・できない理由。表示側（整備台・詳細）が
  // ボタンに条件を出すための正本。理由はここで一元化する。
  function repairInfo(slot){
    const a=G(),w=a?.save?.equipment?.[slot];
    if(!a||!w)return {needed:false,cost:0,have:0,canRepair:false,reason:"装備がありません"};
    const max=Number(w.maxDurability||w.durability||100),cur=Number(w.durability??max);
    const cost=Math.max(1,Math.ceil((max-cur)/35));
    const have=materialCount("鉄くず")+materialCount("高品質金属");
    if(cur>=max)return {needed:false,cost:0,have,canRepair:false,reason:"修理は必要ありません"};
    // 整備台条件は強化と同じ形（未建設でも「整備台Lv.2が必要」）。
    // levelBlocked は表示側が無効ボタンにするための印。素材不足は
    // 強化と同じく押せる形にし、理由は押した時のお知らせで出す。
    if(!isFacilityBuilt("maintenance")||facilityLevel("maintenance")<2)
      return {needed:true,cost,have,canRepair:false,levelBlocked:true,reason:"修理は整備台Lv.2が必要"};
    if(have<cost)
      return {needed:true,cost,have,canRepair:false,reason:"修理素材不足（鉄くず/高品質金属 "+have+"/"+cost+"）"};
    return {needed:true,cost,have,canRepair:true,reason:""};
  }

  function repair(slot){
    const a=G(),w=a?.save?.equipment?.[slot];if(!a||!w)return false;
    const info=repairInfo(slot);
    if(!info.canRepair){log(info.reason);return false}
    const max=Number(w.maxDurability||w.durability||100);
    const cost=info.cost;
    const high=Math.min(materialCount("高品質金属"),cost),scrap=cost-high;
    if(high&&!consumeMaterial("高品質金属",high))return false;
    if(scrap&&!consumeMaterial("鉄くず",scrap))return false;
    w.durability=max;a.persist?.();a.renderInventory?.();window.EFRHub?.render?.();log(w.name+"を完全修理しました");return true;
  }
  function isWeapon(w){
    return w?.kind==="weapon" || w?.kind==="firearm";
  }

  function equipmentCostFamily(item){
    const name=[item?.weaponType,item?.type,item?.name,item?.id,item?.partId]
      .filter(Boolean).join(" ");
    if(item?.kind==="backpack")return "backpack";
    if(item?.kind==="armor")return "armor";
    if(item?.kind==="weaponPart")return "weaponPart";
    const cls=window.EFRWeaponClass?.weaponClassOf?.(item);
    if(cls==="bow"||cls==="crossbow")return "bow";
    if(cls==="staff"||item?.kind==="wand"||item?.kind==="staff")return "magic";
    if(item?.kind==="firearm")return "firearm";
    return "melee";
  }

  function addUpgradeCost(cost,name,amount){
    const count=Math.ceil(Number(amount)||0);
    if(count>0)cost[name]=Number(cost[name]||0)+count;
  }

  function adjustEquipmentUpgradeCost(base,item,target,mode){
    const cost=clone(base)||{};
    const rarity=Math.max(1,Math.min(5,Math.floor(Number(item?.rarity)||1)));
    const family=equipmentCostFamily(item);

    if(mode==="level"){
      const multiplier=1+(rarity-1)*0.2;
      for(const name of Object.keys(cost)){
        cost[name]=Math.ceil(Number(cost[name]||0)*multiplier);
      }
      switch(family){
        case "firearm":
          addUpgradeCost(cost,"電子部品",Math.ceil(target/3));
          addUpgradeCost(cost,"ボルト",Math.ceil(target/5));
          addUpgradeCost(cost,"潤滑剤",Math.ceil(target/5));
          break;
        case "bow":
          addUpgradeCost(cost,"木材",Math.ceil(target/2));
          addUpgradeCost(cost,"革",Math.ceil(target/4));
          addUpgradeCost(cost,"麻縄",Math.ceil(target/4));
          break;
        case "magic":
          addUpgradeCost(cost,"木材",Math.ceil(target/3));
          addUpgradeCost(cost,"接着剤",Math.ceil(target/4));
          addUpgradeCost(cost,"水晶",Math.ceil(target/5));
          break;
        case "armor":
          addUpgradeCost(cost,"布",Math.ceil(target/3));
          addUpgradeCost(cost,"革",Math.ceil(target/4));
          addUpgradeCost(cost,"断熱シート",Math.ceil(target/5));
          break;
        case "backpack":
          addUpgradeCost(cost,"布",Math.ceil(target/2));
          addUpgradeCost(cost,"革",Math.ceil(target/3));
          addUpgradeCost(cost,"電子部品",Math.ceil(target/4));
          addUpgradeCost(cost,"補強ストラップ",Math.ceil(target/4));
          break;
        case "weaponPart":
          addUpgradeCost(cost,"電子部品",Math.ceil(target/3));
          break;
        default:
          addUpgradeCost(cost,"鉄くず",Math.ceil(target/4));
          break;
      }
    }else{
      switch(family){
        case "firearm":
          addUpgradeCost(cost,"電子部品",target);
          addUpgradeCost(cost,"ボルト",Math.ceil(target/2));
          addUpgradeCost(cost,"制御基板",Math.ceil(target/3));
          break;
        case "bow":
          addUpgradeCost(cost,"木材",target+1);
          addUpgradeCost(cost,"革",target);
          break;
        case "magic":
          addUpgradeCost(cost,"木材",target);
          addUpgradeCost(cost,"接着剤",Math.ceil(target/2));
          break;
        case "armor":
          addUpgradeCost(cost,"布",target);
          addUpgradeCost(cost,"革",target);
          addUpgradeCost(cost,"防弾布材",Math.ceil(target/3));
          break;
        case "backpack":
          addUpgradeCost(cost,"布",target);
          addUpgradeCost(cost,"革",target);
          addUpgradeCost(cost,"電子部品",Math.ceil(target/2));
          addUpgradeCost(cost,"金属フレーム",Math.ceil(target/3));
          break;
        case "weaponPart":
          addUpgradeCost(cost,"電子部品",target);
          addUpgradeCost(cost,"精密機械部品",Math.ceil(target/2));
          break;
        default:
          addUpgradeCost(cost,"鉄くず",target);
          break;
      }
    }
    return cost;
  }

  function equipmentLevelCost(targetLevel,item){
    const n=Math.max(2,Math.min(10,Math.floor(Number(targetLevel)||2)));
    const table={
      2:{"高品質金属":2,"接着剤":1},
      3:{"高品質金属":4,"加工金属":1,"真鍮材":1,"銅板":1},
      4:{"加工金属":3,"精密機械部品":1,"鋼材":1,"ボルト":2},
      5:{"精密機械部品":2,"強化素材":2,"バネ鋼材":1,"歯車":1},
      6:{"加工金属":3,"強化素材":2,"回路基板":1,"駆動ユニット":1,"潤滑剤":1},
      7:{"強化素材":3,"回路基板":2,"光学ユニット":1,"統合センサー":1,"工具鋼":1},
      8:{"強化素材":4,"回路基板":2,"光学ユニット":2,"サーボユニット":1,"タングステン鋼材":1},
      9:{"強化素材":5,"回路基板":3,"光学ユニット":2,"チタン合金材":2,"ステンレス鋼":1},
      10:{"強化素材":6,"回路基板":4,"光学ユニット":3,"装甲板":2,"ニッケル合金材":1}
    };
    return adjustEquipmentUpgradeCost(table[n]||{},item,n,"level");
  }

  function weaponLevelCost(targetLevel,item){
    return equipmentLevelCost(targetLevel,item);
  }

  function equipmentRarityCost(targetRarity,item){
    const n=Math.max(2,Math.min(5,Math.floor(Number(targetRarity)||2)));
    const table={
      2:{"高品質金属":6,"接着剤":2,"電子部品":1,"皮革シート":1},
      3:{"高品質金属":5,"加工金属":3,"精密機械部品":1,"青銅材":1,"染料":1},
      4:{"精密機械部品":3,"電子制御部品":2,"強化素材":2,"複合繊維材":1,"防弾布材":1},
      5:{"強化素材":5,"回路基板":3,"光学ユニット":2,"演算ユニット":1,"チタン合金材":1}
    };
    return adjustEquipmentUpgradeCost(table[n]||{},item,n,"rarity");
  }

  function weaponRarityCost(targetRarity,item){
    return equipmentRarityCost(targetRarity,item);
  }

  function equipmentUpgradeChance(mode,target){
    const levelChances={2:95,3:90,4:85,5:75,6:60,7:40,8:20,9:8,10:3};
    const rarityChances={2:90,3:60,4:20,5:3};
    const n=Math.floor(Number(target)||0);
    return Number((mode==="level"?levelChances:rarityChances)[n]||0);
  }

  function payAndRollUpgrade(cost,mode,target,item){
    if(!consumeMaterials(cost)){
      log("素材消費に失敗しました");
      return false;
    }
    const chance=equipmentUpgradeChance(mode,target);
    if(Math.random()*100<chance)return true;

    const a=G();
    a?.persist?.();
    a?.renderInventory?.();
    window.EFRHub?.render?.();
    const targetName=mode==="level"?"Lv."+target:"レア度"+target;
    log(String(item?.name||"装備")+"の"+targetName+
      "強化に失敗しました（成功率"+chance+"%）。素材は消費され、装備は変化しませんでした。");
    return false;
  }

  function refreshWeaponStats(w){
    const a=G();
    a?.ensureWeaponProgression?.(w);

    if(w?.kind==="firearm"){
      window.EFRBaseParts?.normalizeWeapon?.(w);
    }else{
      a?.applyWeaponProgression?.(w);
    }
  }

  function upgradeWeaponLevel(slot){
    const a=G(),w=a?.save?.equipment?.[slot];
    if(!a||!w||!isWeapon(w)){
      a?.logMessage?.("武器を選択してください");
      return false;
    }

    a.ensureWeaponProgression(w);

    const current=Math.max(1,Number(w.weaponLevel||1));

    if(current>=10){
      log("武器Lv.は最大です");
      return false;
    }

    const target=current+1;
    if(!requireMaintenanceUpgrade("level",target))return false;
    const cost=weaponLevelCost(target,w);

    if(!canPay(cost)){
      log(
        "武器Lv."+target+
        "に必要な素材が不足しています"
      );
      return false;
    }

    if(!payAndRollUpgrade(cost,"level",target,w))return false;

    w.weaponLevel=target;
    refreshWeaponStats(w);

    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();

    log(
      w.name+
      "を武器Lv."+target+
      "に改造しました"
    );

    return true;
  }

  function isArmor(w){
    return w?.kind==="armor";
  }

  function armorLevelCost(targetLevel,item){
    return equipmentLevelCost(targetLevel,item);
  }

  function armorRarityCost(targetRarity,item){
    return equipmentRarityCost(targetRarity,item);
  }

  function refreshArmorStats(w){
    const a=G();
    a?.ensureArmorProgression?.(w);
    a?.applyArmorProgression?.(w);
  }

  function isBackpack(w){
    return w?.kind==="backpack";
  }

  function backpackRarityCost(targetRarity,item){
    return equipmentRarityCost(targetRarity,item);
  }

  function refreshBackpackStats(w){
    const a=G();

    a?.ensureBackpackProgression?.(w);
    a?.applyBackpackProgression?.(w);
  }

  function upgradeBackpackRarity(slot){
    const a=G(),w=a?.save?.equipment?.[slot];

    if(!a||!w||!isBackpack(w)){
      a?.logMessage?.("バッグを選択してください");
      return false;
    }

    a.ensureBackpackProgression(w);

    const current=Math.max(
      1,
      Number(w.rarity||1)
    );

    if(current>=5){
      log("バッグのレア度は最大です");
      return false;
    }

    const target=current+1;
    if(!requireMaintenanceUpgrade("rarity",target))return false;
    const cost=backpackRarityCost(target,w);

    if(!canPay(cost)){
      log(
        "バッグのレア度"+
        target+
        "に必要な素材が不足しています"
      );
      return false;
    }

    if(!payAndRollUpgrade(cost,"rarity",target,w))return false;

    w.rarity=target;
    refreshBackpackStats(w);

    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();

    log(
      w.name+
      "を"+
      (a.backpackRarityName?.(target)||"レア")+
      "にしました"
    );

    return true;
  }

  function upgradeArmorLevel(slot){
    const a=G(),w=a?.save?.equipment?.[slot];

    if(!a||!w||!isArmor(w)){
      a?.logMessage?.("防具を選択してください");
      return false;
    }

    a.ensureArmorProgression(w);

    const current=Math.max(1,Number(w.armorLevel||1));

    if(current>=10){
      log("防具Lv.は最大です");
      return false;
    }

    const target=current+1;
    if(!requireMaintenanceUpgrade("level",target))return false;
    const cost=armorLevelCost(target,w);

    if(!canPay(cost)){
      log(
        "防具Lv."+target+
        "に必要な素材が不足しています"
      );
      return false;
    }

    if(!payAndRollUpgrade(cost,"level",target,w))return false;

    w.armorLevel=target;
    refreshArmorStats(w);

    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();

    log(
      w.name+
      "を防具Lv."+target+
      "に改造しました"
    );

    return true;
  }

  function upgradeArmorRarity(slot){
    const a=G(),w=a?.save?.equipment?.[slot];

    if(!a||!w||!isArmor(w)){
      a?.logMessage?.("防具を選択してください");
      return false;
    }

    a.ensureArmorProgression(w);

    const current=Math.max(1,Number(w.rarity||1));

    if(current>=5){
      log("レア度は最大です");
      return false;
    }

    const target=current+1;
    if(!requireMaintenanceUpgrade("rarity",target))return false;
    const cost=armorRarityCost(target,w);

    if(!canPay(cost)){
      log(
        "レア度「"+
        a.armorRarityName(target)+
        "」に必要な素材が不足しています"
      );
      return false;
    }

    if(!payAndRollUpgrade(cost,"rarity",target,w))return false;

    w.rarity=target;
    refreshArmorStats(w);

    // 装備オプション: 上がったレア度に応じた個数まで補充する
    window.EFREquipmentOptions?.topUpOptions?.(w);

    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();

    log(
      w.name+
      "のレア度を"+
      a.armorRarityName(target)+
      "にしました"
    );

    return true;
  }

  function upgradeWeaponPartRarity(sourceOrIndex,indexArg){
    const a=G();
    if(!a)return false;

    let source="stash";
    let index=sourceOrIndex;

    if(typeof sourceOrIndex==="string"){
      source=sourceOrIndex;
      index=indexArg;
    }

    const items=
      source==="loot"
        ? a.player?.loot
        : a.save?.stash;

    if(
      !Array.isArray(items) ||
      !Number.isInteger(Number(index))
    ){
      return false;
    }

    index=Number(index);

    const part=
      window.EFRBaseParts?.normalizePart?.(
        items[index]
      );

    if(
      !part ||
      items[index]?.kind!=="weaponPart"
    ){
      log("武器パーツを選択してください");
      return false;
    }

    const current=Math.max(
      1,
      Number(part.rarity||1)
    );

    if(current>=5){
      log("武器パーツのレア度は最大です");
      return false;
    }

    const target=current+1;
    if(!requireMaintenanceUpgrade("rarity",target))return false;
    const cost=weaponRarityCost(target,part);

    if(!canPay(cost)){
      log(
        "武器パーツのレア度"+
        target+
        "に必要な素材が不足しています"
      );
      return false;
    }

    if(!payAndRollUpgrade(cost,"rarity",target,part))return false;

    part.rarity=target;
    items[index]={
      ...items[index],
      ...part,
      partId:items[index].partId||part.id,
      kind:"weaponPart",
      slots:1,
      gridW:1,
      gridH:1,
      weight:Number(items[index].weight||.5)
    };

    a.persist?.();
    a.renderInventory?.();
    window.EFRLoadout?.render?.();
    window.EFRHub?.render?.();

    log(
      (window.EFRBaseParts?.definitions?.[part.id]?.name||part.id)+
      "を"+
      (window.EFRBaseParts?.rarityName?.(target)||"レア")+
      "にしました"
    );

    return true;
  }

  function upgradeWeaponRarity(slot){
    const a=G(),w=a?.save?.equipment?.[slot];
    if(!a||!w||!isWeapon(w)){
      a?.logMessage?.("武器を選択してください");
      return false;
    }

    a.ensureWeaponProgression(w);

    const current=Math.max(1,Number(w.rarity||1));

    if(current>=5){
      log("レア度は最大です");
      return false;
    }

    const target=current+1;
    if(!requireMaintenanceUpgrade("rarity",target))return false;
    const cost=weaponRarityCost(target,w);

    if(!canPay(cost)){
      log(
        "レア度「"+
        a.weaponRarityName(target)+
        "」に必要な素材が不足しています"
      );
      return false;
    }

    if(!payAndRollUpgrade(cost,"rarity",target,w))return false;

    w.rarity=target;
    refreshWeaponStats(w);

    // 装備オプション: 上がったレア度に応じた個数まで補充する
    window.EFREquipmentOptions?.topUpOptions?.(w);

    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();

    log(
      w.name+
      "のレア度を"+
      a.weaponRarityName(target)+
      "にしました"
    );

    return true;
  }

  function ensureResearch(){
    const a=G();
    if(!a)return null;

    a.save.research=a.save.research||{};
    a.save.research.available=a.save.research.available||{};
    a.save.research.unlocked=a.save.research.unlocked||{};

    const available=a.save.research.available;
    const unlocked=a.save.research.unlocked;
    let changed=false;

    // 旧名「（上位量産）」レシピの研究状態を新名へ移す。
    for(const table of [available,unlocked]){
      for(const key of Object.keys(table)){
        let name=key;
        if(key.startsWith("recipe.")){
          try{name=decodeURIComponent(key.slice("recipe.".length));}catch(error){}
        }
        if(!name.includes("（上位量産）"))continue;
        const renamed=name.replace("（上位量産）","（量産）");
        const recipe=EXTRA_RECIPES.find(r=>r.name===renamed);
        if(recipe&&table[recipe.id]!==true)table[recipe.id]=table[key];
        delete table[key];
        changed=true;
      }
    }

    for(const recipe of EXTRA_RECIPES){
      if(unlocked[recipe.name]===true && unlocked[recipe.id]!==true){
        unlocked[recipe.id]=true;
        changed=true;
      }

      // 既存セーブで研究済みだったレシピは、
      // 設計図による解放済み状態へ移行する。
      if(
        recipe?.researchable!==false &&
        unlocked[recipe.id]===true &&
        available[recipe.id]!==true
      ){
        available[recipe.id]=true;
        changed=true;
      }
    }

    for(const key of Object.keys(unlocked)){
      if(!RECIPE_IDS.has(key)){
        delete unlocked[key];
        changed=true;
        continue;
      }

      const recipe=EXTRA_RECIPES.find(r=>r.id===key);
      if(recipe?.researchable===false){
        delete unlocked[key];
        changed=true;
      }
    }

    for(const key of Object.keys(available)){
      if(!RECIPE_IDS.has(key)){
        delete available[key];
        changed=true;
        continue;
      }

      const recipe=EXTRA_RECIPES.find(r=>r.id===key);
      if(recipe?.researchable===false){
        delete available[key];
        changed=true;
      }
    }

    for(const name of ["ナイフ","鉄パイプ"]){
      const recipe=EXTRA_RECIPES.find(x=>x.name===name);
      if(recipe && unlocked[recipe.id]!==true){
        unlocked[recipe.id]=true;
        changed=true;
      }
    }

    if(changed)a.persist?.();

    return a.save.research;
  }

  function isResearchAvailable(recipe){
    return Boolean(ensureResearch()?.available?.[recipe?.id]);
  }

  function isResearched(recipe){
    return Boolean(ensureResearch()?.unlocked?.[recipe?.id]);
  }

  function useBlueprint(index){
    const a=G();
    if(!a)return false;

    const stash=a.save.stash||[];
    const i=Number(index);
    const blueprint=stash[i];

    if(!blueprint||blueprint.kind!=="blueprint"){
      log("使用できる設計図が見つかりません");
      return false;
    }

    const recipe=EXTRA_RECIPES.find(
      r=>r.id===String(blueprint.recipeId||"")
    );

    if(!recipe||recipe.researchable===false){
      log("設計図の研究対象が見つかりません");
      return false;
    }

    if(isResearched(recipe)||isResearchAvailable(recipe)){
      log(recipeDisplayName(recipe)+"の研究はすでに解放されています");
      return false;
    }

    ensureResearch().available[recipe.id]=true;
    stash.splice(i,1);

    a.persist?.();
    a.renderInventory?.();
    window.EFRHub?.render?.();

    log(recipeDisplayName(recipe)+"の研究を設計図から解放しました");
    return true;
  }

  function research(name){
    const a=G();
    if(!a)return false;
    const requested=String(name||"");
    const recipe=EXTRA_RECIPES.find(r=>r.id===requested||r.name===requested);
    if(!recipe){log("研究対象が見つかりません");return false}
    if(recipe.researchable===false){log(recipeDisplayName(recipe)+"は研究不要です");return false}
    if(!isResearchAvailable(recipe)){
      log(recipeDisplayName(recipe)+"の設計図を入手して倉庫で使用してください");
      return false;
    }
    if(isResearched(recipe)){log(recipeDisplayName(recipe)+"は研究済みです");return false}
    if(!hasFacility("research",recipe.level)){log("研究所Lv."+recipe.level+"が必要です");return false}
    if(!hasFacility(recipe.facility,recipe.level)){log((FACILITIES[recipe.facility]?.name||recipe.facility)+" Lv."+recipe.level+"が必要です");return false}
    const cost=recipe.cost||{};
    if(!consumeMaterials(cost)){log("研究に必要な素材が不足しています");return false}
    ensureResearch().unlocked[recipe.id]=true;
    a.persist?.();
    window.EFRHub?.render?.();
    log(recipeDisplayName(recipe)+"を研究しました");
    return true;
  }

  /* クラフトは時間制（2026-12-15 統一時計）。
     直接製作も予約も同じ製作キューに入り、素材は確保（予約）され、
     advanceTime が進める時間で順に完成して倉庫へ入る。
     所要時間/個 = clamp(0.5 + 素材総数×0.25, 0.5, 8) 時間。
     研究・修理・強化は従来どおり即時。 */
  function validateCraftStart(requested){
    const recipe=findCraftRecipe(requested);
    if(!recipe){log("レシピが見つかりません");return null;}
    if(recipe.researchable!==false&&!isResearched(recipe)){
      log(recipeDisplayName(recipe)+"は未研究です");
      return null;
    }
    const facility=Array.isArray(recipe)
      ?((String(requested).includes("包帯")||String(requested).includes("止血"))?"medical":"workbench")
      :recipe.facility;
    const level=Array.isArray(recipe)?1:recipe.level;
    if(!hasFacility(facility,level))return null;
    return recipe;
  }

  function pushCraftJob(recipe,quantity,cost){
    const a=G();
    const queue=craftingQueueState();
    if(queue.length>=CRAFT_QUEUE_MAX_ENTRIES){
      log("製作キューは最大"+CRAFT_QUEUE_MAX_ENTRIES+"件です");
      return null;
    }
    if(queuedCraftUnits(queue)+quantity>CRAFT_QUEUE_MAX_UNITS){
      log("製作キューの合計は最大"+CRAFT_QUEUE_MAX_UNITS+"回です");
      return null;
    }
    const totalCost=Object.fromEntries(Object.entries(cost||{}).map(([material,amount])=>[
      material,Math.max(0,Number(amount)||0)*quantity
    ]));
    if(!canPay(totalCost)){
      log("素材が不足しています（製作中の確保分を含む）");
      return null;
    }
    const unitHours=craftDurationHours(cost);
    const job={
      id:"craftq-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8),
      recipeId:String(recipe.id||recipe.name),
      name:String(recipe.name),
      quantity,
      cost:clone(cost||{}),
      unitHours,
      remainingHours:unitHours,
      createdAt:Date.now()
    };
    queue.push(job);
    return job;
  }

  function craft(name){
    const a=G(),x=X();
    if(!a||!x)return false;
    const recipe=validateCraftStart(String(name||""));
    if(!recipe)return false;
    const cost=Array.isArray(recipe)?recipe[1]:craftRecipeCost(recipe);
    const job=pushCraftJob(recipe,1,cost);
    if(!job)return false;
    a.persist?.();
    window.EFRHub?.render?.();
    log(recipeDisplayName(recipe)+"の製作を始めました（約"+formatCraftHours(job.unitHours)+"）");
    return true;
  }

  // 1個分の完成処理。呼び出し側で対象ジョブの確保を一時的に外してから呼ぶ。
  function completeCraftUnit(recipe,unitCost){
    const a=G(),x=X();
    if(!a||!x||!recipe)return {ok:false,reason:"missing"};

    const facility=Array.isArray(recipe)
      ?((String(recipe.name||"").includes("包帯")||String(recipe.name||"").includes("止血"))?"medical":"workbench")
      :recipe.facility;
    const level=Array.isArray(recipe)?1:recipe.level;
    if(!isFacilityBuilt(facility)||facilityLevel(facility)<level){
      return {ok:false,reason:"facility"};
    }
    const cost=Array.isArray(recipe)
      ?recipe[1]
      :clone(unitCost&&typeof unitCost==="object"&&Object.keys(unitCost).length
        ?unitCost
        :craftRecipeCost(recipe));

    // Consume on a private candidate inventory. Nothing is committed until the output fits.
    const paymentPlan=planMaterialPayment(cost);
    if(!paymentPlan){
      return {ok:false,reason:"materials"};
    }
    const candidateStash=paymentPlan.stash;

    const result=Array.isArray(recipe)?recipe[2]():recipe.make();
    /* スキルホイールの経済キー: バッチ倍率（生産数の増加。弾薬は専用倍率も重ねる） */
    if(result&&typeof result.amount==="number"&&result.amount>0&&!Array.isArray(recipe)){
      const fx=G()?.jobWheelEffects?.();
      if(fx){
        let batch=Number(fx.craftBatchMultiplier)||1;
        if(result.kind==="ammo")batch*=Number(fx.ammoBatchMultiplier)||1;
        if(batch!==1){
          const before=result.amount;
          result.amount=Math.max(1,Math.round(before*batch));
          if(Number(result.ammoUnitWeight)>0){
            result.weight=Math.round(result.ammoUnitWeight*result.amount*1000)/1000;
          }else if(typeof result.weight==="number"&&before>1){
            result.weight=Math.round(result.weight*(result.amount/before)*1000)/1000;
          }
        }
      }
    }
    /* 料理人：調理台で作った料理は回復量・満腹回復 +15%、バフ持続 +20%。 */
    if(!Array.isArray(recipe)&&recipe?.facility==="kitchen"&&G()?.save?.player?.classId==="cook"&&result){
      if(typeof result.value==="number")result.value=Math.round(result.value*1.15);
      if(typeof result.foodRestore==="number")result.foodRestore=Math.round(result.foodRestore*1.15);
      if(typeof result.waterRestore==="number")result.waterRestore=Math.round(result.waterRestore*1.15);
      if(result.foodBuff&&typeof result.foodBuff.duration==="number")result.foodBuff.duration=Math.round(result.foodBuff.duration*1.2);
      if(result.drinkBuff&&typeof result.drinkBuff.duration==="number")result.drinkBuff.duration=Math.round(result.drinkBuff.duration*1.2);
    }
    if(isWeapon(result)){
      G()?.ensureWeaponProgression?.(result);
      result.weaponLevel=1;
      result.rarity=1;
      G()?.applyWeaponProgression?.(result);
    }else if(result?.kind==="armor"){
      G()?.ensureArmorProgression?.(result);
      result.armorLevel=1;
      result.rarity=1;
      G()?.applyArmorProgression?.(result);
    }else if(result?.kind==="backpack"){
      G()?.ensureBackpackProgression?.(result);
      result.rarity=1;
      G()?.applyBackpackProgression?.(result);
    }

    const stashPlan=planStashAdditions(
      candidateStash,
      [result],
      storageCapacity()
    );
    if(!stashPlan.acceptedIndices.includes(0)){
      if(!a.save.raidActive)window.EFRGrid?.flash?.();
      return {ok:false,reason:"stash"};
    }

    a.save.stash.splice(0,a.save.stash.length,...stashPlan.items);
    if(Array.isArray(a.player?.loot)){
      a.player.loot.splice(0,a.player.loot.length,...paymentPlan.loot);
    }
    if(facility==="alchemy")a.awardJobActionXP?.("alchemyCraft");
    if(facility==="kitchen")a.awardJobActionXP?.("cookDish");
    window.EFRCommissions?.noteAction?.("craft",1);
    return {ok:true};
  }

  function updateCraftRemainingDom(){
    if(typeof document==="undefined")return;
    for(const job of craftingQueueState()){
      if(!job?.id)continue;
      const el=document.querySelector(
        '[data-craft-remaining-id="'+job.id+'"]'
      );
      if(el){
        el.textContent="残り約"+formatCraftHours(
          craftJobTotalRemainingHours(job)
        );
      }
    }
  }

  /* 統一時計から呼ばれる。キュー先頭から順に時間を消費し、
     完成した分だけ倉庫へ入れる。完成品が入らない・設備が無い等の
     場合は先頭で止まり、条件が整えば次の時間経過で再開する。 */
  function advanceCrafting(hours){
    const a=G();
    let left=Math.max(0,Number(hours)||0);
    const queue=craftingQueueState();
    if(!a||!queue.length)return false;

    const completed=new Map();
    let blockedReason=null;

    while(
      queue.length&&
      (left>0||Math.max(0,Number(queue[0].remainingHours)||0)<=0)
    ){
      const job=normalizeCraftJob(queue[0]);
      if(job.remainingHours>left){
        job.remainingHours-=left;
        left=0;
        break;
      }
      left-=job.remainingHours;
      job.remainingHours=0;

      const recipe=findCraftRecipe(job.recipeId||job.name);
      if(!recipe){blockedReason="recipe";break;}

      const quantity=Math.max(
        1,Math.min(CRAFT_QUEUE_MAX_UNITS,Math.floor(Number(job.quantity)||1))
      );
      const unitCost=job.cost&&typeof job.cost==="object"&&Object.keys(job.cost).length
        ?clone(job.cost)
        :clone(craftRecipeCost(recipe));
      job.cost=clone(unitCost);

      // 自分の確保分で素材不足にならないよう、1個分だけ外して判定する。
      if(quantity>1)job.quantity=quantity-1;
      else queue.shift();

      const result=completeCraftUnit(recipe,unitCost);
      if(!result.ok){
        if(quantity>1)job.quantity=quantity;
        else queue.unshift(job);
        job.remainingHours=0;
        blockedReason=result.reason;
        break;
      }

      job.blockedNotified=false;
      const label=recipeDisplayName(recipe);
      completed.set(label,(completed.get(label)||0)+1);
      if(quantity>1)job.remainingHours=job.unitHours;
    }

    const head=queue[0];
    if(blockedReason&&head&&!head.blockedNotified){
      head.blockedNotified=true;
      log(
        blockedReason==="stash"
          ? "完成品を倉庫に入れられないため製作が止まっています（空きを作ると再開します）"
          : blockedReason==="facility"
            ? "担当設備が使えないため製作が止まっています"
            : blockedReason==="materials"
              ? "確保したはずの素材が足りないため製作が止まっています"
              : "レシピが見つからないため製作が止まっています。取り消してください"
      );
    }

    if(completed.size){
      for(const [label,count] of completed){
        log("製作完了："+label+(count>1?"×"+count:""));
      }
      a.persist?.();
      if(!a.save.raidActive){
        window.EFRHub?.render?.();
        window.EFRLoadout?.render?.();
      }
    }
    updateCraftRemainingDom();
    return completed.size>0;
  }

  function craftingQueueSnapshot(){
    return craftingQueueState().map((job,index)=>{
      normalizeCraftJob(job);
      const recipe=findCraftRecipe(job?.recipeId||job?.name);
      const cost=job?.cost&&typeof job.cost==="object"&&Object.keys(job.cost).length
        ?job.cost
        :craftRecipeCost(recipe);
      return {
        id:String(job?.id||("legacy-"+index)),
        recipeId:String(job?.recipeId||recipe?.id||""),
        name:String(job?.name||recipe?.name||"不明なレシピ"),
        quantity:Math.max(1,Math.min(CRAFT_QUEUE_MAX_UNITS,Math.floor(Number(job?.quantity)||1))),
        cost:clone(cost||{}),
        unitHours:job.unitHours,
        remainingHours:craftJobTotalRemainingHours(job)
      };
    });
  }

  function enqueueCraft(name,quantity=1){
    const a=G(),x=X();
    if(!a||!x)return false;
    const recipe=validateCraftStart(String(name||""));
    if(!recipe)return false;

    const count=Number(quantity);
    if(!Number.isInteger(count)||count<1||count>CRAFT_QUEUE_MAX_UNITS){
      log("製作回数は1～"+CRAFT_QUEUE_MAX_UNITS+"回で指定してください");
      return false;
    }

    const cost=Array.isArray(recipe)?recipe[1]:craftRecipeCost(recipe);
    const job=pushCraftJob(recipe,count,cost);
    if(!job)return false;
    a.persist?.();
    window.EFRHub?.render?.();
    log(
      recipeDisplayName(recipe)+"を"+count+"回、製作キューに入れました（約"+
      formatCraftHours(job.unitHours*count)+"）"
    );
    return true;
  }

  function cancelCraftQueue(index){
    const a=G();
    const queue=craftingQueueState();
    const target=Number(index);
    if(!a||!Number.isInteger(target)||target<0||target>=queue.length){
      log("取り消す製作が見つかりません");
      return false;
    }
    const removed=queue.splice(target,1)[0];
    a.persist?.();
    window.EFRHub?.render?.();
    log(recipeDisplayName(String(removed?.name||"作業"))+"の製作を取り消しました。確保素材は再び使用できます");
    return true;
  }

  // 旧「次の予約を1回製作」ボタン用。時間は進めず、
  // すでに完成待ち（残り0）で止まっている分だけ再試行する。
  function processCraftQueue(){
    const queue=craftingQueueState();
    if(!queue.length){
      log("製作中のものはありません");
      return false;
    }
    const done=advanceCrafting(0);
    if(!done){
      const job=normalizeCraftJob(queue[0]);
      log(
        recipeDisplayName(String(job.name||"製作"))+"は残り約"+
        formatCraftHours(craftJobTotalRemainingHours(job))+"です"
      );
    }
    return done;
  }

  function augmentRecipes(){
    const x=X();if(!x)return;
    x.__recipes=EXTRA_RECIPES;
    x.EXTRA_RECIPES=EXTRA_RECIPES;
    x.facilities=FACILITIES;
  }
  window.EFRBaseCore={
    facilities:FACILITIES,
    ensureBase:base,
    materialCount,
    consumeMaterials,
    canAddStashItems,
    addStashItem,
    addStashItems,
    isFacilityBuilt,
    facilityLevel,
    facilityBuildCost,
    buildFacility,
    demolishFacility,
    facilityCost,
    upgradeFacility,
    storageCapacity,
    warehouseState,
    warehouseLevel,
    warehouseBaseCapacity,
    warehouseSlotCount,
    warehouseUpgradeCost,
    upgradeWarehouse,
    caseTypes:CASE_TYPES,
    caseLevels:CASE_LEVELS,
    caseTiers:CASE_LEVELS,
    caseLevelOf,
    isCaseItem,
    caseSpec,
    makeCaseItem,
    migrateCaseLevels,
    caseMaterialPool,
    caseOfferMaterialCost,
    caseAccepts,
    equippedCase,
    equipCase,
    detachCase,
    currency,
    addCurrency,
    spendCurrency,
    itemUnitBaseValue,
    itemBasicValue,
    itemSellPrice,
    shopProducts,
    purchaseShopProduct,
    coreCount,
    coreInfusionInfo,
    infuseEquipmentCore,
    coreInfusionSpec:Object.freeze({
      requiredLevel:CORE_INFUSION_REQUIRED_LEVEL,
      cost:CORE_INFUSION_COST,
      pools:CORE_INFUSION_POOLS
    }),
    coreShopSpec:Object.freeze({
      store:CORE_SHOP_STORE,
      equipmentSlots:CORE_SHOP_EQUIPMENT_SLOTS,
      relicSlots:CORE_SHOP_RELIC_SLOTS,
      rarityWeights:CORE_SHOP_RARITY_WEIGHTS,
      equipmentPrices:CORE_SHOP_EQUIPMENT_PRICES,
      relicPrices:CORE_SHOP_RELIC_PRICES
    }),
    coreMassRecipeSpec:Object.freeze({
      outputCount:CORE_MASS_OUTPUT_COUNT,
      recipes:Object.freeze(CORE_MASS_RECIPES.map(spec=>Object.freeze({...spec,cost:Object.freeze({...spec.cost})})))
    }),
    economyBuyRate:()=>ECONOMY_BUY_RATE,
    sellStashItem,
    sellSelectedStorageItems,
    craftingQueue:craftingQueueSnapshot,
    enqueueCraft,
    cancelCraftQueue,
    processCraftQueue,
    advanceCrafting,
    craftDurationHours,
    formatCraftHours,
    craftDurationForRecipe:(requested)=>{
      const recipe=findCraftRecipe(requested);
      return recipe?craftDurationHours(craftRecipeCost(recipe)):null;
    },
    economySellRate:()=>ECONOMY_SELL_RATE
  };

  function init(){
    if(!G()||!X())return false;
    augmentRecipes();
    window.EFRBaseFacilities=FACILITIES;
    const x=X();
    migrateLegacyStashMaterials();
    migrateCaseLevels();
    ensureResearch();
    x.craft=craft;
    x.research=research;
    x.useBlueprint=useBlueprint;
    x.repair=repair;
    x.repairInfo=repairInfo;
    x.upgradeWeaponLevel=upgradeWeaponLevel;
    x.upgradeWeaponRarity=upgradeWeaponRarity;
    x.upgradeWeaponPartRarity=upgradeWeaponPartRarity;
    x.upgradeArmorLevel=upgradeArmorLevel;
    x.upgradeArmorRarity=upgradeArmorRarity;
    x.upgradeBackpackRarity=upgradeBackpackRarity;
    x.weaponLevelCost=weaponLevelCost;
    x.weaponRarityCost=weaponRarityCost;
    x.equipmentUpgradeChance=equipmentUpgradeChance;
    x.armorLevelCost=armorLevelCost;
    x.armorRarityCost=armorRarityCost;
    x.backpackRarityCost=backpackRarityCost;
    x.materialCount=materialCount;
    x.facilityLevel=facilityLevel;
    x.maintenanceLimits=maintenanceLimits;
    x.coreInfusionInfo=coreInfusionInfo;
    x.infuseEquipmentCore=infuseEquipmentCore;
    x.isDismantleTarget=isDismantleTarget;
    x.dismantleBlockReason=dismantleBlockReason;
    x.dismantleYieldText=dismantleYieldText;
    x.dismantleStashEquipment=dismantleStashEquipment;
    x.EXTRA_RECIPES=EXTRA_RECIPES;
    x.facilities=FACILITIES;

    if(window.EFRContentExpansion){
      window.EFRContentExpansion.__recipes=EXTRA_RECIPES;
      window.EFRContentExpansion.__isResearched=isResearched;
      window.EFRContentExpansion.__isResearchAvailable=isResearchAvailable;
    }

    G().baseStorageCapacity=storageCapacity;
    G().renderBase?.();
    return true;
  }
  if(!init())setTimeout(init,0);
})();
