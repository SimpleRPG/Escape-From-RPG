import { readFileSync } from "node:fs";
import vm from "node:vm";

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};

const src = readFileSync(new URL("../efr_companion_miki.js", import.meta.url), "utf8");
const gameSrc = readFileSync(new URL("../game.js", import.meta.url), "utf8");
const indexSrc = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function makeWorld() {
  const save = { currency: 1234, player: { food: 90 } }; // 旧セーブ相当
  const player = {
    x: 200, y: 200, r: 14, hp: 100, maxHp: 100,
    facingX: 1, facingY: 0, loot: []
  };
  const enemies = [{
    x: 280, y: 200, r: 15, hp: 60, maxHp: 90, dead: false,
    alerted: true, contactDamage: 10
  }];
  const items = [{
    name: "鉄くず", kind: "material", amount: 1, rarity: 2, value: 80,
    slots: 1, x: 150, y: 260, taken: false
  }];
  const logs = [];
  const window = {
    EFRGame: {
      save, player, enemies, items, running: true,
      blocked: () => false,
      resolveEnemyDamage: (e, dmg) => {
        const applied = Math.min(e.hp, Math.round(dmg));
        e.hp -= applied;
        if (e.hp <= 0) e.dead = true;
        return { applied, killed: e.dead };
      },
      addToBackpack: (item) => { player.loot.push(item); return true; },
      emitNoise() {}, persist() {},
      logMessage: (m) => logs.push(m)
    }
  };
  const ctx = vm.createContext({ window, console, performance, Date, Math });
  vm.runInContext(src, ctx);
  return { window, save, player, enemies, items, logs, M: window.EFRCompanionMiki };
}

// --- 配線 ---
check("index loads companion module with cache version",
  /efr_companion_miki\.js\?v=\d+-\d+/.test(indexSrc));
for (const hook of ["prepareRaid", "update", "draw", "onExtract", "onFail",
                    "snapshotRaidState", "restoreRaidState"]) {
  check("game.js hook " + hook,
    gameSrc.includes("window.EFRCompanionMiki?.") &&
    gameSrc.includes("EFRCompanionMiki?." + hook));
}

// --- セーブ移行: 旧セーブに既定値が付き、既存フィールドは不変 ---
{
  const { M, save } = makeWorld();
  const cm = M.ensureSave(save);
  check("old save gains companionMiki defaults", cm.enabled === true && cm.stats.raids === 0);
  check("existing save fields untouched", save.currency === 1234 && save.player.food === 90);
  const round = JSON.parse(JSON.stringify(save));
  check("save JSON roundtrip keeps companionMiki",
    round.companionMiki.enabled === true && round.currency === 1234);
  const broken = { companionMiki: { enabled: "yes", stats: { raids: "x" } } };
  const fixed = M.ensureSave(broken);
  check("corrupt companionMiki normalized",
    fixed.enabled === true && fixed.stats.raids === 0 && fixed.lastRaid === null);
}

// --- 候補生成: 追従/攻撃/撤退/回収 + 予測と確信度 ---
{
  const { M } = makeWorld();
  const obs = {
    self: { x: 0, y: 0, hp: 80, maxHp: 80 },
    player: { x: 40, y: 0, hp: 100, maxHp: 100, facingX: 1, facingY: 0 },
    enemies: [{ id: "e1", x: 90, y: 0, hp: 60, maxHp: 90, alerted: true, contactDamage: 10 }],
    items: [{ id: "i1", x: -60, y: 40, name: "鉄くず", value: 80 }],
    pouchFree: 6
  };
  const cands = M.buildCandidates(obs, M.freshLearner());
  const kinds = new Set(cands.map(c => c.kind));
  check("candidates cover follow/attack/retreat/collect",
    ["follow", "attack", "retreat", "collect"].every(k => kinds.has(k)));
  check("every candidate has prediction + confidence",
    cands.every(c => Number.isFinite(c.predicted.damageTaken) &&
      c.confidence > 0 && c.confidence <= 0.95 && Number.isFinite(c.score)));

  // 故障注入相当: HP低下時は攻撃より撤退が選ばれる
  const lowObs = { ...obs, self: { ...obs.self, hp: 12 } };
  const lowCands = M.buildCandidates(lowObs, M.freshLearner());
  const chosen = M.chooseCandidate(lowCands, lowObs);
  check("low HP chooses retreat over attack", chosen.kind === "retreat");

  // ポーチ満杯では回収候補が出ない
  const full = M.buildCandidates({ ...obs, pouchFree: 0 }, M.freshLearner());
  check("full pouch removes collect candidates", !full.some(c => c.kind === "collect"));
}

// --- 反省: 予測誤差でバイアスが動き、的中判定が返る ---
{
  const { M } = makeWorld();
  const learn = M.freshLearner();
  const r1 = M.reflect(learn, "attack", 5, 20);
  check("reflect reports error and miss", r1.err === 15 && r1.hit === false);
  check("reflect moves bias toward actual", learn.kinds.attack.bias > 0);
  const r2 = M.reflect(learn, "follow", 3, 4);
  check("small error counts as hit", r2.hit === true);
}

// --- みき本体の判断差し替え口 + 失敗時フォールバック ---
{
  const { M } = makeWorld();
  const obs = {
    self: { x: 0, y: 0, hp: 80, maxHp: 80 },
    player: { x: 40, y: 0, hp: 100, maxHp: 100, facingX: 1, facingY: 0 },
    enemies: [], items: [], pouchFree: 6
  };
  M.setDecider(() => ({ id: "follow", confidence: 0.9 }));
  const c1 = M.chooseCandidate(M.buildCandidates(obs, M.freshLearner()), obs);
  check("decider injection is used and marked miki",
    c1.id === "follow" && c1.decidedBy === "miki" && c1.confidence === 0.9);
  M.setDecider(() => { throw new Error("boom"); });
  const c2 = M.chooseCandidate(M.buildCandidates(obs, M.freshLearner()), obs);
  check("decider failure falls back to scaffold", !!c2 && c2.decidedBy === "scaffold");
  M.setDecider(null);
}

// --- 実駆動シミュレーション: 追従→回収/攻撃→測定→脱出精算 ---
{
  const { M, player, enemies, items, save, logs } = makeWorld();
  M.prepareRaid();
  check("prepareRaid spawns companion", !!M.state && M.state.hp === M.PARAMS.maxHp);
  for (let t = 0; t < 30 * 60; t++) {
    player.x += 0.6; // きりあが進む
    M.update(1 / 60);
    if (!M.state) break;
  }
  const m = M.metrics;
  check("decisions were made with kinds counted",
    m.decisions > 10 && Object.values(m.byKind).reduce((a, b) => a + b, 0) === m.decisions);
  check("companion dealt damage or collected loot",
    m.damageDealt > 0 || m.lootCount > 0);
  check("prediction reflection accumulated",
    m.predictionAbsErr >= 0 && m.predictionHits <= m.decisions);
  const snap = M.snapshotRaidState();
  check("snapshot captures pouch/hp", !!snap && Array.isArray(snap.pouch));
  const pouchBefore = M.state.pouch.length;
  const summary = M.onExtract();
  check("extract settles and clears state", !M.state && summary.success === true);
  check("pouch transferred to player loot",
    summary.lootTransferred === pouchBefore && player.loot.length === pouchBefore);
  check("cumulative stats recorded in save",
    save.companionMiki.stats.raids === 1 && save.companionMiki.lastRaid.decisions > 0);
  check("summary labels scaffold decisions", summary.decidedBy === "scaffold");
  console.log("INFO sim metrics", JSON.stringify(summary));
  console.log("INFO logs", logs.slice(0, 5));
}

// --- 無効化: OFFでは同行しない ---
{
  const { M, save } = makeWorld();
  M.ensureSave(save).enabled = false;
  M.prepareRaid();
  check("disabled companion does not spawn", M.state === null);
}

console.log(`\n${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
