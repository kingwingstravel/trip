"""Временная проверка адресов отелей (17.12.2026)."""
from playwright.sync_api import sync_playwright
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
B=['the-ritz-carlton-almaty','renion-city-almaty','shera-park-inn','resident-abay','kazzhol-park','kazzhol-park-almaty','kazzhol','kazzhol-almaty','astra','astra-almaty','sarayshik','mildom-premium','kazakhstan','rixos-almaty','grand-sapphire','grand-sapphire-almaty','swissotel-wellness-resort-alatau-almaty']
A=['the-ritz-carlton-almaty','renion-city-hotel','shera-inn-hotel','shera-park-inn-hotel','resident-hotel-abay','kazzhol-park-hotel','kazzhol-park-hotel-almaty','kazzhol-hotel-almaty','hotel-kazzhol-almaty','astra-hotel','astra-hotel-almaty','saraishyq-hotel','saraichik-hotel','mildom-premium-hotel','kazakhstan-hotel','hotel-kazakhstan','rixos-almaty-hotel','rixos-almaty','grand-sapphire-hotel','grand-sapphire-hotel-almaty','swissotel-wellness-resort-alatau-almaty']
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='en-GB',user_agent=UA,viewport={'width':1366,'height':900})
    for s in B:
        pg=ctx.new_page()
        try:
            pg.goto('https://www.booking.com/hotel/kz/%s.en-gb.html?checkin=2027-01-12&checkout=2027-01-14&group_adults=2&no_rooms=1&selected_currency=KZT'%s,wait_until='domcontentloaded',timeout=45000); pg.wait_for_timeout(2500)
            h=pg.evaluate("()=>{const e=document.querySelector('h2.pp-header__title, [data-testid=\"title\"], h2');return e?e.innerText.slice(0,60):''}")
            print('B|',s,'|','/hotel/kz/'+s in pg.url,'|',h,'|',pg.title()[:60],'| table:',pg.evaluate("()=>!!document.querySelector('#hprt-table')"))
        except Exception as e: print('B|',s,'| ERR',str(e)[:80])
        pg.close()
    for s in A:
        pg=ctx.new_page()
        try:
            r=pg.goto('https://www.agoda.com/%s/hotel/almaty-kz.html?checkIn=2027-01-12&los=2&adults=2&rooms=1&currency=KZT'%s,wait_until='domcontentloaded',timeout=45000); pg.wait_for_timeout(6000)
            nav=pg.evaluate("()=>{const e=document.querySelector('[data-element-name=\"cheapest-room-price-property-nav-bar\"]');return e?e.innerText:''}")
            print('A|',s,'|',r.status if r else '','|',s in pg.url,'|',pg.title()[:70],'|',nav)
        except Exception as e: print('A|',s,'| ERR',str(e)[:80])
        pg.close()
    b.close()
