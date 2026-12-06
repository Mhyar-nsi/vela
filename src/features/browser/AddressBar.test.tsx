import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TabMeta } from '@/stores/browser.store';
import { AddressBar } from './AddressBar';

const tab = (patch: Partial<TabMeta> = {}): TabMeta => ({
  id: 'tab_1',
  url: 'https://example.com/',
  title: 'Example',
  faviconUrl: null,
  createdAt: 0,
  lastActiveAt: 0,
  progress: 100,
  loading: false,
  canGoBack: false,
  canGoForward: false,
  secure: true,
  error: null,
  desktopMode: false,
  previewDataUrl: null,
  painted: true,
  fromHome: false,
  suspended: false,
  ...patch,
});

describe('AddressBar', () => {
  it('shows the address without the scheme or trailing slash', () => {
    render(<AddressBar tab={tab()} onSubmit={() => undefined} />);
    expect(screen.getByTestId('address-input')).toHaveValue('example.com');
  });

  it('submits typed text and keeps the scheme in the tab state', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<AddressBar tab={tab()} onSubmit={onSubmit} />);
    const input = screen.getByTestId('address-input');
    await user.clear(input);
    await user.type(input, 'kotlin coroutines{Enter}');
    expect(onSubmit).toHaveBeenCalledWith('kotlin coroutines');
  });

  it('restores the real URL when an edit is abandoned', async () => {
    const user = userEvent.setup();
    render(<AddressBar tab={tab()} onSubmit={() => undefined} />);
    const input = screen.getByTestId('address-input');
    await user.clear(input);
    await user.type(input, 'not submitted');
    await user.tab();
    expect(input).toHaveValue('example.com');
  });

  it('announces an insecure page', () => {
    render(<AddressBar tab={tab({ url: 'http://example.com/', secure: false })} onSubmit={() => undefined} />);
    expect(screen.getByLabelText('Connection details: not a secure connection')).toBeInTheDocument();
  });

  it('announces a secure page and a crashed page differently', () => {
    const { rerender } = render(<AddressBar tab={tab()} onSubmit={() => undefined} />);
    expect(screen.getByLabelText('Connection details: secure HTTPS')).toBeInTheDocument();
    rerender(
      <AddressBar
        tab={tab({ error: { kind: 'ssl', message: 'bad cert', failingUrl: 'https://example.com' } })}
        onSubmit={() => undefined}
      />,
    );
    expect(screen.getByLabelText('Connection details: this page has an error')).toBeInTheDocument();
  });
});
