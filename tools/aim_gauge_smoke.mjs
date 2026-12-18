#!/usr/bin/env node
// Aim gauge smoke (2026-12-18, Kiria): 照準線を少し長く（76→108）、
// リロード/魔法詠唱の進捗を照準点の円形ゲージで出す（ダッコフ参考）。
// game.js の照準点と expansion のチャージリング中心が同じ距離で
// あること、reloadRatio/castRatio が公開され未進行時は null を
// 返す形であることを固定する。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const game = read("game.js"), expansion = read("efr_expansion.js"), magic = read("efr_magic.js");
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};
check("aim distance is 108 in game.js",
  /player\.facingX \* 108/.test(game) && /player\.facingY \* 108/.test(game));
check("charge ring centre matches aim distance 108",
  /p\.facingX\*108/.test(expansion) && /p\.facingY\*108/.test(expansion));
check("no stale 76 aim distance remains",
  !/facing[XY] ?\* ?76/.test(game) && !/facing[XY]\*76/.test(expansion));
check("circular gauge drawn at aim point from reload/cast ratio",
  /reloadRatio/.test(game) && /castRatio/.test(game) && /ringR=16/.test(game));
check("reloadRatio exported, null when not reloading",
  /window\.EFRCombat\.reloadRatio=reloadRatio/.test(expansion) &&
  /if\(!C\.reloadState\)return null/.test(expansion));
check("castRatio exported, null when not casting",
  /castRatio,/.test(magic) && /if\(!p\?\.casting\)return null/.test(magic));
check("cast start/duration recorded for gauge",
  /p\._castStartedAt=started/.test(magic) && /p\._castDurationMs=duration/.test(magic));
console.log(`aim_gauge: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
