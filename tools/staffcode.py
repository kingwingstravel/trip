"""Print a 6-digit code, different from the group PIN and any other codes given:
  python3 staffcode.py PIN              → код команды (B26: владелец, Санжар, гид) — staffCode
  python3 staffcode.py PIN КОД_КОМАНДЫ  → код партнёра (B27: только смотреть) — partnerCode
Never shown to tourists."""
import sys,secrets
skip=set(a.strip() for a in sys.argv[1:])
while True:
    c='%06d'%secrets.randbelow(10**6)
    if c not in skip and len(set(c))>2: break
print(c)
