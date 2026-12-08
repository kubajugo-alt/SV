"""Writes labelled test-pattern loops (one per zone) into test-content/,
sized to each zone's aspect ratio, to check the mapping."""
import os, subprocess, cv2, numpy as np
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'test-content'); os.makedirs(OUT,exist_ok=True)
SIZES={'left':(1648,800),'right':(1500,800),'trustmark':(640,1000),'fascia':(3840,96)}
FPS,SEC=25,6
def frame(z,w,h,t):
    x=np.linspace(0,1,w)[None,:]; y=np.linspace(0,1,h)[:,None]
    hue=((x*0.6+y*0.2+t/SEC)%1.0*179).astype(np.uint8)
    hsv=np.dstack([np.broadcast_to(hue,(h,w)),np.full((h,w),170,np.uint8),np.full((h,w),235,np.uint8)])
    img=cv2.cvtColor(hsv,cv2.COLOR_HSV2BGR)
    step=max(h//8,12)
    for gx in range(int(-t*40)%step,w,step): cv2.line(img,(gx,0),(gx,h),(255,255,255),1)
    for gy in range(0,h,step): cv2.line(img,(0,gy),(w,gy),(255,255,255),1)
    s=h/260 if z!='fascia' else h/60
    label=f'{z.upper()}  {w}x{h}'
    if z=='fascia':
        off=int(t*400)%(w//3)
        for k in range(-1,4): cv2.putText(img,label+'  >>>',(k*(w//3)-off,int(h*0.68)),cv2.FONT_HERSHEY_DUPLEX,s,(20,20,20),max(1,int(s*2)))
    else:
        cv2.putText(img,label,(int(w*0.06),int(h*0.55)),cv2.FONT_HERSHEY_DUPLEX,s,(20,20,20),max(1,int(s*2)))
        cv2.rectangle(img,(2,2),(w-3,h-3),(0,0,0),4)
        if z=='left':  # mark where the canvas wraps onto the side face (last 20%)
            xs=int(w*0.8); cv2.line(img,(xs,0),(xs,h),(0,0,0),6)
            cv2.putText(img,'SIDE',(xs+int(w*0.03),int(h*0.3)),cv2.FONT_HERSHEY_DUPLEX,s*0.8,(20,20,20),max(1,int(s*2)))
    return img
for z,(w,h) in SIZES.items():
    p=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}','-r',str(FPS),'-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','18',os.path.join(OUT,f'{z}.mp4')],stdin=subprocess.PIPE)
    for i in range(FPS*SEC): p.stdin.write(frame(z,w,h,i/FPS).tobytes())
    p.stdin.close(); p.wait()
    cv2.imwrite(os.path.join(OUT,f'{z}.png'),frame(z,w,h,0))
print('ok')
