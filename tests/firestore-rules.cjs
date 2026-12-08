const fs=require('node:fs'),assert=require('node:assert/strict');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,deleteDoc,serverTimestamp,runTransaction,writeBatch}=require('firebase/firestore');
const config=require('../workshop-config.js'),policy=require('../interaction-policy.js');
(async()=>{
  const env=await initializeTestEnvironment({projectId:'demo-epistemic-tests',firestore:{host:'127.0.0.1',port:8088,rules:fs.readFileSync('firestore.rules','utf8')}});
  try{
    const uid='participant-a',nodeId='inventory-t01',base='workshops/pilot-2026-v2/interactions/';
    const db=env.authenticatedContext(uid).firestore(),otherTab=env.authenticatedContext(uid).firestore();
    const record=note=>({nodeId,kind:'question',note,createdBy:uid,contributorName:'NB',createdAt:serverTimestamp()});
    const ref=(database,slot)=>doc(database,base+policy.questionId(uid,nodeId,slot));
    async function submit(database,note){
      return runTransaction(database,async tx=>{
        const refs=Array.from({length:config.questionLimit},(_,i)=>ref(database,i+1));
        const snaps=await Promise.all(refs.map(r=>tx.get(r)));
        policy.validateQuestion(note,snaps.filter(s=>s.exists()).map(s=>s.data()));
        const slot=snaps.findIndex(s=>!s.exists());if(slot<0)throw Error('Limit');
        tx.set(refs[slot],record(note));
      });
    }
    await env.clearFirestore();
    const first=await Promise.allSettled([submit(db,'Question one'),submit(otherTab,'Question two'),submit(db,'Question three'),submit(otherTab,'Question four')]);
    assert.equal(first.filter(r=>r.status==='fulfilled').length,3);
    const saved=await Promise.all([getDoc(ref(db,1)),getDoc(ref(db,2)),getDoc(ref(db,3))]);
    assert(saved.every(s=>s.exists()));assert.equal(new Set(saved.map(s=>s.data().note)).size,3);
    assert(saved.every(s=>s.data().createdBy===uid&&s.data().contributorName==='NB'&&s.data().createdAt));
    await assertFails(setDoc(doc(db,base+'random-extra'),record('Bypass attempt')));
    await assertFails(setDoc(ref(db,4),record('Fourth slot')));
    await assertFails(setDoc(ref(db,1),record('Overwrite')));
    await assertFails(deleteDoc(ref(db,1)));
    await assertFails(setDoc(doc(db,base+'someone-else-question-'+nodeId),record('Impersonate')));
    const reinforcement=doc(db,base+uid+'-reinforce-'+nodeId);
    await assertSucceeds(setDoc(reinforcement,{...record(''),kind:'reinforce'}));
    await assertFails(setDoc(reinforcement,{...record(''),kind:'reinforce'}));
    await env.clearFirestore();
    const dup=await Promise.allSettled([submit(db,'Same question'),submit(otherTab,'Same question')]);
    assert.equal(dup.filter(r=>r.status==='fulfilled').length,1);
    await assertFails(setDoc(ref(db,2),record('SAME QUESTION')));
    await env.clearFirestore();
    const batch=writeBatch(db);batch.set(ref(db,1),record('Same'));batch.set(ref(db,2),record('Same'));await assertFails(batch.commit());
    // Seed the historical record only with emulator-admin access; do not migrate it.
    const legacy={nodeId,kind:'question',note:'Historical question',createdBy:uid,createdAt:new Date('2025-01-01')};
    await env.withSecurityRulesDisabled(async c=>setDoc(ref(c.firestore(),1),legacy));
    await assertSucceeds(submit(db,'New second question'));
    assert.equal((await getDoc(ref(db,1))).data().contributorName,undefined);
    assert.equal((await getDoc(ref(db,1))).data().note,'Historical question');
    const prior=await Promise.all([getDoc(ref(db,1)),getDoc(ref(db,2))]);
    await assertSucceeds(submit(otherTab,'New third question'));
    for(let i=0;i<2;i++)assert.deepEqual((await getDoc(ref(db,i+1))).data(),prior[i].data());
    await assert.rejects(submit(otherTab,'Too many after rejoin'));
    const newSession=doc(db,'workshops/faculty-workshop-01/interactions/'+policy.questionId(uid,nodeId,1));
    await assertSucceeds(setDoc(newSession,record('Separate session')));
    const node=doc(db,'workshops/pilot-2026-v2/nodes/new-response');
    await assertSucceeds(setDoc(node,{label:'Response',detail:'Detail',type:'response',createdBy:uid,contributorName:'NB',createdAt:serverTimestamp()}));
    await assertFails(setDoc(node,{label:'Changed'}));
    const responseQuestion=doc(db,base+policy.questionId(uid,'new-response',1));
    await assertSucceeds(setDoc(responseQuestion,{...record('Question on a Response'),nodeId:'new-response'}));
    await assertFails(setDoc(doc(db,base+'missing-name'),{nodeId,kind:'question',note:'No name',createdBy:uid,createdAt:serverTimestamp()}));
    const another=env.authenticatedContext('another-uid').firestore();
    await assertSucceeds(setDoc(doc(another,base+policy.questionId('another-uid',nodeId,1)),{...record('Same initials, different participant'),createdBy:'another-uid'}));
    await assertSucceeds(setDoc(doc(db,'workshops/pilot-2026-v2/edges/new-edge'),{from:nodeId,to:'new-response',createdBy:uid,contributorName:'NB',createdAt:serverTimestamp()}));
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(),base+'unauth'),record('No auth')));
    // Preserve the deployed rules' node/status permissions and validation bounds.
    const nodeRecord={label:'Existing permissions',detail:'',type:'condition',createdBy:uid,contributorName:'NB',createdAt:serverTimestamp()};
    const nodeRef=id=>doc(db,'workshops/pilot-2026-v2/nodes/'+id);
    await assertSucceeds(setDoc(nodeRef('optional-status'),nodeRecord));
    await assertSucceeds(setDoc(nodeRef('implication'),{...nodeRecord,type:'implication'}));
    await assertFails(setDoc(nodeRef('domain'),{...nodeRecord,type:'transformation'}));
    await assertFails(setDoc(nodeRef('invalid-status'),{...nodeRecord,status:'invalid'}));
    await assertFails(setDoc(nodeRef('response-status'),{...nodeRecord,type:'response',status:'observed'}));
    await assertFails(setDoc(nodeRef('extra-field'),{...nodeRecord,admin:true}));
    await assertFails(setDoc(nodeRef('wrong-owner'),{...nodeRecord,createdBy:'another-uid'}));
    await assertFails(setDoc(nodeRef('old-time'),{...nodeRecord,createdAt:new Date('2020-01-01')}));
    await assertFails(setDoc(nodeRef('blank-name'),{...nodeRecord,contributorName:'  '}));
    await assertFails(deleteDoc(nodeRef('optional-status')));
    await assertFails(setDoc(doc(db,'workshops/pilot-2026-v2'),{configuration:'not editable'}));
    for(const id of ['', 'x'.repeat(129)])await assertFails(setDoc(doc(db,base+policy.questionId(uid,id,1)),{...record('Invalid node ID'),nodeId:id}));
    // No new target-existence restriction: the deployed rules accept any valid ID.
    const maxId='x'.repeat(128);
    await assertSucceeds(setDoc(doc(db,base+policy.questionId(uid,maxId,1)),{...record('Valid bounded ID'),nodeId:maxId}));
    const unnamed={...nodeRecord};delete unnamed.contributorName;
    await assertFails(setDoc(nodeRef('missing-contributor'),unnamed));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),'workshops/pilot-2026-v2/nodes/optional-status')));
    await assertFails(setDoc(ref(db,1),{note:'Cannot revise legacy question',createdAt:serverTimestamp()},{merge:true}));
    console.log('PASS deployed-rule compatibility: optional status, implications, domain prohibition, field allowlists, UID/timestamps, name requirement, ID bounds, authenticated reads, immutable records/configuration.');
    console.log('PASS Firestore emulator: concurrent limit, duplicate clicks/notes, immutable legacy first slot, one reinforce, attribution, sessions, denied fourth/arbitrary IDs/overwrites/deletes/impersonation.');
  }finally{await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
