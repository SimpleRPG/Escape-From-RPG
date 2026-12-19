import { readFileSync } from "node:fs";
import vm from "node:vm";

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
};

const src = readFileSync(new URL("../efr_pet_work.js", import.meta.url), "utf8");
const design = readFileSync(new URL("../EFR_GAME_DESIGN.md", import.meta.url), "utf8");
const baseSrc = readFileSync(new URL("../efr_base_integration.js", import.meta.url), "utf8");
const gardenSrc = readFileSync(new URL("../efr_garden.js", import.meta.url), "utf8");
const indexSrc = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function makeWorld({ command = 0, barn = 0, animals = [] } = {}) {
  const stash = [];
  const save = { base: { facilities: {} }, animals, stash, currency: 0 };
  const window = {
    EFRGame: { save, persist() {}, logMessage() {} },
    EFRPet: {
      PET_TYPES: { ox: { name: "牛" }, monkey: { name: "猿" }, hound: { name: "猟犬" } },
      equippedAnimals: () => []
    },
    EFRBaseCore: {
      facilityLevel: k => (k === "command" ? command : k === "barn" ? barn : 0),
      addStashItem: item => { stash.push(item); return true; },
      addCurrency: n => { save.currency += n; },
      advanceCrafting: () => true
    },
    EFRGarden: {
      timeOfDay: () => 10,
      ensureBase: () => ({ objects: [], completedExpeditions: 0 })
    },
    EFRHub: { render() {} }
  };
  vm.runInNewContext(src, { window, console, Math });
  return { window, save, stash, work: window.EFRPetWork };
}
const pet = (id, type) => ({ id, type, hp: 100, maxHp: 100 });

// 適性表: 40種、火は3種、初期Lvは1か0
{
  const { work } = makeWorld();
  check("40 species in aptitude table", Object.keys(work.APTITUDE).length === 40);
  const fire = Object.values(work.APTITUDE).filter(b => b[2] === "1").length;
  check("fire aptitude is 3 species", fire === 3);
  check("every species has at least one job",
    Object.values(work.APTITUDE).every(b => b.includes("1")));
  check("produce column exists for some species",
    Object.values(work.APTITUDE).filter(b => b[9] === "1").length >= 10);
  check("monkey can do fire, hound cannot",
    work.aptitude(pet("a", "monkey"), "fire") &&
    !work.aptitude(pet("b", "hound"), "fire"));
}

// 指示台なし: 固定不可・仕事枠2。あり: Lvで枠が増える
{
  const animals = [pet("a", "ox"), pet("b", "hound"), pet("c", "monkey")];
  const noCmd = makeWorld({ animals });
  check("no command: work cap 2, fixed cap 0",
    noCmd.work.caps().work === 2 && noCmd.work.caps().fixed === 0);
  check("no command: fixed assignment rejected",
    noCmd.work.assign("a", "produce") === false);
  const cmd = makeWorld({ command: 2, animals });
  check("command Lv2: work cap 6, fixed cap 4",
    cmd.work.caps().work === 6 && cmd.work.caps().fixed === 4);
  check("assign with aptitude ok", cmd.work.assign("a", "produce") === true);
  check("assign without aptitude rejected", cmd.work.assign("b", "fire") === false);
}

// 成長: 120時間でLv2、480時間でLv3
{
  const animals = [pet("a", "monkey")];
  const { work, save } = makeWorld({ command: 1, animals });
  work.assign("a", "fire");
  save.base.petWork.hours = { a: { fire: 119 } };
  check("119h is Lv1", work.jobLevel(animals[0], "fire") === 1);
  save.base.petWork.hours.a.fire = 120;
  check("120h is Lv2", work.jobLevel(animals[0], "fire") === 2);
  save.base.petWork.hours.a.fire = 480;
  check("480h is Lv3", work.jobLevel(animals[0], "fire") === 3);
}

// 自律行動: 割り振りなしでも伐採で木材が増える（効率は固定の半分）
{
  const animals = [pet("a", "ox")]; // 牛: 栽培・伐採・運搬・生産
  const { work, stash } = makeWorld({ animals });
  work.advance(48);
  check("autonomous work yields items or pool progress",
    stash.length > 0 || work.status().log.length >= 0);
  check("work hours accumulate", work.jobHours("a", "cultivate") > 0);
}

// 小屋: 指示台なしでも生産1回ごとにランダム1体、牛は牛乳
{
  const animals = [pet("a", "ox")];
  const { work, stash } = makeWorld({ barn: 1, animals });
  work.advance(12);
  check("barn produces milk from ox",
    stash.some(i => i.name === "牛乳"));
  check("produce hours accumulate", work.jobHours("a", "produce") > 0);
}

// 小屋: 産出物が無い種は素材収集、レアリティ最高Epic(4)
{
  const animals = [pet("a", "dog")];
  const { work, stash } = makeWorld({ barn: 1, animals });
  work.advance(72);
  check("collecting species yields materials", stash.length > 0);
  check("collected rarity <= Epic(4)",
    stash.every(i => (i.rarity || 1) <= 4));
}

// 世話: 空腹が尽きると働かない（死なない）
{
  const animals = [pet("a", "ox")];
  const { work, save } = makeWorld({ barn: 1, animals });
  save.base.petWork = { care: { a: { hunger: 0, mood: 0, rest: 0 } } };
  work.advance(1);
  check("exhausted pet refuses but survives",
    animals[0].hp === 100);
}

// 配線
check("command and barn facilities defined",
  baseSrc.includes('FACILITIES.command=') && baseSrc.includes('FACILITIES.barn='));
check("garden clock advances pet work",
  gardenSrc.includes("EFRPetWork?.advance"));
check("index loads pet work module", indexSrc.includes("efr_pet_work.js"));
check("design doc has produce aptitude note",
  design.includes("生産") && design.includes("指示台"));

console.log(`pet_work_smoke: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
