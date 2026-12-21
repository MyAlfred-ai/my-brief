/**
 * Reprendre une page après le SSO du plugin Traefik — qui ramène toujours à
 * /login. Ce qui compte : ne reprendre qu'un chemin de CE site, récent, une
 * seule fois.
 */
import { describe, it, expect } from 'vitest';
import { rememberResume, takeResume } from './resumeAfterLogin.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

describe('resumeAfterLogin', () => {
  it('reprend le chemin noté, une seule fois', () => {
    const storage = memoryStorage();
    rememberResume('/mcp/authorize?client_id=mcc_x&state=s', storage, 1000);
    expect(takeResume(storage, 2000)).toBe('/mcp/authorize?client_id=mcc_x&state=s');
    expect(takeResume(storage, 2000)).toBe('');
  });

  it('oublie une connexion abandonnée depuis plus de dix minutes', () => {
    const storage = memoryStorage();
    rememberResume('/mcp/authorize?x=1', storage, 0);
    expect(takeResume(storage, 10 * 60 * 1000 + 1)).toBe('');
  });

  it('ne quitte jamais le site', () => {
    for (const path of ['https://phishing.test/', '//phishing.test', '/\\phishing.test']) {
      const storage = memoryStorage();
      rememberResume(path, storage, 0);
      expect(takeResume(storage, 1)).toBe('');
    }
  });

  it('valeur illisible ou stockage absent : rien à reprendre', () => {
    const storage = memoryStorage();
    storage.setItem('mybrief_resume_after_login', '{pas du json');
    expect(takeResume(storage, 0)).toBe('');
    expect(takeResume(undefined, 0)).toBe('');
  });
});
