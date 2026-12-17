"""Временная проба строения страниц (17.12.2026) — для робота цен."""
import json
from playwright.sync_api import sync_playwright
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
B='https://www.booking.com/hotel/kz/mildom-residence.en-gb.html?checkin=2026-12-21&checkout=2026-12-25&group_adults=2&no_rooms=1&group_children=0&selected_currency=KZT'
A='https://www.agoda.com/mildom-residence/hotel/almaty-kz.html?checkIn=2026-12-21&los=4&adults=2&rooms=1&currency=KZT'
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(locale='en-GB',viewport={'width':1366,'height':900},user_agent=UA)
    pg=ctx.new_page(); pg.goto(B,wait_until='domcontentloaded',timeout=60000); pg.wait_for_timeout(9000)
    r=pg.evaluate("""()=>{const t=document.querySelector('#hprt-table');const rows=t?[...t.querySelectorAll('tbody tr')]:[];
      return {rows:rows.length, sample:rows.slice(0,10).map(tr=>({cls:tr.className.slice(0,80), cells:[...tr.children].map(td=>(td.className.split(' ').slice(0,2).join('.')+' :: '+td.innerText.replace(/\\s+/g,' ').slice(0,260)))})),
      vat:(document.body.innerText.match(/[^\\n]{0,80}VAT[^\\n]{0,80}/g)||[]).slice(0,4)}}""")
    print('BOOKING',json.dumps(r,ensure_ascii=False,indent=1)[:9000])
    pg2=ctx.new_page(); pg2.goto(A,wait_until='domcontentloaded',timeout=60000); pg2.wait_for_timeout(12000)
    pg2.mouse.wheel(0,3000); pg2.wait_for_timeout(5000)
    r=pg2.evaluate("""()=>{const q=s=>document.querySelectorAll(s).length;const c={};
      ['[data-selenium="MasterRoom"]','[data-selenium="ChildRoomsList-room"]','[data-selenium="PriceDisplay"]','[data-element-name="master-room"]','[data-ppapi="room-price"]','[data-selenium="masterroom-title-name"]','[data-element-name="child-room"]','[class*=MasterRoom]','[class*=ChildRoom]'].forEach(s=>c[s]=q(s));
      const ds={};document.querySelectorAll('[data-selenium],[data-element-name],[data-ppapi]').forEach(e=>{['data-selenium','data-element-name','data-ppapi'].forEach(a=>{const v=e.getAttribute(a);if(v&&/room|price|breakfast|benefit/i.test(v))ds[a+'='+v]=(ds[a+'='+v]||0)+1})});
      const el=document.querySelector('[data-selenium="MasterRoom"]')||document.querySelector('[data-element-name="master-room"]');
      const idx=document.body.innerText.search(/Select your room|Select room|Room types|rooms? available/i);
      return {counts:c, attrs:ds, first:el?el.innerText.replace(/\\s+/g,' ').slice(0,1800):'', around:document.body.innerText.slice(Math.max(0,idx),idx+2500).replace(/\\n+/g,' | ')}}""")
    print('AGODA',json.dumps(r,ensure_ascii=False,indent=1)[:12000])
    b.close()
