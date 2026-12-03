"""03.12.2026 (владелец): значок на главном экране / вкладке с пометкой роли, чтобы не перепутать:
TOURIST (синий), GUIDE (зелёный — код команды), PARTNER (красный — код партнёра).
make(src_png, out_dir) -> пишет out_dir/icon-{192,512}-{t,g,p}.png. Полосы готовые: tools/badges/{t,g,p}.png (шрифт не нужен)."""
import os
from PIL import Image
here=os.path.dirname(os.path.abspath(__file__))
def make(src,out):
    ic=Image.open(src).convert('RGBA');bg=ic.getpixel((2,2))
    for k in 'tgp':
        c=Image.new('RGBA',(512,512),bg[:3]+(255,));top=512-140
        s=min(512/ic.width,(top-12)/ic.height);im=ic.resize((max(1,int(ic.width*s)),max(1,int(ic.height*s))),Image.LANCZOS)
        c.alpha_composite(im,((512-im.width)//2,(top-im.height)//2+6))
        c.alpha_composite(Image.open(os.path.join(here,'badges',k+'.png')).convert('RGBA'),(0,top))
        c=c.convert('RGB')
        c.save(os.path.join(out,f'icon-512-{k}.png'),optimize=True)
        c.resize((192,192),Image.LANCZOS).save(os.path.join(out,f'icon-192-{k}.png'),optimize=True)
