"""Paste only the whiteboard region of an edited render back into the original (aligned, feathered)."""
import cv2, numpy as np, sys
orig_p, edit_p, out_p = sys.argv[1:4]
x0, y0, x1, y1 = [float(v) for v in sys.argv[4:8]]      # bbox in 1400-wide preview coords
o = cv2.imread(orig_p); e = cv2.imread(edit_p)
H, W = o.shape[:2]; e = cv2.resize(e, (W, H), interpolation=cv2.INTER_LANCZOS4)
# align edit to original (affine ECC on downscaled grey)
s = 0.25
og = cv2.cvtColor(cv2.resize(o, None, fx=s, fy=s), cv2.COLOR_BGR2GRAY).astype(np.float32)
eg = cv2.cvtColor(cv2.resize(e, None, fx=s, fy=s), cv2.COLOR_BGR2GRAY).astype(np.float32)
Wm = np.eye(2, 3, dtype=np.float32)
try:
    _, Wm = cv2.findTransformECC(og, eg, Wm, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), None, 5)
    Wm[:, 2] /= s
    e = cv2.warpAffine(e, Wm, (W, H), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REFLECT)
except cv2.error as err:
    print('ECC failed, unaligned', err)
k = W / 1400
m = np.zeros((H, W), np.float32)
m[int(y0*k):int(y1*k), int(x0*k):int(x1*k)] = 1
m = cv2.GaussianBlur(m, (0, 0), 10)[..., None]
out = (o * (1 - m) + e * m).astype(np.uint8)
cv2.imwrite(out_p, out); print(out_p, 'shift', Wm[:, 2].round(1))
