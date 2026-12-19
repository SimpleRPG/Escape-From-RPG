// 遺物システム（設計書§21.2柱2、2026-12-19きりあ指示）。
// 装備枠・汚染区域配置・遺物工房（浄化/再抽選/強化）の意味チェック。
import {readFileSync,existsSync} from "node:fs";
const read=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
let pass=0,fail=0;
const check=(name,ok)=>{ok?pass++:fail++;console.log((ok?"PASS ":"FAIL ")+name);};

// --- 実装をサンドボックスで実行する ---
const save={
  base:{facilities:{relicWorkshop:3}},
  stash:[],
  equipment:{relic:null}
};
let facilityLv=3;
const consumed=[];
globalThis.window={
  EFRGame:{
    save,
    persist(){},
    logMessage(){}
  },
  EFRBaseCore:{
    facilityLevel:()=>facilityLv,
    materialCount:name=>name==="毒性核"?1:0,
    consumeMaterials(cost){consumed.push(cost);return true;}
  },
  EFRItemIcons:{markup:()=>"icon"}
};
eval(read("efr_relic.js"));
const R=globalThis.window.EFRRelic;
check("relic module loads",Boolean(R));

// 生成: 汚染状態・1x1・効果あり
const seeded=(()=>{let s=42;return()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648;};})();
const relic=R.makeRelic("toxic",0.9,seeded);
check("relic kind and footprint",
  relic.kind==="relic"&&relic.gridW===1&&relic.gridH===1&&relic.weight>0);
check("relic starts contaminated",
  relic.purified===false&&relic.contaminated===true);
check("relic effect exists",Boolean(R.EFFECTS[relic.effect.type]));

// レアリティ: 濃度が高いほど上位が出やすい。Legendaryは中心でも低率。
const avgRarity=c=>{
  let s=12345;const rng=()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648;};
  let sum=0,legendary=0;const n=4000;
  for(let i=0;i<n;i++){const r=R.rollRarity(c,rng);sum+=r;if(r===5)legendary++;}
  return {avg:sum/n,legendary:legendary/n};
};
const low=avgRarity(0),high=avgRarity(1);
check("concentration raises rarity",high.avg>low.avg+0.5);
check("legendary stays rare at center",high.legendary<0.04);

// 未浄化は半分＋副作用、浄化後は本来の効果
const guard={...R.makeRelic("toxic",0,()=>0),effect:{type:"guard",value:10}};
save.equipment.relic=guard;
let fx=R.equippedEffects();
check("unpurified effect halved with side effect",
  Math.abs(fx.damageTakenMultiplier-(0.95*1.03))<1e-9);
guard.purified=true;guard.contaminated=false;
fx=R.equippedEffects();
check("purified effect full",Math.abs(fx.damageTakenMultiplier-0.9)<1e-9);
save.equipment.relic=null;

// 浄化: スロット=施設Lv（最大3）、時間で進み倉庫へ戻る
facilityLv=1;
check("purify slots follow facility level",R.purifySlots()===1);
const dirty=R.makeRelic("energy",0.5,seeded);
const dirty2=R.makeRelic("energy",0.5,seeded);
save.stash.push(dirty,dirty2);
check("start purify",R.startPurify(dirty.id)===true);
check("purify slot cap",R.startPurify(dirty2.id)===false);
R.advance(R.PURIFY_HOURS-1);
check("purify not done early",
  !save.stash.some(item=>item.id===dirty.id&&item.purified));
R.advance(1);
const purified=save.stash.find(item=>item.id===dirty.id);
check("purify completes by time",Boolean(purified?.purified));
facilityLv=3;
check("purify slots cap at 3",R.purifySlots()===3);

// 再抽選: 3つ消費して1つ、Lv2未満では不可
facilityLv=1;
const spares=[0,1,2].map(()=>R.makeRelic("biological",0.5,seeded));
save.stash.push(...spares);
check("reroll locked below Lv2",R.reroll(spares.map(i=>i.id),seeded)===null);
facilityLv=2;
const before=save.stash.length;
const rerolled=R.reroll(spares.map(i=>i.id),seeded);
check("reroll consumes 3 makes 1",
  Boolean(rerolled)&&save.stash.length===before-2&&
  rerolled.kind==="relic");

// 強化: 余った遺物素材と核素材、Lv3必須、上限あり
facilityLv=2;
const target=R.makeRelic("toxic",0.5,seeded);
const material=R.makeRelic("toxic",0.5,seeded);
save.stash.push(target,material);
check("enhance locked below Lv3",R.enhance(target.id,material.id)===false);
facilityLv=3;
check("enhance with spare relic",
  R.enhance(target.id,material.id)===true&&target.enhance===1&&
  !save.stash.some(item=>item.id===material.id));
check("enhance with core",
  R.enhance(target.id,"毒性核")===true&&target.enhance===2&&
  consumed.length===1);
target.enhance=R.MAX_ENHANCE;
check("enhance cap",R.enhance(target.id,"毒性核")===false);

// 未浄化表示: 効果不明でレア度だけ分かる（名前も伏せる）
const hidden={...R.makeRelic("toxic",0,()=>0),
  name:"毒性守りの遺物",rarity:4,effect:{type:"guard",value:8}};
const hiddenLabel=R.effectLabel(hidden);
check("unpurified display name hides effect name",
  R.displayName(hidden)==="汚染した遺物");
check("unpurified label shows rarity and unknown only",
  hiddenLabel.includes("エピック")&&hiddenLabel.includes("効果不明")&&
  !hiddenLabel.includes("被ダメージ")&&!hiddenLabel.includes("8"));
check("unpurified description hides effect",
  hidden.description.includes("効果不明"));
save.stash.push(hidden);
facilityLv=3;
const workshopHtml=R.render();
check("workshop render hides unpurified effect",
  workshopHtml.includes("汚染した遺物")&&
  workshopHtml.includes("効果不明")&&
  !workshopHtml.includes("毒性守りの遺物"));
save.stash.splice(save.stash.indexOf(hidden),1);
hidden.purified=true;hidden.contaminated=false;
check("purified display reveals name and effect",
  R.displayName(hidden)==="毒性守りの遺物"&&
  R.effectLabel(hidden).includes("被ダメージ")&&
  R.effectLabel(hidden).includes("エピック"));

// --- 配線の静的チェック ---
const game=read("game.js");
const loadout=read("efr_loadout.js");
const hub=read("efr_hub.js");
const garden=read("efr_garden.js");
const base=read("efr_base_integration.js");
const contamination=read("efr_contamination.js");
const index=read("index.html");
check("equipment slot relic in default save",game.includes("relic:null"));
check("equipmentSlotForItem relic",
  game.includes('if(item.kind==="relic")return "relic";'));
check("relic icon branch",game.includes('item?.kind==="relic"'));
check("relic icon asset exists",
  existsSync(new URL("../assets/items/svg/icon/relic.svg",import.meta.url)));
check("facility icon asset exists",
  existsSync(new URL(
    "../assets/items/svg/icon/fac_relicWorkshop.svg",import.meta.url)));
check("loadout relic slot",loadout.includes('["relic","遺物"]'));
check("hub relic tab",hub.includes('relicWorkshop:"relic"')&&
  hub.includes("EFRRelic?.render"));
check("garden clock advances purification",
  garden.includes("EFRRelic?.advance"));
check("facility definition with core costs",
  base.includes("FACILITIES.relicWorkshop")&&
  base.includes('"毒性核":1')&&base.includes('"エネルギー核":1')&&
  base.includes('"変異核":1'));
check("contamination spawns relic caches",
  contamination.includes("setupRelicCaches")&&
  contamination.includes("EFRRelic.makeRelic"));
check("index loads relic module",index.includes("efr_relic.js"));
check("inventory name hides unpurified relic",
  game.includes("汚染した遺物 / ")&&game.includes("効果不明（未浄化）"));
const loadoutSrc=read("efr_loadout.js");
check("loadout name and detail hide unpurified relic",
  loadoutSrc.includes("EFRRelic?.displayName")&&
  loadoutSrc.includes("EFRRelic?.effectLabel"));
check("hub and market names hide unpurified relic",
  hub.includes("EFRRelic?.displayName")&&
  read("efr_market.js").includes("EFRRelic?.displayName"));

console.log(`${pass}/${pass+fail}`);
process.exit(fail?1:0);
