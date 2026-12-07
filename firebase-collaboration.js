// Browser-side Firebase adapter. This module is loaded only when a participant
// chooses a shared workshop. No administrative credentials are used.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js';
import { getAuth, signInAnonymously, setPersistence, browserLocalPersistence } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import { getFirestore, collection, doc, setDoc, runTransaction, serverTimestamp, onSnapshot } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
import './workshop-config.js';
import './interaction-policy.js';

const firebaseConfig = {
  apiKey: 'AIzaSyB1KvkA2QenizP3kSEDN9j1pbZUyl57PLE',
  authDomain: 'epistemic-transitions.firebaseapp.com',
  projectId: 'epistemic-transitions',
  storageBucket: 'epistemic-transitions.firebasestorage.app',
  messagingSenderId: '1019086514780',
  appId: '1:1019086514780:web:94a8e091ac5c9a4b27d499'
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

export async function connectWorkshop(workshopId, onData, onError, contributor) {
  const config=globalThis.EpistemicWorkshopConfig,policy=globalThis.EpistemicInteractionPolicy;
  if(!config.workshops.some(w=>w.id===workshopId))throw Error('Choose a workshop from the list.');
  const contributorName=policy.validateName(contributor);
  // Serialize first-time anonymous sign-in across tabs on the same origin.
  // Leaving a workshop does not sign out or rotate this identity.
  if(!navigator.locks)throw Error('This browser cannot safely share participant identity across tabs. Please use a current browser.');
  const uid=await navigator.locks.request('epistemic-participant-auth',async()=>{
    await setPersistence(auth,browserLocalPersistence);
    await auth.authStateReady();
    return (auth.currentUser||(await signInAnonymously(auth)).user).uid;
  });
  const attribution=()=>({createdBy:uid,contributorName,createdAt:serverTimestamp()});
  const base = ['workshops', workshopId];
  const nodesRef = collection(db, ...base, 'nodes');
  const edgesRef = collection(db, ...base, 'edges');
  const interactionsRef = collection(db, ...base, 'interactions');
  let nodes = [], edges = [], interactions = [], nodesReady = false, edgesReady = false, interactionsReady=false,active=true;
  const pending=new Set();
  const ensureActive=()=>{if(!active||auth.currentUser?.uid!==uid)throw Error('Participant identity or session changed. Rejoin before contributing.');};
  let resolveReady, rejectReady;
  const ready = new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
  const deliver = () => { if(active&&nodesReady&&edgesReady&&interactionsReady){onData({nodes,edges,interactions});resolveReady();} };
  const failed = error => {active=false;onError(error);rejectReady(error);};
  const unsubs = [
    onSnapshot(nodesRef, snapshot => {
      nodes = snapshot.docs.map(d => ({id:d.id, ...d.data()}));
      nodesReady = true; deliver();
    }, failed),
    onSnapshot(edgesRef, snapshot => {
      edges = snapshot.docs.map(d => ({id:d.id, ...d.data()}));
      edgesReady = true; deliver();
    }, failed),
    onSnapshot(interactionsRef, snapshot => {
      interactions = snapshot.docs.map(d => ({id:d.id, ...d.data()}));interactionsReady=true;deliver();
    }, failed)
  ];
  try { await ready; } catch(error) { unsubs.forEach(fn=>fn()); throw error; }
  return {
    uid,
    workshopId,
    contributorName,
    async addNode(input) {
      ensureActive();
      const id = crypto.randomUUID();
      await setDoc(doc(nodesRef, id), {
        label: input.label.slice(0, 100),
        detail: input.detail.slice(0, 2000),
        type: input.type,
        ...(input.type==='condition'?{status:['observed','emerging','anticipated'].includes(input.status)?input.status:'emerging'}:{}),
        ...attribution()
      });
      return id;
    },
    async addEdge(from, to) {
      ensureActive();
      const id = crypto.randomUUID();
      await setDoc(doc(edgesRef, id), {from, to, ...attribution()});
    },
    async addInteraction(input) {
      if(!['reinforce','question'].includes(input.kind))throw new Error('Unknown interaction type.');
      ensureActive();
      const key=`${input.kind}:${input.nodeId}`;
      if(pending.has(key))throw Error('A submission is already being saved.');
      pending.add(key);
      try{
        const previous=policy.own(interactions,uid,input.nodeId,input.kind);
        const note=input.kind==='question'?policy.validateQuestion(input.note,previous):'';
        const ids=input.kind==='question'
          ?Array.from({length:config.questionLimit},(_,i)=>policy.questionId(uid,input.nodeId,i+1))
          :[`${uid}-reinforce-${input.nodeId}`];
        return await runTransaction(db,async transaction=>{
          const refs=ids.map(id=>doc(interactionsRef,id));
          const snapshots=await Promise.all(refs.map(ref=>transaction.get(ref)));
          // Slot 1 uses the historical document ID, so old questions count
          // toward the limit without being changed or attributed retroactively.
          const records=snapshots.filter(s=>s.exists()).map(s=>s.data());
          if(input.kind==='question')policy.validateQuestion(note,records);
          else if(records.length||previous.length)throw Error('You have already reinforced this node.');
          const slot=snapshots.findIndex(s=>!s.exists());
          if(slot<0)throw Error('The submission limit has been reached.');
          transaction.set(refs[slot],{nodeId:input.nodeId,kind:input.kind,note,...attribution()});
          return ids[slot];
        });
      }finally{pending.delete(key);}
    },
    disconnect() { active=false;unsubs.forEach(fn => fn()); }
  };
}
