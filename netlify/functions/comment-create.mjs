import crypto from 'node:crypto';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function sign(id, action, secret) {
  return crypto.createHmac('sha256', secret).update(`${id}:${action}`).digest('hex');
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: JSON_HEADERS });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405, headers: JSON_HEADERS });

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const RESEND_KEY = process.env.RESEND_API_KEY;
  const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
  const SIGN = process.env.COMMENT_SIGN_SECRET;

  let body;
  try { body = await req.json(); } catch { return new Response(JSON.stringify({ error: 'bad_json' }), { status: 400, headers: JSON_HEADERS }); }

  const name = (body.name || '').toString().trim();
  const content = (body.content || '').toString().trim();
  const slug = (body.slug || '').toString().trim();
  const honeypot = (body.website || '').toString().trim();

  // Honeypot — pretend success, discard
  if (honeypot) return new Response(JSON.stringify({ ok: true }), { headers: JSON_HEADERS });

  if (!name || !content || !slug) return new Response(JSON.stringify({ error: 'missing_fields' }), { status: 400, headers: JSON_HEADERS });
  if (name.length > 60 || content.length > 2000 || slug.length > 200) return new Response(JSON.stringify({ error: 'too_long' }), { status: 400, headers: JSON_HEADERS });

  // Insert comment via Supabase REST (service role bypasses RLS)
  const insertResp = await fetch(`${SUPABASE_URL}/rest/v1/memo_comments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      apikey: SERVICE_KEY,
      Authorization: 'Bearer ' + SERVICE_KEY,
    },
    body: JSON.stringify({ slug, name, content, approved: false }),
  });
  if (!insertResp.ok) {
    const txt = await insertResp.text().catch(() => '');
    return new Response(JSON.stringify({ error: 'db_error', detail: txt.slice(0, 200) }), { status: 500, headers: JSON_HEADERS });
  }
  const rows = await insertResp.json();
  const comment = rows[0];

  // Build signed moderation links
  const base = 'https://tutuadetunmbi.com/.netlify/functions/comment-moderate';
  const approveUrl = `${base}?id=${comment.id}&action=approve&sig=${sign(comment.id, 'approve', SIGN)}`;
  const deleteUrl = `${base}?id=${comment.id}&action=delete&sig=${sign(comment.id, 'delete', SIGN)}`;
  const memoUrl = `https://tutuadetunmbi.com/memos/${slug}/`;

  // Send email via Resend (fire-and-forget — if email fails, comment still saved)
  const subject = `New comment on tutuadetunmbi.com (${slug})`;
  const html = `
<!DOCTYPE html><html><body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
  <h2 style="margin:0 0 16px; font-size: 18px;">New comment awaiting approval</h2>
  <p style="margin:0 0 8px; color: #555; font-size: 14px;"><strong>${esc(name)}</strong> commented on</p>
  <p style="margin:0 0 20px;"><a href="${memoUrl}" style="color:#0a0a0a; font-weight: 600;">${esc(slug)}</a></p>
  <div style="background: #f8f7f4; padding: 18px 20px; border-radius: 8px; font-size: 15px; line-height: 1.55; white-space: pre-wrap; margin-bottom: 24px; border-left: 3px solid #0a0a0a;">${esc(content)}</div>
  <div style="margin: 24px 0;">
    <a href="${approveUrl}" style="display:inline-block; background:#0d6b3a; color:#fff; text-decoration:none; padding:11px 22px; border-radius:6px; font-weight:600; margin-right:10px; font-size:14px;">✓ Approve</a>
    <a href="${deleteUrl}" style="display:inline-block; background:#b42318; color:#fff; text-decoration:none; padding:11px 22px; border-radius:6px; font-weight:600; font-size:14px;">✕ Delete</a>
  </div>
  <p style="color:#999; font-size:12px; margin-top:32px; border-top:1px solid #eee; padding-top:16px;">One click handles it. No login needed. Links are unique to this comment and signed.</p>
</body></html>`;

  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + RESEND_KEY,
      },
      body: JSON.stringify({
        from: 'Tutu Comments <onboarding@resend.dev>',
        to: [ADMIN_EMAIL],
        subject,
        html,
        reply_to: ADMIN_EMAIL,
      }),
    });
  } catch (e) {
    // Comment is saved; just log and continue
    console.error('Resend send failed:', e);
  }

  return new Response(JSON.stringify({ ok: true }), { headers: JSON_HEADERS });
};
