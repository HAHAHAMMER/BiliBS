// Durable user pictures are separate from network caches and account sessions.
(() => {
  'use strict';
  let opening;
  const request = r => new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('图库读取失败'));});
  function open(){
    if(opening)return opening;
    opening=new Promise((resolve,reject)=>{
      if(!window.indexedDB){reject(Error('当前设备不支持本机图库'));return;}
      const r=indexedDB.open('bilibs-shiguang-'+(window.BS_MODE==='demo'?'demo':'online'),1);
      r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('frames',{keyPath:'id'}).createIndex('work','workKey');d.createObjectStore('pictures',{keyPath:'id'});d.createObjectStore('posters',{keyPath:'workKey'});};
      r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();opening=null};resolve(r.result)};
      r.onerror=()=>{opening=null;reject(r.error||Error('本机图库无法打开'))};
      r.onblocked=()=>{opening=null;reject(Error('图库正在更新，请关闭其他 BiliBS 窗口后重试'))};
    });return opening;
  }
  async function transaction(names,mode,work){const d=await open();return new Promise((resolve,reject)=>{
    const t=d.transaction(names,mode);let result;
    t.oncomplete=()=>resolve(result);t.onerror=t.onabort=()=>reject(t.error||Error('图库保存失败，已有画面未改变'));
    try{result=work(t)}catch(e){t.abort();reject(e)}
  })}
  async function all(name){const d=await open();return request(d.transaction(name).objectStore(name).getAll())}
  async function put(meta,full,thumb){
    if(!meta?.id||!meta.workKey||!Number.isFinite(meta.at)||meta.at<0||!(full instanceof Blob)||!(thumb instanceof Blob)||!full.size||!thumb.size)throw Error('拾光画面无效');
    await transaction(['frames','pictures'],'readwrite',t=>{t.objectStore('frames').put({...meta,bytes:full.size+thumb.size});t.objectStore('pictures').put({id:meta.id,full,thumb})});
  }
  async function picture(id,small=false){const d=await open(),row=await request(d.transaction('pictures').objectStore('pictures').get(id));return row?.[small?'thumb':'full']||null}
  async function poster(workKey,frameId){await transaction(['posters'],'readwrite',t=>{const s=t.objectStore('posters');if(frameId)s.put({workKey,frameId});else s.delete(workKey)})}
  async function remove(ids){const chosen=new Set(ids),posters=await all('posters');await transaction(['frames','pictures','posters'],'readwrite',t=>{
    for(const id of chosen){t.objectStore('frames').delete(id);t.objectStore('pictures').delete(id)}
    for(const p of posters)if(chosen.has(p.frameId))t.objectStore('posters').delete(p.workKey);
  })}
  window.BSShiguangStore=Object.freeze({open,all,put,picture,poster,remove});
})();
