// Explicit opt-in: creates clearly labelled QA records in new isolated sessions.
// Does not delete data, visit faculty sessions, deploy rules, or publish clients.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),crypto=require('node:crypto');
if(process.env.LIVE_FIREBASE_TESTS!=='1')throw Error('Set LIVE_FIREBASE_TESTS=1 only with permission for dedicated live test writes.');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const firebaseApp=require('firebase/app'),firebaseAuth=require('firebase/auth'),firestore=require('firebase/firestore');
const root=path.resolve(__dirname,'..'),run=crypto.randomUUID().slice(0,8);
const session='qa-identity-'+run,secondSession='qa-isolation-'+run,name='QA '+run;
const report={session,secondSession,contributorName:name,startedAt:new Date().toISOString(),checks:[]};
const reportPath=process.env.LIVE_REPORT_PATH||path.join(require('node:os').tmpdir(),'epistemic-live-report.json');
function mark(check){report.checks.push(check);fs.writeFileSync(reportPath,JSON.stringify(report,null,2));console.log('PASS '+check);}
fs.writeFileSync(reportPath,JSON.stringify(report,null,2));console.log('Dedicated test sessions: '+session+', '+secondSession);
const server=http.createServer((req,res)=>{
  const file=path.join(root,req.url.split('?')[0]==='/'?'index.html':req.url.split('?')[0]);
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  try{
    let source=fs.readFileSync(file,'utf8');
    if(file.endsWith('workshop-config.js'))source=source.replace(/workshops:Object\.freeze\(\[[\s\S]*?\]\)/,`workshops:Object.freeze([{id:'${session}',label:'Dedicated QA workshop'},{id:'${secondSession}',label:'Dedicated isolation check'}])`);
    res.end(source);
  }catch{res.statusCode=404;res.end();}
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const adapterSource=fs.readFileSync(path.join(root,'firebase-collaboration.js'),'utf8');
  const firebaseConfig=Function('return '+adapterSource.match(/const firebaseConfig = (\{[\s\S]*?\n\});/)[1])();
  const verifier=firebaseApp.initializeApp(firebaseConfig,'qa-read-only-verifier');
  await firebaseAuth.signInAnonymously(firebaseAuth.getAuth(verifier));
  const verifierDb=firestore.getFirestore(verifier);
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
  const errors=[];context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(45000);const url='http://127.0.0.1:'+server.address().port;
  async function join(p,id=session){
    await p.getByRole('button',{name:'Join shared session',exact:true}).click();
    await p.selectOption('#workshop-choice',id);await p.fill('#contributor-name',' '+name+' ');await p.click('#join-confirm');
    await p.waitForFunction(()=>document.querySelector('#join-error').textContent.startsWith('Could not join:')||[...document.querySelectorAll('button')].some(b=>b.textContent==='Leave shared session'));
    const error=await p.locator('#join-error').innerText();assert(!error.startsWith('Could not join:'),error);
    assert((await p.locator('header .status').innerText()).includes('Contributor: '+name));
  }
  async function sdk(p){return p.evaluate(async()=>{
    const {getApp}=await import('https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js');
    const {getAuth}=await import('https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js');
    const f=await import('https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js');
    window.qa={f,db:f.getFirestore(getApp()),uid:getAuth(getApp()).currentUser.uid};return qa.uid;
  });}
  async function records(p,id=session){
    assert([session,secondSession].includes(id));
    const result={};
    for(const type of ['nodes','edges','interactions']){
      const snap=await firestore.getDocsFromServer(firestore.collection(verifierDb,'workshops',id,type));
      result[type]=snap.docs.map(d=>{const value=d.data();return {id:d.id,...value,createdAt:value.createdAt?.toMillis()};});
    }
    return result;
  }
  async function selectNode(id){await page.evaluate(id=>{const n=[...document.querySelectorAll('.d3-nodes .node')].find(n=>n.__data__.id===id);if(!n)throw Error('Node not rendered: '+id);n.dispatchEvent(new MouseEvent('click',{bubbles:true}));},id);}
  async function observedRecords(predicate){
    let value;
    for(let attempt=0;attempt<20;attempt++){
      value=await records(page);if(predicate(value))return value;
      await new Promise(r=>setTimeout(r,250));
    }
    report.lastReadback=value;throw Error('Saved records were not observed within the verification window.');
  }
  async function ask(note,count){page.once('dialog',d=>d.accept(note));await page.getByRole('button',{name:/Question \/ Qualify/}).click();await page.waitForFunction(count=>document.querySelector('.reaction-actions button:last-child').textContent.includes(count+'/3'),count);}
  try{
    await page.goto(url);await page.getByRole('button',{name:'Join shared session',exact:true}).click();
    await page.fill('#contributor-name','   ');await page.click('#join-confirm');assert((await page.locator('#join-error').innerText()).includes('Enter a name'));await page.click('#join-cancel');
    await join(page);const uid=await sdk(page);report.uid=uid;
    assert.deepEqual(await records(page),{nodes:[],edges:[],interactions:[]});mark('Real anonymous sign-in, name validation, confirmation, visible identity, and empty isolated session');
    await page.click('#orbital');
    await page.selectOption('#kind','response');await page.selectOption('#parent','inventory-t01');await page.fill('#label','QA response '+run);await page.fill('#detail','Dedicated verification record; not a faculty contribution.');await page.locator('#idea-form button').click();
    await page.waitForFunction(()=>document.querySelector('#label').value==='');
    const response=(await records(page)).nodes.find(n=>n.label==='QA response '+run);assert(response);report.responseId=response.id;
    await selectNode(response.id);await ask('QA first independent question '+run,1);await ask('QA second independent question '+run,2);await ask('QA third independent question '+run,3);
    assert(await page.getByRole('button',{name:/Question \/ Qualify/}).isDisabled());assert.equal(await page.locator('.question-note').count(),3);
    await page.getByRole('button',{name:'Reinforce',exact:true}).click();await page.getByRole('button',{name:'Reinforced ✓'}).waitFor();assert(await page.getByRole('button',{name:'Reinforced ✓'}).isDisabled());
    await page.locator('#allow-transitions').check();await page.selectOption('#kind','condition');await page.fill('#label','QA transition '+run);await page.fill('#detail','Dedicated verification record.');await page.locator('#idea-form button').click();await page.waitForFunction(()=>document.querySelector('#label').value==='');
    const transition=(await records(page)).nodes.find(n=>n.label==='QA transition '+run);assert(transition);report.transitionId=transition.id;
    await page.locator('#allow-links').check();await page.selectOption('#source','inventory-t02');await page.selectOption('#target',response.id);await page.click('#link');
    await page.waitForFunction(()=>!document.querySelector('.tools > button').disabled);
    const before=await observedRecords(r=>r.nodes.length===2&&r.edges.length===3&&r.interactions.length===4);for(const r of [...before.nodes,...before.edges,...before.interactions]){assert.equal(r.createdBy,uid);assert.equal(r.contributorName,name);assert(Number.isFinite(r.createdAt)&&r.createdAt>0);}
    assert.equal(before.nodes.length,2);assert.equal(before.edges.length,3);assert.equal(before.interactions.length,4);
    mark('Live attribution on Transition, Response, links, three separate questions, and one reinforcement');
    // Probe server permissions directly, bypassing the interface.
    const denials=await page.evaluate(async({session,nodeId,name})=>{
      const {f,db,uid}=qa,base=['workshops',session,'interactions'];
      const record=()=>({nodeId,kind:'question',note:'QA prohibited write',createdBy:uid,contributorName:name,createdAt:f.serverTimestamp()});
      const attempts=[
        ['fourth-slot',()=>f.setDoc(f.doc(db,...base,uid+'-question-'+nodeId+'-q4'),record())],
        ['arbitrary-id',()=>f.setDoc(f.doc(db,...base,'qa-arbitrary-'+uid),record())],
        ['overwrite-question',()=>f.setDoc(f.doc(db,...base,uid+'-question-'+nodeId),record())],
        ['duplicate-reinforce',()=>f.setDoc(f.doc(db,...base,uid+'-reinforce-'+nodeId),{...record(),kind:'reinforce',note:''})],
        ['missing-name',()=>{const r=record();delete r.contributorName;return f.setDoc(f.doc(db,...base,uid+'-question-inventory-t04'),{...r,nodeId:'inventory-t04'});}],
        ['wrong-owner',()=>f.setDoc(f.doc(db,...base,uid+'-question-inventory-t05'),{...record(),nodeId:'inventory-t05',createdBy:'not-the-participant'})]
      ];
      const results=[];for(const [label,fn] of attempts){try{await fn();results.push({label,code:'UNEXPECTED_SUCCESS'});}catch(e){results.push({label,code:e.code});}}return results;
    },{session,nodeId:response.id,name});
    assert(denials.every(r=>r.code==='permission-denied'),JSON.stringify(denials));assert.deepEqual(await records(page),before);report.denials=denials;mark('Deployed rules reject fourth/arbitrary questions, overwrites, second reinforcement, missing attribution, and forged UID');
    await page.reload();await join(page);assert.equal(await sdk(page),uid);await page.click('#orbital');await selectNode('inventory-t01');await selectNode(response.id);
    assert((await page.getByRole('button',{name:/Question \/ Qualify/}).innerText()).includes('3/3'));assert(await page.getByRole('button',{name:/Question \/ Qualify/}).isDisabled());assert.deepEqual(await records(page),before);mark('Reload/rejoin retains UID, original records, attribution, and 3/3 limit');
    const tab=await context.newPage();tab.setDefaultTimeout(45000);await tab.goto(url);await join(tab);assert.equal(await sdk(tab),uid);
    // Actual adapter transactions from two tabs sharing one Firebase UID.
    for(const p of [page,tab])await p.evaluate(async({session,name})=>{const m=await import('./firebase-collaboration.js?v=contributor-1');window.qaConnection=await m.connectWorkshop(session,()=>{},()=>{},name);},{session,name});
    const attempt=(p,note,nodeId)=>p.evaluate(async({note,nodeId})=>{try{await qaConnection.addInteraction({kind:'question',nodeId,note});return 'saved';}catch(e){return e.message;}},{note,nodeId});
    const race=await Promise.all([attempt(page,'QA race A '+run,'inventory-t02'),attempt(tab,'QA race B '+run,'inventory-t02')]);assert.deepEqual(race,['saved','saved']);assert.equal(await attempt(page,'QA race C '+run,'inventory-t02'),'saved');assert.notEqual(await attempt(tab,'QA excess '+run,'inventory-t02'),'saved');
    const duplicate=await Promise.all([attempt(page,'QA identical '+run,'inventory-t03'),attempt(tab,'QA identical '+run,'inventory-t03')]);assert.equal(duplicate.filter(r=>r==='saved').length,1);
    const raced=await observedRecords(r=>r.interactions.filter(i=>i.nodeId==='inventory-t02').length===3&&r.interactions.filter(i=>i.nodeId==='inventory-t03').length===1);mark('Live multi-tab transaction races: three distinct submissions retained; excess and duplicate submissions blocked');
    await page.evaluate(()=>qaConnection.disconnect());await tab.close();
    await page.getByRole('button',{name:'Leave shared session'}).click();assert((await page.locator('header .status').innerText()).includes('Browser-local'));await join(page,secondSession);assert.equal(await sdk(page),uid);assert.deepEqual(await records(page,secondSession),{nodes:[],edges:[],interactions:[]});mark('Leaving restores local view; another dedicated session remains separate and empty');
    await page.getByRole('button',{name:'Leave shared session'}).click();await join(page);assert.deepEqual(await records(page),raced);
    // A different browser identity using the same initials has a separate quota.
    const otherContext=await browser.newContext(),other=await otherContext.newPage();other.setDefaultTimeout(45000);await other.goto(url);await join(other);const otherUid=await sdk(other);assert.notEqual(otherUid,uid);
    await other.evaluate(async({session,name,nodeId})=>{const m=await import('./firebase-collaboration.js?v=contributor-1');const c=await m.connectWorkshop(session,()=>{},()=>{},name);await c.addInteraction({kind:'question',nodeId,note:'QA same-name different UID'});c.disconnect();},{session,name,nodeId:response.id});
    report.otherUid=otherUid;await otherContext.close();mark('Identical contributor names remain distinguishable by UID');
    const final=await observedRecords(r=>r.interactions.some(i=>i.createdBy===otherUid));report.recordCounts=Object.fromEntries(Object.entries(final).map(([k,v])=>[k,v.length]));
    assert.deepEqual(errors,[]);report.result='PASS';report.completedAt=new Date().toISOString();fs.writeFileSync(reportPath,JSON.stringify(report,null,2));console.log('LIVE CHECKS PASSED. Records retained in '+session+'; report: '+reportPath);
  }catch(e){report.result='FAIL';report.error=e.message;fs.writeFileSync(reportPath,JSON.stringify(report,null,2));throw e;}
  finally{await browser.close();await firebaseApp.deleteApp(verifier);server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
