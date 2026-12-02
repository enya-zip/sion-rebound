import fs from 'node:fs';import assert from 'node:assert/strict';import {setup,applyAction} from '../src/logic.js';
let s=setup(['tester']);const rows=[],solutions=[];
for(let level=1;level<=40;level++){
 let hits=0,total=0,first;
 for(const tick of [0,80,160,240])for(const power of [.65,.85,1])for(let j=-45;j<=45;j++){
 const action={type:'shoot',angle:j*.025,power,tick,rev:s.rev};const n=applyAction(s,'tester',action);total++;
 if(n.last.result==='goal'){hits++;first??={action,next:n};}
 }
 assert.ok(hits>=3,'Level '+level+' needs several distinct successful inputs, found '+hits);
 rows.push({level,hits,total,rate:hits/total});
 solutions.push({level,action:first.action,score:first.next.score,banks:first.next.last.banks});
 s=first.next;if(level<40)s=applyAction(s,'tester',{type:'advance',rev:s.rev});
}
const average=rows=>rows.reduce((n,r)=>n+r.rate,0)/rows.length,early=average(rows.slice(0,10)),late=average(rows.slice(30));
assert.ok(early<.1272893772893773*.6,'first ten must be substantially harder than the original fixed input benchmark');
assert.ok(late<early*.6,'last ten must be substantially harder than the first ten');
fs.writeFileSync(new URL('./solutions40.json',import.meta.url),JSON.stringify(solutions,null,2));
console.log(JSON.stringify({passed:true,sampledShots:rows.reduce((n,r)=>n+r.total,0),earlyRate:early,lateRate:late,all40Solvable:true,lastLevelHits:rows[39].hits}));
