(()=>{
  "use strict";

  const G=()=>window.EFRGame;

  const EQUIPMENT_SLOTS=[
    "weapon1",
    "weapon2",
    "head",
    "chest",
    "legs",
    "backpack"
  ];

  function isWeapon(item){
    return !!item && (
      item.kind==="firearm" ||
      item.kind==="weapon" ||
      item.magicStaff
    );
  }

  function equipmentSource(target){
    const elements=[
      ...document.querySelectorAll(
        "#equipmentSlots .equipmentSlot"
      )
    ];

    const element=target.closest(
      "#equipmentSlots .equipmentSlot"
    );

    if(!element){
      return null;
    }

    const slot=
      EQUIPMENT_SLOTS[elements.indexOf(element)];

    if(!slot){
      return null;
    }

    const item=
      G()?.save?.equipment?.[slot];

    if(!isWeapon(item)){
      return null;
    }

    return {
      item,
      source:{
        type:"equipment",
        slot
      }
    };
  }

  function lootSource(target){
    const itemEl=
      target.closest(
        "#inventoryContents .efrSlotItem"
      );

    if(!itemEl){
      return null;
    }

    const index=
      Number(itemEl.dataset.gridItemIndex);

    if(!Number.isInteger(index)){
      return null;
    }

    const item=
      G()?.player?.loot?.[index];

    if(!isWeapon(item)){
      return null;
    }

    return {
      item,
      source:{
        type:"loot",
        index
      }
    };
  }

  function petFromTarget(target){
    const element=
      target.closest(
        "#equipmentSlots .equipmentSlot"
      );

    if(!element){
      return null;
    }

    const elements=[
      ...document.querySelectorAll(
        "#equipmentSlots .equipmentSlot"
      )
    ];

    const slot=
      EQUIPMENT_SLOTS[elements.indexOf(element)];

    if(!slot){
      return null;
    }

    const item=
      G()?.save?.equipment?.[slot];

    if(
      item?.kind!=="pet" ||
      !item.petId
    ){
      return null;
    }

    return G()?.save?.animals?.find(
      animal=>animal?.id===item.petId
    ) || null;
  }

  function weaponFromTarget(target){
    return (
      equipmentSource(target) ||
      lootSource(target)
    );
  }

  function itemDetailSourceFromTarget(target){
    const equipmentElement=
      target.closest(
        "#equipmentSlots .equipmentSlot"
      );

    if(equipmentElement){
      const elements=[
        ...document.querySelectorAll(
          "#equipmentSlots .equipmentSlot"
        )
      ];

      const slot=
        EQUIPMENT_SLOTS[elements.indexOf(equipmentElement)];

      const item=
        slot
          ? G()?.save?.equipment?.[slot]
          : null;

      if(
        item?.kind==="armor" ||
        item?.kind==="backpack"
      ){
        return {
          item,
          source:{
            type:"equipment",
            slot
          }
        };
      }
    }

    const lootElement=
      target.closest(
        "#inventoryContents .efrSlotItem"
      );

    if(!lootElement){
      return null;
    }

    const index=
      Number(lootElement.dataset.gridItemIndex);

    if(!Number.isInteger(index)){
      return null;
    }

    const item=
      G()?.player?.loot?.[index];

    if(
      !item ||
      !(
        item.kind==="armor" ||
        item.kind==="backpack" ||
        item.kind==="weaponPart" ||
        item.kind==="material" ||
        window.EFRHub?.isValuableDetailItem?.(item)
      )
    ){
      return null;
    }

    return {
      item,
      source:{
        type:"loot",
        index
      }
    };
  }

  function renderStatus(){
    const g=G();
    const player=g?.player;

    if(!g || !player){
      return;
    }

    const status=
      document.getElementById(
        "raidInventoryStatus"
      );

    if(!status){
      return;
    }

    const loot=
      Array.isArray(player.loot)
        ? player.loot
        : [];

    const used=
      window.EFRGrid?.used?.(loot) ??
      loot.reduce(
        (total,item)=>{
          const [w,h]=
            window.EFRGrid?.size?.(item) ||
            [1,1];

          return total+(w*h);
        },
        0
      );

    const capacity=
      Number(player.backpackCapacity||0);

    const equipment=
      Object.values(
        g.save?.equipment||{}
      );

    const weight=
      [...equipment,...loot].reduce(
        (total,item)=>
          total+
          Math.max(
            0,
            Number(item?.weight||0)
          ),
        0
      );

    const weightCapacity=
      Number(
        player.backpackWeightCapacity||0
      );

    const hp=
      Math.max(
        0,
        Number(player.hp||0)
      );

    const maxHp=
      Math.max(
        1,
        Number(player.maxHp||1)
      );

    const mp=
      Math.max(
        0,
        Number(player.mp||0)
      );

    const maxMp=
      Math.max(
        1,
        Number(player.maxMP||1)
      );

    const hpRate=
      Math.max(
        0,
        Math.min(
          100,
          Math.round(
            hp/maxHp*100
          )
        )
      );

    const mpRate=
      Math.max(
        0,
        Math.min(
          100,
          Math.round(
            mp/maxMp*100
          )
        )
      );

    // 生存値（食糧＝player.food、水分＝player.water）はどちらも
    // SURVIVAL_MAX を上限とする実ステート。HPと同じ現在/最大の
    // 形式で出す。
    const survivalMax=
      typeof SURVIVAL_MAX!=="undefined" &&
      Number.isFinite(Number(SURVIVAL_MAX))
        ? Number(SURVIVAL_MAX)
        : 100;

    const food=
      Math.max(
        0,
        Math.min(
          survivalMax,
          Number(player.food||0)
        )
      );

    const water=
      Math.max(
        0,
        Math.min(
          survivalMax,
          Number(player.water||0)
        )
      );

    const foodRate=
      Math.round(food/survivalMax*100);

    const waterRate=
      Math.round(water/survivalMax*100);

    // バイタル行のセルは全て同一構造（ラベル＋数値を1行、
    // バーはセルの底辺に固定）。構造が揃っていないと、文字列の
    // 長さで数値が折り返してバーの位置がセルごとにずれる。
    const vitalCell=(cls,label,value,rate,valueStyle="")=>`
      <div class="raidInventoryStatusCard raidInventoryStatusVitals raidStatusVital ${cls}">
        <div class="raidStatusLine">
          <span>${label}</span>
          <strong${valueStyle}>${value}</strong>
        </div>
        <i style="--raid-status-rate:${rate}%"></i>
      </div>
    `;

    const foodCard=vitalCell(
      "raidStatusFood",
      "食糧",
      `${Math.round(food)}/${survivalMax}`,
      foodRate
    );

    const waterCard=vitalCell(
      "raidStatusWater",
      "水分",
      `${Math.round(water)}/${survivalMax}`,
      waterRate
    );

    const equippedWeapon=
      g.equippedWeapon?.();

    // 上のHUDからは外したものをここで確認できるようにする。
    // Lv・職は探索中に変わらないため、バッグを開いた時だけ
    // 表示する。仮クレジットも有料脱出以外では使わないため、
    // ここ（と有料脱出地点）でのみ確認する。
    // モック準拠の上部ステータスパネル: Lv・職・仮クレジットは
    // チップ列へ移す（値の出所と計算は従来カードと同じ）。
    const levelValue=
      Math.max(1,Number(g.save?.player?.level||1));

    const className=
      window.EFRMagic?.CLASS?.[
        g.save?.player?.classId
      ]?.name ||
      "Melee / 近接";

    const creditsValue=
      window.EFRMissions?.getRaidCredits?.() ?? 0;

    const chipsHtml=`
      <div class="raidStatusChips">
        <div class="raidStatusChip">
          <span>Lv</span>
          <strong>${levelValue}</strong>
        </div>

        <div class="raidStatusChip">
          <span>職</span>
          <strong>${className}</strong>
        </div>

        <div class="raidStatusChip raidStatusChipCredits">
          <span>クレジット</span>
          <strong>${creditsValue}</strong>
        </div>
      </div>
    `;

    const staffConstruction=
      equippedWeapon?.magicStaff
        ? (equippedWeapon.construction||[])
        : null;

    // 防御の全部位合計は出さない（2026-12-10、きりあ判断）:
    // 被弾処理は当たった部位の防具軽減だけを使うため、合計値は
    // 実戦で発生しない数字になる。

    // 杖構築はセル列には混ぜず、バイタル行の下に細い1行で出す。
    // 杖なしでは行自体が無く、セル列の並びは一切動かない。
    const staffRow=
      staffConstruction?.length
        ? `
          <div class="raidStatusStaffRow">
            <span>杖構築</span>
            <strong>${
              window.EFRMagic?.constructionLabel?.(
                staffConstruction
              ) || ""
            }</strong>
            <small>${
              window.EFRMagic?.constructionCost?.(
                staffConstruction
              ) ?? 0
            }MP / ${
              (
                window.EFRMagic?.constructionCastTime?.(
                  staffConstruction
                ) ?? 0
              ).toFixed(2)
            }秒</small>
          </div>
        `
        : "";

    // MPは全職にある値なので常設セル（杖の有無で出し分けると
    // セル数が変わって行全体が組み直される）。
    const mpCard=vitalCell(
      "raidStatusMp",
      "MP",
      `${mp}/${maxMp}`,
      mpRate
    );

    const weightRate=
      weightCapacity>0
        ? Math.max(
            0,
            Math.min(
              100,
              Math.round(weight/weightCapacity*100)
            )
          )
        : 0;

    const hpCard=vitalCell(
      "raidStatusHp",
      "HP",
      `${hp}/${maxHp}`,
      hpRate
    );

    // 重量も同じ構造のセルに揃える（説明文の small は置かない。
    // 超過時は数値の赤字で示す）。
    const weightCard=vitalCell(
      "raidStatusWeight",
      "重量",
      `${weight.toFixed(1)}/${weightCapacity>0?weightCapacity.toFixed(1):"—"}`,
      weightRate,
      weightCapacity>0 && weight>weightCapacity
        ? ' style="color:#e88"'
        : ""
    );

    status.innerHTML=`
      ${chipsHtml}

      <div class="raidStatusCells">
        ${hpCard}

        ${mpCard}

        ${foodCard}

        ${waterCard}

        ${weightCard}
      </div>

      ${staffRow}
    `;

    const bagCount=
      document.getElementById(
        "raidInventoryBagCount"
      );

    if(bagCount){
      bagCount.textContent=
        `${used}/${capacity}`;

      const breakdown=
        g?.backpackCapacityBreakdown?.(
          g.save?.equipment?.backpack || null
        );

      if(breakdown){
        // 基礎ポケットはバッグ未装備時だけ（装備時は基礎0で出さない）。
        const label=
          "容量内訳: "+
          (breakdown.base>0 ? `基礎${breakdown.base} + ` : "")+
          `バッグ${breakdown.backpack}`+
          (breakdown.bonus>0
            ? ` + ボーナス${breakdown.bonus}`
            : "")+
          (breakdown.shapeAdjustment!==0
            ? ` + 形状${breakdown.shapeAdjustment}`
            : "")+
          ` = ${breakdown.total}`;

        bagCount.title=label;
        bagCount.setAttribute("aria-label",label);
      }
    }
  }

  /*
   * バッグ横の詳細パネル（モックの ITEM INSPECT 位置）。
   * 読み取り専用: 表示するのは選択中アイテムの名前・説明・
   * 能力値と、既存コードが計算する総合力の差分（▲▼）だけ。
   * 操作は従来どおりドラッグと情報バー（#efrItemStrip）に任せ、
   * ここにはボタンを置かない。選択状態は game.js の
   * itemStripSelection を正とし、情報バーの再描画に追随する。
   */
  function renderDetail(){
    const host=
      document.getElementById(
        "raidInspectDetail"
      );

    if(!host){
      return;
    }

    const g=G();
    const selection=g?.itemStripSelection;

    const valid=
      !!selection &&
      !!selection.item &&
      (
        typeof g?.itemStripSelectionValid!=="function" ||
        g.itemStripSelectionValid(selection)
      );

    if(!valid){
      host.innerHTML=`
        <p class="raidDetailEmptyText">アイテムを選択すると、ここに詳細を表示します</p>
      `;
      return;
    }

    const item=selection.item;

    const name=
      g.inventoryItemName?.(item) ||
      item.name ||
      "";

    const amount=
      Number(item.amount||0)>1
        ? " ×"+Number(item.amount)
        : "";

    const icon=
      g.itemIconMarkup?.(item,true) || "";

    const parts=
      g.itemStripStatParts?.(item) || [];

    const description=
      typeof item.description==="string" &&
      item.description
        ? `<p class="raidDetailDesc">${item.description}</p>`
        : "";

    // 総合力（IP）と、対応スロットの装備中アイテムとの差分。
    // 情報バー（renderItemStrip）と同じ計算・同じ条件で出す。
    let ipHtml="";

    const ip=g.itemPower?.(item);

    if(ip!==null && ip!==undefined){
      let diffHtml="";
      const slot=g.itemStripNaturalSlot?.(item);
      const equipped=
        slot ? g.save?.equipment?.[slot] : null;

      if(equipped && equipped!==item){
        const equippedIp=g.itemPower(equipped);

        if(
          equippedIp!==null &&
          equippedIp!==undefined
        ){
          const diff=
            Math.round(ip)-Math.round(equippedIp);

          const cls=
            diff>0
              ? "efrGearDiffUp"
              : diff<0
                ? "efrGearDiffDown"
                : "efrGearDiffEven";

          const mark=
            diff>0
              ? "▲"+diff
              : diff<0
                ? "▼"+(-diff)
                : "±0";

          diffHtml=
            ` <span class="efrGearDiff ${cls}">${mark}</span>`;
        }
      }

      ipHtml=
        `<div class="raidDetailIp">総合力 ${Math.round(ip)}${diffHtml}</div>`;
    }

    host.innerHTML=`
      <div class="raidDetailMain">
        ${icon}
        <strong class="raidDetailName">${name}${amount}</strong>
      </div>
      ${description}
      <div class="raidDetailStats">${
        parts
          .map(part=>`<span class="raidDetailChip">${part}</span>`)
          .join("")
      }</div>
      ${ipHtml}
    `;
  }

  function decoratePanel(){
    const panel=
      document.getElementById(
        "inventoryPanel"
      );

    if(!panel){
      return;
    }

    panel.classList.add(
      "efrRaidInventoryModal"
    );

    renderStatus();
    renderDetail();
  }

  function bind(){
    const panel=
      document.getElementById(
        "inventoryPanel"
      );

    if(
      !panel ||
      panel.dataset.efrWeaponDetailBound
    ){
      return;
    }

    panel.dataset.efrWeaponDetailBound="1";

    let timer=null;
    let triggered=false;
    let suppressUntil=0;

    panel.addEventListener(
      "pointerdown",
      event=>{
        const target=
          event.target.closest(
            "#equipmentSlots .equipmentSlot,"+
            "#inventoryContents .efrSlotItem"
          );

        if(
          !target ||
          event.target.closest("button")
        ){
          return;
        }

        const pet=
          petFromTarget(target);

        const weapon=
          weaponFromTarget(target);

        const detailItem=
          itemDetailSourceFromTarget(target);

        if(!pet && !weapon && !detailItem){
          return;
        }

        clearTimeout(timer);
        triggered=false;

        timer=setTimeout(()=>{
          triggered=true;
          suppressUntil=
            Date.now()+450;

          if(pet){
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
        clearTimeout(timer);
        timer=null;
        triggered=false;
      },
      {capture:true}
    );

    panel.addEventListener(
      "pointerleave",
      ()=>{
        clearTimeout(timer);
        timer=null;
      },
      {capture:true}
    );

    panel.addEventListener(
      "pointerup",
      event=>{
        clearTimeout(timer);
        timer=null;

        if(!triggered){
          return;
        }

        event.preventDefault();
        event.stopImmediatePropagation();
        triggered=false;
      },
      {
        passive:false,
        capture:true
      }
    );

    panel.addEventListener(
      "click",
      event=>{
        if(Date.now()<suppressUntil){
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      },
      {capture:true}
    );

    // ステータス欄（renderStatus）の追随。
    // renderStatus の呼び出しは decoratePanel 経由しかなく、ゲーム
    // 本体の renderInventory は EFRGame 参照のラップを素通りする
    // ため、調査画面のステータスとバッグ件数が起動時の初期値のまま
    // 固まっていた。中身の再描画（renderInventory が innerHTML を
    // 差し替える）とパネルの開閉を観察し、表示値を現在値へ寄せる。
    // renderStatus 自身の書き込み先（#raidInventoryStatus と
    // #raidInventoryBagCount）は観察対象に含めない（ループ防止）。
    let statusTimer=null;
    const scheduleStatus=()=>{
      if(statusTimer!==null){
        return;
      }
      statusTimer=setTimeout(()=>{
        statusTimer=null;
        renderStatus();
        renderDetail();
      },0);
    };

    const statusObserver=new MutationObserver(scheduleStatus);

    for(const id of ["inventoryContents","equipmentSlots"]){
      const el=document.getElementById(id);

      if(el){
        statusObserver.observe(el,{childList:true});
      }
    }

    statusObserver.observe(panel,{
      attributes:true,
      attributeFilter:["class"]
    });

    // 詳細パネルは選択（情報バー #efrItemStrip の再描画）に追随する。
    // 情報バーは選択のたびに innerHTML と hidden が変わるため、
    // その変化を観察して詳細側を同じ選択で描き直す。
    const strip=
      document.getElementById("efrItemStrip");

    if(strip){
      const detailObserver=
        new MutationObserver(scheduleStatus);

      detailObserver.observe(strip,{
        childList:true,
        attributes:true,
        attributeFilter:["class"]
      });
    }
  }

  function boot(){
    if(!G()){
      setTimeout(boot,100);
      return;
    }

    bind();
    decoratePanel();

    const oldRender=
      G().renderInventory;

    if(
      oldRender &&
      !oldRender.__efrRaidInventoryWrapped
    ){
      const wrapped=function(){
        const result=
          oldRender.apply(this,arguments);

        setTimeout(()=>{
          bind();
          decoratePanel();
        },0);

        return result;
      };

      wrapped.__efrRaidInventoryWrapped=true;
      G().renderInventory=wrapped;
    }

    setTimeout(()=>{
      bind();
      decoratePanel();
    },0);
  }

  boot();
})();