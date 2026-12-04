import json,io,urllib.request
from PIL import Image,ImageDraw
c=json.load(open('tmp/cand.json'))
for h,urls in c.items():
    th=[]
    for i,u in enumerate(urls):
        try:
            r=urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'});im=Image.open(io.BytesIO(urllib.request.urlopen(r,timeout=40).read())).convert('RGB')
            sz=im.size;im.thumbnail((400,300));t=Image.new('RGB',(400,330),'white');t.paste(im,(0,0));ImageDraw.Draw(t).text((5,305),f'#{i} {sz[0]}x{sz[1]}',fill='red');th.append(t)
        except Exception as e: print('fail',h,i,e)
    if not th: continue
    cols=4;rows=(len(th)+cols-1)//cols;S=Image.new('RGB',(400*cols,330*rows),'gray')
    for k,t in enumerate(th):S.paste(t,((k%cols)*400,(k//cols)*330))
    S.save(f'tmp/{h}.jpg',quality=70);print('ok',h,len(th))
