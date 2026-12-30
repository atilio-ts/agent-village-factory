# Contributing to Agent Village Factory

Issues and pull requests are welcome: bug reports with steps to reproduce (include your OS and `bun --version`), small feature proposals, and CC0 or similarly permissive pixel art that matches the bundled village.

## Development setup

```bash
git clone https://github.com/atilio-ts/agent-village-factory.git
cd agent-village-factory
bun install
bun start
```

Open <http://localhost:4445>. [Configuration](docs/guides/configuration.md) covers ports and options, [Architecture](docs/guides/architecture.md) how the code is laid out, and [Village theme](docs/guides/themes.md) the art.

## Before opening a PR

- TypeScript strict, no `any`; code, identifiers and UI text in English.
- Keep `server/src/types.ts` and `client/src/types/agent.ts` in sync.
- Conventional commit messages: `feature:`, `fix:`, `refactor:`, `perf:`, `test:`, `build:`, `chore:`, `docs:`.
- Run `bun run check:assets`, `cd server && bun test && bun run typecheck` and `cd client && bun test && bun run build`.
- If you change the art, regenerate it with `tools/art/build_theme.py` instead of editing the PNGs by hand.
- If you change the UI or the village, add a screenshot to the PR. If one in `docs/media/` is now outdated, replace it, using made-up projects.

## Licensing

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE) that covers the project.
