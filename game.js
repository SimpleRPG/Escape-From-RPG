const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const basePanel = document.getElementById("basePanel");
const raidPanel = document.getElementById("raidPanel");
const resultPanel = document.getElementById("resultPanel");

const statusEl = document.getElementById("status");
const hpEl = document.getElementById("hp");
const foodValueEl = document.getElementById("foodValue");
const waterValueEl = document.getElementById("waterValue");
const hpBarFillEl = document.getElementById("hpBarFill");
const foodBarFillEl = document.getElementById("foodBarFill");
const waterBarFillEl = document.getElementById("waterBarFill");
const weightValueEl = document.getElementById("weightValue");
const hudDebuffsEl = document.getElementById("hudDebuffs");
const hudMissionsEl = document.getElementById("hudMissions");
const quickUseBtnEls = [
  document.getElementById("quickUseBtn1"),
  document.getElementById("quickUseBtn2")
];
const raidClockEl = document.getElementById("raidClock");
const foodBuffEl = document.getElementById("foodBuffValue");
const drinkBuffEl = document.getElementById("drinkBuffValue");
const weaponEl = document.getElementById("weapon");
const weaponSlotLabelEl = document.getElementById("weaponSlotLabel");
const weaponSlotCellEl = document.querySelector("#raidPanel .weaponSlot");
const durabilityWarningsEl = document.getElementById("durabilityWarnings");

const interactBtn = document.getElementById("interactBtn");
const lootPanel = document.getElementById("lootPanel");
const lootTitle = document.getElementById("lootTitle");
const lootStatus = document.getElementById("lootStatus");
const lootContents = document.getElementById("lootContents");
const lootGearPanel = document.getElementById("lootGearPanel");
const lootGearContents = document.getElementById("lootGearContents");
const lootGearCount = document.getElementById("lootGearCount");
const lootPauseBtn = document.getElementById("lootPauseBtn");
const lootCollectAllBtn = document.getElementById("lootCollectAllBtn");
const lootAutoCollectBtn = document.getElementById("lootAutoCollectBtn");
const lootAutoCollectEditor = document.getElementById("lootAutoCollectEditor");
const lootAutoCollectInput = document.getElementById("lootAutoCollectInput");
const closeLootBtn = document.getElementById("closeLootBtn");

const baseLootEl = document.getElementById("baseLoot");
const escapesEl = document.getElementById("escapes");
const baseWeapon2El = document.getElementById("baseWeapon2");
const stashEl = document.getElementById("stash");
const baseWeaponSlot2El = document.getElementById("baseWeaponSlot2");
const baseHeadEl = document.getElementById("baseHead");
const baseChestEl = document.getElementById("baseChest");
const baseLegsEl = document.getElementById("baseLegs");
const baseBackpackEl = document.getElementById("baseBackpack");
const inventoryPanel = document.getElementById("inventoryPanel");
const equipmentSlotsEl = document.getElementById("equipmentSlots");
const inventoryContentsEl = document.getElementById("inventoryContents");
const inventoryBtn = document.getElementById("inventoryBtn");
const closeInventoryBtn = document.getElementById("closeInventoryBtn");
const raidInspectBackdrop = document.getElementById("raidInspectBackdrop");
const raidInspectTitle = document.getElementById("raidInspectTitle");

const stickArea = document.getElementById("stickArea");
const stickBase = document.getElementById("stickBase");
const stickKnob = document.getElementById("stickKnob");
const lookBase = document.getElementById("lookBase");
const lookKnob = document.getElementById("lookKnob");

let W = canvas.width;
let H = canvas.height;

/*
 * 描画解像度スケール（軽量化）。
 * W/H は従来どおり論理サイズ（幅960基準）として視界・カメラ・照準の
 * 計算に使い、Canvasの実ピクセル（backing store）だけを表示幅×端末の
 * ピクセル比（上限2）に合わせて下げる。draw() の先頭で ctx にこの
 * スケールを掛けるため、描画コードと見た目のレイアウトは変わらない。
 */
let renderScale = 1;

const SURVIVAL_MAX=100;
const FOOD_DEPLETION_SECONDS=30*60;
const WATER_DEPLETION_SECONDS=20*60;
const STARVATION_MAX_HP_SECONDS=10*60;
const SURVIVAL_PERSIST_INTERVAL=5;

function survivalClamp(value,fallback=100){
  const number=Number(value);
  return Number.isFinite(number)
    ? Math.max(0,Math.min(SURVIVAL_MAX,number))
    : fallback;
}

/*
 * 現行ワールドから総面積を3倍に拡張する。
 * 幅・高さはそれぞれ√3倍。Canvas/HUD/操作UIは変更しない。
 * カメラ座標とワールド座標を分離し、プレイヤー移動に追従させる。
 *
 * ワールド寸法は960×540基準で固定し、Canvasの表示サイズから切り離す。
 * 探索Canvasを縦長にしても、同じSeedのマップ（建物配置・脱出口位置）が
 * 変わらないようにするため。
 */
const WORLD_BASE_W = 960;
const WORLD_BASE_H = 540;
const WORLD_SCALE = 3 * Math.sqrt(3);
const WORLD_W = WORLD_BASE_W * WORLD_SCALE;
const WORLD_H = WORLD_BASE_H * WORLD_SCALE;

/*
 * 探索ワールドだけを拡大表示する。
 * Canvas/HUD/操作UIのサイズは変更しない。
 *
 * 1.5倍にすることで、人・敵・ペット・アイテムの
 * ワールド内の相対サイズは維持したまま、
 * スマホ上での視認性を上げる。
 */
const CAMERA_ZOOM = 1.5;

let CAMERA_VIEW_W = W / CAMERA_ZOOM;
let CAMERA_VIEW_H = H / CAMERA_ZOOM;

const camera = {
  x: 0,
  y: 0
};

let cameraSmoothAt=0;
let cameraLead=30;

function updateCamera(){
  if(!world)return;

  // 照準方向リード: 狙っている方向へ視界を少し寄せる。
  // 照準中は強く、通常移動では弱く。
  const leadTarget=(efrAim.active||efrLook.active)?72:30;
  const cx=player.x+(player.facingX||0)*cameraLead;
  const cy=player.y+(player.facingY||0)*cameraLead;

  const targetX = Math.max(
    0,
    Math.min(
      Math.max(0,WORLD_W-CAMERA_VIEW_W),
      cx-CAMERA_VIEW_W/2
    )
  );

  const targetY = Math.max(
    0,
    Math.min(
      Math.max(0,WORLD_H-CAMERA_VIEW_H),
      cy-CAMERA_VIEW_H/2
    )
  );

  /*
   * カメラは目標へ短い時定数で寄せる。照準リードの切替
   * （30↔72）や近接の踏み込みは目標を一瞬で数十px動かすため、
   * 硬直追従だと攻撃連打のたびに画面全体が跳ねる。
   * 出撃直後などの大きなずれは即座に合わせる。
   */
  const now=performance.now();
  const dt=(now-cameraSmoothAt)/1000;
  cameraSmoothAt=now;
  const dx=targetX-camera.x;
  const dy=targetY-camera.y;
  if(
    !(dt>0) || dt>.25 ||
    Math.hypot(dx,dy)>Math.max(CAMERA_VIEW_W,CAMERA_VIEW_H)/2
  ){
    camera.x=targetX;
    camera.y=targetY;
    return;
  }
  cameraLead+=(leadTarget-cameraLead)*(1-Math.exp(-dt/.12));
  const k=1-Math.exp(-dt/.06);
  camera.x+=dx*k;
  camera.y+=dy*k;
}

/*
 * 画面外カリング（軽量化）。
 * カメラの表示範囲（＋マージン）の外にあるオブジェクトは描画しない。
 * 判定だけの変更で、描画内容・ゲーム挙動は変えない。
 * （木・建物・コンテナ・アイテム・敵は draw() 内の pointInView で
 * すでに間引かれている。ここは脱出口と地面装飾の結晶用。）
 */
function rectInCameraView(x,y,w,h,margin){
  return (
    x+w >= camera.x-margin &&
    x <= camera.x+CAMERA_VIEW_W+margin &&
    y+h >= camera.y-margin &&
    y <= camera.y+CAMERA_VIEW_H+margin
  );
}

/*
 * 探索Canvasを .efrGameWrap の表示ボックスに合わせる動的リサイズ。
 * 内部幅は960のまま、内部高さだけ表示アスペクト（表示幅と空き高さ）に
 * 合わせることで、横いっぱい・縦長のゲーム画面にする。ワールド寸法は
 * 960×540基準で固定済みのため、マップは変わらない。視界の判定は
 * ワールド単位でCanvasサイズに依存しないため、見える範囲が縦に広がる
 * だけで、視界・攻撃射程・移動速度・敵AIは変わらない。
 * canvas.width/height の再設定は描画内容を消すので、サイズが変わる時
 * だけ、描画ループの外（出撃時とリサイズ時のデバウンス後）で行う。
 */
let canvasResizeTimer = 0;

function resizeCanvasToWrap(){
  if(!canvas || !canvas.parentElement)return false;
  if(raidPanel.classList.contains("hidden"))return false;

  const rect = canvas.parentElement.getBoundingClientRect();
  const availW = Math.floor(rect.width);
  const availH = Math.floor(rect.height);
  if(availW < 1 || availH < 1)return false;

  const newH = Math.max(
    320,
    Math.min(2000, Math.round(960 * availH / availW))
  );

  /*
   * 実ピクセルは表示幅×devicePixelRatio（上限2）に必要な分だけにする。
   * 論理サイズ（W=960, H=newH）は従来どおりで、視界・カメラは不変。
   */
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderScale = Math.min(1, (availW * dpr) / 960);
  const backingW = Math.max(1, Math.round(960 * renderScale));
  const backingH = Math.max(1, Math.round(newH * renderScale));

  if(
    canvas.width === backingW &&
    canvas.height === backingH &&
    W === 960 &&
    H === newH
  ){
    return false;
  }

  canvas.width = backingW;
  canvas.height = backingH;
  W = 960;
  H = newH;
  CAMERA_VIEW_W = W / CAMERA_ZOOM;
  CAMERA_VIEW_H = H / CAMERA_ZOOM;
  updateCamera();
  return true;
}

function scheduleCanvasResize(){
  if(canvasResizeTimer){
    clearTimeout(canvasResizeTimer);
  }
  canvasResizeTimer = setTimeout(()=>{
    canvasResizeTimer = 0;
    resizeCanvasToWrap();
  }, 150);
}

window.addEventListener("resize", scheduleCanvasResize);
window.addEventListener("orientationchange", scheduleCanvasResize);

function worldToScreenX(x){
  return (x-camera.x)*CAMERA_ZOOM;
}

function worldToScreenY(y){
  return (y-camera.y)*CAMERA_ZOOM;
}

function screenToWorldX(x){
  return x/CAMERA_ZOOM+camera.x;
}

function screenToWorldY(y){
  return y/CAMERA_ZOOM+camera.y;
}

let running = false;
let lastTime = 0;
let attackTimer = 0;

// 被弾方向インジケータ（デルタフォース／ワンスヒューマン式）。
// 発生源の位置がある被弾だけを記録する。DoTなど位置のない被弾は
// 方向を出さない（デバフ表示側でカバーする）。
// 最新の被弾が常に勝ち、数百msで消えるので常駐しない。
let playerHitDir = { angle: 0, until: 0, strength: 0 };

function notePlayerDamageDirection(sourceX, sourceY, amount) {
  // 方向のある被弾はここに集約されるので、揺れと被弾音もここで返す。
  // DoT等の方向のない被弾は呼ばれない（tickごとの連打を避ける）。
  const hurtAmount = Number(amount) || 0;
  if (hurtAmount > 0) {
    addScreenShake(Math.min(6, 2.5 + hurtAmount * .12), .22);
    playHitSound("playerHurt");
  }
  const sx = Number(sourceX), sy = Number(sourceY);
  if (!Number.isFinite(sx) || !Number.isFinite(sy)) return;
  const dx = sx - player.x, dy = sy - player.y;
  if (dx === 0 && dy === 0) return;
  playerHitDir.angle = Math.atan2(dy, dx);
  playerHitDir.until = performance.now() + 480;
  playerHitDir.strength = Math.min(
    1, Math.max(.35, (Number(amount) || 0) / 30)
  );
}

// 命中・撃破の手応えはマーカーやダメージ数字では出さない
// （2026-12-14 きりあ確定）。音・ノックバック・パーティクルと
// 敵の被弾白フラッシュで返す。
let attackFlash = 0;
let noiseStepTimer = 0;
const noiseEvents = [];

// プレイヤーの陣取り検知: 同じ場所（半径44px）に留まり続けた秒数。
// 敵の手榴弾（遮蔽裏・陣取りへの回答）の発動条件に使う。
let playerCampTimer = 0;
let playerCampAnchorX = null;
let playerCampAnchorY = null;

/*
 * 画面シェイク：オーバーレイではなくワールド全体（カメラ変換）に掛ける。
 * 振幅はワールド単位（画面上はCAMERA_ZOOM倍）。酔い防止に振幅6・
 * 時間0.35秒で上限を切り、時間とともに線形に減衰する。
 * 既存の揺れより弱いイベントでは上書きしない。
 */
const SCREEN_SHAKE_MAX_AMP = 6;
const SCREEN_SHAKE_MAX_SECONDS = .35;
let screenShakeAmp = 0;
let screenShakeStartAt = 0;
let screenShakeSeconds = 0;
let screenShakePhaseX = 0;
let screenShakePhaseY = 0;

function addScreenShake(amp, seconds) {
  const a = Math.min(
    SCREEN_SHAKE_MAX_AMP,
    Math.max(0, Number(amp) || 0)
  );
  if (a <= 0) return;

  const now = performance.now();
  const remain =
    screenShakeSeconds - (now - screenShakeStartAt) / 1000;
  /*
   * 揺れている最中に同等以下の揺れが来ても減衰を最初へ戻さない。
   * 戻すと連射・連打の間ずっと最大振幅に張り付いて画面が
   * ガクガクし続ける。強いイベント（爆発・キル等）だけが
   * 上書きして再開する。
   */
  if (remain > 0 && a <= screenShakeAmp) return;

  screenShakeAmp = a;
  screenShakeStartAt = now;
  screenShakeSeconds = Math.min(
    SCREEN_SHAKE_MAX_SECONDS,
    Math.max(.05, Number(seconds) || .15)
  );
  screenShakePhaseX = Math.random() * Math.PI * 2;
  screenShakePhaseY = Math.random() * Math.PI * 2;
}

function screenShakeOffset() {
  const now = performance.now();
  const remain =
    screenShakeSeconds - (now - screenShakeStartAt) / 1000;
  if (remain <= 0 || screenShakeAmp <= 0) return { x: 0, y: 0 };

  const amp = screenShakeAmp * (remain / screenShakeSeconds);
  // フレームごとの乱数だとオフセット自体が跳ねるため、
  // 位相の違う正弦で滑らかに揺らす。
  const t = now / 1000;
  return {
    x: Math.sin(t * 71 + screenShakePhaseX) * amp,
    y: Math.sin(t * 83 + screenShakePhaseY) * amp
  };
}

/* ヒット音は efr_expansion.js のWebAudioシンセ（tone）に集約する。 */
function playHitSound(kind,scale,source) {
  window.EFRCombat?.playHitSound?.(kind,scale,source);
}

/* 敵の被弾白フラッシュ（描画側は drawEnemySprite）。 */
const ENEMY_HIT_FLASH_MS = 80;

function applyDamage(target,damage,opts){
  if(!target)return 0;

  let amount=Math.max(0,Math.round(Number(damage)||0));
  amount=window.EFRMagic?.modifyIncomingDamage?.(target,amount) ?? amount;
  if(target===player && running){
    const foodReduction=Math.max(0,Number(player.foodBuff?.damageReduction)||0);
    const drinkReduction=Math.max(0,Number(player.drinkBuff?.damageReduction)||0);
    const totalReduction=Math.min(.75,foodReduction+drinkReduction);
    if(totalReduction>0)amount=Math.max(0,Math.round(amount*(1-totalReduction)));
    const wheelFx=jobWheelEffects();
    if(wheelFx.damageTakenMultiplier!==1)amount=Math.max(0,Math.round(amount*wheelFx.damageTakenMultiplier));
    const relicFx=window.EFRRelic?.equippedEffects?.();
    if(relicFx&&relicFx.damageTakenMultiplier!==1){
      amount=Math.max(0,Math.round(amount*relicFx.damageTakenMultiplier));
    }
    if(
      wheelFx.lowHpDamageTakenMultiplier!==1 &&
      (Number(target.hp)||0)<=Math.max(1,Number(target.maxHp)||100)*0.3
    ){
      amount=Math.max(0,Math.round(amount*wheelFx.lowHpDamageTakenMultiplier));
    }
  }

  if(
    !target.trainingDummy &&
    Number(target.efrPetDebuffDefenseIncrease||0)>0
  ){
    amount=Math.max(
      0,
      Math.round(
        amount*
        (
          1+
          Number(target.efrPetDebuffDefenseIncrease||0)
        )
      )
    );
  }

  if(amount<=0)return 0;

  if(target.trainingDummy){
    target.hitFlashUntil=performance.now()+ENEMY_HIT_FLASH_MS;
    return amount;
  }

  const before=Math.max(0,Number(target.hp)||0);
  const applied=Math.min(before,amount);

  if(applied<=0)return 0;

  // 不死の霊薬（錬金術師キーストーン）: レイド中1回、致死をHP1で耐える
  if(
    target===player &&
    applied>=before &&
    before>1 &&
    jobWheelEffects().undyingElixir &&
    !player.undyingUsed
  ){
    player.undyingUsed=true;
    logMessage("不死の霊薬が身を守った");
    target.hp=1;
    return before-1;
  }

  target.hp=before-applied;
  if(target!==player){
    target.hitFlashUntil=performance.now()+ENEMY_HIT_FLASH_MS;
  }

  return applied;
}

/* 体の壊れ方（ひりつき候補2、2026-12-15）: 出血・脚の怪我・痛み。
 * 部位HPは持たず単一プールのまま状態だけ部位に紐付ける。
 * レイド内状態のみで、脱出・帰還・出撃開始でリセットする。
 * 旧セーブ／未定義フィールドは ensureInjuryState で「無し」に正規化。 */
const INJURY_PARAMS=Object.freeze({
  bleedMinDamage:8,bleedChance:.35,
  bleedHeavyDamage:16,bleedHeavyChance:.60,
  bleedTickSeconds:2,bleedMaxTotal:20,
  legMinDamage:12,legChance:.50,
  legSpeedMultiplier:.78,legNoiseMultiplier:1.25,
  painSeconds:20,painSpreadMultiplier:1.5,painGuardSeconds:60,
  enemyLegMinDamage:16,enemyLegChance:.35,
  enemyLegSpeedMultiplier:.8,
  bloodTrailCap:200,bloodTrailLifeMs:45000,bloodTrailStepPx:26
});
const bloodTrail=[];
let bloodTrailSenseTimer=0;

function ensureInjuryState(entity){
  if(!entity||typeof entity!=="object")return entity;
  if(entity.bleeding===undefined)entity.bleeding=false;
  if(entity.bleedTick===undefined)entity.bleedTick=0;
  if(entity.bleedTotal===undefined)entity.bleedTotal=0;
  if(entity.legInjury===undefined)entity.legInjury=false;
  if(entity.painTimer===undefined)entity.painTimer=0;
  if(entity.painGuardTimer===undefined)entity.painGuardTimer=0;
  return entity;
}

// 出血するのは弾・刃物・爆発だけ。鈍器・魔法は出血しない。
// 防具で止められた分（penetrated=false）も出血しない。
function bleedChanceFor(damage,kind,penetrated=true){
  if(!penetrated)return 0;
  if(kind!=="bullet"&&kind!=="blade"&&kind!=="explosion")return 0;
  const dmg=Number(damage)||0;
  if(dmg>=INJURY_PARAMS.bleedHeavyDamage)return INJURY_PARAMS.bleedHeavyChance;
  if(dmg>=INJURY_PARAMS.bleedMinDamage)return INJURY_PARAMS.bleedChance;
  return 0;
}

// 侵略者（魔法系統）は出血しない。
function isInvaderEnemy(entity){
  return !!entity&&entity!==player&&(
    entity.key==="caster"||
    entity.role==="caster"||
    entity.weaponProfile?.class==="staff"
  );
}

function startBleeding(entity){
  ensureInjuryState(entity);
  if(!entity||entity.bleeding||entity.dead)return false;
  if(isInvaderEnemy(entity))return false;
  entity.bleeding=true;
  entity.bleedTick=INJURY_PARAMS.bleedTickSeconds;
  entity.bleedTotal=0;
  entity._bleedDropX=entity.x;
  entity._bleedDropY=entity.y;
  if(entity===player)logMessage("出血している");
  return true;
}

function stopBleeding(entity,reason){
  if(!entity?.bleeding)return false;
  entity.bleeding=false;
  entity.bleedTick=0;
  if(entity===player){
    logMessage(reason==="clot"?"血が固まった":"止血した");
  }
  return true;
}

function cureLegInjury(entity){
  if(!entity?.legInjury)return false;
  entity.legInjury=false;
  if(entity===player)logMessage("脚の怪我が治った");
  return true;
}

// プレイヤー被弾の負傷抽選。damage は実際に通った量。
function rollPlayerInjury(opts={}){
  ensureInjuryState(player);
  const out={bleeding:false,leg:false,pain:false};
  const dmg=Number(opts.damage)||0;
  if(dmg<=0||Number(player.hp||0)<=0)return out;
  const rng=typeof opts.rng==="function"?opts.rng:Math.random;
  const chance=bleedChanceFor(dmg,opts.kind,opts.penetrated!==false);
  if(chance>0&&!player.bleeding&&rng()<chance){
    out.bleeding=startBleeding(player);
  }
  if(
    opts.hitSlot==="legs"&&
    dmg>=INJURY_PARAMS.legMinDamage&&
    !player.legInjury&&
    rng()<INJURY_PARAMS.legChance
  ){
    player.legInjury=true;
    out.leg=true;
    logMessage("脚を怪我した");
  }
  if(
    (opts.hitSlot==="head"||dmg>=20)&&
    !(Number(player.painGuardTimer||0)>0)
  ){
    player.painTimer=INJURY_PARAMS.painSeconds;
    out.pain=true;
  }
  return out;
}

// 敵側は簡易版: 部位抽選が無いので、出血は同じ閾値、
// 脚は鈍器以外の大ダメージで確率（ボスは脚を怪我しない）。
function rollEnemyInjury(enemy,opts={}){
  const out={bleeding:false,leg:false};
  if(!enemy||enemy.dead||enemy.trainingDummy)return out;
  ensureInjuryState(enemy);
  const dmg=Number(opts.damage)||0;
  if(dmg<=0||Number(enemy.hp||0)<=0)return out;
  const rng=typeof opts.rng==="function"?opts.rng:Math.random;
  const chance=bleedChanceFor(dmg,opts.kind,opts.penetrated!==false);
  if(chance>0&&!enemy.bleeding&&rng()<chance){
    out.bleeding=startBleeding(enemy);
  }
  if(
    !enemy.boss&&
    !enemy.legInjury&&
    dmg>=INJURY_PARAMS.enemyLegMinDamage&&
    (opts.kind==="bullet"||opts.kind==="blade"||opts.kind==="explosion")&&
    rng()<INJURY_PARAMS.enemyLegChance
  ){
    enemy.legInjury=true;
    out.leg=true;
  }
  return out;
}

function playerInjurySpeedMultiplier(){
  return player.legInjury?INJURY_PARAMS.legSpeedMultiplier:1;
}
function playerInjuryNoiseMultiplier(){
  return player.legInjury?INJURY_PARAMS.legNoiseMultiplier:1;
}
function enemyInjurySpeedMultiplier(enemy){
  return enemy?.legInjury?INJURY_PARAMS.enemyLegSpeedMultiplier:1;
}
function painSpreadMultiplier(){
  return Number(player.painTimer||0)>0
    ? INJURY_PARAMS.painSpreadMultiplier
    : 1;
}

/* 荷重連動の息切れ（ひりつき候補3、2026-12-15）: ダッシュは足さず
 * 基準速度185px/sも変えない。荷重比1超で全開移動した時だけ
 * スタミナが減り、0で息切れになる。軽装の往路は今まで通りで、
 * 重い復路だけがひりつく。近接の振り・魔法詠唱・照準保持は
 * 消費しない（消費は移動だけ）。敵にスタミナは持たせない。
 * レイド内状態のみで、旧セーブ未定義は満タンに正規化する。 */
const STAMINA_PARAMS=Object.freeze({
  max:100,
  drainAtRatio15:12,drainAtRatio2:20,
  recoverPerSecond:18,recoverDelaySeconds:1,
  easeThreshold:.6,
  breathlessClearAt:30,
  breathlessSpeedMultiplier:.72,
  breathlessNoiseMultiplier:1.4,
  breathlessSpreadMultiplier:1.3,
  lowBreathThreshold:30
});

function ensureStaminaState(){
  if(!Number.isFinite(Number(player.stamina))){
    player.stamina=STAMINA_PARAMS.max;
  }
  player.stamina=Math.max(
    0,Math.min(STAMINA_PARAMS.max,Number(player.stamina))
  );
  if(player.breathless===undefined){
    player.breathless=player.stamina<=0;
  }
  if(player.staminaRecoverDelay===undefined){
    player.staminaRecoverDelay=0;
  }
  if(player.breathTimer===undefined)player.breathTimer=0;
  return player;
}

// 荷重比。分母は重量→足音（weightNoiseMultiplier）と同じ
// バックパック重量容量（最低20kg確保済み）。
function currentLoadRatio(){
  return carriedWeight()/Math.max(1,backpackWeightCapacity());
}

/* 消費曲線（毎秒）: 比1以下は0、比1→1.5で0→12、比1.5→2で
 * 12→20の折れ線補間、比2超は20で頭打ち（重量速度低下の床と
 * 合わせ、過積載でも息切れが際限なく早まらないようにする）。 */
function staminaDrainRate(ratio){
  const r=Number(ratio);
  if(!Number.isFinite(r)||r<=1)return 0;
  if(r<=1.5){
    return (r-1)/.5*STAMINA_PARAMS.drainAtRatio15;
  }
  if(r<=2){
    return STAMINA_PARAMS.drainAtRatio15+
      (r-1.5)/.5*(
        STAMINA_PARAMS.drainAtRatio2-
        STAMINA_PARAMS.drainAtRatio15
      );
  }
  return STAMINA_PARAMS.drainAtRatio2;
}

/* スタミナ更新。inputScale はスティック倒し量（0..1）。
 * 倒し量0.6超かつ荷重比1超の移動だけが消費し、消費量は
 * 倒し量0.6→1で0→全量へ滑らかに増える（全開で曲線どおり）。
 * 詠唱中は消費しない。回復は倒し量0.6以下（緩める/止まる）
 * の時だけで、消費を止めてから1秒の遅延後に毎秒18。
 * opts {loadRatio,casting} は検証用の上書き。 */
function updateStamina(dt,inputScale,opts={}){
  ensureStaminaState();
  const step=Math.max(0,Number(dt)||0);
  if(step<=0)return player.stamina;
  const rawScale=Number(inputScale);
  const scale=Number.isFinite(rawScale)
    ? Math.max(0,Math.min(1,rawScale))
    : 0;
  const ratio=Number.isFinite(Number(opts.loadRatio))
    ? Number(opts.loadRatio)
    : currentLoadRatio();
  const casting=opts.casting!==undefined
    ? !!opts.casting
    : !!player.casting;
  const ease=STAMINA_PARAMS.easeThreshold;
  const drainRate=(!casting&&scale>ease)
    ? staminaDrainRate(ratio)*
      Math.min(1,(scale-ease)/(1-ease))
    : 0;

  if(drainRate>0){
    player.stamina=Math.max(0,player.stamina-drainRate*step);
    player.staminaRecoverDelay=STAMINA_PARAMS.recoverDelaySeconds;
    if(player.stamina<=0&&!player.breathless){
      player.breathless=true;
      player.breathTimer=0;
      logMessage("息切れした");
    }
  }else if(scale<=ease){
    let recoverTime=step;
    const delay=Math.max(0,Number(player.staminaRecoverDelay)||0);
    if(delay>0){
      const used=Math.min(step,delay);
      player.staminaRecoverDelay=delay-used;
      recoverTime=step-used;
    }
    if(recoverTime>0){
      player.stamina=Math.min(
        STAMINA_PARAMS.max,
        player.stamina+
          STAMINA_PARAMS.recoverPerSecond*recoverTime
      );
    }
    // 解除は30まで回復してから（0付近での点滅を避ける）。
    if(
      player.breathless&&
      player.stamina>=STAMINA_PARAMS.breathlessClearAt
    ){
      player.breathless=false;
    }
  }

  /* 残量はバーで出さず呼吸の荒さで伝える。息切れ中は速く荒く、
   * 残量30以下で消費中も弱めに荒くなる。 */
  const roughBreathing=player.breathless||(
    drainRate>0&&
    player.stamina<=STAMINA_PARAMS.lowBreathThreshold
  );
  if(roughBreathing){
    player.breathTimer=(Number(player.breathTimer)||0)-step;
    if(player.breathTimer<=0){
      playHitSound("breath",player.breathless?1:.6);
      player.breathTimer=player.breathless?1.05:1.6;
    }
  }else{
    player.breathTimer=0;
  }
  return player.stamina;
}

function resetStamina(){
  player.stamina=STAMINA_PARAMS.max;
  player.breathless=false;
  player.staminaRecoverDelay=0;
  player.breathTimer=0;
}

function staminaSpeedMultiplier(){
  ensureStaminaState();
  return player.breathless
    ? STAMINA_PARAMS.breathlessSpeedMultiplier
    : 1;
}
function staminaNoiseMultiplier(){
  ensureStaminaState();
  return player.breathless
    ? STAMINA_PARAMS.breathlessNoiseMultiplier
    : 1;
}
function breathlessSpreadMultiplier(){
  ensureStaminaState();
  return player.breathless
    ? STAMINA_PARAMS.breathlessSpreadMultiplier
    : 1;
}

function addBloodTrailDot(x,y,owner){
  bloodTrail.push({x,y,at:performance.now(),owner:owner||"enemy"});
  while(bloodTrail.length>INJURY_PARAMS.bloodTrailCap){
    bloodTrail.shift();
  }
}

// 警戒中の敵が辿る血痕の補正先: 近くの最新のプレイヤー血痕から
// 痕跡の向きへ少し先を指す。無ければ null。
function bloodTrailCorrection(enemy){
  if(!enemy)return null;
  const now=performance.now();
  let newest=null;
  let previous=null;
  for(const dot of bloodTrail){
    if(dot.owner!=="player")continue;
    if(now-dot.at>INJURY_PARAMS.bloodTrailLifeMs)continue;
    if(Math.hypot(dot.x-enemy.x,dot.y-enemy.y)>300)continue;
    previous=newest;
    newest=dot;
  }
  if(!newest)return null;
  if(previous){
    const dx=newest.x-previous.x;
    const dy=newest.y-previous.y;
    const d=Math.hypot(dx,dy);
    if(d>4){
      return {x:newest.x+dx/d*60,y:newest.y+dy/d*60};
    }
  }
  return {x:newest.x,y:newest.y};
}

function updateInjuries(dt){
  const step=Math.max(0,Number(dt)||0);
  ensureInjuryState(player);
  if(Number(player.painTimer||0)>0){
    player.painTimer=Math.max(0,player.painTimer-step);
  }
  if(Number(player.painGuardTimer||0)>0){
    player.painGuardTimer=Math.max(0,player.painGuardTimer-step);
  }

  const now=performance.now();
  for(let i=bloodTrail.length-1;i>=0;i--){
    if(now-bloodTrail[i].at>INJURY_PARAMS.bloodTrailLifeMs){
      bloodTrail.splice(i,1);
    }
  }

  const entities=[player,...enemies];
  for(const entity of entities){
    if(!entity||entity.dead||!entity.bleeding)continue;
    entity.bleedTick=(Number(entity.bleedTick)||0)-step;
    while(entity.bleeding&&entity.bleedTick<=0){
      entity.bleedTick+=INJURY_PARAMS.bleedTickSeconds;
      if(entity===player){
        // 出血死はしない。HP1で止まり、累計上限で血が固まる。
        if(Number(player.hp||0)>1){
          player.hp-=1;
          player.bleedTotal=(Number(player.bleedTotal)||0)+1;
          if(player.bleedTotal>=INJURY_PARAMS.bleedMaxTotal){
            stopBleeding(player,"clot");
          }
        }
      }else{
        entity.bleedTotal=(Number(entity.bleedTotal)||0)+1;
        resolveEnemyDamage(entity,1,{dot:true,bleedTick:true});
        if(entity.dead)break;
        if(entity.bleedTotal>=INJURY_PARAMS.bleedMaxTotal){
          stopBleeding(entity,"clot");
        }
      }
    }
    // 移動中だけ血痕が点々と残る。
    if(entity.bleeding&&!entity.dead){
      const lastX=Number(entity._bleedDropX);
      const lastY=Number(entity._bleedDropY);
      if(
        !Number.isFinite(lastX)||
        Math.hypot(entity.x-lastX,entity.y-lastY)>=
          INJURY_PARAMS.bloodTrailStepPx
      ){
        addBloodTrailDot(
          entity.x,entity.y,entity===player?"player":"enemy"
        );
        entity._bleedDropX=entity.x;
        entity._bleedDropY=entity.y;
      }
    }
  }

  // 未警戒の敵は血痕で即警戒にはならない。検知の床が上がるだけ。
  bloodTrailSenseTimer-=step;
  if(running&&bloodTrailSenseTimer<=0){
    bloodTrailSenseTimer=.5;
    const fresh=bloodTrail.filter(dot=>
      dot.owner==="player"&&now-dot.at<=30000
    );
    if(fresh.length){
      for(const enemy of enemies){
        if(!enemy||enemy.dead||enemy.alerted)continue;
        const near=fresh.some(dot=>
          Math.hypot(dot.x-enemy.x,dot.y-enemy.y)<=90
        );
        if(near){
          enemy.detection=Math.max(Number(enemy.detection)||0,.35);
        }
      }
    }
  }
}

function resetInjuries(){
  ensureInjuryState(player);
  player.bleeding=false;
  player.bleedTick=0;
  player.bleedTotal=0;
  player.legInjury=false;
  player.painTimer=0;
  player.painGuardTimer=0;
  bloodTrail.length=0;
  bloodTrailSenseTimer=0;
}

function drawBloodTrail(drawCtx){
  if(!bloodTrail.length)return;
  const now=performance.now();
  drawCtx.save();
  for(const dot of bloodTrail){
    const age=now-dot.at;
    if(age>INJURY_PARAMS.bloodTrailLifeMs)continue;
    const alpha=.55*(1-age/INJURY_PARAMS.bloodTrailLifeMs);
    drawCtx.fillStyle="rgba(150,30,30,"+alpha.toFixed(3)+")";
    drawCtx.beginPath();
    drawCtx.arc(dot.x,dot.y,2.6,0,Math.PI*2);
    drawCtx.fill();
  }
  drawCtx.restore();
}

// 治療アイテムの役割。止血帯＝止血のみ、副木＝脚のみ。
// 応急包帯・包帯・止血剤・救急キットは回復に止血が相乗りし、
// 脚を治せる回復アイテムは救急キットだけ（包帯では治らない）。
function treatmentKindOf(item){
  if(item?.treatment==="bleed"||item?.treatment==="leg"){
    return item.treatment;
  }
  if(item?.name==="止血帯")return "bleed";
  if(item?.name==="副木")return "leg";
  return null;
}
function healItemStopsBleeding(item){
  return window.EFRSpecTables.BLEED_STOPPING_HEAL_NAMES.includes(item?.name);
}
function healItemCuresLeg(item){
  return item?.name==="救急キット";
}
function meleeInjuryKind(weapon){
  const cls=window.EFRWeaponClass?.weaponClassInfo?.(weapon)?.class;
  return cls==="blunt"?"blunt":cls==="staff"?"magic":"blade";
}

// ヒットストップ：命中した瞬間に世界を一瞬止めて手応えを作る（2026-11-22）
let hitStopSeconds=0;
function addHitStop(seconds){
  hitStopSeconds=Math.min(.12,Math.max(hitStopSeconds,Number(seconds)||0));
}
function hitStopForDamage(applied,killed){
  if(killed)return .085;
  if(applied>=40)return .06;
  if(applied>=15)return .04;
  if(applied>0)return .022;
  return 0;
}
let hitStopClockSeconds=0;
let lastHitStopClockSeconds=-9;
function diminishedHitStop(base,killed,clock,lastClock){
  if(killed||base<=0)return base;
  return (clock-lastClock)<.25 ? base*.45 : base;
}

// 弾薬の貫通レベル vs 防具の防護レベル（デルタフォース式の比較表）。
// 差が 負:0% / 同じ:50% / +1:75% / +2以上:100% が軽減をすり抜ける。
// 式の正本は efr_weapon_class.js（段階6で両方向共通化）。
function armorPenetrationRatio(penLevel,armorLevel){
  return window.EFRWeaponClass.armorPenetrationRatio(
    penLevel,armorLevel);
}

// 軽減値だけから防護レベルを推定する（旧セーブの防具の補完用）。
function armorProtectionLevelFromReduction(reduction){
  const r=Math.max(0,Number(reduction)||0);
  if(r>=11)return 5;
  if(r>=9)return 4;
  if(r>=6)return 3;
  if(r>=5)return 2;
  return 1;
}

// 敵の防具の防護レベル。hitSlot指定時はその部位だけ（プレイヤーと
// 同じ部位抽選で当たった部位の防具だけが効く）。未指定は装備部位の
// 最大（表示・出血判定などの概算用）。
function enemyArmorProtectionLevel(enemy,hitSlot=null){
  const armor=enemy?.gear?.armor;
  if(!armor)return 0;
  const slots=window.EFRSpecTables.ARMOR_SLOTS.includes(hitSlot)
    ? [hitSlot]
    : window.EFRSpecTables.ARMOR_SLOTS;
  let level=0;
  for(const slot of slots){
    const piece=armor[slot];
    if(!piece)continue;
    const pl=Number(piece.protectionLevel);
    level=Math.max(
      level,
      Number.isFinite(pl)&&pl>0 ? Math.floor(pl) : 0,
      armorProtectionLevelFor(piece)
    );
  }
  return level;
}

function resolveEnemyDamage(target,damage,opts){
  if(!target)return {applied:0,killed:false};

  // 解毒の心得（錬金術師）: 自分への継続ダメージ（毒・燃焼）を軽減
  if(target===player && opts?.dot){
    damage=(Number(damage)||0)*jobWheelEffects().dotTakenMultiplier;
    // 防具オプション（耐毒・耐熱）: 継続ダメージをさらに軽減
    damage*=
      window.EFREquipmentOptions?.dotTakenMult?.(target) ?? 1;
  }

  // 敵の防具: プレイヤーと同じ部位抽選（頭20%/胴60%/脚20%）で
  // 当たった部位の防具だけが効く（2026-12-20防具調整。従来の
  // 部位合計軽減＋最大防護の非対称を解消）。弾薬には貫通判定と
  // 防護差の割合軽減が入る。継続ダメージ（dot）は防具を貫通する
  // （プレイヤー側の扱いと対称）。
  if(target!==player && !opts?.dot){
    const hitSlot=window.EFRSpecTables.ARMOR_SLOTS.includes(opts?.hitSlot)
      ? opts.hitSlot
      : (window.EFRDurability?.resolveHitLocation?.() || "chest");
    const gearReduction=enemyGearReduction(target,hitSlot);
    if(gearReduction>0 || opts?.penLevel!=null){
      if(opts?.penLevel!=null){
        // 鈍器ダメージ: 防具に止められた衝撃の8%は体に通る（タルコフ式）。
        damage=window.EFRWeaponClass.penetratedArmorDamage(
          Number(damage)||0,
          gearReduction,
          opts.penLevel,
          enemyArmorProtectionLevel(target,hitSlot)
        ).damage;
      }else if(gearReduction>0){
        // 鈍器（段階3）: 防具軽減の一部を上限つきで無視する。
        const ignore=opts?.mitigationIgnore
          ? window.EFRWeaponClass.bluntMitigationIgnore(
              gearReduction,!!target.boss,opts.mitigationIgnore)
          : 0;
        damage=Math.max(1,(Number(damage)||0)-gearReduction+ignore);
      }
    }
  }

  const hpBefore=Math.max(0,Number(target.hp)||0);
  const foodDamageMultiplier=running && target!==player
    ? Math.max(1,Math.min(1.5,Number(player.foodBuff?.damageMultiplier)||1))
    : 1;
  const applied=applyDamage(target,(Number(damage)||0)*foodDamageMultiplier,opts);
  if(target.trainingDummy)return {applied,killed:false,trainingDummy:true};

  // 手応え：直接の命中では敵が怯み、世界が一瞬止まる。継続ダメージ（dot）は除く
  if(target!==player && applied>0 && !opts?.dot){
    const killedNow=Number(target.hp||0)<=0;
    target.flinchTimer=Math.max(
      Number(target.flinchTimer||0),
      target.boss
        ? Math.max(.02,Number(opts?.bossFlinch)||0)
        : Math.max(
            killedNow?.3:(applied>=25?.10:.05),
            Number(opts?.flinch)||0
          )
    );
    // 照準妨害: 通常命中では照準進捗の半分が残り、重い一撃
    // （25以上・鈍器・爆発）だけが照準を完全リセットする。
    // 先に撃ち続けるだけで遠距離敵が撃ち返せない状態を避ける。
    const heavyHit=
      applied>=25||!!opts?.blunt||!!opts?.mitigationIgnore||!!opts?.explosion;
    target.aimInterrupt=heavyHit?"full":"partial";
    // 突進の予告は重い一撃で中断できる（提案4）。
    if(heavyHit&&target.lungeState==="telegraph"){
      target.lungeState=null;
      target.lungeTimer=0;
      target.lungeCooldown=2.5;
      target.lungeChain=0;
    }
    // ペットへの注意は、プレイヤーの大ダメージ・クリットで戻る。
    if((applied>=25||opts?.crit)&&target.aggroTarget==="pet"){
      target.aggroTarget=null;
      target.aggroTimer=0;
    }
    // 手榴弾の構えも重い一撃で中断できる（突進の予告と同じ規則。
    // 所持は消費せず、再使用まで4秒）。
    if(heavyHit&&target.grenadeState==="windup"){
      target.grenadeState=null;
      target.grenadeTimer=0;
      target.grenadeCooldown=4;
    }
    const stopSeconds=diminishedHitStop(
      hitStopForDamage(applied,killedNow),
      killedNow,
      hitStopClockSeconds,
      lastHitStopClockSeconds
    );
    if(stopSeconds>0){
      addHitStop(stopSeconds);
      lastHitStopClockSeconds=hitStopClockSeconds;
    }
    // 命中音：クリティカルは専用音で置き換え、それ以外は攻撃種別
    // （melee/magicHit。銃は発射・着弾音が既にあるので付けない）。
    if(opts?.crit)playHitSound("crit");
    else if(opts?.feedback)playHitSound(opts.feedback);
  }

  if(target!==player && running && !opts?.bleedTick){
    target.detection=1;
    target.alerted=true;
    target.alertX=player.x;
    target.alertY=player.y;
    target.alertConfidence=1;
    target.alertTimer=ALERT_DURATION;
    target.alertRole="investigate";
    target.alertSource=target;
    target.searchPhase="approach";
    target.searchPoints=null;
    target.searchIndex=0;
    target.searchScanElapsed=0;
    target.lastSeenX=player.x;
    target.lastSeenY=player.y;
  }

  // 砕け：凍結中の敵への鈍器近接だけが砕ける（×2、ボス×1.5、
  // 条件クリティカル扱い）。刃物・銃・魔法では凍結は解けない。
  // 「凍らせたら鈍器に持ち替える」武器2枠の使い分け。
  if(
    target!==player &&
    applied>0 &&
    opts?.blunt &&
    Number(target.freezeTimer||0)>0 &&
    Number(target.hp||0)>0
  ){
    target.freezeTimer=0;
    playHitSound("crit");
    applyDamage(
      target,
      Math.max(6,Math.round(applied*(target.boss?.5:1)))
    );
    // 破片: 周囲60pxの敵に8（連鎖しない）。
    for(const other of enemies){
      if(!other||other.dead||other===target)continue;
      if(Math.hypot(other.x-target.x,other.y-target.y)<=60){
        applyDamage(other,8);
      }
    }
    window.EFRCombat?.burstDir?.(
      target.x,target.y,
      Math.atan2(target.y-player.y,target.x-player.x),
      14,"impact"
    );
  }

  // 敵の出血・脚の怪我（簡易版）。種別が明示された直接ダメージだけ。
  if(
    target!==player &&
    applied>0 &&
    !opts?.dot &&
    opts?.injury &&
    Number(target.hp||0)>0
  ){
    rollEnemyInjury(target,{
      damage:applied,
      kind:opts.injury,
      penetrated:opts.penetrated!==false
    });
  }

  if(Number(target.hp||0)<=0 && !target.dead){
    target.dead=true;
    if(target!==player && running && hpBefore>0){
      addScreenShake(3.5,.18);
      playHitSound("kill");
      // 死亡演出: 倒れる向きへ崩れる（描画側で補間）＋破片。
      target.deathAt=performance.now();
      target.facingX=Math.cos(Math.atan2(
        target.y-player.y,target.x-player.x));
      target.facingY=Math.sin(Math.atan2(
        target.y-player.y,target.x-player.x));
      window.EFRCombat?.burstDir?.(
        target.x,target.y,
        Math.atan2(target.y-player.y,target.x-player.x),
        20,"death"
      );
    }
    if(hpBefore>0)gainPlayerXP(20,"enemy");

    // 防具オプション（応急処置）: 敵撃破時にHP回復
    if(target!==player){
      window.EFREquipmentOptions?.onEnemyKilled?.(target);
    }

    // 延焼：バーン魔法の炎で燃えたまま死んだ敵から、近くの敵へ50%で燃え移る
    // （ファイアの弱バーンや、燃え移った炎そのものからは広がらない）
    if(
      target!==player &&
      Number(target.burnTimer||0)>0 &&
      target.burnSource==="spell"
    ){
      for(const other of enemies){
        if(!other || other.dead || other===target)continue;

        if(
          Math.hypot(
            other.x-target.x,
            other.y-target.y
          )<=95 &&
          Math.random()<.5
        ){
          other.burnTimer=Math.max(
            Number(other.burnTimer||0),
            3
          );
          other.burnDamage=Number(target.burnDamage||10);
          other.burnTick=.5;
          other.burnSource="spread";
        }
      }
    }

    return {applied,killed:true,crit:!!opts?.crit};
  }

  return {applied,killed:false,crit:!!opts?.crit};
}

let activeWeaponSlot = 1;

/* 二刀流ペア（戦士）のランタイム状態。
   pairNextSlot: 次に振る手の武器スロット番号（主手＝アクティブ枠から交互）。
   pairCdBySlot: スロットごとの残りクールダウン（手ごとに独立した間隔）。 */
let pairNextSlot = 1;
let pairCdBySlot = {1:0, 2:0};

function resetPairState(){
  pairNextSlot=activeWeaponSlot;
  pairCdBySlot={1:0, 2:0};
}

const efrAim = {
  active: false,
  pointerId: null
};

const efrFire = {
  active: false,
  pointerId: null,
  suppressClick: false,
  aimOriginX: 0,
  aimOriginY: 0
};

const efrLook = {
  active: false,
  pointerId: null,
  originX: 0,
  originY: 0
};

// 照準は目標だけ受け取り、向き自体は update() のフレーム同期で寄せる。
// pointermove 即時反映だと、起点8px付近では指1pxで角度が約7度跳び、
// 照準線・視野扇形・カメラリードがまとめてがくがくする（2026-12-18）。
const efrAimTarget={x:1,y:0,active:false};
function efrSetAim(x, y){
  const d = Math.hypot(x, y);
  if(d < 0.001)return;
  efrAimTarget.x=x/d;
  efrAimTarget.y=y/d;
  efrAimTarget.active=true;
}
function efrSmoothFacing(dt){
  if(!efrAimTarget.active)return;
  const cur=Math.atan2(player.facingY,player.facingX);
  const tgt=Math.atan2(efrAimTarget.y,efrAimTarget.x);
  let diff=tgt-cur;
  while(diff>Math.PI)diff-=Math.PI*2;
  while(diff<-Math.PI)diff+=Math.PI*2;
  const k=1-Math.exp(-Math.max(0,dt)/.035);
  const a=cur+diff*k;
  player.facingX=Math.cos(a);
  player.facingY=Math.sin(a);
  if(Math.abs(diff)<.001)efrAimTarget.active=false;
}

let world = null;
let enemies = [];
let items = [];
let containers = [];
let openContainer = null;
let openLoot = [];
let lootRevealTimer = null;
let lootRevealLastTickAt = 0;
let lootRevealPaused = false;
let interactionTarget = null;

const stick = {
  active:false,
  pointerId:null,
  x:0,
  y:0,
  originX:0,
  originY:0
};


const equipmentCatalog=[
  {name:"小型バックパック",kind:"backpack",slotType:"backpack",capacity:20,gridCols:5,slots:2},
  {name:"タクティカルバックパック",kind:"backpack",slotType:"backpack",capacity:30,gridCols:6,slots:2},
  {name:"大型バックパック",kind:"backpack",slotType:"backpack",capacity:42,gridCols:7,slots:3},

  {name:"軽量ヘルメット",kind:"armor",slotType:"head",reduction:2,weight:1.5,durability:80,maxDurability:80,slots:1},
  {name:"防護ヘルメット",kind:"armor",slotType:"head",reduction:4,weight:2,durability:100,maxDurability:100,slots:1},
  {name:"戦術ヘルメット",kind:"armor",slotType:"head",reduction:6,weight:2.2,durability:100,maxDurability:100,slots:1},
  {name:"防護マスク",kind:"armor",slotType:"head",reduction:1,weight:1.8,durability:60,maxDurability:60,slots:1,gridW:2,gridH:2,contaminationResistance:0.75,description:"毒性汚染ダメージを75%軽減。汚染ダメージごとに耐久値を1消費し、耐久0では効果がありません。"},
  {name:"化学防護スーツ",kind:"armor",slotType:"chest",reduction:4,weight:3.5,durability:100,maxDurability:100,slots:2,gridW:3,gridH:2,contaminationResistance:0.6,description:"汚染耐性60%。毒性ダメージとエネルギー区域の照準散開を軽減する。"},

  {name:"軽量アーマー",kind:"armor",slotType:"chest",reduction:3,weight:3,durability:100,maxDurability:100,slots:2},
  {name:"防護ベスト",kind:"armor",slotType:"chest",reduction:6,weight:4,durability:130,maxDurability:130,slots:2},
  {name:"戦闘アーマー",kind:"armor",slotType:"chest",reduction:9,weight:5,durability:100,maxDurability:100,slots:2},

  {name:"軽量ブーツ",kind:"armor",slotType:"legs",reduction:2,weight:1,durability:100,maxDurability:100,slots:1},
  {name:"防護ブーツ",kind:"armor",slotType:"legs",reduction:4,weight:1.5,durability:100,maxDurability:100,slots:1},
  {name:"戦術ブーツ",kind:"armor",slotType:"legs",reduction:5,weight:2,durability:100,maxDurability:100,slots:1},

  {name:"ナイフ",kind:"weapon",damage:22,range:42,cooldown:.22,knockback:8,weight:.8,durability:60,maxDurability:60,slots:1},
  {name:"ショートソード",kind:"weapon",damage:26,range:46,cooldown:.3,knockback:8,weight:1.2,durability:70,maxDurability:70,slots:1},
  {name:"鉄パイプ",kind:"weapon",damage:30,range:48,cooldown:.55,knockback:22,weight:1.8,durability:70,maxDurability:70,slots:2},
  {name:"バット",kind:"weapon",damage:34,range:48,cooldown:.58,knockback:10,weight:2.2,durability:80,maxDurability:80,slots:2},
  {name:"ハンマー",kind:"weapon",damage:42,range:42,cooldown:.72,knockback:18,weight:2.8,durability:75,maxDurability:75,slots:2},
  {name:"手斧",kind:"weapon",damage:46,range:45,cooldown:.64,knockback:20,weight:2.5,durability:70,maxDurability:70,slots:2},
  {name:"マチェット",kind:"weapon",damage:38,range:52,cooldown:.42,knockback:12,weight:2,durability:85,maxDurability:85,slots:2},
  {name:"ロングソード",kind:"weapon",damage:42,range:54,cooldown:.5,knockback:12,weight:2.2,durability:90,maxDurability:90,slots:2},
  {name:"棍棒",kind:"weapon",damage:12,range:40,cooldown:.48,knockback:2,weight:1.2,slots:1,durability:50,maxDurability:50},
  {name:"斧",kind:"weapon",damage:11,range:42,cooldown:.55,knockback:2,weight:1.5,slots:1,durability:60,maxDurability:60},
  {name:"槍",kind:"weapon",damage:30,range:70,cooldown:0.6,knockback:6,weight:2.0,durability:70,maxDurability:70,slots:2},
  {name:"トンファー",kind:"weapon",damage:24,range:40,cooldown:0.3,knockback:4,weight:1.2,durability:80,maxDurability:80,slots:1},
  {name:"戦斧",kind:"weapon",damage:52,range:46,cooldown:0.7,knockback:18,weight:3.0,durability:70,maxDurability:70,slots:2},
  {name:"モーニングスター",kind:"weapon",damage:48,range:44,cooldown:0.8,knockback:20,weight:3.2,durability:75,maxDurability:75,slots:2},
  {name:"大剣",kind:"weapon",damage:58,range:56,cooldown:0.95,knockback:16,weight:3.6,durability:80,maxDurability:80,slots:2},
  {name:"薙刀",kind:"weapon",damage:44,range:62,cooldown:0.65,knockback:10,weight:2.4,durability:75,maxDurability:75,slots:2},

  // ===== 装備大量追加（近接武器 +40） =====
  {name:"木刀",kind:"weapon",damage:20,range:46,cooldown:0.38,knockback:8,weight:1.4,durability:70,maxDurability:70,slots:1},
  {name:"竹刀",kind:"weapon",damage:16,range:48,cooldown:0.3,knockback:6,weight:1,durability:60,maxDurability:60,slots:1},
  {name:"警棒",kind:"weapon",damage:24,range:42,cooldown:0.32,knockback:10,weight:1.1,durability:90,maxDurability:90,slots:1},
  {name:"包丁",kind:"weapon",damage:18,range:40,cooldown:0.24,knockback:4,weight:0.6,durability:55,maxDurability:55,slots:1},
  {name:"肉切り包丁",kind:"weapon",damage:27,range:42,cooldown:0.34,knockback:6,weight:1,durability:65,maxDurability:65,slots:1},
  {name:"鉈",kind:"weapon",damage:29,range:44,cooldown:0.45,knockback:10,weight:1.6,durability:75,maxDurability:75,slots:1},
  {name:"剪定鋏",kind:"weapon",damage:22,range:40,cooldown:0.28,knockback:4,weight:0.9,durability:60,maxDurability:60,slots:1},
  {name:"バール",kind:"weapon",damage:31,range:46,cooldown:0.5,knockback:14,weight:2,durability:95,maxDurability:95,slots:2},
  {name:"金槌",kind:"weapon",damage:33,range:42,cooldown:0.55,knockback:16,weight:2.2,durability:85,maxDurability:85,slots:2},
  {name:"鎌",kind:"weapon",damage:30,range:48,cooldown:0.4,knockback:8,weight:1.5,durability:70,maxDurability:70,slots:2},
  {name:"草刈り鎌",kind:"weapon",damage:36,range:50,cooldown:0.45,knockback:10,weight:1.8,durability:75,maxDurability:75,slots:2},
  {name:"スコップ",kind:"weapon",damage:26,range:52,cooldown:0.5,knockback:12,weight:2,durability:80,maxDurability:80,slots:2},
  {name:"サバイバルナイフ",kind:"weapon",damage:28,range:42,cooldown:0.26,knockback:6,weight:0.8,durability:80,maxDurability:80,slots:1},
  {name:"ボウイナイフ",kind:"weapon",damage:34,range:44,cooldown:0.3,knockback:8,weight:1.1,durability:85,maxDurability:85,slots:1},
  {name:"タントー",kind:"weapon",damage:32,range:42,cooldown:0.27,knockback:6,weight:0.9,durability:85,maxDurability:85,slots:1},
  {name:"ダガー",kind:"weapon",damage:30,range:40,cooldown:0.22,knockback:4,weight:0.7,durability:75,maxDurability:75,slots:1},
  {name:"ククリ",kind:"weapon",damage:40,range:46,cooldown:0.42,knockback:12,weight:1.7,durability:90,maxDurability:90,slots:2},
  {name:"脇差",kind:"weapon",damage:38,range:48,cooldown:0.32,knockback:8,weight:1.3,durability:90,maxDurability:90,slots:1},
  {name:"竹槍",kind:"weapon",damage:34,range:68,cooldown:0.5,knockback:8,weight:1.8,durability:65,maxDurability:65,slots:2},
  {name:"打刀",kind:"weapon",damage:47,range:54,cooldown:0.42,knockback:10,weight:1.8,durability:95,maxDurability:95,slots:2},
  {name:"日本刀",kind:"weapon",damage:52,range:55,cooldown:0.45,knockback:12,weight:1.9,durability:100,maxDurability:100,slots:2},
  {name:"軍刀",kind:"weapon",damage:49,range:54,cooldown:0.44,knockback:10,weight:1.8,durability:95,maxDurability:95,slots:2},
  {name:"居合刀",kind:"weapon",damage:55,range:56,cooldown:0.4,knockback:10,weight:1.7,durability:95,maxDurability:95,slots:2},
  {name:"太刀",kind:"weapon",damage:58,range:57,cooldown:0.48,knockback:12,weight:2,durability:100,maxDurability:100,slots:2},
  {name:"レイピア",kind:"weapon",damage:44,range:58,cooldown:0.3,knockback:6,weight:1.4,durability:85,maxDurability:85,slots:2},
  {name:"エストック",kind:"weapon",damage:50,range:60,cooldown:0.38,knockback:8,weight:1.6,durability:90,maxDurability:90,slots:2},
  {name:"三叉槍",kind:"weapon",damage:48,range:70,cooldown:0.55,knockback:10,weight:2.2,durability:80,maxDurability:80,slots:2},
  {name:"ハルバード",kind:"weapon",damage:62,range:66,cooldown:0.7,knockback:14,weight:3,durability:90,maxDurability:90,slots:2},
  {name:"グレイブ",kind:"weapon",damage:60,range:68,cooldown:0.62,knockback:12,weight:2.6,durability:90,maxDurability:90,slots:2},
  {name:"ウォークラブ",kind:"weapon",damage:56,range:48,cooldown:0.6,knockback:20,weight:3,durability:95,maxDurability:95,slots:2},
  {name:"パルチザン",kind:"weapon",damage:66,range:70,cooldown:0.66,knockback:12,weight:2.7,durability:95,maxDurability:95,slots:2},
  {name:"野太刀",kind:"weapon",damage:70,range:62,cooldown:0.6,knockback:14,weight:2.8,durability:100,maxDurability:100,slots:2},
  {name:"斬馬刀",kind:"weapon",damage:76,range:64,cooldown:0.68,knockback:16,weight:3.2,durability:100,maxDurability:100,slots:2},
  {name:"クレイモア",kind:"weapon",damage:74,range:60,cooldown:0.72,knockback:16,weight:3.4,durability:105,maxDurability:105,slots:2},
  {name:"ツヴァイヘンダー",kind:"weapon",damage:84,range:62,cooldown:0.8,knockback:18,weight:3.8,durability:110,maxDurability:110,slots:2},
  {name:"スパイククラブ",kind:"weapon",damage:64,range:48,cooldown:0.65,knockback:22,weight:3.3,durability:100,maxDurability:100,slots:2},
  {name:"フレイル",kind:"weapon",damage:68,range:52,cooldown:0.7,knockback:20,weight:3.1,durability:95,maxDurability:95,slots:2},
  {name:"戦鎚",kind:"weapon",damage:72,range:46,cooldown:0.75,knockback:24,weight:3.6,durability:105,maxDurability:105,slots:2},
  {name:"両手戦鎚",kind:"weapon",damage:88,range:50,cooldown:0.9,knockback:28,weight:4.4,durability:110,maxDurability:110,slots:2},
  {name:"大金槌",kind:"weapon",damage:80,range:48,cooldown:0.85,knockback:26,weight:4.2,durability:105,maxDurability:105,slots:2},
  {name:"チェーンソー",kind:"weapon",damage:95,range:50,cooldown:0.5,knockback:14,weight:4.5,durability:90,maxDurability:90,slots:2},

  // ===== 装備大量追加（防具 +60） =====
  {name:"作業用ヘルメット",kind:"armor",slotType:"head",reduction:2,weight:1.2,durability:70,maxDurability:70,slots:1},
  {name:"防塵マスク",kind:"armor",slotType:"head",reduction:1,weight:0.6,durability:50,maxDurability:50,slots:1,contaminationResistance:0.5},
  {name:"登山ヘルメット",kind:"armor",slotType:"head",reduction:3,weight:1.3,durability:80,maxDurability:80,slots:1},
  {name:"狩猟帽",kind:"armor",slotType:"head",reduction:2,weight:1,durability:70,maxDurability:70,slots:1},
  {name:"バイザーキャップ",kind:"armor",slotType:"head",reduction:1,weight:0.5,durability:50,maxDurability:50,slots:1},
  {name:"医療用キャップ",kind:"armor",slotType:"head",reduction:1,weight:0.4,durability:40,maxDurability:40,slots:1},
  {name:"防寒フード",kind:"armor",slotType:"head",reduction:2,weight:1.1,durability:70,maxDurability:70,slots:1},
  {name:"革の頭巾",kind:"armor",slotType:"head",reduction:2,weight:1.2,durability:80,maxDurability:80,slots:1},
  {name:"タクティカルゴーグル",kind:"armor",slotType:"head",reduction:2,weight:0.7,durability:70,maxDurability:70,slots:1},
  {name:"防音ヘッドセット",kind:"armor",slotType:"head",reduction:1,weight:0.8,durability:70,maxDurability:70,slots:1},
  {name:"溶接マスク",kind:"armor",slotType:"head",reduction:3,weight:1.8,durability:90,maxDurability:90,slots:1},
  {name:"消防ヘルメット",kind:"armor",slotType:"head",reduction:4,weight:1.9,durability:100,maxDurability:100,slots:1},
  {name:"警備ヘルメット",kind:"armor",slotType:"head",reduction:4,weight:1.8,durability:100,maxDurability:100,slots:1},
  {name:"鎖頭巾",kind:"armor",slotType:"head",reduction:4,weight:2,durability:100,maxDurability:100,slots:1},
  {name:"防弾ヘルメット",kind:"armor",slotType:"head",reduction:5,weight:2.1,durability:110,maxDurability:110,slots:1},
  {name:"鉄兜",kind:"armor",slotType:"head",reduction:6,weight:2.6,durability:110,maxDurability:110,slots:1},
  {name:"夜視ゴーグル",kind:"armor",slotType:"head",reduction:1,weight:1,durability:80,maxDurability:80,slots:1,description:"暗所での視界を助けるゴーグル。"},
  {name:"フルフェイスヘルメット",kind:"armor",slotType:"head",reduction:6,weight:2.4,durability:120,maxDurability:120,slots:1},
  {name:"重装ヘルメット",kind:"armor",slotType:"head",reduction:7,weight:3,durability:130,maxDurability:130,slots:1},
  {name:"アサルトヘルメット",kind:"armor",slotType:"head",reduction:7,weight:2.8,durability:130,maxDurability:130,slots:1},
  {name:"作業着",kind:"armor",slotType:"chest",reduction:2,weight:2,durability:70,maxDurability:70,slots:2},
  {name:"医療用白衣",kind:"armor",slotType:"chest",reduction:1,weight:1.2,durability:50,maxDurability:50,slots:2},
  {name:"革ジャケット",kind:"armor",slotType:"chest",reduction:3,weight:2.8,durability:90,maxDurability:90,slots:2},
  {name:"防寒コート",kind:"armor",slotType:"chest",reduction:3,weight:3.2,durability:90,maxDurability:90,slots:2},
  {name:"狩猟ベスト",kind:"armor",slotType:"chest",reduction:3,weight:2.4,durability:90,maxDurability:90,slots:2},
  {name:"ライダースジャケット",kind:"armor",slotType:"chest",reduction:4,weight:3,durability:100,maxDurability:100,slots:2},
  {name:"消防服",kind:"armor",slotType:"chest",reduction:5,weight:4,durability:110,maxDurability:110,slots:2},
  {name:"チェーンメイル",kind:"armor",slotType:"chest",reduction:6,weight:5,durability:120,maxDurability:120,slots:2},
  {name:"防刃ベスト",kind:"armor",slotType:"chest",reduction:6,weight:3.6,durability:110,maxDurability:110,slots:2},
  {name:"防弾チョッキ",kind:"armor",slotType:"chest",reduction:7,weight:4.2,durability:120,maxDurability:120,slots:2},
  {name:"プレートキャリア",kind:"armor",slotType:"chest",reduction:8,weight:5.2,durability:130,maxDurability:130,slots:2},
  {name:"迷彩アーマー",kind:"armor",slotType:"chest",reduction:8,weight:4.8,durability:130,maxDurability:130,slots:2},
  {name:"ケブラーベスト",kind:"armor",slotType:"chest",reduction:7,weight:3.8,durability:120,maxDurability:120,slots:2},
  {name:"カーボンアーマー",kind:"armor",slotType:"chest",reduction:9,weight:4.4,durability:140,maxDurability:140,slots:2},
  {name:"爆発物処理スーツ",kind:"armor",slotType:"chest",reduction:10,weight:7,durability:150,maxDurability:150,slots:2},
  {name:"工兵アーマー",kind:"armor",slotType:"chest",reduction:10,weight:6.4,durability:150,maxDurability:150,slots:2},
  {name:"重装アーマー",kind:"armor",slotType:"chest",reduction:11,weight:7.2,durability:160,maxDurability:160,slots:2},
  {name:"セラミックアーマー",kind:"armor",slotType:"chest",reduction:11,weight:6,durability:150,maxDurability:150,slots:2},
  {name:"突撃アーマー",kind:"armor",slotType:"chest",reduction:12,weight:6.8,durability:160,maxDurability:160,slots:2},
  {name:"チタンアーマー",kind:"armor",slotType:"chest",reduction:12,weight:6.2,durability:170,maxDurability:170,slots:2},
  {name:"作業ズボン",kind:"armor",slotType:"legs",reduction:2,weight:1.4,durability:70,maxDurability:70,slots:1},
  {name:"登山パンツ",kind:"armor",slotType:"legs",reduction:3,weight:1.5,durability:80,maxDurability:80,slots:1},
  {name:"革のレギンス",kind:"armor",slotType:"legs",reduction:3,weight:1.8,durability:90,maxDurability:90,slots:1},
  {name:"防寒ズボン",kind:"armor",slotType:"legs",reduction:3,weight:1.9,durability:90,maxDurability:90,slots:1},
  {name:"狩猟ズボン",kind:"armor",slotType:"legs",reduction:3,weight:1.7,durability:90,maxDurability:90,slots:1},
  {name:"膝当てセット",kind:"armor",slotType:"legs",reduction:3,weight:1.2,durability:80,maxDurability:80,slots:1},
  {name:"ライダースパンツ",kind:"armor",slotType:"legs",reduction:4,weight:2,durability:100,maxDurability:100,slots:1},
  {name:"消防ズボン",kind:"armor",slotType:"legs",reduction:4,weight:2.4,durability:100,maxDurability:100,slots:1},
  {name:"タクティカルパンツ",kind:"armor",slotType:"legs",reduction:4,weight:1.8,durability:100,maxDurability:100,slots:1},
  {name:"チェーンレギンス",kind:"armor",slotType:"legs",reduction:5,weight:3,durability:110,maxDurability:110,slots:1},
  {name:"防刃レギンス",kind:"armor",slotType:"legs",reduction:5,weight:2.2,durability:110,maxDurability:110,slots:1},
  {name:"ケブラーレギンス",kind:"armor",slotType:"legs",reduction:5,weight:2.1,durability:110,maxDurability:110,slots:1},
  {name:"迷彩レギンス",kind:"armor",slotType:"legs",reduction:5,weight:2.3,durability:110,maxDurability:110,slots:1},
  {name:"プレートレギンス",kind:"armor",slotType:"legs",reduction:6,weight:3.4,durability:120,maxDurability:120,slots:1},
  {name:"防弾レギンス",kind:"armor",slotType:"legs",reduction:6,weight:2.8,durability:120,maxDurability:120,slots:1},
  {name:"カーボンレギンス",kind:"armor",slotType:"legs",reduction:6,weight:2.6,durability:130,maxDurability:130,slots:1},
  {name:"工兵レギンス",kind:"armor",slotType:"legs",reduction:6,weight:3.2,durability:130,maxDurability:130,slots:1},
  {name:"重装レギンス",kind:"armor",slotType:"legs",reduction:7,weight:3.8,durability:140,maxDurability:140,slots:1},
  {name:"セラミックレギンス",kind:"armor",slotType:"legs",reduction:7,weight:3.3,durability:140,maxDurability:140,slots:1},
  {name:"チタンレギンス",kind:"armor",slotType:"legs",reduction:7,weight:3.1,durability:150,maxDurability:150,slots:1},

  // ===== 装備大量追加（バックパック +21） =====
  {name:"ウエストポーチ",kind:"backpack",slotType:"backpack",capacity:20,gridCols:5,slots:2},
  {name:"折りたたみバッグ",kind:"backpack",slotType:"backpack",capacity:20,gridCols:5,slots:2},
  {name:"ショルダーバッグ",kind:"backpack",slotType:"backpack",capacity:30,gridCols:6,slots:2},
  {name:"トートバッグ",kind:"backpack",slotType:"backpack",capacity:30,gridCols:6,slots:2},
  {name:"デイパック",kind:"backpack",slotType:"backpack",capacity:30,gridCols:6,slots:2},
  {name:"レザーバッグ",kind:"backpack",slotType:"backpack",capacity:30,gridCols:6,slots:2},
  {name:"スカウトパック",kind:"backpack",slotType:"backpack",capacity:30,gridCols:6,slots:2},
  {name:"ボストンバッグ",kind:"backpack",slotType:"backpack",capacity:42,gridCols:7,slots:2},
  {name:"キャンバスリュック",kind:"backpack",slotType:"backpack",capacity:42,gridCols:7,slots:2},
  {name:"医療リュック",kind:"backpack",slotType:"backpack",capacity:42,gridCols:7,slots:2},
  {name:"ハイキングリュック",kind:"backpack",slotType:"backpack",capacity:64,gridCols:8,slots:3},
  {name:"工事用バッグ",kind:"backpack",slotType:"backpack",capacity:42,gridCols:7,slots:3},
  {name:"パトロールパック",kind:"backpack",slotType:"backpack",capacity:42,gridCols:7,slots:3},
  {name:"防水ドライバッグ",kind:"backpack",slotType:"backpack",capacity:64,gridCols:8,slots:3},
  {name:"登山リュック",kind:"backpack",slotType:"backpack",capacity:64,gridCols:8,slots:3},
  {name:"軍用リュック",kind:"backpack",slotType:"backpack",capacity:64,gridCols:8,slots:3},
  {name:"フレームリュック",kind:"backpack",slotType:"backpack",capacity:64,gridCols:8,slots:3},
  {name:"サバイバルパック",kind:"backpack",slotType:"backpack",capacity:64,gridCols:8,slots:3},
  {name:"遠征リュック",kind:"backpack",slotType:"backpack",capacity:96,gridCols:8,slots:3},
  {name:"エクスペディションパック",kind:"backpack",slotType:"backpack",capacity:96,gridCols:8,slots:3},
  {name:"タイタンパック",kind:"backpack",slotType:"backpack",capacity:96,gridCols:8,slots:3},
];

function catalogItem(name){
  const item=equipmentCatalog.find(x=>x.name===name);
  if(!item)return null;

  const result=cloneItem(item);
  ensureWeaponProgression(result);
  ensureArmorProgression(result);

  return result;
}

// 職業別レベル（S1）：定数はセーブ読み込み（下の初期化ブロック）より
// 先に初期化する必要があるため、ここで宣言する。
const JOB_IDS=[
  "melee","gunner","rogue","mage","support","alchemist","trainer","farmer","fisher","cook"
];
const defaultSave = {
  stash:[],
  animals:[],
  escapes:0,
  currency:0,
  player:{
    level:1,
    xp:0,
    classId:"melee",
    food:100,
    water:100,
    starvationSeconds:0,
    skillPoints:0,
    skills:{
      meleePower:0,
      gunPower:0,
      exploration:0,
      magic:0,
      survival:0
    }
    // jobs（職業別レベル）は defaultSave に置かない。
    // 「生セーブに jobs が無い」ことが旧セーブ移行の判定条件になるため、
    // ロード時の ensureJobs が常に新規オブジェクトを構築する。
  },
  base:{
    level:1,
    xp:0,
    clockHours:8,
    facilities:{
      storage:0,
      workshop:1,
      medical:1,
      workbench:1
    },
    garden:{
      version:3,
      buildingSchemaVersion:1,
      level:1,
      width:6,
      height:4,
      completedExpeditions:0,
      objects:[{id:"facility-storage",type:"facility",facilityKey:"storage",x:0,y:0}]
    }
  },
  research:{
    unlocked:{}
  },
  wishlist:[],
  registeredKeys:[],
  equipment:{
    weapon1:null,
    weapon2:null,
    head:null,
    chest:null,
    legs:null,
    backpack:null,
    relic:null
  },
  quickUseSlots:[null,null],
  presets:[]
};

let save;

// みき専用プロファイル (系統A裏自律プレイ): ?profile=miki のときだけ
// セーブキーを切り替える。既定は従来どおり "efr-save" (きりあ) で、
// みき側の読み書きがきりあのキーに触れることはない。
const EFR_PROFILE=(()=>{
  try{
    const v=new URLSearchParams(location.search).get("profile");
    return v==="miki"||v==="beebe"?v:"kiria";
  }catch{return "kiria";}
})();
const EFR_PROFILE_MIKI=EFR_PROFILE==="miki";
const EFR_SAVE_KEY=EFR_PROFILE==="miki"?"efr:miki:save:v1":
  EFR_PROFILE==="beebe"?"efr:beebe:save:v1":"efr-save";

try{
  const raw=JSON.parse(localStorage.getItem(EFR_SAVE_KEY) || "{}");
  const isFreshSave=Object.keys(raw).length===0;

  save=Object.assign({},defaultSave,raw);
  save.currency=Math.max(0,Math.floor(Number(raw.currency ?? defaultSave.currency)||0));
  save.player=Object.assign({},defaultSave.player,raw.player || {});
  save.player.skills=Object.assign(
    {},
    defaultSave.player.skills,
    raw.player?.skills || {}
  );
  save.player.skillPoints=Math.max(
    0,
    Number(raw.player?.skillPoints ?? 0)
  );
  save.player.level=Math.max(
    1,
    Number(save.player.level || 1)
  );
  save.player.xp=Math.max(
    0,
    Number(save.player.xp || 0)
  );

  // 職業別レベル（S1）：jobs が無い旧セーブはここで1回だけ移行する。
  // 現在職業が旧レベル・旧XP・未使用スキルポイントを継承し、
  // 旧スキル割当（player.skills）は凍結したまま存続する。
  ensureJobs(save.player);
  migrateWheelGraphV1(save.player,isFreshSave);
  migrateWheelGraphV2(save.player,isFreshSave);
  migrateWheelGraphV3(save.player,isFreshSave);
  migrateWheelGraphV4(save.player,isFreshSave);
  syncJobMirror();

  save.base=Object.assign({},defaultSave.base,raw.base || {});
  if(
    !isFreshSave &&
    !Object.prototype.hasOwnProperty.call(raw.base||{},"garden")
  ){
    save.base.garden={
      version:3,
      buildingSchemaVersion:0,
      level:1,
      width:6,
      height:4,
      completedExpeditions:0,
      objects:[{id:"facility-storage",type:"facility",facilityKey:"storage",x:0,y:0}]
    };
  }
  save.base.facilities=Object.assign(
    {},
    defaultSave.base.facilities,
    raw.base?.facilities || {}
  );
  save.research=Object.assign(
    {},
    defaultSave.research,
    raw.research || {}
  );
  save.research.unlocked=Object.assign(
    {},
    defaultSave.research.unlocked,
    raw.research?.unlocked || {}
  );
  save.wishlist=Array.isArray(raw.wishlist)
    ? raw.wishlist.filter(entry=>
        entry &&
        (entry.type==="recipe" || entry.type==="upgrade")
      )
    : [];
  // 鍵登録施設の登録済み鍵（旧・鍵保管 save.keys は廃止）。
  // 旧セーブの save.keys / protectedKeyTypes はここでは残し、
  // EFRKeyRegistry.migrateLegacyKeys が登録枠へ移す／枠外は
  // 倉庫アイテムへ戻す（鍵を失わせない）。
  save.registeredKeys=Array.isArray(raw.registeredKeys)
    ? raw.registeredKeys
        .map(x=>typeof x==="string" ? {keyType:x,usesLeft:3} : x)
        .filter(x=>x && window.EFRSpecTables.KEY_TYPES.includes(x.keyType))
        .map(x=>({keyType:x.keyType,usesLeft:Math.max(1,Math.min(3,Math.floor(Number(x.usesLeft))||3))}))
    : [];
  if(Array.isArray(raw.keys))save.keys=raw.keys;
  if(Array.isArray(raw.protectedKeyTypes)){
    save.protectedKeyTypes=raw.protectedKeyTypes;
  }
  save.equipment=Object.assign({},defaultSave.equipment,raw.equipment || {});

  // クイック使用枠の登録（消費アイテムの名前と種別だけを保持する）。
  save.quickUseSlots=[0,1].map(i=>{
    const entry=Array.isArray(raw.quickUseSlots)
      ? raw.quickUseSlots[i]
      : null;
    return entry && typeof entry.name==="string" && entry.name
      ? {name:entry.name,kind:String(entry.kind || "")}
      : null;
  });

  save.animals=Array.isArray(raw.animals)
    ? raw.animals.slice(0,20)
    : [];

  if(
    !save.animals.length &&
    raw.player?.pet &&
    typeof raw.player.pet==="object"
  ){
    save.animals=[raw.player.pet];
  }

  if(raw.equipment?.weapon && !save.equipment.weapon1){
    save.equipment.weapon1={
      name:raw.equipment.weapon.name,
      damage:raw.equipment.weapon.damage,
      range:raw.equipment.weapon.range,
      kind:"weapon",
      slots:1
    };
  }

  if(raw.equipment?.armor && !save.equipment.chest){
    save.equipment.chest={
      name:raw.equipment.armor.name,
      reduction:raw.equipment.armor.reduction,
      kind:"armor",
      slotType:"chest",
      slots:2
    };
  }

  if(!Object.prototype.hasOwnProperty.call(raw.equipment || {},"backpack")){
    if(isFreshSave){
      save.equipment.backpack=null;
    }else{
      save.equipment.backpack={
        name:"小型バックパック",
        capacity:6,
        baseCapacity:6,
        gridCols:3,
        kind:"backpack",
        slotType:"backpack",
        slots:2,
        weight:2
      };
    }
  }else if(save.equipment.backpack && !save.equipment.backpack.capacity){
    const legacyBackpackName=String(save.equipment.backpack.name||"小型バックパック");
    const legacyBackpackSpecs={
      "小型バックパック":{capacity:6,baseCapacity:6,gridCols:3,slots:2,weight:2},
      "タクティカルバックパック":{capacity:12,baseCapacity:12,gridCols:4,slots:2,weight:3.5},
      "大型バックパック":{capacity:18,baseCapacity:18,gridCols:4,slots:3,weight:5}
    };
    const legacySpec=legacyBackpackSpecs[legacyBackpackName]||legacyBackpackSpecs["小型バックパック"];
    save.equipment.backpack={
      ...save.equipment.backpack,
      name:legacyBackpackName,
      ...legacySpec,
      kind:"backpack",
      slotType:"backpack"
    };
  }

  if(save.equipment.backpack?.name==="小型バックパック"){
    save.equipment.backpack.baseCapacity=6;
  }else if(save.equipment.backpack?.name==="タクティカルバックパック"){
    save.equipment.backpack.baseCapacity=12;
  }else if(save.equipment.backpack?.name==="大型バックパック"){
    save.equipment.backpack.baseCapacity=18;
  }


  delete save.equipment.weapon;
  delete save.equipment.armor;

  // 旧セーブの文字列アイテムを構造化データへ移行
  save.stash=(save.stash || []).map(item=>{
    if(typeof item !== "string") return item;

    const known={
      "部品":{name:"部品",kind:"material",slots:1,weight:1},
      "電子部品":{name:"電子部品",kind:"material",slots:1,weight:1},
      "貴重品":{name:"貴重品",kind:"loot",slots:2,weight:1}
    };

    return known[item]
      ? {...known[item]}
      : {name:item,kind:"material",slots:1,weight:1};
  });

  // 装備プリセット（出撃準備）。無い旧セーブは空で開始する
  // （中身の検証・整形は efr_loadout.js 側が読み取り時に行う）。
  if(!Array.isArray(save.presets)){
    save.presets=[];
  }

}catch{
  save=JSON.parse(JSON.stringify(defaultSave));
}

const player = {
  x:60,
  y:270,
  r:14,
  hp:100,
  speed:185,
  loot:[],
  inside:null,
  backpackCapacity:4,
  baseBackpackCapacity:4,
  baseSpeed:185,
  baseMaxMP:100,
  baseMaxHp:100,
  food:survivalClamp(save.player?.food,100),
  water:survivalClamp(save.player?.water,100),
  starvationSeconds:Math.max(0,Math.min(600,Number(save.player?.starvationSeconds)||0)),
  facingX:1,
  facingY:0,
  maxHp:100,
  mp:100,
  maxMP:100,
  casting:false,
  foodBuff:null,
  drinkBuff:null
};

let survivalPersistTimer=0;

const exit = {
  x:WORLD_W-70,
  y:WORLD_H/2-35,
  w:35,
  h:70
};

let stagedLootSyncReady=false;
function persist(){
  // 職業切替など jobs 側の変化を、保存前に旧フィールドのミラーへ同期する。
  syncJobMirror();
  // 出撃準備中の持込品はセーブ側にも控えておき、リロードで消えないようにする。
  // 探索開始後（raidActive）は控えを更新しない＝途中で閉じたらロスト。
  // 起動直後の移行処理など、復元より前の persist で控えを潰さないよう
  // stagedLootSyncReady が立つまでは控えに触らない。
  if(stagedLootSyncReady&&!save.raidActive){
    save.stagedLoot=Array.isArray(player.loot)
      ? player.loot.map(item=>cloneItem(item))
      : [];
  }
  localStorage.setItem(EFR_SAVE_KEY,JSON.stringify(save));
}

/* =========================================================
   レイド途中再開スナップショット
   ワールドは Seed から決定的に再生成できるため、保存するのは
   動的な状態だけ：プレイヤー、敵、コンテナ、地面アイテム、
   木・扉の変化、各モジュール（ミッション／ペット／汚染）の進行。
   保存の失敗がゲーム本体を止めないよう、捕捉は常に握りつぶす。
   ========================================================= */
const RAID_SNAPSHOT_VERSION=2;
let raidSnapshotTimer=0;

// 昼夜は統一グローバル時計（EFRGarden.clockHours）から決まる。
// raidElapsed は超過ダメージ判定だけのレイド内経過（実秒）。
let raidElapsed=0;
let raidClockAccum=0;
let exitChannelSeconds=0;
let exitAmbushRolled=false;
let raidOverweight=false;;
let raidPhaseKey="day";
let raidClockText="";
function currentDayStateId(){
  return window.EFRGarden?.dayState?.(0)?.id||"calm";
}

// Raid soft limit (Kiria, 2026-11-26): past 30 minutes in one raid the
// player takes 0.5% of max HP every 10 seconds. Not a hard cutoff —
// staying longer stays possible, it just costs health and supplies.
const RAID_LIMIT_SECONDS=30*60;
const RAID_OVERTIME_TICK_SECONDS=10;
const RAID_OVERTIME_DAMAGE_RATE=0.005;
let raidOvertimeTimer=0;
let raidOvertimeAnnounced=false;

// 日の出・日の入り（ゲーム時刻）。通常 05:00-21:00 が昼、
// 「夜が長い日」は 08:00-19:00。夕・夜明けは各1時間で明暗が移る。
function raidSunTimes(){
  return currentDayStateId()==="longnight"
    ? {sunrise:8,sunset:19}
    : {sunrise:5,sunset:21};
}

function raidTimeOfDay(){
  const tod=window.EFRGarden?.timeOfDay?.();
  return Number.isFinite(tod)?tod:8;
}

function raidDarkness(){
  const {sunrise,sunset}=raidSunTimes();
  const tod=raidTimeOfDay();
  if(tod>=sunrise&&tod<sunset-1)return 0;
  if(tod>=sunset-1&&tod<sunset)return tod-(sunset-1);
  if(tod>=sunrise-1&&tod<sunrise)return sunrise-tod;
  return 1;
}

function raidIsNight(){
  const {sunrise,sunset}=raidSunTimes();
  const tod=raidTimeOfDay();
  return tod>=sunset||tod<sunrise;
}

function raidPhaseInfo(){
  const {sunrise,sunset}=raidSunTimes();
  const tod=raidTimeOfDay();
  // remain は実秒換算（ゲーム1時間=実75秒）。
  const remainRealSeconds=hours=>Math.max(0,hours)*3600/
    (window.EFRGarden?.gameSecondsPerRealSecond||48);
  if(tod>=sunrise&&tod<sunset-1){
    return {key:"day",label:"昼",remain:remainRealSeconds(sunset-1-tod)};
  }
  if(tod>=sunset-1&&tod<sunset){
    return {key:"dusk",label:"夕",remain:remainRealSeconds(sunset-tod)};
  }
  if(tod>=sunrise-1&&tod<sunrise){
    return {key:"dawn",label:"夜明け",remain:remainRealSeconds(sunrise-tod)};
  }
  const untilDawn=tod>=sunset
    ? 24-tod+(sunrise-1)
    : (sunrise-1)-tod;
  return {key:"night",label:"夜",remain:remainRealSeconds(untilDawn)};
}

function headArmorEffectActive(){
  const head=save.equipment?.head;
  if(!head)return false;
  // 防具は耐久0%で効果なし（ヘッドライト・夜視も含む）。
  if(window.EFRDurability?.armorEffectMultiplier){
    return window.EFRDurability.armorEffectMultiplier(head)>0;
  }
  return !(Number(head.maxDurability||0)>0 &&
    Number(head.durability??head.maxDurability)<=0);
}

function playerHasHeadlamp(){
  return headArmorEffectActive() &&
    save.equipment?.head?.headlamp===true;
}

function playerHasNightVision(){
  return (headArmorEffectActive() &&
    save.equipment?.head?.nightVision===true) ||
    player.foodBuff?.nightVision===true ||
    player.drinkBuff?.nightVision===true;
}

function playerHasLantern(){
  return player.loot.some(
    entry=>entry?.lantern===true&&entry.lit===true
  );
}

function updateRaidClockHud(){
  if(!raidClockEl)return;
  const phase=raidPhaseInfo();
  const clock=window.EFRGarden?.clockLabel?.()||"";
  const text=raidElapsed>=RAID_LIMIT_SECONDS
    ? clock+" "+phase.label+" 超過"+Math.max(1,Math.ceil((raidElapsed-RAID_LIMIT_SECONDS)/60))+"分"
    : clock+" "+phase.label;
  if(text!==raidClockText){
    raidClockText=text;
    raidClockEl.textContent=text;
  }
}

// In-game confirmation dialog. window.confirm shows browser chrome (a
// generic "<host> の内容" title) that clashes with the game, so all
// destructive-action confirmations go through this modal instead.
// Resolves true (OK) / false (cancel, backdrop, or missing modal ->
// falls back to window.confirm).
let efrConfirmResolve=null;
function efrConfirmSettle(value){
  const modal=document.getElementById("efrConfirmModal");
  if(modal){
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden","true");
  }
  const resolve=efrConfirmResolve;
  efrConfirmResolve=null;
  if(resolve)resolve(value);
}
window.EFRConfirm=function(title,message,okLabel){
  const modal=document.getElementById("efrConfirmModal");
  if(!modal)return Promise.resolve(window.confirm(message));
  if(efrConfirmResolve)efrConfirmSettle(false);
  document.getElementById("efrConfirmTitle").textContent=title;
  document.getElementById("efrConfirmMessage").textContent=message;
  document.getElementById("efrConfirmOk").textContent=okLabel||"OK";
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden","false");
  return new Promise((resolve)=>{ efrConfirmResolve=resolve; });
};
document.getElementById("efrConfirmOk")?.addEventListener("click",()=>efrConfirmSettle(true));
document.getElementById("efrConfirmCancel")?.addEventListener("click",()=>efrConfirmSettle(false));
document.querySelector("#efrConfirmModal .efrConfirmBackdrop")?.addEventListener("click",()=>efrConfirmSettle(false));

function cloneForSnapshot(value,seen=new WeakSet()){
  if(value===null||typeof value!=="object")return value;
  // 循環している参照だけを null にする。同じオブジェクトへの
  // 非循環の再参照は、経路ベースの判定で通常どおりコピーする。
  if(seen.has(value))return null;
  seen.add(value);
  let out;
  if(Array.isArray(value)){
    out=value.map(entry=>cloneForSnapshot(entry,seen));
  }else{
    out={};
    for(const key of Object.keys(value)){
      if(typeof value[key]==="function")continue;
      out[key]=cloneForSnapshot(value[key],seen);
    }
  }
  seen.delete(value);
  return out;
}

function captureRaidSnapshot(){
  if(!running||!save.raidActive||!world)return;
  try{
    save.raidSnapshot={
      v:RAID_SNAPSHOT_VERSION,
      at:Date.now(),
      seed:world.seed,
      raidElapsed,
      clockHours:window.EFRGarden?.clockHours?.()??null,
      player:{
        x:player.x,
        y:player.y,
        hp:player.hp,
        mp:player.mp,
        food:player.food,
        water:player.water,
        starvationSeconds:player.starvationSeconds,
        facingX:player.facingX,
        facingY:player.facingY,
        loot:cloneForSnapshot(player.loot),
        insideId:player.inside?player.inside.id:null,
        activeWeaponSlot,
        attackUpTimer:player.attackUpTimer,
        attackUpMultiplier:player.attackUpMultiplier,
        speedUpTimer:player.speedUpTimer,
        speedUpMultiplier:player.speedUpMultiplier,
        defenseUpTimer:player.defenseUpTimer,
        defenseUpReduction:player.defenseUpReduction,
        slowTimer:player.slowTimer,
        slowMultiplier:player.slowMultiplier,
        freezeTimer:player.freezeTimer,
        burnTimer:player.burnTimer,
        burnDamage:player.burnDamage,
        burnTick:player.burnTick,
        poisonTimer:player.poisonTimer,
        poisonDamage:player.poisonDamage,
        poisonTick:player.poisonTick,
        blindTimer:player.blindTimer,
        defenseDownTimer:player.defenseDownTimer,
        defenseDownReduction:player.defenseDownReduction,
        regenTimer:player.regenTimer,
        regenAmount:player.regenAmount,
        regenTick:player.regenTick,
        barrierHp:player.barrierHp,
        foodBuff:cloneForSnapshot(player.foodBuff),
        drinkBuff:cloneForSnapshot(player.drinkBuff),
        petStealthTimer:player.petStealthTimer,
        petScentTimer:player.petScentTimer,
        petFastInspectTimer:player.petFastInspectTimer,
        petSurvivalTimer:player.petSurvivalTimer,
        petSurvivalGuardUsed:player.petSurvivalGuardUsed
      },
      // alertSource は敵オブジェクトへの参照（自分自身の場合もある）で
      // 循環するため、保存時は切り離す。警戒の伝播は再開後に再形成される。
      enemies:cloneForSnapshot(enemies).map(enemy=>{
        if(enemy&&typeof enemy==="object")enemy.alertSource=null;
        return enemy;
      }),
      containers:cloneForSnapshot(containers),
      items:cloneForSnapshot(items),
      treesCut:(world.trees||[])
        .filter(tree=>tree.cut)
        .map(tree=>tree.id),
      wildPlantsGathered:(world.wildPlants||[])
        .filter(plant=>plant.gathered)
        .map(plant=>plant.id),
      doorsUnlocked:(world.buildings||[])
        .filter(building=>building.door?.unlocked)
        .map(building=>building.id),
      doorsOpen:(world.buildings||[])
        .filter(building=>building.door?.open)
        .map(building=>building.id),
      missions:window.EFRMissions?.snapshotRaidState?.()||null,
      pet:window.EFRPet?.snapshotRaidState?.()||null,
      companionMiki:window.EFRCompanionMiki?.snapshotRaidState?.()||null,
      contamination:window.EFRContamination?.snapshotFlags?.()||null,
      events:window.EFREvents?.snapshotRaidState?.()||null,
      traps:cloneForSnapshot(activeTraps),
      barricades:cloneForSnapshot(activeBarricades)
    };
    persist();
  }catch(error){
    // スナップショット失敗で探索を止めない。
  }
}

function applyRaidSnapshot(snap){
  const p=snap.player||{};

  player.x=Number(p.x)||player.x;
  player.y=Number(p.y)||player.y;
  player.hp=Number(p.hp)||player.hp;
  player.mp=Number(p.mp)||0;
  player.food=Number(p.food)||0;
  player.water=Number(p.water)||0;
  player.starvationSeconds=Number(p.starvationSeconds)||0;
  player.facingX=Number(p.facingX)||1;
  player.facingY=Number(p.facingY)||0;
  player.loot=Array.isArray(p.loot)
    ? p.loot.map(item=>cloneItem(item))
    : [];
  player.inside=p.insideId!=null
    ? (world.buildings||[]).find(building=>building.id===p.insideId)||null
    : null;
  if(p.activeWeaponSlot===1||p.activeWeaponSlot===2){
    activeWeaponSlot=p.activeWeaponSlot;
  }
  for(const key of [
    "attackUpTimer","attackUpMultiplier",
    "speedUpTimer","speedUpMultiplier",
    "defenseUpTimer","defenseUpReduction",
    "slowTimer","slowMultiplier",
    "freezeTimer","burnTimer","burnDamage","burnTick",
    "poisonTimer","poisonDamage","poisonTick","blindTimer",
    "defenseDownTimer","defenseDownReduction",
    "regenTimer","regenAmount","regenTick","barrierHp",
    "petStealthTimer","petScentTimer","petFastInspectTimer",
    "petSurvivalTimer","petSurvivalGuardUsed"
  ]){
    if(p[key]!==undefined)player[key]=p[key];
  }
  player.foodBuff=p.foodBuff||null;
  player.drinkBuff=p.drinkBuff||null;
  renderConsumableBuffHud();

  if(Array.isArray(snap.enemies))enemies=snap.enemies;
  if(Array.isArray(snap.containers))containers=snap.containers;
  if(Array.isArray(snap.items))items=snap.items;

  for(const tree of world.trees||[]){
    tree.cut=(snap.treesCut||[]).includes(tree.id);
  }
  for(const plant of world.wildPlants||[]){
    plant.gathered=(snap.wildPlantsGathered||[]).includes(plant.id);
  }
  for(const building of world.buildings||[]){
    if(building.door&&(snap.doorsUnlocked||[]).includes(building.id)){
      building.door.unlocked=true;
    }
    if(building.door&&(snap.doorsOpen||[]).includes(building.id)){
      building.door.open=true;
    }
  }
  if((snap.doorsUnlocked||[]).length){
    world.navigationVersion=(Number(world.navigationVersion)||0)+1;
    world.navigationGrid=buildEnemyNavigationGrid();
  }

  window.EFRPet?.restoreRaidState?.(snap.pet);
  window.EFRCompanionMiki?.restoreRaidState?.(snap.companionMiki);
  window.EFRContamination?.restoreFlags?.(snap.contamination);
  activeTraps.length=0;
  if(Array.isArray(snap.traps))activeTraps.push(...snap.traps);
  activeBarricades.length=0;
  if(Array.isArray(snap.barricades)&&snap.barricades.length){
    activeBarricades.push(...snap.barricades);
    world.navigationVersion=(Number(world.navigationVersion)||0)+1;
    world.navigationGrid=buildEnemyNavigationGrid();
  }

  openContainer=null;
  openLoot=[];
  interactionTarget=null;

  updateCamera();
  refreshBackpackCapacity();
  renderInventory();

}

function showResumeDialog(snap){
  const overlay=document.createElement("div");
  overlay.className="efrResumeOverlay";

  const when=new Date(Number(snap.at)||Date.now());
  const whenText=when.toLocaleString("ja-JP",{
    month:"numeric",
    day:"numeric",
    hour:"2-digit",
    minute:"2-digit"
  });

  overlay.innerHTML=
    '<div class="efrResumeWindow" role="dialog" aria-modal="true" aria-label="探索の再開確認">' +
      "<h2>探索の途中データがあります</h2>" +
      "<p>" + whenText + " 時点の状態から再開できます。" +
      "破棄すると、その探索の持込品は失われます。</p>" +
      '<div class="efrResumeActions">' +
        '<button type="button" class="efrResumeDiscard">破棄する</button>' +
        '<button type="button" class="efrResumeGo">再開する</button>' +
      "</div>" +
    "</div>";

  document.body.appendChild(overlay);

  overlay
    .querySelector(".efrResumeGo")
    .addEventListener("click",()=>{
      overlay.remove();
      start(snap);
    });

  overlay
    .querySelector(".efrResumeDiscard")
    .addEventListener("click",()=>{
      overlay.remove();
      save.raidActive=false;
      save.raidSnapshot=null;
      save.stagedLoot=[];
      player.loot=[];
      persist();
      statusEl.textContent="探索が中断され、持込品を失いました";
    });
}

function syncSurvivalSave(){
  if(!save.player)return;
  save.player.food=survivalClamp(player.food);
  save.player.water=survivalClamp(player.water);
  save.player.starvationSeconds=Math.max(
    0,
    Math.min(STARVATION_MAX_HP_SECONDS,Number(player.starvationSeconds)||0)
  );
}

function applySurvivalMaxHp(){
  const relicHpBonus=Number(
    window.EFRRelic?.equippedEffects?.().maxHpBonus||0);
  const baseMaxHp=Math.max(1,Number(player.baseMaxHp||100))+relicHpBonus;
  const starvation=Math.max(
    0,
    Math.min(
      1,
      Number(player.starvationSeconds||0)/STARVATION_MAX_HP_SECONDS
    )
  );
  player.maxHp=baseMaxHp*(1-.75*starvation);
  if(player.hp>player.maxHp)player.hp=player.maxHp;
}

function updateSurvival(dt){
  if(!running)return;
  const elapsed=Math.max(0,Number(dt)||0);
  if(elapsed<=0)return;

  player.food=survivalClamp(
    player.food-SURVIVAL_MAX*elapsed/FOOD_DEPLETION_SECONDS
  );
  player.water=survivalClamp(
    player.water-SURVIVAL_MAX*elapsed/WATER_DEPLETION_SECONDS
  );

  if(player.food<=0){
    player.starvationSeconds=Math.min(
      STARVATION_MAX_HP_SECONDS,
      Math.max(0,Number(player.starvationSeconds)||0)+elapsed
    );
  }else{
    player.starvationSeconds=Math.max(
      0,
      (Number(player.starvationSeconds)||0)-elapsed*2
    );
  }

  applySurvivalMaxHp();

  // 防具オプション（再生）: HP自然回復
  const optRegen=
    (window.EFREquipmentOptions?.statBonuses?.().hpRegenPerSec || 0)+
    Number(window.EFRRelic?.equippedEffects?.().hpRegenPerSec||0);
  if(optRegen>0 && player.hp>0 && player.hp<player.maxHp){
    player.hp=Math.min(player.maxHp,player.hp+optRegen*elapsed);
  }

  syncSurvivalSave();

  survivalPersistTimer+=elapsed;
  if(survivalPersistTimer>=SURVIVAL_PERSIST_INTERVAL){
    survivalPersistTimer=0;
    persist();
  }
}


function buildConsumableBuff(raw, fallbackName) {
  if (!raw || typeof raw !== "object") return null;

  const duration = Math.max(1, Math.min(600, Number(raw.duration) || 90));
  const rawDamage = Number(raw.damageMultiplier);
  const rawReduction = Number(raw.damageReduction);
  const rawSpeed = Number(raw.speedMultiplier);

  const damageMultiplier = Math.max(
    1, Math.min(1.5, Number.isFinite(rawDamage) ? rawDamage : 1)
  );
  const damageReduction = Math.max(
    0, Math.min(.35, Number.isFinite(rawReduction) ? rawReduction : 0)
  );
  const speedMultiplier = Math.max(
    .5, Math.min(1.5, Number.isFinite(rawSpeed) ? rawSpeed : 1)
  );

  const nightVision = raw.nightVision === true;
  const contaminationResistance = Math.max(
    0, Math.min(.9, Number(raw.contaminationResistance) || 0)
  );
  const weightCapacityBonus = Math.max(
    0, Math.min(30, Number(raw.weightCapacityBonus) || 0)
  );

  if (damageMultiplier <= 1 && damageReduction <= 0 && speedMultiplier <= 1 &&
      !nightVision && contaminationResistance <= 0 && weightCapacityBonus <= 0) {
    return null;
  }

  return {
    name: String(raw.name || fallbackName || "一時効果"),
    duration,
    remaining: duration,
    damageMultiplier,
    damageReduction,
    speedMultiplier,
    nightVision,
    contaminationResistance,
    weightCapacityBonus
  };
}

// 消費バフの持続補正: 錬金術師の核（×1.5）にホイールの持続系を加算する
function applyConsumableBuffBonuses(buff){
  if(!buff)return;
  const wheelFx=jobWheelEffects();
  let mult=save.player?.classId==="alchemist"?1.5:1;
  mult+=wheelFx.buffDurationAdd||0;
  if(Number(buff.speedMultiplier||0)>1)mult+=wheelFx.moveBuffDurationAdd||0;
  if(mult!==1){
    buff.duration=Math.round(buff.duration*mult);
    buff.remaining=buff.duration;
  }
}

function consumableSpeedMultiplier() {
  const food = Math.max(.5, Math.min(
    1.5, Number(player.foodBuff?.speedMultiplier) || 1
  ));
  const drink = Math.max(.5, Math.min(
    1.5, Number(player.drinkBuff?.speedMultiplier) || 1
  ));
  return Math.max(.5, Math.min(2, food * drink));
}

function renderConsumableBuffHud() {
  if (foodBuffEl) {
    const buff = player.foodBuff;
    foodBuffEl.textContent = buff
      ? `${buff.name} ${Math.ceil(buff.remaining)}秒`
      : "なし";
    const row = foodBuffEl.closest(".hudBuff");
    if (row) row.hidden = !buff || !(Number(buff.remaining) > 0);
  }
  if (drinkBuffEl) {
    const buff = player.drinkBuff;
    drinkBuffEl.textContent = buff
      ? `${buff.name} ${Math.ceil(buff.remaining)}秒`
      : "なし";
    const row = drinkBuffEl.closest(".hudBuff");
    if (row) row.hidden = !buff || !(Number(buff.remaining) > 0);
  }
}

function updateConsumableBuffs(dt) {
  const elapsed = Math.max(0, Number(dt) || 0);

  for (const slot of ["foodBuff", "drinkBuff"]) {
    const buff = player[slot];
    if (!buff) continue;

    buff.remaining = Math.max(0, Number(buff.remaining || 0) - elapsed);
    if (buff.remaining <= 0) {
      player[slot] = null;
      logMessage((buff.name || "一時効果") + "の効果が切れました");
    }
  }

  renderConsumableBuffHud();
}

// 出現位置は出撃ごとに generateWorld() で Seed 乱数から決め直すため固定値
// ではない。ここはセーブリセット時（出撃前）の既定位置。
let RAID_START_POSITION={
  x:60,
  y:270
};

function resetSaveData(){
  const fresh=JSON.parse(JSON.stringify(defaultSave));

  fresh.equipment.backpack=null;

  Object.keys(save).forEach(key=>{
    delete save[key];
  });

  Object.assign(save,fresh);
  if(save.player)save.player.wheelGraphVersion=4;

  running=false;
  lastTime=0;
  attackTimer=0;
  attackFlash=0;
  player.swing=null;
  noiseStepTimer=0;
  noiseEvents.length=0;
  activeWeaponSlot=1;
  resetPairState();

  player.x=RAID_START_POSITION.x;
  player.y=RAID_START_POSITION.y;
  player.hp=100;
  player.food=100;
  player.water=100;
  player.starvationSeconds=0;
  survivalPersistTimer=0;
  player.speed=185;
  player.loot=[];
  player.inside=null;
  player.backpackCapacity=4;
  player.baseBackpackCapacity=4;
  player.baseSpeed=185;
  player.baseMaxMP=100;
  player.baseMaxHp=100;
  player.facingX=1;
  player.facingY=0;
  player.maxHp=100;
  player.mp=100;
  player.maxMP=100;
  player.casting=false;

  enemies=[];
  items=[];
  containers=[];
  openContainer=null;
  openLoot=[];
  interactionTarget=null;

  persist();
  refreshBackpackCapacity();

  basePanel.classList.remove("hidden");
  raidPanel.classList.add("hidden");
  resultPanel.classList.add("hidden");
  inventoryPanel.classList.add("hidden");
  statusEl.textContent="拠点";

  renderBase();
  window.EFRHub?.render?.();
  window.EFRLoadout?.render?.();
  renderInventory();
}

function removeLegacySaveData(){
  let removed=0;

  if(save.equipment){
    for(const key of ["weapon","armor"]){
      if(Object.prototype.hasOwnProperty.call(save.equipment,key)){
        delete save.equipment[key];
        removed++;
      }
    }
  }

  const cleanItem=item=>{
    if(!item || typeof item!=="object")return;

    if(Object.prototype.hasOwnProperty.call(item,"upgradeLevel")){
      delete item.upgradeLevel;
      removed++;
    }

    if(Object.prototype.hasOwnProperty.call(item,"_efrBaseStats")){
      delete item._efrBaseStats;
      removed++;
    }
  };

  for(const item of Object.values(save.equipment||{})){
    cleanItem(item);
  }

  for(const item of save.stash||[]){
    cleanItem(item);
  }

  if(removed>0){
    persist();
  }

  return removed;
}


const WEAPON_LEVEL_MAX=10;
const WEAPON_RARITY_MAX=5;
const ARMOR_LEVEL_MAX=10;
const ARMOR_RARITY_MAX=5;

const WEAPON_RARITIES=[
  "コモン",
  "アンコモン",
  "レア",
  "エピック",
  "レジェンダリー"
];

const ARMOR_RARITIES=[
  "コモン",
  "アンコモン",
  "レア",
  "エピック",
  "レジェンダリー"
];

const WEAPON_RARITY_MULTIPLIERS=[
  1,
  1.08,
  1.18,
  1.30,
  1.45
];

function isWeaponItem(item){
  return item?.kind==="weapon" || item?.kind==="firearm";
}

function ensureWeaponProgression(item){
  if(!isWeaponItem(item))return item;

  const oldUpgrade=Math.max(
    0,
    Number(item.upgradeLevel||0)
  );

  const level=Number(item.weaponLevel);
  const rarity=Number(item.rarity);

  item.weaponLevel=Math.min(
    WEAPON_LEVEL_MAX,
    Math.max(
      1,
      Number.isFinite(level)
        ? level
        : 1+oldUpgrade
    )
  );

  item.rarity=Math.min(
    WEAPON_RARITY_MAX,
    Math.max(
      1,
      Number.isFinite(rarity)
        ? rarity
        : 1
    )
  );

  if(item.baseDamage==null){
    const oldBase=
      Number(item._efrBaseStats?.damage||0);

    const currentDamage=
      Number(item.damage||0);

    item.baseDamage=Math.max(
      1,
      oldBase ||
      (
        oldUpgrade>0
          ? currentDamage/Math.pow(1.08,oldUpgrade)
          : currentDamage
      )
    );
  }

  delete item.upgradeLevel;

  return item;
}

function weaponRarityName(rarity){
  const index=Math.min(
    WEAPON_RARITY_MAX-1,
    Math.max(0,Number(rarity||1)-1)
  );

  return WEAPON_RARITIES[index];
}

function weaponLevelMultiplier(level){
  const lv=Math.min(
    WEAPON_LEVEL_MAX,
    Math.max(1,Number(level||1))
  );

  return 1+(lv-1)*0.05;
}

function weaponRarityMultiplier(rarity){
  const index=Math.min(
    WEAPON_RARITY_MAX-1,
    Math.max(0,Number(rarity||1)-1)
  );

  return WEAPON_RARITY_MULTIPLIERS[index];
}

function weaponProgressionDamage(item,baseDamage){
  ensureWeaponProgression(item);

  const base=Math.max(
    1,
    Number(baseDamage ?? item.baseDamage ?? item.damage ?? 1)
  );

  return Math.max(
    1,
    Math.round(
      base*
      weaponLevelMultiplier(item.weaponLevel)*
      weaponRarityMultiplier(item.rarity)
    )
  );
}

function isArmorItem(item){
  return item?.kind==="armor";
}

function isBackpackItem(item){
  return item?.kind==="backpack";
}

/* バッグ未装備時の携行グリッド（ポケット）の列数。3列×3行=9マス（v4）。 */
const EFR_POCKET_GRID_COLUMNS=3;

/* バッグの基本容量からグリッド列数を決める帯。
 * アイテム定義の gridCols が正本で、これは gridCols を持たない
 * バッグ（旧セーブ等）への補完と、定義側の割当ての物差し。 */
function backpackGridColumnsForCapacity(baseCapacity){
  const base=Math.max(0,Number(baseCapacity)||0);
  if(base<=0)return EFR_POCKET_GRID_COLUMNS;
  if(base<=10)return 3;
  if(base<=18)return 4;
  if(base<=28)return 5;
  return 6;
}

function ensureBackpackProgression(item){
  if(!isBackpackItem(item))return item;

  const rarity=Number(item.rarity);

  item.rarity=Math.min(
    5,
    Math.max(
      1,
      Number.isFinite(rarity)
        ? rarity
        : 1
    )
  );

  if(item.baseCapacity==null){
    item.baseCapacity=Math.max(
      0,
      Number(item.capacity||0)
    );
  }

  const gridCols=Number(item.gridCols);
  if(
    !Number.isInteger(gridCols) ||
    gridCols<1 ||
    gridCols>8
  ){
    item.gridCols=
      backpackGridColumnsForCapacity(item.baseCapacity);
  }

  return item;
}

function backpackRarityName(rarity){
  const index=Math.min(
    4,
    Math.max(0,Number(rarity||1)-1)
  );

  return WEAPON_RARITIES[index];
}

function backpackRarityMultiplier(rarity){
  const index=Math.min(
    4,
    Math.max(0,Number(rarity||1)-1)
  );

  return WEAPON_RARITY_MULTIPLIERS[index];
}

function backpackProgressionCapacity(item){
  ensureBackpackProgression(item);

  const base=Math.max(
    0,
    Number(item.baseCapacity ?? item.capacity ?? 0)
  );

  // マスク登録済みのバッグは形状テーブルが正本（従来式から±1以内）。
  const maskData=backpackMaskData(item);
  if(maskData&&base>0){
    const rarity=Math.min(
      5,
      Math.max(1,Math.floor(Number(item.rarity)||1))
    );
    // 1x1化に合わせ一回り減らす（20→12, 30→18, 42→25, 64→38, 96→58）
    return Math.max(1,Math.round(maskData.caps[rarity-1]*0.6));
  }

  return Math.max(
    0,
    Math.round(
      base*0.6*
      backpackRarityMultiplier(item.rarity)
    )
  );
}

function applyBackpackProgression(item){
  if(!isBackpackItem(item))return item;

  ensureBackpackProgression(item);

  item.capacity=backpackProgressionCapacity(item);

  return item;
}

// 防具の防護レベル（タルコフのクラス／デルタフォースのレベルに相当、1〜6）。
// 素材・名前で決め、名前から読めないものは基礎軽減値で補完する。
// 旧セーブの防具も ensureArmorProgression 経由でこの値が付く。
function armorProtectionLevelFor(item){
  const name=String(item?.name||"");
  const base=Math.max(0,Number(item?.baseReduction ?? item?.reduction ?? 0));
  // 頭防具の帯（2026-12-20防具調整）: 帯4（フルフェイス/重装）は
  // 防護4、帯5（アサルト）は防護5。軽減値の帯だけだと頭は防護3が
  // 天井になっていた。夜視ゴーグル等の帯4非防護品は上げない。
  if(/アサルトヘルメット/.test(name))return 5;
  if(/フルフェイスヘルメット|重装ヘルメット/.test(name))return 4;
  if(/チタン/.test(name))return 6;
  if(/突撃アーマー/.test(name))return 6;
  if(/セラミック/.test(name))return 5;
  if(/重装アーマー|爆発物処理|工兵/.test(name))return 5;
  if(/カーボン|プレート|戦闘アーマー/.test(name))return 4;
  if(/ケブラー|防弾/.test(name))return 3;
  if(/防刃|チェーン|チェーンメイル|チェーンレギンス/.test(name))return 2;
  if(base>=11)return 5;
  if(base>=9)return 4;
  if(base>=6)return 3;
  if(base>=5)return 2;
  return 1;
}

function ensureArmorProgression(item){
  if(!isArmorItem(item))return item;

  const oldUpgrade=Math.max(
    0,
    Number(item.upgradeLevel||0)
  );

  const level=Number(item.armorLevel);
  const rarity=Number(item.rarity);

  item.armorLevel=Math.min(
    ARMOR_LEVEL_MAX,
    Math.max(
      1,
      Number.isFinite(level)
        ? level
        : 1+oldUpgrade
    )
  );

  item.rarity=Math.min(
    ARMOR_RARITY_MAX,
    Math.max(
      1,
      Number.isFinite(rarity)
        ? rarity
        : 1
    )
  );

  if(item.baseReduction==null){
    const oldBase=Number(item._efrBaseStats?.reduction||0);
    const current=Number(item.reduction||0);

    item.baseReduction=Math.max(
      0,
      oldBase ||
      (
        oldUpgrade>0
          ? current/Math.pow(1.05,oldUpgrade)
          : current
      )
    );
  }

  // 防護レベルは名前・基礎軽減から導出する値なので、既存セーブの
  // 旧値（頭防護3の天井など）も導出値まで引き上げる。下げることは
  // しない（手で付けた高い値を壊さない）。
  item.protectionLevel=Math.max(
    Number.isFinite(Number(item.protectionLevel))
      ? Math.floor(Number(item.protectionLevel)) : 0,
    armorProtectionLevelFor(item)
  );

  delete item.upgradeLevel;

  return item;
}

const BACKPACK_BASE_CAPACITY_BY_NAME=Object.freeze({
  "小型バックパック":20,
  "タクティカルバックパック":30,
  "大型バックパック":42
});

/* バッグ形状（マスク）正本データ v4（2026-12-09、全体スケール再編）。
 * 提案書 efr_grid_scale_proposal §5 のティア寸法に合わせ、全バッグを
 * 「使えるマスはきれいな矩形」で再生成した。mask: ★1 の矩形（全行フル）。
 * growth: ★1→★5 で増える行のマス（行内は中央から外側への順）。
 * caps: レア度1..5 のマス数 = cols × 行数（r1/r5 は提案書の端点、
 * 中間レア度は行数を等間隔に補間）。列数上限は従来どおり 8。
 * ポケット（バッグなし）は 3×3=9 マス。 */
const BACKPACK_GRID_MASKS={
  "小型バックパック":{cols:5,caps:[20,20,25,25,25],mask:["11111","11111","11111","11111"],growth:[[2,4],[1,4],[3,4],[0,4],[4,4]]},
  "ウエストポーチ":{cols:5,caps:[20,20,25,25,25],mask:["11111","11111","11111","11111"],growth:[[2,4],[1,4],[3,4],[0,4],[4,4]]},
  "折りたたみバッグ":{cols:5,caps:[20,20,25,25,25],mask:["11111","11111","11111","11111"],growth:[[2,4],[1,4],[3,4],[0,4],[4,4]]},
  "ショルダーバッグ":{cols:6,caps:[30,30,36,36,36],mask:["111111","111111","111111","111111","111111"],growth:[[2,5],[3,5],[1,5],[4,5],[0,5],[5,5]]},
  "トートバッグ":{cols:6,caps:[30,30,36,36,36],mask:["111111","111111","111111","111111","111111"],growth:[[2,5],[3,5],[1,5],[4,5],[0,5],[5,5]]},
  "タクティカルバックパック":{cols:6,caps:[30,30,36,36,36],mask:["111111","111111","111111","111111","111111"],growth:[[2,5],[3,5],[1,5],[4,5],[0,5],[5,5]]},
  "デイパック":{cols:6,caps:[30,30,36,36,36],mask:["111111","111111","111111","111111","111111"],growth:[[2,5],[3,5],[1,5],[4,5],[0,5],[5,5]]},
  "レザーバッグ":{cols:6,caps:[30,30,36,36,36],mask:["111111","111111","111111","111111","111111"],growth:[[2,5],[3,5],[1,5],[4,5],[0,5],[5,5]]},
  "スカウトパック":{cols:6,caps:[30,30,36,36,36],mask:["111111","111111","111111","111111","111111"],growth:[[2,5],[3,5],[1,5],[4,5],[0,5],[5,5]]},
  "キャンバスリュック":{cols:7,caps:[42,42,49,49,49],mask:["1111111","1111111","1111111","1111111","1111111","1111111"],growth:[[3,6],[2,6],[4,6],[1,6],[5,6],[0,6],[6,6]]},
  "ボストンバッグ":{cols:7,caps:[42,42,49,49,49],mask:["1111111","1111111","1111111","1111111","1111111","1111111"],growth:[[3,6],[2,6],[4,6],[1,6],[5,6],[0,6],[6,6]]},
  "大型バックパック":{cols:7,caps:[42,42,49,49,49],mask:["1111111","1111111","1111111","1111111","1111111","1111111"],growth:[[3,6],[2,6],[4,6],[1,6],[5,6],[0,6],[6,6]]},
  "医療リュック":{cols:7,caps:[42,42,49,49,49],mask:["1111111","1111111","1111111","1111111","1111111","1111111"],growth:[[3,6],[2,6],[4,6],[1,6],[5,6],[0,6],[6,6]]},
  "パトロールパック":{cols:7,caps:[42,42,49,49,49],mask:["1111111","1111111","1111111","1111111","1111111","1111111"],growth:[[3,6],[2,6],[4,6],[1,6],[5,6],[0,6],[6,6]]},
  "工事用バッグ":{cols:7,caps:[42,42,49,49,49],mask:["1111111","1111111","1111111","1111111","1111111","1111111"],growth:[[3,6],[2,6],[4,6],[1,6],[5,6],[0,6],[6,6]]},
  "ハイキングリュック":{cols:8,caps:[64,72,72,80,80],mask:["11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111"],growth:[[3,8],[4,8],[2,8],[5,8],[1,8],[6,8],[0,8],[7,8],[3,9],[4,9],[2,9],[5,9],[1,9],[6,9],[0,9],[7,9]]},
  "防水ドライバッグ":{cols:8,caps:[64,72,72,80,80],mask:["11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111"],growth:[[3,8],[4,8],[2,8],[5,8],[1,8],[6,8],[0,8],[7,8],[3,9],[4,9],[2,9],[5,9],[1,9],[6,9],[0,9],[7,9]]},
  "登山リュック":{cols:8,caps:[64,72,72,80,80],mask:["11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111"],growth:[[3,8],[4,8],[2,8],[5,8],[1,8],[6,8],[0,8],[7,8],[3,9],[4,9],[2,9],[5,9],[1,9],[6,9],[0,9],[7,9]]},
  "軍用リュック":{cols:8,caps:[64,72,72,80,80],mask:["11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111"],growth:[[3,8],[4,8],[2,8],[5,8],[1,8],[6,8],[0,8],[7,8],[3,9],[4,9],[2,9],[5,9],[1,9],[6,9],[0,9],[7,9]]},
  "フレームリュック":{cols:8,caps:[64,72,72,80,80],mask:["11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111"],growth:[[3,8],[4,8],[2,8],[5,8],[1,8],[6,8],[0,8],[7,8],[3,9],[4,9],[2,9],[5,9],[1,9],[6,9],[0,9],[7,9]]},
  "サバイバルパック":{cols:8,caps:[64,72,72,80,80],mask:["11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111"],growth:[[3,8],[4,8],[2,8],[5,8],[1,8],[6,8],[0,8],[7,8],[3,9],[4,9],[2,9],[5,9],[1,9],[6,9],[0,9],[7,9]]},
  "遠征リュック":{cols:8,caps:[96,104,104,112,112],mask:["11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111"],growth:[[3,12],[4,12],[2,12],[5,12],[1,12],[6,12],[0,12],[7,12],[3,13],[4,13],[2,13],[5,13],[1,13],[6,13],[0,13],[7,13]]},
  "エクスペディションパック":{cols:8,caps:[96,104,104,112,112],mask:["11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111"],growth:[[3,12],[4,12],[2,12],[5,12],[1,12],[6,12],[0,12],[7,12],[3,13],[4,13],[2,13],[5,13],[1,13],[6,13],[0,13],[7,13]]},
  "タイタンパック":{cols:8,caps:[96,104,104,112,112],mask:["11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111","11111111"],growth:[[3,12],[4,12],[2,12],[5,12],[1,12],[6,12],[0,12],[7,12],[3,13],[4,13],[2,13],[5,13],[1,13],[6,13],[0,13],[7,13]]},
};


[
  ...Object.values(save.equipment||{}),
  ...(save.stash||[])
].forEach(item=>{
  if(
    item?.kind==="backpack" &&
    Object.prototype.hasOwnProperty.call(
      BACKPACK_BASE_CAPACITY_BY_NAME,
      String(item.name||"")
    )
  ){
    item.baseCapacity=BACKPACK_BASE_CAPACITY_BY_NAME[String(item.name)];
  }
  ensureWeaponProgression(item);
  ensureArmorProgression(item);
  ensureBackpackProgression(item);
  applyBackpackProgression(item);
});
persist();

function armorRarityName(rarity){
  const index=Math.min(
    ARMOR_RARITY_MAX-1,
    Math.max(0,Number(rarity||1)-1)
  );

  return ARMOR_RARITIES[index];
}

function armorLevelMultiplier(level){
  const lv=Math.min(
    ARMOR_LEVEL_MAX,
    Math.max(1,Number(level||1))
  );

  return 1+(lv-1)*0.05;
}

function armorRarityMultiplier(rarity){
  const index=Math.min(
    ARMOR_RARITY_MAX-1,
    Math.max(0,Number(rarity||1)-1)
  );

  return [
    1,
    1.08,
    1.18,
    1.30,
    1.45
  ][index];
}

function armorProgressionReduction(item,baseReduction){
  ensureArmorProgression(item);

  const base=Math.max(
    0,
    Number(
      baseReduction ??
      item.baseReduction ??
      item.reduction ??
      0
    )
  );

  return Math.max(
    0,
    Math.round(
      base*
      armorLevelMultiplier(item.armorLevel)*
      armorRarityMultiplier(item.rarity)
    )
  );
}

function applyArmorProgression(item){
  if(!isArmorItem(item))return item;

  ensureArmorProgression(item);

  item.reduction=armorProgressionReduction(
    item,
    item.baseReduction
  );

  return item;
}

function applyEquipmentProgression(item){
  if(isWeaponItem(item))return applyWeaponProgression(item);
  if(isArmorItem(item))return applyArmorProgression(item);
  return item;
}

/*
 * アイテムパワー（IP）：装備を1つの数字で比べるための物差し。
 * カスタム（mods）・装備オプション・杖の構成で実性能が変わるため、
 * 詳細ステータスの差分ではなく「今の状態の実効値」から決定的に算出する。
 * カテゴリ内での比較専用（武器同士・杖同士・防具同士・バッグ同士）。
 * 対象外のアイテムは null。
 *
 * 銃: round( 持続DPS × (1 + 実効射程/1200) × 10 )
 *   持続DPS = 実効ダメージ × マガジン / (マガジン × 実効間隔 + リロード)
 *   リロードは戦闘側の名前別表（EFRCombat.reloadDuration、既定1.8秒）。
 * 近接: round( 実効ダメージ/実効間隔 × (1 + 実効射程/1200) × 10 )
 *   銃・近接とも normalizeWeapon／applyWeaponProgression の後に
 *   戦闘（equippedWeapon）と同じく装備オプションの静的補正
 *   （applyStatMods）を通してから読む。会心・吸血・貫通などの
 *   状況依存効果は数えない（意図的）。
 * 杖: round( (実効power合計 / 全呪文のキャスト合計) × (1 + 射程/1200) × 10 )
 *   DoT呪文は総量（燃焼=10tick・毒=12tick）を持続時間で割り引いて数え、
 *   power 0 の制御呪文はキャスト1秒あたり 20 として数える。
 *   キャスト時間は power 0 の呪文も含め全呪文分を分母に入れる。
 *   挙動ノードは加算しない（意図的）。白紙の杖は 0。
 * 防具: round( (実効軽減 + オプションの固定軽減) × 50 + 汚染耐性 × 100 )
 * バッグ: round( 実効容量 × 12 + (実効列数 - 3) × 40 )
 */
function itemPower(item){
  if(!item||typeof item!=="object")return null;

  if(item.magicStaff){
    const magic=window.EFRMagic;
    const defs=new Map();
    for(const def of [
      ...(magic?.SPELLS||[]),
      ...(magic?.EXTRA_SPELLS||[])
    ]){
      if(def&&def.id)defs.set(def.id,def);
    }
    let power=0,cast=0;
    const nodes=Array.isArray(item.construction)
      ? item.construction
      : [];
    for(const node of nodes){
      if(!node||node.kind!=="spell")continue;
      const def=defs.get(node.id);
      if(!def)continue;
      const p=Number(def.power||0);
      const c=Number(def.cast||0);
      cast+=c;
      if(p>0&&(def.effect==="burn"||def.effect==="poison")){
        // DoT は1tickではなく総量で数える。ただし全量が実るまで
        // 時間がかかる分を持続時間で割り引く（燃焼: 0.5秒×10tick=5秒、
        // 毒: 1秒×12tick=12秒。efr_magic の付与仕様と一致）。
        const duration=def.effect==="burn"?5:12;
        power+=p*(c/(c+duration));
      }else if(p>0){
        power+=p;
      }else{
        // 制御・バフ等の power 0 呪文も無価値ではないものとして数える
        power+=20*c;
      }
    }
    if(power<=0||cast<=0)return 0;
    const range=Number(item.range||330);
    return Math.round((power/cast)*(1+range/1200)*10);
  }

  if(item.kind==="weapon"||item.kind==="firearm"){
    const c=cloneItem(item);
    if(!c)return null;
    if(c.kind==="firearm"){
      window.EFRBaseParts?.normalizeWeapon?.(c);
    }else{
      applyWeaponProgression(c);
    }
    // 装備オプションの静的補正（戦闘の equippedWeapon と同じ適用）
    window.EFREquipmentOptions?.applyStatMods?.(c);
    const damage=Number(c.damage||0);
    const cooldown=Number(c.cooldown||0);
    const range=Number(c.range||0);
    if(damage<=0||cooldown<=0)return null;
    if(c.kind==="firearm"){
      const mag=Number(c.magSize||0);
      const reload=window.EFRCombat?.reloadDuration?.(c) ?? 1.8;
      const sustDps=mag>0
        ? damage*mag/(mag*cooldown+reload)
        : damage/cooldown;
      return Math.round(sustDps*(1+range/1200)*10);
    }
    return Math.round(
      (damage/cooldown)*(1+range/1200)*10
    );
  }

  if(item.kind==="armor"){
    const c=cloneItem(item);
    if(!c)return null;
    applyArmorProgression(c);
    const reduction=Number(c.reduction||0)
      +(window.EFREquipmentOptions?.flatReductionFor?.(c)||0);
    const contamination=Number(c.contaminationResistance||0);
    if(reduction<=0&&contamination<=0)return null;
    return Math.round(reduction*50+contamination*100);
  }

  if(item.kind==="backpack"){
    const c=cloneItem(item);
    if(!c)return null;
    applyBackpackProgression(c);
    const capacity=Number(c.capacity||0);
    if(capacity<=0)return null;
    // 容量が同じでも列数が多いバッグは幅広の品が入る分だけ価値が高い
    const cols=backpackGridCols(c);
    return Math.round(capacity*12+(cols-3)*40);
  }

  return null;
}

function applyWeaponProgression(item){
  if(!isWeaponItem(item))return item;

  ensureWeaponProgression(item);

  item.damage=weaponProgressionDamage(
    item,
    item.baseDamage
  );

  return item;
}

const CHARACTER_SKILLS={
  meleePower:{
    name:"近接威力",
    description:"近接武器のダメージ +6% / Lv",
    max:3
  },
  gunPower:{
    name:"銃器威力",
    description:"銃器のダメージ +5% / Lv",
    max:3
  },
  exploration:{
    name:"携行術",
    description:"バッグ容量 +1 / Lv",
    max:3
  },
  magic:{
    name:"魔力容量",
    description:"最大MP +10 / Lv",
    max:3
  },
  survival:{
    name:"生存力",
    description:"最大HP +5 / Lv",
    max:3
  }
};

function playerXpToNextLevel(level){
  const lv=Math.max(1,level);
  // Lv30未満は従来どおり 50×Lv。Lv30以降は 1,500 固定に平坦化する
  // （レベル上限は撤廃済み。Lv49 で現行ホイール全振り分の 48pt が揃う）。
  return lv<30?50+(lv-1)*50:1500;
}

function logMessage(message){
  const text=String(message ?? "");

  if(!text){
    return;
  }

  const previous=statusEl.textContent;
  statusEl.textContent=text;

  window.clearTimeout(logMessage.timer);

  logMessage.timer=window.setTimeout(()=>{
    if(statusEl.textContent===text){
      statusEl.textContent=
        running
          ? "探索中"
          : "拠点";
    }
  },2500);
}

/* =========================================================
   職業別レベル（S1）
   実体は save.player.jobs[classId]。旧 player.level / xp /
   skillPoints は現在職業のミラーとして残し、表示系の参照を壊さない。
   ========================================================= */
function defaultJobState(){
  return {level:1,xp:0,points:0,wheel:{},prestige:0,bankedXp:0};
}

function currentJobId(){
  const id=save?.player?.classId;
  return JOB_IDS.includes(id)?id:"melee";
}

function ensureJobs(p){
  if(!p)return null;

  const raw=
    p.jobs&&
    typeof p.jobs==="object"&&
    !Array.isArray(p.jobs)
      ? p.jobs
      : null;

  const jobs={};

  for(const id of JOB_IDS){
    const r=raw?.[id];

    if(r&&typeof r==="object"){
      jobs[id]={
        level:Math.max(1,Math.floor(Number(r.level||1))||1),
        xp:Math.max(0,Number(r.xp||0)||0),
        points:Math.max(0,Math.floor(Number(r.points||0))||0),
        wheel:
          r.wheel&&
          typeof r.wheel==="object"&&
          !Array.isArray(r.wheel)
            ? {...r.wheel}
            : {},
        prestige:Math.max(0,Math.floor(Number(r.prestige||0))||0),
        bankedXp:Math.max(0,Number(r.bankedXp||0)||0)
      };
    }else{
      jobs[id]=defaultJobState();
    }
  }

  if(!raw){
    // 旧セーブ移行（1回だけ）：現在職業が旧レベル・旧XP・
    // 未使用スキルポイントを継承する。他6職は Lv1 開始。
    const cur=JOB_IDS.includes(p.classId)?p.classId:"melee";
    jobs[cur].level=Math.max(1,Number(p.level||1)||1);
    jobs[cur].xp=Math.max(0,Number(p.xp||0)||0);
    jobs[cur].points=Math.max(
      0,
      Math.floor(Number(p.skillPoints||0))||0
    );
  }

  p.jobs=jobs;
  return jobs;
}

function currentJob(){
  const p=save?.player;
  if(!p)return null;
  if(!p.jobs)ensureJobs(p);
  return p.jobs[currentJobId()];
}

/* ===== S3c: ホイールグラフ移行（1回だけ） =====
   グラフ化＋全1pt化＋ランク制への構造変更に伴い、旧形式の割り当ては
   初回ロードで全額返金して更地に戻す。旧価格はノードIDのパターン
   （r1_=1 / [abc]2_=2 / [abc]3_=3 / _key=4）から復元する。
   ロードブロック（ファイル前半）から呼ばれるため JOB_WHEELS は
   参照せず、バージョン番号も関数内リテラルにする。 */
function oldWheelNodeCostById(id){
  if(/^r1_/.test(id))return 1;
  if(/_key$/.test(id))return 4;
  if(/^[abc]2_/.test(id))return 2;
  if(/^[abc]3_/.test(id))return 3;
  return 1;
}
function migrateWheelGraphV1(p,isFreshSave){
  const VERSION=1;
  if(!p)return;
  if(isFreshSave){
    p.wheelGraphVersion=VERSION;
    return;
  }
  if((Number(p.wheelGraphVersion)||0)>=VERSION)return;
  p.wheelGraphVersion=VERSION;
  const jobs=p.jobs;
  if(!jobs)return;
  let refunded=0;
  for(const id of JOB_IDS){
    const job=jobs[id];
    if(!job||!job.wheel||typeof job.wheel!=="object")continue;
    let refund=0;
    for(const [nodeId,v] of Object.entries(job.wheel)){
      if(v)refund+=oldWheelNodeCostById(nodeId);
    }
    if(refund>0){
      job.points=(Number(job.points)||0)+refund;
      refunded+=refund;
    }
    job.wheel={};
  }
  if(refunded>0){
    logMessage("スキルホイールが新形式（グラフツリー）になりました。割り当てをリセットし、"+refunded+"ptを返還しました");
  }
}

/* 新上限をノードIDだけから求める（V2移行はロードブロックから呼ばれ、
   JOB_WHEELS 生成より前なのでグラフを参照できない）。
   開始領域：r1・リング2は1、リング3は notable として5（ただし
   線形に積めない効果のものは1）、キーストーンは1。
   生成：チェーンの notable（深度8・13・18・23）は5、それ以外は1。
   旧「塊クラスタ」（[abc]blob*）は廃止され、存在しない扱い。 */
const WHEEL_V2_RANK1_RING3=new Set(["a3_aim","b3_ammo2","a3_save","c3_decoy","b3_aim","c3_luck2"]);
function wheelV2MaxRankById(id){
  if(/^r1_/.test(id))return 1;
  if(/^[abc]2_/.test(id))return 1;
  if(/^[abc]3_/.test(id))return WHEEL_V2_RANK1_RING3.has(id)?1:5;
  if(/_key$/.test(id))return 1;
  const chain=/^[abc]c\d+_(\d+)$/.exec(id);
  if(chain){
    const d=Number(chain[1]);
    if(d===25)return 1;
    if(d===8||d===13||d===18||d===23)return 5;
    return 1;
  }
  if(/^[abc]rg\d+_\d+$/.test(id))return 1;
  if(/^gen\d+_\d+$/.test(id))return 1;
  if(/^eco_\d+$/.test(id))return 1;
  if(/^br\d+_\d+$/.test(id))return 1;
  return 0; // 存在しなくなったノード（旧塊クラスタ等）
}

/* ホイール移行V2（ランク削減・ノード増量）:
   V1のグラフ（1職224ノード・ほぼ全ノードがランク制）から、
   travel基本ランク1・notableのみランク5・チェーン12本・横木追加の
   新グラフ（1職約917ノード・総コスト約1517pt）へ。
   取りすぎたランク分を返金し、存在しなくなったノードは全額返金して
   除去する。残る取り分は維持する。1回だけ走る。 */
function migrateWheelGraphV2(p,isFreshSave){
  const VERSION=2;
  if(!p)return;
  if(isFreshSave){
    p.wheelGraphVersion=VERSION;
    return;
  }
  if((Number(p.wheelGraphVersion)||0)>=VERSION)return;
  p.wheelGraphVersion=VERSION;
  const jobs=p.jobs;
  if(!jobs)return;
  let refunded=0;
  for(const id of JOB_IDS){
    const job=jobs[id];
    if(!job||!job.wheel||typeof job.wheel!=="object")continue;
    let refund=0;
    for(const [nodeId,v] of Object.entries(job.wheel)){
      const rank=Math.floor(Number(v)||0);
      if(!rank)continue;
      const cap=wheelV2MaxRankById(nodeId);
      if(cap===0){
        refund+=rank;
        delete job.wheel[nodeId];
        continue;
      }
      if(rank>cap){
        refund+=rank-cap;
        job.wheel[nodeId]=cap;
      }
    }
    if(refund>0){
      job.points=(Number(job.points)||0)+refund;
      refunded+=refund;
    }
  }
  if(refunded>0){
    logMessage("スキルホイールが変わりました（繰り返しを減らし、ノードを増量）。取りすぎ分の"+refunded+"ptを返還しました");
  }
}

/* V3の新上限をノードIDだけから求める（V2の上限に存在判定を重ねる）。
   チェーン：a方向は ci 0〜2（±13°＋中央0°）、b・c方向は ci 0（中央）
   だけが残る。横木：a方向の gap 0〜1・深度10/16/22 だけが残る。
   それ以外（消えたチェーン・横木）は 0＝存在しない扱い。 */
function wheelV3MaxRankById(id){
  const chain=/^([abc])c(\d+)_(\d+)$/.exec(id);
  if(chain){
    const sector=chain[1], ci=Number(chain[2]);
    if(sector==="a"){ if(ci>2)return 0; }
    else if(ci>0)return 0;
    return wheelV2MaxRankById(id);
  }
  const rung=/^([abc])rg(\d+)_(\d+)$/.exec(id);
  if(rung){
    const sector=rung[1], gap=Number(rung[2]), d=Number(rung[3]);
    if(sector!=="a"||gap>1||(d!==10&&d!==16&&d!==22))return 0;
    return 1;
  }
  return wheelV2MaxRankById(id);
}

/* ホイール移行V3（チェーン絞り込み）:
   V2のグラフ（1職917ノード・方向あたりチェーン12本）から、
   方向あたり基本1本・多くて3本の新グラフ（1職173ノード・
   総コスト約269〜277pt）へ。消えたチェーン・横木に振った分は
   全額返金して除去し、残るノードの取りすぎ分は上限に切り詰める。
   残る取り分は維持する。1回だけ走る。 */
function migrateWheelGraphV3(p,isFreshSave){
  const VERSION=3;
  if(!p)return;
  if(isFreshSave){
    p.wheelGraphVersion=VERSION;
    return;
  }
  if((Number(p.wheelGraphVersion)||0)>=VERSION)return;
  p.wheelGraphVersion=VERSION;
  const jobs=p.jobs;
  if(!jobs)return;
  let refunded=0;
  for(const id of JOB_IDS){
    const job=jobs[id];
    if(!job||!job.wheel||typeof job.wheel!=="object")continue;
    let refund=0;
    for(const [nodeId,v] of Object.entries(job.wheel)){
      const rank=Math.floor(Number(v)||0);
      if(!rank)continue;
      const cap=wheelV3MaxRankById(nodeId);
      if(cap===0){
        refund+=rank;
        delete job.wheel[nodeId];
        continue;
      }
      if(rank>cap){
        refund+=rank-cap;
        job.wheel[nodeId]=cap;
      }
    }
    if(refund>0){
      job.points=(Number(job.points)||0)+refund;
      refunded+=refund;
    }
  }
  if(refunded>0){
    logMessage("スキルホイールが変わりました（チェーンを絞りました）。なくなったノードと取りすぎ分の"+refunded+"ptを返還しました");
  }
}

/* V4の新上限をノードIDだけから求める（V3の上限に存在判定を重ねる）。
   新ツリー：travel（t）・極致（x）は1、notable（T）は5。
   V3のチェーン（[abc]c*）・横木（[abc]rg*）は廃止され存在しない扱い。
   開始領域・楔・経済・橋はV3と同じ。 */
function wheelV4MaxRankById(id){
  if(/^[abc][tTx]\d+_\d+$/.test(id))return id[1]==="T"?5:1;
  if(/^[abc]c\d+_\d+$/.test(id))return 0;
  if(/^[abc]rg\d+_\d+$/.test(id))return 0;
  return wheelV3MaxRankById(id);
}

/* ホイール移行V4（枝分かれ木への作り直し）:
   V3のグラフ（1職173ノード・方向あたり平行チェーン基本1本・多くて3本）
   から、1ノードから外へ1〜3本の枝が伸びる枝分かれ木の新グラフ
   （1職875ノード・総コスト約1,515〜1,523pt）へ。
   消えたチェーン・横木に振った分は全額返金して除去し、残るノードの
   取りすぎ分は上限に切り詰める。残る取り分は維持する。1回だけ走る。 */
function migrateWheelGraphV4(p,isFreshSave){
  const VERSION=4;
  if(!p)return;
  if(isFreshSave){
    p.wheelGraphVersion=VERSION;
    return;
  }
  if((Number(p.wheelGraphVersion)||0)>=VERSION)return;
  p.wheelGraphVersion=VERSION;
  const jobs=p.jobs;
  if(!jobs)return;
  let refunded=0;
  for(const id of JOB_IDS){
    const job=jobs[id];
    if(!job||!job.wheel||typeof job.wheel!=="object")continue;
    let refund=0;
    for(const [nodeId,v] of Object.entries(job.wheel)){
      const rank=Math.floor(Number(v)||0);
      if(!rank)continue;
      const cap=wheelV4MaxRankById(nodeId);
      if(cap===0){
        refund+=rank;
        delete job.wheel[nodeId];
        continue;
      }
      if(rank>cap){
        refund+=rank-cap;
        job.wheel[nodeId]=cap;
      }
    }
    if(refund>0){
      job.points=(Number(job.points)||0)+refund;
      refunded+=refund;
    }
  }
  if(refunded>0){
    logMessage("スキルホイールが変わりました（枝分かれ木に作り直し）。なくなったノードと取りすぎ分の"+refunded+"ptを返還しました");
  }
}

function syncJobMirror(){
  const p=save?.player;
  if(!p)return;

  const job=currentJob();
  if(!job)return;

  p.level=job.level;
  p.xp=job.xp;
  p.skillPoints=job.points;
}

function prestigeTotal(){
  const jobs=save?.player?.jobs;
  if(!jobs)return 0;

  return JOB_IDS.reduce(
    (sum,id)=>sum+Math.max(0,Number(jobs[id]?.prestige||0)||0),
    0
  );
}

function gainJobXP(amount,reason=""){
  const p=save.player;
  if(!p)return 0;

  const job=currentJob();
  if(!job)return 0;

  const amt=Math.max(0,amount||0);

  // レベル上限は撤廃済み：XPは常にレベルアップへ流れ、ポイントも
  // 無制限に貯まる（bankedXp への退避は行わない）。
  job.xp=Math.max(0,(job.xp||0)+amt);

  let gained=0;

  while(job.xp>=playerXpToNextLevel(job.level)){
    job.xp-=playerXpToNextLevel(job.level);
    job.level++;
    job.points=(job.points||0)+1;
    gained++;

    logMessage(
      "レベルアップ！ Lv."+job.level+
      " / スキルポイント +1"
    );
  }

  syncJobMirror();

  if(gained)persist();

  return gained;
}

function gainPlayerXP(amount,reason=""){
  // 旧来の呼び出し（撃破・脱出・ペット経由）は現在職業へ流す。
  return gainJobXP(amount,reason);
}

/* 職業固有アクションXP（S2）：値はこの表に集約する。
   撃破+20／脱出+25〜50 に対して小さく抑えた提案値。
   awardJobActionXP は「今その職業でプレイしている」場合だけ加算する。 */
const JOB_ACTION_XP={
  meleeSpecialHit:{job:"melee",xp:3},
  meleeKill:{job:"melee",xp:2},
  chopWood:{job:"melee",xp:1},
  reloadComplete:{job:"gunner",xp:1},
  firearmKill:{job:"gunner",xp:2},
  unlockBuilding:{job:"rogue",xp:5},
  lootReveal:{job:"rogue",xp:2},
  lootRevealUndetected:{job:"rogue",xp:2},
  castSpell:{job:"mage",xp:1},
  castBigSpell:{job:"mage",xp:2},
  castSupportSpell:{job:"support",xp:2},
  useHealItem:{job:"support",xp:1},
  alchemyCraft:{job:"alchemist",xp:3},
  usePotion:{job:"alchemist",xp:2},
  useThrowable:{job:"alchemist",xp:2},
  petCapture:{job:"trainer",xp:5},
  petAbility:{job:"trainer",xp:2},
  extractWithPet:{job:"trainer",xp:3},
  gatherWild:{job:"farmer",xp:3},
  harvestCrop:{job:"farmer",xp:2},
  breedComplete:{job:"farmer",xp:8},
  vineDeploy:{job:"farmer",xp:2},
  fishCatch:{job:"fisher",xp:3},
  fishRareCatch:{job:"fisher",xp:5},
  cookDish:{job:"cook",xp:3}
};

function awardJobActionXP(key){
  const def=JOB_ACTION_XP[key];
  if(!def)return 0;
  if(currentJobId()!==def.job)return 0;
  return gainJobXP(def.xp,"action:"+key);
}

/* ===== S3: 職業スキルホイール（設計書 §4） =====
   PoE2式グラフツリー：ノードは座標と接続エッジを持ち、取得条件は
   「開始点に隣接する」か「取得済みノードと接続している」こと。
   旧21ノード（内周〜キーストーン）が開始領域で、その外側に生成クラスタ
   （セクター方向の枝分かれ木／汎用・経済・橋）が広がる（最長経路は
   開始点から約24ノード）。コストは全ノード1pt。
   ランク制は notable（目立つノード）にだけ残し（ランク5）、travel
   ノードは基本ランク1。1ランク=1pt、効果はランク倍。1職あたり
   約875ノード・総コスト約1,520pt（V4：平行チェーンをやめ、1ノード
   から外へ1〜3本の枝が伸びる枝分かれ木に作り直した）。
   セーブ上の wheel は {ノードID: ランク} 形式。 */
function wheelNode(id,ring,sector,col,name,desc,effects){
  return {id,ring,sector:sector||"",col:col||"",name,desc,effects:effects||{},cost:1,maxRank:1,tier:ring===4?"keystone":ring===3?"notable":"travel",x:0,y:0,links:[],start:false};
}
const JOB_WHEELS={
  melee:{sectors:{a:"連撃",b:"鉄壁",c:"疾走"},nodes:[
    wheelNode("r1_hp",1,"a","a","体力","最大HP +5",{maxHpBonus:5}),
    wheelNode("r1_mp",1,"a","b","魔力","最大MP +10",{maxMpBonus:10}),
    wheelNode("r1_spd",1,"b","a","軽い足取り","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("r1_bag",1,"b","b","大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("r1_guard",1,"c","a","構え","被ダメージ −3%",{damageTakenMultiplier:0.97}),
    wheelNode("r1_wgt",1,"c","b","丈夫な肩","重量上限 +2",{weightCapacityBonus:2}),
    wheelNode("a2_combo",2,"a","a","連撃の型","必殺技クールダウン −15%",{meleeSpecialCdMultiplier:0.85}),
    wheelNode("a2_power",2,"a","b","剛腕","近接ダメージ +8%",{meleeDamageMultiplier:1.08}),
    wheelNode("a3_rush",3,"a","a","疾風連撃","必殺技クールダウン −15%",{meleeSpecialCdMultiplier:0.85}),
    wheelNode("a3_heavy",3,"a","b","渾身","近接ダメージ +10%",{meleeDamageMultiplier:1.1}),
    wheelNode("a_key",4,"a","","絶技","必殺技ヒット時、次回をクールダウンなしで撃てる。両手武器同士の二刀流も解放される（攻撃間隔+25%・副手ダメージ×0.4）",{meleeChain:true,dualWieldTwoHanded:true}),
    wheelNode("b2_guard",2,"b","a","鉄壁の構え","被ダメージ −6%",{damageTakenMultiplier:0.94}),
    wheelNode("b2_hp",2,"b","b","肉体の強さ","最大HP +10",{maxHpBonus:10}),
    wheelNode("b3_wall",3,"b","a","不動","被ダメージ −8%",{damageTakenMultiplier:0.92}),
    wheelNode("b3_vitality",3,"b","b","生命力","最大HP +15",{maxHpBonus:15}),
    wheelNode("b_key",4,"b","","不屈","HP30%以下で被ダメージ −25%",{lowHpDamageTakenMultiplier:0.75}),
    wheelNode("c2_step",2,"c","a","踏み込み","近接リーチ +6",{meleeRangeBonus:6}),
    wheelNode("c2_speed",2,"c","b","疾走","移動速度 +4%",{speedMultiplier:1.04}),
    wheelNode("c3_reach",3,"c","a","間合いの達人","近接リーチ +8",{meleeRangeBonus:8}),
    wheelNode("c3_quiet",3,"c","b","足音消し","検知の溜まり −10%",{detectionGainMultiplier:0.9}),
    wheelNode("c_key",4,"c","","残影","必殺技の直後2秒、検知が溜まらない",{detectionFreezeOnSpecial:true})
  ]},
  gunner:{sectors:{a:"速射",b:"装甲運用",c:"携行"},nodes:[
    wheelNode("r1_hp",1,"a","a","体力","最大HP +5",{maxHpBonus:5}),
    wheelNode("r1_mp",1,"a","b","魔力","最大MP +10",{maxMpBonus:10}),
    wheelNode("r1_spd",1,"b","a","軽い足取り","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("r1_bag",1,"b","b","大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("r1_ammo",1,"c","a","弾帯","弾薬スタック上限 +10",{ammoStackBonus:10}),
    wheelNode("r1_wgt",1,"c","b","丈夫な肩","重量上限 +2",{weightCapacityBonus:2}),
    wheelNode("a2_reload",2,"a","a","速射の型","リロード時間 −10%",{reloadMultiplier:0.9}),
    wheelNode("a2_power",2,"a","b","銃器の心得","銃器ダメージ +8%",{firearmDamageMultiplier:1.08}),
    wheelNode("a3_haste",3,"a","a","高速リロード","リロード時間 −12%",{reloadMultiplier:0.88}),
    wheelNode("a3_aim",3,"a","b","精密射撃","照準アシスト範囲拡大＋銃器ダメージ +6%",{aimConeBonus:0.03,firearmDamageMultiplier:1.06}),
    wheelNode("a_key",4,"a","","フルオートの心得","照準アシスト拡大＋拡散 −15%＋銃器ダメージ +5%。同じ敵に命中させるたびダメージ上昇（+3%、最大+30%）",{aimConeBonus:0.04,spreadMultiplier:0.85,firearmDamageMultiplier:1.05,focusFire:true}),
    wheelNode("b2_armor",2,"b","a","装甲運用","被ダメージ −6%",{damageTakenMultiplier:0.94}),
    wheelNode("b2_hp",2,"b","b","体力強化","最大HP +10",{maxHpBonus:10}),
    wheelNode("b3_plate",3,"b","a","重装甲運用","被ダメージ −8%",{damageTakenMultiplier:0.92}),
    wheelNode("b3_ammo2",3,"b","b","弾薬管理","弾薬スタック上限 +25",{ammoStackBonus:25}),
    wheelNode("b_key",4,"b","","弾薬帯","重量上限 +4＋銃器の重さ −20%",{weightCapacityBonus:4,firearmWeightMultiplier:0.8}),
    wheelNode("c2_carry",2,"c","a","携行術","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("c2_quiet2",2,"c","b","足音管理","検知の溜まり −8%",{detectionGainMultiplier:0.92}),
    wheelNode("c3_pack",3,"c","a","大型携行","重量上限 +3",{weightCapacityBonus:3}),
    wheelNode("c3_silence",3,"c","b","消音の心得","発砲音の範囲 −20%",{noiseMultiplier:0.8}),
    wheelNode("c_key",4,"c","","静音射撃","発砲音の範囲 −25%",{noiseMultiplier:0.75})
  ]},
  rogue:{sectors:{a:"急所",b:"回避",c:"探索"},nodes:[
    wheelNode("r1_hp",1,"a","a","体力","最大HP +5",{maxHpBonus:5}),
    wheelNode("r1_mp",1,"a","b","魔力","最大MP +10",{maxMpBonus:10}),
    wheelNode("r1_spd",1,"b","a","軽い足取り","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("r1_bag",1,"b","b","大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("r1_quiet",1,"c","a","忍び足","検知の溜まり −5%",{detectionGainMultiplier:0.95}),
    wheelNode("r1_wgt",1,"c","b","丈夫な肩","重量上限 +2",{weightCapacityBonus:2}),
    wheelNode("a2_weak",2,"a","a","急所狙い","未検知の敵へのダメージ +8%",{unseenDamageMultiplier:1.08}),
    wheelNode("a2_blade",2,"a","b","暗器","近接ダメージ +6%",{meleeDamageMultiplier:1.06}),
    wheelNode("a3_vital",3,"a","a","急所の達人","未検知の敵へのダメージ +12%",{unseenDamageMultiplier:1.12}),
    wheelNode("a3_swift",3,"a","b","影走り","移動速度 +4%",{speedMultiplier:1.04}),
    wheelNode("a_key",4,"a","","影討ち","未検知の敵へのダメージ ×1.5",{unseenDamageMultiplier:1.5}),
    wheelNode("b2_evade",2,"b","a","回避","被ダメージ −6%",{damageTakenMultiplier:0.94}),
    wheelNode("b2_shadow",2,"b","b","影歩き","検知の溜まり −10%",{detectionGainMultiplier:0.9}),
    wheelNode("b3_vanish",3,"b","a","隠形","検知の溜まり −12%",{detectionGainMultiplier:0.88}),
    wheelNode("b3_hp",3,"b","b","柔軟な体","最大HP +10",{maxHpBonus:10}),
    wheelNode("b_key",4,"b","","消散","検知が満タンになる速度 −25%",{detectionGainMultiplier:0.75}),
    wheelNode("c2_search",2,"c","a","探索の目","漁り速度 +50%",{revealSpeedAdd:0.5}),
    wheelNode("c2_greed",2,"c","b","欲張り","施錠エリアの追加戦利品率 +10%",{lockedLootBonus:0.1}),
    wheelNode("c3_swift2",3,"c","a","高速調査","漁り速度 +50%",{revealSpeedAdd:0.5}),
    wheelNode("c3_finder",3,"c","b","お宝発見","施錠エリアの追加戦利品率 +10%",{lockedLootBonus:0.1}),
    wheelNode("c_key",4,"c","","鍵師","鍵を使う開錠で、鍵を消費しない確率 30%",{lockpickChance:0.3})
  ]},
  mage:{sectors:{a:"元素",b:"魔力運用",c:"行動パーツ"},nodes:[
    wheelNode("r1_hp",1,"a","a","体力","最大HP +5",{maxHpBonus:5}),
    wheelNode("r1_mp",1,"a","b","魔力","最大MP +10",{maxMpBonus:10}),
    wheelNode("r1_spd",1,"b","a","軽い足取り","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("r1_bag",1,"b","b","大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("r1_focus",1,"c","a","精神集中","詠唱時間 −5%",{castTimeMultiplier:0.95}),
    wheelNode("r1_wgt",1,"c","b","丈夫な肩","重量上限 +2",{weightCapacityBonus:2}),
    wheelNode("a2_power",2,"a","a","魔力増幅","魔法威力 +12%",{spellPowerMultiplier:1.12}),
    wheelNode("a2_haste",2,"a","b","詠唱の型","詠唱時間 −8%",{castTimeMultiplier:0.92}),
    wheelNode("a3_elem",3,"a","a","元素の達人","魔法威力 +15%",{spellPowerMultiplier:1.15}),
    wheelNode("a3_swift",3,"a","b","高速詠唱","詠唱時間 −10%",{castTimeMultiplier:0.9}),
    wheelNode("a_key",4,"a","","メテオの真髄","高コスト魔法（30MP以上）の詠唱 −30%",{meteorMastery:true}),
    wheelNode("b2_mp",2,"b","a","魔力の器","最大MP +15",{maxMpBonus:15}),
    wheelNode("b2_regen",2,"b","b","魔力の流れ","MP自然回復 +50%",{mpRegenMultiplier:1.5}),
    wheelNode("b3_mp2",3,"b","a","大魔力","最大MP +20",{maxMpBonus:20}),
    wheelNode("b3_flow",3,"b","b","魔力還流","MP自然回復 +50%",{mpRegenMultiplier:1.5}),
    wheelNode("b_key",4,"b","","魔力循環","MPが少ないほど自然回復が加速する（残りMPゼロで最大3倍）",{mpRegenMissingScaling:true}),
    wheelNode("c2_parts",2,"c","a","構成の工夫","行動パーツのMP −15%",{behaviorMpMultiplier:0.85}),
    wheelNode("c2_cast2",2,"c","b","詠唱補助","詠唱時間 −5%",{castTimeMultiplier:0.95}),
    wheelNode("c3_parts2",3,"c","a","行動の最適化","行動パーツのMP −15%",{behaviorMpMultiplier:0.85}),
    wheelNode("c3_mp3",3,"c","b","魔力の備蓄","最大MP +15",{maxMpBonus:15}),
    wheelNode("c_key",4,"c","","二重構成","行動パーツのMP −30%",{behaviorMpMultiplier:0.7})
  ]},
  support:{sectors:{a:"援護",b:"治療",c:"鼓舞"},nodes:[
    wheelNode("r1_hp",1,"a","a","体力","最大HP +5",{maxHpBonus:5}),
    wheelNode("r1_mp",1,"a","b","魔力","最大MP +10",{maxMpBonus:10}),
    wheelNode("r1_spd",1,"b","a","軽い足取り","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("r1_bag",1,"b","b","大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("r1_aid",1,"c","a","応急知識","回復アイテムの回復量 +10%",{healMultiplier:1.1}),
    wheelNode("r1_wgt",1,"c","b","丈夫な肩","重量上限 +2",{weightCapacityBonus:2}),
    wheelNode("a2_pet",2,"a","a","ペット援護","ペットの攻撃力 +12%",{petAttackMultiplier:1.12}),
    wheelNode("a2_power",2,"a","b","援護射撃","自分のダメージ +5%",{meleeDamageMultiplier:1.05,firearmDamageMultiplier:1.05}),
    wheelNode("a3_pet2",3,"a","a","連携援護","ペットの攻撃間隔 −10%",{petAttackIntervalMultiplier:0.9}),
    wheelNode("a3_speed2",3,"a","b","鼓舞の足並み","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("a_key",4,"a","","加護の輪","回復魔法が連れているペットにも届く",{supportAura:true}),
    wheelNode("b2_heal",2,"b","a","治療の型","回復魔法の回復量 +20%",{spellHealMultiplier:1.2}),
    wheelNode("b2_barrier",2,"b","b","バリア強化","防御バフの軽減 +2",{defenseUpReductionBonus:2}),
    wheelNode("b3_heal2",3,"b","a","高度治療","回復アイテムの回復量 +20%",{healMultiplier:1.2}),
    wheelNode("b3_barrier2",3,"b","b","堅固なバリア","防御バフの軽減 +2",{defenseUpReductionBonus:2}),
    wheelNode("b_key",4,"b","","大治癒","回復魔法の回復量 +50%",{spellHealMultiplier:1.5}),
    wheelNode("c2_buff",2,"c","a","鼓舞","バフ持続 +25%",{buffDurationAdd:0.25}),
    wheelNode("c2_mp",2,"c","b","魔力補助","最大MP +10",{maxMpBonus:10}),
    wheelNode("c3_buff2",3,"c","a","長続きの鼓舞","バフ持続 +25%",{buffDurationAdd:0.25}),
    wheelNode("c3_hp",3,"c","b","回復の下地","最大HP +10",{maxHpBonus:10}),
    wheelNode("c_key",4,"c","","蘇生の心得","ペットが倒れた時、レイド中1回だけ自動復帰",{petReviveOnce:true})
  ]},
  alchemist:{sectors:{a:"火と瓶",b:"薬と耐性",c:"軽身と煙"},nodes:[
    wheelNode("r1_hp",1,"a","a","体力","最大HP +5",{maxHpBonus:5}),
    wheelNode("r1_mp",1,"a","b","魔力","最大MP +10",{maxMpBonus:10}),
    wheelNode("r1_spd",1,"b","a","軽い足取り","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("r1_bag",1,"b","b","大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("r1_stack",1,"c","a","薬帯","薬スタック上限 5→6",{potionStackBonus:1}),
    wheelNode("r1_wgt",1,"c","b","丈夫な肩","重量上限 +2",{weightCapacityBonus:2}),
    wheelNode("a2_oil",2,"a","a","強火の油","燃焼ダメージ +20%",{burnDamageMultiplier:1.2}),
    wheelNode("a2_time",2,"a","b","長燃えの調合","投擲ゾーン持続 +1秒",{zoneDurationAdd:1000}),
    wheelNode("a3_radius",3,"a","a","広がる火種","ゾーン半径 +20%",{zoneRadiusMultiplier:1.2}),
    wheelNode("a3_save",3,"a","b","節約の達人","投擲物 30%の確率で消費なし",{throwableSaveChance:0.3}),
    wheelNode("a_key",4,"a","","着火爆発","火炎瓶の着弾時に即時ダメージ＋燃焼付与",{molotovIgnite:true}),
    wheelNode("b2_heal",2,"b","a","濃い調合","薬・回復アイテムの回復量 +15%",{healMultiplier:1.15}),
    wheelNode("b2_resist",2,"b","b","耐毒の下地","汚染ダメージ −15%",{contaminationMultiplier:0.85}),
    wheelNode("b3_duration",3,"b","a","持続調合","バフ持続 +25%",{buffDurationAdd:0.25}),
    wheelNode("b3_cleanse",3,"b","b","解毒の心得","自分への毒・燃焼ダメージ −30%",{dotTakenMultiplier:0.7}),
    wheelNode("b_key",4,"b","","不死の霊薬","レイド中1回、致死ダメージをHP1で耐える",{undyingElixir:true}),
    wheelNode("c2_light",2,"c","a","軽身の型","重量オーバー時の速度低下を軽減",{weightPenaltyRelief:0.3}),
    wheelNode("c2_quiet",2,"c","b","静かな所作","検知の溜まり −10%",{detectionGainMultiplier:0.9}),
    wheelNode("c3_decoy",3,"c","a","デコイの名手","デコイ持続 +2秒",{decoyDurationAdd:2000}),
    wheelNode("c3_buff",3,"c","b","疾風の調合","移動系バフ持続 +50%",{moveBuffDurationAdd:0.5}),
    wheelNode("c_key",4,"c","","煙幕調合","閃光弾の着弾点に煙幕ゾーンが発生",{smokeScreen:true})
  ]},
  trainer:{sectors:{a:"猛獣",b:"愛玩",c:"追跡"},nodes:[
    wheelNode("r1_hp",1,"a","a","体力","最大HP +5",{maxHpBonus:5}),
    wheelNode("r1_mp",1,"a","b","魔力","最大MP +10",{maxMpBonus:10}),
    wheelNode("r1_spd",1,"b","a","軽い足取り","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("r1_bag",1,"b","b","大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("r1_bond",1,"c","a","絆","ペットの最大HP +10",{petMaxHpBonus:10}),
    wheelNode("r1_wgt",1,"c","b","丈夫な肩","重量上限 +2",{weightCapacityBonus:2}),
    wheelNode("a2_fang",2,"a","a","猛獣の牙","ペットの攻撃力 +12%",{petAttackMultiplier:1.12}),
    wheelNode("a2_speed",2,"a","b","獰猛","ペットの攻撃間隔 −8%",{petAttackIntervalMultiplier:0.92}),
    wheelNode("a3_fang2",3,"a","a","巨獣の牙","ペットの攻撃力 +15%",{petAttackMultiplier:1.15}),
    wheelNode("a3_rush",3,"a","b","突撃の調教","ペットの移動速度 +8%",{petMoveSpeedMultiplier:1.08}),
    wheelNode("a_key",4,"a","","連携攻撃","ペットの攻撃力 +10%・攻撃間隔 −10%",{petAttackMultiplier:1.1,petAttackIntervalMultiplier:0.9}),
    wheelNode("b2_hp",2,"b","a","ペットの体力","ペットの最大HP +15",{petMaxHpBonus:15}),
    wheelNode("b2_guard",2,"b","b","守りの調教","ペットの被ダメージ −8%",{petDamageTakenMultiplier:0.92}),
    wheelNode("b3_hp2",3,"b","a","強健な体","ペットの最大HP +20",{petMaxHpBonus:20}),
    wheelNode("b3_guard2",3,"b","b","鉄壁の絆","ペットの被ダメージ −10%",{petDamageTakenMultiplier:0.9}),
    wheelNode("b_key",4,"b","","絆の回復","脱出時ペット全回復＋ペットXPボーナス",{extractPetBonus:true}),
    wheelNode("c2_track",2,"c","a","追跡の目","ペットの索敵範囲 +20%",{petTrackingRangeMultiplier:1.2}),
    wheelNode("c2_swift",2,"c","b","ペットの脚","ペットの移動速度 +6%",{petMoveSpeedMultiplier:1.06}),
    wheelNode("c3_track2",3,"c","a","広域索敵","ペットの索敵範囲 +25%",{petTrackingRangeMultiplier:1.25}),
    wheelNode("c3_endure",3,"c","b","長駆","ペットの最大HP +10・移動速度 +4%",{petMaxHpBonus:10,petMoveSpeedMultiplier:1.04}),
    wheelNode("c_key",4,"c","","群れの長","ペットの索敵範囲 +50%",{petTrackingRangeMultiplier:1.5})
  ]},
  farmer:{sectors:{a:"頑健",b:"採取",c:"農園"},nodes:[
    wheelNode("r1_hp",1,"a","a","体力","最大HP +5",{maxHpBonus:5}),
    wheelNode("r1_tough",1,"a","b","頑丈","被ダメージ −2%",{damageTakenMultiplier:.98}),
    wheelNode("r1_spd",1,"b","a","軽い足取り","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("r1_bag",1,"b","b","大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("r1_wgt",1,"c","a","丈夫な肩","重量上限 +2",{weightCapacityBonus:2}),
    wheelNode("r1_mp",1,"c","b","魔力","最大MP +10",{maxMpBonus:10}),
    wheelNode("a2_hp",2,"a","a","体力強化","最大HP +8",{maxHpBonus:8}),
    wheelNode("a2_guard",2,"a","b","土に生きる","被ダメージ −4%",{damageTakenMultiplier:.96}),
    wheelNode("a3_hp",3,"a","a","強健","最大HP +8",{maxHpBonus:8}),
    wheelNode("a3_guard",3,"a","b","不屈","被ダメージ −5%",{damageTakenMultiplier:.95}),
    wheelNode("a_key",4,"a","","大地の守り","被ダメージ −4%・最大HP +10",{damageTakenMultiplier:.96,maxHpBonus:10}),
    wheelNode("b2_gather",2,"b","a","採取の勘","採取・食料素材の追加獲得 +15%・種の入手率 +10%",{gatherBonus:.15,seedChanceBonus:.10}),
    wheelNode("b2_reveal",2,"b","b","目利き","調査速度 +0.3",{revealSpeedAdd:.3}),
    wheelNode("b3_gather",3,"b","a","豊作の手","採取・食料素材の追加獲得 +20%・種の入手率 +15%",{gatherBonus:.20,seedChanceBonus:.15}),
    wheelNode("b3_bag",3,"b","b","特大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("b_key",4,"b","","豊穣","採取・食料素材の追加獲得 +25%・調査速度 +0.1・種の入手率 +25%",{gatherBonus:.25,revealSpeedAdd:.1,seedChanceBonus:.25}),
    wheelNode("c2_melee",2,"c","a","農具捌き","近接ダメージ +6%",{meleeDamageMultiplier:1.06}),
    wheelNode("c2_range",2,"c","b","間合い","近接射程 +4",{meleeRangeBonus:4}),
    wheelNode("c3_melee",3,"c","a","熟練の農具","近接ダメージ +8%",{meleeDamageMultiplier:1.08}),
    wheelNode("c3_heal",3,"c","b","食養生","回復効果 +15%",{healMultiplier:1.15}),
    wheelNode("c_key",4,"c","","農具の達人","近接ダメージ +10%・近接射程 +4",{meleeDamageMultiplier:1.1,meleeRangeBonus:4})
  ]},
  fisher:{sectors:{a:"早いアタリ",b:"大物狙い",c:"釣り場の勘"},nodes:[
    wheelNode("r1_hp",1,"a","a","体力","最大HP +5",{maxHpBonus:5}),
    wheelNode("r1_mp",1,"a","b","魔力","最大MP +10",{maxMpBonus:10}),
    wheelNode("r1_spd",1,"b","a","軽い足取り","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("r1_bag",1,"b","b","大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("r1_wait",1,"c","a","早い仕掛け","アタリまでの待ち時間 −5%",{fishingWaitMultiplier:0.95}),
    wheelNode("r1_wgt",1,"c","b","丈夫な肩","重量上限 +2",{weightCapacityBonus:2}),
    wheelNode("a2_wait",2,"a","a","早いアタリ","アタリまでの待ち時間 −10%",{fishingWaitMultiplier:0.9}),
    wheelNode("a2_patience",2,"a","b","辛抱強い待ち","アタリの猶予 +10%",{fishingBiteWindowMultiplier:1.1}),
    wheelNode("a3_wait2",3,"a","a","さらに早い仕掛け","アタリまでの待ち時間 −10%",{fishingWaitMultiplier:0.9}),
    wheelNode("a3_window",3,"a","b","長い猶予","アタリの猶予 +15%",{fishingBiteWindowMultiplier:1.15}),
    wheelNode("a_key",4,"a","","大物釣り","レアな魚（★3以上）を釣ったとき、もう1匹同じ魚が釣れる",{fishingRareDouble:true}),
    wheelNode("b2_sense",2,"b","a","大物の気配","アタリの猶予 +10%",{fishingBiteWindowMultiplier:1.1}),
    wheelNode("b2_luck",2,"b","b","釣り運","釣り上げ時、10%の確率でもう1匹釣れる",{fishingDoubleChance:0.1}),
    wheelNode("b3_aim",3,"b","a","大物狙い","釣り上げ時、15%の確率でもう1匹釣れる",{fishingDoubleChance:0.15}),
    wheelNode("b3_window2",3,"b","b","大物の読み","アタリの猶予 +15%",{fishingBiteWindowMultiplier:1.15}),
    wheelNode("b_key",4,"b","","釣り名人の勘","アタリまでの待ち時間 −30%",{fishingWaitMultiplier:0.7}),
    wheelNode("c2_walk",2,"c","a","釣り場歩き","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("c2_hp2",2,"c","b","釣り人の体力","最大HP +10",{maxHpBonus:10}),
    wheelNode("c3_luck2",3,"c","a","豊漁の予感","釣り上げ時、15%の確率でもう1匹釣れる",{fishingDoubleChance:0.15}),
    wheelNode("c3_wait3",3,"c","b","手早い仕掛け","アタリまでの待ち時間 −10%",{fishingWaitMultiplier:0.9}),
    wheelNode("c_key",4,"c","","豊漁","釣り上げ時、25%の確率でもう1匹釣れる",{fishingDoubleChance:0.25})
  ]},
  cook:{sectors:{a:"味付け",b:"手際",c:"食養生"},nodes:[
    wheelNode("r1_hp",1,"a","a","体力","最大HP +5",{maxHpBonus:5}),
    wheelNode("r1_mp",1,"a","b","魔力","最大MP +10",{maxMpBonus:10}),
    wheelNode("r1_spd",1,"b","a","軽い足取り","移動速度 +3%",{speedMultiplier:1.03}),
    wheelNode("r1_bag",1,"b","b","大袋","バッグ容量 +1",{backpackCapacityBonus:1}),
    wheelNode("r1_taste",1,"c","a","味見","料理の回復量 +5%",{healMultiplier:1.05}),
    wheelNode("r1_wgt",1,"c","b","丈夫な肩","重量上限 +2",{weightCapacityBonus:2}),
    wheelNode("a2_taste",2,"a","a","濃い味付け","料理の回復量 +10%",{healMultiplier:1.1}),
    wheelNode("a2_cost",2,"a","b","手際よく","クラフトコスト −5%",{craftCostMultiplier:0.95}),
    wheelNode("a3_taste2",3,"a","a","極上の味","料理の回復量 +15%",{healMultiplier:1.15}),
    wheelNode("a3_cost2",3,"a","b","節約の手際","クラフトコスト −10%",{craftCostMultiplier:0.9}),
    wheelNode("a_key",4,"a","","名料理人","料理の回復量 +20%・クラフトコスト −10%",{healMultiplier:1.2,craftCostMultiplier:0.9}),
    wheelNode("b2_batch",2,"b","a","手早い仕込み","クラフト生産数 +10%",{craftBatchMultiplier:1.1}),
    wheelNode("b2_buff",2,"b","b","保存の知恵","バフ持続 +25%",{buffDurationAdd:0.25}),
    wheelNode("b3_batch2",3,"b","a","大量調理","クラフト生産数 +15%",{craftBatchMultiplier:1.15}),
    wheelNode("b3_cost3",3,"b","b","無駄なく","クラフトコスト −10%",{craftCostMultiplier:0.9}),
    wheelNode("b_key",4,"b","","宴の腕前","料理の回復量 +20%・バフ持続 +50%",{healMultiplier:1.2,buffDurationAdd:0.5}),
    wheelNode("c2_care",2,"c","a","食養生","回復効果 +10%",{healMultiplier:1.1}),
    wheelNode("c2_guard",2,"c","b","胃袋の強さ","被ダメージ −3%",{damageTakenMultiplier:0.97}),
    wheelNode("c3_care2",3,"c","a","体に優しい味","料理の回復量 +15%",{healMultiplier:1.15}),
    wheelNode("c3_hp",3,"c","b","栄養満点","最大HP +10",{maxHpBonus:10}),
    wheelNode("c_key",4,"c","","滋養強壮","料理の回復量 +20%・最大HP +10",{healMultiplier:1.2,maxHpBonus:10})
  ]}
};
/* ===== S3b: ホイールグラフ生成 =====
   旧21ノードに座標・接続・ランクを割り当て、その外側へ生成クラスタを
   決定的（シード固定）に展開する。生成はロード毎に同じ結果になるため、
   セーブには {ノードID: ランク} だけを保存すればよい。 */
const WHEEL_SECTOR_ANGLES={a:-90,b:30,c:150};
const WHEEL_KEY_LABEL={maxHpBonus:"最大HP",maxMpBonus:"最大MP",backpackCapacityBonus:"バッグ容量",weightCapacityBonus:"重量上限",potionStackBonus:"薬スタック上限",ammoStackBonus:"弾薬スタック上限",aimConeBonus:"照準アシスト範囲",zoneDurationAdd:"ゾーン持続",decoyDurationAdd:"デコイ持続",petMaxHpBonus:"ペット最大HP",defenseUpReductionBonus:"防御バフ軽減",meleeRangeBonus:"近接リーチ",buffDurationAdd:"バフ持続",moveBuffDurationAdd:"移動バフ持続",revealSpeedAdd:"調査速度",lockedLootBonus:"追加戦利品率",throwableSaveChance:"投擲の節約",lockpickChance:"鍵の節約",weightPenaltyRelief:"重量ペナルティ軽減",seedChanceBonus:"種の入手率",gatherBonus:"採取ボーナス",speedMultiplier:"移動速度",meleeDamageMultiplier:"近接ダメージ",firearmDamageMultiplier:"銃器ダメージ",damageTakenMultiplier:"被ダメージ",lowHpDamageTakenMultiplier:"瀕死時の被ダメージ",dotTakenMultiplier:"毒・燃焼被ダメージ",contaminationMultiplier:"汚染ダメージ",detectionGainMultiplier:"検知の溜まり",noiseMultiplier:"発砲音",reloadMultiplier:"リロード時間",spreadMultiplier:"拡散",meleeSpecialCdMultiplier:"必殺技クールダウン",healMultiplier:"回復量",spellHealMultiplier:"回復魔法の回復量",spellPowerMultiplier:"魔法威力",mpRegenMultiplier:"MP自然回復",castTimeMultiplier:"詠唱時間",behaviorMpMultiplier:"行動パーツMP",burnDamageMultiplier:"燃焼ダメージ",zoneRadiusMultiplier:"ゾーン半径",petAttackMultiplier:"ペットの攻撃力",petAttackIntervalMultiplier:"ペットの攻撃間隔",petMoveSpeedMultiplier:"ペットの移動速度",petTrackingRangeMultiplier:"ペットの索敵範囲",petDamageTakenMultiplier:"ペットの被ダメージ",unseenDamageMultiplier:"未検知ダメージ",firearmWeightMultiplier:"銃器の重さ",craftCostMultiplier:"クラフトコスト",ammoCraftCostMultiplier:"弾薬クラフトコスト",craftBatchMultiplier:"クラフト生産数",ammoBatchMultiplier:"弾薬生産数",throwableDamageMultiplier:"投擲ダメージ",spellMpCostMultiplier:"呪文MPコスト",fishingWaitMultiplier:"アタリまでの待ち時間",fishingBiteWindowMultiplier:"アタリの猶予",fishingDoubleChance:"もう1匹釣れる確率"};
const WHEEL_TRAVEL_ADD={maxHpBonus:2,maxMpBonus:4,backpackCapacityBonus:1,weightCapacityBonus:1,petMaxHpBonus:4,meleeRangeBonus:1,revealSpeedAdd:.05,lockedLootBonus:.02,seedChanceBonus:.03,gatherBonus:.03,defenseUpReductionBonus:1,buffDurationAdd:.05,moveBuffDurationAdd:.05,aimConeBonus:.005,zoneDurationAdd:200,decoyDurationAdd:400,ammoStackBonus:5,weightPenaltyRelief:.05,throwableSaveChance:.05,lockpickChance:.05,fishingDoubleChance:.03};
const WHEEL_TRAVEL_MULT={speedMultiplier:1.01,damageTakenMultiplier:.99,detectionGainMultiplier:.99,healMultiplier:1.02,spellHealMultiplier:1.02,meleeDamageMultiplier:1.02,firearmDamageMultiplier:1.02,spellPowerMultiplier:1.02,petAttackMultiplier:1.02,petMoveSpeedMultiplier:1.01,petTrackingRangeMultiplier:1.03,unseenDamageMultiplier:1.02,reloadMultiplier:.99,castTimeMultiplier:.99,behaviorMpMultiplier:.99,meleeSpecialCdMultiplier:.99,petAttackIntervalMultiplier:.99,petDamageTakenMultiplier:.99,dotTakenMultiplier:.99,contaminationMultiplier:.99,noiseMultiplier:.98,burnDamageMultiplier:1.03,zoneRadiusMultiplier:1.02,mpRegenMultiplier:1.08,lowHpDamageTakenMultiplier:.99,spreadMultiplier:.99,firearmWeightMultiplier:.99,craftCostMultiplier:.99,ammoCraftCostMultiplier:.99,spellMpCostMultiplier:.99,craftBatchMultiplier:1.02,ammoBatchMultiplier:1.02,throwableDamageMultiplier:1.02,fishingWaitMultiplier:.99,fishingBiteWindowMultiplier:1.02};
const WHEEL_GENERIC_KEYS=["maxHpBonus","maxMpBonus","backpackCapacityBonus","weightCapacityBonus","speedMultiplier","damageTakenMultiplier","healMultiplier"];
function wheelTravelValue(key){
  if(WHEEL_TRAVEL_ADD[key]!==undefined)return WHEEL_TRAVEL_ADD[key];
  if(WHEEL_TRAVEL_MULT[key]!==undefined)return WHEEL_TRAVEL_MULT[key];
  return undefined;
}
function wheelIsMultKey(key){
  return WHEEL_TRAVEL_MULT[key]!==undefined;
}
function wheelFmtValue(v){
  return String(Math.round(v*1000)/1000);
}
function wheelEffectDesc(effects,maxRank){
  const parts=[];
  for(const [k,v] of Object.entries(effects||{})){
    const label=WHEEL_KEY_LABEL[k]||k;
    if(typeof v==="boolean"){parts.push(label);continue;}
    if(wheelIsMultKey(k)){
      const pct=Math.round(Math.abs(v-1)*1000)/10;
      parts.push(label+" "+(v>1?"+":"−")+pct+"%");
    }else if(k==="zoneDurationAdd"||k==="decoyDurationAdd"){
      parts.push(label+" +"+wheelFmtValue(v/1000)+"秒");
    }else{
      parts.push(label+" +"+wheelFmtValue(v));
    }
  }
  return parts.join("・")+((maxRank||1)>1?"（1ランク毎）":"");
}
function wheelHashSeed(text){
  let h=2166136261;
  for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}
  return h>>>0;
}
function wheelRng(seed){
  let a=seed>>>0;
  return function(){
    a=(a+0x6D2B79F5)>>>0;
    let t=a;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return ((t^(t>>>14))>>>0)/4294967296;
  };
}
function wheelPolar(angleDeg,radius){
  const rad=angleDeg*Math.PI/180;
  return {x:Math.round(radius*Math.cos(rad)),y:Math.round(radius*Math.sin(rad))};
}
/* ランク化の対象外（上限・確率・時間など、線形に積むと壊れるADDキー） */
const WHEEL_RANK_EXCLUDED_ADD=new Set(["potionStackBonus","ammoStackBonus","aimConeBonus","zoneDurationAdd","decoyDurationAdd","throwableSaveChance","lockpickChance","weightPenaltyRelief","fishingDoubleChance"]);
function wheelInnerRankable(node){
  if(!node||node.ring===4)return false;
  const entries=Object.entries(node.effects||{});
  if(!entries.length)return false;
  for(const [k,v] of entries){
    if(typeof v==="boolean")return false;
    if(WHEEL_RANK_EXCLUDED_ADD.has(k))return false;
  }
  return true;
}
function buildJobWheelGraph(classId,def){
  const rand=wheelRng(wheelHashSeed("efr-wheel:"+classId));
  const nodes=def.nodes;
  /* 開始領域（旧21ノード）のスナップショット。テーマ・最強値はここからだけ
     取る。生成済みノード（nodesへ追加済み）まで含めると、極致の1.5倍が
     次の極致へ複利で積み上がり、+25628.93msや−100%・Infinityになる
     （2026-12-20 きりあ指摘、全8750ノード中1175件が範囲超過だった）。 */
  const innerNodes=[...def.nodes];
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const link=(a,b)=>{
    const na=byId.get(a),nb=byId.get(b);
    if(!na||!nb||a===b)return;
    if(!na.links.includes(b))na.links.push(b);
    if(!nb.links.includes(a))nb.links.push(a);
  };
  /* --- 開始領域（旧21ノード）: 座標・接続・ランク --- */
  const innerAt=(ring,sector,col)=>nodes.find(n=>n.ring===ring&&n.sector===sector&&n.col===col);
  const keystoneOf=sector=>nodes.find(n=>n.ring===4&&n.sector===sector);
  const angleOf=n=>{
    const c=WHEEL_SECTOR_ANGLES[n.sector||"a"];
    return n.ring===4?c:c+(n.col==="b"?16:-16);
  };
  for(const n of nodes){
    const radius=n.ring===1?110:n.ring===2?185:n.ring===3?260:305;
    const p=wheelPolar(angleOf(n),radius);
    n.x=p.x;n.y=p.y;
    /* ランクを残すのは notable（リング3）のみ。travel（リング1・2）と
       キーストーンはランク1。notable も線形に積むと壊れる効果は1。 */
    n.maxRank=n.ring===3?(wheelInnerRankable(n)?5:1):1;
  }
  const ring1Sorted=[...nodes.filter(n=>n.ring===1)].sort((a,b)=>angleOf(a)-angleOf(b));
  ring1Sorted.forEach((n,i)=>{
    n.start=true;
    const next=ring1Sorted[(i+1)%ring1Sorted.length];
    link(n.id,next.id);
    const up=innerAt(2,n.sector,n.col);
    if(up)link(n.id,up.id);
  });
  for(const sector of ["a","b","c"]){
    for(const col of ["a","b"]){
      const other=col==="a"?"b":"a";
      const n2=innerAt(2,sector,col),n3=innerAt(3,sector,col);
      const n2o=innerAt(2,sector,other),n3o=innerAt(3,sector,other);
      const key=keystoneOf(sector);
      if(n2&&n3)link(n2.id,n3.id);
      if(n2&&n2o)link(n2.id,n2o.id);
      if(n3&&n3o)link(n3.id,n3o.id);
      if(n3&&key)link(n3.id,key.id);
    }
  }
  /* --- テーマプール（方向の色） --- */
  const themeKeys=sector=>{
    const set=new Set();
    for(const n of innerNodes){
      if(n.sector!==sector||n.ring<2)continue;
      for(const [k,v] of Object.entries(n.effects||{})){
        if(typeof v==="number"&&wheelTravelValue(k)!==undefined)set.add(k);
      }
    }
    return [...set];
  };
  const strongValue=key=>{
    let best=undefined;
    for(const n of innerNodes){
      const v=n.effects?.[key];
      if(typeof v!=="number")continue;
      if(best===undefined){best=v;continue;}
      if(wheelIsMultKey(key)){
        if(Math.abs(Math.log(v))>Math.abs(Math.log(best)))best=v;
      }else if(v>best)best=v;
    }
    return best;
  };
  const themes={a:themeKeys("a"),b:themeKeys("b"),c:themeKeys("c")};
  const allThemeKeys=[...new Set([...themes.a,...themes.b,...themes.c])];
  /* ブリード（他方向・汎用・経済の混入）は、その方向自身のテーマキー
     を含まないプールから引く。テーマと重なる汎用キーを混ぜると
     純度が水増しされるため、ここで必ず除外する。 */
  const bleedPoolFor=sector=>[
    ...WHEEL_GENERIC_KEYS.filter(k=>!themes[sector].includes(k)),
    ...allThemeKeys.filter(k=>!themes[sector].includes(k)),
    ...["craftCostMultiplier","craftBatchMultiplier"].filter(k=>!themes[sector].includes(k))
  ];
  const addGenNode=(id,sector,x,y,tier,effects,maxRank,name)=>{
    const node={id,ring:0,sector:sector||"",col:"",name:name||(WHEEL_KEY_LABEL[Object.keys(effects)[0]]||id),desc:wheelEffectDesc(effects,maxRank),effects,cost:1,maxRank:maxRank||1,tier:tier||"travel",x,y,links:[],start:false};
    nodes.push(node);
    byId.set(id,node);
    return node;
  };
  const radiusAtDepth=d=>300+(d-4)*40;
  /* --- セクター方向の枝分かれ木（V4） ---
     平行チェーンをやめ、1個のノードから外側へ伸びる枝の数で考える。
     開始領域のリング3ノードを根として、各ノードが基本1本・多くて
     3本の子を外側へ伸ばす。枝分かれは決定的な抽選で決め、外側の
     リングほどノードが増える（外周が増えてく形）。深度は21段
     （旧チェーンの深度5〜25に相当）。レベル4・9・14・19は
     notable（ランク5）、レベル21はそのセクターの「〜の極致」
     （キーストーン級・ランク1）。横の繋がりは、同じレベルの
     隣り合うノード同士をたまに直接結ぶ（系統的なはしごではなく、
     時々の橋渡し）。横木（ラング）はノードとしては廃止し、この
     横の繋がりに置き換える。 */
  const TREE_LEVELS=21;
  const NOTABLE_LEVELS=new Set([4,9,14,19]);
  /* レベルごとのノード数（方向あたりの固定スケジュール）。外側の
     リングほど多くなるよう滑らかに増やす。方向あたり合計271ノード
     （3方向で813。開始領域21＋楔20＋経済15＋橋6と合わせて1職
     875ノード）。職ごとに同じ数になる。抽選が決めるのは「どの親が
     2〜3本の子を持つか」と角度だけ（親ごとの抽選だけだと、初期の
     当たり外れが複利で効いて職ごとに数百ノードもばらつくため）。 */
  const TREE_LEVEL_COUNTS=[2,3,3,3,4,5,5,6,7,8,9,11,12,14,16,19,21,25,28,33,37];
  const LATERAL_LINK_CHANCE=0.08;
  const LATERAL_MAX_GAP_DEG=15;
  const radiusAtLevel=lv=>300+lv*40;
  const normAngle=a=>((a%360)+360)%360;
  const angDiff=(a,b)=>{const d=Math.abs(normAngle(a)-normAngle(b));return Math.min(d,360-d);};
  const reflectIntoSector=(angle,center)=>{
    const span=58;
    let rel=((angle-center+540)%360)-180;
    if(rel>span)rel=2*span-rel;
    else if(rel<-span)rel=-2*span-rel;
    return center+rel;
  };
  const treeDescs={a:[],b:[],c:[]};
  const treeByLevel=[];
  for(let lv=0;lv<=TREE_LEVELS;lv++)treeByLevel.push([]);
  const usedTreeXY=new Set();
  const placeTreeXY=(angle,radius)=>{
    let a=angle;
    for(let tries=0;tries<12;tries++){
      const p=wheelPolar(a,radius);
      const key=p.x+","+p.y;
      if(!usedTreeXY.has(key)){usedTreeXY.add(key);return p;}
      a+=3;
    }
    const p=wheelPolar(a,radius);
    usedTreeXY.add(p.x+","+p.y);
    return p;
  };
  const treeSeq={};
  const nearestTreeNode=(sector,level,angleDeg)=>{
    let best=null,bestD=Infinity;
    for(const n of treeDescs[sector]){
      if(n.level!==level)continue;
      const d=angDiff(n.angle,angleDeg);
      if(d<bestD){bestD=d;best=n;}
    }
    return best;
  };
  for(const sector of ["a","b","c"]){
    const center=WHEEL_SECTOR_ANGLES[sector];
    let frontier=[];
    for(const col of ["a","b"]){
      const root=innerAt(3,sector,col);
      if(root)frontier.push({id:root.id,angle:angleOf(root)});
    }
    for(let lv=1;lv<=TREE_LEVELS;lv++){
      const target=TREE_LEVEL_COUNTS[lv-1];
      const parents=[...frontier];
      /* 親をシャッフルし、余り分の子を先頭から割り当てる。 */
      const order=parents.map((p,i)=>i);
      for(let i=order.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));const t=order[i];order[i]=order[j];order[j]=t;}
      const extra=target-parents.length;
      /* 3本の子を持つ親は、余りが2以上あるレベルのうち約4割で1人だけ。
         残りの余りは2本の子を持つ親に割り当てる。 */
      const three=(extra>=2&&rand()<0.4)?1:0;
      const two=Math.max(0,extra-three*2);
      const kidsByParent=new Map(parents.map(p=>[p.id,1]));
      for(let k=0;k<three;k++)kidsByParent.set(parents[order[k]].id,3);
      for(let k=0;k<two;k++)kidsByParent.set(parents[order[three+k]].id,2);
      const next=[];
      for(const parent of parents){
        const kids=kidsByParent.get(parent.id)||1;
        /* 子の角度の広がり：扇形がセクターの端まで届くよう、2本は
           ±12°、3本は±16°に広げる（狭いままだと隣の方向との隙間が
           空きすぎて境界をまたぐ繋がりが生まれない）。さらに中心から
           離れている枝ほど外側へ流れるドリフトを足し、扇形が端まで
           届くようにする。 */
        const spread=kids===1?0:kids===2?12:16;
        const lean=(parent.angle-center)/58;
        const drift=lean*5;
        for(let k=0;k<kids;k++){
          const off=kids===1?0:(k-(kids-1)/2)*spread;
          const angle=reflectIntoSector(parent.angle+off+drift+(rand()*8-4),center);
          const p=placeTreeXY(angle,radiusAtLevel(lv));
          const isTip=lv===TREE_LEVELS;
          const isNotable=NOTABLE_LEVELS.has(lv);
          const prefix=isTip?"x":isNotable?"T":"t";
          const seqKey=sector+prefix+lv;
          const seq=treeSeq[seqKey]=(treeSeq[seqKey]||0)+1;
          const id=sector+prefix+lv+"_"+(seq-1);
          const desc={id,sector,level:lv,angle,x:p.x,y:p.y,parentId:parent.id,
            tier:isTip?"keystone":isNotable?"notable":"travel",
            rank:isTip?1:isNotable?5:1,bleed:false};
          treeDescs[sector].push(desc);
          treeByLevel[lv].push(desc);
          next.push({id,angle});
        }
      }
      frontier=next;
      if(!frontier.length)break;
    }
  }
  /* 効果の割り当て（V3と同じ考え方：ブリードはポイント量のクォータで
     配分し、浅い側に寄せる。奥ほどテーマ色が濃くなる）。 */
  const assignBleed=(group,share)=>{
    const total=group.reduce((s,n)=>s+n.rank,0);
    const quota=Math.round(total*share);
    const scored=group.map(n=>({n,score:rand()+n.level*.02})).sort((a,b)=>a.score-b.score);
    let acc=0;
    for(const {n} of scored){
      if(acc>=quota)break;
      n.bleed=true;
      acc+=n.rank;
    }
  };
  for(const sector of ["a","b","c"]){
    const theme=themes[sector].length?themes[sector]:WHEEL_GENERIC_KEYS;
    const bleed=bleedPoolFor(sector);
    const descs=treeDescs[sector];
    assignBleed(descs.filter(n=>n.tier==="travel"),.35);
    assignBleed(descs.filter(n=>n.tier==="notable"),.30);
    const keyFor=n=>{
      const pool=n.bleed?bleed:theme;
      return pool[Math.floor(rand()*pool.length)];
    };
    for(const n of descs){
      if(n.tier==="keystone"){
        const prominence=k=>{
          const v=strongValue(k);
          if(v===undefined)return 0;
          return wheelIsMultKey(k)?Math.abs(Math.log(v))*50:v;
        };
        const sorted=[...theme].sort((x,y)=>prominence(y)-prominence(x));
        const pk=sorted[0]||theme[0];
        const sk=sorted.find(k=>k!==pk);
        const effects={};
        const pv=strongValue(pk);
        if(pv!==undefined)effects[pk]=wheelIsMultKey(pk)?Math.round(Math.pow(pv,1.5)*1000)/1000:Math.round(pv*1.5*100)/100;
        if(sk){
          const sv=strongValue(sk);
          if(sv!==undefined)effects[sk]=sv;
        }
        addGenNode(n.id,sector,n.x,n.y,"keystone",effects,1,(def.sectors?.[sector]||sector)+"の極致");
      }else if(n.tier==="notable"){
        const k=keyFor(n);
        const sv=strongValue(k);
        const effects={};
        effects[k]=sv!==undefined?sv:wheelTravelValue(k);
        addGenNode(n.id,sector,n.x,n.y,"notable",effects,5,"大いなる"+(WHEEL_KEY_LABEL[k]||k));
      }else{
        const k=keyFor(n);
        const effects={};
        effects[k]=wheelTravelValue(k);
        addGenNode(n.id,sector,n.x,n.y,"travel",effects,n.rank);
      }
    }
    for(const n of descs)link(n.parentId,n.id);
  }
  /* 横の繋がり：同じレベルの隣り合うノード同士をたまに直接結ぶ。
     角度でソートして隣同士だけを見る（セクターの境界をまたぐ隣同士も
     含む）。角度が離れすぎている組は結ばない。 */
  for(let lv=1;lv<=TREE_LEVELS;lv++){
    const levelNodes=[...treeByLevel[lv]].sort((a,b)=>normAngle(a.angle)-normAngle(b.angle));
    for(let i=0;i<levelNodes.length;i++){
      const a=levelNodes[i];
      const b=levelNodes[(i+1)%levelNodes.length];
      if(a===b)continue;
      if(angDiff(a.angle,b.angle)>LATERAL_MAX_GAP_DEG)continue;
      if(rand()<LATERAL_LINK_CHANCE)link(a.id,b.id);
    }
  }
  /* 方向の境界をまたぐ横の繋がり：各境界・各レベルで、境界に最も
     近い両側のツリーノード同士をたまに結ぶ（隣の方角への橋渡し）。 */
  for(const [bisector,s1,s2] of [[-30,"a","b"],[90,"b","c"],[210,"c","a"]]){
    for(let lv=1;lv<=TREE_LEVELS;lv++){
      const n1=nearestTreeNode(s1,lv,bisector);
      const n2=nearestTreeNode(s2,lv,bisector);
      if(!n1||!n2)continue;
      if(angDiff(n1.angle,n2.angle)>25)continue;
      if(rand()<0.3)link(n1.id,n2.id);
    }
  }
  /* --- 汎用ウェッジ（方向に属さない自由枠） --- */
  const ring1ByAngle=ring1Sorted.map(n=>({id:n.id,angle:((angleOf(n)%360)+360)%360}));
  const nearestRing1=(angleDeg,count)=>{
    const a=((angleDeg%360)+360)%360;
    return [...ring1ByAngle].sort((x,y)=>{
      const dx=Math.min(Math.abs(x.angle-a),360-Math.abs(x.angle-a));
      const dy=Math.min(Math.abs(y.angle-a),360-Math.abs(y.angle-a));
      return dx-dy;
    }).slice(0,count).map(e=>e.id);
  };
  [-30,210].forEach((wedge,wi)=>{
    let prevId=null;
    for(let i=0;i<10;i++){
      const angle=wedge+(rand()*6-3);
      const p=wheelPolar(angle,200+i*40);
      const k=WHEEL_GENERIC_KEYS[Math.floor(rand()*WHEEL_GENERIC_KEYS.length)];
      const effects={};
      effects[k]=wheelTravelValue(k);
      const id="gen"+wi+"_"+i;
      addGenNode(id,"",p.x,p.y,"travel",effects,1);
      if(prevId)link(prevId,id);
      prevId=id;
    }
    for(const rid of nearestRing1(wedge,2))link(rid,"gen"+wi+"_0");
  });
  /* --- 経済クラスタ（90°方向のチェーン） --- */
  const ecoSpecs=(()=>{
    const C={effects:{craftCostMultiplier:.97},maxRank:1,tier:"travel"};
    const B={effects:{craftBatchMultiplier:1.06},maxRank:1,tier:"travel"};
    const C2={effects:{craftCostMultiplier:.96},maxRank:1,tier:"travel"};
    const B2={effects:{craftBatchMultiplier:1.08},maxRank:1,tier:"travel"};
    let mid,note;
    if(classId==="gunner"){
      mid=[{effects:{ammoCraftCostMultiplier:.96},maxRank:1,tier:"travel"},{effects:{ammoBatchMultiplier:1.08},maxRank:1,tier:"travel"}];
      note={effects:{ammoBatchMultiplier:1.25,ammoCraftCostMultiplier:.9},maxRank:1,tier:"notable"};
    }else if(classId==="alchemist"){
      mid=[{effects:{throwableDamageMultiplier:1.05},maxRank:1,tier:"travel"},{effects:{throwableDamageMultiplier:1.05},maxRank:1,tier:"travel"}];
      note={effects:{craftCostMultiplier:.92,throwableDamageMultiplier:1.15},maxRank:1,tier:"notable"};
    }else if(classId==="mage"){
      mid=[{effects:{spellMpCostMultiplier:.97},maxRank:1,tier:"travel"},{effects:{spellMpCostMultiplier:.96},maxRank:1,tier:"travel"}];
      note={effects:{spellMpCostMultiplier:.9},maxRank:1,tier:"notable"};
    }else{
      mid=[C2,B2];
      note={effects:{craftCostMultiplier:.92,craftBatchMultiplier:1.2},maxRank:1,tier:"notable"};
    }
    return [C,B,mid[0],C,B2,mid[1],C,B,note,C2,B,C,B2,mid[0],C];
  })();
  {
    let prevId=null;
    ecoSpecs.forEach((spec,i)=>{
      const d=6+i;
      const angle=90+(rand()*6-3);
      const p=wheelPolar(angle,radiusAtDepth(d));
      const id="eco_"+i;
      addGenNode(id,"",p.x,p.y,spec.tier||"travel",spec.effects,spec.maxRank);
      if(prevId)link(prevId,id);
      prevId=id;
    });
    const bIn=innerAt(2,"b","b"),cIn=innerAt(2,"c","a");
    if(bIn)link(bIn.id,"eco_0");
    if(cIn)link(cIn.id,"eco_0");
  }
  /* --- 橋ノード（方向の境界で隣方向とつながる） --- */
  [[-30,"a","b"],[90,"b","c"],[210,"c","a"]].forEach(([bisector,s1,s2],bi)=>{
    for(const lv of [7,15]){
      const d=lv+4; /* 旧深度11・19。IDはV3と同じ br{bi}_{d} を保つ */
      const p=wheelPolar(bisector+(rand()*4-2),radiusAtLevel(lv));
      const pool=rand()<.5?themes[s1]:themes[s2];
      const k=(pool&&pool.length?pool:WHEEL_GENERIC_KEYS)[Math.floor(rand()*(pool&&pool.length?pool.length:WHEEL_GENERIC_KEYS.length))];
      const effects={};
      effects[k]=wheelTravelValue(k);
      const id="br"+bi+"_"+d;
      addGenNode(id,"",p.x,p.y,"travel",effects,1);
      /* 橋は境界に最も近い両側のツリーノードへつなぐ。 */
      const near1=nearestTreeNode(s1,lv,bisector);
      const near2=nearestTreeNode(s2,lv,bisector);
      if(near1)link(near1.id,id);
      if(near2)link(near2.id,id);
    }
  });
  /* --- 配置の均等化（見た目だけ。接続・コスト・IDは不変） ---
     子の角度はランダムウォークで決まるため、同じレベルのノードが
     角度方向に固まったり空いたりして輪郭が歪む。生成後に、セクター×
     レベルごとに現在の角度順を保ったまま扇形内へ等間隔で再配置し、
     同心円の綺麗な円にする。乱数は消費しないので生成結果の他の部分
     （効果・接続）は一切変わらない。扇形の半幅はレベルが深いほど
     広げ、最外周で境界（±60°）の手前58°まで使う。 */
  for(const sector of ["a","b","c"]){
    const center=WHEEL_SECTOR_ANGLES[sector];
    for(let lv=1;lv<=TREE_LEVELS;lv++){
      const descs=treeDescs[sector].filter(n=>n.level===lv)
        .sort((p,q)=>((p.angle-center+540)%360)-((q.angle-center+540)%360));
      if(!descs.length)continue;
      const half=Math.min(58,14+lv*2.2);
      descs.forEach((n,i)=>{
        const angle=descs.length===1?center
          :center-half+(2*half)*i/(descs.length-1);
        const p=wheelPolar(angle,radiusAtLevel(lv));
        n.angle=angle;n.x=p.x;n.y=p.y;
        const node=byId.get(n.id);
        if(node){node.x=p.x;node.y=p.y;}
      });
    }
  }
  /* ウェッジ・経済・橋は境界方向へ真っ直ぐ放射させる（角度の乱数
     ぶれを座標だけ取り除く。半径は生成時のまま）。 */
  const straighten=(id,angle,radius)=>{
    const node=byId.get(id);
    if(!node)return;
    const p=wheelPolar(angle,radius);
    node.x=p.x;node.y=p.y;
  };
  [-30,210].forEach((wedge,wi)=>{
    for(let i=0;i<10;i++)straighten("gen"+wi+"_"+i,wedge,200+i*40);
  });
  for(let i=0;i<ecoSpecs.length;i++)straighten("eco_"+i,90,radiusAtDepth(6+i));
  [[-30,0],[90,1],[210,2]].forEach(([bisector,bi])=>{
    for(const lv of [7,15])straighten("br"+bi+"_"+(lv+4),bisector,radiusAtLevel(lv));
  });
}
for(const classId of Object.keys(JOB_WHEELS)){
  buildJobWheelGraph(classId,JOB_WHEELS[classId]);
}
const WHEEL_ADD_KEYS=["maxHpBonus","maxMpBonus","backpackCapacityBonus","weightCapacityBonus","potionStackBonus","ammoStackBonus","aimConeBonus","zoneDurationAdd","decoyDurationAdd","petMaxHpBonus","defenseUpReductionBonus","meleeRangeBonus","buffDurationAdd","moveBuffDurationAdd","revealSpeedAdd","lockedLootBonus","throwableSaveChance","lockpickChance","weightPenaltyRelief","seedChanceBonus","gatherBonus","fishingDoubleChance"];
const WHEEL_MULT_KEYS=["speedMultiplier","meleeDamageMultiplier","firearmDamageMultiplier","damageTakenMultiplier","lowHpDamageTakenMultiplier","dotTakenMultiplier","contaminationMultiplier","detectionGainMultiplier","noiseMultiplier","reloadMultiplier","spreadMultiplier","meleeSpecialCdMultiplier","healMultiplier","spellHealMultiplier","spellPowerMultiplier","mpRegenMultiplier","castTimeMultiplier","behaviorMpMultiplier","burnDamageMultiplier","zoneRadiusMultiplier","petAttackMultiplier","petAttackIntervalMultiplier","petMoveSpeedMultiplier","petTrackingRangeMultiplier","petDamageTakenMultiplier","unseenDamageMultiplier","firearmWeightMultiplier","craftCostMultiplier","ammoCraftCostMultiplier","craftBatchMultiplier","ammoBatchMultiplier","throwableDamageMultiplier","spellMpCostMultiplier","fishingWaitMultiplier","fishingBiteWindowMultiplier"];
const WHEEL_FLAG_KEYS=["molotovIgnite","undyingElixir","smokeScreen","meleeChain","detectionFreezeOnSpecial","meteorMastery","supportAura","petReviveOnce","extractPetBonus","mpRegenMissingScaling","focusFire","dualWieldTwoHanded","fishingRareDouble"];
function defaultWheelEffects(){
  const fx={};
  for(const k of WHEEL_ADD_KEYS)fx[k]=0;
  for(const k of WHEEL_MULT_KEYS)fx[k]=1;
  for(const k of WHEEL_FLAG_KEYS)fx[k]=false;
  return fx;
}
let wheelFxCache={key:"",fx:null};
function wheelRankOf(job,nodeId){
  const v=job?.wheel?.[nodeId];
  if(v===true)return 1;
  const n=Math.floor(Number(v)||0);
  return n>0?n:0;
}
function jobWheelEffects(classId){
  const id=JOB_IDS.includes(classId)?classId:(save?.player?.classId||"melee");
  const wheel=save?.player?.jobs?.[id]?.wheel||{};
  const cacheKey=id+"|"+Object.entries(wheel).filter(([,v])=>v).map(([k,v])=>k+":"+wheelRankOf({wheel},k)).sort().join(",");
  if(wheelFxCache.key===cacheKey&&wheelFxCache.fx)return wheelFxCache.fx;
  const fx=defaultWheelEffects();
  const def=JOB_WHEELS[id];
  if(def){
    for(const node of def.nodes){
      const rank=wheelRankOf({wheel},node.id);
      if(!rank||!node.effects)continue;
      const r=Math.min(rank,node.maxRank||1);
      for(const [k,v] of Object.entries(node.effects)){
        if(typeof v==="boolean"){if(v)fx[k]=true;}
        else if(WHEEL_MULT_KEYS.includes(k))fx[k]=(fx[k]??1)*Math.pow(v,r);
        else fx[k]=(fx[k]??0)+v*r;
      }
    }
  }
  /* 乗算スタッキングの安全弁（監査F所見：拡大前に上限／下限を入れる） */
  fx.throwableSaveChance=Math.min(0.6,fx.throwableSaveChance);
  fx.lockpickChance=Math.min(0.6,fx.lockpickChance);
  fx.weightPenaltyRelief=Math.min(0.85,fx.weightPenaltyRelief);
  fx.damageTakenMultiplier=Math.max(0.6,fx.damageTakenMultiplier);
  fx.lowHpDamageTakenMultiplier=Math.max(0.5,fx.lowHpDamageTakenMultiplier);
  fx.petDamageTakenMultiplier=Math.max(0.5,fx.petDamageTakenMultiplier);
  fx.dotTakenMultiplier=Math.max(0.4,fx.dotTakenMultiplier);
  fx.contaminationMultiplier=Math.max(0.4,fx.contaminationMultiplier);
  fx.detectionGainMultiplier=Math.max(0.35,fx.detectionGainMultiplier);
  fx.noiseMultiplier=Math.max(0.3,fx.noiseMultiplier);
  fx.castTimeMultiplier=Math.max(0.4,fx.castTimeMultiplier);
  fx.reloadMultiplier=Math.max(0.4,fx.reloadMultiplier);
  fx.behaviorMpMultiplier=Math.max(0.4,fx.behaviorMpMultiplier);
  fx.meleeSpecialCdMultiplier=Math.max(0.4,fx.meleeSpecialCdMultiplier);
  fx.petAttackIntervalMultiplier=Math.max(0.4,fx.petAttackIntervalMultiplier);
  fx.spreadMultiplier=Math.max(0.4,fx.spreadMultiplier);
  fx.firearmWeightMultiplier=Math.max(0.4,fx.firearmWeightMultiplier);
  fx.mpRegenMultiplier=Math.min(4,fx.mpRegenMultiplier);
  fx.speedMultiplier=Math.min(1.3,fx.speedMultiplier);
  fx.healMultiplier=Math.min(2.5,fx.healMultiplier);
  fx.spellHealMultiplier=Math.min(2.5,fx.spellHealMultiplier);
  fx.meleeDamageMultiplier=Math.min(3,fx.meleeDamageMultiplier);
  fx.firearmDamageMultiplier=Math.min(3,fx.firearmDamageMultiplier);
  fx.spellPowerMultiplier=Math.min(3,fx.spellPowerMultiplier);
  fx.petAttackMultiplier=Math.min(3,fx.petAttackMultiplier);
  fx.unseenDamageMultiplier=Math.min(3,fx.unseenDamageMultiplier);
  fx.burnDamageMultiplier=Math.min(2.5,fx.burnDamageMultiplier);
  fx.zoneRadiusMultiplier=Math.min(2.5,fx.zoneRadiusMultiplier);
  fx.craftCostMultiplier=Math.max(0.5,fx.craftCostMultiplier);
  fx.ammoCraftCostMultiplier=Math.max(0.5,fx.ammoCraftCostMultiplier);
  fx.spellMpCostMultiplier=Math.max(0.5,fx.spellMpCostMultiplier);
  fx.craftBatchMultiplier=Math.min(3,fx.craftBatchMultiplier);
  fx.ammoBatchMultiplier=Math.min(3,fx.ammoBatchMultiplier);
  fx.throwableDamageMultiplier=Math.min(3,fx.throwableDamageMultiplier);
  fx.fishingWaitMultiplier=Math.max(0.4,fx.fishingWaitMultiplier);
  fx.fishingBiteWindowMultiplier=Math.min(2.5,fx.fishingBiteWindowMultiplier);
  fx.fishingDoubleChance=Math.min(0.6,fx.fishingDoubleChance);
  wheelFxCache={key:cacheKey,fx};
  return fx;
}
function jobNodeById(classId,nodeId){
  return JOB_WHEELS[classId]?.nodes.find(n=>n.id===nodeId)||null;
}
/* グラフの隣接リスト（ハブのエッジ描画用に prereqs 名で互換を保つ） */
function jobNodePrereqs(classId,node){
  if(!node)return [];
  return Array.isArray(node.links)?[...node.links]:[];
}
function canTakeJobNode(classId,nodeId){
  const job=save?.player?.jobs?.[classId];
  const node=jobNodeById(classId,nodeId);
  if(!job||!node)return {ok:false,reason:"invalid"};
  const rank=wheelRankOf(job,nodeId);
  if(rank>=(node.maxRank||1))return {ok:false,reason:"maxrank"};
  if(rank===0){
    const connected=node.start||(node.links||[]).some(id=>wheelRankOf(job,id)>0);
    if(!connected)return {ok:false,reason:"prereq"};
  }
  if((Number(job.points)||0)<1)return {ok:false,reason:"points"};
  return {ok:true};
}
function takeJobNode(classId,nodeId){
  if(!canTakeJobNode(classId,nodeId).ok)return false;
  const job=save.player.jobs[classId];
  if(!job.wheel||typeof job.wheel!=="object")job.wheel={};
  job.wheel[nodeId]=wheelRankOf(job,nodeId)+1;
  job.points=Math.max(0,(Number(job.points)||0)-1);
  syncJobMirror();
  persist();
  return true;
}

/* ===== S5: リスペック（設計書 §5） =====
   職業単位で全ノード一括リセット。ポイント全額返還、レベル・XP不変。
   コストは save.currency で 5000 + 1000×その職業のLv。回数制限・値上がりなし。 */
function respecCostForJob(classId){
  const job=save?.player?.jobs?.[classId];
  if(!job)return 0;
  return 5000+1000*Math.max(1,Number(job.level)||1);
}
function respecJobWheel(classId){
  const job=save?.player?.jobs?.[classId];
  if(!job||!job.wheel)return false;
  const def=JOB_WHEELS[classId];
  if(!def)return false;
  const owned=def.nodes.filter(n=>wheelRankOf(job,n.id)>0);
  if(!owned.length)return false;
  const cost=respecCostForJob(classId);
  if((Number(save.currency)||0)<cost)return false;
  let refund=0;
  for(const n of owned)refund+=wheelRankOf(job,n.id);
  save.currency=(Number(save.currency)||0)-cost;
  job.points=(Number(job.points)||0)+refund;
  job.wheel={};
  syncJobMirror();
  persist();
  return true;
}

function characterSkillLevel(key){
  return Math.max(
    0,
    Math.min(
      CHARACTER_SKILLS[key]?.max||0,
      Number(save.player?.skills?.[key]||0)
    )
  );
}

function spendCharacterSkill(key){
  const skill=CHARACTER_SKILLS[key];

  if(!skill)return false;

  const p=save.player;
  p.skills=p.skills||{};

  const lv=characterSkillLevel(key);

  // ポイントの実体は現在職業の jobs[classId].points（S1）。
  const job=currentJob();

  if((job?.points||0)<=0){
    logMessage("スキルポイントがありません");
    return false;
  }

  if(lv>=skill.max){
    logMessage(skill.name+"は最大レベルです");
    return false;
  }

  p.skills[key]=lv+1;
  job.points--;
  syncJobMirror();

  applyCharacterGrowth();
  persist();

  logMessage(
    skill.name+"をLv."+(lv+1)+"にしました"
  );

  return true;
}

// 最大MPの正本はこの1式だけ：基礎100＋クラス基礎行＋技能magic×10＋
// ホイールmaxMpBonus＋装備オプションmaxMpBonus。
// 拠点表示（applyCharacterGrowth）とレイド開始（applyEFRClassBonuses）の
// 両方がこれを使う。以前は2式が競合し、後者が前者を上書きするため
// レイド中だけ技能・装備分が黙って消えていた（監査F-3）。
function computePlayerMaxMP(){
  const skills=save.player?.skills||{};
  const wheelFx=jobWheelEffects();
  const optBonuses=
    window.EFREquipmentOptions?.statBonuses?.() ||
    {maxHpBonus:0,maxMpBonus:0};
  const classState={};
  window.EFRMagic?.applyClassPlayerBonuses?.(classState,save);
  const classBonus=Number(classState.classBonus?.maxMPBonus||0)||0;

  return (
    100+
    classBonus+
    Math.max(0,Number(skills.magic||0))*10+
    (Number(wheelFx.maxMpBonus)||0)+
    (Number(optBonuses.maxMpBonus)||0)
  );
}

function applyCharacterGrowth(){
  const skills=save.player?.skills||{};
  const wheelFx=jobWheelEffects();

  // 装備オプション（体力増強・大容量）の合算ボーナス
  const optBonuses=
    window.EFREquipmentOptions?.statBonuses?.() ||
    {maxHpBonus:0,maxMpBonus:0};

  player.baseMaxHp=
    100+
    Math.max(0,Number(skills.survival||0))*5+
    wheelFx.maxHpBonus+
    (optBonuses.maxHpBonus||0);
  player.maxHp=player.baseMaxHp;

  player.baseMaxMP=100;
  player.maxMP=computePlayerMaxMP();

  player.baseBackpackCapacity=4;

  refreshBackpackCapacity();
  applySurvivalMaxHp();

  if(player.hp>player.maxHp){
    player.hp=player.maxHp;
  }

  if(player.mp>player.maxMP){
    player.mp=player.maxMP;
  }
}

// 農具（農家の熟練対象）。誰でも装備できるが、農家だけダメージが伸びる。
const FARM_TOOL_NAMES=Object.freeze(["スコップ","鎌","草刈り鎌","斧"]);

function characterWeaponDamage(weapon){
  let multiplier=1;
  const skills=save.player?.skills||{};

  if(weapon?.kind==="firearm"){
    multiplier+=
      Math.max(0,Number(skills.gunPower||0))*0.05;
  }else{
    multiplier+=
      Math.max(0,Number(skills.meleePower||0))*0.06;
  }

  const bonus=player.classBonus||{};

  if(weapon?.kind==="firearm"){
    multiplier*=bonus.firearmDamageMultiplier||1;
  }else{
    multiplier*=bonus.meleeDamageMultiplier||1;
  }

  // 農家は農具（スコップ・鎌・草刈り鎌・斧）で熟練ボーナスを得る。
  if(
    currentJobId()==="farmer"&&
    weapon?.kind==="weapon"&&
    FARM_TOOL_NAMES.includes(String(weapon?.name||""))
  ){
    multiplier*=1.25;
  }

  return weapon.damage*multiplier;
}

function baseStorageCapacity(){
  const capacity=Number(window.EFRBaseCore?.storageCapacity?.());
  return Number.isFinite(capacity)&&capacity>0?capacity:24;
}

function gainBaseProgress(amount){
  save.base=save.base || {level:1,xp:0,facilities:{}};

  save.base.facilities=Object.assign({
    storage:1,
    workshop:1,
    medical:1,
    workbench:1
  },save.base.facilities||{});

  save.base.xp=(save.base.xp||0)+Math.max(0,amount||0);

  const thresholds=[0,50,125,225,350];

  while(
    save.base.level<5 &&
    save.base.xp>=thresholds[save.base.level]
  ){
    save.base.level++;
  }
}

function randomSeed(){
  return Math.floor(Math.random()*2147483647);
}

function mulberry32(seed){
  return function(){
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15,t | 1);
    t ^= t + Math.imul(t ^ t >>> 7,t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function rectHitCircle(c,r){
  const nx=Math.max(r.x,Math.min(c.x,r.x+r.w));
  const ny=Math.max(r.y,Math.min(c.y,r.y+r.h));
  return Math.hypot(c.x-nx,c.y-ny)<c.r;
}

function pointInRect(x,y,r){
  return x>r.x && x<r.x+r.w && y>r.y && y<r.y+r.h;
}

const PLAYER_VISION_RANGE=300;
const PLAYER_VISION_ANGLE=Math.PI*0.62;

const ENEMY_VISION_RANGE=280;
const ENEMY_VISION_ANGLE=Math.PI*0.55;

function angleDifference(a,b){
  let d=a-b;

  while(d>Math.PI)d-=Math.PI*2;
  while(d<-Math.PI)d+=Math.PI*2;

  return Math.abs(d);
}

function hasLineOfSight(from,to){
  // 遮蔽判定の実体は efr_stealth.js の segmentBlocked（検証対象）。
  // 壁・建物・木・障害物・フェンス・バリケードが視線を切る。
  const stealth=window.EFRStealth;
  if(stealth?.segmentBlocked){
    return !stealth.segmentBlocked(
      from,
      to,
      point=>blocked({x:point.x,y:point.y,r:0,cover:true})
    );
  }

  const dx=to.x-from.x;
  const dy=to.y-from.y;
  const distance=Math.hypot(dx,dy);

  if(distance<=1)return true;

  const steps=Math.ceil(distance/3);

  for(let i=1;i<steps;i++){
    const t=i/steps;

    const x=from.x+dx*t;
    const y=from.y+dy*t;

    if(blocked({
      x,
      y,
      r:0,
      cover:true
    })){
      return false;
    }
  }

  return true;
}

function inVision(from,target,range,angle){
  const dx=target.x-from.x;
  const dy=target.y-from.y;
  const distance=Math.hypot(dx,dy);

  if(distance>range)return false;

  const facingAngle=Math.atan2(
    from.facingY,
    from.facingX
  );

  const targetAngle=Math.atan2(dy,dx);

  if(angleDifference(facingAngle,targetAngle)>angle/2){
    return false;
  }

  return hasLineOfSight(from,target);
}

function playerCanSeeEnemy(enemy){
  const nearRange=player.r*3;
  const nearDx=enemy.x-player.x;
  const nearDy=enemy.y-player.y;
  const nearDistance=Math.hypot(nearDx,nearDy);

  if(nearDistance<=nearRange && hasLineOfSight(player,enemy)){
    return true;
  }

  let range=
    PLAYER_VISION_RANGE+
    (player.petVisionBonus||0);

  if(enemy?.efrPetMarked){
    range+=80;
  }

  /* 夜は索敵範囲が落ちる。夜視ゴーグルか、夜に適応したペット（梟・コウモリ）がいれば落ちない。 */
  // 天候でも視界は狭くなる（夜と重なる）。
  range*=weatherMods().sight;
  if(raidIsNight()){
    range*=playerHasNightVision()||player.petNightAdapted
      ? 1
      : playerHasHeadlamp()
        ? .8
        : playerHasLantern()
          ? .7
          : .55;
  }

  return inVision(
    player,
    enemy,
    range,
    PLAYER_VISION_ANGLE
  );
}

// （efr_world.js へ移動: playerInTrench）

/* 天候の効き: sight=プレイヤー視界、perception=敵の感知、spread=照準の散布。 */
function weatherMods(){
  let id="clear";
  try{id=window.EFRGarden?.weather?.(0)?.id||"clear";}catch(_){}
  if(id==="rain")return{sight:.8,perception:.9,spread:1,alpha:.08,noise:.7};
  if(id==="fog")return{sight:.6,perception:.75,spread:1,alpha:.22,noise:.85};
  if(id==="storm")return{sight:.7,perception:.9,spread:1.35,alpha:.14,noise:.55};
  return{sight:1,perception:1,spread:1,alpha:0,noise:1};
}

function enemyVisionRange(enemy){
  // 狙撃級の射程で視界が伸びすぎないよう上限を置く。屋内
  // （敵が建物内スポーン、またはプレイヤーが屋内）はさらに絞る。
  const indoor=enemy?.buildingId!=null||!!player.inside;
  let range=Math.min(
    indoor?360:480,
    Math.max(
      ENEMY_VISION_RANGE,
      Number(enemy?.range)||0
    )
  );

  range*=(player.petEnemyVisionMultiplier||1);

  /* 猫の隠密能力は、敵の役割別視界距離にも適用する。 */
  if((player.petStealthTimer||0)>0){
    range*=0.72;
  }

  range*=weatherMods().perception;

  /* ブラインドを受けている敵は視野が狭い。 */
  if(Number(enemy?.blindTimer||0)>0){
    range*=.45;
  }

  /* 塹壕の中では身を隠せる。 */
  if(playerInTrench()){
    range*=.75;
  }

  /* 茂みの中でも身を隠せる（塹壕と同型。検知の溜まり側は
     bushDetectionGainMultiplier がさらに下げる）。 */
  range*=window.EFRStealth
    ? window.EFRStealth.bushVisionRangeMultiplier(playerInBush())
    : (playerInBush() ? .75 : 1);

  /* 夜は敵からも見つかりにくい。ただしヘッドライトを点けていると逆に目立つ。 */
  if(raidIsNight()){
    range*=playerHasHeadlamp()
      ? 1.15
      : playerHasLantern()
        ? 1.05
        : .65;
  }

  return range;
}

function enemyCanSeePlayer(enemy){
  if(playerInSmoke())return false;
  return inVision(
    enemy,
    player,
    enemyVisionRange(enemy),
    ENEMY_VISION_ANGLE
  );
}

// 視界コーンの塗りは見た目のみ：輪郭線は引かず、距離方向は放射グラデーション、
// 角度方向はセグメントごとの透明度でフェードさせる。グラデーションは
// ローカル座標（中心原点）で作るため、距離・色ごとにキャッシュして使い回す。
const visionConeGradients=new Map();

function visionConeGradient(range,rgb,alpha){
  const r=Math.max(1,Math.round(range));
  const key=r+"|"+rgb+"|"+alpha;
  let gradient=visionConeGradients.get(key);
  if(!gradient){
    gradient=ctx.createRadialGradient(0,0,0,0,0,r);
    gradient.addColorStop(0,"rgba("+rgb+","+alpha+")");
    gradient.addColorStop(.55,"rgba("+rgb+","+(alpha*.72)+")");
    gradient.addColorStop(.85,"rgba("+rgb+","+(alpha*.26)+")");
    gradient.addColorStop(1,"rgba("+rgb+",0)");
    if(visionConeGradients.size>=24)visionConeGradients.clear();
    visionConeGradients.set(key,gradient);
  }
  return gradient;
}

function drawVisionCone(actor,range,angle,rgb,alpha){
  const facingAngle=Math.atan2(
    actor.facingY,
    actor.facingX
  );

  const start=facingAngle-angle/2;
  const end=facingAngle+angle/2;
  const segments=24;
  const points=[];

  for(let i=0;i<=segments;i++){
    const rayAngle=
      start+
      (end-start)*(i/segments);

    let distance=range;
    const step=18;

    if(typeof blocked==="function"){
      for(
        let testDistance=step;
        testDistance<=range;
        testDistance+=step
      ){
        const testPoint={
          x:actor.x+Math.cos(rayAngle)*testDistance,
          y:actor.y+Math.sin(rayAngle)*testDistance,
          r:0,
          cover:true
        };

        if(blocked(testPoint)){
          let low=Math.max(0,testDistance-step);
          let high=testDistance;

          for(let iteration=0;iteration<4;iteration++){
            const mid=(low+high)/2;
            const point={
              x:actor.x+Math.cos(rayAngle)*mid,
              y:actor.y+Math.sin(rayAngle)*mid,
              r:0,
              cover:true
            };

            if(blocked(point)){
              high=mid;
            }else{
              low=mid;
            }
          }

          distance=low;
          break;
        }
      }
    }

    points.push({
      x:Math.cos(rayAngle)*distance,
      y:Math.sin(rayAngle)*distance
    });
  }

  // 扇形ポリゴンの形（壁遮蔽）はそのままに、セグメントごとのウェッジとして
  // 塗る。ウェッジの合算は元のポリゴンと同一形状になる。
  ctx.save();
  ctx.translate(actor.x,actor.y);
  ctx.fillStyle=visionConeGradient(range,rgb,alpha);

  const wedgeCount=points.length-1;
  for(let i=0;i<wedgeCount;i++){
    const t=(i+.5)/wedgeCount;
    // 角度方向の両端へ向けて透明にフェードさせる。
    ctx.globalAlpha=Math.pow(Math.sin(Math.PI*t),.65);
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.lineTo(points[i].x,points[i].y);
    ctx.lineTo(points[i+1].x,points[i+1].y);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

// 視野外の暗転（ダッコフ参考）: 近距離円＋視野扇形（壁遮蔽つき）だけ
// 明るく残し、外側を暗くする。縁は2段でぼかす。判定には介入しない。
function drawFovDarkness(){
  const nearR=112;
  const range=PLAYER_VISION_RANGE+44;
  const facing=Math.atan2(player.facingY,player.facingX);
  const layers=[
    {angle:PLAYER_VISION_ANGLE+.34,range:range+36,near:nearR+26,alpha:.24},
    {angle:PLAYER_VISION_ANGLE+.08,range:range,near:nearR,alpha:.40}
  ];
  // レイは外側レイヤー分だけ1回計算し、内側は同じ距離を流用する。
  // 2層別々に blocked() を回すと毎フレーム約1400回×全オブジェクト走査になり、
  // 暗転の縁も段差で跳ぶ。segを増やして縁の量子化も減らす。
  const outer=layers[0], seg=56, rays=[];
  const oStart=facing-outer.angle/2, oEnd=facing+outer.angle/2;
  for(let i=0;i<=seg;i++){
    const a=oStart+(oEnd-oStart)*(i/seg); let d=outer.range;
    if(typeof blocked==="function"){
      for(let t=18;t<=outer.range;t+=18){
        if(blocked({x:player.x+Math.cos(a)*t,y:player.y+Math.sin(a)*t,r:0,cover:true})){d=Math.max(outer.near*.7,t-9);break;}
      }
    }
    rays.push({a,d});
  }
  for(const layer of layers){
    const start=facing-layer.angle/2, end=facing+layer.angle/2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(camera.x-80,camera.y-80,CAMERA_VIEW_W+160,CAMERA_VIEW_H+160);
    // 近距離円と扇形は別サブパスにしない。evenodd では重なった部分
    // (円∩扇形) が偶数回になって暗転し、向きに連動する暗い扇形と
    // その直線の縁が回転して見えた (2026-12-18)。和集合の輪郭を
    // 1サブパスで描く: 扇形のレイ列 → 近距離円の背面側の弧。
    // レイ距離は near 以上に持ち上げ、扇形が円の内側へ食い込まない。
    const pts=rays
      .filter(ray=>ray.a>=start&&ray.a<=end)
      .map(ray=>({
        a:ray.a,
        d:Math.max(layer.near,Math.min(ray.d,layer.range))
      }));
    if(pts.length){
      ctx.moveTo(
        player.x+Math.cos(start)*layer.near,
        player.y+Math.sin(start)*layer.near
      );
      for(const pt of pts){
        ctx.lineTo(
          player.x+Math.cos(pt.a)*pt.d,
          player.y+Math.sin(pt.a)*pt.d
        );
      }
      ctx.lineTo(
        player.x+Math.cos(end)*layer.near,
        player.y+Math.sin(end)*layer.near
      );
      // 背面側 (end→start を反対回り) の弧で円を閉じる。
      ctx.arc(player.x,player.y,layer.near,end,start,false);
    }else{
      ctx.moveTo(player.x+layer.near,player.y);
      ctx.arc(player.x,player.y,layer.near,0,Math.PI*2);
    }
    ctx.closePath();
    ctx.fillStyle=`rgba(4,7,13,${layer.alpha})`;
    ctx.fill("evenodd");
    ctx.restore();
  }
}
const KEY_DEFINITIONS=Object.freeze({military:{name:"軍用鍵"},research:{name:"研究施設鍵"},factory:{name:"工場鍵"},storage:{name:"倉庫鍵"},security:{name:"保安区画鍵"},special:{name:"特殊区画鍵"}});function keyDefinition(id){return KEY_DEFINITIONS[id]||null;}function isKeyItem(item){return item?.kind==="key"&&!!keyDefinition(item.keyType);}function createKeyItem(keyType){const d=keyDefinition(keyType);if(!d)return null;return {name:d.name,kind:"key",keyType,usesLeft:KEY_MAX_USES,gridW:1,gridH:1,slots:1,weight:0};}
// 鍵は1個ごとに残り使用回数を持つ（最大3回・合体不可）。旧データで
// usesLeft を持たない鍵は未使用（3回）として扱う。
const KEY_MAX_USES=3;
function keyUsesLeftOf(entry){const n=Math.floor(Number(entry?.usesLeft));return Number.isFinite(n)&&n>=1?Math.min(KEY_MAX_USES,n):KEY_MAX_USES;}
function normalizeRegisteredKeyEntry(entry){if(typeof entry==="string")return keyDefinition(entry)?{keyType:entry,usesLeft:KEY_MAX_USES}:null;if(entry&&keyDefinition(entry.keyType))return {keyType:entry.keyType,usesLeft:keyUsesLeftOf(entry)};return null;}
function hasRaidKey(keyType){if(Array.isArray(player.raidKeys)&&player.raidKeys.some(e=>e?.keyType===keyType&&keyUsesLeftOf(e)>0))return true;return Array.isArray(player.loot)&&player.loot.some(item=>isKeyItem(item)&&item.keyType===keyType);}
// 消費する鍵は「残り回数が一番少ないもの」を選ぶ（枠が早く空く）。
// 同点なら登録鍵よりレイド中の所持鍵を先に使う。
function findKeyToConsume(keyType){let best=null;const consider=(source,ref)=>{const uses=keyUsesLeftOf(ref);if(!best||uses<best.uses||(uses===best.uses&&source==="loot"&&best.source!=="loot"))best={source,ref,uses};};if(Array.isArray(player.loot))for(const item of player.loot)if(isKeyItem(item)&&item.keyType===keyType)consider("loot",item);if(Array.isArray(player.raidKeys))for(const entry of player.raidKeys)if(entry?.keyType===keyType)consider("registered",entry);return best;}
function consumeKeyUse(found){if(!found)return;const target=found.ref;target.usesLeft=keyUsesLeftOf(target)-1;if(target.usesLeft>0)return;const name=target.name||keyDefinition(target.keyType)?.name||"鍵";if(found.source==="loot"){const i=player.loot.indexOf(target);if(i>=0)player.loot.splice(i,1);}else{if(Array.isArray(save.registeredKeys)){const i=save.registeredKeys.indexOf(target);if(i>=0)save.registeredKeys.splice(i,1);}if(Array.isArray(player.raidKeys)){const i=player.raidKeys.indexOf(target);if(i>=0)player.raidKeys.splice(i,1);}}logMessage(name+"が壊れた");}
function prepareRaidKeys(){window.EFRKeyRegistry?.migrateLegacyKeys?.();const registered=Array.isArray(save.registeredKeys)?save.registeredKeys:[];const normalized=registered.map(normalizeRegisteredKeyEntry).filter(Boolean);save.registeredKeys=normalized;const capacity=window.EFRKeyRegistry?.capacity?.()??0;player.raidKeys=normalized.slice(0,capacity);}function assignLockedBuildings(buildings,rng){const ids=Object.keys(KEY_DEFINITIONS);const count=buildings.length?1+Math.floor(rng()*Math.min(3,buildings.length)):0;const pool=buildings.slice();for(let i=0;i<count;i++){const bi=Math.floor(rng()*pool.length);const b=pool.splice(bi,1)[0];const ki=Math.floor(rng()*ids.length);const keyType=ids.splice(ki,1)[0];b.locked=true;b.keyType=keyType;b.door.locked=true;b.door.unlocked=false;}}function unlockBuilding(building){if(!building?.locked)return true;if(building.door.unlocked)return true;const found=findKeyToConsume(building.keyType);if(!found){logMessage((keyDefinition(building.keyType)?.name||"鍵")+"が必要です");return false;}// 鍵師: 鍵を使う開錠で、確率で鍵を消費しない
const saveChance=jobWheelEffects().lockpickChance||0;if(!(saveChance>0&&Math.random()<saveChance)){consumeKeyUse(found);persist();renderInventory();}building.door.unlocked=true;setDoorOpen(building,true,"player");awardJobActionXP("unlockBuilding");if(world){world.navigationVersion=(Number(world.navigationVersion)||0)+1;refreshNavigationGridRect(building.door.x,building.door.y,building.door.w,building.door.h,30);}logMessage(building.name+"の鍵を開けました");return true;}function addRareKeyLoot(loot){if(Math.random()>=0.015)return;const ids=Object.keys(KEY_DEFINITIONS);const keyType=ids[Math.floor(Math.random()*ids.length)];const key=createKeyItem(keyType);if(key)loot.push(key);}function addLockedAreaLoot(container,loot){
  const building=
    world?.buildings?.find(
      b=>b.id===container?.buildingId
    );

  if(!building?.locked)return;

  const roll=Math.random();

  if(roll<0.45-(jobWheelEffects().lockedLootBonus||0))return;

  if(roll<0.75){
    loot.push(
      Math.random()<0.65
        ?{
          name:"部品",
          kind:"material",
          amount:1,
          value:0,
          slots:1
        }
        :randomValuableItem(true)
    );
    return;
  }

  if(roll<0.96){
    const pool=[
      "防護ベスト",
      "防護ヘルメット",
      "防護ブーツ",
      "タクティカルバックパック",
      "大型バックパック"
    ];

    const item=catalogItem(
      pool[
        Math.floor(
          Math.random()*pool.length
        )
      ]
    );

    if(item)loot.push(item);
    return;
  }

  if(roll<0.995){
    const pool=[
      "防護ベスト",
      "防護ヘルメット",
      "大型バックパック"
    ];

    const item=catalogItem(
      pool[
        Math.floor(
          Math.random()*pool.length
        )
      ]
    );

    if(item)loot.push(item);
    return;
  }

  // 記念碑級オブジェクト（6×6）: 鍵エリアの大当たり枠の一部として
  // ごく低確率で出現する運搬目標（提案書 efr_grid_scale_proposal §4）。
  if(Math.random()<0.08){
    loot.push({
      name:"記念碑オブジェクト",
      kind:"valuable",
      rarity:5,
      weight:40,
      slots:36,
      value:0
    });
    return;
  }

  const jackpot=
    Math.random()<0.5
      ?catalogItem("防護ベスト")
      :catalogItem("大型バックパック");

  if(jackpot){
    loot.push(jackpot);
  }
}

// 大きな建物の内側を、ドア穴のある壁で部屋に分ける（2026-11-22）。
// 壁は矩形セグメントの配列で、衝突・視線・経路探索は buildingBlocked 経由で効く。
// （efr_world.js へ移動: generateInteriorWalls / generateWorld）

// （efr_world.js へ移動: WILD_PLANT_SPECIES / generateWildPlants / wildPlantProduceItem）

// ===== 種の入手率（採取・収穫） =====
// 基本率は低く、ジョブホイールのスキル（seedChanceBonus）・スコップの格・
// 株の品質で積み上げる。数値はこの表が正（調整はここだけ触る）。
// フルビルドの目安: 野生 5% + ホイール 50% + スコップ 30% + 金品質 25% = 110%。
// 100%以上なら1つ確定し、余りの確率でもう1つ抽選する。
const SEED_CHANCE=Object.freeze({
  wildBase:.05,   // 野生植物の採取（スコップを装備している時だけ種が出る）
  gardenBase:.03, // 温室保護された畑の収穫時の種戻り
  shovelRarityStep:.05, // スコップのレアリティ1段ごと（(rarity-1) に掛ける）
  shovelLevelStep:.01,  // スコップの武器レベル1ごと
  qualityBonus:Object.freeze({normal:0,silver:.10,gold:.25})
});

// 武器スロット（weapon1/weapon2）に装備中のスコップ。無ければ null。
function equippedShovelItem(){
  const equipment=save?.equipment||{};
  for(const slot of window.EFRSpecTables.WEAPON_SLOTS){
    const item=equipment[slot];
    if(item&&item.kind==="weapon"&&item.name==="スコップ")return item;
  }
  return null;
}

function shovelSeedBonus(shovel){
  if(!shovel)return 0;
  const rarity=Math.min(
    WEAPON_RARITY_MAX,
    Math.max(1,Number(shovel.rarity)||1)
  );
  const level=Math.min(
    WEAPON_LEVEL_MAX,
    Math.max(1,Number(shovel.weaponLevel)||1)
  );
  return (rarity-1)*SEED_CHANCE.shovelRarityStep
    +level*SEED_CHANCE.shovelLevelStep;
}

// 種の入手率を積み上げで返す。shovel を省略すると装備中のスコップを自動で見る。
function computeSeedChance({base=0,quality="normal",shovel}={}){
  const shovelItem=shovel===undefined?equippedShovelItem():shovel;
  return Math.max(0,
    (Number(base)||0)
    +(Number(jobWheelEffects().seedChanceBonus)||0)
    +shovelSeedBonus(shovelItem)
    +(SEED_CHANCE.qualityBonus[quality]||0)
  );
}

// 確率を個数に変換する。1.10 なら1つ確定 + 10%でもう1つ。
function rollSeedCount(chance){
  const value=Math.max(0,Number(chance)||0);
  let count=Math.floor(value);
  if(Math.random()<value-count)count++;
  return count;
}

function gatherWildPlant(plant){
  if(!plant||plant.gathered)return false;
  const species=wildPlantSpecies(plant.speciesId);
  if(!species)return false;

  const farmer=currentJobId()==="farmer";
  const gatherBonus=farmer
    ? .35+(Number(jobWheelEffects().gatherBonus)||0)
    : 0;
  let amount=1;
  if(Math.random()<.25+gatherBonus)amount++;
  if(farmer&&Math.random()<.15)amount++;

  const gatheredItems=[];
  for(let i=0;i<amount;i++){
    const item=wildPlantProduceItem(species);
    if(!item)return false;
    item.produceQuality=plant.quality||"normal";
    item.wildOrigin=true;
    gatheredItems.push(item);
  }

  // 種はスコップを装備している時だけ手に入る（基本率5% + 積み上げ）。
  const shovel=equippedShovelItem();
  let seedCount=0;
  if(species.seedName&&shovel){
    seedCount=rollSeedCount(computeSeedChance({
      base:SEED_CHANCE.wildBase,
      quality:plant.quality||"normal",
      shovel
    }));
  }

  // 入る分だけ持ち帰る（コンテナ回収と同じ作法）。全量を一括で
  // 入れようとすると、一部だけ入ったのに株が残り、繰り返し採取で
  // 無限に増やせてしまうため、1個でも入れば採取成立とする。
  let taken=0;
  for(const item of gatheredItems){
    if(!addToBackpack(item))break;
    taken++;
  }
  if(taken<=0){
    logMessage("バックパックに空きがない");
    return false;
  }
  let seedNote="";
  let seedsTaken=0;
  for(let i=0;i<seedCount;i++){
    const seedItem={
      name:species.seedName,kind:"material",amount:1,rarity:1,
      value:0,slots:1,gridW:1,gridH:1,weight:.1
    };
    if(!addToBackpack(seedItem))break;
    seedsTaken++;
  }
  if(seedsTaken===1){
    seedNote="、"+species.seedName+"も見つけた";
  }else if(seedsTaken>1){
    seedNote="、"+species.seedName+"×"+seedsTaken+"も見つけた";
  }

  plant.gathered=true;
  awardJobActionXP("gatherWild");
  logMessage(
    species.name+"を採取した（"+species.produceName+"×"+taken+seedNote+"）"
  );
  persist();
  return true;
}

// ===== 農家の固有アクション：ツタの茂み =====
// 足元に急成長するツタを出し、範囲内の敵の移動速度を落とす。
let vinePatches=[];
const VINE_PATCH_RADIUS=64;
const VINE_PATCH_LIFE=6;
const VINE_COOLDOWN_SECONDS=12;
const VINE_SLOW_MULTIPLIER=.45;

function farmerVineAvailable(){
  return currentJobId()==="farmer"&&
    performance.now()/1000>=(Number(player.vineCdUntil)||0);
}

function useFarmerVine(){
  if(!running||!farmerVineAvailable())return false;
  if(player.casting||player.itemChannel)return false;
  const now=performance.now()/1000;
  vinePatches.push({
    x:player.x+player.facingX*56,
    y:player.y+player.facingY*56,
    r:VINE_PATCH_RADIUS,
    bornAt:now,
    life:VINE_PATCH_LIFE
  });
  player.vineCdUntil=now+VINE_COOLDOWN_SECONDS;
  awardJobActionXP("vineDeploy");
  logMessage("ツタの茂みを生やした（敵の足を絡める）");
  return true;
}

function vineSlowMultiplierAt(x,y){
  const now=performance.now()/1000;
  for(const patch of vinePatches){
    if(now>patch.bornAt+patch.life)continue;
    if(Math.hypot(x-patch.x,y-patch.y)<=patch.r+10){
      return VINE_SLOW_MULTIPLIER;
    }
  }
  return 1;
}

function drawVinePatch(patch,now){
  const remain=Math.max(0,1-(now-patch.bornAt)/patch.life);
  ctx.fillStyle="rgba(38,110,52,"+(.10+.22*remain).toFixed(3)+")";
  ctx.beginPath();
  ctx.arc(patch.x,patch.y,patch.r,0,Math.PI*2);
  ctx.fill();
  ctx.strokeStyle="rgba(24,80,36,"+(.18+.4*remain).toFixed(3)+")";
  ctx.lineWidth=2;
  for(let i=0;i<5;i++){
    const angle=i*1.256+patch.x*.01;
    ctx.beginPath();
    ctx.arc(
      patch.x+Math.cos(angle)*patch.r*.45,
      patch.y+Math.sin(angle)*patch.r*.45,
      patch.r*.32,
      angle,
      angle+2.2
    );
    ctx.stroke();
  }
}

function drawWildPlant(plant){
  const species=wildPlantSpecies(plant.speciesId);
  ctx.fillStyle="rgba(46,94,42,.9)";
  ctx.beginPath();
  ctx.arc(plant.x,plant.y,11,0,Math.PI*2);
  ctx.fill();
  ctx.fillStyle="rgba(74,140,60,.9)";
  ctx.beginPath();
  ctx.arc(plant.x-6,plant.y+3,7,0,Math.PI*2);
  ctx.arc(plant.x+6,plant.y+2,7,0,Math.PI*2);
  ctx.fill();
  ctx.fillStyle=species?.color||"#d8d84a";
  ctx.beginPath();
  ctx.arc(plant.x,plant.y-3,3.4,0,Math.PI*2);
  ctx.arc(plant.x-5,plant.y+1,2.6,0,Math.PI*2);
  ctx.arc(plant.x+5,plant.y,2.6,0,Math.PI*2);
  ctx.fill();
}

function applyEFRClassBonuses(){
  const magic=window.EFRMagic;
  if(!magic?.applyClassPlayerBonuses)return;

  magic.applyClassPlayerBonuses(player,save);

  const b=player.classBonus||{};

  // スキルホイールの効果をクラスボーナスへ合算（速度・MP・武器ダメージ）
  const wheelFx=jobWheelEffects();
  b.speedMultiplier=(Number(b.speedMultiplier)||1)*wheelFx.speedMultiplier;
  // 最大MPは computePlayerMaxMP() が正本（クラス基礎行はそちらで加算する
  // ため、ここで b.maxMPBonus へホイール分を重ねない）。
  b.meleeDamageMultiplier=(Number(b.meleeDamageMultiplier)||1)*wheelFx.meleeDamageMultiplier;
  b.firearmDamageMultiplier=(Number(b.firearmDamageMultiplier)||1)*wheelFx.firearmDamageMultiplier;

  player.speed=(player.baseSpeed||185)*b.speedMultiplier;

  player.maxMP=computePlayerMaxMP();
  player.mp=Math.min(player.mp,player.maxMP);

  const baseCapacity=player.baseBackpackCapacity||4;
  player.backpackCapacity=baseCapacity+b.backpackCapacityBonus;

  refreshBackpackCapacity();
}

// 建物の中で壁に埋まらない点を探す（敵・コンテナの配置用）
function openPointInBuilding(b,rng){
  const cx=b.x+b.w/2, cy=b.y+b.h/2;
  if(!blocked({x:cx,y:cy,r:15}))return {x:cx,y:cy};
  for(let i=0;i<14;i++){
    const x=b.x+30+rng()*Math.max(20,b.w-60);
    const y=b.y+30+rng()*Math.max(20,b.h-60);
    if(!blocked({x,y,r:15}))return {x,y};
  }
  return {x:cx,y:cy};
}

function generateRaid(resume){
  world=generateWorld(resume?resume.seed:undefined);
  world.navigationVersion=0;
  world.navigationGrid=buildEnemyNavigationGrid();
  prepareRaidKeys();

  applyCharacterGrowth();
  applyEFRClassBonuses();

  player.x=RAID_START_POSITION.x;
  player.y=RAID_START_POSITION.y;
  player.hp=player.maxHp||100;
  player.mp=player.maxMP||100;
  player.casting=false;

  // Temporary spell effects belong to one expedition only.
  player.attackUpTimer=0;
  player.attackUpMultiplier=1;
  player.speedUpTimer=0;
  player.speedUpMultiplier=1;
  player.defenseUpTimer=0;
  player.defenseUpReduction=0;
  player.slowTimer=0;
  player.slowMultiplier=.5;
  player.freezeTimer=0;
  player.burnTimer=0;
  player.burnDamage=10;
  player.burnTick=.5;
  player.poisonTimer=0;
  player.poisonDamage=1;
  player.poisonTick=1;
  player.blindTimer=0;
  resetInjuries();
  resetStamina();
  player.undyingUsed=false;
  player.detectionFreezeUntil=0;
  player.meleeChainReady=false;
  player.defenseDownTimer=0;
  player.defenseDownReduction=0;
  player.foodBuff=null;
  player.drinkBuff=null;
  renderConsumableBuffHud();

  window.EFRPet?.prepareRaid?.();
  window.EFRCompanionMiki?.prepareRaid?.();

  // 拠点で選択した持込品を出撃開始時に維持する。
  player.loot=Array.isArray(player.loot)
    ? player.loot.map(item=>cloneItem(item))
    : [];

  player.inside=null;
  // 再開時は野生ペットの抽選をやり直さず、保存済みの遭遇を復元する。
  if(!resume)window.EFRPet?.prepareWildEncounter?.();
  camera.x=0;
  camera.y=0;
  updateCamera();
  refreshBackpackCapacity();

  efrSetAim(1,0);

  attackTimer=0;
  attackFlash=0;
  player.swing=null;
  resetPairState();

  const rng=mulberry32(world.seed+777);

  items=[];
  enemies=[];
  containers=[];
  openContainer=null;
  openLoot=[];
  interactionTarget=null;

  const weaponData=[
    catalogLootItem("ナイフ"),
    catalogLootItem("鉄パイプ")
  ];

  const armorData=[
    catalogLootItem("軽量アーマー"),
    catalogLootItem("防護ベスト"),
    catalogLootItem("軽量ヘルメット"),
    catalogLootItem("防護ヘルメット"),
    catalogLootItem("軽量ブーツ"),
    catalogLootItem("防護ブーツ")
  ];

  for(let i=0;i<world.buildings.length;i++){
    const b=world.buildings[i];

    // コンテナは部屋ごとに置く。小建物2〜3個 / 中建物3〜5個 / 大建物5〜8個。
    const sizeClass=b.w>=300?"large":b.w>=200?"mid":"small";
    const roomList=Array.isArray(b.rooms)&&b.rooms.length
      ? b.rooms
      : [{x:b.x+15,y:b.y+15,w:Math.max(20,b.w-30),h:Math.max(20,b.h-30)}];
    const roomTargets=[];
    for(const room of roomList){
      const perRoom=1+(rng()<.5?1:0);
      for(let k=0;k<perRoom;k++)roomTargets.push(room);
    }
    const roomClamp={small:[2,3],mid:[3,5],large:[5,8]}[sizeClass];
    while(roomTargets.length<roomClamp[0]){
      roomTargets.push(roomList[Math.floor(rng()*roomList.length)]);
    }
    while(roomTargets.length>roomClamp[1]){
      roomTargets.splice(Math.floor(rng()*roomTargets.length),1);
    }
    const containerCount=roomTargets.length;

    for(let c=0;c<containerCount;c++){
      const room=roomTargets[c];
      // コンテナ種別は建物のテーマで重み付けして決める
      // （BUILDING_CONTAINER_TYPES。旧: 全建物共通の巡回割り当て）。
      const type=containerTypeForBuilding(b.name,rng);

      const isCar=type==="車";

      let placeX=isCar
        ? Math.max(34,Math.min(WORLD_W-34,b.x+(i%2===0?b.w+24:-24)))
        : room.x+8+rng()*Math.max(20,room.w-16);
      let placeY=isCar
        ? Math.max(34,Math.min(WORLD_H-34,b.y+b.h/2+rng()*34-17))
        : room.y+8+rng()*Math.max(20,room.h-16);
      if(!isCar&&Array.isArray(b.interiorWalls)&&b.interiorWalls.length){
        for(let tries=0;tries<10;tries++){
          const inWall=b.interiorWalls.some(w=>
            placeX>w.x-16&&placeX<w.x+w.w+16&&placeY>w.y-16&&placeY<w.y+w.h+16
          );
          if(!inWall)break;
          placeX=room.x+8+rng()*Math.max(20,room.w-16);
          placeY=room.y+8+rng()*Math.max(20,room.h-16);
        }
      }
      containers.push({
        id:"container-"+i+"-"+c,
        type,
        x:placeX,
        y:placeY,
        buildingId:isCar ? null : b.id,
        searched:false,
        loot:null,
        preloadedLoot:[]
      });
    }

    // 地面に直接落ちているアイテムは例外的に発生させる。
    // 通常の探索報酬はコンテナ側へ寄せる。
    if(rng()<.10){
      const looseRoll=rng();

      if(looseRoll<.34){
        const w=weaponData[i%weaponData.length];

        items.push({
          ...cloneItem(w),
          x:b.x+30+rng()*(b.w-60),
          y:b.y+30+rng()*(b.h-60),
          buildingId:b.id,
          taken:false
        });
      }else if(looseRoll<.67){
        const a=armorData[i%armorData.length];

        items.push({
          ...cloneItem(a),
          x:b.x+45+rng()*(b.w-90),
          y:b.y+45+rng()*(b.h-90),
          buildingId:b.id,
          taken:false
        });
      }else{
        items.push({
          x:b.x+40+rng()*(b.w-80),
          y:b.y+40+rng()*(b.h-80),
          name:"回復薬",
          type:"回復薬",
          kind:"heal",
          value:25,
          buildingId:b.id,
          taken:false
        });
      }
    }

    // 遭遇単位に山を作る: 大きい建物は小隊戦（2〜3体）、
    // 小さい建物は1体のまま序盤の安全な漁りを残す。
    const buildingEnemyCount=
      b.w>=320 ? (rng()<.65?3:2) :
      b.w>=220 ? (rng()<.55?2:1) :
      1;
    for(let e=0;e<buildingEnemyCount;e++){
      let spawnPoint=openPointInBuilding(b,rng);
      if(e>0){
        // 同一点への重なりスポーンを避け、中心からずらして置く。
        const angle=rng()*Math.PI*2;
        const offset=44+e*18;
        const jittered={
          x:spawnPoint.x+Math.cos(angle)*offset,
          y:spawnPoint.y+Math.sin(angle)*offset
        };
        if(!blocked({x:jittered.x,y:jittered.y,r:15})){
          spawnPoint=jittered;
        }
      }
      enemies.push({
        x:spawnPoint.x,
        y:spawnPoint.y,
        r:15,
        hp:55+Math.floor(rng()*35),
        maxHp:90,
        speed:42+rng()*18,
        buildingId:b.id,
        visualType:"human",
        facingX:1,
        facingY:0,
        alerted:false,
        lastSeenX:null,
        lastSeenY:null,
        searchTimer:0,
        alertX:null,
        alertY:null,
        alertConfidence:0,
        alertTimer:0,
        alertRole:null,
        alertSource:null,
        alertShareTimer:0
      });
    }
  }

  // 野外コンテナ（建物外）: 木箱・ドラム缶・自販機・ゴミ箱・隠しキャッシュ。
  // 建物・開始地点・脱出口を避けた開けた場所に置く。車のトランクも調べられる。
  const openSpot=()=>{
    for(let tries=0;tries<24;tries++){
      const x=50+Math.floor(rng()*(WORLD_W-100));
      const y=50+Math.floor(rng()*(WORLD_H-100));
      if(Math.hypot(x-RAID_START_POSITION.x,y-RAID_START_POSITION.y)<110)continue;
      if(x>exit.x-50&&x<exit.x+exit.w+50&&y>exit.y-50&&y<exit.y+exit.h+50)continue;
      if(world.buildings.some(b=>x>b.x-24&&x<b.x+b.w+24&&y>b.y-24&&y<b.y+b.h+24))continue;
      return {x,y};
    }
    return {x:WORLD_W/2,y:WORLD_H/2};
  };
  const outdoorTypes=[["木箱",.30],["ドラム缶",.22],["自販機",.16],["ゴミ箱",.20],["隠しキャッシュ",.12]];
  const outdoorCount=10+Math.floor(rng()*11);
  for(let o=0;o<outdoorCount;o++){
    const spot=openSpot();
    let type=pickWeightedEntry(outdoorTypes,rng)||"木箱";
    // 野外ドラム缶の35%は燃料ドラム（撃つと爆発、漁れない）。
    // 脱出点から200px以内には置かない（脱出中の誘爆事故防止）。
    const exitCx=exit.x+exit.w/2, exitCy=exit.y+exit.h/2;
    if(
      type==="ドラム缶" && rng()<.35 &&
      Math.hypot(spot.x-exitCx,spot.y-exitCy)>=200
    )type="燃料ドラム";
    containers.push({
      id:"container-outdoor-"+o,
      type,
      explosive:type==="燃料ドラム",
      x:spot.x,
      y:spot.y,
      buildingId:null,
      outdoor:true,
      searched:false,
      loot:null,
      preloadedLoot:[]
    });
  }
  // 車（野外）3〜5台。トランクを調べられる。
  const carCount=3+Math.floor(rng()*3);
  for(let o=0;o<carCount;o++){
    const spot=openSpot();
    containers.push({
      id:"container-car-"+o,
      type:"車",
      x:spot.x,
      y:spot.y,
      buildingId:null,
      outdoor:true,
      searched:false,
      loot:null,
      preloadedLoot:[]
    });
  }
  // 野外の地面に直接落ちているアイテム 5〜10個。
  const groundCount=5+Math.floor(rng()*6);
  for(let g=0;g<groundCount;g++){
    const spot=openSpot();
    const groundRoll=rng();
    if(groundRoll<.4){
      items.push({name:"鉄くず",kind:"material",amount:1,rarity:1,value:0,slots:1,x:spot.x,y:spot.y,buildingId:null,taken:false});
    }else if(groundRoll<.7){
      items.push({name:"回復薬",type:"回復薬",kind:"heal",value:25,slots:1,x:spot.x,y:spot.y,buildingId:null,taken:false});
    }else{
      items.push({name:"飲料水",kind:"heal",value:0,foodRestore:0,waterRestore:55,slots:1,x:spot.x,y:spot.y,buildingId:null,taken:false});
    }
  }

  const roamerCount=currentDayStateId()==="horde"
    ? 24
    : currentDayStateId()==="quiet"
      ? 0
      : 4;
  for(let i=0;i<roamerCount;i++){
    enemies.push({
      x:180+rng()*(WORLD_W-360),
      y:80+rng()*(WORLD_H-160),
      r:15,
      hp:60,
      maxHp:60,
      speed:45+rng()*12,
      buildingId:null,
      visualType:"human",
      facingX:1,
      facingY:0,
      alerted:false,
      lastSeenX:null,
      lastSeenY:null,
      searchTimer:0,
      alertX:null,
      alertY:null,
      alertConfidence:0,
      alertTimer:0,
      alertRole:null,
      alertSource:null,
      alertShareTimer:0
    });
  }

  if(currentDayStateId()==="quiet"){
    for(let i=enemies.length-1;i>=0;i--){
      if(enemies[i].buildingId!=null&&rng()<.35){
        enemies.splice(i,1);
      }
    }
  }


  if(resume)applyRaidSnapshot(resume);
}

function equippedWeapon(slot=activeWeaponSlot){
  const w=save.equipment["weapon"+slot];

  if(!w || w.kind==="pet"){
    return {
      name:"素手",
      damage:10,
      range:38,
      cooldown:.45,
      knockback:0,
      kind:"weapon",
      slots:1
    };
  }

  ensureWeaponProgression(w);

  const definition=
    equipmentCatalog.find(item =>
      item.kind==="weapon" &&
      item.name===w.name
    );

  const result=definition
    ? {...definition,...w}
    : {
        ...w,
        cooldown:w.cooldown || .35,
        knockback:w.knockback || 0
      };

  ensureWeaponProgression(result);

  if(result.kind==="firearm"){
    window.EFRBaseParts?.normalizeWeapon?.(result);
  }else{
    applyWeaponProgression(result);
  }

  // 装備オプションの静的ステータス補正（ダメージ・間隔・射程など）
  window.EFREquipmentOptions?.applyStatMods?.(result);

  return result;
}

/* ===== 二刀流（戦士の武器スロット1+2ペア運用） =====
   片手／両手の分類は既存データ（武器名の型）から決める。両手武器は
   原則ペア不可で、近接・連撃キーストーン「絶技」の解放フラグ
   dualWieldTwoHanded を持つ場合だけ両手武器を含むペアが成立する。

   【両手武器の一覧（16種）】
   長柄：槍・竹槍・三叉槍・薙刀・ハルバード・グレイブ・パルチザン
   大型刃：大剣・クレイモア・ツヴァイヘンダー・野太刀・斬馬刀
   大型斧：戦斧（手斧・斧は片手）
   大型鈍器：両手戦鎚・大金槌（戦鎚・ハンマー・金槌は片手）
   その他：チェーンソー
   上記以外の近接武器（短剣・刀類・ナイフ・棍・鎌・農具など）は全て片手。
   盾（isShield）は武器とは別扱いで、振らずに軽減だけを担う。 */
function meleeHandedness(item){
  if(!item || item.kind!=="weapon" || item.magicStaff)return null;
  if(item.isShield)return "shield";
  // 両手判定は武器クラス表（efr_weapon_class.js）の twoHanded が正本。
  return weaponClassInfo(item).twoHanded ? "two" : "one";
}

/* ペア成立時は {mainSlot, offSlot, mainItem, offItem, mainHand,
   offHand, twoHanded, offDamageMult, cdMult} を、不成立時は null を返す。
   主手＝アクティブ武器枠、副手＝もう一方の枠。△（toggleWeaponSlot）で
   アクティブ枠が入れ替われば主手・副手も入れ替わる。 */
function dualWieldState(){
  if(save?.player?.classId!=="melee")return null;

  const mainSlot=activeWeaponSlot;
  const offSlot=mainSlot===1 ? 2 : 1;
  const mainItem=save.equipment?.["weapon"+mainSlot];
  const offItem=save.equipment?.["weapon"+offSlot];
  if(!mainItem || !offItem)return null;

  const mainHand=meleeHandedness(mainItem);
  const offHand=meleeHandedness(offItem);
  // 銃・杖・投擲・ペット等がどちらかに入っていれば従来の切替動作。
  if(!mainHand || !offHand)return null;
  // 盾が主手のときは従来動作（盾で殴る）。盾は副手でのみ構える。
  if(mainHand==="shield")return null;

  const involvesTwo=mainHand==="two" || offHand==="two";
  if(involvesTwo && !jobWheelEffects().dualWieldTwoHanded)return null;

  return {
    mainSlot,
    offSlot,
    mainItem,
    offItem,
    mainHand,
    offHand,
    twoHanded:involvesTwo,
    offDamageMult:involvesTwo ? 0.4 : 0.5,
    cdMult:involvesTwo ? 1.25 : 1
  };
}

function equippedArmor(){
  const durability=window.EFRDurability;

  window.EFRSpecTables.ARMOR_SLOTS.forEach(slot=>{
    const armor=save.equipment?.[slot];
    if(armor){
      ensureArmorProgression(armor);
      applyArmorProgression(armor);
    }
  });

  if(durability?.getArmorReduction){
    return {
      name:"防具",
      reduction:durability.getArmorReduction()
    };
  }

  return {
    name:"防具",
    reduction:
      (save.equipment.head?.reduction || 0)+
      (save.equipment.chest?.reduction || 0)+
      (save.equipment.legs?.reduction || 0)
  };
}

function equippedBackpack(){
  const backpack=save.equipment.backpack || {
    name:"バックパックなし",
    baseCapacity:0,
    capacity:0,
    kind:"backpack",
    slotType:"backpack",
    slots:0,
    rarity:1
  };

  ensureBackpackProgression(backpack);
  applyBackpackProgression(backpack);

  return backpack;
}

/* 携行容量の内訳。基礎ポケット9マスはバッグ未装備時だけ有効で、
 * バッグを付けたら無効（2026-12-13、きりあ訂正）。装備中はバッグ
 * 容量＋各種ボーナスだけが携行容量になる（小型なら20マス）。
 * 表示と計算で同じ内訳を使うよう、ここを正本にする。 */
function backpackCapacityParts(item){
  // equippedBackpack() は未装備時に「バックパックなし」のダミーを
  // 返すため、実バッグかどうかは名前でも判定する。
  const hasBackpack=
    !!item && item.name!=="バックパックなし";
  const backpack=hasBackpack
    ? cloneItem(item)
    : {
        name:"バックパックなし",
        baseCapacity:0,
        capacity:0,
        kind:"backpack",
        slotType:"backpack",
        slots:0,
        rarity:1
      };

  ensureBackpackProgression(backpack);
  applyBackpackProgression(backpack);

  const classState={};
  window.EFRMagic?.applyClassPlayerBonuses?.(classState,save);

  return {
    base:hasBackpack ? 0 : 6, // ポケットも一回り減らした（旧9）
    backpack:Math.max(0,Number(backpack.capacity||0)),
    skillBonus:Math.max(
      0,
      Number(save.player?.skills?.exploration||0)
    ),
    classBonus:Math.max(
      0,
      Number(classState.classBonus?.backpackCapacityBonus||0)
    ),
    wheelBonus:Math.max(
      0,
      Number(jobWheelEffects().backpackCapacityBonus||0)
    ),
    petBonus:Math.max(0,Number(player.petCarryBonus||0)),
    armorBonus:currentBagBonusCells()
  };
}

function backpackCapacityForItem(item){
  const parts=backpackCapacityParts(item);

  return (
    parts.base+
    parts.backpack+
    parts.skillBonus+
    parts.classBonus+
    parts.wheelBonus+
    parts.petBonus
  );
}

function backpackCapacityBreakdown(item){
  const parts=backpackCapacityParts(item);
  const bonus=
    parts.skillBonus+
    parts.classBonus+
    parts.wheelBonus+
    parts.petBonus+
    parts.armorBonus;
  const target=backpackCapacityForItem(item)+parts.armorBonus;
  const total=backpackCarryShape(item).count;

  return {
    ...parts,
    bonus,
    target,
    // 形状の区画ルールで目標より増えた分（通常は0）。
    shapeAdjustment:total-target,
    total
  };
}

function refreshBackpackCapacity(){
  // 携行容量の正本はバッグ形状（マスク＋拡張）。形状のマス数が
  // そのまま容量になる（防具オプションの収納拡張は形状の拡張分
  // として取り込まれる）。
  player.backpackCapacity=carryGridShape().count;

  // マス容量とは別に、装備・携行品全体の重量上限を持つ。
  // バッグ容量1マスにつき2kgを基準とし、最低20kgを確保する。
  // 荷運び上手は容量とは独立した重量上限ボーナスとして加算する。
  player.backpackWeightCapacity=
    Math.max(
      20,
      player.backpackCapacity*2+
      (jobWheelEffects().weightCapacityBonus||0)+
      Math.max(
        0,
        Number(player.petWeightBonus||0)
      )
    );
}

/* 携行グリッドの列数の正本。
 * バッグ未装備ならポケット（3列）。装備中ならそのバッグ自身の
 * gridCols（無ければ基本容量の帯から補完）。行数は容量から
 * 導かれる（rows = ceil(capacity / cols)）。
 * ただし対象の品の中にバッグの列数より幅広い品が既にある場合
 * （旧仕様セーブで5列時代に入った長物等）は、その品が到達不能
 * にならないよう列数を品の幅まで広げる。容量自体は変えない。 */
function backpackGridCols(item){
  if(!item)return EFR_POCKET_GRID_COLUMNS;

  ensureBackpackProgression(item);

  const maskData=backpackMaskData(item);
  if(maskData)return maskData.cols;

  const stamped=Number(item.gridCols);
  if(
    Number.isInteger(stamped) &&
    stamped>=1 &&
    stamped<=8
  ){
    return stamped;
  }

  return backpackGridColumnsForCapacity(
    item.baseCapacity ?? item.capacity
  );
}

function carryGridColumnsFor(bagItem,items){
  let cols=backpackGridCols(bagItem);

  const list=Array.isArray(items)?items:[];

  for(const item of list){
    if(!item || typeof item!=="object")continue;
    const w=inventoryGridSize(item)[0];
    if(w>cols)cols=w;
  }

  return cols;
}

function carryGridColumns(){
  return carryGridColumnsFor(
    save.equipment?.backpack || null,
    player.loot
  );
}

/*
 * バッグの入替・取り外しで携行品を丸ごと戻す先。
 *
 * 探索中: 足元の「落とした荷物」。通常のコンテナと同じ形式の
 * 実体として世界に置くので、近づけば既存のルート画面で開けて
 * 中身を取り戻せる。開いているコンテナがあってもそちらには
 * 入れず、必ず足元の山にする。自分で置いた荷物なので
 * 調査済み・中身は判明済みとして作る。
 *
 * 拠点: 倉庫（容量制限付きグリッド）。入る分だけ移し、
 * 入らなかった分は rejected として返す（呼び出し側が
 * 「残りは手元に残して入替を中止する」判断をする）。
 */
const DROPPED_PILE_TYPE="落とした荷物";
let droppedPileSerial=0;

function createDroppedPile(spillItems){
  const pile={
    id:"container-drop-"+Date.now()+"-"+(++droppedPileSerial),
    type:DROPPED_PILE_TYPE,
    x:player.x,
    y:player.y,
    buildingId:player.inside ? player.inside.id : null,
    searched:true,
    loot:spillItems,
    preloadedLoot:[],
    revealedLootCount:spillItems.length,
    droppedPile:true
  };

  containers.push(pile);
  return pile;
}

function spillCarryToStash(spillItems){
  const list=Array.isArray(spillItems)?spillItems:[];

  if(window.EFRBaseCore?.addStashItems){
    const result=
      window.EFRBaseCore.addStashItems(list,{silent:true});

    if(result){
      const accepted=
        (result.acceptedIndices||[]).map(index=>list[index]);
      const rejected=
        (result.rejectedIndices||[]).map(index=>list[index]);
      return {accepted,rejected};
    }
  }

  // EFRBaseCore が無い環境向けの予備経路（同じ規則で計画する）。
  const capacity=baseStorageCapacity();
  let candidate=
    (Array.isArray(save.stash)?save.stash:[]).map(cloneItem);
  const accepted=[];
  const rejected=[];

  for(const item of list){
    const trial=candidate.map(cloneItem);
    trial.push(cloneItem(item));

    let fits=false;
    try{
      fits=inventoryGridCanFit(trial,capacity);
      if(fits)inventoryGridLayout(trial,capacity);
    }catch(error){
      fits=false;
    }

    if(fits){
      candidate=trial;
      accepted.push(item);
    }else{
      rejected.push(item);
    }
  }

  if(!Array.isArray(save.stash))save.stash=[];
  save.stash.splice(0,save.stash.length,...candidate);
  return {accepted,rejected};
}

function equipmentSlotForItem(item){
  if(item?.kind==="pet"){
    return save.player?.classId==="trainer"
      ? "weapon"
      : null;
  }

  if(
    item.kind==="weapon" ||
    item.kind==="firearm" ||
    item.magicStaff
  ){
    return "weapon";
  }

  // 投擲物も武器枠（weapon1/weapon2）に装備する。アクティブ枠に
  // 入っている間、攻撃アクションが「投げる」になる（attack 参照）。
  if(item.kind==="throwable")return "weapon";

  if(item.kind==="armor")return item.slotType || "chest";
  if(item.kind==="backpack")return "backpack";
  if(item.kind==="relic")return "relic";

  return null;
}

function cloneItem(item){
  return item ? JSON.parse(JSON.stringify(item)) : null;
}

function equipItem(item){
  const slot=equipmentSlotForItem(item);
  if(!slot)return false;

  const itemIndex=player.loot.indexOf(item);

  if(itemIndex<0){
    logMessage("装備対象がバッグにありません");
    return false;
  }

  if(item.kind==="pet"){
    if(save.player?.classId!=="trainer"){
      logMessage("ペットを装備できるのはペット好きだけです");
      return false;
    }

    const target="weapon"+activeWeaponSlot;
    if(!window.EFRSpecTables.WEAPON_SLOTS.includes(target))return false;

    const old=save.equipment[target];
    const nextLoot=player.loot
      .filter((_,index)=>index!==itemIndex)
      .map(cloneItem);

    if(
      old &&
      !(old.kind==="pet" && String(old.petId||"")===String(item.petId||""))
    ){
      let oldReference=cloneItem(old);
      if(old.kind==="pet"){
        const oldPet=window.EFRPet?.getAnimalById?.(old.petId);
        if(oldPet){
          oldReference={
            kind:"pet",
            petId:oldPet.id,
            name:oldPet.name,
            type:oldPet.type,
            gridW:2,
            gridH:2,
            slots:4,
            weight:0
          };
        }
      }
      nextLoot.push(oldReference);
    }

    try{
      const swapShape=carryGridShape();
      inventoryGridLayout(nextLoot,swapShape.count,swapShape.cols,swapShape);
    }catch(error){
      logMessage("ペットを交換するとバッグが満杯になります");
      inventoryGridFlash();
      return false;
    }

    const equipped=window.EFRPet?.equipAnimal?.(
      item.petId,
      target,
      {deferCommit:true}
    );
    if(!equipped)return false;

    player.loot.splice(0,player.loot.length,...nextLoot);
    refreshBackpackCapacity();
    persist();
    renderInventory();
    window.EFRLoadout?.render?.();
    window.EFRHub?.render?.();
    return true;
  }

  if(slot==="backpack"){
    const old=save.equipment.backpack;
    const nextBackpack=cloneItem(item);

    ensureBackpackProgression(nextBackpack);
    applyBackpackProgression(nextBackpack);

    if(!old){
      // 初回装備（ポケット→バッグ）は入替ではない。
      // 中身はそのまま持ち越し、新しいバッグの形で配置し直す。
      const nextShape=carryGridShapeFor(nextBackpack);

      const nextLoot=
        player.loot
          .filter((_,index)=>index!==itemIndex)
          .map(cloneItem);

      try{
        inventoryGridLayout(nextLoot,nextShape.count,nextShape.cols,nextShape);
      }catch(error){
        logMessage("現在の荷物が新しいバッグに収まりません");
        inventoryGridFlash();
        return false;
      }

      save.equipment.backpack=nextBackpack;
      player.loot.splice(0,player.loot.length,...nextLoot);

      refreshBackpackCapacity();
      persist();
      renderInventory();
      return true;
    }

    /*
     * バッグ→バッグの入替は常に成功し、新しいバッグは空で始まる。
     * 携行品と旧バッグは丸ごと戻す（探索中は足元の「落とした
     * 荷物」、拠点では倉庫）。新しいバッグ自身は戻す対象に
     * 含めない。
     */
    const carryContents=
      player.loot.filter((_,index)=>index!==itemIndex);

    if(save.raidActive){
      createDroppedPile([...carryContents,old]);

      save.equipment.backpack=nextBackpack;
      player.loot.splice(0,player.loot.length);

      refreshBackpackCapacity();
      persist();
      renderInventory();
      if(openContainer)renderLootPanel();
      logMessage("バッグを入れ替えました。中身と古いバッグは足元に置きました");
      return true;
    }

    // 拠点: まず中身を倉庫へ。入らなかった分がある間は
    // 入替を中止し、旧バッグと残りは手元に残す。
    const contentSpill=spillCarryToStash(carryContents);

    if(contentSpill.rejected.length){
      const acceptedSet=new Set(contentSpill.accepted);
      const remaining=
        player.loot.filter(
          (entry,index)=>index===itemIndex||!acceptedSet.has(entry)
        );
      player.loot.splice(0,player.loot.length,...remaining);

      refreshBackpackCapacity();
      persist();
      renderInventory();
      inventoryGridFlash();
      logMessage("倉庫に空きがなく、バッグを入れ替えられませんでした");
      return false;
    }

    const bagSpill=spillCarryToStash([old]);

    if(bagSpill.rejected.length){
      // 中身は倉庫へ移ったが旧バッグが入らないので中止。
      // 手元には新しいバッグだけが残る。
      player.loot.splice(0,player.loot.length,item);

      refreshBackpackCapacity();
      persist();
      renderInventory();
      inventoryGridFlash();
      logMessage("倉庫に空きがなく、バッグを入れ替えられませんでした");
      return false;
    }

    save.equipment.backpack=nextBackpack;
    player.loot.splice(0,player.loot.length);

    refreshBackpackCapacity();
    persist();
    renderInventory();
    logMessage("バッグを入れ替えました。中身と古いバッグは倉庫へ戻しました");
    return true;
  }

  let target=slot;

  if(slot==="weapon"){
    target="weapon"+activeWeaponSlot;
  }

  const old=save.equipment[target];

  const nextLoot=
    player.loot
      .filter((_,index)=>index!==itemIndex)
      .map(cloneItem);

  if(old){
    nextLoot.push(cloneItem(old));
  }

  try{
    const swapShape=carryGridShape();
      inventoryGridLayout(nextLoot,swapShape.count,swapShape.cols,swapShape);
  }catch(error){
    logMessage("装備を交換するとバッグが満杯になります");
    inventoryGridFlash();
    return false;
  }

  save.equipment[target]=cloneItem(item);
  player.loot.splice(0,player.loot.length,...nextLoot);

  refreshBackpackCapacity();
  persist();
  renderInventory();
  return true;
}

function equipLootItemFromSource(item,slot){
  const source=openContainer;

  if(
    !source ||
    !Array.isArray(source.loot)
  ){
    return false;
  }

  // 敵が装備していたバッグの「装備」は、こぼし規則ではなく
  // 丸ごと入れ替えにする（キリアの規則）。敵の中身はそのまま
  // 持ち物になり、自分の旧バッグは中身ごと死体に残る。
  if(isEnemyWornBag(source,item)){
    return swapBagWithLootSource(item);
  }

  // バッグ単体の装備では中身はその場に残す（クローンへ中身を
  // 持ち込まないよう、先に切り離す）。
  if(item?.kind==="backpack"){
    detachBagContentsToSource(item);
  }

  const sourceIndex=source.loot.indexOf(item);

  // バッグの中身はバッグ側から取り除く。
  const owner=
    sourceIndex<0
      ? findBagOwner(source,item)
      : null;

  if(sourceIndex<0 && !owner){
    return false;
  }

  const temporaryItem=cloneItem(item);

  // 装備側へ渡るクローンに、敵装備の印は持ち込まない。
  delete temporaryItem.enemyGearSlot;

  player.loot.push(temporaryItem);

  // ドラッグで特定の装備枠へ落とした時は、その枠へ装備する
  // （バッグからの落下と同じ規則。ペットも equipItem 内で
  // アクティブ枠を見るため、枠指定は tryEquipSelectedToSlot 経由で
  // そのまま効く）。枠指定が無い呼び出し（情報バー等）は従来どおり。
  const equipped=
    slot
      ? tryEquipSelectedToSlot(temporaryItem,slot)
      : equipItem(temporaryItem);

  if(!equipped){
    const rollbackIndex=player.loot.indexOf(temporaryItem);

    if(rollbackIndex>=0){
      player.loot.splice(rollbackIndex,1);
    }

    return false;
  }

  if(owner){
    const innerIndex=owner.contents.indexOf(item);

    if(innerIndex>=0){
      owner.contents.splice(innerIndex,1);
    }
  }else{
    source.loot.splice(sourceIndex,1);
  }

  const openIndex=openLoot.indexOf(item);

  if(openIndex>=0){
    openLoot.splice(openIndex,1);
  }

  source.revealedLootCount=Math.max(
    0,
    Math.min(
      lootViewItems(source).length,
      (Number(source.revealedLootCount)||0)-1
    )
  );

  persist();
  renderInventory();
  renderLootPanel();

  return true;
}

/*
 * バッグごと入れ替え: ルート先のバッグと装備中のバッグを、中身
 * ごと丸ごと交換する（バッグ入替のこぼし規則の対象外で、
 * フィールドでの格上げ経路）。見つけたバッグの中身はそのまま
 * 新しい持ち物になり、自分の持ち物は古いバッグへ詰め直して
 * 同じ場所に残す。バッグ未装備なら中身ごとそのまま装備する
 * （ポケットの中身は持ち越し、新しいグリッドへ一緒に詰める）。
 * 相手が敵の装備バッグの時は、旧バッグは死体の装備バッグとして
 * 付け替え（gear.backpack へ移す）。判明状態は、元のバッグが
 * いた区間（バッグ＋中身）の判明分をそのまま引き継ぐ。
 */
function swapBagWithLootSource(bagItem){
  const source=openContainer;

  if(!source || !Array.isArray(source.loot)){
    return false;
  }

  if(!bagItem || bagItem.kind!=="backpack"){
    return false;
  }

  const sourceIndex=source.loot.indexOf(bagItem);

  if(sourceIndex<0){
    return false;
  }

  const oldBag=save.equipment?.backpack||null;

  if(oldBag===bagItem){
    return false;
  }

  // 敵の装備バッグとの入れ替えでは、自分の旧バッグは死体の
  // 装備バッグとして付け替える（ルート先の緩い1品にはしない）。
  // 調査状態の計算に、変更前の表示位置と判明数が要る。
  const wornSwap=isEnemyWornBag(source,bagItem);
  const viewBefore=lootViewItems(source);
  const foundViewIndex=viewBefore.indexOf(bagItem);
  const revealedBefore=Math.max(
    0,
    Math.min(
      viewBefore.length,
      Number(source.revealedLootCount)||0
    )
  );

  ensureBackpackProgression(bagItem);

  const foundContents=
    Array.isArray(bagItem.contents)
      ? bagItem.contents.filter(Boolean)
      : [];

  // 新しい持ち物が新しいグリッドに収まるか、クローンで先に
  // 確かめる（失敗したら何も変えずに断る）。
  const nextCarry=
    oldBag
      ? [...foundContents]
      : [...player.loot,...foundContents];

  const nextShape=carryGridShapeFor(bagItem);

  try{
    inventoryGridLayout(
      nextCarry.map(item=>cloneItem(item)),
      nextShape.count,
      nextShape.cols,
      nextShape
    );
  }catch(_){
    logMessage("バッグの中身が収まりません");
    return false;
  }

  // 自分の持ち物を古いバッグへ詰め直す（バッグ自身の形状で
  // 詰める。入り切らない分は同じルート先に別枠で残す）。
  const packedContents=[];
  const overflow=[];

  if(oldBag){
    ensureBackpackProgression(oldBag);

    const oldCapacity=Math.max(
      0,
      Number(oldBag.baseCapacity ?? oldBag.capacity)||0
    );
    const oldShape=
      backpackMaskShape(oldBag,1)||
      (oldCapacity>0
        ? rectGridShape(
            Math.max(1,Number(oldBag.gridCols)||3),
            oldCapacity
          )
        : null);

    for(const item of player.loot){
      const trial=[...packedContents,item];
      const pack=
        oldShape
          ? inventoryGridPack(trial,oldShape.count,oldShape.cols,oldShape)
          : null;

      if(pack){
        packedContents.push(item);

        trial.forEach((placed,i)=>{
          placed.gridX=pack.positions[i].x;
          placed.gridY=pack.positions[i].y;
        });
      }else{
        overflow.push(item);
      }
    }
  }

  if(oldBag){
    if(packedContents.length){
      oldBag.contents=packedContents;
    }else{
      delete oldBag.contents;
    }

    if(wornSwap){
      // 旧バッグは死体の装備バッグになる（gear.backpack へ移し、
      // 装備バッグの印も付け直す）。元のバッグと同じ位置に置き、
      // 判明状態は元の区間を引き継ぐ（下の判明数の計算）。
      if(source.gear){
        source.gear.backpack=oldBag;
      }

      oldBag.enemyWornBag=true;
    }

    source.loot.splice(sourceIndex,1,oldBag,...overflow);
  }else{
    source.loot.splice(sourceIndex,1);

    // 中身ごと持ち去ったら、死体はバッグを着けていない状態に
    // なる。
    if(wornSwap && source.gear){
      source.gear.backpack=null;
    }
  }

  save.equipment.backpack=bagItem;
  delete bagItem.contents;
  // 装備した時点で「敵の装備バッグ」ではなくなる。
  delete bagItem.enemyWornBag;
  player.loot.splice(0,player.loot.length,...nextCarry);

  refreshBackpackCapacity();

  try{
    const newCarryShape=carryGridShape();
    inventoryGridLayout(
      player.loot,
      newCarryShape.count,
      newCarryShape.cols,
      newCarryShape
    );
  }catch(_){
    // クローンでの事前確認と同じ条件のため通常は到達しない。
  }

  openLoot=lootViewItems(source);

  if(oldBag && wornSwap){
    // 入れ替え分の判明状態は、元のバッグの区間（バッグ＋中身）
    // の判明分を位置ごと引き継ぐ。元の区間で判明していた分だけ
    // 旧バッグの区間も判明したことになり（旧バッグの中身が
    // 少なければそこで頭打ち、多ければ残りは未判明）、区間の
    // 前後の品の判明数はそのまま保つ。未判明分は以後、通常の
    // 調査で判明していく。
    if(foundViewIndex>=0){
      const foundSegLen=foundContents.length+1;
      const oldSegLen=packedContents.length+1;
      const extent=Math.max(
        0,
        Math.min(
          foundSegLen,
          revealedBefore-foundViewIndex
        )
      );
      const inherited=Math.min(extent,oldSegLen);
      const afterExtent=Math.max(
        0,
        revealedBefore-(foundViewIndex+foundSegLen)
      );
      const beforeRevealed=Math.min(
        revealedBefore,
        foundViewIndex
      );

      source.revealedLootCount=Math.max(
        0,
        Math.min(
          openLoot.length,
          beforeRevealed+inherited+afterExtent
        )
      );
    }
  }else if(oldBag){
    const viewIndex=openLoot.indexOf(oldBag);

    if(viewIndex>=0){
      source.revealedLootCount=Math.max(
        Number(source.revealedLootCount)||0,
        Math.min(
          openLoot.length,
          viewIndex+1+packedContents.length
        )
      );
    }
  }

  persist();
  renderInventory();
  renderLootPanel();

  // 死体側に未判明分が残る場合は、調査を通常の流れで再開
  // する（パネルを開いた時と同じ入口）。
  if(
    wornSwap &&
    openContainer===source &&
    (Number(source.revealedLootCount)||0)<openLoot.length
  ){
    startLootReveal(source);
  }

  logMessage(
    oldBag
      ? "バッグごと入れ替えました"
      : "バッグを中身ごと装備しました"
  );

  return true;
}

/*
 * ルート1件の回収。従来はルート行のクリックハンドラ内にあった処理を
 * 関数化したもの（情報バーの「回収」とドラッグの落下処理が共用する）。
 * バッグに入らない時は理由をログに出して false を返す。
 * cell はドラッグで落としたマス。指定時はそのマスへ置き、
 * 置けないマスでは回収せず品をルート側に残す（バッグ内移動・
 * 装備解除と同じ作法。ドラッグ中は置けるマスが明るく出る）。
 */
function collectLootItemFromSource(item,cell){
  if(
    !openContainer ||
    !Array.isArray(openContainer.loot)
  ){
    return false;
  }

  const index=openLoot.indexOf(item);

  if(index<0){
    return false;
  }

  if(!backpackCanFit(item)){
    logMessage("バッグに空きがなくて回収できません");
    return false;
  }

  // バッグ単体の回収では中身はその場に残す（中身ごと持ち去る
  // のは「バッグごと入れ替え」だけ）。
  if(item.kind==="backpack"){
    detachBagContentsToSource(item);

    // addToBackpack はクローンを運ぶため、死体から離れる印は
    // クローン前に消す（失敗しても同一参照の判定は残る）。
    delete item.enemyWornBag;
  }

  // 敵装備の印も、クローンが持ち物側へ渡る前に消す（上の
  // enemyWornBag と同じ作法）。
  delete item.enemyGearSlot;

  if(!addToBackpack(item,cell)){
    return false;
  }

  removeLootFromSource(item);
  openLoot.splice(index,1);

  openContainer.revealedLootCount=Math.max(
    0,
    (Number(openContainer.revealedLootCount)||0)-1
  );

  persist();
  renderInventory();
  renderLootPanel();

  return true;
}

/*
 * アイテムをルート側へ戻す時の共通挿入。コンテナ側に容量制限は
 * 無い（既存のコンテナは出す専用で、受け入れ側の上限を持たない）。
 * 戻した品は自分で入れたものなので、調査済み範囲の末尾に割り当てて
 * 即座に判明状態で見えるようにする。
 */
function insertItemIntoOpenLoot(item){
  const source=openContainer;

  source.loot.push(item);

  const revealedCount=Math.max(
    0,
    Math.min(
      openLoot.length,
      Number(source.revealedLootCount)||0
    )
  );

  openLoot.splice(revealedCount,0,item);
  source.revealedLootCount=revealedCount+1;
}

function returnBagItemToLootSource(item){
  if(
    !openContainer ||
    !Array.isArray(openContainer.loot)
  ){
    return false;
  }

  const index=player.loot.indexOf(item);

  if(index<0){
    return false;
  }

  player.loot.splice(index,1);
  insertItemIntoOpenLoot(item);

  persist();
  renderInventory();
  renderLootPanel();

  return true;
}

function returnEquipmentToLootSource(slot){
  if(
    !openContainer ||
    !Array.isArray(openContainer.loot)
  ){
    return false;
  }

  const item=save.equipment?.[slot];

  if(!item){
    return false;
  }

  /*
   * バッグは「ルートへ戻す」操作でも開いているコンテナには
   * 入れず、中身ごと足元の「落とした荷物」にする（入替・
   * 取り外しと同じ規則）。ポケット（容量は基礎値）に戻る。
   */
  if(slot==="backpack"){
    createDroppedPile([...player.loot,item]);
    save.equipment.backpack=null;
    player.loot.splice(0,player.loot.length);

    refreshBackpackCapacity();
    persist();
    renderInventory();
    renderLootPanel();
    logMessage("バッグを中身ごと足元に置きました");
    return true;
  }

  insertItemIntoOpenLoot(cloneItem(item));
  save.equipment[slot]=null;

  refreshBackpackCapacity();
  persist();
  renderInventory();
  renderLootPanel();

  return true;
}

function toggleWeaponSlot(slot){
  if(slot!==1 && slot!==2)return;
  // 持ち替えで押しエッジ・バースト予約を捨てる（押しっぱなしで
  // 新武器が撃たない。段階4）。
  window.EFRCombat?.cancelFireInput?.();
  activeWeaponSlot=slot;
  // 二刀流ペア時はアクティブ枠＝主手。切り替えは主手・副手の入れ替え
  // になり、新しい主手から振り始める。
  pairNextSlot=slot;
  renderInventory();
}
function currentBuilding(){
  if(!world)return null;

  return world.buildings.find(b =>
    pointInRect(
      player.x,
      player.y,
      {
        x:b.x+10,
        y:b.y+10,
        w:b.w-20,
        h:b.h-20
      }
    )
  ) || null;
}

function buildingBlocked(c,b){
  const outer={
    x:b.x,
    y:b.y,
    w:b.w,
    h:b.h
  };

  // 扉は外形の外へ少しはみ出すので、扉矩形への当たりも見る
  // （弾・視線の点判定が扉中心で漏れないように）。
  if(
    !rectHitCircle(c,outer) &&
    !(b.door && rectHitCircle(c,b.door))
  )return false;

  if(Array.isArray(b.interiorWalls)){
    for(const w of b.interiorWalls){
      if(rectHitCircle(c,w))return true;
    }
  }

  const inner={
    x:b.x+15,
    y:b.y+15,
    w:b.w-30,
    h:b.h-30
  };

  const radius=Math.max(0,Number(c.r)||0);
  const innerSafe={
    x:inner.x+radius,
    y:inner.y+radius,
    w:Math.max(0,inner.w-radius*2),
    h:Math.max(0,inner.h-radius*2)
  };

  if(pointInRect(c.x,c.y,innerSafe)){
    return false;
  }

  const horizontalDoor=b.door.w>=b.door.h;
  const door=horizontalDoor
    ? {
        x:b.door.x+radius,
        y:b.door.y-radius-8,
        w:Math.max(0,b.door.w-radius*2),
        h:b.door.h+radius*2+16
      }
    : {
        x:b.door.x-radius-8,
        y:b.door.y+radius,
        w:b.door.w+radius*2+16,
        h:Math.max(0,b.door.h-radius*2)
      };

  if(pointInRect(c.x,c.y,door)){
    if(b.locked && !b.door.unlocked)return true;
    // 閉じた扉は移動・視線・弾を遮る（blocked 経由で全部に効く。
    // 音のこもりも hasLineOfSight 経由で連動する）。例外は敵ナビ
    // グリッド（navDoor）だけで、敵は扉前で開けてから通る。
    if(!b.door.open && !c.navDoor)return true;
    return false;
  }

  return true;
}

/* ===== 扉の開閉（2026-12-15 きりあ指示） =====
 * 扉は閉じた状態で始まり、自動では開かない・閉まらない。
 * プレイヤーは近づいて調べるボタン（「扉を開ける／閉める」）、
 * 敵は経路上で扉前に来たら開ける（moveEnemyToward）。
 * 閉じた扉は buildingBlocked 経由で移動・視線・弾を遮り、
 * 音は hasLineOfSight 経由でこもる。施錠扉は解錠まで開かない。 */
function doorCenter(building){
  const door=building?.door;
  if(!door)return null;
  return {x:door.x+door.w/2,y:door.y+door.h/2};
}

function doorIsLockedShut(building){
  return !!(building?.locked && !building.door?.unlocked);
}

// 扉の開閉の実体。音（空間化）と騒音（敵の警戒）を伴う。
// actor: "player" | "enemy"（騒音半径の差だけ）。
function setDoorOpen(building,open,actor="player"){
  const door=building?.door;
  if(!door)return false;
  const next=!!open;
  if(!!door.open===next)return false;
  if(next && doorIsLockedShut(building))return false;
  door.open=next;
  door.swingAt=performance.now();
  const center=doorCenter(building);
  playHitSound(next?"doorOpen":"doorClose",1,center);
  if(center){
    // 開閉音は近くの敵に聞こえる（閉扉の向こうでは LOS 減衰が掛かる）。
    emitNoise(center.x,center.y,actor==="enemy"?90:55,"door");
  }
  return true;
}

// 閉める時に扉の真上に誰かいたら閉められない（めり込み防止）。
function doorOccupied(building){
  const door=building?.door;
  if(!door)return false;
  const inDoor=(x,y)=>
    x>door.x-6 && x<door.x+door.w+6 &&
    y>door.y-6 && y<door.y+door.h+6;
  if(inDoor(player.x,player.y))return true;
  return enemies.some(enemy=>
    !enemy.dead && inDoor(enemy.x,enemy.y));
}

function toggleDoorForPlayer(building){
  if(!building?.door)return false;
  if(doorIsLockedShut(building)){
    return unlockBuilding(building);
  }
  if(building.door.open && doorOccupied(building)){
    logMessage("扉の前に何かいて閉められない");
    return false;
  }
  return setDoorOpen(building,!building.door.open,"player");
}

// 遮蔽状態（ダッコフ参考）: 低遮蔽に密着すると遮蔽状態になる。
// 遮蔽物が白く光り、自分の弾は遮蔽越しに通り、敵弾は遮蔽に当たる。
// 検知の溜まりも半分になる。
function playerCoverState(){
  if(!world||!Array.isArray(world.covers)||!player)return null;
  let best=null,bestDist=Infinity;
  for(const cv of world.covers){
    const dx=Math.max(cv.x-player.x,0,player.x-(cv.x+cv.w));
    const dy=Math.max(cv.y-player.y,0,player.y-(cv.y+cv.h));
    const d=Math.hypot(dx,dy);
    if(d<bestDist){bestDist=d;best=cv;}
  }
  return bestDist<=(player.r||14)+10?best:null;
}

function blocked(c){
  // Add a small shared margin so actors and projectiles do not skim wall edges.
  const radius=Math.max(0,Number(c.r)||0)+2;
  const collision={...c,r:radius};

  if(world.walls.some(w=>rectHitCircle(collision,w))){
    return true;
  }

  // バリケードは敵・視界・弾を遮るが、設置した側（プレイヤー）は乗り越えられる。
  // 貫通弾（pierceCover）はバリケード・木・障害物を貫通する（壁・建物は不可）。
  if(
    !c.pierceCover &&
    !c.isPlayer &&
    typeof activeBarricades!=="undefined" &&
    activeBarricades.some(w=>rectHitCircle(collision,w))
  ){
    return true;
  }

  for(const b of world.buildings){
    if(buildingBlocked(collision,b)){
      return true;
    }
  }

  // 木は移動・配置では幹の半径、視線・弾（cover指定）では
  // 少し広い遮蔽半径で当たる。移動まで広げると木立が壁になる。
  const treeCoverBonus=c.cover
    ? (window.EFRStealth?.TREE_COVER_RADIUS_BONUS ?? 6)
    : 0;
  if(!c.pierceCover&&(world.trees||[]).some(tree=>{
    if(tree.cut)return false;
    const dx=c.x-tree.x, dy=c.y-tree.y;
    const rr=radius+tree.r+treeCoverBonus;
    return dx*dx+dy*dy<rr*rr;
  })){
    return true;
  }

  if(!c.pierceCover&&(world.obstacles||[]).some(o=>{
    const dx=c.x-o.x, dy=c.y-o.y, rr=radius+o.r;
    return dx*dx+dy*dy<rr*rr;
  })){
    return true;
  }

  // フェンスは壁と同じく通り抜けできない（川・池・茂み・ぬかるみは通れる）。
  if((world.fences||[]).some(f=>rectHitCircle(collision,f))){
    return true;
  }

  // 低遮蔽（土嚢・木箱・塀）は移動・弾・視線を遮る。
  // 貫通弾（pierceCover）は低遮蔽を貫通する。
  if(!c.pierceCover&&!c.ignoreLowCover&&(world.covers||[]).some(cv=>rectHitCircle(collision,cv))){
    return true;
  }

  // 巣・封鎖（§21.2実装順序3）は移動・弾・視線を遮る破壊可能物。
  // 壊れたものは通れる。貫通弾は貫通する（ダメージも入らない）。
  if(!c.pierceCover&&(world.efrDangerObjects||[]).some(obj=>{
    if(!obj||obj.destroyed)return false;
    if(obj.r){
      const dx=c.x-obj.x, dy=c.y-obj.y, rr=radius+obj.r;
      return dx*dx+dy*dy<rr*rr;
    }
    return rectHitCircle(collision,obj);
  })){
    return true;
  }

  return false;
}

function movePlayer(dx,dy,dt){
  // 詠唱中も低速移動できる（速度側で0.35倍。完全停止は廃止）。
  const startX=player.x, startY=player.y;
  let nx=player.x+dx*dt;
  let ny=player.y+dy*dt;

  // 現在位置自体が障害物に埋まっている場合は移動を許可して抜ける
  // (2026-12-24実測: 軸分離判定だけだと埋没位置から全方向が
  // blockedになり、入力しても永久に動けなかった)。
  const embedded=blocked({
    x:player.x, y:player.y, r:player.r, isPlayer:true
  });
  let test={
    x:nx,
    y:player.y,
    r:player.r,
    isPlayer:true
  };

  if(embedded||!blocked(test)){
    player.x=nx;
  }

  test={
    x:player.x,
    y:ny,
    r:player.r,
    isPlayer:true
  };

  if(embedded||!blocked(test)){
    player.y=ny;
  }

  // 全方向が塞がれたポケットでは、空いている方向を探し、
  // 無ければ入力方向へ進んで抜ける (2026-12-24実測: 壁際の
  // ポケットで軸分離判定が全方向blockedになり永久停止した)。
  if(!embedded && player.x===startX && player.y===startY &&
      (dx||dy)){
    const stepLen=Math.hypot(nx-player.x,ny-player.y)||1;
    let escaped=false;
    for(const [ox,oy] of [[1,0],[1,1],[0,1],[-1,1],[-1,0],
        [-1,-1],[0,-1],[1,-1]]){
      const olen=Math.hypot(ox,oy);
      const tx=player.x+ox/olen*stepLen;
      const ty=player.y+oy/olen*stepLen;
      if(!blocked({x:tx,y:ty,r:player.r,isPlayer:true})){
        player.x=tx; player.y=ty; escaped=true; break;
      }
    }
    if(!escaped){ player.x=nx; player.y=ny; }
  }

  player.x=Math.max(25,Math.min(WORLD_W-25,player.x));
  player.y=Math.max(25,Math.min(WORLD_H-25,player.y));
}


/* 形状オブジェクト: {cols, rows, count, cells:Set<線形index y*cols+x>} */
function gridShapeBuild(cols,cellList){
  const cells=new Set();
  let rows=0;
  for(const pair of cellList){
    const x=pair[0],y=pair[1];
    cells.add(y*cols+x);
    if(y+1>rows)rows=y+1;
  }
  return {cols,rows,count:cells.size,cells};
}

/* 形状の妥当性（v3）。形状は連結した1つの塊（コンポーネント）で、
 *  - チャンキー: 外接矩形が縦横とも2以上かつ4マス以上、または
 *  - スロット: 1xN / Nx1 の直線（N>=2）
 * のどちらかであること。塊の中では「先端マス」
 * （直交隣接が1つだけのマス＝1個だけ飛び出た形）を禁止する。
 * 携行グリッドは容量どおりの矩形で、区画枠や生地帯は作らない。 */
function gridShapeComponents(shape){
  const cols=shape.cols,cells=shape.cells;
  const seen=new Set();
  const comps=[];
  for(const start of cells){
    if(seen.has(start))continue;
    const comp=[];
    const queue=[start];
    seen.add(start);
    while(queue.length){
      const cur=queue.pop();
      comp.push(cur);
      const x=cur%cols,y=Math.floor(cur/cols);
      const ns=[[x+1,y],[x-1,y],[x,y+1],[x,y-1]];
      for(const pair of ns){
        const nx=pair[0],ny=pair[1];
        if(nx<0||ny<0||nx>=cols)continue;
        const n=ny*cols+nx;
        if(cells.has(n)&&!seen.has(n)){seen.add(n);queue.push(n);}
      }
    }
    comps.push(comp);
  }
  return comps;
}

function gridShapeIsValid(shape){
  const cols=shape.cols,cells=shape.cells;
  if(!cells.size)return false;
  const degree=(idx)=>{
    const x=idx%cols,y=Math.floor(idx/cols);
    let n=0;
    const ns=[[x+1,y],[x-1,y],[x,y+1],[x,y-1]];
    for(const pair of ns){
      const nx=pair[0],ny=pair[1];
      if(nx<0||ny<0)continue;
      if(cells.has(ny*cols+nx))n++;
    }
    return n;
  };
  for(const comp of gridShapeComponents(shape)){
    let minX=cols,maxX=-1,minY=Infinity,maxY=-1;
    for(const idx of comp){
      const x=idx%cols,y=Math.floor(idx/cols);
      if(x<minX)minX=x;
      if(x>maxX)maxX=x;
      if(y<minY)minY=y;
      if(y>maxY)maxY=y;
    }
    const w=maxX-minX+1,h=maxY-minY+1;
    const isSlot=(w===1&&h>=2&&comp.length===h)||
      (h===1&&w>=2&&comp.length===w);
    const isChunky=w>=2&&h>=2&&comp.length>=4;
    if(!isSlot&&!isChunky)return false;
    if(!isSlot){
      for(const idx of comp)if(degree(idx)===1)return false;
    }
  }
  for(const idx of cells)if(degree(idx)===0)return false;
  return true;
}

/* 形状を target マスまで拡張する（ポケット分・各種容量ボーナス用）。
 * v2: 既存の区画には触らず、本体の下に生地1行を挟んで
 * 「底ポケット帯」を2x2ブロック単位（左→右、帯ごと）で追加していく。
 * 目標到達後、区画ルール（先端マス禁止など）に反する場合は
 * ストリームを続けて解消する（切り上げは解消に必要な分だけ）。 */
function extendGridShape(shape,target){
  const cols=shape.cols;
  const cells=new Set(shape.cells);
  const want=Math.max(
    cells.size,
    Math.floor(Number(target)||cells.size)
  );
  const snapshot=()=>{
    let rows=0;
    for(const idx of cells)rows=Math.max(rows,Math.floor(idx/cols)+1);
    return {cols,rows,count:cells.size,cells};
  };
  if(cells.size>=want)return snapshot();

  const cand=[];
  const gapY=shape.rows+1;
  for(let by=gapY;by<gapY+80;by+=2){
    for(let bx=0;bx<cols;bx+=2){
      cand.push(by*cols+bx);
      if(bx+1<cols)cand.push(by*cols+bx+1);
      cand.push((by+1)*cols+bx);
      if(bx+1<cols)cand.push((by+1)*cols+bx+1);
    }
  }
  let i=0;
  const skipExisting=()=>{
    while(i<cand.length&&cells.has(cand[i]))i++;
  };
  skipExisting();
  while(cells.size<want&&i<cand.length){cells.add(cand[i]);i++;skipExisting();}
  while(i<cand.length&&!gridShapeIsValid(snapshot())){
    cells.add(cand[i]);i++;skipExisting();
  }
  return snapshot();
}

function backpackMaskData(item){
  if(!item)return null;
  return BACKPACK_GRID_MASKS[String(item.name||"")]||null;
}

/* バッグ単体の形状（そのバッグのレア度でのマスクそのもの）。
 * rarityOverride を渡すとそのレア度の形状（旧バッグ詰め直し用）。 */
function backpackMaskShape(item,rarityOverride){
  const data=backpackMaskData(item);
  if(!data)return null;
  ensureBackpackProgression(item);
  const rarity=Math.min(
    5,
    Math.max(1,Math.floor(Number(rarityOverride||item.rarity)||1))
  );
  const target=data.caps[rarity-1];
  const list=[];
  data.mask.forEach((row,y)=>{
    [...row].forEach((c,x)=>{if(c==="1")list.push([x,y]);});
  });
  const add=Math.max(0,target-list.length);
  for(let i=0;i<add;i++){
    const g=data.growth[i];
    if(g)list.push(g);
  }
  return gridShapeBuild(data.cols,list);
}

function rectGridShape(cols,count){
  const list=[];
  const n=Math.max(1,Math.floor(Number(count)||1));
  for(let i=0;i<n;i++)list.push([i%cols,Math.floor(i/cols)]);
  return gridShapeBuild(cols,list);
}

function currentBagBonusCells(){
  return Math.max(
    0,
    Math.floor(
      Number(window.EFREquipmentOptions?.statBonuses?.().bagBonus)||0
    )
  );
}

/* 携行グリッドの形状。列数はバッグ定義（マスク登録済みはその列数、
 * 未登録は gridCols、バッグなしはポケット3列）、マス数は容量の目標値
 * （バッグ装備時はバッグ容量、未装備時はポケット基礎9。いずれも
 * ＋各種ボーナス）ちょうど。 */
function backpackCarryShape(item){
  const target=
    backpackCapacityForItem(item)+currentBagBonusCells();
  const cols=item?backpackGridCols(item):EFR_POCKET_GRID_COLUMNS;
  // 携行グリッドは容量どおりのマス数を、隙間の無い矩形で出す
  // （2026-12-13、きりあ指摘「20マスじゃなくない？あとなんか変では？」）。
  // 旧形はバッグ本体の下に生地1行を挟んで底ポケット帯を足していたため、
  // 当時の小型29マスが「5列×4行＋空行＋2行」に見え、区画枠も
  // 2/1/2列と不均一だった。列数はバッグ定義のまま、行は容量から導き、
  // 最終行だけ容量の端数ぶんになる（倉庫グリッドと同じ形）。
  return rectGridShape(cols,target);
}

function carryGridShape(){
  return backpackCarryShape(equippedBackpack()||null);
}

function carryGridShapeFor(bagItem){
  return backpackCarryShape(bagItem||null);
}

const INVENTORY_GRID_SPECS=Object.freeze({
  // v5（2026-12-09）: 全体スケール再編（面積梯子・板状クラス・バッグ連動。提案書 efr_grid_scale_proposal）
  // v4: 素材の性質別サイズ・設計図・弾薬Lv・部品の明示定義（デフォルト任せ解消）
  "夜光石":[1,1],"ほうれん草の種":[1,1],"アマランサスの種":[1,1],"アーティチョークの種":[1,1],"イチゴの種":[1,1],"カボチャの種":[1,1],"カリフラワーの種":[1,1],"キャベツの種":[1,1],"クランベリーの種":[1,1],"ケールの種":[1,1],"コーヒーの種":[1,1],"サツマイモの種":[1,1],"サボテンの種":[1,1],"サマースクワッシュの種":[1,1],"サマースパングルの種":[1,1],"サヤエンドウの種":[1,1],"ジャガイモの種":[1,1],"スイートジェムベリーの種":[1,1],"スターフルーツの種":[1,1],"タロイモの根の種":[1,1],"チューリップの種":[1,1],"チンゲンサイの種":[1,1],"トウガラシの種":[1,1],"トウモロコシの種":[1,1],"トマトの種":[1,1],"ナスの種":[1,1],"ニンジンの種":[1,1],"ニンニクの種":[1,1],"ネギの種":[1,1],"パイナップルの種":[1,1],"パウダーメロンの種":[1,1],"パースニップの種":[1,1],"ヒマワリの種":[1,1],"ビーツの種":[1,1],"フェアリーローズの種":[1,1],"ブドウの種":[1,1],"ブルージャズの種":[1,1],"ブルーベリーの種":[1,1],"ブロッコリーの種":[1,1],"ホップの種":[1,1],"ポピーの種":[1,1],"メロンの種":[1,1],"ラディッシュの種":[1,1],"ルバーブの種":[1,1],"古代の種":[1,1],"大根の種":[1,1],"小麦の種":[1,1],"玄米の種":[1,1],"白菜の種":[1,1],"茶の種":[1,1],"赤キャベツの種":[1,1],"野菜の種":[1,1],"アプリコットの苗木":[1,2],"サクランボの苗木":[1,2],"オレンジの苗木":[1,2],"レモンの苗木":[1,2],"ザクロの苗木":[1,2],"リンゴの苗木":[1,2],"マンゴーの苗木":[1,2],"バナナの苗木":[1,2],"モモの苗木":[1,2],"堆肥":[2,1],"成長肥料":[2,1],"品質肥料":[2,1],"牛乳":[1,2],"油":[1,2],"酢":[1,2],"メープルシロップ":[1,2],"魚":[1,2],"海藻":[1,2],"飲料水":[1,2],"チーズ":[2,1],"砂糖":[2,1],"小麦粉":[2,1],"コーンミール":[2,1],"玄米":[2,1],"卵":[1,1],"マヨネーズ":[1,1],"ショウガ":[1,1],"ココナッツ":[1,1],"貝":[1,1],"キノコ":[1,1],"山菜":[1,1],"木の実":[1,1],"スモモ":[1,1],"カボチャ":[2,2],"メロン":[2,2],"カリフラワー":[2,1],"ケール":[2,1],"チンゲンサイ":[2,1],"赤キャベツ":[2,1],"アマランサス":[1,2],"トウモロコシ":[1,2],"ナス":[1,2],"ニンジン":[1,2],"パースニップ":[1,2],"パイナップル":[1,2],"バナナ":[1,2],"ヒマワリ":[1,2],"ルバーブ":[1,2],"小麦":[1,2],"大根":[1,2],"アーティチョーク":[1,1],"アプリコット":[1,1],"クランベリー":[1,1],"コーヒー豆":[1,1],"サツマイモ":[1,1],"サヤエンドウ":[1,1],"ジャガイモ":[1,1],"タロイモの根":[1,1],"トウガラシ":[1,1],"トマト":[1,1],"ニンニク":[1,1],"ビーツ":[1,1],"ブルージャズ":[1,1],"ブルーベリー":[1,1],"ポピー":[1,1],"マンゴー":[1,1],"ラディッシュ":[1,1],"リンゴ":[1,1],"サクランボ":[1,1],"オレンジ":[1,1],"レモン":[1,1],"モモ":[1,1],"ザクロ":[1,1],"設計図：矢":[1,1],"設計図：バット":[1,1],"設計図：ハンマー":[1,1],"設計図：手斧":[1,1],"設計図：マチェット":[1,1],"設計図：ロングソード":[1,1],"設計図：槍":[1,1],"設計図：トンファー":[1,1],"設計図：戦斧":[1,1],"設計図：モーニングスター":[1,1],"設計図：大剣":[1,1],"設計図：薙刀":[1,1],"設計図：ハンドガン":[1,1],"設計図：SMG":[1,1],"設計図：ショットガン":[1,1],"設計図：アサルトライフル":[1,1],"設計図：マークスマンライフル":[1,1],"設計図：スナイパーライフル":[1,1],"設計図：ボルトアクション":[1,1],"設計図：狩猟弓":[1,1],"設計図：コンポジットボウ":[1,1],"設計図：破片手榴弾":[1,1],"設計図：ガードシールド":[1,1],"設計図：簡易バリケード":[1,1],"設計図：簡易トラップ":[1,1],"設計図：煙幕弾":[1,1],"設計図：デコイ弾":[1,1],"設計図：クロスボウ":[1,1],"設計図：戦術ヘルメット":[1,1],"設計図：ランタン":[1,1],"設計図：ヘッドライト":[1,1],"設計図：夜視ゴーグル":[1,1],"設計図：戦闘アーマー":[1,1],"設計図：化学防護スーツ":[1,1],"設計図：戦術ブーツ":[1,1],"設計図：9mm弾":[1,1],"設計図：12ゲージ弾":[1,1],"設計図：5.56mm弾":[1,1],"設計図：7.62mm弾":[1,1],"設計図：医療キット":[1,1],"設計図：高性能医療キット":[1,1],"設計図：戦闘用メディキット":[1,1],"設計図：完全回復剤":[1,1],"設計図：再生薬":[1,1],"設計図：興奮剤":[1,1],"設計図：魔力回復薬":[1,1],"設計図：高濃度魔力薬":[1,1],"設計図：精製魔力エリクサー":[1,1],"設計図：超濃縮魔力剤":[1,1],"設計図：簡易ヘルメット":[1,1],"設計図：防護ヘルメット":[1,1],"設計図：軽量アーマー":[1,1],"設計図：防護ベスト":[1,1],"設計図：小型バックパック":[1,1],"設計図：タクティカルバックパック":[1,1],"設計図：大型バックパック":[1,1],"設計図：修理キット・改":[1,1],"設計図：炎の杖":[1,1],"設計図：氷の杖":[1,1],"設計図：雷の杖":[1,1],"設計図：木刀":[1,1],"設計図：竹刀":[1,1],"設計図：警棒":[1,1],"設計図：包丁":[1,1],"設計図：肉切り包丁":[1,1],"設計図：鉈":[1,1],"設計図：剪定鋏":[1,1],"設計図：バール":[1,1],"設計図：金槌":[1,1],"設計図：鎌":[1,1],"設計図：草刈り鎌":[1,1],"設計図：サバイバルナイフ":[1,1],"設計図：ボウイナイフ":[1,1],"設計図：タントー":[1,1],"設計図：ダガー":[1,1],"設計図：ククリ":[1,1],"設計図：脇差":[1,1],"設計図：竹槍":[1,1],"設計図：打刀":[1,1],"設計図：日本刀":[1,1],"設計図：軍刀":[1,1],"設計図：居合刀":[1,1],"設計図：太刀":[1,1],"設計図：レイピア":[1,1],"設計図：エストック":[1,1],"設計図：三叉槍":[1,1],"設計図：ハルバード":[1,1],"設計図：グレイブ":[1,1],"設計図：ウォークラブ":[1,1],"設計図：パルチザン":[1,1],"設計図：野太刀":[1,1],"設計図：斬馬刀":[1,1],"設計図：クレイモア":[1,1],"設計図：ツヴァイヘンダー":[1,1],"設計図：スパイククラブ":[1,1],"設計図：フレイル":[1,1],"設計図：戦鎚":[1,1],"設計図：両手戦鎚":[1,1],"設計図：大金槌":[1,1],"設計図：チェーンソー":[1,1],"設計図：Glock 26":[1,1],"設計図：M1911":[1,1],"設計図：デザートイーグル":[1,1],"設計図：コルト・パイソン":[1,1],"設計図：CZ 75":[1,1],"設計図：Glock 18":[1,1],"設計図：MAC-10":[1,1],"設計図：トンプソン":[1,1],"設計図：UMP45":[1,1],"設計図：MP5SD":[1,1],"設計図：MP5":[1,1],"設計図：ベクター":[1,1],"設計図：モスバーグ 500":[1,1],"設計図：M870":[1,1],"設計図：Saiga-12":[1,1],"設計図：AA-12":[1,1],"設計図：ベネリ M4":[1,1],"設計図：SPAS-12":[1,1],"設計図：AKS-74U":[1,1],"設計図：AK-47":[1,1],"設計図：SCAR-H":[1,1],"設計図：HK416":[1,1],"設計図：AS Val":[1,1],"設計図：M16":[1,1],"設計図：M4A1":[1,1],"設計図：SR-25":[1,1],"設計図：M14":[1,1],"設計図：Mk 14 EBR":[1,1],"設計図：PSG-1":[1,1],"設計図：SVD":[1,1],"設計図：M24":[1,1],"設計図：VSS":[1,1],"設計図：AWP":[1,1],"設計図：M200":[1,1],"設計図：バレットM82":[1,1],"設計図：M700":[1,1],"設計図：ウィンチェスター M70":[1,1],"設計図：Kar98k":[1,1],"設計図：モシン・ナガン":[1,1],"設計図：M40":[1,1],"設計図：作業用ヘルメット":[1,1],"設計図：防塵マスク":[1,1],"設計図：登山ヘルメット":[1,1],"設計図：狩猟帽":[1,1],"設計図：バイザーキャップ":[1,1],"設計図：医療用キャップ":[1,1],"設計図：防寒フード":[1,1],"設計図：革の頭巾":[1,1],"設計図：タクティカルゴーグル":[1,1],"設計図：防音ヘッドセット":[1,1],"設計図：溶接マスク":[1,1],"設計図：消防ヘルメット":[1,1],"設計図：警備ヘルメット":[1,1],"設計図：鎖頭巾":[1,1],"設計図：防弾ヘルメット":[1,1],"設計図：鉄兜":[1,1],"設計図：フルフェイスヘルメット":[1,1],"設計図：重装ヘルメット":[1,1],"設計図：アサルトヘルメット":[1,1],"設計図：作業着":[1,1],"設計図：医療用白衣":[1,1],"設計図：革ジャケット":[1,1],"設計図：防寒コート":[1,1],"設計図：狩猟ベスト":[1,1],"設計図：ライダースジャケット":[1,1],"設計図：消防服":[1,1],"設計図：チェーンメイル":[1,1],"設計図：防刃ベスト":[1,1],"設計図：防弾チョッキ":[1,1],"設計図：プレートキャリア":[1,1],"設計図：迷彩アーマー":[1,1],"設計図：ケブラーベスト":[1,1],"設計図：カーボンアーマー":[1,1],"設計図：爆発物処理スーツ":[1,1],"設計図：工兵アーマー":[1,1],"設計図：重装アーマー":[1,1],"設計図：セラミックアーマー":[1,1],"設計図：突撃アーマー":[1,1],"設計図：チタンアーマー":[1,1],"設計図：作業ズボン":[1,1],"設計図：登山パンツ":[1,1],"設計図：革のレギンス":[1,1],"設計図：防寒ズボン":[1,1],"設計図：狩猟ズボン":[1,1],"設計図：膝当てセット":[1,1],"設計図：ライダースパンツ":[1,1],"設計図：消防ズボン":[1,1],"設計図：タクティカルパンツ":[1,1],"設計図：チェーンレギンス":[1,1],"設計図：防刃レギンス":[1,1],"設計図：ケブラーレギンス":[1,1],"設計図：迷彩レギンス":[1,1],"設計図：プレートレギンス":[1,1],"設計図：防弾レギンス":[1,1],"設計図：カーボンレギンス":[1,1],"設計図：工兵レギンス":[1,1],"設計図：重装レギンス":[1,1],"設計図：セラミックレギンス":[1,1],"設計図：チタンレギンス":[1,1],"設計図：ウエストポーチ":[1,1],"設計図：折りたたみバッグ":[1,1],"設計図：ショルダーバッグ":[1,1],"設計図：トートバッグ":[1,1],"設計図：デイパック":[1,1],"設計図：レザーバッグ":[1,1],"設計図：スカウトパック":[1,1],"設計図：ボストンバッグ":[1,1],"設計図：キャンバスリュック":[1,1],"設計図：医療リュック":[1,1],"設計図：ハイキングリュック":[1,1],"設計図：工事用バッグ":[1,1],"設計図：パトロールパック":[1,1],"設計図：防水ドライバッグ":[1,1],"設計図：登山リュック":[1,1],"設計図：軍用リュック":[1,1],"設計図：フレームリュック":[1,1],"設計図：サバイバルパック":[1,1],"設計図：遠征リュック":[1,1],"設計図：エクスペディションパック":[1,1],"設計図：タイタンパック":[1,1],"設計図：9mm弾 Lv.2":[1,1],"設計図：9mm弾 Lv.3":[1,1],"設計図：9mm弾 Lv.4":[1,1],"設計図：9mm弾 Lv.5":[1,1],"設計図：12ゲージ弾 Lv.2":[1,1],"設計図：12ゲージ弾 Lv.3":[1,1],"設計図：12ゲージ弾 Lv.4":[1,1],"設計図：12ゲージ弾 Lv.5":[1,1],"設計図：5.56mm弾 Lv.2":[1,1],"設計図：5.56mm弾 Lv.3":[1,1],"設計図：5.56mm弾 Lv.4":[1,1],"設計図：5.56mm弾 Lv.5":[1,1],"設計図：7.62mm弾 Lv.2":[1,1],"設計図：7.62mm弾 Lv.3":[1,1],"設計図：7.62mm弾 Lv.4":[1,1],"設計図：7.62mm弾 Lv.5":[1,1],"設計図：矢 Lv.2":[1,1],"設計図：矢 Lv.3":[1,1],"設計図：矢 Lv.4":[1,1],"設計図：矢 Lv.5":[1,1],"9mm Lv.2":[1,1],"9mm Lv.3":[1,1],"9mm Lv.4":[1,1],"9mm Lv.5":[1,1],"12ゲージ Lv.2":[1,1],"12ゲージ Lv.3":[1,1],"12ゲージ Lv.4":[1,1],"12ゲージ Lv.5":[1,1],"5.56mm Lv.2":[1,1],"5.56mm Lv.3":[1,1],"5.56mm Lv.4":[1,1],"5.56mm Lv.5":[1,1],"7.62mm Lv.2":[1,1],"7.62mm Lv.3":[1,1],"7.62mm Lv.4":[1,1],"7.62mm Lv.5":[1,1],"矢 Lv.2":[1,1],"矢 Lv.3":[1,1],"矢 Lv.4":[1,1],"矢 Lv.5":[1,1],"部品":[1,1],
  // 近接武器
  "ナイフ":[1,2],
  "ショートソード":[1,2],
  "鉄パイプ":[1,3],
  "棍棒":[1,2],
  "斧":[1,3],
  "バット":[1,3],
  "ハンマー":[1,3],
  "手斧":[1,3],
  "マチェット":[1,3],
  "槍":[1,4],
  "トンファー":[1,2],
  "戦斧":[1,3],
  "モーニングスター":[1,3],
  "ロングソード":[1,3],
  "大剣":[1,4],
  "薙刀":[1,4],

  // 銃器
  "ハンドガン":[2,2],
  "SMG":[3,2],
  "ショットガン":[4,2],
  "アサルトライフル":[4,2],
  "マークスマンライフル":[5,2],
  "スナイパーライフル":[5,2],
  "ボルトアクション":[5,2],

  // 特殊素材（大きく重い：持って帰る判断そのものが緊張になる）
  // 中心核3種（設計書§21.2）は同じ格に揃える
  "変異核":[3,4],"毒性核":[3,4],"エネルギー核":[3,4],

  // 弓・魔法
  "狩猟弓":[2,4],
  "コンポジットボウ":[2,4],
  "クロスボウ":[3,2],
  "破片手榴弾":[1,1],
  "煙幕弾":[1,1],
  "火炎瓶":[1,1],
  "毒瓶":[1,1],
  "油瓶":[1,1],
  "閃光弾":[1,1],
  "デコイ弾":[1,1],
  "簡易トラップ":[1,1],
  "簡易バリケード":[2,2],
  "ガードシールド":[2,3],
  "魔法の杖":[1,4],
  "炎の杖":[1,4],
  "氷の杖":[1,4],
  "雷の杖":[1,4],

  // ヘルメット
  
  "防護マスク":[2,2],
  "軽量ヘルメット":[2,2],
  "防護ヘルメット":[2,2],
  "戦術ヘルメット":[2,2],

  // 胴防具
  "軽量アーマー":[3,2],
  "防護ベスト":[3,2],
  "戦闘アーマー":[3,2],

  // 脚防具
  "軽量ブーツ":[2,2],
  "防護ブーツ":[2,2],
  "戦術ブーツ":[2,2],

  // バッグ（装備時容量とは独立した倉庫占有サイズ）
  "小型バックパック":[2,2],
  "タクティカルバックパック":[2,3],
  "大型バックパック":[3,3],

  // HP回復
  "応急包帯":[1,1],
  "止血帯":[1,1],
  "副木":[1,1],
  "医療キット":[1,2],
  "高性能医療キット":[2,2],
  "戦闘用メディキット":[2,2],
  "完全回復剤":[2,2],
  "再生薬":[1,2],
  "興奮剤":[1,1],
  "夜視の薬":[1,1],
  "耐毒の薬":[1,1],
  "軽身の薬":[1,1],
  "化学防護スーツ":[3,2],

  // MP回復
  "微量魔力薬":[1,1],
  "魔力回復薬":[1,2],
  "高濃度魔力薬":[2,2],
  "精製魔力エリクサー":[2,2],
  "超濃縮魔力剤":[2,2],

  // 弾薬
  "9mm弾":[1,1],
  "9mm":[1,1],
  "12ゲージ弾":[1,1],
  "12ゲージ":[1,1],
  "5.56mm弾":[1,1],
  "5.56mm":[1,1],
  "7.62mm弾":[1,1],
  "7.62mm":[1,1],
  "矢":[1,1],

  // 素材（素材ごとに個別の倉庫・バッグ占有形状を定義）
  "鉄くず":[1,2],
  "木材":[1,4],
  "木の苗":[1,2],
  "布":[2,1],
  "革":[1,2],
  "ボルト":[1,1],
  "ネジ":[1,1],
  "電子部品":[1,1],
  "バッテリー":[1,2],
  "ケーブル":[1,4],
  "ガラス":[2,2],
  "プラスチック":[2,1],
  "医療素材":[1,1],
  "火薬":[1,1],
  "接着剤":[1,1],
  "高品質金属":[2,1],

  // 追加素材
  "銅線":[1,2],
  "アルミ片":[1,1],
  "ゴム片":[1,1],
  "金属板":[2,1],
  "金属パイプ":[1,4],
  "歯車":[1,1],
  "スプリング":[1,1],
  "軸受":[1,1],
  "モーター":[2,2],
  "精密部品":[1,1],
  "センサー":[1,1],
  "光学部品":[1,1],
  "マイクロチップ":[1,1],
  "半導体":[1,1],
  "トランジスタ":[1,1],
  "ヒューズ":[1,1],
  "電池セル":[1,1],
  "絶縁材":[2,1],
  "コネクタ":[1,1],
  "レンズ":[1,1],
  "研磨材":[1,1],
  "化学薬品":[1,2],
  "試薬":[1,1],
  "サンプル容器":[1,1],
  "滅菌ガーゼ":[1,1],
  "医療テープ":[1,1],
  "樹脂":[1,1],
  "繊維":[1,1],
  "強化布":[2,1],
  "合成皮革":[2,1],
  "木材接着剤":[1,1],
  "工具鋼":[2,1],

  // 追加素材 第2弾
  "鉄鉱石":[2,2],"銅鉱石":[2,2],"石炭":[2,1],"粘土":[2,1],
  "石材":[2,1],"砂利":[1,1],"石灰石":[2,1],"砂鉄":[1,1],
  "錫鉱石":[2,2],"亜鉛鉱石":[2,2],"鉛鉱石":[2,2],"硫黄":[1,1],
  "硝石":[1,1],"黒曜石":[2,1],"銅板":[2,1],"鉛板":[2,1],
  "銀鉱石":[2,2],"金鉱石":[2,2],"チタン鉱石":[2,2],"タングステン鉱石":[2,2],
  "ニッケル鉱石":[2,2],"コバルト鉱石":[2,2],"ボーキサイト":[2,2],"石英":[1,2],
  "錫材":[2,1],"銀材":[2,1],"金材":[2,1],"プラチナ材":[2,1],
  "松材":[1,4],"杉材":[1,4],"竹材":[1,4],"樹皮":[2,1],
  "木炭":[2,1],"檜材":[1,4],"樫材":[1,4],"桐材":[1,4],
  "桜材":[1,4],"籐材":[1,2],"コルク":[1,1],"麻縄":[1,2],
  "黒檀材":[1,4],"紫檀材":[1,4],"綿布":[2,1],"麻布":[2,1],
  "羊毛":[2,1],"フェルト":[2,1],"毛皮":[2,1],"牛革":[2,2],
  "豚革":[1,1],"鹿革":[2,1],"絹布":[1,1],"帆布":[2,1],
  "デニム布":[2,1],"ナイロン布":[2,1],"防水布":[2,1],"獣皮":[2,2],
  "蛇革":[1,2],"ワニ革":[2,1],"ケブラー繊維":[1,1],"カーボン繊維":[1,1],
  "迷彩布":[2,1],"断熱布":[2,1],"磁石":[1,1],"抵抗器":[1,1],
  "コンデンサ":[1,1],"リード線":[1,2],"ダイオード":[1,1],"リレー":[1,1],
  "スイッチ":[1,1],"ソケット":[1,1],"アンテナ":[1,2],"スピーカー":[1,1],
  "マイクロフォン":[1,1],"LEDランプ":[1,1],"基板材":[2,1],"ネオジム磁石":[1,1],
  "シリコンウェハ":[1,1],"光ファイバー":[1,2],"ディスプレイ":[2,1],"カメラモジュール":[1,1],
  "GPSモジュール":[1,1],"通信モジュール":[1,1],"ジャイロセンサー":[1,1],"サーボモーター":[2,1],
  "工業用塩":[2,1],"ワックス":[1,1],"乾燥剤":[1,1],"エタノール":[1,2],
  "アセトン":[1,2],"潤滑油":[1,2],"グリース":[1,1],"染料":[1,1],
  "顔料":[1,1],"活性炭":[1,1],"防錆剤":[1,1],"切削油":[1,2],
  "硫酸":[1,2],"塩酸":[1,2],"過酸化水素":[1,2],"触媒":[1,1],
  "冷媒":[1,1],"硬化剤":[1,1],"包帯":[1,1],"ゴム手袋":[1,1],
  "消毒液":[1,2],"縫合糸":[1,1],"注射針":[1,1],"輸液チューブ":[1,2],
  "酸素マスク":[1,1],"防護フィルタ":[1,1],"ラテックス":[1,2],"シリコーン":[1,1],
  "血清":[1,1],"培養液":[1,2],"保存液":[1,2],"ビタミン原末":[1,1],
  "調味塩":[1,1],"胡椒":[1,1],"酵母":[1,1],"だし素材":[1,1],
  "醤油":[1,2],"味噌":[1,1],"料理酒":[1,2],"みりん":[1,2],
  "香辛料":[1,1],"干し椎茸":[1,1],"水晶":[1,2],"アメジスト":[1,1],
  "琥珀":[1,1],"真珠":[1,1],"翡翠":[1,1],"ルビー":[1,1],
  "サファイア":[1,1],"エメラルド":[1,1],"ダイヤモンド":[1,1],"プラチナ塊":[1,1],
  "釘":[1,1],"鋲":[1,1],"ロープ":[1,3],"ワイヤー":[1,3],
  "チェーン":[1,3],"ヒンジ":[1,1],"取っ手":[1,1],"滑車":[1,1],
  "リベット":[1,1],"キャスター":[1,1],"ベルト材":[1,2],"ホース":[1,3],
  "パッキン":[1,1],"フィルター":[1,1],"ガスケット":[1,1],"圧力計":[1,1],
  "油圧シリンダー":[1,2],"空圧バルブ":[1,1],

  // 中間素材
  "加工金属":[2,1],
  "回路基板":[2,2],
  "医療キット素材":[2,1],
  "絶縁配線":[1,2],
  "金属部品":[1,1],
  "精密機械部品":[1,1],
  "駆動ユニット":[2,2],
  "電子制御部品":[1,1],
  "センサーユニット":[2,3],
  "光学ユニット":[2,3],
  "高性能電池":[1,2],
  "化学試薬セット":[2,2],
  "医療繊維素材":[1,1],
  "合成補強材":[2,1],
  "強化素材":[1,2],
  "鋼材":[2,1],"真鍮材":[2,1],"青銅材":[2,1],"ステンレス鋼":[2,1],
  "チタン合金材":[2,1],"タングステン鋼材":[2,1],"ニッケル合金材":[2,1],"装甲板":[2,4],"ソーラーパネル":[2,4],"長尺フレーム":[2,8],
  "金属フレーム":[3,2],"金属メッシュ":[2,1],"金属ケース":[2,2],"バネ鋼材":[2,1],
  "制御基板":[2,2],"電源ユニット":[2,2],"通信ユニット":[2,2],"映像ユニット":[2,2],
  "音響ユニット":[2,2],"統合センサー":[2,3],"サーボユニット":[2,2],"演算ユニット":[2,2],
  "記録ユニット":[2,2],"照明ユニット":[2,2],"皮革シート":[2,1],"補強ベルト":[1,2],
  "防弾布材":[2,1],"断熱シート":[2,1],"防水シート":[2,1],"収納ポーチ":[1,1],
  "補強ストラップ":[1,2],"複合繊維材":[2,1],"特殊接着剤":[1,1],"硬化樹脂材":[2,1],
  "潤滑剤":[1,1],"防錆コーティング":[1,1],"爆薬素材":[2,1],"冷却ジェル":[1,1],
  "導電ペースト":[1,1],"絶縁コーティング":[1,1],"縫合セット":[1,1],"輸液セット":[2,2],
  "防護スーツ素材":[1,2],"滅菌パック":[1,1],"応急処置素材":[1,1],"培養キット":[2,2],
  "集成材":[1,4],"合板材":[2,1],"木製フレーム":[2,1],"木製グリップ":[1,1],
  "強化木材":[1,4],"木工部品":[1,1],

  // 修理・戦利品
  "修理キット・改":[2,1],
  "貴重品":[2,2],
  "懐中時計":[1,1],
  "宝石":[1,1],
  "金塊":[2,2],
  "紋章板":[2,3],"金箔パネル":[2,4],"大型記録板":[2,3],"記念碑オブジェクト":[6,6],
  "極秘文書":[1,1],

  // 装備大量追加分
  "木刀":[1,2],
  "竹刀":[1,2],
  "警棒":[1,2],
  "包丁":[1,2],
  "肉切り包丁":[1,2],
  "鉈":[1,2],
  "剪定鋏":[1,2],
  "バール":[1,3],
  "金槌":[1,3],
  "鎌":[1,3],
  "草刈り鎌":[1,3],
  "スコップ":[1,3],
  "ラズベリーの種":[1,1],"パプリカの種":[1,1],"マクワウリの種":[1,1],
  "トリュフの種":[1,1],"サフランの種":[1,1],"バニラの種":[1,1],"高麗人参の種":[1,1],
  "トリュフ":[1,1],"サフラン":[1,1],"バニラ":[1,1],"高麗人参":[1,1],
  "ラズベリー":[1,1],"パプリカ":[1,1],"マクワウリ":[2,1],
  "サバイバルナイフ":[1,2],
  "ボウイナイフ":[1,2],
  "タントー":[1,2],
  "ダガー":[1,2],
  "ククリ":[1,3],
  "脇差":[1,2],
  "竹槍":[1,4],
  "打刀":[1,3],
  "日本刀":[1,3],
  "軍刀":[1,3],
  "居合刀":[1,3],
  "太刀":[1,3],
  "レイピア":[1,3],
  "エストック":[1,4],
  "三叉槍":[1,4],
  "ハルバード":[2,4],
  "グレイブ":[2,4],
  "ウォークラブ":[1,3],
  "パルチザン":[2,4],
  "野太刀":[1,4],
  "斬馬刀":[1,4],
  "クレイモア":[1,4],
  "ツヴァイヘンダー":[1,4],
  "スパイククラブ":[1,3],
  "フレイル":[1,3],
  "戦鎚":[1,3],
  "両手戦鎚":[1,3],
  "大金槌":[1,3],
  "チェーンソー":[1,3],
  "Glock 26":[2,2],
  "M1911":[2,2],
  "デザートイーグル":[2,2],
  "コルト・パイソン":[2,2],
  "CZ 75":[2,2],
  "Glock 18":[2,2],
  "MAC-10":[3,2],
  "トンプソン":[3,2],
  "UMP45":[3,2],
  "MP5SD":[3,2],
  "MP5":[3,2],
  "ベクター":[3,2],
  "モスバーグ 500":[4,2],
  "M870":[4,2],
  "Saiga-12":[4,2],
  "AA-12":[4,2],
  "ベネリ M4":[4,2],
  "SPAS-12":[4,2],
  "AKS-74U":[3,2],
  "AK-47":[4,2],
  "SCAR-H":[4,2],
  "HK416":[4,2],
  "AS Val":[4,2],
  "M16":[4,2],
  "M4A1":[4,2],
  "SR-25":[5,2],
  "M14":[5,2],
  "Mk 14 EBR":[5,2],
  "PSG-1":[5,2],
  "SVD":[5,2],
  "M24":[5,2],
  "VSS":[5,2],
  "AWP":[5,2],
  "M200":[5,2],
  "バレットM82":[5,2],
  "M700":[5,2],
  "ウィンチェスター M70":[5,2],
  "Kar98k":[5,2],
  "モシン・ナガン":[5,2],
  "M40":[5,2],
  "作業用ヘルメット":[2,2],
  "防塵マスク":[2,2],
  "登山ヘルメット":[2,2],
  "狩猟帽":[2,2],
  "バイザーキャップ":[2,2],
  "医療用キャップ":[2,2],
  "防寒フード":[2,2],
  "革の頭巾":[2,2],
  "タクティカルゴーグル":[2,2],
  "防音ヘッドセット":[2,2],
  "溶接マスク":[2,2],
  "消防ヘルメット":[2,2],
  "警備ヘルメット":[2,2],
  "鎖頭巾":[2,2],
  "防弾ヘルメット":[2,2],
  "鉄兜":[2,2],
  "夜視ゴーグル":[2,2],
  "フルフェイスヘルメット":[2,2],
  "重装ヘルメット":[2,2],
  "アサルトヘルメット":[2,2],
  "作業着":[3,2],
  "医療用白衣":[3,2],
  "革ジャケット":[3,2],
  "防寒コート":[3,2],
  "狩猟ベスト":[3,2],
  "ライダースジャケット":[3,2],
  "消防服":[3,2],
  "チェーンメイル":[3,2],
  "防刃ベスト":[3,2],
  "防弾チョッキ":[3,2],
  "プレートキャリア":[3,2],
  "迷彩アーマー":[3,2],
  "ケブラーベスト":[3,2],
  "カーボンアーマー":[3,2],
  "爆発物処理スーツ":[3,2],
  "工兵アーマー":[3,2],
  "重装アーマー":[3,2],
  "セラミックアーマー":[3,2],
  "突撃アーマー":[3,2],
  "チタンアーマー":[3,2],
  "作業ズボン":[2,2],
  "登山パンツ":[2,2],
  "革のレギンス":[2,2],
  "防寒ズボン":[2,2],
  "狩猟ズボン":[2,2],
  "膝当てセット":[2,2],
  "ライダースパンツ":[2,2],
  "消防ズボン":[2,2],
  "タクティカルパンツ":[2,2],
  "チェーンレギンス":[2,2],
  "防刃レギンス":[2,2],
  "ケブラーレギンス":[2,2],
  "迷彩レギンス":[2,2],
  "プレートレギンス":[2,2],
  "防弾レギンス":[2,2],
  "カーボンレギンス":[2,2],
  "工兵レギンス":[2,2],
  "重装レギンス":[2,2],
  "セラミックレギンス":[2,2],
  "チタンレギンス":[2,2],
  "ウエストポーチ":[2,2],
  "折りたたみバッグ":[2,2],
  "ショルダーバッグ":[2,2],
  "トートバッグ":[2,2],
  "デイパック":[2,3],
  "レザーバッグ":[2,3],
  "スカウトパック":[2,3],
  "ボストンバッグ":[2,3],
  "キャンバスリュック":[2,3],
  "医療リュック":[3,3],
  "ハイキングリュック":[3,3],
  "工事用バッグ":[3,3],
  "パトロールパック":[3,3],
  "防水ドライバッグ":[3,3],
  "登山リュック":[3,3],
  "軍用リュック":[3,3],
  "フレームリュック":[3,4],
  "サバイバルパック":[3,4],
  "遠征リュック":[3,4],
  "エクスペディションパック":[4,4],
  "タイタンパック":[4,4],

  // 設計図
  
});

function inventoryGridSpec(item){
  // 2026-12-18: 全アイテム1x1（スマホの分かりやすさ優先）。
  // 大きさの差はバッグ・倉庫の容量とレア度・重さで付ける。
  // 旧仕様は backup/grid-sizes-20261218 ブランチ・タグへ退避済み。
  return [1,1];
  if(typeof item==="string")item={name:item,kind:"material"};
  if(!item||typeof item!=="object")return [1,1];
  const key=String(item?.name || item?.type || "");

  if(item?.kind==="pet"){
    return [2,2];
  }

  // 名前仕様が正本。アイテムに保存された gridW/H は過去の仕様の
  // キャッシュでしかないので、仕様変更（銃の横長化など）に追随させる
  const named=INVENTORY_GRID_SPECS[key];

  if(named){
    return named;
  }

  const explicitW=Number(item?.gridW);
  const explicitH=Number(item?.gridH);

  if(
    Number.isFinite(explicitW) &&
    Number.isFinite(explicitH) &&
    explicitW>=1 &&
    explicitH>=1
  ){
    return [
      Math.max(1,Math.floor(explicitW)),
      Math.max(1,Math.floor(explicitH))
    ];
  }

  if(item?.kind==="ammo" || item?.kind==="blueprint"){
    return [1,1];
  }

  if(item?.kind==="material" || item?.kind==="loot"){
    return [1,1];
  }

  const area=Math.max(
    1,
    Math.floor(Number(item?.slots||1))
  );

  if(area===1)return [1,1];
  if(area===2)return [2,1];
  if(area===3)return [3,1];
  if(area===4)return [2,2];
  if(area===5)return [5,1];
  if(area===6)return [3,2];
  if(area===7)return [7,1];
  if(area===8)return [4,2];
  if(area===9)return [3,3];
  if(area===10)return [5,2];

  const width=Math.min(
    6,
    Math.max(1,Math.ceil(Math.sqrt(area)))
  );

  return [
    width,
    Math.ceil(area/width)
  ];
}

function inventoryGridSize(item){
  const [w,h]=inventoryGridSpec(item);

  if(item && typeof item==="object"){
    item.gridW=1;
    item.gridH=1;
  }

  // slotsは既存のクラフト・容量・互換処理で使用されるため、
  // グリッド形状の正規化によって上書きしない。
  // グリッド占有マスは常に gridW × gridH から算出する。
  return [w,h];
}

function inventoryGridPreferredColumns(capacity){
  const c=Math.max(1,Math.floor(Number(capacity)||1));
  if(c<=4)return Math.min(2,c);
  if(c<=7)return c;
  if(c<=12)return 6;
  return 8;
}

function inventoryGridColumnCandidates(capacity,items){
  const cap=Math.max(1,Math.floor(Number(capacity)||1));
  const preferred=inventoryGridPreferredColumns(cap);
  const list=Array.isArray(items)?items:[];
  if(!list.length)return [preferred];

  let minWidth=1;
  let maxHeight=1;
  for(const item of list){
    const [w,h]=inventoryGridSize(item);
    minWidth=Math.max(minWidth,w);
    maxHeight=Math.max(maxHeight,h);
  }

  const candidates=[];
  for(let columns=Math.max(1,minWidth);columns<=Math.min(8,cap);columns++){
    if(Math.ceil(cap/columns)>=maxHeight)candidates.push(columns);
  }
  if(!candidates.length)return [preferred];

  return candidates.sort((a,b)=>
    Math.abs(a-preferred)-Math.abs(b-preferred)||b-a
  );
}

function inventoryGridColumns(capacity,items){
  return inventoryGridColumnCandidates(capacity,items)[0];
}

function inventoryGridCanPlace(placed,item,x,y,columns,capacity,shape){
  const [w,h]=inventoryGridSize(item);
  const px=Number(x);
  const py=Number(y);
  const cols=shape?shape.cols:Number(columns);
  const cap=shape
    ? shape.count
    : Math.max(1,Math.floor(Number(capacity)||1));

  if(
    !Number.isInteger(px)||
    !Number.isInteger(py)||
    !Number.isInteger(cols)||
    cols<1||
    px<0||
    py<0||
    w<1||
    h<1||
    px+w>cols
  )return false;

  for(let yy=py;yy<py+h;yy++){
    for(let xx=px;xx<px+w;xx++){
      if(shape){
        if(!shape.cells.has(yy*cols+xx))return false;
      }else if(yy*cols+xx>=cap){
        return false;
      }
    }
  }

  return !(Array.isArray(placed)?placed:[]).some(other=>{
    const [ow,oh]=inventoryGridSize(other);
    const ox=Number(other?.gridX);
    const oy=Number(other?.gridY);
    if(!Number.isInteger(ox)||!Number.isInteger(oy))return true;
    return !(
      px+w<=ox||
      ox+ow<=px||
      py+h<=oy||
      oy+oh<=py
    );
  });
}

function inventoryGridPack(items,capacity,fixedColumns,shape){
  const list=Array.isArray(items)?items:[];
  const cap=shape
    ? shape.count
    : Math.max(1,Math.floor(Number(capacity)||1));
  if(inventoryGridUsed(list)>cap)return null;

  const work=list.map((item,index)=>({
    item:typeof item==="string"
      ?{name:item,kind:"material",amount:1,slots:1}
      :Object.assign({},item),
    index
  }));
  work.forEach(entry=>inventoryGridSize(entry.item));
  work.sort((a,b)=>{
    const [aw,ah]=inventoryGridSize(a.item);
    const [bw,bh]=inventoryGridSize(b.item);
    return bw*bh-aw*ah||Math.max(bw,bh)-Math.max(aw,ah)||a.index-b.index;
  });

  const columnOptions=
    shape
      ? [shape.cols]
      : Number.isInteger(fixedColumns) && fixedColumns>0
        ? [fixedColumns]
        : inventoryGridColumnCandidates(cap,work.map(entry=>entry.item));

  for(const columns of columnOptions){
    const rows=shape?shape.rows:Math.ceil(cap/columns);
    const placed=[];
    const positions=Array(list.length);
    const memo=new Set();

    function key(depth){
      return depth+"|"+placed.map(item=>
        `${item.gridX},${item.gridY},${item.gridW},${item.gridH}`
      ).sort().join(";");
    }

    function search(depth){
      if(depth===work.length)return true;
      const k=key(depth);
      if(memo.has(k))return false;
      memo.add(k);
      const entry=work[depth];
      const [w,h]=inventoryGridSize(entry.item);

      for(let y=0;y<rows;y++){
        for(let x=0;x<columns;x++){
          if(!inventoryGridCanPlace(placed,entry.item,x,y,columns,cap,shape))continue;
          placed.push({gridX:x,gridY:y,gridW:w,gridH:h,slots:w*h});
          positions[entry.index]={x,y};
          if(search(depth+1))return true;
          placed.pop();
        }
      }
      return false;
    }

    if(search(0))return {positions,columns};
  }
  return null;
}

function inventoryGridLayout(items,capacity,fixedColumns,shape){
  const list=Array.isArray(items)?items:[];
  const cap=shape
    ? shape.count
    : Math.max(1,Math.floor(Number(capacity)||1));
  let normalizedLegacy=false;

  for(let i=0;i<list.length;i++){
    if(typeof list[i]==="string"){
      list[i]={name:list[i],kind:"material",amount:1,slots:1};
      normalizedLegacy=true;
    }else if(!list[i]||typeof list[i]!=="object"){
      throw new Error("GRID_ITEM_INVALID");
    }
  }

  const columns=
    shape
      ? shape.cols
      : Number.isInteger(fixedColumns) && fixedColumns>0
        ? fixedColumns
        : inventoryGridColumns(cap,list);
  const valid=list.every((item,index)=>
    inventoryGridCanPlace(
      list.slice(0,index),item,
      Number(item?.gridX),Number(item?.gridY),columns,cap,shape
    )
  );
  if(valid){
    return {
      changed:normalizedLegacy,
      columns,
      rows:shape
        ? shape.rows
        : Math.max(
            Math.ceil(cap/columns),
            ...list.map(item=>Number(item.gridY||0)+inventoryGridSize(item)[1])
          )
    };
  }

  const packed=inventoryGridPack(list,cap,fixedColumns,shape);
  if(!packed)throw new Error("GRID_LAYOUT_FAILED");
  let changed=normalizedLegacy;
  list.forEach((item,index)=>{
    const position=packed.positions[index];
    if(Number(item.gridX)!==position.x||Number(item.gridY)!==position.y){
      item.gridX=position.x;
      item.gridY=position.y;
      changed=true;
    }
  });
  return {
    changed,
    columns:packed.columns,
    rows:shape
      ? shape.rows
      : Math.max(
          Math.ceil(cap/packed.columns),
          ...list.map(item=>Number(item.gridY||0)+inventoryGridSize(item)[1])
        )
  };
}

function inventoryGridUsed(items){
  return (Array.isArray(items)?items:[]).reduce((total,item)=>{
    const [w,h]=inventoryGridSize(item);
    return total+(w*h);
  },0);
}

function inventoryGridMove(items,capacity,index,x,y,fixedColumns,shape){
  const list=Array.isArray(items)?items:[];
  const item=list[index];
  if(!item)return false;
  const cap=shape
    ? shape.count
    : Math.max(1,Math.floor(Number(capacity)||1));
  const columns=
    shape
      ? shape.cols
      : Number.isInteger(fixedColumns) && fixedColumns>0
        ? fixedColumns
        : inventoryGridColumns(cap,list);
  const targetX=Math.floor(Number(x));
  const targetY=Math.floor(Number(y));
  if(!Number.isFinite(targetX)||!Number.isFinite(targetY))return false;

  const original={x:item.gridX,y:item.gridY};
  const others=list.filter((_,i)=>i!==index);
  if(inventoryGridCanPlace(others,item,targetX,targetY,columns,cap,shape)){
    if(Number(item.gridX)===targetX&&Number(item.gridY)===targetY)return false;
    item.gridX=targetX;
    item.gridY=targetY;
    return true;
  }

  const clones=list.map(source=>
    typeof source==="string"
      ?{name:source,kind:"material",amount:1,slots:1}
      :Object.assign({},source)
  );
  clones[index].gridX=targetX;
  clones[index].gridY=targetY;
  const packed=inventoryGridPack(clones,cap,fixedColumns,shape);
  if(!packed){
    item.gridX=original.x;
    item.gridY=original.y;
    inventoryGridFlash();
    return false;
  }
  list.forEach((source,i)=>{
    source.gridX=packed.positions[i].x;
    source.gridY=packed.positions[i].y;
  });
  return true;
}

function inventoryGridCanFit(items,capacity,fixedColumns,shape){
  const clones=(Array.isArray(items)?items:[]).map(item=>
    typeof item==="string"
      ?{name:item,kind:"material",amount:1,slots:1}
      :Object.assign({},item)
  );
  try{
    inventoryGridLayout(clones,capacity,fixedColumns,shape);
    return true;
  }catch(error){
    return false;
  }
}

function inventoryGridFlash(){const target=document.querySelector(".efrSlotItem.efrSelected,.loadoutSlot.efrSelected,.efrPetCageCard.efrSelected,.loadoutKeySlot.efrSelected");if(!target)return;target.classList.remove("efrPlacementFailed");void target.offsetWidth;target.classList.add("efrPlacementFailed");window.setTimeout(()=>target.classList.remove("efrPlacementFailed"),1000);}
function inventoryGridAdd(items,item,capacity,x,y,fixedColumns,shape){const list=Array.isArray(items)?items:[];if(!item)return false;list.push(item);let ok=false;if(Number.isFinite(Number(x))&&Number.isFinite(Number(y)))ok=inventoryGridMove(list,capacity,list.length-1,x,y,fixedColumns,shape);else if(inventoryGridCanFit(list,capacity,fixedColumns,shape)){inventoryGridLayout(list,capacity,fixedColumns,shape);ok=true;}if(!ok){list.pop();inventoryGridFlash();}return ok;}

/* 携行グリッド（レイドのバッグ／出撃準備の持込）の形状。
 * 形状の正本はバッグのマスク（BACKPACK_GRID_MASKS）＋容量目標への
 * 拡張で、carryGridShape() が返す形状オブジェクトが配置・描画の
 * 基準になる。列数の互換値は carryGridColumns()。
 * 描画はマスクのマスだけを出す。マスク外のマスは DOM に出さ
 * ない（タップ判定・パッドのセル列挙はどちらも .efrSlotCell を
 * 見るため、出さなければ操作対象にもならない）。枠はマスクの
 * 外形ちょうどになる。 */

function renderInventoryGrid(
  items,
  capacity,
  renderItem,
  options={}
){
  const list=Array.isArray(items)?items:[];
  const shape=options.shape||null;
  const cap=shape
    ? shape.count
    : Math.max(
        1,
        Math.floor(Number(capacity)||1)
      );

  const fixedColumns=
    Number.isInteger(options.fixedColumns) && options.fixedColumns>0
      ? options.fixedColumns
      : undefined;

  const layout=
    options.layout===false
      ? {
          changed:false,
          columns:shape
            ? shape.cols
            : fixedColumns || inventoryGridColumns(cap),
          rows:shape
            ? shape.rows
            : Math.ceil(
                cap/(fixedColumns || inventoryGridColumns(cap))
              )
        }
      : inventoryGridLayout(list,cap,fixedColumns,shape);

  // 描くのは使用可能なマスだけ。形状がある場合はマスクのマスだけを
  // 出す（マスク外は DOM に出さない＝操作対象にもならない）。
  // 単一行のブロックではセルが無い末尾の列トラックも落とし、枠が
  // 使用ブロックちょうどの幅になるようにする（アイテムは単一行なら
  // 容量内に収まるため、末尾トラックにアイテムが乗ることはない）。
  const cellCount=cap;

  const renderColumns=
    shape
      ? shape.cols
      : layout.rows<=1
        ? Math.min(layout.columns,cellCount)
        : layout.columns;

  const cellPositions=shape
    ? [...shape.cells]
        .sort((a,b)=>a-b)
        .map(idx=>[idx%shape.cols,Math.floor(idx/shape.cols)])
    : Array.from(
        {length:cellCount},
        (_,index)=>[
          index%layout.columns,
          Math.floor(index/layout.columns)
        ]
      );

  const cells=cellPositions.map(([x,y])=>`
        <button
          type="button"
          class="efrSlotCell"
          data-grid-cell-x="${x}"
          data-grid-cell-y="${y}"
          aria-label="マス ${x+1},${y+1}"
          style="
            grid-column:${x+1};
            grid-row:${y+1};
          "
        ></button>
      `).join("");

  const cards=list.map((item,index)=>{
    const [w,h]=inventoryGridSize(item);
    const x=Number(item.gridX||0);
    const y=Number(item.gridY||0);

    // フットプリント全体を囲む枠の色はレアリティで変える。
    // レアリティを持たない品は無印（既定の枠色）にする。
    const rarity=Number(item?.rarity);
    const rarityClass=
      Number.isFinite(rarity) && rarity>=1 && rarity<=5
        ? ` efrRarity${Math.round(rarity)}`
        : "";

    return `
      <article
        class="efrSlotItem${rarityClass}"
        data-grid-item-index="${
          options.indexMap?.[index] ?? index
        }"
        style="
          grid-column:${x+1}/span ${w};
          grid-row:${y+1}/span ${h};
        "
      >
        ${renderItem(item,index,{x,y,w,h})}
      </article>
    `;
  }).join("");

  return {
    changed:layout.changed,
    used:inventoryGridUsed(list),
    html:`
      <div
        class="efrSlotGrid${shape?" efrBagGrid":""}"
        style="
          --efr-grid-cols:${renderColumns};
          --efr-grid-rows:${layout.rows};
        "
      >
        ${cells}
        ${cards}
      </div>
    `
  };
}

window.EFRGrid={
  size:inventoryGridSize,
  columns:inventoryGridColumns,
  layout:inventoryGridLayout,
  used:inventoryGridUsed,
  canFit:inventoryGridCanFit,
  add:inventoryGridAdd,
  move:inventoryGridMove,
  flash:inventoryGridFlash,
  render:renderInventoryGrid,
  get carryColumns(){return carryGridColumns();},
  carryColumnsFor:carryGridColumnsFor,
  get carryShape(){return carryGridShape();},
  carryShapeFor:carryGridShapeFor,
  bagShape:backpackMaskShape,
  shapeIsValid:gridShapeIsValid,
  pocketColumns:EFR_POCKET_GRID_COLUMNS
};

function migrateLegacyWeaponParts(){
  const legacyParts=save.base?.weaponParts;
  if(!Array.isArray(legacyParts))return false;

  if(!legacyParts.length){
    delete save.base.weaponParts;
    persist();
    return true;
  }

  const legacyPartNames={
    precisionBarrel:"精密バレル",
    stableStock:"安定ストック",
    grip:"グリップ",
    extendedMagazine:"拡張マガジン",
    muzzleBrake:"制退器",
    suppressor:"サプレッサー"
  };
  const converted=[];

  for(const rawPart of legacyParts){
    const id=typeof rawPart==="string"?rawPart:rawPart?.id;
    if(typeof id!=="string"||!id.trim())return false;

    const rarity=Math.max(
      1,
      Math.min(
        5,
        Number(typeof rawPart==="string"?1:rawPart?.rarity||1)
      )
    );
    converted.push({
      name:legacyPartNames[id]||id,
      kind:"weaponPart",
      id,
      partId:id,
      rarity,
      slots:1,
      gridW:1,
      gridH:1,
      weight:.5
    });
  }

  const candidate=(Array.isArray(save.stash)?save.stash:[])
    .map(item=>cloneItem(item));
  candidate.push(...converted);

  // 倉庫容量は倉庫レベル式（40＋(Lv-1)×10、使用量を下回らない）。
  const legacyWarehouseLevel=Math.max(
    1,
    Math.min(
      10,
      Math.floor(
        Number(save.warehouse?.level)||
        Math.max(1,Number(save.base?.facilities?.storage)||1)
      )
    )
  );
  const capacity=Math.max(
    40+(legacyWarehouseLevel-1)*10,
    inventoryGridUsed(candidate)
  );

  try{
    inventoryGridLayout(candidate,capacity);
  }catch(error){
    console.warn("[EFR] 旧武器パーツ移行を保留しました。倉庫容量・配置を確認してください。",error);
    return false;
  }

  if(!Array.isArray(save.stash))save.stash=[];
  save.stash.splice(0,save.stash.length,...candidate);
  delete save.base.weaponParts;
  persist();
  return true;
}

migrateLegacyWeaponParts();

/* 旧セーブ移行（鍬→スコップ改名）: アイテムは名前で保存されるため、
 * セーブ内の「鍬」を全て「スコップ」に置き換える（装備・倉庫・
 * 携行・プリセット・素材数マップのキーまで）。冪等。 */
function migrateHoeToShovel(){
  let changed=false;
  const seen=new WeakSet();
  const walk=node=>{
    if(!node||typeof node!=="object"||seen.has(node))return;
    seen.add(node);
    if(Array.isArray(node)){
      node.forEach((value,index)=>{
        if(value==="鍬"){
          node[index]="スコップ";
          changed=true;
        }else{
          walk(value);
        }
      });
      return;
    }
    for(const key of Object.keys(node)){
      const value=node[key];
      if(key==="鍬"){
        delete node[key];
        if(typeof value==="number"&&typeof node["スコップ"]==="number"){
          node["スコップ"]+=value;
        }else if(!("スコップ" in node)){
          node["スコップ"]=value;
        }
        changed=true;
        walk(node["スコップ"]);
      }else if(value==="鍬"){
        node[key]="スコップ";
        changed=true;
      }else{
        walk(value);
      }
    }
  };
  walk(save);
  if(changed)persist();
  return changed;
}

migrateHoeToShovel();

/* 旧セーブ移行（堆肥の統一 2026-12-17）: 作物別の「堆肥（作物名）」を
 * 全て「堆肥」に置き換える（倉庫・携行・市場出品・欲しいもの・
 * 製作予約の名前／素材コストのキーまで。個数はそのまま保持し、
 * 数値マップのキーは合算する）。レシピID（recipe.＋URLエンコード名）も
 * 統一レシピへ付け替える。冪等。 */
function migrateCompostVariants(){
  const variant=/^堆肥（[^）]+）$/;
  const recipePrefix="recipe."+encodeURIComponent("堆肥（");
  const unifiedRecipeId="recipe."+encodeURIComponent("堆肥");
  const rename=value=>{
    if(typeof value!=="string")return value;
    if(variant.test(value))return "堆肥";
    if(value.startsWith(recipePrefix))return unifiedRecipeId;
    return value;
  };
  let changed=false;
  const seen=new WeakSet();
  const walk=node=>{
    if(!node||typeof node!=="object"||seen.has(node))return;
    seen.add(node);
    if(Array.isArray(node)){
      node.forEach((value,index)=>{
        const next=rename(value);
        if(next!==value){
          node[index]=next;
          changed=true;
        }else{
          walk(value);
        }
      });
      return;
    }
    for(const key of Object.keys(node)){
      const value=node[key];
      if(variant.test(key)){
        delete node[key];
        if(typeof value==="number"&&typeof node["堆肥"]==="number"){
          node["堆肥"]+=value;
        }else if(!("堆肥" in node)){
          node["堆肥"]=value;
        }
        changed=true;
        walk(node["堆肥"]);
      }else{
        const next=rename(value);
        if(next!==value){
          node[key]=next;
          changed=true;
        }else{
          walk(value);
        }
      }
    }
  };
  walk(save);
  if(changed)persist();
  return changed;
}

migrateCompostVariants();

/* 旧セーブ移行（バッグ形状マスク化／基礎ポケット無効化）: 携行品を
 * 新しいバッグ形状へ詰め直す。v6（2026-12-13）でバッグ装備時の
 * 基礎ポケット9マスが無効になり容量が9減るため、既存セーブでも
 * 一度だけ再実行する。収まらない品は面積の大きい順に外して倉庫へ
 * 逃がす。倉庫にも入らない品だけは元の配置のまま携行に残す
 * （gridOverflow、品を消失させることは絶対にしない）。 */
function repackLootIntoCarryShape(items){
  const shape=carryGridShape();
  const clones=(Array.isArray(items)?items:[]).map(item=>cloneItem(item));
  try{
    inventoryGridLayout(clones,shape.count,shape.cols,shape);
    return {kept:clones,spilled:[]};
  }catch(_){
    // 詰め直しが必要なケースへ進む。
  }
  const order=clones
    .map((item,index)=>({area:inventoryGridUsed([item]),index}))
    .sort((a,b)=>b.area-a.area||a.index-b.index);
  const removed=new Set();
  for(const entry of order){
    removed.add(entry.index);
    const kept=clones.filter((_,i)=>!removed.has(i));
    const trial=kept.map(item=>cloneItem(item));
    try{
      inventoryGridLayout(trial,shape.count,shape.cols,shape);
      inventoryGridLayout(kept,shape.count,shape.cols,shape);
      return {
        kept,
        spilled:clones.filter((_,i)=>removed.has(i))
      };
    }catch(_){
      // さらに外して試す。
    }
  }
  return {kept:[],spilled:clones};
}

function migrateBagGridMasks(){
  if(!save||Number(save.bagGridMaskVersion||0)>=6)return false;

  const lootSets=[];
  if(Array.isArray(save.stagedLoot)&&save.stagedLoot.length){
    lootSets.push({
      get:()=>save.stagedLoot,
      set:value=>{save.stagedLoot=value;}
    });
  }
  const snapLoot=save.raidSnapshot?.player?.loot;
  if(Array.isArray(snapLoot)&&snapLoot.length){
    lootSets.push({
      get:()=>save.raidSnapshot.player.loot,
      set:value=>{save.raidSnapshot.player.loot=value;}
    });
  }
  if(!lootSets.length){
    save.bagGridMaskVersion=6;
    return false;
  }

  if(!Array.isArray(save.stash))save.stash=[];
  const stashCapacity=baseStorageCapacity();
  let changed=false;

  for(const entry of lootSets){
    const result=repackLootIntoCarryShape(entry.get());
    if(result.spilled.length){
      changed=true;
    }
    entry.set(result.kept);

    for(const item of result.spilled){
      const trialStash=save.stash.map(stashItem=>cloneItem(stashItem));
      trialStash.push(cloneItem(item));
      let placed=false;
      try{
        if(inventoryGridCanFit(trialStash,stashCapacity)){
          save.stash.push(item);
          inventoryGridLayout(save.stash,stashCapacity);
          placed=true;
        }
      }catch(_){
        placed=false;
      }
      if(!placed){
        // 最後の手段: 元の配置のまま携行へ戻す（消失させない）。
        item.gridOverflow=true;
        entry.get().push(item);
        console.warn(
          "[EFR] bag mask migration: item kept in carry overflow:",
          item?.name
        );
      }
      changed=true;
    }
  }

  save.bagGridMaskVersion=6;
  if(changed){
    console.info(
      "[EFR] bag mask migration: staged loot repacked into mask shape"
    );
  }
  persist();
  return changed;
}

try{
  migrateBagGridMasks();
}catch(error){
  console.warn("[EFR] bag mask migration failed (will retry):",error);
}

const ITEM_WEIGHT_SPECS=Object.freeze({
  "変異核":8,"毒性核":8,"エネルギー核":8,"ソーラーパネル":15,"長尺フレーム":18,"記念碑オブジェクト":40,
  "ナイフ":0.8,
  "ショートソード":1.2,
  "鉄パイプ":1.8,
  "バット":2.2,
  "ハンマー":2.8,
  "手斧":2.5,
  "マチェット":2.0,
  "槍":2.0,
  "トンファー":1.2,
  "戦斧":3.0,
  "モーニングスター":3.2,
  "ロングソード":2.2,
  "大剣":3.6,
  "薙刀":2.4,

  "ハンドガン":1.4,
  "SMG":2.8,
  "ショットガン":4.2,
  "アサルトライフル":3.6,
  "マークスマンライフル":4.4,
  "スナイパーライフル":6.2,
  "ボルトアクション":6.8,

  "狩猟弓":1.8,
  "コンポジットボウ":2.4,
  "クロスボウ":3.2,
  "破片手榴弾":0.5,
  "煙幕弾":0.4,
  "火炎瓶":0.5,
  "毒瓶":0.5,
  "油瓶":0.5,
  "閃光弾":0.4,
  "デコイ弾":0.4,
  "簡易トラップ":1.2,
  "簡易バリケード":2.5,
  "ガードシールド":4.5,
  "魔法の杖":2.0,
  "炎の杖":2.0,
  "氷の杖":2.0,
  "雷の杖":2.0,

  "簡易ヘルメット":1.5,
  "軽量ヘルメット":1.5,
  "防護ヘルメット":2.0,
  "戦術ヘルメット":2.2,

  "軽量アーマー":3.0,
  "防護ベスト":4.0,
  "戦闘アーマー":5.0,

  "軽量ブーツ":1.0,
  "防護ブーツ":1.5,
  "戦術ブーツ":2.0,

  "小型バックパック":2.0,
  "タクティカルバックパック":3.0,
  "大型バックパック":4.0,

  "応急包帯":0.4,
  "止血帯":0.2,
  "副木":0.4,
  "医療キット":0.6,
  "高性能医療キット":0.8,
  "戦闘用メディキット":1.0,
  "完全回復剤":1.2,
  "再生薬":0.8,
  "興奮剤":0.3,
  "夜視の薬":0.3,
  "耐毒の薬":0.3,
  "軽身の薬":0.3,
  "化学防護スーツ":3.5,

  "微量魔力薬":0.4,
  "魔力回復薬":0.5,
  "高濃度魔力薬":0.8,
  "精製魔力エリクサー":1.0,
  "超濃縮魔力剤":1.0
});

const AMMO_STACK_LIMITS=Object.freeze({
  "9mm":60,
  "12ゲージ":60,
  "5.56mm":60,
  "7.62mm":60,
  "矢":30,
  ".45ACP":60,
  ".308":40,
  "12ゲージ・スラッグ":40,
  "12ゲージ・バックショット":40,
  "ボルト":30
});

const AMMO_UNIT_WEIGHTS=Object.freeze({
  "9mm":0.008,
  "12ゲージ":0.035,
  "5.56mm":0.012,
  "7.62mm":0.025,
  "矢":0.020,
  ".45ACP":0.010,
  ".308":0.028,
  "12ゲージ・スラッグ":0.045,
  "12ゲージ・バックショット":0.040,
  "ボルト":0.022
});

function ammoFamily(item){
  if(typeof item==="string")item={name:item};
  const declared=String(item?.ammoType||"");
  if(Object.prototype.hasOwnProperty.call(AMMO_UNIT_WEIGHTS,declared)){
    return declared;
  }

  const name=String(item?.name||"");
  const match=name.match(/^(9mm|12ゲージ・スラッグ|12ゲージ・バックショット|12ゲージ|5\.56mm|7\.62mm|\.45ACP|\.308|ボルト|矢)(?: Lv\.[2-5])?$/);
  if(match)return match[1];
  return name==="矢"?"矢":"";
}

function ammoLevel(item){
  const declared=Number(item?.ammoLevel);
  if(Number.isFinite(declared)&&declared>=1){
    return Math.max(1,Math.min(5,Math.floor(declared)));
  }
  const match=String(item?.name||"").match(/ Lv\.([2-5])$/);
  return match?Number(match[1]):1;
}

const AMMO_WEIGHT_TIER_MULTIPLIERS=Object.freeze({
  1:1,2:1.05,3:1.10,4:1.15,5:1.20
});

function ammoStackLimit(item){
  if(item?.kind!=="ammo")return 0;
  return Number(AMMO_STACK_LIMITS[ammoFamily(item)]||0)+(jobWheelEffects().ammoStackBonus||0);
}

function ammoUnitWeight(item){
  if(item?.kind!=="ammo")return 0;
  const explicit=Number(item.ammoUnitWeight);
  if(Number.isFinite(explicit)&&explicit>0)return explicit;

  const base=Number(AMMO_UNIT_WEIGHTS[ammoFamily(item)]||0);
  return base*Number(AMMO_WEIGHT_TIER_MULTIPLIERS[ammoLevel(item)]||1);
}

function normalizeAmmoAmount(item){
  return Math.max(
    0,
    Math.floor(Number(item?.amount)||0)
  );
}

function itemWeight(item){
  // 装備オプション（軽量化）: 武器・防具の重量を軽減する
  return itemWeightBase(item)*
    (window.EFREquipmentOptions?.weightMultFor?.(item) ?? 1);
}

function itemWeightBase(item){
  if(!item)return 0;

  if(item.kind==="ammo"){
    const amount=normalizeAmmoAmount(item);
    const unit=ammoUnitWeight(item);

    if(unit>0){
      return amount*unit;
    }

    const explicit=Number(item.weight);
    return Number.isFinite(explicit) && explicit>0
      ? explicit
      : 0.25;
  }

  const explicit=Number(item.weight);

  if(
    Number.isFinite(explicit) &&
    explicit>0
  ){
    return explicit;
  }

  const key=String(
    item.name ||
    item.type ||
    ""
  );

  const named=ITEM_WEIGHT_SPECS[key];

  if(Number.isFinite(named)){
    return named;
  }

  if(item.kind==="pet")return 0;
  if(item.kind==="key")return 0;
  if(item.kind==="blueprint")return 0.2;
  if(item.kind==="heal")return 0.5;
  if(item.kind==="mpRestore")return 0.5;
  if(item.kind==="material")return 0.5;
  if(item.kind==="loot")return 1;
  if(item.kind==="repair")return 0.8;
  if(item.kind==="weapon" || item.kind==="firearm")return 2;
  if(item.kind==="armor")return 2;
  if(item.kind==="backpack")return 2;

  return 0.5;
}

function ensureItemWeight(item){
  if(!item)return item;

  if(item.kind==="ammo"){
    item.amount=normalizeAmmoAmount(item);
    const unit=ammoUnitWeight(item);
    if(unit>0){
      item.weight=item.amount*unit;
    }else if(
      !Number.isFinite(Number(item.weight)) ||
      Number(item.weight)<=0
    ){
      item.weight=0.25;
    }
    return item;
  }

  if(
    !Number.isFinite(Number(item.weight)) ||
    Number(item.weight)<=0
  ){
    item.weight=itemWeight(item);
  }

  return item;
}

function equipmentWeight(){
  const firearmMult=jobWheelEffects().firearmWeightMultiplier;
  return Object.values(save.equipment||{})
    .reduce(
      (total,item)=>
        total+itemWeight(item)*(item?.kind==="firearm"?firearmMult:1),
      0
    );
}

function backpackWeight(){
  const firearmMult=jobWheelEffects().firearmWeightMultiplier;
  return player.loot.reduce(
    (total,item)=>
      total+itemWeight(item)*(item?.kind==="firearm"?firearmMult:1),
    0
  );
}

function carriedWeight(){
  return equipmentWeight()+backpackWeight();
}

function weightSpeedMultiplier(){
  const capacity=backpackWeightCapacity();

  if(capacity<=0)return 1;

  const ratio=carriedWeight()/capacity;

  if(ratio<=1)return 1;

  // 防具オプション（荷重分散）: 重量による速度低下をさらに緩和
  const optRelief=
    window.EFREquipmentOptions?.weightPenaltyRelief?.() || 0;

  return Math.max(.5,1-.5*(ratio-1)*(1-jobWheelEffects().weightPenaltyRelief)*(1-optRelief));
}

function backpackWeightCapacity(){
  refreshBackpackCapacity();

  const buffBonus =
    Math.max(0, Number(player.foodBuff?.weightCapacityBonus) || 0) +
    Math.max(0, Number(player.drinkBuff?.weightCapacityBonus) || 0);

  return Math.max(
    20,
    Number(player.backpackWeightCapacity||0) + buffBonus
  );
}

function backpackUsed(){
  return window.EFRGrid?.used?.(player.loot) ?? player.loot.reduce((total,item)=>{
    const [w,h]=window.EFRGrid?.size?.(item) || [1,1];
    return total+(w*h);
  },0);
}

// 薬（バフ付き回復薬とMP回復薬。料理などの食事系は除く）
function isPotionItem(item){
  if(!item)return false;
  if(item.kind==="mpRestore")return true;
  return item.kind==="heal" &&
    (!!item.foodBuff || !!item.drinkBuff) &&
    !(Number(item.foodRestore)||0) &&
    !(Number(item.waterRestore)||0);
}

const POTION_STACK_LIMIT=5;

// 医療キットとMP薬は「残量」制：不足分だけ回復し、使い切ったら消費する
function itemPoolMax(item){
  if(!item)return 0;
  if(item.kind==="mpRestore")return Math.max(0,Math.floor(Number(item.value)||0));
  if(
    item.kind==="heal" &&
    !item.foodBuff && !item.drinkBuff &&
    !(Number(item.foodRestore)||0) &&
    !(Number(item.waterRestore)||0) &&
    !(Number(item.mpRestore)||0)
  )return Math.max(0,Math.floor(Number(item.value)||0));
  return 0;
}

function itemChargesLabel(item){
  const max=itemPoolMax(item);
  if(max<=0)return "";
  const left=item.charges===undefined
    ? max
    : Math.max(0,Math.floor(Number(item.charges)||0));
  return "残"+left;
}

function itemUseSeconds(item){
  if(Number(item?.useSeconds)>0)return Number(item.useSeconds);
  return item?.kind==="mpRestore"?1.2:1.5;
}

function startItemChannel(index,item){
  // 止血帯・副木は回復量を持たない治療専用チャンネル。
  const treatment=treatmentKindOf(item);
  if(treatment){
    ensureInjuryState(player);
    if(treatment==="bleed"&&!player.bleeding){
      logMessage("出血していない");
      return true;
    }
    if(treatment==="leg"&&!player.legInjury){
      logMessage("脚は怪我していない");
      return true;
    }
    if(player.itemChannel)return true;
    player.itemChannel={
      item,
      kind:"treatment",
      treatment,
      seconds:running?itemUseSeconds(item):0,
      total:itemUseSeconds(item),
      lastHp:player.hp,
      lastBleedTotal:Number(player.bleedTotal)||0
    };
    if(!running){
      finishItemChannel();
    }else{
      logMessage(item.name+"を使っている…");
    }
    return true;
  }

  const max=itemPoolMax(item);
  if(max<=0)return false;
  if(item.charges===undefined)item.charges=max;

  if(item.charges<=0){
    consumeOneInventoryItem(index);
    renderInventory();
    return true;
  }

  const isMp=item.kind==="mpRestore";
  const missing=isMp ? player.maxMP-player.mp : player.maxHp-player.hp;
  // HP満タンでも、止血・脚治療の相乗りがあるなら使える。
  const treatsInjury=!isMp&&(
    (healItemStopsBleeding(item)&&player.bleeding)||
    (healItemCuresLeg(item)&&player.legInjury)
  );
  if(missing<=0&&!treatsInjury){
    logMessage(isMp?"MPは満タンです":"HPは満タンです");
    return true;
  }

  if(!running){
    // 拠点では即時使用
    player.itemChannel={item,kind:isMp?"mp":"heal",seconds:0,total:0,lastHp:player.hp,lastBleedTotal:Number(player.bleedTotal)||0};
    finishItemChannel();
    return true;
  }

  if(player.itemChannel)return true;
  player.itemChannel={
    item,
    kind:isMp?"mp":"heal",
    seconds:itemUseSeconds(item),
    total:itemUseSeconds(item),
    lastHp:player.hp,
    lastBleedTotal:Number(player.bleedTotal)||0
  };
  logMessage(item.name+"を使っている…");
  return true;
}

function finishItemChannel(){
  const channel=player.itemChannel;
  player.itemChannel=null;
  if(!channel)return;

  const item=channel.item;
  const index=player.loot.indexOf(item);
  if(index<0)return;

  if(channel.kind==="treatment"){
    if(channel.treatment==="bleed")stopBleeding(player);
    if(channel.treatment==="leg")cureLegInjury(player);
    consumeOneInventoryItem(index);
    awardJobActionXP("useHealItem");
    persist();
    renderInventory();
    return;
  }

  const max=itemPoolMax(item);
  if(max<=0)return;
  if(item.charges===undefined)item.charges=max;

  const isMp=channel.kind==="mp";
  const missing=isMp ? player.maxMP-player.mp : player.maxHp-player.hp;
  const healed=Math.min(item.charges,Math.max(0,missing));

  if(healed>0){
    if(isMp)player.mp+=healed; else player.hp+=healed;
    item.charges-=healed;
    logMessage(
      item.name+"で"+(isMp?"MP":"HP")+"を"+healed+"回復した"+
      (item.charges>0?"（残り"+item.charges+"）":"")
    );
  }

  // 回復への相乗り: 包帯・救急キット等は止血、救急キットは脚も治す。
  let treated=false;
  if(channel.kind==="heal"){
    if(healItemStopsBleeding(item)&&stopBleeding(player))treated=true;
    if(healItemCuresLeg(item)&&cureLegInjury(player))treated=true;
    // 回復ゼロで治療だけに使った分はアイテムを消費する。
    if(treated&&healed<=0)item.charges=0;
  }

  if(healed>0||treated){
    if(isPotionItem(item))awardJobActionXP("usePotion");
    if(channel.kind==="heal")awardJobActionXP("useHealItem");
  }

  if(item.charges<=0){
    const amount=Math.max(1,Math.floor(Number(item.amount)||1));
    if(amount>1 && (isPotionItem(item)||item.kind==="heal"||item.kind==="mpRestore")){
      // スタックの次の1本に切り替える（量産レシピの複数個スタック含む）
      const unit=(Number(item.weight)||0)/amount;
      item.amount=amount-1;
      item.charges=max;
      item.weight=Math.round(unit*(amount-1)*100)/100;
    }else{
      consumeOneInventoryItem(index);
    }
  }

  persist();
  renderInventory();
}

function updateItemChannel(dt){
  const channel=player.itemChannel;
  if(!channel)return;

  // 出血のtickはチャンネルを中断しない（被弾だけが中断する）。
  const bleedDrop=Math.max(
    0,
    (Number(player.bleedTotal)||0)-(Number(channel.lastBleedTotal)||0)
  );
  if(player.hp<channel.lastHp-bleedDrop){
    player.itemChannel=null;
    logMessage("ダメージを受けて使用を中断した");
    return;
  }
  channel.lastHp=player.hp;
  channel.lastBleedTotal=Number(player.bleedTotal)||0;

  channel.seconds-=dt;
  if(channel.seconds<=0)finishItemChannel();
}

// 錬金術師の時だけ、薬を1枠に5個まで重ねて持てる（ホイールの薬帯で上限+1）
function backpackPotionPlan(item){
  if(save.player?.classId!=="alchemist" || !isPotionItem(item)){
    return null;
  }
  if(item.charges!==undefined)return null;
  const stackLimit=POTION_STACK_LIMIT+(jobWheelEffects().potionStackBonus||0);

  const unitWeight=
    (Number(item.weight)||0) /
    Math.max(1,Math.floor(Number(item.amount)||1));
  let remaining=Math.max(1,Math.floor(Number(item.amount)||1));
  const merges=[];
  const additions=[];

  for(const existing of player.loot){
    if(remaining<=0)break;
    if(!isPotionItem(existing) || existing?.name!==item.name)continue;
    if((existing.crafted===true)!==(item.crafted===true))continue;

    const current=Math.min(
      stackLimit,
      Math.max(1,Math.floor(Number(existing.amount)||1))
    );
    const free=Math.max(0,stackLimit-current);
    if(free<=0)continue;

    const take=Math.min(free,remaining);
    if(take>0){
      merges.push({item:existing,amount:take,unitWeight});
      remaining-=take;
    }
  }

  while(remaining>0){
    const take=Math.min(stackLimit,remaining);
    const stack=cloneItem(item);
    stack.amount=take;
    if(unitWeight>0)stack.weight=Math.round(unitWeight*take*100)/100;
    additions.push(stack);
    remaining-=take;
  }

  return {merges,additions};
}

// 薬スタックは1個ずつ消費する。錬金術師は50%の確率で薬が減らない
function consumeOneInventoryItem(index){
  const item=player.loot[index];

  if(
    item &&
    isPotionItem(item) &&
    !(item.charges!==undefined && item.charges<=0) &&
    save.player?.classId==="alchemist" &&
    Math.random()<.5
  ){
    logMessage("錬金術師の手際で、薬は減らなかった");
    return;
  }

  if(item && isPotionItem(item)){
    const before=Math.max(1,Math.floor(Number(item.amount)||1));
    if(before>1){
      const unit=(Number(item.weight)||0)/before;
      item.amount=before-1;
      item.weight=Math.round(unit*(before-1)*100)/100;
      return;
    }
  }

  removeInventoryItem(index);
}

function backpackAmmoPlan(item){
  if(item?.kind!=="ammo"){
    return {
      merges:[],
      additions:item ? [cloneItem(item)] : []
    };
  }

  const limit=ammoStackLimit(item);
  const amount=normalizeAmmoAmount(item);

  if(limit<=0 || amount<=0){
    return {
      merges:[],
      additions:amount>0 ? [cloneItem(item)] : []
    };
  }

  let remaining=amount;
  const merges=[];
  const additions=[];

  for(const existing of player.loot){
    if(
      remaining<=0 ||
      existing?.kind!=="ammo" ||
      existing?.name!==item.name
    ){
      continue;
    }

    const current=Math.min(
      limit,
      normalizeAmmoAmount(existing)
    );
    const free=Math.max(0,limit-current);

    if(free<=0)continue;

    const take=Math.min(
      free,
      remaining
    );

    if(take>0){
      merges.push({item:existing,amount:take});
      remaining-=take;
    }
  }

  while(remaining>0){
    const amountForStack=Math.min(
      limit,
      remaining
    );
    const stack=cloneItem(item);
    stack.amount=amountForStack;
    delete stack.gridX;
    delete stack.gridY;
    ensureItemWeight(stack);
    additions.push(stack);
    remaining-=amountForStack;
  }

  return {merges,additions};
}

/* 素材の取得時マージ（2026-12-12）。弾薬・薬と同じ作法で、
 * 同じ素材は上限なしに既存スタックへ積み上げる。マージ先が
 * あれば新規占有は生じないので、バッグが満杯でも取得できる。
 * 同一判定・重量合計は efr_material_stack.js が正本。 */
function backpackMaterialPlan(item){
  if(!window.EFRMaterialStack?.isMaterial(item))return null;

  const existing=
    window.EFRMaterialStack.findStack(player.loot,item);

  if(!existing){
    const addition=cloneItem(item);
    delete addition.gridX;
    delete addition.gridY;
    return {merges:[],additions:[addition]};
  }

  return {
    merges:[{
      item:existing,
      amount:window.EFRMaterialStack.amountOf(item),
      weight:window.EFRMaterialStack.weightOf(item)
    }],
    additions:[]
  };
}

function backpackCanFit(item){
  if(!item)return false;

  refreshBackpackCapacity();
  ensureItemWeight(item);

  if(
    item.kind==="ammo" &&
    normalizeAmmoAmount(item)<=0
  ){
    return false;
  }

  const plan=
    backpackPotionPlan(item) ??
    backpackMaterialPlan(item) ??
    backpackAmmoPlan(item);
  const candidate=[
    ...player.loot,
    ...plan.additions
  ];

  const fitShape=carryGridShape();
  return window.EFRGrid?.canFit?.(
    candidate,
    fitShape.count,
    fitShape.cols,
    fitShape
  )??false;
}

/*
 * 取得プラン（マージ＋新規占有）の確定。
 * cell はドラッグで落としたマス。新規占有が1件の時だけ
 * そのマスへ直接置く（全マージや分割スタックでは位置指定に
 * 意味が無いため従来の自動配置）。置けないマスではマージも
 * 実行せず失敗し、品は元の場所に残る。
 */
function commitBackpackPlan(plan,cell,applyMerge){
  const additions=plan.additions||[];
  const merges=plan.merges||[];

  if(
    cell &&
    additions.length===1 &&
    typeof window.EFRItemOps?.placeIntoGrid==="function"
  ){
    const addition=additions[0];

    // 元のグリッド座標を持ち込むと、落としたマスと一致した時に
    // EFRGrid.move が「移動不要」と誤判定して黙って失敗する
    // （装備解除・コンテナ跨ぎ移動と同じ理由）。
    addition.gridX=undefined;
    addition.gridY=undefined;

    const placed=!!window.EFRItemOps.placeIntoGrid(
      player.loot,
      player.backpackCapacity,
      addition,
      Number(cell.x),
      Number(cell.y),
      carryGridColumns(),
      carryGridShape()
    );

    if(!placed){
      window.EFRGrid?.flash?.();
      return false;
    }

    merges.forEach(applyMerge);
    renderInventory();
    return true;
  }

  if(
    !(window.EFRGrid?.canFit?.(
      [...player.loot,...additions],
      player.backpackCapacity,
      carryGridColumns(),
      carryGridShape()
    )??false)
  ){
    window.EFRGrid?.flash?.();
    return false;
  }

  merges.forEach(applyMerge);

  for(const addition of additions){
    player.loot.push(addition);
  }

  window.EFRGrid?.layout?.(
    player.loot,
    player.backpackCapacity,
    carryGridColumns(),
    carryGridShape()
  );
  renderInventory();
  return true;
}

function addToBackpack(item,cell){
  if(!item)return false;

  refreshBackpackCapacity();
  ensureItemWeight(item);

  if(
    item.kind==="ammo" &&
    normalizeAmmoAmount(item)<=0
  ){
    return false;
  }

  const potionPlan=backpackPotionPlan(item);

  if(potionPlan){
    return commitBackpackPlan(potionPlan,cell,merge=>{
      const before=Math.max(1,Math.floor(Number(merge.item.amount)||1));
      merge.item.amount=before+merge.amount;
      if(merge.unitWeight>0){
        merge.item.weight=Math.round(merge.unitWeight*merge.item.amount*100)/100;
      }
    });
  }

  const plan=backpackMaterialPlan(item) ?? backpackAmmoPlan(item);

  return commitBackpackPlan(plan,cell,merge=>{
    merge.item.amount=
      normalizeAmmoAmount(merge.item)+
      merge.amount;
    if(Number.isFinite(merge.weight)){
      // 素材マージは総重量を保存する（既存＋取得分）。
      merge.item.weight=
        Math.round(
          ((Number(merge.item.weight)||0)+merge.weight)*100
        )/100;
    }
    ensureItemWeight(merge.item);
  });
}

function inventoryItemName(item){
  const name=item?.name || item?.type || "不明";

  if(item?.kind==="relic"){
    // 未浄化は効果不明でレア度だけ分かる（名前も伏せる）。
    return item.purified===true
      ? name+" / "+lootRarityLabel(item)
      : "汚染した遺物 / "+lootRarityLabel(item)+" / 効果不明（未浄化）";
  }

  if(isKeyItem(item)){
    return name+"（あと"+keyUsesLeftOf(item)+"回）";
  }

  if(isWeaponItem(item)){
    ensureWeaponProgression(item);

    return name+
      " Lv."+item.weaponLevel+
      " / "+weaponRarityName(item.rarity);
  }

  if(isArmorItem(item)){
    ensureArmorProgression(item);

    return name+
      " Lv."+item.armorLevel+
      " / "+armorRarityName(item.rarity);
  }

  if(isBackpackItem(item)){
    ensureBackpackProgression(item);
    applyBackpackProgression(item);

    return name+
      " / "+backpackRarityName(item.rarity)+
      " / 容量"+item.capacity;
  }

  return name;
}

// 節約の達人（錬金術師）: 投擲物は確率で消費しない。
// バッグからの使用と武器枠からの投擲で同じ判定を使う。
function throwableSavedByWheel(item){
  if(item?.kind!=="throwable")return false;
  if(Math.random()<(jobWheelEffects().throwableSaveChance||0)){
    logMessage(item.name+"を節約した");
    return true;
  }
  return false;
}

function removeInventoryItem(index){
  if(index<0 || index>=player.loot.length)return null;
  const item=player.loot[index];
  if(throwableSavedByWheel(item)){
    return null;
  }
  // 量産レシピ等の複数個スタックは1個だけ消費する。
  const amount=Math.max(1,Math.floor(Number(item.amount)||1));
  if(item.kind==="throwable"&&amount>1){
    const unit=(Number(item.weight)||0)/amount;
    item.amount=amount-1;
    item.weight=Math.round(unit*(amount-1)*100)/100;
    return item;
  }
  return player.loot.splice(index,1)[0];
}

function registerInventoryKey(index){
  if(running){
    logMessage("探索中は鍵を登録できません。持ち帰るまで失う可能性があります");
    return false;
  }

  const item=player.loot[index];

  if(!isKeyItem(item)){
    return false;
  }

  const result=window.EFRKeyRegistry?.registerItem?.(
    item,player.loot
  );
  if(!result?.ok){
    logMessage(
      result?.reason==="full"
        ? "登録枠が満杯です（鍵登録施設のLvで枠が増えます）"
        : "鍵登録施設が未建設です"
    );
    return false;
  }

  persist();
  renderInventory();
  window.EFRLoadout?.render?.();
  logMessage(item.name+"を鍵登録施設に登録しました");
  return true;
}


// 投擲物（手榴弾・煙幕）：使うと前方へ投げる／その場に展開する消耗品
const activeSmokes=[];
const pendingExplosions=[];
const explosionFlashes=[];
const activeFireZones=[];
const activePoisonZones=[];
const activeOilZones=[];
const activeDecoys=[];
const flashFlashes=[];

function throwLandingPoint(){
  const dist=135;
  return {
    x:Math.max(30,Math.min(WORLD_W-30,player.x+(player.facingX||1)*dist)),
    y:Math.max(30,Math.min(WORLD_H-30,player.y+(player.facingY||0)*dist))
  };
}

function playerInSmoke(){
  const now=performance.now();
  return activeSmokes.some(smoke=>
    now<smoke.until &&
    Math.hypot(player.x-smoke.x,player.y-smoke.y)<=smoke.r
  );
}

/* 投擲物の効果適用だけを行う（消費は呼び出し側）。
 * バッグからの使用（useInventoryItem）と、武器枠に装備した
 * 投擲物を攻撃で投げる経路（throwEquippedThrowable）で共用し、
 * 効果の規則はここに一本化する。 */
function applyThrowableEffect(item){
  if(!item || item.kind!=="throwable")return false;
  if(item.effect==="explosion"){
    const dist=135;
    const x=Math.max(30,Math.min(WORLD_W-30,player.x+(player.facingX||1)*dist));
    const y=Math.max(30,Math.min(WORLD_H-30,player.y+(player.facingY||0)*dist));
    pendingExplosions.push({
      x,y,
      r:80,
      damage:Math.max(1,Math.round((Number(item.damage)||90)*(jobWheelEffects().throwableDamageMultiplier||1))),
      at:performance.now()+600
    });
    logMessage(item.name+"を投げた");
    return true;
  }
  if(item.effect==="fire"){
    const p=throwLandingPoint();
    const wheelFx=jobWheelEffects();
    const zoneR=Math.round(58*wheelFx.zoneRadiusMultiplier);
    activeFireZones.push({x:p.x,y:p.y,r:zoneR,until:performance.now()+5000+wheelFx.zoneDurationAdd,nextTick:0});
    // 着火爆発（錬金術師キーストーン）: 着弾時に即時ダメージ＋燃焼
    if(wheelFx.molotovIgnite){
      for(const enemy of enemies){
        if(!enemy||enemy.dead)continue;
        if(Math.hypot(enemy.x-p.x,enemy.y-p.y)>zoneR)continue;
        resolveEnemyDamage(enemy,Math.max(1,Math.round(20*(wheelFx.throwableDamageMultiplier||1))));
        enemy.burnTimer=Math.max(Number(enemy.burnTimer||0),2);
        enemy.burnDamage=Math.round(6*wheelFx.burnDamageMultiplier);
        enemy.burnTick=.5;
        enemy.burnSource="weak";
      }
    }
    logMessage(item.name+"を投げた。地面が燃え上がった");
    return true;
  }
  if(item.effect==="oil"){
    const p=throwLandingPoint();
    const wheelFx=jobWheelEffects();
    const rainy=window.EFRSpecTables.RAINY_WEATHERS.includes(
      window.EFRGarden?.weather?.(0)?.id);
    activeOilZones.push({
      x:p.x,y:p.y,
      r:Math.round(64*wheelFx.zoneRadiusMultiplier),
      // 雨天では油が流れて持続半分。
      until:performance.now()+(rainy?6000:12000)+wheelFx.zoneDurationAdd,
      nextTick:0
    });
    logMessage(item.name+"を投げた。油が広がった");
    return true;
  }
  if(item.effect==="poison"){
    const p=throwLandingPoint();
    const wheelFx=jobWheelEffects();
    activePoisonZones.push({x:p.x,y:p.y,r:Math.round(55*wheelFx.zoneRadiusMultiplier),until:performance.now()+5000+wheelFx.zoneDurationAdd,nextTick:0});
    logMessage(item.name+"を投げた。毒の霧が広がった");
    return true;
  }
  if(item.effect==="flash"){
    const p=throwLandingPoint();
    flashFlashes.push({x:p.x,y:p.y,r:140,at:performance.now()});
    let blinded=0;
    for(const enemy of enemies){
      if(!enemy||enemy.dead)continue;
      if(Math.hypot(enemy.x-p.x,enemy.y-p.y)>140)continue;
      if(!hasLineOfSight({x:p.x,y:p.y},enemy))continue;
      enemy.blindTimer=Math.max(Number(enemy.blindTimer||0),5);
      enemy.detection=0;
      blinded++;
    }
    // 煙幕調合（錬金術師キーストーン）: 着弾点に視線を遮る煙幕
    if(jobWheelEffects().smokeScreen){
      activeSmokes.push({x:p.x,y:p.y,r:120,until:performance.now()+5000});
    }
    logMessage(item.name+"を投げた"+(blinded?("。"+blinded+"体の目を眩ませた"):""));
    return true;
  }
  if(item.effect==="decoy"){
    const p=throwLandingPoint();
    activeDecoys.push({x:p.x,y:p.y,until:performance.now()+4000+(jobWheelEffects().decoyDurationAdd||0),nextPulse:0});
    logMessage(item.name+"を投げた。音が鳴り始めた");
    return true;
  }
  if(item.effect==="smoke"){
    activeSmokes.push({
      x:player.x,y:player.y,r:88,
      until:performance.now()+10000
    });
    logMessage(item.name+"を使った。煙で姿が隠れた");
    return true;
  }
  return false;
}

function useThrowableItem(index,item){
  if(!applyThrowableEffect(item))return false;
  removeInventoryItem(index);
  persist();
  renderInventory();
  return true;
}

/* 武器枠に装備中の投擲物を1個投げる（攻撃アクションから呼ばれる）。
 * 効果は applyThrowableEffect をそのまま使い、消費は装備枠の
 * スタックから行う。節約の達人の判定もバッグ経路と同じ。
 * スタックが尽きたら枠は空になる。 */
function throwEquippedThrowable(){
  const slotKey="weapon"+activeWeaponSlot;
  const item=save.equipment?.[slotKey];
  if(!item || item.kind!=="throwable")return false;
  if(!applyThrowableEffect(item))return false;
  if(!throwableSavedByWheel(item)){
    const amount=Math.max(1,Math.floor(Number(item.amount)||1));
    if(amount>1){
      item.amount=amount-1;
    }else{
      save.equipment[slotKey]=null;
    }
  }
  persist();
  renderInventory();
  return true;
}

/* 濡れ状態の付与: 雨天の屋外では常時（最低3秒維持）、
   川・池・ぬかるみの中では常時、退出後8秒残る。
   燃焼中は付かない（乾く）。 */
function updateWetStates(){
  const rainy=window.EFRSpecTables.RAINY_WEATHERS.includes(
    window.EFRGarden?.weather?.(0)?.id);
  const applyWet=(entity,indoor)=>{
    if(!entity||entity.dead)return;
    if(Number(entity.burnTimer||0)>0)return;
    if(wetTerrainAt(entity.x,entity.y)){
      entity.wetTimer=Math.max(Number(entity.wetTimer||0),8);
    }else if(rainy&&!indoor){
      entity.wetTimer=Math.max(Number(entity.wetTimer||0),3);
    }
  };
  applyWet(player,!!player.inside);
  for(const enemy of enemies){
    applyWet(enemy,enemy.buildingId!=null);
  }
}

/* 燃料ドラムの起爆。プレイヤーの弾・近接・魔法・爆発・火炎
   ゾーンだけが起爆源（敵弾では起爆しない）。0.4秒後に
   r85・中心110・プレイヤー最大35で爆発し、範囲内の他の
   燃料ドラムは0.15秒ずつずらして誘爆する。 */
function igniteFuelDrum(container,delayMs=400){
  if(!container||!container.explosive||container.detonating)return false;
  container.detonating=true;
  pendingExplosions.push({
    x:container.x,y:container.y,r:85,damage:110,playerDamage:35,
    at:performance.now()+delayMs,barrel:container
  });
  return true;
}
function igniteFuelDrumAt(x,y){
  for(const container of containers){
    if(!container.explosive||container.detonating)continue;
    if(Math.hypot(container.x-x,container.y-y)<=16){
      return igniteFuelDrum(container);
    }
  }
  return false;
}

function updateThrowables(){
  const now=performance.now();
  for(let i=activeSmokes.length-1;i>=0;i--){
    if(now>=activeSmokes[i].until)activeSmokes.splice(i,1);
  }
  for(let i=activeFireZones.length-1;i>=0;i--){
    const zone=activeFireZones[i];
    if(now>=zone.until){activeFireZones.splice(i,1);continue;}
    if(now>=zone.nextTick){
      zone.nextTick=now+500;
      for(const container of containers){
        if(container.explosive&&!container.detonating&&
          Math.hypot(container.x-zone.x,container.y-zone.y)<=zone.r){
          igniteFuelDrum(container);
        }
      }
      const burnDamage=Math.round(6*jobWheelEffects().burnDamageMultiplier);
      for(const enemy of enemies){
        if(!enemy||enemy.dead)continue;
        if(Math.hypot(enemy.x-zone.x,enemy.y-zone.y)>zone.r)continue;
        if(Number(enemy.wetTimer||0)>0){enemy.wetTimer=0;continue;}
        const oiled=Number(enemy.oiledTimer||0)>0;
        enemy.burnTimer=Math.max(
          Number(enemy.burnTimer||0),1.1*(oiled?2:1));
        enemy.burnDamage=Math.round(burnDamage*(oiled?1.5:1));
        enemy.burnSource="weak";
      }
      if(Math.hypot(player.x-zone.x,player.y-zone.y)<=zone.r){
        applyDamage(player,4);
      }
    }
  }
  for(let i=activePoisonZones.length-1;i>=0;i--){
    const zone=activePoisonZones[i];
    if(now>=zone.until){activePoisonZones.splice(i,1);continue;}
    if(now>=zone.nextTick){
      zone.nextTick=now+500;
      for(const enemy of enemies){
        if(!enemy||enemy.dead)continue;
        if(Math.hypot(enemy.x-zone.x,enemy.y-zone.y)>zone.r)continue;
        enemy.poisonTimer=Math.max(Number(enemy.poisonTimer||0),2.2);
        enemy.poisonDamage=Math.max(1,Math.round(5*(jobWheelEffects().throwableDamageMultiplier||1)));
      }
    }
  }
  for(let i=activeOilZones.length-1;i>=0;i--){
    const zone=activeOilZones[i];
    if(now>=zone.until){activeOilZones.splice(i,1);continue;}
    // 着火: 火炎ゾーンが重なるか、燃焼中の敵が入ったら
    // 大きめの火炎ゾーンに変わる。
    const ignited=
      activeFireZones.some(f=>
        Math.hypot(f.x-zone.x,f.y-zone.y)<=f.r+zone.r) ||
      enemies.some(e=>e&&!e.dead&&
        Number(e.burnTimer||0)>0&&
        Math.hypot(e.x-zone.x,e.y-zone.y)<=zone.r);
    if(ignited){
      activeOilZones.splice(i,1);
      activeFireZones.push({
        x:zone.x,y:zone.y,r:zone.r,
        until:now+6000,nextTick:0
      });
      logMessage("油に火がついた");
      continue;
    }
    if(now>=zone.nextTick){
      zone.nextTick=now+500;
      for(const enemy of enemies){
        if(!enemy||enemy.dead)continue;
        if(Math.hypot(enemy.x-zone.x,enemy.y-zone.y)>zone.r)continue;
        enemy.oiledTimer=Math.max(Number(enemy.oiledTimer||0),6);
      }
      if(Math.hypot(player.x-zone.x,player.y-zone.y)<=zone.r){
        player.oiledTimer=Math.max(Number(player.oiledTimer||0),6);
      }
    }
  }
  for(let i=activeDecoys.length-1;i>=0;i--){
    const zone=activeDecoys[i];
    if(now>=zone.until){activeDecoys.splice(i,1);continue;}
    if(now>=zone.nextPulse){
      zone.nextPulse=now+800;
      emitNoise(zone.x,zone.y,280,"decoy");
    }
  }
  for(let i=flashFlashes.length-1;i>=0;i--){
    if(now-flashFlashes[i].at>300)flashFlashes.splice(i,1);
  }
  for(let i=pendingExplosions.length-1;i>=0;i--){
    const boom=pendingExplosions[i];
    // 敵の手榴弾は着地で一度鳴る（導火の合図）。
    if(boom.enemyGrenade&&!boom.landed&&now>=boom.landAt){
      boom.landed=true;
      playHitSound("grenadeLand");
    }
    if(now<boom.at)continue;
    pendingExplosions.splice(i,1);
    explosionFlashes.push({x:boom.x,y:boom.y,r:boom.r,at:now});
    // 誘爆: 範囲内の燃料ドラムを0.15秒ずつずらして起爆。
    {
      let chainDelay=150;
      for(const container of containers){
        if(container===boom.barrel)continue;
        if(container.explosive&&!container.detonating&&
          Math.hypot(container.x-boom.x,container.y-boom.y)<=boom.r){
          if(igniteFuelDrum(container,chainDelay))chainDelay+=150;
        }
      }
    }
    if(boom.barrel){
      const idx=containers.indexOf(boom.barrel);
      if(idx>=0)containers.splice(idx,1);
      // 残骸から鉄くず1〜2個（撃った代償の小回収）。
      const scrap=1+Math.floor(Math.random()*2);
      for(let sIdx=0;sIdx<scrap;sIdx++){
        items.push({
          name:"鉄くず",kind:"material",amount:1,rarity:1,value:0,
          slots:1,x:boom.x+(Math.random()*24-12),
          y:boom.y+(Math.random()*24-12),
          buildingId:null,taken:false
        });
      }
    }
    playHitSound("explosion");
    emitNoise(boom.x,boom.y,520,"explosion");
    for(const enemy of enemies){
      if(!enemy||enemy.dead)continue;
      const d=Math.hypot(enemy.x-boom.x,enemy.y-boom.y);
      if(d>boom.r)continue;
      const falloff=1-0.5*(d/boom.r);
      resolveEnemyDamage(enemy,Math.round(boom.damage*falloff),{explosion:true,injury:"explosion"});
    }
    const pd=Math.hypot(player.x-boom.x,player.y-boom.y);
    if(pd<=boom.r){
      const falloff=1-0.5*(pd/boom.r);
      const applied=applyDamage(player,Math.max(1,Math.round((Number(boom.playerDamage)||30)*falloff)));
      if(applied>0){
        rollPlayerInjury({
          damage:applied,
          kind:"explosion",
          hitSlot:window.EFRDurability?.resolveHitLocation?.()||"chest"
        });
        notePlayerDamageDirection(boom.x,boom.y,applied);
      }
    }
    // 爆発の揺れは距離で減衰（被弾した場合は被弾側の方が大きい）。
    const boomShake=Math.max(0,3.5-pd/90);
    if(boomShake>.4)addScreenShake(boomShake,.3);
    logMessage(boom.barrel?"燃料ドラムが爆発した":"手榴弾が爆発した");
  }
  for(let i=explosionFlashes.length-1;i>=0;i--){
    if(now-explosionFlashes[i].at>260)explosionFlashes.splice(i,1);
  }
}

function drawThrowables(ctx){
  const now=performance.now();
  for(const smoke of activeSmokes){
    const remain=Math.max(0,smoke.until-now);
    const alpha=remain<1500?0.32*(remain/1500):0.32;
    ctx.save();
    ctx.fillStyle="rgba(196,200,204,"+alpha+")";
    for(const blob of [[0,0,52],[-30,8,36],[30,6,38],[-12,-20,34],[16,-16,30],[0,22,36]]){
      ctx.beginPath();
      ctx.arc(smoke.x+blob[0],smoke.y+blob[1],blob[2],0,Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
  }
  for(const zone of activeFireZones){
    const flicker=.75+.25*Math.sin(now/90+zone.x);
    ctx.save();
    ctx.fillStyle="rgba(240,110,50,"+(0.30*flicker)+")";
    for(const blob of [[0,0,46],[-26,6,30],[26,4,32],[0,-18,28],[4,20,30]]){
      ctx.beginPath();
      ctx.arc(zone.x+blob[0],zone.y+blob[1],blob[2]*flicker,0,Math.PI*2);
      ctx.fill();
    }
    ctx.fillStyle="rgba(255,190,80,"+(0.35*flicker)+")";
    ctx.beginPath();
    ctx.arc(zone.x,zone.y,20*flicker,0,Math.PI*2);
    ctx.fill();
    ctx.restore();
  }
  for(const zone of activePoisonZones){
    ctx.save();
    ctx.fillStyle="rgba(110,200,80,.26)";
    for(const blob of [[0,0,44],[-24,6,30],[24,4,30],[0,-16,26],[2,18,28]]){
      ctx.beginPath();
      ctx.arc(zone.x+blob[0],zone.y+blob[1],blob[2],0,Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
  }
  for(const zone of activeOilZones){
    ctx.save();
    ctx.fillStyle="rgba(60,50,30,.45)";
    for(const blob of [[0,0,52],[-30,8,34],[30,6,36],[0,-20,30],[4,22,32]]){
      ctx.beginPath();
      ctx.arc(zone.x+blob[0],zone.y+blob[1],blob[2],0,Math.PI*2);
      ctx.fill();
    }
    ctx.fillStyle="rgba(200,170,90,.18)";
    ctx.beginPath();
    ctx.arc(zone.x-10,zone.y-8,18,0,Math.PI*2);
    ctx.fill();
    ctx.restore();
  }
  for(const zone of activeDecoys){
    const blink=.5+.5*Math.sin(now/160);
    ctx.save();
    ctx.fillStyle="rgba(120,200,255,"+(0.4+0.5*blink)+")";
    ctx.beginPath();
    ctx.arc(zone.x,zone.y,5,0,Math.PI*2);
    ctx.fill();
    ctx.strokeStyle="rgba(120,200,255,"+(0.5*blink)+")";
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.arc(zone.x,zone.y,10+6*blink,0,Math.PI*2);
    ctx.stroke();
    ctx.restore();
  }
  for(const flash of flashFlashes){
    const t=(now-flash.at)/300;
    ctx.save();
    ctx.globalAlpha=0.85*(1-t);
    ctx.fillStyle="#ffffff";
    ctx.beginPath();
    ctx.arc(flash.x,flash.y,Math.max(0,flash.r*(0.5+0.5*t)),0,Math.PI*2);
    ctx.fill();
    ctx.restore();
  }
  for(const flash of explosionFlashes){
    const t=(now-flash.at)/260;
    ctx.save();
    ctx.globalAlpha=0.55*(1-t);
    ctx.fillStyle="#ffb347";
    ctx.beginPath();
    ctx.arc(flash.x,flash.y,Math.max(0,flash.r*(0.4+0.6*t)),0,Math.PI*2);
    ctx.fill();
    ctx.globalAlpha=0.8*(1-t);
    ctx.strokeStyle="#ff7847";
    ctx.lineWidth=3;
    ctx.beginPath();
    ctx.arc(flash.x,flash.y,Math.max(0,flash.r*t+6),0,Math.PI*2);
    ctx.stroke();
    ctx.restore();
  }
  // 敵の手榴弾: 着弾円（爆発範囲そのまま）を投げた瞬間から出し、
  // 飛行中は放物線、着地後は導火に合わせて内側の輪が縮む。
  for(const boom of pendingExplosions){
    if(!boom.enemyGrenade)continue;
    const flightT=Math.max(0,Math.min(1,
      (now-boom.thrownAt)/Math.max(1,boom.landAt-boom.thrownAt)));
    const fuseT=Math.max(0,Math.min(1,
      (boom.at-now)/Math.max(1,boom.at-boom.landAt)));
    ctx.save();
    ctx.fillStyle="rgba(255,90,60,"+(0.10+0.10*(1-fuseT))+")";
    ctx.beginPath();
    ctx.arc(boom.x,boom.y,boom.r,0,Math.PI*2);
    ctx.fill();
    ctx.strokeStyle="rgba(255,120,70,.85)";
    ctx.lineWidth=2;
    ctx.setLineDash([7,6]);
    ctx.beginPath();
    ctx.arc(boom.x,boom.y,boom.r,0,Math.PI*2);
    ctx.stroke();
    ctx.setLineDash([]);
    if(now>=boom.landAt){
      ctx.strokeStyle="rgba(255,200,120,.9)";
      ctx.beginPath();
      ctx.arc(boom.x,boom.y,Math.max(2,boom.r*fuseT),0,Math.PI*2);
      ctx.stroke();
      ctx.fillStyle="#3d4a35";
      ctx.beginPath();
      ctx.arc(boom.x,boom.y,5,0,Math.PI*2);
      ctx.fill();
    }else{
      const gx=boom.fromX+(boom.x-boom.fromX)*flightT;
      const gy=boom.fromY+(boom.y-boom.fromY)*flightT-
        Math.sin(flightT*Math.PI)*46;
      ctx.fillStyle="#3d4a35";
      ctx.beginPath();
      ctx.arc(gx,gy,5,0,Math.PI*2);
      ctx.fill();
      ctx.strokeStyle="rgba(255,180,90,.7)";
      ctx.lineWidth=1.5;
      ctx.beginPath();
      ctx.arc(gx,gy,8,0,Math.PI*2);
      ctx.stroke();
    }
    ctx.restore();
  }
}


// 設置物（罠）：使うと足元に置き、敵が踏むと作動する
const activeTraps=[];

const activeBarricades=[];

function barricadeRectAhead(){
  const fx=player.facingX||1;
  const fy=player.facingY||0;
  const cx=player.x+fx*46;
  const cy=player.y+fy*46;
  if(Math.abs(fx)>=Math.abs(fy)){
    return {x:cx-36,y:cy-8,w:72,h:16};
  }
  return {x:cx-8,y:cy-36,w:16,h:72};
}

function usePlaceableItem(index,item){
  if(item.effect==="barricade"){
    const rect=barricadeRectAhead();
    const insideWorld=
      rect.x>=24 && rect.y>=24 &&
      rect.x+rect.w<=WORLD_W-24 &&
      rect.y+rect.h<=WORLD_H-24;
    const hitsBuilding=(world?.buildings||[]).some(b=>
      rect.x<b.x+b.w+4 && rect.x+rect.w>b.x-4 &&
      rect.y<b.y+b.h+4 && rect.y+rect.h>b.y-4
    );
    const hitsBarricade=activeBarricades.some(w=>
      rect.x<w.x+w.w && rect.x+rect.w>w.x &&
      rect.y<w.y+w.h && rect.y+rect.h>w.y
    );
    if(!insideWorld||hitsBuilding||hitsBarricade){
      logMessage("そこには設置できない");
      return false;
    }
    activeBarricades.push(rect);
    if(world){
      world.navigationVersion=(Number(world.navigationVersion)||0)+1;
      refreshNavigationGridRect(rect.x,rect.y,rect.w,rect.h,30);
    }
    removeInventoryItem(index);
    persist();
    renderInventory();
    logMessage(item.name+"を設置した");
    return true;
  }
  if(item.effect==="trap"){
    activeTraps.push({
      x:player.x+(player.facingX||1)*24,
      y:player.y+(player.facingY||0)*24,
      damage:Math.max(1,Number(item.damage)||65),
      hold:Math.max(0.5,Number(item.hold)||2.5),
      triggered:false
    });
    removeInventoryItem(index);
    persist();
    renderInventory();
    logMessage(item.name+"を設置した");
    return true;
  }
  return false;
}

function updateTraps(){
  for(const trap of activeTraps){
    if(trap.triggered)continue;
    for(const enemy of enemies){
      if(!enemy||enemy.dead)continue;
      if(Math.hypot(enemy.x-trap.x,enemy.y-trap.y)>26)continue;
      trap.triggered=true;
      resolveEnemyDamage(enemy,trap.damage);
      enemy.freezeTimer=Math.max(Number(enemy.freezeTimer||0),trap.hold);
      logMessage("罠が作動した");
      break;
    }
  }
}

function drawBarricades(ctx){
  for(const rect of activeBarricades){
    ctx.save();
    ctx.fillStyle="#6b6250";
    ctx.strokeStyle="#9a8a68";
    ctx.lineWidth=1.5;
    ctx.beginPath();
    ctx.roundRect(rect.x,rect.y,rect.w,rect.h,5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(40,34,26,.45)";
    ctx.beginPath();
    if(rect.w>=rect.h){
      ctx.moveTo(rect.x+4,rect.y+rect.h/2);
      ctx.lineTo(rect.x+rect.w-4,rect.y+rect.h/2);
    }else{
      ctx.moveTo(rect.x+rect.w/2,rect.y+4);
      ctx.lineTo(rect.x+rect.w/2,rect.y+rect.h-4);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawTraps(ctx){
  for(const trap of activeTraps){
    ctx.save();
    ctx.translate(trap.x,trap.y);
    ctx.strokeStyle=trap.triggered?"rgba(90,90,90,.55)":"rgba(190,198,205,.9)";
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.arc(0,0,11,Math.PI*1.15,Math.PI*1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0,0,11,Math.PI*0.15,Math.PI*0.85);
    ctx.stroke();
    ctx.fillStyle=trap.triggered?"rgba(70,70,70,.6)":"rgba(154,163,171,.9)";
    ctx.beginPath();
    ctx.arc(0,0,3.5,0,Math.PI*2);
    ctx.fill();
    ctx.restore();
  }
}

function useLanternItem(index,item){
  const remain=Math.max(1,Math.ceil((Number(item.lightSeconds)||0)/60));
  if(item.lit===true){
    item.lit=false;
    logMessage("ランタンを消した（残り約"+remain+"分）");
  }else{
    for(const other of player.loot){
      if(other?.lantern===true)other.lit=false;
    }
    item.lit=true;
    logMessage("ランタンを灯した（残り約"+remain+"分）");
  }
  persist();
  renderInventory();
  return true;
}

/* クイック使用枠（2枠）：消費アイテムを名前＋種別で登録しておき、
 * 探索HUDのボタンからバッグ内の同じアイテムを即使用する。
 * 使用の実処理は useInventoryItem に一本化し、効果は複製しない。
 * 登録はセーブに残る（save.quickUseSlots）。 */
function isQuickUsableItem(item){
  return !!item && (
    window.EFRSpecTables.CONSUMABLE_KIND_SET.has(item.kind)
  );
}

function quickUseSlotDef(index){
  const def=save.quickUseSlots?.[index];
  return def && def.name ? def : null;
}

function quickUseSlotBagIndex(index){
  const def=quickUseSlotDef(index);
  if(!def)return -1;
  return player.loot.findIndex(
    item=>
      item &&
      item.name===def.name &&
      item.kind===def.kind &&
      isQuickUsableItem(item)
  );
}

function quickUseSlotBagCount(index){
  const def=quickUseSlotDef(index);
  if(!def)return 0;
  let total=0;
  for(const item of player.loot){
    if(
      item &&
      item.name===def.name &&
      item.kind===def.kind &&
      isQuickUsableItem(item)
    ){
      total+=Math.max(1,Math.floor(Number(item.amount) || 1));
    }
  }
  return total;
}

function registerQuickUseSlot(index,item){
  if(!isQuickUsableItem(item))return false;
  if(!Array.isArray(save.quickUseSlots)){
    save.quickUseSlots=[null,null];
  }
  save.quickUseSlots[index]={name:item.name,kind:item.kind};
  persist();
  logMessage(`クイック${index+1}に${item.name}を登録しました`);
  return true;
}

function clearQuickUseSlot(index){
  if(!Array.isArray(save.quickUseSlots)){
    save.quickUseSlots=[null,null];
  }
  if(!save.quickUseSlots[index])return false;
  save.quickUseSlots[index]=null;
  persist();
  logMessage(`クイック${index+1}の登録を解除しました`);
  return true;
}

function useQuickUseSlot(index){
  const def=quickUseSlotDef(index);
  if(!def)return false;
  const lootIndex=quickUseSlotBagIndex(index);
  if(lootIndex<0){
    logMessage(`${def.name}はバッグにありません`);
    return false;
  }
  return useInventoryItem(lootIndex);
}

function useInventoryItem(index){
  const item=player.loot[index];

  if(item?.kind==="throwable"){
    const usedThrowable=useThrowableItem(index,item);
    if(usedThrowable)awardJobActionXP("useThrowable");
    return usedThrowable;
  }

  if(item?.kind==="placeable"){
    return usePlaceableItem(index,item);
  }

  if(item?.lantern===true){
    return useLanternItem(index,item);
  }

  if(treatmentKindOf(item)){
    return startItemChannel(index,item);
  }

  if(itemPoolMax(item)>0){
    return startItemChannel(index,item);
  }

  if(item?.kind==="mpRestore"){
    if(player.mp>=player.maxMP){
      logMessage("MPは満タンです");
      return false;
    }

    player.mp=Math.min(
      player.maxMP,
      player.mp+(item.value||0)
    );

    consumeOneInventoryItem(index);
    syncSurvivalSave();
    persist();
    renderInventory();
    if(isPotionItem(item))awardJobActionXP("usePotion");
    return true;
  }

  if(!item || item.kind!=="heal")return false;

  const hpRestore=Math.round(Math.max(0,Number(item.value)||0)*(jobWheelEffects().healMultiplier||1));
  const mpRestore=Math.max(0,Number(item.mpRestore)||0);
  const isHarvestedCrop=efrIsHarvestedCropName(item.name);
  const foodRestore=Math.max(0,Number(item.foodRestore ?? (isHarvestedCrop?25:0))||0);
  const waterRestore=Math.max(0,Number(item.waterRestore)||0);
  const foodBuff=buildConsumableBuff(item.foodBuff,item.name);
  const drinkBuff=buildConsumableBuff(item.drinkBuff,item.name);
  applyConsumableBuffBonuses(foodBuff);
  applyConsumableBuffBonuses(drinkBuff);
  const canApplyBuff=!!foodBuff||!!drinkBuff;
  const canHeal=hpRestore>0&&player.hp<player.maxHp;
  const canRestoreMp=mpRestore>0&&player.mp<player.maxMP;
  const canFeed=foodRestore>0&&player.food<SURVIVAL_MAX;
  const canDrink=waterRestore>0&&player.water<SURVIVAL_MAX;

  if(!canHeal&&!canRestoreMp&&!canFeed&&!canDrink&&!canApplyBuff){
    if(hpRestore>0&&player.hp>=player.maxHp){
      logMessage("HPは満タンです");
    }else if(foodRestore>0&&player.food>=SURVIVAL_MAX){
      logMessage("食糧値は満タンです");
    }else if(waterRestore>0&&player.water>=SURVIVAL_MAX){
      logMessage("水分値は満タンです");
    }else{
      logMessage("今は使用できません");
    }
    return false;
  }

  if(canHeal)player.hp=Math.min(player.maxHp,player.hp+hpRestore);
  if(canRestoreMp)player.mp=Math.min(player.maxMP,player.mp+mpRestore);
  if(canFeed)player.food=survivalClamp(player.food+foodRestore);
  if(canDrink)player.water=survivalClamp(player.water+waterRestore);

  const appliedBuffNames=[];
  // 興奮剤は鎮痛を兼ねる: 痛みを即解除し、60秒予防する。
  if(item.name==="興奮剤"){
    ensureInjuryState(player);
    player.painTimer=0;
    player.painGuardTimer=INJURY_PARAMS.painGuardSeconds;
    appliedBuffNames.push("痛み解除・予防");
  }
  if(foodBuff){
    player.foodBuff=foodBuff;
    appliedBuffNames.push("食料効果："+foodBuff.name);
  }
  if(drinkBuff){
    player.drinkBuff=drinkBuff;
    appliedBuffNames.push("飲料効果："+drinkBuff.name);
  }

  applySurvivalMaxHp();
  syncSurvivalSave();
  consumeOneInventoryItem(index);
  persist();
  renderInventory();
  renderConsumableBuffHud();
  logMessage(item.name+"を使用しました"+(appliedBuffNames.length?"（"+appliedBuffNames.join("／")+"）":""));
  if(isPotionItem(item))awardJobActionXP("usePotion");
  if(hpRestore>0||mpRestore>0)awardJobActionXP("useHealItem");
  return true;
}


function efrIsHarvestedCropName(name){
  const names=window.EFRGarden?.harvestItemNames;
  return Array.isArray(names)&&names.includes(String(name||""));
}

function isFoodDrinkConsumable(item){
  if(!item || item.kind!=="heal")return false;
  if(Number(item.foodRestore||0)>0)return true;
  if(Number(item.waterRestore||0)>0)return true;
  return efrIsHarvestedCropName(item.name);
}

function consumeOneStashItem(index){
  const item=save.stash?.[index];
  if(!item)return;

  const amount=Math.max(1,Math.floor(Number(item.amount)||1));
  if(amount>1){
    const unit=(Number(item.weight)||0)/amount;
    item.amount=amount-1;
    item.weight=Math.round(unit*(amount-1)*100)/100;
    return;
  }

  save.stash.splice(index,1);
}

/* 拠点では倉庫の食料・飲料をバッグへ移さず直接使える。 */
function useStashConsumable(index){
  if(running)return false;
  const item=save.stash?.[index];
  if(!isFoodDrinkConsumable(item))return false;

  const isHarvestedCrop=efrIsHarvestedCropName(item.name);
  const foodRestore=Math.max(0,Number(item.foodRestore ?? (isHarvestedCrop?25:0))||0);
  const waterRestore=Math.max(0,Number(item.waterRestore)||0);
  const foodBuff=buildConsumableBuff(item.foodBuff,item.name);
  const drinkBuff=buildConsumableBuff(item.drinkBuff,item.name);
  applyConsumableBuffBonuses(foodBuff);
  applyConsumableBuffBonuses(drinkBuff);
  const canApplyBuff=!!foodBuff||!!drinkBuff;
  const canFeed=foodRestore>0&&player.food<SURVIVAL_MAX;
  const canDrink=waterRestore>0&&player.water<SURVIVAL_MAX;

  if(!canFeed&&!canDrink&&!canApplyBuff){
    if(foodRestore>0&&player.food>=SURVIVAL_MAX){
      logMessage("食糧値は満タンです");
    }else if(waterRestore>0&&player.water>=SURVIVAL_MAX){
      logMessage("水分値は満タンです");
    }else{
      logMessage("今は使用できません");
    }
    return false;
  }

  if(canFeed)player.food=survivalClamp(player.food+foodRestore);
  if(canDrink)player.water=survivalClamp(player.water+waterRestore);

  const appliedBuffNames=[];
  if(foodBuff){
    player.foodBuff=foodBuff;
    appliedBuffNames.push("食料効果："+foodBuff.name);
  }
  if(drinkBuff){
    player.drinkBuff=drinkBuff;
    appliedBuffNames.push("飲料効果："+drinkBuff.name);
  }

  applySurvivalMaxHp();
  syncSurvivalSave();
  consumeOneStashItem(index);
  persist();
  renderConsumableBuffHud();
  window.EFRHub?.render?.();
  logMessage(item.name+"を使用しました"+(appliedBuffNames.length?"（"+appliedBuffNames.join("／")+"）":""));
  return true;
}

let efrItemIconInstanceId=0;

const EFR_SPELL_ICON_ASSETS=new Set([
  "fire","ice","lightning","earth","wind","meteor","heal","guard","haste","ember","fireball","inferno","flameBurst","iceShard","blizzard","frostLance","aquaJet","tidalWave","spark","thunderStorm","plasmaBolt","thunderBolt","stoneSpike","quake","rockBlast","windCutter","tempest","galeBlade","comet","starFall","voidBolt","minorHeal","blessedHeal","grandHeal","greaterHeal","sanctuary","refresh","divineRay","holyLance","ward","manaShield","aegis","protection","safetyBarrier","rejuvenation","vigor","battleCry","enchant","swiftStep","quickness","ironSkin","ignite","wildfire","frostbite","deepFreeze","frostBind","toxin","miasma","venom","drainLife","soulDrain","heavySlow","curse","weakness","shatter","armorBreak","dazzle","shadowBolt","attackUp","speedUp","defenseUp","slow","burn","freeze","defenseDown","poison","attackDown","blind","regen","barrier"
]);

const EFR_SPELL_ICON_FALLBACK={
  ember:"spell_fire",fireball:"spell_fire",inferno:"spell_fire",
  flameBurst:"spell_fire",
  iceShard:"spell_ice",blizzard:"spell_ice",frostLance:"spell_ice",
  aquaJet:"spell_ice",tidalWave:"spell_ice",
  spark:"spell_lightning",thunderStorm:"spell_lightning",
  plasmaBolt:"spell_lightning",thunderBolt:"spell_lightning",
  stoneSpike:"spell_earth",quake:"spell_earth",rockBlast:"spell_earth",
  windCutter:"spell_wind",tempest:"spell_wind",galeBlade:"spell_wind",
  comet:"spell_meteor",starFall:"spell_meteor",voidBolt:"spell_meteor",
  minorHeal:"spell_heal",blessedHeal:"spell_heal",
  grandHeal:"spell_heal",greaterHeal:"spell_heal",
  sanctuary:"spell_heal",refresh:"spell_heal",
  divineRay:"spell_heal",holyLance:"spell_heal",
  ward:"spell_barrier",manaShield:"spell_barrier",aegis:"spell_barrier",
  protection:"spell_barrier",safetyBarrier:"spell_barrier",
  rejuvenation:"spell_regen",vigor:"spell_regen",
  battleCry:"spell_attackUp",enchant:"spell_attackUp",
  swiftStep:"spell_speedUp",quickness:"spell_speedUp",
  ironSkin:"spell_defenseUp",
  ignite:"spell_burn",wildfire:"spell_burn",
  frostbite:"spell_freeze",deepFreeze:"spell_freeze",
  frostBind:"spell_freeze",
  toxin:"spell_poison",miasma:"spell_poison",venom:"spell_poison",
  drainLife:"spell_poison",soulDrain:"spell_poison",
  heavySlow:"spell_slow",
  curse:"spell_attackDown",weakness:"spell_attackDown",
  shatter:"spell_defenseDown",armorBreak:"spell_defenseDown",
  dazzle:"spell_blind",shadowBolt:"spell_blind"
};

const EFR_BEHAVIOR_ICON_ASSETS=new Set([
  "homing","split","boomerang","stop","accelerate","decelerate",
  "speedUp","slowDown","curveRight","curveLeft","sine","reverse",
  "bounce","pierce","trigger","timer","delay","spread","enlarge",
  "heavy","light"
]);

function itemIconKey(item){
  const name=String(
    item?.name ||
    item?.type ||
    ""
  );

  if(item?.kind==="spellPart"&&item?.spellId){
    // 専用アイコン素材（assets/items/svg/icon/spell_<id>.svg）は
    // 全80種ぶん実在する（v4で全スペルに専用アイコンを用意）。
    // フォールバックは将来の追加スペル用の安全網として残す。
    if(EFR_SPELL_ICON_ASSETS.has(item.spellId)){
      return "spell_"+item.spellId;
    }
    return EFR_SPELL_ICON_FALLBACK[item.spellId] || "item";
  }

  if(item?.kind==="relic"){
    return "relic";
  }

  if(item?.kind==="behaviorPart"&&item?.behaviorId){
    // 挙動パーツも専用アイコン（behavior_<id>.svg、全21種）。
    // 魔法（色つき）と一目で区別できる琥珀色の記号で揃える。
    if(EFR_BEHAVIOR_ICON_ASSETS.has(item.behaviorId)){
      return "behavior_"+item.behaviorId;
    }
    return "item";
  }

  const exact={
    "コーヒーの種":"mat_seed_01",
    "サボテンの種":"mat_seed_02",
    "古代の種":"mat_seed_03",
    "茶の種":"mat_seed_04",
    "野菜の種":"mat_seed_05",
    "":"mat_produce_01",
    "キノコ":"mat_produce_02",
    "ココナッツ":"mat_produce_03",
    "ショウガ":"mat_produce_04",
    "シリコンウェハ":"mat_produce_05",
    "スピーカー":"mat_produce_06",
    "スモモ":"mat_produce_07",
    "フェルト":"mat_produce_08",
    "卵":"mat_produce_09",
    "山菜":"mat_produce_10",
    "木の実":"mat_produce_11",
    "海藻":"mat_produce_12",
    "石英":"mat_produce_13",
    "羊毛":"mat_produce_14",
    "貝":"mat_produce_15",
    "魚":"mat_produce_16",
    "みりん":"mat_bottle_01",
    "アセトン":"mat_bottle_02",
    "エタノール":"mat_bottle_03",
    "メープルシロップ":"mat_bottle_04",
    "ラテックス":"mat_bottle_05",
    "切削油":"mat_bottle_06",
    "塩酸":"mat_bottle_07",
    "料理酒":"mat_bottle_08",
    "潤滑油":"mat_bottle_09",
    "牛乳":"mat_bottle_10",
    "硫酸":"mat_bottle_11",
    "過酸化水素":"mat_bottle_12",
    "醤油":"mat_bottle_13",
    "飲料水":"mat_bottle_14",
    "コーンミール":"mat_sack_01",
    "品質肥料":"mat_sack_02",
    "小麦粉":"mat_sack_03",
    "工業用塩":"mat_sack_04",
    "堆肥":"mat_compost_01",
    "成長肥料":"mat_sack_05",
    "砂利":"mat_sack_06",
    "砂鉄":"mat_sack_07",
    "硝石":"mat_sack_08",
    "硫黄":"mat_sack_09",
    "アメジスト":"mat_gem_01",
    "エメラルド":"mat_gem_02",
    "サファイア":"mat_gem_03",
    "ダイヤモンド":"mat_gem_04",
    "プラチナ塊":"mat_gem_05",
    "ルビー":"mat_gem_06",
    "夜光石":"mat_gem_07",
    "琥珀":"mat_gem_08",
    "真珠":"mat_gem_09",
    "翡翠":"mat_gem_10",
    "コバルト鉱石":"mat_ore_01",
    "タングステン鉱石":"mat_ore_02",
    "チタン鉱石":"mat_ore_03",
    "ニッケル鉱石":"mat_ore_04",
    "ボーキサイト":"mat_ore_05",
    "亜鉛鉱石":"mat_ore_06",
    "石材":"mat_ore_07",
    "石灰石":"mat_ore_08",
    "石炭":"mat_ore_09",
    "粘土":"mat_ore_10",
    "金鉱石":"mat_ore_11",
    "鉄鉱石":"mat_ore_12",
    "鉛鉱石":"mat_ore_13",
    "銀鉱石":"mat_ore_14",
    "銅鉱石":"mat_ore_15",
    "錫鉱石":"mat_ore_16",
    "黒曜石":"mat_ore_17",
    "鉛板":"mat_plate_01",
    "銅板":"mat_plate_02",
    "ステンレス鋼":"mat_ingot_01",
    "タングステン鋼材":"mat_ingot_02",
    "チタン合金材":"mat_ingot_03",
    "ニッケル合金材":"mat_ingot_04",
    "バネ鋼材":"mat_ingot_05",
    "プラチナ材":"mat_ingot_06",
    "真鍮材":"mat_ingot_07",
    "金材":"mat_ingot_08",
    "銀材":"mat_ingot_09",
    "鋼材":"mat_ingot_10",
    "錫材":"mat_ingot_11",
    "青銅材":"mat_ingot_12",
    "強化木材":"mat_lumber_01",
    "杉材":"mat_lumber_02",
    "松材":"mat_lumber_03",
    "桐材":"mat_lumber_04",
    "桜材":"mat_lumber_05",
    "樫材":"mat_lumber_06",
    "檜材":"mat_lumber_07",
    "竹材":"mat_lumber_08",
    "籐材":"mat_lumber_09",
    "紫檀材":"mat_lumber_10",
    "集成材":"mat_lumber_11",
    "黒檀材":"mat_lumber_12",
    "コルク":"mat_wood2_01",
    "合板材":"mat_wood2_02",
    "木工部品":"mat_wood2_03",
    "木炭":"mat_wood2_04",
    "木製グリップ":"mat_wood2_05",
    "木製フレーム":"mat_wood2_06",
    "樹皮":"mat_wood2_07",
    "チェーン":"mat_coil_01",
    "ベルト材":"mat_coil_02",
    "ホース":"mat_coil_03",
    "リード線":"mat_coil_04",
    "ロープ":"mat_coil_05",
    "ワイヤー":"mat_coil_06",
    "光ファイバー":"mat_coil_07",
    "補強ストラップ":"mat_coil_08",
    "補強ベルト":"mat_coil_09",
    "麻縄":"mat_coil_10",
    "カーボン繊維":"mat_cloth_01",
    "ケブラー繊維":"mat_cloth_02",
    "デニム布":"mat_cloth_03",
    "ナイロン布":"mat_cloth_04",
    "帆布":"mat_cloth_05",
    "断熱シート":"mat_cloth_06",
    "断熱布":"mat_cloth_07",
    "絹布":"mat_cloth_08",
    "綿布":"mat_cloth_09",
    "複合繊維材":"mat_cloth_10",
    "迷彩布":"mat_cloth_11",
    "防弾布材":"mat_cloth_12",
    "防水シート":"mat_cloth_13",
    "防水布":"mat_cloth_14",
    "麻布":"mat_cloth_15",
    "ワニ革":"mat_hide_01",
    "毛皮":"mat_hide_02",
    "牛革":"mat_hide_03",
    "獣皮":"mat_hide_04",
    "皮革シート":"mat_hide_05",
    "蛇革":"mat_hide_06",
    "豚革":"mat_hide_07",
    "鹿革":"mat_hide_08",
    "GPSモジュール":"mat_chip_01",
    "LEDランプ":"mat_chip_02",
    "アンテナ":"mat_chip_03",
    "カメラモジュール":"mat_chip_04",
    "コンデンサ":"mat_chip_05",
    "ジャイロセンサー":"mat_chip_06",
    "スイッチ":"mat_chip_07",
    "ソケット":"mat_chip_08",
    "ダイオード":"mat_chip_09",
    "ネオジム磁石":"mat_chip_10",
    "マイクロフォン":"mat_chip_11",
    "リレー":"mat_chip_12",
    "抵抗器":"mat_chip_13",
    "磁石":"mat_chip_14",
    "通信モジュール":"mat_chip_15",
    "制御基板":"mat_board_01",
    "基板材":"mat_board_02",
    "サーボモーター":"mat_unit_01",
    "サーボユニット":"mat_unit_02",
    "ディスプレイ":"mat_unit_03",
    "映像ユニット":"mat_unit_04",
    "演算ユニット":"mat_unit_05",
    "照明ユニット":"mat_unit_06",
    "統合センサー":"mat_unit_07",
    "記録ユニット":"mat_unit_08",
    "通信ユニット":"mat_unit_09",
    "金属ケース":"mat_unit_10",
    "金属フレーム":"mat_unit_11",
    "金属メッシュ":"mat_unit_12",
    "電源ユニット":"mat_unit_13",
    "音響ユニット":"mat_unit_14",
    "だし素材":"mat_smalljar_01",
    "グリース":"mat_smalljar_02",
    "シリコーン":"mat_smalljar_03",
    "ワックス":"mat_smalljar_04",
    "乾燥剤":"mat_smalljar_05",
    "冷却ジェル":"mat_smalljar_06",
    "冷媒":"mat_smalljar_07",
    "味噌":"mat_smalljar_08",
    "導電ペースト":"mat_smalljar_09",
    "干し椎茸":"mat_smalljar_10",
    "染料":"mat_smalljar_11",
    "活性炭":"mat_smalljar_12",
    "潤滑剤":"mat_smalljar_13",
    "特殊接着剤":"mat_smalljar_14",
    "硬化剤":"mat_smalljar_15",
    "絶縁コーティング":"mat_smalljar_16",
    "胡椒":"mat_smalljar_17",
    "触媒":"mat_smalljar_18",
    "調味塩":"mat_smalljar_19",
    "酵母":"mat_smalljar_20",
    "防錆コーティング":"mat_smalljar_21",
    "防錆剤":"mat_smalljar_22",
    "顔料":"mat_smalljar_23",
    "香辛料":"mat_smalljar_24",
    "ゴム手袋":"mat_medical_01",
    "ビタミン原末":"mat_medical_02",
    "保存液":"mat_medical_03",
    "包帯":"mat_medical_04",
    "培養キット":"mat_medical_05",
    "培養液":"mat_medical_06",
    "応急処置素材":"mat_medical_07",
    "注射針":"mat_medical_08",
    "消毒液":"mat_medical_09",
    "滅菌パック":"mat_medical_10",
    "縫合セット":"mat_medical_11",
    "縫合糸":"mat_medical_12",
    "輸液セット":"mat_medical_13",
    "輸液チューブ":"mat_medical_14",
    "酸素マスク":"mat_medical_15",
    "防護スーツ素材":"mat_medical_16",
    "防護フィルタ":"mat_medical_17",
    "血清":"mat_vial_01",
    "水晶":"mat_crystal_01",
    "ガスケット":"mat_smallpart_01",
    "キャスター":"mat_smallpart_02",
    "パッキン":"mat_smallpart_03",
    "ヒンジ":"mat_smallpart_04",
    "フィルター":"mat_smallpart_05",
    "リベット":"mat_smallpart_06",
    "収納ポーチ":"mat_smallpart_07",
    "取っ手":"mat_smallpart_08",
    "圧力計":"mat_smallpart_09",
    "空圧バルブ":"mat_smallpart_10",
    "釘":"mat_smallpart_11",
    "鋲":"mat_smallpart_12",
    "滑車":"mat_gear_01",
    "油圧シリンダー":"mat_pipe_01",
    "装甲板":"mat_plateH_01","ソーラーパネル":"solarPanel","長尺フレーム":"longFrame",
    "爆薬素材":"mat_box_01",
    "硬化樹脂材":"mat_box_02",
    "設計図：矢":"bp_001",
    "設計図：バット":"bp_002",
    "設計図：ハンマー":"bp_003",
    "設計図：手斧":"bp_004",
    "設計図：マチェット":"bp_005",
    "設計図：ロングソード":"bp_006",
    "設計図：槍":"bp_007",
    "設計図：トンファー":"bp_008",
    "設計図：戦斧":"bp_009",
    "設計図：モーニングスター":"bp_010",
    "設計図：大剣":"bp_011",
    "設計図：薙刀":"bp_012",
    "設計図：ハンドガン":"bp_013",
    "設計図：SMG":"bp_014",
    "設計図：ショットガン":"bp_015",
    "設計図：アサルトライフル":"bp_016",
    "設計図：マークスマンライフル":"bp_017",
    "設計図：スナイパーライフル":"bp_018",
    "設計図：ボルトアクション":"bp_019",
    "設計図：狩猟弓":"bp_020",
    "設計図：コンポジットボウ":"bp_021",
    "設計図：破片手榴弾":"bp_022",
    "設計図：ガードシールド":"bp_023",
    "設計図：簡易バリケード":"bp_024",
    "設計図：簡易トラップ":"bp_025",
    "設計図：煙幕弾":"bp_026",
    "設計図：デコイ弾":"bp_027",
    "設計図：クロスボウ":"bp_028",
    "設計図：戦術ヘルメット":"bp_029",
    "設計図：ランタン":"bp_030",
    "設計図：ヘッドライト":"bp_031",
    "設計図：夜視ゴーグル":"bp_032",
    "設計図：戦闘アーマー":"bp_033",
    "設計図：化学防護スーツ":"bp_034",
    "設計図：戦術ブーツ":"bp_035",
    "設計図：9mm弾":"bp_036",
    "設計図：12ゲージ弾":"bp_037",
    "設計図：5.56mm弾":"bp_038",
    "設計図：7.62mm弾":"bp_039",
    "設計図：医療キット":"bp_040",
    "設計図：高性能医療キット":"bp_041",
    "設計図：戦闘用メディキット":"bp_042",
    "設計図：完全回復剤":"bp_043",
    "設計図：再生薬":"bp_044",
    "設計図：興奮剤":"bp_045",
    "設計図：魔力回復薬":"bp_046",
    "設計図：高濃度魔力薬":"bp_047",
    "設計図：精製魔力エリクサー":"bp_048",
    "設計図：超濃縮魔力剤":"bp_049",
    "設計図：簡易ヘルメット":"bp_050",
    "設計図：防護ヘルメット":"bp_051",
    "設計図：軽量アーマー":"bp_052",
    "設計図：防護ベスト":"bp_053",
    "設計図：小型バックパック":"bp_054",
    "設計図：タクティカルバックパック":"bp_055",
    "設計図：大型バックパック":"bp_056",
    "設計図：修理キット・改":"bp_057",
    "設計図：炎の杖":"bp_058",
    "設計図：氷の杖":"bp_059",
    "設計図：雷の杖":"bp_060",
    "設計図：木刀":"bp_061",
    "設計図：竹刀":"bp_062",
    "設計図：警棒":"bp_063",
    "設計図：包丁":"bp_064",
    "設計図：肉切り包丁":"bp_065",
    "設計図：鉈":"bp_066",
    "設計図：剪定鋏":"bp_067",
    "設計図：バール":"bp_068",
    "設計図：金槌":"bp_069",
    "設計図：鎌":"bp_070",
    "設計図：草刈り鎌":"bp_071",
    "設計図：サバイバルナイフ":"bp_072",
    "設計図：ボウイナイフ":"bp_073",
    "設計図：タントー":"bp_074",
    "設計図：ダガー":"bp_075",
    "設計図：ククリ":"bp_076",
    "設計図：脇差":"bp_077",
    "設計図：竹槍":"bp_078",
    "設計図：打刀":"bp_079",
    "設計図：日本刀":"bp_080",
    "設計図：軍刀":"bp_081",
    "設計図：居合刀":"bp_082",
    "設計図：太刀":"bp_083",
    "設計図：レイピア":"bp_084",
    "設計図：エストック":"bp_085",
    "設計図：三叉槍":"bp_086",
    "設計図：ハルバード":"bp_087",
    "設計図：グレイブ":"bp_088",
    "設計図：ウォークラブ":"bp_089",
    "設計図：パルチザン":"bp_090",
    "設計図：野太刀":"bp_091",
    "設計図：斬馬刀":"bp_092",
    "設計図：クレイモア":"bp_093",
    "設計図：ツヴァイヘンダー":"bp_094",
    "設計図：スパイククラブ":"bp_095",
    "設計図：フレイル":"bp_096",
    "設計図：戦鎚":"bp_097",
    "設計図：両手戦鎚":"bp_098",
    "設計図：大金槌":"bp_099",
    "設計図：チェーンソー":"bp_100",
    "設計図：Glock 26":"bp_101",
    "設計図：M1911":"bp_102",
    "設計図：デザートイーグル":"bp_103",
    "設計図：コルト・パイソン":"bp_104",
    "設計図：CZ 75":"bp_105",
    "設計図：Glock 18":"bp_106",
    "設計図：MAC-10":"bp_107",
    "設計図：トンプソン":"bp_108",
    "設計図：UMP45":"bp_109",
    "設計図：MP5SD":"bp_110",
    "設計図：MP5":"bp_111",
    "設計図：ベクター":"bp_112",
    "設計図：モスバーグ 500":"bp_113",
    "設計図：M870":"bp_114",
    "設計図：Saiga-12":"bp_115",
    "設計図：AA-12":"bp_116",
    "設計図：ベネリ M4":"bp_117",
    "設計図：SPAS-12":"bp_118",
    "設計図：AKS-74U":"bp_119",
    "設計図：AK-47":"bp_120",
    "設計図：SCAR-H":"bp_121",
    "設計図：HK416":"bp_122",
    "設計図：AS Val":"bp_123",
    "設計図：M16":"bp_124",
    "設計図：M4A1":"bp_125",
    "設計図：SR-25":"bp_126",
    "設計図：M14":"bp_127",
    "設計図：Mk 14 EBR":"bp_128",
    "設計図：PSG-1":"bp_129",
    "設計図：SVD":"bp_130",
    "設計図：M24":"bp_131",
    "設計図：VSS":"bp_132",
    "設計図：AWP":"bp_133",
    "設計図：M200":"bp_134",
    "設計図：バレットM82":"bp_135",
    "設計図：M700":"bp_136",
    "設計図：ウィンチェスター M70":"bp_137",
    "設計図：Kar98k":"bp_138",
    "設計図：モシン・ナガン":"bp_139",
    "設計図：M40":"bp_140",
    "設計図：作業用ヘルメット":"bp_141",
    "設計図：防塵マスク":"bp_142",
    "設計図：登山ヘルメット":"bp_143",
    "設計図：狩猟帽":"bp_144",
    "設計図：バイザーキャップ":"bp_145",
    "設計図：医療用キャップ":"bp_146",
    "設計図：防寒フード":"bp_147",
    "設計図：革の頭巾":"bp_148",
    "設計図：タクティカルゴーグル":"bp_149",
    "設計図：防音ヘッドセット":"bp_150",
    "設計図：溶接マスク":"bp_151",
    "設計図：消防ヘルメット":"bp_152",
    "設計図：警備ヘルメット":"bp_153",
    "設計図：鎖頭巾":"bp_154",
    "設計図：防弾ヘルメット":"bp_155",
    "設計図：鉄兜":"bp_156",
    "設計図：フルフェイスヘルメット":"bp_157",
    "設計図：重装ヘルメット":"bp_158",
    "設計図：アサルトヘルメット":"bp_159",
    "設計図：作業着":"bp_160",
    "設計図：医療用白衣":"bp_161",
    "設計図：革ジャケット":"bp_162",
    "設計図：防寒コート":"bp_163",
    "設計図：狩猟ベスト":"bp_164",
    "設計図：ライダースジャケット":"bp_165",
    "設計図：消防服":"bp_166",
    "設計図：チェーンメイル":"bp_167",
    "設計図：防刃ベスト":"bp_168",
    "設計図：防弾チョッキ":"bp_169",
    "設計図：プレートキャリア":"bp_170",
    "設計図：迷彩アーマー":"bp_171",
    "設計図：ケブラーベスト":"bp_172",
    "設計図：カーボンアーマー":"bp_173",
    "設計図：爆発物処理スーツ":"bp_174",
    "設計図：工兵アーマー":"bp_175",
    "設計図：重装アーマー":"bp_176",
    "設計図：セラミックアーマー":"bp_177",
    "設計図：突撃アーマー":"bp_178",
    "設計図：チタンアーマー":"bp_179",
    "設計図：作業ズボン":"bp_180",
    "設計図：登山パンツ":"bp_181",
    "設計図：革のレギンス":"bp_182",
    "設計図：防寒ズボン":"bp_183",
    "設計図：狩猟ズボン":"bp_184",
    "設計図：膝当てセット":"bp_185",
    "設計図：ライダースパンツ":"bp_186",
    "設計図：消防ズボン":"bp_187",
    "設計図：タクティカルパンツ":"bp_188",
    "設計図：チェーンレギンス":"bp_189",
    "設計図：防刃レギンス":"bp_190",
    "設計図：ケブラーレギンス":"bp_191",
    "設計図：迷彩レギンス":"bp_192",
    "設計図：プレートレギンス":"bp_193",
    "設計図：防弾レギンス":"bp_194",
    "設計図：カーボンレギンス":"bp_195",
    "設計図：工兵レギンス":"bp_196",
    "設計図：重装レギンス":"bp_197",
    "設計図：セラミックレギンス":"bp_198",
    "設計図：チタンレギンス":"bp_199",
    "設計図：ウエストポーチ":"bp_200",
    "設計図：折りたたみバッグ":"bp_201",
    "設計図：ショルダーバッグ":"bp_202",
    "設計図：トートバッグ":"bp_203",
    "設計図：デイパック":"bp_204",
    "設計図：レザーバッグ":"bp_205",
    "設計図：スカウトパック":"bp_206",
    "設計図：ボストンバッグ":"bp_207",
    "設計図：キャンバスリュック":"bp_208",
    "設計図：医療リュック":"bp_209",
    "設計図：ハイキングリュック":"bp_210",
    "設計図：工事用バッグ":"bp_211",
    "設計図：パトロールパック":"bp_212",
    "設計図：防水ドライバッグ":"bp_213",
    "設計図：登山リュック":"bp_214",
    "設計図：軍用リュック":"bp_215",
    "設計図：フレームリュック":"bp_216",
    "設計図：サバイバルパック":"bp_217",
    "設計図：遠征リュック":"bp_218",
    "設計図：エクスペディションパック":"bp_219",
    "設計図：タイタンパック":"bp_220",
    "設計図：9mm弾 Lv.2":"bp_221",
    "設計図：9mm弾 Lv.3":"bp_222",
    "設計図：9mm弾 Lv.4":"bp_223",
    "設計図：9mm弾 Lv.5":"bp_224",
    "設計図：12ゲージ弾 Lv.2":"bp_225",
    "設計図：12ゲージ弾 Lv.3":"bp_226",
    "設計図：12ゲージ弾 Lv.4":"bp_227",
    "設計図：12ゲージ弾 Lv.5":"bp_228",
    "設計図：5.56mm弾 Lv.2":"bp_229",
    "設計図：5.56mm弾 Lv.3":"bp_230",
    "設計図：5.56mm弾 Lv.4":"bp_231",
    "設計図：5.56mm弾 Lv.5":"bp_232",
    "設計図：7.62mm弾 Lv.2":"bp_233",
    "設計図：7.62mm弾 Lv.3":"bp_234",
    "設計図：7.62mm弾 Lv.4":"bp_235",
    "設計図：7.62mm弾 Lv.5":"bp_236",
    "設計図：矢 Lv.2":"bp_237",
    "設計図：矢 Lv.3":"bp_238",
    "設計図：矢 Lv.4":"bp_239",
    "設計図：矢 Lv.5":"bp_240",
    "9mm":"ammo_9mm",
    "9mm弾":"ammo_9mm_b",
    "9mm Lv.2":"ammo_9mm_lv2",
    "9mm Lv.3":"ammo_9mm_lv3",
    "9mm Lv.4":"ammo_9mm_lv4",
    "9mm Lv.5":"ammo_9mm_lv5",
    "12ゲージ Lv.2":"ammo_12g_lv2",
    "12ゲージ Lv.3":"ammo_12g_lv3",
    "12ゲージ Lv.4":"ammo_12g_lv4",
    "12ゲージ Lv.5":"ammo_12g_lv5",
    "5.56mm Lv.2":"ammo_556_lv2",
    "5.56mm Lv.3":"ammo_556_lv3",
    "5.56mm Lv.4":"ammo_556_lv4",
    "5.56mm Lv.5":"ammo_556_lv5",
    "7.62mm Lv.2":"ammo_762_lv2",
    "7.62mm Lv.3":"ammo_762_lv3",
    "7.62mm Lv.4":"ammo_762_lv4",
    "7.62mm Lv.5":"ammo_762_lv5",
    "矢 Lv.2":"ammo_arrow_lv2",
    "矢 Lv.3":"ammo_arrow_lv3",
    "矢 Lv.4":"ammo_arrow_lv4",
    "矢 Lv.5":"ammo_arrow_lv5",
    "タクティカルバックパック":"pack_tactical",
    "レザーバッグ":"pack_leather",
    "スカウトパック":"pack_scout",
    "ボストンバッグ":"pack_boston",
    "キャンバスリュック":"pack_canvas",
    "医療リュック":"pack_medical",
    "ハイキングリュック":"pack_hiking",
    "工事用バッグ":"pack_work",
    "パトロールパック":"pack_patrol",
    "防水ドライバッグ":"pack_dry",
    "回復薬":"potion_heal",
    "魔力回復薬":"potion_mana",
    "大魔力回復薬":"potion_mana_big",
    "医療キット":"kit_medical",
    "携帯食糧":"ration",
    "携帯飲料水":"water_bottle",
    "軍用鍵":"key_military",
    "研究施設鍵":"key_lab",
    "工場鍵":"key_factory",
    "倉庫鍵":"key_warehouse",
    "保安区画鍵":"key_security",
    "特殊区画鍵":"key_special",
    "精密バレル":"part_barrel",
    "安定ストック":"part_stock",
    "グリップ":"part_grip",
    "拡張マガジン":"part_magazine",
    "制退器":"part_muzzle",
    "サプレッサー":"part_suppressor",
    "ランタン":"lantern",
    "ヘッドライト":"headlamp",
    "修理キット・改":"repair_kit_plus",
    "部品":"parts_generic",
    "ナイフ":"knife",
    "ショートソード":"shortsword",
    "ロングソード":"longsword",
    "鉄パイプ":"pipe",
    "棍棒":"club",
    "斧":"axeLarge",
    "バット":"bat",
    "ハンマー":"hammer",
    "手斧":"axe",
    "マチェット":"machete",
    "槍":"spear",
    "トンファー":"tonfa",
    "戦斧":"battleaxe",
    "モーニングスター":"morningstar",
    "大剣":"greatsword",
    "薙刀":"naginata",

    "ハンドガン":"pistol",
    "SMG":"smg",
    "ショットガン":"shotgun",
    "アサルトライフル":"rifle",
    "マークスマンライフル":"marksman",
    "スナイパーライフル":"sniper",
    "ボルトアクション":"bolt",

    "狩猟弓":"bow",
    "コンポジットボウ":"compoundBow",
    "クロスボウ":"crossbow",
    "ヘビークロスボウ":"crossbow",
    "破片手榴弾":"grenade",
    "煙幕弾":"smokeGrenade",
    "火炎瓶":"molotov",
    "毒瓶":"poisonBottle",
    "油瓶":"oilBottle",
    "閃光弾":"flashbang",
    "デコイ弾":"decoy",
    "簡易トラップ":"trap",
    "簡易バリケード":"barricade",
    "ガードシールド":"shield",
    "魔法の杖":"staff",
    "炎の杖":"staffFire",
    "氷の杖":"staffIce",
    "雷の杖":"staffLightning",

    "簡易ヘルメット":"helmetLight",
    "軽量ヘルメット":"helmet",
    "防護ヘルメット":"helmetArmor",
    "戦術ヘルメット":"helmetTactical",
    "防護マスク":"gasMask",

    "軽量アーマー":"armorLight",
    "防護ベスト":"vest",
    "戦闘アーマー":"armorHeavy",

    "軽量ブーツ":"bootsLight",
    "防護ブーツ":"boots",
    "戦術ブーツ":"bootsTactical",

    "小型バックパック":"packSmall",
    "タクティカルバックパック":"pack_tactical",
    "大型バックパック":"packLarge",

    "小麦":"crop_wheat",
    "小麦の種":"seed_wheat",
    "ニンジンの種":"seed_carrot",
    "ジャガイモの種":"seed_potato",
    "トマトの種":"seed_tomato",
    "トウモロコシの種":"seed_corn",
    "イチゴ":"crop_strawberry",
    "イチゴの種":"seed_strawberry",
    "キャベツ":"crop_cabbage",
    "キャベツの種":"seed_cabbage",
    "メロン":"crop_melon",
    "メロンの種":"seed_melon",
    "ブルーベリー":"crop_blueberry",
    "ブルーベリーの種":"seed_blueberry",
    "カボチャ":"crop_pumpkin",
    "カボチャの種":"seed_pumpkin",
    "ナス":"crop_eggplant",
    "ナスの種":"seed_eggplant",
    "クランベリー":"crop_cranberry",
    "クランベリーの種":"seed_cranberry",
    "ブルージャズの種":"seed_bluejazz",
    "カリフラワーの種":"seed_cauliflower",
    "コーヒー豆の種":"seed_coffee",
    "ニンニクの種":"seed_garlic",
    "サヤエンドウの種":"seed_peas",
    "ケールの種":"seed_kale",
    "パースニップの種":"seed_parsnip",
    "ルバーブの種":"seed_rhubarb",
    "チューリップの種":"seed_tulip",
    "玄米の種":"seed_genmai",
    "ホップの種":"seed_hop",
    "トウガラシの種":"seed_chili",
    "ポピーの種":"seed_poppy",
    "ラディッシュの種":"seed_radish",
    "赤キャベツの種":"seed_redcabbage",
    "スターフルーツの種":"seed_starfruit",
    "サマースパングルの種":"seed_spangle",
    "サマースクワッシュの種":"seed_squash",
    "ヒマワリの種":"seed_sunflower",
    "アマランサスの種":"seed_amaranth",
    "アーティチョークの種":"seed_artichoke",
    "ビーツの種":"seed_beet",
    "チンゲンサイの種":"seed_bokchoy",
    "ブロッコリーの種":"seed_broccoli",
    "フェアリーローズの種":"seed_fairyrose",
    "ブドウの種":"seed_grape",
    "サツマイモの種":"seed_sweetpotato",
    "パウダーメロンの種":"seed_powdermelon",
    "古代のフルーツの種":"seed_ancientfruit",
    "サボテンフルーツの種":"seed_cactusfruit",
    "パイナップルの種":"seed_pineapple",
    "スイートジェムベリーの種":"seed_gemberry",
    "タロイモの根の種":"seed_taro",
    "茶葉の種":"seed_tea",
    "大根の種":"seed_daikon",
    "白菜の種":"seed_hakusai",
    "ほうれん草の種":"seed_spinach",
    "ネギの種":"seed_negi",
    "サクランボ":"fruit_cherry",
    "サクランボの苗木":"sap_cherry",
    "オレンジ":"fruit_orange",
    "オレンジの苗木":"sap_orange",
    "モモ":"fruit_peach",
    "モモの苗木":"sap_peach",
    "リンゴ":"fruit_apple",
    "リンゴの苗木":"sap_apple",
    "ザクロ":"fruit_pomegranate",
    "ザクロの苗木":"sap_pomegranate",
    "アプリコット":"fruit_apricot",
    "アプリコットの苗木":"sap_apricot",
    "バナナ":"fruit_banana",
    "バナナの苗木":"sap_banana",
    "マンゴー":"fruit_mango",
    "マンゴーの苗木":"sap_mango",
    "レモン":"fruit_lemon",
    "レモンの苗木":"sap_lemon",
    "パン":"dish_bread",
    "コーンブレッド":"dish_cornbread",
    "ニンジン":"crop_carrot",
    "ジャガイモ":"crop_potato",
    "トマト":"crop_tomato",
    "トウモロコシ":"crop_corn",
    "焼きニンジン":"dish_bakedcarrot",
    "焼きジャガイモ":"dish_bakedpotato",
    "小麦粥":"dish_wheatporridge",
    "野菜スープ":"dish_vegsoup",
    "トマトスープ":"dish_tomatosoup",
    "目玉焼き":"dish_friedegg",
    "オムレツ":"dish_omelette",
    "サラダ":"dish_salad",
    "カリフラワーのチーズ焼き":"dish_caulicheese",
    "焼き魚":"dish_grilledfish",
    "パースニップのスープ":"dish_parsnipsoup",
    "野菜のシチュー":"dish_vegstew2",
    "朝食セット":"dish_breakfast",
    "イカフライ":"dish_squidrings",
    "おかしなパン":"dish_strangebun",
    "ラッキーランチ":"dish_luckylunch",
    "キノコいため":"dish_mushroomstir",
    "ピザ":"dish_pizza",
    "マメのシチュー":"dish_beanstew",
    "サツマイモのミツがけ":"dish_sweetglaze",
    "コイのびっくり揚げ":"dish_carpfry",
    "ハッシュドポテト":"dish_hashpotato",
    "パンケーキ":"dish_pancakes",
    "サーモンディナー":"dish_salmon",
    "フィッシュタコス":"dish_fishtacos",
    "バスのサクサク揚げ":"dish_bassfry",
    "揚げトウガラシ":"dish_friedchili",
    "トムカーガイ":"dish_tomkhagai",
    "マスのスープ":"dish_troutsoup",
    "チョコレートケーキ":"dish_chococake",
    "ピンクのケーキ":"dish_pinkcake",
    "ルバーブのパイ":"dish_rhubarbpie",
    "クッキー":"dish_cookie",
    "スパゲッティ":"dish_spaghetti",
    "ウナギフライ":"dish_eelfry",
    "ピリ辛ウナギ":"dish_spicyeel",
    "刺し身":"dish_sashimi",
    "巻きずし":"dish_makizushi",
    "トルティーヤ":"dish_tortilla",
    "レッドサラダ":"dish_redsalad",
    "ナスのチーズ焼き":"dish_eggplantcheese",
    "ライスプディング":"dish_ricepudding",
    "アイスクリーム":"dish_icecream",
    "ブルーベリータルト":"dish_blueberrytart",
    "秋のめぐみ":"dish_autumnbounty",
    "カボチャのスープ":"dish_pumpkinsoup",
    "パワフルいため":"dish_powerstir",
    "クランベリーソース":"dish_cranberrysauce",
    "肉づめ":"dish_stuffedmeat",
    "牧場主のランチ":"dish_rancherlunch",
    "サバイバルバーガー":"dish_survivalburger",
    "おさかな定食":"dish_fishset",
    "マインキャンディ":"dish_minecandy",
    "根菜盛り":"dish_rootplatter",
    "トリプルショットエスプレッソ":"dish_espresso",
    "海の泡プリン":"dish_seafoampudding",
    "藻のスープ":"dish_algaesoup",
    "澄んだスープ":"dish_clearsoup",
    "プラムプディング":"dish_plumpudding",
    "アーティチョークディップ":"dish_artichokedip",
    "野菜いため":"dish_vegstir",
    "焼きヘーゼルナッツ":"dish_hazelnuts",
    "パンプキンパイ":"dish_pumpkinpie",
    "ラディッシュサラダ":"dish_radishsalad",
    "フルーツサラダ":"dish_fruitsalad",
    "ブラックベリーパイ":"dish_blackberrypie",
    "クランベリーキャンディ":"dish_cranberrycandy",
    "ブルスケッタ":"dish_bruschetta",
    "コールスロー":"dish_coleslaw",
    "フィドルヘッドのリゾット":"dish_fiddleheadrisotto",
    "ポピーシードマフィン":"dish_poppymuffin",
    "クラムチャウダー":"dish_clamchowder",
    "魚のシチュー":"dish_fishstew",
    "エスカルゴ":"dish_escargot",
    "ロブスターのビスク":"dish_lobsterbisque",
    "メープルバー":"dish_maplebar",
    "クラブケーキ":"dish_crabcake",
    "エビのカクテル":"dish_shrimpcocktail",
    "ジンジャーエール":"dish_gingerale",
    "バナナプリン":"dish_bananapudding",
    "マンゴーライス":"dish_mangorice",
    "ポイ":"dish_poi",
    "トロピカルカレー":"dish_tropicalcurry",
    "イカスミのラビオリ":"dish_squidinkravioli",
    "コケのスープ":"dish_mosssoup",
    "ブルージャズ":"crop_bluejazz",
    "カリフラワー":"crop_cauliflower",
    "コーヒー豆":"crop_coffee",
    "ニンニク":"crop_garlic",
    "サヤエンドウ":"crop_peas",
    "ケール":"crop_kale",
    "パースニップ":"crop_parsnip",
    "ルバーブ":"crop_rhubarb",
    "チューリップ":"crop_tulip",
    "玄米":"crop_genmai",
    "ホップ":"crop_hop",
    "トウガラシ":"crop_chili",
    "ポピー":"crop_poppy",
    "ラディッシュ":"crop_radish",
    "赤キャベツ":"crop_redcabbage",
    "スターフルーツ":"crop_starfruit",
    "サマースパングル":"crop_spangle",
    "サマースクワッシュ":"crop_squash",
    "ヒマワリ":"crop_sunflower",
    "アマランサス":"crop_amaranth",
    "アーティチョーク":"crop_artichoke",
    "ビーツ":"crop_beet",
    "チンゲンサイ":"crop_bokchoy",
    "ブロッコリー":"crop_broccoli",
    "フェアリーローズ":"crop_fairyrose",
    "ブドウ":"crop_grape",
    "サツマイモ":"crop_sweetpotato",
    "パウダーメロン":"crop_powdermelon",
    "古代のフルーツ":"crop_ancientfruit",
    "サボテンフルーツ":"crop_cactusfruit",
    "パイナップル":"crop_pineapple",
    "スイートジェムベリー":"crop_gemberry",
    "タロイモの根":"crop_taro",
    "茶葉":"crop_tea",
    "大根":"crop_daikon",
    "白菜":"crop_hakusai",
    "ほうれん草":"crop_spinach",
    "ネギ":"crop_negi",
    "卵":"mat_produce_09",
    "牛乳":"mat_bottle_10",
    "チーズ":"dish_cheese",
    "マヨネーズ":"dish_mayo",
    "砂糖":"dish_sugar",
    "油":"dish_oil",
    "酢":"dish_vinegar",
    "メープルシロップ":"mat_bottle_04",
    "ショウガ":"mat_produce_04",
    "ココナッツ":"mat_produce_03",
    "魚":"mat_produce_16",
    "貝":"mat_produce_15",
    "キノコ":"mat_produce_02",
    "山菜":"mat_produce_10",
    "海藻":"mat_produce_12",
    "木の実":"mat_produce_11",
    "スモモ":"mat_produce_07",
    "コーンポタージュ":"dish_cornpotage",
    "野菜たっぷりシチュー":"dish_vegstew",
    "特製サバイバル定食":"dish_survivalset",
    "飲料水":"mat_bottle_14",

    "応急包帯":"bandage",
    "止血帯":"bandage",
    "副木":"wood",
    "医療キット":"kit_medical",
    "高性能医療キット":"medkitPro",
    "戦闘用メディキット":"combatMedkit",
    "完全回復剤":"fullHeal",
    "再生薬":"regenPotion",
    "興奮剤":"stimulant",
    "夜視の薬":"potionNight",
    "耐毒の薬":"potionWard",
    "軽身の薬":"potionLight",
    "化学防護スーツ":"hazmatSuit",

    "微量魔力薬":"manaSmall",
    "魔力回復薬":"potion_mana",
    "高濃度魔力薬":"manaStrong",
    "精製魔力エリクサー":"elixir",
    "超濃縮魔力剤":"manaUltra",

    "9mm弾":"ammo_9mm_b",
    "9mm":"ammo_9mm",
    "12ゲージ弾":"ammoShotgun",
    "12ゲージ":"ammoShotgun",
    "5.56mm弾":"ammo556",
    "5.56mm":"ammo556",
    "7.62mm弾":"ammo762",
    "7.62mm":"ammo762",
    "矢":"arrow",

    "鉄くず":"scrap",
    "木材":"wood",
    "木の苗":"sapling",
    "布":"cloth",
    "革":"leather",
    "ボルト":"boltMaterial",
    "ネジ":"screw",
    "電子部品":"electronics",
    "バッテリー":"battery",
    "ケーブル":"cable",
    "ガラス":"glass",
    "プラスチック":"plastic",
    "医療素材":"medicalMaterial",
    "火薬":"powder",
    "接着剤":"adhesive",
    "高品質金属":"metalHigh",

    "銅線":"copper",
    "アルミ片":"aluminum",
    "変異核":"mutantCore",
    "毒性核":"toxicCore",
    "エネルギー核":"energyCore",
    "ゴム片":"rubber",
    "金属板":"metalPlate",
    "金属パイプ":"metalPipe",
    "歯車":"gear",
    "スプリング":"spring",
    "軸受":"bearing",
    "モーター":"motor",
    "精密部品":"precision",
    "センサー":"sensor",
    "光学部品":"optic",
    "マイクロチップ":"chip",
    "半導体":"semiconductor",
    "トランジスタ":"transistor",
    "ヒューズ":"fuse",
    "電池セル":"cell",
    "絶縁材":"insulator",
    "コネクタ":"connector",
    "レンズ":"lens",
    "研磨材":"polish",
    "化学薬品":"chemical",
    "試薬":"reagent",
    "サンプル容器":"sample",
    "滅菌ガーゼ":"gauze",
    "医療テープ":"medicalTape",
    "樹脂":"resin",
    "繊維":"fiber",
    "強化布":"reinforcedCloth",
    "合成皮革":"syntheticLeather",
    "木材接着剤":"woodGlue",
    "工具鋼":"toolSteel",

    "加工金属":"processedMetal",
    "回路基板":"circuit",
    "医療キット素材":"medicalKitMaterial",
    "絶縁配線":"insulatedWire",
    "金属部品":"metalPart",
    "精密機械部品":"machinePart",
    "駆動ユニット":"driveUnit",
    "電子制御部品":"controlPart",
    "センサーユニット":"sensorUnit",
    "光学ユニット":"opticUnit",
    "高性能電池":"batteryPro",
    "化学試薬セット":"reagentSet",
    "医療繊維素材":"medicalFiber",
    "合成補強材":"syntheticReinforce",
    "強化素材":"reinforcedMaterial",

    "修理キット・改":"repair_kit_plus",
    "貴重品":"valuable",
    "懐中時計":"watch",
    "宝石":"gem",
    "金塊":"goldBar","紋章板":"plateCrest","金箔パネル":"plateGold","大型記録板":"plateRecord","記念碑オブジェクト":"monument",
    "極秘文書":"secretDoc",
    // ===== 装備アイコン（自動生成: tools/apply_rename_icons.mjs） =====
    "木刀":"katana",
    "竹刀":"katana",
    "警棒":"tonfa",
    "包丁":"knife",
    "肉切り包丁":"knife",
    "鉈":"machete",
    "剪定鋏":"shears",
    "バール":"crowbar",
    "金槌":"hammer",
    "鎌":"sickle",
    "スコップ":"shovel",
    "草刈り鎌":"sickle",
    "サバイバルナイフ":"knife",
    "ボウイナイフ":"knife",
    "タントー":"knife",
    "ダガー":"knife",
    "ククリ":"machete",
    "脇差":"katana",
    "竹槍":"spear",
    "打刀":"katana",
    "日本刀":"katana",
    "軍刀":"katana",
    "居合刀":"katana",
    "太刀":"katana",
    "レイピア":"shortsword",
    "エストック":"shortsword",
    "三叉槍":"spear",
    "ハルバード":"halberd",
    "グレイブ":"halberd",
    "ウォークラブ":"club",
    "パルチザン":"halberd",
    "野太刀":"katana",
    "斬馬刀":"katana",
    "クレイモア":"greatsword",
    "ツヴァイヘンダー":"greatsword",
    "スパイククラブ":"club",
    "フレイル":"flail",
    "戦鎚":"warhammer",
    "両手戦鎚":"warhammer",
    "大金槌":"hammer",
    "チェーンソー":"chainsaw",
    "Glock 26":"pistol",
    "M1911":"pistol",
    "デザートイーグル":"pistol",
    "コルト・パイソン":"pistol",
    "CZ 75":"pistol",
    "Glock 18":"pistol",
    "FNX-45":"pistol",
    "MAC-10":"smg",
    "トンプソン":"smg",
    "UMP45":"smg",
    "MP5SD":"smg",
    "MP5":"smg",
    "ベクター":"smg",
    "KRISS Vector.45":"smg",
    "モスバーグ 500":"shotgun",
    "M870":"shotgun",
    "Saiga-12":"shotgun",
    "AA-12":"shotgun",
    "ベネリ M4":"shotgun",
    "SPAS-12":"shotgun",
    "ベネリ M3 スラッグ":"shotgun",
    "M870 バックショット":"shotgun",
    "AKS-74U":"rifle",
    "AK-47":"rifle",
    "SCAR-H":"rifle",
    "HK416":"rifle",
    "AS Val":"rifle",
    "M16":"rifle",
    "M4A1":"rifle",
    "AR-10":"marksman",
    "SR-25":"marksman",
    "M14":"marksman",
    "Mk 14 EBR":"marksman",
    "PSG-1":"marksman",
    "SVD":"marksman",
    "M24":"sniper",
    "VSS":"sniper",
    "AWP":"sniper",
    "M200":"sniper",
    "バレットM82":"sniper",
    "M700":"bolt",
    "ウィンチェスター M70":"bolt",
    "Kar98k":"bolt",
    "モシン・ナガン":"bolt",
    "M40":"bolt",
    "レミントン700":"bolt",
    "作業用ヘルメット":"helmetLight",
    "防塵マスク":"gasMask",
    "登山ヘルメット":"helmetLight",
    "狩猟帽":"helmetLight",
    "バイザーキャップ":"helmetLight",
    "医療用キャップ":"helmetLight",
    "防寒フード":"helmetLight",
    "革の頭巾":"helmetLight",
    "タクティカルゴーグル":"goggles",
    "防音ヘッドセット":"goggles",
    "溶接マスク":"gasMask",
    "消防ヘルメット":"helmet",
    "警備ヘルメット":"helmet",
    "鎖頭巾":"helmetLight",
    "防弾ヘルメット":"helmet",
    "鉄兜":"helmet",
    "夜視ゴーグル":"goggles",
    "フルフェイスヘルメット":"helmetArmor",
    "重装ヘルメット":"helmetArmor",
    "アサルトヘルメット":"helmetTactical",
    "作業着":"armorLight",
    "医療用白衣":"armorLight",
    "革ジャケット":"armorLight",
    "防寒コート":"armorLight",
    "狩猟ベスト":"armorLight",
    "ライダースジャケット":"armorLight",
    "消防服":"armorLight",
    "チェーンメイル":"vest",
    "防刃ベスト":"vest",
    "防弾チョッキ":"vest",
    "プレートキャリア":"vest",
    "迷彩アーマー":"armorHeavy",
    "ケブラーベスト":"armorHeavy",
    "カーボンアーマー":"armorHeavy",
    "爆発物処理スーツ":"armorHeavy",
    "工兵アーマー":"armorHeavy",
    "重装アーマー":"armorHeavy",
    "セラミックアーマー":"armorHeavy",
    "突撃アーマー":"armorHeavy",
    "チタンアーマー":"armorHeavy",
    "作業ズボン":"pantsLight",
    "登山パンツ":"pantsLight",
    "革のレギンス":"leggingsLight",
    "防寒ズボン":"pantsLight",
    "狩猟ズボン":"pantsLight",
    "膝当てセット":"kneepads",
    "ライダースパンツ":"pantsLight",
    "消防ズボン":"pantsLight",
    "タクティカルパンツ":"pants",
    "チェーンレギンス":"leggings",
    "防刃レギンス":"leggings",
    "ケブラーレギンス":"leggings",
    "迷彩レギンス":"leggings",
    "プレートレギンス":"leggingsHeavy",
    "防弾レギンス":"leggingsHeavy",
    "カーボンレギンス":"leggingsHeavy",
    "工兵レギンス":"leggingsHeavy",
    "重装レギンス":"leggingsHeavy",
    "セラミックレギンス":"leggingsHeavy",
    "チタンレギンス":"leggingsHeavy",
    "ウエストポーチ":"packSmall",
    "折りたたみバッグ":"packSmall",
    "ショルダーバッグ":"packSmall",
    "トートバッグ":"packSmall",
    "デイパック":"packSmall",
    "レザーバッグ":"pack_leather",
    "スカウトパック":"pack_scout",
    "ボストンバッグ":"pack_boston",
    "キャンバスリュック":"pack_canvas",
    "医療リュック":"pack_medical",
    "ハイキングリュック":"pack_hiking",
    "工事用バッグ":"pack_work",
    "パトロールパック":"pack_patrol",
    "防水ドライバッグ":"pack_dry",
    "登山リュック":"packLarge",
    "軍用リュック":"packLarge",
    "フレームリュック":"packLarge",
    "サバイバルパック":"packLarge",
    "遠征リュック":"packLarge",
    "エクスペディションパック":"packLarge",
    "タイタンパック":"packLarge",
    // ===== /装備アイコン =====
    // 汎用（四角四つ）に落ちていた実在アイテムの専用アイコン（2026-12-17）
    "コイ":"fish_koi","フナ":"fish_funa","アユ":"fish_ayu",
    "ブラックバス":"fish_bass","ヤマメ":"fish_yamame","ウナギ":"fish_eel",
    "ナマズ":"fish_catfish","ニジマス":"fish_trout","黄金魚":"fish_golden",
    "ミミズ":"bait_worm","練り餌":"bait_dough","釣り竿":"fishing_rod",
    "ニジマスの塩焼き":"dish_fish_trout_grill",
    "黄金魚の刺し身":"dish_fish_golden_sashimi",
    "コイの塩焼き":"dish_fish_koi_grill","アユの塩焼き":"dish_fish_ayu_grill",
    "フナの唐揚げ":"dish_fish_funa_karaage",
    "ブラックバスのムニエル":"dish_fish_bass_meuniere",
    "ヤマメの刺し身":"dish_fish_yamame_sashimi",
    "ウナギの蒲焼き":"dish_fish_eel_kabayaki",
    "ナマズのフライ":"dish_fish_catfish_fry",
    ".45ACP":"ammo_45acp",".308":"ammo_308",
    "12ゲージ・スラッグ":"ammo_slug","12ゲージ・バックショット":"ammo_buckshot",
    "7.62mm 徹甲弾":"ammo_ap762","5.56mm 焼夷弾":"ammo_inc556",
    "9mm RIP弾":"ammo_rip9",".308 徹甲弾":"ammo_ap762",
    ".45ACP Lv.2":"ammo_45acp",".45ACP Lv.3":"ammo_45acp",
    ".45ACP Lv.4":"ammo_45acp",".45ACP Lv.5":"ammo_45acp",
    ".308 Lv.2":"ammo_308",".308 Lv.3":"ammo_308",
    ".308 Lv.4":"ammo_308",".308 Lv.5":"ammo_308",
    "12ゲージ・スラッグ Lv.2":"ammo_slug","12ゲージ・スラッグ Lv.3":"ammo_slug",
    "12ゲージ・スラッグ Lv.4":"ammo_slug","12ゲージ・スラッグ Lv.5":"ammo_slug",
    "12ゲージ・バックショット Lv.2":"ammo_buckshot",
    "12ゲージ・バックショット Lv.3":"ammo_buckshot",
    "12ゲージ・バックショット Lv.4":"ammo_buckshot",
    "12ゲージ・バックショット Lv.5":"ammo_buckshot",
    "ボルト":"ammo_bolt","ボルト Lv.2":"ammo_bolt_lv2",
    "ボルト Lv.3":"ammo_bolt_lv3","ボルト Lv.4":"ammo_bolt_lv4",
    "ボルト Lv.5":"ammo_bolt_lv5",
    "錬成：ガラス":"glass","錬成：アルミ片":"aluminum",
    "錬成：銀材":"metalHigh","錬成：金材":"goldBar",
    "錬成：プラチナ材":"metalHigh","錬成：高品質金属":"metalHigh",
    "錬成：加工金属":"metalPlate","錬成：精密機械部品":"precision",
    "錬成：強化素材（変異核）":"mutantCore","錬成：強化素材":"metalHigh",
    "設計図":"blueprint"
  };

  return exact[name] ||
    (
      item?.kind==="pet"
        ? (item?.type ? "pet_" + item.type : "pet")
        : item?.kind==="key"
          ? "key"
          : item?.kind==="ammo"
            ? "ammoPistol"
            : Number(item?.foodRestore||0)>0
              ? "food"
              : Number(item?.waterRestore||0)>0
                ? "water"
                : item?.kind==="heal"
                  ? "medkit"
                  : item?.kind==="mpRestore"
                    ? "mana"
                : item?.kind==="blueprint"
                  ? "blueprint"
                  : item?.kind==="repair"
                    ? "repair"
                    : item?.kind==="material" ||
                      item?.kind==="loot"
                      ? "material"
                      : item?.kind==="backpack"
                        ? "pack"
                        : item?.kind==="armor"
                          ? "armor"
                          : item?.kind==="firearm" ||
                          item?.kind==="weapon"
                        ? (weaponClassInfo(item).profile?.iconKey ||
                            "weapon")
                        : "item"
    );
}

function itemIconAssetKey(item){
  const model=window.efrGunModelIcon?.(item);
  return model?.assetKey || itemIconKey(item);
}

function itemIconMarkup(item,revealed=true){
  if(
    revealed &&
    item?.kind==="pet" &&
    window.EFRPet?.petIconMarkup
  ){
    return window.EFRPet.petIconMarkup(
      item,
      {size:38}
    );
  }

  if(!revealed){
    return `
      <span class="efrItemIcon efrItemIconUnknown" aria-hidden="true">
        <svg viewBox="0 0 32 32" focusable="false">
          <circle cx="16" cy="16" r="11"></circle>
          <path d="M16 10v9M16 23v1"></path>
        </svg>
      </span>
    `;
  }

  const key=itemIconKey(item);

  const shapes={
    knife:'<path d="M5 25l9-9 12-10-5 13-16 6z"/><path d="M14 16l6 6"/>',
    pipe:'<path d="M7 8h12a5 5 0 0 1 5 5v2"/><path d="M7 8v16"/>',
    bat:'<path d="M9 25l8-17 5 3-8 17z"/><path d="M10 24l4 2"/>',
    hammer:'<path d="M7 9h18"/><path d="M12 9v16"/><path d="M8 25h8"/>',
    axe:'<path d="M7 26l11-18"/><path d="M15 10c4-4 8-2 10 2-4 2-7 2-10-2z"/>',
    machete:'<path d="M6 23l9-13 12-4-8 13z"/><path d="M6 23l6 3"/>',

    pistol:'<path d="M5 11h18v7H14l-2 8H7l2-8H5z"/><path d="M20 11h7v4h-7"/>',
    smg:'<path d="M4 11h19v7H13l-2 8H7l2-8H4z"/><path d="M23 12l5 3-5 2"/>',
    shotgun:'<path d="M4 12h23v5H13l-2 8H7l2-8H4z"/><path d="M27 12V8"/>',
    rifle:'<path d="M4 13h24v4H13l-2 8H7l2-8H4z"/><path d="M19 13l3-6h5v6"/>',
    marksman:'<path d="M4 14h24v4H13l-2 7H7l2-7H4z"/><path d="M17 10h10v4H17z"/>',
    sniper:'<path d="M4 14h24v4H13l-2 7H7l2-7H4z"/><path d="M14 9h14v4H14z"/><circle cx="18" cy="11" r="2"/>',
    bolt:'<path d="M5 14h23v4H13l-2 7H7l2-7H5z"/><path d="M18 10h9M22 8v5"/>',

    bow:'<path d="M24 5c-9 4-9 18 0 22"/><path d="M24 16H7"/><path d="M7 16l4-4m-4 4l4 4"/>',
    compoundBow:'<path d="M24 5c-6 3-6 19 0 22"/><path d="M20 7c-5 4-5 14 0 18"/><path d="M23 16H7"/>',
    crossbow:'<path d="M4 10c4 3 16 3 20 0M6 22c4-3 16-3 20 0M16 8v16M8 16h16"/>',
    grenade:'<circle cx="16" cy="19" r="9"/><path d="M13 10h6M16 10V6h5"/>',
    smokeGrenade:'<circle cx="16" cy="19" r="9"/><path d="M13 10h6M16 10V6h5M12 16h8M12 22h8"/>',
    trap:'<path d="M6 20a10 10 0 0 1 20 0M9 20a7 7 0 0 1 14 0"/><circle cx="16" cy="20" r="2"/>',
    barricade:'<path d="M5 13h22M5 21h22"/><rect x="7" y="9" width="8" height="6" rx="3"/><rect x="17" y="9" width="8" height="6" rx="3"/><rect x="7" y="17" width="8" height="6" rx="3"/><rect x="17" y="17" width="8" height="6" rx="3"/>',
    shield:'<path d="M16 4l9 3v8c0 6-4 10-9 13C11 25 7 21 7 15V7z"/><path d="M16 9v12M11 14h10"/>',
    staff:'<path d="M9 28L21 7"/><circle cx="22" cy="6" r="4"/>',
    staffFire:'<path d="M9 28L21 7"/><circle cx="22" cy="6" r="4" fill="#e2543e"/>',
    staffIce:'<path d="M9 28L21 7"/><circle cx="22" cy="6" r="4" fill="#63c8e8"/>',
    staffLightning:'<path d="M9 28L21 7"/><circle cx="22" cy="6" r="4" fill="#e8d44d"/>',

    helmetLight:'<path d="M7 20a9 9 0 0 1 18 0v5H7z"/><path d="M7 20h20"/>',
    helmet:'<path d="M6 20a10 10 0 0 1 20 0v5H6z"/><path d="M6 20h22"/><path d="M18 12l5 5"/>',
    helmetArmor:'<path d="M5 20a11 11 0 0 1 22 0v5H5z"/><path d="M5 20h24"/><path d="M19 12l6 6"/>',
    helmetTactical:'<path d="M5 20a11 11 0 0 1 22 0v5H5z"/><path d="M5 20h24"/><path d="M16 10v9m5-7v6"/>',

    gasMask:'<path d="M5 12h22v11H5z"/><path d="M9 12V8h14v4M10 16h4v4h-4zM18 16h4v4h-4z"/><path d="M14 23v3h4v-3"/>',
    armorLight:'<path d="M10 5l6 3 6-3 4 6-4 4v12H6V15L2 11z"/><path d="M16 8v19M8 15h16"/>',
    vest:'<path d="M10 5l6 3 6-3 5 8-5 4v10H5V17l-5-4z"/><path d="M16 8v19"/>',
    armorHeavy:'<path d="M9 4l7 4 7-4 6 9-5 5v10H2V18l-5-5z"/><path d="M16 8v20m-7-8h14"/>',

    bootsLight:'<path d="M9 5h9v12l8 4v6H5v-6l4-3z"/>',
    boots:'<path d="M8 4h10v14l9 4v6H4v-6l4-4z"/><path d="M18 18h-7"/>',
    bootsTactical:'<path d="M7 3h11v15l10 4v6H3v-6l4-4z"/><path d="M18 8h6m-6 5h5"/>',
    pantsLight:'<path d="M7 4h18v5l-1 15h-6l-2-10-2 10H9L7 9z"/><path d="M7 8h18M8 25h5M18 25h5"/>',
    pants:'<path d="M7 4h18v5l-1 15h-6l-2-10-2 10H9L7 9z"/><path d="M7 8h18M8 12h4M20 12h4"/>',
    kneepads:'<path d="M7 4h18v5l-1 15h-6l-2-10-2 10H9L7 9z"/><path d="M9 15h4v5H9zM19 15h4v5h-4z"/>',
    leggingsLight:'<path d="M8 4h16v5l-1 15h-5l-2-10-2 10h-5L8 9z"/><path d="M10 15h3v5h-3zM19 15h3v5h-3z"/>',
    leggings:'<path d="M8 4h16v5l-1 15h-5l-2-10-2 10h-5L8 9z"/><path d="M8 10h16M8 16h16"/>',
    leggingsHeavy:'<path d="M8 4h16v5l-1 15h-5l-2-10-2 10h-5L8 9z"/><path d="M8 10h16M8 16h16"/><circle cx="10" cy="13" r="1"/><circle cx="22" cy="13" r="1"/>',

    packSmall:'<path d="M10 7a6 6 0 0 1 12 0v3h3v17H7V10h3z"/><path d="M10 15h12"/>',
    pack:'<path d="M9 6a7 7 0 0 1 14 0v3h4v18H5V9h4z"/><path d="M9 15h14m-7-8v20"/>',
    packLarge:'<path d="M8 5a8 8 0 0 1 16 0v4h5v19H3V9h5z"/><path d="M8 14h16m-8-9v23"/>',
    pack_tactical:'<path d="M9 6a7 7 0 0 1 14 0v3h4v18H5V9h4z"/><path d="M9 12h14M9 16h14M9 20h14"/>',
    pack_leather:'<path d="M9 6a7 7 0 0 1 14 0v3h4v18H5V9h4z"/><path d="M9 12h14M14 12h4v4h-4z"/>',
    pack_scout:'<path d="M9 6a7 7 0 0 1 14 0v3h4v18H5V9h4z"/><path d="M8 4h16v3H8zM16 8v19"/>',
    pack_boston:'<path d="M4 12h24v10H4z"/><path d="M12 12V8h8v4M4 17h24"/>',
    pack_canvas:'<path d="M9 6a7 7 0 0 1 14 0v3h4v18H5V9h4z"/><path d="M9 11h14v5H9zM16 8v19"/>',
    pack_medical:'<path d="M9 6a7 7 0 0 1 14 0v3h4v18H5V9h4z"/><path d="M13 12h6M16 9v6"/>',
    pack_hiking:'<path d="M9 6a7 7 0 0 1 14 0v3h4v18H5V9h4z"/><path d="M5 15h3v6H5zM24 15h3v6h-3z"/>',
    pack_work:'<path d="M9 6a7 7 0 0 1 14 0v3h4v18H5V9h4z"/><path d="M9 18h14M14 12h4v4h-4z"/>',
    pack_patrol:'<path d="M9 6a7 7 0 0 1 14 0v3h4v18H5V9h4z"/><path d="M9 15h14M14 15h4v4h-4z"/>',
    pack_dry:'<path d="M9 6a7 7 0 0 1 14 0v3h4v18H5V9h4z"/><path d="M9 6h14M9 9h14"/>',

    bandage:'<path d="M8 8h16v16H8z"/><path d="M12 16h8M16 12v8M8 12l-4 4 4 4m16-8l4 4-4 4"/>',
    medkit:'<rect x="5" y="9" width="22" height="17" rx="3"/><path d="M12 9V6h8v3m-10 8h12m-6-6v12"/>',
    medkitPro:'<rect x="4" y="8" width="24" height="19" rx="3"/><path d="M11 8V5h10v3m-12 10h14m-7-7v14"/>',
    combatMedkit:'<rect x="3" y="7" width="26" height="20" rx="3"/><path d="M10 7V4h12v3m-14 10h16m-8-8v16"/>',
    fullHeal:'<path d="M16 4c7 4 9 10 6 17-2 4-5 6-6 7-1-1-4-3-6-7-3-7-1-13 6-17z"/><path d="M16 10v10m-5-5h10"/>',
    regenPotion:'<path d="M13 4h6v4l3 4v14H10V12l3-4z"/><path d="M13 18h6M16 15v6"/>',
    stimulant:'<path d="M6 22L18 10m2-4l2 2-3 3-2-2zM18 10l-3-3M8 20l-2 4 4-2"/>',
    hazmatSuit:'<path d="M11 5h10l3 6-3 3v12H11V14L8 11z"/><circle cx="16" cy="9" r="3"/>',

    manaSmall:'<path d="M11 5h10v4l3 4v11H8V13l3-4z"/><path d="M10 18h12"/>',
    mana:'<path d="M10 4h12v5l3 4v13H7V13l3-4z"/><path d="M9 19h14"/>',
    manaStrong:'<path d="M9 4h14v5l4 4v14H5V13l4-4z"/><path d="M8 19h16m-8-10v10"/>',
    elixir:'<path d="M11 4h10v6l4 4v12H7V14l4-4z"/><path d="M10 18h12"/>',
    manaUltra:'<path d="M10 3h12v7l4 4v14H6V14l4-4z"/><path d="M9 19h14m-7-9v10"/>',

    ammoPistol:'<path d="M10 25V9l6-4 6 4v16z"/><path d="M13 10h6m-6 4h6"/>',
    ammoShotgun:'<path d="M8 25V8h16v17z"/><path d="M8 12h16m-8-4v17"/>',
    ammo556:'<path d="M10 25V7l6-3 6 3v18z"/><path d="M13 10h6m-6 5h6"/>',
    ammo762:'<path d="M9 26V6l7-3 7 3v20z"/><path d="M12 10h8m-8 5h8"/>',
    arrow:'<path d="M5 27L24 8"/><path d="M19 8h8v8"/><path d="M14 22l-4 1 1-4"/>',

    scrap:'<path d="M7 6h18v20H7z"/><path d="M10 10h12v12H10zM12 8v16m8-16v16"/>',
    wood:'<path d="M7 7h18v7H7zM5 16h20v7H5z"/><path d="M12 7v7m8 2v7"/>',
    sapling:'<path d="M16 27V15"/><path d="M16 18C8 18 6 13 7 8c6 0 10 4 9 10"/><path d="M16 15c0-6 4-10 10-10 1 6-3 11-10 10"/>',
    cloth:'<path d="M6 8l7-4 6 4 7-4v20l-7 4-6-4-7 4z"/><path d="M13 4v20m6-16v20"/>',
    leather:'<path d="M7 6h18l2 20H5z"/><path d="M11 9l10 14m-8-16l10 14"/>',
    electronics:'<path d="M5 7h22v18H5z"/><path d="M10 12h12v8H10z"/><path d="M12 12V8m8 4V8m-8 12v5m8-5v5"/>',
    battery:'<rect x="7" y="7" width="18" height="19" rx="2"/><path d="M13 4h6v3m-5 8h4v6h-4z"/>',
    plastic:'<path d="M8 7h16l3 19H5z"/><path d="M10 12h12m-10 5h8"/>',
    medicalMaterial:'<path d="M6 9h20v17H6z"/><path d="M11 9V6h10v3m-7 5v9m-4-4h8"/>',
    powder:'<path d="M8 8h16v18H8z"/><path d="M11 12h10m-10 5h7"/>',
    adhesive:'<path d="M10 5h12v7l4 5v9H6v-9l4-5z"/><path d="M9 20h14"/>',
    metalHigh:'<path d="M6 7l10-4 10 4v19l-10 3-10-3z"/><path d="M6 7l10 6 10-6M16 13v16"/>',
    copper:'<path d="M8 25V9l8-5 8 5v16z"/><path d="M11 10h10m-10 5h10m-10 5h10"/>',
    aluminum:'<path d="M6 7h20v19H6z"/><path d="M10 11h12v11H10z"/>',
    mutantCore:'<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="5"/><circle cx="13" cy="12" r="2"/>',
    toxicCore:'<path d="M16 3l6 10-6 16L10 13z"/><circle cx="16" cy="16" r="3"/><path d="M7 12l3 6M25 12l-3 6"/>',
    energyCore:'<path d="M16 3l6 10-6 16L10 13z"/><path d="M18 10l-5 8h4l-2 6 6-9h-4z"/>',
    rubber:'<path d="M7 8c4-4 14-4 18 0v16c-4 4-14 4-18 0z"/><path d="M10 13h12m-12 6h12"/>',
    metalPlate:'<path d="M5 6h22v21H5z"/><circle cx="9" cy="10" r="1"/><circle cx="23" cy="10" r="1"/><circle cx="9" cy="23" r="1"/><circle cx="23" cy="23" r="1"/>',
    metalPipe:'<path d="M7 5h8v16h10v6H9V11H7z"/>',
    gear:'<circle cx="16" cy="16" r="7"/><circle cx="16" cy="16" r="2"/><path d="M16 3v6m0 14v6M3 16h6m14 0h6M7 7l4 4m10 10l4 4M25 7l-4 4M11 21l-4 4"/>',
    spring:'<path d="M8 6c10 0 16 4 16 10s-6 10-16 10c-4 0-4-6 0-6 7 0 10-2 10-4s-3-4-10-4z"/>',
    bearing:'<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="5"/><circle cx="16" cy="16" r="2"/>',
    motor:'<rect x="6" y="8" width="20" height="16" rx="3"/><circle cx="16" cy="16" r="5"/><path d="M10 8V5m12 3V5m-12 19v3m12-3v3"/>',
    precision:'<path d="M5 7h22v18H5z"/><circle cx="16" cy="16" r="6"/><path d="M16 10v12m-6-6h12"/>',
    sensor:'<path d="M6 10h20v13H6z"/><circle cx="16" cy="16" r="4"/><path d="M11 10V6h10v4"/>',
    optic:'<circle cx="16" cy="16" r="10"/><circle cx="16" cy="16" r="5"/><path d="M16 3v4m0 18v4M3 16h4m18 0h4"/>',
    chip:'<rect x="8" y="8" width="16" height="16"/><path d="M12 12h8v8h-8zM8 12H4m24 0h-4M12 8V4m0 24v-4m8-16V4m0 24v-4"/>',
    semiconductor:'<path d="M7 6h18v20H7z"/><path d="M11 10h10v12H11z"/><path d="M11 15H4m24 0h-7"/>',
    transistor:'<path d="M10 5v22m12-22v22M10 16h12"/><path d="M16 10l6 6-6 6"/>',
    fuse:'<path d="M6 12h7l3 4 3-4h7v8h-7l-3-4-3 4H6z"/>',
    cell:'<rect x="8" y="6" width="16" height="21" rx="2"/><path d="M13 3h6v3m-3 5v10m-5-5h10"/>',
    insulator:'<path d="M8 7h16v19H8z"/><path d="M12 7v19m8-19v19"/>',
    connector:'<path d="M7 9h18v14H7z"/><path d="M12 9V5m4 4V5m4 4V5m-8 18v4m4-4v4m4-4v4"/>',
    lens:'<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="6"/><path d="M10 10l4 4"/>',
    polish:'<path d="M7 9h18v14H7z"/><path d="M11 13h10m-10 5h7"/>',
    reagent:'<path d="M11 4h10v7l4 4v11H7V15l4-4z"/><path d="M9 20h14"/>',
    sample:'<path d="M10 4h12v7l3 4v11H7V15l3-4z"/><path d="M9 20h14"/>',
    gauze:'<path d="M6 7h20v20H6z"/><path d="M6 12h20M6 17h20M6 22h20M11 7v20M16 7v20M21 7v20"/>',
    medicalTape:'<circle cx="16" cy="16" r="10"/><circle cx="16" cy="16" r="4"/><path d="M6 16h20"/>',
    resin:'<path d="M10 4h12l4 8-10 16L6 12z"/><path d="M10 4l6 8 6-8"/>',
    fiber:'<path d="M7 7c5 4 13 4 18 0M7 13c5 4 13 4 18 0M7 19c5 4 13 4 18 0M7 25c5 4 13 4 18 0"/>',
    reinforcedCloth:'<path d="M6 6h20v20H6z"/><path d="M6 11h20M6 16h20M6 21h20M11 6v20M16 6v20M21 6v20"/>',
    syntheticLeather:'<path d="M6 6h20l-2 21H8z"/><path d="M10 10l12 13M22 10L10 23"/>',
    woodGlue:'<path d="M11 4h10v7l4 5v10H7V16l4-5z"/><path d="M9 20h14"/>',
    toolSteel:'<path d="M5 7h22v19H5z"/><path d="M9 11h14v11H9z"/>',
    cable:'<path d="M7 9c12-8 18 8 8 13-5 3-10 0-6-4 3-2 6 0 5 3"/>',
    glass:'<path d="M7 5h18l-3 22H10z"/><path d="M10 12h12"/>',
    chemical:'<path d="M11 4h10v6l4 4v12H7V14l4-4z"/><path d="M9 20h14"/>',
    valuable:'<path d="M6 9l6-5h8l6 5-10 18z"/><path d="M12 4l4 23m4-23l-4 23"/>',
    watch:'<circle cx="16" cy="18" r="9"/><path d="M13 9V5h6v4M16 18v-5m0 5l4 3"/>',
    gem:'<circle cx="16" cy="16" r="10"/><path d="M16 6v20M6 16h20M9 9l14 14M23 9L9 23"/>',
    goldBar:'<path d="M11 13h10l3 6H8z"/><path d="M9 21h14l3 6H6z"/>',
    secretDoc:'<path d="M8 4h13l5 5v19H8z"/><path d="M21 4v5h5M12 15l8 8m0-8l-8 8"/>',
    blueprint:'<path d="M6 5h20v22H6z"/><path d="M10 10h12m-12 5h8m-8 5h12"/>',
    repair:'<path d="M21 5a7 7 0 0 0-7 9L5 23l4 4 9-9a7 7 0 0 0 9-9l-5 5-4-4z"/>',
    key:'<circle cx="11" cy="12" r="5"/><path d="M15 15l12 12m-6-6h4m-7-1h4"/>',
    pet:'<path d="M8 12a5 5 0 0 1 10-2 6 6 0 0 1 6 6v7H7v-7a6 6 0 0 1 1-4z"/><circle cx="12" cy="17" r="1"/><circle cx="20" cy="17" r="1"/>',

    food:'<path d="M5 13h22c0 8-4 13-11 13S5 21 5 13z"/><path d="M9 9c2-4 4-4 6 0m2 0c2-4 4-4 6 0"/>',
    water:'<path d="M16 3c-4 6-9 11-9 17a9 9 0 0 0 18 0c0-6-5-11-9-17z"/><path d="M11 20c0 3 2 5 5 5"/>',
    material:'<path d="M7 8l9-4 9 4v16l-9 4-9-4z"/><path d="M7 8l9 5 9-5M16 13v15"/>',
    weapon:'<path d="M4 14h24v4H13l-2 7H7l2-7H4z"/><path d="M20 14l3-6h4"/>',
    armor:'<path d="M9 5l7 4 7-4 5 9-5 4v10H5V18l-5-4z"/>',
    // ===== 装備シェイプ（自動生成: tools/apply_rename_icons.mjs） =====
    shortsword:'<path d="M9 23L21 7l5-3-3 5L11 25z"/><path d="M8 20l4 4M6 26l2-2"/>',
    longsword:'<path d="M8 25L23 5l4-2-2 4L11 27z"/><path d="M7 21l5 5M4 28l4-4"/>',
    greatsword:'<path d="M7 26L24 4l4-1-1 4L10 28z"/><path d="M6 20l7 7M3 29l5-5"/>',
    katana:'<path d="M6 26C14 20 22 12 27 3c-2 10-9 19-17 24z"/><path d="M6 26l3 3M9 23l4 4"/>',
    spear:'<path d="M6 26L24 8"/><path d="M24 8l4-4-1 6-3 3z"/><path d="M6 26l-2 2"/>',
    halberd:'<path d="M5 27L23 9"/><path d="M20 4l7 7c-4 1-7 0-9-3z"/><path d="M23 9l4-5"/>',
    sickle:'<path d="M8 26L18 12"/><path d="M14 6c6-3 12 1 13 7-5-3-9-3-13 0z"/>',
    shovel:'<path d="M12 3h8v7h-8z"/><path d="M16 10v8"/><path d="M8 18h16v6c0 4-4 6-8 6s-8-2-8-6z"/>',
    shears:'<circle cx="8" cy="24" r="3"/><circle cx="15" cy="27" r="3"/><path d="M10 22L26 6M16 24L27 12"/>',
    crowbar:'<path d="M8 26L20 10a5 5 0 0 1 7-3l-3 4a3 3 0 0 0-4 1L11 27z"/>',
    chainsaw:'<path d="M4 20h14l10-6v6H18l-2 6H8z"/><circle cx="10" cy="23" r="1"/><path d="M20 15l2 2m3-3l1 2"/>',
    flail:'<path d="M6 26L16 14"/><circle cx="22" cy="8" r="4"/><path d="M18 11l2 2M16 14l3-1"/>',
    warhammer:'<path d="M6 12h16l4 4-4 4H6z"/><path d="M14 16v12M10 28h8"/>',
    club:'<path d="M10 26L20 8a4 4 0 0 1 6 4L16 28z"/><path d="M10 26l3 2"/>',
    tonfa:'<path d="M7 25L25 9"/><path d="M13 16l-4-2 2 5"/>',
    battleaxe:'<path d="M7 26L19 10"/><path d="M14 6c5-4 11-2 14 3-5 3-10 2-14-3z"/><path d="M19 10l8-1"/>',
    morningstar:'<path d="M7 25L18 14"/><circle cx="23" cy="9" r="5"/><path d="M23 3v3m0 6v3M17 9h3m6 0h3"/>',
    naginata:'<path d="M5 27L20 10"/><path d="M18 4c5 1 8 4 9 9-5-1-8-4-9-9z"/>',
    goggles:'<path d="M4 13h24v8H4z"/><circle cx="11" cy="17" r="3"/><circle cx="21" cy="17" r="3"/><path d="M4 15l-2-3m30 1l-2 2"/>',
    axeLarge:'<path d="M6 27L17 9"/><path d="M13 5c6-4 12-2 16 4-6 3-12 2-16-4z"/><path d="M17 9l10-2"/>',
    // ===== /装備シェイプ =====
    item:'<path d="M6 9l10-5 10 5v15l-10 5-10-5z"/><path d="M6 9l10 5 10-5M16 14v15"/>'
  };

  const pixelPalette=Object.freeze({
    K:"#0a0d12",
    M:"#a9b2bd",
    L:"#eef3f8",
    W:"#875a3d"
  });

  function pixelRects(rows){
    if(
      !Array.isArray(rows) ||
      rows.length!==16 ||
      rows.some(row=>typeof row!=="string" || row.length!==16)
    ){
      throw new Error("EFR pixel weapon icon requires a 16x16 pixel master");
    }

    let markup="";
    for(let y=0;y<16;y++){
      const row=rows[y];
      for(let x=0;x<16;x++){
        const color=pixelPalette[row[x]];
        if(!color)continue;
        markup+=`<rect x="${x}" y="${y}" width="1" height="1" fill="${color}" stroke="none"></rect>`;
      }
    }
    return markup;
  }

  const shape=shapes[key] || shapes.item;

  const rarity=Math.max(
    1,
    Math.min(
      5,
      Math.round(Number(item?.rarity)||1)
    )
  );

  if(isWeaponItem(item)){
    const [gridW,gridH]=inventoryGridSize(item);
    const pixelMasterSizes={sniper:[80,32],bolt:[80,32],rifle:[64,32],marksman:[64,32],smg:[48,32],shotgun:[64,16],crossbow:[48,32],bow:[16,32]};
    const masterSize=pixelMasterSizes[key];
    const displayScale=masterSize ? 19 : 16;
    const pixelWidth=gridW*displayScale;
    const pixelHeight=gridH*displayScale;
    const masterWidth=masterSize?.[0] ?? pixelWidth;
    const masterHeight=masterSize?.[1] ?? pixelHeight;
    const assetKey=itemIconAssetKey(item);
    const asset=`assets/items/svg/武器/${assetKey}.svg`;

    return `
      <span
        class="efrItemIcon efrItemIcon-${key} efrItemIconRarity${rarity} efrItemIconPixel"
        data-icon-key="${key}"
        data-icon-model="${assetKey}"
        data-icon-rarity="${rarity}"
        data-pixel-master="${masterWidth}x${masterHeight}"
        data-grid-w="${gridW}"
        data-grid-h="${gridH}"
        data-grid-footprint="${gridW}x${gridH}"
        style="--efr-icon-pixel-w:${pixelWidth}px;--efr-icon-pixel-h:${pixelHeight}px"
        aria-hidden="true"
      >
        <span class="efrItemIconGlow"></span>
        <img
          src="${asset}"
          width="${pixelWidth}"
          height="${pixelHeight}"
          alt=""
          draggable="false"
        >
      </span>
    `;
  }

  const iconId=
    `efrIconStroke-${key}-${++efrItemIconInstanceId}`;

  const detailMap={
    gasMask:'<path d="M10 16h12M12 13v4m8-4v4M14 20h4"/>',
    pistol:'<path d="M9 12h10M13 18v5M18 12v3"/>',
    smg:'<path d="M8 12h11M12 18v5M20 13l4 2"/>',
    shotgun:'<path d="M8 13h15M12 18v5M22 9v4"/>',
    rifle:'<path d="M8 14h15M12 17v6M21 8h4"/>',
    marksman:'<path d="M8 15h15M12 18v5M18 10h7"/>',
    sniper:'<path d="M8 15h15M12 18v5M15 10h10"/>',
    bolt:'<path d="M8 15h14M13 18v5M21 9v4"/>',
    medkit:'<path d="M11 21h11M13 12h8M17 9v6"/>',
    combatMedkit:'<path d="M9 22h14M12 12h10M17 9v6"/>',
    battery:'<path d="M11 12h10M13 17h6M16 13v8"/>',
    electronics:'<circle cx="16" cy="16" r="2"/><path d="M10 16h4m4 0h4M16 10v4m0 4v4"/>',
    chip:'<circle cx="16" cy="16" r="2"/><path d="M11 16h3m4 0h3M16 11v3m0 4v3"/>',
    key:'<circle cx="11" cy="12" r="2"/><path d="M16 16l7 7m-3-3h4"/>',
    blueprint:'<path d="M10 10h12M10 15h8M10 20h12"/>',
    repair:'<path d="M18 10l4 4M10 22l6-6"/>'
  };

  const detail=detailMap[key] || "";

  // アイコン本体は16×16ドット絵（assets/items/svg/icon/）。
  // 武器と同じくグリッド占有マス（gridW×gridH）に比例した表示サイズにし、
  // 1マスの素材は小さく、2×2の防具・バックパックは大きく見せる。
  // 地面表示（efr_map_art.js）と絵柄を共有する。
  const [gridW,gridH]=inventoryGridSize(item);
  const pixelWidth=gridW*19;
  const pixelHeight=gridH*19;
  // グリッド占有比バリアント（efr_icon_variants.js）: 占有比に
  // 合わせた非正方形版があればそちらを、無ければ従来アイコン。
  const iconFile=window.efrIconFileName
    ? window.efrIconFileName(key,gridW,gridH)
    : `${key}.svg`;

  return `
    <span
      class="efrItemIcon efrItemIcon-${key} efrItemIconRarity${rarity} efrItemIconPixel"
      data-icon-key="${key}"
      data-icon-rarity="${rarity}"
      data-grid-w="${gridW}"
      data-grid-h="${gridH}"
      data-grid-footprint="${gridW}x${gridH}"
      style="--efr-icon-pixel-w:${pixelWidth}px;--efr-icon-pixel-h:${pixelHeight}px"
      aria-hidden="true"
    >
      <span class="efrItemIconGlow"></span>
      <img
        src="assets/items/svg/icon/${iconFile}"
        width="${pixelWidth}"
        height="${pixelHeight}"
        alt=""
        draggable="false"
      >
    </span>
  `;
}

/*
 * EFR共通アイテムアイコンAPI
 *
 * 既存の itemIconMarkup() に定義された
 * アイテム名ごとの個別SVG形状を、探索・出撃準備・倉庫・
 * クラフト等の全UIから共通利用する。
 *
 * 新しいアイテムDBや別アイコン管理層は作らない。
 */
window.EFRItemIcons={
  markup:itemIconMarkup,
  key:itemIconKey,
  assetKey:itemIconAssetKey
};

/*
 * 自分のバッグの自動整理: 既存の梱包ロジック
 * （inventoryGridLayout）で全品を詰め直す。分かれている
 * 同一素材スタックは1つに寄せる（個数・総重量は保存され
 * 占有マスだけが減る）。詰め直しに失敗したら元のまま。
 */
function repackPlayerBag(){
  const items=player.loot;

  if(!Array.isArray(items) || !items.length){
    return;
  }

  const clones=items.map(item=>cloneItem(item));

  clones.forEach(clone=>{
    delete clone.gridX;
    delete clone.gridY;
  });

  window.EFRMaterialStack?.mergeSplitStacks(clones);

  try{
    inventoryGridLayout(
      clones,
      player.backpackCapacity,
      carryGridColumns(),
      carryGridShape()
    );
  }catch(error){
    logMessage("バッグを整理できませんでした");
    return;
  }

  // マージで件数が変わり得るため、成功した詰め直し結果を
  // そのままバッグの中身として確定する。
  items.splice(0,items.length,...clones);

  persist();
  renderInventory();
  logMessage("バッグを整理しました");
}

function renderInventory(){
  refreshBackpackCapacity();

  if(!equipmentSlotsEl || !inventoryContentsEl)return;

  const eq=save.equipment;

  // 調査画面では装備を細い縦帯に人型の並び（頭・胴・脚・武器・
  // バッグ）で縦に並べる（2026-12-07 A案）。
  const slots=[
    ["head","頭",eq.head],
    ["chest","胴",eq.chest],
    ["legs","脚",eq.legs],
    ["weapon1","主",eq.weapon1],
    ["weapon2","副",eq.weapon2],
    ["backpack","鞄",eq.backpack]
  ];

  const stripSelection=itemStripSelectionGet();
  const selectedEquipSlot=
    stripSelection?.surface==="equip"
      ? stripSelection.slot
      : null;

  equipmentSlotsEl.innerHTML=slots.map(([key,label,item])=>{
    const active=
      key==="weapon"+activeWeaponSlot
        ? " active"
        : "";

    const selected=
      selectedEquipSlot===key
        ? " efrSelected"
        : "";

    // 装備スロット列に「使用」ボタンは出さない（2026-12-12 きりあ
    // 指示で撤去。タイル内ボタン廃止の集約に合わせる）。使用中
    // 武器の切替は、スロットをタップして情報バーの「使用」
    // （weaponUse）、探索HUDの武器セル、パッド切替で行う。使用中
    // の武器はスロットのハイライト（.active）で示す。

    const rarity=Number(item?.rarity);
    const rarityClass=
      item &&
      Number.isFinite(rarity) &&
      rarity>=1 &&
      rarity<=5
        ? ` efrRarity${Math.round(rarity)}`
        : "";

    return `
      <div class="equipmentSlot${active}${selected}${rarityClass}" data-equip-slot="${key}">
        <span class="equipmentSlotLabel">
          <span class="equipmentSlotName">${label}</span>
          ${
            item
              ? itemIconMarkup(item,true)
              : ""
          }
        </span>
      </div>
    `;
  }).join("");

  if(window.EFRGrid){
    const grid=window.EFRGrid.render(
      player.loot,
      player.backpackCapacity,
      (item,index)=>{
        // タイルはアイコンのみ（名前・種別・価格などの文字は出さない）。
        // 装備・使用・保管などのアクションと詳細は、タップで選択した
        // 時に情報バー（#efrItemStrip）へ集約する。
        return `
          <div class="efrSlotItemBody">
            ${window.EFRItemUI.cellCore(item)}
          </div>
        `;
      },
      {fixedColumns:carryGridColumns(),shape:carryGridShape()}
    );

    inventoryContentsEl.innerHTML=
      grid.html;

    if(grid.changed){
      persist();
    }
  }else{
    inventoryContentsEl.innerHTML=
      player.loot.length
        ? player.loot.map((item,index)=>{
            const name=inventoryItemName(item);
            const value=lootItemValue(item);

            const type=
              (isWeaponItem(item) || item.magicStaff)
                ? "武器"
                : item.kind==="armor"
                  ? "防具"
                  : item.kind==="backpack"
                    ? "バッグ"
                    : (Number(item.foodRestore||0)>0 || efrIsHarvestedCropName(item.name))
                      ? "食料"
                      : Number(item.waterRestore||0)>0
                        ? "飲料水"
                        : item.kind==="heal"
                          ? "回復"
                          : item.kind==="mpRestore"
                        ? "MP回復"
                        : item.kind==="spellPart"
                        ? "魔法パーツ"
                        : item.kind==="behaviorPart"
                        ? "挙動パーツ"
                        : item.kind==="key"
                          ? "鍵"
                          : "アイテム";

            // グリッド版と同じく行は表示専用。タップで選択し、
            // アクションは情報バーへ集約する（data-bag-index で
            // bindInventoryGridEvents が選択を拾う）。
            return `
              <div class="inventoryItem" data-bag-index="${index}">
                <span>
                  ${name}
                  <small>${type}${value>0 ? ` / ${value}G` : ""}</small>
                </span>
              </div>
            `;
          }).join("")
        : "";
  }


  const bagValueEl=
    document.getElementById("raidInventoryBagValue");

  if(bagValueEl){
    bagValueEl.textContent=
      player.loot.length
        ? `見込み ${backpackLootTotalValue()}G`
        : "";
  }

  const wishlistContent=
    document.getElementById("raidWishlistContent");

  if(wishlistContent){
    const summary=
      window.EFRHub?.renderWishlistPreview?.(
        wishlistContent,
        player.loot||[]
      );
    const summaryLabel=
      document.getElementById("raidWishlistCount");

    if(summaryLabel){
      summaryLabel.textContent=
        summary
          ? summary.goalCount
            ? `目標 ${summary.goalCount}件 · 残り素材 ${summary.missingTotal}個`
            : "目標未登録"
          : "目標を読み込めません";
    }

    if(!summary){
      wishlistContent.textContent=
        "欲しいものを表示できません。拠点画面で再度お試しください。";
    }
  }

  // バッグのハイライトは「移動の武装中」の選択だけに追随する
  // （移動が成功すると武装は降り、バーだけが残る従来挙動）。
  const bagSelection=itemStripSelectionGet();

  if(
    bagSelection?.surface==="bag" &&
    bagSelection.moveArmed
  ){
    const selectedIndex=
      player.loot.indexOf(bagSelection.item);

    if(selectedIndex>=0){
      inventoryContentsEl
        .querySelector(
          `.efrSlotItem[data-grid-item-index="${selectedIndex}"]`
        )
        ?.classList.add("efrSelected");
    }
  }

  refreshItemStripValidity();

  window.EFRPet?.mountPetIcons?.(
    inventoryPanel
  );
}

/*
 * 装備を外してバッグへ戻す共通処理。cell 指定時はそのマスへ、
 * 無指定時は自動配置する。入らない場合は装備を変えず false。
 * バッグだけは例外で、外すと中身ごと足元の「落とした荷物」に
 * なり、ポケット（容量は基礎値）に戻る。
 */
function unequipEquipmentToBag(slot,cell){
  const item=save.equipment?.[slot];

  if(!item){
    return false;
  }

  if(slot==="backpack"){
    if(!save.raidActive){
      logMessage("バッグは探索中に外せません");
      return false;
    }

    createDroppedPile([...player.loot,item]);
    save.equipment.backpack=null;
    player.loot.splice(0,player.loot.length);

    refreshBackpackCapacity();
    persist();
    renderInventory();
    if(openContainer)renderLootPanel();
    logMessage("バッグを中身ごと足元に置きました");
    return true;
  }

  const candidate=cloneItem(item);

  // 装備枠にいた品の gridX/gridY はバッグ側では無意味。タップした
  // マスと一致すると EFRGrid.move が「移動不要」と誤判定して
  // 装備解除が黙って失敗するため、バッグへ入れる前に落とす。
  candidate.gridX=undefined;
  candidate.gridY=undefined;

  let moved;

  if(cell){
    // 配置の核（push→検証移動→失敗時 pop）は EFRItemOps（段6）。
    moved=!!window.EFRItemOps?.placeIntoGrid?.(
      player.loot,
      player.backpackCapacity,
      candidate,
      Number(cell.x),
      Number(cell.y),
      carryGridColumns(),
      carryGridShape()
    );
  }else{
    player.loot.push(candidate);

    try{
      const fallbackShape=carryGridShape();
      inventoryGridLayout(
        player.loot,
        fallbackShape.count,
        fallbackShape.cols,
        fallbackShape
      );
      moved=true;
    }catch(error){
      moved=false;
    }

    if(!moved){
      player.loot.pop();
    }
  }

  if(!moved){
    inventoryGridFlash();
    return false;
  }

  save.equipment[slot]=null;

  persist();
  renderInventory();

  return true;
}

function moveSelectedEquipmentToCell(cell){
  const selection=itemStripSelectionGet();
  const slot=
    selection?.surface==="equip"
      ? selection.slot
      : null;
  const item=slot ? save.equipment?.[slot] : null;

  if(!item){
    // 選択は renderInventory 側の妥当性掃除で落とされる。
    renderInventory();
    return;
  }

  const moved=unequipEquipmentToBag(
    slot,
    {
      x:Number(cell.dataset.gridCellX),
      y:Number(cell.dataset.gridCellY)
    }
  );

  if(moved){
    renderInventory();
  }
}

function tryEquipSelectedToSlot(item,slot){
  const natural=equipmentSlotForItem(item);

  if(!natural)return false;

  if(natural==="weapon"){
    if(slot!=="weapon1" && slot!=="weapon2"){
      return false;
    }

    if(slot==="weapon"+activeWeaponSlot){
      return equipItem(item);
    }

    const prev=activeWeaponSlot;

    activeWeaponSlot=Number(slot.slice(-1));

    const ok=equipItem(item);

    activeWeaponSlot=prev;

    if(ok)renderInventory();

    return ok;
  }

  if(slot!==natural)return false;

  return equipItem(item);
}

/*
 * 選択中アイテムの情報バー（ルート／バッグ／装備共通）。
 *
 * 役割分担：タップ＝選択してこのバーを出す、ドラッグ＝移動、
 * 長押し＝詳細モーダル（efr_raid_inventory.js の従来動作）。
 * タイル側は表示専用に寄せ、アクションはバーへ集約する。
 * バーのボタンは既存の移動関数をそのまま呼ぶ（規則は複製しない）。
 *
 * 選択の実体は共通層の選択ストア（段4: EFRItemUI.selection）に
 * 置き、ここはレイド側の読み書き口だけを持つ。選択は
 * { surface:"loot"|"bag"|"equip", item, slot?, moveArmed? }。
 * moveArmed は「次のマスタップで移動する」武装状態で、タップ
 * 選択時に立ち、移動の成功で降りる（バー自体は開いたまま）。
 * 旧 inventoryGridSelection / inventoryEquipSelection の役割は
 * この moveArmed 付き選択へ寄せた。
 */
function itemStripSelectionGet(){
  return window.EFRItemUI?.selection?.get?.() || null;
}

function itemStripSelectionSet(selection){
  const store=window.EFRItemUI?.selection;

  if(!store){
    return;
  }

  if(selection){
    store.set(selection);
  }else{
    store.clear();
  }
}

// 面アダプタ登録（段7）: レイド側の3面を共通層へ宣言する。
if(window.EFRItemUI?.registerSurface){
  window.EFRItemUI.registerSurface({
    id:"loot",
    kind:"grid",
    items:()=>openLoot
  });
  window.EFRItemUI.registerSurface({
    id:"bag",
    kind:"grid",
    items:()=>player.loot,
    capacity:()=>player.backpackCapacity,
    columns:()=>carryGridColumns(),
    shape:()=>carryGridShape()
  });
  window.EFRItemUI.registerSurface({
    id:"equip",
    kind:"list",
    items:()=>
      Object.values(save.equipment || {}).filter(Boolean)
  });
}

function itemStripStatParts(item){
  const parts=[];

  if(!item)return parts;

  const rarityLabel=lootRarityLabel(item);

  if(rarityLabel)parts.push(rarityLabel);

  if(
    item.kind==="weapon" ||
    item.kind==="firearm" ||
    item.magicStaff
  ){
    const damage=Number(item.damage||0);

    if(damage>0){
      parts.push("攻撃 "+Math.round(damage));
    }
  }

  if(item.kind==="armor"){
    parts.push("軽減 "+Number(item.reduction||0));
  }

  if(item.kind==="backpack"){
    const breakdown=backpackCapacityBreakdown(item);
    parts.push(
      "容量 "+breakdown.backpack+
      "・携行"+breakdown.total+
      "（"+
      (breakdown.base>0 ? "基礎"+breakdown.base+"+" : "")+
      "バッグ"+breakdown.backpack+
      (breakdown.bonus>0 ? "+ボーナス"+breakdown.bonus : "")+
      (breakdown.shapeAdjustment!==0
        ? "+形状"+breakdown.shapeAdjustment
        : "")+
      "）"
    );
  }

  if(Number(item.maxDurability||0)>0){
    parts.push(
      "耐久 "+
      Math.max(0,Math.round(Number(item.durability)||0))+
      "/"+Number(item.maxDurability)
    );
  }

  if(item.kind==="heal" && Number(item.value||0)>0){
    parts.push("回復 +"+Math.round(Number(item.value)));
  }

  if(Number(item.foodRestore||0)>0){
    parts.push("食料 +"+Number(item.foodRestore));
  }

  if(Number(item.waterRestore||0)>0){
    parts.push("水分 +"+Number(item.waterRestore));
  }

  const size=
    window.EFRGrid?.size?.(item) ||
    [1,1];

  parts.push(size[0]+"×"+size[1]+"マス");

  const weight=itemWeight(item);

  if(weight>0){
    parts.push(weight.toFixed(1)+"kg");
  }

  const value=lootItemValue(item);

  if(value>0){
    parts.push(value+"G");
  }

  return parts;
}

function itemStripSelectionValid(selection){
  if(!selection || !selection.item){
    return false;
  }

  if(selection.surface==="loot"){
    return openLoot.includes(selection.item);
  }

  if(selection.surface==="bag"){
    return player.loot.includes(selection.item);
  }

  if(selection.surface==="equip"){
    return save.equipment?.[selection.slot]===
      selection.item;
  }

  return false;
}

function setItemStripSelection(selection){
  itemStripSelectionSet(
    selection && itemStripSelectionValid(selection)
      ? selection
      : null
  );

  renderItemStrip();
}

function clearItemStripSelection(){
  if(!itemStripSelectionGet()){
    return;
  }

  itemStripSelectionSet(null);
  renderItemStrip();
}

function refreshItemStripValidity(){
  const selection=itemStripSelectionGet();

  if(
    selection &&
    !itemStripSelectionValid(selection)
  ){
    itemStripSelectionSet(null);
  }

  renderItemStrip();
}

function itemStripNaturalSlot(item){
  const natural=equipmentSlotForItem(item);

  if(natural==="weapon"){
    return "weapon"+activeWeaponSlot;
  }

  return natural;
}

// ドラッグ移動中は情報バーのアクションボタンを出さない（ドラッグは
// 移動・配置専用で、アイテムへのアクションはタップ選択時に限る）。
// バー自体（選択中アイテムの表示）は残し、ボタン群だけを隠す。
function setItemStripDragging(dragging){
  const strip=
    document.getElementById("efrItemStrip");

  if(strip){
    strip.classList.toggle(
      "efrStripDragging",
      !!dragging
    );
  }
}

/* 選択したアイテムの情報バーが、パネルのスクロール範囲の外に
 * あって見えないことがあるため、選択表示のたびに可視範囲へ寄せる。
 * すでに見えている場合はスクロールしない。 */
function efrEnsureVisibleInPanel(el){
  if(!el)return;

  let scroller=null;
  let node=el.parentElement;

  while(node){
    let overflowY="";
    try{
      overflowY=
        typeof getComputedStyle==="function"
          ? getComputedStyle(node).overflowY
          : "";
    }catch(_){
      overflowY="";
    }
    if(
      (overflowY==="auto"||overflowY==="scroll") &&
      node.scrollHeight>node.clientHeight
    ){
      scroller=node;
      break;
    }
    node=node.parentElement;
  }

  if(typeof el.getBoundingClientRect!=="function")return;

  const rect=el.getBoundingClientRect();
  const view=scroller
    ? scroller.getBoundingClientRect()
    : {top:0,bottom:typeof innerHeight==="number"?innerHeight:0};

  if(rect.bottom>view.bottom||rect.top<view.top){
    el.scrollIntoView?.({block:"nearest"});
  }
}
window.EFREnsureVisible=efrEnsureVisibleInPanel;

function renderItemStrip(){
  const strip=
    document.getElementById("efrItemStrip");

  if(!strip){
    return;
  }

  const selection=itemStripSelectionGet();

  if(!itemStripSelectionValid(selection)){
    itemStripSelectionSet(null);
    strip.classList.add("hidden");
    strip.innerHTML="";
    return;
  }

  const item=selection.item;
  const actions=[];

  if(selection.surface==="loot"){
    actions.push(["collect","回収"]);

    if(equipmentSlotForItem(item)){
      actions.push(["equip","装備"]);
    }

    if(item.kind==="backpack"){
      actions.push(["bagSwap","バッグごと入れ替え"]);
    }
  }

  if(selection.surface==="bag"){
    if(equipmentSlotForItem(item)){
      actions.push(["equip","装備"]);
    }

    if(
      item.kind==="heal" ||
      item.kind==="mpRestore" ||
      item.kind==="throwable" ||
      item.kind==="placeable" ||
      item.lantern===true
    ){
      actions.push([
        "use",
        item.lantern===true
          ? (item.lit ? "消す" : "灯す")
          : "使用"
      ]);
    }

    // クイック使用枠への登録／解除（消費アイテムのみ）。
    if(isQuickUsableItem(item)){
      for(let s=0;s<2;s++){
        const def=save.quickUseSlots?.[s];
        if(def && def.name===item.name && def.kind===item.kind){
          actions.push([
            "quickClear"+(s+1),
            `クイック${s+1}を解除`
          ]);
        }else{
          actions.push([
            "quickRegister"+(s+1),
            `クイック${s+1}に登録`
          ]);
        }
      }
    }

    if(
      openContainer &&
      Array.isArray(openContainer.loot)
    ){
      actions.push(["toLoot","ルートへ戻す"]);
    }

    // 鍵の登録は拠点（探索外）でのみ。バッグ選択時はこちらに出す。
    if(item.kind==="key" && !running){
      actions.push(["registerKey","登録"]);
    }
  }

  if(selection.surface==="equip"){
    if(
      (
        selection.slot==="weapon1" ||
        selection.slot==="weapon2"
      ) &&
      selection.slot!=="weapon"+activeWeaponSlot
    ){
      actions.push(["weaponUse","使用"]);
    }

    if(selection.slot!=="backpack"){
      actions.push(["unequip","外す"]);

      if(
        openContainer &&
        Array.isArray(openContainer.loot)
      ){
        actions.push(["toLoot","ルートへ戻す"]);
      }
    }else if(save.raidActive){
      // バッグは探索中でも外せる（中身ごと足元に置く）。
      actions.push(["unequip","外す"]);
    }
  }

  if(
    item.kind==="weapon" ||
    item.kind==="firearm" ||
    item.magicStaff ||
    window.EFRSpecTables.DETAIL_GEAR_KIND_SET.has(item.kind)
  ){
    actions.push(["detail","詳細"]);
  }

  const amount=
    Number(item.amount||0)>1
      ? " ×"+Number(item.amount)
      : "";

  // アイテムパワー（IP）：競合する装備中アイテムとの差分を色つきで添える。
  // 選択中が装備中そのものなら差分は出さない。
  let ipHtml="";
  const ip=itemPower(item);
  if(ip!==null){
    ipHtml=` / IP ${ip}`;
    const slot=itemStripNaturalSlot(item);
    const equipped=slot?save.equipment?.[slot]:null;
    if(equipped&&equipped!==item){
      const equippedIp=itemPower(equipped);
      if(equippedIp!==null){
        const diff=ip-equippedIp;
        const cls=diff===0
          ? "loadoutDiffSame"
          : diff>0
            ? "loadoutDiffGood"
            : "loadoutDiffBad";
        const sign=diff>0?"+"+diff:String(diff);
        ipHtml+=` <span class="${cls}">(${sign})</span>`;
      }
    }
  }

  strip.innerHTML=`
    <div class="efrItemStripMain">
      ${itemIconMarkup(item,true)}
      <div class="efrItemStripText">
        <strong>${inventoryItemName(item)}${amount}</strong>
        <small>${itemStripStatParts(item).join(" / ")}${ipHtml}</small>
      </div>
    </div>
    <div class="efrItemStripActions">
      ${actions.map(([action,label])=>`
        <button
          type="button"
          data-strip-action="${action}"
        >${label}</button>
      `).join("")}
      <button
        type="button"
        data-strip-action="close"
        aria-label="閉じる"
      >×</button>
    </div>
  `;

  strip.classList.remove("hidden");
  // 選択のたびにスクロールしない（タップで画面が飛ぶため）。
  // ストリップはパネル下端のflex固定で常に見える。
}

const itemStripEl=
  document.getElementById("efrItemStrip");

if(itemStripEl){
  itemStripEl.addEventListener("click",event=>{
    const button=
      event.target.closest("[data-strip-action]");

    if(!button){
      return;
    }

    const selection=itemStripSelectionGet();

    if(!itemStripSelectionValid(selection)){
      return;
    }

    const action=button.dataset.stripAction;
    const item=selection.item;

    if(action==="close"){
      clearItemStripSelection();
      return;
    }

    if(action==="detail"){
      // コンテナ側の品は type:"loot"（バッグ前提の添字）を渡さない。
      // 詳細の表示は item 本体で完結し、パーツ着脱は対象外になる。
      const source=
        selection.surface==="equip"
          ? {type:"equipment",slot:selection.slot}
          : selection.surface==="bag"
            ? {
                type:"loot",
                index:player.loot.indexOf(item)
              }
            : {type:"container"};

      if(
        item.kind==="weapon" ||
        item.kind==="firearm" ||
        item.magicStaff
      ){
        window.EFRHub?.openWeaponDetail?.(
          item,
          source
        );
      }else{
        window.EFRHub?.openItemDetail?.(
          item,
          source
        );
      }

      return;
    }

    let done=false;

    if(action==="collect"){
      done=collectLootItemFromSource(item);
    }else if(action==="bagSwap"){
      done=swapBagWithLootSource(item);
    }else if(action==="equip"){
      done=
        selection.surface==="loot"
          ? equipLootItemFromSource(item)
          : tryEquipSelectedToSlot(
              item,
              itemStripNaturalSlot(item)
            );
    }else if(action==="use"){
      const index=player.loot.indexOf(item);

      if(index>=0){
        useInventoryItem(index);
        done=true;
      }
    }else if(
      action==="quickRegister1" ||
      action==="quickRegister2"
    ){
      done=registerQuickUseSlot(
        Number(action.slice(-1))-1,
        item
      );
    }else if(
      action==="quickClear1" ||
      action==="quickClear2"
    ){
      done=clearQuickUseSlot(Number(action.slice(-1))-1);
    }else if(action==="unequip"){
      done=unequipEquipmentToBag(
        selection.slot,
        null
      );
    }else if(action==="toLoot"){
      done=
        selection.surface==="equip"
          ? returnEquipmentToLootSource(
              selection.slot
            )
          : returnBagItemToLootSource(item);
    }else if(action==="registerKey"){
      const index=player.loot.indexOf(item);

      if(index>=0){
        done=registerInventoryKey(index);
      }
    }else if(action==="weaponUse"){
      toggleWeaponSlot(
        Number(selection.slot.slice(-1))
      );
      done=true;
    }

    if(done){
      clearItemStripSelection();
    }else{
      renderItemStrip();
    }
  });
}

/*
 * アイテムのドラッグ移動（ルート／バッグ／装備間）。
 *
 * Pointer Events で指にゴーストを追従させ、落下先をハイライトする。
 * 閾値（10px）を超えるまではドラッグを開始しないため、通常のタップ
 * （選択・ボタン）は従来どおり動く。実際の移動規則は上の移動関数へ
 * 委譲し、失敗時はゴーストが消えるだけ（スナップバック）で、
 * 理由は各移動関数がログに出す。
 */
const ITEM_DRAG_THRESHOLD_PX=10;

function itemDragSourceAt(target){
  if(!(target instanceof Element)){
    return null;
  }

  // タイル内のボタンはボタンの仕事を優先する。
  if(target.closest("button")){
    return null;
  }

  const lootRow=
    target.closest(
      "#lootContents .efrSlotItem, #lootGearContents .lootItem"
    );

  if(
    lootRow &&
    (
      lootContents.contains(lootRow) ||
      lootGearContents.contains(lootRow)
    )
  ){
    const index=Number(lootRow.dataset.lootIndex);
    const item=openLoot[index];

    if(!item){
      return null;
    }

    const revealedCount=
      openContainer && Array.isArray(openContainer.loot)
        ? Math.max(
            0,
            Math.min(
              openLoot.length,
              Number(openContainer.revealedLootCount)||0
            )
          )
        : openLoot.length;

    if(index>=revealedCount){
      return null;
    }

    return {
      surface:"loot",
      item,
      element:lootRow
    };
  }

  const bagItemEl=
    target.closest(
      "#inventoryContents .efrSlotItem"
    );

  if(
    bagItemEl &&
    inventoryContentsEl.contains(bagItemEl)
  ){
    const index=
      Number(bagItemEl.dataset.gridItemIndex);
    const item=player.loot[index];

    if(!item){
      return null;
    }

    return {
      surface:"bag",
      item,
      element:bagItemEl
    };
  }

  const slotEl=
    target.closest(
      "#equipmentSlots .equipmentSlot"
    );

  if(slotEl && equipmentSlotsEl.contains(slotEl)){
    const slot=slotEl.dataset.equipSlot;
    const item=save.equipment?.[slot];

    if(!item){
      return null;
    }

    return {
      surface:"equip",
      item,
      slot,
      element:slotEl
    };
  }

  return null;
}

function itemDragTargetAt(clientX,clientY,source){
  const el=
    typeof document.elementFromPoint==="function"
      ? document.elementFromPoint(clientX,clientY)
      : null;

  if(!(el instanceof Element)){
    return null;
  }

  const slotEl=
    el.closest("#equipmentSlots .equipmentSlot");

  if(slotEl && equipmentSlotsEl.contains(slotEl)){
    if(source.surface==="equip"){
      return null;
    }

    const slot=slotEl.dataset.equipSlot;
    const natural=
      equipmentSlotForItem(source.item);

    if(!natural){
      return null;
    }

    const compatible=
      natural==="weapon"
        ? (
            slot==="weapon1" ||
            slot==="weapon2"
          )
        : slot===natural;

    return compatible
      ? {type:"equipSlot",slot,element:slotEl}
      : null;
  }

  if(
    openContainer &&
    Array.isArray(openContainer.loot) &&
    (
      source.surface==="bag" ||
      source.surface==="equip"
    ) &&
    el.closest("#lootContents, #lootGearContents") &&
    (
      lootContents.contains(el) ||
      lootGearContents.contains(el)
    )
  ){
    return {
      type:"lootSource",
      element:lootContents
    };
  }

  const cellEl=
    el.closest(
      "#inventoryContents .efrSlotCell"
    );
  const bagArea=
    el.closest("#inventoryContents");

  if(
    bagArea &&
    inventoryContentsEl.contains(bagArea)
  ){
    if(source.surface==="loot"){
      return {
        type:"bagCollect",
        cell:
          cellEl
            ? {
                x:Number(cellEl.dataset.gridCellX),
                y:Number(cellEl.dataset.gridCellY)
              }
            : null,
        element:cellEl || bagArea
      };
    }

    if(source.surface==="equip"){
      return {
        type:"bagFromEquip",
        cell:
          cellEl
            ? {
                x:Number(cellEl.dataset.gridCellX),
                y:Number(cellEl.dataset.gridCellY)
              }
            : null,
        element:cellEl || bagArea
      };
    }

    if(source.surface==="bag" && cellEl){
      return {
        type:"bagMove",
        cell:{
          x:Number(cellEl.dataset.gridCellX),
          y:Number(cellEl.dataset.gridCellY)
        },
        element:cellEl
      };
    }
  }

  return null;
}

function performItemDrop(source,target){
  if(!target){
    return false;
  }

  if(target.type==="equipSlot"){
    return source.surface==="loot"
      ? equipLootItemFromSource(
          source.item,
          target.slot
        )
      : tryEquipSelectedToSlot(
          source.item,
          target.slot
        );
  }

  if(target.type==="bagCollect"){
    return collectLootItemFromSource(
      source.item,
      target.cell
    );
  }

  if(target.type==="bagFromEquip"){
    return unequipEquipmentToBag(
      source.slot,
      target.cell
    );
  }

  if(target.type==="bagMove"){
    const index=player.loot.indexOf(source.item);

    if(index<0){
      return false;
    }

    const moved=!!window.EFRItemOps?.moveWithinGrid?.(
      player.loot,
      player.backpackCapacity,
      index,
      target.cell.x,
      target.cell.y,
      carryGridColumns(),
      carryGridShape()
    );

    if(moved){
      persist();
      renderInventory();
    }

    return moved;
  }

  if(target.type==="lootSource"){
    return source.surface==="equip"
      ? returnEquipmentToLootSource(source.slot)
      : returnBagItemToLootSource(source.item);
  }

  return false;
}

function clearDragCellHighlights(state){
  if(state?.hlGrid){
    state.hlGrid
      .querySelectorAll(".efrCellPlaceable,.efrCellBlocked")
      .forEach(cell=>{
        cell.classList.remove(
          "efrCellPlaceable",
          "efrCellBlocked"
        );
      });
    state.hlGrid=null;
  }
}

/*
 * ドラッグ中のマス表示: ドラッグ中の品をそのマス左上にして
 * 直接置ける（他の品を動かさずに収まる）マスを明るくし、
 * 置けないマスを暗くする。判定は実際の配置判定
 * inventoryGridCanPlace そのものを使う。
 */
function updateDragCellHighlights(state,event){
  const grid=
    inventoryContentsEl?.querySelector(".efrSlotGrid");

  if(!grid || !state.source?.item){
    clearDragCellHighlights(state);
    return;
  }

  const el=
    typeof document.elementFromPoint==="function"
      ? document.elementFromPoint(event.clientX,event.clientY)
      : null;

  if(!el || !grid.contains(el)){
    clearDragCellHighlights(state);
    return;
  }

  if(state.hlGrid===grid){
    return;
  }

  clearDragCellHighlights(state);

  const shape=carryGridShape();
  const columns=carryGridColumns();
  const item=state.source.item;
  const others=
    state.source.surface==="bag"
      ? player.loot.filter(it=>it!==item)
      : player.loot.slice();

  grid.querySelectorAll(".efrSlotCell").forEach(cell=>{
    const ok=inventoryGridCanPlace(
      others,
      item,
      Number(cell.dataset.gridCellX),
      Number(cell.dataset.gridCellY),
      columns,
      player.backpackCapacity,
      shape
    );

    cell.classList.add(
      ok ? "efrCellPlaceable" : "efrCellBlocked"
    );
  });

  state.hlGrid=grid;
}

/*
 * ドラッグ中の端スクロール: バッグ表示エリアの上下端に
 * ポインタがある間スクロールし、下部のマスにもドラッグで
 * 届くようにする（縦1×2が下段へ動かせない問題の対処）。
 */
function autoScrollDragArea(state,event){
  const area=inventoryContentsEl;

  if(!area){
    return;
  }

  const rect=area.getBoundingClientRect();
  const EDGE=30;
  const STEP=14;

  if(
    event.clientX<rect.left ||
    event.clientX>rect.right ||
    event.clientY<rect.top-EDGE ||
    event.clientY>rect.bottom+EDGE
  ){
    return;
  }

  if(event.clientY<rect.top+EDGE){
    area.scrollTop-=STEP;
  }else if(event.clientY>rect.bottom-EDGE){
    area.scrollTop+=STEP;
  }
}

/*
 * ドラッグの駆動は共通エンジン（段5: EFRItemUI.createDragEngine）。
 * ここはレイド面のアダプタ（source/target の解決と面固有の
 * 付帯処理）だけを持つ。落下の実処理は performItemDrop のまま。
 * 終了時は落下処理（再描画を伴う）より先に通常表示へ戻す
 * （onPreDrop）。終了経路は確定・外側リリース・キャンセルの
 * 全てがエンジンを通るため、どの終わり方でもバーの状態は
 * 現在の選択に対する通常表示になる。
 */
if(inventoryPanel){
  const raidDragEngine=
    window.EFRItemUI.createDragEngine({
      root:inventoryPanel,
      capturePointer:true,
      threshold:ITEM_DRAG_THRESHOLD_PX,
      suppressOn:"commit",
      // 長押し詳細（efr_raid_inventory.js）のタイマを止めるため、
      // 開始時に合成 pointercancel をパネルへ送る（エンジン側）。
      cancelLongPressOn:inventoryPanel,
      sourceAt:target=>itemDragSourceAt(target),
      targetAt:(x,y,source)=>itemDragTargetAt(x,y,source),
      onBegin:state=>{
        state.hlGrid=null;
        setItemStripDragging(true);
      },
      onMove:(state,event)=>{
        autoScrollDragArea(state,event);
        updateDragCellHighlights(state,event);
      },
      onPreDrop:state=>{
        setItemStripDragging(false);
        clearDragCellHighlights(state);
      },
      drop:(source,target)=>{
        performItemDrop(source,target);
      }
    });

  // ドラッグ直後の click（選択・装備ボタンの誤発）を抑える。
  inventoryPanel.addEventListener(
    "click",
    event=>{
      if(raidDragEngine.suppressActive()){
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    {capture:true}
  );
}

quickUseBtnEls.forEach((btn,index)=>{
  btn?.addEventListener("click",()=>{
    useQuickUseSlot(index);
  });
});

if(inventoryBtn && inventoryPanel){
function bindInventoryGridEvents(){
  if(!inventoryContentsEl)return;

  const activationGate=
    window.EFRItemUI.activationGate("dedupe");

  const activate=event=>{
    if(
      event.target.closest(
        "button:not(.efrSlotCell)"
      )
    ){
      return;
    }

    if(!activationGate.check(event.type)){
      return;
    }

    if(event.type==="pointerup"){
      event.preventDefault();
    }

    const itemEl=
      event.target.closest(".efrSlotItem");

    if(itemEl){
      const index=Number(
        itemEl.dataset.gridItemIndex
      );

      if(
        Number.isInteger(index) &&
        player.loot[index]
      ){
        // 素早いダブルタップ＝開いているルートへ即戻し
        // （2026-12-18 きりあ）。ルート未開放時は選択のみ。
        const bagItem=player.loot[index];
        const wasSelected=
          itemStripSelectionGet()?.surface==="bag" &&
          itemStripSelectionGet()?.item===bagItem;
        const bagDoubleTap=
          window.EFRItemUI?.doubleTap?.("bag",bagItem);

        if(
          wasSelected &&
          bagDoubleTap &&
          openContainer &&
          Array.isArray(openContainer.loot)
        ){
          if(returnBagItemToLootSource(bagItem)){
            clearItemStripSelection();
          }
          return;
        }

        setItemStripSelection({
          surface:"bag",
          item:player.loot[index],
          moveArmed:true
        });

        inventoryContentsEl
          .querySelectorAll(".efrSlotItem")
          .forEach(el=>{
            el.classList.toggle(
              "efrSelected",
              Number(
                el.dataset.gridItemIndex
              )===index
            );
          });
      }

      return;
    }

    // EFRGrid が無い環境のフォールバック行（.inventoryItem）も
    // グリッド版と同じくタップで選択し、情報バーへ集約する。
    const rowEl=
      event.target.closest(
        ".inventoryItem[data-bag-index]"
      );

    if(rowEl){
      const index=Number(
        rowEl.dataset.bagIndex
      );

      if(
        Number.isInteger(index) &&
        player.loot[index]
      ){
        const bagItem=player.loot[index];
        const wasSelected=
          itemStripSelectionGet()?.surface==="bag" &&
          itemStripSelectionGet()?.item===bagItem;
        const bagDoubleTap=
          window.EFRItemUI?.doubleTap?.("bag",bagItem);

        if(
          wasSelected &&
          bagDoubleTap &&
          openContainer &&
          Array.isArray(openContainer.loot)
        ){
          if(returnBagItemToLootSource(bagItem)){
            clearItemStripSelection();
          }
          return;
        }

        setItemStripSelection({
          surface:"bag",
          item:player.loot[index],
          moveArmed:true
        });

        inventoryContentsEl
          .querySelectorAll(
            ".inventoryItem[data-bag-index]"
          )
          .forEach(el=>{
            el.classList.toggle(
              "efrSelected",
              Number(
                el.dataset.bagIndex
              )===index
            );
          });
      }

      return;
    }

    const cell=
      event.target.closest(".efrSlotCell");

    if(!cell){
      return;
    }

    const tapSelection=itemStripSelectionGet();

    if(
      tapSelection?.surface==="equip" &&
      tapSelection.moveArmed
    ){
      moveSelectedEquipmentToCell(cell);
      return;
    }

    if(
      tapSelection?.surface!=="bag" ||
      !tapSelection.moveArmed
    ){
      return;
    }

    const selectedIndex=
      player.loot.indexOf(tapSelection.item);

    if(selectedIndex<0){
      return;
    }

    const moved=
      window.EFRItemOps?.moveWithinGrid?.(
        player.loot,
        player.backpackCapacity,
        selectedIndex,
        Number(cell.dataset.gridCellX),
        Number(cell.dataset.gridCellY),
        carryGridColumns(),
        carryGridShape()
      );

    if(moved){
      persist();
      // 移動の武装だけを降ろす（バーは開いたまま残す）。
      itemStripSelectionSet({
        surface:"bag",
        item:tapSelection.item,
        moveArmed:false
      });
      renderInventory();
    }
  };

  inventoryContentsEl.addEventListener(
    "pointerup",
    activate,
    {passive:false}
  );

  inventoryContentsEl.addEventListener(
    "click",
    activate
  );
}

bindInventoryGridEvents();

/*
 * 調査画面のセクション開閉（自分のインベントリ／コンテナ）。
 * 開閉状態はセクション要素の class で持つ。renderInventory /
 * renderLootPanel は中身の要素だけを書き換えるため、再描画では
 * 消えず、画面を開いている間は保持される。既定は両方とも開。
 * トグルは見出しのタイトル部分と専用ボタンだけに付け、コンテナの
 * アクションボタン（全回収・調査停止など）や、アイテムのタップ／
 * ドラッグとは判定領域を分ける（誤爆防止）。
 */
function bindRaidInspectCollapse(){
  const sections=[
    document.querySelector(".raidInspectBag"),
    lootPanel
  ];

  for(const section of sections){
    if(!section || section.dataset.efrCollapseBound){
      continue;
    }

    section.dataset.efrCollapseBound="1";

    const button=
      section.querySelector(".efrInspectCollapseBtn");

    const apply=()=>{
      const collapsed=
        section.classList.contains("efrCollapsed");

      if(button){
        button.textContent=collapsed ? "⌄" : "⌃";
        button.setAttribute(
          "aria-expanded",
          collapsed ? "false" : "true"
        );
      }
    };

    section
      .querySelectorAll("[data-collapse-toggle]")
      .forEach(el=>{
        el.addEventListener("click",()=>{
          section.classList.toggle("efrCollapsed");
          apply();
        });
      });

    apply();
  }
}

bindRaidInspectCollapse();

  bindTap(
    inventoryBtn,
    ()=>{
      showInventoryPanel();
    }
  );
}

if(closeInventoryBtn && inventoryPanel){
  bindTap(
    closeInventoryBtn,
    ()=>{
      hideLootPanel();
    }
  );
}

if(raidInspectBackdrop){
  bindTap(
    raidInspectBackdrop,
    ()=>{
      hideLootPanel();
    }
  );
}

if(equipmentSlotsEl){
  equipmentSlotsEl.addEventListener(
    "click",
    event=>{
      if(event.target.closest("button"))return;

      const slotEl=
        event.target.closest(".equipmentSlot");

      if(!slotEl)return;

      const slot=slotEl.dataset.equipSlot;

      if(!slot)return;

      const slotSelection=itemStripSelectionGet();

      if(
        slotSelection?.surface==="bag" &&
        slotSelection.moveArmed
      ){
        const item=slotSelection.item;

        if(
          item &&
          player.loot.includes(item) &&
          tryEquipSelectedToSlot(item,slot)
        ){
          // 装備できた時点で品はバッグを離れるため、選択は
          // 次の描画の妥当性掃除で落ちる。武装だけ先に降ろす。
          itemStripSelectionSet({
            surface:"bag",
            item,
            moveArmed:false
          });
          return;
        }
      }

      const equipped=save.equipment?.[slot];

      // 素早いダブルタップ＝バッグへ即外し（出撃準備側と同じ作法）。
      const equipDoubleTap=
        !!equipped &&
        window.EFRItemUI?.doubleTap?.("equip:"+slot,equipped);

      if(
        equipped &&
        equipDoubleTap &&
        slot!=="backpack" &&
        slotSelection?.surface==="equip" &&
        slotSelection.slot===slot
      ){
        if(unequipEquipmentToBag(slot,null)){
          clearItemStripSelection();
        }
        renderInventory();
        return;
      }

      const nextEquipSlot=
        equipped &&
        !(
          slotSelection?.surface==="equip" &&
          slotSelection.slot===slot
        )
          ? slot
          : null;

      if(equipped && slotSelection?.surface==="bag"){
        // 装備枠のタップでバッグ移動の武装は降りる（従来作法）。
        itemStripSelectionSet({
          surface:"bag",
          item:slotSelection.item,
          moveArmed:false
        });
      }

      if(nextEquipSlot){
        setItemStripSelection({
          surface:"equip",
          slot,
          item:equipped,
          moveArmed:true
        });
      }else if(
        itemStripSelectionGet()?.surface==="equip"
      ){
        clearItemStripSelection();
      }

      renderInventory();
    }
  );
}

/*
 * 探索HUDの武器セル（1枠）をタップして武器を切り替える。
 * セルには今使っている武器を表示し、data-weapon-slot には
 * 「次に切り替わる方」の番号が毎フレーム入るため、タップする度に
 * 武器1⇔武器2が切り替わる。clickだけを使う（pointerupは使わない）：
 * 攻撃ボタンのスライド中に指がHUDセルの上を通って離れても、clickは
 * down先とup先の共通祖先にしか発火しないため、武器セルには届かない。
 * HUDは.controlsの外なのでbeginEFRLookの対象にもならない。空き
 * スロットへの切り替えも許可する（素手扱いで攻撃が成立するため）。
 * リロード表示はefr_expansion.jsのinstallControlsが100msごとに
 * 更新するため連動する。
 */
const raidHudEl=document.querySelector("#raidPanel .hud");

if(raidHudEl){
  raidHudEl.addEventListener("click",event=>{
    const cell=event.target.closest("[data-weapon-slot]");

    if(!cell || !raidHudEl.contains(cell))return;

    toggleWeaponSlot(Number(cell.dataset.weaponSlot));
  });
}

// バッグタイル内の旧ボタン（data-equip-item / data-use-item /
// data-store-key）への委譲ハンドラは廃止した。タイルは表示専用に
// なり、装備・使用・保管は情報バー（data-strip-action）へ集約済み。

function itemLabel(item){
  if(typeof item==="string")return item;
  return item?.name || item?.type || "不明なアイテム";
}

// （efr_loot.js へ移動: loot: rarity / catalogLootItem / EXPANDED_LOOT_POOLS / VALUABLE_ITEMS / container profiles / enemy gear / generateContainerLoot）

function clearLootRevealTimer(){
  if(lootRevealTimer){
    clearInterval(lootRevealTimer);
    lootRevealTimer=null;
  }
}

function startLootReveal(source){
  clearLootRevealTimer();

  if(!source || !Array.isArray(source.loot) || lootRevealPaused){
    return;
  }

  if(!Number.isFinite(Number(source.revealedLootCount))){
    source.revealedLootCount=0;
  }

  const total=lootViewItems(source).length;

  if(source.revealedLootCount>=total){
    source.revealedLootCount=total;
    return;
  }

  // 盗賊：コンテナ開封開始でXP。どの敵にも検知されていない場合は追加。
  awardJobActionXP("lootReveal");
  if(
    enemies.every(
      e=>!e || e.dead || (Number(e.detection)||0)<1
    )
  ){
    awardJobActionXP("lootRevealUndetected");
  }

  let revealAccumulator=0;

  lootRevealTimer=setInterval(()=>{
    if(openContainer!==source || lootRevealPaused){
      clearLootRevealTimer();
      return;
    }

    const current=Number(source.revealedLootCount)||0;
    const currentTotal=lootViewItems(source).length;

    if(current>=currentTotal){
      source.revealedLootCount=currentTotal;
      clearLootRevealTimer();
      renderLootPanel();
      return;
    }

    /*
     * 通常:
     *   500ms tick × 2 = 1 item / 1.0 sec
     *
     * 高速調査:
     *   500ms tick × 1 = 1 item / 0.5 sec
     *
     * petFastInspectTimerを毎tick参照するため、
     * 調査途中で能力が発動・終了してもruntimeと一致する。
     */
    revealAccumulator+=
      ((player.petFastInspectTimer||0)>0 ? 1 : .5)*
      (1+(jobWheelEffects().revealSpeedAdd||0));

    if(revealAccumulator<1){
      return;
    }

    revealAccumulator-=1;

    const next=Math.min(
      currentTotal,
      current+1
    );

    if(next!==current){
      source.revealedLootCount=next;
      persist();
      renderLootPanel();
      autoCollectRevealedLoot();
    }

    if(next>=currentTotal){
      clearLootRevealTimer();
    }
  },500);
}

function searchContainer(container){
  if(container.explosive){
    logMessage("燃料ドラム（撃つと爆発）");
    return;
  }
  if(!container.searched){
    container.searched=true;
    generateContainerLoot(container);

    if(!Number.isFinite(Number(container.revealedLootCount))){
      container.revealedLootCount=0;
    }

    window.EFRPet?.onLootInspect?.(
      container,
      "container"
    );
  }

  openContainer=container;
  openLoot=lootViewItems(container);

  showLootPanel(container.type);
  startLootReveal(container);
}

function openRaidInspectModal(){
  inventoryPanel.classList.remove("hidden");
  inventoryPanel.setAttribute("aria-hidden","false");
}

/*
 * 調査画面の4分割レイアウト用クラス同期。
 * 上段＝自分（左:装備 右:バッグ）、下段＝相手（左:敵の装備
 * 右:敵のバッグの中身／コンテナ）。コンテナには装備側が無い
 * ので、その場合は下段を中身が横幅いっぱいに使う。
 */
function syncInspectLayoutClasses(){
  const grid=document.querySelector(
    "#inventoryPanel .raidInspectGrid"
  );

  if(!grid)return;

  const lootOpen=
    !!lootPanel &&
    !lootPanel.classList.contains("hidden");

  const gearOpen=
    !!lootGearPanel &&
    !lootGearPanel.classList.contains("hidden");

  grid.classList.toggle("efrLootOpen",lootOpen);
  grid.classList.toggle("efrGearOpen",gearOpen);
}

function showInventoryPanel(){
  clearLootRevealTimer();
  lootRevealPaused=false;
  openContainer=null;
  openLoot=[];
  lootPanel.classList.add("hidden");
  lootGearPanel.classList.add("hidden");

  if(raidInspectTitle){
    raidInspectTitle.textContent="探索インベントリ";
  }

  openRaidInspectModal();
  syncInspectLayoutClasses();
  renderInventory();
}

function showLootPanel(title){
  clearLootRevealTimer();
  lootRevealPaused=false;

  // ルート先は死体でもコンテナでも「調査する対象」ではなく
  // 戦利品として出す（きりあの指定）。タイトルは一律「戦利品」
  // で、名前は中身の見出し側（renderLootPanel）に出す。
  if(raidInspectTitle){
    raidInspectTitle.textContent="戦利品";
  }

  openRaidInspectModal();
  lootPanel.classList.remove("hidden");

  // 見出しは名前だけ（「車」「部品棚」で通じる。「○○の中身」の
  // 接尾は付けない。2026-12-12 きりあ）。
  lootTitle.textContent=title;
  renderInventory();
  renderLootPanel();
  autoCollectRevealedLoot();

  if(openContainer && Array.isArray(openContainer.loot)){
    startLootReveal(openContainer);
  }
}

function hideContainerPanel(){
  clearLootRevealTimer();
  lootRevealPaused=false;

  lootPanel.classList.add("hidden");
  lootGearPanel.classList.add("hidden");
  syncInspectLayoutClasses();

  if(raidInspectTitle){
    raidInspectTitle.textContent="探索インベントリ";
  }

  openContainer=null;
  openLoot=[];

  renderInventory();
}

function hideLootPanel(){
  clearLootRevealTimer();
  lootRevealPaused=false;

  lootPanel.classList.add("hidden");
  lootGearPanel.classList.add("hidden");
  syncInspectLayoutClasses();
  inventoryPanel.classList.add("hidden");
  inventoryPanel.setAttribute("aria-hidden","true");

  if(raidInspectTitle){
    raidInspectTitle.textContent="探索インベントリ";
  }

  openContainer=null;
  openLoot=[];
}

/*
 * ルート表示用の展開リスト。バッグの中身（item.contents）は
 * バッグの直後に並べる。openLoot は常にこの形で持ち、調査の
 * 判明カウント（revealedLootCount）もこの展開後の件数で数える。
 */
function lootViewItems(container){
  const view=[];

  if(!container || !Array.isArray(container.loot)){
    return view;
  }

  for(const item of container.loot){
    if(!item)continue;

    view.push(item);

    if(Array.isArray(item.contents)){
      for(const inner of item.contents){
        if(inner)view.push(inner);
      }
    }
  }

  return view;
}

// その品がルート先のどのバッグの中身か（直下の品なら null）。
function findBagOwner(container,item){
  if(!container || !Array.isArray(container.loot)){
    return null;
  }

  for(const entry of container.loot){
    if(
      entry &&
      Array.isArray(entry.contents) &&
      entry.contents.includes(item)
    ){
      return entry;
    }
  }

  return null;
}

/*
 * その品が、ルート先の敵が装備していたバッグそのものか。
 * 死体は敵オブジェクト自身で、装備バッグは loot の直下に
 * gear.backpack と同一参照で置かれる（復元後は印で判定する）。
 * バッグの中身にある品や、コンテナ内のあり物のバッグは対象外。
 */
function isEnemyWornBag(source,item){
  if(
    !source ||
    !item ||
    item.kind!=="backpack" ||
    !(source.dead===true||source.corpse===true) ||
    !Array.isArray(source.loot) ||
    !source.loot.includes(item)
  ){
    return false;
  }

  return item===source.gear?.backpack||item.enemyWornBag===true;
}

/*
 * その品が、ルート先の敵が身につけていた装備そのものか。
 * 装備バッグは isEnemyWornBag 側で判定し、ここでは "backpack" を
 * 返す。死体の直下の品だけが対象で、バッグの中身やポケットの品
 * （死体プロファイルの抽選で出た装備品を含む）は対象外。
 * 参照同一性が崩れるスナップショット復元後は、enemyGearLootItems
 * が付けた enemyGearSlot の印で判定する。
 */
function enemyGearSlotFor(source,item){
  if(
    !source ||
    !item ||
    !(source.dead===true||source.corpse===true) ||
    !Array.isArray(source.loot) ||
    !source.loot.includes(item)
  ){
    return null;
  }

  if(isEnemyWornBag(source,item)){
    return "backpack";
  }

  const gear=source.gear;

  if(gear){
    if(gear.weapon && gear.weapon===item){
      return "weapon";
    }

    for(const slot of window.EFRSpecTables.ARMOR_SLOTS){
      if(gear.armor?.[slot]===item){
        return slot;
      }
    }
  }

  const marked=item.enemyGearSlot;

  if(
    marked==="weapon" ||
    marked==="head" ||
    marked==="chest" ||
    marked==="legs"
  ){
    return marked;
  }

  return null;
}

/*
 * 調査画面の表示グループ（敵の死体のみ）。
 * "gear"=敵の装備、"bag"=装備バッグの中身、"other"=それ以外
 * （ポケットの品）。死体でないルート先では null を返し、従来の
 * 一括表示にする。
 */
function lootGroupKeyFor(source,item,wornBag){
  if(enemyGearSlotFor(source,item)){
    return "gear";
  }

  if(
    wornBag &&
    findBagOwner(source,item)===wornBag
  ){
    return "bag";
  }

  if(
    source &&
    (source.dead===true||source.corpse===true)
  ){
    return "other";
  }

  return null;
}

/*
 * バッグ単体で持ち去る（回収・装備）時は、中身はその場に残す。
 * 中身をルート先の直下の品として並べ直し、バッグは空にする
 * （従来「バッグと中身は別々に出る」挙動と等価）。
 * openLoot 側では中身は既にバッグの後ろに並んでいるため、
 * バッグの行だけが呼び出し側で取り除かれれば表示は一致する。
 */
function detachBagContentsToSource(bag){
  if(
    !openContainer ||
    !Array.isArray(openContainer.loot) ||
    !bag ||
    !Array.isArray(bag.contents) ||
    !bag.contents.length
  ){
    return;
  }

  const contents=bag.contents.filter(Boolean);

  delete bag.contents;

  for(const inner of contents){
    openContainer.loot.push(inner);
  }
}

function removeLootFromSource(item){
  if(!openContainer || !Array.isArray(openContainer.loot)){
    return;
  }

  const index=openContainer.loot.indexOf(item);

  if(index>=0){
    openContainer.loot.splice(index,1);

    // ルート先から持ち去られたバッグは「敵の装備バッグ」では
    // なくなる（回収・一括回収の共通の出口）。
    if(item?.kind==="backpack"){
      delete item.enemyWornBag;
    }

    // 敵装備の印も、ルート先を離れたら消す。
    delete item.enemyGearSlot;

    return;
  }

  // バッグの中身はバッグ側から取り除く。
  const owner=findBagOwner(openContainer,item);

  if(owner){
    const innerIndex=owner.contents.indexOf(item);

    if(innerIndex>=0){
      owner.contents.splice(innerIndex,1);
    }
  }
}

function lootRarityLabel(item){
  const rarity=Number(item?.rarity);

  if(!Number.isFinite(rarity) || rarity<1){
    return "";
  }

  const names=[
    "コモン",
    "アンコモン",
    "レア",
    "エピック",
    "レジェンダリー"
  ];

  return names[
    Math.min(
      names.length-1,
      Math.max(0,Math.round(rarity)-1)
    )
  ];
}

/*
 * 敵の装備と自分の対応装備の能力差（総合力 itemPower の差）を
 * 示す小さな ▲▼ 要素。武器は使用中の武器、防具は同部位と比べる。
 * 自分が未装備なら相手の総合力そのままを ▲ で出す。
 */
function gearPowerDiffElement(item){
  if(!item){
    return null;
  }

  let mine;

  if(
    item.kind==="weapon" ||
    item.kind==="firearm" ||
    item.magicStaff
  ){
    mine=save.equipment?.["weapon"+activeWeaponSlot] || null;
  }else if(item.kind==="armor" && item.slotType){
    mine=save.equipment?.[item.slotType] || null;
  }else{
    return null;
  }

  const enemyPower=itemPower(item);

  if(enemyPower===null || enemyPower===undefined){
    return null;
  }

  const myPower=mine ? itemPower(mine) : 0;

  if(myPower===null || myPower===undefined){
    return null;
  }

  const diff=Math.round(enemyPower)-Math.round(myPower);
  const el=document.createElement("span");

  el.className=
    "efrGearDiff "+
    (diff>0
      ? "efrGearDiffUp"
      : diff<0
        ? "efrGearDiffDown"
        : "efrGearDiffEven");
  el.textContent=
    diff>0
      ? `▲${diff}`
      : diff<0
        ? `▼${-diff}`
        : "±0";
  el.title=
    `自分の装備との能力差（総合力 ${Math.round(enemyPower)} vs ${Math.round(myPower)}）`;

  return el;
}

function renderLootPanel(){
  lootContents.innerHTML="";
  lootGearContents.innerHTML="";

  const progressiveSource=
    !!openContainer &&
    Array.isArray(openContainer.loot);

  /*
   * 敵の死体では、装備とバッグの中身を分けて出す（プレイヤー側の
   * ステータス／バッグの分かれ方に合わせる）。振り分けは表示だけ
   * で、openLoot の並び・判明カウント・回収規則は従来どおり。
   * 装備が1品も無い死体と、死体以外のルート先は従来の一括表示。
   */
  const corpseSource=
    progressiveSource &&
    (openContainer.dead===true||openContainer.corpse===true)
      ? openContainer
      : null;

  const wornBag=corpseSource
    ? openContainer.loot.find(
        item=>isEnemyWornBag(openContainer,item)
      ) || null
    : null;

  const groupKeys=openLoot.map(item=>
    corpseSource
      ? lootGroupKeyFor(openContainer,item,wornBag)
      : null
  );

  const grouped=
    !!corpseSource &&
    groupKeys.some(key=>key==="gear");

  if(!grouped){
    groupKeys.fill(null);
  }

  // 4分割レイアウト: 敵の装備は左下の専用区画へ出す。
  // 装備の無い死体とコンテナ（箱）は従来どおり下段いっぱい。
  const gearVisible=
    grouped &&
    groupKeys.some(key=>key==="gear");

  lootGearPanel.classList.toggle("hidden",!gearVisible);

  if(lootGearCount){
    lootGearCount.textContent=
      gearVisible
        ? groupKeys.filter(key=>key==="gear").length+"品"
        : "";
  }

  // 相手の名前は中身の見出しへ寄せる（境目バーは廃止）。
  // 名前を持つルート先（死体・命名コンテナ）は名前だけ、
  // 無い場合は showLootPanel が入れた種別名の見出しのまま。
  if(lootTitle && openContainer && openContainer.name){
    lootTitle.textContent=String(openContainer.name);
  }

  syncInspectLayoutClasses();

  lootContents.classList.toggle(
    "efrLootGrid",
    progressiveSource && !grouped
  );

  lootContents.classList.toggle(
    "efrLootGrouped",
    grouped
  );

  const total=openLoot.length;

  const revealedCount=progressiveSource
    ? Math.max(
        0,
        Math.min(
          total,
          Number(openContainer.revealedLootCount)||0
        )
      )
    : total;

  // 空の時は文字を出さず、何も無いグリッドだけを見せる。
  lootStatus.textContent=
    total<=0
      ? ""
      : progressiveSource
        ? (
            revealedCount>=total
              ? "調査完了 "+total+"/"+total
              : (lootRevealPaused ? "調査停止 " : "調査中 ")+
                revealedCount+"/"+total
          )
        : "即時回収";

  lootPauseBtn.disabled=
    !progressiveSource ||
    revealedCount>=total;

  lootPauseBtn.textContent=
    lootRevealPaused
      ? "調査再開"
      : "調査停止";

  const canCollectCount=openLoot.reduce(
    (count,item,index)=>{
      const revealed=
        !progressiveSource ||
        index<revealedCount;

      return count+
        (revealed && backpackCanFit(item) ? 1 : 0);
    },
    0
  );

  lootCollectAllBtn.disabled=
    canCollectCount<=0;

  // 判明済みの品が1つもバッグに入らない時は、ボタンが無効になる
  // だけでは理由が伝わらない（個別タップ側は logMessage で
  // 「バッグに空きがなくて回収できません」と出す）。状態表示に
  // 理由を載せて、黙って何も起きない状態にしない。
  if(
    total>0 &&
    revealedCount>0 &&
    canCollectCount<=0
  ){
    lootStatus.textContent+="（バッグに入りません）";
  }

  if(lootAutoCollectBtn){
    const threshold=autoCollectThreshold();

    lootAutoCollectBtn.textContent=
      threshold===null
        ? "自動：OFF"
        : `自動：${threshold}G以上`;
  }

  const lootValueTotalEl=
    document.getElementById("lootValueTotal");

  if(lootValueTotalEl){
    let revealedValue=0;

    openLoot.forEach((item,index)=>{
      if(!progressiveSource || index<revealedCount){
        revealedValue+=lootItemValue(item);
      }
    });

    lootValueTotalEl.textContent=
      revealedValue>0
        ? `判明分 ${revealedValue}G`
        : "";
  }

  if(!openLoot.length){
    lootContents.innerHTML="";
    return;
  }

  // ルートタイルの選択バインド（通常タイルとバッググリッド内の
  // タイルで共用）。
  const bindLootTileSelection=(el,item)=>{
    el.addEventListener("click",()=>{
      // 素早いダブルタップ＝バッグへ即回収（2026-12-18 きりあ）。
      // 1回目は選択、ゆっくりした再タップは選択のまま。
      const wasSelected=
        itemStripSelectionGet()?.surface==="loot" &&
        itemStripSelectionGet()?.item===item;
      const lootDoubleTap=
        window.EFRItemUI?.doubleTap?.("loot",item);

      if(wasSelected && lootDoubleTap){
        if(collectLootItemFromSource(item)){
          clearItemStripSelection();
        }else{
          renderItemStrip();
        }
        return;
      }

      setItemStripSelection({
        surface:"loot",
        item
      });

      [lootContents,lootGearContents].forEach(area=>{
        area
          .querySelectorAll(
            ".lootItem.efrSelected, .efrSlotItem.efrSelected"
          )
          .forEach(other=>{
            other.classList.remove("efrSelected");
          });
      });

      el.classList.add("efrSelected");
    });
  };

  // グループ表示の時は、行の受け皿（見出し＋グリッド）を先に用意
  // する。行そのものの作りは一括表示と完全に同じ。
  // 見出しは名前だけに絞る（バッグの中身はバッグ名、所持品は
  // その語だけ。形で意味が通る説明字幕は付けない）。
  const groupGrids={};

  if(grouped){
    const groupDefs=[
      ["gear","",""],
      ["bag",wornBag ? String(wornBag.name||"") : "",""],
      ["other","所持品",""]
    ];

    for(const [key,label,sub] of groupDefs){
      const memberCount=groupKeys.filter(
        groupKey=>groupKey===key
      ).length;

      if(!memberCount)continue;

      const group=document.createElement("div");

      group.className="efrLootGroup";
      group.dataset.lootGroup=key;

      const head=document.createElement("div");

      head.className="efrLootGroupHead";

      const title=document.createElement("strong");

      title.textContent=label;
      head.appendChild(title);

      if(sub){
        const subEl=document.createElement("small");

        subEl.textContent=sub;
        head.appendChild(subEl);
      }

      const count=document.createElement("span");

      count.className="efrLootGroupCount";
      count.textContent=memberCount+"品";
      head.appendChild(count);

      const grid=document.createElement("div");

      // バッグの中身は汎用のフローグリッドではなく、そのバッグ
      // 自身のグリッドで描く（下の bagGridOk の描画で中身を入れる）。
      grid.className=
        key==="bag"
          ? "efrLootGroupGrid efrLootBagGridHost"
          : "efrLootGroupGrid efrLootGrid";

      if(key==="gear"){
        // 装備グループは区画側（スロット列＋品数）で読めるため、
        // グループ見出しは付けない。
        // A案: 装備はグリッドでなく縦帯のスロット列で出す。
        grid.className="efrGearSlotList";
        group.appendChild(grid);
        lootGearContents.appendChild(group);
      }else{
        group.appendChild(head);
        group.appendChild(grid);
        lootContents.appendChild(group);
      }

      groupGrids[key]=grid;
    }
  }

  // バッグの中身は、そのバッグ自身のグリッド（形状・容量）で描く
  // （プレイヤーのバッグと同じ EFRGrid.render）。タイルの素性
  // （data-loot-index 等）と選択・判明マスクは描画後に付け直し、
  // 他のルートタイルと揃える。失敗時は従来のフロー表示へ倒す。
  let bagGridOk=false;

  if(grouped && wornBag && groupGrids.bag){
    const bagEntries=[];

    openLoot.forEach((item,index)=>{
      if(groupKeys[index]==="bag"){
        bagEntries.push({item,index});
      }
    });

    const bagShape=enemyBagGridShape(wornBag);

    if(bagEntries.length && bagShape && window.EFRGrid){
      try{
        const rendered=window.EFRGrid.render(
          bagEntries.map(entry=>entry.item),
          bagShape.count,
          (item,i)=>{
            const openIndex=bagEntries[i].index;
            const itemRevealed=
              !progressiveSource || openIndex<revealedCount;

            return `
              <div class="efrSlotItemBody">
                ${window.EFRItemUI.cellCore(item,{revealed:itemRevealed})}
              </div>
            `;
          },
          {
            shape:bagShape,
            indexMap:bagEntries.map(entry=>entry.index)
          }
        );

        groupGrids.bag.innerHTML=rendered.html;
        bagGridOk=true;

        groupGrids.bag
          .querySelectorAll(".efrSlotItem")
          .forEach(article=>{
            const openIndex=Number(article.dataset.gridItemIndex);
            const entry=bagEntries.find(
              candidate=>candidate.index===openIndex
            );

            if(!entry)return;

            const itemRevealed=
              !progressiveSource || openIndex<revealedCount;

            article.dataset.lootIndex=String(openIndex);
            article.dataset.surface="loot";
            article.classList.add("efrLootCell");

            if(!itemRevealed)return;

            article.classList.add(
              "efrLootIdentified",
              "efrLootTappable"
            );

            const rarity=Number(entry.item?.rarity);

            if(
              Number.isFinite(rarity) &&
              rarity>=1 &&
              rarity<=5
            ){
              const normalizedRarity=Math.round(rarity);

              article.classList.add(
                "efrLootRarity"+normalizedRarity
              );
              article.dataset.lootRarity=
                String(normalizedRarity);
            }

            const stripSel=itemStripSelectionGet();

            if(
              stripSel?.surface==="loot" &&
              stripSel.item===entry.item
            ){
              article.classList.add("efrSelected");
            }

            bindLootTileSelection(article,entry.item);
          });
      }catch(_){
        groupGrids.bag.innerHTML="";
        bagGridOk=false;
      }
    }
  }

  // 敵の装備カードは、プレイヤーの装備列と同じスロット並び
  // （頭・胴・脚・武器・バッグ）で出すため、カードの生成時は
  // スロットごとに保持だけして、後で順番に組み立てる。
  const gearRowBySlot={};

  // 敵の装備スロットのラベル（プレイヤー側の装備列と同じ文言）。
  const gearSlotLabels={
    head:"頭",
    chest:"胴",
    legs:"脚",
    weapon:"主",
    backpack:"鞄"
  };

  openLoot.forEach((item,index)=>{
    // バッグの中身はバッグ自身のグリッド側で描画済み。
    if(grouped && groupKeys[index]==="bag" && bagGridOk){
      return;
    }

    const row=document.createElement("div");

    const revealed=
      !progressiveSource ||
      index<revealedCount;

    const gearRow=
      grouped && groupKeys[index]==="gear";

    // 段8: コンテナ／バッグの中身／所持品のタイルは共有タイル
    // 部品（.efrSlotItem＋cellCore）へ寄せる。死体の装備だけは
    // スロット列の見せ方を保つ（装備はグリッドに一緒くたに
    // しない）。装備カードの構造・寸法はプレイヤーの装備列
    // （.equipmentSlot）と同じにする。
    // 未判明タイルは cellCore の revealed:false で正体を隠す。
    if(gearRow){
      row.className=progressiveSource
        ? "lootItem efrLootCell efrGearSlotRow equipmentSlot"
        : "lootItem efrGearSlotRow equipmentSlot";
    }else{
      row.className=progressiveSource
        ? "efrSlotItem efrLootCell"
        : "efrSlotItem";
      row.dataset.surface="loot";
      row.dataset.gridItemIndex=String(index);
    }

    row.dataset.lootIndex=String(index);

    const info=document.createElement("div");

    if(gearRow){
      // プレイヤーの装備スロットと同じ構造（ラベル＋アイコン、
      // アイコンが上・ラベルが下）で組み立てる。スロット判定が
      // 崩れた装備行はラベル無し（アイコンのみ）で出す。
      const gearSlot=enemyGearSlotFor(openContainer,item);

      info.className="equipmentSlotLabel";

      if(gearSlot && gearSlotLabels[gearSlot]){
        const nameEl=document.createElement("span");

        nameEl.className="equipmentSlotName";
        nameEl.textContent=gearSlotLabels[gearSlot];
        info.appendChild(nameEl);
      }

      info.insertAdjacentHTML(
        "beforeend",
        itemIconMarkup(item,revealed)
      );
    }else{
      info.className="efrSlotItemBody";
      info.innerHTML=
        window.EFRItemUI.cellCore(item,{revealed});
    }

    const lootSize=
      window.EFRGrid?.size?.(item) ||
      [1,1];

    row.style.setProperty(
      "--loot-grid-w",
      String(lootSize[0])
    );

    row.style.setProperty(
      "--loot-grid-h",
      String(lootSize[1])
    );

    if(progressiveSource){
      row.style.gridColumn=
        "span "+
        Math.max(
          1,
          Math.min(6,Number(lootSize[0])||1)
        );

      row.style.gridRow=
        "span "+
        Math.max(
          1,
          Math.min(6,Number(lootSize[1])||1)
        );
    }

    const rarity=Number(item?.rarity);

    if(revealed){
      row.classList.add("efrLootIdentified");
    }

    if(
      revealed &&
      Number.isFinite(rarity) &&
      rarity>=1 &&
      rarity<=5
    ){
      const normalizedRarity=
        Math.round(rarity);

      row.classList.add(
        "efrLootRarity"+normalizedRarity
      );

      row.dataset.lootRarity=
        String(normalizedRarity);
    }

    if(revealed){
      row.classList.add("efrLootTappable");

      const stripSel=itemStripSelectionGet();

      if(
        stripSel?.surface==="loot" &&
        stripSel.item===item
      ){
        row.classList.add("efrSelected");
      }

      // タイルは表示専用。タップ＝選択して情報バーを出し、
      // アクション（回収・装備）は情報バー側に集約する。
      bindLootTileSelection(row,item);
    }

    if(revealed && openContainer){
      if(
        Array.isArray(item.contents) &&
        item.contents.length
      ){
        const badge=document.createElement("b");

        badge.className="efrSlotAmount";
        badge.textContent="中身"+item.contents.length;
        info.appendChild(badge);
      }else if(!grouped && findBagOwner(openContainer,item)){
        // グループ表示ではバッグ名の見出しが同じ役をするため、
        // バッジは付けない。
        row.classList.add("efrLootInBag");

        const badge=document.createElement("b");

        badge.className="efrSlotAmount";
        badge.textContent="バッグ内";
        info.appendChild(badge);
      }
    }

    row.appendChild(info);

    // 敵の装備（武器・防具）には、自分の対応装備との能力差を
    // 小さく ▲▼ で出す（総合力 itemPower の差）。
    if(
      revealed &&
      grouped &&
      groupKeys[index]==="gear"
    ){
      const diffEl=gearPowerDiffElement(item);

      if(diffEl){
        row.appendChild(diffEl);
      }
    }

    if(grouped && groupKeys[index]==="gear"){
      // 装備行はスロット順に並べ直すため、ここでは保持だけする
      // （スロット判定が崩れた行は従来どおりその場で出す）。
      const slot=enemyGearSlotFor(openContainer,item);

      if(slot && !gearRowBySlot[slot]){
        gearRowBySlot[slot]=row;
      }else if(groupGrids.gear){
        groupGrids.gear.appendChild(row);
      }
    }else{
      const targetGrid=
        grouped
          ? groupGrids[groupKeys[index]]
          : null;

      (targetGrid||lootContents).appendChild(row);
    }
  });

  // 敵の装備列をスロット順（頭・胴・脚・武器・バッグ）に
  // 組み立てる。品のあるスロットはそのカード（未判明なら
  // 未判明のまま＝有無を漏らさない）、本当に空のスロットは
  // プレイヤー側と同じ空きカード（.equipmentSlot の空き表現：
  // シルエット＋ラベル＋破線枠）を置く。
  if(grouped && groupGrids.gear){
    const gearSlotOrder=[
      "head",
      "chest",
      "legs",
      "weapon",
      "backpack"
    ];

    for(const slot of gearSlotOrder){
      const row=gearRowBySlot[slot];

      if(row){
        groupGrids.gear.appendChild(row);
        continue;
      }

      const empty=document.createElement("div");

      empty.className="efrGearSlotRow efrGearSlotEmpty equipmentSlot";
      empty.dataset.gearSlot=slot;
      empty.innerHTML=`
        <span class="equipmentSlotLabel">
          <span class="equipmentSlotName">${gearSlotLabels[slot]}</span>
        </span>
      `;

      groupGrids.gear.appendChild(empty);
    }
  }

  window.EFRPet?.mountPetIcons?.(lootPanel);

  refreshItemStripValidity();
}

function autoCollectThreshold(){
  const value=Number(save?.autoCollectMinValue);

  return Number.isFinite(value) && value>0
    ? Math.floor(value)
    : null;
}

function lootItemValue(item){
  return window.EFRBaseCore?.itemSellPrice?.(item) ??
    Math.max(0,Number(item?.baseValue||0));
}

// バッグ内アイテムの合計売却価格（持ち帰り見込み額）
function backpackLootTotalValue(){
  return (player.loot||[]).reduce(
    (sum,item)=>sum+lootItemValue(item),
    0
  );
}

let autoCollectRunning=false;

function autoCollectRevealedLoot(){
  const threshold=autoCollectThreshold();

  if(threshold===null || autoCollectRunning){
    return;
  }

  if(!openContainer || !openLoot.length){
    return;
  }

  autoCollectRunning=true;

  try{
    const collected=collectRevealedLoot(threshold);

    if(collected>0){
      logMessage(
        `自動回収：${collected}個のアイテムを回収しました`
      );
    }
  }finally{
    autoCollectRunning=false;
  }
}

function collectRevealedLoot(minValue=0){
  if(
    !openContainer ||
    !Array.isArray(openContainer.loot) ||
    !openLoot.length
  ){
    return;
  }

  const revealedCount=Math.max(
    0,
    Math.min(
      openLoot.length,
      Number(openContainer.revealedLootCount)||0
    )
  );

  let collected=0;

  for(let i=openLoot.length-1;i>=0;i--){
    if(i>=revealedCount)continue;

    const item=openLoot[i];

    if(!backpackCanFit(item))continue;

    if(minValue>0 && lootItemValue(item)<minValue)continue;

    // バッグ単体の回収では中身はその場に残す。
    if(item.kind==="backpack"){
      detachBagContentsToSource(item);

      // 回収で死体から離れる印は、クローン前に消す
      // （collectLootItemFromSource と同じ）。
      delete item.enemyWornBag;
    }

    // 敵装備の印も、クローン前に消す（同上）。
    delete item.enemyGearSlot;

    if(addToBackpack(item)){
      removeLootFromSource(item);
      openLoot.splice(i,1);
      openContainer.revealedLootCount=Math.max(
        0,
        (Number(openContainer.revealedLootCount)||0)-1
      );
      collected++;
    }
  }

  if(collected>0){
    persist();
    renderInventory();
  }

  renderLootPanel();

  return collected;
}

function collectFloorItem(item){
  if(!backpackCanFit(item)){
    interactBtn.textContent="バックパックが満杯";
    logMessage("バックパックが満杯です");
    return;
  }

  if(addToBackpack(item)){
    item.taken=true;
    interactionTarget=null;
    persist();
  }
}

/*
 * 死体への追加ドロップ（夜光石・強個体のレア素材など）の置き場。
 * 装備のある死体では持ち物の規則に従う: 装備バッグの中へ入れ、
 * バッグの無い死体はポケット分まで。どちらにも入らなければ
 * 生成しない。装備の無い死体（ボス・変異体など）は従来どおり
 * 死体の直下に置く。置けたら true を返す。
 */
function addCorpseCarriedItem(corpse,item){
  if(!corpse||!item||!Array.isArray(corpse.loot))return false;

  if(!corpse.gear){
    corpse.loot.push(item);
    return true;
  }

  const wornBag=corpse.loot.find(
    entry=>isEnemyWornBag(corpse,entry)
  )||null;

  if(wornBag){
    return placeItemsIntoEnemyBag(wornBag,[item]).length>0;
  }

  const looseBelongings=corpse.loot.filter(
    entry=>!enemyGearSlotFor(corpse,entry)
  );
  const shape=rectGridShape(
    EFR_POCKET_GRID_COLUMNS,
    CORPSE_POCKET_CELLS
  );
  const trial=[...looseBelongings,item];

  if(!inventoryGridPack(trial,shape.count,shape.cols,shape)){
    return false;
  }

  corpse.loot.push(item);
  return true;
}

function collectCorpse(corpse){
  if(!Array.isArray(corpse.loot)){
    generateContainerLoot(corpse);
  }

  window.EFRContamination?.decorateCorpse?.(corpse);

  /* 夜の探索で倒した敵は、夜光石を落とすことがある（夜間限定素材）。 */
  if(
    raidIsNight()&&
    !corpse.efrNightBonusGranted&&
    Array.isArray(corpse.loot)
  ){
    corpse.efrNightBonusGranted=true;
    if(Math.random()<.25){
      addCorpseCarriedItem(corpse,{
        name:"夜光石",
        kind:"material",
        amount:1,
        rarity:3,
        value:0,
        slots:1,
        gridW:1,
        gridH:1,
        weight:.3
      });
    }
  }

  /* 強個体の死体は、レア素材を持っていることがある。 */
  if(
    corpse.elite &&
    !corpse.efrEliteBonusGranted &&
    Array.isArray(corpse.loot)
  ){
    corpse.efrEliteBonusGranted=true;
    // 固有行動に対応する行動パーツを低確率で落とす（店では売らない）。
    if(Math.random()<.25){
      const partByAction={
        "三連突進":"accelerate","攪乱":"sine","号令":"trigger",
        "貫通弾":"pierce","属性転換":"homing"
      };
      const partId=partByAction[corpse.eliteAction];
      const partItem=partId&&
        window.EFRMagic?.behaviorPartItem?.(partId);
      if(partItem)addCorpseCarriedItem(corpse,partItem);
    }
    if(Math.random()<.6){
      const catalog=window.EFRContentExpansion?.catalog||window.EFRCombat;
      const pool=catalog?.materialLootPool?.()||catalog?.materials||[];
      const rarityOf=name=>Number(
        catalog?.materialRarity?.(name)||
        catalog?.materialRarities?.[name]||
        0
      );
      const candidates=[...new Set(pool)].filter(name=>
        typeof name==="string" && name.length>0 && rarityOf(name)>=3
      );
      if(candidates.length){
        const name=candidates[
          Math.floor(Math.random()*candidates.length)
        ];
        addCorpseCarriedItem(corpse,{
          name,
          kind:"material",
          amount:1,
          rarity:rarityOf(name),
          value:0,
          slots:1,
          gridW:1,
          gridH:1,
          weight:1
        });
      }
    }
  }

  /* ボスの死体は、レア素材を複数落とす（必須素材にはしない）。 */
  if(
    corpse.boss &&
    !corpse.efrBossBonusGranted &&
    Array.isArray(corpse.loot)
  ){
    corpse.efrBossBonusGranted=true;
    const catalog=window.EFRContentExpansion?.catalog||window.EFRCombat;
    const pool=catalog?.materialLootPool?.()||catalog?.materials||[];
    const rarityOf=name=>Number(
      catalog?.materialRarity?.(name)||
      catalog?.materialRarities?.[name]||
      0
    );
    const unique=[...new Set(pool)].filter(name=>
      typeof name==="string" && name.length>0
    );
    const high=unique.filter(name=>rarityOf(name)>=4);
    const mid=unique.filter(name=>rarityOf(name)>=3);
    const pushFrom=list=>{
      if(!list.length)return;
      const name=list[Math.floor(Math.random()*list.length)];
      addCorpseCarriedItem(corpse,{
        name,
        kind:"material",
        amount:1,
        rarity:rarityOf(name),
        value:0,
        slots:1,
        gridW:1,
        gridH:1,
        weight:1
      });
    };
    pushFrom(high);
    pushFrom(high);
    pushFrom(mid);
  }

  if(!Number.isFinite(Number(corpse.revealedLootCount))){
    corpse.revealedLootCount=0;
  }

  window.EFRPet?.onLootInspect?.(
    corpse,
    "enemy"
  );

  openContainer=corpse;
  openLoot=lootViewItems(corpse);
  showLootPanel("敵の死体");
}

function nearestInteraction(){
  let best=null;
  let bestDistance=Infinity;

  const finderBonus=
    Number(
      window.EFRPet?.interactionRangeBonus?.()||0
    );

  const wildPet=
    window.EFRPet?.getNearestWildPet?.(
      player.x,
      player.y,
      38
    );

  if(wildPet){
    best={
      type:"wildPet",
      target:wildPet,
      distance:Math.hypot(
        player.x-wildPet.x,
        player.y-wildPet.y
      )
    };

    bestDistance=best.distance;
  }

  for(const item of items){
    if(item.taken)continue;

    const building=world.buildings.find(
      b=>b.id===item.buildingId
    );

    if(building && player.inside!==building)continue;

    const d=Math.hypot(
      player.x-item.x,
      player.y-item.y
    );

    if(
      d<(30+finderBonus) &&
      d<bestDistance
    ){
      best={
        type:"item",
        target:item,
        distance:d
      };
      bestDistance=d;
    }
  }

  for(const container of containers){
    const building=world.buildings.find(
      b=>b.id===container.buildingId
    );

    if(building && player.inside!==building)continue;

    const d=Math.hypot(
      player.x-container.x,
      player.y-container.y
    );

    if(
      d<(38+finderBonus) &&
      d<bestDistance
    ){
      best={
        type:"container",
        target:container,
        distance:d
      };
      bestDistance=d;
    }
  }

  for(const building of world.buildings){
    const door=building.door;
    if(!door)continue;
    const dx=player.x-(door.x+door.w/2);
    const dy=player.y-(door.y+door.h/2);
    const d=Math.hypot(dx,dy);
    // 扉は近くのコンテナ等より少し後回し（入口脇の漁りを邪魔しない）。
    if(d<56 && d+16<bestDistance){
      best={
        type:doorIsLockedShut(building)?"lockedDoor":"door",
        target:building,
        distance:d
      };
      bestDistance=d+16;
    }
  }

  for(const enemy of enemies){
    if(!enemy.dead)continue;

    const d=Math.hypot(
      player.x-enemy.x,
      player.y-enemy.y
    );

    if(d<40 && d<bestDistance){
      best={
        type:"corpse",
        target:enemy,
        distance:d
      };
      bestDistance=d;
    }
  }

  const missionOffers=window.EFRMissions?.getOffers?.()||[];
  for(const missionOffer of missionOffers){
    const d=Math.hypot(player.x-missionOffer.x,player.y-missionOffer.y);
    if(d<48&&d<bestDistance){
      best={type:"mission",target:missionOffer,distance:d};
      bestDistance=d;
    }
  }

  const eventTargets=window.EFREvents?.getInteractables?.()||[];
  for(const eventTarget of eventTargets){
    const d=Math.hypot(player.x-eventTarget.x,player.y-eventTarget.y);
    if(d<48&&d<bestDistance){
      best={type:eventTarget.type,target:eventTarget,distance:d};
      bestDistance=d;
    }
  }

  const extractionPoint=window.EFRMissions?.getExtractionPoint?.();
  if(extractionPoint){
    const d=Math.hypot(
      player.x-extractionPoint.x,
      player.y-extractionPoint.y
    );
    if(d<48 && d<bestDistance){
      best={
        type:"paidExit",
        target:extractionPoint,
        distance:d
      };
      bestDistance=d;
    }
  }

  for(const plant of world.wildPlants||[]){
    if(!plant||plant.gathered)continue;
    const d=Math.hypot(
      player.x-plant.x,
      player.y-plant.y
    );
    if(d<38 && d<bestDistance){
      best={
        type:"wildPlant",
        target:plant,
        distance:d
      };
      bestDistance=d;
    }
  }

  const conditionalExits=
    window.EFRMissions?.getConditionalExits?.()||[];
  for(const point of conditionalExits){
    const d=Math.hypot(
      player.x-point.x,
      player.y-point.y
    );
    if(d<48 && d<bestDistance){
      best={
        type:"condExit",
        target:point,
        distance:d
      };
      bestDistance=d;
    }
  }

  return best;
}

/*
 * 調べるボタン：下部の大きなバーは出さない。近くに対象がある時だけ、
 * 攻撃ボタンの右上に小さなボタンを出す（CSSで配置）。対象がない時や
 * モーダルを開いている間は隠す。なお .interactionBar に display:flex
 * を指定していたせいで .hidden が効かず常時表示になっていたため、
 * バー自体をなくし、ボタン側で hidden を直接扱う形にした。
 */
function updateInteraction(){
  if(
    window.EFRMissions?.isModalOpen?.() ||
    window.EFREvents?.isModalOpen?.() ||
    (inventoryPanel && !inventoryPanel.classList.contains("hidden")) ||
    (lootPanel && !lootPanel.classList.contains("hidden"))
  ){
    interactBtn.classList.add("hidden");
    return;
  }

  interactionTarget=nearestInteraction();

  if(!interactionTarget){
    interactBtn.classList.add("hidden");
    return;
  }

  interactBtn.classList.remove("hidden");

  if(interactionTarget.type==="mission"){
    interactBtn.textContent="調べる";
  }else if(interactionTarget.type==="eventMerchant"){
    interactBtn.textContent="行商人と取引する";
  }else if(interactionTarget.type==="eventSurvivor"){
    interactBtn.textContent="生存者を助ける";
  }else if(interactionTarget.type==="paidExit"){
    const fee=interactionTarget.target.fee;
    const current=
      window.EFRMissions?.getRaidCredits?.() ?? 0;
    interactBtn.textContent=
      current>=fee
        ? `脱出する（${fee}）`
        : `脱出する（${fee}・不足）`;
  }else if(interactionTarget.type==="condExit"){
    const t=interactionTarget.target;
    if(t.kind==="light"){
      interactBtn.textContent=
        t.weight!=null && t.weight>t.weightLimit
          ? `脱出する（${t.weightLimit}kg以下・超過）`
          : `脱出する（${t.weightLimit}kg以下）`;
    }else if(t.kind==="night"){
      interactBtn.textContent=
        t.isNight ? "脱出する（夜間）" : "脱出する（夜間のみ）";
    }else if(t.phase==="defending"){
      interactBtn.textContent=`迎え待ち（あと${t.remaining}秒）`;
    }else if(t.phase==="ready"){
      interactBtn.textContent="脱出する（合図）";
    }else{
      interactBtn.textContent="合図を上げる";
    }
  }else if(interactionTarget.type==="wildPlant"){
    const species=wildPlantSpecies(interactionTarget.target.speciesId);
    const qualityLabel={gold:"金",silver:"銀",normal:"通常"}[
      interactionTarget.target.quality||"normal"
    ]||"通常";
    // 農家は採取前に品質が見分けられる。
    interactBtn.textContent=currentJobId()==="farmer"
      ? "採取（"+(species?.name||"野生植物")+"・品質："+qualityLabel+"）"
      : "採取（"+(species?.name||"野生植物")+"）";
  }else if(interactionTarget.type==="wildPet"){
    interactBtn.textContent=
      interactionTarget.target.inspected
        ? "仲間にする"
        : "調査";
  }else if(interactionTarget.type==="lockedDoor"){
    interactBtn.textContent="解錠";
  }else if(interactionTarget.type==="door"){
    interactBtn.textContent=
      interactionTarget.target.door?.open
        ? "扉を閉める"
        : "扉を開ける";
  }else if(interactionTarget.type==="container"){
    interactBtn.textContent="調べる";
  }else if(interactionTarget.type==="corpse"){
    interactBtn.textContent="漁る";
  }else{
    interactBtn.textContent="拾う";
  }
}

function interact(){
  const run=window.EFRErrorHandler?.run;

  const execute=()=>{
    if(window.EFRMissions?.isModalOpen?.())return;
    if(window.EFREvents?.isModalOpen?.())return;
    // バッグ／ルート表示中は背後を調べない（updateInteraction の表示ガードと同じ条件）。
    if(inventoryPanel && !inventoryPanel.classList.contains("hidden"))return;
    if(lootPanel && !lootPanel.classList.contains("hidden"))return;
    if(!interactionTarget)return;

    const target=interactionTarget.target;

    if(interactionTarget.type==="mission"){
      window.EFRMissions?.openModal?.(target.id);
      return;
    }

    if(
      interactionTarget.type==="eventMerchant" ||
      interactionTarget.type==="eventSurvivor"
    ){
      window.EFREvents?.interact?.(interactionTarget.type);
      return;
    }

    if(interactionTarget.type==="paidExit"){
      const extracted=window.EFRMissions?.extractAtPoint?.() === true;
      if(!extracted) updateInteraction();
      return;
    }

    if(interactionTarget.type==="condExit"){
      const done=
        window.EFRMissions?.interactConditionalExit?.(target.id) === true;
      if(!done) updateInteraction();
      return;
    }

    if(interactionTarget.type==="wildPlant"){
      gatherWildPlant(target);
      updateInteraction();
      return;
    }

    if(interactionTarget.type==="wildPet"){
      if(target.inspected){
        window.EFRPet?.captureWildPet?.(
          target.id
        );
      }else{
        window.EFRPet?.inspectWildPet?.(
          target.id
        );
      }

      updateInteraction();
      return;
    }

    if(interactionTarget.type==="lockedDoor"){
      unlockBuilding(target);
      updateInteraction();
      return;
    }

    if(interactionTarget.type==="door"){
      toggleDoorForPlayer(target);
      updateInteraction();
      return;
    }

    if(interactionTarget.type==="container"){
      searchContainer(target);
      return;
    }

    if(interactionTarget.type==="corpse"){
      collectCorpse(target);
      return;
    }

    if(interactionTarget.type==="item"){
      collectFloorItem(target);
    }
  };

  if(run){
    return run(
      "探索中のインタラクション",
      execute,
      {
        phase:"探索中の調査・取得",
        file:"game.js",
        screen:"探索画面"
      }
    );
  }

  return execute();
}

// 先行入力バッファ: クールダウン終盤の押しを1回だけ覚え、
// 明けた瞬間に実行する。連打は1回分に合流し、モーション途中の
// 再起動も入力の取りこぼしも起きない。
let attackBufferUntil=0;
const ATTACK_BUFFER_WINDOW=.18;

function attack(){
  const run=window.EFRErrorHandler?.run;

  const execute=()=>{
  if(
    (!running && !window.EFRTraining?.isActive?.()) ||
    Number(player.freezeTimer||0)>0
  )return;
  if(attackTimer>0){
    if(attackTimer<=ATTACK_BUFFER_WINDOW){
      attackBufferUntil=performance.now()+ATTACK_BUFFER_WINDOW*1000;
    }
    return;
  }
  attackBufferUntil=0;
  if(player.casting)return;
  if(player.itemChannel){
    player.itemChannel=null;
    logMessage("使用を中断した");
  }

  /* 二刀流ペア時は振る手を選ぶ。交互指定の手を優先し、その手が
     クールダウン中ならもう片方、それも駄目なら今回は振らない。
     副手が盾のときは主手しか振らない（盾は構えるだけ）。
     handFactor は副手のダメージ倍率（ペア外は常に1）。 */
  const pair=dualWieldState();
  let swingSlot=activeWeaponSlot;
  let handFactor=1;

  if(pair){
    const order=
      pair.offHand==="shield"
        ? [pair.mainSlot]
        : pairNextSlot===pair.offSlot
          ? [pair.offSlot,pair.mainSlot]
          : [pair.mainSlot,pair.offSlot];
    const ready=order.find(s=>(pairCdBySlot[s]||0)<=0);
    if(ready===undefined)return;
    swingSlot=ready;
    if(swingSlot===pair.offSlot)handFactor=pair.offDamageMult;
  }

  const weapon=equippedWeapon(swingSlot);

  if(weapon.magicStaff){
    window.EFRMagic?.castSpell?.(0);
    return;
  }

  if(weapon.kind==="firearm"){
    const fire=window.EFRCombat?.fire;
    if(typeof fire==="function")fire();
    else logMessage("射撃処理が読み込まれていません");
    return;
  }

  // アクティブ武器枠の投擲物：攻撃がそのまま「投げる」になる。
  // タッチの攻撃ボタンもパッドのR2も attack() に合流するため、
  // ここに分岐を置けば両経路で同じ規則になる。
  if(weapon.kind==="throwable"){
    attackTimer=weapon.cooldown || .35;
    if(throwEquippedThrowable())awardJobActionXP("useThrowable");
    return;
  }

  /* 段階3: 通常近接は武器クラスのパターンで振る（efr_weapon_class.js）。
     二刀流では手ごとに自分のクラスのパターンを使い、副手x0.5と
     手別クールダウンは従来どおり。短剣は単発・高速・踏み込み強めの
     単体（3連コンボではない）。 */
  const pattern=playerMeleePattern(weapon)||playerMeleePattern(null);
  const baseCooldown=Math.min(
    Number(weapon.cooldown)||.35,
    pattern?.cooldownCap||Infinity
  );
  // チェーンソーは保持tick間隔がそのままクールダウンになる。
  const swingCooldown=pattern?.tickInterval||baseCooldown;

  if(pair){
    /* ペア時は手ごとにクールダウンを持つ。全体ゲート（attackTimer）は
       「次にどちらかの手が振れるまでの時間」に合わせ、保持入力の
       ポーリングでも交互のリズムが崩れないようにする。 */
    const cd=swingCooldown*pair.cdMult;
    pairCdBySlot[swingSlot]=cd;
    const otherSlot=swingSlot===1 ? 2 : 1;
    const otherSwings=
      swingSlot===pair.offSlot || pair.offHand!=="shield";
    attackTimer=otherSwings
      ? Math.max(0,pairCdBySlot[otherSlot]||0)
      : cd;
    pairNextSlot=otherSwings ? otherSlot : pair.mainSlot;
  }else{
    attackTimer=swingCooldown;
  }
  attackFlash=.14;
  startMeleeSwing(weapon);

  // 大剣: 振り〜回復（クールダウンの70%）は移動が遅くなる。
  // クールダウン自体は伸ばさない（単体DPS維持）。減速は手によらず全体。
  if(pattern?.moveSlowMult){
    player.meleeSlowTimer=Math.max(
      Number(player.meleeSlowTimer||0),
      swingCooldown*(pattern.moveSlowFraction||.7)
    );
    player.meleeSlowMult=pattern.moveSlowMult;
  }

  // 近接モーション：踏み込み（短剣は強め20px、他は重量連動で最大12px）、
  // 判定形状（扇/直線/円）に合わせた振りエフェクトを出す。
  {
    const fam=meleeFamily(weapon);
    const lunge=pattern?.stepIn
      ?? Math.max(4,12-(Number(weapon.weight)||1)*2);
    const lx=player.x+player.facingX*lunge;
    const ly=player.y+player.facingY*lunge;
    if(!blocked({x:lx,y:ly,r:player.r})){
      player.x=lx;
      player.y=ly;
    }
    const aimA=Math.atan2(player.facingY,player.facingX);
    const range=Number(weapon.range)||42;
    // 振り系のモーションでは、エフェクトの帯を姿勢の進行に同期させる
    // （回転・速い一振り・薙ぎ払い・引き寄せ・振り下ろしも軌跡がそのまま出る）。
    const swingMode=player.swing?.mode;
    const sweepModes=[
      "swing","spin","triple","cleave","pull","farmSingle","chainsaw"
    ];
    const swingFx=(player.swing&&sweepModes.includes(swingMode))
      ? {
          dir:player.swing.dir,amp:player.swing.amp,
          dur:player.swing.dur,mode:swingMode
        }
      : null;
    if(swingMode==="dash" ||
       (pattern?.shape==="line" && swingMode==="thrust")){
      spawnMeleeFx({
        kind:"line",x:player.x,y:player.y,angle:aimA,
        range:range+8,color:"#e8eef4",t:0,ttl:.16
      });
    }else if(pattern?.shape==="circle"){
      spawnMeleeFx({
        kind:"ring",
        x:player.x+player.facingX*range*.55,
        y:player.y+player.facingY*range*.55,
        range:Math.max(28,range*.62),
        color:"#f0a35e",t:0,ttl:.2
      });
    }else{
      spawnMeleeFx({
        kind:"arc",
        x:player.x,
        y:player.y,
        angle:aimA,
        range:range+8,
        spread:swingMode==="cleave" ? 1.25 : pattern?.halfAngle??.62,
        color:(fam==="slam" || fam==="swing" || pattern?.class==="blunt")
          ? "#f0a35e" : "#e8eef4",
        t:0,
        ttl:swingFx ? swingFx.dur : .18,
        sweep:swingFx
      });
    }
  }

  const aimAngle=Math.atan2(player.facingY,player.facingX);
  const weaponRange=Number(weapon.range)||42;
  const visibleEnemies=enemies.filter(enemy=>
    !enemy.dead &&
    Math.hypot(enemy.x-player.x,enemy.y-player.y)<=weaponRange*1.3+enemy.r+8 &&
    playerCanSeeEnemy(enemy)
  );
  const hits=window.EFRWeaponClass.selectPlayerMeleeTargets(
    pattern,
    player,
    aimAngle,
    weaponRange,
    visibleEnemies
  );

  emitNoise(
    player.x,
    player.y,
    pattern?.noise||90,
    "melee"
  );

  // 近接が燃料ドラムに当たれば起爆する。
  for(const container of containers){
    if(!container.explosive||container.detonating)continue;
    const dx=container.x-player.x, dy=container.y-player.y;
    if(Math.hypot(dx,dy)>weaponRange+16)continue;
    if(angleDifference(aimAngle,Math.atan2(dy,dx))>0.9)continue;
    igniteFuelDrum(container);
  }

  // 近接が巣・封鎖に当たれば削る（§21.2実装順序3）。
  window.EFRContamination?.damageDangerObjectInArc?.(
    player.x,player.y,aimAngle,weaponRange,characterWeaponDamage(weapon)
  );

  if(!hits.length){
  // 斧類（斧・手斧・戦斧）で木を攻撃すると伐採できる。
  if(weaponClassOf(weapon)==="axe"){
    const aimAngle=Math.atan2(player.facingY,player.facingX);
    let targetTree=null;
    let bestTreeScore=Infinity;

    for(const tree of (world.trees||[])){
      if(tree.cut)continue;

      const dx=tree.x-player.x;
      const dy=tree.y-player.y;
      const distance=Math.hypot(dx,dy);
      if(distance>weapon.range+tree.r)continue;

      const targetAngle=Math.atan2(dy,dx);
      const delta=angleDifference(aimAngle,targetAngle);
      if(delta>0.55)continue;

      const score=distance+delta*180;
      if(score<bestTreeScore){
        bestTreeScore=score;
        targetTree=tree;
      }
    }

    if(targetTree){
      const savedChopAxe=save.equipment["weapon"+swingSlot];
      const durability=Number(
        savedChopAxe?.durability??savedChopAxe?.maxDurability??60
      );

      if(durability<=0){
        logMessage("斧が壊れています。整備台で修理してください");
        return;
      }

      const amount=(1+Math.floor(Math.random()*2))*
        (window.EFREquipmentOptions?.activeWeaponMods?.()?.woodcut ? 2 : 1);
      const wood={
        name:"木材",
        kind:"material",
        amount,
        slots:1,
        gridW:1,
        gridH:3,
        weight:amount*.5,
        rarity:1,
        value:0
      };

      // 素材マージを通すため取得は addToBackpack に一本化する。
      // 収納できない場合は木を残し、耐久も消費しない。
      if(!addToBackpack(wood)){
        logMessage("インベントリに空きがありません。木材を回収できません");
        return;
      }

      savedChopAxe.durability=Math.max(0,durability-1);
      targetTree.cut=true;

      // 木がなくなったことを敵の経路探索にも反映する。
      world.navigationVersion=(Number(world.navigationVersion)||0)+1;
      refreshNavigationGridRect(
        targetTree.x-(targetTree.r||14),
        targetTree.y-(targetTree.r||14),
        (targetTree.r||14)*2,
        (targetTree.r||14)*2,
        30
      );

      persist();
      renderInventory();
      logMessage("木を伐採し、木材×"+amount+"を入手しました");
      awardJobActionXP("chopWood");
    }
  }
    return;
  }

  const savedWeapon=
    save.equipment["weapon"+swingSlot];

  /* 耐久0%でも振れる。ダメージは消費前の耐久で判定し、0%の時だけ6割。
     最後の1を消費した一振りは通常ダメージで、次の振りから6割になる。 */
  const durabilityDamageMult=
    window.EFRDurability?.weaponDamageMultiplier?.(savedWeapon) ?? 1;

  if(
    !window.EFRTraining?.isActive?.() &&
    savedWeapon &&
    (
      savedWeapon.maxDurability ||
      savedWeapon.durability != null
    )
  ){
    const maxDurability=Number(
      savedWeapon.maxDurability||
      savedWeapon.durability||
      100
    );

    const durability=Number(
      savedWeapon.durability??maxDurability
    );

    /* チェーンソーはtickごとに耐久を削らず、従来の1振り分
       （クールダウン換算）ごとに1削る。 */
    let consumeDurability=true;
    if(pattern?.tickInterval){
      player.chainsawDurabilityAcc=
        (Number(player.chainsawDurabilityAcc)||0)+
        window.EFRWeaponClass.chainsawTickMult(pattern,baseCooldown);
      consumeDurability=player.chainsawDurabilityAcc>=1;
      if(consumeDurability)player.chainsawDurabilityAcc-=1;
    }

    // 装備オプション（堅牢）: 耐久消費を確率で無効化
    if(
      consumeDurability &&
      !window.EFREquipmentOptions?.durabilitySaveRoll?.(savedWeapon)
    ){
      savedWeapon.durability=Math.max(
        0,
        durability-1
      );
    }
  }

  /* ペット「完全潜伏」は実際の攻撃成立時に解除する。 */
  if((player.petStealthTimer||0)>0){
    player.petStealthTimer=0;
  }

  // 二刀流ペアの副手はダメージ倍率（×0.5／両手ペア時は×0.4）がかかる。
  // チェーンソーはtick換算で単体DPSを従来と同一に保つ。
  const tickMult=pattern?.tickInterval
    ? window.EFRWeaponClass.chainsawTickMult(pattern,baseCooldown)
    : 1;
  const baseDamage=characterWeaponDamage(weapon)*
    handFactor*tickMult*durabilityDamageMult;

  for(const hit of hits){
    const target=hit.target;
    if(target.dead)continue;
    // 影討ち系（盗賊）: 未検知の敵への攻撃はダメージ倍率がかかる
    const unseenMult=(!target.alerted && (Number(target.detection)||0)<1)
      ? jobWheelEffects().unseenDamageMultiplier
      : 1;
    // 装備オプション: 状況補正とクリティカル（対象ごとに判定）
    const hitInfo={};
    const optDamage=
      window.EFREquipmentOptions?.modifyOutgoingHit?.(
        weapon,
        target,
        baseDamage*hit.damageMult,
        hitInfo
      ) ?? baseDamage*hit.damageMult;
    const attackResult=resolveEnemyDamage(
      target,
      (window.EFRMagic?.modifyOutgoingDamage?.(optDamage,player) ?? optDamage)*unseenMult,
      {
        crit:!!hitInfo.crit,
        feedback:"melee",
        // 鈍器: 強怯み＋防具軽減の部分無視（上限つき）
        flinch:pattern?.flinch,
        bossFlinch:pattern?.bossFlinch,
        mitigationIgnore:pattern?.mitigationIgnore,
        blunt:pattern?.class==="blunt",
        injury:pattern?.class==="blunt"?"blunt":"blade"
      }
    );

    // 装備オプション: 吸血・状態異常付与・解体屋
    window.EFREquipmentOptions?.afterOutgoingHit?.(
      weapon,
      target,
      attackResult?.applied || 0,
      !!attackResult?.killed
    );

    if(attackResult?.killed && weapon?.kind==="weapon"){
      awardJobActionXP("meleeKill");
    }

    if(target.hp>0 && pattern?.pull){
      // 鎌: 命中した敵をプレイヤー側へ引き寄せる（ボスは効きにくい）。
      const dx=player.x-target.x;
      const dy=player.y-target.y;
      const distance=Math.hypot(dx,dy)||1;
      const pull=window.EFRWeaponClass.sicklePullDistance(
        pattern,
        distance,
        player.r+target.r+4,
        !!target.boss
      );
      if(pull>0){
        const nextX=target.x+dx/distance*pull;
        const nextY=target.y+dy/distance*pull;
        if(!blocked({x:nextX,y:nextY,r:target.r})){
          target.x=nextX;
          target.y=nextY;
        }
      }
    }else if(target.hp>0 && weapon.knockback>0){
      const dx=target.x-player.x;
      const dy=target.y-player.y;
      const distance=Math.hypot(dx,dy)||1;
      // チェーンソーはtick換算でノックバックも割る（押し出し続け防止）。
      // 瞬間移動ではなく速度として与えて滑らせる（積分量=kb px）。
      const kb=weapon.knockback*tickMult;
      target.kx=(Number(target.kx)||0)+dx/distance*kb*10;
      target.ky=(Number(target.ky)||0)+dy/distance*kb*10;
    }
    // 近接命中パーティクル: プレイヤー→敵の方向へ扇状に飛ばす。
    if(attackResult?.applied>0){
      window.EFRCombat?.burstDir?.(
        target.x,target.y,
        Math.atan2(target.y-player.y,target.x-player.x),
        attackResult.killed?16:8,
        attackResult.killed?"death":"impact"
      );
    }
  }

  // 撃破状態と経験値はresolveEnemyDamage()で統一して処理する。
  };

  if(run){
    return run(
      "攻撃処理",
      execute,
      {
        phase:"戦闘処理",
        file:"game.js",
        screen:"探索画面"
      }
    );
  }

  return execute();
}

function meleeSpecialAvailable(){
  return save.player.classId==="melee" &&
    equippedWeapon()?.kind==="weapon";
}

function consumeMeleeDurability(){
  if(window.EFRTraining?.isActive?.())return;
  const sw=save.equipment["weapon"+activeWeaponSlot];
  if(sw && (sw.maxDurability || sw.durability!=null)){
    const cur=Number(sw.durability ?? sw.maxDurability ?? 100);
    if(cur>0 && !window.EFREquipmentOptions?.durabilitySaveRoll?.(sw)){
      sw.durability=Math.max(0,cur-1);
    }
  }
}

function meleeFindTarget(weapon){
  let target=null;
  let best=Infinity;
  const aimA=Math.atan2(player.facingY,player.facingX);
  for(const enemy of enemies){
    if(enemy.dead)continue;
    const dx=enemy.x-player.x;
    const dy=enemy.y-player.y;
    const d=Math.hypot(dx,dy);
    if(d > (Number(weapon.range)||42) + (jobWheelEffects().meleeRangeBonus||0) + enemy.r)continue;
    if(!playerCanSeeEnemy(enemy))continue;
    const delta=angleDifference(aimA,Math.atan2(dy,dx));
    if(delta > 0.55)continue;
    const score=d + delta*180;
    if(score < best){
      best=score;
      target=enemy;
    }
  }
  return target;
}

function useMeleeSpecial(){
  if(!running || !meleeSpecialAvailable())return;
  if(player.casting || player.itemChannel)return;

  const weapon=equippedWeapon();
  const spec=meleeSpecialOf(weapon);
  if((player.meleeSpecialCds?.[spec.kind]||0) > 0)return;
  const dmgBase=characterWeaponDamage(weapon)*
    (window.EFRDurability?.weaponDamageMultiplier?.(
      save.equipment["weapon"+activeWeaponSlot]
    ) ?? 1);
  const aimA=Math.atan2(player.facingY,player.facingX);
  const range=Number(weapon.range)||42;

  let specialHitAwarded=false;
  const hit=(e,mult,kb)=>{
    const hitInfo={};
    const optDmg=
      window.EFREquipmentOptions?.modifyOutgoingHit?.(
        weapon,
        e,
        dmgBase*mult,
        hitInfo
      ) ?? dmgBase*mult;
    const hitResult=resolveEnemyDamage(
      e,
      window.EFRMagic?.modifyOutgoingDamage?.(optDmg,player) ?? optDmg,
      {crit:!!hitInfo.crit,feedback:"melee",injury:meleeInjuryKind(weapon)}
    );
    window.EFREquipmentOptions?.afterOutgoingHit?.(
      weapon,
      e,
      hitResult?.applied || 0,
      !!hitResult?.killed
    );
    if(hitResult?.applied>0 && !specialHitAwarded){
      specialHitAwarded=true;
      awardJobActionXP("meleeSpecialHit");
    }
    if(!e.dead && kb){
      const dx=e.x-player.x;
      const dy=e.y-player.y;
      const d=Math.hypot(dx,dy)||1;
      e.kx=(Number(e.kx)||0)+dx/d*kb*10;
      e.ky=(Number(e.ky)||0)+dy/d*kb*10;
    }
    if(hitResult?.applied>0){
      window.EFRCombat?.burstDir?.(
        e.x,e.y,Math.atan2(e.y-player.y,e.x-player.x),
        hitResult.killed?16:8,
        hitResult.killed?"death":"impact"
      );
    }
  };

  if(spec.kind==="dash"){
    const total=124;
    const stepLen=total/20;
    let moved=0;
    const hitSet=new Set();
    for(let i=0;i<20;i++){
      const nx=player.x+player.facingX*stepLen;
      const ny=player.y+player.facingY*stepLen;
      if(blocked({x:nx,y:ny,r:player.r}))break;
      player.x=nx;
      player.y=ny;
      moved+=stepLen;
      for(const e of enemies){
        if(e.dead || hitSet.has(e))continue;
        if(Math.hypot(e.x-player.x,e.y-player.y) <= e.r+30){
          hitSet.add(e);
          hit(e,1.6,6);
        }
      }
    }
    if(moved<10 && !hitSet.size)return;
    spawnMeleeFx({kind:"line",x:player.x-player.facingX*moved,y:player.y-player.facingY*moved,angle:aimA,range:moved,color:"#e8eef4",t:0,ttl:.16});
  }else if(spec.kind==="spin"){
    for(const e of enemies){
      if(e.dead)continue;
      if(Math.hypot(e.x-player.x,e.y-player.y) <= range+16+e.r)hit(e,1.2,14);
    }
    spawnMeleeFx({kind:"ring",x:player.x,y:player.y,range:range+16,color:"#e8eef4",t:0,ttl:.25});
  }else if(spec.kind==="swing"){
    for(const e of enemies){
      if(e.dead)continue;
      const dx=e.x-player.x;
      const dy=e.y-player.y;
      const d=Math.hypot(dx,dy);
      if(d > range+6+e.r)continue;
      if(angleDifference(aimA,Math.atan2(dy,dx)) > 1.6)continue;
      hit(e,1.5,(Number(weapon.knockback)||8)*3);
    }
    spawnMeleeFx({kind:"arc",x:player.x,y:player.y,angle:aimA,range:range+10,spread:1.6,color:"#f0a35e",t:0,ttl:.2});
  }else if(spec.kind==="slam"){
    const cx=player.x+player.facingX*range*.8;
    const cy=player.y+player.facingY*range*.8;
    for(const e of enemies){
      if(e.dead)continue;
      if(Math.hypot(e.x-cx,e.y-cy) <= 72+e.r)hit(e,1.8,10);
    }
    spawnMeleeFx({kind:"ring",x:cx,y:cy,range:72,color:"#f0a35e",t:0,ttl:.3});
    addHitStop(.09);
  }else if(spec.kind==="thrust"){
    const R=range*2.2;
    for(const e of enemies){
      if(e.dead)continue;
      const dx=e.x-player.x;
      const dy=e.y-player.y;
      const along=dx*Math.cos(aimA)+dy*Math.sin(aimA);
      const perp=Math.abs(-dx*Math.sin(aimA)+dy*Math.cos(aimA));
      if(along>0 && along<=R+e.r && perp<=20+e.r)hit(e,1.4,8);
    }
    spawnMeleeFx({kind:"line",x:player.x,y:player.y,angle:aimA,range:R,color:"#e8eef4",t:0,ttl:.16});
  }else if(spec.kind==="cleave"){
    for(const e of enemies){
      if(e.dead)continue;
      const dx=e.x-player.x;
      const dy=e.y-player.y;
      const d=Math.hypot(dx,dy);
      if(d > range+8+e.r)continue;
      if(angleDifference(aimA,Math.atan2(dy,dx)) > 2.3)continue;
      hit(e,1.7,16);
    }
    spawnMeleeFx({kind:"arc",x:player.x,y:player.y,angle:aimA,range:range+12,spread:2.3,color:"#ffe9a8",t:0,ttl:.22});
    addHitStop(.06);
  }else if(spec.kind==="triple"){
    player.meleeCombo={hits:3,timer:0,weaponName:weapon.name};
  }

  player.meleeSpecialCds=player.meleeSpecialCds||{};
  const wheelFx=jobWheelEffects();
  // 絶技（戦士キーストーン）: ヒットした必殺技は、次回だけクールダウンなしで撃てる
  if(wheelFx.meleeChain && specialHitAwarded && !player.meleeChainReady){
    player.meleeChainReady=true;
    player.meleeSpecialCds[spec.kind]=0;
  }else{
    player.meleeChainReady=false;
    player.meleeSpecialCds[spec.kind]=spec.cd*wheelFx.meleeSpecialCdMultiplier;
  }
  // 残影（戦士キーストーン）: 技の直後2秒は検知が溜まらない
  if(wheelFx.detectionFreezeOnSpecial)player.detectionFreezeUntil=performance.now()+2000;
  consumeMeleeDurability();
  emitNoise(
    player.x,
    player.y,
    120*(window.EFREquipmentOptions?.activeWeaponMods?.()?.noiseMult ?? 1),
    "melee"
  );
  logMessage(spec.name+"！");
}

function processMeleeCombo(dt){
  const combo=player.meleeCombo;
  if(!combo)return;
  combo.timer-=dt;
  if(combo.timer>0)return;
  const weapon=equippedWeapon();
  if(!weapon || weapon.kind!=="weapon" || weapon.name!==combo.weaponName){
    player.meleeCombo=null;
    return;
  }
  const target=meleeFindTarget(weapon);
  if(target){
    const dmgBase=characterWeaponDamage(weapon)*
      (window.EFRDurability?.weaponDamageMultiplier?.(
        save.equipment["weapon"+activeWeaponSlot]
      ) ?? 1);
    const hitInfo={};
    const optDmg=
      window.EFREquipmentOptions?.modifyOutgoingHit?.(
        weapon,
        target,
        dmgBase*.8,
        hitInfo
      ) ?? dmgBase*.8;
    const comboResult=resolveEnemyDamage(
      target,
      window.EFRMagic?.modifyOutgoingDamage?.(optDmg,player) ?? optDmg,
      {crit:!!hitInfo.crit,feedback:"melee",injury:meleeInjuryKind(weapon)}
    );
    window.EFREquipmentOptions?.afterOutgoingHit?.(
      weapon,
      target,
      comboResult?.applied || 0,
      !!comboResult?.killed
    );
    if(comboResult?.applied>0 && !combo.xpAwarded){
      combo.xpAwarded=true;
      awardJobActionXP("meleeSpecialHit");
    }
    const aimA=Math.atan2(player.facingY,player.facingX);
    spawnMeleeFx({kind:"arc",x:player.x,y:player.y,angle:aimA,range:(Number(weapon.range)||42)+8,spread:.62,color:"#e8eef4",t:0,ttl:.14});
  }
  combo.hits--;
  combo.timer=.15;
  if(combo.hits<=0)player.meleeCombo=null;
}

let lastSpecialLabel="";

function refreshMeleeSpecialBtn(){
  const btn=document.getElementById("meleeSpecialBtn");
  if(!btn)return;
  // 農家の固有アクション（ツタ）も同じボタンを共有する。
  if(running && !meleeSpecialAvailable() && currentJobId()==="farmer"){
    btn.classList.remove("hidden");
    const cd=Math.max(
      0,
      Math.ceil((Number(player.vineCdUntil)||0)-performance.now()/1000)
    );
    const label=cd>0 ? "ツタ "+cd : "ツタ";
    if(label!==lastSpecialLabel){
      btn.textContent=label;
      lastSpecialLabel=label;
    }
    btn.classList.toggle("cooling",cd>0);
    return;
  }
  const show=running && meleeSpecialAvailable();
  btn.classList.toggle("hidden",!show);
  if(!show)return;
  const spec=meleeSpecialOf(equippedWeapon());
  const cd=Math.ceil(player.meleeSpecialCds?.[spec.kind]||0);
  const label=cd>0 ? spec.name+" "+cd : spec.name;
  if(label!==lastSpecialLabel){
    btn.textContent=label;
    lastSpecialLabel=label;
  }
  btn.classList.toggle("cooling",cd>0);
}

let lastAttackBtnLabel="";

// 攻撃ボタンは文字ではなく線画アイコン（耐久アイコンと同じ作法）。
// 通常攻撃は交差した剣、投擲物装備中は投擲軌道に切り替える。
// 意味は aria-label / title に残し、判定や入力経路は変えない。
const ATTACK_BUTTON_ICONS=Object.freeze({
  "攻撃":
    '<svg class="attackButtonIcon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M4 20l2-5L17.5 3.5l3 3L9 18l-5 2z"/>' +
    '<path d="M20 20l-2-5L6.5 3.5l-3 3L15 18l5 2z"/>' +
    '<path d="M3.5 20.5l3-3M20.5 20.5l-3-3"/></svg>',
  "投げる":
    '<svg class="attackButtonIcon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M3 19c5-9 10-13 17-14"/>' +
    '<path d="M15 3.5L20.5 5 19 10.5"/>' +
    '<circle cx="5" cy="18" r="2.4"/></svg>'
});

function refreshAttackBtnLabel(){
  const btn=document.getElementById("attackBtn");
  if(!btn)return;
  // アクティブ武器枠が投擲物の間、攻撃ボタンは投擲アイコンを出す。
  // リロードボタンは銃器のときだけ出る既存条件で隠れたまま。
  const label=
    running &&
    save.equipment?.["weapon"+activeWeaponSlot]?.kind==="throwable"
      ? "投げる"
      : "攻撃";
  if(label!==lastAttackBtnLabel){
    btn.innerHTML=ATTACK_BUTTON_ICONS[label];
    btn.setAttribute("aria-label",label);
    btn.title=label;
    btn.dataset.attackMode=label==="投げる" ? "throw" : "attack";
    lastAttackBtnLabel=label;
  }
}

function useClassAction(){
  if(meleeSpecialAvailable()){
    useMeleeSpecial();
    return;
  }
  if(currentJobId()==="farmer"){
    useFarmerVine();
  }
}

function finish(success,text){
  const raidCreditSettlement =
    window.EFRMissions?.settleRaidCredits?.(!!success) ||
    {banked:0,forfeited:0,spent:0,failedToBank:false};
  running=false;
  save.raidActive=false;
  save.raidSnapshot=null;
  // 怪我はレイド内の判断材料。帰還で全快する。
  resetInjuries();
  resetStamina();

  hideLootPanel();
  interactBtn.classList.add("hidden");

  resultPanel.classList.remove("hidden");
  raidPanel.classList.add("hidden");

  document.getElementById("resultTitle").textContent =
    success ? "脱出成功" : "探索失敗";

  if(success){
    const carriedCount=player.loot.length;

    save.escapes++;

    // 脱出成功を拠点発展へ反映
    gainBaseProgress(25);

    // 生還でも永続キャラクターXPを獲得
    gainPlayerXP(
      25+Math.min(25,carriedCount*5),
      "extract"
    );

    window.EFRPet?.onExtract?.();
    window.EFRCompanionMiki?.onExtract?.();

    // 帰還しても戦利品は自動で倉庫へ入れない（2026-12-06 きりあ決定）。
    // 持込・回収品はバッグ（player.loot）に残し、プレイヤーが
    // 出撃準備・倉庫画面で自分で仕分ける。

    persist();
  }else{
    // 博物館の収蔵品 (museumOnly) は一度きりの報酬なので
    // 死亡で永久に消さず、バッグ・装備から倉庫へ戻す
    // (2026-12-24 きりあ)。通常品のロストは従来どおり。
    const recoveredCollection =
      window.EFRMuseum?.recoverCollectionItems?.(save, [
        ...(player.loot || []),
        ...Object.values(save.equipment || {}).filter(Boolean)
      ]) || [];
    if(recoveredCollection.length){
      text += `\n収蔵品は博物館へ戻りました: ${
        recoveredCollection.join("、")}`;
    }
    player.loot=[];
    player.casting=false;
    player.mp=player.maxMP||100;
    save.equipment={
      weapon1:null,
      weapon2:null,
      head:null,
      chest:null,
      legs:null,
      backpack:null
    };
    refreshBackpackCapacity();
    window.EFRPet?.onFail?.();
    window.EFRCompanionMiki?.onFail?.();
    persist();
  }

  if(success){
    const creditNotes=[];
    if(raidCreditSettlement.spent>0){
      creditNotes.push(`脱出費用としてクレジット${raidCreditSettlement.spent}を消費しました。`);
    }
    if(raidCreditSettlement.banked>0){
      creditNotes.push(`${raidCreditSettlement.banked}クレジットを拠点の所持金へ加算しました。`);
    }
    if(raidCreditSettlement.failedToBank){
      creditNotes.push("クレジットを拠点通貨へ確定できませんでした。");
    }
    if(creditNotes.length) text += "\n" + creditNotes.join("\n");
  }else if(raidCreditSettlement.forfeited>0){
    text += `\n未確定のクレジット${raidCreditSettlement.forfeited}は探索失敗により失われました。`;
  }

  // 帰還時に、探索中に跨いだ深夜分の日送りをまとめて処理する。
  window.EFRGarden?.onRaidFinished?.(!!success);

  document.getElementById("resultText").textContent=text;

  statusEl.textContent=success ? "帰還" : "失敗";


renderBase();
}

  Object.defineProperties(window,{
  EFRGameRunning:{get:()=>running},
  EFRGameAttackTimer:{get:()=>attackTimer,set:v=>{attackTimer=v}},
  EFRGameAttackFlash:{get:()=>attackFlash,set:v=>{attackFlash=v}}
});

window.EFRGame={
  get canvas(){return canvas},
  get ctx(){return ctx},
  get player(){return player},
  get world(){return world},
  get enemies(){return enemies},
  get items(){return items},
  get containers(){return containers},
  get save(){return save},
  get saveKey(){return EFR_SAVE_KEY},
  get profile(){return EFR_PROFILE},
  get running(){return running},
  get moveInputStrength(){
    return Math.min(
      1,
      Math.hypot(stick.x,stick.y)
    );
  },
  get attackTimer(){return attackTimer},
  set attackTimer(v){attackTimer=v},
  get attackFlash(){return attackFlash},
  set attackFlash(v){attackFlash=v},
  get activeWeaponSlot(){return activeWeaponSlot},
  set activeWeaponSlot(v){activeWeaponSlot=v},
  bindTap,
  bindTapDelegate,
  refreshInteraction:updateInteraction,
  interact,
  setAim:(x,y)=>efrSetAim(x,y),
  // みきがプレイヤーとして探索する時の移動入力口 (スティック相当)。
  get moveInput(){return {x:stick.x,y:stick.y,active:stick.active}},
  setMoveInput:(x,y)=>{
    const len=Math.hypot(Number(x)||0,Number(y)||0);
    const scale=len>1?1/len:1;
    stick.x=(Number(x)||0)*scale;
    stick.y=(Number(y)||0)*scale;
    stick.active=len>0.08;
  },
  attack,
  equipItem,
  itemMoves:{
    collectLootItem:collectLootItemFromSource,
    equipLootItem:equipLootItemFromSource,
    equipBagItemToSlot:tryEquipSelectedToSlot,
    unequipToBag:unequipEquipmentToBag,
    returnBagItemToLoot:returnBagItemToLootSource,
    returnEquipmentToLoot:returnEquipmentToLootSource,
    bagSwap:swapBagWithLootSource
  },
  setItemStripSelection,
  get itemStripSelection(){return itemStripSelectionGet()},
  itemStripSelectionValid,
  itemStripStatParts,
  itemStripNaturalSlot,
  itemIconMarkup,
  inventoryItemName,
  clearItemStripSelection,
  toggleWeaponSlot,
  dualWieldState,
  meleeHandedness,
  get pairNextSlot(){return pairNextSlot},
  get pairCdBySlot(){return pairCdBySlot},
  equippedWeapon,
  equippedArmor,
  addToBackpack,
  isPotionItem:(item)=>isPotionItem(item),
  itemPoolMax:(item)=>itemPoolMax(item),
  itemChargesLabel:(item)=>itemChargesLabel(item),
  ammoStackLimit,
  createPackBonusLootItem,
  backpackCanFit,
  enemyVisionRange,
  refreshBackpackCapacity,
  backpackCapacityForItem,
  backpackCapacityBreakdown,
  backpackGridColumnsForItem:(item,items)=>carryGridColumnsFor(item || null,items),
  backpackGridMasks:BACKPACK_GRID_MASKS,
  backpackMaskShape,
  backpackCarryShape,
  carryGridShape,
  gridShapeIsValid,
  extendGridShape,
  itemWeight,
  ensureItemWeight,
  backpackWeight,
  carriedWeight,
  raidIsNight,
  backpackWeightCapacity,
  weightSpeedMultiplier,
  renderInventory,
  useStashConsumable,
  isFoodDrinkConsumable,
  renderBase,
  persist,
  resetSaveData,
  removeLegacySaveData,
  logMessage,
  recoverRaidStall,
  applyDamage,
  resolveEnemyDamage,
  assignEnemyGear,
  setEnemyDifficultyTier,
  enemyGearReduction,
  addHitStop,
  addScreenShake,
  playHitSound,
  useMeleeSpecial,
  meleeSpecialOf,
  meleeFamily,
  playerMeleePattern,
  meleeSpecialAvailable,
  farmerVineAvailable,
  useFarmerVine,
  vineSlowMultiplierAt,
  terrainSlowMultiplierAt,
  get vinePatches(){return vinePatches},
  get activeFireZones(){return activeFireZones},
  get activePoisonZones(){return activePoisonZones},
  get activeOilZones(){return activeOilZones},
  igniteFuelDrum,
  igniteFuelDrumAt,
  throwEquippedThrowable,
  registerQuickUseSlot,
  useQuickUseSlot,
  quickUseSlotDef,
  WILD_PLANT_SPECIES,
  wildPlantSpecies,
  wildPlantSeasons,
  gatherWildPlant,
  SEED_CHANCE,
  computeSeedChance,
  rollSeedCount,
  equippedShovelItem,
  FARM_TOOL_NAMES,
  characterWeaponDamage,
  hitStopForDamage,
  hitStopRemaining:()=>hitStopSeconds,
  updateBossCombat:(enemy,dt,d,speed)=>updateBossCombat(enemy,dt,Number(d)||1,Number(speed)||0),
  updateRangedBossCombat:(enemy,dt,d,speed)=>updateRangedBossCombat(enemy,dt,Number(d)||1,Number(speed)||0),
  applyEnemyAttackToPlayer:(enemy,raw)=>applyEnemyAttackToPlayer(enemy,raw),
  INJURY_PARAMS,
  ensureInjuryState,
  bleedChanceFor,
  isInvaderEnemy,
  startBleeding,
  stopBleeding,
  cureLegInjury,
  rollPlayerInjury,
  rollEnemyInjury,
  updateInjuries,
  resetInjuries,
  bloodTrailCorrection,
  get bloodTrail(){return bloodTrail},
  playerInjurySpeedMultiplier,
  playerInjuryNoiseMultiplier,
  enemyInjurySpeedMultiplier,
  painSpreadMultiplier,
  STAMINA_PARAMS,
  ensureStaminaState,
  currentLoadRatio,
  staminaDrainRate,
  updateStamina,
  resetStamina,
  staminaSpeedMultiplier,
  staminaNoiseMultiplier,
  breathlessSpreadMultiplier,
  treatmentKindOf,
  healItemStopsBleeding,
  healItemCuresLeg,
  notePlayerDamageDirection:(x,y,amount)=>notePlayerDamageDirection(x,y,amount),
  gainPlayerXP,
  gainJobXP,
  awardJobActionXP,
  JOB_ACTION_XP,
  currentJob,
  currentJobId,
  ensureJobs,
  syncJobMirror,
  prestigeTotal,
  JOB_WHEELS,
  jobWheelEffects,
  jobNodeById,
  wheelRankOf,
  migrateWheelGraphV1,
  migrateWheelGraphV2,
  migrateWheelGraphV3,
  migrateWheelGraphV4,
  jobNodePrereqs,
  canTakeJobNode,
  takeJobNode,
  respecCostForJob,
  respecJobWheel,
  emitNoise,
  weatherMods,
  raidPhaseKey:()=>raidPhaseKey,
  currentDayStateId,
  playerXpToNextLevel,
  getCharacterSkills:()=>CHARACTER_SKILLS,
  getCharacterSkillLevel:characterSkillLevel,
  spendCharacterSkill,
  isWeaponItem,
  ensureWeaponProgression,
  weaponRarityName,
  weaponLevelMultiplier,
  weaponRarityMultiplier,
  weaponProgressionDamage,
  applyWeaponProgression,
  isArmorItem,
  ensureArmorProgression,
  armorRarityName,
  armorLevelMultiplier,
  armorRarityMultiplier,
  armorProgressionReduction,
  armorProtectionLevelFor,
  armorPenetrationRatio,
  enemyArmorProtectionLevel,
  applyArmorProgression,
  isBackpackItem,
  ensureBackpackProgression,
  backpackRarityName,
  backpackRarityMultiplier,
  backpackProgressionCapacity,
  applyBackpackProgression,
  applyEquipmentProgression,
  itemPower,
  applyCharacterGrowth,
  playerCanSeeEnemy,
  enemyCanSeePlayer,
  hasLineOfSight,
  blocked,
  refreshNavigationGridRect,
  playerCoverState,
  setDoorOpen,
  toggleDoorForPlayer,
  doorIsLockedShut,
  moveEnemyToward,
  start,
  stopTrainingRuntime,
  finish,
  get playerMP(){return player.mp},
  set playerMP(v){player.mp=v},
  get playerMaxMP(){return player.maxMP},
  set playerMaxMP(v){player.maxMP=v},
  get playerCasting(){return player.casting},
  set playerCasting(v){player.casting=!!v}
};
const ALERT_SHARE_RANGE=260;
const ALERT_SHARE_MAX=2;
const ALERT_DURATION=8;

function receiveEnemyAlert(enemy,source,x,y,confidence,role){
  if(enemy.dead || enemy===source)return;

  const current=enemy.alertConfidence || 0;

  if(confidence<current*.75)return;

  // 警戒地点が大きく動いたら探索をやり直す（同じ地点への
  // 繰り返しの音で探索が無限にリセットされないよう距離で判定）。
  const alertMoved=
    !enemy.alerted ||
    enemy.alertX===null ||
    enemy.alertY===null ||
    Math.hypot(x-enemy.alertX,y-enemy.alertY)>48;
  if(alertMoved){
    enemy.searchPhase="approach";
    enemy.searchPoints=null;
    enemy.searchIndex=0;
    enemy.searchScanElapsed=0;
  }

  enemy.alerted=true;
  enemy.alertX=x;
  enemy.alertY=y;
  enemy.alertConfidence=Math.min(
    1,
    Math.max(current,confidence)
  );
  enemy.alertTimer=ALERT_DURATION;
  enemy.alertRole=role;
  enemy.alertSource=source;
}

// 同じ建物の敵は全員が警戒に入る（小隊戦）。建物外への
// 警戒共有は従来どおり半径内・最大2体。
function alertBuildingMates(buildingId,source,x,y,confidence,role){
  if(buildingId==null)return;
  for(const enemy of enemies){
    if(enemy.dead||enemy===source)continue;
    if(enemy.buildingId!==buildingId)continue;
    receiveEnemyAlert(enemy,source,x,y,confidence,role);
    enemy.detection=Math.max(Number(enemy.detection)||0,.7);
  }
}

function shareEnemyAlert(source){
  if(
    source.lastSeenX===null ||
    source.lastSeenY===null
  ){
    return;
  }

  alertBuildingMates(
    source.buildingId,source,
    source.lastSeenX,source.lastSeenY,.85,"investigate"
  );

  const candidates=[];

  for(const enemy of enemies){
    if(enemy.dead || enemy===source)continue;
    if(
      source.buildingId!=null&&
      enemy.buildingId===source.buildingId
    )continue;

    const distance=Math.hypot(
      enemy.x-source.x,
      enemy.y-source.y
    );

    if(distance>ALERT_SHARE_RANGE)continue;

    candidates.push({
      enemy,
      distance
    });
  }

  candidates.sort(
    (a,b)=>a.distance-b.distance
  );

  for(
    let i=0;
    i<Math.min(ALERT_SHARE_MAX,candidates.length);
    i++
  ){
    const target=candidates[i].enemy;
    const distance=candidates[i].distance;

    let confidence=Math.max(
      .35,
      1-distance/ALERT_SHARE_RANGE
    );
    // 閉扉・壁越しの呼び声は弱まる（騒音の LOS 減衰と対称）。
    if(!hasLineOfSight(source,target)){
      confidence*=.55;
    }

    receiveEnemyAlert(
      target,
      source,
      source.lastSeenX,
      source.lastSeenY,
      confidence,
      i===0 ? "investigate" : "guard"
    );
    // 呼ばれた近くの敵は振り向いて構える（検知がほぼ満ちる）。
    if(distance<180){
      target.detection=Math.max(Number(target.detection)||0,.85);
    }
  }
}

// 脱出チャネル開始時の襲撃（1レイド1回だけ判定、50%）。
// 260〜340px先に2体が湧き、通常の検知・警戒を経て近づく
// （即時アグロにはしない）。静かに帰れる回も半分残す。
function maybeSpawnExitAmbush(){
  if(exitAmbushRolled)return;
  exitAmbushRolled=true;
  const roll=Math.random();
  if(roll>=.5)return;
  // 警備ポイントの使い道: 警備仕事で溜めた警告1回分（20点）で
  // 襲撃確率を半分にし、来る場合も遠くから気づける。
  const warned=Boolean(window.EFRPetWork?.consumeGuardWarning?.());
  if(warned&&roll>=.25){
    logMessage("警備の知らせで、脱出口の待ち伏せを避けた");
    return;
  }
  let spawned=0;
  for(let i=0;i<2;i++){
    for(let attempt=0;attempt<16;attempt++){
      const angle=Math.random()*Math.PI*2;
      const distance=(warned?340:260)+Math.random()*80;
      const x=player.x+Math.cos(angle)*distance;
      const y=player.y+Math.sin(angle)*distance;
      if(blocked({x,y,r:15}))continue;
      const enemy=window.EFRCombat?.spawnFreshEnemy?.(
        window.EFRGame,x,y,{eliteChance:.06});
      if(!enemy)break;
      enemies.push(enemy);
      spawned++;
      break;
    }
  }
  if(spawned>0){
    logMessage(warned
      ? "警備の知らせどおり、遠くから何かが近づいてくる"
      : "遠くで物音がした。何かが近づいてくる気配がある");
  }
}

function emitNoise(x,y,radius,source="unknown"){
  if(!running)return;
  // 雨音・嵐は音をかき消す（デコイは例外）。接近しやすくなる。
  const noiseScale=source==="decoy"?1:(weatherMods().noise||1);
  noiseEvents.push({
    x,
    y,
    radius:Math.max(1,(Number(radius)||1)*noiseScale),
    source
  });
}

function processNoiseEvents(){
  if(!noiseEvents.length)return;

  const events=noiseEvents.splice(0);

  for(const event of events){
    const heardBuildings=new Set();
    for(const enemy of enemies){
      if(enemy.dead)continue;

      const distance=
        Math.hypot(
          enemy.x-event.x,
          enemy.y-event.y
        );

      if(distance>event.radius)continue;

      let confidence=
        Math.max(
          .2,
          1-distance/event.radius
        );

      if(!hasLineOfSight(
        enemy,
        {x:event.x,y:event.y}
      )){
        confidence*=.55;
      }

      if(
        player.inside &&
        enemy.buildingId!==player.inside.id
      ){
        confidence*=.7;
      }

      if(confidence<.2)continue;

      receiveEnemyAlert(
        enemy,
        null,
        event.x,
        event.y,
        confidence,
        "sound:"+event.source
      );
      if(event.source==="gunshot"&&enemy.buildingId!=null){
        heardBuildings.add(enemy.buildingId);
      }
    }
    // 銃声を聞いた敵の建物の仲間は、半径外でも全員警戒に入る。
    for(const buildingId of heardBuildings){
      alertBuildingMates(
        buildingId,null,event.x,event.y,.6,"sound:gunshot"
      );
    }
  }
}

function updateAlertedEnemy(enemy,dt,speed){
  if(
    !enemy.alerted ||
    enemy.alertX===null ||
    enemy.alertY===null
  ){
    return false;
  }

  enemy.alertTimer=Math.max(
    0,
    enemy.alertTimer-dt
  );

  enemy.alertConfidence=Math.max(
    0,
    enemy.alertConfidence-dt*.035
  );

  if(
    enemy.alertTimer<=0 ||
    enemy.alertConfidence<=.05
  ){
    enemy.alerted=false;
    enemy.alertX=null;
    enemy.alertY=null;
    enemy.lastSeenX=null;
    enemy.lastSeenY=null;
    enemy.alertRole=null;
    enemy.alertSource=null;
    enemy.searchTimer=0;
    enemy.searchPhase=null;
    enemy.searchPoints=null;
    enemy.searchIndex=0;
    enemy.searchScanElapsed=0;
    return false;
  }

  const stealth=window.EFRStealth;

  // リロード中は遮蔽裏に留まる（最後の位置へ突っ込まない）。
  // 警戒地点の方向を見回しながらリロードを終える。
  if(
    Number(enemy.reloadTimer||0)>0 &&
    enemy.weaponProfile?.category==="ranged"
  ){
    const baseAngle=Math.atan2(
      enemy.alertY-enemy.y,
      enemy.alertX-enemy.x
    );
    enemy.searchScanElapsed=
      (Number(enemy.searchScanElapsed)||0)+dt;
    const angle=stealth
      ? stealth.scanFacingAngle(
          baseAngle,
          enemy.searchScanElapsed,
          stealth.GUARD_SCAN_ARC,
          stealth.GUARD_SCAN_PERIOD_SECONDS
        )
      : baseAngle;
    enemy.facingX=Math.cos(angle);
    enemy.facingY=Math.sin(angle);
    return true;
  }

  if(enemy.alertRole==="guard"){
    // 警戒地点を見回す。視線が振れるので、背後を横切る
    // タイミングが生まれる（固定で睨み続けない）。
    const dx=enemy.alertX-enemy.x;
    const dy=enemy.alertY-enemy.y;
    const distance=Math.hypot(dx,dy);
    const baseAngle=distance>4
      ? Math.atan2(dy,dx)
      : (Number.isFinite(enemy.searchBaseAngle)
          ? enemy.searchBaseAngle
          : Math.atan2(enemy.facingY,enemy.facingX));
    enemy.searchScanElapsed=
      (Number(enemy.searchScanElapsed)||0)+dt;
    const angle=stealth
      ? stealth.scanFacingAngle(
          baseAngle,
          enemy.searchScanElapsed,
          stealth.GUARD_SCAN_ARC,
          stealth.GUARD_SCAN_PERIOD_SECONDS
        )
      : baseAngle;
    enemy.facingX=Math.cos(angle);
    enemy.facingY=Math.sin(angle);
    return true;
  }

  // 警戒中の敵は血痕を辿れる: 近くの最新の血痕で探索先を補正する。
  enemy._bloodSenseTimer=(Number(enemy._bloodSenseTimer)||0)-dt;
  if(enemy._bloodSenseTimer<=0){
    enemy._bloodSenseTimer=.5;
    const correction=bloodTrailCorrection(enemy);
    if(
      correction&&
      Math.hypot(correction.x-enemy.alertX,correction.y-enemy.alertY)>24
    ){
      enemy.alertX=correction.x;
      enemy.alertY=correction.y;
      enemy.alertConfidence=Math.max(
        Number(enemy.alertConfidence)||0,.6
      );
      enemy.searchPhase="approach";
      enemy.searchPoints=null;
      enemy.searchIndex=0;
      enemy.searchScanElapsed=0;
    }
  }

  const dx=enemy.alertX-enemy.x;
  const dy=enemy.alertY-enemy.y;
  const distance=Math.hypot(dx,dy)||1;
  const phase=enemy.searchPhase||"approach";

  if(phase==="search" && Array.isArray(enemy.searchPoints)){
    const point=enemy.searchPoints[enemy.searchIndex||0];
    if(!point){
      enemy.searchPhase="guard";
      enemy.alertRole="guard";
      enemy.searchBaseAngle=
        Math.atan2(enemy.facingY,enemy.facingX);
      enemy.searchScanElapsed=0;
      return true;
    }
    const pointDistance=Math.hypot(
      point.x-enemy.x,
      point.y-enemy.y
    );
    if(pointDistance>14){
      moveEnemyToward(
        enemy,
        point.x,
        point.y,
        speed*1.05,
        dt,
        "search"
      );
    }else{
      // 角に着いたら外側を見回す。
      enemy.searchScanElapsed=
        (Number(enemy.searchScanElapsed)||0)+dt;
      enemy.searchTimer=Math.max(
        0,
        (stealth?.SEARCH_SCAN_SECONDS||1.2)-
          enemy.searchScanElapsed
      );
      const baseAngle=Math.atan2(
        point.y-enemy.alertY,
        point.x-enemy.alertX
      );
      const angle=stealth
        ? stealth.scanFacingAngle(
            baseAngle,
            enemy.searchScanElapsed,
            stealth.SEARCH_SCAN_ARC,
            stealth.SEARCH_SCAN_SECONDS*2
          )
        : baseAngle;
      enemy.facingX=Math.cos(angle);
      enemy.facingY=Math.sin(angle);
      if(
        enemy.searchScanElapsed>=
          (stealth?.SEARCH_SCAN_SECONDS||1.2)
      ){
        enemy.searchIndex=(enemy.searchIndex||0)+1;
        enemy.searchScanElapsed=0;
        if(enemy.searchIndex>=enemy.searchPoints.length){
          enemy.searchPhase="guard";
          enemy.alertRole="guard";
          enemy.searchBaseAngle=angle;
        }
      }
    }
    return true;
  }

  // approach: 最後に見た／聞いた位置へ向かう。
  if(distance>18){
    moveEnemyToward(
      enemy,
      enemy.alertX,
      enemy.alertY,
      speed,
      dt
    );
  }else{
    // 着いたら左右の角を覗く探索へ。覗く場所が無ければ警戒へ。
    // 既に地点の上にいる場合は今の向きを接近方向とみなす。
    const approachAngle=distance>4
      ? Math.atan2(dy,dx)
      : Math.atan2(enemy.facingY,enemy.facingX);
    const points=stealth
      ? stealth.searchPointsAround(
          enemy.alertX,
          enemy.alertY,
          approachAngle,
          point=>blocked({x:point.x,y:point.y,r:enemy.r})
        )
      : [];
    if(points.length){
      enemy.searchPhase="search";
      enemy.searchPoints=points;
      enemy.searchIndex=0;
      enemy.searchScanElapsed=0;
      enemy.searchTimer=stealth.SEARCH_SCAN_SECONDS;
    }else{
      enemy.searchPhase="guard";
      enemy.alertRole="guard";
      enemy.searchBaseAngle=approachAngle;
      enemy.searchScanElapsed=0;
      enemy.searchTimer=2.5;
    }
  }

  return true;
}

// （efr_world.js へ移動: buildEnemyNavigationGrid / refreshNavigationGridRect / getEnemyNavigationGrid / findEnemyNavigationPath）

/* 敵の扉開閉: 経路上の閉扉は扉前で0.45秒かけて開ける（ガチャ音＋
 * 開扉音が合図になる。施錠扉は開けられない）。逃走中に扉を
 * 抜けたら、プレイヤーと反対側になった時点で閉めて足止めする。
 * それ以外で敵が勝手に閉めることはない。 */
function doorSideSign(building,x,y){
  const center=doorCenter(building);
  if(!center)return 0;
  const horizontal=building.door.w>=building.door.h;
  const v=horizontal?y-center.y:x-center.x;
  return v>0?1:v<0?-1:0;
}

function nearestClosedDoor(enemy,maxDistance){
  let best=null;
  let bestDistance=Infinity;
  for(const building of world?.buildings||[]){
    if(!building.door || building.door.open)continue;
    if(doorIsLockedShut(building))continue;
    const center=doorCenter(building);
    const d=Math.hypot(enemy.x-center.x,enemy.y-center.y);
    if(d<maxDistance && d<bestDistance){
      best=building;
      bestDistance=d;
    }
  }
  return best;
}

// 開扉チャネル中は立ち止まる。true を返したら移動しない。
function enemyDoorChannelStep(enemy,dt){
  if(!(Number(enemy.doorChannelTimer)>0))return false;
  const building=(world?.buildings||[]).find(
    b=>b.id===enemy.doorChannelBuildingId);
  const center=building?doorCenter(building):null;
  if(
    !building || building.door.open || doorIsLockedShut(building) ||
    !center ||
    Math.hypot(enemy.x-center.x,enemy.y-center.y)>64
  ){
    enemy.doorChannelTimer=0;
    enemy.doorChannelBuildingId=null;
    return false;
  }
  enemy.facingX=(center.x-enemy.x)/
    (Math.hypot(center.x-enemy.x,center.y-enemy.y)||1);
  enemy.facingY=(center.y-enemy.y)/
    (Math.hypot(center.x-enemy.x,center.y-enemy.y)||1);
  enemy.doorChannelTimer-=Math.max(0,Number(dt)||0);
  if(enemy.doorChannelTimer<=0){
    enemy.doorChannelTimer=0;
    enemy.doorChannelBuildingId=null;
    setDoorOpen(building,true,"enemy");
  }
  return true;
}

function enemyFleeCloseDoor(enemy){
  if(enemy.fleeState!=="flee" || enemy.boss)return;
  for(const building of world?.buildings||[]){
    if(!building.door?.open)continue;
    const center=doorCenter(building);
    const d=Math.hypot(enemy.x-center.x,enemy.y-center.y);
    if(d<40 || d>95)continue;
    const enemySide=doorSideSign(building,enemy.x,enemy.y);
    const playerSide=doorSideSign(building,player.x,player.y);
    if(!enemySide || enemySide===playerSide)continue;
    if(doorOccupied(building))continue;
    setDoorOpen(building,false,"enemy");
    return;
  }
}

function moveEnemyToward(enemy,targetX,targetY,speed,dt,goalMode="pursue"){
  const dx=targetX-enemy.x;
  const dy=targetY-enemy.y;
  const distance=Math.hypot(dx,dy)||1;

  if(distance<=1)return true;

  if(enemyDoorChannelStep(enemy,dt))return false;
  enemyFleeCloseDoor(enemy);

  enemy.facingX=dx/distance;
  enemy.facingY=dy/distance;

  const grid=getEnemyNavigationGrid();
  if(!grid)return false;

  const elapsed=Math.max(0,Number(dt)||0);
  enemy.navigationRefreshTimer=Math.max(
    0,
    (Number(enemy.navigationRefreshTimer)||0)-elapsed
  );

  const hasTarget=Number.isFinite(
    Number(enemy.navigationTargetX)
  ) && Number.isFinite(
    Number(enemy.navigationTargetY)
  );
  const targetMoved=!hasTarget || Math.hypot(
    targetX-Number(enemy.navigationTargetX),
    targetY-Number(enemy.navigationTargetY)
  )>=48;

  const needsPath=
    !Array.isArray(enemy.navigationPath) ||
    enemy.navigationGridVersion!==grid.version ||
    enemy.navigationGoalMode!==goalMode ||
    targetMoved ||
    enemy.navigationRefreshTimer<=0;

  if(needsPath){
    const path=findEnemyNavigationPath(
      grid,
      enemy.x,
      enemy.y,
      targetX,
      targetY
    );

    enemy.navigationPath=path||[];
    enemy.navigationPathIndex=0;
    enemy.navigationGridVersion=grid.version;
    enemy.navigationGoalMode=goalMode;
    enemy.navigationTargetX=targetX;
    enemy.navigationTargetY=targetY;
    enemy.navigationRefreshTimer=path && path.length ? .8 : .4;
  }

  const path=enemy.navigationPath;
  if(!path?.length)return false;

  let pathIndex=Math.max(
    0,
    Math.floor(Number(enemy.navigationPathIndex)||0)
  );

  while(pathIndex<path.length){
    const cell=path[pathIndex];
    const waypointX=(cell%grid.cols+.5)*grid.cellSize;
    const waypointY=(Math.floor(cell/grid.cols)+.5)*grid.cellSize;

    if(
      Math.hypot(
        waypointX-enemy.x,
        waypointY-enemy.y
      )<=Math.max(3,grid.cellSize*.55)
    ){
      pathIndex++;
      continue;
    }

    break;
  }

  enemy.navigationPathIndex=pathIndex;
  if(pathIndex>=path.length)return false;

  const cell=path[pathIndex];
  const waypointX=(cell%grid.cols+.5)*grid.cellSize;
  const waypointY=(Math.floor(cell/grid.cols)+.5)*grid.cellSize;
  const moveX=waypointX-enemy.x;
  const moveY=waypointY-enemy.y;
  const waypointDistance=Math.hypot(moveX,moveY)||1;
  const step=Math.min(
    Math.max(0,(Number(speed)||0)*elapsed),
    waypointDistance
  );

  if(step<=0)return false;

  const nextX=enemy.x+moveX/waypointDistance*step;
  const nextY=enemy.y+moveY/waypointDistance*step;

  if(blocked({x:nextX,y:nextY,r:enemy.r})){
    // 閉扉が塞いでいるなら開扉チャネルへ（経路は保持する）。
    // ボスは扉幅より大きく通れないので開けない。
    if(!enemy.boss && !enemy.trainingDummy){
      const building=nearestClosedDoor(enemy,52);
      if(building){
        enemy.doorChannelBuildingId=building.id;
        enemy.doorChannelTimer=.45;
        playHitSound("doorRattle",1,doorCenter(building));
        return false;
      }
    }
    enemy.navigationPath=[];
    enemy.navigationPathIndex=0;
    enemy.navigationRefreshTimer=.12;
    return false;
  }

  enemy.x=nextX;
  enemy.y=nextY;
  enemy.facingX=moveX/waypointDistance;
  enemy.facingY=moveY/waypointDistance;

  // 足音: 実際に移動した時間で0.55秒間隔（プレイヤー側の移動音と
  // 同周期）。カテゴリ別の音色・距離/パン/こもり・同時発音の
  // 近い順6声は efr_expansion.js の空間化層が持つ。静止中は
  // ここを通らないので無音（待ち伏せは音で分からない）。
  enemy.stepTimer=
    (Number.isFinite(enemy.stepTimer)
      ? enemy.stepTimer
      : Math.random()*.55)-elapsed;
  if(enemy.stepTimer<=0){
    enemy.stepTimer=.55;
    const baseSpeed=Number(enemy.baseSpeed||enemy.speed)||0;
    window.EFRCombat?.playEnemyFootstep?.(
      enemy,baseSpeed>0?speed/baseSpeed:1);
  }

  return false;
}

/* ===== 通常敵の行動追加（2026-12-11） =====
 * 巡回・分離・近接の予告振り・遠距離の横移動。ボスの行動は対象外
 * （boss フラグで除外）。数値は efr_expansion.js の enemyTypes 側。 */

// 出現点（home）が未設定の敵（召喚・イベント等）は現在地を home にする。
function ensureEnemyHome(enemy){
  if(Number.isFinite(enemy.homeX)&&Number.isFinite(enemy.homeY))return;
  enemy.homeX=enemy.x;
  enemy.homeY=enemy.y;
  enemy.patrolTargetX=null;
  enemy.patrolTargetY=null;
  enemy.patrolPauseTimer=1+Math.random()*1.5;
  enemy.patrolMoveTimer=0;
}

function enemyPatrolRadius(enemy){
  if(Number(enemy.patrolRadius)>0)return Number(enemy.patrolRadius);
  return enemy.role&&enemy.role!=="melee"?70:100;
}

// 未警戒時の巡回: home 周辺をゆっくり徘徊し、時々立ち止まる。
// 警戒が切れて home から離れている場合はまず home へ戻ってから巡回を再開。
// 移動は moveEnemyToward（A*）経由なので壁は越えない。巡回先は
// 建物内スポーンなら同じ建物内、屋外スポーンなら建物外に限る。
function updateEnemyPatrol(enemy,dt){
  ensureEnemyHome(enemy);
  const radius=enemyPatrolRadius(enemy);
  const baseSpeed=Number(enemy.baseSpeed||enemy.speed)||40;
  const ratio=Number(enemy.patrolSpeedRatio)>0
    ? Number(enemy.patrolSpeedRatio)
    : .5;
  const patrolSpeed=baseSpeed*ratio;
  const homeDistance=Math.hypot(
    enemy.homeX-enemy.x,
    enemy.homeY-enemy.y
  );

  const hasTarget=
    Number.isFinite(enemy.patrolTargetX)&&
    Number.isFinite(enemy.patrolTargetY);

  if(!hasTarget){
    // 遠くまで追って警戒が切れた直後は、休止せず home へ帰る。
    if(homeDistance>radius*1.25){
      enemy.patrolTargetX=enemy.homeX;
      enemy.patrolTargetY=enemy.homeY;
      enemy.patrolMoveTimer=0;
    }else{
      enemy.patrolPauseTimer=Math.max(
        0,
        (Number(enemy.patrolPauseTimer)||0)-dt
      );
      if(enemy.patrolPauseTimer>0)return;

      const building=enemy.buildingId!=null
        ? world.buildings.find(b=>b.id===enemy.buildingId)
        : null;
      let picked=null;
      for(let attempt=0;attempt<8&&!picked;attempt++){
        const angle=Math.random()*Math.PI*2;
        // sqrt で円内に均一に散らす（中心寄りの偏りを避ける）。
        const dist=radius*(.35+.65*Math.sqrt(Math.random()));
        const tx=enemy.homeX+Math.cos(angle)*dist;
        const ty=enemy.homeY+Math.sin(angle)*dist;
        if(building){
          const margin=(Number(enemy.r)||15)+18;
          if(
            tx<building.x+margin||tx>building.x+building.w-margin||
            ty<building.y+margin||ty>building.y+building.h-margin
          )continue;
        }else if(world.buildings.some(b=>
          tx>b.x-10&&tx<b.x+b.w+10&&ty>b.y-10&&ty<b.y+b.h+10
        )){
          continue;
        }
        if(blocked({x:tx,y:ty,r:enemy.r}))continue;
        picked={x:tx,y:ty};
      }
      if(!picked){
        enemy.patrolPauseTimer=1+Math.random();
        return;
      }
      enemy.patrolTargetX=picked.x;
      enemy.patrolTargetY=picked.y;
      enemy.patrolMoveTimer=0;
    }
  }

  enemy.patrolMoveTimer=(Number(enemy.patrolMoveTimer)||0)+dt;
  moveEnemyToward(
    enemy,
    enemy.patrolTargetX,
    enemy.patrolTargetY,
    patrolSpeed,
    dt,
    "patrol"
  );

  const reached=Math.hypot(
    enemy.patrolTargetX-enemy.x,
    enemy.patrolTargetY-enemy.y
  )<10;
  // 経路が塞がって進めない場合は諦めて次の巡回先へ（張り付き防止）。
  if(reached||enemy.patrolMoveTimer>7){
    enemy.patrolTargetX=null;
    enemy.patrolTargetY=null;
    enemy.patrolMoveTimer=0;
    enemy.patrolPauseTimer=1.2+Math.random()*2;
  }
}

// 敵同士の分離: 近すぎるペアを互いに押し離して重なりを防ぐ。
// 押し出し先が壁なら軸ごとに試し、それでも駄目なら動かさない
// （壁抜け防止）。ボスは動かさず、相手だけが離れる。
function applyEnemySeparation(dt){
  if(window.EFRTraining?.isActive?.())return;
  const maxStep=70*Math.max(0,Number(dt)||0);
  if(maxStep<=0)return;

  const tryMove=(enemy,nx,ny)=>{
    if(!blocked({x:nx,y:ny,r:enemy.r})){
      enemy.x=nx;
      enemy.y=ny;
      return;
    }
    if(!blocked({x:nx,y:enemy.y,r:enemy.r})){
      enemy.x=nx;
      return;
    }
    if(!blocked({x:enemy.x,y:ny,r:enemy.r})){
      enemy.y=ny;
    }
  };

  for(let i=0;i<enemies.length;i++){
    const a=enemies[i];
    if(a.dead)continue;
    for(let j=i+1;j<enemies.length;j++){
      const b=enemies[j];
      if(b.dead)continue;
      if(a.boss&&b.boss)continue;
      const minDistance=((Number(a.r)||15)+(Number(b.r)||15))*.92;
      let dx=b.x-a.x;
      let dy=b.y-a.y;
      if(Math.abs(dx)>minDistance||Math.abs(dy)>minDistance)continue;
      let distance=Math.hypot(dx,dy);
      if(distance>=minDistance)continue;
      if(distance<.01){
        // 完全一致時はペアごとに決定的な方向へ散らす。
        const angle=(i*31+j*17)%360*Math.PI/180;
        dx=Math.cos(angle);
        dy=Math.sin(angle);
        distance=1;
      }
      const push=Math.min((minDistance-distance)/2,maxStep);
      const ux=dx/distance;
      const uy=dy/distance;
      if(!a.boss)tryMove(a,a.x-ux*push,a.y-uy*push);
      if(!b.boss)tryMove(b,b.x+ux*push,b.y+uy*push);
    }
  }
}

// 近接の予告振り: 予告（windup、方向固定・停止）→ 扇判定 → 硬直（recover）。
// ダメージは従来の接触ダメージ（contactDamage）をそのまま使う。
// 戻り値 true の間は通常移動を止める。
function updateEnemySwing(enemy,dt,spottedPlayer,distanceToPlayer){
  if(enemy.boss)return false;
  // 戦士クラス（短剣は速い単発の振り。コンボにはしない）または
  // 武器なしの敵が予告振りを使う。遠距離クラスは射撃側が担当。
  const profile=enemy.weaponProfile;
  if(profile&&profile.category!=="melee")return false;
  if(!profile&&enemy.role&&enemy.role!=="melee")return false;
  const windup=Number(enemy.swingWindup)>0?Number(enemy.swingWindup):.42;
  const arc=Number(enemy.swingArc)>0?Number(enemy.swingArc):1.45;
  const range=Number(enemy.swingRange)>0?Number(enemy.swingRange):54;
  const cooldown=Number(enemy.swingCooldown)>0
    ? Number(enemy.swingCooldown)
    : .55;

  const petState=
    enemy.aggroTarget==="pet"&&Number(enemy.aggroTimer||0)>0
      ? window.EFRPet?.getAggroPetState?.()
      : null;
  const swingTarget=petState||player;

  if(enemy.swingState==="windup"){
    enemy.facingX=Math.cos(enemy.swingAngle);
    enemy.facingY=Math.sin(enemy.swingAngle);
    enemy.swingTimer=Math.max(0,(Number(enemy.swingTimer)||0)-dt);
    if(enemy.swingTimer<=0){
      const dx=swingTarget.x-enemy.x;
      const dy=swingTarget.y-enemy.y;
      const d=Math.hypot(dx,dy);
      if(
        d<=range+(Number(swingTarget.r)||12)&&
        angleDifference(enemy.swingAngle,Math.atan2(dy,dx))<=arc/2&&
        (Number(enemy.meleeDamageTimer)||0)<=0&&
        hasLineOfSight(enemy,swingTarget)
      ){
        if(petState){
          // ペット被ダメージは0.6倍（盾役の耐久調整）。
          petState.hp-=(Number(enemy.contactDamage)||8)*.6;
          petState.hitPulse=1;
          enemy.meleeDamageTimer=.65;
        }else{
        applyEnemyAttackToPlayer(enemy,enemy.contactDamage);
        }
        // 鈍器は命中時にプレイヤーを押し出す。
        const knockback=petState?0:Number(profile?.swing?.knockback)||0;
        if(knockback>0&&d>0){
          const nx=player.x+dx/d*knockback;
          const ny=player.y+dy/d*knockback;
          if(!blocked({x:nx,y:ny,r:player.r})){
            player.x=nx;
            player.y=ny;
          }
        }
      }
      spawnMeleeFx({
        kind:"arc",
        x:enemy.x,
        y:enemy.y,
        angle:enemy.swingAngle,
        range:range+4,
        spread:arc/2,
        color:"#ffb46e",
        t:0,
        ttl:.18
      });
      enemy.swingState="recover";
      enemy.swingTimer=cooldown;
    }
    return true;
  }

  if(enemy.swingState==="recover"){
    enemy.swingTimer=Math.max(0,(Number(enemy.swingTimer)||0)-dt);
    if(enemy.swingTimer<=0)enemy.swingState=null;
    return enemy.swingState==="recover";
  }

  // 開始条件: 発見済みで、振りが届く少し手前まで近づいたとき。
  // 予告中にプレイヤー速度185px/sで扇の外へ出られる余地を残す。
  const swingDistance=petState
    ? Math.hypot(petState.x-enemy.x,petState.y-enemy.y)
    : distanceToPlayer;
  if(
    (spottedPlayer||petState)&&
    swingDistance<=range*.92&&
    hasLineOfSight(enemy,swingTarget)
  ){
    enemy.swingState="windup";
    enemy.swingTimer=windup;
    enemy.swingAngle=Math.atan2(
      swingTarget.y-enemy.y,swingTarget.x-enemy.x);
    enemy.facingX=Math.cos(enemy.swingAngle);
    enemy.facingY=Math.sin(enemy.swingAngle);
    return true;
  }
  return false;
}

// 近接突進: 略奪者・偵察兵だけが持つ、予告付きの距離詰め。
// 90〜150px で構え（0.35秒・停止）、260px/s で0.35秒突進して
// 通常の予告振りへ移行する。予告中は重い一撃（25以上・鈍器・
// 爆発）で中断できる（resolveEnemyDamage 側）。戻り値 true の
// 間は通常移動を止める。
function updateEnemyLunge(enemy,dt,spottedPlayer,distanceToPlayer){
  enemy.lungeCooldown=Math.max(0,(Number(enemy.lungeCooldown)||0)-dt);
  if(enemy.boss)return false;
  if(enemy.key!=="melee"&&enemy.key!=="scout")return false;
  const profile=enemy.weaponProfile;
  if(profile&&profile.category!=="melee")return false;

  if(enemy.lungeState==="telegraph"){
    enemy.facingX=Math.cos(enemy.lungeAngle);
    enemy.facingY=Math.sin(enemy.lungeAngle);
    enemy.lungeTimer=Math.max(0,(Number(enemy.lungeTimer)||0)-dt);
    if(enemy.lungeTimer<=0){
      enemy.lungeState="lunge";
      enemy.lungeTimer=.35;
      // 突進方向は発動時点でプレイヤー位置へ固定する
      // （横へ避ければ当たらない）。
      enemy.lungeAngle=Math.atan2(
        player.y-enemy.y,player.x-enemy.x);
      enemy.facingX=Math.cos(enemy.lungeAngle);
      enemy.facingY=Math.sin(enemy.lungeAngle);
    }
    return true;
  }

  if(enemy.lungeState==="exhausted"){
    // 三連突進の後の息切れ（背後取りの好機）。
    enemy.lungeTimer=Math.max(0,(Number(enemy.lungeTimer)||0)-dt);
    if(enemy.lungeTimer<=0){
      enemy.lungeState=null;
      enemy.lungeCooldown=2.5;
    }
    return true;
  }

  if(enemy.lungeState==="lunge"){
    enemy.lungeTimer=Math.max(0,(Number(enemy.lungeTimer)||0)-dt);
    const step=260*dt;
    const nx=enemy.x+Math.cos(enemy.lungeAngle)*step;
    const ny=enemy.y+Math.sin(enemy.lungeAngle)*step;
    if(!blocked({x:nx,y:ny,r:enemy.r})){
      enemy.x=nx;enemy.y=ny;
    }else if(!blocked({x:nx,y:enemy.y,r:enemy.r})){
      enemy.x=nx;
    }else if(!blocked({x:enemy.x,y:ny,r:enemy.r})){
      enemy.y=ny;
    }else{
      enemy.lungeTimer=0;
    }
    if(enemy.lungeTimer<=0){
      // 強個体略奪者の三連突進: 最大3回連続、2回目以降は
      // 予告0.25秒。3回後は1.2秒の息切れ。
      if(enemy.elite&&enemy.key==="melee"){
        enemy.lungeChain=(Number(enemy.lungeChain)||0)+1;
        if(enemy.lungeChain<3){
          enemy.lungeState="telegraph";
          enemy.lungeTimer=.25;
          enemy.lungeAngle=Math.atan2(
            player.y-enemy.y,player.x-enemy.x);
          return true;
        }
        enemy.lungeChain=0;
        enemy.lungeState="exhausted";
        enemy.lungeTimer=1.2;
        return true;
      }
      enemy.lungeState=null;
      enemy.lungeCooldown=2.5;
    }
    return true;
  }

  // 強個体偵察兵「攪乱」: プレイヤーの周囲を周回し、3秒ごとに
  // 短い突進。方向転換の瞬間（速度が落ちる所）が狙い目。
  if(
    enemy.elite&&enemy.key==="scout"&&spottedPlayer&&
    !enemy.swingState&&distanceToPlayer>=70&&distanceToPlayer<=240
  ){
    enemy.orbitTimer=(Number(enemy.orbitTimer)||0)+dt;
    if(enemy.orbitTimer>=3&&enemy.lungeCooldown<=0){
      enemy.orbitTimer=0;
      enemy.lungeState="telegraph";
      enemy.lungeTimer=.25;
      enemy.lungeAngle=Math.atan2(
        player.y-enemy.y,player.x-enemy.x);
      return true;
    }
    const orbitDir=enemy.orbitDir||(enemy.orbitDir=Math.random()<.5?1:-1);
    const toPlayer=Math.atan2(player.y-enemy.y,player.x-enemy.x);
    const radial=distanceToPlayer>150?-0.6:distanceToPlayer<110?0.6:0;
    const moveAngle=toPlayer+orbitDir*(Math.PI/2)+radial;
    const orbitSpeed=(Number(enemy.speed)||115)*1.25*
      (0.75+0.25*Math.sin(enemy.orbitTimer*2.1));
    const nx=enemy.x+Math.cos(moveAngle)*orbitSpeed*dt;
    const ny=enemy.y+Math.sin(moveAngle)*orbitSpeed*dt;
    if(!blocked({x:nx,y:ny,r:enemy.r})){enemy.x=nx;enemy.y=ny;}
    enemy.facingX=Math.cos(toPlayer);
    enemy.facingY=Math.sin(toPlayer);
    return true;
  }

  if(
    spottedPlayer&&
    enemy.lungeCooldown<=0&&
    !enemy.swingState&&
    distanceToPlayer>=90&&
    distanceToPlayer<=150&&
    hasLineOfSight(enemy,player)
  ){
    enemy.lungeState="telegraph";
    enemy.lungeTimer=.35;
    enemy.lungeAngle=Math.atan2(player.y-enemy.y,player.x-enemy.x);
    enemy.facingX=Math.cos(enemy.lungeAngle);
    enemy.facingY=Math.sin(enemy.lungeAngle);
    spawnMeleeFx({
      kind:"arc",
      x:enemy.x,
      y:enemy.y,
      angle:enemy.lungeAngle,
      range:70,
      spread:.35,
      color:"#ff8a5c",
      t:0,
      ttl:.35
    });
    return true;
  }
  return false;
}

/* 強個体武装兵「号令」: 周囲の敵の検知を即座に最大化し、
   移動速度+15%を5秒。手榴弾（遮蔽への回答）と役割を分ける。 */
function updateEliteRally(enemy,dt,spottedPlayer){
  enemy.rallyCooldown=Math.max(0,(Number(enemy.rallyCooldown)||0)-dt);
  if(!enemy.elite||enemy.key!=="rifle"||enemy.boss)return false;
  if(!spottedPlayer||enemy.rallyCooldown>0)return false;
  const allies=enemies.filter(e=>e&&!e.dead&&e!==enemy&&
    Math.hypot(e.x-enemy.x,e.y-enemy.y)<=300);
  if(!allies.length)return false;
  enemy.rallyCooldown=12;
  for(const ally of allies){
    ally.detection=1;
    ally.alerted=true;
    ally.alertX=player.x;
    ally.alertY=player.y;
    ally.alertConfidence=1;
    ally.rallyTimer=5;
  }
  spawnMeleeFx({
    kind:"ring",x:enemy.x,y:enemy.y,range:120,
    color:"#ffd166",t:0,ttl:.4
  });
  playHitSound("aggro",1,enemy);
  logMessage(enemy.name+"の号令！ 周囲の敵が一斉に気づいた");
  return false;
}

/* 強個体狙撃兵「貫通弾」: 細い赤線0.8秒の予告の後に、木・
   薄い遮蔽を貫通する一射（壁・建物は貫通しない）。
   予告線が見えたら遮蔽ごと位置を変える必要がある。 */
function updateElitePierce(enemy,dt,spottedPlayer,distanceToPlayer){
  enemy.pierceCooldown=Math.max(0,(Number(enemy.pierceCooldown)||0)-dt);
  if(!enemy.elite||enemy.key!=="sniper"||enemy.boss)return false;
  if(enemy.pierceState==="telegraph"){
    enemy.pierceTimer=Math.max(0,(Number(enemy.pierceTimer)||0)-dt);
    enemy.facingX=Math.cos(enemy.pierceAngle);
    enemy.facingY=Math.sin(enemy.pierceAngle);
    if(enemy.pierceTimer<=0){
      enemy.pierceState=null;
      enemy.pierceCooldown=7;
      window.EFRCombat?.spawnEnemyShot?.(enemy,enemy.pierceAngle,{
        damage:24,speed:900,range:620,radius:2.2,
        pierceCover:true,color:"#ff5a4c"
      });
      playHitSound("grenadeThrow");
    }
    return true;
  }
  if(
    spottedPlayer&&enemy.pierceCooldown<=0&&
    distanceToPlayer>=200&&distanceToPlayer<=520&&
    !enemy.fleeState
  ){
    enemy.pierceState="telegraph";
    enemy.pierceTimer=.8;
    enemy.pierceAngle=Math.atan2(
      player.y-enemy.y,player.x-enemy.x);
    return true;
  }
  return false;
}

// 敵の手榴弾: 武装兵・偵察兵だけが持つ、遮蔽裏と陣取りへの回答。
// プレイヤーの位置を把握していて（発見中、または警戒確信度が高い）、
// 視線が切れているか同じ場所に陣取っているときに投げる。構え0.7秒
// （重い一撃で中断可、突進の予告と同じ規則）→放物線で飛んで着弾円を
// 表示→着地後1.05秒で爆発。動けば避けられる圧力で、不可避ダメージ
// にはしない。所持は個体ごとに2個（強個体3個）、同時進行（構え＋
// 飛行・導火中）は全体で2つまでで、部隊の絨毯爆撃を防ぐ。
const ENEMY_GRENADE_WINDUP=.7;
const ENEMY_GRENADE_FLIGHT_MS=750;
const ENEMY_GRENADE_FUSE_MS=1050;
const ENEMY_GRENADE_RADIUS=75;
const ENEMY_GRENADE_PLAYER_DAMAGE=34;
const ENEMY_GRENADE_ENEMY_DAMAGE=45;
const ENEMY_GRENADE_COOLDOWN=9;
const ENEMY_GRENADE_MAX_ACTIVE=2;

function enemyGrenadeActiveCount(){
  let count=pendingExplosions.filter(boom=>boom.enemyGrenade).length;
  for(const e of enemies){
    if(e&&!e.dead&&e.grenadeState==="windup")count++;
  }
  return count;
}

function updateEnemyGrenade(enemy,dt,spottedPlayer,distanceToPlayer){
  enemy.grenadeCooldown=Math.max(
    0,(Number(enemy.grenadeCooldown)||0)-dt);
  if(enemy.boss||enemy.trainingDummy)return false;
  if(enemy.key!=="rifle"&&enemy.key!=="scout")return false;
  if(enemy.weaponProfile?.category!=="ranged")return false;
  if(enemy.grenadeCharges===undefined){
    enemy.grenadeCharges=enemy.elite?3:2;
  }

  if(enemy.grenadeState==="windup"){
    enemy.facingX=Math.cos(enemy.grenadeAngle);
    enemy.facingY=Math.sin(enemy.grenadeAngle);
    enemy.grenadeTimer=Math.max(
      0,(Number(enemy.grenadeTimer)||0)-dt);
    if(enemy.grenadeTimer<=0){
      enemy.grenadeState=null;
      enemy.grenadeCharges=Math.max(0,enemy.grenadeCharges-1);
      enemy.grenadeCooldown=ENEMY_GRENADE_COOLDOWN;
      const now=performance.now();
      pendingExplosions.push({
        x:enemy.grenadeTargetX,
        y:enemy.grenadeTargetY,
        r:ENEMY_GRENADE_RADIUS,
        damage:ENEMY_GRENADE_ENEMY_DAMAGE,
        playerDamage:ENEMY_GRENADE_PLAYER_DAMAGE,
        enemyGrenade:true,
        fromX:enemy.x,
        fromY:enemy.y,
        thrownAt:now,
        landAt:now+ENEMY_GRENADE_FLIGHT_MS,
        at:now+ENEMY_GRENADE_FLIGHT_MS+ENEMY_GRENADE_FUSE_MS
      });
      playHitSound("grenadeThrow");
    }
    return true;
  }

  if(enemy.grenadeCharges<=0||enemy.grenadeCooldown>0)return false;
  if(Number(enemy.reloadTimer||0)>0)return false;
  if(
    Number(enemy.freezeTimer||0)>0||
    Number(enemy.blindTimer||0)>0
  )return false;
  if(enemy.fleeState||enemy.swingState||enemy.lungeState)return false;

  // 位置把握: 発見中か、警戒確信度が高い（最後の位置が新しい）。
  const knowsPosition=spottedPlayer||
    (enemy.alerted&&Number(enemy.alertConfidence||0)>=.75);
  if(!knowsPosition)return false;
  const targetX=spottedPlayer
    ? player.x
    : (enemy.lastSeenX??enemy.alertX);
  const targetY=spottedPlayer
    ? player.y
    : (enemy.lastSeenY??enemy.alertY);
  if(!Number.isFinite(targetX)||!Number.isFinite(targetY))return false;
  const targetDistance=Math.hypot(
    targetX-enemy.x,targetY-enemy.y);
  if(targetDistance<150||targetDistance>360)return false;

  // 遮蔽裏（視線が切れている）か、陣取り中だけが対象。
  // 煙幕で姿を消して留まるのも遮蔽裏として扱う（最後の位置へ
  // 投げるので、煙の中で動けば外れる）。
  const behindCover=!hasLineOfSight(enemy,player);
  const camping=playerCampTimer>=2.2;
  if(!behindCover&&!camping)return false;
  if(enemyGrenadeActiveCount()>=ENEMY_GRENADE_MAX_ACTIVE)return false;

  // 着弾点は把握位置に少しの誤差。留まれば当たるが、構えと
  // 着弾円を見て動けば外れる。
  const spread=18;
  enemy.grenadeTargetX=Math.max(30,Math.min(WORLD_W-30,
    targetX+(Math.random()*2-1)*spread));
  enemy.grenadeTargetY=Math.max(30,Math.min(WORLD_H-30,
    targetY+(Math.random()*2-1)*spread));
  enemy.grenadeState="windup";
  enemy.grenadeTimer=ENEMY_GRENADE_WINDUP;
  enemy.grenadeAngle=Math.atan2(
    enemy.grenadeTargetY-enemy.y,
    enemy.grenadeTargetX-enemy.x);
  enemy.facingX=Math.cos(enemy.grenadeAngle);
  enemy.facingY=Math.sin(enemy.grenadeAngle);
  spawnMeleeFx({
    kind:"arc",
    x:enemy.x,
    y:enemy.y,
    angle:enemy.grenadeAngle,
    range:64,
    spread:.4,
    color:"#ffb347",
    t:0,
    ttl:ENEMY_GRENADE_WINDUP
  });
  playHitSound("grenadeWarn");
  logMessage((enemy.name||"敵")+"が手榴弾を構えた");
  return true;
}

// 遠距離の横移動: 射撃直後（strafePending）と、プレイヤーが近づきすぎた
// ときに、プレイヤーに対して横方向へ短く位置を変える。照準中は動かない
// （予告扇の固定を崩さない）。戻り値 true の間は通常の接近/後退を止める。
function updateEnemyStrafe(enemy,dt,speed,desiredRange,d,dx,dy){
  enemy.strafeCooldownTimer=Math.max(
    0,
    (Number(enemy.strafeCooldownTimer)||0)-dt
  );

  const hasTarget=
    Number.isFinite(enemy.strafeTargetX)&&
    Number.isFinite(enemy.strafeTargetY);

  if(!hasTarget){
    const lowHp=enemy.hp<=Math.max(1,enemy.maxHp)*.4;
    const wantStrafe=
      enemy.strafePending||
      (!enemy.noRetreat&&d<desiredRange*.62)||
      // 遮蔽への退避: リロード中・瀕死では遮蔽の陰へ下がる。
      Number(enemy.reloadTimer||0)>0||
      lowHp;
    if(
      !wantStrafe||
      enemy.strafeCooldownTimer>0||
      enemy.aiming
    ){
      return false;
    }
    const strafeDistance=Number(enemy.strafeDistance)>0
      ? Number(enemy.strafeDistance)
      : 44;
    const sign=Math.random()<.5?-1:1;
    // 横方向＋（近すぎる場合のみ）少し後ろへ。
    const back=!enemy.noRetreat&&d<desiredRange*.62?.45:0;
    // 候補は左右×2距離。リロード中はプレイヤーへの視線が
    // 切れる位置（遮蔽の陰）を優先し、遮蔽裏でリロードする。
    const preferCover=
      Number(enemy.reloadTimer||0)>0||lowHp;
    const candidates=[];
    for(const s of [sign,-sign]){
      for(const distScale of (preferCover?[1,1.7,2.6]:[1,1.7])){
        const dist=strafeDistance*distScale;
        const tx=enemy.x+(-dy/d)*s*dist-(dx/d)*dist*back;
        const ty=enemy.y+(dx/d)*s*dist-(dy/d)*dist*back;
        if(blocked({x:tx,y:ty,r:enemy.r}))continue;
        candidates.push({
          x:tx,
          y:ty,
          cover:!hasLineOfSight({x:tx,y:ty},player)
        });
      }
    }
    const picked=window.EFRStealth
      ? window.EFRStealth.pickCoverStrafe(candidates,preferCover)
      : (candidates[0]||null);
    enemy.strafePending=false;
    if(!picked){
      enemy.strafeCooldownTimer=1;
      return false;
    }
    enemy.strafeTargetX=picked.x;
    enemy.strafeTargetY=picked.y;
    enemy.strafeMoveTimer=.6;
  }

  enemy.strafeMoveTimer=Math.max(
    0,
    (Number(enemy.strafeMoveTimer)||0)-dt
  );
  moveEnemyToward(
    enemy,
    enemy.strafeTargetX,
    enemy.strafeTargetY,
    speed*1.15,
    dt,
    "strafe"
  );
  const reached=Math.hypot(
    enemy.strafeTargetX-enemy.x,
    enemy.strafeTargetY-enemy.y
  )<8;
  if(reached||enemy.strafeMoveTimer<=0){
    enemy.strafeTargetX=null;
    enemy.strafeTargetY=null;
    enemy.strafePending=false;
    enemy.strafeCooldownTimer=Number(enemy.strafeCooldown)>0
      ? Number(enemy.strafeCooldown)
      : 2.6;
  }
  return true;
}

// 敵からプレイヤーへの攻撃の共通処理（接触・ボスの振り/叩きつけ/突進が使う）
function applyEnemyAttackToPlayer(enemy,rawDamage){
  const armor=equippedArmor();

  const hitSlot=
    window.EFRDurability?.resolveHitLocation?.() ||
    "chest";

  const hitReduction=
    window.EFRDurability?.getArmorReduction?.(
      hitSlot
    ) ?? 0;

  const attackDownFactor=
    Number(enemy.attackDownTimer||0)>0
      ? Math.max(
          0,
          Math.min(1,Number(enemy.attackDownMultiplier)||.7)
        )
      : 1;
  const baseDamage=(
    rawDamage!==undefined &&
    rawDamage!==null &&
    Number.isFinite(Number(rawDamage))
      ? Number(rawDamage)
      : (
          enemy.contactDamage!==undefined &&
          enemy.contactDamage!==null &&
          Number.isFinite(Number(enemy.contactDamage))
            ? Number(enemy.contactDamage)
            : 10
        )
  )*attackDownFactor*(Number(enemy.buffTimer||0)>0?1.3:1);

  const outgoingDamage=
    window.EFRMagic?.modifyOutgoingDamage?.(
      baseDamage,
      enemy
    ) ?? baseDamage;

  // 敵近接の防具扱い（段階6）: 鈍器クラスだけ部位軽減の50%
  // （上限4）を無視する。刃物・素手・ボスのモーション・遠距離種
  // の接触は軽減をそのまま受ける。順序は 部位抽選→軽減（鈍器
  // 無視込み）→魔法（防御バフ/バリア）→食事%→オプション%。
  const bluntIgnore=
    window.EFRWeaponClass?.enemyMeleeArmorIgnore?.(
      enemy.weaponProfile?.class,hitReduction) || 0;
  let incomingDamage=
    Math.max(
      1,
      outgoingDamage-hitReduction+bluntIgnore
    );

  if(
    Number(enemy.efrPetDebuffAttackMultiplier||1)<1
  ){
    incomingDamage=
      Math.max(
        1,
        Math.round(
          incomingDamage*
          Number(
            enemy.efrPetDebuffAttackMultiplier||1
          )
        )
      );
  }

  incomingDamage=window.EFRMagic?.modifyIncomingDamage?.(player,incomingDamage) ?? incomingDamage;
  const foodReduction=Math.max(0,Number(player.foodBuff?.damageReduction)||0);
  const drinkReduction=Math.max(0,Number(player.drinkBuff?.damageReduction)||0);
  const totalReduction=Math.min(.75,foodReduction+drinkReduction);
  if(totalReduction>0){
    incomingDamage=Math.max(1,Math.round(incomingDamage*(1-totalReduction)));
  }

  if(
    (player.petSurvivalTimer||0)>0
  ){
    incomingDamage=
      Math.max(
        1,
        Math.round(
          incomingDamage*.75
        )
      );

    if(
      !player.petSurvivalGuardUsed &&
      player.hp-incomingDamage<=0
    ){
      incomingDamage=
        Math.max(
          0,
          player.hp-1
        );

      player.petSurvivalGuardUsed=true;
    }
  }

  // 防具オプション: %軽減・回避・反射・不屈
  incomingDamage=
    window.EFREquipmentOptions?.modifyIncomingHit?.(
      incomingDamage,
      enemy
    ) ?? incomingDamage;

  player.hp-=incomingDamage;
  // 刃物クラスだけ出血する。鈍器・素手・ボスのモーション・
  // 魔法使いの接触は出血しない（脚・痛みは部位と量で判定）。
  const enemyClass=enemy.weaponProfile?.class;
  rollPlayerInjury({
    damage:incomingDamage,
    kind:window.EFRSpecTables.BLADE_WEAPON_CLASSES.includes(enemyClass)
      ? "blade"
      : enemyClass==="staff"
        ? "magic"
        : "blunt",
    hitSlot,
    penetrated:outgoingDamage>(hitReduction-bluntIgnore)
  });
  notePlayerDamageDirection(enemy.x,enemy.y,incomingDamage);

  window.EFRDurability?.damageArmor?.(
    1,
    hitSlot
  );
  window.EFRDurability?.damageShield?.(1);

  // 近接被弾の間隔は敵ごとに持つ。囲まれるほど被弾頻度が上がる
  // （全体共有だと何体に囲まれても0.65秒に1回しか当たらなかった）。
  enemy.meleeDamageTimer=.65;
  return incomingDamage;
}

// ボスの攻撃エフェクト（振りの弧・叩きつけの衝撃波）
const bossFx=[];
function spawnBossFx(fx){bossFx.push(fx);}

const meleeFx=[];

function spawnMeleeFx(fx){meleeFx.push(fx);}

function updateMeleeFx(dt){
  for(let i=meleeFx.length-1;i>=0;i--){
    meleeFx[i].t+=dt;
    if(meleeFx[i].t>=meleeFx[i].ttl)meleeFx.splice(i,1);
  }
}

function drawMeleeFx(){
  for(const fx of meleeFx){
    const k=1-fx.t/fx.ttl;
    ctx.save();
    if(fx.kind==="arc"){
      // 扇形のベタ塗りではなく、外周に沿った細い帯で軌跡を表す。
      const lw=fx.sweep ? 8 : Math.round(6+fx.spread*3.5);
      const r=Math.max(6,fx.range-lw/2);
      ctx.strokeStyle=fx.color;
      ctx.lineCap="round";
      ctx.lineWidth=lw;
      if(fx.sweep){
        // 通常近接攻撃：帯が姿勢（family別モーション）の進行に合わせて
        // 掃引される（残像2段つき）。帯の半幅も動きごとに変える。
        const bandHalf={
          swing:.48,spin:.34,triple:.34,cleave:.55,
          pull:.42,farmSingle:.30,chainsaw:.36
        }[fx.sweep.mode]??.48;
        for(let s=0;s<3;s++){
          const sp=Math.min(1,Math.max(0,(fx.t-s*.03)/fx.sweep.dur));
          const off=meleeSwingPose({
            t:sp*fx.sweep.dur,dur:fx.sweep.dur,
            dir:fx.sweep.dir,amp:fx.sweep.amp,mode:fx.sweep.mode
          })?.rot||0;
          ctx.globalAlpha=.7*k*(s===0 ? 1 : s===1 ? .38 : .16);
          ctx.beginPath();
          ctx.arc(fx.x,fx.y,r,fx.angle+off-bandHalf,fx.angle+off+bandHalf);
          ctx.stroke();
        }
      }else{
        ctx.globalAlpha=.7*k;
        ctx.beginPath();
        ctx.arc(fx.x,fx.y,r,fx.angle-fx.spread,fx.angle+fx.spread);
        ctx.stroke();
      }
    }else if(fx.kind==="ring"){
      ctx.globalAlpha=.85*k;
      ctx.strokeStyle=fx.color;
      ctx.lineWidth=3;
      ctx.beginPath();
      ctx.arc(fx.x,fx.y,Math.max(4,fx.range*(1-k*.55)),0,Math.PI*2);
      ctx.stroke();
    }else if(fx.kind==="line"){
      ctx.globalAlpha=.85*k;
      ctx.strokeStyle=fx.color;
      ctx.lineWidth=5;
      ctx.beginPath();
      ctx.moveTo(fx.x,fx.y);
      ctx.lineTo(fx.x+Math.cos(fx.angle)*fx.range,fx.y+Math.sin(fx.angle)*fx.range);
      ctx.stroke();
    }
    ctx.restore();
  }

  // attackFlash（近接.14秒／銃.12秒でセットされ減衰するだけだった値）を
  // プレイヤー前方へ広がる短い弧として描く。判定には使わない。
  if(attackFlash>0){
    const k=Math.min(1,attackFlash/.14);
    const ang=Math.atan2(player.facingY,player.facingX);
    ctx.save();
    ctx.globalAlpha=.55*k;
    ctx.strokeStyle="#fff3d6";
    ctx.lineCap="round";
    ctx.lineWidth=3+3*k;
    ctx.beginPath();
    ctx.arc(player.x,player.y,20+10*(1-k),ang-.7,ang+.7);
    ctx.stroke();
    ctx.restore();
  }
}

/*
 * 近接攻撃の振りモーション（見た目のみ）。
 * 当たり判定・ダメージ・耐久・クールダウンには一切使わない。
 * attack() が通常近接攻撃のたびに startMeleeSwing() を呼び、
 * update() が player.swing を進め、描画側が meleeSwingPose() で
 * 「手元を軸にした回転オフセット＋前方への突き出し量」を受け取る。
 * 技（useMeleeSpecial）は従来どおりエフェクトのみで、このモーションは
 * 起動しないため二重描画にならない。
 */
let meleeSwingDir=1;

function startMeleeSwing(weapon){
  const pattern=playerMeleePattern(weapon);
  // 動きは family／名前固有パターンで決まる（efr_weapon_class.js が正本）。
  // 判定形状が同じでも、斧は回転、スコップは振り下ろし、刀は速い一振りになる。
  const mode=window.EFRWeaponClass?.playerMeleeMotionMode?.(weapon)
    || "swing";
  const cd=pattern?.tickInterval
    || Math.min(Number(weapon?.cooldown)||.35,pattern?.cooldownCap||Infinity);

  // 連射時に振りが途切れて見えないよう、長さはクールダウン連動。
  // 回転・薙ぎ払いなどは読み取れる長さまで見た目だけ伸ばす（CDは不変）。
  meleeSwingDir=-meleeSwingDir;
  player.swing={
    t:0,
    dur:window.EFRWeaponClass?.playerMeleeMotionDuration?.(mode,cd)
      || Math.min(.32,Math.max(.12,cd*.55)),
    dir:meleeSwingDir,
    mode,
    amp:pattern?.shape==="circle"
      ? .8
      : Math.max(.5,Math.min(1.25,pattern?.halfAngle||1.05))
  };
}

function updateMeleeSwing(dt){
  const swing=player.swing;
  if(!swing)return;
  swing.t+=dt;
  if(swing.t>=swing.dur)player.swing=null;
}

// 姿勢の算出は efr_weapon_class.js の純粋関数が正本
// （familyごとに軌跡が違うことを smoke で検証するため）。
// 読み込めていない場合だけ、従来の単純な振りに落とす。
function meleeSwingPose(swing){
  if(!swing)return null;

  const p=Math.min(1,swing.t/swing.dur);
  const pose=window.EFRWeaponClass?.playerMeleeMotionPose?.(
    swing.mode,p,swing.dir,swing.amp
  );
  if(pose)return pose;

  return {
    rot:swing.mode==="thrust" || swing.mode==="fist"
      ? 0
      : Math.sin(p*Math.PI)*(swing.amp||1)*swing.dir,
    poke:swing.mode==="thrust" || swing.mode==="fist"
      ? 12*Math.sin(p*Math.PI)
      : 0,
    mode:swing.mode
  };
}

function meleeFamily(weapon){
  // 必殺技の系統は武器クラス表の family が正本（従来の名前推論の
  // 結果をそのまま表へ移した。プレイヤー側の振り分けは後段で見直す）。
  return weaponClassInfo(weapon).family || "swing";
}

const MELEE_SPECIALS={
  dash:{name:"疾風突き",cd:7},
  spin:{name:"旋回斬り",cd:8},
  swing:{name:"フルスイング",cd:8},
  slam:{name:"叩き潰し",cd:9},
  thrust:{name:"貫き突き",cd:8},
  triple:{name:"三連斬り",cd:9},
  cleave:{name:"一閃",cd:10}
};

function meleeSpecialOf(weapon){
  const kind=meleeFamily(weapon);
  return {kind,...MELEE_SPECIALS[kind]};
}
function updateBossFx(dt){
  for(let i=bossFx.length-1;i>=0;i--){
    bossFx[i].t+=dt;
    if(bossFx[i].t>=bossFx[i].life)bossFx.splice(i,1);
  }
}
function drawBossFx(){
  for(const fx of bossFx){
    const k=fx.t/fx.life;
    if(fx.kind==="ring"){
      ctx.save();
      ctx.strokeStyle=`rgba(255,170,90,${.8*(1-k)})`;
      ctx.lineWidth=5*(1-k)+1;
      ctx.beginPath();
      ctx.arc(fx.x,fx.y,Math.max(0,fx.maxR*k),0,Math.PI*2);
      ctx.stroke();
      ctx.restore();
    }else if(fx.kind==="arc"){
      ctx.save();
      ctx.fillStyle=`rgba(255,220,160,${.35*(1-k)})`;
      ctx.beginPath();
      ctx.moveTo(fx.x,fx.y);
      ctx.arc(fx.x,fx.y,Math.max(0,fx.range),fx.angle-fx.spread,fx.angle+fx.spread);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

function bossFacePlayer(enemy){
  const a=Math.atan2(player.y-enemy.y,player.x-enemy.x);
  enemy.facingX=Math.cos(a);
  enemy.facingY=Math.sin(a);
  return a;
}

// ボス（近接型）の攻撃キット：振り（2連コンボ）・ため叩きつけ・突進
function updateBossCombat(enemy,dt,d,speed){
  enemy.bossSlamCd=Math.max(0,Number(enemy.bossSlamCd||0)-dt);
  enemy.bossChargeCd=Math.max(0,Number(enemy.bossChargeCd||0)-dt);

  // 形態変化：HP半分で凶暴化（速度・威力アップ、振りが3連になる）
  if(
    enemy.bossKind==="shifter" &&
    !enemy.enraged &&
    enemy.hp<=enemy.maxHp/2
  ){
    enemy.enraged=true;
    enemy.speed=Math.round(enemy.speed*1.45);
    enemy.baseSpeed=enemy.speed;
    enemy.swingDamage=Math.round(Number(enemy.swingDamage||16)*1.3);
    enemy.slamDamage=Math.round(Number(enemy.slamDamage||26)*1.3);
    enemy.chargeDamage=Math.round(Number(enemy.chargeDamage||20)*1.3);
    spawnBossFx({kind:"ring",x:enemy.x,y:enemy.y,maxR:70,t:0,life:.45});
    logMessage(enemy.name+"が凶暴化した！");
  }
  const state=enemy.bossState||"chase";
  enemy.bossTimer=Number(enemy.bossTimer||0)-dt;

  if(window.EFRSpecTables.WINDUP_PHASE_SET.has(state)){
    bossFacePlayer(enemy);
    if(enemy.bossTimer<=0){
      const angle=bossFacePlayer(enemy);
      const pa=Math.atan2(player.y-enemy.y,player.x-enemy.x);
      let diff=Math.abs(pa-angle);
      if(diff>Math.PI)diff=Math.PI*2-diff;
      spawnBossFx({kind:"arc",x:enemy.x,y:enemy.y,angle,spread:1.2,range:96,t:0,life:.16});
      if(d<=96+player.r&&diff<=1.2){
        applyEnemyAttackToPlayer(enemy,Number(enemy.swingDamage||20));
      }
      if(state==="windup"){
        enemy.bossState="windup2";
        enemy.bossTimer=.3;
      }else if(state==="windup2"&&enemy.enraged){
        enemy.bossState="windup3";
        enemy.bossTimer=.3;
      }else{
        enemy.bossState="recover";
        enemy.bossTimer=.6;
      }
    }
    return;
  }

  if(state==="slamWindup"){
    bossFacePlayer(enemy);
    if(enemy.bossTimer<=0){
      spawnBossFx({kind:"ring",x:enemy.x,y:enemy.y,maxR:104,t:0,life:.35});
      addScreenShake(3.2,.28);
      if(d<=104+player.r){
        applyEnemyAttackToPlayer(enemy,Number(enemy.slamDamage||34));
      }
      enemy.bossSlamCd=enemy.enraged?4.5:7;
      enemy.bossState="recover";
      enemy.bossTimer=1.1;
    }
    return;
  }

  if(state==="chargeWindup"){
    bossFacePlayer(enemy);
    if(enemy.bossTimer<=0){
      enemy.bossChargeDirX=enemy.facingX;
      enemy.bossChargeDirY=enemy.facingY;
      enemy.bossChargeHit=false;
      enemy.bossState="charging";
      enemy.bossTimer=.7;
      enemy.bossChargeCd=enemy.enraged?4:6;
    }
    return;
  }

  if(state==="charging"){
    moveEnemyToward(
      enemy,
      enemy.x+(enemy.bossChargeDirX||1)*600,
      enemy.y+(enemy.bossChargeDirY||0)*600,
      460,
      dt,
      "boss-charge"
    );
    enemy.facingX=enemy.bossChargeDirX||1;
    enemy.facingY=enemy.bossChargeDirY||0;
    const dNow=Math.hypot(player.x-enemy.x,player.y-enemy.y);
    if(!enemy.bossChargeHit&&dNow<=enemy.r+player.r+8){
      enemy.bossChargeHit=true;
      applyEnemyAttackToPlayer(enemy,Number(enemy.chargeDamage||24));
      enemy.bossState="recover";
      enemy.bossTimer=.9;
    }else if(enemy.bossTimer<=0){
      enemy.bossState="recover";
      enemy.bossTimer=.7;
    }
    return;
  }

  if(state==="recover"){
    if(enemy.bossTimer<=0)enemy.bossState="chase";
    return;
  }

  // chase：次の行動を選ぶ
  if(enemy.bossSlamCd<=0&&d<=130){
    enemy.bossState="slamWindup";
    enemy.bossTimer=.8;
    return;
  }
  if(d<=enemy.r+player.r+44){
    enemy.bossState="windup";
    enemy.bossTimer=.45;
    return;
  }
  if(enemy.bossChargeCd<=0&&d>=170&&d<=430){
    enemy.bossState="chargeWindup";
    enemy.bossTimer=.6;
    return;
  }
  moveEnemyToward(enemy,player.x,player.y,speed,dt,"pursue");
}

function bossShootAtAngle(enemy,angle,opts){
  window.EFRCombat?.spawnEnemyShot?.(enemy,angle,opts||{});
  window.EFRCombat?.playEnemyBossShot?.(enemy);
}

// 遠距離ボスの予告（段階6）: 通常敵と同じ予告言語（固定した
// 狙点への扇＋中心線）で、撃つ前に必ず予告状態を通る。狙点は
// 予告開始時点で固定され、バーストの残弾も同じ角度へ撃つ
// （横に避ければ全部外れる）。予告中は移動・ブリンクしない。
// 召喚は足元の輪（bossSummonTelegraph）で予告してから湧く。
// 数値は efr_weapon_class.js BOSS_TELEGRAPHS が正本。
function startBossShotTelegraph(enemy,opts,cycleCd,burstLeft){
  const params=window.EFRWeaponClass.bossTelegraphParams(
    enemy.bossKind);
  const windup=params?.shotWindup||.6;
  enemy.bossShotCd=cycleCd;
  enemy.bossTelegraph={
    timer:windup,duration:windup,
    angle:Math.atan2(player.y-enemy.y,player.x-enemy.x),
    targetX:player.x,targetY:player.y,
    opts,burstLeft:burstLeft||0
  };
  // 通常敵の予告描画（efr_expansion）をそのまま使う。
  enemy.aiming=true;
  enemy.aimTimer=windup;
  enemy.aimDuration=windup;
  enemy.aimTime=windup;
  enemy.aimTargetX=player.x;
  enemy.aimTargetY=player.y;
  enemy.aimSpread=params?.aimSpread||.05;
  enemy.aimLine=enemy.bossKind==="commander";
  enemy.chargeTelegraph=enemy.bossKind!=="commander";
}

function clearBossShotTelegraph(enemy){
  enemy.bossTelegraph=null;
  enemy.aiming=false;
  enemy.aimTimer=0;
  enemy.aimTargetX=null;
  enemy.aimTargetY=null;
  enemy.aimLine=false;
  enemy.chargeTelegraph=false;
}

// 予告が進んだら true（このフレームは他の行動をしない）。
function updateBossShotTelegraph(enemy,dt){
  const tg=enemy.bossTelegraph;
  if(!tg)return false;
  tg.timer-=dt;
  enemy.aimTimer=Math.max(0,tg.timer);
  enemy.facingX=Math.cos(tg.angle);
  enemy.facingY=Math.sin(tg.angle);
  if(tg.timer>0)return true;
  const {angle,opts,burstLeft}=tg;
  clearBossShotTelegraph(enemy);
  bossShootAtAngle(enemy,angle,opts);
  if(burstLeft>0){
    enemy.bossBurstLeft=burstLeft;
    enemy.bossBurstTimer=enemy.bossKind==="commander"?.13:.18;
    enemy.bossBurstAngle=angle;
    enemy.bossShotOpts=opts;
  }
  return true;
}

function startBossSummonTelegraph(enemy,spawnFn){
  const params=window.EFRWeaponClass.bossTelegraphParams(
    enemy.bossKind);
  const windup=params?.summonWindup||.8;
  enemy.bossSummonTelegraph={
    timer:windup,duration:windup,spawnFn
  };
  // 召喚詠唱の共鳴（ボスは低く大きい）。
  window.EFRCombat?.playEnemyCast?.(enemy);
}

function updateBossSummonTelegraph(enemy,dt){
  const tg=enemy.bossSummonTelegraph;
  if(!tg)return;
  tg.timer-=dt;
  if(tg.timer>0)return;
  enemy.bossSummonTelegraph=null;
  spawnBossFx({kind:"ring",x:enemy.x,y:enemy.y,maxR:64,t:0,life:.4});
  tg.spawnFn?.();
}

function spawnBossMinion(x,y,spec){
  let px=x,py=y;
  for(let attempt=0;attempt<12;attempt++){
    const ang=Math.random()*Math.PI*2;
    const dist=44+Math.random()*50;
    px=x+Math.cos(ang)*dist;
    py=y+Math.sin(ang)*dist;
    if(!blocked({x:px,y:py,r:15}))break;
  }
  const minion={
    x:px,y:py,r:15,
    hp:spec.hp,maxHp:spec.hp,
    speed:spec.speed,
    role:"melee",
    name:spec.name,
    damage:0,
    contactDamage:spec.contactDamage,
    buildingId:null,
    visualType:spec.visualType||"human",
    facingX:1,facingY:0,
    alerted:true,
    lastSeenX:player.x,lastSeenY:player.y,
    searchTimer:0,
    alertX:player.x,alertY:player.y,
    alertConfidence:1,
    alertTimer:6,
    alertRole:null,alertSource:null,alertShareTimer:0,
    detection:1,
    missionSpawned:true,
    bossMinion:true
  };
  // 眷属も装備付与＋クラス導出を通す（迂回スポーンの統一）。
  try{assignEnemyGear(minion,Math.random,{meleeOnly:true})}catch(_){}
  enemies.push(minion);
  return minion;
}

function updateRangedBossCombat(enemy,dt,d,speed){
  const kind=enemy.bossKind;
  enemy.bossShotCd=Math.max(0,Number(enemy.bossShotCd||0)-dt);
  enemy.bossSpecialCd=Math.max(0,Number(enemy.bossSpecialCd||0)-dt);
  enemy.bossBlinkCd=Math.max(0,Number(enemy.bossBlinkCd||0)-dt);
  const canSee=hasLineOfSight(enemy,player);

  updateBossSummonTelegraph(enemy,dt);

  // 予告中は止まって狙う（移動・ブリンク・召喚開始をしない）。
  if(updateBossShotTelegraph(enemy,dt))return;

  // バーストの残弾（予告で固定した角度へ撃つ）
  if(Number(enemy.bossBurstLeft||0)>0){
    enemy.bossBurstTimer=Number(enemy.bossBurstTimer||0)-dt;
    if(enemy.bossBurstTimer<=0){
      enemy.bossBurstLeft--;
      enemy.bossBurstTimer=kind==="commander"?.13:.18;
      if(canSee){
        bossShootAtAngle(
          enemy,
          Number.isFinite(enemy.bossBurstAngle)
            ? enemy.bossBurstAngle
            : Math.atan2(player.y-enemy.y,player.x-enemy.x),
          enemy.bossShotOpts||{});
      }
    }
  }

  if(kind==="nest"){
    // 巣型：動かない。毒弾（毒ライダー付き）と護衛で迎え撃つ
    if(canSee&&d<=Number(enemy.range||340)&&enemy.bossShotCd<=0){
      startBossShotTelegraph(enemy,{
        speed:400,color:"#8ee63a",radius:2.4,
        rider:{element:"poison",effect:"poison",
          duration:4,tickDamage:1}
      },2.1,0);
    }
    if(enemy.bossSpecialCd<=0&&!enemy.bossSummonTelegraph){
      enemy.bossSpecialCd=13;
      startBossSummonTelegraph(enemy,()=>{
        const guards=enemies.filter(e=>!e.dead&&e.bossGuard).length;
        for(let i=guards;i<3;i++){
          const g=spawnBossMinion(enemy.x,enemy.y,{hp:70,speed:52,name:"巣の護衛",contactDamage:9,visualType:"human"});
          if(g)g.bossGuard=true;
        }
      });
    }
    return;
  }

  if(kind==="summoner"){
    // 召喚型：距離を保ち、眷属を呼び、近づかれるとブリンクで逃げる
    if(d>280)moveEnemyToward(enemy,player.x,player.y,speed,dt,"boss-keep");
    else if(d<190)moveEnemyToward(enemy,enemy.x-(player.x-enemy.x),enemy.y-(player.y-enemy.y),speed,dt,"boss-keep");

    if(d<110&&enemy.bossBlinkCd<=0){
      enemy.bossBlinkCd=8;
      const baseAng=Math.atan2(enemy.y-player.y,enemy.x-player.x);
      for(let attempt=0;attempt<10;attempt++){
        const a=baseAng+(Math.random()-.5)*1.2;
        const nx=enemy.x+Math.cos(a)*230,ny=enemy.y+Math.sin(a)*230;
        if(!blocked({x:nx,y:ny,r:enemy.r})){enemy.x=nx;enemy.y=ny;break;}
      }
      spawnBossFx({kind:"ring",x:enemy.x,y:enemy.y,maxR:52,t:0,life:.35});
    }

    if(canSee&&d<=Number(enemy.range||330)&&enemy.bossShotCd<=0){
      // 魔弾は貫通なし・感電鈍足ライダー（1.5秒x0.75）。
      startBossShotTelegraph(enemy,{
        speed:560,color:"#b16be8",radius:2.2,
        rider:{element:"arcane",effect:"slow",
          duration:1.5,slowMultiplier:.75}
      },2.6,1);
    }

    if(enemy.bossSpecialCd<=0&&!enemy.bossSummonTelegraph){
      enemy.bossSpecialCd=14;
      startBossSummonTelegraph(enemy,()=>{
        const minions=enemies.filter(e=>!e.dead&&e.bossMinion&&!e.bossGuard).length;
        if(minions<4){
          for(let i=0;i<2&&minions+i<4;i++){
            spawnBossMinion(enemy.x,enemy.y,{hp:80,speed:56,name:"召喚された眷属",contactDamage:10});
          }
          logMessage(enemy.name+"が眷属を召喚した");
        }
      });
    }
    return;
  }

  if(kind==="commander"){
    // 司令官型：距離を保って3点バースト（貫通2=ライフル級）、
    // 号令で周囲を強化
    if(d>320)moveEnemyToward(enemy,player.x,player.y,speed,dt,"boss-keep");
    else if(d<230)moveEnemyToward(enemy,enemy.x-(player.x-enemy.x),enemy.y-(player.y-enemy.y),speed,dt,"boss-keep");

    if(canSee&&d<=Number(enemy.range||380)&&enemy.bossShotCd<=0){
      startBossShotTelegraph(enemy,{
        speed:950,color:"#ffb46e",radius:1.8,penLevel:2
      },2.3,2);
    }

    if(enemy.bossSpecialCd<=0){
      enemy.bossSpecialCd=12;
      let buffed=0;
      for(const ally of enemies){
        if(ally===enemy||ally.dead||ally.boss)continue;
        if(Math.hypot(ally.x-enemy.x,ally.y-enemy.y)<=280){
          ally.buffTimer=8;
          buffed++;
        }
      }
      if(buffed>0){
        logMessage(enemy.name+"の号令で周囲の敵が勢いづいた");
        spawnBossFx({kind:"ring",x:enemy.x,y:enemy.y,maxR:90,t:0,life:.4});
      }
    }
    return;
  }
}

function update(dt){
  window.EFRErrorHandler?.setContext?.({
    phase:"探索実行",
    file:"game.js",
    operation:"update"
  });
  window.EFRErrorHandler?.beat?.();

  if(window.EFRMissions?.isModalOpen?.())return;
  if(window.EFREvents?.isModalOpen?.())return;

  efrSmoothFacing(dt);
  updateSurvival(dt);
  updateConsumableBuffs(dt);
  window.EFRHooks?.update?.(dt);
  updateWetStates();
  updateThrowables();
  updateInjuries(dt);
  updateItemChannel(dt);
  updateTraps();
  window.EFRPet?.update?.(dt);
  window.EFRCompanionMiki?.update?.(dt);
  window.EFRMagic?.updateProjectiles?.(dt);
  let dx=stick.x;
  let dy=stick.y;

  if(Math.hypot(dx,dy)<.08){dx=0;dy=0;}

  // 荷重連動の息切れ: 移動入力だけが消費/回復を駆動する。
  const moveScale=(dx||dy)?Math.min(1,Math.hypot(dx,dy)):0;
  updateStamina(dt,moveScale);

  if(dx || dy){
    const length=Math.hypot(dx,dy);
    const scale=moveScale;

    /*
     * 移動方向と照準方向を分離する。
     * 右指で照準中は、左スティックの移動方向で
     * player.facing を上書きしない。
     */
    if(!efrAim.active && !efrLook.active){
      efrSetAim(dx,dy);
    }

    movePlayer(
      dx/Math.max(1,length)*scale,
      dy/Math.max(1,length)*scale,
      player.speed*(player.casting?.35:1)*(Number(player.meleeSlowTimer||0)>0?(player.meleeSlowMult||1):1)*(window.EFRCombat?.chargeMoveMult?.()??1)*consumableSpeedMultiplier()*(window.EFRMagic?.playerSpeedMultiplier?.()??1)*(player.water<=0?0.8:1)*weightSpeedMultiplier()*(window.EFREquipmentOptions?.playerSpeedMult?.()??1)*(window.EFRRelic?.equippedEffects?.().speedMultiplier??1)*terrainSlowMultiplierAt(player.x,player.y)*playerInjurySpeedMultiplier()*staminaSpeedMultiplier()*dt
    );

    noiseStepTimer-=dt;

    if(noiseStepTimer<=0){
      // 移動音はスティックの倒し量に連動する。軽く倒して
      // ゆっくり歩けば静かに近づける（全開では従来どおり70）。
      const armorNoiseMult=
        window.EFREquipmentOptions?.armorNoiseMult?.()??1;
      // 荷重比で足音が変わる。分母は容量（最低20kg確保済み）。
      // 息切れの消費も同じ荷重比を使う（currentLoadRatio）。
      const weightRatio=currentLoadRatio();
      const weightMult=
        window.EFRStealth?.weightNoiseMultiplier?.(weightRatio)??1;
      emitNoise(
        player.x,
        player.y,
        (window.EFRStealth
          ? window.EFRStealth.movementNoiseRadius(
              scale,
              armorNoiseMult,
              weightMult
            )
          : 70*armorNoiseMult*weightMult)*playerInjuryNoiseMultiplier()*staminaNoiseMultiplier(),
        "movement"
      );
      // 過積載のときだけ自分の重い足音で知らせる。
      if(weightRatio>1)playHitSound("footstep",weightMult);
      noiseStepTimer=.55;
    }
  }else{
    noiseStepTimer=0;
  }

  player.inside=currentBuilding();

  // 陣取り検知: 44px以上動いたら起点を移して数え直す。
  if(
    playerCampAnchorX===null||
    Math.hypot(player.x-playerCampAnchorX,player.y-playerCampAnchorY)>44
  ){
    playerCampAnchorX=player.x;
    playerCampAnchorY=player.y;
    playerCampTimer=0;
  }else{
    playerCampTimer+=dt;
  }

  processNoiseEvents();

  for(const enemy of enemies){
    if(enemy.dead)continue;
    if(Number(enemy.meleeDamageTimer||0)>0){
      enemy.meleeDamageTimer=Math.max(0,enemy.meleeDamageTimer-dt);
    }
    // ノックバック速度の積分（怯み・凍結中も滑る）。軸分離で
    // 壁にめり込まないようにし、exp(-10*dt) で減衰させる。
    if(enemy.kx||enemy.ky){
      const kx=Number(enemy.kx)||0,ky=Number(enemy.ky)||0;
      const nx=enemy.x+kx*dt,ny=enemy.y+ky*dt;
      if(!blocked({x:nx,y:ny,r:enemy.r})){
        enemy.x=nx;enemy.y=ny;
      }else if(!blocked({x:nx,y:enemy.y,r:enemy.r})){
        enemy.x=nx;enemy.kx=0;
      }else if(!blocked({x:enemy.x,y:ny,r:enemy.r})){
        enemy.y=ny;enemy.ky=0;
      }else{
        enemy.kx=0;enemy.ky=0;
      }
      const decay=Math.exp(-10*dt);
      enemy.kx=(Number(enemy.kx)||0)*decay;
      enemy.ky=(Number(enemy.ky)||0)*decay;
      if(Math.abs(enemy.kx)<1)enemy.kx=0;
      if(Math.abs(enemy.ky)<1)enemy.ky=0;
    }
    if(Number(enemy.freezeTimer||0)>0)continue;
    if(Number(enemy.flinchTimer||0)>0){
      enemy.flinchTimer=Math.max(0,Number(enemy.flinchTimer)-dt);
      continue;
    }

    if(window.EFRTraining?.isActive?.()){
      continue;
    }

    const dx=player.x-enemy.x;
    const dy=player.y-enemy.y;
    const d=Math.hypot(dx,dy)||1;

    let speed=enemy.speed;

    if(
      Number(enemy.efrPetDebuffSpeedMultiplier||1)<1
    ){
      speed*=
        Number(enemy.efrPetDebuffSpeedMultiplier||1);
    }

    // 農家のツタの茂み：範囲内の敵は足を取られて遅くなる。
    const vineSlow=vineSlowMultiplierAt(enemy.x,enemy.y);
    if(vineSlow<1){
      speed*=vineSlow;
    }

    // 地形の減速（川・池・茂み・ぬかるみ）は敵にも掛かる。橋の上は通常速度。
    const terrainSlow=terrainSlowMultiplierAt(enemy.x,enemy.y);
    if(terrainSlow<1){
      speed*=terrainSlow;
    }

    if(Number(enemy.buffTimer||0)>0){
      enemy.buffTimer=Math.max(0,Number(enemy.buffTimer)-dt);
      speed*=1.2;
    }

    if(Number(enemy.rallyTimer||0)>0){
      enemy.rallyTimer=Math.max(0,Number(enemy.rallyTimer)-dt);
      speed*=1.15;
    }

    speed*=(window.EFRMagic?.characterSpeedMultiplier?.(enemy)??1);
    // 脚の怪我: 追跡も逃走も遅くなる（flee はこの speed を使う）。
    speed*=enemyInjurySpeedMultiplier(enemy);

    if(player.inside){
      if(
        enemy.buildingId!==null &&
        player.inside.id!==enemy.buildingId
      ){
        speed*=.18;
      }else{
        speed*=.8;
      }
    }

    const seesPlayer=enemyCanSeePlayer(enemy);

    if(seesPlayer){
      const visionRange=Math.max(1,enemyVisionRange(enemy));
      const distanceRatio=Math.min(1,d/visionRange);
      // 至近で約0.4秒、視野の端で約2秒かけて気づく
      // ホイール: 検知の溜まり倍率＋残影中は加算停止
      // 茂みの中では視線が通っていても溜まりが遅くなるが、
      // 至近まで近づかれると効きは消える（efr_stealth.js）。
      const stealthRules=window.EFRStealth;
      const bushGain=(stealthRules
        ? stealthRules.bushDetectionGainMultiplier(d,playerInBush())
        : 1)*(playerCoverState()?.5:1);
      const detectionRate=stealthRules
        ? stealthRules.detectionGainRate(
            distanceRatio,
            jobWheelEffects().detectionGainMultiplier*bushGain
          )
        : (2.6-2.1*distanceRatio)*
          jobWheelEffects().detectionGainMultiplier*bushGain;
      const detectionFrozen=performance.now()<(Number(player.detectionFreezeUntil)||0);

      if(!detectionFrozen){
        enemy.detection=Math.min(
          1,
          (enemy.detection||0)+detectionRate*dt
        );
      }
    }else{
      // 視線が切れれば検知は下がるが、警戒中は確信度に応じた
      // 床までしか下がらない。遮蔽に一瞬隠れても完全には
      // 忘れず、再び顔を出すとすぐ気づかれる。
      const stealth=window.EFRStealth;
      enemy.detection=stealth
        ? stealth.decayDetection(
            enemy.detection||0,
            dt,
            stealth.detectionFloor(
              enemy.alerted,
              enemy.alertConfidence
            )
          )
        : Math.max(0,(enemy.detection||0)-.4*dt);
    }

    const spottedPlayer=
      seesPlayer && (enemy.detection||0)>=1;

    // ペットへの注意引きの期限。
    if(Number(enemy.aggroTimer||0)>0){
      enemy.aggroTimer=Math.max(0,enemy.aggroTimer-dt);
      if(enemy.aggroTimer<=0)enemy.aggroTarget=null;
    }
    const aggroPet=
      enemy.aggroTarget==="pet"&&Number(enemy.aggroTimer||0)>0
        ? window.EFRPet?.getAggroPetState?.()
        : null;

    // 瀕死の逃走/回復: HP25%以下で回復薬があれば離れて回復する。
    // 回復薬は個体ごとに1つ（強個体2つ）。回復中は無防備。
    if(enemy.healCharges===undefined&&!enemy.boss&&!enemy.trainingDummy){
      enemy.healCharges=enemy.elite?2:1;
    }
    let fleeBusy=false;
    if(!enemy.boss&&!enemy.trainingDummy){
      if(
        !enemy.fleeState&&
        spottedPlayer&&
        enemy.healCharges>0&&
        enemy.hp<=Math.max(1,enemy.maxHp)*.25
      ){
        enemy.fleeState="flee";
        enemy.fleeTimer=1.2;
      }
      if(enemy.fleeState==="flee"){
        fleeBusy=true;
        enemy.fleeTimer-=dt;
        moveEnemyToward(
          enemy,
          enemy.x-dx/d*220,
          enemy.y-dy/d*220,
          speed*1.15,
          dt,
          "flee"
        );
        if(enemy.fleeTimer<=0||d>340){
          enemy.fleeState="heal";
          enemy.fleeTimer=1.5;
        }
      }else if(enemy.fleeState==="heal"){
        fleeBusy=true;
        enemy.fleeTimer-=dt;
        if(enemy.fleeTimer<=0){
          enemy.healCharges--;
          enemy.hp=Math.min(
            enemy.maxHp,
            enemy.hp+Math.ceil(enemy.maxHp*.35)
          );
          // 敵の回復は止血を兼ねる（自前の止血はしない）。
          stopBleeding(enemy);
          enemy.fleeState=null;
        }
      }
    }

    // 近接の予告振り（予告〜硬直の間は移動しない）。
    const swingBusy=!fleeBusy&&
      updateEnemySwing(enemy,dt,spottedPlayer,d);
    // 近接突進（略奪者・偵察兵）。振り中は開始しない。
    const lungeBusy=!swingBusy&&!fleeBusy&&
      updateEnemyLunge(enemy,dt,spottedPlayer,d);
    // 手榴弾（武装兵・偵察兵）。遮蔽裏・陣取りへの回答。
    const grenadeBusy=!swingBusy&&!lungeBusy&&!fleeBusy&&
      updateEnemyGrenade(enemy,dt,spottedPlayer,d);
    if(!fleeBusy)updateEliteRally(enemy,dt,spottedPlayer);
    const pierceBusy=!swingBusy&&!lungeBusy&&!grenadeBusy&&!fleeBusy&&
      updateElitePierce(enemy,dt,spottedPlayer,d);

    if(spottedPlayer){
      if(!enemy.wasSpotted){
        enemy.wasSpotted=true;
        // 発見の声: 奇襲される側の合図。近くの敵も呼ばれる
        // （shareEnemyAlert が初回フレームで即時伝播する）。
        // カテゴリ別の声を空間化（聞こえ上限は声420px×天候）。
        playHitSound("aggro",1,enemy);
      }
      enemy.alerted=true;
      enemy.lastSeenX=player.x;
      enemy.lastSeenY=player.y;
      enemy.alertX=player.x;
      enemy.alertY=player.y;
      enemy.alertConfidence=1;
      enemy.alertTimer=ALERT_DURATION;
      enemy.alertRole="investigate";
      enemy.alertSource=enemy;
      // 見失ったら最後の位置への接近から探索をやり直す。
      enemy.searchPhase="approach";
      enemy.searchPoints=null;
      enemy.searchIndex=0;
      enemy.searchScanElapsed=0;

      enemy.alertShareTimer=Math.max(
        0,
        (enemy.alertShareTimer||0)-dt
      );

      if(enemy.alertShareTimer<=0){
        shareEnemyAlert(enemy);
        enemy.alertShareTimer=1.5;
      }

      enemy.facingX=dx/d;
      enemy.facingY=dy/d;

      if(swingBusy||lungeBusy||fleeBusy||grenadeBusy||pierceBusy){
        // 振り・突進・逃走/回復・手榴弾の構え中は通常移動を
        // 止める（方向も固定）。
      }else if(aggroPet){
        // 注意引き中はペットへ向かう（標的の一般化）。
        enemy.facingX=(aggroPet.x-enemy.x)/
          (Math.hypot(aggroPet.x-enemy.x,aggroPet.y-enemy.y)||1);
        enemy.facingY=(aggroPet.y-enemy.y)/
          (Math.hypot(aggroPet.x-enemy.x,aggroPet.y-enemy.y)||1);
        if(Math.hypot(aggroPet.x-enemy.x,aggroPet.y-enemy.y)>34){
          moveEnemyToward(enemy,aggroPet.x,aggroPet.y,speed,dt,"pet-aggro");
        }
      }else if(
        enemy.boss &&
        enemy.bossKind!=="brute" &&
        enemy.bossKind!=="shifter"
      ){
        updateRangedBossCombat(enemy,dt,d,speed);
      }else if(
        enemy.weaponProfile?.category==="ranged" &&
        Number(enemy.range)>0
      ){
        // 希望距離は武器クラス導出。屋内では狙撃級でも詰める。
        const indoor=enemy.buildingId!=null||!!player.inside;
        const profile=enemy.weaponProfile;
        const effectiveRange=Math.min(
          Number(enemy.range),
          enemyVisionRange(enemy)
        );
        const desiredRange=Math.max(
          48,
          Math.min(
            indoor?profile.preferredIndoor:profile.preferredDistance,
            effectiveRange
          )
        );

        if(updateEnemyStrafe(enemy,dt,speed,desiredRange,d,dx,dy)){
          // 横移動中は接近/後退しない。
        }else if(d>desiredRange+12){
          moveEnemyToward(
            enemy,
            player.x,
            player.y,
            speed,
            dt,
            "ranged-approach"
          );
        }else if(!enemy.noRetreat&&d<desiredRange*.78){
          const retreatDistance=desiredRange-d;

          moveEnemyToward(
            enemy,
            enemy.x-dx/d*retreatDistance,
            enemy.y-dy/d*retreatDistance,
            speed,
            dt,
            "ranged-retreat"
          );
        }
      }else if(
        enemy.weaponProfile?.class==="spear" &&
        d<Number(enemy.swingRange||64)*.55
      ){
        // 槍は間合い（射程の8割）を保ち、詰められたら下がる。
        const desiredRange=enemy.weaponProfile.preferredDistance;
        moveEnemyToward(
          enemy,
          enemy.x-dx/d*Math.max(10,desiredRange-d),
          enemy.y-dy/d*Math.max(10,desiredRange-d),
          speed,
          dt,
          "spear-retreat"
        );
      }else if(enemy.boss){
        updateBossCombat(enemy,dt,d,speed);
      }else if(d>120&&enemy.key){
        // 側面を取る: 遠い間はプレイヤーの横へ回り込む点を目指し、
        // 近づいたら通常追跡へ切り替える。回る向きは個体で固定。
        if(!enemy.flankSign){
          enemy.flankSign=
            ((Math.floor(enemy.homeX||enemy.x)+
              Math.floor(enemy.homeY||enemy.y))%2===0)?1:-1;
        }
        moveEnemyToward(
          enemy,
          player.x+(-dy/d)*80*enemy.flankSign,
          player.y+(dx/d)*80*enemy.flankSign,
          speed,
          dt,
          "flank"
        );
      }else{
        moveEnemyToward(
          enemy,
          player.x,
          player.y,
          speed,
          dt,
          "pursue"
        );
      }

      if(
        !(enemy.boss&&enemy.bossState==="charging") &&
        !swingBusy&&!lungeBusy&&!grenadeBusy&&!pierceBusy
      ){
        enemy.facingX=dx/d;
        enemy.facingY=dy/d;
      }
    }else{
      if(
        seesPlayer &&
        (enemy.detection||0)>=.3
      ){
        // 気づきかけ：こちらを向くが、まだ確定していない
        enemy.facingX=dx/d;
        enemy.facingY=dy/d;
      }

      enemy.wasSpotted=false;
      if(enemy.boss&&enemy.bossState&&enemy.bossState!=="chase"){
        enemy.bossState="chase";
      }
      // 見失ったら遠距離ボスの予告は捨てる（再発見で撃ち直し）。
      if(enemy.boss&&enemy.bossTelegraph){
        clearBossShotTelegraph(enemy);
      }

      if(!swingBusy&&!lungeBusy&&!grenadeBusy&&!pierceBusy){
        const alertHandled=updateAlertedEnemy(
          enemy,
          dt,
          speed
        );
        // 警戒が切れたら home へ戻り、巡回を再開する。気づきかけ
        // （検知0.3以上で視認中）は立ち止まってこちらを見る。
        if(
          !alertHandled &&
          !enemy.boss &&
          !enemy.trainingDummy &&
          !(seesPlayer&&(enemy.detection||0)>=.3)
        ){
          updateEnemyPatrol(enemy,dt);
        }
      }
    }

    // 近接種のダメージ源は予告振りのみ（接触ダメージは廃止）。
    // 遠距離種は至近で押し返し代わりの接触ダメージを残す。
    // role 未設定の敵（変異体等）は従来どおり接触ダメージ。
    const contactDistance=Math.hypot(
      player.x-enemy.x,
      player.y-enemy.y
    );
    if(
      !enemy.boss &&
      (enemy.weaponProfile
        ? enemy.weaponProfile.category==="ranged"
        : enemy.role!=="melee") &&
      contactDistance<enemy.r+player.r+4 &&
      (Number(enemy.meleeDamageTimer)||0)<=0 &&
      hasLineOfSight(enemy,player)
    ){
      applyEnemyAttackToPlayer(enemy);
    }
  }
  applyEnemySeparation(dt);

  updateBossFx(dt);
  updateMeleeFx(dt);
  updateMeleeSwing(dt);

  if(player.meleeSpecialCds){
    for(const k of Object.keys(player.meleeSpecialCds)){
      player.meleeSpecialCds[k]=Math.max(
        0,
        player.meleeSpecialCds[k]-dt
      );
    }
  }
  processMeleeCombo(dt);
  refreshMeleeSpecialBtn();
  refreshAttackBtnLabel();

  attackTimer=Math.max(
    0,
    attackTimer-dt
  );
  player.meleeSlowTimer=Math.max(0,Number(player.meleeSlowTimer||0)-dt);

  pairCdBySlot[1]=Math.max(0,pairCdBySlot[1]-dt);
  pairCdBySlot[2]=Math.max(0,pairCdBySlot[2]-dt);

  /*
   * 射撃継続はpointermoveではなくゲーム更新側で処理する。
   * これにより、攻撃ボタンを押したまま右指を動かしても
   * 照準更新と射撃間隔を独立して維持できる。
   */
  // タッチ保持に加え、キーボードSpace・パッドR2の保持でも継続する
  // （入力エッジは EFRCombat 側に集約。セミオート等はゲートが止める）。
  if(efrFire.active || window.EFRCombat?.attackHeld?.()){
    attack();
  }else if(
    attackBufferUntil>0 &&
    performance.now()<=attackBufferUntil &&
    attackTimer<=0
  ){
    attackBufferUntil=0;
    attack();
  }

  attackFlash=Math.max(
    0,
    attackFlash-dt
  );

  updateInteraction();

  if(player.hp<=0){
    finish(
      false,
      "力尽きました。今回の戦利品は失われました。"
    );
    return;
  }

  updateCamera();

  // 脱出口は出現と反対の辺にある。東の辺なら右へ抜け、西の辺なら左へ抜ける。
  // ゾーンの中で3秒止まると脱出する（触れただけでは終わらない）。
  const inExitZone=
    (exit.x>WORLD_W/2
      ? player.x>exit.x
      : player.x<exit.x+exit.w) &&
    player.y>exit.y &&
    player.y<exit.y+exit.h;

  if(inExitZone){
    if(exitChannelSeconds<=0){
      logMessage("脱出中…その場で3秒止まってください");
      maybeSpawnExitAmbush();
    }
    exitChannelSeconds+=dt;
    if(exitChannelSeconds>=3){
      exitChannelSeconds=0;
      finish(
        true,
        "脱出成功。戦利品を拠点へ持ち帰りました。"
      );
    }
  }else{
    exitChannelSeconds=0;
  }
}

function drawGroundDecorations(){
  const startX=Math.floor(camera.x/80)*80;
  const startY=Math.floor(camera.y/80)*80;

  for(let y=startY;y<camera.y+CAMERA_VIEW_H+80;y+=80){
    for(let x=startX;x<camera.x+CAMERA_VIEW_W+80;x+=80){
      const seed=Math.abs(
        Math.sin(x*12.9898+y*78.233)*43758.5453
      );
      const n=seed-Math.floor(seed);

      const px=x+12+n*52;
      const py=y+18+(seed*31%1)*42;

      if(n<.34){
        ctx.fillStyle="rgba(0,0,0,.18)";
        ctx.beginPath();
        ctx.ellipse(px+2,py+5,10,5,.15,0,Math.PI*2);
        ctx.fill();

        ctx.fillStyle="#3a4036";
        ctx.beginPath();
        ctx.moveTo(px-7,py+4);
        ctx.lineTo(px-3,py-5);
        ctx.lineTo(px+5,py-8);
        ctx.lineTo(px+9,py+1);
        ctx.lineTo(px+3,py+7);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle="rgba(111,119,104,.26)";
        ctx.lineWidth=1;
        ctx.beginPath();
        ctx.moveTo(px-2,py-2);
        ctx.lineTo(px+4,py+3);
        ctx.stroke();
      }else if(n<.62){
        ctx.strokeStyle="rgba(93,126,75,.50)";
        ctx.lineWidth=2;
        ctx.beginPath();
        ctx.moveTo(px,py+8);
        ctx.lineTo(px-2,py);
        ctx.moveTo(px,py+8);
        ctx.lineTo(px+5,py+2);
        ctx.moveTo(px,py+7);
        ctx.lineTo(px-5,py+3);
        ctx.stroke();

        ctx.strokeStyle="rgba(133,158,92,.24)";
        ctx.lineWidth=1;
        ctx.beginPath();
        ctx.moveTo(px+2,py+8);
        ctx.lineTo(px+7,py+4);
        ctx.stroke();
      }else if(n<.77){
        ctx.save();
        /* shadowBlur は使わない（グローはほぼ知覚できない装飾のため）。 */
        ctx.strokeStyle="rgba(79,116,105,.30)";
        ctx.lineWidth=1;
        ctx.beginPath();
        ctx.arc(px,py,8,0,Math.PI*2);
        ctx.moveTo(px-5,py);
        ctx.lineTo(px+5,py);
        ctx.moveTo(px,py-5);
        ctx.lineTo(px,py+5);
        ctx.stroke();
        ctx.restore();
      }else{
        ctx.strokeStyle="rgba(158,150,127,.12)";
        ctx.lineWidth=1;
        ctx.beginPath();
        ctx.moveTo(px-12,py+5);
        ctx.lineTo(px-3,py+2);
        ctx.lineTo(px+5,py+7);
        ctx.stroke();
      }
    }
  }

  for(let i=0;i<world.buildings.length;i++){
    const b=world.buildings[i];

    if(i%4!==1)continue;
    if(!rectInCameraView(b.x,b.y,b.w,b.h,40))continue;

    const cx=b.x+b.w-24;
    const cy=b.y+24;

    ctx.save();
    /* グローは放射グラデーションで近似する（shadowBlur は使わない）。 */
    const crystalGlow=ctx.createRadialGradient(
      cx,cy+2,2,
      cx,cy+2,21
    );
    crystalGlow.addColorStop(0,"rgba(85,210,190,.20)");
    crystalGlow.addColorStop(1,"rgba(85,210,190,0)");
    ctx.fillStyle=crystalGlow;
    ctx.beginPath();
    ctx.ellipse(cx,cy+2,15,20,0,0,Math.PI*2);
    ctx.fill();

    ctx.fillStyle="#4aa99c";

    ctx.beginPath();
    ctx.moveTo(cx,cy-13);
    ctx.lineTo(cx+7,cy-3);
    ctx.lineTo(cx+5,cy+10);
    ctx.lineTo(cx,cy+15);
    ctx.lineTo(cx-6,cy+8);
    ctx.lineTo(cx-8,cy-4);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur=0;
    ctx.strokeStyle="#9be6d7";
    ctx.stroke();
    ctx.restore();
  }
}

function drawTree(tree){
  if(!tree || tree.cut)return;
  if(window.EFRMapArt?.drawTree(ctx,tree))return;
  const x=tree.x;
  const y=tree.y;

  ctx.save();

  ctx.fillStyle="rgba(0,0,0,.25)";
  ctx.beginPath();
  ctx.ellipse(x+4,y+9,15,7,0,0,Math.PI*2);
  ctx.fill();

  ctx.fillStyle="#59402b";
  ctx.fillRect(x-4,y-1,8,17);
  ctx.fillStyle="#765238";
  ctx.fillRect(x-2,y,3,13);

  ctx.fillStyle="#254b35";
  ctx.beginPath();
  ctx.arc(x,y-9,15,0,Math.PI*2);
  ctx.fill();

  ctx.fillStyle="#356743";
  ctx.beginPath();
  ctx.arc(x-6,y-13,10,0,Math.PI*2);
  ctx.fill();

  ctx.fillStyle="#4a8050";
  ctx.beginPath();
  ctx.arc(x+5,y-16,8,0,Math.PI*2);
  ctx.fill();

  ctx.strokeStyle="rgba(157,190,112,.55)";
  ctx.lineWidth=1.5;
  ctx.beginPath();
  ctx.arc(x-3,y-13,8,3.6,5.2);
  ctx.stroke();

  ctx.restore();
}

function drawBuilding(building){
  // ドット絵（efr_map_art.js）が描けたらそちらを使う
  if(
    window.EFRMapArt?.drawBuilding(
      ctx,
      building,
      player.inside===building
    )
  )return;

  const inside=player.inside===building;

  ctx.save();

  ctx.fillStyle="rgba(0,0,0,.28)";
  ctx.beginPath();
  ctx.moveTo(building.x+9,building.y+13);
  ctx.lineTo(building.x+building.w+6,building.y+8);
  ctx.lineTo(building.x+building.w+10,building.y+building.h+9);
  ctx.lineTo(building.x+5,building.y+building.h+14);
  ctx.closePath();
  ctx.fill();

  const wall=inside ? "#6d665b" : building.color;
  ctx.fillStyle=wall;
  ctx.beginPath();
  ctx.moveTo(building.x+3,building.y+5);
  ctx.lineTo(building.x+building.w-8,building.y+1);
  ctx.lineTo(building.x+building.w,building.y+9);
  ctx.lineTo(building.x+building.w-4,building.y+building.h-7);
  ctx.lineTo(building.x+building.w-13,building.y+building.h);
  ctx.lineTo(building.x+8,building.y+building.h-3);
  ctx.lineTo(building.x,building.y+building.h-12);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle=inside
    ? "#c9bfa9"
    : "rgba(214,201,171,.34)";
  ctx.lineWidth=2;
  ctx.stroke();

  /*
   * 建物の視覚情報を強化する。
   * 衝突・探索・保存データには変更を加えない。
   */
  ctx.save();

  if(inside){
    ctx.strokeStyle="rgba(229,217,190,.14)";
    ctx.lineWidth=1;

    for(
      let tx=building.x+28;
      tx<building.x+building.w-20;
      tx+=28
    ){
      ctx.beginPath();
      ctx.moveTo(tx,building.y+19);
      ctx.lineTo(tx,building.y+building.h-19);
      ctx.stroke();
    }

    for(
      let ty=building.y+28;
      ty<building.y+building.h-20;
      ty+=28
    ){
      ctx.beginPath();
      ctx.moveTo(building.x+19,ty);
      ctx.lineTo(building.x+building.w-19,ty);
      ctx.stroke();
    }

    ctx.fillStyle="rgba(28,31,29,.24)";
    ctx.fillRect(
      building.x+building.w*.5-18,
      building.y+14,
      36,
      5
    );
  }else{
    ctx.fillStyle="rgba(243,232,205,.10)";
    ctx.beginPath();
    ctx.moveTo(building.x+8,building.y+6);
    ctx.lineTo(building.x+building.w-11,building.y+2);
    ctx.lineTo(building.x+building.w-15,building.y+11);
    ctx.lineTo(building.x+12,building.y+15);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle="rgba(48,51,47,.32)";
    ctx.lineWidth=1;

    const seamStep=Math.max(
      42,
      Math.floor(building.w/4)
    );

    for(
      let sx=building.x+seamStep;
      sx<building.x+building.w-12;
      sx+=seamStep
    ){
      ctx.beginPath();
      ctx.moveTo(sx,building.y+20);
      ctx.lineTo(sx+1,building.y+building.h-24);
      ctx.stroke();
    }

    ctx.fillStyle="rgba(37,42,39,.62)";
    ctx.fillRect(
      building.x+building.w*.5-17,
      building.y+13,
      34,
      6
    );

    ctx.fillStyle="rgba(191,202,195,.24)";
    ctx.fillRect(
      building.x+building.w*.5-11,
      building.y+14,
      22,
      2
    );
  }

  ctx.restore();

  if(inside){
    ctx.fillStyle="#817866";
    ctx.fillRect(
      building.x+17,
      building.y+17,
      building.w-34,
      building.h-34
    );

    ctx.strokeStyle="#c8b995";
    ctx.strokeRect(
      building.x+17,
      building.y+17,
      building.w-34,
      building.h-34
    );

    // 室内からも扉の開閉が見えるようにする。
    if(building.door){
      ctx.fillStyle=building.door.open?"#14120e":"#5a4632";
      ctx.fillRect(
        building.door.x,
        building.door.y,
        building.door.w,
        building.door.h
      );
      ctx.strokeStyle="rgba(20,16,10,.8)";
      ctx.strokeRect(
        building.door.x,
        building.door.y,
        building.door.w,
        building.door.h
      );
    }

    ctx.fillStyle="rgba(38,35,31,.26)";
    ctx.fillRect(
      building.x+22,
      building.y+22,
      building.w-44,
      7
    );

    ctx.strokeStyle="rgba(226,211,178,.18)";
    ctx.lineWidth=1;
    ctx.beginPath();
    ctx.moveTo(
      building.x+25,
      building.y+building.h-27
    );
    ctx.lineTo(
      building.x+building.w-25,
      building.y+building.h-27
    );
    ctx.stroke();
  }else{
    const windowCount=Math.max(
      2,
      Math.floor(building.w/55)
    );

    for(let i=0;i<windowCount;i++){
      const wx=
        building.x+
        20+
        i*((building.w-45)/Math.max(1,windowCount-1));

      const wy=building.y+58;

      ctx.fillStyle=i%2
        ? "#38515a"
        : "#33464d";

      ctx.fillRect(wx-8,wy-6,16,11);

      ctx.strokeStyle="rgba(185,220,218,.32)";
      ctx.strokeRect(wx-8,wy-6,16,11);

      ctx.strokeStyle="rgba(220,239,231,.18)";
      ctx.lineWidth=1;
      ctx.beginPath();
      ctx.moveTo(wx-7,wy-5);
      ctx.lineTo(wx+6,wy+4);
      ctx.stroke();
    }

    ctx.fillStyle="rgba(40,43,42,.30)";
    ctx.fillRect(
      building.x+12,
      building.y+building.h-18,
      building.w-24,
      5
    );

    // 開いた扉は暗い開口部、閉じた扉は扉板の色で見分ける。
    ctx.fillStyle=building.door.open
      ? "#14120e"
      : building.locked
        ? "#72544a"
        : "#d8a23a";

    ctx.beginPath();
    ctx.roundRect(
      building.door.x,
      building.door.y,
      building.door.w,
      building.door.h,
      5
    );
    ctx.fill();

    ctx.strokeStyle=building.locked
      ? "#c88d78"
      : "rgba(255,239,190,.46)";
    ctx.lineWidth=1.5;
    ctx.stroke();

    ctx.fillStyle=building.locked
      ? "#f0b66e"
      : "#f4df9b";
    ctx.fillRect(
      building.door.x+5,
      building.door.y+7,
      4,
      4
    );

    if(building.locked){
      const lockX=
        building.door.x+
        building.door.w*.5;

      const lockY=
        building.door.y+12;

      ctx.strokeStyle="#f4d7a0";
      ctx.lineWidth=1.5;

      ctx.strokeRect(
        lockX-4,
        lockY-2,
        8,
        7
      );

      ctx.beginPath();
      ctx.arc(
        lockX,
        lockY-2,
        3.5,
        Math.PI,
        Math.PI*2
      );
      ctx.stroke();

      ctx.fillStyle="#f4d7a0";
      ctx.beginPath();
      ctx.arc(
        lockX,
        lockY+1,
        1.2,
        0,
        Math.PI*2
      );
      ctx.fill();
    }

    if(building.id%3===0){
      ctx.strokeStyle="rgba(83,211,184,.55)";
      ctx.lineWidth=1.5;

      ctx.beginPath();
      ctx.arc(
        building.x+building.w-28,
        building.y+building.h-27,
        13,
        0,
        Math.PI*2
      );
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(
        building.x+building.w-38,
        building.y+building.h-27
      );
      ctx.lineTo(
        building.x+building.w-18,
        building.y+building.h-27
      );
      ctx.moveTo(
        building.x+building.w-28,
        building.y+building.h-37
      );
      ctx.lineTo(
        building.x+building.w-28,
        building.y+building.h-17
      );
      ctx.stroke();
    }
  }

  ctx.fillStyle=inside
    ? "#f0dfb8"
    : "#c7c0b1";

  ctx.font="bold 12px sans-serif";
  ctx.fillText(
    building.name,
    building.x+18,
    building.y+37
  );

  ctx.restore();
}

function drawContainerSprite(container){
  const x=container.x;
  const y=container.y;
  const type=String(container.type||"");
  const searched=!!container.searched;

  ctx.save();

  ctx.fillStyle="rgba(0,0,0,.28)";
  ctx.beginPath();
  ctx.ellipse(
    x,
    y+11,
    type==="机" || type==="車" ? 21 : 15,
    5,
    0,
    0,
    Math.PI*2
  );
  ctx.fill();

  ctx.translate(x,y);

  if(
    (container.efrPetScentTimer||0)>0 ||
    (container.efrPetMarked||false)
  ){
    const pulse=
      .5+
      .5*Math.sin(
        performance.now()*.008
      );

    ctx.strokeStyle=
      container.efrPetMarked
        ? `rgba(105,205,255,${.65+.25*pulse})`
        : `rgba(245,205,92,${.60+.25*pulse})`;

    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.arc(
      0,
      0,
      18+3*pulse,
      0,
      Math.PI*2
    );
    ctx.stroke();
  }

  // 本体はドット絵（efr_map_art.js）が本線。影とリングはこの関数のまま。
  const spriteDrawn=window.EFRMapArt?.drawContainer(ctx,container);

  if(!spriteDrawn){
  if(type==="箱"){
    ctx.fillStyle=searched ? "#55483a" : "#806548";
    ctx.strokeStyle=searched ? "rgba(192,170,139,.28)" : "#b9966b";
    ctx.lineWidth=1.5;
    ctx.beginPath();
    ctx.roundRect(-13,-10,26,20,3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(46,35,26,.65)";
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.moveTo(-9,-7);
    ctx.lineTo(9,7);
    ctx.moveTo(9,-7);
    ctx.lineTo(-9,7);
    ctx.stroke();
    ctx.fillStyle="#c8a46e";
    ctx.fillRect(-2,-2,4,4);
  }else if(type==="ロッカー"){
    ctx.fillStyle=searched ? "#4c5558" : "#657176";
    ctx.strokeStyle="#a9b6b8";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.roundRect(-10,-15,20,30,2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(27,34,36,.65)";
    ctx.beginPath();
    ctx.moveTo(0,-13);
    ctx.lineTo(0,13);
    ctx.stroke();
    ctx.fillStyle="#d1b76e";
    ctx.fillRect(-4,-3,2,5);
    ctx.fillRect(2,-3,2,5);
  }else if(type==="机"){
    ctx.fillStyle=searched ? "#4b4038" : "#705b49";
    ctx.strokeStyle="#b18d6d";
    ctx.lineWidth=1.5;
    ctx.beginPath();
    ctx.roundRect(-17,-7,34,10,2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle=searched ? "#3c3430" : "#5c493b";
    ctx.fillRect(-13,3,4,10);
    ctx.fillRect(9,3,4,10);
    ctx.fillStyle="#c7a65f";
    ctx.fillRect(-3,-5,6,3);
  }else if(type==="棚"){
    ctx.fillStyle=searched ? "#4a4139" : "#66594c";
    ctx.strokeStyle="#a9957d";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.roundRect(-14,-15,28,30,2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(218,199,168,.34)";
    ctx.beginPath();
    ctx.moveTo(-11,-6);
    ctx.lineTo(11,-6);
    ctx.moveTo(-11,3);
    ctx.lineTo(11,3);
    ctx.stroke();
    ctx.fillStyle="#8b7762";
    ctx.fillRect(-17,-14,3,28);
    ctx.fillRect(14,-14,3,28);
    ctx.fillStyle="#c0a77f";
    ctx.fillRect(-9,-12,7,3);
    ctx.fillRect(3,-3,7,3);
    ctx.fillRect(-9,6,7,3);
  }else if(type==="工具箱"){
    ctx.fillStyle=searched ? "#62483d" : "#9b4033";
    ctx.strokeStyle="#c9a17c";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.roundRect(-14,-7,28,15,3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="#d2b48a";
    ctx.beginPath();
    ctx.moveTo(-7,-7);
    ctx.lineTo(-5,-12);
    ctx.lineTo(5,-12);
    ctx.lineTo(7,-7);
    ctx.stroke();
    ctx.fillStyle="#d5b65f";
    ctx.fillRect(-2,-2,4,3);
  }else if(type==="キャビネット"){
    ctx.fillStyle=searched ? "#4a4642" : "#77726b";
    ctx.strokeStyle="#b7b0a4";
    ctx.lineWidth=1.3;
    ctx.beginPath();
    ctx.roundRect(-12,-15,24,30,2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(36,36,36,.55)";
    for(let row=-10;row<=7;row+=9){
      ctx.beginPath();
      ctx.moveTo(-9,row);
      ctx.lineTo(9,row);
      ctx.stroke();
      ctx.fillStyle="#c7b778";
      ctx.fillRect(-1,row+2,2,3);
    }
  }else if(type==="車"){
    ctx.fillStyle=searched ? "#414b52" : "#596d78";
    ctx.strokeStyle="#b3c1c6";
    ctx.lineWidth=1.3;
    ctx.beginPath();
    ctx.roundRect(-19,-9,38,18,5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle="#25323a";
    ctx.beginPath();
    ctx.roundRect(-9,-6,18,12,3);
    ctx.fill();
    ctx.fillStyle="#161b1d";
    ctx.fillRect(-18,-10,5,4);
    ctx.fillRect(13,-10,5,4);
    ctx.fillRect(-18,6,5,4);
    ctx.fillRect(13,6,5,4);
    ctx.fillStyle="#d7c56e";
    ctx.fillRect(16,-2,2,4);
  }else if(type==="部品棚"){
    ctx.fillStyle=searched ? "#4a4139" : "#5f564a";
    ctx.strokeStyle="#a9957d";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.roundRect(-14,-15,28,30,2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(218,199,168,.34)";
    ctx.beginPath();
    ctx.moveTo(-11,-5);
    ctx.lineTo(11,-5);
    ctx.moveTo(-11,4);
    ctx.lineTo(11,4);
    ctx.stroke();
    ctx.fillStyle="#8b7762";
    ctx.fillRect(-17,-14,3,28);
    ctx.fillRect(14,-14,3,28);
    ctx.fillStyle="#7d8894";
    ctx.fillRect(-9,-12,6,5);
    ctx.fillRect(2,-3,7,4);
    ctx.fillStyle="#c0a77f";
    ctx.fillRect(-8,7,6,4);
    ctx.fillRect(4,7,5,4);
  }else if(type==="薬品棚"){
    ctx.fillStyle=searched ? "#46524c" : "#5d6f66";
    ctx.strokeStyle="#b9c9bd";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.roundRect(-13,-15,26,30,2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(230,240,232,.35)";
    ctx.beginPath();
    ctx.moveTo(-10,-5);
    ctx.lineTo(10,-5);
    ctx.moveTo(-10,4);
    ctx.lineTo(10,4);
    ctx.stroke();
    ctx.fillStyle="#e8ece7";
    ctx.fillRect(-8,-12,4,6);
    ctx.fillRect(0,-12,4,6);
    ctx.fillRect(-4,6,4,5);
    ctx.fillStyle="#c94f43";
    ctx.fillRect(-7,-10,2,2);
    ctx.fillRect(1,-10,2,2);
    ctx.fillRect(-3,8,2,2);
  }else if(type==="冷蔵庫"){
    ctx.fillStyle=searched ? "#596066" : "#9aa7ad";
    ctx.strokeStyle="#d3dde1";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.roundRect(-10,-16,20,32,3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(38,46,50,.55)";
    ctx.beginPath();
    ctx.moveTo(-8,-4);
    ctx.lineTo(8,-4);
    ctx.stroke();
    ctx.fillStyle="#5b686e";
    ctx.fillRect(6,-13,2,6);
    ctx.fillRect(6,0,2,8);
    ctx.fillStyle="#c8d6da";
    ctx.fillRect(-7,-14,5,3);
  }else if(type==="食料棚"){
    ctx.fillStyle=searched ? "#4a4139" : "#6b5b45";
    ctx.strokeStyle="#b39d77";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.roundRect(-14,-15,28,30,2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(218,199,168,.34)";
    ctx.beginPath();
    ctx.moveTo(-11,-5);
    ctx.lineTo(11,-5);
    ctx.moveTo(-11,4);
    ctx.lineTo(11,4);
    ctx.stroke();
    ctx.fillStyle="#8b7762";
    ctx.fillRect(-17,-14,3,28);
    ctx.fillRect(14,-14,3,28);
    ctx.fillStyle="#b3552f";
    ctx.fillRect(-9,-12,5,6);
    ctx.fillStyle="#7d9b4e";
    ctx.fillRect(-1,-12,5,6);
    ctx.fillStyle="#c8a24a";
    ctx.fillRect(6,-3,5,5);
    ctx.fillRect(-8,6,6,5);
  }else if(type==="武器庫"){
    ctx.fillStyle=searched ? "#43484a" : "#596052";
    ctx.strokeStyle="#a8ad9c";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.roundRect(-11,-16,22,32,2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(24,28,22,.6)";
    ctx.beginPath();
    ctx.moveTo(0,-14);
    ctx.lineTo(0,14);
    ctx.stroke();
    ctx.fillStyle="#2e332a";
    ctx.fillRect(-6,-9,3,15);
    ctx.fillRect(3,-9,3,15);
    ctx.fillStyle="#d1b76e";
    ctx.fillRect(-3,-2,2,4);
    ctx.fillRect(2,-2,2,4);
  }else if(type==="書棚"){
    ctx.fillStyle=searched ? "#463d35" : "#5e4f3d";
    ctx.strokeStyle="#ab9678";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.roundRect(-13,-15,26,30,2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(218,199,168,.3)";
    ctx.beginPath();
    ctx.moveTo(-10,-4);
    ctx.lineTo(10,-4);
    ctx.moveTo(-10,5);
    ctx.lineTo(10,5);
    ctx.stroke();
    const bookColors=["#8a4f43","#4f6d8a","#6d8a4f","#a8894a","#6a5578"];
    for(let bi=0;bi<5;bi++){
      ctx.fillStyle=bookColors[bi];
      ctx.fillRect(-9+bi*4,-13,3,8);
      ctx.fillRect(-9+((bi+2)%5)*4,6,3,7);
    }
  }else if(type==="金庫"){
    ctx.fillStyle=searched ? "#3f4448" : "#565e63";
    ctx.strokeStyle="#c2c9cd";
    ctx.lineWidth=1.5;
    ctx.beginPath();
    ctx.roundRect(-12,-12,24,24,3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="#2c3134";
    ctx.lineWidth=1.6;
    ctx.beginPath();
    ctx.arc(0,-2,5,0,Math.PI*2);
    ctx.stroke();
    ctx.fillStyle="#d1b76e";
    ctx.fillRect(-1,-3,2,2);
    ctx.fillRect(-6,6,12,3);
    ctx.fillStyle="#8f979c";
    ctx.fillRect(-9,-9,3,3);
    ctx.fillRect(6,-9,3,3);
  }else if(type==="ゴミ箱"){
    ctx.fillStyle=searched ? "#4c4a44" : "#6e6a5e";
    ctx.strokeStyle="#a49e8f";
    ctx.lineWidth=1.3;
    ctx.beginPath();
    ctx.roundRect(-8,-9,16,19,2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle=searched ? "#3a3833" : "#585449";
    ctx.fillRect(-9,-12,18,4);
    ctx.strokeStyle="rgba(30,28,24,.5)";
    ctx.beginPath();
    ctx.moveTo(-4,-5);
    ctx.lineTo(-4,6);
    ctx.moveTo(1,-5);
    ctx.lineTo(1,6);
    ctx.stroke();
    ctx.fillStyle="#8f8a76";
    ctx.fillRect(3,-14,4,3);
  }else if(type==="ドラム缶"||type==="燃料ドラム"){
    const fuel=type==="燃料ドラム";
    ctx.fillStyle=searched ? "#4a4a44" : "#5d6658";
    ctx.strokeStyle="#9aa48e";
    ctx.lineWidth=1.3;
    ctx.beginPath();
    ctx.roundRect(-9,-13,18,26,3);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle="rgba(30,34,28,.55)";
    ctx.beginPath();
    ctx.moveTo(-9,-6);ctx.lineTo(9,-6);
    ctx.moveTo(-9,5);ctx.lineTo(9,5);
    ctx.stroke();
    if(fuel){
      // 赤帯＋炎マーク: 漁れるドラム缶と一目で見分ける。
      ctx.fillStyle="#c0392b";
      ctx.fillRect(-9,-3,18,6);
      ctx.fillStyle="#f5b041";
      ctx.beginPath();
      ctx.moveTo(0,-11);
      ctx.lineTo(3,-5);
      ctx.lineTo(-3,-5);
      ctx.closePath();
      ctx.fill();
    }
  }else if(type===DROPPED_PILE_TYPE){
    // 足元に置いたバッグと荷物の山。くすんだ布色の袋として描く。
    ctx.fillStyle="#7a6748";
    ctx.strokeStyle="#c2ab7d";
    ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.roundRect(-13,-6,26,17,5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle="#5d4e36";
    ctx.beginPath();
    ctx.roundRect(-8,-13,16,9,3);
    ctx.fill();
    ctx.strokeStyle="rgba(46,35,26,.6)";
    ctx.lineWidth=1.6;
    ctx.beginPath();
    ctx.moveTo(-9,3);
    ctx.lineTo(9,3);
    ctx.stroke();
    ctx.fillStyle="#d8b96a";
    ctx.fillRect(-2,-11,4,4);
  }
  }

  if(!searched){
    const pulse=.5+.5*Math.sin(
      performance.now()*.003+x*.03+y*.02
    );

    ctx.strokeStyle=
      `rgba(222,205,150,${.18+.16*pulse})`;
    ctx.lineWidth=1;

    ctx.beginPath();
    ctx.arc(
      0,
      0,
      type==="机" || type==="車" ? 22 : 18,
      0,
      Math.PI*2
    );
    ctx.stroke();
  }

  ctx.restore();
}

function drawItemSprite(item){
  const x=item.x;
  const y=item.y;
  const name=String(item.name||item.type||"");
  const kind=item.kind||"";
  const pulse=.5+.5*Math.sin(performance.now()*.004+x*.03+y*.02);
  const bob=Math.sin(performance.now()*.003+x*.02)*1.5;

  ctx.save();
  ctx.translate(x,y+bob);

  if(item.efrPetMarked){
    const pulse=
      .5+
      .5*Math.sin(
        performance.now()*.008
      );

    ctx.strokeStyle=
      `rgba(105,205,255,${.65+.25*pulse})`;
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.arc(
      0,
      0,
      15+3*pulse,
      0,
      Math.PI*2
    );
    ctx.stroke();
  }

  ctx.fillStyle="rgba(0,0,0,.24)";
  ctx.beginPath();
  ctx.ellipse(0,11,9,3.5,0,0,Math.PI*2);
  ctx.fill();

  /* グローは放射グラデーションのハローで近似する（shadowBlur は使わない）。 */
  const itemGlowColor=
    kind==="weapon" || kind==="firearm"
      ? "rgba(225,151,82,.28)"
      : kind==="blueprint"
        ? "rgba(106,187,230,.30)"
        : name.includes("魔力")
          ? `rgba(105,118,255,${.30+.14*pulse})`
          : "rgba(220,194,105,.20)";

  const itemGlow=haloGradient(itemGlowColor);
  if(itemGlow){
    ctx.fillStyle=itemGlow;
    ctx.beginPath();
    ctx.arc(0,0,19,0,Math.PI*2);
    ctx.fill();
  }

  if(
    name.includes("魔力") ||
    name.includes("結晶") ||
    name.includes("魔")
  ){
    ctx.fillStyle=`rgba(125,105,235,${.06+.08*pulse})`;
    ctx.beginPath();
    ctx.arc(0,0,16+3*pulse,0,Math.PI*2);
    ctx.fill();
  }

  // 本体はアイテムアイコンのドット絵（efr_map_art.js）が本線。
  // 影・ゆれ・グローとレアリティリングはこの関数のまま。
  const itemIconDrawn=
    window.EFRMapArt?.drawGroundItem(ctx,item);

  if(!itemIconDrawn){
  if(kind==="weapon" || kind==="firearm"){
    if(name.includes("棍棒")){
      ctx.strokeStyle="#19160f";
      ctx.lineWidth=5;
      ctx.lineCap="round";
      ctx.beginPath();
      ctx.moveTo(-8,10);
      ctx.lineTo(5,-6);
      ctx.stroke();

      ctx.fillStyle="#8c572b";
      ctx.strokeStyle="#19160f";
      ctx.lineWidth=1.5;
      ctx.beginPath();
      ctx.ellipse(6,-8,5,3.5,-.7,0,Math.PI*2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle="#c58a4a";
      ctx.lineWidth=1.5;
      ctx.beginPath();
      ctx.moveTo(-5,6);
      ctx.lineTo(4,-5);
      ctx.stroke();
    }else if(name==="斧"){
      ctx.strokeStyle="#19160f";
      ctx.lineWidth=5;
      ctx.lineCap="round";
      ctx.beginPath();
      ctx.moveTo(-8,10);
      ctx.lineTo(5,-5);
      ctx.stroke();

      ctx.fillStyle="#d2d4cc";
      ctx.strokeStyle="#19160f";
      ctx.lineWidth=1.5;
      ctx.beginPath();
      ctx.moveTo(1,-4);
      ctx.lineTo(3,-12);
      ctx.lineTo(11,-9);
      ctx.lineTo(9,-2);
      ctx.lineTo(4,0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle="#aeb7b8";
      ctx.lineWidth=1;
      ctx.beginPath();
      ctx.moveTo(4,-10);
      ctx.lineTo(9,-8);
      ctx.stroke();
    }else{
      ctx.strokeStyle="#d7d0c1";
      ctx.lineWidth=4;
      ctx.lineCap="round";

      if(
        name.includes("ナイフ") ||
        name.includes("マチェット") ||
        name.includes("手斧") ||
        name.includes("鉄パイプ")
      ){
        ctx.beginPath();
        ctx.moveTo(-10,8);
        ctx.lineTo(8,-9);
        ctx.stroke();

        ctx.strokeStyle="#8d5f42";
        ctx.lineWidth=5;
        ctx.beginPath();
        ctx.moveTo(-11,9);
        ctx.lineTo(-3,1);
        ctx.stroke();
      }else{
        ctx.beginPath();
        ctx.moveTo(-12,3);
        ctx.lineTo(5,3);
        ctx.lineTo(11,-1);
        ctx.stroke();

        ctx.strokeStyle="#8a684d";
        ctx.lineWidth=5;
        ctx.beginPath();
        ctx.moveTo(-7,4);
        ctx.lineTo(-12,11);
        ctx.stroke();

        ctx.strokeStyle="#c9c1b1";
        ctx.lineWidth=3;
        ctx.beginPath();
        ctx.moveTo(2,3);
        ctx.lineTo(9,-5);
        ctx.stroke();
      }
    }
  }else if(kind==="armor"){
    if(name==="防護マスク"){
      ctx.fillStyle="#53665e";
      ctx.strokeStyle="#1f302b";
      ctx.lineWidth=1.5;
      ctx.beginPath();
      ctx.roundRect(-10,-6,20,14,3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle="#a7ded3";
      ctx.beginPath();
      ctx.ellipse(-4,-1,3.2,2.5,0,0,Math.PI*2);
      ctx.ellipse(4,-1,3.2,2.5,0,0,Math.PI*2);
      ctx.fill();

      ctx.strokeStyle="#263832";
      ctx.beginPath();
      ctx.moveTo(-.5,-1);
      ctx.lineTo(.5,-1);
      ctx.stroke();

      ctx.fillStyle="#344b45";
      ctx.beginPath();
      ctx.roundRect(-3,3,6,4,1.2);
      ctx.fill();
      ctx.strokeStyle="#a8bcb5";
      ctx.stroke();

      ctx.fillStyle="#809990";
      ctx.fillRect(-1.5,4,1,2);
      ctx.fillRect(.5,4,1,2);
    }else if(
      item.slotType==="head" ||
      name.includes("ヘルメット")
    ){
      ctx.fillStyle="#6d7984";
      ctx.beginPath();
      ctx.arc(0,-2,9,Math.PI,Math.PI*2);
      ctx.lineTo(8,6);
      ctx.lineTo(-8,6);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle="#d1d8dc";
      ctx.stroke();
    }else if(item.slotType==="legs"){
      ctx.strokeStyle="#6d7984";
      ctx.lineWidth=5;
      ctx.beginPath();
      ctx.moveTo(-5,-5);
      ctx.lineTo(-5,8);
      ctx.moveTo(5,-5);
      ctx.lineTo(5,8);
      ctx.stroke();
    }else{
      ctx.fillStyle="#596875";
      ctx.beginPath();
      ctx.moveTo(-9,-7);
      ctx.lineTo(9,-7);
      ctx.lineTo(7,8);
      ctx.lineTo(-7,8);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle="#b7c5cc";
      ctx.stroke();

      ctx.strokeStyle="#303941";
      ctx.beginPath();
      ctx.moveTo(0,-6);
      ctx.lineTo(0,7);
      ctx.stroke();
    }
  }else if(kind==="backpack"){
    ctx.fillStyle="#59604f";
    ctx.beginPath();
    ctx.roundRect(-8,-10,16,20,4);
    ctx.fill();
    ctx.strokeStyle="#a6aa8d";
    ctx.stroke();
    ctx.fillStyle="#777e67";
    ctx.fillRect(-5,-5,10,5);
    ctx.strokeStyle="#2e332d";
    ctx.strokeRect(-5,-5,10,5);
  }else if(kind==="ammo"){
    ctx.fillStyle="#b6a27b";
    ctx.fillRect(-9,-6,18,12);
    ctx.fillStyle="#d7c89e";
    for(let i=-6;i<=6;i+=4){
      ctx.beginPath();
      ctx.arc(i,-1,1.7,0,Math.PI*2);
      ctx.fill();
    }
    ctx.strokeStyle="#6d6250";
    ctx.strokeRect(-9,-6,18,12);
  }else if(
    kind==="heal" ||
    kind==="mpRestore"
  ){
    ctx.fillStyle=
      kind==="mpRestore"
        ? "#6575d7"
        : "#d8d7d0";

    ctx.beginPath();
    ctx.roundRect(-7,-9,14,18,4);
    ctx.fill();

    ctx.strokeStyle=
      kind==="mpRestore"
        ? "#c0c9ff"
        : "#8c9a91";
    ctx.stroke();

    ctx.strokeStyle="#e9eeee";
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.moveTo(-3,0);
    ctx.lineTo(3,0);
    ctx.moveTo(0,-3);
    ctx.lineTo(0,3);
    ctx.stroke();
  }else if(kind==="blueprint"){
    ctx.fillStyle="#d7e3e8";
    ctx.fillRect(-9,-11,18,22);
    ctx.strokeStyle="#6b9db1";
    ctx.strokeRect(-9,-11,18,22);

    ctx.strokeStyle="#5f8190";
    ctx.lineWidth=1;
    ctx.beginPath();
    ctx.moveTo(-5,-5);
    ctx.lineTo(5,-5);
    ctx.moveTo(-5,0);
    ctx.lineTo(6,0);
    ctx.moveTo(-5,5);
    ctx.lineTo(2,5);
    ctx.stroke();
  }else if(
    name.includes("魔") ||
    name.includes("杖") ||
    name.includes("結晶")
  ){
    ctx.fillStyle="#806ee6";
    ctx.beginPath();
    ctx.moveTo(0,-12);
    ctx.lineTo(7,0);
    ctx.lineTo(0,12);
    ctx.lineTo(-7,0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle="#d7d0ff";
    ctx.stroke();

    ctx.fillStyle="#9de6d7";
    ctx.beginPath();
    ctx.arc(0,0,3,0,Math.PI*2);
    ctx.fill();
  }else{
    ctx.fillStyle=
      kind==="loot"
        ? "#b48748"
        : kind==="material"
          ? "#8b9a9c"
          : "#aa9270";

    ctx.beginPath();
    ctx.moveTo(-8,-5);
    ctx.lineTo(-2,-9);
    ctx.lineTo(8,-5);
    ctx.lineTo(6,7);
    ctx.lineTo(-7,8);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle="#d1c3a4";
    ctx.stroke();
  }
  }

  /*
   * アイテムのレアリティを、既存のrarity値だけから
   * 視覚的に補助表示する。データ値そのものは変更しない。
   */
  if(
    window.EFRSpecTables.EQUIPMENT_KIND_SET.has(kind)
  ){
    const rarity=Math.min(
      5,
      Math.max(1,Number(item.rarity||1))
    );

    const rarityAlpha=
      .18 + rarity*.045;

    ctx.shadowBlur=0;
    ctx.fillStyle=
      `rgba(235,205,120,${rarityAlpha*.55})`;

    ctx.beginPath();
    ctx.arc(
      0,
      0,
      14+rarity*.7,
      0,
      Math.PI*2
    );
    ctx.fill();

    ctx.strokeStyle=
      `rgba(245,220,155,${.28+rarity*.08})`;

    ctx.lineWidth=1;

    ctx.beginPath();
    ctx.arc(
      0,
      0,
      14+rarity*.7,
      0,
      Math.PI*2
    );
    ctx.stroke();

    if(rarity>=4){
      ctx.strokeStyle=
        `rgba(225,235,255,${.18+rarity*.04})`;

      ctx.beginPath();
      ctx.arc(
        0,
        0,
        18+rarity,
        -Math.PI*.35,
        Math.PI*.35
      );
      ctx.stroke();
    }
  }

  ctx.shadowBlur=0;
  ctx.restore();
}

function drawEnemySprite(enemy){
  // 脚の怪我: 引きずる歩行として体をわずかに傾ける。
  if(enemy.legInjury&&!enemy.dead){
    ctx.save();
    ctx.translate(enemy.x,enemy.y);
    ctx.rotate(Math.sin(performance.now()*.008)*.12);
    ctx.translate(-enemy.x,-enemy.y);
    drawEnemySpriteFlash(enemy);
    ctx.restore();
    return;
  }
  drawEnemySpriteFlash(enemy);
}

function drawEnemySpriteFlash(enemy){
  // 被弾白フラッシュ：ドット絵／従来描画のどちらでも効くよう、
  // 本体描画全体に明度フィルタを掛け、白い楕円を重ねる。
  const flashRemain=(Number(enemy.hitFlashUntil)||0)-performance.now();
  if(flashRemain<=0 || enemy.dead){
    drawEnemySpriteBody(enemy);
    return;
  }

  const k=Math.min(1,flashRemain/ENEMY_HIT_FLASH_MS);
  ctx.save();
  ctx.filter=
    "brightness("+(1+1.6*k).toFixed(2)+") "+
    "saturate("+(1-.8*k).toFixed(2)+")";
  drawEnemySpriteBody(enemy);
  ctx.restore();

  const scale=enemy.boss
    ? (enemy.bossKind==="nest"?3.4:2.6)
    : enemy.elite?1.35:1;
  ctx.save();
  ctx.globalAlpha=.38*k;
  ctx.fillStyle="#ffffff";
  ctx.beginPath();
  ctx.ellipse(enemy.x,enemy.y-2,15*scale,18*scale,0,0,Math.PI*2);
  ctx.fill();
  ctx.restore();
}

function enemyIsArcaneVisual(enemy){
  // arcane の見た目は杖持ち（または武器なし魔法使い）だけ。
  // ランダムな visualType が実武器と食い違う描画はしない。
  const cls=enemy.weaponProfile?.class;
  if(cls)return cls==="staff";
  return enemy.role==="caster";
}

function drawEnemySpriteBody(enemy){
  // ドット絵（efr_map_art.js）が描けたらそちらを使う
  if(window.EFRMapArt?.drawEnemy(ctx,enemy))return;

  const x=enemy.x;
  const y=enemy.y;
  const angle=Math.atan2(
    enemy.facingY||0,
    enemy.facingX||1
  );

  ctx.save();

  ctx.fillStyle="rgba(0,0,0,.30)";
  ctx.beginPath();
  ctx.ellipse(
    0,
    12,
    enemyIsArcaneVisual(enemy) ? 13 : 11,
    5,
    0,
    0,
    Math.PI*2
  );
  ctx.fill();
  ctx.translate(x,y);
  ctx.rotate(angle);
  if(enemy.boss)ctx.scale(enemy.bossKind==="nest"?3.4:2.6,enemy.bossKind==="nest"?3.4:2.6);
  else if(enemy.elite)ctx.scale(1.35,1.35);

  if(
    enemy.efrPetMarked &&
    !enemy.dead
  ){
    const pulse=
      .5+
      .5*Math.sin(
        performance.now()*.008
      );

    ctx.strokeStyle=
      `rgba(105,205,255,${.70+.25*pulse})`;
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.arc(
      0,
      0,
      22+3*pulse,
      0,
      Math.PI*2
    );
    ctx.stroke();
  }

  if(enemy.dead){
    ctx.rotate(-.35);
    ctx.fillStyle="#493532";
    ctx.beginPath();
    ctx.ellipse(0,5,18,8,0,0,Math.PI*2);
    ctx.fill();

    ctx.fillStyle="#6a4b42";
    ctx.beginPath();
    ctx.arc(-12,2,6,0,Math.PI*2);
    ctx.fill();

    ctx.restore();
    return;
  }

  if(enemyIsArcaneVisual(enemy)){
    const glow=.5+.5*Math.sin(
      performance.now()*.005+x*.03
    );

    ctx.shadowBlur=0;
    ctx.fillStyle=`rgba(154,95,235,${.14+.10*glow})`;
    ctx.beginPath();
    ctx.arc(0,0,21,0,Math.PI*2);
    ctx.fill();

    ctx.fillStyle=enemy.alerted
      ? "#c36ee6"
      : "#7457a8";

    ctx.beginPath();
    ctx.moveTo(0,-17);
    ctx.lineTo(10,-8);
    ctx.lineTo(13,8);
    ctx.lineTo(5,17);
    ctx.lineTo(-8,14);
    ctx.lineTo(-13,0);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur=0;

    ctx.fillStyle="#d8f5ef";
    ctx.beginPath();
    ctx.arc(3,-6,3,0,Math.PI*2);
    ctx.fill();

    ctx.fillStyle=`rgba(157,230,215,${.16+.18*glow})`;
    ctx.beginPath();
    ctx.arc(3,-6,7+2*glow,0,Math.PI*2);
    ctx.fill();

    ctx.strokeStyle="#8ce2d0";
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.moveTo(8,8);
    ctx.lineTo(15,13);
    ctx.moveTo(-8,8);
    ctx.lineTo(-15,13);
    ctx.stroke();
  }else{
    ctx.fillStyle=
      enemy.role==="sniper"
        ? "#4b5664"
        : enemy.role==="rifle"
          ? "#58634f"
          : enemy.role==="scout"
            ? "#665a49"
            : "#704c42";

    ctx.beginPath();
    ctx.moveTo(-9,-5);
    ctx.lineTo(-7,9);
    ctx.lineTo(-3,15);
    ctx.lineTo(3,15);
    ctx.lineTo(8,8);
    ctx.lineTo(9,-5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle="#b99374";
    ctx.beginPath();
    ctx.arc(0,-11,6,0,Math.PI*2);
    ctx.fill();

    ctx.fillStyle="#343a3d";
    ctx.beginPath();
    ctx.arc(0,-13,7,Math.PI,Math.PI*2);
    ctx.fill();

    const weaponCls=enemy.weaponProfile?.class;
    if(!enemy.gear?.weapon){
      ctx.strokeStyle="#b99374";
      ctx.lineWidth=2.5;
      ctx.beginPath();
      ctx.moveTo(-7,1);
      ctx.lineTo(-12,5);
      ctx.moveTo(7,1);
      ctx.lineTo(12,5);
      ctx.stroke();
    }else if(weaponCls==="bow"||weaponCls==="crossbow"){
      // 弓は弧、クロスボウは横木付きで描く。
      ctx.strokeStyle="#c5b8a1";
      ctx.lineWidth=2;
      ctx.beginPath();
      if(weaponCls==="bow"){
        ctx.arc(8,2,9,-1.1,1.1);
      }else{
        ctx.moveTo(2,2);
        ctx.lineTo(18,2);
        ctx.moveTo(14,-5);
        ctx.lineTo(14,9);
      }
      ctx.stroke();
    }else{
      // クラス別シルエット: 長さと太さで武器種が読めるようにする。
      const silhouette={
        dagger:[12,2],sword:[16,2.5],katana:[18,2],greatsword:[20,3.5],
        spear:[24,2],blunt:[14,3.5],axe:[15,3],special:[16,2.5],
        shield:[10,5],pistol:[11,3],smg:[14,3],shotgun:[18,3.5],
        rifle:[19,3],marksman:[21,2.5],sniper:[23,2.5],bolt:[23,2.5],
        staff:[18,2]
      }[weaponCls]||[15,3];
      ctx.strokeStyle="#c5b8a1";
      ctx.lineWidth=silhouette[1];
      ctx.beginPath();
      ctx.moveTo(3,2);
      ctx.lineTo(3+silhouette[0],2);
      ctx.stroke();
      if(weaponCls==="staff"){
        ctx.fillStyle="#b16be8";
        ctx.beginPath();
        ctx.arc(3+silhouette[0],2,3,0,Math.PI*2);
        ctx.fill();
      }
    }

    ctx.strokeStyle="#2e3536";
    ctx.lineWidth=4;
    ctx.beginPath();
    ctx.moveTo(-5,7);
    ctx.lineTo(-9,16);
    ctx.moveTo(5,7);
    ctx.lineTo(9,16);
    ctx.stroke();
  }

  if(enemy.alerted){
    ctx.strokeStyle="#e4a24c";
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.arc(0,0,21,0,Math.PI*2);
    ctx.stroke();
  }

  ctx.restore();
}

/* 茂みの中にいる表示。プレイヤーの上に半透明の葉を重ねて
   体が隠れているように見せ、頭上に状態表示を出す。
   判定には介入しない（見つかりにくさは efr_stealth.js の規則）。 */
function drawBushConcealment(){
  if(!playerInBush())return;
  ctx.save();
  // 下半身に半透明の茂みドット絵を重ねる（読み込み前は円で代用）。
  if(window.EFRMapArt?.drawBushAt(ctx,player.x,player.y+7,18,.85)){
    // ドット絵で描けたので円の代用は描かない
  }else{
  ctx.fillStyle="rgba(74,122,61,.55)";
  for(const [ox,oy,r] of [
    [-11,7,10],[0,11,12],[11,7,10],[-6,1,8],[7,0,8]
  ]){
    ctx.beginPath();
    ctx.arc(player.x+ox,player.y+oy,r,0,Math.PI*2);
    ctx.fill();
  }
  ctx.fillStyle="rgba(93,145,72,.65)";
  for(const [ox,oy,r] of [[-7,4,6],[5,6,7],[0,-2,5]]){
    ctx.beginPath();
    ctx.arc(player.x+ox,player.y+oy,r,0,Math.PI*2);
    ctx.fill();
  }
  }
  const label="茂み・隠密";
  ctx.font="10px sans-serif";
  const labelW=ctx.measureText(label).width+12;
  ctx.fillStyle="rgba(24,38,22,.82)";
  ctx.beginPath();
  ctx.roundRect(
    player.x-labelW/2,
    player.y-38,
    labelW,
    15,
    7
  );
  ctx.fill();
  ctx.fillStyle="#cdeeb4";
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.fillText(label,player.x,player.y-30);
  ctx.restore();
}

function drawPlayerSprite(){
  // ドット絵（efr_map_art.js）が描けたらそちらを使う。
  // 武器種別の判定は従来描画と同じ条件。
  const equipped=equippedWeapon();
  const equippedClass=weaponClassInfo(equipped);
  const weaponKind=
    equippedClass.class==="staff"
      ? "staff"
      : equippedClass.category==="ranged"
        ? "gun"
        : equippedClass.class==="unarmed"
          ? "none"
          : "blade";

  // 近接攻撃の振り姿勢（見た目のみ）。杖・銃器には付けない。
  // ドット絵側（efr_map_art.js）にも同じ姿勢を渡す。
  const swingPose=
    player.swing &&
    !equipped?.magicStaff &&
    equipped?.kind!=="firearm"
      ? meleeSwingPose(player.swing)
      : null;
  player._swingPose=swingPose;

  if(
    window.EFRMapArt?.drawPlayer(ctx,player,weaponKind)
  )return;

  const angle=Math.atan2(
    player.facingY,
    player.facingX
  );

  ctx.save();

  ctx.fillStyle="rgba(0,0,0,.34)";
  ctx.beginPath();
  ctx.ellipse(
    player.x,
    player.y+13,
    12,
    5,
    0,
    0,
    Math.PI*2
  );
  ctx.fill();
  ctx.translate(player.x,player.y);
  ctx.rotate(angle);

  ctx.fillStyle="#4f8fe8";
  ctx.beginPath();
  ctx.moveTo(-8,-7);
  ctx.lineTo(8,-7);
  ctx.lineTo(10,7);
  ctx.lineTo(4,13);
  ctx.lineTo(-4,13);
  ctx.lineTo(-10,7);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle="rgba(221,236,255,.40)";
  ctx.lineWidth=1.5;
  ctx.stroke();

  ctx.fillStyle="#d4aa86";
  ctx.beginPath();
  ctx.arc(0,-11,6,0,Math.PI*2);
  ctx.fill();

  ctx.fillStyle="#343d43";
  ctx.beginPath();
  ctx.arc(0,-13,7,Math.PI,Math.PI*2);
  ctx.fill();

  /*
   * プレイヤーの装備シルエットを少し強調する。
   * 実際の武器処理・装備データには介入しない。
   */
  const weapon=equippedWeapon();
  const weaponName=String(
    weapon?.name||""
  );

  if(
    weapon?.magicStaff ||
    weaponName.includes("杖") ||
    weaponName.includes("魔")
  ){
    /* グローは太い半透明ストロークと円の下敷きで近似する（shadowBlur不使用）。 */
    ctx.strokeStyle="rgba(130,105,255,.16)";
    ctx.lineWidth=7;

    ctx.beginPath();
    ctx.moveTo(7,1);
    ctx.lineTo(21,-7);
    ctx.stroke();

    ctx.fillStyle="rgba(130,105,255,.16)";
    ctx.beginPath();
    ctx.arc(22,-8,6,0,Math.PI*2);
    ctx.fill();

    ctx.strokeStyle="#9b8cff";
    ctx.lineWidth=2.5;

    ctx.beginPath();
    ctx.moveTo(7,1);
    ctx.lineTo(21,-7);
    ctx.stroke();

    ctx.fillStyle="#c9c0ff";
    ctx.beginPath();
    ctx.arc(22,-8,3,0,Math.PI*2);
    ctx.fill();
  }else if(
    weapon?.kind==="firearm" ||
    weapon?.kind==="weapon"
  ){
    if(swingPose && swingPose.mode==="fist"){
      // 素手は武器シルエットではなく拳の突き出しで見せる。
      ctx.fillStyle="#d4aa86";
      ctx.beginPath();
      ctx.arc(10+swingPose.poke,0,3.6,0,Math.PI*2);
      ctx.fill();
    }else{
      ctx.save();
      if(swingPose){
        // 手元（6,0）を軸に振り回し、突き系は前方へ押し出す。
        ctx.translate(6+swingPose.poke,0);
        ctx.rotate(swingPose.rot);
        ctx.translate(-6,0);
      }

      ctx.strokeStyle="#e1e8ef";
      ctx.lineWidth=3.2;

      ctx.beginPath();
      ctx.moveTo(6,0);
      ctx.lineTo(19,0);
      ctx.stroke();

      ctx.strokeStyle="#59636c";
      ctx.lineWidth=2;
      ctx.beginPath();
      ctx.moveTo(9,2);
      ctx.lineTo(12,6);
      ctx.stroke();

      ctx.restore();
    }
  }else{
    ctx.save();
    if(swingPose){
      ctx.translate(6+swingPose.poke,1);
      ctx.rotate(swingPose.rot);
      ctx.translate(-6,-1);
    }

    ctx.strokeStyle="#d0d7dc";
    ctx.lineWidth=2.5;

    ctx.beginPath();
    ctx.moveTo(6,1);
    ctx.lineTo(15,1);
    ctx.stroke();

    ctx.restore();
  }

  ctx.shadowBlur=0;

  /*
   * プレイヤー中心の小さな反射ハイライト。
   * 視認性を上げるだけで当たり判定は変更しない。
   */
  ctx.fillStyle="rgba(225,239,255,.20)";
  ctx.beginPath();
  ctx.arc(-3,-7,2,0,Math.PI*2);
  ctx.fill();

  ctx.restore();
}

function updateRaidHudSeverity(valueEl,ratio,warningRatio,criticalRatio){
  const row=valueEl?.parentElement;
  if(!row)return;
  const value=Number(ratio);
  const severity=!Number.isFinite(value)
    ? ""
    : value<=criticalRatio
      ? "critical"
      : value<=warningRatio
        ? "warning"
        : "";
  const current=row.dataset.raidSeverity||"";
  if(current===severity)return;
  if(severity)row.dataset.raidSeverity=severity;
  else if(current)delete row.dataset.raidSeverity;
}

// 常駐バイタルのバー：変化した時だけ幅を書き換える。
function setVitalBarFill(el,ratio){
  if(!el)return;
  const value=Number(ratio);
  const pct=Number.isFinite(value)
    ? Math.max(0,Math.min(100,Math.round(value*100)))
    : 0;
  if(el.dataset.pct===String(pct))return;
  el.dataset.pct=String(pct);
  el.style.width=pct+"%";
}

// プレイヤーのデバフを常駐HUDのチップで出す（従来は表示自体が無かった）。
// 残り秒が変わる時だけDOMを組み直す。
let hudDebuffSignature=null;
/* ミッショントラッカー：バイタルの下に受注中ミッションと
 * 中期間の依頼の進捗をテキスト行で常駐表示する。
 * 変化した時だけ書き換える。 */
let hudMissionsCache="";
function updateHudMissions(){
  if(!hudMissionsEl)return;
  const lines=[
    ...(window.EFRMissions?.getActiveMissionProgress?.() || []),
    ...(window.EFRCommissions?.getActiveProgressLines?.() || [])
  ];
  const text=lines.join("\n");
  if(text===hudMissionsCache)return;
  hudMissionsCache=text;
  hudMissionsEl.textContent=text;
  hudMissionsEl.hidden=text==="";
}

/* クイック使用ボタン：登録名とバッグ内の残数だけを表示し、
 * 変化した時だけ書き換える。未登録の枠は出さない。 */
const quickUseHudCache=["",""];
function updateQuickUseHud(){
  for(let i=0;i<2;i++){
    const btn=quickUseBtnEls[i];
    if(!btn)continue;
    const def=quickUseSlotDef(i);
    const count=def ? quickUseSlotBagCount(i) : 0;
    const label=def ? `${def.name} ×${count}` : "";
    if(label===quickUseHudCache[i])continue;
    quickUseHudCache[i]=label;
    btn.textContent=label;
    btn.hidden=!def;
    btn.disabled=count<=0;
  }
}

function updateHudDebuffs(){
  if(!hudDebuffsEl)return;
  const defs=[
    ["burnTimer","燃焼","#f07645"],
    ["freezeTimer","凍結","#63d8fa"],
    ["poisonTimer","毒","#8ee63a"],
    ["slowTimer","鈍足","#a8b8e8"],
    ["defenseDownTimer","防御低下","#e88a8a"],
    ["attackDownTimer","攻撃低下","#d8b46e"],
    ["blindTimer","盲目","#bdbdbd"],
    // 負傷は数値を出さない（状態だけ）。
    ["bleeding","出血","#d84a4a",true],
    ["legInjury","脚の怪我","#d8a04a",true],
    ["painTimer","痛み","#c86ab8",true],
    // 息切れも状態だけ（スタミナバーは出さない）。
    ["breathless","息切れ","#7ab8d8",true]
  ];
  const chips=[];
  for(const [key,label,color,hideNumber] of defs){
    const t=Number(player[key]||0);
    if(t>0){
      chips.push({
        label:hideNumber?label:label+" "+Math.ceil(t)+"s",
        color
      });
    }
  }
  const zone=window.EFRContamination?.playerZoneType?.();
  if(zone){
    const zoneLabel={
      toxic:"毒性汚染",
      energy:"エネルギー汚染",
      biological:"生物汚染"
    }[zone]||"汚染";
    const zoneColor={
      toxic:"#9fe879",
      energy:"#8bd4ff",
      biological:"#e4a2ff"
    }[zone]||"#c0ca33";
    // 濃度メーター1本（設計書§21.2）。区域内にいるときだけ、
    // どの汚染かと濃度（バーの長さ）だけを出す。説明文は付けない。
    const concentration=Math.max(0,Math.min(1,
      Number(window.EFRContamination?.playerConcentration?.()||0)));
    const pct=Math.round(concentration*100);
    chips.push({
      label:zoneLabel,
      color:zoneColor,
      sig:zoneLabel+":"+pct,
      html:`<span class="hudDebuff hudConc" style="--debuff-color:${zoneColor}">${zoneLabel}<span class="concTrack"><span class="concFill" style="width:${pct}%"></span></span></span>`
    });
  }
  const sig=chips.map(c=>c.sig||c.label).join("|");
  if(sig===hudDebuffSignature)return;
  hudDebuffSignature=sig;
  hudDebuffsEl.hidden=chips.length===0;
  hudDebuffsEl.innerHTML=chips.map(c=>
    c.html||`<span class="hudDebuff" style="--debuff-color:${c.color}">${c.label}</span>`
  ).join("");
}

/*
 * 軽量化用ヘルパー群。
 * shadowBlur はモバイルGPUで非常に高コストなため、毎フレームの描画では
 * 使わず、事前描画スプライト／放射グラデーション／二重描画で近似する。
 */

/* 脱出口のグローは本物の shadowBlur で一度だけ事前描画し、毎フレームは
   drawImage で貼る。スプライトは脱出口（35×70）の2倍解像度で、
   周囲42pxのグロー領域を含む 119×154 論理サイズに対応する。 */
let exitGlowSprite = null;

function getExitGlowSprite(){
  if(exitGlowSprite)return exitGlowSprite;

  const sprite=document.createElement("canvas");
  sprite.width=238;
  sprite.height=308;

  const g=sprite.getContext("2d");
  g.shadowBlur=44;
  g.shadowColor="rgba(72,211,151,.85)";
  g.fillStyle="rgba(72,211,151,.85)";
  g.beginPath();
  g.roundRect(84,84,70,140,14);
  g.fill();
  g.fill();

  exitGlowSprite=sprite;
  return sprite;
}

/* ローカル座標（中心0,0・半径19）で使い回す放射グラデーションのキャッシュ。
   CanvasGradient は描画時の変換で効くため、translate した先でも再利用できる。 */
const radialGlowCache=new Map();

function haloGradient(innerColor){
  let gradient=radialGlowCache.get(innerColor);
  if(gradient)return gradient;

  const match=/rgba?\(([^)]+)\)/.exec(innerColor);
  if(!match)return null;

  const parts=match[1].split(",").map(s=>parseFloat(s));
  if(parts.length<3 || parts.some(v=>!Number.isFinite(v)))return null;

  const rgb=parts[0]+","+parts[1]+","+parts[2];
  const alpha=parts.length>3 ? parts[3] : 1;

  gradient=ctx.createRadialGradient(0,0,2,0,0,19);
  gradient.addColorStop(0,"rgba("+rgb+","+alpha+")");
  gradient.addColorStop(1,"rgba("+rgb+",0)");

  if(radialGlowCache.size>32)radialGlowCache.clear();
  radialGlowCache.set(innerColor,gradient);
  return gradient;
}

/* ビネット用グラデーションのキャッシュ（サイズが変わった時だけ作り直す）。 */
let vignetteCache={w:0,h:0,gradient:null};

/* HUDのテキストは値が変わった時だけ書き込む（毎フレームのDOM書き込み回避）。 */
const hudTextCache=new Map();

function setHudText(el,value){
  if(!el)return;
  if(hudTextCache.get(el)===value)return;
  hudTextCache.set(el,value);
  el.textContent=value;
}

/* 装備耐久の警告アイコン: 装備中で40%以下のものだけ画面右上に出す。
   通常時（40%超）は何も出さない。内容が変わった時だけDOMを書く。 */
let durabilityWarningsMarkupCache=null;
function updateDurabilityWarnings(){
  if(!durabilityWarningsEl)return;
  const durability=window.EFRDurability;
  const warnings=
    durability?.equippedWarnings?.(save.equipment) || [];
  const markup=warnings.map(warning=>
    durability.iconMarkup(warning.item,{
      slot:warning.slot,
      category:warning.category,
      label:warning.label
    })
  ).join("");
  if(markup===durabilityWarningsMarkupCache)return;
  durabilityWarningsMarkupCache=markup;
  durabilityWarningsEl.innerHTML=markup;
  durabilityWarningsEl.hidden=!markup;
}

// 新地形の描画（視界内のみ）。地面・塹壕の直後に呼ぶ。
function drawTerrain(ctx){
  if(!world)return;
  const vx0=camera.x-40, vy0=camera.y-40;
  const vx1=camera.x+CAMERA_VIEW_W+40, vy1=camera.y+CAMERA_VIEW_H+40;
  const inViewRect=(x,y,w,h)=>!(x>vx1||x+w<vx0||y>vy1||y+h<vy0);
  const inViewCircle=(x,y,r)=>!(x+r<vx0||x-r>vx1||y+r<vy0||y-r>vy1);
  ctx.fillStyle="#3a3733";
  for(const r of (world.roads||[])){
    if(!inViewRect(r.x,r.y,r.w,r.h))continue;
    ctx.fillRect(r.x,r.y,r.w,r.h);
  }
  const pz=world.plaza;
  if(pz&&inViewRect(pz.x,pz.y,pz.w,pz.h)){
    ctx.fillStyle="#4a4238";
    ctx.fillRect(pz.x,pz.y,pz.w,pz.h);
    ctx.strokeStyle="rgba(0,0,0,.25)";
    ctx.lineWidth=2;
    ctx.strokeRect(pz.x+2,pz.y+2,pz.w-4,pz.h-4);
  }
  ctx.fillStyle="#3f6d8e";
  for(const r of (world.rivers||[])){
    if(!inViewRect(r.x,r.y,r.w,r.h))continue;
    ctx.fillRect(r.x,r.y,r.w,r.h);
  }
  for(const p of (world.ponds||[])){
    if(!inViewCircle(p.x,p.y,p.r))continue;
    ctx.beginPath();
    ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
    ctx.fill();
  }
  for(const b of (world.bridges||[])){
    if(!inViewRect(b.x,b.y,b.w,b.h))continue;
    ctx.fillStyle="#6b543a";
    ctx.fillRect(b.x,b.y,b.w,b.h);
    ctx.strokeStyle="rgba(0,0,0,.35)";
    ctx.lineWidth=2;
    ctx.strokeRect(b.x+1,b.y+1,b.w-2,b.h-2);
  }
  for(const b of (world.bushes||[])){
    if(!inViewCircle(b.x,b.y,b.r))continue;
    // 茂みはドット絵（efr_map_art.js）。読み込み前だけ従来の円。
    if(!window.EFRMapArt?.drawBush(ctx,b)){
      ctx.fillStyle="#4a7a3d";
      ctx.beginPath();
      ctx.arc(b.x,b.y,b.r,0,Math.PI*2);
      ctx.fill();
      ctx.fillStyle="#5d9148";
      ctx.beginPath();
      ctx.arc(b.x-b.r*.25,b.y-b.r*.2,b.r*.55,0,Math.PI*2);
      ctx.fill();
    }
    // 入っている茂みは明るく縁取りして、隠れている場所だと分かる。
    if(bushAt(player.x,player.y)===b){
      ctx.strokeStyle="rgba(190,235,160,.9)";
      ctx.lineWidth=2;
      ctx.beginPath();
      ctx.arc(b.x,b.y,b.r+2,0,Math.PI*2);
      ctx.stroke();
    }
  }
  for(const m of (world.mud||[])){
    if(!inViewCircle(m.x,m.y,m.r))continue;
    // 茶色の丸はぬかるみ（減速地形）。濡れた土のドット絵で描き、
    // 読み込み前だけ従来の茶色い円にフォールバックする。
    if(!window.EFRMapArt?.drawMud(ctx,m)){
      ctx.fillStyle="rgba(93,74,51,.85)";
      ctx.beginPath();
      ctx.arc(m.x,m.y,m.r,0,Math.PI*2);
      ctx.fill();
    }
  }
  for(const f of (world.fences||[])){
    if(!inViewRect(f.x,f.y,f.w,f.h))continue;
    // 当たり判定の矩形どおりに描く。縦フェンスを横線で描くと
    // 見えない壁に引っかかる（2026-12-20 きりあ報告）。
    const vertical=f.h>f.w;
    ctx.strokeStyle="#2e2620";
    ctx.lineWidth=4;
    ctx.beginPath();
    if(vertical){
      ctx.moveTo(f.x+f.w/2,f.y);
      ctx.lineTo(f.x+f.w/2,f.y+f.h);
    }else{
      ctx.moveTo(f.x,f.y+f.h/2);
      ctx.lineTo(f.x+f.w,f.y+f.h/2);
    }
    ctx.stroke();
    // 支柱を等間隔に打って、フェンスだと読めるようにする。
    ctx.fillStyle="#4a3a28";
    const len=vertical?f.h:f.w;
    for(let d=0;d<=len;d+=28){
      if(vertical)ctx.fillRect(f.x+f.w/2-3,f.y+d-3,6,6);
      else ctx.fillRect(f.x+d-3,f.y+f.h/2-3,6,6);
    }
  }
  for(const lm of (world.landmarks||[])){
    if(!inViewCircle(lm.x,lm.y,30))continue;
    if(lm.kind==="bigTree"){
      ctx.fillStyle="#3d6b34";
      ctx.beginPath();ctx.arc(lm.x,lm.y-8,20,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#5d4326";
      ctx.fillRect(lm.x-3,lm.y+6,6,16);
    }else if(lm.kind==="fountain"){
      ctx.fillStyle="#8a8f96";
      ctx.beginPath();ctx.arc(lm.x,lm.y,16,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#3f6d8e";
      ctx.beginPath();ctx.arc(lm.x,lm.y,11,0,Math.PI*2);ctx.fill();
    }else if(lm.kind==="ruins"){
      ctx.fillStyle="#6f6a63";
      ctx.fillRect(lm.x-14,lm.y-10,10,22);
      ctx.fillRect(lm.x+4,lm.y-14,10,26);
      ctx.fillRect(lm.x-14,lm.y+10,28,5);
    }else if(lm.kind==="stationSign"){
      ctx.fillStyle="#5d4326";
      ctx.fillRect(lm.x-2,lm.y-4,4,18);
      ctx.fillStyle="#7a6a4f";
      ctx.fillRect(lm.x-14,lm.y-16,28,13);
    }else if(lm.kind==="clockTower"){
      ctx.fillStyle="#6f6a63";
      ctx.fillRect(lm.x-8,lm.y-24,16,38);
      ctx.fillStyle="#e8e2d0";
      ctx.beginPath();ctx.arc(lm.x,lm.y-16,7,0,Math.PI*2);ctx.fill();
    }
  }
}

function draw(){
  window.EFRErrorHandler?.setContext?.({
    phase:"探索描画",
    file:"game.js",
    operation:"draw"
  });

  updateCamera();

  /*
   * 描画解像度スケールを基準変換として掛ける（軽量化）。
   * 以降の描画はすべて論理座標（W×H）のままでよい。
   * draw() の最後で単位変換に戻すため、draw() の外の描画には影響しない。
   */
  ctx.setTransform(renderScale,0,0,renderScale,0,0);

  ctx.clearRect(0,0,W,H);

  ctx.fillStyle="#252a23";
  ctx.fillRect(0,0,W,H);

  ctx.save();

  /*
   * ワールド描画だけを1.5倍にする。
   * 画面中央をカメラの中心として扱うため、
   * プレイヤー周辺の表示密度を上げながら
   * HUDや操作UIには倍率を伝播させない。
   */
  ctx.translate(W/2,H/2);
  ctx.scale(CAMERA_ZOOM,CAMERA_ZOOM);
  // 画面シェイクはワールド全体に掛ける（HUD・被弾方向等の画面座標
  // フィードバックは揺らさない）。
  const shakeOffset=screenShakeOffset();
  if(shakeOffset.x||shakeOffset.y){
    ctx.translate(shakeOffset.x,shakeOffset.y);
  }
  ctx.translate(
    -camera.x-CAMERA_VIEW_W/2,
    -camera.y-CAMERA_VIEW_H/2
  );

  // 地面と外周はドット絵（efr_map_art.js）が本線。
  // 読み込みが間に合わない間だけ従来描画にフォールバックする。
  const mapArtGround=window.EFRMapArt?.drawGround(
    ctx,
    camera.x-40,
    camera.y-40,
    CAMERA_VIEW_W+80,
    CAMERA_VIEW_H+80
  );

  if(!mapArtGround){
    drawGroundDecorations();
  }
  window.EFRContamination?.drawGround?.(ctx);
  for(const t of (world.trenches||[])){
    if(t.x>camera.x+CAMERA_VIEW_W+40||t.x+t.w<camera.x-40||t.y>camera.y+CAMERA_VIEW_H+40||t.y+t.h<camera.y-40)continue;
    ctx.fillStyle="#3a3128";
    ctx.fillRect(t.x,t.y,t.w,t.h);
    ctx.fillStyle="#2c251e";
    ctx.fillRect(t.x+3,t.y+3,t.w-6,t.h-6);
    ctx.strokeStyle="rgba(0,0,0,.35)";
    ctx.lineWidth=2;
    ctx.strokeRect(t.x+1,t.y+1,t.w-2,t.h-2);
  }
  drawTerrain(ctx);
  drawBloodTrail(ctx);
  drawThrowables(ctx);
  drawTraps(ctx);
  drawBarricades(ctx);

  if(!mapArtGround){
    ctx.strokeStyle="#30372d";

    const gridStartX=Math.floor(camera.x/40)*40;
    const gridStartY=Math.floor(camera.y/40)*40;
    const gridEndX=camera.x+CAMERA_VIEW_W+40;
    const gridEndY=camera.y+CAMERA_VIEW_H+40;

    /* グリッド線は1パスにまとめて1回で stroke する（軽量化）。 */
    ctx.beginPath();

    for(let x=gridStartX;x<gridEndX;x+=40){
      ctx.moveTo(x,Math.max(0,camera.y));
      ctx.lineTo(x,Math.min(WORLD_H,gridEndY));
    }

    for(let y=gridStartY;y<gridEndY;y+=40){
      ctx.moveTo(Math.max(0,camera.x),y);
      ctx.lineTo(Math.min(WORLD_W,gridEndX),y);
    }

    ctx.stroke();
  }

  if(!window.EFRMapArt?.drawPerimeter(ctx,world.walls)){
    for(const wall of world.walls){
      ctx.fillStyle="#454b43";
      ctx.fillRect(
        wall.x,
        wall.y,
        wall.w,
        wall.h
      );
    }
  }

  drawVisionCone(
    player,
    PLAYER_VISION_RANGE,
    PLAYER_VISION_ANGLE,
    "79,143,232",
    .07
  );

  const viewMinX=camera.x-90;
  const viewMaxX=camera.x+CAMERA_VIEW_W+90;
  const viewMinY=camera.y-90;
  const viewMaxY=camera.y+CAMERA_VIEW_H+90;
  const pointInView=(x,y,margin=0)=>
    x>=viewMinX-margin && x<=viewMaxX+margin &&
    y>=viewMinY-margin && y<=viewMaxY+margin;

  for(const tree of (world.trees||[])){
    if(!pointInView(tree.x,tree.y))continue;
    drawTree(tree);
  }

  // ツタの茂み（農家の固有アクション）と野生植物。
  const vineNow=performance.now()/1000;
  vinePatches=vinePatches.filter(
    patch=>vineNow<=patch.bornAt+patch.life
  );
  for(const patch of vinePatches){
    if(!pointInView(patch.x,patch.y,patch.r))continue;
    drawVinePatch(patch,vineNow);
  }

  for(const plant of (world.wildPlants||[])){
    if(!plant||plant.gathered)continue;
    if(!pointInView(plant.x,plant.y))continue;
    drawWildPlant(plant);
  }

  for(const o of (world.obstacles||[])){
    if(!pointInView(o.x,o.y))continue;
    ctx.fillStyle="#5b5f66";
    ctx.beginPath();
    ctx.moveTo(o.x-o.r,o.y+o.r*.6);
    ctx.lineTo(o.x-o.r*.55,o.y-o.r*.7);
    ctx.lineTo(o.x+o.r*.2,o.y-o.r);
    ctx.lineTo(o.x+o.r,o.y-o.r*.25);
    ctx.lineTo(o.x+o.r*.8,o.y+o.r*.65);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle="rgba(255,255,255,.13)";
    ctx.beginPath();
    ctx.moveTo(o.x-o.r*.55,o.y-o.r*.7);
    ctx.lineTo(o.x+o.r*.2,o.y-o.r);
    ctx.lineTo(o.x+o.r*.45,o.y-o.r*.3);
    ctx.lineTo(o.x-o.r*.2,o.y-o.r*.25);
    ctx.closePath();
    ctx.fill();
  }

  const activeCover=playerCoverState();
  for(const cv of (world.covers||[])){
    if(!pointInView(cv.x+cv.w/2,cv.y+cv.h/2,60))continue;
    if(cv.kind==="sandbag"){
      ctx.fillStyle="#8a7a56";
      ctx.fillRect(cv.x,cv.y,cv.w,cv.h);
      ctx.fillStyle="rgba(255,240,200,.25)";
      const step=cv.w>=cv.h?17:cv.w;
      for(let bx=cv.x;bx<cv.x+cv.w;bx+=step)ctx.fillRect(bx+1,cv.y+1,Math.min(15,cv.x+cv.w-bx-2),3);
      ctx.strokeStyle="rgba(40,32,20,.55)";ctx.lineWidth=1.5;
      ctx.strokeRect(cv.x+.5,cv.y+.5,cv.w-1,cv.h-1);
    }else if(cv.kind==="crate"){
      ctx.fillStyle="#7a5c38";
      ctx.fillRect(cv.x,cv.y,cv.w,cv.h);
      ctx.strokeStyle="#4e3a22";ctx.lineWidth=2;
      ctx.strokeRect(cv.x+1,cv.y+1,cv.w-2,cv.h-2);
      ctx.beginPath();
      ctx.moveTo(cv.x+2,cv.y+2);ctx.lineTo(cv.x+cv.w-2,cv.y+cv.h-2);
      ctx.moveTo(cv.x+cv.w-2,cv.y+2);ctx.lineTo(cv.x+2,cv.y+cv.h-2);
      ctx.stroke();
    }else{
      ctx.fillStyle="#6d675e";
      ctx.fillRect(cv.x,cv.y,cv.w,cv.h);
      ctx.fillStyle="rgba(255,255,255,.16)";
      if(cv.w>=cv.h)ctx.fillRect(cv.x,cv.y,cv.w,3);
      else ctx.fillRect(cv.x,cv.y,3,cv.h);
      ctx.strokeStyle="rgba(30,28,24,.6)";ctx.lineWidth=1.5;
      ctx.strokeRect(cv.x+.5,cv.y+.5,cv.w-1,cv.h-1);
    }
  }

  if(activeCover){
    ctx.strokeStyle="rgba(255,255,255,.95)";
    ctx.lineWidth=2.5;
    ctx.strokeRect(activeCover.x-1.5,activeCover.y-1.5,activeCover.w+3,activeCover.h+3);
  }

  for(const building of world.buildings){
    if(
      building.x>viewMaxX || building.x+building.w<viewMinX ||
      building.y>viewMaxY || building.y+building.h<viewMinY
    )continue;
    drawBuilding(building);
    if(player.inside===building && Array.isArray(building.interiorWalls)){
      for(const w of building.interiorWalls){
        ctx.fillStyle="#4a4238";
        ctx.fillRect(w.x,w.y,w.w,w.h);
        ctx.fillStyle="rgba(229,217,190,.25)";
        if(w.w>=w.h)ctx.fillRect(w.x,w.y,w.w,2);
        else ctx.fillRect(w.x,w.y,2,w.h);
      }
    }
  }

  const exitPulse=.5+.5*Math.sin(
    performance.now()*.004
  );

  ctx.save();

  if(rectInCameraView(exit.x,exit.y,exit.w,exit.h,48)){
  /* グローは事前描画スプライトで近似する（shadowBlur は使わない）。 */
  ctx.globalAlpha=.45+.25*exitPulse;
  ctx.drawImage(
    getExitGlowSprite(),
    exit.x-42,
    exit.y-42,
    exit.w+84,
    exit.h+84
  );
  ctx.globalAlpha=1;

  ctx.fillStyle="#2f7655";
  ctx.beginPath();
  ctx.roundRect(
    exit.x-3,
    exit.y-3,
    exit.w+6,
    exit.h+6,
    7
  );
  ctx.fill();

  ctx.strokeStyle="#8ee8b6";
  ctx.lineWidth=2;
  ctx.stroke();

  ctx.fillStyle="rgba(124,230,174,.16)";
  ctx.fillRect(
    exit.x+4,
    exit.y+4,
    Math.max(2,exit.w-8),
    Math.max(2,exit.h-8)
  );

  ctx.strokeStyle=`rgba(201,255,225,${.45+.25*exitPulse})`;
  ctx.lineWidth=1.5;
  ctx.beginPath();
  ctx.arc(
    exit.x+exit.w*.5,
    exit.y+exit.h*.5,
    Math.min(exit.w,exit.h)*.34+2*exitPulse,
    0,
    Math.PI*2
  );
  ctx.stroke();

  ctx.fillStyle="#d8f5df";
  ctx.font="bold 13px sans-serif";

  ctx.fillText(
    "EXIT",
    exit.x-2,
    exit.y+42
  );

  if(exitChannelSeconds>0){
    const ratio=Math.min(1,exitChannelSeconds/3);
    ctx.fillStyle="rgba(0,0,0,.55)";
    ctx.fillRect(exit.x-3,exit.y+exit.h+10,exit.w+6,8);
    ctx.fillStyle="#8ee8b6";
    ctx.fillRect(exit.x-3,exit.y+exit.h+10,(exit.w+6)*ratio,8);
    ctx.fillStyle="#d8f5df";
    ctx.font="bold 12px sans-serif";
    ctx.fillText(
      "脱出まで "+Math.max(1,Math.ceil(3-exitChannelSeconds))+"秒",
      exit.x-14,
      exit.y+exit.h+34
    );
  }
  }

  if(player.itemChannel){
    const channel=player.itemChannel;
    const ratio=Math.max(0,Math.min(1,1-channel.seconds/Math.max(.01,channel.total)));
    ctx.fillStyle="rgba(0,0,0,.55)";
    ctx.fillRect(player.x-24,player.y-38,48,7);
    ctx.fillStyle="#ffd97a";
    ctx.fillRect(player.x-24,player.y-38,48*ratio,7);
    ctx.fillStyle="#fff3d6";
    ctx.font="bold 11px sans-serif";
    ctx.fillText(channel.item.name+"を使用中",player.x-24,player.y-44);
  }

  ctx.restore();

  for(const container of containers){
    if(!pointInView(container.x,container.y,40))continue;

    const building=world.buildings.find(
      b=>b.id===container.buildingId
    );

    if(
      building &&
      player.inside!==building
    ){
      continue;
    }

    drawContainerSprite(container);
  }

  for(const item of items){
    if(item.taken)continue;
    if(!pointInView(item.x,item.y,40))continue;

    const building=world.buildings.find(
      b=>b.id===item.buildingId
    );

    if(
      building &&
      player.inside!==building
    ){
      continue;
    }

    drawItemSprite(item);

    ctx.fillStyle="#f1eee5";
    ctx.font="10px sans-serif";
    ctx.fillText(
      itemLabel(item),
      item.x-24,
      item.y-15
    );
  }

  for(const enemy of enemies){
    if(!pointInView(enemy.x,enemy.y,300))continue;

    if(!enemy.dead && !playerCanSeeEnemy(enemy)){
      continue;
    }

    if(!enemy.dead){
      drawVisionCone(
        enemy,
        enemyVisionRange(enemy),
        ENEMY_VISION_ANGLE,
        "169,68,68",
        .055
      );
    }

    drawEnemySprite(enemy);

    if(enemy.dead)continue;

    // HPバーは無傷の敵には出さない。ダメージを受けてから表示する（2026-11-22）。
    if(enemy.hp<enemy.maxHp){
      const barW=enemy.boss?72:32;
      ctx.fillStyle="rgba(20,22,24,.82)";
      ctx.beginPath();
      ctx.roundRect(
        enemy.x-barW/2,
        enemy.y-27,
        barW,
        5,
        2
      );
      ctx.fill();

      ctx.fillStyle=enemy.alerted
        ? "#e5a14c"
        : "#61c46d";

      ctx.beginPath();
      ctx.roundRect(
        enemy.x-barW/2+1,
        enemy.y-26,
        (barW-2)*Math.max(
          0,
          enemy.hp/enemy.maxHp
        ),
        3,
        1
      );
      ctx.fill();
    }

    if(Number(enemy.burnTimer||0)>0){
      ctx.fillStyle="#f07645";
      ctx.beginPath();
      ctx.arc(enemy.x+21,enemy.y-24,3,0,Math.PI*2);
      ctx.fill();
    }

    if(Number(enemy.freezeTimer||0)>0){
      ctx.fillStyle="#63d8fa";
      ctx.beginPath();
      ctx.arc(enemy.x+21,enemy.y-15,3,0,Math.PI*2);
      ctx.fill();
    }

    if(Number(enemy.poisonTimer||0)>0){
      ctx.fillStyle="#8ee63a";
      ctx.beginPath();
      ctx.arc(enemy.x+21,enemy.y-6,3,0,Math.PI*2);
      ctx.fill();
    }
    if(Number(enemy.wetTimer||0)>0){
      ctx.fillStyle="#2e6fd8";
      ctx.beginPath();
      ctx.arc(enemy.x+21,enemy.y+3,3,0,Math.PI*2);
      ctx.fill();
    }

    if(Number(enemy.oiledTimer||0)>0){
      ctx.fillStyle="#8a6d2f";
      ctx.beginPath();
      ctx.arc(enemy.x+21,enemy.y+12,3,0,Math.PI*2);
      ctx.fill();
    }

    // 貫通弾の予告線（細い赤線）。
    if(enemy.pierceState==="telegraph"){
      ctx.strokeStyle="rgba(255,70,50,.75)";
      ctx.lineWidth=1.5;
      ctx.beginPath();
      ctx.moveTo(enemy.x,enemy.y);
      ctx.lineTo(
        enemy.x+Math.cos(enemy.pierceAngle)*560,
        enemy.y+Math.sin(enemy.pierceAngle)*560
      );
      ctx.stroke();
    }

    // 属性転換の耐性表示（属性色の点）。
    if(Number(enemy.resistTimer||0)>0&&enemy.resistElement){
      ctx.fillStyle=
        enemy.resistElement==="fire"?"#ff8a4c":
        enemy.resistElement==="ice"?"#8fd8ff":"#ffe66b";
      ctx.beginPath();
      ctx.arc(enemy.x-21,enemy.y-15,4,0,Math.PI*2);
      ctx.fill();
    }

    if(enemy.elite){
      ctx.fillStyle="#e5484d";
      ctx.save();
      ctx.translate(enemy.x-21,enemy.y-24);
      ctx.rotate(Math.PI/4);
      ctx.fillRect(-3.5,-3.5,7,7);
      ctx.restore();
    }

    // 装備マーカー（左側の列）: 武器持ちは菱形（銃=橙・杖=紫・近接=白）、
    // 防具の合計軽減が大きい敵は四角の枠。エリート印と同じ流儀の最小表示。
    if(enemy.gear?.weapon){
      const gearWeapon=enemy.gear.weapon;
      ctx.fillStyle=
        gearWeapon.kind==="firearm"
          ? "#ffb46e"
          : gearWeapon.magicStaff
            ? "#b16be8"
            : "#f1eee5";
      ctx.save();
      ctx.translate(enemy.x-21,enemy.y-15);
      ctx.rotate(Math.PI/4);
      ctx.fillRect(-2.5,-2.5,5,5);
      ctx.restore();
    }

    if(enemyGearReduction(enemy)>=4){
      ctx.strokeStyle="#9fb7c9";
      ctx.lineWidth=1.5;
      ctx.strokeRect(enemy.x-23.5,enemy.y-8.5,5,5);
    }


    if(enemy.boss&&enemy.bossState&&enemy.bossState!=="chase"&&enemy.bossState!=="recover"){
      const fa=Math.atan2(enemy.facingY||0,enemy.facingX||1);
      ctx.save();
      if(window.EFRSpecTables.WINDUP_PHASE_SET.has(enemy.bossState)){
        ctx.fillStyle="rgba(229,72,77,.20)";
        ctx.beginPath();
        ctx.moveTo(enemy.x,enemy.y);
        ctx.arc(enemy.x,enemy.y,96,fa-1.2,fa+1.2);
        ctx.closePath();
        ctx.fill();
      }else if(enemy.bossState==="slamWindup"){
        ctx.fillStyle="rgba(229,72,77,.14)";
        ctx.strokeStyle="rgba(229,72,77,.75)";
        ctx.lineWidth=2;
        ctx.beginPath();
        ctx.arc(enemy.x,enemy.y,104,0,Math.PI*2);
        ctx.fill();
        ctx.stroke();
      }else if(enemy.bossState==="chargeWindup"){
        ctx.fillStyle="rgba(229,72,77,.16)";
        ctx.translate(enemy.x,enemy.y);
        ctx.rotate(fa);
        ctx.fillRect(0,-26,380,52);
      }
      ctx.restore();
    }

    const detection=Number(enemy.detection||0);

    if(detection>.02 && detection<1){
      ctx.fillStyle="rgba(20,22,24,.82)";
      ctx.beginPath();
      ctx.roundRect(
        enemy.x-16,
        enemy.y-35,
        32,
        4,
        2
      );
      ctx.fill();

      ctx.fillStyle="#ffd24a";
      ctx.beginPath();
      ctx.roundRect(
        enemy.x-15,
        enemy.y-34,
        30*detection,
        2,
        1
      );
      ctx.fill();
    }
  }

  window.EFRMagic?.drawProjectiles?.();

  drawBossFx();


  window.EFRPet?.draw?.();
  window.EFRCompanionMiki?.draw?.();

  drawPlayerSprite();
  drawBushConcealment();

  drawMeleeFx();

  window.EFRHooks?.draw?.();

  // 暗転は照準より先。照準線・レティクル・ゲージを暗転の下に
  // 置くと、重なった部分で黒い線のように見えた (2026-12-18)。
  drawFovDarkness();

  /*
   * EFR combat presentation:
   * プレイヤーの現在の照準方向をゲーム画面上でも明確にする。
   * 操作入力や攻撃判定そのものには介入しない。
   */
  {
    /* 照準距離（ダッコフ参考で少し長め）: 76→108。expansion側の
       チャージリング中心も同じ108に揃えること。 */
    const aimX = player.x + player.facingX * 108;
    const aimY = player.y + player.facingY * 108;
    const pulse =
      .5 +
      .5 * Math.sin(performance.now() * .006);

    ctx.save();

    ctx.strokeStyle =
      `rgba(220,235,255,${.16+.08*pulse})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7,6]);

    ctx.beginPath();
    ctx.moveTo(
      player.x + player.facingX * 22,
      player.y + player.facingY * 22
    );
    ctx.lineTo(aimX,aimY);
    ctx.stroke();

    ctx.setLineDash([]);

    /* グローは太い半透明ストロークの下敷きで近似する（shadowBlur不使用）。 */
    ctx.strokeStyle =
      `rgba(216,230,255,${.10+.04*pulse})`;
    ctx.lineWidth = 5;

    ctx.beginPath();
    ctx.arc(
      aimX,
      aimY,
      8 + 2*pulse,
      0,
      Math.PI*2
    );
    ctx.stroke();

    ctx.strokeStyle =
      `rgba(235,242,255,${.56+.22*pulse})`;
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.arc(
      aimX,
      aimY,
      8 + 2*pulse,
      0,
      Math.PI*2
    );
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(aimX-13,aimY);
    ctx.lineTo(aimX-5,aimY);
    ctx.moveTo(aimX+5,aimY);
    ctx.lineTo(aimX+13,aimY);
    ctx.moveTo(aimX,aimY-13);
    ctx.lineTo(aimX,aimY-5);
    ctx.moveTo(aimX,aimY+5);
    ctx.lineTo(aimX,aimY+13);
    ctx.stroke();

    ctx.fillStyle =
      `rgba(235,242,255,${.35+.18*pulse})`;

    ctx.beginPath();
    ctx.arc(
      aimX,
      aimY,
      2.2,
      0,
      Math.PI*2
    );
    ctx.fill();

    /* 円形チャージゲージ（ダッコフ参考）: リロードと魔法詠唱の
       進捗を照準点の周りの弧で出す。視線をHUDへ移さずに済む。
       リロード=黄、詠唱=紫。武器チャージ（弓/スナイパー）は
       expansion側の収束リングが同じ照準点に出る。 */
    const gaugeRatio =
      window.EFRCombat?.reloadRatio?.() ??
      window.EFRMagic?.castRatio?.() ??
      null;
    if(gaugeRatio!==null){
      const ratio=Math.max(0,Math.min(1,gaugeRatio));
      const reloading=
        window.EFRCombat?.reloadRatio?.()!==null &&
        window.EFRCombat?.reloadRatio?.()!==undefined;
      const ringR=16;
      ctx.lineCap="round";
      ctx.strokeStyle="rgba(10,14,20,.55)";
      ctx.lineWidth=5;
      ctx.beginPath();
      ctx.arc(aimX,aimY,ringR,0,Math.PI*2);
      ctx.stroke();
      ctx.strokeStyle=reloading
        ? "rgba(255,210,74,.95)"
        : "rgba(196,140,255,.95)";
      ctx.lineWidth=3.5;
      ctx.beginPath();
      ctx.arc(
        aimX,aimY,ringR,
        -Math.PI/2,
        -Math.PI/2+Math.PI*2*ratio
      );
      ctx.stroke();
      ctx.lineCap="butt";
    }

    ctx.restore();
  }

  ctx.restore();

  ctx.save();

  /* ビネットのグラデーションはサイズが変わった時だけ作り直す（軽量化）。 */
  if(vignetteCache.w!==W || vignetteCache.h!==H){
    const gradient=ctx.createRadialGradient(
      W*.5,
      H*.48,
      Math.min(W,H)*.20,
      W*.5,
      H*.48,
      Math.max(W,H)*.72
    );

    gradient.addColorStop(0,"rgba(0,0,0,0)");
    gradient.addColorStop(.72,"rgba(0,0,0,.04)");
    gradient.addColorStop(1,"rgba(0,0,0,.28)");

    vignetteCache={w:W,h:H,gradient};
  }

  ctx.fillStyle=vignetteCache.gradient;
  ctx.fillRect(0,0,W,H);

  /*
   * 低HP時だけ画面端に弱い警告演出を重ねる。
   * UIのHP表示を置き換えず、視認性だけ補助する。
   */
  if(player.hp < 35){
    const danger =
      Math.max(0,1-player.hp/35);

    const dangerPulse =
      .5 +
      .5*Math.sin(performance.now()*.008);

    const warning =
      ctx.createRadialGradient(
        W*.5,
        H*.5,
        Math.min(W,H)*.22,
        W*.5,
        H*.5,
        Math.max(W,H)*.72
      );

    warning.addColorStop(
      0,
      "rgba(150,30,30,0)"
    );

    warning.addColorStop(
      1,
      `rgba(190,35,35,${.08+.10*danger+.04*dangerPulse})`
    );

    ctx.fillStyle=warning;
    ctx.fillRect(0,0,W,H);
  }

  // 痛み: 画面端がわずかに脈打つ（被弾方向と同系統の控えめな表現）。
  if(Number(player.painTimer||0)>0){
    const painPulse=
      .5+.5*Math.sin(performance.now()*.006);
    const painGlow=ctx.createRadialGradient(
      W*.5,H*.5,Math.min(W,H)*.30,
      W*.5,H*.5,Math.max(W,H)*.72
    );
    painGlow.addColorStop(0,"rgba(160,60,140,0)");
    painGlow.addColorStop(
      1,
      `rgba(160,60,140,${.05+.05*painPulse})`
    );
    ctx.fillStyle=painGlow;
    ctx.fillRect(0,0,W,H);
  }

  // 息切れ: 痛みと同系統の画面端の脈動、色だけ青灰に変える。
  // 呼吸に合わせて痛みよりゆっくり脈打つ。
  if(player.breathless){
    const breathPulse=
      .5+.5*Math.sin(performance.now()*.0045);
    const breathGlow=ctx.createRadialGradient(
      W*.5,H*.5,Math.min(W,H)*.30,
      W*.5,H*.5,Math.max(W,H)*.72
    );
    breathGlow.addColorStop(0,"rgba(90,150,190,0)");
    breathGlow.addColorStop(
      1,
      `rgba(90,150,190,${.04+.04*breathPulse})`
    );
    ctx.fillStyle=breathGlow;
    ctx.fillRect(0,0,W,H);
  }

  ctx.restore();

  const hpNow=Math.max(0,Math.round(player.hp));
  setHudText(hpEl,String(hpNow));
  updateRaidHudSeverity(
    hpEl,
    player.maxHp>0 ? Math.max(0,player.hp)/player.maxHp : 0,
    0.35,
    0.20
  );
  if(foodValueEl){
    const foodNow=Number(player.food);
    setHudText(foodValueEl,String(Math.round(foodNow))+"%");
    updateRaidHudSeverity(foodValueEl,foodNow/SURVIVAL_MAX,0.25,0.10);
  }
  if(waterValueEl){
    const waterNow=Number(player.water);
    setHudText(waterValueEl,String(Math.round(waterNow))+"%");
    updateRaidHudSeverity(waterValueEl,waterNow/SURVIVAL_MAX,0.25,0.10);
  }

  // 常駐バイタル：バー・重量・デバフ（パネル側ステータスと同じ state を読む）
  setVitalBarFill(
    hpBarFillEl,
    player.maxHp>0 ? Math.max(0,player.hp)/player.maxHp : 0
  );
  setVitalBarFill(foodBarFillEl,Number(player.food)/SURVIVAL_MAX);
  setVitalBarFill(waterBarFillEl,Number(player.water)/SURVIVAL_MAX);
  if(weightValueEl){
    const weightNow=carriedWeight();
    const capacityNow=backpackWeightCapacity();
    setHudText(
      weightValueEl,
      weightNow.toFixed(1)+"/"+
        (capacityNow>0?String(Math.round(capacityNow)):"—")
    );
    if(capacityNow>0){
      updateRaidHudSeverity(
        weightValueEl,
        1-weightNow/capacityNow,
        .15,
        -.000001
      );
    }
  }
  updateHudDebuffs();
  updateHudMissions();
  updateQuickUseHud();

  /* 武器は1枠表示：今使っている武器の名前とスロット番号を出し、
     data-weapon-slot には「次に切り替わる方」の番号を入れる
     （タップで toggleWeaponSlot がその番号へ切り替える）。 */
  const activeWeaponHud=
    activeWeaponSlot===1
      ? save.equipment.weapon1
      : save.equipment.weapon2;

  /* 二刀流ペア時は両手の武器名を出し、ラベルで主手・副手を示す。 */
  const pairHud=dualWieldState();

  setHudText(
    weaponEl,
    pairHud
      ? (pairHud.mainItem?.name || "素手")+
        "＋"+
        (pairHud.offItem?.name || "")
      : activeWeaponHud?.kind==="pet"
        ? "ペット"
        : activeWeaponHud?.name || "素手"
  );

  if(weaponSlotLabelEl){
    setHudText(
      weaponSlotLabelEl,
      pairHud
        ? "主"+pairHud.mainSlot+" 副"+pairHud.offSlot
        : "武器"+activeWeaponSlot
    );
  }

  if(weaponSlotCellEl){
    const nextSlot=String(activeWeaponSlot===1 ? 2 : 1);
    if(weaponSlotCellEl.dataset.weaponSlot!==nextSlot){
      weaponSlotCellEl.dataset.weaponSlot=nextSlot;
    }
  }

  updateDurabilityWarnings();

  const darkness=raidDarkness();
  if(darkness>0){
    drawNightOverlay(darkness);
    drawNightDoorMarkers(darkness);
  }

  /* 被弾方向はフィードバックなので夜の暗転より後に描く（夜でも見える）。 */
  drawPlayerHitDirection();

  /* 基準変換を戻し、draw() の外の描画へ解像度スケールを漏らさない。 */
  ctx.setTransform(1,0,0,1,0,0);
}

// 被弾方向インジケータ：プレイヤー中心の赤い弧＋発生源側の画面端フラッシュ。
// 低HPビネットとは別物で、短時間だけ方向を持って光って消える。
function drawPlayerHitDirection(){
  const remain=playerHitDir.until-performance.now();
  if(remain<=0)return;
  const total=480;
  const fadeIn=Math.min(1,(total-remain)/50);
  const fadeOut=Math.min(1,remain/300);
  const alpha=fadeIn*fadeOut*(.45+.55*playerHitDir.strength);
  if(alpha<=0)return;

  const px=(player.x-camera.x-CAMERA_VIEW_W/2)*CAMERA_ZOOM+W/2;
  const py=(player.y-camera.y-CAMERA_VIEW_H/2)*CAMERA_ZOOM+H/2;
  const angle=playerHitDir.angle;

  ctx.save();

  // 発生源側の画面端フラッシュ（中心からその方向の端へ向けて薄く）
  ctx.translate(W/2,H/2);
  ctx.rotate(angle);
  const edgeStart=Math.min(W,H)*.30;
  const edgeEnd=Math.max(W,H)*.66;
  const grad=ctx.createLinearGradient(edgeStart,0,edgeEnd,0);
  grad.addColorStop(0,"rgba(255,45,30,0)");
  grad.addColorStop(1,`rgba(255,45,30,${(alpha*.30).toFixed(3)})`);
  ctx.fillStyle=grad;
  ctx.fillRect(edgeStart,-H,edgeEnd-edgeStart,H*2);
  ctx.restore();

  // プレイヤー中心の弧（発生源方向 ±0.65rad）
  ctx.save();
  ctx.lineCap="round";
  ctx.beginPath();
  ctx.arc(px,py,36,angle-.65,angle+.65);
  ctx.strokeStyle=`rgba(255,45,30,${(alpha*.20).toFixed(3)})`;
  ctx.lineWidth=13;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px,py,36,angle-.65,angle+.65);
  ctx.strokeStyle=`rgba(255,70,50,${(alpha*.75).toFixed(3)})`;
  ctx.lineWidth=5;
  ctx.stroke();
  ctx.restore();
}

function drawNightOverlay(darkness){
  const mods=weatherMods();
  let alpha=.55*darkness;
  if(playerHasNightVision())alpha*=.3;
  else if(player.petNightAdapted)alpha*=.55;
  alpha=Math.max(alpha,mods.alpha);
  if(alpha<=0)return;

  const px=(player.x-camera.x-CAMERA_VIEW_W/2)*CAMERA_ZOOM+W/2;
  const py=(player.y-camera.y-CAMERA_VIEW_H/2)*CAMERA_ZOOM+H/2;
  const radius=(playerHasHeadlamp()
    ? 240
    : playerHasLantern()
      ? 190
      : player.petNightAdapted
        ? 170
        : 95)*mods.sight;

  // 1回のグラデーション塗りで暗転する（オフスクリーン合成を避ける）。
  const gradient=ctx.createRadialGradient(
    px,py,radius*.35,
    px,py,radius
  );
  const dark="rgba(9,11,38,"+alpha.toFixed(3)+")";
  gradient.addColorStop(0,"rgba(9,11,38,0)");
  gradient.addColorStop(1,dark);
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,W,H);
}

// 夜間は建物の扉だけ暗転の上から描き直し、外からでも入口の位置が
// 分かるようにする。見せるのは扉の矩形だけで、室内や中身は明かさない。
// 昼間（darkness=0）からは呼ばれないので昼の描画は不変。
function drawNightDoorMarkers(darkness){
  if(!world||!Array.isArray(world.buildings))return;

  const mods=weatherMods();
  const sight=(playerHasHeadlamp()
    ? 240
    : playerHasLantern()
      ? 190
      : player.petNightAdapted
        ? 170
        : 95)*mods.sight;
  // efr_map_art.js の扉スプライトと同じ寸法（1ドット=4/3ワールド単位）。
  const DOT=4/3;

  for(const building of world.buildings){
    if(player.inside===building)continue;

    const door=building.door;
    if(!door||!door.w||!door.h)continue;

    // 扉スプライトの矩形に合わせる（当たり判定矩形は扉板より
    // 横に広く・下にはみ出すため、そのまま塗ると位置がずれて見える）。
    const bottomDoor=door.w>=door.h;
    const rect=bottomDoor
      ? {
          x:door.x+door.w/2-14*DOT,
          y:building.y+building.h-24*DOT,
          w:28*DOT,
          h:32*DOT
        }
      : {
          x:building.x+building.w-3*DOT,
          y:door.y+door.h/2-18*DOT,
          w:16*DOT,
          h:36*DOT
        };

    // drawNightOverlay と同じワールド→画面変換。
    const sx=(rect.x-camera.x-CAMERA_VIEW_W/2)*CAMERA_ZOOM+W/2;
    const sy=(rect.y-camera.y-CAMERA_VIEW_H/2)*CAMERA_ZOOM+H/2;
    const sw=rect.w*CAMERA_ZOOM;
    const sh=rect.h*CAMERA_ZOOM;
    if(sx+sw<0||sy+sh<0||sx>W||sy>H)continue;

    // 光の届く範囲でははっきり、離れるほど薄くなり、視界の
    // 1.8倍を超えたら消える（遠くの扉まで黄色く残さない）。
    const dist=Math.hypot(
      door.x+door.w/2-player.x,
      door.y+door.h/2-player.y
    );
    const fade=1-Math.max(0,dist-sight)/(sight*1.8);
    if(fade<=0)continue;

    ctx.save();
    ctx.globalAlpha=fade*(.25+.55*darkness);

    // 扉の周りのほのかな光と縁取りだけ。扉板そのものは
    // 昼のスプライトが暗転の下にあるので、ベタ塗りで潰さない。
    ctx.fillStyle="rgba(255,196,96,.16)";
    ctx.beginPath();
    ctx.roundRect(sx-3,sy-3,sw+6,sh+6,8);
    ctx.fill();

    ctx.strokeStyle=building.locked
      ? "rgba(200,141,120,.9)"
      : "rgba(255,239,190,.8)";
    ctx.lineWidth=1.5;
    ctx.beginPath();
    ctx.roundRect(sx,sy,sw,sh,5);
    ctx.stroke();

    if(building.locked){
      const lockX=sx+sw*.5;
      const lockY=sy+sh*.35;

      ctx.strokeStyle="#f4d7a0";
      ctx.lineWidth=1.5;
      ctx.strokeRect(
        lockX-4*CAMERA_ZOOM,
        lockY-2*CAMERA_ZOOM,
        8*CAMERA_ZOOM,
        7*CAMERA_ZOOM
      );

      ctx.beginPath();
      ctx.arc(
        lockX,
        lockY-2*CAMERA_ZOOM,
        3.5*CAMERA_ZOOM,
        Math.PI,
        Math.PI*2
      );
      ctx.stroke();

      ctx.fillStyle="#f4d7a0";
      ctx.beginPath();
      ctx.arc(
        lockX,
        lockY+1*CAMERA_ZOOM,
        1.2*CAMERA_ZOOM,
        0,
        Math.PI*2
      );
      ctx.fill();
    }

    ctx.restore();
  }
}

function recoverRaidStall(){
  if(!running)return false;

  player.x=RAID_START_POSITION.x;
  player.y=RAID_START_POSITION.y;
  player.inside=null;
  player.casting=false;

  resetStick();

  window.EFRCombat?.attackReleaseAll?.();
  efrFire.active=false;
  efrFire.pointerId=null;
  efrFire.suppressClick=false;
  resetEFRLook();

  attackTimer=0;
  attackFlash=0;
  resetPairState();
  interactionTarget=null;
  interactBtn.classList.add("hidden");
  hideLootPanel();

  lastTime=performance.now();
  updateCamera();
  updateInteraction();
  window.EFRErrorHandler?.beat?.();

  logMessage("スタックを解除しました。初期位置へ戻りました。");

  return true;
}

// FPS overlay (?fps=1): raw frame-time readout for on-device
// profiling (Kiria reported stutter on his S25, 2026-11-26; the VM
// measurement was inseparable from VM overload, so the real numbers
// must come from the device itself). Zero cost unless the flag is on.
let FPS_DEBUG=false;
try{ FPS_DEBUG=localStorage.getItem("efrFps")==="1"||new URLSearchParams(location.search).has("fps"); }catch(e){}
// Small always-available chip (top-right): tap toggles the readout.
// No URL editing needed; the choice persists in localStorage.
function ensureFpsChip(){
  if(document.getElementById("fpsChip")||!document.body)return;
  const chip=document.createElement("button");
  chip.id="fpsChip";
  chip.textContent="FPS";
  chip.style.cssText="position:fixed;top:6px;right:6px;z-index:2999;background:rgba(0,0,0,.45);color:#cfe8d2;font:11px monospace;padding:5px 9px;border:1px solid rgba(255,255,255,.25);border-radius:6px;";
  chip.addEventListener("click",()=>{
    FPS_DEBUG=!FPS_DEBUG;
    try{ localStorage.setItem("efrFps",FPS_DEBUG?"1":"0"); }catch(e){}
    const el=document.getElementById("fpsOverlay");
    if(el)el.style.display=FPS_DEBUG?"block":"none";
    fpsAcc=0; fpsN=0; fpsWorst=0; fpsLast=0;
  });
  document.body.appendChild(chip);
}
if(document.body)ensureFpsChip();
else addEventListener("DOMContentLoaded",ensureFpsChip);
let fpsLast=0,fpsAcc=0,fpsN=0,fpsWorst=0,fpsShown=0;
function fpsTick(time){
  if(!FPS_DEBUG)return;
  if(fpsLast){
    const d=time-fpsLast;
    fpsAcc+=d;
    fpsN++;
    if(d>fpsWorst)fpsWorst=d;
  }
  fpsLast=time;
  if(time-fpsShown>=500){
    fpsShown=time;
    let el=document.getElementById("fpsOverlay");
    if(!el){
      el=document.createElement("div");
      el.id="fpsOverlay";
      el.style.cssText="position:fixed;top:40px;right:6px;z-index:3000;background:rgba(0,0,0,.72);color:#7dff8a;font:12px/1.5 monospace;padding:4px 8px;border-radius:6px;pointer-events:none;white-space:pre;";
      document.body.appendChild(el);
    }
    if(fpsN){
      el.textContent="FPS "+(1000/(fpsAcc/fpsN)).toFixed(0)+" / worst "+fpsWorst.toFixed(0)+"ms";
      fpsAcc=0;
      fpsN=0;
      fpsWorst=0;
    }
  }
}

// Detailed play log: while the FPS readout is on, record one entry
// per second (frame stats + raid context) to localStorage
// "efrDetailLog" (capped at 3600 entries = 1 hour). The hub's
// save-management panel exports it as its own file (efr-log-*.json),
// separate from the save export, so Kiria can hand Muse the raw
// on-device timeline (readable via the phone's Downloads folder).
let dlogWin=null;
function dlogFlush(){
  if(!dlogWin||dlogWin.n<5){ dlogWin=null; return; }
  try{
    const inRaid=(typeof save!=="undefined"&&save&&save.raidActive===true);
    let foes=null,hp=null,px=null,py=null;
    if(inRaid){
      try{ foes=enemies.filter(e=>!e.dead).length; }catch(e){}
      try{ hp=Math.round(player.hp); px=Math.round(player.x); py=Math.round(player.y); }catch(e){}
    }
    const rec={
      at:new Date().toISOString(),
      raid:inRaid,
      fps:Math.round(10000/(dlogWin.ms/dlogWin.n))/10,
      worstMs:Math.round(dlogWin.worst),
      hitch:dlogWin.hitch,
      foes,hp,x:px,y:py
    };
    const arr=JSON.parse(localStorage.getItem("efrDetailLog")||"[]");
    if(Array.isArray(arr)){ arr.push(rec); while(arr.length>3600)arr.shift(); localStorage.setItem("efrDetailLog",JSON.stringify(arr)); }
  }catch(e){}
  dlogWin=null;
}
function dlogTick(time){
  if(!FPS_DEBUG){ if(dlogWin)dlogFlush(); return; }
  if(fpsLast){
    if(!dlogWin)dlogWin={ms:0,n:0,worst:0,hitch:0};
    const d=time-fpsLast;
    if(d>0&&d<5000){
      dlogWin.ms+=d;
      dlogWin.n++;
      if(d>dlogWin.worst)dlogWin.worst=d;
      if(d>50)dlogWin.hitch++;
    }
    if(dlogWin.ms>=1000)dlogFlush();
  }
}

// 実画面常時プレイ (2026-12-24きりあ指示): 更新はタイマー駆動の
// 通常速度のまま、描画だけfps上限で間引く。hiddenページでも
// canvasは実際に描かれる。間隔でゲームを遅くはしない。
let lastDrawAt=0;
function drawThrottled(time){
  const iv=window.__EFR_DRAW_INTERVAL_MS||0;
  if(iv&&time-lastDrawAt<iv)return;
  lastDrawAt=time;
  draw();
}
let loopFrameErrorCount=0;
let loopFrameErrorReported=false;

// 軽量常時プレイでは2ページ同時でも両方更新する。hiddenページは
// rAFが止まるため、軽量モードだけタイマー駆動に切り替える
// (2026-12-24実測: みきのページがhiddenでrAF 0、探索3306tick
// 進んでも位置が1pxも動かなかった)。通常プレイは従来どおりrAF。
function scheduleLoop(){
  if(window.__EFR_LIGHT_NO_DRAW||window.__EFR_TIMER_LOOP){
    setTimeout(()=>loop(performance.now()),33);
  }else{
    requestAnimationFrame(loop);
  }
}

function loop(time){
  if(!running)return;

  // 次フレームを最初に予約する。このフレームの更新・描画で例外が
  // 出ても連鎖が切れないため、1回の描画エラーでゲームが
  // 永久に固まることがない（半径負の arc 例外で実際に起きた）。
  scheduleLoop();

  try{
    dlogTick(time);
    fpsTick(time);

    window.EFRErrorHandler?.setContext?.({
      phase:"探索ゲームループ",
      file:"game.js",
      operation:"loop"
    });
    window.EFRErrorHandler?.beat?.();

    /* dt は [0, .033] にクランプする。rAF の time と performance.now()
       の原点ずれで負値になると、全クールダウンが逆に伸びてしまう
       （ヘッドレス環境で実際に発生し、二刀流の手別クールダウンでも
       再現したため下限を追加）。 */
    const dt=Math.max(
      0,
      Math.min(
        .033,
        (time-lastTime)/1000 || 0
      )
    );

    lastTime=time;

    if(hitStopSeconds>0){
      hitStopSeconds-=dt;
      // 軽量常時プレイ: 描画だけ止め、更新・時計は通常速度。
      if(!window.__EFR_LIGHT_NO_DRAW)drawThrottled(time);
      return;
    }

    hitStopClockSeconds+=dt;
    update(dt);
    if(!window.__EFR_LIGHT_NO_DRAW)drawThrottled(time);

    if(save.raidActive){
      raidElapsed+=dt;
      // 統一時計も探索中同じ速さで進める（1秒分まとめて反映）。
      raidClockAccum+=dt;
      if(raidClockAccum>=1){
        const rate=window.EFRGarden?.gameSecondsPerRealSecond||48;
        window.EFRGarden?.advanceTime?.(raidClockAccum*rate/3600);
        raidClockAccum=0;
      }

      if(raidElapsed>=RAID_LIMIT_SECONDS){
        if(!raidOvertimeAnnounced){
          raidOvertimeAnnounced=true;
          logMessage("30分を超過：体力が徐々に削られます");
        }
        raidOvertimeTimer+=dt;
        while(raidOvertimeTimer>=RAID_OVERTIME_TICK_SECONDS){
          raidOvertimeTimer-=RAID_OVERTIME_TICK_SECONDS;
          player.hp-=(player.maxHp||100)*RAID_OVERTIME_DAMAGE_RATE;
        }
      }

      const litLantern=player.loot.find(
        entry=>entry?.lantern===true&&entry.lit===true
      );
      if(litLantern){
        litLantern.lightSeconds=Math.max(
          0,
          (Number(litLantern.lightSeconds)||0)-dt
        );
        if(litLantern.lightSeconds<=0){
          const lanternIndex=player.loot.indexOf(litLantern);
          if(lanternIndex>=0)player.loot.splice(lanternIndex,1);
          logMessage("ランタンの灯が尽きた");
          renderInventory();
          persist();
        }
      }
      const overweightNow=
        carriedWeight()>backpackWeightCapacity()+0.0001;

      if(overweightNow!==raidOverweight){
        raidOverweight=overweightNow;
        logMessage(
          overweightNow
            ? "重量超過：移動速度が低下しています"
            : "重量超過が解消しました"
        );
      }

      const phase=raidPhaseInfo();
      if(phase.key!==raidPhaseKey){
        raidPhaseKey=phase.key;
        if(phase.key==="dusk")logMessage("日が暮れてきた");
        else if(phase.key==="night")logMessage("夜になった");
        else if(phase.key==="day")logMessage("夜が明けた");
      }
      updateRaidClockHud();

      raidSnapshotTimer+=dt;
      if(raidSnapshotTimer>=5){
        raidSnapshotTimer=0;
        captureRaidSnapshot();
      }
    }
  }catch(err){
    // フレーム例外はここで吸収する。次フレームは予約済みなので
    // ループは生き続ける。報告は初回だけモーダル、ログは間引く。
    loopFrameErrorCount++;
    if(!loopFrameErrorReported){
      loopFrameErrorReported=true;
      try{
        window.EFRErrorHandler?.report?.(err,{
          phase:"探索ゲームループ",
          file:"game.js",
          operation:"loop"
        });
      }catch(_){
        // 報告処理自体の失敗でループを止めない。
      }
    }
    if(loopFrameErrorCount<=3||loopFrameErrorCount%600===0){
      console.error(
        "[EFR loop] frame error #"+loopFrameErrorCount+
        " (loop kept alive):",
        err
      );
    }
  }
}

function stopTrainingRuntime(){
  running=false;
  window.EFRCombat?.cancelReload?.();
  window.EFRPet?.resetWildEncounter?.();
  attackTimer=0;
  attackFlash=0;
  player.casting=false;
  enemies=[];
  items=[];
  containers=[];
  openContainer=null;
  openLoot=[];
  interactionTarget=null;

  raidPanel.classList.add("hidden");
  resultPanel.classList.add("hidden");
  basePanel.classList.remove("hidden");
  statusEl.textContent="拠点";

  renderBase();
  window.EFRHub?.render?.();
  window.EFRLoadout?.render?.();
  renderInventory();
}

function start(resume){
  if(!window.__efrStartDeferred){
    window.__efrStartDeferred=true;
    basePanel.classList.add("hidden");
    resultPanel.classList.add("hidden");
    raidPanel.classList.remove("hidden");
    statusEl.textContent="読み込み中";
    setTimeout(()=>start(resume),30);
    return;
  }
  window.__efrStartDeferred=false;

  window.EFRCombat?.cancelReload?.();

  window.EFRErrorHandler?.setContext?.({
    phase:"探索開始",
    file:"game.js",
    operation:"start"
  });

  basePanel.classList.add("hidden");
  resultPanel.classList.add("hidden");
  raidPanel.classList.remove("hidden");

  // 探索開始時にCanvasを表示ボックスに合わせる。ワールド生成は
  // 960×540基準の固定寸法のため、リサイズしてもマップは変わらない。
  resizeCanvasToWrap();

  statusEl.textContent="探索中";

  refreshBackpackCapacity();
  generateRaid(resume||null);

  running=true;
  // ここから先は探索中。持込品の控えは捨て、途中で閉じたらロスト扱いにする。
  save.raidActive=true;
  save.stagedLoot=[];
  persist();
  window.EFRGarden?.beginExpedition?.();
  window.EFRCombat?.resetAimSpread?.();
  if(resume){
    // ミッションの進行は running が立ってからでないと復元できない。
    window.EFRMissions?.restoreRaidState?.(resume.missions);
    window.EFREvents?.restoreRaidState?.(resume.events);
    logMessage("探索を再開しました");
  }
  raidSnapshotTimer=0;
  if(resume&&Number.isFinite(Number(resume.clockHours))){
    window.EFRGarden?.setClockHours?.(Number(resume.clockHours));
  }
  exitChannelSeconds=0;
  exitAmbushRolled=false;
  raidOverweight=false;
  raidElapsed=resume?Math.max(0,Number(resume.raidElapsed)||0):0;
  raidClockAccum=0;
  raidOvertimeTimer=0;
  raidOvertimeAnnounced=raidElapsed>=RAID_LIMIT_SECONDS;
  raidPhaseKey=raidPhaseInfo().key;
  raidClockText="";
  updateRaidClockHud();
  captureRaidSnapshot();
  lastTime=performance.now();

  scheduleLoop();
}

function renderBase(){
  const stashUsed=window.EFRGrid?.used?.(save.stash) ?? save.stash.length;



  const currencyEl=document.getElementById("currency");
  if(currencyEl){
    currencyEl.textContent=String(Math.max(0,Math.floor(Number(save.currency)||0)));
  }

  const homeDaysEl=document.getElementById("homeDayStates");
  if(homeDaysEl&&window.EFRGarden?.dayState){
    const labels=["今日","明日","明後日","3日後"];
    homeDaysEl.innerHTML=labels.map((label,offset)=>{
      const st=window.EFRGarden.dayState(offset);
      const wt=window.EFRGarden.weather?.(offset);
      const icon=/ボス|危険|襲撃/.test(st.label)?"⚠️":wt?.id==="rain"||wt?.id==="storm"?"🌧️":wt?.id==="fog"?"🌫️":/静か/.test(st.label)?"🌿":"☀️";
      return `<div class="efrHomeDay${offset===0?" today":""}"><i>${icon}</i><span>${label}</span><strong>${st.label}</strong>${wt&&wt.id!=="clear"?`<small>${wt.label}</small>`:""}${st.hint?`<small>${st.hint}</small>`:""}</div>`;
    }).join("");
    const calEl=document.getElementById("homeCalendar");
    const cal=window.EFRGarden.calendar?.();
    if(calEl&&cal)calEl.textContent=window.EFRGarden.clockDisplay?.()||cal.season;
  }

  const weapon1=save.equipment.weapon1;
  const weapon2=save.equipment.weapon2;

  if(baseWeapon2El){
    baseWeapon2El.textContent=
      weapon1?.name || "素手";
  }

  if(baseWeaponSlot2El){
    baseWeaponSlot2El.textContent=
      weapon2?.name || "";
  }

  if(baseHeadEl){
    baseHeadEl.textContent=
      save.equipment.head?.name || "";
  }

  if(baseChestEl){
    baseChestEl.textContent=
      save.equipment.chest?.name || "";
  }

  if(baseLegsEl){
    baseLegsEl.textContent=
      save.equipment.legs?.name || "";
  }

  if(baseBackpackEl){
    baseBackpackEl.textContent=
      save.equipment.backpack?.name || "";
  }

  /*
   * 拠点ホームには倉庫の中身を表示しない。
   * 詳細は EFRHub の「倉庫」タブで表示する。
   */
  if(stashEl){
    stashEl.innerHTML="";
  }
}

function resetStick(){
  stick.active=false;
  stick.pointerId=null;
  stick.x=0;
  stick.y=0;
  stick.originX=0;
  stick.originY=0;

  stickKnob.style.transform=
    "translate(0px,0px)";

  /* フローティングスティック：土台を隠し、位置を既定へ戻す。 */
  if(stickBase){
    stickBase.style.left="";
    stickBase.style.top="";
  }

  if(stickArea){
    stickArea.classList.remove("floating-active");
  }
}

/*
 * フローティングスティック：
 * 触れた地点を土台の中心にする。土台が操作エリア
 * （.controls の左半分）からはみ出さないよう、
 * 土台の半径分だけ内側へクランプする。
 * 移動・照準・攻撃の判定には触れない。
 */
function placeStickBase(clientX,clientY){
  if(!stickArea || !stickBase)return;

  const rect=stickArea.getBoundingClientRect();
  const radius=stickBase.offsetWidth/2 || 62;

  const originX=Math.min(
    Math.max(clientX,rect.left+radius),
    rect.right-radius
  );
  const originY=Math.min(
    Math.max(clientY,rect.top+radius),
    rect.bottom-radius
  );

  stick.originX=originX;
  stick.originY=originY;

  stickBase.style.left=
    (originX-rect.left-radius)+"px";
  stickBase.style.top=
    (originY-rect.top-radius)+"px";

  stickArea.classList.add("floating-active");
}

function updateStick(event){
  /* フローティングスティックの中心（触れた地点）。
   * 何らかの理由で原点が無い場合だけ、従来の
   * エリア中心へフォールバックする。 */
  const centerX=stick.originX || 0;
  const centerY=stick.originY || 0;

  let dx;
  let dy;

  if(centerX && centerY){
    dx=event.clientX-centerX;
    dy=event.clientY-centerY;
  }else{
    const rect=stickArea.getBoundingClientRect();

    dx=event.clientX-(rect.left+rect.width/2);
    dy=event.clientY-(rect.top+rect.height/2);
  }

  const max=42;
  const distance=Math.hypot(dx,dy);

  if(distance>max){
    dx=dx/distance*max;
    dy=dy/distance*max;
  }

  stick.x=dx/max;
  stick.y=dy/max;

  stickKnob.style.transform=
    "translate("+dx+"px,"+dy+"px)";
}

stickArea.addEventListener(
  "pointerdown",
  event=>{
    event.preventDefault();

    stick.active=true;
    stick.pointerId=event.pointerId;

    placeStickBase(event.clientX,event.clientY);

    stickArea.setPointerCapture(
      event.pointerId
    );

    updateStick(event);
  },
  {passive:false}
);

stickArea.addEventListener(
  "pointermove",
  event=>{
    if(
      !stick.active ||
      event.pointerId!==stick.pointerId
    ){
      return;
    }

    event.preventDefault();
    updateStick(event);
  },
  {passive:false}
);

stickArea.addEventListener(
  "pointerup",
  event=>{
    event.preventDefault();
    resetStick();
  },
  {passive:false}
);

stickArea.addEventListener(
  "pointercancel",
  event=>{
    event.preventDefault();
    resetStick();
  },
  {passive:false}
);

stickArea.addEventListener(
  "lostpointercapture",
  resetStick
);

/*
 * 攻撃ボタン以外の右側操作エリア:
 * 攻撃はせず、タップした地点を基準に
 * 指の相対移動方向だけを照準へ使用する。
 *
 * 左スティックとは別pointerとして追跡するため、
 * 移動と照準を同時に操作できる。
 */
const efrControls=document.querySelector(".controls");

function resetEFRLook(){
  efrLook.active=false;
  efrLook.pointerId=null;
  efrLook.originX=0;
  efrLook.originY=0;

  resetLookStick();

  if(!efrFire.active){
    efrAim.active=false;
    efrAim.pointerId=null;
  }
}

/*
 * 照準スティック（見える化）：ドラッグの起点に、移動スティックと
 * 同じ土台・ノブを出す。開始できるのはゲーム画面（.efrGameWrap）
 * 全域と、操作バーの右半分。以前はバー右半分だけで、画面上の
 * ドラッグでは照準が一切始まらなかった（2026-11-26 きりあ指摘で
 * 画面側にも拡張）。土台の中心を照準の基準点にするため、起点は
 * パネル内からはみ出さないようクランプする。指を離すと土台は
 * 消え、向き（player.facing）はそのまま残る。照準の向き自体は
 * 従来どおり相対ドラッグ量（8px以上）で決める。
 */
function placeLookBase(clientX,clientY){
  if(!raidPanel || !lookBase)return;

  const rect=raidPanel.getBoundingClientRect();
  const radius=lookBase.offsetWidth/2 || 62;

  const originX=Math.min(
    Math.max(clientX,rect.left+radius),
    rect.right-radius
  );
  const originY=Math.min(
    Math.max(clientY,rect.top+radius),
    rect.bottom-radius
  );

  efrLook.originX=originX;
  efrLook.originY=originY;

  lookBase.style.left=
    (originX-rect.left-radius)+"px";
  lookBase.style.top=
    (originY-rect.top-radius)+"px";

  raidPanel.classList.add("look-active");
}

function updateLookKnob(event){
  if(!lookKnob)return;

  let dx=event.clientX-efrLook.originX;
  let dy=event.clientY-efrLook.originY;

  const max=42;
  const distance=Math.hypot(dx,dy);

  if(distance>max){
    dx=dx/distance*max;
    dy=dy/distance*max;
  }

  lookKnob.style.transform=
    "translate("+dx+"px,"+dy+"px)";
}

function resetLookStick(){
  if(lookKnob){
    lookKnob.style.transform=
      "translate(0px,0px)";
  }

  if(lookBase){
    lookBase.style.left="";
    lookBase.style.top="";
  }

  if(raidPanel){
    raidPanel.classList.remove("look-active");
  }
}

function beginEFRLook(event){
  if(!running)return;

  // ボタン類・武器スロット・移動スティック・モーダルの上では
  // 照準を開始しない
  if(
    event.target.closest("button") ||
    event.target.closest("#stickArea") ||
    event.target.closest(".weaponSlot") ||
    event.target.closest(".efrPetHud") ||
    event.target.closest("#inventoryPanel") ||
    event.target.closest(".efrMissionModal")
  ){
    return;
  }

  if(!raidPanel)return;

  const wrap=document.querySelector(".efrGameWrap");
  const wrapRect=wrap?.getBoundingClientRect();
  const inWrap=
    wrapRect &&
    event.clientX>=wrapRect.left && event.clientX<=wrapRect.right &&
    event.clientY>=wrapRect.top && event.clientY<=wrapRect.bottom;

  if(!inWrap){
    // 全画面オーバーレイの外側では開始しない（左下は移動スティック）
    if(!efrControls)return;
    const rect=efrControls.getBoundingClientRect();
    const inBar=
      event.clientX>=rect.left && event.clientX<=rect.right &&
      event.clientY>=rect.top && event.clientY<=rect.bottom;
    if(!inBar)return;
    if(event.clientX < rect.left + rect.width/2){
      return;
    }
  }

  event.preventDefault();

  efrLook.active=true;
  efrLook.pointerId=event.pointerId;
  efrLook.originX=event.clientX;
  efrLook.originY=event.clientY;

  efrAim.active=true;
  efrAim.pointerId=event.pointerId;

  placeLookBase(event.clientX,event.clientY);
}

function updateEFRLook(event){
  if(
    !efrLook.active ||
    event.pointerId!==efrLook.pointerId
  ){
    return;
  }

  event.preventDefault();

  updateLookKnob(event);

  const dx=event.clientX-efrLook.originX;
  const dy=event.clientY-efrLook.originY;

  if(Math.hypot(dx,dy)>=8){
    efrSetAim(dx,dy);
  }
}

function releaseEFRLook(event){
  if(
    event &&
    event.pointerId!==efrLook.pointerId
  ){
    return;
  }

  resetEFRLook();
}

if(raidPanel){
  raidPanel.addEventListener(
    "pointerdown",
    beginEFRLook,
    {passive:false}
  );
}

window.addEventListener(
  "pointermove",
  updateEFRLook,
  {passive:false}
);

window.addEventListener(
  "pointerup",
  releaseEFRLook,
  {passive:false}
);

window.addEventListener(
  "pointercancel",
  releaseEFRLook,
  {passive:false}
);

function bindTap(button,handler,options={}){
  if(!button)return;

  const activationGate=
    window.EFRItemUI.activationGate("throttle");

  const activate=event=>{
    if(
      !options.clickOnly &&
      !activationGate.check(event.type)
    ){
      return;
    }

    if(event.type==="pointerup"){
      event.preventDefault();
    }

    const run=window.EFRErrorHandler?.run;
    const operation=
      "UI操作: "+
      (
        button.id ||
        button.dataset.action ||
        button.textContent?.trim() ||
        "button"
      );

    if(run){
      return run(
        operation,
        ()=>handler(event),
        {
          phase:"UIイベント",
          file:"game.js",
          screen:
            document.getElementById("raidPanel") &&
            !document.getElementById("raidPanel").classList.contains("hidden")
              ? "探索画面"
              : "拠点画面"
        }
      );
    }

    return handler(event);
  };

  if(!options.clickOnly){
    button.addEventListener(
      "pointerup",
      activate,
      {passive:false}
    );
  }

  button.addEventListener("click",activate);
}

function bindTapDelegate(container,selector,handler){
  if(!container)return;

  const activationGate=
    window.EFRItemUI.activationGate("dedupe");

  const activate=event=>{
    const button=event.target.closest(selector);

    if(
      !button ||
      !container.contains(button)
    ){
      return;
    }

    if(!activationGate.check(event.type)){
      return;
    }

    if(event.type==="pointerup"){
      event.preventDefault();
    }

    const run=window.EFRErrorHandler?.run;
    const operation=
      "UI委譲操作: "+
      (
        button.id ||
        button.dataset.action ||
        button.textContent?.trim() ||
        selector
      );

    if(run){
      return run(
        operation,
        ()=>handler(button,event),
        {
          phase:"UI委譲イベント",
          file:"game.js",
          screen:
            document.getElementById("raidPanel") &&
            !document.getElementById("raidPanel").classList.contains("hidden")
              ? "探索画面"
              : "拠点画面"
        }
      );
    }

    return handler(button,event);
  };

  container.addEventListener(
    "pointerup",
    activate,
    {passive:false}
  );

  container.addEventListener(
    "click",
    activate
  );
}

bindTap(
  document.getElementById("startBtn"),
  ()=>{
    if(window.EFRLoadout?.open){
      window.EFRLoadout.open();
    }else{
      start();
    }
  }
);

bindTap(
  document.getElementById("raidStallRecoveryBtn"),
  ()=>{
    window.EFRGame?.recoverRaidStall?.();
  }
);

bindTap(
  document.getElementById("returnBtn"),
  ()=>{
    resultPanel.classList.add("hidden");
    basePanel.classList.remove("hidden");
    renderBase();
    window.EFRHub?.render?.();
    window.EFRLoadout?.render?.();
    statusEl.textContent="拠点";
  }
);

document.getElementById("attackBtn")
  .addEventListener(
    "click",
    attack
  );

document.getElementById("meleeSpecialBtn")
  ?.addEventListener(
    "click",
    useClassAction
  );

document.getElementById("attackBtn")
  .addEventListener(
    "pointerdown",
    event=>event.preventDefault()
  );

window.addEventListener(
  "contextmenu",
  event=>event.preventDefault()
);

window.addEventListener(
  "selectstart",
  event=>event.preventDefault()
);

window.addEventListener(
  "dragstart",
  event=>event.preventDefault()
);

window.addEventListener(
  "blur",
  ()=>{
    resetStick();
    resetEFRLook();
  }
);

window.addEventListener(
  "keydown",
  event=>{
    if(
      ["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "]
      .includes(event.key)
    ){
      event.preventDefault();
    }

    if(event.key===" " && !event.repeat){
      // キーリピートは無視し、押下エッジとして1回だけ送る（段階4）。
      // 保持中の継続は更新ループが attackHeld を見て行う。
      window.EFRCombat?.attackPress?.("keyboard");
      attack();
    }
  }
);

window.addEventListener(
  "keyup",
  event=>{
    if(event.key===" "){
      window.EFRCombat?.attackRelease?.("keyboard");
    }
  }
);

// 出撃準備で選んだ持込品を、セーブの控えから復元する。
// 探索開始後のリロードは、途中データがあれば再開を確認し、
// 無ければ中断＝ロスト扱いで持込品は戻らない。
if(save.raidActive){
  const snap=save.raidSnapshot;
  if(
    snap &&
    snap.v===RAID_SNAPSHOT_VERSION &&
    Number.isFinite(snap.seed)
  ){
    stagedLootSyncReady=true;
    showResumeDialog(snap);
  }else{
    save.raidActive=false;
    save.raidSnapshot=null;
    save.stagedLoot=[];
    player.loot=[];
    stagedLootSyncReady=true;
    persist();
    statusEl.textContent="探索が中断され、持込品を失いました";
  }
}else{
  if(Array.isArray(save.stagedLoot)&&save.stagedLoot.length){
    player.loot=save.stagedLoot.map(item=>cloneItem(item));
  }
  stagedLootSyncReady=true;
}

// ページが閉じられる／裏に回る直前にも途中データを残す。
window.addEventListener("pagehide",()=>{
  captureRaidSnapshot();
});
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="hidden"){
    captureRaidSnapshot();
  }
});

renderBase();

world={
  seed:0,
  walls:[
    {x:0,y:0,w:W,h:18},
    {x:0,y:H-18,w:W,h:18},
    {x:0,y:0,w:18,h:H},
    {x:W-18,y:0,w:18,h:H}
  ],
  buildings:[]
};

draw();


bindTap(
  interactBtn,
  ()=>{
    interact();
  },
  {clickOnly:true}
);

bindTap(
  closeLootBtn,
  ()=>{
    hideContainerPanel();
  }
);

bindTap(
  lootPauseBtn,
  ()=>{
    if(
      !openContainer ||
      !Array.isArray(openContainer.loot)
    ){
      return;
    }

    const total=openContainer.loot.filter(Boolean).length;
    const revealedCount=Math.max(
      0,
      Math.min(
        total,
        Number(openContainer.revealedLootCount)||0
      )
    );

    if(revealedCount>=total)return;

    lootRevealPaused=!lootRevealPaused;

    if(lootRevealPaused){
      clearLootRevealTimer();
    }else{
      startLootReveal(openContainer);
    }

    renderLootPanel();
  }
);

bindTap(
  lootCollectAllBtn,
  ()=>{
    collectRevealedLoot();
  }
);

bindTap(
  document.getElementById("raidBagSortBtn"),
  ()=>{
    repackPlayerBag();
  }
);

/* 自動回収の金額設定（2026-12-12）。数字入力だけでなく
 * スライダーと±10ボタンで直観的に動かせる形にする。
 * 空・0でOFFという保存仕様（数値 or null）は従来どおり。 */
const lootAutoCollectRange=
  document.getElementById("lootAutoCollectRange");
const lootAutoCollectSetBtn=
  document.getElementById("lootAutoCollectSetBtn");

function lootAutoCollectEditorValue(){
  const value=
    Math.floor(Number(lootAutoCollectInput?.value)||0);
  return Number.isFinite(value) && value>0 ? value : 0;
}

function lootAutoCollectSyncEditor(value){
  const amount=Math.max(0,Math.floor(Number(value)||0));

  if(lootAutoCollectInput){
    lootAutoCollectInput.value=
      amount>0 ? String(amount) : "";
    lootAutoCollectInput.placeholder="OFF";
  }

  if(lootAutoCollectRange){
    lootAutoCollectRange.value=
      String(Math.min(
        Number(lootAutoCollectRange.max)||1000,
        amount
      ));
  }

  if(lootAutoCollectSetBtn){
    lootAutoCollectSetBtn.textContent=
      amount>0 ? "この額以上にする" : "OFFにする";
  }
}

function lootAutoCollectApply(value){
  // 空・0はOFF（自動回収しない）。保存形式は従来どおり
  // 数値 or null で、autoCollectThreshold が null をOFFと読む。
  save.autoCollectMinValue=value>0 ? value : null;
  persist();
  lootAutoCollectEditor?.classList.add("hidden");
  renderLootPanel();
  autoCollectRevealedLoot();
}

bindTap(
  lootAutoCollectBtn,
  ()=>{
    if(!lootAutoCollectEditor)return;

    const opening=
      lootAutoCollectEditor.classList.contains("hidden");

    lootAutoCollectEditor.classList.toggle("hidden");

    // 開く時は現在のしきい値を初期表示する（OFFは空欄）。
    if(opening){
      lootAutoCollectSyncEditor(
        autoCollectThreshold() ?? 0
      );
    }
  }
);

lootAutoCollectInput?.addEventListener("input",()=>{
  lootAutoCollectSyncEditor(
    lootAutoCollectEditorValue()
  );
});

lootAutoCollectRange?.addEventListener("input",()=>{
  lootAutoCollectSyncEditor(
    Number(lootAutoCollectRange.value)||0
  );
});

bindTap(
  document.getElementById("lootAutoCollectMinusBtn"),
  ()=>lootAutoCollectSyncEditor(
    lootAutoCollectEditorValue()-10
  )
);

bindTap(
  document.getElementById("lootAutoCollectPlusBtn"),
  ()=>lootAutoCollectSyncEditor(
    lootAutoCollectEditorValue()+10
  )
);

bindTap(
  document.getElementById("lootAutoCollectOffBtn"),
  ()=>lootAutoCollectApply(0)
);

bindTap(
  lootAutoCollectSetBtn,
  ()=>{
    const raw=
      String(lootAutoCollectInput?.value??"").trim();

    if(raw!=="" && !(Number(raw)>=0)){
      logMessage("金額は0以上の数字で入力してください");
      return;
    }

    lootAutoCollectApply(lootAutoCollectEditorValue());
  }
);

bindTap(
  document.getElementById("lootAutoCollectCloseBtn"),
  ()=>{
    lootAutoCollectEditor?.classList.add("hidden");
  }
);
document.addEventListener("keydown",event=>{
  if(
    event.key==="Escape" &&
    inventoryPanel &&
    !inventoryPanel.classList.contains("hidden")
  ){
    event.preventDefault();
    hideLootPanel();
    return;
  }

  if(event.key.toLowerCase()==="e"){
    event.preventDefault();
    interact();
  }
});


/* =========================================================
   EFR mobile combat controls
   Left finger  : movement stick
   Right finger : attack button + relative aim drag
   ========================================================= */

(function installEFRMobileCombatControls(){
  const attackButton =
    document.getElementById("attackBtn");

  if(!attackButton || !canvas)return;

  function resetAim(){
    efrAim.active = false;
    efrAim.pointerId = null;
  }

  function releaseFire(event){
    if(
      event &&
      event.pointerId !== efrFire.pointerId
    )return;

    window.EFRCombat?.attackRelease?.("touch");
    efrFire.active = false;
    efrFire.pointerId = null;
    efrFire.aimOriginX = 0;
    efrFire.aimOriginY = 0;
    resetAim();
  }

  /*
   * 攻撃ボタン:
   * 押した瞬間に攻撃。
   * 押している右指の相対移動量だけを照準に使用する。
   *
   * Canvasを直接触って照準する旧経路は存在しない。
   */
  attackButton.addEventListener(
    "pointerdown",
    event=>{
      if(!running)return;

      event.preventDefault();
      event.stopPropagation();

      /*
       * 攻撃ボタンは攻撃状態だけを担当する。
       * pointer capture は取得しない。
       *
       * 同じ右指のpointerをwindow側でも追跡することで、
       * ボタンを押したまま指を動かしても照準を変更できる。
       */
      efrFire.active = true;
      efrFire.pointerId = event.pointerId;
      efrFire.suppressClick = true;

      /*
       * 攻撃ボタンはCanvas上のオーバーレイにある。
       * その画面座標を直接Canvas座標へ変換すると、
       * ボタン上で上へ指を動かしたときに
       * 「画面上の位置」を照準として誤解釈してしまう。
       *
       * 攻撃開始時は現在の照準をそのまま維持し、
       * 以後は攻撃ボタンを押した地点からの
       * 指の移動量を照準操作として扱う。
       */
      efrFire.aimOriginX = event.clientX;
      efrFire.aimOriginY = event.clientY;

      efrAim.active = true;
      efrAim.pointerId = event.pointerId;

      // 単発銃は離した時に撃つ（きりあ2026-12-18）。押している間
      // ドラッグで照準を合わせ、離した瞬間の照準へ1発。
      window.EFRCombat?.attackPress?.("touch");
      attack();
    },
    {passive:false}
  );

  window.addEventListener(
    "pointermove",
    event=>{
      if(
        !efrFire.active ||
        event.pointerId !== efrFire.pointerId
      )return;

      event.preventDefault();

      /*
       * 攻撃中の右指は、押した地点から
       * 動かした方向そのものを照準方向として扱う。
       *
       * 重要:
       *   上へドラッグ -> Canvas内でも上を向く
       *   下へドラッグ -> Canvas内でも下を向く
       *
       * 攻撃ボタンの絶対画面座標は照準に使わない。
       */
      const dx =
        event.clientX - efrFire.aimOriginX;
      const dy =
        event.clientY - efrFire.aimOriginY;

      const distance = Math.hypot(dx, dy);

      if(distance >= 8){
        efrSetAim(dx, dy);
      }
    },
    {passive:false}
  );

  window.addEventListener(
    "pointerup",
    releaseFire,
    {passive:false}
  );

  window.addEventListener(
    "pointercancel",
    releaseFire,
    {passive:false}
  );

  /*
   * Existing click handler would fire a second time
   * after pointerdown. Suppress that synthetic click.
   */
  attackButton.addEventListener(
    "click",
    event=>{
      if(efrFire.suppressClick){
        efrFire.suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true
  );

  window.addEventListener(
    "blur",
    ()=>{
      window.EFRCombat?.attackReleaseAll?.();
      efrFire.active = false;
      efrFire.pointerId = null;
      resetAim();
    }
  );
})();
