import { isSubagentAgent, type AgentState } from '../types/agent';
import { eventBridge } from '../game/EventBridge';
import './TopBar.css';

interface TopBarProps {
  agents: AgentState[];
  connected: boolean;
}

const LIVE = new Set<AgentState['status']>(['active', 'waiting', 'idle']);

export function TopBar({ agents, connected }: TopBarProps) {
  const sessions = agents.filter((a) => !isSubagentAgent(a) && LIVE.has(a.status));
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
