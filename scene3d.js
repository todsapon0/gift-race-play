/* Scene3D: ตัวแสดงผล 3 มิติ (Three.js r128)
   - อ่านตำแหน่งเป็ดจาก prog(d,t) ของเกมเท่านั้น ไม่มีผลต่อผลการแข่ง
   - ฉาก/เป็ดตอนนี้เป็นของชั่วคราว (ทรงง่าย) รอแทนที่ด้วย .glb จาก Blender
     assets/models/track.glb + track.path.json ({"points":[[x,y,z],...]} จากจุดปล่อยตัวถึงเส้นชัย)
     assets/models/duck.glb  (วัสดุชื่อ DuckBody = สีตัว, คลิปอนิเมชัน swim/climb/jump/fly)  */
(function(){
'use strict';
const T=window.THREE;if(!T){window.Scene3D={available:()=>false};return}
const L=400; // ความยาวสนาม
let themeAlways=false,mats={},curChar='duck',R,scn,cam,sun,hemi,canvas,duckG=[],trackGrp,pathPts=[],assets={duck:null,fam:{},spr:{}},famList=[],famSpr=[],famAnc=[],famRun=[],mapCache={},curTrackObj=null,trapObjs=[],snow,fw=[],tex={},inited=false;
const BIG3=1.4;let camN=0,camFrac=1,camCand=[1,0],rc=new T.Raycaster(),q={dpr:1,shadows:true,fpsAcc:0,fpsN:0},cs={mode:'intro',until:0,pos:new T.Vector3(0,170,-120),look:new T.Vector3(0,20,-200)};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),sm=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};

// ---------- เส้นทาง 3 มิติ ----------
function rawPath(u){
 const z=-u*L;
 const amp=u<0.3?16:(u<0.6?9:5),x=amp*Math.sin(u*16)*(u>0.6&&u<0.68?0.2:1);
 let y;
 if(u<0.30)y=0;
 else if(u<0.60)y=46*sm((u-0.30)/0.30);
 else if(u<0.68){const t=(u-0.60)/0.08;y=46+8*t+9*Math.sin(Math.PI*t)}
 else y=54+3*Math.sin((u-0.68)*30)-2*(u-0.68);
 return new T.Vector3(x,y,z);
}
function buildPath(){pathPts=[];for(let i=0;i<=600;i++)pathPts.push(rawPath(i/600))}
function P(u,out){u=clamp(u,0,1)*600;const i=Math.min(599,Math.floor(u)),f=u-i;return (out||new T.Vector3()).copy(pathPts[i]).lerp(pathPts[i+1],f)}

// ---------- ตัวช่วยสร้างวัตถุ ----------
function ribbon(u0,u1,w,mat,dy){
 const n=Math.max(2,Math.round((u1-u0)*600)),pos=[],uv=[],idx=[];
 for(let i=0;i<=n;i++){const u=u0+(u1-u0)*i/n,a=P(u),b=P(Math.min(1,u+0.002)),tx=b.x-a.x,tz=b.z-a.z,l=Math.hypot(tx,tz)||1,rx=-tz/l,rz=tx/l;
  pos.push(a.x-rx*w/2,a.y+(dy||0),a.z-rz*w/2,a.x+rx*w/2,a.y+(dy||0),a.z+rz*w/2);uv.push(0,i/n*12,1,i/n*12);
  if(i<n){const k=i*2;idx.push(k,k+1,k+2,k+1,k+3,k+2)}}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
 const m=new T.Mesh(g,mat);m.receiveShadow=true;return m;
}
function canvasTex(w,h,draw,rep){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;if(rep)t.repeat.set(rep[0],rep[1]);return t}
function daySky(){return canvasTex(8,256,(g,w,h)=>{const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#5CC3FF');gr.addColorStop(1,'#E4F8FF');g.fillStyle=gr;g.fillRect(0,0,w,h)})}
function skyTex(){return canvasTex(8,256,(g,w,h)=>{const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#0b1a3a');gr.addColorStop(0.55,'#46508a');gr.addColorStop(0.85,'#e58f6a');gr.addColorStop(1,'#f6c58a');g.fillStyle=gr;g.fillRect(0,0,w,h)})}
function nameSprite(name,col){const c=document.createElement('canvas');c.width=256;c.height=64;const g=c.getContext('2d');g.font='700 30px Prompt,sans-serif';g.textAlign='center';g.fillStyle='rgba(14,27,46,.85)';g.beginPath();g.roundRect?g.roundRect(8,8,240,48,24):g.rect(8,8,240,48);g.fill();g.fillStyle='#F4EFE3';g.fillText(name.slice(0,12),128,43);
 const t=new T.CanvasTexture(c),s=new T.Sprite(new T.SpriteMaterial({map:t,depthTest:false,transparent:true}));s.scale.set(9,2.25,1);s.renderOrder=10;return s}

// ---------- ฉากชั่วคราว ----------
function buildTrack(){
 trackGrp=new T.Group();scn.add(trackGrp);
 const rock=new T.MeshStandardMaterial({color:0x6b7686,roughness:0.95,flatShading:true});
 const snowM=new T.MeshStandardMaterial({color:0xdde6f0,roughness:0.8});
 tex.wave=canvasTex(128,128,(g,w,h)=>{g.fillStyle='#17598a';g.fillRect(0,0,w,h);for(let i=0;i<40;i++){g.strokeStyle='rgba(255,255,255,'+(0.15+Math.random()*0.25)+')';g.lineWidth=1+Math.random()*2;g.beginPath();const y=Math.random()*h,x=Math.random()*w;g.moveTo(x,y);g.bezierCurveTo(x+10,y-6,x+20,y+6,x+34,y);g.stroke()}},[2,10]);
 const water=new T.MeshStandardMaterial({map:tex.wave,roughness:0.15,metalness:0.2,emissive:0x0a2a44,emissiveIntensity:0.4});
 trackGrp.add(ribbon(0,0.31,30,water,-0.6));
 // ถนนภูเขา + กำแพงหิน
 tex.rock=canvasTex(128,128,(g,w,h)=>{g.fillStyle='#6f7b8c';g.fillRect(0,0,w,h);for(let i=0;i<300;i++){g.fillStyle='rgba('+(i%2?'255,255,255':'20,30,45')+','+Math.random()*0.15+')';g.fillRect(Math.random()*w,Math.random()*h,2+Math.random()*6,2+Math.random()*6)}},[3,12]);
 const road=new T.MeshStandardMaterial({map:tex.rock,roughness:0.95});
 trackGrp.add(ribbon(0.29,0.605,16,road,0));
 trackGrp.add(ribbon(0.29,0.605,22,rock,-0.8));
 // เมฆเส้นทางฟ้า
 const cloud=new T.MeshStandardMaterial({color:0xffffff,roughness:1,emissive:0x8a95b0,emissiveIntensity:0.35});
 trackGrp.add(ribbon(0.675,1.0,14,cloud,-0.3));
 for(let i=0;i<70;i++){const u=0.675+Math.random()*0.325,p=P(u),s=new T.Mesh(new T.SphereGeometry(3+Math.random()*4,12,10),cloud);s.position.set(p.x+(Math.random()-0.5)*26,p.y-2-Math.random()*4,p.z+(Math.random()-0.5)*6);trackGrp.add(s)}
 // ภูเขาหิมะสองข้าง
 for(let i=0;i<40;i++){const u=0.05+Math.random()*0.62,p=P(u),side=Math.random()<0.5?-1:1,h=40+Math.random()*80+u*60,r=22+Math.random()*26;
  const c=new T.Mesh(new T.ConeGeometry(r,h,7),rock);c.position.set(p.x+side*(34+r*0.7+Math.random()*30),p.y*0.5+h/2-8,p.z);c.castShadow=true;trackGrp.add(c);
  if(u>0.25){const cap=new T.Mesh(new T.ConeGeometry(r*0.45,h*0.3,7),snowM);cap.position.set(c.position.x,c.position.y+h*0.35,c.position.z);trackGrp.add(cap)}}
 // ต้นสน
 const pine=new T.MeshStandardMaterial({color:0x24402f,roughness:1});
 mats={water,road,rock,snowM,cloud,pine};
 for(let i=0;i<90;i++){const u=Math.random()*0.6,p=P(u),side=Math.random()<0.5?-1:1,t=new T.Mesh(new T.ConeGeometry(2.2,7,6),pine);t.position.set(p.x+side*(10+Math.random()*16),p.y+3,p.z+(Math.random()-0.5)*4);t.castShadow=true;trackGrp.add(t)}
 // เกาะลอยฟ้า
 for(let i=0;i<14;i++){const u=0.7+Math.random()*0.3,p=P(u),side=Math.random()<0.5?-1:1,g=new T.Group(),rk=new T.Mesh(new T.ConeGeometry(8+Math.random()*6,14,7),rock);rk.rotation.x=Math.PI;rk.position.y=-7;const top=new T.Mesh(new T.CylinderGeometry(9,9,1.4,12),new T.MeshStandardMaterial({color:0x4f8f4a,roughness:1}));top.position.y=0.4;g.add(rk,top);g.position.set(p.x+side*(24+Math.random()*30),p.y-8+Math.random()*16,p.z);trackGrp.add(g)}
 // ซุ้มเส้นชัยทอง
 const gold=new T.MeshStandardMaterial({color:0xf2b544,metalness:0.8,roughness:0.25,emissive:0x6a4a10,emissiveIntensity:0.5}),fp=P(0.965),arch=new T.Mesh(new T.TorusGeometry(9,0.9,12,40,Math.PI),gold);arch.position.set(fp.x,fp.y,fp.z);trackGrp.add(arch);
 const lamp=new T.PointLight(0xffd27a,1.2,80);lamp.position.set(fp.x,fp.y+10,fp.z+6);trackGrp.add(lamp);
 // หิมะ
 const N=900,g=new T.BufferGeometry(),a=new Float32Array(N*3);for(let i=0;i<N*3;i+=3){a[i]=(Math.random()-0.5)*120;a[i+1]=Math.random()*60;a[i+2]=(Math.random()-0.5)*120}
 g.setAttribute('position',new T.BufferAttribute(a,3));snow=new T.Points(g,new T.PointsMaterial({color:0xffffff,size:0.7,transparent:true,opacity:0}));scn.add(snow);
}
function mk(geo,mat,x,y,z,sx,sy,sz){const m=new T.Mesh(geo,mat);m.position.set(x,y,z);if(sx)m.scale.set(sx,sy,sz);m.castShadow=true;return m}
function placeholderOther(color,type){
 const g=new T.Group(),col=new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:0.3,roughness:0.6}),dark=new T.MeshStandardMaterial({color:0x1f2a3a,roughness:0.7}),white=new T.MeshStandardMaterial({color:0xf4efe3,roughness:0.8}),or=new T.MeshStandardMaterial({color:0xf2b544}),blk=new T.MeshBasicMaterial({color:0x0e1b2e}),S=(r)=>new T.SphereGeometry(r,18,14);
 if(type==='penguin'){g.add(mk(S(1.5),dark,0,1.9,0,1,1.25,0.9),mk(S(1.0),white,0,1.7,0.55,0.95,1.2,0.6),mk(S(0.9),dark,0,3.9,0.3),mk(new T.ConeGeometry(0.3,0.8,8),or,0,3.8,1.3),mk(new T.TorusGeometry(0.85,0.22,8,18),col,0,3.2,0.3),mk(S(0.2),blk,0.35,4.1,1.0),mk(S(0.2),blk,-0.35,4.1,1.0),mk(S(0.6),dark,1.5,2.2,0,0.25,1,0.7),mk(S(0.6),dark,-1.5,2.2,0,0.25,1,0.7));g.children[3].rotation.x=Math.PI/2}
 else if(type==='frog'){g.add(mk(S(1.6),col,0,1.3,0,1.15,0.7,1.1),mk(S(1.1),col,0,2.2,1.0,1.1,0.7,0.9),mk(S(0.5),white,0.65,3.0,1.1),mk(S(0.5),white,-0.65,3.0,1.1),mk(S(0.22),blk,0.65,3.05,1.5),mk(S(0.22),blk,-0.65,3.05,1.5),mk(S(0.5),col,1.5,0.5,-0.6,1,0.5,1.6),mk(S(0.5),col,-1.5,0.5,-0.6,1,0.5,1.6))}
 else{g.add(mk(S(1.4),col,0,1.4,0),mk(S(1.0),col,0,2.9,0.5),mk(new T.ConeGeometry(0.3,0.7,8),or,0,2.85,1.5),mk(S(0.18),blk,0.4,3.1,1.3),mk(S(0.18),blk,-0.4,3.1,1.3),mk(new T.ConeGeometry(0.15,0.8,6),col,0,4.1,0.4),mk(new T.ConeGeometry(0.15,0.8,6),col,0.35,4.0,0.4),mk(new T.ConeGeometry(0.15,0.8,6),col,-0.35,4.0,0.4));g.children[2].rotation.x=Math.PI/2}
 return g;
}
function placeholderDuck(color,type){
 if(type&&type!=='duck')return placeholderOther(color,type);
 const g=new T.Group(),m=new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:0.3,roughness:0.6});
 const body=new T.Mesh(new T.SphereGeometry(1.5,20,14),m);body.scale.set(1,0.8,1.3);body.position.y=1.2;
 const head=new T.Mesh(new T.SphereGeometry(0.85,18,12),m);head.position.set(0,2.5,1.4);
 const beak=new T.Mesh(new T.ConeGeometry(0.35,0.9,10),new T.MeshStandardMaterial({color:0xf2b544}));beak.rotation.x=Math.PI/2;beak.position.set(0,2.4,2.4);
 const eyeM=new T.MeshBasicMaterial({color:0x0e1b2e}),e1=new T.Mesh(new T.SphereGeometry(0.12,8,8),eyeM),e2=e1.clone();e1.position.set(0.4,2.7,2.05);e2.position.set(-0.4,2.7,2.05);
 const wing=new T.Mesh(new T.SphereGeometry(0.9,12,8),m);wing.scale.set(0.2,0.8,1.2);wing.position.set(1.4,1.4,0);const wing2=wing.clone();wing2.position.x=-1.4;
 const belly=new T.Mesh(new T.SphereGeometry(1.2,16,10),new T.MeshStandardMaterial({color:0xfff3d0,roughness:0.8}));belly.scale.set(0.95,0.55,1.1);belly.position.set(0,0.65,0.2);
 const tail=new T.Mesh(new T.ConeGeometry(0.7,1.4,8),m);tail.rotation.x=-Math.PI/2.4;tail.position.set(0,1.6,-1.9);
 beak.scale.set(1.5,1,0.45);
 g.add(body,head,beak,e1,e2,wing,wing2,belly,tail);g.traverse(o=>{if(o.isMesh)o.castShadow=true});g.userData.wings=[wing,wing2];return g;
}
let exTex=null;
function makeEx(){if(!exTex)exTex=canvasTex(128,96,(g,w,h)=>{g.fillStyle='#fff';g.beginPath();g.roundRect?g.roundRect(8,6,112,66,22):g.rect(8,6,112,66);g.fill();g.beginPath();g.moveTo(52,70);g.lineTo(64,92);g.lineTo(76,70);g.fill();g.fillStyle='#d8453b';g.font='800 54px Prompt,sans-serif';g.textAlign='center';g.fillText('!?',64,58)});
 exTex.wrapS=exTex.wrapT=T.ClampToEdgeWrapping;const s=new T.Sprite(new T.SpriteMaterial({map:exTex,depthTest:false,transparent:true}));s.renderOrder=11;s.visible=false;return s}
function placeholderWorm(d){
 const sp=window.__worm(d.widx||0),n=sp.segs,g=new T.Group(),S=r=>new T.SphereGeometry(r,16,12);
 const mat=new T.MeshStandardMaterial({color:sp.css,emissive:sp.css,emissiveIntensity:0.28,roughness:0.6}),dk=new T.MeshStandardMaterial({color:sp.dark,emissive:sp.dark,emissiveIntensity:0.2,roughness:0.6}),
  white=new T.MeshStandardMaterial({color:0xffffff,roughness:0.5}),blk=new T.MeshBasicMaterial({color:0x0e1b2e}),red=new T.MeshStandardMaterial({color:0xd8453b,roughness:0.6}),gold=new T.MeshStandardMaterial({color:0xf2b544,roughness:0.5}),
  pink=new T.MeshStandardMaterial({color:0xf6a8d1,roughness:0.6}),cream=new T.MeshStandardMaterial({color:0xf4efe3,roughness:0.6}),night=new T.MeshStandardMaterial({color:0x1f2a3a,roughness:0.7});
 const segs=[];
 for(let k=n-1;k>=0;k--){const r=1.1-k*0.07+(k===0?0.1:0),m=mk(S(r),(sp.pat===0&&k%2===1)?dk:mat,0,r,-k*1.2*1.05);m.scale.set(1,0.92,1);g.add(m);segs.push({m,k,y0:r});
  if(sp.pat===1&&k>0&&k%2===0){const d2=mk(S(r*0.28),white,0,r*1.7,-k*1.26);g.add(d2);segs.push({m:d2,k,y0:r*1.7,dot:true})}}
 const hr=1.2,hz=0,hy=hr;
 g.add(mk(S(0.38),white,0.45,hy+0.2,hr*0.85),mk(S(0.38),white,-0.45,hy+0.2,hr*0.85),mk(S(0.18),blk,0.47,hy+0.2,hr*0.85+0.32),mk(S(0.18),blk,-0.47,hy+0.2,hr*0.85+0.32));
 const A=sp.acc,top=hy+hr*0.85,hd=[];
 if(A===0){[-0.45,0.45].forEach(x=>{const c=mk(new T.CylinderGeometry(0.06,0.06,1.2,6),night,x,top+0.5,0);c.rotation.z=-x*0.6;const b=mk(S(0.2),gold,x*1.5,top+1.1,0);hd.push(c,b)})}
 else if(A===1){hd.push(mk(new T.CylinderGeometry(0.6,0.6,1.0,16),night,0,top+0.45,0),mk(new T.CylinderGeometry(0.95,0.95,0.12,16),night,0,top-0.02,0),mk(new T.CylinderGeometry(0.62,0.62,0.2,16),red,0,top+0.15,0))}
 else if(A===2){const t1=mk(new T.TorusGeometry(0.42,0.07,8,16),night,0.45,hy+0.2,hr*0.85+0.28),t2=t1.clone();t2.position.x=-0.45;hd.push(t1,t2)}
 else if(A===3){const c1=mk(new T.ConeGeometry(0.5,0.9,10),red,0.6,top,0.1),c2=mk(new T.ConeGeometry(0.5,0.9,10),red,-0.6,top,0.1);c1.rotation.z=-Math.PI/2;c2.rotation.z=Math.PI/2;hd.push(c1,c2,mk(S(0.22),red,0,top,0.1))}
 else if(A===4){hd.push(mk(new T.ConeGeometry(0.3,1.2,8),cream,0,top+0.5,0.3))}
 else if(A===5){[-0.5,0,0.5].forEach((z,j)=>hd.push(mk(new T.ConeGeometry(0.25,0.9+j%2*0.4,6),red,0,top+0.3,z)))}
 else if(A===6){for(let a=0;a<5;a++)hd.push(mk(S(0.28),pink,Math.cos(a*1.257)*0.5,top+0.2,Math.sin(a*1.257)*0.5));hd.push(mk(S(0.26),gold,0,top+0.2,0))}
 else{hd.push(mk(S(0.28),pink,0.95,hy-0.15,hr*0.7),mk(S(0.28),pink,-0.95,hy-0.15,hr*0.7))}
 hd.forEach(o=>g.add(o));
 g.traverse(o=>{if(o.isMesh)o.castShadow=true});g.userData.segs=segs;g.userData.accs=hd;g.userData.phase=(d.widx||0)*0.6;return g}
function makeDuck(d){
 const holder=new T.Group();let inner;
 if(assets.duck&&curChar==='duck'){inner=assets.duck.scene.clone(true);inner.traverse(o=>{if(o.isMesh&&o.material&&o.material.name==='DuckBody'){o.material=o.material.clone();o.material.color.set(d.color)}});
  if(assets.duck.animations.length){const mx=new T.AnimationMixer(inner);holder.userData.mixer=mx;holder.userData.acts={};assets.duck.animations.forEach(c=>{holder.userData.acts[c.name]=mx.clipAction(c)})}}
 else if(curChar==='family'&&famSpr.length&&assets.spr[famSpr[(d.widx||0)%famSpr.length]]){ // ใช้ภาพ 2D แบบเดียวกับการ์ด ติดป้ายหันหากล้อง
  const k=(d.widx||0)%famSpr.length,an=famAnc[k]||[0.5,0.98];
  let mp=assets.spr[famSpr[k]];if(famRun[k]){mp=mp.clone();mp.needsUpdate=true;mp.repeat.set(0.25,0.5);mp.offset.set(0,0.5);holder.userData.run=famRun[k]}
  const sm=new T.SpriteMaterial({map:mp,transparent:true,alphaTest:0.04,depthWrite:false});
  const sp=new T.Sprite(sm);sp.center.set(an[0],1-an[1]);sp.scale.set(13,13,1);inner=new T.Group();inner.add(sp);holder.userData.isSpr=true}
 else if((curChar==='family'||curChar==='worm')&&famList.length&&assets.fam[famList[(d.widx||0)%famList.length]]){
  const g=assets.fam[famList[(d.widx||0)%famList.length]];inner=g.scene.clone(true);
  inner.updateMatrixWorld(true);const bx=new T.Box3().setFromObject(inner),sz=bx.getSize(new T.Vector3()),ext=Math.max(sz.x,sz.y,sz.z)||1,sc=(curChar==='worm'?6.5:5)/ext;
  const wrap=new T.Group();inner.scale.multiplyScalar(sc);inner.position.set(-(bx.min.x+sz.x/2)*sc,-bx.min.y*sc,-(bx.min.z+sz.z/2)*sc);wrap.add(inner);inner.traverse(o=>{if(o.isMesh)o.castShadow=true});
  if(g.animations.length){const mx=new T.AnimationMixer(inner);holder.userData.mixer=mx;holder.userData.acts={};g.animations.forEach(c=>{holder.userData.acts[c.name]=mx.clipAction(c)})}
  inner=wrap}
 else inner=(curChar==='worm'||curChar==='family')?placeholderWorm(d):placeholderDuck(d.color,curChar);
 holder.add(inner);holder.userData.inner=inner;
 const sp=nameSprite(d.name,d.color);sp.position.y=holder.userData.isSpr?14:5;holder.add(sp);scn.add(holder);return holder;
}

// ---------- กล้อง ----------
const tmpA=new T.Vector3(),tmpB=new T.Vector3(),tmpC=new T.Vector3();
function camTarget(S,arr,t,leaderPos,tan,zone,ahead){
 const pack=tmpC.set(0,0,0);arr.slice(0,Math.min(4,arr.length)).forEach(o=>pack.add(P(o.p,tmpA)));pack.multiplyScalar(1/Math.min(4,arr.length));
 let pos=new T.Vector3(),look=new T.Vector3(),fov=55;
 const back=tmpB.set(-tan.x,0,-tan.z).normalize();
 if(cs.mode==='intro'){pos.set(70,150,-L*0.42);look.set(0,25,-L*0.42)}
 else if(cs.mode==='finish'){ // มุมด้านข้างตั้งฉากกับเส้นชัย: เส้นชัยเป็นเส้นตั้งกลางจอ เห็นทุกคนวิ่งผ่านเส้น
  const f=P(0.965),g=P(0.969),tx=g.x-f.x,tz=g.z-f.z,tl=Math.hypot(tx,tz)||1,sx=-tz/tl,sz=tx/tl,bx=-tx/tl,bz=-tz/tl;
  look.set(f.x,f.y+2,f.z);fov=55;
  // เลือกตำแหน่งกล้องที่ไม่ฝังในหิน/ไม่มองจากใต้พื้น: ลองด้านข้างซ้าย-ขวา แล้วค่อยหลังสูง (ทดสอบรังสีทุก 10 เฟรม)
  const cands=[[sx*52,12,sz*52],[-sx*52,12,-sz*52],[sx*34,26,sz*34],[bx*46,30,bz*46]];
  if(!cs.finCand||(camN%10)===0){let pick=3;
   if(curTrackObj){for(let i=0;i<cands.length;i++){const c=cands[i],p=new T.Vector3(look.x+c[0],look.y+c[1],look.z+c[2]),d=p.clone().sub(look),L=d.length();
     rc.set(look,d.clone().normalize());rc.far=L;const h1=rc.intersectObject(curTrackObj,true).filter(x=>x.distance>3);
     rc.set(p,new T.Vector3(0,1,0));rc.far=40;const h2=rc.intersectObject(curTrackObj,true);
     if(!h1.length&&!h2.length){pick=i;break}}}
   cs.finCand=pick}
  const c=cands[cs.finCand];pos.set(look.x+c[0],look.y+c[1],look.z+c[2])}
 else if(cs.mode==='jump'){pos.copy(leaderPos).add(new T.Vector3(46,16,8));look.copy(leaderPos).add(new T.Vector3(0,4,-14));fov=60}
 else if(cs.mode==='side'){pos.copy(pack).add(new T.Vector3(-34,10,0));look.copy(pack).add(new T.Vector3(0,2,-6))}
 else if(cs.mode==='low'){pos.copy(leaderPos).add(back.clone().multiplyScalar(24)).add(new T.Vector3(4,5,0));look.copy(leaderPos).add(new T.Vector3(0,3,0).addScaledVector(back,-18));fov=68}
 else { // กล้องนิ่งอย่างเดียว: ถอยหลังและยกสูงให้เห็นทั้งกลุ่ม ไม่สลับมุมไปมา
  const all=arr.map(o=>P(o.p,new T.Vector3())),c=new T.Vector3();all.forEach(v=>c.add(v));c.multiplyScalar(1/all.length);
  let sp=0;all.forEach(v=>{sp=Math.max(sp,v.distanceTo(leaderPos))});
  const f=c.clone().lerp(leaderPos,0.25),dist=Math.min(90,38+sp*0.6); // ศูนย์กลางไปทางกลุ่มมากกว่าผู้นำ กลุ่มจะอยู่กลางจอ ไม่ถูกดันลงขอบล่าง
  pos.copy(f).add(back.clone().multiplyScalar(dist)).add(new T.Vector3(0,dist*0.7,0));look.copy(f).add(new T.Vector3(0,1,0));
  pos.y=Math.max(pos.y,leaderPos.y+14+dist*0.55)} // กล้องต้องสูงกว่าระดับผู้นำเสมอ ไม่งั้นไปอยู่ใต้แพลตฟอร์มฟ้า เห็นแต่ด้านล่างสีดำ
 return {pos,look,fov};
}
function updateCamera(S,arr,t,dt){
 const lead=arr[0],lp=P(lead.p),ahead=P(lead.p+0.01),tan=ahead.clone().sub(lp),zone=window.__track(lead.p).zone;
 if(t>3.2&&cs.mode==='intro'){cs.mode='chase';cs.until=t+5}
 if(lead.p>0.93&&cs.mode!=='finish'){cs.mode='finish';cs.snap=true;cs.finCand=null}
 else if(cs.mode!=='finish'&&cs.mode!=='intro'){
  cs.mode='chase'
 }
 const tg=camTarget(S,arr,t,lp,tan,zone);
 if(cs.snap){cs.snap=false;cs.pos.copy(tg.pos);cs.look.copy(tg.look)} // เข้าโหมดเส้นชัยให้ตัดภาพทันที ไม่เลื่อนกล้องผ่านใต้แพลตฟอร์ม
 // กล้องทะลุกำแพงหิน: ยิงรังสีจากจุดมองไปตำแหน่งกล้อง ถ้าชนฉาก ดึงกล้องเข้าใกล้ (ตรวจทุก 4 เฟรม)
 if(curTrackObj&&!API.noOcc&&cs.mode!=='intro'){
  // ถ้ากล้องโดนหินบัง: ลองยกกล้องให้สูงขึ้นก่อน (ไม่ซูมเข้าใกล้) ถ้ายังบังอยู่ค่อยดึงเข้าแบบเบา ๆ
  const dir=tmpA.copy(tg.pos).sub(tg.look),dist=dir.length();
  if((camN++%6)===0&&dist>1){
   const cands=[[1,0],[1,0.8],[0.75,1.4]];let chosen=null,fb=1;
   for(const c of cands){const p=tmpB.copy(tg.look).addScaledVector(dir,c[0]);p.y+=dist*c[1];const d2=p.clone().sub(tg.look),L2=d2.length();
    rc.set(tg.look,d2.normalize());rc.far=L2;const h=rc.intersectObject(curTrackObj,true).filter(x=>x.distance>4); // ข้ามจุดชนใกล้ตัวที่มอง (รังสีเริ่มใต้ผิวพื้น ไม่ใช่หินบัง)
    if(!(h.length&&h[0].distance<L2-0.3)){chosen=c;break}else if(c===cands[0])fb=Math.max(0.55,(h[0].distance-1.2)/L2)}
   camCand=chosen||cands[0];camFrac=chosen?1:fb}
  const c=camCand;tg.pos.copy(tg.look).addScaledVector(dir,c[0]);tg.pos.y+=dist*c[1];
  if(camFrac<1){const dv=tg.pos.clone().sub(tg.look);tg.pos.copy(tg.look).addScaledVector(dv,camFrac)}} // (แก้บัค: เดิมคัดลอกจุดมองทับก่อนคำนวณเวกเตอร์ ทำให้กล้องไปอยู่ที่จุดมองพอดี เห็นเป็นพื้นสีเทา)
 const k=1-Math.exp(-dt*(cs.mode==='intro'?1.5:1.8));
 cs.pos.lerp(tg.pos,k);cs.look.lerp(tg.look,k);cam.position.copy(cs.pos);cam.lookAt(cs.look);
 // กันกล้องหลุดจากตัวนำ: ถ้าผู้นำออกนอกจอ/อยู่หลังกล้อง ให้กระชากกล้องไปตำแหน่งเป้าหมายทันที (กรณีเฟรมเรตต่ำหรือกระโดดข้ามเหว)
 if(cs.mode!=='intro'){cam.updateMatrixWorld();const v=lp.clone().project(cam);if(v.z>1||Math.abs(v.x)>1.05||Math.abs(v.y)>1.05){cs.pos.copy(tg.pos);cs.look.copy(tg.look);cam.position.copy(cs.pos);cam.lookAt(cs.look)}}
 if(Math.abs(cam.fov-tg.fov)>0.1){cam.fov+=(tg.fov-cam.fov)*k;cam.updateProjectionMatrix()}
}

// ---------- น้ำกระเซ็น ----------
let spl=null,splV=[],splI=0;
function initSplash(){const N=700,g=new T.BufferGeometry(),a=new Float32Array(N*3).fill(-9999);g.setAttribute('position',new T.BufferAttribute(a,3));
 spl=new T.Points(g,new T.PointsMaterial({color:0xd8f1ff,size:0.55,transparent:true,opacity:0.85,depthWrite:false}));spl.frustumCulled=false;scn.add(spl);splV=[];for(let i=0;i<N;i++)splV.push({x:0,y:0,z:0,l:0})}
function emitSplash(p){const a=spl.geometry.attributes.position.array;for(let k=0;k<2;k++){const i=splI++%splV.length;a[i*3]=p.x+(Math.random()-0.5)*1.6;a[i*3+1]=p.y+0.3;a[i*3+2]=p.z+(Math.random()-0.5)*1.6;splV[i]={x:(Math.random()-0.5)*3,y:3+Math.random()*4,z:(Math.random()-0.5)*3,l:0.7+Math.random()*0.4}}}
function updateSplash(dt){const a=spl.geometry.attributes.position.array;for(let i=0;i<splV.length;i++){const v=splV[i];if(v.l<=0){a[i*3+1]=-9999;continue}v.l-=dt;v.y-=12*dt;a[i*3]+=v.x*dt;a[i*3+1]+=v.y*dt;a[i*3+2]+=v.z*dt}spl.geometry.attributes.position.needsUpdate=true}

// ---------- พลุ ----------
function spawnFW(pos){
 const N=120,g=new T.BufferGeometry(),a=new Float32Array(N*3),v=[],col=new T.Color().setHSL(Math.random(),1,0.65);
 for(let i=0;i<N;i++){a[i*3]=pos.x;a[i*3+1]=pos.y;a[i*3+2]=pos.z;const d=new T.Vector3(Math.random()-0.5,Math.random()-0.5,Math.random()-0.5).normalize().multiplyScalar(8+Math.random()*10);v.push(d)}
 g.setAttribute('position',new T.BufferAttribute(a,3));const m=new T.PointsMaterial({color:col,size:1.4,transparent:true,opacity:1,depthWrite:false}),p=new T.Points(g,m);scn.add(p);fw.push({p,v,age:0});
 if(window.GameAudio)GameAudio.sfx('firework');
}
function updateFW(dt){
 for(let i=fw.length-1;i>=0;i--){const f=fw[i];f.age+=dt;const a=f.p.geometry.attributes.position.array;
  for(let j=0;j<f.v.length;j++){a[j*3]+=f.v[j].x*dt;a[j*3+1]+=(f.v[j].y-f.age*6)*dt;a[j*3+2]+=f.v[j].z*dt}
  f.p.geometry.attributes.position.needsUpdate=true;f.p.material.opacity=Math.max(0,1-f.age/1.8);
  if(f.age>1.8){scn.remove(f.p);f.p.geometry.dispose();f.p.material.dispose();fw.splice(i,1)}}
}

// ---------- กับดักสร้างในโค้ด + ธีมสี ----------
function extraMesh(kind){
 const g=new T.Group(),M=(c,e)=>new T.MeshStandardMaterial({color:c,roughness:0.6,emissive:c,emissiveIntensity:e||0.25}),S=(r)=>new T.SphereGeometry(r,14,10);
 if(kind==='banana'){const a=new T.Mesh(new T.TorusGeometry(1.6,0.45,8,16,Math.PI*0.9),M(0xf2d544));a.rotation.x=Math.PI/2;a.rotation.z=Math.PI*0.05;a.position.y=0.5;g.add(a);g.add(mk(S(0.35),M(0x8a5a2a),-1.5,0.5,0.4))}
 else if(kind==='spike'){g.add(mk(S(1.4),M(0x3a3f4b),0,1.6,0));for(let i=0;i<14;i++){const c=new T.Mesh(new T.ConeGeometry(0.3,1.1,6),M(0xc9d1dc));const a=Math.acos(1-2*(i+0.5)/14),b=i*2.4;c.position.set(Math.sin(a)*Math.cos(b)*1.9,1.6+Math.cos(a)*1.9,Math.sin(a)*Math.sin(b)*1.9);c.lookAt(c.position.x*2,1.6+(c.position.y-1.6)*2,c.position.z*2);c.rotateX(Math.PI/2);g.add(c)}}
 else if(kind==='spring'){for(let i=0;i<4;i++){const r=new T.Mesh(new T.TorusGeometry(1.1,0.2,6,16),M(0x9aa4b2));r.rotation.x=Math.PI/2;r.position.y=0.4+i*0.6;g.add(r)}const cap=new T.Mesh(new T.CylinderGeometry(1.4,1.4,0.3,16),M(0xd8453b));cap.position.y=3;g.add(cap)}
 else{g.add(mk(S(1.3),M(0xffffff,0.5),0,2.2,0,1,1.15,1),mk(new T.CylinderGeometry(1.3,1.5,1.6,14),M(0xffffff,0.5),0,1.1,0),mk(S(0.22),new T.MeshBasicMaterial({color:0x0e1b2e}),0.45,2.5,1.15),mk(S(0.22),new T.MeshBasicMaterial({color:0x0e1b2e}),-0.45,2.5,1.15),mk(S(0.26),new T.MeshBasicMaterial({color:0x0e1b2e}),0,1.8,1.2,1,1.3,0.6))}
 g.traverse(o=>{if(o.isMesh)o.castShadow=true});return g;
}
const DEF={water:0xffffff,road:0xffffff,rock:0x6b7686,snowM:0xdde6f0,cloud:0xffffff,pine:0x24402f};
function applyTheme(th,day){
 const c=(m,v)=>{if(m)m.color.set(v)};
 c(mats.water,th&&th.water?th.water:DEF.water);c(mats.road,th&&th.road?th.road:DEF.road);c(mats.rock,th?th.mountain:day?0xb8c7a0:DEF.rock);if(mats.rock&&mats.rock.emissive)mats.rock.emissive.set(!th&&day?0x3a4a30:0x000000);c(mats.snowM,th?th.cap:DEF.snowM);c(mats.cloud,th?th.cloud:DEF.cloud);c(mats.pine,th?th.tree:DEF.pine);
 if(mats.water)mats.water.emissive.set(th?th.water:0x0a2a44);
 hemi.color.set(th?th.hemi[0]:day?0xeaf6ff:0xbcd0ff);hemi.groundColor.set(th?th.hemi[1]:day?0x9fb88a:0x40506a);sun.color.set(th?th.sunC:day?0xfff1cf:0xffd9a8);
 hemi.intensity=day?0.95:0.55;sun.intensity=day?1.25:1.1;R.toneMappingExposure=day?1.0:0.78;
 snow.material.color.set(th&&th.particle?th.particle:'#ffffff');themeAlways=!!(th&&th.particle);
}
// ---------- API ----------
const API=window.Scene3D={
 available(){try{const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'))}catch(e){return false}},
 init(cv){
  if(inited){canvas=cv;return true}
  canvas=cv;R=new T.WebGLRenderer({canvas:cv,antialias:true,powerPreference:'high-performance'});
  R.outputEncoding=T.sRGBEncoding;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=0.78;
  R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;
  scn=new T.Scene();scn.background=skyTex();scn.fog=new T.Fog(0x8a7aa0,120,520);
  cam=new T.PerspectiveCamera(55,16/7,0.5,1200);
  hemi=new T.HemisphereLight(0xbcd0ff,0x40506a,0.55);scn.add(hemi);
  sun=new T.DirectionalLight(0xffd9a8,1.1);sun.position.set(60,120,-80);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-80,right:80,top:80,bottom:-80,near:10,far:400});scn.add(sun);scn.add(sun.target);
  buildPath();buildTrack();initSplash();
  q.dpr=Math.min(window.devicePixelRatio||1,1.5);inited=true;return true;
 },
 loadAssets(map,extras,theme,famIds,sprites){ // map = รายการจาก assets/maps/manifest.json หรือ null = สนามเดิม; โหลดเฉพาะสนามที่เลือก
  if(!T.GLTFLoader)return Promise.resolve();const ld=new T.GLTFLoader();
  const useGlb=!theme,key=map?map.id:'orig',mUrl=map?map.model:'assets/models/track.glb',pUrl=map?map.path:'assets/models/track.path.json';
  const load=u=>new Promise(res=>ld.load(u,g=>res(g),undefined,()=>res(null)));
  const p1=assets.duckTried?Promise.resolve():load('assets/models/duck.glb').then(g=>{assets.duckTried=true;assets.duck=g});
  const c=mapCache[key]||(mapCache[key]={});
  famList=famIds||[];const pf=famList.map(u=>assets.fam[u]?Promise.resolve():load(u).then(g=>{if(g)assets.fam[u]=g}));
  famSpr=(sprites&&sprites.urls)||[];famAnc=(sprites&&sprites.anchors)||[];famRun=(sprites&&sprites.runs)||[];
  const tl=new T.TextureLoader();famSpr.forEach(u=>{if(!assets.spr[u])pf.push(new Promise(res=>tl.load(u,t=>{t.encoding=T.sRGBEncoding;assets.spr[u]=t;res()},undefined,()=>res())))});
  const p2=(c.path||!useGlb)?Promise.resolve():fetch(pUrl).then(r=>r.ok?r.json():null).then(j=>{if(j&&j.points&&j.points.length>10)c.path=j.points}).catch(()=>{});
  const p3=(c.glb||!useGlb)?Promise.resolve():load(mUrl).then(g=>{if(g)c.glb=g});
  const traps=(map&&map.traps||[]).map(t=>c['t_'+t.id]?Promise.resolve():load(t.model).then(g=>{if(g)c['t_'+t.id]=g}));
  return Promise.all([p1,p2,p3].concat(traps,pf)).then(()=>{
   // เก็บของเดิมออกก่อน
   if(curTrackObj){scn.remove(curTrackObj);curTrackObj=null}
   trapObjs.forEach(o=>scn.remove(o.obj));trapObjs=[];
   if(useGlb&&c.glb&&c.path){ // ใช้ฉากจริง (ต้องมีไฟล์ path คู่กัน ไม่งั้นเป็ดจะวิ่งผิดเส้น)
    const pts=c.path.map(a=>new T.Vector3(a[0],a[1],a[2]));pathPts=[];
    for(let i=0;i<=600;i++){const f=i/600*(pts.length-1),k=Math.min(pts.length-2,Math.floor(f));pathPts.push(pts[k].clone().lerp(pts[k+1],f-k))}
    scn.remove(trackGrp);c.glb.scene.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true}});scn.add(c.glb.scene);curTrackObj=c.glb.scene;if(!map)c.glb.scene.traverse(o=>{if(o.isMesh&&o.material){(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{if(m.emissive&&m.map){m.emissiveMap=m.map;m.emissive.set(0x8a8a8a);m.needsUpdate=true}})}});
   }else{ // ไม่มีโมเดล → ใช้ฉากชั่วคราว
    if(map)console.warn('โหลดสนาม '+key+' ไม่ได้ ใช้ฉากชั่วคราวแทน');
    buildPath();scn.add(trackGrp);
   }
   // ท้องฟ้า/หมอกตามสนาม
   applyTheme(theme||null,!theme&&!map);const sk=theme||map;
   if(sk&&sk.skyTop&&sk.skyBottom){scn.background=canvasTex(8,256,(g,w,h)=>{const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,sk.skyTop);gr.addColorStop(1,sk.skyBottom);g.fillStyle=gr;g.fillRect(0,0,w,h)});scn.fog.color.set(sk.skyBottom)}
   else{scn.background=daySky();scn.fog.color.set(0xcfeeff)}
   // กับดัก (ภาพเท่านั้น ไม่กระทบอันดับ)
   (map&&map.traps||[]).concat(extras||[]).forEach(t=>{const g=t.kind?{scene:extraMesh(t.kind)}:c['t_'+t.id];if(!g)return;
    const obj=new T.Group(),inner=g.scene.clone?(t.kind?g.scene:g.scene.clone(true)):g.scene;obj.add(inner);
    if(!t.kind){const box=new T.Box3().setFromObject(inner),sz=box.getSize(new T.Vector3()),ext=Math.max(sz.x,sz.z);
    if(ext>0&&(ext<3||ext>12)){inner.scale.multiplyScalar(6/ext)}}
    const pos=P(t.u),nx=P(t.u+0.004),tan=nx.clone().sub(pos),ll=Math.hypot(tan.x,tan.z)||1;
    obj.position.set(pos.x+(-tan.z/ll)*(t.laneOffset||0),pos.y,pos.z+(tan.x/ll)*(t.laneOffset||0));obj.rotation.y=Math.atan2(tan.x,tan.z);
    inner.traverse(o=>{if(o.isMesh)o.castShadow=true});
    {const D=window.__FXD,e=D&&D.spec[t.id],ic=D&&D.icon[t.id];if(e){const tx=canvasTex(256,160,(g,w,h)=>{if(ic)g.drawImage(ic,64,34,128,126);g.font='700 34px Prompt,sans-serif';g.textAlign='center';g.lineWidth=7;g.strokeStyle='rgba(14,27,46,.9)';g.strokeText(e.name,128,30);g.fillStyle='#fff';g.fillText(e.name,128,30)});tx.wrapS=tx.wrapT=T.ClampToEdgeWrapping;tx.encoding=T.sRGBEncoding;
     const sp=new T.Sprite(new T.SpriteMaterial({map:tx,transparent:true,depthWrite:false}));sp.scale.set(9,5.6,1);sp.position.set(0,(t.kind?7:10)+4,0);obj.add(sp)}}
    scn.add(obj);trapObjs.push({obj,inner,t,base:inner.scale.x,y0:obj.position.y})});
  }); },

 start(S){
  curChar=S.char||'duck';
  duckG.forEach(g=>scn.remove(g));duckG=S.ducks.map(makeDuck);
  cs.mode='intro';cs.until=0;cs.finCand=null;cs.snap=false;cs.forced=false;cs.pos.set(0,170,-120);cs.look.set(0,20,-200);fw.forEach(f=>scn.remove(f.p));fw=[];API.fwDone=false;
  API.resize();
 },
 stop(){duckG.forEach(g=>scn.remove(g));duckG=[]},
 event(type){if(type==='pass'&&cs.mode!=='finish'&&cs.mode!=='intro'){cs.forced=true;cs.forcedUntil=API.now+3}},
 timeScale(S,arr){const p=arr&&arr[0]?arr[0].p:0;return p>0.93&&!arr[0].done?0.45:1}, // สโลว์โมชันช่วงเข้าเส้นชัย (ภาพล้วน ผลไม่เปลี่ยน)
 resize(){if(!R)return;const w=canvas.clientWidth||1000,h=canvas.clientHeight||440;R.setPixelRatio(q.dpr);R.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()},
 frame(S,arr,dt,t){
  API.now=t;
  // ปรับคุณภาพอัตโนมัติ
  q.fpsAcc+=dt;q.fpsN++;if(q.fpsN>=60){const avg=q.fpsAcc/q.fpsN;q.fpsAcc=0;q.fpsN=0;
   if(avg>1/28&&q.dpr>0.6){q.dpr=Math.max(0.6,q.dpr-0.2);if(q.dpr<0.9&&q.shadows){q.shadows=false;sun.castShadow=false}API.resize()}
   else if(avg<1/55&&q.dpr<Math.min(window.devicePixelRatio||1,1.5)){q.dpr+=0.1;API.resize()}}
  const n=S.ducks.length;
  arr.forEach(o=>{
   const g=duckG[o.d.id];if(!g)return;const pos=P(o.p),nx=P(o.p+0.004),tan=nx.clone().sub(pos);
   const lane=(o.d.lane-(n-1)/2)*Math.min(2.2,24/n),lx=-tan.z,lz=tan.x,ll=Math.hypot(lx,lz)||1;
   const zone=window.__track(o.p).zone,bob=Math.sin(t*6+o.d.lane)*0.15;
   g.position.set(pos.x+lx/ll*lane,pos.y+(zone==='น้ำ'?-0.5+bob:0.2+bob*0.5),pos.z+lz/ll*lane);
   g.rotation.y=Math.atan2(tan.x,tan.z);
   const sg=g.userData.inner.userData.segs;if(sg){const ph=t*7+g.userData.inner.userData.phase;sg.forEach(o=>{const w=Math.sin(ph-o.k*0.9),l=Math.max(0,w);o.m.position.y=o.y0+(o.k>0?l*0.9:0);if(!o.dot)o.m.position.z=-o.k*1.26+w*0.18})}
   g.rotation.z=0;const rx=window.__react&&window.__react(o.d,t);if(rx){g.position.y+=rx.hop*1.6;g.rotation.y+=rx.spin;g.rotation.z=rx.wob;g.scale.setScalar(rx.sc*BIG3)}else g.scale.setScalar(BIG3);
   if(g.userData.isSpr){const sp=g.userData.inner.children[0],dc=g.position.distanceTo(cam.position),f=Math.max(0.15,Math.min(1,(dc-6)/22));const rn=g.userData.run;if(rn){const fr=Math.floor(t*rn[1]+o.d.lane*3)%rn[0];sp.material.map.offset.set((fr%4)*0.25,0.5-Math.floor(fr/4)*0.5);sp.scale.set(13*f,13*f,1)}else{const ph=t*9+o.d.lane*1.7,sn=Math.sin(ph),sq=1-Math.abs(sn)*0.07;sp.scale.set(13*f/sq*0.97,13*f*sq,1);sp.material.rotation=sn*0.09;sp.position.y=Math.abs(sn)*(zone==='น้ำ'?0.5:1.2)}sp.material.opacity=Math.max(0,Math.min(1,(dc-4)/8))} // ตัวที่ผ่านใกล้กล้องจะหดและจาง ไม่บังจอ
   {let ex=g.userData.ex;if(rx){if(!ex){ex=g.userData.ex=makeEx();g.add(ex)}ex.visible=true;const pop=Math.min(1,rx.k*7);ex.scale.set(4*pop,3*pop,1);ex.position.set(0,8+rx.hop*1.6,0)}else if(ex)ex.visible=false}
   {const D=window.__FXD;let fs=g.userData.fxs;
    if(rx&&rx.fx&&D&&D.img[rx.fx]){const e=D.spec[rx.fx],im=D.img[rx.fx],f=Math.min(e.frames-1,Math.floor(rx.k*e.frames));
     if(!fs){const cv=document.createElement('canvas');cv.width=cv.height=256;const tx=new T.CanvasTexture(cv);tx.encoding=T.sRGBEncoding;fs=g.userData.fxs=new T.Sprite(new T.SpriteMaterial({map:tx,transparent:true,depthTest:false,depthWrite:false}));fs.renderOrder=20;fs.userData.cv=cv;fs.userData.tx=tx;fs.userData.f=-1;g.add(fs)}
     if(fs.userData.f!==f||fs.userData.id!==rx.fx){const cx=fs.userData.cv.getContext('2d');cx.clearRect(0,0,256,256);cx.drawImage(im,(f%e.columns)*e.frameWidth,Math.floor(f/e.columns)*e.frameHeight,e.frameWidth,e.frameHeight,0,0,256,256);fs.userData.tx.needsUpdate=true;fs.userData.f=f;fs.userData.id=rx.fx}
     fs.material.opacity=rx.k>0.85?Math.max(0,(1-rx.k)/0.15):1;fs.visible=true;fs.scale.set(10,10,1);fs.position.set(0,5.5+rx.hop*0.5,0)}
    else if(fs)fs.visible=false}
   if(zone==='น้ำ'&&o.d.lane<12&&Math.random()<0.5)emitSplash(g.position);
   const w=g.userData.inner.userData.wings;if(w){const f=(zone==='ฟ้า'||zone==='กระโดด')?Math.sin(t*20+o.d.lane)*0.9:0;w[0].rotation.z=f;w[1].rotation.z=-f}
   const mx=g.userData.mixer;if(mx){const nm=zone==='น้ำ'?'swim':zone==='ภูเขา'?'climb':zone==='กระโดด'?'jump':'fly',a=g.userData.acts[nm];if(a&&g.userData.cur!==nm){Object.values(g.userData.acts).forEach(x=>x.stop());a.reset().play();g.userData.cur=nm}mx.update(dt)}
  });
  // กับดัก: เคลื่อนไหวตาม manifest
  trapObjs.forEach(o=>{const a=o.t.animation,k=o.inner;
   if(a==='spin')k.rotation.y+=dt*2.2;else if(a==='roll')k.rotation.x+=dt*2.5;
   else if(a==='pulse')k.scale.setScalar(o.base*(1+0.12*Math.sin(t*5)));
   else if(a==='swing')k.rotation.z=Math.sin(t*2.5)*0.5;
   else if(a==='bounce')o.obj.position.y=o.y0+Math.abs(Math.sin(t*3))*0.8});
  // น้ำไหล
  if(tex.wave)tex.wave.offset.y-=dt*0.25;
  // หิมะเมื่อผู้นำอยู่ช่วงภูเขา
  const lz=window.__track(arr[0].p).zone,lp=P(arr[0].p);
  if(snow){snow.position.set(lp.x,lp.y,lp.z);const a=snow.geometry.attributes.position.array;for(let i=0;i<a.length;i+=3){a[i+1]-=dt*7;if(a[i+1]<-5)a[i+1]=55}snow.geometry.attributes.position.needsUpdate=true;
   snow.material.opacity+=(((themeAlways||lz==='ภูเขา'||lz==='กระโดด')?0.9:0)-snow.material.opacity)*Math.min(1,dt*2)}
  // พลุเมื่อมีคนเข้าเส้นชัย
  const fin=arr.some(o=>o.done);if(fin&&!API.fwDone){API.fwDone=true;API.fwNext=t}
  if(API.fwDone&&t>=API.fwNext){API.fwNext=t+0.5+Math.random()*0.7;const f=P(0.965);spawnFW(new T.Vector3(f.x+(Math.random()-0.5)*40,f.y+20+Math.random()*20,f.z-10-Math.random()*20))}
  updateSplash(dt);updateFW(dt);updateCamera(S,arr,t,dt);
  sun.position.set(lp.x+60,lp.y+120,lp.z-80);sun.target.position.copy(lp);
  R.render(scn,cam);
 }
};
})();
