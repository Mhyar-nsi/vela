import type { SitePermissionDecision, SitePermissionRecord } from '@/services/native-browser/engine';
import type { VelaDatabase } from './db';

const DEFAULT_DECISION: SitePermissionDecision = 'ask';

const blankRecord = (origin: string): SitePermissionRecord => ({
  origin,
  camera: DEFAULT_DECISION,
  microphone: DEFAULT_DECISION,
  geolocation: DEFAULT_DECISION,
  javaScriptEnabled: null,
  desktopMode: null,
  userAgent: null,
  updatedAt: Date.now(),
});

/** Per-origin permission and behaviour overrides. */
export class SitePermissionRepository {
  constructor(private readonly database: VelaDatabase) {}

  async get(origin: string): Promise<SitePermissionRecord> {
    const existing = await this.database.sitePermissions.get(origin);
    return existing ?? blankRecord(origin);
  }

  async list(): Promise<SitePermissionRecord[]> {
    const records = await this.database.sitePermissions.toArray();
    return records.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async update(origin: string, patch: Partial<Omit<SitePermissionRecord, 'origin'>>): Promise<SitePermissionRecord> {
    const existing = await this.get(origin);
    const next: SitePermissionRecord = { ...existing, ...patch, origin, updatedAt: Date.now() };
    await this.database.sitePermissions.put(next);
    return next;
  }

  async remove(origin: string): Promise<void> {
    await this.database.sitePermissions.delete(origin);
  }

  async clear(): Promise<void> {
    await this.database.sitePermissions.clear();
  }
}
