import { useEffect, useRef, useState } from 'react';
import { Lock, TriangleAlert, Globe, Search, X } from 'lucide-react';
import { getAddressBarValue } from '@/utils/url';
import { useBrowserStore, type TabMeta } from '@/stores/browser.store';

export interface AddressBarProps {
  tab: TabMeta | null;
  onSubmit: (input: string) => void;
  onFocusChange?: (focused: boolean) => void;
  /** Incrementing counter that asks the field to take focus (new tab flow). */
  focusToken?: number;
}

const securityState = (tab: TabMeta | null): 'secure' | 'insecure' | 'error' => {
  if (tab?.error) return 'error';
  if (tab?.secure) return 'secure';
  return 'insecure';
};

/**
 * The address bar is a single input: it accepts URLs, search terms and intent links. While
 * focused the user's draft is authoritative; when it is blurred the value snaps back to the
 * tab's real URL so a cancelled edit never looks like a navigation.
 */
export function AddressBar({ tab, onSubmit, onFocusChange, focusToken }: AddressBarProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const url = tab?.url ?? '';
  const isEmptyTab = url === '';

  useEffect(() => {
    if (!focused) setDraft(getAddressBarValue(url));
  }, [url, focused]);

  // A new tab lands here with the cursor already in the field, the way Chrome does it.
  useEffect(() => {
    if (!focusToken) return;
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusToken]);

  const state = securityState(tab);
  const securityIcon =
    state === 'secure' ? (
      <Lock size={15} strokeWidth={2.3} />
    ) : state === 'error' ? (
      <TriangleAlert size={16} strokeWidth={2.2} />
    ) : (
      <Globe size={16} strokeWidth={2.1} />
    );

  return (
    <form
      className="v-addressbar"
      onSubmit={(event) => {
        event.preventDefault();
        const value = draft.trim();
        if (value.length === 0) return;
        inputRef.current?.blur();
        onSubmit(value);
      }}
      role="search"
    >
      {isEmptyTab ? (
        <span className="v-addressbar__security" aria-hidden="true">
          <Search size={16} strokeWidth={2.1} />
        </span>
      ) : (
        <button
          type="button"
          className={`v-addressbar__security v-addressbar__security--button ${
            state === 'secure' ? '' : state === 'error' ? 'v-addressbar__security--error' : 'v-addressbar__security--warn'
          }`}
          aria-label={
            state === 'secure'
              ? 'Connection details: secure HTTPS'
              : state === 'error'
                ? 'Connection details: this page has an error'
                : 'Connection details: not a secure connection'
          }
          title={
            state === 'secure' ? 'Connection is secure' : state === 'error' ? 'Page error' : 'Not secure'
          }
          data-testid="site-info"
          onClick={() => void useBrowserStore.getState().openSiteInfo()}
        >
          {securityIcon}
        </button>
      )}
      <input
        ref={inputRef}
        className="v-addressbar__input"
        data-testid="address-input"
        type="text"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        aria-label="Address and search"
        placeholder="Search Google or type a URL"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => {
          setFocused(true);
          onFocusChange?.(true);
          event.target.select();
        }}
        onBlur={() => {
          setFocused(false);
          onFocusChange?.(false);
          setDraft(getAddressBarValue(url));
        }}
      />
      {focused && draft.length > 0 ? (
        <button
          type="button"
          className="v-addressbar__clear"
          aria-label="Clear address"
          onClick={() => {
            setDraft('');
            inputRef.current?.focus();
          }}
        >
          <X size={14} strokeWidth={2.4} />
        </button>
      ) : null}
    </form>
  );
}
