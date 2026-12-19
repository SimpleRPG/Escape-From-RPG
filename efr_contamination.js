/* EFR contamination zones: expedition-only environmental hazards and biological mutations. */
(() => {
  "use strict";

  const getGame = () => window.EFRGame;
  const ZONE_TYPES = Object.freeze([
    {
      type: "toxic",
      label: "毒性汚染",
      radius: 138,
      rgb: [106, 205, 75],
      fill: "rgba(106,205,75,0.17)",
      stroke: "#9fe879",
      text: "#dcffc7"
    },
    {
      type: "energy",
      label: "エネルギー汚染",
      radius: 145,
      rgb: [66, 163, 255],
      fill: "rgba(66,163,255,0.17)",
      stroke: "#8bd4ff",
      text: "#d6f2ff"
    },
    {
      type: "biological",
      label: "生物汚染",
      radius: 150,
      rgb: [177, 89, 221],
      fill: "rgba(177,89,221,0.17)",
      stroke: "#e4a2ff",
      text: "#f5d9ff"
    }
  ]);

  // 区域内効果の現行値（§21.2実装順序1では形だけ変え、効果は変えない。
  // 濃度で効果を変えるのは次段階）。
  const TOXIC_DAMAGE = 4;
  const TOXIC_DAMAGE_ACTIVE = 6;
  const TOXIC_INTERVAL_SECONDS = 1.5;
  const ENERGY_SPREAD_FLOOR = 0.38;
  const ENERGY_SPREAD_FLOOR_ACTIVE = 0.55;
  const ACTIVE_RADIUS_MULTIPLIER = 1.4;

  let observedWorld = null;

  function activeContaminationType(){
    const id=window.EFRGarden?.dayState?.(0)?.id;
    return id==="toxic"?"toxic"
      : id==="energy"?"energy"
      : id==="bio"?"biological"
      : null;
  }
  let runtimeState = null;

  function randomFromSeed(value) {
    let seed = (Number(value) >>> 0) || 1;
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  // ---- 区域の形（§21.2実装順序1: 不定形＋濃度勾配） ----
  // 中心から角度ごとに半径が滑らかに変わる星型の塊状ポリゴン。
  // 半径は角度の単値関数で常に正なので、境界は自己交差しない。
  // 形はワールドseedから決定し、同じseedでは同じ形、探索ごとに変わる。
  // 活発な日の1.4倍は基準半径への倍率として掛かり、形（倍率列）は同じ。
  const SHAPE_HARMONICS = Object.freeze([
    { order: 2, minAmp: 0.10, maxAmp: 0.16 },
    { order: 3, minAmp: 0.06, maxAmp: 0.11 },
    { order: 4, minAmp: 0.03, maxAmp: 0.07 },
    { order: 5, minAmp: 0.015, maxAmp: 0.04 }
  ]);
  // 半径倍率の振幅合計の上限。倍率は [0.70, 1.30] に収まり、
  // 中心付近（巣・守衛配置・ラベル）は常に対象区域の内側にある。
  const SHAPE_MAX_TOTAL_AMP = 0.30;

  function makeZoneShape(shapeSeed) {
    const random = randomFromSeed(shapeSeed);
    const harmonics = SHAPE_HARMONICS.map(spec => ({
      order: spec.order,
      amp: spec.minAmp + random() * (spec.maxAmp - spec.minAmp),
      phase: random() * Math.PI * 2
    }));
    const totalAmp = harmonics.reduce((sum, h) => sum + h.amp, 0);
    if (totalAmp > SHAPE_MAX_TOTAL_AMP) {
      const scale = SHAPE_MAX_TOTAL_AMP / totalAmp;
      for (const h of harmonics) h.amp *= scale;
    }
    const shape = { seed: Number(shapeSeed) >>> 0, harmonics, minFactor: 1, maxFactor: 1 };
    for (let i = 0; i < 720; i++) {
      const factor = shapeFactorAt(shape, (i / 720) * Math.PI * 2);
      if (factor < shape.minFactor) shape.minFactor = factor;
      if (factor > shape.maxFactor) shape.maxFactor = factor;
    }
    return shape;
  }

  function shapeFactorAt(shape, angle) {
    let factor = 1;
    for (const h of shape.harmonics) {
      factor += h.amp * Math.cos(h.order * angle + h.phase);
    }
    return factor;
  }

  // その角度での境界までの距離。描画・内外判定・濃度はすべてこれを使う。
  function radiusAtAngle(zone, angle) {
    return zone.radius * shapeFactorAt(zone.shape, angle);
  }

  // 区域の外接半径。配置候補チェック（建物・他区域・安全地点との距離）は
  // 形そのものではなく外接円で判定する安全側の近似で、見た目より
  // 広く避ける方向にだけずれる（効果の内外判定には使わない）。
  function outerRadius(zone) {
    return zone.radius * (zone.shape?.maxFactor || 1);
  }

  function zoneContains(zone, x, y) {
    const dx = x - zone.x;
    const dy = y - zone.y;
    const distance = Math.hypot(dx, dy);
    if (distance === 0) return true;
    return distance <= radiusAtAngle(zone, Math.atan2(dy, dx));
  }

  // 濃度 0..1。中心で1、境界で0、区域外は0。境界までの距離に対する
  // 相対位置で決まるため、膨らんだ方向でも凹んだ方向でも縁ほど薄い。
  // 現段階では描画と判定関数の提供までで、区域内効果には接続しない。
  function concentrationInZone(zone, x, y) {
    const dx = x - zone.x;
    const dy = y - zone.y;
    const distance = Math.hypot(dx, dy);
    if (distance === 0) return 1;
    const boundary = radiusAtAngle(zone, Math.atan2(dy, dx));
    if (distance > boundary) return 0;
    const t = distance / boundary;
    return 1 - t * t;
  }

  // 形の境界（scale倍した相似形）のパスを引く。濃度勾配は
  // scale 1 / 0.78 / 0.56 / 0.34 の段階塗りで読ませる。
  function traceZonePath(ctx, zone, scale) {
    const steps = 96;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      const r = radiusAtAngle(zone, angle) * scale;
      const px = zone.x + Math.cos(angle) * r;
      const py = zone.y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function findZonePosition(zone, zones, reserved, buildings, random, width, height) {
    // 配置チェックは外接半径（安全側）で行う。不定形の張り出しが
    // 外周壁・建物・安全地点へ現行の円より近づくことはない。
    const outer = outerRadius(zone);
    const minX = outer + 30;
    const maxX = width - outer - 30;
    const minY = outer + 30;
    const maxY = height - outer - 30;
    if (maxX <= minX || maxY <= minY) return null;

    const makeCandidates = step => {
      const candidates = [];
      for (let y = minY; y <= maxY; y += step) {
        for (let x = minX; x <= maxX; x += step) {
          candidates.push({
            x: Math.max(minX, Math.min(maxX, x + (random() - 0.5) * (step / 2))),
            y: Math.max(minY, Math.min(maxY, y + (random() - 0.5) * (step / 2)))
          });
        }
      }
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      return candidates;
    };

    const valid = (point, relaxMissionAnchors, relaxZoneSpacing) => {
      for (const building of buildings) {
        const closestX = Math.max(building.x, Math.min(point.x, building.x + building.w));
        const closestY = Math.max(building.y, Math.min(point.y, building.y + building.h));
        if (Math.hypot(point.x - closestX, point.y - closestY) < outer + 24) {
          return false;
        }
      }

      for (const anchor of reserved) {
        if (
          relaxMissionAnchors &&
          (anchor.kind === "mission" || anchor.kind === "paidExit")
        ) {
          continue;
        }
        // 安全距離は現行の中心距離に張り出し分（外接半径−基準半径）を
        // 足して判定し、区域の縁から安全地点までの距離を弱めない。
        if (
          Math.hypot(point.x - anchor.x, point.y - anchor.y) <
          anchor.distance + (outer - zone.radius)
        ) {
          return false;
        }
      }

      if (!relaxZoneSpacing) {
        for (const other of zones) {
          if (
            Math.hypot(point.x - other.x, point.y - other.y) <
            outer + outerRadius(other) + 90
          ) {
            return false;
          }
        }
      }
      return true;
    };

    // 外接半径で安全側に判定する分だけ置きにくくなるため、粗い候補で
    // 置けなければ安全距離を緩めずに候補を細かくして探し直す。
    for (const step of [52, 26, 13]) {
      const candidates = makeCandidates(step);
      for (const point of candidates) {
        if (valid(point, false, false)) return point;
      }
      for (const point of candidates) {
        if (valid(point, true, false)) return point;
      }
      for (const point of candidates) {
        if (valid(point, true, true)) return point;
      }
    }
    return null;
  }

  function placeZones(game, random, offers, extraction, worldSeed) {
    const walls = Array.isArray(game?.world?.walls) ? game.world.walls : [];
    const width = Number(walls[0]?.w) || 0;
    const height = Number(walls[2]?.h) || 0;
    if (!(width > 0 && height > 0)) return [];

    const buildings = Array.isArray(game.world.buildings) ? game.world.buildings : [];
    // 開始地点と脱出口は出撃ごとに変わるため、ワールドに記録された今回の
    // 位置を使う（なければ従来の固定位置）。
    const startAnchor = game.world?.start;
    const exitAnchor = game.world?.exit;
    const reserved = [
      {
        x: Number(startAnchor?.x ?? 60),
        y: Number(startAnchor?.y ?? 270),
        distance: 350,
        kind: "start"
      },
      {
        x: exitAnchor
          ? Number(exitAnchor.x) + Number(exitAnchor.w || 35) / 2
          : width - 52.5,
        y: exitAnchor
          ? Number(exitAnchor.y) + Number(exitAnchor.h || 70) / 2
          : height / 2,
        distance: 290,
        kind: "exit"
      }
    ];

    for (const offer of Array.isArray(offers) ? offers : offers ? [offers] : []) {
      if (!Number.isFinite(Number(offer?.x)) || !Number.isFinite(Number(offer?.y))) {
        continue;
      }
      reserved.push({
        x: Number(offer.x),
        y: Number(offer.y),
        distance: 250,
        kind: "mission"
      });
    }

    if (
      extraction &&
      Number.isFinite(Number(extraction.x)) &&
      Number.isFinite(Number(extraction.y))
    ) {
      reserved.push({
        x: Number(extraction.x),
        y: Number(extraction.y),
        distance: 260,
        kind: "paidExit"
      });
    }

    const activeType = activeContaminationType();
    const definitions = ZONE_TYPES.map((baseDefinition, index) => ({
      ...(baseDefinition.type === activeType
        ? { ...baseDefinition, radius: Math.round(baseDefinition.radius * ACTIVE_RADIUS_MULTIPLIER) }
        : baseDefinition),
      // 形は配置用の乱数列とは別のseed列から決める。活発な日でも
      // 同じ形が1.4倍に拡大されるだけで、形そのものは変わらない。
      shape: makeZoneShape(
        ((Number(worldSeed) >>> 0) ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0
      )
    }));
    // 外接半径の大きい区域から先に置く（安全距離は変えず、置ける
    // 組み合わせを見つけやすくするため）。返却順は種別順に戻す。
    const zones = [];
    const placementOrder = [...definitions].sort(
      (a, b) => outerRadius(b) - outerRadius(a)
    );
    for (const definition of placementOrder) {
      const position = findZonePosition(
        definition,
        zones,
        reserved,
        buildings,
        random,
        width,
        height
      );
      if (!position) return [];
      zones.push({ ...definition, x: position.x, y: position.y });
    }
    zones.sort((a, b) =>
      ZONE_TYPES.findIndex(t => t.type === a.type) -
      ZONE_TYPES.findIndex(t => t.type === b.type));
    return zones;
  }

  function ensureState() {
    const game = getGame();
    if (!game?.running || !game.world) return null;
    if (observedWorld === game.world && runtimeState) return runtimeState;

    observedWorld = game.world;
    const seed = ((Number(game.world.seed) >>> 0) ^ 0x4f1bbcdc) >>> 0;
    const random = randomFromSeed(seed);
    const offers = window.EFRMissions?.getOffers?.() ||
      [window.EFRMissions?.getOffer?.()].filter(Boolean);
    const extraction = window.EFRMissions?.getExtractionPoint?.() || null;
    const zones = placeZones(game, random, offers, extraction, seed);
    if (zones.length !== ZONE_TYPES.length) {
      runtimeState = null;
      return null;
    }

    runtimeState = {
      world: game.world,
      zones,
      playerZone: null,
      toxicTimer: 0,
      biologicalEnemySpawned: false,
      biologicalMutationAnnounced: false
    };
    if (pendingFlags) {
      runtimeState.biologicalEnemySpawned =
        !!pendingFlags.biologicalEnemySpawned;
      runtimeState.biologicalMutationAnnounced =
        !!pendingFlags.biologicalMutationAnnounced;
      pendingFlags = null;
    }
    if (!runtimeState.biologicalEnemySpawned) {
      setupBiologicalZone(game, runtimeState);
    }
    return runtimeState;
  }

  // 途中再開用：ゾーン配置は Seed から再現できるため、進行フラグだけを持つ。
  let pendingFlags = null;

  function snapshotFlags() {
    return {
      biologicalEnemySpawned: !!runtimeState?.biologicalEnemySpawned,
      biologicalMutationAnnounced: !!runtimeState?.biologicalMutationAnnounced
    };
  }

  function restoreFlags(flags) {
    if (!flags) return false;
    pendingFlags = {
      biologicalEnemySpawned: !!flags.biologicalEnemySpawned,
      biologicalMutationAnnounced: !!flags.biologicalMutationAnnounced
    };
    if (runtimeState) {
      runtimeState.biologicalEnemySpawned =
        pendingFlags.biologicalEnemySpawned;
      runtimeState.biologicalMutationAnnounced =
        pendingFlags.biologicalMutationAnnounced;
      pendingFlags = null;
    }
    return true;
  }

  function mutateEnemy(enemy, game) {
    if (!enemy || enemy.dead || enemy.efrContaminationMutant) return false;
    const oldHp = Math.max(1, Number(enemy.hp) || 1);
    const oldMaxHp = Math.max(oldHp, Number(enemy.maxHp) || oldHp);
    enemy.maxHp = Math.max(1, Math.ceil(oldMaxHp * 1.35));
    enemy.hp = Math.min(enemy.maxHp, Math.max(1, Math.ceil(oldHp * 1.35)));
    enemy.speed = Math.max(1, Number(enemy.speed) || 45) * 1.15;
    enemy.visualType = "arcane";
    enemy.efrContaminationMutant = true;
    enemy.efrContaminationType = "biological";

    const state = runtimeState;
    if (state && !state.biologicalMutationAnnounced) {
      state.biologicalMutationAnnounced = true;
      game.logMessage?.("生物汚染で敵が変異しました。耐久力と移動速度が上昇しています。");
    }
    return true;
  }

  // 変異体も1体ずつ編成表から種別・装備を個別抽選し、その上に
  // 変異倍率（HP×1.35・速度×1.15）を載せる。装備抽選は変異
  // フラグを立てる前に行う（assignEnemyGear が変異体を弾くため）。
  function createMutant(game, x, y) {
    if (!game || !Array.isArray(game.enemies)) return null;
    const mutant = window.EFRCombat?.spawnFreshEnemy?.(game, x, y, {});
    if (!mutant) return null;
    mutant.maxHp = Math.max(1, Math.ceil(mutant.maxHp * 1.35));
    mutant.hp = mutant.maxHp;
    mutant.speed = Math.max(1, Number(mutant.speed) || 48) * 1.15;
    mutant.baseSpeed = mutant.speed;
    mutant.visualType = "arcane";
    mutant.efrContaminationMutant = true;
    mutant.efrContaminationType = "biological";
    return mutant;
  }

  function spawnBiologicalMutant(game, state, zone) {
    if (state.biologicalEnemySpawned || !zone) return false;
    const mutant = createMutant(game, zone.x, zone.y);
    if (!mutant) return false;
    game.enemies.push(mutant);
    state.biologicalEnemySpawned = true;
    game.logMessage?.("生物汚染区域に変異個体が出現しました。");
    return true;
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

  // 変異核は 3x3・8kg の大型素材（持って帰る緊張の本体）
  function coreItem() {
    return {
      name: "変異核",
      kind: "material",
      amount: 1,
      rarity: 5,
      value: 0,
      slots: 9,
      gridW: 3,
      gridH: 3,
      weight: 8
    };
  }

  function highRarityMaterialPool() {
    const catalog = window.EFRContentExpansion?.catalog || window.EFRCombat;
    const pool = catalog?.materialLootPool?.() || catalog?.materials || [];
    const rarityOf = name => Number(
      catalog?.materialRarity?.(name) ||
      catalog?.materialRarities?.[name] ||
      0
    );
    const candidates = [...new Set(pool)].filter(name =>
      typeof name === "string" && name.length > 0 && rarityOf(name) >= 3
    );
    return { candidates, rarityOf };
  }

  function rollNestLoot() {
    const { candidates, rarityOf } = highRarityMaterialPool();
    const loot = [];
    for (let i = 0; i < 2 && candidates.length; i++) {
      const name = candidates[Math.floor(Math.random() * candidates.length)];
      loot.push(materialItem(name, rarityOf(name)));
    }
    if (Math.random() < (activeContaminationType()==="biological" ? 0.75 : 0.5)) {
      loot.push(coreItem());
    }
    return loot;
  }

  // 生物汚染区域を「場所」にする：最初から変異敵が巣を守り、中心には調べられる巣がある
  const BIOLOGICAL_GUARD_COUNT = 3;

  function setupBiologicalZone(game, state) {
    const zone = state.zones.find(item => item.type === "biological");
    if (!zone) return;

    const enemies = Array.isArray(game.enemies) ? game.enemies : [];
    const existing = enemies.filter(enemy => enemy?.efrContaminationMutant).length;
    const guardCount = activeContaminationType()==="biological"
      ? BIOLOGICAL_GUARD_COUNT + 1
      : BIOLOGICAL_GUARD_COUNT;
    for (let i = existing; i < guardCount; i++) {
      const angle = (Math.PI * 2 * i) / guardCount + 0.5;
      const mutant = createMutant(
        game,
        zone.x + Math.cos(angle) * 58,
        zone.y + Math.sin(angle) * 58
      );
      if (!mutant) break;
      enemies.push(mutant);
    }
    state.biologicalEnemySpawned = true;

    const containers = Array.isArray(game.containers) ? game.containers : [];
    if (!containers.some(item => item?.id === "efr-contamination-nest")) {
      containers.push({
        id: "efr-contamination-nest",
        type: "巣",
        x: zone.x,
        y: zone.y,
        buildingId: null,
        searched: false,
        loot: null,
        preloadedLoot: rollNestLoot()
      });
    }
  }

  function contaminationResistanceOf(game) {
    const slots = [];
    let combined = 0;
    for (const slot of ["head", "chest"]) {
      const armor = game.save?.equipment?.[slot];
      const resist = Math.max(0, Math.min(0.9, Number(armor?.contaminationResistance) || 0));
      if (!armor || resist <= 0) continue;
      const usable = window.EFRDurability?.isArmorUsable?.(slot) ??
        Number(armor.durability ?? armor.maxDurability ?? 0) > 0;
      if (!usable) continue;
      combined = 1 - (1 - combined) * (1 - resist);
      slots.push(slot);
    }
    // 薬のバフ（耐毒の薬など）も複合で効く
    for (const slot of ["foodBuff", "drinkBuff"]) {
      const buffResist = Math.max(0, Math.min(0.9, Number(game.player?.[slot]?.contaminationResistance) || 0));
      if (buffResist > 0) {
        combined = 1 - (1 - combined) * (1 - buffResist);
        slots.push(slot);
      }
    }
    return { resistance: Math.min(0.9, combined), slots };
  }

  function updateContamination(dt) {
    const game = getGame();
    const state = ensureState();
    if (!game?.running || !state || !game.player) return;

    const player = game.player;
    const frameTime = Math.max(0, Math.min(0.1, Number(dt) || 0));
    const zone = state.zones.find(item =>
      zoneContains(item, player.x, player.y)
    ) || null;
    const nextType = zone?.type || null;

    if (state.playerZone !== nextType) {
      if (nextType === "toxic") {
        game.logMessage?.(`毒性汚染区域：滞在中は${TOXIC_INTERVAL_SECONDS}秒ごとに${activeContaminationType()==="toxic"?TOXIC_DAMAGE_ACTIVE:TOXIC_DAMAGE}ダメージを受けます。`);
      } else if (nextType === "energy") {
        game.logMessage?.("エネルギー汚染区域：滞在中は照準が大きく散開します。");
      } else if (nextType === "biological") {
        game.logMessage?.("生物汚染区域：変異した敵と、中心の巣に注意してください。");
      } else if (state.playerZone) {
        game.logMessage?.("汚染区域から離れました。");
      }
      state.playerZone = nextType;
    }

    // 汚染耐性は頭・体の装備から複合で効く（上限90%）
    const contaminationGear = contaminationResistanceOf(game);
    const contaminationResistance = contaminationGear.resistance;

    if (zone?.type === "toxic") {
      state.toxicTimer += frameTime;
      while (state.toxicTimer >= TOXIC_INTERVAL_SECONDS && Number(player.hp) > 0) {
        state.toxicTimer -= TOXIC_INTERVAL_SECONDS;
        const toxicBase=activeContaminationType()==="toxic"?TOXIC_DAMAGE_ACTIVE:TOXIC_DAMAGE;
        const toxicDamage=Math.max(1,Math.round(toxicBase*(1-contaminationResistance)*(game.jobWheelEffects?.()?.contaminationMultiplier||1)));

        game.applyDamage?.(player,toxicDamage);

        for (const slot of contaminationGear.slots) {
          window.EFRDurability?.damageArmor?.(1, slot);
        }
      }
    } else {
      state.toxicTimer = 0;
    }

    if (zone?.type === "energy") {
      const aim = window.EFRCombat?.aim;
      if (aim) {
        const spreadBase = activeContaminationType()==="energy" ? ENERGY_SPREAD_FLOOR_ACTIVE : ENERGY_SPREAD_FLOOR;
        const spreadFloor = spreadBase * (1 - contaminationResistance);
        aim.spreadState = Math.max(0, Number(aim.spreadState) || 0, spreadFloor);
        aim.accuracy = 1 - Math.min(1, aim.spreadState);
      }
    }

    // 嵐の日は照準が散る。
    try {
      if (window.EFRGarden?.weather?.(0)?.id === "storm") {
        const aim = window.EFRCombat?.aim;
        if (aim) {
          aim.spreadState = Math.max(0, Number(aim.spreadState) || 0, 0.18);
          aim.accuracy = 1 - Math.min(1, aim.spreadState);
        }
      }
    } catch (_) {}

    const biologicalZone = state.zones.find(item => item.type === "biological");
    if (biologicalZone) {
      spawnBiologicalMutant(game, state, biologicalZone);
      for (const enemy of game.enemies || []) {
        if (
          enemy.dead ||
          enemy.efrContaminationMutant ||
          !zoneContains(biologicalZone, enemy.x, enemy.y)
        ) {
          continue;
        }
        mutateEnemy(enemy, game);
      }
    }
  }

  function drawNest(ctx, zone, pulse) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(46,64,32,.92)";
    ctx.beginPath();
    ctx.ellipse(zone.x, zone.y + 6, 30, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(63,84,40,.95)";
    ctx.beginPath();
    ctx.ellipse(zone.x, zone.y + 2, 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    const sacs = [[-11, 0], [0, -4], [11, 0], [-5, 5], [6, 5]];
    for (const [dx, dy] of sacs) {
      const r = 4.6 + pulse * 0.7;
      ctx.fillStyle = "rgba(190,220,120,.9)";
      ctx.beginPath();
      ctx.arc(zone.x + dx, zone.y + dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(240,255,190,.95)";
      ctx.beginPath();
      ctx.arc(zone.x + dx - 1, zone.y + dy - 1, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGround(ctx) {
    const game = getGame();
    const state = ensureState();
    if (!ctx || !game?.running || !state) return;

    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.002);
    // 濃度勾配の段階塗り。外側から内側へ重ねるほど濃くなり、
    // 中心が最も濃く縁が最も薄いことが形の相似形の帯で読める。
    const bands = [
      { scale: 1, alpha: 0.12 },
      { scale: 0.78, alpha: 0.15 },
      { scale: 0.56, alpha: 0.19 },
      { scale: 0.34, alpha: 0.24 }
    ];
    for (const zone of state.zones) {
      ctx.save();
      const [r, g, b] = zone.rgb;
      for (const band of bands) {
        ctx.globalAlpha = 0.85 + pulse * 0.15;
        ctx.fillStyle = `rgba(${r},${g},${b},${band.alpha})`;
        traceZonePath(ctx, zone, band.scale);
        ctx.fill();
        if (band.scale < 1) {
          ctx.globalAlpha = 0.30 + pulse * 0.10;
          ctx.strokeStyle = zone.stroke;
          ctx.lineWidth = 1.5;
          traceZonePath(ctx, zone, band.scale);
          ctx.stroke();
        }
      }

      ctx.globalAlpha = 0.82 + pulse * 0.15;
      ctx.strokeStyle = zone.stroke;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 7]);
      traceZonePath(ctx, zone, 1);
      ctx.stroke();
      ctx.setLineDash([]);

      if (zone.type === "biological") {
        drawNest(ctx, zone, pulse);
      }

      ctx.globalAlpha = 0.96;
      ctx.fillStyle = zone.text;
      ctx.font = "bold 15px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(zone.label, zone.x, zone.y);
      ctx.restore();
    }
  }

  function drawMutantEffects() {
    const game = getGame();
    if (!game?.running || !game.ctx) return;
    const ctx = game.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.008);

    for (const enemy of game.enemies || []) {
      if (!enemy.efrContaminationMutant) continue;
      if (
        !enemy.dead &&
        typeof game.playerCanSeeEnemy === "function" &&
        !game.playerCanSeeEnemy(enemy)
      ) {
        continue;
      }

      ctx.save();
      ctx.globalAlpha = enemy.dead ? 0.55 : 0.58 + pulse * 0.22;
      ctx.strokeStyle = "#dca4ff";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.arc(
        enemy.x,
        enemy.y,
        Math.max(0, (Number(enemy.r) || 15) + 6 + pulse * 3),
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  function decorateCorpse(corpse) {
    if (
      !corpse?.efrContaminationMutant ||
      corpse.efrContaminationBonusGranted ||
      !Array.isArray(corpse.loot)
    ) {
      return false;
    }

    const catalog = window.EFRContentExpansion?.catalog || window.EFRCombat;
    const pool = catalog?.materialLootPool?.() || catalog?.materials || [];
    const rarityOf = name => Number(
      catalog?.materialRarity?.(name) ||
      catalog?.materialRarities?.[name] ||
      0
    );
    const candidates = [...new Set(pool)].filter(name =>
      typeof name === "string" && name.length > 0 && rarityOf(name) >= 3
    );
    if (!candidates.length) return false;

    const coreHit = Math.random() < 0.20;
    if (coreHit) {
      corpse.loot.push(coreItem());
    } else {
      const name = candidates[Math.floor(Math.random() * candidates.length)];
      corpse.loot.push({
        name,
        kind: "material",
        amount: 1,
        rarity: rarityOf(name),
        value: 0,
        slots: 1,
        gridW: 1,
        gridH: 1,
        weight: 1
      });
    }
    corpse.efrContaminationBonusGranted = true;
    return true;
  }

  const hooks = window.EFRHooks || {};
  const previousUpdate = hooks.update;
  const previousDraw = hooks.draw;

  hooks.update = function (dt) {
    if (typeof previousUpdate === "function") previousUpdate.call(this, dt);
    updateContamination(dt);
  };
  hooks.draw = function () {
    if (typeof previousDraw === "function") previousDraw.apply(this, arguments);
    drawMutantEffects();
  };
  window.EFRHooks = hooks;

  function biologicalZone() {
    const state = ensureState();
    if (!state) return null;
    const zone = state.zones.find(z => z.type === "biological");
    if (!zone) return null;
    return {
      x: zone.x,
      y: zone.y,
      // radiusは基準半径。実際の境界は角度で変わるため、内外判定は
      // contains / concentrationAt を使う（半径だけの判定をしない）。
      radius: zone.radius,
      maxRadius: outerRadius(zone),
      contains: (x, y) => zoneContains(zone, x, y),
      concentrationAt: (x, y) => concentrationInZone(zone, x, y)
    };
  }

  window.EFRContamination = {
    biologicalZone,
    // 形と濃度の判定（次段階の濃度連動・検証用）。zones()は現在の
    // 区域一覧の複写、concentrationAt(x, y, type?)は指定種別（省略時は
    // 最も濃い区域）の濃度0..1を返す。区域外は0。
    zones: () => (ensureState()?.zones || []).map(zone => ({
      type: zone.type,
      x: zone.x,
      y: zone.y,
      radius: zone.radius,
      maxRadius: outerRadius(zone),
      contains: (x, y) => zoneContains(zone, x, y),
      concentrationAt: (x, y) => concentrationInZone(zone, x, y)
    })),
    concentrationAt: (x, y, type) => {
      const state = ensureState();
      if (!state) return 0;
      let best = 0;
      for (const zone of state.zones) {
        if (type && zone.type !== type) continue;
        best = Math.max(best, concentrationInZone(zone, x, y));
      }
      return best;
    },
    shape: {
      makeZoneShape,
      shapeFactorAt,
      radiusAtAngle,
      outerRadius,
      zoneContains,
      concentrationInZone
    },
    effects: Object.freeze({
      toxicDamage: TOXIC_DAMAGE,
      toxicDamageActive: TOXIC_DAMAGE_ACTIVE,
      toxicIntervalSeconds: TOXIC_INTERVAL_SECONDS,
      energySpreadFloor: ENERGY_SPREAD_FLOOR,
      energySpreadFloorActive: ENERGY_SPREAD_FLOOR_ACTIVE,
      activeRadiusMultiplier: ACTIVE_RADIUS_MULTIPLIER
    }),
    drawGround,
    decorateCorpse,
    snapshotFlags,
    restoreFlags,
    // 常駐HUDの汚染チップ用：プレイヤーが今いるゾーン種別（無ければ null）
    playerZoneType: () => runtimeState?.playerZone || null,
    // レイドイベント（汚染嵐）用：装備・バフ込みの複合汚染耐性（0..0.9）
    playerResistance: () => {
      const game = getGame();
      if (!game) return 0;
      return contaminationResistanceOf(game).resistance;
    },
    // レイドイベント（汚染嵐）用：汚染系の高レア素材を1つ抽選する
    rollContaminationItem: () => {
      const { candidates, rarityOf } = highRarityMaterialPool();
      if (!candidates.length) return null;
      if (Math.random() < 0.10) return coreItem();
      const name = candidates[Math.floor(Math.random() * candidates.length)];
      return materialItem(name, rarityOf(name));
    }
  };
})();