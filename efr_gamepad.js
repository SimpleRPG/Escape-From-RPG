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
 *   攻撃ボタンと同じ efrFire 経由。アクティブ武器枠が投擲物の
 *   ときはゲーム側 attack() の分岐で「投げる」になる）／
 *   □=リロード（銃装備時のみ、
 *   タッチのリロードボタンと同じ条件）／△=武器持ち替え／
 *   ×=調べる／○=固有アクション（単押し=文脈動作、長押し400ms=
 *   選択UI）／Options=バッグ。
 * メニュー・モーダルでは ×=決定、○=キャンセル（従来どおり）。
 *
 * 割り当て（グリッド画面: バッグ／ルート／出撃準備）:
 *   パッド専用カーソルは作らない。パッドの「位置」はゲーム自身の
 *   選択状態（inventoryGridSelection 等）を駆動するための内部座標
 *   で、表示はゲームのハイライトを借りる（選択中= .efrSelected、
 *   位置=ドラッグ対象ハイライト .efrDropHighlight）。操作は全て
 *   実要素への click（=ゲームのタップ経路）で実行する。
 *   左スティック・十字キー=位置の移動（端でクランプ、上下の端で
 *   隣パネルへ）／L1・R1=パネル切替／×=タップ（選択・配置）、
 *   選択中の対象への×=情報バー操作モード／□=装備（情報バーの
 *   「装備」、無い品は「使用」）／△=コンテナ間転送（ルート→回収、
 *   バッグ・装備→ルートへ戻す、出撃準備では倉庫⇄持込を最初に
 *   収まるマスへ自動転送）／○=情報バーを閉じる→画面を閉じる。
 * ミッションモーダルは卒業課題 P3336 の gradModalAdapter の枠を
 * そのまま使い、ホスト口は実物 EFRMissions へ shim する
 * （isOpen→isModalOpen、hasOffer→getOffers().length>0）。
 *
 * 照準の要らない文脈（選択UI・モーダル・グリッド・ハブ等）では
 * 右スティック=スクロール：その文脈の主スクロール要素を、倒し
 * 具合に比例した速さで滑らかにスクロールする。グリッド画面では
 * スクロールで選択マスが見切れたら、選択をスクロール方向の
 * 最も近い見えるマスへ追従させる（パネルの中だけ、切替はしない）。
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

  /*
   * グリッド移動（pad-5 の物差し：マス単位で動き、端でクランプ。
   * 外へ出ようとした場合は crossed=true を返し、呼び出し側が
   * パネル切替に使う）。
   */
  const GRID_DIRS = {
    up: { dx: 0, dy: -1 },
    down: { dx: 0, dy: 1 },
    left: { dx: -1, dy: 0 },
    right: { dx: 1, dy: 0 }
  };

  function moveCell(pos, dirName, cols, rows) {
    const dir = GRID_DIRS[dirName];
    if (!dir || !(cols > 0) || !(rows > 0)) {
      return { x: pos.x, y: pos.y, crossed: false };
    }
    const nx = pos.x + dir.dx;
    const ny = pos.y + dir.dy;
    const crossed = nx < 0 || ny < 0 || nx >= cols || ny >= rows;
    return {
      x: Math.min(cols - 1, Math.max(0, nx)),
      y: Math.min(rows - 1, Math.max(0, ny)),
      crossed
    };
  }

  /*
   * 個数ステッパ（pad-11 の物差し：上=+1／下=−1／左=−10／右=+10、
   * [1, stack] にクランプ）。ゲーム側に個数プロンプトが出た時に
   * 駆動するための純粋計算。
   */
  const QUANTITY_DELTAS = { up: 1, down: -1, left: -10, right: 10 };

  function stepQuantity(value, dirName, max) {
    const delta = QUANTITY_DELTAS[dirName] || 0;
    const cap = Math.max(1, Math.floor(Number(max) || 1));
    const next = Math.floor(Number(value) || 1) + delta;
    return Math.min(cap, Math.max(1, next));
  }

  /*
   * 幾何ナビ：中心点の集合から、方向に最も素直な隣を選ぶ
   * （ルート行や装備スロットのような不規則な並び用）。
   * 候補が無ければ current をそのまま返す。
   */
  function pickNeighbor(centers, current, dirName) {
    const dir = GRID_DIRS[dirName];
    if (!dir || !centers.length || !centers[current]) return current;
    const picked = pickNeighborFromPoint(
      centers,
      centers[current],
      dirName,
      current
    );
    return picked >= 0 ? picked : current;
  }

  function pickNeighborFromPoint(centers, point, dirName, excludeIndex = -1) {
    const dir = GRID_DIRS[dirName];
    if (!dir || !centers.length || !point) return -1;
    let best = -1;
    let bestScore = Infinity;
    centers.forEach((c, i) => {
      if (i === excludeIndex) return;
      const vx = c.x - point.x;
      const vy = c.y - point.y;
      const along = vx * dir.dx + vy * dir.dy;
      if (along <= 0.5) return;
      const perp = Math.abs(vx * dir.dy - vy * dir.dx);
      const score = perp * 1000 + along;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    });
    return best;
  }

  /*
   * 最初にきれいに収まるマス（自動転送の落下先探し）。
   * occupied: [{x,y,w,h}]、capacity はマス総数
   * （セル index = y*cols+x が capacity 未満のマスだけが実在する）。
   * 収まる場所が無ければ null。
   */
  function firstFitCell(occupied, cols, rows, capacity, w, h) {
    if (!(cols > 0) || !(rows > 0) || !(w >= 1) || !(h >= 1)) return null;
    const cap = Math.max(0, Math.floor(Number(capacity) || 0));
    for (let y = 0; y + h <= rows; y++) {
      for (let x = 0; x + w <= cols; x++) {
        let ok = true;
        for (let cy = y; cy < y + h && ok; cy++) {
          for (let cx = x; cx < x + w && ok; cx++) {
            if (cy * cols + cx >= cap) ok = false;
          }
        }
        if (!ok) continue;
        const hit = occupied.some(
          o => x < o.x + o.w && o.x < x + w && y < o.y + o.h && o.y < y + h
        );
        if (!hit) return { x, y };
      }
    }
    return null;
  }

  /*
   * 方向の押し続けリピート。update(held, now) は「今ステップすべき
   * 方向」の配列を返す。押した瞬間に1歩、delayMs を超えたら
   * intervalMs 間隔で続く。離すとリセット。
   */
  function createDirectionRepeater(delayMs, intervalMs) {
    const state = {};
    return {
      update(held, now) {
        const due = [];
        for (const name of Object.keys(GRID_DIRS)) {
          if (held && held[name]) {
            const s = state[name];
            if (!s) {
              state[name] = { since: now, last: now };
              due.push(name);
            } else if (
              now - s.since >= delayMs &&
              now - s.last >= intervalMs
            ) {
              s.last = now;
              due.push(name);
            }
          } else {
            delete state[name];
          }
        }
        return due;
      },
      reset() {
        for (const k of Object.keys(state)) delete state[k];
      }
    };
  }

  /*
   * 右スティックのスクロール量（px/フレーム）。放射状デッドゾーンで
   * 再スケールした倒し具合 × 最大速度。符号は Gamepad の軸そのまま
   * （下・右が正）で、scrollTop / scrollLeft の増える向きと一致する。
   */
  function stickScrollDelta(x, y, deadzone, maxPxPerFrame) {
    const v = applyRadialDeadzone(x, y, deadzone);
    if (!v.active) return { dx: 0, dy: 0 };
    return { dx: v.x * maxPxPerFrame, dy: v.y * maxPxPerFrame };
  }

  /*
   * 要素 rect が表示領域 rect の外に完全に出ていたら、選択を
   * 寄せるべき方向（GRID_DIRS のキー）を返す。部分的にでも
   * 見えていれば null（追従不要）。
   */
  function scrollFollowStep(elRect, viewRect) {
    if (!elRect || !viewRect) return null;
    if (elRect.bottom <= viewRect.top) return "down";
    if (elRect.top >= viewRect.bottom) return "up";
    if (elRect.right <= viewRect.left) return "right";
    if (elRect.left >= viewRect.right) return "left";
    return null;
  }

  const core = {
    BTN,
    AXIS,
    applyRadialDeadzone,
    createButtonTracker,
    ModalParts,
    gradModalAdapter,
    GRID_DIRS,
    moveCell,
    QUANTITY_DELTAS,
    stepQuantity,
    pickNeighbor,
    pickNeighborFromPoint,
    firstFitCell,
    createDirectionRepeater,
    stickScrollDelta,
    scrollFollowStep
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
    buttons: [],
    gridPanel: "",
    gridCell: "",
    stripFocus: false,
    scrollTarget: ""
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
    if (padFiring) window.EFRCombat?.attackRelease?.("pad");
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
    const confirm = document.querySelector(".efrConfirmModal");
    if (confirm && isVisible(confirm)) return "confirm";
    if (window.EFRMissions?.isModalOpen?.()) return "mission-modal";
    const loadoutPanel = document.getElementById("efrLoadoutPanel");
    if (
      loadoutPanel &&
      !loadoutPanel.classList.contains("hidden") &&
      loadoutPanel.getClientRects().length
    ) {
      return "loadout";
    }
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

  /* ---------- 要素の発火 ---------- */

  // ゲーム側の発火は pointerup 主体＋click の400ms重複排除が前提
  // （レイドインベントリ bindInventoryGridEvents、出撃準備パネル、
  // bindTap）。素の click() だけだと「処理済み」として時刻が記録
  // され、次のパッド操作の click が400ms以内だと呑まれてしまう
  // （選択したつもりの品と別の品にアクションが向く事故も起きる）。
  // タッチと同じ pointerdown→pointerup→click の列を送ることで、
  // pointerup 側で確実に処理され、後続の click はゲーム側の
  // 重複排除が設計どおりに呑む。click 専用リスナ（情報バーの
  // ボタン等）には最後の click が届くので、どちらでも1回だけ発火する。
  function tapElement(el) {
    if (!el) return;
    if (
      typeof el.dispatchEvent !== "function" ||
      typeof PointerEvent !== "function" ||
      typeof MouseEvent !== "function"
    ) {
      el.click();
      return;
    }
    const init = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      clientX: 0,
      clientY: 0,
    };
    try {
      el.dispatchEvent(new PointerEvent("pointerdown", init));
      el.dispatchEvent(new PointerEvent("pointerup", init));
      el.dispatchEvent(new MouseEvent("click", init));
    } catch (error) {
      el.click();
    }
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
    if (btn && !btn.classList.contains("hidden")) tapElement(btn);
  }

  function openBag() {
    tapElement(document.getElementById("inventoryBtn"));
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
  //   戦士なら技（対象選定は技側が照準でやる）。
  //   ペット好きなら、照準先に敵→全ペットへ攻撃指示／
  //   追従していないペットがいる→追従／それ以外→能力。
  function uniqueActionTap() {
    const g = G();
    if (!g) return;
    if (g.meleeSpecialAvailable?.()) {
      g.useMeleeSpecial?.();
      return;
    }
    // 農家：ツタの茂み（足止め）。
    if (g.farmerVineAvailable?.()) {
      g.useFarmerVine?.();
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
        // 入力エッジは EFRCombat に集約（セミ/バースト/チャージ用）。
        window.EFRCombat?.attackPress?.("pad");
        g.attack?.();
      } else if (!r2Down && padFiring) {
        padFiring = false;
        window.EFRCombat?.attackRelease?.("pad");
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
    if (g.currentJobId?.() === "farmer") {
      items.push({
        label: "ツタの茂み（敵を減速）",
        run: () => g.useFarmerVine?.()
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

  /* ---------- グリッド画面（バッグ／ルート／出撃準備） ---------- */

  const gridRepeater = createDirectionRepeater(330, 160);
  // 文脈ごとのパネル位置メモリ。再描画されても座標・キーで追い直す。
  const gridMem = { inventory: null, loadout: null };
  let gridHighlightEl = null;
  const stripFocus = { active: false, index: 0, el: null };
  let confirmFocus = 0; // 0=キャンセル, 1=OK

  function gridHeldDirs(pad) {
    const held = {
      up: tracker.isDown(BTN.DPAD_UP),
      down: tracker.isDown(BTN.DPAD_DOWN),
      left: tracker.isDown(BTN.DPAD_LEFT),
      right: tracker.isDown(BTN.DPAD_RIGHT)
    };
    const lx = pad.axes[AXIS.LX] || 0;
    const ly = pad.axes[AXIS.LY] || 0;
    if (Math.abs(lx) > 0.6 && Math.abs(lx) >= Math.abs(ly)) {
      held[lx > 0 ? "right" : "left"] = true;
    } else if (Math.abs(ly) > 0.6) {
      held[ly > 0 ? "down" : "up"] = true;
    }
    return held;
  }

  // .efrSlotItem の inline style（grid-column:X/span W）から配置を読む。
  function parseGridPlacement(el) {
    const style = el.getAttribute("style") || "";
    const col = /grid-column\s*:\s*(\d+)(?:\s*\/\s*span\s*(\d+))?/.exec(style);
    const row = /grid-row\s*:\s*(\d+)(?:\s*\/\s*span\s*(\d+))?/.exec(style);
    return {
      x: col ? Number(col[1]) - 1 : 0,
      y: row ? Number(row[1]) - 1 : 0,
      w: col && col[2] ? Number(col[2]) : 1,
      h: row && row[2] ? Number(row[2]) : 1
    };
  }

  function scanCellGrid(container) {
    if (!container) return null;
    const cellEls = container.querySelectorAll(".efrSlotCell");
    if (!cellEls.length) return null;
    let cols = 0;
    let rows = 0;
    const cellMap = new Map();
    cellEls.forEach(c => {
      const x = Number(c.dataset.gridCellX);
      const y = Number(c.dataset.gridCellY);
      if (!Number.isInteger(x) || !Number.isInteger(y)) return;
      cols = Math.max(cols, x + 1);
      rows = Math.max(rows, y + 1);
      cellMap.set(x + "," + y, c);
    });
    if (!cols || !rows) return null;
    const items = [];
    container.querySelectorAll(".efrSlotItem").forEach(el => {
      const index = Number(el.dataset.gridItemIndex);
      if (!Number.isInteger(index)) return;
      items.push({ index, el, ...parseGridPlacement(el) });
    });
    return { cols, rows, capacity: cellEls.length, cellMap, items };
  }

  function itemCovering(scan, x, y) {
    return (
      scan.items.find(
        it => x >= it.x && x < it.x + it.w && y >= it.y && y < it.y + it.h
      ) || null
    );
  }

  function elementCenter(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  // この画面群は縦積みレイアウト。パネル順 = 上下の隣接関係。
  function raidPanels() {
    const panels = [
      {
        key: "equip",
        kind: "list",
        // ステータス欄（details）を閉じている間はスロットが描画
        // されないため、レイアウトを持たない要素は対象から外す。
        elements: () => [
          ...document.querySelectorAll("#equipmentSlots .equipmentSlot")
        ].filter(el => el.getClientRects().length > 0),
        keyOf: el => el.dataset.equipSlot
      },
      {
        key: "bag",
        kind: "cells",
        container: () => document.getElementById("inventoryContents")
      }
    ];
    if (isVisible(document.getElementById("lootPanel"))) {
      panels.push({
        key: "loot",
        kind: "list",
        elements: () => [
          ...document.querySelectorAll(
            "#lootContents .efrSlotItem.efrLootTappable"
          )
        ],
        keyOf: el => el.dataset.lootIndex
      });
    }
    return panels;
  }

  function loadoutPanels() {
    return [
      {
        key: "equip",
        kind: "list",
        elements: () => [
          ...document.querySelectorAll("#loadoutEquip .loadoutSlot")
        ],
        keyOf: el => el.dataset.equipmentSlot
      },
      {
        key: "carry",
        kind: "cells",
        container: () => document.getElementById("loadoutCarry")
      },
      {
        key: "stash",
        kind: "cells",
        container: () => document.getElementById("loadoutStash")
      },
      {
        key: "keys",
        kind: "list",
        elements: () => [
          ...document.querySelectorAll("#loadoutKeys .loadoutKeySlot")
        ],
        keyOf: el => el.dataset.keyIndex
      },
      {
        key: "cage",
        kind: "list",
        elements: () => [
          ...document.querySelectorAll(
            "#loadoutPetCage .efrPetCageSlot"
          )
        ],
        keyOf: el => el.dataset.cageSlot
      }
    ];
  }

  function gridSessionFor(contextName, panels) {
    let s = gridMem[contextName];
    if (!s) s = gridMem[contextName] = { panel: null, pos: {} };
    if (!panels.some(p => p.key === s.panel)) {
      const home =
        panels.find(p => p.key === "bag") ||
        panels.find(p => p.key === "carry") ||
        panels[0];
      s.panel = home ? home.key : null;
    }
    return s;
  }

  // 現在パネルの焦点を解決する。el がタップ対象（マスを覆うアイテム
  // 要素があればそちら、無ければマス自身）。
  function resolveGridFocus(session, panels) {
    const panel = panels.find(p => p.key === session.panel) || panels[0];
    if (!panel) return null;
    if (panel.kind === "cells") {
      const scan = scanCellGrid(panel.container());
      if (!scan) return { panel, empty: true };
      let pos = session.pos[panel.key];
      if (!pos) pos = session.pos[panel.key] = { x: 0, y: 0 };
      pos.x = Math.min(scan.cols - 1, Math.max(0, pos.x));
      pos.y = Math.min(scan.rows - 1, Math.max(0, pos.y));
      const item = itemCovering(scan, pos.x, pos.y);
      const cellEl = scan.cellMap.get(pos.x + "," + pos.y);
      return { panel, scan, pos, item, el: item ? item.el : cellEl, cellEl };
    }
    const elements = panel.elements();
    if (!elements.length) return { panel, empty: true };
    let pos = session.pos[panel.key];
    if (!pos) pos = session.pos[panel.key] = { index: 0, key: null };
    if (pos.key != null) {
      const byKey = elements.findIndex(el => panel.keyOf(el) === pos.key);
      if (byKey >= 0) pos.index = byKey;
    }
    pos.index = Math.min(elements.length - 1, Math.max(0, pos.index || 0));
    pos.key = panel.keyOf(elements[pos.index]);
    return { panel, elements, pos, el: elements[pos.index] };
  }

  function clearGridHighlightOnly() {
    if (gridHighlightEl && gridHighlightEl.isConnected) {
      gridHighlightEl.classList.remove("efrDropHighlight");
    }
    gridHighlightEl = null;
  }

  // 位置の表示はゲームのドラッグ対象ハイライトを借りる。焦点が
  // ゲーム選択中（.efrSelected）の要素なら、そちらが正の表示。
  function applyGridHighlight(focus) {
    let target = null;
    if (focus && !focus.empty && focus.el) {
      target = focus.el.classList.contains("efrSelected") ? null : focus.el;
    }
    if (gridHighlightEl && gridHighlightEl !== target) {
      clearGridHighlightOnly();
    }
    gridHighlightEl = target;
    if (target) target.classList.add("efrDropHighlight");
    debug.gridPanel = focus && focus.panel ? focus.panel.key : "";
    debug.gridCell =
      focus && focus.pos
        ? focus.pos.x != null
          ? focus.pos.x + "," + focus.pos.y
          : "#" + focus.pos.index
        : "";
  }

  /* ----- 情報バー（ゲームのアクションメニュー）の操作 ----- */

  function stripButtons() {
    const strip = document.getElementById("efrItemStrip");
    if (!strip || strip.classList.contains("hidden")) return [];
    return [...strip.querySelectorAll("[data-strip-action]")];
  }

  function stripActionButton(action) {
    return stripButtons().find(b => b.dataset.stripAction === action) || null;
  }

  function enterStripFocus() {
    if (!stripButtons().length) return;
    stripFocus.active = true;
    stripFocus.index = 0;
    renderStripFocus();
  }

  function exitStripFocus() {
    if (stripFocus.el && stripFocus.el.isConnected) {
      stripFocus.el.classList.remove("efrPadFocus");
    }
    stripFocus.active = false;
    stripFocus.el = null;
    debug.stripFocus = false;
  }

  function renderStripFocus() {
    const buttons = stripButtons();
    if (!buttons.length) {
      exitStripFocus();
      return;
    }
    stripFocus.index = Math.min(
      buttons.length - 1,
      Math.max(0, stripFocus.index)
    );
    buttons.forEach((b, i) =>
      b.classList.toggle("efrPadFocus", i === stripFocus.index)
    );
    stripFocus.el = buttons[stripFocus.index];
    debug.stripFocus = true;
  }

  function stripFrame(pad, events) {
    const buttons = stripButtons();
    if (!buttons.length) {
      exitStripFocus();
      return;
    }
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
      dir = menuStickStep(pad, AXIS.LX) || menuStickStep(pad, AXIS.LY);
    }
    if (dir !== 0) {
      stripFocus.index = ModalParts.modalFocusMove(
        stripFocus.index,
        dir,
        buttons.length
      );
    }
    renderStripFocus();
    if (events.down.includes(BTN.CROSS)) {
      const btn = stripButtons()[stripFocus.index];
      exitStripFocus();
      tapElement(btn);
    } else if (events.down.includes(BTN.CIRCLE)) {
      exitStripFocus();
    }
  }

  /* ----- パネル移動 ----- */

  function enterPanel(session, panels, panel, fromFocus, dirName) {
    session.panel = panel.key;
    const exitPoint =
      fromFocus && fromFocus.el ? elementCenter(fromFocus.el) : { x: 0, y: 0 };
    if (panel.kind === "cells") {
      const scan = scanCellGrid(panel.container());
      if (!scan) return;
      let pos = session.pos[panel.key];
      if (!pos) pos = session.pos[panel.key] = { x: 0, y: 0 };
      const entryRow = dirName === "down" ? 0 : scan.rows - 1;
      if (fromFocus && fromFocus.pos && fromFocus.pos.x != null) {
        pos.x = Math.min(scan.cols - 1, Math.max(0, fromFocus.pos.x));
      } else {
        let bestX = 0;
        let bestD = Infinity;
        for (let x = 0; x < scan.cols; x++) {
          const cellEl = scan.cellMap.get(x + "," + entryRow);
          if (!cellEl) continue;
          const d = Math.abs(elementCenter(cellEl).x - exitPoint.x);
          if (d < bestD) {
            bestD = d;
            bestX = x;
          }
        }
        pos.x = bestX;
      }
      pos.y = entryRow;
      return;
    }
    const elements = panel.elements();
    if (!elements.length) return;
    let pos = session.pos[panel.key];
    if (!pos) pos = session.pos[panel.key] = { index: 0, key: null };
    const centers = elements.map(elementCenter);
    const picked = pickNeighborFromPoint(centers, exitPoint, dirName);
    pos.index =
      picked >= 0 ? picked : dirName === "down" ? 0 : elements.length - 1;
    pos.key = panel.keyOf(elements[pos.index]);
  }

  function gridMove(session, panels, focus, dirName) {
    if (!focus || focus.empty) return;
    const idx = panels.findIndex(p => p.key === session.panel);
    if (focus.panel.kind === "cells" && focus.scan) {
      const moved = moveCell(focus.pos, dirName, focus.scan.cols, focus.scan.rows);
      if (!moved.crossed) {
        focus.pos.x = moved.x;
        focus.pos.y = moved.y;
        return;
      }
      if (dirName !== "up" && dirName !== "down") return;
      const next = panels[idx + (dirName === "down" ? 1 : -1)];
      if (next) enterPanel(session, panels, next, focus, dirName);
      return;
    }
    if (focus.panel.kind === "list" && focus.elements) {
      const centers = focus.elements.map(elementCenter);
      const nextIdx = pickNeighbor(centers, focus.pos.index, dirName);
      if (nextIdx !== focus.pos.index) {
        focus.pos.index = nextIdx;
        focus.pos.key = focus.panel.keyOf(focus.elements[nextIdx]);
        return;
      }
      if (dirName !== "up" && dirName !== "down") return;
      const next = panels[idx + (dirName === "down" ? 1 : -1)];
      if (next) enterPanel(session, panels, next, focus, dirName);
    }
  }

  /* ----- □（装備）／△（転送） ----- */

  // 焦点の対象をゲームのタップで選択し、情報バーの該当ボタンを押す。
  // 実行は全てゲーム自身のボタン経由（規則は複製しない）。
  function ensureSelectedAndStripAction(focus, actions) {
    if (!focus || focus.empty || !focus.el) return false;
    if (!focus.el.classList.contains("efrSelected")) tapElement(focus.el);
    for (const action of actions) {
      const btn = stripActionButton(action);
      if (btn) {
        tapElement(btn);
        return true;
      }
    }
    return false;
  }

  function gridPrimaryAction(contextName, session, panels) {
    const focus = resolveGridFocus(session, panels);
    if (!focus || focus.empty) return;
    if (contextName === "loadout") {
      loadoutEquipAction(focus);
      return;
    }
    // 装備スロット自体に□の役割はない（装備はバッグ／ルートの品が対象）。
    if (focus.panel.key === "equip") return;
    // ゲームの物差し: 装備できる品は「装備」、消費品は「使用」が
    // その品の主アクションとして情報バーに出る。
    ensureSelectedAndStripAction(focus, ["equip", "use"]);
  }

  function gridTransferAction(contextName, session, panels) {
    const focus = resolveGridFocus(session, panels);
    if (!focus || focus.empty) return;
    if (contextName === "loadout") {
      if (focus.panel.key === "equip") {
        loadoutEquipTransferAction(focus);
        return;
      }
      loadoutTransferAction(focus);
      return;
    }
    if (focus.panel.key === "loot") {
      ensureSelectedAndStripAction(focus, ["collect"]); // ルート→バッグ
    } else {
      // バッグ／装備→ルートへ戻す（コンテナが開いている時だけ
      // 情報バーに現れる。無ければ何も起きない）。
      ensureSelectedAndStripAction(focus, ["toLoot"]);
    }
  }

  // 出撃準備の△（装備枠が焦点の時）: 装備中の品を、持込→倉庫の
  // 順に「最初に収まるマス」へ外す。装備枠はゲームの転送選択
  // （transferSelection source:"equipment"）に対応する焦点で、
  // セル側のタップ転送をそのまま使う。バッグは転送元にできない
  // （ゲーム側の規則どおり対象外）。
  function loadoutEquipTransferAction(focus) {
    const slotEl = focus.el;
    if (!slotEl) return;
    const slotKey = slotEl.dataset.equipmentSlot;
    if (!slotKey || slotKey === "backpack") return;
    const item = G()?.save?.equipment?.[slotKey];
    if (!item) return;
    if (!slotEl.classList.contains("efrSelected")) tapElement(slotEl);
    if (!slotEl.classList.contains("efrSelected")) return;
    const size = window.EFRGrid?.size?.(item) || [1, 1];
    for (const destKey of ["carry", "stash"]) {
      const destPanel = loadoutPanels().find(p => p.key === destKey);
      const destScan = destPanel ? scanCellGrid(destPanel.container()) : null;
      if (!destScan) continue;
      const fit = firstFitCell(
        destScan.items,
        destScan.cols,
        destScan.rows,
        destScan.capacity,
        size[0],
        size[1]
      );
      if (!fit) continue;
      tapElement(destScan.cellMap.get(fit.x + "," + fit.y));
      return;
    }
  }

  // 出撃準備の△: 選択→反対側グリッドの「最初に収まるマス」を
  // タップする。ゲーム自身のタップ移動（重量・合体・再配置の
  // 規則込み）をそのまま使う。収まるマスが無ければ自動転送は
  // しない（×の手動配置に任せる）。
  function loadoutTransferAction(focus) {
    // ケージのペット→持込: 焦点のマスがペット入りなら
    // 選択してから持込の空き2×2へタップする。
    if (focus.panel.key === "cage") {
      const slotEl = focus.el;
      if (!slotEl) return;
      const petId = String(slotEl.dataset?.petId || "");
      if (!petId) return;
      const carryPanel = loadoutPanels().find(p => p.key === "carry");
      const carryScan = carryPanel && scanCellGrid(carryPanel.container());
      if (!carryScan) return;
      const fit = firstFitCell(
        carryScan.items,
        carryScan.cols,
        carryScan.rows,
        carryScan.capacity,
        2,
        2
      );
      if (!fit) return;
      if (!slotEl.classList.contains("efrSelected")) {
        tapElement(slotEl);
      }
      tapElement(carryScan.cellMap.get(fit.x + "," + fit.y));
      return;
    }

    if (!focus.item) return;

    // 持込のペット参照→ケージ: 空きマスへタップする
    // （倉庫へは行かせない）。
    if (focus.panel.key === "carry") {
      const obj = loadoutItemObject(focus);
      if (obj?.kind === "pet") {
        const emptySlots = [
          ...document.querySelectorAll(
            "#loadoutPetCage .efrPetCageSlot.isEmpty"
          )
        ];
        if (!emptySlots.length) return;
        if (!focus.item.el.classList.contains("efrSelected")) {
          tapElement(focus.item.el);
        }
        tapElement(emptySlots[0]);
        return;
      }
    }

    const destKey =
      focus.panel.key === "carry"
        ? "stash"
        : focus.panel.key === "stash"
          ? "carry"
          : null;
    if (!destKey) return;
    const destPanel = loadoutPanels().find(p => p.key === destKey);
    const destScan = scanCellGrid(destPanel.container());
    if (!destScan) return;
    const fit = firstFitCell(
      destScan.items,
      destScan.cols,
      destScan.rows,
      destScan.capacity,
      focus.item.w,
      focus.item.h
    );
    if (!fit) return;
    if (!focus.item.el.classList.contains("efrSelected")) {
      tapElement(focus.item.el);
    }
    tapElement(destScan.cellMap.get(fit.x + "," + fit.y));
  }

  function loadoutItemObject(focus) {
    const g = G();
    if (!g || !focus.item) return null;
    return focus.panel.key === "stash"
      ? g.save?.stash?.[focus.item.index] || null
      : g.player?.loot?.[focus.item.index] || null;
  }

  // game.js の itemStripNaturalSlot と同じ物差し（武器は使用中
  // スロット、他は equipmentSlotForItem の素のスロット）。
  function naturalSlotKey(item) {
    if (!item) return null;
    if (typeof itemStripNaturalSlot !== "undefined") {
      try {
        return itemStripNaturalSlot(item);
      } catch (e) {
        /* フォールバックへ */
      }
    }
    if (typeof equipmentSlotForItem !== "undefined") {
      const natural = equipmentSlotForItem(item);
      if (!natural) return null;
      return natural === "weapon"
        ? "weapon" + (G()?.activeWeaponSlot || 1)
        : natural;
    }
    return null;
  }

  // 出撃準備の□: 選択→自然な装備スロットをタップする
  // （ゲーム自身の equipSelectedItemToSlot が実行される）。
  function loadoutEquipAction(focus) {
    if (!focus.item) return;
    const slotKey = naturalSlotKey(loadoutItemObject(focus));
    if (!slotKey) return;
    const slotEl = document.querySelector(
      '#loadoutEquip .loadoutSlot[data-equipment-slot="' + slotKey + '"]'
    );
    if (!slotEl) return;
    if (!focus.item.el.classList.contains("efrSelected")) {
      tapElement(focus.item.el);
    }
    tapElement(slotEl);
  }

  /* ----- グリッド画面のフレーム処理 ----- */

  function gridFrame(contextName, pad, events) {
    // 詳細モーダルが開いている間はグリッドを触らない（○で閉じる）。
    for (const id of HUB_SUBMODALS) {
      const modal = document.getElementById(id);
      if (isVisible(modal)) {
        if (events.down.includes(BTN.CIRCLE)) tapElement(modal);
        clearGridHighlightOnly();
        return;
      }
    }

    if (stripFocus.active) {
      stripFrame(pad, events);
      return;
    }

    const panels =
      contextName === "loadout" ? loadoutPanels() : raidPanels();
    const session = gridSessionFor(contextName, panels);

    // パネル切替（L1/R1、循環）。
    if (events.down.includes(BTN.L1) || events.down.includes(BTN.R1)) {
      const dir = events.down.includes(BTN.R1) ? 1 : -1;
      const idx = panels.findIndex(p => p.key === session.panel);
      const next =
        panels[(((idx + dir) % panels.length) + panels.length) % panels.length];
      if (next && next.key !== session.panel) {
        session.panel = next.key;
        if (!session.pos[next.key]) {
          session.pos[next.key] =
            next.kind === "cells" ? { x: 0, y: 0 } : { index: 0, key: null };
        }
      }
      applyGridHighlight(resolveGridFocus(session, panels));
      return;
    }

    // 移動（押し続けリピート付き）。
    const dirs = gridRepeater.update(gridHeldDirs(pad), performance.now());
    for (const d of dirs) {
      gridMove(
        session,
        panels,
        resolveGridFocus(session, panels),
        d
      );
    }

    let focus = resolveGridFocus(session, panels);
    applyGridHighlight(focus);

    // ×: ゲームのタップそのもの。選択中の対象への×は情報バー操作へ。
    if (events.down.includes(BTN.CROSS)) {
      if (focus && !focus.empty && focus.el) {
        if (
          contextName !== "loadout" &&
          focus.el.classList.contains("efrSelected") &&
          stripButtons().length
        ) {
          enterStripFocus();
        } else {
          tapElement(focus.el);
        }
      }
      focus = resolveGridFocus(session, panels);
      applyGridHighlight(focus);
    }

    if (events.down.includes(BTN.SQUARE)) {
      gridPrimaryAction(contextName, session, panels);
    }
    if (events.down.includes(BTN.TRIANGLE)) {
      gridTransferAction(contextName, session, panels);
    }

    // ○: 情報バーが開いていればその「閉じる」、無ければ画面を閉じる
    // （タッチ側のキャンセルの物差しどおり）。
    if (events.down.includes(BTN.CIRCLE)) {
      if (contextName === "loadout") {
        window.EFRLoadout?.close?.();
      } else {
        const closeBtn = stripActionButton("close");
        if (closeBtn) tapElement(closeBtn);
        else tapElement(document.getElementById("closeInventoryBtn"));
      }
    }
    if (events.down.includes(BTN.OPTIONS)) {
      if (contextName === "loadout") {
        window.EFRLoadout?.close?.();
      } else {
        tapElement(document.getElementById("closeInventoryBtn"));
      }
    }
  }

  function inventoryFrame(pad, events) {
    gridFrame("inventory", pad, events);
  }

  function loadoutFrame(pad, events) {
    // 拠点の売却モード中はグリッドのタップ規則が変わるため、
    // パッドのグリッド操作は閉じる操作だけに留める。
    if (window.EFRHub?.isStorageSellMode?.()) {
      if (
        events.down.includes(BTN.CIRCLE) ||
        events.down.includes(BTN.OPTIONS)
      ) {
        window.EFRLoadout?.close?.();
      }
      clearGridHighlightOnly();
      return;
    }
    gridFrame("loadout", pad, events);
  }

  /* ---------- 確認モーダル ---------- */

  function clearConfirmFocus() {
    document
      .getElementById("efrConfirmCancel")
      ?.classList.remove("efrPadFocus");
    document.getElementById("efrConfirmOk")?.classList.remove("efrPadFocus");
  }

  function confirmFrame(pad, events) {
    const cancel = document.getElementById("efrConfirmCancel");
    const ok = document.getElementById("efrConfirmOk");
    if (!cancel || !ok) return;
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
      dir = menuStickStep(pad, AXIS.LX);
    }
    if (dir !== 0) confirmFocus = confirmFocus === 0 ? 1 : 0;
    cancel.classList.toggle("efrPadFocus", confirmFocus === 0);
    ok.classList.toggle("efrPadFocus", confirmFocus === 1);
    if (events.down.includes(BTN.CROSS)) {
      tapElement(confirmFocus === 1 ? ok : cancel);
    } else if (events.down.includes(BTN.CIRCLE)) {
      tapElement(cancel);
    }
  }

  // 文脈を離れる時の一時UI後始末。ゲーム側の選択状態はタッチと
  // 同じく残す（閉じても選択は保持されるのがゲームの仕様）。
  function clearTransientPadUi() {
    clearGridHighlightOnly();
    exitStripFocus();
    clearConfirmFocus();
    gridRepeater.reset();
    debug.gridPanel = "";
    debug.gridCell = "";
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
        if (events.down.includes(BTN.CIRCLE)) tapElement(modal);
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
        tapElement(tabs[next]);
      }
    }
    if (events.down.includes(BTN.CIRCLE)) {
      tapElement(panel.querySelector("#efrHubClose"));
    }
  }

  /* ---------- 右スティックのスクロール（照準の要らない文脈） ---------- */

  const SCROLL_DEADZONE = 0.25;
  const SCROLL_MAX_PX = 12; // px/フレーム（60fps で約 720px/s）

  // 文脈ごとのスクロール候補（ルート自身の次に探す順）。
  // 実際にスクロール可能な要素だけが対象になる。
  const SCROLL_CANDIDATES = {
    selector: [".efrPadList", ".efrPadWindow"],
    confirm: [".efrConfirmWindow"],
    "mission-modal": [".efrMissionWindow"],
    inventory: [
      ".raidInventoryGridArea",
      ".raidContainerGridArea",
      "#raidWishlistContent",
      "#efrItemStrip"
    ],
    loadout: [".loadoutWindow", "#loadoutStash", "#loadoutCarry"],
    hub: [".efrHubWindow"]
  };

  let scrollCache = { context: "", mode: "", root: null, el: null };

  function isScrollableY(el) {
    return !!el && el.scrollHeight > el.clientHeight + 1;
  }
  function isScrollableX(el) {
    return !!el && el.scrollWidth > el.clientWidth + 1;
  }
  function isScrollable(el) {
    return isScrollableY(el) || isScrollableX(el);
  }

  function scrollRootFor(contextName) {
    // 詳細モーダルが開いている間は、そちらが手前のスクロール面。
    for (const id of HUB_SUBMODALS) {
      const modal = document.getElementById(id);
      if (isVisible(modal)) return modal;
    }
    switch (contextName) {
      case "selector":
        return selector.root;
      case "confirm":
        return document.getElementById("efrConfirmModal");
      case "mission-modal":
        return document.getElementById("efrMissionModal");
      case "inventory":
        return document.getElementById("inventoryPanel");
      case "loadout":
        return document.getElementById("efrLoadoutPanel");
      case "hub":
        return document.getElementById("efrHubPanel");
      default:
        return null;
    }
  }

  // 候補の優先順を左右する画面内の状態（キャッシュのキーにも使う）。
  function scrollModeFor(contextName) {
    if (contextName !== "inventory") return "";
    if (stripFocus.active) return "strip";
    return (gridMem.inventory && gridMem.inventory.panel) || "";
  }

  function scrollCandidatesFor(contextName) {
    const list = (SCROLL_CANDIDATES[contextName] || []).slice();
    if (contextName === "inventory") {
      if (stripFocus.active) {
        const i = list.indexOf("#efrItemStrip");
        if (i > 0) {
          list.splice(i, 1);
          list.unshift("#efrItemStrip");
        }
      } else if (gridMem.inventory && gridMem.inventory.panel === "loot") {
        const i = list.indexOf(".raidContainerGridArea");
        if (i > 0) {
          list.splice(i, 1);
          list.unshift(".raidContainerGridArea");
        }
      }
    }
    return list;
  }

  function firstScrollableDescendant(root) {
    let budget = 600;
    const queue = [...(root.children || [])];
    while (queue.length && budget-- > 0) {
      const el = queue.shift();
      if (isScrollable(el)) return el;
      if (el.children) queue.push(...el.children);
    }
    return null;
  }

  function findScrollTarget(contextName) {
    const root = scrollRootFor(contextName);
    if (!root) {
      scrollCache = { context: contextName, mode: "", root: null, el: null };
      return null;
    }
    const mode = scrollModeFor(contextName);
    const c = scrollCache;
    if (
      c.context === contextName &&
      c.mode === mode &&
      c.root === root &&
      c.el &&
      c.el.isConnected &&
      isScrollable(c.el)
    ) {
      return c.el;
    }
    let el = null;
    if (isScrollable(root)) {
      el = root;
    } else {
      for (const sel of scrollCandidatesFor(contextName)) {
        const cand = root.querySelector(sel);
        if (isScrollable(cand)) {
          el = cand;
          break;
        }
      }
      if (!el) el = firstScrollableDescendant(root);
    }
    scrollCache = { context: contextName, mode, root, el };
    return el;
  }

  function describeEl(el) {
    if (!el) return "";
    if (el.id) return "#" + el.id;
    const cls = el.className ? String(el.className).split(/\s+/)[0] : "";
    return cls ? "." + cls : el.tagName || "";
  }

  // スクロールを実際に適用できた要素を返す（追従判定に使う）。
  // 倒していない・対象が無い・端まで来ている場合は null。
  function applyStickScroll(contextName, pad) {
    const delta = stickScrollDelta(
      pad.axes[AXIS.RX] || 0,
      pad.axes[AXIS.RY] || 0,
      SCROLL_DEADZONE,
      SCROLL_MAX_PX
    );
    if (delta.dx === 0 && delta.dy === 0) return null;
    const el = findScrollTarget(contextName);
    if (!el) return null;
    const top0 = el.scrollTop;
    const left0 = el.scrollLeft;
    if (delta.dy !== 0 && isScrollableY(el)) el.scrollTop += delta.dy;
    if (delta.dx !== 0 && isScrollableX(el)) el.scrollLeft += delta.dx;
    if (el.scrollTop === top0 && el.scrollLeft === left0) return null;
    debug.scrollTarget = describeEl(el);
    return el;
  }

  // 現在のパネルの中だけで選択を1歩寄せる（gridMove のパネル内版。
  // 追従ではパネル切替をしない）。
  function stepGridFocusWithinPanel(focus, dirName) {
    if (focus.panel.kind === "cells" && focus.scan) {
      const moved = moveCell(
        focus.pos,
        dirName,
        focus.scan.cols,
        focus.scan.rows
      );
      if (moved.crossed) return false;
      if (moved.x === focus.pos.x && moved.y === focus.pos.y) return false;
      focus.pos.x = moved.x;
      focus.pos.y = moved.y;
      return true;
    }
    if (focus.panel.kind === "list" && focus.elements) {
      const centers = focus.elements.map(elementCenter);
      const nextIdx = pickNeighbor(centers, focus.pos.index, dirName);
      if (nextIdx === focus.pos.index) return false;
      focus.pos.index = nextIdx;
      focus.pos.key = focus.panel.keyOf(focus.elements[nextIdx]);
      return true;
    }
    return false;
  }

  // グリッド画面：スクロールで選択マスが見切れたら、スクロール
  // 方向へ寄せ続けて最も近い見えるマスに選択を追従させる。
  // 選択の実体は従来どおり session の座標＋ゲームのハイライト。
  function followGridFocusIntoView(contextName, scroller) {
    if (!scroller) return;
    const panels = contextName === "loadout" ? loadoutPanels() : raidPanels();
    const session = gridSessionFor(contextName, panels);
    let focus = resolveGridFocus(session, panels);
    if (!focus || focus.empty || !focus.el) return;
    // スクロールしたコンテナの外にある選択は、そのスクロールでは
    // 見切れないので追わない。
    if (!scroller.contains(focus.el)) return;
    const view = scroller.getBoundingClientRect();
    for (let i = 0; i < 96; i++) {
      const step = scrollFollowStep(focus.el.getBoundingClientRect(), view);
      if (!step) break;
      if (!stepGridFocusWithinPanel(focus, step)) break;
      const next = resolveGridFocus(session, panels);
      if (!next || next.empty || !next.el) break;
      focus = next;
    }
    applyGridHighlight(focus);
  }

  /* ---------- メインポーリング ---------- */

  function onPadGone() {
    releasePadDrives();
    clearTransientPadUi();
    if (selector.open) closeSelector();
    tracker.reset();
    debug.connected = false;
    debug.id = "";
    debug.mapping = "";
    document.body.classList.remove("efr-gamepad-connected");
  }

  window.addEventListener("gamepadconnected", event => {
    debug.connected = true;
    debug.id = event.gamepad?.id || "";
    debug.mapping = event.gamepad?.mapping || "";
    document.body.classList.add("efr-gamepad-connected");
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
    if (!document.body.classList.contains("efr-gamepad-connected")) {
      document.body.classList.add("efr-gamepad-connected");
    }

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
      clearTransientPadUi();
      if (context === "confirm") confirmFocus = 0; // 既定はキャンセル側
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
        inventoryFrame(pad, events);
        break;
      case "loadout":
        loadoutFrame(pad, events);
        break;
      case "confirm":
        confirmFrame(pad, events);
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

    // 照準の要らない文脈では右スティックでスクロールする。
    // グリッド画面では、見切れた選択を可視域へ追従させる。
    if (context !== "exploration" && context !== "none") {
      const scrolledEl = applyStickScroll(context, pad);
      if (
        scrolledEl &&
        (context === "inventory" || context === "loadout")
      ) {
        followGridFocusIntoView(context, scrolledEl);
      }
    }
  }

  requestAnimationFrame(poll);
})();
