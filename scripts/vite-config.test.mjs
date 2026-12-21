/**
 * Le build de l'application résout `svelte` vers son entrée NAVIGATEUR.
 *
 * Vite 6 ne complète plus `resolve.conditions` par ses conditions par défaut
 * (`module`, `browser`, `development|production`) dès qu'une configuration ou
 * un plugin en fixe : vite-plugin-svelte 3, écrit pour Vite 5, y pose
 * `['svelte']`. `svelte` se résolvait alors vers `src/runtime/ssr.js`, où
 * `onMount` ne fait rien : en recette le 2026-12-17, aucun compte rendu ne
 * s'affichait (l'éditeur TipTap naît dans un `onMount`), généré ou rouvert.
 *
 * Les tests de composants ne pouvaient pas le voir : le projet `dom` de
 * vitest fixe ses propres conditions (`browser`). Ce test lit la vraie
 * configuration du build, avec le Vite du projet.
 */
import { describe, it, expect } from 'vitest';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('vite.config.js — résolution du build navigateur', () => {
  it('svelte se résout vers le runtime navigateur, pas vers ssr.js', async () => {
    const config = await resolveConfig(
      { configFile: `${root}vite.config.js`, root, logLevel: 'silent' },
      'build',
      'production',
    );
    const resolve = config.createResolver();
    const id = await resolve('svelte', `${root}src/App.svelte`, false, false);
    expect(id).toMatch(/svelte\/src\/runtime\/index\.js$/);
  }, 30_000);
});
