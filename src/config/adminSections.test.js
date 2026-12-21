/**
 * La colonne de l'Administration : cinq groupes rangés par MOMENT (les
 * personnes, pendant la réunion, après, l'organisation, les fournisseurs), une
 * page par sujet. Ce catalogue est aussi ce que lit la recherche des réglages.
 */
import { describe, it, expect } from 'vitest';
import { ADMIN_RUBRICS, ADMIN_SECTIONS } from './adminSections.js';
import { uiTextData } from './uiText.js';

const column = (lang) => {
  const t = uiTextData[lang];
  return ADMIN_SECTIONS.map((s) => [s.rubric ? ADMIN_RUBRICS[s.rubric].label(t) : '', s.label(t)]);
};

describe('catalogue de l’administration', () => {
  it('range quinze pages sous cinq groupes, le tableau de bord en tête', () => {
    expect(column('fr')).toEqual([
      ['', 'Tableau de bord'],
      ['Les personnes', 'Comptes'],
      ['Les personnes', 'Groupes et crédit de temps'],
      ['Les personnes', 'Connexion'],
      ['Pendant la réunion', 'Transcription'],
      ['Pendant la réunion', 'Aide IA'],
      ['Après la réunion', 'Comptes rendus'],
      ['Après la réunion', 'Infographies'],
      ['Après la réunion', 'Envoi et dépôt'],
      ['Après la réunion', 'MyBrain'],
      ['Après la réunion', 'Serveur MCP'],
      ['L’organisation', 'Identité'],
      ['L’organisation', 'Vocabulaire et corrections'],
      ['Fournisseurs et coûts', 'Clés API'],
      ['Fournisseurs et coûts', 'Consommation'],
    ]);
  });

  it('garde les identifiants sous lesquels le serveur range ses constats', () => {
    // lib/configChecks.js : ai, actions, auth, mybrain, stats, branding, company.
    const ids = ADMIN_SECTIONS.map((s) => s.id);
    for (const id of ['ai', 'actions', 'auth', 'mybrain', 'stats', 'branding', 'company']) {
      expect(ids).toContain(id);
    }
    expect(ids).not.toContain('ai-models');
    expect(ids).not.toContain('templates');
    expect(ids).not.toContain('credits');
  });

  it('ne nomme plus « Actions » la page des boutons d’envoi', () => {
    // « Actions » est, en réunion, la liste des tâches détectées.
    for (const lang of ['fr', 'en']) {
      const actions = ADMIN_SECTIONS.find((s) => s.id === 'actions').label(uiTextData[lang]);
      expect(actions).not.toBe('Actions');
    }
  });

  it('a tous ses libellés en anglais', () => {
    for (const [group, page] of column('en')) {
      expect(page).toBeTruthy();
      expect(group).not.toBe(undefined);
    }
    expect(new Set(column('en').map(([g]) => g)).size).toBe(6);
  });
});
