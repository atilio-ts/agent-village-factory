# Agent Village Factory

A pixel-art medieval village that shows your Claude Code sessions as they work. You are the king, every session is a villager dressed in its project's color, and the subagents it launches are villagers at their trade. Use Claude Code as usual, in a terminal, app or IDE: the village reads the local session logs and follows along.

![A session enters the village, launches its subagents and each one walks to its trade](docs/media/village.webp)

For now it only watches. The plan is to grow it into a software factory where the village itself launches agents.

[Getting started](#getting-started) · [What you see](#what-you-see) · [Documentation](#documentation) · [Troubleshooting](#troubleshooting) · [Contributing](CONTRIBUTING.md)

## Getting started

You need:

- [Bun](https://bun.sh) 1.2.15 or later.
- Claude Code with its local session logs in `~/.claude*`. Without them the app still starts, but the village stays empty and a banner says so.
- macOS, where it is tested. Linux should work; on Windows use WSL2.

```bash
git clone https://github.com/atilio-ts/agent-village-factory.git
cd agent-village-factory
bun install
bun start
```

`bun start` first asks whether to open the village to your network; Enter keeps it on this machine. Then open <http://localhost:4445> and use Claude Code as usual: each session shows up on its own.

Optionally, link the launcher so you can start it from anywhere:

```bash
mkdir -p ~/.local/bin
ln -s "$PWD/bin/agentvillage" ~/.local/bin/agentvillage
```

`agentvillage` runs `bun start` after checking Bun, the ports and the dependencies, and opens the browser. `agentvillage update` fast-forwards `main` from origin (it offers to stash local changes first and stops on another branch or with unpushed commits) and runs `bun install`.

## What you see

**Each session goes to the building of the tool it uses**: it reads at the library, edits at the workshop, runs commands at the forge and tests at the laboratory. Idle ones rest in the tavern.

**Subagents have a trade**: a `tester` is an alchemist, a `reviewer` a mage, a `security-reviewer` a knight. Generic ones, such as `Explore`, are animals that follow whoever launched them.

**Whoever needs you waits in the plaza**, with a white bubble for your input and a yellow one for a permission. The yellow one needs a [small optional hook](docs/guides/configuration.md#permission-prompts).

![Two sessions waiting in the plaza](docs/media/waiting.png)

**Hover a villager** to see what it is doing, and click it for its model, tokens, context, subagents and files.

![Tooltip over a session at the workshop](docs/media/tooltip.png)

There is also a list of sessions, a console with the latest tool calls, alerts when a session needs you or fails, and a floating video of the village that stays on top of your other windows.

| Party list | Detail panel | On a phone |
|---|---|---|
| <img src="docs/media/party-list.png" width="200" alt="Party list with sessions and subagents"> | <img src="docs/media/detail-panel.png" width="330" alt="Detail panel of a session"> | <img src="docs/media/phone.png" width="240" alt="The village on a phone"> |

The screenshots use made-up projects.

## Privacy

The village runs on your machine and only reads the session logs, never changes them. If you open it to your network there is no password: anyone on it can see your agents' tool calls, file paths and messages. See [LAN access](docs/guides/configuration.md#lan-access).

## Documentation

| Guide | What it covers |
|---|---|
| [The village](docs/guides/village.md) | Every character, trade and building, the marks over their heads, and when they rest or leave |
| [Interface](docs/guides/interface.md) | Panels, buttons, camera, settings and phone |
| [Configuration](docs/guides/configuration.md) | Ports, permission prompts, context window and LAN access |
| [Architecture](docs/guides/architecture.md) | How the server and the client work, for contributors |
| [Theme](docs/guides/themes.md) and [art build](tools/art/README.md) | How the art is laid out and generated |

## Development

```bash
bun start                  # server (:4444) and client (:4445)
bun run dev:server         # server only
bun run dev:client         # client only
bun run check:assets       # every sprite the theme uses is on disk
cd server && bun test && bun run typecheck
cd client && bun test && bun run build
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Troubleshooting

- **`bun: command not found`**: install Bun with `curl -fsSL https://bun.sh/install | bash`.
- **`Cannot find module …`**: run `bun install` in the repo root.
- **`EADDRINUSE` on 4444 or 4445**: another program is listening there. Find it with `lsof -nP -iTCP:4444 -sTCP:LISTEN` (or `4445`) and stop that program, or change the port (see [Configuration](docs/guides/configuration.md)).
- **`agentvillage: command not found`**: `~/.local/bin` is not in your `PATH`.
- **Empty village with a "No Claude Code installation detected" banner**: no `~/.claude*` logs were found yet. Start a session and its villager shows up.
- **The app stops at boot with a list of missing files**: restore them with `git checkout -- client/public/assets/themes/`.

## Credits

- Fork of [Agent Quest](https://github.com/FulAppiOS/Agent-Quest) by Fulvio Scichilone (MIT). Server, client and village have since been reworked as this project's own.
- Fonts: [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) by CodeMan38 and [Fira Code](https://github.com/tonsky/FiraCode) by Nikita Prokopov, both under the SIL Open Font License 1.1 (license texts in `client/public/assets/fonts/`).
- Village map: buildings, castle, props, vegetation and ground textures cut from sheets generated for this project with Google Gemini and Nano Banana.
- Characters, critters, objects and markers cut from sheets generated for this project with Google Gemini ([credits](client/public/assets/themes/village16/CREDITS.md)).

## License

[MIT](LICENSE)
