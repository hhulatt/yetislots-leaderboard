/* Shared network leaderboards.
   From 28 December 2026 the Weekly tab shows the shared weekly board, and from
   1 January 2027 the Monthly tab shows the shared monthly board. Both come from
   harriwagers.com, so prizes and figures always match it. Until those dates this
   site behaves exactly as before. Must load before app.js. */
(() => {
  'use strict';

  const FEED = 'https://www.harriwagers.com/api/leaderboard/creators';
  const START = { weekly: '2026-12-28', monthly: '2027-01-01' };

  // On a local test server only, ?preview=YYYY-MM-DD pretends it is that day.
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const preview = local && Date.parse(new URLSearchParams(location.search).get('preview'));
  const offset = preview ? preview - Date.now() : 0;
  const live = (period) => Date.now() + offset >= Date.parse(`${START[period]}T00:00:00Z`);

  // app.js reads this to show the Weekly tab.
  window.NETWORK_WEEKLY = live('weekly');

  /* ---------- Data ------------------------------------------------------ */

  const realFetch = window.fetch.bind(window);
  const files = {
    'data/leaderboard.json': ['monthly', 'board'],
    'data/weekly.json': ['weekly', 'board'],
    'data/history/index.json': ['monthly', 'list'],
    'data/history-weekly/index.json': ['weekly', 'list'],
  };
  const reply = (body) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });

  // Shared boards that have closed, followed by this creator's own earlier ones.
  async function history(period, input, init) {
    const [own, shared] = await Promise.all([
      realFetch(input, init).then((r) => (r.ok ? r.json() : { cycles: [] })).catch(() => ({ cycles: [] })),
      realFetch(`${FEED}?period=${period}&list=1`).then((r) => (r.ok ? r.json() : { cycles: [] })).catch(() => ({ cycles: [] })),
    ]);
    const earlier = (own.cycles || []).filter((c) => c.start < START[period]);
    return reply({ cycles: (shared.cycles || []).concat(earlier) });
  }

  window.fetch = (input, init) => {
    const path = String(typeof input === 'string' ? input : input.url).split('?')[0];
    const file = files[path];
    if (file && live(file[0])) {
      return file[1] === 'board' ? realFetch(`${FEED}?period=${file[0]}`) : history(file[0], input, init);
    }
    const past = path.match(/^data\/(history|history-weekly)\/(\d{4}-\d{2}-\d{2})\.json$/);
    if (past) {
      const period = past[1] === 'history' ? 'monthly' : 'weekly';
      if (past[2] >= START[period]) return realFetch(`${FEED}?period=${period}&id=${past[2]}`);
    }
    return realFetch(input, init);
  };

  /* ---------- Wording --------------------------------------------------- */

  const usd = (n) => `$${n.toLocaleString('en-US')}`;
  const BOARDS = {
    weekly: { pool: 2500, places: 10, every: 'week', runs: 'Monday 00:00 to Sunday 23:59 UK time', announced: 'on Mondays' },
    monthly: { pool: 40000, places: 25, every: 'month', runs: 'The 1st to the last day of the month, UK time', announced: 'on the 1st' },
  };
  const PAID = 'paid within 48 hours of the board closing';
  const originals = new Map();

  // Set a node's content for the shared board, or put the site's own wording back.
  function swap(node, html) {
    if (!node) return;
    if (!originals.has(node)) originals.set(node, node.innerHTML);
    const next = html === null ? originals.get(node) : html;
    if (node.innerHTML !== next) node.innerHTML = next;
  }

  function word(tab) {
    const code = (document.getElementById('promo-code')?.textContent || '').trim()
      .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const $ = (selector) => document.querySelector(selector);

    // The headline belongs to the monthly board, so it changes on 1 January.
    if (live('monthly')) {
      const m = BOARDS.monthly;
      swap($('.hero h1'), `${usd(m.pool)}<span class="hero__sub">Monthly Wager Leaderboard</span>`);
      swap($('.hero__lede'), `Wager on <strong>Rainbet</strong> under code <strong>${code}</strong> and climb the board. It is one shared board across the whole network: the top ${m.places} split <strong>${usd(m.pool)}</strong> every month.`);
      document.title = document.title.replace(/—.*$/, `— ${usd(m.pool)} Monthly Rainbet Wager Leaderboard`);
    }

    const shared = tab !== 'history' && live(tab);
    const b = BOARDS[tab] || BOARDS.monthly;
    const weighting = $('.rules__list li');
    swap($('.rules__list'), shared ? `
      <li>${originals.get(weighting) || weighting?.innerHTML || ''}</li>
      <li><strong>Who counts.</strong> One shared board for the whole network. Sign up to Rainbet under code <strong>${code}</strong> to be on it from here.</li>
      <li><strong>The period.</strong> ${b.runs}.</li>
      <li><strong>The prizes.</strong> ${usd(b.pool)} shared across the top ${b.places}.</li>
      <li><strong>Getting paid.</strong> Board winners are announced ${b.announced}, and ${PAID}.</li>` : null);
    swap($('.steps li:nth-child(4) p'), shared
      ? `The top ${b.places} at the close of each ${b.every} share ${usd(b.pool)}. Winners are announced ${b.announced}, and ${PAID}.`
      : null);

    // Some sites describe their own small weekly prize; the shared one replaces it.
    if (!shared && live('weekly')) {
      const old = [...document.querySelectorAll('.rules__list li')]
        .find((li) => li.querySelector('strong')?.textContent.startsWith('The weekly board'));
      if (old) {
        old.innerHTML = `<strong>The weekly board.</strong> A shared ${usd(BOARDS.weekly.pool)} across the top ${BOARDS.weekly.places}, ${BOARDS.weekly.runs}.`;
      }
    }

    // Only the words after the date change, so app.js can keep updating the date.
    const tail = $('.countdown__note')?.lastChild;
    if (tail && tail.nodeType === Node.TEXT_NODE) {
      if (!originals.has(tail)) originals.set(tail, tail.textContent);
      tail.textContent = tab === 'weekly' && live('weekly') ? ' · resets every Monday' : originals.get(tail);
    }
  }

  let tab = 'monthly';
  addEventListener('DOMContentLoaded', () => word(tab));
  addEventListener('click', (e) => {
    const clicked = e.target.closest?.('.board-tab');
    if (!clicked) return;
    tab = clicked.id.replace('tab-', '');
    setTimeout(() => word(tab), 0); // after app.js has redrawn
  });

  // A page left open over a start date picks up the new board.
  for (const period of ['weekly', 'monthly']) {
    const wait = Date.parse(`${START[period]}T00:00:00Z`) - Date.now() - offset;
    if (wait > 0 && wait < 86400000) setTimeout(() => location.reload(), wait + 5000);
  }
})();
