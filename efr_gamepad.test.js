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
  moveCell, stepQuantity, pickNeighbor, pickNeighborFromPoint, firstFitCell, createDirectionRepeater } = core;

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

console.log("\nAll " + passed + " checks passed.");
