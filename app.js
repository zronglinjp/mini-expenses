'use strict';
(() => {
const VERSION = '2.9.0';
const DB_NAME = 'mini-expenses-jpy'; // Never rename on ordinary updates.
const DB_VERSION = 1;
// Schema 4 adds explicit billing rules. Older versions reject it rather than overwrite the new rules.
const SCHEMA = 4;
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
 management:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18M9 10v10M15 14h3M15 17h3"/>', receive:'<path d="M19 5 5 19M5 8v11h11"/>', owe:'<path d="M5 19 19 5M8 5h11v11"/>',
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
],records:[],fixed:[],memos:[],meta:{lastExport:null}});
function validate(raw) {
 if(!raw||![1,2,3,SCHEMA].includes(raw.schema)||raw.currency!=='JPY'||!Array.isArray(raw.categories)||!Array.isArray(raw.records))throw Error('不支援的資料格式或版本。');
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
 return {schema:SCHEMA,currency:'JPY',categories,records,...checkManagement(raw),meta:{lastExport:typeof raw.meta?.lastExport==='string'?raw.meta.lastExport:null}};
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
 return `<h2 class="block-title">帳號與雲端同步</h2><div class="panel cloud-panel"><div class="cloud-detail"><span class="cloud-indicator ${cloudVerified&&!cloudPending()&&navigator.onLine&&!cloudError?'ok':''}"></span><div><strong>${status}</strong>${email?`<p>${email}</p>`:''}<p>上次成功同步：${last}</p></div></div>${cloudUser?settingRow('refresh','立即同步','合併本機及雲端記帳','cloud-now',cloudRunning||cloudSigning):settingRow('cloud','使用 Google 帳號登入','登入後自動同步帳本與管理資料','cloud-login',cloudLoading||cloudSigning)}${cloudConflict?settingRow('shield','處理同步衝突','請先匯出備份，再選擇衝突項目的版本','cloud-conflict'):''}${cloudUser?settingRow('close','登出 Google','本機資料保留，暫停同步','cloud-logout',cloudRunning||cloudSigning):''}</div><p class="hint">只有已成功同步的資料才能在重新安裝後找回。離線仍可記帳；網路恢復且 App 開啟時自動同步。建議繼續保留 JSON 備份。</p>`;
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
 }else screen.innerHTML=prefix+(tab==='entry'?entryHTML():tab==='review'?reviewHTML():tab==='categories'?categoriesHTML():tab==='management'?managementHTML():settingsHTML());
 nav.hidden=false;nav.innerHTML=[['entry','記帳'],['review','月覽'],['categories','類別'],['management','管理']].map(([key,label])=>`<button class="nav-btn" data-tab="${key}" ${tab===key?'aria-current="page"':''}>${icon(key)}<span>${label}</span></button>`).join('');
 syncEntry();if(tab==='review')positionTrend();
}
// A small cached nine-slice SVG for custom colours on browsers without native corner-shape.
const cornerImages=new Map();
function continuousImage(color,r=10){
 if(!/^#[0-9a-f]{6}$/i.test(color)&&!/^hsl\([0-9.]+,[0-9.]+%,[0-9.]+%\)$/.test(color))return 'none';
 const key=color+':'+r;if(cornerImages.has(key))return cornerImages.get(key);
 const a=Math.round(r*1.45),w=2*a+2,extent=a*.92,pts=[[0, 19.2], [0, 12.4794], [0, 9.11905], [1.30792, 6.55211], [2.4584, 4.29417], [4.29417, 2.4584], [6.55211, 1.30792], [9.11905, 0], [12.4794, 0], [19.2, 0]];
 const point=(p,i)=>{let [x,y]=p.map(v=>v*extent/19.2);return [[x,y],[w-y,x],[w-x,w-y],[y,w-x]][i].map(v=>Number(v.toFixed(5))).join(' ')};
 let path='M'+point(pts[0],0);for(let i=0;i<4;i++){if(i)path+=' L'+point(pts[0],i);for(let k=1;k<10;k+=3)path+=' C'+pts.slice(k,k+3).map(p=>point(p,i)).join(' ')}path+=' Z';
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 ${w} ${w}"><path d="${path}" fill="${color}"/></svg>`;
 const image=`url(\'data:image/svg+xml,${encodeURIComponent(svg)}\')`;
 if(cornerImages.size>256)cornerImages.clear();cornerImages.set(key,image);return image;
}
function entryHTML(){
 const active=state.categories.filter(c=>!c.archived);if(!active.some(c=>c.id===draft.categoryId))draft.categoryId=UNC;
 const dayRecords=state.records.filter(r=>r.date===draft.date);
 return `<header class="top"><div><h1 class="page-title">記帳本</h1><p class="eyebrow" id="cloud-status" data-status="${cloudError?'error':cloudVerified&&!cloudPending()&&navigator.onLine?'ok':'pending'}">${esc(cloudStatus())}</p></div><div class="top-actions"><div class="date-controls"><label class="date-chip">${icon('calendar')}<span id="date-label">${esc(dateLabel(draft.date))}</span><input id="entry-date" aria-label="記帳日期" type="date" min="1900-01-01" max="9999-12-31" value="${esc(draft.date)}"></label></div>${iconButton('gear','settings','設定')}</div></header>
 <div class="amount"><div class="amount-label" id="amount-label"><button type="button" class="currency-toggle" id="currency-toggle" data-action="currency" aria-label="切換日圓及台幣">JPY</button><span class="amount-formula" id="amount-formula">支出金額</span><span class="amount-result" id="amount-result" hidden></span></div><div id="amount-box" class="amount-display"><span class="yen" id="currency-symbol">¥</span><output id="amount" aria-live="polite">0</output><span id="fx-converted" class="fx-converted" hidden></span></div></div>
 <div class="section-label"><span>消費類別</span></div><div class="cat-grid" aria-label="消費類別">${active.map(c=>`<button class="cat-chip" data-cat="${esc(c.id)}" aria-pressed="${c.id===draft.categoryId}" style="--selected:${selectedColor(c.color)};--cc-selected:${esc(continuousImage(selectedColor(c.color)))}" title="${esc(c.name)}">${dot(c.color)}<span>${esc(c.name)}</span></button>`).join('')}<button class="cat-chip add" data-action="add-category">＋ 新增</button></div>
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
 <h2 class="block-title">記帳明細 ${filter?`<button class="filter-clear" data-action="clear-filter" style="--selected:${selectedColor(categoryOf(filter).color)};--cc-filter:${esc(continuousImage(selectedColor(categoryOf(filter).color),9))}">${esc(categoryOf(filter).name)} ×</button>`:''}</h2>${days.length?days.map(day=>{const list=visible.filter(r=>r.date===day);return `<div class="day-title"><span>${esc(dateLabel(day))}</span><span>${money(sum(list))}</span></div><div class="panel">${list.map(r=>{const c=categoryOf(r.categoryId);return `<button class="item" data-record="${esc(r.id)}"><span class="item-main">${dot(c.color)}<span><span class="item-title">${esc(c.name)}</span>${r.originalCurrency==='TWD'&&!r.note?` <span class="fx-record-inline">${esc(twd(r.originalAmount)+(r.fxStatus==='estimated'?'*':''))}</span>`:''}${r.note?`<span class="item-meta ${r.originalCurrency==='TWD'?'fx-record-meta':''}" style="display:block">${esc([r.originalCurrency==='TWD'?twd(r.originalAmount)+(r.fxStatus==='estimated'?'*':''):'',r.note].filter(Boolean).join(' · '))}</span>`:''}</span></span><span class="item-right">${money(r.amount)}</span>${icon('right','chev')}</button>`;}).join('')}</div>`;}).join(''):`<div class="panel"><div class="empty">${filter?'本月沒有此類別的記帳明細。':'尚無明細，開始記下第一筆支出吧。'}</div></div>`}</div>`;
}
function categoriesHTML(){
 const active=state.categories.filter(c=>!c.archived), archived=state.categories.filter(c=>c.archived);const count=key=>state.records.filter(r=>r.categoryId===key).length;
 const row=c=>`<div class="item category-row" data-category-row="${esc(c.id)}"><button class="cat-name-btn" data-editcat="${esc(c.id)}">${dot(c.color)}<span><span class="item-title">${esc(c.name)}</span><span class="item-meta" style="display:block">${count(c.id)} 筆記錄</span></span></button>${!c.archived?`<button type="button" class="drag-handle" data-drag="${esc(c.id)}" aria-label="拖曳排序 ${esc(c.name)}，鍵盤可使用上下方向鍵" title="拖曳排序"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6 H20 M4 12 H20 M4 18 H20"/></svg></button>`:''}</div>`;
 return `${heading('我的類別','YOUR CATEGORIES')}<p class="subtext">按照自己的消費習慣，新增、改名或排序。修改類別會同步反映在過去的記帳明細。</p><div class="action-row"><button class="primary" data-action="add-category">${icon('plus')} 新增類別</button></div><h2 class="block-title">使用中 <small>${active.length} 個類別</small></h2><div class="panel cat-manager">${active.map(row).join('')}</div>${archived.length?`<h2 class="block-title">已封存 <small>歷史記錄仍保留</small></h2><div class="panel">${archived.map(row).join('')}</div>`:''}<p class="hint">不再使用的類別可以封存，歷史記帳仍保留。沒有記帳紀錄的類別可以永久刪除。</p>`;
}
function settingRow(ico,title,desc,action,disabled=false){return `<button class="item setting-row" data-action="${action}" ${disabled?'disabled':''}><span class="item-main"><span class="setting-icon">${icon(ico)}</span><span><span class="item-title">${title}</span><span class="item-meta" style="display:block">${desc}</span></span></span>${icon('right','chev')}</button>`;}
function settingsHTML(){const stat=storageStatus==='granted'?'瀏覽器已授予持久儲存':storageStatus==='denied'?'尚未授予，請定期備份':'視瀏覽器支援而定';return `${heading('設定','PREFERENCES','entry')}${cloudSettings()}<h2 class="block-title">資料與備份</h2><div class="panel">${settingRow('download','匯出完整備份','JSON · 記帳、類別、固定支出與備忘錄','backup')}${settingRow('upload','還原備份','讀取 JSON 檔案，確認後取代目前帳本','restore')}${settingRow('file','匯出 CSV','Excel / Numbers 可開啟','csv')}</div><p class="hint">${state.records.length} 筆支出 · ${state.categories.length} 個類別<br>${state.meta.lastExport?'最近匯出：'+esc(state.meta.lastExport):'尚未匯出過完整備份'}<br>備份請存到 iCloud Drive 或其他安全的位置。JSON 才能完整還原，CSV 適合整理分析。</p><h2 class="block-title">本機儲存</h2><div class="panel">${settingRow('shield','申請持久儲存',stat,'persist',PREVIEW||!navigator.storage?.persist)}</div><p class="hint">未登入時僅在本機儲存。登入後將帳本同步至你的 Firebase 帳號，沒有廣告或 Analytics。換手機或刪除 App 前請先確認已同步並備份。</p><h2 class="block-title">App</h2><div class="panel">${settingRow('refresh','檢查更新','更新介面與功能，不會清除記帳資料','check-update',PREVIEW)}</div><div class="version"><span>Money · JPY / TWD</span><span>v${VERSION}</span></div>`;}
function sheet(title,body,memoEditor=false){modal.classList.toggle('memo-editor',memoEditor);modal.innerHTML=`<div class="sheet"><div class="sheet-top"><h2 id="modal-title">${title}</h2><button class="sheet-close" data-action="close-modal" aria-label="關閉">${icon('close')}</button></div>${body}</div>`;if(!modal.open)modal.showModal();}
function formError(message){let e=$('.form-error',modal);if(e){e.hidden=false;e.textContent=message;}}
function openCategory(key=null){const c=key?state.categories.find(x=>x.id===key):null;if(key&&!c)return;const picked=c?.color||PALETTE[(state.categories.length-1)%PALETTE.length];const count=c?state.records.filter(r=>r.categoryId===c.id).length:0;
 sheet(c?'編輯類別':'新增類別',`<form id="category-form" data-id="${c?esc(c.id):''}"><label class="field">類別名稱<input name="name" required maxlength="20" placeholder="例如：咖啡、房租、旅行" value="${esc(c?.name||'')}" ${c?.id===UNC?'readonly':''}></label><div class="field"><span>類別顏色</span><div class="swatches">${PALETTE.map(color=>`<button type="button" class="swatch" style="--dot:${color}" data-color="${color}" aria-label="顏色 ${color}" aria-pressed="${picked.toUpperCase()===color.toUpperCase()}"></button>`).join('')}<label class="swatch custom-swatch ${PALETTE.some(x=>x.toLowerCase()===picked.toLowerCase())?'':'custom-selected'}" style="--custom:${picked}">${icon('plus')}<input type="color" aria-label="自訂顏色" name="color" value="${picked}"></label></div></div><p class="form-error" hidden></p><button class="primary" type="submit">${c?'儲存修改':'新增類別'}</button></form>${c&&c.id!==UNC?`<button class="secondary" data-action="archive" data-id="${esc(c.id)}">${c.archived?'恢復使用':'封存類別（保留歷史記錄）'}</button>${count===0?`<button class="secondary danger" data-action="delete-category" data-id="${esc(c.id)}">永久刪除類別</button>`:`<p class="hint">此類別有 ${count} 筆記帳紀錄，為保護歷史帳目，暫不可刪除。將這些支出改為其他類別後即可刪除。</p>`}`:''}`);
}
function syncSwatches(input){const selected=PALETTE.some(c=>c.toLowerCase()===input.value.toLowerCase());modal.querySelectorAll('[data-color]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.color.toLowerCase()===input.value.toLowerCase())));const custom=$('.custom-swatch',modal);if(custom){custom.classList.toggle('custom-selected',!selected);custom.style.setProperty('--custom',input.value);}}
let editQuote=null,editQuoteManual=false,editOriginalDate='';
function syncRecordFX(){const form=$('#record-form',modal);if(!form||!editQuote)return;const rate=$('#record-fx-rate',form),amount=$('input[name=amount]',form);if(rate){rate.textContent='匯率 '+rateText(editQuote.rate)+' ▾';rate.title=quoteLabel(editQuote)+' · '+editQuote.date;}const out=$('#record-fx-preview',form);if(out)out.textContent='≈ '+money(converted(Number(amount.value)||0,editQuote));}
function openRecord(key){const r=state.records.find(r=>r.id===key);if(!r)return;const foreign=r.originalCurrency==='TWD';editQuote=foreign?recordQuote(r):null;editQuoteManual=false;editOriginalDate=r.date;sheet('編輯支出',`<form id="record-form" data-id="${esc(r.id)}">${foreign?`<div class="field"><div class="fx-edit-caption"><label for="record-amount">金額（TWD）</label><button type="button" id="record-fx-rate" class="fx-edit-rate" data-action="record-fx">匯率 ${esc(rateText(r.fxRate))} ▾</button></div><div class="fx-edit-input"><input id="record-amount" aria-label="原始台幣金額" name="amount" type="number" inputmode="numeric" min="1" max="${MAX_AMOUNT}" step="1" value="${r.originalAmount}" required><span id="record-fx-preview">≈ ${money(r.amount)}</span></div></div>`:`<label class="field">金額（JPY）<input name="amount" type="number" inputmode="numeric" min="1" max="${MAX_AMOUNT}" step="1" value="${r.amount}" required></label>`}${categoryPicker(r.categoryId)}<label class="field">日期<input name="date" type="date" min="1900-01-01" max="9999-12-31" value="${esc(r.date)}" required></label><label class="field">備註<input name="note" type="text" maxlength="200" value="${esc(r.note)}"></label><p class="form-error" hidden></p><button class="primary" type="submit">儲存修改</button></form><button class="secondary danger" data-action="delete-record" data-id="${esc(r.id)}">刪除這筆支出</button>`);}
function chooseDate(value){const changed=draft.date!==value;draft.date=value;datePinned=value!==localDate();if(changed)ensureEntryQuote();}
function resetDraft(keepDate=false){if(!keepDate)datePinned=false;draft={amount:'',categoryId:UNC,date:datePinned?draft.date:localDate(),note:''};}
function go(page){if(drag||!['entry','review','categories','management','settings'].includes(page))return;if(page==='settings'&&tab!=='settings')settingsReturnTab=tab;if(page==='management'&&tab==='management')manageView='home';if(page==='review'&&tab!=='review'&&(tab!=='settings'||settingsReturnTab!=='review')){month=thisMonth();trendView=null;trendJump=null;trendAlignCurrent=true;}else if(page==='review'&&!trendView)trendJump=month;tab=page;render();if(page==='entry')ensureEntryQuote();screen.scrollTop=0;}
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
$('#restore-file').addEventListener('change',async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;restoreData=null;try{if(file.size>80*1024*1024)throw Error('備份檔過大。');const obj=JSON.parse(await file.text());if(obj.format!=='MINI_EXPENSE_BACKUP')throw Error('請選擇 Money 或舊版 MINI 匯出的 JSON 完整備份。');restoreData=validate(obj.data);sheet('確認還原備份',`<p class="subtext">此備份有 ${restoreData.records.length} 筆支出、${restoreData.categories.length} 個類別、${restoreData.fixed.length} 項固定支出及 ${restoreData.memos.length} 項備忘錄。</p><p class="hint">還原會取代目前所有記帳、類別及管理資料（包括 ${state.fixed.length} 項固定支出及 ${state.memos.length} 項備忘錄）。已啟用雲端同步時，這些變更也會同步至雲端。請先匯出目前資料；若不確定，請取消。</p><button class="primary" data-action="confirm-restore">確認取代並還原</button><button class="secondary" data-action="close-modal">取消</button>`);}catch(e){notify(e.message||'無法讀取備份檔。',true);}});
modal.addEventListener('close',()=>{stopMemoSelector();memoReturn=null;restoreData=null;if(cloudRefresh&&!busy){render();cloudRefresh=false;}});
modal.addEventListener('cancel',e=>{if(busy||closeMemoPay())e.preventDefault();});
modal.addEventListener('click',e=>{if(e.target===modal&&!busy&&!closeMemoPay())modal.close();});
async function requestPersist(){try{storageStatus=await navigator.storage.persist()?'granted':'denied';render();notify(storageStatus==='granted'?'已授予持久儲存，仍建議定期備份。':'未授予持久儲存，請定期備份。');}catch(e){notify('此瀏覽器無法申請持久儲存。',true);}}
function onWorkerWaiting(w){waitingWorker=w;const focused=document.activeElement;if(!modal.open&&!['entry-note','entry-date','review-month'].includes(focused?.id))render();}
async function setupSW(){if(PREVIEW||!('serviceWorker' in navigator)||!window.isSecureContext)return;try{registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});if(registration.waiting)onWorkerWaiting(registration.waiting);registration.addEventListener('updatefound',()=>{const w=registration.installing;if(w)w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)onWorkerWaiting(registration.waiting||w);});});navigator.serviceWorker.addEventListener('controllerchange',()=>{if(applyingUpdate)location.reload();});}catch(e){console.warn('Offline shell unavailable',e);notify('離線功能尚未就緒，請確認 HTTPS 與網路。',true);}}
async function checkUpdate(){if(!registration){notify('離線更新尚未就緒。',true);return;}if(registration.waiting){onWorkerWaiting(registration.waiting);notify('有新版可更新。');return;}if(!navigator.onLine){notify('請連上網路再檢查。',true);return;}try{await registration.update();notify(registration.waiting?'新版已準備好。':'已檢查更新；若有新版將顯示通知。');}catch(e){notify('目前無法檢查更新。',true);}}
async function action(name,btn){if(await manageAction(name,btn))return;switch(name){
 case 'reload':location.reload();break;case 'entry':go('entry');break;case 'settings':go('settings');break;case 'close-settings':go(settingsReturnTab);break;case 'save':await save();break;case 'currency':toggleCurrency();break;
 case 'prev-month':selectMonth(shiftMonth(month,-1));render();break;case 'next-month':selectMonth(shiftMonth(month,1));render();break;case 'clear-filter':filter=null;render();break;case 'toggle-trend':trendStacked=!trendStacked;try{localStorage.setItem('money-trend-mode',trendStacked?'structure':'total');}catch(e){}render();break;
 case 'record-fx':{const form=$('#record-form',modal);if(!form||!editQuote)break;const date=$('input[name=date]',form).value;openRateEditor(editQuote,dateOK(date)?date:editOriginalDate,()=>Number($('input[name=amount]',form).value),q=>{editQuote=q;editQuoteManual=true;syncRecordFX();});break;}case 'add-category':openCategory();break;case 'close-modal':if(!busy&&!closeMemoPay())modal.close();break;
 case 'archive':{const key=btn.dataset.id;if(key===UNC)break;const c=categoryOf(key);if(await commit(s=>{const found=s.categories.find(x=>x.id===key);if(!found)throw Error('找不到類別。');found.archived=!found.archived;})){if(draft.categoryId===key&&categoryOf(key).archived)draft.categoryId=UNC;modal.close();render();notify(c.archived?'類別已恢復':'類別已封存，歷史資料仍保留');}break;}
 case 'delete-category':{const key=btn.dataset.id;if(key===UNC)break;const c=state.categories.find(x=>x.id===key);if(!c)break;if(state.records.some(r=>r.categoryId===key)){notify('此類別已有記帳紀錄，請封存或先修改支出類別。',true);break;}sheet('永久刪除類別？',`<p class="subtext">確定刪除「${esc(c.name)}」？</p><p class="hint">此類別目前沒有支出紀錄。刪除後將從類別清單移除，並同步至雲端，不會刪除任何記帳資料。</p><button class="primary danger" data-action="confirm-delete-category" data-id="${esc(key)}">確認刪除</button><button class="secondary" data-action="cancel-delete-category" data-id="${esc(key)}">取消</button>`);break;}
 case 'cancel-delete-category':openCategory(btn.dataset.id);break;
 case 'confirm-delete-category':{const key=btn.dataset.id;if(!key||key===UNC)break;if(await commit(s=>{if(!s.categories.some(c=>c.id===key))throw Error('找不到類別。');if(s.records.some(r=>r.categoryId===key))throw Error('此類別已有記帳紀錄，已停止刪除以保護資料。');s.categories=s.categories.filter(c=>c.id!==key);for(const f of s.fixed)if(f.categoryId===key)f.categoryId=UNC;})){if(draft.categoryId===key)draft.categoryId=UNC;if(filter===key)filter=null;modal.close();render();notify('類別已刪除');}break;}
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
// Live reorder: stable slots, finger-following row, and animated neighbouring rows.
const reducedMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function dragLayout(d,order,liveTop=null){
 let top=d.rows[0].top;
 for(const r of order){const target=r===d.active&&liveTop!==null?liveTop:top;r.el.style.setProperty('--drag-y',`${target-r.top}px`);top+=r.height;}
}
function moveDrag(y){
 const d=drag;if(!d||d.settling)return;
 const first=d.rows[0].top,last=d.rows[d.rows.length-1];
 const top=Math.max(first-6,Math.min(last.top+last.height-d.active.height+6,y-d.manager.getBoundingClientRect().top-d.grab));
 const center=top+d.active.height/2,others=d.rows.filter(r=>r!==d.active);
 const index=others.filter(r=>center>r.top+r.height/2).length;
 d.order=[...others];d.order.splice(index,0,d.active);dragLayout(d,d.order,top);
}
function dragFrame(){const d=drag;if(!d||d.settling)return;const bounds=screen.getBoundingClientRect(),y=d.y;let delta=0;if(y<bounds.top+54)delta=-Math.min(15,(bounds.top+54-y)/3);else if(y>bounds.bottom-54)delta=Math.min(15,(y-bounds.bottom+54)/3);if(delta){const prev=screen.scrollTop;screen.scrollTop+=delta;if(screen.scrollTop!==prev)moveDrag(y);}d.frame=requestAnimationFrame(dragFrame);}
function endDrag(commitDrop){
 const d=drag;if(!d||d.settling)return;d.settling=true;cancelAnimationFrame(d.frame);
 try{if(d.manager.hasPointerCapture(d.pointer))d.manager.releasePointerCapture(d.pointer);}catch(e){}
 const order=commitDrop?d.order:d.rows;d.row.classList.remove('dragging');d.row.classList.add('drag-settling');dragLayout(d,order);
 const finish=()=>{if(drag!==d)return;const ids=order.map(r=>r.el.dataset.categoryRow);drag=null;d.manager.classList.remove('is-dragging');d.row.classList.remove('drag-settling');for(const r of d.rows)r.el.style.removeProperty('--drag-y');if(commitDrop&&ids.join('|')!==d.start.join('|')){for(const r of order)d.manager.append(r.el);commitOrder(ids);}else render();};
 if(reducedMotion())finish();else setTimeout(finish,230);
}
// Pointer capture stays on the manager; native scrolling outside the handle is unchanged.
document.addEventListener('pointerdown',e=>{const handle=e.target.closest('[data-drag]');if(!handle||tab!=='categories'||drag||busy||modal.open||e.button!==0)return;const manager=handle.closest('.cat-manager'),row=handle.closest('[data-category-row]');if(!manager||!row)return;e.preventDefault();const rect=manager.getBoundingClientRect();const rows=[...manager.querySelectorAll('[data-category-row]')].map(el=>{const r=el.getBoundingClientRect();return {el,top:r.top-rect.top,height:r.height};});const active=rows.find(r=>r.el===row);if(!active)return;drag={manager,row,rows,active,order:[...rows],pointer:e.pointerId,y:e.clientY,grab:e.clientY-row.getBoundingClientRect().top,start:rows.map(r=>r.el.dataset.categoryRow),frame:0,settling:false};manager.classList.add('is-dragging');row.classList.add('dragging');try{manager.setPointerCapture(e.pointerId);}catch(err){}drag.frame=requestAnimationFrame(dragFrame);});
document.addEventListener('pointermove',e=>{if(!drag||drag.settling||e.pointerId!==drag.pointer)return;if(e.cancelable)e.preventDefault();drag.y=e.clientY;moveDrag(e.clientY);},{passive:false});
document.addEventListener('pointerup',e=>{if(drag&&!drag.settling&&e.pointerId===drag.pointer){if(e.cancelable)e.preventDefault();moveDrag(e.clientY);endDrag(true);}});
document.addEventListener('pointercancel',e=>{if(drag&&e.pointerId===drag.pointer)endDrag(false);});
document.addEventListener('lostpointercapture',e=>{if(drag&&e.pointerId===drag.pointer)endDrag(false);});
window.addEventListener('blur',()=>{if(drag&&!drag.settling)endDrag(false);});
window.addEventListener('resize',()=>{if(drag&&!drag.settling)endDrag(false);});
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
modal.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const form=e.target, data=new FormData(form);if(['fixed-form','fixed-pay-form','memo-form','memo-pay-form'].includes(form.id)){await managementSubmit(form,data);return;}if(form.id==='category-form'){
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
// V2.8 management data and UI. Dates are calendar dates; no charges are created by opening the app.
const validID=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x);
const whole=x=>Number.isSafeInteger(x)&&x>0&&x<=MAX_AMOUNT;
const optionalDate=x=>x===null||dateOK(x);
const textOK=(x,n,required=false)=>typeof x==='string'&&x.length<=n&&(!required||!!x.trim());
const checkManagement=(raw)=>{
 const old=raw.schema<3;
 const fixed=old&&raw.fixed===undefined?[]:Array.isArray(raw.fixed)?raw.fixed.map(f=>raw.schema<4?migrateFixedRule(f):f):raw.fixed, memos=old&&raw.memos===undefined?[]:raw.memos;
 if(!Array.isArray(fixed)||!Array.isArray(memos)||fixed.length>5000||memos.length>5000)throw Error('管理資料格式有誤，已停止以保護資料。');
 const ids=new Set(), links=new Set();
 for(const f of fixed){
  if(!f||!validID(f.id)||ids.has(f.id)||!textOK(f.name,80,true)||!['subscription','term','installment'].includes(f.type)||!whole(f.amount)||!['JPY','TWD'].includes(f.currency)||!['month','day','week','year'].includes(f.unit)||!Number.isSafeInteger(f.interval)||f.interval<1||f.interval>365||!optionalDate(f.startDate)||!optionalDate(f.nextDate)||!optionalDate(f.endDate)||!['unknown','auto','end'].includes(f.renew)||!textOK(f.method,80)||!textOK(f.note,500)||!validID(f.categoryId)||typeof f.archived!=='boolean'||!Number.isSafeInteger(f.anchorDay)||f.anchorDay<1||f.anchorDay>31||!Array.isArray(f.payments)||f.payments.length>10000)throw Error('固定支出資料有誤。');
  if(!validFixedRule(f))throw Error('固定扣款規則有誤。');
  ids.add(f.id);
  if(f.type==='installment'&&(!Number.isSafeInteger(f.total)||f.total<1||f.total>1200||f.payments.length>f.total||(f.basePaid!==null&&(!Number.isSafeInteger(f.basePaid)||f.basePaid<0||f.basePaid+f.payments.length>f.total))))throw Error('分期期數資料有誤。');
  const pids=new Set();
  for(const p of f.payments){if(!p||!validID(p.id)||pids.has(p.id)||!validID(p.recordId)||links.has(p.recordId)||!dateOK(p.date)||!optionalDate(p.due)||!whole(p.amount)||!['JPY','TWD'].includes(p.currency)||!whole(p.jpy)||!optionalDate(p.previousNext))throw Error('固定支出付款紀錄有誤或重複，請先確認同步衝突。');pids.add(p.id);links.add(p.recordId);}
 }
 for(const m of memos){
  if(!m||!validID(m.id)||ids.has(m.id)||!['note','receive','owe'].includes(m.type)||!textOK(m.name,80,true)||!textOK(m.person,80)||!textOK(m.note,1000)||!dateOK(m.date)||!optionalDate(m.due)||typeof m.done!=='boolean'||!['JPY','TWD'].includes(m.currency)||!Array.isArray(m.repayments)||m.repayments.length>10000)throw Error('備忘錄資料有誤。');ids.add(m.id);
  if(m.type!=='note'&&!whole(m.amount))throw Error('借貸金額有誤。');
  let sum=0;const rids=new Set();for(const p of m.repayments){if(!p||!validID(p.id)||rids.has(p.id)||!whole(p.amount)||!dateOK(p.date))throw Error('還款紀錄有誤。');rids.add(p.id);sum+=p.amount;}
  if(m.type==='note'?(m.amount!==0||m.repayments.length>0):(sum>m.amount||m.done))throw Error('備忘錄金額或狀態有誤。');
 }
 return {fixed:clone(fixed),memos:clone(memos)};
};
let manageView='home',showFixedArchive=false,showMemoHistory=false;
const originalMoney=(n,c)=>c==='TWD'?twd(n):money(n);
const paidCount=f=>f.basePaid===null?null:f.basePaid+f.payments.length;
const fixedComplete=f=>f.type==='installment'&&(paidCount(f)??f.payments.length)>=f.total;
const fixedActive=f=>!f.archived&&!fixedComplete(f);
const termPast=f=>f.type==='term'&&f.endDate&&f.endDate<localDate();
const dueAllowed=f=>!(f.scheduleMode==='once'&&f.payments.length)&&(!f.endDate||f.type!=='term'||f.renew==='auto'||(f.nextDate?f.nextDate<=f.endDate:!termPast(f)));
const fixedDue=f=>fixedActive(f)&&dueAllowed(f)&&f.nextDate&&f.nextDate<=localDate();
const repaymentTotal=m=>m.repayments.reduce((s,p)=>s+p.amount,0);
const remaining=m=>m.amount-repaymentTotal(m);
const memoClosed=m=>m.type==='note'?m.done:remaining(m)===0;
const typeName=f=>({subscription:'持續訂閱',term:'有期限',installment:'分期付款'}[f.type]);
// A rule is independent of the next unconfirmed occurrence. Legacy cursors are never advanced on migration.
function migrateFixedRule(f){
 if(!f||typeof f!=='object')return f;
 const mode=f.unit==='month'&&f.interval===1?'monthly':f.unit==='month'&&f.interval===12?'yearly':'custom';
 const ref=f.nextDate||f.payments?.slice(-1)[0]?.due||null;
 return {...f,scheduleMode:mode,billingDay:mode!=='custom'&&ref?f.anchorDay:null,billingMonth:mode==='yearly'&&ref?Number(ref.slice(5,7)):null,anchorDate:mode==='custom'?ref:null};
}
function validFixedRule(f){
 return ['monthly','yearly','custom','once'].includes(f.scheduleMode)&&
 (f.billingDay===null||f.billingDay==='last'||Number.isInteger(f.billingDay)&&f.billingDay>=1&&f.billingDay<=31)&&
 (f.billingMonth===null||Number.isInteger(f.billingMonth)&&f.billingMonth>=1&&f.billingMonth<=12)&&optionalDate(f.anchorDate)&&
 (f.scheduleMode!=='monthly'||f.unit==='month'&&f.interval===1)&&
 (f.scheduleMode!=='yearly'||(f.unit==='year'&&f.interval===1)||(f.unit==='month'&&f.interval===12))&&
 (f.scheduleMode!=='once'||f.type==='term');
}
const monthStep=f=>f.unit==='year'?12*f.interval:f.unit==='month'?f.interval:0;
const dayStep=f=>f.unit==='week'?7*f.interval:f.unit==='day'?f.interval:0;
function calendarDate(y,m,day){const first=new Date(y,m,1),last=new Date(first.getFullYear(),first.getMonth()+1,0).getDate();const v=localDate(new Date(first.getFullYear(),first.getMonth(),day==='last'?last:Math.min(day,last)));return dateOK(v)?v:null;}
function dayNumber(date){return Date.parse(date+'T00:00:00Z')/86400000;}
function cycleAt(date,f,n){
 if(!dateOK(date)||!Number.isSafeInteger(n)||n<0)return null;if(n===0)return date;if(f.scheduleMode==='once')return null;
 const [y,m,d]=date.split('-').map(Number),days=dayStep(f);
 if(days){const v=localDate(new Date(y,m-1,d+n*days));return dateOK(v)?v:null;}
 return calendarDate(y,m-1+n*monthStep(f),f.billingDay==='last'?'last':f.anchorDay);
}
const nextCycle=(date,f)=>cycleAt(date,f,1);
// Jump whole intervals, rather than looping through years of daily payments.
function firstCycleAtOrAfter(date,f,min){
 if(!dateOK(date)||!dateOK(min))return {date:null,skipped:0};if(date>=min)return {date,skipped:0};if(f.scheduleMode==='once')return {date:null,skipped:1};
 const days=dayStep(f),months=monthStep(f);let n=days?Math.max(0,Math.floor((dayNumber(min)-dayNumber(date))/days)):Math.max(0,Math.floor((monthIndex(min.slice(0,7))-monthIndex(date.slice(0,7)))/months));
 let value=cycleAt(date,f,n);if(value&&value<min)value=cycleAt(date,f,++n);return {date:value,skipped:n};
}
function ruleFirst(f,today=localDate()){
 const min=f.startDate&&f.startDate>today?f.startDate:today,[y,m]=min.split('-').map(Number);
 if(f.scheduleMode==='once')return f.anchorDate;
 if(f.scheduleMode==='custom')return f.anchorDate?firstCycleAtOrAfter(f.anchorDate,f,min).date:null;
 if(f.billingDay===null||f.scheduleMode==='yearly'&&f.billingMonth===null)return null;
 const month=f.scheduleMode==='yearly'?f.billingMonth-1:m-1;
 const date=calendarDate(y,month,f.billingDay);return date&&date<min?nextCycle(date,f):date;
}
const ruleSignature=f=>JSON.stringify([f.scheduleMode,f.unit==='month'&&f.scheduleMode==='yearly'?'year':f.unit,f.scheduleMode==='yearly'?1:f.interval,f.billingDay,f.billingMonth,f.anchorDate,f.startDate]);
function nextForRule(f,old,today=localDate()){
 if(fixedComplete(f))return null;
 if(old&&ruleSignature(f)===ruleSignature(old)&&!(fixedComplete(old)&&!fixedComplete(f)))return old.nextDate;
 let date=ruleFirst(f,today);const last=f.payments.map(p=>p.due||p.date).filter(Boolean).sort().pop();
 // Changing a rule must not charge already-confirmed occurrences again.
 if(last&&date&&date<=last){if(f.scheduleMode==='once')return null;const [y,m,d]=last.split('-').map(Number);date=firstCycleAtOrAfter(date,f,localDate(new Date(y,m-1,d+1))).date;}
 if(f.scheduleMode==='once'&&f.payments.length)return null;
 return date;
}
const ruleDayLabel=d=>d==='last'?'月底':d===null?'日期未設定':`${d} 日`;
const cycleLabel=f=>f.scheduleMode==='once'?'一次性':f.scheduleMode==='monthly'?'每月':f.scheduleMode==='yearly'?'每年':`每 ${f.interval} ${{day:'天',week:'週',month:'個月',year:'年'}[f.unit]}`;
const ruleLabel=f=>f.scheduleMode==='monthly'?`每月 ${ruleDayLabel(f.billingDay)}`:f.scheduleMode==='yearly'?(f.billingMonth&&f.billingDay!==null?`每年 ${f.billingMonth} 月 ${ruleDayLabel(f.billingDay)}`:'每年 · 日期未設定'):f.scheduleMode==='once'?'一次性預付':cycleLabel(f);
const monthly=f=>f.scheduleMode==='once'?(f.startDate&&f.endDate&&f.endDate>=f.startDate?f.amount/Math.max(1,(dayNumber(f.endDate)-dayNumber(f.startDate)+1)/(365.2425/12)):0):f.amount/(dayStep(f)?dayStep(f)/(365.2425/12):monthStep(f));
function monthPlan(items,ym){
 const first=ym+'-01',last=calendarDate(Number(ym.slice(0,4)),Number(ym.slice(5,7))-1,'last'),rows=[];
 for(const f of items){
  for(const p of f.payments){const due=p.due||p.date;if(due>=first&&due<=last)rows.push({f,date:due,paid:true,p,amount:p.amount,currency:p.currency});}
  if(!fixedActive(f)||!dueAllowed(f)||!f.nextDate)continue;
  const {date:start,skipped}=firstCycleAtOrAfter(f.nextDate,f,first);let date=start,n=0;
  const left=f.type==='installment'?Math.max(0,f.total-(paidCount(f)??f.payments.length)-skipped):Infinity;
  while(date&&date<=last&&n<left&&n<31&&(!f.endDate||f.type!=='term'||f.renew==='auto'||date<=f.endDate)){
   if(!f.payments.some(p=>p.due===date))rows.push({f,date,paid:false,amount:f.amount,currency:f.currency});
   date=nextCycle(date,f);n++;
  }
 }
 return rows.sort((a,b)=>a.date.localeCompare(b.date)||a.f.name.localeCompare(b.f.name));
}
function fixedMonthHTML(){
 const ym=thisMonth(),rows=monthPlan(state.fixed,ym),paid=rows.filter(r=>r.paid),waiting=rows.filter(r=>!r.paid),overdue=state.fixed.filter(f=>fixedDue(f)&&f.nextDate<ym+'-01'),pct=rows.length?Math.round(paid.length/rows.length*100):0;
 const total=arr=>totalsText(arr,r=>r.amount);
 const row=r=>`<div class="fixed-calendar-row"><span class="fixed-calendar-date">${esc(r.date.slice(5).replace('-','/'))}</span><button type="button" class="fixed-calendar-name" data-action="fixed-edit" data-id="${esc(r.f.id)}"><strong>${esc(r.f.name)}</strong><small class="${r.paid?'fixed-done':r.date<=localDate()?'fixed-pending':''}">${r.paid?'已付款':r.date<=localDate()?'待確認':'預計扣款'}</small></button><strong class="fixed-calendar-amount">${originalMoney(r.amount,r.currency)}</strong>${!r.paid&&r.date===r.f.nextDate?`<button type="button" class="fixed-calendar-check" data-action="fixed-pay" data-id="${esc(r.f.id)}" aria-label="確認 ${esc(r.f.name)} 扣款">${icon('right')}</button>`:r.paid?`<span class="fixed-calendar-check fixed-done">${icon('check')}</span>`:''}</div>`;
 return `<div class="panel manage-summary fixed-month-summary"><span class="item-meta">${ym.slice(0,4)} 年 ${Number(ym.slice(5))} 月 · 本月排程金額</span><strong>${total(rows)}</strong><div class="manage-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="本月付款確認進度"><i style="width:${pct}%"></i></div><div class="fixed-month-amounts"><div><span>已付款</span><strong class="fixed-done">${total(paid)}</strong></div><div><span>待付款</span><strong>${total(waiting)}</strong></div></div><span class="fixed-month-count">已確認 ${paid.length} / ${rows.length} 筆</span>${overdue.length?`<p class="fixed-pending fixed-overdue">${overdue.length} 項有上月以前的待確認扣款，請先確認最早一筆。</p>`:''}</div>${rows.length?`<h2 class="block-title">本月扣款</h2><div class="panel manage-list fixed-calendar">${rows.map(row).join('')}</div>`:''}`;
}
function totalsText(items,value){const j=items.filter(x=>x.currency==='JPY').reduce((s,x)=>s+value(x),0),t=items.filter(x=>x.currency==='TWD').reduce((s,x)=>s+value(x),0);return money(Math.round(j))+(t?' + '+twd(Math.round(t)):'');}
const fixedSummary=()=>totalsText(state.fixed.filter(f=>fixedActive(f)&&(f.scheduleMode==='once'||dueAllowed(f))&&(!termPast(f)||f.renew==='auto')),monthly);
const memoSign=type=>type==='receive'?'+':'−';
const signedMemoMoney=(n,c,type)=>(n?memoSign(type):'')+originalMoney(n,c);
const memoGlyph=type=>type==='note'?icon('note'):`<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" aria-hidden="true"><path d="M5 14H23${type==='receive'?' M14 5V23':''}"/></svg>`;
function memoSummary(type){const items=state.memos.filter(m=>m.type===type&&!memoClosed(m));const j=items.filter(m=>m.currency==='JPY').reduce((a,m)=>a+remaining(m),0),t=items.filter(m=>m.currency==='TWD').reduce((a,m)=>a+remaining(m),0);return `<strong>${signedMemoMoney(j||!t?j:t,j||!t?'JPY':'TWD',type)}</strong>${j&&t?`<small>${signedMemoMoney(t,'TWD',type)}</small>`:''}`;}

const manageButton=(action,label,key='',cls='secondary')=>`<button type="button" class="${cls}" data-action="${action}" ${key?`data-id="${esc(key)}"`:''}>${label}</button>`;
const manageBack=()=>'<button class="manage-back" data-action="manage-home">'+icon('left')+' 管理</button>';
function managementHTML(){
 const head=heading(manageView==='fixed'?'固定支出':manageView==='memo'?'備忘錄':'管理',manageView==='fixed'?'RECURRING EXPENSES':manageView==='memo'?'MEMOS & BALANCES':'MANAGEMENT');
 if(manageView==='home')return head+`<div class="panel manage-home-panel">${settingRow('calendar','固定支出',`每月預估 ${fixedSummary()} · ${state.fixed.filter(fixedDue).length} 項待確認`,'manage-fixed')}${settingRow('note','備忘錄',`${state.memos.filter(m=>!memoClosed(m)).length} 項待處理`,'manage-memo')}</div><p class="hint">管理未來的固定支出，以及尚未結清的借貸與代購。只有確認記帳的支出會進入月覽。</p>`;
 if(manageView==='fixed'){
  const active=state.fixed.filter(fixedActive),inactive=state.fixed.filter(f=>!fixedActive(f));
  const row=f=>{const count=paidCount(f),due=fixedDue(f),p=f.type==='installment'?count===null?`已記 ${f.payments.length} 期 · 歷史期數待確認`:`已付款 ${count} / ${f.total} 期`:ruleLabel(f);const status=f.archived?'已停用':fixedComplete(f)?'已付清':f.scheduleMode==='once'&&f.payments.length?'已付款':!dueAllowed(f)?(f.renew==='end'?'不續約':'續約待確認'):due?'待確認扣款':f.nextDate?`下次 ${dateLabel(f.nextDate)}`:'扣款日未設定';return `<div class="manage-row"><button class="manage-item" data-action="fixed-edit" data-id="${esc(f.id)}"><span class="manage-symbol">${icon(f.type==='installment'?'wallet':'calendar')}</span><span class="manage-item-main"><strong>${esc(f.name)}</strong><small>${esc(p)} · ${esc(status)}</small>${f.endDate?`<small>到期 ${esc(f.endDate)}${termPast(f)?' · 已到期':''}</small>`:''}</span><span class="manage-value"><strong>${originalMoney(f.amount,f.currency)}</strong><small>${cycleLabel(f)}</small></span></button>${f.type==='installment'&&count!==null?`<div class="manage-progress"><i style="width:${Math.min(100,count/f.total*100)}%"></i></div><div class="manage-small">剩餘 ${originalMoney((f.total-count)*f.amount,f.currency)}（依目前每期金額估算）</div>`:''}${fixedActive(f)&&dueAllowed(f)?manageButton('fixed-pay',due?'確認扣款':'登記已付款',f.id,'secondary manage-pay'):''}</div>`;};
  return head+manageBack()+fixedMonthHTML()+`<div class="panel manage-summary"><span class="item-meta">預估每月固定負擔</span><strong>${fixedSummary()}</strong><p class="hint">依付款週期平均，台幣獨立顯示。日期未定不列入本月排程；預付需有起迄日才計入平均。</p></div><button class="primary manage-add" data-action="fixed-add">${icon('plus')} 新增固定支出</button>`+['subscription','term','installment'].map(t=>{const a=active.filter(f=>f.type===t);return a.length?`<h2 class="block-title">${typeName({type:t})}</h2><div class="panel manage-list">${a.sort((a,b)=>(a.nextDate||'9999').localeCompare(b.nextDate||'9999')).map(row).join('')}</div>`:'';}).join('')+(!active.length?'<p class="hint manage-empty">還沒有使用中的固定支出。先加入服務，日期不確定可以留空。</p>':'')+(inactive.length?manageButton('fixed-history',`${showFixedArchive?'收合':'查看'}已停用／付清（${inactive.length}）`)+(showFixedArchive?`<div class="panel manage-list">${inactive.map(row).join('')}</div>`:''):'');
 }
 const row=m=>`<button class="manage-item manage-memo-row" data-action="memo-edit" data-id="${esc(m.id)}"><span class="manage-symbol ${m.type}">${memoGlyph(m.type)}</span><span class="manage-item-main"><strong>${esc(m.name)}</strong><small>${m.person?esc(m.person)+' · ':''}${esc(dateLabel(m.date))}${m.due?' · 期限 '+esc(dateLabel(m.due)):''}</small>${m.note?`<small class="manage-note-preview">${esc(m.note)}</small>`:''}</span>${m.type!=='note'?`<span class="manage-value ${m.type}"><strong>${signedMemoMoney(remaining(m),m.currency,m.type)}</strong><small>${memoClosed(m)?'已結清':'待結清'}</small></span>`:''}</button>`;
 const open=state.memos.filter(m=>!memoClosed(m)),closed=state.memos.filter(memoClosed);
 return head+manageBack()+`<div class="manage-balances"><div class="memo-balance receive"><span>別人欠我</span>${memoSummary('receive')}</div><div class="memo-balance owe"><span>我欠別人</span>${memoSummary('owe')}</div></div><button class="primary manage-add" data-action="memo-add">${icon('plus')} 新增備忘錄</button>`+[['待結清',open.filter(m=>m.type!=='note')],['一般備忘',open.filter(m=>m.type==='note')]].map(([title,arr])=>arr.length?`<h2 class="block-title">${title}</h2><div class="panel manage-list">${arr.map(row).join('')}</div>`:'').join('')+(!open.length?'<p class="hint manage-empty">目前沒有待處理事項。借貸與代購不會自動計入月覽。</p>':'')+(closed.length?manageButton('memo-history',`${showMemoHistory?'收合':'查看'}已完成／結清（${closed.length}）`)+(showMemoHistory?`<div class="panel manage-list">${closed.map(row).join('')}</div>`:''):'');
}
const opt=(value,label,current)=>`<option value="${esc(value)}" ${value===current?'selected':''}>${esc(label)}</option>`;
const formText=(name,label,value='',max=80,required=false)=>`<label class="field">${label}<input name="${name}" maxlength="${max}" value="${esc(value)}" ${required?'required':''}></label>`;
const formDate=(name,label,value=null,required=false)=>`<label class="field">${label}<input name="${name}" type="date" value="${esc(value||'')}" min="1900-01-01" max="9999-12-31" ${required?'required':''}></label>`;
const formNum=(name,label,value='',min=1,max=MAX_AMOUNT,required=true)=>`<label class="field">${label}<input name="${name}" type="number" inputmode="numeric" min="${min}" max="${max}" step="1" value="${esc(value??'')}" ${required?'required':''}></label>`;
const currencySelect=c=>`<label class="field">幣別<select name="currency">${opt('JPY','JPY · 日圓',c)}${opt('TWD','TWD · 台幣',c)}</select></label>`;
const categoryOptions=key=>state.categories.filter(c=>!c.archived||c.id===key);
function categoryPicker(key){const c=categoryOf(key);return `<div class="field category-picker"><span>類別</span><input type="hidden" name="category" value="${esc(c.id)}"><button class="category-trigger" type="button" data-action="pick-category" aria-expanded="false" aria-haspopup="listbox"><span class="category-chosen">${dot(c.color)}${esc(c.name)}${c.archived?'（已封存）':''}</span>${icon('down')}</button><div class="category-menu" role="listbox" aria-label="選擇類別" hidden>${categoryOptions(c.id).map(x=>`<button type="button" role="option" data-action="choose-category" data-id="${esc(x.id)}" aria-selected="${x.id===c.id}">${dot(x.color)}<span>${esc(x.name)}${x.archived?'（已封存）':''}</span>${icon('check')}</button>`).join('')}</div></div>`;}
const noteField=(v,max=500)=>`<label class="field">備註<textarea name="note" maxlength="${max}" rows="3">${esc(v||'')}</textarea></label>`;
const manageFormEnd=label=>`<p class="form-error" hidden></p><button type="submit" class="primary">${label}</button>`;
const billingDayOptions=v=>opt('','尚未確認',v===null?'':String(v))+Array.from({length:31},(_,i)=>opt(String(i+1),`${i+1} 日`,String(v))).join('')+opt('last','最後一天',String(v));
const billingMonthOptions=v=>opt('','尚未確認',v===null?'':String(v))+Array.from({length:12},(_,i)=>opt(String(i+1),`${i+1} 月`,String(v))).join('');
function openFixed(key=''){
 const f=key?state.fixed.find(x=>x.id===key):null;if(key&&!f)return;
 const d=f||{name:'',type:'subscription',currency:'JPY',amount:'',unit:'month',interval:1,startDate:null,nextDate:null,endDate:null,renew:'unknown',method:'',note:'',categoryId:UNC,total:24,basePaid:null,payments:[],scheduleMode:'monthly',billingDay:null,billingMonth:null,anchorDate:null,anchorDay:1};
 const day=d.billingDay,month=d.billingMonth,cycle=d.scheduleMode,anchor=d.anchorDate||d.nextDate||null;
 const unit=cycle==='custom'?d.unit:'month',interval=cycle==='custom'?d.interval:1;
 sheet(f?'編輯固定支出':'新增固定支出',`<form id="fixed-form" data-id="${esc(key)}">${formText('name','項目名稱',d.name,80,true)}<label class="field">支出類型<select name="type" ${d.payments.length?'disabled':''}>${opt('subscription','持續訂閱',d.type)}${opt('term','有期限的服務',d.type)}${opt('installment','分期付款',d.type)}</select></label><div class="manage-grid">${currencySelect(d.currency)}${formNum('amount','每次付款金額',d.amount)}</div><label class="field">付款週期<select name="cycle">${opt('monthly','每月',cycle)}${opt('yearly','每年',cycle)}${opt('custom','自訂',cycle)}${opt('once','一次性預付',cycle)}</select></label><div data-fixed-monthly><label class="field">固定扣款日<span class="fixed-rule-line"><span>每月</span><select name="monthlyDay" aria-label="每月扣款日">${billingDayOptions(day)}</select></span></label></div><div data-fixed-yearly><label class="field">固定扣款日<span class="fixed-rule-line"><span>每年</span><select name="billingMonth" aria-label="扣款月份">${billingMonthOptions(month)}</select><select name="yearlyDay" aria-label="扣款日">${billingDayOptions(day)}</select></span></label></div><div data-fixed-custom><label class="field">付款間隔<span class="fixed-rule-line fixed-interval-line"><span>每</span><input name="interval" aria-label="付款間隔數字" type="number" inputmode="numeric" min="1" max="365" step="1" value="${interval}" required><select name="unit" aria-label="付款間隔單位">${opt('day','天',unit)}${opt('week','週',unit)}${opt('month','個月',unit)}${opt('year','年',unit)}</select></span></label>${formDate('anchorDate','週期基準日（選填）',anchor)}<p class="hint fixed-rule-hint">以這一天為基準，按間隔自動排程。日期不確定可留空。</p></div><div data-fixed-once>${formDate('onceDate','預付日期（選填）',cycle==='once'?d.anchorDate:null)}</div><div class="fixed-next-preview" aria-live="polite"><span>預計下次扣款</span><strong data-next-preview>尚未設定</strong><small data-next-hint>依付款週期自動計算</small></div><div data-fixed-installment><div class="manage-grid">${formNum('total','總期數',d.total||24,1,1200)}${formNum('basePaid','初始已付期數',d.basePaid,0,1200,false)}</div><p class="hint">初始已付指使用本功能前已付款的期數；之後確認的 ${d.payments.length} 筆會另外累加。不確定可留空。</p></div>${formDate('startDate','開始日期（選填）',d.startDate)}<div data-fixed-term>${formDate('endDate','到期日（選填）',d.endDate)}<label class="field">到期後<select name="renew">${opt('unknown','尚未確認',d.renew)}${opt('auto','自動續約',d.renew)}${opt('end','不續約',d.renew)}</select></label><p class="hint">一次性預付不會重複記帳；續約時請確認新的付款及到期日。</p></div>${formText('method','付款方式（選填）',d.method)}${categoryPicker(d.categoryId)}${noteField(d.note)}${manageFormEnd(f?'儲存修改':'新增固定支出')}</form>${f?fixedHistory(f)+manageButton('fixed-archive',f.archived?'恢復使用':'停用（保留紀錄）',f.id)+(!f.payments.length?manageButton('fixed-delete','刪除固定支出',f.id,'secondary danger'):''):''}`);syncFixedForm();
}
function fixedRuleFromForm(d,old){
 const scheduleMode=strField(d,'cycle'),unit=scheduleMode==='custom'?strField(d,'unit'):scheduleMode==='yearly'?'year':'month',interval=scheduleMode==='custom'?Number(d.get('interval')):1;
 const parsedDay=v=>v==='last'?'last':v?Number(v):null;
 const billingDay=scheduleMode==='monthly'?parsedDay(strField(d,'monthlyDay')):scheduleMode==='yearly'?parsedDay(strField(d,'yearlyDay')):null;
 const billingMonth=scheduleMode==='yearly'&&strField(d,'billingMonth')?Number(d.get('billingMonth')):null;
 const anchorDate=scheduleMode==='custom'?dateField(d,'anchorDate'):scheduleMode==='once'?dateField(d,'onceDate'):null;
 const anchorDay=billingDay==='last'?31:billingDay??(anchorDate?(old?.scheduleMode==='custom'&&old.anchorDate===anchorDate?old.anchorDay:Number(anchorDate.slice(8))):1);
 return {scheduleMode,unit,interval,billingDay,billingMonth,anchorDate,anchorDay,startDate:dateField(d,'startDate')};
}
function syncFixedForm(){
 const f=$('#fixed-form',modal);if(!f)return;const type=$('[name=type]',f).value,c=$('[name=cycle]',f),once=c.querySelector('[value=once]');once.hidden=type!=='term';once.disabled=type!=='term';if(c.value==='once'&&type!=='term')c.value='monthly';const cycle=c.value;
 for(const [selector,show] of [['[data-fixed-custom]',cycle==='custom'],['[data-fixed-monthly]',cycle==='monthly'],['[data-fixed-yearly]',cycle==='yearly'],['[data-fixed-once]',cycle==='once'],['[data-fixed-installment]',type==='installment'],['[data-fixed-term]',type==='term']]){const el=$(selector,f);el.hidden=!show;el.querySelectorAll('input,select').forEach(i=>i.disabled=!show);}
 const old=state.fixed.find(x=>x.id===f.dataset.id),d=new FormData(f),rule=fixedRuleFromForm(d,old),obj={...rule,type,total:type==='installment'?Number(d.get('total')):0,basePaid:strField(d,'basePaid')===''?null:Number(d.get('basePaid')),payments:old?.payments||[],endDate:dateField(d,'endDate'),renew:strField(d,'renew')};
 const valid=validFixedRule(obj)&&Number.isSafeInteger(rule.interval)&&rule.interval>=1&&rule.interval<=365&&optionalDate(rule.startDate),date=valid?nextForRule(obj,old):null;
 $('[data-next-preview]',f).textContent=date?date.replaceAll('-','/'):fixedComplete(obj)?'已付清':cycle==='once'&&obj.payments.length?'已付款':'尚未設定';
 $('[data-next-hint]',f).textContent=!valid?'請確認付款週期':old&&ruleSignature(obj)!==ruleSignature(old)&&old.nextDate&&old.nextDate<localDate()?'變更規則將從現在重新排程；舊付款紀錄保留。':date&&obj.endDate&&type==='term'&&obj.renew!=='auto'&&date>obj.endDate?'已超過服務期限，不會產生待付款。':date&&old&&date===old.nextDate&&date<localDate()?'有尚未確認的扣款，會保留到確認為止。':'依付款週期自動計算';
}
function fixedHistory(f){if(!f.payments.length)return '';return `<h2 class="block-title">付款紀錄</h2><div class="manage-history">${f.payments.slice().reverse().map(p=>`<div><span>${esc(p.date)} · ${originalMoney(p.amount,p.currency)}${!state.records.some(r=>r.id===p.recordId)?' · 原支出已刪除':''}</span><strong>${money(p.jpy)}</strong></div>`).join('')}</div>${manageButton('fixed-undo','取消最後一次確認（保留正式支出）',f.id)}`;}
let payRecordChoices=[];
function payRecordLabel(r){return r.date+' · '+currencyText(r)+' · '+categoryOf(r.categoryId).name+(r.note?' · '+r.note:'');}
function payRecordOptions(q=''){return payRecordChoices.filter(r=>payRecordLabel(r).toLowerCase().includes(q.toLowerCase())).slice(0,100).map(r=>`<option value="${esc(r.id)}">${esc(payRecordLabel(r))}</option>`).join('');}
function openFixedPay(key){const f=state.fixed.find(x=>x.id===key);if(!f||!fixedActive(f)||!dueAllowed(f))return;const used=new Set(state.fixed.flatMap(x=>x.payments.map(p=>p.recordId)));payRecordChoices=state.records.filter(r=>!used.has(r.id)).sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt);sheet('確認付款',`<p class="subtext">${esc(f.name)}${f.nextDate?' · 預計 '+esc(f.nextDate):' · 扣款日未設定'}</p><form id="fixed-pay-form" data-id="${esc(f.id)}"><label class="field">記帳方式<select name="mode">${opt('new','新增一筆正式支出','new')}${opt('link','連結已記帳的支出','new')}</select></label><div data-pay-new>${formDate('date','實際付款日期',localDate(),true)}${formNum('amount',`實際付款金額（${f.currency}）`,f.amount)}${categoryPicker(f.categoryId)}${f.currency==='TWD'?'<label class="field">手動匯率（選填）<span class="fx-rate-equation manage-rate"><span>1 TWD =</span><input name="rate" type="number" inputmode="decimal" min="0.000000001" max="1000" step="any" placeholder="自動取得"><span>JPY</span></span></label><p class="hint">未填時依付款日取得參考匯率。若無法取得，請手動填入。</p>':''}</div><div data-pay-link hidden><label class="field">搜尋已記帳支出<input name="search" placeholder="日期、備註、金額或類別"></label><label class="field">選擇既有支出<select name="record" size="5" aria-label="選擇既有支出">${payRecordOptions()}</select></label><p class="hint">連結既有支出不會再建立新紀錄。最多顯示 100 筆搜尋結果。</p></div><p class="hint">確認後按原扣款規則推進下一期；日期未設定時仍保留未設定。一次性預付確認後不再重複扣款。</p>${manageFormEnd('確認並儲存')}</form>`);syncPayForm();}
function syncPayForm(){const f=$('#fixed-pay-form',modal);if(!f)return;const link=$('[name=mode]',f).value==='link';for(const [sel,show] of [['[data-pay-new]',!link],['[data-pay-link]',link]]){const el=$(sel,f);el.hidden=!show;el.querySelectorAll('input,select').forEach(i=>i.disabled=!show);}const s=$('[name=record]',f);s.required=link;}
let memoReturn=null,memoSelectorObserver=null;
// Match the supplied round.svg corner control points without border-image painting
// on the moving layer. Keep the corner extents from v2.8.4 at every width.
function memoSelectorPath(w,h,extent,inset=0){
 const pts=[[0,19.2],[0,12.4794],[0,9.11905],[1.30792,6.55211],[2.4584,4.29417],[4.29417,2.4584],[6.55211,1.30792],[9.11905,0],[12.4794,0],[19.2,0]];
 const a=Math.min(extent,(w-2*inset)/2,(h-2*inset)/2),W=w-2*inset,H=h-2*inset;
 const point=(p,i)=>{const x=p[0]*a/19.2,y=p[1]*a/19.2;return [[x,y],[W-y,x],[W-x,H-y],[y,H-x]][i].map(v=>+(v+inset).toFixed(4)).join(' ');};
 let d='M'+point(pts[0],0);for(let i=0;i<4;i++){if(i)d+=' L'+point(pts[0],i);for(let k=1;k<10;k+=3)d+=' C'+pts.slice(k,k+3).map(p=>point(p,i)).join(' ');}return d+' Z';
}
function stopMemoSelector(){memoSelectorObserver?.disconnect();memoSelectorObserver=null;}
function sizeMemoSelector(){
 const options=$('.memo-type-options',modal);if(!options||!modal.open)return;
 const track=$('.memo-type-track',options),thumb=$('.memo-type-thumb',options),svg=$('svg',thumb);
 const size=options.getBoundingClientRect(),t=thumb.getBoundingClientRect();if(!size.width||!t.width||!t.height)return;
 track.setAttribute('viewBox',`0 0 ${size.width} ${size.height}`);$('path',track).setAttribute('d',memoSelectorPath(size.width,size.height,15.64));
 svg.setAttribute('viewBox',`0 0 ${t.width} ${t.height}`);const d=memoSelectorPath(t.width,t.height,12.88,.85);svg.querySelectorAll('path').forEach(p=>p.setAttribute('d',d));
 options.dataset.svgReady='true';
}
function initMemoSelector(){
 stopMemoSelector();const options=$('.memo-type-options',modal);if(!options)return;
 sizeMemoSelector();if(typeof ResizeObserver==='function'){memoSelectorObserver=new ResizeObserver(sizeMemoSelector);memoSelectorObserver.observe(options);}
}
window.addEventListener('resize',sizeMemoSelector);

function openMemo(key=''){
 const m=key?state.memos.find(x=>x.id===key):null;if(key&&!m)return;const d=m||{type:'receive',name:'',person:'',currency:'JPY',amount:'',date:localDate(),due:null,note:'',repayments:[],done:false};
 sheet(m?'編輯備忘錄':'新增備忘錄',`<form id="memo-form" data-id="${esc(key)}"><fieldset class="memo-type-field" ${d.repayments.length?'disabled':''}><legend class="sr-only">類型</legend><div class="memo-type-options" data-kind="${d.type}" data-side="${d.type==='owe'?'owe':'receive'}"><svg class="memo-type-track" aria-hidden="true" focusable="false"><path fill="#e9ede5"/></svg><span class="memo-type-thumb" aria-hidden="true"><svg focusable="false"><path class="memo-thumb-receive" fill="#ffffff" stroke="#7EBF96" stroke-width="1.7"/><path class="memo-thumb-owe" fill="#ffffff" stroke="#E88978" stroke-width="1.7"/></svg></span>${[['receive','別人欠我'],['owe','我欠別人']].map(([v,label])=>`<label class="memo-type-option ${v}"><input class="sr-only" type="radio" name="type" value="${v}" ${d.type===v?'checked':''}><span>${memoGlyph(v)}${label}</span></label>`).join('')}</div><label class="memo-type-option memo-type-note"><input class="sr-only" type="radio" name="type" value="note" ${d.type==='note'?'checked':''}><span>${memoGlyph('note')}一般備忘</span></label><p class="memo-type-lock" ${d.repayments.length?'':'hidden'}>已有還款紀錄，類型與幣別不可變更。</p></fieldset>${formText('name','標題',d.name,80,true)}<div data-memo-money><div class="manage-grid">${currencySelect(d.currency)}${formNum('amount','金額',d.amount||'')}</div>${formText('person','對象（選填）',d.person)}</div>${formDate('date','日期',d.date,true)}${formDate('due','預計處理／還款日（選填）',d.due)}${noteField(d.note,1000)}${manageFormEnd(m?'儲存修改':'新增備忘錄')}</form>${m?`<div data-memo-history>${m.type==='note'?manageButton('memo-done',m.done?'恢復待處理':'標記完成',m.id):memoPaymentHistory(m)}</div>`:''}${m?manageButton('memo-delete','刪除備忘錄',m.id,'secondary danger'):''}`,true);modal.scrollTop=0;syncMemoForm();initMemoSelector();if(d.repayments.length)$('[name=currency]',modal).disabled=true;
}
function syncMemoForm(){
 const f=$('#memo-form',modal);if(!f)return;
 const type=$('[name=type]:checked',f)?.value||'note',show=type!=='note',el=$('[data-memo-money]',f),options=$('.memo-type-options',f),field=$('.memo-type-field',f);
 if(options.dataset.kind!==type)options.dataset.kind=type;
 if(field.dataset.kind!==type)field.dataset.kind=type;
 if(show&&options.dataset.side!==type)options.dataset.side=type;
 // Switching between receivable and payable only moves the visual thumb.
 // Never toggle the amount fields or reset their values on this path.
 const locked=!!state.memos.find(x=>x.id===f.dataset.id)?.repayments.length;
 if(el.hidden===show)el.hidden=!show;
 for(const input of el.querySelectorAll('input,select')){const disabled=!show||(locked&&input.name==='currency');if(input.disabled!==disabled)input.disabled=disabled;}
}
function refreshMemoEditor(key){
 const m=state.memos.find(x=>x.id===key),f=$('#memo-form',modal),history=$('[data-memo-history]',modal);
 if(!m||!f||f.dataset.id!==key||!history)return false;
 const locked=m.repayments.length>0,field=$('.memo-type-field',f);
 field.disabled=locked;$('.memo-type-lock',field).hidden=!locked;
 syncMemoForm();history.innerHTML=memoPaymentHistory(m);return true;
}
function returnMemoEditor(key){
 const saved=memoReturn;memoReturn=null;
 if(saved&&saved.key===key&&state.memos.some(m=>m.id===key)){
  modal.classList.add('memo-editor');modal.replaceChildren(saved.sheet);refreshMemoEditor(key);initMemoSelector();modal.scrollTop=saved.scroll;
 }else if(state.memos.some(m=>m.id===key)){openMemo(key);modal.scrollTop=0;}
 else modal.close();
}
function closeMemoPay(){if(memoReturn&&$('#memo-pay-form',modal)){returnMemoEditor(memoReturn.key);return true;}return false;}
function memoPaymentHistory(m){const left=remaining(m);return `<div class="panel manage-debt ${m.type}"><span class="item-meta">尚未結清</span><strong>${signedMemoMoney(left,m.currency,m.type)}</strong><div class="manage-progress"><i style="width:${repaymentTotal(m)/m.amount*100}%"></i></div><p class="hint">已結清 ${originalMoney(repaymentTotal(m),m.currency)} / ${originalMoney(m.amount,m.currency)}</p></div>${left?manageButton('memo-pay','登記部分還款',m.id)+manageButton('memo-settle','全部結清',m.id):''}${m.repayments.length?`<h2 class="block-title">還款紀錄</h2><div class="manage-history">${m.repayments.slice().reverse().map(p=>`<div><span>${esc(p.date)}</span><strong>${originalMoney(p.amount,m.currency)}</strong></div>`).join('')}</div>${manageButton('memo-undo','取消最後一筆還款',m.id)}`:''}`;}
function openMemoPay(key,all=false){const m=state.memos.find(x=>x.id===key);if(!m||m.type==='note'||remaining(m)<=0)return;
 const f=$('#memo-form',modal);if(f&&f.dataset.id===key){
  // A repayment uses the saved debt amount and currency, not an unsaved change.
  if($('[name=type]:checked',f)?.value!==m.type||$('[name=currency]',f).value!==m.currency||Number($('[name=amount]',f).value)!==m.amount){formError('請先儲存類型、幣別或金額的修改，再登記還款。');$('.form-error',f).scrollIntoView({block:'nearest'});return;}
  memoReturn={key,sheet:$('.sheet',modal),scroll:modal.scrollTop};
 }
 stopMemoSelector();sheet(all?'全部結清':'登記還款',`<p class="subtext">${esc(m.name)} · 尚未結清 ${originalMoney(remaining(m),m.currency)}</p><form id="memo-pay-form" data-id="${esc(m.id)}">${formNum('amount',`還款金額（${m.currency}）`,all?remaining(m):'',1,remaining(m))}${formDate('date','還款日期',localDate(),true)}${manageFormEnd('確認還款')}</form>`);modal.scrollTop=0;}
async function finishManage(transform,message){if(await commit(transform)){modal.close();render();notify(message);return true;}return false;}
const dateField=(d,k)=>String(d.get(k)||'')||null;
const strField=(d,k)=>String(d.get(k)||'').trim();
async function managementSubmit(form,d){const key=form.dataset.id;
 try{
  if(form.id==='fixed-form'){
   const old=state.fixed.find(x=>x.id===key),type=old?.payments.length?old.type:strField(d,'type'),payments=old?.payments||[],rule=fixedRuleFromForm(d,old);
   const f={id:key||id(),name:strField(d,'name'),type,amount:Number(d.get('amount')),currency:strField(d,'currency'),...rule,nextDate:null,endDate:type==='term'?dateField(d,'endDate'):null,renew:type==='term'?strField(d,'renew'):'unknown',method:strField(d,'method'),note:strField(d,'note'),categoryId:strField(d,'category'),archived:old?.archived||false,total:type==='installment'?Number(d.get('total')):0,basePaid:type==='installment'&&strField(d,'basePaid')!==''?Number(d.get('basePaid')):null,payments:clone(payments)};
   if(!validFixedRule(f)||!Number.isSafeInteger(f.interval)||f.interval<1||f.interval>365)throw Error('請輸入有效的付款週期。');
   f.nextDate=nextForRule(f,old);
   if(f.startDate&&f.endDate&&f.endDate<f.startDate)throw Error('到期日不能早於開始日期。');if(f.startDate&&f.nextDate&&f.nextDate<f.startDate)throw Error('扣款日不能早於開始日期。');
   if(f.type==='installment'&&(f.basePaid??0)+payments.length>f.total)throw Error('初始已付期數加上確認的付款不可超過總期數。');
   if(old?.nextDate&&old.nextDate<localDate()&&ruleSignature(f)!==ruleSignature(old)&&!window.confirm('變更扣款規則會重新排程，原本尚未確認的扣款日不再保留。已付款紀錄不受影響。確定變更？'))return;
   await finishManage(s=>{if(key){const i=s.fixed.findIndex(x=>x.id===key);if(i<0||JSON.stringify(s.fixed[i])!==JSON.stringify(old))throw Error('固定支出已變更，請重新開啟。');s.fixed[i]=f;}else s.fixed.push(f);},key?'固定支出已更新':'固定支出已新增');
  }else if(form.id==='fixed-pay-form'){
   const f=state.fixed.find(x=>x.id===key);if(!f||!fixedActive(f)||!dueAllowed(f))throw Error('此項目目前無法確認付款。');const link=strField(d,'mode')==='link';let record;
   if(link){record=state.records.find(r=>r.id===strField(d,'record'));if(!record)throw Error('請選擇既有支出。');}
   else{const date=dateField(d,'date'),original=Number(d.get('amount'));if(!dateOK(date)||date>localDate()||!whole(original))throw Error('請輸入有效的實際付款日期及金額。');let amount=original,extra={};if(f.currency==='TWD'){
    const manual=strField(d,'rate');let q;if(manual){const r=Number(manual);if(!validRate(r))throw Error('請輸入有效匯率。');q={rate:r,date,status:'manual'};}else{busy=true;const submit=$('button[type=submit]',form);submit.disabled=true;try{q=await fetchQuote(date);}catch(e){throw Error('無法取得匯率，請手動輸入。');}finally{busy=false;submit.disabled=false;}}
    amount=converted(original,q);if(!whole(amount))throw Error('換算金額超出記帳範圍。');extra=fxFields(original,q);
   }record={id:'fixed-'+f.id+'-'+(f.nextDate||'p'+(f.payments.length+1)),date,amount,categoryId:strField(d,'category'),note:f.name.slice(0,200),createdAt:Date.now(),...extra};if(!validID(record.id))record.id=id();}
   const p={id:id(),recordId:record.id,date:record.date,due:f.nextDate,previousNext:f.nextDate,amount:record.originalAmount??record.amount,currency:record.originalCurrency||'JPY',jpy:record.amount,ruleKey:ruleSignature(f)};
   if(record.date>localDate())throw Error('不能把未來支出確認為已付款。');
   await finishManage(s=>{const item=s.fixed.find(x=>x.id===key);if(!item||JSON.stringify(item)!==JSON.stringify(f))throw Error('此項目已變更，請重新確認。');if(s.fixed.some(x=>x.payments.some(p=>p.recordId===record.id)))throw Error('這筆支出已連結，不能重複確認。');if(link){if(!s.records.some(r=>r.id===record.id))throw Error('找不到支出。');}else{if(s.records.some(r=>r.id===record.id))throw Error('已存在這筆付款，請改為連結既有支出。');if(!s.categories.some(c=>c.id===record.categoryId))record.categoryId=UNC;s.records.push(record);}item.payments.push(p);item.nextDate=fixedComplete(item)?null:nextCycle(f.nextDate,f);},link?'已連結既有支出':'已確認付款並記帳');
  }else if(form.id==='memo-form'){
   const old=state.memos.find(x=>x.id===key),type=old?.repayments.length?old.type:strField(d,'type');const m={id:key||id(),name:strField(d,'name'),type,person:type==='note'?'':strField(d,'person'),currency:old?.repayments.length?old.currency:type==='note'?'JPY':strField(d,'currency'),amount:type==='note'?0:Number(d.get('amount')),date:dateField(d,'date'),due:dateField(d,'due'),note:strField(d,'note'),done:type==='note'&&old?.type==='note'?old.done:false,repayments:clone(old?.repayments||[])};if(m.amount<repaymentTotal(m))throw Error('原始金額不能低於已還款金額。');await finishManage(s=>{if(key){const i=s.memos.findIndex(x=>x.id===key);if(i<0||JSON.stringify(s.memos[i])!==JSON.stringify(old))throw Error('備忘錄已變更，請重新開啟。');s.memos[i]=m;}else s.memos.push(m);},key?'備忘錄已更新':'備忘錄已新增');
  }else if(form.id==='memo-pay-form'){
   const amount=Number(d.get('amount')),date=dateField(d,'date');if(!whole(amount)||!dateOK(date)||date>localDate())throw Error('請輸入有效還款金額及日期。');if(await commit(s=>{const m=s.memos.find(x=>x.id===key);if(!m||m.type==='note'||amount>remaining(m))throw Error('還款金額超過尚未結清金額。');m.repayments.push({id:id(),amount,date});})){returnMemoEditor(key);render();notify('已登記還款');}
  }
 }catch(e){formError(e.message||'請確認輸入資料。');}
}
async function manageAction(name,b){const key=b.dataset.id;
 if(name==='manage-home'||name==='manage-fixed'||name==='manage-memo'){manageView=name.slice(7);render();screen.scrollTop=0;return true;}
 if(name==='fixed-add')openFixed();else if(name==='fixed-edit')openFixed(key);else if(name==='fixed-pay')openFixedPay(key);else if(name==='fixed-history'){showFixedArchive=!showFixedArchive;render();}
 else if(name==='memo-add')openMemo();else if(name==='memo-edit')openMemo(key);else if(name==='memo-pay'||name==='memo-settle')openMemoPay(key,name==='memo-settle');else if(name==='memo-history'){showMemoHistory=!showMemoHistory;render();}
 else if(name==='fixed-archive')await finishManage(s=>{const f=s.fixed.find(x=>x.id===key);if(!f)throw Error('找不到項目。');f.archived=!f.archived;},'已更新使用狀態');
 else if(name==='fixed-delete'){if(window.confirm('確定刪除此固定支出？正式記帳紀錄不受影響。'))await finishManage(s=>{const f=s.fixed.find(x=>x.id===key);if(f?.payments.length)throw Error('已有付款紀錄，請改為停用。');s.fixed=s.fixed.filter(x=>x.id!==key);},'已刪除固定支出');}
 else if(name==='fixed-undo'){if(window.confirm('取消最後一次付款確認？正式支出仍保留，可重新連結。'))await finishManage(s=>{const f=s.fixed.find(x=>x.id===key),p=f?.payments.pop();if(p&&(!p.ruleKey||p.ruleKey===ruleSignature(f)))f.nextDate=p.previousNext;},'已取消確認，正式支出仍保留');}
 else if(name==='memo-done')await finishManage(s=>{const m=s.memos.find(x=>x.id===key);if(m?.type==='note')m.done=!m.done;},'已更新備忘錄狀態');
 else if(name==='memo-delete'){if(window.confirm('確定刪除此備忘錄及其還款紀錄？不會修改正式支出。'))await finishManage(s=>{s.memos=s.memos.filter(x=>x.id!==key);},'已刪除備忘錄');}
 else if(name==='memo-undo'){if(window.confirm('確定取消最後一筆還款紀錄？')){const scroll=modal.scrollTop;if(await commit(s=>{const m=s.memos.find(x=>x.id===key);if(!m?.repayments.length)throw Error('沒有可取消的還款紀錄。');m.repayments.pop();})){if(!refreshMemoEditor(key))returnMemoEditor(key);modal.scrollTop=scroll;render();notify('已取消還款');}}}
 else if(name==='pick-category'){const el=b.closest('.category-picker'),menu=$('.category-menu',el);menu.hidden=!menu.hidden;b.setAttribute('aria-expanded',String(!menu.hidden));if(!menu.hidden){const rect=b.getBoundingClientRect(),viewport=window.visualViewport?.height||window.innerHeight;menu.classList.toggle('opens-up',viewport-rect.bottom<Math.min(menu.scrollHeight,240)&&rect.top>viewport-rect.bottom);menu.style.maxHeight=Math.max(88,Math.min(240,menu.classList.contains('opens-up')?rect.top-12:viewport-rect.bottom-12))+'px';} }
 else if(name==='choose-category'){const el=b.closest('.category-picker'),c=state.categories.find(x=>x.id===key);if(c){$('[name=category]',el).value=c.id;$('.category-chosen',el).innerHTML=dot(c.color)+esc(c.name)+(c.archived?'（已封存）':'');el.querySelectorAll('[role=option]').forEach(x=>x.setAttribute('aria-selected',String(x.dataset.id===key)));$('.category-menu',el).hidden=true;$('.category-trigger',el).setAttribute('aria-expanded','false');$('.category-trigger',el).focus();}}
 else return false;return true;
}
document.addEventListener('change',e=>{if(e.target.closest('#fixed-form'))syncFixedForm();if(e.target.closest('#fixed-pay-form'))syncPayForm();if(e.target.name==='type'&&e.target.closest('#memo-form'))syncMemoForm();});
document.addEventListener('input',e=>{if(e.target.closest('#fixed-form')&&['interval','anchorDate','onceDate','startDate','endDate','total','basePaid'].includes(e.target.name))syncFixedForm();if(e.target.name==='search'&&e.target.closest('#fixed-pay-form')){const q=e.target.value.toLowerCase(),select=$('[name=record]',e.target.form);const prev=select.value;select.innerHTML=payRecordOptions(q);select.value=prev;if(!select.value)select.selectedIndex=-1;}});
document.addEventListener('click',e=>{for(const p of document.querySelectorAll('.category-picker'))if(!p.contains(e.target)){$('.category-menu',p).hidden=true;$('.category-trigger',p).setAttribute('aria-expanded','false');}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const menu=$('.category-menu:not([hidden])',modal);if(menu){e.preventDefault();menu.hidden=true;const b=$('.category-trigger',menu.parentElement);b.setAttribute('aria-expanded','false');b.focus();}}});

boot();
})();
