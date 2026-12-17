// 拠点選択状態: 休息・敷地拡張は選択なし時のみ、再タップ/空きマスで解除。
// 倉庫グリッドも選択中アイテムの再タップで解除（2026-12-17）。
import {readFileSync} from "node:fs";
const garden=readFileSync(new URL("../efr_garden.js",import.meta.url),"utf8");
const hub=readFileSync(new URL("../efr_hub.js",import.meta.url),"utf8");
const loadout=readFileSync(new URL("../efr_loadout.js",import.meta.url),"utf8");
let pass=0,fail=0;
const check=(name,ok)=>{ok?pass++:fail++;console.log((ok?"PASS ":"FAIL ")+name);};
check("clearSelection exists",/function clearSelection\(\)/.test(garden));
check("hasSelection exists",/function hasSelection\(\)/.test(garden));
check("rest gated by hasSelection",/\$\{hasSelection\(\)\?"":`\s*<section class="hubSection gardenSleepSection">/.test(garden));
check("expansion gated by hasSelection",/\$\{hasSelection\(\)\?"":`\s*<section class="hubSection efrGardenUpgrade">/.test(garden));
check("facility retap deselects",/selectedFacilityId===object\.id&&!movingFacilityId/.test(garden));
check("empty cell deselects when facility selected",/selectedFacilityId\|\|selectedFacilityKey\s*\)\{\s*return clearSelection\(\)/.test(garden));
check("explicit deselect button",garden.includes('data-action="gardenSelectionClear"'));
check("hub handles deselect",hub.includes('type==="gardenSelectionClear"')&&hub.includes("clearSelection"));
check("cancel no longer selects field",!hub.includes('EFRGarden?.select?.("field")'));
check("warehouse grid retap deselects (hub fallback)",
  /storageGridSelIndex\(\)===index/.test(hub)&&
  /wasSelected \? null : stash\[index\]/.test(hub));
check("warehouse grid retap deselects (loadout stash/carry)",
  /selGet\(\)\?\.surface===surface &&\s*selGet\(\)\?\.item===tappedItem/.test(loadout));
check("case grid retap deselects (loadout)",
  /selGet\(\)\?\.surface==="case" &&\s*selGet\(\)\?\.caseSlot===caseSlot &&\s*selGet\(\)\?\.item===caseItem/.test(loadout));
check("retap clears selection store",loadout.includes("selSet(null)"));
console.log(`${pass}/${pass+fail}`);
process.exit(fail?1:0);
