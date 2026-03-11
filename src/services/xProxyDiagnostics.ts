import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type XProxyDiagnosticStatus = 'ok' | 'proxy_unreachable' | 'blocked' | 'auth_error' | 'unknown';

export type XProxyDiagnostics = {
  enabled: boolean;
  proxyUrl: string | null;
  status: XProxyDiagnosticStatus;
  checks: {
    xDotComHttpCode: number | null;
    apiTwitterHttpCode: number | null;
  };
  detail?: string;
};

export function classifyXProxyStatus(input: { xCode: number | null; apiCode: number | null; detail?: string }): XProxyDiagnosticStatus {
  const detail = String(input.detail || '').toLowerCase();
  if (detail.includes('failed to connect') || detail.includes('connection refused') || detail.includes('timed out')) {
    return 'proxy_unreachable';
  }
  if (detail.includes('sorry, you have been blocked') || input.xCode === 403 || input.xCode === 451) {
    return 'blocked';
  }
  if (input.xCode === 200 && (input.apiCode === 200 || input.apiCode === 401 || input.apiCode === 403)) {
    return 'ok';
  }
  if (input.apiCode === 401) {
    return 'auth_error';
  }
  if (input.xCode === null && input.apiCode === null) {
    return 'proxy_unreachable';
  }
  return 'unknown';
}

async function probeHttpCode(url: string, proxyUrl: string, timeoutMs: number, headers?: string[], method?: 'GET' | 'POST'): Promise<{ code: number | null; detail?: string }> {
  try {
    const args = [
      '-sS',
      '-m',
      String(Math.max(3, Math.floor(timeoutMs / 1000))),
      '-o',
      '/dev/null',
      '-w',
      '%{http_code}',
      '-x',
      proxyUrl,
      url,
    ];

    if (method === 'POST') {
      args.push('-X', 'POST');
    }

    if (headers?.length) {
      for (const h of headers) {
        args.push('-H', h);
      }
    }

    const { stdout } = await execFileAsync('curl', args, { timeout: timeoutMs + 1500 });
    const parsed = Number(String(stdout || '').trim());
    return { code: Number.isFinite(parsed) && parsed > 0 ? parsed : null };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { code: null, detail };
  }
}

export async function runXProxyDiagnostics(input: {
  proxyUrl?: string;
  timeoutMs?: number;
  enabled?: boolean;
}): Promise<XProxyDiagnostics> {
  const proxyUrl = (input.proxyUrl || '').trim();
  const enabled = Boolean(input.enabled && proxyUrl);

  if (!enabled) {
    return {
      enabled: false,
      proxyUrl: proxyUrl || null,
      status: 'unknown',
      checks: {
        xDotComHttpCode: null,
        apiTwitterHttpCode: null,
      },
      detail: 'proxy diagnostics disabled or proxy URL not configured',
    };
  }

  const timeoutMs = Math.max(1500, Number(input.timeoutMs || 8000));
  const xProbe = await probeHttpCode('https://x.com/', proxyUrl, timeoutMs);
  const apiProbe = await probeHttpCode(
    'https://api.twitter.com/1.1/guest/activate.json',
    proxyUrl,
    timeoutMs,
    [
      'Authorization: Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5f3nK4VIf7tM5w%3D1L5v3gG2uJfN9WfR1n8Sx2NfQ7bQnY4H4xY8uJ8o8',
      'Content-Type: application/json',
      'X-Twitter-Client-Language: en',
      'User-Agent: newsintel-api/1.0',
    ],
    'POST',
  );

  const detail = [xProbe.detail, apiProbe.detail].filter(Boolean).join(' | ');
  const status = classifyXProxyStatus({ xCode: xProbe.code, apiCode: apiProbe.code, detail });

  return {
    enabled: true,
    proxyUrl,
    status,
    checks: {
      xDotComHttpCode: xProbe.code,
      apiTwitterHttpCode: apiProbe.code,
    },
    detail: detail || undefined,
  };
}

export function formatXProxyDiagnosticsLog(diag: XProxyDiagnostics): string {
  return `[x-proxy-diagnostics] status=${diag.status} proxy=${diag.proxyUrl || 'none'} x.com=${diag.checks.xDotComHttpCode ?? 'na'} api.twitter=${diag.checks.apiTwitterHttpCode ?? 'na'}${diag.detail ? ` detail=${diag.detail}` : ''}`;
}
