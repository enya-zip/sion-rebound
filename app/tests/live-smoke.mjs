import assert from 'node:assert/strict';
import fs from 'node:fs';
const base=process.argv[2];
if(!base?.startsWith('https://'))throw Error('Usage: node tests/live-smoke.mjs https://your-game.example');
const solutions=JSON.parse(fs.readFileSync(new URL('./solutions40.json',import.meta.url)));
const sockets=[];
async function connect(room,id){
 const ws=new WebSocket(base.replace('https:','wss:')+'/ws/'+room);sockets.push(ws);
 const messages=[];ws.addEventListener('message',e=>{if(e.data==='__pong')return;try{messages.push(JSON.parse(e.data))}catch{}});
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Connect timeout')),10000);ws.addEventListener('open',()=>{clearTimeout(timer);resolve()},{once:true});ws.addEventListener('error',()=>{clearTimeout(timer);reject(Error('Connect error'))},{once:true});});
 const take=async pred=>{const until=Date.now()+10000;while(Date.now()<until){const i=messages.findIndex(pred);if(i>=0)return messages.splice(i,1)[0];const error=messages.find(m=>m.type==='error');if(error)throw Error(error.error);await new Promise(r=>setTimeout(r,10));}throw Error('Expected state timeout');};
 const send=action=>{messages.length=0;ws.send(JSON.stringify({type:'action',action}));};
 ws.send(JSON.stringify({type:'join',playerId:id}));
 const initial=await take(m=>m.type==='state');
 return {ws,send,take,initial};
}
try{
 const room='qa40-'+crypto.randomUUID().slice(0,8);
 let cup=await connect(room,'tester');
 assert.equal(cup.initial.view.version,2);assert.equal(cup.initial.view.level,1);
 const viewer=await connect(room,'watcher');
 viewer.send(solutions[0].action);
 assert.match((await viewer.take(m=>m.type==='error')).error,/spectators/);
 let current=cup.initial;
 for(const row of solutions){
  cup.send({...row.action,rev:current.view.rev});
  current=await cup.take(m=>m.type==='state'&&m.view.rev===row.action.rev+1);
  assert.equal(current.view.last.result,'goal','live level '+row.level);
  assert.equal(current.view.score,row.score);
  assert.equal(current.view.level,row.level);
  if(row.level===20){
   cup.ws.close();cup=await connect(room,'tester');
   assert.equal(cup.initial.view.score,current.view.score);
  }
  if(row.level<40){
   cup.send({type:'advance',rev:current.view.rev});
   current=await cup.take(m=>m.type==='state'&&m.view.level===row.level+1);
   assert.equal(current.view.shots,3);
  }
 }
 assert.equal(current.view.phase,'complete');assert.equal(current.result.complete,true);
 assert.equal(current.view.goals,40);assert.equal(current.status,'over');
 const training=await connect('qa40-'+crypto.randomUUID().slice(0,8),'practice');
 training.send({type:'mode',mode:'training',level:41});
 assert.equal((await training.take(m=>m.type==='error')).error,'invalid training level');
 training.send({type:'mode',mode:'training',level:40});
 const ready=await training.take(m=>m.type==='state'&&m.view.level===40);
 assert.equal(ready.view.mode,'training');assert.equal(ready.view.arena.need,4);
 training.send({...solutions[39].action,rev:0});
 const done=await training.take(m=>m.type==='state'&&m.view.phase==='complete');
 assert.equal(done.view.goals,1);
 console.log(JSON.stringify({passed:true,liveLevels:40,cupScore:current.view.score,reconnect:true,spectatorRejected:true,trainingLevel40:true}));
}finally{for(const ws of sockets)ws.close();}
