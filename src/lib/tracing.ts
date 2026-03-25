import fs from 'node:fs';
import path from 'node:path';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

const endpoint = (process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '').trim();
const isTracingEnabled = endpoint.length > 0 && process.env.NODE_ENV !== 'test';

function resolveServiceVersion(): string {
  const candidates = [
    path.resolve(__dirname, '../../../package.json'), // dist runtime
    path.resolve(__dirname, '../../package.json'), // ts runtime from src
    path.resolve(process.cwd(), 'package.json'), // final fallback
  ];

  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as { version?: string };
      if (parsed.version && parsed.version.trim()) return parsed.version.trim();
    } catch {
      // try next candidate
    }
  }

  return '0.0.0';
}

const serviceName = (process.env.OTEL_SERVICE_NAME || 'newsintel-api').trim() || 'newsintel-api';
const serviceVersion = resolveServiceVersion();

let sdk: NodeSDK | null = null;
let started = false;

function mergeResourceAttributes(existing: string | undefined, next: string): string {
  const parts = (existing || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  const nextKey = next.split('=')[0];
  const filtered = parts.filter((part) => !part.startsWith(`${nextKey}=`));
  filtered.push(next);

  return filtered.join(',');
}

export function initTracing(): void {
  if (!isTracingEnabled || started) return;

  process.env.OTEL_RESOURCE_ATTRIBUTES = mergeResourceAttributes(
    process.env.OTEL_RESOURCE_ATTRIBUTES,
    `service.version=${serviceVersion}`,
  );

  sdk = new NodeSDK({
    serviceName,
    traceExporter: new OTLPTraceExporter(),
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-http': { enabled: true },
        '@opentelemetry/instrumentation-fastify': { enabled: true },
        '@opentelemetry/instrumentation-pg': { enabled: true },
        '@opentelemetry/instrumentation-ioredis': { enabled: true },
      }),
    ],
  });

  sdk.start();
  started = true;
}

export async function shutdownTracing(): Promise<void> {
  if (!started || !sdk) return;
  await sdk.shutdown();
  started = false;
  sdk = null;
}

export const tracingEnabled = isTracingEnabled;
