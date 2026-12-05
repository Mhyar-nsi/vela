import { describe, expect, it } from 'vitest';
import {
  base64Decode,
  base64Encode,
  decodeJwt,
  decodeUrlComponent,
  encodeUrlComponent,
  formatHtml,
  formatJson,
  minifyJson,
  parseColor,
  parseHeaders,
} from './code-tools';

describe('JSON tools', () => {
  it('formats valid JSON with two-space indentation', () => {
    const result = formatJson('{"a":1,"b":[2,3]}');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('\n  "a": 1');
  });

  it('reports a parse error instead of throwing', () => {
    const result = formatJson('{"a":}');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
  });

  it('minifies JSON', () => {
    const result = minifyJson('{\n  "a": 1\n}');
    expect(result.ok && result.value).toBe('{"a":1}');
  });
});

describe('HTML formatter', () => {
  it('indents nested elements and keeps inline text together', () => {
    const result = formatHtml('<div><p>Hello</p><br><span>x</span></div>');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBe(
        ['<div>', '  <p>Hello</p>', '  <br>', '  <span>x</span>', '</div>'].join('\n'),
      );
    }
  });

  it('leaves script bodies untouched', () => {
    const source = '<div><script>if (a < b) { x(); }</script></div>';
    const result = formatHtml(source);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('if (a < b) { x(); }');
  });

  it('rejects input that is not HTML', () => {
    expect(formatHtml('just words').ok).toBe(false);
  });
});

describe('encoding tools', () => {
  it('round-trips URL components', () => {
    const encoded = encodeUrlComponent('a b&c/d');
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;
    expect(encoded.value).toBe('a%20b%26c%2Fd');
    const decoded = decodeUrlComponent(encoded.value);
    expect(decoded.ok && decoded.value).toBe('a b&c/d');
  });

  it('rejects malformed percent encoding', () => {
    expect(decodeUrlComponent('%E0%A4%A').ok).toBe(false);
  });

  it('round-trips unicode through Base64', () => {
    const encoded = base64Encode('héllo 🌍');
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;
    const decoded = base64Decode(encoded.value);
    expect(decoded.ok && decoded.value).toBe('héllo 🌍');
  });

  it('rejects invalid Base64', () => {
    expect(base64Decode('***').ok).toBe(false);
  });
});

const encodeOrThrow = (value: string): string => {
  const result = base64Encode(value);
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

describe('JWT decoder', () => {
  const header = encodeOrThrow(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = encodeOrThrow(
    JSON.stringify({ sub: '1234', iss: 'vela', iat: 1_700_000_000, exp: 1_700_003_600 }),
  );
  const token = `${header.replace(/=/g, '')}.${payload.replace(/=/g, '')}.sig`;

  it('decodes header and payload and detects expiry', () => {
    const result = decodeJwt(token, 1_700_003_600_000);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.payload['sub']).toBe('1234');
    expect(result.value.expired).toBe(true);
    expect(result.value.expiresAt).toBe(1_700_003_600_000);
  });

  it('rejects a token without three segments', () => {
    expect(decodeJwt('abc.def').ok).toBe(false);
  });
});

describe('colour parser', () => {
  it('parses hex and converts to rgb and hsl', () => {
    const result = parseColor('#5c8dff');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.rgba).toEqual({ r: 92, g: 141, b: 255, a: 1 });
    expect(result.value.hex).toBe('#5c8dff');
    expect(result.value.hsl.h).toBe(222);
  });

  it('parses rgb() and hsl()', () => {
    const rgb = parseColor('rgb(0 0 0)');
    expect(rgb.ok && rgb.value.hex).toBe('#000000');
    const hsl = parseColor('hsl(0, 100%, 50%)');
    expect(hsl.ok && hsl.value.hex).toBe('#ff0000');
  });

  it('reports unsupported input', () => {
    expect(parseColor('not-a-colour').ok).toBe(false);
  });
});

describe('header parser', () => {
  it('splits headers and reports malformed lines', () => {
    const result = parseHeaders('Content-Type: text/html\nX-Trace: abc\nbroken-line');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.headers).toHaveLength(2);
    expect(result.value.headers[1]?.value).toBe('abc');
    expect(result.value.invalid).toEqual(['broken-line']);
  });

  it('preserves values containing colons', () => {
    const result = parseHeaders('Location: https://example.com/a');
    expect(result.ok && result.value.headers[0]?.value).toBe('https://example.com/a');
  });
});
