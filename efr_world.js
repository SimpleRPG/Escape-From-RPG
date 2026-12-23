// efr_world.js — ワールド生成・ナビゲーション（game.js より分割）。
// 読み込み順: index.html で game.js より前に読むこと。
// 理由: game.js の window.EFRGame は読み込み時にこれらの関数への参照を掴むため。
// このファイルはトップレベルで何も実行しない（関数・データ定義のみ）。
// 関数本体から参照する game.js 側の共有変数（world / player / save / WORLD_W 等）は
// 呼び出し時（全スクリプト読み込み後）に解決される。

// --- playerInTrench（game.js より移動） ---
function playerInTrench(){
  if(!world||!Array.isArray(world.trenches))return false;
  return world.trenches.some(t=>
    player.x>t.x && player.x<t.x+t.w &&
    player.y>t.y && player.y<t.y+t.h
  );
}

// 指定地点を含む茂み。茂みは通れる地形のまま（blocked()には
// 入れない）で、中にいる間だけ敵から見つかりにくくなる。
// 効き方の数値は efr_stealth.js の bush* 規則が正本。
function bushAt(x,y){
  if(!world||!Array.isArray(world.bushes))return null;
  return world.bushes.find(b=>{
    const dx=x-b.x, dy=y-b.y;
    return dx*dx+dy*dy<b.r*b.r;
  })||null;
}

function playerInBush(){
  return !!bushAt(player.x,player.y);
}

// 地形による移動速度倍率。橋の上は通常速度、川・池の中は0.6倍、
// 茂み0.8倍、ぬかるみ0.7倍。川・池は通れる（blocked()には入れない）。
// 複数の地形が重なる場合は最も遅い倍率を使う。
function terrainSlowMultiplierAt(x,y){
  if(!world)return 1;
  for(const b of (world.bridges||[])){
    if(x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h)return 1;
  }
  let mult=1;
  for(const r of (world.rivers||[])){
    if(x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h)mult=Math.min(mult,.6);
  }
  for(const p of (world.ponds||[])){
    const dx=x-p.x, dy=y-p.y;
    if(dx*dx+dy*dy<p.r*p.r)mult=Math.min(mult,.6);
  }
  if(bushAt(x,y))mult=Math.min(mult,.8);
  for(const m of (world.mud||[])){
    const dx=x-m.x, dy=y-m.y;
    if(dx*dx+dy*dy<m.r*m.r)mult=Math.min(mult,.7);
  }
  return mult;
}

// 濡れ地形（川・池・ぬかるみ）。橋の上は濡れない。
function wetTerrainAt(x,y){
  if(!world)return false;
  for(const b of (world.bridges||[])){
    if(x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h)return false;
  }
  for(const r of (world.rivers||[])){
    if(x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h)return true;
  }
  for(const p of (world.ponds||[])){
    const dx=x-p.x, dy=y-p.y;
    if(dx*dx+dy*dy<p.r*p.r)return true;
  }
  for(const m of (world.mud||[])){
    const dx=x-m.x, dy=y-m.y;
    if(dx*dx+dy*dy<m.r*m.r)return true;
  }
  return false;
}

// --- generateInteriorWalls / generateWorld（game.js より移動） ---
// 建物内を仕切り壁で割って部屋を作る。小建物2部屋、中建物2〜3部屋、
// 大建物3〜4部屋。壁にはドア用の56pxの隙間を空ける。
// 戻り値 {walls, rooms}。rooms は壁で区切られた各部屋の矩形。
// rng は最初の仕切りと目標部屋数にだけ使い、2回目以降の仕切りは
// extraRng を使う（建物配置の乱数列をできるだけ変えないため）。
function generateInteriorWalls(x,y,w,h,rng,extraRng){
  const innerX=x+15, innerY=y+15, innerW=w-30, innerH=h-30;
  const inner={x:innerX,y:innerY,w:innerW,h:innerH};
  if(innerW<110||innerH<80)return {walls:[],rooms:[inner]};
  const sizeClass=w>=300?"large":w>=200?"mid":"small";
  const pick=(extraRng||rng);
  const target=sizeClass==="large"
    ?3+Math.floor(pick()*2)
    :sizeClass==="mid"
      ?2+Math.floor(pick()*2)
      :2;
  const T=8, GAP=56;
  const walls=[];
  const rooms=[];
  const seg=(sx,sy,sw,sh)=>{ if(sw>4&&sh>4)walls.push({x:sx,y:sy,w:sw,h:sh}); };
  // 割れる最小サイズ（これより小さい矩形はそのまま1部屋）。
  const canSplit=(rc)=>rc.w>=110&&rc.h>=80;
  // need: この部分木で作る部屋数。割った子がさらに割れる場合だけ
  // need を振り分け、割れない子は1部屋として確定する。
  const split=(rect,need,depth)=>{
    if(need<=1||!canSplit(rect)){ rooms.push(rect); return; }
    const r=depth===0?rng:(extraRng||rng);
    let a,b;
    if(r()<.5){
      // 縦壁で左右に割る
      const wx=Math.round(rect.x+rect.w*(.38+r()*.24));
      const gapY=rect.y+10+Math.floor(r()*Math.max(10,rect.h-GAP-20));
      seg(wx,rect.y,T,gapY-rect.y);
      seg(wx,gapY+GAP,T,rect.y+rect.h-(gapY+GAP));
      a={x:rect.x,y:rect.y,w:wx-rect.x,h:rect.h};
      b={x:wx+T,y:rect.y,w:rect.x+rect.w-(wx+T),h:rect.h};
    }else{
      // 横壁で上下に割る
      const wy=Math.round(rect.y+rect.h*(.38+r()*.24));
      const gapX=rect.x+10+Math.floor(r()*Math.max(10,rect.w-GAP-20));
      seg(rect.x,wy,gapX-rect.x,T);
      seg(gapX+GAP,wy,rect.x+rect.w-(gapX+GAP),T);
      a={x:rect.x,y:rect.y,w:rect.w,h:wy-rect.y};
      b={x:rect.x,y:wy+T,w:rect.w,h:rect.y+rect.h-(wy+T)};
    }
    const aCan=canSplit(a), bCan=canSplit(b);
    let aNeed,bNeed;
    if(aCan&&bCan){
      aNeed=1+Math.floor(r()*(need-1));
      bNeed=need-aNeed;
    }else if(aCan){
      aNeed=need-1; bNeed=1;
    }else if(bCan){
      aNeed=1; bNeed=need-1;
    }else{
      aNeed=1; bNeed=1;
    }
    split(a,aNeed,depth+1);
    split(b,bNeed,depth+1);
  };
  split(inner,target,0);
  return {walls,rooms:rooms.length?rooms:[inner]};
}

// エリア分け（2列×3行）。種類の配置と境界はseedでシャッフルする
// （§21.2順序4）。建物名・色はエリアで決める。エリア名は画面に出さない。
const AREA_KINDS=["住宅街","工場","商店街","研究","公園","畑"];
const AREA_BUILDING_NAMES={
  "住宅街":["民家","住宅","店舗","診療所"],
  "工場":["工場","倉庫","整備室","格納庫"],
  "商店街":["店舗","事務所","民家","管理棟"],
  "研究":["研究棟","施設","診療所","管理棟"],
  "公園":["施設","民家","住宅","診療所"],
  "畑":["倉庫","民家","施設","住宅"]
};
const BUILDING_COLORS={
  "倉庫":"#554d45","民家":"#5a5146","事務所":"#4c5058","整備室":"#4d5054",
  "施設":"#55504a","工場":"#514b46","研究棟":"#4d5358","店舗":"#5a5048",
  "住宅":"#554c49","格納庫":"#4b5052","診療所":"#55514d","管理棟":"#4e5048"
};

function generateWorld(seedOverride){
  const seed=Number.isFinite(seedOverride)
    ? seedOverride>>>0
    : randomSeed();
  const rng=mulberry32(seed);

  // エリア・地形用の派生乱数。建物・木・障害物・塹壕の乱数列は
  // 変えないため、既存の配置は同じseedで同じままになる。
  const areaRng=mulberry32((seed ^ 0xA11CE5)>>>0);
  const wallRng=mulberry32((seed ^ 0x1A11)>>>0);

  // 出現位置と脱出口は出撃ごとにSeed由来の乱数で決める。出現は左右どちらか
  // の辺、脱出口は反対の辺。建物・木の配置はこの位置を避けるため、生成の
  // 最初に決める。建物配置の乱数列を変えないよう、専用の派生乱数を使う。
  const placeRng=mulberry32((seed ^ 0x5eed5eed)>>>0);
  const spawnOnWest=placeRng()<0.5;
  RAID_START_POSITION.x=spawnOnWest?60:WORLD_W-60;
  RAID_START_POSITION.y=90+Math.floor(placeRng()*(WORLD_H-180));
  exit.x=spawnOnWest?WORLD_W-70:35;
  exit.y=72+Math.floor(placeRng()*(WORLD_H-214));
  exit.w=35;
  exit.h=70;

  const walls=[
    {x:0,y:0,w:WORLD_W,h:18},
    {x:0,y:WORLD_H-18,w:WORLD_W,h:18},
    {x:0,y:0,w:18,h:WORLD_H},
    {x:WORLD_W-18,y:0,w:18,h:WORLD_H}
  ];

  const buildings=[];
  const occupied=[];

  // エリア（2列×3行）。種類はseedでシャッフルし、列・行の境界も
  // 少しずらして大きさに差を付ける。専用派生乱数を使うため、
  // 建物配置そのものの乱数列は変えない。
  const districtRng=mulberry32((seed ^ 0xD15721C7)>>>0);
  const districtKinds=[...AREA_KINDS];
  for(let i=districtKinds.length-1;i>0;i--){
    const j=Math.floor(districtRng()*(i+1));
    [districtKinds[i],districtKinds[j]]=[districtKinds[j],districtKinds[i]];
  }
  const colSplit=WORLD_W*(.42+districtRng()*.16);
  const rowSplit1=WORLD_H*(.28+districtRng()*.10);
  const rowSplit2=WORLD_H*(.62+districtRng()*.10);
  const colBounds=[0,colSplit,WORLD_W];
  const rowBounds=[0,rowSplit1,rowSplit2,WORLD_H];
  const areas=[];
  for(let row=0;row<3;row++){
    for(let col=0;col<2;col++){
      areas.push({
        id:"area-"+(row*2+col),
        kind:districtKinds[row*2+col],
        x:colBounds[col],
        y:rowBounds[row],
        w:colBounds[col+1]-colBounds[col],
        h:rowBounds[row+1]-rowBounds[row]
      });
    }
  }
  const areaKindAt=(x,y)=>{
    const col=x<colSplit?0:1;
    const row=y<rowSplit1?0:y<rowSplit2?1:2;
    return districtKinds[row*2+col];
  };

  const attempts=1500;

  for(let i=0;i<attempts && buildings.length<84;i++){
    const large=rng()<.55;
    const w=large?260+Math.floor(rng()*200):120+Math.floor(rng()*100);
    const h=large?200+Math.floor(rng()*160):95+Math.floor(rng()*80);
    const x=45+Math.floor(rng()*(WORLD_W-w-90));
    const y=35+Math.floor(rng()*(WORLD_H-h-70));

    const r={
      x:x-18,
      y:y-18,
      w:w+36,
      h:h+36
    };

    if(
      pointInRect(RAID_START_POSITION.x,RAID_START_POSITION.y,r) ||
      (
        exit.x<r.x+r.w &&
        exit.x+exit.w>r.x &&
        exit.y<r.y+r.h &&
        exit.y+exit.h>r.y
      ) ||
      occupied.some(o =>
        o.x<r.x+r.w &&
        o.x+o.w>r.x &&
        o.y<r.y+r.h &&
        o.y+o.h>r.y
      )
    ){
      continue;
    }

    const doorSide=rng()>0.5?"bottom":"right";

    let door;

    // 扉は閉じた状態で始まる（2026-12-15 きりあ指示）。開閉は
    // プレイヤーの調べるボタン／敵の経路上の開扉でのみ起き、
    // 自動では開かない・閉まらない。施錠は door.locked/unlocked。
    if(doorSide==="bottom"){
      door={
        x:x+w/2-24,
        y:y+h-8,
        w:48,
        h:24,
        open:false
      };
    }else{
      door={
        x:x+w-8,
        y:y+h/2-24,
        w:24,
        h:48,
        open:false
      };
    }

    const areaKind=areaKindAt(x+w/2,y+h/2);
    const areaNames=AREA_BUILDING_NAMES[areaKind];
    const buildingName=areaNames[buildings.length%areaNames.length];
    const interior=generateInteriorWalls(x,y,w,h,rng,wallRng);

    buildings.push({
      id:i,
      name:buildingName,
      area:areaKind,
      x,y,w,h,
      door,
      color:BUILDING_COLORS[buildingName],
      interiorWalls:interior.walls,
      rooms:interior.rooms
    });

    occupied.push(r);
  }

  assignLockedBuildings(buildings,rng);

  // 建物・開始地点・脱出口を避けて、伐採できる木を配置する。
  const trees=[];
  const exitRect={
    x:exit.x-24,
    y:exit.y-24,
    w:exit.w+48,
    h:exit.h+48
  };
  for(let attempt=0;attempt<600 && trees.length<100;attempt++){
    const x=42+Math.floor(rng()*(WORLD_W-84));
    const y=42+Math.floor(rng()*(WORLD_H-84));
    const r={x:x-16,y:y-16,w:32,h:32};
    const overlaps=(a,b)=>
      a.x<b.x+b.w && a.x+a.w>b.x &&
      a.y<b.y+b.h && a.y+a.h>b.y;

    if(
      Math.hypot(x-RAID_START_POSITION.x,y-RAID_START_POSITION.y)<110 ||
      overlaps(r,exitRect) ||
      occupied.some(o=>overlaps(r,o)) ||
      trees.some(t=>Math.hypot(x-t.x,y-t.y)<46)
    ){
      continue;
    }
    trees.push({id:"tree-"+trees.length,x,y,r:14,cut:false});
  }

  // 障害物：岩や残骸。移動と弾・視線を遮る（木と同じ扱い）
  const obstacles=[];
  const rectsOverlap=(a,b)=>a.x<b.x+b.w && a.x+a.w>b.x && a.y<b.y+b.h && a.y+a.h>b.y;
  for(let attempt=0;attempt<400 && obstacles.length<60;attempt++){
    const x=42+Math.floor(rng()*(WORLD_W-84));
    const y=42+Math.floor(rng()*(WORLD_H-84));
    const r=12+Math.floor(rng()*9);
    const box={x:x-r-6,y:y-r-6,w:(r+6)*2,h:(r+6)*2};
    if(
      Math.hypot(x-RAID_START_POSITION.x,y-RAID_START_POSITION.y)<110 ||
      rectsOverlap(box,exitRect) ||
      occupied.some(o=>rectsOverlap(box,o)) ||
      trees.some(t=>Math.hypot(x-t.x,y-t.y)<52) ||
      obstacles.some(o=>Math.hypot(x-o.x,y-o.y)<64)
    ){
      continue;
    }
    obstacles.push({x,y,r});
  }

  // 塹壕：地面の溝。中に入ると敵から見つかりにくい
  const trenches=[];
  for(let attempt=0;attempt<160 && trenches.length<7;attempt++){
    const vertical=rng()<.35;
    const w=vertical?26:130+Math.floor(rng()*110);
    const h=vertical?130+Math.floor(rng()*110):26;
    const x=50+Math.floor(rng()*(WORLD_W-w-100));
    const y=50+Math.floor(rng()*(WORLD_H-h-100));
    const box={x:x-14,y:y-14,w:w+28,h:h+28};
    if(
      rectsOverlap(box,{x:RAID_START_POSITION.x-90,y:RAID_START_POSITION.y-90,w:180,h:180}) ||
      rectsOverlap(box,exitRect) ||
      occupied.some(o=>rectsOverlap(box,o)) ||
      trenches.some(t=>rectsOverlap(box,{x:t.x-14,y:t.y-14,w:t.w+28,h:t.h+28}))
    ){
      continue;
    }
    trenches.push({x,y,w,h});
  }

  // ---- 新地形（エリア乱数で生成。既存の配置の乱数列には触れない） ----
  // 道 1〜2本（縦・横を組み合わせる）
  const roads=[];
  const roadCount=1+Math.floor(areaRng()*2);
  if(areaRng()<.5){
    roads.push({x:0,y:60+Math.floor(areaRng()*(WORLD_H-166)),w:WORLD_W,h:46});
  }else{
    roads.push({x:60+Math.floor(areaRng()*(WORLD_W-166)),y:0,w:46,h:WORLD_H});
  }
  if(roadCount>1){
    if(roads[0].h===46){
      roads.push({x:60+Math.floor(areaRng()*(WORLD_W-166)),y:0,w:46,h:WORLD_H});
    }else{
      roads.push({x:0,y:60+Math.floor(areaRng()*(WORLD_H-166)),w:WORLD_W,h:46});
    }
  }
  // 中央広場 1つ（建物を避けて置く）
  let plaza={x:WORLD_W/2-70,y:WORLD_H/2-50,w:140,h:100};
  for(let tries=0;tries<20;tries++){
    const px=60+Math.floor(areaRng()*(WORLD_W-200));
    const py=60+Math.floor(areaRng()*(WORLD_H-160));
    const box={x:px-10,y:py-10,w:160,h:120};
    if(occupied.some(o=>rectsOverlap(box,o)))continue;
    plaza={x:px,y:py,w:140,h:100};
    break;
  }
  // 川 1本（帯状）＋橋 1〜2本
  const riverVertical=areaRng()<.5;
  const river=riverVertical
    ?{x:60+Math.floor(areaRng()*(WORLD_W-160)),y:0,w:40+Math.floor(areaRng()*21),h:WORLD_H}
    :{x:0,y:60+Math.floor(areaRng()*(WORLD_H-160)),w:WORLD_W,h:40+Math.floor(areaRng()*21)};
  const bridges=[];
  const bridgeCount=1+Math.floor(areaRng()*2);
  for(let b=0;b<bridgeCount;b++){
    if(riverVertical){
      bridges.push({x:river.x-12,y:60+Math.floor(areaRng()*(WORLD_H-180)),w:river.w+24,h:64});
    }else{
      bridges.push({x:60+Math.floor(areaRng()*(WORLD_W-180)),y:river.y-12,w:64,h:river.h+24});
    }
  }
  // 池 0〜1個
  const ponds=[];
  if(areaRng()<.6){
    for(let tries=0;tries<10;tries++){
      const px=70+Math.floor(areaRng()*(WORLD_W-140));
      const py=70+Math.floor(areaRng()*(WORLD_H-140));
      if(occupied.some(o=>px>o.x-40&&px<o.x+o.w+40&&py>o.y-40&&py<o.y+o.h+40))continue;
      ponds.push({x:px,y:py,r:30+Math.floor(areaRng()*21)});
      break;
    }
  }
  // 茂み 8〜14個・ぬかるみ 3〜5個（円形の減速地形。茂みは中に入ると
  // 見つかりにくい隠れ場所。建物・開始地点・脱出口を避ける）
  const scatterCircles=(count,rMin,rSpan)=>{
    const out=[];
    for(let i=0;i<count;i++){
      for(let tries=0;tries<12;tries++){
        const px=50+Math.floor(areaRng()*(WORLD_W-100));
        const py=50+Math.floor(areaRng()*(WORLD_H-100));
        if(Math.hypot(px-RAID_START_POSITION.x,py-RAID_START_POSITION.y)<110)continue;
        if(px>exit.x-50&&px<exit.x+exit.w+50&&py>exit.y-50&&py<exit.y+exit.h+50)continue;
        if(occupied.some(o=>px>o.x-16&&px<o.x+o.w+16&&py>o.y-16&&py<o.y+o.h+16))continue;
        out.push({x:px,y:py,r:rMin+Math.floor(areaRng()*rSpan)});
        break;
      }
    }
    return out;
  };
  const bushes=scatterCircles(8+Math.floor(areaRng()*7),18,13);
  const mud=scatterCircles(3+Math.floor(areaRng()*3),22,15);
  // 扉前の空間。フェンス・低遮蔽が扉の正面を塞ぐと、扉前に
  // 立てない・引っかかる形になる（2026-12-20 きりあ報告）。
  // 扉から外向き80・左右30の範囲には障害物を置かない。
  const doorApproach=buildings.map(b=>{
    const d=b.door;
    return d.w>=d.h
      ? {x:d.x-30,y:d.y,w:d.w+60,h:80}
      : {x:d.x,y:d.y-30,w:80,h:d.h+60};
  });
  const blocksDoorApproach=box=>
    doorApproach.some(a=>rectsOverlap(box,a));
  // フェンス 2〜4本（通り抜け不可。blocked() で判定）
  const fences=[];
  const fenceCount=2+Math.floor(areaRng()*3);
  for(let i=0;i<fenceCount;i++){
    for(let tries=0;tries<12;tries++){
      const horizontal=areaRng()<.5;
      const len=80+Math.floor(areaRng()*81);
      const fx=60+Math.floor(areaRng()*(WORLD_W-120));
      const fy=60+Math.floor(areaRng()*(WORLD_H-120));
      const fence=horizontal?{x:fx,y:fy,w:len,h:6}:{x:fx,y:fy,w:6,h:len};
      if(Math.hypot(fx-RAID_START_POSITION.x,fy-RAID_START_POSITION.y)<120)continue;
      if(rectsOverlap(fence,{x:exit.x-30,y:exit.y-30,w:exit.w+60,h:exit.h+60}))continue;
      if(occupied.some(o=>rectsOverlap(fence,o)))continue;
      if(blocksDoorApproach(fence))continue;
      fences.push(fence);
      break;
    }
  }
  // 木立 1〜2か所（20〜30本ずつ密集）
  const groveCount=1+Math.floor(areaRng()*2);
  for(let g=0;g<groveCount;g++){
    const gx=70+Math.floor(areaRng()*(WORLD_W-140));
    const gy=70+Math.floor(areaRng()*(WORLD_H-140));
    const groveTrees=20+Math.floor(areaRng()*11);
    for(let t=0;t<groveTrees;t++){
      for(let tries=0;tries<40;tries++){
        const tx=gx+(areaRng()*2-1)*90;
        const ty=gy+(areaRng()*2-1)*70;
        if(tx<42||tx>WORLD_W-42||ty<42||ty>WORLD_H-42)continue;
        if(Math.hypot(tx-RAID_START_POSITION.x,ty-RAID_START_POSITION.y)<110)continue;
        if(occupied.some(o=>tx>o.x-16&&tx<o.x+o.w+16&&ty>o.y-16&&ty<o.y+o.h+16))continue;
        if(trees.some(e=>Math.hypot(tx-e.x,ty-e.y)<46))continue;
        trees.push({id:"tree-"+trees.length,x:Math.floor(tx),y:Math.floor(ty),r:14,cut:false});
        break;
      }
    }
  }
  // ランドマーク 1〜2個（見た目のみ。通り抜け可）
  const LANDMARK_KINDS=["bigTree","fountain","ruins","stationSign","clockTower"];
  const landmarks=[];
  const landmarkCount=1+Math.floor(areaRng()*2);
  for(let l=0;l<landmarkCount;l++){
    for(let tries=0;tries<12;tries++){
      const lx=70+Math.floor(areaRng()*(WORLD_W-140));
      const ly=70+Math.floor(areaRng()*(WORLD_H-140));
      if(Math.hypot(lx-RAID_START_POSITION.x,ly-RAID_START_POSITION.y)<120)continue;
      if(occupied.some(o=>lx>o.x-30&&lx<o.x+o.w+30&&ly>o.y-30&&ly<o.y+o.h+30))continue;
      landmarks.push({kind:LANDMARK_KINDS[Math.floor(areaRng()*LANDMARK_KINDS.length)],x:lx,y:ly});
      break;
    }
  }

  // 低遮蔽（土嚢・木箱・塀）: 開けた場所での撃ち合い用に、
  // 道・広場・建物の近くへ寄せて置く（2026-12-19きりあ指摘）。
  // 移動・弾・視線を遮る。遮蔽状態（§21.4）は後続で付ける。
  const covers=[];
  const coverClusterCount=26+Math.floor(areaRng()*11);
  for(let i=0;i<coverClusterCount;i++){
    for(let tries=0;tries<16;tries++){
      let cx,cy;
      const anchor=areaRng();
      if(anchor<.45&&roads.length){
        const road=roads[Math.floor(areaRng()*roads.length)];
        if(road.w>road.h){cx=60+areaRng()*(WORLD_W-120);cy=road.y+(areaRng()<.5?-46:road.h+28);}
        else{cx=road.x+(areaRng()<.5?-46:road.w+28);cy=60+areaRng()*(WORLD_H-120);}
      }else if(anchor<.65){
        cx=plaza.x-70+areaRng()*(plaza.w+140);
        cy=plaza.y-60+areaRng()*(plaza.h+120);
      }else if(buildings.length){
        const b=buildings[Math.floor(areaRng()*buildings.length)];
        cx=b.x-70+areaRng()*(b.w+140);
        cy=b.y-60+areaRng()*(b.h+120);
      }else{
        cx=70+areaRng()*(WORLD_W-140);
        cy=70+areaRng()*(WORLD_H-140);
      }
      if(cx<60||cx>WORLD_W-60||cy<60||cy>WORLD_H-60)continue;
      if(Math.hypot(cx-RAID_START_POSITION.x,cy-RAID_START_POSITION.y)<150)continue;
      if(cx>exit.x-80&&cx<exit.x+exit.w+80&&cy>exit.y-80&&cy<exit.y+exit.h+80)continue;
      const kindRoll=areaRng();
      const kind=kindRoll<.5?"sandbag":kindRoll<.8?"crate":"wall";
      const horizontal=areaRng()<.5;
      const segCount=kind==="crate"?1+Math.floor(areaRng()*3):1+Math.floor(areaRng()*2);
      const segs=[];
      let ok=true;
      for(let k=0;k<segCount;k++){
        let w,h,x,y;
        if(kind==="crate"){w=36;h=36;x=cx+(horizontal?k*38:0);y=cy+(horizontal?0:k*38);}
        else if(kind==="sandbag"){w=horizontal?68:20;h=horizontal?20:68;x=cx+(horizontal?k*70:0);y=cy+(horizontal?0:k*70);}
        else{w=horizontal?86:16;h=horizontal?16:86;x=cx+(horizontal?k*88:0);y=cy+(horizontal?0:k*88);}
        const box={x,y,w,h};
        if(occupied.some(o=>rectsOverlap(box,o)))ok=false;
        if(blocksDoorApproach(box))ok=false;
        if(covers.some(c=>rectsOverlap(box,c)))ok=false;
        segs.push({kind,x,y,w,h});
      }
      if(!ok)continue;
      covers.push(...segs);
      break;
    }
  }

  return {
    seed,
    walls,
    buildings,
    trees,
    wildPlants: generateWildPlants(rng, buildings, trees, RAID_START_POSITION, exit),
    obstacles,
    trenches,
    areas,
    areaKindAt,
    roads,
    plaza,
    rivers:[river],
    bridges,
    ponds,
    bushes,
    mud,
    fences,
    covers,
    landmarks,
    start:{x:RAID_START_POSITION.x,y:RAID_START_POSITION.y},
    exit:{x:exit.x,y:exit.y,w:exit.w,h:exit.h}
  };
}

// --- WILD_PLANT_SPECIES / generateWildPlants / wildPlantProduceItem（game.js より移動） ---
// ===== 野生植物（レイドマップの採取オブジェクト） =====
// 採取物は拠点の作物データに紐づく（交配の親・種製造機と共通の流れ）。
// 野生専用の2種は作物表に無く、採取物はその場で組み立てる。採取した
// 収穫物には wildOrigin（原種）フラグが付き、交配で突然変異率が上がる。
const WILD_PLANT_SPECIES=[
  {id:"wildCarrot",name:"野生ニンジン",produceName:"ニンジン",seedName:"ニンジンの種",color:"#e8873a"},
  {id:"wildStrawberry",name:"野生イチゴ",produceName:"イチゴ",seedName:"イチゴの種",color:"#e34a5e"},
  {id:"wildGrape",name:"山ブドウ",produceName:"ブドウ",seedName:"ブドウの種",color:"#8a5fb0"},
  {id:"wildNegi",name:"野生ネギ",produceName:"ネギ",seedName:"ネギの種",color:"#7fae4c"},
  {id:"wildPumpkin",name:"野生カボチャ",produceName:"カボチャ",seedName:"カボチャの種",color:"#e8a33a"},
  // 野生専用の季節はここで決める。山菜は春〜初夏に採れるため春・夏、
  // キノコは秋。作物に紐づく種の季節は作物表（EFRGarden）側が正。
  {id:"wildGreens",name:"山菜",produceName:"山菜",seedName:null,color:"#4c8a3f",wildOnly:true,seasons:["春","夏"]},
  {id:"wildMushroom",name:"キノコ",produceName:"キノコ",seedName:null,color:"#c9553e",wildOnly:true,seasons:["秋"]}
];

// その種が出る季節。野生専用は種定義の seasons、作物に紐づく種は
// 作物表の seasons を正とする。
function wildPlantSeasons(species){
  if(!species)return [];
  if(Array.isArray(species.seasons))return species.seasons;
  const crop=Object.values(window.EFRGarden?.cropCatalog||{})
    .find(entry=>entry.harvestName===species.produceName);
  return crop?[...crop.seasons]:[];
}

function wildPlantSpecies(id){
  return WILD_PLANT_SPECIES.find(species=>species.id===id)||null;
}

function rollWildPlantQuality(){
  const roll=Math.random();
  if(roll<.60)return "normal";
  if(roll<.88)return "silver";
  return "gold";
}

function generateWildPlants(rand,buildings,trees,start,exit){
  const plants=[];
  // 探索に出るのは季節の物だけ。拠点カレンダーの現在季節で種を絞る
  // （季節が取れない・該当種が無い場合は全種にフォールバック）。
  const season=window.EFRGarden?.calendar?.()?.season||null;
  const seasonalPool=WILD_PLANT_SPECIES.filter(species=>
    !season||wildPlantSeasons(species).includes(season)
  );
  const pool=seasonalPool.length?seasonalPool:WILD_PLANT_SPECIES;
  const count=14+Math.floor(rand()*7);
  let guard=0;
  while(plants.length<count&&guard++<count*60){
    const x=70+rand()*(WORLD_W-140);
    const y=70+rand()*(WORLD_H-140);
    if(Math.hypot(x-start.x,y-start.y)<110)continue;
    if(Math.hypot(x-exit.x,y-exit.y)<110)continue;
    if(buildings.some(b=>
      x>b.x-26&&x<b.x+b.w+26&&y>b.y-26&&y<b.y+b.h+26
    ))continue;
    if(trees.some(t=>Math.hypot(x-t.x,y-t.y)<30))continue;
    if(plants.some(p=>Math.hypot(x-p.x,y-p.y)<70))continue;
    const species=pool[
      Math.floor(rand()*pool.length)
    ];
    plants.push({
      id:"wildplant-"+(plants.length+1),
      speciesId:species.id,
      x,
      y,
      r:12,
      quality:rollWildPlantQuality(),
      gathered:false
    });
  }
  return plants;
}

function wildPlantProduceItem(species){
  if(!species)return null;
  if(species.wildOnly){
    if(species.id==="wildGreens"){
      return {name:"山菜",kind:"heal",value:12,foodRestore:18,waterRestore:0,weight:.2,slots:1,gridW:1,gridH:1,farmBaseValue:20};
    }
    return {name:"キノコ",kind:"heal",value:10,foodRestore:12,waterRestore:0,weight:.2,slots:1,gridW:1,gridH:1,farmBaseValue:25};
  }
  const crop=Object.values(window.EFRGarden?.cropCatalog||{})
    .find(entry=>entry.harvestName===species.produceName);
  if(!crop)return null;
  return {...crop.harvestItem};
}

// --- buildEnemyNavigationGrid / refreshNavigationGridRect / getEnemyNavigationGrid / findEnemyNavigationPath（game.js より移動） ---
function buildEnemyNavigationGrid(){
  const cellSize=10;
  const cols=Math.ceil(WORLD_W/cellSize);
  const rows=Math.ceil(WORLD_H/cellSize);
  const walkable=new Uint8Array(cols*rows);

  for(let row=0;row<rows;row++){
    const y=(row+.5)*cellSize;

    for(let col=0;col<cols;col++){
      const x=(col+.5)*cellSize;

      // ナビでは未施錠の閉扉を通れる扱いにする（敵が扉前で開けて
      // 通る。moveEnemyToward の開扉処理が実体）。施錠扉は従来どおり壁。
      if(!blocked({x,y,r:15,navDoor:true})){
        walkable[row*cols+col]=1;
      }
    }
  }

  return {
    cellSize,
    cols,
    rows,
    walkable,
    version:Number(world?.navigationVersion)||0
  };
}

/*
 * 探索中の小さな地形変化（解錠・伐採・バリケード設置）用に、変化した
 * 矩形の周辺セルだけを再計算する差分更新。全体再構築
 * （buildEnemyNavigationGrid）はセル数×障害物数ぶん blocked() を
 * 呼ぶため非常に重く、探索中の操作のたびに画面が固まっていた。
 * 再計算には本構築と同じ blocked({x,y,r:15}) を使うので結果は一致する。
 * 呼び出し側は事前に world.navigationVersion を進めておくこと。
 * バージョンもここで同期するため、敵の経路は次回再計算時に新しい
 * グリッドを参照する（全体再構築は走らない）。
 */
function refreshNavigationGridRect(x,y,w,h,margin=30){
  const grid=world?.navigationGrid;

  if(
    !grid ||
    !grid.walkable ||
    grid.cellSize!==10 ||
    grid.walkable.length!==grid.cols*grid.rows
  ){
    if(world)world.navigationGrid=buildEnemyNavigationGrid();
    return;
  }

  const cellSize=grid.cellSize;
  const minCol=Math.max(0,Math.floor((x-margin)/cellSize));
  const maxCol=Math.min(grid.cols-1,Math.floor((x+w+margin)/cellSize));
  const minRow=Math.max(0,Math.floor((y-margin)/cellSize));
  const maxRow=Math.min(grid.rows-1,Math.floor((y+h+margin)/cellSize));

  for(let row=minRow;row<=maxRow;row++){
    const cy=(row+.5)*cellSize;

    for(let col=minCol;col<=maxCol;col++){
      const cx=(col+.5)*cellSize;

      grid.walkable[row*grid.cols+col]=blocked({x:cx,y:cy,r:15,navDoor:true})?0:1;
    }
  }

  grid.version=Number(world.navigationVersion)||0;
}

function getEnemyNavigationGrid(){
  if(!world)return null;

  const version=Number(world.navigationVersion)||0;

  if(
    world.navigationGrid &&
    world.navigationGrid.version===version
  ){
    return world.navigationGrid;
  }

  world.navigationGrid=buildEnemyNavigationGrid();
  return world.navigationGrid;
}

function findEnemyNavigationPath(grid,startX,startY,targetX,targetY){
  if(!grid)return null;

  function cellAt(x,y){
    const size=grid.cellSize;
    const centerCol=Math.max(
      0,
      Math.min(grid.cols-1,Math.floor(x/size))
    );
    const centerRow=Math.max(
      0,
      Math.min(grid.rows-1,Math.floor(y/size))
    );

    for(let radius=0;radius<=12;radius++){
      let best=-1;
      let bestDistance=Infinity;
      const minCol=Math.max(0,centerCol-radius);
      const maxCol=Math.min(grid.cols-1,centerCol+radius);
      const minRow=Math.max(0,centerRow-radius);
      const maxRow=Math.min(grid.rows-1,centerRow+radius);

      for(let row=minRow;row<=maxRow;row++){
        for(let col=minCol;col<=maxCol;col++){
          if(
            radius>0 &&
            Math.max(
              Math.abs(col-centerCol),
              Math.abs(row-centerRow)
            )!==radius
          ){
            continue;
          }

          const index=row*grid.cols+col;
          if(!grid.walkable[index])continue;

          const px=(col+.5)*size;
          const py=(row+.5)*size;
          const distance=(px-x)**2+(py-y)**2;

          if(distance<bestDistance){
            bestDistance=distance;
            best=index;
          }
        }
      }

      if(best>=0)return best;
    }

    return -1;
  }

  function heuristic(index,goal){
    const dx=Math.abs(index%grid.cols-goal%grid.cols);
    const dy=Math.abs(
      Math.floor(index/grid.cols)-Math.floor(goal/grid.cols)
    );

    return Math.max(dx,dy)+
      (Math.SQRT2-1)*Math.min(dx,dy);
  }

  const start=cellAt(startX,startY);
  const goal=cellAt(targetX,targetY);

  if(start<0 || goal<0)return null;
  if(start===goal)return [start];

  const size=grid.walkable.length;
  // バッファ再利用: 敵135体が0.8秒ごとに経路を引き直すため、
  // 毎回14万セルの配列を確保するとGCと初期化がfpsを食う。
  // 触れたセルだけ次回冒頭で戻す。
  let buf=grid._astarBuf;
  if(!buf || buf.size!==size){
    buf=grid._astarBuf={
      size,
      previous:new Int32Array(size).fill(-1),
      scores:new Float32Array(size).fill(Infinity),
      closed:new Uint8Array(size),
      touched:[],
      heapNodes:[],
      heapPriorities:[]
    };
  }
  for(const n of buf.touched){
    buf.previous[n]=-1;
    buf.scores[n]=Infinity;
    buf.closed[n]=0;
  }
  buf.touched.length=0;
  buf.heapNodes.length=0;
  buf.heapPriorities.length=0;
  const previous=buf.previous;
  const scores=buf.scores;
  const closed=buf.closed;
  const heapNodes=buf.heapNodes;
  const heapPriorities=buf.heapPriorities;

  function push(node,priority){
    let index=heapNodes.length;
    heapNodes.push(node);
    heapPriorities.push(priority);

    while(index>0){
      const parent=(index-1)>>1;
      if(heapPriorities[parent]<=priority)break;

      heapNodes[index]=heapNodes[parent];
      heapPriorities[index]=heapPriorities[parent];
      index=parent;
    }

    heapNodes[index]=node;
    heapPriorities[index]=priority;
  }

  function pop(){
    if(!heapNodes.length)return null;

    const result={
      node:heapNodes[0],
      priority:heapPriorities[0]
    };
    const lastNode=heapNodes.pop();
    const lastPriority=heapPriorities.pop();

    if(heapNodes.length){
      let index=0;

      while(true){
        const left=index*2+1;
        const right=left+1;

        if(left>=heapNodes.length)break;

        let child=left;
        if(
          right<heapNodes.length &&
          heapPriorities[right]<heapPriorities[left]
        ){
          child=right;
        }

        if(heapPriorities[child]>=lastPriority)break;

        heapNodes[index]=heapNodes[child];
        heapPriorities[index]=heapPriorities[child];
        index=child;
      }

      heapNodes[index]=lastNode;
      heapPriorities[index]=lastPriority;
    }

    return result;
  }

  scores[start]=0;
  buf.touched.push(start);
  push(start,heuristic(start,goal));

  const directions=[
    [-1,0,1],
    [1,0,1],
    [0,-1,1],
    [0,1,1],
    [-1,-1,Math.SQRT2],
    [1,-1,Math.SQRT2],
    [-1,1,Math.SQRT2],
    [1,1,Math.SQRT2]
  ];

  while(heapNodes.length){
    const entry=pop();
    const current=entry.node;
    const expected=scores[current]+heuristic(current,goal);

    if(entry.priority>expected+.001)continue;
    if(closed[current])continue;

    if(current===goal){
      const path=[];
      let node=goal;

      for(let count=0;node>=0 && count<=size;count++){
        path.push(node);
        if(node===start)break;
        node=previous[node];
      }

      if(path[path.length-1]!==start)return null;
      path.reverse();
      return path;
    }

    closed[current]=1;

    const col=current%grid.cols;
    const row=Math.floor(current/grid.cols);

    for(const [dx,dy,cost] of directions){
      const nextCol=col+dx;
      const nextRow=row+dy;

      if(
        nextCol<0 ||
        nextCol>=grid.cols ||
        nextRow<0 ||
        nextRow>=grid.rows
      ){
        continue;
      }

      const next=nextRow*grid.cols+nextCol;
      if(!grid.walkable[next] || closed[next])continue;

      if(dx!==0 && dy!==0){
        const sideA=row*grid.cols+nextCol;
        const sideB=nextRow*grid.cols+col;

        if(!grid.walkable[sideA] || !grid.walkable[sideB]){
          continue;
        }
      }

      const nextScore=scores[current]+cost;
      if(nextScore>=scores[next])continue;

      if(scores[next]===Infinity)buf.touched.push(next);
      previous[next]=current;
      scores[next]=nextScore;
      push(next,nextScore+heuristic(next,goal));
    }
  }

  return null;
}

// 釣りができる水辺（川・池）の近くかどうか。水辺から40px以内で釣り可。
/* 釣りができる水場の種類：川か池か。釣れる魚の表を切り替えるのに使う。 */
function fishingWaterKind(x,y){
  const w=world;
  if(!w)return null;
  const d=40;
  for(const r of (w.rivers||[])){
    if(x>=r.x-d&&x<=r.x+r.w+d&&y>=r.y-d&&y<=r.y+r.h+d)return "river";
  }
  for(const p of (w.ponds||[])){
    const pr=(Number(p.r)||30)+d;
    if((x-p.x)*(x-p.x)+(y-p.y)*(y-p.y)<=pr*pr)return "pond";
  }
  return null;
}
function nearFishingWater(x,y){
  return fishingWaterKind(x,y)!==null;
}
