import { useRef, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { getEngine } from '@/services/native-browser/runtime';
import { useBrowserStore } from '@/stores/browser.store';
import type { ScreenshotResult } from '@/schemas/native';
import type { Point } from './page-tools';

/**
 * Captures the visible page at native resolution and turns a tap into a page coordinate and a
 * colour. Freezing the frame is what makes a real eyedropper possible on Android: the WebView
 * cannot be sampled directly from the React layer, but the composited pixels can.
 */
export function PagePicker({
  tabId,
  onPick,
  label = 'Capture page',
}: {
  tabId: string;
  onPick: (point: Point) => void;
  label?: string;
}) {
  const [shot, setShot] = useState<ScreenshotResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marker, setMarker] = useState<{ left: number; top: number } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const info = useBrowserStore((state) => state.info);

  const capture = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await getEngine().captureScreenshot(tabId);
      if (!result.dataUrl) throw new Error('The page could not be captured. Make sure it is visible.');
      setShot(result);
      setMarker(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The page could not be captured.');
      setShot(null);
    } finally {
      setBusy(false);
    }
  };

  const pick = (event: React.MouseEvent<HTMLImageElement>): void => {
    const image = imgRef.current;
    if (!image || !shot?.dataUrl) return;
    const box = image.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const relX = Math.min(box.width, Math.max(0, event.clientX - box.left));
    const relY = Math.min(box.height, Math.max(0, event.clientY - box.top));
    const imageX = Math.round((relX / box.width) * shot.width);
    const imageY = Math.round((relY / box.height) * shot.height);
    // Screenshot pixels are device pixels; the page viewport is that size divided by the
    // device pixel ratio. Deriving it here keeps the mapping exact even when the WebView has
    // been resized since the info panel last refreshed.
    const dpr = info && info.devicePixelRatio > 0 ? info.devicePixelRatio : 1;
    const cssWidth = shot.width / dpr;
    const cssHeight = shot.height / dpr;
    setMarker({ left: relX, top: relY });
    onPick({
      x: Math.round((relX / box.width) * cssWidth),
      y: Math.round((relY / box.height) * cssHeight),
      imageX,
      imageY,
      color: samplePixel(image, imageX, imageY),
    });
  };

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="v-tool__row">
        <button type="button" className="v-btn" onClick={() => void capture()} disabled={busy}>
          {busy ? <Loader2 size={15} className="spin" /> : <Camera size={15} />}
          {shot ? 'Capture again' : label}
        </button>
        {shot ? (
          <button type="button" className="v-btn v-btn--ghost" onClick={() => setShot(null)}>
            Close frame
          </button>
        ) : null}
      </div>
      {error ? <p className="v-hint v-hint--danger">{error}</p> : null}
      {shot?.dataUrl ? (
        <>
          <div className="v-stage">
            <img
              ref={imgRef}
              src={shot.dataUrl}
              alt="Captured page"
              onClick={pick}
              draggable={false}
            />
            {marker ? (
              <span className="v-stage__marker" style={{ left: marker.left, top: marker.top }} />
            ) : null}
          </div>
          <p className="v-hint" style={{ margin: 0 }}>
            Tap anywhere on the frozen page. {shot.width} × {shot.height} px captured.
          </p>
        </>
      ) : (
        <p className="v-hint" style={{ margin: 0 }}>
          Capture the visible page, then tap a point to read its colour or inspect the element
          underneath.
        </p>
      )}
    </div>
  );
}

function samplePixel(image: HTMLImageElement, x: number, y: number): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return '';
    context.drawImage(image, 0, 0);
    const px = Math.min(Math.max(0, x), canvas.width - 1);
    const py = Math.min(Math.max(0, y), canvas.height - 1);
    const data = context.getImageData(px, py, 1, 1).data;
    return rgbaToHex(data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 255);
  } catch {
    return '';
  }
}

export function rgbaToHex(r: number, g: number, b: number, a = 255): string {
  const channel = (value: number): string =>
    Math.round(Math.min(255, Math.max(0, value)))
      .toString(16)
      .padStart(2, '0');
  return a >= 255 ? `#${channel(r)}${channel(g)}${channel(b)}` : `#${channel(r)}${channel(g)}${channel(b)}${channel(a)}`;
}
