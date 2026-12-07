(() => {
  'use strict';
  const seed = [
    ['t1','Knowledge & Expertise','Architectural knowledge, methods of inquiry, design reasoning, representation, and the expertise required to conceive and evaluate the built environment.'],
    ['t2','Resources & Ecology',"Architecture's relationships with materials, energy, land, ecological systems, and the environmental consequences of building."],
    ['t3','Labor & Production','The human skills, technologies, organizations, and processes through which buildings are designed, manufactured, constructed, and maintained.'],
    ['t4','Habitation & Society',"The spatial organization of human habitation, including housing, accessibility, collective life, and architecture's relationship to social needs."],
    ['t5','Culture & Identity','Architecture as an expression and transmission of cultural knowledge, memory, identity, and situated building traditions.'],
    ['t6','Education & Practice','The professional, institutional, political, and ethical responsibilities through which architects participate in shaping the built environment.']
  ].map(([id,label,detail])=>({id,label,detail,type:'transformation'}));
  const config=window.EpistemicWorkshopConfig,policy=window.EpistemicInteractionPolicy;
  const pendingInteractions=new Set();
  let pendingWrites=0;
  const inventory=window.EpistemicInventory||[];
  const fixedNodes=[...seed,...inventory];
  
const initialEdges = inventory.flatMap(n =>
  n.domains.map((domain, index) => ({
    from: domain,
    to: n.id,
    seeded: true,
    domainSecondary: index > 0
  }))
);

  const fixedIds=new Set(fixedNodes.map(n=>n.id));
  // Retain the historical internal type for compatibility with existing workshop
  // exports and Firebase records. Only these six IDs are fixed domains.
  const domainIds=new Set(seed.map(n=>n.id));
  const displayType=n=>n&&domainIds.has(n.id)?'Domain':n?.type==='transformation'?'Legacy transformation':({condition:'Transition',implication:'Educational implication',response:'Proposed response'}[n?.type]||'');
  const colors = {transformation:'#466c79', condition:'#b9874b', implication:'#8188a8', response:'#528d73'};
  const $ = id => document.getElementById(id);
  const svg = $('graph'), NS='http://www.w3.org/2000/svg';
  const storageKey='epistemic-transitions-local-v2';
  let local;
  try { local=JSON.parse(localStorage.getItem(storageKey)); } catch {}
  if (!local || !Array.isArray(local.nodes) || !Array.isArray(local.edges)) local={nodes:[],edges:[]};
  if(!Array.isArray(local.interactions))local.interactions=[];
  local.nodes=[...fixedNodes,...local.nodes.filter(n=>!fixedIds.has(n.id))];
  local.edges=[...initialEdges,...local.edges.filter(e=>!initialEdges.some(s=>(s.from===e.from&&s.to===e.to)||(s.from===e.to&&s.to===e.from)))];
  let data=local, interactions=local.interactions, mode='organic', selected=null, positions={}, dragging=null, shared=null, session='';
  
let visibility='domains', statusFilter='all', domainFilter='all';

  // Interface preference only: never synchronized or used as authorization.
  let localAllowTransitions=false, allowTransitions=false;
  let allowLinks=false;
  const d3Renderer=window.EpistemicD3?new window.EpistemicD3(svg,id=>{selected=id;refresh();}):null;
  const status=document.querySelector('header .status');
  const toolbar=document.querySelector('.tools');
  const sessionButton=document.createElement('button');
  sessionButton.className='secondary'; sessionButton.textContent='Join shared session';
  toolbar.prepend(sessionButton);
  const showStatus=(message,isError=false)=>{status.style.display='block';status.textContent=(shared?'Shared Session: '+config.workshops.find(w=>w.id===session)?.label+' · Contributor: '+shared.contributorName+' · ':'')+(isError?'Error · ':'')+message;status.style.color=isError?'#202020':'#505050';};
  const graphvizRenderer=window.EpistemicGraphviz
    ?new window.EpistemicGraphviz(document.querySelector('.graph-area'),id=>{selected=id;refresh();},err=>showStatus('Graphviz: '+err.message,true))
    :null;
  const nodeBy=id=>data.nodes.find(n=>n.id===id);
  const saveLocal=()=>localStorage.setItem(storageKey,JSON.stringify(local));
  const nodeValid=n=>n&&typeof n.id==='string'&&typeof n.label==='string'&&colors[n.type];
  const actorKey='epistemic-transitions-local-actor';
  let actor=localStorage.getItem(actorKey);
  if(!actor){actor=crypto.randomUUID();localStorage.setItem(actorKey,actor);}
  const reactionSummary=id=>({
    reinforcements:interactions.filter(i=>i.nodeId===id&&i.kind==='reinforce').length,
    questions:interactions.filter(i=>i.nodeId===id&&i.kind==='question').length
  });
  const statusField=document.createElement('div');statusField.className='field';statusField.hidden=true;
  statusField.innerHTML='<label for="new-status">Transition status (provisional)</label><select id="new-status"><option value="observed">Observed</option><option value="emerging" selected>Emerging</option><option value="anticipated">Anticipated</option></select>';
  $('kind').closest('.field').after(statusField);
  $('kind').addEventListener('change',()=>{statusField.hidden=$('kind').value!=='condition';populate('parent');});
  function updateTransitionControl(){
    $('allow-transitions').checked=allowTransitions;
    $('kind').querySelector('[value="condition"]').disabled=!allowTransitions;
    if(!allowTransitions&&$('kind').value==='condition')$('kind').value='response';
    statusField.hidden=$('kind').value!=='condition';
    populate('parent');
  }
  $('allow-transitions').addEventListener('change',e=>{
    allowTransitions=e.target.checked;
    if(!shared)localAllowTransitions=allowTransitions;
    updateTransitionControl();
  });
  
function updateLinkControl() {
  $('allow-links').checked = allowLinks;

  // Disable the controls, but keep the section visible.
  $('source').disabled = !allowLinks;
  $('target').disabled = !allowLinks;
  $('link').disabled = !allowLinks;

  $('link-ideas-section').style.opacity = allowLinks ? '1' : '0.4';
}

$('allow-links').addEventListener('change', e => {
  allowLinks = e.target.checked;
  updateLinkControl();
});

  const visibleGraph=()=>{
    
if (domainFilter !== 'all') {
  const transitionIds = new Set(
    data.edges
      .filter(e => e.from === domainFilter || e.to === domainFilter)
      .map(e => e.from === domainFilter ? e.to : e.from)
      .filter(id => {
        const node = nodeBy(id);
        return node?.type === 'condition' &&
          (statusFilter === 'all' || node.status === statusFilter);
      })
  );

  const homes = window.EpistemicResponseClusters.homes(data);

  const nodes = data.nodes.filter(n =>
    n.id === domainFilter ||
    transitionIds.has(n.id) ||
    (n.type === 'response' && transitionIds.has(homes.get(n.id)))
  );

  const ids = new Set(nodes.map(n => n.id));

  return {
    nodes: nodes.map(n => ({...n, ...reactionSummary(n.id)})),
    edges: data.edges.filter(e => ids.has(e.from) && ids.has(e.to))
  };
}

    const homes=window.EpistemicResponseClusters.homes(data);
    const nodes=data.nodes.filter(n=>{
      if(visibility==='domains')return domainIds.has(n.id);
      if(n.type==='implication')return false;
      if(n.type==='response'){
        const home=nodeBy(homes.get(n.id));
        if(home)return statusFilter==='all'||home.status===statusFilter;
        return visibility==='all';
      }
      if(visibility==='transitions'&&!domainIds.has(n.id)&&n.type!=='condition')return false;
      if(n.type==='condition'&&statusFilter!=='all'&&n.status!==statusFilter)return false;
      return true;
    });
    const ids=new Set(nodes.map(n=>n.id));
    return {nodes:nodes.map(n=>({...n,...reactionSummary(n.id)})),edges:data.edges.filter(e=>ids.has(e.from)&&ids.has(e.to))};
  };

  function populate(id) {
    const select=$(id),old=select.value;
    select.replaceChildren();
    const groups=[
      ['Domains',n=>domainIds.has(n.id)],
      ...(id==='parent'?[
        ...['observed','emerging','anticipated'].map(status=>[
          'Transitions — '+status[0].toUpperCase()+status.slice(1),
          n=>!domainIds.has(n.id)&&n.type==='condition'&&n.status===status
        ]),
        ['Transitions — Uncategorized / Legacy',n=>!domainIds.has(n.id)&&n.type==='condition'&&!['observed','emerging','anticipated'].includes(n.status)]
      ]:[['Transitions',n=>!domainIds.has(n.id)&&n.type==='condition']]),
      ['Responses',n=>n.type==='response'],
      ['Other / Legacy',n=>!domainIds.has(n.id)&&!['condition','implication','response'].includes(n.type)]
    ];
    for(const [name,belongs] of groups){
      const members=data.nodes.filter(n=>belongs(n)&&(id!=='parent'||$('kind').value!=='response'||n.type==='condition'));
      if(!members.length)continue;
      const section=document.createElement('optgroup');
      section.label=`${name} (${members.length})`;
      for(const n of members){
        const option=document.createElement('option');
        option.value=n.id;option.textContent=n.label;
        section.append(option);
      }
      select.append(section);
    }
    if ([...select.options].some(o=>o.value===old)) select.value=old;
    else if(id==='parent'&&inventory.length)select.value=inventory[0].id;
  }
  function refresh() {
    $('clear').disabled=Boolean(shared);
    ['parent','source','target'].forEach(populate);
    $('count-nodes').textContent=data.nodes.length;
    $('count-links').textContent=data.edges.length;
    const card=$('selected-card');card.replaceChildren();
    const n=nodeBy(selected);
    const badge=document.createElement('span');badge.className='pill';badge.textContent=n?displayType(n):'Select a node';
    const title=document.createElement('h3');title.textContent=n?n.label:'Explore a perspective';
    const detail=document.createElement('p');detail.textContent=n?(n.detail||'No description supplied.'):'Click any node in the network to inspect its description and connected ideas.';
    card.append(badge,title,detail);
    if(n?.type==='condition'){
      const add=document.createElement('button');add.type='button';add.className='secondary';add.textContent='Add a Response';
      add.addEventListener('click',()=>{$('kind').value='response';statusField.hidden=true;populate('parent');$('parent').value=n.id;$('label').focus();});
      card.append(add);
    }
    if(n?.status){const status=document.createElement('p');status.textContent='Status: '+n.status.charAt(0).toUpperCase()+n.status.slice(1)+' (provisional)';card.append(status);}
    if(n){const related=document.createElement('p');related.textContent='Connected to: '+(data.edges.filter(e=>e.from===n.id||e.to===n.id).map(e=>nodeBy(e.from===n.id?e.to:e.from)?.label).filter(Boolean).join(', ')||'None yet');card.append(related);}
    if(n){
      const counts=reactionSummary(n.id);
      const summary=document.createElement('p');summary.className='reaction-counts';summary.textContent=`${counts.reinforcements} reinforcements · ${counts.questions} questions`;
      const actions=document.createElement('div');actions.className='reaction-actions';
      const reinforce=document.createElement('button');reinforce.type='button';reinforce.className='secondary';reinforce.textContent='Reinforce';
      const question=document.createElement('button');question.type='button';question.className='secondary';question.textContent='Question / Qualify';
      const ownId=shared?.uid||actor;
      if(interactions.some(i=>i.nodeId===n.id&&i.kind==='reinforce'&&(i.createdBy===ownId||i.actor===ownId))){reinforce.textContent='Reinforced ✓';reinforce.disabled=true;}
      const ownQuestions=policy.own(interactions,ownId,n.id,'question').length;
      question.textContent='Question / Qualify ('+ownQuestions+'/'+config.questionLimit+')';
      question.disabled=ownQuestions>=config.questionLimit||pendingInteractions.has('question:'+n.id);
      reinforce.disabled=reinforce.disabled||pendingInteractions.has('reinforce:'+n.id);
      if(ownQuestions>=config.questionLimit){const limit=document.createElement('p');limit.textContent='You have submitted the maximum of '+config.questionLimit+' questions for this node.';card.append(limit);}
      reinforce.addEventListener('click',()=>recordInteraction('reinforce',n.id));
      question.addEventListener('click',()=>recordInteraction('question',n.id));
      actions.append(reinforce,question);card.append(summary,actions);
      const notes=interactions.filter(i=>i.nodeId===n.id&&i.kind==='question'&&i.note);
      if(notes.length){const heading=document.createElement('h4');heading.textContent='Questions and qualifications';card.append(heading);for(const entry of notes){const note=document.createElement('p');note.className='question-note';note.textContent=(entry.contributorName?entry.contributorName+': ':'')+entry.note;card.append(note);}}
    }
    draw();
  }
  async function recordInteraction(kind,nodeId){
    const key=kind+':'+nodeId;
    if(pendingInteractions.has(key))return;
    const connection=shared,ownId=connection?.uid||actor;
    let note='';
    try{
      const previous=policy.own(interactions,ownId,nodeId,kind);
      if(kind==='question'){
        if(previous.length>=config.questionLimit)throw Error('You have reached the question limit for this node.');
        const entered=prompt('What is uncertain, contested, or in need of qualification?');
        if(entered===null)return;
        note=policy.validateQuestion(entered,previous);
      }else if(previous.length)return;
      pendingInteractions.add(key);sessionButton.disabled=true;refresh();
      if(connection){await connection.addInteraction({kind,nodeId,note});}
      else{
        if(!navigator.locks)throw Error('Please use a current browser to save interactions safely.');
        await navigator.locks.request('epistemic-local-interactions',async()=>{
          const stored=JSON.parse(localStorage.getItem(storageKey)||'null');
          if(stored?.interactions)local.interactions=stored.interactions;
          const previous=policy.own(local.interactions,actor,nodeId,kind);
          if(kind==='question')policy.validateQuestion(note,previous);
          else if(previous.length)return;
          const id=kind==='question'?crypto.randomUUID():actor+':reinforce:'+nodeId;
          local.interactions.push({id,actor,kind,nodeId,note,createdAt:new Date().toISOString()});
          interactions=local.interactions;saveLocal();
        });
      }
      showStatus('Interaction saved.');
    }catch(error){alert('Could not record this interaction: '+error.message);}
    finally{pendingInteractions.delete(key);sessionButton.disabled=pendingInteractions.size>0||pendingWrites>0;refresh();}
  }
  function measure(){const rect=svg.getBoundingClientRect();return {w:Math.max(340,rect.width),h:Math.max(320,rect.height)};}
  function initPositions(){const{w,h}=measure();data.nodes.forEach((n,i)=>{if(!positions[n.id]){const angle=i*2.39996,r=n.type==='transformation'?Math.min(w,h)*.30:Math.min(w,h)*.17+Math.sqrt(i)*14;positions[n.id]={x:w/2+Math.cos(angle)*r,y:h/2+Math.sin(angle)*r,vx:0,vy:0};}});}
  function layout(){initPositions();const{w,h}=measure();
    if(mode==='structured'){
      const groups={transformation:[],condition:[],implication:[],response:[]};data.nodes.forEach(n=>groups[n.type].push(n));
      Object.entries(groups).forEach(([type,arr],column)=>arr.forEach((n,i)=>{const p=positions[n.id];p.x+=(w*(column+.5)/4-p.x)*.13;p.y+=(h*(i+1)/(arr.length+1)-p.y)*.13;}));return;
    }
    for(let i=0;i<data.nodes.length;i++)for(let j=i+1;j<data.nodes.length;j++){
      const a=positions[data.nodes[i].id],b=positions[data.nodes[j].id];const dx=a.x-b.x,dy=a.y-b.y,d=Math.max(5,Math.hypot(dx,dy)),f=3200/(d*d);a.vx+=dx/d*f;a.vy+=dy/d*f;b.vx-=dx/d*f;b.vy-=dy/d*f;
    }
    data.edges.forEach(e=>{const a=positions[e.from],b=positions[e.to];if(!a||!b)return;const dx=b.x-a.x,dy=b.y-a.y,d=Math.max(1,Math.hypot(dx,dy)),f=(d-145)*.004;a.vx+=dx/d*f;a.vy+=dy/d*f;b.vx-=dx/d*f;b.vy-=dy/d*f;});
    data.nodes.forEach(n=>{const p=positions[n.id];if(n.id===dragging)return;p.vx=(p.vx+(w/2-p.x)*.0007)*.83;p.vy=(p.vy+(h/2-p.y)*.0007)*.83;p.x=Math.max(52,Math.min(w-52,p.x+p.vx));p.y=Math.max(52,Math.min(h-52,p.y+p.vy));});
  }
  function shape(tag,attrs={},text){const element=document.createElementNS(NS,tag);for(const[k,v]of Object.entries(attrs))element.setAttribute(k,v);if(text!==undefined)element.textContent=text;return element;}
  function draw(){
    const graph=visibleGraph();
    if(!['organic','orbital'].includes(mode)&&graphvizRenderer){
      svg.style.display='none';d3Renderer?.simulation.stop();graphvizRenderer.show();
      graphvizRenderer.update(graph,mode,selected);return;
    }
    graphvizRenderer?.hide();svg.style.display='block';
    if(d3Renderer){d3Renderer.update(graph,mode,selected,visibility==='transitions'||mode==='orbital',data);return;}
    const{w,h}=measure();svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.replaceChildren();
    data.edges.forEach(e=>{const a=positions[e.from],b=positions[e.to];if(a&&b)svg.append(shape('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,class:'edge'+(e.secondary?' secondary':'')}));});
    data.nodes.forEach(n=>{const p=positions[n.id];if(!p)return;const root=n.type==='transformation',r=root?35:24;
      const group=shape('g',{class:'node '+(root?'root':'idea')+(selected===n.id?' selected':''),transform:`translate(${p.x} ${p.y})`,tabindex:'0',role:'button','aria-label':n.label});
      group.append(shape('circle',{r,fill:root?colors.transformation:'#fff',stroke:colors[n.type]}));
      if(root){const lines=[];let line='';n.label.split(' ').forEach(word=>{if((line+' '+word).trim().length>12&&line){lines.push(line);line=word;}else line=(line+' '+word).trim();});if(line)lines.push(line);lines.slice(0,3).forEach((s,i)=>group.append(shape('text',{y:(i-(Math.min(3,lines.length)-1)/2)*12+4},s)));}
      else{group.append(shape('circle',{r:7,fill:colors[n.type]}));group.append(shape('text',{y:r+15},n.label.length>25?n.label.slice(0,24)+'…':n.label));}
      group.addEventListener('click',()=>{selected=n.id;refresh();});group.addEventListener('keydown',e=>{if(e.key==='Enter'){selected=n.id;refresh();}});
      // Select on pointerdown: the SVG is redrawn every frame, so a later
      // synthetic click can be lost when its original DOM target is replaced.
      group.addEventListener('pointerdown',e=>{
        dragging=n.id;
        svg.setPointerCapture(e.pointerId);
        selected=n.id;
        refresh();
      });
      svg.append(group);
    });
  }
  svg.addEventListener('pointermove',e=>{if(!dragging)return;const rect=svg.getBoundingClientRect(),{w,h}=measure();const p=positions[dragging];if(p){p.x=(e.clientX-rect.left)*w/rect.width;p.y=(e.clientY-rect.top)*h/rect.height;}});
  svg.addEventListener('pointerup',()=>dragging=null);svg.addEventListener('pointercancel',()=>dragging=null);
  function tick(){if(d3Renderer)return;layout();draw();requestAnimationFrame(tick);}

  const mergeRemote=remote=>{
    const nodes=[...fixedNodes,...remote.nodes.filter(n=>nodeValid(n)&&!fixedIds.has(n.id))];
    const ids=new Set(nodes.map(n=>n.id));
    const edges=[...initialEdges,...remote.edges.filter(e=>ids.has(e.from)&&ids.has(e.to)&&!initialEdges.some(s=>(s.from===e.from&&s.to===e.to)||(s.from===e.to&&s.to===e.from)))];
    data={nodes,edges};interactions=remote.interactions||[];if(selected&&!ids.has(selected))selected=null;refresh();
  };
  const joinDialog=document.createElement('dialog');joinDialog.className='workshop-dialog';
  joinDialog.innerHTML='<form id="workshop-join-form"><h2>Join a workshop</h2><p>Select Workshop → Enter Name or Initials → Join Session</p><div class="field"><label for="workshop-choice">Workshop</label><select id="workshop-choice" required></select></div><div class="field"><label for="contributor-name">Your name or initials</label><input id="contributor-name" required autocomplete="off" maxlength="'+config.contributorNameLimit+'"></div><p class="small-note">Your name will accompany new contributions. Your anonymous identity stays in this browser; use this same browser when returning.</p><p id="join-preview" aria-live="polite"></p><p id="join-error" role="alert"></p><div class="footer-actions"><button type="button" class="secondary" id="join-cancel">Cancel</button><button type="submit" class="secondary" id="join-confirm">Join session</button></div></form>';
  document.body.append(joinDialog);
  for(const workshop of config.workshops)$('workshop-choice').add(new Option(workshop.label,workshop.id));
  const nameKey=id=>'epistemic-contributor:'+id;
  const updatePreview=()=>{$('join-preview').textContent=config.workshops.find(w=>w.id===$('workshop-choice').value)?.label+' · Contributor: '+($('contributor-name').value.trim()||'Enter your name or initials');};
  const restoreName=()=>{try{$('contributor-name').value=localStorage.getItem(nameKey($('workshop-choice').value))||'';}catch{}updatePreview();};
  $('workshop-choice').addEventListener('change',restoreName);
  $('contributor-name').addEventListener('input',updatePreview);
  $('join-cancel').addEventListener('click',()=>joinDialog.close());
  let joining=false;
  joinDialog.addEventListener('cancel',e=>{if(joining)e.preventDefault();});
  sessionButton.addEventListener('click',()=>{
    if(pendingInteractions.size||pendingWrites)return;
    if(shared){shared.disconnect();shared=null;data=local;interactions=local.interactions;session='';allowTransitions=localAllowTransitions;updateTransitionControl();sessionButton.textContent='Join shared session';$('timeline').textContent='Browser-local session. Contributions are saved in this browser.';showStatus('● Browser-local session');refresh();return;}
    $('join-error').textContent='';restoreName();joinDialog.showModal();$('workshop-choice').focus();
  });
  $('workshop-join-form').addEventListener('submit',async e=>{
    e.preventDefault();if(joining)return;
    const id=$('workshop-choice').value;
    let name;
    try{name=policy.validateName($('contributor-name').value);}catch(error){$('join-error').textContent=error.message;return;}
    joining=true;sessionButton.disabled=true;
    for(const control of $('workshop-join-form').querySelectorAll('input,select,button'))control.disabled=true;
    $('join-error').textContent='Connecting…';
    try{
      const {connectWorkshop}=await import('./firebase-collaboration.js?v=contributor-1');
      let initial;
      const connection=await connectWorkshop(id,remote=>{if(joining)initial=remote;else mergeRemote(remote);},err=>showStatus('Firestore: '+err.message,true),name);
      shared=connection;session=id;
      try{localStorage.setItem(nameKey(id),name);}catch{}
      sessionButton.textContent='Leave shared session';allowLinks=false;updateLinkControl();
      allowTransitions=false;updateTransitionControl();
      if(initial)mergeRemote(initial);
      showStatus('Connected.');
      $('timeline').textContent='Shared session '+config.workshops.find(w=>w.id===id).label+'. Contributions synchronize between browsers and remain immutable.';
      joinDialog.close();
    }catch(err){$('join-error').textContent='Could not join: '+err.message;showStatus('● Browser-local session');}
    finally{joining=false;sessionButton.disabled=false;for(const control of $('workshop-join-form').querySelectorAll('input,select,button'))control.disabled=false;refresh();}
  });
  $('idea-form').addEventListener('submit',async e=>{
    e.preventDefault();const type=$('kind').value,label=$('label').value.trim(),detail=$('detail').value.trim(),parent=$('parent').value;
    if(pendingWrites)return;
    if(!label)return;
    if(!['condition','response'].includes(type))return alert('The six domains are fixed. Please select a contribution type.');
    if(type==='condition'&&!allowTransitions)return alert('New Transitions are off in this interface. Use Allow new Transitions to enable them locally.');
    if(type==='response'&&nodeBy(parent)?.type!=='condition')return alert('Choose a Transition for this Response.');
    if(type==='response'){
      visibility='transitions';$('visibility-filter').value=visibility;
      statusFilter='all';$('status-filter').value='all';selected=parent;
    }
    const button=e.currentTarget.querySelector('button');button.disabled=true;
    const connection=shared;pendingWrites++;sessionButton.disabled=true;
    try{
      if(connection){const id=await connection.addNode({type,label,detail,status:type==='condition'?$('new-status').value:undefined});
        if(parent)await connection.addEdge(parent,id);
        selected=id;refresh();
        showStatus('● Contribution added to '+session+'.');
      }else{
        const id='n'+crypto.randomUUID();local.nodes.push({id,label,detail,type,status:type==='condition'?$('new-status').value:undefined});
        if(parent)local.edges.push({from:parent,to:id});selected=id;saveLocal();refresh();
      }
      $('label').value='';$('detail').value='';
    }catch(err){alert('Contribution was not saved: '+err.message);}finally{button.disabled=false;pendingWrites--;sessionButton.disabled=pendingWrites>0||pendingInteractions.size>0;}
  });
  $('link').addEventListener('click',async()=>{
  if(!allowLinks||pendingWrites)return;
    const from=$('source').value,to=$('target').value;if(from===to)return alert('Choose different nodes.');
    if(data.edges.some(e=>(e.from===from&&e.to===to)||(e.from===to&&e.to===from)))return alert('These nodes are already connected.');
    const connection=shared;pendingWrites++;sessionButton.disabled=true;
    try{if(connection)await connection.addEdge(from,to);else{local.edges.push({from,to,secondary:true});saveLocal();refresh();}}catch(err){alert('Connection was not saved: '+err.message);}finally{pendingWrites--;sessionButton.disabled=pendingWrites>0||pendingInteractions.size>0;}
  });
  const modes=[['organic','Dynamic','Dynamic network'],['orbital','Orbital','Orbital network'],['structured','Hierarchy','Hierarchical interpretation'],['clustered','Clustered','Clustered interpretation']];
  const modeMap={organic:'organic',orbital:'orbital',structured:'dot',clustered:'sfdp'};
  const toggle=document.querySelector('.toggle');
  const statusLegend=document.createElement('div');statusLegend.className='status-legend';
  statusLegend.innerHTML='<span><i class="status-symbol observed"></i>Observed</span><span><i class="status-symbol emerging"></i>Emerging</span><span><i class="status-symbol anticipated"></i>Anticipated</span><span class="status-note">Transition statuses are provisional</span>';
  document.querySelector('.legend').after(statusLegend);
  const filterBar=document.createElement('div');filterBar.className='network-filters';
  filterBar.innerHTML='<label for="visibility-filter">Show</label><select id="visibility-filter" aria-label="Network visibility"><option value="domains" selected>Domains only</option><option value="transitions">Domains + Transitions / Responses</option><option value="all">Complete network</option></select><label for="status-filter">Transition status</label><select id="status-filter" aria-label="Filter transition status"><option value="all">All statuses</option><option value="observed">Observed</option><option value="emerging">Emerging</option><option value="anticipated">Anticipated</option></select>';
  document.querySelector('.toolbar').after(filterBar);
  
const domainLabel = document.createElement('label');
domainLabel.htmlFor = 'domain-filter';
domainLabel.textContent = 'Domain';

const domainSelect = document.createElement('select');
domainSelect.id = 'domain-filter';
domainSelect.setAttribute('aria-label', 'Filter by Domain');

domainSelect.add(new Option('All Domains', 'all'));

seed.forEach(domain => {
  domainSelect.add(new Option(domain.label, domain.id));
});

filterBar.append(domainLabel, domainSelect);

domainSelect.addEventListener('change', e => {
  domainFilter = e.target.value;
  selected = null;
  refresh();
});

  $('visibility-filter').addEventListener('change',e=>{visibility=e.target.value;refresh();});
  $('status-filter').addEventListener('change',e=>{statusFilter=e.target.value;refresh();});
  $('structured').textContent='Hierarchy';
  const orbitalButton=document.createElement('button');orbitalButton.id='orbital';orbitalButton.textContent='Orbital';$('organic').after(orbitalButton);
  const clusteredButton=document.createElement('button');clusteredButton.id='clustered';clusteredButton.textContent='Clustered';toggle.append(clusteredButton);
  const graphZoom=document.createElement('div');graphZoom.className='graphviz-zoom-controls';graphZoom.hidden=true;
  graphZoom.innerHTML='<button type="button" class="secondary" aria-label="Zoom in" title="Zoom in">+</button><button type="button" class="secondary" aria-label="Zoom out" title="Zoom out">−</button><button type="button" class="secondary" aria-label="Fit graph" title="Reset zoom">Fit</button>';
  document.querySelector('.graph-area').append(graphZoom);
  const zoomButtons=graphZoom.querySelectorAll('button');
  zoomButtons[0].addEventListener('click',()=>graphvizRenderer?.zoomBy(1.3));
  zoomButtons[1].addEventListener('click',()=>graphvizRenderer?.zoomBy(1/1.3));
  zoomButtons[2].addEventListener('click',()=>graphvizRenderer?.resetZoom());
  for(const[id,,title]of modes)$(id).addEventListener('click',()=>{
    const next=modeMap[id];const wasOrganic=mode==='organic';mode=next;
    if(next==='orbital'&&visibility==='domains'){visibility='transitions';$('visibility-filter').value=visibility;}
    for(const[button]of modes)$(button).classList.toggle('active',button===id);
    $('view-title').textContent=title;
    $('reset-view').style.display=['organic','orbital'].includes(next)?'':'none';
    graphZoom.hidden=['organic','orbital'].includes(next);
    if(next==='organic'&&!wasOrganic)d3Renderer?.simulation.alpha(.35).restart();
    refresh();
  });
  $('reset-view').onclick=()=>{if(d3Renderer)d3Renderer.reset();else{positions={};initPositions();}};
  const download=(name,content,mime)=>{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type:mime}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);};
  $('export-json').onclick=()=>download('epistemic-transitions.json',JSON.stringify({...data,interactions},null,2),'application/json');
  $('export-dot').onclick=()=>{const escape=s=>String(s||'').replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,' ');download('epistemic-transitions.dot',['digraph EpistemicTransitions {','  graph [overlap=false, splines=true];','  node [style=filled, fontname="Helvetica"];',...data.nodes.map(n=>`  "${escape(n.id)}" [label="${escape(n.label)}", fillcolor="${colors[n.type]}", fontcolor="white"];`),...data.edges.map(e=>`  "${escape(e.from)}" -> "${escape(e.to)}";`),'}'].join('\n'),'text/vnd.graphviz');};
  $('export-svg').onclick=()=>{const current=!['organic','orbital'].includes(mode)?graphvizRenderer?.getSVG():svg;if(!current)return alert('Please wait for the layout to finish.');const copy=current.cloneNode(true);copy.setAttribute('xmlns',NS);download('epistemic-transitions.svg',new XMLSerializer().serializeToString(copy),'image/svg+xml');};
  $('import-json').onclick=()=>shared?alert('Leave the shared session before importing a local graph.'):$('import-file').click();
  $('import-file').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const p=JSON.parse(await f.text());if(!Array.isArray(p.nodes)||!Array.isArray(p.edges)||!p.nodes.every(nodeValid))throw Error('Invalid graph format');local={nodes:[...fixedNodes,...p.nodes.filter(n=>!fixedIds.has(n.id))],edges:[...initialEdges,...p.edges],interactions:Array.isArray(p.interactions)?p.interactions:[]};data=local;interactions=local.interactions;selected=null;positions={};saveLocal();refresh();}catch(err){alert(err.message);}e.target.value='';};
  $('restore').onclick=()=>{if(shared)return;if(confirm('Restore the six domains and initial transition inventory?')){local={nodes:[...fixedNodes],edges:[...initialEdges],interactions:[]};data=local;interactions=local.interactions;positions={};selected=null;saveLocal();refresh();}};
  $('clear').onclick=()=>{if(shared)return;if(confirm('Remove all contributed nodes, connections, and local interactions? The fixed inventory will remain.')){local={nodes:[...fixedNodes],edges:[...initialEdges],interactions:[]};data=local;interactions=local.interactions;positions={};selected=null;saveLocal();refresh();}};
  window.addEventListener('resize',()=>positions={});
  // Clear is local-only; keep the other future Preserve tools inert.
  for(const control of $('preserve-actions').querySelectorAll('button,input')){
   
if(['clear','allow-transitions','allow-links'].includes(control.id))continue;

    control.disabled=true;control.onclick=null;control.onchange=null;
  }
updateTransitionControl();
updateLinkControl();
initPositions();refresh();tick();
})();
