(function(){
  "use strict";

  const G=()=>window.EFRGame;
  let filter="all";
  let inlineHost=null;

  // 選択は共通層の選択ストア（段4: EFRItemUI.selection）に置く。
  // 形は { surface, item, slot?, index?, petId?, caseSlot? }。
  // index を保持するのは鍵保管だけ（位置そのものが同一性のため）
  // で、それ以外は item の実参照から都度導出する。
  function selGet(){
    return window.EFRItemUI?.selection?.get?.() || null;
  }

  function selSet(next){
    const store=window.EFRItemUI?.selection;

    if(!store)return;

    if(next)store.set(next);
    else store.clear();
  }


  function clone(x){
    return x ? JSON.parse(JSON.stringify(x)) : x;
  }

  function petReference(pet){
    if(!pet?.id){
      return null;
    }

    return {
      kind:"pet",
      petId:pet.id,
      name:pet.name,
      type:pet.type,
      gridW:2,
      gridH:2,
      slots:4,
      weight:0
    };
  }

  function normalizePetReference(item){
    if(
      item?.kind!=="pet" ||
      !item.petId
    ){
      return item;
    }

    const pet=
      (G().save.animals||[])
        .find(
          animal=>
            String(animal?.id||"")===
            String(item.petId)
        );

    return pet
      ? petReference(pet)
      : item;
  }

  function stashCapacity(){
    // 容量の正本は EFRBaseCore.storageCapacity（倉庫レベル式）。
    return Number(
      window.EFRBaseCore?.storageCapacity?.() ||
      window.EFRHub?.storageCapacity?.() ||
      40
    );
  }


  function name(x){
    return typeof x==="string"
      ? x
      : (x?.name || x?.type || "不明なアイテム");
  }

  function equipmentIcon(item,slot){
    return G().equipmentIcon?.(item,slot) || (
      slot==="head"
        ? "🪖"
        : slot==="chest"
          ? "🦺"
          : slot==="legs"
            ? "🥾"
            : slot==="backpack"
              ? "🎒"
              : "⚔️"
    );
  }

  function escPetTypeName(type){
    const petType=
      window.EFRPet?.PET_TYPES?.[type];

    return String(
      petType?.name ||
      type ||
      "不明"
    )
      .replace(/&/g,"&amp;")
      .replace(/</g,"&lt;")
      .replace(/>/g,"&gt;")
      .replace(/"/g,"&quot;");
  }

  function kind(x){
    if(typeof x==="string") return "material";
    return x?.kind || "item";
  }

  function slot(x){
    if(typeof x==="string") return null;
    // ペットだけは loadout 固有の "pet"（装備可否・行き先は
    // 呼び出し側の分岐が決める）。
    if(x.kind==="pet") return "pet";
    // 自然な装備先の正本は game.js の equipmentSlotForItem
    // （EFRItemOps.naturalSlot 経由、段6）。
    const natural=window.EFRItemOps?.naturalSlot?.(x);
    if(natural) return natural;
    if(x.kind==="weapon" || x.kind==="firearm" || x.magicStaff) return "weapon";
    if(x.kind==="throwable") return "weapon";
    if(x.kind==="armor") return x.slotType || "chest";
    if(x.kind==="backpack") return "backpack";
    return null;
  }

  function itemAttack(item){
    if(
      !item ||
      (
        item.kind!=="weapon" &&
        item.kind!=="firearm"
      )
    ){
      return null;
    }

    const c=clone(item);

    window.EFRBaseParts?.normalizeWeapon?.(c);

    const damage=Number(c?.damage||0);

    return Number.isFinite(damage)
      ? damage
      : null;
  }

  function itemWeightOf(item){
    if(!item)return 0;

    let target=item;

    if(item.kind==="firearm"){
      target=clone(item);
      window.EFRBaseParts?.normalizeWeapon?.(target);
    }

    const w=Number(
      G()?.itemWeight?.(target) ??
      target?.weight ??
      0
    );

    return Number.isFinite(w) ? w : 0;
  }

  function renderLoadoutTotals(){
    const el=
      document.getElementById("loadoutTotals");

    if(!el)return;

    const equipment=
      G()?.save?.equipment||{};

    // 防御の全部位合計は出さない（2026-12-10、きりあ判断）:
    // 被弾処理は当たった部位の防具軽減だけを使うため、合計値は
    // 実戦で発生しない数字になる。
    const weight=
      Object.values(equipment).reduce(
        (total,item)=>
          total+(item ? itemWeightOf(item) : 0),
        0
      );

    const w1=itemAttack(equipment.weapon1);
    const w2=itemAttack(equipment.weapon2);

    el.innerHTML=
      `<span>装備重量 <b>${weight.toFixed(1)}kg</b></span>`+
      `<span>武器1 攻 <b>${w1===null ? "—" : Math.round(w1)}</b></span>`+
      `<span>武器2 攻 <b>${w2===null ? "—" : Math.round(w2)}</b></span>`;
  }

  function compareStatRows(candidate,current){
    const rows=[];

    const add=(label,cand,cur,digits,lowerBetter)=>{
      // digits 省略時は整数表示（IP行など）
      digits=digits===undefined?0:digits;
      if(
        cand===null ||
        cand===undefined ||
        !Number.isFinite(Number(cand))
      ){
        return;
      }

      const c=Number(cand);

      const fmt=v=>
        digits===0
          ? String(Math.round(v))
          : Number(v).toFixed(digits);

      if(
        !current ||
        cur===null ||
        cur===undefined ||
        !Number.isFinite(Number(cur))
      ){
        rows.push({
          label,
          cand:fmt(c),
          cur:"—",
          diff:""
        });
        return;
      }

      const u=Number(cur);
      const d=c-u;

      const cls=
        d===0
          ? "loadoutDiffSame"
          : (lowerBetter ? d<0 : d>0)
            ? "loadoutDiffGood"
            : "loadoutDiffBad";

      const text=
        d===0
          ? "±0"
          : `${d>0 ? "+" : ""}${fmt(d)}`;

      rows.push({
        label,
        cand:fmt(c),
        cur:fmt(u),
        diff:`<span class="loadoutCompareDiff ${cls}">${text}</span>`
      });
    };

    // 見出しの比較はアイテムパワー（IP）。詳細ステータスは下の行に残す。
    add(
      "アイテムパワー",
      G()?.itemPower?.(candidate) ?? null,
      current ? G()?.itemPower?.(current) ?? null : null
    );

    if(
      candidate.kind==="weapon" ||
      candidate.kind==="firearm"
    ){
      add(
        "攻撃力",
        itemAttack(candidate),
        current ? itemAttack(current) : null,
        0,
        false
      );
    }

    if(candidate.kind==="armor"){
      add(
        "軽減",
        Number(candidate.reduction||0),
        current ? Number(current.reduction||0) : null,
        0,
        false
      );
    }

    if(candidate.kind==="backpack"){
      add(
        "容量",
        Number(
          candidate.capacity ??
          candidate.baseCapacity ??
          0
        ),
        current
          ? Number(
              current.capacity ??
              current.baseCapacity ??
              0
            )
          : null,
        0,
        false
      );
    }

    add(
      "重量",
      itemWeightOf(candidate),
      current ? itemWeightOf(current) : null,
      1,
      true
    );

    if(Number(candidate.maxDurability||0)>0){
      add(
        "耐久",
        Number(candidate.durability||0),
        current ? Number(current.durability||0) : null,
        0,
        false
      );
    }

    return rows;
  }

  function updateCompareStrip(){
    const strip=
      document.getElementById("loadoutCompare");

    if(!strip)return;

    const hide=()=>{
      strip.hidden=true;
      strip.innerHTML="";
    };

    const sel=selGet();

    if(
      !sel ||
      (
        sel.surface!=="stash" &&
        sel.surface!=="carry"
      )
    ){
      hide();
      return;
    }

    const sourceItems=
      sel.surface==="stash"
        ? (G()?.save?.stash||[])
        : (G()?.player?.loot||[]);

    const candidate=
      sourceItems.includes(sel.item)
        ? sel.item
        : null;

    if(!candidate){
      hide();
      return;
    }

    const target=slot(candidate);
    const equipment=
      G()?.save?.equipment||{};

    let targets=[];

    if(target==="weapon"){
      targets=[
        ["weapon1","武器1"],
        ["weapon2","武器2"]
      ];
    }else if(
      window.EFRSpecTables.ARMOR_SLOTS.includes(target)
    ){
      targets=[[
        target,
        {head:"頭",chest:"胴",legs:"脚"}[target]
      ]];
    }else if(target==="backpack"){
      targets=[["backpack","バッグ"]];
    }else{
      hide();
      return;
    }

    const sections=
      targets.map(([slotKey,label])=>{
        const current=
          equipment[slotKey]||null;

        const rows=
          compareStatRows(candidate,current);

        if(!rows.length)return "";

        return `
          <div class="loadoutCompareSection">
            <div class="loadoutCompareHead">
              <strong>${label}</strong>
              <span>候補：${name(candidate)} / 現在：${current ? name(current) : "装備なし"}</span>
            </div>
            ${rows.map(r=>`
              <div class="loadoutCompareRow">
                <span>${r.label}</span>
                <b>${r.cand}</b>
                <span class="loadoutCompareCur">現在 ${r.cur}</span>
                ${r.diff}
              </div>
            `).join("")}
          </div>
        `;
      }).join("");

    if(!sections){
      hide();
      return;
    }

    strip.innerHTML=sections;
    strip.hidden=false;
    // 比較ストリップがパネルの可視範囲外に出ていたら寄せる。
    window.EFREnsureVisible?.(strip);
  }

  // 選択の妥当性（詳細バー用）。面ごとに「その品が今も面に
  // 居るか」を実参照で確かめる。
  function loadoutSelectionValid(sel){
    if(!sel || !sel.item){
      return false;
    }

    const saveData=G()?.save;

    if(!saveData){
      return false;
    }

    switch(sel.surface){
      case "stash":
        return (saveData.stash||[]).includes(sel.item);
      case "carry":
        return (G()?.player?.loot||[]).includes(sel.item);
      case "case": {
        const caseItem=
          window.EFRBaseCore?.equippedCase?.(sel.caseSlot);
        return Array.isArray(caseItem?.items) &&
          caseItem.items.includes(sel.item);
      }
      case "equipment":
        return saveData.equipment?.[sel.slot]===sel.item;
      case "keys": {
        const keys=
          Array.isArray(saveData.keys) ? saveData.keys : [];
        return Number.isInteger(sel.index) &&
          !!keys[sel.index];
      }
      case "cage":
        return (saveData.animals||[])
          .some(
            animal=>
              String(animal?.id||"")===
              String(sel.petId||"")
          );
    }

    return false;
  }

  /*
   * 詳細バー（段4）。
   *
   * 選択中アイテムの情報と操作をパネル下端（グリッドの下、
   * フッタの上）に集約する。レイド側の情報バー（efrItemStrip）と
   * 同じ役割で、比較表示（#loadoutCompare）はこのバーの直上に
   * セクションとして並ぶ。ボタンの実処理は ensure() 側の
   * ディスパッチャが既存の転送関数をそのまま呼ぶ（規則は
   * 複製しない）。
   */
  function renderLoadoutDetailBar(){
    const bar=
      document.getElementById("loadoutDetailBar");

    if(!bar)return;

    const hide=()=>{
      bar.hidden=true;
      bar.innerHTML="";
    };

    if(
      inlineHost &&
      window.EFRHub?.isStorageSellMode?.()
    ){
      hide();
      return;
    }

    const sel=selGet();

    if(!loadoutSelectionValid(sel)){
      hide();
      return;
    }

    const item=sel.item;
    const parts=[];

    const ip=G()?.itemPower?.(item);

    if(Number.isFinite(ip)){
      parts.push("IP "+ip);
    }

    if(sel.surface==="keys"){
      parts.push(
        "残り"+
        window.EFRItemOps.clampKeyUses(item.usesLeft)+
        "回"
      );
    }else if(sel.surface==="cage"){
      parts.push(
        "Lv."+Number(item.level||1)+
        " / "+escPetTypeName(item.type)
      );
    }else{
      const w=itemWeightOf(item);

      if(w>0){
        parts.push(w.toFixed(1)+"kg");
      }

      const [gw,gh]=
        window.EFRGrid?.size?.(item) || [1,1];

      parts.push(gw+"×"+gh+"マス");
    }

    const actions=[];

    const equipTargets=()=>{
      const target=slot(item);

      if(target==="weapon" || target==="pet"){
        return [...window.EFRSpecTables.WEAPON_SLOTS];
      }

      if(
        window.EFRSpecTables.ARMOR_SLOTS.includes(target) ||
        target==="backpack"
      ){
        return [target];
      }

      return [];
    };

    const slotLabel={
      weapon1:"武器1",
      weapon2:"武器2",
      head:"頭",
      chest:"胴",
      legs:"脚",
      backpack:"バッグ"
    };

    if(
      sel.surface==="stash" ||
      sel.surface==="carry" ||
      sel.surface==="case" ||
      sel.surface==="keys"
    ){
      if(sel.surface!=="carry"){
        actions.push(
          `<button type="button" data-detail-action="toCarry">持込へ</button>`
        );
      }
      if(sel.surface!=="stash"){
        actions.push(
          `<button type="button" data-detail-action="toStash">倉庫へ</button>`
        );
      }
    }

    // ケージからは持込へだけ出せる（倉庫へは出せない）。
    if(sel.surface==="cage"){
      actions.push(
        `<button type="button" data-detail-action="toCarry">持込へ</button>`
      );
    }

    if(
      sel.surface==="stash" ||
      sel.surface==="carry"
    ){
      for(const targetSlot of equipTargets()){
        actions.push(
          `<button type="button" data-detail-action="equip" data-detail-slot="${targetSlot}">${slotLabel[targetSlot]}に装備</button>`
        );
      }

      if(item.kind==="key" && item.keyType){
        actions.push(
          `<button type="button" data-detail-action="storeKey">鍵保管へ</button>`
        );
      }

      if(
        sel.surface==="carry" &&
        item.kind==="pet" &&
        item.petId
      ){
        actions.push(
          `<button type="button" data-detail-action="toCage">ケージへ戻す</button>`
        );
      }
    }

    if(sel.surface==="cage"){
      for(const targetSlot of window.EFRSpecTables.WEAPON_SLOTS){
        actions.push(
          `<button type="button" data-detail-action="equipCage" data-detail-slot="${targetSlot}">${slotLabel[targetSlot]}に装備</button>`
        );
      }
    }

    if(sel.surface==="equipment"){
      if(!window.EFRItemOps?.isBackpackSlot?.(sel.slot)){
        actions.push(
          `<button type="button" data-detail-action="unequip">外す</button>`
        );
      }
    }

    // 詳細モーダルがある品だけに「詳細」を出す（長押し詳細の
    // 対象範囲と一致させる）。
    const hasDetail=
      sel.surface==="keys" ||
      sel.surface==="cage" ||
      item.kind==="pet" ||
      item.kind==="weapon" ||
      item.kind==="firearm" ||
      !!item.magicStaff ||
      window.EFRSpecTables.DETAIL_GEAR_KIND_SET.has(item.kind) ||
      item.kind==="material" ||
      !!window.EFRHub?.isValuableDetailItem?.(item);

    if(sel.surface!=="case" && hasDetail){
      actions.push(
        `<button type="button" data-detail-action="detail">詳細</button>`
      );
    }

    actions.push(
      `<button type="button" data-detail-action="close">閉じる</button>`
    );

    bar.innerHTML=`
      <div class="loadoutDetailHead">
        <strong>${name(item)}</strong>
        <span>${parts.join(" · ")}</span>
      </div>
      <div class="loadoutDetailActions">
        ${actions.join("")}
      </div>
    `;
    bar.hidden=false;
  }

  function cost(x){
    const [w,h]=window.EFRGrid?.size?.(x) || [1,1];
    return w*h;
  }

  function used(){
    return (G().player.loot || [])
      .reduce((n,x)=>n+cost(x),0);
  }

  function carriedWeight(){
    return G().carriedWeight?.() || 0;
  }

  function carriedWeightCapacity(){
    return G().backpackWeightCapacity?.() || 20;
  }

  function capacity(){
    G().refreshBackpackCapacity?.();
    return G().player.backpackCapacity ?? 4;
  }

  function save(){
    G().persist?.();
  }

  function tap(button,handler){
    const g=G();

    if(g?.bindTap){
      g.bindTap(button,handler);
    }else if(button){
      button.onclick=handler;
    }
  }

  // 探索目標（欲しいものリスト進捗）の折りたたみ状態。
  // 既定は展開。たたんだ状態はセッションをまたいで保持する
  // （efrFps と同じ localStorage パターン）。
  const WISHLIST_COLLAPSED_KEY="efrLoadoutWishlistCollapsed";

  function wishlistCollapsed(){
    try{
      return localStorage.getItem(WISHLIST_COLLAPSED_KEY)==="1";
    }catch(e){
      return false;
    }
  }

  function applyWishlistCollapsed(panel){
    const section=panel?.querySelector(".loadoutWishlistPreview");
    if(!section)return;

    const collapsed=wishlistCollapsed();
    section.classList.toggle("wishlistCollapsed",collapsed);

    const toggle=panel.querySelector("#loadoutWishlistToggle");
    if(toggle)toggle.textContent=collapsed?"ひらく":"たたむ";
  }

  // 装備プリセットの折りたたみ状態。既定は折りたたみ
  // （現在の装備と倉庫を先に見せる）。開いた状態だけ保持する。
  const PRESET_COLLAPSED_KEY="efrLoadoutPresetCollapsed";

  function presetCollapsed(){
    try{
      return localStorage.getItem(PRESET_COLLAPSED_KEY)!=="0";
    }catch(e){
      return true;
    }
  }

  function applyPresetCollapsed(panel){
    const section=panel?.querySelector(".loadoutPresetBox");
    if(!section)return;

    const collapsed=presetCollapsed();
    section.classList.toggle("presetCollapsed",collapsed);

    const toggle=panel.querySelector("#loadoutPresetToggle");
    if(toggle){
      toggle.textContent=collapsed?"ひらく":"たたむ";
      toggle.setAttribute("aria-expanded",String(!collapsed));
    }
  }

  function ensure(){
    if(document.getElementById("efrLoadoutPanel")) return;

    const panel=document.createElement("section");
    panel.id="efrLoadoutPanel";
    panel.className="loadoutPanel hidden";

    panel.innerHTML=`
      <div class="loadoutWindow">

        <div class="loadoutHead">
          <div>
            <h2>出撃準備 / 倉庫・装備</h2>
            <div id="loadoutMeta" class="loadoutMeta"></div>
            <div id="loadoutTotals" class="loadoutTotals"></div>
          </div>
          <button id="loadoutClose">閉じる</button>
        </div>

        <section class="loadoutWishlistPreview">
          <div class="loadoutWishlistHead">
            <div>
              <h3>探索目標</h3>
              <small>欲しいものリストの素材進捗</small>
            </div>
            <button
              id="loadoutWishlistOpen"
              type="button"
            >目標を編集</button>
            <button
              id="loadoutWishlistToggle"
              type="button"
            >たたむ</button>
          </div>
          <div
            id="loadoutWishlistContent"
            class="efrWishlistPreview"
          ></div>
          <div id="loadoutFacilityNeeds"></div>
        </section>

        <div class="loadoutGrid">

          <div class="loadoutCurrent">

            <div class="loadoutBox">
              <h3>現在の装備</h3>
              <p class="loadoutHint">長押しで詳細</p>
              <div id="loadoutEquip" class="loadoutEquip"></div>
            </div>

            <div class="loadoutBox loadoutInventoryBox">
              <h3>インベントリ <span id="loadoutCarryCount" class="loadoutCarryCount"></span></h3>
              <div id="loadoutCarry" class="loadoutList"></div>

              <div class="loadoutInventoryKeys">
                <h4>鍵保管</h4>
                <div id="loadoutKeys" class="loadoutList"></div>
              </div>
            </div>

</div>

          <div class="loadoutWarehouse loadoutBox">
            <h3>倉庫</h3>
            <p class="loadoutHint">長押しで詳細</p>
            <div id="loadoutWarehouseInfo" class="loadoutWarehouseInfo"></div>
            <div id="loadoutFilters" class="loadoutFilters"></div>
            <div id="loadoutStash" class="loadoutList"></div>
            <div id="loadoutCases" class="loadoutCases"></div>

            <div class="loadoutWarehousePets">
              <h3><span class="efrPetCageTitleIcon"></span>動物ケージ</h3>
              <div id="loadoutPetCage" class="efrPetCage"></div>
            </div>
          </div>

        </div>

        <section class="loadoutBox loadoutPresetBox presetCollapsed">
          <div class="loadoutPresetHead">
            <h3>装備プリセット</h3>
            <button
              id="loadoutPresetToggle"
              type="button"
              aria-expanded="false"
            >ひらく</button>
          </div>
          <div id="loadoutPresets" class="loadoutPresets"></div>
          <div id="loadoutPresetResult" class="loadoutPresetResult" hidden></div>
        </section>

        <div id="loadoutCompare" class="loadoutCompare" hidden></div>

        <div id="loadoutDetailBar" class="loadoutDetailBar" hidden></div>

        <div class="loadoutFoot">
          <button id="loadoutClear">持込を全解除</button>
          <button id="loadoutStart" class="primary">
            この装備で探索開始
          </button>
        </div>
        <p class="loadoutLossNote">※持込品は出撃準備中なら再読み込みしても残ります。探索開始後にページを閉じた場合は途中データから再開でき、破棄すると持込品は失われます。</p>

      </div>
    `;

    document.body.appendChild(panel);

    // ケース装着／取り外しはこのパネル専用の操作。
    // 実処理は EFRBaseCore 側（保存・再描画まで共通）。
    // 倉庫強化は施設タブ側（efr_hub.js）だけが持つ。
    panel.addEventListener("click",event=>{
      const button=event.target.closest("[data-warehouse-action]");
      if(!button)return;
      const action=button.dataset.warehouseAction;
      if(action==="equip"){
        window.EFRBaseCore?.equipCase?.(Number(button.dataset.index));
      }else if(action==="detach"){
        window.EFRBaseCore?.detachCase?.(Number(button.dataset.slot));
      }
      render();
    });

    // 装備プリセットの操作（適用／保存／名前／削除）。
    // 実処理は IIFE 側の preset 関数群が担い、ここは振り分けだけ。
    panel.addEventListener("click",async event=>{
      const button=event.target.closest("[data-preset-action]");
      if(!button)return;
      const index=Number(button.dataset.presetIndex);
      const action=button.dataset.presetAction;
      if(!Number.isInteger(index)||index<0||index>=PRESET_MAX)return;

      if(action==="apply"){
        applyPreset(index);
      }else if(action==="save"){
        const existing=presetsState()[index];
        if(existing){
          const ok=await window.EFRConfirm?.(
            "プリセットを上書きしますか？",
            "「"+existing.name+"」を現在の装備で上書きします。",
            "上書き"
          );
          if(!ok)return;
        }
        savePreset(index);
      }else if(action==="rename"){
        presetRenamingIndex=index;
        lastPresetResult=null;
        renderPresets();
        panel.querySelector(".loadoutPresetNameInput")?.focus();
      }else if(action==="renameCommit"){
        const input=panel.querySelector(".loadoutPresetNameInput");
        renamePreset(index,input?.value||"");
      }else if(action==="renameCancel"){
        presetRenamingIndex=-1;
        renderPresets();
      }else if(action==="delete"){
        const existing=presetsState()[index];
        if(!existing)return;
        const ok=await window.EFRConfirm?.(
          "プリセットを削除しますか？",
          "「"+existing.name+"」を削除します。",
          "削除"
        );
        if(!ok)return;
        deletePreset(index);
      }
    });

    tap(
      panel.querySelector("#loadoutClose"),
      close
    );

    panel
      .querySelector("#loadoutWishlistOpen")
      ?.addEventListener("click",()=>{
        close();
        window.EFRHub?.openWishlist?.();
      });

    applyWishlistCollapsed(panel);

    panel
      .querySelector("#loadoutWishlistToggle")
      ?.addEventListener("click",()=>{
        try{
          localStorage.setItem(
            WISHLIST_COLLAPSED_KEY,
            wishlistCollapsed()?"0":"1"
          );
        }catch(e){}
        applyWishlistCollapsed(panel);
      });

    applyPresetCollapsed(panel);

    panel
      .querySelector("#loadoutPresetToggle")
      ?.addEventListener("click",()=>{
        try{
          localStorage.setItem(
            PRESET_COLLAPSED_KEY,
            presetCollapsed()?"0":"1"
          );
        }catch(e){}
        applyPresetCollapsed(panel);
      });

    tap(
      panel.querySelector("#loadoutClear"),
      ()=>{
        if(inlineHost && window.EFRHub?.isStorageSellMode?.())return;
        const loot=G().player.loot||[];
        if(!loot.length)return;
        const result=window.EFRBaseCore?.addStashItems?.(
          loot,
          {silent:true}
        );
        if(!result){
          window.EFRGrid?.flash?.();
          return;
        }
        const accepted=new Set(result.acceptedIndices||[]);
        if(!accepted.size){
          window.EFRGrid?.flash?.();
          alert("倉庫に移せる空きマスがありません。持込品はバッグに残しました。");
          return;
        }
        G().player.loot=loot.filter((_,index)=>!accepted.has(index));
        if((result.rejectedIndices||[]).length){
          alert("倉庫に移せない"+result.rejectedIndices.length+"個はバッグに残しました。");
        }
        save();
        G().renderInventory?.();
        render();
      }
    );

    tap(
      panel.querySelector("#loadoutStart"),
      ()=>{
        const run=window.EFRErrorHandler?.run;

        if(run){
          return run(
            "出撃準備から探索開始",
            ()=>{
              G().refreshBackpackCapacity?.();

        if(
          window.EFRGrid &&
          !window.EFRGrid.canFit(
            G().player.loot || [],
            capacity(),
            window.EFRGrid.carryColumns,
            window.EFRGrid.carryShape
          )
        ){
          window.EFRGrid.flash();
          render();
          return;
        }

        if(carriedWeight()>carriedWeightCapacity()+0.0001){
          alert(
            "装備・持込品の重量が上限を超えています。"
          );
          render();
          return;
        }

              save();
              close();
              G().start();
            },
            {
              phase:"出撃準備",
              file:"efr_loadout.js"
            }
          );
        }

        G().refreshBackpackCapacity?.();

        if(
          window.EFRGrid &&
          !window.EFRGrid.canFit(
            G().player.loot || [],
            capacity(),
            window.EFRGrid.carryColumns,
            window.EFRGrid.carryShape
          )
        ){
          window.EFRGrid.flash();
          render();
          return;
        }

        if(carriedWeight()>carriedWeightCapacity()+0.0001){
          alert(
            "装備・持込品の重量が上限を超えています。"
          );
          render();
          return;
        }

        save();
        close();
        G().start();
      }
    );

    const panelActivationGate=
      window.EFRItemUI.activationGate("panel");

    // ケースが絡む転送（ケース⇔倉庫／持込／装備）の共通処理。
    // カテゴリ制限は EFRBaseCore.caseAccepts で判定し、違反は
    // フラッシュ＋ログで拒否する。ケース内の配置はプレイヤーの
    // 移動でのみ変わり、自動整理でケースを跨いだ再配置はしない。
    const caseContainerOf=el=>el?.closest?.("[data-case-slot]")||null;

    const containerDescriptor=(kindName,caseSlot)=>{
      if(kindName==="case"){
        const caseItem=window.EFRBaseCore?.equippedCase?.(caseSlot);
        if(!caseItem)return null;
        const spec=window.EFRBaseCore?.caseSpec?.(caseItem);
        if(!spec)return null;
        return {
          type:"case",
          caseSlot,
          caseItem,
          items:Array.isArray(caseItem.items)?caseItem.items:[],
          capacity:spec.cells,
          fixedColumns:spec.cols
        };
      }
      if(kindName==="stash"){
        return {
          type:"stash",
          items:G().save.stash||[],
          capacity:stashCapacity(),
          fixedColumns:undefined
        };
      }
      return {
        type:"carry",
        items:G().player.loot||[],
        capacity:capacity(),
        fixedColumns:window.EFRGrid?.carryColumns
      };
    };

    const handleCaseTransfer=(gridCell)=>{
      const destCaseBox=caseContainerOf(gridCell);
      const dest=destCaseBox
        ? containerDescriptor("case",Number(destCaseBox.dataset.caseSlot))
        : containerDescriptor(
            gridCell.closest("#loadoutStash")?"stash":"carry"
          );
      if(!dest||!selGet())return;

      const sel=selGet();

      // 鍵・ケージからケースへの転送は扱わない。
      if(sel.surface==="keys"||sel.surface==="cage")return;

      let source=null;
      let item=null;
      let fromEquipment=false;
      let sourceIndex=-1;

      if(sel.surface==="equipment"){
        if(window.EFRItemOps?.isBackpackSlot?.(sel.slot))return;
        item=G().save.equipment?.[sel.slot];
        if(!item)return;
        fromEquipment=true;
      }else{
        source=containerDescriptor(
          sel.surface==="case"?"case":sel.surface,
          sel.caseSlot
        );
        if(!source)return;
        sourceIndex=source.items.indexOf(sel.item);
        item=sourceIndex>=0 ? source.items[sourceIndex] : null;
        if(!item)return;
      }

      if(
        dest.type==="case" &&
        !window.EFRBaseCore?.caseAccepts?.(dest.caseItem,item)
      ){
        window.EFRGrid?.flash?.();
        G().logMessage?.(
          String(item?.name||"アイテム")+"は"+
          String(dest.caseItem.name||"ケース")+"には入れられません"
        );
        return;
      }

      const x=Number(gridCell.dataset.gridCellX);
      const y=Number(gridCell.dataset.gridCellY);

      // 同一コンテナ内の移動。
      if(
        !fromEquipment &&
        source &&
        source.type===dest.type &&
        (source.type!=="case"||source.caseSlot===dest.caseSlot)
      ){
        const moved=window.EFRItemOps?.moveWithinGrid?.(
          dest.items,
          dest.capacity,
          sourceIndex,
          x,
          y,
          dest.fixedColumns
        );
        if(moved){
          save();
          selSet(null);
          render();
        }
        return;
      }

      const candidate=clone(item);
      candidate.gridX=undefined;
      candidate.gridY=undefined;

      if(dest.type==="carry"){
        G().ensureItemWeight?.(candidate);
        const nextWeight=
          carriedWeight()+(G().itemWeight?.(candidate)||0);
        if(nextWeight>carriedWeightCapacity()+0.0001){
          alert("装備・持込品の重量上限を超えています。");
          return;
        }
      }

      // 倉庫への素材・弾薬は既存作法どおりスタックへ寄せる。
      if(
        dest.type==="stash" &&
        !fromEquipment &&
        (item.kind==="ammo"||item.kind==="material")
      ){
        if(!window.EFRBaseCore?.addStashItem?.(candidate,{silent:true})){
          window.EFRGrid?.flash?.();
          return;
        }
        source.items.splice(sourceIndex,1);
        save();
        G().renderInventory?.();
        selSet(null);
        render();
        return;
      }

      // 持込への素材も既存スタックへ寄せる（倉庫側と対称）。
      if(
        dest.type==="carry" &&
        !fromEquipment &&
        window.EFRMaterialStack?.mergeInto(dest.items,candidate)
      ){
        source.items.splice(sourceIndex,1);
        save();
        G().renderInventory?.();
        selSet(null);
        render();
        return;
      }

      const moved=window.EFRItemOps?.placeIntoGrid?.(
        dest.items,
        dest.capacity,
        candidate,
        x,
        y,
        dest.fixedColumns
      );
      if(!moved){
        return;
      }

      if(fromEquipment){
        G().save.equipment[sel.slot]=null;
      }else{
        source.items.splice(sourceIndex,1);
      }

      save();
      G().renderInventory?.();
      selSet(null);
      render();
    };

    // グリッドのマスへの転送（装備／鍵／ケージ／倉庫⇔持込）。
    // タップ処理からも、装備枠のダブルタップ／ドラッグの
    // 自動配置からも同じ規則で使う。
    const handleGridCellTap=(gridCell)=>{
      if(
        caseContainerOf(gridCell) ||
        selGet()?.surface==="case"
      ){
        handleCaseTransfer(gridCell);
        return;
      }

      const container=
        gridCell.closest(
          "#loadoutStash,#loadoutCarry"
        );

      if(!container)return;

      const sel=selGet();

      if(!sel)return;

      if(sel.surface==="equipment"){
        const slotName=
          String(sel.slot||"");
        const equipment=
          G().save.equipment||{};
        const item=equipment[slotName];

        // 選択側でも塞いでいるが、万一バッグが転送元になっていたら
        // ここでも動かさない（容量崩壊の防止）。
        if(window.EFRItemOps?.isBackpackSlot?.(slotName)){
          selSet(null);
          render();
          return;
        }

        if(!item){
          selSet(null);
          render();
          return;
        }

        const destination=
          container.id==="loadoutStash"
            ? "stash"
            : "carry";

        const destinationItems=
          destination==="stash"
            ? G().save.stash
            : (G().player.loot||[]);

        const destinationCapacity=
          destination==="stash"
            ? stashCapacity()
            : capacity();

        const candidate=clone(item);

        // 座標はコンテナ相対。装備枠にいた品の gridX/gridY は
        // 移動先グリッドでは無意味で、タップしたマスと一致すると
        // EFRGrid.move が「移動不要」と誤判定して黙って失敗する
        // （装備変更できない不具合の原因）。跨ぎ移動では落とす。
        candidate.gridX=undefined;
        candidate.gridY=undefined;

        if(
          destination==="carry" &&
          G().itemWeight
        ){
          G().ensureItemWeight?.(candidate);

          const nextWeight=
            carriedWeight()+
            (
              G().itemWeight(candidate)||0
            );

          if(
            nextWeight>
            carriedWeightCapacity()+0.0001
          ){
            alert("装備・持込品の重量上限を超えています。");
            return;
          }
        }

        const moved=
          window.EFRItemOps?.placeIntoGrid?.(
            destinationItems,
            destinationCapacity,
            candidate,
            Number(gridCell.dataset.gridCellX),
            Number(gridCell.dataset.gridCellY),
            destination==="carry" ? window.EFRGrid?.carryColumns : undefined,
            destination==="carry" ? window.EFRGrid?.carryShape : undefined
          );

        if(!moved){
          return;
        }

        equipment[slotName]=null;

        save();
        G().renderInventory?.();
        selSet(null);
        render();
        return;
      }

      if(sel.surface==="keys"){
        const destination=
          container.id==="loadoutStash"
            ? "stash"
            : "carry";

        if(takeStoredKey(
          Number(sel.index),
          destination,
          Number(gridCell.dataset.gridCellX),
          Number(gridCell.dataset.gridCellY)
        )){
          return;
        }

        return;
      }

      const destination=
        container.id==="loadoutStash"
          ? "stash"
          : "carry";

      /*
       * ケージの選択中ペットを持込グリッドへ置く。
       * ケージ→持込だけができ、倉庫へは置けない
       * （持込のペット参照はケージへ戻す・装備する専用）。
       */
      if(sel.surface==="cage"){
        if(destination!=="carry"){
          return;
        }

        const petId=
          String(sel.petId||"");

        const pet=
          (G().save.animals||[])
            .find(
              animal=>String(animal?.id||"")===petId
            );

        if(!pet)return;

        const loot=
          G().player.loot || [];

        const candidate={
          kind:"pet",
          petId:pet.id,
          name:pet.name,
          type:pet.type,
          gridW:2,
          gridH:2,
          slots:4,
          weight:0
        };

        const moved=
          window.EFRItemOps?.placeIntoGrid?.(
            loot,
            capacity(),
            candidate,
            Number(gridCell.dataset.gridCellX),
            Number(gridCell.dataset.gridCellY),
            window.EFRGrid?.carryColumns,
            window.EFRGrid?.carryShape
          );

        if(!moved){
          return;
        }

        save();
        G().renderInventory?.();
        selSet(null);
        render();

        return;
      }

      if(
        sel.surface!=="stash" &&
        sel.surface!=="carry"
      ){
        return;
      }

      const source=
        sel.surface;

      const sourceItems=
        source==="stash"
          ? G().save.stash
          : (G().player.loot||[]);

      const sourceIndex=
        sourceItems.indexOf(sel.item);

      const item=
        sourceIndex>=0
          ? sourceItems[sourceIndex]
          : null;

      if(!item)return;

      const destinationItems=
        destination==="stash"
          ? G().save.stash
          : (G().player.loot||[]);

      const destinationCapacity=
        destination==="stash"
          ? stashCapacity()
          : capacity();

      if(source===destination){
        const moved=
          window.EFRItemOps?.moveWithinGrid?.(
            destinationItems,
            destinationCapacity,
            sourceIndex,
            Number(gridCell.dataset.gridCellX),
            Number(gridCell.dataset.gridCellY),
            destination==="carry" ? window.EFRGrid?.carryColumns : undefined,
            destination==="carry" ? window.EFRGrid?.carryShape : undefined
          );

        if(moved){
          save();
          selSet(null);
          render();
        }

        return;
      }

      const candidate=
        clone(item);

      // コンテナを跨ぐ移動では元のグリッド座標を持ち込まない
      // （装備枠からの移動と同じ理由。タップしたマスと一致すると
      // EFRGrid.move が黙って失敗する）。
      candidate.gridX=undefined;
      candidate.gridY=undefined;

      if(
        destination==="carry" &&
        source!=="carry"
      ){
        G().ensureItemWeight?.(candidate);

        const nextWeight=
          carriedWeight()+
          (
            G().itemWeight?.(candidate)||0
          );

        if(
          nextWeight>
          carriedWeightCapacity()+0.0001
        ){
          alert("装備・持込品の重量上限を超えています。");
          return;
        }
      }

      if(
        source==="carry"&&
        destination==="stash"&&
        (item.kind==="ammo"||item.kind==="material")
      ){
        if(!window.EFRBaseCore?.addStashItem?.(candidate,{silent:true})){
          window.EFRGrid?.flash?.();
          return;
        }
        sourceItems.splice(sourceIndex,1);
        save();
        G().renderInventory?.();
        selSet(null);
        render();
        return;
      }

      // 持込への素材も既存スタックへ寄せる（倉庫側と対称）。
      if(
        destination==="carry" &&
        window.EFRMaterialStack?.mergeInto(
          destinationItems,
          candidate
        )
      ){
        sourceItems.splice(sourceIndex,1);
        save();
        G().renderInventory?.();
        selSet(null);
        render();
        return;
      }

      // 錬金術師：薬は倉庫から持込へ移す時も1枠に5個まで重ねる
      if(
        destination==="carry" &&
        G().save.player?.classId==="alchemist" &&
        G().isPotionItem?.(candidate) &&
        candidate.charges===undefined
      ){
        const unitWeight=
          (Number(candidate.weight)||0)/
          Math.max(1,Math.floor(Number(candidate.amount)||1));
        let remaining=
          Math.max(1,Math.floor(Number(candidate.amount)||1));

        for(const existing of destinationItems){
          if(remaining<=0)break;
          if(
            !G().isPotionItem(existing) ||
            existing?.name!==candidate.name
          )continue;

          const current=Math.min(
            5,
            Math.max(1,Math.floor(Number(existing.amount)||1))
          );
          const free=Math.max(0,5-current);
          if(free<=0)continue;

          const take=Math.min(free,remaining);
          existing.amount=current+take;
          if(unitWeight>0){
            existing.weight=
              Math.round(unitWeight*existing.amount*100)/100;
          }
          remaining-=take;
        }

        if(remaining<=0){
          sourceItems.splice(sourceIndex,1);
          save();
          G().renderInventory?.();
          selSet(null);
          render();
          return;
        }

        candidate.amount=remaining;
        if(unitWeight>0){
          candidate.weight=
            Math.round(unitWeight*remaining*100)/100;
        }
      }

      const moved=
        window.EFRItemOps?.placeIntoGrid?.(
          destinationItems,
          destinationCapacity,
          candidate,
          Number(gridCell.dataset.gridCellX),
          Number(gridCell.dataset.gridCellY),
          destination==="carry" ? window.EFRGrid?.carryColumns : undefined,
          destination==="carry" ? window.EFRGrid?.carryShape : undefined
        );

      if(!moved){
        return;
      }

      sourceItems.splice(sourceIndex,1);

      save();
      G().renderInventory?.();
      selSet(null);
      render();

      return;
    };

    // 選択中の装備を、持込→倉庫の順に「最初に収まるマス」へ自動で
    // 外す。装備枠のダブルタップとドラッグの自動配置で使う。
    // 1マスずつ handleGridCellTap を試し、外れたら止まる。
    const autoUnequipToGrid=(slotName)=>{
      if(window.EFRItemOps?.isBackpackSlot?.(slotName))return;

      for(const containerId of ["loadoutCarry","loadoutStash"]){
        const container=
          document.getElementById(containerId);

        if(!container)continue;

        const cells=
          container.querySelectorAll(".efrSlotCell");

        for(const cell of cells){
          if(!selGet()){
            selSet({
              surface:"equipment",
              slot:slotName,
              item:G().save.equipment?.[slotName]
            });
          }

          handleGridCellTap(cell);

          if(!G().save.equipment?.[slotName]){
            return;
          }
        }
      }

      window.EFRGrid?.flash?.();
    };

    // 詳細バーの「持込へ／倉庫へ」: 対象コンテナのマスを先頭から
    // タップ再演し、最初に収まった所で止める（自動配置）。
    const autoPlaceSelection=(containerId)=>{
      const container=
        document.getElementById(containerId);
      const sel=selGet();

      if(!container || !sel){
        return false;
      }

      const sourceItems=
        sel.surface==="stash"
          ? (G().save.stash||[])
          : sel.surface==="carry"
            ? (G().player.loot||[])
            : sel.surface==="case"
              ? (
                  window.EFRBaseCore
                    ?.equippedCase?.(sel.caseSlot)?.items || []
                )
              : null;

      for(const cell of container.querySelectorAll(".efrSlotCell")){
        handleGridCellTap(cell);

        const now=selGet();

        if(!now || now!==sel){
          return true;
        }

        if(
          sourceItems &&
          sel.item &&
          !sourceItems.includes(sel.item)
        ){
          return true;
        }
      }

      window.EFRGrid?.flash?.();
      return false;
    };

    // 持込のペット参照をケージへ戻す（ケージ枠タップと同じ処理）。
    const returnPetSelectionToCage=()=>{
      const sel=selGet();

      if(sel?.surface!=="carry"){
        return false;
      }

      const sourceItems=
        G().player.loot || [];

      const item=sel.item;
      const sourceIndex=
        sourceItems.indexOf(item);

      if(
        sourceIndex<0 ||
        !item ||
        item.kind!=="pet" ||
        !item.petId
      ){
        return false;
      }

      const petExists=
        (G().save.animals||[])
          .some(
            animal=>
              String(animal?.id||"")===
              String(item.petId)
          );

      if(!petExists){
        return false;
      }

      sourceItems.splice(sourceIndex,1);

      save();
      G().renderInventory?.();
      selSet(null);
      render();

      return true;
    };

    // ケージ内のペットを指定スロットへ動かす（空きマスへの移動）。
    const moveCagePetToSlot=(petId,slotIndex)=>{
      if(
        !window.EFRPet?.moveAnimalToCageSlot?.(
          petId,
          slotIndex
        )
      ){
        return false;
      }

      save();
      selSet(null);
      render();

      return true;
    };

    // ケージ内のペット2匹の位置を入れ替える。
    const swapCagePets=(petIdA,petIdB)=>{
      if(
        !window.EFRPet?.swapCageAnimals?.(
          petIdA,
          petIdB
        )
      ){
        return false;
      }

      save();
      selSet(null);
      render();

      return true;
    };

    // ケージのマスへのドロップ: ケージ同士は入れ替え／移動、
    // 持込のペット参照はケージへ戻す。
    const handleCageSlotDrop=(source,slotIndex,targetEl)=>{
      if(!Number.isInteger(slotIndex)){
        return false;
      }

      if(source?.surface==="cage"){
        const targetPetId=
          String(targetEl?.dataset?.petId||"");

        if(
          targetPetId &&
          targetPetId!==source.petId
        ){
          return swapCagePets(
            source.petId,
            targetPetId
          );
        }

        return moveCagePetToSlot(
          source.petId,
          slotIndex
        );
      }

      if(
        source?.surface==="carry" &&
        source.item?.kind==="pet" &&
        source.item.petId
      ){
        return returnPetSelectionToCage();
      }

      return false;
    };

    // 詳細バーの「詳細」: 長押し詳細と同じモーダルを開く。
    const openSelectionDetail=()=>{
      const sel=selGet();

      if(!sel){
        return;
      }

      if(sel.surface==="keys"){
        const entry=
          (Array.isArray(G().save.keys) ? G().save.keys : [])[
            sel.index
          ];
        const keyType=
          typeof entry==="string" ? entry : entry?.keyType;

        if(keyType){
          openKeyDetail(
            keyType,
            window.EFRItemOps.clampKeyUses(
              typeof entry==="object" && entry
                ? entry.usesLeft
                : undefined
            )
          );
        }
        return;
      }

      if(sel.surface==="cage"){
        window.EFRHub?.openPetDetail?.(sel.petId);
        return;
      }

      const item=sel.item;

      if(!item){
        return;
      }

      if(item.kind==="pet" && item.petId){
        window.EFRHub?.openPetDetail?.(item.petId);
        return;
      }

      const source=
        sel.surface==="equipment"
          ? {type:"equipment",slot:sel.slot}
          : sel.surface==="stash"
            ? {
                type:"stash",
                index:(G().save.stash||[]).indexOf(item)
              }
            : {
                type:"loot",
                index:(G().player.loot||[]).indexOf(item)
              };

      if(
        item.kind==="weapon" ||
        item.kind==="firearm" ||
        item.magicStaff
      ){
        window.EFRHub?.openWeaponDetail?.(item,source);
        return;
      }

      if(
        window.EFRSpecTables.DETAIL_GEAR_KIND_SET.has(item.kind) ||
        item.kind==="material" ||
        window.EFRHub?.isValuableDetailItem?.(item)
      ){
        window.EFRHub?.openItemDetail?.(item,source);
      }
    };

    // 詳細バーのボタン処理。実処理は既存の転送関数をそのまま
    // 使い、ここは振り分けだけを行う。
    const detailBar=
      panel.querySelector("#loadoutDetailBar");

    detailBar?.addEventListener("click",event=>{
      const button=
        event.target.closest("[data-detail-action]");

      if(!button){
        return;
      }

      const sel=selGet();

      if(!sel){
        return;
      }

      const action=button.dataset.detailAction;

      if(action==="close"){
        selSet(null);
      }else if(action==="toCarry"){
        autoPlaceSelection("loadoutCarry");
      }else if(action==="toStash"){
        autoPlaceSelection("loadoutStash");
      }else if(action==="equip"){
        equipSelectedItemToSlot(button.dataset.detailSlot);
      }else if(action==="equipCage"){
        equipCagePetToSlot(button.dataset.detailSlot);
      }else if(action==="unequip"){
        if(sel.surface==="equipment"){
          autoUnequipToGrid(sel.slot);
        }
      }else if(action==="storeKey"){
        if(sel.surface==="stash"){
          storeSelectedKey(sel.item,G().save.stash||[]);
        }else if(sel.surface==="carry"){
          storeSelectedKey(sel.item,G().player.loot||[]);
        }
      }else if(action==="toCage"){
        returnPetSelectionToCage();
      }else if(action==="detail"){
        openSelectionDetail();
      }

      render();
      renderLoadoutDetailBar();
    });

    const handlePanelTapCore=event=>{
      const gridItem=event.target.closest(".efrSlotItem");
      const gridCell=event.target.closest(".efrSlotCell");
      const equipmentSlot=event.target.closest(".loadoutSlot");

      if(
        equipmentSlot &&
        !event.target.closest("button")
      ){
        const slotName=
          equipmentSlot.dataset.equipmentSlot;

        if(selGet()?.surface==="cage"){
          if(equipCagePetToSlot(slotName)){
            return;
          }
        }

        if(
          selGet()?.surface==="stash" ||
          selGet()?.surface==="carry"
        ){
          if(equipSelectedItemToSlot(slotName)){
            return;
          }
        }

        const equipped=
          G().save.equipment?.[slotName];

        if(equipped){
          // 選択中の装備枠をもう一度タップ（ダブルタップ）したら、
          // 持込→倉庫の順で自動的に外す。
          if(
            selGet()?.surface==="equipment" &&
            selGet()?.slot===slotName
          ){
            autoUnequipToGrid(slotName);
            return;
          }

          // バッグ自体は転送元にできない（game.js の装備解除と同じ
          // 規則）。外すと容量が基礎値まで落ちて持込グリッドの配置
          // 計算が壊れるため、選択自体をさせない。
          if(window.EFRItemOps?.isBackpackSlot?.(slotName)){
            G().logMessage?.(
              "バッグは探索中に外せません"
            );
            return;
          }

          selSet({
            surface:"equipment",
            slot:slotName,
            item:equipped
          });

          document
            .querySelectorAll(
              "#loadoutStash .efrSlotItem,"+
              "#loadoutCases .efrSlotItem,"+
              "#loadoutCarry .efrSlotItem,"+
              ".efrPetCageCard,"+
              ".loadoutKeySlot,"+
              ".loadoutSlot"
            )
            .forEach(el=>{
              el.classList.remove("efrSelected");
            });

          equipmentSlot.classList.add("efrSelected");
        }

        return;
      }

      if(
        gridItem &&
        !event.target.closest("button")
      ){
        const index=Number(
          gridItem.dataset.gridItemIndex
        );

        const caseBox=
          gridItem.closest("[data-case-slot]");

        if(
          Number.isInteger(index) &&
          caseBox
        ){
          const caseItems=
            window.EFRBaseCore
              ?.equippedCase?.(Number(caseBox.dataset.caseSlot))
              ?.items || [];
          const caseItem=caseItems[index];

          if(caseItem){
            selSet({
              surface:"case",
              caseSlot:Number(caseBox.dataset.caseSlot),
              item:caseItem
            });
          }

          document
            .querySelectorAll(
              "#loadoutStash .efrSlotItem,"+
              "#loadoutCases .efrSlotItem,"+
              "#loadoutCarry .efrSlotItem"
            )
            .forEach(el=>{
              el.classList.remove("efrSelected");
            });

          gridItem.classList.add("efrSelected");
        }

        const container=
          gridItem.closest(
            "#loadoutStash,#loadoutCarry"
          );

        if(
          Number.isInteger(index) &&
          container
        ){
          const surfaceItems=
            container.id==="loadoutStash"
              ? (G().save.stash || [])
              : (G().player.loot || []);
          const tappedItem=surfaceItems[index];

          if(tappedItem){
            selSet({
              surface:
                container.id==="loadoutStash"
                  ? "stash"
                  : "carry",
              item:tappedItem
            });
          }

          document
            .querySelectorAll(
              "#loadoutStash .efrSlotItem,"+
              "#loadoutCases .efrSlotItem,"+
              "#loadoutCarry .efrSlotItem"
            )
            .forEach(el=>{
              el.classList.remove("efrSelected");
            });

          gridItem.classList.add("efrSelected");
        }

        return;
      }

      if(gridCell){
        handleGridCellTap(gridCell);
        return;
      }


      const keySlot=
        event.target.closest(
          ".loadoutKeySlot[data-key-index]"
        );

      if(keySlot){
        const index=
          Number(keySlot.dataset.keyIndex);

        const storedKeys=
          Array.isArray(G().save.keys)
            ? G().save.keys
            : [];

        const selectedSource=
          selGet()?.surface;

        if(
          selectedSource==="stash" ||
          selectedSource==="carry"
        ){
          const sourceItems=
            selectedSource==="stash"
              ? (G().save.stash || [])
              : (G().player.loot || []);

          const selected=
            selGet()?.item;

          if(
            selected?.kind==="key" &&
            selected.keyType &&
            sourceItems.includes(selected)
          ){
            if(storedKeys[index]){
              return;
            }

            storeSelectedKey(
              selected,
              sourceItems
            );
            return;
          }
        }

        if(!storedKeys[index]){
          return;
        }

        selSet({
          surface:"keys",
          index,
          item:window.EFRItemOps?.buildKeyItem?.(
            storedKeys[index],
            keyType=>keyInfo(keyType).name
          )
        });

        document
          .querySelectorAll(
            "#loadoutStash .efrSlotItem,"+
              "#loadoutCases .efrSlotItem,"+
            "#loadoutCarry .efrSlotItem,"+
            ".efrPetCageCard,"+
            ".loadoutKeySlot"
          )
          .forEach(el=>{
            el.classList.remove("efrSelected");
          });

        keySlot.classList.add("efrSelected");
        return;
      }

      const cageSlot=
        event.target.closest(
          ".efrPetCageSlot"
        );

      if(
        cageSlot &&
        !cageSlot.classList.contains("efrPetCageCard")
      ){
        const slotIndex=
          Number(cageSlot.dataset.cageSlot);

        // 空きマスへのタップ: 持込のペット参照はケージへ戻し、
        // ケージの選択中ペットはそのマスへ動かす。
        if(selGet()?.surface==="carry"){
          returnPetSelectionToCage();
          return;
        }

        if(
          selGet()?.surface==="cage" &&
          Number.isInteger(slotIndex)
        ){
          moveCagePetToSlot(
            selGet().petId,
            slotIndex
          );
        }

        return;
      }

      const cageCard=
        event.target.closest(
          ".efrPetCageCard[data-pet-id]"
        );

      if(cageCard){
        const petId=
          String(cageCard.dataset.petId||"");

        if(!petId)return;

        const sel=selGet();

        // ケージの選択中ペットを別のカードへタップしたら
        // 2匹の位置を入れ替える。同じカードなら選択解除。
        if(
          sel?.surface==="cage" &&
          sel.petId &&
          sel.petId!==petId
        ){
          swapCagePets(sel.petId,petId);
          return;
        }

        if(
          sel?.surface==="cage" &&
          sel.petId===petId
        ){
          selSet(null);

          document
            .querySelectorAll(
              ".efrPetCageCard"
            )
            .forEach(el=>{
              el.classList.remove("efrSelected");
            });

          return;
        }

        const animal=
          (G().save.animals||[])
            .find(
              entry=>
                String(entry?.id||"")===petId
            );

        if(animal){
          selSet({
            surface:"cage",
            petId,
            item:animal
          });
        }

        document
          .querySelectorAll(
            "#loadoutStash .efrSlotItem,"+
              "#loadoutCases .efrSlotItem,"+
            "#loadoutCarry .efrSlotItem"
          )
          .forEach(el=>{
            el.classList.remove("efrSelected");
          });

        document
          .querySelectorAll(
            ".efrPetCageCard"
          )
          .forEach(el=>{
            el.classList.remove("efrSelected");
          });

        cageCard.classList.add("efrSelected");

        return;
      }


      const filterButton=event.target.closest("[data-filter]");
      if(filterButton){
        filter=filterButton.dataset.filter;
        render();
        return;
      }

    };

    const handlePanelTap=event=>{
      const run=window.EFRErrorHandler?.run;

      try{
        if(run){
          return run(
            "出撃準備操作",
            ()=>handlePanelTapCore(event),
            {
              phase:"出撃準備UI",
              file:"efr_loadout.js",
              screen:"出撃準備画面"
            }
          );
        }

        return handlePanelTapCore(event);
      }finally{
        updateCompareStrip();
        renderLoadoutDetailBar();
      }
    };


    let weaponLongPressTimer=null;
    let weaponLongPressTriggered=false;
    let weaponLongPressSuppressUntil=0;

    function loadoutPetFromTarget(target){
      const cageTarget=
        target.closest(".efrPetCageCard[data-pet-id]");

      if(cageTarget){
        return G()?.save?.animals?.find(
          animal=>animal?.id===cageTarget.dataset.petId
        ) || null;
      }

      const equipmentTarget=
        target.closest(".loadoutSlot");

      if(equipmentTarget){
        const slotName=
          equipmentTarget.dataset.equipmentSlot;

        const item=
          slotName
            ? G()?.save?.equipment?.[slotName]
            : null;

        if(item?.kind==="pet" && item.petId){
          return G()?.save?.animals?.find(
            animal=>animal?.id===item.petId
          ) || null;
        }

        return null;
      }

      const gridItem=
        target.closest(".efrSlotItem");

      if(!gridItem){
        return null;
      }

      const index=
        Number(gridItem.dataset.gridItemIndex);

      if(!Number.isInteger(index)){
        return null;
      }

      const container=
        gridItem.closest(
          "#loadoutStash,#loadoutCarry"
        );

      if(!container){
        return null;
      }

      if(container.id!=="loadoutCarry"){
        return null;
      }

      const item=
        G()?.player?.loot?.[index];

      if(item?.kind!=="pet" || !item.petId){
        return null;
      }

      return G()?.save?.animals?.find(
        animal=>animal?.id===item.petId
      ) || null;
    }

    function loadoutWeaponFromTarget(target){
      const equipmentTarget=
        target.closest(".loadoutSlot");

      if(equipmentTarget){
        const slotName=
          equipmentTarget.dataset.equipmentSlot;

        const item=
          slotName
            ? G()?.save?.equipment?.[slotName]
            : null;

        if(
          item &&
          (
            item.kind==="firearm" ||
            item.kind==="weapon" ||
            item.magicStaff
          )
        ){
          return {
            item,
            source:{
              type:"equipment",
              slot:slotName
            }
          };
        }

        return null;
      }

      const gridItem=
        target.closest(".efrSlotItem");

      if(!gridItem){
        return null;
      }

      const index=
        Number(gridItem.dataset.gridItemIndex);

      if(!Number.isInteger(index)){
        return null;
      }

      const container=
        gridItem.closest(
          "#loadoutStash,#loadoutCarry"
        );

      if(!container){
        return null;
      }

      const stash=
        container.id==="loadoutStash";

      const item=
        stash
          ? G()?.save?.stash?.[index]
          : G()?.player?.loot?.[index];

      if(
        !item ||
        !(
          item.kind==="firearm" ||
          item.kind==="weapon" ||
          item.magicStaff
        )
      ){
        return null;
      }

      return {
        item,
        source:{
          type:stash ? "stash" : "loot",
          index
        }
      };
    }

    function loadoutDetailItemFromTarget(target){
      const equipmentTarget=
        target.closest(".loadoutSlot");

      if(equipmentTarget){
        const slotName=
          equipmentTarget.dataset.equipmentSlot;

        const item=
          slotName
            ? G()?.save?.equipment?.[slotName]
            : null;

        if(
          item?.kind==="armor" ||
          item?.kind==="backpack"
        ){
          return {
            item,
            source:{
              type:"equipment",
              slot:slotName
            }
          };
        }

        return null;
      }

      const gridItem=
        target.closest(".efrSlotItem");

      if(!gridItem){
        return null;
      }

      const index=
        Number(gridItem.dataset.gridItemIndex);

      if(!Number.isInteger(index)){
        return null;
      }

      const container=
        gridItem.closest(
          "#loadoutStash,#loadoutCarry"
        );

      if(!container){
        return null;
      }

      const stash=
        container.id==="loadoutStash";

      const item=
        stash
          ? G()?.save?.stash?.[index]
          : G()?.player?.loot?.[index];

      if(
        !item ||
        !(
          window.EFRSpecTables.DETAIL_GEAR_KIND_SET.has(item.kind) ||
          item.kind==="material" ||
          window.EFRHub?.isValuableDetailItem?.(item)
        )
      ){
        return null;
      }

      return {
        item,
        source:{
          type:stash ? "stash" : "loot",
          index
        }
      };
    }

    panel.addEventListener(
      "pointerdown",
      event=>{
        if(inlineHost && window.EFRHub?.isStorageSellMode?.())return;
        const target=
          event.target.closest(
            ".loadoutSlot,.efrSlotItem,.efrPetCageCard,.loadoutKeySlot"
          );

        if(
          !target ||
          event.target.closest("button")
        ){
          return;
        }

        const pet=
          loadoutPetFromTarget(target);

        const weapon=
          loadoutWeaponFromTarget(target);

        const detailItem=
          loadoutDetailItemFromTarget(target);

        const keySlot=
          target.closest(
            ".loadoutKeySlot[data-key-index]"
          );

        const keyIndex=
          keySlot
            ? Number(keySlot.dataset.keyIndex)
            : -1;

        const storedKeys=
          Array.isArray(G()?.save?.keys)
            ? G().save.keys
            : [];

        const keyEntry=
          keyIndex>=0
            ? storedKeys[keyIndex]
            : null;

        const keyType=
          typeof keyEntry==="string"
            ? keyEntry
            : keyEntry?.keyType || null;

        const keyUses=
          typeof keyEntry==="object" && keyEntry
            ? Math.max(1,Math.min(3,Math.floor(Number(keyEntry.usesLeft))||3))
            : 3;

        if(!pet && !weapon && !detailItem && !keyType){
          return;
        }

        clearTimeout(weaponLongPressTimer);
        weaponLongPressTriggered=false;

        weaponLongPressTimer=setTimeout(()=>{
          weaponLongPressTriggered=true;
          weaponLongPressSuppressUntil=
            Date.now()+450;
          panelActivationGate.stamp();

          if(keyType){
            openKeyDetail(keyType,keyUses);
          }else if(pet){
            window.EFRHub?.openPetDetail?.(
              pet.id
            );
          }else if(weapon){
            window.EFRHub?.openWeaponDetail?.(
              weapon.item,
              weapon.source
            );
          }else if(detailItem){
            window.EFRHub?.openItemDetail?.(
              detailItem.item,
              detailItem.source
            );
          }
        },550);
      },
      {
        passive:true,
        capture:true
      }
    );

    panel.addEventListener(
      "pointercancel",
      ()=>{
        clearTimeout(weaponLongPressTimer);
        weaponLongPressTimer=null;
        weaponLongPressTriggered=false;
      },
      {capture:true}
    );

    // ドラッグは共通エンジン（段5: EFRItemUI.createDragEngine）
    // 駆動にし、ここは出撃準備面のアダプタだけを持つ。
    //
    // 装備枠ドラッグ（従来の専用実装と同じ作法）: 閾値を超えたら
    // 開始し、離したマスへ handleGridCellTap で転送する。
    // バッグは転送元にできない（FIX A）。この pointerup はタップ
    // として処理させず（離した先が装備枠自身でもダブルタップ
    // 扱いにしない）、後続の click も抑止する（suppressOn:
    // "active" が従来の finishSlotDrag の作法）。
    const slotDragEngine=
      window.EFRItemUI.createDragEngine({
        root:panel,
        listenOnWindow:true,
        suppressOn:"active",
        retargetOnUp:true,
        offsetFromStart:true,
        enabled:()=>!(
          inlineHost &&
          window.EFRHub?.isStorageSellMode?.()
        ),
        sourceAt:target=>{
          const slotEl=
            target?.closest?.(".loadoutSlot");

          if(
            !slotEl ||
            !panel.contains(slotEl) ||
            target.closest("button")
          ){
            return null;
          }

          const slotName=slotEl.dataset.equipmentSlot;
          const item=G().save.equipment?.[slotName];

          if(
            !item ||
            window.EFRItemOps?.isBackpackSlot?.(slotName)
          ){
            return null;
          }

          return {element:slotEl,slotName,item};
        },
        targetAt:(x,y)=>{
          const dropEl=
            document.elementFromPoint?.(x,y);
          const cell=dropEl?.closest?.(".efrSlotCell");

          return cell && panel.contains(cell)
            ? {element:cell,cell}
            : null;
        },
        onBegin:state=>{
          // 長押し詳細とは競合させない。
          clearTimeout(weaponLongPressTimer);
          weaponLongPressTimer=null;
          weaponLongPressTriggered=false;

          selSet({
            surface:"equipment",
            slot:state.source.slotName,
            item:state.source.item
          });

          document
            .querySelectorAll(
              "#loadoutStash .efrSlotItem,"+
              "#loadoutCases .efrSlotItem,"+
              "#loadoutCarry .efrSlotItem,"+
              ".efrPetCageCard,"+
              ".loadoutKeySlot,"+
              ".loadoutSlot"
            )
            .forEach(el=>{
              el.classList.remove("efrSelected");
            });

          state.source.element.classList.add("efrSelected");
        },
        drop:(source,target)=>{
          if(target?.cell){
            handleGridCellTap(target.cell);
          }
        }
      });

    // グリッド／リスト面のドラッグ（段5で新規に共通化）。
    // 開始時にタップと同じ選択を立て、落下はタップ転送
    // （handleGridCellTap／handleCaseTransfer／装備枠タップ）の
    // 再演にする。規則はタップ側と完全に同じ。
    const gridDragEngine=
      window.EFRItemUI.createDragEngine({
        root:panel,
        capturePointer:true,
        suppressOn:"active",
        retargetOnUp:true,
        enabled:()=>!(
          inlineHost &&
          window.EFRHub?.isStorageSellMode?.()
        ),
        sourceAt:target=>{
          if(!target?.closest || target.closest("button")){
            return null;
          }

          const keySlot=
            target.closest(
              ".loadoutKeySlot[data-key-index]"
            );

          if(keySlot && panel.contains(keySlot)){
            const index=Number(keySlot.dataset.keyIndex);
            const entry=
              (
                Array.isArray(G().save.keys)
                  ? G().save.keys
                  : []
              )[index];

            if(!entry){
              return null;
            }

            return {
              element:keySlot,
              surface:"keys",
              index,
              entry
            };
          }

          const cageCard=
            target.closest(
              ".efrPetCageCard[data-pet-id]"
            );

          if(cageCard && panel.contains(cageCard)){
            const petId=
              String(cageCard.dataset.petId||"");
            const animal=
              (G().save.animals||[])
                .find(
                  entry=>
                    String(entry?.id||"")===petId
                );

            if(!animal){
              return null;
            }

            return {
              element:cageCard,
              surface:"cage",
              petId,
              item:animal
            };
          }

          const gridItem=
            target.closest(".efrSlotItem");

          if(!gridItem || !panel.contains(gridItem)){
            return null;
          }

          const index=Number(
            gridItem.dataset.gridItemIndex
          );

          if(!Number.isInteger(index)){
            return null;
          }

          const caseBox=
            gridItem.closest("[data-case-slot]");

          if(caseBox){
            const caseSlot=
              Number(caseBox.dataset.caseSlot);
            const caseItems=
              window.EFRBaseCore
                ?.equippedCase?.(caseSlot)?.items || [];
            const item=caseItems[index];

            return item
              ? {
                  element:gridItem,
                  surface:"case",
                  caseSlot,
                  item
                }
              : null;
          }

          const container=
            gridItem.closest(
              "#loadoutStash,#loadoutCarry"
            );

          if(!container){
            return null;
          }

          const surface=
            container.id==="loadoutStash"
              ? "stash"
              : "carry";
          const items=
            surface==="stash"
              ? (G().save.stash||[])
              : (G().player.loot||[]);
          const item=items[index];

          return item
            ? {element:gridItem,surface,item}
            : null;
        },
        targetAt:(x,y)=>{
          const el=
            document.elementFromPoint?.(x,y);

          if(!el?.closest){
            return null;
          }

          const cell=el.closest(".efrSlotCell");

          if(cell && panel.contains(cell)){
            return {element:cell,cell};
          }

          // ケージのマスも落とし先にする（入れ替え／移動／戻す）。
          const cageSlotEl=
            el.closest(".efrPetCageSlot");

          if(cageSlotEl && panel.contains(cageSlotEl)){
            return {
              element:cageSlotEl,
              cageSlot:Number(
                cageSlotEl.dataset.cageSlot
              )
            };
          }

          const slotEl=el.closest(".loadoutSlot");

          if(
            slotEl &&
            panel.contains(slotEl) &&
            !el.closest("button")
          ){
            return {element:slotEl,slotEl};
          }

          return null;
        },
        onBegin:state=>{
          // 長押し詳細とは競合させない。
          clearTimeout(weaponLongPressTimer);
          weaponLongPressTimer=null;
          weaponLongPressTriggered=false;

          const source=state.source;

          if(source.surface==="keys"){
            selSet({
              surface:"keys",
              index:source.index,
              item:window.EFRItemOps.buildKeyItem(
                source.entry,
                keyType=>keyInfo(keyType).name
              )
            });
          }else if(source.surface==="cage"){
            selSet({
              surface:"cage",
              petId:source.petId,
              item:source.item
            });
          }else if(source.surface==="case"){
            selSet({
              surface:"case",
              caseSlot:source.caseSlot,
              item:source.item
            });
          }else{
            selSet({
              surface:source.surface,
              item:source.item
            });
          }

          document
            .querySelectorAll(
              "#loadoutStash .efrSlotItem,"+
              "#loadoutCases .efrSlotItem,"+
              "#loadoutCarry .efrSlotItem,"+
              ".efrPetCageCard,"+
              ".loadoutKeySlot,"+
              ".loadoutSlot"
            )
            .forEach(el=>{
              el.classList.remove("efrSelected");
            });

          state.source.element.classList.add("efrSelected");
        },
        drop:(source,target)=>{
          if(!target){
            return;
          }

          if(source.surface==="case"){
            if(target.cell){
              handleCaseTransfer(target.cell);
            }
            return;
          }

          if(Number.isInteger(target.cageSlot)){
            handleCageSlotDrop(
              source,
              target.cageSlot,
              target.element
            );
            return;
          }

          if(target.cell){
            handleGridCellTap(target.cell);
            return;
          }

          if(target.slotEl){
            // 装備枠への落下は装備枠タップの再演。
            handlePanelTapCore({target:target.slotEl});
            updateCompareStrip();
            renderLoadoutDetailBar();
          }
        }
      });

    panel.addEventListener(
      "pointerup",
      event=>{
        clearTimeout(weaponLongPressTimer);
        weaponLongPressTimer=null;
        if(inlineHost && (
          (
            window.EFRHub?.isStorageSellMode?.() &&
            !event.target.closest("#loadoutFilters [data-filter]")
          ) ||
          event.target.closest("#loadoutStash [data-action]")
        )){
          return;
        }

        if(weaponLongPressTriggered){
          panelActivationGate.stamp();
          weaponLongPressSuppressUntil=
            Date.now()+450;

          event.preventDefault();
          event.stopImmediatePropagation();

          weaponLongPressTriggered=false;
          return;
        }

        panelActivationGate.stamp();
        event.preventDefault();
        handlePanelTap(event);
      },
      {
        passive:false,
        capture:true
      }
    );

    panel.addEventListener(
      "click",
      event=>{
        if(inlineHost && (
          (
            window.EFRHub?.isStorageSellMode?.() &&
            !event.target.closest("#loadoutFilters [data-filter]")
          ) ||
          event.target.closest("#loadoutStash [data-action]")
        )){
          return;
        }
        if(
          Date.now()<
          weaponLongPressSuppressUntil
        ){
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }

        // ドラッグ直後の click はタップとして処理しない。
        if(
          slotDragEngine.suppressActive() ||
          gridDragEngine.suppressActive()
        ){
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

  function matches(x){
    if(filter==="all") return true;

    const k=kind(x);

    if(filter==="weapon") return k==="weapon";
    if(filter==="armor") return k==="armor";
    if(filter==="backpack") return k==="backpack";
    if(filter==="material") return k==="material" || k==="loot";
    if(filter==="heal") return k==="heal";

    return true;
  }

  function storeSelectedKey(item,sourceItems){
    if(
      !item ||
      item.kind!=="key" ||
      !item.keyType ||
      !Array.isArray(sourceItems) ||
      !sourceItems.includes(item)
    ){
      return false;
    }

    if(!Array.isArray(G().save.keys)){
      G().save.keys=[];
    }

    if(G().save.keys.length>=window.EFRItemOps.MAX_KEYS){
      alert("鍵保管は3個までです。");
      return false;
    }

    // 保管の核（上限検証＋エントリ追加）は EFRItemOps 側（段7）。
    if(
      !window.EFRItemOps.storeKeyCore(
        G().save,
        item.keyType,
        item.usesLeft
      )
    ){
      return false;
    }

    sourceItems.splice(sourceItems.indexOf(item),1);

    save();
    G().renderInventory?.();
    selSet(null);
    render();

    return true;
  }

  function takeStoredKey(
    index,
    destination,
    gridX,
    gridY
  ){
    const storedKeys=
      Array.isArray(G().save.keys)
        ? G().save.keys
        : [];

    const sourceIndex=Number(index);
    const storedEntry=storedKeys[sourceIndex];

    // 実アイテム化は EFRItemOps.buildKeyItem（段7）。
    const item=
      window.EFRItemOps.buildKeyItem(
        storedEntry,
        keyType=>keyInfo(keyType).name
      );

    if(!item){
      return false;
    }

    const destinationItems=
      destination==="stash"
        ? (G().save.stash || [])
        : (G().player.loot || []);

    const destinationCapacity=
      destination==="stash"
        ? Number(
            window.EFRHub?.storageCapacity?.() ||
            0
          )
        : capacity();

    if(destination==="carry"){
      if(
        carriedWeight()+
        (G().itemWeight?.(item)||0)>
        carriedWeightCapacity()+0.0001
      ){
        alert("装備・持込品の重量上限を超えています。");
        return false;
      }
    }

    // 取り出しの核（配置成功時のみ保管から抜く）は
    // EFRItemOps.takeKeyCore（段7）。
    const taken=
      window.EFRItemOps.takeKeyCore(
        G().save,
        sourceIndex,
        destinationItems,
        destinationCapacity,
        Number(gridX),
        Number(gridY),
        destination==="carry" ? window.EFRGrid?.carryColumns : undefined,
        destination==="carry" ? window.EFRGrid?.carryShape : undefined,
        item
      );

    if(!taken){
      return false;
    }

    save();
    G().renderInventory?.();
    selSet(null);
    render();

    return true;
  }

  /*
   * 装備プリセット（出撃準備）。
   *
   * 現在の装備一式（武器1・武器2・頭・胴・脚・バッグ）を最大5件
   * まで名前つきで保存し、1タップで再装備する。各スロットには
   * 「個体の同一性」と「型の署名」を記録する:
   *   - 個体: アイテムへ iid（インスタンスID）を刻み、適用時は
   *     まず iid 一致の実物を倉庫・持込・ケースから探す。iid が
   *     失われている場合に備え、主要フィールドの署名（sig）の
   *     一致も「その個体」とみなす。
   *   - 型: 名前＋種別。個体が見つからない場合は同名・同種の
   *     中から IP 最大のものを代替として選び、結果に必ず明示
   *     する（黙って別物を装備することはしない）。代替の同点
   *     決着は 耐久の大きい順 → 置き場所（倉庫→持込→ケース）
   *     → 配列の早い順。
   * ペット（武器枠の参照）は petId が同一性になる。
   * クイック使用枠の登録はプリセットの対象外（装備のみ）。
   *
   * 適用は手動装備と同じ equipSelectedItemToSlot /
   * equipCagePetToSlot を選択経由で駆動するため、スロット
   * 適合・バッグ入替・ケース制限などの規則は既存のものが
   * そのまま効く。適用順はバッグを最後にする（バッグ入替で
   * 持込の中身が倉庫へ溢れるため、他スロットを確定させてから
   * バッグを入れ替える方が中身の行き先が安定する）。
   */
  const PRESET_MAX=5;
  const PRESET_SLOTS=[
    "weapon1","weapon2","head","chest","legs","backpack"
  ];
  const PRESET_APPLY_ORDER=[
    "weapon1","weapon2","head","chest","legs","backpack"
  ];
  const PRESET_SLOT_LABEL={
    weapon1:"武器1",
    weapon2:"武器2",
    head:"頭",
    chest:"胴",
    legs:"脚",
    backpack:"バッグ"
  };

  let presetIidCounter=0;
  let presetRenamingIndex=-1;
  let lastPresetResult=null;

  function presetEsc(text){
    return String(text ?? "")
      .replace(/&/g,"&amp;")
      .replace(/</g,"&lt;")
      .replace(/>/g,"&gt;")
      .replace(/"/g,"&quot;");
  }

  function newPresetIid(){
    presetIidCounter+=1;
    return "i"+
      Date.now().toString(36)+
      presetIidCounter.toString(36)+
      Math.floor(Math.random()*46656).toString(36);
  }

  // 個体の署名: iid を失った実物でも「同じ個体」と判定できる
  // よう、見た目と性能を決める主要フィールドを固定順で並べる。
  // グリッド座標（gridX/gridY 等）は配置で変わるため含めない。
  function presetItemSignature(item){
    if(!item||typeof item!=="object")return "";
    const listSig=(list,map)=>
      (Array.isArray(list)?list:[]).map(map).join(",");
    return JSON.stringify({
      n:String(item.name||""),
      k:String(item.kind||""),
      st:String(item.slotType||""),
      r:Number(item.rarity||1),
      lv:Number(item.weaponLevel||item.armorLevel||item.level||0),
      d:Number(item.durability||0),
      md:Number(item.maxDurability||0),
      dmg:Number(item.damage||0),
      red:Number(item.reduction||0),
      cap:Number(item.capacity||item.baseCapacity||0),
      ms:item.magicStaff?1:0,
      o:listSig(item.options,o=>
        typeof o==="string"?o:String(o?.id||o?.type||o?.name||"")
      ),
      m:listSig(item.mods,m=>
        String(m?.id||"")+":"+String(m?.rarity??"")
      ),
      sp:listSig(item.spells,s=>
        typeof s==="string"?s:String(s?.id||s?.name||"")
      )
    });
  }

  // 装備中アイテム → プリセットの記録。iid はここで刻む
  // （装備オブジェクト自体に残るため、セーブ・複製を跨いでも
  // 同一個体を追える）。
  function presetRecordOf(item){
    if(!item||typeof item!=="object")return null;
    if(item.kind==="pet"&&item.petId){
      return {
        petId:String(item.petId),
        name:name(item),
        kind:"pet"
      };
    }
    if(!item.iid){
      item.iid=newPresetIid();
    }
    return {
      iid:String(item.iid),
      name:name(item),
      kind:kind(item),
      sig:presetItemSignature(item)
    };
  }

  function presetRecordMatches(record,item){
    if(!record||!item||typeof item!=="object")return false;
    if(record.kind==="pet"){
      return item.kind==="pet"&&
        String(item.petId||"")===String(record.petId||"");
    }
    if(
      record.iid&&item.iid&&
      String(item.iid)===String(record.iid)
    ){
      return true;
    }
    if(
      record.sig&&
      presetItemSignature(item)===record.sig
    ){
      return true;
    }
    return false;
  }

  function presetSanitizeEntry(raw){
    if(!raw||typeof raw!=="object")return null;
    const slots={};
    for(const key of PRESET_SLOTS){
      const rec=raw.slots?.[key];
      slots[key]=
        rec&&typeof rec==="object"&&(rec.name||rec.petId)
          ? {
              iid:rec.iid?String(rec.iid):null,
              petId:rec.petId?String(rec.petId):null,
              name:String(rec.name||"不明なアイテム"),
              kind:String(rec.kind||"item"),
              sig:rec.sig?String(rec.sig):null
            }
          : null;
    }
    return {
      name:String(raw.name||"").trim()||"プリセット",
      slots
    };
  }

  // 読み取りは常に整形済みの写しを返し、書き戻しは
  // writePresets 経由に統一する。
  function presetsState(){
    const saveData=G()?.save;
    if(!saveData)return [];
    if(!Array.isArray(saveData.presets)){
      saveData.presets=[];
    }
    const out=[];
    for(let i=0;i<PRESET_MAX;i++){
      out.push(presetSanitizeEntry(saveData.presets[i]));
    }
    return out;
  }

  function writePresets(state){
    const saveData=G()?.save;
    if(!saveData)return;
    saveData.presets=
      state.slice(0,PRESET_MAX).map(entry=>entry||null);
  }

  function savePreset(index){
    const equipment=G()?.save?.equipment||{};
    const slots={};
    for(const key of PRESET_SLOTS){
      slots[key]=presetRecordOf(equipment[key]||null);
    }
    const state=presetsState();
    state[index]={
      name:state[index]?.name||("プリセット"+(index+1)),
      slots
    };
    writePresets(state);
    presetRenamingIndex=-1;
    lastPresetResult=null;
    save();
    render();
  }

  function deletePreset(index){
    const state=presetsState();
    state[index]=null;
    writePresets(state);
    presetRenamingIndex=-1;
    lastPresetResult=null;
    save();
    render();
  }

  function renamePreset(index,newName){
    const state=presetsState();
    if(state[index]){
      state[index]={
        ...state[index],
        name:String(newName||"").trim()||state[index].name
      };
      writePresets(state);
      save();
    }
    presetRenamingIndex=-1;
    render();
  }

  // 探索対象の置き場所（倉庫→持込→装着中ケース）。
  function presetPools(){
    const pools=[
      {surface:"stash",items:G()?.save?.stash||[]},
      {surface:"carry",items:G()?.player?.loot||[]}
    ];
    const slotCount=
      Number(window.EFRBaseCore?.warehouseSlotCount?.()||0);
    for(let s=0;s<slotCount;s++){
      const caseItem=
        window.EFRBaseCore?.equippedCase?.(s);
      if(caseItem&&Array.isArray(caseItem.items)){
        pools.push({
          surface:"case",
          caseSlot:s,
          items:caseItem.items
        });
      }
    }
    return pools;
  }

  function presetFindExact(record){
    const pools=presetPools();
    // iid＋sig の両方一致を最優先し、次に iid、最後に sig。
    for(const mode of ["iidSig","iid","sig"]){
      for(const pool of pools){
        for(const item of pool.items){
          if(!item||typeof item!=="object")continue;
          const iidHit=
            !!record.iid&&!!item.iid&&
            String(item.iid)===String(record.iid);
          const sigHit=
            !!record.sig&&
            presetItemSignature(item)===record.sig;
          if(mode==="iidSig"&&iidHit&&sigHit)return {pool,item};
          if(mode==="iid"&&iidHit)return {pool,item};
          if(mode==="sig"&&sigHit)return {pool,item};
        }
      }
    }
    return null;
  }

  function presetSlotCompatible(item,slotKey){
    const target=slot(item);
    if(slotKey==="weapon1"||slotKey==="weapon2"){
      return target==="weapon";
    }
    return target===slotKey;
  }

  // 代替候補: 同名・同種・スロット適合の中から IP 最大。
  // 同点は 耐久 → 置き場所（倉庫→持込→ケース）→ 早い順。
  function presetFindSubstitute(record,slotKey){
    const poolRank={stash:0,carry:1,case:2};
    let best=null;
    for(const pool of presetPools()){
      pool.items.forEach((item,itemIndex)=>{
        if(!item||typeof item!=="object")return;
        if(item.kind==="pet")return;
        if(name(item)!==record.name)return;
        if(kind(item)!==record.kind)return;
        if(!presetSlotCompatible(item,slotKey))return;
        const ip=Number(G()?.itemPower?.(item));
        const cand={
          pool,
          item,
          score:Number.isFinite(ip)?ip:0,
          durability:Number(
            item.durability??item.maxDurability??0
          ),
          rank:poolRank[pool.surface]??3,
          index:itemIndex
        };
        if(
          !best||
          cand.score>best.score||
          (cand.score===best.score&&
            cand.durability>best.durability)||
          (cand.score===best.score&&
            cand.durability===best.durability&&
            cand.rank<best.rank)||
          (cand.score===best.score&&
            cand.durability===best.durability&&
            cand.rank===best.rank&&
            cand.index<best.index)
        ){
          best=cand;
        }
      });
    }
    return best?{pool:best.pool,item:best.item}:null;
  }

  // 見つけた実物を対象スロットへ装備する。ケース内からは直接
  // 装備できないため、先に倉庫へ移してから（手動の「倉庫へ」
  // と同じ: 入らなければ中止）通常の装備経路に乗せる。
  function presetEquipFound(found,slotKey,record){
    let pool=found.pool;
    let item=found.item;
    if(pool.surface==="case"){
      const added=
        window.EFRBaseCore?.addStashItems?.(
          [item],
          {allOrNothing:true,silent:true}
        );
      if(!added?.success)return false;
      const fromIndex=pool.items.indexOf(item);
      if(fromIndex>=0)pool.items.splice(fromIndex,1);
      const stashItems=G()?.save?.stash||[];
      item=
        stashItems.find(entry=>
          presetRecordMatches(record,entry)
        )||null;
      if(!item)return false;
      pool={surface:"stash",items:stashItems};
    }
    selSet({surface:pool.surface,item});
    return equipSelectedItemToSlot(slotKey);
  }

  function presetEquipPet(record,slotKey){
    const petId=String(record.petId||"");
    // 持込・倉庫に参照があれば通常の装備経路を使う。
    for(const surface of ["carry","stash"]){
      const items=
        surface==="carry"
          ? (G()?.player?.loot||[])
          : (G()?.save?.stash||[]);
      const ref=items.find(
        item=>
          item?.kind==="pet"&&
          String(item.petId||"")===petId
      );
      if(ref){
        selSet({surface,item:ref});
        return equipSelectedItemToSlot(slotKey);
      }
    }
    const animal=
      (G()?.save?.animals||[])
        .find(pet=>String(pet?.id||"")===petId);
    if(!animal)return false;
    selSet({
      surface:"cage",
      petId:String(animal.id),
      item:petReference(animal)
    });
    return equipCagePetToSlot(slotKey);
  }

  function applyPreset(index){
    const preset=presetsState()[index];
    if(!preset)return;
    const lines=[];
    let recorded=0;
    for(const slotKey of PRESET_APPLY_ORDER){
      const record=preset.slots?.[slotKey];
      if(!record)continue;
      recorded+=1;
      const label=PRESET_SLOT_LABEL[slotKey];
      const current=G()?.save?.equipment?.[slotKey]||null;
      if(presetRecordMatches(record,current)){
        lines.push({
          status:"exact",
          text:label+"："+record.name+"（装備済み）"
        });
        continue;
      }
      if(record.kind==="pet"){
        const ok=presetEquipPet(record,slotKey);
        lines.push(ok
          ? {status:"exact",text:label+"："+record.name}
          : {
              status:"missing",
              text:label+"："+record.name+
                "（見つからないか、装備できませんでした）"
            });
        continue;
      }
      let found=presetFindExact(record);
      let status="exact";
      if(!found){
        found=presetFindSubstitute(record,slotKey);
        status="substitute";
      }
      if(!found){
        lines.push({
          status:"missing",
          text:label+"："+record.name+"（見つかりません）"
        });
        continue;
      }
      const foundName=name(found.item);
      const ok=presetEquipFound(found,slotKey,record);
      if(ok){
        lines.push({
          status,
          text:status==="exact"
            ? label+"："+foundName
            : label+"："+record.name+" → 代替："+foundName
        });
      }else{
        lines.push({
          status:"missing",
          text:label+"："+record.name+"（装備できませんでした）"
        });
      }
    }
    lastPresetResult={
      title:"「"+preset.name+"」を適用しました",
      lines:recorded
        ? lines
        : [{status:"missing",text:"装備の記録がありません"}]
    };
    selSet(null);
    save();
    render();
  }

  function renderPresets(){
    const host=document.getElementById("loadoutPresets");
    if(!host)return;
    const state=presetsState();
    host.innerHTML=state.map((entry,index)=>{
      if(presetRenamingIndex===index&&entry){
        return `
          <div class="loadoutPresetRow loadoutPresetEditing">
            <input
              class="loadoutPresetNameInput"
              type="text"
              maxlength="24"
              value="${presetEsc(entry.name)}"
            >
            <span class="loadoutPresetButtons">
              <button type="button" data-preset-action="renameCommit" data-preset-index="${index}">決定</button>
              <button type="button" data-preset-action="renameCancel" data-preset-index="${index}">やめる</button>
            </span>
          </div>`;
      }
      if(!entry){
        return `
          <div class="loadoutPresetRow loadoutPresetEmpty">
            <span class="loadoutPresetName">プリセット${index+1}</span>
            <span class="loadoutPresetButtons">
              <button type="button" data-preset-action="save" data-preset-index="${index}">現在の装備を保存</button>
            </span>
          </div>`;
      }
      const summary=PRESET_SLOTS
        .map(key=>entry.slots?.[key])
        .filter(Boolean)
        .map(rec=>rec.name)
        .join(" / ");
      return `
        <div class="loadoutPresetRow">
          <span class="loadoutPresetName">${presetEsc(entry.name)}</span>
          <span class="loadoutPresetSummary">${presetEsc(summary||"")}</span>
          <span class="loadoutPresetButtons">
            <button type="button" data-preset-action="apply" data-preset-index="${index}">適用</button>
            <button type="button" data-preset-action="save" data-preset-index="${index}">上書き</button>
            <button type="button" data-preset-action="rename" data-preset-index="${index}">名前</button>
            <button type="button" data-preset-action="delete" data-preset-index="${index}">削除</button>
          </span>
        </div>`;
    }).join("");

    const resultBox=
      document.getElementById("loadoutPresetResult");
    if(resultBox){
      if(lastPresetResult){
        resultBox.innerHTML=
          `<div class="loadoutPresetResultTitle">${presetEsc(lastPresetResult.title)}</div>`+
          lastPresetResult.lines.map(line=>
            `<div class="loadoutPresetResultLine presetResult-${line.status}">${presetEsc(line.text)}</div>`
          ).join("");
        resultBox.hidden=false;
      }else{
        resultBox.innerHTML="";
        resultBox.hidden=true;
      }
    }
  }

    function equipSelectedItemToSlot(slotName){
    if(
      ![
        "weapon1",
        "weapon2",
        "head",
        "chest",
        "legs",
        "backpack"
      ].includes(slotName)
    ){
      return false;
    }

    const source=selGet()?.surface;

    if(
      source!=="stash" &&
      source!=="carry"
    ){
      return false;
    }

    const sourceItems=
      source==="stash"
        ? (G().save.stash||[])
        : (G().player.loot||[]);

    const sourceIndex=
      sourceItems.indexOf(selGet()?.item);

    const item=
      sourceIndex>=0
        ? sourceItems[sourceIndex]
        : null;

    if(!item){
      return false;
    }

    const target=slot(item);

    if(item.kind==="pet"){
      if(G().save.player?.classId!=="trainer"){
        G().logMessage?.(
          "ペットを装備できるのはペット好きだけです"
        );
        return false;
      }

      if(
        slotName!=="weapon1" &&
        slotName!=="weapon2"
      ){
        return false;
      }

      if(!item.petId){
        return false;
      }

      const pet=
        (G().save.animals||[])
          .find(
            animal=>
              String(animal?.id||"")===
              String(item.petId)
          );

      if(!pet){
        return false;
      }

      const equipment=
        G().save.equipment||{};

      const old=
        equipment[slotName];

      /*
       * 同じ個体を別weapon slotへ移す場合、
       * EFRPet.equipAnimal() が旧slotを消して
       * 新slotへ正式に装備する。
       *
       * その個体をstashへ戻すことはしない。
       */
      const samePetAlreadyEquipped=
        window.EFRSpecTables.WEAPON_SLOTS
          .some(
            otherSlot=>
              otherSlot!==slotName &&
              equipment[otherSlot]?.kind==="pet" &&
              String(
                equipment[otherSlot]?.petId||""
              )===String(pet.id)
          );

      /*
       * 現在のtargetが別アイテムなら、
       * それを倉庫へ戻す必要がある。
       */
      const oldForStash=
        old &&
        !(
          old.kind==="pet" &&
          String(old.petId||"")===String(pet.id)
        )
          ? normalizePetReference(old)
          : null;

      let nextStash=null;

      if(oldForStash){
        nextStash=
          (G().save.stash||[]).filter(
            (_,index)=>
              !(source==="stash" && index===sourceIndex)
          ).map(clone);

        nextStash.push(
          clone(oldForStash)
        );

        try{
          window.EFRGrid.layout(
            nextStash,
            stashCapacity()
          );
        }catch(error){
          window.EFRGrid.flash();
          return false;
        }
      }

      /*
       * ここで初めて正式なペット装備処理へ渡す。
       * equipment を loadout 側から直接書き換えない。
       */
      if(
        !window.EFRPet?.equipAnimal?.(
          pet.id,
          slotName,
          {deferCommit:true}
        )
      ){
        return false;
      }

      sourceItems.splice(sourceIndex,1);

      if(nextStash){
        G().save.stash.splice(
          0,
          G().save.stash.length,
          ...nextStash
        );
      }

      /*
       * 同じ個体を別枠から移動した場合は、
       * EFRPet.equipAnimal() が旧枠を解除済み。
       * その旧枠のペットをstashへ入れない。
       */
      void samePetAlreadyEquipped;

      G().refreshBackpackCapacity?.();
      save();
      G().renderInventory?.();
      window.EFRHub?.render?.();

      selSet(null);
      render();

      return true;
    }

    if(target==="weapon"){
      if(
        slotName!=="weapon1" &&
        slotName!=="weapon2"
      ){
        return false;
      }
    }else if(
      target!==slotName
    ){
      return false;
    }

    let nextCarry=null;
    // バッグ→バッグの入替かどうか（旧バッグがある場合のみ）。
    // 入替は「中身と旧バッグを倉庫へ戻し、新バッグは空で装備」
    // が規則で、収まるかの検証はしない（下の old 処理で計画する）。
    let bagSwap=false;
    let bagSwapStash=null;
    if(slotName==="backpack"){
      if(G().save.equipment?.backpack){
        bagSwap=true;
        nextCarry=[];
      }else{
        nextCarry=
          (G().player.loot||[])
            .filter((_,index)=>!(source==="carry" && index===sourceIndex))
            .map(clone);

        const nextCapacity=G().backpackCapacityForItem?.(item);
        if(!Number.isFinite(nextCapacity) || nextCapacity<1){
          G().logMessage?.("新しいバックパックの容量を計算できません");
          window.EFRGrid?.flash?.();
          return false;
        }

        // 配置は「装備した後」の形（新しいバッグ自身の列数）で
        // 検証する。現在の列数（未装備ならポケットの2列）で検証
        // すると、幅広の品があるだけで装備を誤って拒否してしまう。
        const nextShape=
          window.EFRGrid?.carryShapeFor?.(item) ?? null;

        try{
          window.EFRGrid.layout(
            nextCarry,
            nextShape ? nextShape.count : nextCapacity,
            nextShape ? nextShape.cols : (
              G().backpackGridColumnsForItem?.(item,nextCarry) ??
              window.EFRGrid?.carryColumns
            ),
            nextShape
          );
        }catch(error){
          G().logMessage?.("現在の持込品が新しいバックパックに収まりません");
          window.EFRGrid?.flash?.();
          return false;
        }
      }
    }

    const equipment=
      G().save.equipment||{};

    const old=
      equipment[slotName];

    const stash=
      G().save.stash||[];

    let nextStash=null;

    if(old && bagSwap){
      /*
       * バッグ入替: 持込の中身と旧バッグを倉庫へ戻す計画を立てる。
       * 倉庫は容量制限付きグリッドなので入る分だけ移す。
       * 入らなかった分がある間は入替を中止し、移せた分は倉庫へ、
       * 残りと旧バッグは手元に残す（品は失わない）。
       */
      if(!window.EFRGrid?.canFit){
        return false;
      }

      const spillContents=
        (G().player.loot||[])
          .filter((_,index)=>!(source==="carry" && index===sourceIndex));

      // 計画の間、新しいバッグは元の場所に残したまま数える
      // （倉庫から装備する場合も、そのマスを占有したまま）。
      let candidate=
        (G().save.stash||[]).map(clone);
      const rejected=[];

      const tryAdd=(entry)=>{
        const trial=candidate.map(clone);
        trial.push(clone(entry));
        let fits=false;
        try{
          fits=!!window.EFRGrid.canFit(trial,stashCapacity());
          if(fits)window.EFRGrid.layout(trial,stashCapacity());
        }catch(error){
          fits=false;
        }
        if(fits){
          candidate=trial;
        }
        return fits;
      };

      for(const entry of spillContents){
        if(!tryAdd(entry))rejected.push(entry);
      }

      const blockedAtOldBag=
        !rejected.length && !tryAdd(old);

      if(rejected.length || blockedAtOldBag){
        G().save.stash.splice(
          0,
          G().save.stash.length,
          ...candidate
        );

        const rejectedSet=new Set(rejected);
        const remainingCarry=
          (G().player.loot||[])
            .filter(
              (entry,index)=>
                (source==="carry" && index===sourceIndex) ||
                rejectedSet.has(entry)
            );
        G().player.loot.splice(
          0,
          G().player.loot.length,
          ...remainingCarry
        );

        save();
        G().renderInventory?.();
        window.EFRGrid?.flash?.();
        G().logMessage?.("倉庫に空きがなく、バッグを入れ替えられませんでした");
        render();
        return false;
      }

      // 全て移せた。倉庫から装備する場合は新しいバッグを
      // 確定内容から外す（装備側へ載るため）。
      if(source==="stash"){
        candidate.splice(sourceIndex,1);
      }
      bagSwapStash=candidate;
      G().logMessage?.("バッグを入れ替えました。中身と古いバッグは倉庫へ戻しました");
    }

    if(old && !bagSwap){
      const oldForStash=
        normalizePetReference(old);

      nextStash=
        stash
          .filter(
            (_,index)=>
              !(source==="stash" && index===sourceIndex)
          )
          .map(clone);

      nextStash.push(
        clone(oldForStash)
      );

      try{
        window.EFRGrid.layout(
          nextStash,
          stashCapacity()
        );
      }catch(error){
        window.EFRGrid.flash();
        return false;
      }
    }

    if(bagSwap){
      nextStash=bagSwapStash;
    }

    equipment[slotName]=clone(item);
    if(source==="carry" && nextCarry){
      G().player.loot.splice(
        0,
        G().player.loot.length,
        ...nextCarry
      );
    }else{
      sourceItems.splice(sourceIndex,1);
      if(nextCarry){
        G().player.loot.splice(
          0,
          G().player.loot.length,
          ...nextCarry
        );
      }
    }

    if(nextStash){
      G().save.stash.splice(
        0,
        G().save.stash.length,
        ...nextStash
      );
    }

    G().refreshBackpackCapacity?.();
    save();
    G().renderInventory?.();

    selSet(null);
    render();

    return true;
  }

  

    function equipCagePetToSlot(slotName){
    if(
      slotName!=="weapon1" &&
      slotName!=="weapon2"
    ){
      return false;
    }

    if(G().save.player?.classId!=="trainer"){
      G().logMessage?.(
        "ペットを装備できるのはペット好きだけです"
      );
      return false;
    }

    if(selGet()?.surface!=="cage"){
      return false;
    }

    const petId=
      String(selGet()?.petId||"");

    const animal=
      (G().save.animals||[])
        .find(
          pet=>
            String(pet?.id||"")===petId
        );

    if(!animal){
      return false;
    }

    const equipment=
      G().save.equipment||{};

    const old=
      equipment[slotName];

    const oldForStash=
      old &&
      !(
        old.kind==="pet" &&
        String(old.petId||"")===String(animal.id)
      )
        ? normalizePetReference(old)
        : null;

    let nextStash=null;

    if(oldForStash){
      nextStash=(G().save.stash||[]).map(clone);
      nextStash.push(
        clone(oldForStash)
      );

      try{
        window.EFRGrid.layout(
          nextStash,
          stashCapacity()
        );
      }catch(error){
        window.EFRGrid.flash();
        return false;
      }
    }

    /*
     * ケージは sourceItems を持たない。
     * 個体は save.animals に残したまま、
     * equipment だけ petId 参照へ変更する。
     */
    if(
      !window.EFRPet?.equipAnimal?.(
        animal.id,
        slotName,
        {deferCommit:true}
      )
    ){
      return false;
    }

    if(nextStash){
      G().save.stash.splice(
        0,
        G().save.stash.length,
        ...nextStash
      );
    }

    save();
    G().renderInventory?.();
    window.EFRHub?.render?.();

    selSet(null);
    render();

    return true;
  }

    const KEY_TYPES=[
    ["military","軍用鍵","🪖","軍用区画・軍事施設で使用する鍵"],
    ["research","研究施設鍵","🧪","研究施設の施錠区画で使用する鍵"],
    ["factory","工場鍵","🏭","工場・製造区画で使用する鍵"],
    ["storage","倉庫鍵","📦","倉庫・保管区画で使用する鍵"],
    ["security","保安区画鍵","🔒","保安設備の施錠区画で使用する鍵"],
    ["special","特殊区画鍵","🗝️","特殊な施錠区画で使用する鍵"]
  ];

  function keyInfo(keyType){
    const found=KEY_TYPES.find(
      x=>x[0]===keyType
    );

    return {
      type:keyType || "unknown",
      name:found?.[1] || keyType || "不明な鍵",
      icon:found?.[2] || "🔑",
      description:
        found?.[3] ||
        "この鍵に対応する施錠区画を解錠できます。"
    };
  }

  function openKeyDetail(keyType,usesLeft){
    const info=keyInfo(keyType);
    const uses=Math.max(1,Math.min(3,Math.floor(Number(usesLeft))||3));

    let modal=document.getElementById(
      "efrLoadoutKeyDetailModal"
    );

    if(!modal){
      modal=document.createElement("section");
      modal.id="efrLoadoutKeyDetailModal";
      modal.className=
        "efrLoadoutKeyDetailModal hidden";

      document.body.appendChild(modal);
    }

    modal.innerHTML=`
      <div
        class="efrLoadoutKeyDetailWindow"
        role="dialog"
        aria-modal="true"
      >
        <header class="efrLoadoutKeyDetailHead">
          <div
            class="efrLoadoutKeyDetailIcon key-type-${info.type}"
          >
            ${info.icon}
          </div>

          <div>
            <span>KEY DETAIL</span>
            <h3>${info.name}</h3>
          </div>

          <button
            type="button"
            data-key-detail-close
          >
            閉じる
          </button>
        </header>

        <section class="efrLoadoutKeyDetailBody">
          <div class="efrLoadoutKeyDetailRow">
            <span>種類</span>
            <strong>${info.name}</strong>
          </div>

          <div class="efrLoadoutKeyDetailRow">
            <span>残り使用回数</span>
            <strong>${uses}回</strong>
          </div>

          <div class="efrLoadoutKeyDetailRow">
            <span>用途</span>
            <p>${info.description}</p>
          </div>
        </section>
      </div>
    `;

    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden","false");

    const close=()=>{
      modal.classList.add("hidden");
      modal.setAttribute("aria-hidden","true");
    };

    modal
      .querySelector("[data-key-detail-close]")
      ?.addEventListener("click",close);

    modal.onclick=event=>{
      if(event.target===modal){
        close();
      }
    };
  }

    function render(){
    ensure();
    G().refreshBackpackCapacity?.();
    const inlinePanel=document.getElementById("efrLoadoutPanel");
    inlinePanel?.classList.toggle(
      "efrStorageSellMode",
      Boolean(inlineHost && window.EFRHub?.isStorageSellMode?.())
    );

    const saveData=G().save;
    const storedKeys=Array.isArray(saveData.keys)?saveData.keys:[];
    document.getElementById("loadoutKeys").innerHTML=
      `<div class="loadoutKeySlots">`+
      Array.from({length:3},(_,index)=>{
        const key=storedKeys[index];

        if(!key){
          return `
            <div
              class="loadoutKeySlot key-type-empty"
              data-key-index="${index}"
            >
              <span class="loadoutKeyIcon">＋</span>
            </div>
          `;
        }

        const keyType=
          typeof key==="string" ? key : key?.keyType;
        const keyUses=
          typeof key==="object" && key
            ? Math.max(1,Math.min(3,Math.floor(Number(key.usesLeft))||3))
            : 3;
        const info=keyInfo(keyType);

        return `
          <div
            class="loadoutKeySlot key-type-${info.type}"
            data-key-index="${index}"
            title="${info.name}（あと${keyUses}回）"
          >
            <span class="loadoutKeyIcon">${
            window.EFRItemIcons?.markup?.({
              kind:"key",
              keyType:keyType,
              name:info.name
            },true) || info.icon
          }</span>
          </div>
        `;
      }).join("")+
      `</div>`;

    const equipment=saveData.equipment || {};
    const stash=saveData.stash || [];

    const storageCapacity=stashCapacity();

    const carryCapacity=
      capacity();

    // 装備スロットの表示順は部位の順序（頭→防具→武器→バッグ）。
    // 縦画面の上下分割で「上＝装備ゾーン」がドールの機能（部位の
    // 位置関係で装備が一目で分かる）を担うための並び。
    const equipmentSlots=[
      ["head","頭"],
      ["chest","胴"],
      ["legs","脚"],
      ["weapon1","武器1"],
      ["weapon2","武器2"],
      ["backpack","バッグ"]
    ];

    const animals=
      Array.isArray(saveData.animals)
        ? saveData.animals
        : [];

    const equippedPetIds=new Set(
      equipmentSlots
        .map(([key])=>equipment[key])
        .filter(item=>item?.kind==="pet" && item.petId)
        .map(item=>String(item.petId))
    );

    const carriedPetIds=new Set(
      (G().player.loot||[])
        .filter(item=>item?.kind==="pet" && item.petId)
        .map(item=>String(item.petId))
    );

    const cageMaxSlots=
      window.EFRPet?.MAX_ANIMALS || 20;

    const cagePets=
      animals
        .filter(animal=>{
          const id=String(animal?.id||"");
          return Boolean(id) &&
            !equippedPetIds.has(id) &&
            !carriedPetIds.has(id);
        })
        .slice(0,cageMaxSlots);

    const cage=document.getElementById("loadoutPetCage");

    if(cage){
      // The cage belongs to the trainer's loadout only (Kiria,
      // 2026-11-26): other classes never see it.
      // ケージは MAX_ANIMALS 分の固定スロットを持つ本物のグリッドで、
      // 空きマスも表示する。スロット番号がそのままケージの並び順。
      const isTrainer=G().save.player?.classId==="trainer";
      const cageBox=cage.closest(".loadoutWarehousePets");
      if(cageBox)cageBox.style.display=isTrainer?"":"none";
      cage.innerHTML=!isTrainer
        ? ""
        : Array.from(
            {length:cageMaxSlots},
            (_,index)=>{
              const pet=cagePets[index];

              if(!pet){
                return `
                  <div
                    class="efrPetCageSlot isEmpty"
                    data-cage-slot="${index}"
                  >
                    <span class="efrPetCageIndex">${index+1}</span>
                    <span class="efrPetCageEmpty">${
                      cagePets.length===0 && index===0
                        ? "動物はいません"
                        : "＋"
                    }</span>
                  </div>
                `;
              }

              return `
                <div
                  class="efrPetCageSlot efrPetCageCard"
                  data-pet-id="${String(pet.id)}"
                  data-cage-slot="${index}"
                >
                  <span class="efrPetCageIndex">${index+1}</span>
                  <div class="efrPetCageIcon">
                    ${
                      window.EFRPet?.petIconMarkup?.(
                        pet,
                        {size:48}
                      ) || ""
                    }
                  </div>
                  <strong>${name(pet)}</strong>
                  <small>
                    Lv.${Number(pet.level||1)}
                    / ${escPetTypeName(pet.type)}
                  </small>
                  <em>長押しで詳細</em>
                </div>
              `;
            }
          ).join("");
    }

    // ケージ見出しへ描いたアイコンを一度だけ差し込む。
    // ensure() 時点では EFRPet がまだ無いため render() で行う。
    const cageTitleIcon=
      document.querySelector(
        ".loadoutWarehousePets .efrPetCageTitleIcon"
      );

    if(
      cageTitleIcon &&
      !cageTitleIcon.querySelector(
        "[data-efr-pet-icon]"
      )
    ){
      const titleMarkup=
        window.EFRPet?.petTypeIconMarkup?.(
          "hound",
          {size:36}
        );

      if(titleMarkup){
        cageTitleIcon.innerHTML=titleMarkup;
      }
    }

    const loadoutMetaEl=document.getElementById("loadoutMeta");
    // 荷重比の境（0.5/1.0/1.5）で重量表示の色を変え、足音の
    // 大きさを数値なしで伝える。
    const weightRatioMeta=
      carriedWeight()/Math.max(1,carriedWeightCapacity());
    loadoutMetaEl.style.color=
      weightRatioMeta>1.5 ? "#ff7a6b" :
      weightRatioMeta>1 ? "#ffb35c" :
      weightRatioMeta>0.5 ? "" : "#9fe8a8";
    loadoutMetaEl.textContent=
      "重量 "+
      carriedWeight().toFixed(1)+
      " / "+
      carriedWeightCapacity().toFixed(1)+
      " kg"+
      "　今日の世界："+
      (window.EFRGarden?.dayState?.(0)?.label||"平穏");

    renderLoadoutTotals();

    renderPresets();

    document.getElementById("loadoutEquip").innerHTML=
      equipmentSlots.map(([key,label])=>{
        const item=equipment[key];
        const itemName=item ? name(item) : "なし";

        const rarity=
          item && item.kind!=="pet"
            ? Math.max(
                1,
                Math.min(
                  5,
                  Math.round(Number(item.rarity)||1)
                )
              )
            : 0;

        const durabilityState=
          window.EFRDurability?.durabilityState?.(item) || "none";
        const lowDurability=
          durabilityState!=="normal" &&
          durabilityState!=="none";

        return `
          <div
            class="loadoutSlot${item?.magicStaff ? " loadoutMagicStaff" : ""}${rarity ? ` loadoutRarity${rarity}` : ""}${lowDurability ? ` loadoutLowDurability loadoutDurability-${durabilityState}` : ""}"
            data-equipment-slot="${key}"
            title="${label}: ${itemName}"
            aria-label="${label}: ${itemName}"
          >
            <span
              class="loadoutEquipmentIcon"
              aria-hidden="true"
            >${
              item
                ? window.EFRItemIcons?.markup?.(item,true) ||
                  equipmentIcon(item,key)
                : ""
            }</span>
            <small class="loadoutSlotLabel">${
              item?.kind==="pet"
                ? "ペット"
                : label
            }</small>
          </div>
        `;
      }).join("");

    const filters=[
      ["all","全部"],
      ["weapon","武器"],
      ["armor","防具"],
      ["backpack","バッグ"],
      ["material","素材"],
      ["heal","医療"]
    ];

    document.getElementById("loadoutFilters").innerHTML=
      filters.map(([key,label])=>`
        <button
          data-filter="${key}"
          class="${filter===key ? "active" : ""}"
        >
          ${label}
        </button>
      `).join("");

    const stashEntries=
      stash
        .map((item,index)=>({item,index}));

    if(window.EFRGrid){
      const fullLayout=
        window.EFRGrid.layout(
          stash,
          storageCapacity
        );

      if(fullLayout.changed){
        save();
      }

      const grid=window.EFRGrid.render(
        stashEntries.map(x=>x.item),
        storageCapacity,
        (item,filteredIndex)=>{
          const entry=stashEntries[filteredIndex];
          const originalIndex=entry.index;
          const saleMode=Boolean(
            inlineHost && window.EFRHub?.isStorageSellMode?.()
          );
          const saleInfo=saleMode
            ? window.EFRHub?.storageSellInfo?.(originalIndex)
            : null;
          const saleProtected=Boolean(
            saleInfo?.protected || item?.sellProtected===true
          );
          const saleSelected=Boolean(
            saleInfo &&
            window.EFRHub?.isStorageSellSelected?.(saleInfo.key)
          );

          return `
            <div
              class="efrSlotItemBody ${matches(item) ? "" : "loadoutFilterDimmed"}"
              ${item?.magicStaff ? `data-magic-staff-stash-index="${originalIndex}"` : ""}
            >
              ${window.EFRItemUI.cellCore(item)}
              ${
                saleMode
                  ? `
                    <small>${saleProtected?"🔒":saleSelected?"✓":""} ${Number(saleInfo?.price)||0}</small>
                    <button
                      type="button"
                      class="hubSellProtectBtn"
                      title="売却保護"
                      aria-label="売却保護"
                      data-action="toggleStorageSaleProtection"
                      data-sell-type="stash"
                      data-index="${originalIndex}"
                    >${saleProtected?"🔒":"🔓"}</button>
                  `
                  : item?.kind==="storageCase"
                    ? `<button data-warehouse-action="equip" data-index="${originalIndex}">装着</button>`
                    : inlineHost && item?.kind==="blueprint"
                    ? `<button data-action="useBlueprint" data-index="${originalIndex}">使用</button>`
                    : inlineHost && G().isFoodDrinkConsumable?.(item)
                      ? `<button data-action="useStashConsumable" data-index="${originalIndex}">使用</button>`
                      : ""
              }
            </div>
          `;
        },
        {
          layout:false,
          indexMap:stashEntries.map(
            x=>x.index
          )
        }
      );

      document.getElementById("loadoutStash").innerHTML=
        grid.html+
        (stashEntries.length
          ? ""
          : `<p class="loadoutEmptyNote">探索で持ち帰った物はここに入ります。</p>`);

      if(inlineHost && window.EFRHub?.isStorageSellMode?.()){
        document.querySelectorAll("#loadoutStash .efrSlotItem").forEach(element=>{
          const target=window.EFRHub?.storageSellInfo?.(
            Number(element.dataset.gridItemIndex)
          );
          const selected=Boolean(
            target &&
            window.EFRHub?.isStorageSellSelected?.(target.key)
          );
          element.classList.toggle("efrSelected",selected);
        });
      }

      if(grid.changed){
        save();
      }
    }else{
      document.getElementById("loadoutStash").innerHTML=
        stashEntries.length
          ? stashEntries.map(({item,index})=>{
              const equipSlot=slot(item);

              return `
                <div
                  class="loadoutItem"
                  ${item?.magicStaff ? `data-magic-staff-stash-index="${index}"` : ""}
                >
                  <span>
                    ${name(item)}
                    ${
                      item?.magicStaff
                        ? `<small class="loadoutStaffHint">長押しで杖を編集</small>`
                        : ""
                    }
                  </span>

                </div>
              `;
            }).join("")
          : `
            <div class="loadoutMeta">
              該当するアイテムはありません
            </div>
          `;
    }

    // 倉庫レベル表示と、装着ケースのグリッド群。
    // 強化は施設（拠点の施設タブ）でのみ出す。出撃準備にも
    // 倉庫タブにも強化ボタンは出さない（2026-12-13、きりあ指示）。
    const warehouseInfo=document.getElementById("loadoutWarehouseInfo");
    if(warehouseInfo){
      const core=window.EFRBaseCore;
      const level=core?.warehouseLevel?.()||1;
      const baseCap=core?.warehouseBaseCapacity?.()||storageCapacity;
      const slotCount=core?.warehouseSlotCount?.()||0;
      warehouseInfo.innerHTML=`
        <div class="loadoutWarehouseInfoRow">
          <span>倉庫Lv.${level}（基本容量 ${baseCap}マス／ケース枠 ${slotCount}）</span>
        </div>
      `;
    }

    const casesHost=document.getElementById("loadoutCases");
    if(casesHost){
      const core=window.EFRBaseCore;
      const slotCount=core?.warehouseSlotCount?.()||0;
      const sections=[];

      for(let caseSlot=0;caseSlot<slotCount;caseSlot++){
        const caseItem=core?.equippedCase?.(caseSlot);

        if(!caseItem){
          sections.push(`
            <div class="loadoutCase loadoutCaseEmpty" data-case-slot="${caseSlot}">
              <h4>ケース枠 ${caseSlot+1}</h4>
            </div>
          `);
          continue;
        }

        const spec=core?.caseSpec?.(caseItem);
        const caseItems=Array.isArray(caseItem.items)?caseItem.items:[];
        let caseGridHtml="";

        if(window.EFRGrid&&spec){
          const caseLayout=window.EFRGrid.layout(
            caseItems,
            spec.cells,
            spec.cols
          );
          if(caseLayout.changed)save();

          const caseGrid=window.EFRGrid.render(
            caseItems,
            spec.cells,
            (item,caseIndex)=>{
              const saleMode=Boolean(
                inlineHost && window.EFRHub?.isStorageSellMode?.()
              );
              const saleInfo=saleMode
                ? window.EFRHub?.storageCaseSellInfo?.(caseSlot,caseIndex)
                : null;
              const saleProtected=Boolean(
                saleInfo?.protected || item?.sellProtected===true
              );
              const saleSelected=Boolean(
                saleInfo &&
                window.EFRHub?.isStorageSellSelected?.(saleInfo.key)
              );

              return `
                <div class="efrSlotItemBody">
                  ${window.EFRItemUI.cellCore(item)}
                  ${saleMode
                    ? `
                      <small>${saleProtected?"🔒":saleSelected?"✓":""} ${Number(saleInfo?.price)||0}</small>
                      <button
                        type="button"
                        class="hubSellProtectBtn"
                        title="売却保護"
                        aria-label="売却保護"
                        data-action="toggleStorageSaleProtection"
                        data-sell-type="case${caseSlot}"
                        data-index="${caseIndex}"
                      >${saleProtected?"🔒":"🔓"}</button>
                    `
                    : ""}
                </div>
              `;
            },
            {layout:false,fixedColumns:spec.cols}
          );
          caseGridHtml=caseGrid.html;
          if(caseGrid.changed)save();
        }

        const caseUsed=window.EFRGrid
          ? window.EFRGrid.used(caseItems)
          : caseItems.length;

        sections.push(`
          <div class="loadoutCase" data-case-slot="${caseSlot}">
            <div class="loadoutCaseHead">
              <h4>${name(caseItem)}（${caseUsed}/${spec?spec.cells:0}マス）</h4>
              <button type="button" data-warehouse-action="detach" data-slot="${caseSlot}">外す</button>
            </div>
            ${caseGridHtml}
          </div>
        `);
      }

      casesHost.innerHTML=slotCount
        ? sections.join("")
        : `<p class="loadoutEmptyNote">ケース装着枠は倉庫Lv.2で解放されます。</p>`;

      if(inlineHost && window.EFRHub?.isStorageSellMode?.()){
        casesHost.querySelectorAll(".efrSlotItem").forEach(element=>{
          const box=element.closest("[data-case-slot]");
          if(!box)return;
          const target=window.EFRHub?.storageCaseSellInfo?.(
            Number(box.dataset.caseSlot),
            Number(element.dataset.gridItemIndex)
          );
          const selected=Boolean(
            target &&
            window.EFRHub?.isStorageSellSelected?.(target.key)
          );
          element.classList.toggle("efrSelected",selected);
        });
      }
    }

    const loot=G().player.loot || [];

    // マス数は容量（バッグ装備時はバッグ容量＋ボーナス、未装備時は
    // 基礎ポケット9＋ボーナス）ちょうどで出す。見出しにも使用/容量を
    // 出す（2026-12-13、きりあ指摘・訂正）。
    const carryCount=document.getElementById("loadoutCarryCount");
    if(carryCount){
      const used=window.EFRGrid?.used?.(loot) ?? loot.length;
      carryCount.textContent=used+"/"+carryCapacity+"マス";
    }

    if(window.EFRGrid){
      const grid=window.EFRGrid.render(
        loot,
        carryCapacity,
        (item,index)=>{
          return `
            <div
              class="efrSlotItemBody"
              ${item?.magicStaff ? `data-magic-staff-carry-index="${index}"` : ""}
            >
              ${window.EFRItemUI.cellCore(item)}
            </div>
          `;
        },
        {fixedColumns:window.EFRGrid.carryColumns,shape:window.EFRGrid.carryShape}
      );

      document.getElementById("loadoutCarry").innerHTML=
        grid.html;

      if(grid.changed){
        save();
      }
    }else{
      document.getElementById("loadoutCarry").innerHTML=
        loot.length
          ? loot.map((item,index)=>`
              <div class="loadoutItem">
                <span>
                  ${name(item)}
                </span>

              </div>
            `).join("")
          : `
            <div class="loadoutMeta">
              インベントリなし
            </div>
          `;
    }

    window.EFRHub?.renderWishlistPreview?.(
      document.getElementById("loadoutWishlistContent"),
      G().player.loot||[]
    );

    window.EFRHub?.renderFacilityNeedsPreview?.(
      document.getElementById("loadoutFacilityNeeds")
    );

    window.EFRPet?.mountPetIcons?.(
      document.getElementById("efrLoadoutPanel")
    );
    if(inlineHost)window.EFRHub?.refreshStats?.();
    updateCompareStrip();
    renderLoadoutDetailBar();
  }

  function mountInline(host){
    if(!host)return false;
    ensure();
    const panel=document.getElementById("efrLoadoutPanel");
    if(!panel)return false;

    inlineHost=host;
    panel.classList.add("efrLoadoutInline");
    panel.classList.remove("hidden");
    host.appendChild(panel);

    const heading=panel.querySelector(".loadoutHead h2");
    if(heading)heading.textContent="倉庫・装備の統合管理";

    render();
    return true;
  }

  function unmountInline(){
    const panel=document.getElementById("efrLoadoutPanel");
    if(!inlineHost)return false;

    if(panel){
      document.body.appendChild(panel);
      panel.classList.remove("efrLoadoutInline");
      panel.classList.add("hidden");

      const heading=panel.querySelector(".loadoutHead h2");
      if(heading)heading.textContent="出撃準備 / 倉庫・装備";
    }

    inlineHost=null;
    selSet(null);
    return true;
  }

function open(){
    unmountInline();
    ensure();

    const panel=
      document.getElementById("efrLoadoutPanel");

    // 探索目標パネルは、画面を開いた時は常にたたんだ状態から
    // 始める（開閉トグル自体は従来どおり使える）。
    try{
      localStorage.setItem(WISHLIST_COLLAPSED_KEY,"1");
    }catch(e){}
    applyWishlistCollapsed(panel);

    panel.classList.remove("hidden");

    try{
      render();
    }catch(error){
      console.error(
        "[EFRLoadout] render failed",
        error
      );

      const meta=
        document.getElementById("loadoutMeta");

      if(meta){
        meta.textContent=
          "出撃準備の読み込みでエラーが発生しました。";
      }
    }
  }

  function close(){
    if(inlineHost){
      unmountInline();
      return;
    }
    document
      .getElementById("efrLoadoutPanel")
      ?.classList.add("hidden");
  }

  // ケージに居るペット（装備中・持込中の個体を除く）。
  // render() のケージ描画と同じ条件。
  function cageAnimals(){
    const saveData=G()?.save;

    if(!saveData){
      return [];
    }

    const equipment=saveData.equipment || {};

    const equippedPetIds=new Set(
      Object.values(equipment)
        .filter(item=>item?.kind==="pet" && item.petId)
        .map(item=>String(item.petId))
    );

    const carriedPetIds=new Set(
      (G()?.player?.loot||[])
        .filter(item=>item?.kind==="pet" && item.petId)
        .map(item=>String(item.petId))
    );

    return (
      Array.isArray(saveData.animals)
        ? saveData.animals
        : []
    )
      .filter(animal=>{
        const id=String(animal?.id||"");
        return Boolean(id) &&
          !equippedPetIds.has(id) &&
          !carriedPetIds.has(id);
      })
      .slice(0,20);
  }

  // 面アダプタ登録（段7）: 出撃準備・倉庫の面を共通層へ宣言する。
  // 鍵保管・ケージも「面」として取り込み、詳細バーや検証が
  // 登録簿経由で中身を引けるようにする。
  if(window.EFRItemUI?.registerSurface){
    const reg=window.EFRItemUI.registerSurface;

    reg({
      id:"stash",
      kind:"grid",
      items:()=>G()?.save?.stash || [],
      capacity:()=>stashCapacity()
    });
    reg({
      id:"carry",
      kind:"grid",
      items:()=>G()?.player?.loot || [],
      capacity:()=>capacity(),
      columns:()=>window.EFRGrid?.carryColumns,
      shape:()=>window.EFRGrid?.carryShape
    });
    reg({
      id:"case",
      kind:"grid",
      items:(caseSlot)=>
        window.EFRBaseCore?.equippedCase?.(caseSlot)?.items || []
    });
    reg({
      id:"equipment",
      kind:"list",
      items:()=>
        Object.values(G()?.save?.equipment || {})
          .filter(Boolean)
    });
    reg({
      id:"keys",
      kind:"list",
      items:()=>
        (
          Array.isArray(G()?.save?.keys)
            ? G().save.keys
            : []
        )
          .map(entry=>
            window.EFRItemOps?.buildKeyItem?.(
              entry,
              keyType=>keyInfo(keyType).name
            )
          )
          .filter(Boolean)
    });
    reg({
      id:"cage",
      kind:"grid",
      items:()=>cageAnimals()
    });
  }

  ensure();

  window.EFRLoadout={
    open,
    close,
    render,
    mountInline,
    unmountInline,
    presets:{
      list:presetsState,
      save:savePreset,
      apply:applyPreset,
      remove:deletePreset,
      rename:renamePreset
    }
  };

})();
