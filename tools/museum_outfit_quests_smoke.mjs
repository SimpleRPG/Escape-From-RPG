// 博物館着替え＋依頼拡張 smoke (2026-12-25 きりあ決定)。
import { readFileSync } from "node:fs";
import vm from "node:vm";

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};
const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const museumSrc = read("efr_museum.js");
const commSrc = read("efr_commissions.js");
const missionsSrc = read("efr_missions.js");
const mapSrc = read("efr_map_art.js");
const companionSrc = read("efr_companion_miki.js");

check("legacy reward ladder and unwired bonuses removed",
  !museumSrc.includes("const REWARD_LADDER") &&
  !museumSrc.includes("claimReward") &&
  museumSrc.includes("delete s.museum.warehouseBonus") &&
  museumSrc.includes("delete s.museum.admissionPerStar"));
check("drawing reads equipped outfit for player and companion",
  mapSrc.includes('equippedOutfit?.(') &&
  companionSrc.includes("companionPersona().id"));
check("missions hook field mission and conditional exit quests",
  missionsSrc.includes('noteAction?.("fieldMission"') &&
  (missionsSrc.match(/noteAction\?\.\("condExit"/g) || []).length === 3);
check("commission board expanded with museum and field templates",
  commSrc.includes("const MAX_ACTIVE = 4") &&
  commSrc.includes("const MAX_OFFERS = 5") &&
  commSrc.includes('kind: "museum"') &&
  commSrc.includes('kind: "field"') &&
  commSrc.includes("rewardVariantTokens"));

const save = {
  currency: 100,
  stash: [{ name: "鉄くず", kind: "material", amount: 200 }],
  // 旧セーブに残った未配線ボーナスは ensure で消える。
  museum: { exhibited: {}, titles: [], rewarded: {},
    warehouseBonus: 10, admissionPerStar: 2, claimedRewards: {} },
};
const logs = [];
const window = {
  EFRSpecTables: {
    MUSEUM_MAGIC_KINDS: ["staff"], MUSEUM_FOOD_KINDS: ["heal"],
    MUSEUM_GEAR_KINDS: ["armor"],
  },
  EFRGame: { save, persist() {},
    logMessage: m => logs.push(m) },
  EFRContentExpansion: {
    catalog: { materials: ["鉄くず", "木材"], materialProfiles: {} },
    recipes: [], weapons: [],
  },
  EFRCommissions: { noteAction() {} },
};
const ctx = vm.createContext({ window, console });
vm.runInContext(museumSrc, ctx);
const M = window.EFRMuseum;

check("legacy bonuses stripped on ensure",
  M.ensure(save) && save.museum.warehouseBonus === undefined &&
  save.museum.admissionPerStar === undefined &&
  save.museum.claimedRewards === undefined);
check("outfit locked before star1",
  M.outfitFor(save, "鉄くず").unlocked === false &&
  M.equipOutfit("player", "鉄くず") === false);
for (let i = 0; i < 5; i++) M.exhibit("鉄くず");
check("star1 unlocks outfit and logs it",
  M.starsOf(save, "鉄くず") === 1 &&
  M.outfitFor(save, "鉄くず").unlocked === true &&
  logs.some(m => m.includes("着替え「鉄くずの着替え」を入手")));
check("equip outfit for player, miki and beebe separately",
  M.equipOutfit("player", "鉄くず") === true &&
  M.equipOutfit("miki", "鉄くず") === true &&
  M.equippedOutfit(save, "player")?.label === "鉄くずの着替え" &&
  M.equippedOutfit(save, "beebe") === null &&
  M.equipOutfit("beebe", null) === true);
check("render shows outfit section with touch buttons",
  M.render().includes("着替え（1着）") &&
  M.render().includes('data-action="museumOutfitEquip"') &&
  M.render().includes('data-action="museumOutfitTarget"'));
check("variant needs star3 or token",
  M.toggleOutfitVariant("鉄くず") === false &&
  M.grantVariantToken(1) === true &&
  M.toggleOutfitVariant("鉄くず") === true &&
  M.outfitFor(save, "鉄くず").variant === 1 &&
  save.museum.outfitVariantTokens === 0);
for (let i = 0; i < 10 + 20; i++) M.exhibit("鉄くず");
check("star3 unlocks variant without token",
  M.starsOf(save, "鉄くず") === 3 &&
  M.outfitFor(save, "鉄くず").variantUnlocked === true);
for (let i = 0; i < 35 + 60; i++) M.exhibit("鉄くず");
check("star5 outfit is decorated, no currency reward",
  M.starsOf(save, "鉄くず") === 5 &&
  M.outfitFor(save, "鉄くず").decorated === true &&
  save.currency === 100);

// commissions runtime: museum/field progress + variant token reward
const save2 = { currency: 0, stash: [], blueprintFragments: 0,
  commissions: { offers: [], active: [
    { id: "q1", kind: "museum", counterKey: "museumStar",
      label: "展示品の星上げ 1回", target: 1, progress: 0,
      acceptedDay: 0, rewardCredits: 4200, rewardFragments: 1,
      rewardVariantTokens: 1 },
    { id: "q2", kind: "field", counterKey: "condExit",
      label: "条件つき脱出地点からの脱出 2回", target: 2,
      progress: 0, acceptedDay: 0, rewardCredits: 4400,
      rewardFragments: 2, rewardVariantTokens: 1 },
  ] } };
let tokens = 0;
const window2 = {
  EFRGame: { save: save2, persist() {}, logMessage() {},
    running: false, enemies: [], containers: [] },
  EFRBaseCore: { addCurrency: n => { save2.currency += n; return true; } },
  EFRMuseum: { grantVariantToken: n => { tokens += n; return true; } },
  EFRHooks: {},
};
const ctx2 = vm.createContext({
  window: window2, console,
  document: { addEventListener() {} },
});
vm.runInContext(commSrc, ctx2);
const C = window2.EFRCommissions;
C.noteAction("museumStar", 1);
check("museum quest completes and grants variant token",
  save2.commissions.active.length === 1 &&
  save2.currency === 4200 && tokens === 1);
C.noteAction("condExit", 1);
check("field quest progresses without completing early",
  save2.commissions.active[0].progress === 1);
C.noteAction("condExit", 1);
check("field quest completes with token reward",
  save2.commissions.active.length === 0 && tokens === 2);
check("board limits exported", C.MAX_ACTIVE === 4 && C.MAX_OFFERS === 5);

console.log(`museum_outfit_quests_smoke: ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
