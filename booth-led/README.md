# Booth LED content mock-ups

This folder takes the booth render (`booth-base.jpg`) and puts content on the four LED surfaces, as a still or an animated MP4.

`screen-map.png` shows the four zones:

| Zone | Colour on map | Size in the render (px) | Aspect in the render | Test canvas used |
|---|---|---|---|---|
| `left`: left white panel, including its curved right edge | red | 329 × 198 | ≈ 1.67 : 1 | 1336 × 800 |
| `right`: right white panel | blue | 400 × 214 | ≈ 1.87 : 1 | 1500 × 800 |
| `trustmark`: the S mark on the green wall | magenta | 103 × 160 | ≈ 0.64 : 1 | 640 × 1000 |
| `fascia`: underside of the flying fascia | yellow | 1815 wide strip | ≈ 40 : 1 | 3840 × 96 |

These ratios are measured from the render. Swap in the LED supplier's real pixel maps once you have them. Content is cover-fitted: it is scaled to fill the zone and the overflow is centre-cropped, so any size works.

- **Left panel:** the zone runs right up to the curved right edge. The taupe side return beyond the curve is not a screen.
- **Fascia:** content is one long strip running left leg → front span → right leg. Text set in a horizontal strip will read along the whole fascia.
- **Trustmark:** content shows only through the S shape. The plants in front of it stay in front.

## Use

```bash
pip install opencv-python-headless numpy   # ffmpeg must be on PATH
python3 booth_mockup.py --left L.mp4 --right R.mp4 --trustmark T.mp4 --fascia F.mp4 -o mockup.mp4 --seconds 10
python3 booth_mockup.py --left L.png --right R.png --trustmark T.png --fascia F.png -o mockup.png
```

- `--backdrop art.png` (or `.mp4`) spreads one artwork across all four screens as seen from the front, so it runs continuously from screen to screen. `--backdrop-y` picks which horizontal band of the artwork is used (0 = top, 1 = bottom). `--drift` sets a slow back-and-forth pan, one cycle per `--seconds`. A zone given its own file overrides the backdrop.
- `--backdrop-zones left,right` limits the backdrop to chosen screens. Add `--backdrop-skip-gaps` to butt those screens together, so the artwork runs straight from one screen's edge into the next instead of being hidden behind the wall between them. Example: `python3 booth_mockup.py --backdrop city.png --backdrop-zones left,right --backdrop-skip-gaps --backdrop-y 0.45 -o city.mp4`
- Any zone can be left out, and images and videos can be mixed.
- Videos loop.
- `--glow 0` turns off the light-spill effect. The default is 0.35.

## Other scripts

- `make_test_content.py` writes the labelled test loops into `test-content/`. Those loops produced `test-mockup.*`.
- `detect_masks.py` rebuilds `masks/` and `screen-map.png` from `booth-base.jpg`. Re-run it if the render changes. Its thresholds assume the screens are rendered as off-white.
