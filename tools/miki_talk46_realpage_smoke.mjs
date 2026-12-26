// efr-talk-46 実ページ実走表示 smoke (判定層、教師足場・増分0)
// 静的配信した実 index.html を profile 別に開き、自動有効化・
// 会話生成・status 表示・counts 分離を実測する。モーション・
// 配置・実機タッチは未検証 (きりあの実機感触が正)。
// 実行: node tools/miki_talk46_realpage_smoke.mjs
// puppeteer は miki-lab の node_modules を借りる (EFR単体に依存を足さない)。
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(
  "/home/hatch/workspace/miki-lab/package.json");
const puppeteer = require("puppeteer");
const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)), "..");
const MIME = { ".html": "text/html", ".js": "text/javascript",
  ".css": "text/css", ".png": "image/png",
  ".json": "application/json", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const f = path.join(ROOT,
    u.pathname === "/" ? "index.html" : u.pathname);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)
    || fs.statSync(f).isDirectory()) {
    res.writeHead(404); return res.end();
  }
  res.writeHead(200, { "content-type":
    MIME[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const browser = await puppeteer.launch({ headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"] });
let pass = 0, fail = 0;
const check = (name, cond, detail = "") => {
  if (cond) { pass++; console.log("PASS", name, detail); }
  else { fail++; console.log("FAIL", name, detail); }
};
async function face(profile) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e).slice(0, 200)));
  await page.goto(
    `http://127.0.0.1:${port}/index.html?profile=${profile}`,
    { waitUntil: "domcontentloaded", timeout: 60000 });
  // 固定待ちだと高負荷時に初期化が間に合わず偽FAILになる
  // (2026-12-26 全スモーク初回実走)。初期化完了を条件で待つ。
  // 時間切れでも評価へ進み、FAILとして記録する (例外で落とさない)。
  await page.waitForFunction(
    () => window.EFRMikiAutonomous &&
      typeof window.EFRMikiAutonomous.talk46Active === "boolean" &&
      document.getElementById("status"),
    { timeout: 60000, polling: 250 }).catch(() => {});
  const out = await page.evaluate(() => {
    const A = window.EFRMikiAutonomous;
    const before = { active: A?.talk46Active ?? null };
    A?.talk("collect", { name: "木材" });
    const status = document.getElementById("status")?.textContent;
    const log = (A?.playLog() ?? [])
      .filter(e => e.type === "conversation");
    return { before, status, counts: A?.talkTask().counts,
      log: log.slice(-1), profile: window.EFRGame?.profile,
      saveKey: window.EFRGame?.saveKey };
  });
  console.log(profile, JSON.stringify(out),
    "pageerrors=" + errors.length);
  await page.close();
  return out;
}
const miki = await face("miki");
check("miki page auto-activated", miki.before.active === true);
check("miki talk generated counted",
  miki.counts.generated >= 1 && miki.counts.template === 0,
  JSON.stringify(miki.counts));
check("miki status shows talk lines",
  /みき「.*木材/.test(miki.status || ""), miki.status);
check("miki playLog generatedBy",
  miki.log[0]?.generatedBy === "miki-talk-46");
const beebe = await face("beebe");
check("beebe page auto-activated", beebe.before.active === true);
check("beebe talk generated", beebe.counts.generated >= 1);
check("beebe status shows talk lines",
  /ビービー「.*木材/.test(beebe.status || ""), beebe.status);
// 故障注入面: きりあページでは接続せず定型だけ (彼女の言葉に数えない)
const kiria = await face("kiria");
check("kiria page not activated", kiria.before.active === false);
check("kiria talk template only",
  kiria.counts.generated === 0 && kiria.counts.template >= 1,
  JSON.stringify(kiria.counts));
check("kiria playLog scaffold-template",
  kiria.log[0]?.generatedBy === "scaffold-template");
console.log(
  `miki_talk46_realpage_smoke: ${pass}/${pass + fail} PASS`);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
