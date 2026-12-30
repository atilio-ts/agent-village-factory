# Interface

The screenshots on this page use made-up projects.

## Tooltip and detail panel

Hover a character for a tooltip with its name, role, task, tool, skill and context.

![Tooltip over a session at the workshop](../media/tooltip.png)

Click it to keep the tooltip and open the detail panel: status, model, current file or command, tokens, context, delegation, parent, project, last message, files modified and errors. Click it again, or an empty spot of the map, to close it.

<img src="../media/detail-panel.png" width="367" alt="Detail panel of a session with four subagents">

## Top bar

It shows the connection, the live sessions and how many are waiting for your input. Its buttons, from left to right:

- **Castle**: brings the camera back to the opening view.
- **Screen**: full screen. The bars and the pointer fade after 3 seconds without input.
- **Window**: shows the village in a small resizable picture-in-picture video that stays on top of other windows. It is to watch only: click, zoom and drag stay in the page, and the video follows them. Press the button again or close the video to end it. On macOS, Firefox does not draw it over full-screen apps.
- **Gear**: settings.

The screen and window buttons only appear in browsers that support them.

## Camera

Drag to move, and use the wheel or pinch to zoom.

## Party list

Folded into a small button at the top left, it lists the sessions with their subagents. Two sessions of one project are told apart by the session title, else the git branch, else `#` and part of the session id.

<img src="../media/party-list.png" width="218" alt="Party list with three sessions and their subagents">

## Console

The `>_` button opens a console with one line per event: tool calls, waits, permission prompts, errors and finished agents. With a character selected it only shows that one.

![Console with the latest tool calls](../media/console.png)

## Settings

Desktop notifications, in-app toasts, which alerts you want (a session needs you, or fails), the context bars, and sound with its volume. They are saved in the browser.

<img src="../media/settings.png" width="466" alt="Settings panel">

## On a phone

Open the village to your network (see [LAN access](configuration.md#lan-access)) and use a phone or tablet as a second monitor. Held upright, it opens on the castle and the plaza; pinch out to see the whole village.

<img src="../media/phone.png" width="260" alt="The village on a phone held upright">
