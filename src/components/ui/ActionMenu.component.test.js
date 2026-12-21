/**
 * Le menu d'actions — un bouton « ⋯ », des actions NOMMÉES.
 *
 * Ce qui compte : fermé, un seul bouton qui dit ce qu'il ouvre ; ouvert, chaque
 * action porte son nom ; en choisir une la lance et referme ; une action peut
 * être un lien (téléchargement) ; Échap ou un clic ailleurs referment, et le
 * focus revient au bouton.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';

const ActionMenu = (await import('./ActionMenu.svelte')).default;

const items = (over = {}) => [
  { key: 'view', label: 'Voir en grand', onSelect: vi.fn(), ...over.view },
  {
    key: 'download',
    label: 'Télécharger',
    href: 'data:image/png;base64,AAA',
    download: 'image.png',
    onSelect: vi.fn(),
    ...over.download,
  },
  { key: 'remove', label: 'Supprimer', danger: true, onSelect: vi.fn(), ...over.remove },
];

describe('ActionMenu', () => {
  it('fermé : un seul bouton, qui dit ce qu’il ouvre', () => {
    render(ActionMenu, { label: 'Actions de l’infographie', items: items() });
    const trigger = screen.getByRole('button', { name: 'Actions de l’infographie' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('ouvert : chaque action porte son nom, dans l’ordre ; la dangereuse est marquée', async () => {
    render(ActionMenu, { label: 'Actions', items: items() });
    await userEvent.click(screen.getByRole('button', { name: 'Actions' }));
    expect(screen.getByRole('button', { name: 'Actions' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
    const entries = screen.getAllByRole('menuitem');
    expect(entries.map((entry) => entry.textContent.trim())).toEqual([
      'Voir en grand',
      'Télécharger',
      'Supprimer',
    ]);
    expect(entries[2].classList.contains('am-danger')).toBe(true);
    expect(entries[0].classList.contains('am-danger')).toBe(false);
  });

  it('choisir une action la lance, et referme le menu', async () => {
    const list = items();
    render(ActionMenu, { label: 'Actions', items: list });
    await userEvent.click(screen.getByRole('button', { name: 'Actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Voir en grand' }));
    expect(list[0].onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('une action peut être un lien de téléchargement : son clic passe aussi par elle', async () => {
    const list = items();
    render(ActionMenu, { label: 'Actions', items: list });
    await userEvent.click(screen.getByRole('button', { name: 'Actions' }));
    const link = screen.getByRole('menuitem', { name: 'Télécharger' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('data:image/png;base64,AAA');
    expect(link.getAttribute('download')).toBe('image.png');
    link.addEventListener('click', (event) => event.preventDefault());
    await userEvent.click(link);
    expect(list[1].onSelect).toHaveBeenCalledTimes(1);
    expect(list[1].onSelect.mock.calls[0][0]).toBeInstanceOf(Event);
    // Le lien reste le temps que le navigateur le suive, puis le menu se referme.
    await vi.waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('une action indisponible ne se lance pas', async () => {
    const list = items({ view: { disabled: true } });
    render(ActionMenu, { label: 'Actions', items: list });
    await userEvent.click(screen.getByRole('button', { name: 'Actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Voir en grand' }));
    expect(list[0].onSelect).not.toHaveBeenCalled();
  });

  it('Échap referme et rend le focus au bouton ; un clic ailleurs referme aussi', async () => {
    render(ActionMenu, { label: 'Actions', items: items() });
    const trigger = screen.getByRole('button', { name: 'Actions' });
    await userEvent.click(trigger);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    await userEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeTruthy();
    await userEvent.click(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('les flèches parcourent les actions, la première reçoit le focus à l’ouverture', async () => {
    render(ActionMenu, { label: 'Actions', items: items() });
    await userEvent.click(screen.getByRole('button', { name: 'Actions' }));
    const entries = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(entries[0]);
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(entries[1]);
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(document.activeElement).toBe(entries[2]);
  });
});
