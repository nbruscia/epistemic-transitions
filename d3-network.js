/* D3-powered hybrid network renderer. Keeps DOM nodes stable across simulation
   ticks, unlike the original redraw-every-frame prototype. */
(function () {
  if (!window.d3) return;
  const d3 = window.d3;
  const palette = {transformation:'#202020',condition:'#ffffff',implication:'#ffffff',response:'#ffffff'};
  const actionColor='#d32f2f';

  class EpistemicD3 {
    constructor(svgElement, onSelect) {
      this.svg=d3.select(svgElement);
      this.onSelect=onSelect;
      this.viewport=this.svg.append('g').attr('class','d3-viewport');
      this.clustersLayer=this.viewport.append('g').attr('class','response-enclosures').attr('pointer-events','none');
      this.linksLayer=this.viewport.append('g').attr('class','d3-links');
      this.nodesLayer=this.viewport.append('g').attr('class','d3-nodes');
      this.nodesById=new Map();
      this.signature='';
      this.mode='organic';
      this.selected=null;
      this.simulation=d3.forceSimulation([])
        .force('link',d3.forceLink([]).id(d=>d.id).distance(d=>d.source.type==='transformation'?135:165).strength(.35))
        .force('charge',d3.forceManyBody().strength(d=>d.type==='transformation'?-490:-270))
        .force('collision',d3.forceCollide().radius(d=>d.type==='transformation'?56:37).iterations(2))
        .velocityDecay(.42)
        .alphaDecay(.045)
        .on('tick',()=>this.tick());
      this.zoom=d3.zoom()
        // Wheel zoom works everywhere; node presses belong to node dragging.
        .filter(event=>(!event.ctrlKey||event.type==='wheel')&&!event.button&&
          (event.type==='wheel'||!event.target.closest('g.node')))
        .scaleExtent([.1,3.4]).on('zoom',event=>this.viewport.attr('transform',event.transform));
      this.svg.call(this.zoom).on('dblclick.zoom',null);
      // A click anywhere outside a node clears the focus, restoring the
      // original network contrast. Node clicks retain their own selection.
      this.svg.on('click.clear-selection',event=>{
        if(!event.target.closest('g.node'))this.onSelect(null);
      });
      this.resizeObserver=new ResizeObserver(()=>this.resize());
      this.resizeObserver.observe(svgElement);
      this.resize();
    }

    dimensions() {
      const rect=this.svg.node().getBoundingClientRect();
      return {w:Math.max(350,rect.width),h:Math.max(320,rect.height)};
    }

    resize() {
      const{w,h}=this.dimensions();this.width=w;this.height=h;
      this.svg.attr('viewBox',`0 0 ${w} ${h}`);
      if(this.mode==='orbital'){this.placeOrbital();this.tick();this.fitOrbital();return;}
      this.installForces();this.simulation.alpha(.3).restart();
    }

    installForces() {
      if(!this.width)return;
      const roots=this.simulation.nodes().filter(n=>n.type==='transformation');
      const rootIndex=new Map(roots.map((n,i)=>[n.id,i]));
      const target=(n,axis)=>{
        if(this.mode==='structured'){
          const columns={transformation:0,condition:1,implication:2,response:3};
          const col=columns[n.type]??1;
          if(axis==='x')return this.width*(col+.5)/4;
          const same=this.simulation.nodes().filter(x=>x.type===n.type);
          return this.height*(same.findIndex(x=>x.id===n.id)+1)/(same.length+1);
        }
        if(n.type==='transformation'){
          const i=rootIndex.get(n.id)||0,angle=(i/Math.max(roots.length,1))*Math.PI*2-Math.PI/2;
          const r=Math.min(this.width,this.height)*.29;
          return(axis==='x'?this.width/2+Math.cos(angle)*r:this.height/2+Math.sin(angle)*r);
        }
        return axis==='x'?this.width/2:this.height/2;
      };
      this.simulation
        .force('x',d3.forceX(n=>target(n,'x')).strength(n=>this.mode==='structured'?.36:n.type==='transformation'?.09:.012))
        .force('y',d3.forceY(n=>target(n,'y')).strength(n=>this.mode==='structured'?.30:n.type==='transformation'?.09:.012));
       
      const spacing=this.mode==='organic'?1.30:1;
       
      this.simulation.force('link').distance(d=>(d.source.type==='transformation'?135:165)*spacing);
      this.simulation.force('charge').strength(d=>(d.type==='transformation'?-490:-270)*spacing);
      this.simulation.force('collision').radius(n=>(n.clusterRadius||(n.type==='transformation'?56:37))*spacing);
      this.simulation.force('link').strength(this.mode==='structured'?.08:.35);
    }

    update(data, mode, selected, transitionDetail=false, fullData=data) {
      const prepared=window.EpistemicResponseClusters.prepare(data,fullData,selected,d3);
      data=prepared;
      const changedCluster=this.expandedCluster!==prepared.expanded;
      this.expandedCluster=prepared.expanded;
      this.orbitalData=fullData;
      this.viewport.classed('orbital',mode==='orbital');
      this.transitionDetail=transitionDetail;
      this.viewport.classed('transition-detail',transitionDetail);
      this.selected=selected;
      this.applyFocus();
      const edgeKey=e=>`${e.id||''}:${e.from}:${e.to}`;
      const signature=String(prepared.expanded)+'|'+data.nodes.map(n=>n.responseCount).join(',')+'|'+(mode==='orbital'?JSON.stringify(fullData.nodes.map(n=>[n.id,n.type]))+JSON.stringify(fullData.edges):'')+mode+'|'+transitionDetail+'|'+data.nodes.map(n=>`${n.id}:${n.label}:${n.type}:${n.status}:${n.reinforcements||0}:${n.questions||0}`).join('|')+'|'+data.edges.map(edgeKey).join('|');
      if(signature===this.signature)return;
      const firstRender=!this.signature;
      const changedMode=this.mode!==mode;
      this.signature=signature;this.mode=mode;
      const old=this.nodesById;
      const nodes=data.nodes.map(n=>{
        const existing=old.get(n.id);
        return existing?Object.assign(existing,n):{...n,x:this.width/2+(Math.random()-.5)*110,y:this.height/2+(Math.random()-.5)*110};
      });
      this.nodesById=new Map(nodes.map(n=>[n.id,n]));
      if(changedMode)nodes.forEach(n=>{n.fx=null;n.fy=null;});
     
const edges = data.edges
  .filter(e => this.nodesById.has(e.from) && this.nodesById.has(e.to))
  .map(e => ({
    id: edgeKey(e),
    source: this.nodesById.get(e.from),
    target: this.nodesById.get(e.to),
    secondary: !!e.secondary,
    domainSecondary: !!e.domainSecondary
  }));

      const edgeSelection=this.linksLayer.selectAll('line.edge').data(edges,d=>d.id)
        .join(enter=>enter.append('line').attr('class','edge'),update=>update,exit=>exit.remove())
        .classed('secondary',d=>d.secondary)
         
         .classed('domain-secondary', d => d.domainSecondary)

        .classed('domain-transition',d=>{
          const types=[d.source,d.target].map(endpoint=>this.nodesById.get(endpoint.id||endpoint)?.type);
          return types.includes('transformation')&&types.includes('condition');
        })
        .classed('response-link',d=>[d.source,d.target].some(endpoint=>this.nodesById.get(endpoint.id||endpoint)?.type==='response'));
      const nodeSelection=this.nodesLayer.selectAll('g.node').data(nodes,d=>d.id).join(
        enter=>{
          const g=enter.append('g').attr('class',d=>'node '+(d.type==='transformation'?'root':'idea'))
            .attr('role','button').attr('tabindex',0)
            // Let D3 capture the press before selection raises/reorders the node.
            .on('click',(event,d)=>{event.stopPropagation();this.onSelect(d.id);})
            .on('keydown',(event,d)=>{if(event.key==='Enter'){event.preventDefault();this.onSelect(d.id);}});
          g.append('circle').attr('class','main-circle');
          g.append('circle').attr('class','inner-circle');
          g.append('circle').attr('class','response-link-ring').attr('r',27)
            .attr('display','none').attr('pointer-events','none');
          g.append('rect').attr('class','transition-label-background').attr('pointer-events','none');
          g.append('text').attr('class','node-label');
          const count=g.append('g').attr('class','response-count').attr('pointer-events','none');
          count.append('rect').attr('x',-21).attr('y',-10).attr('width',42).attr('height',20).attr('rx',10);
          count.append('text').attr('y',3);
          for(const kind of ['reinforcement','question']){
            const marker=g.append('g').attr('class','reaction-marker '+kind).attr('pointer-events','none');
            marker.append('circle').attr('r',9);
            marker.append('text').attr('dy','3.5').attr('text-anchor','middle');
          }
          g.call(d3.drag().filter((event,d)=>this.mode!=='orbital'&&!d.clusterHome&&!event.button)
            .on('start',(event,d)=>{this.onSelect(d.id);if(!event.active)this.simulation.alphaTarget(.25).restart();d.fx=d.x;d.fy=d.y;})
            .on('drag',(event,d)=>{d.fx=event.x;d.fy=event.y;})
            .on('end',(event,d)=>{
              if(!event.active)this.simulation.alphaTarget(0);
              // Dragging is temporary in the faculty workshop: release the
              // node back into the force-directed network on pointer-up.
              d.fx=null;d.fy=null;
            }));
          return g;
        },update=>update,exit=>exit.remove()
      );
      nodeSelection
        .attr('aria-label',d=>d.label+(d.responseCount?' · '+d.responseCount+' Responses':''))
        .classed('cluster-member',d=>Boolean(d.clusterHome))
        .classed('selected',d=>d.id===selected)
        .classed('root',d=>d.type==='transformation')
        .classed('idea',d=>d.type!=='transformation')
        .classed('condition',d=>d.type==='condition')
        .classed('observed',d=>d.type==='condition'&&d.status==='observed')
        .classed('emerging',d=>d.type==='condition'&&d.status==='emerging')
        .classed('response',d=>d.type==='response');
      nodeSelection.select('.main-circle').attr('r',d=>d.type==='transformation'?42:20)
        .attr('fill',d=>palette[d.type]).attr('stroke',d=>d.type==='response'?actionColor:'#202020')
        .attr('stroke-width',d=>d.type==='transformation'?1.4:1.3)
        .attr('stroke-dasharray',d=>d.type==='condition'&&d.status==='anticipated'?'4 3':d.type==='implication'?'3 3':null);
      nodeSelection.select('.inner-circle')
        .attr('r',d=>d.type==='condition'&&['observed','emerging'].includes(d.status)?16:0)
        .attr('fill','none').attr('stroke','#202020')
        .attr('stroke-width',1.3);
      const showTransitionDetail=this.transitionDetail;
      nodeSelection.select('.node-label').each(function(d){
        const text=d3.select(this);text.attr('transform',null).style('text-anchor',null);text.selectAll('*').remove();
        if(d.clusterHome){
          // Keep compact packing readable; the complete title remains in Interpret.
          text.attr('y',36).attr('fill','#202020').text(d.label);
          if(text.node().getComputedTextLength()>80){
            let short=d.label;
            do{short=short.slice(0,-1);text.text(short+'…');}while(short&&text.node().getComputedTextLength()>80);
          }
          return;
        }
        if((showTransitionDetail&&d.type==='condition')||d.type==='response'){
          text.attr('y',null).attr('fill','#202020').text(null);
          // Measure actual glyph widths, retaining the complete title.
          let line=text.append('tspan').attr('x',0).attr('y',40),words=[];
          for(const word of d.label.split(/\s+/).filter(Boolean)){
            words.push(word);line.text(words.join(' '));
            if(words.length>1&&line.node().getComputedTextLength()>140){
              words.pop();line.text(words.join(' '));
              words=[word];line=text.append('tspan').attr('x',0).attr('dy',12).text(word);
            }
          }
          return;
        }
        if(d.type!=='transformation'){
          text.attr('y',40).attr('fill','#202020').text(d.label.length>29?d.label.slice(0,28)+'…':d.label);return;
        }
        text.attr('fill','#ffffff').text(null);
        const words=d.label.split(' '),lines=[];let current='';
        words.forEach(word=>{if((current+' '+word).trim().length>12&&current){lines.push(current);current=word;}else current=(current+' '+word).trim();});
        if(current)lines.push(current);
        lines.slice(0,3).forEach((line,i)=>text.append('tspan').attr('x',0).attr('y',(i-(Math.min(lines.length,3)-1)/2)*12+4).text(line));
      });
      nodeSelection.select('.transition-label-background')
        .attr('transform',null)
        .attr('display',d=>(showTransitionDetail&&d.type==='condition')||d.type==='response'?null:'none')
        .attr('fill','#fff').attr('fill-opacity',.75).attr('stroke','none')
        .attr('rx',4).attr('ry',4)
        .each(function(d){
          if(!(showTransitionDetail&&d.type==='condition')&&d.type!=='response')return;
          const box=this.parentNode.querySelector('.node-label').getBBox();
          d3.select(this).attr('x',box.x-4).attr('y',box.y-2)
            .attr('width',box.width+8).attr('height',box.height+4);
        });
      nodeSelection.select('.reaction-marker.reinforcement')
        .attr('display',d=>d.reinforcements?'':'none')
        .attr('transform',d=>`translate(${d.type==='transformation'?33:18},${d.type==='transformation'?-33:-18})`)
        .each(function(d){const mark=d3.select(this);mark.select('circle').attr('fill','#202020');mark.select('text').attr('fill','#fff').text(d.reinforcements||'');});
      nodeSelection.select('.reaction-marker.question')
        .attr('display',d=>d.questions?'':'none')
        .attr('transform',d=>`translate(${d.type==='transformation'?-33:-18},${d.type==='transformation'?-33:-18})`)
        .each(function(d){const mark=d3.select(this);mark.select('circle').attr('fill','#eee').attr('stroke','#555');mark.select('text').attr('fill','#333').text('?');});
      nodeSelection.select('.response-count').attr('display',d=>d.responseCount?null:'none')
        .attr('transform','translate(0,-35)').select('text').text(d=>'+'+d.responseCount);
      this.enclosureSelection=this.clustersLayer.selectAll('circle').data(nodes.filter(n=>n.enclosure),n=>n.id)
        .join('circle').attr('r',n=>n.enclosure.r).attr('fill','#fafafa').attr('fill-opacity',.7)
        .attr('stroke','#c8c8c8').attr('stroke-width',.8);
      this.edgeSelection=edgeSelection;this.nodeSelection=nodeSelection;
      // Attached Responses use local packed offsets; only their Transition
      // participates in the global simulation.
      this.simulation.nodes(nodes.filter(n=>!n.clusterHome));
      this.simulation.force('link').links(edges.filter(e=>!e.source.clusterHome&&!e.target.clusterHome));
      this.simulation.force('collision').radius(n=>n.clusterRadius||(n.type==='transformation'?56:37));
      this.installForces();
      if(mode==='orbital'){
        this.simulation.stop();this.placeOrbital();this.positionOrbitalLabels();
        if(changedMode||changedCluster)this.fitOrbital();
      }else{
        if(changedMode)this.svg.call(this.zoom.transform,d3.zoomIdentity);
        this.simulation.alpha(.9).restart();
      }
      this.applyFocus();
      this.tick();
      if(mode==='organic'&&(firstRender||changedMode||(this.expandedCluster&&changedCluster))){
        this.simulation.tick(100);this.tick();this.fitNetwork();
      }
    }

    applyFocus(){
      if(!this.nodeSelection)return;
      const id=this.selected;
      this.viewport.classed('has-selection',Boolean(id));
      const linked=new Set(id?[id]:[]);
       
const secondaryDomains = new Set();

if (id) {
  for (const edge of this.edgeSelection?.data() || []) {
    if (!edge.domainSecondary) continue;

    const from = edge.source?.id || edge.source;
    const to = edge.target?.id || edge.target;

    if (from === id) secondaryDomains.add(to);
    if (to === id) secondaryDomains.add(from);
  }
}

      if(id)for(const edge of this.edgeSelection?.data()||[]){
        const from=edge.source?.id||edge.source,to=edge.target?.id||edge.target;

if (from === id && !edge.domainSecondary) linked.add(to);
if (to === id && !edge.domainSecondary) linked.add(from);

      }
      // Mark additional Transition relationships of the open Response cluster,
      // independently of each Transition's provisional status symbol.
      const responseRelated=new Set();
      for(const edge of this.edgeSelection?.data()||[]){
        for(const [response,transition] of [[edge.source,edge.target],[edge.target,edge.source]]){
          if(response?.type==='response'&&response.clusterHome&&transition?.type==='condition'&&transition.id!==response.clusterHome){
            responseRelated.add(transition.id);linked.add(transition.id);
          }
        }
      }
      this.nodeSelection.select('.response-link-ring')
        .attr('display',d=>responseRelated.has(d.id)?null:'none');
     
this.nodeSelection
  .classed('selected', d => d.id === id)
  .classed('secondary-domain-focus', d =>
    d.type === 'transformation' && secondaryDomains.has(d.id)
  )
  .classed('focus-dim', d => Boolean(id) && !linked.has(d.id));

      // Paint the selected node, labels and markers above neighboring nodes.
      this.nodeSelection.filter(d=>d.id===id).raise();
      if(this.edgeSelection)this.edgeSelection
        .classed('focus-linked',d=>Boolean(id)&&((d.source?.id||d.source)===id||(d.target?.id||d.target)===id))
        .classed('focus-dim',d=>Boolean(id)&&((d.source?.id||d.source)!==id&&(d.target?.id||d.target)!==id));
    }

    tick() {
      this.positionResponses();

if (this.edgeSelection) {
  const edgePoint = (a, b, radius) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distance = Math.hypot(dx, dy);

    if (!distance) return { x: a.x, y: a.y };

    const offset = Math.min(radius, distance / 2);
    return {
      x: a.x + (dx / distance) * offset,
      y: a.y + (dy / distance) * offset
    };
  };

  const radius = node => node.type === 'transformation' ? 42 : 20;

  this.edgeSelection
    .attr('x1', d => edgePoint(d.source, d.target, radius(d.source)).x)
    .attr('y1', d => edgePoint(d.source, d.target, radius(d.source)).y)
    .attr('x2', d => edgePoint(d.target, d.source, radius(d.target)).x)
    .attr('y2', d => edgePoint(d.target, d.source, radius(d.target)).y);
}

      if(this.nodeSelection)this.nodeSelection.attr('transform',d=>`translate(${d.x||0} ${d.y||0})`);
    }

    // Compute slots from the full graph so status filters leave gaps rather
    // than moving the remaining Transitions. Selection never changes slots.
    placeOrbital() {
      const all=this.orbitalData;
      if(!all)return;
      const roots=all.nodes.filter(n=>n.type==='transformation').sort((a,b)=>a.id.localeCompare(b.id));
      const rootAngles=new Map(roots.map((n,i)=>[n.id,i*2*Math.PI/Math.max(roots.length,1)-Math.PI/2]));
      const neighbors=new Map(all.nodes.map(n=>[n.id,[]]));
      for(const e of all.edges){
        if(rootAngles.has(e.from))neighbors.get(e.to)?.push(rootAngles.get(e.from));
        if(rootAngles.has(e.to))neighbors.get(e.from)?.push(rootAngles.get(e.to));
      }
      const angle=n=>{
        const aa=[...new Set(neighbors.get(n.id)||[])].sort((a,b)=>a-b);
        const t=aa.length?Math.atan2(aa.reduce((s,v)=>s+Math.sin(v),0),aa.reduce((s,v)=>s+Math.cos(v),0)):Math.PI;
        return (t+Math.PI/2+2*Math.PI)%(2*Math.PI);
      };
      const outer=all.nodes.filter(n=>n.type==='condition').sort((a,b)=>angle(a)-angle(b)||a.id.localeCompare(b.id));
      const radius=Math.max(320,Math.ceil(outer.length/2)*28);
      this.orbitalRadius=radius;
      const slots=new Map();
      roots.forEach(n=>{const t=rootAngles.get(n.id);slots.set(n.id,{x:Math.cos(t)*145,y:Math.sin(t)*145});});
      // Even vertical spacing on each semicircle gives horizontal labels room.
      const leftCount=Math.ceil(outer.length/2),rightCount=outer.length-leftCount;
      outer.forEach((n,i)=>{
        const left=i>=leftCount,count=left?rightCount:leftCount,j=left?i-leftCount:i;
        const y=radius*((j+.5)/Math.max(count,1)*2-1)*(left?-1:1);
        const x=(left?-1:1)*Math.sqrt(Math.max(0,radius*radius-y*y));
        slots.set(n.id,{x,y});
      });
      const homes=window.EpistemicResponseClusters.homes(all);
      const standalone=all.nodes.filter(n=>n.type==='response'&&!homes.has(n.id)).sort((a,b)=>a.id.localeCompare(b.id));
      standalone.forEach((n,i)=>{const t=i*2*Math.PI/Math.max(standalone.length,1);slots.set(n.id,{x:Math.cos(t)*(radius+200),y:Math.sin(t)*(radius+200)});});
      for(const n of this.simulation.nodes()){
        const p=slots.get(n.id);if(!p)continue;
        n.x=this.width/2+p.x;n.y=this.height/2+p.y;n.fx=n.x;n.fy=n.y;n.vx=0;n.vy=0;
      }
    }

    positionResponses(){
      if(!this.nodesById)return;
      const offset=(parent,p)=>{
        if(this.mode!=='orbital')return p;
        const angle=Math.atan2(parent.y-this.height/2,parent.x-this.width/2);
        return {x:p.x*Math.cos(angle)-p.y*Math.sin(angle),y:p.x*Math.sin(angle)+p.y*Math.cos(angle)};
      };
      for(const n of this.nodesById.values())if(n.clusterHome&&n.clusterOffset){
        const parent=this.nodesById.get(n.clusterHome);if(!parent)continue;
        const p=offset(parent,n.clusterOffset);
        n.x=parent.x+p.x;n.y=parent.y+p.y;n.fx=null;n.fy=null;
      }
      this.enclosureSelection?.attr('cx',n=>n.x+offset(n,n.enclosure).x)
        .attr('cy',n=>n.y+offset(n,n.enclosure).y);
    }

    positionOrbitalLabels(){
      const center=this.width/2;
      this.nodeSelection.filter(d=>d.type!=='transformation'&&!d.clusterHome).each(function(d){
        const group=d3.select(this),left=d.x<center;
        const label=group.select('.node-label');
        label.attr('transform',`translate(${left?-28:28},-36)`).style('text-anchor',left?'end':'start');
        const box=label.node().getBBox();
        group.select('.transition-label-background')
          .attr('transform',`translate(${left?-28:28},-36)`)
          .attr('x',box.x-4).attr('y',box.y-2).attr('width',box.width+8).attr('height',box.height+4);
      });
    }

    fitNetwork(){
      if(!this.nodeSelection?.size())return;
      const boxes=[this.nodesLayer.node().getBBox()];
      if(this.enclosureSelection?.size())boxes.push(this.clustersLayer.node().getBBox());
      const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
      const right=Math.max(...boxes.map(b=>b.x+b.width)),bottom=Math.max(...boxes.map(b=>b.y+b.height));
      const k=Math.min(1,this.width/(right-x+60),this.height/(bottom-y+60));
      this.svg.call(this.zoom.transform,d3.zoomIdentity
        .translate(this.width/2-k*(x+right)/2,this.height/2-k*(y+bottom)/2).scale(k));
    }

    fitOrbital(){
      this.tick();this.fitNetwork();
    }

    reset() {
      if(this.mode==='orbital'){this.placeOrbital();this.tick();this.fitOrbital();return;}
      this.simulation.nodes().forEach(n=>{n.fx=null;n.fy=null;});
      this.svg.transition().duration(350).call(this.zoom.transform,d3.zoomIdentity);
      this.simulation.alpha(.85).restart();
      if(this.expandedCluster){this.simulation.tick(100);this.tick();this.fitNetwork();}
    }
  }
  window.EpistemicD3=EpistemicD3;
})();
