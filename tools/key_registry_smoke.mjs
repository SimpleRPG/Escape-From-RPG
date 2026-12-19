// 鍵登録施設（2026-12-20きりあ指示）: 旧・鍵保管を廃止し、
// 施設Lv最大3・登録枠Lv×2（2/4/6）の鍵登録施設へ置き換え。
import {readFileSync,existsSync} from "node:fs";
const read=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
let pass=0,fail=0;
const check=(name,ok)=>{ok?pass++:fail++;console.log((ok?"PASS ":"FAIL ")+name);};

function makeWorld({level=0,save:extra={}}={}){
  const save={stash:[],registeredKeys:[],...extra};
  let lv=level;
  const world={
    save,
    setLevel(v){lv=v;},
    window:{
      EFRGame:{save,persist(){},logMessage(){},player:{loot:[]}},
      EFRBaseCore:{
        facilityLevel:key=>key==="keyRegistry"?lv:0,
        addStashItem(item){
          save.stash.push(item);
          return true;
        }
      },
      EFRItemOps:{
        placeIntoGrid(items,capacity,item){
          if(items.length>=capacity)return false;
          items.push(item);
          return true;
        }
      },
      EFRItemIcons:{markup:()=>"icon"}
    }
  };
  globalThis.window=world.window;
  eval(read("efr_key_registry.js"));
  world.registry=world.window.EFRKeyRegistry;
  return world;
}
const keyItem=(keyType,usesLeft=3)=>({
  name:keyType,kind:"key",keyType,usesLeft,
  gridW:1,gridH:1,slots:1,weight:0
});

// 枠: Lv×2、最大3
{
  const w=makeWorld({level:0});
  check("unbuilt capacity 0",w.registry.capacity()===0);
  w.setLevel(1);
  check("Lv1 capacity 2",w.registry.capacity()===2);
  w.setLevel(2);
  check("Lv2 capacity 4",w.registry.capacity()===4);
  w.setLevel(3);
  check("Lv3 capacity 6",w.registry.capacity()===6);
  w.setLevel(9);
  check("level capped at 3",w.registry.capacity()===6);
}

// 登録: 施設必須・枠上限・元の配列から抜ける・使用回数維持
{
  const w=makeWorld({level:0});
  const stash=[keyItem("military",2)];
  check("register rejected when unbuilt",
    w.registry.registerItem(stash[0],stash).ok===false &&
    stash.length===1);
  w.setLevel(1);
  check("register ok",
    w.registry.registerItem(stash[0],stash).ok===true &&
    stash.length===0 &&
    w.save.registeredKeys.length===1 &&
    w.save.registeredKeys[0].usesLeft===2);
  const more=[keyItem("factory"),keyItem("storage")];
  check("second register ok",
    w.registry.registerItem(more[0],more).ok===true);
  check("register full at capacity",
    w.registry.registerItem(more[0],more).reason==="full" &&
    more.length===1);
  w.setLevel(2);
  check("level up opens 2 more slots",
    w.registry.registerItem(more[0],more).ok===true &&
    w.registry.capacity()===4);
}

// 解除: 倉庫アイテムに戻る、使用回数維持
{
  const w=makeWorld({level:1});
  const stash=[keyItem("security",1)];
  w.registry.registerItem(stash[0],stash);
  const result=w.registry.unregister(0);
  check("unregister returns key item to stash",
    result.ok===true &&
    w.save.registeredKeys.length===0 &&
    w.save.stash.length===1 &&
    w.save.stash[0].kind==="key" &&
    w.save.stash[0].usesLeft===1);
}

// 施設撤去相当（Lv0）: 登録は残るが有効枠は0
{
  const w=makeWorld({level:2});
  const stash=[keyItem("military"),keyItem("factory")];
  w.registry.registerItem(stash[0],stash);
  w.registry.registerItem(stash[0],stash);
  check("active keys within capacity",
    w.registry.activeKeys().length===2);
  w.setLevel(0);
  check("demolished: registered kept, none active",
    w.save.registeredKeys.length===2 &&
    w.registry.activeKeys().length===0);
  w.setLevel(1);
  check("rebuilt Lv1: first 2 active again",
    w.registry.activeKeys().length===2);
}

// 旧セーブ移行: 枠内は登録、枠外は倉庫、保護はアイテムへ
{
  const w=makeWorld({level:1,save:{
    keys:[
      {keyType:"military",usesLeft:2},
      {keyType:"factory",usesLeft:3},
      {keyType:"storage",usesLeft:1}
    ],
    protectedKeyTypes:["storage"]
  }});
  const summary=w.registry.migrateLegacyKeys();
  check("migration registers within capacity",
    summary.registered===2 &&
    w.save.registeredKeys.length===2 &&
    w.save.registeredKeys[0].usesLeft===2);
  check("migration excess goes to stash, not lost",
    summary.toStash===1 &&
    w.save.stash.length===1 &&
    w.save.stash[0].keyType==="storage" &&
    w.save.stash[0].usesLeft===1);
  check("migration carries sell protection to item",
    w.save.stash[0].sellProtected===true);
  check("legacy fields removed",
    !("keys" in w.save)&&!("protectedKeyTypes" in w.save));
  const again=w.registry.migrateLegacyKeys();
  check("migration idempotent",
    again.registered===0&&again.toStash===0&&
    w.save.registeredKeys.length===2);
}

// 旧セーブ移行: 施設未建設なら全て倉庫へ（失われない）
{
  const w=makeWorld({level:0,save:{
    keys:["military",{keyType:"special",usesLeft:2}]
  }});
  const summary=w.registry.migrateLegacyKeys();
  check("migration without facility keeps keys in stash",
    summary.registered===0&&summary.toStash===2&&
    w.save.stash.length===2);
}

// UI描画: 状態表示（登録数/枠・未登録の鍵・未建設）
{
  const w=makeWorld({level:2});
  w.save.stash.push(keyItem("military"));
  const html=w.registry.render();
  check("render shows level and slots",
    html.includes("鍵登録施設 Lv.2")&&html.includes("0/4"));
  check("render lists unregistered key with register button",
    html.includes("軍用鍵")&&html.includes('data-action="keyRegister"'));
  const w2=makeWorld({level:0});
  check("render unbuilt state",
    w2.registry.render().includes("未建設"));
}

// 配線: 施設定義・建設コスト・タブ・アイコン・旧保管の廃止
{
  const base=read("efr_base_integration.js");
  const hub=read("efr_hub.js");
  const garden=read("efr_garden.js");
  const game=read("game.js");
  const loadout=read("efr_loadout.js");
  const index=read("index.html");
  check("facility defined max3 with build cost",
    base.includes("FACILITIES.keyRegistry={")&&
    base.includes('keyRegistry:Object.freeze({"木材":6'));
  check("hub tab and action dispatch",
    hub.includes('keyRegistry:"keyRegistry"')&&
    hub.includes('tab==="keyRegistry"')&&
    hub.includes('type==="keyRegister"'));
  check("garden panel and icon",
    garden.includes("EFRKeyRegistry?.renderPanel")&&
    garden.includes('keyRegistry:"fac_keyRegistry"')&&
    existsSync(new URL(
      "../assets/items/svg/icon/fac_keyRegistry.svg",import.meta.url)));
  check("script loaded",
    index.includes("efr_key_registry.js?v="));
  check("raid keys come from registered capacity",
    game.includes("save.registeredKeys")&&
    game.includes("EFRKeyRegistry?.capacity"));
  check("old key storage abolished in UI",
    !loadout.includes("鍵保管")&&
    !hub.includes("永続鍵保管")&&
    !game.includes("MAX_PERSISTENT_KEYS"));
  check("registered keys not directly sellable",
    !base.includes('source==="key"')&&
    !hub.includes('source==="key"'));
}

console.log(`key_registry_smoke: ${pass}/${pass+fail} PASS`);
process.exit(fail?1:0);
