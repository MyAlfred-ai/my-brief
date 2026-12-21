/**
 * Groupes de l'historique (sidebar).
 *
 * Ce qui casserait sans ces tests : un libellé de groupe repris du serveur, en
 * français quelle que soit la langue (« Cette semaine » dans l'interface
 * anglaise) ; une clé dérivée du libellé, qui rouvrirait tous les groupes
 * repliés au changement de langue ; des bornes qui divergent de celles du
 * serveur (jours glissants).
 */
import { describe, it, expect } from 'vitest';
import { historyGroupKey, historyGroupLabel, groupHistory } from './historyGroups.js';

const NOW = new Date(2026, 9, 13, 12, 0);
const D = 86_400_000;
const at = (msAgo) => ({ lastConnecion: new Date(NOW.getTime() - msAgo).toISOString() });
const FR = {
  groupToday: 'Aujourd’hui',
  groupYesterday: 'Hier',
  groupThisWeek: 'Cette semaine',
  groupLastWeek: 'Semaine dernière',
};
const EN = {
  groupToday: 'Today',
  groupYesterday: 'Yesterday',
  groupThisWeek: 'This week',
  groupLastWeek: 'Last week',
};
const on = (...parts) => ({ lastConnecion: new Date(...parts).toISOString() });

describe('historyGroupKey', () => {
  it('jours glissants : moins de 7 jours, puis moins de 14, puis le mois', () => {
    expect(historyGroupKey(at(6 * D), NOW)).toBe('this-week');
    expect(historyGroupKey(at(7 * D), NOW)).toBe('last-week');
    expect(historyGroupKey(at(13 * D), NOW)).toBe('last-week');
    expect(historyGroupKey({ lastConnecion: new Date(2026, 8, 2).toISOString() }, NOW)).toBe(
      '2026-09',
    );
  });

  it('aujourd’hui et hier se lisent au calendrier du lecteur, pas à 24 h près', () => {
    // NOW = 13 octobre, midi. 8 h ce matin et 23 h 59 hier : 4 h et 12 h d'écart.
    expect(historyGroupKey(on(2026, 9, 13, 8, 0), NOW)).toBe('today');
    expect(historyGroupKey(on(2026, 9, 13, 0, 0), NOW)).toBe('today');
    expect(historyGroupKey(on(2026, 9, 12, 23, 59), NOW)).toBe('yesterday');
    expect(historyGroupKey(on(2026, 9, 12, 0, 0), NOW)).toBe('yesterday');
    // Avant-hier à 13 h : moins de 48 h, mais ni aujourd'hui ni hier.
    expect(historyGroupKey(on(2026, 9, 11, 13, 0), NOW)).toBe('this-week');
  });

  it('hier franchit le mois et l’année', () => {
    expect(historyGroupKey(on(2026, 11, 31, 18, 0), new Date(2027, 0, 1, 9, 0))).toBe('yesterday');
  });

  it('sans date lisible, la réunion rejoint les récentes', () => {
    expect(historyGroupKey({}, NOW)).toBe('this-week');
    expect(historyGroupKey({ now: 'pas une date' }, NOW)).toBe('this-week');
  });
});

describe('historyGroupLabel', () => {
  it('dans la langue du lecteur', () => {
    expect(historyGroupLabel('today', 'fr', FR)).toBe('Aujourd’hui');
    expect(historyGroupLabel('yesterday', 'en', EN)).toBe('Yesterday');
    expect(historyGroupLabel('this-week', 'en', EN)).toBe('This week');
    expect(historyGroupLabel('last-week', 'fr', FR)).toBe('Semaine dernière');
    expect(historyGroupLabel('2026-09', 'fr', FR)).toBe('septembre 2026');
    expect(historyGroupLabel('2026-09', 'en', EN)).toBe('September 2026');
  });
});

describe('groupHistory', () => {
  it("garde l'ordre d'arrivée et des clés indépendantes de la langue", () => {
    const items = [
      at(2 * D),
      at(3 * D),
      at(8 * D),
      { lastConnecion: new Date(2026, 7, 20).toISOString() },
    ];
    const fr = groupHistory(items, 'fr', FR, NOW);
    const en = groupHistory(items, 'en', EN, NOW);
    expect(fr.map((g) => g.key)).toEqual(['this-week', 'last-week', '2026-08']);
    expect(en.map((g) => g.key)).toEqual(fr.map((g) => g.key));
    expect(en.map((g) => g.label)).toEqual(['This week', 'Last week', 'August 2026']);
    expect(fr[0].meetings).toHaveLength(2);
  });

  it('une journée chargée : aujourd’hui, hier, puis le reste de la semaine', () => {
    const items = [on(2026, 9, 13, 9, 0), on(2026, 9, 12, 16, 0), at(3 * D)];
    expect(groupHistory(items, 'fr', FR, NOW).map((g) => g.label)).toEqual([
      'Aujourd’hui',
      'Hier',
      'Cette semaine',
    ]);
  });
});
