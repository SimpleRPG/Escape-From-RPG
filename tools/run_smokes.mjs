#!/usr/bin/env node
// run_smokes.mjs — push前に回す検証の一括実行。
// 使い方: node tools/run_smokes.mjs
//
// tools/*_smoke.mjs とルートの *.test.js を列挙して全部実行し、最後に
// verify_finishing.mjs を回す。新しい smoke ファイルを置けば
// 自動で対象に加わる（実行対象を人が列挙し直さない）。
// 1つでもFAILなら終了コード1。
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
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

let failed = 0;
for (const target of targets) {
  try {
    const out = execFileSync("node", [join(ROOT, target)], { encoding: "utf8" });
    const summary = out.trim().split("\n").filter(Boolean).pop();
    console.log(`PASS ${target} — ${summary}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${target}`);
    const out = String(e.stdout || "");
    for (const line of out.split("\n").filter(l => l.startsWith("FAIL")))
      console.log(`  ${line}`);
    if (!out) console.log(`  ${e.message}`);
  }
}
console.log(`\nrun_smokes: ${targets.length - failed}/${targets.length} suites passed`);
process.exit(failed ? 1 : 0);
