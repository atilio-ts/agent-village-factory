"""The village map composed from the generated sheets in source/village/, and the client layout built on it.

Places are written in village pixels: (0, 0) is the top left corner of VIEW, the part the client frames, and the forest
goes on MARGIN pixels past it on every side. The images are cut at DENSITY stored pixels per village pixel, taking one
source pixel for each stored one, so nothing is ever averaged.
"""
import os
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps, ImageStat

ART = os.path.dirname(os.path.abspath(__file__))
SRC = ART + '/source/village/'

DENSITY = 1.416  # NATIVE_ZOOM in village16.ts: at that zoom one stored pixel is one screen pixel
MARGIN = 200
W, H = 1360, 688
CX, NY, SY = 680, 290, 642  # axis of the castle, the plaza and the gate; middle of the north and the south street
WX, EX = 302, 1070  # middle of the west and the east road
NORTH_LANE, SOUTH_LANE = 296, 654  # where villagers walk: the far side of the street from the buildings
BAKERY_LANE, MARKET_LANE, GRAVE_LANE = 476, 451, 554  # the same past the bakery and the farm, the stall and the graves
PLAZA_LANE = 584  # behind those standing in the plaza
NB, SB = NY - 18, SY - 18  # ground line of the north and the south row

F = 310 / 144 / DENSITY  # source pixels per stored pixel on the sheets of houses and props
F_BIG = 4.0 * 112 / 144 / DENSITY  # the same on props-a, drawn larger
F_SMALL = F * 1.65  # things a villager could carry, next to a villager
FRONT = ('tavern', 'tower', 'lab', 'library', 'arch')  # villagers walk behind these: they leave the map as images of their own


def px(v):
    """Village pixels to stored pixels."""
    return round(v * DENSITY)


# ---------------------------------------------------------------- cutting


def is_bg(p):
    r, g, b = p[:3]
    # pure magenta, darker magenta shadows and pink glows all count as background
    return r > 90 and b > 90 and abs(r - b) < 80 and g < min(r, b) * 0.62


def drop_specks(img, keep=6):
    """Removes opaque islands smaller than keep pixels (stray marks from neighbouring cells)."""
    data = img.load()
    w, h = img.size
    seen = set()
    for y in range(h):
        for x in range(w):
            if (x, y) in seen or not data[x, y][3]:
                continue
            comp, stack = [], [(x, y)]
            seen.add((x, y))
            while stack:
                cx, cy = stack.pop()
                comp.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in seen and data[nx, ny][3]:
                        seen.add((nx, ny))
                        stack.append((nx, ny))
            if len(comp) < keep:
                for q in comp:
                    data[q] = (0, 0, 0, 0)
    return img


ANYWHERE = (0, 9999, 0)


def key(im, violet_from=None, earth=None):
    """Drops the background and takes its tint out of the outline, which stays whole.

    From the fraction violet_from of the height down the drawing has violet of its own, so only pure magenta goes there.
    earth is (left, right, fraction of the height) of bare ground whose tint has to turn brown.
    """
    im = ImageOps.expand(im.convert('RGB'), 2, (255, 0, 255))
    w, h = im.size
    src = im.load()
    marks = Image.new('L', im.size)
    m = marks.load()
    for y in range(h):
        for x in range(w):
            if is_bg(src[x, y]):
                m[x, y] = 100
    ImageDraw.floodfill(marks, (0, 0), 255)
    clear = marks.point(lambda v: 255 if v == 255 else 0)
    c = clear.load()

    def has_violet(y):
        return violet_from is not None and y >= h * violet_from

    for y in range(h):
        for x in range(w):
            r, g, b = src[x, y]
            if m[x, y] == 100 and (not has_violet(y) or (g < 36 and min(r, b) > 215)):
                c[x, y] = 255
    rim = clear.filter(ImageFilter.MaxFilter(7)).load()
    out = Image.new('RGBA', im.size)
    o = out.load()
    for y in range(h):
        for x in range(w):
            if c[x, y]:
                continue
            r, g, b = src[x, y]
            tint = min(r, b) - g / 0.72
            if tint > 0 and (rim[x, y] or not has_violet(y)):
                r, b = int(r - tint), int(b - tint)
            if earth and earth[0] < x < earth[1] and y > h * earth[2] and r > max(70, g * 1.12) and b > g * 0.72:
                r, b = min(r, int(g * 1.4)), int(g * 0.7)
            o[x, y] = (r, g, b, 255)
    return out.crop(out.getbbox())


def sample(im, f):
    """One source pixel out of every f, untouched."""
    w, h = round(im.width / f), round(im.height / f)
    out = Image.new('RGBA', (w, h))
    s, o = im.load(), out.load()
    for y in range(h):
        for x in range(w):
            o[x, y] = s[min(im.width - 1, int((x + .5) * f)), min(im.height - 1, int((y + .5) * f))]
    return drop_specks(out, 5)


_sheets = {}


def cut(path, cols, rows, i, f=F, **kw):
    if path not in _sheets:
        _sheets[path] = Image.open(path).convert('RGB')
    s = _sheets[path]
    w, h = s.size
    box = (i % cols * w // cols, i // cols * h // rows, (i % cols + 1) * w // cols, (i // cols + 1) * h // rows)
    return sample(key(s.crop(box), **kw), f)


def houses_a(i, **kw):
    return cut(SRC + 'buildings-a.jpeg', 3, 2, i, **kw)


def houses_b(i, f=F, **kw):
    return cut(SRC + 'buildings-b.jpeg', 3, 2, i, f, **kw)


def props(i, f=F, **kw):
    return cut(SRC + 'props-b.png', 5, 4, i, f, **kw)


def objects(i, f=F_SMALL):
    return cut(SRC + 'objects.jpeg', 5, 4, i, f)


def statues(i, f):
    return cut(SRC + 'statues.jpeg', 5, 4, i, f)


SHADOW = (12, 30, 24, 70)


def shaded(im, wide=.42):
    """The sprite on a flat shadow that sticks out px(3) below its base."""
    out = Image.new('RGBA', (im.width, im.height + px(3)))
    rx, y = int(im.width * wide), im.height - px(2)
    ImageDraw.Draw(out).ellipse((im.width // 2 - rx, y - px(3), im.width // 2 + rx, y + px(4)), fill=SHADOW)
    out.alpha_composite(im)
    out.info['drop'] = px(3)
    return out


def cut_lake(width):
    """The lake `width` village pixels wide, its bank toned to the grass of the village and without the tinted fringe."""
    lake = cut(SRC + 'lake.jpeg', 1, 1, 0, 1228 / width / DENSITY)
    d = lake.load()
    w, h = lake.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = d[x, y]
            if a and g >= r * .98 and g > b * 1.15 + 12:
                d[x, y] = (int(r * .62), min(255, int(g * 1.06)), int(b * .95), a)

    def is_open(x, y):
        return not (0 <= x < w and 0 <= y < h) or not d[x, y][3]

    def is_fringe(x, y):
        r, g, b, a = d[x, y]
        return a and r > g * 1.05 and b > g * .72 and max(r, g, b) > 70

    for _ in range(5):
        fringe = [(x, y) for y in range(h) for x in range(w) if is_fringe(x, y)
                  and (is_open(x - 1, y) or is_open(x + 1, y) or is_open(x, y - 1) or is_open(x, y + 1))]
        for q in fringe:
            d[q] = (0, 0, 0, 0)
    return drop_specks(lake, 12)


# ---------------------------------------------------------------- pieces made of copies


def strip(im, total, lap, trim=0):
    """Copies side by side: each one drops its first lap pixels, and with trim the inner ends lose their outline."""
    out = Image.new('RGBA', (total, im.height))
    out.paste(im.crop((0, 0, im.width - trim, im.height)), (0, 0))
    body = im.crop((lap, 0, im.width - trim, im.height))
    x = im.width - trim
    while x < total:
        out.paste(body, (x, 0))
        x += body.width
    if trim:
        end = im.crop((im.width // 2, 0, im.width, im.height))
        out.paste(end, (total - end.width, 0))
    return out


def pen(corner, width, height=None):
    """Back and side rails of a pen, or its front rail alone without a height; the width snaps to whole panels."""
    rail_h, post = round(corner.height * .46), round(corner.width * .17)
    panel = corner.width - post
    w = post + panel * round((px(width) - post) / panel)
    out = Image.new('RGBA', (w, px(height) if height else rail_h))
    rail = corner.crop((post, 0, corner.width, rail_h))
    for x in range(post, w - post, rail.width):
        out.alpha_composite(rail.crop((0, 0, min(rail.width, w - x), rail_h)), (x, 0))
    if not height:
        out.alpha_composite(rail.crop((rail.width - post, 0, rail.width, rail_h)), (0, 0))
        return out
    side = corner.crop((0, 0, post, corner.height))
    last = out.height - side.height
    for y in [*range(0, max(1, last), corner.height - rail_h), last]:
        out.alpha_composite(side, (0, max(0, y)))
        out.alpha_composite(ImageOps.mirror(side), (w - post, max(0, y)))
    return out


# ---------------------------------------------------------------- ground


def seamless(t, o=36):
    """Wraps the tile left to right along the path where both sides differ least, so no stone is cut or blended."""
    n, h = t.width - o, t.height
    a, b = t.crop((0, 0, o, h)).load(), t.crop((n, 0, n + o, h)).load()
    diff = [[sum(abs(i - j) for i, j in zip(a[x, y], b[x, y])) for x in range(o)] for y in range(h)]
    cost = [diff[0][:]]
    for y in range(1, h):
        cost.append([diff[y][x] + min(cost[-1][max(0, x - 1):x + 2]) for x in range(o)])
    x = min(range(o), key=lambda q: cost[-1][q])
    out = t.crop((0, 0, n, h))
    d = out.load()
    for y in range(h - 1, -1, -1):
        for q in range(x):
            d[q, y] = b[q, y]
        if y:
            x = min(range(max(0, x - 1), min(o, x + 2)), key=lambda q: cost[y - 1][q])
    return out


def texture(i):
    """Cell i of the 3x3 texture grid, its border trimmed, as a tile that repeats both ways."""
    x, y = [52, 376, 700][i % 3] + 12, [52, 376, 700][i // 3] + 12
    side = round(248 / F)
    t = Image.open(SRC + 'textures.jpeg').convert('RGB').crop((x, y, x + 248, y + 248)).resize((side, side), Image.NEAREST)
    return seamless(seamless(t).transpose(Image.TRANSPOSE)).transpose(Image.TRANSPOSE)


GRASS_TONE = (56, 160, 67)
YARDS = [(6, 146), (170, 310), (898, 1038)]  # behind the workshop, the forge and the post office
GATE_X = 1221  # the cemetery gate
TRAINING_LANE = 414  # in front of the scarecrows
DIRT = [(4, NY - 18, W - 16, NY + 18), (20, SY - 18, W - 20, SY + 18), (CX - 18, NY, CX + 18, H + MARGIN),
        (EX - 18, NY, EX + 18, SY), (WX - 18, NY, WX + 18, SY),
        (24, BAKERY_LANE - 24, 560, BAKERY_LANE + 8), (820, MARKET_LANE - 27, EX, MARKET_LANE + 5),
        (412, 220, 440, NY), (GATE_X - 16, 585, GATE_X + 16, SY),
        (EX, TRAINING_LANE - 12, 1127, TRAINING_LANE + 12)]
PLAZA = (CX - 165, NY + 32, CX + 165, SY - 30)
TRAINING = (1115, 332, 1327, 430)


def paint_ground():
    size = (px(W + 2 * MARGIN), px(H + 2 * MARGIN))
    rnd = random.Random(5)
    grass, dirt, stone, sand = [texture(i) for i in (0, 3, 4, 7)]
    mean = ImageStat.Stat(grass).mean
    grass = grass.point([min(255, int(q * GRASS_TONE[b] / mean[b])) for b in range(3) for q in range(256)])

    def tiled(t):
        out = Image.new('RGB', size)
        for y in range(0, size[1], t.height):
            for x in range(0, size[0], t.width):
                out.paste(t, (x, y))
        return out

    def wavered(mask, amp, step=9):
        """Moves the edge of a mask to and fro, so nothing ends in a ruler line."""
        n = Image.new('L', (size[0] // step + 2, size[1] // step + 2))
        n.putdata([rnd.randrange(256) for _ in range(n.width * n.height)])
        n = n.resize((n.width * step, n.height * step), Image.BICUBIC).crop((0, 0) + size)
        soft = mask.filter(ImageFilter.GaussianBlur(4))
        return ImageChops.add(soft, n.point(lambda q: (q - 128) * amp // 64 + 128), 1, -128).point(lambda q: 255 if q >= 128 else 0)

    ground = tiled(grass)

    def lay(t, rects, radius, rim, amp):
        mask = Image.new('L', size)
        d = ImageDraw.Draw(mask)
        for r in rects:
            d.rounded_rectangle([px(q + MARGIN) for q in r], radius=px(radius), fill=255)
        mask = wavered(mask, amp)
        inner = mask.filter(ImageFilter.MinFilter(3))
        fill = tiled(t)
        ground.paste(fill, (0, 0), mask)
        ground.paste(rim, (0, 0), ImageChops.subtract(mask, inner))
        ground.paste(fill.point(lambda q: int(q * .86)), (0, 0), ImageChops.subtract(inner, mask.filter(ImageFilter.MinFilter(9))))

    lay(dirt, DIRT, 14, (70, 48, 38), 26)
    lay(stone, [PLAZA], 70, (74, 80, 92), 14)
    lay(sand, [TRAINING], 12, (120, 92, 64), 26)
    lay(sand, [(a + 4, 82, b - 4, 172) for a, b in YARDS], 8, (120, 92, 64), 12)
    return ground.convert('RGBA')


# ---------------------------------------------------------------- what stands on it

HUT_X = 462
# front line of the north forest: every tree stands behind it and one row follows it, so it reads as one mass
FOREST_EDGE = [(-MARGIN, 58), (326, 58), (346, 112), (400, 118), (524, 106), (580, 106), (610, 118), (815, 118), (832, 136),
               (850, 120), (880, 58), (1056, 58), (1084, 108), (1236, 108), (1256, 160), (W + MARGIN, 166)]


def forest_edge(x):
    for (a, ya), (b, yb) in zip(FOREST_EDGE, FOREST_EDGE[1:]):
        if a <= x <= b:
            return ya + (yb - ya) * (x - a) / (b - a)
    return FOREST_EDGE[-1][1]


def plant_forest(put):
    rng = random.Random(3)
    kinds = [shaded(cut(SRC + 'nature.png', 5, 4, i), .3) for i in (0, 1, 3, 4)]  # light, dark, pine and sapling
    tall = kinds[:3]
    last = None

    def tree(x, y, among):
        nonlocal last
        last = rng.choice([t for t in among if t is not last])
        put(last, x, y)

    # whole trees stand beside the fishing hut, whose walls would cut the trunk of any other
    tree(413, 92, kinds[:1])
    tree(394, 117, kinds[1:2])
    tree(523, 106, kinds[2:3])
    for x in range(-MARGIN, W + MARGIN, 25):
        x += rng.randrange(-4, 5)
        if abs(x - HUT_X) > 86:
            tree(x, forest_edge(x) - rng.randrange(0, 7), tall)
    for k in range(1, 18):
        for x in range(-MARGIN + (k % 2) * 13, W + MARGIN, 27):
            x += rng.randrange(-6, 7)
            if not 22 < abs(x - HUT_X) < 59:
                tree(x, forest_edge(x) - k * 19 - rng.randrange(0, 6), kinds)
    for gy in range(-MARGIN, H + MARGIN + 60, 20):
        for gx in range(-MARGIN, W + MARGIN, 26):
            x, y = gx + rng.randrange(-7, 8), gy + rng.randrange(-6, 7)
            south = y > H + 46 and abs(x - CX) >= 112
            if y > forest_edge(x) + 16 and (south or x < -14 or x > W + 24):
                tree(x, y, tall)


def place_all():
    """Every sprite as (depth, image, x of its middle, y of its base, id), in village pixels."""
    sprites = []
    mirror = ImageOps.mirror

    def put(im, x, base, depth=None, name=None):
        sprites.append((base if depth is None else depth, im, x, base, name))

    # north row, with a fenced yard behind each workshop
    put(houses_a(1), 76, NB)
    put(houses_a(0, earth=(150, 238, .7)), 240, NB)
    put(cut(SRC + 'bakery.jpeg', 1, 1, 0, 890 / 162 / DENSITY), 415, 450)
    put(houses_b(4, F * 1.2), 74, 450)
    put(cut(SRC + 'castle.jpeg', 1, 1, 0, 3.1 / DENSITY), CX, NB + 6)
    put(houses_a(4), 968, NB)
    put(houses_a(5), 1160, NB)
    put(houses_b(0), 100, SB, name='tavern')
    put(houses_b(1, violet_from=0), 236, SB, name='tower')
    put(houses_a(2, violet_from=0), 415, SB, name='lab')
    put(houses_a(3), 956, SB, name='library')
    put(houses_b(2), 926, 424)
    put(cut(SRC + 'props-a.jpeg', 3, 2, 1, F_BIG * 1.1), 356, NB)

    # plaza and gate
    bench, lamp, bed = props(4), props(3), props(2, violet_from=0)
    put(cut(SRC + 'props-a.jpeg', 3, 2, 2, F_BIG), CX, 486)
    put(bench, CX - 90, 390)
    put(bench, CX + 90, 390)
    put(bed, CX - 90, 552)
    put(bed, CX + 90, 552)
    put(props(5, violet_from=.7), CX, 694, name='arch')
    put(mirror(lamp), CX - 181, SB)
    put(lamp, CX + 181, SB)
    lion = statues(2, F * 1.25)
    put(shaded(mirror(lion)), CX - 168, NB)
    put(shaded(lion), CX + 168, NB)

    # barracks and training ground
    put(shaded(objects(5, F * 1.45)), 1268, NB)
    put(shaded(objects(6, F * 1.6)), 1314, NB)
    rail, post = objects(19, F), px(8.5)
    put(strip(rail, rail.width + 2 * (rail.width - post), post), 1221, 338)
    put(statues(16, F * 1.6), 1221, 337, 339)
    banner = statues(15, F * 1.6)
    put(banner, 1144, 352)
    put(banner, 1298, 352)

    # cemetery
    x0, y0, x1, y1 = 1098, 440, 1344, 612
    wall, gate = props(10, earth=ANYWHERE), props(6, earth=ANYWHERE)
    wall_h = round(wall.height / DENSITY)
    put(strip(wall, px(x1 - x0), 4, 4), (x0 + x1) / 2, y0 + wall_h)
    side = wall.crop((0, 0, px(12), wall.height))
    for y in range(y0 + 14, y1 - wall_h + 4, wall_h - 10):
        put(side, x0 + 6, y + wall_h)
        put(mirror(side), x1 - 6, y + wall_h)
    run, wall_w = (x1 - x0 - gate.width / DENSITY) / 2 + 4, wall.width / DENSITY
    front = [wall, wall] if run > wall_w else [wall.crop((4, 0, px(run) + 4, wall.height))]
    for k, piece in enumerate(front):
        x = x0 + piece.width / DENSITY / 2 + k * (run - wall_w)
        put(piece, x, y1)
        put(mirror(piece), x0 + x1 - x, y1)
    put(gate, GATE_X, y1 + 2)
    put(props(7, earth=ANYWHERE), 1160, 516)
    put(objects(17, F), 1140, 577)
    put(objects(16, F * 1.5), 1176, 553)
    put(shaded(statues(0, F * 1.5)), GATE_X, 548)
    put(props(8, earth=ANYWHERE), x1 - 57, 553)

    # yards
    corner = cut(SRC + 'props-a.jpeg', 3, 2, 4, 3.1)
    for a, b in YARDS:
        put(pen(corner, b - a, 92), (a + b) / 2, 158, 60)
    anvil = cut(ART + '/source/characters/objects.jpeg', 4, 3, 8, 4.5)
    logs = cut(SRC + 'vegetation.jpeg', 5, 4, 14, F_SMALL)
    for im, x, base in ((objects(10), 43, 101), (logs, 114, 102), (objects(7), 65, 136), (anvil, 238, 124),
                        (objects(8), 281, 125), (objects(0), 934, 116), (objects(4), 1000, 120)):
        put(shaded(im), x, base)
    put(objects(9), 236, 93)

    # farm
    put(pen(corner, 100, 94), 231, 406, 326)
    put(props(14, F * .86, earth=ANYWHERE), 231, 395, 336)
    put(pen(corner, 100), 231, 406)
    for im, x, base in ((props(16, F * 1.5, earth=ANYWHERE), 156, 396), (props(11, F * 1.4), 180, 446),
                        (props(15, F * 1.6), 264, 448), (objects(1), 226, 437)):
        put(shaded(im), x, base)

    # lake, with the fishing hut cut on the pixel grid of its sheet
    put(cut_lake(218), 427, 238)
    put(cut(SRC + 'fishing-hut.jpeg', 1, 1, 0, 3.6), HUT_X, 134)

    plant_forest(put)
    return sorted(sprites, key=lambda s: s[0])


FOOTPRINT = 30  # village pixels at the base of a FRONT building that stop a walker; the rest is roof to pass behind


def compose():
    village = paint_ground()
    solid = Image.new('L', village.size)
    front = {}
    for depth, im, x, base, name in place_all():
        left, top = px(x + MARGIN) - im.width // 2, px(base + MARGIN) - im.height + im.info.get('drop', 0)
        if left <= -im.width or top <= -im.height:
            continue
        opaque = im.getchannel('A').point(lambda v: 255 if v == 255 else 0)
        if name:
            front[name] = {'image': im, 'left': left, 'top': top, 'depth': base}
            opaque.paste(0, (0, 0, im.width, max(0, im.height - px(FOOTPRINT))))
        solid.paste(255, (left, top), opaque)
        if left < 0 or top < 0:
            im = im.crop((max(0, -left), max(0, -top), im.width, im.height))
            left, top = max(0, left), max(0, top)
        if not name:
            village.alpha_composite(im, (left, top))
    if sorted(front) != sorted(FRONT):
        raise SystemExit(f'front buildings {sorted(front)} do not match {sorted(FRONT)}')
    return {'village': village.convert('RGB'), 'front': front, 'solid': solid}


# ---------------------------------------------------------------- client layout


def row(x, y, step, n=3):
    """n spots centred on x, the nearest to it first."""
    return sorted(((round(x + (k - (n - 1) / 2) * step), y) for k in range(n)), key=lambda p: (abs(p[0] - x), p[0]))


KING = (CX, 272)  # at the foot of the castle stairs, clear of the street
SPAWN_Y = 712  # on the entrance road, below the arch
ANVIL = (16, -13, 34)  # half width, top from the feet and depth of the anvil centred in front of a smith
NORTH_ROW, SOUTH_ROW, NORTH_DOOR, SOUTH_DOOR = 280, 636, 276, 628  # feet of those at work and of those going in


# where those who find no free spot go in, at the wall of their building; the smiths stand closer to leave room for their anvils
DOORS = {'forge': (264, NORTH_DOOR), 'castle': (CX, 284), 'workshop': (100, NORTH_DOOR), 'board': (378, NORTH_DOOR),
         'post': (988, NORTH_DOOR), 'barracks': (1180, NORTH_DOOR), 'lab': (439, SOUTH_DOOR), 'tower': (256, SOUTH_DOOR),
         'library': (980, SOUTH_DOOR), 'bakery': (374, 455), 'stall': (902, 428), 'farm': (74, 455), 'cemetery': (1296, 562),
         'plaza': (CX, PLAZA_LANE), 'tavern': (100, SOUTH_DOOR)}
LANES = {'bakery': BAKERY_LANE, 'farm': BAKERY_LANE, 'stall': MARKET_LANE}
SPOTS = {'forge': row(240, 276, 48), 'castle': [(CX - 40, 284), (CX + 40, 284), (CX - 72, 284)],
         'workshop': row(76, NORTH_ROW, 48), 'board': row(360, NORTH_ROW, 36), 'post': row(968, NORTH_ROW, 40),
         'barracks': row(1160, NORTH_ROW, 40), 'lab': row(415, SOUTH_ROW, 48), 'tower': row(236, SOUTH_ROW, 40),
         'library': row(956, SOUTH_ROW, 48), 'bakery': row(398, 462, 48), 'stall': row(926, 436, 48),
         'farm': row(145, 462, 45), 'cemetery': [(1268, 574), (1200, 556), (1318, 574)], 'plaza': row(CX, 596, 30, 6)}
SCARECROWS = [(1166, 394), (1276, 394)]
KNIGHTS = [(sx + dx, sy) for sx, sy in SCARECROWS for dx in (-34, 34)]
RING = (544, 816, 345)  # west and east sides and top of the walk round the plaza, clear of its props


def layout(r):
    """The client layout in world pixels: waypoints (0 is the gate) on orthogonal streets, doors, spots, king, spawn."""
    solid = r['solid']

    def feet_free(x, y):
        return solid.crop([px(q + MARGIN) for q in (x - 7, y - 3, x + 7, y + 1)]).getextrema()[1] == 0

    def walkable(a, b):
        if a[0] == b[0] == GATE_X and all(GRAVE_LANE <= y <= SOUTH_LANE for y in (a[1], b[1])):  # the open gate is drawn narrower than a pair of feet
            return True
        n = max(1, (abs(b[0] - a[0]) + abs(b[1] - a[1])) // 2)
        return all(feet_free(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1))

    x0, x1, top = RING
    low = PLAZA_LANE
    grave_x, grave_y = DOORS['cemetery']
    turn = grave_x - 14  # clear of the gate pillar
    ends = [x for x, _ in SPOTS['workshop'] + SPOTS['barracks']]
    P = {'gate': (CX, SPAWN_Y), 'north_w': (min(ends), NORTH_LANE), 'north_e': (max(ends), NORTH_LANE), 'south_x': (CX, SOUTH_LANE), 'plaza_s': (CX, low), 'plaza_n': (CX, top),
         'plaza_nw': (x0, top), 'plaza_w': (x0, BAKERY_LANE), 'plaza_sw': (x0, low),
         'plaza_ne': (x1, top), 'plaza_e': (x1, MARKET_LANE), 'plaza_se': (x1, low),
         'west_n': (WX, NORTH_LANE), 'west_b': (WX, BAKERY_LANE), 'west_s': (WX, SOUTH_LANE),
         'east_n': (EX, NORTH_LANE), 'east_m': (EX, MARKET_LANE), 'east_t': (EX, TRAINING_LANE), 'east_s': (EX, SOUTH_LANE),
         'grave_s': (GATE_X, SOUTH_LANE), 'grave_n': (GATE_X, GRAVE_LANE), 'grave_e': (turn, GRAVE_LANE), 'grave_door': (turn, grave_y)}
    P.update({bid: at for bid, at in DOORS.items() if bid != 'plaza'})
    street = {bid: (x, LANES.get(bid, NORTH_LANE if y < NORTH_LANE else SOUTH_LANE)) for bid, (x, y) in DOORS.items() if bid not in ('plaza', 'cemetery')}
    P.update({f'{bid}_street': at for bid, at in street.items()})
    P.update({f'training_{i}': (x, TRAINING_LANE) for i, (x, _) in enumerate(KNIGHTS)})

    lines = [('h', NORTH_LANE, 0, W), ('h', SOUTH_LANE, 0, W), ('h', BAKERY_LANE, 0, x0), ('h', MARKET_LANE, x1, EX), ('h', TRAINING_LANE, EX, W),
             ('h', top, x0, x1), ('h', low, x0, x1), ('v', x0, top, low), ('v', x1, top, low),
             ('v', WX, NORTH_LANE, SOUTH_LANE), ('v', EX, NORTH_LANE, SOUTH_LANE), ('v', CX, NORTH_LANE, top), ('v', CX, low, SPAWN_Y),
             ('v', GATE_X, GRAVE_LANE, SOUTH_LANE), ('h', GRAVE_LANE, GATE_X, turn), ('v', turn, GRAVE_LANE, grave_y), ('h', grave_y, turn, grave_x),
             *(('v', x, DOORS[bid][1], y) for bid, (x, y) in street.items())]
    edges = set()
    for kind, c, lo, hi in lines:
        along, across = (0, 1) if kind == 'h' else (1, 0)
        on = sorted((p[along], n) for n, p in P.items() if p[across] == c and lo <= p[along] <= hi)
        edges |= {(a, b) for (_, a), (_, b) in zip(on, on[1:])}

    names = list(P)
    if names[0] != 'gate':
        raise SystemExit('waypoint 0 must be the gate')
    bad = [f'edge {a}-{b}' for a, b in sorted(edges) if not walkable(P[a], P[b])]
    seen, stack = {'gate'}, ['gate']
    while stack:
        n = stack.pop()
        for e in edges:
            if n in e:
                m = e[1] if e[0] == n else e[0]
                if m not in seen:
                    seen.add(m)
                    stack.append(m)
    bad += [f'{n} is cut off' for n in names if n not in seen]
    # the client leaves the road beside a spot and steps straight to it
    for bid, spots in [*SPOTS.items(), ('training', KNIGHTS)]:
        for p in spots:
            beside = [tuple(max(min(P[a][k], P[b][k]), min(max(P[a][k], P[b][k]), p[k])) for k in (0, 1)) for a, b in edges]
            nearest = min(beside, key=lambda q: abs(q[0] - p[0]) + abs(q[1] - p[1]))
            if not walkable(nearest, p):
                bad.append(f'{bid} spot {p} from {nearest}')
    for x, y in SPOTS['forge']:
        box = (x - ANVIL[0], y + ANVIL[1], x + ANVIL[0], y + ANVIL[1] + ANVIL[2])
        if any(box[0] - 8 < ox < box[2] + 8 and box[1] < oy < box[3] for ss in SPOTS.values() for ox, oy in ss if (ox, oy) != (x, y)):
            bad.append(f'the anvil of forge spot {x},{y} is on another spot')
    if bad:
        raise SystemExit('layout check failed:\n  ' + '\n  '.join(bad))

    def pt(p):
        return {'x': p[0] + MARGIN, 'y': p[1] + MARGIN}

    spots = {**SPOTS, 'barracks': KNIGHTS + SPOTS['barracks']}
    buildings = {bid: {'door': pt(DOORS[bid]), 'slots': [pt(p) for p in ss]} for bid, ss in spots.items()}
    buildings['tavern'] = {'door': pt(DOORS['tavern']), 'slots': []}
    per = len(KNIGHTS) // len(SCARECROWS)
    return {
        'width': W + 2 * MARGIN, 'height': H + 2 * MARGIN, 'density': DENSITY,
        'view': {'x': MARGIN, 'y': MARGIN, 'width': W, 'height': H},
        'spawn': pt(P['gate']),
        'king': pt(KING),
        'front': [{'id': n, 'left': f['left'], 'top': f['top'], 'depth': f['depth'] + MARGIN} for n, f in r['front'].items()],
        'scarecrows': [dict(pt(c), spots=[pt(k) for k in KNIGHTS[i * per:(i + 1) * per]]) for i, c in enumerate(SCARECROWS)],
        'buildings': buildings,
        'waypoints': [dict(pt(P[n]), id=n) for n in names],
        'edges': sorted([names.index(a), names.index(b)] for a, b in edges),
    }
