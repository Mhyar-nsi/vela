import { useEffect, useRef } from 'react';

export interface SurfaceRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Measures the region the native WebView should cover and keeps it in sync through
 * rotations, keyboard changes, display-cutout changes and layout shifts.
 *
 * The rect is reported in CSS pixels relative to the viewport. The Kotlin host converts it
 * with the display density and offsets it by the Capacitor WebView's position on screen, so
 * the same numbers work whether the activity is edge-to-edge or inset by the system bars.
 */
export function useSurfaceRect(
  ref: React.RefObject<HTMLElement | null>,
  onChange: (rect: SurfaceRect, visible: boolean) => void,
  enabled: boolean,
): void {
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;

  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;

    let frame = 0;
    const measure = (): void => {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      callbackRef.current(
        {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
        true,
      );
    };

    const schedule = (): void => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    const timers = [60, 180, 400].map((delay) => window.setTimeout(schedule, delay));

    schedule();

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
      for (const timer of timers) window.clearTimeout(timer);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref, enabled]);
}
