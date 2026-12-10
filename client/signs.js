const signKinds=new Set(['sign','airSign','wayfinding','interiorSign','habitatLabel','shelfLabel','street']);
const arrows={up:'↑',down:'↓',left:'←',right:'→'};
const rangeSquared=4;
const cache=new WeakMap();

function signsFor(decor){
  let signs=cache.get(decor);
  if(!signs){
    signs=decor.filter(d=>signKinds.has(d.kind)&&d.text);
    cache.set(decor,signs);
  }
  return signs;
}

export function signInReach(world,selected){
  const p=world.me(),me=world.snap?.me;
  if(!p?.act||!me||world.snap.phase!=='play'||me.vehicle||me.flight||me.control||me.prison?.game||p.caged||(p.airStatus&&p.airStatus!=='aboard'))return null;
  const scene=p.location||'street',rect=world.zoo.interiors?.[scene]?.rect;
  const signs=signsFor(world.zoo.decor);
  let best=null,bestDistance=rangeSquared;
  for(const sign of signs){
    if(selected&&sign!==selected||sign.scene&&sign.scene!==scene)continue;
    if(rect&&(sign.x<rect[0]||sign.x>rect[2]||sign.y<rect[1]||sign.y>rect[3]))continue;
    const d=(sign.x+.5-p.x)**2+(sign.y+.5-p.y)**2;
    if(d<=bestDistance){best=sign;bestDistance=d;}
  }
  return best;
}

export function readSign(sign){
  return sign.kind==='wayfinding'?`${arrows[sign.arrow]||''} ${sign.text} · ${sign.detail}`.trim():sign.text;
}
