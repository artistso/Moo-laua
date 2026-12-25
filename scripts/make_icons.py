#!/usr/bin/env python3
"""Generate LAUA app icons (192/512, incl. maskable) with a tiny pure-python PNG writer.
Sunset gradient + sun + island + palm silhouette. No Pillow required."""
import math, struct, zlib, pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "icons"

def lerp(a, b, t): return a + (b - a) * t

def dist_seg(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy or 1e-9
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L))
    cx, cy = ax + t * dx, ay + t * dy
    return math.hypot(px - cx, py - cy)

def render(size):
    rows = []
    palm_pts = [(0.30, 0.94), (0.33, 0.68), (0.39, 0.44), (0.47, 0.30)]
    fronds = []
    tx, ty = 0.47, 0.30
    for ang, ln in [(-2.8, .30), (-2.2, .34), (-1.5, .32), (-0.8, .34), (-0.2, .30), (0.5, .22)]:
        ex, ey = tx + math.cos(ang) * ln, ty + math.sin(ang) * ln * 0.55 + 0.10
        fronds.append((tx, ty, (tx + ex) / 2, ty - 0.05, ex, ey))
    for y in range(size):
        v = y / size
        row = bytearray()
        # sky gradient: teal -> gold -> coral
        if v < 0.55:
            t = v / 0.55
            top = (46, 196, 182); bot = (255, 210, 63)
        else:
            t = (v - 0.55) / 0.45
            top = (255, 210, 63); bot = (255, 107, 53)
        sky = tuple(int(lerp(top[i], bot[i], t)) for i in range(3))
        for x in range(size):
            u = x / size
            r, g, b = sky
            # sun
            if math.hypot(u - 0.68, v - 0.62) < 0.17:
                r, g, b = 255, 246, 200
            # sea band
            if v > 0.78:
                r, g, b = 10, 110, 160
                if math.sin(u * 40 + v * 60) > 0.93:
                    r, g, b = 140, 225, 240
            # sand island ellipse
            if ((u - 0.5) / 0.46) ** 2 + ((v - 0.97) / 0.16) ** 2 < 1:
                r, g, b = 246, 214, 140
            # palm trunk (dark silhouette)
            for i in range(len(palm_pts) - 1):
                (ax, ay), (bx, by) = palm_pts[i], palm_pts[i + 1]
                if dist_seg(u, v, ax, ay, bx, by) < 0.018:
                    r, g, b = 58, 36, 18
            # palm fronds as quadratic-ish polylines
            if u > 0.2:
                for (x0, y0, cx, cy, x1, y1) in fronds:
                    for tt in [i / 10 for i in range(11)]:
                        qx = (1 - tt) ** 2 * x0 + 2 * (1 - tt) * tt * cx + tt ** 2 * x1
                        qy = (1 - tt) ** 2 * y0 + 2 * (1 - tt) * tt * cy + tt ** 2 * y1
                        if math.hypot(u - qx, v - qy) < 0.016:
                            r, g, b = 16, 92, 44
            row += bytes((r, g, b, 255))
        rows.append(b"\x00" + bytes(row))
    raw = b"".join(rows)
    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    return png

OUT.mkdir(parents=True, exist_ok=True)
for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("icon-maskable-512.png", 512)]:
    (OUT / name).write_bytes(render(size))
    print("wrote", OUT / name)

# Android launcher icons (per density) when the Capacitor project exists
RES = pathlib.Path(__file__).resolve().parent.parent / "android/app/src/main/res"
if RES.exists():
    for density, size in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)]:
        d = RES / f"mipmap-{density}"
        if d.exists():
            png = render(size)
            (d / "ic_launcher.png").write_bytes(png)
            (d / "ic_launcher_round.png").write_bytes(png)
            print("android icon", density, size)
