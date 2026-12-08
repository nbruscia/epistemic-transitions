// Edit this list without changing the joining logic. IDs are collection paths,
// not evidence that a workshop already contains records.
(function(root){
  const config=Object.freeze({
    workshops:Object.freeze([
      {id:'pilot-2026-v2',label:'Pilot / Testing'},
      {id:'faculty-workshop-01',label:'Faculty Workshop 01'},
      {id:'faculty-workshop-02',label:'Faculty Workshop 02'}
    ]),
    // After changing this value, regenerate and deploy the Firestore rules.
    questionLimit:3,
    contributorNameLimit:40
  });
  if(typeof module!=='undefined')module.exports=config;
  root.EpistemicWorkshopConfig=config;
})(globalThis);
