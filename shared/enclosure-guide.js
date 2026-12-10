import {PF} from './game.js';
import {T} from './tiles.js';

// Coordinates are local to the habitat artwork, including its mirrored south row.
export const ENCLOSURE_GUIDE={
  redpanda:[{at:[3,9],travel:'Go to the striped climbing fence',use:'Face the fence and press Space to hop over'}],
  monkey:[
    {at:[5,3],travel:'Go to the rope over the moat',use:'Walk across the rope to the far bank',until:'far-bank'},
    {at:[9,9],travel:'Go to the bars by the lever',use:'Face the bars and press Space to pull the lever'},
  ],
  giraffe:[{at:[3,9],travel:'Go to the switch on the front wall',use:'Press Space to reach the high switch'}],
  elephant:[
    {at:[6,7],travel:'Get behind the crate',use:'Face left and press Space to push the crate',until:'crate-first'},
    {at:[5,7],travel:'Follow the crate toward the plate',use:'Face left and press Space to push the crate onto the plate'},
  ],
  zebra:[{at:[3,9],travel:'Go to the loose fence planks',use:'Face the planks and press Space to kick them out',until:'planks'},
    {at:[3,11],travel:'Leave through the gap in the fence'}],
  penguin:[{at:[2,8],travel:'Go to the ice chute',use:'Face the chute and press Space to belly-slide out'}],
  beaver:[
    {at:[4,3],travel:'Go to the timber below the log pile',use:'Face the timber and hold Space to chew it',until:'timber'},
    {at:[4,2],travel:'Go to the log pile',use:'Press E to pick up a log',until:'log'},
    {at:[3,8],travel:'Bring the log to the bridge posts',use:'Press Space to build the bridge',until:'bridge'},
    {at:[3,9],travel:'Cross the bridge to the wooden door',use:'Face the door and hold Space to chew it',until:'wooden-door'},
    {at:[3,11],travel:'Leave through the open doorway'},
  ],
  meerkat:[
    {at:[3,8],travel:'Go to the patch of soft soil',use:'Hold Space to dig a tunnel',until:'soil'},
    {at:[3,8],travel:'Return to the tunnel entrance',use:'Press E to go through the tunnel'},
  ],
  tortoise:[
    {at:[3,8],travel:'Go to the side gate lever',use:'Press E to open the timed gate'},
  ],
  flamingo:[
    {at:[4,5],travel:'Go to the beam over the water',use:'Hold Space and walk across the beam',until:'beam-bank'},
    {at:[10,4],travel:'Wade toward the lagoon switch',use:'Face the switch and press E to open the gate'},
  ],
};

export function enclosureAction(w,me,enc){
  const s=w.snap,gate=(id)=>w.defs.gates.find((g,i)=>g.id===id&&Number(s.g[i])!==0);
  const tile=(x,y)=>w.tiles[(enc.front==='up'?enc.rect[3]-y:enc.rect[1]+y)*w.w+enc.rect[0]+x];
  const at=([x,y])=>({x:enc.rect[0]+x+.5,y:(enc.front==='up'?enc.rect[3]-y:enc.rect[1]+y)+.5});
  const action=(text,target=null,arrival=text)=>({text,target,range:.65,arrival});
  const opening=gate(enc.mainGate)||gate(enc.sideGate);
  if(enc.animal==='tortoise'&&Math.floor(me.x)===enc.rect[0]+3&&Math.floor(me.y)===Math.floor(at([3,10]).y)){
    return action(me.s&PF.SHELL?'Press Space to come out of your shell, then leave':'Press Space to tuck into your shell before the gate closes');
  }
  if(opening){
    const [x,y]=opening.tiles[Math.floor(opening.tiles.length/2)];
    return action('Leave through the open gate',{x:x+.5,y:y+.5+(enc.front==='up'?-1:1)});
  }
  if(enc.animal==='tortoise'&&(me.s&PF.SHELL))return action('Press Space to come out of your shell');
  const progressed={
    'far-bank':()=>me.x>=enc.rect[0]+7,
    'crate-first':()=>!s.cr.some(([x,y])=>x===enc.rect[0]+5&&y===Math.floor(at([5,7]).y)),
    planks:()=>tile(3,10)!==T.LOOSE,
    timber:()=>tile(4,2)!==T.WOOD,
    log:()=>me.c==='wood'||tile(3,9)===T.BRIDGE,
    bridge:()=>tile(3,9)===T.BRIDGE,
    'wooden-door':()=>tile(3,10)!==T.WOOD,
    soil:()=>tile(3,8)===T.BURROW,
    'beam-bank':()=>me.x>=enc.rect[0]+8,
  };
  const current=ENCLOSURE_GUIDE[enc.animal]?.find(a=>!a.until||!progressed[a.until]());
  return current?action(current.travel,at(current.at),current.use||current.travel):action('Find an opening out of the enclosure');
}
