// Local time and "is it light there?" for a camera, computed fresh on every call.
//
// Nothing here is a stored string. A note that ASSERTS the moment ("it's night in
// Tokyo") goes stale silently and keeps its confident tone. A note that DERIVES it
// from the clock and the coordinates cannot. That lesson came from the animal-cam
// server this project is modelled on.

const RAD = Math.PI / 180;

// Solar elevation in degrees (NOAA-style low-precision formula, good to about a
// degree, which is plenty for "daylight or dark?").
export function solarElevation(date: Date, lat: number, lon: number): number {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmstHours = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = (gmstHours * 15 + lon) * RAD - ra;
  const latR = lat * RAD;
  const sinEl = Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(ha);
  return Math.asin(Math.max(-1, Math.min(1, sinEl))) / RAD;
}

export function localTime(timeZone: string, now = new Date()): string {
  const when = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(now);
  const offset =
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(now)
      .find((p) => p.type === 'timeZoneName')?.value ?? '';
  return `${when} (${offset.replace('GMT', 'UTC') || 'UTC'})`;
}

// The sun's sunrise/sunset threshold: its centre at -0.83° (refraction plus the
// sun's own radius). Above it at some point today = the sun rises today.
const HORIZON = -0.83;

// Highest and lowest sun over the 24 hours around `now`, sampled every 10 min.
// Far enough north or south, the highest can stay under the horizon (polar
// night) or the lowest can stay over it (midnight sun). Without this check the
// card at Abisko said "sunrise soon" on the solstice, when no sunrise comes.
// Caught by Orion, 2026-12-21. Near the first and last days of polar night the
// low-precision formula above can be a day out.
export function dayExtremes(lat: number, lon: number, now = new Date()): { max: number; min: number } {
  let max = -90;
  let min = 90;
  for (let m = -720; m <= 720; m += 10) {
    const e = solarElevation(new Date(now.getTime() + m * 60000), lat, lon);
    if (e > max) max = e;
    if (e < min) min = e;
  }
  return { max, min };
}

// "Will the picture be bright, glowing, or dark?" A short form for the camera
// list and a fuller sentence for the snapshot card.
export function daylightHint(lat: number, lon: number, now = new Date()): { short: string; long: string } {
  const el = solarElevation(now, lat, lon);
  const later = solarElevation(new Date(now.getTime() + 20 * 60000), lat, lon);
  const rising = later > el;
  const deg = `sun ${el >= 0 ? '+' : ''}${el.toFixed(0)}°`;
  const make = (short: string, extra: string) => ({ short: `${short} (${deg})`, long: `${short} (${deg}). ${extra}` });
  const { max, min } = dayExtremes(lat, lon, now);

  if (max < HORIZON) {
    if (el >= -12) return make('🌌 polar-night twilight', 'Polar night: the sun does not rise today, so this is about as light as it gets.');
    return make('🌙 polar night', 'Polar night: the sun does not rise today. Expect lights, or a black frame where there are none.');
  }
  if (min > HORIZON && el < 10) return make('🌞 midnight sun, low in the sky', 'The sun does not set here today. Low golden light.');

  if (el >= 10) return make('☀️ daylight', 'Full daylight there now.');
  if (el >= 0) return rising
    ? make('🌅 just after sunrise', 'Low golden light.')
    : make('🌇 sun going down', 'Golden hour, sunset soon.');
  if (el >= -6) return rising
    ? make('🌄 dawn twilight', 'Sky brightening, sunrise soon.')
    : make('🌆 dusk twilight', 'Last light, city lights coming on.');
  if (el >= -12) return rising
    ? make('🌌 early dawn, mostly dark', 'Only a faint glow on the horizon.')
    : make('🌌 late dusk, mostly dark', 'Only a faint glow on the horizon.');
  return make('🌙 night', 'Dark there: expect lights, or a black frame where there are none.');
}
