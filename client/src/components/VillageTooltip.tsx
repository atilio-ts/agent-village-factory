import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { eventBridge } from '../game/EventBridge';
import type { TooltipAnchor } from '../game/tooltipAnchor';
import {
  CONTEXT_LEVEL_COLOR, HERO_LABEL_COLOR, agentLabel, agentRole, contextLevel, contextPct, skillShortName,
  type AgentState,
} from '../types/agent';
import './VillageTooltip.css';

const TASK_MAX = 90;
const TOOL_MAX = 60;
const LABEL_MAX = 40;
const NAME_MAX = 64;
/** Distance kept from the hero and from the window edges, in CSS pixels. */
const GAP = 6;

function clip(text: string, max: number): string {
  const single = text.replace(/\s+/g, ' ').trim();
  return single.length > max ? `${single.slice(0, max - 1)}…` : single;
}

/** Compact token count: 950, 45k, 1.2M. */
export function shortTokens(n: number): string {
  if (n >= 999_500) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(Math.round(n));
}

/** Time elapsed since `start`: 42s, 7m, 1h 5m. */
export function elapsed(start: number, now: number): string {
  const secs = Math.max(0, Math.floor((now - start) / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export interface TooltipContent {
  name: string;
  color: string;
  role: string | null;
  task: string | null;
  tool: string;
  usage: { tokens: string; context: { pct: number; color: string } | null } | null;
  skill: string | null;
}

export function tooltipContent(agent: AgentState, agents: readonly AgentState[] = [], now = Date.now()): TooltipContent {
  const name = agent.currentFile?.split('/').pop();
  const file = name === undefined ? undefined : clip(name, LABEL_MAX);
  const detail = file ?? (agent.currentCommand !== undefined ? clip(agent.currentCommand, TOOL_MAX) : undefined);
  const state = agent.status === 'active' ? agent.currentActivity : agent.status;
  const pct = contextPct(agent.context);
  const t = agent.tokenUsage;
  const tokens = t.input + t.output + t.cacheRead + t.cacheWrite;
  const role = agentRole(agent);
  const line = agent.status === 'active' && agent.permission !== undefined ? `needs permission · ${clip(agent.permission.message, TOOL_MAX)}`
    : detail !== undefined && agent.status === 'active' ? `${state} · ${detail}` : state;
  return {
    name: clip(agentLabel(agent, agents), NAME_MAX),
    color: HERO_LABEL_COLOR[agent.heroColor],
    role: role === undefined ? null : clip(role, LABEL_MAX),
    task: agent.currentTask ? clip(agent.currentTask, TASK_MAX) : null,
    tool: agent.turnStart === undefined || agent.status !== 'active' ? line : `${line} · ${elapsed(agent.turnStart, now)}`,
    usage: tokens === 0 && pct === null ? null : {
      tokens: `${shortTokens(tokens)} tok`,
      context: pct === null ? null : { pct: Math.round(pct), color: CONTEXT_LEVEL_COLOR[contextLevel(pct)] },
    },
    skill: agent.activeSkill ? skillShortName(agent.activeSkill) : null,
  };
}

let topBar: Element | null = null;

/** Above the hero, flipped below it near the top bar, and kept inside the window. */
function place(el: HTMLDivElement, a: TooltipAnchor): void {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const x = Math.min(Math.max(a.x - w / 2, GAP), window.innerWidth - w - GAP);
  // The top bar covers the canvas top, so a tooltip that would land under it flips below the hero.
  topBar ??= document.querySelector('.topbar');
  const top = (topBar?.getBoundingClientRect().bottom ?? 0) + GAP;
  const above = a.y - h - GAP;
  const y = above >= top ? above : Math.min(a.bottom + GAP, window.innerHeight - h - GAP);
  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
}

/** Name, task, state, skill and usage of the hero under the mouse, or of the selected one. */
export function VillageTooltip({ agents }: { agents: AgentState[] }) {
  // Only the target id goes through React; a walking hero moves the box directly, without re-rendering.
  const [targetId, setTargetId] = useState<string | null>(null);
  const anchorRef = useRef<TooltipAnchor | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const onAnchor = (a: unknown) => {
      const anchor = (a as TooltipAnchor | null) ?? null;
      anchorRef.current = anchor;
      setTargetId(anchor?.id ?? null);
      if (anchor !== null && boxRef.current !== null) place(boxRef.current, anchor);
    };
    eventBridge.on('tooltip:anchor', onAnchor);
    return () => eventBridge.off('tooltip:anchor', onAnchor);
  }, []);

  const agent = targetId === null ? undefined : agents.find((a) => a.id === targetId);
  const visible = agent !== undefined;
  // The elapsed time ticks in React only while the box is shown; the Phaser loop stays asleep.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!visible) return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [visible]);
  useLayoutEffect(() => {
    if (boxRef.current !== null && anchorRef.current !== null) place(boxRef.current, anchorRef.current);
  });
  if (agent === undefined) return null;
  const c = tooltipContent(agent, agents, Date.now());
  return (
    <div ref={boxRef} className="village-tooltip">
      <div>
        <span className="village-tooltip-name" style={{ color: c.color }}>{c.name}</span>
        {c.role !== null && <span className="village-tooltip-role"> ({c.role})</span>}
      </div>
      {c.task !== null && <div className="village-tooltip-task">{c.task}</div>}
      <div className="village-tooltip-tool">{c.tool}</div>
      {c.skill !== null && <div className="village-tooltip-skill">✦ {c.skill}</div>}
      {c.usage !== null && (
        <div className="village-tooltip-usage">
          {c.usage.tokens}
          {c.usage.context !== null && <> · <span style={{ color: c.usage.context.color }}>ctx {c.usage.context.pct}%</span></>}
        </div>
      )}
    </div>
  );
}
