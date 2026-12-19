import { Worker } from 'node:worker_threads';

// Why this exists: on kuya's PC the repo sat in a OneDrive folder where 4,245
// of 4,506 files were "online-only" placeholders. Node reads its modules one
// by one, Windows has to fetch each placeholder from the cloud first, and the
// server just sat there at startup with no message at all.
//
// A timer on the main thread can't help: while Node is stuck inside a
// synchronous file read, the main event loop never runs. So the warning comes
// from a worker thread, which has its own event loop and writes straight to
// stderr (stdout is reserved for the MCP protocol in stdio mode).
//
// This file must import nothing but Node built-ins, so that it can load even
// when the rest of the folder is still in the cloud.

const DEFAULT_SECONDS = 15;

function warningText(seconds: number, inOneDrive: boolean): string {
  const lines = [
    '',
    `places-cams: still starting after ${seconds} seconds.`,
  ];
  if (inOneDrive) {
    lines.push(
      'This folder is inside OneDrive. The usual cause is that its files are "online-only"',
      '(a cloud icon next to them), so the computer has to download each one before the',
      'server can read it, and that can take a very long time or stall.',
      '',
      'Fix: right-click the project folder, choose "Always keep on this device", wait until',
      'every file shows a green tick, then start the server again.',
    );
  } else {
    lines.push(
      'If this folder is synced by a cloud drive (OneDrive, iCloud, Dropbox), its files may',
      'still be downloading. Make the folder available offline, then start again.',
      'Otherwise, try running `npm install` and `npm run build` again.',
    );
  }
  lines.push('(This is only a warning. The server keeps trying to start.)', '');
  return lines.join('\n');
}

/**
 * Starts a watchdog that prints a plain-language warning to stderr if startup
 * takes longer than `seconds`. Call the returned function once the server is up.
 */
export function startStartupWatchdog(
  seconds: number = Number(process.env.STARTUP_WARN_SECONDS) || DEFAULT_SECONDS,
): () => void {
  const inOneDrive = /onedrive/i.test(`${process.cwd()} ${import.meta.url}`);
  const worker = new Worker(
    `
    const { workerData } = require('node:worker_threads');
    const fs = require('node:fs');
    setTimeout(() => fs.writeSync(2, workerData.text), workerData.ms);
    `,
    { eval: true, workerData: { text: warningText(seconds, inOneDrive), ms: seconds * 1000 } },
  );
  // Never let the watchdog itself keep the process alive.
  worker.unref();
  return () => {
    void worker.terminate();
  };
}
