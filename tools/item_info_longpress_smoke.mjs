#!/usr/bin/env node
// Item info long-press smoke (2026-12-17 きりあ):
// クラフト／ショップ／市場などの一覧でアイテム長押し＝
// 説明と使い道だけの読み取り専用詳細。カスタム・操作は出さない。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const hub = readFileSync(join(ROOT, "efr_hub.js"), "utf8");
const market = readFileSync(join(ROOT, "efr_market.js"), "utf8");
const commissions = readFileSync(join(ROOT, "efr_commissions.js"), "utf8");
let pass = 0, fail = 0;
const check = (name, ok) => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};

const infoFn = hub.slice(
  hub.indexOf("function openItemInfo("),
  hub.indexOf("function rarityDetailName(")
);

check("info modal is read-only (close button only, no actions)",
  infoFn.includes('data-action="itemDetailClose"') &&
  (infoFn.match(/data-action=/g) || []).length === 1 &&
  !infoFn.includes("repair") &&
  !infoFn.includes("weaponStaffTab"));
check("info shows description and material uses",
  infoFn.includes('["説明",description]') &&
  infoFn.includes("EFRMaterialUseList") &&
  infoFn.includes('"使い道"'));
check("kind descriptions cover every item kind",
  ["weapon","firearm","armor","backpack","material","heal","mpRestore",
   "ammo","throwable","placeable","spellPart","behaviorPart",
   "weaponPart","key","blueprint","loot","pet","tool",
   "storageCase","repair"].every(kind =>
    new RegExp(`\\b${kind}:\\"`).test(
      hub.slice(hub.indexOf("const KIND_DESCRIPTIONS="),
                hub.indexOf("function itemInfoDescription(")))));
check("valuable descriptions take precedence",
  hub.includes("VALUABLE_DESCRIPTIONS[String(name||\"\")]"));

check("long-press starts on info cards, not on buttons/inputs",
  hub.includes('e.target.closest("[data-item-info-name]")') &&
  hub.includes('"button,input,select,textarea,a"') &&
  hub.includes("openItemInfo(infoName,infoKind)"));
check("scroll movement cancels long-press",
  hub.includes('panel.addEventListener("pointermove"') &&
  hub.includes("itemInfoStart") &&
  hub.includes(">12"));
check("tap after long-press is suppressed once, close still works",
  hub.includes("itemInfoSuppressTapUntil") &&
  hub.includes('action.dataset.action==="itemDetailClose"'));

const craft = hub.slice(hub.indexOf("function renderCraft()"),
                        hub.indexOf("function renderShop()"));
const shop = hub.slice(hub.indexOf("function renderShop()"),
                       hub.indexOf("function renderResearch()"));
const research = hub.slice(hub.indexOf("function renderResearch()"),
                           hub.indexOf("function renderUpgrade()"));
const wishlist = hub.slice(hub.indexOf("function renderWishlist()"),
                           hub.indexOf("function applyCraftFilter()"));

check("craft rows carry item info",
  craft.includes('data-item-info-name="${esc(displayName)}"'));
check("shop buy/sell cards carry item info with kind",
  (shop.match(/data-item-info-name=/g) || []).length === 2 &&
  shop.includes('data-item-info-kind="${esc(item?.kind||"")}"'));
check("research cards carry item info",
  research.includes("data-item-info-name="));
check("wishlist cards/rows carry item info",
  (wishlist.match(/data-item-info-name=/g) || []).length >= 5);
check("market rows (buy/mine/targets) carry item info",
  (market.match(/data-item-info-name=/g) || []).length === 3);
check("commission delivery cards carry material info",
  (commissions.match(/data-item-info-name=/g) || []).length === 2 &&
  commissions.includes('data-item-info-kind="material"'));
check("hints shown on list headers",
  ["クラフト <small>長押しで詳細</small>",
   "ショップ <small>長押しで詳細</small>",
   "研究所 <small>長押しで詳細</small>",
   "欲しいもの <small>長押しで詳細</small>"].every(t => hub.includes(t)) &&
  market.includes("市場 <small>長押しで詳細</small>"));

console.log(`\nitem_info_longpress_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
