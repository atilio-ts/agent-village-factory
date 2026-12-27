"""Villager sheets: every profession dressed on the Zelda-like body, with its walk and its work animations."""
import math
import os

from PIL import Image

SRC = os.path.dirname(os.path.abspath(__file__)) + '/source/zelda-like/'
sheet = Image.open(SRC + 'character.png').convert('RGBA')

K = (23, 23, 23, 255)
HAIR = [(67, 46, 39), (106, 72, 52)]
SKIN_L, SKIN_D = (232, 212, 178), (191, 167, 135)
SHIRT = [(196, 60, 60), (136, 46, 46), (104, 28, 28)]
PANTS = [(101, 101, 155), (85, 134, 185)]
WHITE = (248, 248, 248)
BLADE = {(172, 193, 198), (104, 132, 136)}

# Client order: the color blocks of every sheet follow it.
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
STEEL = [(232, 236, 244), (176, 182, 198), (118, 124, 144), (70, 74, 92)]
GOLD = [(252, 214, 80), (206, 150, 40)]
LEATHER = [(150, 100, 62), (112, 72, 44), (78, 50, 32)]
RED = [(222, 64, 70), (160, 36, 50), (104, 22, 36)]


def rgb(c):
    return c[:3] + (255,)


def paint(img, x0, y0, rows, pal):
    px = img.load()
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            X, Y = x0 + x, y0 + y
            if ch in pal and 0 <= X < img.width and 0 <= Y < img.height:
                px[X, Y] = rgb(pal[ch])


def classify(img):
    """Region of every pixel: hair (h, g), skin (s, S), shirt (1-3), pants (p, P), belt (w, W), shoe (o), blade (b), k, shadow (z)."""
    px = img.load()
    m = {}
    for y in range(img.height):
        for x in range(img.width):
            p = px[x, y]
            if not p[3]:
                continue
            c = p[:3]
            if p[3] < 255:
                m[x, y] = 'z'
            elif c in HAIR:
                m[x, y] = ('h' if c == HAIR[1] else 'g') if y <= 17 else ('w' if 19 <= y <= 22 else 'o')
            elif c == SKIN_L:
                m[x, y] = 's'
            elif c == SKIN_D:
                m[x, y] = 'S'
            elif c in SHIRT:
                m[x, y] = '123'[SHIRT.index(c)]
            elif c in PANTS:
                m[x, y] = 'pP'[PANTS.index(c)]
            elif c == WHITE:
                m[x, y] = 'W' if 19 <= y <= 22 else 'b'
            elif c in BLADE:
                m[x, y] = 'b'
            elif c == K[:3]:
                m[x, y] = 'k'
    return m


def base_frame(fx, fy):
    return sheet.crop((fx * 16, fy * 32, fx * 16 + 16, fy * 32 + 32))


def sword_frame(col, row):
    """The pack's sword swing comes in 32x32 cells: keep the 16 columns around the body and the blade's side."""
    cell = sheet.crop((col * 32, 128 + row * 32, col * 32 + 32, 160 + row * 32))
    x0 = 9 if row == 2 else 7
    out = Image.new('RGBA', (16, 32))
    out.alpha_composite(cell.crop((x0, 0, x0 + 16, 32)), (0, 0))
    return out


def head_box(m):
    pts = [(x, y) for (x, y), c in m.items() if c in 'hgsS' and y <= 17]
    return min(x for x, _ in pts), max(x for x, _ in pts), min(y for _, y in pts), max(y for _, y in pts)


# ---------------------------------------------------------------- professions
# `main` is the cloth that takes the project color on sessions; workers wear it on the belt.
ROLE = {
    'king': dict(hair=[(236, 236, 242), (140, 140, 158)], main=[(184, 120, 226), (136, 72, 182), (86, 40, 120)],
                 pants=[(86, 40, 120), (136, 72, 182)]),
    'carpenter': dict(hair=[(236, 190, 96), (170, 116, 44)], main=[(236, 196, 96), (204, 150, 56), (150, 104, 36)],
                      pants=[(70, 100, 60), (96, 130, 80)]),
    'blacksmith': dict(hair=[(76, 72, 84), (40, 36, 46)], main=[(176, 176, 186), (128, 128, 140), (90, 90, 104)],
                       pants=[(78, 64, 58), (104, 86, 78)]),
    'alchemist': dict(hair=[(250, 150, 72), (190, 80, 32)], main=[(140, 220, 200), (70, 170, 150), (36, 110, 100)],
                      pants=[(84, 62, 52), (110, 84, 70)]),
    'mage': dict(hair=[(96, 96, 110), (52, 52, 64)], main=[(110, 120, 236), (66, 70, 190), (40, 40, 120)],
                 pants=[(40, 40, 120), (66, 70, 190)]),
    'sage': dict(hair=[(255, 255, 255), (156, 156, 174)], main=[(230, 212, 170), (190, 168, 124), (140, 120, 86)],
                 pants=[(140, 120, 86), (190, 168, 124)]),
    'knight': dict(hair=[STEEL[1], STEEL[2]], main=[(236, 90, 90), (186, 46, 56), (118, 28, 40)],
                   pants=[STEEL[2], STEEL[1]]),
    'writer': dict(hair=[(170, 104, 60), (110, 60, 34)], main=[(200, 80, 110), (150, 44, 76), (98, 26, 50)],
                   pants=[(60, 52, 76), (84, 74, 100)]),
    'peasant': dict(hair=[(250, 226, 130), (214, 172, 70)], main=[(170, 206, 120), (120, 160, 80), (80, 116, 56)],
                    pants=[(122, 84, 56), (160, 118, 80)]),
}
ROLES = list(ROLE)


def colors(role, outfit, color):
    spec = ROLE[role]
    main, trim, pants = spec['main'], HERO_COLORS[color][1], spec['pants']
    if outfit == 'full' and role != 'king':
        main, trim = HERO_COLORS[color], spec['main'][1]
        if role != 'knight':
            pants = [HERO_COLORS[color][2], HERO_COLORS[color][1]]
    return spec['hair'], main, pants, trim


def recolor(img, m, hair, main, pants, trim, shoes=((70, 46, 34),)):
    px = img.load()
    for (x, y), c in m.items():
        if c in 'hg':
            px[x, y] = rgb(hair['hg'.index(c)])
        elif c in '123':
            px[x, y] = rgb(main[int(c) - 1])
        elif c in 'pP':
            px[x, y] = rgb(pants['pP'.index(c)])
        elif c in 'wW':
            px[x, y] = rgb(trim)
        elif c == 'o':
            px[x, y] = rgb(shoes[0])


def robe(img, m, ramp, hem):
    """Close the legs into a long skirt down to the ankles."""
    px = img.load()
    legs = [y for (x, y), c in m.items() if c in 'pP']
    feet = [y for (x, y), c in m.items() if c == 'o' or (c == 'k' and 23 <= y <= 25)]
    if not legs or not feet:
        return
    bottom = max(feet)
    for y in range(min(legs), bottom + 1):
        xs = [x for x in range(16) if m.get((x, y)) in ('p', 'P', 'o', 'k', '1', '2', '3')]
        if not xs:
            continue
        a, b = min(xs), max(xs)
        if y == bottom:
            a, b = a - 1, b + 1
        for x in range(max(a, 0), min(b, 15) + 1):
            if x in (a, b):
                px[x, y] = K
            else:
                px[x, y] = rgb(hem if y == bottom else ramp[1] if x < (a + b) // 2 + 1 else ramp[2])
    for x in range(16):
        if bottom + 1 < 32 and px[x, bottom + 1][3] == 255 and m.get((x, bottom + 1)) != 'z':
            px[x, bottom + 1] = K


# Knight plate: cool steel, a helm with grill bars and a closed visor with an eye slit, a plume in the cloth color.
PLATE = [(204, 206, 214), (156, 158, 170), (112, 114, 128), (70, 72, 86)]
HELM = {
    'front': ['..kkk..........', '.kPPk..........', 'kPPpk..........', 'kPpkkkkkkkkkkk.', 'kpkMdmMdmMdmMk.',
              '.kkMdmMdmMdmMk.', '.kmmmmmmmmmmnk.', '.kMmmmmMmmmmnk.', '.kMkkkkkkkkkMk.', '.kMddddMddddMk.',
              '.kMmmmmMmmmmnk.', '.kMmnmnMnmnmnk.', '.kMMmmmMmmmMnk.', '..knnMMMMMnnk..', '...kkkkkkkkk...'],
    'side': ['.kkk.........', 'kPPk.........', 'kPPpk........', 'kPpkkkkkkkkk.', 'kpkdmMdmMdmk.', '.kkdmMdmMdmk.',
             '.kmmmmmmmmMnk', '.kMMMMMmmmmmk', '.kMMMMMkkkkkk', '.kMMMMMddddMk', '.kMMMMMmmmmnk', '.kMMMMMmnmnk.',
             '.kMMMMMMmmnk.', '..knnMMMMMnk.', '...kkkkkkkk..'],
    'back': ['..kkk..........', '.kPPk..........', 'kPPpk..........', 'kPpkkkkkkkkkkk.', 'kpkMdmMdmMdmMk.',
             '.kkMdmMdmMdmMk.', '.kmmmmmmmmmmnk.', '.kMMMMMdMMMMnk.', '.kMMMMMdMMMMnk.', '.kMMMMMdMMMMnk.',
             '.kMMMMMdMMMMnk.', '.kMMMMMdMMMMnk.', '.kMMMMMdMMMMnk.', '..knnnnnnnnnk..', '...kkkkkkkkk...'],
}
PAULDRON = ['kkkk', 'kmMk', 'kMnk', '.kk.']
SHIELD = ['kkkkkkkk', 'kMPPPPMk', 'kMPyyPMk', 'kMyyyyMk', 'kMPyyPMk', '.kMPPMk.', '..kMMk..', '...kk...']


def helmet(img, m, view, main):
    px = img.load()
    x0, _, y0, _ = head_box(m)
    for (x, y), c in m.items():
        if y <= 17 and c in 'hgsSk':
            px[x, y] = (0, 0, 0, 0)
    art = HELM['side' if view in ('right', 'left') else view]
    if view == 'left':
        art = [r[::-1] for r in art]
    pal = {'k': K, 'm': PLATE[0], 'M': PLATE[1], 'n': PLATE[2], 'd': PLATE[3], 'P': main[0], 'p': main[2]}
    paint(img, x0 - 1 + {'right': 1, 'left': -1}.get(view, 0), y0 - 3, art, pal)


def armor(img, m, view, main, trim):
    """Plate shaded light to dark, a belt and tabard stripe in the cloth color, pauldrons, a shield on the back."""
    px = img.load()
    xs = [x for (x, y), c in m.items() if c in '123pPwWo' and y >= 17]
    mid = (min(xs) + max(xs)) / 2
    for (x, y), c in m.items():
        if y < 17:
            continue
        if c in '123':
            shade = 0 if x < mid - 2 else 2 if x > mid + 1 else 1
            px[x, y] = rgb(PLATE[min(shade + (view == 'back'), 2)])
        elif c in 'pP':
            px[x, y] = rgb(PLATE[3] if c == 'p' else PLATE[2])
        elif c in 'wW':
            px[x, y] = rgb(main[1])
        elif c == 'o':
            px[x, y] = rgb((50, 52, 64))
        elif c in 'sS':
            px[x, y] = rgb(PLATE[2] if c == 's' else PLATE[3])
    blade = {xy: px[xy] for xy, c in m.items() if c == 'b'}
    helmet(img, m, view, main)
    for xy, c in blade.items():
        if xy[1] > 17:
            px[xy] = c
    belt = [(x, y) for (x, y), c in m.items() if c in 'wW']
    if belt and view in ('front', 'back'):
        bx = sorted(x for x, _ in belt)
        cx, by = (bx[0] + bx[-1]) // 2, max(y for _, y in belt)
        paint(img, cx - 1, by + 1, ['kPPk', '.kk.'], {'k': K, 'P': main[1]})
        tops = [y for (x, y), c in m.items() if c in '123' and y >= 17]
        if view == 'front':
            for y in range(min(tops) + 1, by):
                for x in (cx, cx + 1):
                    if px[x, y][3] and px[x, y][:3] != K[:3]:
                        px[x, y] = rgb(main[0] if x == cx else main[1])
    row = [x for (x, y), c in m.items() if y == 18 and c in '123']
    if row:
        spots = (min(row) - 1, max(row) - 2) if view in ('front', 'back') else ((min(row) + max(row)) // 2 - 1,)
        for x in spots:
            paint(img, x, 17, PAULDRON, {'k': K, 'm': PLATE[0], 'M': PLATE[1], 'n': PLATE[2]})
    if view == 'back':
        paint(img, 4, 17, SHIELD, {'k': K, 'M': PLATE[1], 'P': main[1], 'y': GOLD[0]})


CROWN = ['k.k.k.k.k', 'kykykykyk', 'kyRyByRyk', 'kyyyyyyyk', 'kYYYYYYYk']


def crown(img, m, view, main, trim):
    _, _, y0, _ = head_box(m)
    top = [x for (x, y), c in m.items() if c in 'hg' and y <= y0 + 2]
    cx = (min(top) + max(top)) // 2
    art = CROWN if view != 'back' else [r.replace('R', 'y').replace('B', 'y') for r in CROWN]
    paint(img, cx - 4, y0 - 4, art, {'k': K, 'y': GOLD[0], 'Y': GOLD[1], 'R': RED[0], 'B': (90, 150, 240)})
    px = img.load()
    for (x, y), c in m.items():
        if view == 'front' and c in 'sS' and 15 <= y <= 17 and 4 <= x <= 11:
            px[x, y] = rgb((236, 236, 242) if (x + y) % 3 else (200, 200, 212))
        if c == '1' and y <= 18 and view != 'back':
            px[x, y] = rgb((250, 250, 244))
    if view == 'back':
        cape(img, m)
    elif view in ('right', 'left'):
        side_cape(img, m, view)
    robe(img, m, ROLE['king']['main'], GOLD[0])


def cape(img, m):
    px = img.load()
    ys = [y for (x, y), c in m.items() if c in '123pPwW']
    for y in range(min(ys), max(ys) + 2):
        xs = [x for x in range(16) if m.get((x, y)) in ('1', '2', '3', 'p', 'P', 'w', 'W', 'o', 'k', 's', 'S')]
        if not xs:
            continue
        a, b = min(xs), max(xs)
        for x in range(a, b + 1):
            px[x, y] = K if x in (a, b) or y == max(ys) + 1 else rgb(RED[1] if x < b - 2 else RED[2])


def side_cape(img, m, view):
    px = img.load()
    ys = [y for (x, y), c in m.items() if c in '123']
    step = -1 if view == 'right' else 1
    for y in range(min(ys), max(ys) + 3):
        xs = [x for x in range(16) if px[x, y][3] == 255]
        if not xs:
            continue
        back = min(xs) if view == 'right' else max(xs)
        px[back, y] = rgb(RED[1])
        if 0 <= back + step < 16:
            px[back + step, y] = K


def apron(img, m, view, big):
    if view == 'back':
        return
    px = img.load()
    top = 18 if big else 20
    for (x, y), c in m.items():
        if c not in '123pPwW' or y < top:
            continue
        row = [xx for (xx, yy), cc in m.items() if yy == y and cc in '123pPwW']
        if view == 'front':
            if abs(x - (min(row) + max(row)) / 2) <= (3.5 if big else 2.5):
                px[x, y] = rgb(LEATHER[2] if c == '3' else LEATHER[1])
        elif abs(x - (max(row) if view == 'right' else min(row))) <= 1:
            px[x, y] = rgb(LEATHER[1])


def flat_cap(img, m, view, main, trim):
    x0, x1, y0, _ = head_box(m)
    px = img.load()
    for (x, y), c in m.items():
        if c in 'hg' and y <= y0 + 4:
            px[x, y] = rgb(LEATHER[0] if c == 'h' else LEATHER[1])
    brim = {'front': (x0 - 1, 'k' + 'L' * (x1 - x0 + 1) + 'k'), 'right': (x0 + 3, 'L' * (x1 - x0 + 1) + 'k'),
            'left': (x0 - 2, 'kLL' + 'L' * (x1 - x0 - 1)), 'back': (x0, 'k' + 'L' * (x1 - x0 - 1) + 'k')}[view]
    paint(img, brim[0], y0 + 4, [brim[1]], {'k': K, 'L': LEATHER[2]})
    apron(img, m, view, big=False)


def smith(img, m, view, main, trim):
    px = img.load()
    _, _, y0, _ = head_box(m)
    beard = ROLE['blacksmith']['hair'][1]
    for (x, y), c in m.items():
        if c == 'h' and y < y0 + 1:
            px[x, y] = (0, 0, 0, 0)
        if view != 'back' and c in 'sS' and y in (15, 16, 17):
            inner = 4 <= x <= 11 if view == 'front' else (x >= 8 if view == 'right' else x <= 7)
            if inner and not (view == 'front' and y == 15 and x in (6, 7, 8, 9)):
                px[x, y] = rgb(beard)
        if c in '123' and y >= 19:
            if (view == 'front' and (x <= 3 or x >= 12)) or (view != 'front' and y >= 20 and c != '1'):
                px[x, y] = rgb(SKIN_D if c == '3' else SKIN_L)
    if view != 'back':
        eye_gap(px, m)
    apron(img, m, view, big=True)
    for (x, y), c in m.items():
        if c in 'sS' and y >= 20:
            px[x, y] = rgb(LEATHER[2])


# Where the pack's body draws its eyes: two rows, inside the face.
EYE_ROWS, EYE_COLS = (14, 15), range(3, 13)


def eye_gap(px, m):
    """Keep one skin pixel beside and under each eye, so the beard never touches it."""
    eyes = [(x, y) for (x, y), c in m.items() if c == 'k' and y in EYE_ROWS and x in EYE_COLS
            and m.get((x, y - 1)) in ('s', 'S', 'k') and m.get((x, y + 1)) in ('s', 'S', 'k')]
    for x, y in eyes:
        for q in ((x + 1, y), (x - 1, y), (x, y + 1)):
            if m.get(q) in ('s', 'S') and q[1] >= EYE_ROWS[1]:
                px[q] = rgb(SKIN_L if m[q] == 's' else SKIN_D)


def goggles(img, m, view, main, trim):
    x0, x1, _, _ = head_box(m)
    cx = (x0 + x1) // 2
    pal = {'k': K, 'Y': (200, 150, 60), 'u': (200, 246, 255), 'U': (90, 190, 230)}
    if view == 'front':
        paint(img, x0, 10, ['k' * (x1 - x0 + 1)], pal)
        paint(img, cx - 5, 9, ['.kkk..kkk.', 'kuuUkkuuUk', 'kUUUYYUUUk', '.kkk..kkk.'], pal)
    elif view == 'right':
        paint(img, x0, 10, ['Y' * (x1 - x0)], pal)
        paint(img, x1 - 4, 9, ['.kkk', 'kuuU', 'kUUU', '.kkk'], pal)
    elif view == 'left':
        paint(img, x0 + 1, 10, ['Y' * (x1 - x0)], pal)
        paint(img, x0, 9, ['kkk.', 'uuUk', 'UUUk', 'kkk.'], pal)
    else:
        paint(img, x0 + 1, 11, ['Y' * (x1 - x0 - 1)], pal)
    coat(img, m, view, main)


def coat(img, m, view, main):
    """Coat down to the knees: the pants under it take the coat color, the legs stay apart."""
    px = img.load()
    for (x, y), c in m.items():
        if c in 'pP' and y <= 23:
            px[x, y] = rgb(main[1] if c == 'P' else main[2])
        if view == 'front' and c in '12' and y >= 18:
            row = [xx for (xx, yy), cc in m.items() if yy == y and cc in '123']
            if abs(x - (min(row) + max(row)) / 2) <= 0.5:
                px[x, y] = rgb((250, 250, 244))


def wizard(img, m, view, main, trim):
    x0, x1, y0, _ = head_box(m)
    cx = (x0 + x1) // 2
    pal = {'k': K, 'P': (66, 70, 190), 'p': (110, 120, 236), 'Q': (40, 40, 120), 'y': GOLD[0], 'Y': GOLD[1]}
    hat = ['......k......', '.....kPk.....', '.....kPPk....', '....kpPPk....', '....kpPQk....', '...kpPyPQk...',
           '...kpyyyPQk..', '..kpPPyPPQk..', '.kYYYYYYYYYk.', 'kpPPPPPPPPPQk', '.kkkkkkkkkkk.']
    if view != 'front':
        hat = [r.replace('y', 'P') for r in hat]
    if view in ('right', 'left'):
        hat[5] = '...kpPPPQk...'
        hat = [r[1:] + '.' if view == 'right' else '.' + r[:-1] for r in hat[:8]] + hat[8:]
    tip = 1 if view == 'left' else -1 if view == 'right' else 0
    paint(img, cx - 6 + tip, y0 - 7, hat, pal)
    px = img.load()
    for (x, y), c in m.items():
        if c in 'wW':
            px[x, y] = rgb(GOLD[0] if c == 'W' else GOLD[1])
    robe(img, m, main, GOLD[0])


def sage(img, m, view, main, trim):
    px = img.load()
    beard = ROLE['sage']['hair']
    if view != 'back':
        for (x, y), c in m.items():
            if c in 'sS' and 15 <= y <= 17:
                if (3 <= x <= 12) if view == 'front' else (x >= 7 if view == 'right' else x <= 8):
                    px[x, y] = rgb(beard[0] if c == 's' else beard[1])
        x0, x1, _, _ = head_box(m)
        cx = (x0 + x1) // 2
        long = ['kwwwwwk', 'kwwWwwk', '.kwWwk.', '..kwk..', '...k...'] if view == 'front' else ['kwwk', 'kwWk', '.kwk', '..k.']
        bx = cx - 3 if view == 'front' else (x1 - 4 if view == 'right' else x0 + 1)
        paint(img, bx, 18, long, {'k': K, 'w': beard[0], 'W': beard[1]})
        if view == 'front':
            for x in (cx - 3, cx - 2, cx + 3, cx + 4):
                if m.get((x, 12)) in ('s', 'S'):
                    px[x, 12] = rgb(beard[0])
    for (x, y), c in m.items():
        if c in 'wW':
            px[x, y] = rgb(LEATHER[0] if c == 'W' else LEATHER[1])
    robe(img, m, main, main[2])


def beret(img, m, view, main, trim):
    x0, x1, y0, _ = head_box(m)
    cx = (x0 + x1) // 2
    pal = {'k': K, 'P': (60, 52, 76), 'p': (88, 78, 108), 'w': (252, 252, 246), 'W': (200, 200, 210)}
    cap = ['...kkkkkkk...', '.kkpPPPPPPkk.', 'kpPPPPPPPPPPk', 'kpPPPPPPPPPPPk', '.kkkkkkkkkkkk.']
    paint(img, cx - 6 + (1 if view == 'right' else -1 if view == 'left' else 0), y0 - 2, cap, pal)
    quill = ['..kk', '.kwk', 'kwWk', 'kWk.', 'kk..']
    paint(img, {'front': x1 - 2, 'right': x0, 'left': x1 - 3, 'back': x1 - 3}[view], y0 - 5,
          [r[::-1] for r in quill] if view == 'right' else quill, pal)
    if view != 'back':
        px = img.load()
        for (x, y), c in m.items():
            if c == '1' and y <= 19:
                px[x, y] = rgb(trim)


STRAW = {'k': K, 'y': (244, 214, 120), 'Y': (206, 168, 80), 'R': (186, 60, 50)}
STRAW_HAT = {'front': ['...kkkkkkkk...', '..kyyyyyyyyk..', '..kYYYYYYYYk..', '.kkRRRRRRRRkk.', 'kyyyyyyyyyyyyk', '.kkkkkkkkkkkk.'],
             'side': ['....kkkkkkk...', '...kyyyyyyyk..', '...kYYYYYYYk..', '.kkkRRRRRRRkk.', 'kyyyyyyyyyyyyk', '.kkkkkkkkkkkk.']}


def straw_hat(img, m, view, main, trim):
    x0, x1, y0, _ = head_box(m)
    art = STRAW_HAT['side' if view in ('right', 'left') else 'front']
    if view == 'left':
        art = [r[::-1] for r in art]
    paint(img, (x0 + x1) // 2 - 6, y0 - 2, art, STRAW)


def neckerchief(img, m, view, main, trim):
    """A neckerchief in the session color on the shirt collar, never over a beard, apron or plate."""
    if view == 'back':
        return
    px = img.load()
    cloth = {rgb(c) for c in main}
    front = {'front': range(5, 11), 'right': range(7, 16), 'left': range(0, 9)}[view]
    neck = [y for (x, y), c in m.items() if c in 'sS' and 16 <= y <= 19 and x in front]
    if not neck:
        return
    collar = max(neck) + 1
    painted = False
    for (x, y), c in m.items():
        if c in '123' and y == collar and x in front and px[x, y] in cloth:
            px[x, y] = rgb(trim)
            painted = True
    if painted and view == 'front':
        for q in ((7, collar + 1), (8, collar + 1)):
            if m.get(q) in ('1', '2', '3') and px[q] in cloth:
                px[q] = rgb(trim)


ACCESSORY = {'king': crown, 'carpenter': flat_cap, 'blacksmith': smith, 'alchemist': goggles,
             'mage': wizard, 'sage': sage, 'knight': armor, 'writer': beret, 'peasant': straw_hat}
VIEW = {0: 'front', 1: 'right', 2: 'back', 3: 'left'}


def build(role, fx, fy, outfit, color, img=None):
    """One frame of the pack sheet (or the given pose) dressed as the role; fy is the facing row."""
    img = (img or base_frame(fx, fy)).copy()
    m = classify(img)
    hair, main, pants, trim = colors(role, outfit, color)
    if role != 'knight':
        recolor(img, m, hair, main, pants, trim)
    extra = ACCESSORY.get(role)
    if extra:
        extra(img, m, VIEW[fy], main, trim)
    if outfit == 'trim' and role not in ('king', 'knight'):
        neckerchief(img, m, VIEW[fy], main, trim)
    return img


# ---------------------------------------------------------------- work animations
PAL = {
    'k': K, 'i': (130, 130, 150), 'I': (84, 84, 102), 'j': (50, 50, 64),
    'v': (110, 200, 70), 'V': (200, 250, 140), 'f': (255, 214, 80), 'F': (240, 110, 40),
    'a': (244, 222, 255), 'A': (186, 140, 246), 'B': (118, 78, 200), 'u': (200, 246, 255), 'U': (90, 190, 230),
    'g': (255, 246, 170), 'b': (255, 255, 255), 'q': (150, 140, 130), 'w': (250, 250, 244), 'W': (210, 206, 196),
    'l': (176, 120, 72), 'L': (124, 80, 48), 'd': (84, 52, 34), 'y': (252, 214, 80), 'Y': (206, 150, 40),
    's': SKIN_L, 'S': SKIN_D, 'R': (210, 40, 60), 'm': (232, 236, 244), 'M': (176, 182, 198),
}


def deco(img, layers, pal=PAL):
    img = img.copy()
    for x, y, rows in layers:
        paint(img, x, y, rows, pal)
    return img


CAULDRON = ['.kkkkkkkkkkkk.', 'kiIIIIIIIIIIik', 'kIvvvvvvvvvvIk', 'kjiiiiiiiiiijk', 'kjIiIIIIIIIIjk', '.kjiIIIIIIIjk.',
            '..kjjjjjjjjk..']
RIM = 22
FIRE = [['...f.F..F.f...', '..fFfFffFfFf..'], ['....F.f.f.F...', '..FfFffFfFfF..'],
        ['...F.f..f.F...', '..fFfFfFffFf..'], ['....f.F.F.f...', '..FfFfFfFfFf..']]
# hand on the handle, paddle tip in the pot, and whether the paddle crosses the front rim: a loop seen from the front
STIR = [((7, 19), (5, 25), False), ((11, 18), (10, 24), False), ((12, 20), (11, 26), True), ((10, 21), (7, 26), True)]
SURFACE = [[(4, 24), (5, 24)], [(9, 24), (10, 24)], [(11, 24), (12, 24)], [(6, 24), (7, 24)]]
BUBBLES = [[(3, 22, ['.V.', 'VvV', '.V.'])], [(10, 20, ['V'])], [(6, 21, ['.V.', 'VvV', '.V.']), (11, 19, ['v'])],
           [(9, 21, ['V'])]]


def stir(role, outfit, color):
    """Stir a bubbling cauldron over the fire; the paddle draws a loop and passes in front of the rim."""
    out = []
    for k, (hand, tip, front) in enumerate(STIR):
        img, sleeve = free_hand(role, outfit, color, 0)
        paddle = {}
        line(paddle, hand, tip, WOOD[1])
        line(paddle, (hand[0], hand[1] - 2), hand, WOOD[1])
        if not front:
            stamp(img, paddle)
        pot = Image.new('RGBA', img.size)
        paint(pot, 1, RIM, CAULDRON, PAL)
        for xy in SURFACE[k]:
            pot.putpixel(xy, rgb(PAL['V']))
        paint(pot, 1, RIM + len(CAULDRON), FIRE[k], PAL)
        img.alpha_composite(pot)
        if front:
            stamp(img, {xy: c for xy, c in paddle.items() if xy[1] > RIM}, outline=False)
            stamp(img, {xy: c for xy, c in paddle.items() if xy[1] <= RIM})
        hold = {}
        arm(hold, (12, 19), hand, sleeve)
        stamp(img, hold)
        out.append(deco(img, BUBBLES[k]))
    return out


def staff(img, x, top, bottom):
    """A wooden staff with a gem on top, outlined all around."""
    rod = {}
    line(rod, (x, top + 2), (x, bottom), PAL['l'])
    rod.update({(x - 1, top): PAL['u'], (x, top): PAL['U'], (x - 1, top + 1): PAL['U'], (x, top + 1): PAL['U']})
    stamp(img, rod)
    return img


FLASH = ['....g....', '.g..b..g.', '..gbbbg..', 'gbbbubbbg', '..gbbbg..', '.g..b..g.', '....g....']


def cast(role, outfit, color):
    """Raise the staff and cast a flash."""
    hold = deco(staff(build(role, 0, 0, outfit, color), 14, 10, 25), [(12, 20, ['kssk', 'kSSk'])])
    raised = staff(build(role, 7, 0, outfit, color), 14, 2, 16)
    flash = deco(raised, [(10, -2, FLASH), (2, 3, ['g']), (1, 9, ['b'])])
    after = deco(raised, [(12, 0, ['g.g', '.b.', 'g.g']), (3, 1, ['b']), (0, 6, ['g'])])
    return [hold, raised, flash, after]


BALL = ['..kkkk..', '.kubaAk.', 'kuaAAABk', 'kaAAAABk', 'kAAAABBk', '.kABBBk.', '..kkkk..']
STAND = ['..kYYYYk..', '.kyyyyyYYk', 'kLLLLLLLLLk', 'kddddddddLk', 'kkkkkkkkkkk']
SWIRL = [[(3, 3, 'a'), (4, 3, 'a'), (5, 4, 'u')], [(4, 2, 'a'), (5, 3, 'a'), (4, 4, 'u')],
         [(5, 4, 'a'), (4, 4, 'a'), (3, 3, 'u')], [(3, 4, 'a'), (2, 3, 'a'), (3, 2, 'u')]]
GLOW = [[], [(3, 17, ['a']), (12, 19, ['a'])], [(2, 18, ['g']), (13, 17, ['a']), (8, 15, ['g'])],
        [(12, 18, ['a']), (3, 16, ['g'])]]


def gaze(role, outfit, color):
    """Read the crystal ball."""
    body = build(role, 0, 0, outfit, color)
    return [deco(body, [(4, 17, BALL), (3, 22, STAND)] + [(4 + x, 17 + y, [c]) for x, y, c in SWIRL[k]] + GLOW[k])
            for k in range(4)]


RAISED_BLADE = ['kk', 'mk', 'mk', 'mk', 'mk', 'mk', 'mk', 'Mk', 'kk', 'yk', 'kk']


def slash(role, outfit, color, side):
    """The pack's own sword swing, sideways: raise, wind up, thrust, follow through."""
    row, fy = (2, 1) if side == 'right' else (3, 3)
    out = []
    for col in (3, 2, 1, 0):
        img = build(role, 0, fy, outfit, color, img=sword_frame(col, row))
        if col in (3, 2):
            art = RAISED_BLADE if side == 'right' else [r[::-1] for r in RAISED_BLADE]
            x = 12 + (col == 2) if side == 'right' else 2 - (col == 2)
            img = deco(img, [(x, 2, art)])
        elif col == 1:
            img = deco(img, [(10, 14, ['...bb', '..b..', '.b...']), (10, 18, ['.kkkkk', 'kymmmm', '.kkkkk'])] if side == 'right'
                       else [(1, 14, ['bb...', '..b..', '...b.']), (0, 18, ['kkkkk.', 'mmmmyk', 'kkkkk.'])])
        out.append(img)
    return out


LECTERN = ['.kkkkkkkkkkkk.', 'kwwwwwwkwwwwwk', 'kwwwwwwkwwwwWk', 'kwwwwwwkwwwwWk', 'kLLLLLLLLLLLLk', '.kkkkkkkkkkkk.',
           '.....kldk.....', '.....kldk.....', '...kkLLLLkk...']
QUILL = ['...kk', '..kwk', '.kwWk', '.kWk.', 'kk...']
INK = (34, 30, 52)
# hand, letters written so far and a 1 px nod: dip the quill, then write two lines
LECTERN_Y = 22
LINE_1, LINE_2 = LECTERN_Y + 1, LECTERN_Y + 3
WRITE = [((12, 19), 0, 0), ((5, LINE_1), 2, 1), ((9, LINE_1), 5, 1), ((6, LINE_2), 9, 1)]
TEXT = [(3, LINE_1), (4, LINE_1), (5, LINE_1), (6, LINE_1), (9, LINE_1), (10, LINE_1), (3, LINE_2), (4, LINE_2), (5, LINE_2)]


def write(role, outfit, color):
    """Dip the quill in the inkwell, then write on the lectern while the lines grow."""
    out = []
    for hand, n, nod in WRITE:
        body, sleeve = free_hand(role, outfit, color, 0)
        img = Image.new('RGBA', body.size)
        img.alpha_composite(body, (0, nod))
        paint(img, 1, LECTERN_Y, LECTERN, PAL)
        for xy in TEXT[:n]:
            img.putpixel(xy, rgb(INK))
        hold = {}
        arm(hold, (12, 19 + nod), hand, sleeve)
        stamp(img, hold)
        paint(img, 12, LECTERN_Y - 1, ['kkk', 'kjk'], PAL)
        paint(img, hand[0] - 1, hand[1] - 5, QUILL, PAL)
        out.append(img)
    return out


WOOD = [(196, 140, 84), (150, 100, 62), (104, 68, 42), (70, 46, 30)]
HOT = [(255, 250, 200), (255, 214, 80), (240, 120, 40)]


def line(pixels, a, b, c, w=1):
    steps = int(math.ceil(max(abs(b[0] - a[0]), abs(b[1] - a[1]), 1) * 2))
    for i in range(steps + 1):
        x, y = a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps
        pixels[round(x), round(y)] = c
        if w > 1:
            pixels[round(x + 0.5), round(y + 0.5)] = c


def stamp(img, pixels, outline=True):
    """Draw the pixels over the image, with a black outline around them unless asked not to."""
    px = img.load()
    if outline:
        for x, y in pixels:
            for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if q not in pixels and 0 <= q[0] < img.width and 0 <= q[1] < img.height:
                    px[q] = K
    for (x, y), c in pixels.items():
        if 0 <= x < img.width and 0 <= y < img.height:
            px[x, y] = rgb(c)


def arm(pixels, shoulder, hand, sleeve):
    line(pixels, shoulder, hand, sleeve, w=2)
    pixels[hand] = SKIN_L
    pixels[hand[0] + 1, hand[1]] = SKIN_D


def free_hand(role, outfit, color, fy, raised=False):
    """Front (fy 0) or back (fy 2) pose without the right hand, or with the pack's raised right arm in its place."""
    img = build(role, 0, fy, outfit, color)
    px = img.load()
    for y in (20, 21):
        for x in (11, 12, 13, 14):
            px[x, y] = (0, 0, 0, 0) if x > 11 else K
    if raised:
        up = build(role, 7, fy, outfit, color).load()
        for y in range(11, 20):
            for x in range(12, 16):
                if up[x, y][3]:
                    px[x, y] = up[x, y]
    return img, px[12, 19] if px[12, 19][3] else px[10, 19]


HAMMER_HEAD = {'h': ['GGGGG', 'ggggj', 'jjjjj'], 'v': ['GGg', 'Ggj', 'Ggj', 'gjj']}
# raised?, hand, head kind, head corner; the anvil stands at the right, in front of the body
HAMMER = [(True, None, 'h', (11, 7)), (False, (15, 16), 'v', (13, 10)), (False, (14, 21), 'h', (11, 21)),
          (False, (14, 19), 'h', (11, 17))]
STRIKE = 2
SPARKS = [[], [], [(11, 19, HOT[0]), (15, 18, HOT[1]), (12, 17, HOT[1]), (14, 16, HOT[2]), (10, 21, HOT[2])],
          [(11, 17, HOT[2]), (15, 16, HOT[1])]]


def hammer(role, outfit, color):
    """Raise the hammer, swing, strike the anvil in a burst of sparks, bounce back."""
    out = []
    for k, (raised, hand, kind, (hx, hy)) in enumerate(HAMMER):
        img, sleeve = free_hand(role, outfit, color, 0, raised)
        lower = k == STRIKE
        if lower:
            img = dip(img)
        pix = {}
        if raised:
            pix[13, 10] = pix[13, 11] = WOOD[1]
        else:
            arm(pix, (12, 18 + lower), hand, sleeve)
            line(pix, hand, (14, 13) if kind == 'v' else (hx + 2, hy + 1), WOOD[1])
        for y, row in enumerate(HAMMER_HEAD[kind]):
            for x, ch in enumerate(row):
                pix[hx + x, hy + y] = {'G': STEEL[0], 'g': STEEL[2], 'j': STEEL[3]}[ch]
        if not raised:
            pix[hand] = SKIN_L
        stamp(img, pix)
        stamp(img, {(x, y): c for x, y, c in SPARKS[k]}, outline=False)
        out.append(img)
    return out


FEET_Y = 23


def dip(img):
    """The upper body one pixel lower; its last row folds under, the feet stay in place."""
    out = img.copy()
    out.paste((0, 0, 0, 0), (0, 0, 16, FEET_Y))
    out.alpha_composite(img, (0, 1), (0, 0, 16, FEET_Y - 1))
    return out


SAW_PAL = {'k': K, 'B': STEEL[0], 'b': STEEL[1], 'n': STEEL[2], 't': WOOD[1], 'f': WOOD[3], 'T': WOOD[0],
           'd': WOOD[3], 'O': (226, 184, 120), 'F': WOOD[2]}
SAW = ['kkkkkkkkk.kkk.', 'kBBBBBBBBkkttk', 'kbbbbbbbbbktfk', '.knnnnnnnnkkkk', '..k.k.k.k.k...']
PLANK = ['.kkkkkkkkkkkkkk.', 'kOTTTTTTTTTTTTTk', 'kOFtttttttttttFk', 'kOFFFFFFFFFFFFdk', '.kkkkkkkkkkkkkk.']
SAWHORSE = ['..kdk......kdk..', '..kdk......kdk..', '.kdk........kdk.', '.kk..........kk.']
DUST = [[(6, 26), (7, 28)], [(7, 27), (5, 25), (8, 29), (6, 30)], [(6, 28), (8, 26), (5, 30)], [(7, 26), (6, 29), (8, 30)]]


def saw(role, outfit, color):
    """Saw a plank on a sawhorse: the left hand holds the plank, the blade runs back and forth, sawdust falls."""
    out = []
    for k, x0 in enumerate((-1, 1, 2, 1)):
        img, sleeve = free_hand(role, outfit, color, 0)
        paint(img, x0, 16, SAW, SAW_PAL)
        pix = {}
        arm(pix, (12, 18), (x0 + 11, 18), sleeve)
        stamp(img, pix)
        front = Image.new('RGBA', img.size)
        paint(front, 0, 21, PLANK, SAW_PAL)
        paint(front, 0, 26, SAWHORSE, SAW_PAL)
        for xy in DUST[k]:
            front.putpixel(xy, rgb(WOOD[0]))
        img.alpha_composite(front)
        out.append(img)
    return out


def pin(role, outfit, color):
    """Back turned, reading the board, now and then reaching up to touch a notice."""
    still = build(role, 0, 2, outfit, color)
    reach, _ = free_hand(role, outfit, color, 2, raised=True)
    return [still, still, reach, still]


# Cell of each strip in a color block: (row, first column, frames). Must match ACTION_STRIP in village16.ts.
STRIPS = {
    'hammer': (0, 4, 4), 'saw': (0, 8, 4), 'stir': (0, 12, 4),
    'cast': (1, 4, 4), 'gaze': (1, 8, 4),
    'write': (2, 4, 4), 'pin': (2, 8, 4),
    'slash-right': (3, 4, 4), 'slash-left': (3, 8, 4),
}
ACTIONS = {
    'hammer': hammer, 'saw': saw, 'stir': stir, 'cast': cast, 'gaze': gaze, 'write': write, 'pin': pin,
    'slash-right': lambda r, o, c: slash(r, o, c, 'right'), 'slash-left': lambda r, o, c: slash(r, o, c, 'left'),
}
SCEPTER = {'y': GOLD[0], 'R': RED[0]}
GLINT = (255, 250, 220, 255)


def king_idle():
    """Scepter in hand: rest, breathe in (upper body 1 px up), rest, the gem glints; any frame works as a still."""
    base, _ = free_hand('king', 'trim', 'purple', 0)
    out = []
    for k in range(4):
        img = base.copy()
        lift = 1 if k == 1 else 0
        if lift:
            img.paste((0, 0, 0, 0), (0, 0, 16, 21))
            img.alpha_composite(base, (0, 0), (0, 1, 16, 22))
        rod = {}
        line(rod, (13, 11 - lift), (13, 24), GOLD[1])
        for y, row in enumerate(['.y.', 'yRy', '.y.']):
            for x, ch in enumerate(row):
                if ch in SCEPTER:
                    rod[12 + x, 8 - lift + y] = SCEPTER[ch]
        rod[13, 20 - lift] = SKIN_L
        rod[12, 20 - lift] = SKIN_D
        stamp(img, rod)
        if k == 3:
            img.putpixel((13, 8), GLINT)
            img.putpixel((14, 7), GLINT)
        out.append(img)
    return out


# The king's idle sits in cells no action uses. Must match KING_IDLE in village16.ts.
KING_IDLE = (3, 12, 4)
# Only knights train at the barracks; the other sheets leave those cells empty.
ONLY_FOR = {'slash-right': 'knight', 'slash-left': 'knight'}
COLS = 16


def role_sheet(role):
    """One 4-row block per color: the worker trims first, then the session outfits (the king has one block)."""
    blocks = [('trim', 'purple')] if role == 'king' else \
        [('trim', c) for c in HERO_COLORS] + [('full', c) for c in HERO_COLORS]
    out = Image.new('RGBA', (COLS * 16, 4 * 32 * len(blocks)))
    for bi, (outfit, color) in enumerate(blocks):
        oy = bi * 128
        for fy in range(4):
            for fx in range(4):
                out.alpha_composite(build(role, fx, fy, outfit, color), (fx * 16, oy + fy * 32))
        for action, (row, col, count) in STRIPS.items():
            if ONLY_FOR.get(action, role) != role:
                continue
            frames = ACTIONS[action](role, outfit, color)
            assert len(frames) == count, action
            for k, f in enumerate(frames):
                out.alpha_composite(f, ((col + k) * 16, oy + row * 32))
    if role == 'king':
        row, col, count = KING_IDLE
        frames = king_idle()
        assert len(frames) == count
        for k, f in enumerate(frames):
            out.alpha_composite(f, ((col + k) * 16, row * 32))
    return out
