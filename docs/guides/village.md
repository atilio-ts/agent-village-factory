# The village

Who each character is, where it goes and when it leaves. For the panels and buttons see [interface.md](interface.md).

![The village with nine sessions and their subagents](../media/village.png)

## Characters

- **King**: you. He stands at the castle with his scepter, breathes while the village is awake and freezes when it sleeps.
- **Session**: a main Claude Code session, a villager whose whole outfit is its project's color.
- **Worker**: a subagent launched by a session, with a role of its own. It wears only a trim of its session's color and stays at its trade.
- **Critter**: a generic built-in subagent, or any subagent launched by another subagent. It follows whoever launched it.

Sessions of the same project (same working directory) share a color. A new project picks one no other project uses, until the eight colors run out and they repeat.

Villagers and workers are men and women, half and half, each drawn from its own id, so it always looks the same. The knight's closed helmet fits both.

### Trades

A worker's trade comes from its subagent type:

| Trade | Subagent types | Works at | At work |
|---|---|---|---|
| Carpenter | `implementer`, `cavecrew-builder` | Workshop | Saws a plank |
| Blacksmith | `build-fixer` | Forge | Hammers on an anvil |
| Alchemist | `tester`, `rpo-test-executor` | Laboratory | Stirs a cauldron |
| Mage | `reviewer`, `parity-reviewer`, `phase-validator`, `delivery-checker`, `code-reviewer`, `cavecrew-reviewer` | Mage tower | Raises a staff |
| Sage | `system-expert` | Mage tower | Reads a crystal ball |
| Knight | `security-reviewer` | Barracks | Strikes a training scarecrow |
| Writer | `scribe`, `email-writer`, `timekeeper` | Library | Writes at a desk |
| Baker | `feature-implementer`, `primitive-porter` | Bakery | He kneads dough, she sprinkles flour |
| Merchant | `contract-syncer` | Market stall | He offers an apple, she rings a bell |
| Gravedigger | `legacy-analyst`, `incident-analyst` | Cemetery | He digs, she sweeps leaves |
| Farmer | `docs-keeper` | Farm | He hoes, she sows |
| Peasant | any other type | Castle | Stands with its back to you |

Plugin agents are looked up without their prefix: `coderabbit:code-reviewer` is a `code-reviewer`.

A session started with `claude --agent <name>` takes the trade of that agent, and is a peasant otherwise. Either way it walks to the building of the tool it uses.

To give your own subagent a trade, add its type to `PROFESSION_BY_TYPE` in [`client/src/game/data/roles.ts`](../../client/src/game/data/roles.ts).

### Critters

| Critter | Subagent types |
|---|---|
| Bird | `Explore`, `web-fetch`, `cavecrew-investigator` |
| Dog | `general-purpose`, `claude` |
| Owl | `Plan`, `claude-code-guide` |
| Cat | `fork` |
| Chicken | anything else |

## Where a session goes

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
| Waiting for your input or a permission | Plaza |
| Idle or finished | Into the tavern |

At the forge, workshop, laboratory and library a peasant does that building's trade. A session with a trade of its own brings it along, except the knight, who only strikes scarecrows and so stands still. At the castle and the notice board, where it reads the notices, a session stands with its back to you. Every external call sends a dove with a letter from the post office.

**Local MCP servers** stand in for a built-in tool, so they go where that tool goes. `filestash`, `cachebro`, `cachebro-sqlite`, `code-review-graph`, `graphify`, `ide`, `idea` and `context-mode` read at the library; their tools that write go to the workshop and those that run code to the forge.

## Marks

![Two sessions in the plaza: one waits for input, the other for a permission](../media/waiting.png)

| Mark | Meaning |
|---|---|
| White bubble, `!` | Waiting for your input |
| Yellow bubble, `?` | Waiting for a permission (needs the [optional hook](configuration.md#permission-prompts)) |
| Red bubble, `x` | Recent error |
| Thin bar over the head | How full its context window is |
| Gold ring and sparkles | A skill is active |

No text is drawn over the heads.

## When they rest and leave

**Sessions** stay in the village as long as their Claude Code process is alive:

- Waiting for you, a session stays in the plaza however long it takes.
- After 5 minutes without activity (20 if it stopped mid-turn) it rests in the tavern, and comes back out when it works again.
- When the process exits it walks to the tavern and is hidden 5 minutes later.
- If its process cannot be detected, it finishes after 30 minutes without activity.

**Subagents** finish when their parent gets their result. Without one, a subagent rests after 2 minutes and finishes after 5 minutes without activity, or after 15 if it went quiet mid-tool.
