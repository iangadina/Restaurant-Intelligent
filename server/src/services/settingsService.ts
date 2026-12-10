import { SettingsModel } from '../models/Settings';
import { defaultSettings } from '../data/settings';
import { toSettings } from '../lib/serialize';
import type { AppSettings } from '../types';

/** Returns the singleton workspace settings, creating defaults when missing. */
export async function getSettingsDoc() {
  const existing = await SettingsModel.findOne({ key: 'workspace' });
  if (existing) return existing;
  return SettingsModel.create({ key: 'workspace', ...defaultSettings });
}

/** A plain, strongly typed snapshot of the workspace settings. */
export async function getWorkspaceSettings(): Promise<AppSettings> {
  const doc = await getSettingsDoc();
  return toSettings(doc.toObject());
}
