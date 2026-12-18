// Attack-spam jitter smoke test.
// Usage: node tools/attack_spam_smoke.mjs
// きりあ 2026-12-15: モーション終わってないのに攻撃連打したら画面がガクガク。
// Checks: melee motion never outlives cooldown (no mid-motion restart),
// fire gate coalesces spam presses to weapon rate, and game.js keeps
// the shake no-restart / camera smoothing / input buffer guards.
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

const sandbox = { window: {}, module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(read("efr_weapon_class.js"), sandbox);
const WC = sandbox.module.exports;

// --- motion duration must fit inside cooldown for every mode/rate ---
const modes = ["fist","dash","thrust","swing","spin","triple","slam",
  "cleave","pull","farmSingle","chainsaw"];
let worst = null;
for (const mode of modes) {
  for (const cd of [.1,.15,.2,.25,.3,.35,.45,.6,.9]) {
    const dur = WC.playerMeleeMotionDuration(mode, cd);
    if (dur > cd + 1e-9) worst = `${mode} cd=${cd} dur=${dur}`;
  }
}
check("melee motion duration <= cooldown (no mid-motion restart)",
  worst === null, worst || "");

// --- spam simulation: taps every 30ms, weapon cooldown .3s ---
// Attack executes only when timer expires; buffered press (late window)
// coalesces to exactly one queued attack. Rate must equal weapon rate.
{
  const cd = .3, window_ = .18;
  let timer = 0, bufferUntil = -1, attacks = 0;
  const attackTimes = [];
  for (let t = 0; t < 3; t += .005) {
    // tap spam
    if (Math.abs(t / .03 - Math.round(t / .03)) < .005 / .03 / 2) {
      if (timer > 0) {
        if (timer <= window_) bufferUntil = t + window_;
      } else {
        attacks++; attackTimes.push(t); timer = cd; bufferUntil = -1;
      }
    }
    timer = Math.max(0, timer - .005);
    if (bufferUntil >= t && timer <= 0) {
      attacks++; attackTimes.push(t); timer = cd; bufferUntil = -1;
    }
  }
  const gaps = attackTimes.slice(1).map((t, i) => t - attackTimes[i]);
  check(`spam taps coalesce to weapon rate (${attacks} attacks/3s)`,
    attacks >= 9 && attacks <= 11 && gaps.every(g => g >= cd - .01),
    `times=${attackTimes.map(t => t.toFixed(2)).join(",")}`);
}

// --- fire gate: semi-auto spam releases do not exceed one shot per press
// window, and a buffered press fires once after cooldown ---
{
  const gate = WC.createFireGate();
  const mode = { mode: "semi" };
  let seq = 0, shots = 0;
  const state = () => ({ held:false, pressSeq: seq, pressAt: seq * 30,
    releaseSeq: seq, lastReleaseAt: seq * 30 });
  // 10 presses in 300ms while cooldown blocks firing: only the latest
  // press inside the buffer window may fire, exactly once.
  for (let i = 0; i < 10; i++) seq++;
  if (gate.begin(mode, state(), 300)) { shots++; gate.shotFired(mode, state()); }
  if (gate.begin(mode, state(), 310)) shots++;
  check("semi-auto spam coalesces to one buffered shot", shots === 1,
    `shots=${shots}`);
}

// --- game.js guards (source-level regression checks) ---
const game = read("game.js");
check("shake does not restart decay for equal/weaker events",
  game.includes("if (remain > 0 && a <= screenShakeAmp) return;"));
check("shake offset is smooth (no per-frame random)",
  !/screenShakeOffset\(\) \{[^}]*Math\.random/.test(game));
check("camera smoothing present (lead/lunge jumps absorbed)",
  game.includes("const k=1-Math.exp(-dt/.06);"));
check("attack input buffer present (one coalesced press)",
  game.includes("ATTACK_BUFFER_WINDOW") &&
  game.includes("attackBufferUntil=performance.now()"));

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
