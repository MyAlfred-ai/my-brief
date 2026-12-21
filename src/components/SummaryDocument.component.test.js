/**
 * Le compte rendu se LIT d'abord, se modifie ensuite (décision du 2026-12-13).
 *
 * Ce qui compte : en lecture, ni barre de mise en forme ni texte modifiable,
 * un bouton « Modifier » ; en modification, la barre, « Annuler » qui RENVOIE
 * l'ancien texte (update puis blur, l'envoi immédiat d'App) et « Enregistrer »
 * qui envoie le texte et revient en lecture ; changer de compte rendu ramène
 * en lecture ; un clic dans le texte ouvre la modification.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';

const zeroRect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0 };
for (const proto of [Range.prototype, Element.prototype]) {
  if (!proto.getClientRects) proto.getClientRects = () => [];
  if (!proto.getBoundingClientRect) proto.getBoundingClientRect = () => ({ ...zeroRect });
}

// L'éditeur chargé à la demande : en test, le vrai composant, tout de suite.
vi.mock('./lazy/MarkdownEditor.svelte', async () => ({
  default: (await import('./MarkdownEditor.svelte')).default,
}));
const SummaryDocument = (await import('./SummaryDocument.svelte')).default;

async function mount(props = {}) {
  const utils = render(SummaryDocument, {
    props: { html: '<p>Avant</p>', docKey: 'v1', ...props },
  });
  await waitFor(() => {
    if (!utils.container.querySelector('.ProseMirror')) throw new Error('éditeur pas prêt');
  });
  const events = { update: [], blur: [] };
  utils.component.$on('update', (e) => events.update.push(e.detail.html));
  utils.component.$on('blur', (e) => events.blur.push(e.detail.html));
  return { ...utils, events, pm: () => utils.container.querySelector('.ProseMirror') };
}

describe('SummaryDocument — lecture puis modification', () => {
  it('s’ouvre en lecture : pas de barre de mise en forme, texte non modifiable', async () => {
    const { pm } = await mount();
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.getByRole('button', { name: /Modifier/ })).toBeTruthy();
    expect(pm().getAttribute('contenteditable')).toBe('false');
    expect(pm().classList.contains('md-reading')).toBe(true);
  });

  it('« Modifier » ouvre la barre et rend le texte modifiable', async () => {
    const { pm } = await mount();
    await userEvent.click(screen.getByRole('button', { name: /Modifier/ }));
    await waitFor(() => expect(screen.getByRole('toolbar')).toBeTruthy());
    expect(pm().getAttribute('contenteditable')).toBe('true');
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeTruthy();
  });

  it('« Annuler » renvoie le texte d’avant, puis revient en lecture', async () => {
    const { component, events, pm } = await mount();
    await userEvent.click(screen.getByRole('button', { name: /Modifier/ }));
    // App applique la frappe : le texte reçu change.
    await component.$set({ html: '<p>Après</p>' });
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(events.update.at(-1)).toBe('<p>Avant</p>');
    expect(events.blur.at(-1)).toBe('<p>Avant</p>');
    await waitFor(() => expect(pm().getAttribute('contenteditable')).toBe('false'));
  });

  it('« Annuler » sans changement n’envoie rien', async () => {
    const { events } = await mount();
    await userEvent.click(screen.getByRole('button', { name: /Modifier/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(events.update).toEqual([]);
    expect(events.blur).toEqual([]);
  });

  it('« Enregistrer » envoie le texte et revient en lecture', async () => {
    const { component, events, pm } = await mount();
    await userEvent.click(screen.getByRole('button', { name: /Modifier/ }));
    await component.$set({ html: '<p>Après</p>' });
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(events.blur.at(-1)).toBe('<p>Après</p>');
    await waitFor(() => expect(pm().getAttribute('contenteditable')).toBe('false'));
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('changer de compte rendu ramène en lecture', async () => {
    const { component, pm } = await mount();
    await userEvent.click(screen.getByRole('button', { name: /Modifier/ }));
    await waitFor(() => expect(pm().getAttribute('contenteditable')).toBe('true'));
    await component.$set({ docKey: 'v2', html: '<p>Autre</p>' });
    await waitFor(() => expect(pm().getAttribute('contenteditable')).toBe('false'));
  });

  it('un clic dans le texte, en lecture, ouvre la modification', async () => {
    const { pm } = await mount();
    await fireEvent.click(pm().querySelector('p'));
    await waitFor(() => expect(pm().getAttribute('contenteditable')).toBe('true'));
    expect(screen.getByRole('toolbar')).toBeTruthy();
  });
});
