/**
 * Pure, dependency-free developer utilities. Each function returns a discriminated result
 * instead of throwing, so the UI can show an actionable error under the input.
 */

export type ToolResult<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const pass = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });

export function formatJson(input: string, indent = 2): ToolResult<string> {
  const trimmed = input.trim();
  if (trimmed.length === 0) return fail('Paste JSON to format');
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return pass(JSON.stringify(parsed, null, indent));
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Invalid JSON');
  }
}

export function minifyJson(input: string): ToolResult<string> {
  const trimmed = input.trim();
  if (trimmed.length === 0) return fail('Paste JSON to minify');
  try {
    return pass(JSON.stringify(JSON.parse(trimmed)));
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Invalid JSON');
  }
}

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const RAW_TEXT_ELEMENTS = new Set(['script', 'style', 'pre', 'textarea']);

/**
 * A conservative HTML pretty-printer.
 *
 * It only re-indents; it never rewrites attributes or content. Text that fits on one line with
 * its element stays inline, raw-text elements (`script`, `style`, `pre`, `textarea`) keep their
 * contents byte-for-byte, and malformed markup is left as-is rather than "repaired".
 */
export function formatHtml(input: string, indentSize = 2): ToolResult<string> {
  const source = input.trim();
  if (source.length === 0) return fail('Paste HTML to format');
  if (!source.includes('<')) return fail('That does not look like HTML');

  const pad = (level: number): string => ' '.repeat(Math.max(0, level) * indentSize);
  const tokens = source.split(/(<[^>]*>)/g).filter((token) => token.length > 0);
  const lines: string[] = [];
  let level = 0;
  let inline = '';

  const flushInline = (): void => {
    if (inline.trim().length > 0) lines.push(pad(level) + inline.trim());
    inline = '';
  };

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? '';
    if (!token.startsWith('<')) {
      const text = token.replace(/\s+/g, ' ').trim();
      if (text.length === 0) continue;
      if (text.length <= 90 && !text.includes('\n')) {
        inline += text;
      } else {
        flushInline();
        lines.push(pad(level) + text);
      }
      continue;
    }

    const isClosing = /^<\//.test(token);
    const isComment = /^<!--/.test(token);
    const isDoctype = /^<!doctype/i.test(token);
    const nameMatch = /^<\/?\s*([a-zA-Z0-9:-]+)/.exec(token);
    const name = (nameMatch?.[1] ?? '').toLowerCase();
    const selfClosing = /\/>$/.test(token) || VOID_ELEMENTS.has(name);

    if (isDoctype || isComment) {
      flushInline();
      lines.push(pad(level) + token.trim());
      continue;
    }

    if (isClosing) {
      flushInline();
      level = Math.max(0, level - 1);
      lines.push(pad(level) + token.trim());
      continue;
    }

    if (selfClosing) {
      flushInline();
      lines.push(pad(level) + token.trim());
      continue;
    }

    if (RAW_TEXT_ELEMENTS.has(name)) {
      flushInline();
      lines.push(pad(level) + token.trim());
      // Consume the raw body verbatim up to the matching close tag.
      const close = `</${name}>`;
      let raw = '';
      let cursor = index + 1;
      while (cursor < tokens.length) {
        const candidate = tokens[cursor] ?? '';
        if (candidate.toLowerCase().startsWith(close)) break;
        raw += candidate;
        cursor += 1;
      }
      if (raw.trim().length > 0) {
        lines.push(raw.replace(/^\n+|\n+$/g, ''));
      }
      const closing = tokens[cursor];
      if (closing !== undefined) lines.push(pad(level) + closing.trim());
      index = cursor;
      continue;
    }

    // `<p>text</p>` on one line: peek for text followed by the matching close tag.
    const next = tokens[index + 1];
    const afterNext = tokens[index + 2];
    const isSimpleInline =
      next !== undefined &&
      !next.startsWith('<') &&
      next.trim().length > 0 &&
      next.trim().length <= 90 &&
      afterNext !== undefined &&
      new RegExp(`^</\\s*${name}\\s*>$`, 'i').test(afterNext.trim());
    flushInline();
    if (isSimpleInline) {
      lines.push(pad(level) + token.trim() + (next?.trim() ?? '') + (afterNext?.trim() ?? ''));
      index += 2;
      continue;
    }

    lines.push(pad(level) + token.trim());
    level += 1;
  }
  flushInline();
  return pass(lines.join('\n'));
}

export function encodeUrlComponent(input: string): ToolResult<string> {
  if (input.length === 0) return fail('Enter a value to encode');
  try {
    return pass(encodeURIComponent(input));
  } catch {
    return fail('This text contains invalid characters and cannot be encoded');
  }
}

export function decodeUrlComponent(input: string): ToolResult<string> {
  if (input.length === 0) return fail('Enter a value to decode');
  try {
    return pass(decodeURIComponent(input));
  } catch {
    return fail('That is not valid percent-encoding (check for a stray %)');
  }
}

export function encodeFullUrl(input: string): ToolResult<string> {
  if (input.length === 0) return fail('Enter a URL to encode');
  try {
    return pass(encodeURI(input));
  } catch {
    return fail('That URL cannot be encoded');
  }
}

export function base64Encode(input: string): ToolResult<string> {
  if (input.length === 0) return fail('Enter text to encode');
  try {
    const bytes = new TextEncoder().encode(input);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return pass(btoa(binary));
  } catch {
    return fail('Could not encode this input');
  }
}

export function base64Decode(input: string): ToolResult<string> {
  const cleaned = input.replace(/\s+/g, '');
  if (cleaned.length === 0) return fail('Enter Base64 to decode');
  try {
    const binary = atob(cleaned);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return pass(new TextDecoder().decode(bytes));
  } catch {
    return fail('That is not valid Base64');
  }
}

export interface DecodedJwt {
  header: unknown;
  payload: Record<string, unknown>;
  signature: string;
  issuedAt: number | null;
  expiresAt: number | null;
  expired: boolean | null;
}

const base64UrlToJson = (segment: string): unknown => {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
};

/**
 * Decodes (never verifies) a JWT. Signature verification needs the issuer's key and is
 * explicitly out of scope — the UI states this.
 */
export function decodeJwt(token: string, now = Date.now()): ToolResult<DecodedJwt> {
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    return fail('A JWT has three dot-separated segments; this one has ' + parts.length);
  }
  const [headerSegment = '', payloadSegment = '', signature = ''] = parts;
  try {
    const header = base64UrlToJson(headerSegment);
    const payloadRaw = base64UrlToJson(payloadSegment);
    if (typeof payloadRaw !== 'object' || payloadRaw === null || Array.isArray(payloadRaw)) {
      return fail('The payload is not a JSON object');
    }
    const payload = payloadRaw as Record<string, unknown>;
    const issuedAt = typeof payload['iat'] === 'number' ? payload['iat'] * 1000 : null;
    const expiresAt = typeof payload['exp'] === 'number' ? payload['exp'] * 1000 : null;
    return pass({
      header,
      payload,
      signature,
      issuedAt,
      expiresAt,
      // Per RFC 7519 a token is invalid at and after `exp`, so equality counts as expired.
      expired: expiresAt === null ? null : expiresAt <= now,
    });
  } catch {
    return fail('Could not decode the token: the header or payload is not valid Base64URL JSON');
  }
}

export interface ParsedColor {
  hex: string;
  rgba: { r: number; g: number; b: number; a: number };
  hsl: { h: number; s: number; l: number };
  contrastOnWhite: number;
  contrastOnBlack: number;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const rgbToHex = (r: number, g: number, b: number): string =>
  `#${[r, g, b].map((channel) => Math.round(clamp(channel, 0, 255)).toString(16).padStart(2, '0')).join('')}`;

const rgbToHsl = (r: number, g: number, b: number): { h: number; s: number; l: number } => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
  }
  h = Math.round(h * 60);
  if (h < 0) h += 360;
  const l = (max + min) / 2;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  return { h, s: Math.round(s * 100), l: Math.round(l * 100) };
};

const relativeLuminance = (r: number, g: number, b: number): number => {
  const channel = (value: number): number => {
    const normalized = value / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

const contrast = (luminance: number, other: number): number => {
  const lighter = Math.max(luminance, other);
  const darker = Math.min(luminance, other);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
};

export function parseColor(input: string): ToolResult<ParsedColor> {
  const value = input.trim().toLowerCase();
  if (value.length === 0) return fail('Enter a colour as hex, rgb() or hsl()');
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 1;

  const hex = /^#?([0-9a-f]{3,8})$/.exec(value);
  if (hex) {
    const digits = hex[1] ?? '';
    if (digits.length === 3 || digits.length === 4) {
      r = parseInt((digits[0] ?? '0').repeat(2), 16);
      g = parseInt((digits[1] ?? '0').repeat(2), 16);
      b = parseInt((digits[2] ?? '0').repeat(2), 16);
      if (digits.length === 4) a = parseInt((digits[3] ?? 'f').repeat(2), 16) / 255;
    } else if (digits.length === 6 || digits.length === 8) {
      r = parseInt(digits.slice(0, 2), 16);
      g = parseInt(digits.slice(2, 4), 16);
      b = parseInt(digits.slice(4, 6), 16);
      if (digits.length === 8) a = parseInt(digits.slice(6, 8), 16) / 255;
    } else {
      return fail('Hex colours are 3, 4, 6 or 8 digits');
    }
  } else {
    const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(value);
    if (rgb) {
      r = Number(rgb[1]);
      g = Number(rgb[2]);
      b = Number(rgb[3]);
      a = rgb[4] === undefined ? 1 : Number(rgb[4]);
      if ([r, g, b].some((channel) => !Number.isFinite(channel))) return fail('Invalid rgb() channel');
    } else {
      const hsl = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+([\d.]+))?\s*\)$/.exec(
        value,
      );
      if (!hsl) return fail('Use hex (#5c8dff), rgb(92 141 255) or hsl(220 100% 68%)');
      const hue = Number(hsl[1]) / 360;
      const saturation = Number(hsl[2]) / 100;
      const lightness = Number(hsl[3]) / 100;
      a = hsl[4] === undefined ? 1 : Number(hsl[4]);
      const hueToRgb = (p: number, q: number, t: number): number => {
        let tt = t;
        if (tt < 0) tt += 1;
        if (tt > 1) tt -= 1;
        if (tt < 1 / 6) return p + (q - p) * 6 * tt;
        if (tt < 1 / 2) return q;
        if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
        return p;
      };
      const q =
        lightness < 0.5
          ? lightness * (1 + saturation)
          : lightness + saturation - lightness * saturation;
      const p = 2 * lightness - q;
      r = hueToRgb(p, q, hue + 1 / 3) * 255;
      g = hueToRgb(p, q, hue) * 255;
      b = hueToRgb(p, q, hue - 1 / 3) * 255;
    }
  }

  if (![r, g, b, a].every((channel) => Number.isFinite(channel))) return fail('Invalid colour value');
  r = clamp(r, 0, 255);
  g = clamp(g, 0, 255);
  b = clamp(b, 0, 255);
  a = clamp(a, 0, 1);

  const luminance = relativeLuminance(r, g, b);
  return pass({
    hex: rgbToHex(r, g, b),
    rgba: { r: Math.round(r), g: Math.round(g), b: Math.round(b), a: Math.round(a * 100) / 100 },
    hsl: rgbToHsl(r, g, b),
    contrastOnWhite: contrast(luminance, 1),
    contrastOnBlack: contrast(luminance, 0),
  });
}

export interface HeaderEntry {
  name: string;
  value: string;
}

export function parseHeaders(raw: string): ToolResult<{ headers: HeaderEntry[]; invalid: string[] }> {
  const lines = raw.split(/\r?\n/);
  const headers: HeaderEntry[] = [];
  const invalid: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const separator = trimmed.indexOf(':');
    if (separator <= 0) {
      invalid.push(trimmed);
      continue;
    }
    headers.push({
      name: trimmed.slice(0, separator).trim(),
      value: trimmed.slice(separator + 1).trim(),
    });
  }
  if (headers.length === 0 && invalid.length === 0) return fail('Paste HTTP headers, one per line');
  return pass({ headers, invalid });
}
