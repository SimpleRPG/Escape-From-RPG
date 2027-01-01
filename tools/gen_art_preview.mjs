#!/usr/bin/env node
// 絵の確認画面（art_preview.html）を生成する。スマホ縦持ち・タッチだけで
// キャラ4方向／村人／建物／ペットを切り替えて見られる。絵を足したら再実行。
import { readdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const list = (dir) => existsSync(join(ROOT, dir))
  ? readdirSync(join(ROOT, dir)).filter(f => f.endsWith(".svg")).sort() : [];
const DIRS = ["down", "left", "right", "up"];
function group(dir) {
  const files = list(dir), bases = new Map();
  for (const f of files) {
    const m = f.match(/^(.*)_(down|left|right|up)\.svg$/);
    if (m) { if (!bases.has(m[1])) bases.set(m[1], {}); bases.get(m[1])[m[2]] = `${dir}/${f}`; }
    else if (!bases.has(f.replace(/\.svg$/, ""))) bases.set(f.replace(/\.svg$/, ""), { down: `${dir}/${f}` });
  }
  return [...bases.entries()].map(([name, dirs]) => ({ name, dirs }));
}
const LABEL = { player: "主人公", farmer: "農夫", merchant: "商人",
  enemy_raider: "敵・襲撃者", enemy_rifle: "敵・銃兵", enemy_scout: "敵・偵察", enemy_sniper: "敵・狙撃" };
const data = {
  "キャラ": group("assets/char/svg").filter(e => !["farmer", "merchant"].includes(e.name)),
  "村人": group("assets/char/svg").filter(e => ["farmer", "merchant"].includes(e.name)),
  "建物": group("assets/map/svg/building/props"),
  "ペット": group("assets/pets/svg"),
};
for (const tab of Object.values(data)) for (const e of tab) e.label = LABEL[e.name] || e.name;
const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>EFR 絵の確認</title>
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;font-family:sans-serif;background:#2e3b2a;color:#f4f1e4}
header{padding:10px 12px 4px;font-size:18px;font-weight:700}
#tabs{display:flex;gap:6px;padding:8px;position:sticky;top:0;background:#2e3b2a;z-index:2}
#tabs button,.ctl button{flex:1;min-height:52px;font-size:16px;border:2px solid #8fae7c;border-radius:12px;background:#42563a;color:#fff}
#tabs button.on,.ctl button.on{background:#d9b45c;color:#2b2113;border-color:#d9b45c}
#stage{margin:4px 8px;border-radius:14px;min-height:300px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:14px}
#stage.grass{background:#7fae62}#stage.dirt{background:#a9825a}#stage.night{background:#232a3d}
#big{image-rendering:pixelated}
#all{display:none;gap:6px;flex-wrap:wrap;justify-content:center}
#all figure{margin:0;text-align:center;font-size:13px;font-weight:700;text-shadow:0 1px 2px #0008}
#all img{width:min(20vw,120px);image-rendering:pixelated;display:block}
#name{font-size:17px;font-weight:700;text-shadow:0 1px 2px #0008}
.ctl{display:flex;gap:6px;padding:6px 8px}
#grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:8px 8px 28px}
#grid button{min-height:84px;border:2px solid #5c7350;border-radius:12px;background:#3a4c33;color:#fff;font-size:12px;padding:6px 2px}
#grid button.on{border-color:#d9b45c;background:#54492a}
#grid img{width:44px;height:44px;object-fit:contain;image-rendering:pixelated;display:block;margin:0 auto 4px}
a.back{display:block;margin:0 8px 24px;padding:14px;text-align:center;border-radius:12px;background:#42563a;color:#fff;text-decoration:none;font-size:16px}
</style></head><body>
<header>絵の確認（タッチで切り替え）</header>
<nav id="tabs"></nav>
<section id="stage" class="grass"><div id="name"></div><img id="big" alt=""><div id="all"></div></section>
<div class="ctl" id="dirCtl"></div>
<div class="ctl">
<button id="prevBtn">◀ 前へ</button><button id="nextBtn">次へ ▶</button>
</div>
<div class="ctl">
<button id="bgBtn">背景：草</button><button id="sizeBtn">大きさ：拡大</button><button id="allBtn">4方向まとめて</button>
</div>
<main id="grid"></main>
<a class="back" href="index.html">ゲームへ戻る</a>
<script>
const DATA=${JSON.stringify(data)};
const DIRLABEL={down:"前",left:"左",right:"右",up:"後ろ"};
let tab=Object.keys(DATA)[0], cur=null, dir="down", big=true, showAll=false;
const $=id=>document.getElementById(id);
function renderTabs(){$("tabs").innerHTML="";for(const t of Object.keys(DATA)){
  const b=document.createElement("button");b.textContent=t;b.className=t===tab?"on":"";
  b.onclick=()=>{tab=t;cur=DATA[t][0];dir="down";render()};$("tabs").append(b)}}
function renderGrid(){$("grid").innerHTML="";for(const e of DATA[tab]){
  const b=document.createElement("button");b.className=e===cur?"on":"";
  b.innerHTML='<img src="'+(e.dirs.down||Object.values(e.dirs)[0])+'" alt="">'+e.label;
  b.onclick=()=>{cur=e;if(!e.dirs[dir])dir="down";render()};$("grid").append(b)}}
function renderDirs(){$("dirCtl").innerHTML="";for(const d of Object.keys(DIRLABEL)){
  if(!cur.dirs[d])continue;const b=document.createElement("button");
  b.textContent=DIRLABEL[d];b.className=d===dir?"on":"";
  b.onclick=()=>{dir=d;render()};$("dirCtl").append(b)}}
function render(){renderTabs();renderGrid();renderDirs();
  $("name").textContent=cur.label+"（"+DIRLABEL[dir]+"）";
  const img=$("big");img.src=cur.dirs[dir];
  img.style.width=big?"min(62vw,280px)":"64px";img.style.height="auto";
  img.style.display=showAll?"none":"block";
  const all=$("all");all.style.display=showAll?"flex":"none";all.innerHTML="";
  if(showAll)for(const d of Object.keys(DIRLABEL)){if(!cur.dirs[d])continue;
    const fig=document.createElement("figure");
    fig.innerHTML='<img src="'+cur.dirs[d]+'" alt="">'+DIRLABEL[d];all.append(fig)}
  $("allBtn").className=showAll?"on":""}
const BGS=[["grass","草"],["dirt","土"],["night","夜"]];let bg=0;
$("bgBtn").onclick=()=>{bg=(bg+1)%BGS.length;$("stage").className=BGS[bg][0];
  $("bgBtn").textContent="背景："+BGS[bg][1]};
$("sizeBtn").onclick=()=>{big=!big;$("sizeBtn").textContent="大きさ："+(big?"拡大":"実寸寄り");render()};
function step(n){const list=DATA[tab];let i=list.indexOf(cur);
  cur=list[(i+n+list.length)%list.length];if(!cur.dirs[dir])dir="down";render();
  window.scrollTo({top:0,behavior:"smooth"})}
$("prevBtn").onclick=()=>step(-1);
$("nextBtn").onclick=()=>step(1);
$("allBtn").onclick=()=>{showAll=!showAll;render()};
cur=DATA[tab][0];render();
</script></body></html>
`;
writeFileSync(join(ROOT, "art_preview.html"), html);
console.log("art_preview.html", Object.entries(data).map(([k, v]) => `${k}:${v.length}`).join(" "));
