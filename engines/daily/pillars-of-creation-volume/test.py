import os
from playwright.sync_api import sync_playwright
import sys
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8154/'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
 for name,w,h in [('desktop',960,600),('mobile',390,844)]:
  p=b.new_page(viewport=dict(width=w,height=h),has_touch=True,is_mobile=name=='mobile')
  p.on('console',lambda m:print(m.text[:240],flush=True))
  p.on('pageerror',lambda e:print(e,flush=True))
  p.goto(url)
  p.wait_for_selector('#status',state='hidden',timeout=45000)
  def photo(s=''):
   p.wait_for_timeout(500)
   p.screenshot(path=name+s+'.png')
  photo()
  p.tap('#compare');photo('-obs');p.tap('#compare')
  p.tap('#ir');p.select_option('select',label='Side view');photo('-side')
  p.tap('#play');p.wait_for_timeout(550);p.tap('#play')
  assert int(p.input_value('#seek'))>0
  p.locator('#seek').press('End');assert p.input_value('#seek')=='15000'
  if name=='desktop':
   p.mouse.move(300,200);p.mouse.down();p.mouse.move(420,170);p.mouse.up();p.mouse.wheel(0,220)
  else:
   session=p.context.new_cdp_session(p)
   for t,coords in [('touchStart',[(120,250),(180,250)]),('touchMove',[(110,280),(245,270)]),('touchEnd',[])]:
    session.send('Input.dispatchTouchEvent',dict(type=t,touchPoints=[dict(x=x,y=y,id=i) for i,(x,y) in enumerate(coords)]))
  assert p.locator('select').input_value()=='Free orbit'
  p.tap('#hide');p.touchscreen.tap(150,200);assert p.locator('body').get_attribute('class')==''
  p.close()
 b.close()
