// 博物館 smoke (2026-12-24 大目的の最小縦切り)。
import { readFileSync } from "node:fs";
import vm from "node:vm";

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};

const src = readFileSync(new URL("../efr_museum.js", import.meta.url), "utf8");
const hubSrc = readFileSync(new URL("../efr_hub.js", import.meta.url), "utf8");
const indexSrc = readFileSync(new URL("../index.html", import.meta.url), "utf8");

check("index loads museum module with cache version",
  /efr_museum\.js\?v=\d+-\d+/.test(indexSrc));
check("hub has museum tab and exhibit action",
  hubSrc.includes('data-tab="museum"') &&
  hubSrc.includes('type==="museumExhibit"') &&
  hubSrc.includes('tab==="museum"'));

const save = {
  currency: 100,
  stash: [
    { name: "鉄くず", kind: "material", amount: 3 },
    { name: "医療用白衣", kind: "armor", amount: 1 },
    { name: "毒性核", kind: "material", amount: 1 },
  ],
};
const window = {
  EFRSpecTables: {
    MUSEUM_MAGIC_KINDS: ["staff", "spell", "spellPart", "behaviorPart"],
    MUSEUM_FOOD_KINDS: ["mpRestore", "heal"],
    MUSEUM_GEAR_KINDS: ["weapon", "firearm", "armor", "backpack",
      "tool", "weaponPart", "throwable", "ammo", "placeable",
      "storageCase", "pet"],
  },
  EFRGame: { save, persist() {}, logMessage() {} },
  EFRContentExpansion: {
    catalog: {
      materials: ["鉄くず", "木材", "毒性核", "トマトの種"],
      materialProfiles: { "工場": ["鉄くず"] },
    },
    recipes: [
      { name: "医療用白衣", facility: "workshop", level: 1,
        make: () => ({ name: "医療用白衣", kind: "armor" }) },
      { name: "包帯", facility: "kitchen", level: 1,
        make: () => ({ name: "包帯", kind: "heal" }) },
    ],
    weapons: [["ナイフ", 10]],
  },
};
const ctx = vm.createContext({ window, console });
vm.runInContext(src, ctx);
const M = window.EFRMuseum;

check("catalog has categories from existing lists",
  M.catalog().map(c => c.key).join(",") ===
    "material,gear,food,special");
check("old save without museum starts at zero stars",
  M.completion(save).stars === 0 && M.completion(save).total === 35);
check("unexhibited in stash detected",
  M.unexhibitedInStash(save).length === 3);
check("donate consumes one, rarity1 needs 5 per star",
  M.exhibit("鉄くず") === true &&
  save.stash[0].amount === 2 &&
  M.donatedCount(save, "鉄くず") === 1 &&
  M.starsOf(save, "鉄くず") === 0 &&
  M.perStar("鉄くず") === 5);
save.stash[0].amount = 30;
for (let i = 0; i < 4; i++) M.exhibit("鉄くず");
check("same item donated repeatedly raises stars, escalating cost",
  M.starsOf(save, "鉄くず") === 1 && M.totalStars(save) === 1 &&
  M.neededForNext(save, "鉄くず") === 10 &&
  M.totalNeeded("鉄くず") === 130);
check("exhibit not-held item rejected",
  M.exhibit("木材") === false);
check("exhibit unknown item rejected",
  M.exhibit("存在しない品") === false);
check("render shows stars, silhouette hint and donate button",
  M.render().includes("博物館 ★1/35") &&
  M.render().includes('<span class="efrMuseumQ">?</span>') &&
  M.render().includes("star1") &&
  M.render().includes('data-action="museumExhibit"'));
// 報酬は星1着替え (2026-12-25決定): 通貨は増えない。
save.stash[0].amount = 200;
for (let i = 0; i < 125; i++) M.exhibit("鉄くず");
check("maxed item rejects further donation",
  M.starsOf(save, "鉄くず") === 5 &&
  M.exhibit("鉄くず") === false);
check("no currency reward (reward is outfits)",
  save.currency === 100 && save.museum.titles.length === 0);

console.log(`museum_smoke: ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
