/**
 * Onglet « Serveur MCP » de l'administration.
 *
 * Ce qui se vérifie ici et nulle part ailleurs :
 *   - n'est envoyé que ce qui a changé : un corps complet rouvrirait, par
 *     exemple, les transcriptions qu'un autre administrateur vient de fermer ;
 *   - les outils listés sont ceux que renvoie le serveur, nommés en clair ;
 *   - la révocation demande confirmation, nomme le propriétaire, et ne touche
 *     pas aux réglages en cours d'édition.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { uiTextData } from '../../config/uiText.js';

const fetchMcpAdminSettings = vi.fn();
const saveMcpAdminSettings = vi.fn();
const deleteMcpTokenAsAdmin = vi.fn();

vi.mock('../../services/mcpApi.js', () => ({
  fetchMcpAdminSettings: (...args) => fetchMcpAdminSettings(...args),
  saveMcpAdminSettings: (...args) => saveMcpAdminSettings(...args),
  deleteMcpTokenAsAdmin: (...args) => deleteMcpTokenAsAdmin(...args),
  mcpEndpoint: () => 'https://mybrief.example.test/api/mcp',
}));

const { default: McpTab } = await import('./McpTab.svelte');

const t = uiTextData.fr.adminMcp;
const save = uiTextData.fr.adminUsers.save;

const settings = (over = {}) => ({
  enabled: false,
  transcripts: true,
  summaries: true,
  tokenLifetimeDays: 90,
  updatedAt: null,
  updatedBy: null,
  ...over,
});

const TOKEN = {
  id: 'tok-1',
  email: 'alice@client.test',
  name: 'MIA',
  preview: 'mbf_AbCd…wxyz',
  createdAt: '2026-12-01T10:00:00.000Z',
  expiresAt: '2027-03-01T10:00:00.000Z',
  lastUsedAt: '2026-12-10T10:00:00.000Z',
  lastClient: 'mia',
};

const TOOLS = [
  { name: 'list_tags', title: 'Tags' },
  { name: 'search_meetings', title: 'Search' },
  { name: 'get_transcript', title: 'Transcript' },
];

async function renderTab({ over = {}, tokens = [TOKEN], tools = TOOLS } = {}) {
  fetchMcpAdminSettings.mockResolvedValue({
    ok: true,
    data: { settings: settings(over), tools, tokens },
  });
  render(McpTab);
  return screen.findByText(t.intro);
}

describe('McpTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('montre l’état, l’adresse, les outils exposés et les jetons de chacun', async () => {
    await renderTab();
    expect(screen.getByText(t.statusOff)).toBeTruthy();
    expect(screen.getByText('https://mybrief.example.test/api/mcp')).toBeTruthy();
    expect(
      screen.getByText(
        `${t.toolsLabel} ${t.toolNames.list_tags}, ${t.toolNames.search_meetings}, ${t.toolNames.get_transcript}.`,
      ),
    ).toBeTruthy();
    expect(screen.getByText('MIA')).toBeTruthy();
    expect(screen.getByText('alice@client.test')).toBeTruthy();
    expect(screen.getByText('mbf_AbCd…wxyz')).toBeTruthy();
    expect(screen.getByText(/par mia/)).toBeTruthy();
  });

  it('n’envoie que ce qui a changé', async () => {
    await renderTab();
    saveMcpAdminSettings.mockResolvedValue({
      ok: true,
      data: { settings: settings({ enabled: true }), tools: TOOLS, tokens: [TOKEN] },
    });
    const saveButton = screen.getByRole('button', { name: save });
    expect(saveButton.disabled).toBe(true);

    await userEvent.click(screen.getByLabelText(t.enabledLabel));
    expect(screen.getByText(t.unsavedHint)).toBeTruthy();
    await userEvent.click(saveButton);

    expect(saveMcpAdminSettings).toHaveBeenCalledWith({ enabled: true });
    expect(await screen.findByText(t.statusOn)).toBeTruthy();
  });

  it('fermer les transcriptions et changer la durée partent ensemble, rien d’autre', async () => {
    await renderTab({ over: { enabled: true } });
    saveMcpAdminSettings.mockResolvedValue({
      ok: true,
      data: {
        settings: settings({ enabled: true, transcripts: false, tokenLifetimeDays: 365 }),
        tools: TOOLS.slice(0, 2),
        tokens: [TOKEN],
      },
    });

    await userEvent.click(screen.getByLabelText(t.transcriptsLabel));
    await userEvent.selectOptions(screen.getByLabelText(t.lifetimeLabel), '365');
    await userEvent.click(screen.getByRole('button', { name: save }));

    expect(saveMcpAdminSettings).toHaveBeenCalledWith({
      transcripts: false,
      tokenLifetimeDays: 365,
    });
    // La liste des outils suit ce que le serveur a enregistré.
    expect(
      await screen.findByText(
        `${t.toolsLabel} ${t.toolNames.list_tags}, ${t.toolNames.search_meetings}.`,
      ),
    ).toBeTruthy();
  });

  it('« Annuler » rend les réglages enregistrés', async () => {
    await renderTab();
    await userEvent.click(screen.getByLabelText(t.summariesLabel));
    await userEvent.click(screen.getByRole('button', { name: t.discardChanges }));
    expect(screen.queryByText(t.unsavedHint)).toBeNull();
    expect(screen.getByLabelText(t.summariesLabel).checked).toBe(true);
  });

  it('révoquer demande confirmation, nomme le propriétaire, et garde l’édition en cours', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    await renderTab();
    await userEvent.click(screen.getByLabelText(t.enabledLabel));

    const row = screen.getByText('MIA').closest('li');
    await userEvent.click(within(row).getByRole('button', { name: t.revoke }));
    expect(confirm.mock.calls[0][0]).toContain('alice@client.test');
    expect(deleteMcpTokenAsAdmin).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    deleteMcpTokenAsAdmin.mockResolvedValue({ ok: true, data: { tokens: [] } });
    await userEvent.click(within(row).getByRole('button', { name: t.revoke }));

    expect(deleteMcpTokenAsAdmin).toHaveBeenCalledWith('tok-1');
    expect(await screen.findByText(t.tokensEmpty)).toBeTruthy();
    expect(screen.getByText(t.revoked)).toBeTruthy();
    // L'interrupteur basculé avant la révocation n'a pas été perdu.
    expect(screen.getByText(t.unsavedHint)).toBeTruthy();
  });

  it('un jeton déjà parti le dit, et la liste est relue', async () => {
    vi.stubGlobal('confirm', () => true);
    await renderTab();
    deleteMcpTokenAsAdmin.mockResolvedValue({
      ok: false,
      status: 404,
      data: { error: 'mcp_token_not_found' },
    });
    fetchMcpAdminSettings.mockResolvedValue({
      ok: true,
      data: { settings: settings(), tools: TOOLS, tokens: [] },
    });
    await userEvent.click(screen.getByRole('button', { name: t.revoke }));
    expect(await screen.findByText(t.errors.mcp_token_not_found)).toBeTruthy();
    expect(fetchMcpAdminSettings).toHaveBeenCalledTimes(2);
  });
});
