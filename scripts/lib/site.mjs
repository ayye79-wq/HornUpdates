// Shared rendering for Horn Updates. data/signal.json is the single source of truth for
// The Signal; this module regenerates every page and file that lists editions:
// index.html, signal-brief.html, signal/<date>.html, sitemap.xml and feed.xml.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE = 'https://hornupdates.com';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SIGNAL_PATH = path.join(ROOT, 'data/signal.json');
const FEED_LIMIT = 30;
const HOME_ITEMS = 6;
const FEED_MIN_EDITIONS = 3;

export const COUNTRIES = ['Ethiopia', 'Eritrea', 'Djibouti', 'Somalia', 'Sudan', 'South Sudan', 'Kenya', 'Regional'];
export const TOPICS = ['Politics', 'Conflict & Security', 'Economy', 'Humanitarian', 'Diplomacy', 'Rights & Society'];

// Background reading Claude may attach to a Signal item.
export const EXPLAINERS = [
  { url: '/explainer-ethiopia-constitution.html', title: 'Ethiopia’s constitution changes', blurb: 'The presidency, secession, land and Addis Ababa: what was approved and what is disputed.', region: 'Ethiopia' },
  { url: '/explainer-tigray.html', title: 'The Tigray war explained', blurb: 'Causes, human cost, the Pretoria deal and what remains unresolved.', region: 'Ethiopia' },
  { url: '/explainer-gerd-nile.html', title: 'GERD and the Nile dispute', blurb: 'Why Ethiopia, Egypt and Sudan have not reached a deal on the dam.', region: 'Ethiopia' },
  { url: '/explainer-ethiopia-sea.html', title: 'Why Ethiopia wants Red Sea access', blurb: 'The landlocked state’s options and how they reshape the region.', region: 'Ethiopia' },
  { url: '/explainer-ethiopia-eritrea-border.html', title: 'The Ethiopia–Eritrea border', blurb: 'War, the Algiers Agreement, 2018 peace and an undemarcated line.', region: 'Ethiopia' },
  { url: '/explainer-sudan-ethiopia-border.html', title: 'Sudan’s war and Ethiopia’s west', blurb: 'Benishangul-Gumuz, the dam and the risk of spillover.', region: 'Ethiopia' },
  { url: '/explainer-iran-uae-ethiopia.html', title: 'Iran, the UAE and the Horn', blurb: 'How Gulf and Iran tensions reach Ethiopia through trade and the Red Sea.', region: 'Ethiopia' },
  { url: '/explainer-sudan-war.html', title: 'Sudan’s war explained', blurb: 'Why it started, who is fighting and what comes next.', region: 'Sudan, Somalia and South Sudan' },
  { url: '/explainer-somalia-al-shabaab.html', title: 'How al-Shabaab survived', blurb: 'Why Somalia’s insurgency endures and what the next phase means.', region: 'Sudan, Somalia and South Sudan' },
  { url: '/explainer-south-sudan-crisis.html', title: 'South Sudan’s polycrisis', blurb: 'Violence, elections, hunger and displacement at once.', region: 'Sudan, Somalia and South Sudan' },
  { url: '/explainer-south-sudan-elections.html', title: 'Can South Sudan hold elections?', blurb: 'Why the vote keeps slipping and what it would take.', region: 'Sudan, Somalia and South Sudan' }
];

// Signed and long-form pieces featured on the homepage (keep in step with opinion.html).
const ANALYSIS_PICKS = [
  { url: '/opinion-tsimdo.html', label: 'Ethiopia · Opinion', title: 'I Oppose Abiy Ahmed. That Does Not Mean I Have to Support Tsimdo.', blurb: 'Political opposition should not require surrendering independent judgment about the movements that claim to speak for it.', byline: 'By Aba Fantoli' },
  { url: '/opinion-tigray-tadesse-werede.html', label: 'Tigray · Analysis', title: 'The TPLF Has Moved to Take Back Tigray. Here Is What That Actually Means.', blurb: 'The structural forces behind Tigray’s political realignment and the risks ahead.', byline: 'By Kalid Kayo' },
  { url: '/opinion-horn-geopolitical-realignment.html', label: 'Regional order · Long read', title: 'The Horn’s New Great Game', blurb: 'How outside powers and overlapping proxy alignments are changing the region.' },
  { url: '/opinion-ethiopia-internal-tensions.html', label: 'Ethiopia · Long read', title: 'Abiy Ahmed’s Dual Gamble', blurb: 'Domestic fragmentation and external ambition are producing compounding pressure.' }
];

export const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[ch]));
const escapeXml = value => String(value ?? '').replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

export const slugify = text => String(text).toLowerCase()
  .replace(/['’]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 70)
  .replace(/-+$/g, '');

// Stable id for an inbox candidate, used in the approval checklist.
export const candidateId = (source, url) => `${slugify(source || 'source').slice(0, 24)}-${createHash('sha1').update(url).digest('hex').slice(0, 8)}`;

const at = iso => new Date(`${iso}T12:00:00Z`);
export const longDate = iso => at(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const shortDate = iso => at(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const today = () => new Date().toISOString().slice(0, 10);
const pad = n => String(n).padStart(2, '0');

export async function loadSignal() {
  try { return JSON.parse(await fs.readFile(SIGNAL_PATH, 'utf8')); }
  catch { return { updated_at: null, editions: [] }; }
}

export async function saveSignal(data) {
  data.editions.sort((a, b) => b.date.localeCompare(a.date));
  await fs.writeFile(SIGNAL_PATH, JSON.stringify(data, null, 2) + '\n');
}

// ── Page chrome ────────────────────────────────────────────────────────────────

const NAV = [
  ['/signal-brief.html', 'The Signal'],
  ['/explainers.html', 'Explainers'],
  ['/opinion.html', 'Opinion'],
  ['/about.html', 'About']
];

function page({ title, description, canonical, current, body, jsonLd, ogType = 'website', adsense = true, width = 'index' }) {
  const nav = NAV.map(([href, label]) => `<a${href === current ? ' aria-current="page"' : ''} href="${href}">${label}</a>`).join('');
  const ld = jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : '';
  return `<!doctype html><html lang="en"><head><script src="/consent-default.js"></script><script async src="https://www.googletagmanager.com/gtag/js?id=G-7708VKPQSN"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-7708VKPQSN');</script>${adsense ? '<script async src="https://pagead2.googlesyndication.com/pagead/js?client=ca-pub-7773342225754932" crossorigin="anonymous"></script>' : ''}<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}"><meta name="robots" content="index,follow"><link rel="canonical" href="${SITE}${canonical}"><link rel="alternate" type="application/rss+xml" href="/feed.xml" title="The Signal — Horn Updates"><meta property="og:type" content="${ogType}"><meta property="og:site_name" content="Horn Updates"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${SITE}${canonical}"><meta property="og:image" content="${SITE}/Horn1_logo.png"><meta name="twitter:card" content="summary_large_image"><link rel="stylesheet" href="/redesign.css">${ld}</head><body><a class="skip-link" href="#content">Skip to content</a><header class="site-header"><div class="masthead"><a class="brand" href="/">Horn Updates<small>What is changing in the Horn of Africa, and why it matters.</small></a><nav class="nav">${nav}</nav></div></header><main class="container${width === 'reading' ? ' reading' : ''}" id="content" tabindex="-1">${body}</main><footer class="footer"><div class="footer-inner"><span>© ${new Date().getUTCFullYear()} Horn Updates</span><nav><a href="/editorial-policy.html">Editorial policy</a><a href="/about.html">About</a><a href="/advertise.html">Advertise</a><a href="/contact.html">Contact</a><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="/disclaimer.html">Disclaimer</a><a href="/feed.xml">RSS</a></nav></div></footer><script src="/cookie-consent.js"></script></body></html>
`;
}

// ── The Signal ─────────────────────────────────────────────────────────────────

const editionLabel = e => `No. ${e.number} · ${longDate(e.date)}`;

function renderItem(item, index) {
  const sources = item.sources.map(s => `<a href="${escapeHtml(s.url)}" rel="noopener noreferrer">${escapeHtml(s.name)}</a>${s.language && s.language !== 'English' ? ` (${escapeHtml(s.language)})` : ''}${s.kind === 'state' || s.kind === 'state-affiliated' ? ' <span class="source-kind">state media</span>' : ''}`).join(' · ');
  const background = item.background ? `<dt>Background</dt><dd><a href="${escapeHtml(item.background.url)}">${escapeHtml(item.background.title)} →</a></dd>` : '';
  return `<article class="signal-item" id="item-${index + 1}"><div class="signal-num">${pad(index + 1)}</div><div><div class="eyebrow">${escapeHtml(item.country)} · ${escapeHtml(item.topic)}</div><h2>${escapeHtml(item.headline)}</h2><p>${escapeHtml(item.what_happened)}</p><dl><dt>Why it matters</dt><dd>${escapeHtml(item.why_it_matters)}</dd><dt>What to watch</dt><dd>${escapeHtml(item.what_to_watch)}</dd>${background}</dl><p class="signal-sources">Source: ${sources}</p></div></article>`;
}

function renderEdition(edition, newer, older) {
  const nav = `<nav class="edition-nav">${older ? `<a href="${older.url}">← ${escapeHtml(editionLabel(older))}</a>` : '<span></span>'}<a href="/signal-brief.html">All editions</a>${newer ? `<a href="${newer.url}">${escapeHtml(editionLabel(newer))} →</a>` : '<span></span>'}</nav>`;
  const body = `<section class="page-hero"><div class="eyebrow">The Signal · ${escapeHtml(editionLabel(edition))}</div><h1>${escapeHtml(edition.title)}</h1><p>${escapeHtml(edition.intro)}</p></section><section class="section"><div class="signal-list">${edition.items.map(renderItem).join('')}</div><p class="corrections">Each item links its source. State media is labelled and used for official positions, not as independent confirmation. See our <a href="/editorial-policy.html">editorial policy</a> or <a href="/contact.html">send a correction</a>.</p>${nav}</section>`;
  return page({
    title: `${edition.title} | The Signal | Horn Updates`,
    description: edition.intro.slice(0, 155),
    canonical: edition.url,
    current: '/signal-brief.html',
    ogType: 'article',
    width: 'reading',
    body,
    jsonLd: { '@context': 'https://schema.org', '@type': 'NewsArticle', headline: edition.title, datePublished: edition.date, dateModified: edition.modified || edition.date, author: { '@type': 'Organization', name: 'Horn Updates Editorial Desk' }, publisher: { '@type': 'Organization', name: 'Horn Updates', url: SITE }, mainEntityOfPage: `${SITE}${edition.url}` }
  });
}

function renderSignalIndex(editions) {
  const [latest, ...older] = editions;
  const intro = '<p>Every Monday: the developments in Ethiopia and the Horn that matter this week, explained in five minutes, with every claim linked to its source, including reporting in Amharic, Afaan Oromoo and Tigrinya.</p>';
  const current = latest
    ? `<section class="section"><div class="eyebrow edition-label">The Signal · ${escapeHtml(editionLabel(latest))}</div><h2 class="edition-title">${escapeHtml(latest.title)}</h2><p class="edition-intro">${escapeHtml(latest.intro)}</p><div class="signal-list">${latest.items.map(renderItem).join('')}</div><p><a class="button" href="${latest.url}">Share this edition</a></p></section>`
    : '<section class="section"><div class="signal-box"><div><div class="eyebrow">First edition</div><h2>Coming soon.</h2></div><div><p>The first weekly edition of The Signal is in preparation. Until then, our explainers cover the background to the stories that matter.</p><p><a href="/explainers.html"><strong>Browse explainers →</strong></a></p></div></div></section>';
  const archive = older.length
    ? `<section class="section"><div class="section-title"><h2>Past editions</h2></div><ul class="edition-list">${older.map(e => `<li><a href="${e.url}">${escapeHtml(e.title)}</a><span>${escapeHtml(editionLabel(e))}</span></li>`).join('')}</ul></section>`
    : '';
  return page({
    title: 'The Signal — Weekly Ethiopia and Horn of Africa Briefing | Horn Updates',
    description: 'A weekly, sourced briefing on Ethiopia and the Horn of Africa: what happened, why it matters and what to watch next.',
    canonical: '/signal-brief.html',
    current: '/signal-brief.html',
    width: 'reading',
    body: `<section class="page-hero"><div class="eyebrow">Weekly briefing</div><h1>The Signal</h1>${intro}</section>${current}${archive}`
  });
}

function renderHome(editions) {
  const latest = editions[0];
  const card = latest
    ? `<aside class="brief-card"><div class="eyebrow">The Signal · ${escapeHtml(editionLabel(latest))}</div><h2>${escapeHtml(latest.title)}</h2><p>${latest.items.length} developments this week, each linked to its source.</p><a class="button" href="${latest.url}">Read this week’s Signal →</a></aside>`
    : '<aside class="brief-card"><div class="eyebrow">The Signal</div><h2>Every Monday</h2><p>What happened in Ethiopia and the Horn this week, why it matters and what to watch, with sources.</p><a class="button" href="/newsletter.html">Get the first edition →</a></aside>';
  const items = latest
    ? `<section class="section" id="latest"><div class="section-title"><h2>This week in the Horn</h2><p>From The Signal · ${escapeHtml(shortDate(latest.date))}</p></div><div class="story-grid">${latest.items.slice(0, HOME_ITEMS).map((item, i) => `<article class="story"><div class="eyebrow">${escapeHtml(item.country)} · ${escapeHtml(item.topic)}</div><h3><a href="${latest.url}#item-${i + 1}">${escapeHtml(item.headline)}</a></h3><p>${escapeHtml(item.why_it_matters)}</p></article>`).join('')}</div><p><a class="button" href="${latest.url}">Read the full edition →</a></p></section>`
    : '';
  const explainers = `<section class="section" id="explainers"><div class="section-title"><h2>Background that lasts</h2><p><a href="/explainers.html">All explainers →</a></p></div><div class="beat-grid">${EXPLAINERS.slice(0, 6).map((e, i) => `<article><div class="beat-num">${pad(i + 1)}</div><h3><a href="${e.url}">${escapeHtml(e.title)}</a></h3><p>${escapeHtml(e.blurb)}</p></article>`).join('')}</div></section>`;
  const body = `<section class="home-hero"><div><div class="eyebrow">Horn Updates · Ethiopia and the Horn of Africa</div><h1>What is changing in the Horn — and why it matters.</h1><p class="dek">Every Monday: the developments in Ethiopia and the Horn that matter this week, explained in five minutes, with every claim linked to its source, including reporting in Amharic, Afaan Oromoo and Tigrinya.</p><div class="topic-row">${COUNTRIES.slice(0, 6).map(c => `<a class="tag" href="/explainers.html#${c === 'Ethiopia' ? 'ethiopia' : 'region'}">${c}</a>`).join('')}</div></div>${card}</section>${items}<section class="section" id="analysis"><div class="section-title"><h2>Analysis &amp; opinion</h2><p><a href="/opinion.html">All analysis →</a></p></div><div class="story-grid analysis-grid">${ANALYSIS_PICKS.map(a => `<article class="story"><div class="eyebrow">${escapeHtml(a.label)}</div><h3><a href="${a.url}">${escapeHtml(a.title)}</a></h3><p>${escapeHtml(a.blurb)}</p>${a.byline ? `<div class="story-meta">${escapeHtml(a.byline)}</div>` : ''}</article>`).join('')}</div></section>${explainers}<section class="section"><div class="signal-box"><div><div class="eyebrow">Editorial standard</div><h2>Every claim has a source.</h2></div><div><p>Automation helps us find and draft stories; an editor checks every item against its source before it is published. Contested claims are attributed to the party making them, and state media is labelled.</p><p><a href="/editorial-policy.html"><strong>Read the editorial policy →</strong></a></p></div></div></section><section class="section newsletter"><div class="eyebrow">The Signal by email</div><h2>One briefing a week. No noise.</h2><p>What happened in the Horn, why it matters and what to watch next.</p><a class="button" href="/newsletter.html">Subscribe</a></section>`;
  return page({
    title: 'Horn Updates — Ethiopia and Horn of Africa News Analysis',
    description: 'Sourced weekly analysis of Ethiopia and the Horn of Africa: politics, conflict, economy and diplomacy across Ethiopia, Eritrea, Somalia, Sudan, South Sudan and Djibouti.',
    canonical: '/',
    current: '/',
    body,
    jsonLd: { '@context': 'https://schema.org', '@graph': [{ '@type': 'Organization', name: 'Horn Updates', url: `${SITE}/` }, { '@type': 'WebSite', name: 'Horn Updates', url: `${SITE}/`, description: 'Weekly sourced analysis of Ethiopia and the Horn of Africa.' }] }
  }).replace('<a class="brand" href="/">', '<a class="brand" href="/" aria-current="page">');
}

function renderExplainers() {
  const groups = [...new Set(EXPLAINERS.map(e => e.region))];
  const sections = groups.map(region => `<section class="section" id="${region === 'Ethiopia' ? 'ethiopia' : 'region'}"><div class="section-title"><h2>${escapeHtml(region)}</h2></div><div class="beat-grid${EXPLAINERS.filter(e => e.region === region).length % 3 === 1 ? ' cols-2' : ''}">${EXPLAINERS.filter(e => e.region === region).map(e => `<article><h3><a href="${e.url}">${escapeHtml(e.title)}</a></h3><p>${escapeHtml(e.blurb)}</p><p class="beat-link"><a href="${e.url}">Read the explainer →</a></p></article>`).join('')}</div></section>`).join('');
  return page({
    title: 'Explainers: Ethiopia and the Horn of Africa | Horn Updates',
    description: 'Background explainers on the Horn of Africa’s defining questions: Tigray, the GERD, Ethiopia’s search for sea access, Sudan’s war, al-Shabaab and South Sudan.',
    canonical: '/explainers.html',
    current: '/explainers.html',
    body: `<section class="page-hero"><div class="eyebrow">Background</div><h1>Explainers</h1><p>The background behind the headlines: how the region’s conflicts, disputes and power struggles began, who the key players are, and what is still unresolved. Updated as events move.</p></section>${sections}<section class="section"><div class="signal-box"><div><div class="eyebrow">Stay current</div><h2>The Signal</h2></div><div><p>Explainers give you the background. The Signal, our weekly briefing, tells you what changed this week and why it matters.</p><p><a href="/signal-brief.html"><strong>Read The Signal →</strong></a></p></div></div></section>`
  });
}

// ── Sitemap and RSS ────────────────────────────────────────────────────────────

const STATIC_PAGES = [
  ['/', 'daily', '1.0'], ['/signal-brief.html', 'weekly', '0.9'], ['/explainers.html', 'monthly', '0.8'], ['/opinion.html', 'weekly', '0.8'],
  ['/newsletter.html', 'monthly', '0.6'], ['/about.html', 'yearly', '0.6'], ['/editorial-policy.html', 'yearly', '0.6'], ['/advertise.html', 'yearly', '0.5'],
  ['/contact.html', 'yearly', '0.5'], ['/privacy.html', 'yearly', '0.4'], ['/terms.html', 'yearly', '0.4'], ['/disclaimer.html', 'yearly', '0.4']
];

async function indexableArticles() {
  const files = (await fs.readdir(ROOT)).filter(f => /^(explainer|opinion|author)-.+\.html$/.test(f)).sort();
  const out = [];
  for (const file of files) {
    const html = await fs.readFile(path.join(ROOT, file), 'utf8');
    if (/<meta name="robots" content="noindex/i.test(html)) continue;
    out.push([`/${file}`, 'monthly', file.startsWith('author') ? '0.5' : '0.7']);
  }
  return out;
}

async function buildSitemap(editions, builtOn) {
  const file = path.join(ROOT, 'sitemap.xml');
  const previous = await fs.readFile(file, 'utf8').catch(() => '');
  const known = new Map([...previous.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)].map(m => [m[1], m[2]]));
  const newest = editions[0]?.date;
  const entry = ([loc, freq, priority], lastmod) => `  <url><loc>${SITE}${loc}</loc><lastmod>${lastmod}</lastmod><changefreq>${freq}</changefreq><priority>${priority}</priority></url>`;
  const lastmodFor = loc => (['/', '/signal-brief.html'].includes(loc) && newest) ? newest : (known.get(`${SITE}${loc}`) || builtOn);
  const lines = [
    ...STATIC_PAGES.map(p => entry(p, lastmodFor(p[0]))),
    ...editions.map(e => entry([e.url, 'yearly', '0.8'], e.modified || e.date)),
    ...(await indexableArticles()).map(p => entry(p, lastmodFor(p[0])))
  ];
  await fs.writeFile(file, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lines.join('\n')}\n</urlset>\n`);
}

async function feedFallback() {
  const out = [];
  for (const a of ANALYSIS_PICKS) {
    const html = await fs.readFile(path.join(ROOT, a.url.replace(/^\//, '')), 'utf8').catch(() => '');
    const date = (html.match(/"datePublished":\s*"(\d{4}-\d{2}-\d{2})/) || [])[1];
    if (date) out.push({ title: a.title, url: a.url, date, intro: a.blurb });
  }
  return out;
}

async function buildFeed(editions, builtAt) {
  // Readers who subscribe before the first few editions still get something to read.
  const entries = editions.length >= FEED_MIN_EDITIONS ? editions : [...editions, ...(await feedFallback())];
  entries.sort((a, b) => b.date.localeCompare(a.date));
  const items = entries.slice(0, FEED_LIMIT).map(e => {
    const link = `${SITE}${e.url}`;
    return `<item><title>${escapeXml(e.title)}</title><link>${link}</link><guid>${link}</guid><pubDate>${at(e.date).toUTCString()}</pubDate><description>${escapeXml(e.intro)}</description></item>`;
  }).join('\n');
  await fs.writeFile(path.join(ROOT, 'feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>The Signal — Horn Updates</title><link>${SITE}/signal-brief.html</link><description>A weekly sourced briefing on Ethiopia and the Horn of Africa.</description><language>en</language><lastBuildDate>${new Date(builtAt || Date.now()).toUTCString()}</lastBuildDate>
${items}
</channel></rss>
`);
}

// The signup form posts to Buttondown once site.config.json names the newsletter;
// until then it stays a Netlify form. Rewrites newsletter.html in place (idempotent).
async function applySignupForm() {
  const config = JSON.parse(await fs.readFile(path.join(ROOT, 'site.config.json'), 'utf8').catch(() => '{}'));
  const username = String(config.buttondown_username || '').trim();
  const file = path.join(ROOT, 'newsletter.html');
  const html = await fs.readFile(file, 'utf8');
  const form = html.match(/<form name="the-signal"[\s\S]*?<\/form>/);
  if (!form) throw new Error('newsletter.html: signup form not found');
  const field = '<label for="newsletter-email"><strong>Email address</strong></label><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><input id="newsletter-email" type="email" name="email" autocomplete="email" required placeholder="you@example.com" style="flex:1;min-width:220px;padding:12px;border:1px solid #cbd5e1;border-radius:8px"><button class="button" type="submit" style="border:0;cursor:pointer">Subscribe</button></div>';
  const next = username
    ? `<form name="the-signal" action="https://buttondown.com/api/emails/embed-subscribe/${encodeURIComponent(username)}" method="post"><input type="hidden" name="tag" value="website">${field}<p class="meta">You'll get a confirmation email first. No purchased lists, no spam, and every briefing has an unsubscribe link.</p></form>`
    : `<form name="the-signal" method="POST" action="/thank-you.html" data-netlify="true" netlify-honeypot="bot-field"><input type="hidden" name="form-name" value="the-signal"><input type="hidden" name="bot-field">${field}<p class="meta">No purchased lists. No spam. Unsubscribe instructions accompany every briefing.</p></form>`;
  if (form[0] !== next) await fs.writeFile(file, html.replace(form[0], next));
}

// Regenerates every page and file derived from data/signal.json.
export async function buildSite({ touch = false } = {}) {
  const data = await loadSignal();
  if (touch) data.updated_at = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  await saveSignal(data);
  const editions = data.editions;
  await fs.mkdir(path.join(ROOT, 'signal'), { recursive: true });
  for (const [i, edition] of editions.entries()) {
    await fs.writeFile(path.join(ROOT, edition.url.replace(/^\//, '')), renderEdition(edition, editions[i - 1], editions[i + 1]));
  }
  await fs.writeFile(path.join(ROOT, 'signal-brief.html'), renderSignalIndex(editions));
  await fs.writeFile(path.join(ROOT, 'index.html'), renderHome(editions));
  await applySignupForm();
  await fs.writeFile(path.join(ROOT, 'explainers.html'), renderExplainers());
  await buildSitemap(editions, (data.updated_at || new Date().toISOString()).slice(0, 10));
  await buildFeed(editions, data.updated_at);
  return data;
}
