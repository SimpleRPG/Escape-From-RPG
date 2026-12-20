/* EFR pet work: aptitude / autonomous work / command post / barn (§21.1) */
(function(){
  "use strict";
  const G=()=>window.EFRGame;
  const JOBS=[
    ["cultivate","栽培"],["water","水やり"],["fire","火"],["lumber","伐採"],
    ["carry","運搬"],["process","加工"],["heal","治療"],["guard","警備"],
    ["shop","店番"],["produce","生産"]
  ];
  const JOB_KEYS=JOBS.map(j=>j[0]);
  const JOB_NAME=Object.fromEntries(JOBS);
  // 初期適性表（設計書§21.1、40種×9種）＋生産列（2026-12-19実装時に追加）。
  // 文字列は JOBS 順のビット列。1=割り当て可（初期Lv1）、0=無し。
  const APTITUDE={
    hound:"0000100100", wolf:"0001000100", bear:"0001100100",
    tiger:"0001000100", leopard:"0000000100",
    bird:"0000000111", eagle:"0000000101", owl:"0000001101",
    crow:"0000010111", kite:"1000000101",
    cat:"0000000111", fox:"1000000011", weasel:"0000010110",
    lynx:"0001000100", snake:"0000001100",
    pack:"1000100001", horse:"0000100100", ox:"1001100001",
    camel:"0100100001", alpaca:"1000110001",
    dog:"0000100111", raccoon:"1010010011", boar:"1001100001",
    goat:"1001100001", monkey:"0010010011",
    deer:"1100001001", rabbit:"1000001001", sheep:"1000011001",
    capybara:"0100001001", golden:"0000101111",
    otter:"0110010000", cormorant:"0100000101", penguin:"0100001101",
    turtle:"0100001101", crocodile:"0100000100",
    bat:"1000000100", spider:"0000010100", squirrel:"1000010011",
    badger:"1001010000", raccoonDog:"1000000111"
  };
  // 種ごとの産出物。無い種はランダム素材収集（最高Epic・低確率）。
  // 注: 現行40種に鶏はいないため、卵は鳥系の産出物として扱う。
  const PRODUCTS={
    ox:"牛乳", goat:"牛乳", sheep:"羊毛", alpaca:"羊毛",
    bird:"卵", eagle:"卵", owl:"卵", crow:"卵", kite:"卵",
    penguin:"卵", deer:"鹿の角", rabbit:"兎の毛"
  };
  const COLLECT_POOL={
    1:["木材","鉄くず","布","石材","麻縄"],
    2:["金属板","革","ガラス","ボルト","医療素材"],
    3:["加工金属","高品質金属","電子部品","強化布"],
    4:["強化素材","精密機械部品","回路基板"]
  };
  const SPEED={1:1,2:1.6,3:2.4};
  const GROWTH=[0,120,480]; // Lv到達に要る累計時間（1→2:120、2→3:+360）
  const NOCTURNAL=new Set(["owl","bat"]);
  const BARN_CYCLE_HOURS=6;
  // 適性覚醒（§21.2柱1）: 仕事10種を核3種へ割り当てる。
  // 生産は生命・自然側として変異核。核1個で適性なし仕事にLv1が付く。
  const AWAKEN_CORE={
    fire:"毒性核", heal:"毒性核", guard:"毒性核",
    process:"エネルギー核", shop:"エネルギー核", carry:"エネルギー核",
    cultivate:"変異核", water:"変異核", lumber:"変異核", produce:"変異核"
  };
  const GUARD_WARNING_COST=20; // 警備ポイント20で脱出時襲撃の警告1回分
  const INJURY_STRAIN_LIMIT=8; // 低世話状態で働いた累計時間
  const INJURY_HOURS=48;

  function state(){
    const a=G(); if(!a?.save)return null;
    a.save.base=a.save.base||{};
    const s=a.save.base.petWork=a.save.base.petWork||{};
    s.assignments=s.assignments||{};
    s.hours=s.hours||{};
    s.awakened=s.awakened||{};
    s.care=s.care||{};
    s.pool=s.pool||{};
    s.barn=s.barn||{slots:[]};
    if(!Array.isArray(s.barn.slots))s.barn.slots=[];
    s.log=Array.isArray(s.log)?s.log.slice(-8):[];
    return s;
  }
  function animals(){
    const a=G();
    return Array.isArray(a?.save?.animals)?a.save.animals:[];
  }
  function equippedIds(){
    try{
      return new Set((window.EFRPet?.equippedAnimals?.()||[])
        .map(e=>String(e?.animal?.id||e?.id||"")).filter(Boolean));
    }catch{ return new Set(); }
  }
  function baseAptitude(pet,job){
    const bits=APTITUDE[pet?.type]||"";
    return bits[JOB_KEYS.indexOf(job)]==="1";
  }
  function aptitude(pet,job){
    if(baseAptitude(pet,job))return true;
    return state()?.awakened?.[pet?.id]?.[job]===true;
  }
  function awakenCore(job){ return AWAKEN_CORE[job]||null; }
  function awaken(petId,job){
    const s=state(); if(!s)return false;
    const pet=animals().find(p=>String(p.id)===String(petId));
    const core=awakenCore(job);
    if(!pet||!core||aptitude(pet,job))return false;
    if(!window.EFRBaseCore?.consumeMaterials?.({[core]:1})){
      G()?.logMessage?.(core+"が不足しています");
      return false;
    }
    s.awakened[petId]=s.awakened[petId]||{};
    s.awakened[petId][job]=true;
    note(s,petName(pet)+"が"+JOB_NAME[job]+"適性を覚醒した");
    G()?.persist?.();
    window.EFRHub?.render?.();
    return true;
  }
  function jobHours(petId,job){
    return Number(state()?.hours?.[petId]?.[job]||0);
  }
  function jobLevel(pet,job){
    if(!aptitude(pet,job))return 0;
    const h=jobHours(pet.id,job);
    return h>=GROWTH[2]?3:h>=GROWTH[1]?2:1;
  }
  function care(petId){
    const s=state(); if(!s)return {hunger:100,mood:100,rest:100};
    const c=s.care[petId]=s.care[petId]||
      {hunger:100,mood:100,rest:100,strain:0,injuredHours:0};
    for(const k of ["hunger","mood","rest"]){
      c[k]=Math.max(0,Math.min(100,Number(c[k]??100)));
    }
    c.strain=Math.max(0,Number(c.strain)||0);
    c.injuredHours=Math.max(0,Number(c.injuredHours)||0);
    return c;
  }
  function facilityLevel(key){
    return Number(window.EFRBaseCore?.facilityLevel?.(key)||0);
  }
  function caps(){
    const lv=facilityLevel("command");
    if(lv<=0)return {command:0,work:2,fixed:0};
    return {command:lv,work:2+2*lv,fixed:2*lv};
  }
  function assign(petId,job){
    const s=state(); if(!s)return false;
    const pet=animals().find(p=>String(p.id)===String(petId));
    if(!pet)return false;
    if(!job){ delete s.assignments[petId]; G()?.persist?.(); return true; }
    if(caps().command<=0){ G()?.logMessage?.("固定割り振りには指示台が必要です"); return false; }
    if(!aptitude(pet,job)){ G()?.logMessage?.("その仕事の適性がありません"); return false; }
    const fixed=Object.keys(s.assignments).filter(id=>id!==String(petId)).length;
    if(fixed>=caps().fixed){ G()?.logMessage?.("固定できる頭数の上限です"); return false; }
    s.assignments[petId]=job;
    G()?.persist?.();
    window.EFRHub?.render?.();
    return true;
  }
  function canWork(pet){
    const c=care(pet.id);
    return c.injuredHours<=0&&c.hunger>=5&&c.mood>=5&&c.rest>=5;
  }
  function careObjectCounts(){
    const objects=window.EFRGarden?.ensureBase?.()?.objects||[];
    const count=types=>Math.min(3,
      objects.filter(o=>types.includes(o?.type)).length);
    return {
      feeder:count(["pet_feeder"]),
      bed:count(["bed","pet_bed"]),
      bath:count(["pet_bath"]),
      play:count(["pet_play"])
    };
  }
  // 餌箱: 空腹のペットが倉庫の食料（バフなし優先・小さいものから）を自動で食べる。
  function autoFeed(counts){
    if(!counts.feeder)return;
    const stash=G()?.save?.stash||[];
    for(const pet of animals()){
      const c=care(pet.id);
      if(c.hunger>=35)continue;
      let best=-1,bestScore=Infinity;
      stash.forEach((item,i)=>{
        const food=Number(item?.foodRestore)||0;
        if(item?.kind!=="heal"||food<=0)return;
        const score=food+(item.foodBuff||item.drinkBuff?1000:0);
        if(score<bestScore){bestScore=score;best=i;}
      });
      if(best<0)return;
      const item=stash[best];
      const food=Number(item.foodRestore)||0;
      if(Number(item.amount)>1)item.amount-=1; else stash.splice(best,1);
      c.hunger+=food;
      c.mood+=Math.min(10,food/5);
      care(pet.id);
    }
  }
  function wear(s,pet,hours){
    const c=care(pet.id);
    c.hunger-=hours*1.2; c.mood-=hours*.6; c.rest-=hours*1.5;
    care(pet.id);
    if(Math.min(c.hunger,c.mood,c.rest)<20){
      c.strain+=hours;
      if(c.strain>=INJURY_STRAIN_LIMIT&&c.injuredHours<=0){
        c.strain=0;
        c.injuredHours=INJURY_HOURS;
        note(s,petName(pet)+"が怪我をして休養に入った");
      }
    }else{
      c.strain=Math.max(0,c.strain-hours);
    }
  }
  function guardWarningCharges(){
    return Math.floor(Number(state()?.guardPoints||0)/GUARD_WARNING_COST);
  }
  function consumeGuardWarning(){
    const s=state(); if(!s)return false;
    if(Number(s.guardPoints||0)<GUARD_WARNING_COST)return false;
    s.guardPoints-=GUARD_WARNING_COST;
    G()?.persist?.();
    return true;
  }
  function efficiency(pet,fixed){
    const c=care(pet.id);
    let e=fixed?1:.5;
    if(c.hunger<20||c.mood<20||c.rest<20)e*=.5;
    return e;
  }
  function addItem(name,rarity){
    const item={name,kind:"material",amount:1,slots:1,weight:.5,rarity:rarity||1};
    return Boolean(window.EFRBaseCore?.addStashItem?.(item,{silent:true}));
  }
  function note(s,msg){
    s.log.push(msg); s.log=s.log.slice(-8);
  }
  function collectMaterial(s,pet){
    const roll=Math.random();
    const rarity=roll<.02?4:roll<.08?3:roll<.30?2:1;
    const pool=COLLECT_POOL[rarity];
    const name=pool[Math.floor(Math.random()*pool.length)];
    if(addItem(name,rarity))note(s,petName(pet)+"が"+name+"を集めた");
  }
  function petName(pet){
    return pet?.name||window.EFRPet?.PET_TYPES?.[pet?.type]?.name||pet?.type||"ペット";
  }
  function applyYield(s,pet,job,amount){
    s.pool[job]=(Number(s.pool[job]||0))+amount;
    const whole=Math.floor(s.pool[job]);
    if(whole<1)return;
    const garden=window.EFRGarden;
    const g=garden?.ensureBase?.();
    if(job==="water"&&g){
      let done=0;
      for(const f of g.objects||[]){
        if(done>=whole)break;
        if(f?.type==="field"&&f.crop&&Number(f.crop.wateredOnDay)!==g.completedExpeditions){
          f.crop.wateredOnDay=g.completedExpeditions; done++;
        }
      }
      s.pool[job]-=done; return;
    }
    if(job==="cultivate"&&g){
      let done=0;
      for(const f of [...(g.objects||[])]){
        if(done>=whole)break;
        if(f?.type!=="field"||!f.crop)continue;
        const prog=garden.fieldProgress?.(f.x,f.y);
        if(prog&&prog.remaining<=0&&garden.harvest?.(f.x,f.y))done++;
      }
      s.pool[job]-=done; return;
    }
    if(job==="lumber"){
      let done=0;
      for(let i=0;i<whole;i++)if(addItem("木材",1))done++;
      s.pool[job]-=done; return;
    }
    if(job==="heal"){
      let done=0;
      for(const p of animals()){
        if(done>=whole)break;
        const c=care(p.id);
        if(c.injuredHours>0){
          c.injuredHours=Math.max(0,c.injuredHours-12); done++;
        }else if(Number(p.hp)<Number(p.maxHp||p.hp)){
          p.hp=Math.min(p.maxHp,p.hp+10); done++;
        }
      }
      s.pool[job]-=done; return;
    }
    if(job==="shop"){
      window.EFRBaseCore?.addCurrency?.(whole*30);
      s.pool[job]-=whole; return;
    }
    if(job==="guard"){
      s.guardPoints=(Number(s.guardPoints||0))+whole;
      s.pool[job]-=whole; return;
    }
    if(job==="carry"&&g){
      let done=0;
      for(const o of g.objects||[]){
        if(done>=whole)break;
        if(o?.processing&&garden.collectFarmMachine?.(o.x,o.y))done++;
      }
      s.pool[job]-=done; return;
    }
    // fire/process は advance 側でクラフト加速として処理済み
    s.pool[job]=Math.min(s.pool[job],.999);
  }
  const RATE={ // 1ゲーム時間あたり（Lv1・固定時）
    cultivate:1/6, water:1/3, lumber:1/6, carry:1/4,
    heal:1/2, guard:1/2, shop:1/6
  };
  function workOne(s,pet,job,hours,fixed){
    const lv=jobLevel(pet,job);
    if(!lv)return;
    const eff=efficiency(pet,fixed);
    const worked=hours*SPEED[lv]*eff;
    s.hours[pet.id]=s.hours[pet.id]||{};
    const before=lv;
    s.hours[pet.id][job]=jobHours(pet.id,job)+hours*eff;
    const after=jobLevel(pet,job);
    if(after>before)note(s,petName(pet)+"の"+JOB_NAME[job]+"適性がLv."+after+"になった");
    wear(s,pet,hours);
    if(job==="fire"||job==="process"){
      window.EFRBaseCore?.advanceCrafting?.(worked*.25);
    }else if(RATE[job]){
      applyYield(s,pet,job,worked*RATE[job]);
    }
  }
  function barnAdvance(s,hours,equipped){
    const lv=facilityLevel("barn");
    if(lv<=0){ s.barn.slots=[]; return; }
    const slotCount=Math.min(5,lv);
    while(s.barn.slots.length<slotCount)s.barn.slots.push({progress:0,petId:null});
    s.barn.slots=s.barn.slots.slice(0,slotCount);
    for(const slot of s.barn.slots){
      let pet=animals().find(p=>String(p.id)===String(slot.petId));
      if(!pet||equipped.has(String(pet.id))||!canWork(pet)){
        const fixedId=Object.keys(s.assignments)
          .find(id=>s.assignments[id]==="produce");
        pet=animals().find(p=>String(p.id)===String(fixedId))
          ||null;
        if(!pet||equipped.has(String(pet.id))){
          const eligible=animals().filter(p=>
            aptitude(p,"produce")&&!equipped.has(String(p.id))&&canWork(p));
          pet=eligible.length
            ? eligible[Math.floor(Math.random()*eligible.length)] : null;
        }
        slot.petId=pet?pet.id:null;
        slot.progress=0;
      }
      if(!pet)continue;
      const lvP=jobLevel(pet,"produce")||1;
      slot.progress+=hours*SPEED[lvP]*efficiency(pet,
        s.assignments[pet.id]==="produce");
      s.hours[pet.id]=s.hours[pet.id]||{};
      s.hours[pet.id].produce=jobHours(pet.id,"produce")+hours;
      wear(s,pet,hours);
      while(slot.progress>=BARN_CYCLE_HOURS){
        slot.progress-=BARN_CYCLE_HOURS;
        const product=PRODUCTS[pet.type];
        if(product){
          if(addItem(product,1))note(s,petName(pet)+"が"+product+"を産出した");
        }else{
          collectMaterial(s,pet);
        }
        slot.petId=null; // 次回はランダム再割り当て（固定時は同じ個体が再選出される）
        break;
      }
    }
  }
  function advance(hours){
    const s=state(); const a=G();
    let left=Math.max(0,Number(hours)||0);
    if(!s||!a||left<=0)return false;
    const equipped=equippedIds();
    while(left>0){
      const step=Math.min(1,left); left-=step;
      const tod=Number(window.EFRGarden?.timeOfDay?.()??12);
      const night=tod>=21||tod<5;
      const careObjects=careObjectCounts();
      autoFeed(careObjects);
      const cap=caps();
      const workers=[];
      // 固定割り振り優先
      for(const [petId,job] of Object.entries(s.assignments)){
        if(workers.length>=cap.work)break;
        const pet=animals().find(p=>String(p.id)===String(petId));
        if(!pet||equipped.has(String(pet.id))||!aptitude(pet,job))continue;
        if(night&&!NOCTURNAL.has(pet.type))continue;
        if(!canWork(pet))continue;
        workers.push({pet,job,fixed:true});
      }
      // 自律: 残り枠を適性のある仕事へ
      for(const pet of animals()){
        if(workers.length>=cap.work)break;
        if(equipped.has(String(pet.id)))continue;
        if(workers.some(w=>w.pet.id===pet.id))continue;
        if(night&&!NOCTURNAL.has(pet.type))continue;
        if(!canWork(pet))continue;
        const job=JOB_KEYS.find(j=>j!=="produce"&&aptitude(pet,j));
        if(job)workers.push({pet,job,fixed:false});
      }
      const workingIds=new Set(workers.map(w=>String(w.pet.id)));
      for(const w of workers)workOne(s,w.pet,w.job,step,w.fixed);
      barnAdvance(s,step,equipped);
      // 休んでいる個体の回復（夜は大きく回復）
      for(const pet of animals()){
        if(workingIds.has(String(pet.id)))continue;
        const c=care(pet.id);
        c.injuredHours=Math.max(0,c.injuredHours-step);
        c.rest+=step*((night?12:4)+careObjects.bed*3);
        c.mood+=step*(2+careObjects.bath*2+careObjects.play*2);
        c.hunger+=step*(night?6:1)-step*careObjects.play*.3;
      }
      for(const pet of animals())care(pet.id);
    }
    return true;
  }
  function status(){
    const s=state(); const cap=caps();
    return {
      commandLevel:cap.command, barnLevel:facilityLevel("barn"),
      workCap:cap.work, fixedCap:cap.fixed,
      fixedCount:Object.keys(s?.assignments||{}).length,
      assignments:{...(s?.assignments||{})},
      guardPoints:Number(s?.guardPoints||0),
      guardWarningCharges:guardWarningCharges(),
      careObjects:careObjectCounts(),
      awakened:JSON.parse(JSON.stringify(s?.awakened||{})),
      log:[...(s?.log||[])]
    };
  }
  function escapeHtml(v){
    return String(v??"").replace(/[&<>"']/g,c=>({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }
  function renderPanel(key){
    if(key!=="command"&&key!=="barn")return "";
    const st=status();
    const rows=animals().map(pet=>{
      const jobs=JOB_KEYS.filter(j=>aptitude(pet,j))
        .map(j=>JOB_NAME[j]+"Lv."+jobLevel(pet,j)).join(" ");
      const assigned=st.assignments[pet.id];
      const c=care(pet.id);
      const buttons=st.commandLevel>0
        ? JOB_KEYS.filter(j=>aptitude(pet,j)).map(j=>
            `<button type="button" data-action="petWorkAssign" data-pet-id="${escapeHtml(pet.id)}" data-job="${j}" ${assigned===j?"disabled":""}>${JOB_NAME[j]}</button>`
          ).join("")
          +(assigned?`<button type="button" data-action="petWorkAssign" data-pet-id="${escapeHtml(pet.id)}" data-job="">解除</button>`:"")
        : "";
      const awakenButtons=JOB_KEYS.filter(j=>!aptitude(pet,j)).map(j=>{
        const core=AWAKEN_CORE[j];
        const have=Number(window.EFRBaseCore?.materialCount?.(core)||0);
        return `<button type="button" data-action="petWorkAwaken" data-pet-id="${escapeHtml(pet.id)}" data-job="${j}" ${have<1?"disabled":""}>${JOB_NAME[j]}覚醒 ${core} ${have}</button>`;
      }).join("");
      return `<div class="petWorkRow"><strong>${escapeHtml(petName(pet))}</strong>
        <span>${escapeHtml(jobs||"適性なし")}</span>
        <span>${assigned?"固定:"+JOB_NAME[assigned]:"自律"}</span>
        <span>空腹${Math.round(c.hunger)} 機嫌${Math.round(c.mood)} 休息${Math.round(c.rest)}${c.injuredHours>0?" 怪我 あと"+Math.ceil(c.injuredHours)+"時間":""}</span>
        <div class="gardenFieldActions">${buttons}</div>
        <div class="gardenFieldActions">${awakenButtons}</div></div>`;
    }).join("");
    return `<section class="hubSection petWorkSection">
      <h3>ペット仕事</h3>
      <p class="gardenFieldStatus">仕事枠 ${st.workCap} / 固定 ${st.fixedCount}/${st.fixedCap} / 指示台Lv.${st.commandLevel} / 小屋Lv.${st.barnLevel} / 警備 ${st.guardPoints}（警告${st.guardWarningCharges}回分） / 餌箱${st.careObjects.feeder} ベッド${st.careObjects.bed} 風呂${st.careObjects.bath} 遊び場${st.careObjects.play}</p>
      ${rows||"<p>ペットなし</p>"}
      ${st.log.length?`<p>${st.log.map(escapeHtml).join("<br>")}</p>`:""}
    </section>`;
  }
  window.EFRPetWork={
    JOBS,JOB_KEYS,JOB_NAME,APTITUDE,PRODUCTS,
    aptitude,baseAptitude,awaken,awakenCore,AWAKEN_CORE,
    jobLevel,jobHours,care,careObjectCounts,caps,assign,advance,status,renderPanel,
    guardWarningCharges,consumeGuardWarning,
    BARN_CYCLE_HOURS,GROWTH,GUARD_WARNING_COST,INJURY_HOURS
  };
})();
