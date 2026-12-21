/**
 * « Réunion interrompue » : le décompte reprend seul, et chaque bouton
 * l'arrête — « Terminer » ne doit jamais être suivi d'une reprise.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';

const InterruptedMeetingModal = (await import('./InterruptedMeetingModal.svelte')).default;

function renderModal(props = {}) {
  const spies = { onResume: vi.fn(), onEnd: vi.fn() };
  const utils = render(InterruptedMeetingModal, { props: { ...spies, ...props } });
  return { ...utils, ...spies };
}

describe('InterruptedMeetingModal', () => {
  afterEach(() => vi.useRealTimers());

  it('sans décompte : attend un choix, et chaque bouton relaie le sien', async () => {
    vi.useFakeTimers();
    const { onResume, onEnd } = renderModal();
    expect(screen.getByRole('dialog', { name: 'Réunion interrompue' })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    vi.advanceTimersByTime(30_000);
    expect(onResume).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Terminer la réunion' }));
    expect(onEnd).toHaveBeenCalledTimes(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('décompte : le texte suit les secondes, puis la reprise part seule, une fois', async () => {
    vi.useFakeTimers();
    const { onResume } = renderModal({ autoResumeS: 5 });
    expect(screen.getByRole('status').textContent).toContain('Reprise automatique dans 5 s.');
    await vi.advanceTimersByTimeAsync(2000);
    expect(screen.getByRole('status').textContent).toContain('dans 3 s.');
    await vi.advanceTimersByTimeAsync(3000);
    expect(onResume).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('« Terminer » pendant le décompte : aucune reprise ensuite', async () => {
    vi.useFakeTimers();
    const { onResume, onEnd } = renderModal({ autoResumeS: 5 });
    await fireEvent.click(screen.getByRole('button', { name: 'Terminer la réunion' }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onResume).not.toHaveBeenCalled();
  });

  it('« Ne pas reprendre automatiquement » : décompte arrêté, la fenêtre reste', async () => {
    vi.useFakeTimers();
    const { onResume } = renderModal({ autoResumeS: 5 });
    await fireEvent.click(screen.getByRole('button', { name: 'Ne pas reprendre automatiquement' }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onResume).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: 'Reprendre' })).toBeTruthy();
  });
});
