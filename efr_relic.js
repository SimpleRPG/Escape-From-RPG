/* EFR RELIC — 遺物（御守り/トーテム型パッシブ）と遺物工房（設計書§21.2柱2）。
   遺物は汚染区域にランダムに落ち、取った段階では汚染状態。
   遺物工房 Lv1=浄化（時間・スロット=施設Lv・最大3）、Lv2=再抽選
   （余った遺物3つ）、Lv3=強化（余った遺物/核を素材）。
   核は建設・強化と強化素材にだけ使う。 */
(function(){
  "use strict";
  const G=()=>window.EFRGame;
  const FACILITY_KEY="relicWorkshop";
  const PURIFY_HOURS=6; // ゲーム時間6時間 = 実7分30秒
  const MAX_ENHANCE=5;

  const ZONE_LABEL={toxic:"毒性",energy:"エネルギー",biological:"変異"};
  const RARITY_NAMES=["コモン","アンコモン","レア","エピック","レジェンダリー"];
  const EFFECTS=Object.freeze({
    guard:{label:"被ダメージ",unit:"%",sign:-1},
    swift:{label:"移動速度",unit:"%",sign:1},
    vitality:{label:"最大HP",unit:"",sign:1},
    regen:{label:"HP再生/秒",unit:"",sign:1}
  });
  const EFFECT_BY_ZONE=Object.freeze({
    toxic:["guard","vitality"],
    energy:["swift","guard"],
    biological:["vitality","regen"]
  });
  const RELIC_NAMES=Object.freeze({
    guard:["守りの遺物","盾の遺物","結界の遺物"],
    swift:["疾風の遺物","軽身の遺物","流星の遺物"],
    vitality:["生命の遺物","心臓の遺物","大地の遺物"],
    regen:["再生の遺物","泉の遺物","芽吹きの遺物"]
  });

  let seq=0;
  function newId(){
    seq=(seq+1)%100000;
    return "relic-"+Date.now().toString(36)+"-"+seq+"-"+
      Math.floor(Math.random()*1e6).toString(36);
  }

  // レアリティ抽選。濃度が高いほど上位が出やすいが、
  // Legendary(5)は中心でも約2%に抑える（歯止めを緩めない）。
  function rollRarity(concentration,rng){
    const rand=typeof rng==="function"?rng:Math.random;
    const c=Math.max(0,Math.min(1,Number(concentration)||0));
    const weights=[
      58-30*c,          // Common
      27-2*c,           // Uncommon
      11+14*c,          // Rare
      3.5+13*c,         // Epic
      0.5+1.5*c         // Legendary
    ];
    const total=weights.reduce((a,b)=>a+b,0);
    let roll=rand()*total;
    for(let i=0;i<weights.length;i++){
      roll-=weights[i];
      if(roll<=0)return i+1;
    }
    return 1;
  }

  function baseValue(effectKind,rarity){
    const r=Math.max(1,Math.min(5,Math.trunc(Number(rarity)||1)));
    switch(effectKind){
      case "guard": return 2+r*1.5;      // 3.5〜9.5%
      case "swift": return 2+r;          // 3〜7%
      case "vitality": return 5+r*5;     // 10〜30
      case "regen": return 0.05*r;       // 0.05〜0.25/秒
      default: return r;
    }
  }

  function makeRelic(zoneType,concentration,rng){
    const rand=typeof rng==="function"?rng:Math.random;
    const zone=EFFECT_BY_ZONE[zoneType]?zoneType:"toxic";
    const pool=EFFECT_BY_ZONE[zone];
    const effectKind=pool[Math.floor(rand()*pool.length)%pool.length];
    const rarity=rollRarity(concentration,rand);
    const names=RELIC_NAMES[effectKind];
    const name=(ZONE_LABEL[zone]||"")+
      names[Math.floor(rand()*names.length)%names.length];
    return {
      id:newId(),
      name,
      kind:"relic",
      rarity,
      zoneType:zone,
      effect:{type:effectKind,value:baseValue(effectKind,rarity)},
      enhance:0,
      purified:false,
      contaminated:true,
      amount:1,
      slots:1,
      gridW:1,
      gridH:1,
      weight:0.3,
      value:40*rarity*rarity,
      description:"未浄化 / 効果不明"
    };
  }

  function isRelic(item){return item?.kind==="relic";}

  function normalizeRelic(item){
    if(!isRelic(item))return item;
    item.id=item.id||newId();
    item.rarity=Math.max(1,Math.min(5,Math.trunc(Number(item.rarity)||1)));
    if(!EFFECTS[item.effect?.type]){
      item.effect={type:"guard",value:baseValue("guard",item.rarity)};
    }
    item.effect.value=Math.max(0,Number(item.effect.value)||
      baseValue(item.effect.type,item.rarity));
    item.enhance=Math.max(0,Math.min(MAX_ENHANCE,
      Math.trunc(Number(item.enhance)||0)));
    item.purified=item.purified===true;
    item.contaminated=!item.purified;
    item.description=item.purified?"浄化済みの遺物":"未浄化 / 効果不明";
    item.gridW=1;item.gridH=1;item.slots=1;
    item.weight=Number(item.weight)||0.3;
    return item;
  }

  // 実効値。強化1段ごとに+20%。未浄化は半分＋副作用（被ダメージ+3%）。
  function effectOf(item){
    if(!isRelic(item))return null;
    normalizeRelic(item);
    const mult=(1+0.2*item.enhance)*(item.purified?1:0.5);
    return {
      type:item.effect.type,
      value:item.effect.value*mult,
      purified:item.purified,
      sideEffectDamageTaken:item.purified?0:0.03
    };
  }

  function rarityLabel(item){
    if(!isRelic(item))return "";
    const rarity=Math.max(1,Math.min(5,Math.trunc(Number(item.rarity)||1)));
    return RARITY_NAMES[rarity-1];
  }

  // 未浄化は効果名・数値を伏せ、レア度だけ分かる形にする
  // （2026-12-19きりあ決定）。名前自体が効果を示すため伏せる。
  function displayName(item){
    if(!isRelic(item))return item?.name||"遺物";
    return item.purified===true?(item.name||"遺物"):"汚染した遺物";
  }

  function effectLabel(item){
    const eff=effectOf(item);
    if(!eff)return "";
    if(!eff.purified){
      return "レア度 "+rarityLabel(item)+" / 効果不明（未浄化）";
    }
    const def=EFFECTS[eff.type];
    const shown=eff.type==="regen"
      ? eff.value.toFixed(2)
      : (Math.round(eff.value*10)/10);
    const sign=def.sign<0?"-":"+";
    let text="レア度 "+rarityLabel(item)+" / "+
      def.label+" "+sign+shown+def.unit;
    if(item.enhance>0)text+=" +"+item.enhance;
    return text;
  }

  // 装備中遺物の集約効果。game.js の被ダメージ・速度・最大HP・再生が読む。
  function equippedEffects(){
    const item=G()?.save?.equipment?.relic;
    const out={
      damageTakenMultiplier:1,
      speedMultiplier:1,
      maxHpBonus:0,
      hpRegenPerSec:0
    };
    const eff=effectOf(item);
    if(!eff)return out;
    if(eff.type==="guard"){
      out.damageTakenMultiplier*=Math.max(0.5,1-eff.value/100);
    }else if(eff.type==="swift"){
      out.speedMultiplier*=1+eff.value/100;
    }else if(eff.type==="vitality"){
      out.maxHpBonus+=Math.round(eff.value);
    }else if(eff.type==="regen"){
      out.hpRegenPerSec+=eff.value;
    }
    out.damageTakenMultiplier*=1+eff.sideEffectDamageTaken;
    return out;
  }

  function state(){
    const save=G()?.save;
    if(!save)return null;
    if(!save.base||typeof save.base!=="object")save.base={};
    if(!save.base.relicWorkshop||typeof save.base.relicWorkshop!=="object"){
      save.base.relicWorkshop={purifying:[]};
    }
    const st=save.base.relicWorkshop;
    if(!Array.isArray(st.purifying))st.purifying=[];
    return st;
  }

  function facilityLevel(){
    return Number(window.EFRBaseCore?.facilityLevel?.(FACILITY_KEY)||0);
  }
  function purifySlots(){
    return Math.min(3,facilityLevel());
  }

  function stashRelics(){
    return (G()?.save?.stash||[]).filter(isRelic);
  }
  function findStashRelic(id){
    return stashRelics().find(item=>String(item.id)===String(id))||null;
  }
  function removeFromStash(item){
    const stash=G()?.save?.stash||[];
    const index=stash.indexOf(item);
    if(index<0)return false;
    stash.splice(index,1);
    return true;
  }

  function startPurify(id){
    const st=state();
    if(!st||facilityLevel()<1)return false;
    if(st.purifying.length>=purifySlots())return false;
    const item=findStashRelic(id);
    if(!item||item.purified)return false;
    if(!removeFromStash(item))return false;
    st.purifying.push({
      item:normalizeRelic(item),
      remainingHours:PURIFY_HOURS,
      totalHours:PURIFY_HOURS
    });
    G()?.persist?.();
    return true;
  }

  // 統一時計から呼ばれる。探索中も拠点でも同じ速さで進む。
  function advance(hours){
    const st=state();
    const delta=Number(hours);
    if(!st||!Number.isFinite(delta)||delta<=0)return false;
    let changed=false;
    for(let i=st.purifying.length-1;i>=0;i--){
      const job=st.purifying[i];
      job.remainingHours=Math.max(0,(Number(job.remainingHours)||0)-delta);
      changed=true;
      if(job.remainingHours<=0){
        const item=normalizeRelic(job.item);
        item.purified=true;
        item.contaminated=false;
        item.description="浄化済みの遺物";
        const save=G()?.save;
        if(save){
          if(!Array.isArray(save.stash))save.stash=[];
          save.stash.push(item);
        }
        st.purifying.splice(i,1);
        G()?.logMessage?.(item.name+"の浄化が終わった");
      }
    }
    if(changed)G()?.persist?.();
    return changed;
  }

  // 再抽選: 余った遺物3つ → 新しい遺物1つ。
  // レア度は素材の平均を中心に幅を持たせ、能力の強さも振る。
  function reroll(ids,rng){
    if(facilityLevel()<2)return null;
    const rand=typeof rng==="function"?rng:Math.random;
    const items=[...new Set((ids||[]).map(String))]
      .map(findStashRelic).filter(Boolean);
    if(items.length!==3)return null;
    const avg=items.reduce((sum,item)=>sum+item.rarity,0)/3;
    const zone=items[Math.floor(rand()*items.length)%items.length].zoneType;
    const allPurified=items.every(item=>item.purified);
    for(const item of items)removeFromStash(item);
    const relic=makeRelic(zone,0.5,rand);
    const spread=(rand()*2-1)*1.2;
    relic.rarity=Math.max(1,Math.min(5,Math.round(avg+spread)));
    relic.effect.value=baseValue(relic.effect.type,relic.rarity)*
      (0.85+rand()*0.3);
    relic.purified=allPurified;
    relic.contaminated=!allPurified;
    normalizeRelic(relic);
    const save=G()?.save;
    if(save){
      if(!Array.isArray(save.stash))save.stash=[];
      save.stash.push(relic);
    }
    G()?.persist?.();
    return relic;
  }

  // 強化: 対象遺物1つ＋素材（余った遺物1つ、または核1つ）。
  function enhance(targetId,materialId){
    if(facilityLevel()<3)return false;
    const target=findStashRelic(targetId)||
      (isRelic(G()?.save?.equipment?.relic)&&
       String(G().save.equipment.relic.id)===String(targetId)
        ? G().save.equipment.relic : null);
    if(!target||target.enhance>=MAX_ENHANCE)return false;
    const coreNames=["毒性核","エネルギー核","変異核"];
    if(coreNames.includes(String(materialId))){
      const ok=window.EFRBaseCore?.consumeMaterials?.(
        {[String(materialId)]:1});
      if(!ok)return false;
    }else{
      const material=findStashRelic(materialId);
      if(!material||material===target)return false;
      if(!removeFromStash(material))return false;
    }
    target.enhance=Math.min(MAX_ENHANCE,(target.enhance||0)+1);
    G()?.persist?.();
    return true;
  }

  // ---- UI（状態表示中心。説明文は増やさない） ----
  const selected=new Set();
  let enhanceTargetId=null;
  function esc(text){
    return String(text??"")
      .replace(/&/g,"&amp;").replace(/</g,"&lt;")
      .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  }
  function relicRow(item,action,label,disabled){
    const icon=window.EFRItemIcons?.markup?.(item,true)||"";
    return `<div class="hubRow">
      <span>${icon} ${esc(displayName(item))} ${esc(effectLabel(item))}</span>
      ${action?`<button type="button" data-action="${action}"
        data-relic-id="${esc(item.id)}" ${disabled?"disabled":""}>${label}</button>`:""}
    </div>`;
  }
  function render(){
    const lv=facilityLevel();
    if(lv<1){
      return `<div class="hubSection"><h3>遺物工房</h3>
        <p>未建設（毒性核で建設）</p></div>`;
    }
    const st=state();
    const relics=stashRelics();
    const unpurified=relics.filter(item=>!item.purified);
    const slots=purifySlots();
    const jobs=(st?.purifying||[]).map(job=>{
      const remain=Math.max(0,Number(job.remainingHours)||0);
      const mins=Math.ceil(remain*1.25);
      return `<div class="hubRow"><span>${esc(displayName(job.item))} ${esc(effectLabel(job.item))}</span>
        <span>浄化中 あと約${mins}分</span></div>`;
    }).join("");
    const purifyRows=unpurified.map(item=>
      relicRow(item,"relicPurify","浄化",
        (st?.purifying.length||0)>=slots)).join("");
    let html=`<div class="hubSection"><h3>遺物工房 Lv.${lv}</h3>
      <h4>浄化 ${st?.purifying.length||0}/${slots}</h4>
      ${jobs||""}${purifyRows||"<p>汚染した遺物なし</p>"}`;
    if(lv>=2){
      const rows=relics.map(item=>{
        const on=selected.has(String(item.id));
        return relicRow(item,"relicSelect",on?"選択中":"選ぶ",false);
      }).join("");
      html+=`<h4>再抽選（3つ） ${selected.size}/3</h4>${rows}
        <button type="button" data-action="relicReroll"
          ${selected.size!==3?"disabled":""}>再抽選</button>`;
    }
    if(lv>=3){
      const equipped=G()?.save?.equipment?.relic;
      const targets=[...(isRelic(equipped)?[equipped]:[]),...relics];
      const rows=targets.map(item=>
        relicRow(item,"relicEnhanceTarget",
          String(enhanceTargetId)===String(item.id)?"対象":"対象にする",
          item.enhance>=MAX_ENHANCE)).join("");
      const materials=relics
        .filter(item=>String(item.id)!==String(enhanceTargetId))
        .map(item=>relicRow(item,"relicEnhanceMaterial","素材にする",
          !enhanceTargetId)).join("");
      const coreRows=["毒性核","エネルギー核","変異核"].map(name=>{
        const count=window.EFRBaseCore?.materialCount?.(name)||0;
        return `<div class="hubRow"><span>${name} ${count}</span>
          <button type="button" data-action="relicEnhanceCore"
            data-relic-id="${name}" ${!enhanceTargetId||count<1?"disabled":""}>
            素材にする</button></div>`;
      }).join("");
      html+=`<h4>強化</h4>${rows}<h4>素材</h4>${materials}${coreRows}`;
    }
    return html+"</div>";
  }

  function handleAction(type,id){
    if(type==="relicPurify")return startPurify(id);
    if(type==="relicSelect"){
      const key=String(id);
      if(selected.has(key))selected.delete(key);
      else if(selected.size<3)selected.add(key);
      return true;
    }
    if(type==="relicReroll"){
      const relic=reroll([...selected]);
      if(relic)selected.clear();
      return Boolean(relic);
    }
    if(type==="relicEnhanceTarget"){
      enhanceTargetId=String(id);
      return true;
    }
    if(type==="relicEnhanceMaterial"||type==="relicEnhanceCore"){
      return enhance(enhanceTargetId,id);
    }
    return false;
  }

  window.EFRRelic={
    FACILITY_KEY,
    PURIFY_HOURS,
    MAX_ENHANCE,
    EFFECTS,
    makeRelic,
    rollRarity,
    isRelic,
    normalizeRelic,
    effectOf,
    effectLabel,
    displayName,
    rarityLabel,
    equippedEffects,
    state,
    facilityLevel,
    purifySlots,
    startPurify,
    advance,
    reroll,
    enhance,
    render,
    handleAction
  };
})();
