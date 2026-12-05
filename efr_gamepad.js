/*
 * efr_gamepad.js — PS5 DualSense（Gamepad API）対応。
 *
 * 方針:
 *   - 加算のみ。タッチ操作は一切変更せず、パッドが接続されている
 *     ときだけこの層が入力を供給する。
 *   - 前半は「純粋な入力コア」（DOM・ゲーム側グローバルに触れない。
 *     Node の単体テストからそのまま require できる）。
 *   - 後半は「配線層」。ゲーム側の既存の入口（window.EFRGame /
 *     EFRCombat / EFRMissions / EFRPet、タッチと同じ stick / efrFire /
 *     efrAim、既存ボタンの click）へ流し込むだけに徹する。
 *
 * 割り当て（探索）:
 *   左スティック=移動（タッチのフローティングスティックと同じ
 *   stick.x/stick.y へ供給）／右スティック=照準（EFRGame.setAim、
 *   中立では直前の照準を保持）／R2=攻撃（長押し継続はタッチの
 *   攻撃ボタンと同じ efrFire 経由）／□=リロード（銃装備時のみ、
 *   タッチのリロードボタンと同じ条件）／△=武器持ち替え／
 *   ×=調べる／○=固有アクション（単押し=文脈動作、長押し400ms=
 *   選択UI）／Options=バッグ。
 * メニュー・モーダルでは ×=決定、○=キャンセル（従来どおり）。
 * ミッションモーダルは卒業課題 P3336 の gradModalAdapter の枠を
 * そのまま使い、ホスト口は実物 EFRMissions へ shim する
 * （isOpen→isModalOpen、hasOffer→getOffers().length>0）。
 */
(function () {
  "use strict";

  /* =========================================================
     純粋な入力コア（テスト可能）
     ========================================================= */

  // Gamepad API standard mapping（DualSense は Chrome で standard）。
  const BTN = {
    CROSS: 0,     // ×
    CIRCLE: 1,    // ○
    SQUARE: 2,    // □
    TRIANGLE: 3,  // △
    L1: 4,
    R1: 5,
    L2: 6,
    R2: 7,
    CREATE: 8,
    OPTIONS: 9,
    DPAD_UP: 12,
    DPAD_DOWN: 13,
    DPAD_LEFT: 14,
    DPAD_RIGHT: 15
  };

  const AXIS = { LX: 0, LY: 1, RX: 2, RY: 3 };

  // 放射状デッドゾーン。dz を超えた分を 0..1 へ再スケールする。
  function applyRadialDeadzone(x, y, deadzone) {
    const magnitude = Math.hypot(x, y);
    if (!(magnitude > deadzone)) {
      return { x: 0, y: 0, magnitude: 0, active: false };
    }
    const scaled = Math.min(1, (magnitude - deadzone) / (1 - deadzone));
    const ratio = scaled / magnitude;
    return { x: x * ratio, y: y * ratio, magnitude: scaled, active: true };
  }

  /*
   * ボタンのエッジ／タップ／長押しを切り分けるトラッカー。
   * update(pressed[], nowMs) を毎フレーム呼び、イベントを返す。
   *   down      : 押した瞬間
   *   up        : 離した瞬間
   *   tap       : 長押し閾値未満で離した（長押し成立後は出ない）
   *   longPress : 押し続けて閾値に達した瞬間（1回だけ）
   */
  function createButtonTracker(longPressMs) {
    const states = [];
    return {
      update(pressed, now) {
        const events = { down: [], up: [], tap: [], longPress: [] };
        for (let i = 0; i < pressed.length; i++) {
          const isDown = !!pressed[i];
          let s = states[i];
          if (!s) {
            s = states[i] = { down: false, downAt: 0, longFired: false };
          }
          if (isDown && !s.down) {
            s.down = true;
            s.downAt = now;
            s.longFired = false;
            events.down.push(i);
          } else if (!isDown && s.down) {
            s.down = false;
            events.up.push(i);
            if (!s.longFired && now - s.downAt < longPressMs) {
              events.tap.push(i);
            }
          }
          if (s.down && !s.longFired && now - s.downAt >= longPressMs) {
            s.longFired = true;
            events.longPress.push(i);
          }
        }
        return events;
      },
      isDown(index) {
        return !!states[index]?.down;
      },
      reset() {
        states.length = 0;
      }
    };
  }

  /*
   * ミキの解決済み部品の契約（P3336 卒業課題の正本どおり）。
   *   modalInitialFocus: 提示あり(1)→1「受注する」、なし(0)→-1
   *   modalFocusMove   : mod((focus+dir+count), count)、count=0 なら 0
   *   modalActionCode  : 0→1（閉じる）、1→2（受注する）、他→0
   */
  const ModalParts = {
    modalInitialFocus(hasOffer) {
      return hasOffer ? 1 : -1;
    },
    modalFocusMove(focus, dir, count) {
      if (!count) return 0;
      return (((focus + dir + count) % count) + count) % count;
    },
    modalActionCode(focus) {
      return focus === 0 ? 1 : focus === 1 ? 2 : 0;
    }
  };

  /*
   * P3336 の卒業枠 gradModalAdapter（彼女の生成した枠テキストと
   * 同じ形）。host は {isOpen, hasOffer, closeModal, acceptOffer}、
   * parts は ModalParts。受け口は onNav / onConfirm の2つ。
   */
  function gradModalAdapter(host, parts) {
    let focus = parts.modalInitialFocus(host.hasOffer());
    function onNav(dir) {
      if (!host.isOpen()) return 0;
      const before = focus;
      focus = parts.modalFocusMove(focus, dir, 2);
      return before === focus ? 0 : 1;
    }
    function onConfirm() {
      const code = host.isOpen() ? parts.modalActionCode(focus) : 0;
      if (code === 1) host.closeModal();
      if (code === 2) host.acceptOffer();
      return code;
    }
    return { onNav: onNav, onConfirm: onConfirm };
  }

  const core = {
    BTN,
    AXIS,
    applyRadialDeadzone,
    createButtonTracker,
    ModalParts,
    gradModalAdapter
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = core;
  }

  if (typeof window === "undefined" || typeof document === "undefined") {
    return; // Node（単体テスト）では配線層を動かさない。
  }

  window.EFRPadCore = core;

  /* =========================================================
     配線層（ブラウザ専用）
     ========================================================= */

  const LONG_PRESS_MS = 400;
  const MOVE_DEADZONE = 0.25;
  const AIM_DEADZONE = 0.25;
  // タッチの pointerId と衝突しない番兵。efrFire / efrAim の所有者印。
  const PAD_POINTER_ID = -987654;

  const debug = {
    connected: false,
    id: "",
    mapping: "",
    context: "none",
    modalFocus: null,
    selectorOpen: false,
    aimX: 0,
    aimY: 0,
    buttons: []
  };
  window.EFR_PAD = debug;

  const tracker = createButtonTracker(LONG_PRESS_MS);

  let padDriving = false;   // 左スティック供給中か
  let padAimLock = false;   // パッド側で efrAim.active を立てたか
  let padFiring = false;    // パッド側で efrFire.active を立てたか
  let lastContext = "none";

  // ミッションモーダル（gradModalAdapter）
  let modalAdapter = null;
  let modalFocusMirror = null;
  let modalWasOpen = false;

  // 固有アクション選択UI
  const selector = { open: false, items: [], index: 0, root: null, listEl: null };

  const G = () => window.EFRGame;
  // game.js のトップレベル const（stick / efrFire / efrAim）は
  // 古典スクリプト間の大域レキシカル束縛として参照できる。
  const gameStick = () => (typeof stick !== "undefined" ? stick : null);
  const gameFire = () => (typeof efrFire !== "undefined" ? efrFire : null);
  const gameAim = () => (typeof efrAim !== "undefined" ? efrAim : null);

  function isVisible(el) {
    return !!el && !el.classList.contains("hidden");
  }

  function angleDifference(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /* ---------- パッド供給の後始末 ---------- */

  function releasePadDrives() {
    const st = gameStick();
    if (padDriving && st && !st.active) {
      st.x = 0;
      st.y = 0;
    }
    padDriving = false;

    const fire = gameFire();
    if (padFiring && fire && fire.pointerId === PAD_POINTER_ID) {
      fire.active = false;
      fire.pointerId = null;
    }
    padFiring = false;

    const aim = gameAim();
    if (padAimLock && aim && aim.pointerId === PAD_POINTER_ID) {
      aim.active = false;
      aim.pointerId = null;
    }
    padAimLock = false;
  }

  /* ---------- 文脈判定 ---------- */

  function anyBlockingOverlay() {
    if (document.querySelector(".efrResumeOverlay")) return true;
    const confirm = document.querySelector(".efrConfirmModal");
    if (confirm && isVisible(confirm)) return true;
    return false;
  }

  function detectContext() {
    if (selector.open) return "selector";
    if (window.EFRMissions?.isModalOpen?.()) return "mission-modal";
    if (isVisible(document.getElementById("inventoryPanel"))) return "inventory";
    if (isVisible(document.getElementById("efrHubPanel"))) return "hub";
    if (
      isVisible(document.getElementById("raidPanel")) &&
      !anyBlockingOverlay() &&
      (G()?.running || window.EFRTraining?.isActive?.())
    ) {
      return "exploration";
    }
    return "none";
  }

  /* ---------- 探索 ---------- */

  function swapWeapon() {
    const g = G();
    if (!g?.toggleWeaponSlot) return;
    g.toggleWeaponSlot(g.activeWeaponSlot === 1 ? 2 : 1);
  }

  function reloadWeapon() {
    // タッチのリロードボタンと同じ条件（銃装備時のみ表示される）。
    if (G()?.equippedWeapon?.()?.kind !== "firearm") return;
    window.EFRCombat?.reload?.();
  }

  function interact() {
    const btn = document.getElementById("interactBtn");
    if (btn && !btn.classList.contains("hidden")) btn.click();
  }

  function openBag() {
    document.getElementById("inventoryBtn")?.click();
  }

  // 照準方向・射程内の最も照準に近い敵（近接技の対象選定と同じ物差し）。
  function aimTargetEnemy() {
    const g = G();
    const p = g?.player;
    if (!p) return null;
    const aimA = Math.atan2(p.facingY, p.facingX);
    let best = null;
    let bestScore = Infinity;
    for (const enemy of g.enemies || []) {
      if (!enemy || enemy.dead) continue;
      const dx = enemy.x - p.x;
      const dy = enemy.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 320) continue;
      const delta = Math.abs(angleDifference(aimA, Math.atan2(dy, dx)));
      if (delta > 0.7) continue;
      if (g.playerCanSeeEnemy && !g.playerCanSeeEnemy(enemy)) continue;
      const score = d + delta * 180;
      if (score < bestScore) {
        bestScore = score;
        best = enemy;
      }
    }
    return best;
  }

  function petList() {
    return window.EFRPet?.equippedAnimals?.() || [];
  }

  // ○単押し：文脈に合った固有アクション。
  //   近接職なら技（対象選定は技側が照準でやる）。
  //   調教師なら、照準先に敵→全ペットへ攻撃指示／
  //   追従していないペットがいる→追従／それ以外→能力。
  function uniqueActionTap() {
    const g = G();
    if (!g) return;
    if (g.meleeSpecialAvailable?.()) {
      g.useMeleeSpecial?.();
      return;
    }
    const pets = petList();
    if (!pets.length) return;
    const pet = window.EFRPet;
    if (aimTargetEnemy()) {
      for (const { animal } of pets) pet.setCommand?.("attack", animal.id);
      return;
    }
    if (pets.some(({ animal }) => animal.command !== "follow")) {
      for (const { animal } of pets) pet.setCommand?.("follow", animal.id);
      return;
    }
    for (const { animal } of pets) pet.useAbility?.(animal.id);
  }

  function explorationFrame(pad, events) {
    const g = G();
    if (!g) return;

    // 移動：タッチスティックが使われている間はそちらを優先する。
    const st = gameStick();
    const move = applyRadialDeadzone(
      pad.axes[AXIS.LX] || 0,
      pad.axes[AXIS.LY] || 0,
      MOVE_DEADZONE
    );
    if (st) {
      if (st.active) {
        padDriving = false;
      } else if (move.active) {
        st.x = move.x;
        st.y = move.y;
        padDriving = true;
      } else if (padDriving) {
        st.x = 0;
        st.y = 0;
        padDriving = false;
      }
    }

    // 照準：右スティックを倒している間だけ更新し、中立では保持。
    const aimVec = applyRadialDeadzone(
      pad.axes[AXIS.RX] || 0,
      pad.axes[AXIS.RY] || 0,
      AIM_DEADZONE
    );
    const aim = gameAim();
    if (aimVec.active) {
      g.setAim?.(aimVec.x, aimVec.y);
      debug.aimX = aimVec.x;
      debug.aimY = aimVec.y;
      if (aim && !aim.active) {
        aim.active = true;
        aim.pointerId = PAD_POINTER_ID;
        padAimLock = true;
      }
    }

    // 攻撃：R2。押した瞬間に attack()、保持中は efrFire 経由で
    // ゲーム側の更新ループが継続攻撃する（タッチの攻撃ボタンと同じ）。
    const fire = gameFire();
    const r2Down = tracker.isDown(BTN.R2);
    if (fire) {
      if (r2Down && !padFiring) {
        padFiring = true;
        fire.active = true;
        fire.pointerId = PAD_POINTER_ID;
        if (aim && !aim.active) {
          aim.active = true;
          aim.pointerId = PAD_POINTER_ID;
          padAimLock = true;
        }
        g.attack?.();
      } else if (!r2Down && padFiring) {
        padFiring = false;
        if (fire.pointerId === PAD_POINTER_ID) {
          fire.active = false;
          fire.pointerId = null;
        }
      }
    }
    // 照準ロックの解除は、右スティック中立かつ R2 を離したとき。
    if (!aimVec.active && !r2Down && padAimLock && aim && aim.pointerId === PAD_POINTER_ID) {
      aim.active = false;
      aim.pointerId = null;
      padAimLock = false;
    }

    if (events.down.includes(BTN.TRIANGLE)) swapWeapon();
    if (events.down.includes(BTN.SQUARE)) reloadWeapon();
    if (events.down.includes(BTN.CROSS)) interact();
    if (events.down.includes(BTN.OPTIONS)) openBag();
    if (events.longPress.includes(BTN.CIRCLE)) openSelector();
    else if (events.tap.includes(BTN.CIRCLE)) uniqueActionTap();
  }

  /* ---------- 固有アクション選択UI（○長押し） ---------- */

  function buildUniqueActions() {
    const items = [];
    const g = G();
    if (!g) return items;
    if (g.meleeSpecialAvailable?.()) {
      const spec = g.meleeSpecialOf?.(g.equippedWeapon?.());
      items.push({
        label: "技：" + (spec?.name || "近接スキル"),
        run: () => g.useMeleeSpecial?.()
      });
    }
    const pet = window.EFRPet;
    for (const { animal } of petList()) {
      items.push({
        label: animal.name + "：攻撃指示",
        run: () => pet.setCommand?.("attack", animal.id)
      });
      items.push({
        label: animal.name + "：追従",
        run: () => pet.setCommand?.("follow", animal.id)
      });
      items.push({
        label: animal.name + "：待機",
        run: () => pet.setCommand?.("wait", animal.id)
      });
      items.push({
        label: animal.name + "：能力",
        run: () => pet.useAbility?.(animal.id)
      });
    }
    return items;
  }

  function ensureSelectorDom() {
    if (selector.root) return;
    const style = document.createElement("style");
    style.textContent =
      ".efrPadFocus{outline:3px solid #ffd34d !important;outline-offset:2px;}" +
      ".efrPadSelector{position:fixed;inset:0;z-index:1700;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:14px;}" +
      ".efrPadSelector.hidden{display:none;}" +
      ".efrPadBackdrop{position:absolute;inset:0;background:rgba(0,0,0,.82);}" +
      ".efrPadWindow{position:relative;z-index:1;width:min(420px,100%);box-sizing:border-box;padding:16px;border:1px solid #396dae;border-radius:16px;background:#141b27;color:#f3f6fb;box-shadow:0 20px 60px rgba(0,0,0,.75);}" +
      ".efrPadTitle{margin:0 0 12px;font-size:16px;}" +
      ".efrPadList{display:flex;flex-direction:column;gap:8px;}" +
      ".efrPadItem{appearance:none;border:1px solid #396dae;border-radius:10px;background:#1d2a3d;color:#f3f6fb;padding:10px 12px;font-size:14px;text-align:left;cursor:pointer;}" +
      ".efrPadHint{margin:12px 0 0;font-size:12px;color:#9fb4cc;}";
    document.head.appendChild(style);

    const root = document.createElement("div");
    root.id = "efrPadSelector";
    root.className = "efrPadSelector hidden";
    root.innerHTML =
      '<div class="efrPadBackdrop"></div>' +
      '<div class="efrPadWindow" role="dialog" aria-modal="true" aria-label="固有アクション">' +
      '<h3 class="efrPadTitle">固有アクション</h3>' +
      '<div class="efrPadList"></div>' +
      '<p class="efrPadHint">↑↓ 選択 ／ × 決定 ／ ○ キャンセル</p>' +
      "</div>";
    document.body.appendChild(root);
    selector.root = root;
    selector.listEl = root.querySelector(".efrPadList");
  }

  function renderSelector() {
    if (!selector.listEl) return;
    selector.listEl.innerHTML = "";
    selector.items.forEach((item, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "efrPadItem" + (i === selector.index ? " efrPadFocus" : "");
      btn.textContent = item.label;
      btn.addEventListener("click", () => {
        closeSelector();
        item.run();
      });
      selector.listEl.appendChild(btn);
    });
    debug.selectorOpen = selector.open;
  }

  function openSelector() {
    const items = buildUniqueActions();
    if (!items.length) return;
    ensureSelectorDom();
    releasePadDrives(); // 選択中に撃ち続けない・進み続けない。
    selector.items = items;
    selector.index = 0;
    selector.open = true;
    selector.root.classList.remove("hidden");
    renderSelector();
  }

  function closeSelector() {
    selector.open = false;
    selector.items = [];
    if (selector.root) selector.root.classList.add("hidden");
    debug.selectorOpen = false;
  }

  // メニュー内のスティック移動（倒した瞬間に1段だけ、戻すと再武装）。
  const menuStickState = {};
  function menuStickStep(pad, axisIndex) {
    const v = pad.axes[axisIndex] || 0;
    const armed = menuStickState[axisIndex] !== false;
    if (Math.abs(v) < 0.3) {
      menuStickState[axisIndex] = true;
      return 0;
    }
    if (!armed || Math.abs(v) <= 0.6) return 0;
    menuStickState[axisIndex] = false;
    return v > 0 ? 1 : -1;
  }

  function selectorFrame(pad, events) {
    let dir = 0;
    if (events.down.includes(BTN.DPAD_DOWN)) dir = 1;
    else if (events.down.includes(BTN.DPAD_UP)) dir = -1;
    else dir = menuStickStep(pad, AXIS.LY);
    if (dir !== 0 && selector.items.length) {
      const n = selector.items.length;
      selector.index = (((selector.index + dir) % n) + n) % n;
      renderSelector();
    }
    if (events.down.includes(BTN.CROSS)) {
      const item = selector.items[selector.index];
      closeSelector();
      item?.run();
    } else if (events.down.includes(BTN.CIRCLE)) {
      closeSelector();
    }
  }

  /* ---------- ミッションモーダル（gradModalAdapter） ---------- */

  const missionHost = {
    isOpen: () => !!window.EFRMissions?.isModalOpen?.(),
    hasOffer: () => (window.EFRMissions?.getOffers?.()?.length ? 1 : 0),
    closeModal: () => window.EFRMissions?.closeModal?.(),
    acceptOffer: () => window.EFRMissions?.acceptOffer?.()
  };

  function renderModalFocus() {
    const modal = document.getElementById("efrMissionModal");
    if (!modal) return;
    const buttons = modal.querySelectorAll(
      ".efrMissionActions [data-mission-action]"
    );
    buttons.forEach((btn, i) => {
      btn.classList.toggle("efrPadFocus", i === modalFocusMirror);
    });
    debug.modalFocus = modalFocusMirror;
  }

  function syncMissionAdapter() {
    const open = missionHost.isOpen();
    if (open && !modalWasOpen) {
      modalAdapter = gradModalAdapter(missionHost, ModalParts);
      // 枠内部の focus は初期値の部品で決まる。ハイライト表示のため
      // 同じ部品で鏡写しに追う（遷移は modalFocusMove で決定的）。
      modalFocusMirror = ModalParts.modalInitialFocus(missionHost.hasOffer());
      renderModalFocus();
    } else if (!open && modalWasOpen) {
      modalAdapter = null;
      modalFocusMirror = null;
      debug.modalFocus = null;
      document
        .querySelectorAll("#efrMissionModal .efrPadFocus")
        .forEach(el => el.classList.remove("efrPadFocus"));
    }
    modalWasOpen = open;
  }

  function missionFrame(pad, events) {
    if (!modalAdapter) return;
    let dir = 0;
    if (
      events.down.includes(BTN.DPAD_RIGHT) ||
      events.down.includes(BTN.DPAD_DOWN)
    ) {
      dir = 1;
    } else if (
      events.down.includes(BTN.DPAD_LEFT) ||
      events.down.includes(BTN.DPAD_UP)
    ) {
      dir = -1;
    } else {
      dir = menuStickStep(pad, AXIS.LY) || menuStickStep(pad, AXIS.LX);
    }
    if (dir !== 0) {
      modalAdapter.onNav(dir);
      modalFocusMirror = ModalParts.modalFocusMove(modalFocusMirror, dir, 2);
      renderModalFocus();
    }
    if (events.down.includes(BTN.CROSS)) {
      modalAdapter.onConfirm();
    } else if (events.down.includes(BTN.CIRCLE)) {
      missionHost.closeModal(); // メニューでは○=キャンセル（従来どおり）。
    }
  }

  /* ---------- バッグ／ルート画面 ---------- */

  function inventoryFrame(events) {
    if (
      events.down.includes(BTN.CIRCLE) ||
      events.down.includes(BTN.OPTIONS)
    ) {
      document.getElementById("closeInventoryBtn")?.click();
    }
  }

  /* ---------- 拠点ハブ ---------- */

  const HUB_SUBMODALS = [
    "efrWeaponDetailModal",
    "efrItemDetailModal",
    "efrFacilityUpgradeModal",
    "efrPetDetailModal"
  ];

  function hubFrame(events) {
    const panel = document.getElementById("efrHubPanel");
    if (!panel) return;
    // 詳細モーダルが開いている間はタブを動かさず、○で閉じるだけ。
    for (const id of HUB_SUBMODALS) {
      const modal = document.getElementById(id);
      if (isVisible(modal)) {
        if (events.down.includes(BTN.CIRCLE)) modal.click();
        return;
      }
    }
    let dir = 0;
    if (events.down.includes(BTN.DPAD_RIGHT) || events.down.includes(BTN.R1)) {
      dir = 1;
    } else if (
      events.down.includes(BTN.DPAD_LEFT) ||
      events.down.includes(BTN.L1)
    ) {
      dir = -1;
    }
    if (dir !== 0) {
      const tabs = [...panel.querySelectorAll(".efrHubTabs [data-tab]")];
      if (tabs.length) {
        const current = tabs.findIndex(btn =>
          btn.classList.contains("active")
        );
        const next =
          (((current + dir) % tabs.length) + tabs.length) % tabs.length;
        tabs[next].click();
      }
    }
    if (events.down.includes(BTN.CIRCLE)) {
      panel.querySelector("#efrHubClose")?.click();
    }
  }

  /* ---------- メインポーリング ---------- */

  function onPadGone() {
    releasePadDrives();
    if (selector.open) closeSelector();
    tracker.reset();
    debug.connected = false;
    debug.id = "";
    debug.mapping = "";
  }

  window.addEventListener("gamepadconnected", event => {
    debug.connected = true;
    debug.id = event.gamepad?.id || "";
    debug.mapping = event.gamepad?.mapping || "";
  });
  window.addEventListener("gamepaddisconnected", onPadGone);

  function poll() {
    requestAnimationFrame(poll);
    let pad = null;
    if (navigator.getGamepads) {
      for (const candidate of navigator.getGamepads()) {
        if (candidate && candidate.connected) {
          pad = candidate;
          break;
        }
      }
    }
    if (!pad) {
      if (debug.connected) onPadGone();
      debug.context = "none";
      return;
    }
    debug.connected = true;
    debug.id = pad.id || "";
    debug.mapping = pad.mapping || "";

    const pressed = [];
    for (let i = 0; i < 16; i++) {
      const b = pad.buttons[i];
      pressed[i] = !!b && (b.pressed || b.value > 0.4);
    }
    debug.buttons = pressed;

    const events = tracker.update(pressed, performance.now());
    const context = detectContext();
    debug.context = context;
    if (context !== lastContext) {
      releasePadDrives();
      lastContext = context;
    }

    syncMissionAdapter();

    switch (context) {
      case "exploration":
        explorationFrame(pad, events);
        break;
      case "mission-modal":
        missionFrame(pad, events);
        break;
      case "inventory":
        inventoryFrame(events);
        break;
      case "hub":
        hubFrame(events);
        break;
      case "selector":
        selectorFrame(pad, events);
        break;
      default:
        break;
    }
  }

  requestAnimationFrame(poll);
})();
