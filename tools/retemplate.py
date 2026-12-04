"""Пересобрать уже опубликованную группу на текущем шаблоне, ничего не меняя в данных (04.12.2026).
Usage: python3 tools/retemplate.py CODE PIN [CODE PIN ...]
Берёт данные из самой страницы g/<CODE>/index.html (расшифровка по PIN), коды команды/партнёра (хеши),
ссылка, PIN, язык, название — прежние. Логотип агента — из brands/<CODE>.png, если есть."""
import sys,os,re,json,base64,subprocess,tempfile
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives import hashes
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def one(code,pin):
    d=os.path.join(R,'g',code);h=open(os.path.join(d,'index.html'),encoding='utf8').read()
    s,i,c,n=re.search(r'const D=\{s:"([^"]+)",i:"([^"]+)",c:"([^"]+)",n:(\d+)\}',h).groups();u=base64.b64decode
    pt=AESGCM(PBKDF2HMAC(hashes.SHA256(),32,u(s),int(n)).derive(pin.encode())).decrypt(u(i),u(c),None).decode()
    j=pt.index('const G=')+8;G,_=json.JSONDecoder().raw_decode(pt[j:])
    if os.path.exists(os.path.join(R,'brands',code+'.png')): G['logo']={'mode':'agent','imgs':[]}
    m=json.load(open(os.path.join(d,'manifest.webmanifest'),encoding='utf8'))
    title=re.sub(r'^King Wings · ','',m['name'])
    lang=G.get('lang') or 'en'
    t=tempfile.mkdtemp();gj=os.path.join(t,'g.json');gh=os.path.join(t,'g.html')
    json.dump(G,open(gj,'w'),ensure_ascii=False)
    subprocess.run(['python3',os.path.join(R,'tools','build_guide.py'),gj,gh],check=True,cwd=R)
    subprocess.run(['python3',os.path.join(R,'tools','publish.py'),gh,code,pin,title,'.',lang],check=True,cwd=R)
a=sys.argv[1:]
for k in range(0,len(a),2): one(a[k],a[k+1])
