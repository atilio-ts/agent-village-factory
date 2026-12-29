"""Builds the village16 theme into client/public/assets/themes/village16/: the village map from the generated sheets
(village_map.py) and the characters, critters, scarecrow, dove, aura, anvil and icons from the Zelda-like CC0 pack."""
import json
import os

from PIL import Image, ImageDraw

import people
import village_map

ART = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(ART + '/../..')
SRC = ART + '/source/zelda-like/'
OUT = ROOT + '/client/public/assets/themes/village16'

ow = Image.open(SRC + 'Overworld.png').convert('RGBA')
ob = Image.open(SRC + 'objects.png').convert('RGBA')

OUTLINE = (23, 23, 23, 255)


def crop(box, im=ow):
    return im.crop(box)


def recolor(img, mapping):
    img = img.copy()
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            p = px[x, y]
            if p[3] and p[:3] in mapping:
                px[x, y] = mapping[p[:3]] + (p[3],)
    return img


def draw_ascii(img, x0, y0, rows, pal):
    px = img.load()
    for y, row in enumerate(rows):
        for x, ch_ in enumerate(row):
            if ch_ in pal and 0 <= x0 + x < img.width and 0 <= y0 + y < img.height:
                px[x0 + x, y0 + y] = pal[ch_]


QUEST = crop((32, 128, 48, 144), ob)

ANVIL_PAL = {'k': OUTLINE, 'G': (150, 154, 170, 255), 'g': (104, 106, 124, 255), 'j': (66, 66, 82, 255),
             'H': (255, 250, 200, 255), 'F': (255, 214, 80, 255), 'f': (240, 120, 40, 255),
             'N': (150, 100, 62, 255), 'n': (104, 68, 42, 255), 'd': (70, 46, 30, 255)}
# Anvil on a stump with a red-hot bar where the hammer lands; drawn in front of the smith, to the right.
ANVIL = Image.new('RGBA', (16, 16))
draw_ascii(ANVIL, 0, 0, [
    '................', '................', '................', '.kkkkkk.........', 'kkHFfFfkkkkkk...',
    'kGGGGGGGGGGGGkk.', 'kggggggggggggGGk', '.kjjgggggjjkkkk.', '...kkgggkk......', '...kjgggjk......',
    '..kjjjjjjjk.....', '.kNNNNNNNNNk....', '.knndnnnndnk....', '..kkkkkkkkk.....', '................',
    '................',
], ANVIL_PAL)

SCARE = {'k': (30, 24, 36, 255), 'H': (130, 84, 46, 255), 'h': (96, 60, 34, 255), 'g': (120, 170, 60, 255),
         'G': (90, 140, 50, 255), 'f': (232, 200, 140, 255), 'F': (200, 164, 108, 255), 'e': (40, 30, 36, 255),
         'R': (220, 80, 50, 255), 'y': (240, 204, 90, 255), 'Y': (200, 156, 60, 255), 'B': (80, 120, 200, 255),
         'b': (56, 90, 160, 255), 'r': (210, 70, 60, 255), 'o': (240, 150, 60, 255), 'N': (130, 90, 56, 255),
         'z': (0, 0, 0, 60)}
# Pointed hat, burlap face with a stitched smile, patched shirt, straw hands, on a short pole.
SCARECROW_ART = [
    '.......kk.......', '......kHhk......', '.....kHHhhk.....', '.....kHgHhk.....', '....kGGGGGGk....',
    '..kkHHHHHHHHkk..', '...kkkkkkkkkk...', '....kffffffk....', '....kfeffefk....', '....kffRRffk....',
    '....kFekkeFk....', 'y...kkFFFFkk...y', 'Yykkkkyyyykkkkyy', '.YkBBBByyBBrrkY.', 'y.kbBBBBBBBrrky.',
    '...kBoBBBBBBk...', '...kBoBBkBBbk...', '...kkkkkkkkkk...', '....yYkNkYy.....', '.......kNk......',
    '.....zkkkkz.....',
]
SCARECROW_W, SCARECROW_H = 16, len(SCARECROW_ART)


def scarecrow_sheet():
    """Training dummy on a short pole: still, still, struck (the top leans away, straw flies), springing back."""
    def frame(lean, straw=()):
        img = Image.new('RGBA', (SCARECROW_W, SCARECROW_H))
        draw_ascii(img, 0, 0, SCARECROW_ART, SCARE)
        if lean:
            top = img.crop((0, 0, SCARECROW_W, 18))
            img.paste(Image.new('RGBA', (SCARECROW_W, 18)), (0, 0))
            img.alpha_composite(top.crop((max(0, -lean), 0, SCARECROW_W - max(0, lean), 18)), (max(0, lean), 0))
        for x, y in straw:
            img.putpixel((x, y), SCARE['y'])
        return img
    frames = [frame(0), frame(0), frame(2, ((1, 7), (0, 12), (2, 4))), frame(-1)]
    sheet = Image.new('RGBA', (SCARECROW_W * len(frames), SCARECROW_H))
    for k, f in enumerate(frames):
        sheet.alpha_composite(f, (k * SCARECROW_W, 0))
    return sheet


DOVE_PAL = {'k': OUTLINE, 'w': (250, 250, 244, 255), 'W': (205, 205, 215, 255), 'e': (40, 30, 45, 255),
            'Y': (206, 150, 40, 255), 'q': (150, 140, 130, 255), 'R': (210, 40, 60, 255)}
# Flying right with a sealed letter in its feet: wings up, level, down, level.
DOVE = [
    ['................', '.kk.............', 'kwwk............', 'kwwwk...........', '.kwwwk...kkk....', '..kwwwkkkwwek...',
     '...kwwwwwwwwkYk.', '..kWwwwwwwwk.k..', '.kWWWWWWwwk.....', '..kkkkkkkk......', '.....kwqk.......', '.....kRwk.......',
     '......kk........', '................', '................', '................'],
    ['................', '................', '................', '.........kkk....', '..kkkkkkkwwek...', '.kWwwwwwwwwkYk..',
     'kWWwwwwwwwwk.k..', '.kkWWWwwwwk.....', '...kkkkkkk......', '.....kwqk.......', '.....kRwk.......', '......kk........',
     '................', '................', '................', '................'],
    ['................', '................', '................', '.........kkk....', '....kkkkkwwek...', '..kkwwwwwwwkYk..',
     '.kWWwwwwwwwk.k..', 'kWWWWWwwwwk.....', 'kWWkkkkkkk......', '.kk..kwqk.......', '.....kRwk.......', '......kk........',
     '................', '................', '................', '................'],
    ['................', '................', '.kk.............', 'kwWk............', '.kwWk....kkk....', '..kwwkkkkwwek...',
     '...kwwwwwwwwkYk.', '..kWwwwwwwwk.k..', '.kWWWWWWwwk.....', '..kkkkkkkk......', '.....kwqk.......', '.....kRwk.......',
     '......kk........', '................', '................', '................'],
]


def dove_sheet():
    sheet = Image.new('RGBA', (16 * len(DOVE), 16))
    for k, rows in enumerate(DOVE):
        draw_ascii(sheet, k * 16, 0, rows, DOVE_PAL)
    return sheet


# ---------------------------------------------------------------- critters (16x16, 2 frames)
CR = {'k': (30, 24, 36, 255), 'z': (0, 0, 0, 60), 'e': (30, 24, 36, 255), 'w': (252, 252, 246, 255),
      'W': (212, 208, 200, 255), 'V': (170, 164, 156, 255), 'R': (220, 50, 56, 255), 'Y': (250, 190, 50, 255),
      'O': (214, 130, 30, 255), 'b': (130, 190, 250, 255), 'B': (70, 130, 220, 255), 'N': (40, 80, 160, 255),
      'p': (250, 236, 210, 255), 'l': (196, 140, 86, 255), 'L': (150, 98, 56, 255), 'o': (100, 64, 38, 255),
      'P': (240, 170, 170, 255), 'h': (186, 150, 110, 255), 'H': (140, 106, 72, 255), 'G': (92, 66, 44, 255),
      'y': (255, 230, 120, 255), 'g': (170, 170, 180, 255), 'm': (124, 124, 136, 255), 'n': (82, 82, 96, 255),
      'c': (250, 160, 70, 255), 'C': (214, 112, 40, 255)}
CRITTERS = {
    'chicken': [
        ['................', '.........kk.....', '........kRRk....', '.......kRwwkk...', '.......kwwewYk..', '.......kwwwkYYk.',
         '..kk...kwwwRkk..', '.kwwk.kwwwwRk...', '.kwWwkwwwwwwk...', '.kWwwwwwwwWwk...', '..kWwwwwwWWWk...', '...kWWWWWWWk....',
         '....kkkkkkk.....', '.....kY.kY......', '....kYYkkYY.....', '....zzzzzzzz....'],
        ['................', '................', '.........kk.....', '........kRRk....', '..kk...kRwwkk...', '.kwwk..kwwewYk..',
         '.kwWwkkwwwkYYk..', '.kWwwwwwwwRkk...', '..kWwwwwwwRk....', '..kWwwwwwWWk....', '...kWWWWWWWk....', '....kkkkkkk.....',
         '.....kY..kY.....', '....kYY..kYY....', '....kkk..kkk....', '....zzzzzzzz....'],
    ],
    'bird': [
        ['................', '................', '................', '................', '................', '.........kkk....',
         '........kbBBk...', '.......kbBeBYk..', '..kkk..kBBBBkY..', '.kNBBkkBpppBk...', '..kNBBBBpppBk...', '...kNNBBBBBk....',
         '....kkkkkkk.....', '......kY.kY.....', '......kk.kk.....', '.....zzzzzz.....'],
        ['................', '................', '................', '...kk...........', '..kNBk...kkk....', '..kNBBk.kbBBk...',
         '...kNBBkbBeBYk..', '....kNBBBBBBkY..', '.....kBBpppBk...', '.....kBBpppBk...', '......kBBBBk....', '.......kkkk.....',
         '.......kY.kY....', '.......kk.kk....', '................', '.....zzzzzz.....'],
    ],
    'dog': [
        ['................', '................', '................', '..........kk....', '.........kLLkk..', '..k......klllLlk',
         '.kLk....klllelkk', '.kLk...kllllllPk', '..kLkkklllllkkk.', '..klllllllllk...', '..kllllllllLk...', '..kLLllllLLLk...',
         '..kLkkkLkkkLk...', '..kok..kok.ok...', '..kk...kk..kk...', '..zzzzzzzzzzz...'],
        ['................', '................', '................', '..........kk....', '.........kLLkk..', '.........klllLlk',
         'kk......klllelkk', 'kLk....kllllllPk', '.kLkkkklllllkkk.', '..klllllllllk...', '..kllllllllLk...', '..kLLllllLLLk...',
         '...kLkkLkkkLk...', '...kok.kok.ok...', '...kk..kk..kk...', '..zzzzzzzzzzz...'],
    ],
    'owl': [
        ['................', '................', '...k.......k....', '...kHk...kHk....', '...kHHkkkHHk....', '..kHhhhhhhhHk...',
         '..kHwwhhhwwHk...', '..kweywhweywk...', '..kHwwhYhwwHk...', '..kHHhhYhhHHk...', '.kHhpppppppHHk..', '.kHHphpphppHHk..',
         '.kGHHpppppHHGk..', '..kGHHHHHHHGk...', '...kYkkkkYk.....', '....zzzzzzzz....'],
        ['................', '................', '...k.......k....', '...kHk...kHk....', '...kHHkkkHHk....', '..kHhhhhhhhHk...',
         '..kHwwhhhwwHk...', '..kwkkwhwkkwk...', '..kHwwhYhwwHk...', '..kHHhhYhhHHk...', 'kkHhpppppppHHkk.', 'kHHHphpphppHHHk.',
         '.kGHHpppppHHGk..', '..kGHHHHHHHGk...', '...kYkkkkYk.....', '....zzzzzzzz....'],
    ],
    'cat': [
        ['................', '................', '................', '................', '..........k.k...', '.k.......kCkCk..',
         'kCk......kcccCk.', 'kCk.....kcecekk.', '.kCk....kcccPck.', '..kCkkkkkcccck..', '..kcccCcCcccCk..', '..kcCccCcccCCk..',
         '..kCkkCkkkkCk...', '..kck.kck.kck...', '..kk..kk..kk....', '..zzzzzzzzzzz...'],
        ['................', '................', '................', '................', '..........k.k...', '.........kCkCk..',
         '.........kcccCk.', 'kkk.....kcecekk.', 'kCCk....kcccPck.', '.kCCkkkkkcccck..', '..kcccCcCcccCk..', '..kcCccCcccCCk..',
         '...kCkCkkkkCk...', '...kck.kckck....', '...kk..kk.kk....', '..zzzzzzzzzzz...'],
    ],
}


def critter_sheet():
    sheet = Image.new('RGBA', (32, 16 * len(CRITTERS)))
    for i, frames in enumerate(CRITTERS.values()):
        for k, rows in enumerate(frames):
            f = Image.new('RGBA', (16, 16))
            draw_ascii(f, 0, 0, rows, CR)
            # drawn facing right; the sheet faces left because the client flips critters walking right
            sheet.alpha_composite(f.transpose(Image.FLIP_LEFT_RIGHT), (k * 16, i * 16))
    return sheet


AURA_SPARKS = [[(5, 20), (18, 14), (9, 8)], [(6, 16), (17, 10), (12, 4)]]


def aura_sheet():
    """Soft glow with a gold ring at the feet; the sparkles rise between the two frames."""
    sheet = Image.new('RGBA', (48, 32))
    for k, sparks in enumerate(AURA_SPARKS):
        f = Image.new('RGBA', (24, 32))
        d = ImageDraw.Draw(f)
        d.ellipse((1, 2, 22, 30), fill=(250, 230, 120, 26 + 10 * k))
        d.ellipse((2, 24, 21, 31), outline=(255, 226, 96, 200 + 40 * k))
        d.ellipse((4, 26, 19, 30), outline=(255, 246, 180, 120))
        for x, y in sparks:
            f.putpixel((x, y), (255, 250, 200, 255))
            for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                f.putpixel(q, (255, 214, 80, 170))
        sheet.alpha_composite(f, (k * 24, 0))
    return sheet


GLYPH = {'x': ['d...d', '.d.d.', '..d..', '.d.d.', 'd...d'], '?': ['.ddd.', 'd...d', '...d.', '..d..', '.....', '..d..']}


def icon(fill, edge, glyph, ink):
    """The quest bubble in other colors, its ! swapped for another glyph so the icons differ by shape too."""
    img = recolor(QUEST, {(255, 255, 255): fill, (200, 184, 184): edge})
    for y in range(4, 10):
        img.putpixel((6, y), fill + (255,))
    draw_ascii(img, 4, 4, GLYPH[glyph], {'d': ink + (255,)})
    return img


ERROR = icon((226, 64, 64), (170, 40, 46), 'x', (255, 255, 255))
PERMISSION = icon((244, 204, 72), (200, 156, 40), '?', (60, 44, 30))


# ---------------------------------------------------------------- write
def main():
    os.makedirs(OUT + '/chars', exist_ok=True)
    village = village_map.compose()
    layout = village_map.layout(village)
    village['village'].save(OUT + '/village.png')
    for role in people.ROLES:
        people.role_sheet(role).save(OUT + f'/chars/{role}.png')
    critter_sheet().save(OUT + '/critters.png')
    scarecrow_sheet().save(OUT + '/scarecrow.png')
    dove_sheet().save(OUT + '/dove.png')
    aura_sheet().save(OUT + '/aura.png')
    ANVIL.save(OUT + '/anvil.png')
    QUEST.save(OUT + '/quest.png')
    ERROR.save(OUT + '/error.png')
    PERMISSION.save(OUT + '/permission.png')
    with open(ROOT + '/client/src/game/data/village-layout.json', 'w') as fh:
        json.dump(layout, fh, indent=2)
        fh.write('\n')
    print('wrote', OUT)


if __name__ == '__main__':
    main()
