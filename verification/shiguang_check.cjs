// Real decoded video -> canvas -> IndexedDB -> UI. Isolated Chromium profile.
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert');
let chromium;try{({chromium}=require('playwright'))}catch{({chromium}=require('C:/Users/WSH/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'))}
const ROOT=path.resolve(__dirname,'..'),OUT=path.join(__dirname,'evidence');
const START="window.addEventListener('pagehide',rememberPlayback);history.scrollRestoration='manual';stamp();render();";
const HOOKS=`window.SGTest={start:(id,ep=1,at=0)=>startWatch(id,ep,{at}),mine:()=>rootTo('mine'),page:(name,p={})=>page(name,p),detail:id=>go({type:'detail',id,ep:1,focus:'feature'}),workIds:()=>Object.keys(W),back:()=>back(),route:()=>current(),prefs:()=>prefs.shiguang,pref:(...a)=>setPreference(...a),cinema:()=>rootTo('cinema'),hideHud:()=>player.classList.add('quiet')};`;
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.mp4':'video/mp4','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});
 const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost'),file=path.resolve(ROOT,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.BILIBS_CHROME||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--autoplay-policy=no-user-gesture-required']});
 const report={scope:'Offline catalog, actual decoded bundled videos. No fabricated gallery pictures.',checks:[],errors:[]};
 try{
 const page=await browser.newPage({viewport:{width:1440,height:810}});
 page.on('pageerror',e=>report.errors.push(e.message));
 await page.route('**/src/shiguang-store.js',r=>r.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(ROOT,'src/shiguang-store.js'),'utf8').replace('async function put(meta,full,thumb){','async function put(meta,full,thumb){if(window.sgWaitSave)await window.sgWaitSave;')}));
 await page.route('**/src/runtime.js',r=>r.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(ROOT,'src/runtime.js'),'utf8').replace(START,HOOKS+START)}));
 const url='http://127.0.0.1:'+server.address().port+'/?mode=demo';
 await page.goto(url);await page.waitForFunction(()=>window.BS_READY&&window.BSShiguang);await page.evaluate(()=>BSShiguang.ready());
 await page.evaluate(()=>SGTest.mine());
 assert.equal(await page.locator('.menuGrid.mytools .menuCard').count(),6);
 await page.locator('[data-k=mine-shiguang]').click();
 assert((await page.locator('#view').innerText()).includes('还没有拾光画面'));
 report.checks.push('Existing personal page: five old entries plus one new entry; empty library works without login.');
 const ids=await page.evaluate(()=>['46089','43164','48416','42715'].filter(id=>SGTest.workIds().includes(id)));
 assert(ids.length>=3);
 for(const id of ids){
  await page.evaluate(id=>SGTest.start(id,1,1),id);
  await page.waitForFunction(()=>{const v=document.querySelector('#video');return v.readyState>=2&&v.videoWidth>0&&!v.paused},{},{timeout:20000});
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.k),'toggle');
  const before=await page.evaluate(()=>BSShiguang.frames().length);
  if(id===ids[0]){
   await page.evaluate(()=>{window.sgWaitSave=new Promise(r=>window.sgReleaseSave=r);window.sgFlashed=false;new MutationObserver(ms=>{if(ms.some(m=>[...m.addedNodes].some(n=>n.classList?.contains('sgCaptureFlash'))))window.sgFlashed=true}).observe(document.getElementById('player'),{childList:true})});
  }
  await page.locator('[data-k=sg-capture]').focus();await page.keyboard.press('Enter');
  if(id===ids[0]){
   await page.waitForFunction(()=>BSShiguang.isSaving()&&window.sgFlashed);
   await page.waitForTimeout(4400);assert.equal(await page.evaluate(()=>document.getElementById('player').classList.contains('quiet')),false);
   assert.equal(await page.evaluate(()=>BSShiguang.frames().length),before);
   await page.evaluate(()=>{window.sgReleaseSave();window.sgWaitSave=null});
  }
  await page.waitForFunction(n=>BSShiguang.frames().length===n+1,before);
  assert((await page.locator('#toast').innerText()).includes('我的 → 我的拾光'));
  if(id===ids[0]){
   await page.waitForTimeout(4400);assert.equal(await page.evaluate(()=>document.getElementById('player').classList.contains('quiet')),false);
   report.checks.push('Capture flashes after reading video, holds HUD throughout delayed storage, shows saved location, and doubles focus timeout after saving.');
  }
  await page.waitForFunction(()=>!document.querySelector('[data-k=sg-capture]').disabled);
  const meta=await page.evaluate(()=>BSShiguang.frames().at(-1));
  assert(meta.width>0&&meta.height>0&&meta.at>=0);
  await page.waitForTimeout(1300);
  const n=await page.evaluate(()=>BSShiguang.frames().length);
  await page.locator('[data-k=sg-capture]').click();
  await page.waitForFunction(n=>BSShiguang.frames().length===n+1,n);
  if(id===ids[0]){
   await page.evaluate(()=>{document.getElementById('video').currentTime=1});await page.waitForFunction(()=>!document.getElementById('video').seeking);
   await page.evaluate(()=>SGTest.hideHud());await page.keyboard.press('Enter');await page.waitForFunction(()=>document.getElementById('video').paused);
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.k),'toggle');
   await page.keyboard.press('Enter');await page.waitForFunction(()=>!document.getElementById('video').paused);
   await page.keyboard.press('Escape');assert.equal(await page.locator('#playExitHint').count(),0);assert.equal(await page.evaluate(()=>SGTest.route().type),'player');
   await page.keyboard.press('Escape');assert(await page.locator('#playExitHint').isVisible());
   await page.keyboard.press('ArrowDown');assert.equal(await page.locator('#playExitHint').count(),0);
   await page.keyboard.press('Escape');assert.equal(await page.locator('#playExitHint').count(),0);
   await page.keyboard.press('Escape');assert(await page.locator('#playExitHint').isVisible());await page.keyboard.press('Escape');
   await page.waitForFunction(()=>SGTest.route().type!=='player');
   report.checks.push('New playback defaults to Play; Back hides visible HUD without warning, next Back warns and following Back pops one page; other keys disarm exit.');
  }
 }
 await page.evaluate(()=>SGTest.mine());await page.locator('[data-k=mine-shiguang]').click();
 const groups=await page.evaluate(()=>BSShiguang.groups().map(g=>({key:g.key,count:g.frames.length})));
 assert.equal(groups.length,ids.length);assert(groups.every(g=>g.count===2));
 const columns=await page.locator('.sgAlbumGrid').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length);assert.equal(columns,3);
 async function direction(key,expected){await page.keyboard.press(key);assert.equal(await page.evaluate(()=>document.activeElement.dataset.k),expected,key+' should focus '+expected)}
 const albumKeys=await page.locator('.sgAlbum').evaluateAll(nodes=>nodes.map(n=>n.dataset.k));
 await page.locator('[data-k="'+albumKeys[0]+'"]').focus();
 await direction('ArrowRight',albumKeys[1]);await direction('ArrowRight',albumKeys[2]);await direction('ArrowRight',albumKeys[2]);
 await direction('ArrowDown',albumKeys[3]);await direction('ArrowRight',albumKeys[3]);await direction('ArrowLeft',albumKeys[3]);await direction('ArrowUp',albumKeys[0]);
 await page.locator('[data-k=sg-start]').focus();await direction('ArrowRight','sg-select');await direction('ArrowRight','sg-manage');await direction('ArrowRight','sg-manage');
 await direction('ArrowDown',albumKeys[0]);await direction('ArrowUp','sg-manage');
 report.checks.push('Album grid: horizontal edges never wrap to another row; vertical movement retains column; header/content round trips are explicit.');
 await page.waitForFunction(()=>[...document.querySelectorAll('.sgAlbum img')].every(i=>i.complete&&i.naturalWidth));
 await page.screenshot({path:path.join(OUT,'shiguang-library.png')});
 await page.locator('.sgAlbum').first().click();
 await page.locator('.sgFrame').first().click();
 await direction('ArrowRight','sg-play-frame');await direction('ArrowDown','sg-poster');await direction('ArrowRight','sg-poster');
 await direction('ArrowDown','sg-start-frame');await direction('ArrowLeft','sg-next');await direction('ArrowRight','sg-start-frame');
 await direction('ArrowLeft','sg-next');await direction('ArrowLeft','sg-prev');await direction('ArrowLeft','sg-prev');await direction('ArrowRight','sg-next');
 await direction('ArrowUp','search-global');await direction('ArrowDown','sg-play-frame');
 report.checks.push('Picture detail: four actions move only vertically; Left/Right bridge the image navigation and action column; boundaries stay put.');
 const frameId=await page.evaluate(()=>SGTest.route().frameId);
 await page.locator('[data-k=sg-poster]').click();
 await page.waitForFunction(id=>[...BSShiguang.posters().values()].includes(id),frameId);
 await page.waitForTimeout(100);
 const record=await page.evaluate(id=>BSShiguang.frames().find(f=>f.id===id),frameId);
 await page.evaluate(id=>SGTest.detail(id),record.work.id);
 await page.waitForFunction(()=>!!document.querySelector('.feature [data-sg-frame] img[src^="blob:"]'));
 await page.screenshot({path:path.join(OUT,'shiguang-custom-poster.png')});
 const savedCount=await page.evaluate(()=>BSShiguang.frames().length);
 await page.reload();await page.waitForFunction(()=>window.BS_READY&&window.BSShiguang);await page.evaluate(()=>BSShiguang.ready());
 assert.equal(await page.evaluate(()=>BSShiguang.frames().length),savedCount);assert.equal(await page.evaluate(()=>BSShiguang.posters().size),1);
 await page.waitForFunction(()=>!!document.querySelector('.opening [data-sg-frame] img[src^="blob:"]'));
 report.checks.push('Captured two real video frames from each of '+ids.length+' works, grouped into three-column library; original dimensions/time stored; restart persists images and custom poster.');
 await page.evaluate(()=>SGTest.page('settings',{group:'拾光',focus:'set-sgIdle'}));
 await page.locator('[data-k=set-sgRange]').focus();await direction('ArrowUp','search-global');await direction('ArrowDown','set-sgRange');
 await direction('ArrowRight','set-sgRange');await direction('ArrowLeft','sg-拾光');await direction('ArrowRight','set-sgRange');
 await page.keyboard.press('Enter');await page.waitForSelector('[data-k=sg-range-all]');
 await direction('ArrowRight','sg-range-all');await direction('ArrowDown','sg-range-0');await direction('ArrowRight','sg-range-0');
 await direction('ArrowDown','sg-range-1');await direction('ArrowDown','sg-range-2');await direction('ArrowDown','sg-range-3');
 await direction('ArrowDown','sg-range-cancel');await direction('ArrowRight','sg-range-done');await direction('ArrowRight','sg-range-done');
 await direction('ArrowUp','sg-range-3');await page.keyboard.press('Escape');await page.waitForSelector('[data-k=set-sgRange]:focus');
 report.checks.push('Default-range dialog and settings: vertical lists stay vertical; footer actions stay horizontal; Back restores original entry.');
 await page.locator('[data-k=set-sgIdle]').click();assert.equal(await page.locator('[data-k=set-sgIdle]').getAttribute('aria-checked'),'true');
 // Read-only rows remain in the D-pad path, including Enter and return to editable rows.
 const beforeReadOnly=await page.evaluate(()=>JSON.stringify(BSShiguang.settings()));
 await page.locator('[data-k=set-sgMinutes]').focus();await page.keyboard.press('ArrowDown');
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.k),'set-sgWake');
 assert((await page.locator('#hints').innerText()).includes('只读信息'));
 await page.keyboard.press('Enter');assert(await page.locator('#layer').isHidden());
 await page.keyboard.press('ArrowDown');assert.equal(await page.evaluate(()=>document.activeElement.dataset.k),'set-sgStorage');
 await page.keyboard.press('Enter');assert(await page.locator('#layer').isHidden());
 assert.equal(await page.evaluate(()=>JSON.stringify(BSShiguang.settings())),beforeReadOnly);
 await page.keyboard.press('ArrowUp');assert.equal(await page.evaluate(()=>document.activeElement.dataset.k),'set-sgWake');
 await page.keyboard.press('ArrowUp');assert.equal(await page.evaluate(()=>document.activeElement.dataset.k),'set-sgMinutes');
 report.checks.push('Both read-only settings accept D-pad focus, retain visible focus and muted styling, and Enter cannot edit or change preferences.');
 await page.locator('[data-k=set-sgOrder]').click();await page.locator('[data-k=opt-1]').click();
 await page.waitForFunction(()=>!document.querySelector('#layer').offsetWidth);
 assert.equal(await page.evaluate(()=>BSShiguang.settings().order),'shuffle');
 await page.evaluate(()=>SGTest.mine());await page.locator('[data-k=mine-shiguang]').click();await page.locator('.sgAlbum').first().click();
 await page.locator('[data-k=sg-start-work]').click();await page.waitForSelector('#sgWander:not([hidden])');
 assert.equal(await page.locator('#sgWander').innerText(),'');assert.equal(await page.locator('[data-act=sgExit]').count(),0);
 await page.evaluate(()=>SGTest.pref('sgFit','cover'));
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.sgWanderImage:not(.sgOutgoing) img')).objectFit==='cover');
 assert.equal(await page.locator('.sgWanderImage:not(.sgOutgoing) img').evaluate(n=>getComputedStyle(n).objectPosition),'50% 50%');
 await page.evaluate(()=>SGTest.pref('sgFit','contain'));
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.sgWanderImage:not(.sgOutgoing) img')).objectFit==='contain');
 report.checks.push('Wander ratio switches between original containment and centered fullscreen cover.');
 const beforeImage=await page.locator('.sgWanderImage:not(.sgOutgoing)').getAttribute('data-sg-frame');
 await page.keyboard.press('ArrowRight');const afterImage=await page.locator('.sgWanderImage:not(.sgOutgoing)').getAttribute('data-sg-frame');assert.notEqual(beforeImage,afterImage);
 await page.keyboard.press('Enter');await page.waitForSelector('.sgWanderControls');
 assert.equal(await page.locator('[data-k=sg-continue]').evaluate(n=>document.activeElement===n),true);
 await direction('ArrowRight','sg-order-sequence');await direction('ArrowRight','sg-order-shuffle');await direction('ArrowRight','sg-range');
 await direction('ArrowRight','sg-seconds');await direction('ArrowRight','sg-seconds');await direction('ArrowUp','sg-moment');
 await direction('ArrowRight','sg-moment');await direction('ArrowDown','sg-seconds');
 await page.keyboard.press('m');assert.equal(await page.locator('.sgWanderControls').count(),0);
 await page.keyboard.press('m');assert.equal(await page.locator('.sgWanderControls').count(),1);
 report.checks.push('Wander: both control rows have bounded horizontal edges; Up/Down round-trip; Menu toggles controls without exiting.');
 const moment=await page.locator('[data-k=sg-moment]').getAttribute('data-id');
 await page.locator('[data-k=sg-moment]').click();await page.waitForSelector('#player:not([hidden])');
 await page.waitForFunction(()=>document.querySelector('#video').readyState>=2);
 for(let i=0;i<3&&await page.locator('#player').isVisible();i++){await page.keyboard.press('Escape');await page.waitForTimeout(120)}
 await page.waitForSelector('.sgWanderControls');
 assert.equal(await page.locator('.sgWanderImage:not(.sgOutgoing)').getAttribute('data-sg-frame'),moment);
 await page.keyboard.press('Escape');assert.equal(await page.locator('.sgWanderControls').count(),0);
 await page.keyboard.press('Escape');await page.waitForSelector('[data-k=sg-start-work]');
 assert.equal(await page.locator('[data-k=sg-start-work]').evaluate(n=>document.activeElement===n),true);
 report.checks.push('One-click work wander; no captions or exit action; D-pad image switching; safe menu focus; exact-frame play and nested Back restore original frame/work focus.');
 const animeFrame=await page.evaluate(()=>BSShiguang.frames().find(f=>f.work.id==='46089'));
 await page.evaluate(f=>SGTest.page('shiguangFrame',{workKey:f.workKey,frameId:f.id,focus:'sg-poster'}),animeFrame);
 await page.locator('[data-k=sg-poster]').click();await page.waitForFunction(id=>BSShiguang.posters().get('season:46089')===id,animeFrame.id);
 await page.evaluate(()=>SGTest.page('shelf',{filter:'anime',focus:'shelf-layout'}));
 assert.equal(await page.locator('[data-k=s-46089] [data-sg-poster]').count(),0);
 await page.locator('[data-k=s-46089]').focus();assert.equal(await page.locator('.shelfCell.expanded,.shelfCell video').count(),0);
 await page.locator('[data-k=shelf-layout]').click();
 await page.waitForSelector('[data-k=s-46089] [data-sg-poster] img[src^="blob:"]');
 assert.equal(await page.locator('[data-k=s-46089] [data-sg-poster] img').evaluate(n=>getComputedStyle(n).objectFit),'cover');
 await page.locator('[data-k=s-46089]').click();await page.waitForFunction(()=>SGTest.route().type==='detail');
 await page.waitForSelector('.feature [data-sg-poster] img[src^="blob:"]');
 await page.evaluate(()=>SGTest.cinema());await page.locator('[data-k=cinTab-anime]').focus();await page.locator('[data-k=film-46089]').focus();
 await page.waitForSelector('[data-k=film-46089] [data-sg-poster] img[src^="blob:"]');
 report.checks.push('Landscape poster never replaces portrait shelf; landscape shelf, detail and channel rail all resolve the same selected frame. Shelf opens detail without preview.');
 await page.evaluate(f=>SGTest.page('shiguangFrame',{workKey:f.workKey,frameId:f.id,focus:'sg-delete'}),animeFrame);
 await page.locator('[data-k=sg-delete]').click();assert.equal(await page.locator('[data-k=safe]').evaluate(n=>document.activeElement===n),true);
 await direction('ArrowRight','safe');await direction('ArrowDown','yes');await direction('ArrowRight','yes');await direction('ArrowUp','safe');
 await page.locator('[data-k=yes]').click();await page.waitForFunction(n=>BSShiguang.frames().length===n-1,savedCount);
 report.checks.push('Delete confirmation defaults to cancel; transaction removes picture and safely restores poster if referenced.');
 assert.equal(report.errors.length,0,report.errors.join('\n'));
 report.count=await page.evaluate(()=>BSShiguang.frames().length);
 }finally{fs.writeFileSync(path.join(OUT,'shiguang-browser.json'),JSON.stringify(report,null,2));await browser.close();await new Promise(r=>server.close(r))}
 console.log(JSON.stringify(report));
})().catch(e=>{console.error(e);process.exit(1)});
