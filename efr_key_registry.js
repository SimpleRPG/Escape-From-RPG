/* EFR KEY REGISTRY — 鍵登録施設（2026-12-20きりあ決定）。
   旧「鍵保管」システム（永続鍵保管3枠）は廃止し、拠点施設
   「鍵登録施設」に置き換える。施設Lv最大3、登録枠はLv×2
   （Lv1=2 / Lv2=4 / Lv3=6）。登録した鍵は持ち歩かずに
   対応する施錠扉を開けられる。未登録の鍵は従来どおり
   アイテムとして持ち歩いて使える。
   鍵の残り使用回数（最大3回）は登録・未登録とも維持し、
   解錠で1回消費、0で壊れて消える。 */
(function(){
  "use strict";
  const G=()=>window.EFRGame;
  const FACILITY_KEY="keyRegistry";
  const MAX_LEVEL=3;
  const SLOTS_PER_LEVEL=2;
  const MAX_USES=3;
  const KEY_NAMES=Object.freeze({
    military:"軍用鍵",
    research:"研究施設鍵",
    factory:"工場鍵",
    storage:"倉庫鍵",
    security:"保安区画鍵",
    special:"特殊区画鍵"
  });

  function clampUses(uses){
    const n=Math.floor(Number(uses));
    return Number.isFinite(n)&&n>=1?Math.min(MAX_USES,n):MAX_USES;
  }
  function normalizeEntry(entry){
    const keyType=typeof entry==="string"
      ? entry
      : String(entry?.keyType||"");
    if(!KEY_NAMES[keyType])return null;
    return {
      keyType,
      usesLeft:clampUses(
        entry&&typeof entry==="object"?entry.usesLeft:undefined
      )
    };
  }
  function buildKeyItem(entry){
    const normalized=normalizeEntry(entry);
    if(!normalized)return null;
    return {
      name:KEY_NAMES[normalized.keyType],
      kind:"key",
      keyType:normalized.keyType,
      usesLeft:normalized.usesLeft,
      gridW:1,
      gridH:1,
      slots:1,
      weight:0
    };
  }

  function facilityLevel(){
    const lv=Number(
      window.EFRBaseCore?.facilityLevel?.(FACILITY_KEY)||0
    );
    return Math.max(0,Math.min(MAX_LEVEL,Math.trunc(lv)||0));
  }
  function capacity(){
    return facilityLevel()*SLOTS_PER_LEVEL;
  }

  // 登録済み鍵の正本。save.registeredKeys に {keyType,usesLeft} で持つ。
  function registeredKeys(){
    const save=G()?.save;
    if(!save)return [];
    if(!Array.isArray(save.registeredKeys)){
      save.registeredKeys=[];
    }
    const normalized=save.registeredKeys
      .map(normalizeEntry)
      .filter(Boolean);
    // 参照の同一性を保つため、既存エントリはそのまま使う
    // （レイド中の消費が登録側へそのまま反映される）。
    if(normalized.length!==save.registeredKeys.length){
      save.registeredKeys=normalized;
    }else{
      save.registeredKeys.forEach((entry,index)=>{
        entry.keyType=normalized[index].keyType;
        entry.usesLeft=normalized[index].usesLeft;
      });
    }
    return save.registeredKeys;
  }

  // 実際に解錠に使える登録鍵（施設Lvの枠内だけ）。
  // 施設を撤去した場合は登録自体は残るが使えなくなる。
  function activeKeys(){
    return registeredKeys().slice(0,capacity());
  }

  function canRegister(){
    return facilityLevel()>=1 &&
      registeredKeys().length<capacity();
  }

  // 旧セーブ移行: 旧・永続鍵保管 save.keys の鍵は、登録枠に
  // 入る分を登録済みとして移し、枠を超える分は倉庫の
  // アイテムとして残す（失われない）。旧・売却保護
  // protectedKeyTypes は倉庫の鍵アイテムの sellProtected へ移す。
  let migrated=false;
  function migrateLegacyKeys(){
    const save=G()?.save;
    if(!save)return {registered:0,toStash:0};
    const hasLegacy=
      (Array.isArray(save.keys)&&save.keys.length>0) ||
      (Array.isArray(save.protectedKeyTypes)&&
        save.protectedKeyTypes.length>0);
    if(migrated&&!hasLegacy){
      return {registered:0,toStash:0};
    }
    if(!hasLegacy&&!("keys" in save)&&!("protectedKeyTypes" in save)){
      migrated=true;
      return {registered:0,toStash:0};
    }
    const legacy=(Array.isArray(save.keys)?save.keys:[])
      .map(normalizeEntry)
      .filter(Boolean);
    const protectedTypes=new Set(
      (Array.isArray(save.protectedKeyTypes)
        ? save.protectedKeyTypes
        : []
      ).filter(type=>KEY_NAMES[type])
    );
    if(!Array.isArray(save.stash))save.stash=[];
    const registered=registeredKeys();
    let room=Math.max(0,capacity()-registered.length);
    let registeredCount=0;
    let stashCount=0;
    for(const entry of legacy){
      if(room>0){
        registered.push(entry);
        room--;
        registeredCount++;
      }else{
        const item=buildKeyItem(entry);
        if(protectedTypes.has(entry.keyType)){
          item.sellProtected=true;
        }
        // 倉庫が満杯でも鍵を失わせないため、配置できなければ
        // そのまま倉庫へ入れる（容量超過は整理で解消する）。
        const added=window.EFRBaseCore?.addStashItem?.(
          item,{silent:true}
        );
        if(!added)save.stash.push(item);
        stashCount++;
      }
    }
    if(protectedTypes.size){
      for(const item of save.stash){
        if(item?.kind==="key"&&protectedTypes.has(item.keyType)){
          item.sellProtected=true;
        }
      }
    }
    delete save.keys;
    delete save.protectedKeyTypes;
    migrated=true;
    if(registeredCount||stashCount){
      G()?.persist?.();
      G()?.logMessage?.(
        "鍵保管を廃止し、鍵"+registeredCount+"個を登録、"+
        stashCount+"個を倉庫へ移しました"
      );
    }
    return {registered:registeredCount,toStash:stashCount};
  }

  // アイテムの鍵を登録する。成功時だけ元の配列から抜く。
  function registerItem(item,sourceItems){
    migrateLegacyKeys();
    if(!item||item.kind!=="key"||!KEY_NAMES[item.keyType]){
      return {ok:false,reason:"not-key"};
    }
    if(facilityLevel()<1){
      return {ok:false,reason:"unbuilt"};
    }
    if(registeredKeys().length>=capacity()){
      return {ok:false,reason:"full"};
    }
    if(!Array.isArray(sourceItems)||!sourceItems.includes(item)){
      return {ok:false,reason:"missing"};
    }
    registeredKeys().push({
      keyType:item.keyType,
      usesLeft:clampUses(item.usesLeft)
    });
    sourceItems.splice(sourceItems.indexOf(item),1);
    G()?.persist?.();
    return {ok:true};
  }

  // 登録を解除して倉庫のアイテムに戻す。倉庫に置けない場合は
  // 登録を維持する。destItems/grid 指定時はそのマスへ置く
  // （出撃準備のドラッグ解除用）。
  function unregister(index,options={}){
    migrateLegacyKeys();
    const registered=registeredKeys();
    const i=Math.trunc(Number(index));
    if(!Number.isInteger(i)||i<0||i>=registered.length){
      return {ok:false,reason:"missing"};
    }
    const item=buildKeyItem(registered[i]);
    if(!item)return {ok:false,reason:"missing"};
    const destItems=options.destItems;
    if(Array.isArray(destItems)){
      const placed=window.EFRItemOps?.placeIntoGrid?.(
        destItems,
        options.destCapacity,
        item,
        Number(options.x),
        Number(options.y),
        options.columns,
        options.shape
      );
      if(!placed)return {ok:false,reason:"no-space"};
    }else{
      const added=window.EFRBaseCore?.addStashItem?.(
        item,{silent:true}
      );
      if(!added){
        // 倉庫容量の判定が無い環境（検証等）では直接入れる。
        if(!window.EFRBaseCore?.addStashItem){
          const save=G()?.save;
          if(!Array.isArray(save.stash))save.stash=[];
          save.stash.push(item);
        }else{
          return {ok:false,reason:"no-space"};
        }
      }
    }
    registered.splice(i,1);
    G()?.persist?.();
    return {ok:true,item};
  }

  // ---- UI（状態表示中心。説明文は増やさない） ----
  function esc(text){
    return String(text??"")
      .replace(/&/g,"&amp;").replace(/</g,"&lt;")
      .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  }
  function keyLabel(entry){
    const normalized=normalizeEntry(entry);
    if(!normalized)return "";
    return KEY_NAMES[normalized.keyType]+
      "（あと"+normalized.usesLeft+"回）";
  }
  function stashKeyItems(){
    const save=G()?.save;
    const out=[];
    (Array.isArray(save?.stash)?save.stash:[])
      .forEach((item,index)=>{
        if(item?.kind==="key"&&KEY_NAMES[item.keyType]){
          out.push({item,index,source:"stash"});
        }
      });
    (Array.isArray(G()?.player?.loot)?G().player.loot:[])
      .forEach((item,index)=>{
        if(item?.kind==="key"&&KEY_NAMES[item.keyType]){
          out.push({item,index,source:"carry"});
        }
      });
    return out;
  }
  function render(){
    migrateLegacyKeys();
    const lv=facilityLevel();
    if(lv<1){
      const kept=registeredKeys().length;
      return `<div class="hubSection"><h3>鍵登録施設</h3>
        <p>未建設</p>${kept?`<p>登録済み ${kept}（施設が無いため使用不可）</p>`:""}</div>`;
    }
    const cap=capacity();
    const registered=registeredKeys();
    const rows=registered.map((entry,index)=>{
      const active=index<cap;
      return `<div class="hubRow">
        <span>${esc(keyLabel(entry))}${active?"":"（枠外）"}</span>
        <button type="button" data-action="keyUnregister"
          data-key-index="${index}">解除</button>
      </div>`;
    }).join("");
    const candidates=stashKeyItems().map(({item,index,source})=>
      `<div class="hubRow">
        <span>${esc(keyLabel(item))}</span>
        <button type="button" data-action="keyRegister"
          data-key-source="${source}" data-key-index="${index}"
          ${registered.length>=cap?"disabled":""}>登録</button>
      </div>`
    ).join("");
    return `<div class="hubSection"><h3>鍵登録施設 Lv.${lv}</h3>
      <h4>登録済み ${registered.length}/${cap}</h4>
      ${rows||"<p>なし</p>"}
      <h4>未登録の鍵</h4>
      ${candidates||"<p>なし</p>"}
    </div>`;
  }
  // 拠点グリッドの施設詳細パネル用（指示台パネルと同じ形）。
  function renderPanel(facilityKey){
    if(facilityKey!==FACILITY_KEY)return "";
    return render();
  }
  function handleAction(type,dataset={}){
    if(type==="keyRegister"){
      const save=G()?.save;
      const sourceItems=dataset.keySource==="carry"
        ? (G()?.player?.loot||[])
        : (save?.stash||[]);
      const item=sourceItems[Number(dataset.keyIndex)];
      const result=registerItem(item,sourceItems);
      if(!result.ok){
        G()?.logMessage?.(
          result.reason==="full"
            ? "登録枠が満杯です（施設Lvで枠が増えます）"
            : result.reason==="unbuilt"
              ? "鍵登録施設が未建設です"
              : "鍵を登録できませんでした"
        );
      }else{
        G()?.logMessage?.(keyLabel(item)+"を登録しました");
      }
      return result.ok;
    }
    if(type==="keyUnregister"){
      const result=unregister(Number(dataset.keyIndex));
      if(!result.ok){
        G()?.logMessage?.("倉庫に空きが無いため解除できません");
      }else{
        G()?.logMessage?.(
          keyLabel(result.item)+"の登録を解除しました"
        );
      }
      return result.ok;
    }
    return false;
  }

  window.EFRKeyRegistry={
    FACILITY_KEY,
    MAX_LEVEL,
    SLOTS_PER_LEVEL,
    MAX_USES,
    KEY_NAMES,
    clampUses,
    normalizeEntry,
    buildKeyItem,
    facilityLevel,
    capacity,
    registeredKeys,
    activeKeys,
    canRegister,
    migrateLegacyKeys,
    registerItem,
    unregister,
    keyLabel,
    render,
    renderPanel,
    handleAction
  };

  // 全スクリプト読み込み後に旧セーブ移行を1回走らせる
  // （施設レベルの判定に拠点グリッドが必要なため）。
  if(typeof setTimeout==="function"){
    setTimeout(()=>{try{migrateLegacyKeys();}catch{}},0);
  }
})();
