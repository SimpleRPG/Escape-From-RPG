#!/usr/bin/env node
// Aim/camera quantization fix (2026-12-18, Kiria): facing smoothed in
// update loop, camera lead smoothed, radial stick deadzone, FOV rays shared.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const game = readFileSync(join(ROOT, "game.js"), "utf8");
let pass=0,fail=0; const check=(n,ok)=>{ok?(pass++,console.log("PASS",n)):(fail++,console.log("FAIL",n));};
check("efrSetAim sets target only", /efrAimTarget\.active=true/.test(game) && !/function efrSetAim[\s\S]{0,200}player\.facingX =/.test(game));
check("smoothing called in update", /efrSmoothFacing\(dt\);/.test(game));
check("shortest-arc smoothing", /while\(diff>Math\.PI\)/.test(game));
check("camera lead smoothed", /cameraLead\+=\(leadTarget-cameraLead\)/.test(game));
check("radial deadzone", /Math\.hypot\(dx,dy\)<\.08/.test(game));
check("FOV rays computed once seg56", /seg=56, rays=\[\]/.test(game));
console.log(`aim_smoothing: ${pass} pass, ${fail} fail`); process.exit(fail?1:0);
