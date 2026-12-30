# Configuration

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

## Session logs

Every `~/.claude*` directory with a `projects/` folder is picked up (for example `~/.claude` and `~/.claude-work`), and logs are polled every 2 seconds.

## Permission prompts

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

## Context window

Claude Code never writes the window size to its logs, so the server works it out from the model of each session: 1M for Fable, Opus 4.7 and later, Sonnet 5 and later and Haiku 5.5, and 200k for older models. An alias such as `sonnet` counts as the version set in your `settings.json`, or as the latest one if that model is unset or from another family. An older model gets 1M when the `model` in your `settings.json` has the `[1m]` suffix, or once the session passes 200k tokens. `AGENT_QUEST_CLAUDE_CONTEXT_WINDOW` overrides all of that; set it to `200000` if you use `CLAUDE_CODE_DISABLE_1M_CONTEXT`.

## LAN access

`bun start` and `agentvillage` ask whether to open the village to your network, so a phone or tablet can work as a second monitor; Enter, or no answer in 5 seconds, keeps it on this machine. If you say yes, the server prints its URL at startup (`From your phone, on the same Wi-Fi: http://192.168.x.x:4445`). Use that URL rather than the computer's name (`my-mac.local` is refused).

The first time, macOS may ask to allow incoming connections.

**There is no password**: anyone on that network can see your agents' tool calls, file paths and messages. On a network you don't trust, answer no.

To skip the question, start it with `AGENT_QUEST_LAN=0 bun start` (or `1`), or set that in either `.env` file; if they disagree, it stays closed. Without a terminal to ask in, it stays closed. `bun run dev:server` and `bun run dev:client` don't ask and stay closed unless the variable is `1`, `true`, `yes` or `on`; there, set it in both files.

Everything else is refused: web pages from other sites, and devices that reach this machine another way, such as a VPN.
