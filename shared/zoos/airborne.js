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
  rect(7,10,11,10,T.PATH);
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
  object('replica-supplies','airSupplies',4,50,'Replica supplies');
  object('replica-bench','airBench',8,54,'Replica workbench');
  object('parachutes','airParachute',13,47,'Parachute locker');
  object('luggage-west','airLuggage',3,57,'Luggage rack');
  object('luggage-east','airLuggage',15,54,'Luggage rack');
  rect(11,57,16,62,T.REINF);
  rect(12,58,15,61,T.FLOOR);
  const cageTiles=[[13,57],[14,57]];
  for(const [x,y] of cageTiles)rect(x,y,x,y,T.PATH);
  object('cage-latch','airLatch',13,56,'Cargo cage latch');
  object('cage-release','airRelease',13,58,'Inside emergency latch');
  for(const [x,y,text] of [[9,2,'COCKPIT'],[9,11,'PASSENGER CABIN'],[9,43,'CARGO HOLD'],[13,63,'HOLDING CAGE']])decor.push({kind:'airSign',x,y,text});
  for(let y=13;y<35;y+=3){
    decor.push({kind:'airWindow',x:1,y},{kind:'airWindow',x:17,y});
  }
  const gates=[{id:'cargo-cage',kind:'holding',vis:'bars',tiles:cageTiles,label:'Cargo holding cage'},
    {id:'air-exit',kind:'exit',vis:'solid',tiles:[[17,36]],label:'Side jump door'}];
  const enclosures=ANIMAL_IDS.map((animal,index)=>({animal,index,spawn:cockpitSeats[index%8],rect:[2,2,16,9]}));
  return {id:'airborne',name:'Wildwing Flight to San Diego',usesFuseBays:false,daylight:true,w,h,tiles,decor,objects,
    theme:new Uint8Array(w*h),themes:['pavement'],
    intro:'Wildwing is bound for San Diego. Leave your doubles in the cockpit and parachute away together.',
    seats,cockpitSeats,gates,enclosures,plates:[],crates:[],burrows:[],bays:[],sockets:[],staffRoutes:[],hideout:[],
    staffMask:new Uint8Array(w*h),requiredRescues:0,exitGate:'air-exit',exitZone:[-9,-9,-8,-8],
    staff:{range:6.5,halfAngle:.85,patrolSpeed:1.55,investigateSpeed:2.1,chaseSpeed:2.7,alertSpeed:1.8},
    upper:[1,1,17,38],cargo:[1,42,17,64],
    interiors:{upper:{rect:[1,1,17,38],name:'Wildwing · cockpit and cabin'},cargo:{rect:[1,42,17,64],name:'Wildwing · cargo hold'}}};
}
