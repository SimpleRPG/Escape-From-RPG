(function(){
  "use strict";

  /*
   * EFR アイテムUI共通層（EFRItemUI）
   *
   * 設計書「EFR アイテム管理UI共通化 設計案」（2026-12-05）の
   * 段1（重複排除の共通化）と段2（セル内描画の共通化）の受け皿。
   * 画面ごとに複製されていた「同じ概念の別実装」をここへ寄せる。
   *
   * このファイルは game.js より前に読み込まれるため、定義時点では
   * 他モジュールへ依存せず、実体への参照は全て呼び出し時に
   * window 経由で遅延解決する。
   */

  const DEDUPE_WINDOW_MS=400;

  /*
   * 活性化ゲート（段1）。
   *
   * mode "dedupe"（game.js グリッド／委譲タップの従来作法）:
   *   pointerup を正の activation とし、直近の activation から
   *   400ms 以内の click は捨てる（捨てた時は打刻をクリアする）。
   *   受理したイベントは種別を問わず打刻する。
   *
   * mode "panel"（出撃準備／拠点パネルの従来作法）:
   *   dedupe と似るが、打刻は pointerup 側の stamp() だけが行い、
   *   受理した click は打刻しない。つまり pointerup を伴わない
   *   click の連続は間引かれない（ホイールのノード詳細表示が
   *   この性質に依存している）。
   *
   * mode "throttle"（bindTap の従来作法）:
   *   種別を問わず、直近に受理した activation から 400ms 以内の
   *   イベントは捨てる（捨てた時は打刻を更新しない）。
   *   ボタンの連打抑止が目的なので dedupe とは意味を分けてある。
   *
   * 使い方:
   *   const gate=EFRItemUI.activationGate("dedupe");
   *   pointerup 側: gate.stamp() してから処理する
   *                 （または check(event.type) が true の時だけ処理）
   *   click 側:     if(!gate.check("click")) return;
   */
  function activationGate(mode){
    let lastActivation=0;

    return {
      stamp(){
        lastActivation=Date.now();
      },
      // true = このイベントを処理してよい / false = 捨てる
      check(type){
        const now=Date.now();

        if(mode==="throttle"){
          if(now-lastActivation<DEDUPE_WINDOW_MS){
            return false;
          }
          lastActivation=now;
          return true;
        }

        if(
          type==="click" &&
          now-lastActivation<DEDUPE_WINDOW_MS
        ){
          lastActivation=0;
          return false;
        }

        if(mode==="panel" && type==="click"){
          return true;
        }

        lastActivation=now;
        return true;
      }
    };
  }

  /*
   * セルの中核描画（段2）。
   *
   * 全グリッド面で共通の「アイコン全面＋個数バッジ＋使用回数
   * バッジ」を返す。ラッパ要素（.efrSlotItemBody）と面固有の
   * 追加要素（売却表示・ボタン・data属性）は呼び出し側が付け、
   * ここは中核だけを担う。.efrSlotAmount は position:absolute
   * のため、バッジ間の空白差は描画に影響しない。
   *
   * options.charges===false の時だけ使用回数バッジを出さない
   * （拠点倉庫フォールバックの従来描画を保つための指定）。
   */
  function cellCore(item,options={}){
    const icon=
      window.EFRItemIcons?.markup?.(item,true) || "";

    const amountBadge=
      item?.amount
        ? `<b class="efrSlotAmount">×${item.amount}</b>`
        : "";

    let chargesBadge="";
    if(options.charges!==false){
      const label=
        window.EFRGame?.itemChargesLabel?.(item) || "";
      chargesBadge=
        label
          ? `<b class="efrSlotAmount">${label}</b>`
          : "";
    }

    return icon+amountBadge+chargesBadge;
  }

  window.EFRItemUI={
    activationGate,
    cellCore
  };
})();
