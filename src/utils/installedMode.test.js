import { describe, expect, it } from 'vitest';
import { isInstalledMode } from './installedMode.js';

const win = ({ standalone = false, iosStandalone, referrer = '' } = {}) => ({
  matchMedia: () => ({ matches: standalone }),
  navigator: { standalone: iosStandalone },
  document: { referrer },
});

describe('isInstalledMode', () => {
  it('app native : installée, quoi que dise le navigateur', () => {
    expect(isInstalledMode(true, win())).toBe(true);
  });
  it('PWA (display-mode standalone), Safari iOS plein écran, raccourci Android', () => {
    expect(isInstalledMode(false, win({ standalone: true }))).toBe(true);
    expect(isInstalledMode(false, win({ iosStandalone: true }))).toBe(true);
    expect(isInstalledMode(false, win({ referrer: 'android-app://com.example' }))).toBe(true);
  });
  it('onglet de navigateur ordinaire : non installée', () => {
    expect(isInstalledMode(false, win())).toBe(false);
  });
});
