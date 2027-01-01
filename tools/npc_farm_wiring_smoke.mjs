#!/usr/bin/env node
// NPC・農場建物の画面配線判定（2027-01-02 次便8149）。
// 絵ファイルの存在だけでなく、efr_map_art.js を実際に実行して
// 農夫・商人・農場建物5種の絵が描画経路へ入ることを確かめる。
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

const drawnPaths = [];
class StubImage {
  set src(v) { this._src = v; this.naturalWidth = 16; this.naturalHeight = 20; this.onload?.(); }
  get src() { return this._src; }
}
const ctxStub = new Proxy({}, {
  get: (t, k) => {
    if (k === "measureText") return () => ({ width: 30 });
    if (k === "drawImage") return (cv) => { if (cv?.__path) drawnPaths.push(cv.__path); };
    if (typeof k === "string") return t[k] ?? (() => {});
    return undefined;
  },
  set: (t, k, v) => { t[k] = v; return true; }
});
const sandbox = {
  console, performance, Math,
  Image: StubImage,
  document: {
    createElement: () => ({
      width: 0, height: 0, __path: null,
      getContext: function () {
        const self = this;
        return { imageSmoothingEnabled: false,
          drawImage: (image) => { self.__path = image?.src || null; } };
      }
    })
  },
  window: {}
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(ROOT, "efr_map_art.js"), "utf8"), sandbox);
const art = sandbox.EFRMapArt;
check("EFRMapArt.drawNpc exported", typeof art?.drawNpc === "function");

for (const kind of ["farmer", "merchant"]) {
  drawnPaths.length = 0;
  const ok = art.drawNpc(ctxStub, kind, 100, 100);
  check(`drawNpc ${kind} draws sprite`, ok && drawnPaths.some(p => p.endsWith(`${kind}_down.svg`)),
    drawnPaths.join(","));
}
check("drawNpc unknown kind rejected", art.drawNpc(ctxStub, "dragon", 0, 0) === false);

// 畑エリアの建物4種＋脇の井戸・農夫で農場建物5種全部が画面経路へ入る
const seen = new Set();
for (const name of ["倉庫", "民家", "住宅", "施設"]) {
  drawnPaths.length = 0;
  const ok = art.drawBuilding(ctxStub, {
    id: 3, name, area: "畑", x: 0, y: 0, w: 260, h: 220,
    door: { x: 106, y: 212, w: 48, h: 24, open: false }
  }, false);
  check(`farm building ${name} draws`, ok === true);
  drawnPaths.forEach(p => seen.add(p));
}
for (const f of ["prop_farm_barn.svg", "prop_farm_house.svg", "prop_farm_hut.svg",
                 "prop_farm_windmill.svg", "prop_farm_well.svg", "farmer_right.svg"]) {
  check(`screen path includes ${f}`, [...seen].some(p => p.endsWith(f)),
    [...seen].join(","));
}
// 畑以外では農場絵に寄らない
drawnPaths.length = 0;
art.drawBuilding(ctxStub, {
  id: 3, name: "倉庫", area: "工場", x: 0, y: 0, w: 260, h: 220,
  door: { x: 106, y: 212, w: 48, h: 24, open: false }
}, false);
check("non-farm warehouse keeps warehouse prop",
  drawnPaths.some(p => p.endsWith("prop_warehouse.svg")) &&
  !drawnPaths.some(p => p.includes("prop_farm")));

// 商人はイベント描画から呼ばれる（配線の呼び出し側）
const events = readFileSync(join(ROOT, "efr_events.js"), "utf8");
check("events draw merchant via drawNpc", events.includes('drawNpc?.(ctx, "merchant"'));
for (const kind of ["farmer", "merchant"]) for (const d of ["down", "left", "right", "up"]) {
  check(`assets/char/svg/${kind}_${d}.svg exists`,
    existsSync(join(ROOT, `assets/char/svg/${kind}_${d}.svg`)));
  drawnPaths.length = 0;
  const ok = art.drawNpc(ctxStub, kind, 100, 100, d);
  check(`drawNpc ${kind} ${d} draws`, ok && drawnPaths.some(p => p.endsWith(`${kind}_${d}.svg`)),
    drawnPaths.join(","));
}
drawnPaths.length = 0;
check("drawNpc bad dir falls back to down",
  art.drawNpc(ctxStub, "farmer", 100, 100, "diagonal") &&
  drawnPaths.some(p => p.endsWith("farmer_down.svg")), drawnPaths.join(","));
console.log(`npc_farm_wiring_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
