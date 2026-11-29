// After an edition is published, create it as a DRAFT email in Buttondown and tell the
// editor it's ready. The editor previews and presses Send in Buttondown, so a mistake
// here can never mail subscribers by itself.
//
// Needs BUTTONDOWN_API_KEY. Optional: RESEND_API_KEY + APPROVAL_EMAIL_TO to notify the
// editor. Set EDITION_EMAIL_DRY_RUN=1 to print the email instead of calling any API.
import fs from 'node:fs/promises';
import { SITE, escapeHtml, loadSignal, longDate, today } from './lib/site.mjs';

const BUTTONDOWN = 'https://api.buttondown.com/v1';
const API_VERSION = '2026-11-10';
const MAX_AGE_DAYS = 3;

const signal = await loadSignal();
const edition = [...signal.editions].sort((a, b) => b.date.localeCompare(a.date))[0];
if (!edition) { console.log('No editions yet; nothing to email.'); process.exit(0); }
const ageDays = (Date.parse(today()) - Date.parse(edition.date)) / 86400000;
if (ageDays > MAX_AGE_DAYS && !process.argv.includes('--force')) {
  console.log(`Latest edition ${edition.id} is ${ageDays} days old; not drafting an email (pass --force to override).`);
  process.exit(0);
}

const subject = `The Signal No. ${edition.number}: ${edition.title}`;
const webUrl = `${SITE}${edition.url}`;
const source = s => `<a href="${escapeHtml(s.url)}">${escapeHtml(s.name)}</a>${s.language && s.language !== 'English' ? ` (${escapeHtml(s.language)})` : ''}${/state/.test(s.kind || '') ? ' · state media' : ''}`;
const body = `<!-- buttondown-editor-mode: fancy -->
<p><em>${escapeHtml(longDate(edition.date))} · <a href="${webUrl}">Read on the web</a></em></p>
<p>${escapeHtml(edition.intro)}</p>
${edition.items.map((item, i) => `<h2>${i + 1}. ${escapeHtml(item.headline)}</h2>
<p><small>${escapeHtml(item.country)} · ${escapeHtml(item.topic)}</small></p>
<p>${escapeHtml(item.what_happened)}</p>
<p><strong>Why it matters:</strong> ${escapeHtml(item.why_it_matters)}</p>
<p><strong>What to watch:</strong> ${escapeHtml(item.what_to_watch)}</p>
<p><small>Source: ${item.sources.map(source).join(' · ')}${item.background ? ` · Background: <a href="${SITE}${escapeHtml(item.background.url)}">${escapeHtml(item.background.title)}</a>` : ''}</small></p>`).join('\n')}
<hr>
<p><small>Every item links its source. State media is labelled and used for official positions, not as independent confirmation. Spotted an error? Reply to this email or see our <a href="${SITE}/editorial-policy.html">editorial policy</a>.</small></p>`;

if (process.env.EDITION_EMAIL_DRY_RUN === '1') {
  console.log(`SUBJECT: ${subject}\n\n${body}`);
  process.exit(0);
}

const apiKey = process.env.BUTTONDOWN_API_KEY?.trim();
if (!apiKey) {
  console.log('::notice::BUTTONDOWN_API_KEY is not configured; skipped drafting the newsletter email.');
  process.exit(0);
}
const headers = { authorization: `Token ${apiKey}`, 'content-type': 'application/json', 'x-api-version': API_VERSION };

// Skip if a draft or sent email with this subject already exists (re-runs, corrections).
const list = await fetch(`${BUTTONDOWN}/emails`, { headers });
if (list.ok) {
  const existing = await list.json().catch(() => ({}));
  const emails = Array.isArray(existing) ? existing : existing.results || [];
  if (emails.some(e => e.subject === subject)) {
    console.log(`Buttondown already has an email titled "${subject}"; not creating another.`);
    process.exit(0);
  }
} else {
  console.log(`::warning::Could not list Buttondown emails (${list.status}); creating the draft anyway.`);
}

// No status field: Buttondown saves new emails as drafts by default.
const created = await fetch(`${BUTTONDOWN}/emails`, { method: 'POST', headers, body: JSON.stringify({ subject, body }) });
const payload = await created.json().catch(() => ({}));
if (!created.ok) throw new Error(`Buttondown rejected the draft (${created.status}): ${JSON.stringify(payload)}`);
console.log(`Created Buttondown draft "${subject}" (id ${payload.id || 'unknown'}, status ${payload.status || 'unknown'}).`);
if (payload.status && payload.status !== 'draft') console.log(`::warning::Buttondown reports status "${payload.status}", not "draft". Check the email in Buttondown.`);
if (process.env.GITHUB_STEP_SUMMARY) await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, `Buttondown draft created: **${subject}**. Open https://buttondown.com/emails to preview and send.\n`);

// Tell the editor the draft is waiting.
const resendKey = process.env.RESEND_API_KEY?.trim();
const to = process.env.APPROVAL_EMAIL_TO?.trim();
if (resendKey && to) {
  const from = process.env.APPROVAL_EMAIL_FROM?.trim() || 'HornUpdates Approvals <approvals@hornupdates.com>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${resendKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from, to: [to],
      subject: `Ready to send: ${subject}`,
      html: `<p>The edition is live at <a href="${webUrl}">${webUrl}</a>.</p><p>The newsletter version is saved as a draft in Buttondown. Open <a href="https://buttondown.com/emails">your Buttondown emails</a>, preview it, and press Send.</p>`
    })
  });
  console.log(res.ok ? `Told ${to} the draft is ready.` : `::warning::Resend could not notify the editor (${res.status}).`);
}
