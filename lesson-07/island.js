'use strict';
const canvas = $('world');
const ctx = canvas.getContext('2d');
const locations = new Map([
  ['start',[0,86]], ['fee',[-98,13]], ['organize',[98,13]],
  [0,[-151,-62]], [1,[-53,-62]], [2,[53,-62]], [3,[151,-62]]
]);
const routes = Object.entries(questions).flatMap(([id,q]) =>
  q.slice(2).map((child,i)=>({from:id,to:child,label:i===0?'是':'否'})));
const quiz = [
  ['每份講義 35 元，買 6 份要付多少？',['180 元','210 元','245 元'],1,'35 × 6 = 210。'],
  ['同樣的單價下，建築面積加倍，面積乘以單價算出的工程造價會如何變化？',['維持原值','變為兩倍','變為四倍'],1,'工程造價依此條件為面積乘以單價。'],
  ['要讓同一案件的公文可以依日期排序，哪個檔名最清楚？',['掃描完成.pdf','會議最新版.pdf','20261206-示範工程-會議紀錄.pdf'],2,'固定使用年月日、案件與主旨，可以依日期排序，也方便查找。'],
  ['圖面比例是 1:100，圖上 2 公分代表現場多長？',['20 公分','2 公尺','20 公尺'],1,'2 × 100 = 200 公分，也就是 2 公尺。']
];
function practice(id){
  const [prompt,options,correct,reason]=quiz[id];
  $('exerciseTitle').textContent=title(id)+'・站內練習';
  $('prompt').textContent=prompt;
  $('feedback').textContent='';
  $('options').replaceChildren();
  options.forEach((label,index)=>{
    const button=document.createElement('button');
    button.className='action';
    button.textContent=label;
    button.onclick=()=>{$('feedback').textContent=index===correct?'答對了！'+reason:'再試一次。';};
    $('options').append(button);
  });
  $('exercise').showModal();
}
$('closePractice').onclick=()=>$('exercise').close();

let angle=.12, pitch=.72, zoom=1, spin=false, flat=false;
let width=0,height=0,scale=1,frame=0,lastTime=0;
let walker=locations.get('start').slice(), targetId='start', journey=null, hits=[];
let axisX,axisY,tiltUp,tiltDepth;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function project(x,y,z=0){
  const depth=x*axisY+y*axisX;
  return [width/2+(x*axisX-y*axisY)*scale,height*.55+(depth*tiltDepth-z*tiltUp)*scale];
}
function shape(points,color,outline=false){
  ctx.beginPath();
  points.forEach(([x,y,z],i)=>{
    const [u,v]=project(x,y,z);
    if(i===0)ctx.moveTo(u,v);else ctx.lineTo(u,v);
  });
  ctx.closePath();ctx.fillStyle=color;ctx.fill();
  if(outline){ctx.strokeStyle='rgba(31,66,55,.17)';ctx.lineWidth=.65;ctx.stroke();}
}
function shade(hex,amount){
  const v=parseInt(hex.slice(1),16);
  return 'rgb('+[v>>16,(v>>8)&255,v&255].map(c=>Math.round(c*amount)).join(',')+')';
}
// Each solid has a true footprint and height; only its camera-facing walls are painted.
function solid(ring,z,h,color,topScale=1){
  const cx=ring.reduce((s,p)=>s+p[0],0)/ring.length,cy=ring.reduce((s,p)=>s+p[1],0)/ring.length;
  const bottom=ring.map(([x,y])=>[x,y,z]);
  const top=ring.map(([x,y])=>[cx+(x-cx)*topScale,cy+(y-cy)*topScale,z+h]);
  for(let i=0;i<ring.length;i++){
    const j=(i+1)%ring.length,dx=ring[j][0]-ring[i][0],dy=ring[j][1]-ring[i][1];
    if(dy*axisY-dx*axisX>=-.0001)
      shape([bottom[i],bottom[j],top[j],top[i]],shade(color,.76+.12*(dx-dy)/(Math.hypot(dx,dy)||1)),true);
  }
  if(topScale>0)shape(top,color,true);
}
function block(x,y,z,w,d,h,color){
  solid([[x-w/2,y-d/2],[x+w/2,y-d/2],[x+w/2,y+d/2],[x-w/2,y+d/2]],z,h,color);
}
function round(x,y,z,r,h,color,n=8,cap=1){
  const ring=Array.from({length:n},(_,i)=>[x+r*Math.cos(i*2*Math.PI/n),y+r*Math.sin(i*2*Math.PI/n)]);
  solid(ring,z,h,color,cap);
}
function line(a,b,color,weight){
  const p=project(...a),q=project(...b);
  ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...q);ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke();
}
function plaque(id,x,y,fill){
  const leaf=isLesson(id),label=leaf?'第'+ordinals[id]+'堂 · '+title(id):({start:'出發',fee:'建照費率？',organize:'公文歸檔？'})[id];
  ctx.font='bold '+(width<550?12:14)+'px system-ui';const w=ctx.measureText(label).width+16,h=24;
  const u=clamp(x,w/2+2,width-w/2-2);
  let v=clamp(y,14,height-14);
  for(const shift of [0,-28,28,-56,56,-84,84]){
    const candidate=clamp(y+shift,14,height-14);
    if(!hits.some(p=>u+w/2+2>p.x&&u-w/2-2<p.x+p.w&&candidate+h/2+2>p.y&&candidate-h/2-2<p.y+p.h)){
      v=candidate;break;
    }
  }
  if(Math.abs(v-y)>12){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.lineWidth=1;ctx.strokeStyle='#657a69';ctx.stroke();}
  ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(u-w/2,v-h/2,w,h,6);ctx.fill();
  ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,u,v);
  hits.push({x:u-w/2,y:v-h/2,w,h,id});
}
function pathTo(id){
  const parent=routes.find(edge=>edge.to===id);
  return parent?[...pathTo(parent.from),id]:[id];
}
function enterNode(id){
  if(mode==='order' && isLesson(id))go(id);
  else if(mode==='decide' && id!==current()){
    history=pathTo(id);render(true);
  }else if(isLesson(id))practice(id);
}
function updateIsland(animate){
  $('mapTitle').textContent=(flat?'平面流程圖':'3D 課程島')+' · '+(mode==='order'?'依序導覽':'需求判斷');
  const id=current();
  if(animate && id!==targetId && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    const prev=pathTo(targetId),next=pathTo(id);
    let shared=0;
    while(shared<prev.length && shared<next.length && prev[shared]===next[shared])shared++;
    const nodes=mode==='order'?[id]:[...prev.slice(Math.max(0,shared-1),-1).reverse(),...next.slice(shared)];
    const points=[walker.slice(),...nodes.map(n=>locations.get(n))];
    if(points.length<2)points.push(locations.get(id));
    journey={points,start:performance.now(),duration:Math.min(2200,520*(points.length-1))};
  }else{journey=null;walker=locations.get(id).slice();}
  targetId=id;invalidate();
}
function building(id,x,y){
  round(x,y,1,28,3,'#b9cda7',8);
  if(id===0){
    block(x,y,4,32,34,7,'#344f50');block(x,y-8,11,24,8,1,'#a5dfa8');
    for(let j=0;j<3;j++)for(let i=0;i<4;i++)block(x-9+i*6,y+j*5,11,4,3,2,i===3?'#ffac64':'#e0e4cf');
  }else if(id===1){
    block(x,y,4,28,25,19,'#e6b574');block(x,y,23,32,29,3,'#f6dfac');
    for(let i=0;i<3;i++)block(x-9+i*9,y+12.5,11,5,1,8,'#558387');
    block(x+4,y-2,26,12,13,9,'#d99861');block(x+4,y-2,35,14,15,2,'#ffe2b0');
  }else if(id===2){
    block(x,y,4,31,25,23,'#759598');block(x,y,27,34,28,2,'#cbdac6');
    for(let k=0;k<3;k++){block(x,y+13,6+k*7,26,2,5,'#b0c5b9');block(x,y+14.5,8+k*7,9,2,1,'#455f58');}
  }else{
    for(let i=0;i<3;i++){
      const dx=i%2?2:-2;block(x+dx,y,4+i*5,32,24,1.5,['#ba674e','#628e84','#b49b65'][i]);
      block(x+dx,y,5.5+i*5,30,22,3,'#f5e9c8');
    }
    block(x,y,19,33,25,2,'#a66552');block(x,y,21,16,4,.8,'#e4cd96');
  }
}
function scout(x,y,t){
  const lift=journey?Math.abs(Math.sin(t*.019))*1.3:0;
  block(x-2,y,2+lift,3,4,5,'#424e48');block(x+2,y,2+lift,3,4,5,'#424e48');
  block(x,y,7+lift,9,6,8,'#26705b');block(x,y,15+lift,7,7,6,'#f0b780');
  round(x,y,21+lift,6.8,1.6,'#b97b46');round(x,y,22.6+lift,4.5,3,'#e2ae60');
}
function draw(time){
  frame=0;if(flat||document.hidden)return;
  const box=canvas.getBoundingClientRect();width=box.width;height=box.height;if(!width||!height)return;
  const dpr=Math.min(devicePixelRatio||1,2),w=Math.round(width*dpr),h=Math.round(height*dpr);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  if(spin)angle+=Math.min(time-lastTime,45)*.00025;
  lastTime=time;axisX=Math.cos(angle);axisY=Math.sin(angle);tiltDepth=Math.sin(pitch);tiltUp=Math.cos(pitch);
  scale=Math.min(width/420,height/320)*zoom;
  if(journey){
    const {start,duration,points}=journey,ratio=clamp((time-start)/duration,0,1);
    const f=ratio*(points.length-1),i=Math.min(Math.floor(f),points.length-2),p=f-i;
    walker=points[i].map((v,k)=>v+(points[i+1][k]-v)*p);
    if(ratio===1)journey=null;
  }
  const shore=[[-182,-88],[-150,-111],[112,-112],[179,-93],[193,-49],[181,71],[126,103],[31,115],[-110,104],[-182,62],[-194,0]];
  solid(shore,-17,12,'#baa582');solid(shore,-5,5,'#bad6a5');
  const edges=mode==='order'?[0,1,2].map(n=>({from:n,to:n+1})):routes;
  const floorPoint=id=>[...locations.get(id),.6];
  for(const edge of edges){
    const a=floorPoint(edge.from),b=floorPoint(edge.to);
    line(a,b,'#b4ad8a',6*scale);line(a,b,'#f7eac7',4*scale);
    const active=mode==='order'?edge.to<=current():history.includes(edge.from)&&history.includes(edge.to);
    if(active)line(a,b,'#448968',2.3*scale);
  }
  const items=[];
  function enqueue(x,y,paint){items.push({depth:x*axisY+y*axisX,paint});}
  for(const [x,y] of [[-171,33],[-155,53],[-168,-13],[158,36],[169,12],[133,63],[-98,-92],[101,-91],[6,-90],[29,80]]){
    enqueue(x,y,()=>{round(x,y,0,2,7,'#9e7654');round(x,y,5,8,15,'#719c70',7,0);round(x,y,12,6,12,'#8cb582',7,0);});
  }
  for(const [id,[x,y]] of locations){
    if(mode==='order'&&!isLesson(id))continue;
    enqueue(x,y,()=>{if(isLesson(id))building(id,x,y);else{round(x,y,0,13,2,'#e7d5a4');round(x,y,2,8,1.5,'#d4bb87');}});
  }
  enqueue(walker[0],walker[1]+18,()=>scout(walker[0],walker[1]+18,time));
  items.sort((a,b)=>a.depth-b.depth).forEach(item=>item.paint());
  hits=[];
  const tags=[...locations].filter(([id])=>mode==='decide'||isLesson(id)).sort((a,b)=>Number(a[0]===current())-Number(b[0]===current()));
  for(const [id,[x,y]] of tags){
    const [u,v]=project(x,y,isLesson(id)?45:10);
    plaque(id,u,v,id===current()?'#ae542b':isLesson(id)?'#285444':'#647751');
  }
  if(spin||journey)invalidate();
}
function invalidate(){if(!frame&&!flat)frame=requestAnimationFrame(draw);}
function setSpin(on){spin=on;$('spin').setAttribute('aria-pressed',String(on));invalidate();}
function zoomBy(factor){zoom=clamp(zoom*factor,.65,2.4);invalidate();}
$('spin').onclick=()=>setSpin(!spin);
$('larger').onclick=()=>zoomBy(1.15);$('smaller').onclick=()=>zoomBy(1/1.15);
$('homeView').onclick=()=>{angle=.12;pitch=.72;zoom=1;setSpin(false);};
$('switchView').onclick=()=>{
  flat=!flat;$('island').hidden=flat;document.querySelector('.chart').hidden=!flat;
  $('switchView').textContent=flat?'回到 3D 環繞':'查看平面流程圖';
  setSpin(false);updateIsland(false);
};
let drag=null;
canvas.onpointerdown=e=>{
  if(!e.isPrimary)return;
  setSpin(false);canvas.setPointerCapture(e.pointerId);
  drag={x:e.clientX,y:e.clientY,angle,pitch,moved:false};
};
canvas.onpointermove=e=>{
  if(!drag||!e.isPrimary)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;
  if(drag.moved){angle=drag.angle+dx*.009;pitch=clamp(drag.pitch+dy*.006,.30,1.24);invalidate();}
};
canvas.onpointerup=e=>{
  if(!drag||!e.isPrimary)return;
  if(!drag.moved){
    const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
    const hit=hits.slice().reverse().find(p=>x>=p.x&&x<=p.x+p.w&&y>=p.y&&y<=p.y+p.h);
    if(hit)enterNode(hit.id);
  }
  drag=null;
};
canvas.onlostpointercapture=canvas.onpointercancel=()=>{drag=null;};
canvas.addEventListener('wheel',e=>{e.preventDefault();zoomBy(e.deltaY<0?1.08:1/1.08);},{passive:false});
canvas.onkeydown=e=>{
  const moves={ArrowLeft:()=>angle-=.13,ArrowRight:()=>angle+=.13,ArrowUp:()=>pitch=clamp(pitch+.08,.30,1.24),ArrowDown:()=>pitch=clamp(pitch-.08,.30,1.24),'+':()=>zoomBy(1.1),'=':()=>zoomBy(1.1),'-':()=>zoomBy(1/1.1)};
  if(moves[e.key]){e.preventDefault();setSpin(false);moves[e.key]();invalidate();}
};
new ResizeObserver(invalidate).observe(canvas);
document.addEventListener('visibilitychange',invalidate);
render();
