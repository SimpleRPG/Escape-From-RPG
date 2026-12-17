#!/usr/bin/env node
// Upgrade UI smoke (2026-12-17 きりあ): 整備・修理画面で解放条件の
// 説明を重ねない。条件は無効ボタンにだけ出し、素材コストは
// 強化できる時だけ出す。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const hub = readFileSync(join(ROOT, "efr_hub.js"), "utf8");
let pass = 0, fail = 0;
const check = (name, ok) => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};
const upgrade = hub.slice(
  hub.indexOf("function renderUpgrade()"),
  hub.indexOf("// 次の拠点強化に必要な素材")
);

check("no duplicated unlock explanation under disabled buttons",
  !upgrade.includes("整備台Lv.3で解放") &&
  !upgrade.includes("上限（整備台強化で解放）") &&
  !upgrade.includes('"/未解放"'));
check("unlock condition stays on the disabled button, per kind",
  upgrade.includes('"Lv強化は整備台Lv."+') &&
  upgrade.includes('"レア度強化は整備台Lv."+') &&
  upgrade.includes('maintenanceUnlockLevel("level",levelMax+1)') &&
  upgrade.includes('maintenanceUnlockLevel("rarity",rarityMax+1)'));
check("material cost line only when upgrade is possible",
  upgrade.includes('levelCost?`<small>${esc(levelCost)}</small>`:""') &&
  upgrade.includes('rarityCost?`<small>${esc(rarityCost)}</small>`:""') &&
  upgrade.includes('costText?`<small>${esc(costText)}</small>`:""'));
check("wishlist cap hints suppressed on upgrade screen, kept elsewhere",
  upgrade.includes("wishlistUpgradeControls(slot,x,false)") &&
  hub.includes("function wishlistUpgradeControls(slot,item,showHints=true)") &&
  hub.includes("const levelHint=showHints&&") &&
  hub.includes("const rarityHint=showHints&&") &&
  hub.includes("wishlistUpgradeControls(slot,item)"));
check("market help has no abolished market-level text",
  !hub.includes("強化は拠点Lv.3で解放されます"));

// 解放レベルの対応表そのもの（上限0→整備台Lv.3が必要になる根拠）
const unlockSrc = hub.slice(
  hub.indexOf("function maintenanceUnlockLevel"),
  hub.indexOf("function wishlistUpgradeCost")
);
const maintenanceUnlockLevel = new Function(
  unlockSrc + "; return maintenanceUnlockLevel;"
)();
check("cap 0 unlocks at maintenance Lv.3 for both kinds",
  maintenanceUnlockLevel("level", 1) === 3 &&
  maintenanceUnlockLevel("rarity", 1) === 3 &&
  maintenanceUnlockLevel("level", 6) === 4 &&
  maintenanceUnlockLevel("rarity", 3) === 4);

// 修理（2026-12-18 きりあ「修理押しても反応ない」「Lv2が必要なら
// 強化とかと同じように」）：整備台条件は強化と同じく無効ボタンに
// 理由、費用はボタン下の小さい表示、素材不足は押せる形で理由は
// お知らせ。結果はハブ内に出す（#status はハブ全画面の裏）。
const base = readFileSync(join(ROOT, "efr_base_integration.js"), "utf8");
check("repairInfo is the single source of repair conditions",
  base.includes("function repairInfo(slot)") &&
  base.includes("x.repairInfo=repairInfo") &&
  base.includes('reason:"修理は整備台Lv.2が必要"') &&
  base.includes("修理素材不足（鉄くず/高品質金属 "));
check("repair button matches upgrade form: level reason disabled, cost small below",
  hub.includes("function repairButtonHtml(slot)") &&
  hub.includes("info.levelBlocked") &&
  hub.includes("esc(info.reason)") &&
  hub.includes(">修理</button><small>鉄くず/高品質金属 ×${info.cost}</small>") &&
  base.includes("levelBlocked:true") &&
  upgrade.includes("repairButtonHtml(slot)"));
check("repair result is shown inside the hub, not only in #status",
  hub.includes('id="efrHubNotice"') &&
  hub.includes("function showHubNotice(message)") &&
  hub.includes('showHubNotice("修理しました")') &&
  hub.includes("showHubNotice(infoBefore.reason)"));
check("detail modals show repair button with reason instead of hiding it",
  !hub.includes('facilityLevel("maintenance")>=2') &&
  hub.includes("repairButtonHtml(itemDetailSource.slot)") &&
  hub.includes("repairButtonHtml(weaponDetailSource.slot)"));

console.log(`\nupgrade_ui_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
