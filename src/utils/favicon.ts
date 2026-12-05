/**
 * Best-effort favicon address for any page URL. The WebView sends the real icon as a data URL
 * once the site declares one; this fallback covers pages reached from history or bookmarks,
 * where only the URL is stored.
 */
export function faviconFor(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `${parsed.origin}/favicon.ico`;
  } catch {
    return null;
  }
}

/** One letter to draw when a site has no usable icon. */
export function faviconLetter(label: string | null | undefined): string {
  const source = (label ?? '').trim();
  if (source.length === 0) return '?';
  const cleaned = source.replace(/^www\./i, '');
  return cleaned.slice(0, 1).toUpperCase();
}
