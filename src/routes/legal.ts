import { FastifyInstance } from 'fastify';

function page(title: string, body: string) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} - NewsIntel API</title>
  <style>
    body{font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#0b0b0c;color:#f4f4f5;line-height:1.6;margin:0}
    .wrap{max-width:860px;margin:40px auto;padding:0 18px}
    .card{background:#121316;border:1px solid #27272a;border-radius:16px;padding:22px}
    h1{margin:0 0 14px;font-size:28px}
    h2{margin-top:20px;font-size:18px}
    p,li{color:#d4d4d8}
    a{color:#60a5fa}
    .muted{color:#a1a1aa;font-size:13px}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>${title}</h1>
      ${body}
      <p class="muted">Last updated: 2026-03-10</p>
    </div>
  </div>
</body>
</html>`;
}

const termsHtml = page(
  'Terms of Service',
  `
  <p>Welcome to NewsIntel API. By using this service, you agree to these terms.</p>
  <h2>Use of Service</h2>
  <ul>
    <li>You may use the service only in compliance with applicable laws and platform policies.</li>
    <li>You are responsible for safeguarding your API key and account access.</li>
    <li>You must not abuse, reverse engineer, or attempt to disrupt service availability.</li>
  </ul>
  <h2>Third-Party Data</h2>
  <p>When you connect third-party accounts (including X), you authorize NewsIntel API to process permitted data to provide personalization features.</p>
  <h2>Availability</h2>
  <p>Service is provided on an "as-is" and "as-available" basis. We may update, suspend, or discontinue features at any time.</p>
  <h2>Termination</h2>
  <p>We may suspend or revoke access for misuse, abuse, or policy violations.</p>
  <h2>Contact</h2>
  <p>Website: <a href="https://newsintelapi.com">https://newsintelapi.com</a><br/>Docs: <a href="https://newsintelapi.com/docs">https://newsintelapi.com/docs</a></p>
`
);

const privacyHtml = page(
  'Privacy Policy',
  `
  <p>We respect your privacy. This policy explains what we collect and how we use it.</p>
  <h2>Data We Process</h2>
  <ul>
    <li>OAuth identity data required to authenticate and maintain your connection.</li>
    <li>API key metadata (we store hashed key material, not plaintext keys).</li>
    <li>Operational logs and diagnostics needed for reliability and security.</li>
  </ul>
  <h2>How We Use Data</h2>
  <ul>
    <li>To provide and secure API access.</li>
    <li>To generate personalized news intelligence outputs.</li>
    <li>To operate, monitor, and improve service quality.</li>
  </ul>
  <h2>Storage & Security</h2>
  <p>We apply encryption and hashing for sensitive credentials and follow least-privilege access principles.</p>
  <h2>Data Sharing</h2>
  <p>We do not sell your personal data. We only process data required to run the service and comply with legal obligations.</p>
  <h2>Your Controls</h2>
  <p>You may revoke API keys and disconnect third-party access. Contact us for data-related requests.</p>
  <h2>Contact</h2>
  <p>Website: <a href="https://newsintelapi.com">https://newsintelapi.com</a><br/>Docs: <a href="https://newsintelapi.com/docs">https://newsintelapi.com/docs</a></p>
`
);

export async function legalRoutes(app: FastifyInstance) {
  app.get('/terms', async (_, reply) => reply.type('text/html; charset=utf-8').send(termsHtml));
  app.get('/privacy', async (_, reply) => reply.type('text/html; charset=utf-8').send(privacyHtml));
  app.get('/legal/terms', async (_, reply) => reply.type('text/html; charset=utf-8').send(termsHtml));
  app.get('/legal/privacy', async (_, reply) => reply.type('text/html; charset=utf-8').send(privacyHtml));
}
