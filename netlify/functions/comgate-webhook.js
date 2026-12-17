/**
 * BRAVE BREW - Comgate Payment Webhook
 * Endpoint: /.netlify/functions/comgate-webhook
 *
 * Comgate zavolá tento endpoint po každé změně stavu platby.
 * Dokumentace: https://apidoc.comgate.cz/#webhook
 */

const https   = require('https');
const qs      = require('querystring');

function httpPost(hostname, path, headers, body) {
  return new Promise((resolve, reject) => {
    const payload = typeof body === 'string' ? body : JSON.stringify(body);
    const req = https.request({ hostname, path, method: 'POST', headers: {
      ...headers, 'Content-Length': Buffer.byteLength(payload),
    }}, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function sendEmail(to, subject, html) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  return httpPost('api.resend.com', '/emails',
    { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    { from: 'BRAVE BREW <hello@coffeeforua.cz>', to, subject, html }
  );
}

const escapeHtml = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Notifikaci může poslat kdokoliv, proto se stav platby vždy ověřuje přímo u Comgate.
async function fetchPayment(transId) {
  const res = await httpPost('payments.comgate.cz', '/v1.0/status',
    { 'Content-Type': 'application/x-www-form-urlencoded' },
    qs.stringify({ merchant: process.env.COMGATE_MERCHANT, secret: process.env.COMGATE_SECRET, transId })
  );
  if (res.status !== 200) throw new Error(`Comgate status http ${res.status}`);
  return qs.parse(res.body);
}

// Značka "ZAPLACENO" + VS v tabulce objednávek. Teprve podle ní se objednávka počítá.
async function logPaid(refId, totalKc, transId) {
  const url = new URL(process.env.GSHEET_WEBHOOK);
  const res = await httpPost(url.hostname, url.pathname + url.search,
    { 'Content-Type': 'application/json' },
    {
      datum:    new Date().toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' }),
      jmeno:    'ZAPLACENO',
      email:    '',
      telefon:  '',
      produkty: 'ZAPLACENO',
      celkem:   totalKc,
      platba:   'karta',
      doruceni: '',
      vs:       refId,
      poznamka: `Comgate ${transId}`,
    }
  );
  if (res.status >= 400) throw new Error(`Sheet http ${res.status}`);
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: { 'x-bb-webhook': '2' }, body: 'Method Not Allowed' };

  const params = qs.parse(event.body || '');
  const { transId, fname } = params;

  console.log(`Comgate webhook: transId=${transId} status=${params.status} refId=${params.refId}`);

  if (params.status === 'PAID') {
    if (!transId) return { statusCode: 400, body: 'Missing transId' };

    let payment;
    try { payment = await fetchPayment(transId); } catch (err) {
      console.error(err.message);
      return { statusCode: 500, body: 'Verification unavailable' }; // Comgate to zkusí znovu
    }
    if (payment.code !== '0' || payment.status !== 'PAID') {
      console.warn(`Unverified PAID notification: code=${payment.code} status=${payment.status}`);
      return { statusCode: 400, body: 'Payment not verified' };
    }

    const refId   = payment.refId;
    const totalKc = Math.round(parseInt(payment.price || 0) / 100);
    const email   = params.email ? (payment.email || params.email) : null;

    if (payment.test !== 'true') {
      try { await logPaid(refId, totalKc, transId); } catch (err) {
        console.error(err.message);
        return { statusCode: 500, body: 'Logging failed' }; // Comgate to zkusí znovu
      }
    }

    // Odeslat potvrzovací email zákazníkovi
    if (email) {
      const html = `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#fafaf8">
<div style="border-top:4px solid #1a6e35;padding-top:20px;margin-bottom:20px">
  <h1 style="font-size:22px;margin:0 0 4px">Platba přijata ✓</h1>
  <p style="color:#666;margin:0;font-size:14px">BRAVE BREW · coffeeforua.cz</p>
</div>
<p>Ahoj${fname ? ` ${escapeHtml(fname)}` : ''},</p>
<p>platba <strong>${totalKc} Kč</strong> proběhla úspěšně. Káva je na řadě.</p>
<div style="background:#f0fff4;border:2px solid #1a6e35;padding:16px 20px;margin:20px 0;border-radius:4px">
  <strong>Co se děje dál:</strong><br>
  Zapražíme a odešleme do 3 pracovních dnů. Až bude zásilka na místě, přijde ti zpráva od dopravce.
</div>
<p style="background:#EBF2FF;padding:12px 16px;border-radius:4px;font-size:14px">
  🇺🇦 100 Kč z každého balíčku jde přímo organizaci Resistance Support Club.
</p>
<p style="font-size:14px">Díky, Adam<br><span style="color:#666">BRAVE BREW · adaklasek@gmail.com</span></p>
</body></html>`;
      await sendEmail(email, 'Platba potvrzena - BRAVE BREW káva je na cestě', html);
    }

    // Notifikace Adamovi
    await sendEmail('adaklasek@gmail.com',
      `ZAPLACENO: refId ${refId} - ${totalKc} Kc`,
      `<pre>TransId: ${escapeHtml(transId)}\nRefId: ${escapeHtml(refId)}\nStatus: PAID\nCastka: ${totalKc} Kc\nEmail: ${escapeHtml(email)}</pre>`
    );
  }

  // Comgate očekává HTTP 200 s textem "OK"
  return { statusCode: 200, body: 'OK' };
};
