import {SPRITES} from './sprites.js';

const colors={
  seat:'#35637b',cockpit:'#485c7b',light:'#b9e3e6',metal:'#568397',ink:'#14283b',
  amber:'#efbb70',green:'#92e6a5',suitcase:'#a7766d',red:'#c45854',
};

export function drawAirDecor(ctx,d,x,y){
  if(d.kind==='airCarpet'||d.kind==='airCargoFloor'){
    const cargo=d.kind==='airCargoFloor';
    ctx.fillStyle=cargo?'#697782':'#315070';ctx.fillRect(x,y,d.w*16,d.h*16);
    ctx.fillStyle=cargo?'#7c9099':'#53748c';
    for(let row=0;row<d.h*16;row+=16)ctx.fillRect(x,y+row,d.w*16,1);
    ctx.fillRect(x+2,y,1,d.h*16);ctx.fillRect(x+d.w*16-3,y,1,d.h*16);
    return true;
  }
  if(d.kind==='airWindow'){
    ctx.fillStyle='#21394e';ctx.fillRect(x+1,y+2,14,13);
    ctx.fillStyle='#8dc3d8';ctx.fillRect(x+3,y+4,10,8);
    if(d.y===25){
      ctx.fillStyle='#c9d8e0';ctx.fillRect(x+3,y+9,10,3);
      ctx.fillStyle='#e9f4f5';ctx.fillRect(x+5,y+7,8,2);
    }else{
      ctx.fillStyle='#cbe5e3';ctx.fillRect(x+5,y+5,6,2);
    }
    return true;
  }
  if(d.kind==='airSign'){
    ctx.fillStyle='#173347';ctx.fillRect(x-4,y+1,24,13);
    ctx.fillStyle='#bce2ed';ctx.fillRect(x,y+4,16,2);ctx.fillRect(x,y+8,11,2);
    return true;
  }
  return false;
}

export function drawAirObject(ctx,o,state,x,y){
  const box=(ox,oy,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x+ox,y+oy,w,h);};
  switch(o.kind){
    case 'airSeat':
    case 'airCockpitSeat': {
      const color=o.kind==='airSeat'?colors.seat:colors.cockpit;
      box(1,2,14,13,colors.ink);
      box(3,4,10,9,color);
      box(2,2,12,3,colors.metal);
      box(4,3,8,2,colors.light);
      box(3,12,10,2,colors.metal);
      if(o.kind==='airCockpitSeat'){
        ctx.fillStyle=colors.amber;ctx.font='bold 7px monospace';ctx.textAlign='center';
        ctx.fillText(String(o.index+1),x+8,y+1);
      }
      return true;
    }
    case 'airAutopilot':
      box(-9,-1,34,17,colors.ink);box(-7,1,30,12,colors.metal);
      box(-3,3,9,6,state?colors.green:colors.light);box(9,3,8,6,state?colors.green:colors.amber);
      box(2,10,3,2,colors.red);box(12,10,3,2,colors.ink);
      return true;
    case 'airStairs':
      box(0,0,16,16,colors.ink);
      for(let i=0;i<4;i++)box(2,i*4+1,12-i,2,i%2?colors.metal:colors.light);
      return true;
    case 'airDoorway':
      box(0,-9,16,25,colors.metal);box(2,-7,12,21,colors.ink);box(4,10,8,3,colors.amber);
      return true;
    case 'airUnderSeat':
      if(state)drawReplicaPart(ctx,2,x+8,y+8,1.5);
      else {box(5,7,6,4,'#30465e');box(6,7,4,1,colors.amber);}
      return true;
    case 'airExit':
      if(state){box(0,-7,17,25,colors.metal);box(2,-4,13,20,'#112941');box(4,10,9,3,colors.amber);return true;}
      box(0,-7,17,25,colors.ink);box(2,-5,13,20,colors.red);
      box(4,-3,9,6,colors.light);box(5,8,7,2,colors.amber);
      return true;
    case 'airLuggage': {
      const palette=['#9a625f','#554b77','#34767c','#81653e','#805651','#405b83'];
      const width=[12,16,18,19][o.index%4],offset=(16-width)>>1,top=o.index%2?1:4;
      box(offset,top,width,14-top,colors.ink);box(offset+1,top+1,width-2,12-top,palette[o.index%palette.length]);
      box(6,top-2,4,2,colors.ink);box(offset+3,top+1,2,11-top,colors.metal);
      box(offset+width-5,top+1,2,11-top,colors.amber);
      return true;
    }
    case 'airParachute':
      box(-3,0,22,15,colors.ink);box(-1,2,18,11,colors.red);
      box(3,5,10,2,colors.light);box(7,4,2,7,colors.light);
      return true;
    default:return false;
  }
}

export function drawAirWings(ctx){
  for(const [root,direction] of [[24,-1],[280,1]]){
    ctx.save();ctx.translate(root,365);ctx.scale(direction,1);
    ctx.fillStyle='#b6c7d2';ctx.beginPath();
    ctx.moveTo(0,0);ctx.lineTo(115,57);ctx.lineTo(124,69);ctx.lineTo(113,74);
    ctx.lineTo(0,48);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#e4edf0';ctx.lineWidth=3;ctx.beginPath();
    ctx.moveTo(0,1);ctx.lineTo(115,58);ctx.stroke();
    ctx.fillStyle='#8aa2b8';ctx.fillRect(37,34,33,13);
    ctx.fillStyle=direction<0?'#e47064':'#83dbad';ctx.fillRect(116,66,6,3);
    ctx.restore();
  }
}

export const AIR_CAGE_HALF_WIDTH=11;
export function drawAirCage(ctx,c,x=c.x*16,y=c.y*16-5,scale=1){
  ctx.save();
  ctx.translate(Math.round(x),Math.round(y));
  ctx.scale(scale,scale);
  ctx.fillStyle='#24384b';ctx.fillRect(-11,-9,22,19);
  const sprite=SPRITES[c.animal];
  if(sprite)ctx.drawImage(sprite.idle?.r||sprite.r[0],-9,-9,18,18);
  ctx.fillStyle='#b2c3c8';
  ctx.fillRect(-11,-9,22,2);ctx.fillRect(-11,8,22,2);
  ctx.fillRect(-11,-8,2,17);ctx.fillRect(9,-8,2,17);
  for(let i=-5;i<=5;i+=5)ctx.fillRect(i,-7,1,15);
  if(c.chute&&c.status==='saved'){
    ctx.strokeStyle='#efe7ce';ctx.lineWidth=1;ctx.beginPath();
    ctx.moveTo(-14,-22);ctx.lineTo(-4,-9);ctx.moveTo(14,-22);ctx.lineTo(4,-9);ctx.stroke();
    ctx.fillStyle='#d99767';ctx.fillRect(-14,-25,28,4);ctx.fillRect(-10,-29,20,4);
    ctx.fillStyle='#f3d78c';ctx.fillRect(-4,-30,8,9);
  }else if(c.chute){
    ctx.fillStyle='#da7057';ctx.fillRect(-6,-13,12,6);
    ctx.fillStyle='#e7d9b3';ctx.fillRect(-4,-13,2,6);ctx.fillRect(3,-13,2,6);
  }
  ctx.restore();
}

export function drawFlashlight(ctx,p){
  const aim={right:0,down:Math.PI/2,left:Math.PI,up:-Math.PI/2}[p.f]??0;
  ctx.save();ctx.translate(p.x*16,p.y*16-4);ctx.rotate(aim);
  ctx.fillStyle='rgba(255,242,175,.19)';ctx.beginPath();
  ctx.moveTo(5,0);ctx.lineTo(57,-15);ctx.lineTo(64,-7);ctx.lineTo(64,7);ctx.lineTo(57,15);
  ctx.closePath();ctx.fill();ctx.restore();
}


export function drawReplicaPart(ctx,part,x,y,scale=1){
  ctx.save();
  ctx.translate(Math.round(x),Math.round(y));
  ctx.scale(scale,scale);
  const box=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  box(-4,-3,8,6,colors.ink);
  if(part===0){
    box(-3,-2,6,2,colors.amber);box(-1,0,2,2,colors.amber);
  }else if(part===1){
    box(-3,-1,6,3,'#fff2da');box(-2,-2,4,1,'#fff2da');
  }else{
    box(-3,-2,6,4,'#ff997d');box(-2,-1,4,1,'#ffe5b7');
  }
  ctx.restore();
}


export function drawAirCockpit(ctx,exterior=false){
  const polygon=(points,color)=>{
    ctx.fillStyle=color;ctx.beginPath();
    points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.closePath();ctx.fill();
  };
  if(exterior){
  // Fuselage and nose.
  polygon([[5,146],[5,37],[21,10],[59,-15],[107,-29],[197,-29],[245,-15],
    [283,10],[299,37],[299,146],[288,166],[16,166]],'#17283d');
  polygon([[10,143],[10,38],[28,12],[66,-12],[110,-24],[194,-24],[238,-12],
    [276,12],[294,38],[294,143],[283,161],[21,161]],'#9fb5c3');
  polygon([[29,11],[69,-12],[111,-23],[193,-23],[235,-12],[276,11],[225,4],[79,4]],'#dce6e9');
  polygon([[15,39],[27,22],[42,38],[42,119],[15,142]],'#728f9f');
  polygon([[289,39],[277,22],[262,38],[262,119],[289,142]],'#728f9f');
    return;
  }
  polygon([[17,37],[28,20],[66,1],[106,-9],[198,-9],[238,1],[276,20],
    [287,37],[260,48],[226,37],[78,37],[44,48]],'#20394d');
  const panes=[
    [[25,33],[34,22],[63,8],[76,31],[46,42]],
    [[70,5],[109,-4],[148,-4],[148,31],[83,31]],
    [[156,-4],[195,-4],[234,5],[221,31],[156,31]],
    [[241,8],[270,22],[279,33],[258,42],[228,31]],
  ];
  for(const pane of panes)polygon(pane,'#4d92ae');
  polygon([[73,7],[111,-1],[145,-1],[145,6],[115,6],[78,12]],'#a1d3dc');
  polygon([[159,-1],[194,-1],[228,7],[225,13],[192,6],[159,6]],'#a1d3dc');
  polygon([[41,44],[78,34],[226,34],[263,44],[252,61],[52,61]],'#273b51');
  ctx.fillStyle='#748c9b';ctx.fillRect(54,58,196,4);
}
