"""Cuts the character sheets in source/characters/ into strips at double density (2 px per screen px), feet aligned."""
import collections
import colorsys
import math
import os

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat

from village_map import drop_specks

SRC = os.path.dirname(os.path.abspath(__file__)) + '/source/characters/'
FRAME = (80, 96)
WIDE_FRAME = {'knight': (96, 112)}  # room for the thrust and the raised sword
PEASANT_H = 88
# Heights measured on one sheet with every role side by side; they set each role's size against the peasant's.
REF_H = {'peasant': 277, 'carpenter': 265, 'blacksmith': 269, 'alchemist': 273, 'mage': 295, 'sage': 271,
         'knight': 295, 'writer': 277, 'king': 287}
ROLES = ['carpenter', 'blacksmith', 'alchemist', 'mage', 'sage', 'knight', 'writer', 'peasant']
ACTION = {'carpenter': 'saw', 'blacksmith': 'hammer', 'alchemist': 'stir', 'mage': 'cast', 'sage': 'gaze', 'knight': 'slash-right',
          'writer': 'write'}
MAGENTA = (255, 0, 255)
PALETTE = 96

_sheets = {}


def is_bg(p):
    # the purple potion and the king's robe are not background; pink blends on the edges are
    r, g, b = p
    return r > 150 and b > 90 and g < 0.55 * min(r, b) and r > 0.92 * b or r > 220 and b > 90 and g < 0.8 * b


def is_fringe(p):
    r, g, b = p
    return min(r, b) > 45 and abs(r - b) < 60 and g < 0.55 * min(r, b)


def sheet(name):
    """The sheet with its background flattened to pure magenta, so frames can be compared pixel by pixel."""
    if name not in _sheets:
        im = Image.open(SRC + name + '.jpeg').convert('RGB')
        im.putdata([MAGENTA if is_bg(p) else p for p in im.getdata()])
        # the outline blends into the background over a couple of pixels
        near_bg = ink(im).filter(ImageFilter.MinFilter(5))
        im.putdata([MAGENTA if not inside and is_fringe(p) else p for p, inside in zip(im.getdata(), near_bg.getdata())])
        if name == 'writer':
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


def downscale(c, size, f):
    """Each f x f block takes its most common tone, never a blend; the dark outline wins from a third of the block."""
    out = Image.new('RGBA', size)
    src, px = c.load(), out.load()
    for y in range(size[1]):
        for x in range(size[0]):
            block = [src[xx, yy] for yy in range(int(y * f), int((y + 1) * f)) for xx in range(int(x * f), int((x + 1) * f))]
            fg = [p for p in block if p != MAGENTA]
            if len(fg) * 2 < len(block):
                continue
            dark = [p for p in fg if sum(p) < 150]
            pick = dark if len(dark) * 3 >= len(fg) and len(fg) > 3 else fg
            px[x, y] = collections.Counter(pick).most_common(1)[0][0] + (255,)
    return drop_specks(out)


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


def strip(name, boxes, ref_box, f, size=FRAME):
    """Cuts the boxes on the grid of the reference drawing: its feet on the last row and its face in the middle."""
    ref = isolate(name, ref_box)
    x0, y0, x1, y1 = ref_box
    face = ink(ref).crop((x0, y0 + (y1 - y0) * 30 // 100, x1, y0 + (y1 - y0) * 42 // 100)).getbbox()
    left = round(x0 + (face[0] + face[2]) / 2 - size[0] * f / 2)
    top = round(y1 - size[1] * f)
    out = []
    for box in boxes:
        im = isolate(name, box)
        dx, dy = head_shift(ref, ref_box, im, box)
        window = (left + dx, top + dy, left + dx + int(size[0] * f) + 1, top + dy + int(size[1] * f) + 1)
        canvas = Image.new('RGB', (window[2] - window[0], window[3] - window[1]), MAGENTA)
        canvas.paste(im, (-window[0], -window[1]))
        cut = downscale(canvas, size, f)
        edge = cut.getbbox()
        if edge is None or edge[0] == 0 or edge[1] == 0 or edge[2] == size[0]:
            raise ValueError(f'{name}: the drawing at {box} does not fit in a {size} frame')
        out.append(cut)
    return out


def frame(role):
    return WIDE_FRAME.get(role, FRAME)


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
        blue = [y for y in range(img.height - 24, img.height) if px[x, y][3] and px[x, y][2] > 150 and px[x, y][2] > 2 * px[x, y][0]]
        for y in blue[-2:]:
            out.putpixel((x, y), (31, 179, 69, 255) if y == blue[-1] else (18, 122, 46, 255))
    return out


# Where the hammer lands on the bar: the sheet's own sparks blend into the background and are lost in the cut.
SPARKS = [(24, 70), (20, 64), (27, 63), (17, 72), (54, 70), (58, 64), (51, 62), (61, 71)]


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


def dip(img, waist, by=2):
    """The upper body sinks on the frames where both feet are apart."""
    out = img.copy()
    out.paste((0, 0, 0, 0), (0, 0, img.width, waist))
    top = Image.new('RGBA', img.size)
    top.paste(img.crop((0, 0, img.width, waist)), (0, by))
    out.alpha_composite(top)
    return out


FLASK = (32, 73, 44, 87)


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
    left_leg, right_leg = (33, h - 13, 46, h), (50, h - 13, 63, h)
    a = swing(swing(stand, sword_arm, 2), left_leg, -5)
    b = swing(swing(stand, sword_arm, -3), right_leg, -5)
    return [a, stand, b, stand]


# Free forearms seen from the front and from behind: outer columns of each side, counted from the frame's middle.
ARMS = {'peasant': (13, 14), 'carpenter': (13, 14), 'blacksmith': (13, 14), 'alchemist': (13, 14), 'mage': (13, None), 'writer': (13, 14)}
WAIST = {'peasant': 22, 'carpenter': 16, 'blacksmith': 18, 'alchemist': 16, 'mage': 10, 'sage': 10, 'knight': 14, 'writer': 20}
SWINGS = ('peasant', 'carpenter', 'blacksmith', 'alchemist', 'writer')


def walk(role, s):
    """Rebuilds the walk from the sheet's poses: each arm swings against its leg and the body dips on every step."""
    w, h = frame(role)
    waist = h - WAIST[role]
    if role in SWINGS:
        ahead, hang, step, middle = s['right']
        s['right'] = [ahead, middle, with_legs(hang, step, (0, waist, w, h)), middle]
        if role == 'alchemist':
            s['right'] = [with_flask(f, hang) for f in s['right']]
    if role == 'knight':
        s['down'] = march(s['down'][1], (0, h - 34, 32, h))
        s['up'] = march(s['up'][1], (63, h - 34, w, h - 3))
    for d in ('down', 'up'):
        for k, side in ((0, 1), (2, -1)):
            if role in ARMS:
                left, right = ARMS[role]
                top, bottom = h - 34, h - 16
                s[d][k] = swing(s[d][k], (0, top, w // 2 - left, bottom), 2 * side if side > 0 else -3)
                if right is not None:
                    s[d][k] = swing(s[d][k], (w // 2 + right, top, w, bottom), 2 if side < 0 else -3)
    for d in ('down', 'right', 'up'):
        s[d] = [dip(f, waist) if k % 2 == 0 else f for k, f in enumerate(s[d])]
    return s


# Outline of hand, handle and blade on the frame where the saw rests on the wood.
SAW = {'carpenter': [(22, 60), (27, 58), (33, 60), (36, 64), (50, 75), (50, 84), (45, 84), (28, 73), (24, 71), (22, 66)],
       'peasant': [(23, 60), (28, 58), (33, 59), (37, 64), (50, 75), (50, 83), (45, 83), (30, 73), (25, 71), (23, 67)]}
SLEEVE = (0, 0, 29, 67)  # what the hand uncovers here is sleeve, not the bench of the raised frame
STROKE = [(0, 0), (2, 1), (4, 3), (2, 1)]
INK = (35, 22, 45, 255)


def sawing(role, frames):
    """Slides the saw along its blade, away from the sleeve; the sheets lift it like a hammer instead."""
    raised, cut = frames[:2]
    mask = Image.new('L', FRAME)
    ImageDraw.Draw(mask).polygon(SAW[role], fill=255)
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
QUILL = [(17, 45), (24, 45), (33, 58), (37, 63), (35, 70), (24, 70), (23, 63), (17, 54)]
LINE = [(0, 0), (3, 1), (6, 0), (9, 1)]
LINE_X, LINE_Y = 28, 71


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
        for x in range(26):
            if mask.getpixel((x, y)) and y < 64:
                rest.putpixel((x, y), (46, 91, 224, 255) if y > 58 else (0, 0, 0, 0))
    px = rest.load()
    for q in [(x, y) for y in range(58, 64) for x in range(26) if mask.getpixel((x, y)) and px[x, y][3] and not (px[x, y - 1][3] and px[x - 1, y][3])]:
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
        for d in ('down', 'up'):
            stand, step = s[d][1], s[d][2]
            s[d][2:] = [with_legs(stand, step, (22, h - 10, 59, h)), stand]
    if role == 'knight':
        s['up'][1] = with_legs(s['up'][0], s['up'][1], (w // 2 - 15, h - 12, w // 2 + 15, h))
        guard, step = s['right'][1], s['right'][2]
        shield = Image.new('RGBA', (w, h))
        shield.paste(guard.crop((w // 2, 0, w, h - 20)), (w // 2, 0))
        shield.alpha_composite(step)
        s['right'][0], s['right'][2] = shield, with_legs(guard, step, (0, h - 20, w, h))
    if 'hammer' in s:
        s['hammer'][2] = sparks(s['hammer'][2])
    if role == 'sage':
        s['up'] = [s['up'][0], hem(s['up'][1]), s['up'][2], hem(s['up'][3])]
        s['pin'] = [hem(f) for f in s['pin']]
    return s


def person(role):
    """Every strip of a role: the walk in four directions, its trade and reading the notice board."""
    size = frame(role)
    count = 4 if role == 'peasant' else 5
    rows = cells(role, 4, count, empty=[(count - 1, 2), (count - 1, 3)])
    front, side, back = rows[:3]
    f = (front[0][3] - front[0][1]) / (PEASANT_H * REF_H[role] / REF_H['peasant'])
    out = {'down': strip(role, front, front[1], f, size), 'right': strip(role, side, side[1], f, size), 'up': strip(role, back, back[1], f, size)}
    if role in ACTION:
        out[ACTION[role]] = strip(role, rows[3], front[1], f, size)
    read, reach = strip(role, rows[-1][:2], back[1], f, size)
    out['pin'] = [read, read, reach, reach]
    if role == 'knight':
        strike = cells('knight-strike', 4, 1)[0]
        # shoulders and feet are level on both sheets, so the first frame without its raised sword sets the scale
        scale = (strike[3][3] - strike[3][1]) / ((back[1][3] - back[1][1]) / f)
        out['slash-up'] = strip('knight-strike', strike, strike[3], scale, size)
        out['slash-left'] = flip(out['slash-right'])
    if role == 'peasant':
        out.update(peasant_trades())
    out = steady(role, out)
    if 'saw' in out:
        out['saw'] = sawing(role, out['saw'])
    if role == 'writer':
        out['write'] = writing(out['write'])
    out = walk(role, out)
    out['left'] = flip(out['right'])
    return out


def peasant_trades():
    """Sessions are peasants that work at any trade; the hammer comes from a sheet where it lands in front of him."""
    out = {}
    rows = cells('peasant-work', 4, 5)
    stand = rows[1][1]
    f = (stand[3] - stand[1]) / PEASANT_H
    for trade, row in zip(('saw', None, 'stir', 'write', 'cast'), rows):
        if trade:
            out[trade] = strip('peasant-work', row, stand, f)
    row = cells('peasant-hammer', 4, 5)[1]
    out['hammer'] = strip('peasant-hammer', row, row[2], (row[2][3] - row[2][1]) / PEASANT_H)
    return out


def king():
    """The king standing: he breathes in on the second frame and his scepter glints on the last."""
    row = cells('king', 4, 1)[0]
    f = (row[0][3] - row[0][1]) / (PEASANT_H * REF_H['king'] / REF_H['peasant'])
    still, _, _, glint = strip('king', row, row[0], f)
    breath = Image.new('RGBA', FRAME)
    waist = FRAME[1] - 36
    breath.paste(still.crop((0, waist, FRAME[0], FRAME[1])), (0, waist))
    breath.paste(still.crop((0, 2, FRAME[0], waist + 2)), (0, 0))
    return [still, breath, still, glint]


CRITTERS = {'chicken': 40, 'bird': 32, 'dog': 44, 'owl': 42, 'cat': 42}
CRITTER_FRAME = (56, 48)


def critters():
    """Four steps per critter, facing left because the client flips the ones that walk right."""
    out = {}
    pitch = sheet('critters').width / 4
    w, h = CRITTER_FRAME
    for (name, height), row in zip(CRITTERS.items(), cells('critters', 4, len(CRITTERS))):
        f = (row[0][3] - row[0][1]) / height
        ground = max(b[3] for b in row)
        # the drawings keep their place in the grid, so one window per row holds head and feet still
        middle = (min(b[0] - k * pitch for k, b in enumerate(row)) + max(b[2] - k * pitch for k, b in enumerate(row))) / 2
        frames = [downscale(window('critters', b, round(k * pitch + middle - w * f / 2), round(ground - h * f), (w, h), f), (w, h), f)
                  for k, b in enumerate(row)]
        out[name] = flip(frames)
    return out


def window(name, box, left, top, size, f):
    """A size x f crop of the sheet from (left, top) that only shows the drawing in `box`."""
    canvas = Image.new('RGB', (int(size[0] * f) + 1, int(size[1] * f) + 1), MAGENTA)
    canvas.paste(sheet(name).crop(box), (box[0] - left, box[1] - top))
    return canvas


OBJECTS_EMPTY = [(1, 2), (1, 3), (2, 1), (2, 2), (2, 3)]
DOVE_FRAME = (64, 64)
DOVE_W = 60


def dove():
    """Four wing beats with the letter held still: the drawings share their right edge and their place in the cell."""
    row = cells('objects', 4, 3, OBJECTS_EMPTY)[0]
    f = max(b[2] - b[0] for b in row) / DOVE_W
    w, h = DOVE_FRAME
    top = round((min(b[1] for b in row) + max(b[3] for b in row)) / 2 - h * f / 2)
    return [downscale(window('objects', b, round(b[2] - (w - 2) * f), top, DOVE_FRAME, f), DOVE_FRAME, f) for b in row]


SCARECROW_H = 94


def lean(img, by):
    """Shears the drawing sideways by `by` px at the top, its base in place."""
    out = Image.new('RGBA', img.size)
    for y in range(img.height):
        out.paste(img.crop((0, y, img.width, y + 1)), (round(by * (img.height - 1 - y) / img.height), y))
    return out


def scarecrow():
    """Still, still, struck, springing back past upright."""
    still, struck = cells('scarecrow', 2, 1)[0]
    f = (still[3] - still[1]) / SCARECROW_H
    out = []
    for k, (x0, y0, x1, y1) in enumerate((still, struck)):
        pole = ink(sheet('scarecrow')).crop((x0, y1 - 40, x1, y1)).getbbox()
        # the struck one sits 1 px to the right so its hand clears the edge of the cell
        left = round(x0 + (pole[0] + pole[2]) / 2 - (FRAME[0] / 2 + k) * f)
        out.append(downscale(window('scarecrow', (x0, y0, x1, y1), left, round(y1 - FRAME[1] * f), FRAME, f), FRAME, f))
    return [out[0], out[0], out[1], lean(out[0], 5)]


ANVIL_H = 34


def anvil():
    box = cells('objects', 4, 3, OBJECTS_EMPTY)[2][0]
    f = (box[3] - box[1]) / ANVIL_H
    size = (round((box[2] - box[0]) / f), ANVIL_H)
    return downscale(window('objects', box, box[0], box[1], size, f), size, f)


MARKER_H = 44


def markers():
    out = {}
    for name, box in zip(('quest', 'error', 'permission'), cells('markers', 3, 1)[0]):
        f = (box[3] - box[1]) / MARKER_H
        size = (round((box[2] - box[0]) / f), MARKER_H)
        out[name] = downscale(window('markers', box, box[0], box[1], size, f), size, f)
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


POTION = (.72, .86)


def brew(img, color):
    """The potion in the project color: the only detail of the alchemist that shows from the front."""
    out = img.copy()
    px = out.load()
    for y in range(img.height):
        for x in range(img.width):
            hue, sat, val = colorsys.rgb_to_hsv(*(c / 255 for c in px[x, y][:3]))
            if px[x, y][3] and POTION[0] <= hue <= POTION[1] and sat > .4 and val > .35:
                px[x, y] = shade(RAMP[color], (val - .35) / .65) + (255,)
    return out


def soften(img, px, group, ramp):
    """Greyish blue pixels left between the cloth and its outline take the cloth's shade as well."""
    src = img.load()
    for x, y in {(x + dx, y + dy) for x, y in group for dx in (-1, 0, 1) for dy in (-1, 0, 1)} - set(group):
        if 0 <= x < img.width and 0 <= y < img.height and src[x, y][3]:
            hue, sat, val = colorsys.rgb_to_hsv(*(c / 255 for c in src[x, y][:3]))
            if .5 <= hue <= .74 and sat > .25 and val > .25:
                px[x, y] = shade(ramp, min(1, max(0, (val - .44) / .56))) + (255,)


def dye(img, outfit, color, role=None):
    """Sessions wear the whole outfit in the project color with a darker detail; workers linen with the detail in it."""
    if role == 'alchemist' and outfit == 'trim':
        img = brew(img, color)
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
            soften(img, px, group, ramp['cloth'])
    return out


SHEET_COLS = 8
# Row and column of each strip in a color block; must match WALK_CELL and ACTION_CELLS in client/src/game/themes/village16.ts.
WALK_CELLS = {'down': (0, 0), 'right': (0, 4), 'up': (1, 0), 'left': (1, 4)}
ACTION_CELLS = {
    'carpenter': {'saw': (2, 0), 'pin': (2, 4)},
    'blacksmith': {'hammer': (2, 0), 'pin': (2, 4)},
    'alchemist': {'stir': (2, 0), 'pin': (2, 4)},
    'mage': {'cast': (2, 0), 'pin': (2, 4)},
    'sage': {'gaze': (2, 0), 'pin': (2, 4)},
    'knight': {'slash-right': (2, 0), 'pin': (2, 4), 'slash-left': (3, 0), 'slash-up': (3, 4)},
    'writer': {'write': (2, 0), 'pin': (2, 4)},
    'peasant': {'saw': (2, 0), 'pin': (2, 4), 'hammer': (3, 0), 'stir': (3, 4), 'write': (4, 0), 'cast': (4, 4)},
}


def paste_strip(out, frames, x, y):
    for k, f in enumerate(frames):
        alpha = f.getchannel('A')
        if any(alpha.crop(edge).getbbox() for edge in ((0, 0, f.width, 1), (0, 0, 1, f.height), (f.width - 1, 0, f.width, f.height))):
            raise ValueError(f'frame {k + 1}: the drawing touches the top or a side of its cell and would bleed into the next one')
        out.paste(f, (x + k * f.width, y))


def role_sheet(role):
    """One block per color: the workers' trims first, then the sessions' full outfits, in RAMP order."""
    w, h = frame(role)
    spots = {**WALK_CELLS, **ACTION_CELLS[role]}
    rows = max(row for row, _ in spots.values()) + 1
    strips = person(role)
    out = Image.new('RGBA', (SHEET_COLS * w, 2 * len(RAMP) * rows * h))
    for block, (outfit, color) in enumerate((o, c) for o in ('trim', 'full') for c in RAMP):
        for name, (row, col) in spots.items():
            paste_strip(out, [dye(f, outfit, color, role) for f in strips[name]], col * w, (block * rows + row) * h)
    return out


def row_sheet(rows):
    """Strips of equal frames, one per row."""
    w, h = rows[0][0].size
    out = Image.new('RGBA', (w * len(rows[0]), h * len(rows)))
    for i, frames in enumerate(rows):
        paste_strip(out, frames, 0, i * h)
    return out
