import fs from 'node:fs/promises';

const required = name => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
};

const escapeHtml = value => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;');

// Two kinds: "inbox" (a fresh inbox PR opened) and "monday" (Claude pre-ticked this
// week's suggestions in SUGGESTED_IDS). INBOX_FILE overrides the inbox location.
const monday = process.env.EMAIL_KIND === 'monday';
const suggested = (process.env.SUGGESTED_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
const inbox = JSON.parse(await fs.readFile(process.env.INBOX_FILE || new URL('../data/inbox.json', import.meta.url), 'utf8'));
const open = (inbox.candidates || []).filter(item => item.status === 'candidate' && item.url && item.title);
const candidates = monday
  ? suggested.map(id => open.find(item => item.id === id)).filter(Boolean)
  : open.slice(0, 8);

if (!candidates.length) {
  console.log('No news candidates are available for approval.');
  process.exit(0);
}

const recipient = required('APPROVAL_EMAIL_TO');
const sender = process.env.APPROVAL_EMAIL_FROM?.trim() || 'HornUpdates Approvals <approvals@hornupdates.com>';
const pullRequestUrl = required('APPROVAL_PR_URL');

const rows = candidates.map((item, index) => `
  <tr>
    <td style="padding:16px 0;border-bottom:1px solid #dbe4ee">
      <div style="font:700 12px Arial,sans-serif;color:#087ea4;text-transform:uppercase;letter-spacing:.08em">${escapeHtml(item.source || 'Source')} · ${monday ? 'Suggested' : 'Candidate'} ${index + 1}</div>
      <div style="margin:6px 0 8px;font:700 18px/1.35 Arial,sans-serif;color:#0b1727">${escapeHtml(item.title)}</div>
      <a href="${escapeHtml(item.url)}" style="font:600 14px Arial,sans-serif;color:#087ea4">Open original source →</a>
    </td>
  </tr>`).join('');

const html = `<!doctype html>
<html><body style="margin:0;background:#eef3f7;padding:24px">
  <div style="max-width:680px;margin:auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #dbe4ee">
    <div style="background:#07111f;padding:28px 32px;color:#fff">
      <div style="font:700 22px Arial,sans-serif">Horn Updates · The Signal</div>
      <div style="margin-top:6px;font:14px Arial,sans-serif;color:#a9bfd4">${monday ? 'Monday edition' : 'Editorial approval request'}</div>
    </div>
    <div style="padding:28px 32px">
      <h1 style="margin:0 0 10px;font:700 26px Arial,sans-serif;color:#0b1727">${monday ? `${candidates.length} stories are pre-ticked for today's Signal` : 'New stories need your review'}</h1>
      <p style="margin:0 0 18px;font:16px/1.55 Arial,sans-serif;color:#415267">${monday ? 'Claude picked these from this week’s inbox. Open the inbox, untick any you don’t want, add others, and merge. Claude then drafts the edition into a Publish pull request for you to check against the sources.' : `A new Signal inbox is open. Here are a few of the latest candidates; the full list is in the request. Tick the stories for this week's edition as they come in, then merge when you're ready. Claude drafts the ticked stories into one Signal edition in a separate Publish pull request.`}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse">${rows}</table>
      <div style="margin-top:26px">
        <a href="${escapeHtml(pullRequestUrl)}" style="display:inline-block;background:#087ea4;color:#fff;text-decoration:none;border-radius:8px;padding:13px 18px;font:700 15px Arial,sans-serif">Open the Signal inbox</a>
      </div>
      <p style="margin:20px 0 0;font:13px/1.5 Arial,sans-serif;color:#637487">Merging the inbox only creates drafts. Nothing goes live until you review and merge the Publish pull request.</p>
    </div>
  </div>
</body></html>`;

if (process.env.APPROVAL_EMAIL_DRY_RUN === '1') {
  console.log(`Approval email preview is valid for ${recipient} with ${candidates.length} candidates.`);
  process.exit(0);
}

const apiKey = required('RESEND_API_KEY');

const response = await fetch('https://api.resend.com/emails', {
  method: 'POST',
  headers: {
    authorization: `Bearer ${apiKey}`,
    'content-type': 'application/json'
  },
  body: JSON.stringify({
    from: sender,
    to: [recipient],
    subject: monday ? `The Signal: ${candidates.length} stories pre-ticked for today's edition` : `Horn Updates: ${candidates.length} stories waiting for this week's Signal`,
    html
  })
});

const payload = await response.json().catch(() => ({}));
if (!response.ok) throw new Error(`Resend rejected the approval email (${response.status}): ${JSON.stringify(payload)}`);
console.log(`Approval email sent to ${recipient}; Resend id ${payload.id || 'unknown'}.`);
