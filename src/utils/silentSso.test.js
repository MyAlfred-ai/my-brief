/**
 * Arrivée depuis un portail : le départ sans clic vers Google.
 *
 * Ce que ces tests verrouillent : sans le signal du portail, RIEN ne part —
 * les installations qui ne reçoivent personne d'un portail gardent leur écran
 * de connexion — et, avec lui, un échec ne relance pas le départ.
 */
import { describe, it, expect } from 'vitest';
import {
  readSsoSignal,
  stripSsoSignal,
  silentSsoTarget,
  SILENT_GOOGLE_START,
} from './silentSso.js';

const GOOGLE = { googleEnabled: true };

describe('readSsoSignal', () => {
  it('lit le signal du portail', () => {
    expect(readSsoSignal('?sso=google')).toBe('google');
    expect(readSsoSignal('?lang=fr&sso=google')).toBe('google');
    expect(readSsoSignal('sso=google')).toBe('google');
  });

  it('opt-in strict : seule la valeur exacte compte', () => {
    for (const search of [
      '',
      undefined,
      null,
      '?',
      '?sso',
      '?sso=',
      '?sso=1',
      '?sso=Google',
      '?sso=entra',
      '?sso=google%20',
      '?SSO=google',
      '?next=/x%3Fsso%3Dgoogle',
    ]) {
      expect(readSsoSignal(search)).toBe('');
    }
  });

  it('s efface devant ce que l écran de connexion doit montrer', () => {
    // Un échec revenu de Google ne doit JAMAIS relancer le départ : boucle.
    expect(readSsoSignal('?sso=google&error=google_cancelled')).toBe('');
    expect(readSsoSignal('?error_description=x&sso=google')).toBe('');
    expect(readSsoSignal('?sso=google&reset=jeton')).toBe('');
    expect(readSsoSignal('?sso=google&_reauth=1700000000000')).toBe('');
    expect(readSsoSignal('?sso=google&_reauth_failed=1')).toBe('');
  });
});

describe('stripSsoSignal', () => {
  it('retire le signal et garde le reste', () => {
    expect(stripSsoSignal('?sso=google')).toBe('');
    expect(stripSsoSignal('?next=%2Fauth%2Fmobile%2Fstart&sso=google')).toBe(
      '?next=%2Fauth%2Fmobile%2Fstart',
    );
    expect(stripSsoSignal('?a=1&sso=google&b=2')).toBe('?a=1&b=2');
    // Une valeur non reconnue part aussi : elle n'a rien à faire dans l'adresse.
    expect(stripSsoSignal('?sso=entra&a=1')).toBe('?a=1');
  });

  it('rend la query telle quelle quand elle ne porte pas le signal', () => {
    // Pas de réécriture : `?next=/x` ne doit pas devenir `?next=%2Fx` pour rien.
    expect(stripSsoSignal('?next=/auth/mobile/start')).toBe('?next=/auth/mobile/start');
    expect(stripSsoSignal('')).toBe('');
    expect(stripSsoSignal(undefined)).toBe('');
  });
});

describe('silentSsoTarget', () => {
  it('part chez Google sans clic quand le portail le demande', () => {
    expect(silentSsoTarget({ signal: 'google', capabilities: GOOGLE })).toBe(SILENT_GOOGLE_START);
    expect(SILENT_GOOGLE_START).toBe('/api/auth/google/start?silent=1');
  });

  it('sans signal, rien ne change : écran de connexion', () => {
    // LE cas des installations clientes — Google proposé, personne ne vient
    // d'un portail.
    expect(silentSsoTarget({ signal: '', capabilities: GOOGLE })).toBe(null);
    expect(silentSsoTarget({ capabilities: GOOGLE })).toBe(null);
    expect(silentSsoTarget({ signal: 'entra', capabilities: GOOGLE })).toBe(null);
    expect(silentSsoTarget()).toBe(null);
  });

  it('ne part pas si l installation ne propose pas Google', () => {
    // Plugin Traefik seul, mot de passe seul, Microsoft seul, sonde en échec.
    for (const capabilities of [
      undefined,
      {},
      { googleEnabled: false },
      { googleEnabled: 'true' },
      { oidcEnabled: true },
      { entraEnabled: true, passwordLoginEnabled: true },
    ]) {
      expect(silentSsoTarget({ signal: 'google', capabilities })).toBe(null);
    }
  });

  it('aucune mémoire de déconnexion : le signal du portail suffit', () => {
    // Cliquer l'icône du portail, c'est demander à entrer. Un contexte qui
    // prétendrait « déconnecté » n'y change rien : la décision ne le lit pas.
    expect(silentSsoTarget({ signal: 'google', capabilities: GOOGLE, signedOut: true })).toBe(
      SILENT_GOOGLE_START,
    );
  });
});
