# Village art build

`build_theme.py` builds the bundled `village16` theme: it crops and recolors the source pack, draws the signs, props, critters and aura, composes the whole village into one `village.png`, and writes the building doors and road graph to `client/src/game/data/village-layout.json`. With the pinned Pillow version the output is byte for byte the same, so running it again on unchanged sources leaves git clean. `people.py` dresses every profession on the pack's character and draws its work animations (stir, cast, gaze, slash, write, pin, hammer, saw) and the king's idle into the `chars/` sheets; its `STRIPS` and `KING_IDLE` must match `ACTION_STRIP` and `KING_IDLE` in `client/src/game/themes/village16.ts`. Needs Python 3.10 or newer.

```bash
python3 -m venv tools/art/.venv
tools/art/.venv/bin/pip install -r tools/art/requirements.txt
tools/art/.venv/bin/python tools/art/build_theme.py
```

Then run `bun run check:assets` and the client tests.

## Source

`source/zelda-like/` holds the sheets used from [Zelda-like tilesets and sprites](https://opengameart.org/content/zelda-like-tilesets-and-sprites) by ArMM1998, released under CC0.
