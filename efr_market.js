/* EFR flea market （市場） 2026-12-11
 * Design (Kiria-approved, ~/workspace/efr_market_design.md):
 * - Market is unlocked from the start with no facility level
 *   (2026-12-17 Kiria); tab next to ショップ in 物資 group.
 *   Player listing slots are fixed at 8 (the former Lv3 cap).
 * - NPC listings are deterministic from the date hash (same FNV-1a pattern
 *   as the shop): same day = same listings, reload-safe. Only bought
 *   listing ids are stored, as a per-day diff.
 * - Market price = base value x per-item multiplier (deterministic random
 *   walk, amplitude by rarity: basic 0.8-1.3x, rare 0.5-2.5x) x supply/
 *   demand pressure. Buying pushes an item's price up, a sold player
 *   listing pushes it down; pressure decays toward baseline each day.
 *   Crafting materials ARE listed. Player-crafted items (crafted:true,
 *   stamped at craft completion) can NEVER be listed (2026-12-24 Kiria):
 *   buy materials -> craft -> sell arbitrage is closed structurally,
 *   while looted/bought items stay listable. Core loop: explore -> loot
 *   -> craft for own use.
 * - Player listings: free pricing, fee by deviation from the market
 *   reference price (5% at market price, up to 20% at 2x), charged at
 *   listing time, no refund. Daily sell check on day advance; 7-day
 *   expiry returns the item to the stash. No buy orders.
 * - Role separation: NPC shop = stable/guaranteed/basics (buy 1.5x,
 *   buyback 0.3x, unchanged); market = volatile/rare/fees/sell risk.
 * - Pets are not listed (no simple animal-creation API; player pet items
 *   reference save.animals and would orphan the animal). Known gap.
 */
(function(){
  "use strict";
  const G=()=>window.EFRGame;
  // 未浄化の遺物は効果不明のため名前も伏せて表示する。
  const displayName=item=>item?.kind==="relic"
    ? (window.EFRRelic?.displayName?.(item) ||
       (item.purified===true?item.name:"汚染した遺物"))
    : item?.name;
  const X=()=>window.EFRContentExpansion;
  const B=()=>window.EFRBaseCore;

  const LISTING_SLOTS=8;
  const EXPIRY_DAYS=7;
  const HISTORY_DAYS=14;
  const PRESSURE_DECAY=0.7;
  const PRESSURE_MIN=-0.7;
  const PRESSURE_MAX=1.1;

  const SELLER_NAMES=Object.freeze([
    "掘り出し屋ゴン","廃墟漁師","三日月商会","ガラクタ堂","夜市のおばちゃん",
    "鉄屑のタロウ","拾い屋ミケ","相場師ジョー","路地裏バザール","錆びた秤",
    "荷車のフミ","宝探し兄弟","薄明マーケット","廃材コレクター","小銭稼ぎ",
    "風来坊キリ","倉庫番サブ","値切り屋","掘削ギルド","夕凪商店",
    "ボロ市","深夜の露店","運び屋ハチ","鑑定屋モリ"
  ]);

  const INGREDIENT_NAMES=new Set([
    "調味塩","胡椒","酵母","だし素材","醤油","味噌","料理酒","みりん","香辛料","干し椎茸"
  ]);

  const KEY_NAMES=Object.freeze({
    military:"軍用鍵",research:"研究施設鍵",factory:"工場鍵",
    storage:"倉庫鍵",security:"保安区画鍵",special:"特殊区画鍵"
  });

  const VALUABLES=Object.freeze([
    ["懐中時計",1],["宝石",2],["金塊",2],["紋章板",3],
    ["大型記録板",3],["金箔パネル",4],["極秘文書",5],["記念碑オブジェクト",5]
  ]);

  // Special ammo Lv2-5 is market-exclusive (shop sells Lv1 only).
  const AMMO_TYPES=Object.freeze([
    ["9mm",.008,12],["12ゲージ",.035,6],["5.56mm",.012,12],["7.62mm",.025,10],
    ["矢",.020,12],[".45ACP",.010,12],[".308",.028,10],
    ["12ゲージ・スラッグ",.035,6],["12ゲージ・バックショット",.035,6],["ボルト",.015,12]
  ]);

  function clone(x){return x==null?x:JSON.parse(JSON.stringify(x))}
  function esc(x){
    return String(x??"").replace(/[&<>"']/g,c=>({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    })[c]);
  }
  function log(msg){G()?.logMessage?.(msg)}

  // 価格の後ろに出すグリッド占有サイズ（例: " / 2×3マス"）。
  // 寸法の正本は EFRGrid.size（game.js inventoryGridSize）。
  function gridSizeSuffix(item){
    if(!item)return "";
    const size=window.EFRGrid?.size?.(item);
    const w=Math.max(1,Math.floor(Number(size?.[0]??item.gridW)||1));
    const h=Math.max(1,Math.floor(Number(size?.[1]??item.gridH)||1));
    return " / "+w+"×"+h+"マス";
  }

  // Same FNV-1a as shopHash in efr_base_integration.js.
  function hash(text){
    let h=2166136261;
    const s=String(text);
    for(let i=0;i<s.length;i++){
      h^=s.charCodeAt(i);
      h=Math.imul(h,16777619);
    }
    return h>>>0;
  }
  function hash01(text){return hash(text)/4294967296}

  function today(){
    const day=Number(G()?.save?.base?.garden?.completedExpeditions||0);
    return Number.isFinite(day)?Math.max(0,Math.trunc(day)):0;
  }

  function marketState(){
    const a=G();
    if(!a?.save)return null;
    a.save.base=a.save.base||{level:1,xp:0,facilities:{}};
    let state=a.save.base.market;
    if(!state||typeof state!=="object"||Array.isArray(state)){
      state=a.save.base.market={};
    }
    if(!Number.isFinite(Number(state.lastDay)))state.lastDay=today();
    if(!state.pressure||typeof state.pressure!=="object"||Array.isArray(state.pressure)){
      state.pressure={};
    }
    if(!Array.isArray(state.listings))state.listings=[];
    if(!state.bought||typeof state.bought!=="object"||Array.isArray(state.bought)){
      state.bought={};
    }
    if(!Number.isFinite(Number(state.nextId)))state.nextId=1;
    return state;
  }

  function listingSlots(){
    return LISTING_SLOTS;
  }

  function itemKey(item){
    if(!item)return "";
    const kind=String(item.kind||"");
    if(kind==="ammo"){
      const level=Math.max(1,Math.min(5,Math.floor(Number(item.ammoLevel)||1)));
      return "ammo:"+String(item.ammoType||item.name||"")+":Lv"+level;
    }
    if(kind==="key")return "key:"+String(item.keyType||"");
    if(kind==="spellPart")return "spellPart:"+String(item.spellId||item.name||"");
    if(kind==="behaviorPart")return "behaviorPart:"+String(item.behaviorId||item.name||"");
    if(kind==="blueprint")return "blueprint:"+String(item.recipeId||item.name||"");
    return kind+":"+String(item.name||"");
  }

  function rarityOf(item){
    if(!item)return 1;
    if(item.kind==="material"){
      return Math.max(1,Math.min(5,Number(
        X()?.materialRarity?.(item.name)||item.rarity||1
      )));
    }
    if(item.kind==="ammo"){
      return Math.max(1,Math.min(5,Math.floor(Number(item.ammoLevel)||1)));
    }
    if(item.kind==="key")return 3;
    if(item.kind==="blueprint")return 3;
    if(item.kind==="spellPart")return 3;
    if(item.kind==="behaviorPart")return 3;
    const valuable=VALUABLES.find(([name])=>name===item.name);
    if(valuable)return valuable[1];
    return Math.max(1,Math.min(5,Math.floor(Number(item.rarity)||2)));
  }

  function bandFor(rarity){
    if(rarity<=2)return [0.8,1.3];
    if(rarity===3)return [0.65,1.8];
    return [0.5,2.5];
  }

  // Deterministic random walk of the price multiplier for one item key.
  // Recomputed from day 0; day counts stay small enough for this to be
  // trivial, and it makes price history a pure function of (key, day).
  const walkCache=new Map();
  function baseMultiplier(key,rarity,day){
    const cacheKey=key+"|"+rarity+"|"+day;
    if(walkCache.has(cacheKey))return walkCache.get(cacheKey);
    const [lo,hi]=bandFor(rarity);
    const width=hi-lo;
    let value=lo+hash01("market:walk0:"+key)*width;
    const stepMax=width*0.18;
    for(let d=1;d<=day;d++){
      const step=(hash01("market:walk:"+key+":"+d)*2-1)*stepMax;
      value+=step;
      // Reflect at band edges so the walk stays inside the amplitude.
      if(value<lo)value=lo+(lo-value);
      if(value>hi)value=hi-(value-hi);
      value=Math.max(lo,Math.min(hi,value));
    }
    if(walkCache.size>4000)walkCache.clear();
    walkCache.set(cacheKey,value);
    return value;
  }

  function pressureOf(state,key){
    const value=Number(state?.pressure?.[key]||0);
    return Number.isFinite(value)
      ? Math.max(PRESSURE_MIN,Math.min(PRESSURE_MAX,value))
      : 0;
  }
  function pressureFactor(state,key){
    return Math.exp(pressureOf(state,key));
  }

  // Per-unit pressure delta for a trade. Cheap basic materials move fast
  // (buying ~2 stacks of a ★1 material pushes the factor past the shop's
  // 1.5x), expensive rare goods barely move per unit but supply is tiny.
  function pressureDelta(item){
    const unit=Math.max(1,Number(B()?.itemUnitBaseValue?.(item)||10));
    const amount=item?.kind==="material"||item?.kind==="ammo"
      ? Math.max(1,Math.floor(Number(item.amount)||1))
      : 1;
    return 0.012*Math.sqrt(10/unit)*amount;
  }

  function addPressure(state,key,delta){
    const next=Math.max(
      PRESSURE_MIN,
      Math.min(PRESSURE_MAX,pressureOf(state,key)+delta)
    );
    if(Math.abs(next)<0.001)delete state.pressure[key];
    else state.pressure[key]=Math.round(next*10000)/10000;
  }

  // Market reference price for an item (whole stack) on a day.
  function referencePrice(item,day,state){
    const baseValue=Number(B()?.itemBasicValue?.(item)||0);
    if(baseValue<=0)return 0;
    const key=itemKey(item);
    const mult=baseMultiplier(key,rarityOf(item),day);
    return Math.max(1,Math.round(
      baseValue*mult*pressureFactor(state||marketState(),key)
    ));
  }

  function feeRate(ratio){
    const r=Number(ratio);
    if(!Number.isFinite(r)||r<=1)return 0.05;
    return Math.min(0.20,0.05+(r-1)*0.15);
  }
  function listingFee(price,reference){
    const asking=Math.max(1,Math.floor(Number(price)||0));
    const ratio=reference>0?asking/reference:1;
    return Math.max(1,Math.ceil(asking*feeRate(ratio)));
  }

  function sellProbability(ratio){
    const points=[[0.8,0.95],[1,0.8],[1.25,0.45],[1.5,0.2],[2,0.03],[3,0.01]];
    const r=Number(ratio);
    if(!Number.isFinite(r)||r<=points[0][0])return points[0][1];
    for(let i=1;i<points.length;i++){
      if(r<=points[i][0]){
        const [x0,y0]=points[i-1];
        const [x1,y1]=points[i];
        return y0+(y1-y0)*(r-x0)/(x1-x0);
      }
    }
    return 0.01;
  }

  /* ---------- NPC listing pools ---------- */

  let poolCache=null;
  function buildPools(){
    if(poolCache)return poolCache;
    const pools={
      "素材":[],"武器":[],"防具":[],"バッグ":[],"武器パーツ":[],"杖":[],
      "消耗品":[],"投擲":[],"工具":[],"弾薬":[],"設計図":[],"鍵":[],
      "魔法パーツ":[],"貴重品":[]
    };
    const push=(category,item)=>{
      if(!item||!item.name)return;
      if(Number(B()?.itemBasicValue?.(item)||0)<=0)return;
      pools[category].push(item);
    };

    // Finished goods and intermediate materials from recipes.
    const recipes=X()?.__recipes||X()?.EXTRA_RECIPES||[];
    for(const recipe of recipes){
      if(!recipe||typeof recipe.make!=="function")continue;
      let item=null;
      try{item=recipe.make()}catch(error){item=null}
      if(!item||typeof item!=="object")continue;
      if(INGREDIENT_NAMES.has(String(item.name||"")))continue;
      if(item.magicStaff===true){push("杖",item);continue}
      switch(String(item.kind||"")){
        case "weapon": case "firearm": push("武器",item); break;
        case "armor": push("防具",item); break;
        case "backpack": push("バッグ",item); break;
        case "weaponPart": push("武器パーツ",item); break;
        case "throwable": push("投擲",item); break;
        case "tool": push("工具",item); break;
        case "heal": case "mpRestore":
          // Dishes and food/drink stay with the shop / cooking side.
          if(item.foodBuff||item.drinkBuff)break;
          if(Number(item.foodRestore)||Number(item.waterRestore))break;
          push("消耗品",item);
          break;
        case "material": push("素材",item); break;
        default: break;
      }
      if(recipe.researchable!==false&&recipe.id){
        push("設計図",{
          name:"設計図："+String(recipe.name||""),
          kind:"blueprint",
          recipeId:String(recipe.id),
          slots:1,weight:.2,gridW:1,gridH:1
        });
      }
    }

    // Raw crafting materials (loot pool already excludes seeds/farm-only).
    const catalog=X()?.catalog;
    const materialNames=catalog?.materialLootPool?.()||catalog?.materials||[];
    for(const name of materialNames){
      if(INGREDIENT_NAMES.has(name))continue;
      push("素材",{
        name,kind:"material",amount:1,slots:1,gridW:1,gridH:1,weight:1,
        rarity:Math.max(1,Math.min(5,Number(X()?.materialRarity?.(name)||1)))
      });
    }

    // Special ammo Lv2-5 (market-exclusive).
    for(const [ammoType,unitWeight,pack] of AMMO_TYPES){
      for(let level=2;level<=5;level++){
        push("弾薬",{
          name:ammoType+" Lv."+level,
          kind:"ammo",ammoType,ammoLevel:level,ammoKind:"FMJ",
          ammoUnitWeight:unitWeight,amount:pack,
          weight:unitWeight*pack,slots:1,gridW:1,gridH:1
        });
      }
    }

    for(const [keyType,name] of Object.entries(KEY_NAMES)){
      push("鍵",{
        name,kind:"key",keyType,usesLeft:3,gridW:1,gridH:1,slots:1,weight:0
      });
    }

    const spells=window.EFRMagic?.spellCatalog?.()||[];
    for(const spell of spells){
      if(!spell?.id)continue;
      push("魔法パーツ",{
        name:String(spell.name||spell.id),kind:"spellPart",
        spellId:String(spell.id),slots:1,weight:.1,gridW:1,gridH:1
      });
    }
    // 挙動パーツも魔法パーツと同じ棚で売買する。
    const behaviors=window.EFRMagic?.behaviorCatalog?.()||[];
    for(const behavior of behaviors){
      if(!behavior?.id)continue;
      push("魔法パーツ",{
        name:String(behavior.name||behavior.id),kind:"behaviorPart",
        behaviorId:String(behavior.id),slots:1,weight:.1,gridW:1,gridH:1
      });
    }

    for(const [name,rarity] of VALUABLES){
      push("貴重品",{
        name,kind:"loot",rarity,slots:1,gridW:1,gridH:1,weight:.5
      });
    }

    poolCache=pools;
    return pools;
  }

  const CATEGORY_QUOTAS=Object.freeze({
    "素材":14,"武器":4,"防具":3,"バッグ":1,"武器パーツ":2,"杖":1,
    "消耗品":6,"投擲":1,"工具":1,"弾薬":6,"設計図":3,"鍵":2,
    "魔法パーツ":3,"貴重品":2
  });

  function listingAmount(item,day){
    const rarity=rarityOf(item);
    const roll=hash01("market:amount:"+day+":"+itemKey(item));
    if(item.kind==="material"){
      const ranges={1:[10,30],2:[5,15],3:[3,8],4:[1,3],5:[1,2]};
      const [lo,hi]=ranges[rarity]||[1,5];
      return lo+Math.floor(roll*(hi-lo+1));
    }
    if(item.kind==="ammo"){
      const pack=Math.max(1,Number(item.amount)||1);
      return pack*(1+Math.floor(roll*3));
    }
    if(window.EFRSpecTables.CONSUMABLE_KIND_SET.has(item.kind)){
      return 1+Math.floor(roll*3);
    }
    return 1;
  }

  function npcListings(day){
    const state=marketState();
    const pools=buildPools();
    const bought=new Set(
      Array.isArray(state?.bought?.[day])?state.bought[day]:[]
    );
    const listings=[];
    const usedKeys=new Set();
    for(const [category,quota] of Object.entries(CATEGORY_QUOTAS)){
      const pool=(pools[category]||[]).slice();
      pool.sort((a,b)=>
        hash("market:pick:"+day+":"+category+":"+itemKey(a))-
        hash("market:pick:"+day+":"+category+":"+itemKey(b))
      );
      let taken=0;
      for(const template of pool){
        if(taken>=quota)break;
        const key=itemKey(template);
        if(usedKeys.has(key))continue;
        usedKeys.add(key);
        taken++;
        const item=clone(template);
        const amount=listingAmount(item,day);
        if(window.EFRSpecTables.STACKABLE_KIND_SET.has(item.kind)){
          item.amount=amount;
          if(item.kind==="ammo"){
            item.weight=Number(item.ammoUnitWeight||0)*amount;
          }
        }
        const id="npc:"+day+":"+key;
        const reference=referencePrice(item,day,state);
        const sellerFactor=0.85+hash01("market:seller:"+id)*0.45;
        listings.push({
          id,item,category,
          seller:SELLER_NAMES[hash("market:sellername:"+id)%SELLER_NAMES.length],
          price:Math.max(1,Math.round(reference*sellerFactor)),
          reference,
          bought:bought.has(id)
        });
      }
    }
    return listings;
  }

  function buyNpcListing(id){
    const a=G();
    const state=marketState();
    if(!a||!state)return false;
    reconcile();
    const day=today();
    const listing=npcListings(day).find(entry=>entry.id===id);
    if(!listing||listing.bought){
      log("その出品はもうありません");
      window.EFRHub?.render?.();
      return false;
    }
    if(Number(B()?.currency?.()||0)<listing.price){
      log("所持金が不足しています");
      return false;
    }
    if(!B()?.canAddStashItems?.([listing.item])){
      log("倉庫の空きマスが足りません");
      return false;
    }
    if(!B()?.spendCurrency?.(listing.price))return false;
    if(!B()?.addStashItem?.(clone(listing.item))){
      B()?.addCurrency?.(listing.price);
      log("倉庫へ格納できませんでした");
      return false;
    }
    if(!Array.isArray(state.bought[day]))state.bought[day]=[];
    state.bought[day].push(id);
    addPressure(state,itemKey(listing.item),pressureDelta(listing.item));
    a.persist?.();
    log(displayName(listing.item)+"を市場で"+listing.price+"で購入しました");
    window.EFRHub?.render?.();
    return true;
  }

  /* ---------- Player listings ---------- */

  function listableStashItems(){
    const stash=Array.isArray(G()?.save?.stash)?G().save.stash:[];
    const targets=[];
    stash.forEach((item,index)=>{
      if(!item||typeof item==="string")return;
      if(item.kind==="pet")return;
      if(item.crafted===true)return;
      if(item.museumOnly===true)return;
      if(item.sellProtected===true)return;
      if(Number(B()?.itemBasicValue?.(item)||0)<=0)return;
      targets.push({index,item});
    });
    return targets;
  }

  function listPlayerItem(stashIndex,price){
    const a=G();
    const state=marketState();
    if(!a||!state)return false;
    reconcile();
    if(state.listings.length>=listingSlots()){
      log("出品枠が埋まっています（"+listingSlots()+"枠）");
      return false;
    }
    const stash=Array.isArray(a.save.stash)?a.save.stash:[];
    const index=Math.floor(Number(stashIndex));
    const item=stash[index];
    if(!item||typeof item==="string"||item.kind==="pet"||
       item.sellProtected===true){
      log("出品できるアイテムが見つかりません");
      window.EFRHub?.render?.();
      return false;
    }
    if(item.crafted===true){
      log("クラフト品は市場に出品できません: "+displayName(item));
      window.EFRHub?.render?.();
      return false;
    }
    if(item.museumOnly===true){
      log("博物館の収蔵品は市場に出品できません: "+displayName(item));
      window.EFRHub?.render?.();
      return false;
    }
    if(item.kind==="material"&&
       Math.max(1,Number(item.amount)||1)>Number(B()?.materialCount?.(item.name)||0)){
      log("製作キューに確保された素材は出品できません: "+item.name);
      return false;
    }
    const asking=Math.max(1,Math.floor(Number(price)||0));
    const reference=referencePrice(item,today(),state);
    const fee=listingFee(asking,reference);
    if(Number(B()?.currency?.()||0)<fee){
      log("出品手数料"+fee+"が払えません");
      return false;
    }
    if(!B()?.spendCurrency?.(fee))return false;
    stash.splice(index,1);
    const day=today();
    state.listings.push({
      id:"mine:"+(state.nextId++),
      item:clone(item),
      price:asking,
      fee,
      listedDay:day,
      expiresDay:day+EXPIRY_DAYS,
      returnPending:false
    });
    a.persist?.();
    log(displayName(item)+"を"+asking+"で出品しました（手数料"+fee+"）");
    draft=null;
    window.EFRHub?.render?.();
    return true;
  }

  function returnListing(state,listing){
    if(B()?.addStashItem?.(clone(listing.item),{silent:true})){
      state.listings=state.listings.filter(entry=>entry!==listing);
      return true;
    }
    listing.returnPending=true;
    return false;
  }

  function cancelListing(id){
    const a=G();
    const state=marketState();
    if(!a||!state)return false;
    reconcile();
    const listing=state.listings.find(entry=>entry.id===id);
    if(!listing)return false;
    if(returnListing(state,listing)){
      log(displayName(listing.item)+"の出品を取り下げました（手数料は戻りません）");
    }else{
      log("倉庫の空きマスが足りません。空けてから戻してください");
    }
    a.persist?.();
    window.EFRHub?.render?.();
    return true;
  }

  // Process elapsed days: pressure decay, daily sell checks, expiry.
  // Sell rolls are hash(listingId + day), so re-running is idempotent.
  function reconcile(){
    const a=G();
    const state=marketState();
    if(!a||!state)return;
    const day=today();
    if(state.lastDay>day)state.lastDay=day;
    let changed=false;
    let guard=0;
    while(state.lastDay<day&&guard++<366){
      state.lastDay++;
      const d=state.lastDay;
      for(const key of Object.keys(state.pressure)){
        const next=pressureOf(state,key)*PRESSURE_DECAY;
        if(Math.abs(next)<0.001)delete state.pressure[key];
        else state.pressure[key]=Math.round(next*10000)/10000;
      }
      for(const listing of state.listings.slice()){
        if(listing.returnPending){
          if(returnListing(state,listing))changed=true;
          continue;
        }
        if(d>listing.expiresDay){
          if(returnListing(state,listing)){
            log(displayName(listing.item)+"は売れずに倉庫へ戻りました");
          }else{
            log(displayName(listing.item)+"は期限切れですが倉庫が満杯で戻せません");
          }
          changed=true;
          continue;
        }
        if(d<=listing.listedDay)continue;
        const reference=referencePrice(listing.item,d,state);
        const ratio=reference>0?listing.price/reference:1;
        const roll=hash01("market:sell:"+listing.id+":"+d);
        if(roll<sellProbability(ratio)){
          state.listings=state.listings.filter(entry=>entry!==listing);
          addPressure(
            state,itemKey(listing.item),-pressureDelta(listing.item)
          );
          B()?.addCurrency?.(listing.price);
          log(displayName(listing.item)+"が市場で"+listing.price+"で売れました");
          changed=true;
        }
      }
      changed=true;
    }
    // Prune bought diffs for past days.
    for(const key of Object.keys(state.bought)){
      if(Number(key)<day){delete state.bought[key];changed=true}
    }
    if(changed)a.persist?.();
  }

  function onDayAdvance(){
    reconcile();
  }

  /* ---------- UI ---------- */

  let mode="buy";
  let category="all";
  let query="";
  let sortMode="price";
  let detailKey=null;
  let draft=null; // {stashIndex, price}

  function categoryOf(item){
    const kind=String(item?.kind||"");
    // アイテムkindの正本は efr_spec_tables.js。未知kindは「その他」。
    if(!window.EFRSpecTables.ITEM_KIND_SET.has(kind))
      return item?.magicStaff?"杖":"その他";
    return ({
      material:"素材",ammo:"弾薬",heal:"消耗品",mpRestore:"消耗品",
      weapon:"武器",firearm:"武器",armor:"防具",backpack:"バッグ",
      weaponPart:"武器パーツ",key:"鍵",blueprint:"設計図",loot:"貴重品",
      throwable:"投擲",placeable:"設置物",tool:"工具",
      spellPart:"魔法パーツ",behaviorPart:"挙動パーツ",
      pet:"ペット",storageCase:"保管",repair:"修理",relic:"遺物"
    })[kind]||(item?.magicStaff?"杖":"その他");
  }

  function historySvg(item,day,state){
    const key=itemKey(item);
    const rarity=rarityOf(item);
    const unitBase=Number(B()?.itemUnitBaseValue?.(item)||0);
    const points=[];
    for(let d=Math.max(0,day-HISTORY_DAYS+1);d<=day;d++){
      const mult=baseMultiplier(key,rarity,d);
      const price=unitBase*mult*(d===day?pressureFactor(state,key):1);
      points.push({day:d,price});
    }
    const max=Math.max(...points.map(p=>p.price),1);
    const min=Math.min(...points.map(p=>p.price),max);
    const span=Math.max(1,max-min);
    const w=260,h=64,pad=6;
    const coords=points.map((p,i)=>{
      const x=pad+(w-pad*2)*(points.length===1?0:i/(points.length-1));
      const y=h-pad-(h-pad*2)*(p.price-min)/span;
      return x.toFixed(1)+","+y.toFixed(1);
    }).join(" ");
    return `
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="価格履歴">
        <polyline points="${coords}" fill="none" stroke="currentColor" stroke-width="2"/>
      </svg>
      <small>過去${points.length}日の単価推移（需給圧力は当日のみ反映）</small>`;
  }

  function render(){
    reconcile();
    const state=marketState();
    const day=today();
    const money=Number(B()?.currency?.()||0);
    const slots=listingSlots();
    const listings=npcListings(day).filter(entry=>!entry.bought);
    const categories=["all",...Object.keys(CATEGORY_QUOTAS)
      .filter(cat=>listings.some(entry=>entry.category===cat))];
    if(!categories.includes(category))category="all";
    const q=query.trim();
    let visible=listings.filter(entry=>
      (category==="all"||entry.category===category)&&
      (!q||String(entry.item.name||"").includes(q))
    );
    visible=visible.slice().sort((a,b)=>sortMode==="ratio"
      ? (a.price/Math.max(1,a.reference))-(b.price/Math.max(1,b.reference))
      : a.price-b.price);

    const categoryButtons=categories.map(cat=>`
      <button type="button" data-action="marketCategory" data-category="${esc(cat)}"
        class="${category===cat?"active":""}" aria-pressed="${category===cat}">
        ${cat==="all"?"すべて":esc(cat)} (${cat==="all"?listings.length:listings.filter(e=>e.category===cat).length})
      </button>`).join("");

    const detailListing=detailKey
      ? listings.find(entry=>itemKey(entry.item)===detailKey)
      : null;

    const buySection=`
      <div class="hubShopCategorySwitch" role="group" aria-label="市場カテゴリ">
        ${categoryButtons}
      </div>
      <div class="hubCraftTools">
        <input type="search" data-market-search placeholder="アイテム名で検索" value="${esc(query)}">
        <button type="button" data-action="marketSort">
          並び替え：${sortMode==="ratio"?"相場比順":"価格順"}
        </button>
      </div>
      ${detailListing?`
        <div class="hubInfoCard">
          <strong>${esc(displayName(detailListing.item))}</strong>
          <small>相場単価：${Math.max(1,Math.round(
            Number(B()?.itemUnitBaseValue?.(detailListing.item)||0)*
            baseMultiplier(itemKey(detailListing.item),rarityOf(detailListing.item),day)*
            pressureFactor(state,itemKey(detailListing.item))
          ))}${gridSizeSuffix(detailListing.item)}</small>
          ${historySvg(detailListing.item,day,state)}
        </div>`:""}
      <div class="hubCraftList">
        ${visible.length?visible.map(entry=>{
          const item=entry.item;
          const amount=window.EFRSpecTables.STACKABLE_KIND_SET.has(item.kind)
            ? Math.max(1,Number(item.amount||1)) : 1;
          const ratio=Math.round(entry.price/Math.max(1,entry.reference)*100);
          const enough=money>=entry.price;
          const canStore=Boolean(B()?.canAddStashItems?.([item]));
          return `
            <div class="hubRecipe hubMarketRow" data-item-info-name="${esc(displayName(item))}" data-item-info-kind="${esc(item.kind||"")}">
              ${window.EFRItemIcons?.markup?.(item,true)||""}
              <div class="hubCraftMain">
                <div class="hubCraftName"><strong>${esc(displayName(item))}</strong><span>${esc(entry.category)}${amount>1?" ×"+amount:""}</span></div>
                <div class="hubMarketMeta">価格：${entry.price}（相場比${ratio}%）${gridSizeSuffix(item)} · ${esc(entry.seller)}</div>
              </div>
              <div class="hubMarketActions">
                <button type="button" data-action="marketBuy" data-listing-id="${esc(entry.id)}"
                  ${enough&&canStore?"":"disabled"}>
                  ${canStore?(enough?"購入":"所持金不足"):"倉庫満杯"}
                </button>
                <button type="button" data-action="marketDetail" data-item-key="${esc(itemKey(item))}">履歴</button>
              </div>
            </div>`;
        }).join(""):`<p class="hubShopEmpty">出品がありません。</p>`}
      </div>`;

    const mine=state?.listings||[];
    const mineCards=mine.length?mine.map(listing=>{
      const reference=referencePrice(listing.item,day,state);
      const ratio=reference>0?listing.price/reference:1;
      const daysLeft=Math.max(0,listing.expiresDay-day);
      return `
        <div class="hubRecipe hubMarketRow" data-item-info-name="${esc(displayName(listing.item))}" data-item-info-kind="${esc(listing.item.kind||"")}">
          ${window.EFRItemIcons?.markup?.(listing.item,true)||""}
          <div class="hubCraftMain">
            <div class="hubCraftName"><strong>${esc(displayName(listing.item))}</strong></div>
            <div class="hubMarketMeta">出品価格：${listing.price}（相場比${Math.round(ratio*100)}%）${gridSizeSuffix(listing.item)} · ${listing.returnPending
              ? "期限切れ・返却待ち"
              : "残り"+daysLeft+"日"+(window.EFRGarden?.waitLabelDays?.(daysLeft+1)||"")+" / 売却目安"+Math.round(sellProbability(ratio)*100)+"%/日"}</div>
          </div>
          <div class="hubMarketActions">
            <button type="button" data-action="marketCancel" data-listing-id="${esc(listing.id)}">
              ${listing.returnPending?"戻す":"取り下げ"}
            </button>
          </div>
        </div>`;
    }).join(""):`<p class="hubShopEmpty">出品中のアイテムはありません。</p>`;

    const targets=listableStashItems();
    const draftTarget=draft
      ? targets.find(entry=>entry.index===draft.stashIndex)
      : null;
    if(draft&&!draftTarget)draft=null;
    const draftPanel=draftTarget?(()=>{
      const item=draftTarget.item;
      const reference=referencePrice(item,day,state);
      const fee=listingFee(draft.price,reference);
      const ratio=reference>0?draft.price/reference:1;
      return `
        <div class="hubInfoCard">
          <strong>${esc(displayName(item))} を出品</strong>
          <small>相場：${reference} / ショップ買取：${Number(B()?.itemSellPrice?.(item)||0)}${gridSizeSuffix(item)}</small>
          <div>
            ${[-100,-10,-1,1,10,100].map(step=>`
              <button type="button" data-action="marketPriceStep" data-step="${step}">
                ${step>0?"+"+step:step}
              </button>`).join("")}
            <button type="button" data-action="marketPriceMarket">相場に合わせる</button>
          </div>
          <small>出品価格：${draft.price}（相場比${Math.round(ratio*100)}%）${gridSizeSuffix(item)}</small>
          <small>手数料：${fee}（${Math.round(feeRate(ratio)*100)}%、返金なし）</small>
          <small>1日の売却目安：${Math.round(sellProbability(ratio)*100)}% / 期限${EXPIRY_DAYS}日</small>
          <button type="button" data-action="marketList"
            ${money>=fee&&mine.length<slots?"":"disabled"}>
            ${mine.length<slots?(money>=fee?"出品する":"手数料不足"):"出品枠が埋まっています"}
          </button>
          <button type="button" data-action="marketDraftCancel">やめる</button>
        </div>`;
    })():"";

    const sellSection=`
      <section class="hubSection">
        <h4>出品中（${mine.length}/${slots}枠）</h4>
        <div class="hubCraftList">${mineCards}</div>
      </section>
      ${draftPanel}
      <section class="hubSection">
        <h4>倉庫から出品 <small>クラフト品は出品不可</small></h4>
        <div class="hubCraftList">
          ${targets.length?targets.map(({index,item})=>{
            const amount=item.kind==="material"||item.kind==="ammo"
              ? Math.max(1,Number(item.amount||1)) : 1;
            return `
              <div class="hubRecipe hubMarketRow" data-item-info-name="${esc(displayName(item))}" data-item-info-kind="${esc(item.kind||"")}">
                ${window.EFRItemIcons?.markup?.(item,true)||""}
                <div class="hubCraftMain">
                  <div class="hubCraftName"><strong>${esc(displayName(item))}</strong><span>${esc(categoryOf(item))}${amount>1?" ×"+amount:""}</span></div>
                  <div class="hubMarketMeta">相場：${referencePrice(item,day,state)}${gridSizeSuffix(item)}</div>
                </div>
                <div class="hubMarketActions">
                  <button type="button" data-action="marketDraft" data-stash-index="${index}"
                    ${mine.length<slots?"":"disabled"}>出品</button>
                </div>
              </div>`;
          }).join(""):`<p class="hubShopEmpty">出品できるアイテムがありません。</p>`}
        </div>
      </section>`;

    return `
      <div class="hubSection">
        <h3>市場 <small>長押しで詳細</small></h3>
        <div class="hubMarketHead">
          <span>所持金 <b>${money}</b></span>
          <span>出品枠 ${mine.length}/${slots}</span>
        </div>
        <div class="hubShopModeSwitch" role="group" aria-label="購入と出品の切り替え">
          <button type="button" data-action="marketMode" data-mode="buy"
            class="${mode==="buy"?"active":""}" aria-pressed="${mode==="buy"}">購入</button>
          <button type="button" data-action="marketMode" data-mode="sell"
            class="${mode==="sell"?"active":""}" aria-pressed="${mode==="sell"}">出品</button>
        </div>
        ${mode==="buy"?buySection:sellSection}
      </div>`;
  }

  function handleAction(action){
    const type=String(action?.dataset?.action||"");
    if(!type.startsWith("market"))return false;
    if(type==="marketMode"){
      mode=action.dataset.mode==="sell"?"sell":"buy";
      window.EFRHub?.render?.();
    }else if(type==="marketCategory"){
      category=String(action.dataset.category||"all");
      window.EFRHub?.render?.();
    }else if(type==="marketSort"){
      sortMode=sortMode==="ratio"?"price":"ratio";
      window.EFRHub?.render?.();
    }else if(type==="marketBuy"){
      buyNpcListing(String(action.dataset.listingId||""));
    }else if(type==="marketDetail"){
      const key=String(action.dataset.itemKey||"");
      detailKey=detailKey===key?null:key;
      window.EFRHub?.render?.();
    }else if(type==="marketDraft"){
      const index=Math.floor(Number(action.dataset.stashIndex));
      const target=listableStashItems().find(entry=>entry.index===index);
      if(target){
        draft={
          stashIndex:index,
          price:referencePrice(target.item,today(),marketState())
        };
      }
      window.EFRHub?.render?.();
    }else if(type==="marketPriceStep"){
      if(draft){
        draft.price=Math.max(1,draft.price+Math.floor(Number(action.dataset.step)||0));
      }
      window.EFRHub?.render?.();
    }else if(type==="marketPriceMarket"){
      const target=draft
        ? listableStashItems().find(entry=>entry.index===draft.stashIndex)
        : null;
      if(draft&&target){
        draft.price=referencePrice(target.item,today(),marketState());
      }
      window.EFRHub?.render?.();
    }else if(type==="marketDraftCancel"){
      draft=null;
      window.EFRHub?.render?.();
    }else if(type==="marketList"){
      if(draft)listPlayerItem(draft.stashIndex,draft.price);
    }else if(type==="marketCancel"){
      cancelListing(String(action.dataset.listingId||""));
    }
    return true;
  }

  function handleSearchInput(value,composing){
    // IME変換中は検索も再描画もしない。再描画で入力欄が作り直されると
    // 変換が即確定してしまう（2026-12-20 きりあ報告）。確定後の
    // compositionend / input で改めて呼ばれる。
    if(composing)return;
    const next=String(value||"");
    // compositionend と直後の input で同じ値が二度来る環境がある。
    // 同じ検索語なら再描画を繰り返さない（入力欄を作り直さない）。
    if(next===query)return;
    query=next;
    window.EFRHub?.render?.();
    // Restore focus to the search box after re-render.
    const input=document.querySelector("[data-market-search]");
    if(input){
      input.focus({preventScroll:true});
      const end=input.value.length;
      try{input.setSelectionRange(end,end)}catch(error){}
    }
  }

  window.EFRMarket={
    render,
    handleAction,
    handleSearchInput,
    onDayAdvance,
    reconcile,
    npcListings,
    buyNpcListing,
    listPlayerItem,
    cancelListing,
    referencePrice,
    listingSlots,
    _test:{
      hash,hash01,bandFor,baseMultiplier,feeRate,listingFee,
      sellProbability,pressureDelta,addPressure,pressureOf,
      itemKey,rarityOf,marketState,today,listableStashItems
    }
  };
})();
