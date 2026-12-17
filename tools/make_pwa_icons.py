#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""GUNCHIM PWA 아이콘 생성 (icon-192.png, icon-512.png)

index.html에 있던 파란 계기판 파비콘(SVG, stroke #2563eb, stroke-width 2.5)을
그대로 확대해, 웹 탭 파비콘·화면 헤더 로고·안드로이드 앱 아이콘이 같은 그림으로 보이게 한다.
밝은 배경(#f8fafc) 위에 #2563eb 게이지 심볼을 그리고,
maskable 안전 영역(중심 원 지름 80%) 안에 심볼이 들어오도록 배치한다.

실행: python3 tools/make_pwa_icons.py
"""
from PIL import Image, ImageDraw
import math
import os

OUT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

BG = (248, 250, 252)        # #f8fafc
BLUE = (37, 99, 235)        # #2563eb  (SVG stroke 색)

# SVG viewBox 좌표계 (0 0 24 24)
ARC_CX, ARC_CY, ARC_R = 12.0, 14.0, 10.0   # <path d="M3.34 19a10 10 0 1 1 17.32 0">
ARC_START, ARC_END = 150.0, 390.0          # 화면 좌표(y아래) 기준 시계방향, 아래가 열린 게이지
NEEDLE = ((12.0, 14.0), (16.0, 10.0))      # <path d="M12 14l4-4">
HUB_R = 2.0                                # <circle cx="12" cy="14" r="2">
STROKE = 2.5

# 심볼 전체(획 포함)의 바운딩 박스 중심: x=12, y=(2.75+20.25)/2=11.5
GLYPH_CX, GLYPH_CY = 12.0, 11.5


def build(size_master=2048):
    S = size_master
    unit = 15.4 * (S / 512.0)          # 1 viewBox unit당 픽셀 (안전 영역 80%에 맞춤)
    lw = STROKE * unit                  # 획 두께
    cx = GLYPH_CX * unit
    cy = GLYPH_CY * unit
    ox = S / 2 - cx                     # viewBox 원점 → 캔버스 오프셋
    oy = S / 2 - cy

    def px(x, y):
        return (ox + x * unit, oy + y * unit)

    img = Image.new("RGB", (S, S), BG)
    draw = ImageDraw.Draw(img)

    ax, ay = px(ARC_CX, ARC_CY)
    R = ARC_R * unit
    half = lw / 2
    # 획이 중심선 기준 양쪽으로 퍼지도록 바깥 반지름 = R + half
    box = [ax - R - half, ay - R - half, ax + R + half, ay + R + half]
    draw.arc(box, start=ARC_START, end=ARC_END, fill=BLUE, width=int(round(lw)))

    # 둥근 끝단(cap) 을 원으로 보정
    for ang in (ARC_START, ARC_END):
        t = math.radians(ang)
        ex = ax + R * math.cos(t)
        ey = ay + R * math.sin(t)
        draw.ellipse([ex - half, ey - half, ex + half, ey + half], fill=BLUE)

    # 바늘
    (x1, y1), (x2, y2) = NEEDLE
    p1 = px(x1, y1)
    p2 = px(x2, y2)
    draw.line([p1, p2], fill=BLUE, width=int(round(lw)))
    for (ex, ey) in (p1, p2):
        draw.ellipse([ex - half, ey - half, ex + half, ey + half], fill=BLUE)

    # 중심 허브 (테두리만 있는 원)
    hx, hy = px(ARC_CX, ARC_CY)
    hr = HUB_R * unit
    draw.ellipse(
        [hx - hr - half, hy - hr - half, hx + hr + half, hy + hr + half],
        outline=BLUE,
        width=int(round(lw)),
    )
    return img


def main():
    img = build(2048)
    for px_size in (512, 192):
        small = img.resize((px_size, px_size), Image.LANCZOS)
        path = os.path.join(OUT_DIR, f"icon-{px_size}.png")
        small.save(path, "PNG", optimize=True)
        print("saved", path, small.size, os.path.getsize(path), "bytes")


if __name__ == "__main__":
    main()
