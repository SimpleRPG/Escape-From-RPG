(function(){
  "use strict";

  const G=()=>window.EFRGame;
  let filter="all";
  let transferSelection=null;
  let inlineHost=null;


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
    if(x.kind==="pet") return "pet";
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

    const defense=
      G()?.equippedArmor?.()?.reduction ??
      ["head","chest","legs"].reduce(
        (total,key)=>
          total+Number(equipment[key]?.reduction||0),
        0
      );

    const weight=
      Object.values(equipment).reduce(
        (total,item)=>
          total+(item ? itemWeightOf(item) : 0),
        0
      );

    const w1=itemAttack(equipment.weapon1);
    const w2=itemAttack(equipment.weapon2);

    el.innerHTML=
      `<span>防御 <b>${Number(defense||0)}</b></span>`+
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

    if(
      !transferSelection ||
      (
        transferSelection.source!=="stash" &&
        transferSelection.source!=="carry"
      )
    ){
      hide();
      return;
    }

    const sourceItems=
      transferSelection.source==="stash"
        ? (G()?.save?.stash||[])
        : (G()?.player?.loot||[]);

    const candidate=
      sourceItems[Number(transferSelection.index)];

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
      target==="head" ||
      target==="chest" ||
      target==="legs"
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
              <h3>インベントリ</h3>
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
              <h3>🐾 動物ケージ</h3>
              <div id="loadoutPetCage" class="efrPetCage"></div>
            </div>
          </div>

        </div>

        <div id="loadoutCompare" class="loadoutCompare" hidden></div>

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

    // 倉庫レベル強化・ケース装着／取り外しはこのパネル専用の操作。
    // 実処理は EFRBaseCore 側（保存・再描画まで共通）。
    panel.addEventListener("click",event=>{
      const button=event.target.closest("[data-warehouse-action]");
      if(!button)return;
      const action=button.dataset.warehouseAction;
      if(action==="upgrade"){
        window.EFRBaseCore?.upgradeWarehouse?.();
      }else if(action==="equip"){
        window.EFRBaseCore?.equipCase?.(Number(button.dataset.index));
      }else if(action==="detach"){
        window.EFRBaseCore?.detachCase?.(Number(button.dataset.slot));
      }
      render();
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

    let lastPanelActivation=0;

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
      if(!dest||!transferSelection)return;

      const sel=transferSelection;

      // 鍵・ケージからケースへの転送は扱わない。
      if(sel.source==="keyStorage"||sel.source==="cage")return;

      let source=null;
      let item=null;
      let fromEquipment=false;

      if(sel.source==="equipment"){
        if(sel.slotName==="backpack")return;
        item=G().save.equipment?.[sel.slotName];
        if(!item)return;
        fromEquipment=true;
      }else{
        source=containerDescriptor(
          sel.source==="case"?"case":sel.source,
          sel.caseSlot
        );
        if(!source)return;
        item=source.items[Number(sel.index)];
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
        const moved=window.EFRGrid?.move?.(
          dest.items,
          dest.capacity,
          Number(sel.index),
          x,
          y,
          dest.fixedColumns
        );
        if(moved){
          save();
          transferSelection=null;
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
        source.items.splice(Number(sel.index),1);
        save();
        G().renderInventory?.();
        transferSelection=null;
        render();
        return;
      }

      dest.items.push(candidate);
      const destIndex=dest.items.length-1;
      const moved=window.EFRGrid?.move?.(
        dest.items,
        dest.capacity,
        destIndex,
        x,
        y,
        dest.fixedColumns
      );
      if(!moved){
        dest.items.pop();
        return;
      }

      if(fromEquipment){
        G().save.equipment[sel.slotName]=null;
      }else{
        source.items.splice(Number(sel.index),1);
      }

      save();
      G().renderInventory?.();
      transferSelection=null;
      render();
    };

    // グリッドのマスへの転送（装備／鍵／ケージ／倉庫⇔持込）。
    // タップ処理からも、装備枠のダブルタップ／ドラッグの
    // 自動配置からも同じ規則で使う。
    const handleGridCellTap=(gridCell)=>{
      if(
        caseContainerOf(gridCell) ||
        transferSelection?.source==="case"
      ){
        handleCaseTransfer(gridCell);
        return;
      }

      const container=
        gridCell.closest(
          "#loadoutStash,#loadoutCarry"
        );

      if(!container)return;

      if(!transferSelection)return;

      if(transferSelection.source==="equipment"){
        const slotName=
          String(transferSelection.slotName||"");
        const equipment=
          G().save.equipment||{};
        const item=equipment[slotName];

        // 選択側でも塞いでいるが、万一バッグが転送元になっていたら
        // ここでも動かさない（容量崩壊の防止）。
        if(slotName==="backpack"){
          transferSelection=null;
          render();
          return;
        }

        if(!item){
          transferSelection=null;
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

        destinationItems.push(candidate);

        const destinationIndex=
          destinationItems.length-1;

        const moved=
          window.EFRGrid?.move?.(
            destinationItems,
            destinationCapacity,
            destinationIndex,
            Number(gridCell.dataset.gridCellX),
            Number(gridCell.dataset.gridCellY),
            destination==="carry" ? window.EFRGrid?.carryColumns : undefined,
            destination==="carry" ? window.EFRGrid?.carryShape : undefined
          );

        if(!moved){
          destinationItems.pop();
          return;
        }

        equipment[slotName]=null;

        save();
        G().renderInventory?.();
        transferSelection=null;
        render();
        return;
      }

      if(transferSelection.source==="keyStorage"){
        const destination=
          container.id==="loadoutStash"
            ? "stash"
            : "carry";

        if(takeStoredKey(
          Number(transferSelection.index),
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
       * 動物ケージは物理グリッドではないため、
       * ケージからはプレイヤーインベントリへだけ移動する。
       */
      if(transferSelection.source==="cage"){
        if(destination!=="carry"){
          return;
        }

        const petId=
          String(transferSelection.petId||"");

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

        loot.push(candidate);

        const destinationIndex=
          loot.length-1;

        const moved=
          window.EFRGrid?.move?.(
            loot,
            capacity(),
            destinationIndex,
            Number(gridCell.dataset.gridCellX),
            Number(gridCell.dataset.gridCellY),
            window.EFRGrid?.carryColumns,
            window.EFRGrid?.carryShape
          );

        if(!moved){
          loot.pop();
          return;
        }

        save();
        G().renderInventory?.();
        transferSelection=null;
        render();

        return;
      }

      if(
        transferSelection.source!=="stash" &&
        transferSelection.source!=="carry"
      ){
        return;
      }

      const source=
        transferSelection.source;

      const sourceItems=
        source==="stash"
          ? G().save.stash
          : (G().player.loot||[]);

      const sourceIndex=
        Number(transferSelection.index);

      const item=
        sourceItems[sourceIndex];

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
          window.EFRGrid?.move?.(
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
          transferSelection=null;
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
        transferSelection=null;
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
          transferSelection=null;
          render();
          return;
        }

        candidate.amount=remaining;
        if(unitWeight>0){
          candidate.weight=
            Math.round(unitWeight*remaining*100)/100;
        }
      }

      destinationItems.push(candidate);

      const destinationIndex=
        destinationItems.length-1;

      const moved=
        window.EFRGrid?.move?.(
          destinationItems,
          destinationCapacity,
          destinationIndex,
          Number(gridCell.dataset.gridCellX),
          Number(gridCell.dataset.gridCellY),
          destination==="carry" ? window.EFRGrid?.carryColumns : undefined,
          destination==="carry" ? window.EFRGrid?.carryShape : undefined
        );

      if(!moved){
        destinationItems.pop();
        return;
      }

      sourceItems.splice(sourceIndex,1);

      save();
      G().renderInventory?.();
      transferSelection=null;
      render();

      return;
    };

    // 選択中の装備を、持込→倉庫の順に「最初に収まるマス」へ自動で
    // 外す。装備枠のダブルタップとドラッグの自動配置で使う。
    // 1マスずつ handleGridCellTap を試し、外れたら止まる。
    const autoUnequipToGrid=(slotName)=>{
      if(slotName==="backpack")return;

      for(const containerId of ["loadoutCarry","loadoutStash"]){
        const container=
          document.getElementById(containerId);

        if(!container)continue;

        const cells=
          container.querySelectorAll(".efrSlotCell");

        for(const cell of cells){
          if(!transferSelection){
            transferSelection={
              source:"equipment",
              slotName
            };
          }

          handleGridCellTap(cell);

          if(!G().save.equipment?.[slotName]){
            return;
          }
        }
      }

      window.EFRGrid?.flash?.();
    };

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

        if(transferSelection?.source==="cage"){
          if(equipCagePetToSlot(slotName)){
            return;
          }
        }

        if(
          transferSelection?.source==="stash" ||
          transferSelection?.source==="carry"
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
            transferSelection?.source==="equipment" &&
            transferSelection.slotName===slotName
          ){
            autoUnequipToGrid(slotName);
            return;
          }

          // バッグ自体は転送元にできない（game.js の装備解除と同じ
          // 規則）。外すと容量が基礎値まで落ちて持込グリッドの配置
          // 計算が壊れるため、選択自体をさせない。
          if(slotName==="backpack"){
            G().logMessage?.(
              "バッグは探索中に外せません"
            );
            return;
          }

          transferSelection={
            source:"equipment",
            slotName
          };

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
          transferSelection={
            source:"case",
            caseSlot:Number(caseBox.dataset.caseSlot),
            index
          };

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
          transferSelection={
            source:
              container.id==="loadoutStash"
                ? "stash"
                : "carry",
            index
          };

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
          transferSelection?.source;

        if(
          (
            selectedSource==="stash" ||
            selectedSource==="carry"
          ) &&
          transferSelection?.index!==undefined
        ){
          const sourceItems=
            selectedSource==="stash"
              ? (G().save.stash || [])
              : (G().player.loot || []);

          const selected=
            sourceItems[
              Number(transferSelection.index)
            ];

          if(
            selected?.kind==="key" &&
            selected.keyType
          ){
            if(storedKeys[index]){
              return;
            }

            storeSelectedKey(
              selectedSource,
              Number(transferSelection.index)
            );
            return;
          }
        }

        if(!storedKeys[index]){
          return;
        }

        transferSelection={
          source:"keyStorage",
          index
        };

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
        !cageSlot.classList.contains("efrPetCageCard") &&
        transferSelection?.source==="carry"
      ){
        const sourceItems=
          G().player.loot || [];

        const sourceIndex=
          Number(transferSelection.index);

        const item=
          sourceItems[sourceIndex];

        if(
          !item ||
          item.kind!=="pet" ||
          !item.petId
        ){
          return;
        }

        const petExists=
          (G().save.animals||[])
            .some(
              animal=>
                String(animal?.id||"")===
                String(item.petId)
            );

        if(!petExists){
          return;
        }

        sourceItems.splice(sourceIndex,1);

        save();
        G().renderInventory?.();
        transferSelection=null;
        render();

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

        transferSelection={
          source:"cage",
          petId
        };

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
          item.kind==="armor" ||
          item.kind==="backpack" ||
          item.kind==="weaponPart"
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
          lastPanelActivation=Date.now();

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

    // 装備枠からのドラッグ移動。レイド側のドラッグは #inventoryPanel
    // 専用で出撃準備の装備枠は対象外だったため、ここで同じ作法
    // （閾値を超えたら開始、離したマスへ handleGridCellTap で転送）
    // を装備枠にだけ用意する。バッグは転送元にできない（FIX A）。
    let slotDrag=null;
    let slotDragSuppressClickUntil=0;

    window.addEventListener(
      "pointerdown",
      event=>{
        if(inlineHost && window.EFRHub?.isStorageSellMode?.())return;

        const slotEl=
          event.target?.closest?.(".loadoutSlot");

        if(
          !slotEl ||
          !panel.contains(slotEl) ||
          event.target.closest("button")
        ){
          return;
        }

        const slotName=slotEl.dataset.equipmentSlot;
        const item=G().save.equipment?.[slotName];

        if(!item || slotName==="backpack")return;

        slotDrag={
          slotName,
          el:slotEl,
          pointerId:event.pointerId,
          startX:event.clientX,
          startY:event.clientY,
          offsetX:0,
          offsetY:0,
          active:false,
          ghost:null
        };
      },
      {capture:true}
    );

    window.addEventListener(
      "pointermove",
      event=>{
        if(!slotDrag || event.pointerId!==slotDrag.pointerId)return;

        if(!slotDrag.active){
          const dx=event.clientX-slotDrag.startX;
          const dy=event.clientY-slotDrag.startY;

          if(dx*dx+dy*dy<100)return;

          slotDrag.active=true;

          // 長押し詳細とは競合させない。
          clearTimeout(weaponLongPressTimer);
          weaponLongPressTimer=null;
          weaponLongPressTriggered=false;

          transferSelection={
            source:"equipment",
            slotName:slotDrag.slotName
          };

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

          slotDrag.el.classList.add("efrSelected");

          const rect=slotDrag.el.getBoundingClientRect();
          slotDrag.offsetX=slotDrag.startX-rect.left;
          slotDrag.offsetY=slotDrag.startY-rect.top;

          const ghost=slotDrag.el.cloneNode(true);
          ghost.classList.add("efrDragGhost");
          ghost.style.width=rect.width+"px";
          ghost.style.height=rect.height+"px";
          ghost.style.left=rect.left+"px";
          ghost.style.top=rect.top+"px";
          document.body.appendChild(ghost);
          slotDrag.ghost=ghost;

          slotDrag.el.classList.add("efrDragging");
        }

        if(slotDrag.ghost){
          slotDrag.ghost.style.left=
            (event.clientX-slotDrag.offsetX)+"px";
          slotDrag.ghost.style.top=
            (event.clientY-slotDrag.offsetY)+"px";
        }
      },
      {capture:true}
    );

    const finishSlotDrag=(event,commit)=>{
      if(!slotDrag || event.pointerId!==slotDrag.pointerId)return;

      const drag=slotDrag;
      slotDrag=null;

      if(drag.ghost)drag.ghost.remove();
      drag.el.classList.remove("efrDragging");

      if(!drag.active)return;

      // この pointerup はタップとして処理させない（離した先が
      // 装備枠自身でもダブルタップ扱いにしない）。後続の click も
      // レイド側 itemDragSuppressClickUntil と同じ作法で抑える。
      event.stopPropagation();
      event.preventDefault();
      slotDragSuppressClickUntil=Date.now()+350;

      if(!commit)return;

      const dropEl=
        document.elementFromPoint?.(
          event.clientX,
          event.clientY
        );

      const cell=dropEl?.closest?.(".efrSlotCell");

      if(cell && panel.contains(cell)){
        handleGridCellTap(cell);
      }
    };

    window.addEventListener(
      "pointerup",
      event=>finishSlotDrag(event,true),
      {capture:true}
    );

    window.addEventListener(
      "pointercancel",
      event=>finishSlotDrag(event,false),
      {capture:true}
    );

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
          lastPanelActivation=Date.now();
          weaponLongPressSuppressUntil=
            Date.now()+450;

          event.preventDefault();
          event.stopImmediatePropagation();

          weaponLongPressTriggered=false;
          return;
        }

        lastPanelActivation=Date.now();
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

        // 装備枠ドラッグ直後の click はタップとして処理しない。
        if(Date.now()<slotDragSuppressClickUntil){
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }

        if(
          Date.now()-lastPanelActivation<400
        ){
          lastPanelActivation=0;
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

  function storeSelectedKey(source,index){
    const sourceItems=
      source==="stash"
        ? (G().save.stash || [])
        : (G().player.loot || []);

    const item=sourceItems[Number(index)];

    if(
      !item ||
      item.kind!=="key" ||
      !item.keyType
    ){
      return false;
    }

    if(!Array.isArray(G().save.keys)){
      G().save.keys=[];
    }

    if(G().save.keys.length>=3){
      alert("鍵保管は3個までです。");
      return false;
    }

    G().save.keys.push({
      keyType:item.keyType,
      usesLeft:Math.max(1,Math.min(3,Math.floor(Number(item.usesLeft))||3))
    });
    sourceItems.splice(Number(index),1);

    save();
    G().renderInventory?.();
    transferSelection=null;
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
    const keyType=
      typeof storedEntry==="string"
        ? storedEntry
        : storedEntry?.keyType;

    if(!keyType){
      return false;
    }

    const item={
      kind:"key",
      keyType,
      name:
        KEY_TYPES.find(x=>x[0]===keyType)?.[1] ||
        keyType,
      usesLeft:
        typeof storedEntry==="object" && storedEntry
          ? Math.max(1,Math.min(3,Math.floor(Number(storedEntry.usesLeft))||3))
          : 3,
      gridW:1,
      gridH:1,
      slots:1,
      weight:0
    };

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

    destinationItems.push(item);

    const destinationIndex=
      destinationItems.length-1;

    const moved=
      window.EFRGrid?.move?.(
        destinationItems,
        destinationCapacity,
        destinationIndex,
        Number(gridX),
        Number(gridY),
        destination==="carry" ? window.EFRGrid?.carryColumns : undefined,
        destination==="carry" ? window.EFRGrid?.carryShape : undefined
      );

    if(!moved){
      destinationItems.pop();
      return false;
    }

    storedKeys.splice(sourceIndex,1);

    save();
    G().renderInventory?.();
    transferSelection=null;
    render();

    return true;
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

    const source=transferSelection?.source;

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
      Number(transferSelection.index);

    const item=sourceItems[sourceIndex];

    if(!item){
      return false;
    }

    const target=slot(item);

    if(item.kind==="pet"){
      if(G().save.player?.classId!=="trainer"){
        G().logMessage?.(
          "ペットを装備できるのは調教師だけです"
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
        ["weapon1","weapon2"]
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

      transferSelection=null;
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

    transferSelection=null;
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
        "ペットを装備できるのは調教師だけです"
      );
      return false;
    }

    if(transferSelection?.source!=="cage"){
      return false;
    }

    const petId=
      String(transferSelection.petId||"");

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

    transferSelection=null;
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

    const equipmentSlots=[
      ["weapon1","武器1"],
      ["weapon2","武器2"],
      ["head","頭"],
      ["chest","胴"],
      ["legs","脚"],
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

    const cagePets=
      animals
        .filter(animal=>{
          const id=String(animal?.id||"");
          return Boolean(id) &&
            !equippedPetIds.has(id) &&
            !carriedPetIds.has(id);
        })
        .slice(0,20);

    const cage=document.getElementById("loadoutPetCage");

    if(cage){
      // The cage belongs to the trainer's loadout only (Kiria,
      // 2026-11-26): other classes never see it, and empty slots are
      // not rendered — only the animals actually present.
      const isTrainer=G().save.player?.classId==="trainer";
      const cageBox=cage.closest(".loadoutWarehousePets");
      if(cageBox)cageBox.style.display=isTrainer?"":"none";
      cage.innerHTML=!isTrainer
        ? ""
        : cagePets.map((pet,index)=>{

          return `
            <div
              class="efrPetCageSlot efrPetCageCard"
              data-pet-id="${String(pet.id)}"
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
        }).join("") ||
        `<div class="loadoutMeta">動物はいません</div>`;
    }

    document.getElementById("loadoutMeta").textContent=
      "重量 "+
      carriedWeight().toFixed(1)+
      " / "+
      carriedWeightCapacity().toFixed(1)+
      " kg"+
      "　今日の世界："+
      (window.EFRGarden?.dayState?.(0)?.label||"平穏");

    renderLoadoutTotals();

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

        const lowDurability=
          item &&
          Number(item.maxDurability||0)>0 &&
          Number(item.durability||0)<=
            Number(item.maxDurability)*0.25;

        return `
          <div
            class="loadoutSlot${item?.magicStaff ? " loadoutMagicStaff" : ""}${rarity ? ` loadoutRarity${rarity}` : ""}${lowDurability ? " loadoutLowDurability" : ""}"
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
              ${
                window.EFRItemIcons?.markup?.(item,true) || ""
              }
              ${
                item.amount
                  ? `<b class="efrSlotAmount">×${item.amount}</b>`
                  : ""
              }
              ${
                G().itemChargesLabel?.(item)
                  ? `<b class="efrSlotAmount">${G().itemChargesLabel(item)}</b>`
                  : ""
              }
              ${
                saleMode
                  ? `
                    <small>${saleProtected?"売却保護中":saleSelected?"✓ 選択中":"タップして選択"} / 売却価格：${Number(saleInfo?.price)||0}</small>
                    <button
                      data-action="toggleStorageSaleProtection"
                      data-sell-type="stash"
                      data-index="${originalIndex}"
                    >${saleProtected?"保護解除":"売却保護"}</button>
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

    // 倉庫レベル表示・強化導線と、装着ケースのグリッド群。
    const warehouseInfo=document.getElementById("loadoutWarehouseInfo");
    if(warehouseInfo){
      const core=window.EFRBaseCore;
      const level=core?.warehouseLevel?.()||1;
      const baseCap=core?.warehouseBaseCapacity?.()||storageCapacity;
      const slotCount=core?.warehouseSlotCount?.()||0;
      const upgrade=core?.warehouseUpgradeCost?.();
      const costText=upgrade
        ? Object.entries(upgrade.materials)
            .map(([n,c])=>n+"×"+c).join("・")+" ＋ 所持金"+upgrade.currency
        : "";
      warehouseInfo.innerHTML=`
        <div class="loadoutWarehouseInfoRow">
          <span>倉庫Lv.${level}（基本容量 ${baseCap}マス／ケース枠 ${slotCount}）</span>
          ${upgrade
            ? `<button type="button" data-warehouse-action="upgrade">Lv.${upgrade.level}へ強化（${costText}）</button>`
            : `<span>最大レベル</span>`}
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
              <p class="loadoutEmptyNote">空き（倉庫にあるケースの「装着」で使えます）</p>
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
                  ${window.EFRItemIcons?.markup?.(item,true) || ""}
                  ${item.amount
                    ? `<b class="efrSlotAmount">×${item.amount}</b>`
                    : ""}
                  ${G().itemChargesLabel?.(item)
                    ? `<b class="efrSlotAmount">${G().itemChargesLabel(item)}</b>`
                    : ""}
                  ${saleMode
                    ? `
                      <small>${saleProtected?"売却保護中":saleSelected?"✓ 選択中":"タップして選択"} / 売却価格：${Number(saleInfo?.price)||0}</small>
                      <button
                        data-action="toggleStorageSaleProtection"
                        data-sell-type="case${caseSlot}"
                        data-index="${caseIndex}"
                      >${saleProtected?"保護解除":"売却保護"}</button>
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
              ${
                window.EFRItemIcons?.markup?.(item,true) || ""
              }
              ${
                item.amount
                  ? `<b class="efrSlotAmount">×${item.amount}</b>`
                  : ""
              }
              ${
                G().itemChargesLabel?.(item)
                  ? `<b class="efrSlotAmount">${G().itemChargesLabel(item)}</b>`
                  : ""
              }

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
    transferSelection=null;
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

  ensure();

  window.EFRLoadout={
    open,
    close,
    render,
    mountInline,
    unmountInline
  };

})();
