const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const fixture={nodes:[{id:'test-response',type:'response',label:'Existing response',detail:'Retained'}],edges:[{from:'inventory-t01',to:'test-response'}],interactions:[{id:'test-question-inventory-t01',createdBy:'test',kind:'question',nodeId:'inventory-t01',note:'Historical question'}]};
const fake=`export async function connectWorkshop(id,cb,onError,contributorName){
  if(window.failJoin)throw Error('Test connection failure');
  const key='test-session:'+id;
  let data=JSON.parse(localStorage.getItem(key)||'null')||(id==='pilot-2026-v2'?${JSON.stringify(fixture)}:{nodes:[],edges:[],interactions:[]});
  const emit=()=>{localStorage.setItem(key,JSON.stringify(data));cb(data);};emit();
  const attribution=()=>({createdBy:'test',contributorName,createdAt:new Date().toISOString()});
  return {uid:'test',contributorName,disconnect(){},async addNode(n){const id=crypto.randomUUID();data.nodes.push({...n,id,...attribution()});emit();return id;},async addEdge(from,to){data.edges.push({from,to,...attribution()});emit();},async addInteraction(input){await new Promise(r=>setTimeout(r,100));data.interactions.push({...input,id:crypto.randomUUID(),...attribution()});emit();}};
}`;
const server=http.createServer((req,res)=>{
  if(req.url==='/layout'){let body='';req.on('data',c=>body+=c);req.on('end',()=>{const a=JSON.parse(body);res.end(cp.execFileSync(process.env.GRAPHVIZ_DOT||'dot',['-K'+a.engine,'-T'+a.format],{input:a.src,encoding:'utf8'}));});return;}
  const file=path.join(root,req.url.split('?')[0]==='/'?'index.html':req.url.split('?')[0]);res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  try{let source=fs.readFileSync(file,'utf8');if(file.endsWith('graphviz-view.js'))source+='\nEpistemicGraphviz.prototype.load=async()=>({layout:(src,format,engine)=>{const xhr=new XMLHttpRequest();xhr.open("POST","/layout",false);xhr.send(JSON.stringify({src,format,engine}));return xhr.responseText;}});';res.end(source);}catch{res.statusCode=404;res.end();}
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{const url=route.request().url();if(url.includes('firebase-collaboration.js'))return route.fulfill({contentType:'text/javascript',body:fake});if(url.includes('cdn.jsdelivr.net/npm/d3@7/'))return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.D3_TEST_FILE,'utf8')});return url.startsWith('http://127.0.0.1:')?route.continue():route.abort();});
    const url='http://127.0.0.1:'+server.address().port;await page.goto(url);
    const open=()=>page.getByRole('button',{name:'Join shared session',exact:true}).click();
    const selectNode=async id=>page.evaluate(id=>{const n=[...document.querySelectorAll('.d3-nodes .node')].find(n=>n.__data__.id===id);n.dispatchEvent(new MouseEvent('click',{bubbles:true}));},id);
    const question=()=>page.getByRole('button',{name:/Question \/ Qualify/});
    await open();assert.equal(await page.locator('#workshop-choice option').count(),3);
    await page.fill('#contributor-name','   ');await page.click('#join-confirm');assert(await page.locator('#join-error').innerText());assert(await page.locator('.workshop-dialog').isVisible());
    await page.fill('#contributor-name',' <NB> ');assert((await page.locator('#join-preview').innerText()).includes('<NB>'));
    await page.click('#join-confirm');await page.getByRole('button',{name:'Leave shared session'}).waitFor();
    assert((await page.locator('header .status').innerText()).includes('Pilot / Testing · Contributor: <NB>'));
    await page.click('#orbital');await selectNode('inventory-t01');assert((await question().innerText()).includes('1/3'));
    assert((await page.locator('.question-note').innerText()).includes('Historical question'));
    page.once('dialog',d=>d.accept('A second independent question'));await question().click();await page.waitForFunction(()=>document.querySelector('.reaction-actions button:last-child').textContent.includes('2/3'));
    assert(!(await question().isDisabled()));page.once('dialog',d=>d.accept('A third independent question'));await question().click();
    await page.waitForFunction(()=>document.querySelector('.reaction-actions button:last-child').textContent.includes('3/3'));
    assert.equal(await page.locator('.question-note').count(),3);assert((await page.locator('.reaction-counts').innerText()).includes('3 questions'));
    await page.getByRole('button',{name:'Reinforce',exact:true}).click();await page.getByRole('button',{name:'Reinforced ✓'}).waitFor();assert(await page.getByRole('button',{name:'Reinforced ✓'}).isDisabled());
    const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('test-session:pilot-2026-v2')));
    assert.equal(stored.interactions.filter(i=>i.kind==='question').length,3);assert.equal(stored.interactions[0].contributorName,undefined);assert.equal(stored.interactions[1].contributorName,'<NB>');
    await page.getByRole('button',{name:'Leave shared session'}).click();await open();assert.equal(await page.locator('#contributor-name').inputValue(),'<NB>');
    await page.selectOption('#workshop-choice','faculty-workshop-01');assert.equal(await page.locator('#contributor-name').inputValue(),'');await page.fill('#contributor-name','AB');await page.click('#join-confirm');await page.getByRole('button',{name:'Leave shared session'}).waitFor();await selectNode('inventory-t01');assert((await question().innerText()).includes('0/3'));
    page.once('dialog',d=>d.accept('New session question'));await question().click();await page.waitForFunction(()=>document.querySelector('.reaction-actions button:last-child').textContent.includes('1/3'));
    await page.reload();await open();await page.selectOption('#workshop-choice','pilot-2026-v2');assert.equal(await page.locator('#contributor-name').inputValue(),'<NB>');await page.click('#join-confirm');await page.getByRole('button',{name:'Leave shared session'}).waitFor();await page.click('#orbital');await selectNode('inventory-t01');assert((await question().innerText()).includes('3/3'));assert(await question().isDisabled());
    // Existing modes and filters, including the user's recent Domain filter.
    for(const id of ['organic','orbital','structured','clustered']){await page.click('#'+id);if(['structured','clustered'].includes(id))await page.waitForSelector('.graphviz-layer svg');else await page.waitForSelector('.d3-nodes .node');}
    await page.selectOption('#domain-filter','t1');await page.selectOption('#status-filter','observed');await page.selectOption('#domain-filter','all');await page.selectOption('#status-filter','all');
    await page.getByRole('button',{name:'Leave shared session'}).click();await page.evaluate(()=>window.failJoin=true);await open();await page.click('#join-confirm');await page.waitForFunction(()=>document.getElementById('join-error').textContent.includes('Test connection failure'));await page.click('#join-cancel');assert((await page.locator('header .status').innerText()).includes('Browser-local'));
    await page.setViewportSize({width:390,height:844});await open();const rect=await page.locator('.workshop-dialog').boundingBox();assert(rect.x>=0&&rect.x+rect.width<=390);await page.screenshot({path:require('node:os').tmpdir()+'/workshop-join.png'});
    assert.deepEqual(errors,[]);console.log('PASS join UI: validation, confirmation, names per session, persistent display, legacy 1/3 + separate second and third questions, 3/3 disable, reinforce, refresh/rejoin, isolation, failure recovery, four views, Domain/status filters, mobile dialog.');
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
