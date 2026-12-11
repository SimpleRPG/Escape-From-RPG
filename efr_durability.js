/* EFR DURABILITY */
(function(){
  "use strict";

  const G=()=>window.EFRGame;

  const ARMOR_SLOTS=["head","chest","legs"];
  const EQUIPMENT_SLOTS=[
    "weapon1",
    "weapon2",
    "head",
    "chest",
    "legs"
  ];

  function defaultMaxDurability(item){
    if(item?.magicStaff)return 90;
    if(item?.kind==="armor")return 100;
    if(item?.kind==="weapon" || item?.kind==="firearm")return 80;
    return 0;
  }

  function normalizeItem(item){
    if(!item)return;

    const max=defaultMaxDurability(item);
    if(max<=0)return;

    if(!Number.isFinite(Number(item.maxDurability))){
      item.maxDurability=max;
    }

    if(!Number.isFinite(Number(item.durability))){
      item.durability=Number(item.maxDurability);
    }

    item.maxDurability=Math.max(
      1,
      Number(item.maxDurability)
    );

    item.durability=Math.max(
      0,
      Math.min(
        item.maxDurability,
        Number(item.durability)
      )
    );
  }

  function normalize(){
    const g=G();
    if(!g?.save?.equipment)return;

    for(const slot of EQUIPMENT_SLOTS){
      normalizeItem(g.save.equipment[slot]);
    }
  }

  function isUsable(item){
    if(!item)return false;

    const max=Number(item.maxDurability);
    if(!Number.isFinite(max) || max<=0){
      return true;
    }

    return Number(item.durability)>0;
  }

  function resolveHitLocation(){
    const roll=Math.random();

    if(roll<0.20)return "head";
    if(roll<0.80)return "chest";
    return "legs";
  }

  function damageArmor(amount=1,hitSlot=null){
    const g=G();
    if(!g?.save?.equipment)return 0;

    const slots=
      ARMOR_SLOTS.includes(hitSlot)
        ? [hitSlot]
        : ARMOR_SLOTS;

    let damaged=0;
    let broken=[];

    for(const slot of slots){
      const armor=g.save.equipment[slot];
      if(!armor)continue;

      normalizeItem(armor);

      if(!isUsable(armor))continue;

      const before=Number(armor.durability);

      // 装備オプション（堅牢）: 耐久消費を確率で無効化
      if(window.EFREquipmentOptions?.durabilitySaveRoll?.(armor)){
        continue;
      }

      armor.durability=Math.max(
        0,
        before-Math.max(1,Number(amount)||1)
      );

      damaged++;

      if(
        before>0 &&
        armor.durability<=0
      ){
        broken.push(armor.name || slot);
      }
    }

    if(damaged>0){
      g.persist?.();
    }

    for(const name of broken){
      g.logMessage?.(
        name+"の耐久値が0になりました。整備台で修理してください"
      );
    }

    return damaged;
  }

  function equippedShieldItem(){
    const g=G();
    if(!g?.save?.equipment)return null;

    for(const slot of ["weapon1","weapon2"]){
      const item=g.save.equipment[slot];
      if(item && item.isShield){
        normalizeItem(item);
        if(isUsable(item))return item;
      }
    }
    return null;
  }

  function damageShield(amount){
    const shield=equippedShieldItem();
    if(!shield)return;

    shield.durability=Math.max(
      0,
      Number(shield.durability||0)-Math.max(0,Number(amount)||0)
    );
  }

  function getArmorReduction(hitSlot=null){
    const g=G();
    if(!g?.save?.equipment)return 0;

    const slots=
      ARMOR_SLOTS.includes(hitSlot)
        ? [hitSlot]
        : ARMOR_SLOTS;

    let reduction=0;

    for(const slot of slots){
      const armor=g.save.equipment[slot];
      if(!armor)continue;

      normalizeItem(armor);

      if(!isUsable(armor))continue;

      reduction+=Number(armor.reduction||0);

      // 装備オプション（装甲増し）: その部位の固定軽減を加算
      reduction+=
        window.EFREquipmentOptions?.flatReductionFor?.(armor) || 0;
    }

    // 盾は武器枠のどちらかに装備していれば、部位を問わず被弾を軽減する
    if(hitSlot && ARMOR_SLOTS.includes(hitSlot)){
      const shield=equippedShieldItem();
      if(shield)reduction+=Number(shield.reduction||0);
    }

    return reduction;
  }

  // 被弾部位の防護レベル（段階6）。部位の防具が正本で、盾
  // （軽減6）は防護3として大きい方を取る。防具なしは0。
  // protectionLevel が無い旧アイテムは軽減値の帯で補完する
  // （game.js armorProtectionLevelFromReduction と同じ帯）。
  function protectionFromReduction(reduction){
    const r=Math.max(0,Number(reduction)||0);
    if(r>=11)return 5;
    if(r>=9)return 4;
    if(r>=6)return 3;
    if(r>=5)return 2;
    return 1;
  }

  function getArmorProtectionLevel(hitSlot=null){
    const g=G();
    if(!g?.save?.equipment)return 0;
    let level=0;
    const slots=
      ARMOR_SLOTS.includes(hitSlot)
        ? [hitSlot]
        : ARMOR_SLOTS;
    for(const slot of slots){
      const armor=g.save.equipment[slot];
      if(!armor)continue;
      normalizeItem(armor);
      if(!isUsable(armor))continue;
      const pl=Number(armor.protectionLevel);
      level=Math.max(
        level,
        Number.isFinite(pl)&&pl>0
          ? Math.floor(pl)
          : protectionFromReduction(armor.reduction)
      );
    }
    if(hitSlot && ARMOR_SLOTS.includes(hitSlot)){
      const shield=equippedShieldItem();
      if(shield)level=Math.max(level,3);
    }
    return level;
  }

  function isArmorUsable(slot){
    const g=G();
    const armor=g?.save?.equipment?.[slot];
    if(!armor)return false;

    normalizeItem(armor);
    return isUsable(armor);
  }

  function boot(){
    if(!G()){
      setTimeout(boot,100);
      return;
    }

    normalize();
    window.EFRDurability={
      normalize,
      isUsable,
      resolveHitLocation,
      damageArmor,
      getArmorReduction,
      getArmorProtectionLevel,
      damageShield,
      equippedShieldItem,
      isArmorUsable
    };
  }

  boot();
})();
