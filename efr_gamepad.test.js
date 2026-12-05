/*
 * efr_gamepad.test.js — efr_gamepad.js の純粋な入力コアの単体テスト。
 * 実行: node efr_gamepad.test.js
 * ブラウザ・ゲーム側グローバルは使わず、偽のゲームパッド
 * （ボタン状態を時刻で脚本化したスタブ）で入力層だけを検証する。
 */
"use strict";

const assert = require("node:assert");
const core = require("./efr_gamepad.js");
const { BTN, AXIS, applyRadialDeadzone, createButtonTracker, ModalParts, gradModalAdapter,
  moveCell, stepQuantity, pickNeighbor, pickNeighborFromPoint, firstFitCell, createDirectionRepeater,
  stickScrollDelta, scrollFollowStep } = core;

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok - " + name);
}

/* ---------- 標準マッピングのインデックス ---------- */
check("standard mapping indices", () => {
  assert.strictEqual(BTN.CROSS, 0);
  assert.strictEqual(BTN.CIRCLE, 1);
  assert.strictEqual(BTN.SQUARE, 2);
  assert.strictEqual(BTN.TRIANGLE, 3);
  assert.strictEqual(BTN.L1, 4);
  assert.strictEqual(BTN.R1, 5);
  assert.strictEqual(BTN.L2, 6);
  assert.strictEqual(BTN.R2, 7);
  assert.strictEqual(BTN.CREATE, 8);
  assert.strictEqual(BTN.OPTIONS, 9);
  assert.strictEqual(BTN.DPAD_UP, 12);
  assert.strictEqual(BTN.DPAD_DOWN, 13);
  assert.strictEqual(BTN.DPAD_LEFT, 14);
  assert.strictEqual(BTN.DPAD_RIGHT, 15);
  assert.deepStrictEqual(AXIS, { LX: 0, LY: 1, RX: 2, RY: 3 });
});

/* ---------- 放射状デッドゾーン ---------- */
check("deadzone: neutral and inside are inactive", () => {
  assert.deepStrictEqual(applyRadialDeadzone(0, 0, 0.25), { x: 0, y: 0, magnitude: 0, active: false });
  assert.strictEqual(applyRadialDeadzone(0.1, -0.2, 0.25).active, false);
  assert.strictEqual(applyRadialDeadzone(0.25, 0, 0.25).active, false);
});

check("deadzone: full deflection saturates to 1", () => {
  const r = applyRadialDeadzone(1, 0, 0.25);
  assert.strictEqual(r.active, true);
  assert.ok(Math.abs(r.x - 1) < 1e-9 && Math.abs(r.magnitude - 1) < 1e-9);
});

check("deadzone: rescales and preserves direction", () => {
  const r = applyRadialDeadzone(0.3, 0.4, 0.25); // |v| = 0.5 -> scaled 1/3
  assert.ok(Math.abs(r.magnitude - 1 / 3) < 1e-9);
  assert.ok(Math.abs(r.x - 0.2) < 1e-9);
  assert.ok(Math.abs(r.y - 0.8 / 3) < 1e-9);
  const neg = applyRadialDeadzone(-1, 0, 0.25);
  assert.ok(Math.abs(neg.x + 1) < 1e-9);
});

/* ---------- 偽ゲームパッド ---------- */
// Gamepad API の形をしたスタブ。setButton で状態を差し替え、
// readPressed は配線層と同じ読み方（pressed または value>0.4）。
function fakeGamepad() {
  return {
    id: "DualSense Wireless Controller (STANDARD GAMEPAD)",
    mapping: "standard",
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    setButton(index, pressed, value = pressed ? 1 : 0) {
      this.buttons[index] = { pressed, value };
    },
    readPressed() {
      const out = [];
      for (let i = 0; i < 16; i++) {
        const b = this.buttons[i];
        out[i] = !!b && (b.pressed || b.value > 0.4);
      }
      return out;
    }
  };
}

/* ---------- ボタントラッカー：エッジとタップ ---------- */
check("tracker: down/up edges and tap on quick release", () => {
  const pad = fakeGamepad();
  const tracker = createButtonTracker(400);
  let ev = tracker.update(pad.readPressed(), 0);
  assert.deepStrictEqual(ev.down, []);

  pad.setButton(BTN.CIRCLE, true);
  ev = tracker.update(pad.readPressed(), 100);
  assert.deepStrictEqual(ev.down, [BTN.CIRCLE]);
  assert.strictEqual(tracker.isDown(BTN.CIRCLE), true);

  ev = tracker.update(pad.readPressed(), 200); // 保持中は無音
  assert.deepStrictEqual(ev.down, []);
  assert.deepStrictEqual(ev.longPress, []);

  pad.setButton(BTN.CIRCLE, false);
  ev = tracker.update(pad.readPressed(), 300); // 200ms で離した -> tap
  assert.deepStrictEqual(ev.up, [BTN.CIRCLE]);
  assert.deepStrictEqual(ev.tap, [BTN.CIRCLE]);
  assert.strictEqual(tracker.isDown(BTN.CIRCLE), false);
});

/* ---------- ボタントラッカー：長押しとタップの切り分け ---------- */
check("tracker: long-press fires once at threshold and suppresses tap", () => {
  const pad = fakeGamepad();
  const tracker = createButtonTracker(400);

  pad.setButton(BTN.CIRCLE, true);
  let ev = tracker.update(pad.readPressed(), 1000);
  assert.deepStrictEqual(ev.down, [BTN.CIRCLE]);

  ev = tracker.update(pad.readPressed(), 1399); // 399ms: まだ
  assert.deepStrictEqual(ev.longPress, []);

  ev = tracker.update(pad.readPressed(), 1400); // 400ms: 長押し成立
  assert.deepStrictEqual(ev.longPress, [BTN.CIRCLE]);

  ev = tracker.update(pad.readPressed(), 1500); // 2回は出ない
  assert.deepStrictEqual(ev.longPress, []);

  pad.setButton(BTN.CIRCLE, false);
  ev = tracker.update(pad.readPressed(), 1600); // 長押し後の解放は tap にならない
  assert.deepStrictEqual(ev.up, [BTN.CIRCLE]);
  assert.deepStrictEqual(ev.tap, []);
});

check("tracker: buttons are independent; analog trigger value counts", () => {
  const pad = fakeGamepad();
  const tracker = createButtonTracker(400);
  pad.setButton(BTN.R2, false, 0.8); // pressed=false でも value>0.4 で押下扱い
  pad.setButton(BTN.CROSS, true);
  const ev = tracker.update(pad.readPressed(), 0);
  assert.deepStrictEqual(ev.down.sort(), [BTN.CROSS, BTN.R2].sort());
  assert.strictEqual(tracker.isDown(BTN.R2), true);
  assert.strictEqual(tracker.isDown(BTN.SQUARE), false);
});

/* ---------- モーダル部品の契約（P3336 正本） ---------- */
check("modalInitialFocus contract", () => {
  assert.strictEqual(ModalParts.modalInitialFocus(1), 1);
  assert.strictEqual(ModalParts.modalInitialFocus(0), -1);
});

check("modalFocusMove wraps with count=2 and handles count=0", () => {
  assert.strictEqual(ModalParts.modalFocusMove(0, 1, 2), 1);
  assert.strictEqual(ModalParts.modalFocusMove(1, 1, 2), 0);
  assert.strictEqual(ModalParts.modalFocusMove(1, -1, 2), 0);
  assert.strictEqual(ModalParts.modalFocusMove(0, -1, 2), 1);
  assert.strictEqual(ModalParts.modalFocusMove(0, 0, 2), 0);
  assert.strictEqual(ModalParts.modalFocusMove(1, 1, 0), 0);
});

check("modalActionCode contract", () => {
  assert.strictEqual(ModalParts.modalActionCode(0), 1);
  assert.strictEqual(ModalParts.modalActionCode(1), 2);
  assert.strictEqual(ModalParts.modalActionCode(2), 0);
  assert.strictEqual(ModalParts.modalActionCode(-1), 0);
});

/* ---------- gradModalAdapter（偽ホストで枠の振る舞い） ---------- */
function fakeHost({ open = true, offer = 1 } = {}) {
  return {
    calls: [],
    isOpen() { return open; },
    hasOffer() { return offer; },
    closeModal() { this.calls.push("close"); open = false; },
    acceptOffer() { this.calls.push("accept"); open = false; },
    setOpen(v) { open = v; }
  };
}

check("adapter: initial focus is accept when an offer exists; confirm accepts", () => {
  const host = fakeHost({ offer: 1 });
  const adapter = gradModalAdapter(host, ModalParts);
  const code = adapter.onConfirm();
  assert.strictEqual(code, 2);
  assert.deepStrictEqual(host.calls, ["accept"]);
});

check("adapter: nav wraps to close; confirm closes; gate reports change", () => {
  const host = fakeHost({ offer: 1 });
  const adapter = gradModalAdapter(host, ModalParts);
  assert.strictEqual(adapter.onNav(1), 1);  // 1 -> 0 へ動いた
  assert.strictEqual(adapter.onNav(0), 0);  // 動かないので門は 0
  const code = adapter.onConfirm();
  assert.strictEqual(code, 1);
  assert.deepStrictEqual(host.calls, ["close"]);
});

check("adapter: closed modal -> nav and confirm are inert", () => {
  const host = fakeHost({ open: false, offer: 1 });
  const adapter = gradModalAdapter(host, ModalParts);
  assert.strictEqual(adapter.onNav(1), 0);
  assert.strictEqual(adapter.onConfirm(), 0);
  assert.deepStrictEqual(host.calls, []);
});

check("adapter: no offer -> initial focus -1 -> confirm is a no-op code", () => {
  const host = fakeHost({ offer: 0 });
  const adapter = gradModalAdapter(host, ModalParts);
  assert.strictEqual(adapter.onConfirm(), 0);
  assert.deepStrictEqual(host.calls, []);
});

/* ---------- グリッド移動（pad-5 の物差し：端でクランプ） ---------- */
check("moveCell: moves inside and clamps at every edge", () => {
  assert.deepStrictEqual(moveCell({ x: 1, y: 1 }, "right", 4, 3), { x: 2, y: 1, crossed: false });
  assert.deepStrictEqual(moveCell({ x: 1, y: 1 }, "up", 4, 3), { x: 1, y: 0, crossed: false });
  assert.deepStrictEqual(moveCell({ x: 0, y: 0 }, "left", 4, 3), { x: 0, y: 0, crossed: true });
  assert.deepStrictEqual(moveCell({ x: 0, y: 0 }, "up", 4, 3), { x: 0, y: 0, crossed: true });
  assert.deepStrictEqual(moveCell({ x: 3, y: 2 }, "right", 4, 3), { x: 3, y: 2, crossed: true });
  assert.deepStrictEqual(moveCell({ x: 3, y: 2 }, "down", 4, 3), { x: 3, y: 2, crossed: true });
  assert.deepStrictEqual(moveCell({ x: 0, y: 2 }, "down", 4, 3), { x: 0, y: 2, crossed: true });
});

check("moveCell: single-cell grid crosses in all directions; bad input is inert", () => {
  for (const d of ["up", "down", "left", "right"]) {
    assert.deepStrictEqual(moveCell({ x: 0, y: 0 }, d, 1, 1), { x: 0, y: 0, crossed: true });
  }
  assert.deepStrictEqual(moveCell({ x: 0, y: 0 }, "nope", 4, 3), { x: 0, y: 0, crossed: false });
  assert.deepStrictEqual(moveCell({ x: 0, y: 0 }, "right", 0, 3), { x: 0, y: 0, crossed: false });
});

/* ---------- 個数ステッパ（pad-11 の物差し） ---------- */
check("stepQuantity: up +1 / down -1 / left -10 / right +10", () => {
  assert.strictEqual(stepQuantity(5, "up", 20), 6);
  assert.strictEqual(stepQuantity(5, "down", 20), 4);
  assert.strictEqual(stepQuantity(15, "left", 20), 5);
  assert.strictEqual(stepQuantity(5, "right", 20), 15);
});

check("stepQuantity: clamps to [1, stack]", () => {
  assert.strictEqual(stepQuantity(1, "down", 20), 1);
  assert.strictEqual(stepQuantity(3, "left", 20), 1);
  assert.strictEqual(stepQuantity(20, "up", 20), 20);
  assert.strictEqual(stepQuantity(15, "right", 20), 20);
  assert.strictEqual(stepQuantity(1, "right", 1), 1);
  assert.strictEqual(stepQuantity(1, "up", 1), 1);
});

/* ---------- 幾何ナビ ---------- */
check("pickNeighbor: picks the straight neighbour on a uniform lattice", () => {
  const centers = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) centers.push({ x: x * 10, y: y * 10 });
  const at = (x, y) => y * 3 + x;
  assert.strictEqual(pickNeighbor(centers, at(1, 1), "right"), at(2, 1));
  assert.strictEqual(pickNeighbor(centers, at(1, 1), "left"), at(0, 1));
  assert.strictEqual(pickNeighbor(centers, at(1, 1), "up"), at(1, 0));
  assert.strictEqual(pickNeighbor(centers, at(1, 1), "down"), at(1, 2));
  // 端では候補が無く、その場に留まる
  assert.strictEqual(pickNeighbor(centers, at(0, 0), "left"), at(0, 0));
  assert.strictEqual(pickNeighbor(centers, at(2, 2), "down"), at(2, 2));
});

check("pickNeighborFromPoint: enters a list from an outside point", () => {
  const centers = [{ x: 0, y: 100 }, { x: 50, y: 100 }, { x: 100, y: 100 }];
  assert.strictEqual(pickNeighborFromPoint(centers, { x: 48, y: 0 }, "down"), 1);
  assert.strictEqual(pickNeighborFromPoint(centers, { x: 48, y: 200 }, "up"), 1);
  assert.strictEqual(pickNeighborFromPoint(centers, { x: 48, y: 0 }, "up"), -1);
  assert.strictEqual(pickNeighborFromPoint([], { x: 0, y: 0 }, "down"), -1);
});

/* ---------- 自動転送の落下先（firstFitCell） ---------- */
check("firstFitCell: empty grid fits at origin; respects size", () => {
  assert.deepStrictEqual(firstFitCell([], 4, 3, 12, 1, 1), { x: 0, y: 0 });
  assert.deepStrictEqual(firstFitCell([], 4, 3, 12, 2, 2), { x: 0, y: 0 });
  assert.strictEqual(firstFitCell([], 4, 3, 12, 5, 1), null);
  assert.strictEqual(firstFitCell([], 4, 3, 12, 1, 4), null);
});

check("firstFitCell: skips occupied rects and honours the capacity cut-off", () => {
  const occupied = [{ x: 0, y: 0, w: 2, h: 1 }, { x: 2, y: 0, w: 2, h: 1 }];
  assert.deepStrictEqual(firstFitCell(occupied, 4, 3, 12, 1, 1), { x: 0, y: 1 });
  assert.deepStrictEqual(firstFitCell(occupied, 4, 3, 12, 2, 1), { x: 0, y: 1 });
  // 容量10マス（4列×3行だが末尾2マスは存在しない）: y=2 は x<2 のみ
  const low = [{ x: 0, y: 0, w: 4, h: 2 }];
  assert.deepStrictEqual(firstFitCell(low, 4, 3, 10, 2, 1), { x: 0, y: 2 });
  assert.strictEqual(firstFitCell(low, 4, 3, 10, 3, 1), null);
  // 全面占有なら null
  assert.strictEqual(firstFitCell([{ x: 0, y: 0, w: 4, h: 3 }], 4, 3, 12, 1, 1), null);
});

/* ---------- 押し続けリピート ---------- */
check("repeater: fires on press, waits out the delay, then repeats on interval", () => {
  const rep = createDirectionRepeater(330, 160);
  assert.deepStrictEqual(rep.update({ right: true }, 0), ["right"]);   // 押した瞬間
  assert.deepStrictEqual(rep.update({ right: true }, 100), []);        // ディレイ中
  assert.deepStrictEqual(rep.update({ right: true }, 329), []);
  assert.deepStrictEqual(rep.update({ right: true }, 330), ["right"]); // ディレイ明け
  assert.deepStrictEqual(rep.update({ right: true }, 400), []);        // 間隔待ち
  assert.deepStrictEqual(rep.update({ right: true }, 490), ["right"]); // 330+160
  assert.deepStrictEqual(rep.update({ right: false }, 600), []);       // 離す
  assert.deepStrictEqual(rep.update({ right: true }, 700), ["right"]); // 再押下は即時
});

check("repeater: directions are independent; reset clears state", () => {
  const rep = createDirectionRepeater(330, 160);
  assert.deepStrictEqual(rep.update({ right: true, down: true }, 0).sort(), ["down", "right"]);
  assert.deepStrictEqual(rep.update({ right: true }, 50), []); // down は離れたので消える
  rep.reset();
  assert.deepStrictEqual(rep.update({ right: true }, 60), ["right"]);
});

/* ---------- 右スティックのスクロール量 ---------- */
check("stickScrollDelta: deadzone keeps small deflections at zero", () => {
  assert.deepStrictEqual(stickScrollDelta(0, 0, 0.25, 12), { dx: 0, dy: 0 });
  assert.deepStrictEqual(stickScrollDelta(0.1, 0.1, 0.25, 12), { dx: 0, dy: 0 });
  assert.deepStrictEqual(stickScrollDelta(0.25, 0, 0.25, 12), { dx: 0, dy: 0 });
});

check("stickScrollDelta: full deflection saturates; signs follow the axes", () => {
  assert.deepStrictEqual(stickScrollDelta(0, 1, 0.25, 12), { dx: 0, dy: 12 });   // 下 = scrollTop+
  assert.deepStrictEqual(stickScrollDelta(0, -1, 0.25, 12), { dx: 0, dy: -12 }); // 上 = scrollTop-
  assert.deepStrictEqual(stickScrollDelta(1, 0, 0.25, 12), { dx: 12, dy: 0 });   // 右 = scrollLeft+
  assert.deepStrictEqual(stickScrollDelta(-1, 0, 0.25, 12), { dx: -12, dy: 0 }); // 左 = scrollLeft-
});

check("stickScrollDelta: speed is proportional after rescaling", () => {
  // raw 0.625 -> (0.625-0.25)/(1-0.25) = 0.5 -> 半分の速さ
  const half = stickScrollDelta(0, 0.625, 0.25, 12);
  assert.ok(Math.abs(half.dy - 6) < 1e-9 && half.dx === 0);
  const halfNeg = stickScrollDelta(-0.625, 0, 0.25, 12);
  assert.ok(Math.abs(halfNeg.dx + 6) < 1e-9 && halfNeg.dy === 0);
  // 斜めは放射状: (0.6, 0.8) は大きさ 1 で飽和し、向きを保つ
  const diag = stickScrollDelta(0.6, 0.8, 0.25, 10);
  assert.ok(Math.abs(diag.dx - 6) < 1e-9 && Math.abs(diag.dy - 8) < 1e-9);
});

/* ---------- スクロール追従の方向判定 ---------- */
check("scrollFollowStep: fully-outside elements point back toward the view", () => {
  const view = { top: 100, bottom: 300, left: 0, right: 200 };
  // 上に見切れた -> 選択を下へ
  assert.strictEqual(scrollFollowStep({ top: 0, bottom: 60, left: 10, right: 50 }, view), "down");
  assert.strictEqual(scrollFollowStep({ top: 40, bottom: 100, left: 10, right: 50 }, view), "down");
  // 下に見切れた -> 選択を上へ
  assert.strictEqual(scrollFollowStep({ top: 320, bottom: 360, left: 10, right: 50 }, view), "up");
  assert.strictEqual(scrollFollowStep({ top: 300, bottom: 340, left: 10, right: 50 }, view), "up");
  // 左に見切れた -> 右へ / 右に見切れた -> 左へ
  assert.strictEqual(scrollFollowStep({ top: 120, bottom: 160, left: -80, right: -10 }, view), "right");
  assert.strictEqual(scrollFollowStep({ top: 120, bottom: 160, left: 220, right: 260 }, view), "left");
});

check("scrollFollowStep: visible or partially visible needs no follow", () => {
  const view = { top: 100, bottom: 300, left: 0, right: 200 };
  assert.strictEqual(scrollFollowStep({ top: 120, bottom: 160, left: 10, right: 50 }, view), null);
  assert.strictEqual(scrollFollowStep({ top: 80, bottom: 120, left: 10, right: 50 }, view), null);  // 上端が少し出ている
  assert.strictEqual(scrollFollowStep({ top: 280, bottom: 340, left: 10, right: 50 }, view), null); // 下端が少し出ている
  assert.strictEqual(scrollFollowStep(null, view), null);
  assert.strictEqual(scrollFollowStep({ top: 0, bottom: 10, left: 0, right: 10 }, null), null);
});

/* ---------- 配線層スモーク（最小DOMスタブ） ---------- */
// window/document/navigator/requestAnimationFrame を差し替えて
// モジュールを読み直し、rAF コールバックを手で駆動する。
class FakeEl {
  constructor(tag = "div") {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parent = null;
    this.dataset = {};
    this._classes = new Set();
    this._qsa = {};
    this.scrollTop = 0;
    this.scrollLeft = 0;
    this.scrollHeight = 0;
    this.clientHeight = 0;
    this.scrollWidth = 0;
    this.clientWidth = 0;
    this.isConnected = true;
    this._rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    const self = this;
    this.classList = {
      contains: n => self._classes.has(n),
      add: n => self._classes.add(n),
      remove: n => self._classes.delete(n),
      toggle: (n, force) => {
        const on = force === undefined ? !self._classes.has(n) : !!force;
        if (on) self._classes.add(n);
        else self._classes.delete(n);
        return on;
      }
    };
  }
  appendChild(child) {
    child.parent = this;
    this.children.push(child);
    return child;
  }
  contains(el) {
    for (let n = el; n; n = n.parent) if (n === this) return true;
    return false;
  }
  querySelector() { return null; }
  querySelectorAll(sel) { return this._qsa[sel] || []; }
  getAttribute() { return null; }
  getBoundingClientRect() { return this._rect; }
  click() { this.clicked = (this.clicked || 0) + 1; }
}

const byId = new Map();
const docStub = {
  getElementById: id => byId.get(id) || null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: tag => new FakeEl(tag),
  head: new FakeEl("head"),
  body: new FakeEl("body")
};
const winStub = { addEventListener() {}, removeEventListener() {} };
let currentPad = null;
const rafBox = { cb: null };
Object.defineProperty(globalThis, "window", { value: winStub, configurable: true, writable: true });
Object.defineProperty(globalThis, "document", { value: docStub, configurable: true, writable: true });
Object.defineProperty(globalThis, "navigator", {
  value: { getGamepads: () => [currentPad] },
  configurable: true, writable: true
});
Object.defineProperty(globalThis, "requestAnimationFrame", {
  value: cb => { rafBox.cb = cb; },
  configurable: true, writable: true
});
function driveFrames(n) {
  for (let i = 0; i < n; i++) {
    const cb = rafBox.cb;
    rafBox.cb = null;
    assert.ok(cb, "rAF callback must be registered");
    cb();
  }
}
function smokePad(axes) {
  return {
    id: "DualSense Wireless Controller (STANDARD GAMEPAD)",
    mapping: "standard",
    connected: true,
    axes,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
  };
}

delete require.cache[require.resolve("./efr_gamepad.js")];
require("./efr_gamepad.js");

check("smoke: right stick scrolls the inventory panel and the selection follows the viewport", () => {
  const panel = new FakeEl();
  panel.id = "inventoryPanel";
  panel._rect = { top: 100, bottom: 300, left: 0, right: 200, width: 200, height: 200 };
  panel.scrollHeight = 1000;
  panel.clientHeight = 200;
  panel.scrollWidth = 200;
  panel.clientWidth = 200;
  const contents = new FakeEl();
  const cells = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 4; x++) {
      const cell = new FakeEl();
      cell.dataset.gridCellX = String(x);
      cell.dataset.gridCellY = String(y);
      // マスの見かけ位置はパネルの scrollTop に連動する（実レイアウトの物差し）
      cell.getBoundingClientRect = () => {
        const top = 100 + y * 40 - panel.scrollTop;
        return { top, bottom: top + 40, left: x * 50, right: x * 50 + 50, width: 50, height: 40 };
      };
      contents.appendChild(cell);
      cells.push(cell);
    }
  }
  contents._qsa[".efrSlotCell"] = cells;
  contents._qsa[".efrSlotItem"] = [];
  panel.appendChild(contents);
  const strip = new FakeEl();
  strip._classes.add("hidden");
  byId.set("inventoryPanel", panel);
  byId.set("inventoryContents", contents);
  byId.set("efrItemStrip", strip);
  byId.set("closeInventoryBtn", new FakeEl());
  winStub.EFRGame = {};
  currentPad = smokePad([0, 0, 0, 1]); // 右スティック全倒し（下）

  driveFrames(15);
  assert.strictEqual(winStub.EFR_PAD.context, "inventory");
  assert.strictEqual(panel.scrollTop, 180); // 12px/frame × 15フレーム
  assert.strictEqual(winStub.EFR_PAD.scrollTarget, "#inventoryPanel");
  // 選択は見切れた (0,0) から、見える最も近いマス (0,4) へ追従する
  assert.strictEqual(winStub.EFR_PAD.gridCell, "0,4");
  const followed = cells[4 * 4 + 0];
  assert.ok(followed._classes.has("efrDropHighlight"), "followed cell carries the highlight");
  assert.ok(!cells[0]._classes.has("efrDropHighlight"), "scrolled-out cell loses the highlight");
  const r = followed.getBoundingClientRect();
  assert.ok(r.bottom > 100 && r.top < 300, "followed cell is inside the visible box");
});

check("smoke: in exploration the right stick drives aim and never scrolls", () => {
  const panel = byId.get("inventoryPanel");
  panel._classes.add("hidden");
  byId.set("raidPanel", new FakeEl());
  const aimSeen = [];
  winStub.EFRGame = {
    running: true,
    player: { x: 0, y: 0, facingX: 1, facingY: 0 },
    enemies: [],
    setAim(x, y) { aimSeen.push([x, y]); }
  };
  globalThis.stick = { active: false, x: 0, y: 0 };
  globalThis.efrAim = { active: false, pointerId: null };
  globalThis.efrFire = { active: false, pointerId: null };
  currentPad = smokePad([0, 0, 1, 0]); // 右スティック全倒し（右）

  driveFrames(3);
  assert.strictEqual(winStub.EFR_PAD.context, "exploration");
  assert.ok(aimSeen.length >= 1, "setAim must be called");
  const last = aimSeen[aimSeen.length - 1];
  assert.ok(Math.abs(last[0] - 1) < 1e-9 && Math.abs(last[1]) < 1e-9);
  assert.strictEqual(globalThis.efrAim.active, true);
  assert.strictEqual(panel.scrollTop, 180, "exploration must not scroll the panel");
});

console.log("\nAll " + passed + " checks passed.");
