#!/usr/bin/env node
// Starter ammo smoke: class starter spare ammo is 4 stacks
// (2026-12-12, kiria). Gunner handgun -> 9mm 60x4=240, rogue bow ->
// arrows 30x4=120. Backpack/stash plans split by stack limit, so the
// footprint is 4 cells, inside the 9-cell pocket base alone.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = f => readFileSync(join(ROOT, f), "utf8");
const game = read("game.js");
const magic = read("efr_magic.js");
const index = read("index.html");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, detail); }
};

const slice = (src, start, end) => {
  const i = src.indexOf(start);
  const j = src.indexOf(end, i);
  if (i < 0 || j < 0) throw new Error(`slice not found: ${start}`);
  return src.slice(i, j);
};

const sandbox = {
  console,
  window: {
    EFRContentExpansion: {
      __recipes: ["9mm", "矢"].map(name => ({
        output: { kind: "ammo", name },
        make: () => ({ name, kind: "ammo", amount: 1, slots: 1 }),
      })),
    },
  },
  player: { loot: [] },
  cloneItem: item => ({ ...item }),
  jobWheelEffects: () => ({}),
};
vm.createContext(sandbox);

const code = [
  slice(game, "const AMMO_STACK_LIMITS=", "function ammoFamily"),
  slice(game, "function ammoFamily", "function ammoStackLimit"),
  slice(game, "function ammoStackLimit", "function ammoUnitWeight"),
  slice(game, "function ammoUnitWeight", "function normalizeAmmoAmount"),
  slice(game, "function normalizeAmmoAmount", "function itemWeight"),
  slice(game, "function ensureItemWeight", "\nfunction "),
  slice(game, "function backpackAmmoPlan", "/* 素材の取得時マージ"),
  "const G=()=>({ammoStackLimit});",
  slice(magic, "function createClassStarterAmmo", "// ゲーム開始時の小さいバッグ"),
  "({createClassStarterAmmo,backpackAmmoPlan,ammoStackLimit});",
].join("\n");
const api = vm.runInContext(code, sandbox);

const gunner = api.createClassStarterAmmo(
  { name: "ハンドガン", kind: "firearm", magSize: 12, ammoType: "9mm" });
check("gunner starter ammo is 9mm x240 (4 stacks of 60)",
  gunner?.name === "9mm" && gunner.amount === 240,
  JSON.stringify(gunner));

const rogue = api.createClassStarterAmmo(
  { name: "狩猟弓", kind: "firearm", magSize: 1, ammoType: "矢" });
check("rogue starter ammo is arrows x120 (4 stacks of 30)",
  rogue?.name === "矢" && rogue.amount === 120,
  JSON.stringify(rogue));

for (const [label, ammo] of [["gunner", gunner], ["rogue", rogue]]) {
  const plan = api.backpackAmmoPlan(ammo);
  const limit = api.ammoStackLimit(ammo);
  check(`${label} ammo splits into 4 full stacks`,
    plan.additions.length === 4 &&
    plan.additions.every(s => s.amount === limit),
    JSON.stringify(plan.additions.map(s => s.amount)));
  check(`${label} ammo footprint 4 cells fits pocket base 9`,
    plan.additions.length <= 9);
  const weight = plan.additions.reduce((sum, s) => sum + s.weight, 0);
  check(`${label} ammo weight is sane (<3kg)`,
    weight > 0 && weight < 3, String(weight));
}

check("no starter ammo without ammoType",
  api.createClassStarterAmmo({ name: "ショートソード", magSize: 0 }) === null);

const m = index.match(/efr_magic\.js\?v=(\d{8})-(\d+)/);
check("efr_magic.js version is 20261212-2 or later",
  Boolean(m) && (m[1] > "20261212" ||
    (m[1] === "20261212" && Number(m[2]) >= 2)),
  m ? m[0] : "no version");

console.log(`\nstarter_ammo_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
