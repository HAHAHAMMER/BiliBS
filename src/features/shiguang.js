// 拾光: local video frames, per-work artwork and a foreground-only picture player.
{
  const sgStore=window.BSShiguangStore;
  const sgDefaults={order:'sequence',seconds:20,scope:'all',works:[],fit:'contain',idle:false,minutes:5};
  const sgPrefs=Object.assign({},sgDefaults,prefs.shiguang||{});
  if(!['sequence','shuffle'].includes(sgPrefs.order))sgPrefs.order='sequence';
  if(![10,20,30,60].includes(sgPrefs.seconds))sgPrefs.seconds=20;
  if(![3,5,10,15,30].includes(sgPrefs.minutes))sgPrefs.minutes=5;
  sgPrefs.works=Array.isArray(sgPrefs.works)?sgPrefs.works.filter(x=>typeof x==='string'):[];
  if(!['contain','cover'].includes(sgPrefs.fit))sgPrefs.fit='contain';
  sgPrefs.idle=sgPrefs.idle===true;prefs.shiguang=sgPrefs;
  let sgFrames=[],sgPosters=new Map(),sgReady=false,sgError='',sgBusy=false,sgDeleting=[],sgForeground=true,sgLoad;
  let sgLastInput=performance.now(),sgLastRoute,sgRun,sgDecode=0,sgObserving=false;
  const sgUrls=new Map(),sgImageQueue=[],sgArtOwners=new Map(),sgTitleOwners=new Map(),sgRecords=new Map();
  const sgRuns=new Map(),sgPageNames=new Set(['shiguang','shiguangWork','shiguangFrame','shiguangWander']);
  const sgPane=document.createElement('section');sgPane.id='sgWander';sgPane.hidden=true;sgPane.setAttribute('aria-label','光影漫游');$('tv').append(sgPane);
  const sgKey=w=>w?((w.kind!=='video'&&(w.seasonId||W[w.id]))?'season:'+String(w.seasonId||w.id):'video:'+String(w.bvid||w.aid||w.id)):'';
  const sgNormal=u=>typeof u==='string'?u.split('@')[0]:'';
  function sgRegister(w){
    if(!w||w.kind==='live'||!w.id)return;
    const key=sgKey(w);sgRecords.set(key,w);
    for(const url of [w.cover,w.wide,w.still,w.hero,w.channelHero])if(url){const u=sgNormal(url),prev=sgArtOwners.get(u);sgArtOwners.set(u,prev!==undefined&&prev!==key?null:key)}
    const old=sgTitleOwners.get(w.title);if(w.title)sgTitleOwners.set(w.title,old!==undefined&&old!==key?null:key);
  }
  Object.values(W).concat(Object.values(V)).forEach(sgRegister);
  function sgGroups(){const map=new Map();for(const f of sgFrames){let g=map.get(f.workKey);if(!g){g={key:f.workKey,work:f.work,frames:[],recent:0};map.set(g.key,g)}g.frames.push(f);if(f.created>g.recent){g.recent=f.created;g.work=f.work}}
    for(const g of map.values())g.frames.sort((a,b)=>(a.episode||1)-(b.episode||1)||a.at-b.at||a.created-b.created);
    return [...map.values()].sort((a,b)=>b.recent-a.recent||a.key.localeCompare(b.key));
  }
  const sgFind=id=>sgFrames.find(f=>f.id===id);
  const sgGroup=key=>sgGroups().find(g=>g.key===key);
  const sgLocation=f=>[f.episodeLabel||(f.work.kind==='video'?(f.episode>1?'P'+f.episode:'正片'):f.work.kind==='movie'?'正片':'第 '+f.episode+' 集'),clock(f.at)].filter(Boolean).join(' · ');
  const sgRangeText=()=>sgPrefs.scope==='all'?'全部作品':sgPrefs.works.length===1?(sgGroup(sgPrefs.works[0])?.work.title||'所选作品'):sgPrefs.works.length+' 部作品';
  const sgOrderText=()=>sgPrefs.order==='shuffle'?'乱序':'顺序';
  function sgSavePrefs(){prefs.shiguang=sgPrefs;storePrefs();sgLastInput=performance.now()}
  function sgRevoke(id){for(const [key,row] of sgUrls)if(key.startsWith(id+':')){if(row.url)URL.revokeObjectURL(row.url);sgUrls.delete(key)}}
  async function sgReload(){
    const [frames,posters]=await Promise.all([sgStore.all('frames'),sgStore.all('posters')]);
    sgFrames=frames.filter(f=>f.id&&f.workKey&&f.work?.title&&Number.isFinite(f.at));sgPosters=new Map(posters.map(p=>[p.workKey,p.frameId]));sgReady=true;sgError='';
    for(const f of sgFrames)sgRegister(f.work);
  }
  function sgLoadLibrary(){if(sgLoad)return sgLoad;sgLoad=sgReload().catch(e=>{sgError=e.message||'图库无法打开'}).finally(()=>{sgLoad=null;if(sgPageNames.has(current().name)||current().root==='mine'||sgPosters.size&&current().type!=='player')redraw(document.activeElement?.dataset.k||current().focus);else sgObserve()});return sgLoad}
  function sgURL(id,small){
    const key=id+':'+(small?'small':'full');if(sgUrls.has(key)){const r=sgUrls.get(key);r.used=Date.now();return r.promise}
    const row={used:Date.now(),url:null};row.promise=sgStore.picture(id,small).then(blob=>{if(!blob)throw Error('画面文件已不存在');row.url=URL.createObjectURL(blob);return row.url}).catch(e=>{sgUrls.delete(key);throw e});sgUrls.set(key,row);return row.promise;
  }
  function sgTrim(){
    const visible=new Set([...document.querySelectorAll('[data-sg-frame]')].filter(n=>{const r=n.getBoundingClientRect();return r.width&&r.bottom>-250&&r.top<innerHeight+250}).map(n=>n.dataset.sgFrame+':'+(n.dataset.sgSmall==='1'?'small':'full')));
    for(const small of [true,false]){const suffix=small?':small':':full',limit=small?72:8,rows=[...sgUrls].filter(([k])=>k.endsWith(suffix)).sort((a,b)=>a[1].used-b[1].used);let size=rows.length;
      for(const [key,row] of rows)if(size>limit&&!visible.has(key)&&row.url){
        URL.revokeObjectURL(row.url);sgUrls.delete(key);size--;
        for(const box of document.querySelectorAll('[data-sg-frame]'))if(box.dataset.sgFrame+':'+(box.dataset.sgSmall==='1'?'small':'full')===key){
          const img=box.querySelector('img');if(img){img.removeAttribute('src');img.hidden=true}delete box.dataset.sgLoaded;box.classList.remove('sgLocalArt');box.style.removeProperty('--sg-picture');sgObserver.observe(box);
        }
      }
    }
  }
  function sgPicture(id,cls='sgPhoto',small=true,extra=''){return '<span class="'+cls+'" data-sg-frame="'+esc(id)+'" data-sg-small="'+(small?'1':'0')+'" '+extra+'><img alt="" hidden decoding="async"><span class="sgPhotoMissing" hidden>画面暂不可用</span></span>'}
  async function sgShowPicture(box){
    const id=box.dataset.sgFrame,small=box.dataset.sgSmall==='1';box.dataset.sgPending='1';
    try{
      const url=await sgURL(id,small);if(!box.isConnected||box.dataset.sgFrame!==id)return;
      let img=box.querySelector('img');if(!img){img=document.createElement('img');img.alt='';box.append(img)}
      // Network enrichment can update official art; this local choice always wins.
      img.dataset.wideReady='1';if(img.getAttribute('src')!==url)img.src=url;img.hidden=false;box.dataset.sgLoaded=id;
      box.style.setProperty('--sg-picture','url('+JSON.stringify(url)+')');box.classList.add('sgLocalArt');
      const missing=box.querySelector('.missing,.sgPhotoMissing');if(missing)missing.hidden=true;
      const feature=box.closest('.feature'),scene=box.closest('.cinScene');
      if(feature)feature.style.setProperty('--feature-art','url('+JSON.stringify(url)+')');
      if(scene)scene.style.setProperty('--backdrop','url('+JSON.stringify(url)+')');
      if(box.matches('.sgWanderImage'))setTimeout(()=>{if(box.isConnected)sgPane.querySelector('.sgOutgoing')?.remove()},prefs.reduced?0:280);
    }catch(e){if(box.isConnected){const n=box.querySelector('.sgPhotoMissing');if(n)n.hidden=false;box.dataset.sgFailed='1';if(box.matches('.sgWanderImage')&&sgRun){sgRun.failed||=new Set();sgRun.failed.add(id);sgRun.queue=sgRun.queue.filter(x=>!sgRun.failed.has(x));sgRun.source=sgRun.source.filter(x=>!sgRun.failed.has(x));sgRun.index=0;sgDrawWander()}}}
    finally{delete box.dataset.sgPending;sgTrim()}
  }
  const sgObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting&&!e.target.dataset.sgQueued){sgObserver.unobserve(e.target);e.target.dataset.sgQueued='1';sgImageQueue.push(e.target)}sgPump()},{rootMargin:'250px'});
  function sgPump(){while(sgDecode<3&&sgImageQueue.length){const box=sgImageQueue.shift();delete box.dataset.sgQueued;if(!box.isConnected||box.dataset.sgPending)continue;const r=box.getBoundingClientRect();if(r.bottom < -300||r.top>innerHeight+300){sgObserver.observe(box);continue}sgDecode++;sgShowPicture(box).finally(()=>{sgDecode--;sgPump()})}}
  function sgApplyPosters(){
    for(const box of view.querySelectorAll('[data-art]')){
      if(['episode','episodeThumb','user-face','author','avatar','room'].includes(box.dataset.art))continue;
      const identity=box.dataset.seasonArt||box.closest('.cinScene')?.dataset.scene||box.closest('[data-id]')?.dataset.id||box.closest('.feature')?.querySelector('.actions [data-id]')?.dataset.id||box.closest('[data-work]')?.dataset.work;
      const work=W[identity]||V[identity],key=work?sgKey(work):box.dataset.sgOwner;
      const frame=sgFind(sgPosters.get(key));
      if(!frame&&!box.dataset.sgPoster)continue;
      const rect=box.getBoundingClientRect();if(!rect.width||!rect.height)continue;
      const portrait=box.matches('.vertical,.shelfPoster.portrait')||!!box.closest('.portraitGrid,.portraitCinema')||rect.width<rect.height;
      const match=frame&&((frame.width<frame.height)===portrait);
      if(!match){
        if(box.dataset.sgPoster){
          delete box.dataset.sgPoster;delete box.dataset.sgFrame;delete box.dataset.sgLoaded;delete box.dataset.sgFailed;
          box.classList.remove('sgLocalArt');box.style.removeProperty('--sg-picture');
          const img=box.querySelector('img');if(img){delete img.dataset.wideReady;if(box.dataset.sgOfficial)img.src=box.dataset.sgOfficial;else img.removeAttribute('src');img.hidden=!box.dataset.sgOfficial;}
        }
        continue;
      }
      if(box.dataset.sgPoster===frame.id)continue;
      const img=box.querySelector('img');if(!box.dataset.sgPoster)box.dataset.sgOfficial=img?.getAttribute('src')||'';
      box.dataset.sgPoster=frame.id;box.dataset.sgFrame=frame.id;box.dataset.sgSmall=['feature','cinema','spotlight','still','episode-art'].includes(box.dataset.art)?'0':'1';
      delete box.dataset.sgLoaded;delete box.dataset.sgFailed;
      if(img){img.removeAttribute('src');img.hidden=true;}
    }
  }
  function sgObserve(){
    sgApplyPosters();sgObserver.disconnect();for(const box of document.querySelectorAll('[data-sg-frame]'))if(!box.dataset.sgPending&&!box.dataset.sgFailed&&!box.dataset.sgQueued){if(box.dataset.sgLoaded!==box.dataset.sgFrame)sgObserver.observe(box);else{
      const row=sgUrls.get(box.dataset.sgFrame+':'+(box.dataset.sgSmall==='1'?'small':'full')),img=box.querySelector('img');if(row?.url&&img){img.dataset.wideReady='1';if(img.getAttribute('src')!==row.url)img.src=row.url;img.hidden=false}
    }}
  }
  const sgPaint=paint;
  paint=function(container,url,title,cls,owner){
    const markup=sgPaint(container,url,title,cls,owner);
    if(['episode','episodeThumb','user-face','author','avatar','room'].includes(container))return markup;
    const key=(W[owner]||V[owner])?sgKey(W[owner]||V[owner]):sgArtOwners.get(sgNormal(url))||sgTitleOwners.get(title);
    return key?markup.replace('<span ','<span data-sg-owner="'+esc(key)+'" '):markup;
  };
  // Newly loaded cards and hero changes use the same local-art resolver.
  const sgMutation=new MutationObserver(()=>{if(sgObserving)return;sgObserving=true;queueMicrotask(()=>{sgObserving=false;sgObserve()})});
  sgMutation.observe(view,{childList:true,subtree:true});
  document.addEventListener('load',e=>{const box=e.target.closest?.('[data-sg-loaded]');if(box)sgObserve()},true);
  scheduleShelfPreview=function(){stopShelfPreview()};
  const sgMine=mineScreen;
  mineScreen=function(){const html=sgMine(),entry=b('mine-shiguang','mytools1','sgLibrary','',tinyMark('folders')+'<span>我的拾光</span><small>'+sgGroups().length+' 部</small>','menuCard');return html.replace(/(<div class="menuGrid mytools">)([\s\S]*?)(<\/div>)/,(_,a,body,end)=>a+body+entry+end)};
  Object.assign(labels,{shiguang:'我的拾光',shiguangWork:'作品拾光集',shiguangFrame:'拾光画面',shiguangWander:'光影漫游'});
  settingGroups.splice(settingGroups.indexOf('存储'),0,'拾光');
  Object.assign(prefLabels,{sgOrder:'默认播放次序',sgSeconds:'每幅停留',sgMinutes:'闲置等待时间',sgFit:'海报显示比例'});
  Object.assign(prefOpts,{sgOrder:[['sequence','顺序'],['shuffle','乱序']],sgSeconds:[10,20,30,60].map(n=>[n,n+' 秒']),sgMinutes:[3,5,10,15,30].map(n=>[n,n+' 分钟']),sgFit:[['contain','原始比例'],['cover','铺满全屏']]});
  function sgSyncPrefs(){prefs.sgOrder=sgPrefs.order;prefs.sgSeconds=sgPrefs.seconds;prefs.sgMinutes=sgPrefs.minutes;prefs.sgFit=sgPrefs.fit}sgSyncPrefs();
  const sgSetPref=setPreference;setPreference=function(key,value){const field={sgOrder:'order',sgSeconds:'seconds',sgMinutes:'minutes',sgFit:'fit'}[key];if(!field){sgSetPref(key,value);return}sgPrefs[field]=value;sgSyncPrefs();sgSavePrefs();if(current().name==='shiguangWander')sgDrawWander(current().focus);else redraw(current().focus)};
  const sgSettings=settingsScreen;
  settingsScreen=function(s){if(s.group!=='拾光')return sgSettings(s);
    const navs=settingGroups.map((g,i)=>b('sg-'+g,'sg'+i,'settingGroup',g,g,'sideTab','aria-selected="'+(g==='拾光')+'"')).join('');
    const rows=[settingLine('sgRange',0,'sgDefaultRange','','默认漫游范围',sgRangeText()),settingLine('sgOrder',1,'pref','sgOrder','默认播放次序',sgOrderText()),settingLine('sgSeconds',2,'pref','sgSeconds','每幅停留',sgPrefs.seconds+' 秒'),
      settingLine('sgFit',3,'pref','sgFit','海报显示比例',sgPrefs.fit==='cover'?'铺满全屏':'原始比例'),
      b('set-sgIdle','set4','sgIdle','', '<span><i class="sgCheck '+(sgPrefs.idle?'on':'')+'" aria-hidden="true">'+(sgPrefs.idle?'✓':'')+'</i>闲置后自动漫游</span><strong>'+(sgPrefs.idle?'已开启':'关闭')+'</strong>','settingLine','role="checkbox" aria-checked="'+sgPrefs.idle+'"'),
      b('set-sgMinutes','set5','pref','sgMinutes','<span>闲置等待时间</span><strong>'+sgPrefs.minutes+' 分钟　›</strong>','settingLine',sgPrefs.idle?'':'disabled'),
      b('set-sgWake','set6','sgReadOnly','','<span>前台阻止系统屏保</span><strong>始终启用</strong>','settingLine sgReadOnly','aria-disabled="true" aria-label="前台阻止系统屏保，始终启用，只读"'),
      b('set-sgStorage','set7','sgReadOnly','','<span>本机拾光占用</span><strong>'+(sgFrames.reduce((n,f)=>n+(Number(f.bytes)||0),0)/1048576).toFixed(1)+' MB · '+sgFrames.length+' 幅</strong>','settingLine sgReadOnly','aria-disabled="true" aria-label="本机拾光占用，只读"')];
    return wrap(top('设置')+'<div class="settingSplit"><div class="settingNav">'+navs+'</div><section class="settingsPane"><h2>拾光</h2>'+rows.join('')+(sgPrefs.idle?'<p class="sgSettingHint">无操作时按默认设置进入漫游；播放或暂停视频时不触发。</p>':'')+'</section></div>');
  };
  function sgState(){return !sgReady?sgError?'<div class="stateNote"><span>'+esc(sgError)+'</span>'+b('sg-retry','sgState','sgRetry','','重试','secondary')+'</div>':empty('正在打开拾光集…'):''}
  function sgButton(k,row,act,id,label,cls='secondary',attrs=''){return b(k,row,act,id,label,cls,attrs)}
  function sgAlbums(s){
    const groups=sgGroups(),selection=new Set(s.selection||[]),mode=s.selectMode||s.manage;
    const primary=sgButton('sg-start','sgHead',s.selectMode?'sgPlaySelected':'sgStartDefault','',s.selectMode?'漫游所选':'开始漫游','cta',groups.length&&(!s.selectMode||selection.size)?'':'disabled');
    const tools=primary+sgButton('sg-select','sgHead','sgSelectMode','',s.selectMode?'取消':'选择作品')+sgButton('sg-manage','sgHead','sgManage','',s.manage?'完成':'管理','textBtn');
    const head=top('我的拾光',tools).replace('class="pageBar"','class="pageBar sgPageBar"');
    if(!sgReady)return wrap(head+sgState());
    if(!groups.length)return wrap(head+empty('还没有拾光画面','<p>播放时选择「拾光」，把喜欢的瞬间留下来。</p>'));
    const status='<div class="sgLibraryLine"><span>'+groups.length+' 部作品 · '+sgFrames.length+' 幅画面</span>'+(mode?sgButton('sg-all','sgChoice','sgSelectAll','',selection.size===groups.length?'取消全选':'全选','textBtn'):'<span>'+esc(sgRangeText())+'　'+sgOrderText()+' · '+sgPrefs.seconds+' 秒</span>')+'</div>';
    const items=groups.map((g,i)=>{const f=sgFind(sgPosters.get(g.key))||g.frames.slice().sort((a,b)=>b.created-a.created)[0];return sgButton('sg-work-'+i,'sgWorks'+Math.floor(i/3),'sgWork',g.key,sgPicture(f.id,'sgPhoto sgAlbumArt')+(mode?'<i class="sgSelected '+(selection.has(g.key)?'on':'')+'">'+(selection.has(g.key)?'✓':'')+'</i>':'')+'<strong>'+esc(g.work.title)+'</strong><small>'+g.frames.length+' 幅画面</small>','sgAlbum')}).join('');
    return wrap(head+status+'<div class="sgAlbumGrid">'+items+'</div>'+(s.manage?'<div class="sgBulk">'+sgButton('sg-delete-selected','sgBulk','sgDeleteSelected','','删除所选作品画面','secondary',selection.size?'':'disabled')+'</div>':''));
  }
  function sgWorkPage(s){const g=sgGroup(s.workKey),mode=s.manage,selection=new Set(s.selection||[]);
    if(!sgReady)return wrap(top('作品拾光集')+sgState());
    if(!g)return wrap(top('作品拾光集')+empty('这部作品还没有拾光画面'));
    const tools=sgButton('sg-start-work','sgHead','sgStartWork',g.key,'开始漫游','cta')+sgButton('sg-manage','sgHead','sgManage','',mode?'完成':'管理','textBtn');
    const line='<div class="sgLibraryLine"><span>'+g.frames.length+' 幅画面</span>'+(mode?sgButton('sg-all','sgChoice','sgSelectAll','','全选','textBtn'):'<span>'+sgOrderText()+' · '+sgPrefs.seconds+' 秒</span>')+'</div>';
    const body=g.frames.map((f,i)=>sgButton('sg-frame-'+f.id,'sgFrames'+Math.floor(i/3),'sgFrame',f.id,sgPicture(f.id)+(sgPosters.get(g.key)===f.id?'<i class="sgPosterBadge">作品海报</i>':'')+(mode?'<i class="sgSelected '+(selection.has(f.id)?'on':'')+'">'+(selection.has(f.id)?'✓':'')+'</i>':'')+'<strong>'+esc(sgLocation(f))+'</strong>','sgFrame')).join('');
    return wrap(top(g.work.title,tools).replace('class="pageBar"','class="pageBar sgPageBar"')+line+'<div class="sgFrameGrid">'+body+'</div>'+(mode?'<div class="sgBulk">'+sgButton('sg-delete-selected','sgBulk','sgDeleteSelected','','删除所选画面','secondary',selection.size?'':'disabled')+'</div>':''));
  }
  function sgFramePage(s){const f=sgFind(s.frameId);if(!sgReady)return wrap(top('拾光画面')+sgState());if(!f)return wrap(top('拾光画面')+empty('画面已被删除'));
    const list=sgGroup(f.workKey)?.frames||[],i=list.findIndex(x=>x.id===f.id),on=sgPosters.get(f.workKey)===f.id;
    return wrap('<div class="sgFrameDetail"><div><div class="sgOriginal">'+sgPicture(f.id,'sgPhoto',false)+'</div><div class="sgFrameNav">'+sgButton('sg-prev','sgFrameNav','sgStepFrame','-1','‹ 上一幅','textBtn')+'<span>'+(i+1)+' / '+list.length+'</span>'+sgButton('sg-next','sgFrameNav','sgStepFrame','1','下一幅 ›','textBtn')+'</div></div><section class="sgFrameInfo"><h1>'+esc(f.work.title)+'</h1><p>'+esc(f.episodeLabel||((f.work.kind==='movie')?'正片':'第 '+f.episode+' 集'))+'</p><strong>'+clock(f.at)+'</strong><small>'+f.width+' × '+f.height+'</small>'+sgButton('sg-play-frame','sgFrameAction0','sgPlayFrame',f.id,'▶ 从 '+clock(f.at)+' 播放','textBtn')+sgButton('sg-poster','sgFrameAction1','sgPoster',f.id,on?'恢复官方海报':'设为作品海报','textBtn')+sgButton('sg-start-frame','sgFrameAction2','sgStartFrame',f.id,'从这幅开始漫游','textBtn')+sgButton('sg-delete','sgFrameAction3','sgDelete',f.id,'删除画面','textBtn')+'</section></div>');
  }
  const sgSubPage=subPage;subPage=function(s){if(s.name==='shiguang')return sgAlbums(s);if(s.name==='shiguangWork')return sgWorkPage(s);if(s.name==='shiguangFrame')return sgFramePage(s);return sgSubPage(s)};
  function sgQueue(keys){return sgGroups().filter(g=>keys.includes(g.key)).flatMap(g=>g.frames.map(f=>f.id))}
  function sgShuffle(ids){const out=ids.slice();for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}return out}
  function sgArrange(ids){return sgPrefs.order==='shuffle'?sgShuffle(ids):ids.slice()}
  function sgStart(keys,startId,automatic=false){
    const ids=sgQueue(keys);if(!ids.length){if(!automatic)notice('所选作品还没有可用画面');return}
    const run={id:'sg'+Date.now()+'-'+Math.random().toString(36).slice(2),keys:keys.slice(),source:ids,queue:sgArrange(ids),index:0,menu:false,paused:false,auto:automatic,timer:null,epoch:0};
    if(startId&&run.queue.includes(startId)){const i=run.queue.indexOf(startId);run.queue=run.queue.slice(i).concat(run.queue.slice(0,i))}
    sgRuns.set(run.id,run);while(sgRuns.size>4){const old=sgRuns.keys().next().value;clearTimeout(sgRuns.get(old).timer);sgRuns.delete(old)}
    go({type:'page',name:'shiguangWander',runId:run.id,workKeys:keys.slice(),frameId:run.queue[0],focus:'sg-image'});
  }
  function sgDefaultKeys(){return sgPrefs.scope==='all'?sgGroups().map(g=>g.key):sgPrefs.works}
  function sgCurrentRun(s=current()){
    let run=sgRuns.get(s.runId);if(!run){const ids=sgQueue(s.workKeys||sgDefaultKeys());if(!ids.length)return null;run={id:s.runId,keys:s.workKeys||sgDefaultKeys(),source:ids,queue:sgArrange(ids),index:0,menu:false,paused:false,epoch:0};const ix=run.queue.indexOf(s.frameId);if(ix>=0)run.index=ix;sgRuns.set(run.id,run)}return run;
  }
  function sgDrawWander(target){
    if(current().name!=='shiguangWander')return;const run=sgCurrentRun();if(!run||!run.queue.length){
      if(run?.auto){sgLastInput=performance.now();history.back();return}
      sgPane.innerHTML='<div class="sgWanderEmpty">'+empty('没有可播放的拾光画面','<p>按返回回到拾光集。</p>')+'</div>';return}
    clearTimeout(run.timer);sgRun=run;const frame=sgFind(run.queue[run.index]);if(!frame){sgStep(1);return}current().frameId=frame.id;
    const prior=sgPane.querySelector('.sgWanderImage:not(.sgOutgoing)'),image=sgPicture(frame.id,'sgPhoto sgWanderImage',false);const controls=run.menu?'<div class="sgWanderControls"><div class="sgNow"><div><h1>'+esc(frame.work.title)+'</h1><p>'+esc(sgLocation(frame))+'</p></div>'+sgButton('sg-moment','sgWanderTop','sgPlayMoment',frame.id,'▶ 从 '+clock(frame.at)+' 播放影片','cta')+'</div><div class="sgWanderTools">'+sgButton('sg-continue','sgWanderTools','sgContinue','','▶ 继续漫游')+'<div class="sgOrderButtons">'+['sequence','shuffle'].map((v,i)=>sgButton('sg-order-'+v,'sgWanderTools','sgOrder',v,i?'乱序':'顺序','secondary'+(sgPrefs.order===v?' chosen':''),'aria-pressed="'+(sgPrefs.order===v)+'"')).join('')+'</div>'+sgButton('sg-range','sgWanderTools','sgWanderRange','','范围 · '+(run.keys.length===sgGroups().length?'全部作品':run.keys.length===1?esc(sgGroup(run.keys[0])?.work.title||'本作品'):run.keys.length+' 部作品'))+sgButton('sg-seconds','sgWanderTools','pref','sgSeconds',sgPrefs.seconds+' 秒')+'</div><div class="sgWanderHints">返回 收起操作　 再次返回 退出漫游</div></div>':sgButton('sg-image','sgImage','sgWanderMenu','','','sgImageButton','aria-label="查看作品信息与漫游操作"');
    sgPane.innerHTML=image+controls;
    const fresh=sgPane.querySelector('.sgWanderImage');
    if(prior&&prior.dataset.sgFrame===frame.id&&prior.dataset.sgLoaded)fresh.replaceWith(prior);
    else if(prior?.dataset.sgLoaded){prior.classList.add('sgOutgoing');prior.removeAttribute('data-sg-frame');prior.removeAttribute('data-sg-loaded');sgPane.prepend(prior)}
    sgPane.classList.toggle('sgControlsOpen',run.menu);sgPane.classList.toggle('sgFill',sgPrefs.fit==='cover');sgPane.dataset.run=run.id;sgObserve();focusStructureVersion++;
    focus(target|| (run.menu?'sg-continue':'sg-image'),false);
    // Retain only compressed neighboring pictures; only visible images are decoded.
    if(run.source.length>1)for(const delta of [-1,1])sgURL(run.queue[(run.index+delta+run.queue.length)%run.queue.length],false).catch(()=>{});
    if(!run.menu&&!run.paused&&!document.hidden&&sgForeground)run.timer=setTimeout(()=>sgStep(1),sgPrefs.seconds*1000);
  }
  function sgStep(delta){const run=sgRun;if(!run||current().name!=='shiguangWander')return;
    run.queue=run.queue.filter(id=>sgFind(id));run.source=run.source.filter(id=>sgFind(id));if(!run.queue.length){sgDrawWander();return}
    if(delta>0&&run.index>=run.queue.length-1&&sgPrefs.order==='shuffle'){const last=run.queue.at(-1);run.queue=sgShuffle(run.source);if(run.queue.length>1&&run.queue[0]===last)[run.queue[0],run.queue[1]]=[run.queue[1],run.queue[0]];run.index=0}else run.index=(run.index+delta+run.queue.length)%run.queue.length;
    sgDrawWander();
  }
  const sgRender=render;render=function(){
    const s=current();if(s!==sgLastRoute){sgLastRoute=s;sgLastInput=performance.now()}
    if(s.name==='shiguangWander'){
      stopShelfPreview();stopWatch();player.hidden=true;$('shell').hidden=true;sgPane.hidden=false;
      if(sgRun&&sgRun.id!==s.runId)clearTimeout(sgRun.timer);sgDrawWander();return;
    }
    if(sgRun){clearTimeout(sgRun.timer);sgRun.paused=true;sgRun.menu=true;sgRun=null}
    sgPane.hidden=true;sgPane.replaceChildren();sgRender();sgObserve();
  };
  const sgBack=back;back=function(){const s=current();sgLastInput=performance.now();if(s.name==='shiguangWander'&&!overlay){const run=sgCurrentRun();if(run?.menu){run.menu=false;run.paused=false;sgDrawWander();return}}
    if(sgPageNames.has(s.name)&&(s.manage||s.selectMode)&&!overlay){const target=s.manage?'sg-manage':'sg-select';s.manage=false;s.selectMode=false;s.selection=[];redraw(target);return}sgBack();
  };
  function sgMenu(){const run=sgCurrentRun();if(!run)return;run.menu=true;run.paused=true;sgDrawWander()}
  document.addEventListener('keydown',e=>{
    if(current().name!=='shiguangWander'||overlay)return;const run=sgCurrentRun();
    if(['Escape','BrowserBack','GoBack','Backspace'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();back();return}
    if(!run?.menu){if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();sgStep(e.key==='ArrowRight'?1:-1);return}
      if(['Enter',' ','ContextMenu','m','M','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();sgMenu();return}}
    else if(e.key.startsWith('Arrow')){e.preventDefault();e.stopImmediatePropagation();sgNavigation(e.key,document.activeElement);return}
    else if(['ContextMenu','m','M'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();run.menu=false;run.paused=false;sgDrawWander();return}
  },true);
  function sgOpenRange(defaults){
    const keys=defaults?sgDefaultKeys():(sgCurrentRun()?.keys||sgDefaultKeys());openOverlay('sgRange',{selection:keys.slice(),sgDefaults:defaults});
  }
  const sgDrawOverlay=drawOverlay;drawOverlay=function(target){if(overlay?.kind!=='sgRange'){sgDrawOverlay(target);return}
    const o=overlay,chosen=new Set(o.selection),groups=sgGroups();
    const body='<div class="sgRangeChoices">'+sgButton('sg-range-all','sgRangeHead','sgRangeAll','',chosen.size===groups.length?'取消全选':'全部作品','textBtn')+groups.map((g,i)=>sgButton('sg-range-'+i,'sgRange'+i,'sgRangePick',g.key,'<i class="sgCheck '+(chosen.has(g.key)?'on':'')+'">'+(chosen.has(g.key)?'✓':'')+'</i><span>'+esc(g.work.title)+'</span><small>'+g.frames.length+' 幅</small>','sgRangeChoice','aria-pressed="'+chosen.has(g.key)+'"')).join('')+'</div><div class="sgRangeActions">'+sgButton('sg-range-cancel','sgRangeActions','dismiss','','取消')+sgButton('sg-range-done','sgRangeActions','sgRangeDone','','完成','cta',chosen.size?'':'disabled')+'</div>';
    focusStructureVersion++;modal.dataset.transport='off';modal.dataset.kind='sgRange';modal.innerHTML=drawer(o.sgDefaults?'默认漫游范围':'选择作品','',body,'sgRangeDrawer');(node(target)||node('sg-range-all'))?.focus({preventScroll:true});
  };
  const sgUpdateControls=updateControls;updateControls=function(){const was=document.activeElement?.dataset.k;sgUpdateControls();if(current().type!=='player'||current().room)return;const left=$('pControls').querySelector('.dockLeft');if(!left)return;
    const button=b('sg-capture','tools','sgCapture','','<i aria-hidden="true">◉</i><span>'+(sgBusy?'保存中':'拾光')+'</span>','dockKey',sgBusy?'aria-disabled="true" aria-busy="true"':'');
    const anchor=left.querySelector('[data-k="episodes"]')||left.firstElementChild;anchor?.insertAdjacentHTML('afterend',button);focusStructureVersion++;if(was==='sg-capture'&&!overlay)focus(was,false);
  };
  function sgCaptureContext(){
    if(bsOnline)return window.BSPlayerFrame();
    const s=current(),w=W[s.id]||V[s.id];if(s.type!=='player'||s.room||!w||video.readyState<2||video.seeking)throw Error('画面还未就绪，请稍后拾光');
    return {route:s,ids:{seasonId:w.seasonId|| (W[s.id]?w.id:undefined),epId:w.episodes?.[(s.ep||1)-1]?.epId,cid:w.cid,bvid:w.bvid,aid:w.aid},at:video.currentTime,duration:video.duration,episode:{},record:w};
  }
  const sgBlob=(canvas,quality)=>new Promise((resolve,reject)=>{try{canvas.toBlob(blob=>blob?resolve(blob):reject(Error('此视频画面暂不支持拾光')),'image/webp',quality)}catch(e){reject(Error('此视频画面暂不支持拾光'))}});
  async function sgCapture(){
    if(sgBusy)return;let ctx;
    try{
      ctx=sgCaptureContext();if(video.mediaKeys)throw Error('此受保护片源不支持拾光');
      const width=video.videoWidth,height=video.videoHeight;if(!width||!height||width*height>34_000_000)throw Error('视频画面尺寸暂不支持拾光');
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      canvas.getContext('2d',{alpha:false}).drawImage(video,0,0,width,height);
      sgBusy=true;wake(false);updateControls();await sgStore.open();
      const w=ctx.record,work={};for(const k of ['id','kind','title','seasonId','bvid','aid','artist','author','mid','wide','cover','desc','count','duration'])if(w[k]!=null)work[k]=w[k];
      Object.assign(work,{seasonId:ctx.ids.seasonId||work.seasonId,bvid:ctx.ids.bvid||work.bvid,aid:ctx.ids.aid||work.aid});
      const workKey=sgKey(work),at=Math.max(0,ctx.at),episode=Number(ctx.route.ep)||1;
      const duplicate=sgFrames.find(f=>f.workKey===workKey&&String(f.cid||f.epId||f.episode)===String(ctx.ids.cid||ctx.ids.epId||episode)&&Math.abs(f.at-at)<1);
      if(duplicate){notice('这个瞬间已收藏');return}
      const flash=document.createElement('div');flash.className='sgCaptureFlash';player.append(flash);flash.addEventListener('animationend',()=>flash.remove(),{once:true});setTimeout(()=>flash.remove(),700);
      const full=await sgBlob(canvas,.96),thumb=document.createElement('canvas');thumb.width=Math.min(480,width);thumb.height=Math.max(1,Math.round(height*thumb.width/width));thumb.getContext('2d',{alpha:false}).drawImage(canvas,0,0,thumb.width,thumb.height);
      const small=await sgBlob(thumb,.85),id='f'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
      const meta={id,workKey,work,at,positionMs:Math.round(at*1000),duration:ctx.duration||0,episode,epId:ctx.ids.epId,cid:ctx.ids.cid,aid:ctx.ids.aid,bvid:ctx.ids.bvid,seasonId:ctx.ids.seasonId,episodeTitle:ctx.episode.longTitle||ctx.episode.part||ctx.episode.title||'',width,height,created:Date.now()};
      await sgStore.put(meta,full,small);await sgReload();notice('已拾光 · '+sgLocation(meta)+'，可在「我的 → 我的拾光」查看',3500);
      if(sgPageNames.has(current().name))redraw(current().focus);
    }catch(e){notice(e.name==='QuotaExceededError'?'空间不足，请在我的拾光中管理画面':e.name==='SecurityError'?'此视频画面暂不支持拾光':e.message||'拾光失败，请稍后重试')}
    finally{sgBusy=false;if(current()===ctx?.route){updateControls();wake()}}
  }
  async function sgPlayFrame(id){const f=sgFind(id);if(!f)return;const source=current();try{
      if(bsOnline){if(f.seasonId)await window.BSDiscovery.loadSeason(f.seasonId);else{const row=await window.BSApi.call('video',f.bvid?{bvid:f.bvid}:{aid:f.aid});window.BSDiscovery.register(row)}}
      else if(!W[f.work.id]&&!V[f.work.id])throw Error('此作品不在当前演示片库');
      if(current()!==source)return;
      const w=f.seasonId?(W[f.seasonId]||W[f.work.id]):(V[f.bvid]||V[f.work.id]||V[f.aid]);if(!w)throw Error('作品暂不可用，已收藏的画面仍保留');
      if(source.name==='shiguangWander'){const run=sgCurrentRun();run.paused=true;run.menu=true}
      startWatch(w.id,f.episode,{at:f.at,cid:f.cid,epId:f.epId,push:true});
    }catch(e){notice(e.message||'暂时无法播放，拾光画面已保留')}
  }
  function sgRequestDelete(ids){if(!ids.length)return;sgDeleting=ids.slice();const used=[...sgPosters.values()].some(id=>ids.includes(id));confirms.sgDelete=['删除'+ids.length+' 幅画面？',used?'其中包含当前作品海报，删除后恢复官方海报。':'仅删除本机画面，不改变平台内容。','删除'];openOverlay('confirm',{id:'sgDelete'})}
  const sgConfirm=confirmDo;confirmDo=function(id){if(id!=='sgDelete'){sgConfirm(id);return}const chosen=sgDeleting.slice();completeOverlay(async()=>{try{
      const s=current(),old=sgGroup(s.workKey)?.frames||[],index=old.findIndex(f=>f.id===s.frameId);
      await sgStore.remove(chosen);chosen.forEach(sgRevoke);await sgReload();s.selection=[];s.manage=false;
      if(s.name==='shiguangFrame'){const list=sgGroup(s.workKey)?.frames||[];if(list.length)s.frameId=list[Math.min(Math.max(0,index),list.length-1)].id;else{history.back();return}}
      if(s.name==='shiguangWork'&&!sgGroup(s.workKey)){history.back();return}redraw(s.focus);notice('已删除画面');
    }catch(e){notice(e.message||'删除失败，请重试')}})};
  // Explicit edges follow the actual horizontal/vertical layout. DOM order is
  // not a direction: in particular, the four detail actions form one column.
  function sgNavigation(key,el){
    if(!key.startsWith('Arrow')||!el)return false;
    const s=current(),k=el.dataset.k||'',up=key==='ArrowUp',down=key==='ArrowDown',left=key==='ArrowLeft',right=key==='ArrowRight';
    const to=target=>{if(target)focus(target);return true};
    const enabled=keys=>keys.filter(id=>node(id));
    const line=(keys,vertical)=>{keys=enabled(keys);const i=keys.indexOf(k);if(i<0)return false;if(vertical?(up||down):(left||right))to(keys[i+((down||right)?1:-1)]);return true};
    if(overlay){
      if(overlay.kind==='sgRange'){
        const choices=[...modal.querySelectorAll('.sgRangeChoice[data-k]')].map(n=>n.dataset.k);
        if(k==='sg-range-all'){if(down)to(choices[0]||'sg-range-cancel');return true}
        const i=choices.indexOf(k);if(i>=0){if(up)to(i?choices[i-1]:'sg-range-all');else if(down)to(choices[i+1]||'sg-range-cancel');return true}
        if(['sg-range-cancel','sg-range-done'].includes(k)){if(up)return to(choices.at(-1)||'sg-range-all');return line(['sg-range-cancel','sg-range-done'],false)}
        return true;
      }
      if(overlay.kind==='confirm'&&overlay.id==='sgDelete')return line(['safe','yes'],true);
      if(overlay.kind==='pref'&&['sgOrder','sgSeconds','sgMinutes','sgFit'].includes(overlay.id))return line([...modal.querySelectorAll('.op[data-k]')].map(n=>n.dataset.k),true);
      return false;
    }
    if(s.name==='shiguangFrame'){
      const actions=['sg-play-frame','sg-poster','sg-start-frame','sg-delete'],i=actions.indexOf(k);
      if(i>=0){s.sgDetailAction=k;if(left)return to('sg-next');if(up)return to(actions[i-1]||'search-global');if(down)return to(actions[i+1]);return true}
      if(k==='sg-prev'){if(right)return to('sg-next');if(up)return to('search-global');return true}
      if(k==='sg-next'){if(left)return to('sg-prev');if(right)return to(node(s.sgDetailAction)?s.sgDetailAction:'sg-play-frame');if(up)return to('search-global');return true}
      if(k==='search-global'){if(down)return to('sg-play-frame');return true}
      return false;
    }
    if(s.name==='shiguang'||s.name==='shiguangWork'){
      const header=enabled(s.name==='shiguang'?['sg-start','sg-select','sg-manage']:['sg-start-work','sg-manage']);
      const grid=[...view.querySelectorAll('.sgAlbum[data-k],.sgFrame[data-k]')].map(n=>n.dataset.k),i=grid.indexOf(k),all=node('sg-all');
      if(header.includes(k)){s.sgHeaderKey=k;if(down)return to(all?'sg-all':grid[0]);if(up)return to('search-global');return line(header,false)}
      if(k==='search-global'){if(down)return to(header[0]||grid[0]);return true}
      if(k==='sg-all'){if(up)return to(node(s.sgHeaderKey)?s.sgHeaderKey:header[0]);if(down)return to(grid[0]);return true}
      if(i>=0){const row=Math.floor(i/3),col=i%3;
        if(left)return to(col?grid[i-1]:null);
        if(right)return to(col<2&&Math.floor((i+1)/3)===row?grid[i+1]:null);
        if(up)return to(row?grid[i-3]:all?'sg-all':node(s.sgHeaderKey)?s.sgHeaderKey:header[0]);
        if(down)return to((row+1)*3<grid.length?grid[Math.min((row+1)*3+col,grid.length-1)]:node('sg-delete-selected')?'sg-delete-selected':null);
      }
      if(k==='sg-delete-selected'){if(up)return to(grid.at(-1)||header[0]);return true}
      return false;
    }
    if(s.name==='settings'&&s.group==='拾光'){
      const rows=[...view.querySelectorAll('.settingsPane [data-k]')].filter(n=>!n.disabled).map(n=>n.dataset.k),i=rows.indexOf(k);
      if(i>=0){if(left)return to('sg-拾光');if(up)return to(rows[i-1]||'search-global');if(down)return to(rows[i+1]);return true}
      if(k==='search-global'){if(down)return to(rows[0]||'sg-拾光');return true}
      // Keep the original settings-category behavior on the left.
      return false;
    }
    if(s.name==='shiguangWander'){
      const run=sgCurrentRun();if(!run?.menu)return false;
      const bottom=['sg-continue','sg-order-sequence','sg-order-shuffle','sg-range','sg-seconds'];
      if(bottom.includes(k)){run.bottomKey=k;if(up)return to('sg-moment');return line(bottom,false)}
      if(k==='sg-moment'){if(down)return to(node(run.bottomKey)?run.bottomKey:'sg-seconds');return true}
      return true;
    }
    return false;
  }
  const sgArrow=arrow;arrow=function(key){if(!sgNavigation(key,document.activeElement))sgArrow(key)};
  const sgDispatch=dispatch;dispatch=function(el){
    const {act:a,id=''}=el.dataset||{},s=current();if(!a?.startsWith('sg')){sgDispatch(el);return}
    const redrawHere=k=>redraw(k||el.dataset.k);
    if(a==='sgReadOnly')return;
    if(a==='sgLibrary'){page('shiguang',{focus:'sg-start'});return}
    if(a==='sgCapture'){sgCapture();return}
    if(a==='sgRetry'){sgLoadLibrary();return}
    if(a==='sgWork'){if(s.selectMode||s.manage){s.selection||=[];flip(s.selection,id);redrawHere()}else page('shiguangWork',{workKey:id,focus:'sg-start-work'});return}
    if(a==='sgFrame'){if(s.manage){s.selection||=[];flip(s.selection,id);redrawHere()}else page('shiguangFrame',{workKey:sgFind(id)?.workKey,frameId:id,focus:'sg-play-frame'});return}
    if(a==='sgSelectMode'||a==='sgManage'){s.selectMode=a==='sgSelectMode'?!s.selectMode:false;s.manage=a==='sgManage'?!s.manage:false;s.selection=[];redrawHere();return}
    if(a==='sgSelectAll'){const all=s.name==='shiguangWork'?(sgGroup(s.workKey)?.frames||[]).map(f=>f.id):sgGroups().map(g=>g.key);s.selection=s.selection?.length===all.length?[]:all;redrawHere();return}
    if(a==='sgPlaySelected'){if(!s.selection?.length)return;sgPrefs.scope=s.selection.length===sgGroups().length?'all':'custom';sgPrefs.works=s.selection.slice();sgSavePrefs();sgStart(s.selection);return}
    if(a==='sgStartDefault'){sgStart(sgDefaultKeys());return}
    if(a==='sgStartWork'){sgStart([id]);return}
    if(a==='sgStartFrame'){const f=sgFind(id);if(f)sgStart([f.workKey],f.id);return}
    if(a==='sgStepFrame'){const list=sgGroup(s.workKey)?.frames||[],i=list.findIndex(f=>f.id===s.frameId);if(list.length){s.frameId=list[(i+Number(id)+list.length)%list.length].id;redrawHere()}return}
    if(a==='sgPlayFrame'||a==='sgPlayMoment'){sgPlayFrame(id);return}
    if(a==='sgPoster'){const f=sgFind(id);if(!f)return;const next=sgPosters.get(f.workKey)===id?null:id;sgStore.poster(f.workKey,next).then(()=>sgReload()).then(()=>{sgRevoke(id);if(current()===s)redrawHere();notice(next?'已设为作品海报':'已恢复官方海报')}).catch(e=>notice(e.message));return}
    if(a==='sgDelete'){sgRequestDelete([id]);return}
    if(a==='sgDeleteSelected'){const ids=s.name==='shiguang'?sgFrames.filter(f=>s.selection?.includes(f.workKey)).map(f=>f.id):s.selection||[];sgRequestDelete(ids);return}
    if(a==='sgIdle'){sgPrefs.idle=!sgPrefs.idle;sgSavePrefs();redrawHere();return}
    if(a==='sgDefaultRange'){sgOpenRange(true);return}
    if(a==='sgWanderRange'){sgOpenRange(false);return}
    if(a==='sgRangeAll'){overlay.selection=overlay.selection.length===sgGroups().length?[]:sgGroups().map(g=>g.key);drawOverlay(el.dataset.k);return}
    if(a==='sgRangePick'){flip(overlay.selection,id);drawOverlay(el.dataset.k);return}
    if(a==='sgRangeDone'){const keys=overlay.selection.slice(),isDefault=overlay.sgDefaults;sgPrefs.scope=keys.length===sgGroups().length?'all':'custom';sgPrefs.works=keys;sgSavePrefs();completeOverlay(()=>{if(!isDefault&&current().name==='shiguangWander'){const run=sgCurrentRun(),f=run.queue[run.index];run.keys=keys;run.source=sgQueue(keys);run.queue=sgArrange(run.source);if(!run.queue.includes(f))run.queue.unshift(f);else{const i=run.queue.indexOf(f);run.queue=run.queue.slice(i).concat(run.queue.slice(0,i))}run.index=0;current().workKeys=keys;sgDrawWander('sg-range')}else redraw('set-sgRange')});return}
    if(a==='sgWanderMenu'){sgMenu();return}
    if(a==='sgContinue'){const run=sgCurrentRun();run.menu=false;run.paused=false;sgDrawWander();return}
    if(a==='sgOrder'){const run=sgCurrentRun(),f=run.queue[run.index];sgPrefs.order=id;sgSavePrefs();sgSyncPrefs();run.queue=sgArrange(run.source);const i=run.queue.indexOf(f);run.queue=run.queue.slice(i).concat(run.queue.slice(0,i));run.index=0;sgDrawWander(el.dataset.k);return}
  };
  function sgInput(){sgLastInput=performance.now()}
  document.addEventListener('focusin',event=>{if(event.target.matches?.('.sgReadOnly'))$('hints').textContent='只读信息　方向键 移动　Esc 返回'});
  for(const type of ['keydown','pointerdown','touchstart','input'])document.addEventListener(type,sgInput,{capture:true,passive:true});
  function sgSuspend(){sgForeground=false;if(sgRun){clearTimeout(sgRun.timer);sgRun.paused=true;sgRun.menu=true}}
  function sgResume(){sgForeground=true;sgInput();if(current().name==='shiguangWander')sgDrawWander()}
  window.addEventListener('pagehide',sgSuspend);window.addEventListener('bilibs:resume',sgResume);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)sgSuspend();else sgResume()});
  setInterval(()=>{
    if(!sgPrefs.idle||!sgReady||!sgForeground||document.hidden||overlay||sgBusy)return;
    const s=current();if(s.type==='player'||s.name==='shiguangWander'||['search','login','settings'].includes(s.name)||document.activeElement?.matches('input,textarea'))return;
    if(performance.now()-sgLastInput<sgPrefs.minutes*60000)return;
    sgInput();sgStart(sgDefaultKeys(),null,true);
  },1000);
  window.BSShiguang=Object.freeze({register:sgRegister,ready:sgLoadLibrary,groups:sgGroups,frames:()=>sgFrames.slice(),posters:()=>new Map(sgPosters),settings:()=>({...sgPrefs}),isSaving:()=>sgBusy,capture:sgCapture});
  sgLoadLibrary();
}
