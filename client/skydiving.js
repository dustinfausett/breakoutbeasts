import {IMAGES,atlasDraw} from './assets.js';
import {AIR_CAGE_HALF_WIDTH,drawAirCage} from './airborne-art.js';
import {DIVE_CRATE_HALF_WIDTH,divePawOffset,pairedDiveLinks} from './shared/dive-grips.js';

const species=['redpanda','monkey','giraffe','elephant','zebra','penguin','beaver','meerkat','tortoise','flamingo'];
const limbCoats={
  redpanda:['#713a2e','#b4613c'],monkey:['#895433','#e7ad78'],giraffe:['#d49b4a','#fff0b7'],
  elephant:['#71869b','#a8bcce'],zebra:['#eee9db','#262937'],penguin:['#263444','#dfa646'],
  beaver:['#764733','#d9915b'],meerkat:['#ca985b','#f1cf92'],tortoise:['#628459','#9ab175'],flamingo:['#dc7f9d','#ffbecd'],
};
let visual=null;
let pads,dirty,held,sendAction;

export function mountDive(send){
  sendAction=send;
  const root=document.querySelector('#dive-controls');
  for(let i=0;i<4;i++){
    const control=document.createElement('div');
    control.className='limb-control';
    if(i<2){
      const grab=document.createElement('button');
      grab.type='button';grab.className='dive-grab';grab.textContent='Grab';grab.dataset.hand=i;
      grab.setAttribute('aria-label','Grab with '+(i?'right':'left')+' front leg');
      grab.onclick=()=>send({t:'dive',op:'grab',hand:i});
      control.append(grab);
    }
    const pad=document.createElement('button');
    pad.type='button';pad.className='limb-pad';pad.setAttribute('aria-label',['Left front leg','Right front leg','Left hind leg','Right hind leg'][i]);
    const move=e=>{
      const r=pad.getBoundingClientRect();
      setPad(i,Math.max(-1,Math.min(1,2*(e.clientX-r.left)/r.width-1)),Math.max(-1,Math.min(1,2*(e.clientY-r.top)/r.height-1)));
    };
    pad.onpointerdown=e=>{e.preventDefault();pad.setPointerCapture(e.pointerId);move(e);};
    pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))move(e);};
    pad.onkeydown=e=>{
      const offset={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,-.1],ArrowDown:[0,.1]}[e.key];
      if(!offset)return;
      e.preventDefault();e.stopPropagation();
      setPad(i,...pads[i].map((v,j)=>Math.max(-1,Math.min(1,v+offset[j]))));
    };
    pad.append(document.createElement('i'));control.append(pad);root.append(control);
  }
  const tether=document.querySelector('#dive-tether');
  tether.onpointerdown=e=>{e.preventDefault();tether.setPointerCapture(e.pointerId);held=true;};
  for(const event of ['pointerup','pointercancel','lostpointercapture'])tether.addEventListener(event,()=>{held=false;});
  document.querySelector('#dive-deploy').onclick=()=>send({t:'dive',op:'deploy'});
  resetDive();
}

function setPad(i,x,y){
  pads[i]=[x,y];dirty.add(i);
  const pad=document.querySelectorAll('.limb-pad')[i];
  pad.style.setProperty('--limb-x',String(50+x*34)+'%');
  pad.style.setProperty('--limb-y',String(50+y*34)+'%');
}
export function resetDive(){
  visual=null;
  pads=Array.from({length:4},()=>[0,0]);dirty=new Set();held=false;
  document.querySelectorAll('.limb-pad').forEach((pad,i)=>setPad(i,0,0));dirty.clear();
}
export function diveInput(paused){
  if(paused){held=false;return false;}
  if(dirty.size){
    const changes=[...dirty].map(index=>({index,x:pads[index][0],y:pads[index][1]}));
    sendAction({t:'dive',op:'pads',changes});dirty.clear();
  }
  return held;
}

function block(ctx,x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),w,h);}
function animal(ctx,p,x,y,angle,grips){
  const [coat,trim]=limbCoats[p.animal]||limbCoats.monkey;
  x=Math.round(x);y=Math.round(y);
  ctx.save();ctx.translate(x,y);
  ctx.rotate(angle);
  for(const [i,[mx,my]] of p.pads.entries()){
    const side=i%2?1:-1,front=i<2;
    const shoulderX=side*5,shoulderY=front?-6:6;
    let length=p.animal==='flamingo'?15:p.animal==='tortoise'||p.animal==='penguin'?9:13;
    let direction=Math.atan2((front?-4:6)+my*8,side*9+mx*7);
    const grip=grips?.[i];
    if(grip){
      const dx=grip.x-x,dy=grip.y-y,cos=Math.cos(angle),sin=Math.sin(angle);
      const reachX=dx*cos+dy*sin-shoulderX,reachY=-dx*sin+dy*cos-shoulderY;
      length=Math.hypot(reachX,reachY);
      direction=Math.atan2(reachY,reachX);
    }
    const breadth=p.animal==='elephant'?4:3;
    ctx.save();ctx.translate(shoulderX,shoulderY);
    ctx.rotate(direction);
    block(ctx,0,-breadth,length,breadth*2,'#252536');
    if(length>1)block(ctx,0,1-breadth,length-1,breadth*2-2,coat);
    if(length>4)block(ctx,length-4,1-breadth,3,breadth*2-2,trim);
    if(length>9&&(p.animal==='zebra'||p.animal==='giraffe'))block(ctx,5,1-breadth,2,breadth*2-2,trim);
    ctx.restore();
  }
  atlasDraw(ctx,IMAGES['skydive-bodies'],species.indexOf(p.animal),5,2,-19,-20,38,38);
  ctx.restore();
}

function groundView(ctx,image,w,h){
  const cover=Math.max(w/image.width,h/image.height);
  const sw=w/cover,sh=h/cover;
  ctx.drawImage(image,(image.width-sw)/2,(image.height-sh)/2,sw,sh,0,0,w,h);
  ctx.fillStyle='rgba(255,255,255,.5)';
  ctx.fillRect(0,0,w,h);
}

let cloudSprite;
function drawCloud(ctx,elapsed,width,scale,originY){
  const sinceFirstCloud=elapsed-9;
  if(sinceFirstCloud<0)return;
  const pass=Math.floor(sinceFirstCloud/17);
  const fraction=(sinceFirstCloud%17)/5;
  if(fraction>=1)return;
  if(!cloudSprite){
    cloudSprite=document.createElement('canvas');
    cloudSprite.width=64;cloudSprite.height=28;
    const art=cloudSprite.getContext('2d');
    const puff=(x,y,rx,ry,color)=>{
      art.fillStyle=color;art.beginPath();art.ellipse(x,y,rx,ry,0,0,2*Math.PI);art.fill();
    };
    puff(32,19,30,8,'#cbdce8');
    puff(16,16,13,8,'#e7f1f6');
    puff(46,16,16,8,'#e7f1f6');
    puff(31,12,17,11,'#f7fbff');
    puff(14,14,10,6,'#f7fbff');
    puff(48,13,11,6,'#f7fbff');
    puff(29,9,12,6,'#fff');
  }
  const size=scale*10;
  const travel=pass%2?1-fraction:fraction;
  const x=(width+size)*travel-size;
  const y=originY+scale*([12,7,10,4][pass%4]-2);
  ctx.globalAlpha=.94;
  ctx.drawImage(cloudSprite,x,y,size,size*28/64);
  ctx.globalAlpha=1;
}

function canopy(ctx,x,y){
  block(ctx,x-14,y-17,28,5,'#d36a38');
  block(ctx,x-10,y-22,20,6,'#f7a54e');
  block(ctx,x-5,y-24,10,4,'#ffd384');
  line(ctx,x-13,y-13,x,y,'#f5ddb0');line(ctx,x+13,y-13,x,y,'#f5ddb0');
}
function line(ctx,x,y,x2,y2,color){
  ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();
}

export function drawDive(canvas,dive,guide,reducedMotion=false){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(w&&h){
    const scale=Math.min(384/w,384/h);
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  }
  const ctx=canvas.getContext('2d'),width=canvas.width,height=canvas.height;
  ctx.imageSmoothingEnabled=false;
  if(!IMAGES['skydive-ground']||!IMAGES['skydive-landing']||!IMAGES['skydive-bodies']||!IMAGES['skydive-side']){
    block(ctx,0,0,width,height,'#315766');
    return;
  }
  const now=performance.now(),elapsed=dive.limit-dive.remaining,fall=dive.cut?.elapsed??0;
  if(!visual||visual.cutting!==!!dive.cut||elapsed+1<visual.elapsed){
    visual={time:now,elapsed,fall,cutting:!!dive.cut,angles:new Map()};
  }
  const frameTime=Math.max(0,now-visual.time);
  const blend=1-Math.exp(-frameTime/90);
  visual.elapsed+=(elapsed-visual.elapsed)*blend;
  visual.fall+=(fall-visual.fall)*blend;
  visual.time=now;
  if(dive.cut){
    // Preserve the painted landing line at 83% of the cutscene even on narrow screens.
    const image=IMAGES['skydive-landing'];
    const cropWidth=Math.min(image.width,image.height*width/height);
    ctx.drawImage(image,(image.width-cropWidth)/2,0,cropWidth,image.height,0,0,width,height);
    const ground=height*.83;
    const landingCages=dive.outcome==='landed'?dive.crates:[];
    const bodies=dive.crew.length+landingCages.length;
    const sprite=Math.min(38,Math.floor(width/(bodies+1)));
    for(let i=0;i<dive.crew.length;i++){
      const p=dive.crew[i],x=width*(i+1)/(bodies+1);
      const chute=dive.outcome==='landed'||dive.cut.survivor===p.id;
      const t=visual.fall/(chute?3.5:1.3);
      const y=14+(ground-14)*Math.min(1,t*(chute?1:t));
      if(chute&&t<1)canopy(ctx,x,y-sprite*.65);
      atlasDraw(ctx,IMAGES['skydive-side'],species.indexOf(p.animal),5,2,Math.round(x-sprite/2),Math.round(y-sprite),sprite,sprite);
    }
    const cageScale=Math.min(1,sprite/(2*AIR_CAGE_HALF_WIDTH));
    const landingProgress=Math.min(1,visual.fall/3.5);
    for(const [i,cage] of landingCages.entries()){
      const x=width*(dive.crew.length+i+1)/(bodies+1);
      const y=14+(ground-14)*landingProgress-10*cageScale;
      drawAirCage(ctx,{...cage,chute:cage.chute&&landingProgress<1},x,y,cageScale);
    }
    return;
  }
  groundView(ctx,IMAGES['skydive-ground'],width,height);
  const scale=Math.min(width/24,height/16),ox=(width-scale*24)/2,oy=(height-scale*16)/2;
  const x=p=>ox+p.x*scale,y=p=>oy+p.y*scale;
  const crew=new Map(dive.crew.map(p=>[p.id,p])),crates=new Map(dive.crates.map(c=>[c.id,c]));
  const turnBlend=1-Math.exp(-frameTime/55);
  for(const id of visual.angles.keys())if(!crew.has(id))visual.angles.delete(id);
  for(const p of dive.crew){
    const target=p.angle??0,previous=visual.angles.get(p.id)??target;
    const difference=target-previous;
    // Cross the zero-angle seam along the shorter arc.
    const angle=previous+Math.atan2(Math.sin(difference),Math.cos(difference))*turnBlend;
    visual.angles.set(p.id,angle);
  }
  for(const t of dive.tethers){const a=crew.get(t.pid),b=crates.get(t.crate);if(a&&b)line(ctx,x(a),y(a),x(b),y(b),'#ffe89c');}
  const grips=new Map();
  const gripFor=(id,hand,point)=>{
    if(!grips.has(id))grips.set(id,[]);
    grips.get(id)[hand]=point;
  };
  for(const [i,l] of dive.links.entries()){
    const a=crew.get(l.a),b=crew.get(l.b);
    if(!a||!b)continue;
    const pa=divePawOffset(a,l.ah,visual.angles.get(a.id)),pb=divePawOffset(b,l.bh,visual.angles.get(b.id));
    const contact={
      x:(x(a)+x(b)+(pa.x+pb.x)*scale)/2,
      y:(y(a)+y(b)+(pa.y+pb.y)*scale)/2,
    };
    const pair=dive.links.findIndex(other=>pairedDiveLinks(l,other));
    if(pair>=0){
      const dx=b.x-a.x,dy=b.y-a.y,gap=Math.hypot(dx,dy)||1;
      // Keep both grips visible on either side of the shared pivot.
      const side=(pair>i)===(dive.links[pair].a===l.a)?1:-1;
      contact.x=(x(a)+x(b))/2-side*dy/gap*scale*.38;
      contact.y=(y(a)+y(b))/2+side*dx/gap*scale*.38;
    }
    gripFor(a.id,l.ah,contact);
    gripFor(b.id,l.bh,contact);
  }
  const crateHalfWidth=Math.max(AIR_CAGE_HALF_WIDTH,Math.round(DIVE_CRATE_HALF_WIDTH*scale));
  for(const c of dive.crates){
    drawAirCage(ctx,c,x(c),y(c),crateHalfWidth/AIR_CAGE_HALF_WIDTH);
  }
  for(const p of dive.crew){
    for(const [hand,id] of p.grabs.entries()){
      const crate=crates.get(id);
      if(crate)gripFor(p.id,hand,{
        x:Math.round(x(crate))+p.grabSides[hand]*crateHalfWidth,
        y:Math.round(y(crate)),
      });
    }
    if(p.deployed)canopy(ctx,x(p),y(p));
    animal(ctx,p,x(p),y(p),visual.angles.get(p.id),grips.get(p.id));
  }
  if(!reducedMotion)drawCloud(ctx,visual.elapsed,width,scale,oy);
  for(const p of dive.crew){
    if(p.progress){ctx.strokeStyle='#fff4a2';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x(p),y(p),18,-Math.PI/2,-Math.PI/2+p.progress*Math.PI*2);ctx.stroke();ctx.lineWidth=1;}
  }
  if(guide?.target&&guide.origin){
    const {origin,target}=guide,angle=Math.atan2(target.y-origin.y,target.x-origin.x);
    ctx.save();ctx.translate(x(origin)+Math.cos(angle)*scale*2,y(origin)+Math.sin(angle)*scale*2);
    ctx.rotate(angle);ctx.fillStyle='#ffe36a';ctx.strokeStyle='#182736';
    ctx.beginPath();ctx.moveTo(7,0);ctx.lineTo(-5,-5);ctx.lineTo(-3,0);ctx.lineTo(-5,5);ctx.closePath();ctx.stroke();ctx.fill();ctx.restore();
  }
}

export function updateDive(dive,id,watching){
  const sec=Math.max(0,Math.ceil(dive.remaining)),p=dive.crew.find(q=>q.id===id);
  document.querySelector('#dive-timer').textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
  document.querySelector('#dive-task').textContent=dive.cut?'':!dive.secured?'Grab a crate, then hold E for four seconds':!dive.circle?'Link front paws into one circle':'Deploy your parachute';
  document.querySelector('#dive-controls').hidden=watching||!!dive.cut||!!p?.deployed;
  document.querySelector('#dive-tether').hidden=watching||!!dive.cut||!!p?.deployed;
  document.querySelector('#dive-deploy').hidden=watching||!!dive.cut||!!p?.deployed;
  for(const button of document.querySelectorAll('.dive-grab')){
    const hand=Number(button.dataset.hand);
    const gripping=!!p?.grabs[hand]||dive.links.some(l=>l.a===id&&l.ah===hand||l.b===id&&l.bh===hand);
    button.textContent=gripping?'Release':'Grab';button.setAttribute('aria-pressed',String(gripping));
  }
}
