import { useEffect, useState } from 'react';
import { faviconFor, faviconLetter } from '@/utils/favicon';

/**
 * A site icon that degrades to a letter tile. `iconUrl` is the data URL the native layer
 * captured from the page; when it is missing the component asks the site for /favicon.ico and
 * falls back to the first letter if that request fails too.
 */
export function Favicon({
  url,
  iconUrl,
  label,
  className = 'v-favicon',
  style,
}: {
  url: string | null | undefined;
  iconUrl?: string | null;
  label?: string | null;
  className?: string;
  style?: React.CSSProperties;
}) {
  const src = iconUrl && iconUrl.length > 0 ? iconUrl : faviconFor(url);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <span className={`${className} v-favicon--empty`} style={style} aria-hidden="true">
        {faviconLetter(label ?? url)}
      </span>
    );
  }

  return (
    <img
      className={className}
      style={style}
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
