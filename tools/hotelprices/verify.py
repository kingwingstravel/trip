"""Временная проверка адресов отелей (17.12.2026): открывается ли страница и тот ли отель."""
from playwright.sync_api import sync_playwright
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
B={'ritz':['the-ritz-carlton-almaty'],'renion city':['renion-city-almaty'],'shera':['shera-park-inn'],'resident abay':['resident-abay'],
 'kazzhol park':['kazzhol-park-almaty','kazzhol-park','kazzhol-park-hotel','kazzhol-park-hotel-almaty'],'kazzhol':['kazzhol','kazzhol-almaty','kazzhol-hotel-almaty','kazzhol-hotel'],
 'astra':['astra','astra-almaty','astra-hotel-almaty','astra-almaty1'],'saraishyq':['sarayshik'],'mildom premium':['mildom-premium'],'mildom hotel':['mildom-apartments'],
 'kazakhstan':['kazakhstan'],'rixos':['rixos-almaty'],'grand sapphire':['grand-sapphire','grand-sapphire-almaty','grand-sapphire-hotel','sapphire'],
 'swissotel':['swissotel-wellness-resort-alatau-almaty'],'almaty hotel':['alma-ata'],'park hotel':['park-hotel-almaty','park-almaty','park-hotel-almaty-almaty','parkhotel-almaty']}
A={'renion city':['renion-city-hotel','renion-city-hotel-almaty'],'shera':['shera-inn-hotel','shera-park-inn-hotel'],'resident abay':['resident-hotel-abay'],
 'kazzhol park':['kazzhol-park-hotel','kazzhol-park-hotel-almaty'],'kazzhol':['kazzhol-hotel-almaty','kazzhol-hotel','hotel-kazzhol-almaty'],'astra':['astra-hotel','astra-hotel-almaty'],
 'saraishyq':['saraishyq-hotel','saraichik-hotel'],'mildom premium':['mildom-premium-hotel'],'mildom hotel':['mildom-hotel'],'kazakhstan':['kazakhstan-hotel','hotel-kazakhstan'],
 'rixos':['rixos-almaty-hotel','rixos-almaty'],'grand sapphire':['grand-sapphire-hotel','grand-sapphire-hotel-almaty'],'swissotel':['swissotel-wellness-resort-alatau-almaty'],
 'almaty hotel':['almaty-hotel'],'park hotel':['park-hotel-almaty'],'ritz':['the-ritz-carlton-almaty']}
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='en-GB',user_agent=UA,viewport={'width':1366,'height':900}); pg=ctx.new_page()
    for k,ss in B.items():
        for s in ss:
            try:
                r=pg.goto('https://www.booking.com/hotel/kz/%s.en-gb.html'%s,wait_until='domcontentloaded',timeout=45000); pg.wait_for_timeout(1500)
                print('B|%s|%s|%s|%s|%s'%(k,s,r.status if r else '',pg.url.split('?')[0][-60:],pg.title()[:70]))
            except Exception as e: print('B|%s|%s|ERR %s'%(k,s,str(e)[:60]))
    for k,ss in A.items():
        for s in ss:
            try:
                r=pg.goto('https://www.agoda.com/%s/hotel/almaty-kz.html'%s,wait_until='domcontentloaded',timeout=45000); pg.wait_for_timeout(2500)
                print('A|%s|%s|%s|%s|%s'%(k,s,r.status if r else '',pg.url.split('?')[0][-60:],pg.title()[:70]))
            except Exception as e: print('A|%s|%s|ERR %s'%(k,s,str(e)[:60]))
    b.close()
