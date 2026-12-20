#!/usr/bin/env node
// 生成数値・表示文字列の横展開検出器（2026-12-20 きりあ実機報告の横展開）。
// スキルホイール極致の複利異常（+25628.93ms / -100%）は、生成コードを
// 触るスモークが無く素通りした。同じ型を他系統でも捕まえるため、
// 生成関数を実際に評価して数える:
//  1. 倉庫強化コストの単調性（Lv2=20,000 / Lv8=2,000 の桁入れ替わりを検出。
//     価格10倍化 3aee9f3 で Lv2 だけ100倍・Lv8だけ据え置きになっていた）
//  2. オプション定義80件の説明文%範囲と、rng=1 でも抽選が落ちないこと
//  3. 遺物の全ゾーン×濃度×強化段の効果ラベル妥当範囲
//  4. 素材品目別価格表の有限性・正値
//  5. 詳細パネル配分の横展開: 製作キューの設備状態が名前を潰さない、
//     振り直しボタンが折り返さない、長文ステータス行が4列セルに潰れない
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

/* ---- 1) 倉庫強化コスト: 目標Lvが上がるほど通貨コストも上がる ---- */
{
  const base = read("efr_base_integration.js");
  const block = base.slice(base.indexOf("const WAREHOUSE_LEVEL_COSTS"),
    base.indexOf("function warehouseState()"));
  const costs = [...block.matchAll(/(\d+):\{materials:[\s\S]*?currency:(\d+)\}/g)]
    .map(m => [Number(m[1]), Number(m[2])]);
  console.log("warehouse costs:", costs.map(([lv, c]) => `Lv${lv}=${c}`).join(" "));
  check("warehouse level costs cover Lv2-10", costs.length === 9,
    `found ${costs.length}`);
  check("warehouse currency cost strictly increases with level",
    costs.every(([, c], i) => i === 0 || c > costs[i - 1][1]),
    costs.map(([lv, c]) => `Lv${lv}=${c}`).join(" "));
}

/* ---- 2) オプション: 説明文の%と抽選の境界 ---- */
{
  globalThis.window = { EFRGame: { save: { equipment: {} } } };
  eval(read("efr_options.js"));
  const O = window.EFREquipmentOptions;
  let pctBad = 0, fxBad = 0;
  for (const def of O.DEFS) {
    for (const m of String(def.desc).matchAll(/([+-]?\d+(?:\.\d+)?)%/g)) {
      const v = Number(m[1]);
      if (!Number.isFinite(v) || v <= -100 || v > 100) pctBad++;
    }
    const walk = o => {
      for (const v of Object.values(o || {})) {
        if (typeof v === "number" && !Number.isFinite(v)) fxBad++;
        else if (v && typeof v === "object") walk(v);
      }
    };
    walk(def.fx);
  }
  console.log(`option defs scanned: ${O.DEFS.length}, bad %: ${pctBad}, bad fx: ${fxBad}`);
  check("option descriptions have no -100% / over-+100% / non-finite fx",
    pctBad === 0 && fxBad === 0);

  // rng が上限1を返しても抽選が落ちない（核付与側と同じ剰余ガード）
  let rolled = null, threw = "";
  try {
    rolled = O.rollOptions({ kind: "weapon", rarity: 5, options: [] }, () => 1);
  } catch (e) { threw = String(e); }
  check("rollOptions survives rng()=1", Array.isArray(rolled) && rolled.length === 4,
    threw || JSON.stringify(rolled));
}

/* ---- 3) 遺物: 全ゾーン×濃度×強化段のラベル ---- */
{
  globalThis.window = {
    EFRGame: { save: { base: { facilities: {} }, stash: [], equipment: { relic: null } },
      persist() {}, logMessage() {} },
    EFRBaseCore: { facilityLevel: () => 3, materialCount: () => 0,
      consumeMaterials: () => true },
    EFRItemIcons: { markup: () => "" },
  };
  eval(read("efr_relic.js"));
  const R = window.EFRRelic;
  let n = 0, bad = 0; const examples = [];
  for (const zone of ["toxic", "energy", "biological"]) {
    for (const c of [0, 0.5, 1]) {
      for (let i = 0; i < 200; i++) {
        const relic = R.makeRelic(zone, c);
        relic.purified = true; relic.contaminated = false;
        for (let enhance = 0; enhance <= R.MAX_ENHANCE; enhance++) {
          relic.enhance = enhance;
          const label = R.effectLabel(relic);
          n++;
          if (/Infinity|NaN|e\+\d+|ms/.test(label) ||
              /[+-]\d{3,}%/.test(label) ||
              !Number.isFinite(R.effectOf(relic).value)) {
            bad++; if (examples.length < 5) examples.push(label);
          }
        }
      }
    }
  }
  console.log(`relic labels scanned: ${n}, bad: ${bad}`);
  check("relic effect labels stay in sane range at every enhance level",
    bad === 0, examples.join(" / "));
}

/* ---- 4) 素材品目別価格表 ---- */
{
  globalThis.window = {};
  eval(read("efr_material_prices.js"));
  const prices = Object.entries(window.EFRMaterialPrices || {});
  const bad = prices.filter(([, v]) => !Number.isFinite(v) || v <= 0);
  console.log(`material prices scanned: ${prices.length}, bad: ${bad.length}`);
  check("material price table is finite and positive", prices.length > 300 && bad.length === 0,
    bad.slice(0, 5).map(([k, v]) => `${k}=${v}`).join(","));
}

/* ---- 5) 詳細パネル配分の横展開（名前潰れ型） ---- */
{
  const hub = read("efr_hub.js");
  const css = read("style.css");
  // 製作キュー: 設備状態（長い状態文）は名前と同行で幅を取り合わず全幅2行目へ
  check("craft queue facility status drops to full-width second line",
    /\.hubCraftQueueRow\{[^}]*flex-wrap:wrap/.test(css) &&
    /\.hubCraftQueueRow \.hubRecipeStatus\{[^}]*order:4;[^}]*flex:1 1 100%/.test(css));
  // 振り直し行: ボタンは折り返さず、状態文側が縮む
  check("wheel respec button never wraps, status text shrinks",
    /\.efrWheelRespec button\{[^}]*flex:0 0 auto;[^}]*white-space:nowrap/.test(css) &&
    /\.efrWheelRespec span\{[^}]*flex:1 1 auto;[^}]*min-width:0/.test(css));
  // アイテム/武器詳細: 長文行（説明・使い道・オプション・効果）は4列セルでなく全幅
  check("long detail stat rows span full width",
    hub.includes("function detailStatWideClass(") &&
    (hub.match(/detailStatWideClass\(label,value\)/g) || []).length >= 3 &&
    /\.weaponDetailStat\.wide\{[^}]*grid-column:1\/-1/.test(css));
}

console.log(`\ngenerated_values_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
