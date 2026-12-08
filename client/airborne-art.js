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
    ctx.fillStyle='#cbe5e3';ctx.fillRect(x+5,y+5,6,2);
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
    case 'airExit':
      box(0,-7,17,25,colors.ink);box(2,-5,13,20,colors.red);
      box(4,-3,9,6,colors.light);box(5,8,7,2,colors.amber);
      return true;
    case 'airSupplies':
    case 'airLuggage':
      box(-4,1,24,14,colors.ink);box(-2,3,20,10,colors.suitcase);
      box(2,2,3,11,colors.amber);box(11,2,3,11,colors.amber);
      return true;
    case 'airBench':
      box(-6,1,28,13,colors.ink);box(-4,2,24,9,colors.metal);
      box(-2,4,6,3,colors.amber);box(9,3,7,5,colors.light);
      return true;
    case 'airParachute':
      box(-3,0,22,15,colors.ink);box(-1,2,18,11,colors.red);
      box(3,5,10,2,colors.light);box(7,4,2,7,colors.light);
      return true;
    case 'airLatch':
    case 'airRelease':
      box(2,1,12,14,colors.ink);box(4,3,8,10,colors.amber);box(6,6,4,3,colors.red);
      return true;
    default:return false;
  }
}
