import {ANIMAL_IDS} from '../shared/animals.js';
import {createServer} from '../server/index.js';
import {chromium,pageErrors,Report,SHOTS,waitFor} from './lib.mjs';

export async function run({mobile=false}={}){
 const report=new Report('in-flight breakout');
 const server=await createServer({port:0,host:'127.0.0.1',log:()=>{}});
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1080,height:800},isMobile:mobile,hasTouch:mobile});
  const errors=pageErrors(page,'airborne');
  await page.goto('http://127.0.0.1:'+server.port+'/');
  for(const id of ANIMAL_IDS)await page.locator(`[data-parade-animal="${id}"]`).click();
  await page.selectOption('#start-at','airborne');
  await page.click('[data-act=create]');await page.click('[data-animal=beaver]');
  await page.click('#animals-go');await page.click('#lobby-start');
  const room=[...server.rooms.values()][0];
  const live=()=>{
   if(errors.length)throw new Error(errors.join(' | '));
   return page.evaluate(()=>window.__bb?.input?.enabled&&window.__bb.app.world?.snap?.obj?.stage==='airborne');
  };
  await waitFor(live,{what:'the in-flight chapter opens'});
  let g=room.game,p=g.activePlayers()[0];
  const touch=mobile?await page.context().newCDPSession(page):null;
  await page.locator('#objectives-toggle').click();
  await page.locator('#objectives #guide-toggle').check();
  await waitFor(()=>page.evaluate(()=>window.__bb.app.guide?.target&&document.querySelector('#guide-instruction').textContent.includes('San Diego')));
  await page.locator('#objectives-toggle').click();
  report.ok('guide stays active when the Objectives panel closes',await page.locator('#guide-instruction').isVisible());
  g.autopilot=3;
  await waitFor(()=>page.evaluate(()=>window.__bb.app.guide?.target&&document.querySelector('#guide-instruction').textContent.includes('Pickpocket')));
  report.ok('guide routes to the next objective after the cockpit task completes',true);
  g.autopilot=0;

  await page.locator('#objectives-toggle').click();
  await page.locator('#guide-toggle').uncheck();
  await waitFor(()=>page.locator('#guide-instruction').isHidden());
  await page.locator('#objectives-toggle').click();

  await page.locator('#objectives-toggle').click();
  await waitFor(()=>page.locator('#objectives').innerText().then(t=>t.includes('Passengers pickpocketed')));
  await page.locator('#objectives-toggle').click();
  async function at(id){
   const o=g.obj(id);
   g._place(p,o.y>=42?'cargo':o.y<=9?'cockpit':'upper',[o.x,o.y]);
   if(o.kind==='airSeat'){p.y+=1;p.safe=[p.x,p.y];}
   p.grace=99;
   await waitFor(async()=>await page.evaluate(({x,y})=>{
    const me=window.__bb.app.world.snap.me;
    return me&&Math.abs(me.x-x)<.2&&Math.abs(me.y-y)<.2;
   },{x:p.x,y:p.y}),{what:id+' position'});
  }
  async function press(id,until){
   await at(id);
   if(touch){
    const button=await page.locator('#tbtn-e').boundingBox();
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:button.x+button.width/2,y:button.y+button.height/2}]});
   }else await page.keyboard.down('KeyE');
   await waitFor(until,{what:id});
   if(touch)await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   else await page.keyboard.up('KeyE');
   if(room.phase==='playing')await waitFor(()=>!p.input.e);
  }
  await page.screenshot({path:SHOTS+(mobile?'/wildwing-cockpit-phone.png':'/wildwing-cockpit.png')});
  await press('cabin-door',()=>p.location==='upper');
  await at('cabin-seat-26');
  await page.screenshot({path:SHOTS+(mobile?'/wildwing-cabin-phone.png':'/wildwing-cabin.png')});
  await at('side-door');
  await waitFor(()=>page.locator('#prompts').innerText().then(t=>t.includes('Hold E to open the side door')));
  await press('side-door',()=>g.gate('air-exit').state);
  report.ok('opening the door early leaves the animal aboard',room.phase==='playing'&&p.airStatus==='aboard');
  await press('side-door',()=>p.airStatus==='dead');
  await waitFor(()=>page.locator('#animals-sub').innerText().then(t=>t.includes('died on impact')));
  await page.click('[data-animal=elephant]');await page.click('#animals-go');
  await waitFor(()=>g.players.get(p.id)!==p);
  await waitFor(live);
  p=g.activePlayers()[0];
  report.ok('an unsafe jump offers animal selection and rejoins the same flight',p.animal==='elephant'&&p.location==='cockpit'&&g.gate('air-exit').state===1);
  await press('cabin-door',()=>p.location==='upper');

  const empty=g.zoo.seats.find(s=>!g.passengers.some(n=>n.index===s.index));
  await press('cabin-seat-'+empty.index,()=>p.hidden);
  report.ok('sitting in an empty passenger seat hides the animal',g.snapshot().pl[0].s&1);
  await page.keyboard.down('ArrowDown');await waitFor(()=>!p.hidden);await page.keyboard.up('ArrowDown');
  const alert=g.passengers.find(n=>n.alert&&n.index!==g.marshalSeat);
  for(const n of g.passengers.filter(n=>!n.alert&&n.index!==g.marshalSeat).slice(0,g.pocketGoal))await press('cabin-seat-'+n.index,()=>n.picked);
  report.ok('quiet pickpocketing leaves the marshal undercover',!g.alerted&&g.staff.length===0);
  await press('cabin-seat-'+alert.index,()=>g.alerted);
  report.ok('a noticed theft reveals the air marshal',g.staff.length===1);
  if(!g.kits[0].parts[0]){
   const source=g.passengers.find(n=>g.replicaSources[0].has(n.id));
   await press('cabin-seat-'+source.index,()=>g.kits[0].parts[0]===p.id);
  }
  const seat=[...g.replicaSources[2]][0];
  await press(seat,()=>g.obj(seat).state===1);
  report.ok('searching reveals fabric before it enters inventory',g.kits[0].parts[2]===null);
  await press(seat,()=>g.kits[0].parts[2]===p.id);
  await press('cargo-stairs',()=>p.location==='cargo');
  const disguise=JSON.stringify(p.outfit);
  const bag=[...g.disguises.get(p.animal).keys()].find(id=>id!==g.flashlightBag);
  await press(bag,()=>JSON.stringify(p.outfit)!==disguise);
  await press(g.flashlightBag,()=>p.flashlight);
  if(!g.kits[0].parts[1])await press([...g.replicaSources[1]][0],()=>g.kits[0].parts[1]===p.id);
  await page.keyboard.press('Space');
  await waitFor(()=>p.lightOn);
  await press('parachutes',()=>p.parachute);
  const cage=g.cages[0];
  g._place(p,'cargo',[Math.floor(cage.x),Math.floor(cage.y)]);
  await waitFor(()=>g.personal(p.id).pe?.t.includes('Attach a parachute'));
  await page.keyboard.press('KeyE');
  await waitFor(()=>cage.chute);
  await press('parachutes',()=>p.parachute);
  await press('parachutes',()=>p.wearingChute);
  await page.screenshot({path:SHOTS+(mobile?'/wildwing-cargo-phone.png':'/wildwing-cargo.png')});
  g._place(p,'cargo',[9,57]);
  await waitFor(()=>g.personal(p.id).pe?.t.includes('build the replica'));
  await page.keyboard.down('KeyE');
  await waitFor(()=>g.kits[0].replica);
  await page.keyboard.up('KeyE');
  const replica=g.kits[0].replica;
  await page.keyboard.down('KeyB');await page.keyboard.down('ArrowDown');
  await waitFor(()=>p.airDrag===replica.id&&replica.hauled);
  await page.keyboard.up('ArrowDown');await page.keyboard.up('KeyB');
  const [x,y]=g.zoo.cockpitSeats[p.airSeat];
  Object.assign(replica,{x:x+.5,y:y+.5,location:'cockpit'});
  Object.assign(cage,{x:16.5,y:36.5,location:'upper'});
  await waitFor(()=>p.decoy&&cage.status==='saved');
  await press('cabin-stairs',()=>p.location==='upper');
  await press('cockpit-door',()=>p.location==='cockpit');
  for(let i=0;i<3;i++)await press('autopilot-'+i,()=>g.autopilot===i+1);
  report.ok('the replica, worn parachute and autopilot complete the checklist',g.readyToJump);
  await press('side-door',()=>room.phase==='complete');
  await waitFor(()=>page.locator('#complete-h').innerText().then(t=>t.includes('jumped clear')));
  report.ok('the prepared animal parachutes away successfully',room.results.outcome==='escaped');
  report.ok('the chapter has no browser errors',!errors.length,errors.join(' | '));
 }finally{await browser.close();await server.close();}
 return report;
}
if(import.meta.url===`file://${process.argv[1]}`)run({mobile:process.argv[2]==='mobile'}).then(r=>process.exit(r.failed?1:0),e=>{console.error(e);process.exit(1);});
