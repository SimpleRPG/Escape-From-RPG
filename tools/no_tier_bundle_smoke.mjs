#!/usr/bin/env node
// tier制を入れずにできる束（2026-12-20）のスモーク:
// 適性覚醒 / 地区シャッフル / 警備警告 / 怪我・餌箱・世話オブジェクト /
// 遺物の通常通貨売却出口。帯状・環状・巣・封鎖は既存スモークが覆う。
import { readFileSync } from "node:fs";
import vm from "node:vm";

let pass=0, fail=0;
const check=(name,cond,detail="")=>{
  if(cond){pass++;console.log("PASS",name);}
  else{fail++;console.log("FAIL",name,detail);}
};
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const petSrc=read("efr_pet_work.js");
const worldSrc=read("efr_world.js");

function makePetWorld({command=1,animals=[],stash=[],objects=[],cores={}}={}){
  const save={base:{facilities:{}},animals,stash,currency:0};
  const window={
    EFRGame:{save,persist(){},logMessage(){}},
    EFRPet:{PET_TYPES:{ox:{name:"牛"},monkey:{name:"猿"},hound:{name:"猟犬"}},
      equippedAnimals:()=>[]},
    EFRBaseCore:{
      facilityLevel:k=>k==="command"?command:0,
      addStashItem:item=>{stash.push(item);return true;},
      addCurrency:n=>{save.currency+=n;},
      advanceCrafting:()=>true,
      materialCount:name=>cores[name]||0,
      consumeMaterials:cost=>{
        for(const [name,count] of Object.entries(cost)){
          if((cores[name]||0)<count)return false;
        }
        for(const [name,count] of Object.entries(cost))cores[name]-=count;
        return true;
      }
    },
    EFRGarden:{timeOfDay:()=>10,
      ensureBase:()=>({objects,completedExpeditions:0})},
    EFRHub:{render(){}}
  };
  vm.runInNewContext(petSrc,{window,console,Math});
  return {window,save,stash,cores,work:window.EFRPetWork};
}
const pet=(id,type)=>({id,type,hp:100,maxHp:100});

// 覚醒: 10仕事すべてに核が割り当たり、生産は変異核
{
  const {work}=makePetWorld();
  check("awaken groups cover all 10 jobs",
    work.JOB_KEYS.every(j=>work.awakenCore(j)));
  check("produce awakens with mutant core",
    work.awakenCore("produce")==="変異核");
  check("fire/heal/guard toxic, process/shop/carry energy",
    ["fire","heal","guard"].every(j=>work.awakenCore(j)==="毒性核")&&
    ["process","shop","carry"].every(j=>work.awakenCore(j)==="エネルギー核"));
}
// 覚醒: 核1個で適性なし仕事がLv1になり固定できる。重複・核不足は消費しない
{
  const animals=[pet("a","hound")]; // 猟犬: 運搬・警備のみ
  const cores={"毒性核":1};
  const {work,save}=makePetWorld({animals,cores});
  check("hound has no fire aptitude before awaken",
    !work.aptitude(animals[0],"fire"));
  check("awaken consumes one toxic core",
    work.awaken("a","fire")===true&&cores["毒性核"]===0);
  check("awakened job is Lv1 and assignable",
    work.jobLevel(animals[0],"fire")===1&&work.assign("a","fire")===true);
  check("re-awaken does not consume",
    work.awaken("a","fire")===false);
  check("awaken without core fails",
    work.awaken("a","heal")===false&&!work.aptitude(animals[0],"heal"));
  check("awakened state persists in save",
    save.base.petWork.awakened.a.fire===true);
}
// 警備ポイント: 20点で警告1回分を消費できる
{
  const {work,save}=makePetWorld();
  save.base.petWork={guardPoints:45};
  check("guard warning charges floor(points/20)",
    work.guardWarningCharges()===2);
  check("consume guard warning deducts 20",
    work.consumeGuardWarning()===true&&save.base.petWork.guardPoints===25);
  save.base.petWork.guardPoints=19;
  check("guard warning not consumable below cost",
    work.consumeGuardWarning()===false&&save.base.petWork.guardPoints===19);
}
// 怪我: 低世話状態で働き続けると怪我して働けなくなる（死なない）
{
  const animals=[pet("a","monkey")];
  const {work,save}=makePetWorld({animals});
  work.assign("a","fire");
  save.base.petWork.care={a:{hunger:19,mood:19,rest:19,strain:0,injuredHours:0}};
  work.advance(8);
  const c=work.care("a");
  check("overwork in low care causes injury",c.injuredHours>0,
    JSON.stringify(c));
  const hours=work.jobHours("a","fire");
  work.advance(4);
  check("injured pet does not work and survives",
    work.jobHours("a","fire")===hours&&animals[0].hp===100);
}
// 餌箱: 空腹ペットが倉庫の食料を自動で食べる。バフ食は温存する
{
  const animals=[pet("a","ox")];
  const stash=[
    {name:"特製定食",kind:"heal",foodRestore:65,foodBuff:{name:"x"},amount:1},
    {name:"焼きニンジン",kind:"heal",foodRestore:35,amount:1}
  ];
  const {work,save}=makePetWorld({animals,stash,
    objects:[{type:"pet_feeder",x:0,y:0}]});
  save.base.petWork={care:{a:{hunger:20,mood:50,rest:50}}};
  work.advance(1);
  check("feeder auto-feeds hungry pet",work.care("a").hunger>20,
    String(work.care("a").hunger));
  check("feeder keeps buff food, eats plain food first",
    stash.length===1&&stash[0].name==="特製定食");
}
// 世話オブジェクト: ベッド・風呂・遊び場で休養回復が速くなる
{
  const animals=[pet("a","ox")];
  const objects=[{type:"bed",x:0,y:0},{type:"pet_bath",x:1,y:0},
    {type:"pet_play",x:2,y:0}];
  const {work,save}=makePetWorld({animals,objects});
  save.base.petWork={care:{a:{hunger:80,mood:10,rest:10,injuredHours:10}}};
  work.advance(1);
  const c=work.care("a");
  check("care objects speed rest and mood recovery",
    c.rest>=17&&c.mood>=16,JSON.stringify(c));
  check("injury heals over time while resting",c.injuredHours===9);
}

// 地区シャッフル: 種類は6種の並べ替え、配置と境界がseedで変わる
{
  const sandbox={
    console,Math,window:{},
    WORLD_W:4988,WORLD_H:2806,
    RAID_START_POSITION:{x:0,y:0},exit:{x:0,y:0,w:35,h:70},
    randomSeed:()=>1,
    pointInRect:(x,y,r)=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h,
    assignLockedBuildings:()=>{},
    mulberry32:seed=>{
      let a=seed>>>0;
      return ()=>{
        a|=0;a=a+0x6D2B79F5|0;
        let t=Math.imul(a^a>>>15,1|a);
        t=t+Math.imul(t^t>>>7,61|t)^t;
        return ((t^t>>>14)>>>0)/4294967296;
      };
    }
  };
  vm.runInNewContext(worldSrc,sandbox);
  const layouts=new Set(); let shuffled=0, boundariesVary=false;
  const fixed="住宅街,工場,商店街,研究,公園,畑";
  for(let seed=1;seed<=20;seed++){
    const w=sandbox.generateWorld(seed*7919);
    const kinds=w.areas.map(a=>a.kind);
    if(seed===1){
      check("district kinds are a permutation of six",
        [...kinds].sort().join(",")===fixed.split(",").sort().join(","));
      const areaSum=w.areas.reduce((sum,a)=>sum+a.w*a.h,0);
      check("district areas tile the world",
        Math.abs(areaSum-4988*2806)<1,String(areaSum));
      check("building area matches district at its center",
        w.buildings.every(b=>b.area===w.areaKindAt(b.x+b.w/2,b.y+b.h/2)));
    }
    layouts.add(kinds.join(","));
    if(kinds.join(",")!==fixed)shuffled++;
    if(w.areas.some(a=>Math.abs(a.w-4988/2)>1))boundariesVary=true;
  }
  check("district layout shuffles by seed",layouts.size>=5&&shuffled>=10,
    `layouts=${layouts.size} shuffled=${shuffled}/20`);
  check("district boundaries vary by seed",boundariesVary);
}

// 配線・数値の静的チェック
const game=read("game.js"),hub=read("efr_hub.js"),garden=read("efr_garden.js");
const base=read("efr_base_integration.js"),design=read("EFR_GAME_DESIGN.md");
const index=read("index.html");
check("hub wires petWorkAwaken action",
  hub.includes('type==="petWorkAwaken"')&&hub.includes("EFRPetWork?.awaken"));
check("garden has feeder/bath/play objects",
  garden.includes("pet_feeder:{")&&garden.includes("pet_bath:{")&&
  garden.includes("pet_play:{"));
check("exit ambush consumes guard warning",
  game.includes("consumeGuardWarning")&&game.includes("警備の知らせ"));
check("relic normal-currency sale value table",
  base.includes('kind==="relic"')&&
  base.includes("[0,1000,2500,6000,15000,35000]")&&
  base.includes("item.purified===true?1:.5"));
check("design doc records awakening group for produce",
  design.includes("生産")&&design.includes("変異核"));
check("cache versions present for changed modules",
  /efr_pet_work\.js\?v=/.test(index)&&/efr_world\.js\?v=/.test(index));

console.log(`no_tier_bundle_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
