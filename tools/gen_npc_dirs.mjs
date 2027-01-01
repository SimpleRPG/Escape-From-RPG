#!/usr/bin/env node
// 農夫・商人の横（right、leftは鏡像）と後ろ（up）を生成する（2027-01-02 次便8153）。
// 正面（down）の色をそのまま使い、横は正面より細い横顔、後ろは顔の肌なし。
// 出力先は画面配線側 assets/char/svg と、みき候補側 assets/miki_candidate/char の両方。
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// 記号→色。A=輪郭の濃茶。農夫: H/I=麦わら帽、D=肌、B=シャツ、C/E/L=青い作業着、G/M=鍬
// 商人: B/I=頭巾と大袋、D=ひげ、H=肌、E/C=青緑の上着、G/K=金の飾り
const PALETTE = {
  farmer: { A:"#34261e", B:"#c9b895", C:"#6e88b0", D:"#fee2c1", E:"#89aadc",
            F:"#2f1f12", G:"#6d5031", H:"#fae29f", I:"#b28b5f", J:"#cbb49a",
            K:"#cc978a", L:"#4e6383", M:"#8e704c" },
  merchant: { A:"#34261e", B:"#a97754", C:"#94baaf", D:"#cbb69c", E:"#76958c",
              F:"#402718", G:"#c3a462", H:"#fee4c3", I:"#8a5f3f", J:"#1e110a",
              K:"#f3cd7a", L:"#675952", M:"#a28c81", N:"#5c4430", O:"#a98a4e",
              P:"#817067" },
};
const GRIDS = {
  farmer: {
    right: [
      "................",
      ".....AAAA.......",
      "....AGHHGA......",
      "..AAIIIIIIIIA...",
      "....ADDDDDA.....",
      "....ADDDFDA.....",
      "....AJDKDDAA....",
      ".....AJJJA......",
      "....ABBBBBA.GG..",
      "...ADBBBBBAGG...",
      "...ADBECCBAG....",
      "....ABECCLAG....",
      "....AECCCLAG....",
      "....AECCCLAG....",
      "....AECCLAG.....",
      "...AECA.LLAG....",
      "...AECA..LLA....",
      "..AFFA....LA....",
      "..AAAA...AAAA...",
      "................",
    ],
    up: [
      "................",
      "....AAAAA.......",
      "....AGHHGA......",
      "..AAHHHHHAA.....",
      "..AAIIIIIAA.....",
      "....AGGGGA......",
      "....AGGGGA......",
      "...ABBBBBA..GG..",
      "..ABBBBBBBAGG...",
      "..ABBBCCBBA.G...",
      "..ADBCBBCDA.G...",
      "..ABCCBBCCA.G...",
      "..ABECCCCLA.G...",
      "..ABECCCCLA.G...",
      "...AECCCCLA.....",
      "....AECCLA......",
      "...AECCCLA......",
      "...AEF.CLFA.....",
      "...AAAAAAA......",
      "................",
    ],
  },
  merchant: {
    right: [
      "................",
      ".....AAAA.......",
      "....AFBBBA......",
      "...AABBBBBA.....",
      "..ABBBBBBDA.....",
      "..ABIBBHHHHA....",
      ".AIBIBBHHJHA....",
      ".AIBIBBHHHHAA...",
      ".AIBIBBDDDDDA...",
      ".AIBIBEDDDDDA...",
      ".AIBIBECEEDA....",
      ".AIBIBECEEGA....",
      "..ABIBECEGGA....",
      "..ABIBEEGGA.....",
      "..ABIBEEEA......",
      "...AEEEEA.......",
      "...AEFFA........",
      "..AEFA.FFA......",
      "..AAAA.AAAA.....",
      "................",
    ],
    up: [
      "................",
      ".....AAA........",
      "....AFBFA.......",
      "...ABBBBBA......",
      "...ABBBBBBA.....",
      "....ABBBBA......",
      "...AIBBBBIA.....",
      "..AIBBBBBBIA....",
      "..AIBBBBBBIA....",
      "..AEIBBBBIEA....",
      "..AEIBOBBIEA....",
      "..AEEIBBIIEA....",
      "..AGEEEEEEGA....",
      "..AGEEEEEEGA....",
      "..AEEEEEEEEA....",
      "...AEEEEEEA.....",
      "....AMFFMA......",
      "...AJPFFLJA.....",
      "...AAAAAAA......",
      "................",
    ],
  },
};

function svg(grid, palette) {
  const rects = [];
  grid.forEach((row, y) => {
    let x = 0;
    while (x < 16) {
      const ch = row[x];
      if (ch === ".") { x++; continue; }
      let w = 1;
      while (x + w < 16 && row[x + w] === ch) w++;
      rects.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${palette[ch]}"/>`);
      x += w;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="20" viewBox="0 0 16 20" shape-rendering="crispEdges">\n${rects.join("\n")}\n</svg>\n`;
}
const mirror = grid => grid.map(row => [...row].reverse().join(""));
for (const [kind, dirs] of Object.entries(GRIDS)) {
  const out = { right: dirs.right, left: mirror(dirs.right), up: dirs.up };
  for (const [dir, grid] of Object.entries(out)) {
    if (grid.length !== 20 || grid.some(r => r.length !== 16))
      throw new Error(`${kind}_${dir}: grid must be 16x20`);
    const text = svg(grid, PALETTE[kind]);
    writeFileSync(join(ROOT, "assets/char/svg", `${kind}_${dir}.svg`), text);
    writeFileSync(join(ROOT, "assets/miki_candidate/char", `${kind}_${dir}.svg`), text);
    console.log(`${kind}_${dir}.svg`);
  }
}
