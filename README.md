# Agent Village Factory

A pixel-art medieval village that shows your Claude Code sessions as they work. You are the king, every session is a villager dressed in its project's color, and the subagents it launches are villagers at their trade. Use Claude Code as usual, in a terminal, app or IDE: the village reads the local session logs and follows along.

![The village with a few sessions at work](docs/media/village.png)

Version 1.0 only watches. The plan is to grow it into a software factory where the village itself launches agents.

## What you see

**Characters**

- **King**: you. One, standing at the castle with his scepter; he breathes while the village is awake and freezes when it sleeps.
- **Session**: every main Claude Code session, a villager whose whole outfit is its project's color. Sessions of the same project (same working directory) share a color; a new project picks one no other project uses, until the eight colors run out and they repeat. A session started with `claude --agent <name>` takes the trade of that agent from the table below (a peasant otherwise), but still walks to the building of the tool it uses. Villagers and workers are men and women, half and half, each drawn from its own id, so it always looks the same.
- **Worker**: a first-level subagent with its own role. It wears only a trim of its session's color and stays at its trade, which comes from the subagent type:

  | Trade | Subagent types | Works at |
  |---|---|---|
  | Carpenter | `implementer`, `cavecrew-builder` | Workshop |
  | Blacksmith | `build-fixer` | Forge |
  | Alchemist | `tester`, `rpo-test-executor` | Laboratory |
  | Mage | `reviewer`, `parity-reviewer`, `phase-validator`, `delivery-checker`, `code-reviewer`, `cavecrew-reviewer` | Mage tower |
  | Sage | `system-expert` | Mage tower |
  | Knight | `security-reviewer` | Barracks |
  | Writer | `scribe`, `email-writer`, `timekeeper` | Library |
  | Baker | `feature-implementer`, `primitive-porter` | Bakery |
  | Merchant | `contract-syncer` | Market stall |
  | Gravedigger | `legacy-analyst`, `incident-analyst` | Cemetery |
  | Farmer | `docs-keeper` | Farm |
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
| Idle or finished | Into the tavern |

MCP servers that run on your machine stand in for a built-in tool, so they go where that tool goes: `filestash`, `cachebro`, `cachebro-sqlite`, `code-review-graph`, `graphify`, `ide`, `idea` and `context-mode` read at the library, their tools that write go to the workshop and those that run code to the forge. At the forge, workshop, laboratory and library a peasant session does that building's trade, and a session with a trade of its own brings it along (a knight only strikes scarecrows, so it stands); at the castle and the notice board it stands with its back to you.

A session stays in the village as long as its Claude Code process is alive (if its process can be detected; otherwise it finishes after 30 minutes without activity): waiting for you it stays in the plaza however long it takes, and after 5 minutes without activity (20 if it stopped mid-turn) it rests in the tavern and comes back out when it works again. It only finishes when the process exits; then it walks to the tavern and is hidden 5 minutes later. A subagent finishes when its parent gets its result; without one it rests after 2 minutes and finishes after 5 minutes without activity, or after 15 if it went quiet mid-tool.

While it works, a character does its trade: the alchemist stirs a cauldron, the mage raises a staff, the sage reads a crystal ball, the knight strikes a training scarecrow, the writer writes at a desk, the blacksmith hammers on an anvil and the carpenter saws a plank. In the newer trades each does something of their own: he kneads dough and she sprinkles flour at the bakery, he offers an apple and she rings a bell at the stall, he digs and she sweeps leaves in the cemetery, he hoes and she sows at the farm; a session launching a subagent reads the notice board, and every external call sends a dove with a letter from the post office. A thin bar shows how full its context window is, a soft aura means a skill is active, and a red "!" marks a recent error. No text is drawn over the heads.

**Interface**

- Hover a character for a tooltip with its name, role, task, tool, skill and context; click it to keep the tooltip and open the detail panel (status, model, current file or command, tokens, context, delegation, parent, project, last message, files modified and errors).
- The top bar shows the connection, live sessions and how many are waiting. Its castle button brings the camera back to the opening view. Its window button shows the village in a small resizable picture-in-picture video that stays on top of other windows, to watch only: click, zoom and drag stay in the page, and the video follows them. Press the button again or close the video to end it. On macOS, Firefox does not draw it over full-screen apps.
- The party list, folded into a small button at the top left, lists the sessions with their subagents. Two sessions of one project are told apart by the session title, else the git branch, else `#` and part of the session id.
- The `>_` button opens a one-line-per-event console of tool calls, waits, permission prompts, errors and finished agents. With a character selected it only shows that one.
- Settings: desktop notifications, in-app toasts, alerts when a session needs you (input or permission) or fails, sound and volume, and the context bars.

## Requirements

- [Bun](https://bun.sh) 1.2.15 or later.
- Claude Code with its local session logs in `~/.claude*`. Without them the app still starts, but the village stays empty and a banner says so.
- Tested on macOS. Linux should work; on Windows use WSL2.

## Getting started

```bash
git clone https://github.com/atilio-ts/agent-village-factory.git
cd agent-village-factory
bun install
bun start
```

Open <http://localhost:4445>, or the network URL printed at startup from a phone on the same Wi-Fi (see [LAN access](#configuration)). Every `~/.claude*` directory with a `projects/` folder is picked up (for example `~/.claude` and `~/.claude-work`), and logs are polled every 2 seconds.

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
| `CLIENT_URL` | server | `http://localhost:4445` | URL of the client; only pages on its port may connect |
| `AGENT_QUEST_CLAUDE_CONTEXT_WINDOW` | server | unset | Context window size in tokens for every session |
| `AGENT_QUEST_LAN` | shell, server or client | asked at startup | Serve to other devices on the same network: `1` yes, `0` no |
| `CLIENT_PORT` | client | `4445` | Vite dev server port |
| `VITE_WS_URL` | client | `ws://<host>:4444/ws` | Server WebSocket URL |
| `AGENTVILLAGE_NO_BANNER` | shell | unset | Skip the ASCII banner of `bun start` and `agentvillage` |

If you change `PORT`, set `VITE_WS_URL` to the same port (`ws://localhost:<port>/ws`, or `ws://<this computer's IP>:<port>/ws` if you also open the village from a phone); if you change `CLIENT_PORT`, set `CLIENT_URL` to match.

The environment variables keep the `AGENT_QUEST_` prefix of the project this one was forked from.

**Context window.** Claude Code never writes the window size to its logs, so the server reads the `model` set in your `settings.json` (a `[1m]` suffix means the 1M window), switches to 1M once a session passes 200k tokens, and otherwise assumes 200k. `AGENT_QUEST_CLAUDE_CONTEXT_WINDOW` overrides all of that. Token figures marked `~` in the detail panel are estimates (characters ÷ 4).

**LAN access.** `bun start` and `agentvillage` ask whether to open the village to your network, so a phone or tablet can work as a second monitor; Enter, or no answer in 5 seconds, keeps it on this machine. If you say yes, the server prints its URL at startup (`From your phone, on the same Wi-Fi: http://192.168.x.x:4445`). Use that URL rather than the computer's name (`my-mac.local` is refused). The first time, macOS may ask to allow incoming connections. There is no password: anyone on that network can see your agents' tool calls, file paths and messages. On a network you don't trust, answer no. To skip the question, start it with `AGENT_QUEST_LAN=0 bun start` (or `1`), or set that in either `.env` file; if they disagree, it stays closed. Without a terminal to ask in, it stays closed. `bun run dev:server` and `bun run dev:client` don't ask and stay closed unless the variable is `1`, `true`, `yes` or `on`; there, set it in both files. Everything else is refused: web pages from other sites, and devices that reach this machine another way, such as a VPN.

## Development

```bash
bun start                  # server (:4444) and client (:4445)
bun run dev:server         # server only
bun run dev:client         # client only
bun run check:assets       # every sprite the theme uses is on disk
cd server && bun test && bun run typecheck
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
- Characters, critters, objects and markers cut from sheets generated for this project with Google Gemini ([credits](client/public/assets/themes/village16/CREDITS.md)).

## License

[MIT](LICENSE)
