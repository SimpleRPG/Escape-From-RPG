// 博物館 (2026-12-24 きりあ決定: EFRの大目的)。
// 探索で持ち帰った物を展示して全カテゴリを埋めることが根の目的。
// 研究・施設強化・装備更新は「展示品を集める/生きて持ち帰るため」
// の段として目的連鎖 (efr_miki_autonomous.js) から参照される。
// 展示は倉庫の品を1つ寄贈して消費する。同じ品を複数寄贈すると
// 星が5段階で進む (2026-12-24 きりあ訂正)。星1つに要る数は
// レア度で決まる叩き台: 低いほど多く (1:5個 2:4個 3:3個 4:2個
// 5:1個)。星が進むと博物館内の展示枠だけが豪華になる (レア度の
// 色・表示はゲーム全体では変えない)。星総数への報酬はきりあ未定
// のため、ここでは集計と到達記録だけ持ち、報酬は出さない。
// セーブ互換: save.museum が無い旧セーブは未展示から開始する。
(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  const G = () => root.EFRGame;
  const X = () => root.EFRContentExpansion;
  const esc = s => String(s ?? "").replace(/[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;",
      '"': "&quot;", "'": "&#39;" }[c]));

  const FISH = ["コイ", "フナ", "アユ", "ブラックバス", "ヤマメ",
    "ウナギ", "ナマズ", "ニジマス", "黄金魚", "貝"];
  const SPECIAL_RE = /核|変異|ボス|記念碑/;
  const MAX_STARS = 5;
  // レア度→基礎数。星が上がるほど次に要る数が増える逓増形
  // (2026-12-24 きりあ「数はもっと厳しく、星が増えるほど必要に」)。
  // 段階倍率 [1,2,4,7,12]: レア度1は 5/10/20/35/60 (計130)、
  // レア度3は 3/6/12/21/36 (計78)、レア度5は 1/2/4/7/12 (計26)。
  const DONATIONS_PER_STAR = { 1: 5, 2: 4, 3: 3, 4: 2, 5: 1 };
  const STAGE_MULT = [1, 2, 4, 7, 12];
  const MILESTONES = [
    { rate: 0.25, title: "博物館・四分の一" },
    { rate: 0.5, title: "博物館・半分" },
    { rate: 0.75, title: "博物館・四分の三" },
    { rate: 1, title: "博物館完成" },
  ];

  // 星総数の節目報酬の梯子 (叩き台、きりあ確定待ち)。
  // 上限は実測 765品 x5 = 3825星 (2026-12-24 実画面)。
  // 序盤はすぐ届く実物、終盤ほど大きい。受取は一度きり。
  const REWARD_LADDER = [
    { rate: 0.01, label: "入館料の始まり", currency: 3000,
      material: "素材箱" },
    { rate: 0.03, label: "倉庫拡張", warehouse: 10, currency: 5000 },
    { rate: 0.06, label: "限定設計図", blueprint: true,
      currency: 8000 },
    { rate: 0.10, label: "入館料アップ", admissionPerStar: 2,
      currency: 12000 },
    { rate: 0.15, label: "ペット枠+1", petSlot: 1, currency: 20000 },
    { rate: 0.25, label: "施設Lv上限+1", facilityCap: 1,
      currency: 30000 },
    { rate: 0.40, label: "展示室拡張", warehouse: 20,
      admissionPerStar: 5, currency: 50000 },
    { rate: 0.60, label: "限定素材箱", material: "素材箱",
      currency: 80000 },
    { rate: 0.80, label: "施設Lv上限+1", facilityCap: 1,
      currency: 120000 },
    { rate: 1.00, label: "博物館完成", currency: 300000,
      title: "博物館完成" },
  ];
  function claimableRewards(save) {
    const comp = completion(save);
    const claimed = ensure(save)?.claimedRewards || {};
    return REWARD_LADDER.filter(r =>
      comp.rate >= r.rate && !claimed[r.rate]);
  }
  function nextReward(save) {
    const comp = completion(save);
    const claimed = ensure(save)?.claimedRewards || {};
    const next = REWARD_LADDER.find(r => !claimed[r.rate]);
    if (!next) return null;
    return { ...next,
      starsNeeded: Math.max(0,
        Math.ceil(next.rate * comp.total) - comp.stars) };
  }
  function claimReward(rate) {
    const g = G(); const s = g?.save;
    if (!s) return false;
    const museum = ensure(s);
    if (!museum.claimedRewards) museum.claimedRewards = {};
    const reward = claimableRewards(s).find(r => r.rate === rate);
    if (!reward) return false;
    museum.claimedRewards[rate] = new Date().toISOString();
    if (reward.currency) s.currency = Number(s.currency || 0) +
      reward.currency;
    if (reward.warehouse) museum.warehouseBonus =
      Number(museum.warehouseBonus || 0) + reward.warehouse;
    if (reward.petSlot) museum.petSlotBonus =
      Number(museum.petSlotBonus || 0) + reward.petSlot;
    if (reward.facilityCap) museum.facilityCapBonus =
      Number(museum.facilityCapBonus || 0) + reward.facilityCap;
    if (reward.admissionPerStar) museum.admissionPerStar =
      Number(museum.admissionPerStar || 0) + reward.admissionPerStar;
    if (reward.title && !museum.titles.includes(reward.title)) {
      museum.titles.push(reward.title);
    }
    g.persist?.();
    g.logMessage?.(`博物館報酬「${reward.label}」を受け取った`);
    root.EFRHub?.render?.();
    return true;
  }

  let catalogCache = null;
  function catalog() {
    if (catalogCache) return catalogCache;
    const cats = [
      { key: "material", label: "素材", items: [] },
      { key: "gear", label: "武器・防具", items: [] },
      { key: "magic", label: "魔法・杖パーツ", items: [] },
      { key: "food", label: "料理・作物", items: [] },
      { key: "special", label: "特別枠", items: [] },
    ];
    const byKey = Object.fromEntries(cats.map(c => [c.key, c]));
    const seen = new Set();
    const add = (catKey, name, hint, rarity) => {
      if (!name || seen.has(name)) return;
      seen.add(name);
      const r = Math.min(5, Math.max(1,
        Number(rarity) || Number(X()?.materialRarity?.(name)) || 1));
      byKey[catKey].items.push({ name, hint: hint || "", rarity: r });
    };
    const materials = X()?.catalog?.materials || [];
    const profiles = X()?.catalog?.materialProfiles || {};
    const hintForMaterial = name => {
      const buildings = Object.entries(profiles)
        .filter(([, list]) => Array.isArray(list) && list.includes(name))
        .map(([b]) => b);
      return buildings.length ? buildings.slice(0, 3).join("・") : "探索";
    };
    for (const name of materials) {
      if (SPECIAL_RE.test(name)) add("special", name, "汚染区域・ボス");
      else if (name.endsWith("の種") || FISH.includes(name)) {
        add("food", name, FISH.includes(name) ? "釣り" : "探索・畑");
      } else add("material", name, hintForMaterial(name));
    }
    const recipes = X()?.recipes || X()?.EXTRA_RECIPES || [];
    for (const r of recipes) {
      if (!r?.name || typeof r.make !== "function") continue;
      let out = null;
      try { out = r.make(); } catch { continue; }
      const kind = out?.kind || "";
      const hint = r.facility === "hand" ? "手作り"
        : `${r.facility || "クラフト"} Lv.${r.level || 1}` +
          (r.researchable === false ? "" : "・研究");
      if (SPECIAL_RE.test(r.name)) add("special", r.name, hint, out?.rarity);
      else if ((window.EFRSpecTables.MUSEUM_MAGIC_KINDS || [])
          .includes(kind) || /杖|魔法|ルーン/.test(r.name)) {
        add("magic", r.name, hint, out?.rarity);
      } else if (r.facility === "kitchen" ||
          (window.EFRSpecTables.MUSEUM_FOOD_KINDS || [])
            .includes(kind)) {
        add("food", r.name, hint, out?.rarity);
      } else if ((window.EFRSpecTables.MUSEUM_GEAR_KINDS || [])
          .includes(kind)) {
        add("gear", r.name, hint, out?.rarity);
      } else if (kind === "material") {
        add("material", r.name, hint, out?.rarity);
      }
    }
    for (const w of X()?.weapons || []) {
      if (Array.isArray(w) && w[0]) add("gear", w[0], "探索・市場");
    }
    catalogCache = cats.filter(c => c.items.length);
    return catalogCache;
  }

  function ensure(save) {
    const s = save || G()?.save;
    if (!s) return null;
    if (!s.museum || typeof s.museum !== "object") {
      s.museum = { exhibited: {}, titles: [], rewarded: {} };
    }
    if (!s.museum.exhibited) s.museum.exhibited = {};
    if (!Array.isArray(s.museum.titles)) s.museum.titles = [];
    if (!s.museum.rewarded) s.museum.rewarded = {};
    // 旧形式 {at} は寄贈1回として移行する。
    for (const entry of Object.values(s.museum.exhibited)) {
      if (entry && entry.count == null) entry.count = 1;
    }
    return s.museum;
  }
  function exhibitedNames(save) {
    return new Set(Object.keys(ensure(save)?.exhibited || {}));
  }
  function catalogItem(name) {
    for (const c of catalog()) {
      const hit = c.items.find(i => i.name === name);
      if (hit) return hit;
    }
    return null;
  }
  function perStar(name, starIndex = 0) {
    const r = catalogItem(name)?.rarity || 1;
    return (DONATIONS_PER_STAR[r] || 1) *
      (STAGE_MULT[Math.min(MAX_STARS - 1, Math.max(0, starIndex))] || 1);
  }
  function totalNeeded(name) {
    return STAGE_MULT.reduce((a, _, i) => a + perStar(name, i), 0);
  }
  function neededForNext(save, name) {
    const stars = starsOf(save, name);
    if (stars >= MAX_STARS) return 0;
    let cum = 0;
    for (let i = 0; i <= stars; i++) cum += perStar(name, i);
    return Math.max(0, cum - donatedCount(save, name));
  }
  function donatedCount(save, name) {
    return Number(ensure(save)?.exhibited?.[name]?.count || 0);
  }
  function starsOf(save, name) {
    let rest = donatedCount(save, name);
    for (let i = 0; i < MAX_STARS; i++) {
      const need = perStar(name, i);
      if (rest < need) return i;
      rest -= need;
    }
    return MAX_STARS;
  }
  function isMaxed(save, name) {
    return starsOf(save, name) >= MAX_STARS;
  }
  function maxedNames(save) {
    return new Set(catalog().flatMap(c => c.items
      .filter(i => isMaxed(save, i.name)).map(i => i.name)));
  }
  function totalStars(save) {
    return catalog().reduce((sum, c) => sum + c.items.reduce(
      (a, i) => a + starsOf(save, i.name), 0), 0);
  }
  function completion(save) {
    let total = 0, shown = 0;
    const perCategory = catalog().map(c => {
      const n = c.items.reduce((a, i) => a + starsOf(save, i.name), 0);
      total += c.items.length * MAX_STARS; shown += n;
      return { key: c.key, label: c.label, shown: n,
        total: c.items.length * MAX_STARS };
    });
    return { shown, total, stars: shown,
      rate: total ? shown / total : 0, perCategory };
  }
  function unexhibitedInStash(save) {
    const s = save || G()?.save;
    const names = new Set(catalog().flatMap(c =>
      c.items.map(i => i.name)));
    return (s?.stash || []).filter(it =>
      it?.name && names.has(it.name) && !isMaxed(s, it.name));
  }
  function categoryOf(name) {
    return catalog().find(c =>
      c.items.some(i => i.name === name)) || null;
  }
  // 収蔵品印 (2026-12-24 きりあ「死んだら消えない？」)。
  // 博物館限定品は一度きりの報酬なので、死亡ロスト・市場出品・
  // 分解・寄贈で永久に消える形にしない。印は museumOnly で、
  // 付与時に sellProtected も併せて付ける (ショップ売却防止)。
  // 設計図は覚えたら永久 (research.unlocked) で作り直せる形、
  // 限定ペットは死亡しても拠点で復活 (efr_pet onFail は個体を
  // 消さない)、限定種は在庫が尽きても博物館から再入手できる形を
  // 報酬確定時の実装条件にする。限定品リスト自体は未確定で、
  // ここは印と回収の骨格だけ。
  function isCollectionItem(item) {
    return item?.museumOnly === true;
  }
  // 死亡時にバッグ・装備から収蔵品だけを倉庫へ戻す。
  function recoverCollectionItems(save, items) {
    const s = save || G()?.save;
    if (!s || !Array.isArray(items)) return [];
    if (!Array.isArray(s.stash)) s.stash = [];
    const recovered = [];
    for (const item of items) {
      if (!isCollectionItem(item)) continue;
      s.stash.push(item);
      recovered.push(item.name || "収蔵品");
    }
    return recovered;
  }
  // 倉庫の品を1つ寄贈して展示する。品は消費される。
  function exhibit(name) {
    const g = G(); const s = g?.save;
    if (!s || !name) return false;
    const museum = ensure(s);
    if (isMaxed(s, name)) return false;
    if (!categoryOf(name)) return false;
    const stash = s.stash || [];
    // 収蔵品は寄贈で消費しない (同名の通常品があればそちらを使う)。
    const idx = stash.findIndex(it => it?.name === name &&
      !isCollectionItem(it));
    if (idx < 0) return false;
    const item = stash[idx];
    if (Number(item.amount || 1) > 1) item.amount -= 1;
    else stash.splice(idx, 1);
    const prev = museum.exhibited[name] || {};
    museum.exhibited[name] = {
      count: Number(prev.count || 0) + 1,
      at: new Date().toISOString(),
      crafted: item.crafted === true,
    };
    const comp = completion(s);
    const notes = [];
    // 星総数の報酬はきりあ未定。到達の記録だけ残し、報酬は出さない。
    for (const m of MILESTONES) {
      if (comp.rate >= m.rate && !museum.rewarded[m.title]) {
        museum.rewarded[m.title] = true;
        museum.titles.push(m.title);
        notes.push(m.title);
      }
    }
    for (const c of comp.perCategory) {
      const key = `category:${c.key}`;
      if (c.total && c.shown >= c.total && !museum.rewarded[key]) {
        museum.rewarded[key] = true;
        museum.titles.push(`${c.label}完成`);
        notes.push(`${c.label}完成`);
      }
    }
    g.persist?.();
    g.logMessage?.(`博物館に「${name}」を寄贈 ★${starsOf(s, name)}` +
      ` (星合計${comp.stars}/${comp.total})` +
      (notes.length ? ` ${notes.join(" ")}` : ""));
    root.EFRHub?.render?.();
    return true;
  }
  // UI状態 (2026-12-24 きりあ「UIがめちゃ見にくい」「アイコンと
  // 名前と星だけでいい、必要数は何分の何」)。セルはアイコン・
  // 名前・星5個・分数だけ。入手先ヒントはタップ詳細へ移す。
  const ui = { category: "all", filter: "all", selected: null,
    view: (() => { try {
      return localStorage.getItem("efrMuseumView") === "grid"
        ? "grid" : "list";
    } catch { return "list"; } })() };
  function handleAction(type, dataset) {
    if (type === "museumCategory") ui.category = dataset.key || "all";
    else if (type === "museumFilter") ui.filter = dataset.key || "all";
    else if (type === "museumDetail") {
      // pointerup+click の二重発火で開いてすぐ閉じる形を弾く
      // (2026-12-24実測: リスト詳細が開かなかった)。意図した
      // pointerupを正とし、後続clickだけ捨てる (描画765セルで
      // pointerup→clickが約1.9秒離れる実測)。意図した再タップは
      // pointerupで来るので即閉じる。
      const now = Date.now();
      if (dataset._eventType === "click" &&
          ui.lastDetailName === dataset.name &&
          now - (ui.lastDetailAt || 0) < 3000) return true;
      ui.lastDetailName = dataset.name;
      ui.lastDetailAt = now;
      ui.selected = ui.selected === dataset.name ? null : dataset.name;
    } else if (type === "museumDetailClose") ui.selected = null;
    else if (type === "museumView") {
      ui.view = dataset.key === "grid" ? "grid" : "list";
      try { localStorage.setItem("efrMuseumView", ui.view); } catch {}
    } else return false;
    return true;
  }
  function stageProgress(save, name) {
    const stars = starsOf(save, name);
    if (stars >= MAX_STARS)
      return { stars, frac: "完成", remaining: 0 };
    let cum = 0;
    for (let i = 0; i < stars; i++) cum += perStar(name, i);
    const inStage = donatedCount(save, name) - cum;
    return { stars, frac: `${inStage}/${perStar(name, stars)}`,
      remaining: perStar(name, stars) - inStage };
  }
  function render() {
    const s = G()?.save;
    if (!s) return "";
    const comp = completion(s);
    const stashNames = new Set((s.stash || [])
      .filter(it => !isCollectionItem(it)).map(it => it?.name));
    const pct = comp.total ? (comp.stars / comp.total * 100) : 0;
    const next = nextReward(s);
    const cats = catalog();
    const catTabs = [{ key: "all", label: "全部" }, ...cats]
      .map(c => `<button type="button" class="efrMuseumTab${
        ui.category === c.key ? " active" : ""}"
        data-action="museumCategory" data-key="${c.key}">${
        esc(c.label)}</button>`).join("");
    const filterTabs = [["all", "全部"], ["donatable", "寄贈できる"],
      ["unexhibited", "未展示だけ"]]
      .map(([key, label]) => `<button type="button" class="efrMuseumTab${
        ui.filter === key ? " active" : ""}"
        data-action="museumFilter" data-key="${key}">${label}</button>`)
      .join("");
    const viewTabs = [["list", "リスト"], ["grid", "グリッド"]]
      .map(([key, label]) => `<button type="button" class="efrMuseumTab${
        ui.view === key ? " active" : ""}"
        data-action="museumView" data-key="${key}">${label}</button>`)
      .join("");
    const stashCount = name => (s.stash || [])
      .filter(it => it?.name === name)
      .reduce((n, it) => n + Number(it.amount || 1), 0);
    const detailHtml = item => {
      const { stars, frac, remaining } = stageProgress(s, item.name);
      const held = stashCount(item.name);
      return `<div class="efrMuseumDetail">
          <span class="efrMuseumIcon big">${
            root.EFRItemIcons?.markup?.({ name: item.name }, true) || ""
          }</span>
          <div class="efrMuseumDetailBody">
            <strong>${esc(item.name)}</strong>
            <span>${"★".repeat(stars)}${"☆".repeat(MAX_STARS - stars)}
              ${frac}${stars < MAX_STARS
                ? `（次の星まであと${remaining}個）` : ""}</span>
            <small>レア度${item.rarity}・倉庫に${held}個・入手先: ${
              esc(item.hint)}</small>
          </div>
          ${held > 0 && stars < MAX_STARS
            ? `<button type="button" class="efrMuseumDonate"
              data-action="museumExhibit"
              data-name="${esc(item.name)}">寄贈</button>` : ""}
          <button type="button" data-action="museumDetailClose">閉じる</button>
        </div>`;
    };
    const shownCats = cats.filter(c =>
      ui.category === "all" || c.key === ui.category);
    const sections = shownCats.map(c => {
      const pc = comp.perCategory.find(x => x.key === c.key);
      const items = c.items.filter(i => {
        const stars = starsOf(s, i.name);
        if (ui.filter === "donatable") {
          return stashNames.has(i.name) && stars < MAX_STARS;
        }
        if (ui.filter === "unexhibited") return stars === 0;
        return true;
      });
      if (!items.length) return "";
      const cells = items.map(i => {
        const { stars, frac } = stageProgress(s, i.name);
        const held = stashNames.has(i.name);
        const icon = root.EFRItemIcons?.markup?.({ name: i.name }, true)
          || "";
        const starText = "★".repeat(stars) +
          "☆".repeat(MAX_STARS - stars);
        return `<div class="efrMuseumCell star${stars} rarity${
          i.rarity || 1}${stars === 0 ? " unexhibited" : ""}"
          data-action="museumDetail" data-name="${esc(i.name)}"
          role="button" aria-label="${esc(i.name)}">
          <span class="efrMuseumIcon">${icon}${
            stars === 0 ? '<span class="efrMuseumQ">?</span>' : ""}</span>
          <strong class="efrMuseumName">${esc(i.name)}</strong>
          <span class="efrMuseumStars">${starText}</span>
          <span class="efrMuseumFrac">${frac}</span>
          ${held && stars < MAX_STARS
            ? `<button type="button" class="efrMuseumDonate"
            data-action="museumExhibit"
            data-name="${esc(i.name)}">寄贈</button>` : ""}
        </div>${ui.view === "list" && ui.selected === i.name
          ? `<div class="efrMuseumAccordion">${detailHtml(i)}</div>`
          : ""}`;
      }).join("");
      return `<section class="hubSection">
        <h3>${esc(c.label)} ★${pc.shown}/${pc.total}</h3>
        <div class="efrMuseumGrid view-${ui.view}">${cells}</div>
      </section>`;
    }).join("");
    let detail = "";
    if (ui.view === "grid" && ui.selected) {
      const item = catalogItem(ui.selected);
      if (item) detail =
        `<div class="efrMuseumModal">${detailHtml(item)}</div>`;
    }
    return `<div class="hubSection efrMuseumHead">
        <h3>博物館 ★${comp.stars}/${comp.total}</h3>
        <div class="efrMuseumBar"><span style="width:${
          Math.max(0.5, pct).toFixed(2)}%"></span></div>
        ${next ? `<p class="efrMuseumNext">次の報酬「${esc(next.label)}」
          まであと★${next.starsNeeded}</p>` : ""}
        ${ensure(s).titles.length
          ? `<p>${ensure(s).titles.map(esc).join("・")}</p>` : ""}
        <div class="efrMuseumTabs">${catTabs}</div>
        <div class="efrMuseumTabs">${filterTabs}${viewTabs}</div>
      </div>${detail}${sections ||
        '<div class="hubSection"><p>該当する品がありません</p></div>'}`;
  }

  root.EFRMuseum = { catalog, ensure, completion, exhibit, render,
    unexhibitedInStash, exhibitedNames, categoryOf, MILESTONES,
    starsOf, isMaxed, maxedNames, totalStars, perStar, totalNeeded,
    neededForNext, donatedCount, MAX_STARS, DONATIONS_PER_STAR,
    STAGE_MULT, REWARD_LADDER, claimableRewards, claimReward,
    nextReward, isCollectionItem, recoverCollectionItems,
    handleAction, stageProgress };
})();
