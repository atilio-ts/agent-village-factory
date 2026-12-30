"""Builds the village16 theme into client/public/assets/themes/village16/: the village map (village_map.py), the
characters and objects (characters.py, women.py for the women and trades.py for the last trades), both cut from the generated sheets, and the aura, drawn here."""
import json
import os

from PIL import Image, ImageDraw

import characters
import trades
import village_map
import women

ART = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(ART + '/../..')
OUT = ROOT + '/client/public/assets/themes/village16'

AURA_FRAME = (68, 80)
AURA_SPARKS = [[(10, 50), (55, 34), (21, 19), (47, 61)], [(13, 40), (52, 24), (24, 10), (44, 51)]]


def aura_sheet():
    """Soft glow with a gold ring at the feet; the sparkles rise between the two frames."""
    frames = []
    for k, sparks in enumerate(AURA_SPARKS):
        f = Image.new('RGBA', AURA_FRAME)
        d = ImageDraw.Draw(f)
        d.ellipse((4, 4, 63, 74), fill=(250, 230, 120, 26 + 10 * k))
        d.ellipse((5, 62, 62, 78), outline=(255, 226, 96, 200 + 40 * k), width=1)
        d.ellipse((9, 65, 58, 75), outline=(255, 246, 180, 120), width=1)
        for x, y in sparks:
            d.rectangle((x - 3, y, x + 3, y), fill=(255, 214, 80, 170))
            d.rectangle((x, y - 3, x, y + 3), fill=(255, 214, 80, 170))
            d.rectangle((x - 1, y - 1, x + 1, y + 1), fill=(255, 250, 200, 255))
        frames.append(f)
    return characters.row_sheet([frames])


def main():
    for folder in ('chars', 'front'):
        os.makedirs(f'{OUT}/{folder}', exist_ok=True)
    village = village_map.compose()
    layout = village_map.layout(village)
    images = {'village': village['village'], 'aura': aura_sheet(), 'anvil': characters.anvil(), **characters.markers(),
              'king': characters.row_sheet([characters.king()]), 'dove': characters.row_sheet([characters.dove()]),
              'scarecrow': characters.row_sheet([characters.scarecrow()]),
              'critters': characters.row_sheet(characters.critters())}
    for name, piece in village['front'].items():
        images['front/' + name] = piece['image']
    for role in characters.ROLES:
        images['chars/' + role] = characters.role_sheet(role, characters.person(role))
    for role in women.ROLES:
        images[f'chars/{role}-woman'] = characters.role_sheet(role, women.person(role))
    for name, role, strips in trades.everyone():
        images['chars/' + name] = characters.role_sheet(role, strips)
    for name, image in images.items():
        image.save(f'{OUT}/{name}.png', optimize=name != 'village')
    with open(ROOT + '/client/src/game/data/village-layout.json', 'w') as fh:
        json.dump(layout, fh, indent=2)
        fh.write('\n')
    print('wrote', OUT)


if __name__ == '__main__':
    main()
