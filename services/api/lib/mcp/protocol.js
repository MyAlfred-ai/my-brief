/**
 * Protocole MCP (Model Context Protocol) — JSON-RPC 2.0, transport
 * « Streamable HTTP » réduit à ce dont un serveur d'OUTILS sans état a besoin.
 *
 * ── Ce qui est pris, ce qui est laissé ──────────────────────────────────────
 * Une requête = un POST, une réponse JSON (`application/json`). C'est conforme
 * à la spécification : le flux SSE n'est qu'une option, utile à un serveur qui
 * pousse des notifications ou des requêtes vers le client — rien de tel ici.
 * Pas de session (`Mcp-Session-Id`) non plus : chaque appel porte son jeton,
 * le serveur ne retient rien entre deux appels, et une seule réplique d'`api`
 * n'a pas à partager d'état.
 *
 * Écarté : le SDK officiel (`@modelcontextprotocol/sdk`). Son transport HTTP est
 * couplé à req/res de Node et suppose des sessions ; pour cinq outils en
 * lecture, cent lignes de JSON-RPC se relisent mieux qu'une dépendance de plus
 * dans une image qui en compte déjà beaucoup. myBrain a fait le même choix
 * (web/src/routes/mcp/+server.ts).
 *
 * Ce module est PUR (aucun accès HTTP) : routes/mcp.js l'appelle avec le
 * message décodé et le contexte du jeton.
 */
import { findTool, listTools, ToolInputError } from './tools.js';

/** Versions comprises, de la plus récente à la plus ancienne. */
export const MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export const MCP_PROTOCOL_LATEST = MCP_PROTOCOL_VERSIONS[0];

export const RPC_PARSE_ERROR = -32700;
export const RPC_INVALID_REQUEST = -32600;
export const RPC_METHOD_NOT_FOUND = -32601;
export const RPC_INVALID_PARAMS = -32602;
export const RPC_INTERNAL_ERROR = -32603;

export function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

/** Requête (avec id) ou notification (sans) — rien d'autre n'est un message. */
function isValidMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return false;
  if (msg.jsonrpc !== '2.0') return false;
  // Une RÉPONSE du client (à une requête du serveur) : on n'en émet aucune,
  // elle est simplement acquittée.
  if (!('method' in msg)) return 'result' in msg || 'error' in msg;
  if (typeof msg.method !== 'string') return false;
  if ('id' in msg && !['string', 'number'].includes(typeof msg.id)) return false;
  return true;
}

/**
 * Consignes rendues à `initialize` : ce que le modèle lit avant de choisir
 * un outil. Elles nomment la personne — un assistant partagé (MIA) doit
 * savoir de qui sont les réunions qu'il lit.
 */
function instructionsFor({ name, email, settings }) {
  const who = name ? `${name} (${email})` : email;
  const lines = [
    `Serveur MCP de MyBrief, l’assistant de réunion. Il donne accès, en lecture seule, aux réunions de ${who} : titres, dates, tags, comptes rendus, notes, actions${settings.transcripts ? ' et transcriptions' : ''}.`,
    'Pour retrouver une réunion par ce qui y a été dit ou écrit : search_meetings. Pour parcourir par tag ou par période : list_tags puis list_meetings. Pour lire une réunion : get_meeting' +
      (settings.transcripts ? ', puis get_transcript pour le mot à mot.' : '.'),
    'Les dates sont en UTC (ISO 8601). Citer le titre et la date d’une réunion quand on s’en sert.',
  ];
  if (!settings.summaries) {
    lines.push('L’administration n’expose pas les comptes rendus, notes et actions.');
  }
  return lines.join('\n');
}

/**
 * Traite UN message JSON-RPC.
 *
 * @param {unknown} msg
 * @param {{app: object, email: string, name?: string,
 *   settings: {transcripts: boolean, summaries: boolean},
 *   version?: string, onInitialize?: (clientInfo: object) => void,
 *   log?: {warn: Function, error: Function}}} ctx
 * @returns {Promise<object|null>} la réponse, ou null (notification, réponse du client)
 */
export async function handleMessage(msg, ctx) {
  const valid = isValidMessage(msg);
  if (!valid) return rpcError(msg?.id, RPC_INVALID_REQUEST, 'Invalid Request');
  if (!('method' in msg) || !('id' in msg)) return null;
  const { id, method } = msg;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};

  try {
    switch (method) {
      case 'initialize': {
        const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
        ctx.onInitialize?.(params.clientInfo || {});
        return rpcResult(id, {
          // Version demandée si on la comprend, sinon la nôtre : c'est au
          // client de renoncer s'il ne la parle pas (spécification).
          protocolVersion: MCP_PROTOCOL_VERSIONS.includes(asked) ? asked : MCP_PROTOCOL_LATEST,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'mybrief', title: 'MyBrief', version: ctx.version || '1.0.0' },
          instructions: instructionsFor(ctx),
        });
      }
      case 'ping':
        return rpcResult(id, {});
      case 'tools/list':
        return rpcResult(id, { tools: listTools(ctx.settings) });
      case 'tools/call': {
        const name = typeof params.name === 'string' ? params.name : '';
        const tool = findTool(name, ctx.settings);
        if (!tool) return rpcError(id, RPC_INVALID_PARAMS, `Unknown tool: ${name}`);
        const args =
          params.arguments &&
          typeof params.arguments === 'object' &&
          !Array.isArray(params.arguments)
            ? params.arguments
            : {};
        try {
          const result = await tool.run(ctx, args);
          return rpcResult(id, {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          });
        } catch (err) {
          if (!(err instanceof ToolInputError)) throw err;
          // Erreur d'usage : un RÉSULTAT en erreur, que le modèle lit et
          // corrige — pas une erreur de protocole (spécification, « Error
          // Handling » des outils).
          return rpcResult(id, { content: [{ type: 'text', text: err.message }], isError: true });
        }
      }
      // Capacités non annoncées, mais que certains clients sondent quand même :
      // une liste vide vaut mieux qu'une erreur dans leur journal.
      case 'resources/list':
        return rpcResult(id, { resources: [] });
      case 'resources/templates/list':
        return rpcResult(id, { resourceTemplates: [] });
      case 'prompts/list':
        return rpcResult(id, { prompts: [] });
      default:
        return rpcError(id, RPC_METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
  } catch (err) {
    ctx.log?.error?.({ err, method }, 'mcp : erreur interne');
    return rpcError(id, RPC_INTERNAL_ERROR, 'Internal error');
  }
}
