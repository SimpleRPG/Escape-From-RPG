#!/usr/bin/env node
// Staff detail tabs smoke (2026-12-13, Kiria):
// 「魔法の杖詳細押した時に詳細と編集のタブで切り替え式にして
//  あと詳細の画面でも何がセットされてるか分かりやすくして、
//  ノイタみたいにね」「ノイタのUIを参考にして」
// 詳細タブは Noita 式（杖ステータス一覧＋魔法スロット横並び）、
// 編集タブは既存エディタを埋め込む。実コード（efr_magic.js）を
// DOM スタブ上で実行し、タブ配線は efr_hub.js / style.css で見る。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

/* ---- DOM stub ---- */
const registry = new Map();
class FakeEl {
  constructor(tag = "div") {
    this.tagName = tag;
    this.id = "";
    this._className = "";
    this.dataset = {};
    this.style = {};
    this.children = [];
    this.parentElement = null;
    this._html = "";
    this.textContent = "";
    this.value = "";
    this.listeners = {};
    const classes = new Set();
    this.classList = {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (c, force) => {
        if (force === undefined) classes.has(c) ? classes.delete(c) : classes.add(c);
        else force ? classes.add(c) : classes.delete(c);
      },
      contains: c => classes.has(c),
    };
    this._classes = classes;
  }
  set className(v) {
    this._className = String(v);
    this._classes.clear();
    for (const c of this._className.split(/\s+/).filter(Boolean)) {
      this._classes.add(c);
    }
  }
  get className() { return this._className; }
  set innerHTML(v) { this._html = String(v); }
  get innerHTML() { return this._html; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  appendChild(el) {
    if (el.parentElement) {
      const i = el.parentElement.children.indexOf(el);
      if (i >= 0) el.parentElement.children.splice(i, 1);
    }
    el.parentElement = this;
    this.children.push(el);
    if (el.id) registry.set(el.id, el);
    return el;
  }
  querySelector() { return new FakeEl(); }
  querySelectorAll() { return []; }
  remove() {}
}
for (const id of [
  "efrStaffEditorNodes", "efrStaffEditorMeta",
  "efrStaffEditorInsertIndex", "efrStaffEditorSpells",
  "efrStaffEditorBehaviors",
]) {
  const el = new FakeEl();
  el.id = id;
  registry.set(id, el);
}
const documentStub = {
  body: new FakeEl("body"),
  createElement: tag => new FakeEl(tag),
  getElementById: id => registry.get(id) || null,
  querySelectorAll: () => [],
  querySelector: () => null,
};

const logs = [];
const save = {
  player: {
    level: 1, xp: 0, classId: "mage",
    introDone: true, staffGuideSeen: true,
    classStarterGranted: { mage: true },
  },
  equipment: {},
  stash: [],
  raidActive: false,
};
const game = {
  save,
  player: { mp: 80, maxMP: 100, maxHp: 100, hp: 100, loot: [] },
  logMessage: msg => logs.push(String(msg)),
  persist() {},
  renderInventory() {},
  jobWheelEffects: () => ({}),
};
const sandbox = {
  console,
  document: documentStub,
  setInterval: () => 0,
  setTimeout: () => 0,
  performance: { now: () => 0 },
  requestAnimationFrame: () => 0,
  window: {
    EFRGame: game,
    EFRLoadout: { render() {} },
    EFRItemIcons: {
      markup: item => `<i data-icon="${item.kind}:${item.spellId || item.behaviorId || ""}"></i>`,
    },
  },
};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(read("efr_magic.js"), sandbox);
const magic = sandbox.window.EFRMagic;
check("efr_magic exposes staff detail / mount APIs",
  typeof magic?.staffDetailHtml === "function" &&
  typeof magic?.mountStaffEditor === "function" &&
  typeof magic?.staffEditorDirty === "function");

const staff = {
  name: "炎の杖", kind: "weapon", slotType: "weapon",
  magicStaff: true, damage: 24, range: 330, cooldown: 1.2,
  durability: 90, maxDurability: 90, weight: 2, slots: 2,
  lockedSpells: ["fire"],
  spells: [{ id: "fire" }],
  construction: [
    { kind: "behavior", id: "homing" },
    { kind: "spell", id: "fire" },
    { kind: "spell", id: "wind" },
  ],
};

/* ---- 詳細タブ: Noita式ステータス＋スロット ---- */
const detail = magic.staffDetailHtml(staff);
for (const label of ["シャッフル", "呪文/詠唱", "詠唱遅延",
  "リチャージ", "消費MP", "MP最大", "MP回復", "容量", "拡散",
  "射程", "攻撃力", "耐久", "重量"]) {
  check(`detail shows Noita stat ${label}`, detail.includes(label));
}
// homing 8MP/+.04 + fire 18MP/1.0 + wind 10MP/.5
check("detail stat values are the real EFR values",
  detail.includes("1.54秒") &&          // 詠唱遅延 = 詠唱時間合計
  detail.includes("0.00秒") &&          // リチャージなし
  detail.includes("36MP") &&            // 消費MP合計
  detail.includes("80 / 100") &&        // 術者MP 現在/最大
  detail.includes("3.0秒ごとに+1") &&   // 魔術師MP回復
  detail.includes("なし") &&            // シャッフルなし
  detail.includes("3 / 上限なし") &&    // 容量
  detail.includes("0°"),                // 拡散
  detail.slice(0, 600));
const slotAt = name => detail.indexOf(name);
check("slots are in construction order with order badges",
  slotAt("[ホーミング]") >= 0 &&
  slotAt("[ホーミング]") < slotAt("ファイア") &&
  slotAt("ファイア") < slotAt("ウィンド") &&
  detail.includes('efrStaffSlotOrder">1<') &&
  detail.includes('efrStaffSlotOrder">2<') &&
  detail.includes('efrStaffSlotOrder">3<'));
check("spell and behavior slots are distinguished, locked is marked",
  detail.includes('efrStaffSlot behavior') &&
  detail.includes('efrStaffSlot spell locked') &&
  detail.includes("挙動") &&
  detail.includes("魔法・固定"));
check("slots carry icons and per-node MP/time",
  detail.includes('data-icon="behaviorPart:homing"') &&
  detail.includes('data-icon="spellPart:fire"') &&
  detail.includes("8MP / +0.04秒") &&
  detail.includes("18MP / 1.00秒"));

const blank = {
  name: "魔法の杖", kind: "weapon", magicStaff: true,
  range: 330, spells: [], construction: [],
};
const blankDetail = magic.staffDetailHtml(blank);
check("blank staff detail shows 魔法なし and zero capacity",
  blankDetail.includes("魔法なし") &&
  blankDetail.includes("0 / 上限なし"));

/* ---- 編集タブ: 埋め込み・往復保持・保存/キャンセル ---- */
const mount = new FakeEl();
let saved = 0, cancelled = 0;
const callbacks = {
  onSave: () => { saved++; },
  onCancel: () => { cancelled++; },
};
check("mountStaffEditor embeds the editor window",
  magic.mountStaffEditor(mount, staff, callbacks) === true &&
  mount.children.length === 1 &&
  mount.children[0].className === "efrStaffEditorWindow");
const editorWindow = mount.children[0];
const panel = registry.get("efrStaffEditor");
check("standalone overlay stays hidden while embedded",
  panel.classList.contains("hidden"));
check("editor guide keeps only the result rule",
  editorWindow.innerHTML.includes("挙動は次の魔法に適用") &&
  editorWindow.innerHTML.includes("解除でパーツは手元に戻る") &&
  !editorWindow.innerHTML.includes("装備できるのは"));

const click = closestMap => {
  const target = { id: "", closest: sel => closestMap[sel] || null };
  for (const fn of editorWindow.listeners.click || []) fn({ target });
};
check("not dirty right after mount", magic.staffEditorDirty(staff) === false);
click({ "[data-staff-remove]": { dataset: { staffRemove: "2" } } });
check("dirty after removing a node in the edit tab",
  magic.staffEditorDirty(staff) === true);
// タブ往復相当: 詳細表示を挟んで再マウントしても編集が残る。
magic.staffDetailHtml(staff);
const mount2 = new FakeEl();
magic.mountStaffEditor(mount2, staff, callbacks);
check("remounting the same staff keeps unsaved edits",
  mount2.children[0] === editorWindow &&
  magic.staffEditorDirty(staff) === true &&
  !registry.get("efrStaffEditorNodes").innerHTML.includes("ウィンド"));
click({ "[data-staff-editor-cancel]": { dataset: {} } });
check("cancel returns via onCancel and discards edits",
  cancelled === 1 &&
  magic.staffEditorDirty(staff) === false &&
  editorWindow.parentElement === panel &&
  staff.construction.length === 3);

const mount3 = new FakeEl();
magic.mountStaffEditor(mount3, staff, callbacks);
click({ "[data-staff-remove]": { dataset: { staffRemove: "2" } } });
click({ "[data-staff-editor-save]": { dataset: {} } });
check("save in edit tab persists and returns via onSave",
  saved === 1 &&
  staff.construction.length === 2 &&
  save.stash.some(i => i.kind === "spellPart" && i.spellId === "wind") &&
  editorWindow.parentElement === panel,
  JSON.stringify({ c: staff.construction, stash: save.stash }));
const afterSave = magic.staffDetailHtml(staff);
check("detail after save shows the new set",
  !afterSave.includes("ウィンド") &&
  afterSave.includes("2 / 上限なし"));

/* ---- タブ配線（hub）と見た目（css） ---- */
const hub = read("efr_hub.js");
check("staff detail has 詳細/編集 tabs",
  hub.includes('data-action="weaponStaffTab" data-tab="detail"') &&
  hub.includes('data-action="weaponStaffTab" data-tab="edit"') &&
  hub.includes("efrStaffDetailTabs") &&
  hub.includes("aria-selected"));
check("detail tab renders slots, edit tab mounts the editor",
  hub.includes("staffDetailHtml") &&
  hub.includes("mountStaffEditor") &&
  hub.includes("efrStaffEditorMount") &&
  hub.includes("未保存の編集あり"));
check("old separate editor transition is gone",
  !hub.includes("weaponStaffEdit") &&
  !hub.includes("魔法を編集"));
check("opening detail starts on 詳細, closing discards edits",
  (hub.match(/weaponDetailStaffTab="detail"/g) || []).length >= 3 &&
  hub.includes("closeStaffEditor"));
check("staff detail does not show the unused 射撃間隔",
  hub.includes("杖の cooldown は詠唱に使われない"));

const css = read("style.css");
check("tab and slot styles exist (flex strip, behavior/locked/mount)",
  css.includes(".efrStaffDetailTabs") &&
  css.includes(".efrStaffNoitaStats") &&
  css.includes(".efrStaffSlots") &&
  css.includes(".efrStaffSlot.behavior") &&
  css.includes(".efrStaffSlot.locked") &&
  css.includes(".efrStaffEditorMount .efrStaffEditorWindow"));

/* ---- 挙動パーツ専用アイコン ---- */
import { existsSync } from "node:fs";
const behaviorIds = Object.keys(magic.BEHAVIOR_PARTS);
check("every behavior part has a dedicated icon asset",
  behaviorIds.length === 16 &&
  behaviorIds.every(id =>
    existsSync(join(ROOT, "assets/items/svg/icon", `behavior_${id}.svg`))),
  behaviorIds.join(","));
const gameJs = read("game.js");
check("item icon key routes behavior parts to dedicated icons",
  gameJs.includes("EFR_BEHAVIOR_ICON_ASSETS") &&
  gameJs.includes('return "behavior_"+item.behaviorId'));
check("editor choices and nodes show behavior icons too",
  read("efr_magic.js").includes("behaviorIconMarkup(part.id)") &&
  read("efr_magic.js").includes("behaviorIconMarkup(node.id)"));

/* ---- キャッシュ版数 ---- */
const index = read("index.html");
const versionOf = file => {
  const m = index.match(new RegExp(
    file.replace(".", "\\.") + "\\?v=(\\d{8})-(\\d+)"));
  return m ? [m[1], +m[2]] : null;
};
const atLeast = (file, date, n) => {
  const v = versionOf(file);
  return Boolean(v) && (v[0] > date || (v[0] === date && v[1] >= n));
};
check("cache versions bumped for touched files",
  atLeast("style.css", "20261213", 2) &&
  atLeast("efr_hub.js", "20261213", 2) &&
  atLeast("efr_magic.js", "20261213", 3) &&
  atLeast("game.js", "20261213", 2),
  ["style.css", "efr_hub.js", "efr_magic.js", "game.js"]
    .map(f => f + "=" + JSON.stringify(versionOf(f))).join(" "));

console.log(`\nstaff_detail_tabs_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
