'use strict';
(() => {
const VERSION = '2.7.1';
const DB_NAME = 'mini-expenses-jpy'; // Never rename on ordinary updates.
const DB_VERSION = 1;
// Schema 2 preserves FX fields. Schema 1 is accepted and upgraded without losing JPY records.
const SCHEMA = 2;
const UNC = 'uncategorized';
const MAX_AMOUNT = 99999999;
// Draft arithmetic is addition of nonnegative whole-yen amounts only; no eval.
const MAX_EXPRESSION_LENGTH = 240;
const amountTotal = expression => expression.split('+').reduce((sum, term)=>sum+Number(term||0),0);
const amountReady = expression => /^\d+(?:\+\d+)*\+?$/.test(expression) && Number.isSafeInteger(amountTotal(expression)) && amountTotal(expression)>0 && amountTotal(expression)<=MAX_AMOUNT;
// While waiting for the next operand, keep the preceding operand visible.
const amountCurrent = expression => Number(expression.replace(/\+$/, '').split('+').slice(-1)[0]||0);
const amountExpression = expression => expression.split('+').map(term=>term===''?'':Number(term).toLocaleString('ja-JP')).join(' + ').trimEnd();
const PALETTE = ['#EFA15F','#76A9E0','#AA96D9','#7EBF96','#E78E9A','#65B9BF','#E8C45E','#E79BC4','#E88978','#A0A9B8'];
const PREVIEW = document.documentElement.dataset.preview === 'true';
const $ = (selector, scope=document) => scope.querySelector(selector);
const screen = $('#screen'), nav = $('#nav'), modal = $('#modal'), notice = $('#notice');
const icons = {
 plus:'<path d="M12 5v14M5 12h14"/>', entry:'<rect x="4" y="4" width="16" height="16" rx="5"/><path d="M12 8v8M8 12h8"/>',
 review:'<path d="M4 19h16M7 15v-4m5 4V5m5 10V8"/>', categories:'<rect x="4" y="4" width="6" height="6" rx="1.6"/><rect x="14" y="4" width="6" height="6" rx="1.6"/><rect x="4" y="14" width="6" height="6" rx="1.6"/><rect x="14" y="14" width="6" height="6" rx="1.6"/>',
 gear:'<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"/><path d="m9.5 3-.6 2.5-2 .9-2.3-1.2-2 3.5 2 1.8v2.9l-2 1.8 2 3.5 2.3-1.2 2 .9.6 2.6h4l.6-2.6 2-.9 2.3 1.2 2-3.5-2-1.8v-2.9l2-1.8-2-3.5-2.3 1.2-2-.9-.6-2.5Z"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>', note:'<path d="M4 5h16M4 11h16M4 17h10"/>',
 backspace:'<path d="M8.5 5H19.5Q21 5 21 6.5V17.5Q21 19 19.5 19H8.5L3 12Z"/><path d="M11 9.25L16.5 14.75M16.5 9.25L11 14.75"/>', check:'<path d="m5 12 4 4L19 6"/>',
 left:'<path d="m15 6-6 6 6 6"/>', right:'<path d="m9 6 6 6-6 6"/>', up:'<path d="m6 15 6-6 6 6"/>', down:'<path d="m6 9 6 6 6-6"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>', upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
 file:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 13h8m-8 4h8"/>', shield:'<path d="m12 3 8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6Z"/><path d="m8 12 3 3 5-6"/>',
 cloud:'<path d="M6 18a4 4 0 1 1 .3-8 6 6 0 0 1 11.4-1A4.5 4.5 0 1 1 18 18Z"/>', refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.8 8a7 7 0 0 1 11.6-2L20 9M4 15l2.6 3A7 7 0 0 0 18.2 16"/>', wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M21 10h-6a2 2 0 0 0 0 4h6M15 12h.01"/>'
};
const icon = (name, cls='') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||''}</svg>`;
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const colorOK = c => typeof c==='string' && /^#[0-9a-f]{6}$/i.test(c);
// Preserve hue and saturation; lower HSL lightness by exactly seven percentage points.
function selectedColor(c){
 if(!colorOK(c))c='#A6ADA3';
 const [r,g,b]=c.slice(1).match(/../g).map(x=>parseInt(x,16)/255);
 const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,l=(hi+lo)/2;
 let h=0,s=0;
 if(d){s=d/(1-Math.abs(2*l-1));h=hi===r?((g-b)/d+6)%6:hi===g?(b-r)/d+2:(r-g)/d+4;h*=60;}
 return `hsl(${h.toFixed(4)},${(s*100).toFixed(4)}%,${Math.max(0,l*100-7).toFixed(4)}%)`;
}
const dot = c => `<span class="dot" style="--dot:${colorOK(c)?c:'#A6ADA3'}"></span>`;
const clone = value => JSON.parse(JSON.stringify(value));
const id = () => globalThis.crypto?.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const localDate = (d=new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const thisMonth = () => localDate().slice(0,7);
const shiftMonth = (m,n) => { const [y,mo]=m.split('-').map(Number);return localDate(new Date(y,mo-1+n,1)).slice(0,7); };
const dateOK = s => { if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false; const [y,m,d]=s.split('-').map(Number);return y>=1900&&y<=9999&&localDate(new Date(y,m-1,d))===s; };
const dateLabel = s => s===localDate()?'今天':`${s.slice(0,4)===localDate().slice(0,4)?'':s.slice(0,4)+'/'}${Number(s.slice(5,7))}/${Number(s.slice(8,10))}`;
const money = n => '¥'+Number(n).toLocaleString('ja-JP');
const twd = n => 'NT$'+Number(n).toLocaleString('ja-JP');
const validRate = n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=1000;
const rateText = n=>String(Number(n.toPrecision(9)));
const converted = (n,q)=>q&&validRate(q.rate)?Math.round(n*q.rate):null;
const recordQuote = r=>({rate:r.fxRate,date:r.fxDate,status:r.fxStatus});
const fxFields = (amount,q)=>({originalCurrency:'TWD',originalAmount:amount,fxRate:q.rate,fxDate:q.date,fxStatus:q.status});
const currencyText = r=>r.originalCurrency==='TWD'?twd(r.originalAmount):money(r.amount);
const quoteLabel = q=>q.status==='manual'?'手動匯率':q.status==='estimated'?'暫估匯率':'參考匯率';
let entryCurrency='JPY',fxQuote=null,fxKey='',fxLoading=false,fxToken=0,fxAttempt=0;
const FX_CACHE_KEY='money-fx-twd-jpy-v1';
let fxCache={};
try{if(localStorage.getItem('money-input-currency')==='TWD')entryCurrency='TWD';fxCache=JSON.parse(localStorage.getItem(FX_CACHE_KEY)||'{}')||{};if(typeof fxCache!=='object'||Array.isArray(fxCache))fxCache={};}catch(e){}
function cachedQuote(date,allowEarlier=false){
 const cap=date<localDate()?date:localDate();
 const candidates=Object.entries(fxCache).filter(([key,q])=>dateOK(key)&&q&&validRate(q.rate)&&dateOK(q.date)&&q.date<=cap&&key<=cap&&Number.isFinite(q.fetchedAt)&&(allowEarlier||key===cap)).sort((a,b)=>b[1].date.localeCompare(a[1].date)||b[1].fetchedAt-a[1].fetchedAt);
 if(!candidates.length)return null;
 const [key,q]=candidates[0];return {...q,status:key===cap&&date<=localDate()?'reference':'estimated'};
}
function putQuote(key,q){
 fxCache[key]=q;fxCache=Object.fromEntries(Object.entries(fxCache).filter(([k,v])=>dateOK(k)&&v&&Number.isFinite(v.fetchedAt)).sort((a,b)=>b[1].fetchedAt-a[1].fetchedAt).slice(0,90));
 try{localStorage.setItem(FX_CACHE_KEY,JSON.stringify(fxCache));}catch(e){}
}
async function fetchQuote(date){
 const today=localDate(),target=date>today?today:date;
 const cached=cachedQuote(date);
 if(!navigator.onLine){const q=cachedQuote(date,true);if(q)return {...q,status:'estimated'};throw Error('離線且沒有可用匯率');}
 if(cached&&Date.now()-cached.fetchedAt<(target===today?6*3600000:24*3600000))return cached;
 const end=new Date(target+'T12:00:00Z');end.setUTCDate(end.getUTCDate()-14);
 const from=end.toISOString().slice(0,10);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
 try{
  const url='https://api.frankfurter.dev/v2/rates?base=TWD&quotes=JPY&from='+encodeURIComponent(from)+'&to='+encodeURIComponent(target);
  const response=await fetch(url,{signal:controller.signal,cache:'no-store',credentials:'omit'});if(!response.ok)throw Error('匯率服務暫時無法使用');
  const rows=await response.json();if(!Array.isArray(rows))throw Error('匯率回應格式有誤');
  const row=rows.filter(r=>r&&r.base==='TWD'&&r.quote==='JPY'&&validRate(r.rate)&&dateOK(r.date)&&r.date<=target).sort((a,b)=>b.date.localeCompare(a.date))[0];
  if(!row)throw Error('找不到所選日期的匯率');
  const q={rate:row.rate,date:row.date,status:'reference',fetchedAt:Date.now()};putQuote(target,q);return {...q,status:date>today?'estimated':'reference'};
 }catch(e){const q=cachedQuote(date,true);if(q)return {...q,status:'estimated'};throw e;}finally{clearTimeout(timer);}
}
function ensureEntryQuote(force=false){
 if(entryCurrency!=='TWD')return;
 const date=draft.date;if(fxKey===date&&fxQuote?.status==='manual')return;
 if(!force&&fxKey===date&&(fxLoading||Date.now()-fxAttempt<30000))return;
 const token=++fxToken;fxKey=date;fxAttempt=Date.now();fxLoading=true;
 const cached=cachedQuote(date,true);fxQuote=cached?{...cached,status:'estimated'}:null;syncEntry();
 fetchQuote(date).then(q=>{if(token===fxToken){fxQuote=q;}}).catch(()=>{if(token===fxToken&&!fxQuote)fxQuote=null;}).finally(()=>{if(token===fxToken){fxLoading=false;syncEntry();}});
}
function toggleCurrency(){entryCurrency=entryCurrency==='JPY'?'TWD':'JPY';try{localStorage.setItem('money-input-currency',entryCurrency);}catch(e){}if(entryCurrency==='TWD')ensureEntryQuote();syncEntry();}
// Secondary dialog: edit the quote without moving any existing field or losing form input.
const rateDialog=document.createElement('dialog');rateDialog.className='modal fx-dialog';rateDialog.setAttribute('aria-labelledby','fx-dialog-title');document.body.append(rateDialog);
function openRateEditor(q,date,amount,apply){
 const showAmount=()=>Math.max(0,Number(typeof amount==='function'?amount():amount)||0);
 rateDialog.innerHTML=`<div class="sheet"><div class="sheet-top"><h2 id="fx-dialog-title">調整匯率</h2><button type="button" class="sheet-close" aria-label="取消">${icon('close')}</button></div><form><label class="field fx-rate-equation"><span>1 TWD =</span><input name="rate" aria-label="1 TWD 換算日圓匯率" type="number" inputmode="decimal" min="0.000001" max="1000" step="any" value="${q?esc(rateText(q.rate)):''}" required><span>JPY</span></label><p class="hint">${q?esc(quoteLabel(q)+' · '+q.date):'目前沒有可用匯率，請輸入實際或參考匯率。'}</p><div class="fx-dialog-total"><span>換算後金額</span><strong></strong></div><p class="form-error" hidden></p><button class="primary" type="submit">套用匯率</button></form></div>`;
 const input=$('input',rateDialog),output=$('strong',rateDialog),error=$('.form-error',rateDialog);
 const update=()=>{const value=Number(input.value);output.textContent=validRate(value)?money(Math.round(showAmount()*value)):'—';};input.addEventListener('input',update);update();
 $('.sheet-close',rateDialog).onclick=()=>rateDialog.close();
 $('form',rateDialog).onsubmit=e=>{e.preventDefault();const value=Number(input.value),n=Math.round(showAmount()*value);if(!validRate(value)||n<1||n>MAX_AMOUNT){error.hidden=false;error.textContent='請輸入有效匯率，換算後金額須在日圓記帳上限內。';return;}rateDialog.close();apply({rate:value,date,status:'manual'});};
 rateDialog.showModal();
}

const compact = n => n===0?'0':n>=1000000?(n/1000000).toFixed(n%1000000===0?0:1)+'m':n>=1000?(n/1000).toFixed(n%1000===0?0:1)+'k':String(n);
const sum = list => list.reduce((s,r)=>s+r.amount,0);
const defaultState = () => ({schema:SCHEMA,currency:'JPY',categories:[
 {id:UNC,name:'未分類',color:'#A0A9B8',archived:false},
 {id:'food',name:'餐飲',color:PALETTE[0],archived:false},{id:'transport',name:'交通',color:PALETTE[1],archived:false},
 {id:'shopping',name:'購物',color:PALETTE[2],archived:false},{id:'daily',name:'日用品',color:PALETTE[3],archived:false},
 {id:'fun',name:'娛樂',color:PALETTE[4],archived:false},{id:'other',name:'其他',color:PALETTE[5],archived:false}
],records:[],meta:{lastExport:null}});
function validate(raw) {
 if(!raw||![1,SCHEMA].includes(raw.schema)||raw.currency!=='JPY'||!Array.isArray(raw.categories)||!Array.isArray(raw.records))throw Error('不支援的資料格式或版本。');
 if(raw.categories.length<1||raw.categories.length>500||raw.records.length>200000)throw Error('資料數量超出支援範圍。');
 const keys=new Set(), names=new Set();
 const categories=raw.categories.map(c=>{
  if(!c||typeof c.id!=='string'||! /^[a-zA-Z0-9_-]{1,100}$/.test(c.id)||keys.has(c.id)||typeof c.name!=='string'||!c.name.trim()||c.name.trim().length>20||names.has(c.name.trim())||!colorOK(c.color)||typeof c.archived!=='boolean')throw Error('類別資料有誤，無法還原。');
  keys.add(c.id);names.add(c.name.trim());return {id:c.id,name:c.name.trim(),color:c.color,archived:c.id===UNC?false:c.archived};
 });
 if(!keys.has(UNC))throw Error('缺少未分類類別。');
 const recordIDs=new Set();
 const records=raw.records.map(r=>{
  if(!r||typeof r.id!=='string'||! /^[a-zA-Z0-9_-]{1,100}$/.test(r.id)||recordIDs.has(r.id)||!Number.isSafeInteger(r.amount)||r.amount<=0||r.amount>MAX_AMOUNT||!keys.has(r.categoryId)||!dateOK(r.date)||typeof r.note!=='string'||r.note.length>200||!Number.isSafeInteger(r.createdAt)||r.createdAt<0)throw Error('記帳明細有誤，無法還原。');
  recordIDs.add(r.id);const rec={id:r.id,amount:r.amount,categoryId:r.categoryId,date:r.date,note:r.note,createdAt:r.createdAt};
  if(r.originalCurrency==='TWD'){
   if(!Number.isSafeInteger(r.originalAmount)||r.originalAmount<1||r.originalAmount>MAX_AMOUNT||!validRate(r.fxRate)||!dateOK(r.fxDate)||!['reference','estimated','manual'].includes(r.fxStatus)||Math.round(r.originalAmount*r.fxRate)!==r.amount)throw Error('台幣匯率資料有誤，已停止以保護帳本。');
   Object.assign(rec,{originalCurrency:'TWD',originalAmount:r.originalAmount,fxRate:r.fxRate,fxDate:r.fxDate,fxStatus:r.fxStatus});
  }else if(r.originalCurrency!==undefined&&r.originalCurrency!=='JPY')throw Error('不支援的原始幣別。');
  return rec;
 });
 return {schema:SCHEMA,currency:'JPY',categories,records,meta:{lastExport:typeof raw.meta?.lastExport==='string'?raw.meta.lastExport:null}};
}
let db, state, tab='entry', month=thisMonth(), filter=null, busy=false, toastTimer, waitingWorker=null, applyingUpdate=false, registration=null, storageStatus='unknown', loadFailed=false;
let draft={amount:'',categoryId:UNC,date:localDate(),note:''};
let hiddenAt=0, datePinned=false, settingsReturnTab='entry';
let trendStacked=false,trendView=null,trendJump=null,trendAlignCurrent=false,drag=null,saveFeedbackUntil=0,saveFeedbackTimer=null;
try{trendStacked=localStorage.getItem('money-trend-mode')==='structure';}catch(e){}
const monthIndex=m=>Number(m.slice(0,4))*12+Number(m.slice(5))-1;
const indexMonth=i=>`${String(Math.floor(i/12)).padStart(4,'0')}-${String(i%12+1).padStart(2,'0')}`;
function selectMonth(value){if(!dateOK(value+'-01'))return;month=value;trendJump=month;}
// The timeline can contain gaps in future months, so anchor by actual column, not calendar arithmetic.
function trendGeometry(){
 const el=$('#trend-scroll');if(!el)return null;
 const cols=Array.from(el.querySelectorAll('[data-month]'));if(!cols.length)return null;
 const width=cols[0].getBoundingClientRect().width;
 const step=width+(parseFloat(getComputedStyle(el).columnGap)||0);
 if(!width||!step)return null;
 return {el,cols,width,step,max:Math.max(0,el.scrollWidth-el.clientWidth)};
}
function rememberTrend(){
 const g=trendGeometry();if(!g)return;
 const left=Math.max(0,Math.min(g.max,g.el.scrollLeft));
 const i=Math.min(g.cols.length-1,Math.floor(left/g.step));
 trendView={key:g.cols[i].dataset.month,fraction:left/g.step-i};
}
function positionTrend(){
 const g=trendGeometry();if(!g)return;
 const {el,cols,width,step,max}=g;
 const find=key=>cols.findIndex(col=>col.dataset.month===key);
 const nearest=key=>{const i=find(key);if(i>=0)return i;const next=cols.findIndex(col=>col.dataset.month>key);return next<0?cols.length-1:Math.max(0,next-1);};
 let left=max;
 if(trendView)left=(nearest(trendView.key)+trendView.fraction)*step;
 left=Math.max(0,Math.min(max,left));
 if(trendAlignCurrent){
  // Keep the current month at the right edge of the initial six-month window.
  left=(nearest(thisMonth())*step+width)-el.clientWidth;
  trendAlignCurrent=false;trendJump=null;
 }else if(trendJump){
  const x=nearest(trendJump)*step;
  if(x<left-.5||x+width>left+el.clientWidth+.5)left=x-2*step;
  trendJump=null;
 }
 el.scrollLeft=Math.max(0,Math.min(max,left));rememberTrend();
}
function feedbackActive(){return Date.now()<saveFeedbackUntil&&!draft.amount;}
function showSaveFeedback(){saveFeedbackUntil=Date.now()+1300;clearTimeout(saveFeedbackTimer);saveFeedbackTimer=setTimeout(()=>{saveFeedbackUntil=0;syncEntry();},1330);}

// Decorative feedback only: run once after the local write succeeds, never on render/sync.
function playSaveCoin(){
 const wrap=$('#save-motion');
 if(tab!=='entry'||!wrap||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 wrap.querySelector('.save-coin')?.remove();
 const coin=document.createElement('span');coin.className='save-coin';coin.setAttribute('aria-hidden','true');
 const symbol='<svg viewBox="0 0 100 100" width="25" height="25" aria-hidden="true"><path d="M26 20 L50 47 L74 20 M50 47 V82 M27 48 H73 M27 66 H73" stroke="#FFFDF5" stroke-width="10.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
 const edge=Array.from({length:48},(_,i)=>`<span class="save-coin-facet" style="transform:rotateZ(${i*7.5}deg) translateY(-15.9px) rotateX(90deg)"></span>`).join('');
 coin.innerHTML=`<span class="save-coin-spin"><span class="save-coin-edge">${edge}</span><span class="save-coin-face save-coin-front">${symbol}</span><span class="save-coin-face save-coin-back">${symbol}</span></span>`;
 coin.addEventListener('animationend',e=>{if(e.target===coin)coin.remove();});
 wrap.appendChild(coin);
 setTimeout(()=>coin.remove(),700);
}

const categoryOf=(key)=>state.categories.find(c=>c.id===key)||state.categories.find(c=>c.id===UNC);
function notify(text,error=false){clearTimeout(toastTimer);notice.textContent=text;notice.className='notice'+(error?' error':'');notice.hidden=false;toastTimer=setTimeout(()=>notice.hidden=true,error?5500:2300);}
function openDB(){return new Promise((resolve,reject)=>{
 if(!window.indexedDB){reject(Error('此瀏覽器不支援本機資料庫。'));return;}
 const req=indexedDB.open(DB_NAME,DB_VERSION);
 req.onupgradeneeded=()=>{ const d=req.result;if(!d.objectStoreNames.contains('ledger'))d.createObjectStore('ledger'); };
 req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('請先關閉其他 Money 視窗再重新開啟。'));
 req.onsuccess=()=>{db=req.result;db.onversionchange=()=>{db.close();loadFailed=true;failScreen('資料庫需要更新，請關閉此視窗並重新開啟。');};resolve();};
 });}
// All updates read the latest ledger inside one read/write transaction and commit atomically.
// A failed transaction does not change the existing ledger; only a committed write updates the UI.
function transaction(transform){return new Promise((resolve,reject)=>{
 if(PREVIEW){try{const base=clone(state||defaultState());resolve(validate(transform(base)||base));}catch(e){reject(e);}return;}
 let next, problem;
 const tx=db.transaction('ledger','readwrite'), store=tx.objectStore('ledger'), req=store.get('current');
 req.onsuccess=()=>{try{ const base=req.result===undefined?defaultState():validate(req.result);next=validate(transform(base)||base);store.put(next,'current');}catch(e){problem=e;tx.abort();}};
 tx.oncomplete=()=>resolve(next);tx.onabort=()=>reject(problem||tx.error||Error('資料未能儲存。'));tx.onerror=()=>{};
 });}

// Cloud metadata is a separate key in the EXISTING ledger store. No schema migration or clearing.
const CLOUD_KEY='cloud-sync-v2';
let cloudMeta=null, cloudConn=null, cloudUser=null, cloudLoading=false, cloudAuthReady=false;
let cloudRunning=false, cloudSigning=false, cloudTimer=null, cloudError='', cloudConflict=null, cloudVerified=false, cloudRefresh=false;
function cloudRead(){return new Promise((resolve,reject)=>{
 const tx=db.transaction('ledger','readonly'),st=tx.objectStore('ledger'),a=st.get('current'),b=st.get(CLOUD_KEY);
 tx.oncomplete=()=>{try{resolve({data:validate(a.result),meta:b.result||null});}catch(e){reject(e);}};tx.onabort=()=>reject(tx.error||Error('讀取同步狀態失敗。'));tx.onerror=()=>{};
});}
function cloudApply(before,result,uid){return new Promise((resolve,reject)=>{
 const tx=db.transaction('ledger','readwrite'),st=tx.objectStore('ledger'),a=st.get('current'),b=st.get(CLOUD_KEY);let data,meta,problem;
 let count=0;const ready=()=>{if(++count!==2)return;try{
  const now=validate(a.result), currentMeta=b.result||null;
  if((currentMeta?.owner||null)!==(before.meta?.owner||null)||(currentMeta?.revision||0)!==(before.meta?.revision||0))throw Error('另一個視窗正在同步，稍後會重試。');
  if(cloudUser?.uid!==uid)throw Error('登入狀態改變，已保留本機資料。');
  // Rebase changes typed while the network transaction was in flight; never drop a new local entry.
  data=MoneySync.same(now,before.data)?clone(result.data):MoneySync.merge(before.data,now,result.data,'local').data;
  data.meta.lastExport=now.meta.lastExport;data=validate(data);
  meta={owner:uid,revision:result.revision,base:result.data,lastSync:new Date().toISOString()};
  st.put(data,'current');st.put(meta,CLOUD_KEY);
 }catch(e){problem=e;tx.abort();}};a.onsuccess=ready;b.onsuccess=ready;
 tx.oncomplete=()=>resolve({data,meta});tx.onabort=()=>reject(problem||tx.error||Error('本機同步狀態未能保存。'));tx.onerror=()=>{};
});}
function cloudPending(){return !!state&&(!cloudMeta?.base||!MoneySync.same(state,cloudMeta.base));}
function cloudStatus(){
 if(PREVIEW)return '預覽模式';
 if(cloudError)return cloudError;
 if(cloudLoading||cloudSigning)return '正在連接 Google…';
 if(!navigator.onLine)return cloudPending()?'離線 · 本機已儲存，等待同步':'離線 · 已保留上次同步資料';
 if(!cloudUser)return cloudAuthReady?'尚未登入 · 本機儲存':'尚未連線 · 本機儲存';
 if(cloudRunning)return '正在同步…';
 if(cloudPending())return '本機已儲存 · 等待同步';
 if(!cloudVerified)return '等待確認雲端資料';
 return '雲端已同步';
}
function cloudUI(){
 const label=$('#cloud-status');if(label){label.textContent=cloudStatus();label.dataset.status=cloudError?'error':cloudVerified&&!cloudPending()&&navigator.onLine?'ok':'pending';}
 if(tab==='settings'&&!modal.open&&!busy&&!screen.contains(document.activeElement))render();
 else if(tab==='settings'&&!modal.open&&!busy){const active=document.activeElement;if(!['INPUT','TEXTAREA','SELECT'].includes(active?.tagName)){render();}}
}
function cloudSettings(){
 const status=esc(cloudStatus()),email=cloudUser?.email?esc(cloudUser.email):'';
 const last=cloudMeta?.lastSync?esc(new Date(cloudMeta.lastSync).toLocaleString('zh-TW')):'尚未成功同步';
 return `<h2 class="block-title">帳號與雲端同步</h2><div class="panel cloud-panel"><div class="cloud-detail"><span class="cloud-indicator ${cloudVerified&&!cloudPending()&&navigator.onLine&&!cloudError?'ok':''}"></span><div><strong>${status}</strong>${email?`<p>${email}</p>`:''}<p>上次成功同步：${last}</p></div></div>${cloudUser?settingRow('refresh','立即同步','合併本機及雲端記帳','cloud-now',cloudRunning||cloudSigning):settingRow('cloud','使用 Google 帳號登入','登入後自動同步所有記帳及類別','cloud-login',cloudLoading||cloudSigning)}${cloudConflict?settingRow('shield','處理同步衝突','請先匯出備份，再選擇衝突項目的版本','cloud-conflict'):''}${cloudUser?settingRow('close','登出 Google','本機資料保留，暫停同步','cloud-logout',cloudRunning||cloudSigning):''}</div><p class="hint">只有已成功同步的資料才能在重新安裝後找回。離線仍可記帳；網路恢復且 App 開啟時自動同步。建議繼續保留 JSON 備份。</p>`;
}
function cloudMessage(e){
 const code=e?.code||'';
 if(code==='money/conflict')return e.message;
 if(code==='permission-denied'||code==='firestore/permission-denied')return '同步權限不足：請確認登入的是安全規則中指定的 Gmail。';
 if(code==='auth/popup-blocked'||code==='auth/popup-closed-by-user'||code==='auth/cancelled-popup-request')return 'Google 登入視窗被關閉或阻擋，請重試。';
 if(code==='auth/unauthorized-domain')return '此網域未在 Firebase Authentication 授權。';
 if(code==='auth/operation-not-allowed')return '請先在 Firebase 啟用 Google 登入。';
 if(code==='unavailable'||code==='deadline-exceeded'||code==='auth/network-request-failed')return '網路或雲端暫時無法連線，本機資料仍保留。';
 if(code==='resource-exhausted')return 'Firebase 免費用量暫時達上限，本機資料仍保留。';
 return e?.message?String(e.message).slice(0,200):'同步未完成，本機資料仍保留。';
}
async function initCloud(){
 if(PREVIEW||cloudConn||cloudLoading||!navigator.onLine)return;
 cloudLoading=true;cloudUI();
 try{cloudConn=await MoneySync.connect();cloudConn.listen(user=>{cloudUser=user;cloudAuthReady=true;cloudVerified=false;cloudError='';cloudConflict=null;cloudUI();if(user)scheduleCloud(50);});}
 catch(e){cloudError='無法載入 Google 雲端服務，請連網後重試。';}
 finally{cloudLoading=false;cloudUI();}
}
function scheduleCloud(delay=900){
 if(PREVIEW)return;clearTimeout(cloudTimer);
 if(!cloudUser||!navigator.onLine||document.hidden){cloudUI();return;}
 cloudTimer=setTimeout(()=>syncCloud(),delay);
}
async function loginCloud(){
 if(PREVIEW||cloudSigning)return;
 if(!navigator.onLine){notify('請先連上網路再登入。',true);return;}
 if(!cloudConn){cloudError='';await initCloud();if(cloudConn)notify('Google 登入已就緒，請再點一次登入。');return;}
 cloudSigning=true;cloudError='';cloudUI();
 try{await cloudConn.login();notify('Google 登入成功，正在確認雲端帳本。');}
 catch(e){cloudError=cloudMessage(e);notify(cloudError,true);}
 finally{cloudSigning=false;cloudUI();if(cloudUser)scheduleCloud(50);}
}
async function logoutCloud(){
 if(!cloudConn||cloudRunning||cloudSigning)return;
 if(!window.confirm('登出後會停止雲端同步，但本機記帳仍保留。尚未同步的資料可能無法在其他裝置取回。確定登出？'))return;
 cloudSigning=true;clearTimeout(cloudTimer);try{await cloudConn.logout();cloudVerified=false;notify('已登出，本機資料保留。');}catch(e){notify(cloudMessage(e),true);}finally{cloudSigning=false;cloudUI();}
}
async function syncCloud(preference=null,manual=false){
 if(!cloudConn||!cloudUser||!navigator.onLine||PREVIEW){if(manual)notify('請先連上網路並登入 Google。',true);return;}
 if(cloudRunning||cloudSigning||loadFailed)return;
 if(busy||modal.open){scheduleCloud(1200);return;}
 if(cloudConflict&&!preference)return;
 cloudRunning=true;cloudError='';cloudVerified=false;cloudUI();const user=cloudUser;
 const run=async()=>{
  const before=await cloudRead();cloudMeta=before.meta;
  const result=await MoneySync.exchange(cloudConn,user,before.data,before.meta,defaultState,validate,preference);
  const applied=await cloudApply(before,result,user.uid);
  // Read the current ledger after applying, in case a local save has just committed.
  const latest=await cloudRead();state=latest.data;cloudMeta=latest.meta;
  cloudVerified=true;cloudConflict=null;cloudError='';cloudRefresh=true;
  if(!modal.open&&!busy&&!['entry-note','entry-date','review-month'].includes(document.activeElement?.id)){render();cloudRefresh=false;}else syncEntry();
  if(manual)notify(cloudPending()?'已合併，尚有新記帳等待同步。':'雲端同步完成。');
 };
 try{if(navigator.locks?.request)await navigator.locks.request('money-ledger-cloud-v2',run);else await run();}
 catch(e){cloudVerified=false;cloudError=cloudMessage(e);cloudConflict=e.code==='money/conflict'?e.conflicts:null;if(manual||cloudConflict)notify(cloudError,true);}
 finally{cloudRunning=false;cloudUI();if(!cloudError&&cloudPending())scheduleCloud(700);}
}
function showCloudConflict(){
 if(!cloudConflict)return;
 const descriptions=cloudConflict.slice(0,20).map(c=>{const describe=x=>!x?'（已刪除）':c.type==='支出'?`${esc(x.date)} · ${money(x.amount)}${x.note?' · '+esc(x.note):''}`:esc(x.name);return `<p class="hint">${esc(c.type)}：本機 ${describe(c.local)}<br>雲端 ${describe(c.remote)}</p>`;}).join('');
 sheet('處理同步衝突',`<p class="subtext">${cloudConflict.length} 個項目在兩端都有不同變更。未衝突項目仍會合併。請先匯出完整備份；以下選擇僅適用於衝突項目。</p>${descriptions}${cloudConflict.length>20?'<p class="hint">另有其他衝突項目。</p>':''}<button class="primary" data-action="cloud-keep-local">衝突項目保留本機版本</button><button class="secondary" data-action="cloud-keep-remote">衝突項目保留雲端版本</button><button class="secondary" data-action="close-modal">取消，稍後處理</button>`);
}
window.addEventListener('online',()=>{if(!cloudConn)initCloud();else scheduleCloud(100);cloudUI();ensureEntryQuote(true);});
window.addEventListener('offline',()=>{cloudVerified=false;cloudUI();});
setInterval(()=>{if(!PREVIEW&&!document.hidden&&navigator.onLine&&state){if(!cloudConn)initCloud();else if(cloudUser&&!cloudRunning&&!cloudConflict)scheduleCloud(100);}},60000);

function readState(){return new Promise((resolve,reject)=>{
 if(PREVIEW){resolve(state);return;}
 const tx=db.transaction('ledger','readonly'),req=tx.objectStore('ledger').get('current');
 req.onsuccess=()=>{try{if(req.result===undefined)throw Error('找不到資料庫。');resolve(validate(req.result));}catch(e){reject(e);}};req.onerror=()=>reject(req.error);
 });}
async function commit(transform){if(busy||loadFailed)return false;busy=true;const activeSubmit=$('button[type=submit]',modal);if(activeSubmit)activeSubmit.disabled=true;const save=$('#save');if(save)save.disabled=true;
 try{state=await transaction(transform);if(!PREVIEW)scheduleCloud();return true;}catch(e){notify(e.message||'儲存失敗，請重試。',true);return false;}finally{busy=false;if(activeSubmit)activeSubmit.disabled=false;syncEntry();}}
function failScreen(msg){screen.className='screen';nav.hidden=true;screen.innerHTML=`<div class="loading"><strong>Money</strong><p>${esc(msg)}</p><button class="secondary" data-action="reload">重新開啟</button><p>未自動清除任何既有資料。</p></div>`;}
const iconButton=(ico,action,label,disabled=false)=>`<button class="icon-btn" data-action="${action}" aria-label="${esc(label)}" ${disabled?'disabled':''}>${icon(ico)}</button>`;
const heading=(name,subtitle,action='settings')=>`<header class="top"><div><h1 class="page-title">${name}</h1><p class="eyebrow">${subtitle}</p></div>${action==='settings'?iconButton('gear','settings','設定'):iconButton('close','close-settings','返回上一頁')}</header>`;
function updateBanner(){return waitingWorker?`<div class="update-banner"><span>新版已準備好，資料會保留。</span><button data-action="update">更新 App</button></div>`:'';}
function render(){
 if(!state||loadFailed)return;if(drag){cloudRefresh=true;return;}
 const sameReview=tab==='review'&&screen.classList.contains('review')&&!!$('#review-month');
 if($('#trend-scroll'))rememberTrend();
 screen.className='screen '+tab;
 const prefix=(PREVIEW?'<div class="preview-banner">試用預覽 · 資料只留在這次開啟的畫面</div>':'')+updateBanner();
 if(sameReview){
  // Safari can fire change while the native wheel is open. Do not replace, detach or refocus it.
  const temp=document.createElement('template');temp.innerHTML=reviewHTML();
  const label=$('#review-month-label');label.textContent=$('#review-month-label',temp.content).textContent;
  const picker=$('#review-month');if(picker.value!==month)picker.value=month;
  for(const a of ['prev-month','next-month'])$(`[data-action="${a}"]`,screen).disabled=$(`[data-action="${a}"]`,temp.content).disabled;
  const banner=$('.update-banner',screen);if(banner)banner.remove();if(waitingWorker){const b=document.createElement('template');b.innerHTML=updateBanner();screen.insertBefore(b.content,$('.top',screen));}
  $('#review-content').innerHTML=$('#review-content',temp.content).innerHTML;
 }else screen.innerHTML=prefix+(tab==='entry'?entryHTML():tab==='review'?reviewHTML():tab==='categories'?categoriesHTML():settingsHTML());
 nav.hidden=false;nav.innerHTML=[['entry','記帳'],['review','月覽'],['categories','類別']].map(([key,label])=>`<button class="nav-btn" data-tab="${key}" ${tab===key?'aria-current="page"':''}>${icon(key)}<span>${label}</span></button>`).join('');
 syncEntry();if(tab==='review')positionTrend();
}
function entryHTML(){
 const active=state.categories.filter(c=>!c.archived);if(!active.some(c=>c.id===draft.categoryId))draft.categoryId=UNC;
 const dayRecords=state.records.filter(r=>r.date===draft.date);
 return `<header class="top"><div><h1 class="page-title">記帳本</h1><p class="eyebrow" id="cloud-status" data-status="${cloudError?'error':cloudVerified&&!cloudPending()&&navigator.onLine?'ok':'pending'}">${esc(cloudStatus())}</p></div><div class="top-actions"><div class="date-controls"><label class="date-chip">${icon('calendar')}<span id="date-label">${esc(dateLabel(draft.date))}</span><input id="entry-date" aria-label="記帳日期" type="date" min="1900-01-01" max="9999-12-31" value="${esc(draft.date)}"></label></div>${iconButton('gear','settings','設定')}</div></header>
 <div class="amount"><div class="amount-label" id="amount-label"><button type="button" class="currency-toggle" id="currency-toggle" data-action="currency" aria-label="切換日圓及台幣">JPY</button><span class="amount-formula" id="amount-formula">支出金額</span><span class="amount-result" id="amount-result" hidden></span></div><div id="amount-box" class="amount-display"><span class="yen" id="currency-symbol">¥</span><output id="amount" aria-live="polite">0</output><span id="fx-converted" class="fx-converted" hidden></span></div></div>
 <div class="section-label"><span>消費類別</span></div><div class="cat-grid" aria-label="消費類別">${active.map(c=>`<button class="cat-chip" data-cat="${esc(c.id)}" aria-pressed="${c.id===draft.categoryId}" style="--selected:${selectedColor(c.color)}" title="${esc(c.name)}">${dot(c.color)}<span>${esc(c.name)}</span></button>`).join('')}<button class="cat-chip add" data-action="add-category">＋ 新增</button></div>
 <label class="note-wrap">${icon('note')}<input id="entry-note" type="text" maxlength="200" autocomplete="off" aria-label="備註" placeholder="新增備註" value="${esc(draft.note)}"></label>
 <div class="key-area"><div class="keypad" aria-label="數字鍵盤">${['1','2','3','4','5','6','7','8','9','+','0','back'].map(k=>`<button class="key ${k==='+'||k==='back'?'mod':''}" data-key="${k}" ${k==='back'?'aria-label="刪除末位"':k==='+'?'aria-label="加法"':''}>${k==='back'?icon('backspace'):k}</button>`).join('')}</div><div id="save-motion" class="save-motion"><button id="save" class="primary save" data-action="save">記帳</button></div><p id="day-summary" class="today-line" data-date="${draft.date}">${esc(draft.date===localDate()?'今日':dateLabel(draft.date))}已記帳 ${dayRecords.length} 筆　·　${money(sum(dayRecords))}</p></div>`;
}
function syncEntry(){if(tab!=='entry')return;const out=$('#amount');if(!out)return;const total=amountTotal(draft.amount),current=amountCurrent(draft.amount),calculating=draft.amount.includes('+');out.value=current.toLocaleString('ja-JP');out.textContent=out.value;const box=$('#amount-box'),isTWD=entryCurrency==='TWD';box.classList.toggle('long',String(current).length>=7);box.classList.toggle('is-twd',isTWD);box.classList.toggle('fx-long',isTWD&&(String(current).length>=6||String(converted(total,fxKey===draft.date?fxQuote:null)||0).length>=7));$('#currency-symbol').textContent=isTWD?'NT$':'¥';const currencyButton=$('#currency-toggle');currencyButton.textContent=(isTWD?'🇹🇼 TWD':'🇯🇵 JPY')+' ▾';currencyButton.setAttribute('aria-label','目前 '+entryCurrency+'，點擊切換幣別');const fxEl=$('#fx-converted'),q=fxKey===draft.date?fxQuote:null;fxEl.hidden=!isTWD;if(isTWD){const value=converted(total,q);fxEl.textContent=value===null?(fxLoading?'匯率載入中…':'匯率待設定'):(calculating?'合計 ':'')+'≈ '+money(value)+(q.status==='estimated'?'*':'');fxEl.title=q?quoteLabel(q)+' '+rateText(q.rate)+' · '+q.date+(q.status==='estimated'?'（* 暫估，可於明細編輯）':''):'無可用匯率時，記帳前可手動輸入';fxEl.setAttribute('aria-label',fxEl.textContent+' '+fxEl.title);fxEl.title=fxEl.getAttribute('aria-label');}
 const amountLabel=$('#amount-label'),formulaEl=$('#amount-formula'),resultEl=$('#amount-result');if(amountLabel&&formulaEl&&resultEl){const formula=calculating?amountExpression(draft.amount):'支出金額',result=calculating?'= '+total.toLocaleString('ja-JP'):'';if(formulaEl.textContent!==formula)formulaEl.textContent=formula;if(resultEl.textContent!==result)resultEl.textContent=result;resultEl.hidden=!calculating;amountLabel.title=calculating?formula+' '+result:'';amountLabel.classList.toggle('calculation',calculating);if(calculating)formulaEl.scrollLeft=formulaEl.scrollWidth;}const saveBtn=$('#save');const feedback=feedbackActive();saveBtn.disabled=busy||loadFailed||!amountReady(draft.amount);saveBtn.classList.toggle('saved',feedback);const labelText=feedback?'✓ 已記帳':'記帳';if(saveBtn.textContent!==labelText)saveBtn.textContent=labelText;screen.querySelectorAll('[data-cat]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cat===draft.categoryId)));const label=$('#date-label');if(label)label.textContent=dateLabel(draft.date);const dateInput=$('#entry-date');if(dateInput&&dateInput.value!==draft.date)dateInput.value=draft.date;const summary=$('#day-summary');if(summary){const list=state.records.filter(r=>r.date===draft.date);summary.dataset.date=draft.date;summary.textContent=`${draft.date===localDate()?'今日':dateLabel(draft.date)}已記帳 ${list.length} 筆　·　${money(sum(list))}`;}}
function trendHTML(){
 const current=thisMonth();const right=monthIndex(current);let left=Math.max(monthIndex('1900-01'),right-5);
 if(month<=current)left=Math.min(left,monthIndex(month));
 const byMonth=new Map(),used=new Set();
 for(const r of state.records){const key=r.date.slice(0,7);if(key<=current)left=Math.min(left,monthIndex(key));let b=byMonth.get(key);if(!b){b={total:0,cats:new Map()};byMonth.set(key,b);}b.total+=r.amount;b.cats.set(r.categoryId,(b.cats.get(r.categoryId)||0)+r.amount);used.add(r.categoryId);}
 // Historical months are continuous; only future months with actual records are shown.
 const months=Array.from({length:right-left+1},(_,i)=>indexMonth(left+i)).concat([...byMonth.keys()].filter(key=>key>current).sort());
 const totals=months.map(key=>{const b=byMonth.get(key);return filter?b?.cats.get(filter)||0:b?.total||0;});
 const max=totals.reduce((m,v)=>Math.max(m,v),1);const stacked=trendStacked&&!filter;const color=filter?categoryOf(filter).color:null;
 return `<h2 class="block-title trend-title"><span>每月支出趨勢${filter?`<small class="trend-category" style="color:${selectedColor(color)}">${esc(categoryOf(filter).name)}</small>`:''}</span>${filter?'':`<button type="button" class="trend-switch" data-action="toggle-trend" role="switch" aria-checked="${trendStacked}" aria-label="顯示各類別支出結構" title="切換總額與結構模式"><span></span></button>`}</h2>
 <div class="panel trend-panel"><div class="trend-scroll" id="trend-scroll" aria-label="每月支出趨勢，左右滑動瀏覽月份" tabindex="0">${months.map((key,i)=>{const b=byMonth.get(key);const amount=totals[i];const segments=stacked&&amount?state.categories.map(c=>({c,v:b?.cats.get(c.id)||0})).filter(x=>x.v>0):[];return `<button type="button" class="trend-col ${key===month?'active':''}" data-month="${key}" aria-label="${key} ${money(amount)}" ${key===month?'aria-current="true"':''}><div class="trend-val">${compact(amount)}</div><div class="trend-track"><div class="trend-bar ${stacked?'stacked':''}" style="height:${amount?Math.max(1,amount/max*100):0}%;${amount?'':'min-height:0;'}${color?'background:'+color+';':''}">${segments.map(({c,v},j)=>`<span class="trend-segment" style="flex:${v} 1 0;background:${c.color};${j?'box-shadow:inset 0 -1px 0 #fff;':''}"></span>`).join('')}</div></div><span class="trend-month">${Number(key.slice(5))}月</span><span class="trend-year">${key.slice(0,4)}</span></button>`;}).join('')}</div>${stacked&&used.size?`<div class="trend-legend" aria-label="類別圖例">${state.categories.filter(c=>used.has(c.id)).map(c=>`<span>${dot(c.color)}${esc(c.name)}</span>`).join('')}</div>`:''}</div>`;
}
function reviewHTML(){
 const records=state.records.filter(r=>r.date.startsWith(month)).sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt||b.id.localeCompare(a.id));const total=sum(records), prior=sum(state.records.filter(r=>r.date.startsWith(shiftMonth(month,-1))));const [y,m]=month.split('-').map(Number);
 if(filter&&!state.categories.some(c=>c.id===filter))filter=null;
 const groups=state.categories.map(c=>({...c,total:sum(records.filter(r=>r.categoryId===c.id))})).filter(c=>c.total>0||c.id===filter).sort((a,b)=>b.total-a.total);
 const visible=filter?records.filter(r=>r.categoryId===filter):records;
 const days=[...new Set(visible.map(r=>r.date))];
 const comparison=prior?`${total>=prior?'+':'−'}${Math.abs(Math.round((total-prior)/prior*100))}% 較上月`:'上月無支出記錄';
 return `${heading('月覽','MONTHLY OVERVIEW')}<div class="month-nav">${iconButton('left','prev-month','上個月',month<='1900-01')}<label class="month-select"><span id="review-month-label">${y} 年 ${m} 月</span><input aria-label="選擇月份" id="review-month" type="month" min="1900-01" max="9999-12" value="${month}"></label>${iconButton('right','next-month','下個月',month>='9999-12')}</div><div id="review-content">
 <section class="summary"><div class="caption">本月總支出</div><div class="summary-total">${money(total)}</div><div class="summary-bottom"><span>共 ${records.length} 筆記錄</span><span>${comparison}</span></div><div class="summary-bar" role="img" aria-label="分類支出比例">${total?groups.filter(c=>c.total>0).map(c=>`<span style="width:${100*c.total/total}%;background:${c.color}"></span>`).join(''):''}</div></section>
 <h2 class="block-title">花在哪裡</h2><div class="panel spend-groups">${groups.length?groups.map(c=>`<button class="spend-row" data-filter="${esc(c.id)}" aria-pressed="${filter===c.id}" style="--selected:${selectedColor(c.color)}"><span class="spend-name">${dot(c.color)}<span class="spend-label">${esc(c.name)}${c.archived?' <small>（已封存）</small>':''}</span></span><span class="spend-amount">${money(c.total)}</span><span class="spend-close" aria-hidden="true">${filter===c.id?icon('close'):''}</span></button>`).join(''):`<div class="empty">${icon('wallet')}這個月還沒有記帳資料</div>`}</div>
 ${trendHTML()}
 <h2 class="block-title">記帳明細 ${filter?`<button class="filter-clear" data-action="clear-filter" style="--selected:${selectedColor(categoryOf(filter).color)}">${esc(categoryOf(filter).name)} ×</button>`:''}</h2>${days.length?days.map(day=>{const list=visible.filter(r=>r.date===day);return `<div class="day-title"><span>${esc(dateLabel(day))}</span><span>${money(sum(list))}</span></div><div class="panel">${list.map(r=>{const c=categoryOf(r.categoryId);return `<button class="item" data-record="${esc(r.id)}"><span class="item-main">${dot(c.color)}<span><span class="item-title">${esc(c.name)}</span>${r.originalCurrency==='TWD'&&!r.note?` <span class="fx-record-inline">${esc(twd(r.originalAmount)+(r.fxStatus==='estimated'?'*':''))}</span>`:''}${r.note?`<span class="item-meta ${r.originalCurrency==='TWD'?'fx-record-meta':''}" style="display:block">${esc([r.originalCurrency==='TWD'?twd(r.originalAmount)+(r.fxStatus==='estimated'?'*':''):'',r.note].filter(Boolean).join(' · '))}</span>`:''}</span></span><span class="item-right">${money(r.amount)}</span>${icon('right','chev')}</button>`;}).join('')}</div>`;}).join(''):`<div class="panel"><div class="empty">${filter?'本月沒有此類別的記帳明細。':'尚無明細，開始記下第一筆支出吧。'}</div></div>`}</div>`;
}
function categoriesHTML(){
 const active=state.categories.filter(c=>!c.archived), archived=state.categories.filter(c=>c.archived);const count=key=>state.records.filter(r=>r.categoryId===key).length;
 const row=c=>`<div class="item category-row" data-category-row="${esc(c.id)}"><button class="cat-name-btn" data-editcat="${esc(c.id)}">${dot(c.color)}<span><span class="item-title">${esc(c.name)}</span><span class="item-meta" style="display:block">${count(c.id)} 筆記錄</span></span></button>${!c.archived?`<button type="button" class="drag-handle" data-drag="${esc(c.id)}" aria-label="拖曳排序 ${esc(c.name)}，鍵盤可使用上下方向鍵" title="拖曳排序"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6 H20 M4 12 H20 M4 18 H20"/></svg></button>`:''}</div>`;
 return `${heading('我的類別','YOUR CATEGORIES')}<p class="subtext">按照自己的消費習慣，新增、改名或排序。修改類別會同步反映在過去的記帳明細。</p><div class="action-row"><button class="primary" data-action="add-category">${icon('plus')} 新增類別</button></div><h2 class="block-title">使用中 <small>${active.length} 個類別</small></h2><div class="panel cat-manager">${active.map(row).join('')}</div>${archived.length?`<h2 class="block-title">已封存 <small>歷史記錄仍保留</small></h2><div class="panel">${archived.map(row).join('')}</div>`:''}<p class="hint">不再使用的類別可以封存，歷史記帳仍保留。沒有記帳紀錄的類別可以永久刪除。</p>`;
}
function settingRow(ico,title,desc,action,disabled=false){return `<button class="item setting-row" data-action="${action}" ${disabled?'disabled':''}><span class="item-main"><span class="setting-icon">${icon(ico)}</span><span><span class="item-title">${title}</span><span class="item-meta" style="display:block">${desc}</span></span></span>${icon('right','chev')}</button>`;}
function settingsHTML(){const stat=storageStatus==='granted'?'瀏覽器已授予持久儲存':storageStatus==='denied'?'尚未授予，請定期備份':'視瀏覽器支援而定';return `${heading('設定','PREFERENCES','entry')}${cloudSettings()}<h2 class="block-title">資料與備份</h2><div class="panel">${settingRow('download','匯出完整備份','JSON · 記帳資料及所有類別','backup')}${settingRow('upload','還原備份','讀取 JSON 檔案，確認後取代目前帳本','restore')}${settingRow('file','匯出 CSV','Excel / Numbers 可開啟','csv')}</div><p class="hint">${state.records.length} 筆支出 · ${state.categories.length} 個類別<br>${state.meta.lastExport?'最近匯出：'+esc(state.meta.lastExport):'尚未匯出過完整備份'}<br>備份請存到 iCloud Drive 或其他安全的位置。JSON 才能完整還原，CSV 適合整理分析。</p><h2 class="block-title">本機儲存</h2><div class="panel">${settingRow('shield','申請持久儲存',stat,'persist',PREVIEW||!navigator.storage?.persist)}</div><p class="hint">未登入時僅在本機儲存。登入後將帳本同步至你的 Firebase 帳號，沒有廣告或 Analytics。換手機或刪除 App 前請先確認已同步並備份。</p><h2 class="block-title">App</h2><div class="panel">${settingRow('refresh','檢查更新','更新介面與功能，不會清除記帳資料','check-update',PREVIEW)}</div><div class="version"><span>Money · JPY / TWD</span><span>v${VERSION}</span></div>`;}
function sheet(title,body){modal.innerHTML=`<div class="sheet"><div class="sheet-top"><h2 id="modal-title">${title}</h2><button class="sheet-close" data-action="close-modal" aria-label="關閉">${icon('close')}</button></div>${body}</div>`;if(!modal.open)modal.showModal();}
function formError(message){let e=$('.form-error',modal);if(e){e.hidden=false;e.textContent=message;}}
function openCategory(key=null){const c=key?state.categories.find(x=>x.id===key):null;if(key&&!c)return;const picked=c?.color||PALETTE[(state.categories.length-1)%PALETTE.length];const count=c?state.records.filter(r=>r.categoryId===c.id).length:0;
 sheet(c?'編輯類別':'新增類別',`<form id="category-form" data-id="${c?esc(c.id):''}"><label class="field">類別名稱<input name="name" required maxlength="20" placeholder="例如：咖啡、房租、旅行" value="${esc(c?.name||'')}" ${c?.id===UNC?'readonly':''}></label><div class="field"><span>類別顏色</span><div class="swatches">${PALETTE.map(color=>`<button type="button" class="swatch" style="--dot:${color}" data-color="${color}" aria-label="顏色 ${color}" aria-pressed="${picked.toUpperCase()===color.toUpperCase()}"></button>`).join('')}<label class="swatch custom-swatch ${PALETTE.some(x=>x.toLowerCase()===picked.toLowerCase())?'':'custom-selected'}" style="--custom:${picked}">${icon('plus')}<input type="color" aria-label="自訂顏色" name="color" value="${picked}"></label></div></div><p class="form-error" hidden></p><button class="primary" type="submit">${c?'儲存修改':'新增類別'}</button></form>${c&&c.id!==UNC?`<button class="secondary" data-action="archive" data-id="${esc(c.id)}">${c.archived?'恢復使用':'封存類別（保留歷史記錄）'}</button>${count===0?`<button class="secondary danger" data-action="delete-category" data-id="${esc(c.id)}">永久刪除類別</button>`:`<p class="hint">此類別有 ${count} 筆記帳紀錄，為保護歷史帳目，暫不可刪除。將這些支出改為其他類別後即可刪除。</p>`}`:''}`);
}
function syncSwatches(input){const selected=PALETTE.some(c=>c.toLowerCase()===input.value.toLowerCase());modal.querySelectorAll('[data-color]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.color.toLowerCase()===input.value.toLowerCase())));const custom=$('.custom-swatch',modal);if(custom){custom.classList.toggle('custom-selected',!selected);custom.style.setProperty('--custom',input.value);}}
let editQuote=null,editQuoteManual=false,editOriginalDate='';
function syncRecordFX(){const form=$('#record-form',modal);if(!form||!editQuote)return;const rate=$('#record-fx-rate',form),amount=$('input[name=amount]',form);if(rate){rate.textContent='匯率 '+rateText(editQuote.rate)+' ▾';rate.title=quoteLabel(editQuote)+' · '+editQuote.date;}const out=$('#record-fx-preview',form);if(out)out.textContent='≈ '+money(converted(Number(amount.value)||0,editQuote));}
function openRecord(key){const r=state.records.find(r=>r.id===key);if(!r)return;const foreign=r.originalCurrency==='TWD';editQuote=foreign?recordQuote(r):null;editQuoteManual=false;editOriginalDate=r.date;sheet('編輯支出',`<form id="record-form" data-id="${esc(r.id)}">${foreign?`<div class="field"><div class="fx-edit-caption"><label for="record-amount">金額（TWD）</label><button type="button" id="record-fx-rate" class="fx-edit-rate" data-action="record-fx">匯率 ${esc(rateText(r.fxRate))} ▾</button></div><div class="fx-edit-input"><input id="record-amount" aria-label="原始台幣金額" name="amount" type="number" inputmode="numeric" min="1" max="${MAX_AMOUNT}" step="1" value="${r.originalAmount}" required><span id="record-fx-preview">≈ ${money(r.amount)}</span></div></div>`:`<label class="field">金額（JPY）<input name="amount" type="number" inputmode="numeric" min="1" max="${MAX_AMOUNT}" step="1" value="${r.amount}" required></label>`}<label class="field">類別<select name="category">${state.categories.filter(c=>!c.archived||c.id===r.categoryId).map(c=>`<option value="${esc(c.id)}" ${c.id===r.categoryId?'selected':''}>${esc(c.name)}${c.archived?'（已封存）':''}</option>`).join('')}</select></label><label class="field">日期<input name="date" type="date" min="1900-01-01" max="9999-12-31" value="${esc(r.date)}" required></label><label class="field">備註<input name="note" type="text" maxlength="200" value="${esc(r.note)}"></label><p class="form-error" hidden></p><button class="primary" type="submit">儲存修改</button></form><button class="secondary danger" data-action="delete-record" data-id="${esc(r.id)}">刪除這筆支出</button>`);}
function chooseDate(value){const changed=draft.date!==value;draft.date=value;datePinned=value!==localDate();if(changed)ensureEntryQuote();}
function resetDraft(keepDate=false){if(!keepDate)datePinned=false;draft={amount:'',categoryId:UNC,date:datePinned?draft.date:localDate(),note:''};}
function go(page){if(drag||!['entry','review','categories','settings'].includes(page))return;if(page==='settings'&&tab!=='settings')settingsReturnTab=tab;if(page==='review'&&tab!=='review'&&(tab!=='settings'||settingsReturnTab!=='review')){month=thisMonth();trendView=null;trendJump=null;trendAlignCurrent=true;}else if(page==='review'&&!trendView)trendJump=month;tab=page;render();if(page==='entry')ensureEntryQuote();screen.scrollTop=0;}
function digit(k){
 if(busy)return;
 let next=draft.amount;
 if(k==='back')next=next.slice(0,-1);
 else if(k==='+'){
  if(!next||next.endsWith('+')||amountTotal(next)===0)return;
  next+='+';
 }else if(/^\d$/.test(k)){
  const parts=next.split('+');
  parts[parts.length-1]=(parts[parts.length-1]+k).replace(/^0+(?=\d)/,'');
  next=parts.join('+');
 }else return;
 if(next.length>MAX_EXPRESSION_LENGTH){notify('算式太長，請先完成這筆記帳。',true);return;}
 if(amountTotal(next)>MAX_AMOUNT){notify('金額上限 '+money(MAX_AMOUNT),true);return;}
 saveFeedbackUntil=0;draft.amount=next;syncEntry();
}
async function save(){const original=amountTotal(draft.amount);if(!amountReady(draft.amount)||!dateOK(draft.date)||busy||rateDialog.open)return;let amount=original,extra={};
 if(entryCurrency==='TWD'){
  const q=fxKey===draft.date?fxQuote:null;
  if(!q){if(fxLoading){notify('正在取得匯率，請稍後再按記帳。');return;}
   const date=draft.date;openRateEditor(null,date,original,manual=>{++fxToken;fxKey=date;fxQuote=manual;fxLoading=false;syncEntry();notify('匯率已套用，確認金額後按記帳。');});return;}
  amount=converted(original,q);if(!Number.isSafeInteger(amount)||amount<1||amount>MAX_AMOUNT){notify('換算後日圓金額超出記帳範圍。',true);return;}extra=fxFields(original,q);
 }
 const entry={id:id(),amount,categoryId:draft.categoryId,date:draft.date,note:draft.note.trim().slice(0,200),createdAt:Date.now(),...extra};
 if(await commit(s=>{if(!s.categories.some(c=>c.id===entry.categoryId))entry.categoryId=UNC;s.records.push(entry);})){selectMonth(entry.date.slice(0,7));filter=null;resetDraft(true);if(fxQuote?.status==='manual'){fxQuote=null;fxKey='';fxAttempt=0;}showSaveFeedback();render();ensureEntryQuote();playSaveCoin();}}
function downloadFile(name,content,type){const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
async function exportBackup(){if(busy)return;try{const latest=await readState();const payload={format:'MINI_EXPENSE_BACKUP',exportedAt:new Date().toISOString(),data:latest};downloadFile(`Money-backup-${localDate()}.json`,JSON.stringify(payload,null,2),'application/json');if(await commit(s=>{s.meta.lastExport=localDate();})){render();notify('已產生備份檔，請確認儲存位置。');}}catch(e){notify(e.message||'備份匯出失敗。',true);}}
function csvCell(s){let v=String(s);if(/^[\s]*[=+\-@\t\r\n]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';}
async function exportCSV(){try{const latest=await readState();const map=new Map(latest.categories.map(c=>[c.id,c.name]));const lines=[['日期','類別','金額 (JPY)','備註','原幣','原始金額','匯率 (JPY/TWD)','匯率日期','匯率類型'].map(csvCell).join(',')];latest.records.slice().sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt-b.createdAt).forEach(r=>lines.push([r.date,map.get(r.categoryId),r.amount,r.note,r.originalCurrency||'JPY',r.originalAmount??r.amount,r.fxRate??'',r.fxDate??'',r.fxStatus??''].map(csvCell).join(',')));downloadFile(`Money-expenses-${localDate()}.csv`,'\uFEFF'+lines.join('\r\n'),'text/csv;charset=utf-8');notify('已產生 CSV 檔。');}catch(e){notify('CSV 匯出失敗。',true);}}
let restoreData=null;
$('#restore-file').addEventListener('change',async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;restoreData=null;try{if(file.size>80*1024*1024)throw Error('備份檔過大。');const obj=JSON.parse(await file.text());if(obj.format!=='MINI_EXPENSE_BACKUP')throw Error('請選擇 Money 或舊版 MINI 匯出的 JSON 完整備份。');restoreData=validate(obj.data);sheet('確認還原備份',`<p class="subtext">此備份有 ${restoreData.records.length} 筆支出、${restoreData.categories.length} 個類別。</p><p class="hint">還原會取代目前所有 ${state.records.length} 筆支出和類別。已啟用雲端同步時，這些變更也會同步至雲端。請先匯出目前資料；若不確定，請取消。</p><button class="primary" data-action="confirm-restore">確認取代並還原</button><button class="secondary" data-action="close-modal">取消</button>`);}catch(e){notify(e.message||'無法讀取備份檔。',true);}});
modal.addEventListener('close',()=>{restoreData=null;if(cloudRefresh&&!busy){render();cloudRefresh=false;}});
modal.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
modal.addEventListener('click',e=>{if(e.target===modal&&!busy)modal.close();});
async function requestPersist(){try{storageStatus=await navigator.storage.persist()?'granted':'denied';render();notify(storageStatus==='granted'?'已授予持久儲存，仍建議定期備份。':'未授予持久儲存，請定期備份。');}catch(e){notify('此瀏覽器無法申請持久儲存。',true);}}
function onWorkerWaiting(w){waitingWorker=w;const focused=document.activeElement;if(!modal.open&&!['entry-note','entry-date','review-month'].includes(focused?.id))render();}
async function setupSW(){if(PREVIEW||!('serviceWorker' in navigator)||!window.isSecureContext)return;try{registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});if(registration.waiting)onWorkerWaiting(registration.waiting);registration.addEventListener('updatefound',()=>{const w=registration.installing;if(w)w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)onWorkerWaiting(registration.waiting||w);});});navigator.serviceWorker.addEventListener('controllerchange',()=>{if(applyingUpdate)location.reload();});}catch(e){console.warn('Offline shell unavailable',e);notify('離線功能尚未就緒，請確認 HTTPS 與網路。',true);}}
async function checkUpdate(){if(!registration){notify('離線更新尚未就緒。',true);return;}if(registration.waiting){onWorkerWaiting(registration.waiting);notify('有新版可更新。');return;}if(!navigator.onLine){notify('請連上網路再檢查。',true);return;}try{await registration.update();notify(registration.waiting?'新版已準備好。':'已檢查更新；若有新版將顯示通知。');}catch(e){notify('目前無法檢查更新。',true);}}
async function action(name,btn){switch(name){
 case 'reload':location.reload();break;case 'entry':go('entry');break;case 'settings':go('settings');break;case 'close-settings':go(settingsReturnTab);break;case 'save':await save();break;case 'currency':toggleCurrency();break;
 case 'prev-month':selectMonth(shiftMonth(month,-1));render();break;case 'next-month':selectMonth(shiftMonth(month,1));render();break;case 'clear-filter':filter=null;render();break;case 'toggle-trend':trendStacked=!trendStacked;try{localStorage.setItem('money-trend-mode',trendStacked?'structure':'total');}catch(e){}render();break;
 case 'record-fx':{const form=$('#record-form',modal);if(!form||!editQuote)break;const date=$('input[name=date]',form).value;openRateEditor(editQuote,dateOK(date)?date:editOriginalDate,()=>Number($('input[name=amount]',form).value),q=>{editQuote=q;editQuoteManual=true;syncRecordFX();});break;}case 'add-category':openCategory();break;case 'close-modal':if(!busy)modal.close();break;
 case 'archive':{const key=btn.dataset.id;if(key===UNC)break;const c=categoryOf(key);if(await commit(s=>{const found=s.categories.find(x=>x.id===key);if(!found)throw Error('找不到類別。');found.archived=!found.archived;})){if(draft.categoryId===key&&categoryOf(key).archived)draft.categoryId=UNC;modal.close();render();notify(c.archived?'類別已恢復':'類別已封存，歷史資料仍保留');}break;}
 case 'delete-category':{const key=btn.dataset.id;if(key===UNC)break;const c=state.categories.find(x=>x.id===key);if(!c)break;if(state.records.some(r=>r.categoryId===key)){notify('此類別已有記帳紀錄，請封存或先修改支出類別。',true);break;}sheet('永久刪除類別？',`<p class="subtext">確定刪除「${esc(c.name)}」？</p><p class="hint">此類別目前沒有支出紀錄。刪除後將從類別清單移除，並同步至雲端，不會刪除任何記帳資料。</p><button class="primary danger" data-action="confirm-delete-category" data-id="${esc(key)}">確認刪除</button><button class="secondary" data-action="cancel-delete-category" data-id="${esc(key)}">取消</button>`);break;}
 case 'cancel-delete-category':openCategory(btn.dataset.id);break;
 case 'confirm-delete-category':{const key=btn.dataset.id;if(!key||key===UNC)break;if(await commit(s=>{if(!s.categories.some(c=>c.id===key))throw Error('找不到類別。');if(s.records.some(r=>r.categoryId===key))throw Error('此類別已有記帳紀錄，已停止刪除以保護資料。');s.categories=s.categories.filter(c=>c.id!==key);})){if(draft.categoryId===key)draft.categoryId=UNC;if(filter===key)filter=null;modal.close();render();notify('類別已刪除');}break;}
 case 'delete-record':{const key=btn.dataset.id;sheet('刪除這筆支出？','<p class="hint">刪除後，這筆支出會從月覽及統計中移除。</p><button class="primary danger" data-action="confirm-delete" data-id="'+esc(key)+'">確認刪除</button><button class="secondary" data-action="close-modal">取消</button>');break;}
 case 'confirm-delete':{const key=btn.dataset.id;if(await commit(s=>{s.records=s.records.filter(r=>r.id!==key);})){modal.close();render();notify('已刪除支出');}break;}
 case 'backup':await exportBackup();break;case 'restore':$('#restore-file').click();break;case 'csv':await exportCSV();break;
 case 'confirm-restore':{if(!restoreData)break;const payload=clone(restoreData);if(await commit(()=>payload)){modal.close();resetDraft();month=thisMonth();filter=null;render();notify('備份已還原');}break;}
 case 'cloud-login':await loginCloud();break;case 'cloud-logout':await logoutCloud();break;case 'cloud-now':await syncCloud(null,true);break;case 'cloud-conflict':showCloudConflict();break;case 'cloud-keep-local':case 'cloud-keep-remote':if(window.confirm('確定處理衝突？未衝突項目將繼續合併。')){modal.close();await syncCloud(name==='cloud-keep-local'?'local':'remote',true);}break;case 'persist':await requestPersist();break;case 'check-update':await checkUpdate();break;
 case 'update':if(waitingWorker&&!busy){if(draft.amount||draft.note){if(!window.confirm('目前有未儲存的輸入，更新會清除此筆草稿。仍要更新？'))break;}applyingUpdate=true;waitingWorker.postMessage({type:'SKIP_WAITING'});}break;
 }}
async function commitOrder(ids){
 const ok=await commit(s=>{const active=s.categories.filter(c=>!c.archived),byId=new Map(active.map(c=>[c.id,c]));const order=ids.filter(k=>byId.has(k));for(const c of active)if(!order.includes(c.id))order.push(c.id);let i=0;s.categories=s.categories.map(c=>c.archived?c:byId.get(order[i++]));});
 render();if(ok)cloudRefresh=false;return ok;
}
function moveDrag(y){if(!drag)return;const {row,manager}=drag;const rows=[...manager.querySelectorAll('[data-category-row]')].filter(r=>r!==row);const next=rows.find(r=>y<r.getBoundingClientRect().top+r.getBoundingClientRect().height/2);if(next){if(row.nextElementSibling!==next)manager.insertBefore(row,next);}else if(row!==manager.lastElementChild)manager.append(row);}
function dragFrame(){if(!drag)return;const bounds=screen.getBoundingClientRect(),y=drag.y;let delta=0;if(y<bounds.top+54)delta=-Math.min(15,(bounds.top+54-y)/3);else if(y>bounds.bottom-54)delta=Math.min(15,(y-bounds.bottom+54)/3);if(delta){screen.scrollTop+=delta;moveDrag(y);}drag.frame=requestAnimationFrame(dragFrame);}
function endDrag(commitDrop){if(!drag)return;const d=drag;drag=null;cancelAnimationFrame(d.frame);d.row.classList.remove('dragging');d.manager.classList.remove('is-dragging');try{if(d.manager.hasPointerCapture(d.pointer))d.manager.releasePointerCapture(d.pointer);}catch(e){}const ids=[...d.manager.querySelectorAll('[data-category-row]')].map(r=>r.dataset.categoryRow);if(commitDrop&&ids.join('|')!==d.start.join('|'))commitOrder(ids);else render();}
// Pointer Events work on touch, pen and mouse. Only the handle captures the gesture.
document.addEventListener('pointerdown',e=>{const handle=e.target.closest('[data-drag]');if(!handle||tab!=='categories'||drag||busy||modal.open||e.button!==0)return;const manager=handle.closest('.cat-manager'),row=handle.closest('[data-category-row]');if(!manager||!row)return;e.preventDefault();drag={manager,row,pointer:e.pointerId,y:e.clientY,start:[...manager.querySelectorAll('[data-category-row]')].map(r=>r.dataset.categoryRow),frame:0};manager.classList.add('is-dragging');row.classList.add('dragging');try{manager.setPointerCapture(e.pointerId);}catch(err){}drag.frame=requestAnimationFrame(dragFrame);});
document.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.pointer)return;if(e.cancelable)e.preventDefault();drag.y=e.clientY;moveDrag(e.clientY);},{passive:false});
document.addEventListener('pointerup',e=>{if(drag&&e.pointerId===drag.pointer){e.preventDefault();endDrag(true);}});
document.addEventListener('pointercancel',e=>{if(drag&&e.pointerId===drag.pointer)endDrag(false);});
document.addEventListener('lostpointercapture',e=>{if(drag&&e.pointerId===drag.pointer)endDrag(false);});
document.addEventListener('keydown',async e=>{const h=e.target.closest?.('[data-drag]');if(!h||busy||drag||!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const ids=state.categories.filter(c=>!c.archived).map(c=>c.id),i=ids.indexOf(h.dataset.drag),j=i+(e.key==='ArrowUp'?-1:1);if(i<0||j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];await commitOrder(ids);screen.querySelectorAll('[data-drag]').forEach(b=>{if(b.dataset.drag===h.dataset.drag)b.focus();});});
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.disabled)return;if(b.dataset.action==='reload'){location.reload();return;}if(!state||loadFailed||busy||drag)return;
 if(b.dataset.tab){go(b.dataset.tab);return;}
 if(b.dataset.key!==undefined){digit(b.dataset.key);return;}
 if(b.dataset.cat!==undefined){draft.categoryId=b.dataset.cat;syncEntry();return;}
 if(b.dataset.filter!==undefined){filter=filter===b.dataset.filter?null:b.dataset.filter;render();return;}
 if(b.dataset.month){selectMonth(b.dataset.month);render();return;}
 if(b.dataset.record){openRecord(b.dataset.record);return;}
 if(b.dataset.editcat){openCategory(b.dataset.editcat);return;}
 if(b.dataset.color){const input=$('input[name=color]',modal);input.value=b.dataset.color;syncSwatches(input);return;}
 if(b.dataset.drag!==undefined)return;
 if(b.dataset.action)await action(b.dataset.action,b);
});
document.addEventListener('input',e=>{const el=e.target;if(el.id==='entry-note')draft.note=el.value;if(el.id==='entry-date'&&dateOK(el.value)){chooseDate(el.value);syncEntry();}if(el.name==='color'&&modal.contains(el))syncSwatches(el);if(el.name==='amount'&&modal.contains(el))syncRecordFX();});
document.addEventListener('change',e=>{if(e.target.id==='review-month'&&dateOK(e.target.value+'-01')){selectMonth(e.target.value);render();}if(e.target.name==='color'&&modal.contains(e.target))syncSwatches(e.target);if(e.target.id==='entry-date'){if(dateOK(e.target.value)){chooseDate(e.target.value);}else{e.target.value=draft.date;}syncEntry();}});
document.addEventListener('keydown',e=>{if(!state||tab!=='entry'||modal.open||busy||e.altKey||e.ctrlKey||e.metaKey||['INPUT','TEXTAREA','SELECT','BUTTON'].includes(e.target.tagName))return;if(/^\d$/.test(e.key)||e.key==='+'){e.preventDefault();digit(e.key);}else if(e.key==='Backspace'){e.preventDefault();digit('back');}else if(e.key==='Enter'){e.preventDefault();save();}});
modal.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const form=e.target, data=new FormData(form);if(form.id==='category-form'){
 const key=form.dataset.id,name=String(data.get('name')||'').trim(),color=String(data.get('color'));if(!name||name.length>20||!colorOK(color)){formError('請輸入有效的類別名稱及顏色。');return;}if(state.categories.some(c=>c.name===name&&c.id!==key)){formError('已有相同名稱的類別，請換一個名稱。');return;}const newKey=key||id();if(await commit(s=>{if(s.categories.some(c=>c.name===name&&c.id!==key))throw Error('已有相同名稱的類別。');if(key){const c=s.categories.find(c=>c.id===key);if(!c)throw Error('找不到類別。');if(key!==UNC)c.name=name;c.color=color;}else{s.categories.push({id:newKey,name,color,archived:false});}})){if(!key&&tab==='entry')draft.categoryId=newKey;modal.close();render();notify(key?'類別已更新':'類別已新增');}
 }else if(form.id==='record-form'){
 const key=form.dataset.id,original=Number(data.get('amount')),categoryId=String(data.get('category')),date=String(data.get('date')),note=String(data.get('note')||'').trim();if(!Number.isSafeInteger(original)||original<1||original>MAX_AMOUNT||!dateOK(date)||!state.categories.some(c=>c.id===categoryId)||note.length>200){formError('請確認金額、類別與日期。');return;}
 const old=state.records.find(r=>r.id===key);if(!old){formError('找不到這筆支出。');return;}let amount=original,extra={};
 if(old.originalCurrency==='TWD'){
  let q=editQuote||recordQuote(old);
  if(date!==editOriginalDate&&!editQuoteManual&&window.confirm('日期已修改，要使用新日期的參考匯率嗎？取消則保留原匯率。')){
   const submit=$('button[type=submit]',form);submit.disabled=true;busy=true;try{q=await fetchQuote(date);editQuote=q;editQuoteManual=true;syncRecordFX();}catch(e){formError('無法取得新日期匯率。可手動調整，或重新儲存並選擇保留原匯率。');return;}finally{busy=false;submit.disabled=false;}
  }
  amount=converted(original,q);if(!Number.isSafeInteger(amount)||amount<1||amount>MAX_AMOUNT){formError('換算後日圓金額超出記帳範圍。');return;}extra=fxFields(original,q);
 }
 if(await commit(s=>{const r=s.records.find(r=>r.id===key);if(!r)throw Error('找不到這筆支出。');Object.assign(r,{amount,categoryId,date,note,...extra});})){selectMonth(date.slice(0,7));modal.close();render();notify('已儲存修改');}
 }});
document.addEventListener('visibilitychange',async()=>{if(document.hidden){hiddenAt=Date.now();return;}if(!state||busy||loadFailed||modal.open)return;try{state=await readState();if(hiddenAt&&Date.now()-hiddenAt>60000&&!draft.amount&&!draft.note){resetDraft(true);tab='entry';}render();ensureEntryQuote(true);if(registration&&navigator.onLine)registration.update().catch(()=>{});if(!PREVIEW){if(!cloudConn)initCloud();else scheduleCloud(100);}}catch(e){notify('重新讀取資料失敗。',true);}});
async function boot(){try{if(PREVIEW){state=defaultState();}else{await openDB();state=await transaction(s=>s);cloudMeta=(await cloudRead()).meta;}
 render();ensureEntryQuote();if(!PREVIEW&&navigator.storage?.persisted){navigator.storage.persisted().then(v=>{storageStatus=v?'granted':'unknown';}).catch(()=>{});}setupSW();if(!PREVIEW)initCloud();}catch(e){loadFailed=true;failScreen(e.message||'無法開啟本機資料庫。請使用 Safari 或其他現代瀏覽器。');}}
document.addEventListener('focusout',()=>{if(cloudRefresh&&!modal.open&&!busy)setTimeout(()=>{if(cloudRefresh&&!modal.open&&!busy&&!['entry-note','entry-date','review-month'].includes(document.activeElement?.id)){render();cloudRefresh=false;}},100);});
boot();
})();
