import {setup,applyAction,validateAction} from './logic.js';
import {words} from './words.js';
const $=id=>document.getElementById(id), app=$('app'), canvas=$('pitch'),ctx=canvas.getContext('2d',{alpha:false});
const qa=new URLSearchParams(location.search).get('qa')==='1',query=qa?'?qa=1':'';
const safeGet=(k,f)=>{try{return JSON.parse(localStorage.getItem((qa?"qa:":"")+k))??f}catch{return f}},safeSet=(k,v)=>{try{localStorage.setItem((qa?"qa:":"")+k,JSON.stringify(v))}catch{}};
const opts={lang:navigator.language.startsWith('fr')?'fr':'de',music:true,sfx:true,motion:matchMedia('(prefers-reduced-motion: reduce)').matches,vibration:true,...safeGet('sion-options',{})};
const progress=safeGet('sion-progress-v2',{unlocked:1,best:{},intro:false,name:''});let selectedLevel=Math.min(40,progress.unlocked);
let best=progress.best[selectedLevel]||0,screen='cover',state=null,anim=null,aim=null,preview=null,clock=0,paused=false,pending=false,mode='cup',hasPlayed=safeGet('sion-tutorial-40',false),shownResult=-1,resultDue=0;
let trainingLevel=1;
let socket=null,room='',networkGeneration=0,player=safeGet('sion-player-v2',''),retry=0,modalReturn=null;
if(!player){player=crypto.randomUUID();safeSet('sion-player-v2',player);}
const imgs={};for(const name of ['ball','keeper','defender','stadium']){const im=new Image();im.src='./assets/'+name+'.webp';im.onload=()=>{if(name==='stadium')rebuild();};imgs[name]=im;}
const music=new Audio('./assets/music.mp3');music.loop=true;music.volume=.72;music.preload='auto';
let ac=null,buffers={},soundUnlocked=false;
const audioReady=Promise.all(['kick','bounce','goal'].map(async name=>{try{const response=await fetch('./assets/'+name+'.mp3');const data=await response.arrayBuffer();return [name,data]}catch{return [name,null]}}));
async function unlock(){
 soundUnlocked=true;
 if(opts.music)music.play().catch(()=>{});
 try{ac??=new (window.AudioContext||window.webkitAudioContext)();await ac.resume();if(!buffers.kick){for(const [name,data] of await audioReady){if(data)buffers[name]=await ac.decodeAudioData(data.slice(0));}}}catch{}
}
let lastSound=0;const activeSounds={};
function sfx(name){if(!opts.sfx||!ac||!buffers[name])return;if(name==='bounce'&&performance.now()-lastSound<65)return;lastSound=performance.now();try{activeSounds[name]?.stop()}catch{}const source=ac.createBufferSource(),gain=ac.createGain();activeSounds[name]=source;source.buffer=buffers[name];gain.gain.value=.85;source.connect(gain);gain.connect(ac.destination);source.start();}
function vibrate(ms){if(opts.vibration&&!opts.motion&&navigator.vibrate)navigator.vibrate(ms);}
function tr(k){return words[opts.lang]?.[k]||words.de[k]||k;}
function localize(){document.documentElement.lang=opts.lang;for(const el of document.querySelectorAll('[data-i]')){const key=el.dataset.i;if(key==='menutext')el.innerHTML=tr(key);else el.textContent=tr(key);}app.classList.toggle('reduced',opts.motion);$('langQuick').textContent=opts.lang==='de'?'DE / FR':'FR / DE';$('menuBest').textContent=best.toLocaleString('de-CH');updateHud();}
function setScreen(s){screen=s;app.dataset.screen=s;for(const el of document.querySelectorAll('.screen'))el.classList.toggle('visible',el.id===s);if(s==='game'){resize();}else {aim=null;preview=null;}if(s==='menu')refreshMenu();}
let introTimer=0;
$('enter').onclick=()=>{unlock();setScreen('menu');};
$('skip').onclick=()=>{clearTimeout(introTimer);setScreen('menu');};
$('langQuick').onclick=()=>{opts.lang=opts.lang==='de'?'fr':'de';saveOptions();};
function saveOptions(){safeSet('sion-options',opts);localize();if(!opts.music)music.pause();else if(soundUnlocked&&!document.hidden)music.play().catch(()=>{});}
function network(text=''){const e=$('network');e.textContent=text;e.classList.toggle('active',Boolean(text));}
function send(data){if(socket?.readyState===WebSocket.OPEN){socket.send(JSON.stringify(data));return true;}return false;}
function connect(generation){
 if(generation!==networkGeneration)return;
 const ws=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws/'+room);socket=ws;
 ws.onopen=()=>{if(generation!==networkGeneration){ws.close();return;}retry=0;ws.send(JSON.stringify({type:'join',playerId:player}));};
 ws.onmessage=event=>{
  if(generation!==networkGeneration||event.data==='__pong')return;
  let msg;try{msg=JSON.parse(event.data)}catch{return;}
  if(msg.type==='error'){pending=false;anim=null;aim=null;network(tr('error'));return;}
  if(msg.type!=='state'||!msg.view)return;
  const next=msg.view;
  if(next.owner!==player){network(tr('spectator'));return;}
  network('');
  if(next.rev===0&&(next.mode!==mode||next.level!==trainingLevel)){send({type:'action',action:{type:'mode',mode,level:trainingLevel}});return;}
  if(anim&&anim.next.rev===next.rev){anim.next=next;anim.confirmed=true;return;}
  if(!state||next.rev!==state.rev){state=next;pending=false;clock=0;shownResult=-1;updateHud();if(state.phase!=='ready'&&state.last){anim={last:state.last,elapsed:0,event:0,next:state,confirmed:true};}}
  else state=next;
  if(!hasPlayed&&screen==='game'&&!paused){hasPlayed=true;safeSet('sion-tutorial-40',true);showHelp();}
 };
 ws.onclose=()=>{if(generation!==networkGeneration)return;network(tr('reconnecting'));retry=Math.min(retry+1,6);setTimeout(()=>connect(generation),Math.min(1000*2**retry,12000));};
 ws.onerror=()=>network(tr('reconnecting'));
}
function startGame(m='cup',level=1){
 trainingLevel=level;selectedLevel=level;best=progress.best[level]||0;if(m==='cup'){progress.intro=true;safeSet('sion-progress-v2',progress)}$('skip-training').hidden=m!=='training';
 unlock();closeDialog();mode=m;networkGeneration++;socket?.close();state=null;anim=null;aim=null;preview=null;pending=false;clock=0;shownResult=-1;resultDue=0;particles.length=0;
 room='solo-v2-'+crypto.randomUUID();
 setScreen('game');updateHud();network(tr('connecting'));connect(networkGeneration);
}
$('play').onclick=()=>startGame(progress.intro?'cup':'training',selectedLevel);$('training').onclick=()=>{
 const options=Array.from({length:40},(_,i)=>'<option value="'+(i+1)+'">Level '+String(i+1).padStart(2,'0')+'</option>').join('');
 openDialog(tr('traininglabel'),'<p>'+tr('trainingcopy')+'</p><label class="settings-row">'+tr('chooselevel')+'<select id="training-level">'+options+'</select></label>',[[tr('starttraining'),()=>startGame('training',Number($('training-level').value))]]);
};
function home(){networkGeneration++;socket?.close();socket=null;state=null;anim=null;aim=null;pending=false;closeDialog();setScreen('menu');}
function updateHud(){
 const lvl=state?.level||1,score=state?.score||0,shots=state?.shots??3;
 $('arenaNumber').textContent=(mode==='training'?tr('traininglabel'):'ARENA')+' '+String(lvl).padStart(2,'0')+' / 40';$('score').textContent=score.toLocaleString('de-CH');
 $('balls').replaceChildren(...[0,1,2].map(i=>{const e=document.createElement('i');if(i>=shots)e.className='used';return e;}));$('balls').ariaLabel=shots+' '+tr('balls');
 const locations=['LA BANDE','LE DÉCALAGE','LE DUEL','LE VIRAGE','LE RICOCHET','DOUBLE IMPACT','LE PIÈGE','LE CROCHET','SOUS PRESSION','LA QUALIFICATION','LE RETOUR','LE COULOIR','LE MOUVEMENT','LA TENAILLE','LE CONTRE','LE VERROU','TRIPLE IMPACT','LE LABYRINTHE','LA PRÉCISION','LE BARRAGE','LE PRESSING','LE PASSAGE','LE MUR','LE REBOND','LE DÉFI','LA POURSUITE','LE MILLIMÈTRE','LE SPRINT','LE FACE-À-FACE','LE QUART','QUADRUPLE IMPACT','LA LUCARNE','LE CHOC','LE CHAOS','LA DEMI-FINALE','LE DERNIER SOUFFLE','LA TENSION','LE SOMMET','TOUT OU RIEN','LA FINALE'];
 $('arenaName').textContent=locations[Math.min(39,lvl-1)];const n=state?.arena.need||0;$('bankNeed').textContent=n?n+' '+tr(n===1?'banks':'bankplural'):tr('free');
 $('hint').textContent=tr('aimhint');
}
function openDialog(title,body,buttons=[],eyebrow='SION REBOUND'){
 paused=true;aim=null;preview=null;$('powerFill').style.width='0%';$('modalTitle').textContent=title;$('modalEyebrow').textContent=eyebrow;
 $('modalBody').innerHTML=body;$('modalButtons').replaceChildren();
 for(const [label,fn,secondary] of buttons){const b=document.createElement('button');b.className=secondary?'secondary':'primary';b.textContent=label;b.onclick=fn;$('modalButtons').append(b);}
 $('modal').hidden=false;$('closeModal').focus();
}
function closeDialog(){$('modal').hidden=true;paused=false;modalReturn=null;lastTime=performance.now();}
$('closeModal').onclick=()=>{if(modalReturn)modalReturn();else closeDialog();};
function showHelp(){openDialog(tr('howtitle'),'<div class="touch-demo"><div class="demo-ball"></div><div class="demo-finger"></div></div><p>'+tr('how1')+'</p><p>'+tr('how2')+'</p><p>'+tr('how3')+'</p><p style="font-size:11px;opacity:.7">'+tr('how4')+'</p>',[[tr('continue'),closeDialog]]);}
$('how').onclick=showHelp;$('help').onclick=showHelp;
function showSettings(){
 const checks=['music','sfx','motion','vibration'];let body=checks.map(k=>'<label class="settings-row">'+tr(k)+'<input type="checkbox" id="opt-'+k+'" '+(opts[k]?'checked':'')+'></label>').join('');
 body+='<label class="settings-row">'+tr('language')+'<select id="opt-lang"><option value="de">Deutsch</option><option value="fr">Français</option></select></label>';
 openDialog(tr('settings'),body,[[tr('how'),()=>startGame('training',selectedLevel),true],[tr('close'),closeDialog]]);
 for(const k of checks)$('opt-'+k).onchange=e=>{opts[k]=e.target.checked;saveOptions();};
 $('opt-lang').value=opts.lang;$('opt-lang').onchange=e=>{opts.lang=e.target.value;saveOptions();showSettings();};
}
$('settings').onclick=showSettings;
function pauseGame(){if(screen!=='game')return;openDialog(tr('paused'),'<p>'+tr('pausecopy')+'</p>',[[tr('resume'),closeDialog],[tr('again'),()=>startGame(mode,trainingLevel),true],[tr('settings'),showSettings,true],[tr('home'),home,true]],tr('cup'));}
$('pause').onclick=pauseGame;
function advance(){if(!state)return;resultDue=0;closeDialog();pending=true;send({type:'action',action:{type:'advance',rev:state.rev}});}
function showResult(){
 if(!state||state.phase==='ready'||shownResult===state.rev)return;shownResult=state.rev;const hit=state.last?.result==='goal',done=['over','complete'].includes(state.phase);
 const priorBest=progress.best[state.level]||0;if(mode==='cup'){best=Math.max(priorBest,state.score);progress.best[state.level]=best;if(hit)progress.unlocked=Math.max(progress.unlocked,Math.min(40,state.level+1));safeSet('sion-progress-v2',progress);}
 const title=state.phase==='complete'?tr('final'):done?tr('over'):hit?tr('goal'):tr(state.last?.reason==='bank'?'needbank':state.last?.reason==='save'?'save':state.last?.reason==='short'?'short':'wide');
 let body='<p class="bigscore">'+(done?state.score:'+'+(state.last?.points||0)).toLocaleString('de-CH')+'</p><p>'+tr(done?'points':hit?'goalcopy':state.last?.reason==='bank'?'bankcopy':'misscopy')+'</p>';
 if(done)body+='<div class="result-details"><span>'+tr('arenas')+'<br><strong>'+state.goals+' / 40</strong></span><span>'+tr('best')+'<br><strong>'+best+'</strong></span></div>';
 else if(hit)body+='<div class="result-details"><span>'+tr('goalpoints')+'<br><strong>300</strong></span><span>'+tr('bouncepoints')+'<br><strong>'+state.last.banks+' × 150</strong></span></div>';
 const actions=done?[[tr(hit&&state.level<40?'next':'again'),()=>startGame('cup',hit?Math.min(40,state.level+1):state.level)],[tr('again'),()=>startGame('cup',state.level),true],[tr('home'),home,true]]:[[tr(hit?'play':'retry'),hit?()=>startGame('cup',state.level):advance],[tr('home'),home,true]];
 openDialog(title,body,actions,tr(mode==='training'?'traininglabel':'cup'));modalReturn=done?home:advance;if(done&&mode==='cup'){$('modalBody').insertAdjacentHTML('beforeend','<p class="record-comparison">'+tr(state.score>priorBest?'newbest':'best')+': '+best+'</p><form id="score-form"><label for="score-name">'+tr('displayname')+'</label><input id="score-name" maxlength="20" minlength="2" autocomplete="nickname" required><button class="secondary" type="submit">'+tr('savescore')+'</button><p id="save-status" role="status"></p></form>');$('score-name').value=progress.name;$('score-form').onsubmit=saveScore;}
}
async function shareScore(){const data={title:'SION REBOUND',text:tr('sharetext').replace('{score}',state?.score||0),url:location.origin};try{if(navigator.share){await navigator.share(data);}else{await navigator.clipboard.writeText(data.text+' '+data.url);$('modalButtons').children[1].textContent=tr('shared');}}catch(e){if(e.name!=='AbortError')$('modalButtons').children[1].textContent=tr('sharefail');}}
let W=420,H=580,scale=1,ox=0,oy=0,staticScene=document.createElement('canvas');
function project(x,y){return [210+(x-210)*(.75+.25*y/540),25+y*.95];}
function unproject(px,py){const y=(py-25)/.95;return [210+(px-210)/(.75+.25*y/540),y];}
function resize(){
 const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;W=r.width;H=r.height;const dpr=Math.min(devicePixelRatio||1,2);
 canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);scale=Math.min(W/420,H/560);ox=(W-420*scale)/2;oy=(H-560*scale)/2;rebuild();
}
function polygon(c,points,fill,stroke,width=1){c.beginPath();for(let i=0;i<points.length;i++){const p=project(points[i][0],points[i][1]);i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]);}c.closePath();if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}}
function line(c,x1,y1,x2,y2,color,width=1){const a=project(x1,y1),b=project(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.stroke();}
function rebuild(){
 staticScene.width=840;staticScene.height=1120;const c=staticScene.getContext('2d');c.scale(2,2);c.fillStyle='#14271e';c.fillRect(0,0,420,560);
 if(imgs.stadium?.complete&&imgs.stadium.naturalWidth)c.drawImage(imgs.stadium,0,0,420,560);
 polygon(c,[[35,57],[385,57],[385,526],[35,526]],'#090f0dc4');
 polygon(c,[[50,74],[370,74],[370,510],[50,510]],'#205d38');
 for(let i=0;i<10;i++)polygon(c,[[50,74+i*43.6],[370,74+i*43.6],[370,117.6+i*43.6],[50,117.6+i*43.6]],i%2?'#28683e':'#225e38');
 let seed=17;for(let i=0;i<5500;i++){seed=(seed*1664525+1013904223)>>>0;const x=50+seed/4294967296*320;seed=(seed*1664525+1013904223)>>>0;const y=74+seed/4294967296*436;line(c,x,y,x+.8,y-1.3,i%2?'#a3ce6c1d':'#051d1825',.6);}
 polygon(c,[[64,90],[356,90],[356,495],[64,495]],null,'#d9e7c780',1.2);
 polygon(c,[[126,80],[294,80],[294,176],[126,176]],null,'#d9e7c77d',1.2);
 polygon(c,[[167,80],[253,80],[253,120],[167,120]],null,'#d9e7c77d',1.1);
 line(c,64,296,356,296,'#d9e7c770',1.2);
 const mid=project(210,296);c.strokeStyle='#d9e7c770';c.lineWidth=1.2;c.beginPath();c.ellipse(mid[0],mid[1],49,44,0,0,Math.PI*2);c.stroke();c.fillStyle='#d9e7c780';c.beginPath();c.arc(mid[0],mid[1],2,0,7);c.fill();
 polygon(c,[[37,69],[50,74],[50,510],[37,521]],'#b80917','#ef5260',1);
 polygon(c,[[370,74],[383,69],[383,521],[370,510]],'#bd0817','#ef5260',1);
 polygon(c,[[37,521],[50,510],[370,510],[383,521]],'#db1624','#f75362',1);
 polygon(c,[[40,59],[150,59],[150,74],[50,74]],'#bc0b17');
 polygon(c,[[270,59],[380,59],[370,74],[270,74]],'#bc0b17');
 c.save();c.translate(39,310);c.rotate(-Math.PI/2);c.font='800 10px Poppins,Arial';c.fillStyle='#fff';c.textAlign='center';c.fillText('FC SION',0,0);c.restore();
 c.save();c.translate(383,310);c.rotate(Math.PI/2);c.font='800 10px Poppins,Arial';c.fillStyle='#fff';c.textAlign='center';c.fillText('REBOUND',0,0);c.restore();
 c.font='800 12px Poppins,Arial';c.textAlign='center';c.fillStyle='#fff';c.fillText('LE VALAIS DANS LE SANG.',210,529);
}
let particles=[],hits=[],goalTime=-100,shake=0,spin=0;
function emit(x,y,color){if(opts.motion)return;for(let i=0;i<16&&particles.length<64;i++)particles.push({x,y,vx:Math.cos(i*2.4)*(.5+i%3)*70,vy:Math.sin(i*2.4)*(.5+i%4)*60,life:.7+i%3*.1,color:i%2?color:'#fff',rot:i});}
function drawSprite(name,x,y,size,rotation=0,sx=1){const p=project(x,y),f=.75+.25*y/540;ctx.save();ctx.translate(p[0],p[1]);ctx.rotate(rotation);ctx.scale(f*sx,f);ctx.fillStyle='#07150f5c';ctx.beginPath();ctx.ellipse(4,8,size*.4,size*.22,0,0,7);ctx.fill();if(imgs[name]?.naturalWidth)ctx.drawImage(imgs[name],-size/2,-size/2,size,size);else{ctx.fillStyle=name==='keeper'?'#efbf36':'#233a68';ctx.beginPath();ctx.ellipse(0,0,size*.4,size*.24,0,0,7);ctx.fill();}ctx.restore();}
function goalNet(now,a){
 const left=a.goalLeft??150,right=a.goalRight??270;
 const ripple=!opts.motion?Math.max(0,1-(now-goalTime)/1)*Math.sin((now-goalTime)*28)*4:0;
 polygon(ctx,[[left,74],[right,74],[right+10,43],[left-10,43]],'#e0ede010','#fff8',1);
 polygon(ctx,[[150,58],[left,58],[left,84],[150,84]],'#bd0817','#ff7480',1);
 polygon(ctx,[[right,58],[270,58],[270,84],[right,84]],'#bd0817','#ff7480',1);
 for(let x=left;x<=right;x+=10)line(ctx,x,74,210+(x-210)*(1+10/(right-210))+ripple,43,'#f3fff05e',.6);
 for(let y=43;y<74;y+=5)line(ctx,left-10+(y-43)*10/31,y,right+10-(y-43)*10/31,y,'#f3fff05e',.6);
 line(ctx,left,74,left,48,'#fff',3);line(ctx,right,74,right,48,'#fff',3);line(ctx,left,48,right,48,'#fff',3);
}
function drawBall(x,y,angle=0){
 const p=project(x,y),f=.75+.25*y/540;
 ctx.fillStyle='#0006';ctx.beginPath();ctx.ellipse(p[0]+3,p[1]+5,11*f,7*f,0,0,7);ctx.fill();
 ctx.save();ctx.translate(p[0],p[1]-2);ctx.rotate(angle);if(imgs.ball?.naturalWidth)ctx.drawImage(imgs.ball,-12*f,-12*f,24*f,24*f);else{ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(0,0,10*f,0,7);ctx.fill();}ctx.restore();
}
function currentKeeper(a,t){return a.keeperBase+Math.sin(t*a.keeperSpeed+a.level*.85)*a.keeperRange;}
function render(dt,now){
 ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);ctx.fillStyle='#101f19';ctx.fillRect(0,0,W,H);ctx.save();ctx.translate(ox,oy);ctx.scale(scale,scale);
 if(shake>0&&!opts.motion){ctx.translate(Math.sin(now*80)*shake,Math.cos(now*67)*shake*.6);shake=Math.max(0,shake-dt*15);}
 ctx.drawImage(staticScene,0,0,420,560);
 const a=state?.arena||setup([player]).arena;goalNet(now,a);const aimTime=(Math.floor(clock*120)%7201)/120;let x=a.start.x,y=a.start.y,kx=currentKeeper(a,aimTime),at=0;
 if(anim){const f=anim.last.frames,tt=anim.elapsed;let idx=Math.min(Math.floor(tt*40),f.length-1);while(idx>0&&f[idx][0]>tt)idx--;const f1=f[idx]||[0,x,y,kx],f2=f[Math.min(idx+1,f.length-1)]||f1;const blend=Math.max(0,Math.min(1,(tt-f1[0])/Math.max(.001,f2[0]-f1[0])));x=f1[1]+(f2[1]-f1[1])*blend;y=f1[2]+(f2[2]-f1[2])*blend;kx=f1[3]+(f2[3]-f1[3])*blend;at=tt;}
 if(!anim&&state?.phase!=='ready'&&state?.last?.frames.length){const f=state.last.frames.at(-1);x=f[1];y=f[2];kx=f[3];}
 for(const wall of a.rails){polygon(ctx,[[wall.x-wall.w/2,wall.y-wall.h/2],[wall.x+wall.w/2,wall.y-wall.h/2],[wall.x+wall.w/2,wall.y+wall.h/2],[wall.x-wall.w/2,wall.y+wall.h/2]],'#db1425','#ff7780',1.5);line(ctx,wall.x-wall.w/2+5,wall.y-3,wall.x+wall.w/2-5,wall.y-3,'#fff8',2);}
 const actorTime=anim?anim.last.tick/120+Math.min(at,anim.last.frames.at(-1)[0]):state?.phase!=='ready'&&state?.last?state.last.tick/120+state.last.frames.at(-1)[0]:aimTime;
 for(const d of a.defenders){const dx=d.x+Math.sin(actorTime*(d.speed||0)+(d.phase||0))*(d.amp||0);drawSprite('defender',dx,d.y,d.r*2.4,Math.sin(actorTime*1.5+d.x)*.035);}
 drawSprite('keeper',kx,111,(a.keeperReach??25)*2+13,Math.cos(actorTime*a.keeperSpeed)*-.06,1+Math.max(0,1-Math.abs(y-111)/120)*.08);
 if(preview&&aim){
  const frames=preview.frames;ctx.fillStyle='#faffef';
  for(let i=0;i<Math.min(frames.length,a.previewFrames??30);i+=3){const p=project(frames[i][1],frames[i][2]);ctx.globalAlpha=.85-i/55;ctx.beginPath();ctx.arc(p[0],p[1],i===0?3:2,0,7);ctx.fill();}ctx.globalAlpha=1;
  const p=project(a.start.x,a.start.y),q=project(aim.x,aim.y);ctx.strokeStyle='#ffffff60';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(q[0],q[1]);ctx.stroke();ctx.strokeStyle='#fff';ctx.beginPath();ctx.arc(q[0],q[1],7,0,7);ctx.stroke();
 }
 if(anim&&!opts.motion){const f=anim.last.frames,idx=Math.floor(at*40);for(let j=1;j<7;j++){const r=f[Math.max(0,idx-j*2)];if(!r)continue;const p=project(r[1],r[2]);ctx.fillStyle='rgba(255,255,245,'+(.16*(1-j/7))+')';ctx.beginPath();ctx.arc(p[0],p[1],8*(1-j/8),0,7);ctx.fill();}spin+=dt*12;}
 if(!anim&&state?.phase==='ready'){const p=project(x,y),pulse=opts.motion?0:Math.sin(now*3)*2;ctx.strokeStyle='#ffffff8c';ctx.lineWidth=1.3;ctx.beginPath();ctx.ellipse(p[0],p[1],21+pulse,14+pulse,0,0,7);ctx.stroke();}
 drawBall(x,y,spin);
 for(let i=hits.length-1;i>=0;i--){const h=hits[i];if(!paused)h.life-=dt;if(h.life<=0){hits.splice(i,1);continue;}const p=project(h.x,h.y);ctx.strokeStyle='rgba(255,255,255,'+(h.life*3)+')';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p[0],p[1],(1-h.life/.3)*20,0,7);ctx.stroke();}
 for(let i=particles.length-1;i>=0;i--){const p=particles[i];if(!paused){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=150*dt;p.rot+=dt*8;}if(p.life<=0){particles.splice(i,1);continue;}const q=project(p.x,p.y);ctx.save();ctx.globalAlpha=Math.min(1,p.life*3);ctx.translate(q[0],q[1]);ctx.rotate(p.rot);ctx.fillStyle=p.color;ctx.fillRect(-2,-3,4,7);ctx.restore();}
 if(state?.phase==='ready'&&!aim&&!anim&&state.rev<2&&!opts.motion){const p=project(a.start.x,a.start.y),cycle=(now%2.7)/2.7;ctx.strokeStyle='rgba(255,255,255,'+Math.max(0,1-cycle)+')';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p[0],p[1]+cycle*52,10,0,7);ctx.stroke();}
 ctx.restore();
}
function shotAction(angle,power){return {type:'shoot',angle:Math.max(-1.15,Math.min(1.15,angle)),power:Math.max(.15,Math.min(1,power)),tick:Math.floor(clock*120)%7201,rev:state.rev};}
function fire(action){
 if(!state||pending||paused||!validateAction(state,player,action).ok)return;
 if(socket?.readyState!==WebSocket.OPEN){network(tr('reconnecting'));return;}
 const next=applyAction(state,player,action);anim={last:next.last,next,elapsed:0,event:0,confirmed:false};pending=true;aim=null;preview=null;$('powerFill').style.width='0%';sfx('kick');vibrate(12);send({type:'action',action});
}
function pos(e){const r=canvas.getBoundingClientRect();return unproject((e.clientX-r.left-ox)/scale,(e.clientY-r.top-oy)/scale);}
canvas.addEventListener('pointerdown',e=>{
 if(screen!=='game'||paused||!state||state.phase!=='ready'||pending||aim)return;e.preventDefault();unlock();
 const [x,y]=pos(e),s=state.arena.start;if(Math.hypot(x-s.x,y-s.y)>65)return;
 canvas.setPointerCapture(e.pointerId);aim={id:e.pointerId,x,y,startX:x,startY:y,angle:0,power:0};preview=null;
});
canvas.addEventListener('pointermove',e=>{
 if(!aim||aim.id!==e.pointerId)return;e.preventDefault();const [x,y]=pos(e),s=state.arena.start,dx=x-aim.startX,dy=y-aim.startY;
 aim.x=s.x+dx;aim.y=s.y+dy;aim.power=Math.min(1,Math.hypot(dx,dy)/115);aim.angle=Math.atan2(-dx,Math.max(18,dy));aim.angle=Math.max(-1.15,Math.min(1.15,aim.angle));
 $('powerFill').style.width=(aim.power*100)+'%';$('powerFill').style.background=aim.power>.85?'#ed2531':'#fff';
 if(aim.power>.1)preview=applyAction(state,player,shotAction(aim.angle,aim.power)).last;else preview=null;
});
canvas.addEventListener('pointerup',e=>{if(!aim||aim.id!==e.pointerId)return;e.preventDefault();const a=aim;aim=null;preview=null;$('powerFill').style.width='0%';try{canvas.releasePointerCapture(e.pointerId)}catch{}if(a.power>.12)fire(shotAction(a.angle,a.power));});
function cancelAim(){aim=null;preview=null;$('powerFill').style.width='0%';}
canvas.addEventListener('pointercancel',cancelAim);canvas.addEventListener('lostpointercapture',cancelAim);
canvas.addEventListener('contextmenu',e=>e.preventDefault());document.addEventListener('touchmove',e=>{if($('modal').hidden)e.preventDefault();},{passive:false});
let keyboardAngle=0,keyboardPower=.8;
window.addEventListener('keydown',e=>{
 if(e.code==='Escape'){if(!$('modal').hidden)closeDialog();else pauseGame();return;}
 if(screen!=='game'||paused||!state||state.phase!=='ready'||pending)return;
 if(['KeyA','KeyD','KeyW','KeyS','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code)){e.preventDefault();unlock();}
 if(e.code==='KeyA'||e.code==='ArrowLeft')keyboardAngle=Math.max(-1.15,keyboardAngle-.04);
 if(e.code==='KeyD'||e.code==='ArrowRight')keyboardAngle=Math.min(1.15,keyboardAngle+.04);
 if(e.code==='KeyW'||e.code==='ArrowUp')keyboardPower=Math.min(1,keyboardPower+.04);
 if(e.code==='KeyS'||e.code==='ArrowDown')keyboardPower=Math.max(.15,keyboardPower-.04);
 if(e.code==='Space'&&!e.repeat){cancelAim();fire(shotAction(keyboardAngle,keyboardPower));return;}
 const s=state.arena.start;aim={id:-1,x:s.x-Math.sin(keyboardAngle)*keyboardPower*115,y:s.y+Math.cos(keyboardAngle)*keyboardPower*115,angle:keyboardAngle,power:keyboardPower};
 preview=applyAction(state,player,shotAction(keyboardAngle,keyboardPower)).last;$('powerFill').style.width=keyboardPower*100+'%';
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){music.pause();cancelAim();if(screen==='game'&&!paused)pauseGame();}else if(soundUnlocked&&opts.music)music.play().catch(()=>{});});
window.addEventListener('blur',cancelAim);window.addEventListener('resize',resize);new ResizeObserver(resize).observe($('stage'));
let lastTime=performance.now(),frameCount=0,frameSum=0,debug=new URLSearchParams(location.search).has('debug');
if(debug)$('debug').hidden=false;
function loop(time){
 const raw=(time-lastTime)/1000,dt=Math.min(raw,.04);lastTime=time;
 if(screen==='game'){
  if(!paused){clock+=dt;
   if(anim){
    const end=anim.last.frames.at(-1)?.[0]||1;
    let rate=1;if(anim.last.result==='goal'&&anim.elapsed>end-.2&&!opts.motion)rate=.45;
    anim.elapsed+=dt*rate;
    while(anim.event<anim.last.events.length&&anim.last.events[anim.event].t<=anim.elapsed){const ev=anim.last.events[anim.event++];sfx('bounce');hits.push({...ev,life:.3});shake=opts.motion?0:1.7;vibrate(6);}
    if(anim.elapsed>end+.14&&anim.confirmed){
      state=anim.next;anim=null;pending=false;updateHud();
      if(state.last.result==='goal'){goalTime=time/1000;sfx('goal');emit(210,95,'#e30613');shake=opts.motion?0:3;vibrate([20,40,20]);$('burst').firstElementChild.textContent=tr('goal');$('burst').lastElementChild.textContent='+'+state.last.points+' '+tr('points');$('burst').classList.remove('show');void $('burst').offsetWidth;$('burst').classList.add('show');resultDue=time/1000+(opts.motion?.2:1.1);}
      else resultDue=time/1000+.45;
    }else if(anim.elapsed>end+1&&!anim.confirmed)network(tr('waiting'));
   }
  }
  if(resultDue&&time/1000>=resultDue&&!paused){resultDue=0;showResult();}
  render(paused?0:dt,time/1000);
  if(debug){frameCount++;frameSum+=raw;if(frameCount%60===0){$('debug').textContent='frame '+(frameSum/frameCount*1000).toFixed(1)+' ms | '+(1000/(frameSum/frameCount*1000)).toFixed(0)+' fps | particles '+particles.length;}}
 }
 requestAnimationFrame(loop);
}
setInterval(()=>{if(socket?.readyState===WebSocket.OPEN)socket.send('__ping');},30000);
localize();setScreen('cover');rebuild();requestAnimationFrame(loop);

function refreshMenu(){best=progress.best[selectedLevel]||0;$('menuBest').textContent=best.toLocaleString('de-CH');$('arena-select').replaceChildren(...Array.from({length:40},(_,i)=>{const o=document.createElement('option');o.value=i+1;o.textContent='Arena '+String(i+1).padStart(2,'0');o.disabled=i+1>progress.unlocked;return o}));$('arena-select').value=selectedLevel;$('progress-count').textContent=progress.unlocked+' / 40';}
$('arena-select').onchange=e=>{selectedLevel=Number(e.target.value);refreshMenu()};$('skip-training').onclick=()=>startGame('cup',trainingLevel);
$('records').onclick=()=>{openDialog(tr('records'),' <p>Arena '+selectedLevel+' · '+tr('rankrule')+'</p><div id="board-list" role="status"></div>',[[tr('retry'),loadBoard,true],[tr('close'),closeDialog]]);loadBoard()};
async function loadBoard(){const box=$('board-list');box.textContent=tr('connecting');try{const r=await fetch('/api/leaderboard?level='+selectedLevel+(qa?'&qa=1':''),{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error();box.replaceChildren();if(!d.records.length)box.textContent=tr('emptyboard');d.records.forEach((r,i)=>{const row=document.createElement('div');row.className='board-row';const n=document.createElement('span'),score=document.createElement('b');n.textContent=(i+1)+'. '+r.name+' · '+new Date(r.date).toLocaleDateString(opts.lang);score.textContent=r.score;row.append(n,score);box.append(row)})}catch{box.textContent=tr('boarderror')}}
async function saveScore(e){e.preventDefault();const b=e.target.querySelector('button'),status=$('save-status');b.disabled=true;status.textContent=tr('saving');progress.name=$('score-name').value.trim();safeSet('sion-progress-v2',progress);try{const r=await fetch('/api/submit/'+room+query,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({playerId:player,name:progress.name})}),d=await r.json();if(!r.ok)throw Error();status.textContent=tr('saved');b.textContent=tr('saved')}catch{status.textContent=tr('saveerror');b.disabled=false;b.textContent=tr('retry')}}
window.sionRebound={get state(){return state},get clock(){return clock},get phase(){return{paused,pending,anim:!!anim,screen}},get progress(){return progress}};
