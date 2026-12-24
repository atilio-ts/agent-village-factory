import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { eventBridge } from '../game/EventBridge';
import type { TooltipAnchor } from '../game/tooltipAnchor';
import {
  CONTEXT_LEVEL_COLOR, HERO_LABEL_COLOR, agentLabel, contextLevel, contextPct, modelBadge, skillShortName,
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

export interface TooltipContent {
  name: string;
  color: string;
  role: string | null;
  model: { short: string; color: string } | null;
  task: string | null;
  tool: string;
  context: { pct: number; color: string } | null;
  skill: string | null;
}

export function tooltipContent(agent: AgentState, agents: readonly AgentState[] = []): TooltipContent {
  const name = agent.currentFile?.split('/').pop();
  const file = name === undefined ? undefined : clip(name, LABEL_MAX);
  const detail = file ?? (agent.currentCommand !== undefined ? clip(agent.currentCommand, TOOL_MAX) : undefined);
  const state = agent.status === 'active' ? agent.currentActivity : agent.status;
  const pct = contextPct(agent.context);
  const badge = modelBadge(agent.model);
  return {
    name: clip(agentLabel(agent, agents), NAME_MAX),
    color: HERO_LABEL_COLOR[agent.heroColor],
    role: agent.subagentType === undefined ? null : clip(agent.subagentType, LABEL_MAX),
    model: badge === null ? null : { short: badge.short, color: badge.color },
    task: agent.currentTask ? clip(agent.currentTask, TASK_MAX) : null,
    tool: agent.status === 'active' && agent.permission !== undefined ? `needs permission · ${clip(agent.permission.message, TOOL_MAX)}`
      : detail !== undefined && agent.status === 'active' ? `${state} · ${detail}` : state,
    context: pct === null ? null : { pct: Math.round(pct), color: CONTEXT_LEVEL_COLOR[contextLevel(pct)] },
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

/** Task, tool and context of the hero under the mouse, or of the selected one. */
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
  useLayoutEffect(() => {
    if (boxRef.current !== null && anchorRef.current !== null) place(boxRef.current, anchorRef.current);
  });
  if (agent === undefined) return null;
  const c = tooltipContent(agent, agents);
  return (
    <div ref={boxRef} className="village-tooltip">
      <div className="village-tooltip-head">
        <span className="village-tooltip-name" style={{ color: c.color }}>{c.name}</span>
        {c.model !== null && <span className="village-tooltip-model" style={{ color: c.model.color }}>{c.model.short}</span>}
      </div>
      {c.role !== null && <div className="village-tooltip-role">{c.role}</div>}
      {c.task !== null && <div className="village-tooltip-task">{c.task}</div>}
      <div className="village-tooltip-tool">{c.tool}</div>
      {c.skill !== null && <div className="village-tooltip-skill">✦ {c.skill}</div>}
      {c.context !== null && (
        <div className="village-tooltip-context">
          <div className="village-tooltip-bar"><div style={{ width: `${Math.min(100, c.context.pct)}%`, background: c.context.color }} /></div>
          <span style={{ color: c.context.color }}>{c.context.pct}%</span>
        </div>
      )}
    </div>
  );
}
