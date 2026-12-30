# Village art build

`build_theme.py` builds the bundled `village16` theme. `village_map.py` cuts the buildings, props, vegetation and ground textures from the sheets in `source/village/`: it drops the magenta background, keeps the dark outline whole and takes the magenta tint out of it, and takes one source pixel for each stored one, never a blend. It paints the streets, plaza, training ground and yards from the lists at the top of the file, places every sprite (`place_all`), plants the forest behind its front line (`FOREST_EDGE`), and draws the map at 1.416 stored pixels per world pixel (`DENSITY`, the same as `NATIVE_ZOOM` in the client) into a 2492×1541 `village.png`. The buildings that villagers can walk behind, and the entrance arch, go to images of their own (`FRONT`). It also builds the layout in 1760×1088 world pixels (doors, spots, waypoints and streets, king, spawn, scarecrows, and the 1360×688 view the camera frames) that goes to `client/src/game/data/village-layout.json`, and stops with `layout check failed` if a street or a spot cannot be walked. `characters.py` cuts the characters, critters, scarecrow, dove, anvil and markers from the sheets in `source/characters/`: it drops the magenta, gives each sheet one palette, cuts every drawing on the pixel grid of its sheet (`PITCH`, the size of a drawn pixel; one tone per square, never a blend), lines up heads and feet, keeps still whatever does not move between frames, fixes what the sheets draw on some frames only, swings the arms against the legs, moves the legs of the critters seen from the side, slides the saw and the quill, and dyes the two key colors of the clothes (blue cloth, green detail) in the project colors. The cauldron strips of the alchemist and the peasant come from their own sheet, `stir.jpeg` (one row each). `women.py` cuts the women from the sheets that end in `-woman` with the same code, and fixes what only those sheets need: one torso for the walk seen from the side, skirts and braids that stay put when an arm moves, eyes in one tone, and a single head for the peasant, whose three sheets draw her face differently. The aura is drawn by `build_theme.py`. With the pinned Pillow version the output is byte for byte the same, so running it again on unchanged sources leaves git clean. `PITCH` and the coordinates in `characters.py` and `women.py` (arms, saw, quill, flask, sparks, critter legs) are set for the current sheets: measure and check them if a sheet is replaced. Needs Python 3.11 or newer.

```bash
python3 -m venv tools/art/.venv
tools/art/.venv/bin/pip install -r tools/art/requirements.txt
tools/art/.venv/bin/python tools/art/build_theme.py
```

It takes a couple of minutes. Then run `bun run check:assets` and the client tests.

## Source

`source/village/` holds the sheets of the map, generated for this project with Google Gemini (buildings, bakery, fishing hut, lake, castle, objects, statues, props, vegetation and ground textures) and Nano Banana (props and nature).

`source/characters/` holds the sheets of the characters, critters, objects and markers, generated for this project with Google Gemini. The woman of a trade is in the sheet that ends in `-woman`.
