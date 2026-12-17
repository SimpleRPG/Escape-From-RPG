#!/usr/bin/env node
// run_smokes.mjs — push前に回す検証の一括実行。
// 使い方: node tools/run_smokes.mjs [--jobs N] [--serial]
//
// tools/*_smoke.mjs とルートの *.test.js を列挙して全部実行し、最後に
// verify_finishing.mjs を回す。新しい smoke ファイルを置けば
// 自動で対象に加わる（実行対象を人が列挙し直さない）。
// 1つでもFAILなら終了コード1。
// 並行実行（既定4、SMOKE_JOBS/--jobsで変更、--serialで直列）。
// suiteは全て読み取り専用（ファイル書き込みなし）を確認済み。
// 出力順は列挙順を維持し、suite別・全体の壁時計を表示する。
// SMOKE_TIMING_LOG=<path> で壁時計をJSONL追記する（5分予算の実測フック）。
import { readdirSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const jobsArg = argv.indexOf("--jobs");
const JOBS = argv.includes("--serial") ? 1
  : Math.max(1, Number(jobsArg >= 0 ? argv[jobsArg + 1]
      : process.env.SMOKE_JOBS || 4) || 4);
const targets = [
  ...readdirSync(join(ROOT, "tools"))
    .filter(f => f.endsWith("_smoke.mjs"))
    .sort()
    .map(f => join("tools", f)),
  // ルートの単体テストも列挙対象（実行対象から漏れると
  // 「テストはあるのに回っていない」形になる）。
  ...readdirSync(ROOT)
    .filter(f => f.endsWith(".test.js"))
    .sort(),
  join("tools", "verify_finishing.mjs"),
];

function runOne(target) {
  const t0 = Date.now();
  return new Promise(resolve => {
    execFile("node", [join(ROOT, target)],
      { encoding: "utf8", maxBuffer: 1 << 26 }, (err, stdout) => {
        resolve({ target, ok: !err, out: String(stdout || ""),
          message: err ? err.message : "", ms: Date.now() - t0 });
      });
  });
}

const wall0 = Date.now();
const results = new Array(targets.length);
let next = 0;
await Promise.all(Array.from(
  { length: Math.min(JOBS, targets.length) }, async () => {
    while (next < targets.length) {
      const i = next++;
      results[i] = await runOne(targets[i]);
    }
  }));

let failed = 0;
for (const r of results) {
  const sec = (r.ms / 1000).toFixed(1) + "s";
  if (r.ok) {
    const summary = r.out.trim().split("\n").filter(Boolean).pop();
    console.log(`PASS ${r.target} (${sec}) — ${summary}`);
  } else {
    failed++;
    console.log(`FAIL ${r.target} (${sec})`);
    for (const line of r.out.split("\n").filter(l => l.startsWith("FAIL")))
      console.log(`  ${line}`);
    if (!r.out) console.log(`  ${r.message}`);
  }
}
const wallMs = Date.now() - wall0;
const serialMs = results.reduce((a, r) => a + r.ms, 0);
console.log(`\nrun_smokes: ${targets.length - failed}/${targets.length} suites passed` +
  ` wall ${(wallMs / 1000).toFixed(1)}s (serial-sum ${(serialMs / 1000).toFixed(1)}s, jobs ${JOBS})`);
if (process.env.SMOKE_TIMING_LOG) {
  try {
    appendFileSync(process.env.SMOKE_TIMING_LOG, JSON.stringify({
      at: new Date().toISOString(), wallMs, serialMs, jobs: JOBS,
      passed: targets.length - failed, total: targets.length,
      suites: Object.fromEntries(results.map(r => [r.target, r.ms])),
    }) + "\n");
  } catch { /* 記録失敗で検証結果を変えない */ }
}
process.exit(failed ? 1 : 0);
