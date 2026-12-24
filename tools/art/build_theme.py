"""Builds the village16 theme from the Zelda-like CC0 pack into client/public/assets/themes/village16/."""
import json
import os
import random

from PIL import Image, ImageDraw

ART = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(ART + '/../..')
SRC = ART + '/source/zelda-like/'
OUT = ROOT + '/client/public/assets/themes/village16'

ow = Image.open(SRC + 'Overworld.png').convert('RGBA')
ob = Image.open(SRC + 'objects.png').convert('RGBA')
ch = Image.open(SRC + 'character.png').convert('RGBA')
tm = Image.open(SRC + 'ZeldatestMap_1.gif').convert('RGBA')

T = 16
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
DARKGRASS = crop((224, 480, 256, 512))
STONE = crop((224, 176, 240, 192))
DIRT = tm.crop((32, 208, 48, 224))
SOIL = crop((0, 544, 32, 576))
HOUSE1 = crop((96, 0, 176, 80))
HOUSE2 = crop((176, 0, 256, 80))
HUT = crop((208, 80, 240, 128))
TREE = crop((80, 256, 112, 288))
TREE_TEAL = crop((256, 192, 288, 224), ob)
BUSH = crop((32, 224, 48, 240))
LOG = crop((48, 80, 96, 96))
ROCKS = crop((64, 16, 96, 48))
CRATES = crop((480, 0, 512, 32))
BARRELS = crop((528, 0, 560, 32))
BENCH = crop((448, 64, 496, 96))
STUMP = crop((496, 48, 528, 80))
GRAVES = crop((560, 80, 640, 128))
FOUNTAIN = crop((352, 144, 400, 192))
TOWER = crop((0, 336, 48, 448))
CONE = crop((48, 352, 96, 432))
BANNERS = crop((80, 432, 112, 464))
GATE = crop((64, 496, 128, 552))
STATUE = crop((128, 496, 160, 544))
CANNON = crop((224, 432, 256, 464))
STALL = crop((288, 352, 368, 448))
PRODUCE = crop((416, 320, 480, 352))
WALL_TOP = crop((352, 0, 400, 48))
WALL_FACE = crop((352, 48, 400, 96))
POTS = crop((512, 16, 544, 48))
QUEST = crop((32, 128, 48, 144), ob)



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

# ---------------------------------------------------------------- drawn props
WOOD = {'o': OUTLINE, 'w': (122, 84, 56, 255), 'W': (160, 118, 80, 255), 'd': (80, 54, 38, 255)}
ICON = {'k': (40, 40, 48, 255), 'g': (150, 150, 165, 255), 'G': (205, 205, 215, 255), 'y': (240, 200, 70, 255),
        'Y': (250, 240, 200, 255), 'r': (180, 50, 50, 255), 'b': (70, 110, 190, 255), 'B': (140, 175, 235, 255),
        'm': (220, 170, 60, 255), 'M': (250, 250, 240, 255), 'n': (120, 84, 56, 255), 's': (60, 60, 70, 255)}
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


ANVIL = Image.new('RGBA', (16, 16))
draw_ascii(ANVIL, 0, 0, [
    '................', '................', '................', '................', '................',
    '.kkkkkkkkkkk....', 'kGGGGGGGGGGGk...', '.kggggggggggkk..', '..kkkggggkkk....', '....kgggk.......',
    '....kgggk.......', '...kgggggk......', '..kkkkkkkkk.....', '..nnnnnnnnnn....', '..kkkkkkkkkk....', '................',
], ICON)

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


# ---------------------------------------------------------------- characters
SKIN = {(232, 212, 178), (191, 167, 135)}
HAIR = [(67, 46, 39), (106, 72, 52)]
SHIRT = [(196, 60, 60), (136, 46, 46), (104, 28, 28)]
PANTS = [(101, 101, 155), (85, 134, 185)]
BELT_LIGHT = (248, 248, 248)
HERO_COLORS = {
    'blue': [(110, 160, 240), (65, 105, 205), (40, 62, 140)],
    'yellow': [(250, 220, 80), (220, 172, 40), (150, 110, 20)],
    'red': [(235, 90, 80), (190, 50, 50), (120, 30, 30)],
    'black': [(120, 120, 135), (75, 75, 90), (40, 40, 50)],
    'purple': [(185, 120, 225), (135, 72, 182), (85, 40, 120)],
    'teal': [(100, 215, 200), (50, 160, 150), (28, 100, 95)],
    'orange': [(250, 160, 70), (215, 110, 35), (140, 65, 20)],
    'green': [(130, 215, 105), (72, 160, 60), (40, 100, 35)],
}
STEEL = [(110, 115, 130), (175, 180, 195), (220, 224, 235)]
GOLD, GOLD_DARK, RUBY = (244, 200, 64), (184, 128, 32), (200, 30, 60)

# body/clothes per role: hair, shirt (3), pants (2), shoes (2); accent goes on shirt (knight) or belt (others)
ROLES = {
    'king': dict(hair=[(160, 160, 172), (215, 215, 225)], shirt=[(150, 85, 200), (105, 50, 150), (70, 30, 100)],
                 pants=[(70, 30, 100), (105, 50, 150)], belt=[GOLD_DARK, GOLD], crown=True),
    'knight': dict(hair=[STEEL[0], STEEL[1]], shirt='accent', pants=[STEEL[0], STEEL[1]], belt=[(80, 54, 38), (122, 84, 56)],
                   shoes=[(60, 62, 72), (110, 115, 130)], plume=True, helmet=True),
    'carpenter': dict(hair=[(170, 120, 40), (225, 180, 80)], shirt=[(160, 118, 80), (122, 84, 56), (90, 61, 45)],
                      pants=[(60, 100, 60), (80, 130, 75)]),
    'blacksmith': dict(hair=[(30, 30, 36), (60, 58, 66)], shirt=[(95, 85, 85), (65, 58, 60), (45, 40, 42)],
                       pants=[(90, 61, 45), (122, 84, 56)]),
    'scribe': dict(hair=[(50, 56, 110), (70, 80, 150)], shirt=[(70, 80, 150), (50, 56, 110), (35, 38, 80)],
                   pants=[(50, 56, 110), (70, 80, 150)]),
    'guard': dict(hair=[STEEL[0], STEEL[1]], shirt=[(170, 175, 190), (120, 125, 140), (85, 88, 100)],
                  pants=[(90, 61, 45), (122, 84, 56)], helmet=True),
    'herald': dict(hair=[(106, 72, 52), (150, 105, 70)], shirt=[(240, 205, 70), (200, 60, 60), (140, 40, 40)],
                   pants=[(200, 60, 60), (240, 205, 70)]),
    'peasant': dict(hair=[(190, 160, 70), (235, 210, 120)], shirt=[(150, 190, 110), (110, 150, 80), (80, 110, 60)],
                    pants=[(122, 84, 56), (160, 118, 80)]),
}
WALK_COLS, ACTION_COLS = 4, 10
COLS = WALK_COLS + ACTION_COLS
ACTIONS = ['read', 'hammer', 'saw', 'scroll', 'guard']


def body_frame(fx, fy, spec, accent):
    f = ch.crop((fx * 16, fy * 32, fx * 16 + 16, fy * 32 + 32))
    px = f.load()
    shirt = accent if spec.get('shirt') == 'accent' else spec['shirt']
    belt = spec.get('belt') or [accent[2], accent[0]]
    shoes = spec.get('shoes') or [HAIR[0], HAIR[1]]
    for y in range(32):
        for x in range(16):
            p = px[x, y]
            if not p[3]:
                continue
            c = p[:3]
            if c in HAIR and y <= 17:
                new = spec['hair'][HAIR.index(c)]
            elif c in HAIR and 19 <= y <= 22:
                new = belt[0]
            elif c == BELT_LIGHT:
                new = belt[1]
            elif c in HAIR:
                new = shoes[HAIR.index(c)]
            elif c in SHIRT:
                new = shirt[SHIRT.index(c)]
            elif c in PANTS:
                new = spec['pants'][PANTS.index(c)]
            else:
                continue
            px[x, y] = new + (p[3],)
    top = next((y for y in range(32) for x in range(16) if px[x, y][3] == 255), 6)
    if spec.get('helmet'):
        # shiny dome plus a dark brim where the hair meets the face
        for x in range(16):
            for y in range(top, 15):
                c = px[x, y]
                if c[3] == 255 and c[:3] == spec['hair'][1] and (x + y) % 3 == 0:
                    px[x, y] = STEEL[2] + (255,)
            col = [y for y in range(top, 15) if px[x, y][3] == 255 and px[x, y][:3] in spec['hair']]
            if col and px[x, col[-1] + 1][:3] in SKIN:
                px[x, col[-1]] = (60, 62, 72, 255)
    if spec.get('crown'):
        for x in range(5, 11):
            px[x, top - 1] = GOLD + (255,)
            px[x, top - 2] = OUTLINE if x in (5, 10) else GOLD_DARK + (255,)
        for x in (5, 7, 9, 10):
            px[x, top - 3] = GOLD + (255,)
        px[7, top - 1] = RUBY + (255,)
    if spec.get('plume'):
        for dy in range(1, 4):
            px[8, top - dy] = accent[0] + (255,)
            px[9, top - dy + 1] = accent[1] + (255,)
    return f


PROP = {'k': OUTLINE, 'b': (70, 110, 190, 255), 'B': (140, 175, 235, 255), 'p': (250, 245, 225, 255), 'n': (122, 84, 56, 255),
        'N': (160, 118, 80, 255), 'g': (150, 150, 165, 255), 'G': (215, 215, 225, 255), 'y': (240, 200, 70, 255)}
# Props drawn over the front-facing walk frame 0, two frames each.
ACTION_ART = {
    'read': [(4, 18, ['kkkkkkkk', 'kpppkppk', 'kpBpkpBk', 'kpppkppk', 'kbbbkbbk', '.kkkkkk.']),
             (4, 18, ['kkkkkkkk', 'kppkpppk', 'kpBkpBpk', 'kppkpppk', 'kbbkbbbk', '.kkkkkk.'])],
    'hammer': [(11, 11, ['.kkkk', 'kGGGGk', '.kggk', '..kn.', '..kn.', '..kn.', '..kn.', '..kn.', '..kn.']),
               (11, 18, ['..kn..', '..kn..', '..kn..', '.kkkkk', 'kGGGGGk', '.kgggk.'])],
    'saw': [(0, 20, ['kkkkkkkkkkkk', 'kGGGGGGGGGkn', 'kgkgkgkgkgkk']),
            (4, 22, ['kkkkkkkkkkkk', 'kGGGGGGGGGkn', 'kgkgkgkgkgkk'])],
    'scroll': [(4, 16, ['kkkkkkkk', 'kNppppNk', 'k.pkkp.k', 'k.pppp.k', 'k.pkkp.k', 'kNppppNk', 'kkkkkkkk']),
               (4, 17, ['kkkkkkkk', 'kNppppNk', 'k.pkkp.k', 'k.pppp.k', 'kNppppNk', 'kkkkkkkk'])],
    'guard': [(13, 1, ['.k.', 'kGk', 'kGk', 'kgk', '.n.'] + ['.n.'] * 21),
              (13, 0, ['.k.', 'kGk', 'kGk', 'kgk', '.n.'] + ['.n.'] * 22)],
}


def role_sheet(role):
    spec = ROLES[role]
    colors = list(HERO_COLORS.values()) if role != 'king' else [HERO_COLORS['purple']]
    sheet = Image.new('RGBA', (COLS * 16, 4 * 32 * len(colors)))
    for ci, accent in enumerate(colors):
        oy = ci * 128
        for fy in range(4):
            for fx in range(4):
                sheet.alpha_composite(body_frame(fx, fy, spec, accent), (fx * 16, oy + fy * 32))
        for ai, action in enumerate(ACTIONS):
            for k, (x, y, art) in enumerate(ACTION_ART[action]):
                f = body_frame(0, 0, spec, accent)
                draw_ascii(f, x, y, art, PROP)
                sheet.alpha_composite(f, ((WALK_COLS + ai * 2 + k) * 16, oy))
    return sheet


# ---------------------------------------------------------------- critters (16x16, 2 frames)
CR = {'k': OUTLINE, 'w': (250, 250, 245, 255), 'W': (215, 210, 200, 255), 'r': (210, 50, 50, 255), 'y': (245, 190, 50, 255),
      'b': (90, 140, 220, 255), 'B': (150, 190, 245, 255), 'n': (150, 100, 60, 255), 'N': (200, 150, 95, 255),
      'd': (90, 60, 40, 255), 'o': (180, 140, 90, 255), 'O': (225, 195, 140, 255), 'g': (110, 110, 120, 255),
      'G': (165, 165, 175, 255), 'e': (42, 43, 53, 102)}
CRITTERS = {
    'chicken': [
        ['................', '................', '................', '.....kk.........', '....krrk........', '...kwwwwk.......',
         '..ykwkwwk.......', '...kwwwwkkk.....', '....kwwwwwwk....', '....kwwWwwwwk...', '....kwwWWwwk....', '.....kwwwwk.....',
         '......kyky......', '......kykyk.....', '.....eeeeee.....', '................'],
        ['................', '................', '................', '................', '.....kk.........', '....krrk........',
         '...kwwwwk.......', '..ykwkwwkkk.....', '...kwwwwwwwk....', '....kwwWwwwwk...', '....kwwWWwwk....', '.....kwwwwk.....',
         '......kyky......', '.....kyk.yk.....', '.....eeeeee.....', '................']],
    'bird': [
        ['................', '................', '................', '................', '................', '......kkk.......',
         '.....kbbbk......', '....ykbkbk......', '.....kbbbbk.....', '.....kBBbbbk....', '......kBBbbbk...', '.......kkkkk....',
         '........y.y.....', '................', '.......eeee.....', '................'],
        ['................', '................', '................', '..kk........kk..', '..kbk......kbk..', '...kbkkkkkkbk...',
         '....kbbbbbbk....', '...ykbkbbkbk....', '....kbbbbbbk....', '.....kBBBBk.....', '......kkkk......', '................',
         '................', '................', '.......eeee.....', '................']],
    'dog': [
        ['................', '................', '................', '.kk.............', 'kddk............', 'kdnnkk..........',
         'knknnnk.....k...', 'knnnnnnk...knk..', '.kkknnnkkkknk...', '...knnnnnnnnk...', '...kNNnnnnnnk...', '...kNNNNNnnk....',
         '...knk.kk.knk...', '...kk..kk.kk....', '..eeeeeeeeeee...', '................'],
        ['................', '................', '................', '.kk.............', 'kddk.........k..', 'kdnnkk......knk.',
         'knknnnk....knk..', 'knnnnnnk...kk...', '.kkknnnkkkknk...', '...knnnnnnnnk...', '...kNNnnnnnnk...', '...kNNNNNnnk....',
         '..knk..kk..knk..', '..kk...kk...kk..', '..eeeeeeeeeee...', '................']],
    'owl': [
        ['................', '................', '....k......k....', '....kkkkkkkk....', '...kddddddddk...', '...kOOkddkOOk...',
         '...kOkOddOkOk...', '...kOOkyykOOk...', '...kdddyydddk...', '...kdoooooodk...', '...kdoOoOoodk...', '...kdoooooodk...',
         '....kddddddk....', '.....ky..yk.....', '....eeeeeeee....', '................'],
        ['................', '................', '....k......k....', '....kkkkkkkk....', '...kddddddddk...', '...kddkddkddk...',
         '...kdkkddkkdk...', '...kddkyykddk...', '...kdddyydddk...', '...kdoooooodk...', '...kdoOoOoodk...', '...kdoooooodk...',
         '....kddddddk....', '.....ky..yk.....', '....eeeeeeee....', '................']],
    'cat': [
        ['................', '................', '................', '.k.k............', 'kgkgk...........', 'kgggk...........',
         'kykyk.......k...', 'kGggk......kgk..', '.kkggkkkkkkgk...', '...kgggggggk....', '...kGGgggggk....', '...kGGGGgggk....',
         '...kgk.kk.kgk...', '...kk..kk..kk...', '..eeeeeeeeeee...', '................'],
        ['................', '................', '................', '.k.k............', 'kgkgk...........', 'kgggk.......k...',
         'kykyk......kgk..', 'kGggk......kgk..', '.kkggkkkkkkgk...', '...kgggggggk....', '...kGGgggggk....', '...kGGGGgggk....',
         '..kgk..kk..kgk..', '..kk...kk...kk..', '..eeeeeeeeeee...', '................']],
}


def critter_sheet():
    sheet = Image.new('RGBA', (32, 16 * len(CRITTERS)))
    for i, frames in enumerate(CRITTERS.values()):
        for k, rows in enumerate(frames):
            f = Image.new('RGBA', (16, 16))
            draw_ascii(f, 0, 0, rows, CR)
            sheet.alpha_composite(f, (k * 16, i * 16))
    return sheet


def aura_sheet():
    sheet = Image.new('RGBA', (48, 32))
    for k, (a_out, a_in) in enumerate(((70, 120), (110, 170))):
        f = Image.new('RGBA', (24, 32))
        d = ImageDraw.Draw(f)
        d.ellipse((1, 2, 22, 30), fill=(250, 230, 120, a_out // 3))
        d.ellipse((4, 6, 19, 28), fill=(255, 245, 170, a_in // 4))
        d.ellipse((2, 24, 21, 31), outline=(255, 235, 120, a_in))
        sheet.alpha_composite(f, (k * 24, 0))
    return sheet


ERROR = recolor(QUEST, {(248, 248, 248): (220, 60, 60), (255, 255, 255): (220, 60, 60)})
PERMISSION = recolor(QUEST, {(248, 248, 248): (240, 200, 70), (255, 255, 255): (240, 200, 70)})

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


    tile(GRASS, 0, 0, W, H)
    for _ in range(70):
        village.alpha_composite(rng.choice([FLOWERS, FLOWERS2]), (rng.randrange(0, W // T) * T, rng.randrange(0, H // T) * T))
    for _ in range(14):
        village.alpha_composite(DARKGRASS, (rng.randrange(0, W // T - 2) * T, rng.randrange(0, H // T - 2) * T))

    CX = W // 2
    # roads (dirt) and plaza (stone)
    tile(DIRT, CX - 16, 176, CX + 16, H)                    # north-south spine
    tile(DIRT, 112, 256, W - 112, 288)                      # east-west street
    tile(DIRT, 144, 224, 176, 256)                          # forge door spur
    tile(DIRT, W - 176, 224, W - 144, 256)                  # library door spur
    # workshop, tavern and tower face south: their paths go round the west side to the door
    tile(DIRT, 104, 288, 120, 412)
    tile(DIRT, 104, 396, 176, 412)
    tile(DIRT, 232, 288, 248, 432)
    tile(DIRT, 232, 416, 304, 432)
    tile(DIRT, 564, 288, 580, 386)
    tile(DIRT, 564, 370, 624, 386)
    tile(STONE, CX - 96, 208, CX + 96, 336)                 # plaza

    # castle (north, centre)
    cx0 = CX - 112
    for x in range(cx0 + 40, cx0 + 224 - 40, 16):
        village.alpha_composite(WALL_TOP.crop((16, 0, 32, 48)), (x, 48))
        village.alpha_composite(WALL_FACE.crop((16, 0, 32, 48)), (x, 96))
    put(TOWER, cx0, 40)
    put(TOWER, cx0 + 224 - 48, 40)
    put(GATE, CX - 32, 96 + 48 - 56 + 8)
    put(BANNERS, CX - 72, 104)
    put(BANNERS, CX + 40, 104)
    put(CANNON, cx0 + 50, 150)
    put(CANNON.transpose(Image.FLIP_LEFT_RIGHT), cx0 + 224 - 82, 150)

    # functional buildings


    def building(img, x, y, sign_icon=None, sign_x=0):
        put(img, x, y)
        if sign_icon:
            # sorted just in front of the building so it is never hidden behind it
            s = sign(sign_icon)
            props.append((y + img.height + 1, s, x + sign_x, y + img.height - s.height - 2))


    building(SLATE_ROOF1, 120, 146, 'anvil', 62)
    put(ANVIL, 98, 212)
    put(FIRE, 100, 196)
    building(DARK_ROOF2, 120, 316, 'saw', 62)
    building(BLUE_ROOF2, W - 200, 146, 'book', 4)
    building(CONE, W - 184, 290, 'shield', -12)
    building(STALL, CX + 104, 196)
    building(RED_ROOF, 248, 344, 'mug', 62)
    put(FOUNTAIN, CX - 24, 236)
    put(BENCH, CX - 88, 220)
    put(BENCH, CX - 88, 300)
    put(STATUE, CX + 56, 292)
    put(PRODUCE, CX + 108, 300)
    put(BARRELS, 64, 222)
    put(CRATES, 206, 214)
    put(BARRELS, 330, 394)
    put(LOG, 186, 390)

    # filler: houses, hut, graves, gardens, pond
    put(GREEN_ROOF1, 30, 60)
    put(HOUSE2, W - 120, 60)
    put(GREEN_ROOF1, 470, 370)
    put(HUT, 214, 168)
    put(GRAVES, W - 120, 160)
    put(POTS, 200, 330)
    put(STUMP, 40, 270)
    put(ROCKS, 640, 250)
    for gx, gy in ((40, 330), (40, 380)):
        tile(SOIL, gx, gy, gx + 64, gy + 32)
    put(fence(72), 36, 320)
    put(fence(72), 36, 418)
    put(pond(112, 56), 590, 384)
    put(LOG, 560, 440)

    # forest border, denser at the edges, leaves the roads open
    for _ in range(900):
        x, y = rng.randrange(-16, W - 8), rng.randrange(-20, H - 8)
        edge = min(x + 16, y + 20, W - x - 16, H - y - 16)
        if edge > 36 + rng.randrange(0, 22):
            continue
        if CX - 40 < x + 16 < CX + 40 and y > H - 80:
            continue
        put(rng.choice([TREE, TREE, TREE, TREE_TEAL]), x, y)
    for x, y in ((230, 120), (520, 120), (320, 440), (100, 470 - 40), (700, 200), (24, 200), (720, 300)):
        put(BUSH, x, y)

    blocked = Image.new('L', (W, H))
    for _, img, x, y in sorted(props, key=lambda p: p[0]):
        village.alpha_composite(img, (x, y))
        blocked.paste(255, (x, y, x + img.width, y + img.height), img.getchannel('A'))

    # ---------------------------------------------------------------- road graph for the client
    # the plaza is walked round the fountain; workshop, tavern and tower are reached by their west side
    P = {
        'gate': (CX, H - 8), 'south': (CX, 380), 'plaza_s': (CX, 318), 'plaza_n': (CX, 210),
        'plaza_sw': (CX - 32, 318), 'plaza_w': (CX - 32, 272), 'plaza_nw': (CX - 32, 210),
        'plaza_se': (CX + 32, 318), 'plaza_e': (CX + 32, 272), 'plaza_ne': (CX + 32, 210),
        'castle': (CX, 172), 'west': (160, 272), 'east': (W - 160, 272), 'forge': (160, 238),
        'workshop_j': (112, 272), 'workshop_c': (112, 404), 'workshop': (160, 404),
        'library': (W - 160, 238), 'tower_j': (572, 272), 'tower_c': (572, 378), 'tower': (W - 160, 378),
        'stall': (CX + 144, 296), 'tavern_j': (240, 272), 'tavern_c': (240, 424), 'tavern': (288, 424),
        'mid_e': (CX + 96, 272), 'stall_j': (CX + 144, 272),
    }
    EDGES = [('gate', 'south'), ('south', 'plaza_s'), ('plaza_n', 'castle'),
             ('plaza_s', 'plaza_sw'), ('plaza_sw', 'plaza_w'), ('plaza_w', 'plaza_nw'), ('plaza_nw', 'plaza_n'),
             ('plaza_s', 'plaza_se'), ('plaza_se', 'plaza_e'), ('plaza_e', 'plaza_ne'), ('plaza_ne', 'plaza_n'),
             ('plaza_w', 'tavern_j'), ('tavern_j', 'west'), ('west', 'forge'), ('west', 'workshop_j'),
             ('workshop_j', 'workshop_c'), ('workshop_c', 'workshop'), ('tavern_j', 'tavern_c'), ('tavern_c', 'tavern'),
             ('plaza_e', 'mid_e'), ('mid_e', 'stall_j'), ('stall_j', 'tower_j'), ('tower_j', 'east'), ('stall_j', 'stall'),
             ('east', 'library'), ('tower_j', 'tower_c'), ('tower_c', 'tower')]
    names = list(P)
    king = (CX - 28, 176)

    def free(x, y):
        # feet clear of every prop and of the king, inside the map
        if not (8 <= x < W - 8 and 8 <= y < H - 8) or abs(x - king[0]) + abs(y - king[1]) < 18:
            return False
        return blocked.crop((x - 7, y - 6, x + 8, y + 3)).getbbox() is None

    def slots(door, count=12):
        # free spots in front of the door, nearest first; heroes never share one
        spots = [(door[0] + dx, door[1] + row * 20) for row in range(4) for dx in range(-72, 73, 18)]
        spots.sort(key=lambda p: (abs(p[0] - door[0]) + (p[1] - door[1]) * 1.2, p[0]))
        return [{'x': x, 'y': y} for x, y in spots if free(x, y)][:count]

    BUILDINGS = {bid: {'door': {'x': P[bid][0], 'y': P[bid][1]}, 'slots': slots(P[bid])}
                 for bid in ('castle', 'forge', 'workshop', 'library', 'tower', 'stall')}
    BUILDINGS['tavern'] = {'door': {'x': P['tavern'][0], 'y': P['tavern'][1]}, 'slots': []}
    BUILDINGS['plaza'] = {'door': {'x': P['plaza_s'][0], 'y': P['plaza_s'][1]}, 'slots': slots(P['plaza_s'])}
    layout = {
        'width': W, 'height': H, 'tileSize': T,
        'spawn': {'x': P['gate'][0], 'y': P['gate'][1]},
        'king': {'x': king[0], 'y': king[1]},
        'buildings': BUILDINGS,
        'waypoints': [{'x': P[n][0], 'y': P[n][1], 'id': n} for n in names],
        'edges': [[names.index(a), names.index(b)] for a, b in EDGES],
    }

    # ---------------------------------------------------------------- write
    village.save(OUT + '/village.png')
    for role in ROLES:
        role_sheet(role).save(OUT + f'/chars/{role}.png')
    critter_sheet().save(OUT + '/critters.png')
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
