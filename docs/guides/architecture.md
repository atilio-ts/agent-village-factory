# Architecture

Two processes: a server that reads the session logs and a client that draws them. Nothing is written to `~/.claude*`.

```mermaid
flowchart LR
  logs["~/.claude*/projects/**/*.jsonl"] -->|every 2 s| provider[ClaudeProvider]
  provider --> parser[session-parser]
  parser --> state[AgentStateManager]
  hook["Notification hook (optional)"] -->|POST| state
  state -->|WebSocket /ws| react[React interface]
  react <-->|EventBridge| phaser[Phaser village]
```

## Server (Bun + Hono, `server/src/`)

| Path | What it does |
|---|---|
| `index.ts` | Wires everything together and serves HTTP and WebSocket |
| `providers/` | Finds the `~/.claude*` directories and reads their logs, only the new bytes each time |
| `watchers/` | Polls the files |
| `parsers/` | Turns log lines into events, and tool names into activities |
| `state/` | Turns events into the state of each agent: status, tokens, context, errors |
| `session-registry.ts` | Tells which sessions still have a live process |
| `hooks/` | Reads the permission notification |
| `ws/` | Sends the changes to every open page |
| `access.ts` | Decides which hosts, pages and devices may connect |

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Status, and the number of agents and open pages |
| `GET /api/agents` | The state of every agent |
| `POST /api/hooks/notification` | Receives the [permission hook](configuration.md#permission-prompts); only from this machine |
| `/ws` | `snapshot` on connecting, then `agent:new`, `agent:update`, `agent:remove` and `activity:log` |

## Client (React 19 + Phaser 4, `client/src/`)

| Path | What it does |
|---|---|
| `hooks/useAgentState.ts` | Keeps the WebSocket and the list of agents |
| `components/` | The [interface](interface.md) drawn over the map |
| `notifications/` | Decides when to alert, and plays the chime |
| `game/EventBridge.ts` | Links React and the village |
| `game/scenes/` | `BootScene` loads the art; `VillageScene` places and moves the characters |
| `game/data/roles.ts` | Which character an agent is, where it goes and what it does there |
| `game/data/building-layout.ts` | Which building each activity belongs to |
| `game/data/road-network.ts` | The way from one spot to another |
| `game/themes/` | Where each drawing sits in the [theme](themes.md) sheets |

The village stops drawing when nothing moves, to save CPU. Keep it that way when you add an animation: it should only run while a character walks, works or shows an aura.

`server/src/types.ts` and `client/src/types/agent.ts` describe the same messages: change them together.
