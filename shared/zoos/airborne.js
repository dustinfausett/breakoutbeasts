import {ANIMAL_IDS} from '../animals.js';
import {T} from '../tiles.js';

export function buildAirborne(){
  const w=19,h=66;
  const tiles=new Uint8Array(w*h).fill(T.WALL);
  const decor=[
    {kind:'airCarpet',x:5,y:11,w:3,h:25},{kind:'airCarpet',x:11,y:11,w:3,h:25},
    {kind:'airCarpet',x:7,y:4,w:5,h:6},{kind:'airCargoFloor',x:2,y:43,w:15,h:13},
  ],objects=[],seats=[],cockpitSeats=[];
  const rect=(x0,y0,x1,y1,t)=>{
    for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) tiles[y*w+x]=t;
  };
  const room=(x0,y0,x1,y1)=>{
    rect(x0,y0,x1,y1,T.REINF);
    rect(x0+1,y0+1,x1-1,y1-1,T.FLOOR);
  };
  const object=(id,kind,x,y,label,index)=>objects.push({id,kind,x,y,label,index,walkable:true});
  room(1,1,17,38);
  rect(2,10,16,10,T.REINF);
  object('cockpit-door','airDoorway',9,11,'Enter the cockpit');
  object('cabin-door','airDoorway',9,9,'Enter the passenger cabin');
  for(let i=0;i<8;i++){
    const x=[4,7,11,14][i%4],y=i<4?6:8;
    object('cockpit-seat-'+i,'airCockpitSeat',x,y,'Cockpit seat',i);
    cockpitSeats.push([x,y]);
  }
  for(const [i,x] of [5,9,13].entries())object('autopilot-'+i,'airAutopilot',x,3,'Autopilot console',i);
  for(let row=0;row<8;row++)for(const [column,x] of [3,4,8,9,10,14,15].entries()){
    const y=13+row*3,index=seats.length;
    seats.push({x,y,row,column,index});
    object('cabin-seat-'+index,'airSeat',x,y,'Passenger seat',index);
  }
  object('side-door','airExit',16,36,'Side jump door');
  object('cargo-stairs','airStairs',4,36,'Down to the cargo hold');
  room(1,42,17,64);
  object('cabin-stairs','airStairs',4,44,'Up to the passenger cabin');
  object('parachutes','airParachute',13,47,'Parachute locker');
  for(let i=0;i<16;i++){
    const x=[3,7,11,15][i%4],y=[49,52,55,59][Math.floor(i/4)];
    object('luggage-'+i,'airLuggage',x,y,'Luggage',i);
  }
  for(const [index,x,y] of [[0,2,13],[1,16,16],[2,7,19],[3,5,22],[4,13,25],[5,11,28],[6,2,31],[7,16,34]]){
    object('under-seat-'+index,'airUnderSeat',x,y,'Under the seat',index);
  }
  for(const [x,y,text] of [[9,2,'COCKPIT'],[9,43,'CARGO HOLD']])decor.push({kind:'airSign',x,y,text});
  for(let y=13;y<35;y+=3){
    decor.push({kind:'airWindow',x:1,y},{kind:'airWindow',x:17,y});
  }
  const gates=[{id:'air-exit',kind:'exit',vis:'solid',tiles:[[17,36]],label:'Side jump door'}];
  const enclosures=ANIMAL_IDS.map((animal,index)=>({animal,index,spawn:cockpitSeats[index%8],rect:[2,2,16,9]}));
  return {id:'airborne',name:'Wildwing Flight to San Diego',usesFuseBays:false,daylight:true,w,h,tiles,decor,objects,
    theme:new Uint8Array(w*h),themes:['pavement'],
    intro:'Wildwing is bound for San Diego. Leave your doubles in the cockpit and parachute away together.',
    seats,cockpitSeats,gates,enclosures,plates:[],crates:[],burrows:[],bays:[],sockets:[],staffRoutes:[],hideout:[],
    staffMask:new Uint8Array(w*h),requiredRescues:0,exitGate:'air-exit',exitZone:[-9,-9,-8,-8],
    staff:{range:6.5,halfAngle:.85,patrolSpeed:1.55,investigateSpeed:2.1,chaseSpeed:2.7,alertSpeed:1.8},
    upper:[1,11,17,38],cockpit:[1,1,17,10],cargo:[1,42,17,64],
    interiors:{upper:{rect:[1,11,17,38],name:'Wildwing · passenger cabin'},cockpit:{rect:[1,1,17,10],name:'Wildwing · cockpit'},cargo:{rect:[1,42,17,64],name:'Wildwing · cargo hold'}}};
}
