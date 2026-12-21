/* GameAudio: ใช้ไฟล์เสียง OGG ของ Codex (assets/audio/*.ogg) ผ่าน Web Audio
   ถ้าไฟล์ไหนโหลด/ถอดรหัสไม่ได้ (เช่นเบราว์เซอร์เก่า) จะใช้เสียงสังเคราะห์ในโค้ดแทนเสียงนั้น */
(function(){
'use strict';
let ctx=null,master=null,on=false,inten=0,timer=0,step=0,nextT=0,noiseBuf=null,wind=null,water=null,samples={},musicG=null,rushG=null,ambSrc=null,ambG=null,rushOn=false,synthMusic=true,ambOn=false,lastT={};
const FILES={start:'start-horn',pass:'overtake',lead:'leader-change',jump:'jump',trap:'trap-hit',finish:'finish',firework:'firework',winner:'winner',crowd:'crowd-cheer',bgm:'bgm',rush:'final-rush'};
const loading={};
function loadFile(name){if(samples[name]||loading[name]||!ctx)return loading[name]||Promise.resolve();
 return loading[name]=fetch('assets/audio/'+name+'.ogg').then(r=>r.ok?r.arrayBuffer():Promise.reject()).then(b=>new Promise((ok,no)=>ctx.decodeAudioData(b,ok,no))).then(buf=>{samples[name]=buf}).catch(()=>{})}
function playBuf(buf,vol,dest,loop){const s=ctx.createBufferSource();s.buffer=buf;s.loop=!!loop;const g=ctx.createGain();g.gain.value=vol;s.connect(g);g.connect(dest||master);s.start();return {s,g}}
const BPM=112,SPB=60/BPM/2; // 8th note
const ROOTS=[57,53,48,55]; // Am F C G
const mtof=m=>440*Math.pow(2,(m-69)/12);
function noise(){if(noiseBuf)return noiseBuf;const n=ctx.sampleRate*2,b=ctx.createBuffer(1,n,ctx.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;return noiseBuf=b}
function tone(f,t,dur,type,vol,dest){const o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);o.connect(g);g.connect(dest||master);o.start(t);o.stop(t+dur+0.05)}
function burst(t,dur,freq,q,vol,type){const s=ctx.createBufferSource();s.buffer=noise();const f=ctx.createBiquadFilter();f.type=type||'bandpass';f.frequency.value=freq;f.Q.value=q;const g=ctx.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);s.connect(f);f.connect(g);g.connect(master);s.start(t);s.stop(t+dur+0.05)}
function loopNoise(freq,type){const s=ctx.createBufferSource();s.buffer=noise();s.loop=true;const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=freq;const g=ctx.createGain();g.gain.value=0;s.connect(f);f.connect(g);g.connect(master);s.start();return g}
function sched(){
 while(nextT<ctx.currentTime+0.25){
  const bar=Math.floor(step/8)%4,root=ROOTS[bar],s=step%8,t=nextT;
  if(s===0)[0,7,12].forEach(i=>tone(mtof(root+12+i),t,SPB*7,'sawtooth',0.02+0.02*inten)); // pad
  if(s%2===0)tone(mtof(root-12),t,SPB*1.6,'triangle',0.16); // bass
  if(inten>0.25){tone(mtof(root+24+[0,4,7,12,7,4,3,5][s]-(bar===0&&s>3?0:0)),t,SPB*0.9,'square',0.03*inten)} // arp
  if(inten>0.4){if(s===0||s===4)burst(t,0.12,90,1,0.5,'lowpass');if(s===2||s===6)burst(t,0.08,1800,0.8,0.12*inten)} // kick/snare
  if(inten>0.75&&s%2===1)burst(t,0.04,7000,1,0.06,'highpass'); // hat
  nextT+=SPB;step++;
 }
}
const A=window.GameAudio={
 supported(){return !!(window.AudioContext||window.webkitAudioContext)},
 start(){
  if(on||!A.supported())return;
  ctx=ctx||new (window.AudioContext||window.webkitAudioContext)();
  if(ctx.state==='suspended')ctx.resume();
  master=ctx.createGain();master.gain.value=A._m?0:0.7;master.connect(ctx.destination);
  wind=loopNoise(500,'lowpass');water=loopNoise(900,'bandpass');
  on=true;step=0;nextT=ctx.currentTime+0.1;
  synthMusic=true;rushOn=false;ambOn=false;lastT={};
  timer=setInterval(sched,60);
  Promise.all(Object.values(FILES).map(loadFile)).then(()=>{
   if(!on||!master||!samples.bgm)return;
   musicG=ctx.createGain();musicG.gain.value=0.55;musicG.connect(master);playBuf(samples.bgm,1,musicG,true);
   if(samples[FILES.rush]){rushG=ctx.createGain();rushG.gain.value=0;rushG.connect(master);playBuf(samples[FILES.rush],1,rushG,true)}
   synthMusic=false;clearInterval(timer);timer=0});
 },
 mute(m){A._m=!!m;if(master){master.gain.cancelScheduledValues(0);master.gain.value=A._m?0:0.7}if(A._vg)A._vg.gain.value=A._m?0:1.2}, // ปุ่มปิด/เปิดเสียงระหว่างแข่ง
 isOn(){return !!on&&!A._m},
 voiceUrl(key,url,prio){ // เล่นคลิปพากย์จาก URL (ถอดรหัสแล้วแคช) ลดเพลงชั่วคราว ไม่พูดซ้อนกัน
  if(!on||!ctx)return;const go=()=>{if(!on||!master||!samples[key])return;const now=performance.now();if(!prio&&now<(A._vu||0))return;const b=samples[key];A._vu=now+b.duration*1000+300;if(!A._vg||A._vctx!==ctx){A._vg=ctx.createGain();A._vg.gain.value=A._m?0:1.2;A._vg.connect(ctx.destination);A._vctx=ctx} /* พากย์ออกตรงไป ไม่ผ่านมาสเตอร์ที่ถูกลดเสียงตอนพูด */ playBuf(b,1,A._vg);A.duck(b.duration+0.3)};
  if(samples[key])return go();
  if(!loading[key])loading[key]=fetch(url).then(r=>r.ok?r.arrayBuffer():Promise.reject()).then(b=>new Promise((ok,no)=>ctx.decodeAudioData(b,ok,no))).then(buf=>{samples[key]=buf}).catch(()=>{});
  loading[key].then(go)},
 preloadVoice(items){if(!ctx)return;(items||[]).forEach(([key,url])=>{if(samples[key]||loading[key])return;loading[key]=fetch(url).then(r=>r.ok?r.arrayBuffer():Promise.reject()).then(b=>new Promise((ok,no)=>ctx.decodeAudioData(b,ok,no))).then(buf=>{samples[key]=buf}).catch(()=>{})})},
 duck(sec){if(!on||!master||A._m)return;const t=ctx.currentTime;master.gain.cancelScheduledValues(t);master.gain.setValueAtTime(master.gain.value,t);master.gain.linearRampToValueAtTime(0.2,t+0.15);master.gain.linearRampToValueAtTime(0.7,t+(sec||2.5))}, // ลดเพลงชั่วคราวตอนพากย์
 stop(){on=false;clearInterval(timer);timer=0;const m=master,mg=musicG,rg=rushG,as=ambSrc;master=null;musicG=rushG=ambSrc=ambG=null;
  if(m){const t=ctx.currentTime;m.gain.setValueAtTime(m.gain.value,t);m.gain.linearRampToValueAtTime(0,t+3);setTimeout(()=>{try{m.disconnect()}catch(e){}if(as)try{as.s.stop()}catch(e){}},3200)}},
 ambience(id){if(!on||!id)return;const n='ambience-'+id;loadFile(n).then(()=>{if(!on||!master||!samples[n]||ambSrc)return;ambG=ctx.createGain();ambG.gain.value=0.35;ambG.connect(master);ambSrc=playBuf(samples[n],1,ambG,true);ambOn=true;if(water)water.gain.value=0;if(wind)wind.gain.value=0})},
 intensity(x){inten=Math.max(0,Math.min(1,x));
  if(rushG&&musicG){const want=x>0.85;if(want!==rushOn){rushOn=want;const t=ctx.currentTime;rushG.gain.linearRampToValueAtTime(want?0.6:0,t+1.5);musicG.gain.linearRampToValueAtTime(want?0.15:0.55,t+1.5)}}},
 zone(z){if(!on||ambOn)return;const t=ctx.currentTime;
  water.gain.linearRampToValueAtTime(z==='น้ำ'?0.5:0,t+0.8);
  wind.gain.linearRampToValueAtTime(z==='น้ำ'?0.05:(z==='ภูเขา'?0.25:0.4),t+0.8)},
 preloadTraps(ids){if(!ctx)return;(ids||[]).forEach(id=>loadFile('trap-'+id))},
 trapSfx(id){if(!on)return;const n='trap-'+id,nowS=performance.now();
  if(samples[n]){if(lastT.trapfx&&nowS-lastT.trapfx<250)return;lastT.trapfx=nowS;playBuf(samples[n],0.85);return}
  loadFile(n);A.sfx('trap')},
 sfx(n){if(!on)return;const t=ctx.currentTime;
  const nowS=performance.now();if(lastT[n]&&nowS-lastT[n]<(n==='trap'?350:120))return;lastT[n]=nowS;
  if(n==='trap'){tone(700,t,0.12,'square',0.05);tone(1250,t+0.07,0.18,'square',0.05)} // เสียงร้องตกใจ
  const f=FILES[n];if(f&&samples[f]){playBuf(samples[f],n==='crowd'?0.5:0.8);return}
  if(n==='lead'||n==='crowd'||n==='winner')n=n==='winner'?'finish':'pass';
  if(n==='trap'){burst(t,0.25,300,1.5,0.35);tone(mtof(52),t,0.2,'sawtooth',0.1);return}
  if(n==='jump'){burst(t,0.7,400,1.2,0.35)}
  else if(n==='pass'){tone(mtof(76),t,0.12,'square',0.05);tone(mtof(83),t+0.08,0.15,'square',0.05)}
  else if(n==='firework'){burst(t,0.5,250,0.7,0.6,'lowpass');burst(t+0.05,0.25,3500,1,0.25,'highpass')}
  else if(n==='start'){[0,0,0].forEach((_,i)=>tone(440,t+i*0.5,0.2,'square',0.08));tone(880,t+1.5,0.5,'square',0.08)}
  else if(n==='finish'){[69,73,76,81].forEach((m,i)=>tone(mtof(m),t+i*0.12,0.5,'triangle',0.12))}}
};
})();
