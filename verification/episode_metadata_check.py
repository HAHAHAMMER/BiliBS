"""Check production season mapping, stable episode artwork and access badges."""
import io
import json
import os
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
from PIL import Image
from playwright.sync_api import sync_playwright
from discovery_check import ROOT, Quiet
from build_ui import assemble


def run():
    season={'season_id':800,'season_type':1,'title':'测试番剧 第三季','season_title':'第三季',
            'cover':'https://i0.hdslb.com/bfs/bangumi/season.jpg','episodes':[],'seasons':[],
            'rating':{'score':9.3},'badge':'会员','season_status':13,'user_status':{'follow':1}}
    for i,cover in enumerate(['one.jpg','two.jpg','','broken.jpg']):
        season['episodes'].append({'id':100+i,'aid':200+i,'cid':300+i,'bvid':'BVabcdefgh12',
            'title':str(i+1),'long_title':'分集 '+str(i+1),'duration':1200000,
            'cover':'https://i0.hdslb.com/bfs/bangumi/'+cover if cover else '',
            'badge':'会员' if i==1 else '限免' if i==2 else '', 'status':13 if i==1 else 2})
    stub='window.rawSeason='+json.dumps(season,ensure_ascii=False)+r''';
    window.shotCalls=[];
    window.BSTransport={imageURL:u=>u?(u.startsWith('/__bs/image/')?u:'/__bs/image/'+u.replace(/^https?:\/\//,'')):'',mediaURL:()=>'',request:async req=>{
      const u=new URL(req.url);let data={};
      if(u.pathname==='/x/web-interface/nav')data={isLogin:true,mid:9,uname:'测试账号'};
      else if(u.pathname==='/pgc/view/web/season')data=rawSeason;
      else if(u.pathname==='/pgc/season/web/related/recommend')data={season:[{...rawSeason,season_id:801,season_type:2,title:'测试电影',rating:{score:9.7}},{...rawSeason,season_id:802,season_type:2,title:'暂无评分电影',rating:null}]};
      else if(u.pathname==='/x/space/bangumi/follow/list')data={list:[rawSeason],total:1};
      else if(u.pathname==='/x/player/videoshot'){
        shotCalls.push(u.searchParams.get('cid'));
        data={img_x_len:2,img_y_len:2,image:['https://i0.hdslb.com/bfs/videoshot/dragon.jpg'],index:[0,30,60,90]};
      }
      return {status:200,body:JSON.stringify({code:0,data})};
    }};'''
    b=io.BytesIO();Image.new('RGB',(16,16),'#587a79').save(b,format='PNG');png=b.getvalue()
    http=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT)))
    Thread(target=http.serve_forever,daemon=True).start()
    errors=[]
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('BILIBS_CHROME'))
            pg=browser.new_page(viewport={'width':1440,'height':810})
            pg.on('pageerror',lambda e:errors.append(str(e)))
            pg.route('**/src/transport.js',lambda r:r.fulfill(content_type='text/javascript',body=stub))
            pg.route('**/src/runtime.js',lambda r:r.fulfill(content_type='text/javascript',body=assemble()))
            pg.route('**/__bs/image/**',lambda r:r.fulfill(status=404) if '/broken.jpg' in r.request.url else r.fulfill(content_type='image/png',body=png))
            pg.goto(f'http://127.0.0.1:{http.server_port}/')
            pg.wait_for_function('!!window.BSPersonal?.account')
            def open_action(action,identity):
                pg.evaluate('''([a,id])=>{const b=document.createElement('button');b.dataset.k='test-open';b.dataset.act=a;b.dataset.id=id;document.querySelector('#view').append(b);b.click()}''',[action,identity])
            open_action('item','800')
            pg.wait_for_selector('.epGrid .episodeCard')
            pg.wait_for_function('document.querySelector("[data-k=ep-1] img")?.naturalWidth>0')
            original=pg.locator('[data-k=ep-1] img').get_attribute('src')
            pg.wait_for_function('document.querySelector("[data-k=ep-3] .episodeThumb")?.dataset.previewSource==="videoshot"')
            pg.wait_for_function('document.querySelector("[data-k=ep-4] .episodeThumb")?.dataset.previewSource==="videoshot"')
            pg.wait_for_timeout(250)
            assert pg.locator('[data-k=ep-1] img').is_visible()
            assert pg.locator('[data-k=ep-1] img').get_attribute('src')==original
            assert not pg.locator('[data-k=ep-1] .episodeThumb').evaluate('n=>n.style.backgroundImage')
            assert pg.evaluate('shotCalls.every(cid=>!["300","301"].includes(cid))')
            assert pg.locator('[data-k=ep-2] .episodeBadge').inner_text()=='大会员专享'
            assert pg.locator('[data-k=ep-3] .episodeBadge').inner_text()=='限免'
            assert not pg.locator('[data-k=ep-1] .episodeBadge').count()
            assert '大会员专享' in pg.locator('[data-k=ep-2]').get_attribute('aria-label')
            pg.screenshot(path=str(ROOT/'verification/evidence/nov29-episode-metadata.png'))
            open_action('private','shelf')
            pg.wait_for_selector('.shelfCell')
            assert pg.locator('.shelfCell strong').first.inner_text()=='测试番剧 第三季'
            assert pg.locator('.shelfCell .seasonVip').first.inner_text()=='会员'
            assert pg.locator('.shelfCell .seasonVip').first.evaluate('n=>n.offsetWidth<=36&&n.offsetHeight<=18')
            assert pg.locator('.shelfCell .seasonScore').first.inner_text()=='9.3'
            assert not pg.locator('.seasonEpisodes').count()
            long_title='路人超能100 第一次灵能咨询所员工旅游～一场缨心灵的疗愈之旅～（OVA2）'
            pg.evaluate('t=>{rawSeason.title=t;rawSeason.episodes[0].long_title=t;BSDiscovery.invalidate("season")}',long_title)
            open_action('item','800')
            pg.wait_for_function('t=>document.querySelector(".detailFeature h1")?.textContent===t',arg=long_title)
            pg.wait_for_selector('[data-k=collect]')
            assert pg.locator('[data-id="801"] .seasonScore').inner_text()=='9.7'
            assert not pg.locator('[data-id="802"] .seasonScore').count()
            for width,height in [(1280,720),(1440,810),(1920,1080)]:
                pg.set_viewport_size({'width':width,'height':height})
                metrics=pg.locator('.detailFeature .actions').evaluate('''n=>{
                  const buttons=[...n.querySelectorAll('button')],r=n.getBoundingClientRect();
                  return {buttons:buttons.map(b=>{const t=[...b.childNodes].filter(x=>x.nodeType===3&&x.textContent.trim());return {text:b.textContent,lines:t.map(x=>{const range=document.createRange();range.selectNodeContents(x);return range.getClientRects().length}),fits:b.scrollWidth<=b.clientWidth+1,top:b.getBoundingClientRect().top}}),miniFits:[...n.querySelectorAll('.mini')].every(x=>x.getBoundingClientRect().right<=r.right+1)}
                }''')
                assert len(metrics['buttons'])==2,metrics
                assert all(b['fits'] and all(n==1 for n in b['lines']) for b in metrics['buttons']),metrics
                assert abs(metrics['buttons'][0]['top']-metrics['buttons'][1]['top'])<2,metrics
                assert metrics['miniFits'],metrics
                pg.screenshot(path=str(ROOT/f'verification/evidence/117-long-detail-{width}.png'))
            assert not errors,errors
            browser.close()
    finally:http.shutdown();http.server_close()
    return {'officialEpisodeCoversRetained':True,'missingAndFailedCoversUseVideoShot':True,
            'vipAndLimitedFreeBadges':True,'fullShelfTitle':True,'compactVipAndScore':True,
            'movieScoreAndMissingScore':True,'longTitleButtonsSingleLineAtThreeViewports':True,'pageErrors':errors}


if __name__=='__main__':
    result=run();(ROOT/'verification/evidence/nov29-episode-metadata.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(result,ensure_ascii=False))
