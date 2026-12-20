#!/usr/bin/env node
// Skill wheel detail smoke (2026-12-20 きりあ「もうちょっとスマートに」):
// 下部詳細で名前が縦に細く折り返され、方向ボタンも折り返される型を固定する。
// 原因は詳細右側（未接続の長い状態文）が flex:0 0 auto で幅を占有し、
// 名前側が残り幅に押し込まれる配分。状態は短いチップ＋全幅の理由行へ分け、
// 名前・ランク・操作を1行目、効果を全幅2行目に置く。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const hub = readFileSync(join(ROOT, "efr_hub.js"), "utf8");
const game = readFileSync(join(ROOT, "game.js"), "utf8");
const css = readFileSync(join(ROOT, "style.css"), "utf8");
let pass = 0, fail = 0;
const check = (name, ok) => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};
const skill = hub.slice(hub.indexOf("function renderSkill()"), hub.indexOf("function renderGarden()"));

check("detail is stacked: head row (name/rank/action), effect full width below",
  skill.includes('class="efrWheelDetailHead"') &&
  skill.includes('class="efrWheelDetailDesc"') &&
  skill.indexOf('class="efrWheelDetailHead"') < skill.indexOf('class="efrWheelDetailDesc"') &&
  /\.efrWheelDetail\{[^}]*display:flex;[^}]*flex-direction:column/.test(css) &&
  /\.efrWheelDetailHead\{[^}]*display:flex;[^}]*align-items:center;[^}]*gap:8px/.test(css) &&
  /\.efrWheelDetailHead strong\{[^}]*flex:1 1 auto;[^}]*min-width:0/.test(css));
check("locked state is a short chip, reason is a full-width line (no long side column)",
  skill.includes('>未接続</span>') &&
  skill.includes('class="efrWheelDetailReason"') &&
  skill.includes("開始点か取得済みノードとつながっていません") &&
  !skill.includes("未接続：開始点") &&
  /\.efrWheelState\{[^}]*white-space:nowrap/.test(css));
check("rank shown as chip beside name, take button kept in head row",
  skill.includes('class="efrWheelRank"') &&
  skill.includes('data-action="wheelTake"') &&
  /\.efrWheelRank\{[^}]*white-space:nowrap/.test(css));
check("sector and zoom buttons never wrap their labels",
  /\.efrWheelSectors\{[^}]*display:flex;[^}]*flex-wrap:nowrap/.test(css) &&
  /\.efrHubWindow \.efrWheelSectors button\{[^}]*flex:1 1 0;[^}]*min-width:0;[^}]*white-space:nowrap/.test(css) &&
  /\.efrWheelZoomCtl\{[^}]*display:flex;[^}]*flex:0 0 auto/.test(css) &&
  /\.efrHubWindow \.efrWheelZoomCtl button\{[^}]*flex:0 0 auto/.test(css));

// 効果値の異常（2026-12-20 きりあ「ゾーン持続 +25628.93ms」）:
// 極致ノード生成の strongValue が生成済みノードまで含めて最強値を取り直すため、
// 1.5倍が次の極致へ複利で積み上がっていた（1000×1.5^8=25628.93）。
// 最強値は開始領域（旧21ノード）のスナップショットからだけ取る。
check("keystone/notable strong value comes from inner-node snapshot, not generated nodes",
  game.includes("const innerNodes=[...def.nodes]") &&
  /const strongValue=key=>\{\s*let best=undefined;\s*for\(const n of innerNodes\)/.test(game));
check("duration effects are shown in seconds, not ms",
  !game.includes('?"ms":""') &&
  game.includes('"秒"') &&
  /zoneDurationAdd.*decoyDurationAdd/.test(game));

// 全職業・全ノードの効果値妥当範囲（生成コードをそのまま評価して実測）。
// 既存スモークは JOB_WHEELS 生成を一切触っておらず、異常値が素通りしていた。
{
  const seg = game.slice(game.indexOf("function wheelNode("),
    game.indexOf("const WHEEL_ADD_KEYS="));
  const wheels = new Function(seg + "\nreturn JOB_WHEELS;")();
  let nodes = 0, ms = 0, minus100 = 0, exp = 0, overCount = 0; const over = [];
  for (const [jobId, def] of Object.entries(wheels)) {
    const inner = def.nodes.filter(n => n.ring >= 1);
    const innerMax = {}, innerLog = {};
    for (const n of inner) for (const [k, v] of Object.entries(n.effects || {})) {
      if (typeof v !== "number") continue;
      innerMax[k] = Math.max(innerMax[k] ?? -Infinity, v);
      if (v > 0) innerLog[k] = Math.max(innerLog[k] ?? 0, Math.abs(Math.log(v)));
    }
    for (const n of def.nodes) {
      nodes++;
      const d = String(n.desc || "");
      if (d.includes("ms")) ms++;
      if (d.includes("−100%")) minus100++;
      if (/e\+\d+/.test(d)) exp++;
      for (const [k, v] of Object.entries(n.effects || {})) {
        if (typeof v !== "number") continue;
        if (!Number.isFinite(v)) { overCount++; if (over.length < 8) over.push(`${jobId}/${n.name}:${k}=${v}`); continue; }
        if (innerMax[k] === undefined) continue;
        // 生成ノードは開始領域の最強値×1.5（倍率系は log で1.5倍）まで
        const isMult = innerLog[k] > 0 && innerMax[k] <= 2 && k.endsWith("Multiplier");
        const bad = isMult
          ? (v <= 0 || Math.abs(Math.log(v)) > innerLog[k] * 1.5 + 0.01)
          : v > innerMax[k] * 1.5 + 0.01;
        if (bad) { overCount++; if (over.length < 8) over.push(`${jobId}/${n.name}:${k}=${v} (innerMax ${innerMax[k]})`); }
      }
    }
  }
  console.log(`wheel nodes scanned: ${nodes}, ms desc: ${ms}, -100% desc: ${minus100}, exp desc: ${exp}, over-range: ${overCount}`);
  if (over.length) console.log("over-range examples:", over.join(" / "));
  check("all wheel nodes: no ms / -100% / exponential effect descriptions",
    ms === 0 && minus100 === 0 && exp === 0);
  check("all wheel node effects within inner-strongest x1.5 (no compounding)",
    overCount === 0);
}

console.log(`\nskill_wheel_detail_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
