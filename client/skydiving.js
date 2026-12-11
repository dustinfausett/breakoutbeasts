const art={
  redpanda:['#ac512f','#ffcb93','mask'],monkey:['#895433','#e7ad78','ears'],giraffe:['#d49b4a','#fff0b7','spots'],
  elephant:['#71869b','#a8bcce','trunk'],zebra:['#eee9db','#262937','stripes'],penguin:['#263444','#fff5dc','beak'],
  beaver:['#764733','#d9915b','tail'],meerkat:['#ca985b','#f1cf92','mask'],tortoise:['#628459','#d1be73','shell'],flamingo:['#dc7f9d','#ffbecd','beak'],
};
const point=(p,i)=>{const [x,y]=p.pads[i];return [p.x+(i%2?1:-1)*(.72+x*.26),p.y+(i<2?-.45:.60)+y*.33];};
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
function animal(ctx,p,x,y){
  const [coat,light,feature]=art[p.animal]||art.monkey;
  const ink='#222738';
  ctx.save();ctx.translate(Math.round(x),Math.round(y));
  for(const [i,[mx,my]] of p.pads.entries()){
    const side=i%2?1:-1,front=i<2;
    ctx.save();ctx.translate(side*5,front?-4:6);
    ctx.rotate(Math.atan2((front?-4:6)+my*8,side*9+mx*7));
    block(ctx,0,-3,14,6,ink);block(ctx,0,-2,13,4,coat);block(ctx,10,-2,3,4,light);
    ctx.restore();
  }
  if(feature==='tail')block(ctx,-4,9,8,11,ink);
  block(ctx,-8,-8,16,20,ink);block(ctx,-7,-7,14,18,coat);
  block(ctx,-7,-13,14,10,ink);block(ctx,-6,-12,12,9,coat);
  if(feature==='mask'||feature==='ears'){
    block(ctx,-9,-13,4,5,light);block(ctx,5,-13,4,5,light);
  }
  if(feature==='trunk'){block(ctx,-2,-18,4,8,coat);block(ctx,-10,-10,4,7,light);block(ctx,6,-10,4,7,light);}
  if(feature==='beak')block(ctx,-2,-16,4,4,'#edb14a');
  if(feature==='spots'||feature==='stripes'||feature==='shell'){
    for(let i=0;i<3;i++)block(ctx,-5,-10+i*6,feature==='spots'?3:9,2,light);
    if(feature==='spots')block(ctx,-2,-20,5,10,coat);
  }
  block(ctx,-5,-2,10,10,'#4c342e');block(ctx,-4,-2,8,8,'#e98348');block(ctx,-3,-1,6,2,'#ffc57d');
  ctx.restore();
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

export function drawDive(canvas,dive,guide){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(w&&h){
    const scale=Math.min(384/w,384/h);
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  }
  const ctx=canvas.getContext('2d'),width=canvas.width,height=canvas.height;
  ctx.imageSmoothingEnabled=false;
  if(dive.cut){
    block(ctx,0,0,width,height,'#7fb8d2');
    const ground=height*.79;
    block(ctx,0,ground,width,height-ground,'#4c7952');
    block(ctx,0,ground,width,5,'#87aa58');
    for(let i=0;i<dive.crew.length;i++){
      const p=dive.crew[i],x=width*(i+1)/(dive.crew.length+1);
      const chute=dive.outcome==='landed'||dive.cut.survivor===p.id;
      const t=dive.cut.elapsed/(chute?3.7:1.3);
      const y=14+(ground-24)*Math.min(1,t*(chute?1:t));
      if(chute)canopy(ctx,x,y);
      animal(ctx,p,x,y);
    }
    return;
  }
  block(ctx,0,0,width,height,'#6fa9b6');
  const progress=1-dive.remaining/dive.limit,size=Math.round(11+progress*38);
  const colors=['#72916c','#8fa175','#6e8e71','#abb28b','#5e8779'];
  for(let y=-size;y<height;y+=size)for(let x=-size;x<width;x+=size){
    const index=(Math.round((x+size)/size)*13+Math.round((y+size)/size)*7)%colors.length;
    block(ctx,x,y,size-1,size-1,colors[index]);
  }
  for(let y=0;y<height;y+=6)block(ctx,width*.54+Math.sin(y/38)*width*.15,y,7+progress*14,7,'#509ab2');
  for(let i=0;i<6;i++){
    const x=(i*91+Math.floor(progress*96))%(width+50)-40,y=(i*53+Math.floor(progress*45))%height;
    block(ctx,x,y,34,5,'#d2e4df');block(ctx,x+8,y-4,19,4,'#d2e4df');
  }
  const scale=Math.min(width/24,height/16),ox=(width-scale*24)/2,oy=(height-scale*16)/2;
  const x=p=>ox+p.x*scale,y=p=>oy+p.y*scale;
  const crew=new Map(dive.crew.map(p=>[p.id,p])),crates=new Map(dive.crates.map(c=>[c.id,c]));
  for(const t of dive.tethers){const a=crew.get(t.pid),b=crates.get(t.crate);if(a&&b)line(ctx,x(a),y(a),x(b),y(b),'#ffe89c');}
  for(const l of dive.links){
    const a=crew.get(l.a),b=crew.get(l.b);
    if(!a||!b)continue;
    const [ax,ay]=point(a,l.ah),[bx,by]=point(b,l.bh);
    line(ctx,ox+ax*scale,oy+ay*scale,ox+bx*scale,oy+by*scale,'#b7f9c6');
  }
  for(const c of dive.crates){
    canopy(ctx,x(c),y(c));
    block(ctx,x(c)-8,y(c)-6,16,12,'#674333');
    block(ctx,x(c)-6,y(c)-5,12,10,'#d69558');
    block(ctx,x(c)-4,y(c)-5,2,10,'#ffe2a7');block(ctx,x(c)+2,y(c)-5,2,10,'#ffe2a7');
  }
  for(const p of dive.crew){
    if(p.deployed)canopy(ctx,x(p),y(p));
    animal(ctx,p,x(p),y(p));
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
