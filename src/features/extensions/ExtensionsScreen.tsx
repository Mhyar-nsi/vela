import { useState } from 'react';
import { ChevronDown, ChevronRight, Code2, Download, FileText, Network, Palette, Wrench } from 'lucide-react';
import { Note, Screen } from '@/components/ui';
import { useNavigationStore } from '@/stores/navigation.store';
import { useExtensionsStore, type ExtensionId } from '@/stores/extensions.store';
import {
  ColorPickerTool,
  CssInjectorTool,
  FontFinderTool,
  ImageGrabberTool,
  InspectorTool,
  RemoteDebugTool,
} from './tools';

interface BuiltInExtension {
  id: ExtensionId;
  name: string;
  description: string;
  icon: typeof Palette;
}

const EXTENSIONS: BuiltInExtension[] = [
  {
    id: 'color-picker',
    name: 'Colour picker',
    description: 'Freeze the page and sample any pixel — hex, RGB, HSL and contrast.',
    icon: Palette,
  },
  {
    id: 'element-inspector',
    name: 'Element inspector',
    description: 'Tap a rendered element to read its selector, box, font and colours.',
    icon: Wrench,
  },
  {
    id: 'css-injector',
    name: 'CSS injector',
    description: 'Apply your own stylesheet to the current site, saved per origin.',
    icon: Code2,
  },
  {
    id: 'font-finder',
    name: 'Font finder',
    description: 'List every font stack the page uses, with the sizes each one renders.',
    icon: FileText,
  },
  {
    id: 'image-grabber',
    name: 'Image grabber',
    description: 'Collect every image on the page and open any of them in a new tab.',
    icon: Download,
  },
  {
    id: 'remote-inspect',
    name: 'Remote inspect',
    description: 'Expose tabs to chrome://inspect on a connected computer.',
    icon: Network,
  },
];

function ToolFor({ id }: { id: ExtensionId }) {
  switch (id) {
    case 'color-picker':
      return <ColorPickerTool />;
    case 'element-inspector':
      return <InspectorTool />;
    case 'css-injector':
      return <CssInjectorTool />;
    case 'font-finder':
      return <FontFinderTool />;
    case 'image-grabber':
      return <ImageGrabberTool />;
    case 'remote-inspect':
      return <RemoteDebugTool />;
  }
}

/**
 * Built-in extensions.
 *
 * Android WebView has no extension model and cannot run Chrome Web Store packages, so Vela
 * ships focused, native equivalents: each one works on the real page and is off the page's
 * JavaScript surface — no host permissions to grant and nothing to install.
 */
export function ExtensionsScreen() {
  const pop = useNavigationStore((state) => state.pop);
  const enabled = useExtensionsStore((state) => state.enabled);
  const toggle = useExtensionsStore((state) => state.toggle);
  const [expanded, setExpanded] = useState<ExtensionId | null>('color-picker');

  return (
    <Screen
      title="Extensions"
      subtitle={`${EXTENSIONS.length} built-in tools`}
      onBack={pop}
    >
      <Note tone="info">
        Android WebView cannot load Chrome Web Store extensions. These tools are built into Vela
        and run against the live page — enable the ones you want and open them here.
      </Note>

      <div className="v-tool-grid" style={{ marginTop: 12 }}>
        {EXTENSIONS.map((extension) => {
          const Icon = extension.icon;
          const open = expanded === extension.id;
          const active = enabled[extension.id] !== false;
          return (
            <section className="v-tool" key={extension.id}>
              <div className="v-tool__head" style={{ paddingRight: 10 }}>
                <button
                  type="button"
                  className="v-tool__expand"
                  aria-expanded={open}
                  onClick={() => setExpanded(open ? null : extension.id)}
                >
                  <span className="v-row__icon" style={{ width: 32, height: 32 }}>
                    <Icon size={16} strokeWidth={1.9} />
                  </span>
                  <span className="v-row__main">
                    <span className="v-row__title">{extension.name}</span>
                    <span className="v-row__sub" style={{ whiteSpace: 'normal' }}>
                      {extension.description}
                    </span>
                  </span>
                  {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                <button
                  type="button"
                  className={`v-chip ${active ? 'v-chip--active' : ''}`}
                  aria-pressed={active}
                  aria-label={`${active ? 'Disable' : 'Enable'} ${extension.name}`}
                  onClick={() => toggle(extension.id)}
                >
                  {active ? 'On' : 'Off'}
                </button>
              </div>
              {open ? (
                <div className="v-tool__body">
                  {active ? (
                    <ToolFor id={extension.id} />
                  ) : (
                    <p className="v-hint" style={{ margin: 0 }}>
                      This extension is turned off. Enable it to use it on the current page.
                    </p>
                  )}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </Screen>
  );
}
