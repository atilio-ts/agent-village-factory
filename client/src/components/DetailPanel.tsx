import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  HERO_LABEL_COLOR, agentLabel, agentRole, modelBadge, displayActivity, formatTokens, isSubagentAgent,
  type AgentState,
} from '../types/agent';
import { HeroAvatar } from './HeroAvatar';
import { ContextMeter } from './ContextMeter';
import { configDirLabel } from './configDirLabel';
import { isPath, resolvePath } from './activityFeedUtils';
import './DetailPanel.css';

interface DetailPanelProps {
  agent: AgentState;
  /** Every known agent — parents and subagents are looked up here. */
  agents: AgentState[];
  onClose: () => void;
  onSelectAgent: (id: string) => void;
}

const LIVE_STATUSES = new Set<AgentState['status']>(['active', 'waiting', 'idle']);

function PathValue({ path, cwd, className }: { path: string; cwd: string; className?: string }) {
  if (!isPath(path)) {
    return <span className={className}>{path}</span>;
  }
  const absolute = resolvePath(path, cwd);
  if (absolute === null) {
    return <span className={className}>{path}</span>;
  }
  return (
    <a
      href={`vscode://file${encodeURI(absolute)}`}
      className={`${className ?? ''} detail-path-link`}
      title={absolute}
    >{path}</a>
  );
}

/** True when the known agents come from more than one non-empty config dir. */
export function manyProfiles(agents: readonly AgentState[]): boolean {
  return new Set(agents.map((a) => a.configDir).filter((d) => d !== '')).size > 1;
}

export function tokenRows(t: AgentState['tokenUsage']): (readonly [string, number])[] {
  return [['Input', t.input], ['Output', t.output], ['Cache', t.cacheRead + t.cacheWrite], ['Total', t.input + t.output + t.cacheRead + t.cacheWrite]];
}

export function DetailPanel({ agent, agents, onClose, onSelectAgent }: DetailPanelProps) {
  const isLive = agent.status === 'active' || agent.status === 'waiting';
  const currentFile = isLive ? agent.currentFile : undefined;
  const currentCommand = isLive ? agent.currentCommand : undefined;
  const lastMessage = isLive ? agent.lastMessage : undefined;

  const children = agents.filter((a) => a.parentId === agent.id && isSubagentAgent(a));
  const parent = agent.parentId !== undefined ? agents.find((a) => a.id === agent.parentId) : undefined;

  // Last-message overflow detection: the panel itself never grows — when the
  // rendered markdown exceeds the collapsed CSS height we reveal a button
  // that opens a full-size modal with the complete text.
  const lastMessageRef = useRef<HTMLDivElement | null>(null);
  const [messageOverflows, setMessageOverflows] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  // Re-measure whenever the message or the agent changes; also close any stale
  // modal if the user selects a different hero.
  useEffect(() => {
    setModalOpen(false);
  }, [agent.id, lastMessage]);
  useLayoutEffect(() => {
    const el = lastMessageRef.current;
    if (el === null || lastMessage === undefined) {
      setMessageOverflows(false);
      return;
    }
    setMessageOverflows(el.scrollHeight > el.clientHeight + 1);
  }, [lastMessage, agent.id]);

  return (
    <>
    <div className="detail-panel">
      <div className="detail-topbar">
        <span className="detail-avatar-wrap">
          <HeroAvatar agent={agent} size={44} />
          <span className={`detail-status-overlay ${agent.status}`} aria-hidden="true" />
        </span>
        <div className="detail-topbar-body">
          <div className="detail-name-row">
            <span className="detail-name" style={{ color: HERO_LABEL_COLOR[agent.heroColor] }} title={agentLabel(agent, agents)}>{agentLabel(agent, agents)}</span>
          </div>
          {(() => {
            const role = agentRole(agent);
            return role === undefined ? null : <div className="detail-class">{role}</div>;
          })()}
        </div>
        <button className="detail-close" onClick={onClose} aria-label="Close panel">✕</button>
      </div>

      <div className="detail-body">
        <div className="detail-section">
          <div className="detail-section-title">Status</div>
          <div className="detail-row">
            <span className="detail-label">State</span>
            <span className={`detail-value detail-state status-${agent.status}`}>{displayActivity(agent)}</span>
          </div>
          {(currentFile ?? currentCommand) !== undefined && (
            <div className="detail-row">
              <span className="detail-label">Now</span>
              {currentFile !== undefined
                ? <PathValue path={currentFile} cwd={agent.cwd} className="detail-value detail-value--path" />
                : <span className="detail-value detail-value--path">{currentCommand}</span>}
            </div>
          )}
          {manyProfiles(agents) && (
            <div className="detail-row">
              <span className="detail-label">Profile</span>
              <span className="detail-value">{configDirLabel(agent.configDir)}</span>
            </div>
          )}
          {(() => {
            const badge = modelBadge(agent.model);
            if (badge === null) return null;
            return (
              <div className="detail-row">
                <span className="detail-label">Model</span>
                <span className="detail-value detail-model-value">
                  <span
                    className="detail-model-badge"
                    style={{
                      color: badge.color,
                      borderColor: `${badge.color}80`,
                      background: `${badge.color}14`,
                    }}
                  >
                    {badge.short}
                  </span>
                  <span className="detail-model-id" title={agent.model}>{agent.model}</span>
                </span>
              </div>
            );
          })()}
        </div>

        <div className="detail-section">
          <div className="detail-section-title">Tokens</div>
          {tokenRows(agent.tokenUsage).map(([label, n]) => (
            <div key={label} className="detail-row">
              <span className="detail-label">{label}</span>
              <span className="detail-value detail-value--num">{formatTokens(n)}</span>
            </div>
          ))}
        </div>

        {agent.context !== undefined && (
          <div className="detail-section">
            <div className="detail-section-title">Context</div>
            <ContextMeter context={agent.context} />
            <div className="detail-row detail-row--spaced">
              <span className="detail-label">In use</span>
              <span className="detail-value detail-value--num">
                {formatTokens(agent.context.used)}
                {agent.context.window !== null && <span className="detail-value-suffix">/ {formatTokens(agent.context.window)}</span>}
              </span>
            </div>
            {agent.context.compactions > 0 && (
              <div className="detail-row">
                <span className="detail-label">Compactions</span>
                <span className="detail-value detail-value--num detail-value--warn">{agent.context.compactions}</span>
              </div>
            )}
          </div>
        )}

        {children.length > 0 && (() => {
          const live = children.filter((c) => LIVE_STATUSES.has(c.status)).length;
          return (
            <div className="detail-section">
              <div className="detail-section-title">Delegation</div>
              <div className="detail-row">
                <span className="detail-label">Subagents</span>
                <span className="detail-value detail-value--num">{live} live <span className="detail-value-suffix">/ {children.length}</span></span>
              </div>
              <ul className="detail-usage-list">
                {children.map((c) => (
                  <li key={c.id} className="detail-usage-row">
                    <button type="button" className="detail-link-btn" onClick={() => onSelectAgent(c.id)} title={c.id}>
                      {c.name}
                    </button>
                    <span className={`detail-usage-stat status-${c.status}`}>{displayActivity(c)}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })()}

        {isSubagentAgent(agent) && parent !== undefined && (
          <div className="detail-section">
            <div className="detail-section-title">Parent</div>
            <div className="detail-row">
              <span className="detail-label">Spawned by</span>
              <button type="button" className="detail-link-btn" onClick={() => onSelectAgent(parent.id)} style={{ color: HERO_LABEL_COLOR[parent.heroColor] }}>
                {parent.name}
              </button>
            </div>
          </div>
        )}

        <div className="detail-section">
          <div className="detail-section-title">Project</div>
          <PathValue path={agent.cwd} cwd={agent.cwd} className="detail-value detail-value--path" />
        </div>

        {lastMessage !== undefined && (
          <div className="detail-section">
            <div className="detail-section-title">Last Message</div>
            <div ref={lastMessageRef} className="detail-last-message collapsed">
              <MessageMarkdown text={lastMessage} />
            </div>
            {messageOverflows && (
              <button
                type="button"
                className="detail-last-message-toggle"
                onClick={() => setModalOpen(true)}
              >
                Show full message
              </button>
            )}
          </div>
        )}

        {agent.filesModified.length > 0 && (
          <div className="detail-section">
            <div className="detail-section-title">Files Modified ({agent.filesModified.length})</div>
            <ul className="detail-file-list">
              {agent.filesModified.slice(-10).map((f) => (
                <li key={f} title={f}>
                  <PathValue path={f} cwd={agent.cwd} />
                </li>
              ))}
            </ul>
          </div>
        )}

        {agent.errorLevel !== undefined && agent.errors.length > 0 && (
          <div className="detail-section detail-section--errors">
            <div className="detail-section-title">Errors ({agent.errors.length})</div>
            {agent.errors.slice(-3).map((e, i) => (
              <div key={i} className="detail-value detail-value--error">{e}</div>
            ))}
          </div>
        )}
      </div>
    </div>
    {modalOpen && lastMessage !== undefined && (
      <LastMessageModal
        agentName={agent.name}
        message={lastMessage}
        onClose={() => setModalOpen(false)}
      />
    )}
    </>
  );
}

/** No images: loading a remote one would tell its site what the session wrote in the URL. */
function MessageMarkdown({ text }: { text: string }) {
  return <ReactMarkdown disallowedElements={['img']}>{text}</ReactMarkdown>;
}

interface LastMessageModalProps {
  agentName: string;
  message: string;
  onClose: () => void;
}

function LastMessageModal({ agentName, message, onClose }: LastMessageModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="lastmsg-backdrop" onClick={onClose}>
      <div
        className="lastmsg-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Last message from ${agentName}`}
      >
        <button className="lastmsg-close" onClick={onClose} title="Close (Esc)" aria-label="Close">×</button>
        <div className="lastmsg-header">
          <span className="lastmsg-header-label">Last message from</span>
          <span className="lastmsg-header-name">{agentName}</span>
        </div>
        <div className="lastmsg-body">
          <MessageMarkdown text={message} />
        </div>
      </div>
    </div>
  );
}
