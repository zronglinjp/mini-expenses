/* Money cloud sync: pure merge helpers and isolated Firebase connection.
   No Analytics, no service credentials. Only Firestore paths owned by the signed-in user. */
'use strict';
(function (root) {
 const CONFIG = {
  apiKey: 'AIzaSyDQBAS7NIpGr3HNX10ybzr_0QZ_gAJo1BM',
  authDomain: 'money-70a82.firebaseapp.com',
  projectId: 'money-70a82',
  storageBucket: 'money-70a82.firebasestorage.app',
  messagingSenderId: '253447384483',
  appId: '1:253447384483:web:734e8fad93311b87cd7e16'
 };
 const SDK = 'https://www.gstatic.com/firebasejs/13.5.0/';
 const LIMIT = 2 * 1024 * 1024;
 const PART_LIMIT = 50000;
 const MAX_PARTS = 50;
 const UNC = 'uncategorized';
 const copy = x => JSON.parse(JSON.stringify(x));
 const eq = (a,b) => JSON.stringify(a) === JSON.stringify(b);
 function content(s) {
  return {schema:s.schema,currency:s.currency,categories:copy(s.categories),records:copy(s.records).sort((a,b)=>a.id.localeCompare(b.id)),fixed:copy(s.fixed||[]).sort((a,b)=>a.id.localeCompare(b.id)),memos:copy(s.memos||[]).sort((a,b)=>a.id.localeCompare(b.id)),meta:{lastExport:null}};
 }
 function same(a,b) {return !!a && !!b && eq(content(a),content(b));}
 function merge(base,local,remote,preference=null) {
  const conflicts=[];
  const groups = (key,label) => {
   const b=new Map((base[key]||[]).map(x=>[x.id,x]));
   const l=new Map((local[key]||[]).map(x=>[x.id,x]));
   const r=new Map((remote[key]||[]).map(x=>[x.id,x]));
   const out=new Map();
   for(const id of new Set([...b.keys(),...l.keys(),...r.keys()])) {
    const bv=b.get(id),lv=l.get(id),rv=r.get(id);
    let v;
    if(eq(lv,rv))v=lv;
    else if(eq(lv,bv))v=rv;
    else if(eq(rv,bv))v=lv;
    else {
     conflicts.push({type:label,id,local:lv||null,remote:rv||null});
     v=preference==='local'?lv:rv;
    }
    if(v!==undefined)out.set(id,copy(v));
   }
   return out;
  };
  const categories=groups('categories','類別');
  const records=groups('records','支出');
  const fixed=groups('fixed','固定支出'),memos=groups('memos','備忘錄');
  // Restore a referenced category rather than silently dropping or reclassifying its expenses.
  for(const r of records.values())if(!categories.has(r.categoryId)) {
   const c=[...local.categories,...remote.categories,...base.categories].find(x=>x.id===r.categoryId);
   if(c)categories.set(c.id,{...copy(c),archived:c.id!==UNC});
   else throw Error('同步資料有無法辨識的類別，已停止以保護記錄。');
  }
  if(!categories.has(UNC))throw Error('同步資料缺少未分類，已停止。');
  // Respect local reorder if it changes the relative order of shared baseline IDs.
  const common=new Set(base.categories.filter(c=>local.categories.some(l=>l.id===c.id)).map(c=>c.id));
  const order=s=>s.categories.map(c=>c.id).filter(id=>common.has(id));
  const localReordered=!eq(order(base),order(local));
  const first=localReordered?local:remote, second=localReordered?remote:local;
  const ids=[...new Set([...first.categories.map(c=>c.id),...second.categories.map(c=>c.id),...categories.keys()])];
  const cats=ids.filter(id=>categories.has(id)).map(id=>categories.get(id));
  // Same-name categories created independently keep distinct IDs and their respective records.
  const names=new Set();
  for(const c of cats){const original=c.name;let name=original,n=2;while(names.has(name)){const suffix='（'+n+++'）';name=original.slice(0,20-suffix.length)+suffix;}c.name=name;names.add(name);}
  return {data:content({schema:local.schema,currency:local.currency,categories:cats,records:[...records.values()],fixed:[...fixed.values()],memos:[...memos.values()]}),conflicts};
 }
 function split(data) {
  const text=JSON.stringify(content(data));
  if(new TextEncoder().encode(text).length>LIMIT)throw Error('帳本超過目前雲端同步容量（2 MiB）；本機資料仍保留，請先匯出備份。');
  const parts=[];let start=0;
  while(start<text.length){let end=Math.min(text.length,start+PART_LIMIT);const last=text.charCodeAt(end-1);if(end<text.length&&last>=0xd800&&last<=0xdbff)end--;parts.push(text.slice(start,end));start=end;}
  if(parts.length>MAX_PARTS)throw Error('雲端資料超出分段上限，本機資料仍保留。');
  return parts;
 }
 let connection=null, connecting=null;
 async function connect() {
  if(connection)return connection;if(connecting)return connecting;
  connecting=(async()=>{
   const [appMod,authMod,fs]=await Promise.all([import(SDK+'firebase-app.js'),import(SDK+'firebase-auth.js'),import(SDK+'firebase-firestore.js')]);
   const app=appMod.getApps().length?appMod.getApp():appMod.initializeApp(CONFIG);
   const auth=authMod.getAuth(app),firestore=fs.getFirestore(app);
   const provider=new authMod.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
   connection={auth,firestore,fs,listen:cb=>authMod.onAuthStateChanged(auth,cb),login:()=>authMod.signInWithPopup(auth,provider),logout:()=>authMod.signOut(auth)};
   return connection;
  })();
  try{return await connecting;}finally{connecting=null;}
 }
 // Manifest and changed chunks are committed atomically. Read the actual server state, never a stale local cache.
 async function exchange(conn,user,local,meta,defaults,validate,preference=null) {
  const {fs,firestore,auth}=conn;
  const ref=fs.doc(firestore,'users',user.uid,'moneySync','state');
  const chunk=i=>fs.doc(firestore,'users',user.uid,'moneySync','state','chunks',String(i));
  if(meta?.owner&&meta.owner!==user.uid)throw Error('此裝置的帳本已綁定其他 Google 帳號，請登入原本的帳號。');
  return fs.runTransaction(firestore,async tx=>{
   if(auth.currentUser?.uid!==user.uid)throw Error('登入狀態已變更，已停止同步。');
   const head=await tx.get(ref);let remote=null,oldParts=[],revision=0;
   if(head.exists()){
    const h=head.data();revision=h.revision;
    if(h.format!==2||!Number.isSafeInteger(revision)||revision<1||!Number.isSafeInteger(h.parts)||h.parts<1||h.parts>MAX_PARTS)throw Error('雲端帳本格式異常，已停止同步。');
    if(meta?.revision>revision)throw Error('雲端版本比本機上次同步更舊，已停止以避免覆蓋。');
    const snapshots=await Promise.all(Array.from({length:h.parts},(_,i)=>tx.get(chunk(i))));
    oldParts=snapshots.map(s=>{if(!s.exists()||typeof s.data().payload!=='string'||s.data().payload.length>PART_LIMIT)throw Error('雲端帳本不完整，已停止同步。');return s.data().payload;});
    remote=content(validate(JSON.parse(oldParts.join(''))));
   } else if(meta?.base)throw Error('找不到上次同步的雲端帳本，已停止以避免資料遺失。');
   const base=meta?.base?content(validate(meta.base)):content(defaults());
   const result=remote?merge(base,content(local),remote,preference):{data:content(local),conflicts:[]};
   if(result.conflicts.length&&!preference){const e=Error('有 '+result.conflicts.length+' 筆同步衝突，請在設定選擇處理方式。');e.code='money/conflict';e.conflicts=result.conflicts;throw e;}
   const merged=content(validate(result.data));
   if(!remote||!same(remote,merged)){
    const parts=split(merged);
    for(let i=0;i<parts.length;i++)if(oldParts[i]!==parts[i])tx.set(chunk(i),{payload:parts[i]});
    for(let i=parts.length;i<oldParts.length;i++)tx.delete(chunk(i));
    revision++;
    tx.set(ref,{format:2,revision,parts:parts.length,recordCount:merged.records.length,updatedAt:fs.serverTimestamp()});
   }
   return {data:merged,revision,conflicts:result.conflicts.length};
  });
 }
 root.MoneySync={content,same,merge,split,connect,exchange};
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MoneySync;
})(typeof globalThis!=='undefined'?globalThis:this);
