/* KW Маршруты — «📅 План тура» (14.12.2026, просьба владельца).
   Дни → свои места → карта сама предлагает ночёвку, обед, заправку, туалет. Всё можно убрать / заменить / поставить своё.
   Пока план открыт, на карте только план (остальные точки спрятаны). Сохраняется в этом браузере; «Ссылка» — переслать.
   Работает поверх index.html (map, pois, CATS, C2G, TOWNS, lines, apply, openPoi, nearTown, dist, esc, fh, fmtPh…). */
(function(){
"use strict";
const DAYC=['#e8590c','#7048e8','#0ca678','#d6336c','#1c7ed6','#f08c00','#5c940d','#c2255c','#1098ad','#862e9c'];
const KEY='kgmap_plan2',BUS=1.2;
const K={stay:{e:'🛏',t:'Ночёвка',g:['guest','yurt','hotel']},food:{e:'🍽',t:'Обед',g:['chai','rest','cafe']},fuel:{e:'⛽',t:'Заправка',g:['fuel']},wc:{e:'🚻',t:'Туалет',g:['wc']}};
let fromLink=false;
function blank(){return {name:'',days:[{stops:[],pk:{}}]}}
function load(){
 try{const h=location.hash.match(/plan=([^&]+)/);if(h){const j=JSON.parse(decodeURIComponent(escape(atob(h[1].replace(/-/g,'+').replace(/_/g,'/')))));if(j&&j.days&&j.days.length){fromLink=true;return j}}}catch(e){}
 try{const j=JSON.parse(localStorage.getItem(KEY));if(j&&j.days&&j.days.length)return j}catch(e){}
 return null}
let P=load()||blank(),cur=0,seq=0,alt=null;
P.days.forEach(d=>{d.stops=d.stops||[];d.pk=d.pk||{}});
function save(){try{localStorage.setItem(KEY,JSON.stringify(P))}catch(e){}}
window.PLAN_ON=false;
const layer=L.layerGroup();

/* ---------- стиль ---------- */
const css=document.createElement('style');css.textContent=`
.pl-imp{display:block;width:100%;text-align:left;border:2px solid #f08c00;background:#fff8e6;color:#14213d;border-radius:14px;padding:10px 12px;font:inherit;font-weight:800;cursor:pointer;margin:0 0 10px}
.pl-imp small{display:block;font-weight:500;color:var(--mut);font-size:12px}
.pl-name{width:100%;border:1px solid var(--line);border-radius:12px;padding:9px 11px;font:inherit;font-weight:700;margin:2px 0 10px}
.pl-days{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:8px}
.pl-days button{flex:none;border:2px solid var(--c);background:#fff;color:var(--c);border-radius:999px;padding:6px 12px;font:inherit;font-weight:800;cursor:pointer}
.pl-days button.on{background:var(--c);color:#fff}
.pl-days .add{border-color:#adb5bd;color:#495057}
.pl-sec{font-weight:800;font-size:13px;color:var(--mut);text-transform:uppercase;letter-spacing:.03em;margin:12px 0 6px}
.pl-stops{list-style:none;margin:0;padding:0}
.pl-stops li{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)}
.pl-stops .n{width:24px;height:24px;flex:none;border-radius:50%;background:var(--c);color:#fff;font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center}
.pl-stops .st .n{background:#fff;color:var(--c);border:2px solid var(--c)}
.pl-stops .nm{flex:1;min-width:0;font-weight:700}
.pl-stops small{display:block;color:var(--mut);font-weight:500}
.pl-more{width:auto!important;padding:0 9px;font-weight:700;font-size:12px!important;white-space:nowrap}
.pl-x{border:0;background:#f1f3f5;border-radius:9px;width:30px;height:30px;font-size:14px;cursor:pointer;flex:none}
.pl-add{position:relative;margin-top:8px}
.pl-add input{width:100%;border:2px dashed #ced4da;border-radius:12px;padding:10px 12px;font:inherit}
.pl-add input:focus{outline:0;border-style:solid;border-color:var(--c)}
.pl-sug{position:absolute;left:0;right:0;top:100%;z-index:5;background:#fff;border-radius:12px;box-shadow:0 8px 24px rgba(20,33,61,.22);overflow:hidden;display:none}
.pl-sug.on{display:block}
.pl-sug div{padding:9px 12px;cursor:pointer;border-bottom:1px solid var(--line)}
.pl-sug div:hover{background:#f4f7fb}
.pl-sug small{color:var(--mut)}
.pl-tip{color:var(--mut);font-size:13px;margin-top:5px}
.pl-sum{margin-top:10px;background:#f4f7fb;border-radius:12px;padding:9px 12px;font-weight:800}
.pl-sum small{display:block;font-weight:500;color:var(--mut)}
.pl-row{display:flex;align-items:center;gap:9px;padding:9px 10px;border:1px solid var(--line);border-radius:14px;margin-bottom:7px;background:#fff}
.pl-row .e{font-size:20px;flex:none}
.pl-row .t{flex:1;min-width:0;cursor:pointer}
.pl-row .t small{display:block;color:var(--mut);font-size:12px;font-weight:700}
.pl-row .t b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pl-row .t span{display:block;color:var(--mut);font-size:12px}
.pl-row a{font-size:18px;text-decoration:none;flex:none}
.pl-row a.pl-wa{background:#25d366;border-radius:9px;width:32px;height:30px;display:flex;align-items:center;justify-content:center;font-size:16px}
.pl-btns small{display:block;width:100%;color:var(--mut);font-size:12px;margin-top:-2px}
.pl-row.off{opacity:.6}
.pl-alts{margin:-3px 0 9px 34px}
.pl-alts div{padding:7px 10px;border-radius:10px;cursor:pointer;font-size:14px}
.pl-alts div:hover{background:#f4f7fb}
.pl-alts small{color:var(--mut)}
.pl-foot{margin-top:12px;padding-top:10px;border-top:1px solid var(--line);font-weight:800}
.pl-btns{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
.pl-btns button{border:0;border-radius:11px;padding:9px 12px;font:inherit;font-weight:700;cursor:pointer;background:#eef2f7;color:var(--ink)}
.pl-btns .pri{background:var(--ink);color:#fff}
.pl-mk{width:24px;height:24px;border-radius:50%;color:#fff;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)}
.pl-pk{width:30px;height:30px;border-radius:50%;background:#fff;border:3px solid;font-size:15px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.3)}
.pl-hook{margin-top:10px;padding:10px;border-radius:14px;background:#fff8e1}
.pl-hook b{display:block;margin-bottom:6px}
.pl-hook button{border:0;border-radius:10px;padding:8px 11px;margin:0 6px 6px 0;font:inherit;font-weight:700;cursor:pointer;background:#14213d;color:#fff}
#plPrint{display:none}
.planon #chips,.planon .hint{display:none}
@media print{body>*:not(#plPrint){display:none!important}#plPrint{display:block;font:13px/1.45 Arial,sans-serif;color:#000;padding:10px}
 #plPrint h1{font-size:20px;margin:0 0 4px}#plPrint h2{font-size:15px;margin:14px 0 4px;border-bottom:2px solid #000}#plPrint p{margin:2px 0}}
`;document.head.appendChild(css);
const pr=document.createElement('div');pr.id='plPrint';document.body.appendChild(pr);

/* ---------- дорога ---------- */
const RC={};
async function road(st){
 if(st.length<2)return null;
 const key=st.map(s=>s.lat.toFixed(4)+','+s.lon.toFixed(4)).join(';');if(RC[key])return RC[key];
 let res=null;
 try{const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),9000);
  const r=await fetch('https://router.project-osrm.org/route/v1/driving/'+st.map(p=>p.lon.toFixed(5)+','+p.lat.toFixed(5)).join(';')+'?overview=full&geometries=geojson',{signal:ac.signal});clearTimeout(tm);
  const j=await r.json();if(j.code==='Ok'){const R=j.routes[0];res={km:R.distance/1000,h:R.duration/3600*BUS,geom:R.geometry.coordinates.map(c=>[c[1],c[0]]),approx:false};let off=0;(j.waypoints||[]).forEach((w,i)=>{if(w.distance>1000)off=Math.max(off,w.distance)});if(off){res.off=off/1000;const L2=st[st.length-1],g=res.geom[res.geom.length-1];if(dist(g,[L2.lat,L2.lon])>1000){res.geom.push([L2.lat,L2.lon])}}}}catch(e){}
 if(!res){try{if(!G)buildG();const geom=[];let m=0;for(let i=1;i<st.length;i++){const [x,dx]=snap(st[i-1].lat,st[i-1].lon),[y,dy]=snap(st[i].lat,st[i].lon);const g=gPath(x,y);if(!g)throw 0;m+=g.m+(dx+dy)*1.3;geom.push([st[i-1].lat,st[i-1].lon],...g.path,[st[i].lat,st[i].lon])}
  res={km:m/1000,h:m/1000/55*BUS,geom,approx:false,ours:true}}catch(e){}}
 if(!res){let km=0;for(let i=1;i<st.length;i++)km+=dist([st[i-1].lat,st[i-1].lon],[st[i].lat,st[i].lon])/1000*1.3;res={km,h:km/55*BUS,geom:st.map(p=>[p.lat,p.lon]),approx:true}}
 // точки через ~300 м с километражем — для поиска «по пути»
 const S=[];let acc=0,last=null;res.geom.forEach((p,i)=>{if(i){acc+=dist(res.geom[i-1],p)/1000}if(!last||acc-last>=.3||i===res.geom.length-1){S.push([p[0],p[1],acc]);last=acc}});
 const f=acc?res.km/acc:1;S.forEach(s=>s[2]*=f);res.S=S;
 RC[key]=res;return res}
function along(S,lat,lon){let b=1e12,k=0;for(const s of S){const d=dist([lat,lon],[s[0],s[1]]);if(d<b){b=d;k=s[2]}}return {d:b,km:k}}

/* ---------- предложения ---------- */
function bbox(S,pad){let a=90,b=180,c=-90,d=-180;S.forEach(s=>{a=Math.min(a,s[0]);b=Math.min(b,s[1]);c=Math.max(c,s[0]);d=Math.max(d,s[1])});return [a-pad,b-pad,c+pad,d+pad]}
function inB(B,p){return p.lat>=B[0]&&p.lat<=B[2]&&p.lon>=B[1]&&p.lon<=B[3]}
const hasPh=p=>p.ph&&p.ph.length?1:0;
function stayC(end){if(!end)return [];
 const all=pois.filter(p=>K.stay.g.includes(p.c)&&(p.n||p.kw)).map(p=>Object.assign({},p,{_d:dist([end.lat,end.lon],[p.lat,p.lon])})).filter(p=>p._d<60000);
 const near=all.filter(p=>p._d<(p.kw?20000:15000)),use=near.length>=3?near:all;
 return use.sort((a,b)=>(a._d/1000-(a.kw?8:0)-hasPh(a)*2)-(b._d/1000-(b.kw?8:0)-hasPh(b)*2)).slice(0,8)}
function roadC(k,R){if(!R)return [];const S=R.S,B=bbox(S,.12),mid=R.km/2,lim=k==='food'?3000:k==='fuel'?1500:1000;
 return pois.filter(p=>K[k].g.includes(p.c)&&inB(B,p)&&(k==='wc'||p.n||p.kw)).map(p=>{const a=along(S,p.lat,p.lon);return Object.assign({},p,{_d:a.d,_km:a.km})})
  .filter(p=>p._d<=(p.kw?8000:lim)&&(k!=='food'||R.km<80||(p._km>R.km*.15&&p._km<R.km*.9)))
  .sort((a,b)=>sc(a)-sc(b)).slice(0,8);
 function sc(p){return Math.abs(p._km-mid)+p._d/1000*3-(p.kw?60:0)-hasPh(p)*4}}
const MOB=/^\+(996[579]|99622|7(70|74|75|76|77|78))/;
const waOf=p=>(p.wa&&p.wa[0])||(p.ph||[]).find(n=>MOB.test(n))||null;
const pName=p=>p.n&&!(p.c==='wc'&&/^туалет$/i.test(p.n))?p.n:(CATS[p.c]||{}).t+' '+nearTown(p.lat,p.lon).replace('точка на карте','у дороги');
function ct(p){const w=waOf(p),o=(p.ph||[]).filter(n=>n!==w);return [w?'WhatsApp '+fmtPh(w):'',o.length?'тел. '+o.slice(0,2).map(fmtPh).join(', '):''].filter(Boolean).join(' · ')}
function pickOf(i,k,r){const v=P.days[i].pk[k];if(v==='none')return null;if(v)return resolve(v);const cs=k==='stay'?stayC(lastOf(i)):roadC(k,r);return cs[0]||null}
function resolve(x){if(!x||x==='none')return null;return pois.find(p=>p.id===x.id)||pois.find(p=>dist([p.lat,p.lon],[x.lat,x.lon])<80&&p.n===x.n)||x}
function slim(p){return {id:p.id,n:p.n||(CATS[p.c]||{}).t||'Место',lat:+p.lat.toFixed(5),lon:+p.lon.toFixed(5),c:p.c}}
const isLast=i=>false;
function lastOf(i){const d=P.days[i];if(d.stops.length)return d.stops[d.stops.length-1];return i>0?endOf(i-1):null}
function stayOf(i){if(isLast(i))return null;const d=P.days[i],v=d.pk.stay;if(v==='none')return null;if(v)return resolve(v);const c=stayC(lastOf(i));return c[0]||null}
function endOf(i){const s=stayOf(i);if(s)return {n:s.n||'Ночёвка',lat:s.lat,lon:s.lon,stay:1};return lastOf(i)}
function eff(i){const d=P.days[i];let st=d.stops.slice();if(i>0){const e=endOf(i-1);if(e)st=[Object.assign({},e,{start:1})].concat(st)}return st}

/* ---------- панель ---------- */
async function render(fit){
 if(!window.PLAN_ON)return;const my=++seq;
 if(cur>=P.days.length)cur=P.days.length-1;
 const R=[];for(let i=0;i<P.days.length;i++)R.push(road(eff(i)));
 const RR=await Promise.all(R);if(my!==seq)return;
 const d=P.days[cur],st=eff(cur),c=DAYC[cur%DAYC.length],r=RR[cur];
 let h=DESK.matches?'<div class="rt" id="plBk"><i style="background:#adb5bd"></i><div><div class="nm">← Дороги</div></div></div>':'';
 h+='<input class="pl-name" id="plNm" placeholder="Название тура (не обязательно)" value="'+esc(P.name)+'">';
 h+='<button class="pl-imp" id="plImp">📥 Загрузить программу партнёра <small>PDF или Word — дни по Кыргызстану встанут сами</small></button><input type="file" id="plFile" accept=".pdf,.docx,.txt" hidden>';
 if(P.skip&&P.skip.length)h+='<details class="pl-tip" style="margin:-4px 0 8px"><summary>Из программы пропущено '+P.skip.length+' дн. (не Кыргызстан)</summary>'+esc(P.skip.map(x=>x.replace(/\s+/g,' ').slice(0,45)).join(' · '))+'</details>';
 h+='<div class="pl-days">'+P.days.map((x,i)=>'<button data-d="'+i+'" class="'+(i===cur?'on':'')+'" style="--c:'+DAYC[i%DAYC.length]+'">День '+(i+1)+'</button>').join('')+'<button class="add" data-add="1">＋ день</button></div>';
 h+='<div class="pl-sec">Куда едем · день '+(cur+1)+'</div>'+(d.src?'<div class="pl-tip" style="margin:-2px 0 6px">📥 В программе: '+esc(d.src.replace(/\s+/g,' ').slice(0,70))+'</div>':'')+'<ol class="pl-stops" style="--c:'+c+'">';
 let n=0;st.forEach(s=>{if(s.start)h+='<li class="st"><span class="n">▶</span><span class="nm">'+esc(s.n)+'<small>'+(s.stay?'ночёвка дня '+cur:'конец дня '+cur)+'</small></span></li>';
  else{const k=n++;h+='<li><span class="n">'+(k+1)+'</span><span class="nm">'+esc(s.n)+'</span><button class="pl-x" data-rm="'+k+'" title="Убрать">✕</button></li>'}});
 h+='</ol><div class="pl-add" style="--c:'+c+'"><input id="plQ" placeholder="＋ Добавить место: город, отель, озеро…" autocomplete="off"><div class="pl-sug" id="plSug"></div></div>';
 h+='<div class="pl-tip">или нажмите на карту / на точку на карте</div>';
 if(r)h+='<div class="pl-sum">🛣 '+Math.round(r.km)+' км · ≈'+fh(r.h)+'<small>'+(r.off?'⚠️ До места ≈'+r.off.toFixed(1).replace('.',',')+' км без асфальтовой дороги — только 4×4 или пешком, время больше. ':'')+(r.approx?'Примерно (сервис дорог не ответил).':r.ours?'По нашим дорогам на карте. Автобус/Sprinter, без остановок.':'По дорогам, автобус/Sprinter, без остановок.')+'</small></div>';
 else if(st.length<2)h+='<div class="pl-tip" style="margin-top:10px">Добавьте минимум 2 места'+(cur>0&&st.length===1?' (или одно — куда едем)':'')+'.</div>';
 // предложения
 const rows=[];
 if(!isLast(cur))rows.push(['stay',stayC(lastOf(cur))]);
 if(r){rows.push(['food',roadC('food',r)]);rows.push(['fuel',roadC('fuel',r)]);rows.push(['wc',roadC('wc',r)])}
 if(rows.length&&(r||lastOf(cur))){h+='<div class="pl-sec">Карта предлагает — можно менять</div>';
  rows.forEach(([k,cs])=>{const v=d.pk[k];
   if(v==='none'){h+='<div class="pl-row off"><span class="e">'+K[k].e+'</span><div class="t"><small>'+K[k].t+'</small><b>убрано</b></div><button class="pl-x" data-auto="'+k+'" title="Вернуть">↺</button></div>';return}
   const p=v?resolve(v):cs[0];
   if(!p){h+='<div class="pl-row off"><span class="e">'+K[k].e+'</span><div class="t"><small>'+K[k].t+'</small><b>рядом нет в базе</b>'+(k==='wc'?'<span>туалет — на заправке или в кафе</span>':'')+'</div></div>';return}
   let a=p;if(k==='stay'){const e=lastOf(cur);if(p._d==null&&e)a=Object.assign({},p,{_d:dist([e.lat,e.lon],[p.lat,p.lon])})}else if(p._km==null&&r){const g=along(r.S,p.lat,p.lon);a=Object.assign({},p,{_km:g.km})}
   const info=[p.kw?'⭐ наше':'',k==='stay'?(a._d!=null?(a._d<1000?Math.round(a._d)+' м от конца дня':(a._d/1000).toFixed(1)+' км от конца дня'):''):(a._km!=null?Math.round(a._km)+' км от старта':''),(CATS[p.c]||{}).t].filter(Boolean).join(' · ');
   h+='<div class="pl-row"><span class="e">'+K[k].e+'</span><div class="t" data-go="'+k+'"><small>'+K[k].t+(v?' · выбрано':'')+'</small><b>'+esc(pName(p))+'</b><span>'+esc(info)+'</span></div>'+
    (waOf(p)?'<a href="'+waLink(waOf(p))+'" target="_blank" rel="noopener" class="pl-wa" title="WhatsApp '+esc(fmtPh(waOf(p)))+'">💬</a>':'')+(hasPh(p)?'<a href="tel:'+p.ph[0]+'" title="'+esc(fmtPh(p.ph[0]))+'">📞</a>':'')+
    (cs.length>1||v?'<button class="pl-x pl-more" data-alt="'+k+'" title="Другие варианты">'+(alt===k?'▲':'⇄ ещё '+(cs.filter(x=>x.id!==p.id).length))+'</button>':'')+'<button class="pl-x" data-x="'+k+'" title="Убрать">✕</button></div>';
   if(alt===k){h+='<div class="pl-alts">'+cs.filter(x=>x.id!==p.id).slice(0,7).map(x=>'<div data-pick="'+k+'" data-id="'+esc(x.id)+'">'+(x.kw?'⭐ ':'')+esc(x.n||(CATS[x.c]||{}).t)+' <small>· '+(x._km!=null?Math.round(x._km)+' км от старта':(x._d/1000).toFixed(1)+' км')+(hasPh(x)?' · 📞':'')+'</small></div>').join('')+'<div class="pl-tip" style="cursor:default">или нажмите любую точку на карте → «В план»</div></div>'}
  })}
 const tk=RR.reduce((s,x)=>s+(x?x.km:0),0),th=RR.reduce((s,x)=>s+(x?x.h:0),0);
 h+='<div class="pl-foot">Весь тур: '+P.days.length+' дн. · '+Math.round(tk)+' км · ≈'+fh(th)+' в пути</div>';
 h+='<div class="pl-sec">Отправить гиду, водителю, партнёру</div><div class="pl-btns"><button class="pri" id="plPng">🖼 Картинка</button><button class="pri" id="plLink">🔗 Ссылка</button><button id="plPdf">🖨 PDF</button>'+
  '<small>Картинка — цветная карта + дни, ночёвки, WhatsApp. Ссылка — живой план. PDF — для печати.</small></div>'+
  '<div class="pl-btns">'+(P.days.length>1?'<button id="plDel">Удалить день '+(cur+1)+'</button>':'')+'<button id="plNew">🗑 Очистить всё</button><button id="plOut">🗺 Обычная карта</button>'+
  '<small>«Очистить всё» — начать новый план с нуля. «Обычная карта» — убрать план с карты (он сохранится, откроется снова кнопкой «📅 План»).</small></div>';
 openSheet('📅 План тура',h);bind(RR);draw(RR,fit);save()}

/* ---------- поиск: сначала главные места (города, границы, озёра, водопады), потом заведения ---------- */
const kz=v=>norm(String(v||'').toLowerCase().replace(/ө/g,'о').replace(/[үұ]/g,'у').replace(/ң/g,'н').replace(/қ/g,'к').replace(/ғ/g,'г').replace(/ә/g,'а').replace(/і/g,'и').replace(/һ/g,'х'));
const KEYP=[
 ['Граница Каркара (Кеген — Каркыра)',42.8010,79.1813,'каркара каркыра кеген граница кпп karkara','🛂'],
 ['Граница Кордай (Ак-Жол)',43.0257,74.7062,'кордай акжол граница кпп korday','🛂'],
 ['Барскоон, водопады',41.96,77.62,'водопад водопады барскоон barskoon','💧'],
 ['Скалы Сказка',42.158,77.368,'сказка скалы skazka','🏜'],
 ['Джети-Огуз (скалы «7 быков»)',42.33,78.23,'жети джети огуз оguz 7 быков','⛰'],
 ['Алтын-Арашан (горячие источники)',42.37,78.62,'алтын арашан arashan источник','♨️'],
 ['Чарынский каньон',43.35,79.08,'чарын каньон charyn','🏜'],
 ['Кольсайские озёра',42.99,78.33,'кольсай колсай kolsay','💧'],
 ['Сон-Куль (озеро)',41.84,75.13,'сонкуль сон-куль son kul','💧'],
 ['Таш-Рабат',40.82,75.29,'ташрабат tash rabat','🏰'],
 ['Башня Бурана',42.7466,75.2497,'бурана burana','🗼']
].map(x=>({n:x[0],lat:x[1],lon:x[2],k:kz(x[0]+' '+x[3]),e:x[4],sub:'главное место'}))
 .concat(TOWNS.map(t=>({n:t[0],lat:t[1],lon:t[2],k:kz(t[0]),e:'📍',sub:'город / село'})));
for(let i=KEYP.length-1;i>=11;i--){if(KEYP.slice(0,11).some(x=>dist([x.lat,x.lon],[KEYP[i].lat,KEYP[i].lon])<6000))KEYP.splice(i,1)}
const BSK=[42.8746,74.6056];
const TR={а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya'};
const lat=v=>v.replace(/[а-яё]/g,c=>TR[c]||'');
function search(s){
 const r=[],sl=lat(s);
 KEYP.forEach(x=>{const i=x.k.indexOf(s);if(i<0)return;r.push(Object.assign({},x,{sc:(i===0||x.k.includes(' '+s)?0:1)}))});
 pois.forEach(p=>{if(!p.n)return;const k=kz(p.n+' '+(p.en||''));let i=k.indexOf(s);if(i<0&&sl.length>2&&sl!==s){const kl=lat(k);i=kl.indexOf(sl)}if(i<0)return;
  if(r.some(x=>x.sub!=='место'&&dist([x.lat,x.lon],[p.lat,p.lon])<3000&&kz(x.n).slice(0,5)===k.slice(0,5)))return;
  let sc=(i===0?2:3)+((p.kw||p.c==='sight'||p.c==='border')?0:1.5)+(dist(BSK,[p.lat,p.lon])<15000&&!p.kw?1:0)-(p.kw?1:0);
  const nt=nearTown(p.lat,p.lon).replace(/^у /,'');
  r.push({n:p.n,lat:p.lat,lon:p.lon,id:p.id,e:p.kw?'⭐':(CATS[p.c]||{}).e,sub:(CATS[p.c]||{}).t+(nt!=='точка на карте'?' · '+nt:(p.ad?' · '+p.ad:'')),sc})});
 return r.sort((a,b)=>a.sc-b.sc).slice(0,8)}

function bind(RR){const B=$('#shB');B.onclick=null;
 const bk=$('#plBk');if(bk)bk.onclick=()=>routesList();
 $('#plNm').onchange=e=>{P.name=e.target.value.trim();save()};
 B.querySelectorAll('.pl-days button').forEach(b=>b.onclick=()=>{alt=null;if(b.dataset.add){P.days.push({stops:[],pk:{}});cur=P.days.length-1}else cur=+b.dataset.d;render(true)});
 B.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{P.days[cur].stops.splice(+b.dataset.rm,1);render()});
 B.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>{P.days[cur].pk[b.dataset.x]='none';alt=null;render()});
 B.querySelectorAll('[data-auto]').forEach(b=>b.onclick=()=>{delete P.days[cur].pk[b.dataset.auto];render()});
 B.querySelectorAll('[data-alt]').forEach(b=>b.onclick=()=>{alt=alt===b.dataset.alt?null:b.dataset.alt;render()});
 B.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{const p=pois.find(x=>x.id===b.dataset.id);if(p)P.days[cur].pk[b.dataset.pick]=slim(p);alt=null;render()});
 B.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const v=P.days[cur].pk[b.dataset.go];let p=v&&v!=='none'?resolve(v):null;
  if(!p){const r=RR[cur];const cs=b.dataset.go==='stay'?stayC(lastOf(cur)):roadC(b.dataset.go,r);p=cs[0]}
  if(!p)return;map.flyTo([p.lat,p.lon],15,{duration:.8});const full=pois.find(x=>x.id===p.id);if(full&&DESK.matches)setTimeout(()=>openPoi(full),300)});
 // поиск
 const q=$('#plQ'),sg=$('#plSug');let t;
 q.oninput=()=>{clearTimeout(t);t=setTimeout(()=>{const s=kz(q.value);if(s.length<2){sg.classList.remove('on');return}
  const all=search(s);sg._a=all;
  sg.innerHTML=all.length?all.map((x,i)=>'<div data-i="'+i+'">'+x.e+' '+esc(x.n)+' <small>· '+esc(x.sub)+'</small></div>').join(''):'<div style="cursor:default"><small>Не нашёл. Нажмите на карту в нужном месте.</small></div>';sg.classList.add('on')},200)};
 q.onkeydown=e=>{if(e.key==='Enter'&&sg._a&&sg._a[0]){add(sg._a[0])}};
 sg.onclick=e=>{const x=e.target.closest('[data-i]');if(x)add(sg._a[+x.dataset.i])};
 function add(x){P.days[cur].stops.push({n:x.n,lat:+x.lat.toFixed(5),lon:+x.lon.toFixed(5)});render(true);setTimeout(()=>{const n=$('#plQ');if(n&&DESK.matches)n.focus()},400)}
 $('#plLink').onclick=()=>{const b=btoa(unescape(encodeURIComponent(JSON.stringify(P)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const u=location.origin+location.pathname+'#plan='+b;navigator.clipboard&&navigator.clipboard.writeText(u).then(()=>toast('Ссылка скопирована — вставьте в WhatsApp'),()=>prompt('Ссылка на план:',u))};
 $('#plPdf').onclick=()=>printPlan(RR);
 $('#plPng').onclick=()=>makePng(RR);
 $('#plImp').onclick=()=>$('#plFile').click();
 $('#plFile').onchange=e=>{const f=e.target.files[0];if(f)importFile(f);e.target.value=''};
 const dl=$('#plDel');if(dl)dl.onclick=()=>{if(!confirm('Удалить день '+(cur+1)+'?'))return;P.days.splice(cur,1);cur=Math.max(0,cur-1);render(true)};
 $('#plNew').onclick=()=>{if(!confirm('Начать новый план? Этот удалится.'))return;P=blank();cur=0;render(true)};
 $('#plOut').onclick=()=>{planExit();if(DESK.matches)routesList();else closeSheet()};
}

/* ---------- карта ---------- */
function draw(RR,fit){layer.clearLayers();const fb=[];
 RR.forEach((r,i)=>{const c=DAYC[i%DAYC.length],on=i===cur;
  if(r){L.polyline(r.geom,{color:'#fff',weight:on?10:7,opacity:on?.95:.5,interactive:false}).addTo(layer);
   L.polyline(r.geom,{color:c,weight:on?6:4,opacity:on?.95:.45,dashArray:r.approx?'8 8':null}).on('click',e=>{L.DomEvent.stop(e);cur=i;alt=null;render(true)}).addTo(layer);if(on)fb.push(...r.geom)}
  let k=0;eff(i).forEach(s=>{if(s.start)return;k++;
   L.marker([s.lat,s.lon],{icon:L.divIcon({className:'',html:'<div class="pl-mk" style="background:'+c+';opacity:'+(on?1:.6)+'">'+(on?k:'Д'+(i+1))+'</div>',iconSize:[24,24],iconAnchor:[12,12]}),zIndexOffset:on?3000:2000,title:s.n}).on('click',()=>{cur=i;render(true)}).addTo(layer);if(on)fb.push([s.lat,s.lon])});
  if(on){const st=eff(i);if(st[0]&&st[0].start)fb.push([st[0].lat,st[0].lon]);
   ['stay','food','fuel','wc'].forEach(k2=>{if(k2==='stay'&&isLast(i))return;const v=P.days[i].pk[k2];if(v==='none')return;
    let p=v?resolve(v):null;if(!p){const cs=k2==='stay'?stayC(lastOf(i)):roadC(k2,r);p=cs[0]}if(!p)return;
    L.marker([p.lat,p.lon],{icon:L.divIcon({className:'',html:'<div class="pl-pk" style="border-color:'+c+'">'+(p.kw&&k2!=='wc'?'⭐':K[k2].e)+'</div>',iconSize:[30,30],iconAnchor:[15,15]}),zIndexOffset:2500,title:K[k2].t+': '+(p.n||'')})
     .on('click',()=>{const full=pois.find(x=>x.id===p.id);if(full)openPoi(full)}).addTo(layer);if(k2==='stay')fb.push([p.lat,p.lon])})}
 });
 if(fit&&fb.length){const b=L.latLngBounds(fb);map.flyToBounds(b.pad(.15),DESK.matches?{duration:.9,maxZoom:13,paddingTopLeft:[430,140],paddingBottomRight:[30,30]}:{duration:.9,maxZoom:13,paddingBottomRight:[0,window.innerHeight*.45]})}}

/* ---------- PDF ---------- */
function printPlan(RR){
 let h='<h1>'+esc(P.name||'План тура')+' — King Wings</h1><p>'+P.days.length+' дн. · '+Math.round(RR.reduce((s,x)=>s+(x?x.km:0),0))+' км</p>';
 P.days.forEach((d,i)=>{const r=RR[i];h+='<h2>День '+(i+1)+(r?' · '+Math.round(r.km)+' км · ≈'+fh(r.h):'')+'</h2>';
  h+='<p><b>Маршрут:</b> '+eff(i).map(s=>esc(s.n)).join(' → ')+'</p>';
  ['stay','food','fuel','wc'].forEach(k=>{if(k==='stay'&&isLast(i))return;const v=d.pk[k];if(v==='none')return;let p=v?resolve(v):null;
   if(!p){const cs=k==='stay'?stayC(lastOf(i)):roadC(k,r);p=cs[0]}if(!p)return;
   h+='<p>'+K[k].e+' <b>'+K[k].t+':</b> '+esc(pName(p))+(ct(p)?' · '+esc(ct(p)):'')+(p.ad?' · '+esc(p.ad):'')+'</p>'})});
 h+='<p style="margin-top:14px;color:#555">Время — для автобуса/Sprinter, без остановок. Карта: trip.kingwingstravel-dmc.com/kgmap/</p>';
 pr.innerHTML=h;window.print()}



/* ---------- 📥 загрузить программу партнёра (PDF / Word / текст) → дни по Кыргызстану (14.12.2026) ---------- */
const NM=v=>' '+String(v||'').toLowerCase().replace(/ё/g,'е').replace(/ө/g,'о').replace(/[үұ]/g,'у').replace(/ң/g,'н').replace(/қ/g,'к').replace(/ғ/g,'г').replace(/ә/g,'а').replace(/і/g,'и')
 .replace(/[^a-zа-я0-9]+/g,' ').replace(/\s+/g,' ').trim()+' ';
const LAT=v=>v.replace(/[а-я]/g,c=>TR[c]!=null?TR[c]:c).replace(/ai/g,'ay');
const FAR=['Ташкент','Шымкент','Тараз'];
const ALIAS={'Бишкек':'bishkek|manas airport|аэропорт манас','Каракол':'karakol|dungan mosque|дунганск','Чолпон-Ата':'cholpon ata','Балыкчы':'balykchy|balykchi|rybachye','Кордай':'korday|kordai',
 'Каджи-Сай':'kadji sai|kaji say|kadzhi sai|kaji sai','Боконбаево':'bokonbaevo|bokonbayevo','Григорьевка':'grigorievka|grigoryevka','Ала-Арча':'ala archa','Кочкор':'kochkor|kochkorka',
 'Саты (Кольсай)':'saty','Чон-Кемин':'chon kemin','Тамга':'tamga','Тосор':'tosor','Тамчы':'tamchy|tamchi','Бостери':'bosteri','Ананьево':'ananyevo|ananevo','Тюп':'tyup','Ак-Суу':'ak suu','Кызыл-Суу':'kyzyl suu',
 'Таш-Рабат':'tash rabat','Нарын':'naryn','Ат-Баши':'at bashy|at bashi','Токмок':'tokmok|tokmak','Кант':'kant','Кемин':'kemin','Кеген':'kegen','Чункурчак':'chunkurchak','Кара-Балта':'kara balta','Кызарт':'kyzart','Бурана':'burana','Аэропорт Манас':'manas international|manas airport'};
const XP=[ // главные места: [название, lat, lon, 'синоним|синоним', слабое?]
 ['Иссык-Куль (Чолпон-Ата)',42.6492,77.0811,'иссык куль|issyk kul|issykkul|ысык кол|issyk kol',1],
 ['Граница Каркара',42.8010,79.1813,'каркара|каркыра|karkara|karkyra',0],['Граница Кордай',43.0257,74.7062,'korday border|kordai border|граница кордай|кпп кордай|kordai checkpoint',0],
 ['Барскоон, водопады',41.96,77.62,'барскоон|barskoon|barskaun',0],['Скалы Сказка',42.158,77.368,'сказка|skazka|fairy tale|fairytale',0],
 ['Джети-Огуз',42.33,78.23,'джети огуз|жети огуз|jety oguz|jeti oguz|djety oguz|jeti ogyz|seven bulls|семь быков',0],['Алтын-Арашан',42.37,78.62,'алтын арашан|altyn arashan|altyn-arashan',0],
 ['Чарынский каньон',43.35,79.08,'чарын|charyn|sharyn',0],['Кольсайские озёра',42.99,78.33,'кольсай|kolsai|kolsay',0],['Каинды (озеро)',42.985,78.465,'каинды|kaindy|kayindy',0],
 ['Сон-Куль (озеро)',41.84,75.13,'сон куль|son kul|song kol|songkol|son kol',0],['Таш-Рабат',40.82,75.29,'таш рабат|tash rabat',0],['Башня Бурана',42.7466,75.2497,'бурана|burana',0],
 ['Ала-Арча',42.56,74.48,'ала арча|ala archa',0],['Чон-Кемин',42.80,76.15,'чон кемин|chon kemin',0],['Григорьевское ущелье',42.72,77.47,'григорьевск|grigoriev',0],
 ['Семёновское ущелье',42.80,77.32,'семеновск|semenov|semyonov',0]];
let IMPL=null;
function impList(){if(IMPL)return IMPL;const L=[];
 const add=(n,lat,lon,keys,o)=>{const ks=new Set();keys.forEach(k=>{const a=NM(k).trim();if(a.length>=4){ks.add(a);ks.add(LAT(a))}});L.push(Object.assign({n,lat,lon,ks:[...ks]},o||{}))};
 XP.forEach(x=>add(x[0],x[1],x[2],[x[0].replace(/\(.*\)/,'')].concat(x[3].split('|')),{weak:x[4],key:1}));
 TOWNS.forEach(t=>{if(FAR.includes(t[0]))return;if(L.some(x=>!x.weak&&dist([x.lat,x.lon],[t[1],t[2]])<4000))return;add(t[0],t[1],t[2],[t[0].replace(/\(.*\)/,'')].concat((ALIAS[t[0]]||'').split('|')),{town:1})});
 // гостиницы и наши места — по уникальному названию
 const BAN=new Set(['кыргызстан','kyrgyzstan','казахстан','kazakhstan','алматы','almaty','астана','astana','central asia','ала тоо','ala too','tian shan','тянь шань','nomad','номад']);L.forEach(x=>x.ks.forEach(k=>BAN.add(k)));
 const GEN=/\b(hotel|guest ?house|hostel|resort|cafe|restaurant|отель|гостиница|гостевой дом|кафе|ресторан|юрточный|лагерь|camp|yurt|юрты|дом)\b/g;
 pois.forEach(p=>{if(!p.n||!(K.stay.g.includes(p.c)||K.food.g.includes(p.c)))return;const core=NM(p.n).replace(GEN,' ').replace(/\s+/g,' ').trim();if(core.length<(p.kw?4:6)||BAN.has(core)||BAN.has(LAT(core)))return;
  if(L.some(x=>x.ks.includes(core)))return;L.push({n:p.n,lat:p.lat,lon:p.lon,ks:[core,LAT(core)],poi:p,stay:K.stay.g.includes(p.c),food:K.food.g.includes(p.c)})});
 return IMPL=L}
function findIn(t,L,only){const tn=NM(t),tl=LAT(tn),out=[];
 L.forEach(x=>{if(only&&!only(x))return;let best=-1;x.ks.forEach(k=>{[tn,tl].forEach(s=>{const i=s.indexOf(' '+k+(k.length<6?' ':''));if(i>=0&&(best<0||i<best))best=i})});if(best>=0)out.push(Object.assign({},x,{at:best}))});
 return out.sort((a,b)=>a.at-b.at)}
const MON='jan|feb|mar|apr|may|mei|jun|jul|aug|agu|sep|okt|oct|nov|dec|des|янв|фев|мар|апр|мая|май|июн|июл|авг|сен|окт|ноя|дек';
function splitDays(text){
 const lines=text.split(/\r?\n/);const rxDay=/(?:^|[\s|(])(?:day|hari(?:\s*ke)?|kun|день|д\.)\s*[-–:]?\s*0?(\d{1,2})\b|(?:^|\s)0?(\d{1,2})\s*(?:-?й|-?ый)?\s*(?:день|kun)\b/i;
 const rxDate=new RegExp('^\\s*(?:[a-zа-я]{2,9},?\\s+)?0?(\\d{1,2})(?:st|nd|rd|th)?[\\s./-]*('+MON+')[a-zа-я]*\\b','i');
 const mk=(useDay)=>{const D=new Map();let cur=null;lines.forEach(l=>{let key=null;const s=l.trim();
   if(useDay){const m=s.slice(0,60).match(rxDay);if(m&&(/^\W*(day|hari|kun|день|\d)/i.test(s)||/\|\s*day/i.test(s)||/^\d{1,2}\s+[a-zа-я]{3}/i.test(s)))key='d'+(m[1]||m[2])}
   else{const m=s.match(rxDate);if(m)key='t'+(+m[1])+m[2].slice(0,3).toLowerCase()}
   if(key){cur=key;if(!D.has(key))D.set(key,{key,title:s.slice(0,90),txt:''})}
   if(cur)D.get(cur).txt+=l+'\n'});return [...D.values()]};
 let d=mk(true);if(d.length<2)d=mk(false);return d}
function parseItin(text){const L=impList(),days=splitDays(text),out=[],skip=[];
 days.forEach(d=>{const ln=d.txt.split('\n').map(x=>x.trim()).filter(Boolean);let tt=[];for(const x of ln){if(tt.length&&(x.length>75||/^\d{1,2}[:.]\d{2}|^(local|visits|highlights|overnight|meals)/i.test(x)))break;tt.push(x);if(tt.length>=3)break}
  const T=findIn(tt.join(' \n '),L,x=>!x.poi&&!x.weak).length>=2?findIn(tt.join(' \n '),L,x=>!x.poi):null;
  let f=T||findIn(ln.filter(x=>!/\b(if|otherwise|alternative|in case|если|в случае|либо)\b/i.test(x)).join('\n'),L,x=>!x.poi).slice(0,5);
  if(f.some(x=>!x.weak&&x.n!=='Бишкек'))f=f.filter(x=>!x.weak);
  const kept=[];f.forEach(x=>{const j=kept.findIndex(y=>y.n===x.n||(dist([y.lat,y.lon],[x.lat,x.lon])<15000&&(x.town||y.town)));if(j<0)kept.push(x);else if(x.key&&kept[j].town)kept[j]=x});f=kept;
  if(!f.length){skip.push(d.title);return}
  let st=f.map(x=>({n:x.n.replace(/ \(.*\)$/,''),lat:x.lat,lon:x.lon}));
  // ночёвка
  let stay=null;d.txt.split('\n').forEach(l=>{if(!/(overnight|night stay|ночл|ночев|ночёв|ночуем|menginap|bermalam|tunash|accommodation|hotel|отель|гостиниц|check[- ]?in)/i.test(l))return;
   const h=findIn(l,L,x=>x.poi&&x.stay).sort((a,b)=>((b.poi.kw|0)-(a.poi.kw|0))||a.at-b.at);if(h.length&&!stay)stay=h[0];
   if(!/(overnight|night stay|ночл|ночев|ночёв|ночуем|menginap|bermalam|tunash)/i.test(l))return;
   const t=findIn(l,L,x=>!x.poi&&!x.weak);if(t.length){const e=t[t.length-1],en=e.n.replace(/ \(.*\)$/,''),i=st.findIndex(s=>s.n===en);if(i>=0&&i!==st.length-1){st.push(st.splice(i,1)[0])}else if(i<0&&!st.some(q=>dist([q.lat,q.lon],[e.lat,e.lon])<15000)){st.push({n:en,lat:e.lat,lon:e.lon})}}});
  let food=null;d.txt.split('\n').forEach(l=>{if(food||!/(lunch|dinner|обед|ужин|makan)/i.test(l))return;const h=findIn(l,L,x=>x.poi&&x.food);if(h.length)food=h[0]});
  out.push({src:d.title,stops:st,pk:Object.assign({},stay?{stay:slim(stay.poi)}:{},food?{food:slim(food.poi)}:{})})});
 // убрать старт, если он = конец прошлого дня
 out.forEach((d,i)=>{if(i&&d.stops.length>1){const p=out[i-1].stops[out[i-1].stops.length-1];if(p&&d.stops[0].n===p.n)d.stops.shift()}});
 return {days:out,skip}}
async function loadLib(src,test){if(test())return;await new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
async function fileText(f){const ext=(f.name.split('.').pop()||'').toLowerCase();
 if(ext==='pdf'){await loadLib('lib/pdf.min.js',()=>window.pdfjsLib);pdfjsLib.GlobalWorkerOptions.workerSrc='lib/pdf.worker.min.js';
  const doc=await pdfjsLib.getDocument({data:await f.arrayBuffer()}).promise;let out='';
  for(let n=1;n<=doc.numPages;n++){const pg=await doc.getPage(n),tc=await pg.getTextContent();
   const it=tc.items.filter(i=>i.str&&i.str.trim()).map(i=>({s:i.str,x:i.transform[4],y:i.transform[5]})).sort((a,b)=>(b.y-a.y)||(a.x-b.x));
   const rows=[];let cur=null;it.forEach(i=>{if(!cur||Math.abs(cur.y-i.y)>3){cur={y:i.y,p:[]};rows.push(cur)}cur.p.push(i)});
   out+=rows.map(r=>r.p.sort((a,b)=>a.x-b.x).map(i=>i.s).join(' ').replace(/\s+/g,' ')).join('\n')+'\n'}return out}
 if(ext==='docx'){await loadLib('lib/mammoth.browser.min.js',()=>window.mammoth);const r=await mammoth.extractRawText({arrayBuffer:await f.arrayBuffer()});return r.value}
 if(/^(txt|text|csv|md)$/.test(ext))return await f.text();
 throw new Error('Этот формат не читаю. Нужен PDF, Word (.docx) или текст. Фото программы — пришлите текстом.')}
async function importFile(f){if(P.days.some(d=>d.stops.length)&&!confirm('Заменить текущий план программой из файла?'))return;toast('Читаю программу…');
 try{const t=await fileText(f);const r=parseItin(t);
  if(!r.days.length){alertBox('В программе не нашёл дней по Кыргызстану.','Проверено дней: '+r.skip.length+'. Если там есть Кыргызстан — пришлите файл Claude, он научит карту понимать такие программы.');return}
  P={name:f.name.replace(/\.[^.]+$/,'').slice(0,80),days:r.days.map(d=>({stops:d.stops,pk:d.pk,src:d.src})),skip:r.skip.slice(0,12)};cur=0;alt=null;
  render(true);toast('Готово: '+r.days.length+' дн. по Кыргызстану из программы')}
 catch(e){alertBox('Не получилось прочитать файл',String(e&&e.message||e))}}
function alertBox(t,s){openSheet('📥 Программа','<div class="pl-sum">'+esc(t)+'<small>'+esc(s)+'</small></div><div class="pl-btns"><button class="pri" id="plBack">← К плану</button></div>');$('#plBack').onclick=()=>render()}

/* ---------- 🖼 картинка PNG для гида и водителя ---------- */
async function makePng(RR){
 toast('Рисую картинку…');
 const W=1200,F='-apple-system,"Segoe UI",Roboto,Arial,sans-serif',SC=2;
 // строки списка
 const lines=[];P.days.forEach((d,i)=>{const r=RR[i],c=DAYC[i%DAYC.length];
  lines.push({t:'День '+(i+1)+(r?'  ·  '+Math.round(r.km)+' км  ·  ≈'+fh(r.h):''),c,h:1});
  lines.push({t:eff(i).map(x=>x.n).join('  →  '),c:'#14213d',b:1});
  if(r&&r.off)lines.push({t:'⚠️ ≈'+r.off.toFixed(1).replace('.',',')+' км без асфальта — 4×4 или пешком',c:'#c92a2a'});
  ['stay','food','fuel','wc'].forEach(k=>{const p=pickOf(i,k,r);if(!p)return;lines.push({t:K[k].e+'  '+K[k].t+': '+pName(p)+(ct(p)?'  —  '+ct(p):''),c:'#343a40'})});
  lines.push({gap:1})});
 const cv=document.createElement('canvas'),x=cv.getContext('2d');x.font='26px '+F;
 const wrap=(t,w)=>{const o=[];let cur='';t.split(' ').forEach(wd=>{const n=cur?cur+' '+wd:wd;if(x.measureText(n).width>w&&cur){o.push(cur);cur=wd}else cur=n});if(cur)o.push(cur);return o};
 let LH=0;const L2=[];lines.forEach(l=>{if(l.gap){L2.push(l);LH+=14;return}x.font=(l.h?'800 34px ':l.b?'700 27px ':'26px ')+F;wrap(l.t,W-110).forEach((t,j)=>{L2.push(Object.assign({},l,{t,ind:j>0}));LH+=l.h?50:38})});
 const pts=[];RR.forEach((r,i)=>{if(r)pts.push(...r.geom);eff(i).forEach(s=>pts.push([s.lat,s.lon]))});
 if(!pts.length){toast('Сначала добавьте места');return}
 const mx=l=>l/360+.5,my=a=>{const s=Math.sin(a*Math.PI/180);return .5-Math.log((1+s)/(1-s))/(4*Math.PI)};
 let x0=1,x1=0,y0=1,y1=0;pts.forEach(p=>{const a=mx(p[1]),b=my(p[0]);x0=Math.min(x0,a);x1=Math.max(x1,a);y0=Math.min(y0,b);y1=Math.max(y1,b)});
 const pad=70,MH=Math.round(Math.max(520,Math.min(1100,(y1-y0)/Math.max(x1-x0,1e-6)*(W-2*pad)+2*pad+40)));
 const H=120+MH+40+LH+70;cv.width=W*SC;cv.height=H*SC;x.scale(SC,SC);
 x.fillStyle='#f4f7fb';x.fillRect(0,0,W,H);
 // шапка
 x.fillStyle='#14213d';x.fillRect(0,0,W,120);x.fillStyle='#fff';x.font='800 40px '+F;x.fillText('King Wings  ·  '+(P.name||'План тура'),36,58,W-72);
 const tk=RR.reduce((a,r)=>a+(r?r.km:0),0);x.font='26px '+F;x.fillStyle='#ffd43b';x.fillText(P.days.length+' дн.  ·  '+Math.round(tk)+' км  ·  Кыргызстан',36,98);
 // карта: проекция
 const k=Math.min((W-2*pad)/Math.max(x1-x0,1e-6),(MH-2*pad)/Math.max(y1-y0,1e-6)),ox=(W-(x1-x0)*k)/2,oy=120+(MH-(y1-y0)*k)/2;
 const P2=p=>[ox+(mx(p[1])-x0)*k,oy+(my(p[0])-y0)*k];
 x.save();x.beginPath();x.rect(0,120,W,MH);x.clip();x.fillStyle='#e9eef2';x.fillRect(0,120,W,MH);
 const poly=(g,col,w,dash)=>{x.beginPath();g.forEach((p,j)=>{const q=P2(p);j?x.lineTo(q[0],q[1]):x.moveTo(q[0],q[1])});x.strokeStyle=col;x.lineWidth=w;x.lineJoin=x.lineCap='round';x.setLineDash(dash||[]);x.stroke();x.setLineDash([])};
 // подложка как на карте: туристическая (Esri рельеф) или подробная (OSM) — те же тайлы, что видит владелец
 const img=src=>new Promise(ok=>{const m=new Image();m.crossOrigin='anonymous';let done=0;const t=setTimeout(()=>{if(!done){done=1;ok(null)}},9000);m.onload=()=>{if(!done){done=1;clearTimeout(t);ok(m)}};m.onerror=()=>{if(!done){done=1;clearTimeout(t);ok(null)}};m.src=src});
 const zf=Math.log2(k/256),osm=zf>=10.5,tz=Math.max(1,Math.min(osm?17:9,Math.floor(zf+(osm?.3:0)))),n2=2**tz;
 const wx0=x0+(0-ox)/k,wx1=x0+(W-ox)/k,wy0=y0+(120-oy)/k,wy1=y0+(120+MH-oy)/k,jobs=[];
 for(let ty=Math.floor(wy0*n2);ty<=Math.floor(wy1*n2);ty++)for(let tx=Math.floor(wx0*n2);tx<=Math.floor(wx1*n2);tx++){
  const u=osm?'https://tile.openstreetmap.org/'+tz+'/'+tx+'/'+ty+'.png':'https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/'+tz+'/'+ty+'/'+tx;
  jobs.push(img(u).then(m=>({m,tx,ty})))}
 const tiles=await Promise.all(jobs);x.filter=osm?'saturate(.3) brightness(1.07) contrast(.92)':'saturate(1.15) brightness(1.04)';
 tiles.forEach(t=>{if(t.m)x.drawImage(t.m,ox+(t.tx/n2-x0)*k,oy+(t.ty/n2-y0)*k,k/n2+1,k/n2+1)});x.filter='none';
 if(!tiles.some(t=>t.m)){const ik=P2([42.45,77.30]);x.fillStyle='#a5d8ff';x.beginPath();x.ellipse(ik[0],ik[1],Math.max(20,k*(mx(78.3)-mx(76.2))/2),Math.max(8,k*(my(42.25)-my(42.75))/2),-.12,0,7);x.fill()}
 // наши дороги — как на карте, цветом
 routes.forEach(r=>{poly(r.g,'rgba(255,255,255,.85)',r.main?6:4);poly(r.g,r.color,r.main?3.5:2.2,r.main?null:[6,7])});
 // нарисованные главные места (озёра, горы, Бурана…) — как на туристической карте
 if(!osm&&window.KG_TOUR){const ims=await Promise.all(KG_TOUR.PLACES.map(pl=>img('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(KG_TOUR.ICON[pl[1]]))));
  KG_TOUR.PLACES.forEach((pl,j)=>{const m=ims[j];if(!m)return;const q=P2([pl[2],pl[3]]),sc=Math.min(1.4,Math.max(.7,(zf-6)*.45))*pl[4];if(q[0]<-40||q[0]>W+40||q[1]<130||q[1]>120+MH-20)return;
   const w=m.width*sc,h=m.height*sc;x.drawImage(m,q[0]-w/2,q[1]-h/2,w,h);x.font='italic 800 '+Math.round(14*Math.min(1.3,sc))+'px Georgia,serif';x.textAlign='center';x.lineWidth=4;x.strokeStyle='rgba(255,255,255,.9)';x.strokeText(pl[0],q[0],q[1]+h/2+14);x.fillStyle='#3b2a1a';x.fillText(pl[0],q[0],q[1]+h/2+14)});
  x.textAlign='left'}
 RR.forEach((r,i)=>{if(!r)return;poly(r.geom,'#fff',12);poly(r.geom,DAYC[i%DAYC.length],7,r.approx?[14,10]:null)});
 x.font='600 20px '+F;x.textAlign='center';
 RR.forEach((r,i)=>{const c=DAYC[i%DAYC.length];const st=pickOf(i,'stay',r);if(st){const q=P2([st.lat,st.lon]);x.fillStyle='#fff';x.strokeStyle=c;x.lineWidth=4;x.beginPath();x.arc(q[0],q[1],19,0,7);x.fill();x.stroke();x.font='20px '+F;x.fillText('🛏',q[0],q[1]+7)}
  let n=0;eff(i).forEach(s=>{if(s.start)return;n++;const q=P2([s.lat,s.lon]);x.fillStyle=c;x.strokeStyle='#fff';x.lineWidth=3;x.beginPath();x.arc(q[0],q[1],17,0,7);x.fill();x.stroke();x.fillStyle='#fff';x.font='800 17px '+F;x.fillText('Д'+(i+1),q[0],q[1]+6)})});
 const mk=[];RR.forEach((r,i)=>{eff(i).forEach(s=>{if(!s.start)mk.push(P2([s.lat,s.lon]))});const st=pickOf(i,'stay',r);if(st)mk.push(P2([st.lat,st.lon]))});
 const boxes=mk.map(q=>[q[0]-19,q[1]-19,q[0]+19,q[1]+19]),free=(b)=>!boxes.some(o=>b[0]<o[2]&&b[2]>o[0]&&b[1]<o[3]&&b[3]>o[1]);
 const lab=(t,lat,lon,big)=>{const q=P2([lat,lon]);if(q[1]<150||q[1]>120+MH-60||(!big&&(q[0]<40||q[0]>W-40)))return;x.font=(big?'700 22px ':'600 19px ')+F;const w=x.measureText(t).width/2+6,cx=Math.min(W-12-w,Math.max(12+w,q[0])),dy=big?22:6;let b=[cx-w,q[1]-dy-28,cx+w,q[1]-dy];if(!free(b))b=[cx-w,q[1]+dy,cx+w,q[1]+dy+28];if(!free(b))return;boxes.push(b);
  x.fillStyle='rgba(255,255,255,.8)';x.fillRect(b[0],b[1],b[2]-b[0],b[3]-b[1]);x.fillStyle=big?'#14213d':'#6c757d';x.fillText(t,cx,b[3]-7)};
 const stopN=new Set();P.days.forEach((d,i)=>eff(i).forEach(s=>stopN.add(s.n)));
 P.days.forEach((d,i)=>eff(i).forEach(s=>{if(!s.start)lab(s.n.replace(/ \(.*\)$/,''),s.lat,s.lon,1)}));
 TOWNS.filter(t=>t[3]).forEach(t=>{if(!stopN.has(t[0]))lab(t[0],t[1],t[2],0)});
 x.restore();x.textAlign='left';
 // легенда дней
 let lx=24;x.font='800 20px '+F;P.days.forEach((d,i)=>{const t='День '+(i+1),w=x.measureText(t).width+28;x.fillStyle=DAYC[i%DAYC.length];x.fillRect(lx,120+MH-44,w,30);x.fillStyle='#fff';x.fillText(t,lx+14,120+MH-22);lx+=w+8});
 // список
 let y=120+MH+50;L2.forEach(l=>{if(l.gap){y+=14;return}x.fillStyle=l.c;x.font=(l.h?'800 34px ':l.b?'700 27px ':'26px ')+F;
  if(l.h&&!l.ind){x.fillRect(40,y-28,8,36)}x.fillText(l.t,l.h?60:(l.ind?84:60),y);y+=l.h?50:38});
 x.fillStyle='#868e96';x.font='20px '+F;x.fillText('Время — для автобуса/Sprinter, без остановок · trip.kingwingstravel-dmc.com/kgmap',40,H-28);
 const blob=await new Promise(r=>cv.toBlob(r,'image/png'));const fn=((P.name||'Маршрут')+' King Wings').replace(/[^\wа-яё\- ]/gi,'').trim().slice(0,60)+'.png';
 const file=new File([blob],fn,{type:'image/png'});
 if(!DESK.matches&&navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:fn});return}catch(e){if(e&&e.name==='AbortError')return}}
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=fn;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000);toast('Картинка сохранена: '+fn)}

/* ---------- вход / выход ---------- */
window.planOpen=function(){if(!window.PLAN_ON){window.PLAN_ON=true;onlyRoute=null;stopBus();Object.values(lines).forEach(l=>l.ln.setStyle({opacity:.15}));layer.addTo(map);document.body.classList.add('planon');apply()}
 if(DESK.matches)closeCard();render(true)};
window.planExit=function(){if(!window.PLAN_ON)return;window.PLAN_ON=false;document.body.classList.remove('planon');map.removeLayer(layer);Object.values(lines).forEach(l=>l.ln.setStyle({opacity:.95}));apply()};
map.on('click',e=>{if(!window.PLAN_ON||(typeof measMode!=='undefined'&&measMode))return;
 P.days[cur].stops.push({n:nearTown(e.latlng.lat,e.latlng.lng),lat:+e.latlng.lat.toFixed(5),lon:+e.latlng.lng.toFixed(5)});render()});
// в карточке места — «В план»
window.planHook=function(p){if(!window.PLAN_ON)return;const box=$(DESK.matches?'#cdB':'#shB');if(!box)return;const g=C2G[p.c];
 const kind=K.stay.g.includes(p.c)?'stay':K.food.g.includes(p.c)?'food':p.c==='fuel'?'fuel':p.c==='wc'?'wc':null;
 const d=document.createElement('div');d.className='pl-hook';
 d.innerHTML='<b>📅 В план · день '+(cur+1)+'</b><button data-a="stop">📍 Остановка</button>'+(kind&&!(kind==='stay'&&isLast(cur))?'<button data-a="'+kind+'">'+K[kind].e+' '+K[kind].t+' дня '+(cur+1)+'</button>':'')+(DESK.matches?'':'<button data-a="back" style="background:#eef2f7;color:#14213d">← К плану</button>');
 box.prepend(d);
 d.onclick=e=>{const b=e.target.closest('button');if(!b)return;const a=b.dataset.a;
  if(a==='stop')P.days[cur].stops.push({n:p.n||(CATS[p.c]||{}).t,lat:+p.lat.toFixed(5),lon:+p.lon.toFixed(5)});
  else if(a!=='back')P.days[cur].pk[a]=slim(p);
  if(DESK.matches)closeCard();render(a==='stop');if(a!=='back')toast('Добавлено в день '+(cur+1))}};
// кнопка на телефоне
const bp=$('#bPlan');if(bp)bp.onclick=()=>planOpen();
if(fromLink){setTimeout(()=>{planOpen();save();toast('План открыт по ссылке')},600)}
})();
