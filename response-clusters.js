/* Response clusters are a presentation of existing links, not new data records. */
(function(){
  function homes(data){
    const nodes=new Map(data.nodes.map(n=>[n.id,n])),result=new Map();
    const time=e=>e.createdAt?.seconds!==undefined?e.createdAt.seconds*1000+(e.createdAt.nanoseconds||0)/1e6:typeof e.createdAt==='string'?Date.parse(e.createdAt):NaN;
    for(const response of data.nodes.filter(n=>n.type==='response')){
      const incoming=data.edges.filter(e=>e.to===response.id&&nodes.get(e.from)?.type==='condition'&&!e.secondary);
      // Prefer the original attachment when timestamps exist. Without evidence
      // of a unique home, leave legacy/shared Responses ungrouped.
      let home;
      if(incoming.length===1)home=incoming[0].from;
      else if(incoming.length>1){
        const ranked=incoming.filter(e=>Number.isFinite(time(e))).sort((a,b)=>time(a)-time(b));
        if(ranked.length===incoming.length&&time(ranked[0])<time(ranked[1]))home=ranked[0].from;
        else if(new Set(incoming.map(e=>e.from)).size===1)home=incoming[0].from;
      }else{
        const neighbors=new Set(data.edges.filter(e=>e.from===response.id||e.to===response.id)
          .map(e=>e.from===response.id?e.to:e.from).filter(id=>nodes.get(id)?.type==='condition'));
        if(neighbors.size===1)home=[...neighbors][0];
      }
      if(home)result.set(response.id,home);
    }
    return result;
  }
  function prepare(graph,fullData,selected,d3){
    const homeById=homes(fullData),visible=new Set(graph.nodes.map(n=>n.id));
    const groups=new Map();
    for(const n of graph.nodes)if(n.type==='response'&&visible.has(homeById.get(n.id))){
      const home=homeById.get(n.id);
      if(!groups.has(home))groups.set(home,[]);
      groups.get(home).push(n);
    }
    const expanded=groups.has(selected)?selected:homeById.get(selected);
    const offsets=new Map();let radius=0;
    if(groups.has(expanded)){
      const circles=groups.get(expanded).slice().sort((a,b)=>a.id.localeCompare(b.id)).map(n=>({
        id:n.id,r:Math.hypot(76,25+Math.ceil(n.label.length/22)*12)
      }));
      d3.packSiblings(circles);
      const enclosing=d3.packEnclose(circles);radius=enclosing.r;
      for(const c of circles)offsets.set(c.id,{x:c.x-enclosing.x+radius+72,y:c.y-enclosing.y});
    }
    const nodes=graph.nodes.filter(n=>!groups.has(homeById.get(n.id))||homeById.get(n.id)===expanded)
      .map(n=>({...n,responseCount:groups.get(n.id)?.length||0,
        clusterHome:groups.has(homeById.get(n.id))?homeById.get(n.id):null,
        clusterOffset:offsets.get(n.id)||null,
        clusterRadius:n.id===expanded?radius*2+110:0,
        enclosure:n.id===expanded?{x:radius+36,y:0,r:radius+76}:null}));
    const ids=new Set(nodes.map(n=>n.id));
    return {nodes,edges:graph.edges.filter(e=>ids.has(e.from)&&ids.has(e.to)),expanded:groups.has(expanded)?expanded:null};
  }
  window.EpistemicResponseClusters={homes,prepare};
})();
