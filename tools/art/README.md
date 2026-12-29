# Village art build

`build_theme.py` builds the bundled `village16` theme. `village_map.py` cuts the buildings, props, vegetation and ground textures from the sheets in `source/village/` (each sheet pixel block becomes one pixel, the magenta background is dropped), lays out streets, plaza, pond and forest on the ground plan (`ground-map.jpeg`, a map whose colors mark grass, road, plaza, water and sand), and draws the map at double density into a 3072×1728 `village.png`; it also builds the layout in 1536×864 world pixels (doors, spots, waypoints and streets, king, spawn, scarecrows) that goes to `client/src/game/data/village-layout.json`, and stops with `layout check failed` if a street or a spot cannot be walked. The rest of the theme (characters, critters, scarecrow, dove, aura, anvil and markers) is drawn from the Zelda-like pack in `source/zelda-like/`. With the pinned Pillow version the output is byte for byte the same, so running it again on unchanged sources leaves git clean. `people.py` dresses every profession on the pack's character and draws its work animations (stir, cast, gaze, slash, write, pin, hammer, saw) and the king's idle into the `chars/` sheets; its `STRIPS` and `KING_IDLE` must match `ACTION_STRIP` and `KING_IDLE` in `client/src/game/themes/village16.ts`. Needs Python 3.11 or newer.

```bash
python3 -m venv tools/art/.venv
tools/art/.venv/bin/pip install -r tools/art/requirements.txt
tools/art/.venv/bin/python tools/art/build_theme.py
```

The map takes a couple of minutes. Then run `bun run check:assets` and the client tests.

## Source

`source/zelda-like/` holds the sheets used from [Zelda-like tilesets and sprites](https://opengameart.org/content/zelda-like-tilesets-and-sprites) by ArMM1998, released under CC0.

`source/village/` holds the sheets of the map, generated for this project with Google Gemini (buildings, houses, castle, props, vegetation, ground textures and the ground plan) and Nano Banana (props and nature).
