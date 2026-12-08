// Run: node --experimental-vm-modules tests/adapter.cjs
// Exercises the actual adapter with an in-memory SDK; security is tested separately.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const records=new Map(),listeners=new Map();let tail=Promise.resolve(),clock=0;
const snapshot=p=>({id:p.split('/').at(-1),exists:()=>records.has(p),data:()=>records.get(p)});
const emit=()=>{for(const [p,fn] of listeners)fn({docs:[...records.keys()].filter(k=>k.startsWith(p+'/')&&k.slice(p.length+1).indexOf('/')<0).map(snapshot)});};
const auth={currentUser:{uid:'stable-uid'},authStateReady:async()=>{}};
const context=vm.createContext({console,crypto:require('node:crypto').webcrypto,navigator:{locks:{request:async(k,fn)=>fn()}},Map,Set});
const sdk={initializeApp:()=>({}),getAuth:()=>auth,setPersistence:async()=>{},browserLocalPersistence:'local',signInAnonymously:async()=>{throw Error('Existing UID should be retained');},getFirestore:()=>({}),collection:(db,...p)=>p.join('/'),doc:(ref,id)=>ref+'/'+id,serverTimestamp:()=>({seconds:++clock}),setDoc:async(ref,value)=>{assert(!records.has(ref),'Unexpected overwrite');records.set(ref,value);emit();},onSnapshot:(ref,fn)=>{listeners.set(ref,fn);queueMicrotask(emit);return()=>listeners.delete(ref);},runTransaction:async(db,fn)=>{
  const result=tail.then(async()=>{const writes=[];const result=await fn({get:async ref=>snapshot(ref),set:(ref,value)=>writes.push([ref,value])});for(const [ref,value] of writes){assert(!records.has(ref),'Overwrite');records.set(ref,value);}emit();return result;});tail=result.catch(()=>{});return result;
}};
const modules=new Map();
async function load(file){
  if(modules.has(file))return modules.get(file);
  const mod=new vm.SourceTextModule(fs.readFileSync(file,'utf8'),{context,identifier:file});modules.set(file,mod);
  await mod.link(async spec=>{
    if(spec.startsWith('https:')){const m=new vm.SyntheticModule(Object.keys(sdk),function(){for(const [k,v] of Object.entries(sdk))this.setExport(k,v);},{context});return m;}
    return load(require('node:path').resolve(require('node:path').dirname(file),spec));
  });return mod;
}
(async()=>{
  const mod=await load(require('node:path').resolve('firebase-collaboration.js'));await mod.evaluate();const connect=mod.namespace.connectWorkshop;
  await assert.rejects(connect('typo',()=>{},()=>{},'NB'));
  await assert.rejects(connect('pilot-2026-v2',()=>{},()=>{},'  '));
  let remote;const session=await connect('pilot-2026-v2',d=>remote=d,e=>{throw e;},' NB ');
  assert.equal(session.uid,'stable-uid');assert.equal(session.contributorName,'NB');
  const node=await session.addNode({type:'response',label:'Response',detail:'Details'});await session.addEdge('inventory-t01',node);
  const first=await session.addInteraction({kind:'question',nodeId:'inventory-t01',note:'First question'});
  const second=await session.addInteraction({kind:'question',nodeId:'inventory-t01',note:'Second question'});
  assert.notEqual(first,second);assert.equal(remote.interactions.length,2);
  const third=await session.addInteraction({kind:'question',nodeId:'inventory-t01',note:'Third question'});
  assert.equal(new Set([first,second,third]).size,3);assert.equal(remote.interactions.length,3);
  await assert.rejects(session.addInteraction({kind:'question',nodeId:'inventory-t01',note:'Fourth question'}));
  await session.addInteraction({kind:'reinforce',nodeId:'inventory-t01'});
  await assert.rejects(session.addInteraction({kind:'reinforce',nodeId:'inventory-t01'}));
  for(const record of records.values()){assert.equal(record.createdBy,'stable-uid');assert.equal(record.contributorName,'NB');assert(record.createdAt);}
  session.disconnect();
  const again=await connect('pilot-2026-v2',()=>{},()=>{},'New initials');
  await assert.rejects(again.addInteraction({kind:'question',nodeId:'inventory-t01',note:'After rejoin'}));again.disconnect();
  const other=await connect('faculty-workshop-01',()=>{},()=>{},'NB');
  const rapid=await Promise.allSettled([other.addInteraction({kind:'question',nodeId:'inventory-t01',note:'Same'}),other.addInteraction({kind:'question',nodeId:'inventory-t01',note:'Same'})]);
  assert.equal(rapid.filter(r=>r.status==='fulfilled').length,1);other.disconnect();
  const legacyPath='workshops/faculty-workshop-02/interactions/stable-uid-question-inventory-t01';
  records.set(legacyPath,{createdBy:'stable-uid',nodeId:'inventory-t01',kind:'question',note:'Legacy',createdAt:{seconds:1}});
  const legacy=await connect('faculty-workshop-02',()=>{},()=>{},'NB');await legacy.addInteraction({kind:'question',nodeId:'inventory-t01',note:'Another'});
  assert.equal(records.get(legacyPath).contributorName,undefined);assert.equal(records.get(legacyPath).note,'Legacy');legacy.disconnect();
  console.log('PASS actual adapter: attributed nodes/edges/reactions, persistent UID, separate questions, limit/rejoin, duplicate-click guard, legacy compatibility, session isolation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
