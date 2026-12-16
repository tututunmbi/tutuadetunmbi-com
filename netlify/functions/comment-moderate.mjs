import crypto from 'node:crypto';

function sign(id, action, secret) {
  return crypto.createHmac('sha256', secret).update(`${id}:${action}`).digest('hex');
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch { return false; }
}

function page(title, body, color = '#0a0a0a') {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;background:#f8f7f4;color:#1a1a1a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
  <div style="max-width:440px;background:#fff;padding:40px 36px;border-radius:12px;box-shadow:0 2px 20px rgba(0,0,0,0.06);text-align:center;">
    <h1 style="margin:0 0 12px;font-size:22px;color:${color};">${title}</h1>
    <p style="margin:0 0 24px;color:#555;font-size:15px;line-height:1.5;">${body}</p>
    <a href="https://tutuadetunmbi.com/memos/" style="display:inline-block;color:#0a0a0a;text-decoration:none;font-weight:600;font-size:14px;border-bottom:2px solid #0a0a0a;padding-bottom:2px;">Back to memos →</a>
  </div>
</body></html>`;
}

export default async (req) => {
  const url = new URL(req.url);
  const id = url.searchParams.get('id');
  const action = url.searchParams.get('action');
  const sig = url.searchParams.get('sig');

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const SIGN = process.env.COMMENT_SIGN_SECRET;

  const htmlHeaders = { 'Content-Type': 'text/html; charset=utf-8' };

  if (!id || !action || !sig || !['approve', 'delete'].includes(action)) {
    return new Response(page('Invalid link', 'The link is missing information or malformed.', '#b42318'), { status: 400, headers: htmlHeaders });
  }

  const expected = sign(id, action, SIGN);
  if (!timingSafeEqualHex(sig, expected)) {
    return new Response(page('Invalid signature', 'This link can\'t be verified. If you got here from an email, make sure the whole URL copied over.', '#b42318'), { status: 403, headers: htmlHeaders });
  }

  if (action === 'approve') {
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/memo_comments?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        apikey: SERVICE_KEY,
        Authorization: 'Bearer ' + SERVICE_KEY,
      },
      body: JSON.stringify({ approved: true }),
    });
    if (!resp.ok) {
      const t = await resp.text().catch(() => '');
      return new Response(page('Something went wrong', 'The database rejected the update. Detail: ' + t.slice(0, 200), '#b42318'), { status: 500, headers: htmlHeaders });
    }
    const rows = await resp.json().catch(() => []);
    if (!rows.length) {
      return new Response(page('Comment not found', 'It may have already been deleted.', '#8a6d3b'), { status: 404, headers: htmlHeaders });
    }
    return new Response(page('✓ Approved', 'The comment is now live on the memo.', '#0d6b3a'), { headers: htmlHeaders });
  }

  if (action === 'delete') {
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/memo_comments?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: {
        apikey: SERVICE_KEY,
        Authorization: 'Bearer ' + SERVICE_KEY,
      },
    });
    if (!resp.ok) {
      const t = await resp.text().catch(() => '');
      return new Response(page('Something went wrong', 'The database rejected the delete. Detail: ' + t.slice(0, 200), '#b42318'), { status: 500, headers: htmlHeaders });
    }
    return new Response(page('✕ Deleted', 'The comment has been removed.', '#b42318'), { headers: htmlHeaders });
  }

  return new Response(page('Unknown action', 'That action isn\'t supported.', '#b42318'), { status: 400, headers: htmlHeaders });
};
