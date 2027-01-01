"""Run with Python Playwright and Chromium from the Android project folder."""
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

srv = ThreadingHTTPServer(('127.0.0.1',0), partial(Quiet,directory='app/src/main/assets'))
threading.Thread(target=srv.serve_forever, daemon=True).start()
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
            args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
        p=browser.new_page(viewport={'width':840,'height':393},is_mobile=True,has_touch=True,reduced_motion='reduce')
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(f'http://127.0.0.1:{srv.server_port}/index.html?test')
        p.wait_for_function("window.game && document.documentElement.dataset.screen==='welcome'",timeout=90000)
        p.evaluate('game.hold=true')
        print('Welcome title',p.locator('.welcome h1').inner_text())
        p.wait_for_timeout(750)
        p.touchscreen.tap(390,190)
        p.locator('#options').tap()
        p.locator('#done').tap()
        p.locator('[data-car=formula]').tap()
        p.locator('[data-map=switch]').tap()
        p.locator('#play-keys').tap()
        p.wait_for_function("game.S.phase==='count'",timeout=90000)
        p.evaluate("""()=>{
            game.S.phase='race'
            game.S.field.forEach((a,i)=>a.reset(70+i*10,1))
            game.player.reset(10,0)
            game.player.prog=10
            game.S.camYaw=null
            game.player.u=126/3.6
            game.player.gas=1
            game.tick(.03)
            game.post.comp.render=()=>{}
        }""")
        c=p.context.new_cdp_session(p)
        fingers={}
        def touch(i,sel=None):
            if sel:
                q=p.locator(sel).bounding_box()
                fingers[i]=dict(id=i,x=q['x']+q['width']/2,y=q['y']+q['height']/2)
                c.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':list(fingers.values())})
            else:
                c.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[fingers.pop(i)]})
        def step(frames):
            return p.evaluate("""n=>{
                for(let i=0;i<n;i++)game.tick(1/60)
                const a=game.player
                return [a.u,a.steer,a.drifting,a.handbrake,[...game.driver.held]]
            }""",frames)
        touch(1,'#gasKey')
        touch(2,'[data-drive=d]')
        touch(3,'#driftKey')
        drift=step(14)
        assert drift[1]<0 and drift[2] and drift[3]>0,drift
        touch(3)
        touch(2)
        go=step(10)
        assert go[3]==0 and go[4]==['w'] and go[0]>drift[0],go
        touch(1)
        assert not step(3)[4]
        p.locator('#rescueKey').tap()
        touch(1,'#stopKey')
        assert step(40)[0]<0
        touch(1)
        p.locator('#cameraKey').tap()
        assert p.evaluate('game.S.view')==1
        p.locator('#pausebtn').tap()
        p.locator('#resume').tap()
        touch(1,'#gasKey')
        p.evaluate('window.mobileSuspend()')
        assert p.evaluate("game.driver.held.size===0&&game.S.phase==='pause'")
        touch(1)
        assert not errors,errors
        print('Multi-touch, drift, throttle recovery, reverse, camera, pause and suspend passed')
        browser.close()
finally:
    srv.shutdown()
    srv.server_close()
