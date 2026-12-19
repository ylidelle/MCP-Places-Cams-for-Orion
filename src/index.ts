// Start the watchdog BEFORE loading anything heavy: static imports are loaded
// before any code runs, so the MCP SDK, Playwright and our own modules are
// imported dynamically below, after the watchdog is already ticking.
import { startStartupWatchdog } from './startup_watchdog.js';

const stopWatchdog = startStartupWatchdog();

const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
const { createServer } = await import('./server.js');

const transport = new StdioServerTransport();
await createServer().connect(transport);
stopWatchdog();
