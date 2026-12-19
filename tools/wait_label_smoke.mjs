// 待ち時間の実時間表示（設計書§21.5、2026-12-19きりあ指示）。
// 「あと○日」にプレイ時間換算を添える。日単位処理は深夜0時の
// 日境界で進むので、残り1日は次の境界まで（実30分ではない）。
import {readFileSync} from "node:fs";
const read=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
const garden=read("efr_garden.js");
const hub=read("efr_hub.js");
const commissions=read("efr_commissions.js");
const market=read("efr_market.js");
let pass=0,fail=0;
const check=(name,ok)=>{ok?pass++:fail++;console.log((ok?"PASS ":"FAIL ")+name);};

// 実装の関数本文を切り出して、時刻だけ差し替えて実行する。
const start=garden.indexOf("function formatRealWaitHours");
const end=garden.indexOf("function updateClockDisplays");
check("helper functions exist",start>=0&&end>start);
let tod=0;
const GAME_SECONDS_PER_REAL_SECOND=48;
const timeOfDay=()=>tod;
const {formatRealWaitHours,waitLabelDays}=eval(
  "(()=>{"+garden.slice(start,end)+
  "return {formatRealWaitHours,waitLabelDays};})()"
);

check("game 6h = real 7m30s",formatRealWaitHours(6)==="7分30秒");
check("game 24h = real 30m",formatRealWaitHours(24)==="30分");
tod=0;
check("midnight, 3 days = 1h30m",
  waitLabelDays(3)==="（プレイ時間で約1時間30分）");
tod=8; // 30分時計で10:00
check("08:00, 1 day = until boundary 20m",
  waitLabelDays(1)==="（プレイ時間で約20分）");
check("08:00, 3 days = 1h20m",
  waitLabelDays(3)==="（プレイ時間で約1時間20分）");
tod=21; // 日没、30分時計で26:15
check("21:00, 1 day = 3m45s",
  waitLabelDays(1)==="（プレイ時間で約3分45秒）");
check("0 days = no label",waitLabelDays(0)==="");
check("invalid = no label",waitLabelDays(undefined)==="");

// 表示箇所: 作物・農機・交配・木・果樹・再収穫ログ（garden内6か所）
check("garden call sites",(garden.match(/waitLabelDays\(/g)||[]).length>=7);
check("garden exports helper",/waitLabelDays,/.test(garden));
check("hub restock label",hub.includes("waitLabelDays?.(product.restockIn)"));
check("commission deadline label",
  commissions.includes("waitLabelDays?.(daysLeft(entry))"));
// 市場は expiresDay を過ぎた境界で期限切れになるため境界数は残り日数+1
check("market expiry label",market.includes("waitLabelDays?.(daysLeft+1)"));

console.log(`${pass}/${pass+fail}`);
process.exit(fail?1:0);
