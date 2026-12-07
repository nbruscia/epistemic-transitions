(function(root){
  const config=root.EpistemicWorkshopConfig||(typeof require==='function'?require('./workshop-config.js'):null);
  const own=(records,uid,nodeId,kind)=>records.filter(i=>i.nodeId===nodeId&&i.kind===kind&&(i.createdBy===uid||i.actor===uid));
  const questionId=(uid,nodeId,slot)=>`${uid}-question-${nodeId}${slot===1?'':'-q'+slot}`;
  const normalizeNote=note=>String(note||'').trim();
  const noteKey=note=>normalizeNote(note).toLowerCase();
  function validateName(value){
    const name=String(value||'').trim().replace(/\s+/g,' ');
    if(!name||name.length>config.contributorNameLimit||/[\u0000-\u001f\u007f]/.test(name))throw Error(`Enter a name or initials (1–${config.contributorNameLimit} characters).`);
    return name;
  }
  function validateQuestion(note,previous){
    note=normalizeNote(note);
    if(!note||note.length>1000)throw Error('Enter a question or qualification (1–1000 characters).');
    if(previous.some(i=>noteKey(i.note)===noteKey(note)))throw Error('You have already submitted this question for this node.');
    if(previous.length>=config.questionLimit)throw Error(`You have submitted ${config.questionLimit}/${config.questionLimit} questions for this node.`);
    return note;
  }
  const policy={own,questionId,normalizeNote,noteKey,validateName,validateQuestion};
  if(typeof module!=='undefined')module.exports=policy;
  root.EpistemicInteractionPolicy=policy;
})(globalThis);
