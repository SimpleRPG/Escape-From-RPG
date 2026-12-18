(function(){
  "use strict";

  /*
   * EFR アイテムUI共通層（EFRItemUI / EFRItemOps）
   *
   * 設計書「EFR アイテム管理UI共通化 設計案」（2026-12-05）の受け皿。
   * 段1（重複排除の共通化）・段2（セル内描画の共通化）に続き、
   * 段4（選択モデル＋詳細バー）・段5（ドラッグ／ダブルタップの
   * 面アダプタ駆動化）・段6（操作プリミティブ EFRItemOps）・
   * 段7（鍵保管・ケージの面アダプタ化）・段8（ルートのグリッド化）
   * の共通部品をここへ寄せる。
   *
   * このファイルは game.js より前に読み込まれるため、定義時点では
   * 他モジュールへ依存せず、実体への参照は全て呼び出し時に
   * window 経由で遅延解決する。
   */

  const DEDUPE_WINDOW_MS=400;

  /*
   * ダブルタップ即移動の判定（2026-12-18 きりあ）。
   * 同じ面の同じ品を素早く2回タップしたら true。
   * 1回目は選択、2回目（320ms以内）が即移動。ゆっくりした
   * 再タップは従来どおり選択解除になるため、ここでは
   * 「素早い2回目」だけを拾う。移動が成立したら記録を消し、
   * 次のタップが誤って3回目扱いにならないようにする。
   */
  const DOUBLE_TAP_MS=320;
  let lastItemTap=null;

  function doubleTap(surface,item){
    const now=Date.now();

    if(
      lastItemTap &&
      lastItemTap.surface===surface &&
      lastItemTap.item===item &&
      now-lastItemTap.at<=DOUBLE_TAP_MS
    ){
      lastItemTap=null;
      return true;
    }

    lastItemTap={surface,item,at:now};
    return false;
  }

  function isObject(value){
    return !!value && typeof value==="object";
  }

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
   * バッジ」を返す。バッジは右下隅の小さい数字のみ（「×」「残」
   * の字や箱は付けない。きりあ確定 2026-12-10）。ラッパ要素
   * （.efrSlotItemBody）と面固有の
   * 追加要素（売却表示・ボタン・data属性）は呼び出し側が付け、
   * ここは中核だけを担う。.efrSlotAmount は position:absolute
   * のため、バッジ間の空白差は描画に影響しない。
   *
   * options.charges===false の時だけ使用回数バッジを出さない
   * （拠点倉庫フォールバックの従来描画を保つための指定）。
   *
   * options.revealed===false の時は未判明描画にする: アイコンは
   * 未判明シルエットのみで、個数・使用回数バッジは出さない
   * （ルートの未調査セルが正体を漏らさないため。段8）。
   */
  function cellCore(item,options={}){
    const icon=
      window.EFRItemIcons?.markup?.(
        item,
        options.revealed!==false
      ) || "";

    if(options.revealed===false){
      return icon;
    }

    const amountBadge=
      item?.amount
        ? `<b class="efrSlotAmount efrSlotNum">${item.amount}</b>`
        : "";

    let chargesBadge="";
    if(options.charges!==false){
      const label=
        window.EFRGame?.itemChargesLabel?.(item) || "";
      // タイル上は数字だけ（「残」は詳細バーの表記に残す）。
      const num=label.replace(/^[^0-9]+/,"");
      chargesBadge=
        label
          ? `<b class="efrSlotAmount efrSlotNum">${num||label}</b>`
          : "";
    }

    return icon+amountBadge+chargesBadge;
  }

  /*
   * 選択モデル（段4）。
   *
   * 選択は全画面で { surface, item, ... } の形に統一する。
   * item は実オブジェクト参照で持ち、index は保持しない
   * （並べ替えや移動で腐らないため。必要な面は都度
   * items.indexOf(item) で導出する）。
   * 面固有の付帯情報（装備スロット名 slot、鍵の位置 index、
   * ペットの petId、ケースの caseSlot）は追加フィールドで持つ。
   */
  let currentSelection=null;

  const selection={
    get(){
      return currentSelection;
    },
    set(next){
      currentSelection=
        isObject(next) && next.item
          ? next
          : null;
      return currentSelection;
    },
    clear(){
      currentSelection=null;
    },
    is(surface,item){
      return !!currentSelection &&
        currentSelection.surface===surface &&
        currentSelection.item===item;
    }
  };

  /*
   * 面アダプタ登録簿（段5・段7）。
   *
   * 面は { id, kind:"grid"|"list", items(...) } を登録する。
   * 詳細バーや検証はこの登録簿経由で面の実アイテム列を引く。
   * ドラッグの可否・転送規則のような面固有の振る舞いは
   * 各ホストのドラッグエンジン設定（sourceAt/targetAt/drop）が
   * 担い、アダプタは「面の同一性と中身」の宣言に徹する。
   */
  const surfaceAdapters=new Map();

  function registerSurface(adapter){
    if(
      !isObject(adapter) ||
      typeof adapter.id!=="string" ||
      !adapter.id
    ){
      return null;
    }
    surfaceAdapters.set(adapter.id,adapter);
    return adapter;
  }

  function surface(id){
    return surfaceAdapters.get(id) || null;
  }

  function surfaceItems(id,...args){
    const adapter=surfaceAdapters.get(id);
    if(!adapter || typeof adapter.items!=="function"){
      return [];
    }
    const items=adapter.items(...args);
    return Array.isArray(items) ? items : [];
  }

  /*
   * 操作プリミティブ（段6: EFRItemOps）。
   *
   * 「候補を複製→座標を落とす→検証付きで置く→成功時だけ元を
   * 抜く」という原子パターンの検証・配置部分と、装備先の決定、
   * 鍵の出し入れの核をここへ寄せる。ドメイン規則（スタック
   * 寄せ・重量・素材要求など面固有の判断）とメッセージ・描画は
   * 呼び出し側に残す。
   */
  const KEY_MAX_HELD=3;

  function clampKeyUses(uses){
    const n=Math.floor(Number(uses));
    return Number.isFinite(n) && n>=1
      ? Math.min(3,n)
      : 3;
  }

  // 同一グリッド内移動（EFRGrid.move の薄い検証ラッパ。
  // 引数は EFRGrid.move と同じ並び: items, capacity, index,
  // x, y, fixedColumns, shape）。
  function moveWithinGrid(items,capacity,index,x,y,columns,shape){
    const move=window.EFRGrid?.move;
    if(typeof move!=="function" || !Array.isArray(items)){
      return false;
    }
    return !!move(items,capacity,index,x,y,columns,shape);
  }

  // 別配列への配置: push して検証移動し、失敗したら戻す。
  // 成功時、item は items の末尾（移動後の座標）に入っている。
  function placeIntoGrid(items,capacity,item,x,y,columns,shape){
    if(!Array.isArray(items) || !isObject(item)){
      return false;
    }
    items.push(item);
    if(
      moveWithinGrid(
        items,capacity,items.length-1,x,y,columns,shape
      )
    ){
      return true;
    }
    items.pop();
    return false;
  }

  // 自然な装備先（game.js の equipmentSlotForItem が正）。
  function naturalSlot(item){
    const fn=window.EFRGame?.equipmentSlotForItem;
    if(typeof fn!=="function" || !isObject(item)){
      return null;
    }
    return fn(item) || null;
  }

  // バッグ枠の規則は全画面で同一（レイド中は外せない等は
  // 各面の分岐が担い、ここは「バッグ枠かどうか」の判定点）。
  function isBackpackSlot(slot){
    return slot==="backpack";
  }

  // 鍵保管の核: 上限検証＋エントリ追加（メッセージ・元の
  // アイテム除去・描画は呼び出し側）。
  function storeKeyCore(save,keyType,usesLeft){
    if(!isObject(save) || !keyType){
      return false;
    }
    if(!Array.isArray(save.keys)){
      save.keys=[];
    }
    if(save.keys.length>=KEY_MAX_HELD){
      return false;
    }
    save.keys.push({
      keyType,
      usesLeft:clampKeyUses(usesLeft)
    });
    return true;
  }

  // 保管エントリ→実アイテム化（名前解決は呼び出し側の表を渡す）。
  function buildKeyItem(entry,nameOf){
    if(!entry){
      return null;
    }
    const keyType=
      typeof entry==="string" ? entry : entry.keyType;
    if(!keyType){
      return null;
    }
    const name=
      typeof nameOf==="function" ? nameOf(keyType) : null;
    return {
      kind:"key",
      keyType,
      name:name || keyType,
      usesLeft:clampKeyUses(
        isObject(entry) ? entry.usesLeft : undefined
      ),
      gridW:1,
      gridH:1,
      slots:1,
      weight:0
    };
  }

  // 鍵の取り出しの核: 配置に成功した時だけ保管から抜く。
  function takeKeyCore(
    save,index,destItems,destCapacity,x,y,columns,shape,prebuiltItem
  ){
    if(!isObject(save) || !Array.isArray(save.keys)){
      return null;
    }
    const entry=save.keys[index];
    if(!entry){
      return null;
    }
    const item=prebuiltItem || buildKeyItem(entry,null);
    if(!item){
      return null;
    }
    if(
      !placeIntoGrid(
        destItems,destCapacity,item,x,y,columns,shape
      )
    ){
      return null;
    }
    save.keys.splice(index,1);
    return item;
  }

  const EFRItemOps={
    MAX_KEYS:KEY_MAX_HELD,
    clampKeyUses,
    moveWithinGrid,
    placeIntoGrid,
    naturalSlot,
    isBackpackSlot,
    storeKeyCore,
    buildKeyItem,
    takeKeyCore
  };

  /*
   * ドラッグエンジン（段5）。
   *
   * レイド側の従来ドラッグ（game.js）と出撃準備の装備枠ドラッグ
   * （efr_loadout.js）が共有していた作法を1つのエンジンにする:
   *   - pointerdown で source を記録し、閾値（既定10px）を
   *     超えた move で開始する
   *   - 開始時に長押し詳細を止めるため、cancelLongPressOn へ
   *     合成 pointercancel（efrSynthetic 印つき）を dispatch する
   *   - ゴーストは source 要素の clone＋.efrDragGhost、
   *     元要素には .efrDragging、落下先には .efrDropHighlight
   *   - 落下確定は drop(source,target) へ委譲し、実移動は
   *     呼び出し側の既存関数が行う
   *   - ドラッグ成立後の click は suppressMs（既定350ms）抑止
   *
   * options:
   *   root             pointerdown の受け要素（listenOnWindow 時は
   *                    範囲判定にのみ使う）
   *   listenOnWindow   pointerdown を window capture で受ける
   *   capturePointer   開始時に source 要素へポインタ捕捉する
   *   threshold        開始閾値 px
   *   suppressMs       落下後の click 抑止時間
   *   suppressOn       "commit"（確定時のみ抑止。レイド従来作法）/
   *                    "active"（開始したドラッグは常に抑止。
   *                    出撃準備の装備枠ドラッグ従来作法）
   *   swallowUp        ドラッグ成立時の pointerup を飲む（既定true）
   *   retargetOnUp     落下先を pointerup 位置で再計算する
   *   cancelLongPressOn 開始時に合成 pointercancel を送る要素
   *   offsetFromStart  ゴーストのつかみ位置を pointerdown 地点
   *                    基準にする（既定はドラッグ開始地点基準）
   *   enabled()        false の間はドラッグを開始しない
   *   sourceAt(target,event)  {element,...} | null
   *   targetAt(x,y,source,event) {element,...} | null
   *   onBegin(state)   開始直後（長押しキャンセル送信の前）
   *   onMove(state,event)  ドラッグ中の追加処理（自動スクロール等）
   *   onPreDrop(state) 落下直前の後片付け（面固有のハイライト等）
   *   drop(source,target,state)  落下の実処理
   *   onEnd(state,committed)     終了通知
   */
  function createDragEngine(options){
    const opts=isObject(options) ? options : {};
    const root=opts.root || null;
    const threshold=
      Number.isFinite(opts.threshold) ? opts.threshold : 10;
    const suppressMs=
      Number.isFinite(opts.suppressMs) ? opts.suppressMs : 350;
    const suppressOnActive=opts.suppressOn==="active";
    let dragState=null;
    let suppressUntil=0;

    function enabled(){
      return typeof opts.enabled!=="function" ||
        opts.enabled()!==false;
    }

    // 孤児ゴースト掃除：終了イベントを取りこぼしても、
    // 次のドラッグ開始・ポインタダウンで確実に消す
    // （2026-12-15 きりあ実機：アイコンが画面上部に浮いて残る）。
    function sweepGhosts(except){
      document.querySelectorAll(".efrDragGhost").forEach(el=>{
        if(el!==except)el.remove();
      });
    }

    function clearVisuals(st){
      if(st.ghost){
        st.ghost.remove();
        st.ghost=null;
      }
      if(st.source?.element?.classList){
        st.source.element.classList.remove("efrDragging");
      }
      if(st.highlightEl){
        st.highlightEl.classList.remove("efrDropHighlight");
        st.highlightEl=null;
      }
    }

    function beginDrag(st,event){
      st.dragging=true;
      const el=st.source.element;
      const rect=el.getBoundingClientRect();
      // offsetFromStart: つかみ位置を pointerdown 地点基準にする
      // （出撃準備の装備枠ドラッグの従来作法）。
      st.offsetX=
        (opts.offsetFromStart ? st.startX : event.clientX)-
        rect.left;
      st.offsetY=
        (opts.offsetFromStart ? st.startY : event.clientY)-
        rect.top;

      if(typeof opts.onBegin==="function"){
        opts.onBegin(st);
      }

      if(opts.cancelLongPressOn){
        try{
          const cancelEvent=new PointerEvent(
            "pointercancel",
            {bubbles:true,cancelable:true}
          );
          cancelEvent.efrSynthetic=true;
          opts.cancelLongPressOn.dispatchEvent(cancelEvent);
        }catch(_){
          // 合成イベントが作れない環境では長押し側の
          // pointerup 後始末に任せる。
        }
      }

      sweepGhosts(null);
      const ghost=el.cloneNode(true);
      ghost.classList.add("efrDragGhost");
      ghost.removeAttribute("id");
      // clone元の配置指定（grid/absolute/transform等）に引きずられず、
      // ポインタ位置へ固定表示する。見出し・閉じるボタンより
      // 前面に出しすぎない z-index にし、操作は塞がない
      // （pointer-events:none）。
      ghost.style.position="fixed";
      ghost.style.zIndex="1100";
      ghost.style.pointerEvents="none";
      ghost.style.transform="none";
      ghost.style.margin="0";
      ghost.style.width=`${rect.width}px`;
      ghost.style.height=`${rect.height}px`;
      ghost.style.left=`${rect.left}px`;
      ghost.style.top=`${rect.top}px`;
      document.body.appendChild(ghost);
      st.ghost=ghost;

      el.classList.add("efrDragging");

      if(opts.capturePointer){
        try{
          el.setPointerCapture(event.pointerId);
          st.captured=true;
        }catch(_){
          st.captured=false;
        }
      }
    }

    function resolveTarget(st,event){
      if(typeof opts.targetAt!=="function"){
        return null;
      }
      return opts.targetAt(
        event.clientX,event.clientY,st.source,event
      ) || null;
    }

    function onPointerDown(event){
      if(!dragState?.dragging){
        sweepGhosts(null);
      }
      if(dragState){
        return;
      }
      if(typeof event.button==="number" && event.button>0){
        return;
      }
      if(!enabled()){
        return;
      }
      if(typeof opts.sourceAt!=="function"){
        return;
      }
      const source=opts.sourceAt(event.target,event);
      if(!source || !source.element){
        return;
      }
      dragState={
        source,
        pointerId:event.pointerId,
        startX:event.clientX,
        startY:event.clientY,
        dragging:false,
        ghost:null,
        highlightEl:null,
        currentTarget:null,
        offsetX:0,
        offsetY:0,
        captured:false
      };
    }

    function onPointerMove(event){
      const st=dragState;
      if(!st || event.pointerId!==st.pointerId){
        return;
      }
      // 画面遷移・再描画で元要素が消えたらドラッグを畳む。
      if(st.dragging && st.source?.element &&
         !st.source.element.isConnected){
        dragState=null;
        finishDrag(st,false,null);
        return;
      }
      if(!st.dragging){
        if(
          Math.hypot(
            event.clientX-st.startX,
            event.clientY-st.startY
          )<threshold
        ){
          return;
        }
        beginDrag(st,event);
      }

      if(st.ghost){
        st.ghost.style.left=
          `${event.clientX-st.offsetX}px`;
        st.ghost.style.top=
          `${event.clientY-st.offsetY}px`;
      }

      const target=resolveTarget(st,event);
      st.currentTarget=target;
      const targetEl=target?.element || null;
      if(st.highlightEl!==targetEl){
        if(st.highlightEl){
          st.highlightEl.classList.remove("efrDropHighlight");
        }
        st.highlightEl=targetEl;
        if(st.highlightEl){
          st.highlightEl.classList.add("efrDropHighlight");
        }
      }

      if(typeof opts.onMove==="function"){
        opts.onMove(st,event);
      }
      event.preventDefault();
    }

    function finishDrag(st,commit,event){
      if(typeof opts.onPreDrop==="function"){
        opts.onPreDrop(st);
      }
      clearVisuals(st);
      if(suppressOnActive || commit){
        suppressUntil=Date.now()+suppressMs;
      }
      if(commit && typeof opts.drop==="function"){
        const target=
          opts.retargetOnUp && event
            ? resolveTarget(st,event)
            : st.currentTarget;
        opts.drop(st.source,target || null,st);
      }
      if(typeof opts.onEnd==="function"){
        opts.onEnd(st,commit);
      }
    }

    function onPointerUp(event){
      if(event.efrSynthetic){
        return;
      }
      const st=dragState;
      if(!st || event.pointerId!==st.pointerId){
        return;
      }
      dragState=null;
      if(!st.dragging){
        return;
      }
      if(opts.swallowUp!==false){
        event.preventDefault();
        event.stopPropagation();
      }
      let commit=true;
      if(
        !opts.listenOnWindow &&
        root &&
        !st.captured &&
        event.target &&
        !root.contains(event.target)
      ){
        // パネルの外で離した場合は確定させない
        // （レイド側の従来作法: window 側は片付けのみ）。
        commit=false;
      }
      finishDrag(st,commit,event);
    }

    function onPointerCancel(event){
      if(event.efrSynthetic){
        return;
      }
      const st=dragState;
      if(!st || event.pointerId!==st.pointerId){
        return;
      }
      dragState=null;
      if(!st.dragging){
        return;
      }
      finishDrag(st,false,null);
    }

    // 終了イベントを取りこぼす経路（フォーカス喪失・画面遷移・
    // コンテキストメニュー）でもゴーストを残さない。
    function cancelActiveDrag(){
      const st=dragState;
      dragState=null;
      if(st?.dragging){
        finishDrag(st,false,null);
      }
      sweepGhosts(null);
    }
    function onVisibilityChange(){
      if(document.hidden)cancelActiveDrag();
    }

    if(opts.listenOnWindow){
      window.addEventListener("pointerdown",onPointerDown,true);
    }else if(root){
      root.addEventListener("pointerdown",onPointerDown);
    }
    window.addEventListener("blur",cancelActiveDrag);
    window.addEventListener("pagehide",cancelActiveDrag);
    window.addEventListener("contextmenu",cancelActiveDrag,true);
    document.addEventListener(
      "visibilitychange",onVisibilityChange
    );
    window.addEventListener(
      "pointermove",onPointerMove,{capture:true,passive:false}
    );
    window.addEventListener("pointerup",onPointerUp,true);
    window.addEventListener("pointercancel",onPointerCancel,true);

    return {
      suppressActive(){
        return Date.now()<suppressUntil;
      },
      suppressUntil(){
        return suppressUntil;
      },
      active(){
        return !!dragState?.dragging;
      },
      destroy(){
        if(opts.listenOnWindow){
          window.removeEventListener(
            "pointerdown",onPointerDown,true
          );
        }else if(root){
          root.removeEventListener("pointerdown",onPointerDown);
        }
        window.removeEventListener(
          "pointermove",onPointerMove,{capture:true}
        );
        window.removeEventListener("pointerup",onPointerUp,true);
        window.removeEventListener(
          "pointercancel",onPointerCancel,true
        );
        window.removeEventListener("blur",cancelActiveDrag);
        window.removeEventListener("pagehide",cancelActiveDrag);
        window.removeEventListener(
          "contextmenu",cancelActiveDrag,true
        );
        document.removeEventListener(
          "visibilitychange",onVisibilityChange
        );
        sweepGhosts(null);
        if(dragState){
          clearVisuals(dragState);
          dragState=null;
        }
      }
    };
  }

  window.EFRItemUI={
    activationGate,
    doubleTap,
    DOUBLE_TAP_MS,
    cellCore,
    selection,
    registerSurface,
    surface,
    surfaceItems,
    createDragEngine,
    ops:EFRItemOps
  };

  window.EFRItemOps=EFRItemOps;
})();
