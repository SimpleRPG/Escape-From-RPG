#!/usr/bin/env node
// Staff behavior parts smoke (2026-12-13, Kiria):
// 「挙動パーツもちゃんとパーツにして？なんで持ってないのに付けれるの？
//  あと削除じゃなくて解除では？杖に魔法を装備するのよ？」
// 挙動パーツは魔法パーツと同型のアイテム（kind:"behaviorPart"）で、
// 持っているものだけ杖に装備でき、解除で手元に戻る。装備・解除は
// 保存ボタンなしでその場で反映される（2026-12-13 きりあ:
// 「解除ボタン機能してるか？保存押しても機能しないしそもそも
// 保存ボタン要らなくない？解除してもインベントリにそのパーツ
// 入ってないよな？」）。既存セーブの杖に付いている挙動は、
// 開いて閉じるだけでは消費も返却もされない。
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
  "efrStaffEditorBehaviors", "efrStaffEditorStatus",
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
  magic.behaviorCatalog().length === 21,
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

// 2) 保存・キャンセルボタンは無い。開いて閉じるだけでは
//    既存の挙動は消えず、パーツも増減しない。
check("editor has no save/cancel buttons (immediate apply)",
  !editorHtml.includes("data-staff-editor-save") &&
  !editorHtml.includes("data-staff-editor-cancel") &&
  !editorHtml.includes(">保存</button>") &&
  editorHtml.includes("その場で反映"));
magic.closeStaffEditor();
check("existing staff behavior survives open+close (save compat)",
  JSON.stringify(staff.construction) ===
    JSON.stringify([
      { kind: "behavior", id: "homing" },
      { kind: "spell", id: "fire" },
    ]) &&
  save.stash.length === 0,
  JSON.stringify({ c: staff.construction, stash: save.stash }));

// 3) 解除はその場で反映され、挙動パーツが戻し先（拠点では
//    倉庫）へすぐ入る。保存操作は要らない。
magic.openStaffEditor(staff);
logs.length = 0;
click({ "[data-staff-remove]": { dataset: { staffRemove: "0" } } });
check("unequip applies immediately and returns the part to stash",
  behaviorPartsInStash("homing") === 1 &&
  JSON.stringify(staff.construction) ===
    JSON.stringify([{ kind: "spell", id: "fire" }]) &&
  registry.get("efrStaffEditorStatus").textContent
    .includes("倉庫に戻しました") &&
  logs.some(m => m.includes("倉庫に戻しました")),
  JSON.stringify({ c: staff.construction, stash: save.stash, logs }));

// 4) 持っているパーツだけ装備候補に出て、装備でその場で消費される。
check("owned behavior part is offered, unowned ones are not",
  behaviorsHtml().includes('data-staff-add-behavior="homing"') &&
  !behaviorsHtml().includes('data-staff-add-behavior="split"') &&
  behaviorsHtml().includes("パーツ×1"),
  behaviorsHtml().slice(0, 300));
registry.get("efrStaffEditorInsertIndex").value = "0";
click({ "[data-staff-add-behavior]": { dataset: { staffAddBehavior: "homing" } } });
check("equipping consumes the held part immediately",
  behaviorPartsInStash("homing") === 0 &&
  staff.construction[0]?.kind === "behavior" &&
  staff.construction[0]?.id === "homing",
  JSON.stringify({ c: staff.construction, stash: save.stash }));

// 5) 持っていないパーツは、候補に無くても装備できない（ stale UI 対策）。
registry.get("efrStaffEditorInsertIndex").value = "0";
logs.length = 0;
click({ "[data-staff-add-behavior]": { dataset: { staffAddBehavior: "split" } } });
check("equipping an unowned part is refused with a reason",
  logs.some(m => m.includes("挙動パーツが足りません")) &&
  !staff.construction.some(n => n.id === "split") &&
  save.stash.length === 0,
  JSON.stringify({ c: staff.construction, stash: save.stash, logs }));

// 6) 全解除はその場で魔法も挙動もパーツに戻す。魔法を全部
//    解除した空の杖もそのまま保たれる（復活しない）。
save.stash.push({
  name: "アイス", kind: "spellPart", spellId: "ice",
  slots: 1, weight: .1, gridW: 1, gridH: 1,
});
click({ "[data-staff-editor-clear]": { dataset: {} } });
check("全解除 returns both spell and behavior parts immediately",
  save.stash.some(i => i.kind === "spellPart" && i.spellId === "fire") &&
  behaviorPartsInStash("homing") === 1 &&
  staff.construction.length === 0 &&
  staff.spells.length === 0,
  JSON.stringify({ c: staff.construction, stash: save.stash }));
check("blank staff stays blank in detail (no resurrection)",
  magic.staffDetailHtml(staff).includes("魔法なし") &&
  staff.construction.length === 0);
registry.get("efrStaffEditorInsertIndex").value = "0";
click({ "[data-staff-add-spell]": { dataset: { staffAddSpell: "ice" } } });
check("re-equipping on a blank staff consumes the part",
  JSON.stringify(staff.construction) ===
    JSON.stringify([{ kind: "spell", id: "ice" }]) &&
  !save.stash.some(i => i.kind === "spellPart" && i.spellId === "ice"),
  JSON.stringify({ c: staff.construction, stash: save.stash }));

// 7) 挙動だけ残して魔法を解除しても、挙動は消えず魔法も
//    復活しない。詳細表示にもそのまま出る。
registry.get("efrStaffEditorInsertIndex").value = "1";
click({ "[data-staff-add-behavior]": { dataset: { staffAddBehavior: "homing" } } });
click({ "[data-staff-remove]": { dataset: { staffRemove: "0" } } });
check("behavior-only staff is kept as-is",
  JSON.stringify(staff.construction) ===
    JSON.stringify([{ kind: "behavior", id: "homing" }]) &&
  staff.spells.length === 0 &&
  save.stash.some(i => i.kind === "spellPart" && i.spellId === "ice") &&
  magic.staffDetailHtml(staff).includes("[ホーミング]") &&
  staff.construction.length === 1,
  JSON.stringify({ c: staff.construction, stash: save.stash }));
click({ "[data-staff-editor-clear]": { dataset: {} } });
check("全解除 on behavior-only staff returns the behavior part",
  staff.construction.length === 0 &&
  behaviorPartsInStash("homing") === 1,
  JSON.stringify({ c: staff.construction, stash: save.stash }));
magic.closeStaffEditor();

// 8) 探索中は解除したパーツがバッグ（player.loot）へ入る。
//    バッグに空きが無ければ解除ごと行われない。
save.raidActive = true;
game.player.loot = [];
const raidStaff = {
  name: "魔法の杖", kind: "weapon", magicStaff: true,
  damage: 24, range: 330, durability: 90, maxDurability: 90,
  weight: 2, slots: 2,
  spells: [{ id: "fire" }],
  construction: [
    { kind: "behavior", id: "homing" },
    { kind: "spell", id: "fire" },
  ],
};
const stashBefore = save.stash.length;
magic.openStaffEditor(raidStaff, { source: "loot" });
click({ "[data-staff-remove]": { dataset: { staffRemove: "0" } } });
check("unequip in raid returns the part to the bag immediately",
  game.player.loot.some(
    i => i.kind === "behaviorPart" && i.behaviorId === "homing") &&
  save.stash.length === stashBefore &&
  registry.get("efrStaffEditorStatus").textContent
    .includes("バッグに戻しました"),
  JSON.stringify({ loot: game.player.loot, logs }));
sandbox.window.EFRGrid = {
  canFit: () => false,
  carryShape: { count: 1, cols: 1 },
  flash() {},
};
logs.length = 0;
click({ "[data-staff-remove]": { dataset: { staffRemove: "0" } } });
check("unequip is refused when the bag has no room (nothing moves)",
  JSON.stringify(raidStaff.construction) ===
    JSON.stringify([{ kind: "spell", id: "fire" }]) &&
  game.player.loot.length === 1 &&
  logs.some(m => m.includes("バッグにパーツを戻す空きがありません")),
  JSON.stringify({ c: raidStaff.construction, loot: game.player.loot, logs }));
delete sandbox.window.EFRGrid;
magic.closeStaffEditor();
save.raidActive = false;

// 9) 拠点で倉庫に空きが無ければ、全解除も一部だけ進まず
//    全部行われない。
sandbox.window.EFRGrid = { canFit: () => false, flash() {} };
sandbox.window.EFRHub = { storageCapacity: () => 1 };
const fullStaff = {
  name: "魔法の杖", kind: "weapon", magicStaff: true,
  damage: 24, range: 330, durability: 90, maxDurability: 90,
  weight: 2, slots: 2,
  spells: [{ id: "fire" }],
  construction: [
    { kind: "behavior", id: "homing" },
    { kind: "spell", id: "fire" },
  ],
};
const stashBeforeFull = save.stash.length;
magic.openStaffEditor(fullStaff, { source: "stash" });
logs.length = 0;
click({ "[data-staff-editor-clear]": { dataset: {} } });
check("全解除 is all-or-nothing when the stash has no room",
  fullStaff.construction.length === 2 &&
  save.stash.length === stashBeforeFull &&
  logs.some(m => m.includes("倉庫にパーツを戻す空きがありません")),
  JSON.stringify({ c: fullStaff.construction, logs }));
delete sandbox.window.EFRGrid;
delete sandbox.window.EFRHub;
magic.closeStaffEditor();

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
  atLeast("efr_magic.js", "20261213", 4) &&
  atLeast("efr_base_integration.js", "20261213", 1) &&
  atLeast("efr_market.js", "20261213", 1) &&
  atLeast("game.js", "20261213", 1) &&
  atLeast("efr_raid_inventory.css", "20261213", 2),
  ["efr_magic.js", "efr_base_integration.js", "efr_market.js",
   "game.js", "efr_raid_inventory.css"]
    .map(f => f + "=" + JSON.stringify(versionOf(f))).join(" "));

console.log(`\nstaff_behavior_parts_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
