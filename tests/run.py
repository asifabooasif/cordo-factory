import asyncio, json, sys, subprocess, time
from playwright.async_api import async_playwright
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERE=os.path.dirname(os.path.abspath(__file__))
srv=subprocess.Popen(['python3','-m','http.server','8765','--directory',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
HELP=open(os.path.join(HERE,'helpers.js')).read()
SCEN=open(sys.argv[1]).read()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':int(__import__('os').environ.get('VW','1400')),'height':900})
        logs=[]
        pg.on('console',lambda m: logs.append(m.type+': '+m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror',lambda e: logs.append('PAGEERROR: '+str(e)))
        await pg.goto('http://localhost:8765/index.html')
        await pg.evaluate("localStorage.setItem('ferp_mode','local')")
        await pg.reload(); await pg.wait_for_timeout(800)
        await pg.fill('#nf_name','Test Slipper Works'); await pg.fill('#nf_code','TSW')
        await pg.click('[data-act=newFactory]'); await pg.wait_for_timeout(1200)
        await pg.add_script_tag(content=HELP)
        try:
            res=await pg.evaluate(SCEN)
        except Exception as e:
            res={'EXC':str(e)}
        print(json.dumps(res,indent=1,default=str)[:20000])
        # render every route
        bad=[]
        routes=await pg.evaluate("Object.keys(F.routes)")
        for r in routes:
            await pg.evaluate(f"location.hash='#/{r}'"); await pg.wait_for_timeout(120)
            html=await pg.inner_html('#view')
            if 'Could not show' in html: bad.append((r,html[:300]))
        print('ROUTES',len(routes),'BAD',bad)
        print('AFTER', await pg.evaluate("[F.rows('acc_journal').length, F.bal('1100'), F.fid, location.hash, F.dver()]"))
        for i,shot in enumerate(sys.argv[2:]):
            if shot.startswith('js:'):
                await pg.evaluate(shot[3:]); await pg.wait_for_timeout(400); shot='modal%d'%i
            else:
                await pg.evaluate(f"location.hash='#/{shot}'"); await pg.wait_for_timeout(300)
            await pg.screenshot(path=os.path.join(HERE,shot+'.png'),full_page=True)
            print('SHOT',shot,(await pg.inner_text('#view'))[:200].replace('\n',' | '))
        print('LOGS',logs[:30])
        await b.close()
asyncio.run(main()); srv.terminate()
