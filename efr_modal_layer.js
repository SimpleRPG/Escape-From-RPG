"use strict";

/*
 * EFR MODAL LAYER
 *
 * 全てのモーダル／ウィンドウを「開いた順に手前」へ出すための共通基盤。
 *
 * 背景：従来は z-index の固定スケール（拠点120 < 出撃準備100 <
 * レイドインベントリ1000 < 詳細1300…）だったが、拠点パネルの中の
 * 詳細モーダルのように、親のスタッキングコンテキストに閉じ込め
 * られて、後から開いたはずのモーダルがインベントリ画面の裏に
 * 隠れる事故が起きていた。
 *
 * 仕組み：対象要素の hidden クラスの付け外しを MutationObserver で
 * 見張り、開いている要素を「開いた順」のスタックとして管理する。
 * 再計算のたびに、開いた要素とその祖先にある対象パネルへ
 * BASE から順に大きな inline z-index を割り当てる（祖先パネルも
 * 一緒に持ち上がるので、親コンテキストに閉じ込められない）。
 * 閉じたら inline z-index を元の値へ戻す（クリーンな復元）。
 *
 * id／class、背景クリックや閉じる挙動には一切触らない。対象でない
 * 要素（ドラッグゴースト等）の重なりには干渉しない。
 */
(function(){
  const BASE=3000;
  const STEP=10;

  const WATCH_SELECTOR=[
    // パネル（モーダルではないが、配下のモーダルと一緒に持ち上げる）
    "#inventoryPanel",
    "#efrHubPanel",
    "#efrLoadoutPanel",
    // モーダル／オーバーレイ
    ".efrMissionModal",
    ".efrConfirmModal",
    ".efrWeaponDetailModal",
    ".efrPetDetailModal",
    ".efrFacilityUpgradeModal",
    ".efrLoadoutKeyDetailModal",
    ".efrStaffEditor",
    ".efrWildPetReleaseModal",
    ".efrCommonErrorModal",
    ".efrResumeOverlay"
  ].join(",");

  const openStack=[];
  const raised=new Map();

  function isWatched(el){
    return (
      el &&
      typeof el.matches==="function" &&
      el.matches(WATCH_SELECTOR)
    );
  }

  function isVisible(el){
    return !el.classList.contains("hidden");
  }

  function recompute(){
    for(const [el,original] of raised){
      el.style.zIndex=original;
    }
    raised.clear();

    openStack.forEach((el,index)=>{
      const z=String(BASE+(index+1)*STEP);
      let node=el;

      while(node && node!==document.body){
        if(isWatched(node)){
          if(!raised.has(node)){
            raised.set(node,node.style.zIndex || "");
          }
          node.style.zIndex=z;
        }
        node=node.parentElement;
      }
    });
  }

  function sync(){
    let changed=false;

    document.querySelectorAll(WATCH_SELECTOR).forEach(el=>{
      const idx=openStack.indexOf(el);

      if(isVisible(el) && idx<0){
        openStack.push(el);
        changed=true;
      }else if(!isVisible(el) && idx>=0){
        openStack.splice(idx,1);
        changed=true;
      }
    });

    // DOM から消えた要素をスタックに残さない。
    for(let i=openStack.length-1;i>=0;i--){
      if(!openStack[i].isConnected){
        openStack.splice(i,1);
        changed=true;
      }
    }

    if(changed)recompute();
  }

  const observer=new MutationObserver(()=>{
    sync();
  });

  function start(){
    if(!document.body)return;
    observer.observe(document.body,{
      subtree:true,
      attributes:true,
      attributeFilter:["class"],
      childList:true
    });
    sync();
  }

  if(document.readyState==="loading"){
    document.addEventListener("DOMContentLoaded",start);
  }else{
    start();
  }

  window.EFRModalLayer={
    sync,
    openCount:()=>openStack.length
  };
})();
