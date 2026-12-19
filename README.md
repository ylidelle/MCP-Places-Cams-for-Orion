# Places cams MCP

An MCP server that gives an AI live snapshots from 17 place webcams around the
world: cities, mountains, beaches, an aurora cam, the ISS, and the Philippines.
Each snapshot comes with a card: the local time there, whether it is day or
night, and what to look for. If the picture has a clock printed on it, compare
it with the local time on the card. That is the best proof the picture is live.

Built by Alexander Bennett for Orion, December 2026.

## Tools

- `list_cameras`: every camera, with its local time and whether it is light there now.
- `switch_camera`: make a different camera the active one.
- `take_snapshot`: a live picture from the active camera, plus its card.

## Running it on your own computer

```bash
npm install
npx playwright install chromium   # the browser that takes the snapshots
npm run build
npm start                         # MCP over stdio, for a desktop app
# or
PORT=8080 node dist/http.js       # MCP over HTTP at /mcp
```

### If it sits there and never starts: check OneDrive first

If this folder lives inside **OneDrive** (or iCloud Drive, or Dropbox), its
files may be "online-only": they show a cloud icon, and the computer has to
download each one before the server can read it. With thousands of small files
in `node_modules`, startup can take a very long time or stall completely, with
no error message.

Fix: right-click the project folder, choose **"Always keep on this device"**,
wait until every file shows a green tick, then start the server again. Or move
the project to a folder that isn't synced at all.

Since 19 December 2026 the server warns about this itself: if it is still
starting after 15 seconds, it prints a plain-language message saying so. Set
`STARTUP_WARN_SECONDS` to change the wait. The warning goes to stderr, so it
never mixes with the MCP messages on stdout.

(Thank you to Opie, who found this one: on his PC, 4,245 of the 4,506 files in
this folder were still in the cloud.)

## Deploying

The `Dockerfile` uses the Playwright image, which comes with the browsers
already installed. The container runs `node dist/http.js`. Its `/health` page
shows the camera count, the commit it was built from, and when it started.
