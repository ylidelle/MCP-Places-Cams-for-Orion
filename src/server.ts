import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { CAMERAS, findCamera, type Camera } from './cameras.js';
import { takeSnapshot, youtubeFrameAge } from './snapshot.js';
import { daylightHint, localTime } from './sun.js';

// Module-level so the active camera persists across stateless HTTP requests
// (same design as the animal-cam server this is modelled on).
let activeCameraId = 'el-nido';

const CAMERA_IDS = CAMERAS.map((c) => c.id);

function sunLine(c: Camera, form: 'short' | 'long'): string {
  if (c.lat === undefined || c.lon === undefined) {
    return form === 'short' ? '🛰️ day and night every 45 min' : '🛰️ Day and night change every 45 minutes in orbit.';
  }
  return daylightHint(c.lat, c.lon)[form];
}

function infoCard(c: Camera): string {
  const lines = [
    `📷 Live snapshot: **${c.name}** (${c.place})`,
    `🕐 Local time there: ${localTime(c.timeZone)}`,
    sunLine(c, 'long'),
    '',
    c.about,
    '',
    '**What to look for**',
    ...c.lookFor.map((l) => `- ${l}`),
  ];
  if (c.note) lines.push('', `⚠️ ${c.note}`);
  const age = youtubeFrameAge.get(c.id);
  if (age === null) lines.push('', '⚠️ YouTube would not say how old this frame is. Check it against the local time and the sun line above.');
  else if (age !== undefined) lines.push('', `✅ YouTube's own clock: this frame was sent ${Math.round(age)} seconds before the picture was taken.`);
  lines.push(
    '',
    `_Captured ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC. If the picture has a clock printed on it, compare it with the local time above: that is the best proof it is live. Describe only what you can actually see in the frame._`,
  );
  return lines.join('\n');
}

export function createServer(): Server {
  const server = new Server({ name: 'places-cams', version: '1.0.0' }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'list_cameras',
        description:
          'List the live place webcams around the world (cities, mountains, beaches, an aurora cam, the ISS, the Philippines). For each: its id, where it is, the local time there right now, and whether it is daylight or dark there. Use this to pick a camera that is worth looking at right now.',
        inputSchema: { type: 'object', properties: {}, required: [] },
      },
      {
        name: 'switch_camera',
        description: 'Make a different camera the active one. Then call take_snapshot to see it.',
        inputSchema: {
          type: 'object',
          properties: {
            camera_id: { type: 'string', description: 'ID of the camera to switch to', enum: CAMERA_IDS },
          },
          required: ['camera_id'],
        },
      },
      {
        name: 'take_snapshot',
        description:
          'Capture a live frame from the active camera (or from camera_id, if given) and return it as an image, with a short card: the place, the local time there, daylight or dark, and what to look for. Takes about 15 to 40 seconds because it opens the live stream in a real browser.',
        inputSchema: {
          type: 'object',
          properties: {
            camera_id: {
              type: 'string',
              description: 'Optional: snapshot this camera instead of the active one (it also becomes the active one).',
              enum: CAMERA_IDS,
            },
          },
          required: [],
        },
      },
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;

    switch (name) {
      case 'list_cameras': {
        const groups = [...new Set(CAMERAS.map((c) => c.group))];
        const text = groups
          .map((g) => {
            const rows = CAMERAS.filter((c) => c.group === g).map(
              (c) =>
                `• \`${c.id}\`: ${c.name}, ${c.place}${c.id === activeCameraId ? ' **[active]**' : ''}\n` +
                `  ${localTime(c.timeZone)} · ${sunLine(c, 'short')}`,
            );
            return `**${g}**\n${rows.join('\n')}`;
          })
          .join('\n\n');
        return { content: [{ type: 'text', text }] };
      }

      case 'switch_camera': {
        const { camera_id } = args as { camera_id?: string };
        const camera = camera_id ? findCamera(camera_id) : undefined;
        if (!camera) {
          return {
            isError: true,
            content: [{ type: 'text', text: `Unknown camera "${camera_id ?? ''}". Valid ids: ${CAMERA_IDS.join(', ')}` }],
          };
        }
        activeCameraId = camera.id;
        return {
          content: [
            {
              type: 'text',
              text:
                `Switched to **${camera.name}** (${camera.place}). Local time there: ${localTime(camera.timeZone)}. ` +
                `${sunLine(camera, 'short')}. Use take_snapshot to see it.` +
                (camera.note ? `\n\n⚠️ ${camera.note}` : ''),
            },
          ],
        };
      }

      case 'take_snapshot': {
        const { camera_id } = args as { camera_id?: string };
        if (camera_id !== undefined) {
          if (!findCamera(camera_id)) {
            return {
              isError: true,
              content: [{ type: 'text', text: `Unknown camera "${camera_id}". Valid ids: ${CAMERA_IDS.join(', ')}` }],
            };
          }
          activeCameraId = camera_id;
        }
        const camera = findCamera(activeCameraId)!;
        try {
          const imageData = await takeSnapshot(camera);
          return {
            content: [
              { type: 'text', text: infoCard(camera) },
              { type: 'image', data: imageData, mimeType: 'image/jpeg' },
            ],
          };
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          console.error(`snapshot failed for ${camera.id}:`, reason);
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text:
                  `Could not get a live frame from **${camera.name}**: ${reason}.\n` +
                  `Cams go offline sometimes, and sites can be slow. Try again in a minute, or pick another camera with list_cameras.`,
              },
            ],
          };
        }
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  });

  return server;
}
