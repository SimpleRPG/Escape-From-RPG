/*
 * EFR 銃のモデル別アイコン登録表（2026-12-09）
 *
 * 実在モデル名の銃アイテムは、クラス絵（rifle / pistol 等の共有
 * マスター）ではなくモデル専用マスター
 * assets/items/svg/武器/gun_<slug>.svg を使う。登録はアイテム名
 * （表示名）単位で、クラス絵へのフォールバックは itemIconKey 側に残る。
 * 生成器: ~/workspace/efr_gun_models_gen.py
 */
window.EFR_GUN_MODEL_ICONS = {
  "Glock 26": {"assetKey": "gun_glock26", "classKey": "pistol"},
  "M1911": {"assetKey": "gun_m1911", "classKey": "pistol"},
  "デザートイーグル": {"assetKey": "gun_desert_eagle", "classKey": "pistol"},
  "コルト・パイソン": {"assetKey": "gun_colt_python", "classKey": "pistol"},
  "CZ 75": {"assetKey": "gun_cz75", "classKey": "pistol"},
  "Glock 18": {"assetKey": "gun_glock18", "classKey": "pistol"},
  "MAC-10": {"assetKey": "gun_mac10", "classKey": "smg"},
  "トンプソン": {"assetKey": "gun_thompson", "classKey": "smg"},
  "UMP45": {"assetKey": "gun_ump45", "classKey": "smg"},
  "MP5SD": {"assetKey": "gun_mp5sd", "classKey": "smg"},
  "MP5": {"assetKey": "gun_mp5", "classKey": "smg"},
  "ベクター": {"assetKey": "gun_vector", "classKey": "smg"},
  "モスバーグ 500": {"assetKey": "gun_mossberg500", "classKey": "shotgun"},
  "M870": {"assetKey": "gun_m870", "classKey": "shotgun"},
  "Saiga-12": {"assetKey": "gun_saiga12", "classKey": "shotgun"},
  "AA-12": {"assetKey": "gun_aa12", "classKey": "shotgun"},
  "ベネリ M4": {"assetKey": "gun_benelli_m4", "classKey": "shotgun"},
  "SPAS-12": {"assetKey": "gun_spas12", "classKey": "shotgun"},
  "AKS-74U": {"assetKey": "gun_aks74u", "classKey": "rifle"},
  "AK-47": {"assetKey": "gun_ak47", "classKey": "rifle"},
  "SCAR-H": {"assetKey": "gun_scar_h", "classKey": "rifle"},
  "HK416": {"assetKey": "gun_hk416", "classKey": "rifle"},
  "AS Val": {"assetKey": "gun_as_val", "classKey": "rifle"},
  "M16": {"assetKey": "gun_m16", "classKey": "rifle"},
  "M4A1": {"assetKey": "gun_m4a1", "classKey": "rifle"},
  "SR-25": {"assetKey": "gun_sr25", "classKey": "marksman"},
  "M14": {"assetKey": "gun_m14", "classKey": "marksman"},
  "Mk 14 EBR": {"assetKey": "gun_mk14_ebr", "classKey": "marksman"},
  "PSG-1": {"assetKey": "gun_psg1", "classKey": "marksman"},
  "SVD": {"assetKey": "gun_svd", "classKey": "marksman"},
  "M24": {"assetKey": "gun_m24", "classKey": "sniper"},
  "VSS": {"assetKey": "gun_vss", "classKey": "sniper"},
  "AWP": {"assetKey": "gun_awp", "classKey": "sniper"},
  "M200": {"assetKey": "gun_m200", "classKey": "sniper"},
  "バレットM82": {"assetKey": "gun_barrett_m82", "classKey": "sniper"},
  "M700": {"assetKey": "gun_m700", "classKey": "bolt"},
  "ウィンチェスター M70": {"assetKey": "gun_winchester_m70", "classKey": "bolt"},
  "Kar98k": {"assetKey": "gun_kar98k", "classKey": "bolt"},
  "モシン・ナガン": {"assetKey": "gun_mosin_nagant", "classKey": "bolt"},
  "M40": {"assetKey": "gun_m40", "classKey": "bolt"},
};

window.efrGunModelIcon = function (item) {
  if (!item || item.kind !== "firearm" || !item.name) return null;
  return window.EFR_GUN_MODEL_ICONS[item.name] || null;
};
