"""Cuts the character sheets in source/characters/ into strips, each on the pixel grid of its own sheet, feet aligned."""
import collections
import colorsys
import math
import os

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat

from village_map import drop_specks

SRC = os.path.dirname(os.path.abspath(__file__)) + '/source/characters/'
FRAME = (64, 80)
OWN_FRAME = {'knight': (80, 88),  # room for the thrust and the raised sword
             **dict.fromkeys(('baker', 'merchant', 'gravedigger', 'farmer'), (42, 52))}  # drawn 1.5 times as large, see trades.py
# Side of a drawn pixel on each sheet, in sheet pixels.
PITCH = {'carpenter': 3.55, 'blacksmith': 3.45, 'alchemist': 3.62, 'mage': 3.15, 'sage': 3.45, 'knight': 3.25, 'writer': 3.5,
         'peasant': 3.6, 'peasant-work': 3.45, 'stir': 6, 'king': 6.95, 'scarecrow': 10.5, 'objects': 4.5, 'markers': 17.56,
         'critters-side': 4.87, 'critters-front': 4.15, 'critters-back': 5.21}
PITCH.update({name + '-woman': PITCH[name] for name in ('carpenter', 'blacksmith', 'alchemist', 'mage', 'sage', 'writer', 'peasant-work', 'stir')})
PITCH['peasant-woman'] = 3.46  # two thirds of the 5.19 her sheet is drawn at
ROLES = ['carpenter', 'blacksmith', 'alchemist', 'mage', 'sage', 'knight', 'writer', 'peasant']
ACTION = {'carpenter': 'saw', 'blacksmith': 'hammer', 'mage': 'cast', 'sage': 'gaze', 'knight': 'slash-right',
          'writer': 'write', 'baker': 'bake', 'merchant': 'sell', 'gravedigger': 'dig', 'farmer': 'farm'}
STIRRERS = ('alchemist', 'peasant')  # rows of the cauldron sheet
MAGENTA = (255, 0, 255)
PALETTE = 96
UNTINTED = ('king', 'scarecrow')  # their own purple and brown look like an outline mixed with the background
POTION_SHEETS = ('stir', 'stir-woman')  # its bright purple is potion, never outline mixed with the background

_sheets = {}


INK = (35, 22, 45, 255)
MAROON = (88, 24, 44, 255)


def outline(name):
    return MAROON if name.startswith('critters') else INK


def is_bg(p):
    # the purple potion and the king's robe are not background; pink blends on the edges are
    r, g, b = p
    return r > 150 and b > 90 and g < 0.55 * min(r, b) and r > 0.92 * b or r > 220 and b > 90 and g < 0.8 * b


def clear_background(im):
    """Turns the background to pure magenta; pink inside a drawing (potions, bubbles, glows) is not joined to it and stays."""
    w, h = im.size
    px = im.load()
    seen = bytearray(w * h)
    for start, p in enumerate(list(im.getdata())):
        if seen[start] or not is_pure(p):
            continue
        seen[start] = 1
        stack, area = [start], []
        while stack:
            at = stack.pop()
            area.append(at)
            x, y = at % w, at // w
            for n, inside in ((at - 1, x > 0), (at + 1, x < w - 1), (at - w, y > 0), (at + w, y < h - 1)):
                if inside and not seen[n] and is_bg(px[n % w, n // w]):
                    seen[n] = 1
                    stack.append(n)
        for at in area:
            px[at % w, at // w] = MAGENTA


def is_pure(p):
    return p[0] > 225 and p[1] < 45 and p[2] > 225


def is_fringe(p, least):
    r, g, b = p
    return min(r, b) > least and abs(r - b) < 60 and g < 0.55 * min(r, b)


def sheet(name):
    """The sheet with its background flattened to pure magenta, so frames can be compared pixel by pixel."""
    if name not in _sheets:
        im = Image.open(SRC + name + '.jpeg').convert('RGB')
        clear_background(im)
        # the outline blends into the background over a couple of pixels; past the middle of the blend it is still outline
        least = 45 if name in UNTINTED else 130
        if name not in POTION_SHEETS:
            near_bg = ink(im).filter(ImageFilter.MinFilter(5))
            im.putdata([MAGENTA if not inside and is_fringe(p, least) else p for p, inside in zip(im.getdata(), near_bg.getdata())])
        if name in ('writer', 'writer-woman'):
            # the white feathers have a thin grey outline that takes the pink of the background
            near_bg = ink(im).filter(ImageFilter.MinFilter(7))
            im.putdata([(p[1],) * 3 if not inside and p != MAGENTA and p[1] < 0.8 * min(p[0], p[2]) and min(p) > 40 else p
                        for p, inside in zip(im.getdata(), near_bg.getdata())])
        # one palette for the whole sheet, so a tone never changes from one frame to the next
        drawn = Image.new('RGB', im.size)
        drawn.paste(im, mask=ink(im))
        colors = drawn.quantize(colors=PALETTE, method=Image.Quantize.MEDIANCUT, kmeans=2, dither=Image.Dither.NONE).convert('RGB')
        colors.paste(MAGENTA, mask=ImageChops.invert(ink(im)))
        _sheets[name] = colors
    return _sheets[name]


def ink(im):
    return ImageChops.difference(im, Image.new('RGB', im.size, MAGENTA)).convert('L').point(lambda v: 255 if v else 0)


def gutter(mask, at, reach):
    """The emptiest line of the mask near `at`, where one row or column of the grid ends and the next begins."""
    lines = range(max(0, at - reach), min(mask.height, at + reach + 1))
    return min(lines, key=lambda y: (ImageStat.Stat(mask.crop((0, y, mask.width, y + 1))).sum[0], abs(y - at)))


def cells(name, cols, rows, empty=()):
    """Tight box of every drawing in the grid, row by row; None in the (row, col) cells listed as empty."""
    mask = ink(sheet(name))
    w, h = mask.size
    ys = [0] + [gutter(mask, r * h // rows, h // rows // 6) for r in range(1, rows)] + [h]
    out = []
    for top, bottom in zip(ys, ys[1:]):
        band = mask.crop((0, top, w, bottom))
        turned = band.transpose(Image.Transpose.TRANSPOSE)
        xs = [0] + [gutter(turned, c * w // cols, w // cols // 6) for c in range(1, cols)] + [w]
        row = []
        for left, right in zip(xs, xs[1:]):
            box = band.crop((left, 0, right, band.height)).getbbox()
            if box is None and (len(out), len(row)) not in empty:
                raise ValueError(f'{name}: nothing drawn in row {len(out) + 1}, column {len(row) + 1}')
            row.append(box and (left + box[0], top + box[1], left + box[2], top + box[3]))
        out.append(row)
    return out


def isolate(name, box):
    """The drawing alone on magenta, on a canvas as large as its sheet so its coordinates stay the same."""
    out = Image.new('RGB', sheet(name).size, MAGENTA)
    out.paste(sheet(name).crop(box), box[:2])
    return out


def gradients(im):
    """How much the tone changes at each column and row of the drawing: the lines of its pixel grid stand out."""
    w, h = im.size
    px = im.load()

    def step(a, b):
        return min(90, sum(abs(i - j) for i, j in zip(a, b)))
    return ([sum(step(px[x, y], px[x - 1, y]) for y in range(h)) if x else 0 for x in range(w)],
            [sum(step(px[x, y], px[x, y - 1]) for x in range(w)) if y else 0 for y in range(h)])


def face_gradients(im):
    """The same with the eyes counted several times, because a grid that splits them ruins the face."""
    w, h = im.size
    top, bottom = h * 26 // 100, h * 44 // 100
    gx, gy = gradients(im)
    across, _ = gradients(im.crop((0, top, w, bottom)))
    _, down = gradients(im.crop((w // 4, top, w * 3 // 4, bottom)))
    for i, v in enumerate(down[2:], top + 2):
        gy[i] += 6 * v
    return [u + 6 * v for u, v in zip(gx, across)], gy


def phase(g, p):
    """Score and offset of the lines `p` apart that sit on the strongest edges."""
    n = len(g)
    around = [g[max(0, i - 6):i + 7] for i in range(n)]
    edge = [v - sum(a) / len(a) for v, a in zip(g, around)] + [0]
    total = sum(abs(v) for v in edge)
    best = (-math.inf, 0)
    for eighth in range(int(p * 8)):
        o = eighth / 8
        k = int((n - 1 - o) / p) + 1
        v = sum(edge[int(x)] * (1 - x % 1) + edge[int(x) + 1] * (x % 1) for x in (o + i * p for i in range(k)))
        best = max(best, (v / k ** .5 / total, o))
    return best


def pixel_size(im, pitch, face=False):
    """Width and height of the drawn pixels: the pair closest to `pitch`, square within 1%, that best matches the edges."""
    gx, gy = (face_gradients if face else gradients)(im)
    reach = max(3, round(pitch))
    steps = [round(pitch * 100) + i for i in range(-reach, reach + 1)]
    across, down = ({i: phase(g, i / 100)[0] for i in steps} for g in (gx, gy))
    _, i, j = max((across[i] + down[j], i, j) for i in steps for j in steps if abs(i - j) <= max(3, i // 100))
    return i / 100, j / 100


def fit(im, pixel, face=False):
    """The pixel grid of a drawing: (step, offset) across and down."""
    return [(p, phase(g, p)[1]) for p, g in zip(pixel, (face_gradients if face else gradients)(im))]


def cut(im, grid, size):
    """One tone per grid square, never a blend: read from its middle, where the edges do not blur, the outline first."""
    (px, ox), (py, oy) = grid
    w, h = im.size
    src = im.load()
    out = Image.new('RGBA', size)

    def square(cx, cy, rx, ry):
        return [src[x, y] if 0 <= x < w and 0 <= y < h else MAGENTA
                for x in range(round(cx - rx), round(cx + rx)) for y in range(round(cy - ry), round(cy + ry))]
    for j in range(size[1]):
        for i in range(size[0]):
            cx, cy = ox + (i + .5) * px, oy + (j + .5) * py
            r = px * .28 + .5
            middle = [src[x, y] if 0 <= x < w and 0 <= y < h else MAGENTA
                      for x in range(round(cx - r), round(cx + r - 1) + 1) for y in range(round(cy - r), round(cy + r - 1) + 1)]
            drawn = [p for p in middle if p != MAGENTA]
            if len(drawn) * 2 < len(middle):
                continue
            whole = square(cx, cy, px / 2, py / 2)
            dark = sorted((p for p in whole if sum(p) < 170), key=sum)
            if len(dark) * 20 >= len(whole) * 9:
                tone = dark[len(dark) // 2]
            else:
                tone = min(drawn, key=lambda p: sum(abs(a - b) for q in drawn for a, b in zip(p, q)))
            out.putpixel((i, j), tone + (255,))
    return out


def is_eye(p):
    return p[3] and sum(p[:3]) < 330 and max(p[:3]) - min(p[:3]) < 60


def is_skin(p):
    return p[3] and p[0] > 215 and p[1] > 150 and 90 < p[2] < 200


def eyes(img):
    """Each eye takes the two columns that hold most of it, in the darkest tone of the face."""
    x0, y0, x1, y1 = img.getbbox()
    w, h = x1 - x0, y1 - y0
    out, px = img.copy(), img.load()
    band = range(y0 + h * 26 // 100, y0 + h * 47 // 100)
    both = []
    ink_tone = min((px[x, y] for y in band for x in range(x0 + w // 4, x0 + w * 3 // 4) if px[x, y][3]), key=lambda p: sum(p[:3]))
    for eye in patches({(x, y): 1 for y in band for x in range(x0 + 1, x1 - 1) if is_eye(px[x, y])}, corners=False):
        left, right = min(x for x, _ in eye), max(x for x, _ in eye)
        rows = range(min(y for _, y in eye), max(y for _, y in eye) + 1)
        if right - left > 2 or not 3 <= len(rows) <= 6 or left < x0 + 3 or right > x1 - 4:
            continue
        if not all(is_skin(px[left - 2, y]) and (is_skin(px[right + 1, y]) or is_skin(px[right + 2, y])) for y in rows):
            continue

        def dark(x):
            return sum(max(0, 765 - sum(px[x, y][:3])) for y in rows)
        both.append((max(range(left - 1, right + 1), key=lambda x: dark(x) + dark(x + 1)), left, right, rows))
    for start, left, right, rows in both:
        rows = max((e[3] for e in both), key=len)
        skin = px[left - 2, rows[1]]
        for y in range(rows[0], rows[-1] + 2):
            for x in range(left - 1, right + 2):
                clean = is_skin(px[x, y]) and sum(px[x, y][:3]) > sum(skin[:3]) - 40
                out.putpixel((x, y), ink_tone if start <= x <= start + 1 and y in rows else px[x, y] if clean else skin)
    return out


def same_eyes(ref, frames):
    """Repeats the eyes of the standing frame on the others: the heads are lined up, but the sheet redraws them every time."""
    x0, y0, x1, y1 = ref.getbbox()
    h, px = y1 - y0, ref.load()
    found = [e for e in patches({(x, y): 1 for y in range(y0 + h * 26 // 100, y0 + h * 47 // 100) for x in range(x0 + 1, x1 - 1)
                                 if is_eye(px[x, y])}, corners=False)
             if 6 <= len(e) <= 12 and max(x for x, _ in e) - min(x for x, _ in e) == 1]
    out = [f.copy() for f in frames]
    for eye in found:
        xs, ys = [x for x, _ in eye], [y for _, y in eye]
        box = (min(xs) - 1, min(ys) - 1, max(xs) + 2, max(ys) + 2)
        for f in out:
            f.paste(ref.crop(box), box[:2])
    return out


def fringe(img, tone, potion=False):
    """The outline pixels that still carry the background tone take the one of the outline, the same on every frame."""
    out, px = img.copy(), img.load()
    w, h = img.size
    edge = [(x, y) for y in range(h) for x in range(w) if px[x, y][3] and not all(
        0 <= i < w and 0 <= j < h and px[i, j][3] for i in (x - 1, x, x + 1) for j in (y - 1, y, y + 1))]

    def tinted(p):
        r, g, b, _ = p
        purple = 30 < r < 190 and b > 30 and abs(r - b) < 60 and g < .5 * min(r, b)
        crimson = 100 < r < 175 and .3 * r < b < r and g < .3 * r
        return purple or crimson or b > r > 140 and g < .6 * r
    for q in edge:
        if tinted(px[q]) and not (potion and sum(px[q][:3]) > 300):
            out.putpixel(q, tone)
    return out


def tidy(img):
    """Drops what the cut leaves behind: specks of background shut inside the drawing, loose dark pixels and a last row of crumbs."""
    out, px = img.copy(), img.load()
    w, h = img.size

    def around(x, y):
        return [px[i, j] for i in (x - 1, x, x + 1) for j in (y - 1, y, y + 1) if (i, j) != (x, y) and 0 <= i < w and 0 <= j < h and px[i, j][3]]

    def magenta(p):
        r, g, b, a = p
        return a and min(r, b) > 110 and abs(r - b) < 70 and g < .55 * min(r, b)
    for group in patches({(x, y): 1 for y in range(h) for x in range(w) if magenta(px[x, y])}):
        for q in group if len(group) < 4 else ():
            near = [p for p in around(*q) if not magenta(p)]
            if near:
                out.putpixel(q, collections.Counter(near).most_common(1)[0][0])
    for y in range(h):
        for x in range(w):
            if px[x, y][3] and sum(px[x, y][:3]) < 230 and not around(x, y):
                out.putpixel((x, y), (0, 0, 0, 0))
    last = out.getbbox()[3] - 1
    row = out.crop((0, last, w, last + 1))
    if sum(1 for a in row.getchannel('A').getdata() if a) < 5:
        out.paste((0, 0, 0, 0), (0, last, w, last + 1))
    return out


MOVED = 120  # change of tone, adding the three channels, that means something moved there


def settle(base, frames, least=12):
    """Keeps from each frame only what moves: the sheet redraws the whole body every time and the small changes flicker."""
    w, h = base.size
    still = base.load()
    out = []
    for f in frames:
        px = f.load()
        changed = {(x, y): 1 for y in range(h) for x in range(w) if px[x, y][3] != still[x, y][3]
                   or px[x, y][3] and sum(abs(a - b) for a, b in zip(px[x, y][:3], still[x, y][:3])) > MOVED}
        moving = Image.new('L', (w, h))
        for group in patches(changed):
            if len(group) >= least:
                for q in group:
                    moving.putpixel(q, 255)
        kept = base.copy()
        kept.paste(f, mask=moving.filter(ImageFilter.MaxFilter(3)))
        out.append(kept)
    return out


def grounded(frames):
    """The whole strip moved down until its lowest foot touches the last row."""
    gap = frames[0].height - max(f.getbbox()[3] for f in frames)
    out = []
    for f in frames:
        moved = Image.new('RGBA', f.size)
        moved.paste(f, (0, gap))
        out.append(moved)
    return out


def head_shift(ref, ref_box, im, box):
    """How far the head in `im` sits from the one in `ref`, so a raised tool or a table does not move the body."""
    x0, y0, x1, y1 = ref_box
    head = (x0, y0 + (y1 - y0) // 10, x1, y0 + (y1 - y0) // 2)
    want = ref.crop(head)

    def miss(d):
        got = im.crop((head[0] + d[0], head[1] + d[1], head[2] + d[0], head[3] + d[1]))
        return sum(ImageStat.Stat(ImageChops.difference(want, got)).sum)
    gx, gy = box[2] - x1, box[3] - y1
    best = min(((gx + dx, gy + dy) for dy in range(-32, 33, 4) for dx in range(-64, 65, 4)), key=miss)
    return min(((best[0] + dx, best[1] + dy) for dy in range(-3, 4) for dx in range(-3, 4)), key=miss)


def strip(name, boxes, ref_box, pixel, size=FRAME, face=False, band=(30, 42)):
    """Cuts the boxes on the pixel grid of the reference drawing: its feet on the last row and what fills
    the band of its height given in percent (the face) in the middle."""
    ref = isolate(name, ref_box)
    x0, y0, x1, y1 = ref_box
    (px, ox), (py, oy) = fit(ref.crop(ref_box), pixel, face)
    middle = ink(ref).crop((x0, y0 + (y1 - y0) * band[0] // 100, x1, y0 + (y1 - y0) * band[1] // 100)).getbbox()
    left = x0 + ox + px * round((middle[0] + middle[2]) / 2 / px - ox / px - size[0] / 2)
    top = y0 + oy + py * (round((y1 - y0 - oy) / py) - size[1])
    feet = cut(ref, ((px, left), (py, top + py)), size).getbbox()[3]
    top += py * (feet + 1 - size[1])
    out = []
    for box in [ref_box, *boxes]:
        im = isolate(name, box)
        dx, dy = head_shift(ref, ref_box, im, box)
        f = cut(im, ((px, left + dx), (py, top + dy)), size)
        if name not in UNTINTED:
            f = tidy(fringe(f, outline(name), name in POTION_SHEETS))
        edge = f.getbbox()
        if edge is None or edge[0] == 0 or edge[1] == 0 or edge[2] == size[0]:
            raise ValueError(f'{name}: the drawing at {box} does not fit in a {size} frame')
        out.append(f)
    ref, frames = out[0], out[1:]
    if face:
        ref = eyes(ref)
        frames = same_eyes(ref, frames)
    return settle(ref if ref_box in boxes else frames[0], frames, 12 if size != CRITTER_FRAME else 4)


def frame(role):
    return OWN_FRAME.get(role, FRAME)


def flip(frames):
    return [f.transpose(Image.Transpose.FLIP_LEFT_RIGHT) for f in frames]


def with_legs(top, legs, box):
    """The first frame with the pixels of `box` taken from the second."""
    out = top.copy()
    out.paste(legs.crop(box), box[:2])
    return out


def hem(img):
    """Green edge along the bottom of the sage's robe, which the sheet only draws on some frames."""
    out, px = img.copy(), img.load()
    for x in range(img.width):
        blue = [y for y in range(img.height - 18, img.height) if px[x, y][3] and px[x, y][2] > 150 and px[x, y][2] > 2 * px[x, y][0]]
        for y in blue[-2:]:
            out.putpixel((x, y), (53, 188, 100, 255) if y == blue[-1] else (50, 141, 100, 255))
    return out


# Where the hammer lands on the bar: the sheet's own sparks blend into the background and are lost in the cut.
SPARKS = [(21, 67), (17, 63), (22, 60), (13, 67), (36, 66), (41, 62), (35, 59), (45, 66)]


def without_sparks(img, clean):
    """The smith's sheet draws sparks at the height of his hands: the frame before the blow covers them, around the hammer."""
    out, px = img.copy(), img.load()
    for y in range(img.height - 18, img.height):
        for x in (*range(25), *range(33, img.width)):
            if px[x, y][3] and px[x, y][0] > 110 and px[x, y][0] - px[x, y][2] > 35:
                out.putpixel((x, y), clean.getpixel((x, y)))
    return out


def sparks(img):
    out = img.copy()
    for i, (x, y) in enumerate(SPARKS):
        out.paste(((255, 214, 80, 255), (240, 120, 40, 255))[i % 2], (x, y, x + 2, y + 2))
    return out


def swing(img, box, d):
    """Moves a forearm d px down (or up), stretching or folding the sleeve above it."""
    x0, y0, x1, y1 = box
    out = img.copy()
    out.paste((0, 0, 0, 0), box)
    for y in range(y0, y0 + d):
        out.paste(img.crop((x0, y0, x1, y0 + 1)), (x0, y))
    out.paste(img.crop(box), (x0, y0 + d))
    return out


def dip(img, waist, by=1):
    """The upper body sinks on the frames where both feet are apart."""
    out = img.copy()
    out.paste((0, 0, 0, 0), (0, 0, img.width, waist))
    top = Image.new('RGBA', img.size)
    top.paste(img.crop((0, 0, img.width, waist)), (0, by))
    out.alpha_composite(top)
    return out


FLASK = (26, 63, 36, 72)


def with_flask(img, source):
    """The flask on his hip, which the side view of the sheet only shows on one frame."""
    mask = Image.new('L', img.size)
    ImageDraw.Draw(mask).ellipse((FLASK[0], FLASK[1], FLASK[2] - 1, FLASK[3] - 1), fill=255)
    out = img.copy()
    out.paste(source, mask=ImageChops.multiply(mask, source.getchannel('A')))
    return out


def march(stand, sword_arm):
    """The knight's steps from his standing frame: one leg up at a time, the sword arm swinging against it."""
    h = stand.height
    left_leg, right_leg = (28, h - 10, 40, h), (40, h - 10, 52, h)
    a = swing(swing(stand, sword_arm, 1), left_leg, -4)
    b = swing(swing(stand, sword_arm, -2), right_leg, -4)
    return [a, stand, b, stand]


# Free forearms seen from the front and from behind: outer columns of each side, counted from the frame's middle.
ARMS = {'peasant': (10, 11), 'carpenter': (10, 11), 'blacksmith': (10, 11), 'alchemist': (10, 11), 'mage': (10, None), 'writer': (10, 11)}
WAIST = {'peasant': 16, 'carpenter': 12, 'blacksmith': 14, 'alchemist': 12, 'mage': 8, 'sage': 8, 'knight': 11, 'writer': 15}
SWINGS = ('peasant', 'carpenter', 'blacksmith', 'alchemist', 'writer')


def walk(role, s, swing=swing):
    """Rebuilds the walk from the sheet's poses: each arm swings against its leg and the body dips on every step."""
    w, h = frame(role)
    waist = h - WAIST[role]
    if role in SWINGS:
        ahead, hang, step, middle = s['right']
        s['right'] = [ahead, middle, with_legs(hang, step, (0, waist, w, h)), middle]
        if role == 'alchemist':
            s['right'] = [with_flask(f, hang) for f in s['right']]
    if role == 'knight':
        s['down'] = march(s['down'][1], (0, h - 27, 27, h))
        s['up'] = march(s['up'][1], (53, h - 27, w, h - 2))
    for d in ('down', 'up'):
        for k, side in ((0, 1), (2, -1)):
            if role in ARMS:
                left, right = ARMS[role]
                top, bottom = h - 27, h - 12
                s[d][k] = swing(s[d][k], (0, top, w // 2 - left, bottom), 1 if side > 0 else -2)
                if right is not None:
                    s[d][k] = swing(s[d][k], (w // 2 + right, top, w, bottom), 1 if side < 0 else -2)
    for d in ('down', 'right', 'up'):
        s[d] = [dip(f, waist) if k % 2 == 0 else f for k, f in enumerate(s[d])]
    return s


# Outline of hand, handle and blade on the frame where the saw rests on the wood.
SAW = [(17, 52), (19, 51), (22, 50), (25, 52), (28, 55), (38, 63), (38, 70), (35, 70), (29, 66), (24, 62), (20, 60), (17, 57)]
SLEEVE = (0, 0, 24, 60)  # what the hand uncovers here is sleeve, not the bench of the raised frame
STROKE = [(0, 0), (2, 1), (3, 2), (2, 1)]


def sawing(frames):
    """Slides the saw along its blade, away from the sleeve; the sheets lift it like a hammer instead."""
    raised, cut = frames[:2]
    mask = Image.new('L', FRAME)
    ImageDraw.Draw(mask).polygon(SAW, fill=255)
    tool = Image.new('RGBA', FRAME)
    tool.paste(cut, mask=mask)
    rest = cut.copy()
    rest.paste(raised, mask=mask)
    sleeve = Image.new('L', FRAME)
    sleeve.paste(mask.crop(SLEEVE), SLEEVE[:2])
    rest.paste((46, 91, 224, 255), mask=sleeve)
    px = rest.load()
    edge = [(x, y) for y in range(SLEEVE[3]) for x in range(SLEEVE[2]) if sleeve.getpixel((x, y))
            and not all(px[x + dx, y + dy][3] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
    for q in edge:
        px[q] = INK
    out = []
    for dx, dy in STROKE:
        f = rest.copy()
        f.alpha_composite(tool.transform(FRAME, Image.Transform.AFFINE, (1, 0, -dx, 0, 1, -dy)))
        out.append(f)
    return out


# Outline of the writer's hand and quill on the page, how far they go along the line, and the line itself.
QUILL = [(12, 40), (18, 40), (26, 51), (27, 54), (29, 58), (28, 59), (20, 59), (19, 54), (12, 46)]
LINE = [(0, 0), (1, 1), (3, 0), (4, 1)]
LINE_X, LINE_Y = 22, 60


def writing(frames):
    """The hand travels along the page and leaves a line of ink; on the sheet the quill only taps the paper."""
    raised, page = frames[:2]
    mask = Image.new('L', FRAME)
    ImageDraw.Draw(mask).polygon(QUILL, fill=255)
    tool = Image.new('RGBA', FRAME)
    tool.paste(page, mask=mask)
    rest = page.copy()
    rest.paste(raised, mask=mask)
    for y in range(FRAME[1]):
        for x in range(21):
            if mask.getpixel((x, y)) and y < 54:
                rest.putpixel((x, y), (46, 91, 224, 255) if y > 49 else (0, 0, 0, 0))
    px = rest.load()
    for q in [(x, y) for y in range(50, 54) for x in range(21) if mask.getpixel((x, y)) and px[x, y][3] and not (px[x, y - 1][3] and px[x - 1, y][3])]:
        px[q] = INK
    out = []
    for dx, dy in LINE:
        f = rest.copy()
        for x in range(LINE_X, LINE_X + 4 + dx, 2):
            f.putpixel((x, LINE_Y), (90, 70, 90, 255))
        f.alpha_composite(tool.transform(FRAME, Image.Transform.AFFINE, (1, 0, -dx, 0, 1, -dy)))
        out.append(f)
    return out


def steady(role, s):
    """Fixes what the sheets draw on some frames only: a tool that changes hands or blinks while walking."""
    w, h = frame(role)
    if role == 'mage':
        for d, hip, right in (('down', 8, 48), ('up', 15, 46)):
            stand, step = s[d][1], s[d][2]
            s[d][2:] = [with_legs(stand, step, (18, h - hip, right, h)), stand]
    if role == 'knight':
        s['up'][1] = with_legs(s['up'][0], s['up'][1], (w // 2 - 12, h - 10, w // 2 + 12, h))
        guard, step = s['right'][1], s['right'][2]
        shield = Image.new('RGBA', (w, h))
        shield.paste(guard.crop((w // 2, 0, w, h - 16)), (w // 2, 0))
        shield.alpha_composite(step)
        s['right'][0], s['right'][2] = shield, with_legs(guard, step, (0, h - 16, w, h))
        rim = (w // 2 + 8, h - 16, w, h - 10)  # the lower edge of the shield hangs over the legs
        for k in (0, 2):
            s['right'][k].alpha_composite(guard.crop(rim), rim[:2])
    if 'hammer' in s:
        blow = without_sparks(s['hammer'][2], s['hammer'][1]) if role == 'blacksmith' else s['hammer'][2]
        s['hammer'][2] = sparks(blow)
    if role == 'sage':
        s['up'] = [s['up'][0], hem(s['up'][1]), s['up'][2], hem(s['up'][3])]
        s['right'] = [s['right'][0], hem(s['right'][1]), s['right'][2], hem(s['right'][3])]
        s['pin'] = [hem(f) for f in s['pin']]
    return s


def poses(role, body=''):
    """Every strip of a role as its sheets draw it, with the tools steady and moving; `body` ends the name of the sheets."""
    size, name = frame(role), role + body
    front, side, back, trade, board = cells(name, 4, 5, empty=[(4, 2), (4, 3)])
    seen = role != 'knight'  # his visor hides the eyes
    p = pixel_size(isolate(name, front[1]).crop(front[1]), PITCH[name], seen)
    out = {'down': strip(name, front, front[1], p, size, seen), 'right': strip(name, side, side[1], p, size, seen), 'up': strip(name, back, back[1], p, size)}
    if role in ACTION:
        out[ACTION[role]] = strip(name, trade, front[1], p, size, seen)
    read, reach = strip(name, board[:2], back[1], p, size)
    out['pin'] = [read, read, reach, reach]
    if role == 'knight':
        out['slash-left'] = flip(out['slash-right'])
    if role == 'peasant':
        work = 'peasant-work' + body
        rows = cells(work, 4, 5)
        for action, row in (('saw', 0), ('hammer', 1), ('write', 3), ('cast', 4)):
            # in the third row nothing is raised next to his face, so it gives the middle to the others
            out[action] = strip(work, rows[row], rows[2][0], (PITCH[work],) * 2, size, True)
    if role in STIRRERS:
        stir = 'stir' + body
        pots = cells(stir, 4, 2)[STIRRERS.index(role)]
        out['stir'] = strip(stir, pots, pots[1], (PITCH[stir],) * 2, size, True)
    out = steady(role, out)
    if 'saw' in out:
        out['saw'] = sawing(out['saw'])
    if role == 'writer':
        out['write'] = writing(out['write'])
    if role == 'peasant':
        out['write'] = writing(out['write'])
        out['cast'] = [*out['cast'][:3], out['cast'][1]]  # the sheet passes the staff to his other hand on the last frame
    return out


def person(role):
    """The walk in four directions, its trade and reading the notice board."""
    out = walk(role, poses(role))
    out = {name: grounded(frames) for name, frames in out.items()}
    out['left'] = flip(out['right'])
    return out


def king():
    """The king standing: he breathes in on the second frame and his scepter glints on the last."""
    row = cells('king', 4, 1)[0]
    still, _, _, glint = strip('king', row, row[0], pixel_size(isolate('king', row[0]).crop(row[0]), PITCH['king'], True), face=True)
    breath = still.copy()
    waist = FRAME[1] - 28
    breath.paste(still.crop((0, 1, FRAME[0], waist + 1)), (0, 0))
    return [still, breath, still, glint]


def piece(name, box):
    """One drawing of a sheet cut on its own pixel grid, without margins."""
    im = isolate(name, box).crop(box)
    (px, ox), (py, oy) = fit(im, (PITCH[name],) * 2)
    left, top = ox - px * math.ceil(ox / px), oy - py * math.ceil(oy / py)
    out = cut(im, ((px, left), (py, top)), (math.ceil((im.width - left) / px), math.ceil((im.height - top) / py)))
    if name not in UNTINTED:
        out = fringe(out, outline(name))
    drop_specks(out)
    return out.crop(out.getbbox())


def place(img, size, x, y):
    """The drawing in an empty frame, its left side at x and its base at y."""
    out = Image.new('RGBA', size)
    out.paste(img, (x, y - img.height))
    return out


CRITTERS = ['chicken', 'bird', 'dog', 'owl', 'cat']
CRITTER_FRAME = (56, 48)
CRITTER_VIEWS = {'down': 'critters-front', 'right': 'critters-side', 'up': 'critters-back'}


# Columns of each leg below LEG_TOP and how far its foot goes on the four steps; the far legs come first.
LEG_TOP = 42
LEGS = {'chicken': (((18, 27), (0, 5, 0, 5)), ((30, 40), (0, -5, 0, -5))),
        'owl': (((20, 30), (0, 5, 0, 5)), ((31, 42), (0, -5, 0, -5))),
        'dog': (((17, 25), (0, -3, -6, -3)), ((25, 30), (0, 3, 6, 3)), ((10, 17), (0, 3, 6, 3)), ((30, 38), (0, -3, -6, -3))),
        'cat': (((17, 25), (0, -3, -6, -3)), ((25, 30), (0, 3, 6, 3)), ((10, 17), (0, 3, 6, 3)), ((30, 38), (0, -3, -6, -3)))}


def stroll(name, stand):
    """The walk from the side: the sheet repeats one pose, so each leg swings from its hip and the body dips on the long steps."""
    w, h = stand.size
    out = []
    for k in range(4):
        step = stand.copy()
        for (left, right), _ in LEGS[name]:
            step.paste((0, 0, 0, 0), (left, LEG_TOP, right, h))
        for i, ((left, right), reach) in enumerate(LEGS[name]):
            # on the passing steps the feet that come forward are off the ground
            lift = 1 if k == (1 if i % 2 == 0 else 3) else 0
            leg = Image.new('RGBA', stand.size)
            for y in range(LEG_TOP, h):
                leg.paste(stand.crop((left, y, right, y + 1)), (left + round(reach[k] * (y - LEG_TOP) / (h - 1 - LEG_TOP)), y - lift))
            step.alpha_composite(leg)
        out.append(dip(step, LEG_TOP - 1) if k % 2 == 0 else step)
    return out


def closed(img):
    """Fills the gaps the background left in the outline; the feet, thin and bright, stay as drawn."""
    out, px = img.copy(), img.load()
    w, h = img.size
    for y in range(1, img.getbbox()[3] - 7):
        for x in range(1, w - 1):
            if px[x, y][3] and sum(px[x, y][:3]) > 300 and not all(px[q][3] for q in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))):
                out.putpixel((x, y), MAROON)
    return out


def critters():
    """Four steps per critter and direction, in the order of WALK_CELLS."""
    views = {}
    for way, name in CRITTER_VIEWS.items():
        rows = cells(name, 4, len(CRITTERS))
        views[way] = [flight(name, row) if critter == 'bird' else strip(name, row, row[0], (PITCH[name],) * 2, CRITTER_FRAME, band=(0, 100))
                      for critter, row in zip(CRITTERS, rows)]
    views = {way: [[closed(f) for f in frames] for frames in rows] for way, rows in views.items()}
    views['right'] = [stroll(critter, frames[0]) if critter in LEGS else frames for critter, frames in zip(CRITTERS, views['right'])]
    views['left'] = [flip(frames) for frames in views['right']]
    return [views[way][i] for i in range(len(CRITTERS)) for way in WALK_CELLS]


def flight(name, row):
    """The bird hops off the ground: its drawings keep their place in the cell of the sheet."""
    w, h = CRITTER_FRAME
    column, f, ground = sheet(name).width / 4, PITCH[name], max(b[3] for b in row)
    middle = (min(b[0] - k * column for k, b in enumerate(row)) + max(b[2] - k * column for k, b in enumerate(row))) / 2
    return [place(piece(name, b), CRITTER_FRAME, w // 2 + round((b[0] - k * column - middle) / f), h - round((ground - b[3]) / f))
            for k, b in enumerate(row)]


OBJECTS_EMPTY = [(1, 2), (1, 3), (2, 1), (2, 2), (2, 3)]
DOVE_FRAME = (56, 48)


def dove():
    """Four wing beats with the letter held still: the drawings share their right edge and their place in the cell."""
    row = cells('objects', 4, 3, OBJECTS_EMPTY)[0]
    w, h = DOVE_FRAME
    middle = (min(b[1] for b in row) + max(b[3] for b in row)) / 2
    out = []
    for b in row:
        bird = piece('objects', b)
        out.append(place(bird, DOVE_FRAME, w - 2 - bird.width, h // 2 + round((b[3] - middle) / PITCH['objects'])))
    return out


def lean(img, by):
    """Shears the drawing sideways by `by` px at the top, its base in place."""
    out = Image.new('RGBA', img.size)
    for y in range(img.height):
        out.paste(img.crop((0, y, img.width, y + 1)), (round(by * (img.height - 1 - y) / img.height), y))
    return out


def scarecrow():
    """Still, still, struck, springing back past upright."""
    out = []
    for box in cells('scarecrow', 2, 1)[0]:
        dummy = piece('scarecrow', box)
        pole = dummy.crop((0, dummy.height - 4, dummy.width, dummy.height)).getbbox()
        out.append(place(dummy, FRAME, FRAME[0] // 2 - (pole[0] + pole[2]) // 2, FRAME[1]))
    return [out[0], out[0], out[1], lean(out[0], 4)]


def anvil():
    return piece('objects', cells('objects', 4, 3, OBJECTS_EMPTY)[2][0])


GLYPH = (10, 4, 12, 14)  # right half of the exclamation mark


def markers():
    out = {name: piece('markers', box) for name, box in zip(('quest', 'error', 'permission'), cells('markers', 3, 1)[0])}
    # it is drawn half a pixel off the grid, which leaves its sides grey and uneven
    half = out['quest'].crop(GLYPH)
    half.putdata([INK if max(p[:3]) < 110 else p for p in half.getdata()])
    out['quest'].paste(half, GLYPH[:2])
    out['quest'].paste(half.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (GLYPH[0] - half.width, GLYPH[1]))
    return out


# Project colors as light, mid, dark; blue follows the sheets' own cloth, the rest the project palette
RAMP = {'blue': [(54, 105, 252), (36, 73, 188), (20, 42, 112)], 'yellow': [(250, 220, 80), (220, 172, 40), (150, 110, 20)],
        'red': [(235, 90, 80), (190, 50, 50), (120, 30, 30)], 'black': [(120, 120, 135), (75, 75, 90), (40, 40, 50)],
        'purple': [(185, 120, 225), (135, 72, 182), (85, 40, 120)], 'teal': [(100, 215, 200), (50, 160, 150), (28, 100, 95)],
        'orange': [(250, 160, 70), (215, 110, 35), (140, 65, 20)], 'green': [(130, 215, 105), (72, 160, 60), (40, 100, 35)]}
LINEN = [(205, 190, 165), (160, 140, 112), (105, 88, 70)]
# The two key colors of the sheets (cloth and detail): drawn tones, hue range, brightness range.
KEYS = {'cloth': ([(20, 42, 112), (30, 63, 168), (46, 91, 224), (127, 162, 255)], (.52, .70), (.44, 1)),
        'detail': ([(12, 80, 30), (18, 122, 46), (31, 179, 69), (124, 240, 143)], (.24, .52), (.31, .94))}
KEY_REACH = 95
PATCH_MIN = {'knight': 25, 'alchemist': 25}  # smaller blue patches are glints in the steel and the goggles


def key(p):
    """Which key color a pixel belongs to, or None."""
    hue, sat, val = colorsys.rgb_to_hsv(*(c / 255 for c in p[:3]))
    if not p[3] or sat < .38 or val < .18:
        return None
    for name, (tones, (lo, hi), _) in KEYS.items():
        if lo <= hue <= hi and min(math.dist(p[:3], t) for t in tones) <= KEY_REACH:
            return name
    return None


def patches(keys, corners=True):
    """Connected groups of key pixels, cloth and detail together because they are sewn to each other."""
    seen, out = set(), []
    for start in keys:
        if start in seen:
            continue
        group, stack = [], [start]
        seen.add(start)
        while stack:
            x, y = stack.pop()
            group.append((x, y))
            for n in ((x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if corners or not dx or not dy):
                if n in keys and n not in seen:
                    seen.add(n)
                    stack.append(n)
        out.append(group)
    return out


def shade(ramp, t):
    light, mid, dark = ramp
    a, b, t = (dark, mid, t * 2) if t < .5 else (mid, light, t * 2 - 1)
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


CONTOUR_MAX = 155
POTION = (.72, .86)


def brew(img, dyed, color):
    """The potion in the project color: the only detail of the alchemist that shows from the front."""
    out, px = dyed.copy(), img.load()
    for y in range(img.height):
        for x in range(img.width):
            hue, sat, val = colorsys.rgb_to_hsv(*(c / 255 for c in px[x, y][:3]))
            if px[x, y][3] and POTION[0] <= hue <= POTION[1] and sat > .4 and val > .35:
                out.putpixel((x, y), shade(RAMP[color], (val - .35) / .65) + (255,))
    return out


def soften(img, px, group, cloth, detail):
    """Greyish blue and dark green pixels left between the cloth, its detail and the outline take their shade as well."""
    src = img.load()
    for x, y in {(x + dx, y + dy) for x, y in group for dx in (-1, 0, 1) for dy in (-1, 0, 1)} - set(group):
        if 0 <= x < img.width and 0 <= y < img.height and src[x, y][3]:
            hue, sat, val = colorsys.rgb_to_hsv(*(c / 255 for c in src[x, y][:3]))
            if .5 <= hue <= .74 and sat > .25 and val > .25:
                px[x, y] = shade(cloth, min(1, max(0, (val - .44) / .56))) + (255,)
            elif .24 < hue < .5 and sat > .15 and val < .4:
                px[x, y] = detail[2] + (255,)


def dye(img, outfit, color, role=None):
    """Sessions wear the whole outfit in the project color with a darker detail; workers linen with the detail in it."""
    ramps = {'full': (RAMP[color], [tuple(int(c * .72) for c in tone) for tone in RAMP[color]]),
             'trim': (LINEN, RAMP[color])}[outfit]
    ramp = dict(zip(KEYS, ramps))
    out = img.copy()
    px = out.load()
    keys = {(x, y): k for y in range(img.height) for x in range(img.width) if (k := key(px[x, y]))}
    for group in patches(keys, corners=role != 'knight'):
        if role == 'alchemist' and max(y for _, y in group) > img.height // 2:
            glint = 1
        else:
            glint = PATCH_MIN.get(role, 1)
        lit = sum(max(px[q][:3]) > 150 for q in group)
        if all(keys[q] == 'cloth' for q in group) and (len(group) < glint or lit * 10 < len(group)):
            continue
        for q in group:
            lo, hi = KEYS[keys[q]][2]
            t = (max(px[q][:3]) / 255 - lo) / (hi - lo)
            px[q] = shade(ramp[keys[q]], min(1, max(0, t))) + (255,)
        if role not in PATCH_MIN:
            soften(img, px, group, ramp['cloth'], ramp['detail'])
    contour(img, px)
    return brew(img, out, color) if role == 'alchemist' and outfit == 'trim' else out


def contour(img, px):
    """The outline of the cloth is a dark blue: dyed it would vanish in the light colors, so it takes the ink of the rest."""
    src, solid = img.load(), img.getchannel('A').load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            violet = r > g and 1.3 * r < b < 190  # the blue of a thin outline mixed with the background
            if a and (violet or b < CONTOUR_MAX and px[x, y] != src[x, y]) and not all(
                    0 <= i < w and (j >= h or 0 <= j and solid[i, j]) for i in (x - 1, x, x + 1) for j in (y - 1, y, y + 1)):
                px[x, y] = INK


BLOCK_COLS = 8
# Row and column of each strip in a color block; must match WALK_CELL and ACTION_CELLS in client/src/game/themes/village16.ts.
WALK_CELLS = {'down': (0, 0), 'right': (0, 4), 'up': (1, 0), 'left': (1, 4)}
ACTION_CELLS = {
    'carpenter': {'saw': (2, 0), 'pin': (2, 4)},
    'blacksmith': {'hammer': (2, 0), 'pin': (2, 4)},
    'alchemist': {'stir': (2, 0), 'pin': (2, 4)},
    'mage': {'cast': (2, 0), 'pin': (2, 4)},
    'sage': {'gaze': (2, 0), 'pin': (2, 4)},
    'knight': {'slash-right': (2, 0), 'pin': (2, 4), 'slash-left': (3, 0)},
    'writer': {'write': (2, 0), 'pin': (2, 4)},
    'peasant': {'saw': (2, 0), 'pin': (2, 4), 'hammer': (3, 0), 'stir': (3, 4), 'write': (4, 0), 'cast': (4, 4)},
    'baker': {'bake': (2, 0), 'pin': (2, 4)},
    'merchant': {'sell': (2, 0), 'pin': (2, 4)},
    'gravedigger': {'dig': (2, 0), 'pin': (2, 4)},
    'farmer': {'farm': (2, 0), 'pin': (2, 4)},
}


def paste_strip(out, frames, x, y):
    for k, f in enumerate(frames):
        alpha = f.getchannel('A')
        if any(alpha.crop(edge).getbbox() for edge in ((0, 0, f.width, 1), (0, 0, 1, f.height), (f.width - 1, 0, f.width, f.height))):
            raise ValueError(f'frame {k + 1}: the drawing touches the top or a side of its cell and would bleed into the next one')
        out.paste(f, (x + k * f.width, y))


def role_sheet(role, strips):
    """One block per color going down, in RAMP order: the workers' trims on the left, the sessions' full outfits on the right."""
    w, h = frame(role)
    spots = {**WALK_CELLS, **ACTION_CELLS[role]}
    rows = max(row for row, _ in spots.values()) + 1
    out = Image.new('RGBA', (2 * BLOCK_COLS * w, len(RAMP) * rows * h))
    for side, outfit in enumerate(('trim', 'full')):
        for block, color in enumerate(RAMP):
            for name, (row, col) in spots.items():
                paste_strip(out, [dye(f, outfit, color, role) for f in strips[name]], (side * BLOCK_COLS + col) * w, (block * rows + row) * h)
    return out


def row_sheet(rows):
    """Strips of equal frames, one per row."""
    w, h = rows[0][0].size
    out = Image.new('RGBA', (w * len(rows[0]), h * len(rows)))
    for i, frames in enumerate(rows):
        paste_strip(out, frames, 0, i * h)
    return out
