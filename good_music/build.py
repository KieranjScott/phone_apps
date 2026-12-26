#!/usr/bin/env python3
"""Packs extension/ into good_music.xpi, ready for signing:  python3 good_music/build.py"""
import json, pathlib, zipfile
here = pathlib.Path(__file__).resolve().parent
v = json.loads((here/"extension/manifest.json").read_text())["version"]
with zipfile.ZipFile(here/"good_music.xpi", "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for f in sorted((here/"extension").rglob("*")):
        if f.is_file() and f.suffix != ".zip": z.write(f, f.relative_to(here/"extension").as_posix())
print("good_music.xpi", v, round((here/"good_music.xpi").stat().st_size/1e6, 1), "MB")
