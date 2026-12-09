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
    const width=d.text.length*6+12;
    ctx.fillStyle='#173347';ctx.fillRect(x+8-width/2,y+1,width,13);
    ctx.fillStyle='#bce2ed';ctx.font='bold 9px monospace';ctx.textAlign='center';
    ctx.fillText(d.text,x+8,y+11);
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

export function drawAirCage(ctx,c){
  const x=Math.round(c.x*16),y=Math.round(c.y*16);
  ctx.fillStyle='rgba(12,26,40,.5)';ctx.fillRect(x-11,y-14,22,18);
  ctx.fillStyle='#b2c3c8';
  ctx.fillRect(x-11,y-14,22,2);ctx.fillRect(x-11,y+3,22,2);
  for(let i=-11;i<=10;i+=5)ctx.fillRect(x+i,y-13,2,17);
  if(c.chute&&c.status==='saved'){
    ctx.strokeStyle='#efe7ce';ctx.lineWidth=1;ctx.beginPath();
    ctx.moveTo(x-14,y-27);ctx.lineTo(x-4,y-16);ctx.moveTo(x+14,y-27);ctx.lineTo(x+4,y-16);ctx.stroke();
    ctx.fillStyle='#d99767';ctx.fillRect(x-14,y-30,28,4);ctx.fillRect(x-10,y-34,20,4);
    ctx.fillStyle='#f3d78c';ctx.fillRect(x-4,y-35,8,9);
  }else if(c.chute){
    ctx.fillStyle='#da7057';ctx.fillRect(x-6,y-18,12,6);
    ctx.fillStyle='#e7d9b3';ctx.fillRect(x-4,y-18,2,6);ctx.fillRect(x+3,y-18,2,6);
  }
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
