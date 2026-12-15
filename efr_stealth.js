/* EFR STEALTH / COVER */
(function(){
  "use strict";

  /* 遮蔽と位置取りの規則（2026-12-12 きりあ提案で詰めた分）。
     脱出系の駆け引きは回避ではなく、視線を切る・音を管理する・
     最後に見た位置を探させる、で作る。ここは純粋関数だけを持ち、
     敵AIの状態遷移は game.js 側がこの規則を使って回す。

     - 視線: 線分サンプリングで遮蔽物を判定する（hasLineOfSight の実体）。
     - 検知: 視線が切れると下がるが、警戒中は確信度に応じた床まで
       しか下がらない（遮蔽に一瞬隠れただけで完全に忘れない。
       再び顔を出すとすぐ気づかれる）。
     - 移動音: スティックの倒し量で半径が変わる。軽く倒して
       ゆっくり歩けば静かに近づける（背後取りの手段）。
     - 警戒探索: 最後に見た位置へ行くだけでなく、左右の角を
       覗いて見回す。見回しの間は視線が振れるので、タイミングを
       見て背後を横切る余地が生まれる。
     - 遠距離敵の横移動: リロード中は遮蔽の陰になる位置を優先し、
       遮蔽裏でリロードを終える。
     - 木の遮蔽: 幹の半径（tree.r=14）はプレイヤー半径14と同じで
       盾としては細いため、視線・弾に対してだけ少し広げる
       （treeCoverRadius）。移動の衝突は幹のままにして、木立
       （20〜30本、中心間46以上）が壁にならないように分ける。
     - 茂み: 通れる地形のまま、中にいる間は敵の視界距離と
       検知の溜まりを下げる（塹壕の視界0.75倍と同型＋検知側）。
       至近まで近づかれると葉の揺れで分かるため効きは消え、
       攻撃の音・命中は従来どおり警戒に繋がる。 */

  const ALERT_SEARCH_PHASES=Object.freeze([
    "approach","search","guard"
  ]);

  const DETECTION_DECAY_PER_SECOND=.4;
  const DETECTION_FLOOR_FACTOR=.75;
  const MOVEMENT_NOISE_BASE_RADIUS=70;
  const MOVEMENT_NOISE_MIN_FACTOR=.35;
  const SEARCH_POINT_DISTANCE=76;
  const SEARCH_SCAN_SECONDS=1.2;
  const SEARCH_SCAN_ARC=1.9;
  const GUARD_SCAN_ARC=1.5;
  const GUARD_SCAN_PERIOD_SECONDS=4.4;
  /* 木の遮蔽半径の上乗せ。幹14+6=20（blocked の余白+2込みで
     視線の点判定では22）。プレイヤー半径14より広く、真後ろ
     （中心間30）に立てば体の幅より影が広い。葉の見た目
     （半径17前後）を大きくは超えない「少し広げる」幅。 */
  const TREE_COVER_RADIUS_BONUS=6;
  /* 茂みの隠密。視界距離は塹壕と同じ0.75倍、検知の溜まりは
     十分離れていれば0.3倍。敵が48px以内まで近づくと効きは
     消え（至近では約0.5秒で気づく）、96px以上で最大になる。
     間は線形に補間して、境界で急に切り替わらないようにする。 */
  const BUSH_VISION_RANGE_MULTIPLIER=.75;
  const BUSH_DETECTION_GAIN_MULTIPLIER=.3;
  const BUSH_CLOSE_DISTANCE=48;
  const BUSH_FULL_CONCEAL_DISTANCE=96;

  const clamp01=value=>{
    const n=Number(value);
    if(!Number.isFinite(n))return 0;
    return Math.max(0,Math.min(1,n));
  };

  /* 線分 from->to が遮蔽物に当たるか。isBlockedPoint({x,y}) が
     真を返す点を遮蔽として、3px刻みでサンプリングする
     （従来の hasLineOfSight と同じ刻み・同じ端点除外）。 */
  function segmentBlocked(from,to,isBlockedPoint){
    const dx=to.x-from.x;
    const dy=to.y-from.y;
    const distance=Math.hypot(dx,dy);
    if(distance<=1)return false;
    const steps=Math.ceil(distance/3);
    for(let i=1;i<steps;i++){
      const t=i/steps;
      if(isBlockedPoint({
        x:from.x+dx*t,
        y:from.y+dy*t
      })){
        return true;
      }
    }
    return false;
  }

  /* 木が視線・弾を遮る半径。移動・伐採は tree.r のまま
     （game.js blocked() が cover 指定のときだけこれを使う）。 */
  function treeCoverRadius(tree){
    const trunk=Number(tree?.r);
    return (Number.isFinite(trunk)&&trunk>0 ? trunk : 14)+
      TREE_COVER_RADIUS_BONUS;
  }

  /* 警戒中の検知の床。音だけの弱い警戒（確信度が低い）では
     ほぼ下がり、目撃直後（確信度1）では0.75までしか下がらない。 */
  function detectionFloor(alerted,confidence){
    if(!alerted)return 0;
    return clamp01(confidence)*DETECTION_FLOOR_FACTOR;
  }

  /* 視線が切れている間の検知減衰。床より下には下げず、
     床より低い現在値を勝手に持ち上げもしない。 */
  function decayDetection(current,dt,floor){
    const value=clamp01(current);
    const limit=clamp01(floor);
    if(value<=limit)return value;
    const step=Math.max(0,Number(dt)||0);
    return Math.max(
      limit,
      value-DETECTION_DECAY_PER_SECOND*step
    );
  }

  /* 茂みの中での敵視界距離の倍率。塹壕（0.75倍）と同型で、
     視線が通っていても遠くからは見つかりにくくなる。 */
  function bushVisionRangeMultiplier(inBush){
    return inBush ? BUSH_VISION_RANGE_MULTIPLIER : 1;
  }

  /* 茂みの中での検知の溜まり倍率。距離が近いほど葉の揺れや
     気配で分かりやすくなり、至近では茂みの効きが消える。 */
  function bushDetectionGainMultiplier(distance,inBush){
    if(!inBush)return 1;
    const d=Number(distance);
    if(!Number.isFinite(d)||d<=BUSH_CLOSE_DISTANCE)return 1;
    if(d>=BUSH_FULL_CONCEAL_DISTANCE){
      return BUSH_DETECTION_GAIN_MULTIPLIER;
    }
    const t=(d-BUSH_CLOSE_DISTANCE)/
      (BUSH_FULL_CONCEAL_DISTANCE-BUSH_CLOSE_DISTANCE);
    return 1+(BUSH_DETECTION_GAIN_MULTIPLIER-1)*t;
  }

  /* 検知の溜まり速度（毎秒）。視野の端（distanceRatio=1）で
     約2秒、至近（0）で約0.4秒かけて気づく従来式に、茂みや
     スキル等の倍率を掛ける。 */
  function detectionGainRate(distanceRatio,multiplier){
    const ratio=clamp01(distanceRatio);
    const mult=Number(multiplier);
    const gain=Number.isFinite(mult)&&mult>=0 ? mult : 1;
    return (2.6-2.1*ratio)*gain;
  }

  /* 移動音の半径。inputScale はスティックの倒し量（0..1）。
     全開で従来どおり70、軽い倒しでは約24まで絞れる。
     防具の騒音倍率はそのまま掛かる。 */
  /* 荷重比→移動音倍率。軽装（比0.5以下）は×0.9のご褒美、
     満載で×1.15、過積載（比1.5以上）で×1.6頭打ち。
     静音系とは乗算なので、ビルドで代償を相殺できる。 */
  function weightNoiseMultiplier(ratio){
    const r=Number(ratio);
    if(!Number.isFinite(r)||r<=0.5)return 0.9;
    if(r<=1)return 0.9+(r-0.5)/0.5*0.25;
    if(r<=1.5)return 1.15+(r-1)/0.5*0.45;
    return 1.6;
  }

  function movementNoiseRadius(inputScale,armorNoiseMult,weightMult){
    const scale=clamp01(inputScale);
    if(scale<=0)return 0;
    const armor=Number(armorNoiseMult);
    const mult=Number.isFinite(armor)&&armor>0 ? armor : 1;
    const weight=Number(weightMult);
    const wmult=Number.isFinite(weight)&&weight>0 ? weight : 1;
    return MOVEMENT_NOISE_BASE_RADIUS*
      (MOVEMENT_NOISE_MIN_FACTOR+
        (1-MOVEMENT_NOISE_MIN_FACTOR)*scale)*mult*wmult;
  }

  /* 最後に見た位置の周りで覗く角。接近方向に対して左右後方の
     2点を候補にし、遮蔽物の中にある点は除く。両方塞がっていたら
     接近方向の先（逃げた先）を1点だけ返す。 */
  function searchPointsAround(x,y,approachAngle,isBlockedPoint){
    const blocked=typeof isBlockedPoint==="function"
      ? isBlockedPoint
      : ()=>false;
    const corners=[2.35,-2.35].map(offset=>({
      x:x+Math.cos(approachAngle+offset)*SEARCH_POINT_DISTANCE,
      y:y+Math.sin(approachAngle+offset)*SEARCH_POINT_DISTANCE
    })).filter(point=>!blocked(point));
    if(corners.length)return corners;
    const beyond={
      x:x+Math.cos(approachAngle)*SEARCH_POINT_DISTANCE,
      y:y+Math.sin(approachAngle)*SEARCH_POINT_DISTANCE
    };
    return blocked(beyond) ? [] : [beyond];
  }

  /* 見回しの向き。baseAngle を中心に arc の範囲を周期で振る。 */
  function scanFacingAngle(baseAngle,elapsedSeconds,arc,periodSeconds){
    const period=Number(periodSeconds)>0
      ? Number(periodSeconds)
      : GUARD_SCAN_PERIOD_SECONDS;
    const sweep=Number(arc)>0 ? Number(arc) : GUARD_SCAN_ARC;
    const t=Math.max(0,Number(elapsedSeconds)||0);
    return baseAngle+
      Math.sin(t/period*Math.PI*2)*(sweep/2);
  }

  /* 横移動先の選択。candidates は {x,y,cover} の配列で、
     cover は「その位置からプレイヤーへの視線が切れる」こと。
     preferCover のときは遮蔽になる候補を優先し、無ければ先頭。 */
  function pickCoverStrafe(candidates,preferCover){
    const list=Array.isArray(candidates) ? candidates : [];
    if(!list.length)return null;
    if(preferCover){
      const covered=list.find(candidate=>candidate.cover);
      if(covered)return covered;
    }
    return list[0];
  }

  const api={
    ALERT_SEARCH_PHASES,
    DETECTION_DECAY_PER_SECOND,
    DETECTION_FLOOR_FACTOR,
    MOVEMENT_NOISE_BASE_RADIUS,
    SEARCH_POINT_DISTANCE,
    SEARCH_SCAN_SECONDS,
    SEARCH_SCAN_ARC,
    GUARD_SCAN_ARC,
    GUARD_SCAN_PERIOD_SECONDS,
    TREE_COVER_RADIUS_BONUS,
    BUSH_VISION_RANGE_MULTIPLIER,
    BUSH_DETECTION_GAIN_MULTIPLIER,
    BUSH_CLOSE_DISTANCE,
    BUSH_FULL_CONCEAL_DISTANCE,
    treeCoverRadius,
    segmentBlocked,
    detectionFloor,
    decayDetection,
    bushVisionRangeMultiplier,
    bushDetectionGainMultiplier,
    detectionGainRate,
    movementNoiseRadius,
    weightNoiseMultiplier,
    searchPointsAround,
    scanFacingAngle,
    pickCoverStrafe
  };

  window.EFRStealth=api;
  if(typeof module!=="undefined" && module.exports){
    module.exports=api;
  }
})();
