// Run with PLAYWRIGHT_MODULE and D3_TEST_FILE pointing to installed dependencies.
// All remote requests are intercepted; Firebase is replaced by an in-memory fake.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const fixture={nodes:[{id:'legacy',type:'condition',label:'Legacy transition'}, {id:'unknown',type:'condition',label:'Unknown status',status:'future'}, {id:'i-test',type:'implication',label:'Existing implication'}],edges:[],interactions:[]};
for(let i=0;i<5;i++){
  fixture.nodes.push({id:'packed-'+i,type:'response',label:'A longer proposed educational response '+i});
  fixture.edges.push({from:'legacy',to:'packed-'+i});
}
const server=http.createServer((req,res)=>{
  const file=path.join(root,req.url.split('?')[0]==='/'?'index.html':req.url.split('?')[0]);
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');
  try{res.end(fs.readFileSync(file));}catch{res.statusCode=404;res.end();}
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url.includes('firebase-collaboration.js'))return route.fulfill({contentType:'text/javascript',body:`export async function connectWorkshop(id,cb,onError,contributorName){cb(${JSON.stringify(fixture)});window.testWrites=[];return {uid:'test',contributorName,disconnect(){},async addNode(n){window.testWrites.push({...n,contributorName,createdBy:'test'});return 'fake-node'},async addEdge(){}}}`});
      if(url.includes('cdn.jsdelivr.net/npm/d3@7/'))return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.D3_TEST_FILE,'utf8')});
      if(url.startsWith('http://127.0.0.1:'))return route.continue();
      return route.abort();
    });
    await page.addInitScript(data=>localStorage.setItem('epistemic-transitions-local-v2',JSON.stringify(data)),fixture);
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.waitForSelector('.d3-nodes .node');
    assert(!(await page.locator('#allow-transitions').isChecked()));
    assert.equal(await page.locator('#kind option[value=implication]').count(),0);
    assert.equal(await page.locator('#parent option[value=i-test]').count(),0);
    const linksBefore=await page.locator('#source').innerHTML();
    assert.deepEqual(await page.locator('#parent optgroup').evaluateAll(gs=>gs.map(g=>g.label.replace(/ \(\d+\)$/,''))),['Transitions — Observed','Transitions — Emerging','Transitions — Anticipated','Transitions — Uncategorized / Legacy']);
    await page.selectOption('#parent','legacy');
    await page.click('#orbital');
    assert.equal(await page.locator('#parent').inputValue(),'legacy');
    assert.equal(await page.locator('#source').innerHTML(),linksBefore);
    assert(await page.locator('.d3-nodes .node').count()>6);
    const outlines=await page.locator('.d3-viewport .node.condition:not(.selected) .main-circle').evaluateAll(es=>es.map(e=>[getComputedStyle(e).stroke,getComputedStyle(e).strokeWidth]));
    assert(outlines.every(([color,width])=>color==='rgb(153, 153, 153)'&&width==='0.65px'));
    await page.evaluate(()=>[...document.querySelectorAll('.d3-nodes .node')].find(n=>n.__data__.id==='legacy').dispatchEvent(new MouseEvent('click',{bubbles:true})));
    assert.equal(await page.locator('.cluster-member').count(),5);
    assert(await page.locator('.cluster-member .node-label').evaluateAll(es=>es.every(e=>e.getComputedTextLength()<=80)));
    await page.locator('.canvas-wrap').screenshot({path:require('node:os').tmpdir()+'/workshop-cluster.png'});
    await page.locator('#allow-transitions').check();
    await page.selectOption('#kind','condition');
    await page.fill('#label','Draft stays');await page.fill('#detail','Retain draft');
    await page.locator('#allow-transitions').uncheck();
    assert.equal(await page.locator('#kind').inputValue(),'response');
    assert(await page.locator('#kind option[value="condition"]').isDisabled());
    assert.equal(await page.locator('#label').inputValue(),'Draft stays');
    assert(await page.locator('#new-status').isHidden());
    const saved=await page.evaluate(()=>localStorage.getItem('epistemic-transitions-local-v2'));
    page.once('dialog',d=>d.accept());
    await page.evaluate(()=>{document.getElementById('kind').value='condition';document.getElementById('idea-form').requestSubmit();});
    assert.equal(await page.evaluate(()=>localStorage.getItem('epistemic-transitions-local-v2')),saved);
    async function submit(type,label){await page.selectOption('#kind',type);await page.fill('#label',label);await page.locator('#idea-form button').click();}
    await submit('response','Local response');
    assert(JSON.parse(await page.evaluate(()=>localStorage.getItem('epistemic-transitions-local-v2'))).nodes.some(n=>n.id==='i-test'));
    await page.locator('#allow-transitions').check();await submit('condition','Local transition');
    async function preserve(){
      for(const id of ['export-json','export-dot','export-svg','import-json','restore']){
        assert(await page.locator('#'+id).isVisible());assert(await page.locator('#'+id).isDisabled());
      }
      const before=await page.evaluate(()=>localStorage.getItem('epistemic-transitions-local-v2'));
      await page.evaluate(()=>{for(const b of document.getElementById('preserve-actions').querySelectorAll('button,input')){if(['clear','allow-transitions','allow-links'].includes(b.id))continue;b.click();b.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));b.dispatchEvent(new Event('change'));if(b.onclick||b.onchange)throw Error('Preserve handler active');}});
      assert.equal(await page.evaluate(()=>localStorage.getItem('epistemic-transitions-local-v2')),before);
    }
    await preserve();
    assert(await page.locator('#clear').isEnabled());
    const beforeClear=await page.evaluate(()=>localStorage.getItem('epistemic-transitions-local-v2'));
    page.once('dialog',d=>d.dismiss());await page.click('#clear');
    assert.equal(await page.evaluate(()=>localStorage.getItem('epistemic-transitions-local-v2')),beforeClear);
    async function join(id){await page.getByRole('button',{name:'Join shared session'}).click();await page.selectOption('#workshop-choice',id);await page.fill('#contributor-name','NB');await page.click('#join-confirm');await page.getByRole('button',{name:'Leave shared session'}).waitFor();}
    await join('pilot-2026-v2');assert(!(await page.locator('#allow-transitions').isChecked()));
    assert(await page.locator('#clear').isVisible());assert(await page.locator('#clear').isDisabled());
    await page.evaluate(()=>{document.getElementById('clear').click();document.getElementById('clear').onclick();});
    assert.equal(await page.evaluate(()=>localStorage.getItem('epistemic-transitions-local-v2')),beforeClear);
    await preserve();
    assert.equal(await page.locator('#kind option[value=implication]').count(),0);await submit('response','Shared response');
    assert.deepEqual(await page.evaluate(()=>testWrites.map(n=>n.type)),['response']);
    await page.locator('#allow-transitions').check();await submit('condition','Shared transition');
    assert.deepEqual(await page.evaluate(()=>testWrites.map(n=>n.type)),['response','condition']);
    await page.getByRole('button',{name:'Leave shared session'}).click();assert(await page.locator('#allow-transitions').isChecked());
    await join('faculty-workshop-01');assert(!(await page.locator('#allow-transitions').isChecked()));
    await page.getByRole('button',{name:'Leave shared session'}).click();
    await page.locator('#allow-transitions').uncheck();
    await join('faculty-workshop-02');await page.getByRole('button',{name:'Leave shared session'}).click();assert(!(await page.locator('#allow-transitions').isChecked()));
    await page.locator('#allow-transitions').focus();await page.keyboard.press('Space');assert(await page.locator('#allow-transitions').isChecked());
    assert(await page.locator('#clear').isEnabled());
    page.once('dialog',d=>d.accept());await page.locator('#clear').focus();await page.keyboard.press('Enter');
    const cleared=JSON.parse(await page.evaluate(()=>localStorage.getItem('epistemic-transitions-local-v2')));
    assert(!cleared.nodes.some(n=>n.id==='legacy'||n.label==='Local response'));
    assert(cleared.nodes.some(n=>n.id==='t1'));assert(cleared.nodes.some(n=>n.id==='inventory-t01'));
    for(const width of [320,390,430,768,1024,1440]){
      await page.setViewportSize({width,height:900});
      const layout=await page.evaluate(()=>{
        const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right};};
        return {canvas:box('.canvas-wrap'),legend:box('.legend'),interpret:box('.sidebar.right > div'),heading:box('.sidebar.right h2'),metrics:box('.metric-row'),setting:box('.transition-setting'),timeline:box('#timeline'),position:getComputedStyle(document.querySelector('.transition-setting')).position,inside:!!document.querySelector('#preserve-actions .transition-setting'),overflow:document.documentElement.scrollWidth>innerWidth};
      });
      assert(layout.inside);assert.equal(layout.position,'static');assert(layout.setting.top>=layout.timeline.bottom);
      assert(layout.metrics.top>=layout.heading.bottom);assert(!layout.overflow,'horizontal overflow at '+width);
      if(width<=1050){assert(layout.legend.bottom<=layout.canvas.bottom+1);assert(layout.interpret.top>=layout.canvas.bottom);}
      assert.equal(await page.locator('.hint').count(),0);
      if(width===390)await page.screenshot({path:require('node:os').tmpdir()+'/workshop-mobile.png',fullPage:true});
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: local/shared defaults, join/leave/rejoin, guarded submission, hidden implications/usable responses, status groups/legacy IDs/selection, unchanged link selectors, disabled Preserve, keyboard switch, mobile placement, Orbital rendering. No live Firebase requests.');
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
