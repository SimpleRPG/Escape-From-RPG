/* EFR raid events: at most one random event per raid.
 *
 * Design (2026-12-10, kiria-approved):
 * - Per raid, with probability EVENT_CHANCE (0.40, roughly one raid in
 *   2-3), exactly one event is scheduled. It triggers mid-raid
 *   (40-110 seconds in), never at spawn, and is announced only through
 *   the existing top log line (minimal UI policy).
 * - Events never block extraction; each one is a detour-vs-extract
 *   decision: supply pod (loot + converging enemies), traveling
 *   merchant (better sell rate, premium goods, paid in raid credits),
 *   injured survivor (bandage heal or escort), contamination storm
 *   (rising exposure, surfaced contamination loot), rare pet
 *   (trainer-only, follows the normal wild-pet capture rules).
 * - Occurred events are recorded in save.raidEventJournal
 *   ({day, type, label}, newest last, capped at 100).
 * - The survivor may grant a temporary base benefit: while
 *   save.survivorFavorUntilDay > current day index, base shop
 *   purchase prices are 10% off (hook in efr_base_integration.js).
 */
(() => {
  "use strict";

  const G = () => window.EFRGame;

  const EVENT_CHANCE = 0.40;
  const TRIGGER_MIN_SECONDS = 40;
  const TRIGGER_MAX_SECONDS = 110;

  const MERCHANT_SELL_RATE = 0.45; // base sell rate is 0.30
  const MERCHANT_BUY_MULTIPLIER = 2.0; // x basic value, paid in raid credits
  const POD_GUARD_COUNT = 3;

  const STORM_OMEN_SECONDS = 20;
  const STORM_RISE_SECONDS = 150; // storm level 0 -> 1
  const STORM_BOOST_CHANCE = 0.45; // per unsearched container

  const SURVIVOR_HEAL_REWARD = 90; // raid credits
  const SURVIVOR_ESCORT_REWARD = 200; // raid credits (currency if raid ended)
  const SURVIVOR_FAVOR_CHANCE_HEAL = 0.30;
  const SURVIVOR_FAVOR_CHANCE_ESCORT = 0.40;
  const SURVIVOR_FAVOR_DAYS = 3;

  const EVENT_LABELS = {
    pod: "補給ポッド",
    merchant: "行商人",
    survivor: "負傷した生存者",
    storm: "汚染嵐",
    pet: "珍しいペット"
  };

  let observedWorld = null;
  let state = null;
  let modalKind = null; // "merchant" | "survivor" | null
  let modalEl = null;
  let wasRunning = false;
  let escapesAtRaidStart = 0;

  function currentDayIndex() {
    const cal = window.EFRGarden?.calendar?.();
    if (Number.isFinite(Number(cal?.dayIndex))) return Number(cal.dayIndex);
    return Math.max(
      0,
      Math.floor(Number(G()?.save?.base?.garden?.completedExpeditions) || 0)
    );
  }

  function ensureSaveFields() {
    const save = G()?.save;
    if (!save) return null;
    if (!Array.isArray(save.raidEventJournal)) save.raidEventJournal = [];
    if (!Number.isFinite(Number(save.survivorFavorUntilDay))) {
      save.survivorFavorUntilDay = -1;
    }
    return save;
  }

  function recordJournal(type) {
    const save = ensureSaveFields();
    if (!save) return;
    save.raidEventJournal.push({
      day: currentDayIndex(),
      type,
      label: EVENT_LABELS[type] || type
    });
    while (save.raidEventJournal.length > 100) save.raidEventJournal.shift();
    G()?.persist?.();
  }

  function worldSize() {
    const world = G()?.world;
    const width = Number(world?.walls?.[0]?.w) || 1920;
    const height = Number(world?.walls?.[2]?.h) || 1080;
    return { width, height };
  }

  // Open-ground point at a preferred distance band from the player,
  // using the same rejection-sampling pattern as the mission offers.
  function findOpenPoint(minPlayerDist, maxPlayerDist) {
    const game = G();
    const world = game?.world;
    const player = game?.player;
    if (!world || !player) return null;
    const { width, height } = worldSize();
    const buildings = Array.isArray(world.buildings) ? world.buildings : [];

    const isOpen = (x, y, margin = 42) => {
      if (x < 18 + margin || x > width - 18 - margin) return false;
      if (y < 18 + margin || y > height - 18 - margin) return false;
      return !buildings.some(building =>
        x >= building.x - margin &&
        x <= building.x + building.w + margin &&
        y >= building.y - margin &&
        y <= building.y + building.h + margin
      );
    };

    for (let relax = 0; relax < 3; relax++) {
      const minDist = minPlayerDist * (relax === 0 ? 1 : relax === 1 ? 0.6 : 0.25);
      for (let attempt = 0; attempt < 400; attempt++) {
        const x = 60 + Math.random() * (width - 120);
        const y = 60 + Math.random() * (height - 120);
        const d = Math.hypot(x - player.x, y - player.y);
        if (d < minDist) continue;
        if (maxPlayerDist && d > maxPlayerDist && relax === 0) continue;
        if (!isOpen(x, y)) continue;
        return { x, y };
      }
    }
    return null;
  }

  function isTrainer() {
    return G()?.save?.player?.classId === "trainer";
  }

  function pickEventType() {
    const pool = [
      ["pod", 3],
      ["merchant", 2],
      ["survivor", 2],
      ["storm", 2]
    ];
    // Rare pets follow the existing acquisition rules: wild encounters
    // (and therefore captures) are trainer-only in efr_pet.js.
    if (isTrainer()) pool.push(["pet", 2]);
    const total = pool.reduce((sum, [, w]) => sum + w, 0);
    let roll = Math.random() * total;
    for (const [type, w] of pool) {
      roll -= w;
      if (roll <= 0) return type;
    }
    return "pod";
  }

  function ensureWorldState() {
    const game = G();
    if (!game?.running || !game.world) return null;
    if (observedWorld === game.world && state) return state;

    observedWorld = game.world;
    escapesAtRaidStart = Math.max(0, Math.floor(Number(game.save?.escapes) || 0));
    const willOccur = Math.random() < EVENT_CHANCE;
    state = {
      world: game.world,
      elapsed: 0,
      willOccur,
      type: willOccur ? pickEventType() : null,
      triggerAt:
        TRIGGER_MIN_SECONDS +
        Math.random() * (TRIGGER_MAX_SECONDS - TRIGGER_MIN_SECONDS),
      triggered: false,
      pod: null,
      merchant: null,
      survivor: null,
      storm: null,
      petSpawned: false
    };
    return state;
  }

  // ---- supply pod ----

  function highRarityMaterialPool() {
    const catalog = window.EFRContentExpansion?.catalog || window.EFRCombat;
    const pool = catalog?.materialLootPool?.() || catalog?.materials || [];
    const rarityOf = name => Number(
      catalog?.materialRarity?.(name) ||
      catalog?.materialRarities?.[name] ||
      0
    );
    const candidates = [...new Set(pool)].filter(name =>
      typeof name === "string" && name.length > 0 && rarityOf(name) >= 4
    );
    return { candidates, rarityOf };
  }

  function materialItem(name, rarity) {
    return {
      name,
      kind: "material",
      amount: 1,
      rarity,
      value: 0,
      slots: 1,
      gridW: 1,
      gridH: 1,
      weight: 1
    };
  }

  function cloneEnemyForPod(x, y, alertX, alertY) {
    const game = G();
    const enemies = Array.isArray(game?.enemies) ? game.enemies : [];
    const template = enemies.find(enemy => enemy && !enemy.dead && !enemy.boss);
    if (!template) return null;
    const clone = {
      ...template,
      // 装備は深くコピーする（参照共有すると残弾・ドロップが連動する）。
      gear: template.gear
        ? JSON.parse(JSON.stringify(template.gear))
        : null,
      x,
      y,
      r: Math.max(12, Number(template.r) || 15),
      hp: Math.max(1, Number(template.maxHp) || Number(template.hp) || 60),
      maxHp: Math.max(1, Number(template.maxHp) || Number(template.hp) || 60),
      buildingId: null,
      facingX: 1,
      facingY: 0,
      alerted: true,
      lastSeenX: alertX,
      lastSeenY: alertY,
      searchTimer: 0,
      alertX,
      alertY,
      alertConfidence: 1,
      alertTimer: 8,
      alertRole: null,
      alertSource: null,
      alertShareTimer: 0,
      aiming: false,
      aimTimer: 0,
      aimTargetX: null,
      aimTargetY: null,
      dead: false,
      loot: null,
      revealedLootCount: 0,
      burstLeft: 0,
      reloadTimer: 0,
      aimLine: false,
      swingState: null,
      swingTimer: 0,
      strafePending: false
    };
    // クローンも装備付与＋クラス導出を通す（装備が無ければ抽選し直す）。
    try { game.assignEnemyGear?.(clone, Math.random); } catch (_) {}
    return clone;
  }

  function triggerPod() {
    const game = G();
    const point = findOpenPoint(480, null);
    if (!point) return false;

    const { candidates, rarityOf } = highRarityMaterialPool();
    const loot = [];
    for (let i = 0; i < 2 && candidates.length; i++) {
      const name = candidates[Math.floor(Math.random() * candidates.length)];
      loot.push(materialItem(name, rarityOf(name)));
    }
    loot.push({
      name: "救急キット",
      kind: "heal",
      value: 70,
      weight: 1,
      slots: 1,
      gridW: 1,
      gridH: 1
    });
    if (Math.random() < 0.25) {
      loot.push({
        name: "変異核",
        kind: "material",
        amount: 1,
        rarity: 5,
        value: 0,
        slots: 9,
        gridW: 3,
        gridH: 3,
        weight: 8
      });
    }

    const container = {
      id: "efr-event-supply-pod",
      type: "補給ポッド",
      x: point.x,
      y: point.y,
      buildingId: null,
      searched: false,
      loot: null,
      preloadedLoot: loot
    };
    game.containers.push(container);

    for (let i = 0; i < POD_GUARD_COUNT; i++) {
      const angle = (Math.PI * 2 * i) / POD_GUARD_COUNT + 0.7;
      const guard = cloneEnemyForPod(
        point.x + Math.cos(angle) * 190,
        point.y + Math.sin(angle) * 190,
        point.x,
        point.y
      );
      if (guard) game.enemies.push(guard);
    }

    state.pod = { x: point.x, y: point.y, containerId: container.id };
    game.logMessage?.("補給ポッドが落下した。煙の上がる場所へ敵も集まっている");
    return true;
  }

  // ---- traveling merchant ----

  function merchantSellPrice(item) {
    const core = window.EFRBaseCore;
    if (!core?.itemBasicValue) return 0;
    return Math.max(1, Math.floor(core.itemBasicValue(item) * MERCHANT_SELL_RATE));
  }

  function merchantBuyPrice(item) {
    const core = window.EFRBaseCore;
    if (!core?.itemBasicValue) return 0;
    return Math.max(
      10,
      Math.ceil(core.itemBasicValue(item) * MERCHANT_BUY_MULTIPLIER)
    );
  }

  function generateMerchantStock() {
    const stock = [];
    const { candidates, rarityOf } = highRarityMaterialPool();
    for (let i = 0; i < 2 && candidates.length; i++) {
      const name = candidates[Math.floor(Math.random() * candidates.length)];
      const item = materialItem(name, rarityOf(name));
      stock.push({ item, price: merchantBuyPrice(item), sold: false });
    }
    const kit = {
      name: "救急キット",
      kind: "heal",
      value: 70,
      weight: 1,
      slots: 1,
      gridW: 1,
      gridH: 1
    };
    stock.push({ item: kit, price: merchantBuyPrice(kit), sold: false });

    if (Math.random() < 0.30) {
      const recipes = (window.EFRContentExpansion?.recipes || []).filter(
        recipe => recipe && recipe.researchable !== false && recipe.id
      );
      if (recipes.length) {
        const recipe = recipes[Math.floor(Math.random() * recipes.length)];
        const blueprint = {
          name: "設計図：" + String(recipe.name || ""),
          kind: "blueprint",
          recipeId: String(recipe.id || ""),
          slots: 1,
          weight: 0.2
        };
        stock.push({ item: blueprint, price: merchantBuyPrice(blueprint), sold: false });
      }
    }
    return stock;
  }

  function triggerMerchant() {
    const point = findOpenPoint(320, 760);
    if (!point) return false;
    state.merchant = { x: point.x, y: point.y, stock: generateMerchantStock() };
    G()?.logMessage?.("近くに行商人のキャンプがある。戦利品を高く買い取ってくれる");
    return true;
  }

  // ---- injured survivor ----

  function triggerSurvivor() {
    const point = findOpenPoint(300, 680);
    if (!point) return false;
    state.survivor = { x: point.x, y: point.y, mode: "waiting" };
    G()?.logMessage?.("助けを求める声が聞こえる。負傷した生存者がいるようだ");
    return true;
  }

  function grantSurvivorFavor(chance) {
    if (Math.random() >= chance) return false;
    const save = ensureSaveFields();
    if (!save) return false;
    save.survivorFavorUntilDay = currentDayIndex() + SURVIVOR_FAVOR_DAYS;
    G()?.persist?.();
    G()?.logMessage?.(
      `生存者が拠点で恩返しをしてくれる。${SURVIVOR_FAVOR_DAYS}日間、店の購入価格が1割引になる`
    );
    return true;
  }

  function healSurvivor() {
    const game = G();
    const survivor = state?.survivor;
    if (!survivor || survivor.mode !== "waiting") return false;
    const loot = Array.isArray(game.player?.loot) ? game.player.loot : [];
    const index = loot.findIndex(item =>
      item && item.name === "包帯" && (Number(item.amount) || 1) > 0
    );
    if (index < 0) {
      game.logMessage?.("包帯を持っていない");
      return false;
    }
    const bandage = loot[index];
    if ((Number(bandage.amount) || 1) > 1 && bandage.kind === "material") {
      bandage.amount -= 1;
    } else {
      loot.splice(index, 1);
    }
    survivor.mode = "gone";
    window.EFRMissions?.addRaidCredits?.(SURVIVOR_HEAL_REWARD);
    game.logMessage?.(
      `生存者を治療した。礼に${SURVIVOR_HEAL_REWARD}クレジット（仮）を受け取った`
    );
    grantSurvivorFavor(SURVIVOR_FAVOR_CHANCE_HEAL);
    game.renderInventory?.();
    closeModal();
    return true;
  }

  function startEscort() {
    const survivor = state?.survivor;
    if (!survivor || survivor.mode !== "waiting") return false;
    survivor.mode = "following";
    G()?.logMessage?.("生存者を脱出口まで護衛する。離れすぎないよう注意");
    closeModal();
    return true;
  }

  function completeEscort(atBase) {
    const game = G();
    const survivor = state?.survivor;
    if (!survivor || survivor.mode !== "following") return;
    survivor.mode = "escorted";
    if (atBase) {
      window.EFRBaseCore?.addCurrency?.(SURVIVOR_ESCORT_REWARD);
      game.logMessage?.(
        `生存者を無事に送り届けた。礼に${SURVIVOR_ESCORT_REWARD}クレジットを受け取った`
      );
    } else {
      window.EFRMissions?.addRaidCredits?.(SURVIVOR_ESCORT_REWARD);
      game.logMessage?.(
        `生存者が脱出口へたどり着いた。礼に${SURVIVOR_ESCORT_REWARD}クレジット（仮）を受け取った`
      );
    }
    grantSurvivorFavor(SURVIVOR_FAVOR_CHANCE_ESCORT);
  }

  function updateSurvivor(dt) {
    const game = G();
    const survivor = state?.survivor;
    if (!survivor || survivor.mode !== "following" || !game?.player) return;
    const player = game.player;

    const exit = game.world?.exit;
    const paid = window.EFRMissions?.getExtractionPoint?.();
    const targets = [];
    if (exit) targets.push({ x: exit.x + (exit.w || 0) / 2, y: exit.y + (exit.h || 0) / 2 });
    if (paid) targets.push({ x: paid.x, y: paid.y });
    for (const target of targets) {
      if (Math.hypot(survivor.x - target.x, survivor.y - target.y) < 80) {
        completeEscort(false);
        return;
      }
    }

    const dx = player.x - survivor.x;
    const dy = player.y - survivor.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 520) {
      // Catch up when left far behind (same spirit as pet follow).
      survivor.x = player.x - (player.facingX || 1) * 36;
      survivor.y = player.y - (player.facingY || 0) * 36;
      return;
    }
    if (distance <= 44) return;
    const speed = 168;
    const step = Math.min(distance - 40, speed * dt);
    const nx = survivor.x + (dx / distance) * step;
    const ny = survivor.y + (dy / distance) * step;
    if (typeof game.blocked === "function") {
      if (!game.blocked({ x: nx, y: survivor.y, r: 12 })) survivor.x = nx;
      if (!game.blocked({ x: survivor.x, y: ny, r: 12 })) survivor.y = ny;
    } else {
      survivor.x = nx;
      survivor.y = ny;
    }
  }

  // ---- contamination storm ----

  function triggerStorm() {
    state.storm = {
      phase: "omen",
      omenLeft: STORM_OMEN_SECONDS,
      level: 0,
      tick: 0,
      boosted: false
    };
    G()?.logMessage?.("空の色が変わってきた。汚染嵐の前触れだ");
    return true;
  }

  function updateStorm(dt) {
    const game = G();
    const storm = state?.storm;
    if (!storm || !game?.player) return;

    if (storm.phase === "omen") {
      storm.omenLeft -= dt;
      if (storm.omenLeft > 0) return;
      storm.phase = "active";
      game.logMessage?.("汚染嵐が来た。長居は危険だが、汚染素材が表面化している");
      // The storm churns contamination materials to the surface of
      // unsearched containers (the deeper you play, the more you gain).
      if (!storm.boosted) {
        storm.boosted = true;
        for (const container of game.containers || []) {
          if (!container || container.searched) continue;
          if (!Array.isArray(container.preloadedLoot)) continue;
          if (Math.random() >= STORM_BOOST_CHANCE) continue;
          const item = window.EFRContamination?.rollContaminationItem?.();
          if (item) container.preloadedLoot.push(item);
        }
      }
      return;
    }

    storm.level = Math.min(1, storm.level + dt / STORM_RISE_SECONDS);
    const resistance = window.EFRContamination?.playerResistance?.() ?? 0;

    if (storm.level > 0.3) {
      const aim = window.EFRCombat?.aim;
      if (aim) {
        const floor = 0.30 * storm.level * (1 - resistance);
        aim.spreadState = Math.max(Number(aim.spreadState) || 0, floor);
        aim.accuracy = 1 - Math.min(1, aim.spreadState);
      }
    }

    storm.tick += dt;
    while (storm.tick >= 1.5) {
      storm.tick -= 1.5;
      if (storm.level < 0.2) continue;
      const damage = Math.round((1 + 5 * storm.level) * (1 - resistance));
      if (damage > 0 && Number(game.player.hp) > 0) {
        game.applyDamage?.(game.player, damage);
      }
    }
  }

  // ---- rare pet ----

  function triggerPet() {
    const spawned = window.EFRPet?.spawnRareWildPet?.() === true;
    state.petSpawned = spawned;
    return spawned;
  }

  // ---- trigger dispatch ----

  function triggerEvent() {
    if (!state || state.triggered) return;
    state.triggered = true;
    let ok = false;
    if (state.type === "pod") ok = triggerPod();
    else if (state.type === "merchant") ok = triggerMerchant();
    else if (state.type === "survivor") ok = triggerSurvivor();
    else if (state.type === "storm") ok = triggerStorm();
    else if (state.type === "pet") ok = triggerPet();
    if (ok) recordJournal(state.type);
    else state.triggered = false; // retry on a later frame (e.g. no open point yet)
  }

  // ---- merchant / survivor modal (mission-modal visual paradigm) ----

  function ensureModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement("section");
    modalEl.id = "efrEventModal";
    modalEl.className = "efrMissionModal hidden";
    modalEl.setAttribute("aria-hidden", "true");
    modalEl.innerHTML = `
      <div class="efrMissionBackdrop" data-event-action="close"></div>
      <div class="efrMissionWindow" role="dialog" aria-modal="true">
        <header class="efrMissionHeader">
          <div class="efrMissionIcon" aria-hidden="true">!</div>
          <div class="efrMissionHeadings">
            <span class="efrMissionEyebrow">RAID EVENT</span>
            <h2 class="efrMissionHeaderTitle" id="efrEventTitle">イベント</h2>
          </div>
          <button class="efrMissionClose" type="button" aria-label="閉じる" data-event-action="close">×</button>
        </header>
        <div class="efrMissionBody" id="efrEventBody"></div>
      </div>`;
    document.body.appendChild(modalEl);
    modalEl.addEventListener("click", event => {
      const actionEl = event.target?.closest?.("[data-event-action]");
      if (!actionEl) return;
      const action = actionEl.dataset.eventAction;
      if (action === "close") closeModal();
      else if (action === "sell") sellToMerchant(Number(actionEl.dataset.index));
      else if (action === "buy") buyFromMerchant(Number(actionEl.dataset.index));
      else if (action === "heal") healSurvivor();
      else if (action === "escort") startEscort();
    });
    return modalEl;
  }

  function esc(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function itemLabel(item) {
    const game = G();
    const name = game?.inventoryItemName?.(item) || item?.name || "アイテム";
    const amount = Math.max(1, Math.floor(Number(item?.amount) || 1));
    return amount > 1 ? `${name} ×${amount}` : name;
  }

  function openModal(kind) {
    modalKind = kind;
    const el = ensureModal();
    renderModal();
    el.classList.remove("hidden");
    el.setAttribute("aria-hidden", "false");
    G()?.refreshInteraction?.();
  }

  function closeModal() {
    modalKind = null;
    if (modalEl) {
      modalEl.classList.add("hidden");
      modalEl.setAttribute("aria-hidden", "true");
    }
    G()?.refreshInteraction?.();
  }

  function isModalOpen() {
    return modalKind !== null;
  }

  function sellableLoot() {
    const game = G();
    const loot = Array.isArray(game?.player?.loot) ? game.player.loot : [];
    const core = window.EFRBaseCore;
    return loot
      .map((item, index) => ({ item, index }))
      .filter(({ item }) =>
        item &&
        item.kind !== "pet" &&
        !(core?.isCaseItem?.(item)) &&
        merchantSellPrice(item) > 0
      );
  }

  function sellToMerchant(index) {
    const game = G();
    const loot = Array.isArray(game?.player?.loot) ? game.player.loot : [];
    const item = loot[index];
    if (!item) return;
    const price = merchantSellPrice(item);
    if (price <= 0) return;
    loot.splice(index, 1);
    window.EFRMissions?.addRaidCredits?.(price);
    game.logMessage?.(`${itemLabel(item)}を${price}クレジット（仮）で売却した`);
    game.renderInventory?.();
    renderModal();
  }

  function buyFromMerchant(stockIndex) {
    const game = G();
    const entry = state?.merchant?.stock?.[stockIndex];
    if (!entry || entry.sold) return;
    const credits = window.EFRMissions?.getRaidCredits?.() ?? 0;
    if (credits < entry.price) {
      game.logMessage?.("クレジットが不足しています");
      return;
    }
    const item = JSON.parse(JSON.stringify(entry.item));
    if (!game.addToBackpack?.(item)) {
      game.logMessage?.("バッグに空きがありません");
      return;
    }
    if (!window.EFRMissions?.spendRaidCredits?.(entry.price)) {
      // Should not happen (balance checked above); refund by removing.
      const loot = game.player.loot;
      const at = loot.indexOf(item);
      if (at >= 0) loot.splice(at, 1);
      return;
    }
    entry.sold = true;
    game.logMessage?.(`${itemLabel(entry.item)}を${entry.price}クレジット（仮）で購入した`);
    game.renderInventory?.();
    renderModal();
  }

  function renderModal() {
    if (!modalEl || !modalKind) return;
    const title = document.getElementById("efrEventTitle");
    const body = document.getElementById("efrEventBody");
    if (!title || !body) return;
    const game = G();

    if (modalKind === "merchant" && state?.merchant) {
      title.textContent = "行商人";
      const credits = window.EFRMissions?.getRaidCredits?.() ?? 0;
      const sellRows = sellableLoot().map(({ item, index }) => `
        <div class="efrEventShopRow">
          <span>${esc(itemLabel(item))}</span>
          <button class="efrMissionButton" type="button" data-event-action="sell" data-index="${index}">売る ${merchantSellPrice(item)}</button>
        </div>`).join("");
      const buyRows = state.merchant.stock.map((entry, index) => `
        <div class="efrEventShopRow">
          <span>${esc(itemLabel(entry.item))}${entry.sold ? "（売約済み）" : ""}</span>
          <button class="efrMissionButton" type="button" data-event-action="buy" data-index="${index}" ${entry.sold || credits < entry.price ? "disabled" : ""}>買う ${entry.price}</button>
        </div>`).join("");
      body.innerHTML = `
        <p class="efrMissionDescription">戦利品を拠点より高く買い取る（売却レート45%）。取引はクレジットで行い、脱出時に確定する。</p>
        <div class="efrMissionReward"><span>クレジット</span><strong>${credits}</strong></div>
        <h3 class="efrEventShopHead">売る（バッグの中身）</h3>
        ${sellRows || "<p class=\"efrMissionNote\">売れる物がありません。</p>"}
        <h3 class="efrEventShopHead">買う（行商人の品）</h3>
        ${buyRows}
        <div class="efrMissionActions">
          <button class="efrMissionButton" type="button" data-event-action="close">立ち去る</button>
        </div>`;
      return;
    }

    if (modalKind === "survivor" && state?.survivor) {
      title.textContent = "負傷した生存者";
      const loot = Array.isArray(game?.player?.loot) ? game.player.loot : [];
      const hasBandage = loot.some(item => item && item.name === "包帯");
      body.innerHTML = `
        <p class="efrMissionDescription">怪我をして動けない生存者がいる。包帯で治療すればその場で礼がもらえる。脱出口まで護衛すれば、より大きな礼がもらえる。</p>
        <div class="efrMissionActions">
          <button class="efrMissionButton" type="button" data-event-action="heal" ${hasBandage ? "" : "disabled"}>包帯で治療する${hasBandage ? "" : "（包帯なし）"}</button>
          <button class="efrMissionButton efrMissionButtonPrimary" type="button" data-event-action="escort">護衛する</button>
          <button class="efrMissionButton" type="button" data-event-action="close">後で</button>
        </div>`;
      return;
    }

    body.innerHTML = "";
  }

  function openMerchant() {
    if (!state?.merchant) return false;
    openModal("merchant");
    return true;
  }

  function openSurvivor() {
    if (!state?.survivor || state.survivor.mode !== "waiting") return false;
    openModal("survivor");
    return true;
  }

  // ---- interaction integration (called from game.js) ----

  function getInteractables() {
    if (!state?.triggered) return [];
    const out = [];
    if (state.merchant) {
      out.push({ type: "eventMerchant", x: state.merchant.x, y: state.merchant.y });
    }
    if (state.survivor && state.survivor.mode === "waiting") {
      out.push({ type: "eventSurvivor", x: state.survivor.x, y: state.survivor.y });
    }
    return out;
  }

  function interact(type) {
    if (type === "eventMerchant") return openMerchant();
    if (type === "eventSurvivor") return openSurvivor();
    return false;
  }

  // ---- update / draw hooks ----

  function processEvents(dt) {
    const game = G();
    if (!game?.running) {
      if (wasRunning) {
        // Raid just ended: an escorted survivor who made it out with
        // the player is rewarded at base rates.
        const escapes = Math.max(0, Math.floor(Number(game?.save?.escapes) || 0));
        if (state?.survivor?.mode === "following" && escapes > escapesAtRaidStart) {
          completeEscort(true);
        }
        wasRunning = false;
      }
      return;
    }
    wasRunning = true;
    const current = ensureWorldState();
    if (!current) return;

    current.elapsed += dt;
    if (!current.triggered && current.willOccur && current.elapsed >= current.triggerAt) {
      triggerEvent();
    }
    if (current.triggered) {
      updateSurvivor(dt);
      updateStorm(dt);
    }
  }

  function drawEvents() {
    const game = G();
    if (!game?.running || !state?.triggered) return;
    const ctx = game.ctx;
    if (!ctx) return;
    const now = performance.now() * 0.001;
    const pulse = 0.5 + 0.5 * Math.sin(now * 3.2);

    if (state.pod) {
      const { x, y } = state.pod;
      ctx.save();
      // Smoke column so the pod can be spotted from a distance.
      for (let i = 0; i < 4; i++) {
        const rise = ((now * 14 + i * 16) % 64);
        ctx.fillStyle = `rgba(120,124,132,${0.30 - rise * 0.0035})`;
        ctx.beginPath();
        ctx.arc(x + Math.sin(now * 1.3 + i * 1.7) * 5, y - 18 - rise, 7 + rise * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#5d6a58";
      ctx.fillRect(x - 13, y - 8, 26, 15);
      ctx.strokeStyle = "#d8e2cf";
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 13, y - 8, 26, 15);
      ctx.fillStyle = `rgba(255,214,120,${0.35 + 0.30 * pulse})`;
      ctx.beginPath();
      ctx.arc(x, y - 14, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (state.merchant) {
      const { x, y } = state.merchant;
      ctx.save();
      ctx.fillStyle = "rgba(146,104,43,.92)";
      ctx.beginPath();
      ctx.moveTo(x - 16, y + 8);
      ctx.lineTo(x, y - 16);
      ctx.lineTo(x + 16, y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffe9b0";
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("商", x, y + 14);
      ctx.restore();
    }

    if (state.survivor && (state.survivor.mode === "waiting" || state.survivor.mode === "following")) {
      const { x, y } = state.survivor;
      ctx.save();
      ctx.fillStyle = state.survivor.mode === "waiting" ? "#b8452e" : "#3f7fbf";
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state.survivor.mode === "waiting" ? "+" : "人", x, y - 1);
      ctx.restore();
    }

    if (state.storm?.phase === "active" && state.storm.level > 0) {
      const { width, height } = worldSize();
      ctx.save();
      ctx.fillStyle = `rgba(88,120,52,${0.05 + 0.10 * state.storm.level})`;
      ctx.fillRect(-80, -80, width + 160, height + 160);
      ctx.restore();
    }
  }

  const hooks = window.EFRHooks || {};
  const previousUpdate = hooks.update;
  const previousDraw = hooks.draw;
  hooks.update = function (dt) {
    if (typeof previousUpdate === "function") previousUpdate.call(this, dt);
    processEvents(dt);
  };
  hooks.draw = function () {
    if (typeof previousDraw === "function") previousDraw.apply(this, arguments);
    drawEvents();
  };
  window.EFRHooks = hooks;

  // ---- mid-raid resume support (same pattern as missions) ----

  function snapshotRaidState() {
    if (!state) return null;
    return JSON.parse(JSON.stringify({
      willOccur: state.willOccur,
      type: state.type,
      triggerAt: state.triggerAt,
      elapsed: state.elapsed,
      triggered: state.triggered,
      pod: state.pod,
      merchant: state.merchant,
      survivor: state.survivor,
      storm: state.storm ? { ...state.storm } : null,
      petSpawned: state.petSpawned
    }));
  }

  function restoreRaidState(data) {
    const game = G();
    if (!data || !game?.running || !game.world) return false;
    const current = ensureWorldState();
    if (!current) return false;
    current.willOccur = !!data.willOccur;
    current.type = data.type || null;
    current.triggerAt = Number(data.triggerAt) || current.triggerAt;
    current.elapsed = Number(data.elapsed) || 0;
    current.triggered = !!data.triggered;
    current.pod = data.pod || null;
    current.merchant = data.merchant || null;
    current.survivor = data.survivor || null;
    current.storm = data.storm || null;
    current.petSpawned = !!data.petSpawned;
    return true;
  }

  // Test/debug hook: force the scheduled event (or a chosen type) to
  // trigger immediately. Used by the harness sanity script; not bound
  // to any player-facing UI.
  function forceTrigger(type) {
    const current = ensureWorldState();
    if (!current) return false;
    if (type && EVENT_LABELS[type]) current.type = type;
    if (!current.type) current.type = "pod";
    current.willOccur = true;
    current.triggered = false;
    triggerEvent();
    return current.triggered;
  }

  window.EFREvents = {
    getInteractables,
    interact,
    isModalOpen,
    openMerchant,
    openSurvivor,
    closeModal,
    snapshotRaidState,
    restoreRaidState,
    forceTrigger,
    getState: () => state,
    EVENT_CHANCE,
    MERCHANT_SELL_RATE,
    SURVIVOR_FAVOR_DAYS
  };
})();
