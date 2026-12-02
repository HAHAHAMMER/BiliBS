"""Real Android TV keys, video frames and persistent WebView storage. No account writes."""
from pathlib import Path
import argparse,json,subprocess,time,urllib.request
from websockets.sync.client import connect

ROOT=Path(__file__).resolve().parents[1]
ADB='C:/Work/Tools/BiliTV/sdk/platform-tools/adb.exe'
def adb(*args):return subprocess.check_output([ADB,*args],text=True,encoding='utf-8',timeout=45).strip()
def until(probe,timeout=35):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        try:
            value=probe()
            if value:return value
        except Exception:pass
        time.sleep(.25)
    raise RuntimeError('Timed out waiting for Android UI')

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--demo',action='store_true');parser.add_argument('--count',type=int,default=4);args=parser.parse_args()
    out=ROOT/'verification/evidence';out.mkdir(exist_ok=True)
    report={'mode':'demo' if args.demo else 'online','checks':[],'captured':[]}
    if args.demo:
        adb('shell','am','force-stop','tv.bilibs.app');adb('shell','am','start','-n','tv.bilibs.app/.TvActivity','--ez','demo','true')
    pid=until(lambda:adb('shell','pidof','tv.bilibs.app'))
    port=adb('forward','tcp:0','localabstract:webview_devtools_remote_'+pid)
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    def target():
        with opener.open('http://127.0.0.1:'+port+'/json/list',timeout=3) as r:
            return next(x['webSocketDebuggerUrl'] for x in json.load(r) if '/index.html' in x.get('url',''))
    ws=connect(until(target),proxy=None,max_size=2**24);seq=0
    def ev(expr):
        nonlocal seq
        seq+=1;ws.send(json.dumps({'id':seq,'method':'Runtime.evaluate','params':{'expression':expr,'returnByValue':True,'awaitPromise':True}}))
        while True:
            m=json.loads(ws.recv(timeout=45))
            if m.get('id')==seq:
                if m.get('result',{}).get('exceptionDetails'):raise RuntimeError(str(m['result']['exceptionDetails']))
                return m.get('result',{}).get('result',{}).get('value')
    def key(n):adb('shell','input','keyevent',str(n));time.sleep(.15)
    def direction(code,target):
        key(code)
        actual=ev('document.activeElement?.dataset.k')
        if actual!=target:raise AssertionError('Android key '+str(code)+' expected '+target+', got '+str(actual))
    def click(sel):ev('document.querySelector('+json.dumps(sel)+')?.click()')
    def shot(name):(out/name).write_bytes(subprocess.check_output([ADB,'exec-out','screencap','-p'],timeout=45))
    try:
        until(lambda:ev('!!window.BS_READY && !!window.BSShiguang'),90)
        ev('BSShiguang.ready().then(()=>true)')
        report['initialFrames']=ev('BSShiguang.frames().length')
        report['webview']=adb('shell','dumpsys','webviewupdate').split('Current WebView package')[1].splitlines()[0]
        report['keepOnBrowsing']=any('mHoldScreenWindow=' in line and 'tv.bilibs.app' in line for line in adb('shell','dumpsys','window').splitlines())
        if args.demo:
            click('[data-k=nav-cinema]');time.sleep(.5)
            candidates=ev('[...document.querySelectorAll(".cinPick[data-id]")].slice(0,8).map(n=>n.dataset.id)') or []
        else:
            candidates=until(lambda:ev('[...document.querySelectorAll("[data-k^=rec-][data-act=play]")].slice(0,8).map(n=>n.dataset.k)') or None,65)
        if not args.demo and args.count==0:
            saved_player_prefs=ev("localStorage.getItem('bilibs-v1-online-prefs')")
            playback_candidate=None
            for candidate in candidates:
                click('[data-k='+json.dumps(candidate)+']')
                state=until(lambda:ev('(()=>{const v=document.getElementById("video");return !document.getElementById("mediaError").hidden?"unavailable":v.readyState>=3&&!v.paused&&!document.getElementById("player").classList.contains("loading")?"ready":""})()'),40)
                if state=='ready':playback_candidate=candidate;break
                report.setdefault('unavailable',[]).append({'item':candidate,'status':ev('document.getElementById("pKind").textContent')})
                for _ in range(4):
                    if ev('document.getElementById("player").hidden'):break
                    key(4)
                until(lambda:ev('document.getElementById("player").hidden'))
            if not playback_candidate:raise RuntimeError('No current recommendation supplied a playable stream')
            ev('document.querySelector("[data-k=sg-capture]").focus()');key(4)
            assert ev('document.getElementById("player").classList.contains("quiet")')
            direction(20,'sg-capture')
            ev('document.getElementById("seek").focus()');key(23)
            assert not ev('document.getElementById("video").paused')
            ev('document.querySelector("[data-k=toggle]").focus()');key(23)
            until(lambda:ev('document.getElementById("video").paused'))
            key(4);key(23);until(lambda:ev('!document.getElementById("video").paused'))
            assert ev('document.getElementById("player").classList.contains("quiet")')
            direction(20,'toggle')
            report['checks'].append('Physical D-pad restores capture after hiding HUD; seek Confirm does nothing; hidden paused Confirm resumes without revealing HUD')
            assert ev('document.activeElement.dataset.k')=='toggle'
            ev('document.getElementById("player").classList.add("quiet")');key(23)
            until(lambda:ev('document.getElementById("video").paused && document.activeElement.dataset.k==="toggle"'))
            key(23);until(lambda:ev('!document.getElementById("video").paused'))
            click('[data-k=quality]');until(lambda:ev('!!document.querySelector("[data-act=watchPick][aria-pressed=true]")'))
            quality=ev('document.querySelector("[data-act=watchPick][aria-pressed=true]").dataset.id')
            key(23);until(lambda:ev('document.getElementById("layer").hidden && document.getElementById("video").readyState>=2'))
            ev('document.querySelector("[data-k=sg-capture]").focus()');time.sleep(4.6)
            assert not ev('document.getElementById("player").classList.contains("quiet")')
            key(4);assert ev('!document.getElementById("playExitHint") && document.getElementById("player").classList.contains("quiet")')
            key(4);assert ev('!!document.getElementById("playExitHint") && !document.getElementById("player").hidden')
            key(4);until(lambda:ev('document.getElementById("player").hidden'))
            click('[data-k='+json.dumps(playback_candidate)+']')
            until(lambda:ev('document.getElementById("video").readyState>=3 && !document.getElementById("player").classList.contains("loading")'),40)
            click('[data-k=quality]');until(lambda:ev('!!document.querySelector("[data-act=watchPick][aria-pressed=true]")'))
            assert ev('document.querySelector("[data-act=watchPick][aria-pressed=true]").dataset.id')==quality
            key(4);key(4);key(4);key(4);until(lambda:ev('document.getElementById("player").hidden'))
            if saved_player_prefs is not None:ev("localStorage.setItem('bilibs-v1-online-prefs',"+json.dumps(saved_player_prefs)+")")
            report['checks'].append('Physical playback keys: Confirm pauses with Play focus, capture focus stays visible beyond ordinary timeout, Back hides HUD without warning, next Back warns, following Back pops one page, selected quality survives reopening')
        for candidate in candidates:
            if len(report['captured'])>=args.count:break
            if args.demo:
                click('[data-id='+json.dumps(candidate)+'].cinPick');time.sleep(.3);click('[data-k=feature]')
            else:click('[data-k='+json.dumps(candidate)+']')
            try:
                until(lambda:ev('(()=>{const v=document.getElementById("video");return !document.getElementById("player").hidden && v.readyState>=2 && v.videoWidth>0 && !v.seeking && !document.getElementById("player").classList.contains("loading")})()'),35)
                before=ev('BSShiguang.frames().length')
                ev('document.querySelector("[data-k=sg-capture]").focus()');key(23)
                until(lambda:ev('BSShiguang.frames().length')>before,20)
                f=ev('BSShiguang.frames().slice().sort((a,b)=>b.created-a.created)[0]')
                report['captured'].append({'title':f['work']['title'],'id':f['id'],'width':f['width'],'height':f['height'],'at':f['at']})
                # A second actual frame in the same work exercises the work collection.
                time.sleep(1.25);ev('document.querySelector("[data-k=sg-capture]").focus()');key(23)
                until(lambda:ev('BSShiguang.frames().length')>before+1,20)
            except Exception as e:report.setdefault('unavailable',[]).append({'item':candidate,'status':ev('document.getElementById("pKind").textContent'),'reason':str(e)[:120]})
            for i in range(4):
                if ev('document.getElementById("player").hidden'):break
                key(4)
            if args.demo:
                for i in range(3):
                    if ev('!!document.querySelector(".cinPick")'):break
                    key(4)
        if not report['captured'] and not report['initialFrames']:raise RuntimeError('No real playable video was captured')
        click('[data-k=nav-mine]');until(lambda:ev('!!document.querySelector("[data-k=mine-shiguang]")'))
        shot('shiguang-android-mine.png')
        ev('document.querySelector("[data-k=mine-shiguang]").focus()');key(23)
        until(lambda:ev('!!document.querySelector(".sgAlbum")'))
        time.sleep(1);shot('shiguang-android-library.png')
        assert ev('getComputedStyle(document.querySelector(".sgAlbumGrid")).gridTemplateColumns.split(" ").length')==3
        # Exercise physical D-pad edges on every new page, rather than just clicking.
        album_keys=ev('[...document.querySelectorAll(".sgAlbum")].map(n=>n.dataset.k)')
        if len(album_keys)>=4:
            ev('document.querySelector(".sgAlbum").focus()')
            direction(22,album_keys[1]);direction(22,album_keys[2]);direction(22,album_keys[2])
            lower=min(5,len(album_keys)-1)
            direction(20,album_keys[lower]);direction(22,album_keys[lower])
            lower_left=lower-1 if lower%3 else lower
            direction(21,album_keys[lower_left]);direction(19,album_keys[lower_left-3])
        ev('document.querySelector("[data-k=sg-start]").focus()')
        direction(22,'sg-select');direction(22,'sg-manage');direction(22,'sg-manage')
        direction(20,album_keys[0]);direction(19,'sg-manage');direction(21,'sg-select')
        key(23);direction(20,'sg-all');direction(20,album_keys[0]);direction(22,album_keys[1]);key(4)
        assert ev('document.activeElement.dataset.k')=='sg-select'
        direction(22,'sg-manage');key(23);direction(20,'sg-all');direction(20,album_keys[0]);key(23)
        ev('document.querySelector("[data-k='+album_keys[-1]+']").focus()')
        direction(20,'sg-delete-selected');direction(22,'sg-delete-selected');key(23)
        direction(22,'safe');direction(20,'yes');direction(22,'yes');direction(19,'safe');key(4)
        until(lambda:ev('document.activeElement.dataset.k==="sg-delete-selected"'));key(4)
        assert ev('document.activeElement.dataset.k')=='sg-manage'
        ev('document.querySelector(".sgAlbum").focus()');key(23)
        until(lambda:ev('!!document.querySelector("[data-k=sg-start-work]")'))
        direction(22,'sg-manage');direction(22,'sg-manage')
        frame_keys=ev('[...document.querySelectorAll(".sgFrame")].map(n=>n.dataset.k)')
        direction(20,frame_keys[0])
        if len(frame_keys)>1:direction(22,frame_keys[1]);direction(22,frame_keys[min(2,len(frame_keys)-1)])
        ev('document.querySelector("[data-k=sg-manage]").focus()');key(23)
        direction(20,'sg-all');direction(20,frame_keys[0]);key(23)
        ev('document.querySelector("[data-k='+frame_keys[-1]+']").focus()')
        direction(20,'sg-delete-selected');key(23)
        direction(20,'yes');direction(19,'safe');key(4);key(4)
        assert ev('document.activeElement.dataset.k')=='sg-manage'
        ev('document.querySelector(".sgFrame").focus()');key(23)
        until(lambda:ev('!!document.querySelector("[data-k=sg-play-frame]")'))
        direction(22,'sg-play-frame');direction(20,'sg-poster');direction(22,'sg-poster');direction(20,'sg-start-frame')
        direction(21,'sg-next');direction(22,'sg-start-frame');direction(20,'sg-delete');direction(20,'sg-delete')
        direction(21,'sg-next');direction(21,'sg-prev');direction(21,'sg-prev');direction(22,'sg-next')
        direction(19,'search-global');direction(20,'sg-play-frame')
        shot('shiguang-android-detail-nav.png');key(4)
        until(lambda:ev('!!document.querySelector("[data-k=sg-start-work]")'))
        ev('document.querySelector("[data-k=sg-start-work]").focus()')
        shot('shiguang-android-work.png');key(23)
        until(lambda:ev('!document.getElementById("sgWander").hidden'))
        assert ev('document.getElementById("sgWander").innerText')==''
        time.sleep(.7);shot('shiguang-android-wander.png')
        report['keepOnWander']=any('mHoldScreenWindow=' in line and 'tv.bilibs.app' in line for line in adb('shell','dumpsys','window').splitlines())
        assert report['keepOnBrowsing'] and report['keepOnWander']
        key(23);until(lambda:ev('!!document.querySelector(".sgWanderControls")'))
        assert ev('document.activeElement.dataset.k')=='sg-continue'
        assert not ev('document.getElementById("sgWander").textContent.includes("结束漫游")')
        direction(22,'sg-order-sequence');direction(22,'sg-order-shuffle');direction(22,'sg-range')
        direction(22,'sg-seconds');direction(22,'sg-seconds');direction(19,'sg-moment');direction(22,'sg-moment');direction(20,'sg-seconds')
        key(82);assert not ev('!!document.querySelector(".sgWanderControls")');key(82)
        shot('shiguang-android-menu.png')
        key(4);assert not ev('!!document.querySelector(".sgWanderControls")')
        key(4);until(lambda:ev('!!document.querySelector("[data-k=sg-start-work]")'))
        report['checks']+=[('Actual WebView video frames saved from toolbar with Android center key' if report['captured'] else 'Previously captured actual online frames survive APK update'),'Three-column collections and one-click work wander','Pure pictures have no title/time; confirm reveals controls, no exit button','Back hides controls then restores original work focus','Foreground window stays awake in browsing and wander']
        # Return to a non-player page and exercise monotonic idle time without a long wall-clock wait.
        key(4);key(4)
        until(lambda:ev('!!document.querySelector("[data-k=mine-settings]")'))
        click('[data-k=mine-settings]');click('[data-k="sg-拾光"]')
        until(lambda:ev('!!document.querySelector("[data-k=set-sgIdle]")'))
        original=ev('BSShiguang.settings()')
        ev('document.querySelector("[data-k=set-sgRange]").focus()')
        direction(22,'set-sgRange');direction(19,'search-global');direction(20,'set-sgRange')
        key(23);until(lambda:ev('document.activeElement.dataset.k==="sg-range-all"'))
        direction(22,'sg-range-all');direction(20,'sg-range-0');direction(22,'sg-range-0')
        for i in range(1,len(album_keys)):direction(20,'sg-range-'+str(i))
        direction(20,'sg-range-cancel');direction(22,'sg-range-done');direction(22,'sg-range-done')
        direction(19,'sg-range-'+str(len(album_keys)-1));key(4)
        until(lambda:ev('document.activeElement.dataset.k==="set-sgRange"'))
        ev('document.querySelector("[data-k=set-sgIdle]").focus()')
        if original['idle']:direction(20,'set-sgMinutes')
        direction(20,'set-sgWake');direction(22,'set-sgWake');key(23)
        assert ev('document.getElementById("layer").hidden')
        direction(20,'set-sgStorage');direction(22,'set-sgStorage');key(23)
        assert ev('document.getElementById("layer").hidden')
        direction(19,'set-sgWake');direction(21,'sg-拾光');direction(22,'set-sgRange')
        for field in ['sgOrder','sgSeconds','sgFit']+(['sgMinutes'] if original['idle'] else []):
            ev('document.querySelector("[data-k=set-'+field+']").focus()');key(23)
            opts=ev('[...document.querySelectorAll("#layer .op[data-k]")].map(n=>n.dataset.k)')
            assert opts
            first=ev('document.activeElement.dataset.k');direction(22,first)
            ev('document.querySelector("[data-k='+opts[0]+']").focus()')
            for option in opts[1:]:direction(20,option)
            direction(20,opts[-1]);direction(21,opts[-1]);key(4)
            until(lambda:ev('document.activeElement.dataset.k==="set-'+field+'"'))
        shot('shiguang-android-readonly-nav.png')
        report['checks'].append('Physical D-pad matrix: grid boundaries, headers, album/frame bulk management and delete cancellation, vertical detail actions, image/action bridge, range list/footer, preference dialogs, read-only rows, wander rows and Menu toggling')
        if not original['idle']:click('[data-k=set-sgIdle]')
        key(4);key(4)
        until(lambda:ev('!!document.querySelector("[data-k=mine-shiguang]")'))
        ev('window.sgOriginalNow=performance.now.bind(performance);performance.now=()=>sgOriginalNow()+31*60000')
        until(lambda:ev('!document.getElementById("sgWander").hidden'),8)
        ev('performance.now=sgOriginalNow');key(4)
        report['checks'].append('Idle auto-entry uses configured defaults (monotonic clock accelerated for test)')
        # Reset the opt-in flag changed by this test; keep the user's original choice.
        click('[data-k=mine-settings]');click('[data-k="sg-拾光"]')
        until(lambda:ev('!!document.querySelector("[data-k=set-sgIdle]")'))
        if not original['idle']:click('[data-k=set-sgIdle]')
        shot('shiguang-android-settings.png')
        key(4);key(4);click('[data-k=mine-shiguang]')
        report['finalFrames']=ev('BSShiguang.frames().length')
        key(3)
        until(lambda:not any('mHoldScreenWindow=' in line and 'tv.bilibs.app' in line for line in adb('shell','dumpsys','window').splitlines()))
        report['releasedWhenBackground']=True
        adb('shell','am','start','-n','tv.bilibs.app/.TvActivity')
        until(lambda:any('mHoldScreenWindow=' in line and 'tv.bilibs.app' in line for line in adb('shell','dumpsys','window').splitlines()))
        report['restoredOnResume']=True
        report['checks'].append('Home releases screen ownership; returning to app restores it')
        shot('shiguang-android-final.png');report['pass']=True
    except Exception as e:
        report['pass']=False;report['error']=str(e)
        try:shot('shiguang-android-failure.png')
        except Exception:pass
        raise
    finally:
        ws.close();adb('forward','--remove','tcp:'+port)
        (out/('shiguang-android-'+report['mode']+'.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps(report,ensure_ascii=False),flush=True)
if __name__=='__main__':main()
