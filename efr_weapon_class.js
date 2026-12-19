// efr_weapon_class.js — 武器クラスの統一分類表（2026-12-11、段階1）。
// 読み込み順: index.html で efr_loot.js / game.js より前に読むこと。
// トップレベルでは定義のみ（window への登録を除く）。
//
// 方針:
//  - 武器125種（近接57 / 銃53 / 弓2 / クロスボウ2 / 杖4 / 盾1 /
//    投擲6）＋素手の名前→クラスをこの表だけが持つ。名前の部分文字列
//    推論（meleeFamily / aimProfile / 減衰 / 騒音 / 弾速 / 両手判定 /
//    敵プール / アイコン）はこの表経由に寄せる。
//  - クラスはアイテム実体にキャッシュしない（セーブ形式不変・移行不要）。
//    毎回名前とフラグから引く。
//  - 解決順: フラグ（magicStaff / isShield / isBow / kind:throwable）
//    → 名前表 → スタット帯推定（unregistered:true を付ける）。
//  - 近接の family（必殺技の系統）は従来の meleeFamily() の結果を
//    そのまま表に持つ。プレイヤー側の振り・必殺技は後段の課題のため、
//    段階1では挙動を変えない。敵側の振りはクラスから導出する（段階2）。
(function(){
  "use strict";

  const WEAPON_CLASS_TABLE={
    "ナイフ":{class:"dagger",family:"dash"},
    "ショートソード":{class:"sword",family:"swing"},
    "鉄パイプ":{class:"blunt",family:"thrust"},
    "バット":{class:"blunt",family:"swing"},
    "ハンマー":{class:"blunt",family:"slam"},
    "手斧":{class:"axe",family:"spin"},
    "マチェット":{class:"sword",family:"triple"},
    "ロングソード":{class:"sword",family:"swing"},
    "棍棒":{class:"blunt",family:"swing"},
    "斧":{class:"axe",family:"spin"},
    "槍":{class:"spear",family:"thrust",twoHanded:true},
    "トンファー":{class:"blunt",family:"triple"},
    "戦斧":{class:"axe",family:"spin",twoHanded:true},
    "モーニングスター":{class:"blunt",family:"slam"},
    "大剣":{class:"greatsword",family:"cleave",twoHanded:true},
    "薙刀":{class:"spear",family:"cleave",twoHanded:true},
    "木刀":{class:"katana",family:"triple"},
    "竹刀":{class:"katana",family:"triple"},
    "警棒":{class:"blunt",family:"swing"},
    "包丁":{class:"dagger",family:"swing"},
    "肉切り包丁":{class:"dagger",family:"swing"},
    "鉈":{class:"sword",family:"swing"},
    "剪定鋏":{class:"dagger",family:"swing"},
    "バール":{class:"blunt",family:"swing"},
    "金槌":{class:"blunt",family:"swing"},
    "鎌":{class:"special",family:"swing",pattern:"pull"},
    "草刈り鎌":{class:"special",family:"swing",pattern:"pull"},
    "スコップ":{class:"blunt",family:"swing",pattern:"farmSingle"},
    "サバイバルナイフ":{class:"dagger",family:"dash"},
    "ボウイナイフ":{class:"dagger",family:"dash"},
    "タントー":{class:"dagger",family:"swing"},
    "ダガー":{class:"dagger",family:"dash"},
    "ククリ":{class:"sword",family:"swing"},
    "脇差":{class:"katana",family:"swing"},
    "竹槍":{class:"spear",family:"thrust",twoHanded:true},
    "打刀":{class:"katana",family:"triple"},
    "日本刀":{class:"katana",family:"triple"},
    "軍刀":{class:"katana",family:"triple"},
    "居合刀":{class:"katana",family:"triple"},
    "太刀":{class:"katana",family:"triple"},
    "レイピア":{class:"sword",family:"swing"},
    "エストック":{class:"sword",family:"swing"},
    "三叉槍":{class:"spear",family:"thrust",twoHanded:true},
    "ハルバード":{class:"spear",family:"swing",twoHanded:true},
    "グレイブ":{class:"spear",family:"swing",twoHanded:true},
    "ウォークラブ":{class:"blunt",family:"swing"},
    "パルチザン":{class:"spear",family:"swing",twoHanded:true},
    "野太刀":{class:"greatsword",family:"triple",twoHanded:true},
    "斬馬刀":{class:"greatsword",family:"triple",twoHanded:true},
    "クレイモア":{class:"greatsword",family:"swing",twoHanded:true},
    "ツヴァイヘンダー":{class:"greatsword",family:"swing",twoHanded:true},
    "スパイククラブ":{class:"blunt",family:"swing"},
    "フレイル":{class:"blunt",family:"swing"},
    "戦鎚":{class:"blunt",family:"swing"},
    "両手戦鎚":{class:"blunt",family:"swing",twoHanded:true},
    "大金槌":{class:"blunt",family:"swing",twoHanded:true},
    "チェーンソー":{class:"special",family:"swing",twoHanded:true,pattern:"chainsaw"},
    "ハンドガン":{class:"pistol"},
    "Glock 26":{class:"pistol"},
    "M1911":{class:"pistol"},
    "デザートイーグル":{class:"pistol"},
    "コルト・パイソン":{class:"pistol"},
    "CZ 75":{class:"pistol"},
    "Glock 18":{class:"pistol"},
    "FNX-45":{class:"pistol"},
    "SMG":{class:"smg"},
    "MAC-10":{class:"smg"},
    "トンプソン":{class:"smg"},
    "UMP45":{class:"smg"},
    "MP5SD":{class:"smg"},
    "MP5":{class:"smg"},
    "ベクター":{class:"smg"},
    "KRISS Vector.45":{class:"smg"},
    "ショットガン":{class:"shotgun",pellets:6},
    "モスバーグ 500":{class:"shotgun",pellets:6},
    "M870":{class:"shotgun",pellets:6},
    "Saiga-12":{class:"shotgun",pellets:6},
    "AA-12":{class:"shotgun",pellets:6},
    "ベネリ M4":{class:"shotgun",pellets:6},
    "SPAS-12":{class:"shotgun",pellets:6},
    "ベネリ M3 スラッグ":{class:"shotgun",pellets:1},
    "M870 バックショット":{class:"shotgun",pellets:8},
    "アサルトライフル":{class:"rifle"},
    "AKS-74U":{class:"rifle"},
    "AK-47":{class:"rifle"},
    "SCAR-H":{class:"rifle"},
    "HK416":{class:"rifle"},
    "AS Val":{class:"rifle"},
    "M16":{class:"rifle"},
    "M4A1":{class:"rifle"},
    "マークスマンライフル":{class:"marksman"},
    "SR-25":{class:"marksman"},
    "M14":{class:"marksman"},
    "Mk 14 EBR":{class:"marksman"},
    "PSG-1":{class:"marksman"},
    "SVD":{class:"marksman"},
    "AR-10":{class:"marksman"},
    "スナイパーライフル":{class:"sniper"},
    "M24":{class:"sniper"},
    "VSS":{class:"sniper"},
    "AWP":{class:"sniper"},
    "M200":{class:"sniper"},
    "バレットM82":{class:"sniper"},
    "ボルトアクション":{class:"bolt"},
    "M700":{class:"bolt"},
    "ウィンチェスター M70":{class:"bolt"},
    "Kar98k":{class:"bolt"},
    "モシン・ナガン":{class:"bolt"},
    "M40":{class:"bolt"},
    "レミントン700":{class:"bolt"},
    "狩猟弓":{class:"bow"},
    "コンポジットボウ":{class:"bow",projectileSpeed:520,aimProfile:{minSpread:0.030,maxSpread:0.1888,moveFloorSpread:0.048,restRecovery:4.8,fullInputRecovery:1.5,fireKick:.27}},
    "クロスボウ":{class:"crossbow"},
    "ヘビークロスボウ":{class:"crossbow"},
    "魔法の杖":{class:"staff"},
    "炎の杖":{class:"staff",element:"fire"},
    "氷の杖":{class:"staff",element:"ice"},
    "雷の杖":{class:"staff",element:"lightning"},
    "ガードシールド":{class:"shield"},
    "破片手榴弾":{class:"throwable",effect:"explosion"},
    "煙幕弾":{class:"throwable",effect:"smoke"},
    "デコイ弾":{class:"throwable",effect:"decoy"},
    "火炎瓶":{class:"throwable",effect:"fire"},
    "毒瓶":{class:"throwable",effect:"poison"},
    "油瓶":{class:"throwable",effect:"oil"},
    "閃光弾":{class:"throwable",effect:"flash"},
    "素手":{class:"unarmed",family:"swing"}

  };

  // クラス別プロファイル。aimProfile / falloff / noise / projectileSpeed は
  // 従来の汎用名（ハンドガン / SMG / …）の値をクラス値として引き継ぐ。
  // 実在モデル名の銃は従来デフォルトプロファイルに落ちていたが、段階1で
  // クラス正しい値になる（意図した変更）。
  const WEAPON_CLASS_PROFILES={
    dagger:{category:"melee",iconKey:"knife"},
    sword:{category:"melee",iconKey:"longsword"},
    katana:{category:"melee",iconKey:"katana"},
    greatsword:{category:"melee",iconKey:"greatsword"},
    spear:{category:"melee",iconKey:"spear"},
    blunt:{category:"melee",iconKey:"club"},
    axe:{category:"melee",iconKey:"axe"},
    special:{category:"melee",iconKey:"sickle"},
    shield:{category:"melee",iconKey:"shield"},
    unarmed:{category:"melee",iconKey:"weapon"},
    pistol:{category:"ranged",iconKey:"pistol",noise:240,projectileSpeed:1200,
      falloff:{start:.55,floor:.45},
      aimProfile:{minSpread:0.01275,maxSpread:0.09375,moveFloorSpread:0.0255,restRecovery:5.0,fullInputRecovery:1.6,fireKick:.20}},
    smg:{category:"ranged",iconKey:"smg",noise:260,projectileSpeed:1350,
      falloff:{start:.5,floor:.4},
      // 段階4: 移動中の散布下限を下げて走り撃ち（run-and-gun）を
      // クラス個性にする（moveFloor 0.078→0.058、移動中収縮も速く）。
      aimProfile:{minSpread:0.0221,maxSpread:0.1755,moveFloorSpread:0.058,restRecovery:4.6,fullInputRecovery:1.4,fireKick:.09}},
    shotgun:{category:"ranged",iconKey:"shotgun",noise:330,projectileSpeed:900,
      falloff:{start:.35,floor:.25},
      aimProfile:{minSpread:0.034,maxSpread:0.25,moveFloorSpread:0.156,restRecovery:5.2,fullInputRecovery:1.2,fireKick:.26}},
    rifle:{category:"ranged",iconKey:"rifle",noise:300,projectileSpeed:1650,
      falloff:{start:.65,floor:.55},
      aimProfile:{minSpread:0.0153,maxSpread:0.117,moveFloorSpread:0.0495,restRecovery:4.8,fullInputRecovery:1.1,fireKick:.10}},
    marksman:{category:"ranged",iconKey:"marksman",noise:310,projectileSpeed:2200,
      falloff:{start:.8,floor:.7},
      aimProfile:{minSpread:0.01275,maxSpread:0.0885,moveFloorSpread:0.0285,restRecovery:5.8,fullInputRecovery:1.7,fireKick:.18}},
    sniper:{category:"ranged",iconKey:"sniper",noise:360,projectileSpeed:3200,
      falloff:{start:1,floor:1},
      aimProfile:{minSpread:0.00935,maxSpread:0.0605,moveFloorSpread:0.0154,restRecovery:6.4,fullInputRecovery:2.1,fireKick:.22}},
    bolt:{category:"ranged",iconKey:"bolt",noise:370,projectileSpeed:3400,
      falloff:{start:1,floor:1},
      aimProfile:{minSpread:0.00765,maxSpread:0.0486,moveFloorSpread:0.0108,restRecovery:6.8,fullInputRecovery:2.2,fireKick:.24}},
    bow:{category:"ranged",iconKey:"bow",noise:35,projectileSpeed:420,
      falloff:{start:.7,floor:.6},
      aimProfile:{minSpread:0.0272,maxSpread:0.1952,moveFloorSpread:0.0544,restRecovery:4.2,fullInputRecovery:1.3,fireKick:.25}},
    crossbow:{category:"ranged",iconKey:"crossbow",noise:35,projectileSpeed:1000,
      falloff:{start:.7,floor:.6},
      aimProfile:{minSpread:0.0085,maxSpread:0.055,moveFloorSpread:0.02,restRecovery:5.5,fullInputRecovery:1.8,fireKick:.3}},
    staff:{category:"ranged",iconKey:"staff",noise:90,projectileSpeed:620,
      falloff:{start:1,floor:1},
      aimProfile:{minSpread:0.0272,maxSpread:0.192,moveFloorSpread:0.080,restRecovery:4.5,fullInputRecovery:1.3,fireKick:.15}},
    throwable:{category:"throwable",iconKey:"grenade",noise:90,projectileSpeed:520,
      falloff:{start:1,floor:1},
      aimProfile:{minSpread:0.0272,maxSpread:0.192,moveFloorSpread:0.080,restRecovery:4.5,fullInputRecovery:1.3,fireKick:.15}}
  };

  const DEFAULT_AIM_PROFILE={
    minSpread:0.0272,maxSpread:0.192,moveFloorSpread:0.080,
    restRecovery:4.5,fullInputRecovery:1.3,fireKick:.15
  };

  // 杖の属性はスペルから引く（固定スペル杖は表の element が先）。
  const SPELL_ELEMENTS={
    fire:"fire",flameBurst:"fire",ember:"fire",fireball:"fire",burn:"fire",
    inferno:"fire",ignite:"fire",wildfire:"fire",
    ice:"ice",frostLance:"ice",frostBind:"ice",freeze:"ice",
    iceShard:"ice",blizzard:"ice",frostbite:"ice",deepFreeze:"ice",
    lightning:"lightning",thunderBolt:"lightning",spark:"lightning",
    thunderStorm:"lightning",plasmaBolt:"lightning",
    earth:"earth",rockBlast:"earth",stoneSpike:"earth",quake:"earth",
    wind:"wind",galeBlade:"wind",windCutter:"wind",tempest:"wind",
    aquaJet:"water",tidalWave:"water",
    shadowBolt:"shadow",voidBolt:"shadow",drainLife:"shadow",
    soulDrain:"shadow",
    holyLance:"holy",divineRay:"holy",
    poison:"poison",venom:"poison",toxin:"poison",miasma:"poison",
    meteor:"star",starFall:"star",comet:"star"
  };

  function spellElement(spellId){
    return SPELL_ELEMENTS[spellId]||null;
  }

  function staffElement(item,entry){
    if(entry?.element)return entry.element;
    const ids=[
      ...(Array.isArray(item?.lockedSpells)?item.lockedSpells:[]),
      ...(Array.isArray(item?.spells)
        ? item.spells.map(spell=>spell?.id).filter(Boolean)
        : [])
    ];
    for(const id of ids){
      if(SPELL_ELEMENTS[id])return SPELL_ELEMENTS[id];
    }
    return "arcane";
  }

  // 未登録武器のスタット帯推定。unregistered フラグ付きで返すので、
  // 呼び出し側・検証で「表に足すべき武器」として拾える。
  function estimateWeaponClass(item){
    const damage=Number(item?.damage)||0;
    const range=Number(item?.range)||0;
    const cooldown=Number(item?.cooldown)||0;
    const magSize=Number(item?.magSize)||0;
    const knockback=Number(item?.knockback)||0;

    if(item?.kind==="firearm"){
      if(Number(item?.pellets)>1||String(item?.ammoType||"").includes("12ゲージ")){
        return "shotgun";
      }
      if(range>=600&&cooldown>=1)return cooldown>=1.3?"bolt":"sniper";
      if(range>=380)return "marksman";
      if(cooldown>0&&cooldown<=.18&&magSize>=18)return "smg";
      if(range<=300&&magSize<=18&&cooldown>=.25)return "pistol";
      return "rifle";
    }
    if(item?.kind==="weapon"){
      if(range>=58)return "spear";
      if(damage>=55&&cooldown>=.6)return "greatsword";
      if(cooldown>0&&cooldown<=.3&&range<=46)return "dagger";
      if(knockback>=16)return "blunt";
      return "sword";
    }
    return null;
  }

  // 必殺技系統のクラス既定（名前表に family が無い武器用、段階3）。
  const CLASS_DEFAULT_FAMILY={
    dagger:"dash",sword:"swing",katana:"triple",greatsword:"cleave",
    spear:"thrust",blunt:"slam",axe:"spin",special:"swing",
    shield:"swing",unarmed:"swing"
  };

  // 武器アイテム（または名前文字列・null）→
  // {class, category, family, twoHanded, pellets, element, effect,
  //  unregistered, profile}
  // null / 武器なしは unarmed。武器でないアイテムは class:null。
  function weaponClassInfo(item){
    if(!item){
      return {
        class:"unarmed",category:"melee",family:"swing",pattern:null,
        twoHanded:false,pellets:1,element:null,effect:null,
        unregistered:false,profile:WEAPON_CLASS_PROFILES.unarmed
      };
    }
    const obj=typeof item==="string"?{name:item}:item;
    const name=String(obj.name||"");
    const entry=WEAPON_CLASS_TABLE[name]||null;

    let cls=null;
    let unregistered=false;

    // 1) フラグ優先（杖・盾・弓・投擲は実体のフラグが正本）。
    if(obj.magicStaff){
      cls="staff";
    }else if(obj.isShield){
      cls="shield";
    }else if(obj.isBow){
      cls=(entry?.class==="crossbow"||obj.ammoType==="ボルト")
        ? "crossbow"
        : "bow";
    }else if(obj.kind==="throwable"){
      cls="throwable";
    }else if(entry){
      // 2) 名前表。
      cls=entry.class;
    }else{
      // 3) スタット帯推定。
      cls=estimateWeaponClass(obj);
      unregistered=!!cls;
    }

    if(!cls){
      return {
        class:null,category:null,family:null,pattern:null,twoHanded:false,
        pellets:1,element:null,effect:null,unregistered:false,profile:null
      };
    }

    const profile=WEAPON_CLASS_PROFILES[cls]||null;
    return {
      class:cls,
      category:profile?.category||null,
      // family は名前表が正本。表に無い武器（未登録推定・盾など）は
      // クラス既定へ落とし、必殺技系統が無言で swing 固定にならない。
      family:entry?.family||CLASS_DEFAULT_FAMILY[cls]||null,
      pattern:entry?.pattern||null,
      twoHanded:!!entry?.twoHanded,
      pellets:Math.max(
        1,
        Math.floor(Number(obj.pellets)||Number(entry?.pellets)||1)
      ),
      element:cls==="staff"?staffElement(obj,entry):null,
      effect:cls==="throwable"
        ? (obj.effect||entry?.effect||null)
        : null,
      unregistered,
      // 名前固有の上書き（コンポジットボウの照準・弾速など）。
      aimProfile:entry?.aimProfile||profile?.aimProfile||DEFAULT_AIM_PROFILE,
      projectileSpeed:entry?.projectileSpeed||profile?.projectileSpeed||1200,
      profile
    };
  }

  function weaponClassOf(item){
    return weaponClassInfo(item).class;
  }

  function weaponNamesByClass(cls){
    return Object.keys(WEAPON_CLASS_TABLE)
      .filter(name=>WEAPON_CLASS_TABLE[name].class===cls);
  }


  // ===== 敵の武器クラス導出＋難易度ティア（段階2） =====
  //
  // ティアは将来の Hard / Expert / 無限ティア用の単一の定義場所。
  // ティア1が通常（現在のバランスと完全一致）、2=Hard想定、3=Expert
  // 想定、4以上は同じ式で伸びる。選択UI・報酬は未実装（後段）。
  // 係数は通常ティアで近接/銃 x0.5 水準にアンカーし、高ティアで
  // 1.0 へ近づき超える（ティア7で x0.5*2.08=1.04）。
  const NORMAL_TIER=1;

  function enemyTierParams(tier){
    const n=Math.max(1,Math.floor(Number(tier)||NORMAL_TIER));
    const steps=n-NORMAL_TIER;
    return {
      tier:n,
      // 武器値→敵ダメージ係数への倍率（通常1）。
      damageCoeffScale:1+0.18*steps,
      // 敵HP倍率（通常1）。
      hpScale:1+0.35*steps,
      // 照準・予告の速さ倍率（通常1、上限2.2で頭打ち）。
      aimSpeedScale:Math.min(2.2,1+0.08*steps),
      // 装備帯域（band）の底上げ（2ティアごとに+1）。
      gearBandBonus:Math.floor(steps/2),
      // 装備レア度の上限（通常1=コモン固定、最大5）。
      // ドロップは装備レア度-1（下限1）。
      rarityAllowance:Math.min(5,1+Math.floor(steps/2)),
      // 敵弾の貫通レベル加算（3ティアごとに+1、段階6）。
      penBonus:Math.floor(steps/3),
      // 敵の状態異常ライダーの持続倍率（上限x1.5、段階6）。
      // 適用側の絶対上限（燃焼3秒・凍結0.8秒等）は超えない。
      statusDurationScale:Math.min(1.5,1+0.1*steps)
    };
  }

  // クラス別の敵導出値。cycleCooldown は発射後〜次の照準開始まで。
  // swing.range が null の槍は武器自体の range を使う（直線判定）。
  const ENEMY_CLASS_DERIVATION={
    dagger:{coefficient:.5,swing:{windup:.28,arcDeg:60,range:48,recover:.35}},
    sword:{coefficient:.5,swing:{windup:.38,arcDeg:90,range:56,recover:.50}},
    katana:{coefficient:.5,swing:{windup:.34,arcDeg:100,range:58,recover:.45}},
    greatsword:{coefficient:.5,swing:{windup:.62,arcDeg:130,range:64,recover:.80}},
    spear:{coefficient:.5,swing:{windup:.45,arcDeg:40,range:null,recover:.55},
      preferredRatio:.8,retreatWhenClosed:true},
    blunt:{coefficient:.5,swing:{windup:.50,arcDeg:80,range:52,recover:.65,knockback:true}},
    axe:{coefficient:.5,swing:{windup:.55,arcDeg:110,range:54,recover:.70}},
    special:{coefficient:.5,swing:{windup:.45,arcDeg:90,range:54,recover:.55}},
    shield:{coefficient:.5,swing:{windup:.50,arcDeg:70,range:52,recover:.60}},
    unarmed:{coefficient:0,swing:{windup:.45,arcDeg:80,range:52,recover:.55}},
    pistol:{coefficient:.5,aimTime:.3,cycleCooldown:1.6,preferredDistance:160,
      aimSpread:.06,strafeDistance:44,strafeCooldown:2.2,reloadTime:1.4},
    smg:{coefficient:.35,aimTime:.35,cycleCooldown:1.8,burst:3,burstInterval:.12,
      preferredDistance:110,noRetreat:true,aimSpread:.09,
      strafeDistance:52,strafeCooldown:1.6,reloadTime:1.6},
    shotgun:{coefficient:.5,aimTime:.5,cycleCooldown:1.6,
      preferredDistance:100,noRetreat:true,aimSpread:.04,pelletSpread:.13,
      strafeDistance:36,strafeCooldown:2.4,reloadTime:2.2},
    rifle:{coefficient:.5,aimTime:.55,cycleCooldown:2.0,preferredDistance:220,
      aimSpread:.045,strafeDistance:46,strafeCooldown:2.6,reloadTime:1.9},
    marksman:{coefficient:.5,aimTime:.8,cycleCooldown:2.4,preferredDistance:320,
      aimSpread:.025,strafeDistance:38,strafeCooldown:3.0,reloadTime:2.0},
    sniper:{coefficient:.5,aimTime:1.4,cycleCooldown:3.2,preferredDistance:420,
      aimSpread:.008,strafeDistance:30,strafeCooldown:3.4,reloadTime:2.5,
      aimLine:true,rangeCap:560},
    bolt:{coefficient:.5,aimTime:1.2,cycleCooldown:3.6,preferredDistance:420,
      aimSpread:.006,strafeDistance:30,strafeCooldown:3.6,reloadTime:2.3,
      aimLine:true,rangeCap:560},
    bow:{coefficient:.5,aimTime:.85,cycleCooldown:1.9,preferredDistance:260,
      aimSpread:.05,strafeDistance:48,strafeCooldown:2.2,reloadTime:0,
      chargeTelegraph:true},
    crossbow:{coefficient:.5,aimTime:1.25,cycleCooldown:2.9,preferredDistance:320,
      aimSpread:.02,strafeDistance:36,strafeCooldown:3.0,reloadTime:0,
      chargeTelegraph:true},
    staff:{coefficient:.4,aimTime:1.1,cycleCooldown:1.9,preferredDistance:240,
      aimSpread:.03,strafeDistance:42,strafeCooldown:2.8,reloadTime:0},
    throwable:{coefficient:.5,aimTime:.6,cycleCooldown:2.0,preferredDistance:180,
      aimSpread:.05,strafeDistance:44,strafeCooldown:2.4,reloadTime:0}
  };

  // 杖の属性ライダー（段階6でプレイヤーへ適用）。
  // shadow/star/water/holy/arcane はライダーなし: プレイヤーの
  // 盲目には現行効果が無く、爆発は単体命中では意味を持たないため、
  // 見た目だけの状態異常は付けない。
  const STAFF_RIDER_EFFECTS={
    fire:"burn",ice:"freeze",lightning:"slow",poison:"poison",
    earth:"knockback",wind:"knockback",shadow:null,star:null,
    water:null,holy:null,arcane:null
  };

  // 敵1体の武器から攻撃・AIの導出プロファイルを作る純粋関数。
  // weapon: 装備武器（null=素手）、opts: {tier, elite,
  // baseDamage, baseContactDamage}（種別の基礎値）。
  function deriveEnemyWeaponProfile(weapon,opts={}){
    const tierParams=enemyTierParams(opts.tier);
    const info=weaponClassInfo(weapon);
    const cls=info.class||"unarmed";
    const deriv=ENEMY_CLASS_DERIVATION[cls]||ENEMY_CLASS_DERIVATION.unarmed;
    const coefficient=(deriv.coefficient||0)*tierParams.damageCoeffScale;
    const weaponDamage=Math.max(0,Number(weapon?.damage)||0);
    const baseDamage=Math.max(0,Number(opts.baseDamage)||0);
    const baseContact=Math.max(0,Number(opts.baseContactDamage)||0);
    const aimScale=tierParams.aimSpeedScale;

    const profile={
      class:cls,
      category:info.category||"melee",
      tier:tierParams.tier,
      coefficient,
      damage:0,
      totalDamage:0,
      pellets:info.pellets||1,
      burst:deriv.burst||1,
      burstInterval:deriv.burstInterval||0,
      aimTime:0,
      cycleCooldown:deriv.cycleCooldown||0,
      preferredDistance:deriv.preferredDistance||0,
      preferredIndoor:Math.min(deriv.preferredDistance||0,260),
      noRetreat:!!deriv.noRetreat,
      retreatWhenClosed:!!deriv.retreatWhenClosed,
      range:0,
      aimSpread:deriv.aimSpread||0,
      pelletSpread:deriv.pelletSpread||0,
      projectileSpeed:info.projectileSpeed||1200,
      falloff:info.profile?.falloff||{start:1,floor:1},
      strafeDistance:deriv.strafeDistance||44,
      strafeCooldown:deriv.strafeCooldown||2.6,
      reloadTime:deriv.reloadTime||0,
      magSize:Math.max(0,Number(weapon?.magSize)||0),
      aimLine:!!deriv.aimLine,
      chargeTelegraph:!!deriv.chargeTelegraph,
      element:info.element||null,
      rider:null,
      penLevel:null,
      swing:null,
      contactDamage:baseContact
    };

    if(profile.category==="melee"){
      const swing=deriv.swing||ENEMY_CLASS_DERIVATION.unarmed.swing;
      const swingRange=swing.range!=null
        ? swing.range
        : Math.max(48,Number(weapon?.range)||64);
      let windup=swing.windup/aimScale;
      if(opts.elite)windup=Math.max(.22,windup*.8);
      profile.swing={
        windup:Math.max(.18,windup),
        arc:swing.arcDeg*Math.PI/180,
        arcDeg:swing.arcDeg,
        range:swingRange,
        recover:swing.recover,
        knockback:swing.knockback
          ? Math.max(12,Number(weapon?.knockback)||0)
          : 0
      };
      profile.range=swingRange;
      profile.preferredDistance=deriv.preferredRatio
        ? Math.round(swingRange*deriv.preferredRatio)
        : Math.round(swingRange*.8);
      profile.preferredIndoor=profile.preferredDistance;
      profile.damage=weapon
        ? Math.max(baseContact,Math.round(weaponDamage*coefficient))
        : baseContact;
      profile.totalDamage=profile.damage;
      profile.contactDamage=profile.damage;
      return profile;
    }

    // 遠距離。
    profile.aimTime=Math.max(
      deriv.aimLine?.6:.18,
      (deriv.aimTime||.5)/aimScale
    );
    const weaponRange=Number(weapon?.range)||profile.preferredDistance;
    profile.range=deriv.rangeCap
      ? Math.min(weaponRange,deriv.rangeCap)
      : weaponRange;

    profile.penLevel=enemyPenLevel(cls,tierParams.tier);

    if(cls==="staff"){
      // スペル威力（攻撃スペルの最大、上限55）x0.4。メテオ級の
      // スペルで即死級にならないよう上限を置く。
      const powers=(Array.isArray(weapon?.spells)?weapon.spells:[])
        .map(spell=>Number(spell?.power)||0)
        .filter(power=>power>0);
      const spellPower=Math.min(
        55,
        powers.length?Math.max(...powers):weaponDamage
      );
      profile.damage=Math.max(
        baseDamage,
        Math.round(spellPower*coefficient)
      );
      profile.rider=enemyRiderParams(
        profile.element,spellPower,tierParams.tier);
    }else if(profile.pellets>1){
      // 散弾は全ペレット合計が武器値x係数（種別基礎値で底上げしない）。
      const total=Math.max(1,Math.round(weaponDamage*coefficient));
      const perHit=Math.max(1,Math.round(total/profile.pellets));
      profile.damage=perHit;
      profile.totalDamage=perHit*profile.pellets;
    }else if(profile.burst>1){
      // バーストは1発ごとに武器値x係数（SMG x0.35x3発）。
      profile.damage=Math.max(1,Math.round(weaponDamage*coefficient));
      profile.totalDamage=profile.damage*profile.burst;
    }else{
      profile.damage=Math.max(
        baseDamage,
        Math.round(weaponDamage*coefficient)
      );
      profile.totalDamage=profile.damage;
    }
    if(profile.totalDamage===0)profile.totalDamage=profile.damage;
    return profile;
  }

  // ===== プレイヤーの通常近接パターン（段階3） =====
  //
  // クラスごとに通常攻撃の当たり形状を持つ。単体DPSは武器値と
  // クールダウンそのまま（短剣の上限とチェーンソーのtick換算を除く）
  // で、複数対象は減衰で室内DPSの爆発を防ぐ。
  // 短剣は3連コンボではない（きりあ訂正2026-12-11）: 単発・高速・
  // 踏み込み強め・単体。必殺技の三連斬りは必殺技として残る。
  // 二刀流: 手ごとに自分のクラスのパターンで振り、副手ダメージ
  // x0.5（両手ペアx0.4）と手別クールダウンは従来どおり。必殺技は
  // アクティブ枠（主手）のみ。大剣の移動減速はプレイヤー全体に掛かる。
  const PLAYER_MELEE_PATTERNS={
    // 半角32°は従来の単体判定（0.55rad≒31.5°）とほぼ同じ。
    dagger:{shape:"single",halfAngleDeg:32,stepIn:20,cooldownCap:.30},
    sword:{shape:"fan",halfAngleDeg:55,falloff:.6},
    katana:{shape:"fan",halfAngleDeg:55,falloff:.6},
    // 広扇・2体目以降x0.7。振り〜回復（クールダウンの70%）は移動x0.45。
    // クールダウン自体は伸ばさない（単体DPSアンカー維持）。
    greatsword:{shape:"fan",halfAngleDeg:70,falloff:.7,
      moveSlowMult:.45,moveSlowFraction:.7},
    // 直線貫通。半幅16px、貫通ごとにx0.85（2体目85%・3体目72%…）。
    spear:{shape:"line",halfWidth:16,pierceFalloff:.85},
    // 前方小円（中心=射程x0.55前方、半径=max(28,射程x0.62)、前方到達は射程x1.17）。
    // 強怯み0.28秒（通常0.08/0.14、ボスは0.06に制限）と
    // 防具軽減の部分無視（軽減の50%、上限8、ボス上限4）。
    blunt:{shape:"circle",falloff:.6,flinch:.28,bossFlinch:.06,
      mitigationIgnore:{fraction:.5,cap:8,bossCap:4}},
    axe:{shape:"fan",halfAngleDeg:62,falloff:.6},
    special:{shape:"single",halfAngleDeg:40},
    shield:{shape:"single",halfAngleDeg:32},
    unarmed:{shape:"single",halfAngleDeg:32}
  };

  // 名前固有パターン（クラス既定を上書きする）。
  const PLAYER_MELEE_NAME_PATTERNS={
    // 鎌: 扇で薙ぎ、命中した敵をプレイヤー側へ引き寄せる。
    pull:{shape:"fan",halfAngleDeg:50,falloff:.6,pull:26,bossPullMult:.25},
    // チェーンソー: 保持中0.15秒tickで削る。1tickのダメージは
    // 武器値x(tick/クールダウン)で単体DPSは従来と同一。騒音は大きい。
    chainsaw:{shape:"fan",halfAngleDeg:40,falloff:.6,
      tickInterval:.15,noise:220},
    // 農具（スコップ）: 単体。農家の熟練x1.25は characterWeaponDamage 側。
    farmSingle:{shape:"single",halfAngleDeg:36}
  };

  // 武器→解決済みパターン。近接でなければ null。
  function playerMeleePattern(weapon){
    const info=weaponClassInfo(weapon);
    if(info.category!=="melee")return null;
    const base=PLAYER_MELEE_PATTERNS[info.class]
      ||PLAYER_MELEE_PATTERNS.unarmed;
    const named=info.pattern
      ? PLAYER_MELEE_NAME_PATTERNS[info.pattern]
      : null;
    const merged={...base,...(named||{})};
    return {
      ...merged,
      class:info.class,
      name:info.pattern||info.class,
      halfAngle:(merged.halfAngleDeg||32)*Math.PI/180
    };
  }

  function angleDiff(a,b){
    let d=Math.abs(a-b)%(Math.PI*2);
    if(d>Math.PI)d=Math.PI*2-d;
    return d;
  }

  // 対象選択の純粋関数。candidates は {x,y,r} を持つ敵配列
  // （可視判定・死亡判定は呼び出し側で済ませる）。主対象が先頭で、
  // damageMult は2体目以降の減衰込み。range は武器射程。
  function selectPlayerMeleeTargets(pattern,origin,aimAngle,range,candidates){
    if(!pattern||!origin)return [];
    const R=Math.max(1,Number(range)||42);
    const hits=[];
    for(const target of candidates||[]){
      if(!target)continue;
      const dx=target.x-origin.x;
      const dy=target.y-origin.y;
      const dist=Math.hypot(dx,dy);
      const r=Math.max(0,Number(target.r)||0);
      const delta=angleDiff(aimAngle,Math.atan2(dy,dx));
      const along=dx*Math.cos(aimAngle)+dy*Math.sin(aimAngle);
      const perp=Math.abs(-dx*Math.sin(aimAngle)+dy*Math.cos(aimAngle));
      let score=null;
      if(pattern.shape==="line"){
        if(along<=-r||along>R+r)continue;
        if(perp>(pattern.halfWidth||16)+r)continue;
        score=along;
      }else if(pattern.shape==="circle"){
        const cx=origin.x+Math.cos(aimAngle)*R*.55;
        const cy=origin.y+Math.sin(aimAngle)*R*.55;
        const radius=Math.max(28,R*.62);
        const cd=Math.hypot(target.x-cx,target.y-cy);
        if(cd>radius+r)continue;
        if(along<-r)continue;
        score=cd;
      }else{ // fan / single
        if(dist>R+r)continue;
        if(delta>pattern.halfAngle)continue;
        score=dist+delta*180;
      }
      hits.push({target,dist,delta,along,score});
    }
    hits.sort((a,b)=>a.score-b.score);
    const limited=pattern.shape==="single" ? hits.slice(0,1) : hits;
    return limited.map((hit,index)=>({
      ...hit,
      index,
      damageMult:index===0
        ? 1
        : pattern.shape==="line"
          ? Math.pow(pattern.pierceFalloff||.85,index)
          : (pattern.falloff??.6)
    }));
  }

  // 鈍器の防具軽減無視量（上限つき）。ボスは上限が低い
  // （現行ボスは防具を持たないため実質0だが、将来の防具付与に備える）。
  function bluntMitigationIgnore(gearReduction,isBoss,params){
    const p=params||PLAYER_MELEE_PATTERNS.blunt.mitigationIgnore;
    const cap=isBoss ? p.bossCap : p.cap;
    return Math.min(cap,Math.max(0,Number(gearReduction)||0)*p.fraction);
  }

  // 鎌の引き寄せ量。近づきすぎないよう minDist で止め、ボスは効きにくい。
  function sicklePullDistance(pattern,dist,minDist,isBoss){
    const pull=(pattern?.pull||0)*(isBoss?(pattern?.bossPullMult??.25):1);
    return Math.max(0,Math.min(pull,(Number(dist)||0)-(Number(minDist)||0)));
  }

  // チェーンソー1tickのダメージ倍率（単体DPSを従来と同一に保つ）。
  function chainsawTickMult(pattern,cooldown){
    const cd=Math.max(.05,Number(cooldown)||.5);
    return Math.min(1,(pattern?.tickInterval||.15)/cd);
  }

  // ===== 近接モーション（見た目のみ） =====
  //
  // 判定・ダメージ・耐久・クールダウンには一切使わない。
  // family（必殺技の系統）と名前固有パターンから姿勢の種類を決め、
  // 正規化した進行度 p（0..1）に対する回転オフセット rot（rad）と
  // 前方への突き出し poke（px）を返す純粋関数。描画側（game.js /
  // efr_map_art.js）はこの姿勢をそのまま使う。判定形状が同じでも
  // family が違えば動きが違うこと（例: スコップの振り下ろしと
  // 斧の回転）を、tools/melee_pattern_smoke.mjs が軌跡の差で検証する。
  const MELEE_MOTION_MODES=[
    "fist","dash","thrust","swing","spin","triple","slam",
    "cleave","pull","farmSingle","chainsaw"
  ];

  function playerMeleeMotionMode(weapon){
    const info=weaponClassInfo(weapon);
    if(info.category!=="melee")return null;
    const name=String(
      (typeof weapon==="string"?weapon:weapon?.name)||""
    );
    if(name==="素手" || info.class==="unarmed")return "fist";
    // 名前固有パターンは family より優先（鎌・スコップ・チェーンソーは
    // family=swing だが、動きは引き寄せ／振り下ろし／保持削り）。
    if(info.pattern==="pull" || info.pattern==="farmSingle" ||
       info.pattern==="chainsaw"){
      return info.pattern;
    }
    // family の動きは判定形状より優先（薙刀は直線判定でも薙ぎ払う）。
    if(info.family==="dash" || info.family==="spin" ||
       info.family==="triple" || info.family==="slam" ||
       info.family==="cleave"){
      return info.family;
    }
    const pattern=playerMeleePattern(weapon);
    if(info.family==="thrust" || pattern?.shape==="line")return "thrust";
    return "swing";
  }

  // 姿勢の表示時間。クールダウン自体は変えず、見た目だけを
  // 動きが読み取れる長さまで伸ばす。ただしクールダウンを超えると
  // 次攻撃がモーション途中で上書きし、振り方向反転と合わせて
  // 姿勢が跳ねる（連打時のガクガク）ため、表示時間は
  // クールダウン以内に収める（速い武器では動き自体が速くなる）。
  function playerMeleeMotionDuration(mode,cooldown){
    const cd=Math.max(.05,Number(cooldown)||.35);
    const base=Math.min(.32,Math.max(.12,cd*.55));
    const floor={
      spin:.40,triple:.32,slam:.40,cleave:.45,pull:.36,farmSingle:.34
    }[mode]||0;
    return Math.min(cd,Math.max(base,floor));
  }

  function meleeMotionArcOffset(p,amp){
    // 溜め（逆側へ引く）→振り抜き→戻り、の3相。
    if(p<.22){
      const q=p/.22;
      return -amp*(1-(1-q)*(1-q));
    }
    if(p<.55){
      const q=(p-.22)/.33;
      return amp*(-1+2*(q<.5 ? 2*q*q : 1-Math.pow(-2*q+2,2)/2));
    }
    const q=(p-.55)/.45;
    return amp*(1-q)*(1-q);
  }

  function playerMeleeMotionPose(mode,progress,dir,amp){
    const p=Math.min(1,Math.max(0,Number(progress)||0));
    const d=(Number(dir)||1)<0 ? -1 : 1;
    const a=Math.max(.3,Number(amp)||1);
    const lerp=(from,to,q)=>from+(to-from)*q;
    const easeOut=q=>1-(1-q)*(1-q);
    const easeIn=q=>q*q;
    const easeInOut=q=>q<.5 ? 2*q*q : 1-Math.pow(-2*q+2,2)/2;
    // 区間 [from,to] 内の進行度（区間外は端に張り付く）。
    const seg=(from,to)=>Math.min(1,Math.max(0,(p-from)/(to-from)));
    let rot=0,poke=0;

    switch(mode){
      case "spin":
        // 体の周りを1回転。少し引いた位置から回り切って戻る。
        rot=d*(-.6+p*Math.PI*2);
        poke=5*Math.sin(p*Math.PI);
        break;
      case "triple":
        // 刀・マチェット等の系統だが、通常攻撃は1回だけ振る
        // （2026-12-12 きりあ指示「攻撃は全部1回の攻撃にして」。
        // 三連は必殺技「三連斬り」側のもので、通常モーションでは
        // やらない）。swing との差は速さと形: 溜めは短く浅く、
        // 一気に振り抜いて前方へ少し踏み込み、振り終わりで
        // 一瞬止めてから戻す。swing は溜めが長く、振り抜きの
        // 山が遅く、poke が無い。
        if(p<.14){
          rot=d*lerp(0,-.85*a,easeOut(seg(0,.14)));
          poke=lerp(0,-2,seg(0,.14));
        }else if(p<.38){
          rot=d*lerp(-.85*a,1.15*a,easeInOut(seg(.14,.38)));
          poke=lerp(-2,6,seg(.14,.38));
        }else if(p<.62){
          rot=d*lerp(1.15*a,.95*a,easeOut(seg(.38,.62)));
          poke=lerp(6,4,seg(.38,.62));
        }else{
          rot=d*lerp(.95*a,0,easeOut(seg(.62,1)));
          poke=lerp(4,0,seg(.62,1));
        }
        break;
      case "slam":
        // 大きく振りかぶって叩きつけ、着地で一瞬止める。
        if(p<.38){
          rot=d*lerp(0,-2.15,easeOut(seg(0,.38)));
          poke=lerp(0,-4,seg(0,.38));
        }else if(p<.58){
          rot=d*lerp(-2.15,.18,easeIn(seg(.38,.58)));
          poke=lerp(-4,10,seg(.38,.58));
        }else if(p<.78){
          rot=d*.18;
          poke=10;
        }else{
          rot=d*lerp(.18,0,easeOut(seg(.78,1)));
          poke=lerp(10,0,seg(.78,1));
        }
        break;
      case "farmSingle":
        // スコップの振り下ろし。slam より狭く速く、止めも短い。
        if(p<.30){
          rot=d*lerp(0,-1.55,easeOut(seg(0,.30)));
          poke=lerp(0,-2,seg(0,.30));
        }else if(p<.52){
          rot=d*lerp(-1.55,.05,easeIn(seg(.30,.52)));
          poke=lerp(-2,8,seg(.30,.52));
        }else if(p<.68){
          rot=d*.05;
          poke=8;
        }else{
          rot=d*lerp(.05,0,easeOut(seg(.68,1)));
          poke=lerp(8,0,seg(.68,1));
        }
        break;
      case "cleave":
        // 大きく溜めて、判定より広く薙ぎ抜ける。
        if(p<.30){
          rot=d*lerp(0,-1.85,easeOut(seg(0,.30)));
          poke=lerp(0,-3,seg(0,.30));
        }else if(p<.68){
          rot=d*lerp(-1.85,1.85,easeInOut(seg(.30,.68)));
          poke=6*Math.sin(seg(.30,.68)*Math.PI);
        }else{
          rot=d*lerp(1.85,0,easeOut(seg(.68,1)));
          poke=0;
        }
        break;
      case "dash":
        // 踏み込みは判定側（stepIn）。武器は速く深く突き出す。
        if(p<.18){
          rot=d*lerp(0,-.30,seg(0,.18));
          poke=lerp(0,-4,seg(0,.18));
        }else if(p<.42){
          rot=d*lerp(-.30,.12,easeOut(seg(.18,.42)));
          poke=lerp(-4,18,seg(.18,.42));
        }else{
          rot=d*lerp(.12,0,easeOut(seg(.42,1)));
          poke=lerp(18,0,easeOut(seg(.42,1)));
        }
        break;
      case "pull":
        // 外へ掛けて、手前へ引き寄せる（poke が負まで戻る）。
        if(p<.30){
          rot=d*lerp(0,1.15,easeOut(seg(0,.30)));
          poke=lerp(0,14,seg(0,.30));
        }else if(p<.65){
          rot=d*lerp(1.15,-.55,easeInOut(seg(.30,.65)));
          poke=lerp(14,-8,seg(.30,.65));
        }else{
          rot=d*lerp(-.55,0,easeOut(seg(.65,1)));
          poke=lerp(-8,0,seg(.65,1));
        }
        break;
      case "chainsaw": {
        // 保持中は前へ押し付けたまま細かく震える。
        const envelope=p<.85 ? 1 : 1-seg(.85,1);
        rot=d*.12*Math.sin(p*Math.PI*10)*envelope;
        poke=(9+2*Math.sin(p*Math.PI*10+1.3))*envelope;
        break;
      }
      case "thrust":
      case "fist": {
        // 回さず前へ突き出して戻す。素手は短く、槍は長く。
        const maxPoke=mode==="fist" ? 9 : 12;
        if(p<.2){
          poke=-3*(p/.2);
        }else if(p<.45){
          poke=lerp(-3,maxPoke,easeOut(seg(.2,.45)));
        }else{
          poke=maxPoke*(1-seg(.45,1))*(1-seg(.45,1));
        }
        rot=mode==="fist" ? 0 : d*.06*Math.sin(p*Math.PI);
        break;
      }
      case "swing":
      default:
        rot=d*meleeMotionArcOffset(p,a);
        poke=0;
        break;
    }
    return {rot,poke,mode:MELEE_MOTION_MODES.includes(mode)?mode:"swing"};
  }


  // ===== プレイヤーの射撃モード＋入力エッジ（段階4） =====
  //
  // モード: auto=保持で連射 / semi=1押し1発 / burst=1押し3点 /
  // pump=1押し1発＋ポンプ回復 / charge=保持で溜めて離して発射
  // （charge の中身は段階5、ここではモード解決だけ先に置く）。
  // 近接・杖・投擲は従来どおり保持リピートで、モード表の対象外
  // （playerFireMode は null を返す）。
  const PLAYER_FIRE_MODES={
    // ピストルはセミオート（きりあ決定）。初弾は散布が最小帯に寄る。
    pistol:{mode:"semi",firstShotSpreadCapMult:1.5},
    smg:{mode:"auto"},
    shotgun:{mode:"semi"},
    rifle:{mode:"auto"},
    // マークスマンはセミ＋静止時の照準収縮が速い（settleMult）。
    marksman:{mode:"semi",settleMult:2.2},
    sniper:{mode:"charge"},
    bolt:{mode:"charge"},
    bow:{mode:"charge"},
    crossbow:{mode:"semi",pierce:{count:3,ratio:.9}}
  };

  // 名前固有の例外。バーストは M16 のみ（現行ライフル8種のうち
  // 実物が3点バーストなのは M16 だけ。M4A1 はフルオート）。
  // ポンプ式ショットガンは汎用/モスバーグ500/M870系/SPAS-12/
  // ベネリM3スラッグ。Saiga-12・ベネリM4 はセミ、AA-12 はフルオート。
  const FIRE_MODE_NAME_EXCEPTIONS={
    "Glock 18":{mode:"auto"},
    "M16":{mode:"burst",burstCount:3,burstInterval:.075,burstLockout:.28},
    "ショットガン":{mode:"pump",pumpTime:.38},
    "モスバーグ 500":{mode:"pump",pumpTime:.38},
    "M870":{mode:"pump",pumpTime:.38},
    "M870 バックショット":{mode:"pump",pumpTime:.38},
    "SPAS-12":{mode:"pump",pumpTime:.38},
    "ベネリ M3 スラッグ":{mode:"pump",pumpTime:.38},
    "AA-12":{mode:"auto"}
  };

  // スラッグ弾（単発ペレット）の貫通。オプション貫通とは大きい方を取る。
  const SLUG_PIERCE={count:2,ratio:.85};

  function playerFireMode(weapon){
    const info=weaponClassInfo(weapon);
    const base=PLAYER_FIRE_MODES[info.class];
    if(!base)return null;
    const name=String(
      (typeof weapon==="string"?weapon:weapon?.name)||""
    );
    const exception=FIRE_MODE_NAME_EXCEPTIONS[name];
    return {...base,...(exception||{}),class:info.class,name};
  }

  // ピストル初弾の散布上限。移動中は移動下限の半分までは許す
  // （走りながらの初弾が完全無散布にならない）。
  function firstShotSpread(profile,moveInput,currentSpread,capMult){
    const cap=Math.max(
      (profile?.minSpread||0)*(capMult||1.5),
      (profile?.moveFloorSpread||0)*
        Math.max(0,Math.min(1,Number(moveInput)||0))*.5
    );
    return Math.min(Number(currentSpread)||0,cap);
  }

  // 攻撃入力の統一トラッカー（タッチ/パッド/キーボード）。
  // ソースごとに押下を数え、最初のソースで press エッジ、最後の
  // ソースが離れた時点で release エッジを出す。時刻は呼び出し側が
  // 渡す（performance.now() 互換のミリ秒）ので純粋にテストできる。
  function createAttackInput(){
    const sources=new Set();
    let pressSeq=0;
    let pressAt=0;
    let releaseSeq=0;
    let lastReleaseAt=0;
    let lastHeldMs=0;
    return {
      press(source,now){
        if(sources.has(source))return false;
        const wasHeld=sources.size>0;
        sources.add(source);
        if(wasHeld)return false;
        pressSeq++;
        pressAt=Number(now)||0;
        return true;
      },
      release(source,now){
        if(!sources.delete(source))return false;
        if(sources.size>0)return false;
        releaseSeq++;
        lastReleaseAt=Number(now)||0;
        lastHeldMs=Math.max(0,lastReleaseAt-pressAt);
        return true;
      },
      releaseAll(now){
        if(!sources.size)return false;
        sources.clear();
        releaseSeq++;
        lastReleaseAt=Number(now)||0;
        lastHeldMs=Math.max(0,lastReleaseAt-pressAt);
        return true;
      },
      state(now){
        const held=sources.size>0;
        return {
          held,
          sources:[...sources],
          pressSeq,
          pressAt,
          releaseSeq,
          lastReleaseAt,
          lastHeldMs,
          heldMs:held?Math.max(0,(Number(now)||0)-pressAt):0
        };
      }
    };
  }

  // 射撃ゲート: モードと入力エッジから「今この発射試行を通すか」を
  // 決める状態機械。クールダウン自体は呼び出し側（attackTimer）が
  // 持ち、ここはエッジ消費とバースト残数だけを持つ。
  //  - auto: 常に通す（保持リピートはクールダウン任せ）。
  //  - semi/pump（単発銃）: 押した時ではなく離した時に撃つ
  //    （きりあ2026-12-18）。未消費の release エッジが bufferMs
  //    以内のときだけ通す。保持中は通さない。
  //  - charge開始: 未消費の press エッジが bufferMs 以内。
  //  - burst: press で burstCount 発を予約し、離しても撃ち切る。
  // shotFired() は次発までの間隔上書き（バースト間隔/ポンプ等、
  // 無ければ null=武器クールダウン）を返し、shotFailed() は
  // 予約とエッジを捨てる（弾切れ・破損で撃てなかったとき）。
  const FIRE_PRESS_BUFFER_MS=250;

  function createFireGate(){
    let consumedPressSeq=0;
    let consumedReleaseSeq=0;
    let burstLeft=0;
    let burstPressSeq=0;
    return {
      begin(modeInfo,inputState,now){
        if(!modeInfo)return true;
        if(modeInfo.mode==="auto")return true;
        if(modeInfo.mode==="burst"&&burstLeft>0)return true;
        if(modeInfo.mode==="semi"||modeInfo.mode==="pump"){
          if(inputState?.held)return false;
          const rseq=inputState?.releaseSeq||0;
          if(rseq<=consumedReleaseSeq)return false;
          if((Number(now)||0)-(inputState?.lastReleaseAt||0)>FIRE_PRESS_BUFFER_MS){
            consumedReleaseSeq=rseq;
            return false;
          }
          return true;
        }
        const seq=inputState?.pressSeq||0;
        if(seq<=consumedPressSeq)return false;
        if((Number(now)||0)-(inputState?.pressAt||0)>FIRE_PRESS_BUFFER_MS){
          // 窓を過ぎた古い押しは捨てる（保持し続けても撃たない）。
          consumedPressSeq=seq;
          return false;
        }
        if(modeInfo.mode==="burst"){
          burstLeft=Math.max(1,modeInfo.burstCount||3);
          burstPressSeq=seq;
        }
        return true;
      },
      shotFired(modeInfo,inputState){
        if(modeInfo?.mode==="burst"&&burstLeft>0){
          burstLeft--;
          if(burstLeft>0)return modeInfo.burstInterval||.075;
          consumedPressSeq=Math.max(consumedPressSeq,burstPressSeq);
          return modeInfo.burstLockout||.28;
        }
        consumedPressSeq=Math.max(
          consumedPressSeq,
          inputState?.pressSeq||0
        );
        consumedReleaseSeq=Math.max(
          consumedReleaseSeq,
          inputState?.releaseSeq||0
        );
        return null;
      },
      shotFailed(inputState){
        burstLeft=0;
        consumedPressSeq=Math.max(
          consumedPressSeq,
          inputState?.pressSeq||0
        );
        consumedReleaseSeq=Math.max(
          consumedReleaseSeq,
          inputState?.releaseSeq||0
        );
      },
      // 武器切替・リロード開始などで現在の押しを無効化する。
      // 押しっぱなしのまま持ち替えても新武器が撃たない。
      invalidate(inputState){
        burstLeft=0;
        consumedPressSeq=Math.max(
          consumedPressSeq,
          inputState?.pressSeq||0
        );
        consumedReleaseSeq=Math.max(
          consumedReleaseSeq,
          inputState?.releaseSeq||0
        );
      },
      hasPending(modeInfo,inputState,now){
        if(burstLeft>0)return true;
        // 旧呼び出し hasPending(state,now) 互換
        if(inputState===undefined||typeof inputState==="number"){
          now=inputState;inputState=modeInfo;modeInfo=null;
        }
        if(modeInfo?.mode==="semi"||modeInfo?.mode==="pump"){
          if(inputState?.held)return false;
          return (inputState?.releaseSeq||0)>consumedReleaseSeq&&
            (Number(now)||0)-(inputState?.lastReleaseAt||0)<=FIRE_PRESS_BUFFER_MS;
        }
        const seq=inputState?.pressSeq||0;
        return seq>consumedPressSeq&&
          (Number(now)||0)-(inputState?.pressAt||0)<=FIRE_PRESS_BUFFER_MS;
      },
      get burstLeft(){return burstLeft},
      get consumedPressSeq(){return consumedPressSeq}
    };
  }

  // ===== チャージ武器（段階5） =====
  //
  // 弓=引き絞り（威力/弾速/精度が伸びる）、スナイパー/ボルト=
  // 照準収束（散布→ほぼ0＋貫通）。どちらも保持で溜めて離して
  // 発射し、最小溜め時間未満の解放はキャンセル（誤射防止。
  // 弾は消費しない）。溜め中は移動が遅くなる。最大溜めで保持
  // でき、弓だけ長く保持すると少しぶれる（sway）。武器切替と
  // リロード開始でキャンセル、被ダメージではキャンセルしない。
  // クロスボウはチャージなし（セミ＋貫通3＋長いリロードが個性）。
  const PLAYER_CHARGE_PROFILES={
    bow:{
      minChargeMs:180,fullChargeMs:900,
      maxPowerMult:1.5,maxSpeedMult:1.35,
      spreadMultAtFull:.35,moveMult:.45,
      swayAfterMs:1200,swaySpreadMult:.8
    },
    sniper:{
      minChargeMs:200,fullChargeMs:1100,
      maxPowerMult:1.3,maxSpeedMult:1.1,
      spreadMultAtFull:0,moveMult:.4,
      pierceAtHalf:{count:2,ratio:.85},
      pierceAtFull:{count:3,ratio:.9}
    },
    bolt:{
      minChargeMs:200,fullChargeMs:1100,
      maxPowerMult:1.3,maxSpeedMult:1.1,
      spreadMultAtFull:0,moveMult:.4,
      pierceAtHalf:{count:2,ratio:.85},
      pierceAtFull:{count:3,ratio:.9}
    }
  };

  function playerChargeProfile(weapon){
    const info=weaponClassInfo(weapon);
    const profile=PLAYER_CHARGE_PROFILES[info.class];
    return profile?{...profile,class:info.class}:null;
  }

  // 保持時間→射撃パラメータ。最小溜め未満は null（キャンセル）。
  // ratio は 0..1（最小溜め時点でも ratio は保持/最大で数える）。
  function chargeShotParams(profile,heldMs){
    if(!profile)return null;
    const held=Math.max(0,Number(heldMs)||0);
    if(held<profile.minChargeMs)return null;
    const ratio=Math.min(1,held/profile.fullChargeMs);
    let spreadMult=
      1-(1-profile.spreadMultAtFull)*ratio;
    // 弓の長保持ぶれ: 最大溜め後 swayAfterMs を超えると散布が
    // swaySpreadMult まで戻っていく（1秒かけて）。
    if(profile.swayAfterMs){
      const over=held-profile.fullChargeMs-profile.swayAfterMs;
      if(over>0){
        const sway=Math.min(1,over/1000);
        spreadMult=spreadMult+
          (profile.swaySpreadMult-spreadMult)*sway;
      }
    }
    const pierce=
      ratio>=.999&&profile.pierceAtFull
        ? {...profile.pierceAtFull}
        : ratio>=.5&&profile.pierceAtHalf
          ? {...profile.pierceAtHalf}
          : null;
    return {
      ratio,
      heldMs:held,
      full:ratio>=.999,
      powerMult:1+(profile.maxPowerMult-1)*ratio,
      speedMult:1+(profile.maxSpeedMult-1)*ratio,
      spreadMult,
      pierce
    };
  }


  // ===== 非対称の解消＋杖補正＋遠距離ボス予告（段階6） =====
  //
  // 敵→プレイヤー貫通: 敵弾の貫通レベルは武器クラスで決まる
  // （敵は弾薬レベルを持たない）。プレイヤー側の弾Lv.1=貫通1を
  // 基準に、口径・威力帯で1段ずつ上げる。杖（魔法）は貫通判定
  // なし（防具軽減は従来どおり引かれ、代わりに属性ライダーが付く）。
  // ティアは3ごとに貫通+1（enemyTierParams.penBonus）。
  const ENEMY_PEN_LEVELS={
    pistol:1,smg:1,shotgun:1,rifle:2,marksman:3,sniper:4,bolt:4,
    bow:2,crossbow:3,throwable:2,staff:null
  };

  function enemyPenLevel(cls,tier){
    const base=ENEMY_PEN_LEVELS[cls];
    if(base==null)return null;
    return Math.min(
      6,base+enemyTierParams(tier).penBonus);
  }

  // 貫通レベル vs 防護レベルのすり抜け率（両方向共通の正本）。
  // 差が 負:0% / 同じ:50% / +1:75% / +2以上:100%。
  function armorPenetrationRatio(penLevel,armorLevel){
    const diff=Math.floor(Number(penLevel)||0)-
      Math.floor(Number(armorLevel)||0);
    if(diff<0)return 0;
    if(diff===0)return .5;
    if(diff===1)return .75;
    return 1;
  }

  // 割合軽減（2026-12-20防具調整）: 防護が貫通を上回る分だけ、
  // 固定軽減を引いた後のダメージを割合で削る。差1で10%・差2で
  // 20%・差3以上で上限30%。貫通が防護以上なら割合軽減なし
  // （序盤防具が狙撃系に無力な段差は残し、大ダメージ弾に対して
  // 上位防具が割合で効くようにする。ダッコフの割合軽減に寄せる
  // が控えめな値）。小ダメージは固定軽減、大ダメージは割合の
  // 二段構えになる。
  function armorPercentReduction(penLevel,armorLevel){
    if(penLevel==null)return 0;
    const diff=Math.floor(Number(armorLevel)||0)-
      Math.floor(Number(penLevel)||0);
    if(diff<=0)return 0;
    return Math.min(.30,diff*.10);
  }

  // 防具軽減へ貫通を適用したダメージ。止められた軽減量の8%は
  // 鈍器ダメージとして通り、最低1。プレイヤー→敵と敵→プレイヤー
  // で同じ式を使う（部位の決め方も両方向とも部位抽選で共通）。
  function penetratedArmorDamage(damage,reduction,penLevel,armorLevel){
    const dmg=Math.max(0,Number(damage)||0);
    const red=Math.max(0,Number(reduction)||0);
    if(penLevel==null){
      return {
        damage:Math.max(1,dmg-red),ratio:0,blocked:red,blunt:0,
        percentReduction:0
      };
    }
    const ratio=armorPenetrationRatio(penLevel,armorLevel);
    const blocked=red*(1-ratio);
    const blunt=Math.round(blocked*.08);
    const percentReduction=armorPercentReduction(penLevel,armorLevel);
    return {
      damage:Math.max(1,(dmg-blocked+blunt)*(1-percentReduction)),
      ratio,blocked,blunt,percentReduction
    };
  }

  // 敵近接の防具扱い: 鈍器だけが部位軽減の一部を上限つきで無視
  // する（プレイヤー鈍器の50%・上限8に対し、敵側は上限4）。
  // 刃物・槍・素手・ボスのモーション攻撃は軽減をそのまま受ける。
  const ENEMY_BLUNT_IGNORE={fraction:.5,cap:4};
  function enemyMeleeArmorIgnore(cls,reduction){
    if(cls!=="blunt")return 0;
    return Math.min(
      ENEMY_BLUNT_IGNORE.cap,
      Math.max(0,Number(reduction)||0)*ENEMY_BLUNT_IGNORE.fraction
    );
  }

  // 敵杖の属性ライダーの数値。持続はティアで伸びるが、適用時の
  // 絶対上限は applyEnemyRider が守る（重ね掛けで伸び続けない）。
  function enemyRiderParams(element,spellPower,tier){
    const effect=STAFF_RIDER_EFFECTS[element]||null;
    const power=Math.max(0,Number(spellPower)||0);
    const scale=enemyTierParams(tier).statusDurationScale;
    const rider={element:element||null,effect,spellPower:power};
    if(effect==="burn"){
      // 2秒・0.5秒tick・tick最大2（合計最大8）。プレイヤーの
      // ファイア弱バーン（2秒・4/tick）より弱い。
      rider.duration=2*scale;
      rider.tickDamage=Math.max(
        1,Math.min(2,Math.round(power*.05)));
    }else if(effect==="freeze"){
      // 完全凍結は短く0.5秒（詠唱中断・移動停止）。上限0.8秒。
      rider.duration=.5*scale;
    }else if(effect==="slow"){
      // 雷=感電の鈍足2秒x0.7。
      rider.duration=2*scale;
      rider.slowMultiplier=.7;
    }else if(effect==="poison"){
      // 4秒・1秒tick・tick最大2（合計最大8）。
      rider.duration=4*scale;
      rider.tickDamage=Math.max(
        1,Math.min(2,Math.round(power*.04)));
    }else if(effect==="knockback"){
      rider.knockback=18;
    }
    return rider;
  }

  const RIDER_CAPS={
    burnTimer:3,burnDamage:3,freezeTimer:.8,
    slowTimer:3,poisonTimer:6,poisonDamage:2
  };

  // ライダーを対象（プレイヤー）へ適用する。持続は加算せず
  // 「残りと新規の大きい方」を上限で切る（スタックしない）。
  // 戻り値は {effect, knockback}（押し出しは呼び出し側が壁判定）。
  function applyEnemyRider(target,rider){
    if(!target||!rider?.effect)return {effect:null,knockback:0};
    const dur=Math.max(0,Number(rider.duration)||0);
    switch(rider.effect){
      case "burn": {
        const wasBurning=Number(target.burnTimer)>0;
        target.burnTimer=Math.min(
          RIDER_CAPS.burnTimer,
          Math.max(Number(target.burnTimer)||0,dur));
        target.burnDamage=Math.min(
          RIDER_CAPS.burnDamage,
          Math.max(
            wasBurning
              ? Number(target.burnDamage)||0 : 0,
            Number(rider.tickDamage)||1));
        if(!(Number(target.burnTick)>0))target.burnTick=.5;
        target.burnSource="enemy";
        break;
      }
      case "freeze":
        target.freezeTimer=Math.min(
          RIDER_CAPS.freezeTimer,
          Math.max(Number(target.freezeTimer)||0,dur));
        break;
      case "slow": {
        const active=Number(target.slowTimer)>0;
        target.slowTimer=Math.min(
          RIDER_CAPS.slowTimer,
          Math.max(Number(target.slowTimer)||0,dur));
        target.slowMultiplier=Math.min(
          active?Number(target.slowMultiplier)||1:1,
          Number(rider.slowMultiplier)||.7);
        break;
      }
      case "poison":
        target.poisonTimer=Math.min(
          RIDER_CAPS.poisonTimer,
          Math.max(Number(target.poisonTimer)||0,dur));
        target.poisonDamage=Math.min(
          RIDER_CAPS.poisonDamage,
          Math.max(
            Number(target.poisonDamage)||0,
            Number(rider.tickDamage)||1));
        if(!(Number(target.poisonTick)>0))target.poisonTick=1;
        break;
      case "knockback":
        return {
          effect:"knockback",
          knockback:Math.max(0,Number(rider.knockback)||0)
        };
      default:
        return {effect:null,knockback:0};
    }
    return {effect:rider.effect,knockback:0};
  }

  // プレイヤー杖の属性補正。属性はスペルから引く（クラス表）。
  // 炎=爆発半径x1.25、氷=凍結・鈍足時間x1.4、雷=連鎖+1、
  // 無属性（arcane）=消費MPx0.9。他属性は補正なし。
  const STAFF_ELEMENT_MODIFIERS={
    fire:{aoeMult:1.25},
    ice:{frostDurationMult:1.4},
    lightning:{chainBonus:1},
    arcane:{mpCostMult:.9}
  };

  function staffElementModifier(item){
    const info=weaponClassInfo(item);
    if(info.class!=="staff")return null;
    const mod=STAFF_ELEMENT_MODIFIERS[info.element];
    return mod?{...mod,element:info.element}:null;
  }

  // 遠距離ボスの予告。照準点は予告開始時点で固定し、扇（fan）で
  // 通常敵と同じ予告言語を使う。召喚は足元の輪（ring）で予告する。
  // 近接ボス（brute/shifter）は従来のモーション予告のまま。
  const BOSS_TELEGRAPHS={
    nest:{shotWindup:.7,aimSpread:.06,summonWindup:.8},
    summoner:{shotWindup:.6,aimSpread:.05,summonWindup:.8},
    commander:{shotWindup:.55,aimSpread:.04,summonWindup:0}
  };

  function bossTelegraphParams(kind){
    const params=BOSS_TELEGRAPHS[kind];
    return params?{...params,kind}:null;
  }

  const api={
    WEAPON_CLASS_TABLE,
    WEAPON_CLASS_PROFILES,
    weaponClassInfo,
    weaponClassOf,
    weaponNamesByClass,
    NORMAL_TIER,
    enemyTierParams,
    ENEMY_CLASS_DERIVATION,
    deriveEnemyWeaponProfile,
    CLASS_DEFAULT_FAMILY,
    PLAYER_MELEE_PATTERNS,
    PLAYER_MELEE_NAME_PATTERNS,
    playerMeleePattern,
    selectPlayerMeleeTargets,
    bluntMitigationIgnore,
    sicklePullDistance,
    chainsawTickMult,
    MELEE_MOTION_MODES,
    playerMeleeMotionMode,
    playerMeleeMotionDuration,
    meleeMotionArcOffset,
    playerMeleeMotionPose,
    PLAYER_FIRE_MODES,
    FIRE_MODE_NAME_EXCEPTIONS,
    SLUG_PIERCE,
    playerFireMode,
    firstShotSpread,
    createAttackInput,
    createFireGate,
    FIRE_PRESS_BUFFER_MS,
    PLAYER_CHARGE_PROFILES,
    playerChargeProfile,
    chargeShotParams,
    spellElement,
    ENEMY_PEN_LEVELS,
    enemyPenLevel,
    armorPenetrationRatio,
    armorPercentReduction,
    penetratedArmorDamage,
    ENEMY_BLUNT_IGNORE,
    enemyMeleeArmorIgnore,
    enemyRiderParams,
    RIDER_CAPS,
    applyEnemyRider,
    STAFF_ELEMENT_MODIFIERS,
    staffElementModifier,
    BOSS_TELEGRAPHS,
    bossTelegraphParams
  };

  if(typeof window!=="undefined"){
    window.EFRWeaponClass=api;
    // game.js / efr_loot.js はトップレベル関数と同居するため、
    // 頻用ヘルパはグローバル関数としても出す。
    window.weaponClassInfo=weaponClassInfo;
    window.weaponClassOf=weaponClassOf;
    window.playerMeleePattern=playerMeleePattern;
  }
  if(typeof module!=="undefined"&&module.exports){
    module.exports=api;
  }
})();
