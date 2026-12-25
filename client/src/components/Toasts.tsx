import { useEffect } from 'react';
import type { ToastPayload } from '../hooks/useAgentNotifications';
import './Toasts.css';

export interface ToastItem extends ToastPayload {
  /** Stable de-dupe key: one toast per agent+category at a time. */
  key: string;
  /** When it was raised; a repeat alert restarts the auto-dismiss timer. */
  at: number;
}

const TOAST_TTL_MS = 10_000;

interface ToastsProps {
  items: ToastItem[];
  onActivate: (id: string) => void;
  onDismiss: (key: string) => void;
}

const CATEGORY_ICON: Record<ToastPayload['category'], string> = {
  waiting: '\u{1F514}',   // bell
  permission: '\u{1F511}', // key
  error: '\u{26A0}\u{FE0F}', // warning
};

/**
 * In-app toast stack (top-right). Browser-independent and permission-free, so
 * it's the reliable alert channel where desktop notifications are flaky (e.g.
 * Safari). Each toast is dismissable and clickable to jump to the agent.
 */
export function Toasts({ items, onActivate, onDismiss }: ToastsProps) {
  if (items.length === 0) return null;
  return (
    <div className="toasts" role="region" aria-label="Notifications">
      {items.map((t) => <Toast key={t.key} t={t} onActivate={onActivate} onDismiss={onDismiss} />)}
    </div>
  );
}

function Toast({ t, onActivate, onDismiss }: { t: ToastItem; onActivate: (id: string) => void; onDismiss: (key: string) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(t.key), TOAST_TTL_MS);
    return () => clearTimeout(timer);
  }, [t.key, t.at, onDismiss]);
  return (
    <div className={`toast toast-${t.category}`} role="status">
      <button
        type="button"
        className="toast-body-btn"
        onClick={() => { onActivate(t.agentId); onDismiss(t.key); }}
        title="Show this agent"
      >
        <span className="toast-icon" aria-hidden="true">{CATEGORY_ICON[t.category]}</span>
        <span className="toast-text">
          <span className="toast-title">{t.title}</span>
          <span className="toast-message">{t.body}</span>
        </span>
      </button>
      <button
        type="button"
        className="toast-close"
        aria-label="Dismiss"
        title="Dismiss"
        onClick={() => onDismiss(t.key)}
      >×</button>
    </div>
  );
}
