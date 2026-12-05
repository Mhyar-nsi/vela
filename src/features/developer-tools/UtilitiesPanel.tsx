import { useState } from 'react';
import { ChevronDown, ChevronRight, Copy } from 'lucide-react';
import {
  base64Decode,
  base64Encode,
  decodeJwt,
  decodeUrlComponent,
  encodeFullUrl,
  encodeUrlComponent,
  formatHtml,
  formatJson,
  minifyJson,
  parseColor,
  parseHeaders,
  type ToolResult,
} from '@/utils/code-tools';
import { copyText } from '@/utils/clipboard';
import { useBrowserStore } from '@/stores/browser.store';

function ToolCard({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="v-tool">
      <button type="button" className="v-tool__head" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span>{title}</span>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </button>
      {open ? <div className="v-tool__body">{children}</div> : null}
    </section>
  );
}

function Output({ result }: { result: ToolResult<string> | null }) {
  if (!result) return null;
  return (
    <>
      {result.ok ? <pre className="v-code__output">{result.value}</pre> : <p className="v-hint v-hint--danger">{result.error}</p>}
    </>
  );
}

function JsonTool() {
  const [input, setInput] = useState('');
  const [result, setResult] = useState<ToolResult<string> | null>(null);
  return (
    <>
      <textarea
        className="v-field"
        style={{ minHeight: 96, width: '100%' }}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder='{"hello":"world"}'
        aria-label="JSON input"
      />
      <div className="v-tool__row">
        <button type="button" className="v-btn" onClick={() => setResult(formatJson(input))}>
          Format
        </button>
        <button type="button" className="v-btn" onClick={() => setResult(minifyJson(input))}>
          Minify
        </button>
      </div>
      <Output result={result} />
    </>
  );
}

function HtmlTool() {
  const [input, setInput] = useState('');
  const [result, setResult] = useState<ToolResult<string> | null>(null);
  return (
    <>
      <textarea
        className="v-field"
        style={{ minHeight: 96, width: '100%' }}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder="<div><p>hello</p></div>"
        aria-label="HTML input"
      />
      <button type="button" className="v-btn" onClick={() => setResult(formatHtml(input))}>
        Format HTML
      </button>
      <Output result={result} />
    </>
  );
}

function UrlTool() {
  const [input, setInput] = useState('');
  const [result, setResult] = useState<ToolResult<string> | null>(null);
  return (
    <>
      <textarea
        className="v-field"
        style={{ minHeight: 72, width: '100%' }}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder="a b&c or https://example.com/a b"
        aria-label="URL input"
      />
      <div className="v-tool__row" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="v-btn" onClick={() => setResult(encodeUrlComponent(input))}>
          Encode component
        </button>
        <button type="button" className="v-btn" onClick={() => setResult(decodeUrlComponent(input))}>
          Decode
        </button>
        <button type="button" className="v-btn" onClick={() => setResult(encodeFullUrl(input))}>
          Encode URL
        </button>
      </div>
      <Output result={result} />
    </>
  );
}

function Base64Tool() {
  const [input, setInput] = useState('');
  const [result, setResult] = useState<ToolResult<string> | null>(null);
  return (
    <>
      <textarea
        className="v-field"
        style={{ minHeight: 72, width: '100%' }}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder="text or Base64"
        aria-label="Base64 input"
      />
      <div className="v-tool__row">
        <button type="button" className="v-btn" onClick={() => setResult(base64Encode(input))}>
          Encode
        </button>
        <button type="button" className="v-btn" onClick={() => setResult(base64Decode(input))}>
          Decode
        </button>
      </div>
      <Output result={result} />
    </>
  );
}

function JwtTool() {
  const [input, setInput] = useState('');
  const result = decodeJwt(input);
  return (
    <>
      <textarea
        className="v-field"
        style={{ minHeight: 84, width: '100%' }}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder="eyJhbGciOi…"
        aria-label="JWT input"
        spellCheck={false}
      />
      {input.trim().length === 0 ? (
        <p className="v-hint">Decoding only. The signature is never verified — do not treat this as authentication.</p>
      ) : result.ok ? (
        <>
          <pre className="v-code__output">{JSON.stringify(result.value.header, null, 2)}</pre>
          <pre className="v-code__output">{JSON.stringify(result.value.payload, null, 2)}</pre>
          <p className="v-hint">
            {result.value.expired === null
              ? 'No exp claim.'
              : result.value.expired
                ? `Expired ${result.value.expiresAt ? new Date(result.value.expiresAt).toLocaleString() : ''}`
                : `Valid until ${result.value.expiresAt ? new Date(result.value.expiresAt).toLocaleString() : ''}`}
            {' · '}signature not verified
          </p>
        </>
      ) : (
        <p className="v-hint v-hint--danger">{result.error}</p>
      )}
    </>
  );
}

function ColorTool() {
  const [input, setInput] = useState('#5c8dff');
  const result = parseColor(input);
  return (
    <>
      <div className="v-tool__row">
        <span
          className="v-swatch"
          style={{ background: result.ok ? result.value.hex : 'transparent' }}
          aria-hidden="true"
        />
        <div className="v-field" style={{ flex: 1 }}>
          <input
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            aria-label="Colour value"
            spellCheck={false}
          />
        </div>
      </div>
      {result.ok ? (
        <>
          <pre className="v-code__output">
            {[
              `hex   ${result.value.hex}`,
              `rgb   rgba(${result.value.rgba.r}, ${result.value.rgba.g}, ${result.value.rgba.b}, ${result.value.rgba.a})`,
              `hsl   hsl(${result.value.hsl.h}, ${result.value.hsl.s}%, ${result.value.hsl.l}%)`,
              `contrast on white ${result.value.contrastOnWhite}:1`,
              `contrast on black ${result.value.contrastOnBlack}:1`,
            ].join('\n')}
          </pre>
          <button
            type="button"
            className="v-btn"
            onClick={() => {
              void copyText(result.value.hex);
            }}
          >
            <Copy size={14} /> Copy hex
          </button>
        </>
      ) : (
        <p className="v-hint v-hint--danger">{result.error}</p>
      )}
    </>
  );
}

function HeaderTool() {
  const [input, setInput] = useState('');
  const result = parseHeaders(input);
  return (
    <>
      <textarea
        className="v-field"
        style={{ minHeight: 84, width: '100%' }}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder={'Content-Type: text/html\nCache-Control: no-store'}
        aria-label="HTTP headers input"
        spellCheck={false}
      />
      {result.ok ? (
        <div className="v-list">
          {result.value.headers.map((header, index) => (
            <div className="v-row v-row--static" key={`${header.name}-${index}`}>
              <span className="v-row__main">
                <span className="v-row__title" style={{ fontFamily: 'var(--v-mono)', fontSize: 12 }}>
                  {header.name}
                </span>
                <span className="v-row__sub" style={{ whiteSpace: 'normal' }}>
                  {header.value}
                </span>
              </span>
            </div>
          ))}
          {result.value.invalid.map((line) => (
            <div className="v-row v-row--static" key={line}>
              <span className="v-row__sub" style={{ color: 'var(--v-danger)' }}>
                Not a header: {line}
              </span>
            </div>
          ))}
        </div>
      ) : input.trim().length > 0 ? (
        <p className="v-hint v-hint--danger">{result.error}</p>
      ) : null}
    </>
  );
}

/**
 * Offline developer utilities. They never touch the loaded page, so they work even when a site
 * has failed to load.
 */
export function UtilitiesPanel() {
  const notify = useBrowserStore((state) => state.notify);
  return (
    <div style={{ padding: '0 14px 24px', overflowY: 'auto' }}>
      <p className="v-hint" style={{ marginTop: 0 }}>
        These tools run entirely on device and do not inspect the current page.
      </p>
      <div className="v-tool-grid">
        <ToolCard title="JSON formatter">
          <JsonTool />
        </ToolCard>
        <ToolCard title="HTML formatter">
          <HtmlTool />
        </ToolCard>
        <ToolCard title="URL encoder / decoder">
          <UrlTool />
        </ToolCard>
        <ToolCard title="Base64 encoder / decoder">
          <Base64Tool />
        </ToolCard>
        <ToolCard title="JWT decoder">
          <JwtTool />
        </ToolCard>
        <ToolCard title="Colour picker">
          <ColorTool />
        </ToolCard>
        <ToolCard title="HTTP header viewer">
          <HeaderTool />
        </ToolCard>
      </div>
      <button
        type="button"
        className="v-btn v-btn--ghost v-btn--block"
        style={{ marginTop: 10 }}
        onClick={() => void copyText(navigator.userAgent).then((ok) => notify(ok ? 'User agent copied' : 'Clipboard unavailable', ok ? 'info' : 'error'))}
      >
        Copy this app's user agent
      </button>
    </div>
  );
}
