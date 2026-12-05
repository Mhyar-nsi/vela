import { useEffect } from 'react';
import {
  Ban,
  Download,
  ExternalLink,
  FolderOpen,
  Pause,
  Play,
  RefreshCw,
  Share2,
  Trash2,
} from 'lucide-react';
import { EmptyState, IconButton, Note, Screen } from '@/components/ui';
import { useDownloadsStore } from '@/stores/downloads.store';
import { useBrowserStore } from '@/stores/browser.store';
import { useNavigationStore } from '@/stores/navigation.store';
import { formatBytes, percent, formatRelativeTime } from '@/utils/format';
import { copyText } from '@/utils/clipboard';

const statusTone = (status: string): string => {
  if (status === 'successful') return 'v-badge--ok';
  if (status === 'failed' || status === 'canceled') return 'v-badge--danger';
  if (status === 'paused') return 'v-badge--warn';
  return 'v-badge--accent';
};

export function DownloadsScreen() {
  const pop = useNavigationStore((state) => state.pop);
  const items = useDownloadsStore((state) => state.items);
  const loading = useDownloadsStore((state) => state.loading);
  const error = useDownloadsStore((state) => state.error);
  const refresh = useDownloadsStore((state) => state.refresh);
  const pause = useDownloadsStore((state) => state.pause);
  const resume = useDownloadsStore((state) => state.resume);
  const cancel = useDownloadsStore((state) => state.cancel);
  const remove = useDownloadsStore((state) => state.remove);
  const open = useDownloadsStore((state) => state.open);
  const share = useDownloadsStore((state) => state.share);
  const retry = useDownloadsStore((state) => state.retry);
  const clearCompleted = useDownloadsStore((state) => state.clearCompleted);
  const capabilities = useBrowserStore((state) => state.capabilities);
  const notify = useBrowserStore((state) => state.notify);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const guard = async (action: () => Promise<void>, message: string): Promise<void> => {
    try {
      await action();
    } catch (caught) {
      notify(caught instanceof Error ? caught.message : message, 'error');
    }
  };

  return (
    <Screen
      title="Downloads"
      subtitle={`${items.length} ${items.length === 1 ? 'file' : 'files'}`}
      onBack={pop}
      actions={
        <>
          <IconButton label="Refresh" onClick={() => void refresh()}>
            <RefreshCw size={18} className={loading ? 'spin' : undefined} />
          </IconButton>
          <IconButton
            label="Clear completed"
            onClick={() => void clearCompleted()}
            disabled={items.length === 0}
          >
            <Trash2 size={18} />
          </IconButton>
        </>
      }
    >
      {!capabilities.downloads ? (
        <div style={{ marginBottom: 12 }}>
          <Note tone="info">
            Downloads are handled by Android's DownloadManager and are only available in the Android
            app. The web preview cannot write files.
          </Note>
        </div>
      ) : null}

      {error ? (
        <div style={{ marginBottom: 12 }}>
          <Note>{error}</Note>
        </div>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          icon={<Download size={22} />}
          title="No downloads"
          description="Files you download from a page appear here with live progress, and can be paused, resumed or shared."
        />
      ) : (
        <div className="v-list">
          {items.map((item) => {
            const progress = percent(item.bytesDownloaded, item.bytesTotal);
            const active = item.status === 'running' || item.status === 'pending';
            return (
              <div key={item.id} style={{ padding: '12px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <span className="v-row__icon">
                    <Download size={16} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="v-row__title">{item.fileName}</div>
                    <div className="v-row__sub">
                      {formatBytes(item.bytesDownloaded)}
                      {item.bytesTotal > 0 ? ` of ${formatBytes(item.bytesTotal)}` : ''} ·{' '}
                      {formatRelativeTime(item.startedAt)}
                    </div>
                    {item.reason ? (
                      <div className="v-row__sub" style={{ color: 'var(--v-danger)', whiteSpace: 'normal' }}>
                        {item.reason}
                      </div>
                    ) : null}
                  </div>
                  <span className={`v-badge ${statusTone(item.status)}`}>{item.status}</span>
                </div>

                {active || item.status === 'paused' ? (
                  <div
                    style={{
                      height: 4,
                      marginTop: 10,
                      borderRadius: 2,
                      background: 'var(--v-surface-3)',
                      overflow: 'hidden',
                    }}
                    role="progressbar"
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Download progress for ${item.fileName}`}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${item.bytesTotal > 0 ? progress : 18}%`,
                        background: 'var(--v-accent)',
                        transition: 'width 240ms ease-out',
                      }}
                    />
                  </div>
                ) : null}

                <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                  {item.status === 'running' || item.status === 'pending' ? (
                    <>
                      <button type="button" className="v-btn" onClick={() => void guard(() => pause(item.id), 'Cannot pause')}>
                        <Pause size={14} /> Pause
                      </button>
                      <button type="button" className="v-btn" onClick={() => void guard(() => cancel(item.id), 'Cannot cancel')}>
                        <Ban size={14} /> Cancel
                      </button>
                    </>
                  ) : null}
                  {item.status === 'paused' ? (
                    <>
                      <button type="button" className="v-btn" onClick={() => void guard(() => resume(item.id), 'Cannot resume')}>
                        <Play size={14} /> Resume
                      </button>
                      <button type="button" className="v-btn" onClick={() => void guard(() => cancel(item.id), 'Cannot cancel')}>
                        <Ban size={14} /> Cancel
                      </button>
                    </>
                  ) : null}
                  {item.status === 'failed' || item.status === 'canceled' ? (
                    <button type="button" className="v-btn" onClick={() => void guard(() => retry(item.id), 'Cannot retry')}>
                      <RefreshCw size={14} /> Retry
                    </button>
                  ) : null}
                  {item.status === 'successful' ? (
                    <>
                      <button type="button" className="v-btn v-btn--primary" onClick={() => void guard(() => open(item.id), 'No app can open this file')}>
                        <FolderOpen size={14} /> Open
                      </button>
                      <button type="button" className="v-btn" onClick={() => void guard(() => share(item.id), 'Cannot share')}>
                        <Share2 size={14} /> Share
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    className="v-btn v-btn--ghost"
                    onClick={() => void guard(() => remove(item.id), 'Cannot remove')}
                    aria-label={`Remove ${item.fileName}`}
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                  <button
                    type="button"
                    className="v-btn v-btn--ghost"
                    onClick={() => {
                      void copyDownloadUrl(item.url);
                    }}
                    aria-label="Copy download address"
                  >
                    <ExternalLink size={14} /> Copy URL
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="v-hint">
        Downloads are written to app-specific storage, so no storage permission is required. Files can
        be opened or shared through the system.
      </p>
    </Screen>
  );

  async function copyDownloadUrl(url: string): Promise<void> {
    const ok = await copyText(url);
    notify(ok ? 'Download address copied' : 'Clipboard is unavailable', ok ? 'info' : 'error');
  }
}
