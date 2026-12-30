import { isLive, isSubagentAgent, type AgentState } from '../types/agent';
import { eventBridge } from '../game/EventBridge';
import './TopBar.css';

interface TopBarProps {
  agents: AgentState[];
  connected: boolean;
}

function toggleFullscreen(): void {
  const change = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
  change.catch((error: unknown) => {
    console.warn('[TopBar] could not toggle full screen', error);
  });
}

export function TopBar({ agents, connected }: TopBarProps) {
  const sessions = agents.filter((a) => !isSubagentAgent(a) && isLive(a));
  const waiting = sessions.filter((a) => a.status === 'waiting').length;

  return (
    <header className="topbar">
      <span
        className={`topbar-status-dot ${connected ? 'online' : 'offline'}`}
        role="status"
        aria-label={connected ? 'Online' : 'Offline'}
        title={connected ? 'Online' : 'Offline'}
      />
      <span>
        {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'}
      </span>
      {waiting > 0 && <span className="topbar-waiting">{waiting} waiting</span>}
      <button
        className="topbar-btn"
        onClick={() => eventBridge.emit('camera:reset')}
        title="Center the village"
        aria-label="Center the village"
      >
        {'🏰'}
      </button>
      {document.fullscreenEnabled && (
        <button
          className="topbar-btn"
          onClick={toggleFullscreen}
          title="Toggle full screen"
          aria-label="Toggle full screen"
        >
          {'🖥️'}
        </button>
      )}
      {document.pictureInPictureEnabled && (
        <button
          className="topbar-btn"
          onClick={() => eventBridge.emit('floating:toggle')}
          title="Toggle floating window"
          aria-label="Toggle floating window"
        >
          {'🪟'}
        </button>
      )}
      <button
        className="topbar-btn"
        onClick={() => eventBridge.emit('settings:open')}
        title="Settings"
        aria-label="Settings"
      >
        {'⚙️'}
      </button>
    </header>
  );
}
