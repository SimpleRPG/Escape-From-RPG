#!/usr/bin/env node
// FOV darkness smoke (2026-12-18, Kiria): Duckov-style darkening
// outside field of view. Near circle + LOS cone stay bright.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const game = readFileSync(join(ROOT, "game.js"), "utf8");
let pass = 0, fail = 0;
const check = (n, ok) => { ok ? (pass++, console.log("PASS", n)) : (fail++, console.log("FAIL", n)); };
check("drawFovDarkness defined", /function drawFovDarkness\(\)/.test(game));
check("darkness before aim presentation", game.indexOf("drawFovDarkness();") < game.indexOf("EFR combat presentation"));
check("union outline single subpath (no circle/cone overlap darkening)",
  /ctx\.arc\(player\.x,player\.y,layer\.near,end,start,false\)/.test(game) &&
  !/ctx\.arc\(player\.x,player\.y,layer\.near,0,Math\.PI\*2\);\s*\n\s*ctx\.moveTo\(player\.x,player\.y\);/.test(game) &&
  /fill\("evenodd"\)/.test(game));
check("ray distance lifted to near radius", /Math\.max\(layer\.near,Math\.min\(ray\.d,layer\.range\)\)/.test(game));
check("LOS blocked rays", /blocked\(\{x:player\.x\+Math\.cos\(a\)\*t/.test(game));
check("two soft layers", /alpha:\.24/.test(game) && /alpha:\.40/.test(game));
console.log(`fov_darkness: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
