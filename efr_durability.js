/* EFR DURABILITY */
(function(){
  "use strict";

  const G=()=>window.EFRGame;

  const ARMOR_SLOTS=window.EFRSpecTables.ARMOR_SLOTS;
  const EQUIPMENT_SLOTS=[
    "weapon1",
    "weapon2",
    "head",
    "chest",
    "legs"
  ];

  /* 耐久の表示・性能規則（2026-12-12 きりあ設計）。
     40%以下は黄色、10%以下は赤、0%は黒の警告アイコン。
     性能が変わるのは0%の時だけ: 武器ダメージ6割、防具効果なし。
     40%・10%は警告表示のみで、性能は下げない。 */
  const DURABILITY_CATEGORIES=Object.freeze([
    "melee","magic","gun","armor"
  ]);
  const DURABILITY_STATES=Object.freeze([
    "normal","warn","danger","broken"
  ]);
  const BROKEN_WEAPON_DAMAGE_MULTIPLIER=.6;

  // 簡易アイコン（絵文字ではなく線画SVG。色はCSSの状態クラス）。
  const DURABILITY_ICON_PATHS=Object.freeze({
    melee:
      '<path d="M4 20l1.8-5.2L17.5 3.5l3 3L9.2 18.2L4 20z"/>'+
      '<path d="M3.5 20.5l3-3"/>',
    magic:
      '<path d="M4.5 19.5L14 10"/>'+
      '<path d="M17 3l1.2 2.8L21 7l-2.8 1.2L17 11l-1.2-2.8L13 7l2.8-1.2L17 3z"/>'+
      '<path d="M20.5 13.5v3M19 15h3"/>',
    gun:
      '<path d="M3 9h13l5 3h-6.5L13.5 18h-4l1-6H7l-1 3H3V9z"/>'+
      '<path d="M10.5 12v2.5"/>',
    armor:
      '<path d="M12 3l7 2.8V12c0 4.6-2.8 7.2-7 9-4.2-1.8-7-4.4-7-9V5.8L12 3z"/>'+
      '<path d="M12 7v10"/>'
  });

  function durabilityRatio(item){
    if(!item)return null;
    const max=Number(item.maxDurability);
    if(!Number.isFinite(max) || max<=0)return null;
    const cur=item.durability==null ? max : Number(item.durability);
    if(!Number.isFinite(cur))return null;
    return Math.max(0,Math.min(1,cur/max));
  }

  function durabilityState(item){
    const ratio=durabilityRatio(item);
    if(ratio===null)return "none";
    if(ratio<=0)return "broken";
    if(ratio<=.10)return "danger";
    if(ratio<=.40)return "warn";
    return "normal";
  }

  function weaponDamageMultiplier(item){
    return durabilityState(item)==="broken"
      ? BROKEN_WEAPON_DAMAGE_MULTIPLIER
      : 1;
  }

  function armorEffectMultiplier(item){
    if(!item)return 0;
    return durabilityState(item)==="broken" ? 0 : 1;
  }

  function durabilityCategory(item,slot=null){
    if(!item)return null;
    if(
      ARMOR_SLOTS.includes(slot) ||
      item.kind==="armor" ||
      item.isShield
    )return "armor";
    if(item.magicStaff || item.kind==="staff" || item.kind==="wand"){
      return "magic";
    }
    if(item.kind==="firearm")return "gun";
    if(item.kind==="weapon")return "melee";
    return null;
  }

  function escapeHtml(value){
    return String(value??"")
      .replace(/&/g,"&amp;")
      .replace(/</g,"&lt;")
      .replace(/>/g,"&gt;")
      .replace(/"/g,"&quot;");
  }

  function iconMarkup(item,options={}){
    const category=
      options.category || durabilityCategory(item,options.slot);
    if(!category || !DURABILITY_ICON_PATHS[category])return "";
    const state=durabilityState(item);
    const ratio=durabilityRatio(item);
    const percent=ratio===null ? null : Math.round(ratio*100);
    const label=options.label || item?.name || category;
    const title=percent===null
      ? String(label)
      : `${label} 耐久${percent}%`;
    return `<span class="efrDurabilityIcon efrDurabilityIcon-${category} efrDurabilityIcon-${state}" data-durability-category="${category}" data-durability-state="${state}" role="img" aria-label="${escapeHtml(title)}" title="${escapeHtml(title)}"><svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">${DURABILITY_ICON_PATHS[category]}</svg></span>`;
  }

  /* 装備中で耐久40%以下のものだけを列挙する（右上警告の正本）。
     武器1・武器2・頭・胴・脚が対象。通常時（40%超）は出さない。 */
  function equippedWarnings(equipment){
    const labels={
      weapon1:"武器1",weapon2:"武器2",
      head:"頭",chest:"胴",legs:"脚"
    };
    const warnings=[];
    for(const slot of EQUIPMENT_SLOTS){
      const item=equipment?.[slot];
      if(!item)continue;
      const category=durabilityCategory(item,slot);
      if(!category)continue;
      const state=durabilityState(item);
      if(state==="normal" || state==="none")continue;
      warnings.push({
        slot,
        item,
        category,
        state,
        ratio:durabilityRatio(item),
        label:`${labels[slot]} ${item.name||""}`.trim()
      });
    }
    return warnings;
  }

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

    for(const slot of window.EFRSpecTables.WEAPON_SLOTS){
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
      // 旧セーブの頭防護3天井など、保存値が導出値より低い場合は
      // 導出値まで引き上げる（game.js armorProtectionLevelForが正本）。
      const derived=G()?.armorProtectionLevelFor?.(armor);
      level=Math.max(
        level,
        Number.isFinite(pl)&&pl>0 ? Math.floor(pl) : 0,
        Number.isFinite(Number(derived))&&Number(derived)>0
          ? Math.floor(Number(derived))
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

  const api={
    DURABILITY_CATEGORIES,
    DURABILITY_STATES,
    BROKEN_WEAPON_DAMAGE_MULTIPLIER,
    durabilityRatio,
    durabilityState,
    weaponDamageMultiplier,
    armorEffectMultiplier,
    durabilityCategory,
    iconMarkup,
    equippedWarnings,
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

  // 純粋な判定・アイコンはゲーム本体の起動を待たず使えるようにする。
  window.EFRDurability=api;
  if(typeof module!=="undefined" && module.exports){
    module.exports=api;
  }

  function boot(){
    if(!G()){
      setTimeout(boot,100);
      return;
    }
    normalize();
  }

  boot();
})();
