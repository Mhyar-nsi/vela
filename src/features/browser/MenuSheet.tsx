import {
  Bookmark,
  BookmarkCheck,
  Code2,
  Download,
  Clock,
  Layers,
  Monitor,
  RotateCw,
  Settings,
  Share2,
  ShieldPlus,
  Sparkles,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { Sheet } from '@/components/ui';
import type { TabMeta } from '@/stores/browser.store';

export interface MenuAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}

export function MenuSheet({
  open,
  tab,
  bookmarked,
  capabilities,
  developerToolsEnabled,
  onClose,
  onReload,
  onShare,
  onToggleBookmark,
  onToggleDesktop,
  onNewTab,
  onCloseTab,
  onOpenScreen,
  onPrivate,
  onCloseAll,
  onCustomizeHome,
}: {
  open: boolean;
  tab: TabMeta | null;
  bookmarked: boolean;
  capabilities: { privateBrowsing: boolean };
  developerToolsEnabled: boolean;
  onClose: () => void;
  onReload: () => void;
  onShare: () => void;
  onToggleBookmark: () => void;
  onToggleDesktop: () => void;
  onNewTab: () => void;
  onCloseTab: () => void;
  onOpenScreen: (screen: 'bookmarks' | 'history' | 'downloads' | 'devtools' | 'extensions' | 'settings' | 'privacy') => void;
  onPrivate: () => void;
  onCloseAll: () => void;
  onCustomizeHome: () => void;
}) {
  const hasPage = Boolean(tab && tab.url !== '');
  const groups: MenuAction[][] = [
    [
      { id: 'new-tab', label: 'New tab', icon: <SquarePen size={17} />, onClick: onNewTab },
      {
        id: 'private',
        label: 'New private tab',
        icon: <ShieldPlus size={17} />,
        onClick: onPrivate,
        disabled: !capabilities.privateBrowsing,
      },
    ],
    [
      { id: 'reload', label: 'Reload', icon: <RotateCw size={17} />, onClick: onReload, disabled: !hasPage },
      {
        id: 'bookmark',
        label: bookmarked ? 'Remove bookmark' : 'Add bookmark',
        icon: bookmarked ? <BookmarkCheck size={17} /> : <Bookmark size={17} />,
        onClick: onToggleBookmark,
        disabled: !hasPage,
      },
      { id: 'share', label: 'Share page', icon: <Share2 size={17} />, onClick: onShare, disabled: !hasPage },
      {
        id: 'customize-home',
        label: 'Customize home page',
        icon: <Monitor size={17} />,
        onClick: onCustomizeHome,
      },
      {
        id: 'desktop',
        label: tab?.desktopMode ? 'Mobile site' : 'Desktop site',
        icon: <Monitor size={17} />,
        onClick: onToggleDesktop,
        disabled: !hasPage,
      },
    ],
    [
      { id: 'bookmarks', label: 'Bookmarks', icon: <Bookmark size={17} />, onClick: () => onOpenScreen('bookmarks') },
      { id: 'history', label: 'History', icon: <Clock size={17} />, onClick: () => onOpenScreen('history') },
      { id: 'downloads', label: 'Downloads', icon: <Download size={17} />, onClick: () => onOpenScreen('downloads') },
      {
        id: 'devtools',
        label: 'Developer tools',
        icon: <Code2 size={17} />,
        onClick: () => onOpenScreen('devtools'),
        disabled: !developerToolsEnabled,
      },
      {
        id: 'extensions',
        label: 'Extensions',
        icon: <Sparkles size={17} />,
        onClick: () => onOpenScreen('extensions'),
        disabled: !developerToolsEnabled,
      },
      { id: 'privacy', label: 'Privacy & data', icon: <ShieldPlus size={17} />, onClick: () => onOpenScreen('privacy') },
      { id: 'settings', label: 'Settings', icon: <Settings size={17} />, onClick: () => onOpenScreen('settings') },
    ],
    [
      {
        id: 'close-tab',
        label: 'Close this tab',
        icon: <Trash2 size={17} />,
        onClick: onCloseTab,
        danger: true,
        disabled: !tab,
      },
      {
        id: 'close-all',
        label: 'Close all tabs',
        icon: <Layers size={17} />,
        onClick: onCloseAll,
        danger: true,
        disabled: !tab,
      },
    ],
  ];

  return (
    <Sheet open={open} title="Menu" onClose={onClose} testId="menu-sheet">
      {groups.map((group, index) => (
        <div className="v-list" key={index} style={{ marginBottom: 10 }}>
          {group.map((action) => (
            <button
              key={action.id}
              type="button"
              className={`v-row ${action.danger ? 'v-row--danger' : ''}`}
              onClick={() => {
                onClose();
                action.onClick();
              }}
              disabled={action.disabled}
              style={action.disabled ? { opacity: 0.4 } : undefined}
            >
              <span className="v-row__icon">{action.icon}</span>
              <span className="v-row__main">
                <span className="v-row__title">{action.label}</span>
              </span>
            </button>
          ))}
        </div>
      ))}
    </Sheet>
  );
}
