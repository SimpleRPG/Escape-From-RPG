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
        item.kind==="material"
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

    const foodCard=`
      <div class="raidInventoryStatusCard raidInventoryStatusVitals raidStatusFood">
        <span>食糧</span>
        <strong>${Math.round(food)}/${survivalMax}</strong>
        <i style="--raid-status-rate:${foodRate}%"></i>
      </div>
    `;

    const waterCard=`
      <div class="raidInventoryStatusCard raidInventoryStatusVitals raidStatusWater">
        <span>水分</span>
        <strong>${Math.round(water)}/${survivalMax}</strong>
        <i style="--raid-status-rate:${waterRate}%"></i>
      </div>
    `;

    const equippedWeapon=
      g.equippedWeapon?.();

    // 上のHUDからは外したものをここで確認できるようにする。
    // Lv・職は探索中に変わらないため、バッグを開いた時だけ
    // 表示する。仮クレジットも有料脱出以外では使わないため、
    // ここ（と有料脱出地点）でのみ確認する。
    const levelCard=`
      <div class="raidInventoryStatusCard">
        <span>Lv</span>
        <strong>${Math.max(1,Number(g.save?.player?.level||1))}</strong>
      </div>
    `;

    const classCard=`
      <div class="raidInventoryStatusCard">
        <span>職</span>
        <strong>${
          window.EFRMagic?.CLASS?.[
            g.save?.player?.classId
          ]?.name ||
          "Melee / 近接"
        }</strong>
      </div>
    `;

    const creditsCard=`
      <div class="raidInventoryStatusCard">
        <span>仮クレジット</span>
        <strong>${
          window.EFRMissions?.getRaidCredits?.() ?? 0
        }</strong>
        <small>有料脱出で使用</small>
      </div>
    `;

    const staffConstruction=
      equippedWeapon?.magicStaff
        ? (equippedWeapon.construction||[])
        : null;

    // 防御は上のHUDから外したため、ここで確認する。
    const defenseCard=`
      <div class="raidInventoryStatusCard">
        <span>防御</span>
        <strong>${Math.max(0,Number(g.equippedArmor?.()?.reduction||0))}</strong>
        <small>防具の軽減合計</small>
      </div>
    `;

    const staffCard=
      staffConstruction?.length
        ? `
          <div class="raidInventoryStatusCard">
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

    const mpCard=
      equippedWeapon?.magicStaff
        ? `
          <div class="raidInventoryStatusCard raidInventoryStatusVitals raidStatusMp">
            <span>MP</span>
            <strong>${mp}/${maxMp}</strong>
            <i style="--raid-status-rate:${mpRate}%"></i>
          </div>
        `
        : "";

    status.innerHTML=`
      <div class="raidInventoryStatusCard raidInventoryStatusVitals raidStatusHp">
        <span>HP</span>
        <strong>${hp}/${maxHp}</strong>
        <i style="--raid-status-rate:${hpRate}%"></i>
      </div>

      ${mpCard}

      ${foodCard}

      ${waterCard}

      ${levelCard}

      ${classCard}

      ${defenseCard}

      ${creditsCard}

      ${staffCard}

      <div class="raidInventoryStatusCard">
        <span>重量</span>
        <strong${weightCapacity>0 && weight>weightCapacity ? ' style="color:#e88"' : ""}>${weight.toFixed(1)}/${weightCapacity>0?weightCapacity.toFixed(1):"—"}</strong>
        <small>${weightCapacity>0 && weight>weightCapacity ? "超過：移動速度低下" : "携行重量"}</small>
      </div>
    `;

    const bagCount=
      document.getElementById(
        "raidInventoryBagCount"
      );

    if(bagCount){
      bagCount.textContent=
        `${used}/${capacity}`;
    }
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