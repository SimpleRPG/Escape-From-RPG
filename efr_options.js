/* EFR EQUIPMENT OPTIONS
 * 装備オプション（追加効果）：レア度2から付く。数は★2=1個、★3=2個、
 * ★4=3個、★5=4個。付くのは武器（近接／銃器／魔法の杖）と防具だけ。
 * カスタムパーツとバックパックには付けない。
 * 保存形式：item.options = ["melee_sharp", ...] のID配列。
 */
(() => {
  "use strict";

  const G = () => window.EFRGame;

  /* fx の意味:
   * damageMult/cooldownMult/rangeMult/knockbackMult/weightMult/speedMult/noiseMult:
   *   その装備・装備者の対応ステータスへの倍率
   * critChance/critDamageMult: クリティカル率と倍率
   * lifesteal/mpSteal: 与ダメージに対する回復割合
   * status: {type:"burn"|"slow"|"bleed", chance} 状態異常付与（武器1つに最大1種）
   * firstStrikeMult: 未警戒の敵への与ダメ倍率 / alertedMult: 警戒済みの敵への倍率
   * executeMult: HP30%以下の敵への倍率 / lowHpDamageMult: 自HPが閾値以下での倍率
   * combo: {every, mult} 同じ敵への連続命中で every 回目に mult 倍（近接）
   * durabilitySave: 耐久消費を無効化する確率
   * woodcut: 伐採の木材+100% / extraLootChance: 撃破時の素材追加抽選確率
   * spreadMult: 拡散倍率 / recoilMult: 拡散蓄積倍率 / falloffBoost: 距離減衰の緩和
   * magMult: マガジン容量倍率 / reloadMult: リロード時間倍率 / ammoSaveChance: 節弾確率
   * pierce: {count, ratio} 貫通 / knockbackFlat: 銃器ヒット時の絶対ノックバック
   * spellPowerMult/elementalMult/stationaryMult: スペル威力系倍率
   * mpCostMult: 消費MP倍率 / mpRegenMult: MP自然回復倍率 / maxMpBonus: 最大MP加算
   * burnPowerMult/burnDurationAdd: 燃焼の威力・時間 / frostDurationMult: 凍結・鈍化時間倍率
   * chainBonus: 連鎖対象+ / aoeMult: 効果範囲倍率
   * reductionFlat: 防具の固定軽減加算 / percentReduction: %軽減（オプション由来は合計25%上限）
   * reflectDamage: 反射ダメージ / dodgeChance: 回避確率 / maxHpBonus: 最大HP加算
   * hpRegen: HP自然回復/秒 / dotResist: 継続ダメージ軽減 / burnResist: 燃焼軽減
   * coldResist: 凍結・鈍化時間の軽減 / bagBonus: バッグ容量加算
   * nightReduction: 夜間（ボス日除く）の%軽減 / lowHpReduction: 自HP30%以下での%軽減
   * killHeal: 撃破時HP回復 / weightPenaltyRelief: 荷重による速度低下の緩和
   * deathSave: 致死ダメージをHP1で耐える（出撃ごとに1回）
   */
  const DEFS = [
    /* ---------- 近接 20 ---------- */
    {id:"melee_sharp",pool:"melee",name:"鋭利",desc:"ダメージ +10%",fx:{damageMult:1.10}},
    {id:"melee_heavy",pool:"melee",name:"重撃",desc:"ダメージ +16%／間隔 +8%",group:"pace",fx:{damageMult:1.16,cooldownMult:1.08}},
    {id:"melee_swift",pool:"melee",name:"疾風",desc:"間隔 -12%",group:"pace",fx:{cooldownMult:.88}},
    {id:"melee_reach",pool:"melee",name:"間合い",desc:"射程 +15%",fx:{rangeMult:1.15}},
    {id:"melee_knock",pool:"melee",name:"打ち崩し",desc:"ノックバック +60%",fx:{knockbackMult:1.6}},
    {id:"melee_crit",pool:"melee",name:"会心",desc:"クリティカル率 +12%（1.6倍）",fx:{critChance:.12,critDamageMult:1.6}},
    {id:"melee_critdmg",pool:"melee",name:"急所読み",desc:"クリティカル率 +5%／クリティカルダメージ +40%",fx:{critChance:.05,critDamageMult:2.0}},
    {id:"melee_lifesteal",pool:"melee",name:"吸血",desc:"与ダメージの4%をHP回復",fx:{lifesteal:.04}},
    {id:"melee_burn",pool:"melee",name:"発火",desc:"命中時25%で燃焼付与",group:"status",fx:{status:{type:"burn",chance:.25}}},
    {id:"melee_frost",pool:"melee",name:"凍結付着",desc:"命中時20%で鈍化付与",group:"status",fx:{status:{type:"slow",chance:.20}}},
    {id:"melee_bleed",pool:"melee",name:"裂傷",desc:"命中時25%で出血付与",group:"status",fx:{status:{type:"bleed",chance:.25}}},
    {id:"melee_first",pool:"melee",name:"先制",desc:"未警戒の敵への初撃ダメージ +35%",fx:{firstStrikeMult:1.35}},
    {id:"melee_execute",pool:"melee",name:"処刑",desc:"HP30%以下の敵へのダメージ +25%",fx:{executeMult:1.25}},
    {id:"melee_combo",pool:"melee",name:"連撃",desc:"同じ敵への連続命中3回目ごとにダメージ +30%",fx:{combo:{every:3,mult:1.30}}},
    {id:"melee_sturdy",pool:"melee",name:"堅牢",desc:"耐久消費 -30%",fx:{durabilitySave:.30}},
    {id:"melee_light",pool:"melee",name:"軽量化",desc:"重量 -30%、装備中の移動速度 +3%",fx:{weightMult:.70,speedMult:1.03}},
    {id:"melee_quiet",pool:"melee",name:"静音",desc:"近接攻撃の騒音範囲 -40%",fx:{noiseMult:.60}},
    {id:"melee_wood",pool:"melee",name:"伐採適性",desc:"伐採で得る木材 +100%",fx:{woodcut:true}},
    {id:"melee_scavenge",pool:"melee",name:"解体屋",desc:"撃破時15%で素材ドロップ追加抽選",fx:{extraLootChance:.15}},
    {id:"melee_adversity",pool:"melee",name:"逆境",desc:"自分のHP50%以下でダメージ +15%",fx:{lowHpDamageMult:1.15,lowHpThreshold:.5}},

    /* ---------- 銃器 20 ---------- */
    {id:"gun_power",pool:"gun",name:"大口径化",desc:"ダメージ +12%／拡散 +10%",group:"tune",fx:{damageMult:1.12,spreadMult:1.10}},
    {id:"gun_precision",pool:"gun",name:"精密加工",desc:"拡散 -25%",group:"tune",fx:{spreadMult:.75}},
    {id:"gun_longbarrel",pool:"gun",name:"長銃身",desc:"射程 +20%／距離減衰 -30%",fx:{rangeMult:1.20,falloffBoost:.30}},
    {id:"gun_rapid",pool:"gun",name:"速射機構",desc:"間隔 -12%",fx:{cooldownMult:.88}},
    {id:"gun_mag",pool:"gun",name:"拡張装填",desc:"マガジン容量 +30%",fx:{magMult:1.30}},
    {id:"gun_reload",pool:"gun",name:"高速リロード",desc:"リロード時間 -25%",fx:{reloadMult:.75}},
    {id:"gun_crit",pool:"gun",name:"会心",desc:"クリティカル率 +10%（1.6倍）",fx:{critChance:.10,critDamageMult:1.6}},
    {id:"gun_pierce",pool:"gun",name:"貫通",desc:"命中した敵の後方1体にも50%ダメージ",fx:{pierce:{count:1,ratio:.5}}},
    {id:"gun_save",pool:"gun",name:"節弾",desc:"発射時15%で弾を消費しない",fx:{ammoSaveChance:.15}},
    {id:"gun_quiet",pool:"gun",name:"消音適性",desc:"銃声範囲 -35%",fx:{noiseMult:.65}},
    {id:"gun_brake",pool:"gun",name:"制動",desc:"反動（拡散の蓄積）-30%",fx:{recoilMult:.70}},
    {id:"gun_burn",pool:"gun",name:"焼夷",desc:"命中時20%で燃焼付与",group:"status",fx:{status:{type:"burn",chance:.20}}},
    {id:"gun_knock",pool:"gun",name:"衝撃弾",desc:"命中時に強いノックバック",fx:{knockbackFlat:9}},
    {id:"gun_alerted",pool:"gun",name:"弱点照準",desc:"警戒済みの敵へのダメージ +12%",fx:{alertedMult:1.12}},
    {id:"gun_first",pool:"gun",name:"先制射撃",desc:"未警戒の敵へのダメージ +30%",fx:{firstStrikeMult:1.30}},
    {id:"gun_lifesteal",pool:"gun",name:"吸血",desc:"与ダメージの3%をHP回復",fx:{lifesteal:.03}},
    {id:"gun_sturdy",pool:"gun",name:"堅牢",desc:"耐久消費 -30%",fx:{durabilitySave:.30}},
    {id:"gun_light",pool:"gun",name:"軽量化",desc:"重量 -30%、装備中の移動速度 +2%",fx:{weightMult:.70,speedMult:1.02}},
    {id:"gun_execute",pool:"gun",name:"処刑",desc:"HP30%以下の敵へのダメージ +25%",fx:{executeMult:1.25}},
    {id:"gun_adversity",pool:"gun",name:"逆境",desc:"自分のHP50%以下でダメージ +15%",fx:{lowHpDamageMult:1.15,lowHpThreshold:.5}},

    /* ---------- 魔法 20 ---------- */
    {id:"magic_power",pool:"magic",name:"魔力増幅",desc:"スペル威力 +12%",fx:{spellPowerMult:1.12}},
    {id:"magic_economy",pool:"magic",name:"省魔",desc:"消費MP -20%",fx:{mpCostMult:.80}},
    {id:"magic_haste",pool:"magic",name:"詠唱短縮",desc:"詠唱時間 -15%",fx:{cooldownMult:.85}},
    {id:"magic_circuit",pool:"magic",name:"魔力回路",desc:"MP自然回復 +40%",fx:{mpRegenMult:1.40}},
    {id:"magic_capacity",pool:"magic",name:"大容量",desc:"最大MP +15",fx:{maxMpBonus:15}},
    {id:"magic_crit",pool:"magic",name:"会心",desc:"スペルのクリティカル率 +12%（1.6倍）",fx:{critChance:.12,critDamageMult:1.6}},
    {id:"magic_burn",pool:"magic",name:"燃焼強化",desc:"燃焼の継続ダメージ +50%・時間 +1秒",fx:{burnPowerMult:1.5,burnDurationAdd:1}},
    {id:"magic_frost",pool:"magic",name:"凍結強化",desc:"凍結・鈍化の時間 +40%",fx:{frostDurationMult:1.4}},
    {id:"magic_chain",pool:"magic",name:"連鎖増幅",desc:"連鎖系スペルの対象 +1",fx:{chainBonus:1}},
    {id:"magic_aoe",pool:"magic",name:"波及",desc:"攻撃スペルの効果範囲 +20%",fx:{aoeMult:1.2}},
    {id:"magic_mpsteal",pool:"magic",name:"吸魔",desc:"与ダメージの4%をMP回復",fx:{mpSteal:.04}},
    {id:"magic_lifesteal",pool:"magic",name:"吸血",desc:"与ダメージの3%をHP回復",fx:{lifesteal:.03}},
    {id:"magic_first",pool:"magic",name:"先制",desc:"未警戒の敵へのダメージ +30%",fx:{firstStrikeMult:1.30}},
    {id:"magic_execute",pool:"magic",name:"処刑",desc:"HP30%以下の敵へのダメージ +25%",fx:{executeMult:1.25}},
    {id:"magic_sturdy",pool:"magic",name:"堅牢",desc:"耐久消費 -30%",fx:{durabilitySave:.30}},
    {id:"magic_light",pool:"magic",name:"軽量化",desc:"重量 -30%、装備中の移動速度 +3%",fx:{weightMult:.70,speedMult:1.03}},
    {id:"magic_quiet",pool:"magic",name:"静音",desc:"攻撃の騒音範囲 -40%",fx:{noiseMult:.60}},
    {id:"magic_adversity",pool:"magic",name:"逆境",desc:"自分のHP50%以下でスペル威力 +15%",fx:{lowHpDamageMult:1.15,lowHpThreshold:.5}},
    {id:"magic_focus",pool:"magic",name:"集中",desc:"静止中の詠唱で威力 +20%",fx:{stationaryMult:1.20}},
    {id:"magic_element",pool:"magic",name:"元素調律",desc:"属性スペルの威力 +18%",fx:{elementalMult:1.18}},

    /* ---------- 防具 20 ---------- */
    {id:"armor_plate",pool:"armor",name:"装甲増し",desc:"軽減 +2（その部位）",fx:{reductionFlat:2}},
    {id:"armor_dampen",pool:"armor",name:"衝撃分散",desc:"被ダメージ -8%",fx:{percentReduction:.08}},
    {id:"armor_thorns",pool:"armor",name:"荊棘",desc:"被弾時、攻撃した敵に8ダメージ反射",fx:{reflectDamage:8}},
    {id:"armor_dodge",pool:"armor",name:"身かわし",desc:"被弾時7%でダメージ無効",fx:{dodgeChance:.07}},
    {id:"armor_vitality",pool:"armor",name:"体力増強",desc:"最大HP +12",fx:{maxHpBonus:12}},
    {id:"armor_regen",pool:"armor",name:"再生",desc:"HP自然回復 +0.4/秒",fx:{hpRegen:.4}},
    {id:"armor_swift",pool:"armor",name:"疾走",desc:"移動速度 +5%",fx:{speedMult:1.05}},
    {id:"armor_light",pool:"armor",name:"軽量化",desc:"その部位の重量 -35%",fx:{weightMult:.65}},
    {id:"armor_antitoxin",pool:"armor",name:"耐毒",desc:"継続ダメージ -25%",fx:{dotResist:.25}},
    {id:"armor_heat",pool:"armor",name:"耐熱",desc:"燃焼ダメージ -40%",fx:{burnResist:.40}},
    {id:"armor_cold",pool:"armor",name:"耐寒",desc:"凍結・鈍化の時間 -40%",fx:{coldResist:.40}},
    {id:"armor_sturdy",pool:"armor",name:"堅牢",desc:"耐久消費 -30%",fx:{durabilitySave:.30}},
    {id:"armor_storage",pool:"armor",name:"収納拡張",desc:"バッグ容量 +2マス",fx:{bagBonus:2}},
    {id:"armor_quiet",pool:"armor",name:"静音",desc:"移動時の騒音 -25%",fx:{noiseMult:.75}},
    {id:"armor_night",pool:"armor",name:"吸血鬼狩り",desc:"夜間（ボス日を除く）の被ダメージ -12%",fx:{nightReduction:.12}},
    {id:"armor_adversity",pool:"armor",name:"逆境",desc:"HP30%以下で被ダメージ -20%",fx:{lowHpReduction:.20,lowHpThreshold:.3}},
    {id:"armor_medic",pool:"armor",name:"応急処置",desc:"撃破時にHP 3回復",fx:{killHeal:3}},
    {id:"armor_mpcircuit",pool:"armor",name:"魔力循環",desc:"MP自然回復 +25%",fx:{mpRegenMult:1.25}},
    {id:"armor_load",pool:"armor",name:"荷重分散",desc:"携行重量による速度低下 -30%",fx:{weightPenaltyRelief:.30}},
    {id:"armor_deathsave",pool:"armor",name:"不屈",desc:"致死ダメージを1回だけHP1で耐える（出撃ごとに1回）",fx:{deathSave:true}}
  ];

  const BY_ID = {};
  const POOLS = {melee:[], gun:[], magic:[], armor:[]};
  for(const def of DEFS){
    BY_ID[def.id] = def;
    POOLS[def.pool].push(def);
  }

  const RARITY_COUNTS = [0, 0, 1, 2, 3, 4];

  function countForRarity(rarity){
    const r = Math.max(1, Math.min(5, Math.round(Number(rarity) || 1)));
    return RARITY_COUNTS[r];
  }

  function poolForItem(item){
    if(!item) return null;
    if(item.kind === "armor") return "armor";
    if(item.kind === "firearm") return "gun";
    if(item.kind === "weapon") return item.magicStaff ? "magic" : "melee";
    return null;
  }

  function canHaveOptions(item){
    return !!poolForItem(item);
  }

  /* レア度に応じた個数までオプションを抽選する。
   * 既存のオプションは保持し、不足分だけ追加する（レア度強化時の補充と兼用）。
   * 同一オプションの重複なし。排他グループ（group）からは1つまで。
   * 状態異常付与系は group:"status" で武器1つに最大1種に制限される。 */
  function rollOptions(item, rng){
    if(!item) return [];
    const pool = poolForItem(item);
    if(!pool){
      item.options = [];
      return item.options;
    }
    const random = typeof rng === "function" ? rng : Math.random;
    const target = countForRarity(item.rarity);
    const current = [];
    const usedGroups = new Set();
    if(Array.isArray(item.options)){
      for(const id of item.options){
        const def = BY_ID[id];
        if(!def || def.pool !== pool) continue;
        if(current.includes(id)) continue;
        if(def.group && usedGroups.has(def.group)) continue;
        current.push(id);
        if(def.group) usedGroups.add(def.group);
      }
    }
    while(current.length > target) current.pop();
    while(current.length < target){
      const candidates = POOLS[pool].filter(def =>
        !current.includes(def.id) &&
        !(def.group && usedGroups.has(def.group))
      );
      if(!candidates.length) break;
      const picked = candidates[Math.floor(random() * candidates.length) % candidates.length];
      current.push(picked.id);
      if(picked.group) usedGroups.add(picked.group);
    }
    item.options = current;
    return item.options;
  }

  function ensureOptions(item, rng){
    return rollOptions(item, rng);
  }

  function topUpOptions(item, rng){
    return rollOptions(item, rng);
  }

  function definition(id){
    return BY_ID[id] || null;
  }

  function describe(item){
    const ids = Array.isArray(item?.options) ? item.options.slice() : [];
    const infusionId = item?.coreInfusion?.optionId;
    const rows = ids
      .map(id => BY_ID[id])
      .filter(Boolean)
      .map(def => ({id:def.id, name:def.name, desc:def.desc}));
    // 核付与（恒常付与）は通常オプションとは別枠で1つまで。
    if(infusionId && BY_ID[infusionId]){
      const def = BY_ID[infusionId];
      rows.push({id:def.id, name:"核付与：" + def.name, desc:def.desc});
    }
    return rows;
  }

  /* 1アイテム分のオプション効果を集約する */
  function modsFor(item){
    if(!item) return null;
    const optionIds = Array.isArray(item.options) ? item.options.slice() : [];
    if(item.coreInfusion?.optionId) optionIds.push(item.coreInfusion.optionId);
    if(!optionIds.length) return null;
    let found = false;
    const m = {
      damageMult:1, cooldownMult:1, rangeMult:1, knockbackMult:1,
      weightMult:1, speedMult:1, noiseMult:1,
      critChance:0, critDamageMult:1.6,
      lifesteal:0, mpSteal:0, status:null,
      firstStrikeMult:1, alertedMult:1, executeMult:1,
      lowHpDamageMult:1, lowHpThreshold:.5,
      combo:null, durabilitySave:0, woodcut:false, extraLootChance:0,
      spreadMult:1, recoilMult:1, falloffBoost:0, magMult:1, reloadMult:1,
      ammoSaveChance:0, pierce:null, knockbackFlat:0,
      spellPowerMult:1, elementalMult:1, stationaryMult:1,
      mpCostMult:1, mpRegenMult:1, maxMpBonus:0,
      burnPowerMult:1, burnDurationAdd:0, frostDurationMult:1,
      chainBonus:0, aoeMult:1,
      reductionFlat:0, percentReduction:0, reflectDamage:0, dodgeChance:0,
      maxHpBonus:0, hpRegen:0, dotResist:0, burnResist:0, coldResist:0,
      bagBonus:0, nightReduction:0, lowHpReduction:0, killHeal:0,
      weightPenaltyRelief:0, deathSave:false
    };
    for(const id of optionIds){
      const def = BY_ID[id];
      if(!def) continue;
      found = true;
      const fx = def.fx || {};
      for(const key of ["damageMult","cooldownMult","rangeMult","knockbackMult","weightMult","speedMult","noiseMult","spreadMult","recoilMult","spellPowerMult","elementalMult","stationaryMult","mpCostMult","mpRegenMult"]){
        if(fx[key]) m[key] *= fx[key];
      }
      if(fx.critChance) m.critChance += fx.critChance;
      if(fx.critDamageMult) m.critDamageMult = Math.max(m.critDamageMult, fx.critDamageMult);
      if(fx.lifesteal) m.lifesteal += fx.lifesteal;
      if(fx.mpSteal) m.mpSteal += fx.mpSteal;
      if(fx.status) m.status = fx.status;
      if(fx.firstStrikeMult) m.firstStrikeMult *= fx.firstStrikeMult;
      if(fx.alertedMult) m.alertedMult *= fx.alertedMult;
      if(fx.executeMult) m.executeMult *= fx.executeMult;
      if(fx.lowHpDamageMult){ m.lowHpDamageMult *= fx.lowHpDamageMult; m.lowHpThreshold = fx.lowHpThreshold ?? m.lowHpThreshold; }
      if(fx.combo) m.combo = fx.combo;
      if(fx.durabilitySave) m.durabilitySave = Math.max(m.durabilitySave, fx.durabilitySave);
      if(fx.woodcut) m.woodcut = true;
      if(fx.extraLootChance) m.extraLootChance += fx.extraLootChance;
      if(fx.falloffBoost) m.falloffBoost = Math.max(m.falloffBoost, fx.falloffBoost);
      if(fx.magMult) m.magMult *= fx.magMult;
      if(fx.reloadMult) m.reloadMult *= fx.reloadMult;
      if(fx.ammoSaveChance) m.ammoSaveChance = Math.max(m.ammoSaveChance, fx.ammoSaveChance);
      if(fx.pierce) m.pierce = fx.pierce;
      if(fx.knockbackFlat) m.knockbackFlat += fx.knockbackFlat;
      if(fx.maxMpBonus) m.maxMpBonus += fx.maxMpBonus;
      if(fx.burnPowerMult) m.burnPowerMult *= fx.burnPowerMult;
      if(fx.burnDurationAdd) m.burnDurationAdd += fx.burnDurationAdd;
      if(fx.frostDurationMult) m.frostDurationMult *= fx.frostDurationMult;
      if(fx.chainBonus) m.chainBonus += fx.chainBonus;
      if(fx.aoeMult) m.aoeMult *= fx.aoeMult;
      if(fx.reductionFlat) m.reductionFlat += fx.reductionFlat;
      if(fx.percentReduction) m.percentReduction += fx.percentReduction;
      if(fx.reflectDamage) m.reflectDamage += fx.reflectDamage;
      if(fx.dodgeChance) m.dodgeChance = 1 - (1 - m.dodgeChance) * (1 - fx.dodgeChance);
      if(fx.maxHpBonus) m.maxHpBonus += fx.maxHpBonus;
      if(fx.hpRegen) m.hpRegen += fx.hpRegen;
      if(fx.dotResist) m.dotResist = Math.max(m.dotResist, fx.dotResist);
      if(fx.burnResist) m.burnResist = Math.max(m.burnResist, fx.burnResist);
      if(fx.coldResist) m.coldResist = Math.max(m.coldResist, fx.coldResist);
      if(fx.bagBonus) m.bagBonus += fx.bagBonus;
      if(fx.nightReduction) m.nightReduction += fx.nightReduction;
      if(fx.lowHpReduction){ m.lowHpReduction += fx.lowHpReduction; }
      if(fx.killHeal) m.killHeal += fx.killHeal;
      if(fx.weightPenaltyRelief) m.weightPenaltyRelief = Math.max(m.weightPenaltyRelief, fx.weightPenaltyRelief);
      if(fx.deathSave) m.deathSave = true;
    }
    return found ? m : null;
  }

  /* 装備中の防具3部位のオプション効果を合算する */
  function armorMods(){
    const g = G();
    const eq = g?.save?.equipment;
    if(!eq) return null;
    let merged = null;
    for(const slot of window.EFRSpecTables.ARMOR_SLOTS){
      const item = eq[slot];
      if(!item || item.kind !== "armor") continue;
      if(Number(item.maxDurability || 0) > 0 && Number(item.durability || 0) <= 0) continue;
      const m = modsFor(item);
      if(!m) continue;
      if(!merged){
        merged = {...m};
        continue;
      }
      merged.reductionFlat += m.reductionFlat;
      merged.percentReduction += m.percentReduction;
      merged.reflectDamage += m.reflectDamage;
      merged.dodgeChance = 1 - (1 - merged.dodgeChance) * (1 - m.dodgeChance);
      merged.maxHpBonus += m.maxHpBonus;
      merged.hpRegen += m.hpRegen;
      merged.speedMult *= m.speedMult;
      merged.noiseMult *= m.noiseMult;
      merged.dotResist = Math.max(merged.dotResist, m.dotResist);
      merged.burnResist = Math.max(merged.burnResist, m.burnResist);
      merged.coldResist = Math.max(merged.coldResist, m.coldResist);
      merged.bagBonus += m.bagBonus;
      merged.nightReduction += m.nightReduction;
      merged.lowHpReduction += m.lowHpReduction;
      merged.killHeal += m.killHeal;
      merged.mpRegenMult *= m.mpRegenMult;
      merged.weightPenaltyRelief = Math.max(merged.weightPenaltyRelief, m.weightPenaltyRelief);
      merged.deathSave = merged.deathSave || m.deathSave;
    }
    return merged;
  }

  function activeWeaponItem(){
    const g = G();
    if(!g?.save?.equipment) return null;
    return g.save.equipment["weapon" + (g.activeWeaponSlot || 1)] || null;
  }

  function activeWeaponMods(){
    return modsFor(activeWeaponItem());
  }

  /* equippedWeapon() の結果へ静的ステータス補正を適用する（近接・銃器・杖）。
   * 基礎値は保存アイテム側で決定的に再計算されるため、二重適用にはならない。 */
  function applyStatMods(item){
    if(!item) return item;
    const m = modsFor(item);
    if(!m) return item;
    const pool = poolForItem(item);
    if(pool === "melee" || pool === "gun"){
      if(Number(item.damage) > 0) item.damage = Math.max(1, Math.round(item.damage * m.damageMult));
      if(Number(item.knockback) > 0) item.knockback = Math.round(item.knockback * m.knockbackMult);
    }
    if(Number(item.cooldown) > 0) item.cooldown = Math.max(.03, item.cooldown * m.cooldownMult);
    if(Number(item.range) > 0) item.range = Math.round(item.range * m.rangeMult);
    if(item.kind === "firearm" && Number(item.magSize) > 0){
      item.magSize = Math.max(1, Math.round(item.magSize * m.magMult));
    }
    return item;
  }

  function weightMultFor(item){
    const m = modsFor(item);
    return m ? m.weightMult : 1;
  }

  function flatReductionFor(item){
    const m = modsFor(item);
    return m ? m.reductionFlat : 0;
  }

  function durabilitySaveRoll(item){
    const m = modsFor(item);
    if(!m || !m.durabilitySave) return false;
    return Math.random() < m.durabilitySave;
  }

  function magMultFor(item){
    const m = modsFor(item);
    return m ? m.magMult : 1;
  }

  /* 与ダメージの状況補正＋クリティカル。kind: "melee"|"gun"|"magic" */
  let comboTarget = null;
  let comboCount = 0;
  /* info（任意）: クリティカルが成立したら info.crit=true を立てる。
     戻り値は従来どおりダメージ数値のみで、表示・音の分岐に使う。 */
  function modifyOutgoingHit(weapon, target, damage, info){
    const m = modsFor(weapon);
    if(!target) return damage;
    const g = G();
    const p = g?.player;
    let d = Number(damage) || 0;
    if(d <= 0) return d;

    // ダメージの揺らぎ±10%（全攻撃共通。同じ発数で常に倒れる
    // 機械的な感触を崩す）。
    d *= .9 + Math.random() * .2;

    // 条件付きクリティカル: 背後からの命中は確定クリティカル、
    // 銃の至近射撃もクリティカルになる。
    if(p && target !== p){
      const dx = p.x - target.x, dy = p.y - target.y;
      const dist = Math.hypot(dx, dy) || 1;
      const facingDot =
        (dx / dist) * (Number(target.facingX) || 0) +
        (dy / dist) * (Number(target.facingY) || 0);
      if(facingDot < -.5 && !target.alerted){
        d *= 1.6;
        if(info) info.crit = true;
      }else if(weapon?.kind === "firearm" && dist < 80){
        d *= 1.5;
        if(info) info.crit = true;
      }
    }
    if(!m) return d;

    if(m.firstStrikeMult > 1 && !target.alerted && (Number(target.detection) || 0) < 1){
      d *= m.firstStrikeMult;
    }
    if(m.alertedMult > 1 && target.alerted){
      d *= m.alertedMult;
    }
    if(m.executeMult > 1){
      const maxHp = Math.max(1, Number(target.maxHp) || 100);
      if((Number(target.hp) || 0) <= maxHp * .3) d *= m.executeMult;
    }
    if(m.lowHpDamageMult > 1 && p){
      const maxHp = Math.max(1, Number(p.maxHp) || 100);
      if((Number(p.hp) || 0) <= maxHp * (m.lowHpThreshold || .5)) d *= m.lowHpDamageMult;
    }
    if(m.combo){
      if(comboTarget === target) comboCount++;
      else { comboTarget = target; comboCount = 1; }
      if(comboCount % m.combo.every === 0) d *= m.combo.mult;
    }
    if(m.critChance > 0 && Math.random() < m.critChance){
      d *= m.critDamageMult;
      if(info) info.crit = true;
    }
    return d;
  }

  /* 命中後の効果：吸血・吸魔・状態異常付与・解体屋 */
  function afterOutgoingHit(weapon, target, applied, killed){
    const m = modsFor(weapon);
    if(!m) return;
    const g = G();
    const p = g?.player;
    const amount = Math.max(0, Number(applied) || 0);

    if(p && amount > 0){
      if(m.lifesteal > 0){
        p.hp = Math.min(Math.max(1, Number(p.maxHp) || 100), (Number(p.hp) || 0) + amount * m.lifesteal);
      }
      if(m.mpSteal > 0 && typeof p.mp === "number"){
        p.mp = Math.min(Math.max(0, Number(p.maxMP) || 100), p.mp + amount * m.mpSteal);
      }
    }

    if(target && !target.dead && amount > 0 && m.status){
      if(Math.random() < m.status.chance){
        if(m.status.type === "burn" && !(Number(target.burnTimer || 0) > 0)){
          target.burnTimer = 3;
          target.burnDamage = Math.max(2, Math.round(amount * .12));
          target.burnTick = .5;
          target.burnSource = "option";
        }else if(m.status.type === "slow" && !(Number(target.slowTimer || 0) > 0)){
          target.slowTimer = 2.5;
          target.slowMultiplier = .5;
        }else if(m.status.type === "bleed"){
          // 裂傷は実体の出血（DoT＋血痕）。侵略者は出血しない。
          g?.startBleeding?.(target);
        }
      }
    }

    if(killed && m.extraLootChance > 0 && g?.running && Array.isArray(p?.loot)){
      if(Math.random() < m.extraLootChance){
        const pool = (window.EFRCombat?.materialLootPool?.() || [])
          .filter(name => (window.EFRCombat?.materialRarity?.(name) || 1) <= 3);
        if(pool.length){
          const name = pool[Math.floor(Math.random() * pool.length)];
          p.loot.push({
            name,
            kind:"material",
            amount:1,
            rarity:window.EFRCombat?.materialRarity?.(name) || 1,
            value:0,
            slots:1,
            weight:.5
          });
          g.logMessage?.(name + "を解体で入手した");
        }
      }
    }
  }

  /* 防具オプションによる被ダメージ調整。戻り値が実際に受けるダメージ。
   * %軽減はオプション由来の合計で25%を上限とする。 */
  function modifyIncomingHit(damage, attacker){
    const m = armorMods();
    const g = G();
    const p = g?.player;
    let d = Math.max(0, Number(damage) || 0);
    if(!m || !p || d <= 0) return d;

    if(m.dodgeChance > 0 && Math.random() < m.dodgeChance){
      return 0;
    }

    let pct = m.percentReduction || 0;
    if(m.nightReduction > 0){
      const isNight = g.raidPhaseKey?.() === "night";
      const isBossDay = g.currentDayStateId?.() === "boss";
      if(isNight && !isBossDay) pct += m.nightReduction;
    }
    if(m.lowHpReduction > 0){
      const maxHp = Math.max(1, Number(p.maxHp) || 100);
      if((Number(p.hp) || 0) <= maxHp * .3) pct += m.lowHpReduction;
    }
    pct = Math.min(.25, Math.max(0, pct));
    if(pct > 0) d = Math.round(d * (1 - pct));

    if(m.reflectDamage > 0 && attacker && attacker !== p && !attacker.dead){
      g.resolveEnemyDamage?.(attacker, m.reflectDamage, {dot:false});
    }

    if(m.deathSave && d >= (Number(p.hp) || 0) && !p._optDeathSaveUsed){
      p._optDeathSaveUsed = true;
      d = Math.max(0, (Number(p.hp) || 1) - 1);
      g.logMessage?.("不屈のオプションが致死ダメージを防いだ");
    }

    return d;
  }

  /* プレイヤーへの継続ダメージ倍率（耐毒・耐熱） */
  function dotTakenMult(target){
    const m = armorMods();
    if(!m) return 1;
    let mult = 1 - (m.dotResist || 0);
    if(Number(target?.burnTimer || 0) > 0) mult *= 1 - (m.burnResist || 0);
    return Math.max(.2, mult);
  }

  /* 敵撃破時の防具オプション（応急処置） */
  function onEnemyKilled(target){
    if(!target) return;
    const m = armorMods();
    const g = G();
    const p = g?.player;
    if(!m || !p) return;
    if(m.killHeal > 0 && (Number(p.hp) || 0) > 0){
      p.hp = Math.min(Math.max(1, Number(p.maxHp) || 100), (Number(p.hp) || 0) + m.killHeal);
    }
  }

  /* 拠点・成長計算用の合算ボーナス */
  function statBonuses(){
    const result = {maxHpBonus:0, maxMpBonus:0, bagBonus:0, hpRegenPerSec:0, mpRegenMult:1};
    const am = armorMods();
    if(am){
      result.maxHpBonus += am.maxHpBonus || 0;
      result.bagBonus += am.bagBonus || 0;
      result.hpRegenPerSec += am.hpRegen || 0;
      result.mpRegenMult *= am.mpRegenMult || 1;
    }
    const staff = activeWeaponItem();
    if(staff?.magicStaff){
      const sm = modsFor(staff);
      if(sm) result.maxMpBonus += sm.maxMpBonus || 0;
    }
    return result;
  }

  function playerSpeedMult(){
    let mult = 1;
    const wm = activeWeaponMods();
    if(wm) mult *= wm.speedMult || 1;
    const am = armorMods();
    if(am) mult *= am.speedMult || 1;
    return mult;
  }

  function armorNoiseMult(){
    const am = armorMods();
    return am ? (am.noiseMult || 1) : 1;
  }

  function weightPenaltyRelief(){
    const am = armorMods();
    return am ? (am.weightPenaltyRelief || 0) : 0;
  }

  function coldDurationMult(){
    const am = armorMods();
    return am ? 1 - (am.coldResist || 0) : 1;
  }

  function hasEquippedOption(id){
    const g = G();
    const eq = g?.save?.equipment;
    if(!eq) return false;
    for(const slot of ["weapon1","weapon2","head","chest","legs"]){
      const item = eq[slot];
      if(item && ((Array.isArray(item.options) && item.options.includes(id)) ||
        item.coreInfusion?.optionId === id)) return true;
    }
    return false;
  }

  window.EFREquipmentOptions = {
    DEFS,
    POOLS,
    BY_ID,
    countForRarity,
    poolForItem,
    canHaveOptions,
    rollOptions,
    ensureOptions,
    topUpOptions,
    definition,
    describe,
    modsFor,
    armorMods,
    activeWeaponItem,
    activeWeaponMods,
    applyStatMods,
    weightMultFor,
    flatReductionFor,
    durabilitySaveRoll,
    magMultFor,
    modifyOutgoingHit,
    afterOutgoingHit,
    modifyIncomingHit,
    dotTakenMult,
    onEnemyKilled,
    statBonuses,
    playerSpeedMult,
    armorNoiseMult,
    weightPenaltyRelief,
    coldDurationMult,
    hasEquippedOption
  };
})();
