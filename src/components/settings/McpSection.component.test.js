/**
 * « Réglages → Accès MCP ».
 *
 * Ce qui se vérifie ici et nulle part ailleurs :
 *   - le jeton en clair s'affiche UNE fois, puis disparaît de l'écran ET du
 *     store — un secret n'a pas à survivre au panneau ;
 *   - service fermé : l'écran le dit, ne propose plus de création, mais laisse
 *     révoquer ;
 *   - la limite atteinte se dit avant le clic ;
 *   - ce que l'assistant peut lire suit les réglages de l'administration.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { get } from 'svelte/store';
import { uiTextData } from '../../config/uiText.js';
import { mcp, resetMcp } from '../../stores/mcp.js';

const fetchMcpTokens = vi.fn();
const createMcpToken = vi.fn();
const deleteMcpToken = vi.fn();

vi.mock('../../services/mcpApi.js', () => ({
  fetchMcpTokens: (...args) => fetchMcpTokens(...args),
  createMcpToken: (...args) => createMcpToken(...args),
  deleteMcpToken: (...args) => deleteMcpToken(...args),
  mcpEndpoint: () => 'https://mybrief.example.test/api/mcp',
}));

const { default: McpSection } = await import('./McpSection.svelte');

const t = uiTextData.fr.configMcp;
const SECRET = `mbf_${'A'.repeat(43)}`;

const TOKEN = {
  id: 'tok-1',
  name: 'Claude Desktop',
  preview: 'mbf_AbCd…wxyz',
  createdAt: '2026-12-01T10:00:00.000Z',
  expiresAt: null,
  lastUsedAt: null,
  lastClient: null,
};

const view = (over = {}) => ({
  enabled: true,
  transcripts: true,
  summaries: true,
  tokenLifetimeDays: 90,
  max: 10,
  tokens: [],
  ...over,
});

async function renderSection(over = {}) {
  fetchMcpTokens.mockResolvedValue({ ok: true, data: view(over) });
  render(McpSection);
  return screen.findByText(t.intro);
}

describe('McpSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMcp();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('montre l’adresse, la commande Claude Code et ce que l’assistant peut lire', async () => {
    await renderSection();
    expect(screen.getByText('https://mybrief.example.test/api/mcp')).toBeTruthy();
    expect(
      screen.getByText(
        'claude mcp add --transport http mybrief https://mybrief.example.test/api/mcp --header "Authorization: Bearer VOTRE_JETON"',
      ),
    ).toBeTruthy();
    expect(screen.getByText(t.exposedTranscripts)).toBeTruthy();
    expect(screen.getByText(t.exposedSummaries)).toBeTruthy();
    expect(screen.getByText(t.tokensEmpty)).toBeTruthy();
    expect(screen.getByText('Valable 90 jours.')).toBeTruthy();
  });

  it('transcriptions fermées par l’administration : la liste ne les promet plus', async () => {
    await renderSection({ transcripts: false });
    expect(screen.queryByText(t.exposedTranscripts)).toBeNull();
    expect(screen.getByText(t.exposedSummaries)).toBeTruthy();
  });

  it('crée un jeton, le montre une fois, puis l’oublie', async () => {
    await renderSection();
    createMcpToken.mockResolvedValue({
      ok: true,
      data: { ...view({ tokens: [TOKEN] }), token: SECRET, item: TOKEN },
    });

    await userEvent.type(screen.getByLabelText(t.nameLabel), '  Claude Desktop ');
    await userEvent.click(screen.getByRole('button', { name: t.create }));

    expect(createMcpToken).toHaveBeenCalledWith('Claude Desktop');
    expect((await screen.findByTestId('mcp-fresh-token')).textContent).toBe(SECRET);
    // La carte prend le focus : au téléphone, elle s'ouvre hors de l'écran.
    expect(document.activeElement).toBe(screen.getByTestId('mcp-fresh-token').closest('section'));
    // La commande prête à coller porte le jeton tant qu'il est affiché.
    expect(screen.getByText(new RegExp(`Bearer ${SECRET}`))).toBeTruthy();
    expect(JSON.stringify(get(mcp))).not.toContain(SECRET);
    expect(screen.getByLabelText(t.nameLabel).value).toBe('');

    await userEvent.click(screen.getByRole('button', { name: t.newTokenDone }));
    expect(screen.queryByTestId('mcp-fresh-token')).toBeNull();
    expect(document.body.textContent).not.toContain(SECRET);
    expect(screen.getByText('Claude Desktop')).toBeTruthy();
  });

  it('un refus du serveur se dit en clair', async () => {
    await renderSection();
    createMcpToken.mockResolvedValue({
      ok: false,
      status: 409,
      data: { error: 'mcp_tokens_limit', max: 10 },
    });
    await userEvent.click(screen.getByRole('button', { name: t.create }));
    expect(await screen.findByText(t.errors.mcp_tokens_limit)).toBeTruthy();
  });

  it('la limite atteinte se dit avant le clic', async () => {
    await renderSection({ max: 1, tokens: [TOKEN] });
    expect(screen.getByRole('button', { name: t.create }).disabled).toBe(true);
    expect(screen.getByText(/maximum de 1 jetons/)).toBeTruthy();
  });

  it('service fermé : plus de création, mais la révocation reste possible', async () => {
    vi.stubGlobal('confirm', () => true);
    await renderSection({ enabled: false, tokens: [TOKEN] });
    expect(screen.getByText(t.disabled)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.create })).toBeNull();
    expect(screen.queryByText('https://mybrief.example.test/api/mcp')).toBeNull();

    deleteMcpToken.mockResolvedValue({ ok: true, data: view({ enabled: false, tokens: [] }) });
    const row = screen.getByText('Claude Desktop').closest('li');
    await userEvent.click(within(row).getByRole('button', { name: t.revoke }));

    expect(deleteMcpToken).toHaveBeenCalledWith('tok-1');
    expect(await screen.findByText(t.tokensEmpty)).toBeTruthy();
  });

  it('un assistant relié par OAuth : nommé, sans aperçu, hors de la limite des jetons', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const OAUTH = {
      ...TOKEN,
      id: 'grant-1',
      kind: 'oauth',
      name: 'MIA',
      preview: null,
      redirectHost: 'mia.test',
    };
    await renderSection({ max: 1, tokens: [OAUTH] });
    const row = screen.getByText('MIA').closest('li');
    expect(within(row).getByText(t.oauthBadge)).toBeTruthy();
    expect(within(row).getByText('Relié par OAuth — retour vers mia.test')).toBeTruthy();
    // Un accès OAuth ne consomme pas de jeton : la création reste ouverte.
    expect(screen.getByRole('button', { name: t.create }).disabled).toBe(false);
    await userEvent.click(within(row).getByRole('button', { name: t.revoke }));
    expect(confirm).toHaveBeenCalledWith(
      'Retirer l’accès de « MIA » ? Il devra de nouveau vous demander l’autorisation.',
    );
  });

  it('révoquer sans confirmer ne fait rien', async () => {
    vi.stubGlobal('confirm', () => false);
    await renderSection({ tokens: [TOKEN] });
    await userEvent.click(screen.getByRole('button', { name: t.revoke }));
    expect(deleteMcpToken).not.toHaveBeenCalled();
  });
});
