import http from 'node:http';
// Start the watchdog BEFORE loading anything heavy (see startup_watchdog.ts):
// the SDK, Playwright and our own modules are imported dynamically below.
import { startStartupWatchdog } from './startup_watchdog.js';

const stopWatchdog = startStartupWatchdog();

const { StreamableHTTPServerTransport } = await import('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { createServer } = await import('./server.js');
const { CAMERAS } = await import('./cameras.js');
const { BUILD_SHA, BUILD_TIME } = await import('./version.js');

const PORT = Number(process.env.PORT ?? 8080);
const AUTH_TOKEN = process.env.AUTH_TOKEN ?? '';

// Optional, same as the animal-cam server: with a token set, the MCP endpoint
// lives at /<token>/mcp, because claude.ai custom connectors can't send custom
// headers. Without one it is plain /mcp.
const MCP_PATH = AUTH_TOKEN ? `/${AUTH_TOKEN}/mcp` : '/mcp';

// Stamped at process start so /health proves the container restarted, and the
// build identity is stamped into the source so /health proves WHICH code is live.
const STARTED_AT = new Date().toISOString();

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const httpServer = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`);

  if (url.pathname === '/' || url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(
      'places-cams ok 🌏\n' +
        `cameras: ${CAMERAS.length}\n` +
        `commit: ${BUILD_SHA}\n` +
        `built:  ${BUILD_TIME}\n` +
        `started: ${STARTED_AT}\n`,
    );
    return;
  }

  if (url.pathname !== MCP_PATH) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    return;
  }

  // Stateless streamable HTTP: sessions aren't tracked, so only POST is served
  if (req.method !== 'POST') {
    res.writeHead(405, { 'content-type': 'application/json', allow: 'POST' });
    res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null }));
    return;
  }

  try {
    const body = JSON.parse((await readBody(req)) || 'null');
    const server = createServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      transport.close();
      server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  } catch (err) {
    console.error('MCP request failed:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null }));
    }
  }
});

httpServer.listen(PORT, () => {
  stopWatchdog();
  console.log(`places-cams MCP listening on :${PORT} (endpoint: ${AUTH_TOKEN ? '/<token>/mcp' : MCP_PATH})`);
});
