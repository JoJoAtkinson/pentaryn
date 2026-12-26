"""SVG files to PNG beside them: python draw.py a.svg b.svg ... (needs cairosvg)."""
import sys

import cairosvg

for name in sys.argv[1:]:
    cairosvg.svg2png(url=name, write_to=name[:-4] + ".png", unsafe=True)
    print(name[:-4] + ".png")
