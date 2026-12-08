# Detects the LED zones in booth-base.jpg and writes masks/ + screen-map.png.
# Run from this folder: python3 detect_masks.py
import cv2, numpy as np
im=cv2.imread('booth-base.jpg'); g=im.astype(int)
mn=g.min(2); mx=g.max(2)
def biggest(m):
    n,l,st,_=cv2.connectedComponentsWithStats(m.astype(np.uint8),8)
    i=1+np.argmax(st[1:,4]); return (l==i)
def fill(m):
    m=m.astype(np.uint8)*255
    cs,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
    o=np.zeros_like(m); cv2.drawContours(o,cs,-1,255,-1); return o>0
def box(x0,y0,x1,y1):
    b=np.zeros(mn.shape,bool); b[y0:y1,x0:x1]=True; return b
# white LED panels: off-white (240-252) vs pure-white bg (>=253)
panel=(mn>=236)&(mx<=252)&(np.ptp(g,2)<=8)
curve=(mn>=222)&(mx<=252)&(np.ptp(g,2)<=14)
L=fill(biggest((panel|curve)&box(360,430,694,662)))
R=fill(biggest(panel&box(1140,425,1560,662)))
# left panel wraps round its curved corner onto a narrow side face
# (x 694-715 in this render); add that face, minus the door posts in front of it
SPLIT=694
side=np.zeros(mn.shape,np.uint8)
cv2.fillPoly(side,[np.array([[SPLIT,470],[715,483],[715,656],[SPLIT,656]],np.int32)],1)
side=(side>0)&~(mn>185)
L=L|side
L=cv2.morphologyEx(L.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((1,5),np.uint8))>0
# fascia underside: light grey 200-242 within fascia zone
zone=box(40,338,1960,386)|box(40,338,200,500)|box(1780,338,1960,500)
fas=(mn>=196)&(mx<=250)&(np.ptp(g,2)<=12)&zone
F=fill(biggest(cv2.morphologyEx(fas.astype(np.uint8),cv2.MORPH_OPEN,np.ones((3,3),np.uint8))>0))
# trustmark: bright white on green wall
logo=(mn>=215)&box(845,505,985,700)
lc=cv2.morphologyEx(logo.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
n_,l_,st_,_=cv2.connectedComponentsWithStats(lc,8)
T=fill(np.isin(l_,[i for i in range(1,n_) if st_[i,4]>150]))
for n,m in dict(left=L,right=R,fascia=F,trustmark=T).items():
    cv2.imwrite(f'masks/mask_{n}.png',(m*255).astype(np.uint8))
    ys,xs=np.nonzero(m); print(n,'bbox',xs.min(),ys.min(),xs.max(),ys.max(),'px',m.sum())
import json
json.dump({'left':{'mode':'wrap','split':SPLIT},'right':{'mode':'rect'},'trustmark':{'mode':'rect'},'fascia':{'mode':'strip'}},open('zones.json','w'),indent=1)
ov=im.copy()
for m,c in [(L,(60,60,230)),(R,(230,120,40)),(F,(40,200,240)),(T,(200,40,200))]:
    ov[m]=(0.45*ov[m]+0.55*np.array(c)).astype(np.uint8)
cv2.imwrite('screen-map.png',ov)
