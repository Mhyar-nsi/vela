import { FileText, Info, Network, Terminal, Wrench } from 'lucide-react';
import { Screen } from '@/components/ui';
import { selectActiveTab, useBrowserStore } from '@/stores/browser.store';
import { useDevToolsStore, type DevToolsPanel } from '@/stores/devtools.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { ConsolePanel } from './ConsolePanel';
import { SourcePanel } from './SourcePanel';
import { NetworkPanel } from './NetworkPanel';
import { InfoPanel } from './InfoPanel';
import { UtilitiesPanel } from './UtilitiesPanel';
import { getDisplayHost } from '@/utils/url';

const PANELS: { id: DevToolsPanel; label: string; icon: typeof Terminal }[] = [
  { id: 'console', label: 'Console', icon: Terminal },
  { id: 'source', label: 'Source', icon: FileText },
  { id: 'network', label: 'Network', icon: Network },
  { id: 'info', label: 'Info', icon: Info },
  { id: 'utilities', label: 'Tools', icon: Wrench },
];

/**
 * Developer tools. Everything here reports what Android actually provides; panels whose data
 * source does not exist on the current engine say so instead of showing an empty fake list.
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
          <div className="v-segmented" role="tablist" aria-label="Developer tools panels">
            {PANELS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={panel === item.id}
                  className={`v-segmented__item ${panel === item.id ? 'v-segmented__item--active' : ''}`}
                  onClick={() => setPanel(item.id)}
                >
                  <Icon size={14} strokeWidth={2} />
                  <span className="v-segmented__label">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="v-devtools__body">
          {panel === 'console' ? <ConsolePanel /> : null}
          {panel === 'source' ? <SourcePanel /> : null}
          {panel === 'network' ? <NetworkPanel /> : null}
          {panel === 'info' ? <InfoPanel /> : null}
          {panel === 'utilities' ? <UtilitiesPanel /> : null}
        </div>
      </div>
    </Screen>
  );
}
