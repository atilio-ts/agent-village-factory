"""The village map composed from the generated sheets in source/village/, and the client layout built on it."""
import os
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter

SRC = os.path.dirname(os.path.abspath(__file__)) + '/source/village/'


def is_bg(p):
    r, g, b = p[:3]
    # pure magenta, darker magenta shadows and pink glows all count as background
    return r > 90 and b > 90 and abs(r - b) < 80 and g < min(r, b) * 0.62


def bbox(im, box):
    px = im.load()
    xs, ys = [], []
    for y in range(box[1], box[3], 2):
        for x in range(box[0], box[2], 2):
            if not is_bg(px[x, y]):
                xs.append(x)
                ys.append(y)
    return (max(box[0], min(xs) - 2), max(box[1], min(ys) - 2), min(box[2], max(xs) + 3), min(box[3], max(ys) + 3))


def drop_specks(img, keep=6):
    """Removes opaque islands smaller than keep pixels (stray marks from neighbouring cells)."""
    px = img.load()
    w, h = img.size
    seen = set()
    for y in range(h):
        for x in range(w):
            if (x, y) in seen or not px[x, y][3]:
                continue
            comp, stack = [], [(x, y)]
            seen.add((x, y))
            while stack:
                cx, cy = stack.pop()
                comp.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in seen and px[nx, ny][3]:
                        seen.add((nx, ny))
                        stack.append((nx, ny))
            if len(comp) < keep:
                for q in comp:
                    px[q] = (0, 0, 0, 0)
    return img


_sheets = {}


def sheet(name):
    if name not in _sheets:
        _sheets[name] = Image.open(SRC + name).convert('RGB')
    return _sheets[name]


SHADOW_MAX = 120  # alpha of the darkest magenta shadow kept as a soft black shadow


def shadow_alpha(p):
    v = (p[0] + p[2]) // 2
    return max(0, min(SHADOW_MAX, (232 - v) * SHADOW_MAX // 120))


def near(c, f, shadow=False):
    w, h = round(c.width / f), round(c.height / f)
    src = c.load()
    o = Image.new('RGBA', (w, h))
    op = o.load()
    for y in range(h):
        for x in range(w):
            p = src[min(c.width - 1, int((x + .5) * f)), min(c.height - 1, int((y + .5) * f))]
            if not is_bg(p):
                op[x, y] = p + (255,)
            elif shadow and shadow_alpha(p):
                op[x, y] = (12, 8, 24, shadow_alpha(p))
    o = drop_specks(defringe(o), 4)
    return o


def defringe(o):
    """Drops edge pixels that are still dark magenta shadow, the fringe is_bg misses on JPEG sheets."""
    px = o.load()
    w, h = o.size
    drop = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a and g < 0.45 * min(r, b) and any(
                    not (0 <= x + dx < w and 0 <= y + dy < h) or not px[x + dx, y + dy][3]
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                drop.append((x, y))
    for q in drop:
        px[q] = (0, 0, 0, 0)
    return o


def cell(name, cols, rows, i):
    s = sheet(name)
    W, H = s.size
    box = (i % cols * W // cols, i // cols * H // rows, (i % cols + 1) * W // cols, (i // cols + 1) * H // rows)
    return s.crop(bbox(s, box))


def cut1(name, cols, rows, i, f, shadow=False):
    return near(cell(name, cols, rows, i), f, shadow)


def texture(i, f, inset=12):
    """Cell i of the 3x3 texture grid, its border trimmed, sampled at f."""
    s = sheet('textures.jpeg')
    x0, y0 = [52, 376, 700][i % 3], [52, 376, 700][i // 3]
    c = s.crop((x0 + inset, y0 + inset, x0 + 272 - inset, y0 + 272 - inset))
    w, h = round(c.width / f), round(c.height / f)
    src = c.load()
    o = Image.new('RGB', (w, h))
    op = o.load()
    for y in range(h):
        for x in range(w):
            op[x, y] = src[min(c.width - 1, int((x + .5) * f)), min(c.height - 1, int((y + .5) * f))]
    return o


W, H = 1536, 864
CLASSES = {
    'grass': (52, 185, 61), 'road': (148, 115, 79), 'plaza': (139, 152, 163), 'water': (23, 97, 162),
    'sand': (202, 158, 96), 'soil': (104, 87, 50),
}
ORDER = list(CLASSES)  # index + 1 is the class value in the label image; 0 is "other" (trees, props)
MAX_DIST = 45 ** 2
TOP_BAND = 22  # hidden under the TopBar, always forest
# ground-map y at 864 px -> map y: blocks stretched so 144 px houses fit, the forest above the north street squeezed
Y_KNOTS = [(0, 0), (156, 70), (362, 270), (402, 310), (514, 475), (546, 507), (683, 707), (715, 739), (864, 864)]


def ymap(y):
    for (a0, b0), (a1, b1) in zip(Y_KNOTS, Y_KNOTS[1:]):
        if y <= a1:
            return round(b0 + (y - a0) * (b1 - b0) / (a1 - a0))
    return y


def yunmap(y):
    for (a0, b0), (a1, b1) in zip(Y_KNOTS, Y_KNOTS[1:]):
        if y <= b1:
            return min(H - 1, int(a0 + (y - b0) * (a1 - a0) / (b1 - b0)))
    return y


def rect(x0, y0, x1, y1):
    return (x0, ymap(y0), x1, ymap(y1))




def source():
    src = Image.open(SRC + 'ground-map.jpeg').convert('RGB').resize((W, H), Image.NEAREST)
    out = Image.new('RGB', (W, H))
    for y in range(H):
        out.paste(src.crop((0, yunmap(y), W, yunmap(y) + 1)), (0, y))
    return out


def labels():
    src = source()
    lab = Image.new('L', (W, H))
    sp, lp = src.load(), lab.load()
    cols = [(k + 1, c) for k, c in enumerate(CLASSES.values())]
    for y in range(H):
        for x in range(W):
            r, g, b = sp[x, y]
            best, bd = 0, MAX_DIST
            for v, (cr, cg, cb) in cols:
                dd = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2
                if dd < bd:
                    best, bd = v, dd
            lp[x, y] = best
    return lab.filter(ImageFilter.ModeFilter(7))


def mask(lab, name):
    v = ORDER.index(name) + 1
    return lab.point(lambda p: 255 if p == v else 0)


def close(m, k):
    return m.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.MinFilter(k))


def open_(m, k):
    return m.filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k))


def components(m, min_area):
    """Keeps the 4-connected blobs of m with at least min_area pixels, scanned on a 2 px grid."""
    small = m.resize((W // 2, H // 2), Image.NEAREST)
    px = small.load()
    w, h = small.size
    keep = Image.new('L', (w, h))
    kp = keep.load()
    seen = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            if seen[y * w + x] or not px[x, y]:
                continue
            comp, stack = [], [(x, y)]
            seen[y * w + x] = 1
            while stack:
                cx, cy = stack.pop()
                comp.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx] and px[nx, ny]:
                        seen[ny * w + nx] = 1
                        stack.append((nx, ny))
            if len(comp) * 4 >= min_area:
                for q in comp:
                    kp[q] = 255
    return keep.resize((W, H), Image.NEAREST)


def ground():
    lab = labels()
    m = {k: mask(lab, k) for k in ORDER}
    # benches, well, statue, pier and fences leave holes; closing fills them back
    m['plaza'] = components(close(m['plaza'], 21), 30000).filter(ImageFilter.ModeFilter(25))
    m['sand'] = components(open_(close(m['sand'], 9), 5), 600)
    m['water'] = water()
    other = lab.point(lambda p: 255 if p == 0 else 0)
    forest = components(open_(close(other, 21), 9), 20000)
    # grass gaps between canopies are holes: anything not linked to the big village clearing joins the forest
    clearing = components(ImageChops.invert(forest), 40000)
    forest = ImageChops.invert(clearing)
    forest.paste(255, (0, 0, W, TOP_BAND))
    for k in ('plaza', 'water', 'sand'):
        forest = ImageChops.subtract(forest, m[k].filter(ImageFilter.MaxFilter(9)))
    m['forest'] = forest
    return m


def water():
    src = source()
    r, g, b = src.split()
    blue = ImageChops.multiply(b.point(lambda v: 255 if v > 110 else 0),
                               ImageChops.subtract(b, r).point(lambda v: 255 if v > 50 else 0))
    pond = components(close(blue, 25), 2000)
    return close(pond, 31)


def compose(K=2):
    """Draws the village at K times the 1536x864 layout; returns the image and what the layout needs."""
    HOUSE_W = 144
    F = 310 / HOUSE_W
    F_CASTLE = 3.1  # 292x254: the top clears the TopBar strip with the gate on the north street
    F_PROPS2 = 4.0 * 112 / HOUSE_W
    GRASS_TARGET = (56, 160, 67)  # the darker ring around the pond in the Gemini map
    DIM = 1.0
    rng = random.Random(14)
    prng = random.Random(15)  # ground painting has its own stream, so the layout does not depend on K


    def twin(lo, hi):
        """lo drives the layout in screen pixels, hi is what gets drawn at K times the size."""
        lo.hi = hi
        return lo


    def cut(name, cols, rows, i, f, shadow=False):
        return twin(cut1(name, cols, rows, i, f, shadow), cut1(name, cols, rows, i, f / K, shadow))


    def flip(img):
        return twin(img.transpose(Image.FLIP_LEFT_RIGHT), img.hi.transpose(Image.FLIP_LEFT_RIGHT))


    def crop(img, box):
        """box in lo pixels; the hi copy is cut at the same fractions."""
        fx, fy = img.hi.width / img.width, img.hi.height / img.height
        return twin(img.crop(box), img.hi.crop(tuple(round(v * (fx if i % 2 == 0 else fy)) for i, v in enumerate(box))))

    A, B, C = 'buildings-a.jpeg', 'buildings-b.jpeg', 'houses.jpeg'
    PR, P2, NA = 'props-b.png', 'props-a.jpeg', 'nature.png'

    forge, workshop, lab, library, post, barracks = (cut(A, 3, 2, i, F, True) for i in range(6))
    tavern, tower, stall, sawmill, barn = (cut(B, 3, 2, i, F, True) for i in range(5))
    houses = [cut(C, 3, 2, i, F, True) for i in range(6)]
    castle = cut('castle.jpeg', 1, 1, 0, F_CASTLE, True)
    oven, board, fountain, farm_gate, fence_corner, steps = (cut(P2, 3, 2, i, F_PROPS2, True) for i in range(6))
    (well, statue, flowerbed, lamp, bench, arch, iron_gate, graves, crypt, fence, wall, cart, logs, barrels, crops,
     doghouse, hay, signpost, bushes, bridge) = (cut(PR, 5, 4, i, F, True) for i in range(20))
    (tree_a, tree_b, oak, pine, sapling, cluster, apple, stump, log, bush, bush_s, bush_f, rocks, boulder, tall_grass,
     flowers_w, flowers_r, mushrooms, cattail, lilies) = (cut(NA, 5, 4, i, F, i > 5) for i in range(20))


    def with_shadow(tree, k=1):
        """A flat oval shadow under the trunk; the sheet's own tree shadows come out blocky when cut."""
        if k == 1:
            return twin(with_shadow(tree, 0), with_shadow(tree.hi, K))
        k = max(k, 1)
        img = Image.new('RGBA', (tree.width, tree.height + 3 * k))
        d = ImageDraw.Draw(img)
        rx = max(6 * k, tree.width * 3 // 10)
        d.ellipse((tree.width // 2 - rx, tree.height - 6 * k, tree.width // 2 + rx, tree.height + 2 * k), fill=(12, 8, 24, 80))
        img.alpha_composite(tree, (0, 0))
        return img


    VG = 'vegetation.jpeg'
    (bed, hedge, hedge_corner, rose, pots, bush3, fern, stump_f, wildflowers, clover, dirt, stones, reeds, fence_grass,
     woodpile, barrels3, wheelbarrow, beehives, laundry, bench_pot) = (
        cut(VG, 5, 4, i, F, i not in (8, 9, 10)) for i in range(20))
    tree_a, tree_b, oak, pine, sapling, cluster, apple = map(with_shadow, (tree_a, tree_b, oak, pine, sapling, cluster, apple))


    def dim(img, k):
        mean = [sum(c) / len(c) for c in zip(*img.get_flattened_data())]
        f = [1 + k * (t / m - 1) for t, m in zip(GRASS_TARGET, mean)]
        return img.point([min(255, int(v * f[b])) for b in range(3) for v in range(256)])


    decals = []  # flat ground patches (img, x, y), painted with the ground under every sprite


    def darker(img, f):
        return img.point(lambda v: int(v * f))


    def erode(m, k):
        return m.filter(ImageFilter.MinFilter(k))


    def dilate(m, k):
        return m.filter(ImageFilter.MaxFilter(k))


    def smooth(m, r):
        """Rounds the corners of a mask: blur and threshold at half."""
        return m.filter(ImageFilter.GaussianBlur(r)).point(lambda v: 255 if v >= 128 else 0)


    # ---------------------------------------------------------------- roads (centre lines, width)
    STREET, PATH = 36, 26
    NY, SY, EX, WX, CX, BY = 290, 723, 1295, 333, 768, 491  # north and south streets, east and west roads, axis, branch
    ROADS = [
        ([(0, NY), (EX, NY)], STREET),
        ([(EX, NY), (EX, SY)], STREET),
        ([(70, SY), (1450, SY)], STREET),
        ([(WX, NY), (WX, SY)], STREET),
        ([(WX, BY), (650, BY)], STREET),
        ([(CX, NY), (CX, 410)], STREET),
        ([(CX, 500), (CX, H)], STREET),
        ([(1079, 515), (1079, SY)], PATH),                 # from the pier to the south street
        ([(EX, 516), (1450, 516)], PATH),                  # to the cemetery gate
    ]


    def chaikin(pts, rounds=4):
        for _ in range(rounds):
            out = [pts[0]]
            for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                out += [(x0 * .75 + x1 * .25, y0 * .75 + y1 * .25), (x0 * .25 + x1 * .75, y0 * .25 + y1 * .75)]
            pts = out + [pts[-1]]
        return pts


    def road_mask():
        """Roads drawn at 4x along smoothed centre lines, then reduced, with rounded inner corners at the junctions."""
        k = 4
        m = Image.new('L', (W * k, H * k))
        d = ImageDraw.Draw(m)
        for pts, w in ROADS:
            line = [(x * k, y * k) for x, y in (chaikin(pts) if len(pts) > 2 else pts)]
            d.line(line, fill=255, width=w * k, joint='curve')
            for x, y in (line[0], line[-1]):
                d.ellipse((x - w * k // 2, y - w * k // 2, x + w * k // 2, y + w * k // 2), fill=255)
        m = m.resize((W, H), Image.BOX).point(lambda v: 255 if v >= 128 else 0)
        return ImageChops.lighter(m, smooth(erode(dilate(m, 9), 9), 3))


    # ---------------------------------------------------------------- sprites and lots
    sprites = []  # (base, img, x, y)
    lots = []
    buildings = []  # (img, x, y) of every labelled building, to keep cobble and sand off them


    def put(img, cx, base, label=None):
        x, y = round(cx - img.width / 2), base - img.height
        sprites.append((base, img, x, y))
        if label:
            buildings.append((img, x, y))
            lots.append({'id': label, 'x': x, 'y': y, 'w': img.width, 'h': img.height})
        return x, y


    def area(label, r):
        lots.append({'id': label, 'x': r[0], 'y': r[1], 'w': r[2] - r[0], 'h': r[3] - r[1]})


    RAIL = crop(fence, (0, round(22 * fence.height / 38), round(58 * fence.width / 65), fence.height))
    POST = crop(fence_corner, (0, 0, round(8 * fence_corner.width / 42), fence_corner.height))


    def row(piece, x0, x1, yb, step, gap=None):
        """One continuous strip of piece from x0 to x1 standing on yb, with an optional gap (x, x) left empty."""
        def build(pc, k):
            strip = Image.new('RGBA', ((x1 - x0) * k, pc.height))
            for x in range(0, strip.width, step * k):
                strip.alpha_composite(pc.crop((0, 0, min(pc.width, strip.width - x), pc.height)), (x, 0))
            if gap:
                strip.paste((0, 0, 0, 0), ((gap[0] - x0) * k, 0, (gap[1] - x0) * k, strip.height))
            return strip
        sprites.append((yb, twin(build(piece, 1), build(piece.hi, K)), x0, yb - piece.height))


    def fenced(r, gate_x=None, open_left=None, bottom_gap=None):
        """Rails along the top and bottom of r, uprights down both sides, the farm gate in the top row at gate_x."""
        gap = None if gate_x is None else (gate_x - farm_gate.width // 2 + 3, gate_x + farm_gate.width // 2 - 3)
        row(RAIL, r[0], r[2] + 2, r[1] + RAIL.height, RAIL.width, gap)
        row(RAIL, r[0], r[2] + 2, r[3], RAIL.width, bottom_gap)
        for y in range(r[1] + 8, r[3] - 20, 38):
            piece = crop(POST, (0, 0, POST.width, min(POST.height, r[3] - 14 - y)))
            for x in (r[0] - 4, r[2] - 4):
                if x == r[0] - 4 and open_left and y + piece.height > open_left[0] and y < open_left[1]:
                    continue
                sprites.append((y + piece.height, piece, x, y))
        if gate_x is not None:
            put(farm_gate, gate_x, r[1] + RAIL.height + 2)


    road_mask_early = road_mask()
    NB, BB, SB = NY - 18, BY - 18, SY - 18  # ground line of the north row, the branch block and the south row

    # north row: forge with its oven, lab, notice board by the castle, post office and barracks
    put(workshop, 115, NB, 'workshop')
    put(board, 252, NB + 2, 'board')
    put(oven, 356, NB - 2, 'oven')
    put(forge, 492, NB, 'forge')
    put(castle, CX, NB + 6, 'castle')
    put(post, 1036, NB, 'post')
    put(barracks, 1196, NB, 'barracks')

    # west: the farm fills the block between the north street and the forest
    FARM = (44, 322, 300, 548)
    for cy in (400, 478):
        put(crops, 112, cy)
        put(crops, 218, cy)
    put(hay, 104, 536)
    put(doghouse, 262, 530)
    put(cart, 186, 540)
    fenced(FARM, 210)
    area('farm', FARM)

    # branch block: workshop facing the branch road, an apple tree and a bench
    put(lab, 446, BB, 'lab')
    put(apple, 556, 440)
    put(houses[3], 170, SB, 'house (farm)')

    # south-west block: a house and the tavern facing the south street
    put(houses[1], 428, SB, 'house')
    put(tavern, 592, SB, 'tavern')

    # fountain in the middle with a free ring around it; benches and lamps in the top corners, flowerbeds below
    PLAZA_GROW, PLAZA_UP = 1.12, 28  # the Gemini plaza, larger and higher so it clears the tavern roof
    _ground = ground()


    def plaza_mask():
        """The Gemini plaza grown and lifted, its outline smoothed."""
        p = ImageChops.invert(components(ImageChops.invert(_ground['plaza']), 50000))
        pb = p.getbbox()
        g = p.crop(pb).resize((round((pb[2] - pb[0]) * PLAZA_GROW), round((pb[3] - pb[1]) * PLAZA_GROW)), Image.NEAREST)
        p = Image.new('L', (W, H))
        p.paste(g, (round((pb[0] + pb[2] - g.width) / 2), round((pb[1] + pb[3] - g.height) / 2) - PLAZA_UP))
        p = smooth(p, 9)
        keep_off = Image.new('L', (W, H))
        for img, x, y in buildings:
            keep_off.paste(255, (x, y), img.getchannel('A').point(lambda v: 255 if v > 200 else 0))
        return smooth(ImageChops.subtract(p, smooth(dilate(keep_off, 31), 8)), 7)


    plaza_props = [(fountain, CX, 480), (bench, 690, 404), (bench, 846, 404),
                   (lamp, 652, 444), (flip(lamp), 878, 444),
                   (flowerbed, 702, 512), (flowerbed, 834, 512)]
    inner = erode(plaza_mask(), 21)
    for img, cx, base in plaza_props:
        foot = inner.crop((cx - img.width // 2, base - 4, cx + img.width // 2, base))
        top = erode(plaza_mask(), 9).crop((cx - img.width // 2 + 4, base - img.height + 6, cx + img.width // 2 - 4, base - img.height + 8))
        if foot.getextrema()[0] == 0 or (img is bench and top.getextrema()[0] == 0):
            edge_row = inner.crop((0, base - 2, W, base - 1)).getbbox()
            raise SystemExit(f'plaza prop at {cx},{base} is closer than 10 px to the edge (inner row {edge_row})')
        put(img, cx, base)

    # east block: pond with the pier and its path, stall, tower and the pond house on the south street
    put(bridge, 1079, 532)
    put(cattail, 996, 392)
    put(lilies, 1136, 456)
    put(rocks, 1222, 476)
    put(bush_f, 950, 360)
    put(stall, 872, SB + 2, 'stall')
    put(tower, 1012, SB, 'tower')
    put(library, 1186, SB, 'library')

    # east edge: training ground, cemetery and barn beyond the east road
    # dirt yard entered by its bottom-left corner: two scarecrows 110 apart, knights on both sides and in front
    TRAIN = (1288, 140, 1524, 266)
    YARD = (TRAIN[0] + 8, TRAIN[1] + RAIL.height + 2, TRAIN[2] - 8, TRAIN[3] - RAIL.height + 2)
    fenced(TRAIN, bottom_gap=(TRAIN[0], TRAIN[0] + 46))
    area('training', TRAIN)
    TX = (YARD[0] + YARD[2]) // 2
    SCARECROWS = [(TX - 55, 214), (TX + 55, 214)]
    KNIGHTS = [p for sx, sy in SCARECROWS for p in ((sx - 34, sy), (sx + 34, sy), (sx, sy + 26))]

    CEM = (1345, 348, 1515, 500)
    step = wall.width - 4
    row(wall, CEM[0], CEM[2], CEM[1] + wall.height, step)
    side = crop(wall, (0, 0, 12, wall.height))
    for y in range(CEM[1] + 12, CEM[3] - wall.height, side.height - 10):
        sprites.append((y + side.height, side, CEM[0], y))
        sprites.append((y + side.height, flip(side), CEM[2] - 12, y))
    gx = 1430
    row(wall, CEM[0], CEM[2], CEM[3], step, (gx - iron_gate.width // 2 + 6, gx + iron_gate.width // 2 - 6))
    put(iron_gate, gx, CEM[3] + 2)
    put(graves, 1395, 420)
    put(crypt, 1470, 432)
    put(graves, 1400, 462)
    area('cemetery', CEM)
    put(barn, 1420, SB, 'barn')

    silhouettes = Image.new('L', (W, H))
    for b, bx, by in buildings:
        silhouettes.paste(255, (bx, by), b.getchannel('A').point(lambda v: 255 if v > 200 else 0))

    # entrance arch over the south road and scattered scenery, spread evenly
    put(arch, CX, 846, 'arch')
    put(signpost, 828, 836)
    for cx, base, img in ((1120, 334, flowers_w), (990, 330, mushrooms),
                          (1236, 384, boulder)):
        box = (cx - img.width // 2, base - img.height, cx + img.width // 2, base)
        if road_mask_early.crop((box[0], base - 10, box[2], base + 2)).getbbox():
            raise SystemExit(f'scenery at {cx},{base} stands on a road')
        if silhouettes.crop(box).getbbox():
            raise SystemExit(f'scenery at {cx},{base} overlaps a building')
        put(img, cx, base)

    # ---------------------------------------------------------------- ground
    m = _ground
    roads = road_mask()
    bb = m['water'].getbbox()
    pond = m['water'].crop(bb)
    pond = pond.resize((round(pond.width * 1.3), round(pond.height * 1.3)), Image.NEAREST)
    water_big = Image.new('L', (W, H))
    water_big.paste(pond, (round((bb[0] + bb[2] - pond.width) / 2), round((bb[1] + bb[3] - pond.height) / 2) + 16))

    # the forest hugs every building and prop: their silhouettes, grown and rounded, are the only clearings
    taken = Image.new('L', (W, H))
    for base, img, x, y in sprites:
        taken.paste(255, (x, y), img.getchannel('A').point(lambda v: 255 if v > 200 else 0))
    for r in (FARM, TRAIN, CEM):
        taken.paste(255, r)
    taken = smooth(dilate(taken, 15), 6)
    forest = m['forest'].copy()
    forest.paste(255, (0, 0, W, NB - 40))  # the yards behind the north row are forest up to the roofs
    forest = ImageChops.subtract(forest, dilate(roads, 21))
    forest = ImageChops.subtract(forest, dilate(water_big, 15))
    border = Image.new('L', (W, H))
    border.paste(255, (0, 0, W, 22))
    border.paste(255, (0, 0, 40, H))
    border.paste(255, (W - 40, 0, W, H))
    forest = ImageChops.lighter(forest, ImageChops.subtract(border, dilate(roads, 21)))
    forest = ImageChops.subtract(forest, taken)
    forest = smooth(components(forest, 8000), 4)

    # cobble and sand stop short of every building
    lot_mask = Image.new('L', (W, H))
    for img, x, y in buildings:
        lot_mask.paste(255, (x, y), img.getchannel('A').point(lambda v: 255 if v > 200 else 0))
    lot_mask = smooth(dilate(lot_mask, 17), 8)
    lot_mask.paste(255, FARM)
    sand_mask = ImageChops.subtract(m['sand'], lot_mask)
    yard = Image.new('L', (W, H))
    yard.paste(255, YARD)
    sand_mask.paste(0, (TRAIN[0] - 12, TRAIN[1] - 12, TRAIN[2] + 12, TRAIN[3] + 12))
    sand_mask = ImageChops.lighter(sand_mask, smooth(yard, 4))
    plaza = plaza_mask()

    # undergrowth never on roads, the plaza, sand, water, a building, another plant or the strip in front of a door
    taken_px = Image.new('L', (W, H))
    for base, img, x, y in sprites:
        taken_px.paste(255, (x, y), img.getchannel('A'))
    taken_px = dilate(taken_px, 13)
    busy = taken_px.copy()
    for img, x, y in buildings:
        busy.paste(255, (x - 10, y + img.height - 10, x + img.width + 10, y + img.height + 40))
    for r in (FARM, TRAIN, CEM):
        busy.paste(255, (r[0] - 8, r[1] - 8, r[2] + 8, r[3] + 8))
    for mk, k in ((roads, 13), (plaza, 13), (m['sand'], 9), (water_big, 21)):
        busy = ImageChops.lighter(busy, dilate(mk, k))
    open_grass = ImageChops.subtract(ImageChops.invert(busy), dilate(forest, 13))
    edge = ImageChops.subtract(ImageChops.subtract(dilate(forest, 21), dilate(forest, 3)), busy)
    no_go = ImageChops.lighter(dilate(roads, 9), dilate(plaza, 9))
    shore = ImageChops.subtract(ImageChops.subtract(dilate(water_big, 17), dilate(water_big, 7)),
                                ImageChops.lighter(no_go, taken_px))
    ring = Image.new('L', (W, H))
    for r in (FARM, TRAIN):
        ring.paste(255, (r[0] - 20, r[1] - 20, r[2] + 20, r[3] + 22))
        ring.paste(0, (r[0] - 13, r[1] - 13, r[2] + 13, r[3] + 15))
    ring = ImageChops.subtract(ring, ImageChops.lighter(no_go, dilate(forest, 5)))
    occupied = Image.new('L', (W, H))
    solid = Image.new('L', (W, H))  # every sprite placed so far, undilated: a plant may tuck beside one, never over it
    for base, img, x, y in sprites:
        solid.paste(255, (x, y), img.getchannel('A'))
    hard = ImageChops.lighter(no_go, ImageChops.lighter(solid, dilate(water_big, 5)))

    # ---------------------------------------------------------------- spots (screen px)
    # door x and the street line in front of it; trades work 40 px apart, the rest 30
    WAYS = {'forge': (492, NY, 40), 'castle': (CX, NY, 30), 'workshop': (115, NY, 40), 'board': (252, NY, 30),
            'post': (1035, NY, 30), 'barracks': (1195, NY, 40), 'lab': (445, BY, 40), 'tower': (1010, SY, 40),
            'library': (1182, SY, 40), 'plaza': (CX, 540, 30)}
    KING = (CX, 284)  # the king stands at the foot of the castle stairs
    ANVIL = (12, -10, 18)  # half width, top from the feet and depth of the anvil centred in front of a smith
    walk = ImageChops.subtract(ImageChops.invert(solid), dilate(water_big, 5))
    spots, anvils = {}, []


    def feet_free(x, y):
        return walk.crop((x - 8, y - 3, x + 8, y + 1)).getextrema()[0] == 255


    def clash(x, y, s, bid):
        for ob, ss in spots.items():
            os_ = WAYS[ob][2]
            for ox, oy in ss:
                if abs(oy - y) < 20 and abs(ox - x) < (s if ob == bid else max(s, os_)) - 1:
                    return f'{ob} spot {ox},{oy}'
        if abs(KING[0] - x) < max(s, 30) and abs(KING[1] - y) < 20:
            return 'the king'
        for ax0, ay0, ax1, ay1 in anvils:
            if ax0 - 8 < x < ax1 + 8 and ay0 - 2 < y < ay1 + 3:
                return 'an anvil'
        return None


    for bid, (wx, wy, s) in WAYS.items():
        cands = []
        for k, dy in enumerate((-10, 10, 30, -30)):
            for j in range(-4, 5):
                x, y = round(wx + (j + (0.5 if k % 2 == 0 else 0)) * s), wy + dy
                if abs(x - wx) + abs(dy) <= 80 and (x, y) not in cands:
                    cands.append((x, y))
        cands.sort(key=lambda p: (abs(p[1] - wy) > 10, abs(p[0] - wx) + abs(p[1] - wy) * 1.2, p[0]))
        kept = []
        spots[bid] = kept
        for x, y in cands:
            why = None if feet_free(x, y) else 'feet on a prop or water'
            why = why or clash(x, y, s, bid)
            if bid == 'forge' and not why:
                box = (x - ANVIL[0], y + ANVIL[1], x + ANVIL[0], y + ANVIL[1] + ANVIL[2])
                if walk.crop((box[0], y - 2, box[2], box[3])).getextrema()[0] != 255:  # its top may overlap a wall behind
                    why = 'anvil on a prop'
                elif any(box[0] - 8 < ox < box[2] + 8 and box[1] - 2 < oy < box[3] + 3 for ss in spots.values() for ox, oy in ss):
                    why = 'anvil on a spot'
            if why:
                continue
            if len(kept) == 6:
                break
            kept.append((x, y))
            if bid == 'forge':
                anvils.append((x - ANVIL[0], y + ANVIL[1], x + ANVIL[0], y + ANVIL[1] + ANVIL[2]))
    for bid, ss in spots.items():
        for x, y in ss:
            occupied.paste(255, (x - 12, y - 10, x + 12, y + 4))
    for a in anvils:
        occupied.paste(255, a)
    for x, y in SCARECROWS + KNIGHTS:
        occupied.paste(255, (x - 18, y - 10, x + 18, y + 4))


    firm = Image.new('L', (W, H))  # opaque sprite pixels only: a prop may stand in another's shadow
    for base, img, x, y in sprites:
        firm.paste(255, (x, y), img.getchannel('A').point(lambda v: 255 if v > 200 else 0))
    snug = ImageChops.lighter(ImageChops.lighter(dilate(roads, 5), dilate(plaza, 5)), ImageChops.lighter(firm, dilate(water_big, 5)))


    def plant(t, bx, by, band, block=None):
        """Places t with its base centred on bx, by on band, its box clear of roads, water, sprites and other plants."""
        if not (0 <= bx < W and 0 <= by - 2 < H) or not band.getpixel((bx, by - 2)):
            return False
        box = (bx - t.width // 2, by - t.height, bx + t.width // 2, by + 2)
        if (block or hard).crop(box).getbbox() or occupied.crop(box).getbbox():
            return False
        sprites.append((by, t, box[0], box[1]))
        occupied.paste(255, (box[0] - 3, box[1] + t.height // 2, box[2] + 3, by + 5))
        return True


    # props beside a building, the farm fence, the shore or the forest edge; open grass only gets flat patches
    everywhere = Image.new('L', (W, H), 255)
    lot = {l['id']: l for l in lots}
    FLANKS = {'house (farm)': (woodpile, beehives), 'tavern': (None, barrels3)}
    LIFT = {'castle': 14}  # the castle's ground line sits on the street
    for bid, pair in FLANKS.items():
        l = lot[bid]
        for side, t in zip((-1, 1), pair):
            if t is None:
                continue
            for gap in (2, 6, 10, 14):
                bx = l['x'] - t.width // 2 - gap if side < 0 else l['x'] + l['w'] + t.width // 2 + gap
                if plant(t, bx, l['y'] + l['h'] - 8 - LIFT.get(bid, 0), everywhere, snug):
                    break
            else:
                bx = l['x'] - t.width // 2 - 2 if side < 0 else l['x'] + l['w'] + t.width // 2 + 2
                box = (bx - t.width // 2, l['y'] + l['h'] - 8 - t.height, bx + t.width // 2, l['y'] + l['h'] - 6)
                raise SystemExit(f'no room beside {bid} at {box}')
    for x in range(FARM[0] + 30, FARM[2] - 20, 66):
        plant(fence_grass, x, FARM[3] + 5, everywhere, snug)
    for x in range(EX + 44, 1420, 52):
        plant(stones, x, 516 + PATH // 2 + 8, everywhere, snug)
    for gy in range(0, H, 12):
        for gx in range(0, W, 12):
            if rng.random() < 0.5:
                plant(rng.choice([cattail, reeds, tall_grass, reeds]), gx + rng.randrange(12), gy + rng.randrange(12), shore)
    patches = Image.new('L', (W, H))
    flat_ok = ImageChops.invert(ImageChops.lighter(snug, dilate(m['sand'], 5)))  # a patch may run under the trees
    for x, y in [p for ss in spots.values() for p in ss] + SCARECROWS + KNIGHTS:
        flat_ok.paste(0, (x - 14, y - 8, x + 14, y + 6))
    for t, n in ((wildflowers, 14), (clover, 12), (dirt, 6)):
        ok = erode(flat_ok, (max(t.width, t.height) // 2) * 2 + 1).load()
        cands = [(x, y) for y in range(0, H, 8) for x in range(0, W, 8) if ok[x, y]]
        rng.shuffle(cands)
        for cx, cy in cands:
            if n == 0:
                break
            x, y = cx - t.width // 2, cy - t.height // 2
            box = (x, y, x + t.width, y + t.height)
            if patches.crop(box).getbbox():
                continue
            n -= 1
            decals.append((t, x, y))
            patches.paste(255, (box[0] - 40, box[1] - 30, box[2] + 40, box[3] + 30))
            if rng.random() < 0.5:
                plant(rng.choice([tall_grass, flowers_w, flowers_r]), x + rng.choice((4, t.width - 4)), y + t.height, open_grass)

    # trees: dense in the forest, never in front of a building
    blocked = [(x - 4, y, x + img.width + 4, base + 4) for base, img, x, y in sprites]
    er = erode(forest, 9).load()
    placed = []
    kinds = [tree_a, tree_b, tree_a, tree_b, pine, sapling]
    for gy in range(-8, H + 64, 20):
        for gx in range(-24, W + 24, 26):
            bx, by = gx + rng.randrange(-7, 8), gy + rng.randrange(-6, 7)
            # past the map edge the forest goes on, so the canopies close the border instead of a row of trunks
            if not er[min(W - 1, max(0, bx)), min(H - 1, max(0, by))]:
                continue
            if any(abs(bx - px) < 30 and abs(by - py) < 20 for px, py in placed):
                continue
            t = rng.choice(kinds)
            r = (bx - t.width // 2, by - t.height, bx + t.width // 2, by)
            if any(r[0] < b[2] and r[2] > b[0] and r[1] < b[3] and r[3] > b[1] and by > b[1] + 12 for b in blocked):
                continue
            if roads.crop((r[0] + 4, r[1], r[2] - 4, r[3] + 2)).getbbox():
                continue
            placed.append((bx, by))
            sprites.append((by, t, r[0], r[1]))



    # the forest's undergrowth hugs the canopies actually placed, so nothing grows alone on the grass
    canopy = Image.new('L', (W, H))
    for bx, by in placed:
        canopy.paste(255, (bx - 22, by - 30, bx + 22, by - 4))
    edge = ImageChops.subtract(ImageChops.subtract(ImageChops.subtract(dilate(canopy, 21), canopy), busy), erode(forest, 25))
    for base, img, x, y in sprites:
        hard.paste(255, (x, y), img.getchannel('A').point(lambda v: 255 if v > 200 else 0))
    for gy in range(0, H, 14):
        for gx in range(0, W, 14):
            if rng.random() < 0.8:
                t = rng.choice([bush, bush_s, tall_grass, bush_f, fern, fern, bush3, bush, stump_f])
                plant(t, gx + rng.randrange(14), gy + rng.randrange(14), edge)

    def paint_ground():
        """The ground at K times the layout size: every mask scaled up smoothly, textures cut at that density."""
        S = (W * K, H * K)

        def kk(k):
            return (k - 1) * K + 1

        def up(mk):
            return mk.resize(S, Image.BILINEAR).point(lambda v: 255 if v >= 128 else 0)

        def tiled(t):
            img = Image.new('RGB', S)
            for y in range(0, S[1], t.height):
                for x in range(0, S[0], t.width):
                    img.paste(t, (x, y))
            return img

        def noise(levels, cell):
            n = Image.new('L', (S[0] // cell + 1, S[1] // cell + 1))
            n.putdata([prng.randrange(levels) for _ in range(n.width * n.height)])
            return n.resize((n.width * cell, n.height * cell), Image.NEAREST).crop((0, 0) + S)

        def jagged(mk):
            """Grass eats 0-2 px into the edge of a fill, in 1.5 px steps, so no border is a straight line."""
            n = noise(3, 3)
            ring1 = ImageChops.multiply(erode(mk, kk(3)), n.point(lambda v: 255 if v >= 1 else 0))
            ring2 = ImageChops.multiply(mk, n.point(lambda v: 255 if v >= 2 else 0))
            return ImageChops.lighter(erode(mk, kk(5)), ImageChops.lighter(ring1, ring2))

        def rim(mk):
            return ImageChops.subtract(mk, erode(mk, kk(3)))

        def pebbles(img, band, rate, light=(150, 146, 140), dark=(92, 86, 80)):
            bp, ip = band.load(), img.load()
            for y in range(1, S[1] - 2, 2):
                for x in range(1, S[0] - 2, 2):
                    if bp[x, y] and prng.random() < rate / K:
                        ip[x, y], ip[x + 1, y], ip[x, y + 1], ip[x + 1, y + 1] = light, light, dark, dark

        tex = {i: texture(i, F / K) for i in range(9)}
        tex[0], tex[1] = dim(tex[0], DIM), dim(tex[1], DIM)
        g = tiled(tex[0])
        flowers = noise(2, 48 * K).filter(ImageFilter.ModeFilter(9))
        g.paste(tiled(tex[1]), (0, 0), ImageChops.multiply(flowers, noise(6, 64 * K).point(lambda v: 255 if v < 2 else 0)))

        sand = jagged(up(sand_mask))
        g.paste(tiled(tex[7]), (0, 0), sand)
        g.paste(darker(tiled(tex[7]), 0.62), (0, 0), rim(sand))

        R, P = up(roads), up(plaza)
        rj = jagged(R)
        g.paste(tiled(tex[3]), (0, 0), rj)
        g.paste(darker(tiled(tex[3]), 0.62), (0, 0), ImageChops.subtract(rim(rj), dilate(P, kk(5))))
        pebbles(g, ImageChops.subtract(ImageChops.subtract(erode(rj, kk(3)), erode(rj, kk(9))), dilate(P, kk(9))), 0.01)
        # where a road comes in, loose cobbles thin out over the dirt for 8 px instead of a hard edge
        near = ImageChops.multiply(ImageChops.subtract(dilate(P, kk(9)), P), R)
        far = ImageChops.multiply(ImageChops.subtract(dilate(P, kk(17)), dilate(P, kk(9))), R)
        n = noise(3, 3)
        loose = ImageChops.lighter(ImageChops.multiply(near, n.point(lambda v: 255 if v else 0)),
                                   ImageChops.multiply(far, n.point(lambda v: 255 if v == 0 else 0)))
        g.paste(tiled(tex[4]), (0, 0), ImageChops.lighter(P, loose))
        g.paste(darker(tiled(tex[4]), 0.55), (0, 0), ImageChops.subtract(rim(P), dilate(R, kk(3))))

        water = jagged(up(water_big))
        bank = ImageChops.subtract(water, erode(water, kk(7)))
        shallow = ImageChops.subtract(erode(water, kk(7)), erode(water, kk(15)))
        g.paste(tiled(tex[6]), (0, 0), water)
        g.paste(tiled(tex[6]).point(lambda v: min(255, int(v * 1.25))), (0, 0), shallow)
        g.paste(darker(tiled(tex[3]), 0.8), (0, 0), bank)
        g.paste(darker(tiled(tex[3]), 0.5), (0, 0), rim(water))
        pebbles(g, bank, 0.03)
        for img, x, y in decals:
            g.paste(img.hi, (x * K, y * K), img.hi)
        return g

    village = paint_ground().convert('RGBA')
    for base, img, x, y in sorted(sprites, key=lambda s: (s[0], s[2])):
        hi = img.hi
        village.alpha_composite(hi, (x * K + (img.width * K - hi.width) // 2, (y + img.height) * K - hi.height))
    firm_all = Image.new('L', (W, H))  # every sprite pixel denser than a cast shadow blocks feet
    for base, img, x, y in sprites:
        firm_all.paste(255, (x, y), img.getchannel('A').point(lambda v: 255 if v > SHADOW_MAX else 0))
    return {
        'village': village, 'lots': lots, 'walk': ImageChops.subtract(ImageChops.invert(firm_all), dilate(water_big, 5)),
        'spots': spots, 'scarecrows': SCARECROWS, 'knights': KNIGHTS,
        'king': KING, 'ways': WAYS, 'train': TRAIN,
        'streets': {'NY': NY, 'SY': SY, 'EX': EX, 'WX': WX, 'CX': CX, 'BY': BY},
    }


SPAWN_Y = 856  # on the entrance road below the arch
LANE_Y = 228  # the walk across the training ground, between the scarecrows and the knights in front of them
ARCH_OPENING = 20  # walkable width under the entrance arch, a villager's feet plus 2 px each side
PLAZA_RING = (624, 912, 352)  # west and east sides and top row of the walk round the plaza, outside its props


def layout(r):
    """The client layout in screen pixels: waypoints (0 is the gate) on orthogonal streets, doors, spots, king, spawn."""
    s, ways, walk = r['streets'], r['ways'], r['walk'].copy()
    for lot in r['lots']:
        if lot['id'] == 'arch':  # villagers walk in under it, through the opening on the axis
            mid = lot['x'] + lot['w'] // 2
            walk.paste(255, (mid - ARCH_OPENING // 2, lot['y'], mid + ARCH_OPENING // 2, lot['y'] + lot['h']))
    NY, SY, EX, WX, CX, BY = (s[k] for k in ('NY', 'SY', 'EX', 'WX', 'CX', 'BY'))
    knights = [tuple(k) for k in r['knights']]
    train_x = r['train'][0] + 29  # through the gap in the bottom-left corner of the fence

    def feet_free(x, y):
        return walk.crop((x - 8, y - 3, x + 8, y + 1)).getextrema()[0] == 255

    def walkable(a, b):
        n = max(1, (abs(b[0] - a[0]) + abs(b[1] - a[1])) // 2)
        return all(feet_free(round(a[0] + (b[0] - a[0]) * i / n), round(a[1] + (b[1] - a[1]) * i / n)) for i in range(n + 1))

    px0, px1, ptop = PLAZA_RING
    ps = ways['plaza'][1]
    P = {'gate': (CX, SPAWN_Y), 'south_x': (CX, SY), 'plaza_s': (CX, ps), 'plaza_n': (CX, ptop),
         'plaza_nw': (px0, ptop), 'plaza_w': (px0, BY), 'plaza_sw': (px0, ps), 'plaza_ne': (px1, ptop), 'plaza_se': (px1, ps),
         'west_n': (WX, NY), 'west_b': (WX, BY), 'west_s': (WX, SY),
         'east_n': (EX, NY), 'east_s': (EX, SY), 'tavern': (592, SY), 'stall': (872, SY), 'training': (train_x, NY)}
    for bid, (x, y, _) in ways.items():
        if bid != 'plaza':
            P[bid] = (x, y)
    for i, x in enumerate(sorted({k[0] for k in knights})):
        P[f'training_{i}'] = (x, LANE_Y)

    lines = [('h', NY, 0, train_x), ('h', SY, 0, r['train'][2]), ('h', BY, WX, px0), ('h', LANE_Y, train_x, r['train'][2]),
             ('h', ptop, px0, px1), ('h', ps, px0, px1), ('v', px0, ptop, ps), ('v', px1, ptop, ps),
             ('v', WX, NY, SY), ('v', EX, NY, SY), ('v', CX, NY, ptop), ('v', CX, ps, SPAWN_Y), ('v', train_x, LANE_Y, NY)]
    edges = set()
    for kind, c, lo, hi in lines:
        on = sorted((p[0] if kind == 'h' else p[1], n) for n, p in P.items()
                    if (p[1] if kind == 'h' else p[0]) == c and lo <= (p[0] if kind == 'h' else p[1]) <= hi)
        edges |= {(a, b) for (_, a), (_, b) in zip(on, on[1:])}

    tavern = next(lot for lot in r['lots'] if lot['id'] == 'tavern')
    if not tavern['x'] < P['tavern'][0] < tavern['x'] + tavern['w']:
        raise SystemExit(f"tavern door x={P['tavern'][0]} is outside its sprite")
    names = list(P)
    if names[0] != 'gate':
        raise SystemExit('waypoint 0 must be the gate')
    bad = [f'edge {a}-{b}' for a, b in sorted(edges) if not walkable(P[a], P[b])]
    bad += [f'{a}-{b} is not orthogonal' for a, b in edges if P[a][0] != P[b][0] and P[a][1] != P[b][1]]
    seen, stack = {'gate'}, ['gate']
    while stack:
        n = stack.pop()
        for a, b in edges:
            for m in ((b,) if a == n else (a,) if b == n else ()):
                if m not in seen:
                    seen.add(m)
                    stack.append(m)
    bad += [f'{n} is cut off' for n in names if n not in seen]
    # the client walks straight from the nearest waypoint to a spot
    for bid, ss in list(r['spots'].items()) + [('barracks', knights)]:
        for p in map(tuple, ss):
            near = min(names, key=lambda n: abs(P[n][0] - p[0]) + abs(P[n][1] - p[1]))
            if not walkable(P[near], p):
                bad.append(f'{bid} spot {p} from {near}')
    if bad:
        raise SystemExit('layout check failed:\n  ' + '\n  '.join(bad))

    def pt(p):
        return {'x': p[0], 'y': p[1]}

    spots = {bid: [tuple(p) for p in ss] for bid, ss in r['spots'].items()}
    spots['barracks'] = knights + spots['barracks']
    buildings = {bid: {'door': pt(P['plaza_s' if bid == 'plaza' else bid]), 'slots': [pt(p) for p in ss]}
                 for bid, ss in spots.items()}
    buildings['tavern'] = {'door': pt(P['tavern']), 'slots': []}
    per = len(knights) // len(r['scarecrows'])
    return {
        'width': W, 'height': H, 'tileSize': 16,
        'spawn': pt(P['gate']),
        'king': pt(r['king']),
        'scarecrows': [dict(pt(c), spots=[pt(k) for k in knights[i * per:(i + 1) * per]]) for i, c in enumerate(r['scarecrows'])],
        'buildings': buildings,
        'waypoints': [{'x': P[n][0], 'y': P[n][1], 'id': n} for n in names],
        'edges': sorted([names.index(a), names.index(b)] for a, b in edges),
    }
