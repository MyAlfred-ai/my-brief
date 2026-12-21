/**
 * « Mon contexte » — les trois contextes que l'IA lit, sur une page.
 *
 * Ce qui se vérifie ici : celui de l'organisation se LIT et ne se modifie pas ;
 * celui du compte s'enregistre par le rappel d'App ; chaque tag dit s'il porte
 * un contexte et s'ouvre dans sa fiche, le curseur au bon endroit.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';
import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { uiTextData } from '../../config/uiText.js';
import ContextSection from './ContextSection.svelte';
import { setOrgContext } from '../../stores/orgContext.js';
import { tags } from '../../stores/tags.js';
import { tagFiche, closeTagFiche } from '../../stores/tagQuickEdit.js';
import { panelNav, registerPanelNav, clearPanelNav } from '../../stores/panels.js';

const c = uiTextData.fr.config;
const card = (title) => screen.getByRole('heading', { name: title }).closest('section');

beforeEach(() => {
  setOrgContext('');
  tags.set([]);
  closeTagFiche();
});

describe('ContextSection — mon organisation', () => {
  it('montre le contexte réglé par l’administrateur, en lecture seule', () => {
    setOrgContext('Acme conçoit des pompes à chaleur. PAC = pompe à chaleur.');
    render(ContextSection, { texts: c });
    const org = card(c.orgContextTitle);
    expect(within(org).getByText(/Acme conçoit des pompes à chaleur/)).toBeTruthy();
    expect(within(org).getByText(c.orgContextLock)).toBeTruthy();
    expect(within(org).queryByRole('textbox')).toBeNull();
    expect(within(org).queryByRole('button')).toBeNull();
  });

  it('non renseigné : le dit, plutôt qu’une carte vide', () => {
    render(ContextSection, { texts: c });
    expect(within(card(c.orgContextTitle)).getByText(c.orgContextEmpty)).toBeTruthy();
  });
});

describe('ContextSection — moi', () => {
  it('part du contexte du compte, et l’enregistre par le rappel', async () => {
    const onSaveContext = vi.fn(async () => true);
    render(ContextSection, { texts: c, userContext: 'Je suis commercial.', onSaveContext });
    const field = screen.getByLabelText(c.contextSection);
    expect(field.value).toBe('Je suis commercial.');

    const user = userEvent.setup();
    await user.type(field, ' Chez Acme.');
    await user.click(screen.getByRole('button', { name: c.save }));
    expect(onSaveContext).toHaveBeenCalledWith('Je suis commercial. Chez Acme.');
    expect(await screen.findByText(c.saved)).toBeTruthy();
  });

  it('enregistrement refusé : une alerte, la saisie reste', async () => {
    const onSaveContext = vi.fn(async () => false);
    render(ContextSection, { texts: c, userContext: 'Texte.', onSaveContext });
    await userEvent.click(screen.getByRole('button', { name: c.save }));
    expect((await screen.findByRole('alert')).textContent).toContain(c.error);
    expect(screen.getByLabelText(c.contextSection).value).toBe('Texte.');
  });
});

describe('ContextSection — mes tags', () => {
  const ATLAS = { id: 't-atlas', label: 'Chantier Atlas', color: 'slate', context: 'Rénovation.' };
  const INITECH = { id: 't-initech', label: 'Client Initech', color: 'slate', context: '' };

  it('chaque tag dit s’il porte un contexte', () => {
    tags.set([ATLAS, INITECH]);
    render(ContextSection, { texts: c });
    const list = card(c.tagContextsTitle);
    expect(within(list).getByRole('button', { name: /Chantier Atlas/ }).textContent).toContain(
      c.tagContextSet.replace('{n}', '11'),
    );
    expect(within(list).getByRole('button', { name: /Client Initech/ }).textContent).toContain(
      c.tagContextNone,
    );
  });

  it('un tag s’ouvre dans sa fiche, le curseur dans son contexte', async () => {
    tags.set([ATLAS]);
    render(ContextSection, { texts: c });
    await userEvent.click(screen.getByRole('button', { name: /Chantier Atlas/ }));
    expect(get(tagFiche)).toMatchObject({ tagId: 't-atlas', focus: 'context' });
  });

  it('la liste suit le store : un contexte enregistré dans la fiche s’y lit aussitôt', async () => {
    tags.set([INITECH]);
    render(ContextSection, { texts: c });
    tags.set([{ ...INITECH, context: 'Client historique.' }]);
    expect((await screen.findByRole('button', { name: /Client Initech/ })).textContent).toContain(
      c.tagContextSet.replace('{n}', '18'),
    );
  });

  it('aucun tag : une phrase, et le chemin vers « Mes tags »', async () => {
    registerPanelNav('config', {
      title: 'Réglages',
      items: [{ id: 'context' }, { id: 'tags' }],
      active: 'context',
    });
    render(ContextSection, { texts: c });
    expect(screen.getByText(c.tagContextsEmpty)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: c.tagContextsOpen }));
    expect(get(panelNav).active).toBe('tags');
    clearPanelNav('config');
  });
});
