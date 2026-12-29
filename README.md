# Agent Village Factory

A 16 px pixel-art medieval village that shows your Claude Code sessions as they work. You are the king, every session is a villager dressed in its project's color, and the subagents it launches are villagers at their trade. Use Claude Code as usual, in a terminal, app or IDE: the village reads the local session logs and follows along.

This first version only watches. The plan is to grow it into a software factory where the village itself launches agents.

## What you see

**Characters**

- **King**: you. One, standing at the castle with his scepter; he breathes while the village is awake and freezes when it sleeps.
- **Session**: every main Claude Code session, a villager whose whole outfit is its project's color. Sessions of the same project (same working directory) share a color; a new project picks one no other project uses. A session started with `claude --agent <name>` takes the trade of that agent from the table below (a peasant otherwise), but still walks to the building of the tool it uses.
- **Worker**: a first-level subagent with its own role. It wears only a trim of its session's color and stays at its trade, which comes from the subagent type:

  | Trade | Subagent types | Works at |
  |---|---|---|
  | Carpenter | `implementer`, `feature-implementer`, `primitive-porter`, `contract-syncer`, `cavecrew-builder` | Workshop |
  | Blacksmith | `build-fixer` | Forge |
  | Alchemist | `tester`, `rpo-test-executor` | Laboratory |
  | Mage | `reviewer`, `parity-reviewer`, `phase-validator`, `delivery-checker`, `code-reviewer`, `cavecrew-reviewer` | Mage tower |
  | Sage | `legacy-analyst`, `system-expert` | Mage tower |
  | Knight | `security-reviewer`, `incident-analyst` | Barracks |
  | Writer | `scribe`, `email-writer`, `docs-keeper`, `timekeeper` | Library |
  | Peasant | any other type | Castle |

  Plugin agents are looked up without their prefix: `coderabbit:code-reviewer` is a `code-reviewer`.

- **Critter**: a generic built-in subagent, or any subagent launched by another subagent. It follows whoever launched it: bird (`Explore`, `web-fetch`, `cavecrew-investigator`), dog (`general-purpose`, `claude`), owl (`Plan`, `claude-code-guide`), cat (`fork`), chicken (anything else).

**Where a session goes**

| Doing | Goes to |
|---|---|
| `Read`, `Grep`, `Glob` | Library |
| `Edit`, `Write`, `NotebookEdit` | Workshop |
| `Bash`, and fixes after an error | Forge |
| Test runners in `Bash` (`bun test`, `gradlew test`, `mvn test`, `pytest`…) | Laboratory |
| `git commit`, `push`, `merge`, `rebase`, `cherry-pick` | Library |
| Launching a subagent (`Agent`) | Notice board |
| `WebFetch`, `WebSearch` and remote MCP servers | Post office |
| Thinking, or between tools | Castle |
| Waiting for your input | Plaza, with a white "!" bubble |
| Idle, finished or failed | Into the tavern |

MCP servers that run on your machine stand in for a built-in tool, so they go where that tool goes: `filestash`, `cachebro`, `cachebro-sqlite`, `code-review-graph`, `graphify`, `ide`, `idea` and `context-mode` read at the library, their tools that write go to the workshop and those that run code to the forge. At the forge, workshop, laboratory and library a session does that building's trade; at the castle and the notice board it stands with its back to you.

A session stays in the village as long as its Claude Code process is alive (if its process can be detected; otherwise it finishes after 30 minutes without activity): waiting for you it stays in the plaza however long it takes, and after 5 minutes without activity (20 if it stopped mid-turn) it rests in the tavern and comes back out when it works again. It only finishes when the process exits; then it walks to the tavern and is hidden 5 minutes later. A subagent finishes when its parent gets its result; without one it rests after 2 minutes and finishes after 5 minutes without activity, or after 15 if it went quiet mid-tool.

While it works, a character does its trade: the alchemist stirs a cauldron, the mage raises a staff, the sage reads a crystal ball, the knight strikes a training scarecrow, the writer writes on a lectern, the blacksmith hammers on an anvil and the carpenter saws a plank; a session launching a subagent reads the notice board, and every external call sends a dove with a letter from the post office. A thin bar shows how full its context window is, a soft aura means a skill is active, and a red "!" marks a recent error. No text is drawn over the heads.

**Interface**

- Hover a character for a tooltip with its name, model, role, task, tool, skill and context; click it to keep the tooltip and open the detail panel (status, context, skills and plugins, delegation, parent, current file or command, project, last message, files modified and errors).
- The top bar shows the connection, live sessions and how many are waiting.
- The party list, folded into a small button at the top left, lists the sessions with their subagents. Two sessions of one project are told apart by the session title, else the git branch, else `#` and part of the session id.
- The `>_` button opens a one-line-per-event console of tool calls, waits, permission prompts, errors and finished agents. With a character selected it only shows that one.
- Settings: desktop notifications, in-app toasts, alerts when a session needs you (input or permission) or fails, sound and volume, and the context bars.

## Requirements

- [Bun](https://bun.sh) 1.1 or later.
- Claude Code with its local session logs in `~/.claude*`. Without them the app still starts, but the village stays empty and a banner says so.
- Tested on macOS. Linux should work; on Windows use WSL2.

## Getting started

```bash
git clone https://github.com/atilio-ts/agent-village-factory.git
cd agent-village-factory
bun install
bun start
```

Open <http://localhost:4445>. Every `~/.claude*` directory with a `projects/` folder is picked up (for example `~/.claude` and `~/.claude-work`), and logs are polled every 2 seconds.

Optionally, link the launcher so you can start it from anywhere:

```bash
mkdir -p ~/.local/bin
ln -s "$PWD/bin/agentvillage" ~/.local/bin/agentvillage
```

`agentvillage` runs `bun start` after checking Bun, the ports and the dependencies, and opens the browser. `agentvillage update` fast-forwards `main` from origin (it offers to stash local changes first and stops on another branch or with unpushed commits) and runs `bun install`.

## Permission prompts (optional hook)

A permission prompt leaves no trace in the session log until you answer it, so without help the session keeps working in its building while it actually waits for you. Claude Code's `Notification` hook fixes that: add this block to `~/.claude/settings.json` (merge it into an existing `hooks` key if you have one). The server never edits that file.

```json
{
  "hooks": {
    "Notification": [
      {
        "matcher": "permission_prompt",
        "hooks": [
          {
            "type": "command",
            "command": "curl -s --max-time 2 -X POST -H 'Content-Type: application/json' --data-binary @- http://localhost:4444/api/hooks/notification",
            "async": true
          }
        ]
      }
    ]
  }
}
```

The URL uses the default port; change `4444` if you run the server with another `PORT`.

With it, a session waiting for approval walks to the plaza, shows a yellow bubble and plays a chime (if "Needs you" is on in Settings); the next line of the log clears it. Claude Code only sends this notification after the prompt has waited about 6 seconds, so a prompt answered sooner never shows. Without the hook everything else works the same.

## Configuration

Defaults work out of the box. To change them, copy the example env files:

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `PORT` | server | `4444` | HTTP and WebSocket port |
| `CLIENT_URL` | server | `http://localhost:4445` | CORS origin |
| `AGENT_QUEST_CLAUDE_CONTEXT_WINDOW` | server | unset | Context window size in tokens for every session |
| `AGENT_QUEST_LAN` | server and client | off | Serve to other devices on the same network |
| `CLIENT_PORT` | client | `4445` | Vite dev server port |
| `VITE_WS_URL` | client | `ws://<host>:4444/ws` | Server WebSocket URL |
| `AGENTVILLAGE_NO_BANNER` | shell | unset | Skip the ASCII banner of `bun start` and `agentvillage` |

If you change `PORT`, set `VITE_WS_URL` to the same port; if you change `CLIENT_PORT`, set `CLIENT_URL` to match.

The environment variables keep the `AGENT_QUEST_` prefix of the project this one was forked from.

**Context window.** Claude Code never writes the window size to its logs, so the server reads the `model` set in your `settings.json` (a `[1m]` suffix means the 1M window), switches to 1M once a session passes 200k tokens, and otherwise assumes 200k. `AGENT_QUEST_CLAUDE_CONTEXT_WINDOW` overrides all of that. Token figures marked `~` in the detail panel are estimates (characters ÷ 4).

**LAN access.** Set `AGENT_QUEST_LAN=1` on both sides, for one run (`AGENT_QUEST_LAN=1 bun start`) or in the two `.env` files. The server prints the URLs other devices can open, and the client talks to the same host it was loaded from. This exposes your agents' tool calls, file paths and command output to anyone on that network.

## Optional art pack

The bundled characters are recolors of one CC0 base sprite. If you own the [Top-Down RPG NPC Pack](https://vectoraith.itch.io/top-down-rpg-npc-sprite-pack) by VectoRaith (16×32, 4 directions × 3 frames), the village can use it instead. Its license does not allow redistribution, so it never goes in the repo:

1. Copy the pack's PNG sheets into `client/public/assets/local/vectoraith/` (ignored by git).
2. Add `village16.json` next to them, saying which character plays each role. A character is a cell of `framesPerDirection` frames across by 4 direction rows down, so `col` and `row` count those cells, not frames: in a 144×256 sheet with 3 frames per direction, `col: 2, row: 1` is the character whose top-left pixel is at (96, 128).

```json
{
  "framesPerDirection": 3,
  "directions": { "down": 0, "left": 1, "right": 2, "up": 3 },
  "walk": [0, 1, 2, 1],
  "roles": {
    "king": { "sheet": "royalty.png", "col": 0, "row": 0 },
    "peasant": { "sheet": "farmers.png", "col": 1, "row": 0 }
  }
}
```

Roles are `king`, `carpenter`, `blacksmith`, `alchemist`, `mage`, `sage`, `knight`, `writer` and `peasant`; any role left out keeps the bundled sprite. Check the direction order against your sheets. The pack has no project colors, so each character gets a small colored mark at its feet, the same for sessions and workers. Reload the page to pick up changes; a missing or invalid file only falls back to the bundled art (the browser console says why). Vite copies the folder into `client/dist` when you build, so never publish or share `client/dist` with the pack installed.

## Development

```bash
bun start                  # server (:4444) and client (:4445)
bun run dev:server         # server only
bun run dev:client         # client only
bun run check:assets       # every sprite the theme uses is on disk
cd server && bun test
cd client && bun test && bun run build
```

The village art is generated by [`tools/art`](tools/art/README.md); see [docs/guides/themes.md](docs/guides/themes.md) for how the theme is laid out. If files under `client/public/assets/themes/village16/` go missing, the app stops at boot with the list; restore them with `git checkout -- client/public/assets/themes/`.

## Troubleshooting

- **`bun: command not found`**: install Bun with `curl -fsSL https://bun.sh/install | bash`.
- **`Cannot find module …`**: run `bun install` in the repo root.
- **`EADDRINUSE` on 4444 or 4445**: another program is listening there. Find it with `lsof -nP -iTCP:4444 -sTCP:LISTEN` (or `4445`) and stop that program, or change the port (see [Configuration](#configuration)).
- **`agentvillage: command not found`**: `~/.local/bin` is not in your `PATH`.
- **Empty village with a "No Claude Code installation detected" banner**: no `~/.claude*` logs were found yet. Start a session and its villager shows up.

## Credits

- Fork of [Agent Quest](https://github.com/FulAppiOS/Agent-Quest) by Fulvio Scichilone (MIT). Server, client and village have since been reworked as this project's own.
- Fonts: [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) by CodeMan38 and [Fira Code](https://github.com/tonsky/FiraCode) by Nikita Prokopov, both under the SIL Open Font License 1.1 (license texts in `client/public/assets/fonts/`).
- Village map: buildings, castle, props, vegetation and ground textures cut from sheets generated for this project with Google Gemini and Nano Banana.
- Base character and quest bubble: [Zelda-like tilesets and sprites](https://opengameart.org/content/zelda-like-tilesets-and-sprites) by ArMM1998, CC0. Recolors, icons, props and critters drawn for this project are CC0 too ([credits](client/public/assets/themes/village16/CREDITS.md)).

## License

[MIT](LICENSE)
