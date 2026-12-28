"""Builds the village16 theme from the Zelda-like CC0 pack into client/public/assets/themes/village16/."""
import json
import os
import random

from PIL import Image, ImageDraw

import people

ART = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(ART + '/../..')
SRC = ART + '/source/zelda-like/'
OUT = ROOT + '/client/public/assets/themes/village16'

ow = Image.open(SRC + 'Overworld.png').convert('RGBA')
ob = Image.open(SRC + 'objects.png').convert('RGBA')
tm = Image.open(SRC + 'ZeldatestMap_1.gif').convert('RGBA')

T = 16
DOOR_TOLERANCE = 4
W, H = 48 * T, 30 * T
OUTLINE = (23, 23, 23, 255)
rng = random.Random(7)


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


def shade(rgb, f):
    return tuple(max(0, min(255, int(c * f))) for c in rgb)


def draw_ascii(img, x0, y0, rows, pal):
    px = img.load()
    for y, row in enumerate(rows):
        for x, ch_ in enumerate(row):
            if ch_ in pal and 0 <= x0 + x < img.width and 0 <= y0 + y < img.height:
                px[x0 + x, y0 + y] = pal[ch_]


# ---------------------------------------------------------------- pieces
GRASS = crop((0, 0, 16, 16))
FLOWERS = crop((0, 128, 16, 144))
FLOWERS2 = crop((16, 128, 32, 144))
STONE = crop((224, 176, 240, 192))
DIRT = tm.crop((32, 208, 48, 224))
SOIL = crop((0, 544, 32, 576))
HOUSE1 = crop((96, 0, 176, 80))
HOUSE2 = crop((176, 0, 256, 80))
HOUSE2.alpha_composite(HOUSE1.crop((32, 54, 48, 76)), (32, 54))  # the pack draws this house without a door
HUT = crop((208, 80, 240, 128))
TREE = crop((80, 256, 112, 288))
TREE_TEAL = crop((256, 192, 288, 224), ob)
BUSH = crop((32, 224, 48, 240))
LOG = crop((48, 80, 96, 96))
ROCKS = crop((64, 16, 96, 48))
BARREL = crop((528, 4, 544, 32))
BARRELS = Image.new('RGBA', (30, 28))
BARRELS.alpha_composite(BARREL, (0, 0))
BARRELS.alpha_composite(BARREL, (14, 0))
BENCH = crop((448, 64, 496, 96))
STUMP = crop((496, 48, 528, 80))
GRAVES = crop((560, 80, 624, 112))
FOUNTAIN = crop((352, 144, 400, 192))
TOWER = crop((0, 336, 48, 448))
CONE = Image.new('RGBA', (48, 96))
CONE.alpha_composite(crop((0, 424, 48, 448)), (0, 72))
CONE.alpha_composite(crop((48, 352, 96, 428)), (0, 0))
BANNERS = crop((80, 432, 112, 464))
GATE = crop((64, 496, 128, 552))
STATUE = crop((128, 496, 160, 544))
CANNON = crop((224, 432, 256, 464))
STALL = crop((288, 352, 368, 448))
PRODUCE = crop((416, 320, 480, 352))
WALL_TOP = crop((352, 0, 400, 48))
WALL_FACE = crop((352, 48, 400, 96))
POTS = crop((512, 16, 528, 48))
SMALL_POT = crop((528, 32, 544, 48))
QUEST = crop((32, 128, 48, 144), ob)
GRASS_VARIANTS = [crop((c * T, r * T, c * T + T, r * T + T)) for c, r in
                  ((0, 3), (2, 3), (0, 9), (1, 9), (5, 10), (7, 9), (8, 9), (0, 31), (2, 31))]



def roof_variant(img, tint):
    """Recolor the brown roof/wood of a house towards tint, keeping its shading."""
    img = img.copy()
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if not a or y > img.height * 0.55:
                continue
            if r > g > b and r - b > 25 and r < 200:
                lum = (r + g + b) / 3 / 110
                px[x, y] = shade(tint, lum) + (a,)
    return img


RED_ROOF = roof_variant(HOUSE1, (190, 70, 55))
BLUE_ROOF2 = roof_variant(HOUSE2, (70, 110, 190))
DARK_ROOF2 = roof_variant(HOUSE2, (95, 80, 110))
GREEN_ROOF1 = roof_variant(HOUSE1, (80, 140, 80))
SLATE_ROOF1 = roof_variant(HOUSE1, (105, 105, 120))
FIRE = crop((80, 48, 96, 64), ob)
POST_ROOF2 = roof_variant(HOUSE2, (205, 160, 60))
BARRACKS_ROOF2 = roof_variant(HOUSE2, (60, 120, 120))

# ---------------------------------------------------------------- drawn props
WOOD = {'o': OUTLINE, 'w': (122, 84, 56, 255), 'W': (160, 118, 80, 255), 'd': (80, 54, 38, 255)}
ICON = {'k': (40, 40, 48, 255), 'g': (150, 150, 165, 255), 'G': (205, 205, 215, 255), 'y': (240, 200, 70, 255),
        'Y': (250, 240, 200, 255), 'r': (180, 50, 50, 255), 'b': (70, 110, 190, 255), 'B': (140, 175, 235, 255),
        'm': (220, 170, 60, 255), 'M': (250, 250, 240, 255), 'n': (120, 84, 56, 255), 's': (60, 60, 70, 255),
        'v': (110, 200, 90, 255), 'V': (190, 240, 160, 255)}
ICONS = {
    'anvil': ['............', '............', 'kkkkkkkkkk..', 'kGGGGGGGGGkk', 'kgggggggggGk', '.kkgggggkkk.',
              '...kgggk....', '...kgggk....', '..kgggggk...', '.kgggggggk..', '.kkkkkkkkk..', '............'],
    'saw': ['............', 'kkkkkkkk....', 'kGGGGGGGkkk.', 'kgggggggknnk', 'kgggggggknnk', 'kgkgkgkgknnk',
            '.k.k.k.k.knk', '.........knk', '.........kk.', '............', '............', '............'],
    'book': ['............', '.kkkkkkkkkk.', 'kbBBBBBBBBbk', 'kbBYYYYYYBbk', 'kbBBBBBBBBbk', 'kbBYYYYYBBbk',
             'kbBBBBBBBBbk', 'kbBYYYYYYBbk', 'kbBBBBBBBBbk', 'kMMMMMMMMMMk', '.kkkkkkkkkk.', '............'],
    'mug': ['............', '.kkkkkkk....', 'kMMMMMMMk...', 'kMMMMMMMkkk.', 'kmmmmmmmk.kk', 'kmmmmmmmk..k',
            'kmmmmmmmk..k', 'kmmmmmmmk.kk', 'kmmmmmmmkkk.', 'kmmmmmmmk...', '.kkkkkkk....', '............'],
    'shield': ['............', 'kkkkkkkkkkkk', 'krrrrGGrrrrk', 'krrrrGGrrrrk', 'krrrrGGrrrrk', 'kGGGGGGGGGGk',
               'kGGGGGGGGGGk', '.krrrGGrrrk.', '..krrGGrrk..', '...krGGrk...', '....kkkk....', '............'],
    'flask': ['....kkkk....', '....kMMk....', '....kMMk....', '....kMMk....', '...kMMMMk...', '..kMMMMMMk..',
              '.kvvvvvvvvk.', '.kvVvvvvvvk.', '.kvvvvVvvvk.', '.kvvvvvvvvk.', '..kkkkkkkk..', '............'],
    'letter': ['............', '............', 'kkkkkkkkkkkk', 'kMkMMMMMMkMk', 'kMMkMMMMkMMk', 'kMMMkMMkMMMk',
               'kMMMMkkMMMMk', 'kMMMMMMMMMMk', 'kMMMMMMMMMMk', 'kkkkkkkkkkkk', '............', '............'],
    'sword': ['..........kk', '.........kGk', '........kGk.', '.......kGk..', '......kGk...', '.k...kGk....',
              '.kk.kGk.....', '..kkGk......', '..kmkk......', '.kmk.kk.....', 'kmk.........', 'kk..........'],
    'star': ['.....kk.....', '.....kyk....', '....kyyk....', 'kkkkkyykkkk.', '.kyyyyyyyyk.', '..kyyyyyyk..',
             '...kyyyyk...', '..kyyyyyyk..', '..kyykkyyk..', '.kyk...kyk..', '.kk.....kk..', '............'],
}
BOARD_W, BOARD_H, POST = 18, 16, 5


def sign(icon):
    img = Image.new('RGBA', (BOARD_W, BOARD_H + POST))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, BOARD_W - 1, BOARD_H - 1), fill=WOOD['w'], outline=WOOD['o'])
    d.line((1, 1, BOARD_W - 2, 1), fill=WOOD['W'])
    d.line((1, BOARD_H - 2, BOARD_W - 2, BOARD_H - 2), fill=WOOD['d'])
    d.rectangle((BOARD_W // 2 - 1, BOARD_H, BOARD_W // 2, BOARD_H + POST - 1), fill=WOOD['d'], outline=WOOD['o'])
    draw_ascii(img, 3, 2, ICONS[icon], ICON)
    return img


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

BOARD_PAL = {'k': (30, 24, 36, 255), 'R': (220, 50, 56, 255), 'r': (240, 90, 80, 255), 'Q': (120, 30, 36, 255),
             'l': (196, 140, 86, 255), 'L': (150, 98, 56, 255), 'o': (100, 64, 38, 255), 'w': (252, 252, 246, 255),
             'W': (212, 208, 200, 255), 'p': (250, 236, 210, 255), 'q': (150, 140, 130, 255), 'y': (255, 230, 120, 255),
             'G': (214, 196, 150, 255), 'g': (150, 110, 70, 255), 'z': (0, 0, 0, 60)}
BOARD = [
    '......kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk........', '....kkRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRkk......',
    '...kRrRrRrRrRrRrRrRrRrRrRrRrRrRrRrRrRrRrRrk.....', '..kRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRk....',
    '.kQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQk...', '.kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk...',
    '...kLk..................................kLk.....', '..kkLkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkLkk....',
    '..kllllllllllllllllllllllllllllllllllllllllk....', '..klLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLk....',
    '..klLkkkkkkkkLLkkkkkkkLLLLkkkkkkkkkLLLLLLLLk....', '..klLkwwwwwwkLLkpppppkLLLLkwwwwwwwkLkkkkkkLk....',
    '..klLkwqqqqwkLLkpqqpkkLLLLkwqqqqqwkLkyyyykLk....', '..klLkwwwwwwkLLkpppppkLLLLkwwwwwwwkLkyRRykLk....',
    '..klLkwqqqwwkLLkpqqqpkLLLLkwqqqqwwkLkyyyykLk....', '..klLkwwwwwwkLLkpppppkLLLLkwwwwwwwkLkkkkkkLk....',
    '..klLkwqqqqwkLLkkkkkkkLLLLkwqqqqqwkLLLLLLLLk....', '..klLkwwwwwWkLLLLLLLLLLLLLkwwwwwwWkLLLLLLLLk....',
    '..klLkkkkkkkkLLLLLLLLLLLLLkkkkkkkkkLLLLLLLLk....', '..klLLLLLLLLLLLLkkkkkkkkkLLLLLLLLLLLLLLLLLLk....',
    '..klLLLLLLLLLLLLkGGGGGGGkLLLLLLLLLLLLLLLLLLk....', '..klLLLLLLLLLLLLkGgRgGGGkLLLLLLLLLLLLLLLLLLk....',
    '..klLLLLLLLLLLLLkGGGgGGGkLLLLLLLLLLLLLLLLLLk....', '..klLLLLLLLLLLLLkGGgGGRGkLLLLLLLLLLLLLLLLLLk....',
    '..klLLLLLLLLLLLLkGGGGGGGkLLLLLLLLLLLLLLLLLLk....', '..klLLLLLLLLLLLLkkkkkkkkkLLLLLLLLLLLLLLLLLLk....',
    '..kooooooooooooooooooooooooooooooooooooooook....', '..kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk....',
    '...kLk..................................kLk.....', '...kLk..................................kLk.....',
    '...kLk..................................kLk.....', '...kLk..................................kLk.....',
    '...kok..................................kok.....', '..zzzzz................................zzzzz....',
]


def notice_board():
    """Wide notice board on two posts under a flat red roof, with notices and a map pinned on it."""
    img = Image.new('RGBA', (len(BOARD[0]), len(BOARD)))
    draw_ascii(img, 0, 0, BOARD, BOARD_PAL)
    return img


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


def fence(length):
    img = Image.new('RGBA', (length, 12))
    px = img.load()
    for x in range(length):
        for y, c in ((3, WOOD['o']), (4, WOOD['W']), (5, WOOD['o']), (7, WOOD['o']), (8, WOOD['w']), (9, WOOD['o'])):
            px[x, y] = c
    for x0 in list(range(0, length - 3, 8)) + [length - 3]:
        for y in range(0, 12):
            px[x0, y] = WOOD['o']
            px[x0 + 1, y] = WOOD['W'] if y else WOOD['o']
            px[x0 + 2, y] = WOOD['o']
    return img


def pond(w, h):
    img = Image.new('RGBA', (w, h))
    d = ImageDraw.Draw(img)
    d.ellipse((0, 0, w - 1, h - 1), fill=(36, 92, 160, 255))
    d.ellipse((1, 1, w - 2, h - 2), fill=(232, 244, 255, 255))
    d.ellipse((3, 3, w - 4, h - 4), fill=(56, 132, 200, 255))
    d.ellipse((6, 8, w - 7, h - 5), fill=(48, 120, 190, 255))
    for _ in range(w * h // 300):
        x, y = rng.randrange(10, w - 14), rng.randrange(10, h - 10)
        if img.getpixel((x, y))[:3] == (48, 120, 190):
            d.line((x, y, x + 3, y), fill=(140, 200, 240, 255))
    return img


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

# ---------------------------------------------------------------- village composition
def main():
    os.makedirs(OUT + '/chars', exist_ok=True)
    village = Image.new('RGBA', (W, H))
    props = []  # (sort_y, image, x, y): drawn after the ground, sorted by their base


    def tile(img, x0, y0, x1, y1):
        for x in range(x0, x1, img.width):
            for y in range(y0, y1, img.height):
                village.alpha_composite(img.crop((0, 0, min(img.width, x1 - x), min(img.height, y1 - y))), (x, y))


    def put(img, x, y):
        props.append((y + img.height, img, x, y))


    CX = W // 2
    NY, SY = 192, 432                     # north and south street centres
    PLAZA = (CX - 96, 208, CX + 96, 320)

    def plot(tx, ty, tw, th):
        return (tx * T, ty * T, (tx + tw) * T, (ty + th) * T)

    # Room each building may use (castle 14x10 tiles, the rest 5x6), art bottom-centred, door on the street below
    PLOTS = {
        'castle': plot(17, 0, 14, 10),
        'lab': plot(2, 5, 5, 6), 'forge': plot(9, 5, 5, 6),
        'library': plot(34, 5, 5, 6), 'post': plot(41, 5, 5, 6),
        'workshop': plot(2, 20, 5, 6), 'tavern': plot(9, 20, 5, 6), 'barracks': plot(16, 20, 5, 6),
        'stall': plot(27, 20, 5, 6), 'tower': plot(34, 20, 5, 6), 'board': plot(41, 20, 5, 6),
    }

    def front(pid):
        x0, _, x1, y1 = PLOTS[pid]
        return ((x0 + x1) // 2, NY if y1 <= NY else SY)

    P = {
        'gate': (CX, H - 8), 'south': (CX, SY), 'plaza_s': (CX, 314), 'plaza_n': (CX, 214),
        'plaza_sw': (CX - 32, 314), 'plaza_w': (CX - 32, 264), 'plaza_nw': (CX - 32, 214),
        'plaza_se': (CX + 32, 314), 'plaza_e': (CX + 32, 264), 'plaza_ne': (CX + 32, 214),
        'castle': (CX, NY),
    }
    for bid in ('forge', 'library', 'workshop', 'tavern', 'stall', 'tower', 'lab', 'post', 'barracks', 'board'):
        P[bid] = front(bid)
    # A short path from the barracks to the training ground across the street, so knights never route by the gate.
    P['training'] = (P['barracks'][0], 472)
    # Two scarecrows (client sprites) with a knight's spot on each side; the outer spots are reached from below, never through a dummy.
    TRAIN_DX = 18
    scarecrows = [(P['training'][0] + dx, 466) for dx in (-27, 27)]
    training = [(sx + side * TRAIN_DX, sy) for sx, sy in scarecrows for side in (-1, 1)]
    P['training_w'] = (training[0][0], 478)
    P['training_e'] = (training[-1][0], 478)
    EDGES = [('gate', 'south'), ('south', 'plaza_s'), ('plaza_n', 'castle'),
             ('plaza_s', 'plaza_sw'), ('plaza_sw', 'plaza_w'), ('plaza_w', 'plaza_nw'), ('plaza_nw', 'plaza_n'),
             ('plaza_s', 'plaza_se'), ('plaza_se', 'plaza_e'), ('plaza_e', 'plaza_ne'), ('plaza_ne', 'plaza_n'),
             ('castle', 'forge'), ('castle', 'library'),
             ('forge', 'lab'), ('library', 'post'),
             ('south', 'barracks'), ('barracks', 'tavern'), ('tavern', 'workshop'), ('south', 'stall'), ('stall', 'tower'),
             ('tower', 'board'), ('barracks', 'training'), ('training', 'training_w'), ('training', 'training_e')]

    # ground: grass with variants, darker patches and flowers
    tile(GRASS, 0, 0, W, H)
    for ty in range(H // T):
        for tx in range(W // T):
            if rng.random() < 0.35:
                village.alpha_composite(rng.choice(GRASS_VARIANTS), (tx * T, ty * T))

    for _ in range(80):
        village.alpha_composite(rng.choice([FLOWERS, FLOWERS2]), (rng.randrange(0, W // T) * T, rng.randrange(0, H // T) * T))

    def ragged_edges(mask, ground):
        # grass creeps 0-2 px onto the dirt with a dark rim, so roads do not end in straight lines
        m, v, g = mask.load(), village.load(), ground.load()
        for y in range(H):
            for x in range(W):
                if not m[x, y] or (PLAZA[0] <= x < PLAZA[2] and PLAZA[1] <= y < PLAZA[3]):
                    continue
                for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
                    d = next((k for k in range(1, 4) if not (0 <= x + dx * k < W and 0 <= y + dy * k < H)
                              or not m[x + dx * k, y + dy * k]), None)
                    if d is None or not (0 <= x + dx * d < W and 0 <= y + dy * d < H):
                        continue
                    key = (x // 3) if dy else (y // 3)
                    depth = (key * 7919 + (x if dx else y) * 31 + dx * 3 + dy * 5) % 3
                    if d <= depth:
                        v[x, y] = g[x, y]
                    elif d == depth + 1:
                        v[x, y] = (50, 142, 65, 255)
                    else:
                        continue
                    break

    grass_only = village.copy()

    # roads: one 2-tile strip per edge, dirt aligned to the map grid
    road = Image.new('L', (W, H))
    rd = ImageDraw.Draw(road)
    for a, b in [(P[a], P[b]) for a, b in EDGES
                 if not (a.startswith('plaza') and b.startswith('plaza')) and b not in ('training_w', 'training_e')]:
        rd.rectangle((min(a[0], b[0]) - 16, min(a[1], b[1]) - 16, max(a[0], b[0]) + 15, max(a[1], b[1]) + 15), fill=255)
    rd.rectangle((P['gate'][0] - 16, P['gate'][1], P['gate'][0] + 15, H), fill=255)
    dirt = Image.new('RGBA', (W, H))
    for x in range(0, W, T):
        for y in range(0, H, T):
            dirt.paste(DIRT, (x, y))
    village.paste(dirt, (0, 0), road)
    tile(STONE, *PLAZA)
    rd.rectangle((PLAZA[0], PLAZA[1], PLAZA[2] - 1, PLAZA[3] - 1), fill=255)
    ragged_edges(road, grass_only)

    def door_offset(img):
        # centre of the widest dark run on the door row of a house; other sprites are centred by design
        if img.width != 80 or img.height != 80:
            return img.width / 2
        px, best, run = img.load(), (0, 0), 0
        for x in range(img.width + 1):
            dark = x < img.width and px[x, img.height - 14][3] and sum(px[x, img.height - 14][:3]) < 150
            run = run + 1 if dark else 0
            if run > best[0]:
                best = (run, x + 1)
        return best[1] - best[0] / 2

    sprite_doors = {}

    def building(pid, img, sign_icon=None, sign_x=0):
        x0, _, x1, y1 = PLOTS[pid]
        x, y = (x0 + x1 - img.width) // 2, y1 - img.height
        sprite_doors[pid] = x + door_offset(img)
        put(img, x, y)
        if sign_icon:
            # sorted just in front of the building so it is never hidden behind it
            s = sign(sign_icon)
            props.append((y + img.height + 1, s, x + sign_x, y + img.height - s.height - 2))

    # castle: walls, towers and gate along the bottom of its plot
    cb = PLOTS['castle'][3]
    cx0 = CX - 112
    for x in range(cx0 + 40, cx0 + 224 - 40, 16):
        village.alpha_composite(WALL_TOP.crop((16, 0, 32, 48)), (x, cb - 104))
        village.alpha_composite(WALL_FACE.crop((16, 0, 32, 48)), (x, cb - 56))
    put(TOWER, cx0, cb - 112)
    put(TOWER, cx0 + 224 - 48, cb - 112)
    put(GATE, CX - 32, cb - 56)
    sprite_doors['castle'] = CX - 32 + GATE.width / 2
    put(BANNERS, CX - 72, cb - 48)
    put(BANNERS, CX + 40, cb - 48)

    building('forge', SLATE_ROOF1, 'anvil', 62)
    building('workshop', DARK_ROOF2, 'saw', 62)
    building('library', BLUE_ROOF2, 'book', 4)
    building('tower', CONE, 'star', -12)
    building('stall', STALL)
    building('tavern', RED_ROOF, 'mug', 62)
    building('lab', GREEN_ROOF1, 'flask', 62)
    building('post', POST_ROOF2, 'letter', 4)
    building('barracks', BARRACKS_ROOF2, 'sword', 4)
    building('board', notice_board())

    # plaza
    put(FOUNTAIN, CX - 24, 240)
    put(BENCH, CX - 88, 246)
    put(BENCH, CX - 88, 282)
    put(STATUE, CX + 52, 262)
    put(CANNON, PLAZA[0] + 2, PLAZA[1] + 2)
    put(CANNON.transpose(Image.FLIP_LEFT_RIGHT), PLAZA[2] - 34, PLAZA[1] + 2)

    # yards between the streets: gardens to the west, graves and rocks to the east, pond by the tower
    yard_rects = []

    def yard(img, x, y):
        yard_rects.append((x, y, x + img.width, y + img.height))
        put(img, x, y)

    yard(HUT, 112, 128)
    yard(FIRE, 232, 156)
    yard(ANVIL, 248, 160)
    for gx in (40, 136):
        tile(SOIL, gx, 272, gx + 64, 304)
        yard_rects.append((gx, 272, gx + 64, 304))
        yard(fence(72), gx - 4, 262)
    yard(BARRELS, 216, 276)
    yard(POTS, 236, 284)
    yard(SMALL_POT, 252, 296)
    yard(STUMP, 52, 230)
    yard(GRAVES, 636, 246)
    yard(GRAVES, 652, 280)
    yard(ROCKS, 690, 226)
    yard(pond(96, 44), 520, 270)
    yard(LOG, 186, 304)

    # forest: dense at the edges, sparse elsewhere, never on a road, plot, the plaza or in front of a door
    keep_out = [PLOTS[p] for p in PLOTS] + [PLAZA]
    keep_out += [(x - 80, y - 16, x + 80, y + 72) for x, y in (P[b] for b in
                 ('castle', 'forge', 'library', 'workshop', 'tavern', 'stall', 'tower', 'plaza_s',
                  'lab', 'post', 'barracks', 'board'))]
    keep_out += [(x, y, x + img.width, y + img.height) for _, img, x, y in props]
    keep_out += [(sx - SCARECROW_W // 2, sy - SCARECROW_H, sx + SCARECROW_W // 2, sy) for sx, sy in scarecrows]
    keep_out += [(x - 8, y - 30, x + 8, y + 2) for x, y in training]
    road_px = road.load()

    def tree_ok(x, y):
        if any(x < r[2] and x + 32 > r[0] and y < r[3] and y + 32 > r[1] for r in keep_out):
            return False
        return not any(0 <= px < W and 0 <= py < H and road_px[px, py]
                       for px in range(x, x + 33, 8) for py in range(y, y + 33, 8))

    for _ in range(1400):
        x, y = rng.randrange(-16, W - 8), rng.randrange(-20, H - 8)
        edge = min(x + 16, y + 20, W - x - 16, H - y - 16)
        if (edge > 36 + rng.randrange(0, 22) and rng.random() > 0.08) or not tree_ok(x, y):
            continue
        put(rng.choice([TREE, TREE, TREE, TREE_TEAL]), x, y)
    for x, y in ((240, 216), (520, 230), (30, 300), (720, 300), (450, 330), (500, 300)):
        if tree_ok(x - 8, y - 16):
            put(BUSH, x, y)

    blocked = Image.new('L', (W, H))
    for _, img, x, y in sorted(props, key=lambda p: p[0]):
        village.alpha_composite(img, (x, y))
        blocked.paste(255, (x, y, x + img.width, y + img.height), img.getchannel('A'))
    for r in PLOTS.values():
        blocked.paste(255, r)
    dummy = scarecrow_sheet().crop((0, 0, SCARECROW_W, SCARECROW_H))
    for sx, sy in scarecrows:
        blocked.paste(255, (sx - SCARECROW_W // 2, sy - SCARECROW_H, sx + SCARECROW_W // 2, sy), dummy.getchannel('A'))

    # ---------------------------------------------------------------- road graph for the client
    names = list(P)
    king = (CX - 44, 172)

    def free(x, y):
        # feet clear of every prop, plot and the king, inside the map
        if not (8 <= x < W - 8 and 8 <= y < H - 8) or abs(x - king[0]) + abs(y - king[1]) < 18:
            return False
        return blocked.crop((x - 7, y - 6, x + 8, y + 3)).getbbox() is None

    def walkable(a, b):
        steps = max(1, int(max(abs(b[0] - a[0]), abs(b[1] - a[1])) // 2))
        for i in range(steps + 1):
            x = round(a[0] + (b[0] - a[0]) * i / steps)
            y = round(a[1] + (b[1] - a[1]) * i / steps)
            if blocked.crop((x - 7, y - 6, x + 8, y + 3)).getbbox() is not None:
                return False
        return True

    def nearest(p):
        return min(names, key=lambda n: abs(P[n][0] - p[0]) + abs(P[n][1] - p[1]))

    def on_road(p):
        return 0 <= p[1] < H and all(road.getpixel((p[0] + dx, p[1])) for dx in (-7, 0, 7) if 0 <= p[0] + dx < W)

    def slots(door, count=12):
        # free spots in front of the door, nearest first, each reached without crossing a prop; heroes never share one
        cands = [(door[0] + dx, door[1] + row * 20) for row in range(4) for dx in range(-72, 73, 18)]
        # spots on the road come first, then the ones on grass
        cands.sort(key=lambda p: (not on_road(p), abs(p[0] - door[0]) + (p[1] - door[1]) * 1.2, p[0]))
        kept = []
        for s in cands:
            if any(abs(s[0] - o[0]) < 18 and abs(s[1] - o[1]) < 20 for o in taken):
                continue
            if free(*s) and walkable(P[nearest(s)], s) and all(
                    walkable(s, k) for k in kept if nearest(k) == nearest(s) and abs(s[0] - k[0]) + abs(s[1] - k[1]) <= 80):
                kept.append(s)
        taken.extend(kept[:count])
        return kept[:count]

    taken = list(training)  # spots already given to another building, so two buildings never share one
    spots = {bid: slots(P[bid], 12 - len(training) if bid == 'barracks' else 12)
             for bid in ('castle', 'forge', 'workshop', 'library', 'tower', 'lab', 'post', 'barracks', 'board')}
    # Knights take the training spots first; the barracks' street spots are for the ones left over.
    spots['barracks'] = training + spots['barracks']
    spots['plaza'] = slots(P['plaza_s'])
    bad = [f'edge {a}-{b}' for a, b in EDGES if not walkable(P[a], P[b])]
    bad += [f'training spot {s} is not free or belongs to {nearest(s)}' for s in training
            if not free(*s) or not nearest(s).startswith(('barracks', 'training'))]
    bad += [f'barracks street spot {s} belongs to {nearest(s)}' for s in spots['barracks'][len(training):]
            if nearest(s).startswith('training')]
    for r in yard_rects:
        if any(r[0] < p[2] and r[2] > p[0] and r[1] < p[3] and r[3] > p[1] for p in [*PLOTS.values(), PLAZA]):
            bad.append(f'yard prop at {r} overlaps a plot or the plaza')
        elif road.crop(r).getbbox() is not None:
            bad.append(f'yard prop at {r} overlaps a road')
    bad += [f'{pid} door at x={front(pid)[0]} but the sprite door is at x={dx}' for pid, dx in sprite_doors.items()
            if abs(front(pid)[0] - dx) > DOOR_TOLERANCE]
    for bid, ss in spots.items():
        if len(ss) < 8:
            bad.append(f'{bid}: only {len(ss)} slots')
        for i, s in enumerate(ss):
            if not walkable(P[nearest(s)], s):
                bad.append(f'{bid} slot {s} from {nearest(s)}')
            for t in ss[i + 1:]:
                if nearest(s) == nearest(t) and abs(s[0] - t[0]) + abs(s[1] - t[1]) <= 80 and not walkable(s, t):
                    bad.append(f'{bid} slots {s}-{t}')
    every = [(bid, s) for bid, ss in spots.items() for s in ss]
    for i, (ba, a) in enumerate(every):
        for bb, b in every[i + 1:]:
            if abs(a[0] - b[0]) < 18 and abs(a[1] - b[1]) < 20:
                bad.append(f'{ba} slot {a} overlaps {bb} slot {b}')
    if bad:
        raise SystemExit('layout check failed:\n  ' + '\n  '.join(bad))

    def pt(p):
        return {'x': p[0], 'y': p[1]}

    BUILDINGS = {bid: {'door': pt(P[bid]), 'slots': [pt(s) for s in spots[bid]]}
                 for bid in ('castle', 'forge', 'workshop', 'library', 'tower', 'lab', 'post', 'barracks', 'board')}
    BUILDINGS['tavern'] = {'door': pt(P['tavern']), 'slots': []}
    BUILDINGS['plaza'] = {'door': pt(P['plaza_s']), 'slots': [pt(s) for s in spots['plaza']]}
    layout = {
        'width': W, 'height': H, 'tileSize': T,
        'spawn': pt(P['gate']),
        'king': pt(king),
        'scarecrows': [dict(pt(c), spots=[pt((c[0] - TRAIN_DX, c[1])), pt((c[0] + TRAIN_DX, c[1]))]) for c in scarecrows],
        'buildings': BUILDINGS,
        'waypoints': [{'x': P[n][0], 'y': P[n][1], 'id': n} for n in names],
        'edges': [[names.index(a), names.index(b)] for a, b in EDGES],
    }

    # ---------------------------------------------------------------- write
    village.save(OUT + '/village.png')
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
