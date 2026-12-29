"""Builds the village16 theme into client/public/assets/themes/village16/: the village map (village_map.py), the
characters and objects (characters.py), both cut from the generated sheets, and the aura, drawn here."""
import json
import os

from PIL import Image, ImageDraw

import characters
import village_map

ART = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(ART + '/../..')
OUT = ROOT + '/client/public/assets/themes/village16'

AURA_FRAME = (96, 112)
AURA_SPARKS = [[(14, 70), (78, 48), (30, 26), (66, 86)], [(18, 56), (74, 34), (34, 14), (62, 72)]]


def aura_sheet():
    """Soft glow with a gold ring at the feet; the sparkles rise between the two frames."""
    frames = []
    for k, sparks in enumerate(AURA_SPARKS):
        f = Image.new('RGBA', AURA_FRAME)
        d = ImageDraw.Draw(f)
        d.ellipse((6, 6, 89, 104), fill=(250, 230, 120, 26 + 10 * k))
        d.ellipse((8, 88, 87, 110), outline=(255, 226, 96, 200 + 40 * k), width=2)
        d.ellipse((14, 92, 81, 106), outline=(255, 246, 180, 120), width=2)
        for x, y in sparks:
            d.rectangle((x - 4, y, x + 5, y + 1), fill=(255, 214, 80, 170))
            d.rectangle((x, y - 4, x + 1, y + 5), fill=(255, 214, 80, 170))
            d.rectangle((x - 1, y - 1, x + 2, y + 2), fill=(255, 250, 200, 255))
        frames.append(f)
    return characters.row_sheet([frames])


def main():
    os.makedirs(OUT + '/chars', exist_ok=True)
    village = village_map.compose()
    layout = village_map.layout(village)
    images = {'village': village['village'], 'aura': aura_sheet(), 'anvil': characters.anvil(), **characters.markers(),
              'king': characters.row_sheet([characters.king()]), 'dove': characters.row_sheet([characters.dove()]),
              'scarecrow': characters.row_sheet([characters.scarecrow()]),
              'critters': characters.row_sheet(list(characters.critters().values()))}
    for role in characters.ROLES:
        images['chars/' + role] = characters.role_sheet(role)
    for name, image in images.items():
        image.save(f'{OUT}/{name}.png', optimize=name != 'village')
    with open(ROOT + '/client/src/game/data/village-layout.json', 'w') as fh:
        json.dump(layout, fh, indent=2)
        fh.write('\n')
    print('wrote', OUT)


if __name__ == '__main__':
    main()
