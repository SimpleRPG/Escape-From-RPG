// Player melee pattern smoke test (stage 3).
// Usage: node tools/melee_pattern_smoke.mjs
// Loads efr_weapon_class.js in a vm sandbox and checks the pure
// pattern selection / falloff / mitigation helpers, plus single-target
// DPS anchors parsed from the real equipment catalog in game.js.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

const sandbox = { window: {}, module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(read("efr_weapon_class.js"), sandbox);
const WC = sandbox.module.exports;
const patternOf = name => WC.playerMeleePattern({ name, kind: "weapon" });
const select = (name, range, candidates, aim = 0) =>
  WC.selectPlayerMeleeTargets(patternOf(name), { x: 0, y: 0 }, aim, range, candidates);
const at = (deg, dist, r = 12) => ({
  x: Math.cos(deg * Math.PI / 180) * dist,
  y: Math.sin(deg * Math.PI / 180) * dist,
  r
});

// --- every melee weapon maps to a pattern + a special family ---
const game = read("game.js");
const catalogBlock = game.slice(
  game.indexOf("const equipmentCatalog=["),
  game.indexOf("\n];", game.indexOf("const equipmentCatalog=["))
);
const catalog = new Map(
  [...catalogBlock.matchAll(
    /\{name:"([^"]+)",kind:"weapon",damage:([\d.]+),range:([\d.]+),cooldown:([\d.]+)/g
  )].map(m => [m[1], { damage: +m[2], range: +m[3], cooldown: +m[4] }])
);
check(`melee catalog parsed (${catalog.size})`, catalog.size === 57);
const noPattern = [...catalog.keys()].filter(n => !patternOf(n));
const noFamily = [...catalog.keys()].filter(
  n => !WC.weaponClassInfo({ name: n, kind: "weapon" }).family
);
check("all 57 melee weapons have a player pattern", noPattern.length === 0, noPattern.join(","));
check("all 57 melee weapons have a special family", noFamily.length === 0, noFamily.join(","));

// Unregistered melee (stat-estimated class) still gets family + pattern.
const unreg = WC.weaponClassInfo({ name: "未知の槍", kind: "weapon", damage: 30, range: 66, cooldown: .6 });
check("unregistered spear estimates class/family/pattern",
  unreg.class === "spear" && unreg.family === "thrust" &&
  WC.playerMeleePattern({ name: "未知の槍", kind: "weapon", damage: 30, range: 66, cooldown: .6 })?.shape === "line");
const shield = WC.weaponClassInfo({ name: "ガードシールド", kind: "weapon", isShield: true });
check("shield family defaults from class (not blind swing fallback)",
  shield.family === "swing" && patternOf("ガードシールド").shape === "single");

// クラス意味チェック: 代表武器がそのクラスに解決すること
// （spec_coverage の class semantic 面。コメント言及ではなく実測）。
for (const [name, cls] of [
  ["ダガー", "dagger"], ["日本刀", "katana"],
  ["大剣", "greatsword"], ["戦斧", "axe"],
]) check(`${cls} class resolves from representative ${name}`,
  WC.weaponClassInfo({ name, kind: "weapon" }).class === cls);

// --- dagger: single fast swing, strong step-in, single target ---
const dagger = patternOf("ダガー");
check("dagger is single-target with 20px step-in and 0.30 cooldown cap",
  dagger.shape === "single" && dagger.stepIn === 20 && dagger.cooldownCap === .30);
const daggerHits = select("ダガー", 40, [at(0, 30), at(10, 32), at(-10, 34)]);
check("dagger hits only the primary target", daggerHits.length === 1 && daggerHits[0].damageMult === 1);
check("dagger narrow arc rejects 40deg target",
  select("ダガー", 40, [at(40, 30)]).length === 0);
check("dagger cooldown cap applies to 肉切り包丁 (0.34 -> 0.30)",
  Math.min(catalog.get("肉切り包丁").cooldown, patternOf("肉切り包丁").cooldownCap) === .30);

// --- sword/katana fan: 55deg half-angle, 2nd+ at 60% ---
const fanHits = select("ロングソード", 54, [at(0, 40), at(50, 44), at(-50, 46), at(70, 40)]);
check("sword fan hits 3 inside 55deg, rejects 70deg", fanHits.length === 3);
check("sword fan falloff is 1 / 0.6 / 0.6 (flat, not compounding)",
  near(fanHits[0].damageMult, 1) && near(fanHits[1].damageMult, .6) && near(fanHits[2].damageMult, .6));
check("katana fan matches sword shape",
  patternOf("日本刀").shape === "fan" && patternOf("日本刀").halfAngleDeg === 55);

// --- greatsword: 70deg fan, 0.7 falloff, move slow in cooldown ---
const gs = patternOf("大剣");
const gsHits = select("大剣", 56, [at(0, 44), at(68, 46), at(80, 44)]);
check("greatsword fan is 70deg with 0.7 falloff",
  gs.halfAngleDeg === 70 && gsHits.length === 2 && near(gsHits[1].damageMult, .7));
check("greatsword move slow is x0.45 for 70% of cooldown",
  gs.moveSlowMult === .45 && gs.moveSlowFraction === .7);

// --- axe fan between sword and greatsword (chopping path unchanged) ---
check("axe fan is 62deg / 0.6",
  patternOf("戦斧").halfAngleDeg === 62 && patternOf("戦斧").falloff === .6);

// --- spear: line pierces all on the line, 0.85^n falloff ---
const spearHits = select("槍", 70, [
  { x: 30, y: 0, r: 12 }, { x: 55, y: 4, r: 12 },
  { x: 78, y: -6, r: 12 }, { x: 50, y: 40, r: 12 }, { x: -20, y: 0, r: 12 }
]);
check("spear pierces 3 on the line, rejects off-line/behind", spearHits.length === 3);
check("spear pierce falloff is 1 / 0.85 / 0.7225",
  near(spearHits[1].damageMult, .85) && near(spearHits[2].damageMult, .7225));
check("spear primary is the nearest on the line", spearHits[0].target.x === 30);

// --- blunt: front circle + flinch + capped mitigation ignore ---
const blunt = patternOf("戦鎚");
const bluntHits = select("戦鎚", 46, [at(0, 40), at(75, 34), at(180, 20), at(0, 90)]);
check("blunt circle hits front/side, rejects behind and far",
  bluntHits.length === 2 && near(bluntHits[1].damageMult, .6));
check("blunt flinch 0.28s (boss 0.06s)",
  blunt.flinch === .28 && blunt.bossFlinch === .06);
check("blunt mitigation ignore: 50% capped at 8 (boss 4)",
  WC.bluntMitigationIgnore(6, false) === 3 &&
  WC.bluntMitigationIgnore(20, false) === 8 &&
  WC.bluntMitigationIgnore(20, true) === 4 &&
  WC.bluntMitigationIgnore(0, false) === 0);

// --- special: sickle pull, chainsaw ticks, farm tool single ---
const sickle = patternOf("鎌");
check("sickle is pull fan", sickle.shape === "fan" && sickle.pull === 26);
check("sickle pull distance caps and stops at min distance, boss resists",
  WC.sicklePullDistance(sickle, 60, 30, false) === 26 &&
  WC.sicklePullDistance(sickle, 40, 30, false) === 10 &&
  WC.sicklePullDistance(sickle, 28, 30, false) === 0 &&
  near(WC.sicklePullDistance(sickle, 60, 30, true), 6.5));
const saw = patternOf("チェーンソー");
const sawStats = catalog.get("チェーンソー");
check("chainsaw ticks every 0.15s with noise 220",
  saw.tickInterval === .15 && saw.noise === 220);
check("chainsaw tick mult preserves single-target DPS",
  near(WC.chainsawTickMult(saw, sawStats.cooldown), .3) &&
  near(sawStats.damage * WC.chainsawTickMult(saw, sawStats.cooldown) / saw.tickInterval,
       sawStats.damage / sawStats.cooldown));
check("shovel (farm tool) is single-target, not blunt circle",
  patternOf("スコップ").shape === "single" && patternOf("スコップ").name === "farmSingle");

// --- dual wield: each hand keeps its own class pattern ---
check("dual-wield hands resolve patterns independently",
  patternOf("ダガー").shape === "single" &&
  patternOf("ロングソード").shape === "fan" &&
  patternOf("槍").shape === "line");

// --- motion: family / named pattern must not collapse to one swing ---
// Regression guard for 2026-12-12: shovel and axe had different hit
// shapes but the same arc motion, and no script checked the motion side.
const motionOf = name =>
  WC.playerMeleeMotionMode({ name, kind: "weapon" });
const motionReps = {
  "素手": "fist", "ダガー": "dash", "槍": "thrust",
  "ロングソード": "swing", "斧": "spin", "日本刀": "triple",
  "ハンマー": "slam", "大剣": "cleave", "薙刀": "cleave",
  "鎌": "pull", "スコップ": "farmSingle", "チェーンソー": "chainsaw"
};
const wrongMotion = Object.entries(motionReps)
  .filter(([name, mode]) => motionOf(name) !== mode)
  .map(([name, mode]) => `${name}:${motionOf(name)}!=${mode}`);
check("representative weapons resolve to their family motion",
  wrongMotion.length === 0, wrongMotion.join(","));
check("shovel (farmSingle chop) and axe (spin) motions differ",
  motionOf("スコップ") === "farmSingle" && motionOf("斧") === "spin");

// Every catalog weapon: known family, known motion, and the motion
// follows the named pattern first, then the family. A new family
// without a motion decision fails here instead of silently swinging.
const knownFamilies = new Set([
  "dash", "swing", "thrust", "slam", "spin", "triple", "cleave"
]);
const motionProblems = [];
for (const name of catalog.keys()) {
  const info = WC.weaponClassInfo({ name, kind: "weapon" });
  const mode = motionOf(name);
  if (!knownFamilies.has(info.family))
    motionProblems.push(`${name}:unknown family ${info.family}`);
  if (!WC.MELEE_MOTION_MODES.includes(mode))
    motionProblems.push(`${name}:unknown motion ${mode}`);
  const expected =
    ["pull", "farmSingle", "chainsaw"].includes(info.pattern)
      ? info.pattern
      : ["dash", "spin", "triple", "slam", "cleave"].includes(info.family)
        ? info.family
        : info.family === "thrust" || patternOf(name)?.shape === "line"
          ? "thrust"
          : "swing";
  if (mode !== expected)
    motionProblems.push(`${name}:${mode}!=${expected}`);
}
check("all 57 melee weapons map family/pattern to a distinct motion rule",
  motionProblems.length === 0, motionProblems.join(","));

// Trajectory signatures: sample rot/poke over normalized progress and
// require every pair of modes to be visibly apart somewhere. If a mode
// is ever folded back into the plain swing, this fails.
const trajectory = mode =>
  Array.from({ length: 101 }, (_, i) =>
    WC.playerMeleeMotionPose(mode, i / 100, 1, 1));
const trajectories = new Map(
  WC.MELEE_MOTION_MODES.map(mode => [mode, trajectory(mode)])
);
const collapsed = [];
for (let i = 0; i < WC.MELEE_MOTION_MODES.length; i++) {
  for (let j = i + 1; j < WC.MELEE_MOTION_MODES.length; j++) {
    const a = trajectories.get(WC.MELEE_MOTION_MODES[i]);
    const b = trajectories.get(WC.MELEE_MOTION_MODES[j]);
    const apart = Math.max(...a.map((pose, k) =>
      Math.abs(pose.rot - b[k].rot) +
      Math.abs(pose.poke - b[k].poke) / 20));
    if (apart <= .15)
      collapsed.push(
        `${WC.MELEE_MOTION_MODES[i]}~${WC.MELEE_MOTION_MODES[j]}:${apart.toFixed(3)}`);
  }
}
check("every motion mode has a distinct rot/poke trajectory",
  collapsed.length === 0, collapsed.join(","));

const rotRange = mode => {
  const rots = trajectories.get(mode).map(pose => pose.rot);
  return [Math.min(...rots), Math.max(...rots)];
};
const pokeRange = mode => {
  const pokes = trajectories.get(mode).map(pose => pose.poke);
  return [Math.min(...pokes), Math.max(...pokes)];
};
check("spin rotates a full turn",
  rotRange("spin")[1] - rotRange("spin")[0] > Math.PI * 2 - .01);
// Every normal attack is one swing (2026-12-12: 「攻撃は全部1回の
// 攻撃にして」). A single swing turns rot at most twice (windup
// bottom, follow-through top); three back-and-forth swings turned
// it 5+ times. Chainsaw is exempt: its judgment is a held tick
// every 0.15s, so the visual is vibration while held, not swings.
const rotTurns = mode => {
  const rots = trajectories.get(mode).map(pose => pose.rot);
  let turns = 0;
  for (let i = 1; i < rots.length - 1; i++) {
    if ((rots[i] - rots[i - 1]) * (rots[i + 1] - rots[i]) < 0) turns++;
  }
  return turns;
};
const multiSwing = WC.MELEE_MOTION_MODES
  .filter(mode => mode !== "chainsaw" && rotTurns(mode) > 2)
  .map(mode => `${mode}:${rotTurns(mode)}`);
check("every motion mode is a single attack (chainsaw held-tick exempt)",
  multiSwing.length === 0, multiSwing.join(","));
// triple family (katana/machete/tonfa) is one fast slash, distinct
// from swing by timing and shape: shallow short windup, peak
// earlier than swing, forward poke swing does not have.
const peakAt = mode => {
  const rots = trajectories.get(mode).map(pose => pose.rot);
  return rots.indexOf(Math.max(...rots)) / (rots.length - 1);
};
check("triple is one fast slash, not three swings",
  rotTurns("triple") <= 2 &&
  rotRange("triple")[0] < -.7 && rotRange("triple")[0] > -1 &&
  rotRange("triple")[1] > 1);
check("triple peaks earlier and pokes where swing does not",
  peakAt("triple") < peakAt("swing") - .1 &&
  pokeRange("triple")[1] >= 5 && pokeRange("swing")[1] === 0,
  `peak triple=${peakAt("triple")} swing=${peakAt("swing")}`);
check("slam winds up overhead and lands with poke",
  rotRange("slam")[0] < -1.9 && pokeRange("slam")[1] >= 9);
check("farmSingle chops narrower than slam",
  rotRange("farmSingle")[0] > rotRange("slam")[0] &&
  rotRange("farmSingle")[0] < -1.3);
check("cleave sweeps wider than a plain swing",
  rotRange("cleave")[1] - rotRange("cleave")[0] >
  rotRange("swing")[1] - rotRange("swing")[0] + 1);
check("dash lunges deeper than thrust",
  pokeRange("dash")[1] >= 17 &&
  pokeRange("dash")[1] > pokeRange("thrust")[1]);
check("pull hooks out then drags back past the hand",
  pokeRange("pull")[1] >= 12 && pokeRange("pull")[0] <= -6);
check("motion duration stretches only the visual, per mode",
  near(WC.playerMeleeMotionDuration("triple", .45), .32) &&
  WC.playerMeleeMotionDuration("spin", .55) >= .40 &&
  WC.playerMeleeMotionDuration("swing", .5) ===
    Math.min(.32, Math.max(.12, .5 * .55)));

// game.js must actually use the family motion (mode, pose, trail),
// not keep a private arc/thrust/fist switch beside it.
check("game.js wires family motion into swing, pose and trail",
  game.includes("playerMeleeMotionMode?.(weapon)") &&
  game.includes("playerMeleeMotionPose?.(") &&
  game.includes("mode:swingMode") &&
  !game.includes('player.swing.mode==="arc"'));

// --- single-target DPS anchors unchanged (damage/cooldown as catalog) ---
const dps = name => {
  const w = catalog.get(name);
  const cd = Math.min(w.cooldown, patternOf(name).cooldownCap || Infinity);
  return w.damage / cd;
};
check(`fast blade DPS anchor (レイピア ${dps("レイピア").toFixed(0)}, ダガー ${dps("ダガー").toFixed(0)})`,
  dps("レイピア") >= 100 && dps("レイピア") <= 150 &&
  dps("ダガー") >= 100 && dps("ダガー") <= 150);
check(`heavy blunt DPS anchor (戦鎚 ${dps("戦鎚").toFixed(0)}, 両手戦鎚 ${dps("両手戦鎚").toFixed(0)})`,
  dps("戦鎚") >= 58 && dps("戦鎚") <= 98 &&
  dps("両手戦鎚") >= 58 && dps("両手戦鎚") <= 98);
// Multi-target ceiling: 3-target sword swing total <= 2.2x single.
check("3-target fan total is capped by falloff (<=2.2x single)",
  fanHits.reduce((a, h) => a + h.damageMult, 0) <= 2.2);

console.log(`\nmelee_pattern_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
