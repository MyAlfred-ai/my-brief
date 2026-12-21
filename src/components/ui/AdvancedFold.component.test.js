/**
 * Repli « Réglages avancés » — fermé par défaut, et son contenu MONTÉ quand
 * même : c'est ce qui permet à la recherche des réglages d'y trouver un titre,
 * et à un champ de garder sa saisie quand on referme.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import AdvancedFold from './AdvancedFold.svelte';
import Host from './AdvancedFoldHost.test.svelte';

describe('AdvancedFold', () => {
  it('fermé par défaut ; son libellé dit ce qu’il contient', () => {
    render(AdvancedFold, { label: 'Réglages avancés', detail: 'rythme, banc d’essai' });
    const fold = screen.getByText('Réglages avancés').closest('details');
    expect(fold.open).toBe(false);
    expect(fold.querySelector('summary').textContent).toContain('rythme, banc d’essai');
  });

  it('s’ouvre au clic, et garde la saisie de son contenu une fois refermé', async () => {
    render(Host);
    const fold = screen.getByText('Réglages avancés').closest('details');
    // Monté alors qu'il est fermé.
    const field = fold.querySelector('input');
    expect(field).not.toBeNull();

    const user = userEvent.setup();
    await user.click(screen.getByText('Réglages avancés'));
    expect(fold.open).toBe(true);
    await user.type(field, 'huit');
    await user.click(screen.getByText('Réglages avancés'));
    expect(fold.open).toBe(false);
    expect(fold.querySelector('input').value).toBe('huit');
  });

  it('`open` l’ouvre d’office (une alerte ne reste pas cachée)', () => {
    render(AdvancedFold, { label: 'Réglages avancés', open: true });
    expect(screen.getByText('Réglages avancés').closest('details').open).toBe(true);
  });
});
