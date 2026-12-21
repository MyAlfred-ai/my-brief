import { describe, it, expect } from 'vitest';
import {
  meetingState,
  foldText,
  filterMeetings,
  libraryCounts,
  excerptParts,
  activeTagOf,
  meetingWhen,
  meetingMeta,
} from './meetingLibrary.js';
import { UNTAGGED } from '../stores/historyTagFilter.js';

const TAGS = new Map([
  ['t-client', { id: 't-client', label: 'Client Écureuil' }],
  ['t-rh', { id: 't-rh', label: 'RH' }],
]);
const ITEMS = [
  { meetingId: 'm1', title: 'Point produit', versions: [] },
  { meetingId: 'm2', title: 'Revue', tagId: 't-client', versions: [{ id: 'v1' }] },
  {
    meetingId: 'm3',
    title: 'Entretien annuel',
    tagId: 't-rh',
    versions: [{ id: 'v1' }],
    delivery: { email: { at: '2026-12-01' } },
  },
  { meetingId: 'm4', title: 'Réunion budget', tagId: 'disparu' },
];
const ids = (list) => list.map((item) => item.meetingId);

describe('meetingState', () => {
  it('à rédiger, prêt à envoyer, envoyé ou rangé', () => {
    expect(meetingState(ITEMS[0])).toBe('draft');
    expect(meetingState({ versions: undefined })).toBe('draft');
    expect(meetingState(ITEMS[1])).toBe('ready');
    expect(meetingState(ITEMS[2])).toBe('sent');
    // Rangé sans compte rendu dans la liste (cas de transition) : l'envoi prime.
    expect(meetingState({ delivery: { storage: { at: 'x' } } })).toBe('sent');
  });
});

describe('filterMeetings', () => {
  const base = { tagsById: TAGS };

  it('cherche dans le titre et le nom du tag, sans accents', () => {
    expect(ids(filterMeetings(ITEMS, { ...base, query: 'reunion' }))).toEqual(['m4']);
    expect(ids(filterMeetings(ITEMS, { ...base, query: 'ecureuil' }))).toEqual(['m2']);
    expect(ids(filterMeetings(ITEMS, { ...base, query: '  ' }))).toEqual(ids(ITEMS));
  });

  it('ajoute ce que le serveur a trouvé dans le contenu', () => {
    const contentHits = new Map([['m1', { text: 'on parle du budget' }]]);
    expect(ids(filterMeetings(ITEMS, { ...base, query: 'budget', contentHits }))).toEqual([
      'm1',
      'm4',
    ]);
  });

  it('filtre par tag, par « Sans tag », et traite un tag disparu comme « tous »', () => {
    expect(ids(filterMeetings(ITEMS, { ...base, tag: 't-rh' }))).toEqual(['m3']);
    expect(ids(filterMeetings(ITEMS, { ...base, tag: UNTAGGED }))).toEqual(['m1']);
    expect(ids(filterMeetings(ITEMS, { ...base, tag: 'supprime' }))).toEqual(ids(ITEMS));
    expect(activeTagOf('supprime', TAGS)).toBe('');
  });

  it('combine la recherche et le tag', () => {
    expect(ids(filterMeetings(ITEMS, { ...base, query: 'revue', tag: 't-client' }))).toEqual([
      'm2',
    ]);
    expect(ids(filterMeetings(ITEMS, { ...base, query: 'revue', tag: 't-rh' }))).toEqual([]);
  });
});

describe('libraryCounts', () => {
  it('compte chaque entrée du menu sous la recherche, quel que soit le tag choisi', () => {
    const counts = libraryCounts(ITEMS, { tagsById: TAGS, tag: 't-rh' });
    expect(counts.all).toBe(4);
    expect(counts.untagged).toBe(1);
    expect(counts.tags.get('t-rh')).toBe(1);
    expect(counts.tags.get('disparu')).toBe(1);
    const searched = libraryCounts(ITEMS, { tagsById: TAGS, tag: 't-rh', query: 'revue' });
    expect(searched.all).toBe(1);
    expect(searched.tags.get('t-client')).toBe(1);
    expect(searched.untagged).toBe(0);
  });
});

describe('excerptParts / foldText', () => {
  it('isole l’occurrence, bornes comprises', () => {
    expect(excerptParts({ text: 'le budget du mois', start: 3, length: 6 })).toEqual({
      before: 'le ',
      match: 'budget',
      after: ' du mois',
    });
    expect(excerptParts({ text: 'abc', start: 9, length: 4 })).toEqual({
      before: 'abc',
      match: '',
      after: '',
    });
  });

  it('replie accents et casse', () => {
    expect(foldText('Écureuil Réunion')).toBe('ecureuil reunion');
  });
});

describe('la marge et la ligne de détail d’une réunion', () => {
  const at = (...parts) => ({ lastConnecion: new Date(...parts).toISOString() });
  const TAG = { id: 't-client', label: 'Client Écureuil' };

  it('aujourd’hui et hier : l’heure, le groupe dit déjà le jour', () => {
    expect(meetingWhen(at(2026, 11, 16, 9, 5), 'today', 'fr')).toBe('09:05');
    expect(meetingWhen(at(2026, 11, 15, 15, 10), 'yesterday', 'en')).toBe('15:10');
  });

  it('plus ancien : le jour, sans année — le groupe du mois la porte', () => {
    expect(meetingWhen(at(2026, 11, 11, 10, 30), 'this-week', 'fr')).toBe('11 déc.');
    expect(meetingWhen(at(2025, 10, 4, 10, 30), '2025-11', 'en')).toBe('4 Nov');
  });

  it('sans date lisible : celle du serveur, ou rien', () => {
    expect(meetingWhen({ date: '02/08' }, 'this-week', 'fr')).toBe('02/08');
    expect(meetingWhen({}, 'this-week', 'fr')).toBe('');
  });

  it('le détail : le tag, puis la durée', () => {
    const item = at(2026, 11, 11, 10, 30);
    expect(
      meetingMeta(item, { tag: TAG, groupKey: 'this-week', lang: 'fr', duration: '30 min' }),
    ).toBe('Client Écureuil · 30 min');
    expect(
      meetingMeta(item, { tag: null, groupKey: 'this-week', lang: 'fr', duration: '30 min' }),
    ).toBe('30 min');
    expect(meetingMeta(item, { tag: null, groupKey: 'this-week', lang: 'fr', duration: '' })).toBe(
      '',
    );
  });

  it('une réunion sans titre garde son heure : deux du même jour restent distinctes', () => {
    const item = { ...at(2026, 11, 11, 14, 2), untitled: true };
    expect(
      meetingMeta(item, { tag: TAG, groupKey: 'this-week', lang: 'fr', duration: '52 min' }),
    ).toBe('14:02 · Client Écureuil · 52 min');
    // Aujourd'hui, la marge donne déjà l'heure : pas deux fois.
    expect(
      meetingMeta(item, { tag: null, groupKey: 'today', lang: 'fr', duration: '52 min' }),
    ).toBe('52 min');
  });
});
