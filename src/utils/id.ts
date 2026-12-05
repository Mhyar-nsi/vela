/** Stable, collision-resistant identifiers for tabs, downloads and requests. */

const randomId = (): string => {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID().replace(/-/g, '');
  }
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
};

export const newId = (prefix: string): string => `${prefix}_${randomId().slice(0, 24)}`;
export const newTabId = (): string => newId('tab');
export const newConsoleId = (): string => newId('log');
