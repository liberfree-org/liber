import numpy as np
from scipy import ndimage as nd
from PIL import Image
def hx(c): return np.array([int(c[i:i+2],16) for i in (1,3,5)],'float32')
def ramp(v,stops):
    xs=[a for a,_ in stops]; cs=np.array([hx(c) for _,c in stops])
    return np.stack([np.interp(v,xs,cs[:,i]) for i in range(3)],-1).astype('float32')
LAND=[(0,'#dccf9c'),(120,'#dcc98f'),(350,'#dbb878'),(700,'#d0a065'),(1200,'#bd8656'),(1800,'#b58a68'),(2400,'#dccbb2'),(3200,'#fbf6ea')]
SEA=[(-5000,'#2c2140'),(-3800,'#33284a'),(-2800,'#2f3a5c'),(-1800,'#2b5070'),(-900,'#2f6b80'),(-300,'#448792'),(-120,'#62a09f'),(-40,'#86b9ab'),(0,'#b4d2b8')]
def shade(z,res,exag=1.0,az=315,alt=45):
    gy,gx=np.gradient(z,res); gx=gx*exag; gy=gy*exag
    a=np.radians(360-az+90); al=np.radians(alt)
    n=np.sqrt(1+gx*gx+gy*gy); return (np.sin(al)+np.cos(al)*(-gx*np.cos(a)+gy*np.sin(a)))/n
def relief(z,res,ex):
    h=0.55*shade(z,res,ex,315)+0.2*shade(z,res,ex,350)+0.15*shade(z,res,ex,280)+0.1*shade(z,res,ex,45)
    flat=np.sin(np.radians(45)); return h-flat
def landpaint(z,res,ex):
    r=relief(z,res,ex)
    zb=nd.gaussian_filter(z,6); occ=np.clip((z-zb)/ (12+0.12*np.maximum(zb,0)),-1,1)   # ridges light, valleys dark
    c=ramp(np.maximum(z,0),LAND)
    sh=np.clip(-r*1.5,0,1)[...,None]; li=np.clip(r*1.5,0,1)[...,None]
    c=c*(1-sh*0.75)+hx('#4b2b2c')*(sh*0.75); c=c*(1-li*0.6)+hx('#fff6df')*(li*0.6)
    o=occ[...,None]; c=c*(1-np.clip(-o,0,1)*0.16)+hx('#5b3a2c')*(np.clip(-o,0,1)*0.16); c=c+(255-c)*np.clip(o,0,1)*0.13
    return c
def seapaint(s,res):
    b=nd.gaussian_filter(np.minimum(s,0),2.0)
    c=ramp(b,SEA); r=relief(b,res,6)
    c=c*(1+np.clip(r,-.35,.35)[...,None]*0.45); return np.clip(c,0,255)
