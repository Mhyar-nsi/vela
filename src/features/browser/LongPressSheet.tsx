import { ExternalLink, Copy, Image, Link2, SquareArrowOutUpRight } from 'lucide-react';
import { Sheet } from '@/components/ui';
import { useBrowserStore } from '@/stores/browser.store';
import { getDisplayHost } from '@/utils/url';
import { copyText } from '@/utils/clipboard';
import { getEngine } from '@/services/native-browser/runtime';

/** Actions for a long-pressed link or image, populated by the native hit test. */
export function LongPressSheet() {
  const target = useBrowserStore((state) => state.longPress);
  const dismiss = useBrowserStore((state) => state.dismissLongPress);
  const navigateTo = useBrowserStore((state) => state.navigateTo);
  const navigate = useBrowserStore((state) => state.navigate);
  const notify = useBrowserStore((state) => state.notify);
  const share = async (url: string): Promise<void> => {
    try {
      await getEngine().share({ url, title: getDisplayHost(url) });
    } catch {
      notify('Could not share this link', 'error');
    }
  };

  if (!target) return null;
  const link = target.url;
  const image = target.imageUrl;

  const copy = async (value: string, message: string): Promise<void> => {
    const ok = await copyText(value);
    notify(ok ? message : 'Clipboard is unavailable', ok ? 'info' : 'error');
    dismiss();
  };

  return (
    <Sheet
      open
      title="Link actions"
      subtitle={link ?? image ?? ''}
      onClose={dismiss}
      testId="link-actions"
    >
      <div className="v-list">
        {link ? (
          <>
            <button
              type="button"
              className="v-row"
              onClick={() => {
                dismiss();
                void navigateTo(link, { newTab: true });
              }}
            >
              <span className="v-row__icon">
                <SquareArrowOutUpRight size={17} />
              </span>
              <span className="v-row__main">
                <span className="v-row__title">Open in new tab</span>
                <span className="v-row__sub">{getDisplayHost(link)}</span>
              </span>
            </button>
            <button
              type="button"
              className="v-row"
              onClick={() => {
                dismiss();
                void navigate(link);
              }}
            >
              <span className="v-row__icon">
                <Link2 size={17} />
              </span>
              <span className="v-row__main">
                <span className="v-row__title">Open in this tab</span>
              </span>
            </button>
            <button type="button" className="v-row" onClick={() => void copy(link, 'Link copied')}>
              <span className="v-row__icon">
                <Copy size={17} />
              </span>
              <span className="v-row__main">
                <span className="v-row__title">Copy link address</span>
              </span>
            </button>
            <button
              type="button"
              className="v-row"
              onClick={() => {
                dismiss();
                void share(link);
              }}
            >
              <span className="v-row__icon">
                <ExternalLink size={17} />
              </span>
              <span className="v-row__main">
                <span className="v-row__title">Share link</span>
              </span>
            </button>
          </>
        ) : null}
        {image ? (
          <button
            type="button"
            className="v-row"
            onClick={() => {
              dismiss();
              void navigateTo(image, { newTab: true });
            }}
          >
            <span className="v-row__icon">
              <Image size={17} />
            </span>
            <span className="v-row__main">
              <span className="v-row__title">Open image in new tab</span>
            </span>
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}
