import {uniformCrime,uniformWitnessed,compromiseUniform} from './uniforms.js';
import {flightView,flightPersonal,flightOwner,runwayAction,stepRunway} from './runway.js';
import {stationPanel,routeStationClues,stationInstruction} from './stations.js';
import {FOOD} from './shops.js';
import {TOOLS} from './hardware.js';
import {enterCityAnimal,stepCityAnimal} from './city-movement.js';
import {hasTool} from './hardware.js';
import {RESCUE_SPECIES,RESCUE_NAMES,RESCUE_SCENES,PLANE_JOBS} from './rescue-data.js';
import {dist,bfs,lineOfSight} from './util.js';
import {pedestrianCanSee} from './vision.js';
import {DIRS,staffCanEnter} from './tiles.js';
import {makeKeepers,zooKeeperCount,hasStaffKey,staffKeyLabel} from './staff.js';
import {CLOTHES,isDisguised,disguiseSignature} from './wardrobe.js';
export const isRescueScene=scene=>RESCUE_SCENES.includes(scene);
const fingerprint=disguiseSignature;
const insideRescue=(g,p)=>p.location==='zoo'&&g.inRect(p.x,p.y,g.zoo.rescueDistrict.holding.rect);
const allCaptured=g=>g.activePlayers().length>0&&g.activePlayers().every(p=>(p.caged&&p.cageDistrict==='rescue'||insideRescue(g,p))&&p.capturedT<=0);
const near=(g,p,o,r=1.8)=>dist(p.x,p.y,o.x+.5,o.y+.5)<r;
const active=g=>g.activePlayers();
const needsCageKey=(g,a)=>a.mechanism==='key'||(a.scene==='control'&&g.scoreLog.staffEnabled);
export function initRescue(g,staff=true){
 const d=g.zoo.rescueDistrict;
 g.rescue={animals:d.cages.map(c=>({...c,x:c.home[0]+.5,y:c.home[1]+.5,state:'caged',path:null,face:'right',moving:false})),fuses:new Set(),inserted:new Set(),teamTimers:{},panels:{},signal:false,reports:[],wanted:new Set(),description:'',cageProgress:0,roster:active(g).map(p=>p.id).join('|'),flight:{aboard:new Set(),values:{},travel:0,x:116,y:397,phase:'boarding'}};
 for(const p of active(g))newPanel(g,p);
 for(const [i,[scene,x,y]] of d.visitors.entries())g.humans.push({id:'visitor'+i,scene,x:x+.5,y:y+.5,home:[x+.5,y+.5],angle:0,wallet:0,asleep:false,picked:false,phase:i,color:i%4,visitor:true});
 if(staff){const guards=makeKeepers(d.routes,zooKeeperCount(active(g).length));guards.forEach((s,i)=>{s.id=100+i;s.scene=d.routes[i%d.routes.length].scene;});g.staff.push(...guards);}
}
function newPanel(g,p){g.rescue.panels[p.id]=stationPanel(g,g.order.indexOf(p.id));}
function routeClues(g){routeStationClues(g,g.rescue.panels);}

export function exposeRescue(g,p){if(p.uniform&&!uniformWitnessed(g,p))return;if(p.uniform)compromiseUniform(g,p.uniform);p.disguiseBlown=true;g.rescue.wanted.add(fingerprint(p));}
export function wantedInRescue(g,p){return g.rescue?.wanted.has(fingerprint(p));}
function report(g,p){if(p.hidden||p.under||p.capturedT>0)return;const r=g.rescue,key=fingerprint(p);if(r.wanted.has(key)||r.reports.some(q=>q.key===key))return;const witness=g.humans.find(n=>n.visitor&&n.scene===p.location&&pedestrianCanSee(g,n,p));if(!witness)return;witness.phoneUntil=g.time+3;const clothes=['hat','shirt','pants'].map(slot=>CLOTHES.find(c=>c.id===p.outfit?.[slot])?.name||'no '+slot);r.reports.push({key,uniform:p.uniform||null,due:g.time+3,description:`${p.animal}: ${p.uniform?p.uniform+' uniform':clothes.join(', ')}`,scene:p.location});g.emit({k:'visitorcalling',pid:p.id});}
export function rescueBite(g,p){
 if(!isRescueScene(p.location)||p.caged||p.muzzled||p.capturedT>0||p.chapterStation!=null||p.inPlane||p.under||p.hop||p.slide||p.shell)return false;
 const [fx,fy]=DIRS[p.face],n=g.humans.find(n=>n.visitor&&n.scene===p.location&&!n.asleep&&dist(p.x,p.y,n.x,n.y)<1.75&&(n.x-p.x)*fx+(n.y-p.y)*fy>-.35&&lineOfSight(p.x,p.y,n.x,n.y,(x,y)=>g.visionBlocked(x,y)));
 if(!n)return false;n.asleep=true;p.biteAnimT=.4;p.biteCool=0;exposeRescue(g,p);g.permanentAlert=true;g._raiseAlert();report(g,p);g.emit({k:'citybite',pid:p.id});return true;
}
export function rescueTarget(g,p){
 if(p.caged&&p.cageDistrict==='rescue'||insideRescue(g,p)){
  if(!allCaptured(g))return {text:'A free teammate can open the zoo cage latch',idle:true};
  const walls=[];const [x0,y0,x1,y1]=g.zoo.rescueDistrict.holding.rect;for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)if((x===x0||x===x1||y===y0||y===y1)&&!g.zoo.rescueDistrict.holding.doorTiles.some(t=>t[0]===x&&t[1]===y)&&dist(p.x,p.y,x+.5,y+.5)<1.3&&!active(g).some(q=>q!==p&&q.hold?.kind==='rescueBrace'&&q.hold.wall[0]===x&&q.hold.wall[1]===y))walls.push([x,y]);
  return walls.length?{text:'Hold E: everyone grab a different cage wall together',run:()=>{p.hold={kind:'rescueBrace',btn:'e',wall:walls[0],t:0,need:Infinity};}}:{text:'Move beside a free section of the cage wall',idle:true};
 }
 return null;
}
export function rescueObject(g,p,o){
 if(o.kind==='wayfinding')return {text:o.label,idle:true};
 if(o.kind==='districtLink')return {text:o.label,run:()=>g._enter(p,o.scene,null,o.to)};
 if(o.kind==='rescueLatch')return {text:'Open the zoo rescue cage',run:()=>{if(!p.caged)releaseCage(g,p);}};
 if(o.kind==='rescueFuse'){
  const owner=active(g).find(q=>g.order.indexOf(q.id)===o.index);if(!owner)return {text:'Spare habitat fuse',idle:true};if(owner.id!==p.id)return {text:`This fuse belongs to ${owner.name}`,idle:true};if(g.rescue.fuses.has(p.id)||g.rescue.inserted.has(p.id))return {text:'Your habitat fuse is already collected',idle:true};return {text:'Hold E: collect your habitat relay fuse',run:()=>{p.hold={kind:'rescueFuse',btn:'e',obj:o.id,t:0,need:1.2};}};
 }
 if(o.kind==='rescueGenerator'){if(g.rescue.inserted.has(p.id))return {text:'Your relay is connected — help your team',idle:true};return g.rescue.fuses.has(p.id)?{text:'Hold E: connect your habitat relay',run:()=>{p.hold={kind:'rescueInsert',btn:'e',obj:o.id,t:0,need:1};}}:{text:'Find your numbered habitat fuse first',idle:true};}
 if(o.kind==='rescueTeam'){
  const a=g.rescue.animals.find(a=>a.id===o.cage),owner=active(g).find(q=>g.order.indexOf(q.id)===o.index);if(a.state!=='caged')return {text:'This habitat is already open',idle:true};if(a.turns?.has(p.id))return {text:'Your handle is set',idle:true};if(owner?.id!==p.id)return {text:owner?`${owner.name} must operate this handle`:'Spare handle',idle:true};if(a.species==='gorilla'&&!hasTool(p))return {text:'Buy a tool from Beaver Hardware before working on this habitat',idle:true};if(!powerDone(g))return {text:'Connect every habitat relay first',idle:true};const tool=a.species==='gorilla'?TOOLS.find(t=>p.tools?.includes(t.id)):null;return {text:tool?`Hold E: use ${tool.name} to ${tool.action}`:'Hold E: set your habitat lever',run:()=>{p.hold={kind:'rescueTeam',btn:'e',obj:o.id,cage:o.cage,tool:tool?.id,t:0,need:Infinity};}};
 }
 if(o.kind==='rescueLock'){
  const a=g.rescue.animals.find(a=>a.id===o.cage);if(a.state!=='caged')return {text:'This animal is already free',idle:true};if(a.mechanism==='team')return {text:'Take turns holding your numbered habitat handles',idle:true};if(a.mechanism==='power'&&!powerDone(g))return {text:'Restore power with one relay per teammate',idle:true};if(a.mechanism==='signal'&&!g.rescue.signal)return {text:'Complete the team signal-house consoles first',idle:true};if(needsCageKey(g,a)&&!hasStaffKey(p,a.scene))return {text:`Find keys from a keeper at ${staffKeyLabel(a.scene)}`,idle:true};const food=a.species==='lion'?FOOD.find(f=>p.food?.[f.id]>0):null;if(a.species==='lion'&&!food)return {text:'Get food from Acorn Groceries to lure the lion outside',idle:true};return {text:food?`Hold E: lure the lion with ${food.name}`:`Hold E: release the ${a.species}`,run:()=>{p.hold={kind:'rescueUnlock',btn:'e',obj:o.id,cage:a.id,food:food?.id,t:0,need:1.4};}};
 }
 if(o.kind==='rescuePanel'){
  if(g.rescue.panels[p.id]?.done===5&&!g.rescue.signal)return {text:'Your signal tasks are complete',idle:true};
  if(g.rescue.signal)return {text:'Habitat signal network is online',idle:true};if(!powerDone(g))return {text:'Connect every habitat relay first',idle:true};if(active(g).some(q=>q.id!==p.id&&q.chapterStation===o.index))return {text:'This station is occupied; choose another',idle:true};return {text:'Enter this signal-house station',run:()=>{p.chapterStation=o.index;p.hold=null;if(!g.rescue.panelPhase){g.rescue.panelPhase='waiting';g.rescue.panelRemaining=180;routeClues(g);}}};
 }
 if(o.kind==='airportSecurity'){
  const crew=active(g),funds=()=>crew.reduce((sum,q)=>sum+(q.money||0),0);
  const eligible=q=>(!q.airportPaid||q.airportCleared!==fingerprint(q))&&q.connected&&!q.caged&&!q.inVehicle&&q.location==='airport'&&q.x<71&&dist(q.x,q.y,o.x+.5,o.y+.5)<6&&isDisguised(q)&&!q.cart?.length;
  const waiting=()=>{
   const nearby=crew.filter(eligible);
   return nearby.filter(q=>!q.airportPaid).length*100<=funds()?nearby:[p];
  };
  const fee=()=>waiting().filter(q=>!q.airportPaid).length*100;
  const ready=()=>eligible(p)&&funds()>=fee();
  return {text:ready()?`Pay airport security: $${fee()} from team cash (E)`:`Wear a full disguise · security fee $${fee()}`,idle:!ready(),run:()=>{
   if(!ready())return;const entrants=waiting();let remaining=fee();for(const q of crew){const contribution=Math.min(q.money||0,remaining);q.money-=contribution;remaining-=contribution;}
   for(const [i,q] of entrants.entries()){q.airportPaid=true;q.airportCleared=fingerprint(q);q.airportAirside=true;q.x=76.5+i%3;q.y=410.5+Math.floor(i/3);q.safe=[q.x,q.y];q.hold=null;q.under=null;}g.emit({k:'securitypaid'});
  }};
 }
 if(o.kind==='boardPlane'){
  if(!p.airportPaid||p.airportCleared!==fingerprint(p))return {text:'Pass airport security in your current costume first',idle:true};if(!allRescued(g))return {text:'Free every zoo, pet-store and Animal Control animal before boarding',idle:true};return {text:'Board the escape plane',run:()=>{p.inPlane=true;p.hold=null;p.x=g.rescue.flight.x;p.y=g.rescue.flight.y;g.rescue.flight.aboard.add(p.id);}};
 }
 return null;
}
export const powerDone=g=>active(g).every(p=>g.rescue.inserted.has(p.id));
export const allRescued=g=>g.rescue.animals.every(a=>a.state==='escaped');
function freeAnimal(g,a,bait=null,helpers=[]){for(const id of helpers){const p=g.players.get(id);if(p)uniformCrime(g,p);}a.bait=bait;g.obj('release-'+a.id).state=1;for(const o of g.objects)if(o.kind==='rescueTeam'&&o.cage===a.id)o.state=1;g.openGate(g.gate(a.gate));a.state='running';a.path=bfs(g.w,g.h,Math.floor(a.x),Math.floor(a.y),a.bait||a.rally,(x,y)=>!g.entSolid[y*g.w+x]&&staffCanEnter(g.tileAt(x,y)),40000)||null;g.emit({k:'districtrescue',species:a.species,cage:a.id,pids:helpers});}
export function rescueHold(g,p,inp,dt){
 const h=p.hold;if(!h.kind.startsWith('rescue'))return false;
 if(!inp.e||!p.connected||p.capturedT>0){p.hold=null;return true;}
 if(h.kind==='rescueBrace'){if(!(p.caged||insideRescue(g,p))||!allCaptured(g)||dist(p.x,p.y,h.wall[0]+.5,h.wall[1]+.5)>1.4)p.hold=null;return true;}
 const o=g.obj(h.obj);if(!o||!near(g,p,o,1.9)||p.caged){p.hold=null;return true;}
 if(h.kind==='rescueTeam'){if(!powerDone(g))p.hold=null;return true;}
 h.t+=dt;if(h.t<h.need)return true;p.hold=null;
 if(h.kind==='rescueFuse'){g.rescue.fuses.add(p.id);o.state=1;}
 if(h.kind==='rescueInsert'&&g.rescue.fuses.has(p.id)){g.rescue.inserted.add(p.id);o.state=g.rescue.inserted.size;g.emit({k:'relayconnected',pid:p.id});}
 if(h.kind==='rescueUnlock'){const a=g.rescue.animals.find(a=>a.id===h.cage);if(a.scene===p.location&&a.state==='caged'&&(!needsCageKey(g,a)||hasStaffKey(p,a.scene))){if(a.species==='lion'){if(!h.food||!(p.food?.[h.food]>0))return true;p.food[h.food]--;a.luredWith=h.food;}report(g,p);freeAnimal(g,a,a.species==='lion'?[Math.floor(p.x),Math.floor(p.y)]:null,[p.id]);}}
 return true;
}
export function rescueReturn(g,p){
 if(p.captureOrigin!=='rescue')return false;p.inVehicle=false;p.cageHits=0;p.carry=null;p.inPlane=false;p.chapterStation=null;p.caged=true;p.cageDistrict='rescue';p.capturedT=0;p.location='zoo';p.hold=null;p.shopping=false;p.shell=false;p.slide=null;p.hop=null;p.under=null;p.cageKeys=0;
 const i=g.order.indexOf(p.id),slots=g.zoo.rescueDistrict.holding.slots;[p.x,p.y]=slots[i].map(v=>v+.5);p.safe=[p.x,p.y];p.grace=5;if(g.gate('rescue-holding').rescued)p.caged=false;else g.closeGate(g.gate('rescue-holding'));return true;
}
function releaseCage(g,by){g.openGate(g.gate('rescue-holding'),by);for(const p of active(g))if(p.caged&&p.cageDistrict==='rescue'||insideRescue(g,p)){p.caged=false;p.hold=null;p.grace=5;}g.rescue.cageProgress=0;g.emit({k:'districtcagerescue'});}
export function rescueAction(g,pid,msg){
 const p=g.players.get(pid),r=g.rescue;if(!p?.active||!p.connected||p.caged||p.capturedT>0||g.phase!=='play')return;
 if(msg.op==='leavePlane'&&p.inPlane&&r.flight.phase==='boarding'){p.inPlane=false;r.flight.aboard.delete(p.id);p.x=101.5;p.y=407.5;p.safe=[p.x,p.y];p.grace=3;return;}
 if(['flight','honk','retry','browse','link','cover'].includes(msg.op)){runwayAction(g,p,msg);return;}
 if(p.chapterStation==null)return;
 const panel=r.panels[pid];if(msg.op==='leave'){p.chapterStation=null;return;}
 if(p.sleepUntil>g.time)return;
 if(msg.op==='power')panel.powered=true;
 if(msg.op==='set'&&panel.powered&&panel.done<5){const c=panel.controls[msg.control];if(!c||!Number.isInteger(msg.value)||msg.value<0||msg.value>c.max)return;c.value=msg.value;const t=panel.tasks[panel.done];if(t.control===msg.control&&t.value===msg.value){panel.done++;if(panel.done===5)p.chapterStation=null;routeClues(g);g.emit({k:'paneltask',pid:p.id,done:panel.done});}}
}
export function stepRescue(g,dt){
 const r=g.rescue,crew=active(g);if(!r||!crew.length)return;const roster=crew.map(p=>p.id).join('|');if(r.roster!==roster){r.roster=roster;for(const id of Object.keys(r.panels))if(!crew.some(p=>p.id===id))delete r.panels[id];routeClues(g);}
 for(const a of r.animals){a.moving=false;if(a.sleepUntil>g.time)continue;if(a.state==='escaped'){stepCityAnimal(g,a,dt);continue;}if(a.state!=='running')continue;if(!a.path)a.path=bfs(g.w,g.h,Math.floor(a.x),Math.floor(a.y),a.bait||a.rally,(x,y)=>!g.entSolid[y*g.w+x]&&staffCanEnter(g.tileAt(x,y)),40000)||null;if(!a.path)continue;if(!a.path.length){if(a.bait){a.bait=null;a.path=null;}else enterCityAnimal(g,a);continue;}const t=a.path[0],dx=t[0]+.5-a.x,dy=t[1]+.5-a.y,d=Math.hypot(dx,dy),step=Math.min(d,dt*3.8);if(d>.001){a.x+=dx/d*step;a.y+=dy/d*step;a.face=dx<0?'left':'right';a.moving=true;}if(d<.12)a.path.shift();}
 for(const a of r.animals.filter(a=>a.mechanism==='team'&&a.state==='caged')){
  a.turns??=new Set();
  for(const p of crew){
   const h=p.hold;
   if(h?.kind!=='rescueTeam'||h.cage!==a.id)continue;
   if(!p.connected||p.caged||p.capturedT>0||!p.input.e||!near(g,p,g.obj(h.obj),1.9)||(a.species==='gorilla'&&!p.tools?.includes(h.tool))){p.hold=null;continue;}
   h.t+=dt;
   if(h.t>=2.5){a.turns.add(p.id);report(g,p);p.hold=null;g.msg(p,'Your handle is set');}
  }
  if(crew.length&&crew.every(p=>a.turns.has(p.id)))freeAnimal(g,a,null,crew.map(p=>p.id));
 }
 const brace=allCaptured(g)&&crew.every(p=>p.connected&&p.hold?.kind==='rescueBrace'&&p.input.e&&dist(p.x,p.y,p.hold.wall[0]+.5,p.hold.wall[1]+.5)<1.4);
 r.cageProgress=brace?r.cageProgress+dt:0;if(r.cageProgress>=1.5)releaseCage(g);
 const due=r.reports.filter(q=>q.due<=g.time);r.reports=r.reports.filter(q=>q.due>g.time);for(const q of due){if(q.uniform)compromiseUniform(g,q.uniform);r.wanted.add(q.key);r.description=q.description;g._raiseAlert();g.emit({k:'visitordescription',description:q.description});}
 for(const p of crew)if(!r.panels[p.id])newPanel(g,p);
 if(!r.signal&&r.panelPhase){
  const operators=crew.filter(p=>p.chapterStation!=null&&p.connected);
  r.panelPhase=operators.some(p=>r.panels[p.id].powered)?'running':operators.length?'arming':'waiting';
  for(const p of operators){
   const panel=r.panels[p.id];
   panel.remaining=(panel.remaining??180)-dt;
   if(panel.remaining<=0){p.chapterStation=null;p.captureOrigin='rescue';g._capture({},p);newPanel(g,p);g.emit({k:'districtpanelraid'});}
  }
  if(crew.every(p=>r.panels[p.id].done===5)){r.signal=true;r.panelPhase='complete';for(const p of crew)p.chapterStation=null;g.emit({k:'districtsignal'});}
 }
 stepRunway(g,dt);
}
export function rescuePublic(g){const r=g.rescue;if(!r)return null;return {animals:r.animals.map(a=>({id:a.id,species:a.species,mechanism:a.mechanism,turns:a.turns?[...a.turns]:undefined,requiresKey:needsCageKey(g,a),scene:a.scene,location:a.location||a.scene,x:a.x,y:a.y,state:a.state,face:a.face,moving:a.moving})),freed:r.animals.filter(a=>a.state==='escaped').length,total:r.animals.length,power:{done:powerDone(g),inserted:active(g).filter(p=>r.inserted.has(p.id)).length,need:active(g).length,team:active(g).map(p=>({id:p.id,name:p.name,index:g.order.indexOf(p.id),stationDone:r.panels[p.id]?.done===5,collected:r.fuses.has(p.id),inserted:r.inserted.has(p.id)}))},signal:r.signal,description:r.description,holding:{captured:active(g).filter(p=>p.caged&&p.cageDistrict==='rescue').length,progress:r.cageProgress},flight:{x:r.flight.x,y:r.flight.y,phase:r.flight.phase,progress:Math.min(1,r.flight.travel/44),aboard:active(g).filter(p=>p.inPlane).length,need:active(g).length},cages:r.animals.map(a=>({id:a.id,mechanism:a.mechanism,scene:a.scene,state:a.state}))};}
export function rescuePersonal(g,p){const r=g.rescue;if(!r)return {};
 const result={};if(p.inPlane)result.flight={...rescuePublic(g).flight,...flightPersonal(g,p)};
 if(p.chapterStation!=null){const panel=r.panels[p.id],target=p,other=target?r.panels[target.id]:null,t=other?.tasks[other.done],c=t?other.controls[t.control]:null;result.control={district:true,phase:panel.powered?'running':'arming',remaining:panel.remaining??180,limit:180,powered:panel.powered,done:panel.done,controls:panel.controls,ready:true,paused:false,team:active(g).map(q=>({id:q.id,name:q.name,inside:q.chapterStation!=null,powered:r.panels[q.id].powered,done:r.panels[q.id].done})),instruction:t?{target:target.id,index:other.done,control:t.control,value:t.value,text:stationInstruction(c,t.value)}:{text:''}};}
 return result;
}
