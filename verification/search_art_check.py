"""Search keyboard geometry, first-entry avatars and automatic film artwork."""
import io,json,os
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from PIL import Image
from playwright.sync_api import sync_playwright
from discovery_check import ROOT,Quiet,MOCK
from build_ui import assemble

FIX=r'''
const normalSearch=BSApi.call;
window.releaseSearchArt=null;
BSApi.call=async(op,p={})=>{
 if(op==='suggest')return {items:['甲','乙','丙','丁','戊','己','庚','辛'].map(title=>({title}))};
 if(op==='search'&&p.type==='bili_user')return {items:[{kind:'author',id:'42',mid:'42',title:'首屏头像',face:'https://i0.hdslb.com/bfs/face/avatar.png'}]};
 if(op==='search'&&p.type==='media_ft')return {items:Array.from({length:12},(_,i)=>({kind:'movie',id:String(8801+i),seasonId:String(8801+i),title:'电影'+i,cover:'https://i0.hdslb.com/bfs/bangumi/portrait.png',wide:''}))};
 if(op==='season'&&Number(p.seasonId)>=8801){
  if(p.seasonId==='8801')await new Promise(resolve=>releaseSearchArt=resolve);
  return {kind:'movie',id:p.seasonId,seasonId:p.seasonId,title:'电影详情',cover:'https://i0.hdslb.com/bfs/bangumi/portrait.png',wide:p.seasonId==='8803'?'':'https://i0.hdslb.com/bfs/bangumi/'+(p.seasonId==='8802'?'portrait':'wide')+'.png',episodes:[]};
 }
 return normalSearch(op,p);
};
'''
def run():
 def png(size):
  b=io.BytesIO();Image.new('RGB',size,'#587a79').save(b,format='PNG');return b.getvalue()
 portrait,wide=png((300,420)),png((640,360));errors=[]
 http=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT)));Thread(target=http.serve_forever,daemon=True).start()
 try:
  with sync_playwright() as pw:
   br=pw.chromium.launch(executable_path=os.getenv('BILIBS_CHROME'));pg=br.new_page(viewport={'width':1440,'height':810});pg.on('pageerror',lambda e:errors.append(str(e)))
   pg.route('**/src/services.js',lambda r:r.fulfill(content_type='text/javascript',body=MOCK+'\n'+FIX))
   pg.route('**/src/runtime.js',lambda r:r.fulfill(content_type='text/javascript',body=assemble()))
   pg.route('**/__bs/image/**',lambda r:r.fulfill(content_type='image/png',body=portrait if 'portrait' in r.request.url else wide))
   pg.goto(f'http://127.0.0.1:{http.server_port}/');pg.wait_for_function('!!window.BS_READY');pg.locator('[data-k=search-global]').click()
   pg.locator('#query').fill('a');pg.locator('#query').dispatch_event('input');pg.wait_for_selector('[data-k=cand-7]')
   first=pg.locator('[data-k=cand-0]');first.focus()
   row=pg.locator('#wordCandidates button').evaluate_all('a=>a.filter(n=>Math.abs(n.getBoundingClientRect().top-a[0].getBoundingClientRect().top)<2).map(n=>n.dataset.k)')
   assert len(row)>=2,row
   for key in row[1:]:pg.keyboard.press('ArrowRight');assert pg.evaluate('document.activeElement.dataset.k')==key
   pg.keyboard.press('Enter');pg.wait_for_selector('[data-k=resultType-person]');pg.locator('[data-k=resultType-person]').focus()
   pg.wait_for_function('document.querySelector(".personCard .avatar img")?.naturalWidth>0')
   assert pg.locator('.personCard .avatar img').is_visible()
   pg.locator('[data-k=resultType-film]').focus();pg.wait_for_function('typeof releaseSearchArt==="function"')
   assert pg.locator('[data-id="8801"] [data-season-art] img').count()==0
   pg.evaluate('window.firstSearchCard=document.querySelector("[data-id=\\"8801\\"]");releaseSearchArt()')
   pg.wait_for_function('document.querySelector("[data-id=\\"8801\\"] img")?.naturalWidth===640')
   assert pg.evaluate('firstSearchCard===document.querySelector("[data-id=\\"8801\\"]")')
   assert pg.locator('[data-id="8801"] .thumb').evaluate('n=>Math.abs(n.clientWidth/n.clientHeight-16/9)<.03')
   pg.wait_for_timeout(200)
   assert pg.locator('[data-id="8802"] img').is_hidden()
   assert pg.locator('[data-id="8803"] img').count()==0
   assert pg.locator('[data-season-art] img').evaluate_all('a=>a.every(n=>n.hidden||n.naturalWidth/n.naturalHeight>=1.3)')
   pg.locator('[data-id="8802"]').click();pg.wait_for_selector('.detailFeature.contained')
   assert not errors,errors;br.close()
 finally:http.shutdown();http.server_close()
 return {'rightmostSuggestion':True,'firstEntryAvatar':True,'automaticWideArtwork':True,'ratio16x9':True,'portraitNeverShownInWideCard':True,'errors':errors}
if __name__=='__main__':
 result=run();(ROOT/'verification/evidence/dec01-search-art.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(result,ensure_ascii=False))
