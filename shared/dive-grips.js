export const DIVE_CRATE_HALF_WIDTH=.6;
export const pairedDiveLinks=(a,b)=>b!==a&&(
  a.a===b.a&&a.b===b.b||a.a===b.b&&a.b===b.a
);

export function divePawOffset(diver,hand,angle=diver.angle){
  const [padX,padY]=diver.pads[hand];
  const x=(hand===0?-1:1)*.72+padX*.26,y=-.45+padY*.33;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  return {x:x*cos-y*sin,y:x*sin+y*cos};
}
