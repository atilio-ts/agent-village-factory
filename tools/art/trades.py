"""Cuts the sheets of the baker, the merchant, the gravedigger and the farmer, one stored pixel per drawn pixel, and
builds their strips: one torso per view, with the arms, the boots and the tool as layers moved by whole pixels."""
import collections
import math

from PIL import Image, ImageDraw, ImageOps

import characters as c

STEP, WORK_STEP = 5.2, 6  # drawn pixel of the 832 px wide sheets and of the work sheets, measured with sheet_grid.py
TONES = 48
CW, CH, NECK = 42, 52, 28
T = (0, 0, 0, 0)
# First row of the legs in each view, column where the front of the torso begins (side view), box where the work may move and
# top of the arm raised to the notice board; the sheets without `hands` go through tidy() and raised_arm().
ROLES = {
    'baker-woman': dict(side=46, front=47, back=46, chest=21, work=(0, 24, 21, 44), hands=29),
    'merchant': dict(side=45, front=47, back=43, chest=20, work=(0, 20, 17, 40), hands=26),
    'gravedigger': dict(side=45, front=44, back=44, chest=18, work=(9, 28, 37, 51), hands=26),
    'farmer': dict(side=42, front=44, back=43, chest=20, work=(0, 25, 42, 49), hands=26),
    'baker': dict(side=46, front=46, back=46, chest=21, work=(11, 29, 32, 44)),
    'merchant-woman': dict(side=42, front=48, back=48, chest=20, work=(0, 15, 15, 38)),
    'gravedigger-woman': dict(side=46, front=47, back=46, chest=22, work=(6, 24, 37, 50)),
    'farmer-woman': dict(side=46, front=46, back=46, chest=20, work=(0, 28, 22, 48)),
}


# --- cut: one stored pixel per drawn pixel ---

def native(name, box, step=STEP):
    """The tone in the middle of each square of the real grid; never an average."""
    im = c.isolate(name, box).crop(box)
    w, h = im.size
    s = im.load()
    lines = []
    for g in c.gradients(im):
        p = max((c.phase(g, q / 100)[0], q / 100) for q in range(round(step * 100) - 5, round(step * 100) + 4))[1]
        o = c.phase(g, p)[1]
        lines.append((p, o - p * math.ceil(o / p - .01)))
    (px, ox), (py, oy) = lines
    size = round((w - ox) / px + .3) + 1, round((h - oy) / py + .3) + 1
    out = Image.new('RGBA', size)
    for j in range(size[1]):
        for i in range(size[0]):
            seen = [s[x, y] if 0 <= x < w and 0 <= y < h else c.MAGENTA
                    for x in range(round(ox + (i + .28) * px), round(ox + (i + .72) * px) + 1)
                    for y in range(round(oy + (j + .28) * py), round(oy + (j + .72) * py) + 1)]
            drawn = [q for q in seen if q != c.MAGENTA]
            if len(drawn) * 2 >= len(seen):
                out.putpixel((i, j), min(drawn, key=lambda q: sum(sum(abs(a - b) for a, b in zip(q, z)) for z in drawn)) + (255,))
    return out.crop(out.getbbox())


def put(f):
    out = Image.new('RGBA', (CW, CH))
    out.paste(f, ((CW - f.width) // 2, CH - f.height))
    return out


def align(ref, f, top=21):
    """Whole-pixel shift that lays the head on the head of the reference."""
    rows = CH - 44 + top
    a = ref.load()
    big = Image.new('RGBA', (CW + 40, CH + 20))
    big.paste(f, (20, 10))
    b = big.load()
    best = None
    for dy in range(-4, 5):
        for dx in range(-16, 17):
            miss = 0
            for y in range(rows):
                if best and miss >= best[0]:
                    break
                for x in range(CW):
                    i, j = x + 20 - dx, y + 10 - dy
                    q = b[i, j] if 0 <= i < CW + 40 and 0 <= j < CH + 20 else T
                    p = a[x, y]
                    miss += 400 if (p[3] > 0) != (q[3] > 0) else min(400, sum(abs(u - v) for u, v in zip(p[:3], q[:3]))) if p[3] else 0
            if best is None or miss < best[0]:
                best = miss, dx, dy
    out = Image.new('RGBA', (CW, CH))
    out.paste(f, best[1:])
    return out


def far(a, b):
    return 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2


def one_palette(frames):
    """About 45 tones taken from the drawing, the same for every frame of the character."""
    count = collections.Counter(p[:3] for f in frames for p in f.getdata() if p[3])
    tones = list(count)
    centers = [count.most_common(1)[0][0]]
    while len(centers) < TONES:
        centers.append(max(tones, key=lambda q: min(far(q, z) for z in centers) * count[q] ** .5))
    for _ in range(8):
        groups = collections.defaultdict(list)
        for q in tones:
            groups[min(centers, key=lambda z: far(q, z))].append(q)
        centers = [min(v, key=lambda z: sum(far(q, z) ** .5 * count[q] for q in v)) for v in groups.values()]
    to = {q: min(centers, key=lambda z: far(q, z)) for q in tones}
    out = []
    for f in frames:
        f = f.copy()
        f.putdata([to[p[:3]] + (255,) if p[3] else T for p in f.getdata()])
        out.append(f)
    return out


def clean_edge(f, tone):
    """Outline pixels stained by the magenta take the tone of the outline."""
    out, p = f.copy(), f.load()
    for y in range(CH):
        for x in range(CW):
            r, g, b, a = p[x, y]
            stained = a and r > 45 and b > 40 and r > g * 1.6 and b > g * 1.35 and abs(r - b) < 80 and r + b < 430
            shut_in = a and 85 < r < 150 and b > 40 and g < 25  # background between the legs
            if shut_in or stained and not all(0 <= i < CW and 0 <= j < CH and p[i, j][3] for i in (x - 1, x, x + 1) for j in (y - 1, y, y + 1)):
                out.putpixel((x, y), tone)
    return out


def load(name):
    """Rows of poses of the sheet: front, side, back, work, notice board."""
    rows = [[put(native(name, b)) for b in row if b] for row in c.cells(name, 4, 5, empty=[(4, 2), (4, 3)])]
    front, side, back = rows[0][1], rows[1][1], rows[2][1]
    rows = [[align(ref, f, top) for f in row] for row, ref, top in zip(rows, (front, side, back, front, back), (21, 21, 21, 21, 16))]
    flat = one_palette([f for row in rows for f in row])
    edge = collections.Counter(q for f in flat for q in f.getdata() if q[3] and sum(q[:3]) < 200 and q[1] <= q[0] and q[2] < q[0] + 35)
    flat = iter([clean_edge(f, edge.most_common(1)[0][0]) for f in flat])
    return [[next(flat) for _ in row] for row in rows]


def load_work(name, rows):
    """The poses of a work sheet, in the tones the character already has and with the head in its place."""
    tones = {p[:3] for row in rows for f in row for p in f.getdata() if p[3]} | {(255, 255, 255)}
    outline = min(tones, key=sum)
    poses = [[put(native(name, b, WORK_STEP)) for b in row] for row in c.cells(name, 4, 2)]
    ref = rows[0][1]
    if poses[0][0].getbbox()[1] < ref.getbbox()[1]:  # ground under the boots: the head goes that much higher
        ref = shift(ref, 0, poses[0][0].getbbox()[1] - ref.getbbox()[1])
    poses = [[align(ref, f) for f in row] for row in poses]
    out = []
    for row in poses:
        frames = []
        for f in row:
            near = {p[:3]: min(tones, key=lambda z: far(p, z)) for p in f.getdata() if p[3]}
            f.putdata([(outline if p[0] > 90 and p[2] > 80 and p[1] < 40 else near[p[:3]]) + (255,) if p[3] else T for p in f.getdata()])
            frames.append(f)
        out.append(frames)
    return out


# --- layers moved by whole pixels ---

def poly(points):
    m = Image.new('L', (CW, CH))
    ImageDraw.Draw(m).polygon(points, fill=255)
    return m


def over(base, src, box):
    out = base.copy()
    out.paste(src.crop(box), box[:2])
    return out


def only(base, f, mask):
    out = base.copy()
    out.paste(f, (0, 0), mask)
    return out


def ground(f):
    out = Image.new('RGBA', f.size)
    out.paste(f, (0, CH - f.getbbox()[3]))
    return out


def shift(f, dx, dy):
    out = Image.new('RGBA', f.size)
    out.paste(f, (dx, dy))
    return out


def lift(f, mask, n):
    """The masked tool and hands n rows up; what they uncover continues the pixel right below them."""
    out = f.copy()
    p, m, q = f.load(), mask.load(), out.load()
    for x in range(CW):
        ys = [y for y in range(CH) if m[x, y]]
        for y in ys:
            q[x, y] = T
        for y in range(ys[-1] - n + 1, ys[-1] + 1) if ys else ():
            q[x, y] = p[x, ys[-1] + 1] if ys[-1] + 1 < CH else T
    for y in range(n, CH):
        for x in range(CW):
            if m[x, y] and p[x, y][3]:
                q[x, y - n] = p[x, y]
    return out


# --- walk ---

def dip(body, step, cut):
    """The body goes one row down over the top of the legs."""
    out = step.copy()
    out.paste(T, (0, 0, CW, cut + 1))
    out.paste(body.crop((0, 0, CW, cut)), (0, 1))
    return out


def boot_up(body, left, cut, n=2):
    """One boot of the standing pose n rows up behind the hem, so its tones never change; the arm against it one row up."""
    out = body.copy()
    x0, x1 = (0, 21) if left else (21, CW)
    out.paste(T, (x0, cut, x1, CH))
    out.paste(body.crop((x0, cut + n, x1, CH)), (x0, cut))
    x0, x1 = (29, 34) if left else (8, 13)
    arm = out.crop((x0, 32, x1, 43))
    out.paste(T, (x0, 42, x1, 43))
    out.paste(arm, (x0, 31))
    return out


def facing(f, cut):
    a, b = boot_up(f, True, cut), boot_up(f, False, cut)
    return [dip(a, a, cut), f, dip(b, b, cut), f]


HANG = poly([(14, 30), (20, 30), (20, 36), (18, 39), (18, 42), (12, 42), (12, 33)])
AHEAD = poly([(20, 31), (24, 34), (31, 33), (31, 42), (23, 42), (20, 39)])


def side(role, s):
    """One torso (its back from the fourth pose, its chest from the second) and the arm ahead, hanging and behind."""
    cut, chest = ROLES[role]['side'], ROLES[role]['chest']
    step, hang, ahead = s[0], s[1], s[3]
    hang = shift(hang, 0, ahead.getbbox()[1] - hang.getbbox()[1])
    body = over(ahead, hang, (chest, NECK + 1, CW, cut))
    front, back, middle = only(body, ahead, AHEAD), only(body, hang, HANG), body.copy()
    p, m = hang.load(), HANG.load()
    for y in range(CH):
        for x in range(CW):
            if m[x, y] and p[x, y][3]:
                middle.putpixel((x + (2 if y < 33 else 3 if y < 36 else 4), y), p[x, y])
    if role == 'gravedigger':
        middle = over(middle, body, (19, 39, 23, 44))  # the lantern hangs in front of the hand
    if role == 'gravedigger-woman':
        middle = over(middle, body, (17, 41, 23, 46))

    def with_legs(f):
        d = f.getbbox()[3] - step.getbbox()[3]
        out = f.copy()
        out.paste(T, (0, cut, CW, CH))
        out.paste(step.crop((0, cut - d, CW, CH - d)), (0, cut))
        return dip(f, out, cut)
    return [with_legs(front), middle, with_legs(back), middle]


# --- faces ---

def dark(q):
    return q[3] and sum(q[:3]) < 190


def find_eye(p, cols):
    """Column and first row of the longest dark run with skin on its left."""
    best = (1,)
    for x in cols:
        y = 20
        while y < 28:
            n = 0
            while y + n < 28 and dark(p[x, y + n]):
                n += 1
            if best[0] < n <= 5 and p[x - 1, y + 1][0] > 200 and (cols[0] >= 24 or p[x + 1, y + 1][0] > 200):
                best = n, x, y
            y += n + 1
    return best[1:]


def face(f, cols, moustache=False):
    """Every eye three rows of one tone; the merchant's moustache with its tips up, which the cut loses."""
    out, p = f.copy(), f.load()
    found = [find_eye(p, k) for k in cols]
    if not all(found):
        raise ValueError(f'eyes not found in columns {cols}')
    top = min(y for _, y in found)
    tone = min((p[q] for q in found), key=lambda q: sum(q[:3]))
    skin = p[found[0][0] - 2, top + 1]
    for x, _ in found:
        for y in range(top, top + 3):
            out.putpixel((x, y), tone)
        for q in ((x, top + 3), (x - 1, top + 2), (x - 1, top + 3)):
            if (p[q][2] > p[q][0] - 45 or dark(p[q])) and not (len(found) == 1 and moustache):
                out.putpixel(q, skin)
    if moustache and len(found) == 2:
        left, right = found[0][0], found[1][0]
        out.paste(skin, (left - 1, top + 3, right + 2, top + 6))
        for x in (left, right, *range(left + 2, right - 1)):
            out.putpixel((x, top + 4), tone)
        for x in range(left + 1, right):
            out.putpixel((x, top + 5), tone)
    return out


# --- work: a still base and one layer that moves ---

ARM = ((0, 24, 11, 39), (11, 29, 21, 39))  # her right arm, beside the hair
SHOVEL = poly([(10, 32), (15, 32), (17, 34), (26, 37), (32, 37), (35, 40), (35, 44), (28, 44), (26, 41), (20, 41), (13, 38), (10, 37)])
DIG = poly([(12, 35), (17, 33), (23, 37), (23, 31), (28, 31), (29, 43), (32, 46), (32, 49), (23, 49), (21, 44), (14, 39)])
HOE = [(5, 30), (8, 30), (10, 33), (16, 33), (18, 35), (25, 38), (26, 35), (32, 35), (32, 38), (30, 40), (35, 42), (35, 46), (33, 48), (29, 48),
       (29, 44), (23, 42), (16, 37), (11, 37), (5, 33)]


def boxes(*areas):
    m = Image.new('L', (CW, CH))
    for x0, y0, x1, y1 in areas:
        m.paste(255, (x0, y0, x1, y1))
    return m


def baker_woman(w, front):
    """She sprinkles flour: one arm over a still body, dough and table (second row of her work sheet)."""
    low, held, thrown, _ = w[1]
    base = over(held, front, (11, 0, CW, NECK))
    frames = [only(base, low, boxes(*ARM)), base, only(base, thrown, boxes(*ARM, (5, 39, 15, 43))), base]
    return [outlined_table(f, base) for f in frames]


WOOD = (226, 172, 116, 255)


def outlined_table(f, base):
    """Dark line around the table and a lighter top: on the dirt of the road its brown gets lost."""
    out, p, q = f.copy(), base.load(), f.load()
    tone = collections.Counter(v for v in base.getdata() if v[3] and sum(v[:3]) < 200 and v[0] > v[1] + 20).most_common(1)[0][0]
    for y in range(39, base.getbbox()[3]):
        for x in range(1, CW - 1):
            if q[x, y][3]:
                r, g, b, _ = q[x, y]
                if 40 <= y <= 42 and 190 < r < 225 and 120 < g < 155 and b < 115:
                    out.putpixel((x, y), WOOD)
            elif (y < 47 or x < 13 or x > 29) and any(j < CH and p[i, j][3] and sum(p[i, j][:3]) > 190 and j > 39 for i, j in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))):
                out.putpixel((x, y), tone)
    return out


def merchant(w, front):
    base = over(w[1], front, (6, 0, 36, 25))
    low = over(over(base, w[0], (0, 22, 10, 38)), w[0], (10, 27, 17, 38))
    high = over(over(base, w[2], (0, 12, 10, 35)), w[2], (10, 27, 17, 35))
    high = over(high, shift(w[2], 0, 1), (6, 35, 17, 38))
    base = ground(base)
    return [over(ground(f), base, (0, 0, CW, 20)) for f in (low, base, high, base)]


def gravedigger(w, front):
    base = over(w[2], front, (0, 0, CW, NECK - 1))
    empty = base.copy()
    empty.paste(T, (28, 36, CW, 45))
    return [only(empty, w[1], DIG), base, lift(base, SHOVEL, 2), base]


def farmer(w, front):
    """One body without the hoe, and over it the hoe with both hands, by whole pixels; the blow only adds the earth."""
    rest, hit = (ground(over(over(f, front, (10, 0, 33, 27)), w[1], (0, 48, CW, CH))) for f in w[1:3])
    body, mask = ground(front).load(), poly(HOE).load()
    p, bare, tool = rest.load(), rest.copy(), Image.new('RGBA', (CW, CH))
    for y in range(CH):
        for x in range(CW):
            if mask[x, y]:
                bare.putpixel((x, y), body[x, y] if 15 <= x <= 27 else p[14, 39] if x == 14 else T)
                skin = p[x, y][0] > 200 and p[x, y][2] > 100
                if x <= 15 or x >= 28 or abs(y - 31 - .46 * (x - 6)) <= 1.7 or skin:
                    tool.putpixel((x, y), p[x, y])
    for y in range(40, 44):  # the leg behind the hoe is the other one mirrored
        for x in range(20, 28):
            bare.putpixel((x, y), p[14, 39] if x < 22 and y > 41 else p[max(15, 41 - x) if x < 27 else 14, y])
    for y in range(48, CH):  # green left by the grass tone in the earth
        for x in range(1, CW):
            r, g, b, seen = bare.getpixel((x, y))
            if seen and g >= r:
                bare.putpixel((x, y), bare.getpixel((x - 1, y)))
    out = []
    for n in (0, 2, 3, 0):
        f = bare.copy()
        f.alpha_composite(shift(tool, 0, -n))
        out.append(f)
    out[3].paste(hit.crop((35, 36, CW, 48)), (35, 36))
    return out


def baker(w, front):
    """He lifts, presses and turns the dough over a still table."""
    base = over(w[1], front, (0, 0, CW, NECK))
    arms = poly([(12, 30), (31, 30), (31, 38), (28, 41), (14, 41)])
    out = []
    for f in (outlined_table(only(base, w[i], arms), base) for i in (3, 1, 2, 1)):
        for y in (40, 41, 42):
            for x in range(12, 35):
                r, g, b, seen = f.getpixel((x, y))
                shade = min(far((r, g, b), z) for z in ((163, 98, 64), (138, 84, 56))) < 900
                if seen and (shade or y == 42 or x > 28 and r > 150 and g > 90):
                    f.putpixel((x, y), WOOD)
        out.append(f)
    return out


def merchant_woman(w, front, stall):
    """She rings a bell at the stall of the man: her own sheet hides the boots behind a solid crate."""
    legs = ground(front)
    base = over(w[1], front, (10, 0, CW, 29))
    base.paste(T, (0, 43, CW, CH))
    base.alpha_composite(legs.crop((0, 43, CW, CH)), (0, 43))
    for box in ((0, 43, 14, CH), (28, 43, CW, CH), (0, 43, CW, 46)):
        base.alpha_composite(stall.crop(box), box[:2])
    base.paste(T, (0, 0, 10, 38))
    return [only(base, w[i], boxes((0, 15, 10, 38), (10, 29, 15, 38))) for i in (0, 3, 1, 3)]


# Row: first and last column of the broom and both hands in the second work pose.
BROOM = {25: (8, 9), 26: (8, 9), 27: (8, 10), 28: (9, 13), 29: (10, 13), 30: (11, 14), 31: (11, 14), 32: (12, 16), 33: (14, 16), 34: (15, 17),
         35: (16, 18), 36: (19, 20), 37: (19, 21), 38: (18, 22), 39: (19, 22), 40: (21, 23), 41: (22, 25), 42: (22, 25), 43: (22, 28), 44: (24, 29),
         45: (24, 29), 46: (24, 27), 47: (24, 26)}


def gravedigger_woman(w, front):
    """The broom and both hands sweep two pixels each way; the first pose, with the broom on the other side, is what they uncover."""
    mask = boxes(*((x0, y, x1 + 1, y + 1) for y, (x0, x1) in BROOM.items()))
    base = over(w[1], front, (0, 0, CW, 25))
    bare, tool = only(base, w[0], mask), only(Image.new('RGBA', (CW, CH)), base, mask)
    coat = base.getpixel((22, 42)) if base.getpixel((22, 42))[2] > 80 else base.getpixel((21, 41))
    for y in range(35, 40):
        for x in range(18, 23):
            r, g, b, _ = bare.getpixel((x, y))
            if mask.getpixel((x, y)) and (r > 150 or r > b and y not in (36, 37)):
                bare.putpixel((x, y), coat)
    out = []
    for dx in (-2, 0, 2, 0):
        layer = Image.new('RGBA', (CW, CH))
        layer.paste(tool, (dx, 0))
        out.append(Image.alpha_composite(bare, layer))
    out[2].paste(w[2].crop((31, 36, 37, 43)), (31, 36))
    return out


SEEDS = ((4, 39), (8, 40), (5, 41), (6, 42), (9, 43), (4, 45), (6, 46), (8, 47))  # as in the sheet; the cut loses most of them


def farmer_woman(w, front):
    """She takes seed from the basket, draws the arm back and throws it."""
    base = over(w[1], front, (10, 0, CW, NECK))
    out = [only(base, w[i], boxes((0, 29, 15, 42), *more)) for i, more in enumerate(([(15, 34, 22, 42)], [], [], [(15, 34, 18, 42)]))]
    for q in SEEDS:
        out[2].putpixel(q, (240, 196, 96, 255))
    for f in out:
        f.paste(T, (37, 45, CW, CH))
    return out


WORK_SHEET = {'baker-woman': 'baker-work-woman'}  # only the work redrawn: 4x2 figures, one animation per row
WORK = {'baker-woman': baker_woman, 'merchant': merchant, 'gravedigger': gravedigger, 'farmer': farmer, 'baker': baker, 'merchant-woman': merchant_woman,
        'gravedigger-woman': gravedigger_woman, 'farmer-woman': farmer_woman}


def tidy(role, rows):
    """Pixels the cut gets wrong in these sheets."""
    edge = min((p for p in rows[0][1].getdata() if p[3]), key=lambda p: sum(p[:3]))
    skin = rows[0][1].getpixel((21, 23))
    for f in (f for row in rows for f in row):
        for y in range(CH):
            for x in range(CW):
                r, g, b, seen = f.getpixel((x, y))
                if seen and r > 90 and b > 70 and g < 50:  # magenta
                    f.putpixel((x, y), edge)
                elif role == 'merchant-woman' and seen and y > 35 and min(r, g, b) > 150 and r - b < 45:  # apron string
                    f.putpixel((x, y), (245, 222, 179, 255))
                elif role == 'gravedigger-woman' and seen and 19 < y < 27 and r > 235 and g > 225 and b < 215:  # beside the eye
                    f.putpixel((x, y), skin)
    if role == 'gravedigger-woman':
        rows[0][1] = rows[0][3]  # the soles of the second pose are cut in half
    if role == 'farmer-woman':
        rows[2][1] = over(rows[2][1], rows[4][0], (0, 0, CW, 25))  # the only hat with its whole outline
    return rows


def raised_arm(read, reach):
    """Like board(), with the arm joined to the shoulder and without the hands of the reading pose."""
    read, reach = ground(read), ground(reach)
    reach = only(read, reach, boxes((0, 23, 14, 43), (28, 23, CW, 43), (31, 10, CW, 23)))
    return [read, read, reach, reach]


def board(read, reach, top):
    m = Image.new('L', (CW, CH))
    for box in ((0, top, 13, 43), (28, top, CW, 43), (32, 10, CW, 28)):
        ImageDraw.Draw(m).rectangle(box, fill=255)
    read = ground(read)
    reach = only(read, ground(reach), m)
    return [read, read, reach, reach]


def person(role, stall=None):
    """Every strip of a trade; `stall` is a work frame of the merchant, whose table the woman shares."""
    before, c.PALETTE = c.PALETTE, 200  # these sheets keep their tones until one_palette()
    try:
        rows = load(role)
        work = load_work(WORK_SHEET[role], rows) if role in WORK_SHEET else None
    finally:
        c.PALETTE = before
    k = ROLES[role]
    f, s, b, w, pin = rows if 'hands' in k else tidy(role, rows)
    args = (stall,) if role == 'merchant-woman' else ()
    out = {'down': facing(ground(f[1]), k['front']), 'right': side(role, s), 'up': facing(ground(b[1]), k['back']),
           'work': WORK[role](work or w, f[1], *args), 'pin': board(*pin[:2], k['hands']) if 'hands' in k else raised_arm(*pin[:2])}
    out = {name: [ground(x) for x in frames] for name, frames in out.items()}
    for name, cols in (('down', (range(15, 20), range(22, 27))), ('work', (range(15, 20), range(22, 27))), ('right', (range(24, 30),))):
        out[name] = [face(x, cols, role == 'merchant') for x in out[name]]
    return out


def everyone():
    """Name of each sheet and its strips, under the names of ACTION_CELLS and with the walk to the left."""
    done = {}
    for name in sorted(ROLES, key=lambda n: n == 'merchant-woman'):  # she needs the stall of the merchant
        role = name.removesuffix('-woman')
        done[name] = person(name, done['merchant']['work'][1] if name == 'merchant-woman' else None)
        yield name, role, {**{k: v for k, v in done[name].items() if k != 'work'}, c.ACTION[role]: done[name]['work'],
                           'left': [ImageOps.mirror(f) for f in done[name]['right']]}
