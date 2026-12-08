/*
 * EFR アイコンのグリッド占有比バリアント（2026-12-08、案A）
 *
 * アイテムのグリッド占有 [gridW, gridH] の約分比に合わせた
 * 非正方形アイコン版の登録表。版ファイルは
 * assets/items/svg/icon/<key>__<rw>x<rh>.svg（1マス=32px で描画）。
 * itemIconMarkup がこの表を引き、版がある占有比では版を、
 * 無ければ従来の正方形アイコン <key>.svg を使う。
 * このファイル自体が無い/読めない環境では全て従来アイコンになる。
 */
window.EFR_ICON_VARIANTS = {
  "armorHeavy__3x2": 1,
  "armorLight__3x2": 1,
  "vest__3x2": 1,
  "packSmall__2x3": 1,
  "pack_boston__2x3": 1,
  "pack_canvas__2x3": 1,
  "pack_leather__2x3": 1,
  "pack_scout__2x3": 1,
  "pack_tactical__2x3": 1,
  "axeLarge__1x3": 1,
  "cable__1x4": 1,
  "halberd__1x2": 1,
  "longFrame__1x4": 1,
  "marksman__5x2": 1,
  "mat_coil_01__1x3": 1,
  "mat_coil_03__1x3": 1,
  "mat_coil_05__1x3": 1,
  "mat_coil_06__1x3": 1,
  "mat_lumber_01__1x4": 1,
  "mat_lumber_02__1x4": 1,
  "mat_lumber_03__1x4": 1,
  "mat_lumber_04__1x4": 1,
  "mat_lumber_05__1x4": 1,
  "mat_lumber_06__1x4": 1,
  "mat_lumber_07__1x4": 1,
  "mat_lumber_08__1x4": 1,
  "mat_lumber_10__1x4": 1,
  "mat_lumber_11__1x4": 1,
  "mat_lumber_12__1x4": 1,
  "mat_plateH_01__1x2": 1,
  "mat_unit_07__2x3": 1,
  "mat_unit_11__3x2": 1,
  "metalPipe__1x4": 1,
  "mutantCore__3x4": 1,
  "opticUnit__2x3": 1,
  "packLarge__3x4": 1,
  "plateCrest__2x3": 1,
  "plateGold__1x2": 1,
  "plateRecord__2x3": 1,
  "rifle__3x2": 1,
  "sensorUnit__2x3": 1,
  "shotgun__2x1": 1,
  "solarPanel__1x2": 1,
  "staffFire__1x4": 1,
  "staffIce__1x4": 1,
  "staffLightning__1x4": 1,
  "staff__1x4": 1,
  "wood__1x4": 1,
  "axe__1x3": 1,
  "bat__1x3": 1,
  "battleaxe__1x3": 1,
  "bolt__5x2": 1,
  "bow__1x2": 1,
  "chainsaw__1x3": 1,
  "club__1x2": 1,
  "club__1x3": 1,
  "compoundBow__1x2": 1,
  "crossbow__3x2": 1,
  "crowbar__1x3": 1,
  "dish_cheese__2x1": 1,
  "dish_oil__1x2": 1,
  "dish_sugar__2x1": 1,
  "dish_vinegar__1x2": 1,
  "flail__1x3": 1,
  "greatsword__1x4": 1,
  "hammer__1x3": 1,
  "katana__1x2": 1,
  "katana__1x3": 1,
  "katana__1x4": 1,
  "knife__1x2": 1,
  "longsword__1x3": 1,
  "machete__1x2": 1,
  "machete__1x3": 1,
  "morningstar__1x3": 1,
  "naginata__1x4": 1,
  "pipe__1x3": 1,
  "rifle__2x1": 1,
  "shears__1x2": 1,
  "shield__2x3": 1,
  "shortsword__1x2": 1,
  "shortsword__1x3": 1,
  "shortsword__1x4": 1,
  "sickle__1x3": 1,
  "smg__3x2": 1,
  "sniper__5x2": 1,
  "spear__1x4": 1,
  "tonfa__1x2": 1,
  "warhammer__1x3": 1
};

window.efrIconFileName = function (key, gridW, gridH) {
  var w = Math.max(1, gridW | 0), h = Math.max(1, gridH | 0);
  var a = w, b = h;
  while (b) { var t = a % b; a = b; b = t; }
  var rk = key + "__" + (w / a) + "x" + (h / a);
  return (window.EFR_ICON_VARIANTS && window.EFR_ICON_VARIANTS[rk])
    ? rk + ".svg"
    : key + ".svg";
};
