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

  // 区域内効果の基準値（§21.2実装順序2で濃度連動。基準値は現行どおりで、
  // 実際に効く量は濃度0..1の倍率を掛けたものになる）。
  const TOXIC_DAMAGE = 4;
  const TOXIC_DAMAGE_ACTIVE = 6;
  const TOXIC_INTERVAL_SECONDS = 1.5;
  const ENERGY_SPREAD_FLOOR = 0.38;
  const ENERGY_SPREAD_FLOOR_ACTIVE = 0.55;
  const ACTIVE_RADIUS_MULTIPLIER = 1.4;

  // 濃度→効果倍率（§21.2「濃度連動と中心報酬」）。
  // 折れ線: 濃度0→0倍、0.3→0.5倍（外周は現行の半分以下）、
  // 0.5→1.0倍（現行どおり）、0.7以上→1.5倍（中心）。
  // 境界（濃度0）で0から連続に立ち上がるため、区域の出入りで
  // 効果が跳ねない。毒ダメージはこの倍率をそのまま掛ける。
  function concentrationMultiplier(concentration) {
    const c = Math.max(0, Math.min(1, Number(concentration) || 0));
    if (c <= 0.3) return (c / 0.3) * 0.5;
    if (c >= 0.7) return 1.5;
    return 0.5 + ((c - 0.3) / 0.4) * 1.0;
  }

  // エネルギー散布下限の倍率。設計書の中心値（活発日 0.55→0.70）を
  // 満たすよう中心倍率は 0.70/0.55 とし、外周0.3では半分。
  // それ以外は効果倍率と同じ折れ線の形。
  const SPREAD_CENTER_MULTIPLIER = 0.70 / ENERGY_SPREAD_FLOOR_ACTIVE;
  function spreadMultiplier(concentration) {
    const c = Math.max(0, Math.min(1, Number(concentration) || 0));
    if (c <= 0.3) return (c / 0.3) * 0.5;
    if (c >= 0.7) return SPREAD_CENTER_MULTIPLIER;
    return 0.5 + ((c - 0.3) / 0.4) * (SPREAD_CENTER_MULTIPLIER - 0.5);
  }

  // 生物汚染で区域内の敵が1秒ごとに変異する確率。中心ほど高い。
  // 縁（濃度0付近）ではほぼ変異せず、中心（1）では0.6/秒。
  function mutationChancePerSecond(concentration) {
    const c = Math.max(0, Math.min(1, Number(concentration) || 0));
    return 0.05 + 0.55 * c * c;
  }

  // 中心報酬の核（§21.2）。汚染3種それぞれの中心部でしか出ない
  // 専用アイテム。市場での売買だけは可（通常Loot・敵ドロップ・
  // 拠点生産・通常商店・NPC市場出品には出ない）。
  const CENTER_CORE_NAMES = Object.freeze({
    toxic: "毒性核",
    energy: "エネルギー核",
    biological: "変異核"
  });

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

  // 形の型（§21.2実装順序3）: 塊状が主で、帯状・環状が時々出る。
  // 選択はseed決定で、活発な日の1.4倍でも型は変わらない。
  const SHAPE_KIND_RATES = Object.freeze({ blob: 0.70, band: 0.15, ring: 0.15 });

  function makeZoneShape(shapeSeed, forcedKind) {
    const random = randomFromSeed(shapeSeed);
    const kindRoll = random();
    const kind = forcedKind ||
      (kindRoll < SHAPE_KIND_RATES.blob ? "blob"
        : kindRoll < SHAPE_KIND_RATES.blob + SHAPE_KIND_RATES.band ? "band"
        : "ring");
    const angle = random() * Math.PI * 2;
    const coreAngle = random() * Math.PI * 2;
    const widthPhase = random() * Math.PI * 2;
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
    const shape = {
      seed: Number(shapeSeed) >>> 0, kind, angle, coreAngle, widthPhase,
      harmonics, minFactor: 1, maxFactor: 1
    };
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

  // その角度での境界までの距離（塊状用）。描画・内外判定・濃度は
  // すべて形の型ごとの判定関数を通す。
  function radiusAtAngle(zone, angle) {
    return zone.radius * shapeFactorAt(zone.shape, angle);
  }

  // 帯状: 芯（線分）に沿って濃く、縁で0になる細長い形。
  // 半長1.08r・半幅0.42rで、面積は塊状と大きくは変わらない。
  function bandParams(zone) {
    return { halfCore: zone.radius * 1.08, halfWidth: zone.radius * 0.42 };
  }
  function bandWidthAt(zone, clampedU) {
    const { halfWidth } = bandParams(zone);
    return halfWidth *
      (1 + 0.13 * Math.sin(clampedU / (zone.radius * 0.55) + zone.shape.widthPhase));
  }
  function bandLocal(zone, x, y) {
    const dx = x - zone.x, dy = y - zone.y;
    const cos = Math.cos(zone.shape.angle), sin = Math.sin(zone.shape.angle);
    return { u: dx * cos + dy * sin, v: -dx * sin + dy * cos };
  }
  // 芯からの正規化距離 f。f<=1 が区域内、f=1 で濃度0。
  function bandField(zone, x, y) {
    const { halfCore } = bandParams(zone);
    const { u, v } = bandLocal(zone, x, y);
    const clampedU = Math.max(-halfCore, Math.min(halfCore, u));
    const width = bandWidthAt(zone, clampedU);
    return {
      f: Math.hypot(u - clampedU, v) / width,
      u, v, clampedU, width
    };
  }

  // 環状: 中心は安全（濃度0）で、周囲の環が濃い形。
  // 内径0.42r・外径1.08r、濃度最大はその中間の環上（0.75r付近）。
  // 半径のうねりは塊状の倍率を弱めて掛ける（外接が暴れないため）。
  function ringRadiiAt(zone, angle) {
    const damp = 1 + (shapeFactorAt(zone.shape, angle) - 1) * 0.55;
    return {
      inner: zone.radius * 0.42 * damp,
      outer: zone.radius * 1.08 * damp,
      peak: zone.radius * 0.75 * damp
    };
  }

  // 核を置く濃度最大点。塊状・帯状は中心、環状は安全な中心ではなく
  // 環上の濃度最大点に寄せる（楽に取れる形にしない）。
  function zoneCorePoint(zone) {
    if (zone.shape.kind !== "ring") return { x: zone.x, y: zone.y };
    const angle = zone.shape.coreAngle;
    const { peak } = ringRadiiAt(zone, angle);
    return {
      x: zone.x + Math.cos(angle) * peak,
      y: zone.y + Math.sin(angle) * peak
    };
  }

  // 区域の外接半径。配置候補チェックの粗い絞り込みに使う。
  function outerRadius(zone) {
    if (zone.shape.kind === "band") {
      const { halfCore, halfWidth } = bandParams(zone);
      return halfCore + halfWidth * 1.15;
    }
    if (zone.shape.kind === "ring") {
      const dampMax = 1 + (zone.shape.maxFactor - 1) * 0.55;
      return zone.radius * 1.08 * dampMax;
    }
    return zone.radius * (zone.shape?.maxFactor || 1);
  }

  // 軸方向の張り出し（マップ端チェック用）。
  function zoneExtent(zone) {
    if (zone.shape.kind !== "band") {
      const outer = outerRadius(zone);
      return { x: outer, y: outer };
    }
    const { halfCore, halfWidth } = bandParams(zone);
    const along = halfCore + halfWidth * 1.15;
    const across = halfWidth * 1.15;
    const cos = Math.abs(Math.cos(zone.shape.angle));
    const sin = Math.abs(Math.sin(zone.shape.angle));
    return {
      x: cos * along + sin * across,
      y: sin * along + cos * across
    };
  }

  function zoneContains(zone, x, y) {
    const dx = x - zone.x;
    const dy = y - zone.y;
    const distance = Math.hypot(dx, dy);
    if (zone.shape.kind === "band") return bandField(zone, x, y).f <= 1;
    if (zone.shape.kind === "ring") {
      const radii = ringRadiiAt(zone, Math.atan2(dy, dx));
      return distance >= radii.inner && distance <= radii.outer;
    }
    if (distance === 0) return true;
    return distance <= radiusAtAngle(zone, Math.atan2(dy, dx));
  }

  // 濃度 0..1。塊状は中心1・境界0、帯状は芯で高く縁で0、
  // 環状は中心0・環上で最大・外で0。区域外は0。
  // 区域内効果（毒・散布・変異率）とHUD濃度メーターはこの値に連動する。
  function concentrationInZone(zone, x, y) {
    const dx = x - zone.x;
    const dy = y - zone.y;
    const distance = Math.hypot(dx, dy);
    if (zone.shape.kind === "band") {
      const field = bandField(zone, x, y);
      if (field.f > 1) return 0;
      const { halfCore, halfWidth } = bandParams(zone);
      const alongTaper =
        1 - 0.22 * Math.pow(field.u / (halfCore + halfWidth), 2);
      return Math.max(0, (1 - field.f * field.f) * alongTaper);
    }
    if (zone.shape.kind === "ring") {
      const radii = ringRadiiAt(zone, Math.atan2(dy, dx));
      if (distance < radii.inner || distance > radii.outer) return 0;
      const t = (distance - radii.inner) / (radii.outer - radii.inner);
      return Math.pow(Math.sin(Math.PI * t), 1.2);
    }
    if (distance === 0) return 1;
    const boundary = radiusAtAngle(zone, Math.atan2(dy, dx));
    if (distance > boundary) return 0;
    const t = distance / boundary;
    return 1 - t * t;
  }

  // 点から区域（濃度>0の範囲）までの距離。区域内・環の内側の安全地帯
  // 以外は0。配置の安全距離チェック用で、境界の傾きぶんを割り引いて
  // 安全側に寄せる。
  function shapeDistance(zone, x, y) {
    const dx = x - zone.x;
    const dy = y - zone.y;
    const distance = Math.hypot(dx, dy);
    let gap;
    if (zone.shape.kind === "band") {
      const field = bandField(zone, x, y);
      if (field.f <= 1) return 0;
      gap = (field.f - 1) * field.width;
    } else if (zone.shape.kind === "ring") {
      const radii = ringRadiiAt(zone, Math.atan2(dy, dx));
      if (distance >= radii.inner && distance <= radii.outer) return 0;
      gap = distance < radii.inner
        ? radii.inner - distance
        : distance - radii.outer;
    } else {
      if (distance === 0) return 0;
      const boundary = radiusAtAngle(zone, Math.atan2(dy, dx));
      if (distance <= boundary) return 0;
      gap = distance - boundary;
    }
    return Math.max(0, gap * 0.92 - 2);
  }

  // 境界の標本点（中心からの相対座標）。建物・他区域との距離判定用。
  function boundaryPoints(zone) {
    const points = [];
    const steps = 72;
    if (zone.shape.kind === "band") {
      const { halfCore } = bandParams(zone);
      const cos = Math.cos(zone.shape.angle), sin = Math.sin(zone.shape.angle);
      const push = (u, v) => points.push({
        x: u * cos - v * sin, y: u * sin + v * cos
      });
      for (let i = 0; i <= steps / 2; i++) {
        const u = -halfCore + (i / (steps / 2)) * halfCore * 2;
        push(u, -bandWidthAt(zone, u));
      }
      for (let i = 1; i <= steps / 4; i++) {
        const a = -Math.PI / 2 + (i / (steps / 4)) * Math.PI;
        const w = bandWidthAt(zone, halfCore);
        push(halfCore + Math.cos(a) * w, Math.sin(a) * w);
      }
      for (let i = 1; i <= steps / 2; i++) {
        const u = halfCore - (i / (steps / 2)) * halfCore * 2;
        push(u, bandWidthAt(zone, u));
      }
      for (let i = 1; i < steps / 4; i++) {
        const a = Math.PI / 2 + (i / (steps / 4)) * Math.PI;
        const w = bandWidthAt(zone, -halfCore);
        push(-halfCore + Math.cos(a) * w, Math.sin(a) * w);
      }
      return points;
    }
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      if (zone.shape.kind === "ring") {
        const radii = ringRadiiAt(zone, angle);
        points.push({
          x: Math.cos(angle) * radii.outer,
          y: Math.sin(angle) * radii.outer
        });
        points.push({
          x: Math.cos(angle) * radii.inner,
          y: Math.sin(angle) * radii.inner
        });
      } else {
        const r = radiusAtAngle(zone, angle);
        points.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });
      }
    }
    return points;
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

  // 帯状の段階塗り。内側ほど幅を絞り、長さは芯に沿って残す。
  function traceBandPath(ctx, zone, scale) {
    const { halfCore } = bandParams(zone);
    const core = halfCore * (0.45 + 0.55 * scale);
    const cos = Math.cos(zone.shape.angle), sin = Math.sin(zone.shape.angle);
    const point = (u, v) => [
      zone.x + u * cos - v * sin,
      zone.y + u * sin + v * cos
    ];
    const widthAt = u =>
      bandWidthAt(zone, Math.max(-halfCore, Math.min(halfCore, u))) * scale;
    ctx.beginPath();
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const u = -core + (i / steps) * core * 2;
      const [px, py] = point(u, -widthAt(u));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = 1; i <= 12; i++) {
      const a = -Math.PI / 2 + (i / 12) * Math.PI;
      const w = widthAt(core);
      const [px, py] = point(core + Math.cos(a) * w, Math.sin(a) * w);
      ctx.lineTo(px, py);
    }
    for (let i = 1; i <= steps; i++) {
      const u = core - (i / steps) * core * 2;
      const [px, py] = point(u, widthAt(u));
      ctx.lineTo(px, py);
    }
    for (let i = 1; i < 12; i++) {
      const a = Math.PI / 2 + (i / 12) * Math.PI;
      const w = widthAt(-core);
      const [px, py] = point(-core + Math.cos(a) * w, Math.sin(a) * w);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // 環状の帯塗り。厚み方向の区間 [f0, f1] を環として塗る。
  function traceRingBandPath(ctx, zone, f0, f1) {
    const steps = 96;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      const radii = ringRadiiAt(zone, angle);
      const r = radii.inner + (radii.outer - radii.inner) * f1;
      const px = zone.x + Math.cos(angle) * r;
      const py = zone.y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = steps; i >= 0; i--) {
      const angle = (i / steps) * Math.PI * 2;
      const radii = ringRadiiAt(zone, angle);
      const r = radii.inner + (radii.outer - radii.inner) * f0;
      ctx.lineTo(zone.x + Math.cos(angle) * r, zone.y + Math.sin(angle) * r);
    }
    ctx.closePath();
  }

  function traceRingEdgePath(ctx, zone, outerEdge) {
    const steps = 96;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      const radii = ringRadiiAt(zone, angle);
      const r = outerEdge ? radii.outer : radii.inner;
      const px = zone.x + Math.cos(angle) * r;
      const py = zone.y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function pointRectDistance(x, y, rect) {
    const closestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
    return Math.hypot(x - closestX, y - closestY);
  }

  function findZonePosition(zone, zones, reserved, buildings, random, width, height) {
    // 配置チェックは形そのものの距離で行う。安全地点からは区域の縁
    // 基準で現行（円）の距離を弱めず、建物からは縁から24px以上離す。
    const extent = zoneExtent(zone);
    const outer = outerRadius(zone);
    const boundary = boundaryPoints(zone);
    zone._boundaryRel = boundary;
    const minX = extent.x + 30;
    const maxX = width - extent.x - 30;
    const minY = extent.y + 30;
    const maxY = height - extent.y - 30;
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

    // 建物の拡張矩形を先に作り、候補から遠い建物は境界点144個の
    // 距離計算に入る前に矩形比較だけで落とす (配置探索の軽量化)。
    const reach = outer + 30;
    const buildingBoxes = buildings.map(building => ({
      building,
      minX: building.x - reach, maxX: building.x + building.w + reach,
      minY: building.y - reach, maxY: building.y + building.h + reach
    }));
    const valid = (point, relaxMissionAnchors, relaxZoneSpacing,
        buildingMargin = 24, anchorScale = 1, centerMargin = 30) => {
      const candidate = { ...zone, x: point.x, y: point.y };
      // 安い安全地点チェックを先に落とす。
      for (const anchor of reserved) {
        if (
          relaxMissionAnchors &&
          (anchor.kind === "mission" || anchor.kind === "paidExit")
        ) {
          continue;
        }
        // 縁から安全地点までの距離が、円だった現行の縁基準
        // （中心距離 − 基準半径）を下回らないこと。
        if (shapeDistance(candidate, anchor.x, anchor.y) <
            Math.max(0, anchor.distance - zone.radius) * anchorScale) {
          return false;
        }
      }

      const marginSq = buildingMargin * buildingMargin;
      for (const box of buildingBoxes) {
        if (point.x < box.minX || point.x > box.maxX ||
            point.y < box.minY || point.y > box.maxY) continue;
        const building = box.building;
        // 環状の安全な中心に建物が重ならないよう、中心は30px以上離す。
        if (pointRectDistance(point.x, point.y, building) < centerMargin) {
          return false;
        }
        let nearestSq = Infinity;
        for (const rel of boundary) {
          const px = point.x + rel.x, py = point.y + rel.y;
          const dx = Math.max(building.x - px, 0,
            px - (building.x + building.w));
          const dy = Math.max(building.y - py, 0,
            py - (building.y + building.h));
          const dSq = dx * dx + dy * dy;
          if (dSq < nearestSq) nearestSq = dSq;
          if (nearestSq < marginSq) break;
        }
        if (nearestSq < marginSq) return false;
        for (const corner of [
          [building.x, building.y],
          [building.x + building.w, building.y],
          [building.x, building.y + building.h],
          [building.x + building.w, building.y + building.h]
        ]) {
          if (shapeDistance(candidate, corner[0], corner[1]) <
              buildingMargin) return false;
        }
      }

      if (!relaxZoneSpacing) {
        for (const other of zones) {
          if (Math.hypot(point.x - other.x, point.y - other.y) >
              outer + outerRadius(other) + 90) {
            continue;
          }
          let nearest = Infinity;
          for (const rel of boundary) {
            const d = shapeDistance(other, point.x + rel.x, point.y + rel.y);
            if (d < nearest) nearest = d;
            if (nearest < 60) break;
          }
          if (nearest >= 60 && Array.isArray(other._boundaryRel)) {
            for (const rel of other._boundaryRel) {
              const d = shapeDistance(candidate, other.x + rel.x, other.y + rel.y);
              if (d < nearest) nearest = d;
              if (nearest < 60) break;
            }
          }
          if (nearest < 60) return false;
        }
      }
      return true;
    };

    // 形で判定する分だけ置きにくくなるため、粗い候補で置けなければ
    // 安全距離を緩めずに候補を細かくして探し直す。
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
    // 建物84棟の実ワールドでは厳密条件で置けないseedがあり、配置失敗を
    // 毎フレーム再探索して探索tickが1/15まで落ちた (2026-12-24実測:
    // ビービー seed372955228、zones0、eval5.6秒)。区域が丸ごと消える
    // より、建物余白と安全地点距離を段階的に緩めて必ず置く。
    for (const [buildingMargin, anchorScale, centerMargin] of [
      [12, 0.75, 30], [0, 0.5, 30], [0, 0, 0]
    ]) {
      for (const step of [52, 26]) {
        const candidates = makeCandidates(step);
        for (const point of candidates) {
          if (valid(point, true, true,
              buildingMargin, anchorScale, centerMargin)) return point;
        }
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
    // 配置失敗 (runtimeState=null) も同じワールドでは結果として保持する。
    // 保持しないと update のたびに高コストな配置探索を繰り返し、
    // 探索tickが極端に遅くなる (2026-12-24実測)。
    if (observedWorld === game.world) return runtimeState;

    observedWorld = game.world;
    runtimeState = null;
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
      danger: null,
      playerZone: null,
      playerConcentration: 0,
      toxicTimer: 0,
      biologicalEnemySpawned: false,
      biologicalMutationAnnounced: false
    };
    const pending = pendingFlags;
    pendingFlags = null;
    if (pending) {
      runtimeState.biologicalEnemySpawned =
        !!pending.biologicalEnemySpawned;
      runtimeState.biologicalMutationAnnounced =
        !!pending.biologicalMutationAnnounced;
    }
    if (!runtimeState.biologicalEnemySpawned) {
      setupBiologicalZone(game, runtimeState);
    }
    setupCenterCores(game, runtimeState);
    setupRelicCaches(game, runtimeState);
    setupDanger(game, runtimeState, pending?.danger || null);
    return runtimeState;
  }

  // 途中再開用：ゾーン配置は Seed から再現できるため、進行フラグだけを持つ。
  let pendingFlags = null;

  function snapshotFlags() {
    return {
      biologicalEnemySpawned: !!runtimeState?.biologicalEnemySpawned,
      biologicalMutationAnnounced: !!runtimeState?.biologicalMutationAnnounced,
      danger: dangerSnapshot(runtimeState)
    };
  }

  function restoreFlags(flags) {
    if (!flags) return false;
    pendingFlags = {
      biologicalEnemySpawned: !!flags.biologicalEnemySpawned,
      biologicalMutationAnnounced: !!flags.biologicalMutationAnnounced,
      danger: flags.danger || null
    };
    if (runtimeState) {
      runtimeState.biologicalEnemySpawned =
        pendingFlags.biologicalEnemySpawned;
      runtimeState.biologicalMutationAnnounced =
        pendingFlags.biologicalMutationAnnounced;
      // 既に配置済みの巣・封鎖へ途中再開のHP・破壊状態を戻す。
      const saved = pendingFlags.danger;
      const danger = runtimeState.danger;
      if (saved && danger) {
        danger.setupDone = !!saved.setupDone;
        danger.spawnedTotal = Math.max(0, Number(saved.spawnedTotal) || 0);
        if (Number.isFinite(Number(saved.nestHp))) {
          danger.nest.hp = Math.max(0, Number(saved.nestHp));
        }
        danger.nest.destroyed = !!saved.nestDestroyed || danger.nest.hp <= 0;
        (saved.blockadeHp || []).forEach((hp, i) => {
          const segment = danger.blockade.segments[i];
          if (!segment || !Number.isFinite(Number(hp))) return;
          segment.hp = Math.max(0, Number(hp));
          segment.destroyed = segment.hp <= 0;
        });
      }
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
    const core = zoneCorePoint(zone);
    const mutant = createMutant(game, core.x, core.y);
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

  // 核は3種とも 3x3・8kg の大型素材（持って帰る緊張の本体）。
  // グリッド占有の正本は game.js の表（変異核と同じ [3,4]）で、
  // ここは既存の変異核の定義に格を合わせる。
  function coreItem(name) {
    return {
      name: name || CENTER_CORE_NAMES.biological,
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
    // 中心報酬（§21.2）: 生物汚染の中心の巣には変異核を1つ置く。
    // 旧50%/活発日75%の抽選は、毒性・エネルギーと揃えて確定に変更。
    loot.push(coreItem(CENTER_CORE_NAMES.biological));
    return loot;
  }

  // 毒性・エネルギー区域の濃度最大点に核コンテナを1つ置く。
  // 生物は濃度最大点の巣が同じ役目を持つ（setupBiologicalZone）。
  // 環状では核は環上に置き、安全な中心には通常より少し良い通常
  // コンテナ（隠しキャッシュ、野外の貴重品上限つき）だけを置く。
  // コンテナidで二重配置を防ぐ（途中再開でコンテナが復元される場合も
  // 既存のものをそのまま使う）。
  function setupCenterCores(game, state) {
    const containers = Array.isArray(game.containers) ? game.containers : null;
    if (!containers) return;
    for (const zone of state.zones) {
      if (zone.shape.kind === "ring") {
        const ringId = `efr-contamination-ring-center-${zone.type}`;
        if (!containers.some(item => item?.id === ringId)) {
          containers.push({
            id: ringId,
            type: "隠しキャッシュ",
            x: zone.x,
            y: zone.y,
            buildingId: null,
            outdoor: true,
            searched: false,
            loot: null,
            preloadedLoot: []
          });
        }
      }
      if (zone.type === "biological") continue;
      const id = `efr-contamination-core-${zone.type}`;
      if (containers.some(item => item?.id === id)) continue;
      const core = zoneCorePoint(zone);
      containers.push({
        id,
        type: "核",
        coreZoneType: zone.type,
        x: core.x,
        y: core.y,
        buildingId: null,
        searched: false,
        loot: null,
        preloadedLoot: [coreItem(CENTER_CORE_NAMES[zone.type])]
      });
    }
  }

  // 遺物（§21.2柱2）: 各汚染区域にランダムに2つ落ちている。
  // 濃度が高い場所ほど良い遺物が出やすい。取った段階では汚染状態。
  function setupRelicCaches(game, state) {
    const containers = Array.isArray(game.containers) ? game.containers : null;
    if (!containers || !window.EFRRelic?.makeRelic) return;
    for (const zone of state.zones) {
      for (let i = 0; i < 2; i++) {
        const id = `efr-contamination-relic-${zone.type}-${i}`;
        if (containers.some(item => item?.id === id)) continue;
        let point = null;
        let concentration = 0;
        for (let tries = 0; tries < 40; tries++) {
          const angle = Math.random() * Math.PI * 2;
          const dist = Math.sqrt(Math.random()) * outerRadius(zone) * 0.92;
          const x = zone.x + Math.cos(angle) * dist;
          const y = zone.y + Math.sin(angle) * dist;
          const c = concentrationInZone(zone, x, y);
          if (c >= 0.15) { point = { x, y }; concentration = c; break; }
          if (!point || c > concentration) {
            point = { x, y }; concentration = c;
          }
        }
        if (!point) continue;
        containers.push({
          id,
          type: "遺物",
          relicZoneType: zone.type,
          x: point.x,
          y: point.y,
          buildingId: null,
          outdoor: true,
          searched: false,
          loot: null,
          preloadedLoot: [window.EFRRelic.makeRelic(zone.type, concentration)]
        });
      }
    }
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
    const core = zoneCorePoint(zone);
    for (let i = existing; i < guardCount; i++) {
      const angle = (Math.PI * 2 * i) / guardCount + 0.5;
      const mutant = createMutant(
        game,
        core.x + Math.cos(angle) * 58,
        core.y + Math.sin(angle) * 58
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
        x: core.x,
        y: core.y,
        buildingId: null,
        searched: false,
        loot: null,
        preloadedLoot: rollNestLoot()
      });
    }
  }

  // ---- 巣・縄張りと封鎖区画（§21.2実装順序3） ----
  // 巣は敵の湧き源で、壊すと湧きが止まる。湧きは間隔・同時上限・
  // 総数上限つきで無限には増えない。封鎖は道を塞ぐバリケード3区画と
  // 守備敵で、戦って壊すか端を迂回するかで通れる（全幅は塞がない）。
  // 通行料・評判・鍵は未実装（設計書§21.2）。
  const DANGER = Object.freeze({
    nestHp: 240,
    nestRadius: 30,
    nestGuardCount: 3,
    nestSpawnIntervalSeconds: 9,
    nestAliveCap: 4,
    nestTotalCap: 12,
    nestTerritoryRadius: 640,
    blockadeSegmentHp: 150,
    blockadeGuardCount: 3,
    blockadeLength: 114,
    blockadeThickness: 18
  });

  function dangerObjectRect(obj) {
    return obj.r
      ? { x: obj.x - obj.r, y: obj.y - obj.r, w: obj.r * 2, h: obj.r * 2 }
      : { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
  }

  function refreshDangerNavigation(game, obj) {
    const world = game?.world;
    if (!world?.navigationGrid || typeof game.refreshNavigationGridRect !== "function") {
      return;
    }
    world.navigationVersion = (Number(world.navigationVersion) || 0) + 1;
    const rect = dangerObjectRect(obj);
    game.refreshNavigationGridRect(rect.x, rect.y, rect.w, rect.h, 30);
  }

  function alertDangerGroup(game, group, x, y, confidence) {
    for (const enemy of game.enemies || []) {
      if (!enemy || enemy.dead || enemy.efrDangerGroup !== group) continue;
      enemy.detection = Math.max(Number(enemy.detection) || 0, 0.85);
      enemy.alerted = true;
      enemy.alertX = x;
      enemy.alertY = y;
      enemy.alertConfidence = Math.max(Number(enemy.alertConfidence) || 0, confidence);
      enemy.alertTimer = 8;
      enemy.alertRole = "investigate";
    }
  }

  // 守備敵は建物・封鎖にめり込まない候補位置から湧かせる。
  function spawnDangerGuardAt(game, candidates, group) {
    for (const [x, y] of candidates) {
      if (game.blocked?.({ x, y, r: 15 })) continue;
      return spawnDangerGuard(game, x, y, group);
    }
    return null;
  }

  function spawnDangerGuard(game, x, y, group) {
    const enemy = window.EFRCombat?.spawnFreshEnemy?.(game, x, y, {});
    if (!enemy) return null;
    enemy.efrDangerGroup = group;
    enemy.homeX = x;
    enemy.homeY = y;
    (game.enemies ||= []).push(enemy);
    return enemy;
  }

  function placeDanger(game, state, random) {
    const walls = Array.isArray(game.world.walls) ? game.world.walls : [];
    const width = Number(walls[0]?.w) || 0;
    const height = Number(walls[2]?.h) || 0;
    if (!(width > 0 && height > 0)) return null;
    const buildings = Array.isArray(game.world.buildings) ? game.world.buildings : [];
    const start = game.world.start || { x: 60, y: height / 2 };
    const exit = game.world.exit
      ? {
          x: Number(game.world.exit.x) + Number(game.world.exit.w || 35) / 2,
          y: Number(game.world.exit.y) + Number(game.world.exit.h || 70) / 2
        }
      : { x: width - 52, y: height / 2 };

    const clearOfBuildings = (x, y, margin) =>
      buildings.every(b => pointRectDistance(x, y, b) >= margin);
    const clearOfZones = (x, y, margin) =>
      state.zones.every(zone => shapeDistance(zone, x, y) >= margin);
    const anchorClear = (x, y) =>
      Math.hypot(x - start.x, y - start.y) >= 400 &&
      Math.hypot(x - exit.x, y - exit.y) >= 340;
    const rectClear = rect =>
      buildings.every(b =>
        rect.x + rect.w < b.x - 6 || rect.x > b.x + b.w + 6 ||
        rect.y + rect.h < b.y - 6 || rect.y > b.y + b.h + 6) &&
      [[rect.x, rect.y], [rect.x + rect.w, rect.y],
       [rect.x, rect.y + rect.h], [rect.x + rect.w, rect.y + rect.h],
       [rect.x + rect.w / 2, rect.y + rect.h / 2]]
        .every(([x, y]) => clearOfZones(x, y, 40));

    const shuffle = list => {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    };

    // 封鎖: 道を横切る向きに置く。長さ114pxで端の迂回が常に残り、
    // 開始地点と脱出口の間を完全に断つことはない。
    const segmentLength = DANGER.blockadeLength / 3;
    const makeBlockade = (cx, cy, axis) => {
      const segments = [];
      for (let i = 0; i < 3; i++) {
        const offset = -DANGER.blockadeLength / 2 + i * segmentLength;
        const rect = axis === "vertical"
          ? { x: cx - DANGER.blockadeThickness / 2, y: cy + offset,
              w: DANGER.blockadeThickness, h: segmentLength }
          : { x: cx + offset, y: cy - DANGER.blockadeThickness / 2,
              w: segmentLength, h: DANGER.blockadeThickness };
        segments.push({
          id: `efr-danger-blockade-${i}`,
          kind: "blockade",
          ...rect,
          hp: DANGER.blockadeSegmentHp,
          maxHp: DANGER.blockadeSegmentHp,
          destroyed: false
        });
      }
      return { x: cx, y: cy, axis, segments };
    };
    const blockadeValid = blockade => {
      if (!anchorClear(blockade.x, blockade.y)) return false;
      if (!blockade.segments.every(rectClear)) return false;
      // 両端の先に迂回できる空きがあること（建物で塞がれていない）。
      const half = DANGER.blockadeLength / 2 + 46;
      const ends = blockade.axis === "vertical"
        ? [[blockade.x, blockade.y - half], [blockade.x, blockade.y + half]]
        : [[blockade.x - half, blockade.y], [blockade.x + half, blockade.y]];
      return ends.every(([x, y]) =>
        x > 60 && x < width - 60 && y > 60 && y < height - 60 &&
        clearOfBuildings(x, y, 24));
    };

    let blockade = null;
    const roadCandidates = [];
    for (const road of game.world.roads || []) {
      const horizontal = road.w > road.h;
      const length = horizontal ? road.w : road.h;
      for (let t = 320; t < length - 320; t += 70) {
        roadCandidates.push(horizontal
          ? { x: road.x + t, y: road.y + road.h / 2, axis: "vertical" }
          : { x: road.x + road.w / 2, y: road.y + t, axis: "horizontal" });
      }
    }
    for (const candidate of shuffle(roadCandidates)) {
      const trial = makeBlockade(candidate.x, candidate.y, candidate.axis);
      if (blockadeValid(trial)) { blockade = trial; break; }
    }
    if (!blockade) {
      const fallback = [];
      for (let y = 260; y < height - 260; y += 90) {
        for (let x = 320; x < width - 320; x += 90) {
          fallback.push({ x, y, axis: random() < 0.5 ? "vertical" : "horizontal" });
        }
      }
      for (const candidate of shuffle(fallback)) {
        const trial = makeBlockade(candidate.x, candidate.y, candidate.axis);
        if (blockadeValid(trial)) { blockade = trial; break; }
      }
    }
    if (!blockade) return null;
    // 奥の戦利品（通常範囲の木箱）。封鎖のどちら側かはseedで決める。
    const lootSide = random() < 0.5 ? -1 : 1;
    blockade.lootPoint = blockade.axis === "vertical"
      ? { x: blockade.x + lootSide * 54, y: blockade.y }
      : { x: blockade.x, y: blockade.y + lootSide * 54 };
    if (!clearOfBuildings(blockade.lootPoint.x, blockade.lootPoint.y, 20)) {
      blockade.lootPoint = blockade.axis === "vertical"
        ? { x: blockade.x - lootSide * 54, y: blockade.y }
        : { x: blockade.x, y: blockade.y - lootSide * 54 };
    }

    // 巣: 汚染区域・封鎖・開始・脱出から離れた開けた場所に1つ。
    const nestCandidates = [];
    for (let y = 180; y < height - 180; y += 90) {
      for (let x = 180; x < width - 180; x += 90) {
        nestCandidates.push({
          x: x + (random() - 0.5) * 40,
          y: y + (random() - 0.5) * 40
        });
      }
    }
    let nest = null;
    for (const candidate of shuffle(nestCandidates)) {
      if (!anchorClear(candidate.x, candidate.y)) continue;
      if (Math.hypot(candidate.x - blockade.x, candidate.y - blockade.y) < 460) continue;
      if (!clearOfBuildings(candidate.x, candidate.y, 78)) continue;
      if (!clearOfZones(candidate.x, candidate.y, 90)) continue;
      nest = {
        id: "efr-danger-nest",
        kind: "nest",
        x: candidate.x,
        y: candidate.y,
        r: DANGER.nestRadius,
        hp: DANGER.nestHp,
        maxHp: DANGER.nestHp,
        destroyed: false
      };
      break;
    }
    if (!nest) return null;
    return { nest, blockade };
  }

  function setupDanger(game, state, saved) {
    const random = randomFromSeed(
      ((Number(game.world.seed) >>> 0) ^ 0x51ab3c9d) >>> 0
    );
    const placed = placeDanger(game, state, random);
    if (!placed) {
      state.danger = null;
      return;
    }
    const danger = {
      ...placed,
      objects: [placed.nest, ...placed.blockade.segments],
      nestTimer: 0,
      spawnedTotal: 0,
      alertTimer: 0,
      setupDone: !!saved?.setupDone
    };
    state.danger = danger;
    game.world.efrDangerObjects = danger.objects;

    if (saved) {
      danger.spawnedTotal = Math.max(0, Number(saved.spawnedTotal) || 0);
      if (Number.isFinite(Number(saved.nestHp))) {
        danger.nest.hp = Math.max(0, Number(saved.nestHp));
      }
      danger.nest.destroyed = !!saved.nestDestroyed || danger.nest.hp <= 0;
      (saved.blockadeHp || []).forEach((hp, i) => {
        const segment = danger.blockade.segments[i];
        if (!segment || !Number.isFinite(Number(hp))) return;
        segment.hp = Math.max(0, Number(hp));
        segment.destroyed = segment.hp <= 0;
      });
    }
    for (const obj of danger.objects) refreshDangerNavigation(game, obj);
    if (danger.setupDone) return;
    danger.setupDone = true;

    for (let i = 0; i < DANGER.nestGuardCount; i++) {
      const baseAngle = (Math.PI * 2 * i) / DANGER.nestGuardCount + 0.4;
      const candidates = [0, 0.7, -0.7, 1.4, -1.4, Math.PI].map(offset => [
        danger.nest.x + Math.cos(baseAngle + offset) * 66,
        danger.nest.y + Math.sin(baseAngle + offset) * 66
      ]);
      spawnDangerGuardAt(game, candidates, "nest");
    }
    const blockade = danger.blockade;
    const guardOffsets = blockade.axis === "vertical"
      ? [[-52, -64], [52, 0], [-52, 64]]
      : [[-64, -52], [0, 52], [64, -52]];
    for (const [dx, dy] of guardOffsets) {
      spawnDangerGuardAt(game, [
        [blockade.x + dx, blockade.y + dy],
        [blockade.x - dx, blockade.y + dy],
        [blockade.x + dx, blockade.y - dy],
        [blockade.x - dx, blockade.y - dy]
      ], "blockade");
    }
    const containers = Array.isArray(game.containers) ? game.containers : null;
    if (containers &&
        !containers.some(item => item?.id === "efr-danger-blockade-loot")) {
      containers.push({
        id: "efr-danger-blockade-loot",
        type: "木箱",
        x: blockade.lootPoint.x,
        y: blockade.lootPoint.y,
        buildingId: null,
        outdoor: true,
        searched: false,
        loot: null,
        preloadedLoot: []
      });
    }
  }

  function dangerSnapshot(state) {
    const danger = state?.danger;
    if (!danger) return null;
    return {
      setupDone: !!danger.setupDone,
      spawnedTotal: danger.spawnedTotal,
      nestHp: danger.nest.hp,
      nestDestroyed: !!danger.nest.destroyed,
      blockadeHp: danger.blockade.segments.map(segment => segment.hp)
    };
  }

  function nestLootItems() {
    const { candidates, rarityOf } = highRarityMaterialPool();
    const normal = candidates.filter(name => rarityOf(name) <= 3);
    const loot = [];
    for (let i = 0; i < 2 && normal.length; i++) {
      const name = normal[Math.floor(Math.random() * normal.length)];
      // 核は出さない（通常範囲の戦利品だけ）。
      if (Object.values(CENTER_CORE_NAMES).includes(name)) continue;
      loot.push(materialItem(name, rarityOf(name)));
    }
    return loot;
  }

  function damageDangerObject(game, state, obj, amount) {
    if (!obj || obj.destroyed) return false;
    const damage = Math.max(0, Number(amount) || 0);
    if (damage <= 0) return false;
    obj.hp = Math.max(0, obj.hp - damage);
    const center = obj.r
      ? { x: obj.x, y: obj.y }
      : { x: obj.x + obj.w / 2, y: obj.y + obj.h / 2 };
    if (game.player) {
      alertDangerGroup(game, obj.kind, game.player.x, game.player.y, 0.85);
    }
    game.emitNoise?.(center.x, center.y, 200, "danger");
    if (obj.hp > 0) return true;
    obj.destroyed = true;
    refreshDangerNavigation(game, obj);
    if (obj.kind === "nest") {
      game.logMessage?.("巣を壊した。湧きが止まった。");
      const containers = Array.isArray(game.containers) ? game.containers : null;
      if (containers &&
          !containers.some(item => item?.id === "efr-danger-nest-loot")) {
        containers.push({
          id: "efr-danger-nest-loot",
          type: "木箱",
          x: obj.x,
          y: obj.y,
          buildingId: null,
          outdoor: true,
          searched: false,
          loot: null,
          preloadedLoot: nestLootItems()
        });
      }
    } else {
      game.logMessage?.("封鎖を壊した。");
    }
    return true;
  }

  function dangerObjectAt(state, x, y, radius = 8) {
    const danger = state?.danger;
    if (!danger) return null;
    for (const obj of danger.objects) {
      if (obj.destroyed) continue;
      if (obj.r) {
        if (Math.hypot(x - obj.x, y - obj.y) <= obj.r + radius) return obj;
      } else if (
        x >= obj.x - radius && x <= obj.x + obj.w + radius &&
        y >= obj.y - radius && y <= obj.y + obj.h + radius
      ) {
        return obj;
      }
    }
    return null;
  }

  function updateDanger(game, state, dt) {
    const danger = state?.danger;
    if (!danger || !game.player) return;
    const frameTime = Math.max(0, Math.min(0.1, Number(dt) || 0));

    // 警戒伝播: 群れの1体が気づいたら、近くの同群へ警戒が移る。
    danger.alertTimer += frameTime;
    if (danger.alertTimer >= 0.5) {
      danger.alertTimer = 0;
      for (const group of ["nest", "blockade"]) {
        const source = (game.enemies || []).find(enemy =>
          enemy && !enemy.dead && enemy.efrDangerGroup === group &&
          enemy.alerted && Number(enemy.alertConfidence) >= 0.75 &&
          enemy.alertX != null && enemy.alertY != null
        );
        if (!source) continue;
        for (const enemy of game.enemies || []) {
          if (!enemy || enemy.dead || enemy === source ||
              enemy.efrDangerGroup !== group || enemy.alerted) continue;
          if (Math.hypot(enemy.x - source.x, enemy.y - source.y) > 340) continue;
          enemy.detection = Math.max(Number(enemy.detection) || 0, 0.7);
          enemy.alerted = true;
          enemy.alertX = source.alertX;
          enemy.alertY = source.alertY;
          enemy.alertConfidence = 0.7;
          enemy.alertTimer = 8;
          enemy.alertRole = "investigate";
        }
      }
    }

    const nest = danger.nest;
    if (nest.destroyed || danger.spawnedTotal >= DANGER.nestTotalCap) return;
    danger.nestTimer += frameTime;
    if (danger.nestTimer < DANGER.nestSpawnIntervalSeconds) return;
    const playerDistance = Math.hypot(
      game.player.x - nest.x, game.player.y - nest.y
    );
    if (playerDistance > DANGER.nestTerritoryRadius || playerDistance < 110) {
      return;
    }
    const alive = (game.enemies || []).filter(enemy =>
      enemy && !enemy.dead && enemy.efrNestSpawned
    ).length;
    if (alive >= DANGER.nestAliveCap) return;
    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const x = nest.x + Math.cos(angle) * (nest.r + 28);
      const y = nest.y + Math.sin(angle) * (nest.r + 28);
      if (game.blocked?.({ x, y, r: 15 })) continue;
      const enemy = spawnDangerGuard(game, x, y, "nest");
      if (!enemy) return;
      enemy.efrNestSpawned = true;
      danger.spawnedTotal++;
      danger.nestTimer = 0;
      game.emitNoise?.(nest.x, nest.y, 160, "nest");
      return;
    }
  }

  function drawDangerObjects(ctx, state, pulse) {
    const danger = state?.danger;
    if (!danger) return;
    const hpBar = (x, y, w, obj) => {
      if (obj.destroyed || obj.hp >= obj.maxHp) return;
      ctx.fillStyle = "rgba(20,22,20,.75)";
      ctx.fillRect(x - w / 2, y, w, 5);
      ctx.fillStyle = "#e8c86a";
      ctx.fillRect(x - w / 2, y, w * Math.max(0, obj.hp / obj.maxHp), 5);
    };

    const nest = danger.nest;
    ctx.save();
    ctx.globalAlpha = nest.destroyed ? 0.45 : 0.96;
    ctx.fillStyle = "rgba(74,56,38,.95)";
    ctx.beginPath();
    ctx.ellipse(nest.x, nest.y + 8, 34, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!nest.destroyed) {
      ctx.fillStyle = "rgba(96,72,44,.97)";
      ctx.beginPath();
      ctx.ellipse(nest.x, nest.y + 2, 26, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      const sacs = [[-13, 0], [0, -6], [13, 0], [-6, 5], [7, 5]];
      for (const [dx, dy] of sacs) {
        const r = 5 + pulse * 0.8;
        ctx.fillStyle = "rgba(232,190,110,.92)";
        ctx.beginPath();
        ctx.arc(nest.x + dx, nest.y + dy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,240,200,.95)";
        ctx.beginPath();
        ctx.arc(nest.x + dx - 1, nest.y + dy - 1, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#f3e2c2";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("巣", nest.x, nest.y - 26);
      hpBar(nest.x, nest.y + 24, 52, nest);
    }
    ctx.restore();

    const blockade = danger.blockade;
    ctx.save();
    for (const segment of blockade.segments) {
      if (segment.destroyed) {
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = "#4a4236";
        ctx.fillRect(segment.x, segment.y, segment.w, segment.h);
        continue;
      }
      ctx.globalAlpha = 0.97;
      ctx.fillStyle = "#6b6250";
      ctx.strokeStyle = "#9a8a68";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(segment.x, segment.y, segment.w, segment.h, 4);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(40,34,26,.5)";
      ctx.beginPath();
      if (segment.w >= segment.h) {
        for (let x = segment.x + 8; x < segment.x + segment.w; x += 12) {
          ctx.moveTo(x, segment.y + 2);
          ctx.lineTo(x - 5, segment.y + segment.h - 2);
        }
      } else {
        for (let y = segment.y + 8; y < segment.y + segment.h; y += 12) {
          ctx.moveTo(segment.x + 2, y);
          ctx.lineTo(segment.x + segment.w - 2, y - 5);
        }
      }
      ctx.stroke();
      hpBar(
        segment.x + segment.w / 2,
        segment.y + segment.h + 3,
        Math.max(30, segment.w),
        segment
      );
    }
    ctx.globalAlpha = 0.96;
    ctx.fillStyle = "#f3e2c2";
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "封鎖",
      blockade.x + (blockade.axis === "vertical" ? 34 : 0),
      blockade.y + (blockade.axis === "vertical" ? 0 : -30)
    );
    ctx.restore();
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
    updateDanger(game, state, frameTime);
    const zone = state.zones.find(item =>
      zoneContains(item, player.x, player.y)
    ) || null;
    const nextType = zone?.type || null;
    // 現在濃度（HUD濃度メーターと効果倍率の入力）。区域外は0。
    const concentration = zone
      ? concentrationInZone(zone, player.x, player.y)
      : 0;
    state.playerConcentration = concentration;

    if (state.playerZone !== nextType) {
      if (nextType === "toxic") {
        const toxicMax = Math.round(
          (activeContaminationType()==="toxic"?TOXIC_DAMAGE_ACTIVE:TOXIC_DAMAGE) *
          concentrationMultiplier(1)
        );
        game.logMessage?.(`毒性汚染区域：濃度でダメージが変わります（中心で${TOXIC_INTERVAL_SECONDS}秒ごとに${toxicMax}）。`);
      } else if (nextType === "energy") {
        game.logMessage?.("エネルギー汚染区域：滞在中は照準が大きく散開します。");
      } else if (nextType === "biological") {
        game.logMessage?.("生物汚染区域：変異した敵と、濃い場所の巣に注意してください。");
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
        // 濃度連動: 外周（0.3）で半分、中心（0.7以上）で1.5倍。
        // 縁では倍率が0へ連続に近づくため、丸めて0になる間は
        // ダメージも装備摩耗も発生しない（境界で跳ねない）。
        const toxicDamage=Math.round(toxicBase*concentrationMultiplier(concentration)*(1-contaminationResistance)*(game.jobWheelEffects?.()?.contaminationMultiplier||1));
        if (toxicDamage <= 0) continue;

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
        // 濃度連動: 外周（0.3）で半分、中心で活発日0.55→0.70。
        const spreadFloor = spreadBase * spreadMultiplier(concentration) * (1 - contaminationResistance);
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
        // 変異率は濃度連動（§21.2）: 区域内にいる間1秒ごとに抽選し、
        // 中心ほど変異しやすい。旧「入った瞬間に全員変異」ではない。
        enemy.efrMutationTimer =
          (Number(enemy.efrMutationTimer) || 0) + frameTime;
        if (enemy.efrMutationTimer < 1 - 1e-9) continue;
        enemy.efrMutationTimer = Math.max(0, enemy.efrMutationTimer - 1);
        const enemyConcentration =
          concentrationInZone(biologicalZone, enemy.x, enemy.y);
        if (Math.random() < mutationChancePerSecond(enemyConcentration)) {
          mutateEnemy(enemy, game);
        }
      }
    }
  }

  function drawNest(ctx, point, pulse) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(46,64,32,.92)";
    ctx.beginPath();
    ctx.ellipse(point.x, point.y + 6, 30, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(63,84,40,.95)";
    ctx.beginPath();
    ctx.ellipse(point.x, point.y + 2, 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    const sacs = [[-11, 0], [0, -4], [11, 0], [-5, 5], [6, 5]];
    for (const [dx, dy] of sacs) {
      const r = 4.6 + pulse * 0.7;
      ctx.fillStyle = "rgba(190,220,120,.9)";
      ctx.beginPath();
      ctx.arc(point.x + dx, point.y + dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(240,255,190,.95)";
      ctx.beginPath();
      ctx.arc(point.x + dx - 1, point.y + dy - 1, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 中心核コンテナ（毒性・エネルギー）の見た目。区域色の結晶として
  // 中心に描く。調べ済みは暗く沈める。生物は巣（drawNest）が担う。
  function drawCoreCrystal(ctx, zone, pulse) {
    const game = getGame();
    const container = (game?.containers || []).find(
      item => item?.id === `efr-contamination-core-${zone.type}`
    );
    if (!container) return;
    const core = zoneCorePoint(zone);
    const [r, g, b] = zone.rgb;
    ctx.save();
    ctx.globalAlpha = container.searched ? 0.35 : 0.95;
    ctx.fillStyle = "rgba(30,34,30,.85)";
    ctx.beginPath();
    ctx.ellipse(core.x, core.y + 10, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    const shards = [
      { dx: 0, h: 30, w: 9 },
      { dx: -11, h: 19, w: 6 },
      { dx: 11, h: 22, w: 7 }
    ];
    for (const shard of shards) {
      const top = core.y + 8 - shard.h - pulse * 2;
      ctx.fillStyle = `rgba(${r},${g},${b},.92)`;
      ctx.beginPath();
      ctx.moveTo(core.x + shard.dx, top);
      ctx.lineTo(core.x + shard.dx + shard.w, core.y + 8);
      ctx.lineTo(core.x + shard.dx - shard.w, core.y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.55)";
      ctx.beginPath();
      ctx.moveTo(core.x + shard.dx, top);
      ctx.lineTo(core.x + shard.dx + shard.w * 0.45, core.y + 8);
      ctx.lineTo(core.x + shard.dx, core.y + 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGround(ctx) {
    const game = getGame();
    const state = ensureState();
    if (!ctx || !game?.running || !state) return;

    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.002);
    // 濃度勾配の段階塗り。濃い場所ほど濃く、縁ほど薄いことが
    // 形の帯で読める（帯状は芯、環状は環の中央が最も濃い）。
    const bands = [
      { scale: 1, alpha: 0.12 },
      { scale: 0.78, alpha: 0.15 },
      { scale: 0.56, alpha: 0.19 },
      { scale: 0.34, alpha: 0.24 }
    ];
    for (const zone of state.zones) {
      ctx.save();
      const [r, g, b] = zone.rgb;
      if (zone.shape.kind === "ring") {
        const ringBands = [
          { f0: 0, f1: 0.2, alpha: 0.13 },
          { f0: 0.2, f1: 0.4, alpha: 0.22 },
          { f0: 0.4, f1: 0.6, alpha: 0.30 },
          { f0: 0.6, f1: 0.8, alpha: 0.22 },
          { f0: 0.8, f1: 1, alpha: 0.13 }
        ];
        for (const band of ringBands) {
          ctx.globalAlpha = 0.85 + pulse * 0.15;
          ctx.fillStyle = `rgba(${r},${g},${b},${band.alpha})`;
          traceRingBandPath(ctx, zone, band.f0, band.f1);
          ctx.fill();
        }
        ctx.globalAlpha = 0.82 + pulse * 0.15;
        ctx.strokeStyle = zone.stroke;
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 7]);
        traceRingEdgePath(ctx, zone, true);
        ctx.stroke();
        traceRingEdgePath(ctx, zone, false);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const trace = zone.shape.kind === "band" ? traceBandPath : traceZonePath;
        for (const band of bands) {
          ctx.globalAlpha = 0.85 + pulse * 0.15;
          ctx.fillStyle = `rgba(${r},${g},${b},${band.alpha})`;
          trace(ctx, zone, band.scale);
          ctx.fill();
          if (band.scale < 1) {
            ctx.globalAlpha = 0.30 + pulse * 0.10;
            ctx.strokeStyle = zone.stroke;
            ctx.lineWidth = 1.5;
            trace(ctx, zone, band.scale);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 0.82 + pulse * 0.15;
        ctx.strokeStyle = zone.stroke;
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 7]);
        trace(ctx, zone, 1);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (zone.type === "biological") {
        drawNest(ctx, zoneCorePoint(zone), pulse);
      } else {
        drawCoreCrystal(ctx, zone, pulse);
      }

      ctx.globalAlpha = 0.96;
      ctx.fillStyle = zone.text;
      ctx.font = "bold 15px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(zone.label, zone.x, zone.y);
      ctx.restore();
    }
    drawDangerObjects(ctx, state, pulse);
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

    // 核は中心部でしか出ない（§21.2）ため、変異体の死体からは
    // 高レア素材だけを落とす（旧20%の変異核は廃止）。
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
      kind: zone.shape.kind,
      corePoint: zoneCorePoint(zone),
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
    // 形と濃度の判定（濃度連動・検証用）。zones()は現在の
    // 区域一覧の複写、concentrationAt(x, y, type?)は指定種別（省略時は
    // 最も濃い区域）の濃度0..1を返す。区域外は0。
    zones: () => (ensureState()?.zones || []).map(zone => ({
      type: zone.type,
      kind: zone.shape.kind,
      x: zone.x,
      y: zone.y,
      radius: zone.radius,
      maxRadius: outerRadius(zone),
      corePoint: zoneCorePoint(zone),
      contains: (x, y) => zoneContains(zone, x, y),
      concentrationAt: (x, y) => concentrationInZone(zone, x, y),
      distanceTo: (x, y) => shapeDistance(zone, x, y)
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
      concentrationInZone,
      zoneCorePoint,
      shapeDistance,
      kindRates: SHAPE_KIND_RATES
    },
    // 巣・封鎖（§21.2実装順序3）。状態の複写と、弾・魔法・近接からの
    // 破壊入口。壊れた区画・巣は衝突（game.js blocked）から外れる。
    danger: DANGER,
    dangerState: () => {
      const danger = ensureState()?.danger;
      if (!danger) return null;
      return {
        nest: { ...danger.nest },
        blockade: {
          x: danger.blockade.x,
          y: danger.blockade.y,
          axis: danger.blockade.axis,
          lootPoint: { ...danger.blockade.lootPoint },
          segments: danger.blockade.segments.map(segment => ({ ...segment }))
        },
        spawnedTotal: danger.spawnedTotal
      };
    },
    damageDangerObjectAt: (x, y, amount) => {
      const game = getGame();
      const state = ensureState();
      if (!game || !state) return false;
      const obj = dangerObjectAt(state, x, y);
      return obj ? damageDangerObject(game, state, obj, amount) : false;
    },
    damageDangerObjectSegment: (x0, y0, x1, y1, amount) => {
      const game = getGame();
      const state = ensureState();
      if (!game || !state) return false;
      const distance = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(distance / 4));
      for (let i = 0; i <= steps; i++) {
        const x = x0 + ((x1 - x0) * i) / steps;
        const y = y0 + ((y1 - y0) * i) / steps;
        const obj = dangerObjectAt(state, x, y);
        if (obj) return damageDangerObject(game, state, obj, amount);
      }
      return false;
    },
    damageDangerObjectInArc: (x, y, angle, range, amount) => {
      const game = getGame();
      const state = ensureState();
      if (!game || !state?.danger) return false;
      let hit = false;
      for (const obj of state.danger.objects) {
        if (obj.destroyed) continue;
        const center = obj.r
          ? { x: obj.x, y: obj.y }
          : { x: obj.x + obj.w / 2, y: obj.y + obj.h / 2 };
        const objRadius = obj.r || Math.hypot(obj.w, obj.h) / 2;
        const dx = center.x - x, dy = center.y - y;
        if (Math.hypot(dx, dy) > range + objRadius) continue;
        let delta = Math.atan2(dy, dx) - angle;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        if (Math.abs(delta) > 0.8) continue;
        if (damageDangerObject(game, state, obj, amount)) hit = true;
      }
      return hit;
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
    // 濃度連動の式（検証・HUD用）
    concentrationMultiplier,
    spreadMultiplier,
    mutationChancePerSecond,
    centerCoreNames: CENTER_CORE_NAMES,
    // 常駐HUDの汚染チップ用：プレイヤーが今いるゾーン種別（無ければ null）
    playerZoneType: () => runtimeState?.playerZone || null,
    // 常駐HUDの濃度メーター用：現在濃度0..1（区域外は0）
    playerConcentration: () => runtimeState?.playerConcentration || 0,
    // レイドイベント（汚染嵐）用：装備・バフ込みの複合汚染耐性（0..0.9）
    playerResistance: () => {
      const game = getGame();
      if (!game) return 0;
      return contaminationResistanceOf(game).resistance;
    },
    // レイドイベント（汚染嵐）用：汚染系の高レア素材を1つ抽選する。
    // 核は中心部でしか出ない（§21.2）ため、ここでは出さない
    // （旧10%の変異核は廃止）。
    rollContaminationItem: () => {
      const { candidates, rarityOf } = highRarityMaterialPool();
      if (!candidates.length) return null;
      const name = candidates[Math.floor(Math.random() * candidates.length)];
      return materialItem(name, rarityOf(name));
    }
  };
})();