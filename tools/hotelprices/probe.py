"""Проба 17.12.2026: пускает ли Booking / Trip.com / Agoda робота GitHub (без Claude, бесплатно)."""
import re, sys
from playwright.sync_api import sync_playwright
URLS = {
 'booking': 'https://www.booking.com/hotel/kz/mildom-residence.en-gb.html?checkin=2026-12-21&checkout=2026-12-25&group_adults=2&no_rooms=1&group_children=0&selected_currency=KZT',
 'trip': 'https://www.trip.com/hotels/detail/?hotelId=133278857&checkIn=2026-12-21&checkOut=2026-12-25&adult=2&curr=KZT',
 'agoda': 'https://www.agoda.com/mildom-residence/hotel/almaty-kz.html?checkIn=2026-12-21&los=4&adults=2&currency=KZT',
}
with sync_playwright() as p:
    b = p.chromium.launch()
    for name, url in URLS.items():
        try:
            ctx = b.new_context(locale='en-GB', viewport={'width': 1280, 'height': 900}, user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')
            pg = ctx.new_page(); pg.goto(url, wait_until='domcontentloaded', timeout=60000); pg.wait_for_timeout(9000)
            t = pg.inner_text('body')
            prices = re.findall(r'KZT\s?[\d,]{5,}|[\d,]{5,}\s?KZT|₸\s?[\d,\s]{5,}', t)
            print(name, '| title:', pg.title()[:70], '| chars:', len(t), '| prices found:', len(prices), prices[:6], '| captcha:', bool(re.search(r'captcha|are you a robot|unusual traffic|access denied|verify you are human', t, re.I)))
            ctx.close()
        except Exception as e: print(name, '| ERROR', str(e)[:160])
    b.close()
