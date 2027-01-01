# Optional integration test. Run from the extracted folder with Python Playwright and Chromium.
from playwright.sync_api import sync_playwright
import os
def reset(p,s=60,speed=100):
 p.evaluate("""([s,speed])=>{game.player.reset(s,0,speed/3.6);Object.assign(game.player,{gas:1,prog:s});game.S.camYaw=null;game.S.clock=0;}""",[s,speed])
def tick(p,dt=1/24):
 return p.evaluate("""dt=>{game.S.t+=dt;game.tick(dt);const a=game.player;return [Math.hypot(a.u,a.v)*3.6,a.hit,a.smoke,a.handbrake,a.u,a.v,a.steer,a.loc.lat]}""",dt)

import subprocess
server=subprocess.Popen(['node','-e',"""const n=require('./server.js');const s=n.serve(require('path').resolve('game')); n.listen(s,0,'127.0.0.1').then(v=>console.log(v))"""],cwd='resources/app',stdout=subprocess.PIPE)
try:
 port=server.stdout.readline().decode().strip()
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
  p=b.new_page(viewport={'width':800,'height':520},reduced_motion='reduce')
  errors=[]
  p.on('console',lambda m:errors.append(m.text[:500]) if m.type in ['error','warning'] else None)
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.add_init_script("""localStorage.setItem('sunset.gfx','"fast"');localStorage.setItem('sunset.map','"night"');localStorage.setItem('sunset.keys100','83');""")
  p.goto('http://127.0.0.1:'+port+'/?test')
  p.wait_for_function("window.game && ['menu','welcome'].includes(document.documentElement.dataset.screen)",timeout=120000)
  p.evaluate("game.hold=true");p.wait_for_timeout(650)
  k=p.keyboard;k.press('Enter');p.wait_for_selector('.menu')
  assert p.locator('#key1').input_value()=='83'
  print('Saved custom sensitivity retained',p.locator('#pct1').inner_text())
  for car in ['formula','nocturne','gravelhound','ironside','speakeasy','stiletto','concept']:
   p.locator('#garage [data-car='+car+']').click()
   assert p.evaluate('game.S.vehicle')==car
   p.wait_for_function('game.hero.model=="'+car+'"')
  print('All seven cars selected')
  p.locator('#play-keys').click();p.wait_for_function("game.S.phase=='count'")
  p.evaluate("game.S.phase='race';game.q=5");reset(p,60,155)
  tick(p)
  print('Speed blur at ~155 km/h',p.evaluate("game.post.u.speed.value"))
  assert p.evaluate('game.post.u.speed.value')>.08
  p.screenshot(path='QA/race39.jpg')
  p.evaluate('window.renderReal=game.post.render.bind(game.post);game.post.render=()=>{}; for(const r of game.S.field) r.reset(-550,0)')
  k.press('b');tick(p)
  assert p.evaluate('game.post.u.speed.value')==0
  k.press('b');reset(p,60,0);tick(p)
  assert p.evaluate('game.post.u.speed.value')==0
  print('B toggle, stopped blur and rendering passed')
  # Run the active renderer's pose code on a straight at both sides of the threshold.
  for speed in [190,240]:
   reset(p,60,speed)
   vals=[]
   for i in range(10):
    tick(p,1/60)
    vals.append(p.evaluate("game.hero.body.position.y"))
   print('Body movement at',speed,'km/h',min(vals),max(vals))
   # The springs carry the body: always moving a little, never jumping.
   assert .0005<max(vals)-min(vals)<.04
   assert abs(p.evaluate("game.post.u.speed.value")-.13)<1e-6
  reset(p,60,0);tick(p)

  k.press('p');p.locator('#key2').focus()
  k.press('Home');assert p.locator('#key1').input_value()=='1'
  k.press('End');assert p.locator('#key1').input_value()=='100'
  p.locator('#turn-radius').focus();k.press('End');assert float(p.locator('#turn-radius').input_value())==6
  k.press('Home');assert float(p.locator('#turn-radius').input_value())==3.1
  for i in range(3):k.press('ArrowRight')
  p.locator('#resume').click();assert p.evaluate('document.activeElement.id')=='view'
  print('Slider range, pause and resume passed')
  for key in ['ArrowUp','w']:
   k.press('r');reset(p)
   k.down(key);k.down('Space')
   for i in range(10):state=tick(p,.05)
   k.up('Space')
   for i in range(4):v=tick(p,.05)
   print(key,'handbrake',state[0],'-> released',v[0])
   assert state[0]<95 and v[0]>state[0] and v[3]==0
   k.up(key)
  for brake in ['Space','s']:
   k.press('r');reset(p,218,85);k.down('ArrowUp');k.down('ArrowRight')
   for i in range(6):tick(p,.05)
   k.down(brake)
   for i in range(6):tick(p,.05)
   k.up(brake)
   for i in range(10):state=tick(p,.05)
   print(brake,'slide',state,p.evaluate("game.trails.count"))
   # The handbrake starts a slide, the foot brake does not.
   assert p.evaluate("game.player.drifting")==(brake=='Space')
   if brake=='Space':
    assert p.evaluate("game.trails.count>0") and state[2]>.3
    # The front wheels countersteer while the car slides to the right.
    assert p.evaluate("game.hero.wheelAngle(1)")>0
    p.evaluate('renderReal()');p.screenshot(path='QA/drift39.jpg')
   k.up('ArrowRight');k.up('ArrowUp')
  k.press('r');reset(p,55,40)
  for a in ['a','ArrowLeft','d','ArrowRight']:
   k.down(a);k.down(a);state=tick(p,.05);k.up(a)
   assert state[6]*(1 if a in ['a','ArrowLeft'] else -1)>0
   tick(p,.12)
  k.down('w');k.down('a');k.down('Space');tick(p,.05)
  p.evaluate("window.dispatchEvent(new Event('blur'))")
  tick(p,.2)
  assert p.evaluate("game.driver.held.size===0&&!game.player.handbrake&&!game.player.gas&&Math.abs(game.player.steer)<.001")
  k.up('w');k.up('a');k.up('Space')
  k.press('r');assert p.evaluate("game.player.u===0")
  k.down('s');k.down('d')
  for i in range(9):st=tick(p,.1)
  assert st[4]<0 and p.evaluate('game.player.r>0')
  k.up('s');k.up('d');k.down('w')
  for i in range(10):st=tick(p,.1)
  assert st[4]>0
  k.up('w')
  for i in [1,2,0]:
   k.press('c');tick(p,.03)
   assert p.evaluate('game.S.view')==i
  k.press('r');reset(p,60,0)
  p.evaluate('game.S.phase="count";game.S.count=.3;game.clock.reset()')
  k.down('w')
  tick(p,.2);assert p.evaluate('game.player.u===0')
  tick(p,.2);assert p.evaluate('game.S.phase==="race"&&game.player.u>0')
  k.up('w')
  print('Countdown launch passed')
  print('Keyboard, focus loss, reverse, reset, camera passed. Errors or warnings',errors)
  assert not errors
  b.close()
finally:
 server.terminate();server.wait()
