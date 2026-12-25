/* EFR medium-term commissions （中期間の依頼）: cumulative objectives
 * tracked across raids and days, accepted at a board in the hub.
 *
 * Design (2026-12-10, kiria-approved):
 * - The board (hub tab 「依頼」) holds up to 5 OFFERS and up to 4
 *   ACTIVE commissions (2026-12-25 きりあ: タルコフ/だっこふ風に
 *   依頼を増やす。博物館・現地任務・条件脱出の型を追加). Accepting starts a deadline of 7 in-game
 *   days (the calendar day index advances when sleeping at the base;
 *   see EFRGarden.calendar). Expiry simply discards the commission:
 *   no penalty, progress is lost.
 * - Progress is CUMULATIVE and counted from real play via small
 *   noteAction hooks at the source systems (craft in
 *   efr_base_integration.js, harvest in efr_garden.js, pet level /
 *   tame in efr_pet.js) plus this module's own raid polling for
 *   kills, containers opened and successful extractions.
 * - Types: delivery (hand in materials from the stash at the board),
 *   extermination (enemy kinds), exploration (extractions /
 *   containers), production (crafts / harvests), pet (levels /
 *   tames). Targets are scaled for roughly 3-6 days of normal play
 *   (1 day = several raids plus base work):
 *     delivery: rarity1 x40-60, rarity2 x25-40, rarity3 x12-20,
 *               rarity4 x6-10 (about 2-4 raids of focused looting)
 *     extermination: any x25-40, human x15-25, arcane x12-20,
 *               mutant x5-8, boss x1 (a raid fields ~10-15 enemies)
 *     exploration: extractions x4-6, containers x25-40
 *     production: crafts x8-15, harvests x10-18
 *     pet: levels x3-5, tames x1-2 (pet templates are only offered
 *               when the player owns a pet or is a trainer)
 * - Rewards (kiria's instruction): CREDITS + BLUEPRINT FRAGMENTS
 *   （設計図の欠片）. Credits pay ~60% of the delivered/target
 *   content's basic value equivalent (better than the 30% sell rate,
 *   so commissions beat bulk selling), plus 1-4 fragments.
 * - Fragments are a save counter (save.blueprintFragments), not a
 *   grid item, so rewards can never fail on stash space. Sink:
 *   FRAGMENT_EXCHANGE_COST (10) fragments at the board exchange for
 *   one random UNOWNED blueprint item (researchable recipe that is
 *   neither unlocked, nor blueprint-available, nor already held).
 */
(() => {
  "use strict";

  const G = () => window.EFRGame;
  const MAX_ACTIVE = 4;
  const MAX_OFFERS = 5;
  const DEADLINE_DAYS = 7;
  const FRAGMENT_EXCHANGE_COST = 10;
  // counterKeyで進捗を数える依頼種別 (納品・討伐以外)。
  const COUNTER_KINDS = new Set(
    ["exploration", "production", "pet", "museum", "field"]);

  let observedWorld = null;
  let countedEnemies = new WeakSet();
  let countedContainers = new WeakSet();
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

  function ensureState() {
    const save = G()?.save;
    if (!save) return null;
    if (!save.commissions || typeof save.commissions !== "object") {
      save.commissions = { offers: [], active: [] };
    }
    if (!Array.isArray(save.commissions.offers)) save.commissions.offers = [];
    if (!Array.isArray(save.commissions.active)) save.commissions.active = [];
    save.blueprintFragments = Math.max(
      0,
      Math.floor(Number(save.blueprintFragments) || 0)
    );
    return save.commissions;
  }

  function randInt(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1));
  }

  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  // ---- templates ----

  function materialPoolByRarity() {
    const catalog = window.EFRContentExpansion?.catalog || window.EFRCombat;
    const rarities = catalog?.materialRarities || {};
    const byRarity = { 1: [], 2: [], 3: [], 4: [] };
    for (const [name, rarity] of Object.entries(rarities)) {
      const r = Number(rarity);
      if (!byRarity[r]) continue;
      // Exclude seeds (farm loop has its own economy) and the mutant
      // core (a trophy item, not a bulk material).
      if (name.endsWith("の種") || name === "変異核") continue;
      byRarity[r].push(name);
    }
    return byRarity;
  }

  function materialBasicValue(name) {
    const core = window.EFRBaseCore;
    if (!core?.itemBasicValue) return 10;
    return Math.max(
      1,
      Number(core.itemBasicValue({ name, kind: "material", amount: 1 })) || 10
    );
  }

  const TEMPLATES = [
    // delivery
    () => {
      const byRarity = materialPoolByRarity();
      const rarity = pick([1, 1, 2, 2, 3, 3, 4]);
      const pool = byRarity[rarity];
      if (!pool?.length) return null;
      const name = pick(pool);
      const target = { 1: randInt(40, 60), 2: randInt(25, 40), 3: randInt(12, 20), 4: randInt(6, 10) }[rarity];
      const value = materialBasicValue(name) * target;
      return {
        kind: "delivery",
        label: `${name}を${target}個納品`,
        materialName: name,
        target,
        rewardCredits: Math.ceil(value * 0.6),
        rewardFragments: Math.min(4, Math.max(1, rarity - 1)) + (rarity >= 3 ? 1 : 0)
      };
    },
    // extermination
    () => {
      const variant = pick([
        { key: "any", label: "敵", target: randInt(25, 40), credits: 4200 },
        { key: "human", label: "人間型の敵", target: randInt(15, 25), credits: 3800 },
        { key: "arcane", label: "アーケイン個体", target: randInt(12, 20), credits: 4600 },
        { key: "mutant", label: "変異個体", target: randInt(5, 8), credits: 5200 },
        { key: "boss", label: "ボス", target: 1, credits: 7000 }
      ]);
      return {
        kind: "extermination",
        label: `${variant.label}を${variant.target}体討伐`,
        enemyKey: variant.key,
        target: variant.target,
        rewardCredits: variant.credits,
        rewardFragments: variant.key === "boss" ? 4 : randInt(2, 3)
      };
    },
    // exploration
    () => {
      const variant = pick([
        { key: "extractions", label: "脱出成功", target: randInt(4, 6), credits: 3800 },
        { key: "containers", label: "コンテナ調査", target: randInt(25, 40), credits: 3400 }
      ]);
      return {
        kind: "exploration",
        label: `${variant.label} ${variant.target}回`,
        counterKey: variant.key,
        target: variant.target,
        rewardCredits: variant.credits,
        rewardFragments: randInt(1, 3)
      };
    },
    // production
    () => {
      const variant = pick([
        { key: "craft", label: "クラフト", target: randInt(8, 15), credits: 3000 },
        { key: "harvest", label: "作物の収穫", target: randInt(10, 18), credits: 2800 }
      ]);
      return {
        kind: "production",
        label: `${variant.label} ${variant.target}回`,
        counterKey: variant.key,
        target: variant.target,
        rewardCredits: variant.credits,
        rewardFragments: randInt(1, 3)
      };
    },
    // pet (only when feasible; filtered in generateOffer)
    () => {
      const variant = pick([
        { key: "petLevel", label: "ペットのレベルアップ", target: randInt(3, 5), credits: 3200 },
        { key: "petTame", label: "野生ペットの仲間入り", target: randInt(1, 2), credits: 4200 }
      ]);
      return {
        kind: "pet",
        label: `${variant.label} ${variant.target}回`,
        counterKey: variant.key,
        target: variant.target,
        rewardCredits: variant.credits,
        rewardFragments: randInt(2, 3)
      };
    },
    // museum (2026-12-25): 寄贈と星上げ。報酬は色違い券が軸。
    () => {
      const variant = pick([
        { key: "museumDonate", label: "博物館へ寄贈",
          target: randInt(5, 12), credits: 2600, tokens: 0 },
        { key: "museumStar", label: "展示品の星上げ",
          target: randInt(1, 2), credits: 4200, tokens: 1 }
      ]);
      return {
        kind: "museum",
        label: `${variant.label} ${variant.target}回`,
        counterKey: variant.key,
        target: variant.target,
        rewardCredits: variant.credits,
        rewardFragments: randInt(1, 2),
        rewardVariantTokens: variant.tokens
      };
    },
    // field missions / conditional exits (タルコフ風の現地依頼)
    () => {
      const variant = pick([
        { key: "fieldMission", label: "現地任務の達成",
          target: randInt(2, 4), credits: 3600 },
        { key: "condExit", label: "条件つき脱出地点からの脱出",
          target: randInt(2, 3), credits: 4400 }
      ]);
      return {
        kind: "field",
        label: `${variant.label} ${variant.target}回`,
        counterKey: variant.key,
        target: variant.target,
        rewardCredits: variant.credits,
        rewardFragments: randInt(1, 3),
        rewardVariantTokens: variant.key === "condExit" ? 1 : 0
      };
    }
  ];

  function petTemplateFeasible(template) {
    if (template.kind !== "pet") return true;
    const save = G()?.save;
    const ownsPet = Array.isArray(save?.animals) && save.animals.length > 0;
    if (template.counterKey === "petLevel") return ownsPet;
    // Taming is trainer-only in the existing pet rules.
    return ownsPet || save?.player?.classId === "trainer";
  }

  let offerSeq = 0;

  function generateOffer() {
    for (let attempt = 0; attempt < 12; attempt++) {
      const make = pick(TEMPLATES);
      const template = make();
      if (!template) continue;
      if (!petTemplateFeasible(template)) continue;
      offerSeq += 1;
      return {
        id: "commission-" + Date.now().toString(36) + "-" + offerSeq,
        ...template,
        progress: 0
      };
    }
    return null;
  }

  function fillOffers() {
    const board = ensureState();
    if (!board) return;
    while (board.offers.length < MAX_OFFERS) {
      const offer = generateOffer();
      if (!offer) break;
      board.offers.push(offer);
    }
  }

  // ---- lifecycle ----

  function refreshExpiry() {
    const board = ensureState();
    if (!board) return [];
    const today = currentDayIndex();
    const expired = [];
    board.active = board.active.filter(entry => {
      const gone = today - entry.acceptedDay >= DEADLINE_DAYS;
      if (gone) expired.push(entry);
      return !gone;
    });
    if (expired.length) {
      G()?.persist?.();
    }
    return expired;
  }

  function daysLeft(entry) {
    return Math.max(0, DEADLINE_DAYS - (currentDayIndex() - entry.acceptedDay));
  }

  function grantReward(entry) {
    const core = window.EFRBaseCore;
    core?.addCurrency?.(entry.rewardCredits);
    const save = G()?.save;
    if (save) {
      save.blueprintFragments =
        Math.max(0, Math.floor(Number(save.blueprintFragments) || 0)) +
        entry.rewardFragments;
    }
    const tokens = Math.max(0,
      Math.floor(Number(entry.rewardVariantTokens) || 0));
    if (tokens) window.EFRMuseum?.grantVariantToken?.(tokens);
    G()?.logMessage?.(
      `依頼達成：${entry.label}。報酬 ${entry.rewardCredits}クレジット＋設計図の欠片×${entry.rewardFragments}` +
      (tokens ? `＋着替え色違い券×${tokens}` : "")
    );
  }

  function addProgress(kind, counterKey, amount, enemyKey) {
    const board = ensureState();
    if (!board || amount <= 0) return;
    refreshExpiry();
    let changed = false;
    for (const entry of [...board.active]) {
      if (entry.kind !== kind) continue;
      if (
        kind === "extermination" &&
        entry.enemyKey !== enemyKey &&
        entry.enemyKey !== "any"
      ) continue;
      if (COUNTER_KINDS.has(kind) &&
        entry.counterKey !== counterKey) continue;
      if (entry.kind === "delivery") continue; // delivery progresses only via hand-in
      entry.progress = Math.min(entry.target, entry.progress + amount);
      changed = true;
      if (entry.progress >= entry.target) {
        board.active = board.active.filter(item => item !== entry);
        grantReward(entry);
      }
    }
    if (changed) G()?.persist?.();
  }

  /* 探索HUDの常駐トラッカー用：受注中の依頼を1件1行のテキストで返す
   * （表示側は game.js の updateHudMissions がミッション行と合成する）。
   * カウンタは board.active の実値をそのまま読む（並行管理はしない）。 */
  function getActiveProgressLines() {
    const board = ensureState();
    if (!board || !Array.isArray(board.active)) return [];
    return board.active.map(entry =>
      `依頼：${entry.label} ${Math.max(0, Math.floor(Number(entry.progress) || 0))}/${entry.target}`
    );
  }

  // Called from source systems: craft (efr_base_integration.js),
  // harvest (efr_garden.js), pet level/tame (efr_pet.js).
  function noteAction(key, amount = 1) {
    const n = Math.max(0, Math.floor(Number(amount) || 0));
    if (!n) return;
    if (key === "craft") addProgress("production", "craft", n);
    else if (key === "harvest") addProgress("production", "harvest", n);
    else if (key === "petLevel") addProgress("pet", "petLevel", n);
    else if (key === "petTame") addProgress("pet", "petTame", n);
    else if (key === "museumDonate") addProgress("museum", "museumDonate", n);
    else if (key === "museumStar") addProgress("museum", "museumStar", n);
    else if (key === "fieldMission") addProgress("field", "fieldMission", n);
    else if (key === "condExit") addProgress("field", "condExit", n);
  }

  function enemyKindKey(enemy) {
    if (!enemy) return null;
    if (enemy.boss) return "boss";
    if (enemy.efrContaminationMutant) return "mutant";
    if (enemy.weaponProfile?.class === "staff" || enemy.role === "caster") return "arcane";
    return "human";
  }

  function noteKill(enemy) {
    if (!enemy || enemy.trainingDummy) return;
    const key = enemyKindKey(enemy);
    if (!key) return;
    // addProgress matches the specific kind and the "any" kind.
    addProgress("extermination", null, 1, key);
  }

  // Raid polling: kills, containers, extraction success.
  function processRaid(dt) {
    const game = G();
    if (!game?.running) {
      if (wasRunning) {
        const escapes = Math.max(0, Math.floor(Number(game?.save?.escapes) || 0));
        if (escapes > escapesAtRaidStart) {
          addProgress("exploration", "extractions", escapes - escapesAtRaidStart);
        }
        wasRunning = false;
      }
      return;
    }
    if (!wasRunning) {
      wasRunning = true;
      escapesAtRaidStart = Math.max(0, Math.floor(Number(game.save?.escapes) || 0));
    }
    if (observedWorld !== game.world) {
      observedWorld = game.world;
      countedEnemies = new WeakSet();
      countedContainers = new WeakSet();
    }
    for (const enemy of game.enemies || []) {
      if (!enemy?.dead || countedEnemies.has(enemy)) continue;
      countedEnemies.add(enemy);
      noteKill(enemy);
    }
    for (const container of game.containers || []) {
      if (!container?.searched || countedContainers.has(container)) continue;
      countedContainers.add(container);
      addProgress("exploration", "containers", 1);
    }
  }

  const hooks = window.EFRHooks || {};
  const previousUpdate = hooks.update;
  hooks.update = function (dt) {
    if (typeof previousUpdate === "function") previousUpdate.call(this, dt);
    processRaid(dt);
  };
  window.EFRHooks = hooks;

  // ---- board actions ----

  function acceptOffer(id) {
    const board = ensureState();
    if (!board) return false;
    refreshExpiry();
    if (board.active.length >= MAX_ACTIVE) {
      G()?.logMessage?.("受注中の依頼がいっぱいです");
      return false;
    }
    const index = board.offers.findIndex(offer => offer.id === id);
    if (index < 0) return false;
    const [offer] = board.offers.splice(index, 1);
    board.active.push({ ...offer, progress: 0, acceptedDay: currentDayIndex() });
    fillOffers();
    G()?.persist?.();
    G()?.logMessage?.(`依頼を受注した：${offer.label}（期限${DEADLINE_DAYS}日）`);
    return true;
  }

  function rerollOffer(id) {
    const board = ensureState();
    if (!board) return false;
    const index = board.offers.findIndex(offer => offer.id === id);
    if (index < 0) return false;
    const fresh = generateOffer();
    if (fresh) board.offers[index] = fresh;
    G()?.persist?.();
    return true;
  }

  function abandonActive(id) {
    const board = ensureState();
    if (!board) return false;
    const before = board.active.length;
    board.active = board.active.filter(entry => entry.id !== id);
    if (board.active.length !== before) {
      G()?.persist?.();
      return true;
    }
    return false;
  }

  function deliver(id) {
    const board = ensureState();
    const core = window.EFRBaseCore;
    if (!board || !core) return false;
    refreshExpiry();
    const entry = board.active.find(item => item.id === id);
    if (!entry || entry.kind !== "delivery") return false;
    const remaining = entry.target - entry.progress;
    if (remaining <= 0) return false;
    const held = core.materialCount(entry.materialName);
    const amount = Math.min(remaining, held);
    if (amount <= 0) {
      G()?.logMessage?.(`${entry.materialName}を持っていません`);
      return false;
    }
    if (!core.consumeMaterials({ [entry.materialName]: amount })) {
      G()?.logMessage?.("納品に失敗しました");
      return false;
    }
    entry.progress += amount;
    G()?.logMessage?.(`${entry.materialName}を${amount}個納品した（${entry.progress}/${entry.target}）`);
    if (entry.progress >= entry.target) {
      board.active = board.active.filter(item => item !== entry);
      grantReward(entry);
    }
    G()?.persist?.();
    window.EFRHub?.render?.();
    return true;
  }

  // ---- blueprint fragment exchange ----

  function unownedBlueprintRecipes() {
    const save = G()?.save;
    if (!save) return [];
    const unlocked = save.research?.unlocked || {};
    const available = save.research?.available || {};
    const heldIds = new Set(
      (Array.isArray(save.stash) ? save.stash : [])
        .filter(item => item?.kind === "blueprint")
        .map(item => String(item.recipeId || ""))
    );
    return (window.EFRContentExpansion?.recipes || []).filter(recipe =>
      recipe &&
      recipe.researchable !== false &&
      recipe.id &&
      !unlocked[recipe.id] &&
      !available[recipe.id] &&
      !heldIds.has(String(recipe.id))
    );
  }

  function exchangeFragments() {
    const save = G()?.save;
    const core = window.EFRBaseCore;
    if (!save || !core) return false;
    ensureState();
    if (save.blueprintFragments < FRAGMENT_EXCHANGE_COST) {
      G()?.logMessage?.(`設計図の欠片が不足しています（必要 ${FRAGMENT_EXCHANGE_COST}）`);
      return false;
    }
    const candidates = unownedBlueprintRecipes();
    if (!candidates.length) {
      G()?.logMessage?.("交換できる未所持の設計図がありません");
      return false;
    }
    const recipe = pick(candidates);
    const item = {
      name: "設計図：" + String(recipe.name || ""),
      kind: "blueprint",
      recipeId: String(recipe.id || ""),
      slots: 1,
      weight: 0.2
    };
    if (!core.addStashItem(item)) {
      G()?.logMessage?.("倉庫に空きがないため交換できません");
      return false;
    }
    save.blueprintFragments -= FRAGMENT_EXCHANGE_COST;
    G()?.persist?.();
    G()?.logMessage?.(`設計図の欠片${FRAGMENT_EXCHANGE_COST}個を「${item.name}」と交換した`);
    window.EFRHub?.render?.();
    return true;
  }

  // ---- board rendering (hub tab) ----

  function esc(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderBoard() {
    const board = ensureState();
    if (!board) return "";
    refreshExpiry();
    fillOffers();
    const save = G()?.save;
    const fragments = Math.max(0, Math.floor(Number(save?.blueprintFragments) || 0));
    const core = window.EFRBaseCore;
    const unowned = unownedBlueprintRecipes().length;

    const activeHtml = board.active.length
      ? board.active.map(entry => {
          const deliverButton = entry.kind === "delivery"
            ? `<button type="button" class="hubPrimary" data-commission-action="deliver" data-id="${esc(entry.id)}">納品する（所持 ${core?.materialCount?.(entry.materialName) ?? 0}）</button>`
            : "";
          return `
          <article class="hubFacilityCard"${entry.materialName ? ` data-item-info-name="${esc(entry.materialName)}" data-item-info-kind="material"` : ""}>
            <h4>${esc(entry.label)}</h4>
            <p>進捗 ${entry.progress} / ${entry.target} ・ 残り ${daysLeft(entry)} 日${window.EFRGarden?.waitLabelDays?.(daysLeft(entry))||""}</p>
            <p>報酬：${entry.rewardCredits} クレジット ＋ 設計図の欠片 ×${entry.rewardFragments}${entry.rewardVariantTokens ? ` ＋ 着替え色違い券 ×${entry.rewardVariantTokens}` : ""}</p>
            <div class="hubFacilityActions">
              ${deliverButton}
              <button type="button" data-commission-action="abandon" data-id="${esc(entry.id)}">破棄</button>
            </div>
          </article>`;
        }).join("")
      : "<p>受注中の依頼はありません。</p>";

    const offersHtml = board.offers.map(offer => `
      <article class="hubFacilityCard"${offer.materialName ? ` data-item-info-name="${esc(offer.materialName)}" data-item-info-kind="material"` : ""}>
        <h4>${esc(offer.label)}</h4>
        <p>報酬：${offer.rewardCredits} クレジット ＋ 設計図の欠片 ×${offer.rewardFragments}${offer.rewardVariantTokens ? ` ＋ 着替え色違い券 ×${offer.rewardVariantTokens}` : ""} ・ 期限 ${DEADLINE_DAYS} 日</p>
        <div class="hubFacilityActions">
          <button type="button" class="hubPrimary" data-commission-action="accept" data-id="${esc(offer.id)}" ${board.active.length >= MAX_ACTIVE ? "disabled" : ""}>受注する</button>
          <button type="button" data-commission-action="reroll" data-id="${esc(offer.id)}">入れ替え</button>
        </div>
      </article>`).join("");

    return `
      <div class="hubFacilityDashboard">
        <section class="hubSection">
          <div class="hubDashboardSectionHead">
            <div><h3>依頼ボード（中期間）</h3></div>
            <span>設計図の欠片：${fragments} 個</span>
          </div>
          <div class="hubFacilityActions">
            <button type="button" class="hubPrimary" data-commission-action="exchange" ${fragments < FRAGMENT_EXCHANGE_COST || !unowned ? "disabled" : ""}>欠片${FRAGMENT_EXCHANGE_COST}個 → 未所持の設計図と交換</button>
            <span>${unowned ? `交換可能な設計図：${unowned} 種` : "交換可能な設計図はありません"}</span>
          </div>
        </section>
        <section class="hubSection">
          <div class="hubDashboardSectionHead"><div><h3>受注中（${board.active.length}/${MAX_ACTIVE}）</h3></div></div>
          <div class="facilityGrid hubFacilityHomeGrid">${activeHtml}</div>
        </section>
        <section class="hubSection">
          <div class="hubDashboardSectionHead"><div><h3>新しい依頼</h3></div></div>
          <div class="facilityGrid hubFacilityHomeGrid">${offersHtml}</div>
        </section>
      </div>`;
  }

  document.addEventListener("click", event => {
    const actionEl = event.target?.closest?.("[data-commission-action]");
    if (!actionEl) return;
    const action = actionEl.dataset.commissionAction;
    const id = actionEl.dataset.id;
    let done = false;
    if (action === "accept") done = acceptOffer(id);
    else if (action === "reroll") done = rerollOffer(id);
    else if (action === "abandon") done = abandonActive(id);
    else if (action === "deliver") done = deliver(id);
    else if (action === "exchange") done = exchangeFragments();
    if (done && action !== "deliver" && action !== "exchange") {
      window.EFRHub?.render?.();
    }
  });

  window.EFRCommissions = {
    renderBoard,
    acceptOffer,
    rerollOffer,
    abandonActive,
    deliver,
    exchangeFragments,
    noteAction,
    noteKill,
    getActiveProgressLines,
    refreshExpiry,
    getState: ensureState,
    FRAGMENT_EXCHANGE_COST,
    DEADLINE_DAYS,
    MAX_ACTIVE,
    MAX_OFFERS
  };
})();
