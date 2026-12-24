import { useEffect, useMemo, useRef, useState } from 'react';
import { HERO_LABEL_COLOR, agentLabel, type ActivityLogEntry, type AgentState } from '../types/agent';
import { getAgentNameFallback, isError } from './activityFeedUtils';
import './ActivityFeed.css';

interface ActivityFeedProps {
  log: ActivityLogEntry[];
  agents: AgentState[];
  selectedAgentId: string | null;
  onSelectAgent: (id: string) => void;
}

const time = (ts: number) => new Date(ts).toTimeString().slice(0, 8);
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const STATUS_CLASS = new Map([['Waiting', 'is-waiting'], ['Permission', 'is-waiting'], ['Error', 'is-error'], ['Done', 'is-done']]);

/** Console-style log, newest line first, shown only while open. */
export function ActivityFeed({ log, agents, selectedAgentId, onSelectAgent }: ActivityFeedProps) {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const toggled = useRef(false);
  // The open and close buttons replace each other, so keyboard focus follows to the one now shown.
  useEffect(() => {
    if (toggled.current) toggleRef.current?.focus();
  }, [open]);
  const toggle = (next: boolean) => {
    toggled.current = true;
    setOpen(next);
  };
  const byId = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);
  const labels = useMemo(() => new Map(agents.map((a) => [a.id, agentLabel(a, agents)])), [agents]);
  const rows = useMemo(
    () => (selectedAgentId === null ? log : log.filter((e) => e.agentId === selectedAgentId)),
    [log, selectedAgentId],
  );
  // Counted from the oldest line so a new entry never changes the keys of the ones already shown.
  const keys = useMemo(() => {
    const seen = new Map<string, number>();
    const out: string[] = [];
    for (let i = rows.length - 1; i >= 0; i--) {
      const e = rows[i]!;
      const base = `${e.timestamp}|${e.agentId}|${e.action}|${e.detail}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      out[i] = `${base}|${n}`;
    }
    return out;
  }, [rows]);
  const selected = selectedAgentId === null ? undefined : byId.get(selectedAgentId);

  const line = (e: ActivityLogEntry, i: number) => {
    const agent = byId.get(e.agentId);
    const who = labels.get(e.agentId) ?? getAgentNameFallback(e.agentId);
    const detail = oneLine(e.detail);
    return (
      <div key={keys[i]} className={`feed-line ${STATUS_CLASS.get(e.action) ?? ''}`}>
        <span className="feed-time">{time(e.timestamp)}</span>
        <button
          type="button"
          className="feed-who"
          style={agent !== undefined ? { color: HERO_LABEL_COLOR[agent.heroColor] } : undefined}
          title={who}
          onClick={() => onSelectAgent(e.agentId)}
        >{who}</button>
        <span className="feed-action">{e.action}</span>
        <span className={`feed-detail${isError(e.action, e.detail) ? ' is-error' : ''}`} title={detail}>{detail}</span>
      </div>
    );
  };

  if (!open) {
    return (
      <button
        ref={toggleRef}
        type="button"
        className="feed-open-btn"
        aria-expanded={false}
        aria-controls="activity-feed"
        aria-label="Show activity"
        title="Activity"
        onClick={() => toggle(true)}
      >{'>_'}</button>
    );
  }

  return (
    <section id="activity-feed" className="activity-feed" aria-label="Activity">
      <div className="feed-bar">
        <button
          ref={toggleRef}
          type="button"
          className="feed-toggle"
          aria-expanded
          aria-controls="activity-feed"
          onClick={() => toggle(false)}
        >
          <span aria-hidden="true">{'▾'}</span> Activity{selected !== undefined ? ` · ${labels.get(selected.id) ?? selected.name}` : ''}
        </button>
      </div>
      <div className="feed-list">
        {rows.length === 0 ? <div className="feed-empty">No activity yet.</div> : rows.map(line)}
      </div>
    </section>
  );
}
