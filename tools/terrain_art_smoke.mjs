#!/usr/bin/env node
// Terrain pixel-art smoke: bush / mud sprites and wiring.
// 2026-12-13 きりあ「EFRの茂みもちゃんとしたドットにして欲しいな」
// 「あと茶色の丸があるのは何？」(茶色の丸=ぬかるみ/減速地形) への対応。
// 見た目だけの変更で、判定・移動・検知の数値は不変であることを固定する。
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

const sprites = [
  "assets/map/svg/terrain/bush_0.svg",
  "assets/map/svg/terrain/bush_1.svg",
  "assets/map/svg/terrain/bush_2.svg",
  "assets/map/svg/terrain/mud_0.svg",
  "assets/map/svg/terrain/mud_1.svg",
];
for (const f of sprites) {
  check(`${f} exists`, existsSync(join(ROOT, f)));
  const svg = existsSync(join(ROOT, f)) ? read(f) : "";
  check(`${f} is crisp pixel svg`,
    svg.includes('shape-rendering="crispEdges"') &&
    (svg.match(/<rect /g) || []).length >= 40);
  // 木と同じ緑パレット / ぬかるみは茶系で、互いに見分けが付く
  if (f.includes("bush")) {
    check(`${f} uses tree greens`,
      svg.includes("#22301f") && svg.includes("#356743"));
  } else {
    check(`${f} uses wet browns`,
      svg.includes("#5d4a33") && !svg.includes("#356743"));
  }
}

const art = read("efr_map_art.js");
const game = read("game.js");
const index = read("index.html");
check("map art exports drawBush/drawBushAt/drawMud",
  /drawBush,\s*\n\s*drawBushAt,\s*\n\s*drawMud,/.test(art));
check("map art preloads bush and mud sprites",
  art.includes("...BUSH, ...MUD"));
check("sprite size derives from gameplay radius only",
  art.includes("Math.round((r * 2) / DOT)"));
check("game draws bush sprite with circle fallback",
  game.includes("window.EFRMapArt?.drawBush(ctx,b)"));
check("game draws mud sprite with circle fallback",
  game.includes("window.EFRMapArt?.drawMud(ctx,m)"));
check("concealment overlays bush sprite, label kept",
  game.includes("drawBushAt(ctx,player.x,player.y+7,18,.85)") &&
  game.includes("茂み・隠密"));
check("occupied bush outline kept",
  game.includes("bushAt(player.x,player.y)===b") &&
  game.includes("rgba(190,235,160,.9)"));
const versionAtLeast=(file,date,n)=>{
  const m=index.match(new RegExp(file.replace(".","\\.")+"\\?v=(\\d{8})-(\\d+)"));
  return Boolean(m)&&(m[1]>date||(m[1]===date&&Number(m[2])>=n));
};
check("cache versions bumped",
  versionAtLeast("efr_map_art.js","20261213",1) &&
  versionAtLeast("game.js","20261213",3));

// 判定・数値は不変 (見た目だけ)
const stealth = read("efr_stealth.js");
const world = read("efr_world.js");
check("stealth numbers unchanged",
  stealth.includes("BUSH_VISION_RANGE_MULTIPLIER=.75") &&
  stealth.includes("BUSH_DETECTION_GAIN_MULTIPLIER=.3") &&
  stealth.includes("BUSH_CLOSE_DISTANCE=48") &&
  stealth.includes("BUSH_FULL_CONCEAL_DISTANCE=96"));
check("bush/mud generation unchanged",
  world.includes("scatterCircles(8+Math.floor(areaRng()*7),18,13)") &&
  world.includes("scatterCircles(3+Math.floor(areaRng()*3),22,15)"));
check("movement multipliers unchanged",
  world.includes("if(bushAt(x,y))mult=Math.min(mult,.8)"));

console.log(`terrain_art_smoke: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
