import assert from 'node:assert/strict';
import fs from 'node:fs';
import {meta,setup,validateAction,applyAction,isGameOver,viewFor} from '../src/logic.js';
const player='tester',solutions=JSON.parse(fs.readFileSync(new URL('./solutions40.json',import.meta.url),'utf8'));
let s=setup([player]);assert.equal(meta.minPlayers,1);assert.equal(viewFor(s,'other').yourTurn,false);
for(const a of [null,{},[],{type:'shoot',angle:NaN,power:1,tick:0,rev:0},{type:'shoot',angle:0,power:4,tick:0,rev:0},{type:'shoot',angle:0,power:1,tick:-1,rev:0},{type:'mode',mode:'training',level:0},{type:'mode',mode:'training',level:41},{type:'mode',mode:'training',level:1.5},{type:'mode',mode:'cup',level:40}])assert.equal(validateAction(s,player,a).ok,false);
assert.equal(validateAction(s,'spectator',solutions[0].action).ok,false);
const before=JSON.stringify(s),n=applyAction(s,player,solutions[0].action);
assert.equal(JSON.stringify(s),before);assert.deepEqual(n,applyAction(s,player,solutions[0].action));assert.equal(validateAction(n,player,solutions[0].action).ok,false);
assert.equal(solutions.length,40);const layouts=new Set();
for(let level=1;level<=40;level++){
 const row=solutions[level-1];assert.equal(row.level,level);assert.equal(s.level,level);
 const action={...row.action,rev:s.rev};assert.ok(validateAction(s,player,action).ok);
 layouts.add(JSON.stringify([s.arena.start,s.arena.defenders,s.arena.rails]));
 s=applyAction(s,player,action);assert.equal(s.last.result,'goal','level '+level);assert.ok(s.last.banks>=s.arena.need);assert.ok(s.last.frames.every(f=>f.every(Number.isFinite)));
 if(level<40){assert.equal(isGameOver(s).over,false);s=applyAction(s,player,{type:'advance',rev:s.rev});assert.equal(s.shots,3);}
}
assert.equal(layouts.size,40);assert.equal(isGameOver(s).over,true);assert.equal(s.phase,'complete');assert.equal(s.goals,40);
assert.equal(validateAction(s,player,{type:'advance',rev:s.rev}).ok,false);
const last=applyAction(setup([player]),player,{type:'mode',mode:'training',level:40});assert.equal(last.level,40);assert.equal(last.score,0);assert.equal(last.mode,'training');
const finalShot={...solutions[39].action,rev:0};assert.equal(applyAction(last,player,finalShot).phase,'complete');
let fail=setup([player]);
for(let i=0;i<3;i++){fail=applyAction(fail,player,{type:'shoot',angle:0,power:.15,tick:0,rev:fail.rev});assert.equal(fail.last.result,'miss');if(i<2)fail=applyAction(fail,player,{type:'advance',rev:fail.rev});}
assert.equal(fail.phase,'over');
let practice=applyAction(setup([player]),player,{type:'mode',mode:'training',level:1});
for(let i=0;i<4;i++){practice=applyAction(practice,player,{type:'shoot',angle:0,power:.15,tick:0,rev:practice.rev});assert.equal(practice.phase,'miss');practice=applyAction(practice,player,{type:'advance',rev:practice.rev});}
assert.equal(practice.level,1);assert.ok(practice.shots>0);
assert.equal(fs.readFileSync(new URL('../src/logic.js',import.meta.url),'utf8'),fs.readFileSync(new URL('../public/logic.js',import.meta.url),'utf8'));
console.log(JSON.stringify({passed:true,uniqueLayouts:layouts.size,levels:40,score:s.score,trainingLevel40:true}));
