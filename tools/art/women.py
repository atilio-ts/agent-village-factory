"""Cuts the women from their sheets. The knight has one sheet for both bodies."""
import collections
import colorsys

from PIL import Image, ImageDraw

import characters as c

ROLES = [role for role in c.ROLES if role != 'knight']
SKIRTS = ('peasant', 'writer')
BRAIDS = ('peasant', 'blacksmith')
LILAC = ('alchemist', 'sage')  # their potion and crystal ball are near the pink of the background
EYE = (42, 18, 30, 255)
CLOTH = (30, 63, 168, 255)
CLEAR = (0, 0, 0, 0)


# --- walk ---

def swing(img, box, d):
    """The forearm moves; the skirt behind it, on the last rows of the box, stays."""
    x0, _, x1, y1 = box
    out = c.swing(img, box, d)
    keep = (x0, y1 + min(d, 0), x1, y1 + max(d, 0))
    out.paste(CLEAR, keep)
    out.paste(img.crop(keep), keep[:2])
    return out


def area(points):
    """An outline given on the grid of the drawing, 42x52 with the feet on the last row; a frame is half as large again."""
    mask = Image.new('L', c.FRAME)
    ImageDraw.Draw(mask).polygon([(c.FRAME[0] / 2 + (x - 21) * 1.5, c.FRAME[1] - (52 - y) * 1.5) for x, y in points], fill=255)
    return mask


# The near arm seen from the side, hanging and ahead, and the column where the chest begins.
HANG = area([(14, 30), (20, 30), (20, 36), (18, 39), (18, 42), (12, 42), (12, 33)])
AHEAD = area([(20, 31), (24, 34), (31, 33), (31, 42), (23, 42), (20, 39)])
CHEST = 31


def is_hair(p):
    return p[3] and p[0] > 100 and p[0] > 1.5 * p[1] and p[0] > 2 * p[2]


def side(role, drawn):
    """One torso for the four steps, its back from the fourth pose and its chest from the second."""
    ahead_step, hang, back_step, ahead = drawn
    w, h = c.FRAME
    waist = h - c.WAIST[role]
    body = c.with_legs(ahead, hang, (CHEST, h - 34, w, waist))
    front, back, middle = body.copy(), body.copy(), body.copy()
    front.paste(ahead, mask=AHEAD)
    back.paste(hang, mask=HANG)
    p, arm = hang.load(), HANG.load()

    def braid(x, y):
        # it hangs over the shoulder and stays with the head
        return role in BRAIDS and y < 58 and any(is_hair(p[i, j]) for i in (x - 1, x, x + 1) for j in (y - 1, y, y + 1))
    for y in range(h):
        for x in range(w - 6):
            if arm[x, y] and p[x, y][3] and not braid(x, y):
                middle.putpixel((x + (3 if y < 51 else 4 if y < 56 else 6), y), p[x, y])
    legs = (0, waist, w, h)
    out = [c.with_legs(front, ahead_step, legs), middle, c.with_legs(back, back_step, legs), middle]
    if role == 'alchemist':
        out = [c.with_flask(f, hang) for f in out]
    return [c.dip(f, waist) if k % 2 == 0 else f for k, f in enumerate(out)]


# --- tones ---

def is_pink(p):
    hue, sat, val = colorsys.rgb_to_hsv(*(v / 255 for v in p[:3]))
    return p[3] and .78 < hue < .955 and sat > .35 and val > .28 and p[2] > .5 * p[0]


def dark_eyes(img):
    """Eyes in one tone: some sheets paint them navy or dark green, and the dye would take them for cloth."""
    x0, y0, x1, y1 = img.getbbox()
    h, out, px = y1 - y0, img.copy(), img.load()
    band = range(y0 + h * 22 // 100, y0 + h * 50 // 100)
    dark = {(x, y): 1 for y in band for x in range(x0 + 1, x1 - 1) if px[x, y][3] and sum(px[x, y][:3]) < 300}
    for group in c.patches(dark, corners=False):
        xs, ys = [x for x, _ in group], [y for _, y in group]
        if max(xs) - min(xs) > 2 or not 3 <= max(ys) - min(ys) + 1 <= 7:
            continue
        around = {(x + dx, y + dy) for x, y in group for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))} - set(group)
        skin = collections.Counter(px[q] for q in around if c.is_skin(px[q]))
        if skin.total() * 10 < len(around) * 7:
            continue
        for q in group:
            out.putpixel(q, EYE)
        for q in around:
            if not c.is_skin(px[q]) and sum(px[q][:3]) >= 300:
                out.putpixel(q, skin.most_common(1)[0][0])
    return out


def clean(role, name, img):
    out = img.copy()
    px = out.load()
    if role in SKIRTS and name in ('saw', 'write'):
        # the hem under the table is all shadow, and the dye skips cloth without a lit pixel
        for y in range(out.height - 20, out.height):
            for x in range(out.width):
                if c.key(px[x, y]) == 'cloth' and max(px[x, y][:3]) <= 150:
                    px[x, y] = CLOTH
    if name not in ('up', 'pin'):
        out = dark_eyes(out)
    if role in LILAC or name == 'stir':
        return out
    out.putdata([c.INK if is_pink(p) else p for p in out.getdata()])
    return out


# --- the peasant's head: every sheet cuts her face differently, so all her front views share one ---

HEAD, EARS = 30, 24  # rows from the top of the hair to the chin, and to the ears, where the braids begin
SIDES = ((1, 0), (-1, 0), (0, 1), (0, -1))


def at(img, x, y):
    return img.getpixel((x, y)) if 0 <= x < img.width and 0 <= y < img.height else CLEAR


def outlined(img, rows):
    """One row of ink, never two, around the silhouette inside `rows`."""
    out = img.copy()
    edge = {(x, y) for y in rows for x in range(img.width) if at(img, x, y)[3] and not all(at(img, x + i, y + j)[3] for i, j in SIDES)}
    for q in edge:
        out.putpixel(q, c.INK)
    for x, y in edge:
        for i in (1, -1):
            behind, inner = at(img, x + i, y), at(img, x + 2 * i, y)
            if not at(img, x - i, y)[3] and (x + i, y) not in edge and behind[3] and sum(behind[:3]) < 170 and inner[3] and sum(inner[:3]) >= 170:
                out.putpixel((x + i, y), inner)
    return out


def eye_pixels(img):
    return [(x, y) for y in range(img.height) for x in range(img.width) if at(img, x, y) == EYE]


def draw_eye(img, x, y):
    """Two columns by four rows, with clean skin around."""
    skin = at(img, x - 2, y + 1)
    for j in range(y - 1, y + 5):
        for i in range(x - 1, x + 3):
            img.putpixel((i, j), EYE if x <= i <= x + 1 and y <= j < y + 4 else skin)


def front_head(stir):
    """The left half of the head on the cauldron sheet, the only one drawn on an exact grid, and its mirror."""
    top, eyes = stir.getbbox()[1], eye_pixels(stir)
    left, right, first = min(x for x, _ in eyes), max(x for x, _ in eyes), min(y for _, y in eyes)
    face = [x for x in range(stir.width) if c.is_skin(at(stir, x, top + EARS - 3))]
    out = Image.new('RGBA', stir.size)
    for y in range(top, top + HEAD):
        for x in range((left + right) // 2 + 1):
            if y < top + EARS or x >= min(face) + 4:  # the braids stay with each body
                out.putpixel((x, y), at(stir, x, y))
        for x in range((left + right) // 2 + 1, stir.width):
            out.putpixel((x, y), at(out, left + right - x, y))
    out = outlined(out, range(top, top + EARS))
    draw_eye(out, left, first)
    draw_eye(out, right - 1, first)
    return out


def place_of(head, img):
    """The shift that lays the shared head on the one of the frame."""
    x0, y0, x1, _ = head.getbbox()

    def miss(shift):
        total = 0
        for y in range(y0, y0 + EARS):
            for x in range(x0, x1):
                a, b = at(head, x, y), at(img, x + shift[0], y + shift[1])
                total += 400 if bool(a[3]) != bool(b[3]) else sum(abs(p - q) for p, q in zip(a[:3], b[:3])) if a[3] else 0
        return total
    return min(((dx, dy) for dy in range(-6, 7) for dx in range(-5, 6)), key=miss)


def wear(head, img, dx, dy, still=None):
    """The frame with the shared head; on its sides, what differs from `still` is a raised tool and stays on top."""
    x0, y0, x1, _ = head.getbbox()
    x0, x1, rows = x0 + dx, x1 + dx, range(max(0, y0 + dy - 2), y0 + dy + EARS)
    out = img.copy()
    out.paste(CLEAR, (x0 - 1, rows.start, x1 + 1, rows.stop))
    moved = Image.new('RGBA', img.size)
    moved.paste(head, (dx, dy))
    out.alpha_composite(moved)
    for y in rows if still else ():
        for x in (*range(x0 - 1, x0 + 3), *range(x1 - 3, x1 + 1)):
            if at(img, x, y)[3] and at(img, x, y) != at(still, x, y):
                out.putpixel((x, y), at(img, x, y))
    return out


def side_head(img):
    top, eyes = img.getbbox()[1], eye_pixels(img)
    out = outlined(img, range(top, top + HEAD))
    draw_eye(out, max(x for x, _ in eyes) - 1, min(y for _, y in eyes))
    return out


LOWERED = {'hammer': 2, 'cast': 0}  # the frame whose tool is away from the head


def one_head(s):
    head = front_head(s['stir'][1])
    for name in ('down', 'saw', 'hammer', 'stir', 'write', 'cast'):
        rest = s[name][LOWERED.get(name, 1)]
        dx, dy = place_of(head, rest)
        s[name] = [wear(head, f, dx, dy + (name == 'down' and k % 2 == 0), rest if name in LOWERED and f is not rest else None)
                   for k, f in enumerate(s[name])]
    s['right'] = [side_head(f) for f in s['right']]
    for name in ('up', 'pin'):
        s[name] = [outlined(f, range(f.getbbox()[1], f.getbbox()[1] + EARS - 2)) for f in s[name]]


def person(role):
    """The walk in four directions, its trade and reading the notice board."""
    out = c.poses(role, '-woman')
    drawn = out['right']
    out = c.walk(role, out, swing)
    if role in c.SWINGS:
        out['right'] = side(role, drawn)
    out = {name: [clean(role, name, f) for f in c.grounded(frames)] for name, frames in out.items()}
    if 'hammer' in out:
        out['hammer'][3] = out['hammer'][1]  # the same pose, drawn twice with another jaw
    if role == 'peasant':
        one_head(out)
    out['left'] = c.flip(out['right'])
    return out
