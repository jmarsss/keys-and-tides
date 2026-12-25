"""Lettering for signs and labels, taken from the computer: first match wins (Mac, then Windows). Never the plain font built into Blender."""
import bpy, os
FONTS = dict(brush=('SignPainter.ttc', 'BRUSHSCI.TTF', 'segoescb.ttf'), script=('Brush Script.ttf', 'BRUSHSCI.TTF', 'segoescb.ttf'), outline=('Phosphate.ttc', 'BAUHS93.TTF', 'ROCKEB.TTF', 'impact.ttf'), marker=('MarkerFelt.ttc', 'comicz.ttf', 'segoeprb.ttf'),
             block=('Impact.ttf', 'impact.ttf'), engraved=('Copperplate.ttc', 'COPRGTB.TTF', 'constanb.ttf'), chalk=('Chalkduster.ttf', 'segoeprb.ttf'), label=('DIN Condensed Bold.ttf', 'bahnschrift.ttf'), number=('DIN Alternate Bold.ttf', 'bahnschrift.ttf'), sport=('Trebuchet MS Bold Italic.ttf', 'trebucbi.ttf'))
def font(kind):
    for f in FONTS[kind]:
        for d in ('/System/Library/Fonts/Supplemental/', '/System/Library/Fonts/', '/Library/Fonts/', 'C:/Windows/Fonts/'):
            if os.path.exists(d + f): return bpy.data.fonts.load(d + f, check_existing=True)
    raise SystemExit(f'No font found for {kind}: add one to tools/sign_fonts.py')
