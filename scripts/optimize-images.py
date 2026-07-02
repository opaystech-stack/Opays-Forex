#!/usr/bin/env python3
"""Convert PNG images to WebP with compression, preserving originals."""

from PIL import Image
import os

PUBLIC_DIR = "/home/hermeswebui/projects/opays/opays-fox/public"
IMAGES = [
    ("logo_fox-icone.png", "logo_fox-icone.webp"),
    ("logo-opays.png", "logo-opays.webp"),
]

def convert_to_webp(src_name, dst_name, quality=85):
    src_path = os.path.join(PUBLIC_DIR, src_name)
    dst_path = os.path.join(PUBLIC_DIR, dst_name)

    if not os.path.exists(src_path):
        print(f"  SKIP: {src_name} not found")
        return

    src_size = os.path.getsize(src_path)
    img = Image.open(src_path).convert("RGBA")
    img.save(dst_path, "WEBP", quality=quality, method=6)
    dst_size = os.path.getsize(dst_path)
    reduction = (1 - dst_size / src_size) * 100

    print(f"  {src_name}: {src_size/1024:.1f} KB -> {dst_size/1024:.1f} KB ({reduction:.1f}% reduction)")

for src, dst in IMAGES:
    convert_to_webp(src, dst)

print("\nDone. Originals preserved.")
