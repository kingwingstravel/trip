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
 return pois.filter(p=>K.stay.g.includes(p.c)&&(p.n||p.kw)).map(p=>Object.assign({},p,{_d:dist([end.lat,end.lon],[p.lat,p.lon])})).filter(p=>p._d<(p.kw?30000:15000))
  .sort((a,b)=>(a._d/1000-(a.kw?25:0)-hasPh(a)*2)-(b._d/1000-(b.kw?25:0)-hasPh(b)*2)).slice(0,8)}
function roadC(k,R){if(!R)return [];const S=R.S,B=bbox(S,.12),mid=R.km/2,lim=k==='food'?3000:k==='fuel'?1500:1000;
 return pois.filter(p=>K[k].g.includes(p.c)&&inB(B,p)&&(k==='wc'||p.n||p.kw)).map(p=>{const a=along(S,p.lat,p.lon);return Object.assign({},p,{_d:a.d,_km:a.km})})
  .filter(p=>p._d<=(p.kw?8000:lim)&&(k!=='food'||R.km<80||(p._km>R.km*.15&&p._km<R.km*.9)))
  .sort((a,b)=>sc(a)-sc(b)).slice(0,8);
 function sc(p){return Math.abs(p._km-mid)+p._d/1000*3-(p.kw?60:0)-hasPh(p)*4}}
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
 h+='<div class="pl-days">'+P.days.map((x,i)=>'<button data-d="'+i+'" class="'+(i===cur?'on':'')+'" style="--c:'+DAYC[i%DAYC.length]+'">День '+(i+1)+'</button>').join('')+'<button class="add" data-add="1">＋ день</button></div>';
 h+='<div class="pl-sec">Куда едем · день '+(cur+1)+'</div><ol class="pl-stops" style="--c:'+c+'">';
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
   h+='<div class="pl-row"><span class="e">'+K[k].e+'</span><div class="t" data-go="'+k+'"><small>'+K[k].t+(v?' · выбрано':'')+'</small><b>'+esc(p.n||(CATS[p.c]||{}).t)+'</b><span>'+esc(info)+'</span></div>'+
    (hasPh(p)?'<a href="tel:'+p.ph[0]+'" title="'+esc(fmtPh(p.ph[0]))+'">📞</a>':'')+
    (cs.length>1||v?'<button class="pl-x pl-more" data-alt="'+k+'" title="Другие варианты">'+(alt===k?'▲':'⇄ ещё '+(cs.filter(x=>x.id!==p.id).length))+'</button>':'')+'<button class="pl-x" data-x="'+k+'" title="Убрать">✕</button></div>';
   if(alt===k){h+='<div class="pl-alts">'+cs.filter(x=>x.id!==p.id).slice(0,7).map(x=>'<div data-pick="'+k+'" data-id="'+esc(x.id)+'">'+(x.kw?'⭐ ':'')+esc(x.n||(CATS[x.c]||{}).t)+' <small>· '+(x._km!=null?Math.round(x._km)+' км от старта':(x._d/1000).toFixed(1)+' км')+(hasPh(x)?' · 📞':'')+'</small></div>').join('')+'<div class="pl-tip" style="cursor:default">или нажмите любую точку на карте → «В план»</div></div>'}
  })}
 const tk=RR.reduce((s,x)=>s+(x?x.km:0),0),th=RR.reduce((s,x)=>s+(x?x.h:0),0);
 h+='<div class="pl-foot">Весь тур: '+P.days.length+' дн. · '+Math.round(tk)+' км · ≈'+fh(th)+' в пути</div>';
 h+='<div class="pl-btns"><button class="pri" id="plLink">🔗 Ссылка</button><button id="plPdf">🖨 PDF</button>'+(P.days.length>1?'<button id="plDel">Удалить день '+(cur+1)+'</button>':'')+'<button id="plNew">🗑 Новый план</button><button id="plOut">✕ Выйти из плана</button></div>';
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
   h+='<p>'+K[k].e+' <b>'+K[k].t+':</b> '+esc(p.n||(CATS[p.c]||{}).t)+(p.ph&&p.ph.length?' · '+p.ph.map(fmtPh).join(', '):'')+(p.ad?' · '+esc(p.ad):'')+'</p>'})});
 h+='<p style="margin-top:14px;color:#555">Время — для автобуса/Sprinter, без остановок. Карта: trip.kingwingstravel-dmc.com/kgmap/</p>';
 pr.innerHTML=h;window.print()}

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
