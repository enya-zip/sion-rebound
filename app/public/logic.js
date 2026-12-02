export const meta={game:"SION REBOUND",minPlayers:1,maxPlayers:1};
const LEVELS=40;
const PATTERNS=[
 {start:210,d:[[210,245]],b:[]},
 {start:145,d:[[155,235],[275,335]],b:[]},
 {start:270,d:[[270,195],[150,315]],b:[[230,365,60]]},
 {start:175,d:[[210,200],[110,330]],b:[[280,285,64]]},
 {start:250,d:[[135,205],[280,255]],b:[[205,340,64]]},
 {start:120,d:[[210,245]],b:[[115,325,58],[305,365,58]]},
 {start:295,d:[[115,190],[290,320]],b:[[240,240,64]]},
 {start:185,d:[[190,195],[125,315]],b:[[290,260,58]]},
 {start:265,d:[[140,210],[270,280]],b:[[190,360,66]]},
 {start:155,d:[[190,180],[290,230],[145,325]],b:[[265,370,60]]}
];
function arena(level){
 const index=level-1,tier=Math.floor(index/10),p=PATTERNS[index%10],flip=tier%2===1;
 const xx=x=>flip?420-x:x;
 const shift=(tier-1)*7;
 const defenders=p.d.map(([x,y],j)=>({
  x:xx(x)+shift,y:y+tier*5,r:22+tier,
  amp:level<4?0:Math.min(26,7+tier*5+(j%2)*4),
  speed:.65+level*.026+j*.11,phase:level*.63+j*1.7
 }));
 const rails=p.b.map(([x,y,w])=>({x:xx(x)-shift,y:y-tier*4,w:w+tier*3,h:14}));
 if(tier>=2){
  const candidates=[[310,170],[100,385],[310,385],[110,265],[210,290]];
  for(const [cx,cy] of candidates){
   if(defenders.every(d=>Math.hypot(d.x-cx,d.y-cy)>d.r+45+d.amp)&&rails.every(b=>Math.abs(b.y-cy)>42||Math.abs(b.x-cx)>b.w/2+40)){
    defenders.push({x:cx,y:cy,r:23+tier,amp:12,speed:1.2+tier*.2,phase:level});break;
   }
  }
 }
 const half=58-index*.42+(level===40?3:0);
 return {level,start:{x:Math.max(105,Math.min(315,xx(p.start)+tier*9)),y:452},
  defenders,rails,need:level<=5?1:level<=16?2:level<=30?3:4,
  goalLeft:210-half,goalRight:210+half,
  keeperSpeed:1.25+index*.055,keeperRange:40-index*.12,keeperBase:210,keeperReach:25+index*.14-(level===40?2:0),
  previewFrames:level<=5?30:level<=16?24:level<=30?18:12
 };
}
function keeper(a,t){return a.keeperBase+Math.sin(t*a.keeperSpeed+a.level*.85)*a.keeperRange;}
export function setup(players){return {players:[...players],owner:players[0],version:2,mode:"cup",level:1,score:0,shots:3,goals:0,rev:0,phase:"ready",last:null,arena:arena(1)};}
export function validateAction(s,p,a){
 if(p!==s.owner)return {ok:false,error:"spectators cannot act"};
 if(!a||typeof a!=="object"||Array.isArray(a))return {ok:false,error:"invalid action"};
 if(a.type==="mode"&&s.rev===0&&["cup","training"].includes(a.mode)){
  if(a.level!==undefined&&(!Number.isInteger(a.level)||a.level<1||a.level>LEVELS))return {ok:false,error:"invalid training level"};
  return {ok:true};
 }
 if(a.type==="advance"&&["goal","miss"].includes(s.phase)&&a.rev===s.rev)return {ok:true};
 if(a.type!=="shoot"||s.phase!=="ready"||a.rev!==s.rev)return {ok:false,error:"shot not ready"};
 if(!Number.isFinite(a.angle)||Math.abs(a.angle)>1.15||!Number.isFinite(a.power)||a.power<.15||a.power>1||!Number.isInteger(a.tick)||a.tick<0||a.tick>7200)return {ok:false,error:"invalid shot"};
 return {ok:true};
}
function simulate(s,a){
 const map=s.arena,dt=1/120,r=9;
 let x=map.start.x,y=map.start.y,speed=360+420*a.power,vx=Math.sin(a.angle)*speed,vy=-Math.cos(a.angle)*speed;
 let banks=0,result="miss",reason="wide",lastHit=-100;
 const frames=[],events=[];
 for(let n=0;n<720;n++){
  const t=n*dt,prevX=x,prevY=y;kstep();
  function kstep(){x+=vx*dt;y+=vy*dt;vx*=.9985;vy*=.9985;}
  let impact=false;
  if(x<50+r){x=50+r;vx=Math.abs(vx)*.94;impact=true;}
  if(x>370-r){x=370-r;vx=-Math.abs(vx)*.94;impact=true;}
  if(y>510-r){y=510-r;vy=-Math.abs(vy)*.9;impact=true;}
  if(y<=74+r){
   if(x>(map.goalLeft??150)+r&&x<(map.goalRight??270)-r){
    frames.push([t,x,70,keeper(map,a.tick/120+t)]);
    if(banks>=map.need){result="goal";reason="goal";}else reason="bank";
    break;
   }else{y=74+r;vy=Math.abs(vy)*.9;impact=true;}
  }
  for(const wall of map.rails){
   const dx=x-wall.x,dy=y-wall.y,ex=wall.w/2+r,ey=wall.h/2+r;
   if(Math.abs(dx)<ex&&Math.abs(dy)<ey){
    if(ex-Math.abs(dx)<ey-Math.abs(dy)){x=wall.x+Math.sign(dx||1)*ex;vx=-vx*.94;}else{y=wall.y+Math.sign(dy||1)*ey;vy=-vy*.94;}
    impact=true;
   }
  }
  if(impact&&n-lastHit>3){banks++;lastHit=n;events.push({t,type:"bank",x,y});}
  const kx=keeper(map,a.tick/120+t);
  if(Math.abs(y-111)<16+r&&Math.abs(x-kx)<(map.keeperReach??23)+r){result="miss";reason="save";frames.push([t,x,y,kx]);events.push({t,type:"save",x,y});break;}
  for(const d of map.defenders){
   const defenderX=d.x+Math.sin((a.tick/120+t)*(d.speed||0)+(d.phase||0))*(d.amp||0);
   const dx=x-defenderX,dy=y-d.y,dist=Math.hypot(dx,dy);
   if(dist<d.r+r){
    const nx=dist?dx/dist:1,ny=dist?dy/dist:0,dot=vx*nx+vy*ny;
    x=defenderX+nx*(d.r+r+1);y=d.y+ny*(d.r+r+1);
    if(dot<0){vx=(vx-2*dot*nx)*.72;vy=(vy-2*dot*ny)*.72;events.push({t,type:"deflect",x,y});}
   }
  }
  if(n%3===0)frames.push([t,x,y,kx]);
  if(Math.hypot(vx,vy)<35||banks>9){reason="short";break;}
 }
 const points=result==="goal"?300+Math.min(banks,6)*150+(s.shots-1)*100:0;
 return {frames,events,result,reason,banks,points,angle:a.angle,power:a.power,tick:a.tick,start:map.start};
}
export function applyAction(s,p,a){
 if(!validateAction(s,p,a).ok)return s;
 if(a.type==="mode"){const level=a.level??1;return {...s,mode:a.mode,level,arena:arena(level)};}
 if(a.type==="advance"){
  const level=s.level;
  return {...s,level,shots:s.phase==="goal"||s.shots===0?3:s.shots,phase:"ready",arena:arena(level),last:null,rev:s.rev+1};
 }
 const last=simulate(s,a),hit=last.result==="goal",shots=s.shots-1;
 return {...s,score:s.score+last.points,goals:s.goals+(hit?1:0),shots,rev:s.rev+1,last,
 phase:hit?(s.mode==="training"?"goal":"complete"):(shots===0&&s.mode!=="training"?"over":"miss")};
}
export function isGameOver(s){return ["over","complete"].includes(s.phase)?{over:true,winner:s.phase==="complete"?s.owner:null,score:s.score,complete:s.phase==="complete"}:{over:false};}
export function viewFor(s,p){return {...s,yourTurn:p===s.owner&&s.phase==="ready"};}
