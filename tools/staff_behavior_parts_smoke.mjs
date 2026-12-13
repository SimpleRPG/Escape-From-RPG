#!/usr/bin/env node
// Staff behavior parts smoke (2026-12-13, Kiria):
// 「挙動パーツもちゃんとパーツにして？なんで持ってないのに付けれるの？
//  あと削除じゃなくて解除では？杖に魔法を装備するのよ？」
// 挙動パーツは魔法パーツと同型のアイテム（kind:"behaviorPart"）で、
// 持っているものだけ杖に装備でき、解除で手元に戻る。既存セーブの
// 杖に付いている挙動は、開いて保存するだけでは消費も返却もされない。
// 実コード（efr_magic.js 全体）を DOM スタブ上で実行して確かめる。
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
class FakeEl {
  constructor(tag = "div") {
    this.tagName = tag;
    this.id = "";
    this.className = "";
    this.dataset = {};
    this.style = {};
    this.children = [];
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
  }
  set innerHTML(v) { this._html = String(v); }
  get innerHTML() { return this._html; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  appendChild(el) {
    this.children.push(el);
    if (el.id) registry.set(el.id, el);
    return el;
  }
  querySelector() { return new FakeEl(); }
  querySelectorAll() { return []; }
  remove() {}
}
const registry = new Map();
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
  player: { mp: 100, maxMP: 100, maxHp: 100, hp: 100, loot: [] },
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
  },
};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(read("efr_magic.js"), sandbox);
const magic = sandbox.window.EFRMagic;
check("efr_magic loads and exposes behavior catalog",
  Array.isArray(magic?.behaviorCatalog?.()) &&
  magic.behaviorCatalog().length === 16,
  JSON.stringify(magic?.behaviorCatalog?.()?.length));

const click = closestMap => {
  const target = {
    id: "",
    closest: sel => closestMap[sel] || null,
  };
  // 編集窓は単独パネルと詳細タブの間を移動する1要素。
  const panel = registry.get("efrStaffEditor");
  const editorWindow = panel?.children?.[0];
  for (const fn of editorWindow?.listeners.click || []) fn({ target });
};
const behaviorsHtml = () => registry.get("efrStaffEditorBehaviors").innerHTML;
const nodesHtml = () => registry.get("efrStaffEditorNodes").innerHTML;
const behaviorPartsInStash = id => save.stash.filter(
  item => item.kind === "behaviorPart" && item.behaviorId === id).length;

// 既存セーブの杖: 挙動（ホーミング）＋魔法（ファイア）が付いている。
const staff = {
  name: "魔法の杖", kind: "weapon", slotType: "weapon",
  magicStaff: true, damage: 24, range: 330, cooldown: 1.2,
  durability: 90, maxDurability: 90, weight: 2, slots: 2,
  spells: [{ id: "fire" }],
  construction: [
    { kind: "behavior", id: "homing" },
    { kind: "spell", id: "fire" },
  ],
};

// 1) 持っていない挙動パーツは装備候補に出ない。解除表記であること。
magic.openStaffEditor(staff);
const panel = registry.get("efrStaffEditor");
check("staff editor panel created", Boolean(panel));
check("unowned behavior parts are not offered for equip",
  !behaviorsHtml().includes("data-staff-add-behavior") &&
  behaviorsHtml().includes("挙動パーツがありません"),
  behaviorsHtml().slice(0, 200));
check("node removal is labelled 解除, not 削除",
  nodesHtml().includes(">解除</button>") &&
  !nodesHtml().includes("削除"),
  nodesHtml().slice(0, 300));
const editorHtml = panel.children[0]?.innerHTML || "";
check("panel uses 装備 / 全解除 wording",
  editorHtml.includes("魔法を装備") &&
  editorHtml.includes("挙動パーツを装備") &&
  editorHtml.includes("全解除") &&
  !editorHtml.includes("全消去"));

// 2) 開いてそのまま保存: 既存の挙動は消えず、パーツも増減しない。
check("save without changes succeeds", magic.saveStaffEditor() === true);
check("existing staff behavior survives open+save (save compat)",
  JSON.stringify(staff.construction) ===
    JSON.stringify([
      { kind: "behavior", id: "homing" },
      { kind: "spell", id: "fire" },
    ]) &&
  save.stash.length === 0,
  JSON.stringify({ c: staff.construction, stash: save.stash }));

// 3) 解除すると挙動パーツが手元に戻る。
magic.openStaffEditor(staff);
click({ "[data-staff-remove]": { dataset: { staffRemove: "0" } } });
check("save after unequip succeeds", magic.saveStaffEditor() === true);
check("unequipped behavior returns as a part item",
  behaviorPartsInStash("homing") === 1 &&
  JSON.stringify(staff.construction) ===
    JSON.stringify([{ kind: "spell", id: "fire" }]),
  JSON.stringify({ c: staff.construction, stash: save.stash }));

// 4) 持っているパーツだけ装備候補に出て、装備で消費される。
magic.openStaffEditor(staff);
check("owned behavior part is offered, unowned ones are not",
  behaviorsHtml().includes('data-staff-add-behavior="homing"') &&
  !behaviorsHtml().includes('data-staff-add-behavior="split"') &&
  behaviorsHtml().includes("パーツ×1"),
  behaviorsHtml().slice(0, 300));
registry.get("efrStaffEditorInsertIndex").value = "0";
click({ "[data-staff-add-behavior]": { dataset: { staffAddBehavior: "homing" } } });
check("save after equip succeeds", magic.saveStaffEditor() === true);
check("equipping consumes the held part",
  behaviorPartsInStash("homing") === 0 &&
  staff.construction[0]?.kind === "behavior" &&
  staff.construction[0]?.id === "homing",
  JSON.stringify({ c: staff.construction, stash: save.stash }));

// 5) 持っていないパーツは、候補に無くても装備できない（ stale UI 対策）。
magic.openStaffEditor(staff);
registry.get("efrStaffEditorInsertIndex").value = "0";
logs.length = 0;
click({ "[data-staff-add-behavior]": { dataset: { staffAddBehavior: "split" } } });
check("equipping an unowned part is refused with a reason",
  logs.some(m => m.includes("挙動パーツが足りません")),
  logs.join(" / "));
check("save after refused equip keeps construction unchanged",
  magic.saveStaffEditor() === true &&
  !staff.construction.some(n => n.id === "split") &&
  save.stash.length === 0,
  JSON.stringify({ c: staff.construction, stash: save.stash }));

// 6) 全解除で魔法も挙動もパーツに戻る（魔法を装備し直せる）。
save.stash.push({
  name: "アイス", kind: "spellPart", spellId: "ice",
  slots: 1, weight: .1, gridW: 1, gridH: 1,
});
magic.openStaffEditor(staff);
click({ "[data-staff-editor-clear]": { dataset: {} } });
registry.get("efrStaffEditorInsertIndex").value = "0";
click({ "[data-staff-add-spell]": { dataset: { staffAddSpell: "ice" } } });
check("save after 全解除 + re-equip succeeds",
  magic.saveStaffEditor() === true);
check("全解除 returns both spell and behavior parts",
  save.stash.some(i => i.kind === "spellPart" && i.spellId === "fire") &&
  behaviorPartsInStash("homing") === 1 &&
  JSON.stringify(staff.construction) ===
    JSON.stringify([{ kind: "spell", id: "ice" }]),
  JSON.stringify({ c: staff.construction, stash: save.stash }));

/* ---- 入手経路の配線（魔法パーツと同型） ---- */
const base = read("efr_base_integration.js");
const market = read("efr_market.js");
const gameJs = read("game.js");
check("magic shop sells behavior parts like spell parts (offer + sold stock)",
  base.includes("behaviorOffer") &&
  base.includes("pickBehaviorOffer") &&
  base.includes('"behaviorpart:"+behaviorId') &&
  base.includes("product.behaviorPartId"));
check("dismantling a staff ejects behavior parts too",
  /node\?\.kind!=="behavior"/.test(base) &&
  base.includes('kind:"behaviorPart"'));
check("market trades behavior parts on the spell-part shelf",
  market.includes('kind:"behaviorPart"') &&
  market.includes('behaviorPart:"挙動パーツ"') &&
  market.includes('"behaviorPart:"+String(item.behaviorId'));
check("bag type label shows 挙動パーツ",
  gameJs.includes('item.kind==="behaviorPart"') &&
  gameJs.includes('"挙動パーツ"'));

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
  atLeast("efr_magic.js", "20261213", 1) &&
  atLeast("efr_base_integration.js", "20261213", 1) &&
  atLeast("efr_market.js", "20261213", 1) &&
  atLeast("game.js", "20261213", 1) &&
  atLeast("efr_raid_inventory.css", "20261213", 2),
  ["efr_magic.js", "efr_base_integration.js", "efr_market.js",
   "game.js", "efr_raid_inventory.css"]
    .map(f => f + "=" + JSON.stringify(versionOf(f))).join(" "));

console.log(`\nstaff_behavior_parts_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
