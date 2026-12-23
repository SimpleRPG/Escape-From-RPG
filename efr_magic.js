(() => {
  "use strict";

  const G=()=>window.EFRGame;

  const CLASS={
    melee:{name:"戦士",desc:"近接戦闘に特化"},
    gunner:{name:"銃士",desc:"銃器運用に特化"},
    rogue:{name:"盗賊",desc:"機動・探索に特化"},
    mage:{name:"魔術師",desc:"魔法運用に特化（MP回復）"},
    support:{name:"支援",desc:"回復・支援に特化"},
    alchemist:{name:"錬金術師",desc:"ポーションの使用に特化"},
    trainer:{name:"ペット好き",desc:"ペットとの連携に特化"},
    farmer:{name:"農家",desc:"農具・採取・栽培に特化"},
    fisher:{name:"釣り人",desc:"釣りに特化"},
    cook:{name:"料理人",desc:"料理に特化"}
  };

  const SPELLS=[
    {id:"fire",name:"ファイア",cost:18,cast:1.0,power:34,kind:"attack"},
    {id:"ice",name:"アイス",cost:22,cast:1.25,power:28,kind:"attack"},
    {id:"lightning",name:"ライトニング",cost:30,cast:1.7,power:52,kind:"attack"},
    {id:"earth",name:"アース",cost:34,cast:2.0,power:60,kind:"attack"},
    {id:"wind",name:"ウィンド",cost:10,cast:.5,power:16,kind:"attack"},
    {id:"meteor",name:"メテオ",cost:55,cast:3.0,power:120,kind:"attack"},
    {id:"heal",name:"ヒール",cost:16,cast:.9,power:28,kind:"heal"},
    {id:"guard",name:"ガード",cost:20,cast:1.1,power:0,kind:"support",effect:"defenseUp"},
    {id:"haste",name:"ヘイスト",cost:14,cast:.8,power:0,kind:"support",effect:"speedUp"}
  ];

  const MP_ITEMS=[
    {name:"魔力回復薬",kind:"mpRestore",value:50,useSeconds:1,slots:1,weight:.5},
    {name:"大魔力回復薬",kind:"mpRestore",value:70,useSeconds:1.5,slots:2,weight:.8}
  ];

  const BEHAVIOR_PARTS=Object.freeze({
    homing:{id:"homing",name:"ホーミング",mp:8,time:.04},
    split:{id:"split",name:"分裂",mp:10,time:.05},
    boomerang:{id:"boomerang",name:"ブーメラン",mp:9,time:.05},
    stop:{id:"stop",name:"停止",mp:6,time:.03},
    accelerate:{id:"accelerate",name:"加速",mp:5,time:.02},
    decelerate:{id:"decelerate",name:"減速",mp:5,time:.02},
    speedUp:{id:"speedUp",name:"高速化",mp:4,time:.02},
    slowDown:{id:"slowDown",name:"低速化",mp:4,time:.02},
    curveRight:{id:"curveRight",name:"右カーブ",mp:5,time:.02},
    curveLeft:{id:"curveLeft",name:"左カーブ",mp:5,time:.02},
    sine:{id:"sine",name:"蛇行",mp:6,time:.03},
    reverse:{id:"reverse",name:"反転",mp:6,time:.03},
    bounce:{id:"bounce",name:"跳弾",mp:7,time:.03},
    pierce:{id:"pierce",name:"貫通",mp:8,time:.03},
    trigger:{id:"trigger",name:"トリガー",mp:10,time:.04},
    timer:{id:"timer",name:"タイマー",mp:10,time:.04},
    delay:{id:"delay",name:"遅延",mp:4,time:.02},
    spread:{id:"spread",name:"拡散",mp:5,time:.02},
    enlarge:{id:"enlarge",name:"拡大",mp:7,time:.03},
    heavy:{id:"heavy",name:"重化",mp:8,time:.05},
    light:{id:"light",name:"軽量化",mp:3,time:.01}
  });

  const EXTRA_SPELLS=[
    {id:"attackUp",name:"アタックアップ",cost:15,cast:.8,power:0,kind:"support",effect:"attackUp"},
    {id:"speedUp",name:"スピードアップ",cost:15,cast:.8,power:0,kind:"support",effect:"speedUp"},
    {id:"defenseUp",name:"ディフェンスアップ",cost:16,cast:.85,power:0,kind:"support",effect:"defenseUp"},
    {id:"slow",name:"スロー",cost:15,cast:.8,power:0,kind:"debuff",effect:"slow"},
    {id:"burn",name:"バーン",cost:18,cast:.9,power:45,kind:"debuff",effect:"burn"},
    {id:"freeze",name:"フリーズ",cost:22,cast:1.0,power:0,kind:"debuff",effect:"freeze"},
    {id:"defenseDown",name:"ディフェンスダウン",cost:16,cast:.85,power:0,kind:"debuff",effect:"defenseDown"},
    {id:"poison",name:"ポイズン",cost:20,cast:1.0,power:35,kind:"debuff",effect:"poison"},
    {id:"attackDown",name:"アタックダウン",cost:16,cast:.85,power:0,kind:"debuff",effect:"attackDown"},
    {id:"blind",name:"ブラインド",cost:18,cast:.9,power:0,kind:"debuff",effect:"blind"},
    {id:"regen",name:"リジェネ",cost:22,cast:1.0,power:40,kind:"support",effect:"regen"},
    {id:"barrier",name:"バリア",cost:24,cast:1.1,power:30,kind:"support",effect:"barrier"},
    // ===== スペル追加（合計40種化）: 攻撃9・回復2・支援4・弱体4 =====
    {id:"flameBurst",name:"フレイムバースト",cost:26,cast:1.3,power:48,kind:"attack"},
    {id:"frostLance",name:"フロストランス",cost:28,cast:1.4,power:44,kind:"attack"},
    {id:"thunderBolt",name:"サンダーボルト",cost:36,cast:1.8,power:66,kind:"attack"},
    {id:"rockBlast",name:"ロックブラスト",cost:24,cast:1.2,power:40,kind:"attack"},
    {id:"galeBlade",name:"ゲイルブレード",cost:14,cast:.6,power:22,kind:"attack"},
    {id:"starFall",name:"スターフォール",cost:48,cast:2.6,power:100,kind:"attack"},
    {id:"shadowBolt",name:"シャドウボルト",cost:32,cast:1.5,power:58,kind:"attack"},
    {id:"holyLance",name:"ホーリーランス",cost:38,cast:1.9,power:72,kind:"attack"},
    {id:"aquaJet",name:"アクアジェット",cost:20,cast:.9,power:32,kind:"attack"},
    {id:"greaterHeal",name:"グレーターヒール",cost:34,cast:1.6,power:65,kind:"heal"},
    {id:"refresh",name:"リフレッシュ",cost:26,cast:1.2,power:55,kind:"support",effect:"regen"},
    {id:"protection",name:"プロテクション",cost:26,cast:1.2,power:45,kind:"support",effect:"barrier"},
    {id:"quickness",name:"クイックネス",cost:20,cast:.9,power:0,kind:"support",effect:"speedUp"},
    {id:"enchant",name:"エンチャント",cost:22,cast:1.0,power:0,kind:"support",effect:"attackUp"},
    {id:"safetyBarrier",name:"セーフティバリア",cost:18,cast:.9,power:0,kind:"support",effect:"defenseUp"},
    {id:"venom",name:"ヴェノム",cost:26,cast:1.1,power:50,kind:"debuff",effect:"poison"},
    {id:"weakness",name:"ウィークネス",cost:22,cast:1.0,power:0,kind:"debuff",effect:"attackDown"},
    {id:"armorBreak",name:"アーマーブレイク",cost:24,cast:1.1,power:0,kind:"debuff",effect:"defenseDown"},
    {id:"frostBind",name:"フロストバインド",cost:28,cast:1.3,power:0,kind:"debuff",effect:"freeze"},
    // ===== スペル追加第2弾（+40種、合計80種）: 攻撃18・回復4・支援8・弱体10 =====
    // effect:"blast" は着弾点の周囲へ半分の範囲ダメージ、"chain" は近傍の敵へ伝播、
    // "drain" は与ダメージの30%を術者が回復する（applySpellEffect／applyElementalRiderで処理）。
    {id:"ember",name:"エンバー",cost:8,cast:.4,power:12,kind:"attack"},
    {id:"fireball",name:"ファイアボール",cost:30,cast:1.5,power:42,kind:"attack",effect:"blast",radius:55},
    {id:"inferno",name:"インフェルノ",cost:50,cast:2.8,power:88,kind:"attack",effect:"blast",radius:70},
    {id:"iceShard",name:"アイスシャード",cost:12,cast:.5,power:18,kind:"attack"},
    {id:"blizzard",name:"ブリザード",cost:46,cast:2.4,power:78,kind:"attack",effect:"blast",radius:65},
    {id:"spark",name:"スパーク",cost:9,cast:.4,power:13,kind:"attack"},
    {id:"thunderStorm",name:"サンダーストーム",cost:44,cast:2.2,power:62,kind:"attack",effect:"chain"},
    {id:"plasmaBolt",name:"プラズマボルト",cost:40,cast:2.0,power:78,kind:"attack"},
    {id:"stoneSpike",name:"ストーンスパイク",cost:26,cast:1.3,power:46,kind:"attack"},
    {id:"quake",name:"クエイク",cost:42,cast:2.2,power:70,kind:"attack",effect:"blast",radius:60},
    {id:"windCutter",name:"ウィンドカッター",cost:16,cast:.7,power:26,kind:"attack"},
    {id:"tempest",name:"テンペスト",cost:34,cast:1.7,power:50,kind:"attack",effect:"chain"},
    {id:"tidalWave",name:"タイダルウェーブ",cost:38,cast:1.9,power:64,kind:"attack",effect:"blast",radius:60},
    {id:"drainLife",name:"ドレインライフ",cost:30,cast:1.5,power:40,kind:"attack",effect:"drain"},
    {id:"soulDrain",name:"ソウルドレイン",cost:46,cast:2.3,power:68,kind:"attack",effect:"drain"},
    {id:"divineRay",name:"ディバインレイ",cost:44,cast:2.1,power:84,kind:"attack"},
    {id:"comet",name:"コメット",cost:60,cast:3.2,power:130,kind:"attack",effect:"blast",radius:75},
    {id:"voidBolt",name:"ヴォイドボルト",cost:28,cast:1.35,power:50,kind:"attack"},
    {id:"minorHeal",name:"マイナーヒール",cost:8,cast:.5,power:14,kind:"heal"},
    {id:"blessedHeal",name:"ブレスドヒール",cost:28,cast:1.4,power:50,kind:"heal"},
    {id:"grandHeal",name:"グランドヒール",cost:48,cast:2.2,power:95,kind:"heal"},
    {id:"sanctuary",name:"サンクチュアリ",cost:58,cast:2.8,power:130,kind:"heal"},
    {id:"rejuvenation",name:"リジュビネーション",cost:16,cast:.8,power:30,kind:"support",effect:"regen"},
    {id:"vigor",name:"ヴィガー",cost:30,cast:1.3,power:70,kind:"support",effect:"regen"},
    {id:"ward",name:"ウォード",cost:14,cast:.7,power:18,kind:"support",effect:"barrier"},
    {id:"manaShield",name:"マナシールド",cost:30,cast:1.25,power:55,kind:"support",effect:"barrier"},
    {id:"aegis",name:"イージス",cost:34,cast:1.4,power:70,kind:"support",effect:"barrier"},
    {id:"battleCry",name:"バトルクライ",cost:10,cast:.5,power:0,kind:"support",effect:"attackUp"},
    {id:"swiftStep",name:"スウィフトステップ",cost:12,cast:.6,power:0,kind:"support",effect:"speedUp"},
    {id:"ironSkin",name:"アイアンスキン",cost:24,cast:1.1,power:0,kind:"support",effect:"defenseUp"},
    {id:"ignite",name:"イグナイト",cost:24,cast:1.0,power:70,kind:"debuff",effect:"burn"},
    {id:"wildfire",name:"ワイルドファイア",cost:34,cast:1.5,power:110,kind:"debuff",effect:"burn"},
    {id:"toxin",name:"トキシン",cost:30,cast:1.3,power:70,kind:"debuff",effect:"poison"},
    {id:"miasma",name:"ミアズマ",cost:38,cast:1.6,power:90,kind:"debuff",effect:"poison"},
    {id:"frostbite",name:"フロストバイト",cost:16,cast:.8,power:0,kind:"debuff",effect:"freeze"},
    {id:"deepFreeze",name:"ディープフリーズ",cost:34,cast:1.5,power:0,kind:"debuff",effect:"freeze"},
    {id:"heavySlow",name:"ヘビースロー",cost:22,cast:1.0,power:0,kind:"debuff",effect:"slow"},
    {id:"curse",name:"カース",cost:28,cast:1.3,power:0,kind:"debuff",effect:"attackDown"},
    {id:"shatter",name:"シャッター",cost:30,cast:1.3,power:0,kind:"debuff",effect:"defenseDown"},
    {id:"dazzle",name:"ダズル",cost:24,cast:1.1,power:0,kind:"debuff",effect:"blind"}
  ];

  SPELLS.push(...EXTRA_SPELLS);

  const BEHAVIOR_MOVEMENT_POOL=[
    "homing",
    "split",
    "boomerang",
    "stop",
    "accelerate",
    "decelerate",
    "speedUp",
    "slowDown",
    "curveRight",
    "curveLeft",
    "sine",
    "reverse",
    "bounce",
    "pierce",
    "delay",
    "spread",
    "enlarge",
    "heavy",
    "light"
  ];

  function behaviorDefinition(id){
    return BEHAVIOR_PARTS[id] || null;
  }

  function spellDefinition(id){
    return SPELLS.find(spell=>spell.id===id) || null;
  }

  function normalizeConstruction(construction, fallbackSpells=[]){
    const source=Array.isArray(construction) && construction.length
      ? construction
      : fallbackSpells.map(spell=>({
          kind:"spell",
          id:spell.id
        }));

    return source
      .map(node=>{
        if(typeof node==="string"){
          if(spellDefinition(node)){
            return {kind:"spell",id:node};
          }

          if(behaviorDefinition(node)){
            return {kind:"behavior",id:node};
          }

          return null;
        }

        if(node?.kind==="spell" && spellDefinition(node.id)){
          return {kind:"spell",id:node.id};
        }

        if(node?.kind==="behavior" && behaviorDefinition(node.id)){
          return {kind:"behavior",id:node.id};
        }

        return null;
      })
      .filter(Boolean);
  }

  function randomConstruction(){
    const spells=randomSpells();
    const nodes=[];

    spells.forEach(spell=>{
      if(Math.random()<.38){
        const id=
          BEHAVIOR_MOVEMENT_POOL[
            Math.floor(
              Math.random()*BEHAVIOR_MOVEMENT_POOL.length
            )
          ];

        nodes.push({
          kind:"behavior",
          id
        });
      }

      nodes.push({
        kind:"spell",
        id:spell.id
      });
    });

    return nodes;
  }

  // コスト・詠唱時間はコンパイル後の射撃から数える
  // （重化/軽量化の倍率を反映するため）。payload も再帰で含める。
  function compiledTotals(construction){
    let cost=0,cast=0;
    const walk=shot=>{
      if(!shot)return;
      cost+=Number(shot.spell?.cost)||0;
      cast+=Number(shot.spell?.cast)||0;
      for(const id of shot.behaviors||[]){
        const def=behaviorDefinition(id);
        cost+=Math.round((def?.mp||0)*
          (G()?.jobWheelEffects?.()?.behaviorMpMultiplier||1));
        cast+=def?.time||0;
      }
      walk(shot.payload);
    };
    for(const shot of compileConstruction(construction))walk(shot);
    return {cost,cast};
  }

  function constructionCost(construction){
    return compiledTotals(construction).cost;
  }

  function constructionCastTime(construction){
    return compiledTotals(construction).cast*
      (G()?.jobWheelEffects?.()?.castTimeMultiplier||1);
  }

  function constructionLabel(construction){
    const nodes=normalizeConstruction(construction);

    return nodes.map(node=>{
      if(node.kind==="spell"){
        return spellDefinition(node.id)?.name || node.id;
      }

      return "["+(behaviorDefinition(node.id)?.name || node.id)+"]";
    }).join(" → ");
  }

  function compileConstruction(construction){
    const nodes=normalizeConstruction(construction);
    const shots=[];
    let pending=[];
    let payloadOwner=null;

    for(const node of nodes){
      if(node.kind==="behavior"){
        pending.push(node.id);
        continue;
      }

      const shot={
        spell:clone(spellDefinition(node.id)),
        behaviors:pending.slice(),
        payload:null,
        delay:0,
        spreadAngle:0,
        radiusBonus:0
      };
      // トレードオフ系・形状系ノードの適用（重ね掛け可能）。
      for(const id of shot.behaviors){
        if(id==="heavy"){
          shot.spell.power=Math.round(shot.spell.power*1.5);
          shot.spell.cast=shot.spell.cast*1.4;
        }else if(id==="light"){
          shot.spell.power=Math.round(shot.spell.power*.7);
          shot.spell.cast=shot.spell.cast*.6;
          shot.spell.cost=Math.round(shot.spell.cost*.7);
        }else if(id==="delay"){
          shot.delay+=.35;
        }else if(id==="spread"){
          shot.spreadAngle+=.18;
        }else if(id==="enlarge"){
          shot.radiusBonus+=6;
        }
      }

      pending=[];

      if(payloadOwner){
        payloadOwner.payload=shot;
        payloadOwner=null;
      }else{
        shots.push(shot);
      }

      if(
        shot.behaviors.includes("trigger") ||
        shot.behaviors.includes("timer")
      ){
        payloadOwner=shot;
      }
    }

    return shots;
  }

  const projectiles=[];

  function projectileSpeed(spell,behaviors){
    let speed=240;

    if(spell.id==="lightning")speed=320;
    if(spell.id==="heal")speed=220;
    if(spell.id==="wind")speed=430;
    if(spell.id==="earth")speed=200;
    if(spell.id==="meteor")speed=260;

    const speedUpCount=
      behaviors.filter(id=>id==="speedUp").length;
    const slowDownCount=
      behaviors.filter(id=>id==="slowDown").length;

    if(speedUpCount){
      speed*=1.8+.45*(speedUpCount-1);
    }

    if(slowDownCount){
      speed*=.55*Math.pow(.8,slowDownCount-1);
    }

    return speed;
  }

  function magicTargets(g=G(),includeInactive=false){
    if(!g)return [];

    const companionTargets=window.EFRPet?.getMagicTargets?.(includeInactive);
    const companions=Array.isArray(companionTargets)
      ? companionTargets
      : (window.EFRPetStates||[]);
    const candidates=[g.player,...(g.enemies||[]),...companions];
    const seen=new Set();

    return candidates.filter(target=>{
      if(
        !target ||
        seen.has(target) ||
        !Number.isFinite(Number(target.x)) ||
        !Number.isFinite(Number(target.y)) ||
        target.dead ||
        (!includeInactive && Number(target.hp||0)<=0)
      )return false;

      seen.add(target);
      return true;
    });
  }

  function findHomingTarget(projectile){
    const g=G();
    if(!g || !projectile)return null;

    let best=null;
    let bestDistance=Infinity;

    for(const target of magicTargets(g)){
      // Do not home back into the caster unless the projectile is returning.
      if(target===g.player && !projectile.returning)continue;

      const distance=Math.hypot(
        target.x-projectile.x,
        target.y-projectile.y
      );

      if(
        distance<bestDistance &&
        distance<=projectile.range
      ){
        best=target;
        bestDistance=distance;
      }
    }

    return best;
  }

    const SPELL_PROJECTILE_COLORS=Object.freeze({
    fire:"#ef713f",
    ice:"#78c9f0",
    lightning:"#e7dc72",
    heal:"#71d6b5",
    guard:"#78c5ed",
    haste:"#60e6b0",
    attackUp:"#ffd166",
    speedUp:"#65e0a4",
    defenseUp:"#82c9f1",
    slow:"#a78bfa",
    burn:"#f05b45",
    freeze:"#63d8fa",
    defenseDown:"#e07ae8",
    earth:"#d29a4b",
    wind:"#a8e6b0",
    meteor:"#ff9a3c",
    poison:"#8ee63a",
    attackDown:"#7a86e8",
    blind:"#8a90b8",
    regen:"#57cc6e",
    barrier:"#ffe08a",
    flameBurst:"#ff7847",
    frostLance:"#9adcff",
    thunderBolt:"#f5e663",
    rockBlast:"#c98d4e",
    galeBlade:"#b5f0c0",
    starFall:"#ffd9f2",
    shadowBolt:"#9a6ae0",
    holyLance:"#fff3b0",
    aquaJet:"#4ecbe8",
    greaterHeal:"#8ff0c8",
    refresh:"#6ee7a0",
    protection:"#ffe9a8",
    quickness:"#7df0c8",
    enchant:"#ffc46b",
    safetyBarrier:"#8fd0ff",
    venom:"#a8e063",
    weakness:"#8a94e8",
    armorBreak:"#f08ad8",
    frostBind:"#7ae0fa",
    ember:"#ff9a5c",
    fireball:"#ff6a33",
    inferno:"#ff4d2e",
    iceShard:"#b8e6ff",
    blizzard:"#d6f4ff",
    spark:"#fff3a0",
    thunderStorm:"#e8d84a",
    plasmaBolt:"#c8f06a",
    stoneSpike:"#e0aa5e",
    quake:"#b87f3e",
    windCutter:"#c4f5cd",
    tempest:"#8fe8a8",
    tidalWave:"#3ea8e0",
    drainLife:"#b04ae0",
    soulDrain:"#8a2be2",
    divineRay:"#fff8c8",
    comet:"#ffb347",
    voidBolt:"#6a4ae0",
    minorHeal:"#a8e6c8",
    blessedHeal:"#7df0bc",
    grandHeal:"#5ce8b0",
    sanctuary:"#c8ffe8",
    rejuvenation:"#4ad66e",
    vigor:"#3ec95e",
    ward:"#ffeeb0",
    manaShield:"#ffd94a",
    aegis:"#fff0a0",
    battleCry:"#ffb84d",
    swiftStep:"#5ce8c0",
    ironSkin:"#a8c8e8",
    ignite:"#ff5c33",
    wildfire:"#ff3300",
    toxin:"#6ee63a",
    miasma:"#5cb85c",
    frostbite:"#a8ecff",
    deepFreeze:"#4ac8f0",
    heavySlow:"#8a6ae0",
    curse:"#7a5ae8",
    shatter:"#f06ad8",
    dazzle:"#c8ccd8"
  });

  function modifyOutgoingDamage(damage,attacker=G()?.player){
    const amount=Math.max(0,Number(damage)||0);

    if(!attacker || Number(attacker.attackUpTimer||0)<=0){
      return amount;
    }

    return Math.max(
      0,
      Math.round(
        amount*Math.max(1,Number(attacker.attackUpMultiplier)||1.25)
      )
    );
  }

  function modifyIncomingDamage(target,damage){
    const amount=Math.max(0,Number(damage)||0);
    if(!target || amount<=0)return amount;

    let adjusted=amount;

    if(Number(target.defenseUpTimer||0)>0){
      adjusted=Math.max(
        1,
        adjusted-Math.max(0,Number(target.defenseUpReduction)||4)
      );
    }

    if(Number(target.defenseDownTimer||0)>0){
      adjusted+=Math.max(
        0,
        Number(target.defenseDownReduction)||4
      );
    }

    if(Number(target.barrierHp||0)>0 && adjusted>0){
      const absorbed=Math.min(
        Number(target.barrierHp),
        adjusted
      );
      target.barrierHp-=absorbed;
      adjusted-=absorbed;
    }

    return adjusted;
  }

  function characterSpeedMultiplier(target){
    if(!target)return 1;
    if(Number(target.freezeTimer||0)>0)return 0;

    let multiplier=1;

    if(Number(target.speedUpTimer||0)>0){
      multiplier*=Math.max(
        1,
        Number(target.speedUpMultiplier)||1.25
      );
    }

    if(Number(target.slowTimer||0)>0){
      multiplier*=Math.max(
        0,
        Math.min(1,Number(target.slowMultiplier)||.5)
      );
    }

    // 油まみれは足を取られる（油ゾーン退出後も残る）。
    if(Number(target.oiledTimer||0)>0)multiplier*=.85;

    return multiplier;
  }

  function playerSpeedMultiplier(){
    return characterSpeedMultiplier(G()?.player);
  }

  function applyMagicDamage(target,damage,opts){
    const g=G();
    const amount=Math.max(0,Number(damage)||0);
    if(!target || amount<=0)return 0;

    if(
      Array.isArray(g?.enemies) &&
      g.enemies.includes(target) &&
      typeof g.resolveEnemyDamage==="function"
    ){
      return g.resolveEnemyDamage(target,amount,opts);
    }

    if(typeof g?.applyDamage==="function"){
      return g.applyDamage(target,amount,opts);
    }

    const before=Math.max(0,Number(target.hp)||0);
    target.hp=Math.max(0,before-amount);
    return Math.min(before,amount);
  }

  // 杖の属性補正（段階6）＋装備オプションの集約参照。
  // 属性はクラス表（スペルから引く）が正本。
  function staffModifier(){
    const staff=activeStaff();
    return staff
      ? window.EFRWeaponClass?.staffElementModifier?.(staff)
      : null;
  }
  function weaponMods(){
    return window.EFREquipmentOptions?.activeWeaponMods?.() || null;
  }
  // 爆発半径倍率: 波及オプション x 炎の杖x1.25。
  function aoeMultiplier(){
    return (weaponMods()?.aoeMult ?? 1)*
      (staffModifier()?.aoeMult ?? 1);
  }
  // 凍結・鈍足時間倍率: 凍結強化オプション x 氷の杖x1.4。
  function frostMultiplier(){
    return (weaponMods()?.frostDurationMult ?? 1)*
      (staffModifier()?.frostDurationMult ?? 1);
  }

  /* 燃焼付与の共通規則（状態異常相互作用）:
     濡れ中は燃焼が不発で濡れだけ消える。油まみれは持続2倍・
     tick1.5倍。既に燃えていれば上書きしない（force時を除く）。 */
  function tryApplyBurn(target,duration,tickDamage,source,force){
    if(!target||target.dead)return false;
    if(Number(target.burnTimer||0)>0&&!force)return false;
    if(Number(target.wetTimer||0)>0){
      target.wetTimer=0;
      return false;
    }
    const oiled=Number(target.oiledTimer||0)>0;
    target.burnTimer=duration*(oiled?2:1);
    target.burnDamage=Math.max(1,Math.round(tickDamage*(oiled?1.5:1)));
    target.burnTick=.5;
    target.burnSource=source;
    return true;
  }

  function applySpellEffect(spell,target){
    const g=G();
    if(!target)return;

    if(spell.kind==="attack"){
      const staff=activeStaff();
      const base=modifyOutgoingDamage(spell.power,g?.player);
      // 装備オプション（杖）: 状況補正とクリティカル
      const hitInfo={};
      let damage=
        window.EFREquipmentOptions?.modifyOutgoingHit?.(
          staff,
          target,
          base,
          hitInfo
        ) ?? base;
      // 濡れ中の敵への雷は×1.3（連鎖増幅と重なる段取り）。
      const spellElement=
        window.EFRWeaponClass?.spellElement?.(spell.id);
      if(
        spellElement==="lightning" &&
        Number(target.wetTimer||0)>0
      )damage*=1.3;
      // 強個体魔法使い「属性転換」: 被弾した属性への耐性（×0.4）を
      // 10秒得て、弱点（×1.4）が炎→氷→雷→炎と回る。
      if(
        target.elite &&
        (target.role==="caster"||target.key==="caster") &&
        window.EFRSpecTables.ELEMENTAL_TRIO.includes(spellElement)
      ){
        if(Number(target.resistTimer||0)>0){
          if(target.resistElement===spellElement)damage*=.4;
          else if(target.weakElement===spellElement)damage*=1.4;
        }
        const cycle=[...window.EFRSpecTables.ELEMENTAL_TRIO];
        target.resistElement=spellElement;
        target.weakElement=
          cycle[(cycle.indexOf(spellElement)+1)%cycle.length];
        target.resistTimer=10;
      }
      const applied=applyMagicDamage(
        target,
        damage,
        {crit:!!hitInfo.crit,feedback:"magicHit"}
      );
      // 装備オプション（杖）: 吸血・MP吸収
      window.EFREquipmentOptions?.afterOutgoingHit?.(
        staff,
        target,
        applied || 0,
        Number(target.hp||0)<=0
      );
      applyElementalRider(spell,target,damage);
      if(spell.effect==="drain"){
        // 吸収: 与ダメージの30%を術者が回復する
        const pl=g?.player;
        const drained=Math.round((Number(applied)||0)*.3);
        if(pl && drained>0){
          pl.hp=Math.min(
            Math.max(0,Number(pl.maxHp)||100),
            Math.max(0,Number(pl.hp)||0)+drained
          );
        }
      }
      return;
    }

    if(spell.kind==="heal"){
      const wheelFx=g?.jobWheelEffects?.();
      const healAmount=Math.round(Math.max(0,Number(spell.power)||0)*(wheelFx?.spellHealMultiplier||1));
      target.hp=Math.min(
        Math.max(0,Number(target.maxHp)||100),
        Math.max(0,Number(target.hp)||0)+healAmount
      );
      // 加護の輪（支援キーストーン）: 回復魔法が連れているペットにも届く
      if(target===g?.player && wheelFx?.supportAura){
        window.EFRPet?.healEquippedPets?.(healAmount);
      }
      return;
    }

    const effect=spell.effect || ({guard:"defenseUp",haste:"speedUp"})[spell.id] || "";

    // ホイール: 自分へのバフは持続が延びる
    const buffDurMult=target===g?.player
      ? 1+(g?.jobWheelEffects?.()?.buffDurationAdd||0)
      : 1;

    if(effect==="attackUp"){
      target.attackUpTimer=8*buffDurMult;
      target.attackUpMultiplier=1.25;
      return;
    }

    if(effect==="speedUp"){
      target.speedUpTimer=8*buffDurMult;
      target.speedUpMultiplier=1.25;
      return;
    }

    if(effect==="defenseUp"){
      target.defenseUpTimer=8*buffDurMult;
      target.defenseUpReduction=4+(target===g?.player?(g?.jobWheelEffects?.()?.defenseUpReductionBonus||0):0);
      return;
    }

    if(effect==="slow"){
      target.slowTimer=5;
      target.slowMultiplier=.5;
      return;
    }

    if(effect==="burn"){
      // 燃焼強化オプション: 時間+1秒・継続ダメージ+50%。
      const mods=weaponMods();
      // power は総量。0.5秒×10tick で割って1tick分にする。
      tryApplyBurn(
        target,
        5+(mods?.burnDurationAdd||0),
        Math.max(1,Math.round(
          Number(spell.power||45)/10*(mods?.burnPowerMult ?? 1))),
        "spell",
        true
      );
      return;
    }

    if(effect==="freeze"){
      // 凍結強化オプションx1.4・氷の杖x1.4（段階6で接続。
      // 旧 freezeBoost 参照は存在しないフィールドで死んでいた）。
      // 濡れを消費して凍結+1秒（凍りやすくなる）。
      const wetBonus=Number(target.wetTimer||0)>0 ? 1 : 0;
      if(wetBonus)target.wetTimer=0;
      target.freezeTimer=2*frostMultiplier()+wetBonus;
      return;
    }

    if(effect==="defenseDown"){
      target.defenseDownTimer=5;
      target.defenseDownReduction=4;
    }

    if(effect==="poison"){
      target.poisonTimer=12;
      // power は総量。1秒×12tick で割る。
      target.poisonDamage=Math.max(1,Math.round(
        Number(spell.power||35)/12));
      target.poisonTick=1;
    }

    if(effect==="attackDown"){
      target.attackDownTimer=8;
      target.attackDownMultiplier=.7;
    }

    if(effect==="blind"){
      target.blindTimer=6;
    }

    if(effect==="regen"){
      target.regenTimer=10;
      target.regenAmount=Math.max(
        1,
        Math.round(Number(spell.power||40)/10)
      );
      target.regenTick=1;
    }

    if(effect==="barrier"){
      target.barrierHp=Math.max(
        Number(target.barrierHp||0),
        Number(spell.power||30)
      );
    }
  }

  function isEnemyTarget(target){
    const g=G();

    return Boolean(
      target &&
      target!==g?.player &&
      (g?.enemies||[]).includes(target)
    );
  }

  function applyElementalRider(spell,target,damage){
    if(!isEnemyTarget(target))return;

    if(spell.effect==="blast"){
      // 範囲爆発: 着弾点の周囲にも半分のダメージ（メテオと同じ型）
      const g=G();

      for(const enemy of g?.enemies||[]){
        if(!enemy || enemy.dead || enemy===target)continue;

        if(
          Math.hypot(enemy.x-target.x,enemy.y-target.y)<=
          (Number(spell.radius)||55)*aoeMultiplier()
        ){
          applyMagicDamage(
            enemy,
            Math.max(1,Math.round(damage*.5))
          );
        }
      }
      return;
    }

    if(spell.effect==="chain"){
      // 連鎖: ライトニングと同じ伝播処理を再利用する
      if(!target.dead)chainLightning(target,damage);
      return;
    }

    if(spell.id==="meteor"){
      // 着弾点の周囲にも半分のダメージ
      const g=G();

      for(const enemy of g?.enemies||[]){
        if(!enemy || enemy.dead || enemy===target)continue;

        if(
          Math.hypot(enemy.x-target.x,enemy.y-target.y)<=
          // 波及オプション・炎の杖で爆発範囲を広げる
          60*aoeMultiplier()
        ){
          applyMagicDamage(
            enemy,
            Math.max(1,Math.round(damage*.5))
          );
        }
      }
      return;
    }

    if(target.dead)return;

    if(spell.id==="fire"){
      const mods=weaponMods();
      tryApplyBurn(
        target,
        2+(mods?.burnDurationAdd||0),
        Math.round(4*(mods?.burnPowerMult ?? 1)),
        "weak"
      );
      return;
    }

    if(spell.id==="ice"){
      // 熱衝撃：燃えている敵に当てると追加ダメージ＋消火
      if(Number(target.burnTimer||0)>0){
        target.burnTimer=0;
        applyMagicDamage(target,18);
      }

      if(!(Number(target.slowTimer||0)>0)){
        // 凍結強化オプション・氷の杖で鈍足時間を延ばす。
        target.slowTimer=2*frostMultiplier();
        target.slowMultiplier=.7;
      }
      return;
    }

    if(spell.id==="lightning"){
      chainLightning(target,damage);
      return;
    }

    // 属性ライダーの一般化: 同属性の攻撃スペル全般に弱い追加効果。
    const element=window.EFRWeaponClass?.spellElement?.(spell.id);
    if(element==="water"){
      // 水系スペル命中で濡れ6秒（雷への段取り）。
      if(!(Number(target.burnTimer||0)>0)){
        target.wetTimer=Math.max(Number(target.wetTimer||0),6);
      }
    }else if(element==="fire"){
      const mods=weaponMods();
      tryApplyBurn(
        target,
        2+(mods?.burnDurationAdd||0),
        Math.round(3*(mods?.burnPowerMult ?? 1)),
        "weak"
      );
    }else if(element==="ice"&&!(Number(target.slowTimer||0)>0)){
      target.slowTimer=1.5*frostMultiplier();
      target.slowMultiplier=.75;
    }else if(element==="lightning"){
      chainLightning(target,Math.round(damage*.5));
    }else if(element==="poison"&&!(Number(target.poisonTimer||0)>0)){
      target.poisonTimer=6;
      target.poisonDamage=2;
      target.poisonTick=1;
    }
  }

  function chainLightning(source,baseDamage){
    const g=G();
    if(!g || !source)return;

    // 凍結中・濡れ中の敵からは広く強く伝播する（重ねがけなし）
    const frozen=
      Number(source.freezeTimer||0)>0 ||
      Number(source.wetTimer||0)>0;
    const reach=frozen ? 170 : 115;
    // 連鎖増幅オプション＋雷の杖（段階6）: 跳躍回数を増やす
    const jumps=(frozen ? 3 : 2)+
      (weaponMods()?.chainBonus || 0)+
      (staffModifier()?.chainBonus || 0);
    const ratio=frozen ? .7 : .4;
    const chainDamage=Math.max(
      1,
      Math.round((Number(baseDamage)||0)*ratio)
    );

    const hit=new Set([source]);
    let from=source;

    for(let jump=0;jump<jumps;jump++){
      let best=null;
      let bestDistance=Infinity;

      for(const enemy of g.enemies||[]){
        if(!enemy || enemy.dead || hit.has(enemy))continue;

        const distance=Math.hypot(
          enemy.x-from.x,
          enemy.y-from.y
        );

        if(distance<=reach && distance<bestDistance){
          bestDistance=distance;
          best=enemy;
        }
      }

      if(!best)break;

      hit.add(best);
      applyMagicDamage(best,chainDamage);
      from=best;
    }
  }

  function updateStatusEffects(dt){
    const g=G();
    if(!g)return;
    const delta=Math.max(0,Number(dt)||0);

    // 遅延ノードの予約射撃。
    for(let i=pendingShots.length-1;i>=0;i--){
      const pending=pendingShots[i];
      pending.timer-=delta;
      if(pending.timer<=0){
        pendingShots.splice(i,1);
        spawnShot(
          pending.shot,pending.x,pending.y,pending.angle,
          pending.preventCasterSpawnHit
        );
      }
    }

    // 装備オプション（集中）: プレイヤーの静止時間を追跡する
    const pl=g.player;
    if(pl){
      if(pl._optLastX===pl.x && pl._optLastY===pl.y){
        pl._optStillSeconds=
          (Number(pl._optStillSeconds)||0)+delta;
      }else{
        pl._optStillSeconds=0;
        pl._optLastX=pl.x;
        pl._optLastY=pl.y;
      }
    }

    for(const target of magicTargets(g,true)){
      for(const key of [
        "attackUpTimer",
        "speedUpTimer",
        "defenseUpTimer",
        "slowTimer",
        "freezeTimer",
        "defenseDownTimer",
        "attackDownTimer",
        "blindTimer",
        "regenTimer",
        "wetTimer",
        "oiledTimer",
        "resistTimer"
      ]){
        const remaining=Number(target[key]||0);
        if(remaining>0){
          // 防具オプション（耐寒）: プレイヤーの鈍足・凍結は短く切れる
          const coldMult=
            target===g.player &&
            (key==="slowTimer" || key==="freezeTimer")
              ? (window.EFREquipmentOptions?.coldDurationMult?.() ?? 1)
              : 1;
          target[key]=Math.max(0,remaining-delta/coldMult);
        }
      }

      // 燃焼中は濡れが即座に乾く。
      if(Number(target.burnTimer||0)>0)target.wetTimer=0;

      const burnRemaining=Math.max(0,Number(target.burnTimer)||0);

      if(burnRemaining>0){
        const activeDelta=Math.min(delta,burnRemaining);
        let timeUntilTick=Math.max(0,Number(target.burnTick??.5));
        let elapsed=activeDelta;

        // Preserve every burn tick, including the final tick at expiry, for any target.
        while(timeUntilTick<=elapsed+1e-9){
          elapsed=Math.max(0,elapsed-timeUntilTick);
          if(!target.dead && Number(target.hp||0)>0){
            applyMagicDamage(
              target,
              Math.max(1,Number(target.burnDamage||1)),
              {dot:true}
            );
          }
          timeUntilTick=.5;
        }

        target.burnTick=Math.max(0,timeUntilTick-elapsed);
        target.burnTimer=Math.max(0,burnRemaining-delta);
      }

      const poisonRemaining=Math.max(0,Number(target.poisonTimer)||0);

      if(poisonRemaining>0){
        const activeDelta=Math.min(delta,poisonRemaining);
        let timeUntilTick=Math.max(0,Number(target.poisonTick??1));
        let elapsed=activeDelta;

        while(timeUntilTick<=elapsed+1e-9){
          elapsed=Math.max(0,elapsed-timeUntilTick);
          if(!target.dead && Number(target.hp||0)>0){
            applyMagicDamage(
              target,
              Math.max(1,Number(target.poisonDamage||1)),
              {dot:true}
            );
          }
          timeUntilTick=1;
        }

        target.poisonTick=Math.max(0,timeUntilTick-elapsed);
        target.poisonTimer=Math.max(0,poisonRemaining-delta);
      }

      const regenRemaining=Math.max(0,Number(target.regenTimer)||0);

      if(regenRemaining>0 && !target.dead && Number(target.hp||0)>0){
        const activeDelta=Math.min(delta,regenRemaining);
        let timeUntilTick=Math.max(0,Number(target.regenTick??1));
        let elapsed=activeDelta;

        while(timeUntilTick<=elapsed+1e-9){
          elapsed=Math.max(0,elapsed-timeUntilTick);
          target.hp=Math.min(
            Math.max(0,Number(target.maxHp)||100),
            Math.max(0,Number(target.hp)||0)+
              Math.max(1,Number(target.regenAmount||1))
          );
          timeUntilTick=1;
        }

        target.regenTick=Math.max(0,timeUntilTick-elapsed);
      }
    }
  }

  function spawnProjectile(shot,x,y,angle,originX=x,originY=y,launchClearance=0){
    const behaviors=shot.behaviors||[];
    const spell=shot.spell;
    const range=Number(G().activeStaffRange||330);

    const projectile={
      x,
      y,
      originX,
      originY,
      vx:Math.cos(angle),
      vy:Math.sin(angle),
      angle,
      speed:projectileSpeed(spell,behaviors),
      baseSpeed:projectileSpeed(spell,behaviors),
      range,
      traveled:0,
      age:0,
      spell,
      behaviors,
      payload:shot.payload,
      stopped:behaviors.includes("stop"),
      stopTimer:behaviors.includes("stop")?.45:0,
      returning:false,
      returned:false,
      turnDistance:0,
      hitTargets:new Set(),
      payloadReleased:false,
      payloadTimer:behaviors.includes("timer")?.8:null,
      radiusBonus:shot.radiusBonus||0,
      bouncesLeft:behaviors.filter(id=>id==="bounce").length,
      pierceLeft:behaviors.filter(id=>id==="pierce").length,
      launchClearance:Math.max(0,Number(launchClearance)||0),
      casterClearancePassed:Number(launchClearance)<=0
    };

    projectiles.push(projectile);
  }

  const pendingShots=[];
function spawnShot(shot,x,y,angle,preventCasterSpawnHit=false){
    if(shot.delay>0){
      const delayed={...shot,delay:0};
      pendingShots.push({
        shot:delayed,x,y,angle,
        timer:shot.delay,preventCasterSpawnHit
      });
      return;
    }
    const splitCount=
      shot.behaviors.filter(id=>id==="split").length;
    const split=1+Math.min(7,splitCount);
    const fanHalf=Math.min(.6,.16+.07*(split-1));

    for(let i=0;i<split;i++){
      const offset=
        (split===1
          ? 0
          : -fanHalf+2*fanHalf*(i/(split-1)))
        +(shot.spreadAngle
          ? (Math.random()*2-1)*shot.spreadAngle
          : 0);

      spawnProjectile(
        shot,
        x,
        y,
        angle+offset,
        x,
        y,
        preventCasterSpawnHit
          ? (Number(G()?.player?.r)||10)+11
          : 0
      );
    }
  }

  function releasePayload(projectile){
    if(
      projectile.payloadReleased ||
      !projectile.payload
    ){
      return;
    }

    projectile.payloadReleased=true;

    spawnShot(
      projectile.payload,
      projectile.x,
      projectile.y,
      projectile.angle
    );
  }

  function hitProjectileTarget(projectile,target){
    if(!target)return false;
    if(projectile.hitTargets.has(target))return false;
    projectile.hitTargets.add(target);

    // 魔法命中パーティクル: 弾道方向へ扇状に飛ばす。
    window.EFRCombat?.burstDir?.(
      projectile.x,projectile.y,
      Math.atan2(projectile.vy||0,projectile.vx||1),
      8,"impact"
    );

    applySpellEffect(projectile.spell,target);

    if(projectile.payload)releasePayload(projectile);

    // 貫通は個数分だけ敵を通り抜ける。
    if(projectile.pierceLeft>0){
      projectile.pierceLeft--;
      return false;
    }
    return true;
  }

  function updateProjectiles(dt){
    const g=G();
    if(!g || (!g.running && !window.EFRTraining?.isActive?.())){
      projectiles.length=0;
      return;
    }

    const delta=Math.max(0,Number(dt)||0);

    for(let i=projectiles.length-1;i>=0;i--){
      const p=projectiles[i];
      p.age+=delta;

      if(p.payloadTimer!==null && !p.payloadReleased){
        p.payloadTimer-=delta;
        if(p.payloadTimer<=0)releasePayload(p);
      }

      if(p.stopped){
        p.stopTimer-=delta;
        if(p.stopTimer<=0){
          p.stopped=false;
        }else{
          continue;
        }
      }

      const behaviorCount=id=>
        p.behaviors.filter(x=>x===id).length;

      const homingCount=behaviorCount("homing");

      if(homingCount){
        const target=findHomingTarget(p);
        if(target){
          const targetAngle=Math.atan2(target.y-p.y,target.x-p.x);
          let deltaAngle=targetAngle-p.angle;
          while(deltaAngle>Math.PI)deltaAngle-=Math.PI*2;
          while(deltaAngle<-Math.PI)deltaAngle+=Math.PI*2;
          const turn=.09*(1+.6*(homingCount-1));
          p.angle+=Math.max(-turn,Math.min(turn,deltaAngle));
        }
      }

      const accelerateCount=behaviorCount("accelerate");

      if(accelerateCount){
        p.speed=Math.min(
          p.baseSpeed*(2.2+.5*(accelerateCount-1)),
          p.speed+180*delta
        );
      }

      const decelerateCount=behaviorCount("decelerate");

      if(decelerateCount){
        p.speed=Math.max(
          p.baseSpeed*Math.max(.12,.35-.08*(decelerateCount-1)),
          p.speed-120*delta
        );
      }

      p.angle+=.55*delta*
        (behaviorCount("curveRight")-behaviorCount("curveLeft"));
      p.angle+=Math.sin(p.age*8)*.025*behaviorCount("sine");

      if(p.behaviors.includes("reverse") && !p.returning && p.traveled>=p.range*.5){
        p.angle+=Math.PI;
        p.returning=true;
      }

      if(p.behaviors.includes("boomerang") && !p.returning && p.traveled>=p.range*.5){
        p.returning=true;
      }

      if(p.behaviors.includes("boomerang") && p.returning){
        p.angle=Math.atan2(p.originY-p.y,p.originX-p.x);
      }

      p.vx=Math.cos(p.angle);
      p.vy=Math.sin(p.angle);
      const step=p.speed*delta;
      const nextX=p.x+p.vx*step;
      const nextY=p.y+p.vy*step;

      if(g.igniteFuelDrumAt?.(nextX,nextY)){
        projectiles.splice(i,1);
        continue;
      }

      // 巣・封鎖（§21.2実装順序3）は魔法弾でも削れる。
      if(window.EFRContamination?.damageDangerObjectSegment?.(
        p.x,p.y,nextX,nextY,24
      )){
        projectiles.splice(i,1);
        continue;
      }

      if(g.blocked?.({x:nextX,y:nextY,r:5,cover:true})){
        if(p.bouncesLeft>0){
          p.bouncesLeft--;
          p.angle+=Math.PI;
          p.vx=Math.cos(p.angle);
          p.vy=Math.sin(p.angle);
          p.x+=p.vx*4;
          p.y+=p.vy*4;
          continue;
        }

        if(p.payload && !p.payloadReleased)releasePayload(p);
        projectiles.splice(i,1);
        continue;
      }

      p.x=nextX;
      p.y=nextY;
      p.traveled+=step;
      let remove=false;

      // Clear the caster's launch overlap by actual separation, not traveled distance;
      // curved/slow shots must not hit the caster merely because a timer elapsed.
      if(
        !p.casterClearancePassed &&
        Math.hypot(g.player.x-p.x,g.player.y-p.y)>=p.launchClearance
      ){
        p.casterClearancePassed=true;
      }

      for(const target of magicTargets(g)){
        // Ignore only the initial caster overlap; other actors collide normally.
        if(target===g.player && !p.casterClearancePassed)continue;

        const targetRadius=(Number(target.r)||(
          target===g.player ? 10 :
          (g.enemies||[]).includes(target) ? 12 : 11
        ))+7+(p.radiusBonus||0);
        const distance=Math.hypot(target.x-p.x,target.y-p.y);

        if(distance<=targetRadius && hitProjectileTarget(p,target)){
          remove=true;
          break;
        }
      }

      if(
        !remove &&
        p.returning &&
        (p.behaviors.includes("reverse") || p.behaviors.includes("boomerang")) &&
        Math.hypot(p.originX-p.x,p.originY-p.y)<Math.max(18,(Number(g.player?.r)||10)+8)
      ){
        remove=true;
      }

      if(!remove && p.traveled>=p.range){
        if(p.payload && !p.payloadReleased)releasePayload(p);
        remove=true;
      }

      if(remove)projectiles.splice(i,1);
    }

    updateStatusEffects(delta);
  }

  function drawProjectiles(){
    const g=G();
    if(!g?.running)return;
    const ctx=g.ctx;

    for(const p of projectiles){
      const color=SPELL_PROJECTILE_COLORS[p.spell.id] ||
        ("#b16be8");
      const trailLength=Math.max(18,Math.min(34,12+(Number(p.speed)||240)*.055));

      ctx.save();
      ctx.translate(p.x,p.y);
      ctx.rotate(p.angle);
      /* グローは太い半透明ストロークの下敷きで近似する（shadowBlur は
         モバイルGPUで高コストなため使わない）。 */
      ctx.lineCap="round";

      ctx.globalAlpha=p.stopped?.10:.16;
      ctx.strokeStyle=color;
      ctx.lineWidth=(p.spell.id==="lightning"?4.5:3.5)+7;
      ctx.beginPath();
      ctx.moveTo(-trailLength,0);
      ctx.lineTo(2,0);
      ctx.stroke();
      ctx.globalAlpha=1;

      const trail=ctx.createLinearGradient(-trailLength,0,4,0);
      trail.addColorStop(0,"rgba(255,255,255,0)");
      trail.addColorStop(.38,color);
      trail.addColorStop(.82,color);
      trail.addColorStop(1,"#fff8e8");
      ctx.strokeStyle=trail;
      ctx.lineWidth=p.spell.id==="lightning"?4.5:3.5;
      ctx.beginPath();
      ctx.moveTo(-trailLength,0);
      ctx.lineTo(2,0);
      ctx.stroke();

      ctx.strokeStyle="rgba(255,255,255,.76)";
      ctx.lineWidth=1;
      ctx.beginPath();
      ctx.moveTo(-trailLength*.64,0);
      ctx.lineTo(0,0);
      ctx.stroke();

      ctx.fillStyle=color;
      ctx.beginPath();
      ctx.ellipse(0,0,p.spell.id==="lightning"?7:6,4,0,0,Math.PI*2);
      ctx.fill();

      ctx.fillStyle="#fff8e8";
      ctx.beginPath();
      ctx.arc(1,0,2.1,0,Math.PI*2);
      ctx.fill();
      ctx.restore();
    }
  }

function clearProjectiles(){
    projectiles.length=0;
  }

  function clone(x){
    return x ? JSON.parse(JSON.stringify(x)) : x;
  }

  function tap(button,handler){
    const g=G();

    if(g?.bindTap){
      g.bindTap(button,handler);
    }else if(button){
      button.onclick=handler;
    }
  }

  function ensureState(){
    const g=G();
    if(!g)return;

    g.save.player=g.save.player || {
      level:1,
      xp:0,
      classId:"melee"
    };

    if(!CLASS[g.save.player.classId]){
      g.save.player.classId="melee";
    }

    const p=g.player;

    p.maxHp=p.maxHp || 100;
    p.maxMP=p.maxMP || 100;

    if(typeof p.mp!=="number"){
      p.mp=p.maxMP;
    }

    p.mp=Math.max(0,Math.min(p.maxMP,p.mp));
  }

  function randomSpells(){
    const pool=SPELLS.slice();

    for(let i=pool.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [pool[i],pool[j]]=[pool[j],pool[i]];
    }

    const count=1+Math.floor(Math.random()*3);

    return pool.slice(0,count).map(clone);
  }

  function makeStaff(){
    const spells=randomSpells();

    return {
      name:"魔法の杖",
      kind:"weapon",
      slotType:"weapon",
      magicStaff:true,
      damage:24,
      baseDamage:24,
      weaponLevel:1,
      range:330,
      cooldown:1.2,
      durability:90,
      maxDurability:90,
      weight:2,
      slots:2,
      spells,
      construction:randomConstruction()
    };
  }

  function behaviorCatalog(){
    return Object.values(BEHAVIOR_PARTS).map(part=>({
      id:part.id,
      name:part.name,
      mp:part.mp,
      time:part.time
    }));
  }

  function spellCatalog(){
    return SPELLS.map(spell=>({
      id:spell.id,
      name:spell.name,
      cost:spell.cost,
      power:spell.power,
      kind:spell.kind
    }));
  }

  function makeBlankStaff(){
    const staff=makeStaff();
    staff.construction=[];
    staff.spells=[];
    return staff;
  }

  function ensureStaff(staff){
    if(!staff?.magicStaff)return staff;

    // 空の杖（魔法店の白紙）は空のままにする。ここでランダム付与すると
    // 「パーツで組む」前提が崩れ、外した魔法がパーツとして増殖してしまう。
    if(
      Array.isArray(staff.spells) &&
      staff.spells.length===0 &&
      Array.isArray(staff.construction) &&
      staff.construction.length===0
    ){
      return staff;
    }

    // 魔法を全部解除した杖（挙動だけ／空）は、そのままの構成を
    // 保つ。ここでランダムな魔法を補うと、解除したはずの魔法が
    // 復活したり、残した挙動が消えたりする。固定スペルだけは
    // 属性の杖の固定装備として戻す。
    const spellLess=normalizeConstruction(
      staff.construction,
      staff.spells
    );
    if(
      spellLess.length &&
      !spellLess.some(node=>node.kind==="spell")
    ){
      staff.construction=spellLess;
      const lockedIds=(Array.isArray(staff.lockedSpells)
        ? staff.lockedSpells
        : []
      ).filter(id=>spellDefinition(id));
      for(let i=lockedIds.length-1;i>=0;i--){
        if(!staff.construction.some(
          node=>node.kind==="spell"&&node.id===lockedIds[i]
        )){
          staff.construction.unshift({
            kind:"spell",
            id:lockedIds[i]
          });
        }
      }
      staff.spells=staff.construction
        .filter(node=>node.kind==="spell")
        .map(node=>clone(spellDefinition(node.id)));
      return staff;
    }

    if(
      !Array.isArray(staff.spells) ||
      staff.spells.length<1 ||
      staff.spells.length>3
    ){
      staff.spells=randomSpells();
    }

    const normalized=normalizeConstruction(
      staff.construction,
      staff.spells
    );

    if(
      !normalized.length ||
      !normalized.some(node=>node.kind==="spell")
    ){
      staff.construction=staff.spells.map(spell=>({
        kind:"spell",
        id:spell.id
      }));
    }else{
      staff.construction=normalized;
    }

    staff.spells=staff.construction
      .filter(node=>node.kind==="spell")
      .map(node=>clone(spellDefinition(node.id)));

    // 属性の杖など固定スペルを持つ杖：固定スペルは外せず、
    // 自由に入れられるスペルは「3 - 固定数」まで
    if(Array.isArray(staff.lockedSpells)&&staff.lockedSpells.length){
      const lockedIds=staff.lockedSpells.filter(id=>spellDefinition(id));
      if(lockedIds.length){
        let nodes=Array.isArray(staff.construction)
          ? staff.construction.slice()
          : [];

        for(let i=lockedIds.length-1;i>=0;i--){
          if(!nodes.some(node=>node.kind==="spell"&&node.id===lockedIds[i])){
            nodes.unshift({kind:"spell",id:lockedIds[i]});
          }
        }

        const freeAllowance=Math.max(0,6-lockedIds.length);
        let freeSeen=0;
        nodes=nodes.filter(node=>{
          if(node.kind!=="spell")return true;
          if(lockedIds.includes(node.id))return true;
          freeSeen++;
          return freeSeen<=freeAllowance;
        });

        staff.construction=nodes;
        staff.spells=nodes
          .filter(node=>node.kind==="spell")
          .map(node=>clone(spellDefinition(node.id)));
      }
    }

    return staff;
  }

  function activeStaff(){
    const g=G();

    if(!g)return null;

    const staff=
      g.save.equipment["weapon"+g.activeWeaponSlot];

    return staff?.magicStaff
      ? ensureStaff(staff)
      : null;
  }

  function nearestTarget(range){
    const g=G();
    const p=g.player;

    let best=null;
    let bestDistance=Infinity;

    for(const enemy of g.enemies){
      if(enemy.dead)continue;

      const d=Math.hypot(
        enemy.x-p.x,
        enemy.y-p.y
      );

      if(
        d<=range+(enemy.r||15) &&
        d<bestDistance &&
        g.playerCanSeeEnemy(enemy)
      ){
        best=enemy;
        bestDistance=d;
      }
    }

    return best;
  }

  function spendMP(cost){
    const g=G();

    if(g.player.mp<cost){
      g.logMessage("MPが不足しています");
      return false;
    }

    g.player.mp-=cost;

    return true;
  }

  function useSpell(staff,construction){
    const g=G();
    const p=g.player;
    const staffMax=Number(staff.maxDurability||90);

    if(Number(p.freezeTimer||0)>0){
      g.logMessage?.("凍結中は詠唱できません");
      return;
    }

    if(
      (!g.running && !window.EFRTraining?.isActive?.()) ||
      p.casting
    )return;

    ensureStaff(staff);

    /* 耐久0%でも詠唱できる。威力は消費前の耐久で判定し、
       0%の時だけ攻撃・弱体が6割（最後の1を消費した詠唱は通常威力）。 */
    const durabilityDamageMult=
      window.EFRDurability?.weaponDamageMultiplier?.(staff) ?? 1;

    const nodes=normalizeConstruction(construction);
    // 装備オプション（杖）: MPコストと詠唱時間の補正
    const optMods=
      window.EFREquipmentOptions?.activeWeaponMods?.();
    // 無属性の杖（arcane）は消費MPx0.9（段階6）。
    const staffMod=
      window.EFRWeaponClass?.staffElementModifier?.(staff);
    const cost=Math.max(
      1,
      Math.round(
        constructionCost(nodes)*(optMods?.mpCostMult ?? 1)*
          (staffMod?.mpCostMult ?? 1)*
          (g.jobWheelEffects?.()?.spellMpCostMultiplier ?? 1)
      )
    );
    // 集中オプション: 詠唱開始時点で0.3秒以上静止していたら
    // 威力x1.2（静止時間は updateStatusEffects が追跡）。
    const stationaryBoost=
      Number(p._optStillSeconds||0)>=.3
        ? (optMods?.stationaryMult ?? 1)
        : 1;
    let cast=constructionCastTime(nodes)*
      (optMods?.cooldownMult ?? 1);
    // メテオの真髄（魔法キーストーン）: 高コスト魔法の詠唱 −30%
    if(cost>=30 && g.jobWheelEffects?.()?.meteorMastery)cast*=0.7;

    if(
      !window.EFRTraining?.isActive?.() &&
      !spendMP(cost)
    )return;

    p.casting=true;

    const started=performance.now();
    const duration=cast*1000;
    p._castStartedAt=started;
    p._castDurationMs=duration;

    const bar=document.getElementById("efrCastBar");
    const fill=document.getElementById("efrCastProgress");
    const label=document.getElementById("efrCastSpell");

    if(bar)bar.classList.remove("hidden");
    if(label){
      label.textContent=
        constructionLabel(nodes)+
        " / "+
        cost+
        "MP";
    }

    const tick=()=>{
      if(!g.running){
        p.casting=false;
        return;
      }

      if(Number(p.freezeTimer||0)>0){
        p.casting=false;
        p.mp=Math.min(p.maxMP,p.mp+cost);
        if(bar)bar.classList.add("hidden");
        if(fill)fill.style.width="0%";
        g.logMessage?.("凍結で詠唱が中断されました");
        render();
        return;
      }

      const ratio=Math.min(
        1,
        (performance.now()-started)/duration
      );

      if(fill){
        fill.style.width=(ratio*100)+"%";
      }

      if(ratio<1){
        requestAnimationFrame(tick);
        return;
      }

      p.casting=false;

      if(!window.EFRTraining?.isActive?.()){
        staff.durability=Math.max(
          0,
          Number(staff.durability??staffMax)-1
        );
      }

      g.activeStaffRange=Number(staff.range||330);

      const shots=compileConstruction(nodes);

      // 威力倍率をショットのスペル威力へ反映（ペイロード連鎖も
      // 辿る）: ホイール x 魔力増幅オプション x 集中（静止詠唱）
      // x 元素調律（属性スペルのみ）。段階6でオプション側を接続
      // （従来 spellPowerMult/elementalMult/stationaryMult は
      // 集計されるだけで消費されていなかった）。回復・支援の
      // power は対象外（攻撃・弱体のみ）。
      const wheelPowerMult=
        g.jobWheelEffects?.()?.spellPowerMultiplier||1;
      const boostShot=(shot)=>{
        if(!shot)return;
        const spell=shot.spell;
        if(spell&&(spell.kind==="attack"||spell.kind==="debuff")){
          const elemental=
            window.EFRWeaponClass?.spellElement?.(spell.id)
              ? (optMods?.elementalMult ?? 1)
              : 1;
          const mult=wheelPowerMult*
            (optMods?.spellPowerMult ?? 1)*
            stationaryBoost*elemental*durabilityDamageMult;
          if(mult!==1){
            spell.power=Math.round(
              (Number(spell.power)||0)*mult);
          }
        }
        boostShot(shot.payload);
      };
      for(const shot of shots)boostShot(shot);

      for(const shot of shots){
        spawnShot(
          shot,
          p.x,
          p.y,
          Math.atan2(
            p.facingY,
            p.facingX
          ),
          true
        );
      }
      window.EFRCombat?.playHitSound?.("magicCast");

      // 職業アクションXP（S2）：詠唱完了時に、現在の職業分だけ加算される。
      if(g.running){
        const hasSupportSpell=nodes.some(node=>{
          if(node.kind!=="spell")return false;
          const def=spellDefinition(node.id);
          return def&&(def.kind==="heal"||def.kind==="support");
        });
        if(hasSupportSpell)g.awardJobActionXP?.("castSupportSpell");
        if(cost>=30)g.awardJobActionXP?.("castBigSpell");
        else g.awardJobActionXP?.("castSpell");
      }

      if(fill){
        fill.style.width="0%";
      }

      g.renderInventory?.();
      render();
    };

    requestAnimationFrame(tick);
    render();
  }

  function castSpell(index){
    ensureState();

    const g=G();
    const staff=activeStaff();

    if(!staff){
      g.logMessage("魔法の杖を装備してください");
      return;
    }

    ensureStaff(staff);

    const construction=
      staff.construction?.length
        ? staff.construction
        : staff.spells?.map(spell=>({
            kind:"spell",
            id:spell.id
          }));

    if(!construction?.length){
      g.logMessage("魔法構築がありません");
      return;
    }

    useSpell(staff,construction);
  }

  function useMpItem(index){
    const g=G();
    const item=g.player.loot[index];

    if(!item || item.kind!=="mpRestore"){
      return false;
    }

    if(g.player.mp>=g.player.maxMP){
      g.logMessage("MPは満タンです");
      return false;
    }

    g.player.mp=Math.min(
      g.player.maxMP,
      g.player.mp+(item.value||0)
    );

    g.player.loot.splice(index,1);

    g.renderInventory?.();
    render();

    return true;
  }

  function updateHud(){

    const g=G();

    if(!g)return;

    const mp=document.getElementById("efrMp");

    if(mp){
      mp.textContent=
        Math.round(g.player.mp)+
        "/"+
        Math.round(g.player.maxMP);
    }

    const bar=document.getElementById("efrCastBar");

    if(bar){
      bar.classList.toggle(
        "hidden",
        !g.player.casting
      );
    }

    const baseClass=
      document.getElementById(
        "efrBaseClass"
      );

    if(baseClass){
      baseClass.textContent=
        CLASS[g.save.player?.classId]?.name ||
        "戦士";
    }
  }

  function renderClassPanel(){

    const g=G();

    if(!g?.save?.player){
      return;
    }

    document
      .querySelectorAll(".efrClassCard")
      .forEach(card=>{
        card.classList.toggle(
          "active",
          card.dataset.class===
          g.save.player.classId
        );
      });
  }

  let staffEditorStaff=null;
  // 編集中の構成は杖の実構成の写し。装備・解除・並び替えは
  // その場で杖へ反映するので、未保存の下書きは持たない。
  let staffEditorConstruction=[];
  // 杖がどこにあるか（stash / equipment / loot / container）。
  // 解除したパーツの戻し先を、武器パーツと同じく杖の置き場所に
  // 合わせるために使う。
  let staffEditorSourceType=null;
  let staffEditorStatus="";
  // 詳細モーダルの「編集」タブへ埋め込む時も同じ編集窓を使う。
  // 窓要素は1つだけ作り、単独パネルと埋め込み先の間を移動する
  // （追加位置はタブを往復しても残る）。
  let staffEditorWindowEl=null;
  let staffEditorCallbacks=null;

  function ensureStaffEditorPanel(){
    let panel=document.getElementById("efrStaffEditor");
    if(panel&&staffEditorWindowEl)return panel;

    if(!panel){
      panel=document.createElement("section");
      panel.id="efrStaffEditor";
      panel.className="efrStaffEditor hidden";
      document.body.appendChild(panel);
    }

    if(staffEditorWindowEl)return panel;

    const editorWindow=document.createElement("div");
    editorWindow.className="efrStaffEditorWindow";
    staffEditorWindowEl=editorWindow;

    editorWindow.innerHTML=`
        <div class="efrStaffEditorHead">
          <div>
            <h2>杖を編集</h2>
            <div id="efrStaffEditorMeta" class="loadoutMeta"></div>
          </div>
          <button type="button" data-staff-editor-close>閉じる</button>
        </div>

        <p class="efrStaffEditorGuide">
          挙動は次の魔法に適用。装備・解除はその場で反映され、解除したパーツは戻る。
        </p>

        <div id="efrStaffEditorNodes" class="efrStaffEditorNodes"></div>

        <div class="efrStaffEditorInsert">
          <label>
            追加位置
            <select id="efrStaffEditorInsertIndex"></select>
          </label>
        </div>

        <div class="efrStaffEditorChoiceBox">
          <h3>魔法を装備</h3>
          <div id="efrStaffEditorSpells" class="efrStaffEditorChoices"></div>
        </div>

        <div class="efrStaffEditorChoiceBox">
          <h3>挙動パーツを装備</h3>
          <div id="efrStaffEditorBehaviors" class="efrStaffEditorChoices"></div>
        </div>

        <div id="efrStaffEditorStatus" class="efrStaffEditorStatus" role="status"></div>

        <div class="efrStaffEditorFoot">
          <button type="button" data-staff-editor-clear>全解除</button>
        </div>
    `;

    panel.appendChild(editorWindow);

    editorWindow.addEventListener("click",event=>{
      const close=event.target.closest("[data-staff-editor-close]");
      if(close){
        closeStaffEditor();
        return;
      }

      const clear=event.target.closest("[data-staff-editor-clear]");
      if(clear){
        // 全解除: 固定スペル（属性の杖）だけ残し、他は全部外す。
        // 外した分はその場でパーツとして戻る（戻し先に空きが
        // 無ければ全解除ごと行わない）。
        const locked=new Set(staffEditorStaff?.lockedSpells||[]);
        const kept=new Set();
        const next=staffEditorConstruction.filter(node=>{
          if(node.kind!=="spell"||!locked.has(node.id)||kept.has(node.id)){
            return false;
          }
          kept.add(node.id);
          return true;
        });
        if(next.length===staffEditorConstruction.length){
          staffEditorStatus="解除できるパーツがありません";
          renderStaffEditor();
          return;
        }
        applyStaffEditorChange(next);
        return;
      }

      const addSpell=event.target.closest("[data-staff-add-spell]");
      if(addSpell){
        equipStaffEditorNode({
          kind:"spell",
          id:addSpell.dataset.staffAddSpell
        });
        return;
      }

      const addBehavior=event.target.closest("[data-staff-add-behavior]");
      if(addBehavior){
        equipStaffEditorNode({
          kind:"behavior",
          id:addBehavior.dataset.staffAddBehavior
        });
        return;
      }

      const remove=event.target.closest("[data-staff-remove]");
      if(remove){
        const index=Number(remove.dataset.staffRemove);
        const node=staffEditorConstruction[index];
        if(!node)return;
        // 固定スペルは解除できない（ボタンも無効化してあるが、
        // 古い画面からの操作でも外れないようにする）。
        const lockedIds=new Set(staffEditorStaff?.lockedSpells||[]);
        const firstLockedIndex=staffEditorConstruction.findIndex(
          entry=>entry.kind==="spell"&&entry.id===node.id
        );
        if(
          node.kind==="spell"&&
          lockedIds.has(node.id)&&
          firstLockedIndex===index
        ){
          staffEditorStatus="固定スペルは解除できません";
          renderStaffEditor();
          return;
        }
        const next=staffEditorConstruction.slice();
        next.splice(index,1);
        applyStaffEditorChange(next,{selectedIndex:index});
        return;
      }

      const move=event.target.closest("[data-staff-move]");
      if(move){
        const index=Number(move.dataset.staffIndex);
        const direction=Number(move.dataset.staffMove);
        const nextIndex=index+direction;

        if(
          index>=0 &&
          index<staffEditorConstruction.length &&
          nextIndex>=0 &&
          nextIndex<staffEditorConstruction.length
        ){
          const next=staffEditorConstruction.slice();
          [next[index],next[nextIndex]]=[next[nextIndex],next[index]];
          applyStaffEditorChange(next,{
            selectedIndex:nextIndex,
            silent:true
          });
        }

        return;
      }
    });

    return panel;
  }

  // 装備できるのは持っているパーツだけ。追加位置へ入れた構成を
  // その場で反映し、所持パーツの消費も同時に行う（不足判定は
  // applyStaffEditorChange が消費前に全部行う）。
  function equipStaffEditorNode(node){
    const select=document.getElementById("efrStaffEditorInsertIndex");
    const raw=Number(select?.value);
    const index=Number.isInteger(raw)
      ?Math.max(
          0,
          Math.min(
            raw,
            staffEditorConstruction.length
          )
        )
      :staffEditorConstruction.length;

    const next=staffEditorConstruction.slice();
    next.splice(index,0,node);
    return applyStaffEditorChange(next,{selectedIndex:index+1});
  }

  function renderStaffEditor(selectedIndex=null){
    const panel=ensureStaffEditorPanel();
    const nodes=document.getElementById("efrStaffEditorNodes");
    const meta=document.getElementById("efrStaffEditorMeta");
    const select=document.getElementById("efrStaffEditorInsertIndex");
    const spells=document.getElementById("efrStaffEditorSpells");
    const behaviors=document.getElementById("efrStaffEditorBehaviors");
    const status=document.getElementById("efrStaffEditorStatus");

    if(!nodes||!meta||!select||!spells||!behaviors)return;

    if(status)status.textContent=staffEditorStatus;

    const normalized=normalizeConstruction(staffEditorConstruction);
    staffEditorConstruction=normalized;

    const cost=constructionCost(normalized);
    const cast=constructionCastTime(normalized);

    meta.textContent=
      "合計 "+
      cost+
      "MP / 詠唱 "+
      cast.toFixed(2)+
      "秒 / ノード "+
      normalized.length;

    if(normalized.length){
      const lockedIds=new Set(staffEditorStaff?.lockedSpells||[]);
      const lockedSeen=new Set();
      nodes.innerHTML=normalized.map((node,index)=>{
        const definition=
          node.kind==="spell"
            ?spellDefinition(node.id)
            :behaviorDefinition(node.id);

        const prefix=node.kind==="spell"
          ?"魔法"
          :"挙動";

        const costLabel=node.kind==="spell"
          ?(definition?.cost||0)+"MP"
          :(definition?.mp||0)+"MP";

        const timeLabel=
          (definition?.cast??definition?.time??0).toFixed(2)+"秒";

        // 固定スペルは解除できない（属性の杖の固定装備）。
        // 同じ魔法の自由な複製は解除できるよう、固定分は
        // 最初の1つだけを固定として扱う。
        const locked=
          node.kind==="spell"&&
          lockedIds.has(node.id)&&
          !lockedSeen.has(node.id);
        if(locked)lockedSeen.add(node.id);

        return `
          <article class="efrStaffEditorNode ${node.kind}">
            <div class="efrStaffEditorNodeOrder">${index+1}</div>
            <div class="efrStaffEditorNodeMain">
              <strong>${node.kind==="spell"?spellIconMarkup(node.id):behaviorIconMarkup(node.id)}${prefix}：${definition?.name||node.id}</strong>
              <small>${costLabel} / +${timeLabel}</small>
            </div>
            <div class="efrStaffEditorNodeActions">
              <button type="button" data-staff-move="-1" data-staff-index="${index}" ${index===0?"disabled":""}>↑</button>
              <button type="button" data-staff-move="1" data-staff-index="${index}" ${index===normalized.length-1?"disabled":""}>↓</button>
              <button type="button" data-staff-remove="${index}" ${locked?'disabled title="固定スペルは解除できません"':""}>解除</button>
            </div>
          </article>
        `;
      }).join("");
    }else{
      nodes.innerHTML='<div class="efrStaffEditorEmpty">まだ構成がありません。魔法を1つ以上装備してください。</div>';
    }

    const safeSelected=
      Number.isInteger(selectedIndex)
        ?Math.max(
            0,
            Math.min(
              selectedIndex,
              normalized.length
            )
          )
        :Math.min(
            Number(select.value||normalized.length),
            normalized.length
          );

    select.innerHTML=Array.from(
      {length:normalized.length+1},
      (_,index)=>{
        const label=
          index===0
            ?"先頭に追加"
            :index===normalized.length
              ?"末尾に追加"
              :`${index+1}番目の前`;
        return `<option value="${index}">${label}</option>`;
      }
    ).join("");

    select.value=String(safeSelected);

    const partBags=staffEditorBags();
    // 追加できるのは、文脈スコープ内（探索中＝探索の所持品のみ／
    // 拠点＝倉庫＋持込）に魔法パーツとして所持している魔法だけ。
    // カタログ全体は出さない（装備時の消費・解除時の返却は
    // applyStaffEditorChange がパーツ実物で行う）。
    const ownedSpells=SPELLS.map(spell=>{
      const perBag=partBags
        .map(({bag,label})=>({
          label,
          count:spellPartCount(bag,spell.id)
        }))
        .filter(entry=>entry.count>0);
      const held=perBag.reduce(
        (sum,entry)=>sum+entry.count,
        0
      );
      return {spell,perBag,held};
    }).filter(entry=>entry.held>0);

    spells.innerHTML=ownedSpells.length
      ? ownedSpells.map(({spell,perBag,held})=>{
      const note=" / パーツ×"+held+(
            partBags.length>1
              ? "（"+perBag
                  .map(entry=>entry.label+entry.count)
                  .join("・")+"）"
              : ""
          );
      return `
      <button
        type="button"
        data-staff-add-spell="${spell.id}"
      >
        ${spellIconMarkup(spell.id)}${spell.name}
        <small>${spell.cost}MP / ${spell.cast.toFixed(2)}秒${note}</small>
      </button>
    `;
    }).join("")
      : `<div class="efrStaffEditorEmpty">${
          partBags.map(({label})=>label).filter(Boolean).join("・") ||
          "所持品"
        }に魔法パーツがありません</div>`;

    // 挙動パーツも魔法パーツと同型: 所持しているパーツだけ
    // 装備候補に出す（持っていないものは付けられない）。
    const ownedBehaviors=Object.values(BEHAVIOR_PARTS).map(part=>{
      const perBag=partBags
        .map(({bag,label})=>({
          label,
          count:behaviorPartCount(bag,part.id)
        }))
        .filter(entry=>entry.count>0);
      const held=perBag.reduce(
        (sum,entry)=>sum+entry.count,
        0
      );
      return {part,perBag,held};
    }).filter(entry=>entry.held>0);

    behaviors.innerHTML=ownedBehaviors.length
      ? ownedBehaviors.map(({part,perBag,held})=>{
      const note=" / パーツ×"+held+(
            partBags.length>1
              ? "（"+perBag
                  .map(entry=>entry.label+entry.count)
                  .join("・")+"）"
              : ""
          );
      return `
      <button
        type="button"
        data-staff-add-behavior="${part.id}"
      >
        ${behaviorIconMarkup(part.id)}[${part.name}]
        <small>${part.mp}MP / +${part.time.toFixed(2)}秒${note}</small>
      </button>
    `;
    }).join("")
      : `<div class="efrStaffEditorEmpty">${
          partBags.map(({label})=>label).filter(Boolean).join("・") ||
          "所持品"
        }に挙動パーツがありません</div>`;

    // 単独パネルで開いている時だけ覆いを出す。詳細モーダルの
    // 編集タブへ埋め込んでいる間は空の覆いを出さない。
    if(staffEditorWindowEl?.parentElement===panel){
      panel.classList.remove("hidden");
    }
  }

  function initStaffEditorState(staff,sourceType=null){
    ensureStaff(staff);
    staffEditorStaff=staff;
    staffEditorSourceType=sourceType;
    staffEditorStatus="";
    staffEditorConstruction=normalizeConstruction(
      staff.construction,
      staff.spells
    ).map(node=>({
      kind:node.kind,
      id:node.id
    }));
  }

  function openStaffEditor(staff,callbacks=null){
    if(!staff?.magicStaff)return false;

    const panel=ensureStaffEditorPanel();
    initStaffEditorState(staff,callbacks?.source||null);
    staffEditorCallbacks=callbacks;
    panel.appendChild(staffEditorWindowEl);

    renderStaffEditor();
    return true;
  }

  // 詳細モーダルの「編集」タブへ編集窓を埋め込む。編集は即時
  // 反映なので、タブを往復しても下書きは残らない（追加位置と
  // 直前の結果表示だけが残る）。別の杖なら初期化する。
  function mountStaffEditor(container,staff,callbacks=null){
    if(!container||!staff?.magicStaff)return false;

    ensureStaffEditorPanel();
    if(staffEditorStaff!==staff){
      initStaffEditorState(staff,callbacks?.source||null);
    }else{
      if(callbacks?.source)staffEditorSourceType=callbacks.source;
      staffEditorConstruction=normalizeConstruction(
        staff.construction,
        staff.spells
      ).map(node=>({
        kind:node.kind,
        id:node.id
      }));
    }
    staffEditorCallbacks=callbacks;
    container.appendChild(staffEditorWindowEl);

    renderStaffEditor();
    return true;
  }

  // 詳細タブは Noita の杖UI式: 左に杖ステータス一覧、
  // 下に魔法スロットが順序どおり横に並ぶ。EFRに無い概念は
  // 実値へ対応付ける（リチャージ=詠唱以外の待ちなし、
  // MP最大/回復=術者のMP、容量=上限なし、拡散=0°）。
  function staffDetailHtml(staff){
    if(!staff?.magicStaff)return "";

    ensureStaff(staff);
    const nodes=normalizeConstruction(
      staff.construction,
      staff.spells
    );
    const escHtml=value=>String(value??"")
      .replace(/&/g,"&amp;")
      .replace(/</g,"&lt;")
      .replace(/>/g,"&gt;")
      .replace(/"/g,"&quot;");
    const lockedIds=new Set(staff.lockedSpells||[]);
    const lockedSeen=new Set();
    const g=G();
    const player=g?.player||{};
    const isMage=g?.save?.player?.classId==="mage";
    const regenMult=isMage
      ? (g.jobWheelEffects?.()?.mpRegenMultiplier||1)*
        (window.EFREquipmentOptions?.statBonuses?.().mpRegenMult ?? 1)
      : 0;
    const statRows=[
      ["シャッフル","なし"],
      ["呪文/詠唱",String(nodes.filter(node=>node.kind==="spell").length)],
      ["詠唱遅延",constructionCastTime(nodes).toFixed(2)+"秒"],
      ["リチャージ","0.00秒"],
      ["消費MP",constructionCost(nodes)+"MP"],
      ["MP最大",Number.isFinite(player.maxMP)
        ? Math.round(player.mp||0)+" / "+Math.round(player.maxMP)
        : "-"],
      ["MP回復",isMage
        ? (3/Math.max(regenMult,.01)).toFixed(1)+"秒ごとに+1"
        : "なし"],
      ["容量",nodes.length+" / 上限なし"],
      ["拡散","0°"],
      ["射程",String(Number(staff.range||330))],
      ["攻撃力",String(Number(staff.damage||0))],
      ["耐久",Number(staff.durability||0)+"/"+Number(staff.maxDurability||0)],
      ["重量",Number(staff.weight||0).toFixed(1)+"kg"]
    ];

    const slots=nodes.length
      ? nodes.map((node,index)=>{
          const definition=node.kind==="spell"
            ? spellDefinition(node.id)
            : behaviorDefinition(node.id);
          const locked=
            node.kind==="spell"&&
            lockedIds.has(node.id)&&
            !lockedSeen.has(node.id);
          if(locked)lockedSeen.add(node.id);
          const mp=node.kind==="spell"
            ? (definition?.cost||0)
            : (definition?.mp||0);
          const time=
            definition?.cast??definition?.time??0;
          const name=definition?.name||node.id;
          const icon=node.kind==="spell"
            ? spellIconMarkup(node.id)
            : behaviorIconMarkup(node.id);

          return `
            <div class="efrStaffSlot ${node.kind}${locked?" locked":""}"
              title="${index+1}. ${escHtml(name)}">
              <span class="efrStaffSlotOrder">${index+1}</span>
              <span class="efrStaffSlotKind">${
                node.kind==="spell"?"魔法":"挙動"
              }${locked?"・固定":""}</span>
              <span class="efrStaffSlotIcon">${icon}</span>
              <strong class="efrStaffSlotName">${escHtml(
                node.kind==="spell"?name:"["+name+"]"
              )}</strong>
              <small class="efrStaffSlotMeta">${mp}MP / ${
                node.kind==="spell"?"":"+"}${
                Number(time).toFixed(2)}秒</small>
            </div>
          `;
        }).join("")
      : '<div class="efrStaffSlot empty"><strong class="efrStaffSlotName">魔法なし</strong></div>';

    return `
      <div class="efrStaffNoitaStats">
        ${statRows.map(([label,value])=>`
          <div class="efrStaffNoitaStat">
            <span>${label}</span><strong>${escHtml(value)}</strong>
          </div>
        `).join("")}
      </div>
      <div class="efrStaffSlots">${slots}</div>
    `;
  }

  function spellPartItem(spellId){
    const def=spellDefinition(spellId);
    return {
      name:def?def.name:spellId,
      kind:"spellPart",
      spellId,
      slots:1,
      weight:.1,
      gridW:1,
      gridH:1
    };
  }

  function behaviorPartItem(behaviorId){
    const def=behaviorDefinition(behaviorId);
    return {
      name:def?def.name:behaviorId,
      kind:"behaviorPart",
      behaviorId,
      slots:1,
      weight:.1,
      gridW:1,
      gridH:1
    };
  }

  function staffEditorBags(){
    const g=G();
    if(g?.save?.raidActive&&Array.isArray(g.player?.loot)){
      return [{bag:g.player.loot,label:"探索"}];
    }
    if(g?.save){
      if(!Array.isArray(g.save.stash))g.save.stash=[];
      const bags=[{bag:g.save.stash,label:"倉庫"}];
      if(Array.isArray(g.player?.loot)){
        bags.push({bag:g.player.loot,label:"持込"});
      }
      return bags;
    }
    return [{bag:[],label:""}];
  }

  function spellIconMarkup(spellId){
    const spell=spellDefinition(spellId);
    if(!spell)return "";
    return window.EFRItemIcons?.markup?.({
      name:spell.name,
      kind:"spellPart",
      spellId,
      slots:1,
      gridW:1,
      gridH:1
    })||"";
  }

  function behaviorIconMarkup(behaviorId){
    const part=behaviorDefinition(behaviorId);
    if(!part)return "";
    return window.EFRItemIcons?.markup?.({
      name:part.name,
      kind:"behaviorPart",
      behaviorId,
      slots:1,
      gridW:1,
      gridH:1
    })||"";
  }

  function spellPartCount(bag,spellId){
    return bag.filter(
      item=>item?.kind==="spellPart"&&item.spellId===spellId
    ).length;
  }

  function behaviorPartCount(bag,behaviorId){
    return bag.filter(
      item=>item?.kind==="behaviorPart"&&item.behaviorId===behaviorId
    ).length;
  }

  // 解除したパーツの戻し先。武器パーツと同じく杖の置き場所に
  // 合わせる（バッグ／コンテナの杖はバッグへ、倉庫／装備中の
  // 杖は倉庫へ）。探索中はバッグだけが手元になる。
  function staffEditorReturnTarget(){
    const g=G();
    if(!g?.save)return null;
    if(!Array.isArray(g.player.loot))g.player.loot=[];
    if(!Array.isArray(g.save.stash))g.save.stash=[];
    if(
      g.save.raidActive||
      staffEditorSourceType==="loot"||
      staffEditorSourceType==="container"
    ){
      return {bag:g.player.loot,label:"バッグ",surface:"loot"};
    }
    return {bag:g.save.stash,label:"倉庫",surface:"stash"};
  }

  // 戻し先のグリッド容量・形状。判定できない環境（容量不明）
  // では空き判定を省くが、実ゲームでは常に判定できる。
  function staffEditorBagGrid(surface){
    const grid=window.EFRGrid;
    if(!grid?.canFit)return null;
    if(surface==="loot"){
      const shape=grid.carryShape;
      if(shape?.count>0){
        return {capacity:shape.count,columns:shape.cols,shape};
      }
      const capacity=Number(G()?.player?.backpackCapacity||0);
      return capacity>0 ? {capacity} : null;
    }
    const capacity=Number(window.EFRHub?.storageCapacity?.()||0);
    return capacity>0 ? {capacity} : null;
  }

  function staffEditorNodeName(node){
    return node.kind==="spell"
      ? spellDefinition(node.id)?.name||node.id
      : behaviorDefinition(node.id)?.name||node.id;
  }

  function staffEditorRefuse(message,selectedIndex=null){
    staffEditorStatus=message;
    G()?.logMessage?.(message);
    renderStaffEditor(selectedIndex);
    return false;
  }

  // 装備・解除・並び替え・全解除をその場で杖へ反映する。
  // 増えた分は所持パーツを消費し、解除した分はパーツとして
  // 戻し先へ返す。不足判定と戻し先の空き判定は、消費・返却の
  // 前に全部行う（片方だけ進んで失敗しない）。魔法を全部
  // 解除して空の杖・挙動だけの杖にすることもできる。
  function applyStaffEditorChange(nextRaw,options={}){
    const staff=staffEditorStaff;
    if(!staff?.magicStaff)return false;

    const current=normalizeConstruction(
      staff.construction,
      staff.spells
    );
    const next=normalizeConstruction(nextRaw);

    // 固定スペルは構成から消えない（解除操作でも外れない）。
    const lockedIds=(Array.isArray(staff.lockedSpells)
      ? staff.lockedSpells
      : []
    ).filter(id=>spellDefinition(id));
    for(let i=lockedIds.length-1;i>=0;i--){
      if(!next.some(
        node=>node.kind==="spell"&&node.id===lockedIds[i]
      )){
        next.unshift({kind:"spell",id:lockedIds[i]});
      }
    }

    const countNodes=nodes=>{
      const map=new Map();
      for(const node of nodes){
        const key=node.kind+":"+node.id;
        map.set(key,(map.get(key)||0)+1);
      }
      return map;
    };
    const beforeCounts=countNodes(current);
    const afterCounts=countNodes(next);
    const addedNodes=[];
    const removedNodes=[];
    for(const [key,count] of afterCounts){
      const extra=count-(beforeCounts.get(key)||0);
      const [kind,id]=key.split(":");
      for(let i=0;i<extra;i++)addedNodes.push({kind,id});
    }
    for(const [key,count] of beforeCounts){
      const extra=count-(afterCounts.get(key)||0);
      const [kind,id]=key.split(":");
      for(let i=0;i<extra;i++)removedNodes.push({kind,id});
    }

    // 消費するパーツ実物を先に全部選び、1つでも足りなければ
    // 何も変えずに理由を出す。
    const bags=staffEditorBags();
    const partKindOf=kind=>
      kind==="spell"?"spellPart":"behaviorPart";
    const partIdOf=item=>
      item?.kind==="spellPart"?item.spellId:item?.behaviorId;
    const consumePlan=[];
    for(const node of addedNodes){
      let found=null;
      for(const {bag} of bags){
        found=bag.find(item=>
          item?.kind===partKindOf(node.kind)&&
          partIdOf(item)===node.id&&
          !consumePlan.some(plan=>plan.item===item)
        )||null;
        if(found){
          consumePlan.push({bag,item:found});
          break;
        }
      }
      if(!found){
        return staffEditorRefuse(
          (node.kind==="spell"?"魔法パーツ":"挙動パーツ")+
          "が足りません（"+staffEditorNodeName(node)+"）",
          options.selectedIndex
        );
      }
    }

    const returnedItems=removedNodes.map(node=>
      node.kind==="spell"
        ? spellPartItem(node.id)
        : behaviorPartItem(node.id)
    );
    const target=returnedItems.length
      ? staffEditorReturnTarget()
      : null;

    // 戻し先の空きも先に全部見る。消費で空く分は差し引いて
    // 判定するので、バッグが満杯でも装備と同時の解除は通る。
    let targetGrid=null;
    if(target){
      targetGrid=staffEditorBagGrid(target.surface);
      if(targetGrid){
        const consumedHere=new Set(
          consumePlan
            .filter(plan=>plan.bag===target.bag)
            .map(plan=>plan.item)
        );
        const candidate=[
          ...target.bag.filter(item=>!consumedHere.has(item)),
          ...returnedItems
        ];
        let fits=false;
        try{
          fits=window.EFRGrid.canFit(
            candidate,
            targetGrid.capacity,
            targetGrid.columns,
            targetGrid.shape
          );
        }catch(error){
          fits=false;
        }
        if(!fits){
          window.EFRGrid?.flash?.();
          return staffEditorRefuse(
            target.label+"にパーツを戻す空きがありません",
            options.selectedIndex
          );
        }
      }
    }

    for(const {bag,item} of consumePlan){
      const index=bag.indexOf(item);
      if(index>=0)bag.splice(index,1);
    }
    if(target){
      target.bag.push(...returnedItems);
      // 戻したパーツにグリッド座標を付ける（座標なしだと
      // インベントリのグリッドに出てこない）。
      if(targetGrid&&window.EFRGrid?.layout){
        try{
          window.EFRGrid.layout(
            target.bag,
            targetGrid.capacity,
            targetGrid.columns,
            targetGrid.shape
          );
        }catch(error){
          // 空き判定を通っているので通常は起きない。配置に
          // 失敗してもパーツ自体は戻し先に残す。
        }
      }
    }

    staff.construction=next;
    staff.spells=next
      .filter(node=>node.kind==="spell")
      .map(node=>clone(spellDefinition(node.id)));
    staffEditorConstruction=next.map(node=>({
      kind:node.kind,
      id:node.id
    }));

    const g=G();
    g?.persist?.();
    g?.renderInventory?.();
    render();
    window.EFRLoadout?.render?.();
    staffEditorCallbacks?.onChange?.();

    if(options.silent){
      staffEditorStatus="";
    }else if(removedNodes.length===1){
      staffEditorStatus=
        staffEditorNodeName(removedNodes[0])+
        "を解除して"+target.label+"に戻しました";
    }else if(removedNodes.length>1){
      staffEditorStatus=
        removedNodes.length+
        "個のパーツを解除して"+target.label+"に戻しました";
    }else if(addedNodes.length===1){
      staffEditorStatus=
        staffEditorNodeName(addedNodes[0])+"を装備しました";
    }else if(addedNodes.length>1){
      staffEditorStatus=
        addedNodes.length+"個のパーツを装備しました";
    }else{
      staffEditorStatus="";
    }
    if(staffEditorStatus)g?.logMessage?.(staffEditorStatus);

    renderStaffEditor(options.selectedIndex);
    return true;
  }

  function closeStaffEditor(){
    const panel=document.getElementById("efrStaffEditor");
    panel?.classList.add("hidden");

    // 埋め込み先から単独パネルへ窓を戻す（次の表示で
    // innerHTML ごと消えないようにする）。
    if(panel&&staffEditorWindowEl&&
      staffEditorWindowEl.parentElement!==panel){
      panel.appendChild(staffEditorWindowEl);
    }

    staffEditorStaff=null;
    staffEditorConstruction=[];
    staffEditorSourceType=null;
    staffEditorStatus="";
    staffEditorCallbacks=null;
  }


  const CLASS_STARTER_DEFINITIONS=Object.freeze({
    melee:{kind:"recipe",name:"ショートソード"},
    gunner:{kind:"recipe",name:"ハンドガン"},
    rogue:{kind:"recipe",name:"狩猟弓"},
    mage:{kind:"staff",spellId:"fire"},
    support:{kind:"staff",spellId:"heal"},
    alchemist:{kind:"recipe",name:"火炎瓶"},
    trainer:{kind:"none"},
    farmer:{kind:"items",names:["スコップ","斧"]},
    fisher:{kind:"recipe",name:"釣り竿"},
    cook:{kind:"recipe",name:"包丁"}
  });

  function createClassStarter(classId){
    const definition=CLASS_STARTER_DEFINITIONS[classId];
    if(!definition)return null;

    if(definition.kind==="none")return null;

    if(definition.kind==="staff"){
      const spell=SPELLS.find(
        entry=>entry.id===definition.spellId
      );

      if(!spell)return null;

      const staff=makeStaff();
      staff.weaponLevel=1;
      staff.rarity=1;
      staff.spells=[clone(spell)];
      staff.construction=[{
        kind:"spell",
        id:spell.id
      }];
      ensureStaff(staff);
      return staff;
    }

    return makeRecipeStarterItem(definition.name);
  }

  // レシピ名から初期装備アイテムを1つ作る（武器は Lv1・レア1 にそろえる）。
  function makeRecipeStarterItem(name){
    const recipes=
      window.EFRContentExpansion?.__recipes;
    const recipe=
      Array.isArray(recipes)
        ? recipes.find(
            entry=>entry?.name===name &&
              typeof entry.make==="function"
          )
        : null;

    if(!recipe)return null;

    const item=recipe.make();
    if(!item)return null;

    if(G().isWeaponItem?.(item)){
      G().ensureWeaponProgression?.(item);
      item.weaponLevel=1;
      item.rarity=1;
      G().applyWeaponProgression?.(item);
    }

    return item;
  }

  // 初期装備を配列で返す（農家のように複数アイテムを渡すクラス用）。
  function createClassStarterItems(classId){
    const definition=CLASS_STARTER_DEFINITIONS[classId];
    if(!definition||definition.kind==="none")return [];

    if(definition.kind==="items"){
      const items=[];
      for(const name of definition.names||[]){
        const item=makeRecipeStarterItem(name);
        if(!item)return [];
        items.push(item);
      }
      return items;
    }

    const item=createClassStarter(classId);
    return item?[item]:[];
  }

  function createClassStarterAmmo(item){
    if(
      !item?.ammoType ||
      Number(item.magSize||0)<=0
    ){
      return null;
    }

    const recipes=
      window.EFRContentExpansion?.__recipes;

    const recipe=
      Array.isArray(recipes)
        ? recipes.find(
            entry=>
              entry?.output?.kind==="ammo" &&
              entry?.output?.name===item.ammoType &&
              typeof entry.make==="function"
          )
        : null;

    if(!recipe)return null;

    const ammo=recipe.make();
    if(!ammo || ammo.kind!=="ammo")return null;

    // 初期弾は4スタック分（2026-12-12、きりあ指示）。
    // 銃士は9mm 60×4=240発、盗賊は矢30×4=120本。
    // バッグ・倉庫のどちらへ入っても上限ごとに分割されるので、
    // 占有は4マス。ポケット基礎9マスだけでも収まる。
    const stackLimit=Number(
      G().ammoStackLimit?.(ammo)||0
    );

    ammo.amount=stackLimit>0
      ? stackLimit*4
      : Math.max(
          1,
          Math.round(
            Number(item.magSize||0)*2
          )
        );

    return ammo;
  }

  // ゲーム開始時の小さいバッグ。職に関係なく、バッグ未装備なら
  // 小型バックパックを装備させる（バッグが入手しやすくなった分の底上げ）。
  function grantStarterBackpack(g){
    if(g.save.player.starterBagGranted)return;
    g.save.player.starterBagGranted=true;
    g.save.equipment=g.save.equipment || {};
    if(g.save.equipment.backpack)return;
    g.save.equipment.backpack={
      name:"小型バックパック",
      kind:"backpack",
      slotType:"backpack",
      capacity:6,
      gridCols:3,
      slots:2,
      weight:2,
      rarity:1
    };
    g.refreshBackpackCapacity?.();
  }

  function ensureClassStarter(classId){
    const g=G();
    if(!g?.save?.player)return false;

    g.save.player.classStarterGranted=
      g.save.player.classStarterGranted || {};

    if(
      Object.prototype.hasOwnProperty.call(
        g.save.player.classStarterGranted,
        classId
      )
    ){
      return false;
    }

    const definition=CLASS_STARTER_DEFINITIONS[classId];
    if(!definition)return false;

    if(definition.kind==="none"){
      grantStarterBackpack(g);
      g.save.player.classStarterGranted[classId]=true;
      return true;
    }

    const items=createClassStarterItems(classId);
    if(!items.length)return false;

    const item=items[0];

    if(
      item.kind==="firearm" &&
      Number(item.magSize||0)>0
    ){
      item.ammo=Number(item.magSize||0);
    }

    const starterAmmo=createClassStarterAmmo(item);

    g.save.equipment=g.save.equipment || {};
    const freeSlots=window.EFRSpecTables.WEAPON_SLOTS.filter(
      slot=>!g.save.equipment[slot]
    );
    // 武器・投擲物だけを武器枠に装備する。釣り竿のような道具は
    // 武器枠に入れると攻撃できなくなるため、倉庫へ回す。
    const isEquippable=entry=>
      G().isWeaponItem?.(entry)||entry?.kind==="throwable";
    const equippableItems=items.filter(isEquippable);
    const stashItems=[
      ...items.filter(entry=>!isEquippable(entry)),
      ...equippableItems.slice(freeSlots.length)
    ];
    const equippedItems=equippableItems.slice(0,freeSlots.length);
    const overflowItems=stashItems;
    const starterAmmoFits=Boolean(
      starterAmmo&&g.backpackCanFit?.(starterAmmo)
    );
    const stashNeeded=[
      ...overflowItems,
      ...(starterAmmo&&!starterAmmoFits?[starterAmmo]:[])
    ];

    if(
      stashNeeded.length&&
      !window.EFRBaseCore?.canAddStashItems?.(stashNeeded)
    ){
      g.logMessage?.("倉庫の空きマスが足りず、クラス装備を受け取れません");
      return false;
    }

    equippedItems.forEach((entry,index)=>{
      g.save.equipment[freeSlots[index]]=entry;
    });
    for(const entry of overflowItems){
      if(!window.EFRBaseCore?.addStashItem?.(entry,{silent:true})){
        g.logMessage?.("クラス装備を倉庫へ格納できません");
        return false;
      }
    }

    if(starterAmmo){
      if(starterAmmoFits){
        if(!g.addToBackpack?.(starterAmmo)){
          if(!window.EFRBaseCore?.addStashItem?.(starterAmmo,{silent:true})){
            g.logMessage?.("予備弾を格納できませんでした");
            return false;
          }
        }
      }else if(!window.EFRBaseCore?.addStashItem?.(starterAmmo,{silent:true})){
        g.logMessage?.("予備弾を倉庫へ格納できません");
        return false;
      }
    }

    grantStarterBackpack(g);
    g.save.player.classStarterGranted[classId]=true;
    return true;
  }

  // 初めて杖を装備した時に1回だけ出す手引き。
  // 出撃中（戦闘中の付け替え）には出さず、拠点に戻ってから出す。
  function maybeShowStaffGuide(){
    const g=G();
    const save=g?.save;
    if(!save?.player||save.player.staffGuideSeen)return;
    if(save.raidActive)return;
    if(document.getElementById("efrIntro"))return;
    const editor=document.getElementById("efrStaffEditor");
    if(editor&&!editor.classList.contains("hidden"))return;
    const equipment=save.equipment||{};
    const hasStaff=[equipment.weapon1,equipment.weapon2]
      .some(item=>item?.magicStaff===true);
    if(!hasStaff)return;

    save.player.staffGuideSeen=true;
    g.persist?.();

    const panel=document.createElement("section");
    panel.id="efrStaffGuide";
    panel.className="efrIntro";
    panel.innerHTML=`
      <div class="efrIntroWindow">
        <h2>杖の手引き</h2>
        <p class="efrIntroLines">
          杖は魔法パーツを組み合わせて作る武器です。<br>
          組み込んだ魔法を、並べた順番に実行します。<br>
          挙動パーツは「次の魔法」にかかります。<br>
          魔法は全部、向いた方向に飛ぶ弾です。回復や支援を自分にかけたい時は、ブーメランや反転で当て直してください。<br>
          魔法も挙動も、持っているパーツを杖に装備します（パーツは魔法店で買えます）。解除したパーツは手元に戻ります。<br>
          死ぬと、杖ごとロストします。<br>
          編集は出撃準備で杖を長押し。
        </p>
        <button type="button" class="efrIntroSkip" data-staff-guide-close>閉じる</button>
      </div>
    `;
    document.body.appendChild(panel);
    panel.querySelector("[data-staff-guide-close]")
      ?.addEventListener("click",()=>panel.remove());
  }

  // 魔術師のパッシブ：3秒ごとにMP+1（ゆっくり回復）
  let mageRegenSeconds=0;
  function mageMpRegenTick(){
    const g=G();
    if(g?.save?.player?.classId!=="mage"){
      mageRegenSeconds=0;
      return false;
    }
    const p=g.player;
    if(!p||typeof p.mp!=="number"||typeof p.maxMP!=="number")return false;
    if(p.mp>=p.maxMP)return false;
    const wheelFx=g.jobWheelEffects?.();
    let regenRate=(wheelFx?.mpRegenMultiplier||1)*(window.EFREquipmentOptions?.statBonuses?.().mpRegenMult ?? 1);
    // 魔力循環（魔術師キーストーン）: 残りMPが少ないほど自然回復が加速（最大3倍）
    if(wheelFx?.mpRegenMissingScaling){
      const missingRatio=1-Math.min(1,Math.max(0,p.mp/Math.max(1,p.maxMP)));
      regenRate*=1+missingRatio*2;
    }
    mageRegenSeconds+=regenRate;
    if(mageRegenSeconds<3)return false;
    mageRegenSeconds=0;
    p.mp=Math.min(p.maxMP,p.mp+1);
    return true;
  }

  function render(){

    ensureState();
    maybeShowStaffGuide();

    const g=G();

    if(!g?.save?.player){
      return;
    }

    updateHud();
    renderClassPanel();

    const spell=
      document.getElementById(
        "efrCastSpell"
      );

    if(
      spell &&
      G().player.casting
    ){
      const staff=activeStaff();

      spell.textContent=
        staff?.spells?.[0]?.name ||
        "詠唱中";
    }
  }

  function openClassPanel(){
    document
      .getElementById("efrClassPanel")
      ?.classList.remove("hidden");

    renderClassPanel();
  }

  function closeClassPanel(){
    document
      .getElementById("efrClassPanel")
      ?.classList.add("hidden");
  }

  function setup(){

    ensureState();

    setInterval(()=>{mageMpRegenTick();},1000);

    // 魔法ボタンは撤去済み：杖の魔法は攻撃ボタンで撃つ。
    // Lv・職はバッグ、MPは上のHUDのHP横、仮クレジットは
    // バッグと有料脱出地点で確認する。ここでは詠唱バー
    // だけを作る。装備/バッグボタンは上のHUDに残す。
    if(!document.getElementById("efrCastBar")){

      const raid=
        document.getElementById("raidPanel");

      if(raid){

        const bar=
          document.createElement("div");

        bar.id="efrCastBar";
        bar.className="efrCastBar hidden";

        bar.innerHTML=
          "<strong>詠唱中</strong>"+
          "<div id='efrCastSpell'></div>"+
          "<div class='efrCastProgress'>"+
          "<i id='efrCastProgress'></i>"+
          "</div>";

        raid.style.position="relative";

        raid.insertBefore(
          bar,
          raid.firstChild
        );
      }
    }

    if(!document.getElementById("efrClassPanel")){

      const cp=
        document.createElement("div");

      cp.id="efrClassPanel";
      cp.className=
        "efrClassPanel hidden";

      cp.innerHTML=
        '<div class="efrClassWindow">'+
        '<h2>クラス選択</h2>'+
        '<p>10クラスから選択できます。</p>'+
        '<div id="efrClassGrid" class="efrClassGrid"></div>'+
        '<button id="efrClassClose">閉じる</button>'+
        '</div>';

      document.body.appendChild(cp);

      const grid=
        cp.querySelector(
          "#efrClassGrid"
        );

      grid.innerHTML=
        Object.entries(CLASS)
        .map(([id,c])=>
          '<button class="efrClassCard" '+
          'data-class="'+id+'">'+
          '<strong>'+c.name+'</strong>'+
          '<br><small>'+c.desc+
          '</small></button>'
        )
        .join("");

      grid
        .querySelectorAll("[data-class]")
        .forEach(btn=>{
          tap(
            btn,
            ()=>{
              G().save.player.classId=
                btn.dataset.class;

              ensureClassStarter(
                btn.dataset.class
              );

              if(btn.dataset.class==="trainer"){
                window.EFRPet?.ensureTrainerLoadout?.();
              }

              window.EFRPet?.applyEffects?.();
              G().persist();

              render();
            }
          );
        });

      tap(
        cp.querySelector(
          "#efrClassClose"
        ),
        closeClassPanel
      );
    }

    const basePanel=
      document.getElementById(
        "basePanel"
      );

    if(
      basePanel &&
      !document.getElementById(
        "efrBaseClassButton"
      )
    ){

      const wrap=
        document.createElement("div");

      wrap.className="efrBaseClassBox";

      wrap.innerHTML=
        '<strong>クラス</strong> '+
        '<span id="efrBaseClass">戦士</span> '+
        '<button id="efrBaseClassButton">変更</button>';

      basePanel.appendChild(wrap);

      tap(
        document.getElementById(
          "efrBaseClassButton"
        ),
        openClassPanel
      );
    }

    setInterval(
      render,
      300
    );
  }

  function applyClassPlayerBonuses(player,save){
    const id=save?.player?.classId || "melee";

    const bonuses={
      melee:{speedMultiplier:1,maxMPBonus:0,backpackCapacityBonus:0,meleeDamageMultiplier:1.12,firearmDamageMultiplier:1},
      gunner:{speedMultiplier:1,maxMPBonus:0,backpackCapacityBonus:0,meleeDamageMultiplier:1,firearmDamageMultiplier:1.08},
      rogue:{speedMultiplier:1.10,maxMPBonus:0,backpackCapacityBonus:1,meleeDamageMultiplier:1,firearmDamageMultiplier:1},
      mage:{speedMultiplier:1,maxMPBonus:20,backpackCapacityBonus:0,meleeDamageMultiplier:1,firearmDamageMultiplier:1},
      support:{speedMultiplier:1,maxMPBonus:0,backpackCapacityBonus:0,meleeDamageMultiplier:1,firearmDamageMultiplier:1},
      alchemist:{speedMultiplier:1,maxMPBonus:0,backpackCapacityBonus:0,meleeDamageMultiplier:1,firearmDamageMultiplier:1},
      trainer:{speedMultiplier:.95,maxMPBonus:0,backpackCapacityBonus:0,meleeDamageMultiplier:.92,firearmDamageMultiplier:.92},
      farmer:{speedMultiplier:1,maxMPBonus:0,backpackCapacityBonus:0,meleeDamageMultiplier:1,firearmDamageMultiplier:.95},
      fisher:{speedMultiplier:1,maxMPBonus:0,backpackCapacityBonus:0,meleeDamageMultiplier:1,firearmDamageMultiplier:1},
      cook:{speedMultiplier:1,maxMPBonus:0,backpackCapacityBonus:1,meleeDamageMultiplier:1,firearmDamageMultiplier:1}
    };

    player.classBonus=bonuses[id] || bonuses.melee;
  }

  // 詠唱進捗 0..1（未詠唱は null）。照準点の円形ゲージ用。
  function castRatio(){
    const p=G()?.player;
    if(!p?.casting)return null;
    const d=Number(p._castDurationMs)||0;
    if(d<=0)return null;
    return Math.max(0,Math.min(1,(performance.now()-(Number(p._castStartedAt)||0))/d));
  }

  window.EFRMagic={
    CLASS,
    SPELLS,
    EXTRA_SPELLS,
    BEHAVIOR_PARTS,
    MP_ITEMS,
    randomSpells,
    randomConstruction,
    normalizeConstruction,
    constructionCost,
    constructionCastTime,
    constructionLabel,
    compileConstruction,
    modifyOutgoingDamage,
    modifyIncomingDamage,
    playerSpeedMultiplier,
    castRatio,
    characterSpeedMultiplier,
    openStaffEditor,
    mountStaffEditor,
    staffDetailHtml,
    updateStatusEffects,
    closeStaffEditor,
    makeStaff,
    makeBlankStaff,
    mageMpRegenTick,
    applySpellEffect,
    spellCatalog,
    behaviorCatalog,
    behaviorPartItem,
    spellPartItem,
    ensureStaff,
    castSpell,
    useMpItem,
    updateProjectiles,
    drawProjectiles,
    clearProjectiles,
    render,
    applyClassPlayerBonuses,
    // みきがプレイヤーとして新規開始する入口: 初回モーダルと同じ
    // classId確定+introDone+初期装備支給をプログラムから行う。
    chooseClass(classId){
      if(!CLASS[classId])return false;
      closeIntro(classId);
      return true;
    },
    get starterLabels(){return INTRO_STARTER_LABELS;}
  };

  const INTRO_STARTER_LABELS=Object.freeze({
    melee:"初期装備：ショートソード",
    gunner:"初期装備：ハンドガン",
    rogue:"初期装備：狩猟弓",
    mage:"初期装備：ファイアの杖",
    support:"初期装備：ヒールの杖",
    alchemist:"初期装備：火炎瓶",
    trainer:"ペットと一緒に出撃できる",
    farmer:"初期装備：スコップ・斧",
    fisher:"初期装備：釣り竿",
    cook:"初期装備：包丁"
  });

  // 初回モーダルは「まだ見ていないか」だけで判定する。
  // （開いただけで初期装備が自動付与されるため、進行度では判定しない）
  function saveLooksFresh(){
    const save=G()?.save;
    if(!save?.player)return false;
    return !save.player.introDone;
  }

  function closeIntro(classId){
    const g=G();
    if(!g?.save?.player)return;
    if(classId&&CLASS[classId]){
      g.save.player.classId=classId;
    }
    g.save.player.introDone=true;
    delete g.save.player.introPending;
    ensureClassStarter(g.save.player.classId||"melee");
    if(g.save.player.classId==="trainer"){
      window.EFRPet?.ensureTrainerLoadout?.();
    }
    window.EFRPet?.applyEffects?.();
    g.persist?.();
    render();
    document.getElementById("efrIntro")?.remove();
  }

  function maybeShowIntro(){
    const g=G();
    if(!g?.save?.player)return;
    if(!saveLooksFresh()&&!g.save.player.introPending)return;
    g.save.player.introPending=true;

    const panel=document.createElement("section");
    panel.id="efrIntro";
    panel.className="efrIntro";
    panel.innerHTML=`
      <div class="efrIntroWindow">
        <h2>エスケープフロムRPG</h2>
        <p class="efrIntroLines">
          探索に出て、アイテムを持ち帰るゲームです。<br>
          死ぬと、持ち込んだ物は全部ロストします（鍵専用インベントリの中身だけは残ります）。<br>
          持ち帰った素材で拠点を育て、装備や杖を整えて、また出撃します。<br>
        </p>
        <h3>クラスを選ぶ</h3>
        <p class="efrIntroNote">クラスは後から変更できます。初期装備はクラスごとに1回だけもらえます。</p>
        <div class="efrIntroClasses">
          ${Object.entries(CLASS).map(([id,c])=>`
            <button type="button" class="efrClassCard" data-intro-class="${id}">
              <strong>${c.name}</strong>
              <br><small>${c.desc}</small>
              <br><small>${INTRO_STARTER_LABELS[id]||""}</small>
            </button>
          `).join("")}
        </div>
      </div>
    `;
    document.body.appendChild(panel);
    panel.querySelectorAll("[data-intro-class]").forEach(btn=>{
      btn.addEventListener("click",()=>closeIntro(btn.dataset.introClass));
    });
  }

  setup();
  render();
  maybeShowIntro();

  setTimeout(
    ()=>{
      if(
        !G()?.save?.player?.introPending&&
        ensureClassStarter(
          G()?.save?.player?.classId
        )
      ){
        G().persist();
        render();
      }
    },
    0
  );

})();
