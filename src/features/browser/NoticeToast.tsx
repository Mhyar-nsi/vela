import { useEffect } from 'react';
import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { useBrowserStore } from '@/stores/browser.store';

/** Transient status line for navigation outcomes, permission results and download events. */
export function NoticeToast() {
  const notice = useBrowserStore((state) => state.notice);
  const dismiss = useBrowserStore((state) => state.dismissNotice);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(dismiss, 3200);
    return () => window.clearTimeout(timer);
  }, [notice, dismiss]);

  if (!notice) return null;
  const Icon = notice.tone === 'error' ? CircleAlert : notice.tone === 'warning' ? TriangleAlert : Info;
  return (
    <div className={`v-toast ${notice.tone === 'error' ? 'v-toast--error' : notice.tone === 'warning' ? 'v-toast--warning' : ''}`} role="status">
      <Icon size={15} strokeWidth={2.2} />
      <span>{notice.message}</span>
    </div>
  );
}
