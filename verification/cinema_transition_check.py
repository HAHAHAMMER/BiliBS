"""Cinema reveal motion, future releases and portrait index through TV keys."""
import io
import json
import os
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from PIL import Image
from playwright.sync_api import sync_playwright
from discovery_check import ROOT, Quiet, MOCK
from build_ui import assemble

EXTRA=r'''
const cinemaCall=BSApi.call, cinemaKinds=['movie','drama','anime','doc','variety'];
const landscape='https://i0.hdslb.com/bfs/bangumi/wide.png',poster='https://i0.hdslb.com/bfs/bangumi/portrait.png';
const cinemaWork=(kind,id)=>({kind,id:String(id),seasonId:String(id),title:'作品 '+id,wide:landscape,cover:poster,desc:'作品介绍'});
window.cinemaCalls=[];
BSApi.call=async(op,p={})=>{
 cinemaCalls.push({op,...p});
 const k=cinemaKinds.indexOf(p.kind);
 if(op==='channelPage'&&k>=0)return {items:Array.from({length:6},(_,i)=>cinemaWork(p.kind,1000+k*100+i)),recommendations:window.holdDrama&&p.kind==='drama'?[]:Array.from({length:20},(_,i)=>cinemaWork(p.kind,5000+k*100+i)),cursor:0,hasMore:false};
 if(op==='channelFeed'&&p.kind==='drama'&&window.holdDrama)return new Promise(resolve=>window.finishCinemaFeed=()=>{window.holdDrama=false;resolve({items:Array.from({length:20},(_,i)=>cinemaWork('drama',5100+i)),hasMore:false})});
 if(op==='catalog'&&p.order===6)return {items:Array.from({length:20},(_,i)=>({...cinemaWork('movie',9000+i),wide:'',premiere:'2027年2月5日上映',release:'2027年2月5日上映',year:'2027'})),next:null};
 if(op==='season'){
  if(p.seasonId==='9000'){
   if(window.holdUpcoming)await new Promise(resolve=>window.finishUpcoming=()=>{window.holdUpcoming=false;resolve()});
   return {...cinemaWork('movie',9000),title:'待映影片',wide:'',premiere:'2027年2月5日上映',upcoming:true,platformRelease:'敬请期待',episodes:[]};
  }
  const kind=cinemaKinds[Math.max(0,Math.floor((Number(p.seasonId)%1000)/100))]||'movie';
  return {...cinemaWork(kind,p.seasonId),episodes:[{epId:'5001',title:'正片',cid:'9',aid:'8'}]};
 }
 return cinemaCall(op,p);
};
'''


def run():
    http=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT)))
    Thread(target=http.serve_forever,daemon=True).start()
    def png(size):
        b=io.BytesIO();Image.new('RGB',size,'#587a79').save(b,format='PNG');return b.getvalue()
    wide,portrait=png((640,360)),png((300,420))
    result={'viewports':{},'errors':[]}
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('BILIBS_CHROME'))
            for width,height in [(1280,720),(1440,810),(1920,1080)]:
                pg=browser.new_page(viewport={'width':width,'height':height})
                pg.on('pageerror',lambda e:result['errors'].append(str(e)))
                pg.route('**/src/services.js',lambda r:r.fulfill(content_type='text/javascript',body=MOCK+'\n'+EXTRA))
                pg.route('**/src/runtime.js',lambda r:r.fulfill(content_type='text/javascript',body=assemble()))
                pg.route('**/__bs/image/**',lambda r:r.fulfill(content_type='image/png',body=portrait if 'portrait' in r.request.url else wide))
                pg.goto(f'http://127.0.0.1:{http.server_port}/');pg.wait_for_function('!!window.BS_READY')
                pg.locator('[data-k=nav-cinema]').focus()
                observed={}
                for mode in ['movie','drama','anime','doc','variety']:
                    pg.locator('[data-k=cinTab-'+mode+']').focus()
                    pg.wait_for_selector('#channelResults .subWork')
                    pg.locator('.cinPick').last.focus()
                    assert pg.locator('#view').evaluate('n=>n.scrollTop')==0
                    pg.evaluate('window.motionSamples=[];window.watchMotion=true;(function record(){if(watchMotion){motionSamples.push(document.querySelector("#view").scrollTop);requestAnimationFrame(record)}})()')
                    pg.keyboard.press('ArrowDown')
                    try:
                        pg.wait_for_function('''()=>{const v=document.querySelector('#view'),s=document.querySelector('.channelBrowser'),scale=v.getBoundingClientRect().height/v.clientHeight;return Math.abs((s.getBoundingClientRect().top-v.getBoundingClientRect().top)/scale-9)<2}''',timeout=4000)
                    except Exception:
                        print('Reveal failure',width,mode,pg.evaluate('''()=>{const v=document.querySelector('#view'),s=document.querySelector('.channelBrowser');return {scroll:v.scrollTop,maximum:v.scrollHeight-v.clientHeight,section:s.getBoundingClientRect().top,view:v.getBoundingClientRect().top,focus:document.activeElement.dataset.k,cards:document.querySelectorAll('#channelResults .subWork').length,samples:motionSamples.slice(-8)}}'''),result['errors'],flush=True)
                        raise
                    pg.evaluate('watchMotion=false')
                    assert pg.evaluate('document.activeElement.dataset.k')=='channelSub-rec'
                    metrics=pg.evaluate('''()=>{const v=document.querySelector('#view').getBoundingClientRect(),a=[...document.querySelectorAll('#channelResults .subWork')].filter(n=>{const r=n.getBoundingClientRect();return r.top>=v.top&&r.bottom<=v.bottom});return {scroll:document.querySelector('#view').scrollTop,rows:new Set(a.map(n=>n.dataset.row)).size,animated:motionSamples.some(x=>x>1&&x<document.querySelector('#view').scrollTop-2)}}''')
                    assert 2<=metrics['rows']<=3,metrics
                    assert metrics['animated'],metrics
                    observed[mode]=metrics
                    pg.keyboard.press('ArrowUp')
                    assert pg.evaluate('document.activeElement.dataset.row')=='filmRail'
                    assert pg.locator('#view').evaluate('n=>n.scrollTop')==0
                    pg.keyboard.press('ArrowDown');pg.keyboard.press('ArrowUp');pg.wait_for_timeout(400)
                    assert pg.locator('#view').evaluate('n=>n.scrollTop')==0
                    pg.keyboard.press('ArrowDown')
                    assert '方向键' in pg.locator('#hints').inner_text()
                    pg.keyboard.press('ArrowUp')
                result['viewports'][f'{width}x{height}']=observed
                if width!=1440:pg.close();continue
                pg.locator('[data-k=cinTab-movie]').focus();pg.locator('[data-k=channelSub-opening]').focus()
                pg.wait_for_selector('.portraitGrid .subWork')
                assert pg.evaluate('cinemaCalls.some(x=>x.op==="catalog"&&x.order===6)')
                assert pg.locator('.portraitGrid').evaluate('n=>getComputedStyle(n).gridTemplateColumns.split(" ").length')==6
                assert pg.locator('.portraitGrid .subThumb').first.evaluate('n=>n.offsetHeight>n.offsetWidth')
                assert not pg.locator('.portraitGrid .portraitFallback').count()
                pg.evaluate('holdUpcoming=true');pg.locator('[data-k=subwork-9000]').click()
                pg.wait_for_function('typeof finishUpcoming==="function"')
                assert pg.evaluate('document.activeElement.dataset.k')=='feature'
                assert pg.locator('#view').evaluate('n=>n.scrollTop')==0
                pg.evaluate('finishUpcoming()');pg.wait_for_selector('[data-act=dcSeasonInfo]')
                pg.wait_for_selector('[data-k=related-999]')
                assert pg.evaluate('document.activeElement.dataset.k')=='feature'
                assert pg.locator('#view').evaluate('n=>n.scrollTop')==0
                pg.locator('[data-k=feature]').click();pg.wait_for_selector('#layer:not([hidden])')
                assert '2027年2月5日上映' in pg.locator('#layer').inner_text()
                assert '敬请期待' in pg.locator('#layer').inner_text()
                pg.keyboard.press('Escape');pg.wait_for_selector('#layer',state='hidden')
                assert pg.evaluate('document.activeElement.dataset.k')=='feature'
                pg.locator('[data-k=related-999]').focus();pg.keyboard.press('ArrowUp')
                assert pg.evaluate('document.activeElement.dataset.k')=='feature'
                assert pg.locator('#view').evaluate('n=>n.scrollTop')==0
                pg.keyboard.press('Escape');pg.wait_for_selector('.portraitGrid')
                assert pg.evaluate('document.activeElement.dataset.k')=='subwork-9000'
                # A late recommendation response must finish the reveal without
                # replacing its focus or moving back to the hero.
                pg.reload();pg.wait_for_function('!!window.BS_READY');pg.evaluate('holdDrama=true')
                pg.locator('[data-k=nav-cinema]').focus();pg.locator('[data-k=cinTab-drama]').focus()
                pg.wait_for_function('typeof finishCinemaFeed==="function"')
                pg.locator('.cinPick').last.focus();pg.keyboard.press('ArrowDown')
                pg.wait_for_function('''()=>{const v=document.querySelector('#view'),s=document.querySelector('.channelBrowser'),scale=v.getBoundingClientRect().height/v.clientHeight;return Math.abs((s.getBoundingClientRect().top-v.getBoundingClientRect().top)/scale-9)<2}''')
                pg.evaluate('finishCinemaFeed()');pg.wait_for_selector('#channelResults .subWork')
                pg.wait_for_function('''()=>{const v=document.querySelector('#view'),s=document.querySelector('.channelBrowser'),scale=v.getBoundingClientRect().height/v.clientHeight;return Math.abs((s.getBoundingClientRect().top-v.getBoundingClientRect().top)/scale-9)<2}''')
                assert pg.evaluate('document.activeElement.dataset.k')=='channelSub-rec'
                result['futureRelease']={'portraitGrid':True,'focusStaysInHero':True,'dateDialog':True,'backRestoresCard':True}
                result['lateDataReveal']=True
                pg.close()
            assert not result['errors'],result['errors']
            browser.close()
    finally:http.shutdown();http.server_close()
    return result


if __name__=='__main__':
    result=run();(ROOT/'verification/evidence/nov29-cinema-transition.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(result,ensure_ascii=False,indent=2))
