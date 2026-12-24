import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright';
import type { Camera } from './cameras.js';

export type ImageType = 'jpeg' | 'png';

// Hard ceiling for one capture. A connector call that hangs is worse than one
// that fails with a reason.
const CAPTURE_TIMEOUT_MS = 75000;

// Step timing, printed only when PLACES_DEBUG is set (handy in the Railway logs).
function stepper(id: string) {
  const t0 = Date.now();
  return (label: string) => {
    if (process.env.PLACES_DEBUG) console.log(`[${id}] +${((Date.now() - t0) / 1000).toFixed(1)}s ${label}`);
  };
}

export async function takeSnapshot(camera: Camera, type: ImageType = 'jpeg'): Promise<string> {
  const browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  let timer: NodeJS.Timeout | undefined;
  try {
    const work = capture(browser, camera, type);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`timed out after ${CAPTURE_TIMEOUT_MS / 1000} s (site slow or stream stalled)`)),
        CAPTURE_TIMEOUT_MS,
      );
    });
    const buffer = await Promise.race([work, timeout]);
    return buffer.toString('base64');
  } finally {
    if (timer) clearTimeout(timer);
    await browser.close().catch(() => {});
  }
}

async function capture(browser: Browser, camera: Camera, type: ImageType): Promise<Buffer> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: 'en-US',
  });
  switch (camera.provider) {
    case 'skyline':
      return snapshotSkyline(context, camera, type);
    case 'earthcam':
      return snapshotEarthCam(context, camera, type);
    case 'youtube-live':
      return snapshotYouTubeLive(context, camera, type);
    case 'still-frame':
      return snapshotStillFrame(context, camera, type);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Cookie banners: ALWAYS the reject / necessary-only choice, never "accept".
// Tried in the page and in every child frame (some CMPs live in an iframe).
// ─────────────────────────────────────────────────────────────────────────────
const REJECT_SELECTORS = [
  '#CybotCookiebotDialogBodyButtonDecline', // Cookiebot (EarthCam): "Deny"
  '#onetrust-reject-all-handler',
  '.fc-cta-do-not-consent', // Google Funding Choices: "Do not consent"
  'button:has-text("Reject all")',
  'button:has-text("Reject All")',
  'button:has-text("Only necessary")',
  'button:has-text("Necessary only")',
  'button:has-text("Use necessary cookies only")',
  'button:has-text("Do not consent")',
  'button:has-text("Deny")',
  'button:has-text("Decline")',
  '[aria-label="Reject all"]',
];

async function dismissConsent(page: Page): Promise<void> {
  for (const frame of page.frames()) {
    for (const sel of REJECT_SELECTORS) {
      const btn = frame.locator(sel).first();
      if (await btn.isVisible({ timeout: 300 }).catch(() => false)) {
        await btn.click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(500);
        break;
      }
    }
  }
}

// Known things that sit on top of the picture and are not part of it.
const HIDE_CSS = `
  /* Google anchor / vignette ads (seen once over the Venice player, 2026-12-12) */
  ins.adsbygoogle[data-anchor-status], ins.adsbygoogle[data-anchor-shown],
  ins.adsbygoogle[data-vignette-loaded] { display: none !important; }
  /* EarthCam's "Trending Cams" strip across the top of the video */
  .selectorArea { display: none !important; }
`;

// Safety net for anything still floating over the player (newsletter popups,
// sticky ad bars, chat bubbles): hide fixed/sticky elements that overlap the
// target and are not part of it. Hidden, not clicked, so nothing is consented
// to. display:none rather than visibility:hidden, because a child that sets
// visibility:visible would show through a hidden parent.
async function hideOverlays(target: Locator): Promise<void> {
  await target.page().addStyleTag({ content: HIDE_CSS }).catch(() => {});
  await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    for (const node of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      if (node === el || node.contains(el) || el.contains(node)) continue;
      const pos = getComputedStyle(node).position;
      if (pos !== 'fixed' && pos !== 'sticky') continue;
      const b = node.getBoundingClientRect();
      const overlaps = b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom;
      if (overlaps) node.style.setProperty('display', 'none', 'important');
    }
  }).catch(() => {});
}

async function shoot(target: Locator, type: ImageType): Promise<Buffer> {
  await target.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
  await hideOverlays(target);
  await target.page().waitForTimeout(300);
  return target.screenshot({ type, ...(type === 'jpeg' ? { quality: 80 } : {}), timeout: 15000 });
}

// True once the video is genuinely rendering frames. A visible <video> can be a
// black box or a spinner; currentTime advancing is the proof.
async function waitForPlaying(video: Locator, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await video
      .evaluate((v: HTMLVideoElement) => !v.paused && v.readyState >= 3 && v.currentTime > 1 && v.videoWidth > 0)
      .catch(() => false);
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function forcePlay(video: Locator): Promise<void> {
  await video
    .evaluate((v: HTMLVideoElement) => {
      v.muted = true;
      if (v.paused) void v.play().catch(() => {});
    })
    .catch(() => {});
}

// ─────────────────────────────────────────────────────────────────────────────
// SkylineWebcams
// ─────────────────────────────────────────────────────────────────────────────
async function snapshotSkyline(context: BrowserContext, camera: Camera, type: ImageType): Promise<Buffer> {
  const step = stepper(camera.id);
  const page = await context.newPage();
  await page.goto(camera.url, { waitUntil: 'domcontentloaded', timeout: 40000 });
  step('page loaded');
  await page.waitForTimeout(3000);
  await dismissConsent(page);
  step('consent handled');

  // Kind 1: the cam is a YouTube stream embedded in iframe#live.
  const liveSrc = await page.locator('iframe#live').first().getAttribute('src', { timeout: 2000 }).catch(() => null);
  const ytId = liveSrc?.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})/)?.[1];
  if (ytId && ytId !== 'live_stream') {
    return captureYouTubeEmbed(context, camera, ytId, new URL(camera.url).origin + '/', type);
  }

  // Kind 2: Skyline's own player. The <video> exists before playback but often
  // has no source until the poster is clicked, the way a viewer would start it.
  // ⚠️ Click ONLY a paused player: with the autoplay flag the stream sometimes
  // starts by itself, and a click on a PLAYING Clappr player pauses it. Seen
  // 2026-12-12 on Saas-Fee: "playing" the instant after the click, and one
  // earlier run that stalled to the 75 s timeout.
  const video = page.locator('video').first();
  await video.waitFor({ state: 'attached', timeout: 15000 }).catch(() => {
    throw new Error('no player found on the page (layout may have changed, or the cam is offline)');
  });
  const isPaused = () => video.evaluate((v: HTMLVideoElement) => v.paused).catch(() => true);
  if (await isPaused()) {
    const box = await video.boundingBox();
    if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    step('clicked play');
  } else {
    step('already playing, no click');
  }

  let playing = await waitForPlaying(video, 20000);
  step(`playing=${playing}`);
  if (!playing) {
    // Covers the case where a click landed on a player that had just started.
    await forcePlay(video);
    playing = await waitForPlaying(video, 10000);
    step(`after forcePlay playing=${playing}`);
  }
  if (!playing) {
    const status = await page.evaluate(() => document.body.innerText.match(/temporarily not live|not available|offline/i)?.[0] ?? null);
    throw new Error(status ? `the site says the cam is "${status}"` : 'the stream never started playing');
  }
  await page.waitForTimeout(camera.bufferMs ?? 3000);
  const shot = await shoot(video, type);
  step('screenshot taken');
  return shot;
}

// ─────────────────────────────────────────────────────────────────────────────
// EarthCam
// ─────────────────────────────────────────────────────────────────────────────
async function snapshotEarthCam(context: BrowserContext, camera: Camera, type: ImageType): Promise<Buffer> {
  const page = await context.newPage();
  await page.goto(camera.url, { waitUntil: 'domcontentloaded', timeout: 40000 });
  await page.waitForTimeout(3000);
  await dismissConsent(page);

  const video = page.locator('video.vjs-tech').first();
  await video.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {
    throw new Error('no EarthCam player appeared');
  });

  // Pre-roll ads (video.js IMA) play in the same player. Wait them out.
  const adDeadline = Date.now() + 40000;
  while (Date.now() < adDeadline) {
    const ad = await page.evaluate(() => !!document.querySelector('.vjs-ad-playing, .vjs-ad-loading')).catch(() => false);
    if (!ad) break;
    await page.waitForTimeout(1000);
  }

  let playing = await waitForPlaying(video, 15000);
  if (!playing) {
    await forcePlay(video);
    playing = await waitForPlaying(video, 10000);
  }
  if (!playing) throw new Error('the EarthCam stream never started playing');
  await page.waitForTimeout(camera.bufferMs ?? 3000);
  return shoot(video, type);
}

// ─────────────────────────────────────────────────────────────────────────────
// YouTube: a channel's /live page, or a known embed id
// ─────────────────────────────────────────────────────────────────────────────
async function waitOutYouTubeAd(page: Page): Promise<void> {
  const deadline = Date.now() + 40000;
  while (Date.now() < deadline) {
    const ad = await page
      .evaluate(() => !!document.querySelector('.html5-video-player.ad-showing, .html5-video-player.ad-interrupting'))
      .catch(() => false);
    if (!ad) return;
    await page
      .locator('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern')
      .first()
      .click({ timeout: 800 })
      .catch(() => {});
    await page.waitForTimeout(1000);
  }
}

async function youtubeBlocker(page: Page): Promise<string | null> {
  return page
    .evaluate(() => {
      const t = document.body.innerText;
      const m = t.match(/Sign in to confirm you.re not a bot|This live event will begin|This video is unavailable|Video unavailable|An error occurred/i);
      return m ? m[0] : null;
    })
    .catch(() => null);
}

// ⚠️ MEASURED 2026-12-12: from Railway's datacenter IP the YouTube WATCH page
// refuses to play ("Sign in to confirm you're not a bot"), while EMBEDS play
// fine from the same server. So: read the id of whatever is live NOW off the
// /live page (the canonical link survives the bot wall), then capture through
// the muted embed. The watch-page player is only a fallback, and it is what
// works on a home connection.
async function snapshotYouTubeLive(context: BrowserContext, camera: Camera, type: ImageType): Promise<Buffer> {
  const step = stepper(camera.id);

  // A camera listed by its fixed watch?v= address needs no lookup: go straight
  // to the embed. Loading the watch page first fails from Railway (bot wall,
  // see above), and with a fixed id there is nothing to read off it anyway.
  // Measured 2026-12-19 with Shibuya: watch page from Railway → "no YouTube
  // player appeared", although the stream was live.
  const fixedId = camera.url.match(/[?&]v=([\w-]{6,})/)?.[1];
  if (fixedId) {
    step(`fixed id: ${fixedId}`);
    return captureYouTubeEmbed(context, camera, fixedId, camera.embedReferer ?? 'https://www.youtube.com/', type);
  }

  const page = await context.newPage();
  await page.goto(camera.url, { waitUntil: 'domcontentloaded', timeout: 40000 });
  await page.waitForTimeout(3000);
  await dismissConsent(page);

  const liveId = await page
    .evaluate(() => {
      const fromUrl = (u: string | null | undefined) => u?.match(/[?&]v=([\w-]{6,})/)?.[1] ?? null;
      const w = window as unknown as { ytInitialPlayerResponse?: { videoDetails?: { videoId?: string } } };
      return (
        fromUrl(document.querySelector<HTMLLinkElement>('link[rel=canonical]')?.href) ??
        fromUrl(document.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.content) ??
        w.ytInitialPlayerResponse?.videoDetails?.videoId ??
        fromUrl(location.href)
      );
    })
    .catch(() => null);
  step(`live id: ${liveId ?? 'none'}`);

  let embedError: string | null = null;
  if (liveId) {
    try {
      return await captureYouTubeEmbed(context, camera, liveId, camera.embedReferer ?? new URL(camera.url).origin + '/', type);
    } catch (err) {
      embedError = err instanceof Error ? err.message : String(err);
      step(`embed failed: ${embedError}`);
    }
  }

  const video = page.locator('video.html5-main-video, #movie_player video').first();
  await video.waitFor({ state: 'attached', timeout: 20000 }).catch(async () => {
    const why = await youtubeBlocker(page);
    throw new Error(why ? `YouTube says: "${why}"` : 'no YouTube player appeared (the channel may not be live right now)');
  });

  await waitOutYouTubeAd(page);
  // The /live page does not reliably autoplay headless. Only act on a PAUSED
  // player: a click on a playing YouTube video would pause it.
  const paused = await video.evaluate((v: HTMLVideoElement) => v.paused).catch(() => true);
  if (paused) {
    await page.locator('.ytp-large-play-button, .ytp-play-button').first().click({ timeout: 3000 }).catch(() => {});
    await forcePlay(video);
  }
  await waitOutYouTubeAd(page);

  if (!(await waitForPlaying(video, 25000))) {
    const why = await youtubeBlocker(page);
    const watch = why ? `YouTube says: "${why}"` : 'the live stream never started playing';
    throw new Error(embedError ? `embed: ${embedError}; watch page: ${watch}` : watch);
  }
  await ensureLiveEnd(page, video, camera);
  await page.waitForTimeout(camera.bufferMs ?? 4000);
  youtubeFrameAge.set(camera.id, await readFrameAge(page));
  // Screenshot the player box (video plus its letterboxing), not the whole page.
  const player = page.locator('#movie_player').first();
  return shoot((await player.count()) ? player : video, type);
}

// ⚠️ MEASURED 2026-12-19: YouTube now answers "Sign in to confirm you're not a
// bot" to Railway's datacenter address even inside the EMBED (on 12 Dec embeds
// still played). Control: the ISS cam, whose code had not changed, failed the
// same way. So when YOUTUBE_CDP_URL is set, YouTube embeds are captured in a
// remote browser on a home-style address instead: a Bright Data Browser API
// endpoint (wss://...@brd.superproxy.io:9222). It is billed per GB of traffic,
// so ONLY the YouTube embed goes through it, and every remote capture logs how
// many MB it moved. Unset (e.g. on a home computer), nothing changes.
// A URL never contains whitespace, so strip any that came in with a paste (a
// space after the colon broke the first real setup on 19 Dec: "wrong_password").
const YOUTUBE_CDP_URL = (process.env.YOUTUBE_CDP_URL ?? '').replace(/\s+/g, '');

// Playwright puts the full endpoint, password included, into its error messages.
// Those messages reach the logs AND the client (take_snapshot returns the reason).
// So every error from the remote path passes through this first. Learned 19 Dec,
// when a failed connect printed the password into a test's output and the log.
function hideCredentials(text: string): string {
  return text.replace(/(wss?:\/\/)[^@\s/]+@/gi, '$1<credentials hidden>@');
}

// ── YouTube: is this frame from NOW? ──
// ⚠️ MEASURED 2026-12-24 on Miyakojima: YouTube keeps the last 12 hours of a live
// stream, and a paused player that is started by us can begin at the OLD end of
// that window. The card said "live, full daylight" over a pitch-dark picture.
// "Playing" is not "live". So: ask the player when the frame was sent, jump to
// the live end if it is old, and refuse to return a picture that is still old.
const MAX_FRAME_AGE_S = 120;

// Age in seconds of the last YouTube frame per camera; null = the player would
// not say. Not set for cams that are not YouTube.
export const youtubeFrameAge = new Map<string, number | null>();

async function readFrameAge(page: Page): Promise<number | null> {
  return page
    .evaluate(() => {
      const m = document.querySelector('#movie_player') as unknown as {
        getProgressState?: () => { ingestionTime?: number };
      } | null;
      const sent = m?.getProgressState?.()?.ingestionTime;
      return sent ? Date.now() / 1000 - sent : null;
    })
    .catch(() => null);
}

async function ensureLiveEnd(page: Page, video: Locator, camera: Camera): Promise<void> {
  let age = await readFrameAge(page);
  console.error(`[${camera.id}] youtube frame age: ${age === null ? 'unknown' : age.toFixed(0) + ' s'}`);
  if (age !== null && age <= MAX_FRAME_AGE_S) return;
  // Also when the age is unknown: jumping to the live end is harmless.
  for (let attempt = 0; attempt < 2; attempt++) {
    await page
      .evaluate(() => {
        const m = document.querySelector('#movie_player') as unknown as { seekToLiveHead?: () => void } | null;
        m?.seekToLiveHead?.();
      })
      .catch(() => {});
    await page.waitForTimeout(4000);
    await forcePlay(video);
    await waitForPlaying(video, 15000);
    age = await readFrameAge(page);
    console.error(`[${camera.id}] after jump to live: ${age === null ? 'unknown' : age.toFixed(0) + ' s'}`);
    if (age !== null && age <= MAX_FRAME_AGE_S) return;
  }
  if (age !== null) {
    throw new Error(`the picture is ${(age / 3600).toFixed(1)} hours old and the player would not go to the live end`);
  }
}

// Load the embed directly, muted, with the cam page as referer: autoplay is only
// allowed when muted, and some embeds are restricted to the host's domain.
async function captureYouTubeEmbed(
  context: BrowserContext,
  camera: Camera,
  videoId: string,
  referer: string,
  type: ImageType,
): Promise<Buffer> {
  if (YOUTUBE_CDP_URL) return captureYouTubeEmbedRemote(camera, videoId, referer, type);
  const page = await context.newPage();
  return playEmbedAndShoot(page, camera, videoId, referer, type);
}

async function captureYouTubeEmbedRemote(
  camera: Camera,
  videoId: string,
  referer: string,
  type: ImageType,
): Promise<Buffer> {
  const t0 = Date.now();
  let bytes = 0;
  const remote = await chromium.connectOverCDP(YOUTUBE_CDP_URL, { timeout: 30000 }).catch((err: unknown) => {
    throw new Error(hideCredentials(err instanceof Error ? err.message : String(err)));
  });
  try {
    const page = await remote.newPage();
    // Count what the session moves, so the cost per snapshot is visible in the logs.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    cdp.on('Network.loadingFinished', (e: { encodedDataLength: number }) => {
      bytes += e.encodedDataLength;
    });
    // Bright Data's remote browser forbids overriding the referer header
    // ("Overriding referer headers forbidden", 19 Dec), so pass none there.
    return await playEmbedAndShoot(page, camera, videoId, null, type);
  } catch (err) {
    throw new Error(hideCredentials(err instanceof Error ? err.message : String(err)));
  } finally {
    // Closing ends the remote session, which ends the billing.
    await remote.close().catch(() => {});
    console.log(
      `[${camera.id}] youtube via remote browser: ${(bytes / 1e6).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s`,
    );
  }
}

async function playEmbedAndShoot(
  page: Page,
  camera: Camera,
  videoId: string,
  referer: string | null,
  type: ImageType,
): Promise<Buffer> {
  if (referer) await page.setExtraHTTPHeaders({ referer });
  await page.goto(`https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1&controls=0`, {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  const video = page.locator('video').first();
  await video.waitFor({ state: 'attached', timeout: 20000 }).catch(async () => {
    const why = await youtubeBlocker(page);
    throw new Error(why ? `YouTube says: "${why}"` : 'the YouTube player did not load');
  });
  await page.waitForTimeout(2000);
  const paused = await video.evaluate((v: HTMLVideoElement) => v.paused).catch(() => true);
  if (paused) {
    await page.locator('.ytp-large-play-button').first().click({ timeout: 3000 }).catch(() => {});
    await forcePlay(video);
  }
  await waitOutYouTubeAd(page);
  if (!(await waitForPlaying(video, 25000))) {
    const why = await youtubeBlocker(page);
    throw new Error(why ? `YouTube says: "${why}"` : 'the stream never started playing (it may be offline right now)');
  }
  await ensureLiveEnd(page, video, camera);
  await page.waitForTimeout(camera.bufferMs ?? 4000);
  youtubeFrameAge.set(camera.id, await readFrameAge(page));
  return shoot(video, type);
}

// ─────────────────────────────────────────────────────────────────────────────
// Still frame inside a viewer iframe (Lights Over Lapland)
// ─────────────────────────────────────────────────────────────────────────────
async function snapshotStillFrame(context: BrowserContext, camera: Camera, type: ImageType): Promise<Buffer> {
  if (!camera.frameSrc) throw new Error(`camera ${camera.id} has no frameSrc pattern`);
  const page = await context.newPage();
  await page.goto(camera.url, { waitUntil: 'domcontentloaded', timeout: 40000 });

  // Read the viewer's address off the page (never baked in), then open it on its
  // own: no cookie banner, no newsletter popup, just the picture.
  const pattern = camera.frameSrc;
  let viewerUrl: string | null = null;
  const deadline = Date.now() + 15000;
  while (!viewerUrl && Date.now() < deadline) {
    viewerUrl = await page
      .evaluate((src) => {
        const re = new RegExp(src);
        return [...document.querySelectorAll('iframe')].map((f) => f.src).find((s) => re.test(s)) ?? null;
      }, pattern.source)
      .catch(() => null);
    if (!viewerUrl) await page.waitForTimeout(1000);
  }
  if (!viewerUrl) throw new Error('could not find the camera viewer on the page (layout may have changed)');
  await page.close();

  const viewer = await context.newPage();
  await viewer.goto(viewerUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  // The largest loaded image on the viewer is the current photo.
  await viewer
    .waitForFunction(() => [...document.querySelectorAll('img')].some((i) => i.complete && i.naturalWidth >= 800), null, {
      timeout: 20000,
    })
    .catch(() => {
      throw new Error('the camera photo did not load');
    });
  const handle = await viewer.evaluateHandle(() =>
    [...document.querySelectorAll('img')].filter((i) => i.naturalWidth >= 800).sort((a, b) => b.naturalWidth - a.naturalWidth)[0],
  );
  const el = handle.asElement();
  if (!el) throw new Error('the camera photo did not load');
  await viewer.waitForTimeout(camera.bufferMs ?? 1000);
  return el.screenshot({ type, ...(type === 'jpeg' ? { quality: 85 } : {}), timeout: 15000 });
}
