/* EFR MATERIAL STACK */
(function(){
  "use strict";

  /* 素材スタックのマージ規則（2026-12-12）。
     弾薬・薬には取得時マージがあったが素材には無く、伐採のたびに
     1〜2個の新しいスタックが並んでいた。素材は上限なしで既存
     スタックへ積み上げる。重量は合計を保ち（既存＋取得分の総重量）、
     グリッド占有は1スタック分だけになる。
     同一判定は倉庫側の素材マージ（appendStashItemToList）と揃え、
     品質・品種・野生由来・売却保護が違うものは混ぜない。 */

  function isMaterial(item){
    return Boolean(item) && item.kind==="material";
  }

  function amountOf(item){
    const amount=Math.floor(Number(item?.amount)||0);
    return amount>0 ? amount : 1;
  }

  function weightOf(item){
    const weight=Number(item?.weight);
    if(Number.isFinite(weight) && weight>0)return weight;
    // 重量未設定の素材は本体の既定（1個0.5）に寄せる。
    return amountOf(item)*0.5;
  }

  function stackKey(item){
    if(!isMaterial(item))return null;
    return [
      String(item.name||""),
      String(item.produceQuality||""),
      String(item.varietyId||""),
      item.wildOrigin ? "wild" : "",
      item.crafted ? "crafted" : "",
      item.sellProtected ? "protected" : ""
    ].join("\u0000");
  }

  function findStack(list,item){
    const key=stackKey(item);
    if(key===null || !Array.isArray(list))return null;
    return list.find(candidate=>
      candidate!==item && stackKey(candidate)===key
    ) || null;
  }

  /* item を list 内の既存スタックへ積む。積めたら true。
     item 自体は list へ追加しない（呼び出し側が捨てる）。 */
  function mergeInto(list,item){
    const existing=findStack(list,item);
    if(!existing)return false;
    existing.amount=amountOf(existing)+amountOf(item);
    existing.weight=
      Math.round((weightOf(existing)+weightOf(item))*100)/100;
    return true;
  }

  /* 既に分かれている同一素材スタックを先頭へ寄せる（整理時）。
     個数・総重量は保存され、占有マスだけが減る。消えた数を返す。 */
  function mergeSplitStacks(list){
    if(!Array.isArray(list))return 0;
    const firstByKey=new Map();
    const dropIndexes=[];
    list.forEach((item,index)=>{
      const key=stackKey(item);
      if(key===null)return;
      const first=firstByKey.get(key);
      if(!first){
        firstByKey.set(key,item);
        return;
      }
      first.amount=amountOf(first)+amountOf(item);
      first.weight=
        Math.round((weightOf(first)+weightOf(item))*100)/100;
      dropIndexes.push(index);
    });
    // 先頭スタックを残し、後方を後ろから取り除く。
    for(let i=dropIndexes.length-1;i>=0;i--){
      list.splice(dropIndexes[i],1);
    }
    return dropIndexes.length;
  }

  const api={
    isMaterial,
    amountOf,
    weightOf,
    stackKey,
    findStack,
    mergeInto,
    mergeSplitStacks
  };

  if(typeof window!=="undefined"){
    window.EFRMaterialStack=api;
  }
  if(typeof module!=="undefined" && module.exports){
    module.exports=api;
  }
})();
