(function(){
  "use strict";

  const A=()=>window.EFRGame;
  const X=()=>window.EFRContentExpansion;

  let panel=null;
  let tab="garden";
  let hubMode="base";
  let statusSection="character";
  let wheelJobId=null;
  let wheelNodeId=null;
  let wheelFocusSector=null;
  let wheelPanX=0;
  let wheelPanY=0;
  let wheelZoom=1;
  let lastRenderedTab=null;
  let shopMode="buy";
  let shopCategory="all";
  let shopStore="雑貨屋";
  let craftQuery="";
  // 検索入力のIME変換中フラグ。変換中に検索・再描画すると入力欄が
  // 作り直されて変換が即確定する（2026-12-20 きりあ報告）。
  let searchComposing=false;
  let craftOnlyCraftable=false;
  let craftFacility="";
  // クラフト画面（2026-12-20 きりあ）: 上部3列グリッドで選び、
  // 下部詳細で製作する。選択とグリッドのスクロール位置は
  // 再描画をまたいで保つ（選択のたびに先頭へ飛ばない）。
  let craftSelectedId="";
  let craftGridScroll=0;
  // 上のメニューグリッド（拠点ナビ3段）とクラフト内の台タブ・検索は
  // 畳んでグリッドを広げられる（2026-12-20 きりあ）。畳み状態は
  // 他のUI状態と同じくモジュール状態で持ち、再描画・タブ遷移・
  // パネルの開閉では戻らない（セーブには残さない）。
  let hubMenuCollapsed=false;
  let craftMenuCollapsed=false;
  // 倉庫グリッドの単一選択は共通層の選択ストア（段4）へ寄せる。
  // 面は出撃準備と同じ "stash"（同じ倉庫グリッドのため）。
  function storageGridSelGet(){
    const sel=window.EFRItemUI?.selection?.get?.();
    return sel?.surface==="stash" ? sel : null;
  }

  function storageGridSelSet(item){
    const store=window.EFRItemUI?.selection;

    if(!store)return;

    if(item){
      store.set({surface:"stash",item});
    }else if(storageGridSelGet()){
      store.clear();
    }
  }

  function storageGridSelIndex(){
    const sel=storageGridSelGet();

    if(!sel)return null;

    const index=
      (A()?.save?.stash||[]).indexOf(sel.item);

    return index>=0 ? index : null;
  }
    let weaponDetailSource=null;
  let weaponDetailPartIndex=null;
  // 魔法の杖の詳細は「詳細／編集」タブ。開くたび詳細から。
  let weaponDetailStaffTab="detail";
  let weaponDetailTimer=null;
  let weaponDetailLongPress=false;

  let itemDetailSource=null;
  let itemDetailTimer=null;
  let itemDetailLongPress=false;

  // 一覧カードの長押し情報表示（data-item-info-name）。
  // 成立直後のタップ抑止は時刻で持ち、指を離すのが遅くても
  // 次のタップを食わないようにする。
  let itemInfoTimer=null;
  let itemInfoStart=null;
  let itemInfoSuppressTapUntil=0;

  let petDetailTimer=null;
  let petDetailLongPress=false;
  let petDetailId=null;
  let petDetailMode="detail";
  let petSkillDetailIndex=null;

  // ハブの動物ケージでタップ選択中のペットID（移動・入れ替え用）。
  let petCageSelPetId=null;

  let facilityUpgradeKey=null;


  const facilities=()=>window.EFRBaseFacilities||{};
  function clone(x){
    return x ? JSON.parse(JSON.stringify(x)) : x;
  }

  function tap(button,handler){
    const a=A();

    if(a?.bindTap){
      a.bindTap(button,handler);
    }else if(button){
      button.onclick=handler;
    }
  }

  function ensureBase(){
    return window.EFRBaseCore?.ensureBase?.() || null;
  }

  function materialCount(name){
    return Number(
      window.EFRBaseCore?.materialCount?.(name) || 0
    );
  }

  function upgradeFacility(key){
    return Boolean(
      window.EFRBaseCore?.upgradeFacility?.(key)
    );
  }

  function storageCapacity(){
    return Number(
      window.EFRBaseCore?.storageCapacity?.() || 0
    );
  }

  function facilityLevel(key){
    return Number(
      window.EFRBaseCore?.facilityLevel?.(key) ?? 0
    );
  }

  function facilityBuilt(key){
    return Boolean(window.EFRBaseCore?.isFacilityBuilt?.(key));
  }

  // ハブ内のお知らせ。logMessage の表示先（トップバーの
  // #status）はハブ全画面オーバーレイの裏で見えないため、
  // ハブ内の操作結果・失敗理由はここに出す。
  let hubNoticeTimer=null;
  function showHubNotice(message){
    const el=panel?.querySelector("#efrHubNotice");
    if(!el)return;
    el.textContent=String(message||"");
    el.hidden=!message;
    clearTimeout(hubNoticeTimer);
    if(message){
      hubNoticeTimer=setTimeout(()=>{
        el.hidden=true;
        el.textContent="";
      },4000);
    }
  }

  // 修理ボタンの表示（整備台・詳細共通）。強化と同じ形に揃える：
  // 整備台条件は無効ボタンに「修理は整備台Lv.2が必要」、押せる時は
  // ボタンは「修理」だけにして費用は下の小さい表示に出す。素材不足
  // も強化と同じく押せる形で、理由は押した時のお知らせで出す。
  function repairButtonHtml(slot){
    const info=X()?.repairInfo?.(slot);
    if(!info)return "";
    if(!info.needed){
      return `<button data-action="repair" data-slot="${esc(slot)}" disabled>修理不要</button>`;
    }
    if(info.levelBlocked){
      return `<button data-action="repair" data-slot="${esc(slot)}" disabled>${esc(info.reason)}</button>`;
    }
    return `<button data-action="repair" data-slot="${esc(slot)}">修理</button><small>鉄くず/高品質金属 ×${info.cost}</small>`;
  }

  // 表示専用名：手元レシピの内部名はレシピIDの元になるため変更できない。
  // 画面に出す名前では「（手元）」を落とす。
  function recipeDisplayName(name){
    const value=String(name||"");
    const suffix="（手元）";
    return value.endsWith(suffix)?value.slice(0,-suffix.length):value;
  }

  function facilityBuildCost(key){
    return window.EFRBaseCore?.facilityBuildCost?.(key)||{};
  }

  function renderFacilityUnavailable(key){
    const facility=facilities()[key];
    if(!facility)return `<div class="hubSection"><p>施設が見つかりません。</p></div>`;
    const base=ensureBase();
    const unlocked=Number(base?.level||1)>=Number(facility.unlock||1);
    return `
      <div class="hubSection hubFacilityUnavailable">
        <h3>${esc(facility.name)}は未建設です</h3>
        <p>${esc(facility.desc)}</p>
        ${unlocked?"":`<p>拠点Lv.${Number(facility.unlock||1)}で建設できます。</p>`}
        <button type="button" data-action="facilityPlace" data-key="${esc(key)}" ${unlocked?"":"disabled"}>拠点に建設・配置</button>
      </div>
    `;
  }

  function currency(){
    return Number(
      window.EFRBaseCore?.currency?.() || 0
    );
  }

  function itemSellPrice(item){
    return Number(
      window.EFRBaseCore?.itemSellPrice?.(item) || 0
    );
  }

  // 価格の後ろに出すグリッド占有サイズ（例: " / 2×3マス"）。
  // 寸法の正本は EFRGrid.size（game.js inventoryGridSize）。
  function gridSizeSuffix(item){
    if(!item)return "";
    const size=window.EFRGrid?.size?.(item);
    const w=Math.max(1,Math.floor(Number(size?.[0]??item.gridW)||1));
    const h=Math.max(1,Math.floor(Number(size?.[1]??item.gridH)||1));
    return " / "+w+"×"+h+"マス";
  }

  function sellStashItem(index){
    return Boolean(
      window.EFRBaseCore?.sellStashItem?.(index)
    );
  }

  function storageSellTargetKey(source,index,petId){
    return source==="pet"
      ? "pet:"+String(petId||"")
      : String(source)+":"+String(Number(index));
  }

  function storageSellTargets(){
    const a=A();
    const save=a?.save;
    if(!save)return [];

    // 旧・鍵保管は廃止。登録済みの鍵は直接売却できず、
    // 解除して倉庫のアイテムに戻してから売る。
    window.EFRKeyRegistry?.migrateLegacyKeys?.();
    const stash=Array.isArray(save.stash)?save.stash:[];
    const animals=Array.isArray(save.animals)?save.animals:[];
    const findAnimal=id=>animals.find(animal=>
      String(animal?.id||"")===String(id||"")
    )||null;
    const stashPetIds=new Set(stash
      .filter(item=>item?.kind==="pet"&&item.petId)
      .map(item=>String(item.petId)));
    const equippedPetIds=new Set(Object.values(save.equipment||{})
      .filter(item=>item?.kind==="pet"&&item.petId)
      .map(item=>String(item.petId)));
    const carriedPetIds=new Set((Array.isArray(a.player?.loot)?a.player.loot:[])
      .filter(item=>item?.kind==="pet"&&item.petId)
      .map(item=>String(item.petId)));
    const unavailablePetIds=new Set([
      ...equippedPetIds,
      ...carriedPetIds
    ]);
    const targets=[];

    stash.forEach((item,index)=>{
      if(!item||typeof item==="string")return;
      if(item.kind==="pet"){
        const id=String(item.petId||"");
        if(
          !id ||
          !findAnimal(id) ||
          unavailablePetIds.has(id)
        )return;
      }

      const price=itemSellPrice(item);
      if(price<=0)return;
      targets.push({
        key:storageSellTargetKey("stash",index),
        source:"stash",
        index,
        item,
        label:item.kind==="key"
          ? itemName(item)+"（あと"+Math.max(1,Math.min(3,Math.floor(Number(item.usesLeft))||3))+"回）"
          : itemName(item),
        price,
        protected:item.kind==="pet" ? findAnimal(item.petId)?.sellProtected===true : item.sellProtected===true
      });
    });

    // 装着ケースの中身も売却対象にする（キーは "case<枠>:<index>"）。
    const warehouseCases=
      window.EFRBaseCore?.warehouseState?.()?.cases;
    (Array.isArray(warehouseCases)?warehouseCases:[])
      .forEach((caseItem,caseSlot)=>{
        if(!window.EFRBaseCore?.isCaseItem?.(caseItem))return;
        const items=Array.isArray(caseItem.items)?caseItem.items:[];
        items.forEach((item,index)=>{
          if(!item||typeof item==="string")return;
          if(item.kind==="pet")return;
          const price=itemSellPrice(item);
          if(price<=0)return;
          targets.push({
            key:"case"+caseSlot+":"+index,
            source:"case"+caseSlot,
            index,
            item,
            label:itemName(item)+"（"+String(caseItem.name||"ケース")+"）",
            price,
            protected:item.sellProtected===true
          });
        });
      });

    animals.forEach(animal=>{
      const id=String(animal?.id||"");
      if(
        !id ||
        stashPetIds.has(id) ||
        unavailablePetIds.has(id)
      )return;

      const item={
        kind:"pet",
        petId:id,
        name:String(animal.name||animal.type||"ペット")
      };
      const price=itemSellPrice(item);
      if(price<=0)return;
      targets.push({
        key:storageSellTargetKey("pet",null,id),
        source:"pet",
        petId:id,
        item,
        label:item.name,
        price,
        protected:animal.sellProtected===true
      });
    });

    return targets;
  }

  function toggleStorageSaleProtection(source,index,petId){
    const a=A();
    const save=a?.save;
    const i=Number(index);
    let target=null;
    let label="";

    if(!save){
      return;
    }

    if(source==="stash"){
      if(
        !Array.isArray(save.stash) ||
        !Number.isInteger(i) ||
        i<0 ||
        i>=save.stash.length
      ){
        a.logMessage?.("保護対象のアイテムが見つかりません");
        render();
        return;
      }

      const item=save.stash[i];
      if(!item || typeof item==="string"){
        a.logMessage?.("保護対象のアイテムが見つかりません");
        render();
        return;
      }

      if(item.kind==="pet"){
        target=(Array.isArray(save.animals)?save.animals:[])
          .find(animal=>String(animal?.id||"")===String(item.petId||""))||null;
        if(!target){
          a.logMessage?.("対応するペット個体が見つかりません");
          render();
          return;
        }
        label=String(target.name||target.type||itemName(item));
      }else{
        target=item;
        label=itemName(item);
      }
    }else if(source==="pet"){
      const id=String(petId||"");
      target=(Array.isArray(save.animals)?save.animals:[])
        .find(animal=>String(animal?.id||"")===id)||null;
      if(!target){
        a.logMessage?.("保護対象のペットが見つかりません");
        render();
        return;
      }
      label=String(target.name||target.type||"ペット");
    }else if(/^case\d+$/.test(source)){
      const caseSlot=Number(source.slice(4));
      const warehouseCases=
        window.EFRBaseCore?.warehouseState?.()?.cases;
      const caseItem=Array.isArray(warehouseCases)
        ? warehouseCases[caseSlot]
        : null;
      if(
        !window.EFRBaseCore?.isCaseItem?.(caseItem) ||
        !Array.isArray(caseItem.items) ||
        !Number.isInteger(i) ||
        i<0 ||
        i>=caseItem.items.length
      ){
        a.logMessage?.("保護対象のアイテムが見つかりません");
        render();
        return;
      }

      target=caseItem.items[i];
      if(!target || typeof target==="string"){
        a.logMessage?.("保護対象のアイテムが見つかりません");
        render();
        return;
      }

      label=itemName(target);
    }else{
      return;
    }

    if(!target){
      return;
    }

    target.sellProtected=target.sellProtected!==true;
    a.persist?.();
    a.logMessage?.(
      label+
      (target.sellProtected ? "を売却保護しました" : "の売却保護を解除しました")
    );
    render();
  }

  function facilityTab(key){
    return {
      storage:"storage",
      shop:"shop",
      market:"market",
      workbench:"craft",
      workshop:"craft",
      maintenance:"upgrade",
      medical:"craft",
      research:"research",
      training:"training",
      kitchen:"craft",
      alchemy:"craft",
      command:"garden",
      barn:"garden",
      relicWorkshop:"relic",
      keyRegistry:"keyRegistry"
    }[key] || null;
  }

  function facilityUpgradeState(key){
    const b=ensureBase();
    const f=facilities()[key];
    if(!b||!f)return null;

    const built=facilityBuilt(key);
    const lv=facilityLevel(key);
    const max=built&&lv>=Number(f.max||0);
    const locked=b.level<Number(f.unlock||1);
    const cost=built
      ? (max?{}:(window.EFRBaseCore?.facilityCost?.(key)||{}))
      : facilityBuildCost(key);
    const materials=Object.entries(cost).map(([name,required])=>({
      name,
      required:Math.max(0,Number(required)||0),
      owned:materialCount(name)
    }));
    const canUpgrade=
      built&&
      !max&&
      !locked&&
      materials.every(material=>material.owned>=material.required);

    return {
      key,
      facility:f,
      built,
      level:lv,
      targetLevel:lv+1,
      max,
      locked,
      cost,
      materials,
      canUpgrade
    };
  }

  function facilityUpgradeChanges(key,state){
    const f=state?.facility;
    if(!f || !state)return [];

    // レシピの実体は __recipes（efr_magic.js と同じ参照方法）。
    // EXTRA_RECIPES という公開名は存在しない。
    const recipes=
      Array.isArray(window.EFRContentExpansion?.__recipes)
        ? window.EFRContentExpansion.__recipes
        : [];

    const unlocked=recipes
      .filter(recipe=>
        recipe &&
        recipe.facility===key &&
        Number(recipe.level||1)===state.targetLevel
      )
      .map(recipe=>recipe.name)
      .filter(Boolean);

    if(unlocked.length){
      return [["新たに対象になる内容",unlocked.join(" / "),""]];
    }

    const labels={
      storage:"倉庫設備Lv.",
      workbench:"クラフト設備Lv.",
      workshop:"製作設備Lv.",
      maintenance:"修理設備Lv.",
      medical:"医療設備Lv.",
      research:"研究所Lv."
    };

    return [[
      "施設レベル",
      "Lv."+state.level,
      "Lv."+state.targetLevel
    ],[
      "変化",
      labels[key] || f.name,
      "Lv."+state.targetLevel
    ]];
  }

  function openFacilityUpgrade(key){
    const state=facilityUpgradeState(key);
    if(!state)return;

    facilityUpgradeKey=key;
    const modal=document.getElementById("efrFacilityUpgradeModal");
    if(!modal)return;

    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden","false");
    renderFacilityUpgradeModal();
  }

  function closeFacilityUpgrade(){
    const modal=document.getElementById("efrFacilityUpgradeModal");
    facilityUpgradeKey=null;

    if(!modal)return;

    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden","true");
  }

  function renderFacilityUpgradeModal(){
    const modal=document.getElementById("efrFacilityUpgradeModal");
    const state=facilityUpgradeState(facilityUpgradeKey);

    if(!modal || !state){
      closeFacilityUpgrade();
      return;
    }

    const changes=facilityUpgradeChanges(
      facilityUpgradeKey,
      state
    );

    const changeHtml=changes.map(row=>{
      const label=row[0];
      const before=row[1];
      const after=row[2];

      return `
        <div class="efrFacilityUpgradeRow">
          <span>${esc(label)}</span>
          <strong>
            ${esc(before)}
            ${after ? `→ ${esc(after)}` : ""}
          </strong>
        </div>
      `;
    }).join("");

    // 倉庫容量（倉庫Lv）の強化は施設でのみ出す（2026-12-13、
    // きりあ指示）。出撃準備・倉庫タブには出さない。施設Lv強化とは
    // 別系統（容量・ケース枠は倉庫Lvで決まる）なので、同じモーダルの
    // 独立セクションとして出す。
    const warehouseHtml=facilityUpgradeKey==="storage"
      ? (()=>{
          const core=window.EFRBaseCore;
          const wLevel=core?.warehouseLevel?.()||1;
          const wCap=core?.warehouseBaseCapacity?.()||0;
          const wSlots=core?.warehouseSlotCount?.()||0;
          const wCost=core?.warehouseUpgradeCost?.()||null;
          if(!wCost){
            return `
        <section class="efrFacilityUpgradeSection">
          <h4>倉庫容量</h4>
          <p>倉庫Lv.${wLevel}（基本容量 ${wCap}マス／ケース枠 ${wSlots}）・最大レベル</p>
        </section>`;
          }
          const wMaterials=Object.entries(wCost.materials).map(
            ([name,required])=>({
              name,
              required:Math.max(0,Number(required)||0),
              owned:materialCount(name)
            })
          );
          const wCan=
            wMaterials.every(m=>m.owned>=m.required) &&
            currency()>=wCost.currency;
          const wNextCap=wCap+10;
          const wNextSlots=Math.floor(wCost.level/2);
          return `
        <section class="efrFacilityUpgradeSection">
          <h4>倉庫容量</h4>
          <div class="efrFacilityUpgradeChanges">
            <div class="efrFacilityUpgradeRow">
              <span>倉庫Lv.</span>
              <strong>Lv.${wLevel} → Lv.${wCost.level}</strong>
            </div>
            <div class="efrFacilityUpgradeRow">
              <span>基本容量</span>
              <strong>${wCap}マス → ${wNextCap}マス</strong>
            </div>
            <div class="efrFacilityUpgradeRow">
              <span>ケース枠</span>
              <strong>${wSlots} → ${wNextSlots}</strong>
            </div>
          </div>
          <div class="efrFacilityUpgradeMaterials">
            ${wMaterials.map(material=>`
              <div class="efrFacilityUpgradeMaterialRow">
                <span>${esc(material.name)}</span>
                <strong>所持 ${material.owned} / 必要 ${material.required}</strong>
              </div>
            `).join("")}
            <div class="efrFacilityUpgradeMaterialRow">
              <span>所持金</span>
              <strong>所持 ${currency()} / 必要 ${wCost.currency}</strong>
            </div>
          </div>
          <button
            type="button"
            class="efrFacilityUpgradeConfirm"
            data-action="warehouseUpgrade"
            ${wCan ? "" : "disabled"}
          >倉庫をLv.${wCost.level}へ強化</button>
        </section>`;
        })()
      : "";

    const enough=state.canUpgrade;
    const reason=
      state.max
        ? "最大レベルです。"
        : state.locked
          ? "拠点Lv."+state.facility.unlock+"で解放されます。"
          : !enough
            ? "必要な素材が不足しています。"
            : "強化できます。";

    modal.innerHTML=`
      <div
        class="efrFacilityUpgradeWindow"
        role="dialog"
        aria-modal="true"
        aria-label="${esc(state.facility.name)}の強化"
      >
        <header class="efrFacilityUpgradeHeader">
          <div>
            <span>FACILITY UPGRADE</span>
            <h3>${esc(state.facility.name)}</h3>
          </div>
          <button
            type="button"
            data-action="facilityUpgradeModalClose"
          >閉じる</button>
        </header>

        <div class="efrFacilityUpgradeLevel">
          <span>レベル</span>
          <strong>
            Lv.${state.level}
            ${state.max ? "" : ` → Lv.${state.targetLevel}`}
          </strong>
        </div>

        <section class="efrFacilityUpgradeSection">
          <h4>変化する要素</h4>
          <div class="efrFacilityUpgradeChanges">
            ${changeHtml}
          </div>
        </section>

        <section class="efrFacilityUpgradeSection">
          <h4>強化コスト</h4>
          <div class="efrFacilityUpgradeMaterials">
            ${state.materials.length
              ?state.materials.map(material=>`
                <div class="efrFacilityUpgradeMaterialRow">
                  <span>${esc(material.name)}</span>
                  <strong>所持 ${material.owned} / 必要 ${material.required}</strong>
                </div>
              `).join("")
              :"<p>必要素材なし</p>"
            }
          </div>
        </section>

        ${warehouseHtml}

        <p class="efrFacilityUpgradeStatus">${esc(reason)}</p>

        <footer class="efrFacilityUpgradeFooter">
          <button
            type="button"
            data-action="facilityUpgradeModalClose"
          >閉じる</button>
          <button
            type="button"
            class="efrFacilityUpgradeConfirm"
            data-action="facilityUpgradeConfirm"
            ${enough ? "" : "disabled"}
          >OK</button>
        </footer>
      </div>
    `;
  }

  function renderFacilities(){
    // ショップ・市場（always）はレベル無し・初期解放のため
    // 施設一覧に出さない（2026-12-17 きりあ）。入口は上部ナビ。
    const cards=Object.entries(facilities())
      .filter(([,f])=>!f.always)
      .map(([key,f])=>{
        const state=facilityUpgradeState(key);
        const built=facilityBuilt(key);
        const lv=built&&key!=="training"?facilityLevel(key):0;
        const locked=Boolean(state?.locked);
        const max=key!=="training"&&Boolean(state?.max);
        const canUpgrade=key!=="training"&&Boolean(state?.canUpgrade);
        // 未建設時は建設に必要な素材を出す（facilityUpgradeState が
        // facilityBuildCost から所持数つきで計算済み）。
        const buildMaterials=built?[]:(state?.materials||[]);
        const buildMaterialsLabel=buildMaterials
          .map(m=>esc(m.name)+" ×"+m.required+"（所持"+m.owned+"）")
          .join(" / ");
        const targetTab=facilityTab(key);
        const rootAction=built?(targetTab?"facilityOpen":"facility"):"facilityPlace";

        return `
          <article
            class="hubFacilityCard ${built?"hubFacilityBuilt":"hubFacilityUnbuilt"}"
            data-action="${rootAction}"
            data-key="${key}"
          >
            <div class="hubFacilityMain">
              <strong>${esc(f.name)}</strong>
              <b>${built?(key==="training"?"設置済み":"Lv."+lv):"未建設"}</b>
            </div>

            <span>${esc(f.desc)}</span>

            <small>${built
              ? (key==="training"?"強化レベルなし":max?"最大レベル":locked?"拠点Lv."+f.unlock+"で強化解放":"設置済み")
              : (locked
                  ? "拠点Lv."+f.unlock+"で建設解放"+(buildMaterialsLabel?"<br>"+buildMaterialsLabel:"")
                  : buildMaterialsLabel)
            }</small>

            <div class="hubFacilityActions">
              ${built&&targetTab?`<button type="button" data-action="facilityOpen" data-key="${key}">開く</button>`:""}
              ${built&&key!=="training"?`<button type="button" class="${canUpgrade?"efrFacilityUpgradeReady":""}" data-action="facilityUpgrade" data-key="${key}" ${max||locked?"disabled":""}>強化</button>`:
                built?"":`<button type="button" class="hubPrimary" data-action="facilityPlace" data-key="${key}" ${locked?"disabled":""}>拠点に建設</button>`}
            </div>
          </article>`;
      })
      .join("");

    return cards;
  }

  // 詳細ステータスの長文行（説明・使い道・オプション・効果）は
  // 4列セルの1マスに入れると縦に潰れる（360幅で1セル約63px）。
  // スキルホイール詳細と同じ原則で、長文だけ全幅行へ落とす。
  function detailStatWideClass(label,value){
    const longLabels=["説明","使い道","オプション","効果","毒性汚染軽減"];
    return (longLabels.includes(String(label||"")) ||
      String(value??"").length>12) ? " wide" : "";
  }

  function esc(x){
    return String(x ?? "")
      .replace(/&/g,"&amp;")
      .replace(/</g,"&lt;")
      .replace(/>/g,"&gt;")
      .replace(/"/g,"&quot;");
  }

  function itemName(x){
    if(typeof x==="string")return x;
    if(x?.kind==="relic"){
      return window.EFRRelic?.displayName?.(x) ||
        (x.purified===true?x.name:"汚染した遺物");
    }
    return x?.name || x?.type || "不明";
  }

  function kindName(x){
    const k=typeof x==="string" ? "material" : x?.kind;

    return {
      weapon:"武器",
      firearm:"銃器",
      armor:"防具",
      backpack:"バッグ",
      ammo:"弾薬",
      heal:"医療",
      mpRestore:"魔力回復",
      throwable:"投擲",
      placeable:"設置物",
      spellPart:"魔法パーツ",
      behaviorPart:"挙動パーツ",
      weaponPart:"武器パーツ",
      key:"鍵",
      material:"素材",
      loot:"貴重品",
      repair:"修理",
      tool:"工具",
      blueprint:"設計図",
      pet:"ペット",
      storageCase:"保管ケース"
    }[k] || "アイテム";
  }



  function isWeapon(x){
    return x?.kind==="firearm" || x?.kind==="weapon";
  }

  function isRarityDetailItem(x){
    return window.EFRSpecTables.DETAIL_GEAR_KIND_SET.has(x?.kind);
  }

  function isMaterialDetailItem(x){
    return x?.kind==="material";
  }

  // 貴重品も素材として使う（2026-12-15）。使い道のある貴重品は
  // 詳細モーダルを開き、用途の一文と使い道一覧を出す。
  const VALUABLE_DESCRIPTIONS={
    "懐中時計":"精密な歯車機構が生きている。整備台の強化に部品として使えるほか、高く売れる。",
    "宝石":"魔力をよく通す石。超濃縮魔力剤の材料になるほか、高く売れる。",
    "金塊":"重い金の延べ棒。高く売れる。",
    "紋章板":"重厚な紋章入りの板。工房の強化に装甲材として使えるほか、高く売れる。",
    "大型記録板":"大量の記録が刻まれた板。研究所の強化に記録媒体として使えるほか、高く売れる。",
    "金箔パネル":"金箔を貼った遮蔽パネル。工作台の強化に使えるほか、高く売れる。",
    "極秘文書":"秘匿された調合の記録。錬金台の強化に使えるほか、高く売れる。",
    "記念碑オブジェクト":"拠点に据えるほどの記念碑。敷地の最終拡張に使えるほか、非常に高く売れる。"
  };

  function isValuableDetailItem(x){
    return x?.kind==="loot" &&
      Object.prototype.hasOwnProperty.call(
        VALUABLE_DESCRIPTIONS,
        String(x?.name||"")
      );
  }

  // 一覧（クラフト／ショップ／市場など）の長押し詳細用。
  // カスタムや操作は出さず、説明と使い道だけの読み取り専用表示
  // （2026-12-17 きりあ）。個別説明が無い品は分類ごとの一文で代用し、
  // 素材としての使い道は efr_material_uses.js の一覧を出す。
  const KIND_DESCRIPTIONS={
    weapon:"近接・射撃用の武器。装備してレイドで使う。",
    firearm:"銃器。対応する弾薬を消費して射撃する。パーツのカスタムは出撃準備の長押しから。",
    armor:"防具。装備すると受けるダメージを軽減する。",
    backpack:"バッグ。レイドで持ち帰れる容量が増える。",
    ammo:"銃器の弾薬。対応する銃で消費する。",
    heal:"医療品。使うと体力を回復する。",
    mpRestore:"使うと魔力を回復する。",
    throwable:"投げて使う消耗品。敵に当てて効果を発揮する。",
    placeable:"拠点や畑に設置して使う。",
    spellPart:"魔法の杖に組み込む魔法パーツ。",
    behaviorPart:"魔法の杖の挙動を決めるパーツ。",
    weaponPart:"銃器に取り付けるパーツ。取り付けは出撃準備の長押しから。",
    key:"施錠された扉やコンテナを開ける鍵。使うと回数が減る。",
    material:"クラフトや施設の強化などに使う素材。",
    loot:"高く売れる貴重品。",
    repair:"装備の修理に使う。",
    tool:"作業や探索で使う工具。",
    blueprint:"研究すると対応するレシピが作れるようになる設計図。",
    pet:"拠点で飼う動物。出撃に連れて行ける。",
    storageCase:"アイテムをまとめて保管できるケース。"
  };

  function itemInfoDescription(name,kind){
    if(
      Object.prototype.hasOwnProperty.call(
        VALUABLE_DESCRIPTIONS,
        String(name||"")
      )
    ){
      return VALUABLE_DESCRIPTIONS[String(name||"")];
    }

    return KIND_DESCRIPTIONS[String(kind||"")] || "";
  }

  // 名前と分類だけから開く情報表示。実アイテムを持たない一覧
  // （レシピ・商品・出品）でも同じ形で出せるよう、占有や重量など
  // 個体依存の値は出さない。
  function openItemInfo(name,kind){
    const itemNameText=String(name||"").trim();

    if(!itemNameText){
      return false;
    }

    const modal=document.getElementById(
      "efrItemDetailModal"
    );

    if(!modal){
      return false;
    }

    itemDetailSource={
      type:"info",
      item:{name:itemNameText,kind:String(kind||"")}
    };

    if(modal.parentElement!==document.body){
      document.body.appendChild(modal);
    }

    const description=
      itemInfoDescription(itemNameText,kind);

    const uses=
      window.EFRMaterialUseList?.(itemNameText) || [];

    const MAX_USE_ROWS=10;

    const rows=[
      ...(kind
        ? [["分類",kindName({kind})]]
        : []),
      ...(description
        ? [["説明",description]]
        : []),
      ...(uses.length
        ? uses
            .slice(0,MAX_USE_ROWS)
            .map(label=>["使い道",label])
        : [["使い道","素材としての使い道なし"]]),
      ...(uses.length>MAX_USE_ROWS
        ? [["使い道",`他${uses.length-MAX_USE_ROWS}件`]]
        : [])
    ];

    modal.innerHTML=`
      <div
        class="efrWeaponDetailWindow"
        style="
          max-width:520px;
          width:calc(100% - 24px);
          max-height:90vh;
          overflow:auto;
        "
      >
        <header class="efrHubHeader">
          <div>
            <h2>${esc(itemNameText)}</h2>
            <p>${kind?esc(kindName({kind})):"アイテム"}</p>
          </div>
          <button
            type="button"
            data-action="itemDetailClose"
          >閉じる</button>
        </header>

        <div class="hubInfoCard">
          <div style="
            display:flex;
            align-items:center;
            gap:12px;
            margin-bottom:10px;
          ">
            <span
              aria-hidden="true"
              class="efrItemDetailIcon"
            >${
              window.EFRItemIcons?.markup?.(
                {name:itemNameText,kind:String(kind||"")},
                true
              )||""
            }</span>
            <strong>
              ${esc(itemNameText)}
            </strong>
          </div>

          <div class="weaponDetailStats">
            ${rows.map(([label,value])=>`
              <div class="weaponDetailStat${detailStatWideClass(label,value)}">
                <span>${esc(label)}</span>
                <strong>${esc(value)}</strong>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;

    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden","false");

    return true;
  }

  function rarityDetailName(item,rarity){
    if(item?.kind==="weaponPart"){
      return window.EFRBaseParts?.rarityName?.(rarity)||"コモン";
    }

    if(item?.kind==="armor"){
      return A()?.armorRarityName?.(rarity)||"コモン";
    }

    if(item?.kind==="backpack"){
      return A()?.backpackRarityName?.(rarity)||"コモン";
    }

    if(item?.kind==="loot"){
      return ["","コモン","アンコモン","レア","エピック","レジェンダリー"][rarity]||"コモン";
    }

    return "コモン";
  }

  function openItemDetail(item,source){
    if(!item || !(isRarityDetailItem(item) || isMaterialDetailItem(item) || isValuableDetailItem(item))){
      return false;
    }

    itemDetailSource={
      ...(source||{}),
      item
    };

    const modal=document.getElementById(
      "efrItemDetailModal"
    );

    if(!modal){
      return false;
    }

    // 武器詳細・ペット詳細と同じく、開く時は body 直下へ移す。
    // 拠点パネルが閉じている状態（出撃準備・レイド在庫から開く
    // 場合）でも、親の hidden に巻き込まれず表示できるように。
    if(modal.parentElement!==document.body){
      document.body.appendChild(modal);
    }

    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden","false");
    renderItemDetail();

    return true;
  }

  function closeItemDetail(){
    itemDetailSource=null;

    const modal=document.getElementById(
      "efrItemDetailModal"
    );

    if(modal){
      modal.classList.add("hidden");
      modal.setAttribute("aria-hidden","true");
    }
  }

  function renderItemDetail(){
    const modal=document.getElementById(
      "efrItemDetailModal"
    );

    const item=itemDetailSource?.item;

    if(!modal || !item || !(isRarityDetailItem(item) || isMaterialDetailItem(item) || isValuableDetailItem(item))){
      closeItemDetail();
      return;
    }

    const rarity=Math.max(
      1,
      Math.min(
        5,
        Math.round(Number(item.rarity)||1)
      )
    );

    const size=
      window.EFRGrid?.size?.(item) ||
      [
        Math.max(1,Number(item.gridW)||1),
        Math.max(1,Number(item.gridH)||1)
      ];

    const rows=[
      ["分類",
        item.kind==="weaponPart"
          ? "武器パーツ"
          : kindName(item)
      ],
      ...(isMaterialDetailItem(item)
        ? []
        : [["レア度",
          `${rarityDetailName(item,rarity)} (${rarity}/5)`
        ]]),
      ["占有",
        `${size[0]}×${size[1]}マス`
      ]
    ];

    if(isValuableDetailItem(item)){
      rows.push([
        "説明",
        VALUABLE_DESCRIPTIONS[String(item.name||"")]
      ]);
    }

    if(item.kind==="armor"){
      rows.splice(
        1,
        0,
        ["装備Lv",`Lv.${Number(item.armorLevel||1)}/10`]
      );

      rows.splice(
        2,
        0,
        ["軽減",`${Number(item.reduction||0)}`]
      );
    }

    if(
      (
        item.kind==="armor" ||
        item.kind==="backpack"
      ) &&
      Number(item.maxDurability||0)>0
    ){
      rows.push([
        "耐久",
        `${Math.max(0,Math.round(Number(item.durability)||0))} / ${Number(item.maxDurability)}`
      ]);
    }

    if(Number(item.contaminationResistance)>0){
      const resistance=Math.max(
        0,
        Math.min(1,Number(item.contaminationResistance)||0)
      );
      rows.push([
        "毒性汚染軽減",
        `${Math.round(resistance*100)}%（耐久値がある間）`
      ]);
    }

    if(item.kind==="backpack"){
      rows.push([
        "容量",
        `${Number(item.capacity||0)}マス`
      ]);
    }

    if(item.kind==="weaponPart"){
      rows.splice(
        1,
        0,
        ["部位",
          weaponPartSlotName(
            weaponPartDefinition(item)?.slot || ""
          )]
      );

      if(weaponPartDefinition(item)?.noise){
        rows.push([
          "効果",
          "銃声を小さくする（威力はわずかに低下）"
        ]);
      }
    }

    if(Number.isFinite(Number(item.weight))){
      rows.push([
        "重量",
        `${Number(item.weight).toFixed(1)}kg`
      ]);
    }

    // 装備オプション（武器・防具のみ）
    if(
      (Array.isArray(item.options) && item.options.length) ||
      item.coreInfusion?.optionId
    ){
      for(
        const desc of
        window.EFREquipmentOptions?.describe?.(item) || []
      ){
        rows.push([
          "オプション",
          `${desc.name}：${desc.desc}`
        ]);
      }
    }

    // 素材の使い道（消費先の一覧。データは efr_material_uses.js）
    if(isMaterialDetailItem(item) || isValuableDetailItem(item)){
      const uses=
        window.EFRMaterialUseList?.(itemName(item)) || [];

      if(uses.length){
        const MAX_USE_ROWS=10;
        for(const label of uses.slice(0,MAX_USE_ROWS)){
          rows.push(["使い道",label]);
        }
        if(uses.length>MAX_USE_ROWS){
          rows.push([
            "使い道",
            `他${uses.length-MAX_USE_ROWS}件`
          ]);
        }
      }else{
        rows.push(["使い道","使い道なし"]);
      }
    }

    // 装備中アイテムの詳細からは整備台と同じ修理へ直接届くように
    // する（出撃準備の装備枠から開いた場合を含む）。実処理は整備台
    // のボタンと同じ X().repair(slot) で、費用計算・素材消費・
    // 保存は全て共通。条件不足（整備台Lv.2未満・素材不足）でも
    // ボタンは出し、無効ボタンに理由を表示する（バッグは対象外）。
    const repairAvailable=
      itemDetailSource?.type==="equipment" &&
      item.kind!=="backpack" &&
      Number(item.maxDurability||0)>0;

    const repairBtn=
      repairAvailable
        ? repairButtonHtml(itemDetailSource.slot)
        : "";

    // アイテムパワー（IP）：装備中と競合するスロットがあれば差分も出す。
    // rows は esc されるため、色つき差分は専用の stat ブロックで足す。
    let ipStatHtml="";
    {
      const g=A();
      const ip=g?.itemPower?.(item) ?? null;
      if(ip!==null&&ip!==undefined){
        const slot=item?.kind==="backpack"
          ? "backpack"
          : item?.kind==="armor"
            ? item.slotType
            : null;
        const equipped=slot
          ? g?.save?.equipment?.[slot]
          : null;
        let diffHtml="";
        if(equipped&&equipped!==item){
          const equippedIp=g?.itemPower?.(equipped) ?? null;
          if(equippedIp!==null&&equippedIp!==undefined){
            const diff=ip-equippedIp;
            const cls=diff===0
              ? "loadoutDiffSame"
              : diff>0
                ? "loadoutDiffGood"
                : "loadoutDiffBad";
            const sign=diff>0?"+"+diff:String(diff);
            diffHtml=` <span class="${cls}">(${sign})</span>`;
          }
        }
        ipStatHtml=`
          <div class="weaponDetailStat">
            <span>アイテムパワー</span>
            <strong>${ip}${diffHtml}</strong>
          </div>
        `;
      }
    }

    modal.innerHTML=`
      <div
        class="efrWeaponDetailWindow"
        style="
          max-width:520px;
          width:calc(100% - 24px);
          max-height:90vh;
          overflow:auto;
        "
      >
        <header class="efrHubHeader">
          <div>
            <h2>${esc(itemName(item))}</h2>
            <p>
              ${isMaterialDetailItem(item)
                ? "素材"
                : `レア度
              ${esc(rarityDetailName(item,rarity))}`}
            </p>
          </div>
          <button
            type="button"
            data-action="itemDetailClose"
          >閉じる</button>
        </header>

        <div class="hubInfoCard">
          <div style="
            display:flex;
            align-items:center;
            gap:12px;
            margin-bottom:10px;
          ">
            <span
              aria-hidden="true"
              class="efrItemDetailIcon"
            >${
              window.EFRItemIcons?.markup?.(item,true)||""
            }</span>
            <strong>
              ${esc(itemName(item))}
            </strong>
          </div>

          <div class="weaponDetailStats">
            ${ipStatHtml}
            ${rows.map(([label,value])=>`
              <div class="weaponDetailStat${detailStatWideClass(label,value)}">
                <span>${esc(label)}</span>
                <strong>${esc(value)}</strong>
              </div>
            `).join("")}
          </div>

          ${repairBtn}
        </div>
      </div>
    `;
  }

  function isCustomizableWeapon(x){
    return x?.kind==="firearm" &&
      !x?.isBow &&
      window.EFRBaseParts?.normalizeWeapon &&
      window.EFRBaseParts?.definitions;
  }

  function weaponPartDefinition(part){
    return window.EFRBaseParts?.definitions?.[
      typeof part==="string"
        ? part
        : part?.id
    ] || null;
  }

  function weaponPartName(part){
    return weaponPartDefinition(part)?.name ||
      part?.name ||
      part?.id ||
      "不明なパーツ";
  }

  function weaponPartSlotName(slot){
    return {
      barrel:"バレル",
      stock:"ストック",
      grip:"グリップ",
      magazine:"マガジン",
      muzzle:"マズル"
    }[slot] || slot;
  }

  function weaponPartInventory(){
    const a=A();
    const source=weaponDetailSource;

    if(!a || !source){
      return [];
    }

    if(source.type==="stash"){
      return (a.save?.stash||[])
        .filter(item=>item?.kind==="weaponPart");
    }

    if(source.type==="loot"){
      return (a.player?.loot||[])
        .filter(item=>item?.kind==="weaponPart");
    }

    if(source.type==="equipment"){
      return (a.save?.stash||[])
        .filter(item=>item?.kind==="weaponPart");
    }

    return [];
  }

  function weaponStats(w){
    if(!w)return {};

    const clone=JSON.parse(JSON.stringify(w));

    window.EFRBaseParts?.normalizeWeapon?.(clone);

    return {
      damage:Number(clone.damage||0),
      range:Number(clone.range||0),
      cooldown:Number(clone.cooldown||0),
      magSize:Number(clone.magSize||0),
      accuracy:Number(
        window.EFRBaseParts?.accuracyBonus?.(clone)||0
      ),
      spread:Number(
        window.EFRBaseParts?.spreadReduction?.(clone)||0
      ),
      weight:Number(
        A()?.itemWeight?.(clone) ??
        clone.weight ??
        0
      )
    };
  }

  function weaponStatRows(before,after){
    const rows=[
      ["攻撃力","damage",0,false],
      ["射程","range",0,false],
      ["射撃間隔","cooldown",3,true],
      ["マガジン","magSize",0,false],
      ["精度","accuracy",1,false],
      ["拡散軽減","spread",1,false],
      ["重量","weight",1,true]
    ];

    return rows.map(([label,key,digits,lowerBetter])=>{
      const b=Number(before[key]||0);
      const a=Number(after[key]||0);
      const d=a-b;

      const fmt=v=>{
        if(digits===0)return String(Math.round(v));
        return v.toFixed(digits);
      };

      const sign=
        d>0
          ? "+"
          : d<0
            ? ""
            : "";

      const diff=
        d===0
          ? "変化なし"
          : `${sign}${fmt(d)}`;

      const diffClass=
        d===0
          ? "efrDiffSame"
          : (lowerBetter ? d<0 : d>0)
            ? "efrDiffGood"
            : "efrDiffBad";

      return `
        <div class="weaponDetailStat">
          <span>${esc(label)}</span>
          <strong>
            ${fmt(b)}
            →
            ${fmt(a)}
            <small class="${diffClass}">${esc(diff)}</small>
          </strong>
        </div>
      `;
    }).join("");
  }

  function partEffectSummary(part){
    const definition=weaponPartDefinition(part);

    if(!definition)return "";

    const mult=
      window.EFRBaseParts?.rarityMultiplier?.(
        part?.rarity
      ) ?? 1;

    const pct=key=>{
      const v=Number(definition[key]||0)*mult;

      return v
        ? `${v>0?"+":""}${Math.round(v*100)}%`
        : "";
    };

    const pieces=[];

    const damage=pct("damage");
    if(damage)pieces.push(`威力${damage}`);

    const range=pct("range");
    if(range)pieces.push(`射程${range}`);

    const accuracy=pct("accuracy");
    if(accuracy)pieces.push(`精度${accuracy}`);

    const spread=pct("spread");
    if(spread)pieces.push(`拡散軽減${spread}`);

    if(definition.cooldown){
      pieces.push(
        `間隔-${(Number(definition.cooldown)*mult).toFixed(3)}秒`
      );
    }

    if(definition.magazine){
      pieces.push(
        `装弾+${Math.round(Number(definition.magazine)*mult*100)}%`
      );
    }

    if(definition.noise){
      pieces.push(
        `消音${Math.round(Number(definition.noise)*mult*100)}%`
      );
    }

    return pieces.join(" ");
  }

  function partPreviewWeapon(weapon,part){
    const preview=JSON.parse(
      JSON.stringify(weapon)
    );

    preview.mods=Array.isArray(preview.mods)
      ? preview.mods
      : [];

    const definition=weaponPartDefinition(part);

    if(!definition)return null;

    preview.mods=
      preview.mods.filter(x=>{
        const d=weaponPartDefinition(x);
        return d?.slot!==definition.slot;
      });

    preview.mods.push(
      window.EFRBaseParts?.normalizePart?.(part) || part
    );

    window.EFRBaseParts?.normalizeWeapon?.(
      preview
    );

    return preview;
  }

  function showWeaponDetail(index){
    const a=A();
    const item=a?.save?.stash?.[index];

    if(!item || !isWeapon(item)){
      return false;
    }

    return openWeaponDetail(
      item,
      {
        type:"stash",
        index
      }
    );
  }

  function openWeaponDetail(item,source){
    ensure();

    if(!item || !isWeapon(item)){
      return false;
    }

    weaponDetailSource={
      ...(source||{}),
      item
    };

    weaponDetailPartIndex=null;
    weaponDetailStaffTab="detail";

    const modal=
      document.getElementById(
        "efrWeaponDetailModal"
      );

    if(!modal){
      return false;
    }

    if(modal.parentElement!==document.body){
      document.body.appendChild(modal);
    }

    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden","false");

    renderWeaponDetail();

    return true;
  }

  function closeWeaponDetail(){
    weaponDetailSource=null;
    weaponDetailPartIndex=null;
    weaponDetailStaffTab="detail";
    // 杖編集は即時反映なので、閉じても破棄される分はない。
    window.EFRMagic?.closeStaffEditor?.();

    const modal=
      document.getElementById(
        "efrWeaponDetailModal"
      );

    if(modal){
      modal.classList.add("hidden");
      modal.setAttribute("aria-hidden","true");
    }
  }

  function weaponDetailWeapon(){
    return weaponDetailSource?.item || null;
  }

  function weaponDetailAttach(part){
    const source=weaponDetailSource;

    if(!source){
      return false;
    }

    if(source.type==="stash"){
      return Boolean(
        window.EFRWeaponStorage?.attach?.(
          source.index,
          part.id,
          Number(part.rarity||1)
        )
      );
    }

    if(source.type==="equipment"){
      return Boolean(
        window.EFRWeaponStorage?.attachEquipment?.(
          source.slot,
          part.id,
          Number(part.rarity||1)
        )
      );
    }

    if(source.type==="loot"){
      return Boolean(
        window.EFRWeaponStorage?.attachLoot?.(
          source.index,
          part.id,
          Number(part.rarity||1)
        )
      );
    }

    return false;
  }

  function weaponDetailRemove(part){
    const source=weaponDetailSource;

    if(!source){
      return false;
    }

    if(source.type==="stash"){
      return Boolean(
        window.EFRWeaponStorage?.remove?.(
          source.index,
          part.id
        )
      );
    }

    if(source.type==="equipment"){
      return Boolean(
        window.EFRWeaponStorage?.removeEquipment?.(
          source.slot,
          part.id
        )
      );
    }

    if(source.type==="loot"){
      return Boolean(
        window.EFRWeaponStorage?.removeLoot?.(
          source.index,
          part.id
        )
      );
    }

    return false;
  }

  function equipWeaponPart(partIndex){
    const a=A();
    const weapon=weaponDetailWeapon();
    const inventory=weaponPartInventory();
    const part=inventory[partIndex];

    if(
      !weapon ||
      !isCustomizableWeapon(weapon) ||
      !part
    ){
      return;
    }

    if(weaponDetailAttach(part)){
      weaponDetailPartIndex=null;
      a.renderInventory?.();
      window.EFRLoadout?.render?.();
      render();
      renderWeaponDetail();
    }
  }

  function removeWeaponPart(slot){
    const a=A();
    const weapon=weaponDetailWeapon();

    if(
      !weapon ||
      !isCustomizableWeapon(weapon)
    ){
      return;
    }

    const part=(weapon.mods||[]).find(x=>
      weaponPartDefinition(x)?.slot===slot
    );

    if(!part){
      return;
    }

    if(weaponDetailRemove(part)){
      weaponDetailPartIndex=null;
      a.renderInventory?.();
      window.EFRLoadout?.render?.();
      render();
      renderWeaponDetail();
    }
  }

  function renderWeaponDetail(){
    const a=A();
    const weapon=weaponDetailWeapon();

    const modal=
      document.getElementById(
        "efrWeaponDetailModal"
      );

    if(!modal){
      return;
    }

    if(!weapon || !isWeapon(weapon)){
      closeWeaponDetail();
      return;
    }

    const baseStats=weaponStats(weapon);
    const customizable=isCustomizableWeapon(weapon);
    const staff=Boolean(weapon.magicStaff);

    let bodyHtml="";

    if(customizable){
      const parts=Array.isArray(weapon.mods)
        ? weapon.mods
        : [];

      const partRows=[
        ["barrel","バレル"],
        ["stock","ストック"],
        ["grip","グリップ"],
        ["magazine","マガジン"],
        ["muzzle","マズル"]
      ];

      const available=weaponPartInventory();

      if(Number.isInteger(weaponDetailPartIndex)){
        const selected=
          available[weaponDetailPartIndex];

        if(selected){
          const preview=
            partPreviewWeapon(
              weapon,
              selected
            );

          if(preview){
            bodyHtml=`
              <div class="hubInfoCard">
                <strong>
                  ${esc(weaponPartName(selected))}
                </strong>

                <p>
                  ${esc(
                    weaponPartSlotName(
                      weaponPartDefinition(selected)?.slot
                    )
                  )}に装着した場合
                </p>

                <div class="weaponDetailStats">
                  ${weaponStatRows(
                    baseStats,
                    weaponStats(preview)
                  )}
                </div>

                <button
                  data-action="weaponPartEquip"
                  data-index="${weaponDetailPartIndex}"
                >
                  このパーツを装着
                </button>

                <button
                  data-action="weaponPartCancelPreview"
                >
                  戻る
                </button>
              </div>
            `;
          }
        }
      }

      if(!bodyHtml){
        bodyHtml=`
          <div class="weaponDetailParts">
            ${partRows.map(([slot,label])=>{
              const current=
                parts.find(x=>
                  weaponPartDefinition(x)?.slot===slot
                );

              const candidates=
                available
                  .map((x,i)=>({
                    part:x,
                    index:i
                  }))
                  .filter(x=>
                    weaponPartDefinition(
                      x.part
                    )?.slot===slot
                  );

              return `
                <div class="weaponDetailPartSlot">
                  <div>
                    <strong>${esc(label)}</strong>
                    <span>
                      ${
                        current
                          ? esc(
                              weaponPartName(current)
                            )
                          : "未装着"
                      }
                    </span>
                  </div>

                  ${
                    current
                      ? `
                        <button
                          data-action="weaponPartRemove"
                          data-slot="${slot}"
                        >
                          外す
                        </button>
                      `
                      : ""
                  }

                  <div class="weaponPartCandidates">
                    ${
                      candidates.length
                        ? candidates.map(x=>`
                          <button
                            data-action="weaponPartPreview"
                            data-index="${x.index}"
                          >
                            ${esc(
                              weaponPartName(x.part)
                            )}
                            <small class="weaponPartCandidateMeta">${
                              esc(
                                rarityDetailName(
                                  x.part,
                                  Math.max(
                                    1,
                                    Math.min(
                                      5,
                                      Math.round(
                                        Number(x.part.rarity)||1
                                      )
                                    )
                                  )
                                )
                              )
                            }${
                              partEffectSummary(x.part)
                                ? ` ・ ${esc(partEffectSummary(x.part))}`
                                : ""
                            }</small>
                          </button>
                        `).join("")
                        : ""
                    }
                  </div>
                </div>
              `;
            }).join("")}
            ${
              available.length
                ? ""
                : `<p class="weaponDetailNoParts">装着可能な所持パーツなし</p>`
            }
          </div>
        `;
      }
    }else if(staff){
      bodyHtml=weaponDetailStaffTab==="edit"
        ? '<div id="efrStaffEditorMount" class="efrStaffEditorMount"></div>'
        : `
          <div class="hubInfoCard efrStaffDetailCard">
            ${window.EFRMagic?.staffDetailHtml?.(weapon)||""}
          </div>
        `;
    }else{
      bodyHtml="";
    }

    const stats=[
      ["攻撃力",baseStats.damage.toFixed(0)],
      ["射程",baseStats.range.toFixed(0)],
      // 杖の cooldown は詠唱に使われない（詠唱遅延は下の
      // Noita式ステータスに出す）ので、杖では出さない。
      ...(staff
        ? []
        : [["射撃間隔",baseStats.cooldown.toFixed(3)]]),
      ...(weapon.kind==="firearm"
        ? [
            ["マガジン",baseStats.magSize.toFixed(0)],
            ["精度",baseStats.accuracy.toFixed(2)],
            ["拡散軽減",baseStats.spread.toFixed(2)]
          ]
        : []),
      [
        "耐久",
        `${Number(weapon.durability||0)}/${Number(weapon.maxDurability||0)}`
      ],
      [
        "重量",
        `${Number(
          a.itemWeight?.(weapon) ||
          weapon.weight ||
          0
        ).toFixed(1)}kg`
      ],
      // 装備オプション
      ...(
        window.EFREquipmentOptions?.describe?.(weapon) || []
      ).map(d=>[
        "オプション",
        `${d.name}：${d.desc}`
      ])
    ];

    // アイテム詳細と同じ修理導線（整備台と共通の X().repair）。
    // 条件不足でも無効ボタンに理由を出す。
    const repairAvailable=
      weaponDetailSource?.type==="equipment" &&
      weapon.kind!=="backpack" &&
      Number(weapon.maxDurability||0)>0;

    const repairBtn=
      repairAvailable
        ? repairButtonHtml(weaponDetailSource.slot)
        : "";

    // アイテムパワー（IP）：見出しの比較はIPの差分で行う。
    // 装備中そのものを見ている場合は差分を出さない。
    let ipStatHtml="";
    {
      const ip=a.itemPower?.(weapon) ?? null;
      if(ip!==null&&ip!==undefined){
        let diffHtml="";
        const equipped=
          a.save?.equipment?.[
            "weapon"+(a.activeWeaponSlot||1)
          ];
        if(equipped&&equipped!==weapon){
          const equippedIp=a.itemPower?.(equipped) ?? null;
          if(equippedIp!==null&&equippedIp!==undefined){
            const diff=ip-equippedIp;
            const cls=diff===0
              ? "loadoutDiffSame"
              : diff>0
                ? "loadoutDiffGood"
                : "loadoutDiffBad";
            const sign=diff>0?"+"+diff:String(diff);
            diffHtml=` <span class="${cls}">(${sign})</span>`;
          }
        }
        ipStatHtml=`
          <div class="weaponDetailStat">
            <span>アイテムパワー</span>
            <strong>${ip}${diffHtml}</strong>
          </div>
        `;
      }
    }

    modal.innerHTML=`
      <div
        class="efrWeaponDetailWindow"
        style="
          max-width:720px;
          width:calc(100% - 24px);
          max-height:90vh;
          overflow:auto;
        "
      >
        <header class="efrHubHeader">
          <div class="efrWeaponDetailTitle">
            <span
              class="efrItemDetailIcon"
              aria-hidden="true"
            >${
              window.EFRItemIcons?.markup?.(weapon,true)||""
            }</span>
            <div>
              <h2>${esc(itemName(weapon))}</h2>
              <p>
                ${esc(kindName(weapon))}
                /
                Lv.${Number(weapon.weaponLevel||1)}
                /
                ${esc(
                  a.weaponRarityName?.(
                    weapon.rarity||1
                  ) || "コモン"
                )}
              </p>
            </div>
          </div>

          <button data-action="weaponDetailClose">
            閉じる
          </button>
        </header>

        ${staff?`
          <nav class="efrStaffDetailTabs" role="tablist" aria-label="杖">
            <button type="button" role="tab"
              data-action="weaponStaffTab" data-tab="detail"
              aria-selected="${weaponDetailStaffTab==="detail"}"
              class="${weaponDetailStaffTab==="detail"?"active":""}">詳細</button>
            <button type="button" role="tab"
              data-action="weaponStaffTab" data-tab="edit"
              aria-selected="${weaponDetailStaffTab==="edit"}"
              class="${weaponDetailStaffTab==="edit"?"active":""}">編集</button>
          </nav>
        `:""}

        ${staff ? (weaponDetailStaffTab==="edit" ? bodyHtml : `
        <div class="hubSection">
          ${bodyHtml}
          ${(ipStatHtml||repairBtn||stats.some(([label])=>label==="オプション")) ? `
          <div class="efrStaffDetailExtras">
            ${ipStatHtml}
            ${stats.filter(([label])=>label==="オプション").map(([label,value])=>`
              <div class="weaponDetailStat">
                <span>${esc(label)}</span>
                <strong>${esc(value)}</strong>
              </div>
            `).join("")}
            ${repairBtn}
          </div>` : ""}
        </div>
        `) : `
        <div class="hubInfoCard">
          <div class="weaponDetailStats">
            ${ipStatHtml}
            ${stats.map(([label,value])=>`
              <div class="weaponDetailStat${detailStatWideClass(label,value)}">
                <span>${esc(label)}</span>
                <strong>${esc(value)}</strong>
              </div>
            `).join("")}
          </div>

          ${repairBtn}
        </div>

        <div class="hubSection">
          <h3>${customizable ? "アタッチメント" : "武器状態"}</h3>
          ${bodyHtml}
        </div>
        `}
      </div>
    `;

    if(staff&&weaponDetailStaffTab==="edit"){
      const mount=modal.querySelector("#efrStaffEditorMount");
      // 編集は即時反映。解除したパーツの戻し先を杖の置き場所に
      // 合わせるため、詳細を開いた時の出所を渡す。
      window.EFRMagic?.mountStaffEditor?.(mount,weapon,{
        source:weaponDetailSource?.type||null
      });
    }
  }

  // 畳み状態をDOMへ当てる。renderのたびにも当て直すので、
  // タブ遷移や再描画で勝手に開かない。
  function applyHubMenuCollapsed(){
    if(!panel)return;
    const nav=panel.querySelector("#efrHubTabs");
    if(nav)nav.classList.toggle("collapsed",hubMenuCollapsed);
    const toggle=panel.querySelector("#efrHubMenuToggle");
    if(toggle){
      toggle.textContent=hubMenuCollapsed?"メニュー ▼":"メニュー ▲";
      toggle.setAttribute("aria-expanded",String(!hubMenuCollapsed));
    }
  }

  function ensure(){
    if(panel)return;

    panel=document.createElement("section");
    panel.id="efrHubPanel";
    panel.className="efrHubPanel hidden";

    panel.innerHTML=`
      <div class="efrHubWindow">

        <header class="efrHubHeader">
          <div>
            <h2 id="efrHubTitle">拠点</h2>
            <p id="efrHubStats"></p>
            <p id="efrHubNotice" class="efrHubNotice" hidden></p>
            <p data-efr-clock></p>
          </div>
          <div class="efrHubHeaderButtons">
            <button id="efrHubMenuToggle" type="button" aria-expanded="true" aria-controls="efrHubTabs">メニュー ▲</button>
            <button id="efrHubClose">閉じる</button>
          </div>
        </header>

        <nav id="efrHubTabs" class="efrHubTabs" aria-label="ホームメニュー">
          <span class="efrHubTabGroup">拠点</span>
          <button data-tab="garden">🏠 拠点</button>
          <button data-tab="base">施設</button>
          <button data-tab="commissions">📋 依頼</button>
          <span class="efrHubTabGroup">物資</span>
          <button data-tab="storage">倉庫</button>
          <button data-tab="craft">クラフト</button>
          <button data-tab="shop">ショップ</button>
          <button data-tab="market">市場</button>
          <span class="efrHubTabGroup">整備</span>
          <button data-tab="upgrade">整備・修理</button>
          <button data-tab="research">研究所</button>
          <button data-tab="museum">博物館</button>
          <button data-tab="wishlist">欲しいもの</button>
          
        </nav>

        <div id="efrHubContent"></div>

        <section
          id="efrWeaponDetailModal"
          class="efrWeaponDetailModal hidden"
          aria-hidden="true"
        ></section>

        <section
          id="efrItemDetailModal"
          class="efrWeaponDetailModal hidden"
          aria-hidden="true"
        ></section>

        <section
          id="efrFacilityUpgradeModal"
          class="efrFacilityUpgradeModal hidden"
          aria-hidden="true"
        ></section>

      </div>

      <section
        id="efrPetDetailModal"
        class="efrPetDetailModal hidden"
        aria-hidden="true"
      ></section>
    `;

    document.body.appendChild(panel);

    const petDetailModal=
      panel.querySelector("#efrPetDetailModal");

    if(petDetailModal){
      petDetailModal.addEventListener(
        "click",
        event=>{
          const action=
            event.target?.closest?.("[data-action]");

          if(
            action &&
            petDetailModal.contains(action) &&
            handlePetDetailAction(action)
          ){
            event.preventDefault();
            event.stopPropagation();
            return;
          }

          if(event.target===petDetailModal){
            closePetDetail();
          }
        }
      );
    }

    const weaponDetailModal=
      panel.querySelector("#efrWeaponDetailModal");

    if(weaponDetailModal){
      weaponDetailModal.addEventListener(
        "click",
        event=>{
          const action=
            event.target?.closest?.("[data-action]");

          if(
            action &&
            weaponDetailModal.contains(action)
          ){
            event.preventDefault();
            event.stopPropagation();
            handlePanelTap(event);
            return;
          }

          if(event.target===weaponDetailModal){
            closeWeaponDetail();
          }
        }
      );
    }

    // アイテム詳細モーダルは開く時に body 直下へ移るため、拠点
    // パネル側のリスナでは拾えない。武器詳細モーダルと同じく
    // モーダル自身で data-action を捌く（背景クリックで閉じる
    // 挙動は従来どおり付けない）。
    const itemDetailModal=
      panel.querySelector("#efrItemDetailModal");

    if(itemDetailModal){
      itemDetailModal.addEventListener(
        "click",
        event=>{
          const action=
            event.target?.closest?.("[data-action]");

          if(
            action &&
            itemDetailModal.contains(action)
          ){
            event.preventDefault();
            event.stopPropagation();
            // 長押し成立直後のタップ抑止で「閉じる」を
            // 食わないようにする。
            if(action.dataset.action==="itemDetailClose"){
              itemInfoSuppressTapUntil=0;
            }
            handlePanelTap(event);
          }
        }
      );
    }

    tap(
      panel.querySelector("#efrHubClose"),
      close
    );

    tap(
      panel.querySelector("#efrHubMenuToggle"),
      ()=>{
        hubMenuCollapsed=!hubMenuCollapsed;
        applyHubMenuCollapsed();
      }
    );

    panel
      .querySelectorAll("[data-tab]")
      .forEach(button=>{
        tap(
          button,
          ()=>{
            tab=button.dataset.tab;
            render();
            resetHubScroll();
          }
        );
      });

    const runSearchInput=e=>{
      if(e.target?.matches?.("[data-craft-search]")){
        craftQuery=e.target.value;
        applyCraftFilter();
      }
      if(e.target?.matches?.("[data-market-search]")){
        window.EFRMarket?.handleSearchInput?.(e.target.value,false);
      }
    };
    const isSearchInput=e=>
      e.target?.matches?.("[data-craft-search],[data-market-search]");
    panel.addEventListener("compositionstart",e=>{
      if(isSearchInput(e))searchComposing=true;
    });
    panel.addEventListener("compositionend",e=>{
      if(!isSearchInput(e))return;
      searchComposing=false;
      // 確定した文字列で1回だけ検索する。直後に同じ値の input が
      // 来る環境では市場側が重複を弾く。
      runSearchInput(e);
    });
    panel.addEventListener("input",e=>{
      // 変換中は検索も再描画も止める（入力欄を作り直すと変換が
      // 即確定するため）。isComposing を出さない環境向けに
      // compositionstart/end の自前フラグも併用する。
      if(e.isComposing||searchComposing)return;
      runSearchInput(e);
    });

    const hubBtn=document.getElementById("hubBtn");
    if(hubBtn){
      tap(hubBtn,()=>open("garden"));
    }
    const statusBtn=document.getElementById("statusBtn");
    if(statusBtn){
      tap(statusBtn,()=>open("character"));
    }

    panel.addEventListener("pointerdown",e=>{
      if(e.target.closest("#efrLoadoutPanel.efrLoadoutInline"))return;

      const petCard=
        e.target.closest(
          ".efrPetCageCard[data-pet-id]"
        );

      if(
        petCard &&
        !e.target.closest("button")
      ){
        petDetailLongPress=false;

        clearTimeout(petDetailTimer);

        petDetailTimer=setTimeout(()=>{
          petDetailLongPress=true;
          openPetDetail(
            petCard.dataset.petId
          );
        },550);

        return;
      }

      // 一覧カードの長押し＝説明・使い道だけの情報表示。
      // ボタン・入力欄の上では始めない（購入・製作などの
      // タップと競合させない）。スクロールで指が動いたら
      // pointermove 側で取り消す。
      const infoCard=
        e.target.closest("[data-item-info-name]");

      if(
        infoCard &&
        !e.target.closest(
          "button,input,select,textarea,a"
        )
      ){
        clearTimeout(itemInfoTimer);

        itemInfoStart={
          pointerId:e.pointerId,
          x:e.clientX,
          y:e.clientY
        };

        const infoName=
          infoCard.dataset.itemInfoName;
        const infoKind=
          infoCard.dataset.itemInfoKind || "";

        itemInfoTimer=setTimeout(()=>{
          itemInfoTimer=null;
          itemInfoStart=null;
          itemInfoSuppressTapUntil=
            Date.now()+700;
          openItemInfo(infoName,infoKind);
        },550);

        return;
      }

      const itemEl=e.target.closest(".efrSlotItem");

      if(!itemEl)return;
      if(e.target.closest("button"))return;

      const index=Number(
        itemEl.dataset.gridItemIndex
      );

      const item=A()?.save?.stash?.[index];

      if(!item){
        return;
      }

      if(isWeapon(item)){
        weaponDetailLongPress=false;

        clearTimeout(weaponDetailTimer);

        weaponDetailTimer=setTimeout(()=>{
          weaponDetailLongPress=true;
          showWeaponDetail(index);
        },550);

        return;
      }

      if(isRarityDetailItem(item) || isMaterialDetailItem(item) || isValuableDetailItem(item)){
        itemDetailLongPress=false;

        clearTimeout(itemDetailTimer);

        itemDetailTimer=setTimeout(()=>{
          itemDetailLongPress=true;
          openItemDetail(
            item,
            {
              type:"stash",
              index
            }
          );
        },550);
      }
    });

    const clearDetailTimers=()=>{
      clearTimeout(weaponDetailTimer);
      clearTimeout(itemDetailTimer);
      clearTimeout(petDetailTimer);
      clearTimeout(itemInfoTimer);
      itemInfoTimer=null;
      itemInfoStart=null;
    };

    panel.addEventListener("pointerup",clearDetailTimers);

    panel.addEventListener("pointercancel",clearDetailTimers);

    panel.addEventListener("pointerleave",clearDetailTimers);

    // スクロール・ドラッグで指が動いたら長押しを取り消す
    // （一覧をスクロールしている最中に詳細が開かないように）。
    panel.addEventListener("pointermove",e=>{
      if(
        itemInfoStart &&
        e.pointerId===itemInfoStart.pointerId &&
        Math.hypot(
          e.clientX-itemInfoStart.x,
          e.clientY-itemInfoStart.y
        )>12
      ){
        clearTimeout(itemInfoTimer);
        itemInfoTimer=null;
        itemInfoStart=null;
      }
    });

    // スキルホイールのドラッグパン。セクターフォーカスで拡大すると
    // 端のノードが viewBox の外に出て見えなくなるため、ホイールを
    // ドラッグして見渡せるようにする。しきい値未満の動きは通常の
    // タップとして扱い、ドラッグだった場合だけ直後の pointerup /
    // click によるアクション発火を止める（window の capture で
    // パネル側の pointerup ハンドラより先に受ける）。
    // 2本指のときはピンチズーム：指の間の点の下にあるホイール座標を
    // 固定点として記録し、その点が指の間に留まるよう倍率とパンを
    // 解く。ピンチ中・ピンチ直後はパンと同じ仕組みでタップを抑止する。
    let wheelDrag=null;
    let wheelDragSuppressClickUntil=0;
    const wheelPointers=new Map();
    let wheelPinch=null;

    const applyWheelTransform=svg=>{
      const g=svg?.querySelector(".efrWheelPanGroup");
      if(!g)return;
      const t=wheelViewTransform();
      if(t)g.setAttribute("transform",t);
      else g.removeAttribute("transform");
    };

    panel.addEventListener("pointerdown",e=>{
      const svg=e.target.closest?.(".efrWheelSvg");
      if(!svg||e.button>0)return;
      wheelPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(wheelPointers.size===2){
        const pts=[...wheelPointers.values()];
        const rect=svg.getBoundingClientRect();
        const unit=rect.width>0?2600/rect.width:1;
        const midX=((pts[0].x+pts[1].x)/2-rect.left)*unit-1300;
        const midY=((pts[0].y+pts[1].y)/2-rect.top)*unit-1300;
        wheelPinch={
          startDist:Math.max(1,Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)),
          startZoom:wheelZoom,
          anchorX:(midX-wheelPanX)/wheelZoom,
          anchorY:(midY-wheelPanY)/wheelZoom,
          svg
        };
        if(wheelDrag)wheelDrag.moved=true;
        return;
      }
      if(wheelPointers.size!==1)return;
      wheelDrag={
        pointerId:e.pointerId,
        startX:e.clientX,
        startY:e.clientY,
        baseX:wheelPanX,
        baseY:wheelPanY,
        moved:false,
        svg
      };
    });

    window.addEventListener("pointermove",e=>{
      if(wheelPointers.has(e.pointerId)){
        wheelPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      }
      if(wheelPinch){
        if(!wheelPointers.has(e.pointerId))return;
        const pts=[...wheelPointers.values()];
        if(pts.length<2)return;
        const rect=wheelPinch.svg.getBoundingClientRect();
        const unit=rect.width>0?2600/rect.width:1;
        const dist=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
        wheelZoom=Math.max(
          WHEEL_ZOOM_MIN,
          Math.min(WHEEL_ZOOM_MAX,wheelPinch.startZoom*dist/wheelPinch.startDist)
        );
        const midX=((pts[0].x+pts[1].x)/2-rect.left)*unit-1300;
        const midY=((pts[0].y+pts[1].y)/2-rect.top)*unit-1300;
        const lim=wheelPanLimit();
        wheelPanX=Math.max(-lim,Math.min(lim,midX-wheelZoom*wheelPinch.anchorX));
        wheelPanY=Math.max(-lim,Math.min(lim,midY-wheelZoom*wheelPinch.anchorY));
        applyWheelTransform(wheelPinch.svg);
        return;
      }
      if(!wheelDrag||e.pointerId!==wheelDrag.pointerId)return;
      const rect=wheelDrag.svg.getBoundingClientRect();
      const unit=rect.width>0?2600/rect.width:1;
      const dx=(e.clientX-wheelDrag.startX)*unit;
      const dy=(e.clientY-wheelDrag.startY)*unit;
      if(!wheelDrag.moved&&Math.hypot(dx,dy)<40)return;
      wheelDrag.moved=true;
      const lim=wheelPanLimit();
      wheelPanX=Math.max(-lim,Math.min(lim,wheelDrag.baseX+dx));
      wheelPanY=Math.max(-lim,Math.min(lim,wheelDrag.baseY+dy));
      applyWheelTransform(wheelDrag.svg);
    });

    const endWheelDrag=e=>{
      const hadPointer=wheelPointers.delete(e.pointerId);
      if(wheelPinch&&hadPointer){
        const svg=wheelPinch.svg;
        wheelPinch=null;
        wheelDragSuppressClickUntil=Date.now()+600;
        e.stopPropagation();
        e.preventDefault();
        // 残った指はパンとして引き継ぐ（現在位置で再アンカーし、
        // 続きの動きで表示が飛ばないようにする。moved 扱いで
        // 指を離したときのタップ発火も抑止する）。
        if(wheelPointers.size===1){
          const [pid,pt]=[...wheelPointers.entries()][0];
          wheelDrag={
            pointerId:pid,
            startX:pt.x,
            startY:pt.y,
            baseX:wheelPanX,
            baseY:wheelPanY,
            moved:true,
            svg
          };
        }else{
          wheelDrag=null;
        }
        return;
      }
      if(!wheelDrag||e.pointerId!==wheelDrag.pointerId)return;
      const wasDrag=wheelDrag.moved;
      wheelDrag=null;
      if(wasDrag){
        wheelDragSuppressClickUntil=Date.now()+600;
        e.stopPropagation();
        e.preventDefault();
      }
    };

    window.addEventListener("pointerup",endWheelDrag,{capture:true});
    window.addEventListener("pointercancel",endWheelDrag,{capture:true});

    window.addEventListener("click",e=>{
      if(
        Date.now()<wheelDragSuppressClickUntil &&
        e.target.closest?.(".efrWheelSvg")
      ){
        wheelDragSuppressClickUntil=0;
        e.stopPropagation();
        e.preventDefault();
      }
    },{capture:true});

    const panelActivationGate=
      window.EFRItemUI.activationGate("panel");

    const handlePanelTapCore=e=>{
      if(weaponDetailLongPress){
        weaponDetailLongPress=false;
        return;
      }

      if(itemDetailLongPress){
        itemDetailLongPress=false;
        return;
      }

      if(petDetailLongPress){
        petDetailLongPress=false;
        return;
      }

      if(Date.now()<itemInfoSuppressTapUntil){
        itemInfoSuppressTapUntil=0;
        return;
      }

      // 動物ケージのタップ: 空きマス＝選択中ペットを移動、
      // 別のカード＝入れ替え、同じカード＝選択解除、
      // 何も選んでいなければ選択だけする。
      // （ハブ内の出撃準備パネルはロードアウト側が処理する。）
      if(
        tab==="pet" &&
        !e.target.closest("#efrLoadoutPanel")
      ){
        const cageSlotEl=
          e.target.closest(
            ".efrPetCageSlot"
          );

        if(
          cageSlotEl &&
          !cageSlotEl.classList.contains(
            "efrPetCageCard"
          )
        ){
          const slotIndex=
            Number(cageSlotEl.dataset.cageSlot);

          if(
            petCageSelPetId &&
            Number.isInteger(slotIndex)
          ){
            window.EFRPet?.moveAnimalToSlot?.(
              petCageSelPetId,
              slotIndex
            );
            petCageSelPetId=null;
            render();
          }

          return;
        }

        const cageCardEl=
          e.target.closest(
            ".efrPetCageCard[data-pet-id]"
          );

        if(cageCardEl){
          const petId=
            String(cageCardEl.dataset.petId||"");

          if(
            petCageSelPetId &&
            petCageSelPetId!==petId
          ){
            window.EFRPet?.swapAnimals?.(
              petCageSelPetId,
              petId
            );
            petCageSelPetId=null;
            render();
            return;
          }

          if(petCageSelPetId===petId){
            petCageSelPetId=null;
            render();
            return;
          }

          if(petId){
            petCageSelPetId=petId;
            render();
          }

          return;
        }
      }

      if(
        !e.target.closest("button:not(.efrSlotCell)")
      ){
        const itemEl=e.target.closest(".efrSlotItem");

        // ケース内アイテムの移動は出撃準備側の転送処理が担う。
        if(itemEl && itemEl.closest("[data-case-slot]")){
          return;
        }

        if(itemEl){
          const index=Number(
            itemEl.dataset.gridItemIndex
          );
          const stash=A()?.save?.stash||[];

          if(
            Number.isInteger(index) &&
            stash[index]
          ){
            // 選択中のアイテムをもう一度タップしたら選択解除
            // （2026-12-17 きりあ）。
            const wasSelected=
              storageGridSelIndex()===index;

            storageGridSelSet(
              wasSelected ? null : stash[index]
            );

            panel
              .querySelectorAll(".efrSlotItem")
              .forEach(el=>{
                el.classList.toggle(
                  "efrSelected",
                  !wasSelected &&
                    Number(el.dataset.gridItemIndex)===index
                );
              });
          }

          return;
        }

        const cell=e.target.closest(".efrSlotCell");

        const gridSelIndex=storageGridSelIndex();

        if(
          cell &&
          !cell.closest("[data-case-slot]") &&
          gridSelIndex!==null
        ){
          const a=A();

          const moved=
            window.EFRItemOps?.moveWithinGrid?.(
              a.save.stash||[],
              storageCapacity(),
              gridSelIndex,
              Number(cell.dataset.gridCellX),
              Number(cell.dataset.gridCellY)
            );

          if(moved){
            a.persist?.();
            storageGridSelSet(null);
            render();
            a.renderInventory?.();
          }

          return;
        }
      }

      const action=e.target.closest("[data-action]");
      if(!action)return;

      const type=action.dataset.action;
      const slot=action.dataset.slot;

      if(type.startsWith("relic")){
        window.EFRRelic?.handleAction?.(type,action.dataset.relicId);
        render();
        return;
      }

      if(type==="keyRegister"||type==="keyUnregister"){
        window.EFRKeyRegistry?.handleAction?.(type,action.dataset);
        render();
        return;
      }

      if(type==="museumExhibit"){
        window.EFRMuseum?.exhibit?.(action.dataset.name);
        render();
        return;
      }

      if(type.startsWith("museum")){
        window.EFRMuseum?.handleAction?.(type,Object.assign({},action.dataset,{_eventType:e.type}));
        render();
        return;
      }

      if(type==="weaponDetailClose"){
        closeWeaponDetail();
        return;
      }

      if(type==="itemDetailClose"){
        closeItemDetail();
        return;
      }

      if(handlePetDetailAction(action)){
        return;
      }

      if(type==="weaponStaffTab"){
        const staff=weaponDetailWeapon();

        if(staff?.magicStaff){
          weaponDetailStaffTab=
            action.dataset.tab==="edit" ? "edit" : "detail";
          renderWeaponDetail();
        }

        return;
      }

      if(type==="facilityPlace"){
        const key=String(action.dataset.key||"");
        tab="garden";
        window.EFRGarden?.selectFacility?.(key);
        render();
        return;
      }

      if(type==="facilityOpen"){
        const key=String(action.dataset.key||"");
        if(!facilityBuilt(key)){
          tab="garden";
          window.EFRGarden?.selectFacility?.(key);
          render();
          return;
        }
        if(key==="training"){
          window.EFRTraining?.open?.();
          return;
        }
        const targetTab=facilityTab(key);
        if(targetTab){
          tab=targetTab;
          render();
        }
        return;
      }

      if(type==="statusSection"){
        statusSection=action.dataset.section||"character";
        render();
        resetHubScroll();
        return;
      }

      if(type==="equipDetail"){
        const a=A();
        const item=a?.save?.equipment?.[slot];

        if(!item){
          return;
        }

        if(item.kind==="pet" && item.petId){
          const animal=
            (a.save?.animals||[]).find(
              x=>String(x?.id)===String(item.petId)
            );

          if(animal){
            openPetDetail(animal.id);
          }

          return;
        }

        if(isWeapon(item) || item.magicStaff){
          openWeaponDetail(
            item,
            {type:"equipment",slot}
          );
        }else if(
          item.kind==="armor" ||
          item.kind==="backpack"
        ){
          openItemDetail(
            item,
            {type:"equipment",slot}
          );
        }

        return;
      }

      if(type==="openTab"){
        const targetTab=action.dataset.tab;

        if(targetTab){
          tab=targetTab;
          render();
        }

        return;
      }

      if(type==="facilityUpgrade"){
        openFacilityUpgrade(action.dataset.key);
        return;
      }

      if(type==="gardenSelectFacility"){
        window.EFRGarden?.selectFacility?.(action.dataset.facilityKey);
        return;
      }

      if(type==="gardenFacilitySelect"){
        window.EFRGarden?.selectFacilityObject?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenSelectEmptyCell"){
        window.EFRGarden?.selectEmptyCell?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenPlaceFacility"){
        window.EFRGarden?.placeFacility?.(
          window.EFRGarden?.selectedFacilityKey,
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenMoveBlocked"){
        A()?.logMessage?.("移動先には既に設備があります。空きマスを選んでください");
        return;
      }

      if(type==="gardenOccupiedBlocked"){
        A()?.logMessage?.("そのマスは使用中です。施設を置くには空きマスを選んでください");
        return;
      }

      if(type==="gardenFacilityOpen"){
        const key=String(action.dataset.facilityKey||"");
        if(facilityBuilt(key)){
          if(key==="training"){window.EFRTraining?.open?.();return;}
          const targetTab=facilityTab(key);
          if(targetTab){tab=targetTab;render();resetHubScroll();}
        }else{
          tab="garden";
          window.EFRGarden?.selectFacility?.(key);
          render();
          resetHubScroll();
        }
        return;
      }

      if(type==="gardenFacilityUpgrade"){
        const key=String(action.dataset.facilityKey||"");
        if(facilityBuilt(key))openFacilityUpgrade(key);
        return;
      }

      if(type==="gardenFacilityMove"){
        window.EFRGarden?.startFacilityMove?.();
        return;
      }

      if(type==="gardenFacilityMoveCancel"){
        window.EFRGarden?.cancelFacilityMove?.();
        return;
      }

      if(type==="gardenMoveFacility"){
        window.EFRGarden?.moveSelectedFacility?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenFacilityRemoveRequest"){
        window.EFRGarden?.requestFacilityRemoval?.();
        return;
      }

      if(type==="gardenFacilityRemoveConfirm"){
        window.EFRGarden?.confirmFacilityRemoval?.();
        return;
      }

      if(type==="gardenFacilityRemoveCancel"){
        window.EFRGarden?.cancelFacilityRemoval?.();
        return;
      }

      if(type==="gardenFacilitySelectionCancel"||type==="gardenSelectionClear"){
        window.EFRGarden?.clearSelection?.();
        return;
      }

      if(type==="facilityUpgradeModalClose"){
        closeFacilityUpgrade();
        return;
      }

      if(type==="warehouseUpgrade"){
        // 倉庫容量の強化は施設モーダルからのみ（出撃準備・倉庫
        // タブには出さない）。実処理と再描画は EFRBaseCore 側。
        window.EFRBaseCore?.upgradeWarehouse?.();
        renderFacilityUpgradeModal();
        return;
      }

      if(type==="facilityUpgradeConfirm"){
        if(facilityUpgradeKey){
          const key=facilityUpgradeKey;
          const upgraded=upgradeFacility(key);

          if(upgraded){
            closeFacilityUpgrade();
            render();
          }else{
            renderFacilityUpgradeModal();
          }
        }
        return;
      }

      if(type==="training"){
        window.EFRTraining?.open?.();
      }

      if(type==="wishlistRecipe"){
        toggleWishlistRecipe(action.dataset.recipeId);
        return;
      }

      if(type==="wishlistUpgrade"){
        const row=action.closest(".efrWishlistTargetRow");
        const select=row?.querySelector("select");

        if(select){
          setWishlistUpgrade(
            action.dataset.slot,
            action.dataset.mode,
            Number(select.value||0)
          );
        }

        return;
      }

      if(type==="wishlistRemove"){
        removeWishlist(Number(action.dataset.index));
        return;
      }

      if(type==="craft"){
        X()?.craft?.(action.dataset.recipeId);
        return;
      }

      if(type==="selectCraftRecipe"){
        craftSelectedId=String(action.dataset.recipeId||"");
        render();
        return;
      }

      if(type==="craftQueueAdd"){
        const row=action.closest(".hubCraftDetail");
        const quantity=row?.querySelector("[data-craft-quantity]")?.value;
        window.EFRBaseCore?.enqueueCraft?.(
          action.dataset.recipeId,
          Number(quantity||1)
        );
        return;
      }

      if(type==="craftQueueProcess"){
        window.EFRBaseCore?.processCraftQueue?.();
        return;
      }

      if(type==="craftQueueCancel"){
        window.EFRBaseCore?.cancelCraftQueue?.(Number(action.dataset.queueIndex));
        return;
      }

      if(type==="toggleStorageSaleProtection"){
        toggleStorageSaleProtection(
          action.dataset.sellType,
          Number(action.dataset.index),
          action.dataset.petId
        );
        return;
      }

      if(type.startsWith("market")){
        if(window.EFRMarket?.handleAction?.(action))return;
      }

      if(type==="setShopMode"){
        const nextMode=String(action.dataset.mode||"");
        if(nextMode==="buy"||nextMode==="sell"){
          shopMode=nextMode;
          shopCategory="all";
          render();
        }
        return;
      }

      if(type==="setShopCategory"){
        shopCategory=String(action.dataset.category||"all");
        render();
        return;
      }

      if(type==="craftToggleCraftable"){
        craftOnlyCraftable=!craftOnlyCraftable;
        render();
        return;
      }

      if(type==="craftToggleMenu"){
        craftMenuCollapsed=!craftMenuCollapsed;
        render();
        return;
      }

      if(type==="setCraftFacility"){
        craftFacility=String(action.dataset.facility||"");
        craftSelectedId="";
        craftGridScroll=0;
        render();
        return;
      }

      if(type==="setShopStore"){
        shopStore=String(action.dataset.store||"雑貨屋");
        shopCategory="all";
        render();
        return;
      }

      if(type==="purchaseShopProduct"){
        window.EFRBaseCore?.purchaseShopProduct?.(
          action.dataset.productId
        );
        return;
      }

      if(type==="sellShopTarget"){
        const targetKey=String(action.dataset.targetKey||"");
        const target=storageSellTargets().find(entry=>entry.key===targetKey);
        if(!target||target.protected){
          A()?.logMessage?.(target?.protected?"このアイテムは売却保護中です":"売却対象が見つかりません");
          render();
          return;
        }

        const result=target.source==="stash"
          ? {success:sellStashItem(target.index)}
          : window.EFRBaseCore?.sellSelectedStorageItems?.([{
              source:target.source,
              index:target.index,
              petId:target.petId,
              keyType:target.item?.keyType
            }]);
        if(!result?.success){
          A()?.logMessage?.("売却対象に変更があったため売却できませんでした");
          render();
        }
        return;
      }

      if(type==="research"){
        X()?.research?.(action.dataset.recipeId);
      }

      if(type==="useBlueprint"){
        X()?.useBlueprint?.(Number(action.dataset.index));
      }

      if(type==="useStashConsumable"){
        A()?.useStashConsumable?.(Number(action.dataset.index));
      }

      if(type==="weaponPartPreview"){
        weaponDetailPartIndex=
          Number(action.dataset.index);

        renderWeaponDetail();
        return;
      }

      if(type==="weaponPartCancelPreview"){
        weaponDetailPartIndex=null;
        renderWeaponDetail();
        return;
      }

      if(type==="weaponPartEquip"){
        equipWeaponPart(
          Number(action.dataset.index)
        );
        return;
      }

      if(type==="weaponPartRemove"){
        removeWeaponPart(
          action.dataset.slot
        );
        return;
      }

      if(type==="dismantleEquipment"){
        const index=Number(action.dataset.index);
        const item=A()?.save?.stash?.[index];
        if(item&&X()?.isDismantleTarget?.(item)){
          const blockReason=X()?.dismantleBlockReason?.(item)||"";
          if(blockReason){
            A()?.logMessage?.("分解できません: "+blockReason);
            return;
          }
          const yieldText=X()?.dismantleYieldText?.(item)||"素材";
          window.EFRConfirm("分解しますか？","「"+itemName(item)+"」を分解して、"+yieldText+"を回収します。\nこの操作は元に戻せません。","分解する").then(ok=>{
            if(ok)X()?.dismantleStashEquipment?.(index);
          });
        }
        return;
      }

      if(type==="repair"){
        const infoBefore=X()?.repairInfo?.(slot);
        const repaired=X()?.repair?.(slot);

        // 結果はハブ内に出す（logMessage の表示先はハブの裏で
        // 見えないため、押しても無反応に見えていた）。
        if(repaired){
          showHubNotice("修理しました");
        }else if(infoBefore?.reason){
          showHubNotice(infoBefore.reason);
        }

        // 詳細モーダルから修理した場合は、開いているモーダルの
        // 耐久表示と出撃準備の装備枠をその場で更新する。
        if(repaired){
          if(
            weaponDetailSource?.type==="equipment" &&
            weaponDetailSource.slot===slot
          ){
            renderWeaponDetail();
          }

          if(
            itemDetailSource?.type==="equipment" &&
            itemDetailSource.slot===slot
          ){
            renderItemDetail();
          }

          window.EFRLoadout?.render?.();
        }
      }

      if(type==="equipmentLevel"){
        if(action.dataset.kind==="armor"){
          X()?.upgradeArmorLevel?.(slot);
        }else{
          X()?.upgradeWeaponLevel?.(slot);
        }
      }

      if(type==="equipmentRarity"){
        if(action.dataset.kind==="armor"){
          X()?.upgradeArmorRarity?.(slot);
        }else if(action.dataset.kind==="backpack"){
          X()?.upgradeBackpackRarity?.(slot);
        }else{
          X()?.upgradeWeaponRarity?.(slot);
        }
      }

      if(type==="coreInfusion"){
        X()?.infuseEquipmentCore?.(slot,action.dataset.core);
      }

      if(type==="weaponPartRarity"){
        X()?.upgradeWeaponPartRarity?.(
          "stash",
          Number(action.dataset.index)
        );
      }

      if(type==="skill"){
        A()?.spendCharacterSkill?.(
          action.dataset.key
        );
      }

      if(type==="wheelJob"){
        wheelJobId=action.dataset.job||wheelJobId;
        wheelNodeId=null;
        wheelFocusSector=null;
        wheelPanX=0;
        wheelPanY=0;
        wheelZoom=1;
        render();
        return;
      }

      if(type==="wheelNode"){
        wheelNodeId=action.dataset.node||null;
        render();
        return;
      }

      if(type==="wheelTake"){
        if(A()?.takeJobNode?.(wheelJobId,action.dataset.node)){
          wheelNodeId=action.dataset.node||null;
        }
        render();
        return;
      }

      if(type==="wheelSector"){
        const s=action.dataset.sector||null;
        if(wheelFocusSector===s){
          wheelFocusSector=null;
          wheelPanX=0;
          wheelPanY=0;
          wheelZoom=1;
        }else{
          wheelFocusSector=s;
          const def=A()?.JOB_WHEELS?.[wheelJobId];
          const ns=(def?.nodes||[]).filter(n=>n.sector===s);
          if(ns.length){
            const cx=ns.reduce((sum,n)=>sum+(Number(n.x)||0),0)/ns.length;
            const cy=ns.reduce((sum,n)=>sum+(Number(n.y)||0),0)/ns.length;
            wheelZoom=2.6;
            wheelPanX=-wheelZoom*cx;
            wheelPanY=-wheelZoom*cy;
          }
        }
        render();
        return;
      }

      if(type==="wheelZoomIn"||type==="wheelZoomOut"){
        const ratio=type==="wheelZoomIn"?1.4:1/1.4;
        const next=Math.max(WHEEL_ZOOM_MIN,Math.min(WHEEL_ZOOM_MAX,wheelZoom*ratio));
        const applied=next/wheelZoom;
        wheelZoom=next;
        wheelPanX*=applied;
        wheelPanY*=applied;
        render();
        return;
      }

      if(type==="wheelZoomReset"){
        wheelFocusSector=null;
        wheelPanX=0;
        wheelPanY=0;
        wheelZoom=1;
        render();
        return;
      }

      if(type==="wheelRespec"){
        const a=A();
        const jobId=wheelJobId;
        const cost=a?.respecCostForJob?.(jobId)||0;
        window.EFRConfirm(
          "振り直しますか？",
          (WHEEL_JOB_NAMES[jobId]||jobId)+"のホイールを全てリセットし、ポイントを全額返還します。\nコスト："+cost+"G",
          "振り直す"
        ).then(ok=>{
          if(ok){
            a?.respecJobWheel?.(jobId);
            wheelNodeId=null;
          }
          render();
        });
        return;
      }

      if(type==="petType"){
        window.EFRPet?.setType?.(action.dataset.key);
      }

      if(type==="petSkill"){
        window.EFRPet?.spendSkill?.(action.dataset.key);
      }

      if(type==="gardenSelect"){
        window.EFRGarden?.select?.(
          action.dataset.gardenType
        );
        return;
      }

      if(type==="gardenPlace"){
        window.EFRGarden?.place?.(
          action.dataset.gardenType ||
            window.EFRGarden?.selectedType,
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenRemove"){
        window.EFRGarden?.remove?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenFieldSelect"){
        window.EFRGarden?.selectField?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenFarmMachineSelect"){
        window.EFRGarden?.selectFarmMachine?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenFarmMachineStart"){
        window.EFRGarden?.startFarmMachine?.(
          action.dataset.machineId,
          action.dataset.machineInput
        );
        return;
      }

      if(type==="gardenFarmMachineCollect"){
        window.EFRGarden?.collectFarmMachine?.(action.dataset.machineId);
        return;
      }

      if(type==="gardenGreenhouseSelect"){
        window.EFRGarden?.selectGreenhouse?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenBreedStart"){
        window.EFRGarden?.startBreeding?.(action.dataset.crop);
        return;
      }

      if(type==="gardenCrossBreedStart"){
        window.EFRGarden?.startCrossBreeding?.(action.dataset.cross);
        return;
      }

      if(type==="gardenBreedCollect"){
        window.EFRGarden?.collectBreeding?.();
        return;
      }

      if(type==="gardenTreeSelect"){
        window.EFRGarden?.selectTree?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenObjectSelect"){
        window.EFRGarden?.selectObject?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenPondSelect"){
        window.EFRGarden?.selectPond?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenPondFish"){
        window.EFRGarden?.pondFishAction?.();
        return;
      }

      if(type==="gardenFruitTreeSelect"){
        window.EFRGarden?.selectFruitTree?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenFruitTreeHarvest"){
        window.EFRGarden?.harvestFruitTree?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenSelectSeed"){
        window.EFRGarden?.selectSeed?.(action.dataset.gardenSeed);
        return;
      }

      if(type==="gardenSelectFertilizer"){
        window.EFRGarden?.selectFertilizer?.(action.dataset.fertilizer);
        return;
      }

      if(type==="gardenPlantSeed"){
        window.EFRGarden?.plantSeed?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenWater"){
        window.EFRGarden?.waterField?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenWaterAll"){
        window.EFRGarden?.waterAll?.();
        return;
      }

      if(type==="petWorkAssign"){
        window.EFRPetWork?.assign?.(
          action.dataset.petId,
          action.dataset.job||null
        );
        render();
        return;
      }

      if(type==="petWorkAwaken"){
        window.EFRPetWork?.awaken?.(
          action.dataset.petId,
          action.dataset.job||null
        );
        render();
        return;
      }

      if(type==="gardenSleep"){
        window.EFRGarden?.sleep?.();
        return;
      }

      if(type==="gardenClearWiltedCrop"){
        window.EFRGarden?.clearWiltedCrop?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenHarvest"){
        window.EFRGarden?.harvest?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="gardenTreeHarvest"){
        window.EFRGarden?.harvestTree?.(
          Number(action.dataset.gardenX),
          Number(action.dataset.gardenY)
        );
        return;
      }

      if(type==="exportSave"){
        try{
          const raw=localStorage.getItem(A()?.saveKey||"efr-save")||"{}";
          const text=buildSaveExport(raw,new Date().toISOString());
          const blob=new Blob([text],{type:"application/json"});
          const url=URL.createObjectURL(blob);
          const d=new Date();
          const pad=n=>String(n).padStart(2,"0");
          const aEl=document.createElement("a");
          aEl.href=url;
          aEl.download="efr-save-"+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+"-"+pad(d.getHours())+pad(d.getMinutes())+".json";
          document.body.appendChild(aEl);
          aEl.click();
          aEl.remove();
          setTimeout(()=>URL.revokeObjectURL(url),4000);
          A()?.logMessage?.("セーブを書き出しました");
        }catch{
          window.alert("セーブの書き出しに失敗しました。");
        }
        return;
      }

      if(type==="exportLog"){
        try{
          let entries=[];
          try{
            const parsed=JSON.parse(localStorage.getItem("efrDetailLog")||"[]");
            if(Array.isArray(parsed)) entries=parsed;
          }catch{ entries=[]; }
          if(!entries.length){
            window.alert("ログがまだありません。FPSボタンをONにして遊ぶと記録されます。");
            return;
          }
          const text=JSON.stringify({
            app:"Escape-From-RPG",
            kind:"play-log",
            version:1,
            exportedAt:new Date().toISOString(),
            entries
          },null,2);
          const blob=new Blob([text],{type:"application/json"});
          const url=URL.createObjectURL(blob);
          const d=new Date();
          const pad=n=>String(n).padStart(2,"0");
          const aEl=document.createElement("a");
          aEl.href=url;
          aEl.download="efr-log-"+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+"-"+pad(d.getHours())+pad(d.getMinutes())+".json";
          document.body.appendChild(aEl);
          aEl.click();
          aEl.remove();
          setTimeout(()=>URL.revokeObjectURL(url),4000);
          A()?.logMessage?.("ログを書き出しました");
        }catch{
          window.alert("ログの書き出しに失敗しました。");
        }
        return;
      }

      if(type==="importSave"){
        const input=document.createElement("input");
        input.type="file";
        input.accept="application/json,.json";
        input.addEventListener("change",()=>{
          const file=input.files&&input.files[0];
          if(!file)return;
          file.text().then(async text=>{
            const imported=parseSaveImport(text);
            if(!imported){
              window.alert("セーブファイルを読み込めませんでした。書き出したファイルを選んでください。");
              return;
            }
            if(!(await window.EFRConfirm("上書きしますか？","現在のセーブを、読み込んだ内容で上書きします。\n\nこの操作は元に戻せません。","読み込む")))return;
            try{
              localStorage.setItem(A()?.saveKey||"efr-save",JSON.stringify(imported));
            }catch{
              window.alert("セーブの保存に失敗しました。");
              return;
            }
            window.location.reload();
          }).catch(()=>{
            window.alert("セーブファイルを読み込めませんでした。");
          });
        });
        input.click();
        return;
      }

      if(type==="gardenUpgrade"){
        window.EFRGarden?.upgrade?.();
        return;
      }

      if(type==="resetSave"){
        window.EFRConfirm(
          "本当に消しますか？",
          "セーブデータを初期状態へリセットします。\n\n"+
          "キャラクター、倉庫、装備、拠点、研究などの進行状況は失われます。\n"+
          "この操作は元に戻せません。",
          "リセットする"
        ).then(ok=>{
          if(!ok)return;
          A()?.resetSaveData?.();
          tab="character";
        });
        return;
      }

      if(type==="removeLegacySave"){
        window.EFRConfirm(
          "旧データを削除しますか？",
          "現行データは残したまま、旧形式の不要データだけを削除します。",
          "削除する"
        ).then(ok=>{
          if(!ok)return;
          const removed=A()?.removeLegacySaveData?.()||0;

          A()?.logMessage?.(
            removed>0
              ? "旧データを"+removed+"件整理しました"
              : "削除対象の旧データはありません"
          );

          tab="character";
          render();
          A()?.renderInventory?.();
        });
        return;
      }

      render();
      A()?.renderInventory?.();
    };

    const handlePanelTap=e=>{
      const run=window.EFRErrorHandler?.run;

      if(run){
        return run(
          "拠点管理操作",
          ()=>handlePanelTapCore(e),
          {
            phase:"拠点管理UI",
            file:"efr_hub.js",
            screen:"拠点管理画面"
          }
        );
      }

      return handlePanelTapCore(e);
    };

    // ハブ側グリッドのドラッグ（共通エンジン）。
    // 出撃準備パネル内蔵時はロードアウト側エンジンが担うため、
    // ここはハブ固有の2面だけを持つ:
    //   - ペットタブの動物ケージ（移動／入れ替え）
    //   - 倉庫フォールバックグリッド（ロードアウト mount が
    //     無い時だけ出る倉庫内の移動）
    // 落下の実処理はタップ側と同じ関数へ委譲する。
    const hubDragEngine=
      window.EFRItemUI?.createDragEngine?.({
        root:panel,
        capturePointer:true,
        suppressOn:"active",
        retargetOnUp:true,
        sourceAt:target=>{
          if(
            !target?.closest ||
            target.closest("button") ||
            target.closest(
              "#efrLoadoutPanel.efrLoadoutInline"
            )
          ){
            return null;
          }

          if(tab==="pet"){
            const card=
              target.closest(
                ".efrPetCageCard[data-pet-id]"
              );

            if(!card || !panel.contains(card)){
              return null;
            }

            return {
              element:card,
              surface:"hubCage",
              petId:String(card.dataset.petId||"")
            };
          }

          if(tab==="storage"){
            const itemEl=
              target.closest(".efrSlotItem");

            if(
              !itemEl ||
              !panel.contains(itemEl) ||
              itemEl.closest("[data-case-slot]")
            ){
              return null;
            }

            const index=
              Number(itemEl.dataset.gridItemIndex);
            const item=A()?.save?.stash?.[index];

            return item
              ? {
                  element:itemEl,
                  surface:"hubStash",
                  index,
                  item
                }
              : null;
          }

          return null;
        },
        targetAt:(x,y,source)=>{
          const el=
            document.elementFromPoint?.(x,y);

          if(!el?.closest){
            return null;
          }

          if(source.surface==="hubCage"){
            const card=
              el.closest(
                ".efrPetCageCard[data-pet-id]"
              );

            if(card && panel.contains(card)){
              return {
                element:card,
                cagePetId:
                  String(card.dataset.petId||""),
                cageSlot:
                  Number(card.dataset.cageSlot)
              };
            }

            const slot=
              el.closest(".efrPetCageSlot");

            if(slot && panel.contains(slot)){
              return {
                element:slot,
                cageSlot:
                  Number(slot.dataset.cageSlot)
              };
            }

            return null;
          }

          const cell=el.closest(".efrSlotCell");

          if(
            cell &&
            panel.contains(cell) &&
            !cell.closest("[data-case-slot]") &&
            !cell.closest("#efrLoadoutPanel")
          ){
            return {element:cell,cell};
          }

          return null;
        },
        onBegin:state=>{
          // 長押し詳細とは競合させない。
          clearTimeout(petDetailTimer);
          petDetailTimer=null;
          petDetailLongPress=false;
          clearTimeout(weaponDetailTimer);
          weaponDetailTimer=null;
          weaponDetailLongPress=false;
          clearTimeout(itemDetailTimer);
          itemDetailTimer=null;
          itemDetailLongPress=false;

          const source=state.source;

          if(source.surface==="hubCage"){
            petCageSelPetId=source.petId;
          }else{
            storageGridSelSet(source.item);
          }

          panel
            .querySelectorAll(
              ".efrPetCageCard,.efrSlotItem"
            )
            .forEach(el=>{
              el.classList.remove("efrSelected");
            });

          state.source.element.classList.add(
            "efrSelected"
          );
        },
        drop:(source,target)=>{
          if(!target){
            return;
          }

          if(source.surface==="hubCage"){
            let done=false;

            if(
              target.cagePetId &&
              target.cagePetId!==source.petId
            ){
              done=
                window.EFRPet?.swapAnimals?.(
                  source.petId,
                  target.cagePetId
                );
            }else if(
              Number.isInteger(target.cageSlot)
            ){
              done=
                window.EFRPet?.moveAnimalToSlot?.(
                  source.petId,
                  target.cageSlot
                );
            }

            if(done){
              petCageSelPetId=null;
              render();
            }

            return;
          }

          const a=A();
          const index=storageGridSelIndex();

          if(!a || index===null){
            return;
          }

          const moved=
            window.EFRItemOps?.moveWithinGrid?.(
              a.save.stash||[],
              storageCapacity(),
              index,
              Number(target.cell.dataset.gridCellX),
              Number(target.cell.dataset.gridCellY)
            );

          if(moved){
            a.persist?.();
            storageGridSelSet(null);
            render();
            a.renderInventory?.();
          }
        }
      });

    panel.addEventListener(
      "pointerup",
      event=>{
        if(
          event.target.closest("#efrLoadoutPanel.efrLoadoutInline") &&
          !event.target.closest("#loadoutStash [data-action]")
        )return;
        // ドラッグ直後の pointerup／click はタップとして
        // 処理しない（落下先で選択・移動を再演しない）。
        if(hubDragEngine?.suppressActive()){
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        panelActivationGate.stamp();
        event.preventDefault();
        handlePanelTap(event);
      },
      {passive:false}
    );

    panel.addEventListener(
      "click",
      event=>{
        if(
          event.target.closest("#efrLoadoutPanel.efrLoadoutInline") &&
          !event.target.closest("#loadoutStash [data-action]")
        )return;
        if(hubDragEngine?.suppressActive()){
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        if(!panelActivationGate.check("click")){
          return;
        }

        handlePanelTap(event);
      }
    );
  }

  function renderBase(){
    const a=A();
    const base=ensureBase();
    if(!a||!base)return "";

    const facilityCount=Object.values(facilities()).filter(f=>!f.always).length;
    const gardenSize=window.EFRGarden?.sizeLabel?.()||"6 × 4";

    return `
      <div class="hubFacilityDashboard">
        <section class="hubSection hubFacilitySection">
          <div class="hubDashboardSectionHead">
            <div>
              <h3>運用施設</h3>
            </div>
            <span>拠点Lv.${Number(base.level||1)}・施設${facilityCount}件</span>
          </div>
          <div class="facilityGrid hubFacilityHomeGrid">
            ${renderFacilities()}
          </div>
        </section>

        <section class="hubSection hubGardenSection">
          <div class="hubDashboardSectionHead">
            <div>
              <h3>拠点の配置</h3>
            </div>
            <span>${gardenSize}</span>
          </div>
          <article class="hubFacilityCard hubGardenCard">
            <div class="hubFacilityActions">
              <button type="button" class="hubPrimary" data-action="openTab" data-tab="garden">配置を編集</button>
            </div>
          </article>
        </section>
      </div>
    `;
  }

  function renderStorage(){
    if(!facilityBuilt("storage"))return renderFacilityUnavailable("storage");
    const a=A();
    const stash=Array.isArray(a?.save?.stash)?a.save.stash:[];
    const capacity=storageCapacity();
    if(window.EFRLoadout?.mountInline){
      return `
        <div class="hubSection efrStorageWorkspace">
          <div id="efrLoadoutMount" class="efrLoadoutMount"></div>
        </div>
      `;
    }

    if(!window.EFRGrid){
      return `
        <div class="hubSection">
          <h3>倉庫内容</h3>
          <div class="hubStorage">
            ${stash.map((item,index)=>{
              return `
                <div class="hubItem">
                  <div>
                    <strong>${esc(itemName(item))}</strong>
                    <small>${esc(kindName(item))} / ${item?.slots||1}スロット</small>
                  </div>
                  ${item?.kind==="blueprint"
                      ? `<button data-action="useBlueprint" data-index="${index}">使用</button>`
                      : A()?.isFoodDrinkConsumable?.(item)
                        ? `<button data-action="useStashConsumable" data-index="${index}">使用</button>`
                        : `<span>${item?.amount ? "×"+item.amount : ""}</span>`
                  }
                </div>
              `;
            }).join("")||""}
          </div>
        </div>
      `;
    }

    const grid=window.EFRGrid.render(
      stash,
      capacity,
      (item,index)=>{
        return `
          <div class="efrSlotItemBody">
            ${window.EFRItemUI.cellCore(item,{charges:false})}
            ${item?.kind==="blueprint"
                ? `<button data-action="useBlueprint" data-index="${index}">使用</button>`
                : A()?.isFoodDrinkConsumable?.(item)
                  ? `<button data-action="useStashConsumable" data-index="${index}">使用</button>`
                  : ""
            }
          </div>
        `;
      }
    );

    if(grid.changed){
      a.persist?.();
    }

    return `
      <div class="hubSection">
        <div class="efrStorageHeader">
          <div>
            <h3>倉庫</h3>
            <p>使用 ${grid.used} / ${capacity} マス</p>
          </div>
          <strong>マス式倉庫</strong>
        </div>
        ${grid.html}
      </div>
    `;
  }

  // セーブの書き出し/読み込み。ゲーム全体の状態は localStorage の
  // "efr-save" 1キーに集約されているため、その中身を丸ごと扱う。
  function buildSaveExport(raw, exportedAt){
    let parsed=null;
    try{ parsed=JSON.parse(raw||"{}"); }catch{ parsed=null; }
    if(!parsed || typeof parsed!=="object" || Array.isArray(parsed)) parsed={};
    return JSON.stringify({
      app:"Escape-From-RPG",
      kind:"save-export",
      version:1,
      exportedAt:String(exportedAt||""),
      save:parsed
    },null,2);
  }

  function parseSaveImport(text){
    let obj=null;
    try{ obj=JSON.parse(String(text||"")); }catch{ return null; }
    if(!obj || typeof obj!=="object" || Array.isArray(obj)) return null;
    const save=(
      obj.app==="Escape-From-RPG" &&
      obj.save && typeof obj.save==="object" && !Array.isArray(obj.save)
    ) ? obj.save : obj;
    if(!("equipment" in save) && !("player" in save) && !("stash" in save)) return null;
    return save;
  }

  function renderCharacter(){
    const a=A();
    const p=a?.player||{};
    const sp=a?.save?.player||{};

    const nextXp=
      a?.playerXpToNextLevel
        ? a.playerXpToNextLevel(sp.level||1)
        : Math.max(1,sp.level||1)<30
          ? 50+(Math.max(1,(sp.level||1))-1)*50
          : 1500;

    const classNames={
      melee:"戦士",
      gunner:"銃士",
      rogue:"盗賊",
      mage:"魔術師",
      support:"支援",
      alchemist:"錬金術師",
      trainer:"ペット好き",
      farmer:"農家",
      fisher:"釣り人",
      cook:"料理人"
    };

    const classId=sp.classId||"melee";

    const statusTabs=[["character","キャラ"],["equipment","装備"],["skill","スキル"],["pet","ペット"],["save","セーブ"],["help","ヘルプ"]];

    return `
      <nav class="efrStatusTabs" aria-label="ステータスメニュー">
        ${statusTabs.map(([key,label])=>`<button type="button" data-action="statusSection" data-section="${key}" class="${statusSection===key?"active":""}" aria-pressed="${statusSection===key}">${label}</button>`).join("")}
      </nav>

      <div class="efrStatusPanel ${statusSection==="character"?"active":""}">
      <div class="hubSection">
        <h3>キャラクター</h3>

        <div class="hubCards">
          <div class="hubCard">
            <strong>レベル</strong>
            <b>Lv.${sp.level||1}</b>
            <small>XP ${sp.xp||0} / ${nextXp}</small>
            <span class="efrXpBar"><i style="width:${Math.max(0,Math.min(100,((Number(sp.xp)||0)/Math.max(1,nextXp))*100)).toFixed(1)}%"></i></span>
          </div>

          <div class="hubCard">
            <strong>スキルポイント</strong>
            <b>${sp.skillPoints||0}</b>
            
          </div>

          <div class="hubCard">
            <strong>クラス</strong>
            <b>${esc(classNames[classId]||classId)}</b>
            
          </div>

          <div class="hubCard">
            <strong>HP</strong>
            <b>${p.hp??100}/${p.maxHp??100}</b>
            
          </div>

          <div class="hubCard">
            <strong>MP</strong>
            <b>${p.mp??100}/${p.maxMP??100}</b>
            
          </div>
        </div>
        <p class="efrStatusRecord">脱出回数 ${a?.save?.escapes||0}回</p>
      </div>
      </div>

      <div class="efrStatusPanel ${statusSection==="equipment"?"active":""}">
      <div class="hubSection">
        <h3>装備</h3>
        ${(()=>{
          const eq=a?.save?.equipment||{};
          const defense=
            a?.equippedArmor?.()?.reduction ??
            window.EFRSpecTables.ARMOR_SLOTS.reduce(
              (total,key)=>total+Number(eq[key]?.reduction||0),
              0
            );
          const weight=
            Object.values(eq).reduce(
              (total,item)=>
                total+
                (item
                  ? Number(a?.itemWeight?.(item) ?? item.weight ?? 0)
                  : 0),
              0
            );
          const attackOf=item=>
            item && (isWeapon(item) || item.magicStaff)
              ? Math.round(weaponStats(item).damage)
              : null;
          const w1=attackOf(eq.weapon1);
          const w2=attackOf(eq.weapon2);
          return `
        <div class="efrStatusTotals">
          <span>防御 <b>${Number(defense||0)}</b></span>
          <span>装備重量 <b>${weight.toFixed(1)}kg</b></span>
          <span>武器1 攻 <b>${w1===null?"—":w1}</b></span>
          <span>武器2 攻 <b>${w2===null?"—":w2}</b></span>
        </div>`;
        })()}
        <div class="efrStatusEquipGrid">
          ${[["weapon1","武器1"],["weapon2","武器2"],["head","頭"],["chest","胴"],["legs","脚"],["backpack","バッグ"]].map(([slot,label])=>{
            const item=a?.save?.equipment?.[slot];
            if(!item){
              return `
              <div class="efrStatusEquipCard">
                <span>${label}</span>
                <strong></strong>
              </div>
              `;
            }
            let meta="";
            if(isWeapon(item) || item.magicStaff){
              meta=`Lv.${Number(item.weaponLevel||1)} / ${esc(a.weaponRarityName?.(item.rarity||1)||"コモン")} / 攻 ${Math.round(weaponStats(item).damage)}`;
            }else if(item.kind==="armor"){
              meta=`Lv.${Number(item.armorLevel||1)} / ${esc(a.armorRarityName?.(item.rarity||1)||"コモン")} / 軽減 ${Number(item.reduction||0)}`;
            }else if(item.kind==="backpack"){
              meta=`${esc(a.backpackRarityName?.(item.rarity||1)||"コモン")} / 容量 ${Number(item.capacity||item.baseCapacity||0)}`;
            }else if(item.kind==="pet"){
              meta="ペット";
            }
            return `
              <div class="efrStatusEquipCard efrStatusEquipCardFilled" data-action="equipDetail" data-slot="${slot}" role="button" tabindex="0">
                <div class="efrStatusEquipHead">
                  <span class="efrStatusEquipIcon">${window.EFRItemIcons?.markup?.(item,true)||""}</span>
                  <span>${label}</span>
                </div>
                <strong>${esc(itemName(item))}</strong>
                ${meta?`<small class="efrStatusEquipMeta">${meta}</small>`:""}
                ${item?.maxDurability?`<small>耐久 ${Math.max(0,Math.round(Number(item.durability)||0))} / ${item.maxDurability}</small>`:""}
              </div>
            `;
          }).join("")}
        </div>
        <button type="button" class="hubPrimary" data-open-loadout>出撃準備で変更</button>
      </div>
      </div>

      <div class="efrStatusPanel ${statusSection==="skill"?"active":""}">${renderSkill()}</div>

      <div class="efrStatusPanel ${statusSection==="pet"?"active":""}">${renderPet()}</div>

      <div class="efrStatusPanel ${statusSection==="save"?"active":""}">
      <div class="hubSection efrSaveManagement">
        <h3>セーブ管理</h3>

        <div class="efrSaveManagementCard">
          <strong>データを管理</strong>
          <p>
            旧データの削除は、現在のゲームデータを残したまま、
            移行済みの不要な旧形式だけを整理します。
          </p>

          <div class="efrSaveManagementActions">
            <button
              type="button"
              data-action="exportSave"
            >
              セーブを書き出す
            </button>

            <button
              type="button"
              data-action="exportLog"
            >
              ログを書き出す
            </button>

            <button
              type="button"
              data-action="importSave"
            >
              セーブを読み込む
            </button>

            <button
              type="button"
              data-action="resetSave"
              class="efrDangerButton"
            >
              セーブをリセット
            </button>

            <button
              type="button"
              data-action="removeLegacySave"
              class="efrLegacyButton"
            >
              旧データを削除
            </button>
          </div>
        </div>
      </div>
      </div>
      <div class="efrStatusPanel ${statusSection==="help"?"active":""}">
      <div class="hubSection">
        <h3>ヘルプ</h3>
        <h4>拠点グリッド</h4>
        <p>空きマスをタップすると建設画面が出ます。建物・畑・木をタップすると詳細を表示します。</p>
        <p>凡例：■収穫・完成可　■加工中　■枯死。マス下のバーは成長度、点は施設Lvです。</p>
        <h4>畑</h4>
        <p>種と肥料を選んで植えます。作物は水やり済みの日だけ成長します（1日1回まで水やり可）。成熟したら収穫します。</p>
        <p>季節が合わなくなると作物は枯れます。枯れた作物は片付けてから植え直してください。</p>
        <h4>木・果樹</h4>
        <p>木は植えてから3日で伐採でき、木材×3を回収します。果樹は約28日で成熟し、果実は最大7個まで実ります。果樹は水やり・肥料不要で、季節外でも枯れません。</p>
        <h4>温室・品種改良</h4>
        <p>同種の種か収穫物を2つ交配すると、特性を持つ品種種子が得られます（3日）。異種交配では新作物が生まれます（4日）。野生で採取した原種を親にすると突然変異が起きやすくなります。品種改良は農家だけの仕事です。</p>
        <h4>農機</h4>
        <p>入力素材を1個消費して加工を開始します。処理は日が進むと進み、完成品を回収するまで次の素材は投入できません。</p>
        <h4>農家</h4>
        <p>農具を武器に戦い、採取・栽培・品種改良に特化したクラスです。品種改良（交配）は農家だけができます。</p>
        <h4>釣り人</h4>
        <p>釣りに特化したクラスです。アタリが早く、猶予が長く、素の魚が釣れたとき1回だけ振り直します。釣り竿は初期装備でもらえます。</p>
        <h4>料理人</h4>
        <p>料理に特化したクラスです。調理台での素材コストが1割引きになり、作った料理の回復量・満腹回復が上がります。包丁は初期装備でもらえます。</p>
        <h4>釣り</h4>
        <p>釣り竿（工作台で作成）を持って、川や池のそばで「🎣 釣りをする」を押します。アタリ（！）が出たらすぐにタップして釣り上げます。</p>
        <p>餌がなくても釣れますが、コイやフナなどのありふれた魚しか釣れず、アタリまで少し時間がかかります。練り餌（小麦粉から作成）やミミズ（木材から作成）を使うとアタリが早く、レアな魚も釣れやすくなります。川ではコイ・アユ・ヤマメ・ウナギ・ニジマス、池ではフナ・ブラックバス・ナマズが釣れます。黄金魚はどこでもごくまれに釣れます。レアな魚がかかると「！！ 大物のアタリだ！」と分かります。拠点の池でも釣れます。釣った魚は料理の材料になります。</p>
        <h4>時間・季節</h4>
        <p>時間は拠点でも探索中でも流れます。夜にベッドで寝ると朝まで進み、畑や製作もその分進みます。季節ごとに育つ作物が変わるので、切り替わり前の収穫を忘れずに。</p>
        <h4>防具と貫通</h4>
        <p>被弾は頭・胴・脚のどこかに当たります（胴が多め）。当たった部位の防具の軽減だけが効きます。弾の貫通レベルが防具の防護レベル以上だと軽減がすり抜けます（同じで半分、1つ上で4分の3、2つ以上上で全部）。止められた衝撃の少しは鈍器ダメージとして通ります。防護レベルが貫通レベルを上回る防具は、固定軽減に加えて残りのダメージも割合で削ります（差が大きいほど強く、最大3割）。これは敵の防具にも同じで、敵への命中も部位ごとに判定されます。ライフルや狙撃の弾は軽い防具を貫きます。杖の魔法は貫通しませんが、炎は燃焼、氷は凍結、雷は鈍足、毒は毒が付きます。敵の鈍器は防具軽減の一部を無視します。</p>
        <h4>杖の属性</h4>
        <p>杖の属性は入っている魔法で決まります。炎の杖は爆発範囲が広く、氷の杖は凍結・鈍足が長く、雷の杖は連鎖が1つ増え、無属性の杖は消費MPが1割引きになります。</p>
        <h4>市場</h4>
        <p>初期から利用できます。相場は日替わりで変動し、買いすぎると上がり、売りすぎると下がります。出品手数料は相場価格で5%、高く付けるほど上がり、返金されません。出品は7日で期限切れとなり、売れなければ倉庫へ戻ります。</p>
      </div>
      </div>
    `;
  }

  const WHEEL_JOB_NAMES={
    melee:"戦士",
    gunner:"銃士",
    rogue:"盗賊",
    mage:"魔術師",
    support:"支援",
    alchemist:"錬金術師",
    trainer:"ペット好き",
    farmer:"農家",
    fisher:"釣り人",
    cook:"料理人"
  };
  /* グラフツリー: ノードは game.js 側で座標 (x,y) を持つ（中心 0,0、
     半径 約1250 の仮想座標）。viewBox は -1300 -1300 2600 2600。 */
  function wheelNodePos(node){
    return {x:Number(node?.x)||0,y:Number(node?.y)||0};
  }

  // ズーム倍率範囲。1 で全体表示、上限9は深部クラスタを
  // タップ可能な大きさまで寄れる値。
  const WHEEL_ZOOM_MIN=0.35;
  const WHEEL_ZOOM_MAX=9;

  // パンのクランプ量。ズームで拡大した分だけ見渡す範囲が要る。
  function wheelPanLimit(){
    return 1400*wheelZoom+150;
  }

  // 表示変換は translate(パン) scale(ズーム) のみ。
  // 変換なし（倍率1＆パンなし）のときは空文字。
  function wheelViewTransform(){
    if(wheelZoom===1&&wheelPanX===0&&wheelPanY===0)return "";
    return `translate(${wheelPanX.toFixed(1)} ${wheelPanY.toFixed(1)}) scale(${wheelZoom.toFixed(3)})`;
  }

  function wheelNodeRank(a,job,node){
    if(a?.wheelRankOf)return a.wheelRankOf(job,node.id);
    const v=job?.wheel?.[node.id];
    return v===true?1:Math.max(0,Math.floor(Number(v)||0));
  }

  function wheelNodeState(a,job,node){
    const rank=wheelNodeRank(a,job,node);
    const maxRank=node.maxRank||1;
    if(rank>=maxRank)return "owned";
    const res=a?.canTakeJobNode?.(wheelJobId,node.id);
    if(res)return res.ok?"available":res.reason==="points"?"nopoints":"locked";
    return (Number(job?.points)||0)>=1?"available":"nopoints";
  }

  function renderSkill(){
    const a=A();
    const sp=a?.save?.player||{};
    const wheels=a?.JOB_WHEELS||{};
    const jobIds=Object.keys(wheels);

    if(!jobIds.length){
      return `<div class="hubSection"><h3>スキル</h3><p>読み込み中</p></div>`;
    }

    if(!wheelJobId||!wheels[wheelJobId])wheelJobId=sp.classId||"melee";
    const jobId=wheelJobId;
    const def=wheels[jobId];
    const job=sp.jobs?.[jobId]||{level:1,xp:0,points:0,wheel:{}};
    const level=Math.max(1,Number(job.level)||1);
    const points=Number(job.points)||0;
    const nextXp=a?.playerXpToNextLevel
      ? a.playerXpToNextLevel(level)
      : level<30?50+(level-1)*50:1500;

    const posOf=new Map(def.nodes.map(n=>[n.id,wheelNodePos(n)]));
    const stateOf=new Map(def.nodes.map(n=>[n.id,wheelNodeState(a,job,n)]));
    const rankOf=new Map(def.nodes.map(n=>[n.id,wheelNodeRank(a,job,n)]));

    const seenPairs=new Set();
    const lines=def.nodes.map(node=>{
      const to=posOf.get(node.id);
      return (node.links||[]).map(other=>{
        const pairKey=[node.id,other].sort().join("|");
        if(seenPairs.has(pairKey))return "";
        seenPairs.add(pairKey);
        const from=posOf.get(other);
        if(!from||!to)return "";
        const r1=rankOf.get(node.id)||0;
        const r2=rankOf.get(other)||0;
        const cls=r1>0&&r2>0?"owned":(r1>0||r2>0)?"open":"broken";
        return `<line class="efrWheelLine ${cls}" x1="${from.x.toFixed(1)}" y1="${from.y.toFixed(1)}" x2="${to.x.toFixed(1)}" y2="${to.y.toFixed(1)}"/>`;
      }).join("");
    }).join("");

    const nodeMarkup=node=>{
      const pos=posOf.get(node.id);
      const state=stateOf.get(node.id);
      const rank=rankOf.get(node.id)||0;
      const maxRank=node.maxRank||1;
      const selected=wheelNodeId===node.id;
      const partial=rank>0&&rank<maxRank;
      let shape="";
      if(node.tier==="keystone"){
        const pts=[];
        for(let i=0;i<6;i++){
          const ang=Math.PI/3*i-Math.PI/2;
          pts.push(`${(pos.x+24*Math.cos(ang)).toFixed(1)},${(pos.y+24*Math.sin(ang)).toFixed(1)}`);
        }
        shape=`<polygon class="efrWheelNodeShape" points="${pts.join(" ")}"/>`;
      }else{
        const r=node.tier==="notable"?17:12;
        shape=`<circle class="efrWheelNodeShape" cx="${pos.x.toFixed(1)}" cy="${pos.y.toFixed(1)}" r="${r}"/>`;
      }
      const glyph=state==="owned"
        ? (maxRank>1?String(rank):"✓")
        : rank>0?String(rank):"1";
      const rankLabel=maxRank>1
        ? `<text class="efrWheelRankGlyph" x="${pos.x.toFixed(1)}" y="${(pos.y+32).toFixed(1)}">${rank}/${maxRank}</text>`
        : "";
      return `<g class="efrWheelNode ${state}${partial?" partial":""}${node.sector?" sec-"+node.sector:""}${selected?" selected":""}" data-action="wheelNode" data-node="${esc(node.id)}" role="button" aria-label="${esc(node.name)}"><circle class="efrWheelNodeHit" cx="${pos.x.toFixed(1)}" cy="${pos.y.toFixed(1)}" r="30"/>${shape}<text class="efrWheelNodeGlyph" x="${pos.x.toFixed(1)}" y="${(pos.y+6).toFixed(1)}">${glyph}</text>${rankLabel}</g>`;
    };

    const transformValue=wheelViewTransform();
    const transform=transformValue?` transform="${transformValue}"`:"";

    const ownedCount=def.nodes.filter(n=>(rankOf.get(n.id)||0)>0).length;
    const spentPoints=def.nodes.reduce((s,n)=>s+(rankOf.get(n.id)||0),0);
    const totalCost=def.nodes.reduce((s,n)=>s+(n.maxRank||1),0);
    const respecCost=a?.respecCostForJob?.(jobId)||0;
    const currency=Number(a?.save?.currency)||0;

    const selNode=wheelNodeId?a?.jobNodeById?.(jobId,wheelNodeId):null;
    let detail="";
    if(selNode){
      const state=wheelNodeState(a,job,selNode);
      const selRank=wheelNodeRank(a,job,selNode);
      const selMax=selNode.maxRank||1;
      let actionHtml="";
      let reasonHtml="";
      if(state==="owned"){
        actionHtml=`<span class="efrWheelState">${selMax>1?"最大ランク":"取得済み"}</span>`;
      }else if(state==="available"){
        actionHtml=`<button type="button" class="hubPrimary" data-action="wheelTake" data-node="${esc(selNode.id)}">${selRank>0?"ランクアップ":"取得"}（1pt）</button>`;
      }else if(state==="nopoints"){
        actionHtml=`<span class="efrWheelState">ポイント不足（1pt）</span>`;
      }else{
        actionHtml=`<span class="efrWheelState">未接続</span>`;
        reasonHtml=`<small class="efrWheelDetailReason">開始点か取得済みノードとつながっていません</small>`;
      }
      detail=`
      <div class="efrWheelDetail">
        <div class="efrWheelDetailHead">
          <strong>${esc(selNode.name)}</strong>${selMax>1?`<span class="efrWheelRank">ランク ${selRank}/${selMax}</span>`:""}
          <div class="efrWheelDetailSide">${actionHtml}</div>
        </div>
        <small class="efrWheelDetailDesc">${esc(selNode.desc||"")}</small>
        ${reasonHtml}
      </div>`;
    }

    return `
      <div class="hubSection">
        <h3>スキルホイール</h3>

        <div class="efrWheelTabs" role="tablist" aria-label="職業">
          ${jobIds.map(id=>{
            const j=sp.jobs?.[id];
            return `<button type="button" data-action="wheelJob" data-job="${id}" class="${id===jobId?"active":""}" aria-pressed="${id===jobId}">${esc(WHEEL_JOB_NAMES[id]||id)} <b>Lv.${Math.max(1,Number(j?.level)||1)}</b></button>`;
          }).join("")}
        </div>

        <div class="efrWheelChips">
          <span>Lv.<b>${level}</b></span>
          <span>XP <b>${Number(job.xp)||0} / ${nextXp}</b></span>
          <span>ポイント <b>${points}</b></span>
        </div>

        <svg class="efrWheelSvg" viewBox="-1300 -1300 2600 2600" role="group" aria-label="${esc(WHEEL_JOB_NAMES[jobId]||jobId)}のスキルツリー">
          <g class="efrWheelPanGroup"${transform}>
            ${lines}
            ${def.nodes.map(nodeMarkup).join("")}
            <circle class="efrWheelCore" cx="0" cy="0" r="64"/>
            <text class="efrWheelCoreName" x="0" y="-6">${esc(WHEEL_JOB_NAMES[jobId]||jobId)}</text>
            <text class="efrWheelCoreLv" x="0" y="34">Lv.${level}</text>
          </g>
        </svg>

        <div class="efrWheelSectors">
          ${["a","b","c"].map(s=>`<button type="button" data-action="wheelSector" data-sector="${s}" class="${wheelFocusSector===s?"active":""}" aria-pressed="${wheelFocusSector===s}">${esc(def.sectors?.[s]||s)}</button>`).join("")}
          <span class="efrWheelZoomCtl">
            <button type="button" data-action="wheelZoomOut" aria-label="縮小">−</button>
            <button type="button" data-action="wheelZoomReset">全体</button>
            <button type="button" data-action="wheelZoomIn" aria-label="拡大">＋</button>
          </span>
        </div>

        ${detail}

        <div class="efrWheelRespec">
          <span>取得済み <b>${ownedCount}</b> ノード（${spentPoints}pt分）/ 全${def.nodes.length}ノード（総${totalCost}pt）</span>
          <button type="button" data-action="wheelRespec" ${ownedCount===0||currency<respecCost?"disabled":""}>振り直し（${respecCost}G）</button>
        </div>
      </div>
    `;
  }

  function renderGarden(){
    return window.EFRGarden?.render?.() ||
      `<div class="hubSection"><p>拠点の配置を読み込めません。</p></div>`;
  }

  const PET_SKILL_ICONS={
    combat:"⚔",
    predator:"🐺",
    guard:"🛡",
    scout:"◉",
    keenEye:"👁",
    stealth:"◌",
    bond:"♥",
    forager:"🌿",
    swift:"⚡",
    tracking:"🐾"
  };

  function petSkillIcon(key){
    return PET_SKILL_ICONS[key] || "✦";
  }

  function petDetailPet(){
    return window.EFRPet?.getAnimalById?.(
      petDetailId
    ) || null;
  }

  function closePetDetail(){
    petDetailId=null;
    petDetailMode="detail";

    const modal=
      document.getElementById(
        "efrPetDetailModal"
      );

    if(modal){
      modal.classList.add("hidden");
      modal.setAttribute("aria-hidden","true");
    }
  }

  function openPetDetail(petOrId){
    const pet=
      typeof petOrId==="object"
        ? petOrId
        : window.EFRPet?.getAnimalById?.(
            petOrId
          );

    if(!pet){
      return false;
    }

    petDetailId=pet.id;
    petDetailMode="detail";

    ensure();

    const modal=
      document.getElementById(
        "efrPetDetailModal"
      );

    if(!modal){
      return false;
    }

    if(modal.parentElement!==document.body){
      document.body.appendChild(modal);
    }

    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden","false");

    renderPetDetailModal();

    return true;
  }

  function openPetSkills(){
    if(!petDetailPet()){
      return;
    }

    petSkillDetailIndex=null;
    petDetailMode="skills";
    renderPetDetailModal();
  }

  function openPetSkillDetail(index){
    const pet=petDetailPet();
    const board=Array.isArray(pet?.skillBoard)
      ? pet.skillBoard
      : [];
    const numericIndex=Number(index);

    if(
      !pet ||
      !Number.isInteger(numericIndex) ||
      !board[numericIndex]
    ){
      return false;
    }

    petSkillDetailIndex=numericIndex;
    petDetailMode="skillDetail";
    renderPetDetailModal();

    return true;
  }

  function backPetSkillBoard(){
    petSkillDetailIndex=null;
    petDetailMode="skills";
    renderPetDetailModal();
  }

  function petSkillGroupClass(group){
    return {
      "戦闘系":"combat",
      "偵察系":"scout",
      "隠密系":"stealth",
      "運搬系":"carry",
      "探索系":"explore",
      "支援系":"support",
      "妨害系":"disruption",
      "特殊系":"special"
    }[group] || "unknown";
  }

  function backPetDetail(){
    petSkillDetailIndex=null;

    if(
      petDetailMode==="skills" ||
      petDetailMode==="skillDetail"
    ){
      petDetailMode="detail";
      renderPetDetailModal();
    }
  }

  function handlePetDetailAction(action){
    const type=action?.dataset?.action;

    if(type==="petDetailClose"){
      closePetDetail();
      return true;
    }

    if(type==="petSkillOpen"){
      openPetSkills();
      return true;
    }

    if(type==="petFeedCore"){
      const pet=petDetailPet();
      if(
        pet &&
        window.EFRBaseCore?.consumeMaterials?.({"変異核":1})
      ){
        window.EFRPet?.gainXP?.(100,"変異核",pet.id);
        A()?.persist?.();
        renderPetDetailModal();
        render();
      }
      return true;
    }

    if(type==="petSkillBack"){
      backPetDetail();
      return true;
    }

    if(type==="petSkillCell"){
      openPetSkillDetail(
        Number(action.dataset.index)
      );
      return true;
    }

    if(type==="petSkillDetailBack"){
      backPetSkillBoard();
      return true;
    }

    if(type==="petSkillAcquire"){
      const pet=petDetailPet();

      if(pet){
        window.EFRPet?.spendSkillCell?.(
          Number(action.dataset.index),
          pet.id
        );

        renderPetDetailModal();
      }

      return true;
    }

    return false;
  }

  function renderPetDetailModal(){
    const modal=
      document.getElementById(
        "efrPetDetailModal"
      );

    const pet=petDetailPet();
    const petApi=window.EFRPet;

    if(!modal || !pet || !petApi){
      closePetDetail();
      return;
    }

    const type=
      petApi.PET_TYPES?.[pet.type] || {};

    if(petDetailMode==="skills"){
      const board=
        Array.isArray(pet.skillBoard)
          ? pet.skillBoard
          : [];

      const mainGroup=
        petApi.PET_TYPES?.[pet.type]?.group||
        "—";

      const secondaryGroup=
        petApi.PET_SECONDARY_GROUPS?.[pet.type]||
        "—";

      modal.innerHTML=`
        <div
          class="efrPetDetailWindow efrPetSkillWindow"
          role="dialog"
          aria-modal="true"
          aria-label="${esc(pet.name)}のペットスキル"
        >
          <header class="efrPetDetailHeader">
            <div>
              <span>PET SKILL</span>
              <h2>${esc(pet.name)}</h2>
              <p>
                Lv.${Number(pet.level||1)}
                / 取得可能マス ${Number(pet.skillPoints||0)}
              </p>
            </div>

            <button
              type="button"
              data-action="petDetailClose"
            >閉じる</button>
          </header>

          <div class="efrPetSkillBoardMeta">
            <span>取得済み ${
              board.filter(cell=>cell.selected).length
            }/Lv.${Number(pet.level||1)}</span>
            <span>残り ${Number(pet.skillPoints||0)}マス</span>
          </div>

          <div class="efrPetSkillBoardMeta">
            <span>メイン系統：${esc(mainGroup)}</span>
            <span>混成系統：${esc(secondaryGroup)}</span>
          </div>

          <div class="efrPetSkillBoardLarge">
            ${board.map(cell=>{
              const skill=
                petApi.PET_SKILLS?.[cell.skill] || {};

              const group=
                petApi.PET_SKILL_GROUP_BY_KEY?.[cell.skill] ||
                "—";

              const groupClass=
                petSkillGroupClass(group);

              const available=
                !cell.selected &&
                Number(pet.skillPoints||0)>0 &&
                petApi.skillBoardAvailable(
                  board,
                  cell.index
                ) &&
                petApi.skillLevel(
                  cell.skill,
                  pet.id
                )<(skill.max||99);

              const state=
                cell.selected
                  ? "selected"
                  : available
                    ? "available"
                    : "locked";

              return `
                <button
                  type="button"
                  class="efrPetSkillCell ${state} efrPetSkillGroup-${groupClass}"
                  data-action="petSkillCell"
                  data-index="${cell.index}"
                  aria-label="${esc(skill.name||cell.skill)}"
                >
                  <span class="efrPetSkillIcon">
                    ${petSkillIcon(cell.skill)}
                  </span>

                  <strong>${esc(skill.name||cell.skill)}</strong>

                  <small>
                    ${
                      cell.selected
                        ? "取得済み"
                        : available
                          ? "取得可能"
                          : "取得不可"
                    }
                  </small>
                </button>
              `;
            }).join("")}
          </div>

          <footer class="efrPetDetailFooter">
            <button
              type="button"
              data-action="petSkillBack"
            >ペット詳細へ戻る</button>
          </footer>
        </div>
      `;
      return;
    }

    if(petDetailMode==="skillDetail"){
      const board=
        Array.isArray(pet.skillBoard)
          ? pet.skillBoard
          : [];

      const cell=
        board[petSkillDetailIndex];

      if(!cell){
        petDetailMode="skills";
        petSkillDetailIndex=null;
        renderPetDetailModal();
        return;
      }

      const skill=
        petApi.PET_SKILLS?.[cell.skill] || {};

      const group=
        petApi.PET_SKILL_GROUP_BY_KEY?.[cell.skill] ||
        "—";

      const groupClass=
        petSkillGroupClass(group);

      const available=
        !cell.selected &&
        Number(pet.skillPoints||0)>0 &&
        petApi.skillBoardAvailable(
          board,
          cell.index
        ) &&
        petApi.skillLevel(
          cell.skill,
          pet.id
        )<(skill.max||99);

      const currentLevel=
        petApi.skillLevel(
          cell.skill,
          pet.id
        );

      const maxLevel=
        Number(skill.max||99);

      const status=
        cell.selected
          ? "取得済み"
          : available
            ? "取得可能"
            : "現在は取得不可";

      modal.innerHTML=`
        <div
          class="efrPetDetailWindow efrPetSkillWindow efrPetSkillDetailWindow efrPetSkillGroup-${groupClass}"
          role="dialog"
          aria-modal="true"
          aria-label="${esc(skill.name||cell.skill)}の詳細"
        >
          <header class="efrPetDetailHeader">
            <div>
              <span>PET SKILL DETAIL</span>
              <h2>${esc(skill.name||cell.skill)}</h2>
              <p>${esc(group)}</p>
            </div>

            <button
              type="button"
              data-action="petSkillDetailBack"
            >戻る</button>
          </header>

          <section class="efrPetSkillDetailBody">
            <div class="efrPetSkillDetailIcon">
              ${petSkillIcon(cell.skill)}
            </div>

            <div class="efrPetSkillDetailStatus">
              <span>状態</span>
              <strong>${esc(status)}</strong>
            </div>

            <div class="efrPetSkillDetailLevel">
              <span>現在Lv.</span>
              <strong>${currentLevel}/${maxLevel}</strong>
            </div>

            <div class="efrPetSkillDetailDescription">
              <span>効果</span>
              <p>${esc(skill.desc||"常時発動するスキルです。")}</p>
            </div>
          </section>

          <footer class="efrPetDetailFooter efrPetSkillDetailFooter">
            ${
              available
                ? `
                  <button
                    type="button"
                    class="efrPetSkillAcquire efrPetSkillAcquireReady"
                    data-action="petSkillAcquire"
                    data-index="${cell.index}"
                  >取得</button>
                `
                : cell.selected
                  ? `
                    <button
                      type="button"
                      class="efrPetSkillAcquire"
                      disabled
                    >取得済み</button>
                  `
                  : `
                    <button
                      type="button"
                      class="efrPetSkillAcquire"
                      disabled
                    >現在は取得不可</button>
                  `
            }

            <button
              type="button"
              data-action="petSkillDetailBack"
            >スキル一覧へ戻る</button>
          </footer>
        </div>
      `;
      return;
    }

    const selected=
      (pet.skillBoard||[])
        .filter(cell=>cell.selected);

    const selectedKeys=
      [...new Set(
        selected
          .map(cell=>cell?.skill)
          .filter(key=>petApi.PET_SKILLS?.[key])
      )];

    const skillSummary=
      selectedKeys.length
        ? selectedKeys.map(key=>{
            const skill=
              petApi.PET_SKILLS[key];

            const level=
              petApi.skillLevel(
                key,
                pet.id
              );

            return `
              <div class="efrPetDetailSkillMini">
                <span class="efrPetSkillIcon">
                  ${petSkillIcon(key)}
                </span>
                <div>
                  <strong>${esc(skill.name)}</strong>
                  <small>Lv.${level}/${skill.max}</small>
                </div>
              </div>
            `;
          }).join("")
        : `<small>まだスキルを取得していません。</small>`;

    const equipped=
      (A()?.save?.equipment||{});

    const coreCount=materialCount("変異核");

    const equippedSlots=
      Object.entries(equipped)
        .filter(([,item])=>
          item?.kind==="pet" &&
          item.petId===pet.id
        )
        .map(([slot])=>slot==="weapon2"?"ペット枠":"武器1")
        .join(" / ");

    modal.innerHTML=`
      <div
        class="efrPetDetailWindow"
        role="dialog"
        aria-modal="true"
        aria-label="${esc(pet.name)}の詳細"
      >
        <header class="efrPetDetailHeader">
          <div>
            <span>PET DETAIL</span>
            <h2>${esc(pet.name)}</h2>
            <p>
              ${esc(type.name||pet.type)}
              / ${esc(type.group||"")}
            </p>
          </div>

          <button
            type="button"
            data-action="petDetailClose"
          >閉じる</button>
        </header>

        <div class="efrPetDetailStats">
          <div>
            <span>Lv</span>
            <strong>${Number(pet.level||1)}</strong>
          </div>
          <div>
            <span>XP</span>
            <strong>
              ${Number(pet.xp||0)}
              /
              ${
                Number(pet.level||1)>=petApi.MAX_PET_LEVEL
                  ? "MAX"
                  : Number(
                      50+
                      (
                        Math.max(1,Number(pet.level||1))-1
                      )*50
                    )
              }
            </strong>
          </div>
          <div>
            <span>HP</span>
            <strong>
              ${Number(pet.maxHp||0)}
            </strong>
          </div>
          <div>
            <span>サイズ</span>
            <strong>
              ${Number(pet.size||1).toFixed(2)}
            </strong>
          </div>
          <div>
            <span>取得可能マス</span>
            <strong>
              ${Number(pet.skillPoints||0)}
            </strong>
          </div>
          <div>
            <span>装備</span>
            <strong>
              ${esc(equippedSlots||"未装備")}
            </strong>
          </div>
        </div>

        <div class="efrPetDetailDescription">
          <strong>${esc(type.name||pet.type)}</strong>
          <p>${esc(type.desc||"")}</p>
          ${
            type.ability
              ? `<small>固有能力：${esc(type.ability)}</small>`
              : ""
          }
          <small>
            スキル系統：${esc(type.group||"—")}
            / 混成：${esc(
              petApi.PET_SECONDARY_GROUPS?.[pet.type]||"—"
            )}
            / 混成スキル ${
              Array.isArray(pet.secondarySkillKeys)
                ? pet.secondarySkillKeys.length
                : 0
            }種
          </small>
        </div>

        <section class="efrPetDetailSection">
          <div class="efrPetDetailSectionHead">
            <h3>現在のスキル</h3>
            <span>
              ${selected.length}/Lv.${Number(pet.level||1)} 取得
            </span>
          </div>

          <div class="efrPetDetailSkillList">
            ${skillSummary}
          </div>

          <button
            type="button"
            class="efrPetSkillOpenButton"
            data-action="petSkillOpen"
          >
            ペットスキルを見る
          </button>
        </section>

        ${
          Number(pet.level||1)<Number(petApi.MAX_PET_LEVEL||5)
            ? `<section class="efrPetDetailSection">
                <h3>変異核</h3>
                <div class="efrPetCommandInfo">
                  <strong>所持 ${coreCount} 個</strong>
                  <span>生物汚染区域で手に入る核。与えると経験値 +100</span>
                </div>
                <button
                  type="button"
                  class="efrPetSkillOpenButton"
                  data-action="petFeedCore"
                  ${coreCount>0?"":"disabled"}
                >
                  変異核を与える
                </button>
              </section>`
            : ""
        }

        <section class="efrPetDetailSection">
          <h3>コマンド</h3>
          <div class="efrPetCommandInfo">
            <strong>
              ${
                petApi.COMMANDS?.[pet.command]?.name ||
                "追従"
              }
            </strong>
            <span>
              ${
                petApi.COMMANDS?.[pet.command]?.desc ||
                "プレイヤーについてくる"
              }
            </span>
          </div>
        </section>
      </div>
    `;
  }

  function renderPet(){
    const petApi=window.EFRPet;
    const a=A();
    const sp=a?.save?.player||{};

    if(sp.classId!=="trainer"){
      return `
        <div class="hubSection hubInfoCard">
          <strong>ペットシステム</strong>
          <p>
            ペットは「ペット好き」クラス専用です。
            ペット好きに変更するとペットを管理できます。
          </p>
        </div>
      `;
    }

    const animals=
      petApi?.getAnimals?.() || [];

    const cageMaxSlots=
      petApi?.MAX_ANIMALS || 20;

    // ハブのケージは全ペットを表示する（出撃中・持込中も含む）。
    // 並び順は save.animals の順で、スロット番号＝配列の位置。
    const cagePets=animals.slice(0,cageMaxSlots);

    const equipment=
      a.save?.equipment||{};

    const equippedIds=
      new Set(
        Object.values(equipment)
          .filter(item=>item?.kind==="pet")
          .map(item=>item.petId)
      );

    const cageTitleIcon=
      petApi?.petTypeIconMarkup?.(
        "hound",
        {size:36}
      ) || "";

    return `
      <div class="hubSection">
        <div class="efrPetCageHeader">
          <div class="efrPetCageTitle">
            <span class="efrPetCageTitleIcon">${cageTitleIcon}</span>
            <div>
              <h3>動物ケージ</h3>
              <p>所持 ${animals.length}/${petApi.MAX_ANIMALS}</p>
            </div>
          </div>
          <small>ドラッグ／タップで移動・入れ替え、長押しで詳細</small>
        </div>

        ${
          animals.length
            ? ""
            : `
              <div class="efrPetEmpty">
                <strong>ペットはいません</strong>
                <span>探索中に野生動物を仲間にするとここへ追加されます。</span>
              </div>
            `
        }

        <div class="efrPetCageGrid">
          ${Array.from(
            {length:cageMaxSlots},
            (_,index)=>{
              const animal=cagePets[index];

              if(!animal){
                return `
                  <div
                    class="efrPetCageSlot isEmpty"
                    data-cage-slot="${index}"
                  >
                    <span class="efrPetCageIndex">${index+1}</span>
                    <span class="efrPetCageEmpty">＋</span>
                  </div>
                `;
              }

              const type=
                petApi.PET_TYPES?.[animal.type] || {};

              const selected=
                (animal.skillBoard||[])
                  .filter(cell=>cell.selected)
                  .length;

              return `
                <article
                  class="efrPetCageCard ${
                    equippedIds.has(animal.id)
                      ? "equipped"
                      : ""
                  } ${
                    petCageSelPetId===animal.id
                      ? "efrSelected"
                      : ""
                  }"
                  data-pet-id="${esc(animal.id)}"
                  data-cage-slot="${index}"
                >
                  <div class="efrPetCageIcon">
                    ${
                      petApi.petIconMarkup?.(
                        animal,
                        {size:48}
                      ) || ""
                    }
                  </div>

                  <div class="efrPetCageMain">
                    <strong>${esc(animal.name)}</strong>
                    <span>
                      ${esc(type.name||animal.type)}
                      / Lv.${Number(animal.level||1)}
                    </span>
                    <small>
                      サイズ ${Number(animal.size||1).toFixed(2)}
                      / 取得 ${selected}/Lv.${Number(animal.level||1)}
                    </small>
                  </div>

                  <div class="efrPetCageState">
                    ${
                      equippedIds.has(animal.id)
                        ? "出撃中"
                        : "待機"
                    }
                  </div>
                </article>
              `;
            }
          ).join("")}
        </div>
      </div>

      <div class="hubSection hubInfoCard">
        <strong>ペットの管理</strong>
        <p>
          ペットを空きマスへドラッグすると移動、
          別のペットへドラッグすると入れ替えができます。
          タップで選んで空きマスや別のペットをタップしても同じです。
          長押しすると個体詳細を開けます。
        </p>
      </div>
    `;
  }

  function ensureWishlist(){
    const a=A();
    if(!a)return [];
    if(!Array.isArray(a.save.wishlist)){
      a.save.wishlist=[];
    }
    return a.save.wishlist;
  }

  function wishlistRecipeAdded(recipeId){
    const id=String(recipeId||"");
    return ensureWishlist().some(entry=>
      entry.type==="recipe" &&
      String(entry.recipeId||"")===id
    );
  }

  function wishlistUpgradeEntry(slot,mode){
    return ensureWishlist().find(entry=>
      entry.type==="upgrade" &&
      entry.slot===String(slot) &&
      entry.mode===String(mode)
    )||null;
  }

  function toggleWishlistRecipe(recipeId){
    const a=A();
    const id=String(recipeId||"");
    if(!a||!id)return;

    const list=ensureWishlist();
    const index=list.findIndex(entry=>
      entry.type==="recipe" &&
      String(entry.recipeId||"")===id
    );

    if(index>=0){
      list.splice(index,1);
    }else{
      list.push({
        type:"recipe",
        recipeId:id
      });
    }

    a.persist?.();
    render();
  }

  function setWishlistUpgrade(slot,mode,target){
    const a=A();
    const item=a?.save?.equipment?.[slot];
    if(!a||!item)return;

    const normalizedSlot=String(slot);
    const normalizedMode=String(mode);
    const normalizedTarget=Math.max(2,Number(target||2));
    const list=ensureWishlist();

    for(let i=list.length-1;i>=0;i--){
      if(
        list[i].type==="upgrade" &&
        list[i].slot===normalizedSlot &&
        list[i].mode===normalizedMode
      ){
        list.splice(i,1);
      }
    }

    list.push({
      type:"upgrade",
      slot:normalizedSlot,
      mode:normalizedMode,
      target:normalizedTarget,
      itemName:String(item.name||"")
    });

    a.persist?.();
    render();
  }

  function removeWishlist(index){
    const list=ensureWishlist();
    const i=Number(index);
    if(!Number.isInteger(i)||!list[i])return;

    list.splice(i,1);
    A()?.persist?.();
    render();
  }

  function wishlistRarityName(item,rarity){
    const a=A();

    if(item?.kind==="armor"){
      return a?.armorRarityName?.(rarity)||"レア度"+rarity;
    }

    if(item?.kind==="backpack"){
      return a?.backpackRarityName?.(rarity)||"レア度"+rarity;
    }

    return a?.weaponRarityName?.(rarity)||"レア度"+rarity;
  }

  function formatUpgradeCost(cost){
    const entries=Object.entries(cost||{})
      .filter(([,amount])=>Number(amount)>0);
    return entries.length
      ? entries.map(([name,amount])=>name+" ×"+Number(amount)).join(" / ")
      : "素材なし";
  }

  function maintenanceUnlockLevel(mode,target){
    const value=Math.max(1,Number(target)||1);
    if(mode==="level")return value<=5?3:value<=7?4:5;
    return value<=2?3:value<=3?4:5;
  }

  function wishlistUpgradeCost(entry){
    const a=A();
    const item=a?.save?.equipment?.[entry?.slot];

    if(!item){
      return {
        status:"装備なし",
        current:0,
        target:0,
        cost:{}
      };
    }

    if(String(item.name||"")!==String(entry.itemName||"")){
      return {
        status:"装備変更",
        current:0,
        target:Number(entry.target||0),
        cost:{}
      };
    }

    const isWeapon=
      item.kind==="weapon"||
      item.kind==="firearm";
    const isArmor=item.kind==="armor";
    const isBackpack=item.kind==="backpack";
    const hasLevel=isWeapon||isArmor;
    const limits=X()?.maintenanceLimits?.()||{maxLevel:0,maxRarity:0};

    let current=1;
    let max=1;

    if(entry.mode==="level"){
      if(!hasLevel){
        return {
          status:"対象外",
          current:0,
          target:0,
          cost:{}
        };
      }

      current=
        isArmor
          ? Number(item.armorLevel||1)
          : Number(item.weaponLevel||1);

      max=10;
    }else if(entry.mode==="rarity"){
      if(!isWeapon&&!isArmor&&!isBackpack){
        return {
          status:"対象外",
          current:0,
          target:0,
          cost:{}
        };
      }

      current=Number(item.rarity||1);
      max=5;
    }else{
      return {
        status:"対象外",
        current:0,
        target:0,
        cost:{}
      };
    }

    const target=Math.min(
      max,
      Math.max(current,Number(entry.target||current))
    );

    if(current>=target){
      return {
        status:"達成",
        current,
        target,
        cost:{}
      };
    }

    const maintenanceCap=entry.mode==="level"
      ? Number(limits.maxLevel||0)
      : Number(limits.maxRarity||0);
    if(target>maintenanceCap){
      return {
        status:"整備台Lv."+maintenanceUnlockLevel(entry.mode,target)+"で解放",
        current,
        target,
        cost:{}
      };
    }

    const cost={};

    for(let step=current+1;step<=target;step++){
      let stepCost={};

      if(entry.mode==="level"){
        stepCost=
          isArmor
            ? X()?.armorLevelCost?.(step,item)||{}
            : X()?.weaponLevelCost?.(step,item)||{};
      }else{
        stepCost=
          isBackpack
            ? X()?.backpackRarityCost?.(step,item)||{}
            : isArmor
              ? X()?.armorRarityCost?.(step,item)||{}
              : X()?.weaponRarityCost?.(step,item)||{};
      }

      for(const [name,count] of Object.entries(stepCost)){
        cost[name]=Number(cost[name]||0)+Number(count||0);
      }
    }

    return {
      status:"進行中",
      current,
      target,
      cost
    };
  }

  function wishlistUpgradeControls(slot,item,showHints=true){
    const isWeapon=
      item?.kind==="weapon"||
      item?.kind==="firearm";
    const isArmor=item?.kind==="armor";
    const isBackpack=item?.kind==="backpack";
    const hasLevel=isWeapon||isArmor;
    const limits=X()?.maintenanceLimits?.()||{maxLevel:0,maxRarity:0};
    const levelCap=Math.max(0,Math.min(10,Number(limits.maxLevel)||0));
    const rarityCap=Math.max(0,Math.min(5,Number(limits.maxRarity)||0));
    const rarityTarget=Math.min(
      5,
      Math.max(1,Number(item?.rarity||1))
    );
    const levelTarget=Math.min(
      10,
      Math.max(
        1,
        isArmor
          ? Number(item?.armorLevel||1)
          : Number(item?.weaponLevel||1)
      )
    );

    const levelEntry=wishlistUpgradeEntry(slot,"level");
    const rarityEntry=wishlistUpgradeEntry(slot,"rarity");

    const levelOptions=hasLevel&&levelTarget<levelCap
      ? Array.from(
          {length:levelCap-levelTarget},
          (_,i)=>levelTarget+i+1
        ).map(value=>`
          <option
            value="${value}"
            ${Number(levelEntry?.target||0)===value?"selected":""}
          >Lv.${value}</option>
        `).join("")
      : "";

    const rarityOptions=
      (isWeapon||isArmor||isBackpack)&&rarityTarget<rarityCap
        ? Array.from(
            {length:rarityCap-rarityTarget},
            (_,i)=>rarityTarget+i+1
          ).map(value=>`
            <option
              value="${value}"
              ${Number(rarityEntry?.target||0)===value?"selected":""}
            >${esc(wishlistRarityName(item,value))}</option>
        `).join("")
      : "";

    const savedLevelTarget=Number(levelEntry?.target||0);
    const savedRarityTarget=Number(rarityEntry?.target||0);
    const levelHint=showHints&&hasLevel&&levelCap<10&&(
      levelTarget>=levelCap||savedLevelTarget>levelCap
    )
      ? "Lv目標は整備台Lv."+maintenanceUnlockLevel(
          "level",
          savedLevelTarget>levelCap?savedLevelTarget:levelCap+1
        )+"で上限解放"
      : "";
    const rarityHint=showHints&&(isWeapon||isArmor||isBackpack)&&rarityCap<5&&(
      rarityTarget>=rarityCap||savedRarityTarget>rarityCap
    )
      ? "レア度目標は整備台Lv."+maintenanceUnlockLevel(
          "rarity",
          savedRarityTarget>rarityCap?savedRarityTarget:rarityCap+1
        )+"で上限解放"
      : "";

    return `
      <div class="efrWishlistUpgradeControls">
        ${
          levelOptions
            ? `
              <div class="efrWishlistTargetRow">
                <select data-wishlist-mode="level">
                  <option value="" disabled ${levelEntry?"":"selected"}>Lv目標</option>
                  ${levelOptions}
                </select>
                <button
                  type="button"
                  data-action="wishlistUpgrade"
                  data-slot="${esc(slot)}"
                  data-mode="level"
                >${levelEntry?"目標更新":"目標登録"}</button>
              </div>
            `
            : ""
        }
        ${
          rarityOptions
            ? `
              <div class="efrWishlistTargetRow">
                <select data-wishlist-mode="rarity">
                  <option value="" disabled ${rarityEntry?"":"selected"}>レア度目標</option>
                  ${rarityOptions}
                </select>
                <button
                  type="button"
                  data-action="wishlistUpgrade"
                  data-slot="${esc(slot)}"
                  data-mode="rarity"
                >${rarityEntry?"目標更新":"目標登録"}</button>
              </div>
            `
            : ""
        }
        ${levelHint ? "<small>"+esc(levelHint)+"</small>" : ""}
        ${rarityHint ? "<small>"+esc(rarityHint)+"</small>" : ""}
      </div>
    `;
  }

  function renderWishlist(){
    const a=A();
    const x=X();
    const list=ensureWishlist();
    const recipes=x?.recipes||[];
    const total={};

    const addTotal=cost=>{
      for(const [name,count] of Object.entries(cost||{})){
        total[name]=Number(total[name]||0)+Number(count||0);
      }
    };

    const cards=list.map((entry,index)=>{
      if(entry.type==="recipe"){
        const recipe=recipes.find(r=>
          String(r?.id||"")===String(entry.recipeId||"")
        );

        if(!recipe){
          return `
            <article class="efrWishlistCard">
              <div class="efrWishlistCardHead">
                <div>
                  <strong>レシピ未確認</strong>
                  <small>現在のレシピ一覧に存在しません。</small>
                </div>
                <button
                  type="button"
                  data-action="wishlistRemove"
                  data-index="${index}"
                >削除</button>
              </div>
            </article>
          `;
        }

        const costOptions=Array.isArray(recipe.costAlternatives)&&recipe.costAlternatives.length
          ?recipe.costAlternatives
          :[recipe.cost||{}];
        const cost=costOptions.find(option=>
          Object.entries(option||{}).every(([name,count])=>materialCount(name)>=count)
        )||costOptions[0]||recipe.cost||{};
        addTotal(cost);

        return `
          <article class="efrWishlistCard" data-item-info-name="${esc(recipeDisplayName(recipe.name))}">
            <div class="efrWishlistCardHead">
              <div>
                <strong>${esc(recipeDisplayName(recipe.name))}</strong>
                ${recipe.facility==="hand"?"":`<small>
                  ${esc(
                    facilities()[recipe.facility]?.name||
                    recipe.facility||
                    "クラフト"
                  )} Lv.${Number(recipe.level||1)}
                </small>`}
              </div>
              <button
                type="button"
                data-action="wishlistRemove"
                data-index="${index}"
              >削除</button>
            </div>

            <div class="efrWishlistRows">
              ${Object.entries(cost).map(([name,count])=>{
                const owned=materialCount(name);
                const missing=Math.max(
                  0,
                  Number(count||0)-owned
                );

                return `
                  <div class="efrWishlistRow" data-item-info-name="${esc(name)}" data-item-info-kind="material">
                    <span>${esc(name)}</span>
                    <strong>
                      ${count} / ${owned}
                      ${
                        missing
                          ? `<em>不足 ${missing}</em>`
                          : `<em class="ready">OK</em>`
                      }
                    </strong>
                  </div>
                `;
              }).join("")||`<small>必要素材なし</small>`}
            </div>
          </article>
        `;
      }

      if(entry.type==="upgrade"){
        const result=wishlistUpgradeCost(entry);
        addTotal(result.cost);

        const currentItem=a?.save?.equipment?.[entry.slot];
        const label=entry.mode==="level"
          ? `Lv.${result.current||"?"} → Lv.${result.target||entry.target}`
          : wishlistRarityName(
              currentItem,
              result.target||entry.target
            );

        return `
          <article class="efrWishlistCard">
            <div class="efrWishlistCardHead">
              <div>
                <strong>${esc(entry.itemName||"装備")}</strong>
                <small>${esc(label)}</small>
              </div>
              <button
                type="button"
                data-action="wishlistRemove"
                data-index="${index}"
              >削除</button>
            </div>

            <div class="efrWishlistStatus ${
              result.status==="達成"
                ? "ready"
                : result.status==="進行中"
                  ? ""
                  : "warning"
            }">
              ${
                result.status==="装備変更"
                  ? "登録した装備と現在の装備が違います。"
                  : result.status
              }
            </div>

            <div class="efrWishlistRows">
              ${
                Object.entries(result.cost).map(([name,count])=>{
                  const owned=materialCount(name);
                  const missing=Math.max(
                    0,
                    Number(count||0)-owned
                  );

                  return `
                    <div class="efrWishlistRow" data-item-info-name="${esc(name)}" data-item-info-kind="material">
                      <span>${esc(name)}</span>
                      <strong>
                        ${count} / ${owned}
                        ${
                          missing
                            ? `<em>不足 ${missing}</em>`
                            : `<em class="ready">OK</em>`
                        }
                      </strong>
                    </div>
                  `;
                }).join("")||
                `<small>${
                  result.status==="達成"
                    ? "この目標は達成済みです。"
                    : "必要素材を取得できません。"
                }</small>`
              }
            </div>
          </article>
        `;
      }

      return "";
    }).join("");

    const totalHtml=Object.entries(total).map(([name,count])=>{
      const owned=materialCount(name);
      const missing=Math.max(
        0,
        Number(count||0)-owned
      );

      return `
        <div class="efrWishlistAggregateRow" data-item-info-name="${esc(name)}" data-item-info-kind="material">
          <span>${esc(name)}</span>
          <strong>
            ${count} / ${owned}
            ${
              missing
                ? `<em>不足 ${missing}</em>`
                : `<em class="ready">OK</em>`
            }
          </strong>
        </div>
      `;
    }).join("");

    const recipeRows=recipes.map(recipe=>{
      const id=String(recipe?.id||"");
      const registered=wishlistRecipeAdded(id);

      return `
        <div class="efrWishlistAddRow" data-item-info-name="${esc(recipeDisplayName(recipe?.name||""))}">
          <div>
            <strong>${esc(recipeDisplayName(recipe?.name||""))}</strong>
            ${recipe?.facility==="hand"?"":`<small>
              ${esc(
                facilities()[recipe?.facility]?.name||
                recipe?.facility||
                "クラフト"
              )} Lv.${Number(recipe?.level||1)}
            </small>`}
          </div>
          <button
            type="button"
            data-action="wishlistRecipe"
            data-recipe-id="${esc(id)}"
          >${registered?"登録解除":"欲しいものに追加"}</button>
        </div>
      `;
    }).join("");

    const slots=[
      ["weapon1","武器1"],
      ["weapon2","武器2"],
      ["head","頭"],
      ["chest","胴"],
      ["legs","脚"],
      ["backpack","バッグ"]
    ];

    const equipmentRows=slots.map(([slot,label])=>{
      const item=a?.save?.equipment?.[slot];

      if(!item){
        return `
          <div class="efrWishlistAddRow">
            <div>
              <strong>${label}</strong>
              <small></small>
            </div>
          </div>
        `;
      }

      return `
        <div class="efrWishlistAddRow efrWishlistEquipmentRow" data-item-info-name="${esc(itemName(item))}" data-item-info-kind="${esc(item.kind||"")}">
          <div>
            <strong>${esc(label)} / ${esc(itemName(item))}</strong>
            <small>
              ${
                item.kind==="backpack"
                  ? `レア度 ${Number(item.rarity||1)}/5`
                  : `Lv.${Number(
                      item.kind==="armor"
                        ? item.armorLevel||1
                        : item.weaponLevel||1
                    )}/10 / レア度 ${Number(item.rarity||1)}/5`
              }
            </small>
          </div>
          ${wishlistUpgradeControls(slot,item)}
        </div>
      `;
    }).join("");

    const missingTotal=Object.entries(total).reduce(
      (sum,[name,count])=>
        sum+
        Math.max(
          0,
          Number(count||0)-materialCount(name)
        ),
      0
    );

    return `
      <div class="hubSection">
        <h3>欲しいもの <small>長押しで詳細</small></h3>

        <section class="efrWishlistSummary">
          <div>
            <strong>登録目標</strong>
            <span>${list.length}</span>
          </div>
          <div>
            <strong>不足素材合計</strong>
            <span>${missingTotal}</span>
          </div>
        </section>

        <section class="efrWishlistAggregate">
          <h4>必要素材 合計</h4>
          <div class="efrWishlistAggregateRows">
            ${
              totalHtml||
              `<small>まだ目標が登録されていません。</small>`
            }
          </div>
        </section>

        <section class="hubSection">
          <h3>登録済み</h3>
          <div class="efrWishlistGrid">
            ${
              cards||
              `<div class="efrWishlistEmpty">登録された目標はありません。</div>`
            }
          </div>
        </section>

        <section class="hubSection">
          <h3>クラフト・研究品を追加</h3>
          <div class="efrWishlistAddGrid">
            ${recipeRows}
          </div>
        </section>

        <section class="hubSection">
          <h3>現在の装備の強化目標</h3>
          <div class="efrWishlistAddGrid">
            ${equipmentRows}
          </div>
        </section>
      </div>
    `;
  }

  function applyCraftFilter(){
    const q=craftQuery.trim().toLowerCase();
    document.querySelectorAll("[data-craft-card]").forEach(card=>{
      const hitQ=!q||(card.dataset.search||"").includes(q);
      const hitC=!craftOnlyCraftable||card.dataset.craftable==="1";
      card.style.display=hitQ&&hitC?"":"none";
    });
  }

  function renderCraft(){
    const queueRows=window.EFRBaseCore?.craftingQueue?.()||[];
    const x=X();
    const recipes=x?.recipes || [];
    const queueUnits=queueRows.reduce((sum,job)=>sum+Math.max(1,Number(job.quantity)||1),0);
    const available=name=>materialCount(name);
    const workbenchBuilt=facilityBuilt("workbench");

    // 台ごとに分ける。未建設の台のレシピは出さない。
    // 斧・ナイフ（手元）は工作台が建つまで「手元」、建ったら工作台へ移す。
    // 元レシピ（工作台の斧・工房のナイフ）は手元版と重複するので常に出さない。
    const groupOf=r=>{
      const facility=String(r?.facility||"workbench");
      if(facility==="hand")return workbenchBuilt?"workbench":"hand";
      return facility;
    };
    const visible=recipes.filter(r=>{
      const name=String(r?.name||"");
      if((name==="斧"||name==="ナイフ")&&r?.facility!=="hand")return false;
      if(r?.facility==="hand")return true;
      return facilityBuilt(String(r?.facility||""));
    });

    const groupOrder=["hand","workbench","workshop","kitchen","medical","alchemy"];
    const groups=[];
    for(const key of groupOrder){
      const list=visible.filter(r=>groupOf(r)===key);
      if(list.length)groups.push({key,list});
    }
    for(const r of visible){
      const key=groupOf(r);
      if(!groups.some(g=>g.key===key)){
        groups.push({key,list:visible.filter(v=>groupOf(v)===key)});
      }
    }
    if(!groups.length&&!queueRows.length)return renderFacilityUnavailable("workbench");
    if(!groups.some(g=>g.key===craftFacility)){
      craftFacility=groups[0]?.key||"";
    }
    const activeGroup=groups.find(g=>g.key===craftFacility);

    const recipeState=r=>{
      const id=String(r?.id||"");
      const defaultCost=r?.cost||{};
      const costOptions=Array.isArray(r?.costAlternatives)&&r.costAlternatives.length
        ?r.costAlternatives
        :[defaultCost];
      const cost=costOptions.find(option=>
        Object.entries(option||{}).every(([n,c])=>available(n)>=c)
      )||costOptions[0]||defaultCost;
      const facility=String(r?.facility||"workbench");
      const level=Number(r?.level||1);
      const materialsOk=costOptions.some(option=>
        Object.entries(option||{}).every(([n,c])=>available(n)>=c)
      );
      const facilityOk=facility==="hand"||
        (facilityBuilt(facility)&&facilityLevel(facility)>=level);
      const researchOk=r?.researchable===false||Boolean(x?.isResearched?.(r));
      const canCraft=Boolean(id)&&researchOk&&materialsOk&&facilityOk;
      const status=!id
        ? "レシピID不正"
        : !researchOk
          ? "未研究"
          : !facilityOk
            ? (facilities()[facility]?.name||facility)+" Lv."+level+"が必要"
            : !materialsOk
              ? "素材不足"
              : "";
      return {id,cost,facility,level,canCraft,status};
    };

    const craftableCount=list=>list.filter(r=>recipeState(r).canCraft).length;

    const tabs=groups.map(g=>{
      const label=g.key==="hand"
        ? "手元"
        : (facilities()[g.key]?.name||g.key)+
          (facilityLevel(g.key)>0?" Lv."+facilityLevel(g.key):"");
      const ready=craftableCount(g.list);
      return `<button type="button" data-action="setCraftFacility" data-facility="${esc(g.key)}" class="${g.key===craftFacility?"active":""}" aria-pressed="${g.key===craftFacility}">${esc(label)} <span>${g.list.length}</span>${ready?`<em>●${ready}</em>`:""}</button>`;
    }).join("");

    const sorted=(activeGroup?.list||[])
      .map(r=>({r,st:recipeState(r)}))
      .sort((a,b)=>
        (b.st.canCraft?1:0)-(a.st.canCraft?1:0)||
        a.st.level-b.st.level||
        String(a.r?.name||"").localeCompare(String(b.r?.name||""),"ja")
      );
    // 選択は台の中で保つ。台を替えた・選択が消えた時は
    // 作れるものの先頭（無ければ先頭）を選び直す。
    if(!sorted.some(({st})=>st.id===craftSelectedId)){
      craftSelectedId=(sorted.find(({st})=>st.canCraft)||sorted[0])?.st.id||"";
    }
    const selected=sorted.find(({st})=>st.id===craftSelectedId)||null;

    // 上部: 3列グリッド。アイコンと名前は横並びで、作れるものは
    // 緑地、選択中は金枠。素材・製作は下部詳細へ寄せる。
    // レシピLv（必要台Lv）は作れるセルでは情報にならないので出さず、
    // 台Lv不足の時だけ status の「○○ Lv.Nが必要」で出す。
    const cells=sorted.map(({r,st})=>{
      const displayName=recipeDisplayName(String(r?.name||""));
      const icon=A()?.itemIconMarkup?.({name:String(r?.output?.name||displayName)},true)||"";
      const outputCount=Number(r?.coreMassProduction?.outputCount)||1;
      const sub=[st.status,outputCount>1?"×"+outputCount:""].filter(Boolean).join(" · ");
      return `
        <div class="hubCraftCell${st.canCraft?" ready":""}${st.id===craftSelectedId?" selected":""}" role="button" tabindex="0" aria-pressed="${st.id===craftSelectedId}" data-action="selectCraftRecipe" data-recipe-id="${esc(st.id)}" data-craft-card data-craftable="${st.canCraft?1:""}" data-item-info-name="${esc(displayName)}" data-search="${esc((displayName+" "+Object.keys(st.cost).join(" ")).toLowerCase())}">
          ${icon}
          <div class="hubCraftCellMain">
            <strong>${esc(displayName)}</strong>
            ${sub?`<span>${esc(sub)}</span>`:""}
          </div>
        </div>`;
    }).join("");

    // 下部: 選択中レシピの情報と製作。素材は所持数/必要数、
    // 不足は色で分かる。説明文は増やさず状態表示だけ。
    const detail=selected?(()=>{
      const {r,st}=selected;
      const displayName=recipeDisplayName(String(r?.name||""));
      const wished=wishlistRecipeAdded(st.id);
      const chips=Object.entries(st.cost).map(([n,c])=>{
        const owned=available(n);
        return `<span class="hubCraftChip${owned<c?" lack":""}">${esc(n)} <i>${owned}/${c}</i></span>`;
      }).join("")||`<span class="hubCraftChip">素材なし</span>`;
      const duration=window.EFRBaseCore?.formatCraftHours?.(
        window.EFRBaseCore?.craftDurationForRecipe?.(st.id)
      )||"";
      const icon=A()?.itemIconMarkup?.({name:String(r?.output?.name||displayName)},true)||"";
      const massChip=r?.coreMassProduction
        ? `<span class="hubRecipeStatus">量産 ×${Number(r.coreMassProduction.outputCount)||1}</span>`
        : "";
      return `
      <section class="hubCraftDetail" data-item-info-name="${esc(displayName)}">
        <div class="hubCraftDetailHead">
          ${icon}
          <div class="hubCraftDetailName">
            <strong>${esc(displayName)}</strong>
            ${duration||st.status?`<span>${[duration?"約"+duration:"",st.status].filter(Boolean).map(esc).join(" · ")}</span>`:""}
          </div>
          <button type="button" class="hubCraftWish${wished?" on":""}" data-action="wishlistRecipe" data-recipe-id="${esc(st.id)}" title="${wished?"欲しいもの解除":"欲しいものに追加"}" aria-label="${wished?"欲しいもの解除":"欲しいものに追加"}">${wished?"★":"☆"}</button>
        </div>
        <div class="hubCraftCost">${chips}${massChip}</div>
        <div class="hubCraftActions">
          <input type="number" data-craft-quantity min="1" max="99" value="1" inputmode="numeric" aria-label="回数">
          <button type="button" data-action="craftQueueAdd" data-recipe-id="${esc(st.id)}" ${st.canCraft?"":"disabled"}>キュー</button>
          <button type="button" data-action="craft" data-recipe-id="${esc(st.id)}" ${st.canCraft?"":"disabled"}>製作</button>
        </div>
      </section>`;
    })():"";

    const queue=queueRows.length?`
        <section class="hubCraftQueue">
          <h4>製作キュー（${queueUnits}回）</h4>
          ${queueRows.map((job,index)=>{
            const quantity=Math.max(1,Number(job.quantity)||1);
            const recipe=recipes.find(entry=>entry?.id===job.recipeId||entry?.name===job.name);
            const facilityKey=String(recipe?.facility||"");
            const requiredLevel=Math.max(1,Math.floor(Number(recipe?.level)||1));
            const facilityName=facilityKey==="hand"?"手元":String(facilities()[facilityKey]?.name||facilityKey||"担当設備");
            const facilityStatus=!recipe
              ? "レシピ不明"
              : facilityKey!=="hand"&&!facilityBuilt(facilityKey)
                ? facilityName+"が未設置"
                : facilityKey!=="hand"&&facilityLevel(facilityKey)<requiredLevel
                  ? facilityName+" Lv."+requiredLevel+"が必要"
                  : "";
            return `<div class="hubCraftQueueRow">
              <span>${index+1}. ${esc(recipeDisplayName(job.name))} ×${quantity}</span>
              <small data-craft-remaining-id="${esc(job.id)}">残り約${esc(window.EFRBaseCore?.formatCraftHours?.(job.remainingHours)||"")}</small>
              ${facilityStatus?`<small class="hubRecipeStatus">${esc(facilityStatus)}</small>`:""}
              <button type="button" data-action="craftQueueCancel" data-queue-index="${index}">取り消し</button>
            </div>`;
          }).join("")}
        </section>`:"";

    const menuMark=(craftQuery||craftOnlyCraftable)?" ●":"";
    return `
      <div class="hubSection hubCraftSection">
        <div class="hubCraftHead">
          <h3>クラフト <small>長押しで詳細</small></h3>
          <button type="button" class="hubCraftMenuToggle" data-action="craftToggleMenu" aria-expanded="${!craftMenuCollapsed}" aria-controls="hubCraftMenu">台・検索${menuMark} ${craftMenuCollapsed?"▼":"▲"}</button>
        </div>
        <div id="hubCraftMenu" class="hubCraftMenu${craftMenuCollapsed?" collapsed":""}">
          <div class="hubCraftTabs" role="group" aria-label="台">${tabs}</div>
          <div class="hubCraftTools">
            <input type="search" data-craft-search placeholder="レシピ名・素材名で検索" value="${esc(craftQuery)}">
            <button type="button" data-action="craftToggleCraftable" class="${craftOnlyCraftable?"active":""}">作れるものだけ</button>
          </div>
        </div>
        <div class="hubCraftGrid">${cells||`<p>この台で作れるものはありません。</p>`}</div>
        ${detail}
        ${queue}
      </div>
    `;
  }

  function renderShop(){
    if(!facilityBuilt("shop"))return renderFacilityUnavailable("shop");
    const a=A();
    const money=currency();
    const purchaseProducts=window.EFRBaseCore?.shopProducts?.()||[];
    const storeOrder=["雑貨屋","料理屋","武具屋","魔法店","汚染商会"];
    const stores=storeOrder.filter(store=>purchaseProducts.some(product=>product.store===store));
    const activeStore=stores.includes(shopStore)?shopStore:(stores[0]||"雑貨屋");
    if(shopStore!==activeStore)shopStore=activeStore;
    const mode=shopMode==="sell"?"sell":"buy";
    const storeProducts=mode==="buy"
      ? purchaseProducts.filter(product=>product.store===activeStore)
      : purchaseProducts;
    const saleTargets=storageSellTargets();
    const purchaseCategory=product=>product?.category==="回復"?"回復品":String(product?.category||"その他");
    const saleCategory=item=>{
      const kind=typeof item==="string"?"material":String(item?.kind||"");
      return ({
        material:"素材",
        ammo:"弾薬",
        heal:"回復品",
        mpRestore:"回復品",
        weapon:"武器",
        firearm:"武器",
        armor:"防具",
        backpack:"バッグ",
        weaponPart:"武器パーツ",
        pet:"ペット",
        key:"鍵",
        blueprint:"設計図",
        loot:"貴重品",
        repair:"修理",
        tool:"工具",
        relic:"遺物"
      })[kind]||"その他";
    };
    const categoryOrder=["素材","弾薬","回復品","武器","防具","杖","遺物","バッグ","武器パーツ","ペット","鍵","設計図","貴重品","修理","工具","その他"];
    const availableCategories=new Set(
      mode==="buy"
        ? storeProducts.map(purchaseCategory)
        : saleTargets.map(target=>saleCategory(target.item))
    );
    const categories=[
      ...categoryOrder.filter(category=>availableCategories.has(category)),
      ...Array.from(availableCategories).filter(category=>!categoryOrder.includes(category))
    ];
    const selectedCategory=categories.includes(shopCategory)?shopCategory:"all";
    if(shopCategory!==selectedCategory)shopCategory=selectedCategory;
    const total=mode==="buy"?storeProducts.length:saleTargets.length;
    const categoryCount=category=>mode==="buy"
      ? storeProducts.filter(product=>purchaseCategory(product)===category).length
      : saleTargets.filter(target=>saleCategory(target.item)===category).length;
    const categoryButtons=[
      `<button type="button" data-action="setShopCategory" data-category="all" class="${selectedCategory==="all"?"active":""}" aria-pressed="${selectedCategory==="all"}">すべて (${total})</button>`,
      ...categories.map(category=>`<button type="button" data-action="setShopCategory" data-category="${esc(category)}" class="${selectedCategory===category?"active":""}" aria-pressed="${selectedCategory===category}">${esc(category)} (${categoryCount(category)})</button>`)
    ].join("");
    const visibleProducts=mode==="buy"
      ? storeProducts.filter(product=>selectedCategory==="all"||purchaseCategory(product)===selectedCategory)
      : [];
    const visibleSaleTargets=mode==="sell"
      ? saleTargets.filter(target=>selectedCategory==="all"||saleCategory(target.item)===selectedCategory)
      : [];

    return `
      <div class="hubSection">
        <h3>ショップ <small>長押しで詳細</small></h3>
        <div class="hubInfoCard">
          <strong>所持金：${money}</strong>
          <strong>核：${window.EFRBaseCore?.coreCount?.()||0}</strong>
        </div>

        <div class="hubShopModeSwitch" role="group" aria-label="購入と売却の切り替え">
          <button type="button" data-action="setShopMode" data-mode="buy" class="${mode==="buy"?"active":""}" aria-pressed="${mode==="buy"}">購入</button>
          <button type="button" data-action="setShopMode" data-mode="sell" class="${mode==="sell"?"active":""}" aria-pressed="${mode==="sell"}">売却</button>
        </div>

        <section class="hubSection">
          <h4>${mode==="buy"?"商品を購入":"アイテムを売却"}</h4>
          ${mode==="buy"?`
          <div class="hubShopCategorySwitch" role="group" aria-label="店">
            ${stores.map(store=>`<button type="button" data-action="setShopStore" data-store="${esc(store)}" class="${store===activeStore?"active":""}" aria-pressed="${store===activeStore}">${esc(store)}</button>`).join("")}
          </div>`:""}
          <div class="hubShopCategorySwitch" role="group" aria-label="商品カテゴリ">
            ${categoryButtons}
          </div>
          <div class="hubRecipeGrid">
            ${mode==="buy"
              ? visibleProducts.length
                ? visibleProducts.map(product=>{
                    const item=product.item;
                    const amount=item?.kind==="ammo"||item?.kind==="material"
                      ? Math.max(1,Number(item.amount||1))
                      : 1;
                    const corePrice=Number(product.corePrice||0);
                    const ownedCores=window.EFRBaseCore?.coreCount?.()||0;
                    const enoughMoney=corePrice>0
                      ? ownedCores>=corePrice
                      : money>=Number(product.price||0);
                    const canStore=!product.placeholder&&Boolean(window.EFRBaseCore?.canAddStashItems?.([item]));
                    const materialEntries=product.materialCost&&typeof product.materialCost==="object"
                      ? Object.entries(product.materialCost)
                      : [];
                    const materialsOk=materialEntries.every(
                      ([name,count])=>materialCount(name)>=Number(count||0)
                    );
                    const materialLine=materialEntries.length
                      ? `<small>必要素材：${materialEntries.map(([name,count])=>{
                          const owned=materialCount(name);
                          const lack=owned<Number(count||0);
                          return `${esc(name)} ×${count}（所持${owned}）${lack?" 不足":""}`;
                        }).join("、")}</small>`
                      : "";
                    const stockLine=product.placeholder
                      ? `<small>入荷まで あと${Number(product.restockIn||0)}日${window.EFRGarden?.waitLabelDays?.(product.restockIn)||""}</small>`
                      : product.stock===null||product.stock===undefined
                        ? ""
                        : `<small>在庫：${Number(product.stock||0)}</small>`;
                    const buttonLabel=product.placeholder
                      ? "入荷待ち"
                      : product.stock===0
                        ? "在庫切れ"
                        : canStore?(enoughMoney?(materialsOk?"購入":"素材不足"):(corePrice>0?"核不足":"所持金不足")):"倉庫満杯";
                    return `
                      <div class="hubRecipe" data-item-info-name="${esc(product.name)}" data-item-info-kind="${esc(item?.kind||"")}">
                        ${item?window.EFRItemIcons?.markup?.(item,true)||"":""}
                        <strong>${esc(product.name)}</strong>
                        <small>${esc(purchaseCategory(product))}${amount>1?" / ×"+amount:""}</small>
                        ${product.placeholder?"":corePrice>0
                          ? `<small>価格：核 ×${corePrice}（所持${ownedCores}）${gridSizeSuffix(item)}</small>`
                          : `<small>購入価格：${Number(product.price||0)}${gridSizeSuffix(item)}</small>`}
                        ${product.detailLine?`<small>${esc(product.detailLine)}</small>`:""}
                        ${materialLine}
                        ${stockLine}
                        <button type="button" data-action="purchaseShopProduct" data-product-id="${esc(product.id)}" ${!product.placeholder&&product.stock!==0&&enoughMoney&&canStore&&materialsOk?"":"disabled"}>${buttonLabel}</button>
                      </div>
                    `;
                  }).join("")
                : `<p class="hubShopEmpty">このカテゴリに購入できる商品はありません。</p>`
              : visibleSaleTargets.length
                ? visibleSaleTargets.map(target=>{
                    const item=target.item;
                    const amount=item?.kind==="ammo"||item?.kind==="material"
                      ? Math.max(1,Number(item.amount||1))
                      : 1;
                    const sourceLabel=target.source==="pet"?" / 動物ケージ":"";
                    return `
                      <div class="hubRecipe" data-item-info-name="${esc(itemName(item))}" data-item-info-kind="${esc(item?.kind||"")}">
                        ${window.EFRItemIcons?.markup?.(item,true)||""}
                        <strong>${esc(target.label)}</strong>
                        <small>${esc(saleCategory(item))}${amount>1?" / ×"+amount:""}${sourceLabel}</small>
                        <small>${target.protected?"売却保護中 / ":""}売却価格：${Number(target.price||0)}${gridSizeSuffix(item)}</small>
                        <button type="button" class="hubSellProtectBtn" data-action="toggleStorageSaleProtection" data-sell-type="${target.source}" data-index="${target.index??""}" data-pet-id="${esc(target.petId||"")}" title="${target.protected?"売却保護を解除":"売却保護"}" aria-label="${target.protected?"売却保護を解除":"売却保護"}" aria-pressed="${target.protected}">${target.protected?"🔒":"🔓"}</button>
                        <button type="button" data-action="sellShopTarget" data-target-key="${esc(target.key)}" ${target.protected?"disabled":""}>${target.protected?"売却保護中":"売却"}</button>
                      </div>
                    `;
                  }).join("")
                : `<p class="hubShopEmpty">このカテゴリに売却できるアイテムはありません。</p>`
            }
          </div>
        </section>
      </div>
    `;
  }

  function renderResearch(){
    if(!facilityBuilt("research"))return renderFacilityUnavailable("research");
    const a=A();
    const x=X();
    const recipes=x?.recipes||[];

    return `
      <div class="hubSection">
        <h3>研究所 <small>長押しで詳細</small></h3>
        <div class="hubRecipeGrid">
          ${recipes.filter(r=>r?.researchable!==false && x?.isResearchAvailable?.(r)).map(r=>{
            const id=String(r?.id||"");
            const cost=r?.cost||{};
            const done=Boolean(x?.isResearched?.(r));
            const level=Number(r?.level||1);
            const researchFacilityLevel=
              facilityLevel("research");
            const craftingFacilityLevel=
              facilityLevel(r?.facility);
            const researchFacilityOk=facilityBuilt("research")&&researchFacilityLevel>=level;
            const craftingFacilityIsBuilt=facilityBuilt(r?.facility);
            const craftingFacilityOk=craftingFacilityIsBuilt&&craftingFacilityLevel>=level;
            const materialsOk=Object.entries(cost)
              .every(([n,c])=>materialCount(n)>=c);

            const canResearch=
              Boolean(id)&&!done&&researchFacilityOk&&craftingFacilityOk&&materialsOk;

            const status=
              !id
                ? "レシピID不正"
                : done
                  ? "研究済み"
                  : !researchFacilityOk
                    ? "研究所 Lv."+level+"が必要"
                    : !craftingFacilityIsBuilt
                      ? (facilities()[r?.facility]?.name||r?.facility)+"が未建設"
                      : !craftingFacilityOk
                        ? (facilities()[r?.facility]?.name||r?.facility)+" Lv."+level+"が必要"
                        : !materialsOk
                        ? "研究素材不足"
                        : "研究する";

            return `
              <div class="hubRecipe" data-item-info-name="${esc(recipeDisplayName(r?.name||""))}">
                <strong>${esc(r?.name||"")}</strong>
                <small>研究所 Lv.${level} / ${esc(facilities()[r?.facility]?.name||r?.facility)} Lv.${level}</small>
                <small>${Object.entries(cost)
                  .map(([n,c])=>`${esc(n)} ×${c}（所持 ${materialCount(n)}）`)
                  .join(" / ") || "研究素材なし"}</small>
                <button
                  data-action="${craftingFacilityIsBuilt?"research":"facilityPlace"}"
                  data-key="${esc(r?.facility||"workbench")}"
                  data-recipe-id="${esc(id)}"
                  ${canResearch||!craftingFacilityIsBuilt?"":"disabled"}>
                  ${craftingFacilityIsBuilt?status:(facilities()[r?.facility]?.name||r?.facility)+"を拠点に建設"}
                </button>
                <button
                  data-action="wishlistRecipe"
                  data-recipe-id="${esc(id)}">
                  ${wishlistRecipeAdded(id)?"欲しいもの解除":"欲しいものに追加"}
                </button>
              </div>`;
          }).join("")}
        </div>
      </div>
    `;
  }

  function renderUpgrade(){
    if(!facilityBuilt("maintenance"))return renderFacilityUnavailable("maintenance");
    const a=A();
    const eq=a.save.equipment || {};
    const limits=X()?.maintenanceLimits?.()||{level:0,maxLevel:0,maxRarity:0};
    const rarityLabels=["","コモン","アンコモン","レア","エピック","レジェンダリー"];

    const slots=[
      ["weapon1","武器1"],
      ["weapon2","武器2"],
      ["head","頭"],
      ["chest","胴"],
      ["legs","足"],
      ["backpack","バッグ"]
    ];

    return `
      <div class="hubSection">
        <h3>整備台・修理・装備改造</h3>
        <p>整備台Lv.${limits.level} / 強化上限 Lv.${limits.maxLevel||"未解放"}・${limits.maxRarity?rarityLabels[limits.maxRarity]:"未解放"}（失敗時は素材消費のみ）</p>

        <div class="hubUpgradeGrid">
          ${slots.map(([slot,label])=>{
            const x=eq[slot];

            if(!x){
              return `
                <div class="hubUpgrade">
                  <strong>${label}</strong>
                  <span></span>
                </div>
              `;
            }

            const durability=
              x.maxDurability
                ? `${x.durability??x.maxDurability}/${x.maxDurability}`
                : "耐久値なし";

            const isWeapon=
              x.kind==="weapon" ||
              x.kind==="firearm";

            const isArmor=
              x.kind==="armor";

            const isBackpack=
              x.kind==="backpack";

            const isProgressionTarget=
              isWeapon || isArmor || isBackpack;

            const hasLevel=
              isWeapon || isArmor;

            const level=
              isArmor
                ? Number(x.armorLevel||1)
                : Number(x.weaponLevel||1);

            const rarity=
              isProgressionTarget
                ? Number(x.rarity||1)
                : 1;

            const rarityName=
              isArmor
                ? (a.armorRarityName?.(rarity)||"コモン")
                : isBackpack
                  ? (a.backpackRarityName?.(rarity)||"コモン")
                  : (a.weaponRarityName?.(rarity)||"コモン");

            const levelMax=limits.maxLevel;
            const rarityMax=limits.maxRarity;
            const levelChance=hasLevel&&level<levelMax
              ? (X()?.equipmentUpgradeChance?.("level",level+1)??null)
              : null;
            const rarityChance=isProgressionTarget&&rarity<rarityMax
              ? (X()?.equipmentUpgradeChance?.("rarity",rarity+1)??null)
              : null;

            // 解放条件は無効ボタン側にだけ出す。素材コストは強化できる時だけ。
            const levelCost=
              hasLevel && level<levelMax
                ? (
                    isArmor
                      ? formatUpgradeCost(X()?.armorLevelCost?.(level+1,x)||{})
                      : formatUpgradeCost(X()?.weaponLevelCost?.(level+1,x)||{})
                  )
                : "";

            const rarityCost=
              isProgressionTarget && rarity<rarityMax
                ? (
                    isArmor
                      ? formatUpgradeCost(X()?.armorRarityCost?.(rarity+1,x)||{})
                      : isBackpack
                        ? formatUpgradeCost(X()?.backpackRarityCost?.(rarity+1,x)||{})
                        : formatUpgradeCost(X()?.weaponRarityCost?.(rarity+1,x)||{})
                  )
                : "";

            const levelButtonLabel=
              level<levelMax
                ? "Lv."+(level+1)+"へ"
                : level>=10
                  ? "Lv.最大"
                  : "Lv強化は整備台Lv."+
                    maintenanceUnlockLevel("level",levelMax+1)+"が必要";

            const infusionInfos=["毒性核","エネルギー核","変異核"]
              .map(coreName=>X()?.coreInfusionInfo?.(slot,coreName))
              .filter(info=>info?.target);
            const infusionCurrent=infusionInfos[0]?.currentLabel||"";

            const rarityButtonLabel=
              rarity<rarityMax
                ? "レア度"+(rarity+1)+"へ"
                : rarity>=5
                  ? "レア度最大"
                  : "レア度強化は整備台Lv."+
                    maintenanceUnlockLevel("rarity",rarityMax+1)+"が必要";

            return `
              <div class="hubUpgrade">
                <strong>${label}</strong>
                <span>${esc(itemName(x))}</span>

                ${
                  isProgressionTarget
                    ? `
                      <small>
                        ${
                          hasLevel
                            ? `Lv.${level}${levelMax?"/"+levelMax:""} / `
                            : ""
                        }${esc(rarityName)}
                        ${
                          isBackpack
                            ? ` / 容量${esc(a.equippedBackpack?.(x)?.capacity||x.capacity||0)}`
                            : ""
                        }
                      </small>
                    `
                    : ""
                }

                <small>${durability}</small>

                ${!isBackpack ? repairButtonHtml(slot) : ""}

                ${
                  isProgressionTarget
                    ? `
                      ${
                        hasLevel
                          ? `
                            <button
                              data-action="equipmentLevel"
                              data-kind="${isArmor?"armor":"weapon"}"
                              data-slot="${slot}"
                              ${level<levelMax?"":"disabled"}>
                              ${esc(levelButtonLabel)}
                            </button>

                            ${levelCost?`<small>${esc(levelCost)}</small>`:""}
                            ${levelChance!==null?`<small>成功率 ${levelChance}%（失敗時は素材消費）</small>`:""}
                          `
                          : ""
                      }

                      <button
                        data-action="equipmentRarity"
                        data-kind="${isBackpack?"backpack":isArmor?"armor":"weapon"}"
                        data-slot="${slot}"
                        ${rarity<rarityMax?"":"disabled"}>
                        ${esc(rarityButtonLabel)}
                      </button>

                      ${rarityCost?`<small>${esc(rarityCost)}</small>`:""}
                      ${rarityChance!==null?`<small>成功率 ${rarityChance}%（失敗時は素材消費）</small>`:""}

                      ${
                        infusionInfos.length
                          ? `
                            <small>${infusionCurrent?esc(infusionCurrent):"核付与なし"} / 整備台Lv.4</small>
                            ${infusionInfos.map(info=>`
                              <button
                                data-action="coreInfusion"
                                data-slot="${slot}"
                                data-core="${esc(info.coreName)}"
                                ${info.canInfuse?"":"disabled"}>
                                ${esc(info.coreName)}で付与（所持${info.owned}）
                              </button>
                            `).join("")}
                          `
                          : ""
                      }

                      ${wishlistUpgradeControls(slot,x,false)}
                    `
                    : `
                      <small>この装備はLv/レア度改造の対象外です</small>
                    `
                }
              </div>
            `;
          }).join("")}
        </div>

        <div class="hubSection">
          <h3>武器パーツ改造</h3>

          <div class="hubUpgradeGrid">
            ${(A()?.save?.stash||[])
              .map((part,index)=>({
                part,
                index
              }))
              .filter(entry=>entry.part?.kind==="weaponPart")
              .map(({part,index})=>{
              const rarity=Math.max(
                1,
                Math.min(5,Number(part?.rarity||1))
              );
              const max=rarity>=rarityMax;
              const target=rarity+1;
              const capLabel=rarity>=5
                ? "レア度最大"
                : "レア度強化は整備台Lv."+
                  maintenanceUnlockLevel("rarity",rarityMax+1)+"が必要";
              const cost=max
                ? null
                : X()?.weaponRarityCost?.(target,part)||{};
              const chance=max
                ? null
                : (X()?.equipmentUpgradeChance?.("rarity",target)??null);

              const costText=max
                ? ""
                : formatUpgradeCost(cost);

              return `
                <div class="hubUpgrade">
                  <strong>${esc(weaponPartName(part))}</strong>
                  <span>${esc(weaponPartSlotName(weaponPartDefinition(part)?.slot||""))}</span>
                  <small>
                    レア度：
                    ${esc(
                      window.EFRBaseParts?.rarityName?.(rarity)||
                      "コモン"
                    )}
                    (${rarity}/5)
                  </small>

                  <button
                    data-action="weaponPartRarity"
                    data-index="${index}"
                    ${max?"disabled":""}>
                    ${max?capLabel:"レア度"+target+"へ"}
                  </button>

                  ${costText?`<small>${esc(costText)}</small>`:""}
                  ${chance!==null?`<small>成功率 ${chance}%（失敗時は素材消費）</small>`:""}
                </div>
              `;
              }).join("") || `
              <div class="hubUpgrade">
                <span>所持している武器パーツはありません</span>
              </div>
            `}
          </div>
        </div>

        <div class="hubSection">
          <h3>装備分解（整備台Lv.1）</h3>
          <div class="hubUpgradeGrid">
            ${
              limits.level<1
                ? `<div class="hubUpgrade"><span>整備台Lv.1で解放</span></div>`
                : (A()?.save?.stash||[])
                  .map((item,index)=>({item,index}))
                  .filter(({item})=>X()?.isDismantleTarget?.(item))
                  .map(({item,index})=>{
                    const rarity=Math.max(1,Math.min(5,Number(item?.rarity||1)));
                    const hasLevel=window.EFRSpecTables.LEVELED_GEAR_KIND_SET.has(item?.kind);
                    const level=item?.kind==="armor"?Number(item.armorLevel||1):Number(item?.weaponLevel||1);
                    const detail=(hasLevel?"Lv."+level+" / ":"")+(rarityLabels[rarity]||"コモン");
                    const yieldText=X()?.dismantleYieldText?.(item)||"素材";
                    const blockReason=X()?.dismantleBlockReason?.(item)||"";
                    return `
                      <div class="hubUpgrade">
                        <strong>${esc(itemName(item))}</strong>
                        <small>${esc(detail)}</small>
                        <small>${blockReason?esc(blockReason):"回収："+esc(yieldText)}</small>
                        <button data-action="dismantleEquipment" data-index="${index}" ${blockReason?"disabled":""}>${blockReason?"準備が必要":"分解"}</button>
                      </div>
                    `;
                  }).join("")||`<div class="hubUpgrade"><span>分解できる装備はありません</span></div>`
            }
          </div>
        </div>
      </div>
    `;
  }

  // 次の拠点強化に必要な素材（出撃準備で「今必要な物」として見せる）
  function facilityNeedsRows(){
    const core=window.EFRBaseCore;
    if(!core?.facilities||!core?.facilityCost)return [];
    const rows=[];
    for(const [key,f] of Object.entries(core.facilities)){
      if(f.always)continue;
      const cost=core.facilityCost(key)||{};
      const names=Object.keys(cost);
      if(!names.length)continue;
      const lv=Number(core.facilityLevel?.(key)||0);
      const missing=names
        .map(name=>({name,lack:Number(cost[name]||0)-materialCount(name)}))
        .filter(m=>m.lack>0);
      const locked=Number(ensureBase()?.level||1)<Number(f.unlock||1);
      rows.push({
        key,
        name:String(f?.name||key),
        lv,
        nextLv:lv+1,
        locked,
        unlock:Number(f.unlock||1),
        ready:missing.length===0&&!locked,
        missing,
        lackTotal:missing.reduce((sum,m)=>sum+m.lack,0)
      });
    }
    rows.sort((a,b)=>
      (a.ready===b.ready?0:a.ready?-1:1)||
      (a.missing.length-b.missing.length)||
      (a.lackTotal-b.lackTotal)
    );
    return rows;
  }

  function renderFacilityNeedsPreview(target){
    if(!target)return null;
    const rows=facilityNeedsRows().slice(0,5);
    if(!rows.length){
      target.innerHTML="";
      return null;
    }
    target.innerHTML=`
      <div class="efrWishlistPreviewMaterials">
        <strong class="efrWishlistPreviewMaterialsTitle">次の拠点強化に必要な素材</strong>
        ${rows.map(row=>`
          <div class="efrWishlistPreviewMaterial">
            <span>
              <strong>${esc(row.name)}</strong>
              <small>Lv.${row.lv} → Lv.${row.nextLv}</small>
            </span>
            <strong class="efrWishlistPreviewProgress">
              ${row.ready
                ? `<em class="ready">強化できます</em>`
                : row.locked
                  ? `拠点Lv.${row.unlock}で強化解放`
                  : row.missing.map(m=>`${esc(m.name)} あと${m.lack}`).join("・")}
            </strong>
          </div>
        `).join("")}
      </div>
    `;
    return target;
  }

  function renderWishlistPreview(target,carriedItems=[]){
    if(!target)return null;

    const a=A();
    const list=Array.isArray(a?.save?.wishlist)
      ? a.save.wishlist
      : [];
    const recipes=X()?.recipes||[];
    const carried={};
    const totals={};

    for(const item of Array.isArray(carriedItems)?carriedItems:[]){
      if(
        typeof item!=="string" &&
        item?.kind!=="material" &&
        item?.kind!=="loot"
      ){
        continue;
      }

      const name=String(
        typeof item==="string"
          ? item
          : item?.name||""
      );

      if(!name)continue;

      carried[name]=
        Number(carried[name]||0)+
        Math.max(
          1,
          Number(
            typeof item==="string"
              ? 1
              : item.amount||1
          )
        );
    }

    const goals=list.map(entry=>{
      let title="";
      let detail="";
      let cost={};

      if(entry?.type==="recipe"){
        const recipe=recipes.find(item=>
          String(item?.id||"")===String(entry.recipeId||"")
        );

        title=recipeDisplayName(recipe?.name)||"レシピ未確認";
        detail=recipe
          ? recipe.facility==="hand"
            ? ""
            : `${facilities()[recipe.facility]?.name||recipe.facility||"クラフト"} Lv.${Number(recipe.level||1)}`
          : "現在のレシピ一覧にありません";
        cost=recipe?.cost||{};
      }else if(entry?.type==="upgrade"){
        const result=wishlistUpgradeCost(entry);
        const item=a?.save?.equipment?.[entry.slot];

        title=String(entry.itemName||"装備");
        detail=entry.mode==="level"
          ? `Lv.${result.current||"?"} → Lv.${result.target||entry.target} · ${result.status}`
          : `${wishlistRarityName(item,result.target||entry.target)} · ${result.status}`;
        cost=result.cost||{};
      }else{
        return null;
      }

      for(const [name,count] of Object.entries(cost)){
        totals[name]=Number(totals[name]||0)+Number(count||0);
      }

      return {title,detail};
    }).filter(Boolean);

    const materialRows=Object.entries(totals).map(([name,count])=>{
      const stored=materialCount(name);
      const inBag=Number(carried[name]||0);
      const secured=stored+inBag;
      const missing=Math.max(0,Number(count||0)-secured);

      return `
        <div class="efrWishlistPreviewMaterial">
          <span>
            <strong>${esc(name)}</strong>
            <small>倉庫 ${stored} · 携行 ${inBag}</small>
          </span>
          <strong class="efrWishlistPreviewProgress">
            ${secured}/${count}
            <em class="${missing?"missing":"ready"}">
              ${missing?`不足 ${missing}`:"充足"}
            </em>
          </strong>
        </div>
      `;
    });

    const missingTotal=Object.entries(totals).reduce(
      (sum,[name,count])=>
        sum+
        Math.max(
          0,
          Number(count||0)-
          materialCount(name)-
          Number(carried[name]||0)
        ),
      0
    );

    target.innerHTML=`
      <div class="efrWishlistPreviewGoals">
        ${
          goals.length
            ? goals.map(goal=>`
                <article class="efrWishlistPreviewGoal">
                  <strong>${esc(goal.title)}</strong>
                  <small>${esc(goal.detail)}</small>
                </article>
              `).join("")
            : `<div class="efrWishlistPreviewEmpty">
                 欲しいものが未登録です。拠点で目標を登録すると、探索中にも必要素材を確認できます。
               </div>`
        }
      </div>
      <div class="efrWishlistPreviewMaterials">
        <strong class="efrWishlistPreviewMaterialsTitle">素材の進捗</strong>
        ${
          materialRows.length
            ? materialRows.join("")
            : `<div class="efrWishlistPreviewEmpty">
                 ${list.length?"必要素材の不足はありません。":"目標を登録すると必要素材が表示されます。"}
               </div>`
        }
      </div>
    `;

    return {
      goalCount:list.length,
      missingTotal
    };
  }

  function refreshStats(){
    const a=A();
    const stats=document.getElementById("efrHubStats");
    if(!a||!stats)return;

    const base=ensureBase();
    const stash=Array.isArray(a.save.stash)?a.save.stash:[];
    const stashUsed=window.EFRGrid?.used?.(stash) ?? stash.length;
    stats.textContent=
      `所持金 ${currency()} / 脱出 ${a.save.escapes||0}回 / 拠点Lv.${base?.level ?? 1} / 倉庫Lv.${window.EFRBaseCore?.warehouseLevel?.()||1} ${stashUsed}/${storageCapacity()}マス`;
    const clockEl=document.querySelector("#efrHubPanel [data-efr-clock]");
    if(clockEl)clockEl.textContent=window.EFRGarden?.clockDisplay?.()||"";
  }

  function render(){
    ensure();
    applyHubMenuCollapsed();

    const a=A();
    if(!a)return;

    const tabChanged=lastRenderedTab!==tab;
    lastRenderedTab=tab;
    window.EFRLoadout?.unmountInline?.();

    // ステータス表示の失敗で画面全体（セーブ管理のボタン等）を
    // 道連れにしない。以前は base 未初期化時の例外で render が
    // 止まり、ボタンが一切出なくなる不具合があった（2026-11-26）。
    try{ refreshStats(); }catch(err){ console.error(err); }

    if(tab==="character")hubMode="status";
    if(hubMode==="status")tab="character";
    panel.dataset.mode=hubMode;

    const title=document.getElementById("efrHubTitle");
    if(title)title.textContent=hubMode==="status"?"ステータス":"拠点";

    panel.querySelectorAll(".efrHubTabs [data-tab]").forEach(b=>{
      b.classList.toggle("active",b.dataset.tab===tab);
      // タブ帯の横寄せだけ行う。scrollIntoViewは縦にも寄せて、
      // 深い位置で操作した時に画面が上へ飛ぶため使わない。
      if(tabChanged&&b.dataset.tab===tab){
        const bar=b.parentElement;
        if(bar&&bar.scrollWidth>bar.clientWidth){
          bar.scrollLeft=Math.max(0,b.offsetLeft-(bar.clientWidth-b.offsetWidth)/2);
        }
      }
    });

    const content=document.getElementById("efrHubContent");

    if(tab==="base")content.innerHTML=renderBase();
    if(tab==="commissions")content.innerHTML=window.EFRCommissions?.renderBoard?.()||"";
    if(tab==="storage")content.innerHTML=renderStorage();
    if(tab==="craft"){
      // 選択・製作での再描画でグリッドが先頭へ飛ばないよう保つ。
      const prevGrid=content.querySelector(".hubCraftGrid");
      if(prevGrid)craftGridScroll=prevGrid.scrollTop;
      content.innerHTML=renderCraft();
      applyCraftFilter();
      const grid=content.querySelector(".hubCraftGrid");
      if(grid)grid.scrollTop=craftGridScroll;
    }
    if(tab==="shop")content.innerHTML=renderShop();
    if(tab==="market")content.innerHTML=facilityBuilt("market")
      ? (window.EFRMarket?.render?.()||"")
      : renderFacilityUnavailable("market");
    if(tab==="research")content.innerHTML=renderResearch();
    if(tab==="museum")content.innerHTML=window.EFRMuseum?.render?.()||"";
    if(tab==="upgrade")content.innerHTML=renderUpgrade();
    if(tab==="wishlist")content.innerHTML=renderWishlist();
    if(tab==="character")content.innerHTML=renderCharacter();
    if(tab==="skill")content.innerHTML=renderSkill();
    if(tab==="pet")content.innerHTML=renderPet();
    if(tab==="garden")content.innerHTML=renderGarden();
    if(tab==="relic")content.innerHTML=window.EFRRelic?.render?.()||"";
    if(tab==="keyRegistry")content.innerHTML=window.EFRKeyRegistry?.render?.()||"";

    if(tab==="storage"){
      const mount=content.querySelector("#efrLoadoutMount");
      const inlineMounted=Boolean(
        mount && window.EFRLoadout?.mountInline?.(mount)
      );

      if(!inlineMounted){
        const gridSelIndex=storageGridSelIndex();
        content.querySelectorAll(".efrSlotItem").forEach(element=>{
          const index=Number(element.dataset.gridItemIndex);
          element.classList.toggle(
            "efrSelected",
            gridSelIndex===index
          );
        });
      }
    }

    window.EFRPet?.mountPetIcons?.(
      content
    );

    const loadout=content.querySelector("[data-open-loadout]");
    if(loadout){
      tap(
        loadout,
        ()=>{
          close();
          window.EFRLoadout?.open();
        }
      );
    }

    if(tabChanged)resetHubScroll();
  }

  // 開いた時とタブ切替時だけスクロールを先頭に戻す。タブ内の
  // 操作（購入など）での再描画では呼ばないので、位置は保たれる。
  // 前回のスクロール位置が残ると、固定ヘッダーの下にタブや
  // 先頭のカードが半分隠れた状態で開いてしまうため。
  function resetHubScroll(){
    const win=panel?.querySelector(".efrHubWindow");
    if(win)win.scrollTop=0;
    const content=document.getElementById("efrHubContent");
    if(content)content.scrollTop=0;
  }

  function open(requestedTab="garden"){
    ensure();
    hubMode=requestedTab==="character"?"status":"base";
    tab=window.EFRSpecTables.HUB_TABS.includes(requestedTab)
      ? requestedTab
      : "garden";
    render();
    panel.classList.remove("hidden");
    resetHubScroll();
  }

  function openWishlist(){
    ensure();
    hubMode="base";
    tab="wishlist";
    render();
    panel.classList.remove("hidden");
    resetHubScroll();
  }

  function close(){
    window.EFRLoadout?.unmountInline?.();
    panel?.classList.add("hidden");
  }

  ensure();

  window.EFRHub={
    open,
    openWishlist,
    close,
    render,
    renderWishlistPreview,
    renderFacilityNeedsPreview,
    storageCapacity,
    refreshStats,
    openWeaponDetail,
    openItemDetail,
    openItemInfo,
    isValuableDetailItem,
    openPetDetail
  };

})();
