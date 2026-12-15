/* EFR unified gameplay expansion: combat, cover, AI, VFX, audio, world density. */
(() => {
  "use strict";
  const A = () => window.EFRGame;
  const C = window.EFRCombat = {
    particles: [], trails: [], projectiles: [], impacts: [], texts: [],
    aim: {accuracy:1, moveSpeed:0, moveInput:0, spreadState:0, weaponName:null},
    audio: null, audioReady: false, populatedSeed: null, lastShot: 0,
    reloadState: null,
    // 段階4: 攻撃入力エッジと射撃ゲート（efr_weapon_class.js の純粋部品）。
    // タッチ/パッド/キーボードは attackPress/attackRelease に集約する。
    attackInput: null,
    fireGate: null,
    pumpRemaining: 0,
    pumpSoundStage: 0,
    // 段階5: チャージ状態と、クールダウン待ちの解放済み射撃。
    charge: null,
    chargePending: null,
    weapons: [
      ["ハンドガン",28,250,.32,12,"9mm",1.4,70,2,0],
      ["SMG",18,260,.11,30,"9mm",2.8,90,3,0],
      ["ショットガン",52,190,.8,6,"12ゲージ",4.2,80,3,0],
      ["アサルトライフル",24,300,.14,30,"5.56mm",3.6,100,3,0],
      ["マークスマンライフル",48,420,.55,10,"7.62mm",4.4,110,3,0],
      ["スナイパーライフル",95,650,1.15,5,"7.62mm",6.2,115,3,0],
      ["ボルトアクション",125,720,1.45,4,"7.62mm",6.8,120,3,0],
      ["バット",34,48,.58,0,null,2.2,80,2,10],
      ["ハンマー",42,42,.72,0,null,2.8,75,2,18],
      ["手斧",46,45,.64,0,null,2.5,70,2,20],
      ["マチェット",38,52,.42,0,null,2,85,2,12],
      ["ショートソード",26,46,.3,0,null,1.2,70,1,8],
      ["ロングソード",42,54,.5,0,null,2.2,90,2,12],
      ["Glock 26",22,240,0.3,8,"9mm",1.1,65,1,0],
      ["M1911",26,230,0.36,7,"9mm",1.3,60,1,0],
      ["デザートイーグル",36,260,0.38,10,"9mm",1.7,80,2,0],
      ["コルト・パイソン",44,270,0.5,6,"9mm",1.6,85,2,2],
      ["CZ 75",32,290,0.34,12,"9mm",1.5,85,2,0],
      ["Glock 18",20,245,0.16,18,"9mm",1.5,75,2,0],
      ["MAC-10",15,250,0.09,24,"9mm",2.2,85,2,0],
      ["トンプソン",16,240,0.11,32,"9mm",3,80,3,0],
      ["UMP45",21,270,0.1,36,"9mm",3.2,95,3,0],
      ["MP5SD",17,255,0.1,28,"9mm",2.6,90,3,0],
      ["MP5",19,285,0.12,26,"9mm",2.9,95,3,0],
      ["ベクター",23,275,0.1,34,"9mm",3.1,105,3,0],
      ["モスバーグ 500",46,175,0.75,4,"12ゲージ",3.6,75,3,6],
      ["M870",54,205,0.85,5,"12ゲージ",4,85,3,5],
      ["Saiga-12",55,195,0.85,8,"12ゲージ",4.6,85,3,6],
      ["AA-12",48,185,0.45,7,"12ゲージ",4.4,85,3,4],
      ["ベネリ M4",58,210,0.9,5,"12ゲージ",4.3,90,3,6],
      ["SPAS-12",60,200,0.8,7,"12ゲージ",4.5,100,3,6],
      ["AKS-74U",21,290,0.12,24,"5.56mm",3.2,95,3,0],
      ["AK-47",22,280,0.15,30,"5.56mm",3.8,85,3,0],
      ["SCAR-H",27,315,0.15,34,"5.56mm",3.9,105,3,0],
      ["HK416",26,340,0.16,26,"5.56mm",3.8,105,3,0],
      ["AS Val",23,295,0.13,28,"5.56mm",3.7,100,3,0],
      ["M16",25,305,0.18,30,"5.56mm",3.7,100,3,0],
      ["M4A1",29,320,0.13,32,"5.56mm",3.9,115,3,0],
      ["SR-25",42,400,0.5,8,"7.62mm",4,105,3,0],
      ["M14",46,430,0.55,9,"7.62mm",4.2,100,3,0],
      ["Mk 14 EBR",54,440,0.6,12,"7.62mm",4.8,115,3,0],
      ["PSG-1",52,470,0.58,10,"7.62mm",4.5,115,3,0],
      ["SVD",56,450,0.52,14,"7.62mm",4.7,120,3,0],
      ["M24",82,620,1.05,4,"7.62mm",5.6,110,3,0],
      ["VSS",88,640,1.15,5,"7.62mm",6.3,115,3,0],
      ["AWP",108,690,1.25,6,"7.62mm",6.8,120,3,0],
      ["M200",102,710,1.2,5,"7.62mm",6.4,120,3,0],
      ["バレットM82",130,740,1.5,3,"7.62mm",7.6,125,3,0],
      ["M700",110,700,1.35,3,"7.62mm",6.2,115,3,0],
      ["ウィンチェスター M70",118,730,1.45,4,"7.62mm",6.6,115,3,0],
      ["Kar98k",105,690,1.55,5,"7.62mm",6.9,105,3,0],
      ["モシン・ナガン",140,760,1.6,5,"7.62mm",7.4,125,3,0],
      ["M40",132,780,1.5,4,"7.62mm",7,125,3,0],
      ["FNX-45",30,250,.34,15,".45ACP",1.5,85,2,0],
      ["KRISS Vector.45",24,275,.10,25,".45ACP",3.0,100,3,0],
      ["AR-10",52,460,.55,10,".308",4.6,110,3,0],
      ["レミントン700",115,720,1.35,4,".308",6.4,115,3,0],
      ["ベネリ M3 スラッグ",62,210,.9,5,"12ゲージ・スラッグ",4.4,90,3,6],
      ["M870 バックショット",54,205,.85,5,"12ゲージ・バックショット",4.0,85,3,5],
    ],
    ammo: [["9mm",.25],["12ゲージ",.55],["5.56mm",.3],["7.62mm",.4],[".45ACP",.2],[".308",.55],["12ゲージ・スラッグ",.7],["12ゲージ・バックショット",.65],["ボルト",.4]],
    materials: [
      // 基礎素材 15
      "鉄くず","木材","布","革","ボルト","ネジ","電子部品",
      "バッテリー","ケーブル","ガラス","プラスチック","医療素材",
      "火薬","接着剤","高品質金属",

      // 追加素材 32
      "銅線","アルミ片","ゴム片","金属板","金属パイプ","歯車",
      "スプリング","軸受","モーター","精密部品","センサー",
      "光学部品","マイクロチップ","半導体","トランジスタ","ヒューズ",
      "電池セル","絶縁材","コネクタ","レンズ","研磨材","化学薬品",
      "試薬","サンプル容器","滅菌ガーゼ","医療テープ","樹脂","繊維",
      "強化布","合成皮革","木材接着剤","工具鋼",

      // 栽培用の種（各種を個別にスタック）
      "小麦の種","ニンジンの種","ジャガイモの種",
      "トマトの種","トウモロコシの種",
      "イチゴの種","キャベツの種","メロンの種",
      "ブルーベリーの種","カボチャの種","ナスの種",
      "クランベリーの種",
      "ブルージャズの種",
      "カリフラワーの種",
      "コーヒーの種",
      "ニンニクの種",
      "サヤエンドウの種",
      "ケールの種",
      "パースニップの種",
      "ルバーブの種",
      "チューリップの種",
      "玄米の種",
      "ホップの種",
      "トウガラシの種",
      "ポピーの種",
      "ラディッシュの種",
      "赤キャベツの種",
      "スターフルーツの種",
      "サマースパングルの種",
      "サマースクワッシュの種",
      "ヒマワリの種",
      "アマランサスの種",
      "アーティチョークの種",
      "ビーツの種",
      "チンゲンサイの種",
      "ブロッコリーの種",
      "フェアリーローズの種",
      "ブドウの種",
      "サツマイモの種",
      "パウダーメロンの種",
      "古代の種",
      "サボテンの種",
      "パイナップルの種",
      "スイートジェムベリーの種",
      "タロイモの根の種",
      "茶の種",
      "大根の種",
      "白菜の種",
      "ほうれん草の種",
      "ネギの種",
      "卵",
      "牛乳",
      "チーズ",
      "マヨネーズ",
      "砂糖",
      "油",
      "酢",
      "メープルシロップ",
      "ショウガ",
      "ココナッツ",
      "魚",
      // 釣りで得る魚種（通常Lootには出ない。materialLootPoolで除外）
      "コイ","フナ","アユ","ブラックバス","ヤマメ","ウナギ","ナマズ","ニジマス","黄金魚",
      "貝",
      "キノコ",
      "山菜",
      "海藻",
      "木の実",
      "スモモ",
      // 旧セーブ移行用。通常ドロップには使わない
      "野菜の種",
      // 庭木用苗木はレア度3の通常環境素材候補
      "木の苗",

      // 加工・中間素材 3
      "加工金属","回路基板","医療キット素材",

      // 畑の製粉物（製粉機でのみ生産。通常Lootには出ない）
      "小麦粉","コーンミール",

      // 汚染区域限定素材（通常Lootには出ない。変異敵と巣からのみ）
      "変異核",

      // 夜間限定素材（通常Lootには出ない。夜の探索で倒した敵からのみ）
      "夜光石",

      // 追加素材 第2弾：金属・鉱石系 28
      "鉄鉱石","銅鉱石","石炭","粘土","石材","砂利",
      "石灰石","砂鉄","錫鉱石","亜鉛鉱石","鉛鉱石","硫黄",
      "硝石","黒曜石","銅板","鉛板","銀鉱石","金鉱石",
      "チタン鉱石","タングステン鉱石","ニッケル鉱石","コバルト鉱石","ボーキサイト","石英",
      "錫材","銀材","金材","プラチナ材",
      // 追加素材 第2弾：木材系 14
      "松材","杉材","竹材","樹皮","木炭","檜材",
      "樫材","桐材","桜材","籐材","コルク","麻縄",
      "黒檀材","紫檀材",
      // 追加素材 第2弾：革・布・繊維系 20
      "綿布","麻布","羊毛","フェルト","毛皮","牛革",
      "豚革","鹿革","絹布","帆布","デニム布","ナイロン布",
      "防水布","獣皮","蛇革","ワニ革","ケブラー繊維","カーボン繊維",
      "迷彩布","断熱布",
      // 追加素材 第2弾：電子・電気系 22
      "磁石","抵抗器","コンデンサ","リード線","ダイオード","リレー",
      "スイッチ","ソケット","アンテナ","スピーカー","マイクロフォン","LEDランプ",
      "基板材","ネオジム磁石","シリコンウェハ","光ファイバー","ディスプレイ","カメラモジュール",
      "GPSモジュール","通信モジュール","ジャイロセンサー","サーボモーター",
      // 追加素材 第2弾：化学系 18
      "工業用塩","ワックス","乾燥剤","エタノール","アセトン","潤滑油",
      "グリース","染料","顔料","活性炭","防錆剤","切削油",
      "硫酸","塩酸","過酸化水素","触媒","冷媒","硬化剤",
      // 追加素材 第2弾：医療系 14
      "包帯","ゴム手袋","消毒液","縫合糸","注射針","輸液チューブ",
      "酸素マスク","防護フィルタ","ラテックス","シリコーン","血清","培養液",
      "保存液","ビタミン原末",
      // 追加素材 第2弾：調味・食品系 10
      "調味塩","胡椒","酵母","だし素材","醤油","味噌",
      "料理酒","みりん","香辛料","干し椎茸",
      // 追加素材 第2弾：宝石・貴金属系 10
      "水晶","アメジスト","琥珀","真珠","翡翠","ルビー",
      "サファイア","エメラルド","ダイヤモンド","プラチナ塊",
      // 追加素材 第2弾：汎用部品系 18
      "釘","鋲","ロープ","ワイヤー","チェーン","ヒンジ",
      "取っ手","滑車","リベット","キャスター","ベルト材","ホース",
      "パッキン","フィルター","ガスケット","圧力計","油圧シリンダー","空圧バルブ"
    ],

    materialRarities: Object.freeze({
      // ★1 コモン
      "鉄くず":1,
      "木材":1,
      "小麦の種":1,
      "ニンジンの種":1,
      "ジャガイモの種":1,
      "トマトの種":1,
      "トウモロコシの種":1,
      "イチゴの種":1,
      "キャベツの種":1,
      "メロンの種":1,
      "ブルーベリーの種":1,
      "カボチャの種":1,
      "ナスの種":1,
      "クランベリーの種":1,
      "ブルージャズの種":1,
      "カリフラワーの種":1,
      "コーヒーの種":1,
      "ニンニクの種":1,
      "サヤエンドウの種":1,
      "ケールの種":1,
      "パースニップの種":1,
      "ルバーブの種":1,
      "チューリップの種":1,
      "玄米の種":1,
      "ホップの種":1,
      "トウガラシの種":1,
      "ポピーの種":1,
      "ラディッシュの種":1,
      "赤キャベツの種":1,
      "スターフルーツの種":1,
      "サマースパングルの種":1,
      "サマースクワッシュの種":1,
      "ヒマワリの種":1,
      "アマランサスの種":1,
      "アーティチョークの種":1,
      "ビーツの種":1,
      "チンゲンサイの種":1,
      "ブロッコリーの種":1,
      "フェアリーローズの種":1,
      "ブドウの種":1,
      "サツマイモの種":1,
      "パウダーメロンの種":1,
      "古代の種":1,
      "サボテンの種":1,
      "パイナップルの種":1,
      "スイートジェムベリーの種":1,
      "タロイモの根の種":1,
      "茶の種":1,
      "大根の種":1,
      "白菜の種":1,
      "ほうれん草の種":1,
      "ネギの種":1,
      "卵":1,
      "牛乳":1,
      "チーズ":2,
      "マヨネーズ":2,
      "砂糖":1,
      "油":1,
      "酢":2,
      "メープルシロップ":2,
      "ショウガ":2,
      "ココナッツ":2,
      "魚":2,
      "コイ":1,
      "フナ":1,
      "アユ":2,
      "ブラックバス":2,
      "ヤマメ":3,
      "ウナギ":3,
      "ナマズ":3,
      "ニジマス":3,
      "黄金魚":5,
      "ミミズ":1,
      "練り餌":1,
      "貝":2,
      "キノコ":1,
      "山菜":1,
      "海藻":1,
      "木の実":1,
      "スモモ":2,
      "野菜の種":1,
      "布":1,
      "ボルト":1,
      "ネジ":1,
      "プラスチック":1,
      "ガラス":1,
      "銅線":1,
      "アルミ片":1,
      "ゴム片":1,
      "ケーブル":1,
      "絶縁材":1,
      "繊維":1,
      "サンプル容器":1,
      "滅菌ガーゼ":1,
      "医療テープ":1,
      "樹脂":1,
      "木材接着剤":1,
      "スプリング":1,
      "ヒューズ":1,

      // ★2 アンコモン
      "革":2,
      "電子部品":2,
      "バッテリー":2,
      "医療素材":2,
      "接着剤":2,
      "金属板":2,
      "金属パイプ":2,
      "歯車":2,
      "軸受":2,
      "モーター":2,
      "精密部品":2,
      "電池セル":2,
      "コネクタ":2,
      "化学薬品":2,

      // ★3 レア
      "火薬":3,
      "木の苗":3,
      "高品質金属":3,
      "センサー":3,
      "光学部品":3,
      "マイクロチップ":3,
      "半導体":3,
      "トランジスタ":3,
      "レンズ":3,
      "研磨材":3,

      // ★4 エピック
      "試薬":4,
      "強化布":4,
      "合成皮革":4,
      "工具鋼":4,
      "加工金属":4,

      // ★5 レジェンダリー
      "回路基板":5,
      "医療キット素材":5,
      "変異核":5,
      "夜光石":3,

      // 追加中間素材
      "絶縁配線":3,
      "金属部品":3,
      "精密機械部品":4,
      "駆動ユニット":4,
      "電子制御部品":4,
      "センサーユニット":4,
      "光学ユニット":5,
      "高性能電池":4,
      "化学試薬セット":5,
      "医療繊維素材":3,
      "合成補強材":4,
      "強化素材":5,

      // 追加素材 第2弾
      "鉄鉱石":1,"銅鉱石":1,"石炭":1,"粘土":1,"石材":1,"砂利":1,
      "石灰石":1,"砂鉄":1,"松材":1,"杉材":1,"竹材":1,"樹皮":1,
      "木炭":1,"綿布":1,"麻布":1,"羊毛":1,"フェルト":1,"毛皮":1,
      "磁石":1,"抵抗器":1,"コンデンサ":1,"リード線":1,"工業用塩":1,"ワックス":1,
      "乾燥剤":1,"包帯":1,"ゴム手袋":1,"消毒液":1,"調味塩":1,"胡椒":1,
      "酵母":1,"だし素材":1,"釘":1,"鋲":1,"ロープ":1,"ワイヤー":1,
      "チェーン":1,"ヒンジ":1,"取っ手":1,"滑車":1,
      "錫鉱石":2,"亜鉛鉱石":2,"鉛鉱石":2,"硫黄":2,"硝石":2,"黒曜石":2,
      "銅板":2,"鉛板":2,"檜材":2,"樫材":2,"桐材":2,"桜材":2,
      "籐材":2,"コルク":2,"麻縄":2,"牛革":2,"豚革":2,"鹿革":2,
      "絹布":2,"帆布":2,"デニム布":2,"ナイロン布":2,"防水布":2,"獣皮":2,
      "ダイオード":2,"リレー":2,"スイッチ":2,"ソケット":2,"アンテナ":2,"スピーカー":2,
      "マイクロフォン":2,"LEDランプ":2,"基板材":2,"エタノール":2,"アセトン":2,"潤滑油":2,
      "グリース":2,"染料":2,"顔料":2,"活性炭":2,"防錆剤":2,"切削油":2,
      "縫合糸":2,"注射針":2,"輸液チューブ":2,"酸素マスク":2,"防護フィルタ":2,"ラテックス":2,
      "シリコーン":2,"醤油":2,"味噌":2,"料理酒":2,"みりん":2,"香辛料":2,
      "干し椎茸":2,"リベット":2,"キャスター":2,"ベルト材":2,"ホース":2,"パッキン":2,
      "フィルター":2,"ガスケット":2,"圧力計":2,
      "銀鉱石":3,"金鉱石":3,"チタン鉱石":3,"タングステン鉱石":3,"ニッケル鉱石":3,"コバルト鉱石":3,
      "ボーキサイト":3,"石英":3,"錫材":3,"銀材":3,"黒檀材":3,"紫檀材":3,
      "蛇革":3,"ワニ革":3,"ケブラー繊維":3,"カーボン繊維":3,"迷彩布":3,"断熱布":3,
      "ネオジム磁石":3,"シリコンウェハ":3,"光ファイバー":3,"ディスプレイ":3,"カメラモジュール":3,"GPSモジュール":3,
      "通信モジュール":3,"ジャイロセンサー":3,"サーボモーター":3,"硫酸":3,"塩酸":3,"過酸化水素":3,
      "触媒":3,"冷媒":3,"硬化剤":3,"血清":3,"培養液":3,"保存液":3,
      "ビタミン原末":3,"水晶":3,"アメジスト":3,"琥珀":3,"真珠":3,"油圧シリンダー":3,
      "空圧バルブ":3,
      "金材":4,"プラチナ材":4,"翡翠":4,"ルビー":4,"サファイア":4,"エメラルド":4,
      "ダイヤモンド":5,"プラチナ塊":5,
      // 追加中間素材 第2弾
      "金属メッシュ":2,"収納ポーチ":2,"応急処置素材":2,"集成材":2,"木製グリップ":2,
      "鋼材":3,"真鍮材":3,"青銅材":3,"ニッケル合金材":3,"金属フレーム":3,"金属ケース":3,
      "バネ鋼材":3,"音響ユニット":3,"記録ユニット":3,"照明ユニット":3,"皮革シート":3,"補強ベルト":3,
      "断熱シート":3,"防水シート":3,"補強ストラップ":3,"特殊接着剤":3,"硬化樹脂材":3,"潤滑剤":3,
      "防錆コーティング":3,"冷却ジェル":3,"絶縁コーティング":3,"縫合セット":3,"滅菌パック":3,"合板材":3,
      "木製フレーム":3,"木工部品":3,
      "ステンレス鋼":4,"チタン合金材":4,"タングステン鋼材":4,"装甲板":4,"ソーラーパネル":4,"長尺フレーム":4,"制御基板":4,"電源ユニット":4,
      "統合センサー":4,"サーボユニット":4,"防弾布材":4,"複合繊維材":4,"爆薬素材":4,"導電ペースト":4,
      "輸液セット":4,"防護スーツ素材":4,"培養キット":4,"強化木材":4,
      "通信ユニット":5,"映像ユニット":5,"演算ユニット":5
    }),

    get materialRarityWeights(){
      return (
        window.EFRBaseParts?.rarityWeights?.() ||
        {
          1:70,
          2:20,
          3:7,
          4:2.5,
          5:.5
        }
      );
    },

    intermediateMaterials: Object.freeze([
      "絶縁配線",
      "金属部品",
      "精密機械部品",
      "駆動ユニット",
      "電子制御部品",
      "センサーユニット",
      "光学ユニット",
      "高性能電池",
      "化学試薬セット",
      "医療繊維素材",
      "合成補強材",
      "強化素材",
      "鋼材","真鍮材","青銅材","ステンレス鋼","チタン合金材","タングステン鋼材",
      "ニッケル合金材","装甲板","金属フレーム","金属メッシュ","金属ケース","バネ鋼材","ソーラーパネル","長尺フレーム",
      "制御基板","電源ユニット","通信ユニット","映像ユニット","音響ユニット","統合センサー",
      "サーボユニット","演算ユニット","記録ユニット","照明ユニット","皮革シート","補強ベルト",
      "防弾布材","断熱シート","防水シート","収納ポーチ","補強ストラップ","複合繊維材",
      "特殊接着剤","硬化樹脂材","潤滑剤","防錆コーティング","爆薬素材","冷却ジェル",
      "導電ペースト","絶縁コーティング","縫合セット","輸液セット","防護スーツ素材","滅菌パック",
      "応急処置素材","培養キット","集成材","合板材","木製フレーム","木製グリップ",
      "強化木材","木工部品",
      "堆肥（小麦）","堆肥（ニンジン）","堆肥（ジャガイモ）",
      "堆肥（トマト）","堆肥（トウモロコシ）","堆肥（イチゴ）",
      "堆肥（キャベツ）","堆肥（メロン）","堆肥（ブルーベリー）",
      "堆肥（カボチャ）","堆肥（ナス）","堆肥（クランベリー）",
      "堆肥（ブルージャズ）",
      "堆肥（カリフラワー）",
      "堆肥（コーヒー豆）",
      "堆肥（ニンニク）",
      "堆肥（サヤエンドウ）",
      "堆肥（ケール）",
      "堆肥（パースニップ）",
      "堆肥（ルバーブ）",
      "堆肥（チューリップ）",
      "堆肥（玄米）",
      "堆肥（ホップ）",
      "堆肥（トウガラシ）",
      "堆肥（ポピー）",
      "堆肥（ラディッシュ）",
      "堆肥（赤キャベツ）",
      "堆肥（スターフルーツ）",
      "堆肥（サマースパングル）",
      "堆肥（サマースクワッシュ）",
      "堆肥（ヒマワリ）",
      "堆肥（アマランサス）",
      "堆肥（アーティチョーク）",
      "堆肥（ビーツ）",
      "堆肥（チンゲンサイ）",
      "堆肥（ブロッコリー）",
      "堆肥（フェアリーローズ）",
      "堆肥（ブドウ）",
      "堆肥（サツマイモ）",
      "堆肥（パウダーメロン）",
      "堆肥（古代のフルーツ）",
      "堆肥（サボテンフルーツ）",
      "堆肥（パイナップル）",
      "堆肥（スイートジェムベリー）",
      "堆肥（タロイモの根）",
      "堆肥（茶葉）",
      "堆肥（大根）",
      "堆肥（白菜）",
      "堆肥（ほうれん草）",
      "堆肥（ネギ）",
      "成長肥料","品質肥料"
    ]),

    materialLootPool(){
      // 食用作物の種は通常の環境素材Loot抽選から除外し、通常コンテナの食料カテゴリだけで抽選する。木の苗は通常素材Lootの低確率候補。
      const gardenSeeds=new Set([
        "小麦の種","ニンジンの種","ジャガイモの種",
        "トマトの種","トウモロコシの種",
        "イチゴの種","キャベツの種","メロンの種",
        "ブルーベリーの種","カボチャの種","ナスの種",
        "クランベリーの種",
        "ブルージャズの種",
        "カリフラワーの種",
        "コーヒーの種",
        "ニンニクの種",
        "サヤエンドウの種",
        "ケールの種",
        "パースニップの種",
        "ルバーブの種",
        "チューリップの種",
        "玄米の種",
        "ホップの種",
        "トウガラシの種",
        "ポピーの種",
        "ラディッシュの種",
        "赤キャベツの種",
        "スターフルーツの種",
        "サマースパングルの種",
        "サマースクワッシュの種",
        "ヒマワリの種",
        "アマランサスの種",
        "アーティチョークの種",
        "ビーツの種",
        "チンゲンサイの種",
        "ブロッコリーの種",
        "フェアリーローズの種",
        "ブドウの種",
        "サツマイモの種",
        "パウダーメロンの種",
        "古代の種",
        "サボテンの種",
        "パイナップルの種",
        "スイートジェムベリーの種",
        "タロイモの根の種",
        "茶の種",
        "大根の種",
        "白菜の種",
        "ほうれん草の種",
        "ネギの種",
        "野菜の種"
      ]);
      const farmCraftOnly=new Set([
        "堆肥（小麦）","堆肥（ニンジン）","堆肥（ジャガイモ）",
        "堆肥（トマト）","堆肥（トウモロコシ）","堆肥（イチゴ）",
        "堆肥（キャベツ）","堆肥（メロン）","堆肥（ブルーベリー）",
        "堆肥（カボチャ）","堆肥（ナス）","堆肥（クランベリー）",
        "堆肥（ブルージャズ）",
        "堆肥（カリフラワー）",
        "堆肥（コーヒー豆）",
        "堆肥（ニンニク）",
        "堆肥（サヤエンドウ）",
        "堆肥（ケール）",
        "堆肥（パースニップ）",
        "堆肥（ルバーブ）",
        "堆肥（チューリップ）",
        "堆肥（玄米）",
        "堆肥（ホップ）",
        "堆肥（トウガラシ）",
        "堆肥（ポピー）",
        "堆肥（ラディッシュ）",
        "堆肥（赤キャベツ）",
        "堆肥（スターフルーツ）",
        "堆肥（サマースパングル）",
        "堆肥（サマースクワッシュ）",
        "堆肥（ヒマワリ）",
        "堆肥（アマランサス）",
        "堆肥（アーティチョーク）",
        "堆肥（ビーツ）",
        "堆肥（チンゲンサイ）",
        "堆肥（ブロッコリー）",
        "堆肥（フェアリーローズ）",
        "堆肥（ブドウ）",
        "堆肥（サツマイモ）",
        "堆肥（パウダーメロン）",
        "堆肥（古代のフルーツ）",
        "堆肥（サボテンフルーツ）",
        "堆肥（パイナップル）",
        "堆肥（スイートジェムベリー）",
        "堆肥（タロイモの根）",
        "堆肥（茶葉）",
        "堆肥（大根）",
        "堆肥（白菜）",
        "堆肥（ほうれん草）",
        "堆肥（ネギ）",
        "成長肥料","品質肥料","小麦粉","コーンミール","変異核","夜光石",
        // 釣り専用素材は通常Lootに出さない
        "コイ","フナ","アユ","ブラックバス","ヤマメ","ウナギ","ナマズ","ニジマス","黄金魚"
      ]);
      return [
        ...(this.materials||[]).filter(name=>!gardenSeeds.has(name) && !farmCraftOnly.has(name)),
        ...(this.intermediateMaterials||[]).filter(name=>!farmCraftOnly.has(name))
      ];
    },

    materialRarity(name){
      return Math.min(
        5,
        Math.max(
          1,
          Number(this.materialRarities?.[name]||1)
        )
      );
    },

    materialProfiles: {
      "工場":["鉄くず","ボルト","ネジ","金属板","金属パイプ","歯車","スプリング","軸受","モーター","工具鋼","アルミ片","ゴム片","研磨材","精密部品","樹脂","高品質金属","金属部品","精密機械部品","駆動ユニット","合成補強材","加工金属","鉄鉱石","銅鉱石","石炭","砂鉄","錫鉱石","亜鉛鉱石","鉛鉱石","ボーキサイト","銅板","鉛板","錫材","釘","鋲","ワイヤー","チェーン","ヒンジ","取っ手","滑車","リベット","磁石","工業用塩","鋼材","真鍮材","青銅材","ステンレス鋼","ニッケル合金材","金属フレーム","金属メッシュ","金属ケース","バネ鋼材","特殊接着剤"],
      "整備室":["鉄くず","ボルト","ネジ","金属板","金属パイプ","歯車","スプリング","軸受","モーター","工具鋼","ケーブル","バッテリー","研磨材","金属部品","砂鉄","鉄鉱石","石炭","釘","ワイヤー","ヒンジ","取っ手","滑車","キャスター","ベルト材","ホース","パッキン","圧力計","潤滑油","グリース","切削油","鋼材","金属メッシュ","潤滑剤","防錆コーティング"],
      "格納庫":["金属板","金属パイプ","ボルト","ネジ","アルミ片","ゴム片","工具鋼","バッテリー","ケーブル","モーター","火薬","高品質金属","電池セル","駆動ユニット","高性能電池","加工金属","鉄鉱石","銅鉱石","石炭","粘土","石材","砂利","石灰石","黒曜石","チェーン","キャスター","油圧シリンダー","空圧バルブ","装甲板","金属フレーム","チタン合金材","タングステン鋼材","爆薬素材","ソーラーパネル","長尺フレーム"],
      "研究棟":["電子部品","バッテリー","ケーブル","ガラス","プラスチック","センサー","光学部品","マイクロチップ","半導体","トランジスタ","ヒューズ","コネクタ","レンズ","化学薬品","試薬","サンプル容器","回路基板","銅線","精密部品","絶縁材","電池セル","電子制御部品","センサーユニット","光学ユニット","高性能電池","化学試薬セット","抵抗器","コンデンサ","リード線","ダイオード","リレー","スイッチ","ソケット","アンテナ","スピーカー","マイクロフォン","LEDランプ","基板材","ネオジム磁石","シリコンウェハ","光ファイバー","ディスプレイ","カメラモジュール","GPSモジュール","通信モジュール","ジャイロセンサー","サーボモーター","硫酸","塩酸","過酸化水素","触媒","冷媒","硬化剤","石英","水晶","制御基板","電源ユニット","通信ユニット","映像ユニット","音響ユニット","統合センサー","サーボユニット","演算ユニット","記録ユニット","照明ユニット","導電ペースト","絶縁コーティング","硬化樹脂材","培養液","血清","保存液","ソーラーパネル"],
      "診療所":["布","医療素材","プラスチック","ガラス","滅菌ガーゼ","医療テープ","ゴム片","繊維","強化布","化学薬品","サンプル容器","医療キット素材","医療繊維素材","合成補強材","化学試薬セット","包帯","ゴム手袋","消毒液","縫合糸","注射針","輸液チューブ","酸素マスク","防護フィルタ","ラテックス","シリコーン","血清","培養液","保存液","ビタミン原末","エタノール","縫合セット","輸液セット","防護スーツ素材","滅菌パック","応急処置素材","培養キット","冷却ジェル"],
      "倉庫":["鉄くず","木材","布","革","ボルト","ネジ","プラスチック","ガラス","ケーブル","接着剤","アルミ片","ゴム片","樹脂","木材接着剤","松材","杉材","竹材","樹皮","木炭","檜材","樫材","桐材","桜材","籐材","コルク","麻縄","綿布","麻布","羊毛","フェルト","毛皮","ロープ","石材","粘土","集成材","合板材","収納ポーチ","木製フレーム","木製グリップ","木工部品"],
      "民家":["木材","布","革","プラスチック","ガラス","ケーブル","バッテリー","接着剤","繊維","合成皮革","木の苗","木材接着剤","松材","杉材","竹材","樹皮","檜材","樫材","桐材","桜材","籐材","コルク","綿布","麻布","羊毛","フェルト","毛皮","牛革","豚革","鹿革","絹布","帆布","デニム布","防水布","獣皮","調味塩","胡椒","酵母","だし素材","醤油","味噌","料理酒","みりん","香辛料","干し椎茸"],
      "住宅":["木材","布","革","プラスチック","ガラス","ケーブル","バッテリー","接着剤","繊維","合成皮革","木の苗","松材","杉材","竹材","樹皮","桐材","桜材","コルク","綿布","麻布","羊毛","フェルト","牛革","絹布","帆布","デニム布","調味塩","胡椒","だし素材","醤油","味噌","香辛料"],
      "事務所":["プラスチック","ケーブル","バッテリー","電子部品","ガラス","接着剤","銅線","絶縁配線","抵抗器","コンデンサ","スイッチ","ソケット","アンテナ","LEDランプ","基板材","ディスプレイ","水晶","アメジスト","真珠","記録ユニット","照明ユニット"],
      "施設":["鉄くず","プラスチック","ガラス","ケーブル","電子部品","バッテリー","布","化学薬品","火薬","鉄鉱石","銅鉱石","石炭","砂鉄","錫鉱石","亜鉛鉱石","鉛鉱石","硝石","硫黄","黒曜石","石英","銀鉱石","金鉱石","チタン鉱石","タングステン鉱石","ニッケル鉱石","コバルト鉱石","ボーキサイト","工業用塩","ワックス","乾燥剤","エタノール","アセトン"],
      "店舗":["プラスチック","ガラス","布","繊維","接着剤","木材","アルミ片","ゴム片","樹脂","木材接着剤","黒檀材","紫檀材","蛇革","ワニ革","ケブラー繊維","カーボン繊維","迷彩布","断熱布","水晶","アメジスト","琥珀","真珠","翡翠","ルビー","サファイア","エメラルド","ダイヤモンド","プラチナ塊","銀材","金材","プラチナ材","調味塩","胡椒","酵母","だし素材","醤油","味噌","料理酒","みりん","香辛料","干し椎茸","皮革シート","防弾布材","複合繊維材","補強ベルト","断熱シート","防水シート","補強ストラップ","強化木材"],
      "管理棟":["電子部品","ケーブル","バッテリー","プラスチック","ガラス","ボルト","ネジ","銅線","絶縁材","絶縁配線","抵抗器","コンデンサ","リレー","スイッチ","ソケット","アンテナ","スピーカー","マイクロフォン","LEDランプ","基板材","磁石","ディスプレイ","GPSモジュール","通信モジュール","水晶","真珠","制御基板","電源ユニット","記録ユニット"]
    },
    // 通常敵6種。key は編成の重み付け（pickEnemyType）用。
    // swing* は近接の予告振り（game.js updateEnemySwing）: windup=予告秒、
    // arc=扇の全角(rad)、range=届く距離、cooldown=振り後の硬直秒。
    // patrol* は未警戒時の巡回: radius=出現点からの徘徊半径、
    // speedRatio=追跡速度に対する巡回速度の比。
    // strafe* は遠距離の横移動: distance=1回の横移動量(px)、
    // cooldown=次に横移動できるまでの秒。
    enemyTypes: [
      {key:"unarmed",role:"melee",name:"非武装の略奪者",hp:32,speed:44,range:42,damage:0,contactDamage:4,aimTime:0,aimSpread:0,swingWindup:.45,swingArc:1.40,swingRange:52,swingCooldown:.55,patrolRadius:90,patrolSpeedRatio:.50},
      {key:"melee",role:"melee",name:"略奪者",hp:80,speed:68,range:42,damage:10,contactDamage:10,aimTime:0,aimSpread:0,swingWindup:.38,swingArc:1.57,swingRange:56,swingCooldown:.50,patrolRadius:110,patrolSpeedRatio:.50},
      {key:"rifle",role:"rifle",name:"武装兵",hp:90,speed:42,range:300,damage:8,contactDamage:10,aimTime:.55,aimSpread:.045,patrolRadius:70,patrolSpeedRatio:.45,strafeDistance:46,strafeCooldown:2.6},
      {key:"sniper",role:"sniper",name:"狙撃兵",hp:70,speed:30,range:600,damage:24,contactDamage:10,aimTime:1.15,aimSpread:.012,patrolRadius:55,patrolSpeedRatio:.40,strafeDistance:38,strafeCooldown:3.2},
      {key:"scout",role:"scout",name:"偵察兵",hp:55,speed:78,range:220,damage:6,contactDamage:10,aimTime:.25,aimSpread:.085,patrolRadius:140,patrolSpeedRatio:.55,strafeDistance:58,strafeCooldown:1.8},
      {key:"caster",role:"caster",name:"魔法使い",hp:60,speed:38,range:330,damage:14,contactDamage:6,aimTime:1.1,aimSpread:.03,patrolRadius:65,patrolSpeedRatio:.45,strafeDistance:42,strafeCooldown:2.8}
    ]
  };
  const item = (name,kind,extra={}) => ({name,kind,slots:1,weight:1,...extra});
  // 散弾数（pellets）は武器クラス表が正本。
  const weapon = name => {
    const v=C.weapons.find(x=>x[0]===name);
    if(!v)return null;

    const result=item(
      v[0],
      v[5]?"firearm":"weapon",
      {
        damage:v[1],
        baseDamage:v[1],
        weaponLevel:1,
        rarity:
          window.EFRBaseParts?.randomRarity?.() || 1,
        range:v[2],
        cooldown:v[3],
        magSize:v[4],
        ammoType:v[5],
        weight:v[6],
        durability:v[7],
        maxDurability:v[7],
        slots:v[8]||1,
        knockback:v[9]||0,
        ammo:0,
        mods:[],
        ...(window.EFRWeaponClass?.weaponClassInfo?.(v[0])?.pellets>1
          ? {pellets:window.EFRWeaponClass.weaponClassInfo(v[0]).pellets}
          : {})
      }
    );

    window.EFRBaseParts?.populateRandomMods?.(
      result,
      Math.random
    );

    // 装備オプション: 武器（近接・銃器）にレア度に応じた個数を付与
    window.EFREquipmentOptions?.ensureOptions?.(result);

    return result;
  };
  function rand(a,b){return a+Math.random()*(b-a)}
  function clamp(v,a,b){return Math.max(a,Math.min(b,v))}

  function selectWeightedMaterial(pool,rng){
    const candidates=(pool||[]).filter(
      name=>C.materialRarities?.[name]
    );

    if(!candidates.length)return "鉄くず";

    let total=0;

    for(const name of candidates){
      const rarity=C.materialRarity(name);
      total+=Number(
        C.materialRarityWeights?.[rarity]||1
      );
    }

    let roll=rng()*total;

    for(const name of candidates){
      roll-=Number(
        C.materialRarityWeights?.[
          C.materialRarity(name)
        ]||1
      );

      if(roll<0){
        return name;
      }
    }

    return candidates[candidates.length-1];
  }

  function selectMaterialForBuilding(building,rng){
    const profile=C.materialProfiles?.[building?.name]||[];
    const all=C.materialLootPool?.()||C.materials||[];

    if(!all.length)return "鉄くず";

    // 環境素材は建物プロファイルの優先抽選（80%）。
    // 建物の特色を強めるため、プロファイル外の汎用抽選は
    // ★2以下の汎用素材（基幹・日用品）に限る。
    // ★3以上は原則その建物のプロファイルから出る。
    if(profile.length && rng()<.8){
      return selectWeightedMaterial(profile,rng);
    }

    const common=all.filter(name=>C.materialRarity(name)<=2);

    return selectWeightedMaterial(common.length?common:all,rng);
  }
  function ensureAudio(){
    if(C.audioReady){
      if(C.audio?.state==="suspended")C.audio.resume?.().catch(()=>{});
      return;
    }
    try{C.audio=new (window.AudioContext||window.webkitAudioContext)();C.audioReady=true;}catch{}
  }
  /* 音の空間化（2026-12-15 ひりつき候補1）: 敵の音に距離減衰・
     パン・壁こもりを付ける。自分の音は従来どおり（届く範囲は
     表示しない。静音スキル/サプレッサー/重量は敵側の騒音半径に
     既に効いているので、プレイヤー側の聞こえには影響させない）。
     調整ノブ: 基準距離220・聞こえ上限・壁こもりcutoff・同時発音数。 */
  const SPATIAL_CAPS={gunshot:1200,footstep:320,voice:420,reload:260};
  const SPATIAL_MAX_VOICES=6;
  // 音源座標→{gain,pan,cutoff}。上限以遠は audible=false（鳴らさない）。
  // 天候 weatherMods().noise（雨.7/霧.85/嵐.55）が聞こえ距離に掛かる。
  // 遮蔽（hasLineOfSight が切れる）では cutoff 900Hz＋gain×0.55
  // （騒音システム側の confidence×0.55 と対称）。
  // opts {player,weatherNoise,blocked} は検証用の上書き。
  function spatialize(x,y,kind="gunshot",opts={}){
    const a=A();
    const p=opts.player||a?.player;
    const baseCap=SPATIAL_CAPS[kind]??SPATIAL_CAPS.gunshot;
    if(!p||!Number.isFinite(x)||!Number.isFinite(y)){
      return{gain:1,pan:0,cutoff:20000,distance:0,cap:baseCap,
        audible:true,blocked:false};
    }
    const dx=x-p.x,dy=y-p.y;
    const distance=Math.hypot(dx,dy);
    const weather=Number.isFinite(opts.weatherNoise)
      ? opts.weatherNoise
      : (a?.weatherMods?.()?.noise??1);
    const cap=baseCap*Math.max(0,weather);
    const audible=distance<=cap;
    let blocked=false;
    if(typeof opts.blocked==="boolean"){
      blocked=opts.blocked;
    }else if(audible&&distance>1&&typeof a?.hasLineOfSight==="function"){
      // 上限以遠では遮蔽判定自体をしない（性能）。
      try{blocked=!a.hasLineOfSight({x,y},p);}catch(_){blocked=false;}
    }
    let gain=1/(1+Math.pow(distance/220,1.6));
    if(blocked)gain*=.55;
    return{
      gain,
      pan:Math.max(-.85,Math.min(.85,dx/420)),
      cutoff:blocked?900:20000,
      distance,cap,audible,blocked
    };
  }
  // 同時発音は近い順に最大6声。足音はフレーム内の候補を集めて
  // 近い順に鳴らし、銃声/声/リロード/詠唱はその場で枠を取る。
  const spatialVoices=[];
  function claimSpatialVoice(distance,durMs=250){
    const now=performance.now();
    for(let i=spatialVoices.length-1;i>=0;i--){
      if(spatialVoices[i].until<=now)spatialVoices.splice(i,1);
    }
    if(spatialVoices.length>=SPATIAL_MAX_VOICES)return false;
    spatialVoices.push({until:now+durMs,distance});
    return true;
  }
  function resetSpatialVoices(){
    spatialVoices.length=0;
    footstepQueue.length=0;
  }
  // 空間化した出口: [こもりローパス]→[パン]→destination。
  // cutoff は0.15秒かけて補間し、屋内/屋外境界の急な切替を避ける。
  function connectSpatial(node,spatial,startTime){
    let out=node;
    if(spatial&&spatial.cutoff<18000){
      const filter=C.audio.createBiquadFilter();
      filter.type="lowpass";
      filter.frequency.setValueAtTime(16000,startTime);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40,spatial.cutoff),startTime+.15);
      out.connect(filter);
      out=filter;
    }
    if(spatial&&C.audio.createStereoPanner){
      const panner=C.audio.createStereoPanner();
      panner.pan.value=Math.max(-.85,Math.min(.85,spatial.pan||0));
      out.connect(panner);
      out=panner;
    }
    out.connect(C.audio.destination);
  }
  // 敵カテゴリ（2026-12-15確定）: 略奪者=非武装・略奪者・偵察兵、
  // 武装兵=武装兵・狙撃兵、侵略者=魔法使い。音で聞き分ける軸。
  function enemyCategory(e){
    if(!e)return "raider";
    if(e.boss)return "boss";
    const key=e.key||e.role;
    if(key==="caster")return "invader";
    if(key==="rifle"||key==="sniper")return "armed";
    return "raider";
  }
  // 銃声: ノイズの立ち上がり＋低音の胴体＋短い減衰。クラスごとに
  // 長さ・低さ・音量を分け、武器差が音に出るようにする。
  function noiseBuffer(){
    if(C.noiseBuffer)return C.noiseBuffer;
    const len=Math.floor(C.audio.sampleRate*.5);
    const buf=C.audio.createBuffer(1,len,C.audio.sampleRate);
    const data=buf.getChannelData(0);
    for(let i=0;i<len;i++)data[i]=Math.random()*2-1;
    C.noiseBuffer=buf;
    return buf;
  }
  const GUNSHOT_PROFILE={
    pistol:{dur:.09,body:150,gain:.05,cutoff:3200},
    smg:{dur:.06,body:170,gain:.04,cutoff:3800},
    rifle:{dur:.12,body:120,gain:.055,cutoff:2600},
    shotgun:{dur:.22,body:80,gain:.075,cutoff:1500},
    marksman:{dur:.2,body:85,gain:.065,cutoff:1800},
    sniper:{dur:.3,body:65,gain:.075,cutoff:1200},
    bolt:{dur:.26,body:70,gain:.07,cutoff:1400}
  };
  function gunshot(cls,gainScale=1,spatial=null){
    if(!C.audioReady||!C.audio)return;
    const prof=GUNSHOT_PROFILE[cls]||GUNSHOT_PROFILE.rifle;
    try{
      const t=C.audio.currentTime;
      const src=C.audio.createBufferSource();
      src.buffer=noiseBuffer();
      const filter=C.audio.createBiquadFilter();
      filter.type="lowpass";
      filter.frequency.setValueAtTime(prof.cutoff,t);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(120,prof.cutoff*.25),t+prof.dur);
      const g=C.audio.createGain();
      g.gain.setValueAtTime(prof.gain*gainScale,t);
      g.gain.exponentialRampToValueAtTime(.0001,t+prof.dur);
      src.connect(filter);filter.connect(g);
      connectSpatial(g,spatial,t);
      src.start(t);src.stop(t+prof.dur+.02);
    }catch{}
    tone(prof.body,prof.dur,"sawtooth",prof.gain*.8*gainScale,0,spatial);
  }
  function tone(freq,dur=.06,type="square",gain=.025,delay=0,spatial=null){
    if(!C.audioReady||!C.audio)return;
    try{const o=C.audio.createOscillator(),g=C.audio.createGain();o.type=type;o.frequency.value=freq;g.gain.value=gain;o.connect(g);const t=C.audio.currentTime+Math.max(0,delay);connectSpatial(g,spatial,t);o.start(t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.stop(t+dur);}catch{}
  }
  // 衣擦れ等の短いノイズ（侵略者の移動音）。
  function noiseHit(dur,gain,cutoff,spatial=null,delay=0){
    if(!C.audioReady||!C.audio)return;
    try{
      const t=C.audio.currentTime+Math.max(0,delay);
      const src=C.audio.createBufferSource();
      src.buffer=noiseBuffer();
      const filter=C.audio.createBiquadFilter();
      filter.type="lowpass";
      filter.frequency.value=cutoff;
      const g=C.audio.createGain();
      g.gain.setValueAtTime(gain,t);
      g.gain.exponentialRampToValueAtTime(.0001,t+dur);
      src.connect(filter);filter.connect(g);
      connectSpatial(g,spatial,t);
      src.start(t);src.stop(t+dur+.02);
    }catch{}
  }
  /* ヒットフィードバック音（銃声と同じシンセ）。種類ごとに間引いて
     連射・範囲攻撃で重なり過ぎないようにする。音量は既存の銃声以下。 */
  const hitSoundLastAt={};
  function playHitSound(kind,scale,source){
    // 警戒の声は音源（敵）が渡ればカテゴリ別に空間化する。
    // 同時発音の上限は spatialVoices 側で持つので間引きは通さない。
    if(kind==="aggro"&&source&&Number.isFinite(source.x)){
      playEnemyVoice(source);
      return;
    }
    const now=performance.now();
    const gap=(kind==="kill"||kind==="crit")?70:
      kind==="breath"?300:55;
    if(now-(hitSoundLastAt[kind]||0)<gap)return;
    hitSoundLastAt[kind]=now;
    ensureAudio();
    if(kind==="melee"){
      tone(180,.05,"square",.03);tone(90,.07,"triangle",.035,.01);
    }else if(kind==="crit"){
      tone(880,.07,"square",.03);tone(1320,.1,"square",.028,.045);
    }else if(kind==="magicCast"){
      tone(520,.12,"sine",.025);tone(780,.14,"sine",.022,.06);
    }else if(kind==="magicHit"){
      tone(340,.09,"sine",.03);tone(170,.1,"triangle",.03,.02);
    }else if(kind==="playerHurt"){
      tone(140,.12,"sawtooth",.04);tone(95,.14,"sawtooth",.035,.03);
    }else if(kind==="kill"){
      tone(220,.08,"triangle",.035);tone(110,.16,"triangle",.04,.05);
      tone(55,.22,"sawtooth",.03,.02);
    }else if(kind==="explosion"){
      gunshot("shotgun",1.6);
      tone(45,.4,"sawtooth",.06,.02);
    }else if(kind==="reloadStart"){
      tone(240,.05,"square",.025);
      tone(170,.06,"square",.022,.07);
    }else if(kind==="footstep"){
      const sc=Math.max(.5,Math.min(2,Number(scale)||1));
      tone(85/Math.sqrt(sc),.04*sc,"triangle",.012*sc);
    }else if(kind==="breath"){
      // 自分の荒い呼吸（吸う→吐く）。残量はバーでなくこの
      // 荒さで伝える。scale は強さ（息切れ1、残量低下時.6）。
      const sc=Math.max(.4,Math.min(1.2,Number(scale)||1));
      noiseHit(.26,.022*sc,650,null,0);
      noiseHit(.32,.017*sc,480,null,.3);
    }else if(kind==="aggro"){
      tone(392,.09,"square",.028);
      tone(523,.12,"square",.026,.08);
    }else if(kind==="grenadeWarn"){
      // ピンを抜く金属音。敵が手榴弾を構えた合図。
      tone(1560,.05,"square",.03);
      tone(2090,.07,"square",.026,.06);
    }else if(kind==="grenadeThrow"){
      tone(700,.1,"sine",.02);
      tone(1050,.12,"sine",.016,.07);
    }else if(kind==="grenadeLand"){
      // 着地の音＋導火の合図。
      tone(320,.06,"triangle",.035);
      tone(1560,.05,"square",.024,.05);
    }else if(kind==="doorOpen"||kind==="doorClose"||kind==="doorRattle"){
      // 扉の開閉。source（扉中心）があれば空間化し、閉扉越しは
      // spatialize の LOS 判定でこもる。敵が開ける前のガチャ音が
      // 接近の合図になる。
      const sp=source&&Number.isFinite(source.x)
        ? spatialize(source.x,source.y,"footstep")
        : null;
      if(sp&&!sp.audible)return;
      const g=sp?sp.gain:1;
      if(kind==="doorRattle"){
        noiseHit(.05,.014*g,900,sp);
        tone(210,.05,"square",.012*g,.04,sp);
      }else if(kind==="doorOpen"){
        noiseHit(.14,.016*g,700,sp);
        tone(160,.16,"sawtooth",.01*g,0,sp);
        tone(120,.18,"sawtooth",.008*g,.07,sp);
      }else{
        noiseHit(.07,.02*g,500,sp);
        tone(95,.12,"triangle",.03*g,.02,sp);
      }
    }
  }
  /* 敵の音（空間化）。見えない敵の存在・方向・近さ・種類が音で
     分かるようにする。方向マーカーは出さない（被弾方向インジ
     ケータが既にあり、最小HUDの線を守る）。ペットの足音は鳴ら
     さない（自分の連れと敵を誤認させない）。 */
  const footstepQueue=[];
  let footstepFlushScheduled=false;
  // 移動中の敵の足音。game.js moveEnemyToward が0.55秒間隔で呼ぶ
  // （静止中は呼ばれない＝待ち伏せは音で分からない）。
  // 巡回速度（speedRatio 0.4〜0.55）は音量半分、警戒中は等倍。
  function playEnemyFootstep(e,speedRatio){
    if(!e||e.dead||e.trainingDummy)return false;
    const p=A()?.player;
    if(!p)return false;
    const distance=Math.hypot(e.x-p.x,e.y-p.y);
    if(distance>SPATIAL_CAPS.footstep)return false;
    footstepQueue.push({e,speedRatio,distance});
    if(!footstepFlushScheduled){
      footstepFlushScheduled=true;
      setTimeout(()=>{
        footstepFlushScheduled=false;
        flushEnemyFootsteps();
      },0);
    }
    return true;
  }
  // フレーム内の足音候補を近い順に、同時発音の枠まで鳴らす。
  function flushEnemyFootsteps(){
    const queued=footstepQueue.splice(0)
      .sort((a,b)=>a.distance-b.distance);
    const played=[];
    if(!queued.length)return played;
    ensureAudio();
    for(const item of queued){
      const sp=spatialize(item.e.x,item.e.y,"footstep");
      if(!sp.audible)continue;
      if(!claimSpatialVoice(sp.distance,180))break;
      const alerted=item.e.alerted||(Number(item.e.detection)||0)>=1;
      const vol=item.e.boss||alerted
        ? 1
        : ((Number(item.speedRatio)||1)<=.6?.5:.75);
      const g=sp.gain*vol;
      const cat=enemyCategory(item.e);
      if(cat==="boss"){
        // ボスは大きく低く（接近が音で分かる山場）。
        tone(42,.14,"sine",.05*g,0,sp);
        tone(63,.1,"triangle",.035*g,.01,sp);
      }else if(cat==="invader"){
        // 侵略者は足音の代わりに衣擦れ＋微かな共鳴。
        noiseHit(.09,.01*g,1200,sp);
        tone(660,.18,"sine",.006*g,0,sp);
        tone(990,.12,"sine",.004*g,.03,sp);
      }else if(cat==="armed"){
        // 武装兵はブーツの硬い音（中域・短い）。
        tone(180,.035,"square",.014*g,0,sp);
        tone(95,.05,"triangle",.02*g,0,sp);
      }else{
        // 略奪者は素足/布の柔らかい音（低め・短い）。
        tone(70,.05,"triangle",.018*g,0,sp);
        tone(48,.06,"sine",.013*g,.01,sp);
      }
      played.push(sp.distance);
    }
    return played;
  }
  // 警戒突入の声。カテゴリで音程と波形を分け、セリフは作らない。
  // 強個体は少し低く大きく、ボスはさらに低く大きい。
  function playEnemyVoice(e){
    if(!e||e.dead)return false;
    ensureAudio();
    const sp=spatialize(e.x,e.y,"voice");
    if(!sp.audible||!claimSpatialVoice(sp.distance,450))return false;
    const f=e.elite?.8:1;
    const g=sp.gain*(e.elite?1.4:1);
    const cat=enemyCategory(e);
    if(cat==="boss"){
      tone(92,.3,"sawtooth",.05*g,0,sp);
      tone(65,.38,"triangle",.045*g,.05,sp);
    }else if(cat==="invader"){
      // 詠唱の唸り（共鳴する倍音）。
      tone(196*f,.3,"sine",.03*g,0,sp);
      tone(294*f,.34,"sine",.022*g,.08,sp);
      tone(392*f,.3,"sine",.013*g,.16,sp);
    }else if(cat==="armed"){
      // 短い号令（2回の短い発声）。
      tone(330*f,.07,"square",.03*g,0,sp);
      tone(294*f,.08,"square",.03*g,.09,sp);
    }else{
      // 荒い叫び。
      tone(165*f,.14,"sawtooth",.034*g,0,sp);
      tone(220*f,.12,"sawtooth",.028*g,.07,sp);
      tone(110*f,.16,"triangle",.03*g,.02,sp);
    }
    return true;
  }
  // 敵リロード開始の金属音（プレイヤー側 reloadStart と同型）。
  // 「今が詰め時」が音で分かる。
  function playEnemyReload(e){
    if(!e||e.dead)return false;
    ensureAudio();
    const sp=spatialize(e.x,e.y,"reload");
    if(!sp.audible||!claimSpatialVoice(sp.distance,250))return false;
    const g=sp.gain;
    tone(240,.05,"square",.02*g,0,sp);
    tone(1250,.04,"square",.016*g,.02,sp);
    tone(820,.05,"square",.013*g,.07,sp);
    return true;
  }
  // 魔法使いの詠唱開始の共鳴。侵略者の接近・攻撃開始が音で分かる。
  function playEnemyCast(e){
    if(!e||e.dead)return false;
    ensureAudio();
    const sp=spatialize(e.x,e.y,"voice");
    if(!sp.audible||!claimSpatialVoice(sp.distance,450))return false;
    const f=e.boss?.6:(e.elite?.8:1);
    const g=sp.gain*(e.boss?1.6:(e.elite?1.3:1));
    tone(523*f,.25,"sine",.02*g,0,sp);
    tone(784*f,.3,"sine",.015*g,.07,sp);
    tone(1046*f,.22,"sine",.008*g,.14,sp);
    return true;
  }
  // 消音環境への視覚フォールバック: 方向は書かず、聞こえた事実
  // だけを粗い距離表現でログ1行に残す。12秒に1回まで。
  let lastGunshotLogAt=0;
  function maybeGunshotLog(sp){
    const a=A();
    if(!a?.running||typeof a.logMessage!=="function")return;
    const now=performance.now();
    if(now-lastGunshotLogAt<12000)return;
    // 近くの銃声は戦闘そのもので分かるので、遠い時（と音が
    // 鳴っていない時）だけ残す。
    if(sp.distance<=420&&C.audioReady)return;
    lastGunshotLogAt=now;
    a.logMessage(sp.distance>800?"遠くで銃声がした":"銃声がした");
  }
  // 敵の発射音。銃声は固定ゲインをやめ空間化し、杖・弓も同じ層に
  // 乗せる（杖/弓は声の上限420px）。
  function playEnemyShotSound(e,cls){
    if(!e)return false;
    ensureAudio();
    const bossGain=e.boss?1.3:1;
    if(cls==="staff"){
      const sp=spatialize(e.x,e.y,"voice");
      if(!sp.audible||!claimSpatialVoice(sp.distance,300))return false;
      tone(660,.12,"sine",.02*sp.gain*bossGain,0,sp);
      tone(990,.1,"sine",.01*sp.gain*bossGain,.04,sp);
      return true;
    }
    if(cls==="bow"||cls==="crossbow"){
      const sp=spatialize(e.x,e.y,"voice");
      if(!sp.audible||!claimSpatialVoice(sp.distance,200))return false;
      tone(520,.06,"sine",.015*sp.gain*bossGain,0,sp);
      return true;
    }
    const sp=spatialize(e.x,e.y,"gunshot");
    if(!sp.audible)return false;
    maybeGunshotLog(sp);
    if(!claimSpatialVoice(sp.distance,350))return false;
    gunshot(cls,sp.gain*bossGain,sp);
    return true;
  }
  // 遠距離ボスの発射音（従来は無音だった）。
  function playEnemyBossShot(e){
    return playEnemyShotSound(
      e,e?.role==="caster"?"staff":"rifle");
  }
  /* 攻撃入力の統一入口（段階4）。タッチ（game.js）・パッドR2
     （efr_gamepad.js）・キーボードSpace（game.js）はここへ
     press/release を送るだけにし、エッジ判定は
     efr_weapon_class.js のトラッカーが持つ。近接・杖・投擲の
     保持リピートは従来どおり game.js の更新ループが担う。 */
  function attackInput(){
    if(!C.attackInput){
      C.attackInput=window.EFRWeaponClass.createAttackInput();
      C.fireGate=window.EFRWeaponClass.createFireGate();
    }
    return C.attackInput;
  }
  function fireGate(){
    attackInput();
    return C.fireGate;
  }
  function attackPress(source){
    return attackInput().press(source,performance.now());
  }
  function attackRelease(source){
    return attackInput().release(source,performance.now());
  }
  function attackReleaseAll(){
    return attackInput().releaseAll(performance.now());
  }
  function attackInputState(){
    return attackInput().state(performance.now());
  }
  function attackHeld(){
    return attackInputState().held;
  }
  // 武器切替・リロード開始で現在の押し／バースト予約／チャージを
  // 無効化する（被ダメージではキャンセルしない。段階5）。
  function cancelFireInput(){
    fireGate().invalidate(attackInputState());
    C.pumpRemaining=0;
    C.pumpSoundStage=0;
    C.charge=null;
    C.chargePending=null;
  }
  // 溜め中の移動倍率（game.js の移動速度計算が参照する）。
  function chargeMoveMult(){
    return C.charge?C.charge.profile.moveMult:1;
  }
  // 現在の溜め割合 0..1（HUD・収束インジケータ用）。
  function chargeRatio(){
    if(!C.charge)return 0;
    return Math.min(
      1,
      (performance.now()-C.charge.startedAt)/
        C.charge.profile.fullChargeMs
    );
  }
  function addParticle(x,y,vx,vy,life=.3,size=2,kind="dust"){C.particles.push({x,y,vx,vy,life,max:life,size,kind})}
  function burst(x,y,n=8,kind="impact"){for(let i=0;i<n;i++){const a=rand(0,Math.PI*2),s=rand(25,130);addParticle(x,y,Math.cos(a)*s,Math.sin(a)*s,rand(.18,.45),rand(1.5,4),kind)}}
  // 方向性のある命中パーティクル: 命中点から弾道/斬撃方向へ扇状に飛ぶ。
  function burstDir(x,y,angle,n=8,kind="impact"){
    for(let i=0;i<n;i++){
      const a=angle+(Math.random()*2-1)*.7;
      const s=rand(45,170);
      addParticle(x,y,Math.cos(a)*s,Math.sin(a)*s,rand(.16,.4),rand(1.5,4),kind);
    }
  }
  function text(x,y,t){C.texts.push({x,y,t,life:.7})}
  function lineClear(from,to){return A().hasLineOfSight(from,to)}
  /* EFR precision/attack-area system v1 */
  /* Weapon-specific spread values are defined directly in aimProfile(). */

  function aimProfile(w){
    // 照準プロファイルは武器クラス表（efr_weapon_class.js）が正本。
    // 実在モデル名の銃もクラス正しい値になる。
    return window.EFRWeaponClass?.weaponClassInfo?.(w)?.aimProfile || {
      minSpread:0.0272,
      maxSpread:0.192,
      moveFloorSpread:0.080,
      restRecovery:4.5,
      fullInputRecovery:1.3,
      fireKick:.15
    };
  }

  function currentMoveInput(a){
    return Math.max(
      0,
      Math.min(
        1,
        Number(a?.moveInputStrength)||0
      )
    );
  }

  function currentSpread(w){
    const a=A();
    const profile=aimProfile(w);
    const input=currentMoveInput(a);

    const partSpread=
      window.EFRBaseParts
        ?window.EFRBaseParts.spreadReduction(w)
        :0;

    const partAccuracy=
      window.EFRBaseParts
        ?window.EFRBaseParts.accuracyBonus(w)
        :0;

    const scale=Math.max(
      .60,
      1-partSpread
    );

    const minimum=profile.minSpread*scale;
    const maximum=profile.maxSpread*scale;

    const fullFloor=Math.min(
      maximum,
      Math.max(
        minimum,
        profile.moveFloorSpread*scale
      )
    );

    const floorState=
      maximum<=minimum
        ? 0
        : (fullFloor-minimum)/(maximum-minimum);

    const currentFloorState=floorState*input;

    const rawState=Math.max(
      currentFloorState,
      Math.min(
        1,
        Number(C.aim.spreadState)||0
      )
    );

    const effectiveState=Math.max(
      0,
      rawState-
      Math.min(
        .35,
        Math.max(0,Number(partAccuracy)||0)
      )
    );

    return (minimum+
      (maximum-minimum)*Math.max(
        currentFloorState,
        effectiveState
      ))*(window.EFRGame?.jobWheelEffects?.()?.spreadMultiplier||1)
      *(window.EFRGame?.weatherMods?.()?.spread||1)
      // 痛み中は照準の拡散が1.5倍になる。
      *(window.EFRGame?.painSpreadMultiplier?.()||1)
      // 息切れ中は1.3倍（痛みと乗算で重なる）。
      *(window.EFRGame?.breathlessSpreadMultiplier?.()||1);
  }

  function updateAimStability(dt){
    const a=A();
    if(!a?.player)return;

    const p=a.player;
    const w=a.equippedWeapon?.();
    const name=w?.name||"";
    const profile=aimProfile(w);
    const input=currentMoveInput(a);

    C.aim.moveInput=input;
    C.aim.moveSpeed=(p.speed||0)*input;

    if(C.aim.weaponName!==name){
      C.aim.weaponName=name;
      C.aim.spreadState=0;
      // 持ち替えでバースト予約・押しエッジを捨てる（段階4）。
      cancelFireInput();
    }

    const partSpread=
      window.EFRBaseParts
        ?window.EFRBaseParts.spreadReduction(w)
        :0;

    const scale=Math.max(
      .60,
      1-partSpread
    );

    const minimum=profile.minSpread*scale;
    const maximum=profile.maxSpread*scale;

    const fullFloor=Math.min(
      maximum,
      Math.max(
        minimum,
        profile.moveFloorSpread*scale
      )
    );

    const floorState=
      maximum<=minimum
        ? 0
        : (fullFloor-minimum)/(maximum-minimum);

    const targetFloor=
      floorState*input;

    let rate=
      profile.restRecovery+
      (
        profile.fullInputRecovery-
        profile.restRecovery
      )*input;

    // マークスマン: 静止していると照準が速く収まる（段階4）。
    const settleMult=
      window.EFRWeaponClass?.playerFireMode?.(w)?.settleMult;
    if(settleMult&&input<.1)rate*=settleMult;

    C.aim.spreadState +=
      (targetFloor-C.aim.spreadState)*
      Math.min(
        1,
        Math.max(
          0,
          Number(dt)||0
        )*rate
      );

    C.aim.spreadState=Math.max(
      targetFloor,
      Math.min(
        1,
        C.aim.spreadState
      )
    );

    C.aim.accuracy=
      1-C.aim.spreadState;
  }

  function resetAimSpread(){
    C.aim.accuracy=1;
    C.aim.moveSpeed=0;
    C.aim.moveInput=0;
    C.aim.spreadState=0;
    C.aim.weaponName=null;
    C.projectiles.length=0;
  }

  /* 照準アシスト（調整はこの定数だけ）：射角の中心を、向いている方向から
     この角度以内にいる敵のうち最も角度が近い1体へ寄せる（マグネティズム）。
     コーン外・武器の射程外・壁の向こうの敵には干渉せず、自動発射もしない。
     散布は従来どおり中心の周りに付く。 */
  const AIM_ASSIST_CONE=0.14;

  function assistedAimCenter(w){
    const a=A();
    const p=a?.player;
    if(!p)return 0;

    const center=Math.atan2(
      p.facingY,
      p.facingX
    );

    const enemies=a?.enemies;
    if(!Array.isArray(enemies)||!enemies.length)return center;

    const reach=Math.max(0,Number(w?.range)||0);
    let bestAngle=null;
    let bestDelta=Infinity;

    for(const e of enemies){
      if(!e||e.dead||Number(e.hp)<=0)continue;

      const dx=e.x-p.x;
      const dy=e.y-p.y;
      const d=Math.hypot(dx,dy);
      if(d>reach+(Number(e.r)||0))continue;

      const targetAngle=Math.atan2(dy,dx);
      let delta=targetAngle-center;
      while(delta>Math.PI)delta-=Math.PI*2;
      while(delta<-Math.PI)delta+=Math.PI*2;
      const absDelta=Math.abs(delta);

      // 近い敵ほど見かけの大きさが大きいぶん、寄せられる角度を広げる
      const cone=AIM_ASSIST_CONE+
        (a.jobWheelEffects?.()?.aimConeBonus||0)+
        Math.atan2(Number(e.r)||10,Math.max(1,d));
      if(absDelta>cone||absDelta>=bestDelta)continue;
      if(
        typeof a.hasLineOfSight==="function" &&
        !a.hasLineOfSight(p,e)
      )continue;

      bestDelta=absDelta;
      bestAngle=targetAngle;
    }

    return bestAngle===null?center:bestAngle;
  }

  function randomShotAngle(w,spreadOverride){
    // 装備オプション（精密加工・大口径化）: 拡散倍率
    const spread=(spreadOverride??currentSpread(w))*
      (window.EFREquipmentOptions?.modsFor?.(w)?.spreadMult ?? 1);

    return assistedAimCenter(w)+
      (Math.random()*2-1)*spread;
  }

  function falloffProfile(w){
    return window.EFRWeaponClass?.weaponClassInfo?.(w)?.profile?.falloff ||
      {start:.7,floor:.5};
  }

  function falloffMultiplier(projectile){
    const start=Number(projectile?.falloffStart);

    if(!Number.isFinite(start)||start>=1)return 1;

    const range=Math.max(1,Number(projectile.range)||1);
    const ratio=Math.min(
      1,
      Math.max(0,Number(projectile.traveled)||0)/range
    );

    if(ratio<=start)return 1;

    const floor=Number(projectile.falloffFloor??.5);
    const t=(ratio-start)/Math.max(.0001,1-start);

    return 1-(1-floor)*t;
  }

  function gunshotNoiseRadius(w){
    if(!w)return 280;
    const base=
      window.EFRWeaponClass?.weaponClassInfo?.(w)?.profile?.noise ?? 280;
    const mult=
      window.EFRBaseParts?.noiseMultiplier?.(w) ?? 1;
    return Math.max(10,Math.round(base*mult));
  }

  function weaponProjectileSpeed(w){
    return window.EFRWeaponClass?.weaponClassInfo?.(w)?.projectileSpeed ||
      1200;
  }

  function enemyProjectileSpeed(e){
    // 弾速は装備武器のクラス導出が正本（ボス等は従来値）。
    if(e?.weaponProfile?.projectileSpeed){
      return e.weaponProfile.projectileSpeed;
    }
    if(e?.role==="caster")return 620;
    if(e?.role==="sniper")return 3000;
    if(e?.role==="scout")return 1550;
    return 2100;
  }
  const AMMO_LEVEL_DAMAGE_MULTIPLIERS=Object.freeze({
    1:1,
    2:1.10,
    3:1.20,
    4:1.35,
    5:1.50
  });

  const AMMO_FAMILY_NAMES=Object.freeze([
    "9mm","12ゲージ","5.56mm","7.62mm","矢",
    ".45ACP",".308","12ゲージ・スラッグ","12ゲージ・バックショット","ボルト"
  ]);

  function ammoFamily(itemOrName){
    const declared=(
      itemOrName&&typeof itemOrName==="object"
    )?String(itemOrName.ammoType||""):"";
    if(AMMO_FAMILY_NAMES.includes(declared))return declared;

    const name=typeof itemOrName==="string"
      ?itemOrName
      :String(itemOrName?.name||"");
    const match=name.match(/^(9mm|12ゲージ・スラッグ|12ゲージ・バックショット|12ゲージ|5\.56mm|7\.62mm|\.45ACP|\.308|ボルト|矢)(?: Lv\.[2-5])?$/);
    if(match)return match[1];
    return name==="矢"?"矢":"";
  }

  // 弾種（タルコフ式）。penBonus: 貫通レベルへの補正、flesh: 肉体ダメージ倍率。
  // FMJ が既定。12ゲージ・スラッグ=SLUG、バックショット=BUCK、ボルト=BOLT。
  const AMMO_KIND_STATS=Object.freeze({
    FMJ:{penBonus:0,flesh:1},
    AP:{penBonus:1,flesh:.9},
    RIP:{penBonus:-1,flesh:1.3},
    INC:{penBonus:0,flesh:.95,burn:true},
    SLUG:{penBonus:1,flesh:1.1},
    BUCK:{penBonus:-1,flesh:1},
    BOLT:{penBonus:0,flesh:1.1}
  });

  function ammoKindOf(item){
    const declared=String(item?.ammoKind||"");
    if(Object.prototype.hasOwnProperty.call(AMMO_KIND_STATS,declared)){
      return declared;
    }
    const family=ammoFamily(item);
    if(family==="12ゲージ・スラッグ")return "SLUG";
    if(family==="12ゲージ・バックショット")return "BUCK";
    if(family==="ボルト")return "BOLT";
    return "FMJ";
  }

  function ammoLevelOf(item){
    const declared=Number(
      item&&typeof item==="object"?item.ammoLevel:0
    );
    if(Number.isFinite(declared)&&declared>=1){
      return Math.max(1,Math.min(5,Math.floor(declared)));
    }
    const name=typeof item==="string"
      ?item
      :String(item?.name||"");
    const match=name.match(/ Lv\.([2-5])$/);
    return match?Number(match[1]):1;
  }

  function normalizeMagazineAmmoLoads(savedWeapon){
    if(!savedWeapon||typeof savedWeapon!=="object")return [];

    const total=Math.max(
      0,
      Math.floor(Number(savedWeapon.ammo)||0)
    );
    const source=Array.isArray(savedWeapon.ammoLoads)
      ?savedWeapon.ammoLoads
      :null;
    const normalized=[];
    let remaining=total;

    const append=(level,count,kind)=>{
      const amount=Math.max(0,Math.floor(Number(count)||0));
      if(amount<=0)return;
      const safeLevel=Math.max(1,Math.min(5,Math.floor(Number(level)||1)));
      const safeKind=typeof kind==="string"&&kind?kind:"FMJ";
      const last=normalized[normalized.length-1];
      if(last&&last.level===safeLevel&&last.kind===safeKind){
        last.count+=amount;
      }else{
        normalized.push({level:safeLevel,count:amount,kind:safeKind});
      }
    };

    if(source){
      for(const raw of source){
        if(remaining<=0)break;
        const count=Math.max(0,Math.floor(Number(raw?.count)||0));
        if(count<=0)continue;
        const take=Math.min(count,remaining);
        append(raw?.level,take,raw?.kind);
        remaining-=take;
      }
    }

    // 旧セーブでammoだけが保存されていた装填分はLv1・FMJとして移行する。
    if(remaining>0)append(1,remaining,"FMJ");

    savedWeapon.ammoLoads=normalized;
    return normalized;
  }

  // マガジン先頭の1発を消費する。弾レベルと弾種を返す。
  // タルコフ式に装填順を保持するため、先頭のグループから1発ずつ取る。
  function consumeMagazineAmmo(savedWeapon){
    const loads=normalizeMagazineAmmoLoads(savedWeapon);
    if(!loads.length)return {level:1,kind:"FMJ"};

    const first=loads[0];
    const result={level:first.level,kind:first.kind||"FMJ"};
    first.count-=1;
    if(first.count<=0)loads.shift();
    savedWeapon.ammoLoads=loads;
    return result;
  }

  function consumeMagazineAmmoLevel(savedWeapon){
    return consumeMagazineAmmo(savedWeapon).level;
  }

  function appendMagazineAmmoLevel(savedWeapon,level,count,kind){
    if(!savedWeapon)return;
    const loads=normalizeMagazineAmmoLoads(savedWeapon);
    const amount=Math.max(0,Math.floor(Number(count)||0));
    if(amount<=0)return;

    const safeLevel=Math.max(1,Math.min(5,Math.floor(Number(level)||1)));
    const safeKind=typeof kind==="string"&&kind?kind:"FMJ";
    const last=loads[loads.length-1];
    if(last&&last.level===safeLevel&&last.kind===safeKind){
      last.count+=amount;
    }else{
      loads.push({level:safeLevel,count:amount,kind:safeKind});
    }
    savedWeapon.ammoLoads=loads;
  }

  function findCompatibleAmmoIndex(items,caliber){
    const family=ammoFamily(caliber);
    if(!family)return -1;

    let bestIndex=-1;
    let bestY=Number.POSITIVE_INFINITY;
    let bestX=Number.POSITIVE_INFINITY;
    const list=Array.isArray(items)?items:[];

    for(let i=0;i<list.length;i++){
      const item=list[i];
      if(
        item?.kind!=="ammo"||
        ammoFamily(item)!==family||
        Math.floor(Number(item.amount)||0)<=0
      )continue;

      const rawY=Number(item.gridY);
      const rawX=Number(item.gridX);
      const y=Number.isFinite(rawY)?rawY:Number.POSITIVE_INFINITY;
      const x=Number.isFinite(rawX)?rawX:Number.POSITIVE_INFINITY;

      // Match the visible backpack order: top row first, then left to right.
      // If grid coordinates are absent, preserve the underlying inventory order.
      if(
        bestIndex<0||
        y<bestY||
        (y===bestY&&(x<bestX||(x===bestX&&i<bestIndex)))
      ){
        bestIndex=i;
        bestY=y;
        bestX=x;
      }
    }
    return bestIndex;
  }

  // opts.chargeParams: チャージ解放で確定した射撃（段階5）。
  // ゲートとチャージ開始を飛ばしてそのまま撃つ内部経路。
  function fire(opts={}){
    const a=A();if(!a||(!a.running&&!window.EFRTraining?.isActive?.()))return false;ensureAudio();

    const slot="weapon"+(a.activeWeaponSlot||1);
    const savedWeapon=a.save?.equipment?.[slot];
    const w=a.equippedWeapon();

    if(!w)return false;
    if(C.reloadState)return false;
    if(w.kind!=="firearm")return a.attack();

    // 射撃モード（段階4）: semi/pump は1押し1発、burst は1押し
    // 3点、auto は保持連射。保持中の繰り返し呼び出しはゲートが
    // 静かに弾く（弾切れログの連打も止まる）。
    const modeInfo=window.EFRWeaponClass?.playerFireMode?.(w);
    const inputState=attackInputState();
    const chargeParams=opts.chargeParams||null;
    if(!chargeParams){
      if(C.pumpRemaining>0)return false;
      // チャージ中・解放待ち中の保持リピートは無効。
      if(C.charge||C.chargePending)return false;
      if(!fireGate().begin(modeInfo,inputState,performance.now())){
        return false;
      }
    }

    const maxDurability=Number(
      savedWeapon?.maxDurability ??
      savedWeapon?.durability ??
      w.maxDurability ??
      w.durability ??
      100
    );

    const durability=Number(
      savedWeapon?.durability ??
      w.durability ??
      maxDurability
    );

    const ammo=Number(
      savedWeapon?.ammo ??
      w.ammo ??
      0
    );

    /* 耐久0%でも撃てる。ダメージは消費前の耐久で判定し、
       0%の時だけ6割（最後の1を消費した射撃は通常ダメージ）。 */
    const durabilityDamageMult=
      window.EFRDurability?.weaponDamageMultiplier?.(
        savedWeapon || w
      ) ?? 1;

    if(
      !window.EFRTraining?.isActive?.() &&
      ammo<=0
    ){
      fireGate().shotFailed(inputState);
      if(tryAutoReload())return false;

      a.logMessage?.("弾切れ。リロードしてください");
      tone(90,.08,"square");
      return false;
    }

    // チャージ開始（段階5）: クールダウン中でも溜め始められる
    // （解放がクールダウン中なら明けてから撃つ）。弾・耐久の
    // チェックは上で済んでいるので、溜めてから撃てない事態はない。
    if(!chargeParams&&modeInfo?.mode==="charge"){
      const profile=
        window.EFRWeaponClass.playerChargeProfile(w);
      fireGate().shotFired(modeInfo,inputState);
      C.charge={
        profile,
        weaponName:w.name,
        startedAt:performance.now(),
        releaseSeqAtStart:inputState.releaseSeq
      };
      tone(
        profile.class==="bow"?300:180,
        .08,"sine",.015
      );
      return true;
    }

    if(a.attackTimer>0)return false;

    const shotAmmo=
      window.EFRTraining?.isActive?.()
        ?{level:1,kind:"FMJ"}
        :consumeMagazineAmmo(savedWeapon);
    const shotAmmoLevel=shotAmmo.level;
    const shotAmmoKind=shotAmmo.kind;
    // 貫通レベル = 弾レベル + 弾種ボーナス（Lv.1〜5 → 貫通1〜6）。
    const shotPenLevel=Math.max(
      1,
      Math.min(
        6,
        shotAmmoLevel+(AMMO_KIND_STATS[shotAmmoKind]?.penBonus||0)
      )
    );

    const optMods=
      window.EFREquipmentOptions?.modsFor?.(w);

    if(!window.EFRTraining?.isActive?.()){
      // 装備オプション（節弾）: 確率で弾を消費しない。
      // modsFor のフィールド名は ammoSaveChance（旧 ammoSave 参照は
      // 常に undefined で節弾が死んでいた。段階4で接続）。
      const ammoSaveChance=
        optMods?.ammoSaveChance ?? optMods?.ammoSave ?? 0;
      const ammoSaved=
        !!(ammoSaveChance && Math.random()<ammoSaveChance);

      if(savedWeapon){
        if(!ammoSaved)savedWeapon.ammo=Math.max(0,ammo-1);
        // 装備オプション（堅牢）: 耐久消費を確率で無効化
        if(!window.EFREquipmentOptions?.durabilitySaveRoll?.(savedWeapon)){
          savedWeapon.durability=Math.max(0,durability-1);
        }
      }

      if(!ammoSaved)w.ammo=Math.max(0,ammo-1);
      w.durability=Math.max(0,Number(w.durability||0)-1);
    }

    // 最終弾を撃って空になったら、その場で自動リロードを開始する
    if(
      !window.EFRTraining?.isActive?.() &&
      savedWeapon &&
      Number(savedWeapon.ammo||0)<=0
    ){
      tryAutoReload();
    }

    // バースト間隔・最終発後のロックアウトはゲートが返す。
    // ポンプ式はクールダウン内にポンプ回復（音と再発射不可）を置く。
    const intervalOverride=chargeParams
      ? null
      : fireGate().shotFired(modeInfo,inputState);
    a.attackTimer=intervalOverride ?? (w.cooldown||.3);
    if(modeInfo?.mode==="pump"){
      C.pumpRemaining=modeInfo.pumpTime||.38;
      C.pumpSoundStage=0;
    }
    a.attackFlash=.12;
    // ピストル初弾は散布が最小帯に寄る（セミオートの狙い撃ち）。
    // チャージは溜め割合で散布が締まる（スナイパーはほぼ0）。
    const spreadOverride=chargeParams
      ? Math.max(
          .0015,
          currentSpread(w)*chargeParams.spreadMult
        )
      : modeInfo?.firstShotSpreadCapMult
        ? window.EFRWeaponClass.firstShotSpread(
            aimProfile(w),
            currentMoveInput(a),
            currentSpread(w),
            modeInfo.firstShotSpreadCapMult
          )
        : undefined;
    const shotAngle=randomShotAngle(w,spreadOverride);

    {
      const profile=aimProfile(w);

      C.aim.spreadState=Math.min(
        1,
        (Number(C.aim.spreadState)||0)+
        // 装備オプション（制動）: ブレの蓄積を抑える
        profile.fireKick*(optMods?.recoilMult ?? 1)
      );
    }

    const p=a.player;

    a.emitNoise?.(
      p.x,
      p.y,
      gunshotNoiseRadius(w)*(a.jobWheelEffects?.()?.noiseMultiplier||1)*(optMods?.noiseMult ?? 1),
      "gunshot"
    );

    const muzzleOffset=(Number(p.r)||10)+2;
    const weaponCls=window.EFRWeaponClass?.weaponClassOf?.(w);
    const isBow=weaponCls==="bow"||weaponCls==="crossbow";
    const falloff=falloffProfile(w);
    // 職補正（gunPower・銃士x1.08・スキルホイール firearm 倍率）は
    // characterWeaponDamage が正本。従来 fire() は w.damage 素の値
    // で撃っており補正が死んでいた（段階4で接続。近接と同じ経路）。
    const baseDamage=a.characterWeaponDamage
      ? a.characterWeaponDamage(w)
      : Number(w.damage||0);
    const fullDamage=Math.round(
      Number(baseDamage||0)*
      durabilityDamageMult*
      Number(AMMO_LEVEL_DAMAGE_MULTIPLIERS[shotAmmoLevel]||1)*
      Number(AMMO_KIND_STATS[shotAmmoKind]?.flesh||1)*
      // チャージ威力（弓最大x1.5、スナイパー/ボルト最大x1.3）。
      (chargeParams?.powerMult||1)
    );
    const pelletCount=Math.max(
      1,
      Math.floor(Number(w.pellets)||1)
    );
    // 集中射撃（銃士キーストーン）用: 1回の引き金を1つの射撃IDで束ねる
    C.shotSeq=(Number(C.shotSeq)||0)+1;
    const shotId=C.shotSeq;
    const pelletDamage=Math.max(
      1,
      Math.round(fullDamage/pelletCount)
    );
    // ペレットは照準の基準線（この射撃の中心角）を軸に、拡散範囲内へ散る
    const pelletSpread=.13;
    // 貫通（段階4）: クロスボウは常時、スラッグ弾は単発貫通。
    // 装備オプション貫通とは回数の大きい方を取る。
    const classPierce=
      chargeParams?.pierce ||
      modeInfo?.pierce ||
      (weaponCls==="shotgun"&&
        (shotAmmoKind==="SLUG"||pelletCount===1)
        ? window.EFRWeaponClass.SLUG_PIERCE
        : null);
    const pierce=
      (optMods?.pierce?.count||0)>=(classPierce?.count||0)
        ? (optMods?.pierce?{...optMods.pierce}:null)
        : {...classPierce};
    // ノックバックはペレットで割って全弾命中時に合計がクラス値
    // どおりになる。武器固有値が大きい場合はそちらを採る。
    const CLASS_KNOCKBACK={
      pistol:2,smg:1,rifle:3,shotgun:10,marksman:5,sniper:8,bolt:8
    };
    const pelletKnockback=
      Math.max(
        CLASS_KNOCKBACK[weaponCls]||0,
        Math.max(0,Number(w.knockback)||0)
      )/pelletCount;

    for(let i=0;i<pelletCount;i++){
      const angle=
        pelletCount>1
          ? shotAngle+(Math.random()*2-1)*pelletSpread
          : shotAngle;
      const vx=Math.cos(angle),vy=Math.sin(angle);

      C.projectiles.push({
        x:p.x+vx*muzzleOffset,
        y:p.y+vy*muzzleOffset,
        vx,
        vy,
        speed:weaponProjectileSpeed(w)*
          (chargeParams?.speedMult||1),
        range:Math.max(0,(Number(w.range)||0)-muzzleOffset),
        traveled:0,
        damage:pelletDamage,
        falloffStart:falloff.start,
        // 装備オプション（遠距離適性）: 距離減衰の下限を引き上げる
        falloffFloor:Math.min(
          1,
          falloff.floor+
          (1-falloff.floor)*(optMods?.falloffBoost || 0)
        ),
        ammoLevel:shotAmmoLevel,
        ammoKind:shotAmmoKind,
        penLevel:shotPenLevel,
        shotId,
        owner:"player",
        radius:isBow?2.2:1.5,
        isBow,
        color:isBow?"#e2dfc8":"#ffe49a",
        knockback:pelletKnockback,
        // 装備オプション（貫通・衝撃弾・吸血・状態異常）の伝播用
        optSource:w,
        optPierce:pierce,
        optHitSet:null
      });
    }
    const CLASS_SHAKE={
      pistol:[1.2,.10],smg:[.8,.07],rifle:[1.6,.11],shotgun:[3.2,.18],
      marksman:[2.2,.14],sniper:[3.4,.22],bolt:[3.0,.20]
    };
    const shake=CLASS_SHAKE[weaponCls]||[1.4,.12];
    a.addScreenShake?.(shake[0],shake[1]);
    burst(p.x+p.facingX*18,p.y+p.facingY*18,weaponCls==="shotgun"?10:4,"muzzle");
    if(isBow)tone(520,.06,"sine",.015);
    else gunshot(weaponCls);

    return true;
  }
  function reloadDuration(w){
    const name=w?.name||"";

    if(name==="ハンドガン")return 1.4;
    if(name==="SMG")return 1.6;
    if(name==="ショットガン")return 2.2;
    if(name==="アサルトライフル")return 1.9;
    if(name==="マークスマンライフル")return 2.0;
    if(name==="スナイパーライフル")return 2.5;
    if(name==="ボルトアクション")return 2.3;
    if(name==="狩猟弓")return .65;
    if(name==="コンポジットボウ")return .75;
    if(name==="クロスボウ")return 2.0;
    if(name==="FNX-45")return 1.4;
    if(name==="KRISS Vector.45")return 1.6;
    if(name==="AR-10")return 2.0;
    if(name==="レミントン700")return 2.5;
    if(name==="ヘビークロスボウ")return 2.0;
    if(name==="ベネリ M3 スラッグ")return 2.2;
    if(name==="M870 バックショット")return 2.2;

    return 1.8;
  }
  // アイテムパワー（持続DPS）の算出でも同じ表を使うため公開する
  C.reloadDuration=reloadDuration;

  function finishReload(){
    const state=C.reloadState;

    if(!state)return false;

    C.reloadState=null;

    const a=A();
    if(
      !a ||
      (
        !a.running &&
        !window.EFRTraining?.isActive?.()
      )
    ){
      return false;
    }

    const savedWeapon=a.save?.equipment?.[state.slot];

    if(
      !savedWeapon ||
      savedWeapon.kind!=="firearm"
    ){
      return false;
    }

    const ammoInMagazine=Number(
      savedWeapon.ammo||0
    );

    // 装備オプション（拡張マガジン・大口径化）: 装弾数補正
    const magSize=Math.floor(
      Number(savedWeapon.magSize||1)*
      (window.EFREquipmentOptions?.magMultFor?.(savedWeapon) ?? 1)
    );

    const need=Math.max(
      0,
      magSize-ammoInMagazine
    );

    if(need<=0)return true;

    normalizeMagazineAmmoLoads(savedWeapon);
    let remaining=need;
    let loaded=0;
    const loadedLabels=[];

    while(remaining>0){
      const idx=findCompatibleAmmoIndex(
        a.player.loot,
        savedWeapon.ammoType
      );
      if(idx<0)break;

      const am=a.player.loot[idx];
      const available=Math.max(0,Math.floor(Number(am.amount)||0));
      const count=Math.min(remaining,available);
      if(count<=0)break;

      const level=ammoLevelOf(am);
      const kind=ammoKindOf(am);
      appendMagazineAmmoLevel(savedWeapon,level,count,kind);
      savedWeapon.ammo=
        Math.max(0,Math.floor(Number(savedWeapon.ammo)||0))+count;

      am.amount=available-count;
      if(am.amount<=0){
        a.player.loot.splice(idx,1);
      }else{
        a.ensureItemWeight?.(am);
      }

      loaded+=count;
      remaining-=count;
      // 矢には弾種が無いので装填ログにもkindを出さない。
      loadedLabels.push(
        ammoFamily(am)==="矢"
          ? "Lv."+level+"×"+count
          : "Lv."+level+"・"+kind+"×"+count
      );
    }

    if(loaded<=0){
      a.logMessage?.("対応弾薬がありません");
      return false;
    }

    tone(330,.12,"triangle",.03);
    a.persist?.();
    a.renderInventory?.();

    const levelLabel=[...new Set(loadedLabels)].join(" / ");
    a.logMessage?.("弾薬を"+loaded+"発装填しました（"+levelLabel+"）");
    a.awardJobActionXP?.("reloadComplete");
    return true;
  }

  function cancelReload(){
    C.reloadState=null;
  }

  // 弾切れ時の自動リロード：対応する予備弾がバッグにあれば、通常の
  // reload() をそのまま開始する（所要時間・装填処理・武器切替での
  // 中断は手動リロードと同一）。予備弾がなければ何もしない
  // （呼び出し側が従来の弾切れ表示を行う）。
  function tryAutoReload(){
    if(C.reloadState)return false;
    if(window.EFRTraining?.isActive?.())return false;

    const a=A();
    const w=a?.equippedWeapon?.();

    if(!a || !w || w.kind!=="firearm")return false;

    const idx=findCompatibleAmmoIndex(
      a.player.loot,
      w.ammoType
    );

    if(idx<0)return false;

    return reload();
  }

  function reload(){
    const a=A();
    const slot="weapon"+(a?.activeWeaponSlot||1);
    const savedWeapon=a?.save?.equipment?.[slot];
    const w=a?.equippedWeapon?.();

    if(
      !a ||
      (
        !a.running &&
        !window.EFRTraining?.isActive?.()
      ) ||
      !w ||
      w.kind!=="firearm" ||
      !savedWeapon
    ){
      return false;
    }

    if(C.reloadState)return false;

    const ammoInMagazine=Number(
      savedWeapon.ammo||0
    );

    // 装備オプション（拡張マガジン・大口径化）: 装弾数補正
    const magSize=Math.floor(
      Number(
        savedWeapon.magSize||
        w.magSize||
        1
      )*
      (window.EFREquipmentOptions?.magMultFor?.(savedWeapon) ?? 1)
    );

    const need=Math.max(
      0,
      magSize-ammoInMagazine
    );

    if(need<=0)return false;

    const idx=findCompatibleAmmoIndex(
      a.player.loot,
      w.ammoType
    );

    if(idx<0){
      a.logMessage?.("対応弾薬がありません");
      return false;
    }

    const duration=reloadDuration(w)*(a.jobWheelEffects?.()?.reloadMultiplier||1)*(window.EFREquipmentOptions?.modsFor?.(w)?.reloadMult ?? 1);

    // リロード開始でバースト予約・押しエッジを捨てる（段階4）。
    cancelFireInput();
    C.reloadState={
      slot,
      duration,
      remaining:duration
    };
    playHitSound("reloadStart");

    a.logMessage?.(
      "リロード中… "+
      duration.toFixed(1)+
      "秒"
    );

    return true;
  }


  // 強個体：通常種（最弱想定）の上に、出現率低めで常駐する格上げ個体（2026-11-22）。
  // ワールド日数で世界が変わる方式は採らない。いつでも低確率で居る。
  const ELITE_CHANCE=.06;
  const ELITE_SPEED={melee:100,scout:115,rifle:55,sniper:40,caster:50};
  function makeElite(e){
    if(!e||e.elite)return e;
    e.elite=true;
    const boost=(v,mul)=>{v=Number(v)||0;return v>0?Math.max(1,Math.round(v*mul)):0;};
    e.maxHp=Math.round((Number(e.maxHp)||60)*2.2);
    e.hp=e.maxHp;
    e.damage=boost(e.damage,1.4);
    e.contactDamage=boost(e.contactDamage,1.4);
    const speed=ELITE_SPEED[e.role];
    if(speed){e.speed=speed;e.baseSpeed=speed;}
    // 強個体の近接振りは予告が短い（下限0.3秒。回避は可能に保つ）。
    if(Number(e.swingWindup)>0)e.swingWindup=Math.max(.3,e.swingWindup*.8);
    e.r=Math.min(20,(Number(e.r)||15)+3);
    // 役割ごとの固有行動。名前は銘を避け「役割名（強個体・行動名）」。
    const ELITE_ACTIONS={
      melee:"三連突進",scout:"攪乱",rifle:"号令",
      sniper:"貫通弾",caster:"属性転換"
    };
    e.eliteAction=ELITE_ACTIONS[e.role]||ELITE_ACTIONS[e.key]||null;
    const baseName=e.name||"敵";
    e.name=e.eliteAction
      ? baseName+"（強個体・"+e.eliteAction+"）"
      : "強個体・"+baseName;
    return e;
  }

  // ボス（2026-11-22）：攻撃軸×仕掛け軸の組み合わせで用意する。第一弾は巨大型×近接。
  // 任意コンテンツ（2026-12-14 きりあ指示）: 出現は確率制
  // （ボスの日50%・通常時1%）、配置は脱出ルートを塞がない回避
  // 可能な位置、倒すことは進行条件にならずドロップも必須にしない。
  // 「無視して帰る」も「挑んで倒す」も両方成立させる。
  const BOSS_CHANCE=.01;
  const BOSS_DAY_CHANCE=.5;
  const BOSS_TYPES={
    brute:{name:"重装の親玉",hp:650,speed:42,r:34,contactDamage:0,range:48,role:"melee",swingDamage:20,slamDamage:34,chargeDamage:24},
    shifter:{name:"凶暴な親玉",hp:520,speed:58,r:32,contactDamage:0,range:48,role:"melee",swingDamage:16,slamDamage:26,chargeDamage:20},
    nest:{name:"巣の主",hp:800,speed:0,r:44,contactDamage:0,range:340,role:"caster",damage:12},
    summoner:{name:"召喚士",hp:380,speed:52,r:27,contactDamage:0,range:330,role:"caster",damage:13},
    commander:{name:"司令官",hp:460,speed:48,r:28,contactDamage:0,range:380,role:"rifle",damage:9}
  };
  const BOSS_KINDS=["brute","shifter","nest","summoner","commander"];
  function bossDayActive(){
    try{return window.EFRGarden?.dayState?.(0)?.id==="boss";}catch(_){return false;}
  }
  function spawnBoss(a,rng,bossDay){
    if(!a?.world||!Array.isArray(a.enemies))return null;
    if(a.enemies.some(e=>e&&e.boss))return null;
    if(rng()>=(bossDay?BOSS_DAY_CHANCE:BOSS_CHANCE))return null;
    let kind=BOSS_KINDS[Math.floor(rng()*BOSS_KINDS.length)]||"brute";
    let nestZone=null;
    if(kind==="nest"){
      try{nestZone=window.EFRContamination?.biologicalZone?.()||null;}catch(_){nestZone=null;}
      if(!nestZone)kind="brute";
    }
    let spec=BOSS_TYPES[kind];
    const width=Number(a.world.walls?.[0]?.w||3326);
    const height=Number(a.world.walls?.[2]?.h||1871);
    const start=a.world.start||{x:60,y:270};
    const exit=a.world.exit||null;
    const exitPoint=exit
      ? {x:exit.x+(exit.w||0)/2,y:exit.y+(exit.h||0)/2}
      : null;
    // 開始→脱出の直線（脱出ルート）からの距離。ルート上に
    // 居座って回避不能にならないよう回廊を空ける。
    const routeDistance=(px,py)=>{
      if(!exitPoint)return Infinity;
      const vx=exitPoint.x-start.x,vy=exitPoint.y-start.y;
      const len2=vx*vx+vy*vy||1;
      const t=Math.max(0,Math.min(1,
        ((px-start.x)*vx+(py-start.y)*vy)/len2));
      return Math.hypot(
        px-(start.x+vx*t),py-(start.y+vy*t));
    };
    const placementOk=(px,py,corridor)=>
      Math.hypot(px-start.x,py-start.y)>=1000&&
      (!exitPoint||Math.hypot(px-exitPoint.x,py-exitPoint.y)>=700)&&
      routeDistance(px,py)>=corridor&&
      !(typeof a.blocked==="function"&&a.blocked({x:px,y:py,r:spec.r}));
    let x=0,y=0,found=false;
    if(kind==="nest"&&nestZone&&placementOk(nestZone.x,nestZone.y,300)){
      x=nestZone.x;
      y=nestZone.y;
      found=true;
    }else{
      if(kind==="nest"){kind="brute";spec=BOSS_TYPES[kind];}
      // 回廊幅は見つからなければ段階的に緩める（出現自体は確率制
      // なので、置けなければ出ないだけでもよいが、なるべく出す）。
      for(const corridor of [450,300,150]){
        for(let attempt=0;attempt<200&&!found;attempt++){
          x=90+rng()*(width-180);
          y=90+rng()*(height-180);
          if(!placementOk(x,y,corridor))continue;
          found=true;
        }
        if(found)break;
      }
    }
    if(!found)return null;
    const boss={
      x,y,
      r:spec.r,
      hp:spec.hp,
      maxHp:spec.hp,
      speed:spec.speed,
      baseSpeed:spec.speed,
      role:spec.role||"melee",
      name:spec.name,
      boss:true,
      bossKind:kind,
      damage:spec.damage||0,
      contactDamage:spec.contactDamage,
      swingDamage:spec.swingDamage||20,
      slamDamage:spec.slamDamage||34,
      chargeDamage:spec.chargeDamage||24,
      range:spec.range,
      buildingId:null,
      visualType:"boss_"+kind,
      facingX:1,
      facingY:0,
      alerted:false,
      lastSeenX:null,
      lastSeenY:null,
      searchTimer:0,
      alertX:null,
      alertY:null,
      alertConfidence:0,
      alertTimer:0,
      alertRole:null,
      alertSource:null,
      alertShareTimer:0,
      detection:0
    };
    a.enemies.push(boss);
    return boss;
  }

  // 敵編成（2026-12-11）: 旧・出現順の巡回割り当て（全種ほぼ均等）をやめ、
  // 出現文脈で重み付けして選ぶ。総数は変えない（建物1体・大建物45%で2体・
  // 徘徊は日状態どおり）。重みは相対値で、文脈ごとに正規化される。
  //  - 小建物(w<200): 狭いので近接主体。狙撃はほぼ出ない。
  //  - 中建物(200<=w<300): 近接と武装兵が中心。
  //  - 大建物(w>=300): 射線が通るので武装兵・狙撃・魔法使いが増える。
  //  - 屋外（徘徊）: 狙撃・偵察が主体で、魔法使いは稀。
  // エリア補正（乗算）: 研究は魔法使い、工場は近接、住宅街は非武装、
  // 公園・畑は偵察（公園は狙撃も）、商店街は偵察・武装兵が多め。
  // 建物名補正（乗算）: 研究棟は魔法使い、格納庫・工場は武装兵、
  // 民家・住宅は非武装が多め。
  const ENEMY_COMPOSITION={
    small:{unarmed:34,melee:34,rifle:14,sniper:2,scout:10,caster:6},
    mid:{unarmed:22,melee:26,rifle:24,sniper:6,scout:14,caster:8},
    large:{unarmed:12,melee:22,rifle:28,sniper:14,scout:14,caster:10},
    outdoor:{unarmed:10,melee:16,rifle:24,sniper:20,scout:24,caster:6}
  };
  const ENEMY_AREA_WEIGHTS={
    "研究":{caster:2.2,rifle:1.2},
    "工場":{melee:1.3,unarmed:1.2,caster:.5},
    "住宅街":{unarmed:1.5,caster:.6,sniper:.6},
    "商店街":{scout:1.3,rifle:1.2},
    "公園":{scout:1.4,sniper:1.3,melee:.8},
    "畑":{scout:1.3,unarmed:1.2,caster:.7}
  };
  const ENEMY_BUILDING_WEIGHTS={
    "研究棟":{caster:1.5},
    "格納庫":{rifle:1.3},
    "工場":{rifle:1.3},
    "民家":{unarmed:1.4},
    "住宅":{unarmed:1.4}
  };
  // context: {building:{w,name,area}|null, areaKind:string|null}
  // building が null なら屋外。rng は 0..1 を返す関数。
  function enemyCompositionWeights(context){
    const building=context?.building||null;
    const base=!building
      ? ENEMY_COMPOSITION.outdoor
      : building.w>=300
        ? ENEMY_COMPOSITION.large
        : building.w>=200
          ? ENEMY_COMPOSITION.mid
          : ENEMY_COMPOSITION.small;
    const weights={...base};
    const apply=table=>{
      if(!table)return;
      for(const key of Object.keys(table)){
        if(weights[key]!==undefined)weights[key]*=table[key];
      }
    };
    apply(ENEMY_AREA_WEIGHTS[context?.areaKind||building?.area]);
    apply(ENEMY_BUILDING_WEIGHTS[building?.name]);
    return weights;
  }
  function pickEnemyType(context,rng){
    const weights=enemyCompositionWeights(context);
    let total=0;
    for(const t of C.enemyTypes)total+=Math.max(0,weights[t.key]||0);
    let roll=(typeof rng==="function"?rng():Math.random())*total;
    for(const t of C.enemyTypes){
      roll-=Math.max(0,weights[t.key]||0);
      if(roll<0)return t;
    }
    return C.enemyTypes[C.enemyTypes.length-1];
  }

  // 個別抽選の新規敵: 編成表から種別を引き、装備も個別に抽選する。
  // ポッド護衛・汚染変異体・脱出時襲撃が「先頭個体のクローン」で
  // 同種別・同装備に揃っていたのを解消するための共通入口。
  function spawnFreshEnemy(a,x,y,opts={}){
    const rng=opts.rng||Math.random;
    const e={
      x,y,r:15,hp:60,maxHp:60,speed:45,
      buildingId:opts.buildingId??null,
      visualType:"human",facingX:1,facingY:0,
      alerted:false,lastSeenX:null,lastSeenY:null,searchTimer:0,
      alertX:null,alertY:null,alertConfidence:0,alertTimer:0,
      alertRole:null,alertSource:null,alertShareTimer:0,
      detection:0,dead:false,loot:null,revealedLootCount:0
    };
    const t=pickEnemyType(
      {building:opts.building||null,areaKind:opts.areaKind||null},rng);
    if(t){
      Object.assign(e,t,{
        maxHp:t.hp,hp:t.hp,baseSpeed:t.speed,
        rangedTimer:rand(.3,1.5),
        aiming:false,aimTimer:0,aimTargetX:null,aimTargetY:null,
        aimLine:false,burstLeft:0,burstTimer:0,reloadTimer:0,
        homeX:x,homeY:y,patrolTargetX:null,patrolTargetY:null,
        patrolPauseTimer:rand(.5,2),
        swingState:null,swingTimer:0,swingAngle:0,
        strafeTimer:0,strafeTargetX:null,strafeTargetY:null,
        strafePending:false,
        spawnAreaKind:opts.areaKind||null,
        spawnBuildingName:opts.building?.name||null
      });
    }
    if(opts.alerted){
      e.alerted=true;
      e.alertX=opts.alertX;e.alertY=opts.alertY;
      e.lastSeenX=opts.alertX;e.lastSeenY=opts.alertY;
      e.alertConfidence=1;e.alertTimer=8;e.detection=1;
    }
    try{
      a.assignEnemyGear?.(e,rng,{
        areaKind:opts.areaKind||null,
        buildingName:opts.building?.name||null
      });
    }catch(_){}
    if(opts.eliteChance&&rng()<opts.eliteChance)makeElite(e);
    return e;
  }

  function addWorldLoot(){
    const a=A();if(!a?.world||C.populatedSeed===a.world.seed)return;C.populatedSeed=a.world.seed;
    const rng=Math.random;

    const placeWorldItem=(building,x)=>{
      const buildingContainers=(a.containers||[]).filter(
        container=>container?.buildingId===building.id
      );

      if(
        buildingContainers.length &&
        rng()<.88
      ){
        const shelves=buildingContainers.filter(
          container=>[
            "棚","部品棚","食料棚","薬品棚","書棚","キャビネット"
          ].includes(container.type)
        );
        const pool=shelves.length && rng()<.68
          ? shelves
          : buildingContainers;
        const container=
          pool[(rng()*pool.length)|0];

        if(!Array.isArray(container.preloadedLoot)){
          container.preloadedLoot=[];
        }

        delete x.x;
        delete x.y;
        x.containerId=container.id;
        container.preloadedLoot.push(x);
        return;
      }

      a.items.push({
        ...x,
        x:rand(building.x+25,building.x+Math.max(25,building.w-25)),
        y:rand(building.y+25,building.y+Math.max(25,building.h-25)),
        buildingId:building.id,
        taken:false
      });
    };

    for(const b of a.world.buildings){
      const count=2+(rng()>.55?1:0);
      for(let i=0;i<count;i++){
        let x=
          window.EFRBaseParts?.randomStandalonePartItem?.(
            rng
          ) || null;

        if(!x){
          const roll=rng();

          if(roll<.18)x=weapon(C.weapons[(rng()*C.weapons.length)|0][0]);
          else if(roll<.30){const am=C.ammo[(rng()*C.ammo.length)|0];x=item(am[0],"ammo",{amount:6+((rng()*18)|0),weight:am[1]})}
        else if(roll<.43)x=item(["包帯","止血剤","救急キット"][(rng()*3)|0],"heal",{value:[20,35,70][(rng()*3)|0],weight:1});
        else {
          const materialName=selectMaterialForBuilding(b,rng);

          x=item(
            materialName,
            "material",
            {
              weight:1,
              rarity:C.materialRarity(materialName)
            }
          );
        }
        }
        if(x)placeWorldItem(b,x);
      }
    }

    // 研究対象レシピから、このマップの設計図を0～3枚生成する。
    // 既に生成済み・解放済み・研究済みのレシピも候補に含め、
    // 探索ごとに設計図が再出現する可能性を持たせる。
    const researchApi=window.EFRContentExpansion;
    const recipes=researchApi?.recipes||[];
    const blueprintCandidates=recipes.filter(r=>
      r?.researchable!==false
    );

    const blueprintCount=Math.floor(rng()*4);

    for(let blueprintIndex=0;
        blueprintIndex<blueprintCount &&
        blueprintCandidates.length &&
        a.world.buildings.length;
        blueprintIndex++){
      const recipe=
        blueprintCandidates[(rng()*blueprintCandidates.length)|0];
      const building=
        a.world.buildings[(rng()*a.world.buildings.length)|0];

      placeWorldItem(building,{
        name:"設計図："+String(recipe.name||""),
        kind:"blueprint",
        recipeId:String(recipe.id||""),
        slots:1,
        weight:.2
      });
    }

    // Upgrade existing enemies into roles without replacing their core AI.
    // 種別は出現文脈（建物サイズ・建物名・エリア／屋外）で重み付けして選ぶ。
    const buildingById=new Map((a.world.buildings||[]).map(b=>[b.id,b]));
    a.enemies.forEach(e=>{
      const building=e.buildingId!=null?buildingById.get(e.buildingId)||null:null;
      const areaKind=building
        ? building.area
        : (a.world.areas||[]).find(area=>
            e.x>=area.x&&e.x<area.x+area.w&&e.y>=area.y&&e.y<area.y+area.h
          )?.kind||null;
      const t=pickEnemyType({building,areaKind},rng);
      Object.assign(e,t,{maxHp:t.hp,hp:t.hp,baseSpeed:t.speed,rangedTimer:rand(.3,1.5),aiming:false,aimTimer:0,aimTargetX:null,aimTargetY:null,aimLine:false,burstLeft:0,burstTimer:0,reloadTimer:0,lastShotX:null,lastShotY:null,homeX:e.x,homeY:e.y,patrolTargetX:null,patrolTargetY:null,patrolPauseTimer:rand(.5,2),swingState:null,swingTimer:0,swingAngle:0,strafeTimer:0,strafeTargetX:null,strafeTargetY:null,strafePending:false,spawnAreaKind:areaKind,spawnBuildingName:building?.name||null});
      // 種別を振り直したので導出の基礎値は捕捉し直す。
      delete e.baseDamage;
      delete e.baseContactDamage;
      delete e.baseMaxHp;
      delete e.appliedTier;
      if(!e.efrContaminationMutant&&!e.trainingDummy&&rng()<ELITE_CHANCE)makeElite(e);
    });
    // 敵の装備: 種別・エリア文脈のクラス重みで実武器を持ち、攻撃・AIは
    // 武器クラスから導出する（assignEnemyGear。倒せば死体から回収できる）。
    a.enemies.forEach(e=>{
      try{
        a.assignEnemyGear?.(e,rng,{
          areaKind:e.spawnAreaKind,
          buildingName:e.spawnBuildingName
        });
      }catch(_){}
    });
    spawnBoss(a,rng,bossDayActive());
  }
  // 敵の遠距離攻撃。照準時間・周期・バースト・散弾・マガジン/リロード・
  // 弾速・減衰はすべて装備武器のクラス導出（e.weaponProfile）に従う。
  // 照準開始時点で狙点を固定し、発射後に追尾しない（従来どおり）。
  // スナイパー/ボルトは照準線（aimLine）、弓/クロスボウは溜め
  // （chargeTelegraph）の予告状態を持つ。
  function clearEnemyAim(e){
    e.aiming=false;
    e.aimTimer=0;
    e.aimTargetX=null;
    e.aimTargetY=null;
    e.aimLine=false;
  }

  function enemyShotDamage(e,profile){
    return Math.max(
      1,
      Math.round(
        (Number(profile?.damage ?? e.damage)||1)*
        (Number(e.buffTimer||0)>0?1.3:1)*
        (Number(e.attackDownTimer||0)>0
          ? Math.max(
              0,
              Math.min(1,Number(e.attackDownMultiplier)||.7)
            )
          : 1)
      )
    );
  }

  const ENEMY_ELEMENT_COLORS={
    fire:"#ff8a4c",ice:"#8fd8ff",lightning:"#ffe66b",earth:"#c9a06b",
    wind:"#b8f0c8",water:"#6bb8ff",shadow:"#9a6be8",holy:"#fff3b0",
    poison:"#9be15d",star:"#ffd1f2",arcane:"#b16be8"
  };

  function fireEnemyWeapon(e,profile,targetX,targetY){
    const a=A();
    const weapon=e.gear?.weapon||null;
    const baseAngle=Math.atan2(targetY-e.y,targetX-e.x);
    const muzzleOffset=(Number(e.r)||10)+2;
    const pellets=Math.max(1,profile.pellets||1);
    const isBow=profile.class==="bow"||profile.class==="crossbow";

    for(let i=0;i<pellets;i++){
      const spread=pellets>1
        ? (Math.random()*2-1)*(profile.pelletSpread||.13)
        : (Math.random()*2-1)*(profile.aimSpread||0);
      const angle=baseAngle+spread;
      const vx=Math.cos(angle),vy=Math.sin(angle);
      C.projectiles.push({
        x:e.x+vx*muzzleOffset,
        y:e.y+vy*muzzleOffset,
        vx,
        vy,
        speed:profile.projectileSpeed||enemyProjectileSpeed(e),
        range:Math.max(0,(Number(profile.range)||0)-muzzleOffset),
        traveled:0,
        damage:enemyShotDamage(e,profile),
        falloffStart:profile.falloff?.start,
        falloffFloor:profile.falloff?.floor,
        ownerEntity:e,
        owner:"enemy",
        radius:isBow?2.2:1.8,
        isBow,
        weaponClass:profile.class,
        penLevel:profile.penLevel ?? null,
        element:profile.element||null,
        rider:profile.rider||null,
        color:profile.class==="staff"
          ? (ENEMY_ELEMENT_COLORS[profile.element]||"#b16be8")
          : profile.class==="sniper"||profile.class==="bolt"
            ? "#ffb46e"
            : isBow
              ? "#e2dfc8"
              : "#f16b5b"
      });
    }

    // マガジン消費（弓/クロスボウは周期に装填を含むため消費しない）。
    if(weapon&&profile.magSize>1){
      weapon.ammo=Math.max(0,(Number(weapon.ammo)||0)-1);
    }
    e.lastShotX=targetX;
    e.lastShotY=targetY;
    a?.addScreenShake?.(.7,.08);
    playEnemyShotSound(e,profile.class);
  }

  function finishEnemyCycle(e,profile){
    // 撃った直後は横移動して位置を変える（移動自体は game.js 側）。
    e.strafePending=true;
    const weapon=e.gear?.weapon||null;
    if(
      weapon&&profile.magSize>1&&
      (Number(weapon.ammo)||0)<=0&&profile.reloadTime>0
    ){
      // 空マガジン: リロード中は照準できない。終われば満タン。
      e.reloadTimer=profile.reloadTime;
      e.rangedTimer=0;
      playEnemyReload(e);
    }else{
      e.rangedTimer=profile.cycleCooldown||1.5;
    }
  }

  function enemyCombat(e,dt){
    const a=A(),p=a?.player;
    if(!a||!p||e.dead)return;
    const step=Math.max(0,Number(dt)||0);

    const profile=e.weaponProfile;

    // リロードは視認が切れても進む（照準はしない）。
    if(
      profile?.category==="ranged"&&
      Number(e.reloadTimer||0)>0&&
      !e.boss&&
      !(Number(e.freezeTimer||0)>0)
    ){
      e.reloadTimer=Math.max(0,e.reloadTimer-step);
      clearEnemyAim(e);
      if(e.reloadTimer<=0&&e.gear?.weapon){
        e.gear.weapon.ammo=profile.magSize;
      }
      return;
    }

    // 遠距離ボスの予告状態（段階6）は game.js が持ち、ここでは
    // 照準表示を消さない。
    if(e.boss&&e.bossTelegraph)return;
    // 怯み中は照準が止まる。通常命中（partial）では照準進捗の
    // 半分が残り、重い一撃（full）だけが完全リセットする。
    // aimTimer は残り時間のカウントダウンなので、進捗
    // (aimDuration-aimTimer) を半分にして残りへ戻す。
    if(!e.boss&&Number(e.flinchTimer||0)>0){
      if(e.aimInterrupt==="partial"&&e.aiming){
        const total=Math.max(0,Number(e.aimDuration)||0);
        const remain=Math.max(0,Number(e.aimTimer)||0);
        if(total>0)e.aimTimer=total-(total-remain)*.5;
      }else{
        clearEnemyAim(e);
      }
      e.aimInterrupt=null;
      e.burstLeft=0;
      return;
    }
    if(
      e.boss||
      Number(e.freezeTimer||0)>0||
      !a.enemyCanSeePlayer(e)||
      ((Number(e.detection)||0)<1&&!e.trainingDummy)
    ){
      clearEnemyAim(e);
      e.burstLeft=0;
      return;
    }

    if(!profile||profile.category!=="ranged"){
      // 近接クラス（または武器なし）は game.js の予告振りが担当。
      clearEnemyAim(e);
      e.burstLeft=0;
      return;
    }

    // バースト継続（SMGの3点バースト等）。狙点は照準時の固定点。
    if(Number(e.burstLeft||0)>0){
      e.burstTimer=Math.max(0,(Number(e.burstTimer)||0)-step);
      if(e.burstTimer<=0){
        fireEnemyWeapon(
          e,profile,
          Number.isFinite(e.burstTargetX)?e.burstTargetX:p.x,
          Number.isFinite(e.burstTargetY)?e.burstTargetY:p.y
        );
        e.burstLeft--;
        e.burstTimer=profile.burstInterval||.12;
        if(e.burstLeft<=0)finishEnemyCycle(e,profile);
      }
      return;
    }

    // 注意引き中はペットを狙う。
    const aggroPet=
      e.aggroTarget==="pet"&&Number(e.aggroTimer||0)>0
        ? window.EFRPet?.getAggroPetState?.()
        : null;
    const aimEntity=aggroPet||p;
    const d=Math.hypot(aimEntity.x-e.x,aimEntity.y-e.y)||1;
    e.rangedTimer=Math.max(0,(Number(e.rangedTimer)||0)-step);

    if(d>Number(profile.range)||e.rangedTimer>0){
      clearEnemyAim(e);
      return;
    }

    if(!e.aiming){
      e.aiming=true;
      e.aimTimer=Math.max(0,Number(profile.aimTime)||0);
      e.aimDuration=e.aimTimer;
      e.aimTargetX=aimEntity.x;
      e.aimTargetY=aimEntity.y;
      e.aimLine=!!profile.aimLine;
      e.chargeTelegraph=!!profile.chargeTelegraph;
      // 詠唱開始の共鳴（侵略者の攻撃開始が音で分かる）。
      if(profile.class==="staff")playEnemyCast(e);
      return;
    }

    e.aimTimer=Math.max(0,(Number(e.aimTimer)||0)-step);
    if(e.aimTimer>0)return;

    const targetX=Number.isFinite(e.aimTargetX)?e.aimTargetX:p.x;
    const targetY=Number.isFinite(e.aimTargetY)?e.aimTargetY:p.y;
    clearEnemyAim(e);

    fireEnemyWeapon(e,profile,targetX,targetY);
    if((profile.burst||1)>1){
      e.burstLeft=profile.burst-1;
      e.burstTimer=profile.burstInterval||.12;
      e.burstTargetX=targetX;
      e.burstTargetY=targetY;
    }else{
      finishEnemyCycle(e,profile);
    }
  }

  function updateCombatProjectiles(dt){
    const a=A();
    if(!a)return;
    const frameTime=Math.max(0,Number(dt)||0);

    for(let i=C.projectiles.length-1;i>=0;i--){
      const projectile=C.projectiles[i];
      const range=Math.max(0,Number(projectile.range)||0);
      const traveled=Math.max(0,Number(projectile.traveled)||0);
      const remaining=range-traveled;
      if(remaining<=0){
        C.projectiles.splice(i,1);
        continue;
      }

      const distance=Math.min(
        Math.max(0,Number(projectile.speed)||0)*frameTime,
        remaining
      );
      if(distance<=0)continue;

      const steps=Math.max(1,Math.ceil(distance/3));
      const stepLength=distance/steps;
      let remove=false;

      for(let step=0;step<steps;step++){
        const nextX=projectile.x+projectile.vx*stepLength;
        const nextY=projectile.y+projectile.vy*stepLength;
        const radius=Math.max(.5,Number(projectile.radius)||1.5);

        // Resolve the wall first at each substep, so a target behind cover is never hit.
        if(a.blocked?.({x:nextX,y:nextY,r:radius,cover:true,pierceCover:!!projectile.pierceCover})){
          burst(nextX,nextY,projectile.owner==="enemy"?2:4,"wall");
          remove=true;
          break;
        }

        projectile.x=nextX;
        projectile.y=nextY;
        projectile.traveled+=stepLength;

        // 燃料ドラムはプレイヤーの弾で起爆（敵弾では起爆しない）。
        if(
          projectile.owner==="player" &&
          a.igniteFuelDrumAt?.(nextX,nextY)
        ){
          remove=true;
          break;
        }

        if(projectile.owner==="player"){
          for(const target of a.enemies||[]){
            if(target.dead)continue;
            const targetRadius=(Number(target.r)||12)+radius;
            if(Math.hypot(target.x-nextX,target.y-nextY)>targetRadius)continue;

            // 装備オプション（貫通）: 既に貫通で当てた敵は再ヒットさせない
            if(projectile.optHitSet?.has(target))continue;

            // Keep the established stealth rule: a successful hit breaks concealment.
            if((a.player?.petStealthTimer||0)>0)a.player.petStealthTimer=0;
            // 集中射撃（銃士キーストーン）: 同じ敵に命中させるたび
            // ダメージ +3%（最大+30%）。スタックは敵ごとに保持し、
            // 1射撃（ショットガンの全ペレット）で1つだけ増える。
            let focusMult=1;
            if(a.jobWheelEffects?.()?.focusFire){
              const stacks=Math.min(10,Number(target.focusStacks)||0);
              focusMult=1+stacks*.03;
              const sid=projectile.shotId!==undefined?projectile.shotId:projectile;
              if(target.focusShotId!==sid){
                target.focusShotId=sid;
                target.focusStacks=stacks+1;
              }
            }
            const rangedDamage=
              projectile.damage*falloffMultiplier(projectile);
            const outgoingDamage=(window.EFRMagic?.modifyOutgoingDamage?.(
              rangedDamage,
              a.player
            ) ?? rangedDamage)*((!target.alerted && (Number(target.detection)||0)<1)
              ? (a.jobWheelEffects?.()?.unseenDamageMultiplier||1)
              : 1)*focusMult;
            // 装備オプション: 状況補正とクリティカル
            const hitInfo={};
            const optDamage=
              window.EFREquipmentOptions?.modifyOutgoingHit?.(
                projectile.optSource,
                target,
                outgoingDamage,
                hitInfo
              ) ?? outgoingDamage;
            const result=a.resolveEnemyDamage?.(
              target,
              optDamage,
              {
                penLevel:projectile.penLevel,
                ammoKind:projectile.ammoKind,
                crit:!!hitInfo.crit,
                injury:"bullet",
                // 防具で完全に止められた弾（すり抜け0%）は出血しない。
                penetrated:
                  projectile.penLevel==null||
                  (a.enemyGearReduction?.(target)||0)<=0||
                  window.EFRWeaponClass.armorPenetrationRatio(
                    projectile.penLevel,
                    a.enemyArmorProtectionLevel?.(target)||0
                  )>0
              }
            );

            // 焼夷弾: 命中に燃焼を付与する（3秒、毎秒4ダメージ相当）。
            if(
              projectile.ammoKind==="INC" &&
              result &&
              !result.killed &&
              target &&
              !target.dead
            ){
              target.burnTimer=Math.max(Number(target.burnTimer)||0,3);
              target.burnDamage=Math.max(Number(target.burnDamage)||0,4);
            }

            // 装備オプション: 吸血・状態異常付与・解体屋
            window.EFREquipmentOptions?.afterOutgoingHit?.(
              projectile.optSource,
              target,
              result?.applied || 0,
              !!result?.killed
            );

            if(
              result?.killed &&
              a.equippedWeapon?.()?.kind==="firearm"
            ){
              a.awardJobActionXP?.("firearmKill");
            }

            if(result?.killed){
              burstDir(projectile.x,projectile.y,
                Math.atan2(projectile.vy,projectile.vx),18,"death");
            }else{
              burstDir(projectile.x,projectile.y,
                Math.atan2(projectile.vy,projectile.vx),8,"impact");
              // クリティカル時は専用音（resolveEnemyDamage側）に任せる
              if(!hitInfo.crit)tone(75,.045,"square",.035);
            }

            // ノックバック: 武器値（ショットガン等、段階4で接続）と
            // 装備オプション（衝撃弾）の固定値を合算して押し出す。
            const optModsHit=
              window.EFREquipmentOptions?.modsFor?.(
                projectile.optSource
              );
            const knockbackTotal=
              Math.max(0,Number(projectile.knockback)||0)+
              Math.max(0,Number(optModsHit?.knockbackFlat)||0);
            if(!target.dead && knockbackTotal>0){
              // 瞬間移動ではなく速度として与え、game.js 側で
              // exp(-10*dt) 減衰しながら滑らせる。積分量が
              // knockbackTotal px になるよう初速は10倍。
              target.kx=(Number(target.kx)||0)+
                projectile.vx*knockbackTotal*10;
              target.ky=(Number(target.ky)||0)+
                projectile.vy*knockbackTotal*10;
            }

            // 装備オプション（貫通）: 残り貫通回数があれば弾を消さない
            if(
              projectile.optPierce &&
              projectile.optPierce.count>0
            ){
              projectile.optPierce.count--;
              projectile.damage=Math.max(
                1,
                Math.round(
                  projectile.damage*projectile.optPierce.ratio
                )
              );
              (projectile.optHitSet ??= new Set()).add(target);
            }else{
              remove=true;
            }
            break;
          }
          if(remove)break;
        }else{
          // 敵弾は注意引き中のペットにも当たる（0.6倍）。
          const petState=
            projectile.ownerEntity?.aggroTarget==="pet"
              ? window.EFRPet?.getAggroPetState?.()
              : null;
          if(
            petState &&
            Math.hypot(petState.x-nextX,petState.y-nextY)<=14+radius
          ){
            petState.hp-=projectile.damage*.6;
            petState.hitPulse=1;
            burst(nextX,nextY,3,"hit");
            remove=true;
            break;
          }
          const target=a.player;
          if(target&&Math.hypot(target.x-nextX,target.y-nextY)<=(Number(target.r)||10)+radius){
            const hitSlot=window.EFRDurability?.resolveHitLocation?.()||"chest";
            const armorReduction=window.EFRDurability?.getArmorReduction?.(hitSlot)||0;
            const outgoingDamage=window.EFRMagic?.modifyOutgoingDamage?.(
              projectile.damage*falloffMultiplier(projectile),
              projectile.ownerEntity
            ) ?? projectile.damage*falloffMultiplier(projectile);
            // 敵→プレイヤー貫通（段階6）: 部位抽選（頭20/胴60/脚20）
            // →その部位の軽減＋防護レベル（盾は防護3で大きい方）
            // →貫通のすり抜け（0/50/75/100%）＋止められた分の
            // 8%鈍器・最低1 →魔法（防御バフ/バリア）→食事・
            // スキル%→オプション%。杖弾は penLevel なしで従来どおり
            // 軽減を引き、代わりに属性ライダーが付く。
            const penResult=
              projectile.penLevel!=null
                ? window.EFRWeaponClass.penetratedArmorDamage(
                    Number(outgoingDamage||1),
                    armorReduction,
                    projectile.penLevel,
                    window.EFRDurability
                      ?.getArmorProtectionLevel?.(hitSlot)||0
                  )
                : null;
            const baseIncomingDamage=penResult
              ? penResult.damage
              : Math.max(1,Number(outgoingDamage||1)-armorReduction);
            const incomingDamage=window.EFRMagic?.modifyIncomingDamage?.(
              target,
              baseIncomingDamage
            ) ?? baseIncomingDamage;
            const foodReduction=Math.max(0,Number(target.foodBuff?.damageReduction)||0);
            const drinkReduction=Math.max(0,Number(target.drinkBuff?.damageReduction)||0);
            const totalReduction=Math.min(.75,foodReduction+drinkReduction);
            const wheelFx=a.jobWheelEffects?.();
            const lowHpMult=(wheelFx && (Number(target.hp)||0)<=Math.max(1,Number(target.maxHp)||100)*0.3)
              ? (wheelFx.lowHpDamageTakenMultiplier||1)
              : 1;
            let reducedDamage=Math.max(
              1,
              Math.round(Number(incomingDamage||0)*(1-totalReduction)*(wheelFx?.damageTakenMultiplier||1)*lowHpMult)
            );
            // 不死の霊薬（錬金術師キーストーン）: 弾の直撃でも致死をHP1で耐える
            if(
              wheelFx?.undyingElixir &&
              !target.undyingUsed &&
              (Number(target.hp)||0)>1 &&
              reducedDamage>=(Number(target.hp)||0)
            ){
              target.undyingUsed=true;
              reducedDamage=(Number(target.hp)||0)-1;
              a.logMessage?.("不死の霊薬が身を守った");
            }
            // 防具オプション: %軽減・回避・反射・不屈
            reducedDamage=
              window.EFREquipmentOptions?.modifyIncomingHit?.(
                reducedDamage,
                projectile.ownerEntity
              ) ?? reducedDamage;
            // 濡れ中のプレイヤーは敵の雷に弱い（雨の駆け引き）。
            if(
              projectile.element==="lightning" &&
              Number(target.wetTimer||0)>0
            )reducedDamage=Math.round(reducedDamage*1.3);
            target.hp-=reducedDamage;
            // 体の壊れ方: 弾は出血しうる。杖弾（魔法）は出血しない。
            // 防具で止められた分（すり抜け0%）も出血しない。
            a.rollPlayerInjury?.({
              damage:reducedDamage,
              kind:
                projectile.penLevel!=null||projectile.isBow
                  ? "bullet"
                  : projectile.weaponClass==="staff"||
                      projectile.element||
                      projectile.rider
                    ? "magic"
                    : "bullet",
              hitSlot,
              penetrated:penResult?penResult.ratio>0:true
            });
            // 属性ライダー（段階6）: 実際にダメージが通った命中
            // だけに付く（回避オプションで0なら付かない）。持続は
            // 重ね掛けせず上限で切る。表示は既存のデバフチップ。
            if(reducedDamage>0&&projectile.rider?.effect){
              const appliedRider=
                window.EFRWeaponClass.applyEnemyRider(
                  target,projectile.rider);
              if(appliedRider.knockback>0){
                const nx=target.x+projectile.vx*appliedRider.knockback;
                const ny=target.y+projectile.vy*appliedRider.knockback;
                if(!a.blocked?.({x:nx,y:ny,r:target.r})){
                  target.x=nx;
                  target.y=ny;
                }
              }
            }
            {
              const srcEnt=projectile.ownerEntity;
              const srcOk=srcEnt&&Number.isFinite(Number(srcEnt.x))&&Number.isFinite(Number(srcEnt.y));
              a.notePlayerDamageDirection?.(
                srcOk?Number(srcEnt.x):projectile.x,
                srcOk?Number(srcEnt.y):projectile.y,
                reducedDamage
              );
            }
            window.EFRDurability?.damageArmor?.(1,hitSlot);
            window.EFRDurability?.damageShield?.(1);
            C.texts.push({x:target.x,y:target.y-20,t:"被弾",life:.5});
            burst(target.x,target.y,5,"hit");
            remove=true;
            break;
          }
        }

        if(projectile.traveled>=range){
          remove=true;
          break;
        }
      }

      if(remove)C.projectiles.splice(i,1);
    }
  }

  function update(dt){
    const a=A();

    if(
      !a ||
      (
        !a.running &&
        !window.EFRTraining?.isActive?.()
      )
    )return;

    if(C.reloadState){
      C.reloadState.remaining-=Math.max(
        0,
        Number(dt)||0
      );

      if(C.reloadState.remaining<=0){
        finishReload();
      }
    }

    // ポンプ回復（段階4）: 中間で「カチャ」、終わりで「コン」。
    if(C.pumpRemaining>0){
      const before=C.pumpRemaining;
      C.pumpRemaining=Math.max(0,C.pumpRemaining-(Number(dt)||0));
      if(C.pumpSoundStage===0&&before>.19&&C.pumpRemaining<=.19){
        C.pumpSoundStage=1;
        tone(320,.04,"square",.02);
      }
      if(C.pumpRemaining<=0&&C.pumpSoundStage===1){
        C.pumpSoundStage=2;
        tone(210,.05,"square",.025);
      }
    }

    updateAimStability(dt);

    // チャージ解放（段階5）: 最後のソースが離れたら確定する。
    // 最小溜め未満はキャンセル（弾を消費しない）。クールダウン中
    // の解放は明けてから撃つ（溜め割合は解放時点で固定）。
    if(C.charge){
      const state=attackInputState();
      if(!state.held&&state.releaseSeq>C.charge.releaseSeqAtStart){
        const heldMs=Math.max(
          0,
          state.lastReleaseAt-C.charge.startedAt
        );
        const params=window.EFRWeaponClass.chargeShotParams(
          C.charge.profile,
          heldMs
        );
        C.charge=null;
        if(!params){
          tone(160,.05,"sine",.012);
        }else if((a.attackTimer||0)>0){
          C.chargePending=params;
        }else{
          fire({chargeParams:params});
        }
      }
    }
    if(C.chargePending&&(a.attackTimer||0)<=0){
      const params=C.chargePending;
      C.chargePending=null;
      fire({chargeParams:params});
    }

    // 先行入力（クールダウン中の押し）とバーストの撃ち切りは
    // 保持が終わっていてもここで進める（段階4）。
    if(
      fireGate().hasPending(attackInputState(),performance.now()) &&
      a.equippedWeapon?.()?.kind==="firearm"
    ){
      fire();
    }

    updateCombatProjectiles(dt);
    addWorldLoot();
    for(const e of a.enemies)enemyCombat(e,dt);
    for(const p of C.particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=.93;p.vy*=.93;p.life-=dt}
    for(const t of C.trails)t.life-=dt;for(const t of C.texts){t.y-=22*dt;t.life-=dt}
    C.particles=C.particles.filter(p=>p.life>0);C.trails=C.trails.filter(t=>t.life>0);C.texts=C.texts.filter(t=>t.life>0);
  }
  function draw(){
    const a=A();if(!a?.world)return;const ctx=a.ctx;
    const p=a.player,w=a.equippedWeapon(),ang=Math.atan2(p.facingY,p.facingX),range=w?.range||42;

    ctx.save();
    // Environmental depth pass.
    for(const b of a.world.buildings){
      ctx.save();ctx.globalAlpha=.18;ctx.fillStyle="#000";ctx.fillRect(b.x+6,b.y+8,b.w,b.h);ctx.restore();
      ctx.strokeStyle="rgba(210,200,180,.18)";ctx.strokeRect(b.x+3,b.y+3,b.w-6,b.h-6);
      if(a.player.inside===b){ctx.strokeStyle="rgba(220,205,170,.5)";ctx.lineWidth=2;ctx.strokeRect(b.x+17,b.y+17,b.w-34,b.h-34);ctx.lineWidth=1;}
    }
    // 照準は game.js 側の1つだけ（2重照準の整理、2026-12-14）。
    // チャージ収束インジケータ（段階5）: 照準点の輪が溜め割合で
    // 縮み、最大溜めで色が変わる。弓=緑、スナイパー/ボルト=水色。
    if(C.charge){
      const ratio=chargeRatio();
      const cx=p.x+p.facingX*76;
      const cy=p.y+p.facingY*76;
      const ringR=26-18*ratio;
      const full=ratio>=.999;
      ctx.strokeStyle=full
        ? "rgba(255,220,120,.95)"
        : C.charge.profile.class==="bow"
          ? "rgba(140,230,160,.85)"
          : "rgba(140,220,255,.85)";
      ctx.lineWidth=full?3:2;
      ctx.beginPath();
      ctx.arc(cx,cy,ringR,-Math.PI/2,-Math.PI/2+Math.PI*2*ratio);
      ctx.stroke();
      ctx.lineWidth=1;
    }
    // Telegraph the locked aim point before an enemy projectile is fired.
    for(const e of a.enemies||[]){
      if(
        e.dead ||
        !e.aiming ||
        !Number.isFinite(e.aimTargetX) ||
        !Number.isFinite(e.aimTargetY)
      ){
        continue;
      }

      const target={x:e.aimTargetX,y:e.aimTargetY};
      const targetDistance=Math.hypot(target.x-e.x,target.y-e.y);
      if(!Number.isFinite(targetDistance)||targetDistance<=1)continue;
      if(typeof a.blocked!=="function")continue;

      const aimDuration=Math.max(.01,Number(e.aimDuration)||Number(e.aimTime)||.01);
      const progress=Math.max(
        0,
        Math.min(1,1-(Number(e.aimTimer)||0)/aimDuration)
      );
      const aimSpread=Math.max(0,Number(e.aimSpread)||0);
      const spreadRadius=Math.max(
        5,
        Math.min(18,Math.tan(aimSpread)*targetDistance)
      );
      const warningColor=e.aimLine
        ? "#ff765f"
        : e.chargeTelegraph
          ? "#ffd36a"
          : "#ef5b5b";

      const aimAngle=Math.atan2(target.y-e.y,target.x-e.x);
      const segmentCount=Math.max(
        8,
        Math.min(24,Math.ceil(2*aimSpread*targetDistance/6))
      );
      const sectorPoints=[];
      const rayStep=12;

      // Trace each angle only to the first wall/building collision.
      for(let i=0;i<=segmentCount;i++){
        const rayAngle=aimAngle-aimSpread+(2*aimSpread)*(i/segmentCount);
        const rayX=Math.cos(rayAngle);
        const rayY=Math.sin(rayAngle);
        let rayDistance=targetDistance;
        let previousDistance=0;

        for(
          let testDistance=Math.min(rayStep,targetDistance);
          ;
          testDistance=Math.min(targetDistance,testDistance+rayStep)
        ){
          const testPoint={
            x:e.x+rayX*testDistance,
            y:e.y+rayY*testDistance,
            r:0,
            cover:true
          };

          if(a.blocked(testPoint)){
            let low=previousDistance;
            let high=testDistance;

            for(let iteration=0;iteration<4;iteration++){
              const middle=(low+high)/2;
              const middlePoint={
                x:e.x+rayX*middle,
                y:e.y+rayY*middle,
                r:0,
                cover:true
              };

              if(a.blocked(middlePoint)){
                high=middle;
              }else{
                low=middle;
              }
            }

            rayDistance=low;
            break;
          }

          previousDistance=testDistance;
          if(testDistance>=targetDistance)break;
        }

        sectorPoints.push({
          x:e.x+rayX*rayDistance,
          y:e.y+rayY*rayDistance
        });
      }

      const centerVisible=
        typeof a.hasLineOfSight==="function" &&
        a.hasLineOfSight(e,target);

      ctx.save();
      ctx.fillStyle="#ff4141";
      ctx.globalAlpha=.08+.14*progress;
      ctx.beginPath();
      ctx.moveTo(e.x,e.y);
      for(const point of sectorPoints){
        ctx.lineTo(point.x,point.y);
      }
      ctx.closePath();
      ctx.fill();

      // Both spread boundaries stop at their clipped ray endpoints.
      ctx.strokeStyle="#ff6565";
      ctx.lineWidth=1;
      ctx.globalAlpha=.34+.26*progress;
      ctx.beginPath();
      ctx.moveTo(e.x,e.y);
      ctx.lineTo(sectorPoints[0].x,sectorPoints[0].y);
      const lastPoint=sectorPoints[sectorPoints.length-1];
      ctx.moveTo(e.x,e.y);
      ctx.lineTo(lastPoint.x,lastPoint.y);
      ctx.stroke();

      // Never draw a center warning line or target marker through cover.
      if(centerVisible){
        // 狙撃/ボルトは照準線を実線で太く引く（射線から外れる合図）。
        // 弓/クロスボウは溜めとして敵の周りの輪が縮む。
        ctx.strokeStyle=warningColor;
        ctx.lineWidth=e.aimLine?2.2:1.4;
        ctx.globalAlpha=e.aimLine?.45+.5*progress:.28+.4*progress;
        if(!e.aimLine)ctx.setLineDash([7,5]);
        ctx.beginPath();
        ctx.moveTo(e.x,e.y);
        ctx.lineTo(target.x,target.y);
        ctx.stroke();
        ctx.setLineDash([]);
        if(e.chargeTelegraph){
          ctx.lineWidth=2;
          ctx.globalAlpha=.35+.55*progress;
          ctx.beginPath();
          ctx.arc(e.x,e.y,26-12*progress,0,Math.PI*2);
          ctx.stroke();
        }

        ctx.lineWidth=1.6;
        ctx.globalAlpha=.8;
        ctx.beginPath();
        ctx.arc(target.x,target.y,spreadRadius,0,Math.PI*2);
        ctx.stroke();

        ctx.lineWidth=2;
        ctx.globalAlpha=.45+.5*progress;
        ctx.beginPath();
        ctx.arc(
          target.x,
          target.y,
          spreadRadius+4,
          -Math.PI/2,
          -Math.PI/2+Math.PI*2*progress
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    // 遠距離ボスの召喚予告（段階6）: 足元の輪が縮んで召喚が来る。
    for(const e of a.enemies||[]){
      if(e.dead||!e.bossSummonTelegraph)continue;
      const tg=e.bossSummonTelegraph;
      const progress=Math.max(
        0,Math.min(1,1-(Number(tg.timer)||0)/
          Math.max(.01,Number(tg.duration)||.8)));
      ctx.save();
      ctx.strokeStyle="#c89aff";
      ctx.lineWidth=2.5;
      ctx.globalAlpha=.35+.55*progress;
      ctx.beginPath();
      ctx.arc(e.x,e.y,(Number(e.r)||28)+34-22*progress,0,Math.PI*2);
      ctx.stroke();
      ctx.globalAlpha=.10+.16*progress;
      ctx.fillStyle="#9a6be8";
      ctx.beginPath();
      ctx.arc(e.x,e.y,(Number(e.r)||28)+12,0,Math.PI*2);
      ctx.fill();
      ctx.restore();
    }

    // 近接の予告振り: 振る方向は予告開始時点で固定（game.js swingAngle）。
    // 扇は swingRange まで、予告が進むほど濃くなる。振った直後（recover）も
    // 薄く残して、どこを薙いだか分かるようにする。
    for(const e of a.enemies||[]){
      if(e.dead||e.boss)continue;
      if(e.swingState!=="windup"&&e.swingState!=="recover")continue;
      const windup=Math.max(.01,Number(e.swingWindup)||.4);
      const progress=e.swingState==="windup"
        ? Math.max(0,Math.min(1,1-(Number(e.swingTimer)||0)/windup))
        : 1;
      const arc=Math.max(.2,Number(e.swingArc)||1.4);
      const range=Math.max(10,Number(e.swingRange)||52);
      const angle=Number(e.swingAngle)||0;
      ctx.save();
      ctx.fillStyle="#ff8a3d";
      ctx.globalAlpha=e.swingState==="windup"?.10+.22*progress:.16;
      ctx.beginPath();
      ctx.moveTo(e.x,e.y);
      ctx.arc(e.x,e.y,range,angle-arc/2,angle+arc/2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle="#ffb46e";
      ctx.lineWidth=1.6;
      ctx.globalAlpha=e.swingState==="windup"?.35+.45*progress:.3;
      ctx.beginPath();
      ctx.arc(e.x,e.y,range,angle-arc/2,angle+arc/2);
      ctx.stroke();
      ctx.restore();
    }

    for(const t of C.trails){ctx.globalAlpha=Math.max(0,t.life/t.max);ctx.strokeStyle=t.hit?"#ffd36a":"#ddd";ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(t.x1,t.y1);ctx.lineTo(t.x2,t.y2);ctx.stroke();ctx.lineWidth=1;ctx.globalAlpha=1}
    for(const q of C.projectiles){
      ctx.strokeStyle=q.color||"#ffe49a";
      ctx.lineWidth=q.isBow?2:1.6;
      ctx.beginPath();
      const tail=q.isBow?9:6;
      ctx.moveTo(q.x-q.vx*tail,q.y-q.vy*tail);
      ctx.lineTo(q.x+q.vx*2,q.y+q.vy*2);
      ctx.stroke();
      ctx.fillStyle=q.color||"#ffe49a";
      ctx.beginPath();
      ctx.arc(q.x,q.y,q.isBow?1.8:1.35,0,Math.PI*2);
      ctx.fill();
      ctx.lineWidth=1;
    }
    for(const q of C.particles){ctx.globalAlpha=Math.max(0,q.life/q.max);ctx.fillStyle=q.kind==="muzzle"?"#ffe49a":q.kind==="wall"?"#aaa":q.kind==="death"?"#a94444":"#ddd";ctx.beginPath();ctx.arc(q.x,q.y,Math.max(0,q.size),0,Math.PI*2);ctx.fill();ctx.globalAlpha=1}
    for(const q of C.texts){ctx.globalAlpha=Math.max(0,q.life/.7);ctx.fillStyle="#fff";ctx.font="bold 13px sans-serif";ctx.fillText(q.t,q.x-12,q.y);ctx.globalAlpha=1}
    ctx.restore();
  }
  /* --- 釣り（探索中）：待ってタップするだけ。餌で有利に --- */
  function hasFishingRod(){
    const a=A();
    return (a?.player?.loot||[]).some(item=>item?.name==="釣り竿");
  }
  function raidBaitCount(name){
    return (A()?.player?.loot||[]).reduce((n,item)=>n+(item?.name===name?Math.max(1,Number(item.amount)||1):0),0);
  }
  function bestRaidBait(){
    if(raidBaitCount("ミミズ")>0)return "ミミズ";
    if(raidBaitCount("練り餌")>0)return "練り餌";
    return null;
  }
  function consumeRaidBait(name){
    const loot=A()?.player?.loot||[];
    const item=loot.find(entry=>entry?.name===name);
    if(!item)return false;
    if(Math.max(1,Number(item.amount)||1)>1)item.amount=Number(item.amount)-1;
    else loot.splice(loot.indexOf(item),1);
    return true;
  }
  function addRaidFish(name,count){
    const n=Math.max(1,Math.floor(Number(count)||1));
    const loot=A()?.player?.loot||[];
    const item=loot.find(entry=>entry?.name===name);
    if(item)item.amount=Math.max(1,Number(item.amount)||1)+n;
    else loot.push({name,kind:"material",amount:n,rarity:window.EFRCombat?.materialRarity?.(name)||1,value:0,slots:1,gridW:1,gridH:1});
  }
  function startRaidFishing(){
    const a=A();
    if(C.fishing)return;
    if(!hasFishingRod()){a?.logMessage?.("釣り竿を持っていません");return;}
    const p=a?.player;
    const waterKind=p?fishingWaterKind(p.x,p.y):null;
    if(!p||!waterKind){a?.logMessage?.("ここでは釣りができない");return;}
    const bait=bestRaidBait();
    if(bait)consumeRaidBait(bait);
    C.fishing={phase:"waiting",bait:bait||"",waterKind,biteAt:Date.now()+fishingWaitMs(bait),biteUntil:0,caught:null,big:false};
    a?.logMessage?.((waterKind==="river"?"川で":"池で")+"糸を垂らした。アタリを待とう…");
  }
  function raidFishAction(){
    const a=A();
    if(!C.fishing){startRaidFishing();return;}
    if(C.fishing.phase==="bite"){
      const caught=C.fishing.caught||rollFishingCatchDetailed(C.fishing.bait,C.fishing.waterKind);
      const count=fishingCatchCount(caught);
      C.fishing=null;
      addRaidFish(caught.name,count);
      const rareMark=caught.rarity>=4?"✨ ":"";
      const rareNote=caught.rarity>=4?"　レアな魚だ！":"";
      a?.logMessage?.(rareMark+caught.name+"を釣り上げた！"+rareNote+(count>1?"（×"+count+"）":""));
      a?.awardJobActionXP?.("fishCatch");
      if(caught.rarity>=3)a?.awardJobActionXP?.("fishRareCatch");
    }else{
      C.fishing=null;
      a?.logMessage?.("釣りをやめた");
    }
  }
  function tickFishing(){
    const a=A();
    if(!C.fishing)return;
    const p=a?.player;
    if(!p||!hasFishingRod()||!nearFishingWater(p.x,p.y)){C.fishing=null;a?.logMessage?.("釣りをやめた");return;}
    const now=Date.now();
    if(C.fishing.phase==="waiting"&&now>=C.fishing.biteAt){
      C.fishing.phase="bite";
      C.fishing.biteUntil=now+fishingBiteWindowMs(C.fishing.bait);
      // 大物かどうかをアタリの時点で決めておく。レアならひと目で分かる。
      C.fishing.caught=rollFishingCatchDetailed(C.fishing.bait,C.fishing.waterKind);
      C.fishing.big=!!C.fishing.caught.big;
      a?.logMessage?.(C.fishing.big?"！！ 大物のアタリだ！":"！ アタリが来た！");
    }else if(C.fishing.phase==="bite"&&now>C.fishing.biteUntil){
      C.fishing=null;
      a?.logMessage?.("逃げられた…");
    }
  }

  function installControls(){
    const btn=document.getElementById("attackBtn");
    const reloadBtn=document.getElementById("reloadBtn");

    if(!btn)return;

    const a=A();
    tickFishing();
    const weapon=a?.equippedWeapon?.();
    const reloading=!!C.reloadState;

    if(reloadBtn){
      reloadBtn.hidden=weapon?.kind!=="firearm";
      reloadBtn.disabled=reloading || weapon?.kind!=="firearm";
      reloadBtn.textContent=
        reloading
          ? "リロード "+Math.max(
              0,
              C.reloadState.remaining
            ).toFixed(1)+"s"
          : "リロード";
    }

    /* 釣りボタン：釣り竿を持って水辺にいるときだけ出す。釣り中は状態を表示。 */
    const fishBtn=document.getElementById("fishBtn");
    if(fishBtn){
      const p=a?.player;
      const nearWater=p?nearFishingWater(p.x,p.y):false;
      const show=!!C.fishing||(hasFishingRod()&&nearWater);
      fishBtn.hidden=!show;
      fishBtn.disabled=!show;
      fishBtn.textContent=!C.fishing?"🎣 釣りをする":C.fishing.phase==="bite"?(C.fishing.big?"❗❗ 大物！":"❗ 今だ！"):"待ってる…";
      fishBtn.classList.toggle("fishingBite",!!C.fishing&&C.fishing.phase==="bite");
    }

    /* 残弾表示：装填数／マガジン容量＋バッグ内の予備弾（同口径の合計）。
       銃器のときだけ出す。近接は弾を使わず、杖はMP表示が別にあるため、
       それらでは隠して誤った数字を見せない。 */
    const ammoHud=document.getElementById("ammoHud");
    const ammoValue=document.getElementById("ammoValue");

    if(ammoHud&&ammoValue){
      if(weapon?.kind!=="firearm"||weapon?.magicStaff){
        ammoHud.hidden=true;
      }else{
        const slot="weapon"+(a?.activeWeaponSlot||1);
        const savedWeapon=a?.save?.equipment?.[slot];

        const loaded=Math.max(
          0,
          Math.floor(Number(savedWeapon?.ammo ?? weapon.ammo ?? 0))
        );
        const magSize=Math.max(
          1,
          Math.floor(Number(savedWeapon?.magSize ?? weapon.magSize ?? 1))
        );

        const family=ammoFamily(
          savedWeapon?.ammoType ?? weapon.ammoType ?? ""
        );
        let reserve=0;
        if(family){
          for(const item of a?.player?.loot||[]){
            if(item?.kind==="ammo"&&ammoFamily(item)===family){
              reserve+=Math.max(
                0,
                Math.floor(Number(item.amount)||0)
              );
            }
          }
        }

        // マガジン内の弾種の混ざり具合と、次に撃つ弾種を表示する。
        const mixGroups=[];
        for(const entry of (savedWeapon?.ammoLoads||[])){
          const kind=String(entry?.kind||"FMJ");
          const level=Number(entry?.level)||1;
          const count=Math.max(0,Math.floor(Number(entry?.count)||0));
          if(count<=0)continue;
          const last=mixGroups[mixGroups.length-1];
          if(last&&last.kind===kind&&last.level===level){
            last.count+=count;
          }else{
            mixGroups.push({kind,level,count});
          }
        }
        // 矢には弾種（FMJ等）が無い。内部の既定kind（中立値）を
        // そのまま出すと「矢なのにFMJ」になるため、矢の時は
        // 混ざり具合と次弾種の表示自体を出さない（2026-12-13）。
        const showKind=family!=="矢";
        const mixLabel=showKind&&mixGroups.length
          ? " ["+mixGroups.map(g=>g.kind+"×"+g.count).join(" ")+"]"
          : "";
        const nextKind=showKind&&mixGroups.length?" 次:"+mixGroups[0].kind:"";
        const chargeLabel=C.charge
          ? " 溜め"+Math.round(chargeRatio()*100)+"%"
          : "";
        const label=loaded+"/"+magSize+"（残"+reserve+"）"+mixLabel+nextKind+chargeLabel;
        if(ammoValue.textContent!==label){
          ammoValue.textContent=label;
        }

        const severity=
          loaded<=0
            ? "critical"
            : reserve<=0
              ? "warning"
              : "";
        if((ammoHud.dataset.raidSeverity||"")!==severity){
          if(severity)ammoHud.dataset.raidSeverity=severity;
          else delete ammoHud.dataset.raidSeverity;
        }

        ammoHud.hidden=false;
      }
    }

    if(btn.dataset.efrV3)return;
    btn.dataset.efrV3="1";

    /* 攻撃ボタンの入力は game.js のモバイル操作（押下で attack、
       同じ指の相対ドラッグで照準、保持は更新ループ）が正本。
       ここにあった重複ハンドラ（pointerdown/move/click で直接
       fire()）は段階4で撤去し、入力エッジを一本化した。
       セミオートのタップは押した瞬間に現在の照準へ撃ち、
       ドラッグ照準は次のタップ／保持連射に効く。 */

    if(reloadBtn){
      reloadBtn.addEventListener("click",e=>{
        e.preventDefault();
        e.stopImmediatePropagation();
        reload();
      });
    }

    const fishBtnEl=document.getElementById("fishBtn");
    if(fishBtnEl){
      fishBtnEl.addEventListener("click",e=>{
        e.preventDefault();
        e.stopImmediatePropagation();
        raidFishAction();
      });
    }

    // Space は game.js 側が press/release エッジで扱う（段階4）。
    // ここはリロードキーだけを持つ。
    document.addEventListener("keydown",e=>{if(e.key.toLowerCase()==="r"&&!e.repeat){e.preventDefault();reload()}},{capture:true});
    document.addEventListener("pointerdown",ensureAudio,{once:false,capture:true});
  }
  window.EFRHooks={update,draw};

  window.EFRPrecision={
    get accuracy(){
      return C.aim.accuracy;
    },
    get moveSpeed(){
      return C.aim.moveSpeed;
    },
    get spread(){
      const a=A();
      return a ? currentSpread(a.equippedWeapon()) : 0;
    }
  };
  // Delegate to the canonical carry-weight APIs exported by game.js.
  const weight=item=>{
    const game=A();
    if(typeof game?.itemWeight==="function"){
      return game.itemWeight(item);
    }
    return Math.max(0,Number(item?.weight)||0);
  };
  const weightLimit=()=>{
    const game=A();
    if(typeof game?.backpackWeightCapacity==="function"){
      return Math.max(0,Number(game.backpackWeightCapacity())||0);
    }
    return 0;
  };

  window.EFRContentExpansion={
    catalog:C,
    weapons:C.weapons,
    ammo:C.ammo,
    materialRarity:name=>C.materialRarity(name),
    weight,
    weightLimit,
    reload,
    fire,
    get recipes(){return window.EFRContentExpansion?.__recipes||[]},
    get isResearched(){return window.EFRContentExpansion?.__isResearched||null},
    get isResearchAvailable(){return window.EFRContentExpansion?.__isResearchAvailable||null}
  };
  // ボスのカスタム射撃（game.js のボスロジックから使う）
  function spawnEnemyShot(e,angle,opts={}){
    const speed=Number(opts.speed)>0?Number(opts.speed):enemyProjectileSpeed(e);
    const vx=Math.cos(angle),vy=Math.sin(angle);
    const muzzleOffset=(Number(e.r)||10)+2;
    C.projectiles.push({
      x:e.x+vx*muzzleOffset,
      y:e.y+vy*muzzleOffset,
      vx,
      vy,
      speed,
      range:Math.max(0,(Number(opts.range||e.range)||0)-muzzleOffset),
      traveled:0,
      damage:Math.max(
        1,
        Math.round(
          (Number(opts.damage??e.damage)||1)*
          (Number(e.attackDownTimer||0)>0
            ? Math.max(0,Math.min(1,Number(e.attackDownMultiplier)||.7))
            : 1)
        )
      ),
      ownerEntity:e,
      owner:"enemy",
      radius:Number(opts.radius)>0?Number(opts.radius):1.8,
      isBow:false,
      penLevel:opts.penLevel ?? null,
      rider:opts.rider||null,
      pierceCover:!!opts.pierceCover,
      color:opts.color||"#f16b5b"
    });
  }

  window.EFRCombat.fire=fire;
  window.EFRCombat.attackPress=attackPress;
  window.EFRCombat.attackRelease=attackRelease;
  window.EFRCombat.attackReleaseAll=attackReleaseAll;
  window.EFRCombat.attackHeld=attackHeld;
  window.EFRCombat.attackInputState=attackInputState;
  window.EFRCombat.cancelFireInput=cancelFireInput;
  window.EFRCombat.chargeMoveMult=chargeMoveMult;
  window.EFRCombat.chargeRatio=chargeRatio;
  window.EFRCombat.playHitSound=playHitSound;
  window.EFRCombat.spatialize=spatialize;
  window.EFRCombat.SPATIAL_CAPS=SPATIAL_CAPS;
  window.EFRCombat.enemyCategory=enemyCategory;
  window.EFRCombat.playEnemyFootstep=playEnemyFootstep;
  window.EFRCombat.flushEnemyFootsteps=flushEnemyFootsteps;
  window.EFRCombat.playEnemyVoice=playEnemyVoice;
  window.EFRCombat.playEnemyReload=playEnemyReload;
  window.EFRCombat.playEnemyCast=playEnemyCast;
  window.EFRCombat.playEnemyShotSound=playEnemyShotSound;
  window.EFRCombat.playEnemyBossShot=playEnemyBossShot;
  window.EFRCombat.claimSpatialVoice=claimSpatialVoice;
  window.EFRCombat.resetSpatialVoices=resetSpatialVoices;
  window.EFRCombat.burstDir=burstDir;
  window.EFRCombat.reload=reload;
  window.EFRCombat.cancelReload=cancelReload;
  window.EFRCombat.resetAimSpread=resetAimSpread;
  window.EFRCombat.falloffProfile=falloffProfile;
  window.EFRCombat.falloffMultiplier=falloffMultiplier;
  window.EFRCombat.gunshotNoiseRadius=gunshotNoiseRadius;
  window.EFRCombat.makeElite=makeElite;
  window.EFRCombat.pickEnemyType=pickEnemyType;
  window.EFRCombat.enemyCompositionWeights=enemyCompositionWeights;
  window.EFRCombat.ENEMY_COMPOSITION=ENEMY_COMPOSITION;
  window.EFRCombat.spawnBoss=spawnBoss;
  window.EFRCombat.spawnFreshEnemy=spawnFreshEnemy;
  window.EFRCombat.selectWeightedMaterial=selectWeightedMaterial;
  window.EFRCombat.spawnEnemyShot=spawnEnemyShot;
  window.EFRCombat.enemyCombat=enemyCombat;
  window.EFRCombat.aimProfile=aimProfile;
  window.EFRCombat.currentSpread=currentSpread;
  window.EFRCombat.weaponProjectileSpeed=weaponProjectileSpeed;
  window.EFRCombat.BOSS_KINDS=BOSS_KINDS;
  window.EFRCombat.BOSS_TYPES=BOSS_TYPES;
  window.EFRCombat.BOSS_CHANCE=BOSS_CHANCE;
  window.EFRCombat.ELITE_CHANCE=ELITE_CHANCE;
  setInterval(installControls,100);
})();
