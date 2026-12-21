/**
 * Autoriser un assistant MCP — la page où MIA, Claude ou ChatGPT envoient la
 * personne (connexion OAuth).
 *
 * Ce qui se vérifie ici et nulle part ailleurs :
 *   - la question nomme l'assistant, son adresse de retour, le compte, et ce
 *     qui sera lisible selon les réglages de l'administration ;
 *   - la page ne part que vers l'adresse rendue par l'API, jamais vers une
 *     adresse lue dans l'URL ;
 *   - une adresse de retour douteuse ne propose aucun retour ;
 *   - dans un cadre, rien n'est demandé ni proposé ;
 *   - sans session, l'écran de connexion prend la place, et la demande repart
 *     après lui.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { uiTextData } from '../../config/uiText.js';
import { auth } from '../../stores/auth.js';

const fetchMcpAuthorization = vi.fn();
const answerMcpAuthorization = vi.fn();

vi.mock('../../services/mcpApi.js', () => ({
  MCP_AUTHORIZE_PARAMS: [
    'response_type',
    'client_id',
    'redirect_uri',
    'state',
    'code_challenge',
    'code_challenge_method',
    'resource',
    'scope',
  ],
  fetchMcpAuthorization: (...args) => fetchMcpAuthorization(...args),
  answerMcpAuthorization: (...args) => answerMcpAuthorization(...args),
}));

const { default: McpAuthorizePage } = await import('./McpAuthorizePage.svelte');

const t = uiTextData.fr.mcpAuthorize;
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);

const QUERY =
  '/mcp/authorize?response_type=code&client_id=mcc_abc&redirect_uri=https%3A%2F%2Fmia.test%2Fcb&state=s1&code_challenge=c&code_challenge_method=S256&resource=https%3A%2F%2Fmybrief.test%2Fapi%2Fmcp';

const REQUEST = {
  client: { name: 'MIA', redirectHost: 'mia.test' },
  account: { email: 'alice@myalfred.ai', name: 'Alice' },
  exposure: { summaries: true, transcripts: false },
  lifetimeDays: 90,
  deny: 'https://mia.test/cb?error=access_denied&state=s1',
};

function setup({ here = QUERY, framed = false } = {}) {
  const navigate = vi.fn();
  render(McpAuthorizePage, { props: { here, framed, navigate } });
  return { navigate };
}

describe('McpAuthorizePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.set({ status: 'authenticated', user: { email: 'alice@myalfred.ai' }, capabilities: {} });
  });

  it('pose la question : assistant, retour, compte, ce qui sera lisible', async () => {
    fetchMcpAuthorization.mockResolvedValue({ ok: true, data: REQUEST });
    setup();
    expect(await screen.findByText(fill(t.title, { client: 'MIA' }))).toBeTruthy();
    expect(fetchMcpAuthorization).toHaveBeenCalledWith({
      response_type: 'code',
      client_id: 'mcc_abc',
      redirect_uri: 'https://mia.test/cb',
      state: 's1',
      code_challenge: 'c',
      code_challenge_method: 'S256',
      resource: 'https://mybrief.test/api/mcp',
      scope: '',
    });
    expect(screen.getByTestId('mcp-authorize-return').textContent).toBe('mia.test');
    expect(screen.getByText('alice@myalfred.ai')).toBeTruthy();
    expect(screen.getByText(t.canSummaries)).toBeTruthy();
    // Transcriptions fermées par l'administration : pas promises.
    expect(screen.queryByText(t.canTranscripts)).toBeNull();
    expect(screen.getByText(new RegExp(fill(t.lifetimeDays, { days: 90 })))).toBeTruthy();
  });

  it('Autoriser : part vers l’adresse rendue par l’API, et seulement elle', async () => {
    fetchMcpAuthorization.mockResolvedValue({ ok: true, data: REQUEST });
    answerMcpAuthorization.mockResolvedValue({
      ok: true,
      data: { redirect: 'https://mia.test/cb?code=mbc_x&state=s1' },
    });
    const { navigate } = setup();
    await userEvent.click(await screen.findByRole('button', { name: t.allow }));
    expect(answerMcpAuthorization).toHaveBeenCalledWith(
      expect.objectContaining({ client_id: 'mcc_abc' }),
      'allow',
    );
    expect(navigate).toHaveBeenCalledWith('https://mia.test/cb?code=mbc_x&state=s1');
    expect(await screen.findByText(fill(t.leaving, { client: 'MIA' }))).toBeTruthy();
  });

  it('Refuser : l’assistant apprend le refus', async () => {
    fetchMcpAuthorization.mockResolvedValue({ ok: true, data: REQUEST });
    answerMcpAuthorization.mockResolvedValue({ ok: true, data: { redirect: REQUEST.deny } });
    const { navigate } = setup();
    await userEvent.click(await screen.findByRole('button', { name: t.deny }));
    expect(answerMcpAuthorization).toHaveBeenCalledWith(expect.any(Object), 'deny');
    expect(navigate).toHaveBeenCalledWith(REQUEST.deny);
  });

  it('adresse de retour non déclarée : le dit, et ne propose aucun retour', async () => {
    fetchMcpAuthorization.mockResolvedValue({
      ok: false,
      status: 400,
      data: { error: 'mcp_oauth_redirect_mismatch' },
    });
    setup();
    expect(await screen.findByText(t.errors.mcp_oauth_redirect_mismatch)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.back })).toBeNull();
  });

  it('demande mal formée : retour à l’assistant par l’adresse que l’API juge sûre', async () => {
    fetchMcpAuthorization.mockResolvedValue({
      ok: false,
      status: 400,
      data: {
        error: 'mcp_oauth_invalid_request',
        redirect: 'https://mia.test/cb?error=invalid_request&state=s1',
      },
    });
    const { navigate } = setup();
    await userEvent.click(await screen.findByRole('button', { name: t.back }));
    expect(navigate).toHaveBeenCalledWith('https://mia.test/cb?error=invalid_request&state=s1');
  });

  it('sans identifiant de client : rien n’est demandé à l’API', async () => {
    setup({ here: '/mcp/authorize?response_type=code' });
    expect(await screen.findByText(t.errors.mcp_oauth_client_unknown)).toBeTruthy();
    expect(fetchMcpAuthorization).not.toHaveBeenCalled();
  });

  it('dans un cadre : refuse, sans rien demander ni proposer', async () => {
    setup({ framed: true });
    expect(await screen.findByText(t.errors.framed)).toBeTruthy();
    expect(fetchMcpAuthorization).not.toHaveBeenCalled();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sans session : l’écran de connexion, puis la demande repart', async () => {
    fetchMcpAuthorization.mockResolvedValueOnce({
      ok: false,
      status: 401,
      data: { error: 'unauthenticated' },
    });
    fetchMcpAuthorization.mockResolvedValueOnce({ ok: true, data: REQUEST });
    auth.set({ status: 'unknown', user: null, capabilities: {} });
    setup();
    expect(await screen.findByText(uiTextData.fr.signIn.title)).toBeTruthy();

    auth.set({ status: 'authenticated', user: { email: 'alice@myalfred.ai' }, capabilities: {} });
    expect(await screen.findByText(fill(t.title, { client: 'MIA' }))).toBeTruthy();
    expect(fetchMcpAuthorization).toHaveBeenCalledTimes(2);
  });
});
