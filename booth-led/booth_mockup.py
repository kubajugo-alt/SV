"""Composite LED content onto the booth render.

Each zone takes an image or a video. Images are held still; videos loop.
Content is cover-fitted to its zone (centre-cropped to fill), so any
resolution works, but matching the zone's aspect ratio avoids cropping.

  python3 booth_mockup.py --left a.mp4 --right b.png --trustmark c.mp4 \
      --fascia d.mp4 -o out.mp4 --seconds 10 --fps 25

  python3 booth_mockup.py --left a.png ... -o still.png   # one frame

Zones (masks in masks/, generated from booth-base.jpg by detect_masks.py):
  left       left white panel, including its curved right edge
  right      right white panel
  trustmark  the S mark on the green wall
  fascia     underside of the flying fascia; content is a long strip that
             runs left leg -> front span -> right leg (u follows x)
"""
import argparse, json, os, subprocess
import cv2, numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ZONES = ["left", "right", "trustmark", "fascia"]


def load_mask(name):
    m = cv2.imread(os.path.join(HERE, "masks", f"mask_{name}.png"), 0) > 127
    m = cv2.dilate(m.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    a = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 0.8)
    ys, xs = np.nonzero(m)
    return a, (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1), m


class Source:
    def __init__(self, path):
        self.path = path
        self.img = None
        ext = os.path.splitext(path)[1].lower()
        if ext in (".png", ".jpg", ".jpeg", ".webp", ".bmp"):
            self.img = cv2.imread(path, cv2.IMREAD_COLOR)
        else:
            self.cap = cv2.VideoCapture(path)
            self.fps = self.cap.get(cv2.CAP_PROP_FPS) or 25
            self.n = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
            self.last = None

    def frame(self, t):
        if self.img is not None:
            return self.img
        idx = int(t * self.fps) % max(self.n, 1)
        if idx != getattr(self, "pos", -1) + 1:
            self.cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ok, f = self.cap.read()
        if ok:
            self.last, self.pos = f, idx
        return self.last


def cover(img, w, h):
    ih, iw = img.shape[:2]
    s = max(w / iw, h / ih)
    r = cv2.resize(img, (max(w, round(iw * s)), max(h, round(ih * s))), interpolation=cv2.INTER_AREA)
    y0 = (r.shape[0] - h) // 2
    x0 = (r.shape[1] - w) // 2
    return r[y0:y0 + h, x0:x0 + w]


def place_rect(content, bbox):
    x0, y0, x1, y1 = bbox
    return cover(content, x1 - x0, y1 - y0)


_FMAP = {}


def place_fascia(content, bbox, mask, sh=64):
    """Map a long strip along the fascia: u = x position, v = the
    column's own top-to-bottom extent within the mask."""
    x0, y0, x1, y1 = bbox
    W, H = x1 - x0, y1 - y0
    if bbox not in _FMAP:
        sub = mask[y0:y1, x0:x1]
        mx = np.tile(np.arange(W, dtype=np.float32), (H, 1))
        my = np.full((H, W), -1, np.float32)
        for x in range(W):
            ys = np.nonzero(sub[:, x])[0]
            if len(ys):
                a, b = ys.min(), ys.max() + 1
                my[a:b, x] = (np.arange(b - a) + 0.5) * sh / (b - a) - 0.5
        _FMAP[bbox] = (mx, my)
    mx, my = _FMAP[bbox]
    strip = cover(content, W, sh)
    return cv2.remap(strip, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)


def composite(base, layers, glow=0.35, gain=1.05):
    out = base.astype(np.float32)
    light = np.zeros_like(out)
    for alpha, bbox, img in layers:
        x0, y0, x1, y1 = bbox
        a = alpha[y0:y1, x0:x1, None]
        c = np.clip(img.astype(np.float32) * gain, 0, 255)
        out[y0:y1, x0:x1] = out[y0:y1, x0:x1] * (1 - a) + c * a
        light[y0:y1, x0:x1] += c * a
    if glow > 0:
        bloom = cv2.GaussianBlur(light, (0, 0), 18)
        out = out + bloom * glow * (1 - out / 255.0)
    return np.clip(out, 0, 255).astype(np.uint8)


def main():
    ap = argparse.ArgumentParser()
    for z in ZONES:
        ap.add_argument(f"--{z}")
    ap.add_argument("-o", "--out", required=True)
    ap.add_argument("--seconds", type=float, default=8)
    ap.add_argument("--fps", type=int, default=25)
    ap.add_argument("--glow", type=float, default=0.35)
    ap.add_argument("--backdrop", help="one image/video spread across all screens as seen "
                    "from the front, so the artwork runs continuously between them; "
                    "a zone given its own --left/--right/... still overrides it")
    ap.add_argument("--backdrop-zones", default=",".join(ZONES),
                    help="comma-separated zones the backdrop covers, e.g. left,right")
    ap.add_argument("--backdrop-skip-gaps", action="store_true",
                    help="butt the backdrop zones together side by side, so no artwork is lost "
                    "behind the walls between them (continuity edge to edge, not as seen through)")
    ap.add_argument("--backdrop-zoom", type=float, default=1.15,
                    help="backdrop width relative to the span of all screens (>1 leaves room to drift)")
    ap.add_argument("--backdrop-y", type=float, default=0.5,
                    help="vertical anchor of the band taken from the backdrop, 0 = top, 1 = bottom")
    ap.add_argument("--drift", type=float, default=1.0,
                    help="horizontal drift, as a share of the spare width; one slow back-and-forth per --seconds")
    ap.add_argument("--base", default=os.path.join(HERE, "booth-base.jpg"))
    args = ap.parse_args()

    base = cv2.imread(args.base)
    zones = {z: load_mask(z) for z in ZONES}
    cfg = json.load(open(os.path.join(HERE, "zones.json")))
    srcs = {z: Source(getattr(args, z)) for z in ZONES if getattr(args, z)}
    back = Source(args.backdrop) if args.backdrop else None
    bzones = [z for z in args.backdrop_zones.split(",") if z]
    boxes = [zones[z][1] for z in bzones]
    U = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
    Uw, Uh = U[2] - U[0], U[3] - U[1]
    # x offset of each zone inside the backdrop band
    xoff = {z: zones[z][1][0] - U[0] for z in bzones}
    if args.backdrop_skip_gaps:
        acc = 0
        for z in sorted(bzones, key=lambda z: zones[z][1][0]):
            xoff[z] = acc
            acc += zones[z][1][2] - zones[z][1][0]
        Uw = acc

    def backdrop_band(t):
        f = back.frame(t)
        fh, fw = f.shape[:2]
        sc = max(Uw * args.backdrop_zoom / fw, Uh * args.backdrop_zoom / fh)
        Sw, Sh = fw * sc, fh * sc
        phase = np.sin(2 * np.pi * t / max(args.seconds, 1e-6))
        ox = (Sw - Uw) / 2 * (1 + args.drift * phase)
        oy = (Sh - Uh) * args.backdrop_y + (Sh - Uh) * 0.03 * np.sin(2 * np.pi * t / max(args.seconds, 1e-6) * 2)
        oy = float(np.clip(oy, 0, Sh - Uh))
        M = np.float32([[sc, 0, -ox], [0, sc, -oy]])
        return cv2.warpAffine(f, M, (Uw, Uh), flags=cv2.INTER_AREA if sc < 1 else cv2.INTER_LINEAR,
                              borderMode=cv2.BORDER_REFLECT)

    def render(t):
        layers = []
        if back is not None:
            band = backdrop_band(t)
            for z in bzones:
                if z in srcs:
                    continue
                alpha, (x0, y0, x1, y1), m = zones[z]
                bx = xoff[z]
                layers.append((alpha, (x0, y0, x1, y1), band[y0 - U[1]:y1 - U[1], bx:bx + x1 - x0]))
        for z, src in srcs.items():
            alpha, bbox, m = zones[z]
            f = src.frame(t)
            if f is None:
                continue
            mode = cfg[z]["mode"]
            if mode == "strip":
                img = place_fascia(f, bbox, m)
            else:
                img = place_rect(f, bbox)
            layers.append((alpha, bbox, img))
        return composite(base, layers, glow=args.glow)

    if os.path.splitext(args.out)[1].lower() in (".png", ".jpg", ".jpeg"):
        cv2.imwrite(args.out, render(0))
        return
    h, w = base.shape[:2]
    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
                          "-s", f"{w}x{h}", "-r", str(args.fps), "-i", "-", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264",
                          "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", args.out],
                         stdin=subprocess.PIPE)
    for i in range(int(args.seconds * args.fps)):
        p.stdin.write(render(i / args.fps).tobytes())
    p.stdin.close()
    p.wait()


if __name__ == "__main__":
    main()
