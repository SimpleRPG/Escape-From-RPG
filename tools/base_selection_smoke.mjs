// 拠点選択状態: 休息・敷地拡張は選択なし時のみ、再タップ/空きマスで解除
import {readFileSync} from "node:fs";
const garden=readFileSync(new URL("../efr_garden.js",import.meta.url),"utf8");
const hub=readFileSync(new URL("../efr_hub.js",import.meta.url),"utf8");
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
console.log(`${pass}/${pass+fail}`);
process.exit(fail?1:0);
