
const assert=require('node:assert/strict');
const d3=require(process.env.D3_TEST_FILE);
global.window={d3};
require('../response-clusters.js');
require('../d3-network.js');
const {homes,prepare}=window.EpistemicResponseClusters;
const transition=(id,status='emerging')=>({id,label:id,type:'condition',status});
const response=id=>({id,label:'A proposed educational response with a full descriptive title '+id,type:'response'});
const graph={nodes:[{id:'d',label:'Domain',type:'transformation'},transition('t'),transition('u','observed'),response('r1'),response('r2')],edges:[{from:'d',to:'t'},{from:'t',to:'r1'},{from:'t',to:'r2'},{from:'u',to:'r1',secondary:true}]};
const original=JSON.stringify(graph);
assert.equal(homes(graph).get('r1'),'t');
let g=prepare(graph,graph,null,d3);
assert.equal(g.nodes.length,3);assert.equal(g.nodes.find(n=>n.id==='t').responseCount,2);
g=prepare(graph,graph,'t',d3);assert.equal(g.nodes.length,5);assert.equal(g.expanded,'t');
assert.equal(g.edges.length,4); // additional relationship preserved
const members=g.nodes.filter(n=>n.clusterHome);
assert.equal(members.length,2);
assert(Math.hypot(members[0].clusterOffset.x-members[1].clusterOffset.x,members[0].clusterOffset.y-members[1].clusterOffset.y)>=96);
assert.equal(prepare(graph,graph,'r1',d3).expanded,'t');
assert.equal(prepare(graph,graph,'u',d3).nodes.length,3);
const filtered={nodes:graph.nodes.filter(n=>n.id==='d'||n.id==='u'),edges:[]};
assert.equal(prepare(filtered,graph,'t',d3).expanded,null);
const reversed={nodes:[...graph.nodes].reverse(),edges:[...graph.edges].reverse()};
assert.deepEqual(prepare(reversed,reversed,'t',d3).nodes.filter(n=>n.clusterHome).sort((a,b)=>a.id.localeCompare(b.id)).map(n=>n.clusterOffset),members.map(n=>n.clusterOffset));
const ambiguous={nodes:[transition('t'),transition('u'),response('r')],edges:[{from:'t',to:'r'},{from:'u',to:'r'}]};
assert.equal(homes(ambiguous).size,0);assert.equal(prepare(ambiguous,ambiguous,null,d3).nodes.length,3);
ambiguous.edges[0].createdAt={seconds:1};ambiguous.edges[1].createdAt={seconds:2};
assert.equal(homes(ambiguous).get('r'),'t');
assert.equal(JSON.stringify(graph),original);
const renderer=Object.create(window.EpistemicD3.prototype);
renderer.nodesById=new Map(g.nodes.map(n=>[n.id,{...n}]));
renderer.mode='organic';renderer.width=900;renderer.height=700;
const parent=renderer.nodesById.get('t');parent.x=200;parent.y=300;
renderer.positionResponses();
const before={x:renderer.nodesById.get('r1').x,y:renderer.nodesById.get('r1').y};
parent.x+=100;parent.y-=50;renderer.positionResponses();
assert.equal(renderer.nodesById.get('r1').x,before.x+100);
assert.equal(renderer.nodesById.get('r1').y,before.y-50);
renderer.mode='orbital';renderer.orbitalData=graph;
renderer.simulation={nodes:()=>[...renderer.nodesById.values()].filter(n=>!n.clusterHome)};
renderer.placeOrbital();renderer.positionResponses();
const fixed=[parent.x,parent.y];const outerRadius=renderer.orbitalRadius;
assert(Number.isFinite(renderer.nodesById.get('r1').x));
renderer.orbitalData={...graph,nodes:[...graph.nodes,response('r3')],edges:[...graph.edges,{from:'t',to:'r3'}]};
renderer.placeOrbital();assert.deepEqual([parent.x,parent.y],fixed);
for(const count of [1,5,20,50]){
  const full={nodes:[transition('t'),...Array.from({length:count},(_,i)=>response('r'+i))],edges:Array.from({length:count},(_,i)=>({from:'t',to:'r'+i}))};
  const packed=prepare(full,full,'t',d3);const envelope=packed.nodes[0].enclosure;
  const responses=packed.nodes.filter(n=>n.clusterHome);
  if(count===1)assert(envelope.r<=110);
  for(let i=0;i<responses.length;i++){
    const a=responses[i].clusterOffset;assert(Math.hypot(a.x,a.y)>=102-1e-6);
    for(const b of responses.slice(i+1).map(n=>n.clusterOffset))assert(Math.hypot(a.x-b.x,a.y-b.y)>=96-1e-6);
  }
  for(const n of packed.nodes.filter(n=>n.clusterHome)){assert(Number.isFinite(n.clusterOffset.x));assert(Math.hypot(n.clusterOffset.x-envelope.x,n.clusterOffset.y-envelope.y)<envelope.r);}
}
console.log('PASS: collapse/expand, counts, Response selection, additional links, filtering, ambiguous homes, timestamps, order stability, data immutability, group movement, stable Orbital anchors, and 1–50 Responses.');
