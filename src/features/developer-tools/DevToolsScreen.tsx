import {
  Clock,
  Code2,
  Database,
  FileText,
  Info,
  Network,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';
import { Screen } from '@/components/ui';
import { selectActiveTab, useBrowserStore } from '@/stores/browser.store';
import { useDevToolsStore, type DevToolsPanel } from '@/stores/devtools.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { ConsolePanel } from './ConsolePanel';
import { SourcePanel } from './SourcePanel';
import { NetworkPanel } from './NetworkPanel';
import { InfoPanel } from './InfoPanel';
import { UtilitiesPanel } from './UtilitiesPanel';
import { StoragePanel } from './StoragePanel';
import { InspectorTool, RemoteDebugTool, TimingPanel } from '@/features/extensions/tools';
import { getDisplayHost } from '@/utils/url';

const PANELS: { id: DevToolsPanel; label: string; icon: typeof Terminal }[] = [
  { id: 'console', label: 'Console', icon: Terminal },
  { id: 'elements', label: 'Elements', icon: Code2 },
  { id: 'source', label: 'Source', icon: FileText },
  { id: 'network', label: 'Network', icon: Network },
  { id: 'storage', label: 'Storage', icon: Database },
  { id: 'timing', label: 'Timing', icon: Clock },
  { id: 'info', label: 'Info', icon: Info },
  { id: 'inspect', label: 'Inspect', icon: ShieldCheck },
  { id: 'utilities', label: 'Tools', icon: Wrench },
];

/**
 * Developer tools. Everything here reports what Android actually provides; panels whose data
 * source does not exist on the current engine say so instead of showing an empty fake list.
 *
 * The panel bar scrolls horizontally: nine tools do not fit a phone, and shrinking them until
 * the icons clip was worse than letting the row scroll.
 */
export function DevToolsScreen() {
  const pop = useNavigationStore((state) => state.pop);
  const panel = useDevToolsStore((state) => state.panel);
  const setPanel = useDevToolsStore((state) => state.setPanel);
  const tab = useBrowserStore(selectActiveTab);

  return (
    <Screen
      title="Developer tools"
      subtitle={tab && tab.url !== '' ? getDisplayHost(tab.url) : 'No page loaded'}
      onBack={pop}
      fixed
    >
      <div className="v-devtools">
        <div className="v-devtools__panels">
          <div className="v-toolbar-tabs" role="tablist" aria-label="Developer tools panels">
            {PANELS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={panel === item.id}
                  className={`v-toolbar-tab ${panel === item.id ? 'v-toolbar-tab--active' : ''}`}
                  onClick={() => setPanel(item.id)}
                >
                  <Icon size={14} strokeWidth={2} />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="v-devtools__body">
          {panel === 'console' ? <ConsolePanel /> : null}
          {panel === 'elements' ? (
            <div style={{ padding: '0 14px 20px', overflowY: 'auto' }}>
              <InspectorTool />
            </div>
          ) : null}
          {panel === 'source' ? <SourcePanel /> : null}
          {panel === 'network' ? <NetworkPanel /> : null}
          {panel === 'storage' ? <StoragePanel /> : null}
          {panel === 'timing' ? <TimingPanel /> : null}
          {panel === 'info' ? <InfoPanel /> : null}
          {panel === 'inspect' ? (
            <div style={{ padding: '0 14px 20px', overflowY: 'auto' }}>
              <RemoteDebugTool />
            </div>
          ) : null}
          {panel === 'utilities' ? <UtilitiesPanel /> : null}
        </div>
      </div>
    </Screen>
  );
}
