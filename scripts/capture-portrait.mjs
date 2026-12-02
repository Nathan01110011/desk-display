import { chromium } from '/tmp/pi-portrait-preview/node_modules/playwright/index.mjs';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, timezoneId: 'America/Chicago' });
const now = Date.now();
const events = [
  { summary: 'Current security sync', start: new Date(now - 600000).toISOString(), end: new Date(now + 1800000).toISOString(), isAllDay: false },
  { summary: 'Portrait layout calendar review', start: new Date(now + 3600000).toISOString(), end: new Date(now + 5400000).toISOString(), isAllDay: false },
  { summary: 'Security engineering standup', start: new Date(now + 7200000).toISOString(), end: new Date(now + 9000000).toISOString(), isAllDay: false },
  { summary: 'Threat hunting sync', start: new Date(now + 10800000).toISOString(), end: new Date(now + 12600000).toISOString(), isAllDay: false },
  { summary: 'Afternoon review', start: new Date(now + 14400000).toISOString(), end: new Date(now + 16200000).toISOString(), isAllDay: false },
];
const forecast = Array.from({ length: 40 }, (_, i) => {
  const day = new Date(now + i * 3 * 3600000);
  return {
    date: day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
    time: day.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
    temp: 73 + (i % 7),
    condition: 'Clear',
    icon: '01d',
  };
});
const weather = { temp: 74, condition: 'Clear', location: 'Austin', icon: '01d', timezone: -21600, unit: 'F', forecast };
let musicEnabled = false;
const music = {
  isPlaying: true,
  title: "It's All Coming Back to Me Now",
  artist: 'Meat Loaf, Marion Raven',
  album: 'Test album',
  albumImageUrl: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="160" height="160"%3E%3Crect width="160" height="160" fill="%23345b7e"/%3E%3C/svg%3E',
  progressMs: 86000,
  durationMs: 156000,
};
await page.route('**/api/spotify/now-playing', route => route.fulfill({
  json: musicEnabled ? music : { ...music, isPlaying: false, title: '' },
}));
await page.route('**/api/calendar?range=all', route => route.fulfill({ json: events }));
await page.route('**/api/personal-calendar?*', route => route.fulfill({ json: [] }));
await page.route('**/api/weather*', route => route.fulfill({ json: weather }));
await page.route('**/api/sports', route => route.fulfill({ json: [] }));

const sportsTestNames = [
  'Manchester United', 'Northern Ireland', 'Rangers', 'Austin FC',
  'Linfield', 'Celtic', 'Ulster', 'Ireland', 'Leinster', 'Connacht',
  'New York Giants', 'New England Patriots', 'Dallas Cowboys', 'Green Bay Packers',
];
const sportsTestTeams = sportsTestNames.map((name, index) => {
  const sport = index < 6 ? 'soccer' : index < 10 ? 'rugby' : 'football';
  const leagueId = sport === 'soccer' ? 'eng.1' : sport === 'rugby' ? '270557' : 'nfl';
  return { id: 'fixture-' + index, name, sport, leagueId };
});
const sportsTestLeagues = [
  { sport: 'soccer', id: 'eng.1', name: 'Premier League' },
  { sport: 'rugby', id: '270557', name: 'United Rugby Championship' },
  { sport: 'football', id: 'nfl', name: 'NFL' },
];
await page.route('**/api/sports/config', route => route.fulfill({
  json: {
    config: { teams: sportsTestTeams, leagues: sportsTestLeagues, daysBack: 3, daysAhead: 7 },
    leaguePresets: sportsTestLeagues,
  },
}));

await mkdir('portrait-screenshots', { recursive: true });

async function assertScreensaverNowAndLater() {
  const bar = page.locator('[data-screensaver-meeting-reminders]');
  await bar.waitFor();
  const states = await bar.locator('[data-meeting-state]').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-meeting-state')));
  if (states.join(',') !== 'now,later') {
    throw new Error('Screensaver must show both NOW and LATER when both exist: ' + JSON.stringify(states));
  }
  await bar.getByText('Current security sync', { exact: true }).waitFor();
  await bar.getByText('Portrait layout calendar review', { exact: true }).waitFor();
  const bounds = await bar.evaluate(element => {
    const outer = element.getBoundingClientRect();
    const inner = [...element.querySelectorAll('[data-meeting-state]')]
      .map(el => el.getBoundingClientRect());
    return {
      bar: { top: outer.top, bottom: outer.bottom, left: outer.left, right: outer.right },
      items: inner.map(r => ({ top: r.top, bottom: r.bottom, left: r.left, right: r.right })),
      rowHeights: [...element.querySelectorAll('[data-meeting-state]')].map(el => el.offsetHeight),
      titleSizes: [...element.querySelectorAll('[data-screensaver-meeting-title]')].map(el => Number.parseFloat(getComputedStyle(el).fontSize)),
      timeSizes: [...element.querySelectorAll('[data-screensaver-meeting-time]')].map(el => Number.parseFloat(getComputedStyle(el).fontSize)),
      layout: element.getAttribute('data-meeting-layout'),
    };
  });
  if (bounds.layout !== 'portrait' || bounds.rowHeights.some(height => height < 82) ||
      bounds.titleSizes.length !== 2 || bounds.titleSizes.some(size => size < 24) ||
      bounds.timeSizes.length !== 2 || bounds.timeSizes.some(size => size < 18)) {
    throw new Error('Screensaver meeting reminders are too small: ' + JSON.stringify(bounds));
  }
  if (bounds.items.some(r =>
    r.top < bounds.bar.top - 2 || r.bottom > bounds.bar.bottom + 2 ||
    r.left < bounds.bar.left - 2 || r.right > bounds.bar.right + 2)) {
    throw new Error('Screensaver meeting reminders must fit within their strip: ' + JSON.stringify(bounds));
  }
}

async function assertClockMusic() {
  const card = page.locator('[data-screensaver-now-playing]');
  await card.waitFor();
  await card.getByText("It's All Coming Back to Me Now", { exact: true }).waitFor();
  if (await card.locator('button').count() !== 0) {
    throw new Error('Clock music card must be view-only');
  }
  const overlap = await page.evaluate(() => {
    const card = document.querySelector('[data-screensaver-now-playing]')?.getBoundingClientRect();
    const reminder = document.querySelector('[data-screensaver-meeting-reminders]')?.getBoundingClientRect();
    if (!card || !reminder) return -1;
    return Math.max(0, Math.min(card.right, reminder.right) - Math.max(card.left, reminder.left)) *
      Math.max(0, Math.min(card.bottom, reminder.bottom) - Math.max(card.top, reminder.top));
  });
  if (overlap > 1) throw new Error('Clock music card overlaps meeting reminder: ' + overlap);
  const legibility = await card.evaluate(element => {
    const title = element.querySelector('[data-screensaver-song-title]');
    const artist = element.querySelector('[data-screensaver-song-artist]');
    return {
      style: element.getAttribute('data-music-size'),
      width: element.clientWidth,
      titleSize: title ? Number.parseFloat(getComputedStyle(title).fontSize) : 0,
      artistSize: artist ? Number.parseFloat(getComputedStyle(artist).fontSize) : 0,
    };
  });
  if (legibility.style !== 'prominent' || legibility.width < 500 ||
      legibility.titleSize < 30 || legibility.artistSize < 21) {
    throw new Error('Portrait clock music is too small to read at a distance: ' + JSON.stringify(legibility));
  }

}

async function portraitShot(name) {
  const image = await page.screenshot({ animations: 'disabled' });
  // Chromium and the OS are LANDSCAPE. Rotate the screenshot for human review,
  // exactly as if someone physically stood the Pi display on its edge.
  await sharp(image).rotate(90).png().toFile('portrait-screenshots/' + name + '.png');
}
async function backHome() {
  await page.getByRole('button', { name: 'Back to dashboard', exact: true }).first().click();
  await page.getByRole('button', { name: 'Settings', exact: true }).waitFor({ timeout: 25000 });
}
async function enter(name) {
  await page.getByRole('button', { name, exact: true }).click();
}

try {
  await page.goto('http://127.0.0.1:3000', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await enter('Settings');
  await page.getByText('Display orientation', { exact: true }).waitFor();
  await page.screenshot({ path: 'portrait-screenshots/landscape-settings.png', animations: 'disabled' });

  await enter('Rotate left');
  await page.locator('main[data-display-orientation="portrait-left"]').waitFor();
  const logical = await page.locator('main').evaluate(el => ({
    width: el.offsetWidth,
    height: el.offsetHeight,
    rotation: getComputedStyle(el).transform,
    viewport: [window.innerWidth, window.innerHeight],
  }));
  if (logical.width !== 800 || logical.height !== 1280 || logical.viewport[0] !== 1280 || logical.viewport[1] !== 800 || logical.rotation === 'none') {
    throw new Error('Portrait must rotate the app, NOT the OS/Chromium viewport: ' + JSON.stringify(logical));
  }
  await portraitShot('portrait-settings');
  await backHome();
  await page.getByText('Portrait layout calendar review').waitFor({ timeout: 15000 });
  const agenda = await page.locator('[data-portrait-agenda="expanded"]').evaluate(element => {
    const scroll = element.querySelector('.overflow-y-auto');
    if (!scroll) return null;
    const viewport = scroll.getBoundingClientRect();
    const visibleCards = [...scroll.children].filter(child => {
      const rect = child.getBoundingClientRect();
      return rect.left >= viewport.left - 2 && rect.right <= viewport.right + 2
        && rect.top >= viewport.top - 2 && rect.bottom <= viewport.bottom + 2;
    }).length;
    return { usedHeight: element.offsetHeight, screenHeight: element.closest('main').offsetHeight, visibleCards };
  });
  if (!agenda || agenda.usedHeight < agenda.screenHeight * 0.5 || agenda.visibleCards < 3) {
    throw new Error('Portrait agenda must use spare screen height and show at least three events without scrolling: ' + JSON.stringify(agenda));
  }
  await portraitShot('portrait-home');

  // The home agenda expands when nothing is active, then gives back space
  // when music appears. Verify the player, launcher and dashboard never overlap.
  musicEnabled = true;
  await page.getByText("It's All Coming Back to Me Now", { exact: true }).waitFor({ timeout: 15000 });
  await page.locator('[data-portrait-agenda="with-hero"]').waitFor();
  await page.waitForTimeout(600);
  const layout = await page.evaluate(() => {
    const get = selector => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return { x: r.x, y: r.y, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const area = (a, b) => !a || !b ? Infinity :
      Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
      Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    const calendar = document.querySelector('[data-portrait-agenda="with-hero"]');
    const frame = get('main');
    const player = get('[data-spotify-layout="portrait"]');
    const launcher = get('[data-app-launcher="portrait"]');
    const albumSize = document.querySelector('[data-spotify-layout="portrait"] img')?.parentElement?.offsetWidth ?? 0;
    const heroHeight = document.querySelector('[data-dashboard-hero="portrait"]')?.offsetHeight ?? 0;
    const controls = get('[data-spotify-layout="portrait"] button');
    const title = document.querySelector('[data-spotify-layout="portrait"] h3');
    const artist = document.querySelector('[data-spotify-layout="portrait"] p');
    const timestamps = document.querySelector('[data-spotify-layout="portrait"] .font-mono');
    const font = node => node ? Number.parseFloat(getComputedStyle(node).fontSize) : 0;
    const within = child => {
      const rect = child?.getBoundingClientRect();
      const box = document.querySelector('[data-spotify-layout="portrait"]')?.getBoundingClientRect();
      return !!rect && !!box && rect.left >= box.left - 2 && rect.right <= box.right + 2
        && rect.top >= box.top - 2 && rect.bottom <= box.bottom + 2;
    };
    const buttons = [...document.querySelectorAll('[data-app-launcher="portrait"] button')].map(e => e.getBoundingClientRect());
    const inFrame = item => item && frame && item.left >= frame.left - 2 && item.right <= frame.right + 2
      && item.top >= frame.top - 2 && item.bottom <= frame.bottom + 2;
    return {
      calendarHeight: calendar?.offsetHeight ?? 0,
      logicalHeight: document.querySelector('main')?.offsetHeight ?? 0,
      albumSize, heroHeight, player, launcher, controls,
      titleSize: font(title), artistSize: font(artist), timestampSize: font(timestamps),
      titleFits: within(title), artistFits: within(artist),
      intersects: area(player, launcher),
      overlapsCalendar: area(get('[data-portrait-agenda="with-hero"]'), player),
      fitsFrame: inFrame(player) && inFrame(launcher) && inFrame(controls),
      buttonsFit: buttons.every(b => frame && b.left >= frame.left - 2 && b.right <= frame.right + 2 && b.top >= frame.top - 2 && b.bottom <= frame.bottom + 2),
    };
  });
  if (layout.calendarHeight < layout.logicalHeight * 0.35
      || layout.calendarHeight > layout.logicalHeight * 0.5
      || layout.intersects > 1 || layout.overlapsCalendar > 1 || !layout.fitsFrame || !layout.buttonsFit
      || layout.albumSize < 168 || layout.heroHeight < 280
      || layout.titleSize < 30 || layout.artistSize < 18 || layout.timestampSize < 16
      || !layout.titleFits || !layout.artistFits) {
    throw new Error('Music player overlaps launcher or clips off-screen in portrait: ' + JSON.stringify(layout));
  }
  await portraitShot('portrait-home-music');

  await enter('Calendar');
  await page.locator('[data-calendar-orientation="portrait"]').waitFor();
  await portraitShot('portrait-calendar');
  await backHome();

  await enter('Weather');
  await page.locator('[data-weather-layout="portrait"]').waitFor();
  await portraitShot('portrait-weather');
  await backHome();

  await enter('Sports');
  await page.getByRole('heading', { name: 'Match centre', exact: true }).waitFor();
  await portraitShot('portrait-sports');
  await page.getByRole('button', { name: 'Teams', exact: true }).click();
  await page.getByRole('heading', { name: 'Your teams & leagues', exact: true }).waitFor();
  const teamList = page.getByRole('region', { name: 'followed teams and leagues' });
  await teamList.getByText('Manchester United', { exact: true }).waitFor();
  const thumb = page.getByRole('scrollbar', { name: 'Scroll followed teams and leagues' });
  await thumb.waitFor({ timeout: 10000 });
  const scrollbar = await thumb.evaluate(element => ({
    width: element.getBoundingClientRect().width,
    nativeScrollbar: getComputedStyle(element.closest('[data-sports-scroll-area]')?.querySelector('section[aria-label="followed teams and leagues"]')).scrollbarWidth,
  }));
  if (scrollbar.width < 16 || scrollbar.nativeScrollbar !== 'none') {
    throw new Error('Teams must show a touch-friendly custom scrollbar rather than the OS scrollbar: ' + JSON.stringify(scrollbar));
  }
  await portraitShot('portrait-sports-teams');
  await thumb.focus();
  await page.keyboard.press('End');
  await page.waitForFunction(() => document.querySelector('[aria-label="followed teams and leagues"]')?.scrollTop > 80);
  await thumb.focus();
  await page.keyboard.press('Home');
  await page.waitForFunction(() => document.querySelector('[aria-label="followed teams and leagues"]')?.scrollTop < 1);
  await thumb.evaluate(element => {
    element.addEventListener('pointerdown', event => { element.dataset.dragDown = [event.clientX, event.clientY, event.pointerId].join(','); });
    element.addEventListener('pointermove', event => { element.dataset.dragMove = [event.clientX, event.clientY, event.pointerId].join(','); });
  });
  const bounds = await thumb.boundingBox();
  if (!bounds) throw new Error('Custom sports scrollbar has no physical bounds');
  const px = bounds.x + bounds.width / 2;
  const py = bounds.y + bounds.height / 2;
  await page.mouse.move(px, py);
  await page.mouse.down();
  // Pi Frame is rotated left: the logical downward drag moves to the right
  // in the unchanged landscape OS pointer coordinate system.
  await page.mouse.move(px + 120, py, { steps: 8 });
  await page.mouse.up();
  const dragResult = await thumb.evaluate(element => ({
    down: element.dataset.dragDown,
    move: element.dataset.dragMove,
    scrollTop: document.querySelector('[aria-label="followed teams and leagues"]')?.scrollTop,
    orientation: element.closest('main')?.getAttribute('data-display-orientation'),
    geometry: element.getBoundingClientRect().toJSON(),
  }));
  if (!dragResult.scrollTop || dragResult.scrollTop < 60) {
    throw new Error('Rotated scrollbar drag did not scroll: ' + JSON.stringify(dragResult));
  }
  await portraitShot('portrait-sports-teams-scrolled');
  await backHome();

  await enter('Settings');
  await enter('Apps & weather');
  await page.getByText('Auto-locate', { exact: true }).click();
  await page.locator('.on-screen-keyboard').waitFor();
  await page.waitForTimeout(400); // Wait for the keyboard's zoom-in animation to finish before measuring keys.
  const keyboard = await page.locator('.on-screen-keyboard').evaluate(node => ({
    clientWidth: node.clientWidth,
    scrollWidth: node.scrollWidth,
    buttons: [...node.querySelectorAll('.keyboard-row button')].map(el => {
      return { width: el.offsetWidth, height: el.offsetHeight };
    }),
  }));
  if (keyboard.scrollWidth > keyboard.clientWidth + 1 || keyboard.buttons.some(button => button.width < 30)) {
    throw new Error('Keyboard overflows or has untouchably small keys: ' + JSON.stringify(keyboard));
  }
  await page.waitForTimeout(200);
  await portraitShot('portrait-keyboard');
  await page.getByRole('button', { name: 'Back to previous screen' }).click();
  await enter('Display');
  await enter('Analog Clock');
  await enter('Preview selected screensaver');
  await page.locator('[data-screensaver="analog"]').waitFor();
  await assertScreensaverNowAndLater();
  await assertClockMusic();
  await page.waitForTimeout(1000);
  await portraitShot('portrait-analog');
  await page.locator('[data-screensaver]').click({ position: { x: 20, y: 20 } });
  await page.locator('[data-screensaver]').waitFor({ state: 'detached' });

  await enter('Big Clock');
  await enter('Preview selected screensaver');
  await page.locator('[data-screensaver="clock"]').waitFor();
  await assertScreensaverNowAndLater();
  await assertClockMusic();
  await portraitShot('portrait-big-clock');
  await page.locator('[data-screensaver]').click({ position: { x: 20, y: 20 } });
  await page.locator('[data-screensaver]').waitFor({ state: 'detached' });

  // The animation must fill the *physically rotated* screen, with usable
  // meeting/music overlays in the taller logical layout.
  await enter('Lava Lamp');
  await enter('Preview selected screensaver');
  await page.locator('[data-screensaver="lava"][data-ambient-overlay="full"]').waitFor();
  await page.locator('[data-screensaver-now-playing]').getByText("It's All Coming Back to Me Now").waitFor();
  const ambient = await page.locator('[data-screensaver="lava"]').evaluate(root => {
    const canvas = root.querySelector('canvas');
    const canvasBox = canvas?.getBoundingClientRect();
    const rootBox = root.getBoundingClientRect();
    const musicBox = root.querySelector('[data-screensaver-now-playing]')?.getBoundingClientRect();
    const meetingBox = root.querySelector('[data-ambient-meetings]')?.getBoundingClientRect();
    const clockBox = root.querySelector('time')?.getBoundingClientRect();
    const intersects = (a, b) => a && b &&
      Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
      Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return {
      fillsScreen: !!canvasBox && Math.abs(canvasBox.width - rootBox.width) < 2 &&
        Math.abs(canvasBox.height - rootBox.height) < 2,
      canvasWidth: canvas?.width ?? 0,
      canvasHeight: canvas?.height ?? 0,
      layoutWidth: canvas?.clientWidth ?? 0,
      layoutHeight: canvas?.clientHeight ?? 0,
      layout: root.getAttribute('data-ambient-layout'),
      hasMeeting: !!meetingBox && !!root.textContent?.includes('Current security sync') &&
        !!root.textContent?.includes('Portrait layout calendar review'),
      musicOverlap: intersects(musicBox, meetingBox),
      clockOverlap: intersects(clockBox, musicBox),
      musicSize: musicBox ? root.querySelector('[data-screensaver-now-playing]')?.clientWidth : 0,
      songFont: Number.parseFloat(getComputedStyle(root.querySelector('[data-screensaver-song-title]')).fontSize),
      meetingFontSizes: [...root.querySelectorAll('[data-screensaver-meeting-title]')].map(node => Number.parseFloat(getComputedStyle(node).fontSize)),
      meetingTimeSizes: [...root.querySelectorAll('[data-screensaver-meeting-time]')].map(node => Number.parseFloat(getComputedStyle(node).fontSize)),
      meetingRowsFit: Boolean(meetingBox) && [...root.querySelectorAll('[data-meeting-state]')].every(node => {
        const rect = node.getBoundingClientRect();
        return rect.left >= meetingBox.left - 2 && rect.right <= meetingBox.right + 2 &&
          rect.top >= meetingBox.top - 2 && rect.bottom <= meetingBox.bottom + 2;
      }),
    };
  });
  if (!ambient.fillsScreen || ambient.layout !== 'portrait' ||
      ambient.layoutWidth !== 800 || ambient.layoutHeight !== 1280 ||
      ambient.canvasWidth !== ambient.layoutWidth || ambient.canvasHeight !== ambient.layoutHeight ||
      !ambient.hasMeeting || ambient.musicSize < 600 || ambient.songFont < 30 ||
      ambient.meetingFontSizes.length !== 2 || ambient.meetingFontSizes.some(size => size < 24) ||
      ambient.meetingTimeSizes.some(size => size < 18) ||
      !ambient.meetingRowsFit ||
      (ambient.musicOverlap ?? 0) > 1 || (ambient.clockOverlap ?? 0) > 1) {
    throw new Error('Portrait ambient screensaver fails full-bleed or overlay layout: ' + JSON.stringify(ambient));
  }
  await portraitShot('portrait-lava');
  await page.locator('[data-screensaver="lava"]').click({ position: { x: 20, y: 20 } });
  await page.locator('[data-screensaver="lava"]').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: /^Clean art / }).click();
  await enter('Preview selected screensaver');
  await page.locator('[data-screensaver="lava"][data-ambient-overlay="none"]').waitFor();
  if (await page.locator('[data-screensaver="lava"] [data-screensaver-now-playing]').count() ||
      await page.locator('[data-screensaver="lava"] time').count()) {
    throw new Error('Clean ambient mode must not render overlay data');
  }
  await portraitShot('portrait-lava-clean');
  await page.locator('[data-screensaver="lava"]').click({ position: { x: 20, y: 20 } });
  await page.locator('[data-screensaver="lava"]').waitFor({ state: 'detached' });

  // Capture each tall composition and assert its backing store matches the
  // logical size, not the rotated DOM bounding rectangle.
  for (const [label, slug] of [
    ['Aurora', 'aurora'],
    ['Koi Pond', 'koi'],
    ['Oscilloscope', 'oscilloscope'],
    ['Deep Space', 'space'],
  ]) {
    await enter(label);
    await enter('Preview selected screensaver');
    const root = page.locator('[data-screensaver="' + slug + '"][data-ambient-layout="portrait"]');
    await root.waitFor();
    const canvas = root.locator('canvas');
    await page.waitForFunction(() => {
      const active = document.querySelector('[data-ambient-layout="portrait"] canvas');
      return active && active.width === 800 && active.height === 1280;
    });
    const dims = await canvas.evaluate(el => [el.width, el.height, el.clientWidth, el.clientHeight]);
    if (dims.join(',') !== '800,1280,800,1280') {
      throw new Error('Incorrect portrait canvas aspect for ' + slug + ': ' + dims.join(','));
    }
    await portraitShot('portrait-' + slug + '-clean');
    await root.click({ position: { x: 20, y: 20 } });
    await root.waitFor({ state: 'detached' });
  }

  await enter('Rotate right');
  await page.locator('main[data-display-orientation="portrait-right"]').waitFor();
  await enter('Landscape');
  await page.locator('main[data-display-orientation="landscape"]').waitFor();
  // Verify emergency non-persistent override for a sideways/touch-unusable display.
  await enter('Rotate left');
  await page.goto('http://127.0.0.1:3000/?layout=landscape', { waitUntil: 'domcontentloaded' });
  await page.locator('main[data-display-orientation="landscape"]').waitFor({ timeout: 20000 });
} finally {
  await browser.close();
}
