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
check("called in draw before world restore", /drawFovDarkness\(\);\s*\n\s*ctx\.restore\(\);/.test(game));
check("near circle + cone cut out evenodd", /ctx\.arc\(player\.x,player\.y,layer\.near/.test(game) && /fill\("evenodd"\)/.test(game));
check("LOS blocked rays", /blocked\(\{x:player\.x\+Math\.cos\(a\)\*t/.test(game));
check("two soft layers", /alpha:\.24/.test(game) && /alpha:\.40/.test(game));
console.log(`fov_darkness: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
