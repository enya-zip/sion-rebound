import {SELF} from 'cloudflare:test';
import {describe,it,expect} from 'vitest';
async function open(room:string,id:string){
 const r=await SELF.fetch('https://game.test/ws/'+room,{headers:{Upgrade:'websocket'}});expect(r.status).toBe(101);
 const ws=r.webSocket!;ws.accept();let frames:any[]=[];ws.addEventListener('message',(e:MessageEvent)=>{try{frames.push(JSON.parse(String(e.data)))}catch{}});
 const next=async(pred:(x:any)=>boolean)=>{for(let i=0;i<150;i++){const f=frames.find(pred);if(f)return f;await scheduler.wait(10)}throw Error('No expected frame');};
 ws.send(JSON.stringify({type:'join',playerId:id}));await next(f=>f.type==='state');
 return {ws,next,frames,send:(x:unknown)=>ws.send(JSON.stringify(x)),clear:()=>{frames.length=0;}};
}
describe('SION REBOUND room',()=>{
 it('starts solo, confirms a shot, rejects spectators, preserves state',async()=>{
  const room='sion-'+crypto.randomUUID().slice(0,8),a=await open(room,'player');const start=await a.next(f=>f.type==='state');
  expect(start.status).toBe('playing');expect(start.view.level).toBe(1);
  const b=await open(room,'watcher');b.clear();b.send({type:'action',action:{type:'shoot',angle:-.925,power:.65,tick:0,rev:0}});
  expect((await b.next(f=>f.type==='error')).error).toBe('spectators cannot act');
  a.clear();a.send({type:'action',action:{type:'shoot',angle:-.925,power:.65,tick:0,rev:0}});
  const goal=await a.next(f=>f.type==='state'&&f.view.rev===1);expect(goal.view.phase).toBe('goal');expect(goal.view.score).toBeGreaterThan(0);
  a.clear();a.send({type:'action',action:{type:'shoot',angle:-.925,power:.65,tick:0,rev:0}});expect((await a.next(f=>f.type==='error')).error).toBe('shot not ready');
  a.ws.close();const again=await open(room,'player');const restored=await again.next(f=>f.type==='state');expect(restored.view.score).toBe(goal.view.score);
  again.clear();again.send({type:'action',action:{type:'advance',rev:1}});const second=await again.next(f=>f.type==='state'&&f.view.level===2);expect(second.view.shots).toBe(3);
  again.ws.close();b.ws.close();
 });
 it('rejects unjoined actions and invalid routes',async()=>{
  const r=await SELF.fetch('https://game.test/ws',{headers:{Upgrade:'websocket'}});const ws=r.webSocket!;ws.accept();
  const response=new Promise<string>(resolve=>ws.addEventListener('message',e=>resolve(String(e.data)),{once:true}));
  ws.send(JSON.stringify({type:'action',action:{type:'shoot'}}));expect(JSON.parse(await response).error).toBe('join first');ws.close();
  expect((await SELF.fetch('https://game.test/ws/not-valid!')).status).toBe(426);
 });
});
