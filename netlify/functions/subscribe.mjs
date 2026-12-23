const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: JSON_HEADERS });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405, headers: JSON_HEADERS });
  }

  const KIT_API_KEY = process.env.KIT_API_KEY;
  const KIT_FORM_ID = process.env.KIT_FORM_ID;
  if (!KIT_API_KEY || !KIT_FORM_ID) {
    return new Response(JSON.stringify({ error: 'server_misconfigured' }), { status: 500, headers: JSON_HEADERS });
  }

  let body;
  try { body = await req.json(); } catch { return new Response(JSON.stringify({ error: 'bad_json' }), { status: 400, headers: JSON_HEADERS }); }

  const email = (body.email || '').toString().trim();
  const first_name = (body.first_name || '').toString().trim();
  if (!email || email.indexOf('@') < 0 || email.length > 200) {
    return new Response(JSON.stringify({ error: 'invalid_email' }), { status: 400, headers: JSON_HEADERS });
  }

  const resp = await fetch(`https://api.convertkit.com/v3/forms/${KIT_FORM_ID}/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: KIT_API_KEY, email, first_name }),
  });

  if (!resp.ok) {
    const t = await resp.text().catch(() => '');
    return new Response(JSON.stringify({ error: 'upstream_error', status: resp.status, detail: t.slice(0, 200) }), { status: 502, headers: JSON_HEADERS });
  }
  return new Response(JSON.stringify({ ok: true }), { headers: JSON_HEADERS });
};
