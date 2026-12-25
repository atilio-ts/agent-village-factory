import { useEffect, useState, useCallback } from 'react';
import { PhaserGame } from './game/PhaserGame';
import { useAgentState } from './hooks/useAgentState';
import { isStaleSelection, useSelectedAgent } from './hooks/useSelectedAgent';
import { eventBridge } from './game/EventBridge';
import { TopBar } from './components/TopBar';
import { PartyBar } from './components/PartyBar';
import { ActivityFeed } from './components/ActivityFeed';
import { DetailPanel } from './components/DetailPanel';
import { VillageTooltip } from './components/VillageTooltip';
import { NoInstallBanner } from './components/NoInstallBanner';
import { SettingsPanel } from './components/SettingsPanel';
import { Toasts, type ToastItem } from './components/Toasts';
import { useSettings } from './hooks/useSettings';
import { useAgentNotifications, type ToastPayload } from './hooks/useAgentNotifications';
import './App.css';

export default function App() {
  const { agents, activityLog, connected, configDirs } = useAgentState();
  const { selectedAgentId, selectAgent, clearSelection } = useSelectedAgent();
  const [villageReady, setVillageReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, updateSettings] = useSettings();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const pushAlert = useCallback((p: ToastPayload) => {
    // Transient toast (deduped per agent+category), only if enabled.
    if (settings.inAppToasts) {
      setToasts((prev) => {
        const key = `${p.agentId}:${p.category}`;
        const without = prev.filter((t) => t.key !== key);
        return [{ ...p, key, at: Date.now() }, ...without].slice(0, 5);
      });
    }
  }, [settings.inAppToasts]);

  const dismissToast = useCallback((key: string) => {
    setToasts((prev) => prev.filter((t) => t.key !== key));
  }, []);

  const selectedAgent = selectedAgentId !== null
    ? agents.find((a) => a.id === selectedAgentId) ?? null
    : null;

  // The server can drop the selected agent; the feed and scene would stay filtered on it.
  useEffect(() => {
    if (isStaleSelection(selectedAgentId, agents)) clearSelection();
  }, [selectedAgentId, agents, clearSelection]);

  const handleSelectAgent = useCallback((id: string | null) => {
    selectAgent(id);
    if (id !== null) eventBridge.emit('camera:follow', id);
  }, [selectAgent]);

  // Desktop notifications + sounds + in-app toasts on agent state transitions
  // (gated by settings). Toasts are the browser-independent, permission-free
  // channel.
  useAgentNotifications(agents, settings, handleSelectAgent, pushAlert);

  // Listen for hero clicks from Phaser. String = select that agent;
  // null = user clicked the map background with no hero hit → deselect.
  useEffect(() => {
    const onHeroClicked = (id: unknown) => {
      if (id === null) handleSelectAgent(null);
      else if (typeof id === 'string') handleSelectAgent(id);
    };
    eventBridge.on('hero:clicked', onHeroClicked);
    return () => {
      eventBridge.off('hero:clicked', onHeroClicked);
    };
  }, [handleSelectAgent]);

  // Hide the HTML overlays (TopBar, PartyBar, etc.) while the BootScene is up.
  // VillageScene emits 'village:ready' after the world has rendered.
  useEffect(() => {
    const onReady = () => setVillageReady(true);
    eventBridge.on('village:ready', onReady);
    return () => eventBridge.off('village:ready', onReady);
  }, []);

  useEffect(() => {
    const onOpen = () => setSettingsOpen(true);
    eventBridge.on('settings:open', onOpen);
    return () => eventBridge.off('settings:open', onOpen);
  }, []);

  useEffect(() => {
    // Nothing before the first snapshot, so the scene's first list is the agents already there.
    if (configDirs === null) return;
    eventBridge.emit('agents:updated', agents);
  }, [agents, configDirs]);

  // Display preferences the Phaser scene renders (context bars, subagent links).
  useEffect(() => {
    eventBridge.emit('settings:updated', settings);
  }, [settings]);

  useEffect(() => {
    eventBridge.emit('selection:changed', selectedAgentId);
  }, [selectedAgentId]);

  useEffect(() => {
    if (connected) {
      eventBridge.emit('ws:connected');
    } else {
      eventBridge.emit('ws:disconnected');
    }
  }, [connected]);

  return (
    <div className="app-container">
      <PhaserGame />
      {villageReady && (
        <div className="overlay">
          <TopBar agents={agents} connected={connected} />
          <div className="app-banners">
            <NoInstallBanner configDirs={configDirs} connected={connected} />
          </div>
          <PartyBar
            agents={agents}
            selectedAgentId={selectedAgentId}
            onSelectAgent={handleSelectAgent}
          />
          {selectedAgent !== null && (
            <DetailPanel
              agent={selectedAgent}
              agents={agents}
              onClose={() => handleSelectAgent(null)}
              onSelectAgent={handleSelectAgent}
            />
          )}
          <ActivityFeed
            log={activityLog}
            agents={agents}
            selectedAgentId={selectedAgentId}
            onSelectAgent={handleSelectAgent}
          />
          <Toasts items={toasts} onActivate={handleSelectAgent} onDismiss={dismissToast} />
          <VillageTooltip agents={agents} />
        </div>
      )}
      {settingsOpen && (
        <SettingsPanel
          settings={settings}
          onChange={updateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
