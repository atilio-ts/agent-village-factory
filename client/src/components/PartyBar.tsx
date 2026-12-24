import { useCallback, useEffect, useRef, useState } from 'react';
import { HeroAvatar } from './HeroAvatar';
import { buildPartyTree } from './partyTree';
import { usePartyPrefs } from '../hooks/usePartyPrefs';
import {
  HERO_LABEL_COLOR, displayActivity, isSubagentAgent, sessionLabel,
  type AgentState, type HeroColor,
} from '../types/agent';
import './PartyBar.css';

interface PartyBarProps {
  agents: AgentState[];
  selectedAgentId: string | null;
  onSelectAgent: (id: string | null) => void;
}

const AVATAR_SIZE = 32;
const CHILD_AVATAR_SIZE = 24;
const BUTTON_AVATAR_SIZE = 20;
const FLASH_DURATION_MS = 400;

interface PartyRowProps {
  agent: AgentState;
  isSelected: boolean;
  onClick: () => void;
  /** Live subagents working for this agent (parent rows only). */
  childCount?: number;
  /** Rendered nested under a parent row. */
  isChild?: boolean;
  /** Parent's label color, so the role tag reads as part of the family. */
  parentColor?: HeroColor;
  /** Session title, branch or id that tells apart sessions of one project. */
  label?: string;
}

function PartyRow({ agent, isSelected, onClick, childCount = 0, isChild = false, parentColor, label }: PartyRowProps) {
  const [flashing, setFlashing] = useState(false);
  const prevSelected = useRef(isSelected);

  useEffect(() => {
    if (!prevSelected.current && isSelected) {
      setFlashing(true);
      const id = setTimeout(() => setFlashing(false), FLASH_DURATION_MS);
      prevSelected.current = isSelected;
      return () => clearTimeout(id);
    }
    prevSelected.current = isSelected;
  }, [isSelected]);

  const classes = [
    'partybar-agent',
    isSelected ? 'selected' : '',
    flashing ? 'flashing' : '',
    isChild ? 'partybar-agent--child' : '',
  ].filter(Boolean).join(' ');

  const role = isSubagentAgent(agent) ? (agent.subagentType ?? 'subagent') : undefined;
  const name = label === undefined ? agent.name : `${agent.name} · ${label}`;

  return (
    <button
      type="button"
      className={classes}
      onClick={onClick}
      aria-label={`Select ${name}${role !== undefined ? `, ${role} subagent` : ''}, ${displayActivity(agent)}`}
      aria-current={isSelected ? 'true' : undefined}
    >
      {isChild && <span className="partybar-child-connector" aria-hidden="true">└</span>}
      <span className="partybar-avatar-wrap">
        <HeroAvatar agent={agent} size={isChild ? CHILD_AVATAR_SIZE : AVATAR_SIZE} />
        <span className={`partybar-status-overlay ${agent.status}`} aria-hidden="true" />
      </span>
      <span className="partybar-row-body">
        <span className="partybar-row-top">
          <span
            className="partybar-agent-name"
            style={isSelected ? undefined : { color: HERO_LABEL_COLOR[agent.heroColor] }}
          >{agent.name}</span>
          {childCount > 0 && (
            <span className="partybar-child-badge" title={`${childCount} live subagent${childCount === 1 ? '' : 's'}`}>
              {'⚑'} {childCount}
            </span>
          )}
          <span className={`partybar-dot ${agent.status}`} aria-hidden="true" />
        </span>
        {label !== undefined && <span className="partybar-session" title={label}>{label}</span>}
        {role !== undefined && (
          <span
            className="partybar-role"
            style={parentColor !== undefined ? { color: HERO_LABEL_COLOR[parentColor] } : undefined}
            title={agent.subagentType ?? 'subagent'}
          >
            {'⚔'} {role}
          </span>
        )}
        <span className="partybar-row-bottom">
          <span className={`partybar-activity status-${agent.status}`}>{displayActivity(agent)}</span>
        </span>
      </span>
    </button>
  );
}

const LIVE_STATUSES = new Set<AgentState['status']>(['active', 'waiting', 'idle']);

export function PartyBar({ agents, selectedAgentId, onSelectAgent }: PartyBarProps) {
  const [prefs, updatePrefs] = usePartyPrefs();
  const mode: 'full' | 'icons' = prefs.foldState;

  // Live roster: active + waiting + idle. 'waiting' must be here — with sticky
  // waiting on the server a finished-turn agent stays 'waiting', and dropping it
  // would make heroes vanish from the party the moment they're done.
  const live = agents.filter((a) => LIVE_STATUSES.has(a.status));
  // Subagents nest under their (live) parent; everything else is a root.
  const tree = buildPartyTree(live);

  const toggleRef = useRef<HTMLButtonElement>(null);
  const toggled = useRef(false);
  // The open and close buttons replace each other, so keyboard focus follows to the one now shown.
  useEffect(() => {
    if (toggled.current) toggleRef.current?.focus();
  }, [mode]);
  const toggleFold = useCallback(() => {
    toggled.current = true;
    updatePrefs({ foldState: mode === 'full' ? 'icons' : 'full' });
  }, [mode, updatePrefs]);

  const handleClick = useCallback((id: string) => {
    onSelectAgent(id);
  }, [onSelectAgent]);

  if (mode === 'icons') {
    const waiting = live.some((a) => a.status === 'waiting');
    const sessions = live.filter((a) => !isSubagentAgent(a)).length;
    return (
      <button
        ref={toggleRef}
        type="button"
        className={`partybar-open-btn${waiting ? ' has-waiting' : ''}`}
        aria-expanded={false}
        aria-label={`Show party, ${sessions} ${sessions === 1 ? 'session' : 'sessions'}`}
        title="Party"
        onClick={toggleFold}
      >
        {tree[0] !== undefined
          ? <HeroAvatar agent={tree[0].agent} size={BUTTON_AVATAR_SIZE} />
          : <span className="partybar-open-empty" aria-hidden="true">{'♟'}</span>}
        <span>{sessions}</span>
      </button>
    );
  }

  return (
    <div id="partybar" className="partybar" role="list" aria-label="Party">
      <div className="partybar-header">
        <span className="partybar-title">Party</span>
        <button
          ref={toggleRef}
          type="button"
          className="partybar-fold-btn"
          aria-label="Hide party"
          aria-expanded
          aria-controls="partybar"
          onClick={toggleFold}
        >{'◀'}</button>
      </div>

      <div className="partybar-list">
        {tree.map((node) => (
          <div key={node.agent.id} className="partybar-group">
            <PartyRow
              agent={node.agent}
              isSelected={node.agent.id === selectedAgentId}
              onClick={() => handleClick(node.agent.id)}
              childCount={node.children.length}
              label={sessionLabel(node.agent, agents)}
            />
            {node.children.map((child) => (
              <PartyRow
                key={child.id}
                agent={child}
                isSelected={child.id === selectedAgentId}
                onClick={() => handleClick(child.id)}
                isChild
                parentColor={node.agent.heroColor}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
