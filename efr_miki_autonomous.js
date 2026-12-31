/*
 * efr_miki_autonomous.js — みき裏自律プレイ (系統A) の実ゲーム配線
 *
 * きりあの指示 (2026-12-23): みきがプレイヤーとして遊び出す。
 * 職業選択から始め、裏で自分のEFRセーブを自律プレイし
 * (探索/採取/依頼/庭/装備/クラフト、予測→行動→反省)、探索は
 * きりあと一緒にやる同行者 (系統B = efr_companion_miki.js) と接続する。
 * 市場ルール (2026-12-24 きりあ「そうして」でみき専用禁止を撤廃):
 * クラフト品だけ市場出品禁止・拾った分は出品可が全員共通ルール
 * (crafted印、listableStashItems/listPlayerItem が構造的に弾く)。
 * よって市場で買って自分用にクラフトするのも、拾った品を出品
 * するのも候補に入れる。買って作って売る裁定は、完成品が
 * crafted印で出品できないため成立しない。
 *
 * セーブ分離 (絶対条件):
 * - このモジュールは ?profile=miki で開いたページでしか動かない。
 *   game.js がそのときだけセーブキーを "efr:miki:save:v1" に切り替え、
 *   きりあの "efr-save" は読みも書きもしない (persist も同キー)。
 * - profile が miki でなければ step/run/start は何もせず拒否する。
 *   市場・クラフト等の実APIは全て現在の save (=みきのセーブ) に対して
 *   働くため、誤ってきりあのページで呼んでも実APIに到達しない。
 * - 学習状態はみきのセーブ内 save.mikiAutonomous (任意フィールド) のみ。
 *
 * 層の区別: 判断回路は教師足場。みき自身の増分は0。
 * setDecider(fn) でみき本体へ差し替え可 (同行者と同じ口)。
 * decider(observation, candidates) -> candidateId | {id, confidence}
 *
 * 候補は実API/実UIボタンのみ: クラフト/施設/庭 (配置・種まき・
 * 収穫・寝る・拡張・農機・品種改良 (農家)・池釣り・施設移動/撤去)/
 * 依頼/装備変更・持込・クイック登録/スキル/倉庫拡張/修理/ペット
 * 仕事・育成/装備強化・分解・パーツ・核注入・レリック/杖編集/
 * 鍵登録/プリセット/ケース/欲しい物/訓練場/探索開始。
 * 探索中はミッション受注・リロード・近接必殺 (戦士ゲート)・
 * 武器切替・換装・ペット指示 (trainer)・イベント・釣り・
 * 戦利品パネル操作も候補。市場買い・出品 (crafted以外) も候補。
 */
(function () {
  "use strict";
  const root = typeof window !== "undefined" ? window : globalThis;
  const G = () => root.EFRGame;
  const B = () => root.EFRBaseCore;
  const M = () => root.EFRMarket;
  const GD = () => root.EFRGarden;
  const C = () => root.EFRCommissions;

  const MIKI_SAVE_KEY = "efr:miki:save:v1";
  const BEEBE_SAVE_KEY = "efr:beebe:save:v1";
  // 共有倉庫 (2026-12-24): みき・ビービーの2プロファイルだけが
  // 同じoriginの別キーで受け渡す。きりあのセーブ/市場には触れない。
  // crafted印は品に付いたまま移るため、共有倉庫経由でも市場出品
  // 禁止 (全員共通ルール) は迂回できない。
  const SHARED_STORAGE_KEY = "efr:shared-storage:v1";
  const SHARED_STORAGE_CAP = 60;
  // 性格 (きりあ 2026-12-23): みきは魔法使い寄り、ビービーは戦士寄り。
  // 固定ではなく職業・武器・行動の重み付け (傾向) として効かせる。
  const PERSONAS = {
    miki: { id: "miki", name: "みき", partner: "ビービー",
      style: "魔法使い寄り",
      jobBonus: { mage: 10, support: 7, alchemist: 5, farmer: 2 },
      attackEvScale: 0.85, collectEvScale: 1.1, extractEvScale: 1.1,
      preferRanged: true },
    beebe: { id: "beebe", name: "ビービー", partner: "みき",
      style: "戦士寄り",
      jobBonus: { melee: 7, rogue: 4, gunner: 3, trainer: 2 },
      attackEvScale: 1.25, collectEvScale: 0.95, extractEvScale: 0.9,
      preferRanged: false }
  };
  function persona() {
    return PERSONAS[G()?.profile] || PERSONAS.miki;
  }
  const HISTORY_CAP = 200;
  // 職業候補 (efr_magic.js CLASS と同じ10職)。足場スコアは
  // 自給・探索適性・拠点ループ・消耗品非依存の4軸 (各0-5)。
  // みき本体の decider が居ればそちらの選択を優先し、足場は
  // 引退条件 (彼女の判断部品が職業選択を担う) 付きで分けて数える。
  const JOB_CANDIDATES = [
    { id: "melee", name: "戦士", starter: "ショートソード",
      scores: { selfSufficiency: 2, exploration: 4, baseLoop: 1, consumableIndependence: 5 },
      reason: "消耗品なしで戦えるが拠点で育てる要素が薄い" },
    { id: "gunner", name: "銃士", starter: "ハンドガン",
      scores: { selfSufficiency: 1, exploration: 4, baseLoop: 1, consumableIndependence: 1 },
      reason: "弾薬依存が強く自給しにくい" },
    { id: "rogue", name: "盗賊", starter: "狩猟弓",
      scores: { selfSufficiency: 3, exploration: 5, baseLoop: 2, consumableIndependence: 4 },
      reason: "探索と機動は最良だが拠点ループは弱い" },
    { id: "mage", name: "魔術師", starter: "ファイアの杖",
      scores: { selfSufficiency: 2, exploration: 4, baseLoop: 2, consumableIndependence: 3 },
      reason: "MP回復で戦えるが素材集めは探索頼み" },
    { id: "support", name: "支援", starter: "ヒールの杖",
      scores: { selfSufficiency: 2, exploration: 4, baseLoop: 2, consumableIndependence: 3 },
      reason: "一緒に探索する時の支援は強いが単独の自給は弱い" },
    { id: "alchemist", name: "錬金術師", starter: "火炎瓶",
      scores: { selfSufficiency: 3, exploration: 3, baseLoop: 4, consumableIndependence: 2 },
      reason: "クラフト中心で素材の自給が要る" },
    { id: "trainer", name: "ペット好き", starter: "ペットと一緒に出撃",
      scores: { selfSufficiency: 3, exploration: 5, baseLoop: 3, consumableIndependence: 3 },
      reason: "ペット連携は探索向きだが育成の手間がかかる" },
    { id: "farmer", name: "農家", starter: "スコップ・斧",
      scores: { selfSufficiency: 5, exploration: 3, baseLoop: 5, consumableIndependence: 5 },
      reason: "採取・栽培・品種改良で裏の拠点プレイが自給でき、探索でも採取が効く" },
    { id: "fisher", name: "釣り人", starter: "釣り竿",
      scores: { selfSufficiency: 4, exploration: 2, baseLoop: 4, consumableIndependence: 5 },
      reason: "食料自給は強いが探索の戦闘適性が低い" },
    { id: "cook", name: "料理人", starter: "包丁",
      scores: { selfSufficiency: 4, exploration: 2, baseLoop: 4, consumableIndependence: 4 },
      reason: "料理で回復を自給できるが材料は採取頼み" }
  ].map(j => ({ ...j,
    total: Object.values(j.scores).reduce((a, b) => a + b, 0) }));

  let decider = null;
  let deciderExplicit = false;
  let stExplorations = 0;
  let explorePending = false;
  let timer = null;
  let lightMode = false;
  let lastPersistAt = 0, stepsSincePersist = 0;
  let worthCache = { at: 0, value: 0 };
  let errors = 0;

  function isMikiProfile() {
    const g = G();
    return !!g && ((g.profile === "miki" && g.saveKey === MIKI_SAVE_KEY) ||
      (g.profile === "beebe" && g.saveKey === BEEBE_SAVE_KEY));
  }


  // 実画面タップ (2026-12-24きりあ指示): 行動は可能な限り実UI要素への
  // タップ経由にする。中心座標で elementFromPoint を確認し、重なりで
  // 押せない場合は blocked として数えた上で従来clickへ落とす
  // (進行を止めず、UI層の欠けとして記録する)。
  const uiTapStats = { ok: 0, blocked: 0, hidden: 0, missing: 0,
    blockedIds: {} };
  function uiTap(el) {
    if (!el || el.disabled) { uiTapStats.missing++; return false; }
    try {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) {
        uiTapStats.hidden++;
        el.click();
        return true;
      }
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      const opts = { bubbles: true, cancelable: true,
        clientX: x, clientY: y, pointerId: 1, pointerType: "touch",
        isPrimary: true };
      if (hit && (hit === el || el.contains(hit))) {
        el.dispatchEvent(new PointerEvent("pointerdown", opts));
        el.dispatchEvent(new PointerEvent("pointerup", opts));
        el.click();
        uiTapStats.ok++;
        return true;
      }
      uiTapStats.blocked++;
      const id = el.id || el.className || el.tagName;
      uiTapStats.blockedIds[id] = (uiTapStats.blockedIds[id] || 0) + 1;
      el.click();
      return true;
    } catch { try { el.click(); return true; } catch { return false; } }
  }

  function ensureState() {
    const g = G();
    if (!g || !g.save) return null;
    if (!g.save.mikiAutonomous || typeof g.save.mikiAutonomous !== "object") {
      g.save.mikiAutonomous = {
        version: 1, seeded: false, steps: 0, scored: 0, signHits: 0,
        absErr: 0, startWorth: null, startClockHours: null,
        kinds: {}, history: [], mix: {}, playLog: [],
        player: { started: false, jobId: null, jobName: null,
          reason: null, confidence: null, decidedBy: null,
          candidates: [], explorations: 0 }
      };
    }
    const st = g.save.mikiAutonomous;
    if (!st.kinds || typeof st.kinds !== "object") st.kinds = {};
    if (!Array.isArray(st.history)) st.history = [];
    if (!st.mix || typeof st.mix !== "object") st.mix = {};
    if (!Array.isArray(st.playLog)) st.playLog = [];
    // 購入履歴 (旧・出所台帳)。2026-12-24 に制限用途は撤廃し、
    // セーブ互換のためフィールドだけ残す (候補判定には使わない)。
    if (!st.purchased || typeof st.purchased !== "object") st.purchased = {};
    // 共有倉庫の未完了取引と完了記録 (巻き戻り・重複・消失の復旧用)。
    if (!("sharedPending" in st)) st.sharedPending = null;
    if (!Array.isArray(st.sharedJournal)) st.sharedJournal = [];
    if (!st.player || typeof st.player !== "object") {
      st.player = { started: false, jobId: null, jobName: null,
        reason: null, confidence: null, decidedBy: null,
        candidates: [], explorations: 0 };
    }
    return st;
  }

  /* ---------- プレイログと会話 ----------
   * アイテム使用・クラフト・施設・探索・戦闘・回収・脱出・依頼・庭・
   * レベル・資産を、時刻・判断理由・確信度・性格の効き付きで残す。
   * 差分イベントだけ記録し上限2000件 (古いものから落とす)。 */
  const PLAY_LOG_CAP = 2000;
  const lastTalkAt = {};
  function logEvent(type, detail) {
    const st = ensureState(); const g = G();
    if (!st || !g) return;
    const pe = persona();
    st.playLog.push({
      t: new Date().toISOString(),
      clockHours: Math.round(clockHours() * 100) / 100,
      persona: pe.id, partner: pe.partner, style: pe.style,
      goal: goal().label, goalMissing: goal().missing,
      type, ...detail,
      level: g.save?.player?.level || 1,
      xp: g.save?.player?.xp || 0,
      worth: Math.round(worth()),
      hp: Math.round(g.player?.hp ?? 0),
      loot: (g.player?.loot || []).length,
      escapes: g.save?.escapes || 0
    });
    if (st.playLog.length > PLAY_LOG_CAP) {
      st.playLog.splice(0, st.playLog.length - PLAY_LOG_CAP);
    }
  }
  // 2人の会話: 現状は足場の定型文 (generatedBy で分けて数える)。
  // 彼女自身の生成は efr-talk-46 課題で、解けたら setTalkGenerator
  // で差し替える。定型は l0 全通過が引退条件。課題の契約は
  // talkTask() が正本で、生成器の出力は検証を通った時だけ
  // generatedBy="miki-talk-46" と数える (不正出力は定型へ戻し、
  // 彼女の言葉として数えない)。
  const TALK_EVENTS = ["job", "collect", "extract", "escaped",
    "lowhp", "kill", "craft", "facility", "base"];
  const talkCounts = { template: 0, generated: 0, rejected: 0, silent: 0 };
  let talkGenerator = null;
  let talkGeneratorExplicit = false;
  function talkTask() {
    const pe = persona();
    return {
      id: "efr-talk-46",
      layer: "miki-task", mikiOwnIncrement: 0,
      speakers: [pe.name, pe.partner],
      events: [...TALK_EVENTS],
      input: "{event, ctx, persona, hp, loot, worth, level}",
      output: "[[speaker, text], ...] 1〜4行、話者は2人のどちらか、" +
        "各行1〜80文字、空行なし",
      fallback: "検証に落ちたら教師定型 (scaffold-template) を使う",
      connect: "EFRMikiAutonomous.setTalkGenerator(fn) / " +
        "useTalk46Generator() (彼女の統合部品の式で内容選択、" +
        "文面組み立ては足場。null返しは彼女の沈黙判断で定型を出さない)",
      repairTaskId: "efr-talk-46-6",
      retirement: "全イベントで生成が検証を通り定型使用0になったら定型を引退",
      counts: { ...talkCounts }
    };
  }
  function validTalkLines(gen, pe) {
    if (!Array.isArray(gen) || gen.length < 1 || gen.length > 4) {
      return false;
    }
    return gen.every(line => Array.isArray(line) && line.length === 2 &&
      (line[0] === pe.name || line[0] === pe.partner) &&
      typeof line[1] === "string" &&
      line[1].trim().length >= 1 && line[1].trim().length <= 80);
  }
  function talk(event, ctx) {
    // 同じ節目の会話を連呼しない (30秒に1回まで)。
    const now = Date.now();
    if (now - (lastTalkAt[event] || 0) < 30000) return;
    lastTalkAt[event] = now;
    const pe = persona();
    const me = pe.name, you = pe.partner;
    const n = ctx?.n ?? "";
    let lines = {
      job: pe.id === "miki"
        ? [[me, `私は${ctx.job}でいくね。遠くから援護する`],
           [you, "じゃあ前は任せて。近づく敵は私が止める"]]
        : [[me, `私は${ctx.job}。前で受け止めるよ`],
           [you, "助かる。私は後ろから魔法で援護するね"]],
      collect: [[me, `「${ctx.name}」見つけたよ`],
        [you, pe.id === "miki" ? "いいね、持ち帰ろう" : "よし、帰るまで守る"]],
      extract: [[me, `回収${n}点。そろそろ帰ろう`],
        [you, "うん、出口まで気を抜かないで"]],
      escaped: [[me, "帰れたね"], [you, `戦利品${n}点、仕分けしよう`]],
      lowhp: [[me, "ちょっと危ないかも"], [you, "下がって。私が前に出る"]],
      kill: [[me, "倒したよ"], [you, pe.id === "miki" ? "さすが前衛" : "援護ありがとう"]],
      craft: [[me, `${ctx.name}を作るね`], [you, "素材は足りてる？"]],
      facility: [[me, `${ctx.name}を整えよう`], [you, "拠点が育つと探索も楽になるね"]],
      base: [[me, "拠点の様子を見よう"], [you, "探索の準備も忘れずに"]]
    }[event];
    if (!lines) return;
    let generatedBy = "scaffold-template";
    if (talkGenerator) {
      try {
        const gen = talkGenerator({ event, ctx: ctx || {},
          persona: pe, hp: Math.round(G()?.player?.hp ?? 0),
          hpRatio: (G()?.player?.hp ?? 100) /
            Math.max(1, G()?.player?.maxHp || 100),
          loot: (G()?.player?.loot || []).length,
          worth: Math.round(worth()),
          level: G()?.save?.player?.level || 1 });
        if (gen === null) {
          // 彼女の沈黙判断 (talk-decision=0)。定型で埋めず、
          // generatedBy="miki-talk-46" の沈黙として数える。
          talkCounts.silent++; talkCounts.generated++;
          logEvent("conversation", { event, lines: [],
            generatedBy: "miki-talk-46", silent: true,
            reason: ctx?.reason || null });
          return;
        }
        if (validTalkLines(gen, pe)) {
          lines = gen.map(([w, t]) => [w, t.trim()]);
          generatedBy = "miki-talk-46";
        } else talkCounts.rejected++;
      } catch { errors++; talkCounts.rejected++; }
    }
    if (generatedBy === "miki-talk-46") talkCounts.generated++;
    else talkCounts.template++;
    logEvent("conversation", { event, lines, generatedBy,
      reason: ctx?.reason || null, confidence: ctx?.confidence ?? null });
    try { G()?.logMessage?.(lines.map(([w, t]) => `${w}「${t}」`).join(" ")); }
    catch { /* 会話表示の失敗でプレイを止めない */ }
  }

  // プレイヤーとして新規開始する。既に遊んでいるセーブは壊さず、
  // 現在の職業を記録だけする。職業選択は decider (みき本体) 優先、
  // 無ければ足場スコアで選ぶ (decidedBy で分けて数える)。
  function startAsPlayer() {
    if (!isMikiProfile()) {
      return { ok: false, refused: true,
        reason: "not miki profile (kiria save untouched)" };
    }
    const st = ensureState();
    const g = G();
    if (!st || !g?.save?.player) return { ok: false, reason: "no save" };
    ensureEfr43Decider();
    if (st.player.started) return { ok: true, already: true, player: st.player };
    const pe = persona();
    const ranked = [...JOB_CANDIDATES]
      .map(j => ({ ...j, total: j.total + (pe.jobBonus[j.id] || 0),
        personalityBonus: pe.jobBonus[j.id] || 0 }))
      .sort((a, b) => b.total - a.total);
    let chosen = ranked[0];
    let decidedBy = "scaffold";
    let confidence = Math.round(
      (0.5 + (ranked[0].total - ranked[1].total) / (2 * ranked[0].total)) * 1000) / 1000;
    let reason = chosen.reason;
    if (g.save.player.introDone) {
      // 既存プレイ: 職業は変えず記録のみ。
      chosen = JOB_CANDIDATES.find(j => j.id === g.save.player.classId) || ranked[0];
      decidedBy = "existing";
      confidence = 1;
      reason = "既存セーブの職業をそのまま引き継ぐ";
    } else if (decider) {
      try {
        const picked = decider(
          { type: "job_choice", profile: pe.id, style: pe.style,
            note: "プレイヤーとして新規開始する職業を選ぶ" },
          ranked.map(({ id, name, starter, scores, total, reason: r,
              personalityBonus }) =>
            ({ id, name, starter, scores, total, personalityBonus,
              ev: total * 100, predicted: total * 100, confidence: 0.7,
              reason: r })));
        const id = typeof picked === "string" ? picked : picked?.id;
        const hit = JOB_CANDIDATES.find(j => j.id === id);
        if (hit) {
          chosen = { ...hit,
            personalityBonus: pe.jobBonus[hit.id] || 0 };
          decidedBy = decider === efr43Decider ? "miki-efr43" : "miki";
          if (Number.isFinite(picked?.confidence)) confidence = picked.confidence;
          if (picked?.reason) reason = String(picked.reason);
        }
      } catch { errors++; }
    }
    if (!g.save.player.introDone) {
      const applied = root.EFRMagic?.chooseClass?.(chosen.id);
      if (!applied) {
        // EFRMagic 未読込時のフォールバック (初期装備は次回ロードで支給)。
        g.save.player.classId = chosen.id;
        g.save.player.introDone = true;
        delete g.save.player.introPending;
      }
    }
    st.player = {
      started: true, jobId: chosen.id, jobName: chosen.name,
      starter: chosen.starter, reason, confidence, decidedBy,
      persona: pe.id, style: pe.style,
      candidates: ranked.map(j => ({ id: j.id, name: j.name, total: j.total,
        personalityBonus: j.personalityBonus })),
      explorations: 0
    };
    if (st.startWorth == null) {
      st.startWorth = worth();
      st.startClockHours = clockHours();
    }
    // みきのプレイヤー設定: 調査で判明した戦利品は自動回収する
    // (ゲーム内の自動回収機能。判明前の品は取れない)。
    if (!(Number(g.save.autoCollectMinValue) > 0)) {
      g.save.autoCollectMinValue = 1;
    }
    logEvent("job_choice", { job: chosen.name, jobId: chosen.id,
      reason, confidence, decidedBy,
      personalityBonus: pe.jobBonus[chosen.id] || 0 });
    talk("job", { job: chosen.name, reason, confidence });
    g.persist?.();
    return { ok: true, player: st.player };
  }

  function clockHours() {
    const h = Number(GD()?.clockHours?.());
    return Number.isFinite(h) ? h : Number(G()?.save?.base?.clockHours || 0);
  }
  function today() {
    const d = Number(M()?._test?.today?.());
    if (Number.isFinite(d)) return d;
    return Math.max(0, Math.trunc(
      Number(G()?.save?.base?.garden?.completedExpeditions || 0)));
  }

  // 純資産の近似: 現金 + 倉庫の店売り価値 + 市場出品の相場価値。
  // 出品は現金化前の資産なので数える (2026-12-24 判断: 数えないと
  // 出品した瞬間に純資産が減って見え、bias学習が出品を避ける)。
  function worth() {
    // 軽量モード: ログ・履歴のたびの全倉庫走査を1秒キャッシュする。
    if (lightMode && Date.now() - worthCache.at < 1000) {
      return worthCache.value;
    }
    const g = G(), b = B();
    if (!g || !b) return 0;
    let v = Number(b.currency?.() || 0);
    for (const item of g.save.stash || []) {
      if (item && typeof item === "object") {
        v += Number(b.itemSellPrice?.(item) || 0);
      }
    }
    for (const listing of g.save.base?.market?.listings || []) {
      if (!listing?.item) continue;
      const reference = Number(
        M()?.referencePrice?.(listing.item, today()) || 0);
      v += reference > 0 ? reference
        : Math.round(Number(listing.price || 0) * 0.8);
    }
    if (lightMode) worthCache = { at: Date.now(), value: v };
    return v;
  }
  // 軽量モードの保存間引き: セーブ全量書き込みを10手/5秒に1回へ。
  // 停止時と通常モードでは必ず書く。
  function persistThrottled(force) {
    stepsSincePersist++;
    const now = Date.now();
    if (lightMode && !force && stepsSincePersist < 10 &&
        now - lastPersistAt < 5000) return false;
    lastPersistAt = now; stepsSincePersist = 0;
    G()?.persist?.();
    return true;
  }

  function kindState(st, kind) {
    if (!st.kinds[kind]) st.kinds[kind] = { bias: 0, sigma: 200, n: 0 };
    return st.kinds[kind];
  }

  /* ---------- 候補生成 (実APIの観測のみ、実行はしない) ---------- */

  /* ---------- 目標: プレイヤーと同じように目標を立てて動く ----------
   * 拠点の詰まり (施設未建設214レシピ・研究未解放280レシピ) を
   * 解く順に目標を立てる: 工作台→調理台→研究所→工房。
   * 目標資材が足りなければ探索で集め、揃えば建設/クラフトを優先。
   * 判断は彼女の部品 (efr43 decider) が候補から選び、目標は
   * 候補のevと回収対象に効く。足場と彼女の分は decidedBy で分ける。 */
  const GOAL_CHAIN = [
    { key: "workbench", label: "工作台を建てる", cost: { "木材": 2, "鉄くず": 1 } },
    { key: "kitchen", label: "調理台を建てる", cost: { "木材": 2, "石材": 1 } },
    { key: "research", label: "研究所を建てる", cost: { "木材": 2, "ガラス": 1 } },
    { key: "workshop", label: "工房を建てる", cost: { "木材": 2, "革": 1 } },
  ];
  // 足場の目標チェーン (比較・安全網)。順番に最初の未建設を返す。
  function scaffoldGoal() {
    const b = B();
    for (const stepDef of GOAL_CHAIN) {
      if (b?.isFacilityBuilt?.(stepDef.key)) continue;
      const missing = {};
      for (const [name, count] of Object.entries(stepDef.cost)) {
        const held = Number(b?.materialCount?.(name) || 0);
        if (held < count) missing[name] = count - held;
      }
      const unlock = Number(b?.facilities?.[stepDef.key]?.unlock || 1);
      const baseLevel = Number(G()?.save?.base?.level || 1);
      return { ...stepDef, missing, unlock, baseLevel,
        blockedByUnlock: baseLevel < unlock,
        ready: !Object.keys(missing).length && baseLevel >= unlock,
        decidedBy: "scaffold-chain" };
    }
    return { key: "craft", label: "資材で作って使う", cost: {},
      missing: {}, ready: true, decidedBy: "scaffold-chain" };
  }

  /* ---------- efr-goal-74: 何を目指すかを彼女の式で決める ----------
   * 候補 (未建設施設+クラフト) の特徴量の写像 (価値・性格相性) は
   * 足場、選び方そのものは彼女が解く部品の式:
   *   progress = held/need、reflectPenalty = failures/(failures+2)、
   *   goalScore = (value+progress+affinity) - penalty、
   *   persistScore = goalScore + 0.24*isCurrent、
   *   切替は challenger-current > 0.15 の時だけ (フリップ防止)。
   * 進捗が増えないまま150手過ぎたら失敗として反省し、その目標の
   * 罰則を上げて選び直す。足場チェーンは比較 (scaffoldKey) と
   * 安全網 (候補が壊れた時だけ) に残し、彼女の決定と分けて数える。 */
  const GOAL74_VALUE = { workbench: 1, kitchen: 0.85, research: 0.85,
    workshop: 0.8, craft: 0.45 };
  const GOAL74_AFFINITY = {
    miki: { workbench: 0.8, kitchen: 0.6, research: 0.9, workshop: 0.7,
      craft: 0.75 },
    beebe: { workbench: 0.8, kitchen: 0.85, research: 0.5, workshop: 1,
      craft: 0.7 },
  };
  const GOAL74_PERSIST_BONUS = 0.24;
  const GOAL74_SWITCH_THRESHOLD = 0.15;
  const GOAL74_REFLECT_STEPS = 150;
  function goal74State() {
    const st = ensureState();
    if (!st) return null;
    if (!st.goal74 || typeof st.goal74 !== "object") {
      st.goal74 = { currentKey: null, sinceStep: 0, progressAtChoice: 0,
        failures: {}, switches: 0, decisions: 0, reflections: 0,
        lastSignature: null, lastDecision: null };
    }
    if (!st.goal74.failures || typeof st.goal74.failures !== "object") {
      st.goal74.failures = {};
    }
    return st.goal74;
  }
  /* ---------- 相手の不足・装備差 (efr-share-78 の特徴量) ----------
   * 相手セーブは読み取り専用で見る (書くのは共有倉庫キーだけ)。
   * 特徴量の写像は足場、どう重み付けるかは彼女の課題で切り分ける。
   * 性格相性 (GOAL74_AFFINITY) とは別に、相手の目標不足と
   * 相手の装備更新幅を出す。 */
  let partnerCache = { at: 0, value: null };
  function partnerPersona() {
    return PERSONAS[persona().id === "miki" ? "beebe" : "miki"];
  }
  function partnerSaveKey() {
    return persona().id === "miki" ? BEEBE_SAVE_KEY : MIKI_SAVE_KEY;
  }
  function storageLocal() {
    try { return root.localStorage || globalThis.localStorage || null; }
    catch { return null; }
  }
  function partnerState() {
    if (!isMikiProfile()) return null;
    const now = Date.now();
    if (partnerCache.value && now - partnerCache.at < 1000) {
      return partnerCache.value;
    }
    let save = null;
    try {
      const raw = storageLocal()?.getItem(partnerSaveKey());
      if (raw) save = JSON.parse(raw);
    } catch { save = null; }
    if (!save || typeof save !== "object") {
      partnerCache = { at: now, value: null };
      return null;
    }
    const pe = partnerPersona();
    const built = new Set((save.base?.garden?.objects || [])
      .filter(o => o?.type === "facility" && o.facilityKey)
      .map(o => String(o.facilityKey)));
    const heldOf = name => [...(save.stash || []),
      ...(save.stagedLoot || [])]
      .filter(it => it?.name === name)
      .reduce((sum, it) => sum + Number(it.amount || 1), 0);
    const unbuilt = GOAL_CHAIN.filter(d => !built.has(d.key));
    const currentKey = save.mikiAutonomous?.goal74?.currentKey;
    const goalDef = GOAL_CHAIN.find(d => d.key === currentKey)
      || unbuilt[0] || { key: "craft", label: "資材で作って使う", cost: {} };
    const missing = {}; let missingTotal = 0, needTotal = 0;
    for (const [name, count] of Object.entries(goalDef.cost || {})) {
      needTotal += count;
      const lack = count - Math.min(count, heldOf(name));
      if (lack > 0) { missing[name] = lack; missingTotal += lack; }
    }
    // 相手の目的連鎖の今の「集める」段の不足も読む。目標施設の
    // 不足だけだと、研究素材 (布・医療繊維素材) や施設強化素材を
    // 相手が持っていても共有倉庫へ入れず、各自が探索を繰り返した
    // (2026-12-24実測: みき研究不足をビービーが所持)。
    const purposeReserve = {};
    for (const chain of save.mikiAutonomous?.purpose?.chains || []) {
      // own-facilityも含める (2026-12-25実測: 施設強化素材だけ
      // 相手不足から外れており、余剰があっても共有へ入らなかった。
      // 自分の確保分は渡す側で残すので二重にはならない)。
      const need = chain?.reserve || chain?.missing || {};
      for (const [name, count] of Object.entries(need)) {
        purposeReserve[name] = (purposeReserve[name] || 0) +
          Number(count || 0);
      }
    }
    const purposeMissing = {};
    for (const [name, count] of Object.entries(purposeReserve)) {
      const lack = count - heldOf(name);
      if (lack > 0) purposeMissing[name] = lack;
    }
    const value = {
      id: pe.id, name: pe.name, goalKey: goalDef.key,
      goalLabel: goalDef.label, missing, missingTotal, purposeMissing,
      missingShare: needTotal ? missingTotal / needTotal : 0,
      unbuilt: unbuilt.map(d => d.key),
      equipment: save.equipment || {},
      stash: Array.isArray(save.stash) ? save.stash : [],
      museumCounts: Object.fromEntries(Object.entries(
        save.museum?.exhibited || {})
        .map(([k, v]) => [k, Number(v?.count || 1)])),
      escapes: Number(save.escapes || 0),
    };
    partnerCache = { at: now, value };
    return value;
  }
  // 品が相手 (または自分) の装備をどれだけ上げるか。正なら更新。
  function equipGapFor(item, pe, equipment) {
    if (!item || !equipment) return 0;
    const slot = equipSlotOf(item);
    if (!slot) return 0;
    if (slot === "weapon") {
      const scores = [equipment.weapon1, equipment.weapon2]
        .map(eq => eq ? weaponScore(eq, pe) : 0);
      return weaponScore(item, pe) - Math.min(...scores);
    }
    const cur = equipment[slot];
    return armorScore(item) - (cur ? armorScore(cur) : 0);
  }
  let partnerRecipeGapCache = { at: 0, key: null, value: 0 };
  function partnerRecipeEquipGap(facilityKey) {
    const partner = partnerState();
    if (!partner) return 0;
    const cacheKey = facilityKey + ":" + partner.id + ":" +
      JSON.stringify(Object.values(partner.equipment)
        .map(eq => eq?.name || null));
    const now = Date.now();
    if (partnerRecipeGapCache.key === cacheKey &&
        now - partnerRecipeGapCache.at < 10000) {
      return partnerRecipeGapCache.value;
    }
    const recipes = root.EFRContentExpansion?.EXTRA_RECIPES
      || root.EFRContentExpansion?.__recipes || [];
    const unlocked = G()?.save?.research?.unlocked || {};
    let best = 0;
    for (const r of recipes) {
      if (!r || typeof r.make !== "function") continue;
      if (facilityKey === "research") {
        if (r.researchable === false || unlocked[r.id]) continue;
      } else if (facilityKey !== "craft" && r.facility !== facilityKey) {
        continue;
      }
      let out = null;
      try { out = r.make(); } catch { continue; }
      best = Math.max(best,
        equipGapFor(out, partnerPersona(), partner.equipment));
    }
    partnerRecipeGapCache = { at: now, key: cacheKey, value: best };
    return best;
  }

  /* ---------- 目的連鎖 (2026-12-24 きりあ「何のために何する」) ----------
   * 末端の目的を先に持ち、中間段へ分解して今の一手を決める。
   * 各連鎖は受益者・期待効果・完了条件・諦める条件を持ち、価値は
   * 末端の効き×段数割引で、候補evへ実際に足す。受益者の不足が
   * 消えれば価値は0になり、研究所・クラフト・渡す行動の底上げも
   * 消える (反実仮想で測れる)。達成・無効化で連鎖を畳んで履歴へ
   * 残し、失敗はどの段で外れたかを反省へ残す。
   * 連鎖の組み立てと割引は教師足場。重み付け・畳み判断は
   * efr-purpose-79 で彼女が解く。 */
  let purposeCache = { at: 0, value: null };
  function bestRecipeFor(beneficiary, opts = {}) {
    const g = G(), b = B(); if (!g || !b) return null;
    const partner = partnerState();
    const pe = beneficiary === "partner" ? partnerPersona() : persona();
    const equipment = beneficiary === "partner"
      ? (partner?.equipment || {}) : (g.save.equipment || {});
    // 装備枠が空でも倉庫に上位品があれば実利は無い (2026-12-24
    // 実測: 医療用白衣 reduction1 を研究目的にしたが、倉庫に
    // 軽量アーマー reduction3 と白衣自体があった)。
    const ownedStash = beneficiary === "partner"
      ? (partner?.stash || []) : (g.save.stash || []);
    const ownedGapFor = out => {
      const slot = equipSlotOf(out);
      if (!slot) return 0;
      let bestOwned = 0;
      for (const it of ownedStash) {
        if (equipSlotOf(it) !== slot) continue;
        bestOwned = Math.max(bestOwned,
          equipGapFor(it, pe, equipment));
      }
      return equipGapFor(out, pe, equipment) - bestOwned;
    };
    const recipes = root.EFRContentExpansion?.EXTRA_RECIPES
      || root.EFRContentExpansion?.__recipes || [];
    const unlocked = g.save.research?.unlocked || {};
    const marketBlueprints = (root.EFRMarket?.npcListings?.(today()) || [])
      .filter(l => l && !l.bought && l.item?.kind === "blueprint")
      .map(l => l.item.name || "");
    const found = [];
    for (const r of recipes) {
      if (!r?.name || typeof r.make !== "function") continue;
      const locked = r.researchable !== false && !unlocked[r.id];
      if (opts.unlock && !locked) continue;
      let out = null;
      try { out = r.make(); } catch { continue; }
      const gap = ownedGapFor(out);
      if (gap <= 0) continue;
      const researchAvailable =
        !!(g.save.research?.available || {})[r.id];
      const blueprintHeld = (g.save.stash || []).some(item =>
        item?.kind === "blueprint" &&
        (item.recipeId === r.id || item.name?.includes(r.name)));
      const blueprintMarket = marketBlueprints
        .some(name => name.includes(r.name));
      const facilityLevelOk = r.facility === "hand" ||
        Number(b.facilityLevel?.(r.facility) ?? 0) >=
          Number(r.level || 1);
      const researchLevelOk =
        Number(b.facilityLevel?.("research") ?? 0) >=
          Number(r.level || 1);
      const obtainable = researchAvailable || blueprintHeld ||
        blueprintMarket;
      const levelDeficit =
        Math.max(0, Number(r.level || 1) -
          Number(b.facilityLevel?.(r.facility) ?? 0)) +
        (locked ? Math.max(0, Number(r.level || 1) -
          Number(b.facilityLevel?.("research") ?? 0)) : 0);
      const missingMaterials = {};
      for (const [name, count] of Object.entries(r.cost || {})) {
        const held = Number(b.materialCount?.(name) || 0);
        if (held < count) missingMaterials[name] = count - held;
      }
      found.push({ recipe: r, item: out, gap, locked,
        researchAvailable, blueprintHeld, blueprintMarket,
        facilityLevelOk, researchLevelOk, obtainable, levelDeficit,
        // 施設Lv不足が大きいレシピは、最大gapだけでは選ばない。
        // Lv1施設でLv4レシピを目的にすると強化6段先まで止まる
        // (2026-12-24実測: workshop/researchともLv1で
        //  ツヴァイヘンダーLv4を追い、強化素材の段も無かった)。
        effectiveGap: gap / (1 + levelDeficit),
        researchReady: obtainable && facilityLevelOk && researchLevelOk,
        // 装備連鎖でも、市場にも無く研究可能でもない設計図を
        // 最大gapだけで追わない (2026-12-24実測: MAC-10設計図が
        // 入手経路なしで主目的になり、探索だけが底上げされた)。
        readinessTier: !locked ? 3
          : (obtainable && facilityLevelOk && researchLevelOk) ? 2
          : obtainable ? 1 : 0,
        facilityBuilt: r.facility === "hand" ||
          !!b.isFacilityBuilt?.(r.facility),
        missingMaterials,
        materialsReady: !Object.keys(missingMaterials).length });
    }
    if (!found.length) return null;
    if (!opts.unlock) {
      return found.sort((a, b2) =>
        b2.readinessTier - a.readinessTier ||
        b2.effectiveGap - a.effectiveGap || b2.gap - a.gap)[0];
    }
    // 研究解放の目的では、入手できない設計図を最大gapだけで
    // 追い続けない。今買える/持っている/研究可能なレシピを先にし、
    // その中で施設Lvまでの距離で割ったgapが大きいものを選ぶ
    // (2026-12-24実測: 市場に無いKRISS/チェーンソーを目的にし、
    //  買える設計図へ進まなかった)。
    return found.sort((a, b2) =>
      Number(b2.researchReady) - Number(a.researchReady) ||
      Number(b2.obtainable) - Number(a.obtainable) ||
      b2.effectiveGap - a.effectiveGap ||
      b2.gap - a.gap)[0];
  }
  function missingForCost(cost) {
    const b = B(); const missing = {};
    for (const [name, count] of Object.entries(cost || {})) {
      const held = Number(b?.materialCount?.(name) || 0);
      if (held < count) missing[name] = count - held;
    }
    return missing;
  }
  // 研究可能なレシピの素材も確保する。連鎖の対象が
  // 装備差の変化で切り替わると確保が外れ、買った研究素材を
  // 博物館へ寄贈して買い直す輪になった (2026-12-25実測:
  // ビービーの軽量アーマー用ボルト2個、白衣用医療繊維素材)。
  // 研究済みでもクラフト1回分は残し、余剰だけ寄贈・共有する。
  function researchAvailableReserve() {
    const g = G(); const reserve = {};
    if (!g) return reserve;
    const recipes = root.EFRContentExpansion?.EXTRA_RECIPES
      || root.EFRContentExpansion?.__recipes
      || root.EFRContentExpansion?.recipes || [];
    const available = g.save.research?.available || {};
    for (const r of recipes) {
      if (!r?.id || !available[r.id]) continue;
      for (const [name, count] of Object.entries(r.cost || {})) {
        reserve[name] = Math.max(reserve[name] || 0,
          Number(count || 0));
      }
    }
    return reserve;
  }
  // 装備中の銃・弓の対応弾は生存確保分にする。確保分に入れて
  // いなかったため、弾切れで買った矢を博物館へ展示しては
  // 買い直す輪になった (2026-12-27実測: ビービー、窓内展示
  // 86件の大半が矢)。購入単位12発の2回分を残し、余剰だけ
  // 展示・共有・売却へ回す。
  function survivalAmmoReserve() {
    const g = G(); const reserve = {};
    if (!g) return reserve;
    const types = new Set([1, 2].map(s =>
      g.save.equipment?.["weapon" + s]?.ammoType).filter(Boolean));
    if (!types.size) return reserve;
    for (const it of g.save.stash || []) {
      if (it?.kind === "ammo" && types.has(it.ammoType) && it.name) {
        reserve[it.name] = Math.max(reserve[it.name] || 0, 24);
      }
    }
    return reserve;
  }
  // 施設段は「Lv4へ強化する」1段に圧縮しない。次Lvの不足素材を
  // 集める段と、次Lvへ強化する段を残りLvぶん並べる。不足素材が
  // 無い形だと施設候補自体が出ず、購入・共有・探索のどれにも
  // 目的が乗らなかった (2026-12-24実測)。
  function facilitySteps(key, targetLevel) {
    const b = B(); if (!b || key === "hand") return [];
    const steps = [];
    const built = !!b.isFacilityBuilt?.(key);
    let level = built ? Number(b.facilityLevel?.(key) || 1) : 0;
    if (!built) {
      const buildCost = b.facilityBuildCost?.(key) || {};
      const missing = missingForCost(buildCost);
      if (Object.keys(missing).length) steps.push({ key: "gather",
        facilityKey: key, missing, reserve: { ...buildCost },
        label: `${key}施設建設の素材（${Object.keys(missing).join("・")}）を集める`,
        done: false });
      steps.push({ key: "facility", facilityKey: key,
        reserve: { ...buildCost },
        label: `${key}施設を建てる`, done: false });
      level = 1;
    }
    while (level < Number(targetLevel || 1)) {
      const cost = b.facilities?.[key]?.cost?.[level - 1] ||
        (level === Number(b.facilityLevel?.(key) || 0)
          ? b.facilityCost?.(key) : {});
      const missing = level === Number(b.facilityLevel?.(key) || 0)
        ? missingForCost(cost) : { ...cost };
      if (Object.keys(missing).length) steps.push({ key: "gather",
        facilityKey: key, missing, reserve: { ...cost },
        label: `${key}施設Lv${level + 1}強化の素材（${Object.keys(missing).join("・")}）を集める`,
        done: false });
      steps.push({ key: "facility", facilityKey: key,
        reserve: { ...cost },
        label: `${key}施設をLv${level + 1}へ強化する`, done: false });
      level++;
    }
    return steps;
  }
  function equipChain(id, beneficiary, whoLabel) {
    const g = G(); const partner = partnerState();
    const pe = beneficiary === "partner" ? partnerPersona() : persona();
    const equipment = beneficiary === "partner"
      ? (partner?.equipment || {}) : (g?.save?.equipment || {});
    // 既に手元/共有にある更新品が最短の段。
    const stashHit = (g?.save?.stash || [])
      .map(item => ({ item,
        gap: equipGapFor(item, pe, equipment) }))
      .filter(x => x.gap > 0).sort((a, b2) => b2.gap - a.gap)[0];
    const sharedHit = readShared().entries
      .map(e => ({ entry: e,
        gap: equipGapFor(e.item, pe, equipment) }))
      .filter(x => x.gap > 0).sort((a, b2) => b2.gap - a.gap)[0];
    const best = bestRecipeFor(beneficiary);
    const gap = Math.max(stashHit?.gap || 0, sharedHit?.gap || 0,
      best?.gap || 0);
    if (gap <= 0) return null; // 受益者の不足が消えたら連鎖は無い
    const steps = [];
    if (sharedHit && sharedHit.gap >= gap &&
        !(stashHit && stashHit.gap >= gap)) {
      steps.push({ key: beneficiary === "partner" ? "wait_take"
        : "shared_take", label: beneficiary === "partner"
        ? `${whoLabel}が共有倉庫から取り出す`
        : "共有倉庫から取り出して装備する",
        itemName: sharedHit.entry.item.name, done: false });
    } else if (stashHit && stashHit.gap >= (best?.gap || 0)) {
      steps.push({ key: beneficiary === "partner" ? "shared_put"
        : "equip", label: beneficiary === "partner"
        ? `${stashHit.item.name}を共有倉庫へ入れる`
        : `${stashHit.item.name}を装備する`,
        itemName: stashHit.item.name, done: false });
    } else if (best) {
      const r = best.recipe;
      steps.push(...facilitySteps(r.facility, r.level || 1));
      if (best.locked) {
        steps.push(...facilitySteps("research", r.level || 1));
        if (!best.researchAvailable) steps.push({ key: "blueprint",
          recipeName: r.name,
          label: best.blueprintHeld
            ? `「${r.name}」の設計図を使う`
            : `「${r.name}」の設計図を入手して使う`, done: false });
        if (!best.materialsReady) steps.push({ key: "gather",
          recipeName: r.name, missing: best.missingMaterials,
          reserve: { ...(r.cost || {}) },
          label: `「${r.name}」研究の素材（${Object.keys(best.missingMaterials).join("・")}）を集める`,
          done: false });
        steps.push({ key: "research", recipeName: r.name,
          reserve: { ...(r.cost || {}) },
          label: `レシピ「${r.name}」を研究する`, done: false });
      }
      if (!best.materialsReady) steps.push({ key: "gather",
        recipeName: r.name, missing: best.missingMaterials,
        reserve: { ...(r.cost || {}) },
        label: `「${r.name}」の素材（${Object.keys(best.missingMaterials).join("・")}）を集める`,
        done: false });
      steps.push({ key: "craft", recipeName: r.name,
        reserve: { ...(r.cost || {}) },
        label: `「${r.name}」をクラフトする`, done: false });
      steps.push(beneficiary === "partner"
        ? { key: "shared_put", itemName: best.item.name,
            label: `${best.item.name}を共有倉庫へ入れる`, done: false }
        : { key: "equip", itemName: best.item.name,
            label: `${best.item.name}を装備する`, done: false });
      if (beneficiary === "partner") steps.push({ key: "wait_take",
        itemName: best.item.name,
        label: `${whoLabel}が取り出して装備する`, done: false });
    }
    if (!steps.length) return null;
    const terminalValue = gap / (gap + 50);
    return { id, terminal: `${whoLabel}の装備を上げる`,
      beneficiary: beneficiary === "partner" ? partner?.id : persona().id,
      expectedEffect: `装備差+${Math.round(gap)}`,
      doneWhen: `${whoLabel}の装備差が0以下になる`,
      abandonWhen: "受益者の装備差が消える/より価値の高い目的が出る",
      gap, terminalValue, steps,
      value: terminalValue * Math.pow(0.85, steps.length - 1) };
  }
  function purposeChains() {
    const g = G(), b = B(); if (!g || !b) return [];
    const partner = partnerState();
    const chains = [];
    if (partner) {
      const c = equipChain("partner-equip", "partner", partner.name);
      if (c) chains.push(c);
      // 相手の施設建設を手伝う連鎖。
      if (partner.missingTotal > 0) {
        const heldSurplus = Object.entries(partner.missing).some(
          ([name]) => (g.save.stash || []).some(it =>
            it?.name === name && Number(it.amount || 1) > 0));
        const steps = [
          { key: heldSurplus ? "shared_put" : "gather",
            label: heldSurplus
              ? `${partner.name}の不足素材を共有倉庫へ入れる`
              : `${partner.name}の不足素材を集める`, done: false },
          { key: "wait_take",
            label: `${partner.name}が取り出して${partner.goalLabel}を進める`,
            done: false }];
        const terminalValue = 0.6 * (1 - partner.missingShare * 0.5);
        chains.push({ id: "partner-facility",
          terminal: `${partner.name}の「${partner.goalLabel}」を進める`,
          beneficiary: partner.id,
          expectedEffect: `不足${JSON.stringify(partner.missing)}を埋める`,
          doneWhen: `${partner.name}の不足が0になる`,
          abandonWhen: "相手の目標が変わる/不足が消える",
          terminalValue, steps,
          value: terminalValue * Math.pow(0.85, steps.length - 1) });
      }
    }
    const own = equipChain("own-equip", "own", "自分");
    if (own) chains.push(own);
    // 新しいレシピを開く連鎖 (開きたいレシピが無ければ価値0で消える)。
    const lockedBest = ["partner", "own"]
      .map(who => bestRecipeFor(who, { unlock: true }))
      .filter(x => x?.locked)
      .sort((a, b2) =>
        Number(b2.researchReady) - Number(a.researchReady) ||
        Number(b2.obtainable) - Number(a.obtainable) ||
        b2.effectiveGap - a.effectiveGap ||
        b2.gap - a.gap)[0];
    if (lockedBest) {
      const steps = [];
      // 研究候補は研究所と対象施設の両方のLvが要る。建っている
      // だけで研究段へ直行すると候補が出ず止まる
      // (2026-12-24実測: ツヴァイヘンダー研究は工房Lv4前提)。
      // 残りLvと各段の不足素材まで分解する。
      steps.push(...facilitySteps(lockedBest.recipe.facility,
        lockedBest.recipe.level || 1));
      steps.push(...facilitySteps("research",
        lockedBest.recipe.level || 1));
      if (!lockedBest.researchAvailable) steps.push({ key: "blueprint",
        recipeName: lockedBest.recipe.name,
        label: lockedBest.blueprintHeld
          ? `「${lockedBest.recipe.name}」の設計図を使う`
          : `「${lockedBest.recipe.name}」の設計図を入手して使う`,
        done: false });
      if (!lockedBest.materialsReady) steps.push({ key: "gather",
        recipeName: lockedBest.recipe.name,
        missing: lockedBest.missingMaterials,
        reserve: { ...(lockedBest.recipe.cost || {}) },
        label: `「${lockedBest.recipe.name}」研究の素材（${Object.keys(lockedBest.missingMaterials).join("・")}）を集める`,
        done: false });
      steps.push({ key: "research", recipeName: lockedBest.recipe.name,
        reserve: { ...(lockedBest.recipe.cost || {}) },
        label: `レシピ「${lockedBest.recipe.name}」を研究する`,
        done: false });
      const terminalValue = 0.8 * lockedBest.gap / (lockedBest.gap + 50);
      chains.push({ id: "unlock-recipe",
        terminal: "新しいレシピを開く", beneficiary: persona().id,
        expectedEffect: `「${lockedBest.recipe.name}」が作れるようになる`,
        doneWhen: "対象レシピが研究解放される",
        abandonWhen: "開きたいレシピが無くなる",
        terminalValue, steps,
        value: terminalValue * Math.pow(0.85, steps.length - 1) });
    }
    // 博物館連鎖 (2026-12-24 きりあ決定の大目的)。未展示品を
    // 展示するのが末端で、研究・クラフト・施設強化はその段。
    // 実利の無い研究も展示品になるなら正当化され、既に展示済み
    // なら価値が消えて畳まれる (反実仮想)。
    const museum = root.EFRMuseum;
    if (museum) {
      const comp = museum.completion(g.save);
      if (comp.rate < 1) {
        // 他の連鎖の確保分 (研究・クラフト・施設強化の素材) は
        // 展示対象にしない。候補側だけ確保分を除くと、連鎖の段は
        // 「鉄くずを展示」なのに候補が出ず探索へ行く形になった
        // (2026-12-24実測: ビービー)。確保分は既存連鎖の段と、
        // 最もLvの低い施設の次Lvコストから数える。
        const reserve = {};
        for (const c of chains) {
          for (const s of c.steps) {
            const need = s.reserve || s.missing || {};
            for (const [name, count] of Object.entries(need)) {
              reserve[name] = Math.max(reserve[name] || 0,
                Number(count || 0));
            }
          }
        }
        for (const [name, count] of
            Object.entries(researchAvailableReserve())) {
          reserve[name] = Math.max(reserve[name] || 0, count);
        }
        for (const [name, count] of
            Object.entries(survivalAmmoReserve())) {
          reserve[name] = Math.max(reserve[name] || 0, count);
        }
        const facCand = ["research", "workshop", "workbench",
          "kitchen", "medical"]
          .filter(k => b?.isFacilityBuilt?.(k))
          .sort((x, y) => Number(b.facilityLevel?.(x) || 1) -
            Number(b.facilityLevel?.(y) || 1))[0];
        for (const [name, count] of
            Object.entries(b?.facilityCost?.(facCand) || {})) {
          reserve[name] = Math.max(reserve[name] || 0,
            Number(count || 0));
        }
        const heldByName = {};
        for (const it of g.save.stash || []) {
          if (it?.name) heldByName[it.name] =
            (heldByName[it.name] || 0) + Number(it.amount || 1);
        }
        const inStash = museum.unexhibitedInStash(g.save)
          .filter(it => (heldByName[it.name] || 0) >
            Number(reserve[it.name] || 0));
        const steps = [];
        let targetName = null;
        // 星に近い品を先に進める (2026-12-24実測: みき星8で
        // あと1個の品が4種あるのに、連鎖は最短レシピの
        // 焼きニンジン集めで星が偶然任せになっていた)。
        const neededOf = name => Number(
          museum.neededForNext?.(g.save, name) ?? 99);
        inStash.sort((a, b2) => neededOf(a.name) - neededOf(b2.name));
        const nearStar = Object.keys(g.save.museum?.exhibited || {})
          .filter(name => !reserve[name])
          .map(name => ({ name, needed: neededOf(name) }))
          .filter(x => x.needed >= 1 && x.needed <= 2)
          .sort((a, b2) => a.needed - b2.needed ||
            a.name.localeCompare(b2.name, "ja"))[0];
        if (inStash.length) {
          targetName = inStash[0].name;
          steps.push({ key: "museum_exhibit", itemName: targetName,
            label: `「${targetName}」を博物館に展示する`, done: false });
        } else if (nearStar) {
          targetName = nearStar.name;
          steps.push({ key: "gather", recipeName: nearStar.name,
            missing: { [nearStar.name]: nearStar.needed },
            label: `「${nearStar.name}」をあと${nearStar.needed}個集める` +
              "（次の星まで）", done: false });
          steps.push({ key: "museum_exhibit", itemName: nearStar.name,
            label: `「${nearStar.name}」を博物館に展示する`,
            done: false });
        } else {
          // 未展示のレシピ出力で入手経路のあるものを最短で狙う。
          const doneNames = museum.maxedNames(g.save);
          const recipes = root.EFRContentExpansion?.recipes || [];
          const cands = [];
          for (const r of recipes) {
            if (!r?.name || doneNames.has(r.name)) continue;
            const locked = r.researchable !== false &&
              !(g.save.research?.unlocked || {})[r.id];
            const available = !!(g.save.research?.available || {})[r.id];
            const bpHeld = (g.save.stash || []).some(it =>
              it?.kind === "blueprint" && it.recipeId === r.id);
            if (locked && !available && !bpHeld) continue;
            const deficit = Math.max(0, Number(r.level || 1) -
              Number(b.facilityLevel?.(r.facility) ?? 0)) +
              (locked ? Math.max(0, Number(r.level || 1) -
                Number(b.facilityLevel?.("research") ?? 0)) : 0);
            cands.push({ r, locked, available, bpHeld, deficit });
          }
          cands.sort((a, b2) => a.deficit - b2.deficit);
          const pick = cands[0];
          if (pick) {
            targetName = pick.r.name;
            steps.push(...facilitySteps(pick.r.facility,
              pick.r.level || 1));
            if (pick.locked) {
              steps.push(...facilitySteps("research",
                pick.r.level || 1));
              if (!pick.available) steps.push({ key: "blueprint",
                recipeName: pick.r.name,
                label: `「${pick.r.name}」の設計図を使う`, done: false });
              const miss = missingForCost(pick.r.cost);
              if (Object.keys(miss).length) steps.push({
                key: "gather", recipeName: pick.r.name, missing: miss,
                reserve: { ...(pick.r.cost || {}) },
                label: `「${pick.r.name}」研究の素材（${Object.keys(miss).join("・")}）を集める`,
                done: false });
              steps.push({ key: "research", recipeName: pick.r.name,
                reserve: { ...(pick.r.cost || {}) },
                label: `レシピ「${pick.r.name}」を研究する`, done: false });
            }
            const miss2 = missingForCost(pick.r.cost);
            if (Object.keys(miss2).length) steps.push({
              key: "gather", recipeName: pick.r.name, missing: miss2,
              reserve: { ...(pick.r.cost || {}) },
              label: `「${pick.r.name}」の素材（${Object.keys(miss2).join("・")}）を集める`,
              done: false });
            steps.push({ key: "craft", recipeName: pick.r.name,
              reserve: { ...(pick.r.cost || {}) },
              label: `「${pick.r.name}」をクラフトする`, done: false });
            steps.push({ key: "museum_exhibit", itemName: pick.r.name,
              label: `「${pick.r.name}」を博物館に展示する`, done: false });
          } else {
            steps.push({ key: "gather",
              label: "未展示品を探索で持ち帰る", done: false });
          }
        }
        if (steps.length) {
          const terminalValue = 0.9;
          chains.push({ id: "museum",
            terminal: "博物館を完成させる", beneficiary: persona().id,
            expectedEffect: `展示 ${comp.shown}/${comp.total}` +
              (targetName ? ` →「${targetName}」` : ""),
            doneWhen: "全カテゴリ展示完了",
            abandonWhen: "展示済みになる/完成する",
            terminalValue, steps,
            value: terminalValue * Math.pow(0.85, steps.length - 1) });
        }
      }
    }
    // 自分の施設建設連鎖。
    const gl = scaffoldGoal();
    if (gl.key !== "craft") {
      const missingNames = Object.keys(gl.missing || {});
      const steps = missingNames.length
        ? [{ key: "gather", facilityKey: gl.key,
             label: `${gl.label}ための素材（${missingNames.join("・")}）を集める`,
             done: false },
           { key: "facility", facilityKey: gl.key,
             label: gl.label, done: false }]
        : [{ key: "facility", facilityKey: gl.key,
             label: gl.label, done: false }];
      const progress = 1 - missingNames.length /
        Math.max(1, Object.keys(gl.cost || {}).length);
      const terminalValue = 0.5 + 0.3 * progress;
      chains.push({ id: "own-facility", terminal: gl.label,
        beneficiary: persona().id,
        expectedEffect: "拠点のできることが増える",
        doneWhen: `${gl.label}が完了する`,
        abandonWhen: "施設が建つ/目標が変わる",
        terminalValue, steps,
        value: terminalValue * Math.pow(0.85, steps.length - 1) });
    } else {
      // 全施設建設済みでも強化連鎖を立てる (2026-12-24実測:
      // 主要施設Lv1のまま施設Lv強化が未観測。scaffoldGoalが
      // 未建設だけを見るため、建設完了後は施設連鎖自体が消え、
      // レシピ前提Lv経由でしか強化段が出なかった)。
      // 博物館の展示品(料理/装備/研究品)を作れる施設を優先し、
      // 最もLvの低い施設の次Lvを目標にする。
      const b = B();
      const cand = ["research", "workshop", "workbench", "kitchen",
        "medical"]
        .filter(k => b?.isFacilityBuilt?.(k) &&
          Object.keys(b?.facilityCost?.(k) || {}).length)
        .map(k => ({ key: k,
          level: Number(b.facilityLevel?.(k) || 1) }))
        .sort((a, b2) => a.level - b2.level)[0];
      if (cand) {
        const steps = facilitySteps(cand.key, cand.level + 1);
        if (steps.length) {
          const terminalValue = 0.62;
          chains.push({ id: "own-facility",
            terminal: `${cand.key}施設をLv${cand.level + 1}へ強化する`,
            beneficiary: persona().id,
            expectedEffect: "作れる展示品・研究の幅が増える",
            doneWhen: `${cand.key}施設がLv${cand.level + 1}になる`,
            abandonWhen: "強化が完了する/より価値の高い目的が出る",
            terminalValue, steps,
            value: terminalValue *
              Math.pow(0.85, steps.length - 1) });
        }
      }
    }
    // 諦め閾値は efr-purpose-79 で彼女が解いた 0.05
    // (2026-12-24 18:56〜18:58 JST 全層解決) に合わせる。
    return chains.filter(c => c.value >= 0.05)
      .sort((a, b2) => b2.value - a.value)
      .map(c => ({ ...c, currentStep: c.steps[0] }));
  }
  function purposeState() {
    const now = Date.now();
    // 装備・施設・相手状態が変わったらキャッシュを捨てる
    // (目的が無効化されたのに古い連鎖で動き続けないため)。
    const g0 = G(); const partner0 = partnerState();
    const sig = JSON.stringify([
      Object.values(g0?.save?.equipment || {}).map(eq => eq?.name),
      (g0?.save?.base?.garden?.objects || [])
        .filter(o => o?.type === "facility").map(o => o.facilityKey),
      Object.values(partner0?.equipment || {}).map(eq => eq?.name),
      partner0?.goalKey, partner0?.missing,
      Object.keys(g0?.save?.research?.unlocked || {}).length,
      Object.keys(g0?.save?.research?.available || {}).length,
      Number(g0?.save?.blueprintFragments || 0),
      (g0?.save?.stash || []).map(it => it?.name + "x" +
        (it?.amount || 1))]);
    if (purposeCache.value && purposeCache.sig === sig &&
        now - purposeCache.at < 1000) {
      return purposeCache.value;
    }
    const chains = purposeChains();
    const st = ensureState();
    // 施設強化・研究は「生きて持ち帰るため」の段。博物館の
    // 末端価値0.9固定・最短3段で0.65に対し施設0.527・研究
    // 0.333では、段が進まない限り永遠に後段のままになる
    // (2026-12-24実測)。滞留した enabling 連鎖には滞留ぶんの
    // 割り込み価値を足す。滞留の単位は末端目的で、不足素材
    // リストが1個減るたびに数え直すと、素材が少しずつ集まる
    // ほど割り込みが遠のく (2026-12-25切り分け: 段ラベルに
    // 不足品名が入るため部分進捗でリセットされていた)。
    // 末端が変わる/連鎖が消えればリセットする。実利の無い
    // 連鎖はそもそも立たない (装備差0・レシピ無しでは畳まれる
    // 反実仮想は既存smoke)。上限0.70は、実利が小さい研究
    // (ビービー白衣0.113) でも滞留が続けば博物館0.765を
    // いずれ超えるため (旧上限0.45では0.563止まりで永遠に
    // 割り込めなかった)。
    if (st) {
      if (!st.purpose) st.purpose = { activeId: null, history: [],
        reflections: [] };
      const age = st.purpose.chainAge || {};
      const nextAge = {};
      // 滞留は脱出回数で数える (拠点手数は1脱出で約3手しか
      // 進まず、手数基準では割り込みまで数十脱出かかった実測)。
      const escapesNow = Number(G()?.save?.escapes || 0);
      for (const c of chains) {
        const enabling = c.id === "own-facility" ||
          c.id === "unlock-recipe";
        const sig = enabling ? c.terminal
          : `${c.terminal}|${c.currentStep?.label || ""}`;
        const prev = age[c.id];
        // 旧形式 (末端|段ラベル) の滞留記録も引き継ぐ。
        const prevMatches = prev && (prev.sig === sig ||
          (enabling && typeof prev.sig === "string" &&
            prev.sig.startsWith(c.terminal + "|")));
        const since = prevMatches &&
          Number.isFinite(prev.sinceEscape)
          ? Number(prev.sinceEscape) : escapesNow;
        nextAge[c.id] = { sig, sinceEscape: since };
        if (enabling) {
          const waited = Math.max(0, escapesNow - since);
          c.baseValue = c.value;
          c.interruptBonus = Math.min(0.70,
            Math.max(0, waited - 4) * 0.035);
          c.value += c.interruptBonus;
        }
      }
      st.purpose.chainAge = nextAge;
      chains.sort((a, b2) => b2.value - a.value);
    }
    const active = chains[0] || null;
    // 連鎖の畳み: 前の主目的が消えた/入れ替わったら履歴へ残す。
    if (st) {
      if (!st.purpose) st.purpose = { activeId: null, history: [],
        reflections: [] };
      const prevIds = Array.isArray(st.purpose.chainIds)
        ? st.purpose.chainIds
        : (st.purpose.activeId ? [st.purpose.activeId] : []);
      if (!Array.isArray(st.purpose.reflections)) {
        st.purpose.reflections = [];
      }
      const prevSigs = st.purpose.chainSigs || {};
      const nextSigs = {};
      for (const c of chains) {
        nextSigs[c.id] = `${c.terminal}|${c.currentStep?.label || ""}`;
        // 連鎖IDは汎用 (own-facility等) なので、同じIDのまま
        // 段や対象が進んでも旧実装では履歴が空のままだった
        // (2026-12-24実測: 施設建設後もhistory/reflections空)。
        if (prevSigs[c.id] && prevSigs[c.id] !== nextSigs[c.id]) {
          st.purpose.history.push({ id: c.id, outcome: "step",
            from: prevSigs[c.id], to: nextSigs[c.id],
            reason: "目的連鎖の段または対象が進んだ",
            at: new Date().toISOString() });
          st.purpose.reflections.push({ chainId: c.id,
            terminal: c.terminal, step: c.currentStep?.label || null,
            note: "この段まで進んだ。次の段へ目的を移す",
            at: new Date().toISOString() });
        }
      }
      for (const prevId of prevIds) {
        if (!chains.some(c => c.id === prevId)) {
          st.purpose.history.push({ id: prevId, outcome: "folded",
            reason: "達成または無効化で連鎖を畳んだ",
            at: new Date().toISOString() });
          st.purpose.reflections.push({ chainId: prevId,
            terminal: prevSigs[prevId]?.split("|")[0] || null,
            step: prevSigs[prevId]?.split("|")[1] || null,
            note: "達成または無効化で連鎖を畳んだ",
            at: new Date().toISOString() });
        }
      }
      if (st.purpose.history.length > 20) {
        st.purpose.history.splice(0, st.purpose.history.length - 20);
      }
      if (st.purpose.reflections.length > 20) {
        st.purpose.reflections.splice(
          0, st.purpose.reflections.length - 20);
      }
      st.purpose.chainSigs = nextSigs;
      st.purpose.chainIds = chains.map(c => c.id);
      st.purpose.activeId = active?.id || null;
      st.purpose.chains = chains.map(c => ({ id: c.id,
        terminal: c.terminal, beneficiary: c.beneficiary,
        value: Math.round(c.value * 1000) / 1000,
        interruptBonus: Math.round((c.interruptBonus || 0) * 1000) / 1000,
        currentStep: c.currentStep?.label || null,
        // 相手が共有倉庫へ入れる判断に使う今の不足素材と確保分。
        // クラフト段でも素材は確保分で、渡してしまうと集め直しに
        // なる (2026-12-24実測: ナイフ用鉄くずを相手へ渡した)。
        missing: c.currentStep?.key === "gather"
          ? { ...(c.currentStep.missing || {}) }
          : missingForCost(c.currentStep?.reserve),
        reserve: { ...(c.currentStep?.reserve ||
          c.currentStep?.missing || {}) },
        steps: c.steps.map(x => x.label),
        expectedEffect: c.expectedEffect, doneWhen: c.doneWhen,
        abandonWhen: c.abandonWhen }));
    }
    const value = { chains, active,
      history: st?.purpose?.history || [],
      reflections: st?.purpose?.reflections || [] };
    purposeCache = { at: now, value, sig };
    return value;
  }
  // 候補がどの連鎖の今の一手か。合えば価値ぶんevを上げる。
  function purposeBoostFor(cand) {
    const { chains } = purposeState();
    // 「素材を集める」段は探索だけでなく、不足素材の購入でも進む
    // (実測: ガラスはショップ基本素材にあるのに購入候補へ目的の
    //  底上げが無く、探索を繰り返して研究所が建たなかった)。
    const partner = partnerState();
    const missingNames = new Set([
      ...Object.keys(goal().missing || {}),
      ...Object.keys(partner?.missing || {})]);
    let best = null;
    for (const c of chains) {
      const stepDef = c.currentStep; if (!stepDef) continue;
      const stepMissing = new Set([
        ...missingNames, ...Object.keys(stepDef.missing || {})]);
      const match =
        (stepDef.key === "gather" && cand.kind === "explore_start") ||
        (stepDef.key === "gather" &&
          (cand.kind === "shop_buy" || cand.kind === "market_buy") &&
          stepMissing.has(cand.buyName)) ||
        (stepDef.key === "gather" && cand.kind === "shared_take" &&
          [...stepMissing].some(name =>
            cand.id?.endsWith(":" + name) ||
            cand.label?.includes(name))) ||
        (stepDef.key === "facility" && cand.kind === "facility" &&
          cand.id === "facility:" + stepDef.facilityKey) ||
        (stepDef.key === "facility" &&
          cand.kind === "explore_start") ||
        (stepDef.key === "blueprint" &&
          (cand.kind === "commission_exchange" ||
           cand.kind === "explore_start" ||
           // 目的対象と違う設計図の購入・使用へ底上げしない
           // (2026-12-24実測: 対象はKRISSなのに市場の
           //  キャンバスリュック設計図にも目的が乗る形だった)。
           ((cand.kind === "blueprint" ||
             ((cand.kind === "shop_buy" ||
               cand.kind === "market_buy") &&
              cand.buyKind === "blueprint")) &&
            (!stepDef.recipeName ||
             [cand.buyName, cand.blueprintName, cand.label]
               .some(s => s?.includes(stepDef.recipeName)))))) ||
        (stepDef.key === "research" && cand.kind === "research" &&
          cand.id === "research:" + stepDef.recipeName) ||
        (stepDef.key === "craft" && cand.kind === "craft" &&
          cand.id === "craft:" + stepDef.recipeName) ||
        (stepDef.key === "shared_put" && cand.kind === "shared_put" &&
          (!stepDef.itemName || cand.id.endsWith(":" + stepDef.itemName))) ||
        (stepDef.key === "shared_take" && cand.kind === "shared_take") ||
        (stepDef.key === "equip" && cand.kind === "equip") ||
        (stepDef.key === "museum_exhibit" &&
          cand.kind === "museum_exhibit");
      if (match && (!best || c.value > best.value)) best = c;
    }
    return best ? { chain: best, boost: Math.round(180 * best.value) }
      : null;
  }
  // 目的連鎖の今の「集める」段で不足している素材。購入・共有・
  // 探索回収の対象を、目標施設の不足だけでなく施設強化・研究の
  // 不足まで広げる。
  function purposeMissingMaterials() {
    const missing = {};
    for (const c of purposeState().chains) {
      if (c.currentStep?.key !== "gather") continue;
      for (const [name, count] of
          Object.entries(c.currentStep.missing || {})) {
        missing[name] = Math.max(missing[name] || 0, count);
      }
    }
    return missing;
  }
  // 今の段で消費する素材の確保分 (集める段もクラフト・研究・
  // 施設段も)。共有倉庫へ渡す時はこの分を残す。連鎖ごとに
  // 消費するので最大でなく合計する。
  function purposeReserveMaterials() {
    const reserve = {};
    const recipes = root.EFRContentExpansion?.EXTRA_RECIPES
      || root.EFRContentExpansion?.__recipes || [];
    for (const c of purposeState().chains) {
      // own-facilityも確保する (2026-12-24実測: 研究所Lv2用に
      // 市場で買ったガラスを博物館寄贈で食い、不足に戻った)。
      const need = c.currentStep?.reserve || c.currentStep?.missing || {};
      for (const [name, count] of Object.entries(need)) {
        reserve[name] = (reserve[name] || 0) + Number(count || 0);
      }
      // 不足品そのものだけでなく、その材料も確保する
      // (2026-12-25実測: 研究所Lv2不足の銅板は銅鉱石2から
      // 工作台Lv1で作れるのに、持ち帰った銅鉱石を博物館へ
      // 寄贈してクラフト経路を自分で潰していた)。
      for (const [name, count] of
          Object.entries(c.currentStep?.missing || {})) {
        const r = recipes.find(x => x?.name === name && x.cost);
        if (!r) continue;
        for (const [ing, ingCount] of Object.entries(r.cost)) {
          reserve[ing] = (reserve[ing] || 0) +
            Number(ingCount || 0) * Number(count || 0);
        }
      }
    }
    // 研究可能な未解放レシピ分は最大で重ねる (二重に数えない)。
    for (const [name, count] of
        Object.entries(researchAvailableReserve())) {
      reserve[name] = Math.max(reserve[name] || 0, count);
    }
    for (const [name, count] of
        Object.entries(survivalAmmoReserve())) {
      reserve[name] = Math.max(reserve[name] || 0, count);
    }
    return reserve;
  }
  function purposeValueForFacility(key) {
    const { chains } = purposeState();
    let v = 0;
    for (const c of chains) {
      // own-facility連鎖は「建てること自体」が目的で、目標スコアへ
      // 足すと足場チェーンを二重に数える。末端目的の連鎖だけ数える。
      if (c.id === "own-facility") continue;
      if (c.steps.some(x => x.key === "facility" &&
          x.facilityKey === key)) v = Math.max(v, c.value);
    }
    return v;
  }
  function goalCandidates74() {
    const b = B(); const pe = persona();
    const baseLevel = Number(G()?.save?.base?.level || 1);
    const gs = isMikiProfile() ? goal74State() : null;
    const defs = GOAL_CHAIN.filter(d => !b?.isFacilityBuilt?.(d.key));
    defs.push({ key: "craft", label: "資材で作って使う", cost: {} });
    return defs.map(stepDef => {
      const missing = {}; let heldSum = 0, needSum = 0;
      for (const [name, count] of Object.entries(stepDef.cost)) {
        const held = Math.min(count, Number(b?.materialCount?.(name) || 0));
        heldSum += held; needSum += count;
        if (held < count) missing[name] = count - held;
      }
      const unlock = Number(b?.facilities?.[stepDef.key]?.unlock || 1);
      const blocked = baseLevel < unlock ? 1 : 0;
      const progress = needSum ? heldSum / needSum : 0.5;
      const failures = Number(gs?.failures?.[stepDef.key] || 0);
      const reflectPenalty = failures / (failures + 2);
      const penalty = blocked * 0.35 + reflectPenalty * 0.3;
      const value = GOAL74_VALUE[stepDef.key] ?? 0.5;
      const affinity = GOAL74_AFFINITY[pe.id]?.[stepDef.key] ?? 0.5;
      // 相手不足・相手装備更新 (efr-share-78)。彼女が全層解決した
      // (2026-12-24 18:45〜18:46 JST、全て試行1回) ので、解いた
      // sharedGoalScore = ownScore + partnerUtility を目標スコアへ
      // 接続する。特徴量の写像と係数は教師足場のまま分けて数える。
      const partner = partnerState();
      const partnerFacilityNeed = partner?.unbuilt?.includes(stepDef.key)
        ? 1 : 0;
      const partnerMissingOverlap = partner?.missingTotal
        ? Object.keys(stepDef.cost || {})
            .filter(name => partner.missing[name]).length /
          Math.max(1, Object.keys(partner.missing).length)
        : 0;
      const partnerEquipGapRaw = stepDef.key === "craft" ? 0
        : partnerRecipeEquipGap(stepDef.key);
      const partnerEquipGap = Math.max(0,
        Math.min(1, partnerEquipGapRaw / 50));
      const partnerUtility = partner
        ? 0.35 * partnerFacilityNeed + 0.3 * partnerMissingOverlap +
          0.35 * partnerEquipGap
        : 0;
      const ownScore = (value + progress + affinity) - penalty;
      const purposeValue = purposeValueForFacility(stepDef.key);
      // efr-choice-81/81-2接続 (2026-12-24 20:26〜20:36 JSTに彼女が
      // 全層解決): goalChoiceScore = base + purpose
      // - isCraft*unbuilt/(unbuilt+1)。目的価値が目標スコアへ効き、
      // 未建設施設が残る間は汎用craftが割り引かれる。
      const unbuiltCount = defs.filter(d => d.key !== "craft").length;
      const craftDiscount = stepDef.key === "craft"
        ? unbuiltCount / (unbuiltCount + 1) : 0;
      const score = ownScore + partnerUtility + purposeValue -
        craftDiscount;
      const isCurrent = gs?.currentKey === stepDef.key ? 1 : 0;
      return { ...stepDef, missing, unlock, baseLevel,
        blockedByUnlock: !!blocked,
        ready: !Object.keys(missing).length && baseLevel >= unlock,
        features: { value, progress, affinity, blocked, failures,
          reflectPenalty, penalty, ownScore,
          partnerGoalKey: partner?.goalKey || null,
          partnerMissing: partner?.missing || {},
          partnerMissingShare: partner?.missingShare || 0,
          partnerFacilityNeed, partnerMissingOverlap,
          partnerEquipGap, partnerEquipGapRaw, partnerUtility,
          purposeValue, unbuiltCount, craftDiscount },
        partnerUtility,
        score, persistScore: score + GOAL74_PERSIST_BONUS * isCurrent,
        isCurrent: !!isCurrent };
    });
  }
  function goal() {
    const scaffold = scaffoldGoal();
    if (!isMikiProfile()) return scaffold;
    const st = ensureState(); const gs = goal74State();
    if (!st || !gs) return scaffold;
    const cands = goalCandidates74();
    if (!cands.length) return scaffold;
    // 反省: 進捗が増えないまま長く同じ目標を追ったら失敗を刻む。
    const current = cands.find(c => c.key === gs.currentKey);
    if (current && current.key !== "craft" &&
        st.steps - gs.sinceStep >= GOAL74_REFLECT_STEPS &&
        current.features.progress <= gs.progressAtChoice) {
      gs.failures[current.key] = Number(gs.failures[current.key] || 0) + 1;
      gs.reflections++;
      gs.sinceStep = st.steps;
      gs.progressAtChoice = current.features.progress;
      gs.lastSignature = null; // 選び直しを強制
    }
    if (gs.currentKey && !current) { // 目標達成/消滅で選び直し
      gs.currentKey = null; gs.lastSignature = null;
    }
    const signature = JSON.stringify([
      gs.currentKey, gs.failures,
      cands.map(c => [c.key, c.features.progress, c.features.blocked,
        Math.round((c.partnerUtility || 0) * 100)])]);
    const ranked = [...cands].sort((a, b2) =>
      b2.persistScore - a.persistScore);
    let chosen = ranked[0];
    const cur = cands.find(c => c.key === gs.currentKey);
    let switched = false;
    if (cur && chosen.key !== cur.key) {
      const margin = chosen.persistScore - cur.score;
      if (margin - GOAL74_SWITCH_THRESHOLD > 0) switched = true;
      else chosen = cur; // 余白が足りなければ目標を持続する
    }
    if (signature !== gs.lastSignature) {
      gs.decisions++;
      if (gs.currentKey && chosen.key !== gs.currentKey) {
        gs.switches++; switched = true;
      }
      if (chosen.key !== gs.currentKey) {
        gs.currentKey = chosen.key;
        gs.sinceStep = st.steps;
        gs.progressAtChoice = chosen.features.progress;
      } else if (chosen.features.progress > gs.progressAtChoice) {
        // 進捗が増えたら反省時計を戻す (進んでいる目標は失敗でない)。
        gs.sinceStep = st.steps;
        gs.progressAtChoice = chosen.features.progress;
      }
      gs.lastSignature = signature;
      gs.lastDecision = {
        key: chosen.key, label: chosen.label,
        decidedBy: "miki-efr-goal-74",
        scaffoldKey: scaffold.key,
        diverged: chosen.key !== scaffold.key,
        switched, score: chosen.score,
        persistScore: chosen.persistScore,
        features: chosen.features,
        candidates: ranked.map(c => ({ key: c.key, score: c.score,
          persistScore: c.persistScore, features: c.features })),
        step: st.steps,
      };
    }
    return { ...chosen, decidedBy: "miki-efr-goal-74",
      scaffoldKey: scaffold.key,
      diverged: chosen.key !== scaffold.key };
  }

  // 目標資材の予約: 目標チェーン未完の間、クラフト/研究/依頼納品が
  // 目標建設に要る分まで食わない (実測: 棍棒クラフトが研究所用の
  // 木材を食い潰して目標が後退した)。余剰分だけ使ってよい。
  function eatsGoalMaterials(cost) {
    const gl = goal();
    if (gl.key === "craft") return false;
    const b = B();
    for (const [name, count] of Object.entries(cost || {})) {
      const need = Number(gl.cost?.[name] || 0);
      if (!need) continue;
      const held = Number(b?.materialCount?.(name) || 0);
      if (held - Number(count || 0) < need) return true;
    }
    return false;
  }

  /* 木材ブートストラップ (2026-12-24): 伐採は斧クラス武器のみ成立
   * (game.js) なのに、木材不足時は斧の有無を見ず木を回収対象にし、
   * みき (杖)・ビービー (剣) が sticky 目標を追って諦める循環で
   * 木材0のままだった。対策は3点だけ: (1) 装備枠に斧が無い間は
   * 木を対象にしない、(2) 木材不足+斧なしでは手元斧クラフト
   * (鉄くず2・施設なし、既存レシピ) と斧の購入・装備を候補化する、
   * (3) 購入木材 (ev520) の代替経路は従来どおり競合させる。 */
  function isAxeItem(item) {
    return !!item && /斧/.test(item.name || "") &&
      (item.durability == null || Number(item.durability) > 0);
  }
  function equippedAxeSlot() {
    const g = G();
    for (const slot of [1, 2]) {
      if (isAxeItem(g?.save?.equipment?.["weapon" + slot]) ||
          isAxeItem(g?.equippedWeapon?.(slot))) return slot;
    }
    return null;
  }
  function hasAxe() {
    if (equippedAxeSlot()) return true;
    const g = G();
    return (g?.save?.stash || []).some(isAxeItem) ||
      (g?.player?.loot || []).some(isAxeItem);
  }
  function woodBootstrap() {
    return !!goal().missing["木材"] && !hasAxe();
  }


  /* ---------- 装備・持込の取引 (複製・消失防止) ----------
   * equipItem は「バッグ内の品」しか装備できない (game.js 現物)。
   * 倉庫の品は addToBackpack (クローンをバッグへ) → 成功後にだけ
   * 倉庫原本を外す → equipItem (旧装備はバッグへ戻る) の順で移す。
   * 装備失敗時はバッグのクローンを外して原本を倉庫へ戻し、戻せ
   * なければクローンをバッグに残す (品は消えない・増えない)。 */
  function equipSlotOf(item) {
    if (!item) return null;
    if (item.kind === "pet") {
      return G()?.save?.player?.classId === "trainer" ? "weapon" : null;
    }
    if (item.kind === "weapon" || item.kind === "firearm" ||
        item.magicStaff || item.kind === "throwable") return "weapon";
    if (item.kind === "armor") return item.slotType || "chest";
    if (item.kind === "relic") return "relic";
    return null; // backpack 入替は中身こぼし規則が重いので候補にしない
  }
  function weaponScore(item, pe = persona()) {
    if (!item) return -1;
    if (item.kind === "pet") return 40;
    const dmg = Number(item.damage || 0);
    const cd = Math.max(0.08, Number(item.cooldown || 0.4));
    let score = dmg / cd;
    const ranged = Number(item.range || 0) >= 80;
    score *= pe.preferRanged === ranged ? 1.2 : 0.9;
    if (item.magicStaff) score += pe.preferRanged ? 25 : 5;
    if (item.kind === "throwable") score *= 0.35; // 使い切り
    if (item.isShield) score += Number(item.reduction || 0) * 4;
    const dur = item.durability, maxDur = item.maxDurability;
    if (dur != null && maxDur) score *= 0.3 + 0.7 * Math.max(0, dur / maxDur);
    return score;
  }
  function armorScore(item) {
    if (!item) return -1;
    let score = Number(item.reduction || 0) * 10;
    if (item.contaminationResistance) score += item.contaminationResistance * 10;
    if (item.headlamp || item.nightVision) score += 4;
    const dur = item.durability, maxDur = item.maxDurability;
    if (dur != null && maxDur) score *= 0.3 + 0.7 * Math.max(0, dur / maxDur);
    return score;
  }
  function equipFromBag(item, slotName) {
    const g = G();
    if (!g || !item || !(g.player?.loot || []).includes(item)) return false;
    if (typeof g.itemMoves?.equipBagItemToSlot === "function") {
      return g.itemMoves.equipBagItemToSlot(item, slotName) === true;
    }
    if (typeof g.equipItem !== "function") return false;
    if (slotName === "weapon1" || slotName === "weapon2") {
      const prev = g.activeWeaponSlot;
      g.activeWeaponSlot = Number(slotName.slice(-1));
      const ok = g.equipItem(item) === true;
      g.activeWeaponSlot = prev;
      return ok;
    }
    return g.equipItem(item) === true;
  }
  function equipFromStash(index, slotName) {
    const g = G(), b = B();
    const stash = g?.save?.stash || [];
    const item = stash[index];
    if (!item || !equipSlotOf(item)) return false;
    if (typeof g.addToBackpack !== "function" ||
        typeof g.backpackCanFit !== "function") return false;
    if (!g.backpackCanFit(item)) return false;
    const loot = g.player?.loot || [];
    const before = new Set(loot);
    if (!g.addToBackpack(item)) return false;
    const bagItem = loot.find(x => !before.has(x));
    if (!bagItem) return false; // 装備品はマージされない前提。増やさない
    const at = stash.indexOf(item);
    if (at < 0) { // 原本が消えていたらクローンも外して二重化を防ぐ
      loot.splice(loot.indexOf(bagItem), 1);
      return false;
    }
    stash.splice(at, 1);
    if (equipFromBag(bagItem, slotName)) { g.persist?.(); return true; }
    // ロールバック: クローンを外し原本を倉庫へ。入らなければ
    // クローンをバッグに残す (消失より持込のままが安全)。
    const bi = loot.indexOf(bagItem);
    if (bi >= 0) loot.splice(bi, 1);
    if (!(b?.addStashItem && b.addStashItem(item))) loot.push(bagItem);
    g.persist?.();
    return false;
  }
  // 倉庫→バッグ持込 (回復・弾薬)。addToBackpack は入る時だけ
  // マージ/追加する全か無かなので、成功後にだけ倉庫から外す。
  function carryFromStash(index) {
    const g = G();
    const stash = g?.save?.stash || [];
    const item = stash[index];
    if (!item || typeof g.addToBackpack !== "function") return false;
    if (g.backpackCanFit && !g.backpackCanFit(item)) return false;
    if (!g.addToBackpack(item)) return false;
    const at = stash.indexOf(item);
    if (at >= 0) stash.splice(at, 1);
    g.persist?.();
    return true;
  }
  /* ---------- 共有倉庫: みき⇔ビービーの受け渡し ----------
   * 同じoriginの別キーに {revision, entries, journal} を置く。
   * 取引は未完了記録 (sharedPending) を自分のセーブへ先に書き、
   * 共有側を書いてから自分の倉庫を動かす。途中で落ちても
   * reconcileShared() が「共有にあるか / 自分の倉庫にあるか」で
   * 完了か取消かを決め、重複・消失を残さない。完了した取引は
   * sharedJournal に残し、共有側が古い退避から復活しても
   * 取り出し済みの品を二重にしない。crafted印は品ごと移るので
   * 市場出品禁止は共有経由でも迂回できない。 */
  let sharedBusy = false;
  const cloneJson = value => JSON.parse(JSON.stringify(value));
  const sharedUid = () => persona().id + "-" + Date.now().toString(36) +
    "-" + Math.random().toString(36).slice(2, 10);
  function readShared() {
    try {
      const raw = storageLocal()?.getItem(SHARED_STORAGE_KEY);
      if (!raw) return { version: 1, revision: 0, entries: [], journal: [] };
      const rec = JSON.parse(raw);
      if (!rec || !Array.isArray(rec.entries)) {
        return { version: 1, revision: 0, entries: [], journal: [],
          corrupt: true };
      }
      rec.journal = Array.isArray(rec.journal) ? rec.journal : [];
      rec.revision = Number(rec.revision || 0);
      return rec;
    } catch {
      return { version: 1, revision: 0, entries: [], journal: [],
        corrupt: true };
    }
  }
  function writeShared(rec, tx) {
    const ls = storageLocal();
    if (!ls) return false;
    rec.revision = Number(rec.revision || 0) + 1;
    rec.journal = [...(rec.journal || []), tx].slice(-100);
    ls.setItem(SHARED_STORAGE_KEY, JSON.stringify(rec));
    const back = readShared();
    return back.revision === rec.revision &&
      back.journal.some(j => j.tx === tx.tx);
  }
  async function withSharedLock(fn) {
    const locks = root.navigator?.locks || globalThis.navigator?.locks;
    if (locks?.request) {
      return locks.request("efr-shared-storage", fn);
    }
    return fn();
  }
  function recordSharedJournal(tx, kind, uid) {
    const st = ensureState();
    if (!st) return;
    st.sharedJournal = [...st.sharedJournal,
      { tx, kind, uid, at: new Date().toISOString() }].slice(-100);
  }
  function sharedSummary() {
    const rec = readShared();
    return { revision: rec.revision, count: rec.entries.length,
      cap: SHARED_STORAGE_CAP,
      entries: rec.entries.map(e => ({ uid: e.uid, from: e.from,
        name: e.item?.name || null, kind: e.item?.kind || null,
        amount: Number(e.item?.amount || 1),
        crafted: e.item?.crafted === true })) };
  }
  function stashMaterialCount(name) {
    return (G()?.save?.stash || []).filter(it => it?.name === name)
      .reduce((sum, it) => sum + Number(it.amount || 1), 0);
  }
  // 未完了取引の復旧。共有ロック内でだけ呼ぶ。
  function reconcileSharedLocked() {
    if (!isMikiProfile()) return false;
    const st = ensureState(); const g = G(); const b = B();
    if (!st || !g) return false;
    let changed = false;
    const rec = readShared();
    // 取り出し済みなのに共有側へ復活した品は消す (二重化防止)。
    const takenUids = new Set(st.sharedJournal
      .filter(j => j.kind === "take").map(j => j.uid));
    const beforeLen = rec.entries.length;
    rec.entries = rec.entries.filter(e => !takenUids.has(e.uid));
    if (rec.entries.length !== beforeLen) {
      writeShared(rec, { tx: sharedUid(), kind: "reconcile",
        profile: persona().id });
      changed = true;
    }
    const pending = st.sharedPending;
    if (!pending) return changed;
    const stash = g.save.stash || (g.save.stash = []);
    const markedAt = stash.findIndex(it => it?._sharedTx === pending.tx);
    const inShared = readShared().entries
      .some(e => e.uid === pending.uid);
    if (pending.kind === "put") {
      if (inShared) {
        // 共有へ入った後の落ち: 自分の倉庫の原本を消して完了。
        if (markedAt >= 0) stash.splice(markedAt, 1);
        recordSharedJournal(pending.tx, "put", pending.uid);
      } else if (markedAt >= 0) {
        // 共有へ入る前の落ち: 印だけ外して品は自分の倉庫に残す。
        delete stash[markedAt]._sharedTx;
      }
      st.sharedPending = null; changed = true;
    } else if (pending.kind === "take") {
      const item = pending.item;
      const amount = Number(item?.amount || 1);
      const isMaterial = item?.kind === "material";
      const haveEnough = isMaterial && pending.beforeCount != null &&
        stashMaterialCount(item.name) >= pending.beforeCount + amount;
      if (inShared && markedAt < 0 && !haveEnough) {
        // 共有から消す前の落ち: 取引を取り消す (品は共有に残る)。
        st.sharedPending = null; changed = true;
      } else {
        if (inShared) {
          const rec2 = readShared();
          rec2.entries = rec2.entries.filter(e => e.uid !== pending.uid);
          writeShared(rec2, { tx: pending.tx, kind: "take",
            profile: persona().id });
        }
        if (markedAt >= 0) delete stash[markedAt]._sharedTx;
        else if (item && !haveEnough) {
          const add = cloneJson(item);
          if (isMaterial && pending.beforeCount != null) {
            const diff = pending.beforeCount + amount -
              stashMaterialCount(item.name);
            if (diff <= 0) { /* 既に入っている */ }
            else { add.amount = diff; b?.addStashItem?.(add); }
          } else b?.addStashItem?.(add);
        }
        recordSharedJournal(pending.tx, "take", pending.uid);
        st.sharedPending = null; changed = true;
      }
    }
    if (changed) g.persist?.();
    return changed;
  }
  async function reconcileShared() {
    if (!isMikiProfile() || sharedBusy) return false;
    sharedBusy = true;
    try { return await withSharedLock(() => reconcileSharedLocked()); }
    catch { errors++; return false; }
    finally { sharedBusy = false; }
  }
  async function putSharedFromStash(index, amount) {
    if (!isMikiProfile() || G()?.save?.raidActive) return false;
    return withSharedLock(() => {
      reconcileSharedLocked();
      const st = ensureState(); const g = G();
      const stash = g?.save?.stash || [];
      const item = stash[index];
      if (!st || !item || item.kind === "pet" || item.sellProtected) {
        return false;
      }
      const held = Number(item.amount || 1);
      const moveAmount = Math.max(1,
        Math.min(held, Number(amount || held)));
      const rec = readShared();
      if (rec.corrupt || rec.entries.length >= SHARED_STORAGE_CAP) {
        return false;
      }
      const tx = sharedUid(); const uid = tx;
      const entryItem = cloneJson(item);
      delete entryItem._sharedTx;
      if (item.amount != null) entryItem.amount = moveAmount;
      // 自分の倉庫側に印付きの移送分を作り、未完了記録を先に保存。
      let marked;
      if (moveAmount < held) {
        item.amount = held - moveAmount;
        marked = cloneJson(entryItem);
        marked._sharedTx = tx;
        stash.push(marked);
      } else {
        marked = item;
        marked._sharedTx = tx;
      }
      st.sharedPending = { tx, uid, kind: "put", item: entryItem };
      g.persist?.();
      rec.entries.push({ uid, item: entryItem, from: persona().id,
        at: new Date().toISOString() });
      if (!writeShared(rec, { tx, kind: "put", profile: persona().id })) {
        reconcileSharedLocked();
        return false;
      }
      const at = stash.indexOf(marked);
      if (at >= 0) stash.splice(at, 1);
      recordSharedJournal(tx, "put", uid);
      st.sharedPending = null;
      g.persist?.();
      logEvent("shared_put", { action: `共有倉庫へ入れる ${entryItem.name}`,
        name: entryItem.name, amount: moveAmount,
        crafted: entryItem.crafted === true,
        reason: "相手が取り出せる形にする", confidence: 0.9,
        decidedBy: "scaffold" });
      return true;
    });
  }
  async function takeShared(uid) {
    if (!isMikiProfile() || G()?.save?.raidActive) return false;
    return withSharedLock(() => {
      reconcileSharedLocked();
      const st = ensureState(); const g = G(); const b = B();
      if (!st || !g || !b?.addStashItem) return false;
      const rec = readShared();
      const entry = rec.entries.find(e => e.uid === uid);
      if (!entry) return false;
      if (b.canAddStashItems && !b.canAddStashItems([entry.item])) {
        return false;
      }
      const tx = sharedUid();
      st.sharedPending = { tx, uid, kind: "take",
        item: cloneJson(entry.item),
        beforeCount: entry.item?.kind === "material"
          ? stashMaterialCount(entry.item.name) : null };
      g.persist?.();
      rec.entries = rec.entries.filter(e => e.uid !== uid);
      if (!writeShared(rec, { tx, kind: "take",
          profile: persona().id })) {
        reconcileSharedLocked();
        return false;
      }
      const add = cloneJson(entry.item);
      add._sharedTx = tx;
      if (!b.addStashItem(add)) {
        // 入らなければ共有へ戻す (消失防止)。
        const rec2 = readShared();
        rec2.entries.push(entry);
        writeShared(rec2, { tx, kind: "take-rollback",
          profile: persona().id });
        st.sharedPending = null;
        g.persist?.();
        return false;
      }
      const marked = (g.save.stash || [])
        .find(it => it?._sharedTx === tx);
      if (marked) delete marked._sharedTx;
      recordSharedJournal(tx, "take", uid);
      st.sharedPending = null;
      g.persist?.();
      logEvent("shared_take", {
        action: `共有倉庫から取り出す ${entry.item?.name || ""}`,
        name: entry.item?.name || null, from: entry.from,
        crafted: entry.item?.crafted === true,
        reason: "相手が入れた品を使う", confidence: 0.9,
        decidedBy: "scaffold" });
      return true;
    });
  }
  function sharedAct(fn) {
    if (sharedBusy) return false;
    sharedBusy = true;
    Promise.resolve().then(fn)
      .catch(() => { errors++; })
      .finally(() => { sharedBusy = false; });
    return true;
  }
  // 投資系 kind: 純資産 delta が負/0 なのが正常で、bias 学習に
  // 混ぜると二度と選ばなくなる (施設・研究と同じ扱い)。
  const INVEST_KINDS = new Set(["facility", "research", "blueprint", "museum_exhibit",
    "equip", "loadout_carry", "quick_register", "garden_place",
    "garden_plant", "garden_upgrade", "garden_sleep", "skill_wheel",
    "skill_character", "warehouse_upgrade", "repair", "pet_work",
    "pet_awaken", "commission_exchange", "stash_consumable",
    // 2026-12-24 追加: 強化・育成・登録・整理系は純資産が減っても
    // bias 学習で選ばれなくならないよう投資系として扱う。
    "garden_farm_machine", "garden_breed", "garden_pond_fish",
    "garden_facility_move", "garden_facility_remove", "garden_remove",
    "pet_skill", "pet_feed_core", "pet_cage", "weapon_part",
    "equipment_level", "equipment_rarity", "weapon_part_rarity",
    "core_infusion", "dismantle", "relic_purify", "relic_reroll",
    "relic_enhance", "staff_edit", "key_register", "key_unregister",
    "preset_save", "preset_apply", "preset_delete", "warehouse_case",
    "sale_protection", "wishlist", "craft_queue_cancel", "wheel_respec",
    "unequip_base", "training_session", "shared_put", "shared_take"]);


  /* 探索中の武器選び: 杖・銃・投擲・近接を同じ物差しで比べる。
   * 銃は装填+予備弾、杖はMP、投擲は使い切り、距離と射程、
   * 性格 (魔法使い寄り/戦士寄り) を効かせる。 */
  function raidWeaponScore(slot, enemyDist) {
    const g = G();
    const raw = g?.save?.equipment?.["weapon" + slot];
    if (!raw) return -1;
    if (raw.kind === "pet") {
      return g.save.player?.classId === "trainer" ? 45 : -1;
    }
    const w = g.equippedWeapon?.(slot) || raw;
    let score = weaponScore(w);
    const range = Number(w.range || 42);
    if (enemyDist != null && enemyDist > range) {
      score *= range >= 80 ? 0.55 : 0.75; // 近づけば届く近接は残す
    }
    if (w.kind === "firearm") {
      const loaded = Number(raw.ammo || 0);
      const reserve = (g.player?.loot || [])
        .filter(it => it?.kind === "ammo" && it.ammoType === w.ammoType)
        .reduce((sum, it) => sum + Number(it.amount || 0), 0);
      if (loaded + reserve <= 0) score *= 0.05; // 弾切れ銃は持たない
      else if (loaded <= 0) score *= 0.4; // リロードが要る
    }
    if (w.magicStaff) {
      const mpRatio = (g.player?.mp ?? 100) /
        Math.max(1, g.player?.maxMP || 100);
      score *= 0.35 + 0.65 * mpRatio;
    }
    return score;
  }
  function bestWeaponSlot(enemyDist) {
    const s1 = raidWeaponScore(1, enemyDist);
    const s2 = raidWeaponScore(2, enemyDist);
    if (s1 < 0 && s2 < 0) return null;
    return s2 > s1 ? 2 : 1;
  }

  function candidates() {
    const g = G(), b = B(), m = M(), gd = GD(), c = C();
    const out = [];
    if (!g || !b) return out;
    const cash = Number(b.currency?.() || 0);
    const day = today();

    // クラフト: 素材が揃い、完成品の店売り価値が素材価値を上回るもの。
    const recipes = root.EFRContentExpansion?.EXTRA_RECIPES
      || root.EFRContentExpansion?.__recipes || [];
    const unlocked = g.save.research?.unlocked || {};
    for (const r of recipes) {
      if (!r || !r.name || !r.cost || typeof r.make !== "function") continue;
      if (r.researchable !== false && !unlocked[r.id]) continue;
      if (Number(b.facilityLevel?.(r.facility) ?? 0) < Number(r.level || 1)) {
        continue;
      }
      let inputValue = 0, ok = true;
      for (const [name, count] of Object.entries(r.cost)) {
        if (Number(b.materialCount?.(name) || 0) < count) { ok = false; break; }
        inputValue += Number(b.itemSellPrice?.(
          { name, kind: "material", amount: count }) || 0);
      }
      // 木材不足+斧なしの手元斧だけは、目標資材予約 (鉄くず) と
      // 損益evの両方を免除する。免除しないと鉄くず2〜3個の間は
      // 予約に弾かれ、斧←工作台←木材←斧の循環が断てない。
      // 既にキューにある斧は二重に作らない。
      const bootstrapAxe = r.facility === "hand" &&
        r.name === "斧（手元）" && woodBootstrap() &&
        !(b.craftingQueue?.() || []).some(job =>
          job?.name === r.name || job?.recipeId === r.id);
      if (!ok || (!bootstrapAxe && eatsGoalMaterials(r.cost))) continue;
      // 購入素材もクラフトに使える (完成品はcrafted印で出品不可)。
      let outputValue = 0, outputItem = null;
      try {
        outputItem = r.make();
        outputValue = Number(b.itemSellPrice?.(outputItem) || 0);
      } catch { continue; }
      // 完成品が倉庫に入らない/製作キュー満杯なら作らない。
      // 候補だけ出て投入・完成が失敗し続け最優先のまま焼き
      // 続けた (2026-12-26実測: stash120満杯でナイフの
      // キュー20件が詰まり生存クラフトが数十手ループ)。
      if (b.canAddStashItems && !b.canAddStashItems([outputItem])) continue;
      if ((b.craftingQueue?.() || []).length >= 20) continue;
      // 相手のために作る: 完成品が相手の装備更新になる/相手の
      // 不足素材になるなら底上げする (共有倉庫で渡す前提)。
      // 既に共有倉庫へ同じ品を入れている間は重ねて作らない。
      const partnerForCraft = partnerState();
      const partnerGapCraft = partnerForCraft
        ? equipGapFor(outputItem, partnerPersona(),
            partnerForCraft.equipment) : 0;
      const ownGapCraft = equipGapFor(outputItem, persona(),
        g.save.equipment || {});
      const alreadyShared = readShared().entries.some(e =>
        e.from === persona().id && e.item?.name === outputItem?.name);
      // 相手が武器なしなら、自分の武器2枠目が空で ownGap>0 でも
      // 相手用に作る (2026-12-25実測: 素材ゼロで武器なし再出撃した
      // 側への受け皿が無く、相手クラフトも候補化されなかった)。
      const partnerWeaponlessCraft = !!partnerForCraft &&
        equipSlotOf(outputItem) === "weapon" &&
        !partnerForCraft.equipment?.weapon1 &&
        !partnerForCraft.equipment?.weapon2 &&
        (g.save.equipment?.weapon1 || g.save.equipment?.weapon2);
      const forPartner = !alreadyShared && partnerForCraft &&
        ((partnerGapCraft > 0 &&
          (ownGapCraft <= 0 || partnerWeaponlessCraft)) ||
          !!partnerForCraft.missing[outputItem?.name]);
      // 目標施設での初回クラフトも底上げする。売却差益だけのev
      // (斧で約41) では探索ev450に常に負け、工作台を建てても
      // 一度も作らないまま探索を繰り返す (2026-12-24実測)。
      // 同じレシピの2回目以降は従来evに戻る。
      const stCraft = ensureState();
      if (!Array.isArray(stCraft.craftedOnce)) stCraft.craftedOnce = [];
      const firstCraft = !bootstrapAxe &&
        GOAL_CHAIN.some(stepDef => stepDef.key === r.facility) &&
        !stCraft.craftedOnce.some(entry =>
          entry.startsWith(r.facility + ":"));
      const purposeCraft = forPartner
        ? purposeState().chains.find(c => c.id === "partner-equip")
        : null;
      // 自分の目的連鎖の不足品を作れるなら底上げする
      // (2026-12-25実測: 銅板は研究所Lv2の不足品で銅鉱石2から
      // 作れるのに、売却差益だけのevでは探索に負け続け、
      // クラフト経路が一度も選ばれなかった)。
      const ownPurposeMissing = purposeMissingMaterials();
      const forOwnPurpose = !!ownPurposeMissing[outputItem?.name];
      // 武器なしの生存クラフト (2026-12-25実測: 死亡で装備を失い
      // 連鎖は「ナイフをクラフトする」なのに、クラフト候補が
      // 生存準備の門の対象外で、武器なし・food0/water0のまま
      // 探索ev671が勝って再出撃した)。武器を作れるなら門の
      // 準備候補として扱い、売却差益が負でも候補化する。
      const eqCraft = g.save.equipment || {};
      const survivalCraft = equipSlotOf(outputItem) === "weapon" &&
        !eqCraft.weapon1 && !eqCraft.weapon2;
      const ev = bootstrapAxe || firstCraft || forOwnPurpose || survivalCraft
        ? Math.max(560, outputValue - inputValue)
        : forPartner
          ? Math.max(partnerWeaponlessCraft ? 660 : 0,
              470 + Math.round(180 * (purposeCraft?.value || 0)),
              outputValue - inputValue)
          : outputValue - inputValue;
      if (ev <= 0) continue;
      const dur = Number(b.craftDurationForRecipe?.(r.name) || 1);
      out.push({
        id: "craft:" + r.name, kind: "craft", dur, ev,
        ...(survivalCraft ? { survival: true } : {}),
        ...(firstCraft ? { firstCraft: true } : {}),
        label: `クラフト ${r.name} (+${Math.round(ev)})`,
        ...(survivalCraft
          ? { reason: "武器が無い。作ってから出撃する" }
          : bootstrapAxe
          ? { reason: "木材不足で斧が無い。手元斧を作れば伐採で木材が回る" }
          : forOwnPurpose
            ? { reason: "目的連鎖の不足品をクラフトで作る" }
            : firstCraft
            ? { reason: "目標施設での初回クラフト。作って使える形にする" }
            : forPartner
              ? { reason: partnerWeaponlessCraft
                  ? `${partnerForCraft.name}が武器なし。作って共有倉庫へ入れる`
                  : `${partnerForCraft.name}のために作る。` +
                    "完成したら共有倉庫へ入れる" }
              : {}),
        act: () => {
          const okCraft = b.enqueueCraft(r.name, 1);
          const mark = r.facility + ":" + r.name;
          if (okCraft && !stCraft.craftedOnce.includes(mark)) {
            stCraft.craftedOnce.push(mark);
          }
          return okCraft;
        }
      });
    }
    // 依頼: 納品 / 受注 (納品・討伐・探索・生産・ペット) /
    // 欠片交換 / 更新 / 放棄。非納品系は通常プレイ (探索・
    // クラフト・収穫) で進むので、報酬/目標で割って候補化する。
    // ペット系は職業ゲート明示: 仲間入りは trainer かペット所持時
    // のみ (efr_commissions.js petTemplateFeasible と同じ条件)。
    if (c?.getState) {
      const board = c.getState();
      const classId = g.save.player?.classId;
      const ownsPet = (g.save.animals || []).length > 0;
      for (const e of board?.active || []) {
        if (e.kind !== "delivery") continue;
        const held = Number(b.materialCount?.(e.materialName) || 0);
        if (held <= 0) continue;
        if (eatsGoalMaterials({ [e.materialName]: held })) continue;
        const completes = e.progress + held >= e.target;
        out.push({
          id: "commission_deliver:" + e.id, kind: "commission_deliver",
          dur: 0.25,
          ev: completes ? Number(e.rewardCredits || 0) : held,
          label: `依頼納品 ${e.label}`,
          reason: completes ? "納品で依頼達成・報酬確定" : "手持ち分だけ先に納める",
          act: () => c.deliver(e.id)
        });
      }
      const active = board?.active || [];
      if (active.length < 3) {
        for (const o of board?.offers || []) {
          if (o.kind === "pet" && o.counterKey === "petTame" &&
              !ownsPet && classId !== "trainer") continue;
          if (o.kind === "pet" && o.counterKey === "petLevel" &&
              !ownsPet) continue;
          const perUnit = Number(o.rewardCredits || 0) /
            Math.max(1, Number(o.target || 1));
          out.push({
            id: "commission_accept:" + o.id, kind: "commission_accept",
            dur: 0.25,
            ev: Math.min(420, 60 + perUnit * 0.6),
            label: `依頼受注 ${o.label}`,
            reason: o.kind === "delivery"
              ? "納品系。素材が集まれば報酬"
              : `${o.kind}系。通常プレイで進む依頼`,
            act: () => c.acceptOffer(o.id)
          });
        }
      }
      // 欠片交換: 設計図1枚と交換 (未所持レシピが開く)。
      const fragCost = Number(c.FRAGMENT_EXCHANGE_COST || 0);
      if (fragCost > 0 &&
          Number(g.save.blueprintFragments || 0) >= fragCost &&
          typeof c.exchangeFragments === "function") {
        out.push({
          id: "commission_exchange", kind: "commission_exchange",
          dur: 0.25, ev: 330, label: "設計図の欠片を交換",
          reason: `欠片${fragCost}個で未所持の設計図が開く`,
          act: () => c.exchangeFragments()
        });
      }
      // 更新: 受注枠が満杯で、提示が全部「今進められない」時だけ
      // 最も割の悪い提示を更新する (無限更新ループ防止)。
      const offers = board?.offers || [];
      if (active.length >= 3 && offers.length &&
          typeof c.rerollOffer === "function" &&
          offers.every(o => o.kind === "delivery" &&
            Number(b.materialCount?.(o.materialName) || 0) <= 0)) {
        const worst = [...offers].sort((x, y) =>
          Number(x.rewardCredits || 0) - Number(y.rewardCredits || 0))[0];
        out.push({
          id: "commission_reroll:" + worst.id, kind: "commission_reroll",
          dur: 0.25, ev: 90, label: `依頼を更新 ${worst.label}`,
          reason: "受注枠満杯で提示が全部進められない",
          act: () => c.rerollOffer(worst.id)
        });
      }
      // 放棄: 期限切れ間近で進捗0の依頼だけ (枠を空ける)。
      // acceptedDay は日 index。DEADLINE_DAYS-1 日以上経過が条件。
      const deadline = Number(c.DEADLINE_DAYS || 0);
      if (deadline > 0 && typeof c.abandonActive === "function") {
        for (const e of active) {
          if (Number(e.progress || 0) > 0) continue;
          const dayIndex = Number(GD()?.calendar?.()?.dayIndex ?? day);
          if (dayIndex - Number(e.acceptedDay || 0) < deadline - 1) continue;
          out.push({
            id: "commission_abandon:" + e.id, kind: "commission_abandon",
            dur: 0.25, ev: 110, label: `依頼を放棄 ${e.label}`,
            reason: "期限間近で進捗0。受注枠を空ける",
            act: () => c.abandonActive(e.id)
          });
        }
      }
    }
    // 庭: 収穫できる畑 / 水やり。
    if (gd?.ensureBase) {
      const base = gd.ensureBase();
      for (const obj of base?.objects || []) {
        if (obj?.type !== "field" || !obj.crop) continue;
        const prog = gd.fieldProgress?.(obj, base);
        if (prog?.ready && !prog?.wilted) {
          out.push({
            id: `garden_harvest:${obj.x},${obj.y}`, kind: "garden_harvest",
            dur: 0.5, ev: 100, label: `収穫 (${obj.x},${obj.y})`,
            act: () => gd.harvest(obj.x, obj.y)
          });
        }
      }
    }
    // 庭: 水やり (作物がある畑)。
    if (gd?.waterAll && gd?.ensureBase) {
      const base = gd.ensureBase();
      const thirsty = (base?.objects || []).some(o => {
        if (o?.type !== "field" || !o.crop) return false;
        const prog = gd.fieldProgress?.(o, base);
        return prog && !prog.ready && !prog.wateredToday;
      });
      if (thirsty) {
        out.push({
          id: "garden_water", kind: "garden_water", dur: 0.5, ev: 60,
          label: "畑に水やり", act: () => gd.waterAll()
        });
      }
    }
    // 設計図・研究: 研究所を建てても候補が無いと研究未解放280件が
    // 永久に開かない (実測)。設計図使用→研究の順に実API候補を出す。
    const expansion = root.EFRContentExpansion;
    // 解放済み設計図は使っても消費されず false が返る。先頭の
    // 設計図が解放済みだと同じ候補を繰り返し選んで手が止まる
    // (2026-12-24実測: ビービーがツヴァイヘンダー設計図を7回使用)。
    // 未解放の設計図だけを候補にする。
    const bpAvailable = g.save.research?.available || {};
    // 目的連鎖の設計図段が対象とするレシピの設計図を優先する。
    // 先頭の別設計図を候補にすると目的ブーストも門も乗らず、
    // 対象設計図を持っているのに探索へ行き続けた
    // (2026-12-24実測: ビービーの医療用白衣設計図)。
    const bpTargetNames = purposeState().chains
      .map(c => c.currentStep)
      .filter(s => s?.key === "blueprint" && s.recipeName)
      .map(s => s.recipeName);
    const bpUsable = item => item?.kind === "blueprint" &&
      !bpAvailable[item.recipeId] && !unlocked[item.recipeId];
    let bpIndex = (g.save.stash || []).findIndex(item =>
      bpUsable(item) && bpTargetNames.some(name =>
        (item.name || "").includes(name) ||
        item.recipeId === "recipe." + name));
    if (bpIndex < 0) {
      bpIndex = (g.save.stash || []).findIndex(bpUsable);
    }
    if (bpIndex >= 0 && typeof expansion?.useBlueprint === "function") {
      out.push({
        id: "blueprint:" + bpIndex, kind: "blueprint", dur: 0.25,
        blueprintName: g.save.stash[bpIndex].name || "",
        ev: 350, label: `設計図を使う ${(g.save.stash[bpIndex].name || "")}`,
        act: () => expansion.useBlueprint(bpIndex)
      });
    }
    if (typeof expansion?.research === "function"
        && Number(b.facilityLevel?.("research") || 0) >= 1) {
      const available = g.save.research?.available || {};
      const unlockChain = purposeState().chains
        .find(c => c.id === "unlock-recipe");
      const researchTarget = unlockChain?.steps
        .find(x => x.key === "research")?.recipeName;
      const eligible = [];
      for (const r of recipes) {
        if (!r?.name || r.researchable === false) continue;
        if (!available[r.id] || unlocked[r.id]) continue;
        if (Number(b.facilityLevel?.("research") || 0)
            < Number(r.level || 1)) continue;
        if (Number(b.facilityLevel?.(r.facility) ?? 0)
            < Number(r.level || 1)) continue;
        if (!Object.entries(r.cost || {}).every(([name, count]) =>
            Number(b.materialCount?.(name) || 0) >= count)) continue;
        if (eatsGoalMaterials(r.cost)) continue;
        let researchPartnerGap = 0, researchOwnGap = 0;
        try {
          const made = r.make();
          researchOwnGap = equipGapFor(made, persona(),
            g.save.equipment || {});
          const partnerForResearch = partnerState();
          if (partnerForResearch) {
            researchPartnerGap = equipGapFor(made, partnerPersona(),
              partnerForResearch.equipment);
          }
        } catch { researchPartnerGap = 0; researchOwnGap = 0; }
        eligible.push({ r, researchPartnerGap, researchOwnGap,
          rank: (r.name === researchTarget ? 10000 : 0) +
            Math.max(researchPartnerGap, researchOwnGap) });
      }
      eligible.sort((a, b2) => b2.rank - a.rank);
      const pickedResearch = eligible[0];
      if (pickedResearch) {
        const { r, researchPartnerGap, researchOwnGap } = pickedResearch;
        const researchEv = Math.max(researchPartnerGap, researchOwnGap) > 0
          ? 380 + Math.round(180 * (unlockChain?.value || 0)) : 380;
        out.push({
          id: "research:" + r.name, kind: "research", dur: 1,
          ev: researchEv,
          label: `研究 ${r.name}`,
          ...(researchPartnerGap > 0
            ? { reason: "相手の装備更新になるレシピを開く" }
            : researchOwnGap > 0
              ? { reason: "自分の装備更新になるレシピを開く" } : {}),
          act: () => expansion.research(r.name)
        });
      }
    }
    // 博物館展示: 倉庫の未展示品を寄贈する (大目的の末端)。
    if (root.EFRMuseum && !g.save.raidActive) {
      // 目的・目標で要る分は展示で食わない。余剰か、素材でない
      // 品だけを寄贈する。
      const reserve = purposeReserveMaterials();
      const unshown = root.EFRMuseum.unexhibitedInStash(g.save)
        .filter(it => {
          const held = (g.save.stash || [])
            .filter(x => x?.name === it.name)
            .reduce((sum, x) => sum + Number(x.amount || 1), 0);
          // 今使える唯一の装備更新品は寄贈しない (2026-12-25実測:
          // 作ったナイフを装備前に展示し、鉄くずを買い直して作り直す
          // 輪になった。余剰があれば寄贈してよい)。
          // 空腹・水分不足の間に効く飲食も寄贈しない (2026-12-25実測:
          // 買った携帯飲料水・スープを飲む前に展示し買い直した)。
          const pMus = g.player || {};
          if (Number(it.foodRestore) > 0 &&
              Number(pMus.food ?? 100) < 60) return false;
          if (Number(it.waterRestore) > 0 &&
              Number(pMus.water ?? 100) < 60) return false;
          if (held <= 1) {
            const slot = equipSlotOf(it);
            const eq = g.save.equipment || {};
            if (slot === "weapon" &&
                weaponScore(it) > Math.min(
                  eq.weapon1 ? weaponScore(eq.weapon1) : 0,
                  eq.weapon2 ? weaponScore(eq.weapon2) : 0)) return false;
            if (window.EFRSpecTables.ARMOR_SLOTS.includes(slot) &&
                armorScore(it) >
                  (eq[slot] ? armorScore(eq[slot]) : 0)) return false;
          }
          const need = Number(reserve[it.name] || 0) +
            Number(goal().cost?.[it.name] || 0);
          if (!need) return true;
          return held > need;
        });
      // 星に近い品から寄贈する (連鎖の段と候補のずれ防止)。
      unshown.sort((a, b2) =>
        Number(root.EFRMuseum.neededForNext?.(g.save, a.name) ?? 99) -
        Number(root.EFRMuseum.neededForNext?.(g.save, b2.name) ?? 99));
      if (unshown.length) {
        const name = unshown[0].name;
        out.push({
          id: "museum_exhibit:" + name, kind: "museum_exhibit",
          dur: 0.25, ev: 520,
          label: `博物館に展示 ${name}`,
          reason: "博物館を完成させるため",
          act: () => root.EFRMuseum.exhibit(name)
        });
      }
    }
    // 探索: 自分のセーブで出撃する (探索中は候補にしない)。
    if (!g.save.raidActive && !explorePending && typeof g.start === "function") {
      out.push({
        id: "explore_start", kind: "explore_start", dur: 2,
        ev: 300 + ((Object.keys(goal().missing).length ||
          Object.keys(purposeMissingMaterials()).length) ? 150 : 0),
        label: "探索へ出撃",
        act: () => { stExplorations++; explorePending = true;
          // game.js start() は描画のため30ms遅延する。同期run()では
          // タイマーが発火せず探索に入れないまま待つを焼き続けた
          // (2026-12-24実測: 300手中288手wait)。自律側は同期開始する。
          if (typeof window !== "undefined") {
            window.__efrStartDeferred = true;
          }
          g.start();
          if (g.save?.raidActive) explorePending = false;
          else setTimeout(() => { explorePending = false; }, 3000);
          return true; }
      });
    }
    // 戦利品の仕分け: 脱出後にバッグへ残った回収品を倉庫へ入れる
    // (プレイヤーが自分で仕分ける形。市場には出さない)。
    // 持込品 (回復・MP・弾薬) は仕分け対象から外す。外さないと
    // 持込→仕分け(強制優先)→持込の往復で探索へ出られなくなる
    // (2026-12-24実測: ビービー仕分け718・持込344・探索7で停滞)。
    const loot = g.player?.loot || [];
    const stashable = loot.filter(it =>
      it?.kind !== "heal" && it?.kind !== "mpRestore" &&
      it?.kind !== "ammo");
    if (!g.save.raidActive && stashable.length && b.addStashItem
        && (!b.canAddStashItems || b.canAddStashItems([stashable[0]]))) {
      out.push({
        id: "loot_stash", kind: "loot_stash", dur: 0.25,
        ev: 1000 + stashable.length * 20,
        label: `戦利品を倉庫へ仕分け (${stashable.length}点)`,
        act: () => {
          let moved = 0;
          for (const item of stashable) {
            // 倉庫満杯で入らない品はバッグに残す (先に外すと消える)。
            if (!b.addStashItem(item)) break;
            const at = loot.indexOf(item);
            if (at >= 0) loot.splice(at, 1);
            moved++;
          }
          return moved > 0;
        }
      });
    }
    // 共有倉庫: 相手の不足素材・相手の装備更新になる品を入れ、
    // 自分の不足・装備更新になる品を取り出す。crafted品も渡せるが
    // crafted印は保持され市場出品はできない (全員共通ルール)。
    if (!g.save.raidActive && !sharedBusy &&
        !ensureState()?.sharedPending) {
      const partner = partnerState();
      const ownGoal = goal();
      const purposeMissing = purposeMissingMaterials();
      const shared = readShared();
      // 既に共有倉庫にある分は相手不足から引く。引かないと相手が
      // 取り出すまで同じ素材を入れ続け、木材x2を5回入れた実測が
      // あった (2026-12-24、相手不足は2)。
      const sharedByName = {};
      for (const entry of shared.entries) {
        const name = entry.item?.name;
        if (name) sharedByName[name] = (sharedByName[name] || 0) +
          Number(entry.item.amount || 1);
      }
      // 取り出す: 武器なし時の共有武器 (生存) > 自分の目標/目的不足
      // > 装備更新 > 回復不足。生存印が無いと準備門の対象外で、
      // 共有倉庫に武器があっても武器なし出撃が勝ち得た (2026-12-25)。
      const ownWeaponless = !g.save.equipment?.weapon1 &&
        !g.save.equipment?.weapon2;
      const partnerWeaponless = !!partner &&
        !partner.equipment?.weapon1 && !partner.equipment?.weapon2;
      let bestTake = null;
      for (const entry of shared.entries) {
        const item = entry.item;
        if (!item) continue;
        // 倉庫満杯で入らない品は候補にしない。候補だけ出て
        // takeShared が失敗し続け、生存印で最優先のまま
        // shared_take を焼き続けた (2026-12-25実測: stash120件で
        // ナイフ取り出しが数百手ループ)。
        if (b.canAddStashItems && !b.canAddStashItems([item])) continue;
        let ev = 0, why = null, survivalTake = false;
        if (ownWeaponless && equipSlotOf(item) === "weapon") {
          ev = 700; why = "武器が無い。共有倉庫の武器を取り出す";
          survivalTake = true;
        }
        const museumTake = root.EFRMuseum &&
          entry.from !== persona().id &&
          root.EFRMuseum.categoryOf(item.name) &&
          !root.EFRMuseum.isMaxed(g.save, item.name) &&
          !(g.save.stash || []).some(it => it?.name === item.name);
        if (survivalTake) {
          // 生存武器が最優先 (博物館・不足素材より先)
        } else if (museumTake) {
          ev = 660; why = "博物館の未展示品";
        } else if (ownGoal.missing[item.name] || purposeMissing[item.name]) {
          ev = 680; why = ownGoal.missing[item.name]
            ? `目標「${ownGoal.label}」の不足資材`
            : "目的連鎖の不足資材";
        } else {
          const gap = equipGapFor(item, persona(), g.save.equipment || {});
          if (gap > 0) {
            ev = 580 + Math.min(160, gap);
            why = "自分の装備が上がる";
          } else if ((item.kind === "heal" || item.kind === "mpRestore") &&
              !(g.save.stash || []).some(it => it?.kind === item.kind)) {
            ev = 360; why = "回復手段が無い";
          }
        }
        if (!ev) continue;
        // 自分が入れた品は、相手が要る間は取り戻さない
        // (不足素材だけでなく相手の装備更新になる間も。実走で
        // 斧装備で自分の差が開き、入れた直後に取り戻す輪が出た)。
        if (entry.from === persona().id && partner &&
            !(ownWeaponless && !partnerWeaponless &&
              equipSlotOf(item) === "weapon") &&
            (partner.missing[item.name] ||
             partner.purposeMissing?.[item.name] ||
             (root.EFRMuseum &&
              Number(partner.museumCounts?.[item.name] || 0) <
                root.EFRMuseum.totalNeeded(item.name)) ||
             equipGapFor(item, partnerPersona(), partner.equipment) > 0)) {
          continue;
        }
        if (!bestTake || ev > bestTake.ev) {
          bestTake = { entry, ev, why, survival: survivalTake };
        }
      }
      if (bestTake) {
        const { entry, ev, why } = bestTake;
        out.push({
          id: "shared_take:" + entry.uid, kind: "shared_take", dur: 0.25,
          ev, ...(bestTake.survival ? { survival: true } : {}),
          label: `共有倉庫から取り出す ${entry.item.name}`,
          reason: why + ` (${entry.from}が入れた品)`,
          act: () => sharedAct(() => takeShared(entry.uid))
        });
      }
      // 入れる: 相手の不足素材 (自分の目標分を残した余剰) /
      // 相手の装備更新になる品 (自分の更新にならないもの) /
      // 相手に無い回復の余剰。
      let bestPut = null;
      (g.save.stash || []).forEach((item, index) => {
        if (!item || item.kind === "pet" || item.sellProtected ||
            item.kind === "blueprint" || item._sharedTx) return;
        let ev = 0, why = null, amount = Number(item.amount || 1);
        const partnerNeed = Math.max(0,
          Number(partner?.missing?.[item.name] || 0) +
          Number(partner?.purposeMissing?.[item.name] || 0) -
          Number(sharedByName[item.name] || 0));
        if (partner && partnerNeed > 0) {
          // 自分の目標・目的で要る分は残し、余剰だけ渡す。
          // クラフト段の確保分も残す (渡すと集め直しになる)。
          const ownNeed = Number(ownGoal.cost?.[item.name] || 0) +
            Number(purposeReserveMaterials()[item.name] || 0);
          const heldTotal = (g.save.stash || [])
            .filter(it => it?.name === item.name)
            .reduce((sum, it) => sum + Number(it.amount || 1), 0);
          const surplus = heldTotal - ownNeed;
          if (surplus > 0) {
            amount = Math.min(Number(item.amount || 1), surplus,
              partnerNeed);
            ev = 620;
            why = partner.missing[item.name]
              ? `${partner.name}の目標「${partner.goalLabel}」の不足資材`
              : `${partner.name}の目的連鎖の不足資材`;
          }
        }
        if (!ev && partner) {
          const partnerGap = equipGapFor(item, partnerPersona(),
            partner.equipment);
          const ownGap = equipGapFor(item, persona(),
            g.save.equipment || {});
          // 相手が武器なしで自分は武器ありなら、自分の2枠目が空で
          // ownGap>0 でも渡す (武器なし側の受け皿、2026-12-25)。
          const partnerWeaponlessPut = partnerWeaponless &&
            equipSlotOf(item) === "weapon" && !ownWeaponless;
          if (partnerGap > 0 && (ownGap <= 0 || partnerWeaponlessPut)) {
            ev = partnerWeaponlessPut ? 700
              : 600 + Math.min(160, partnerGap);
            why = partnerWeaponlessPut
              ? `${partner.name}が武器なし。共有倉庫へ入れる`
              : `${partner.name}の装備が上がる`;
            amount = 1;
          }
        }
        // 自分の確保分 (研究・施設強化等の素材) を残した余剰だけ
        // 相手の博物館へ渡す。確保分を数えずに渡すと、自分の不足で
        // 取り戻して入れ直す輪になった (2026-12-24実測: ボルト)。
        const museumHeld = (g.save.stash || [])
          .filter(it => it?.name === item.name)
          .reduce((sum, it) => sum + Number(it.amount || 1), 0);
        const museumOwnNeed =
          Number(purposeReserveMaterials()[item.name] || 0) +
          Number(ownGoal.cost?.[item.name] || 0);
        if (!ev && partner && root.EFRMuseum &&
            root.EFRMuseum.categoryOf(item.name) &&
            Number(partner.museumCounts?.[item.name] || 0) <
              root.EFRMuseum.totalNeeded(item.name) &&
            !sharedByName[item.name] &&
            museumHeld > museumOwnNeed &&
            (root.EFRMuseum.isMaxed(g.save, item.name) ||
             museumHeld > museumOwnNeed + 1)) {
          ev = 610;
          why = `${partner.name}の博物館の未展示品`;
          amount = 1;
        }
        if (!ev && partner &&
            (item.kind === "heal" || item.kind === "mpRestore")) {
          const ownCount = (g.save.stash || [])
            .filter(it => it?.kind === item.kind)
            .reduce((sum, it) => sum + Number(it.amount || 1), 0);
          const partnerHas = partner.stash
            .some(it => it?.kind === item.kind);
          if (ownCount > 2 && !partnerHas) {
            ev = 380; why = `${partner.name}に回復手段が無い`;
            amount = 1;
          }
        }
        if (ev && (!bestPut || ev > bestPut.ev)) {
          bestPut = { item, index, ev, why, amount };
        }
      });
      if (bestPut && shared.entries.length < SHARED_STORAGE_CAP) {
        const { item, index, ev, why, amount } = bestPut;
        out.push({
          id: `shared_put:${index}:${item.name}`,
          kind: "shared_put", dur: 0.25, ev,
          label: `共有倉庫へ入れる ${item.name}` +
            (amount > 1 ? ` x${amount}` : ""),
          reason: why + "。相手が取り出せる形にする",
          act: () => sharedAct(() => putSharedFromStash(index, amount))
        });
      }
    }
    // ショップ・市場で自分で判断して買う。買った素材で自分用に
    // クラフトしてよい (完成品はcrafted印で市場に出せない)。
    {
      const st = ensureState();
      const missing = { ...scaffoldGoal().missing,
        ...(partnerState()?.missing || {}), ...goal().missing,
        ...purposeMissingMaterials() };
      const healHeld = (g.save.stash || []).some(it =>
        it?.kind === "heal" || it?.kind === "mpRestore");
      // 装備枠が空の時 equippedWeapon は素手 (damage10) を返す
      // (game.js)。枠の実物がある時だけ数えないと、武器なしでも
      // bestWeaponDamage=10 になり、生存購入 (武器/素材の
      // survival底上げ) が一度も発火しない (2026-12-25実測:
      // ビービー素材ゼロ・武器なし・現金134,391で探索ev671が勝ち
      // 武器なし再出撃。候補があっても survival 印が付かず
      // 生存準備の門の対象外だった)。
      const eqBuy = g.save.equipment || {};
      const bestWeaponDamage = Math.max(0,
        ...[1, 2].map(s => eqBuy["weapon" + s]
          ? Number(g.equippedWeapon?.(s)?.damage || 0) : 0));
      const utility = item => {
        if (!item) return null;
        if (missing[item.name]) {
          // 武器なし時の武器素材・武器そのものの購入は生存準備でも
          // ある。不足品判定が先に当たると生存印が落ち、準備門の
          // 対象外になって武器なし出撃が通る (2026-12-25不発火の
          // 候補。博物館の不足品名と店の武器名が一致する等)。
          const survMat = bestWeaponDamage <= 0 &&
            (item.name === "鉄くず" || item.name === "木材");
          const survWeapon = bestWeaponDamage <= 0 &&
            (item.kind === "weapon" || item.kind === "staff") &&
            Number(item.damage || 0) > 0;
          const survival = survMat || survWeapon;
          return { ev: survWeapon ? 580 : survMat ? 540 : 520,
            why: survWeapon ? "武器が無い。買ってから出撃する"
              : "目的連鎖の不足資材",
            ...(survival ? { survival: true } : {}) };
        }
        // 木材不足+斧なし: 斧を買えば伐採で木材が繰り返し回る。
        // 木材そのものの購入 (ev520) と競合させ、価格で割る。
        if (missing["木材"] && !hasAxe() && isAxeItem(item)) {
          return { ev: bestWeaponDamage <= 0 ? 580 : 540,
            why: "木材不足で斧が無い。伐採手段を買う",
            ...(bestWeaponDamage <= 0 ? { survival: true } : {}) };
        }
        if (item.kind === "blueprint") {
          // 解放済み・研究済み・同じ設計図を所持中なら買わない
          // (2026-12-24実測: 解放済みツヴァイヘンダー設計図を
          //  市場で買い直し、使用失敗を繰り返した)。
          const avail = g.save.research?.available || {};
          if (avail[item.recipeId] || unlocked[item.recipeId]) return null;
          if ((g.save.stash || []).some(it =>
              it?.kind === "blueprint" &&
              it.recipeId === item.recipeId)) return null;
          return { ev: 430, why: "研究できるレシピを開く設計図" };
        }
        // 空腹・水分不足で倉庫に効く品が無ければ、店の携帯食糧・
        // 携帯飲料水を買う (2026-12-25実測: food0/water0・装備空の
        // まま出撃ev588が勝ち、死亡→即出撃を繰り返した。食料購入は
        // 候補化されておらず、拠点消耗品ev200も探索に負けていた)。
        const pSurv = g.player || {};
        const foodNow = Number(pSurv.food ?? 100);
        const waterNow = Number(pSurv.water ?? 100);
        const stashHas = key => (g.save.stash || [])
          .some(it => Number(it?.[key]) > 0);
        if (Number(item.foodRestore) > 0 && foodNow < 60 &&
            !stashHas("foodRestore")) {
          return { ev: 560, why: "空腹で倉庫に食料が無い", survival: true };
        }
        if (Number(item.waterRestore) > 0 && waterNow < 60 &&
            !stashHas("waterRestore")) {
          return { ev: 560, why: "水分不足で倉庫に飲料が無い", survival: true };
        }
        if ((item.kind === "heal" || item.kind === "mpRestore") && !healHeld) {
          return { ev: 300, why: "回復手段が無い" };
        }
        // 弾切れ銃だけ装備している時は対応弾の購入も生存準備
        // (銃を買った直後は弾0で、弾候補が無いと撃てないまま
        //  出撃する形になる)。
        if (item.kind === "ammo" && item.ammoType) {
          const dryGun = [1, 2].some(s => {
            const raw = eqBuy["weapon" + s];
            return raw?.kind === "firearm" &&
              raw.ammoType === item.ammoType &&
              Number(raw.ammo || 0) <= 0 &&
              !(g.save.stash || []).some(it =>
                it?.kind === "ammo" && it.ammoType === item.ammoType &&
                Number(it.amount || 0) > 0);
          });
          if (dryGun) {
            return { ev: 560, why: "弾が無い。買ってから出撃する",
              survival: true };
          }
        }
        // 武器なし時の武器購入は生存準備として底上げし、資金不足でも
        // 資金作り候補が出る ev 域にする (ev320台だと fundingNeeded の
        // 閾値430に届かず、買えないまま候補ごと消えた。2026-12-25)。
        // 市場・武具屋の武器プールは kind weapon と firearm の
        // 両方 (efr_market buildPools)。firearm を外すと銃だけが
        // 並んだ日に武器購入候補がゼロになる (2026-12-25切り分け)。
        if ((item.kind === "weapon" || item.kind === "firearm") &&
            Number(item.damage || 0) > bestWeaponDamage) {
          const ranged = Number(item.range || 0) >= 80;
          const fit = persona().preferRanged === ranged ? 60 : 0;
          const base = 320 + (Number(item.damage) - bestWeaponDamage) * 8 + fit;
          return { ev: bestWeaponDamage <= 0 ? Math.max(580, base) : base,
            why: bestWeaponDamage <= 0
              ? "武器が無い。買ってから出撃する"
              : `今の武器より強い (${persona().style})`,
            survival: bestWeaponDamage <= 0 };
        }
        if ((item.kind === "staff" || item.magicStaff) &&
            (persona().preferRanged || bestWeaponDamage <= 0)) {
          return { ev: bestWeaponDamage <= 0 ? 580 : 340,
            why: bestWeaponDamage <= 0
              ? "武器が無い。買ってから出撃する" : "魔法使い寄りの武器",
            survival: bestWeaponDamage <= 0 };
        }
        // 素材ゼロで武器が作れない時は、武器クラフト素材そのものの
        // 購入も受け皿にする (鉄くず2でナイフ、木材2で棍棒。
        // 木材need=1だと1個買った時点で候補が消え、武器が作れない
        // まま候補ゼロに戻る。所持が足りる分は買わない)。
        if (bestWeaponDamage <= 0 &&
            (item.name === "鉄くず" || item.name === "木材")) {
          const need = 2;
          const heldMat = Number(b.materialCount?.(item.name) || 0);
          if (heldMat < need) {
            return { ev: 540,
              why: `武器が無い。${item.name}を買って武器を作る`,
              survival: true };
          }
        }
        return null;
      };
      const buys = [];
      let fundingNeeded = false;
      let fundingSurvival = false;
      for (const p of b.shopProducts?.() || []) {
        if (!p || p.placeholder || Number(p.price || 0) <= 0) continue;
        if (p.stock != null && p.stock <= 0) continue;
        if (Number(p.corePrice || 0) > 0) continue;
        if (p.materialCost && eatsGoalMaterials(p.materialCost)) continue;
        const u = utility(p.item);
        if (!u) continue;
        // 倉庫満杯で入らない品は買わない。候補だけ出て購入が
        // 失敗し続け最優先のまま焼き続けた (2026-12-25実測:
        // stash120件で麻縄の市場購入が数百手ループ)。
        if (b.canAddStashItems && !b.canAddStashItems([p.item])) continue;
        if (cash < p.price) {
          if (u.ev >= 430) fundingNeeded = true;
          if (u.survival) fundingSurvival = true;
          continue;
        }
        buys.push({ id: "shop_buy:" + p.id, kind: "shop_buy", dur: 0.25,
          ev: u.ev - p.price * 0.05,
          label: `ショップで買う ${p.name} (${p.price})`,
          buyReason: u.why, buyPrice: p.price, buyName: p.item.name,
          buyKind: p.item.kind, survival: !!u.survival,
          act: () => {
            const r = b.purchaseShopProduct(p.id);
            if (r?.success) {
              st.purchased[p.item.name] =
                (st.purchased[p.item.name] || 0) + (p.item.amount || 1);
            }
            return !!r?.success;
          } });
      }
      for (const l of m?.npcListings?.(day) || []) {
        if (!l || l.bought) continue;
        const u = utility(l.item);
        if (!u) continue;
        if (b.canAddStashItems && !b.canAddStashItems([l.item])) continue;
        if (cash < l.price) {
          if (u.ev >= 430) fundingNeeded = true;
          if (u.survival) fundingSurvival = true;
          continue;
        }
        buys.push({ id: "market_buy:" + l.id, kind: "market_buy", dur: 0.25,
          ev: u.ev - l.price * 0.05,
          label: `市場で買う ${l.item.name} (${l.price})`,
          buyReason: u.why, buyPrice: l.price, buyName: l.item.name,
          buyKind: l.item.kind, survival: !!u.survival,
          act: () => {
            const ok = m.buyNpcListing(l.id);
            if (ok) {
              st.purchased[l.item.name] =
                (st.purchased[l.item.name] || 0) + (l.item.amount || 1);
            }
            return ok;
          } });
      }
      buys.sort((a, b2) => b2.ev - a.ev);
      const topBuys = buys.slice(0, 3);
      // 目的連鎖の今の一手に当たる購入は、上位3件から
      // 押し出されても候補に残す (不足素材・対象設計図)。
      // 1件だけ残すと、別の目的購入 (装備素材等) が先に当たった時に
      // 本命の不足素材 (2026-12-25実測: 工房の革) が候補から消えた。
      for (const purposeBuy of buys.filter(cand =>
          purposeBoostFor(cand))) {
        if (!topBuys.includes(purposeBuy)) topBuys.push(purposeBuy);
      }
      // 生存準備の購入 (食料・飲料・武器なし時の武器) も落とさない。
      const survivalBuy = buys.find(cand => cand.survival);
      if (survivalBuy && !topBuys.includes(survivalBuy)) {
        topBuys.push(survivalBuy);
      }
      out.push(...topBuys);
      // 買う資金作り: 余剰品をショップへ売る。
      // 目標資材・装備・回復は売らない (購入品も売ってよい)。
      // 目的の設計図・不足素材が所持金不足で買えない時も出す
      // (2026-12-24実測: cash791・設計図897で候補も資金作りも無し)。
      if ((cash < 500 || fundingNeeded) && b.sellStashItem) {
        // 目的の確保分は売らない。不足品そのものだけでなく、その材料
        // (銅板不足→銅鉱石2) も確保分に入っているのに、資金作りが
        // 持ち帰った銅鉱石を24で売り、プラスチック・ケーブルは
        // 売って買い直す輪になった (2026-12-25実測)。確保分を超えた
        // 余剰だけ売る。
        const reserveSell = purposeReserveMaterials();
        const heldSell = {};
        for (const it of g.save.stash || []) {
          if (it?.name) heldSell[it.name] =
            (heldSell[it.name] || 0) + Number(it.amount || 1);
        }
        const sellable = (g.save.stash || [])
          .map((item, index) => ({ item, index,
            price: Number(b.itemSellPrice?.(item) || 0) }))
          .filter(({ item, price }) => price > 0 && item &&
            !missing[item.name] && !item.sellProtected &&
            (heldSell[item.name] || 0) >
              Number(reserveSell[item.name] || 0) &&
            !window.EFRSpecTables.SHOP_SELL_PROTECTED_KINDS.includes(item.kind))
          .sort((a, b2) => b2.price - a.price)[0];
        if (sellable) {
          // 生存購入の資金が足りない時の資金作りも生存準備として
          // 門に入れる (印が無いと探索evに負けて武器なし出撃が通る。
          // 2026-12-25みき現金64の経路)。
          out.push({ id: "shop_sell:" + sellable.index, kind: "shop_sell",
            dur: 0.25, ev: Math.min(600, 220 + sellable.price * 0.05),
            ...(fundingSurvival ? { survival: true } : {}),
            label: `ショップへ売る ${sellable.item.name} (${sellable.price})`,
            buyReason: fundingSurvival
              ? "武器/食料を買う資金作り" : "購入資金作り",
            buyPrice: sellable.price,
            buyName: sellable.item.name,
            act: () => b.sellStashItem(sellable.index) !== false });
        }
      }
      // 市場出品: 拾った品・購入品は出品可、クラフト品 (crafted印)
      // は全員共通ルールで構造的に出品不可 (listableStashItems が
      // 除外し listPlayerItem も弾く)。みき専用の禁止は 2026-12-24
      // きりあ指示で撤廃。相場価格で出品し、目標資材・回復・設計図・
      // 鍵・売却保護品は出さない。
      if (m?.listPlayerItem) {
        const listings = g.save.base?.market?.listings || [];
        const slots = Number(m.listingSlots?.() || 0);
        if (!slots || listings.length < slots) {
          const facilityMats = ["木材", "鉄くず", "石材", "ガラス", "革"];
          const eqNow = g.save.equipment || {};
          // listableStashItems 相当 (実物は _test 内のみ公開のため
          // 同条件をここで判定: pet/crafted/売却保護/価値0を除外)。
          const listable = (g.save.stash || [])
            .map((item, index) => ({ item, index }))
            .filter(({ item }) => item && typeof item === "object" &&
              item.kind !== "pet" && item.crafted !== true &&
              item.sellProtected !== true &&
              Number(b.itemBasicValue?.(item) ||
                b.itemSellPrice?.(item) || 0) > 0)
            .filter(({ item }) => item && item.crafted !== true &&
              !missing[item.name] && !item.sellProtected &&
              // 目的の確保分 (銅板の材料の銅鉱石等) は出品もしない。
              !purposeReserveMaterials()[item.name] &&
              !window.EFRSpecTables.MARKET_LISTING_EXCLUDED_KINDS.includes(item.kind) &&
              !(b.isCaseItem?.(item)))
            .filter(({ item, index }) => {
              if (item.kind === "material") {
                return !facilityMats.includes(item.name) &&
                  Number(item.amount || 1) >= 3;
              }
              if (window.EFRSpecTables.LEVELED_GEAR_KINDS.includes(item.kind) ||
                  item.magicStaff) {
                if (Number(item.rarity || 1) > 2) return false;
                const duplicate = (g.save.stash || []).some(
                  (other, i) => i !== index && other?.name === item.name);
                if (duplicate) return true;
                const slot = equipSlotOf(item);
                const equipped = slot === "weapon"
                  ? [eqNow.weapon1, eqNow.weapon2].filter(Boolean)
                  : slot ? [eqNow[slot]].filter(Boolean) : [];
                if (!equipped.length) return false;
                const scoreOf = slot === "weapon"
                  ? weaponScore : armorScore;
                return equipped.every(eq => scoreOf(item) < scoreOf(eq));
              }
              return Number(b.itemBasicValue?.(item) ||
                b.itemSellPrice?.(item) || 0) >= 150;
            })
            .map(entry => ({ ...entry,
              price: Math.max(1, Math.round(
                Number(m.referencePrice?.(entry.item, day) || 0) ||
                Number(b.itemSellPrice?.(entry.item) || 0) * 2)) }))
            .filter(entry => entry.price > 0)
            .sort((a, b2) => b2.price - a.price);
          const target = listable[0];
          if (target) {
            out.push({ id: "market_list:" + target.index,
              kind: "market_list", dur: 0.25,
              ev: Math.min(380, 100 + target.price * 0.25),
              label: `市場へ出品 ${target.item.name} (${target.price})`,
              reason: "拾った/購入した余剰品を相場で出品する。" +
                "クラフト品は出品不可ルールで対象外",
              act: () => m.listPlayerItem(target.index, target.price)
            });
          }
        }
        // 出品取消: 期限間近/相場より高過ぎて売れない出品を取り下げる。
        if (m.cancelListing) {
          const stale = listings.find(listing => {
            if (!listing?.item) return false;
            const expiresIn = Number(listing.expiresDay ?? 999) - day;
            const reference = Number(
              m.referencePrice?.(listing.item, day) || 0);
            return expiresIn <= 1 ||
              (reference > 0 && listing.price > reference * 1.6);
          });
          if (stale) {
            out.push({ id: "market_cancel:" + stale.id,
              kind: "market_cancel", dur: 0.25, ev: 150,
              label: `出品取消 ${stale.item.name}`,
              reason: "期限間近/相場より高過ぎる出品を取り下げる",
              act: () => m.cancelListing(stale.id)
            });
          }
        }
      }
    }
    // 施設: 建設・強化できるもの (素材が揃う時だけ候補にする)。
    // 辞書順の先頭で break すると目標外施設 (工房等) が目標施設を
    // 塞ぎ、拠点Lv不足で建てられない候補も出続けた (実測)。
    // 目標チェーン未完の間は目標施設だけを候補にし、unlock 未達は除く。
    if (b.facilities && b.materialCount) {
      const gl = goal();
      const baseLevel = Number(g.save.base?.level || 1);
      const purposeFacilityKeys = new Set(purposeState().chains
        .map(c => c.currentStep)
        .filter(s => s?.key === "facility")
        .map(s => s.facilityKey));
      const keys = Object.keys(b.facilities).sort((x, y) =>
        ((y === gl.key) - (x === gl.key)) ||
        (purposeFacilityKeys.has(y) - purposeFacilityKeys.has(x)));
      for (const key of keys) {
        const f = b.facilities[key];
        if (!f || f.always) continue;
        // 訓練場は目標チェーン完了後に建てる (訓練候補の前提)。
        if (key === "training" && gl.key !== "craft") continue;
        if (gl.key !== "craft" && key !== gl.key) continue;
        if (gl.key === "craft" && purposeFacilityKeys.size &&
            !purposeFacilityKeys.has(key)) continue;
        if (baseLevel < Number(f.unlock || 1)) continue;
        const built = b.isFacilityBuilt?.(key);
        const cost = built ? b.facilityCost?.(key) : b.facilityBuildCost?.(key);
        if (!cost || !Object.keys(cost).length) continue;
        if (!Object.entries(cost).every(([name, count]) =>
            Number(b.materialCount(name) || 0) >= count)) continue;
        const garden = GD()?.ensureBase?.();
        let spot = null;
        if (!built && garden) {
          outer: for (let y = 0; y < garden.height; y++) {
            for (let x = 0; x < garden.width; x++) {
              if (!garden.objects.some(o => o.x === x && o.y === y)) {
                spot = { x, y }; break outer;
              }
            }
          }
          if (!spot) continue;
        }
        out.push({
          id: "facility:" + key, kind: "facility", dur: 1,
          // 目的の施設段で素材が揃ったら、探索より先に進める。
          // ev150+目的ブーストだけでは探索300に負けていた。
          // 2026-12-25実測: 目標施設(研究所)の素材が揃ってreadyでも
          // ev400が博物館722・探索568・買い物に負け続け、steps22→45
          // の間ずっと建てずに探索と買い物を繰り返した。候補は素材が
          // 揃った時しか出ない終端段なので、博物館より上に置く。
          // 戦利品仕分け(1000+)だけは先に済ませてよい。
          ev: 760 + (gl.key === key ? 40 : 0) +
            (purposeFacilityKeys.has(key) ? 40 : 0),
          label: built ? `施設強化 ${f.name}` : `施設建設 ${f.name}`,
          act: () => built ? b.upgradeFacility(key)
            : b.buildFacility(key, spot.x, spot.y)
        });
        break; // 1手に1施設まで
      }
    }

    /* ---------- 装備変更・出撃準備 ----------
     * 倉庫の強い武器/杖/防具を装備し、回復・弾薬をバッグへ入れ、
     * クイック枠へ登録する。全部 decider が選べる候補で、理由付き。
     * ペット装備は trainer 職業ゲート (equipSlotOf が null を返す)。 */
    {
      const stash = g.save.stash || [];
      const eq = g.save.equipment || {};
      const classId = g.save.player?.classId;
      // バッグに入らない品は装備・持込候補にしない。候補だけ
      // 出て equipFromStash が失敗し続け最優先のまま焼き続けた
      // (2026-12-26実測: 装備マチェット407回ループ)。
      const canFitBag = item =>
        !g.backpackCanFit || g.backpackCanFit(item);
      // 木材不足で倉庫に斧があるのに装備枠に無い時は、強さ比較を
      // 待たず伐採用に装備する (斧は弱くても伐採手段として要る)。
      // 空き枠優先、無ければ弱い方の枠へ。
      let bootstrapEquipIndex = -1;
      if (goal().missing["木材"] && !equippedAxeSlot()) {
        bootstrapEquipIndex = stash.findIndex(it =>
          isAxeItem(it) && canFitBag(it));
        if (bootstrapEquipIndex >= 0) {
          const slot = !eq.weapon1 ? 1 : !eq.weapon2 ? 2
            : weaponScore(eq.weapon1) <= weaponScore(eq.weapon2) ? 1 : 2;
          out.push({
            id: `equip:weapon${slot}:${bootstrapEquipIndex}`,
            kind: "equip", dur: 0.25, ev: 580,
            label: `装備 ${stash[bootstrapEquipIndex].name} (武器${slot})`,
            reason: "木材不足。伐採できるよう斧を装備する",
            act: () => equipFromStash(bootstrapEquipIndex, "weapon" + slot)
          });
        }
      }
      // 武器: 両枠と比較し、弱い枠を置き換える候補を最大2件。
      const weaponCands = [];
      stash.forEach((item, index) => {
        if (equipSlotOf(item) !== "weapon") return;
        if (!canFitBag(item)) return;
        if (index === bootstrapEquipIndex) return; // 上で候補化済み
        const score = weaponScore(item);
        for (const slot of [1, 2]) {
          const cur = eq["weapon" + slot];
          // 木材不足の間、唯一の装備斧を強い武器で外す候補は出さない
          // (斧装備→仕分け→剣装備→仕分けの往復で手と反省だけが
          // 進んだ2026-12-24実測への対策)。
          if (goal().missing["木材"] && isAxeItem(cur) &&
              !isAxeItem(item) &&
              !isAxeItem(eq["weapon" + (slot === 1 ? 2 : 1)])) continue;
          const curScore = cur ? weaponScore(cur) : 0;
          if (score > curScore * 1.05 + 2) {
            weaponCands.push({ item, index, slot, score,
              gain: score - curScore });
          }
        }
      });
      weaponCands.sort((a, b2) => b2.gain - a.gain);
      const seenWeapon = new Set();
      for (const wc of weaponCands) {
        if (seenWeapon.has(wc.slot) || seenWeapon.size >= 2) continue;
        seenWeapon.add(wc.slot);
        out.push({
          id: `equip:weapon${wc.slot}:${wc.index}`, kind: "equip",
          dur: 0.25, ev: 260 + Math.min(240, wc.gain * 2),
          label: `装備 ${wc.item.name} (武器${wc.slot})`,
          reason: wc.item.magicStaff
            ? `${persona().style}。杖の方が今の武器より強い`
            : `今の武器${wc.slot}より強い (${persona().style})`,
          act: () => equipFromStash(wc.index, "weapon" + wc.slot)
        });
      }
      // 防具: 部位ごとに最強の置き換え1件ずつ。
      for (const slotName of ["head", "chest", "legs"]) {
        const curScore = eq[slotName] ? armorScore(eq[slotName]) : 0;
        let best = null;
        stash.forEach((item, index) => {
          if (equipSlotOf(item) !== slotName) return;
          if (!canFitBag(item)) return;
          const score = armorScore(item);
          if (score > curScore + 2 && (!best || score > best.score)) {
            best = { item, index, score };
          }
        });
        if (best) {
          out.push({
            id: `equip:${slotName}:${best.index}`, kind: "equip",
            dur: 0.25, ev: 240 + (best.score - curScore) * 4,
            label: `装備 ${best.item.name} (${slotName})`,
            reason: eq[slotName] ? "今の防具より軽減が高い" : "防具が空いている",
            act: () => equipFromStash(best.index, slotName)
          });
        }
      }
      // レリック: 空き枠なら装備。
      if (!eq.relic) {
        const idx = stash.findIndex(it =>
          equipSlotOf(it) === "relic" && canFitBag(it));
        if (idx >= 0) {
          out.push({
            id: "equip:relic:" + idx, kind: "equip", dur: 0.25, ev: 200,
            label: `装備 ${stash[idx].name} (レリック)`,
            reason: "レリック枠が空いている",
            act: () => equipFromStash(idx, "relic")
          });
        }
      }
      // 持込: バッグに回復が無ければ倉庫から、装備銃の弾が
      // バッグに無ければ対応弾を入れる。
      const loot = g.player?.loot || [];
      const bagHas = pred => loot.some(pred);
      if (!bagHas(it => it?.kind === "heal" || it?.kind === "mpRestore")) {
        const idx = stash.findIndex(it =>
          (it?.kind === "heal" || it?.kind === "mpRestore") &&
          canFitBag(it));
        if (idx >= 0) {
          out.push({
            id: "loadout_carry:heal:" + idx, kind: "loadout_carry",
            dur: 0.25, ev: 300,
            label: `持込 ${stash[idx].name}`,
            reason: "バッグに回復手段が無いまま出撃しない",
            act: () => carryFromStash(idx)
          });
        }
      }
      for (const slot of [1, 2]) {
        const w = eq["weapon" + slot];
        if (w?.kind !== "firearm" || !w.ammoType) continue;
        if (bagHas(it => it?.kind === "ammo" &&
            it.ammoType === w.ammoType)) continue;
        const idx = stash.findIndex(it => it?.kind === "ammo" &&
          it.ammoType === w.ammoType && canFitBag(it));
        if (idx >= 0) {
          out.push({
            id: "loadout_carry:ammo:" + idx, kind: "loadout_carry",
            dur: 0.25, ev: 290,
            label: `持込 ${stash[idx].name} (弾薬)`,
            reason: `${w.name} の予備弾がバッグに無い`,
            act: () => carryFromStash(idx)
          });
          break;
        }
      }
      // クイック枠: 回復を枠1、MP/食料を枠2へ (未登録・別品の時)。
      if (typeof g.registerQuickUseSlot === "function") {
        const slots = g.save.quickUseSlots || [null, null];
        const want = [
          loot.find(it => it?.kind === "heal"),
          loot.find(it => it?.kind === "mpRestore") ||
            loot.find(it => it?.kind === "heal")
        ];
        want.forEach((item, i) => {
          if (!item) return;
          if (slots[i]?.name === item.name &&
              slots[i]?.kind === item.kind) return;
          out.push({
            id: `quick_register:${i}:${item.name}`,
            kind: "quick_register", dur: 0.1, ev: 150,
            label: `クイック${i + 1}に ${item.name} を登録`,
            reason: "探索中にすぐ回復できるようにする",
            act: () => g.registerQuickUseSlot(i, item)
          });
        });
      }
      void classId;
    }
    /* ---------- 庭の拡張行動 ----------
     * 畑配置→種まき (肥料込み)、枯れ片付け、木/果樹の収穫、
     * ベッド配置→寝る、庭拡張。place/plantSeed 等の実APIのみ。
     * 種まきは selectSeed→selectFertilizer→plantSeed の順が実物の
     * 選択状態の作法。候補生成では選択状態を触らない。 */
    if (gd?.ensureBase) {
      const base = gd.ensureBase();
      const objects = base?.objects || [];
      const occupied = new Set(objects.map(o => o.x + "," + o.y));
      let emptyCell = null;
      if (Number.isFinite(base?.width) && Number.isFinite(base?.height)) {
        outer2: for (let y = 0; y < base.height; y++) {
          for (let x = 0; x < base.width; x++) {
            if (!occupied.has(x + "," + y)) {
              emptyCell = { x, y }; break outer2;
            }
          }
        }
      }
      const types = gd.TYPES || {};
      const canAfford = cost => Object.entries(cost || {}).every(
        ([name, n]) => Number(b.materialCount?.(name) || 0) >= n);
      const fields = objects.filter(o => o?.type === "field");
      const emptyFields = fields.filter(o => !o.crop);
      // 種まき: 空き畑 + 倉庫の種 (季節は selectSeed が判定するので
      // 候補では cropCatalog の seasons で粗く絞る)。
      const season = gd.calendar?.()?.season;
      const seedDefs = Object.values(gd.cropCatalog || {});
      let planted = false;
      for (const field of emptyFields) {
        if (planted) break;
        for (const def of seedDefs) {
          if (!def?.seedName) continue;
          if (season && Array.isArray(def.seasons) &&
              !def.seasons.includes(season)) continue;
          if (def.cashCrop && g.save.player?.classId !== "farmer") continue;
          if (Number(b.materialCount?.(def.seedName) || 0) < 1) continue;
          if (eatsGoalMaterials({ [def.seedName]: 1 })) continue;
          const fert = Number(b.materialCount?.("成長肥料") || 0) > 0 &&
              !eatsGoalMaterials({ "成長肥料": 1 })
            ? "growth"
            : Number(b.materialCount?.("品質肥料") || 0) > 0
              ? "quality" : "none";
          out.push({
            id: `garden_plant:${field.x},${field.y}:${def.seedName}`,
            kind: "garden_plant", dur: 0.5, ev: 210,
            label: `種まき ${def.label || def.seedName}` +
              (fert !== "none" ? " (肥料あり)" : ""),
            reason: "空き畑を遊ばせない。収穫が食料・収入になる",
            act: () => gd.selectSeed?.(def.seedName) &&
              gd.selectFertilizer?.(fert) !== false &&
              gd.plantSeed?.(field.x, field.y)
          });
          planted = true;
          break;
        }
      }
      // 畑配置: 空きマスがあり、畑が3未満で、種がある/作れる時。
      if (emptyCell && fields.length < 3 && types.field &&
          canAfford(types.field.cost) &&
          !eatsGoalMaterials(types.field.cost)) {
        out.push({
          id: `garden_place:field:${emptyCell.x},${emptyCell.y}`,
          kind: "garden_place", dur: 0.5, ev: 190,
          label: "畑を配置",
          reason: "栽培枠を増やして自給を広げる",
          act: () => gd.place?.("field", emptyCell.x, emptyCell.y)
        });
      }
      // ベッド配置: 寝るため。夜の回復手段。
      if (emptyCell && !objects.some(o => o?.type === "bed") &&
          types.bed && canAfford(types.bed.cost) &&
          !eatsGoalMaterials(types.bed.cost)) {
        out.push({
          id: `garden_place:bed:${emptyCell.x},${emptyCell.y}`,
          kind: "garden_place", dur: 0.5, ev: 170,
          label: "ベッドを配置",
          reason: "寝て朝まで回復できるようにする",
          act: () => gd.place?.("bed", emptyCell.x, emptyCell.y)
        });
      }
      // 木/果樹の配置: 苗がある時だけ (目標資材は食わない)。
      if (emptyCell) {
        for (const [type, def] of Object.entries(types)) {
          if (type !== "tree" && !def?.fruitTree) continue;
          if (!canAfford(def.cost)) continue;
          if (objects.some(o => o?.type === type ||
              (def.fruitTree && o?.type === "fruitTree" &&
               o.fruitTreeType === type.replace(/^fruit_/, "")))) continue;
          out.push({
            id: `garden_place:${type}:${emptyCell.x},${emptyCell.y}`,
            kind: "garden_place", dur: 0.5, ev: 160,
            label: `配置 ${def.name}`,
            reason: type === "tree"
              ? "育てば木材を収穫できる" : "果実が定期的に取れる",
            act: () => gd.place?.(type, emptyCell.x, emptyCell.y)
          });
          break;
        }
      }
      // 枯れ片付け / 木の伐採 / 果樹収穫。
      for (const obj of objects) {
        if (obj?.type === "field" && obj.crop?.wilted) {
          out.push({
            id: `garden_clear_wilted:${obj.x},${obj.y}`,
            kind: "garden_clear_wilted", dur: 0.25, ev: 180,
            label: `枯れた作物を片付け (${obj.x},${obj.y})`,
            reason: "畑を再利用できるようにする",
            act: () => gd.clearWiltedCrop?.(obj.x, obj.y)
          });
        }
        if (obj?.type === "tree" &&
            Number(base.completedExpeditions || 0) -
              Number(obj.plantedAtExpedition || 0) >= 3) {
          out.push({
            id: `garden_tree_harvest:${obj.x},${obj.y}`,
            kind: "garden_tree_harvest", dur: 0.5, ev: 200,
            label: `拠点の木を伐採 (${obj.x},${obj.y})`,
            reason: "育った木から木材を回収する",
            act: () => gd.harvestTree?.(obj.x, obj.y)
          });
        }
        if (obj?.type === "fruitTree" &&
            Array.isArray(obj.fruits) && obj.fruits.length) {
          out.push({
            id: `garden_fruit_harvest:${obj.x},${obj.y}`,
            kind: "garden_fruit_harvest", dur: 0.5, ev: 190,
            label: `果樹の収穫 (${obj.x},${obj.y})`,
            reason: "実った果実を倉庫へ回収する",
            act: () => gd.harvestFruitTree?.(obj.x, obj.y)
          });
        }
      }
      // 寝る: ベッドがあり夜 (17時〜5時、efr_garden.js の条件)。
      const tod = ((clockHours() % 24) + 24) % 24;
      if (objects.some(o => o?.type === "bed") &&
          (tod >= 17 || tod < 5) && typeof gd.sleep === "function") {
        out.push({
          id: "garden_sleep", kind: "garden_sleep", dur: 8, ev: 220,
          label: "寝る (朝まで)",
          reason: "夜は寝てHP全回復と日付進行",
          act: () => gd.sleep()
        });
      }
      // 庭拡張: 空きマスが無い/少ない時だけ (素材を食い過ぎない)。
      if (typeof gd.canUpgrade === "function" && gd.canUpgrade() &&
          !emptyCell) {
        const cost = gd.nextUpgradeCost?.() || {};
        if (!eatsGoalMaterials(cost)) {
          out.push({
            id: "garden_upgrade", kind: "garden_upgrade",
            dur: 1, ev: 230, label: "庭を拡張",
            reason: "空きマスが無く配置が詰まっている",
            act: () => gd.upgrade?.()
          });
        }
      }
    }
    /* ---------- スキル ----------
     * 職業ホイール (takeJobNode) と汎用技能 (spendCharacterSkill)。
     * ポイントがある時だけ。取得可否は canTakeJobNode が正本。 */
    {
      const classId = g.save.player?.classId;
      const job = classId ? g.save.player?.jobs?.[classId] : null;
      const points = Number(job?.points ?? g.save.player?.skillPoints ?? 0);
      if (points > 0 && classId && typeof g.takeJobNode === "function") {
        const nodes = g.JOB_WHEELS?.[classId]?.nodes || [];
        const takeable = nodes.filter(n =>
          g.canTakeJobNode?.(classId, n.id)?.ok);
        // 性格寄り: 魔法使い寄りはMP/魔法、戦士寄りは近接/HPを優先。
        const want = persona().preferRanged
          ? /maxMp|spell|mpRegen|castTime|behaviorMp/
          : /maxHp|melee|damageTaken|meleeSpecial/;
        takeable.sort((a, b2) => {
          const score = n => (want.test(Object.keys(n.effects || {})
            .join(",")) ? 2 : 0) + (n.tier === "keystone" ? 3
            : n.tier === "notable" ? 1 : 0);
          return score(b2) - score(a);
        });
        for (const n of takeable.slice(0, 3)) {
          out.push({
            id: "skill_wheel:" + n.id, kind: "skill_wheel",
            dur: 0.1, ev: 280, label: `スキル取得 ${n.name}`,
            reason: `${persona().style}に合う成長。ポイント${points}残り`,
            act: () => g.takeJobNode(classId, n.id)
          });
        }
      }
      if (points > 0 && typeof g.spendCharacterSkill === "function" &&
          typeof g.getCharacterSkills === "function") {
        const skills = g.getCharacterSkills() || {};
        const order = persona().preferRanged
          ? ["magic", "survival", "exploration", "gunPower", "meleePower"]
          : ["meleePower", "survival", "exploration", "gunPower", "magic"];
        for (const key of order) {
          const def = skills[key];
          if (!def) continue;
          const lv = Number(g.getCharacterSkillLevel?.(key) || 0);
          if (lv >= Number(def.max || 0)) continue;
          out.push({
            id: "skill_character:" + key, kind: "skill_character",
            dur: 0.1, ev: 260, label: `技能 ${def.name} Lv.${lv + 1}`,
            reason: `${persona().style}の基礎能力を上げる`,
            act: () => g.spendCharacterSkill(key)
          });
          break; // 1手に1技能まで (ホイールと競わせる)
        }
      }
    }
    /* ---------- 倉庫拡張・修理・拠点消耗品 ---------- */
    {
      const stash = g.save.stash || [];
      const wCost = b.warehouseUpgradeCost?.();
      if (wCost && cash >= Number(wCost.currency || 0) &&
          Object.entries(wCost.materials || {}).every(([name, n]) =>
            Number(b.materialCount?.(name) || 0) >= n) &&
          !eatsGoalMaterials(wCost.materials) &&
          (stash.length >= 90 || (g.player?.loot || []).length > 0)) {
        out.push({
          id: "warehouse_upgrade", kind: "warehouse_upgrade",
          dur: 1, ev: 240, label: `倉庫を拡張 Lv.${wCost.level}`,
          reason: "倉庫が詰まると戦利品の仕分けが止まる",
          act: () => b.upgradeWarehouse?.()
        });
      }
      const expansion = root.EFRContentExpansion;
      if (typeof expansion?.repair === "function" &&
          typeof expansion?.repairInfo === "function") {
        for (const slotName of ["weapon1", "weapon2",
            "head", "chest", "legs"]) {
          const info = expansion.repairInfo(slotName);
          if (!info?.canRepair) continue;
          const item = g.save.equipment?.[slotName];
          out.push({
            id: "repair:" + slotName, kind: "repair",
            dur: 0.5, ev: 250,
            label: `修理 ${item?.name || slotName}`,
            reason: "耐久が減った装備は性能が落ちる",
            act: () => expansion.repair(slotName)
          });
          break;
        }
      }
      // 拠点消耗品: 空腹/水分が減った時だけ食料・飲料を使う。
      // 実際に効く品だけ候補にする。水分不足で食料だけの品を選ぶと
      // useStashConsumable が false を返し続け、探索へ出られない輪になる
      // (2026-12-24実測: food100/water10でニンニクを325回選択)。
      const p = g.player || {};
      const food = Number(p.food ?? 100), water = Number(p.water ?? 100);
      const hungry = food < 60 || water < 60;
      if (hungry && typeof g.useStashConsumable === "function") {
        const harvestNames = root.EFRGarden?.harvestItemNames || [];
        const idx = stash.findIndex(it => {
          if (!g.isFoodDrinkConsumable?.(it)) return false;
          const foodRestore = Math.max(0, Number(it.foodRestore ??
            (harvestNames.includes(it.name) ? 25 : 0)) || 0);
          const waterRestore = Math.max(0, Number(it.waterRestore) || 0);
          return (foodRestore > 0 && food < 100) ||
            (waterRestore > 0 && water < 100) ||
            !!it.foodBuff || !!it.drinkBuff;
        });
        if (idx >= 0) {
          out.push({
            id: "stash_consumable:" + idx, kind: "stash_consumable",
            dur: 0.25, ev: 200,
            label: `拠点で ${stash[idx].name} を使う`,
            reason: "空腹/水分を回復してから出撃する",
            act: () => g.useStashConsumable(idx)
          });
        }
      }
    }
    /* ---------- ペット仕事 (職業ゲート明示) ----------
     * 仕事割当は指示台 (command) が要り、適性のある仕事だけ。
     * ペット装備/仲間入りは trainer 限定だが、拠点の仕事は
     * ペットを所持していれば職業を問わない (efr_pet_work.js)。
     * 覚醒は核素材が余っている時だけ。 */
    {
      const pw = root.EFRPetWork;
      const animals = g.save.animals || [];
      if (pw?.assign && animals.length) {
        const status = pw.status?.() || {};
        const assignments = status.assignments || {};
        if (Number(status.commandLevel || 0) > 0 &&
            Number(status.fixedCount || 0) <
              Number(status.fixedCap || 0)) {
          for (const pet of animals) {
            if (assignments[pet.id]) continue;
            const jobKey = (pw.JOB_KEYS || []).find(j =>
              j !== "produce" && pw.aptitude?.(pet, j));
            if (!jobKey) continue;
            out.push({
              id: `pet_work:${pet.id}:${jobKey}`, kind: "pet_work",
              dur: 0.25, ev: 180,
              label: `ペット仕事 ${pet.name || pet.type}→` +
                `${pw.JOB_NAME?.[jobKey] || jobKey}`,
              reason: "拠点の自動生産に固定割当する",
              act: () => pw.assign(pet.id, jobKey)
            });
            break;
          }
        }
        if (typeof pw.awaken === "function") {
          outer3: for (const pet of animals) {
            for (const jobKey of pw.JOB_KEYS || []) {
              if (pw.aptitude?.(pet, jobKey)) continue;
              const core = pw.awakenCore?.(jobKey);
              if (!core || eatsGoalMaterials({ [core]: 1 })) continue;
              if (Number(b.materialCount?.(core) || 0) < 2) continue;
              out.push({
                id: `pet_awaken:${pet.id}:${jobKey}`, kind: "pet_awaken",
                dur: 0.25, ev: 150,
                label: `ペット覚醒 ${pet.name || pet.type} ` +
                  `${pw.JOB_NAME?.[jobKey] || jobKey}`,
                reason: `${core}が余っている。仕事の幅が広がる`,
                act: () => pw.awaken(pet.id, jobKey)
              });
              break outer3;
            }
          }
        }
      }
    }
    /* ---------- 未カバー行動の候補化 (2026-12-24) ----------
     * 庭残り・ペット・成長・装備強化/分解/パーツ/核注入/レリック/
     * 杖編集・訓練・鍵登録・プリセット・ケース・欲しい物等を、
     * 実API/実UIボタンで実行できる候補にする。職業・施設ゲートで
     * できないものは候補自体を出さず、理由は action_coverage.py の
     * COVERS/GATED 宣言に残す (農家=品種改良、trainer=ペット技能/
     * 装備、整備台Lv=強化/核注入、遺物工房Lv=レリック、鍵登録施設、
     * 訓練場)。市場出品は従来どおり候補に入れない。購入品は
     * 市場出品は crafted 品だけ構造的に不可 (全員共通ルール)。 */
    {
      const stashAll = g.save.stash || [];
      const bagAll = g.player?.loot || [];
      const eqAll = g.save.equipment || {};
      const classIdAll = g.save.player?.classId;
      const mat = name => Number(b.materialCount?.(name) || 0);
      const canPayCost = cost => !!cost &&
        Object.entries(cost).every(([name, n]) => mat(name) >= n) &&
        !eatsGoalMaterials(cost);
      const stashCountOf = name => stashAll
        .filter(it => it?.name === name)
        .reduce((s, it) => s + Math.max(1, Number(it.amount) || 1), 0);

      /* ----- 庭残り: 農機・品種改良・池釣り・施設移動/撤去・除去 ----- */
      if (gd?.ensureBase) {
        const base = gd.ensureBase();
        const objects = base?.objects || [];
        const occupiedCells = new Set(objects.map(o => o.x + "," + o.y));
        const emptyCells = [];
        if (Number.isFinite(base?.width) && Number.isFinite(base?.height)) {
          for (let y = 0; y < base.height; y++) {
            for (let x = 0; x < base.width; x++) {
              if (!occupiedCells.has(x + "," + y)) emptyCells.push({ x, y });
            }
          }
        }
        // 農機: 完成品回収 / 余剰素材の加工開始。
        for (const machine of objects.filter(o => o?.type === "farmMachine")) {
          if (machine.outputItem) {
            out.push({
              id: "garden_farm_machine:collect:" + machine.id,
              kind: "garden_farm_machine", dur: 0.25, ev: 270,
              label: `農機の完成品を回収 ${machine.outputItem.name}`,
              reason: "完成品を倉庫へ入れて次の加工を空ける",
              act: () => gd.collectFarmMachine?.(machine.id)
            });
            break;
          }
          if (machine.processing) continue;
          const cropDefs = Object.values(gd.cropCatalog || {});
          const inputs = machine.machineType === "flour_mill"
            ? ["小麦", "トウモロコシ"]
            : cropDefs
              .filter(def => machine.machineType === "seed_maker" ||
                !def.cashCrop)
              .map(def => def.harvestName);
          const input = inputs.find(name => name &&
            stashCountOf(name) >= 3 &&
            !eatsGoalMaterials({ [name]: 1 }));
          if (input) {
            out.push({
              id: "garden_farm_machine:start:" + machine.id,
              kind: "garden_farm_machine", dur: 0.5, ev: 190,
              label: `農機で加工 ${input}`,
              reason: "余剰の収穫物を種/保存食/粉に変える",
              act: () => gd.startFarmMachine?.(machine.id, input)
            });
            break;
          }
        }
        // 品種改良: 農家+温室ゲート。成果回収は職業を問わない。
        if (base?.breeding?.ready) {
          out.push({
            id: "garden_breed:collect", kind: "garden_breed",
            dur: 0.25, ev: 310, label: "品種改良の成果を受け取る",
            reason: "交配が完了している。種を倉庫へ",
            act: () => gd.collectBreeding?.()
          });
        } else if (!base?.breeding && classIdAll === "farmer" &&
            objects.some(o => o?.type === "greenhouse")) {
          const parentCount = def => def
            ? mat(def.seedName) + stashCountOf(def.harvestName) : 0;
          const catalog = gd.cropCatalog || {};
          let breedCand = null;
          for (const cross of gd.crosses || []) {
            const defA = catalog[cross.a], defB = catalog[cross.b];
            const defR = catalog[cross.result];
            if (parentCount(defA) >= 2 && parentCount(defB) >= 2 &&
                defR && mat(defR.seedName) === 0) {
              breedCand = {
                id: "garden_breed:cross:" + cross.id,
                label: `異種交配 ${defA.label}×${defB.label}`,
                reason: "新作物の種が得られる。親は余剰分だけ使う",
                act: () => gd.startCrossBreeding?.(cross.id)
              };
              break;
            }
          }
          if (!breedCand) {
            for (const [key, def] of Object.entries(catalog)) {
              if (parentCount(def) >= 3) {
                breedCand = {
                  id: "garden_breed:start:" + key,
                  label: `品種改良 ${def.label}`,
                  reason: "同種交配で特性持ちの品種種子を作る",
                  act: () => gd.startBreeding?.(key)
                };
                break;
              }
            }
          }
          if (breedCand) {
            out.push({ ...breedCand, kind: "garden_breed",
              dur: 0.5, ev: 220 });
          }
        }
        // 池釣り: 池+釣り竿。アタリは実時間なので、開始後に
        // ボタン表示 (今だ) を見張って合わせる (プレイヤーと同じ面)。
        const pond = objects.find(o => o?.type === "pond");
        if (pond && stashAll.some(it => it?.name === "釣り竿") &&
            typeof gd.pondFishAction === "function") {
          out.push({
            id: "garden_pond_fish", kind: "garden_pond_fish",
            dur: 0.5, ev: 150, label: "池で釣る",
            reason: "食料を自給する。餌があれば優先消費される",
            act: () => {
              gd.selectPond?.(pond.x, pond.y);
              gd.pondFishAction();
              if (typeof document !== "undefined" &&
                  typeof setInterval === "function") {
                let waited = 0;
                const timer = setInterval(() => {
                  waited += 200;
                  const btn = document.querySelector(
                    '[data-action="gardenPondFish"]');
                  if (btn && /今だ/.test(btn.textContent || "")) {
                    clearInterval(timer);
                    gd.pondFishAction();
                    logEvent("garden_pond_fish", {
                      action: "池で魚を釣り上げた", confidence: 0.7 });
                  } else if (waited > 14000) {
                    clearInterval(timer);
                  }
                }, 200);
              }
              return true;
            }
          });
        }
        // 施設移動: 施設を上の行へ寄せて空きをまとめる (整理)。
        // 隣接ボーナスは無いので、散らばっている時だけ低evで出す。
        const facilitiesPlaced = objects.filter(o => o?.type === "facility");
        if (facilitiesPlaced.length >= 2 && emptyCells.length) {
          const stray = facilitiesPlaced.find(o => o.y >= 2 &&
            emptyCells.some(c => c.y < o.y));
          if (stray) {
            const dest = emptyCells
              .filter(c => c.y < stray.y)
              .sort((a, b2) => a.y - b2.y || a.x - b2.x)[0];
            out.push({
              id: "garden_facility_move:" + stray.facilityKey,
              kind: "garden_facility_move", dur: 0.5, ev: 60,
              label: `施設を移動 ${stray.facilityKey}`,
              reason: "施設を上の行へ寄せて空きマスをまとめる",
              act: () => gd.selectFacilityObject?.(stray.x, stray.y) &&
                gd.startFacilityMove?.() &&
                gd.moveSelectedFacility?.(dest.x, dest.y)
            });
          }
        }
        // 施設撤去: 空きが無く、目標外の訓練場/錬金台が場所を
        // 塞いでいる時だけ (レベルは保持され再設置できる)。
        if (!emptyCells.length) {
          const removable = facilitiesPlaced.find(o =>
            (o.facilityKey === "training" ||
              o.facilityKey === "alchemy") &&
            goal().key !== o.facilityKey);
          if (removable) {
            out.push({
              id: "garden_facility_remove:" + removable.facilityKey,
              kind: "garden_facility_remove", dur: 0.5, ev: 70,
              label: `施設を撤去 ${removable.facilityKey}`,
              reason: "空きマスが無く配置が詰まっている。レベルは保持",
              act: () => gd.selectFacilityObject?.(
                  removable.x, removable.y) &&
                gd.requestFacilityRemoval?.() &&
                gd.confirmFacilityRemoval?.()
            });
          }
        }
        // 庭オブジェクト除去: 重複ベッド/池、余った空き畑だけ。
        const dupOf = type => {
          const list = objects.filter(o => o?.type === type);
          return list.length > 1 ? list[list.length - 1] : null;
        };
        const emptyFieldsAll = objects.filter(o =>
          o?.type === "field" && !o.crop);
        const removeTarget = dupOf("bed") || dupOf("pond") ||
          (objects.filter(o => o?.type === "field").length > 3 &&
            emptyFieldsAll.length ? emptyFieldsAll[0] : null);
        if (removeTarget) {
          out.push({
            id: `garden_remove:${removeTarget.x},${removeTarget.y}`,
            kind: "garden_remove", dur: 0.25, ev: 80,
            label: `庭の${gd.TYPES?.[removeTarget.type]?.name ||
              removeTarget.type}を撤去`,
            reason: "重複/余剰の配置を空けて使い回す",
            act: () => gd.remove?.(removeTarget.x, removeTarget.y)
          });
        }
      }

      /* ----- ペット育成: スキル取得 (trainer)・核給餌 ----- */
      {
        const petApi = root.EFRPet;
        const animals = g.save.animals || [];
        if (classIdAll === "trainer" && petApi?.spendSkillCell) {
          outerPetSkill: for (const pet of animals) {
            if (Number(pet.skillPoints || 0) <= 0) continue;
            for (const cell of pet.skillBoard || []) {
              if (cell.selected) continue;
              if (petApi.skillBoardAvailable &&
                  !petApi.skillBoardAvailable(pet.skillBoard, cell.index)) {
                continue;
              }
              const skill = petApi.PET_SKILLS?.[cell.skill];
              if (!skill) continue;
              if (petApi.skillLevel &&
                  petApi.skillLevel(cell.skill, pet.id) >=
                    Number(skill.max || 99)) continue;
              out.push({
                id: `pet_skill:${pet.id}:${cell.index}`,
                kind: "pet_skill", dur: 0.25, ev: 230,
                label: `ペットスキル取得 ${pet.name || pet.type} ` +
                  `${skill.name || cell.skill}`,
                reason: "スキルポイントが余っている",
                act: () => petApi.spendSkillCell(cell.index, pet.id)
              });
              break outerPetSkill;
            }
          }
        }
        const feedTarget = animals.find(pet =>
          Number(pet.level || 1) < Number(petApi?.MAX_PET_LEVEL || 5));
        if (feedTarget && mat("変異核") >= 2 &&
            typeof petApi?.gainXP === "function" &&
            typeof b.consumeMaterials === "function" &&
            !eatsGoalMaterials({ "変異核": 1 })) {
          out.push({
            id: "pet_feed_core:" + feedTarget.id,
            kind: "pet_feed_core", dur: 0.25, ev: 160,
            label: `ペットに変異核を与える ${feedTarget.name ||
              feedTarget.type}`,
            reason: "変異核が余っている。経験値+100で育成",
            act: () => b.consumeMaterials({ "変異核": 1 }) &&
              (petApi.gainXP(100, "変異核", feedTarget.id), true)
          });
        }
        // ケージ: 持込ペット参照を戻す / ケージから装備 (trainer)。
        const bagPet = bagAll.find(it => it?.kind === "pet" && it.petId);
        if (bagPet && classIdAll !== "trainer") {
          out.push({
            id: "pet_cage:return:" + bagPet.petId, kind: "pet_cage",
            dur: 0.25, ev: 150,
            label: `ペットをケージへ戻す ${bagPet.name || ""}`,
            reason: "ペット装備はtrainer限定。参照を持込から外す",
            act: () => {
              const at = bagAll.indexOf(bagPet);
              if (at < 0) return false;
              if (!animals.some(a =>
                  String(a?.id) === String(bagPet.petId))) return false;
              bagAll.splice(at, 1);
              g.persist?.();
              return true;
            }
          });
        }
        if (classIdAll === "trainer" && petApi?.equipAnimal) {
          const emptySlot = ["weapon1", "weapon2"]
            .find(slot => !eqAll[slot]);
          const cagePet = (petApi.cageAnimals?.() || [])[0] ||
            animals.find(pet => !["weapon1", "weapon2"].some(slot =>
              eqAll[slot]?.kind === "pet" &&
              String(eqAll[slot].petId) === String(pet.id)));
          if (emptySlot && cagePet) {
            out.push({
              id: `pet_cage:equip:${cagePet.id}:${emptySlot}`,
              kind: "pet_cage", dur: 0.25, ev: 240,
              label: `ペットを装備 ${cagePet.name || cagePet.type}`,
              reason: "武器枠が空いている。探索で同行させる",
              act: () => petApi.equipAnimal(cagePet.id, emptySlot)
            });
          }
        }
      }

      /* ----- 装備成長: パーツ・レベル/レア度・核注入・分解 ----- */
      {
        const expansion = root.EFRContentExpansion;
        const partDefs = root.EFRBaseParts?.definitions || {};
        const partIdOf = part => String(part?.id || part?.partId || "");
        // パーツ装着: 空き枠 or 同枠より高レア。外し: 壊れた銃から回収。
        let partCand = null;
        for (const slot of ["weapon1", "weapon2"]) {
          const weapon = eqAll[slot];
          if (!weapon || weapon.kind !== "firearm" || weapon.isBow) continue;
          const broken = weapon.durability != null &&
            Number(weapon.durability) <= 0;
          if (broken && (weapon.mods || []).length &&
              root.EFRWeaponStorage?.removeEquipment) {
            const mod = weapon.mods[0];
            partCand = {
              id: `weapon_part:remove:${slot}:${mod.id}`,
              label: `武器パーツを外す ${partDefs[mod.id]?.name || mod.id}`,
              reason: "壊れた銃からパーツを回収する",
              act: () => root.EFRWeaponStorage
                .removeEquipment(slot, mod.id)
            };
            break;
          }
          for (const part of stashAll.filter(it =>
              it?.kind === "weaponPart")) {
            const def = partDefs[partIdOf(part)];
            if (!def) continue;
            const current = (weapon.mods || []).find(mod =>
              partDefs[mod.id]?.slot === def.slot);
            if (current &&
                Number(current.rarity || 1) >= Number(part.rarity || 1)) {
              continue;
            }
            if (!root.EFRWeaponStorage?.attachEquipment) continue;
            partCand = {
              id: `weapon_part:equip:${slot}:${partIdOf(part)}`,
              label: `武器パーツ装着 ${def.name} (${slot})`,
              reason: current ? "同枠より高レアのパーツへ交換"
                : "空いているパーツ枠を埋める",
              act: () => root.EFRWeaponStorage.attachEquipment(
                slot, partIdOf(part), Number(part.rarity || 1))
            };
            break;
          }
          if (partCand) break;
        }
        if (partCand) {
          out.push({ ...partCand, kind: "weapon_part",
            dur: 0.25, ev: 210 });
        }
        // レベル/レア度強化: 整備台上限内・成功率60%以上・素材余剰。
        const limits = expansion?.maintenanceLimits?.() || null;
        if (expansion && limits && Number(limits.level || 0) >= 3) {
          const chanceOf = (mode, target) =>
            Number(expansion.equipmentUpgradeChance?.(mode, target) || 0);
          let levelCand = null, rarityCand = null;
          for (const slot of ["weapon1", "weapon2",
              "head", "chest", "legs", "backpack"]) {
            const item = eqAll[slot];
            if (!item) continue;
            const isArmor = item.kind === "armor";
            const isBackpack = item.kind === "backpack";
            if (!levelCand && !isBackpack &&
                (item.kind === "weapon" || item.kind === "firearm" ||
                  item.magicStaff || isArmor)) {
              const level = Number(isArmor
                ? item.armorLevel || 1 : item.weaponLevel || 1);
              const target = level + 1;
              const cost = isArmor
                ? expansion.armorLevelCost?.(target, item)
                : expansion.weaponLevelCost?.(target, item);
              if (target <= Number(limits.maxLevel || 0) &&
                  chanceOf("level", target) >= 60 && canPayCost(cost)) {
                levelCand = {
                  id: `equipment_level:${slot}:${target}`,
                  label: `装備レベル強化 ${item.name} Lv.${target}`,
                  reason: `成功率${chanceOf("level", target)}%。` +
                    "素材が余っている",
                  act: () => isArmor
                    ? expansion.upgradeArmorLevel?.(slot)
                    : expansion.upgradeWeaponLevel?.(slot)
                };
              }
            }
            if (!rarityCand &&
                (item.kind === "weapon" || item.kind === "firearm" ||
                  item.magicStaff || isArmor || isBackpack)) {
              const rarity = Number(item.rarity || 1);
              const target = rarity + 1;
              const cost = isArmor
                ? expansion.armorRarityCost?.(target, item)
                : isBackpack
                  ? expansion.backpackRarityCost?.(target, item)
                  : expansion.weaponRarityCost?.(target, item);
              if (target <= Number(limits.maxRarity || 0) &&
                  chanceOf("rarity", target) >= 60 && canPayCost(cost)) {
                rarityCand = {
                  id: `equipment_rarity:${slot}:${target}`,
                  label: `装備レア度強化 ${item.name} →${target}`,
                  reason: `成功率${chanceOf("rarity", target)}%。` +
                    "オプション枠も増える",
                  act: () => isArmor
                    ? expansion.upgradeArmorRarity?.(slot)
                    : isBackpack
                      ? expansion.upgradeBackpackRarity?.(slot)
                      : expansion.upgradeWeaponRarity?.(slot)
                };
              }
            }
          }
          if (levelCand) {
            out.push({ ...levelCand, kind: "equipment_level",
              dur: 0.5, ev: 200 });
          }
          if (rarityCand) {
            out.push({ ...rarityCand, kind: "equipment_rarity",
              dur: 0.5, ev: 205 });
          }
          // パーツレア度強化 (倉庫のパーツ)。
          const partIndex = stashAll.findIndex(part => {
            if (part?.kind !== "weaponPart") return false;
            const target = Number(part.rarity || 1) + 1;
            return target <= Number(limits.maxRarity || 0) &&
              chanceOf("rarity", target) >= 60 &&
              canPayCost(expansion.weaponRarityCost?.(target, part));
          });
          if (partIndex >= 0 &&
              typeof expansion.upgradeWeaponPartRarity === "function") {
            const part = stashAll[partIndex];
            out.push({
              id: "weapon_part_rarity:" + partIndex,
              kind: "weapon_part_rarity", dur: 0.5, ev: 170,
              label: `パーツレア度強化 ` +
                `${partDefs[partIdOf(part)]?.name || part.name}`,
              reason: "装着前にパーツ自体を強くする",
              act: () => expansion
                .upgradeWeaponPartRarity("stash", partIndex)
            });
          }
        }
        // 核注入: 整備台Lv4・未付与・核が余っている時だけ。
        if (typeof expansion?.coreInfusionInfo === "function") {
          outerInfusion: for (const slot of ["weapon1", "weapon2",
              "head", "chest", "legs"]) {
            if (!eqAll[slot] || eqAll[slot].coreInfusion) continue;
            for (const coreName of ["毒性核", "エネルギー核", "変異核"]) {
              const info = expansion.coreInfusionInfo(slot, coreName);
              if (!info?.canInfuse || mat(coreName) < 2 ||
                  eatsGoalMaterials({ [coreName]: 1 })) continue;
              out.push({
                id: `core_infusion:${slot}:${coreName}`,
                kind: "core_infusion", dur: 0.5, ev: 225,
                label: `核注入 ${eqAll[slot].name} (${coreName})`,
                reason: "未付与の装備に恒常効果を付ける。核は余剰分",
                act: () => expansion.infuseEquipmentCore?.(slot, coreName)
              });
              break outerInfusion;
            }
          }
        }
        // 分解: 装備中より弱い/重複する低レア装備だけ。
        // 売却保護品は対象にしない (購入品も分解してよい)。
        if (typeof expansion?.dismantleStashEquipment === "function" &&
            Number(b.facilityLevel?.("maintenance") || 0) >= 1) {
          const dismantleIndex = stashAll.findIndex((item, index) => {
            if (!item || item.sellProtected) return false;
            if (!expansion.isDismantleTarget?.(item)) return false;
            if (expansion.dismantleBlockReason?.(item)) return false;
            if (Number(item.rarity || 1) > 2) return false;
            const slot = equipSlotOf(item);
            const duplicate = stashAll.some((other, i) =>
              i !== index && other?.name === item.name);
            if (duplicate) return true;
            if (!slot) return false;
            const equipped = slot === "weapon"
              ? [eqAll.weapon1, eqAll.weapon2].filter(Boolean)
              : [eqAll[slot]].filter(Boolean);
            if (!equipped.length) return false;
            const scoreOf = slot === "weapon" ? weaponScore : armorScore;
            return equipped.every(eq => scoreOf(item) < scoreOf(eq));
          });
          if (dismantleIndex >= 0) {
            const item = stashAll[dismantleIndex];
            out.push({
              id: "dismantle:" + dismantleIndex, kind: "dismantle",
              dur: 0.5, ev: 155,
              label: `装備を分解 ${item.name}`,
              reason: `今の装備より弱い/重複。回収: ` +
                `${expansion.dismantleYieldText?.(item) || "素材"}`,
              act: () => expansion
                .dismantleStashEquipment(dismantleIndex)
            });
          }
        }
        // レリック: 浄化 (工房Lv1)・再抽選 (Lv2)・核強化 (Lv3)。
        const relicApi = root.EFRRelic;
        const relicLevel = Number(relicApi?.facilityLevel?.() || 0);
        const stashRelics = stashAll.filter(it => it?.kind === "relic");
        if (relicApi && relicLevel >= 1) {
          const purifying = relicApi.state?.()?.purifying?.length || 0;
          const slots = Number(relicApi.purifySlots?.() || 0);
          const unpurified = stashRelics.find(it => !it.purified);
          if (unpurified && purifying < slots) {
            out.push({
              id: "relic_purify:" + unpurified.id, kind: "relic_purify",
              dur: 0.25, ev: 240,
              label: `レリック浄化 ${unpurified.name}`,
              reason: "汚染を落として効果を使えるようにする",
              act: () => relicApi.startPurify?.(unpurified.id)
            });
          }
        }
        if (relicApi && relicLevel >= 2 && stashRelics.length >= 4) {
          const weakest = [...stashRelics]
            .sort((a, b2) => Number(a.rarity || 1) -
              Number(b2.rarity || 1)).slice(0, 3);
          if (weakest.every(it => Number(it.rarity || 1) <= 2)) {
            out.push({
              id: "relic_reroll:" + weakest.map(it => it.id).join(","),
              kind: "relic_reroll", dur: 0.5, ev: 140,
              label: "レリック再抽選 (弱い3個)",
              reason: "余った低レア3個を1個に引き直す。最良は残す",
              act: () => !!relicApi.reroll?.(weakest.map(it => it.id))
            });
          }
        }
        if (relicApi && relicLevel >= 3) {
          const target = eqAll.relic || [...stashRelics]
            .sort((a, b2) => Number(b2.rarity || 1) -
              Number(a.rarity || 1))[0];
          const coreName = ["毒性核", "エネルギー核", "変異核"]
            .find(name => mat(name) >= 2 &&
              !eatsGoalMaterials({ [name]: 1 }));
          if (target && coreName &&
              Number(target.enhance || 0) <
                Number(relicApi.MAX_ENHANCE || 5)) {
            out.push({
              id: `relic_enhance:${target.id}:${coreName}`,
              kind: "relic_enhance", dur: 0.5, ev: 215,
              label: `レリック強化 ${target.name} (${coreName})`,
              reason: "余剰の核で効果を底上げする",
              act: () => relicApi.enhance?.(target.id, coreName)
            });
          }
        }
      }

      /* ----- 杖編集: 所持パーツだけを実エディタ経由で組む ----- */
      {
        const magic = root.EFRMagic;
        const staffSlot = ["weapon1", "weapon2"]
          .find(slot => eqAll[slot]?.magicStaff);
        const staff = staffSlot ? eqAll[staffSlot] : null;
        if (magic && staff && typeof document !== "undefined") {
          const nodes = Array.isArray(staff.construction)
            ? staff.construction : [];
          const spellNodes = nodes.filter(n => n.kind === "spell");
          const locked = new Set(staff.lockedSpells || []);
          const catalog = magic.spellCatalog?.() || [];
          const spellDef = id => catalog.find(s => s.id === id);
          const totalCost = Number(
            magic.constructionCost?.(nodes) || 0);
          const maxMP = Number(g.player?.maxMP || 100);
          const ownedParts = [...stashAll, ...bagAll];
          const editAct = click => () => {
            if (!magic.openStaffEditor?.(staff,
                { source: "equipment" })) return false;
            try { return click(); }
            finally { magic.closeStaffEditor?.(); }
          };
          const clickBtn = selector => {
            const btn = document.querySelector(selector);
            if (!btn || btn.disabled) return false;
            uiTap(btn);
            return true;
          };
          // 魔法追加: 3つ未満/魔法なし、MP内に収まる最良のパーツ。
          const ownedSpells = ownedParts
            .filter(it => it?.kind === "spellPart")
            .map(it => spellDef(it.spellId)).filter(Boolean)
            .filter(def => totalCost + Number(def.cost || 0) <= maxMP)
            .sort((a, b2) => (Number(b2.power || 0) /
              Math.max(1, Number(b2.cost || 1))) -
              (Number(a.power || 0) / Math.max(1, Number(a.cost || 1))));
          if (ownedSpells.length &&
              (spellNodes.length < 3 || !spellNodes.length)) {
            const def = ownedSpells[0];
            out.push({
              id: "staff_edit:add_spell:" + def.id, kind: "staff_edit",
              dur: 0.25, ev: 245,
              label: `杖に魔法を組む ${def.name}`,
              reason: `${persona().style}。所持パーツで構成を強くする`,
              act: editAct(() => clickBtn(
                `[data-staff-add-spell="${def.id}"]`))
            });
          }
          // 挙動追加: 未使用の挙動を最初の魔法の前へ入れる。
          const ownedBehaviors = ownedParts
            .filter(it => it?.kind === "behaviorPart")
            .filter(it => !nodes.some(n =>
              n.kind === "behavior" && n.id === it.behaviorId));
          if (ownedBehaviors.length && spellNodes.length) {
            const part = ownedBehaviors[0];
            const insertAt = nodes.findIndex(n => n.kind === "spell");
            out.push({
              id: "staff_edit:add_behavior:" + part.behaviorId,
              kind: "staff_edit", dur: 0.25, ev: 205,
              label: `杖に挙動を組む ${part.name}`,
              reason: "挙動は次の魔法に効く。魔法の前へ入れる",
              act: editAct(() => {
                const select = document.getElementById(
                  "efrStaffEditorInsertIndex");
                if (select) select.value = String(Math.max(0, insertAt));
                return clickBtn(
                  `[data-staff-add-behavior="${part.behaviorId}"]`);
              })
            });
          }
          // 除去: 末尾の挙動 (効かない) / MP超過の重い魔法。
          const lastNode = nodes[nodes.length - 1];
          let removeIndex = -1, removeWhy = "";
          if (lastNode?.kind === "behavior") {
            removeIndex = nodes.length - 1;
            removeWhy = "末尾の挙動は次の魔法が無く効かない";
          } else if (totalCost > maxMP && spellNodes.length > 1) {
            let heaviest = -1;
            nodes.forEach((node, index) => {
              if (node.kind !== "spell" || locked.has(node.id)) return;
              const cost = Number(spellDef(node.id)?.cost || 0);
              if (cost > heaviest) { heaviest = cost; removeIndex = index; }
            });
            removeWhy = "合計MPが上限を超えている。重い魔法を外す";
          }
          if (removeIndex >= 0) {
            out.push({
              id: "staff_edit:remove:" + removeIndex, kind: "staff_edit",
              dur: 0.25, ev: 195,
              label: "杖構成から外す", reason: removeWhy,
              act: editAct(() => clickBtn(
                `[data-staff-remove="${removeIndex}"]`))
            });
          }
          // 並び替え: 魔法の後ろにある挙動を前へ送る。
          const strayBehavior = nodes.findIndex((node, index) =>
            node.kind === "behavior" &&
            !nodes.slice(index + 1).some(n => n.kind === "spell"));
          if (strayBehavior > 0 && spellNodes.length &&
              removeIndex !== strayBehavior) {
            out.push({
              id: "staff_edit:move:" + strayBehavior, kind: "staff_edit",
              dur: 0.25, ev: 185,
              label: "杖構成を並び替える",
              reason: "挙動を魔法の前へ送って効かせる",
              act: editAct(() => clickBtn(
                `[data-staff-move="-1"][data-staff-index="${strayBehavior}"]`))
            });
          }
          // 全解除: 魔法が無く挙動だけ残った杖からパーツを回収。
          if (!spellNodes.length &&
              nodes.some(n => n.kind === "behavior")) {
            out.push({
              id: "staff_edit:clear", kind: "staff_edit",
              dur: 0.25, ev: 175,
              label: "杖構成を全解除",
              reason: "魔法の無い杖から挙動パーツを回収する",
              act: editAct(() => clickBtn("[data-staff-editor-clear]"))
            });
          }
        }
      }

      /* ----- 鍵登録・プリセット・ケース・保護・欲しい物・取消 ----- */
      {
        const registry = root.EFRKeyRegistry;
        if (registry?.registerItem && registry.canRegister?.()) {
          const keyItem = stashAll.find(it => it?.kind === "key") ||
            bagAll.find(it => it?.kind === "key");
          if (keyItem) {
            const source = stashAll.includes(keyItem) ? stashAll : bagAll;
            out.push({
              id: "key_register:" + keyItem.keyType, kind: "key_register",
              dur: 0.25, ev: 205,
              label: `鍵を登録 ${keyItem.name}`,
              reason: "持ち歩かずに対応する扉を開けられる",
              act: () => registry.registerItem(keyItem, source)?.ok === true
            });
          }
        }
        if (registry?.unregister && registry.registeredKeys) {
          const registered = registry.registeredKeys();
          const capacity = Number(registry.capacity?.() || 0);
          const byType = {};
          registered.forEach(entry => {
            byType[entry.keyType] = (byType[entry.keyType] || 0) + 1;
          });
          const waitingOther = [...stashAll, ...bagAll].some(it =>
            it?.kind === "key" && !byType[it.keyType]);
          let unregisterIndex = -1, unregisterWhy = "";
          if (registered.length > capacity && registered.length) {
            unregisterIndex = registered.length - 1;
            unregisterWhy = "登録枠の外に出て使えない鍵を倉庫へ戻す";
          } else if (capacity && registered.length >= capacity &&
              waitingOther) {
            unregisterIndex = registered.findIndex(entry =>
              byType[entry.keyType] >= 2);
            unregisterWhy = "重複した鍵を外して別種の鍵の枠を空ける";
          }
          if (unregisterIndex >= 0) {
            out.push({
              id: "key_unregister:" + unregisterIndex,
              kind: "key_unregister", dur: 0.25, ev: 130,
              label: "鍵登録を解除", reason: unregisterWhy,
              act: () => registry.unregister(unregisterIndex)?.ok === true
            });
          }
        }
        const presetsApi = root.EFRLoadout?.presets;
        if (presetsApi?.list) {
          const presets = presetsApi.list();
          const summaryOf = entry => entry
            ? Object.values(entry.slots || {}).filter(Boolean)
              .map(rec => rec.name).join("/") : "";
          const currentSummary = ["weapon1", "weapon2", "head",
            "chest", "legs", "backpack", "relic"]
            .map(slot => eqAll[slot]?.name).filter(Boolean).join("/");
          const emptyIndex = presets.findIndex(entry => !entry);
          if (emptyIndex >= 0 && eqAll.weapon1 &&
              !presets.some(entry =>
                summaryOf(entry) === currentSummary)) {
            out.push({
              id: "preset_save:" + emptyIndex, kind: "preset_save",
              dur: 0.25, ev: 115,
              label: "装備プリセットを保存",
              reason: "今の装備構成を後で一括適用できるようにする",
              act: () => (presetsApi.save(emptyIndex), true)
            });
          }
          const applyIndex = presets.findIndex(entry => {
            if (!entry) return false;
            const weaponRec = entry.slots?.weapon1;
            if (!weaponRec || eqAll.weapon1) return false;
            return stashAll.some(it => it?.name === weaponRec.name);
          });
          if (applyIndex >= 0) {
            out.push({
              id: "preset_apply:" + applyIndex, kind: "preset_apply",
              dur: 0.25, ev: 190,
              label: `プリセット適用 ${presets[applyIndex].name}`,
              reason: "武器枠が空いている。保存した構成へ戻す",
              act: () => (presetsApi.apply(applyIndex), true)
            });
          }
          const deleteIndex = presets.findIndex((entry, index) => {
            if (!entry) return false;
            const duplicate = presets.some((other, i) =>
              i < index && summaryOf(other) === summaryOf(entry));
            if (duplicate) return true;
            const records = Object.values(entry.slots || {})
              .filter(Boolean);
            return records.length > 0 && records.every(rec =>
              ![...stashAll, ...bagAll,
                ...Object.values(eqAll).filter(Boolean)]
                .some(it => it?.name === rec.name));
          });
          if (deleteIndex >= 0) {
            out.push({
              id: "preset_delete:" + deleteIndex, kind: "preset_delete",
              dur: 0.25, ev: 85,
              label: `プリセット削除 ${presets[deleteIndex].name}`,
              reason: "重複/実物の無い古いプリセットを片付ける",
              act: () => (presetsApi.remove(deleteIndex), true)
            });
          }
        }
        // 倉庫ケース: 空き枠へ装着 / 良いケース待ちで空ケースを外す。
        const warehouse = b.warehouseState?.();
        const caseSlots = Number(b.warehouseSlotCount?.() || 0);
        if (warehouse && caseSlots > 0) {
          const cases = warehouse.cases || [];
          const hasEmptySlot = Array.from({ length: caseSlots },
            (_, i) => cases[i]).some(entry => !b.isCaseItem?.(entry));
          const stashCaseIndex = stashAll.findIndex(it =>
            b.isCaseItem?.(it));
          if (hasEmptySlot && stashCaseIndex >= 0) {
            out.push({
              id: "warehouse_case:equip:" + stashCaseIndex,
              kind: "warehouse_case", dur: 0.25, ev: 235,
              label: `倉庫ケースを装着 ${stashAll[stashCaseIndex].name}`,
              reason: "装着枠が空いている。倉庫容量を広げる",
              act: () => b.equipCase?.(stashCaseIndex)
            });
          } else if (!hasEmptySlot && stashCaseIndex >= 0) {
            const betterLevel = Number(b.caseLevelOf?.(
              stashAll[stashCaseIndex]) || 1);
            const detachSlot = cases.findIndex(entry =>
              b.isCaseItem?.(entry) &&
              !(entry.items || []).length &&
              Number(b.caseLevelOf?.(entry) || 1) < betterLevel);
            if (detachSlot >= 0) {
              out.push({
                id: "warehouse_case:detach:" + detachSlot,
                kind: "warehouse_case", dur: 0.25, ev: 145,
                label: "空の倉庫ケースを外す",
                reason: "より良いケースと入れ替えるため枠を空ける",
                act: () => b.detachCase?.(detachSlot)
              });
            }
          }
        }
        // 売却保護: 高レア装備・設計図・鍵を誤売却から守る。
        const protectIndex = stashAll.findIndex(it => it &&
          !it.sellProtected &&
          ((Number(it.rarity || 1) >= 4 &&
            window.EFRSpecTables.RARITY_PROTECTED_KINDS.includes(it.kind)) ||
            it.kind === "blueprint" || it.kind === "key"));
        if (protectIndex >= 0) {
          const item = stashAll[protectIndex];
          out.push({
            id: "sale_protection:" + protectIndex,
            kind: "sale_protection", dur: 0.1, ev: 105,
            label: `売却保護 ${item.name}`,
            reason: "大事な品を資金作りの売却対象から外す",
            act: () => {
              item.sellProtected = true;
              g.persist?.();
              return true;
            }
          });
        }
        // 欲しい物リスト: 目標レシピ登録・強化目標・古い項目除去。
        {
          const wishlist = Array.isArray(g.save.wishlist)
            ? g.save.wishlist : [];
          const staleIndex = wishlist.findIndex(entry => {
            if (entry.type === "recipe") {
              return !!(g.save.research?.unlocked?.[entry.recipeId]);
            }
            if (entry.type === "upgrade") {
              const item = eqAll[entry.slot];
              if (!item) return true;
              const current = entry.mode === "rarity"
                ? Number(item.rarity || 1)
                : Number(item.weaponLevel || item.armorLevel || 1);
              return current >= Number(entry.target || 0);
            }
            return false;
          });
          if (staleIndex >= 0) {
            out.push({
              id: "wishlist:remove:" + staleIndex, kind: "wishlist",
              dur: 0.1, ev: 95, label: "欲しい物リストを整理",
              reason: "達成済み/対象の無い項目を外す",
              act: () => {
                if (!Array.isArray(g.save.wishlist)) return false;
                g.save.wishlist.splice(staleIndex, 1);
                g.persist?.();
                return true;
              }
            });
          } else if (wishlist.length < 10) {
            const wantRecipe = recipes.find(r => r?.id &&
              r.researchable !== false && !unlocked[r.id] &&
              !wishlist.some(entry => entry.type === "recipe" &&
                String(entry.recipeId) === String(r.id)));
            if (wantRecipe) {
              out.push({
                id: "wishlist:recipe:" + wantRecipe.id, kind: "wishlist",
                dur: 0.1, ev: 90,
                label: `欲しい物に登録 ${wantRecipe.name}`,
                reason: "未解放レシピを目標として見える化する",
                act: () => {
                  if (!Array.isArray(g.save.wishlist)) {
                    g.save.wishlist = [];
                  }
                  g.save.wishlist.push({ type: "recipe",
                    recipeId: String(wantRecipe.id) });
                  g.persist?.();
                  return true;
                }
              });
            }
            const upgradeSlot = ["weapon1", "weapon2", "chest"]
              .find(slot => eqAll[slot] &&
                !wishlist.some(entry => entry.type === "upgrade" &&
                  entry.slot === slot && entry.mode === "level"));
            if (upgradeSlot) {
              const item = eqAll[upgradeSlot];
              const target = Number(item.weaponLevel ||
                item.armorLevel || 1) + 1;
              out.push({
                id: "wishlist:upgrade:" + upgradeSlot, kind: "wishlist",
                dur: 0.1, ev: 88,
                label: `強化目標を登録 ${item.name} Lv.${target}`,
                reason: "次に要る素材を見える化する",
                act: () => {
                  if (!Array.isArray(g.save.wishlist)) {
                    g.save.wishlist = [];
                  }
                  g.save.wishlist.push({ type: "upgrade",
                    slot: upgradeSlot, mode: "level", target,
                    itemName: String(item.name || "") });
                  g.persist?.();
                  return true;
                }
              });
            }
          }
        }
        // クラフト取消: 目標素材を食う/重複し過ぎた予約だけ。
        const queue = b.craftingQueue?.() || [];
        if (queue.length && typeof b.cancelCraftQueue === "function") {
          const cancelIndex = queue.findIndex((job, index) =>
            eatsGoalMaterials(job.cost || {}) ||
            queue.filter(other => other.name === job.name).length >= 3 &&
              index === queue.map(j => j.name).lastIndexOf(job.name));
          if (cancelIndex >= 0) {
            out.push({
              id: "craft_queue_cancel:" + cancelIndex,
              kind: "craft_queue_cancel", dur: 0.25, ev: 120,
              label: `クラフト取消 ${queue[cancelIndex].name}`,
              reason: "目標素材を予約が塞いでいる/重複し過ぎ",
              act: () => b.cancelCraftQueue(cancelIndex)
            });
          }
        }
        // スキル振り直し: 性格に合わない取得が大半で資金に余裕。
        if (typeof g.respecJobWheel === "function" &&
            typeof g.respecCostForJob === "function" && classIdAll) {
          const job = g.save.player?.jobs?.[classIdAll];
          const nodes = g.JOB_WHEELS?.[classIdAll]?.nodes || [];
          const owned = nodes.filter(n =>
            Number(g.wheelRankOf?.(job, n.id) || 0) > 0);
          const want = persona().preferRanged
            ? /maxMp|spell|mpRegen|castTime|behaviorMp/
            : /maxHp|melee|damageTaken|meleeSpecial/;
          const wanted = owned.filter(n =>
            want.test(Object.keys(n.effects || {}).join(",")));
          const cost = Number(g.respecCostForJob(classIdAll) || 0);
          if (owned.length >= 3 && wanted.length * 2 < owned.length &&
              cost > 0 && cash > cost * 3) {
            out.push({
              id: "wheel_respec:" + classIdAll, kind: "wheel_respec",
              dur: 0.5, ev: 135,
              label: "スキルを振り直す",
              reason: `${persona().style}に合わない取得が大半。` +
                `費用${cost}Gでも資金に余裕がある`,
              act: () => g.respecJobWheel(classIdAll)
            });
          }
        }
        // 装備を外す (拠点): 壊れた装備 / 職業外ペット参照。
        for (const slot of ["weapon1", "weapon2",
            "head", "chest", "legs", "relic"]) {
          const item = eqAll[slot];
          if (!item) continue;
          const broken = item.durability != null &&
            Number(item.durability) <= 0;
          const strayPet = item.kind === "pet" &&
            classIdAll !== "trainer";
          if (!broken && !strayPet) continue;
          out.push({
            id: "unequip_base:" + slot, kind: "unequip_base",
            dur: 0.25, ev: 180,
            label: `装備を外す ${item.name || slot}`,
            reason: broken ? "耐久0の装備は性能が出ない"
              : "ペット装備はtrainer限定",
            act: () => strayPet
              ? (eqAll[slot] = null, g.persist?.(), true)
              : g.itemMoves?.unequipToBag?.(slot)
          });
          break;
        }
      }

      /* ----- 訓練場: 新しい装備構成を1回試してから出撃する -----
       * 開く→攻撃/射撃/魔法/パーツ着脱/倉庫武器入替→閉じるを
       * 1候補で完結させる (訓練中はスナップショット復元で
       * 消費・獲得なし)。同じ構成では繰り返さない。 */
      if (!g.save.raidActive && b.isFacilityBuilt?.("training") &&
          root.EFRTraining?.open && typeof document !== "undefined") {
        const signature = ["weapon1", "weapon2"].map(slot => {
          const w = eqAll[slot];
          return w ? w.name + ":" +
            (w.mods || []).map(m => m.id).join(",") : "-";
        }).join("|") + "#" + stashAll
          .filter(it => it?.kind === "weaponPart" ||
            it?.kind === "weapon" || it?.kind === "firearm")
          .map(it => it.name).join(",");
        const trained = ensureState()?.player?.trainedSignatures || [];
        if (!trained.includes(signature)) {
          out.push({
            id: "training_session", kind: "training_session",
            dur: 1, ev: 165, label: "訓練場で試す",
            reason: "新しい武器/パーツ構成を消費なしで確認する",
            act: () => {
              const training = root.EFRTraining;
              training.open();
              try {
                const click = selector => {
                  const btn = document.querySelector(selector);
                  if (btn && !btn.disabled) { uiTap(btn); return true; }
                  return false;
                };
                // 倉庫の強い武器と入れ替えて試す。
                const stashWeaponBtn = [...document.querySelectorAll(
                  "[data-training-stash]")][0];
                if (stashWeaponBtn) uiTap(stashWeaponBtn);
                click("[data-training-attack]");
                click("[data-training-fire]");
                document.querySelectorAll("[data-training-magic]")
                  .forEach(btn => uiTap(btn));
                click("[data-training-attach-part]");
                click("[data-training-remove-part]");
              } finally {
                training.close();
              }
              const st = ensureState();
              if (st) {
                if (!Array.isArray(st.player.trainedSignatures)) {
                  st.player.trainedSignatures = [];
                }
                st.player.trainedSignatures.push(signature);
                if (st.player.trainedSignatures.length > 20) {
                  st.player.trainedSignatures.splice(0,
                    st.player.trainedSignatures.length - 20);
                }
              }
              g.persist?.();
              return true;
            }
          });
        }
      }
    }
    // 待つ: 時間を進めてクラフト完成・作物の成長を回す。
    out.push({
      id: "wait", kind: "wait", dur: 6,
      ev: (b.craftingQueue?.() || []).length ? 80 : -50,
      label: "待つ (6h)", act: () => true
    });
    return out;
  }

  function observe() {
    const g = G(), b = B();
    return {
      profile: g?.profile || null, saveKey: g?.saveKey || null,
      cash: Number(b?.currency?.() || 0), worth: Math.round(worth()),
      clockHours: clockHours(), day: today(),
      stashCount: (g?.save?.stash || []).length,
      listings: (g?.save?.base?.market?.listings || []).length,
      craftQueue: (b?.craftingQueue?.() || []).length,
      jobId: g?.save?.player?.classId || null,
      level: g?.save?.player?.level || 1,
      xp: g?.save?.player?.xp || 0,
      escapes: g?.save?.escapes || 0,
      raidActive: !!g?.save?.raidActive,
      partner: (() => { const partner = partnerState();
        return partner ? { id: partner.id, goalKey: partner.goalKey,
          missing: partner.missing,
          missingShare: partner.missingShare } : null; })(),
      sharedStorage: isMikiProfile() ? sharedSummary() : null,
      purpose: (() => { const ps = purposeState();
        return { active: ps.active ? { id: ps.active.id,
          terminal: ps.active.terminal,
          beneficiary: ps.active.beneficiary,
          value: Math.round(ps.active.value * 1000) / 1000,
          currentStep: ps.active.currentStep?.label || null,
          steps: ps.active.steps.map(x => x.label) } : null,
          chains: ps.chains.map(c => ({ id: c.id,
            terminal: c.terminal, beneficiary: c.beneficiary,
            value: Math.round(c.value * 1000) / 1000,
            currentStep: c.currentStep?.label || null })) }; })()
    };
  }

  /* ---------- 1手: 予測→行動→反省 ---------- */
  function step() {
    if (!isMikiProfile()) {
      return { ok: false, refused: true,
        reason: "not miki profile (kiria save untouched)" };
    }
    const st = ensureState();
    if (!st) return { ok: false, refused: true, reason: "no save" };
    ensureEfr43Decider();
    // 小窓棚卸し (2026-12-25): 開いたまま画面を覆うのに自律側に
    // 処理が無かった小窓を、実ボタンの安全側で閉じる。
    // エラー小窓・確認小窓(キャンセル=安全側)・杖の手引き・
    // 結果画面(拠点へ戻る)。どれも自律では開かないが、開くと
    // 人のタッチと画面確認を塞ぎ続ける。
    if (typeof document !== "undefined") {
      const stray = [
        { el: document.getElementById("efrCommonErrorModal"),
          open: el => el && !el.hidden,
          btn: () => document.querySelector("[data-error-close]"),
          kind: "error_modal_close", label: "エラー小窓を閉じる" },
        { el: document.getElementById("efrConfirmModal"),
          open: el => el && !el.classList.contains("hidden"),
          btn: () => document.getElementById("efrConfirmCancel"),
          kind: "confirm_modal_cancel", label: "確認小窓をキャンセル" },
        { el: document.getElementById("efrStaffGuide"),
          open: el => !!el,
          btn: () => document.querySelector("[data-staff-guide-close]"),
          kind: "staff_guide_close", label: "杖の手引きを閉じる" },
        { el: document.getElementById("resultPanel"),
          open: el => el && !el.classList.contains("hidden") &&
            !G()?.save?.raidActive,
          btn: () => document.getElementById("returnBtn"),
          kind: "result_return", label: "拠点へ戻る" }
      ].find(x => x.open(x.el));
      if (stray) {
        const btn = stray.btn();
        if (btn && uiTap(btn)) {
          logEvent(stray.kind, {
            reason: "開いたまま画面を塞ぐ小窓を実ボタンで閉じる",
            confidence: 0.9, decidedBy: "scaffold" });
          return { ok: true, action: stray.label, kind: stray.kind,
            decidedBy: "scaffold" };
        }
      }
    }
    if (G()?.save?.raidActive) {
      // 再起動直後は探索再開ダイアログ待ちでゲームループが止まって
      // いる。プレイヤーの「再開する」と同じボタンを押してから進む
      // (押さないとraidTicksだけ進んで位置が凍る。2026-12-24実測)。
      if (!G().running && typeof document !== "undefined") {
        const resumeBtn = document.querySelector(".efrResumeGo");
        if (resumeBtn) {
          uiTap(resumeBtn);
          logEvent("raid_resume", { reason: "再開ダイアログを押して探索を再開",
            confidence: 0.9, decidedBy: "scaffold" });
          return { ok: true, action: "探索を再開", kind: "raid_resume",
            decidedBy: "scaffold" };
        }
      }
      return raidTick();
    }
    // 探索が終わったら探索中ウォッチドッグを次回へ持ち越さない。
    raidStuckExtract = false;
    raidStuckExtractUntil = 0;
    raidPosAnchor = null;
    raidPrevChoice = null;
    raidExtractWatch = null;
    raidSidestep = null;
    // 出撃開始待ちで待つ候補を焼かない (開始しなければ止めて申告)。
    if (explorePending) return { ok: false, reason: "explore_pending" };
    startAsPlayer();
    if ((G().save.escapes || 0) > (st.player.lastEscapes || 0)) {
      logEvent("escaped", { count: G().save.escapes,
        loot: (G().player?.loot || []).length });
      talk("escaped", { n: (G().player?.loot || []).length });
      st.player.lastEscapes = G().save.escapes;
    }
    if (st.startWorth == null) {
      st.startWorth = worth();
      st.startClockHours = clockHours();
    }
    const cands = candidates();
    if (!cands.length) return { ok: false, reason: "no candidates" };
    for (const cand of cands) {
      const pb = purposeBoostFor(cand);
      if (pb) {
        // 目的の今の一手が拠点で実行できる形なら、探索より先に
        // 進める。クラフトev81+目的98が探索450+別連鎖17に負け、
        // 素材が揃っても作らず出撃し続けた実測への修理。
        if ((window.EFRSpecTables.PURPOSE_READY_KINDS || [])
            .includes(cand.kind)) {
          cand.ev = Math.max(cand.ev, 560);
        }
        cand.ev += pb.boost;
        cand.purpose = { chainId: pb.chain.id,
          terminal: pb.chain.terminal,
          beneficiary: pb.chain.beneficiary,
          step: pb.chain.currentStep?.label || null,
          boost: pb.boost };
        cand.reason = `目的「${pb.chain.terminal}」のため: ` +
          `${pb.chain.currentStep?.label || ""}` +
          (cand.reason ? ` / ${cand.reason}` : "");
      }
      // 目的付き行動の予測は、目的なし行動のbiasで沈めない。
      // 実測では市場購入bias-370 (目的なし購入の資産減) が
      // 目的の設計図購入まで押し下げていた。式は同じで、
      // 較正の文脈だけ分ける。
      cand.biasKey = cand.purpose ? cand.kind + ":purpose" : cand.kind;
      const ks = kindState(st, cand.biasKey);
      // efr-choice-81/81-2接続: biasTrust = bias*n/(n+1)、
      // predicted = ev + (invest ? min(0,biasTrust) : biasTrust*0.5)。
      // 目的ブースト付き候補も投資として扱う (purposeInvest)。
      // evには目的ブーストが既に入っているため二重に足さない。
      const invest = INVEST_KINDS.has(cand.kind) || !!cand.purpose;
      const biasTrust = ks.bias * ks.n / (ks.n + 1);
      cand.predicted = cand.ev + (invest
        ? Math.min(0, biasTrust) : biasTrust * 0.5);
      cand.biasTrust = biasTrust;
      cand.invest = invest;
      cand.confidence = 1 / (1 + ks.sigma / 500);
    }
    let chosen = cands.find(cand => cand.kind === "loot_stash") || null;
    if (!chosen && decider) {
      try {
        const picked = decider({ type: "action_choice", goal: goal(), ...observe() },
          cands.map(({ id, kind, label, ev, predicted, confidence,
              reason }) =>
            ({ id, kind, label, ev, predicted, confidence,
              reason: reason || null })));
        const id = typeof picked === "string" ? picked : picked?.id;
        chosen = cands.find(cand => cand.id === id) || null;
      } catch { errors++; }
    }
    if (!chosen) {
      const epsilon = Math.max(0.05, 0.25 * Math.exp(-st.steps / 200));
      chosen = Math.random() < epsilon
        ? cands[Math.floor(Math.random() * cands.length)]
        : cands.reduce((a, cand) =>
            (cand.predicted > a.predicted ? cand : a), cands[0]);
    }
    // efr-choice-81接続: waitGate。目的候補がある、またはwaitより
    // 良い候補がある間はwaitを選ばない。
    let waitGateApplied = false;
    if (chosen.kind === "wait") {
      const nonWait = cands.filter(c => c.kind !== "wait");
      const bestNonWait = nonWait.reduce((a, cand) =>
        (!a || cand.predicted > a.predicted ? cand : a), null);
      if (bestNonWait && (bestNonWait.predicted > chosen.predicted ||
          nonWait.some(c => c.purpose))) {
        chosen = bestNonWait;
        waitGateApplied = true;
      }
    }
    // 目的の今の一手が拠点で実行できるのに、探索のUCB不確実性
    // ボーナスで出撃が勝つ形を止める (2026-12-24実測: 装備候補
    // predicted690/UCB0.976 < 探索462/UCB1.064)。
    // 目的不足素材の購入も今の一手。設計図購入だけ門に入れると、
    // ショップ基本素材 (布・木材・鉄くず・革) が買えるのに探索が
    // 勝ち続け、研究・施設強化の素材段で止まった (同日実測)。
    // 博物館展示も同じ形で目的の一手を塞ぐ (2026-12-25実測: 工房の
    // 革1がショップで買えて現金4803あるのに、博物館UCBが勝ち続けて
    // 両者とも革不足のまま探索を繰り返した)。博物館自身は門の対象
    // から外し、目的の一手がある間だけ展示を後回しにする。
    let purposeReadyGateApplied = false;
    if (chosen.kind === "explore_start" || chosen.kind === "wait" ||
        chosen.kind === "museum_exhibit") {
      // 目標施設での初回クラフトも今の一手として扱う。ev560の
      // 底上げだけでは、素材集め段の目的ブーストが乗った探索
      // (450+最大180) に負け続け、工作台を建てても一度も作らず
      // 探索を繰り返した (2026-12-26 wood_bootstrap_smoke FAIL)。
      const ready = cands.filter(cand => cand.firstCraft ||
        (cand.purpose &&
        cand.kind !== "museum_exhibit" &&
        (window.EFRSpecTables.PURPOSE_READY_KINDS_WITH_BUY || [])
          .includes(cand.kind)));
      if (ready.length) {
        chosen = ready.reduce((a, cand) =>
          cand.predicted > a.predicted ? cand : a);
        purposeReadyGateApplied = true;
      }
    }
    // 素材が揃った施設建設・強化の門: 候補は素材充足時しか出ない
    // 終端段なのに、evを760へ上げても彼女のUCBでは博物館
    // (predicted722+不確実性ボーナス) に負け続けた (2026-12-25実測:
    // 研究所readyのままsteps22→56、博物館展示と探索を繰り返し)。
    // 目標施設と目的連鎖の施設がずれていると目的ブーストも乗らない。
    // 戦利品仕分けと生存準備だけは先に済ませてよい。
    let facilityReadyGateApplied = false;
    if (chosen.kind !== "facility" && chosen.kind !== "loot_stash" &&
        !chosen.survival) {
      const fac = cands.find(cand => cand.kind === "facility");
      if (fac) {
        chosen = fac;
        facilityReadyGateApplied = true;
      }
    }
    // 生存準備の門: 空腹・水分不足・武器なしのまま出撃しない。
    // 準備候補 (飲食・装備・持込・食料/飲料/武器の購入) がある間は
    // 探索より先に進める (2026-12-25実測: food0/water0・装備空で
    // 出撃ev588が勝ち死亡→即出撃を繰り返し、脱出が増えなかった)。
    // 準備候補が無ければ従来どおり出撃する (詰み防止)。
    let survivalGateApplied = false;
    let prepDiag = null;
    if (chosen.kind === "explore_start" || chosen.kind === "wait") {
      const pNow = G().player || {};
      const eqNow = G().save?.equipment || {};
      const needPrep = Number(pNow.food ?? 100) < 40 ||
        Number(pNow.water ?? 100) < 40 ||
        (!eqNow.weapon1 && !eqNow.weapon2);
      if (needPrep) {
        const prep = cands.filter(cand => cand.survival ||
          window.EFRSpecTables.SURVIVAL_PREP_KINDS.includes(cand.kind));
        // 準備が要るのに候補ゼロで出撃する時は、候補一覧と
        // 店・市場の武器/素材在庫を記録する (2026-12-25不発火2件は
        // 候補一覧が無く原因を断定できなかった)。
        prepDiag = {
          food: Math.round(Number(pNow.food ?? 100)),
          water: Math.round(Number(pNow.water ?? 100)),
          weaponless: !eqNow.weapon1 && !eqNow.weapon2,
          cash: Math.round(Number(B()?.currency?.() || 0)),
          prepCount: prep.length,
          cands: cands.slice(0, 16).map(cand =>
            `${cand.kind}:${cand.label}:ev${Math.round(cand.ev)}` +
            (cand.survival ? ":survival" : "")),
          shop: (B()?.shopProducts?.() || [])
            .filter(p => p && !p.placeholder &&
              (p.item?.kind === "weapon" || p.item?.kind === "staff" ||
               p.name === "木材" || p.name === "鉄くず"))
            .map(p => `${p.name}:${p.price}:stock${p.stock}`),
          market: (M()?.npcListings?.(today()) || [])
            .filter(l => l && !l.bought &&
              (l.item?.kind === "weapon" || l.item?.kind === "staff" ||
               l.item?.name === "木材" || l.item?.name === "鉄くず"))
            .map(l => `${l.item.name}:${l.price}`)
        };
        if (prep.length) {
          chosen = prep.reduce((a, cand) =>
            cand.predicted > a.predicted ? cand : a);
          survivalGateApplied = true;
        }
      }
    }
    const before = worth();
    let acted = false;
    try {
      acted = chosen.act() !== false;
    } catch { errors++; }
    // 行動の所要時間だけ実ゲームの時計を進める (市場日送り・完成を含む)。
    try { GD()?.advanceTime?.(chosen.dur); } catch { errors++; }
    const delta = worth() - before;
    // 反省: kind別バイアス/sigmaを実測誤差で更新。
    const ks = kindState(st, chosen.biasKey || chosen.kind);
    const err = delta - chosen.predicted;
    // wait の delta は他行動の遅延結果 (市場売却等) なので bias に混ぜない。
    // 施設建設・研究・設計図は投資で delta が負になるのが正常。混ぜると
    // 2棟建てた時点で施設予測が探索を下回りチェーンが止まる (実測:
    // 工作台・調理台の後、研究所 ev400→予測294 < 探索300 で出撃を選んだ)。
    // efr-choice-81接続: biasNextは投資行動で更新しない
    // (目的ブースト付き候補の資産減をbiasへ混ぜない)。
    if (chosen.kind !== "wait" &&
        ((!INVEST_KINDS.has(chosen.kind) && !chosen.purpose) || !acted)) {
      ks.bias += 0.1 * err;
    }
    ks.sigma = Math.max(10, 0.9 * ks.sigma + 0.1 * Math.abs(err));
    ks.n++;
    st.steps++;
    st.scored++;
    st.absErr += Math.abs(err);
    if ((chosen.predicted > 0) === (delta > 0)) st.signHits++;
    st.mix[chosen.kind] = (st.mix[chosen.kind] || 0) + 1;
    if (chosen.purpose && !acted) {
      if (!st.purpose) st.purpose = { activeId: null, history: [],
        reflections: [] };
      st.purpose.reflections.push({ chainId: chosen.purpose.chainId,
        terminal: chosen.purpose.terminal, step: chosen.purpose.step,
        predicted: Math.round(chosen.predicted),
        delta: Math.round(delta),
        note: "この段で予測が外れた（実行失敗）",
        at: new Date().toISOString() });
      if (st.purpose.reflections.length > 20) {
        st.purpose.reflections.splice(0,
          st.purpose.reflections.length - 20);
      }
    }
    if (chosen.kind === "explore_start") {
      st.player.explorations = (st.player.explorations || 0) + 1;
      st.player.raidTicks = 0;
    }
    // 不足素材があるのに買わず出撃する時は、購入候補が候補一覧に
    // 居たか・目的印が付いたか・店価格を記録する (2026-12-25実測:
    // 両者とも工房の革1不足・現金あり・店基本素材に革があるのに
    // 購入せず探索を繰り返し、候補一覧が無く原因を断定できなかった)。
    let buyDiag = null;
    if (chosen.kind === "explore_start") {
      const gl = goal();
      const miss = gl?.missing || {};
      if (Object.keys(miss).length) {
        buyDiag = {
          goal: gl.key, missing: miss,
          cash: Math.round(Number(B()?.currency?.() || 0)),
          cands: cands.map(cand =>
            `${cand.kind}:${cand.label}:ev${Math.round(cand.ev)}` +
            (cand.purpose ? `:purpose=${cand.purpose.chainId}` : "")),
          shopMissing: (B()?.shopProducts?.() || [])
            .filter(p => p && miss[p.item?.name])
            .map(p => `${p.item.name}:${p.price}:stock${p.stock}`),
        };
      }
    }
    logEvent(chosen.kind, { action: chosen.label,
      reason: ((chosen.reason || chosen.buyReason)
        ? (chosen.reason || chosen.buyReason) + " / " : "") +
        "ev=" + Math.round(chosen.ev) + " predicted=" +
        Math.round(chosen.predicted),
      ...(chosen.buyName ? { name: chosen.buyName,
        price: chosen.buyPrice } : {}),
      confidence: Math.round(chosen.confidence * 1000) / 1000,
      delta: Math.round(delta), acted,
      ...(prepDiag ? { prepDiag } : {}),
      ...(buyDiag ? { buyDiag } : {}),
      decidedBy: survivalGateApplied ? "scaffold-survival-prep" :
        facilityReadyGateApplied ? "scaffold-facility-ready" :
        purposeReadyGateApplied ? "scaffold-purpose-ready" :
        waitGateApplied ? "scaffold-wait-gate" :
        chosen.kind === "loot_stash" ? "scaffold" :
        (decider === efr43Decider ? "miki-efr43" :
          decider ? "miki" : "scaffold") });
    if (chosen.kind === "craft") talk("craft",
      { name: chosen.label.replace("クラフト ", "") });
    if (chosen.kind === "facility") talk("facility",
      { name: chosen.label.replace(/施設(建設|強化) /, "") });
    st.history.push({
      step: st.steps, day: today(), action: chosen.label,
      predicted: Math.round(chosen.predicted),
      confidence: Math.round(chosen.confidence * 1000) / 1000,
      delta: Math.round(delta), acted,
      cash: Math.round(Number(B()?.currency?.() || 0)),
      worth: Math.round(worth())
    });
    if (st.history.length > HISTORY_CAP) {
      st.history.splice(0, st.history.length - HISTORY_CAP);
    }
    persistThrottled(false);
    return { ok: true, action: chosen.label, kind: chosen.kind,
      predicted: Math.round(chosen.predicted), delta: Math.round(delta),
      acted };
  }


  /* ---------- 経路追従: 既存の敵ナビ格子 (全障害物+扉対応・ヒープA*) を使う ----------
   * 旧実装は壁+建物だけの粗い格子A*を毎tick最大10本・線形探索で回し、
   * 建物を固体扱いして室内目標に届かず壁際で往復していた (2026-12-23実測:
   * raidTick 24ms・60秒で回収0・方向反転19回)。経路は目標が動いた時だけ
   * 再計算し、ウェイポイントは見通しで間引いて追う。 */
  let raidNav = null; // {points, index, tx, ty, version, tick}
  let raidCollectTarget = null;
  let raidAttackTarget = null;
  const raidCooldown = new Map();
  let raidTickCount = 0;
  let raidAnchor = null; // 詰まり検出の窓 {x, y, tick, strikes}
  let raidPrevChoice = null; // 候補フリップ防止 {kind, tx, ty, ev}
  let raidSidestep = null; // 詰まり脱出の横移動 {until, dx, dy} (方向は固定、交互反転しない)
  let raidPanelTicks = 0, raidPanelIdle = 0, raidPanelLoot = -1; // 調査画面の待ち
  let raidPanelCycle = null; // 同位置での戦利品小窓の開閉循環 {x,y,since}
  let raidCollectSince = null; // 同じ回収目標を追い始めた tick と回収数
  let raidPosAnchor = null; // 位置凍結ウォッチドッグ {x, y, tick}
  let raidStuckExtract = false; // 凍結したら脱出へ切り替える
  let raidStuckExtractUntil = 0; // 脱出判断を保持する tick 上限
  let raidExtractWatch = null; // 脱出口への接近が進まない検出 {exitId, bestDist, tick}
  const raidExitCooldown = new Map(); // 近づけない脱出口を一時的に外す
  let raidStuckDir = 0; // 凍結脱出の横移動方向 (8方向を回す)
  let raidSidestepNextTick = 0; // 横移動の後は経路追従へ戻す間隔
  let raidDoorApproach = null; // 横取り回避の扉への横ずらし接近 {until,x,y,doorKey,side}

  function navPathTo(p, tx, ty) {
    const grid = root.getEnemyNavigationGrid?.();
    const find = root.findEnemyNavigationPath;
    if (!grid || typeof find !== "function") return null;
    const cells = find(grid, p.x, p.y, tx, ty);
    if (!cells?.length) return null;
    return {
      points: cells.map(c => ({
        x: (c % grid.cols + 0.5) * grid.cellSize,
        y: (Math.floor(c / grid.cols) + 0.5) * grid.cellSize
      })),
      index: 0, tx, ty, version: grid.version, tick: raidTickCount
    };
  }
  function segmentClear(p, tx, ty) {
    const blockedFn = root.blocked;
    if (typeof blockedFn !== "function") return true;
    const d = Math.hypot(tx - p.x, ty - p.y);
    const steps = Math.max(1, Math.ceil(d / 6));
    for (let i = 1; i < steps; i++) {
      const x = p.x + (tx - p.x) * i / steps;
      const y = p.y + (ty - p.y) * i / steps;
      if (blockedFn({ x, y, r: 16, isPlayer: true })) return false;
    }
    return true;
  }
  // 目標までの経路長 (目標選択時にだけ呼ぶ。毎tickは呼ばない)。
  function pathLengthTo(p, tx, ty) {
    const nav = navPathTo(p, tx, ty);
    if (!nav) return Infinity;
    let len = 0, prev = p;
    for (const pt of nav.points) { len += Math.hypot(pt.x - prev.x, pt.y - prev.y); prev = pt; }
    return len + Math.hypot(tx - prev.x, ty - prev.y);
  }
  function steerTo(p, tx, ty) {
    const dist = Math.hypot(tx - p.x, ty - p.y);
    if (dist < 70 && segmentClear(p, tx, ty)) { raidNav = null; return { x: tx, y: ty }; }
    const grid = root.getEnemyNavigationGrid?.();
    const stale = !raidNav ||
      Math.hypot(tx - raidNav.tx, ty - raidNav.ty) > 48 ||
      (grid && raidNav.version !== grid.version) ||
      raidTickCount - raidNav.tick > 80;
    if (stale) raidNav = navPathTo(p, tx, ty);
    if (!raidNav?.points?.length) return { x: tx, y: ty };
    const pts = raidNav.points;
    // 通過済みウェイポイントを進める (近接 or 通り過ぎ)。
    while (raidNav.index < pts.length - 1) {
      const wp = pts[raidNav.index];
      const d = Math.hypot(wp.x - p.x, wp.y - p.y);
      const next = pts[raidNav.index + 1];
      const passed = (next.x - wp.x) * (p.x - wp.x) +
        (next.y - wp.y) * (p.y - wp.y) > 0 && d < 30;
      if (d < 14 || passed) raidNav.index++;
      else break;
    }
    // 見通しの効く範囲で一番遠いウェイポイントを狙い、格子の階段を消す。
    let aim = pts[raidNav.index];
    for (let i = raidNav.index + 1; i < pts.length; i++) {
      if (Math.hypot(pts[i].x - p.x, pts[i].y - p.y) > 150) break;
      if (!segmentClear(p, pts[i].x, pts[i].y)) break;
      aim = pts[i];
      raidNav.index = i;
    }
    if (raidNav.index >= pts.length - 1 &&
        Math.hypot(aim.x - p.x, aim.y - p.y) < 20) {
      return { x: tx, y: ty };
    }
    return aim;
  }
  // 閉扉が経路上にある時だけ開ける (開いた扉は二度と触らない)。
  function openDoorIfBlocking(p, tx, ty) {
    const g = G();
    for (const b of g?.world?.buildings || []) {
      const door = b.door;
      if (!door || door.open || (b.locked && !door.unlocked)) continue;
      const cx = door.x + door.w / 2, cy = door.y + door.h / 2;
      if (Math.hypot(cx - p.x, cy - p.y) > 54) continue;
      const targetInside = tx > b.x && tx < b.x + b.w && ty > b.y && ty < b.y + b.h;
      const playerInside = p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;
      if (targetInside === playerInside) continue;
      // interact は最寄り対象に当たる。扉の近くに死体/コンテナが
      // あると横取りされて戦利品小窓が開き、閉じても脱出のたびに
      // 開き直す輪になる (2026-12-30実測: みきが建物382の閉扉
      // 40手前で interact対象「漁る」のまま脱出2298・steps不変で
      // 45分停滞、inventory_close反復)。調べるボタンの表示が
      // 「扉を開ける」の時だけ interact する。
      let label = "";
      try {
        g.refreshInteraction?.();
        const btn = typeof document !== "undefined"
          ? document.getElementById("interactBtn") : null;
        label = btn?.textContent || "";
        if (label.includes("扉を開ける")) {
          g.interact?.();
          return { cx, cy, opened: true, label };
        }
      } catch { errors++; }
      // 表示が「漁る/調べる」等のまま interact しないだけでは、
      // 閉扉を押し続けて永久に開かない輪になる (2026-12-31実測:
      // ビービーが建物34の南壁閉扉前で表示「漁る」のまま
      // 脱出1638・steps9669が3窓不変、navIndex2固定)。
      // 扉は最寄り判定で+16の後回しがあるため、死体/コンテナから
      // 壁沿いに離れて扉中心へ寄り直す接近点を返す。
      return { cx, cy, opened: false, label,
        doorW: door.w, doorH: door.h, playerInside };
    }
    return null;
  }

  /* ---------- 探索中: プレイヤーとして自分で動く ---------- */
  function raidTick() {
    if (!isMikiProfile()) return { ok: false, refused: true };
    const g = G();
    if (!g?.save?.raidActive || !g.player) return { ok: false, reason: "not in raid" };
    const st = ensureState();
    const p = g.player;
    const hpRatio = (p.hp ?? 100) / Math.max(1, p.maxHp || 100);
    raidTickCount++;
    // 小窓が開いている間は意図して止まっている。戦利品の判明
    // 待ち (25〜70tick) を位置凍結に数えると、回収のたびに
    // 脱出判断へ切り替わって900tick保持され、探索が進まない
    // (2026-12-25実測: ビービー inventory_close 899件・
    // raid_stuck_extract 62件)。小窓中は錨を現在tickへ寄せる。
    // inventoryPanel単独の残留は意図した待ちではないので免除
    // しない。免除すると閉じられない/開き直す小窓で位置凍結
    // ウォッチドッグが毎tickリセットされ、脱出判断へ切り替わ
    // らず無期限に停滞する (2026-12-26実測: ビービー25分
    // inventory_close反復・脱出/steps不変)。戦利品待ちは
    // lootPanel側で免除される。
    const panelOpenNow = typeof document !== "undefined" && (
      ["lootPanel"].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains("hidden");
      }) ||
      root.EFRMissions?.isModalOpen?.() ||
      root.EFREvents?.isModalOpen?.());
    // 同じ場所で戦利品小窓の開閉が循環すると、免除が毎回錨を
    // リセットして位置凍結が永遠に発火しない (2026-12-27実測:
    // ビービー inventory_close 約18秒間隔で反復・脱出796のまま
    // raidTicks 15550)。同位置の小窓循環が180tickを超えたら
    // 免除を止め、強制的に閉じて脱出判断へ切り替える。
    if (!raidPanelCycle ||
        Math.hypot(p.x - raidPanelCycle.x, p.y - raidPanelCycle.y) > 25) {
      raidPanelCycle = { x: p.x, y: p.y, since: raidTickCount };
    }
    const panelCycleStuck = panelOpenNow &&
      raidTickCount - raidPanelCycle.since > 180;
    if (panelOpenNow && !panelCycleStuck) {
      raidPosAnchor = { x: p.x, y: p.y, tick: raidTickCount };
    }
    // 位置凍結ウォッチドッグ (2026-12-24実測: みきが探索目標へ
    // 向かう途中で位置が5分以上不変、既存の詰まり検出は候補の
    // 入れ替わりで窓がリセットされ発火しなかった)。候補や目標に
    // 依らず位置だけで見て、凍結したら脱出判断へ切り替える。
    if (raidStuckExtract &&
        raidTickCount > raidStuckExtractUntil) {
      raidStuckExtract = false;
      raidPosAnchor = { x: p.x, y: p.y, tick: raidTickCount };
    }
    if (!raidPosAnchor ||
        Math.hypot(p.x - raidPosAnchor.x, p.y - raidPosAnchor.y) > 25) {
      raidPosAnchor = { x: p.x, y: p.y, tick: raidTickCount };
      // 少し動いただけで脱出判断を解かない。解くと回収へ戻り、
      // また凍結して脱出へ戻る往復になる (2026-12-24実測:
      // みき collect→stuck_extract→extract の繰り返し)。
      // 脱出判断は探索終了か900tick経過まで保持する。
      if (raidStuckExtract) raidSidestep = null;
    } else if (raidTickCount - raidPosAnchor.tick >= 30) {
      if (!raidStuckExtract) {
        raidStuckExtract = true;
        raidStuckExtractUntil = raidTickCount + 900;
        raidNav = null; raidPrevChoice = null; raidAnchor = null;
        logEvent("raid_stuck_extract", {
          reason: "位置が30tick不変のため脱出へ切り替える",
          confidence: 0.9, decidedBy: "scaffold" });
      }
      // 脱出方向も塞がれている場合に備え、8方向の横移動を
      // 8tickごとに回して抜け道を探す (プレイヤーの壁際操作と同等。
      // hiddenページではタイマーが間引かれ1tick約2秒になる実測)。
      if ((!raidSidestep || raidTickCount >= raidSidestep.until) &&
          raidTickCount >= raidSidestepNextTick) {
        // 横移動を切れ目なく回すと経路追従を上書きし続け、
        // 錨の周りを往復するだけになる。8tick横へ逃げたら
        // 20tickは経路追従へ戻し、見通しの効く方向を優先する。
        const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0],
          [-1, -1], [0, -1], [1, -1]];
        let picked = null;
        for (let k = 0; k < dirs.length; k++) {
          const d = dirs[(raidStuckDir + k) % dirs.length];
          const dl = Math.hypot(d[0], d[1]) || 1;
          if (segmentClear(p, p.x + d[0] / dl * 50,
              p.y + d[1] / dl * 50)) { picked = d; break; }
        }
        const [sdx, sdy] = picked ||
          dirs[raidStuckDir % dirs.length];
        raidStuckDir++;
        const slen = Math.hypot(sdx, sdy) || 1;
        raidSidestep = { until: raidTickCount + 8,
          dx: sdx / slen, dy: sdy / slen };
        raidSidestepNextTick = raidTickCount + 28;
      }
    }
    // コンテナ/死体の調査画面: 判明した品の自動回収を待ってから閉じる。
    // 開いたままだと interact が全部塞がれて回収も脱出も進まない。
    const lootPanelEl = typeof document !== "undefined"
      ? document.getElementById("lootPanel") : null;
    if (lootPanelEl && !lootPanelEl.classList.contains("hidden")) {
      g.setMoveInput?.(0, 0);
      raidPanelTicks++;
      const lootNow = (p.loot || []).length;
      if (lootNow !== raidPanelLoot) {
        raidPanelLoot = lootNow;
        raidPanelIdle = 0;
      } else raidPanelIdle++;
      /* 戦利品パネル内の操作も候補化する (2026-12-24)。
       * パネル表示中は decider を通さない足場判断だが、実ボタン/
       * 実選択経由でプレイヤーと同じ面を使う。市場出品は無関係。
       * - strip_bag_swap: 判明した大きいバッグと入れ替え
       * - strip_to_loot: バッグが詰まったら安い素材を戻して空ける
       * - loot_settings: 調査停止/再開・自動回収しきい値の調整
       *   (OFF/−/＋/確定ボタン) */
      if (raidTickCount > (st.player.lastPanelActionTick ?? -999) + 40) {
        const panelDone = (kind, label) => {
          st.player.lastPanelActionTick = raidTickCount;
          st.player.raidTicks = (st.player.raidTicks || 0) + 1;
          st.player.lastRaidAction = label;
          st.player.lastRaidDebug = { kind,
            tx: Math.round(p.x), ty: Math.round(p.y),
            steerX: Math.round(p.x), steerY: Math.round(p.y),
            targetDist: 0, navIndex: null, navLen: null, strikes: null };
          logEvent(kind, { action: label, confidence: 0.65,
            decidedBy: "scaffold" });
          return { ok: true, action: label, kind,
            decidedBy: "scaffold", hp: p.hp,
            x: Math.round(p.x), y: Math.round(p.y) };
        };
        const clickStrip = (selection, action) => {
          if (!g.setItemStripSelection) return false;
          g.setItemStripSelection(selection);
          const btn = document.querySelector(
            `[data-strip-action="${action}"]`);
          if (!btn) return false;
          uiTap(btn);
          return true;
        };
        const lootItems = root.EFRItemUI?.surfaceItems?.("loot") || [];
        const identified = new Set(
          [...document.querySelectorAll(
            "[data-loot-index].efrLootIdentified")]
            .map(el => Number(el.dataset.lootIndex)));
        const curBackpackCap = Number(
          g.save.equipment?.backpack?.capacity || 20);
        const betterBag = lootItems.find((item, index) =>
          item?.kind === "backpack" &&
          Number(item.capacity || 0) > curBackpackCap &&
          identified.has(index));
        if (betterBag && clickStrip(
            { surface: "loot", item: betterBag }, "bagSwap")) {
          return panelDone("strip_bag_swap",
            `バッグ入れ替え ${betterBag.name}`);
        }
        const weightRatio = Number(g.carriedWeight?.() || 0) /
          Math.max(1, Number(g.backpackWeightCapacity?.() || 1));
        const junk = (p.loot || []).find(item => item &&
          item.kind === "material" && !goal().missing[item.name] &&
          Number(root.EFRBaseCore?.itemBasicValue?.(item) || 999) <= 30);
        const revealedValuable = lootItems.some((item, index) =>
          item && identified.has(index) &&
          Number(root.EFRBaseCore?.itemBasicValue?.(item) || 0) > 60);
        if (junk && revealedValuable &&
            ((p.loot || []).length >= 18 || weightRatio > 0.9) &&
            clickStrip({ surface: "bag", item: junk }, "toLoot")) {
          return panelDone("strip_to_loot",
            `安い素材をルートへ戻す ${junk.name}`);
        }
        const enemyDistPanel = Math.min(Infinity,
          ...(g.enemies || []).filter(e => !e.dead && e.hp > 0)
            .map(e => Math.hypot(e.x - p.x, e.y - p.y)));
        const pauseBtn = document.getElementById("lootPauseBtn");
        if (pauseBtn && !pauseBtn.disabled) {
          const pauseText = pauseBtn.textContent || "";
          if (enemyDistPanel < 110 && pauseText.includes("調査停止")) {
            uiTap(pauseBtn);
            return panelDone("loot_settings",
              "敵が近いので調査を一時停止");
          }
          if (enemyDistPanel > 220 && pauseText.includes("調査再開")) {
            uiTap(pauseBtn);
            return panelDone("loot_settings", "調査を再開");
          }
        }
        const threshold = g.save.autoCollectMinValue;
        const openEditor = () => {
          const editor = document.getElementById(
            "lootAutoCollectEditor");
          if (editor?.classList.contains("hidden")) {
            uiTap(document.getElementById("lootAutoCollectBtn"));
          }
          return editor && !editor.classList.contains("hidden");
        };
        if (weightRatio > 0.95 && threshold != null && openEditor()) {
          uiTap(document.getElementById("lootAutoCollectOffBtn"));
          return panelDone("loot_settings",
            "重量いっぱいなので自動回収をOFF");
        }
        if (weightRatio < 0.8 &&
            (threshold == null || Number(threshold) > 50) &&
            openEditor()) {
          // OFFからは＋、高過ぎる時は−を押してから1G以上へ確定。
          document.getElementById(threshold == null
            ? "lootAutoCollectPlusBtn" : "lootAutoCollectMinusBtn")
            ?.click();
          const input = document.getElementById(
            "lootAutoCollectInput");
          if (input) {
            input.value = "1";
            input.dispatchEvent(new Event("input", { bubbles: true }));
          }
          uiTap(document.getElementById("lootAutoCollectSetBtn"));
          return panelDone("loot_settings",
            "自動回収を1G以上に設定");
        }
      }
      if (panelCycleStuck) {
        uiTap(document.getElementById("closeLootBtn"));
        uiTap(document.getElementById("closeInventoryBtn"));
        if (!document.getElementById("inventoryPanel")
            ?.classList.contains("hidden")) {
          uiTap(document.getElementById("raidInspectBackdrop"));
        }
        if (!raidStuckExtract) {
          raidStuckExtract = true;
          raidStuckExtractUntil = raidTickCount + 900;
          raidNav = null; raidPrevChoice = null; raidAnchor = null;
          logEvent("loot_panel_stuck", {
            reason: "同位置で戦利品小窓の開閉が循環したため閉じて脱出へ切り替える",
            confidence: 0.9, decidedBy: "scaffold" });
        }
        raidPanelTicks = 0; raidPanelIdle = 0; raidPanelLoot = -1;
      } else if (raidPanelTicks > 70 ||
          (raidPanelTicks > 25 && raidPanelIdle > 20)) {
        uiTap(document.getElementById("closeLootBtn"));
        raidPanelTicks = 0; raidPanelIdle = 0; raidPanelLoot = -1;
      }
      st.player.raidTicks = (st.player.raidTicks || 0) + 1;
      st.player.lastRaidAction = "戦利品を調べる";
    st.player.lastRaidDebug = { kind: "loot_panel",
        tx: Math.round(p.x), ty: Math.round(p.y),
        steerX: Math.round(p.x), steerY: Math.round(p.y),
        targetDist: 0, navIndex: null, navLen: null, strikes: null };
      return { ok: true, action: "戦利品を調べる", kind: "loot_panel",
        decidedBy: "scaffold", hp: p.hp,
        x: Math.round(p.x), y: Math.round(p.y) };
    }
    raidPanelTicks = 0; raidPanelIdle = 0; raidPanelLoot = -1;
    // イベント小窓 (行商人/生存者): ミッション小窓と同じく
    // update() が早期returnして移動が全部塞がれる。候補経由で
    // 自分で開いた時はその場で閉じていたが、扉/回収/脱出の
    // interact横取りで開くと閉じる経路が無く凍結し得た
    // (2026-12-25棚卸し)。実ボタンの「立ち去る/後で」で閉じる。
    if (root.EFREvents?.isModalOpen?.() &&
        typeof document !== "undefined") {
      g.setMoveInput?.(0, 0);
      const btn = document.querySelector(
        '[data-event-action="close"]');
      if (!(btn && uiTap(btn))) {
        try { root.EFREvents.closeModal?.(); } catch { errors++; }
      }
      logEvent("event_modal_close", {
        reason: "イベント小窓が開いたまま移動を塞いでいたため閉じる",
        confidence: 0.9, decidedBy: "scaffold" });
      st.player.raidTicks = (st.player.raidTicks || 0) + 1;
      st.player.lastRaidAction = "イベント小窓を閉じる";
      return { ok: true, action: "イベント小窓を閉じる",
        kind: "event_modal_close", decidedBy: "scaffold", hp: p.hp,
        x: Math.round(p.x), y: Math.round(p.y) };
    }
    // インベントリ小窓の残留: 戦利品の「閉じる」(closeLootBtn)は
    // lootPanelだけ隠してinventoryPanelが開いたまま残り、以降
    // interact()が全部塞がれる (2026-12-25棚卸し。移動は塞が
    // れないが回収/扉/脱出の調べる操作が死ぬ)。戦利品が閉じて
    // いるのに残っていたら実ボタンの「閉じる」で閉じてから進む。
    if (typeof document !== "undefined") {
      const invEl = document.getElementById("inventoryPanel");
      if (invEl && !invEl.classList.contains("hidden")) {
        uiTap(document.getElementById("closeInventoryBtn"));
        // 閉じるタップが効いていないのに閉じた扱いにしない。
        // 残っていたら背景タップ (実UIの別経路) でも閉じを試す。
        if (!invEl.classList.contains("hidden")) {
          uiTap(document.getElementById("raidInspectBackdrop"));
        }
        logEvent("inventory_close", {
          reason: "戦利品を閉じた後に残ったインベントリ小窓を閉じる" +
            (invEl.classList.contains("hidden")
              ? "" : " (閉じ切れず残留)"),
          confidence: 0.9, decidedBy: "scaffold" });
      }
    }
    // ミッション小窓: 提示地点の近くで interact すると小窓が開き、
    // 開いたままだと移動入力が全部塞がれて位置凍結する
    // (2026-12-25実測: ビービーが18分以上凍結、posAnchorAge 655)。
    // イベント小窓と違い閉じる処理が無かった。実ボタンの
    // 「受注する」を押して閉じる (mission_accept候補と同じ面)。
    if (root.EFRMissions?.isModalOpen?.() &&
        typeof document !== "undefined") {
      g.setMoveInput?.(0, 0);
      const btn = document.querySelector(
        '[data-mission-action="accept"]');
      if (btn && uiTap(btn)) {
        logEvent("mission_accept", {
          reason: "ミッション小窓が開いたまま移動を塞いでいたため受注して閉じる",
          confidence: 0.9, decidedBy: "scaffold" });
      } else {
        try { root.EFRMissions.closeModal?.(); } catch { errors++; }
      }
      st.player.raidTicks = (st.player.raidTicks || 0) + 1;
      st.player.lastRaidAction = "ミッション受注";
      return { ok: true, action: "ミッション受注",
        kind: "mission_accept", decidedBy: "scaffold", hp: p.hp,
        x: Math.round(p.x), y: Math.round(p.y) };
    }
    // アイテム使用: HP低下で回復 (枠1)、MP低下でMP品 (枠2)。
    if (raidTickCount > (st.player.lastItemUseTick || 0) + 100 &&
        g.registerQuickUseSlot && g.useQuickUseSlot) {
      const mpRatio = (p.mp ?? 100) / Math.max(1, p.maxMP || 100);
      const wantUse = hpRatio < 0.45
        ? { slot: 0, kinds: ["heal"], why: "HP低下" }
        : mpRatio < 0.3
          ? { slot: 1, kinds: ["mpRestore"], why: "MP低下" }
          : null;
      if (wantUse) {
        const idx = (p.loot || []).findIndex(it =>
          it && wantUse.kinds.includes(it.kind));
        if (idx >= 0) {
          const name = p.loot[idx].name;
          try {
            g.registerQuickUseSlot(wantUse.slot, p.loot[idx]);
            if (g.useQuickUseSlot(wantUse.slot)) {
              st.player.lastItemUseTick = raidTickCount;
              logEvent("item_use", { name,
                hpRatio: Math.round(hpRatio * 100) / 100,
                reason: wantUse.why + ` (クイック${wantUse.slot + 1})`,
                confidence: 0.8 });
            }
          } catch { errors++; }
        }
      }
    }
    const cooled = (x, y) => (raidCooldown.get(
      Math.round(x / 96) + "," + Math.round(y / 96)) || 0) > raidTickCount;
    const enemies = (g.enemies || []).filter(e => !e.dead && e.hp > 0 && !cooled(e.x, e.y))
      .map(e => ({ e, d: Math.hypot(e.x - p.x, e.y - p.y) }))
      .sort((a, b) => a.d - b.d);
    const reachable = (x, y, buildingId) => {
      if (cooled(x, y)) return false;
      // 施錠建物の中の物は外から壁越しに張り付くだけなので除く。
      if (buildingId != null && p.inside?.id !== buildingId) {
        const b = (g.world?.buildings || []).find(bb => bb.id === buildingId);
        if (b?.locked && !b.door?.unlocked) return false;
      }
      return true;
    };
    // 回収対象は床アイテムだけではない。コンテナと倒した敵の死体が
    // 主な戦利品源で、床だけ見ていると回収ほぼ0になる (2026-12-23実測)。
    const buildingNameById = new Map((g.world?.buildings || [])
      .map(b => [b.id, b.name]));
    const items = [
      ...(g.items || []).filter(it => !it.taken &&
        reachable(it.x, it.y, it.buildingId))
        .map(it => ({ it, name: it.name || "アイテム" })),
      ...(g.containers || []).filter(cn => !cn.searched && !cn.explosive &&
        reachable(cn.x, cn.y, cn.buildingId))
        .map(cn => ({ it: cn, name: cn.type || "コンテナ",
          buildingName: buildingNameById.get(cn.buildingId) || null })),
      ...(g.enemies || []).filter(e => (e.dead || e.hp <= 0) &&
        !e.lootedByMiki && reachable(e.x, e.y, e.buildingId))
        .map(e => ({ it: e, name: "死体" })),
      // 木材不足の間は木も回収対象 (斧で伐採すると木材1-2)。
      // コンテナ抽選(約5%)だけでは工作台の木材2に届かなかった実測への対策。
      // ただし装備枠に斧が無い間は対象にしない (伐採が成立せず
      // sticky目標を追って諦める循環になる。2026-12-24)。
      ...(goal().missing["木材"] && equippedAxeSlot()
        ? (g.world?.trees || []).filter(t => !t.cut && reachable(t.x, t.y, null))
            .map(t => ({ it: t, name: "木材", tree: true }))
        : [])
    ]
      .map(o => ({ ...o, d: Math.hypot(o.it.x - p.x, o.it.y - p.y) }))
      .sort((a, b) => a.d - b.d);
    // 経路長での目標選択は掴み直す時だけ (毎tickのA*連打がfpsを殺していた)。
    const pickByPath = (arr, get) => {
      let best = null, bestLen = Infinity;
      for (const o of arr.slice(0, 8)) {
        const t = get(o);
        const len = pathLengthTo(p, t.x, t.y);
        if (len < bestLen) { bestLen = len; best = o; }
      }
      // 経路が無い目標 (閉扉の向こう等) を掴むと壁に張り付く。
      // 有限経路の目標が無ければ候補にしない。
      return Number.isFinite(bestLen) ? best : null;
    };
    const cands = [];
    // 脱出判断: 回収が溜まった / 長く探索した / HPが減ったら
    // 使える脱出口へ向かう (これが無いと探索が終わらない)。
    // 持込品 (回復・MP・弾薬) は回収数に数えない。数えると持込5点で
    // 出撃直後から脱出判断になり、目標資材の抽選前に帰り続ける
    // (2026-12-24実測: みき脱出19→24回でもガラス未入手)。
    const lootCount = (p.loot || []).filter(it =>
      it?.kind !== "heal" && it?.kind !== "mpRestore" &&
      it?.kind !== "ammo").length;
    const raidTicks = st.player.raidTicks || 0;
    // 目標資材が不足している間は回収を続ける (loot2で帰ると抽選回数が
    // 足りず木材が集まらなかった実測)。HP低下・長時間は従来通り脱出。
    const raidMissing = { ...goal().missing,
      ...purposeMissingMaterials() };
    const goalShort = Object.keys(raidMissing).length > 0;
    // バッグ内の目標/目的資材で不足が埋まったら帰る
    // (materialCountは倉庫のみ)。不足品そのものだけでなく、
    // 帰ればクラフトできる材料分も充足として数える
    // (2026-12-25実測: ビービーが銅板不足の材料・銅鉱石2を
    //  2回回収して銅板1枚分に届いたのに、脱出判定が銅板そのもの
    //  だけを見ていたため探索を続けて死亡し、銅鉱石を喪失した。
    //  材料はバッグ分＋倉庫分で数え、複数不足で同じ材料を
    //  二重に数えないよう消費しながら判定する。施設Lv・研究が
    //  足りず帰っても作れないレシピは充足に数えない)。
    const lootByName = {};
    for (const it of p.loot || []) {
      lootByName[it.name] = (lootByName[it.name] || 0) + (it.amount || 1);
    }
    const goalInLoot = (() => {
      if (!goalShort) return false;
      const recipes = root.EFRContentExpansion?.EXTRA_RECIPES
        || root.EFRContentExpansion?.__recipes || [];
      const unlocked = g.save.research?.unlocked || {};
      const lootPool = { ...lootByName };
      const stashPool = {};
      const stashOf = name => {
        if (!(name in stashPool)) {
          stashPool[name] = Number(B()?.materialCount?.(name) || 0);
        }
        return stashPool[name];
      };
      return Object.entries(raidMissing).every(([name, n]) => {
        const direct = Math.min(n, lootPool[name] || 0);
        lootPool[name] = (lootPool[name] || 0) - direct;
        let rest = n - direct;
        if (rest <= 0) return true;
        const r = recipes.find(x => x?.name === name && x.cost);
        if (!r) return false;
        if (r.researchable !== false && !unlocked[r.id]) return false;
        if (Number(B()?.facilityLevel?.(r.facility) ?? 0) <
            Number(r.level || 1)) return false;
        const craftable = Math.min(...Object.entries(r.cost)
          .map(([ing, c]) => Math.floor(
            ((lootPool[ing] || 0) + stashOf(ing)) / Number(c || 1))));
        if (craftable < rest) return false;
        for (const [ing, c] of Object.entries(r.cost)) {
          let need = rest * Number(c || 1);
          const fromLoot = Math.min(need, lootPool[ing] || 0);
          lootPool[ing] = (lootPool[ing] || 0) - fromLoot;
          need -= fromLoot;
          stashPool[ing] = stashOf(ing) - need;
        }
        return true;
      });
    })();
    const wantExtract = raidStuckExtract || goalInLoot ||
      (lootCount >= (goalShort ? 5 : 2)) ||
      raidTicks > 2400 || hpRatio < 0.55;
    if (wantExtract) {
      const exits = [];
      for (const pt of root.EFRMissions?.getConditionalExits?.() || []) {
        if (pt.kind === "light" && pt.weight != null &&
            pt.weight > pt.weightLimit) continue;
        if (pt.kind === "night" && !pt.isNight) continue;
        exits.push({ ...pt, exitKind: pt.kind });
      }
      const paid = root.EFRMissions?.getExtractionPoint?.();
      const credits = root.EFRMissions?.getRaidCredits?.() ?? 0;
      if (paid && credits >= paid.fee) {
        exits.push({ ...paid, id: "paid", exitKind: "paid" });
      }
      // 出口は直線距離でなく経路長で選ぶ。合図は60秒防衛が要るので
      // 即時脱出 (軽装/有料) を距離換算で優遇する。
      for (const ex of exits) {
        ex.pathLen = pathLengthTo(p, ex.x, ex.y);
        ex.score = ex.pathLen + (ex.exitKind === "signal" ? 1500 : 0);
      }
      exits.sort((a, b2) => a.score - b2.score);
      // 近づけずに往復した脱出口は一時的に外して次点へ向かう
      // (2026-12-24実測: ビービーが合図脱出口の周囲100px前後を
      //  数分往復し、位置凍結でもないため既存検出が発火しなかった)。
      const usableExits = exits.filter(ex =>
        (raidExitCooldown.get(ex.id) || 0) <= raidTickCount);
      const exitPool = usableExits.length ? usableExits : exits;
      if (exitPool.length && Number.isFinite(exitPool[0].pathLen)) {
        const ex = exitPool[0];
        // 目標材料を確保したら帰る判断を回収・攻撃より上に置く
        // (通常ev400台では至近の目標回収ev最大480に負け、確保後も
        //  探索を続ける形だった。2026-12-25銅鉱石喪失の経路)。
        const extractEv = goalInLoot ? 720
          : Math.round(400 * persona().extractEvScale);
        cands.push({ id: "extract", kind: "extract",
          label: "脱出口へ向かう (" + ex.exitKind + ")",
          ev: extractEv,
          predicted: extractEv,
          confidence: 0.65,
          reason: goalInLoot
            ? "目標材料を確保した。帰ってクラフト/施設強化する"
            : null,
          tx: ex.x, ty: ex.y, exitId: ex.id, exitKind: ex.exitKind,
          exitDist: Math.hypot(ex.x - p.x, ex.y - p.y) });
      }
    }
    if (enemies.length && hpRatio < 0.35) {
      cands.push({ id: "retreat", kind: "retreat", label: "撤退",
        ev: 350, predicted: 350, confidence: 0.7,
        tx: p.x + (p.x - enemies[0].e.x), ty: p.y + (p.y - enemies[0].e.y) });
    }
    if (items.length) {
      // 目標の固定: 最寄りが入れ替わるたびに行き先を変えると
      // どれにも着かない。掴んだアイテムが残る間はそれを追う。
      let sticky = items.find(({ it }) =>
        raidCollectTarget &&
        Math.hypot(it.x - raidCollectTarget.x, it.y - raidCollectTarget.y) < 4);
      if (sticky && !Number.isFinite(
          pathLengthTo(p, sticky.it.x, sticky.it.y))) sticky = null;
      // 同じ目標を35秒追って回収が増えなければ諦めて次へ
      // (壁際で往復し続ける実測への対策)。
      if (sticky && raidCollectSince &&
          raidTickCount - raidCollectSince.tick > 350 &&
          lootCount <= raidCollectSince.loot) {
        raidCooldown.set(Math.round(sticky.it.x / 96) + "," +
          Math.round(sticky.it.y / 96), raidTickCount + 600);
        sticky = null;
        raidCollectTarget = null;
        raidCollectSince = null;
      }
      const goalMissing = raidMissing;
      // 不足品の材料も探索で狙う (2026-12-25切り分け: 両者とも
      // 研究所Lv2不足は銅板1のみだが、探索目標は銅板だけで
      // 材料の銅鉱石は床の名前一致でも建物狙いでも対象外だった。
      // 銅板は工場プロファイルのみ、銅鉱石は工場・格納庫・施設に
      // 出るため、材料を狙わないと経路の大半を捨てている。
      // 脱出判定 (goalInLoot) は材料でクラフトできる分も充足と
      // 数える (2026-12-25: 材料だけ揃って探索を続け死亡した修理。
      // どちらか揃えば帰れる形)。
      const raidTargetMissing = { ...goalMissing };
      {
        const recipes = root.EFRContentExpansion?.EXTRA_RECIPES
          || root.EFRContentExpansion?.__recipes || [];
        for (const [name, count] of Object.entries(goalMissing)) {
          const r = recipes.find(x => x?.name === name && x.cost);
          if (!r) continue;
          for (const [ing, ingCount] of Object.entries(r.cost)) {
            raidTargetMissing[ing] = Math.max(
              raidTargetMissing[ing] || 0,
              Number(ingCount || 0) * Number(count || 0));
          }
        }
      }
      // コンテナは中身が抽選なので、目標資材が出る種別を優先する。
      // efr_loot.js の materialPool×materialChance から機械生成した
      // 上位4種 (2026-12-24: 繊維・布・医療素材などが表に無く、
      // 研究素材の繊維1不足でも出るコンテナを優先できなかった)。
      // 牛革・麻布・麻縄・活性炭はコンテナ抽選に無く、建物床アイテム
      // (名前一致) と購入・共有が入手経路。
      const CONTAINER_AFFINITY = {
        "木材": ["木箱", "箱", "棚", "書棚"],
        "鉄くず": ["工具箱", "部品棚", "ゴミ箱", "車"],
        "ガラス": ["ゴミ箱", "箱", "木箱", "棚"],
        "革": ["ロッカー", "箱", "木箱", "書棚"],
        "石材": ["木箱", "箱", "棚"],
        "繊維": ["ロッカー", "箱", "木箱", "書棚"],
        "布": ["ゴミ箱", "ロッカー", "薬品棚", "箱"],
        "医療素材": ["薬品棚", "隠しキャッシュ"],
        "医療繊維素材": ["薬品棚"],
        "医療テープ": ["薬品棚"],
        "滅菌ガーゼ": ["薬品棚"],
        "医療キット素材": ["薬品棚"],
        "化学薬品": ["薬品棚"],
        "プラスチック": ["ゴミ箱", "机", "箱", "木箱"],
        "ケーブル": ["車", "キャビネット", "机", "ドラム缶"],
        "接着剤": ["机", "棚", "ゴミ箱", "ロッカー"],
        "樹脂": ["ゴミ箱", "箱", "木箱", "棚"],
        "アルミ片": ["ゴミ箱", "車", "自販機", "ロッカー"],
        "ゴム片": ["車", "ゴミ箱", "ドラム缶", "ロッカー"],
        "電子部品": ["キャビネット", "机", "隠しキャッシュ", "金庫"],
        "バッテリー": ["車", "キャビネット", "机", "隠しキャッシュ"],
        "銅線": ["キャビネット", "机"],
        "絶縁材": ["キャビネット"],
        "コネクタ": ["キャビネット"],
        "ヒューズ": ["キャビネット", "車"],
        "ボルト": ["工具箱", "部品棚", "ドラム缶", "車"],
        "ネジ": ["工具箱", "部品棚", "ドラム缶", "車"],
        "釘": ["工具箱"],
        "金属板": ["ドラム缶", "車", "部品棚", "武器庫"],
        "金属パイプ": ["部品棚", "武器庫", "工具箱"],
        "歯車": ["部品棚", "武器庫", "工具箱"],
        "スプリング": ["部品棚", "武器庫", "工具箱"],
        "軸受": ["部品棚"],
        "モーター": ["ドラム缶", "部品棚", "車"],
        "ワイヤー": ["車", "工具箱"],
        "火薬": ["ドラム缶", "武器庫", "隠しキャッシュ", "工具箱"],
        "工具鋼": ["武器庫"],
        "研磨材": ["武器庫"],
        "高品質金属": ["金庫", "隠しキャッシュ"]
      };
      // 建物プロファイル抽選でしか出ない品は、その建物の
      // コンテナを狙う。生成物の88%は床でなくコンテナへ事前
      // 投入される (efr_expansion addWorldLoot) ため、床の
      // 名前一致だけでは抵抗器・リード線・銅板の経路の
      // 大半を狙えていなかった (2026-12-25切り分け: 実マップで
      // 抵抗器は床1・コンテナ内3、リード線はどちらにも0)。
      // 中身そのものは見ず、建物の種類だけを使う。
      const BUILDING_AFFINITY = {
        "抵抗器": ["研究棟", "事務所", "管理棟"],
        "リード線": ["研究棟"],
        "コンデンサ": ["研究棟", "事務所", "管理棟"],
        "銅板": ["工場"],
        "銅鉱石": ["工場", "格納庫", "施設"],
        "ガラス": ["研究棟", "事務所", "管理棟", "診療所"],
        "ケーブル": ["研究棟", "事務所", "管理棟", "整備室"],
        "プラスチック": ["研究棟", "事務所", "管理棟", "診療所"],
        // 工房Lv2素材 (2026-12-25切り分け: 獣皮は民家プロファイル
        // のみ、牛革は民家・住宅、麻縄は倉庫のみなのに表に無く、
        // 両者共通の律速なのに建物狙いが効いていなかった)。
        "獣皮": ["民家"],
        "牛革": ["民家", "住宅"],
        "麻縄": ["倉庫"],
        "革": ["民家", "住宅", "倉庫"]
      };
      const goalItems = items.filter(o => raidTargetMissing[o.name] ||
        Object.keys(raidTargetMissing).some(m =>
          (CONTAINER_AFFINITY[m] || []).includes(o.name) ||
          (o.buildingName &&
            (BUILDING_AFFINITY[m] || []).includes(o.buildingName))));
      // 不足品そのもの (建物床アイテム) を、抽選コンテナより先に
      // 狙う。抵抗器・リード線・銅板はコンテナ抽選に無く床だけが
      // 経路なのに、距離順の先頭8件に埋もれて選ばれなかった
      // (2026-12-24実測: 研究所Lv2素材が集まらない律速)。
      const exactItems = items.filter(o => raidTargetMissing[o.name]);
      const target = sticky
        || (exactItems.length ? pickByPath(exactItems, o => o.it) : null)
        || (goalItems.length ? pickByPath(goalItems, o => o.it) : null)
        || pickByPath(items, o => o.it);
      if (target && (!raidCollectSince ||
          Math.hypot(target.it.x - raidCollectSince.x,
            target.it.y - raidCollectSince.y) > 4)) {
        raidCollectSince = { x: target.it.x, y: target.it.y,
          tick: raidTickCount, loot: lootCount };
      }
      if (!target) { raidCollectTarget = null; }
      else raidCollectTarget = { x: target.it.x, y: target.it.y };
      if (target) {
      // 回収は攻撃より優先する (敵が至近の時だけ迎撃が上)。
      // 旧evでは攻撃145-170 > 回収80-130 で回収候補が一度も選ばれなかった。
      const collectEv = Math.round((target.d < 220 ? 300 : 190) *
        persona().collectEvScale)
        + (raidTargetMissing[target.name] ? 150 : 0);
      cands.push({ id: "collect", kind: "collect", label: "回収 " + target.name,
        ev: collectEv, predicted: collectEv, confidence: 0.6,
        tx: target.it.x, ty: target.it.y, itemDist: target.d,
        targetRef: target.it });
      }
    } else raidCollectTarget = null;
    const nearEnemy = enemies.find(({ e }) =>
      raidAttackTarget && e === raidAttackTarget) ||
      (enemies[0]?.d < 180 ? pickByPath(enemies, o => o.e) : null);
    if (nearEnemy && nearEnemy.d < 220 && hpRatio >= 0.35) {
      raidAttackTarget = nearEnemy.e;
      const atkEv = Math.round((nearEnemy.d < 70 ? 320 :
        nearEnemy.d < 90 ? 170 : 145) * persona().attackEvScale);
      cands.push({ id: "attack", kind: "attack", label: "攻撃",
        ev: atkEv, predicted: atkEv, confidence: 0.55,
        tx: nearEnemy.e.x, ty: nearEnemy.e.y, enemyDist: nearEnemy.d });
    } else raidAttackTarget = null;
    // ミッション受注: 提示地点へ行き、近づいたら受注する
    // (プレイヤーの interact→受注ボタンと同じ距離条件48)。
    for (const offer of root.EFRMissions?.getOffers?.() || []) {
      const d = Math.hypot(offer.x - p.x, offer.y - p.y);
      if (d > 900) continue;
      cands.push({ id: "mission_accept:" + offer.id,
        kind: "mission_accept", label: "ミッション受注 " + offer.kind,
        ev: 200, predicted: 200, confidence: 0.6,
        reason: `報酬${offer.reward || ""}の任務を受ける`,
        tx: offer.x, ty: offer.y, missionId: offer.id,
        missionDist: d });
      break;
    }
    // リロード: 銃の装填が減り、予備弾があり、リロード中でない時。
    {
      const raw = g.save.equipment?.["weapon" + (g.activeWeaponSlot || 1)];
      const w = g.equippedWeapon?.();
      const reloading = root.EFRCombat?.reloadRatio?.() != null;
      if (raw?.kind === "firearm" && w?.kind === "firearm" && !reloading) {
        const mag = Math.max(1, Number(raw.magSize || w.magSize || 1));
        const loaded = Number(raw.ammo || 0);
        const reserve = (p.loot || []).some(it =>
          it?.kind === "ammo" && it.ammoType === w.ammoType &&
          Number(it.amount || 0) > 0);
        if (loaded < mag && reserve) {
          cands.push({ id: "reload", kind: "reload", label: "リロード",
            ev: loaded <= 0 ? 330 : 150,
            predicted: loaded <= 0 ? 330 : 150, confidence: 0.75,
            reason: `装填${loaded}/${mag}。撃てる状態に戻す`,
            tx: p.x, ty: p.y });
        }
      }
    }
    // 近接必殺: 戦士 (melee) 職業ゲート + 近接武器 + CD明け + 敵至近。
    const meleeTarget = enemies[0]?.d < 90 ? enemies[0] : null;
    if (meleeTarget &&
        typeof g.useMeleeSpecial === "function" &&
        g.meleeSpecialAvailable?.()) {
      const spec = g.meleeSpecialOf?.(g.equippedWeapon?.());
      const cd = spec ? Number(p.meleeSpecialCds?.[spec.kind] || 0) : 1;
      if (spec && cd <= 0) {
        cands.push({ id: "melee_special", kind: "melee_special",
          label: "近接必殺", ev: 340, predicted: 340, confidence: 0.7,
          reason: "戦士の必殺。敵が至近でCD明け",
          tx: meleeTarget.e.x, ty: meleeTarget.e.y,
          enemyDist: meleeTarget.d });
      }
    }
    // 武器切替: もう片方の枠が今の状況で明確に強い時。
    {
      const cur = g.activeWeaponSlot || 1;
      const other = cur === 1 ? 2 : 1;
      const dist = enemies[0]?.d ?? null;
      const curScore = raidWeaponScore(cur, dist);
      const otherScore = raidWeaponScore(other, dist);
      if (otherScore > curScore * 1.25 + 5) {
        const w = g.save.equipment?.["weapon" + other];
        cands.push({ id: "weapon_switch:" + other,
          kind: "weapon_switch",
          label: `武器切替 ${w?.name || ("武器" + other)}`,
          ev: 165, predicted: 165, confidence: 0.65,
          reason: w?.magicStaff ? "杖の方が今の距離・MPで強い"
            : w?.kind === "firearm" ? "銃の方が今の距離で強い"
            : w?.kind === "throwable" ? "投擲で一気に削る"
            : "近接の方が今の距離で強い",
          tx: p.x, ty: p.y, weaponSlot: other });
      }
    }
    // 探索中の換装: バッグの装備が今より強い時 (敵が遠い時のみ)。
    if (!enemies.length || enemies[0].d > 160) {
      const eq = g.save.equipment || {};
      let bestSwap = null;
      (p.loot || []).forEach(item => {
        const slot = equipSlotOf(item);
        if (!slot) return;
        if (slot === "weapon") {
          for (const n of [1, 2]) {
            const cur = eq["weapon" + n];
            // 木材不足の間、唯一の装備斧は強い武器で外さない。
            if (goal().missing["木材"] && isAxeItem(cur) &&
                !isAxeItem(item) &&
                !isAxeItem(eq["weapon" + (n === 1 ? 2 : 1)])) continue;
            const gain = weaponScore(item) -
              (cur ? weaponScore(cur) : 0);
            if (gain > 8 && (!bestSwap || gain > bestSwap.gain)) {
              bestSwap = { item, slotName: "weapon" + n, gain };
            }
          }
        } else {
          const cur = eq[slot];
          const gain = armorScore(item) - (cur ? armorScore(cur) : 0);
          if (gain > 8 && (!bestSwap || gain > bestSwap.gain)) {
            bestSwap = { item, slotName: slot, gain };
          }
        }
      });
      // 木材不足でバッグに斧、装備枠に斧なし: 強さで劣っても
      // 伐採手段として換装する (弱い方の枠へ)。
      if (!bestSwap && goal().missing["木材"] && !equippedAxeSlot()) {
        const bagAxe = (p.loot || []).find(isAxeItem);
        if (bagAxe) {
          const slot = !eq.weapon1 ? 1 : !eq.weapon2 ? 2
            : weaponScore(eq.weapon1) <= weaponScore(eq.weapon2) ? 1 : 2;
          bestSwap = { item: bagAxe, slotName: "weapon" + slot,
            gain: 0, bootstrapAxe: true };
        }
      }
      if (bestSwap) {
        cands.push({ id: "equip_raid:" + bestSwap.slotName,
          kind: "equip_raid",
          label: `換装 ${bestSwap.item.name}`,
          ev: bestSwap.bootstrapAxe ? 320 : 175,
          predicted: bestSwap.bootstrapAxe ? 320 : 175,
          confidence: 0.65,
          reason: bestSwap.bootstrapAxe
            ? "木材不足。伐採できるよう斧に換装する"
            : "拾った装備の方が今より強い",
          tx: p.x, ty: p.y,
          swapItem: bestSwap.item, swapSlot: bestSwap.slotName });
      }
    }
    const grid = root.getEnemyNavigationGrid?.();
    const worldW = grid ? grid.cols * grid.cellSize : 4800;
    const worldH = grid ? grid.rows * grid.cellSize : 2700;
    const quad = [[0.75, 0.3], [0.75, 0.7], [0.3, 0.7], [0.3, 0.3]][
      Math.floor(raidTicks / 600) % 4];
    /* ---------- 探索中の未カバー行動の候補化 (2026-12-24) ----------
     * ペット指示/能力/回収ONOFF (trainerゲート)・野生ペット逃がし・
     * イベント (行商人売買/生存者治療/護衛)・釣り・情報バー使用
     * (投擲/設置/ランタン/治療)・装備外し・クイック解除。
     * 実行は下の kind 別分岐で実API/実UIボタン経由。行商人への
     * 売却は購入品・目標資材・装備・回復・鍵・設計図を除く
     * (crafted品の出品だけが全員共通で不可)。 */
    {
      const bag = p.loot || [];
      const classId = g.save.player?.classId;
      // ペット: trainer のみ (setCommand/useAbility 自体がゲート)。
      const petApi = root.EFRPet;
      const equippedPets = classId === "trainer"
        ? (petApi?.equippedAnimals?.() || []) : [];
      for (const { animal } of equippedPets.slice(0, 1)) {
        const command = animal.command || "follow";
        const desired = enemies[0]?.d < 220 ? "attack"
          : wantExtract || hpRatio < 0.4 ? "follow"
          : command === "attack" ? "wait" : "follow";
        if (desired !== command) {
          cands.push({ id: "pet_command:" + desired,
            kind: "pet_command",
            label: `ペット指示 ${desired}`,
            ev: desired === "attack" ? 210 : 170,
            predicted: desired === "attack" ? 210 : 170,
            confidence: 0.65,
            reason: desired === "attack" ? "敵が近い。ペットも攻撃へ"
              : desired === "wait" ? "敵が遠い。待機させて暴走を止める"
              : "脱出/回復優先。ペットを付いてこさせる",
            tx: p.x, ty: p.y, petId: animal.id, command: desired });
        }
        if (enemies[0]?.d < 170 &&
            raidTickCount > (st.player.lastPetAbilityTick ?? -999) + 200) {
          cands.push({ id: "pet_ability", kind: "pet_ability",
            label: "ペット能力", ev: 265, predicted: 265,
            confidence: 0.6, reason: "敵が近い。ペット能力を使う",
            tx: p.x, ty: p.y, petId: animal.id });
        }
        if (petApi?.canPetFetch?.(animal) &&
            petApi.petFetchEnabled?.(animal) === false) {
          cands.push({ id: "pet_fetch:on", kind: "pet_fetch",
            label: "ペット回収ON", ev: 155, predicted: 155,
            confidence: 0.65,
            reason: "運搬できるペットの回収がOFFになっている",
            tx: p.x, ty: p.y, petId: animal.id });
        }
      }
      // 野生ペット逃がし: 所持上限モーダルが出ている時だけ。
      if (typeof document !== "undefined") {
        const releaseNew = document.querySelector(
          "[data-wild-release-new]");
        if (releaseNew) {
          cands.push({ id: "wild_release:new", kind: "wild_release",
            label: "捕まえた野生ペットを逃がす",
            ev: 310, predicted: 310, confidence: 0.7,
            reason: "所持上限。既存の育てた個体を優先する",
            tx: p.x, ty: p.y, releaseWhich: "new" });
          const existingBtns = [...document.querySelectorAll(
            "[data-wild-release-existing]")];
          if (existingBtns.length) {
            cands.push({ id: "wild_release:existing",
              kind: "wild_release",
              label: "既存ペットを逃がして入れ替える",
              ev: 120, predicted: 120, confidence: 0.5,
              reason: "新しい個体を残す選択肢 (通常は選ばない)",
              tx: p.x, ty: p.y, releaseWhich: "existing" });
          }
        }
      }
      // イベント: 行商人 (売買)・生存者 (治療/護衛)。
      {
        const eventsApi = root.EFREvents;
        const eventState = eventsApi?.getState?.() || {};
        const credits = Number(
          root.EFRMissions?.getRaidCredits?.() || 0);
        for (const target of eventsApi?.getInteractables?.() || []) {
          const d = Math.hypot(target.x - p.x, target.y - p.y);
          if (d > 1200) continue;
          if (target.type === "eventMerchant") {
            const stock = eventState.merchant?.stock || [];
            const buyIndex = stock.findIndex(entry => {
              if (!entry || entry.sold || credits < entry.price) {
                return false;
              }
              const item = entry.item || {};
              return item.kind === "heal" || item.kind === "mpRestore" ||
                item.kind === "blueprint" || !!goal().missing[item.name];
            });
            if (buyIndex >= 0) {
              cands.push({ id: "event_buy:" + buyIndex,
                kind: "event_buy",
                label: `行商人から買う ${stock[buyIndex].item.name}`,
                ev: 215, predicted: 215, confidence: 0.6,
                reason: "回復/設計図/目標資材。クレジットで買える",
                tx: target.x, ty: target.y,
                eventType: target.type, eventDist: d,
                eventIndex: buyIndex });
            }
            const sellIndex = bag.findIndex(item => item &&
              item.kind === "material" &&
              !goal().missing[item.name] &&
              !item.sellProtected &&
              Number(root.EFRBaseCore?.itemBasicValue?.(item) || 0) >= 40);
            if (sellIndex >= 0) {
              cands.push({ id: "event_sell:" + sellIndex,
                kind: "event_sell",
                label: `行商人へ売る ${bag[sellIndex].name}`,
                ev: 185, predicted: 185, confidence: 0.6,
                reason: "不要素材をクレジット化する",
                tx: target.x, ty: target.y,
                eventType: target.type, eventDist: d,
                eventIndex: sellIndex });
            }
          } else if (target.type === "eventSurvivor") {
            if (bag.some(item => item?.name === "包帯")) {
              cands.push({ id: "event_heal", kind: "event_heal",
                label: "生存者を治療", ev: 235, predicted: 235,
                confidence: 0.7,
                reason: "包帯で治療して報酬と恩返しを得る",
                tx: target.x, ty: target.y,
                eventType: target.type, eventDist: d });
            }
            if (hpRatio > 0.55 && !wantExtract) {
              cands.push({ id: "event_escort", kind: "event_escort",
                label: "生存者を護衛", ev: 225, predicted: 225,
                confidence: 0.6,
                reason: "脱出口まで連れて行けば大きな報酬",
                tx: target.x, ty: target.y,
                eventType: target.type, eventDist: d });
            }
          }
        }
        // 護衛中は脱出を優先させる (生存者を置いていかない)。
        if (eventState.survivor?.mode === "following") {
          const extract = cands.find(c => c.kind === "extract");
          if (extract) { extract.ev += 120; extract.predicted += 120; }
        }
      }
      // 釣り: fishBtn の表示が状態 (釣りをする/待ってる/今だ)。
      if (typeof document !== "undefined") {
        const fishBtn = document.getElementById("fishBtn");
        if (fishBtn && !fishBtn.hidden && !fishBtn.disabled) {
          const text = fishBtn.textContent || "";
          const phase = /今だ|大物/.test(text) ? "bite"
            : /待ってる/.test(text) ? "waiting" : "idle";
          if (phase !== "idle" ||
              (!enemies.length || enemies[0].d > 200) &&
                hpRatio > 0.5 && !wantExtract) {
            const ev = phase === "bite" ? 360
              : phase === "waiting" ? 270 : 145;
            cands.push({ id: "fish:" + phase, kind: "fish",
              label: phase === "bite" ? "釣り上げる"
                : phase === "waiting" ? "アタリを待つ" : "釣りをする",
              ev, predicted: ev, confidence: 0.65,
              reason: phase === "bite" ? "アタリ中。今合わせる"
                : phase === "waiting" ? "待ち中に押すとやめてしまう"
                : "水辺で食料を釣る",
              tx: p.x, ty: p.y, fishPhase: phase });
          }
        }
      }
      // 情報バー使用: 投擲/設置/ランタン/治療品。
      {
        let useCand = null;
        const throwable = bag.find(item => item?.kind === "throwable");
        const placeable = bag.find(item => item?.kind === "placeable");
        const lantern = bag.find(item => item?.lantern === true);
        const bandage = bag.find(item => item?.name === "包帯");
        const splint = bag.find(item =>
          item?.name === "添え木" || item?.name === "副木");
        if (p.bleeding && bandage) {
          useCand = { item: bandage, ev: 330,
            why: "出血中。包帯で止血する" };
        } else if (p.legInjury && splint) {
          useCand = { item: splint, ev: 320,
            why: "脚を痛めている。添え木で治す" };
        } else if (throwable && enemies[0] &&
            enemies[0].d >= 70 && enemies[0].d <= 230) {
          useCand = { item: throwable, ev: 245,
            why: "敵の群れへ投擲で一気に削る",
            aimX: enemies[0].e.x, aimY: enemies[0].e.y };
        } else if (placeable && enemies[0]?.d < 150 && hpRatio < 0.6) {
          useCand = { item: placeable, ev: 230,
            why: "設置物で追撃を止める",
            aimX: enemies[0].e.x, aimY: enemies[0].e.y };
        } else if (lantern && typeof g.raidIsNight === "function") {
          const night = !!g.raidIsNight();
          if (night && !lantern.lit) {
            useCand = { item: lantern, ev: 205,
              why: "夜間。ランタンを灯す" };
          } else if (!night && lantern.lit) {
            useCand = { item: lantern, ev: 120,
              why: "昼間。ランタンを消して電池を温存" };
          }
        }
        if (useCand) {
          cands.push({ id: "strip_use:" + useCand.item.name,
            kind: "strip_use",
            label: `使う ${useCand.item.name}`,
            ev: useCand.ev, predicted: useCand.ev, confidence: 0.65,
            reason: useCand.why, tx: p.x, ty: p.y,
            useItem: useCand.item,
            aimX: useCand.aimX, aimY: useCand.aimY });
        }
      }
      // 装備を外す (探索中): 壊れた装備をバッグへ。
      if (!enemies.length || enemies[0].d > 160) {
        const eq = g.save.equipment || {};
        for (const slot of ["weapon1", "weapon2",
            "head", "chest", "legs", "relic"]) {
          const item = eq[slot];
          if (!item || item.durability == null ||
              Number(item.durability) > 0) continue;
          cands.push({ id: "strip_unequip:" + slot,
            kind: "strip_unequip",
            label: `壊れた装備を外す ${item.name || slot}`,
            ev: 175, predicted: 175, confidence: 0.65,
            reason: "耐久0は性能が出ない。バッグへ戻す",
            tx: p.x, ty: p.y, unequipSlot: slot });
          break;
        }
      }
      // クイック解除: 枠の役割と逆に登録されている時だけ。
      {
        const slots = g.save.quickUseSlots || [];
        for (let s = 0; s < 2; s++) {
          const def = slots[s];
          if (!def) continue;
          const wantKind = s === 0 ? "heal" : "mpRestore";
          if (def.kind === wantKind) continue;
          const item = bag.find(it => it &&
            it.name === def.name && it.kind === def.kind);
          if (!item) continue;
          cands.push({ id: "quick_clear:" + (s + 1),
            kind: "quick_clear",
            label: `クイック${s + 1}を解除`,
            ev: 135, predicted: 135, confidence: 0.6,
            reason: `枠${s + 1}は${s === 0 ? "回復" : "MP"}用に空ける`,
            tx: p.x, ty: p.y, clearSlot: s + 1, clearItem: item });
          break;
        }
      }
    }
    cands.push({ id: "explore", kind: "explore", label: "探索を進める",
      ev: 40, predicted: 40, confidence: 0.5,
      tx: worldW * quad[0], ty: worldH * quad[1] });
    let chosen = cands.reduce((a, c) => (c.ev > a.ev ? c : a), cands[0]);
    let decidedBy = "scaffold";
    if (decider) {
      try {
        const picked = decider({ type: "raid_choice", hpRatio,
          enemyDist: enemies[0]?.d ?? null, itemDist: items[0]?.d ?? null },
          cands.map(({ id, kind, label, ev, predicted, confidence,
              reason }) =>
            ({ id, kind, label, ev, predicted, confidence,
              reason: reason || null })));
        const id = typeof picked === "string" ? picked : picked?.id;
        const hit = cands.find(c => c.id === id);
        if (hit) { chosen = hit; decidedBy = decider === efr43Decider ? "miki-efr43" : "miki"; }
      } catch { errors++; }
    }
    // 候補フリップ防止は操舵層として decider 経路にも効かせる
    // (efr43のUCB値は候補間で近く、距離変化で毎tick入れ替わって往復した)。
    if (raidPrevChoice) {
      const prev = cands.find(c => c.kind === raidPrevChoice.kind &&
        Math.hypot(c.tx - raidPrevChoice.tx, c.ty - raidPrevChoice.ty) < 96);
      const instant = ["reload", "melee_special", "weapon_switch",
        "equip_raid",
        // mission_acceptは提示地点への移動を伴うため即時系ではない。
        // 例外にすると回収evの段差 (距離220) で毎tick入れ替わり、
        // ビービーが棚と提示地点の間で往復した (2026-12-24実測)。
        // 2026-12-24: 即時系はフリップ防止の対象外。
        "pet_command", "pet_ability", "pet_fetch", "wild_release",
        "event_buy", "event_sell", "event_heal", "event_escort",
        "fish", "strip_use", "strip_unequip", "quick_clear"];
      if (prev && chosen !== prev && chosen.ev < prev.ev + 25 &&
          chosen.kind !== "retreat" && prev.kind !== "extract" &&
          !instant.includes(chosen.kind) &&
          !instant.includes(prev.kind)) {
        chosen = prev;
        if (decider) decidedBy = "scaffold-hysteresis";
      }
    }
    // 目標材料確保後の探索継続を止める門: decider/フリップ防止が
    // 回収・探索・ミッション受注を選んでも、脱出口候補があれば
    // 帰る側へ寄せる。攻撃・撤退・回復等の生存行動は止めない
    // (敵至近の一手の後に次tickで脱出へ戻る)。
    if (goalInLoot &&
        window.EFRSpecTables.EXPLORE_CONTINUE_KINDS.includes(chosen.kind)) {
      const extractCand = cands.find(c => c.kind === "extract");
      if (extractCand) {
        chosen = extractCand;
        decidedBy = "scaffold-goal-secured";
      }
    }
    raidPrevChoice = { kind: chosen.kind, tx: chosen.tx, ty: chosen.ty, ev: chosen.ev };
    // 脱出口接近ウォッチドッグ: 300tick接近が進まなければその出口を
    // 一時的に外す (動いてはいる往復は位置凍結検出に掛からない)。
    if (chosen.kind === "extract" && chosen.exitId) {
      if (!raidExtractWatch ||
          raidExtractWatch.exitId !== chosen.exitId ||
          chosen.exitDist < raidExtractWatch.bestDist - 20) {
        raidExtractWatch = { exitId: chosen.exitId,
          bestDist: chosen.exitDist, tick: raidTickCount };
      } else if (raidTickCount - raidExtractWatch.tick >= 300 &&
          chosen.exitDist > 52 && chosen.exitDist <= 160) {
        // 出口から遠い所で接近が進まないのは全出口共通の
        // 経路序盤の詰まりで、出口を外すと近い出口を捨てて
        // 遠い出口へ回る輪になる (2026-12-31実測: 近い夜間
        // 348を一度選んで1分で合図2448へ戻った)。外すのは
        // 出口近傍160以内を往復する元の場面だけに限る。
        raidExitCooldown.set(chosen.exitId, raidTickCount + 900);
        raidExtractWatch = null;
        raidNav = null; raidPrevChoice = null; raidAnchor = null;
        logEvent("raid_exit_cooldown", {
          reason: "脱出口へ300tick接近が進まないため別の出口へ切り替える",
          confidence: 0.9, decidedBy: "scaffold" });
      } else if (raidTickCount - raidExtractWatch.tick >= 300) {
        raidExtractWatch.tick = raidTickCount;
        raidExtractWatch.bestDist = chosen.exitDist;
      }
    } else if (chosen.kind !== "extract") {
      raidExtractWatch = null;
    }
    const doorBlock = openDoorIfBlocking(p, chosen.tx, chosen.ty);
    if (doorBlock && !doorBlock.opened) {
      const doorKey = Math.round(doorBlock.cx) + "," +
        Math.round(doorBlock.cy);
      if (!raidDoorApproach || raidDoorApproach.doorKey !== doorKey ||
          raidTickCount >= raidDoorApproach.until) {
        // 壁沿いの横方向へずれて、横取り対象から離れてから
        // 扉中心へ寄り直す。同じ扉で繰り返す時は反対側も試す。
        const horizontal = doorBlock.doorW >= doorBlock.doorH;
        const txv = horizontal ? 1 : 0, tyv = horizontal ? 0 : 1;
        const hijackers = [
          ...(g.enemies || []).filter(e => e.dead || e.hp <= 0),
          ...(g.containers || []), ...(g.items || [])
            .filter(it => !it.taken)
        ].filter(o => Math.hypot(o.x - p.x, o.y - p.y) < 56);
        let side = hijackers.length
          ? (Math.sign((hijackers[0].x - doorBlock.cx) * txv +
              (hijackers[0].y - doorBlock.cy) * tyv) >= 0 ? -1 : 1)
          : 1;
        if (raidDoorApproach?.doorKey === doorKey &&
            raidTickCount - raidDoorApproach.until < 160) {
          side = -raidDoorApproach.side;
        }
        const nx = horizontal ? 0 : (p.x < doorBlock.cx ? -1 : 1);
        const ny = horizontal ? (p.y < doorBlock.cy ? -1 : 1) : 0;
        raidDoorApproach = { until: raidTickCount + 16, doorKey, side,
          x: doorBlock.cx + txv * side * 42 + nx * 20,
          y: doorBlock.cy + tyv * side * 42 + ny * 20 };
        raidSidestep = null;
        logEvent("raid_door_approach", {
          reason: "扉の横取り回避のため壁沿いにずれて寄り直す",
          confidence: 0.85, decidedBy: "scaffold" });
      }
    } else if (doorBlock?.opened) raidDoorApproach = null;
    const steer = raidDoorApproach &&
        raidTickCount < raidDoorApproach.until
      ? { x: raidDoorApproach.x, y: raidDoorApproach.y }
      : raidSidestep && raidTickCount < raidSidestep.until
        ? { x: p.x + raidSidestep.dx * 70, y: p.y + raidSidestep.dy * 70 }
        : chosen.kind === "retreat"
          ? { x: chosen.tx, y: chosen.ty }
          : steerTo(p, chosen.tx, chosen.ty);
    let dx = steer.x - p.x, dy = steer.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    // 詰まり検出: 3秒窓の変位で見る (低fpsでは1tickの変位が小さく、
    // 旧来の横移動交互反転そのものが壁際往復になっていた)。
    // 1回目は経路を引き直し、2回続いたらその目標を外す。
    // 攻撃で止まっている場合も、敵HPが減らなければ壁越し空振りとして
    // 詰まり扱いにする (HPが減っていれば下で窓をリセット)。
    const tryingToMove = chosen.kind !== "retreat";
    if (!raidAnchor || raidAnchor.kind !== chosen.kind ||
        Math.hypot(chosen.tx - raidAnchor.tx, chosen.ty - raidAnchor.ty) > 96) {
      raidAnchor = { x: p.x, y: p.y, tick: raidTickCount,
        kind: chosen.kind, tx: chosen.tx, ty: chosen.ty, strikes: 0,
        enemyHp: raidAttackTarget?.hp ?? null };
    } else if (raidTickCount - raidAnchor.tick >= 30) {
      const moved = Math.hypot(p.x - raidAnchor.x, p.y - raidAnchor.y);
      const enemyDamaged = chosen.kind === "attack" &&
        raidAnchor.enemyHp != null && raidAttackTarget &&
        raidAttackTarget.hp < raidAnchor.enemyHp;
      // 至近の攻撃も対象にする: 距離24以下だと旧条件では詰まりに
      // 数えられず、敵HPが減らない空振り攻撃に張り付き続けた
      // (2026-12-28実測: ビービーが敵距離2・敵HP68/80不変のまま
      // posAnchorAge414・raidTicks1527まで停滞)。敵HPが減っていれば
      // enemyDamaged で窓がリセットされるので通常戦闘は止めない。
      if (tryingToMove && !enemyDamaged && moved < 25 &&
          (Math.hypot(chosen.tx - p.x, chosen.ty - p.y) > 24 ||
           chosen.kind === "collect" || chosen.kind === "attack")) {
        raidAnchor.strikes++;
        raidNav = null;
        if (raidAnchor.strikes === 1 && !raidStuckExtract) {
          // 角に張り付いたら、見通しの効く側へ一定方向に横移動して抜ける。
          const adx = chosen.tx - p.x, ady = chosen.ty - p.y;
          const alen = Math.hypot(adx, ady) || 1;
          const px = -ady / alen, py = adx / alen;
          const side = segmentClear(p, p.x + px * 70, p.y + py * 70) ? 1 : -1;
          raidSidestep = { until: raidTickCount + 20,
            dx: px * side, dy: py * side };
        }
        if (raidAnchor.strikes >= 2) {
          if (chosen.kind === "collect" || chosen.kind === "attack") {
            raidCooldown.set(Math.round(chosen.tx / 96) + "," +
              Math.round(chosen.ty / 96), raidTickCount + 300);
          }
          if (chosen.kind === "collect") raidCollectTarget = null;
          if (chosen.kind === "attack") raidAttackTarget = null;
          raidPrevChoice = null;
          raidAnchor = null;
        } else {
          raidAnchor.x = p.x; raidAnchor.y = p.y;
          raidAnchor.tick = raidTickCount;
          raidAnchor.enemyHp = raidAttackTarget?.hp ?? null;
        }
      } else {
        raidAnchor.x = p.x; raidAnchor.y = p.y;
        raidAnchor.tick = raidTickCount; raidAnchor.strikes = 0;
        raidAnchor.enemyHp = raidAttackTarget?.hp ?? null;
      }
    }
    if (chosen.kind === "attack") {
      const alen = Math.hypot(chosen.tx - p.x, chosen.ty - p.y) || 1;
      g.setAim?.((chosen.tx - p.x) / alen, (chosen.ty - p.y) / alen);
    } else g.setAim?.(dx, dy);
    // 目標に着いたら止まる (行き過ぎて戻る往復を消す)。
    if ((chosen.kind === "collect" && chosen.itemDist < 14) ||
        (chosen.kind === "extract" && chosen.exitDist < 18)) {
      g.setMoveInput?.(0, 0);
    } else g.setMoveInput?.(dx, dy);
    if (chosen.kind === "extract" && chosen.exitDist < 52) {
      try { g.refreshInteraction?.(); g.interact?.(); } catch { errors++; }
      // 近くの別対象 (扉/コンテナ) が interact を横取りすると
      // 出口の前で止まり続ける (2026-12-23実測: 距離28で90秒)。
      // 出口に着いている時は脱出APIを直接呼ぶ (プレイヤーの脱出操作と同等)。
      if (g.save.raidActive) {
        try {
          if (chosen.exitKind === "paid") {
            root.EFRMissions?.extractAtPoint?.();
          } else if (chosen.exitId) {
            root.EFRMissions?.interactConditionalExit?.(chosen.exitId);
          }
        } catch { errors++; }
      }
    }
    if (chosen.kind === "collect" && chosen.itemDist < 36) {
      const lootBefore = (p.loot || []).length;
      if (chosen.targetRef && chosen.targetRef.cut === false &&
          chosen.targetRef.r != null) {
        // 木の伐採: 斧類を向けて振る (game.js の伐採判定)。
        // 斧が別スロットなら切り替える (魔法使い寄りでも伐採は斧)。
        try {
          const isAxe = w => w && /斧/.test(w.name || "");
          if (!isAxe(g.equippedWeapon?.())) {
            const axeSlot = isAxe(g.equippedWeapon?.(1)) ? 1
              : isAxe(g.equippedWeapon?.(2)) ? 2 : null;
            if (axeSlot) g.toggleWeaponSlot?.(axeSlot);
          }
        } catch { errors++; }
        const alen = Math.hypot(chosen.tx - p.x, chosen.ty - p.y) || 1;
        g.setAim?.((chosen.tx - p.x) / alen, (chosen.ty - p.y) / alen);
        g.setMoveInput?.(0, 0);
        try { g.attack?.(); } catch { errors++; }
      } else {
        try { g.refreshInteraction?.(); g.interact?.(); } catch { errors++; }
      }
      // 死体は一度調べたら対象から外す (空の死体に張り付かない)。
      if (chosen.targetRef && (chosen.targetRef.dead ||
          chosen.targetRef.hp <= 0)) {
        chosen.targetRef.lootedByMiki = true;
      }
      if ((p.loot || []).length > lootBefore) raidCollectTarget = null;
    }
    if (chosen.kind === "mission_accept" && chosen.missionDist < 48) {
      g.setMoveInput?.(0, 0);
      try {
        if (root.EFRMissions?.acceptOffer?.(chosen.missionId)) {
          logEvent("mission_accept", { missionId: chosen.missionId,
            reason: chosen.reason, confidence: chosen.confidence,
            decidedBy });
        }
      } catch { errors++; }
    }
    if (chosen.kind === "reload") {
      try {
        if (root.EFRCombat?.reload?.()) {
          logEvent("reload", { reason: chosen.reason,
            confidence: chosen.confidence, decidedBy });
        }
      } catch { errors++; }
    }
    if (chosen.kind === "melee_special") {
      const alen = Math.hypot(chosen.tx - p.x, chosen.ty - p.y) || 1;
      g.setAim?.((chosen.tx - p.x) / alen, (chosen.ty - p.y) / alen);
      g.setMoveInput?.(0, 0);
      try {
        g.useMeleeSpecial?.();
        logEvent("melee_special", { reason: chosen.reason,
          confidence: chosen.confidence, decidedBy });
      } catch { errors++; }
    }
    if (chosen.kind === "weapon_switch") {
      try {
        g.toggleWeaponSlot?.(chosen.weaponSlot);
        logEvent("weapon_switch", { slot: chosen.weaponSlot,
          reason: chosen.reason, confidence: chosen.confidence,
          decidedBy });
      } catch { errors++; }
    }
    if (chosen.kind === "equip_raid") {
      g.setMoveInput?.(0, 0);
      try {
        if (equipFromBag(chosen.swapItem, chosen.swapSlot)) {
          logEvent("equip_raid", { name: chosen.swapItem.name,
            slot: chosen.swapSlot, reason: chosen.reason,
            confidence: chosen.confidence, decidedBy });
        }
      } catch { errors++; }
    }
    // 2026-12-24 追加分の実行: 実API/実UIボタン経由のみ。
    if (window.EFRSpecTables.DIRECT_ACTION_KINDS.includes(chosen.kind)) {
      g.setMoveInput?.(0, 0);
      try {
        if (chosen.kind === "pet_command") {
          if (root.EFRPet?.setCommand?.(chosen.command, chosen.petId)) {
            logEvent("pet_command", { command: chosen.command,
              reason: chosen.reason, confidence: chosen.confidence,
              decidedBy });
          }
        } else if (chosen.kind === "pet_ability") {
          st.player.lastPetAbilityTick = raidTickCount;
          if (root.EFRPet?.useAbility?.(chosen.petId) !== false) {
            logEvent("pet_ability", { reason: chosen.reason,
              confidence: chosen.confidence, decidedBy });
          }
        } else if (chosen.kind === "pet_fetch") {
          if (root.EFRPet?.setFetchEnabled?.(true, chosen.petId)) {
            logEvent("pet_fetch", { reason: chosen.reason,
              confidence: chosen.confidence, decidedBy });
          }
        } else if (chosen.kind === "wild_release" &&
            typeof document !== "undefined") {
          const btn = chosen.releaseWhich === "new"
            ? document.querySelector("[data-wild-release-new]")
            : document.querySelector("[data-wild-release-existing]");
          if (btn) {
            uiTap(btn);
            logEvent("wild_release", { which: chosen.releaseWhich,
              reason: chosen.reason, confidence: chosen.confidence,
              decidedBy });
          }
        } else if (chosen.kind === "fish" &&
            typeof document !== "undefined" &&
            chosen.fishPhase !== "waiting") {
          const fishBtn = document.getElementById("fishBtn");
          if (fishBtn && !fishBtn.hidden && !fishBtn.disabled) {
            uiTap(fishBtn);
            logEvent("fish", { phase: chosen.fishPhase,
              reason: chosen.reason, confidence: chosen.confidence,
              decidedBy });
          }
        } else if (chosen.kind === "strip_use" &&
            typeof document !== "undefined") {
          if (chosen.aimX != null) {
            const alen = Math.hypot(chosen.aimX - p.x,
              chosen.aimY - p.y) || 1;
            g.setAim?.((chosen.aimX - p.x) / alen,
              (chosen.aimY - p.y) / alen);
          }
          // バッグを開いてから実ボタンを押す (小窓残留に頼らない)。
          if (document.getElementById("inventoryPanel")
              ?.classList.contains("hidden")) {
            uiTap(document.getElementById("inventoryBtn"));
          }
          g.setItemStripSelection?.(
            { surface: "bag", item: chosen.useItem });
          const btn = document.querySelector(
            '[data-strip-action="use"]');
          if (btn) {
            uiTap(btn);
            logEvent("strip_use", { name: chosen.useItem.name,
              reason: chosen.reason, confidence: chosen.confidence,
              decidedBy });
          }
        } else if (chosen.kind === "strip_unequip") {
          if (g.itemMoves?.unequipToBag?.(chosen.unequipSlot)) {
            logEvent("strip_unequip", { slot: chosen.unequipSlot,
              reason: chosen.reason, confidence: chosen.confidence,
              decidedBy });
          }
        } else if (chosen.kind === "quick_clear" &&
            typeof document !== "undefined") {
          if (document.getElementById("inventoryPanel")
              ?.classList.contains("hidden")) {
            uiTap(document.getElementById("inventoryBtn"));
          }
          g.setItemStripSelection?.(
            { surface: "bag", item: chosen.clearItem });
          const btn = document.querySelector(
            `[data-strip-action="quickClear${chosen.clearSlot}"]`);
          if (btn) {
            uiTap(btn);
            logEvent("quick_clear", { slot: chosen.clearSlot,
              reason: chosen.reason, confidence: chosen.confidence,
              decidedBy });
          }
        }
      } catch { errors++; }
    }
    if (window.EFRSpecTables.EVENT_ACTION_KINDS.includes(chosen.kind) && chosen.eventDist < 64 &&
        typeof document !== "undefined") {
      g.setMoveInput?.(0, 0);
      try {
        const eventsApi = root.EFREvents;
        if (eventsApi?.interact?.(chosen.eventType)) {
          const action = chosen.kind.replace("event_", "");
          const selector = chosen.eventIndex != null
            ? `[data-event-action="${action}"]` +
              `[data-index="${chosen.eventIndex}"]`
            : `[data-event-action="${action}"]`;
          const btn = document.querySelector(selector);
          if (btn && !btn.disabled) {
            uiTap(btn);
            logEvent(chosen.kind, { reason: chosen.reason,
              confidence: chosen.confidence, decidedBy });
          }
          if (eventsApi.isModalOpen?.()) eventsApi.closeModal?.();
        }
      } catch { errors++; }
    }
    if (chosen.kind === "attack") {
      // 武器射程(農家スコップ52/斧42)内でのみ振る。射程外で振ると
      // 空振りでクールダウンだけ消費し撃破0になるのが旧欠陥。
      let range = 46;
      try {
        // 杖・銃・投擲・近接から今の距離で最良の枠を選ぶ。
        const bestSlot = bestWeaponSlot(chosen.enemyDist);
        if (bestSlot && bestSlot !== (g.activeWeaponSlot || 1)) {
          g.toggleWeaponSlot?.(bestSlot);
        }
        range = Number(g.equippedWeapon?.()?.range) || range;
      } catch { errors++; }
      if (chosen.enemyDist <= range * 0.95) {
        g.setMoveInput?.(0, 0);
        try { g.attack?.(); } catch { errors++; }
      }
    }
    st.player.raidTicks = (st.player.raidTicks || 0) + 1;
      if (chosen.kind !== st.player.lastRaidKind) {
      logEvent("raid_" + chosen.kind, { action: chosen.label,
        reason: (chosen.reason ? chosen.reason + " / " : "") +
          "ev=" + Math.round(chosen.ev),
        confidence: chosen.confidence, decidedBy,
        targetDist: Math.round(Math.hypot(chosen.tx - p.x, chosen.ty - p.y)) });
      if (chosen.kind === "extract") talk("extract", { n: lootCount });
      if (chosen.kind === "retreat") talk("lowhp", {});
      st.player.lastRaidKind = chosen.kind;
    }
    if (lootCount > (st.player.lastLootCount || 0)) {
      const got = (p.loot || []).slice(-1)[0];
      logEvent("collect", { name: got?.name || "アイテム",
        count: lootCount, decidedBy });
      talk("collect", { name: got?.name || "アイテム" });
    }
    st.player.lastLootCount = lootCount;
    st.player.lastRaidDebug = {
      kind: chosen.kind, tx: Math.round(chosen.tx), ty: Math.round(chosen.ty),
      steerX: Math.round(steer.x), steerY: Math.round(steer.y),
      targetDist: Math.round(Math.hypot(chosen.tx - p.x, chosen.ty - p.y)),
      weight: Math.round((g.carriedWeight?.() || 0) * 10) / 10,
      loot: (p.loot || []).length,
      navIndex: raidNav?.index ?? null,
      navLen: raidNav?.points?.length ?? null,
      strikes: raidAnchor?.strikes ?? null,
      stuckExtract: raidStuckExtract,
      posAnchorAge: raidPosAnchor
        ? raidTickCount - raidPosAnchor.tick : null,
      sidestep: raidSidestep && raidTickCount < raidSidestep.until
        ? [Math.round(raidSidestep.dx * 100) / 100,
           Math.round(raidSidestep.dy * 100) / 100] : null
    };
    st.player.lastRaidAction = chosen.label;
    st.player.lastRaidDecidedBy = decidedBy;
    return { ok: true, action: chosen.label, kind: chosen.kind, decidedBy,
      hp: p.hp, x: Math.round(p.x), y: Math.round(p.y) };
  }

  function run(steps) {
    ensureTalk46Generator();
    if (!isMikiProfile()) {
      return { ok: false, refused: true,
        reason: "not miki profile (kiria save untouched)", steps: 0 };
    }
    const n = Math.max(0, Math.min(1000, Math.trunc(Number(steps) || 0)));
    let done = 0;
    for (let i = 0; i < n; i++) {
      const r = step();
      if (!r.ok) break;
      done++;
    }
    return { ok: true, steps: done, metrics: metrics() };
  }

  // 裏で回し続ける入口 (みきプロファイルのページ内タイマー)。
  // 軽量モード (常時プレイ用): 間隔を空けるのではなく処理を軽くする。
  // 描画だけ止めて判定・更新は通常速度 (探索中250ms/手、拠点500ms/手)。
  // 探索中の一手ごとに間隔は入れない (殴られるため)。保存は間引き、
  // 資産計算はキャッシュする。ゲーム内時計は通常どおり進む。
  function start(intervalMs, opts) {
    ensureTalk46Generator();
    ensureEfr43Decider();
    if (!isMikiProfile()) return false;
    // 前回の共有取引が途中で落ちていたら先に復旧する。
    reconcileShared();
    if (timer) return true;
    lightMode = !!(opts?.light ||
      (typeof location !== "undefined" &&
        new URLSearchParams(location.search).get("mikiLight") === "1"));
    if (opts?.drawFps) {
      // 実画面: 軽量の節約 (キャッシュ・保存間引き) は残し、描画は
      // fps上限付きで有効化する。更新はタイマー駆動で通常速度。
      root.__EFR_TIMER_LOOP = true;
      root.__EFR_DRAW_INTERVAL_MS =
        Math.round(1000 / Math.max(1, Number(opts.drawFps)));
      delete root.__EFR_LIGHT_NO_DRAW;
    } else if (lightMode) root.__EFR_LIGHT_NO_DRAW = true;
    const baseMs = Math.max(100, Number(intervalMs) || 250);
    const tick = () => {
      try { step(); } catch { errors++; }
      const inRaid = !!G()?.save?.raidActive;
      timer = setTimeout(tick, inRaid ? 250 : Math.max(baseMs, 500));
    };
    timer = setTimeout(tick, 0);
    return true;
  }
  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
    persistThrottled(true);
    return true;
  }


  /* ---------- efr-play-43 部品の decider 接続 ----------
   * 彼女が解いた部品の式 (ucb-score / candidate-margin /
   * candidate-confidence / action-decision) で候補を選び直す。
   * 式の形は彼女の課題契約そのもの。足場の ev 順位付けと差し替え、
   * decidedBy="miki-efr43" で分けて数える。crafted品の出品は
   * 市場APIが構造的に弾くため候補にも入らない。 */
  function efr43Decider(obs, cands) {
    if (!cands?.length) return null;
    const scored = cands.map(c => {
      const pred = Number(c.predicted ?? c.ev ?? 0) / 1000;
      const sigma = Math.max(0.05, (1 - Number(c.confidence ?? 0.5)) * 2);
      return { c, ucb: pred + 0.5 * sigma, sigma };
    }).sort((a, b) => b.ucb - a.ucb);
    const best = scored[0], second = scored[1];
    const margin = best.ucb - (second ? second.ucb : 0);
    const pos = Math.max(margin, 0);
    const conf = pos / (pos + best.sigma + 0.001);
    const wait = cands.find(c => c.kind === "wait");
    if (wait && best.c.kind !== "wait" &&
        !(best.ucb > 0) && obs?.type === "action_choice") {
      return { id: wait.id, confidence: conf, decidedBy: "miki-efr43" };
    }
    return { id: best.c.id, confidence: conf, decidedBy: "miki-efr43" };
  }
  function useEfr43Decider() {
    decider = efr43Decider;
    // 同行者 (2人目の判断) にも同じ彼女の部品を接続する。
    try { root.EFRCompanionMiki?.setDecider?.(decider); } catch { /* 同行者未読込でも止めない */ }
    return true;
  }
  // 実ページ自動有効化 (2026-12-24): talk46は自動接続されていたが
  // 判断部品efr-play-43は誰も呼んでおらず、足場のev順位+ランダム
  // 探索のままだった。みき/ビービーのページでは彼女の部品を既定
  // 接続し、明示setDeciderは上書きしない。きりあページでは接続しない。
  function ensureEfr43Decider() {
    if (!isMikiProfile() || decider || deciderExplicit) return false;
    return useEfr43Decider();
  }

  /* ---------- efr-talk-46 生成器接続 ----------
   * 彼女が解いた統合部品 (event-salience / grounding-score /
   * talk-decision / utterance-score) の式で「触れるか・事実を
   * 言うか・相方へ返すか・黙るか」を選び直す。式の形は彼女の
   * 課題契約そのもの。文面の組み立ては足場に残し、内容選択が
   * 彼女の部品で決まった生成だけ generatedBy="miki-talk-46"
   * と数える (教師文面を彼女の増分に数えない)。材料部品の
   * 未見転移は efr-talk-46-2 修理版で彼女が解き直す途中。 */
  const talk46State = { lastKey: null, repeats: 0 };
  function talk46Generator(input) {
    const { event, ctx = {}, persona: pe } = input || {};
    const me = pe?.name, you = pe?.partner;
    if (!me || !you) return null;
    const clamp01 = (x) => Math.min(1, Math.max(0, x));
    // 出来事の新しさ・大事さ・危険 (状況の写像は足場)。
    const EV = { job: [0.9, 0.8, 0.1], collect: [0.8, 0.6, 0.2],
      extract: [0.7, 0.9, 0.4], escaped: [0.9, 0.9, 0.1],
      lowhp: [0.8, 1, 0.9], kill: [0.7, 0.6, 0.5],
      craft: [0.8, 0.7, 0.1], facility: [0.7, 0.7, 0.1],
      base: [0.4, 0.5, 0.1] }[event];
    if (!EV) return null;
    const [novelty0, importance, danger] = EV;
    const key = `${event}:${ctx.name || ""}:${ctx.n ?? ""}`;
    const same = talk46State.lastKey === key ? 1 : 0;
    talk46State.repeats = same ? talk46State.repeats + 1 : 0;
    talk46State.lastKey = key;
    const repeat = talk46State.repeats;
    const novelty = novelty0 / (1 + repeat);
    const salience = clamp01(0.6 * novelty + 0.4 * importance);
    const penalty = clamp01(same * repeat / (repeat + 2));
    // talk-decision: 目立たない/繰り返しなら黙る (null)。
    if (!(salience > 0.35 && penalty < 0.6)) return null;
    const hasFact = (ctx.name || ctx.n != null || ctx.job) ? 1 : 0;
    const mention = clamp01(salience) * hasFact;
    const personality = pe.id === "miki" ? 0.8 : 0.35;
    const warmth = clamp01(personality - 0.5 * danger);
    // partner-reply-score: 返す必要(目立ち度)と口調の重み付き和
    // (efr-talk-46-4で彼女が解いた部品の式。閾値は足場)。
    const partnerScore = clamp01(0.7 * salience + 0.3 * warmth);
    // urgency -> length-target: 急ぐ時は短く、大事な時は長く。
    const hpRatio = clamp01(input.hpRatio ??
      (input.hp != null ? input.hp / 100 : 1));
    const urgency = clamp01(danger * (1 - hpRatio) * 2);
    const lengthTarget = Math.min(1, Math.max(0.1,
      0.3 + 0.7 * salience - 0.3 * urgency));
    const fact = ctx.name || ctx.job || (ctx.n != null ? `${ctx.n}点` : "");
    // 候補2案を彼女の utterance-score で選ぶ:
    // 事実接地案 (grounding高) と短い案 (接地低・新しさ同じ)。
    const grounded = mention >= 0.3 && fact;
    const gScore = clamp01(((grounded ? 1 : 0)
      + (ctx.n != null ? 1 : 0) + (ctx.reason ? 1 : 0)) / 3);
    const uGrounded = clamp01(0.5 * gScore + 0.5 * novelty - penalty);
    const uShort = clamp01(0.5 * (gScore / 3) + 0.5 * novelty - penalty);
    const soft = warmth >= 0.5;
    const MAIN = {
      job: grounded ? `私は${fact}でいくね` : "私の役割は決まったよ",
      collect: grounded ? `「${fact}」見つけたよ` : "いいもの見つけたよ",
      extract: grounded ? `回収${fact}。そろそろ帰ろう` : "そろそろ帰ろう",
      escaped: grounded ? `帰れたね。戦利品${fact}` : "帰れたね",
      lowhp: "ちょっと危ないかも",
      kill: "倒したよ",
      craft: grounded ? `${fact}を作るね` : "作ってみるね",
      facility: grounded ? `${fact}を整えよう` : "拠点を整えよう",
      base: "拠点の様子を見よう"
    }[event];
    // 長さ目標が低い時は一文に切り、高い時は全文を言う。
    const main = (uGrounded >= uShort && lengthTarget >= 0.65)
      ? MAIN : MAIN.split("。")[0];
    const lines = [[me, soft ? main : main.replace(/ね$/, "よ")]];
    if (partnerScore >= 0.55) {
      const REPLY = {
        job: pe.id === "miki" ? "じゃあ前は任せて" : "助かる、援護お願い",
        collect: pe.id === "miki" ? "いいね、持ち帰ろう" : "よし、帰るまで守る",
        extract: "うん、出口まで気を抜かないで",
        escaped: "仕分けしよう",
        lowhp: "下がって、私が前に出る",
        kill: pe.id === "miki" ? "さすが前衛" : "援護ありがとう",
        craft: "素材は足りてる？",
        facility: "拠点が育つと探索も楽になるね",
        base: "探索の準備も忘れずに"
      }[event];
      lines.push([you, REPLY]);
    }
    return lines;
  }
  function useTalk46Generator() {
    talkGenerator = talk46Generator;
    talkGeneratorExplicit = true;
    return true;
  }
  // 実ページ自動有効化: みき/ビービープロファイルで自律が回る時、
  // 明示差し替えが無ければ彼女の生成器を既定で接続する。
  // きりあプロファイルでは isMikiProfile が偽で何もしない。
  function ensureTalk46Generator() {
    if (!talkGenerator && !talkGeneratorExplicit && isMikiProfile()) {
      talkGenerator = talk46Generator;
    }
    return talkGenerator === talk46Generator;
  }

  function metrics() {
    const st = ensureState();
    if (!st) return null;
    const hours = Math.max(0.01,
      clockHours() - Number(st.startClockHours ?? clockHours()));
    const scored = Math.max(1, st.scored);
    return {
      layer: decider === efr43Decider ? "miki-efr43+scaffold"
        : decider ? "miki+scaffold" : "teacher_scaffold",
      deciderKind: decider === efr43Decider ? "miki-efr43"
        : decider ? "miki" : null,
      profile: G()?.profile || null, saveKey: G()?.saveKey || null,
      steps: st.steps, errors, uiTap: { ...uiTapStats },
      cash: Math.round(Number(B()?.currency?.() || 0)),
      worth: Math.round(worth()),
      startWorth: st.startWorth == null ? null : Math.round(st.startWorth),
      profit: st.startWorth == null ? null
        : Math.round(worth() - st.startWorth),
      simHours: Math.round(hours * 10) / 10, day: today(),
      profitPerHour: st.startWorth == null ? null
        : Math.round((worth() - st.startWorth) / hours),
      signAccuracy: Math.round(st.signHits / scored * 1000) / 1000,
      mae: Math.round(st.absErr / scored),
      mix: { ...st.mix },
      marketArbitrage: "crafted-listing-banned-global",
      sharedStorage: isMikiProfile() ? sharedSummary() : null,
      partner: (() => { const partner = partnerState();
        return partner ? { id: partner.id, goalKey: partner.goalKey,
          missing: partner.missing,
          missingShare: partner.missingShare,
          unbuilt: partner.unbuilt } : null; })(),
      purpose: (() => { const ps = purposeState();
        return { taskId: "efr-purpose-79",
          active: ps.active ? { id: ps.active.id,
            terminal: ps.active.terminal,
            beneficiary: ps.active.beneficiary,
            value: Math.round(ps.active.value * 1000) / 1000,
            currentStep: ps.active.currentStep?.label || null,
            steps: ps.active.steps.map(x => x.label),
            expectedEffect: ps.active.expectedEffect,
            doneWhen: ps.active.doneWhen,
            abandonWhen: ps.active.abandonWhen } : null,
          chains: ps.chains.map(c => ({ id: c.id,
            terminal: c.terminal, beneficiary: c.beneficiary,
            value: Math.round(c.value * 1000) / 1000,
            currentStep: c.currentStep?.label || null })),
          history: ps.history.slice(-5),
          reflections: ps.reflections.slice(-5) }; })(),
      talk: { ...talkCounts, taskId: "efr-talk-46" },
      goal74: (() => { const gs = st.goal74;
        return gs ? { taskId: "efr-goal-74",
          decidedBy: "miki-efr-goal-74",
          currentKey: gs.currentKey, decisions: gs.decisions,
          switches: gs.switches, reflections: gs.reflections,
          failures: { ...gs.failures },
          lastDecision: gs.lastDecision } : null; })(),
      player: st.player,
      jobId: G()?.save?.player?.classId || null,
      level: G()?.save?.player?.level || 1,
      xp: G()?.save?.player?.xp || 0,
      escapes: G()?.save?.escapes || 0,
      recent: st.history.slice(-5)
    };
  }

  root.EFRMikiAutonomous = {
    MIKI_SAVE_KEY, isMikiProfile, observe, candidates, step, run,
    start, stop, metrics, worth,
    startAsPlayer, raidTick, jobCandidates: JOB_CANDIDATES,
    persona, goal, scaffoldGoal, goalCandidates74,
    partnerState, sharedStorage: sharedSummary, purposeState,
    purposeBoostFor, purposeMissingMaterials,
    putSharedFromStash, takeShared, reconcileShared,
    SHARED_STORAGE_KEY,
    goalDecision74: () => ensureState()?.goal74?.lastDecision || null,
    playLog: () => ensureState()?.playLog || [],
    talk, talkTask, talk46Generator, useTalk46Generator,
    setTalkGenerator(fn) {
      talkGenerator = typeof fn === "function" ? fn : null;
      talkGeneratorExplicit = !!talkGenerator;
      return !!talkGenerator;
    },
    ensureTalk46Generator,
    get talk46Active() { return talkGenerator === talk46Generator; },
    efr43Decider, useEfr43Decider, ensureEfr43Decider,
    get deciderKind() {
      return decider === efr43Decider ? "miki-efr43"
        : decider ? "miki" : null;
    },
    setDecider(fn) {
      decider = typeof fn === "function" ? fn : null;
      deciderExplicit = !!decider;
      // 探索同行者 (系統B) と同じ判断口を共有する。
      try { root.EFRCompanionMiki?.setDecider?.(decider); } catch { /* 同行者未読込でも止めない */ }
    },
    get running() { return !!timer; },
    get lightMode() { return lightMode; }
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.EFRMikiAutonomous;
  }
  // ヘッドレス実走用: ?profile=miki&mikiSteps=N で N 手回して結果を残す。
  if (typeof document !== "undefined" && typeof location !== "undefined") {
    try {
      const params = new URLSearchParams(location.search);
      const n = Math.trunc(Number(params.get("mikiSteps")) || 0);
      // 実ページ自動有効化 (efr-talk-46-6): みき/ビービーの
      // ページでは彼女の生成器を既定接続する。きりあのページ
      // では isMikiProfile が偽で接続しない。
      ensureTalk46Generator();
      ensureEfr43Decider();
      // 軽量モードは出撃前から描画停止+タイマー駆動にする
      // (hiddenページでrAFが止まり更新が凍る実測への対策)。
      if (params.get("mikiLight") === "1" && isMikiProfile()) {
        root.__EFR_LIGHT_NO_DRAW = true;
      }
      // 実画面常時プレイ: 出撃前からタイマー駆動+描画fps上限。
      if (params.get("mikiReal") === "1" && isMikiProfile()) {
        root.__EFR_TIMER_LOOP = true;
        root.__EFR_DRAW_INTERVAL_MS = 125;
      }
      if (params.get("mikiPlayer") === "1" && isMikiProfile()) {
        const bootPlayer = () => {
          const started = startAsPlayer();
          root.__mikiPlayerResult = started;
          document.title = "miki-player:" + JSON.stringify(started.player || started);
        };
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", () =>
            setTimeout(bootPlayer, 500));
        } else setTimeout(bootPlayer, 500);
      }
      if (n > 0 && isMikiProfile()) {
        const boot = () => {
          const result = run(n);
          root.__mikiAutonomousResult = result;
          document.title = "miki-autonomous:" + JSON.stringify(result.metrics);
        };
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", () =>
            setTimeout(boot, 500));
        } else setTimeout(boot, 500);
      }
    } catch { /* 実走フックの失敗でゲームを止めない */ }
  }
})();
