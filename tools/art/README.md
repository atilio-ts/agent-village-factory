# Village art build

`build_theme.py` builds the bundled `village16` theme. `village_map.py` cuts the buildings, props, vegetation and ground textures from the sheets in `source/village/` (each sheet pixel block becomes one pixel, the magenta background is dropped), lays out streets, plaza, pond and forest on the ground plan (`ground-map.jpeg`, a map whose colors mark grass, road, plaza, water and sand), and draws the map at double density into a 3072×1728 `village.png`; it also builds the layout in 1536×864 world pixels (doors, spots, waypoints and streets, king, spawn, scarecrows) that goes to `client/src/game/data/village-layout.json`, and stops with `layout check failed` if a street or a spot cannot be walked. `characters.py` cuts the characters, critters, scarecrow, dove, anvil and markers from the sheets in `source/characters/`: it drops the magenta, gives each sheet one palette, cuts every drawing on the pixel grid of its sheet (`PITCH`, the size of a drawn pixel; one tone per square, never a blend), lines up heads and feet, keeps still whatever does not move between frames, fixes what the sheets draw on some frames only, swings the arms against the legs, moves the legs of the critters seen from the side, slides the saw and the quill, and dyes the two key colors of the clothes (blue cloth, green detail) in the project colors. The cauldron strips of the alchemist and the peasant come from their own sheet, `stir.jpeg` (one row each). The aura is drawn by `build_theme.py`. With the pinned Pillow version the output is byte for byte the same, so running it again on unchanged sources leaves git clean. `PITCH` and the coordinates in `characters.py` (arms, saw, quill, flask, sparks, critter legs) are set for the current sheets: measure and check them if a sheet is replaced. Needs Python 3.11 or newer.

```bash
python3 -m venv tools/art/.venv
tools/art/.venv/bin/pip install -r tools/art/requirements.txt
tools/art/.venv/bin/python tools/art/build_theme.py
```

It takes a couple of minutes. Then run `bun run check:assets` and the client tests.

## Source

`source/village/` holds the sheets of the map, generated for this project with Google Gemini (buildings, houses, castle, props, vegetation, ground textures and the ground plan) and Nano Banana (props and nature).

`source/characters/` holds the sheets of the characters, critters, objects and markers, generated for this project with Google Gemini.
