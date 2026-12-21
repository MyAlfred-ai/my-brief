/**
 * Nouveautés majeures : qui voit quoi (pure), et le catalogue tenu en phase
 * avec NOUVEAUTES.md (`majeure: oui`) et avec uiText, dans les deux langues.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MAJOR_FEATURES, MAX_AGE_DAYS, MAX_POPUP, planFeatureNews } from './majorFeatures.js';
import { uiTextData } from './uiText.js';
import { parseSource } from '../../scripts/whats-new-lib.mjs';
import whatsNew from '../whats-new.json';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const feature = (
  id,
  date,
  audience = () => ({ panel: 'config', section: id, variant: 'user' }),
) => ({
  id,
  date,
  schema: 'mcp-mia',
  audience,
});

const NOW = new Date('2026-12-20T10:00:00Z');
const OLD_ACCOUNT = '2026-01-15T08:00:00.000Z';

describe('planFeatureNews', () => {
  it('montre une nouveauté publiée après la création du compte, jamais vue', () => {
    const catalog = [feature('a', '2026-12-18')];
    const plan = planFeatureNews({ catalog, seen: [], since: OLD_ACCOUNT, now: NOW });
    expect(plan.show.map((f) => f.id)).toEqual(['a']);
    expect(plan.show[0].target).toEqual({ panel: 'config', section: 'a', variant: 'user' });
    expect(plan.pending).toEqual(['a']);
  });

  it('ne montre pas deux fois la même nouveauté', () => {
    const catalog = [feature('a', '2026-12-18')];
    expect(planFeatureNews({ catalog, seen: ['a'], since: OLD_ACCOUNT, now: NOW }).show).toEqual(
      [],
    );
  });

  it('ne présente rien comme « nouveau » à un compte créé après la publication', () => {
    const catalog = [feature('a', '2026-12-18')];
    for (const since of ['2026-12-18T09:00:00.000Z', '2026-12-19T09:00:00.000Z']) {
      expect(planFeatureNews({ catalog, since, now: NOW }).show).toEqual([]);
    }
  });

  it('montre tout quand la date du compte est inconnue', () => {
    const catalog = [feature('a', '2026-12-18')];
    expect(planFeatureNews({ catalog, since: null, now: NOW }).show).toHaveLength(1);
  });

  it(`oublie une nouveauté de plus de ${MAX_AGE_DAYS} jours, ou pas encore publiée`, () => {
    const catalog = [feature('vieille', '2026-08-01'), feature('future', '2027-01-05')];
    expect(planFeatureNews({ catalog, since: OLD_ACCOUNT, now: NOW }).show).toEqual([]);
  });

  it('ne montre que ce que la personne peut utiliser', () => {
    const catalog = [feature('a', '2026-12-18', () => null)];
    expect(planFeatureNews({ catalog, since: OLD_ACCOUNT, now: NOW }).show).toEqual([]);
  });

  it(`montre au plus ${MAX_POPUP} nouveautés, les plus récentes, et compte les autres vues`, () => {
    const catalog = ['2026-12-01', '2026-12-18', '2026-12-05', '2026-12-10'].map((date, i) =>
      feature(`n${i}`, date),
    );
    const plan = planFeatureNews({ catalog, since: OLD_ACCOUNT, now: NOW });
    expect(plan.show.map((f) => f.id)).toEqual(['n1', 'n3', 'n2']);
    expect(plan.pending.sort()).toEqual(['n0', 'n1', 'n2', 'n3']);
  });
});

describe('« Vos réunions, dans MIA »', () => {
  const mcp = MAJOR_FEATURES.find((f) => f.id === 'serveur-mcp-assistants');
  const plan = (isAdmin, open) =>
    planFeatureNews({
      catalog: [mcp],
      since: OLD_ACCOUNT,
      isAdmin,
      conditions: { mcp: open },
      now: new Date('2026-12-20T10:00:00Z'),
    }).show;

  it('va chez l’administrateur, serveur ouvert ou non — c’est lui qui l’ouvre', () => {
    expect(plan(true, false)[0].target).toEqual({
      panel: 'admin',
      section: 'mcp',
      variant: 'admin',
    });
    expect(plan(true, true)[0].target).toEqual({
      panel: 'admin',
      section: 'mcp',
      variant: 'adminOpen',
    });
  });

  it('va chez les autres seulement si le serveur est ouvert, vers « Accès MCP »', () => {
    expect(plan(false, false)).toEqual([]);
    expect(plan(false, true)[0].target).toEqual({
      panel: 'config',
      section: 'mcp',
      variant: 'user',
    });
  });
});

describe('le catalogue', () => {
  const source = parseSource(readFileSync(`${ROOT}NOUVEAUTES.md`, 'utf8'));

  it('présente exactement les entrées de NOUVEAUTES.md marquées `majeure: oui`', () => {
    const major = source.filter((e) => e.majeure === 'oui').map((e) => e.id);
    expect(MAJOR_FEATURES.map((f) => f.id).sort()).toEqual(major.sort());
  });

  it('date chaque nouveauté comme la popup « Quoi de neuf ? » quand elle l’a publiée', () => {
    for (const f of MAJOR_FEATURES) {
      expect(f.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const published = whatsNew.entries.find((e) => e.id === f.id);
      if (published?.date) expect(f.date).toBe(published.date);
    }
  });

  it('a, en français et en anglais, un titre, un schéma et le texte de chaque public', () => {
    const variants = (f) =>
      [
        [true, true],
        [true, false],
        [false, true],
        [false, false],
      ]
        .map(([isAdmin, open]) => f.audience({ isAdmin, conditions: { mcp: open } }))
        .filter(Boolean)
        .map((target) => target.variant);
    for (const lang of ['fr', 'en']) {
      for (const f of MAJOR_FEATURES) {
        const item = uiTextData[lang].featureNews.items[f.id];
        expect(item?.title, `${lang} ${f.id}`).toBeTruthy();
        expect(item.schema?.label, `${lang} ${f.id}`).toBeTruthy();
        for (const variant of variants(f)) {
          expect(item.texts?.[variant], `${lang} ${f.id} ${variant}`).toBeTruthy();
        }
      }
    }
  });
});
