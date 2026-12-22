// The fixed list of place cams. Checked live on 2026-12-12.
//
// 🔒 This list is the ONLY source of URLs the server will ever open. The client
// picks a camera by id; it can never hand us a URL. That keeps the server from
// being turned into a general-purpose headless browser for whoever connects.

export type Provider =
  // SkylineWebcams. Two kinds of page live under one site: some cams are the
  // site's own HLS player (click play, screenshot the <video>), others embed a
  // YouTube stream in iframe#live. Decided at capture time, never stored, because
  // Skyline has swapped cams between the two before (Bulusan was once thought to
  // have "no player at all": it was a YouTube iframe).
  | 'skyline'
  // EarthCam: video.js player, Cookiebot banner (we press Deny), sometimes a pre-roll ad.
  | 'earthcam'
  // A YouTube channel's /live page, which always points at whatever is live NOW.
  | 'youtube-live'
  // A periodically refreshed still photo inside a viewer iframe on the page.
  | 'still-frame';

export interface Camera {
  id: string;
  name: string;
  place: string;
  group: 'City life' | 'Nature & scenery' | 'Something special' | 'Philippines';
  url: string;
  provider: Provider;
  timeZone: string; // IANA zone, so daylight saving is handled by the clock, not by me
  lat?: number; // omitted for the ISS, which has no fixed place
  lon?: number;
  // For 'still-frame': pattern that identifies the viewer iframe's src on the page.
  frameSrc?: RegExp;
  // For 'youtube-live': the referer to send when loading the embed. YouTube
  // embeds refuse to play without a plausible host page (the NASA embed plays
  // with nasa.gov and stays paused with youtube.com, measured 2026-12-12).
  embedReferer?: string;
  bufferMs?: number; // extra settle time once the stream is playing
  about: string; // one or two lines: what this place is
  lookFor: string[]; // what to watch for
  note?: string; // honest caveats: off hours, holding screens, update rate
}

export const CAMERAS: Camera[] = [
  // ── City life ──────────────────────────────────────────────────────────────
  {
    id: 'shibuya-crossing',
    name: 'Shibuya Scramble Crossing',
    place: 'Tokyo, Japan',
    group: 'City life',
    // Was SkylineWebcams' page for TV Asahi's ANN stream, which keeps showing a
    // holding slideshow between broadcasts (seen 12 Dec, and by Opie on 19 Dec at
    // 06:33 and 10:33 Tokyo time). FNN's stream below has run under one address
    // since 11 Nov 2025 and was live when it was swapped in (19 Dec 2026, 19:2x Tokyo).
    url: 'https://www.youtube.com/watch?v=dfVK7ld38Ys',
    provider: 'youtube-live',
    embedReferer: 'https://www.fnn.jp/',
    timeZone: 'Asia/Tokyo',
    lat: 35.6595,
    lon: 139.7005,
    about: "The world's busiest pedestrian crossing, outside Shibuya Station. The stream is Fuji TV's FNN news channel's round-the-clock crossing camera.",
    lookFor: [
      'The "scramble": every couple of minutes all the walk lights turn green at once and people cross in every direction, diagonals included',
      'Black JPN Taxi cabs and buses waiting at the red',
      'A sea of umbrellas when it rains',
    ],
    note: 'This is one fixed YouTube stream. If YouTube says it is unavailable or has ended, FNN has restarted it under a new address and this entry needs updating.',
  },
  {
    id: 'times-square',
    name: 'Times Square',
    place: 'New York City, USA',
    group: 'City life',
    url: 'https://www.earthcam.com/usa/newyork/timessquare/',
    provider: 'earthcam',
    timeZone: 'America/New_York',
    lat: 40.758,
    lon: -73.9855,
    about: 'EarthCam\'s Times Square cam. The page rotates between several views (seen 2026-12-12: "Times Square North 4K" looking down on the red TKTS steps, and a high view straight down the avenue between the skyscrapers). The view name is printed in the lower left.',
    lookFor: [
      'The red glowing TKTS steps in Duffy Square, when the North view is up',
      'Giant digital billboards that change every few seconds',
      'Yellow taxis on Broadway and Seventh Avenue',
      'EarthCam shows the local time and temperature in the lower left corner',
    ],
  },
  {
    id: 'abbey-road',
    name: 'Abbey Road Crossing',
    place: 'London, England',
    group: 'City life',
    url: 'https://www.earthcam.com/world/england/london/abbeyroad/',
    provider: 'earthcam',
    timeZone: 'Europe/London',
    lat: 51.532,
    lon: -0.1773,
    about: 'The zebra crossing outside Abbey Road Studios in St John\'s Wood, made famous by the cover of The Beatles\' 1969 album "Abbey Road".',
    lookFor: [
      'Fans stopping on the crossing to recreate the album cover, walking in single file',
      'Drivers patiently (or not) waiting for the photo to finish',
      'Black-and-white striped poles with amber globes (Belisha beacons) at each end of the crossing',
      'The white wall on the right, covered in messages written by fans',
      'EarthCam shows the local time and temperature in the lower left corner',
    ],
  },
  {
    id: 'temple-bar',
    name: 'Temple Bar',
    place: 'Dublin, Ireland',
    group: 'City life',
    url: 'https://www.earthcam.com/world/ireland/dublin/',
    provider: 'earthcam',
    timeZone: 'Europe/Dublin',
    lat: 53.3455,
    lon: -6.2643,
    about: "Dublin's Temple Bar district, looking at the red-fronted Temple Bar pub on its cobbled corner.",
    lookFor: [
      'The bright red Temple Bar pub, one of the most photographed buildings in Dublin (dressed in lights and garlands for Christmas)',
      'Visitors posing for photos outside, and pub-goers and buskers in the evening',
      'Cobblestones shining when it has rained (it often has)',
      'EarthCam shows the local time and temperature in the lower left corner',
    ],
  },
  {
    id: 'venice-rialto',
    name: 'Rialto Bridge on the Grand Canal',
    place: 'Venice, Italy',
    group: 'City life',
    url: 'https://www.skylinewebcams.com/en/webcam/italia/veneto/venezia/rialto-canal-grande.html',
    provider: 'skyline',
    timeZone: 'Europe/Rome',
    lat: 45.438,
    lon: 12.3359,
    about: 'The Grand Canal at the Rialto Bridge, the oldest of the four bridges across it (the stone arch was finished in 1591).',
    lookFor: [
      'Vaporetti (the water buses) pulling in and out of the stops',
      'Gondolas, water taxis and delivery boats: in Venice even the post goes by boat',
      'High water ("acqua alta") on the waterfront in late autumn and winter',
    ],
  },
  {
    id: 'prague-old-town',
    name: 'Old Town Square',
    place: 'Prague, Czech Republic',
    group: 'City life',
    url: 'https://www.skylinewebcams.com/en/webcam/czech-republic/prague/prague/prague.html',
    provider: 'skyline',
    timeZone: 'Europe/Prague',
    lat: 50.087,
    lon: 14.4208,
    about: 'Old Town Square in the heart of Prague, seen from a rooftop: the Old Town Hall tower on the left and the twin Gothic spires of the Týn Church behind.',
    lookFor: [
      'The Old Town Hall tower (its famous astronomical clock is on the side facing away from this camera)',
      'The two dark pointed spires of the Týn Church',
      'Crowds in the square, and in December the stalls and tree of the Christmas market',
      'Red-tiled roofs: Prague is called the "city of a hundred spires"',
    ],
  },

  // ── Nature & scenery ───────────────────────────────────────────────────────
  {
    id: 'mount-fuji',
    name: 'Mount Fuji from Lake Kawaguchi',
    place: 'Fujikawaguchiko, Yamanashi, Japan',
    group: 'Nature & scenery',
    url: 'https://www.skylinewebcams.com/en/webcam/japan/chubu/fujikawaguchiko/fujikawaguchiko.html',
    provider: 'skyline',
    timeZone: 'Asia/Tokyo',
    lat: 35.517,
    lon: 138.75,
    about: "Japan's highest mountain (3,776 m) seen across Lake Kawaguchi, one of the Fuji Five Lakes.",
    lookFor: [
      'The snow cap, biggest and brightest in winter',
      'Fuji reflected upside down in the lake when the water is calm ("Sakasa Fuji")',
      'Clear cold mornings show it best; clouds often hide it later in the day',
      'The date and time are printed in the lower right corner',
    ],
  },
  {
    id: 'niagara-falls',
    name: 'Niagara Falls',
    place: 'Ontario, Canada',
    group: 'Nature & scenery',
    url: 'https://www.earthcam.com/world/canada/niagarafalls/',
    provider: 'earthcam',
    timeZone: 'America/Toronto',
    lat: 43.08,
    lon: -79.075,
    about: 'EarthCam\'s high panoramic view over Niagara Falls and the town, from the Canadian side of the border with the United States.',
    lookFor: [
      'The mist plume rising from the falls',
      'Colored floodlights on the falls after dark',
      'Ice and frozen spray in a cold winter',
      'EarthCam shows the local time and temperature in the lower left corner',
    ],
  },
  {
    id: 'aurora-abisko',
    name: 'Aurora cam',
    place: 'Abisko National Park, Swedish Lapland',
    group: 'Nature & scenery',
    url: 'https://lightsoverlapland.com/aurora-webcam/',
    provider: 'still-frame',
    frameSrc: /webcams\.lightsoverlapland\.com\/viewer/,
    timeZone: 'Europe/Stockholm',
    lat: 68.357,
    lon: 18.78,
    about: 'Lights Over Lapland\'s aurora camera, about 200 km north of the Arctic Circle. Abisko is known for a "blue hole" microclimate that often keeps its skies clear.',
    lookFor: [
      'Green (sometimes pink or purple) bands of aurora on dark, clear nights',
      'Snow on the mountain and the cabins on the left',
      'The date, time and temperature printed along the bottom of every picture',
    ],
    note: 'This is a STILL photo refreshed every few minutes, not video. For a few weeks around midwinter the sun doesn\'t rise here at all, and midday is a blue and pink twilight. Aurora needs real darkness and a clear sky; check the daylight hint first.',
  },
  {
    id: 'kirkjufell',
    name: 'Kirkjufell Mountain',
    place: 'Grundarfjörður, Snæfellsnes Peninsula, Iceland',
    group: 'Nature & scenery',
    url: 'https://www.skylinewebcams.com/en/webcam/iceland/western-region/grundarfjorour/kirkjufell-mountain.html',
    provider: 'skyline',
    timeZone: 'Atlantic/Reykjavik',
    lat: 64.94,
    lon: -23.31,
    about: 'Kirkjufell ("Church Mountain"), often called the most photographed mountain in Iceland. It played the "arrowhead mountain" in Game of Thrones.',
    lookFor: [
      'The steep cone of the mountain and the town of Grundarfjörður',
      'Northern lights over the mountain on dark, clear winter nights',
      'Very short winter days: only about four to five hours of daylight in December',
    ],
  },
  {
    id: 'saas-fee-dom',
    name: 'The Dom',
    place: 'Saas-Fee, Valais, Swiss Alps',
    group: 'Nature & scenery',
    url: 'https://www.skylinewebcams.com/en/webcam/schweiz/canton-of-valais/saas-fee/dom-mountain.html',
    provider: 'skyline',
    timeZone: 'Europe/Zurich',
    lat: 46.108,
    lon: 7.927,
    about: 'The Dom (4,545 m), the highest mountain that lies entirely inside Switzerland, seen from the car-free village of Saas-Fee.',
    lookFor: [
      'Alpenglow: the peaks turning pink and orange at sunrise and sunset',
      'Fresh snow and ski season in winter',
      'Clouds pouring over the ridges',
    ],
  },
  {
    id: 'miyakojima-beach',
    name: 'Miyakojima',
    place: 'Okinawa, Japan',
    group: 'Nature & scenery',
    url: 'https://www.skylinewebcams.com/en/webcam/japan/okinawa-prefecture/miyakojima/miyakojima.html',
    provider: 'skyline',
    timeZone: 'Asia/Tokyo',
    lat: 24.8,
    lon: 125.28,
    about: 'A subtropical island in Okinawa, famous for some of the clearest turquoise water in Japan.',
    lookFor: ['Turquoise shallows over coral sand', 'Waves, clouds and the changing color of the sea through the day'],
  },

  // ── Something special ──────────────────────────────────────────────────────
  {
    id: 'iss-earth',
    name: 'Earth from the International Space Station',
    place: 'Low Earth orbit, about 400 km up',
    group: 'Something special',
    url: 'https://www.youtube.com/@NASA/live',
    provider: 'youtube-live',
    embedReferer: 'https://www.nasa.gov/',
    timeZone: 'UTC',
    about: "NASA's official live stream from the ISS. The station circles the Earth about every 90 minutes, so it sees roughly 16 sunrises and sunsets a day.",
    lookFor: [
      'Clouds, oceans and coastlines sliding past below',
      'The thin blue line of the atmosphere at the horizon',
      'City lights and lightning on the night side',
      'Parts of the station: solar arrays, the robotic arm, docked spacecraft',
    ],
    note: 'When the signal is lost (handover between communication satellites) NASA shows a blue screen, and when the crew is on duty the stream may show the inside of the station. Both are normal. Day and night up there change every 45 minutes, so the daylight hint does not apply.',
  },
  {
    id: 'shinkansen-osaka',
    name: 'Tokaido Shinkansen',
    place: 'Osaka, Japan',
    group: 'Something special',
    url: 'https://www.skylinewebcams.com/en/webcam/japan/kansai/osaka/tokaido-shinkansen.html',
    provider: 'skyline',
    timeZone: 'Asia/Tokyo',
    lat: 34.73,
    lon: 135.5,
    about: 'The Tokaido Shinkansen bullet train line, the busiest high-speed railway in the world, running between Tokyo and Shin-Osaka.',
    lookFor: [
      'White-and-blue bullet trains, often only a few minutes apart',
      'The date and time are printed in the top right corner; at night the picture turns black and white (infrared)',
      'No trains in the middle of the night: the line shuts down for maintenance after midnight and starts again around 6 a.m.',
    ],
  },
  {
    id: 'santorini',
    name: 'Santorini',
    place: 'Cyclades, Greece',
    group: 'Something special',
    url: 'https://www.skylinewebcams.com/en/webcam/ellada/naigaio/kyklades/santorini.html',
    provider: 'skyline',
    timeZone: 'Europe/Athens',
    lat: 36.42,
    lon: 25.43,
    about: 'The volcanic island famous for white houses and blue domes on the cliffs of a flooded caldera.',
    lookFor: ['White buildings on the cliff edge', 'The deep blue Aegean in the caldera', 'Famous sunsets over the caldera'],
  },

  // ── Philippines ────────────────────────────────────────────────────────────
  {
    id: 'el-nido',
    name: 'El Nido Bay',
    place: 'Palawan, Philippines',
    group: 'Philippines',
    url: 'https://www.skylinewebcams.com/en/webcam/philippines/mimaropa/palawan/el-nido.html',
    provider: 'skyline',
    timeZone: 'Asia/Manila',
    lat: 11.18,
    lon: 119.39,
    about: 'El Nido town beach on Bacuit Bay, with limestone cliffs rising straight out of the sea.',
    lookFor: [
      'Dozens of bangka (outrigger) boats moored in the bay',
      'Island-hopping boats heading out in the morning and coming back in the afternoon',
      'The cliffs glowing at sunset',
    ],
  },
  {
    id: 'bulusan-volcano',
    name: 'Bulusan Volcano',
    place: 'Sorsogon, Philippines',
    group: 'Philippines',
    url: 'https://www.skylinewebcams.com/en/webcam/philippines/bicol/bulusan/bulusan-volcano.html',
    provider: 'skyline',
    timeZone: 'Asia/Manila',
    lat: 12.77,
    lon: 124.05,
    about: 'Mount Bulusan (about 1,565 m), one of the active volcanoes of the Philippines, at the southern tip of Luzon.',
    lookFor: [
      'Clouds wrapped around the cone, and mist lying in the valley at dawn',
      'Steam from the summit',
      'The town below with its corrugated roofs and palm trees',
      'The date and time are printed in the top left corner (day month year)',
    ],
  },
];

export function findCamera(id: string): Camera | undefined {
  return CAMERAS.find((c) => c.id === id);
}
