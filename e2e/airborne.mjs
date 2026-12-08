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
  await waitFor(()=>page.locator('#objectives').innerText().then(t=>t.includes('Passengers pickpocketed')));
  await page.locator('#objectives-toggle').click();
  async function at(id){
   const o=g.obj(id);
   g._place(p,o.y>=42?'cargo':'upper',[o.x,o.y]);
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
  await at('cabin-seat-26');
  await page.screenshot({path:SHOTS+(mobile?'/wildwing-cabin-phone.png':'/wildwing-cabin.png')});
  await press('side-door',()=>room.phase==='complete');
  await waitFor(()=>page.locator('#complete-h').innerText().then(t=>t.includes('too early')));
  report.ok('opening the side door early ends the round in a loss',room.results.outcome==='early');
  await page.locator('[data-act=replay]').click();
  await waitFor(()=>room.game!==g);
  await waitFor(live);
  g=room.game;p=g.activePlayers()[0];
  report.ok('Retry restarts in the cockpit with fresh objectives',g.pockets===0&&p.x===g.zoo.cockpitSeats[p.airSeat][0]+.5);

  const empty=g.zoo.seats.find(s=>!g.passengers.some(n=>n.index===s.index));
  await press('cabin-seat-'+empty.index,()=>p.hidden);
  report.ok('sitting in an empty passenger seat hides the animal',g.snapshot().pl[0].s&1);
  await page.keyboard.down('ArrowDown');await waitFor(()=>!p.hidden);await page.keyboard.up('ArrowDown');
  const alert=g.passengers.find(n=>n.alert&&n.index!==g.marshalSeat);
  for(const n of g.passengers.filter(n=>!n.alert&&n.index!==g.marshalSeat).slice(0,g.pocketGoal))await press('cabin-seat-'+n.index,()=>n.picked);
  report.ok('quiet pickpocketing leaves the marshal undercover',!g.alerted&&g.staff.length===0);
  await press('cabin-seat-'+alert.index,()=>g.alerted);
  report.ok('a noticed theft reveals the air marshal',g.staff.length===1);
  await press('cargo-stairs',()=>p.location==='cargo');
  const disguise=JSON.stringify(p.outfit);
  await press('luggage-west',()=>JSON.stringify(p.outfit)!==disguise);
  await press('replica-supplies',()=>p.airSupplies);
  await press('replica-bench',()=>p.replica);
  await press('parachutes',()=>p.parachute);
  await press('parachutes',()=>p.wearingChute);
  await page.screenshot({path:SHOTS+(mobile?'/wildwing-cargo-phone.png':'/wildwing-cargo.png')});
  await press('cabin-stairs',()=>p.location==='upper');
  await press('cockpit-seat-'+p.airSeat,()=>p.decoy);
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
