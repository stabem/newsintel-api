type LabelSet = Record<string, string>;

const MAX_WORKSPACE_LABELS = 100;
/** Max characters in a normalized workspace label to prevent cardinality explosion. */
const MAX_WORKSPACE_LABEL_LENGTH = 64;
const knownWorkspaceLabels = new Set<string>();

type CounterMetric = {
  help: string;
  samples: Map<string, { labels: LabelSet; value: number }>;
};

type GaugeMetric = {
  help: string;
  samples: Map<string, { labels: LabelSet; value: number }>;
};

type HistogramSample = {
  labels: LabelSet;
  buckets: number[];
  bucketCounts: number[];
  sum: number;
  count: number;
};

type HistogramMetric = {
  help: string;
  buckets: number[];
  samples: Map<string, HistogramSample>;
};

const histogramBuckets = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

function normalizeWorkspaceLabel(workspace: string): string {
  const normalized = String(workspace || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, MAX_WORKSPACE_LABEL_LENGTH);

  const candidate = normalized || 'unknown';
  if (knownWorkspaceLabels.has(candidate)) return candidate;

  if (knownWorkspaceLabels.size < MAX_WORKSPACE_LABELS) {
    knownWorkspaceLabels.add(candidate);
    return candidate;
  }

  return '__overflow';
}

function normalizeLabels(labels: LabelSet): LabelSet {
  const out: LabelSet = {};
  for (const key of Object.keys(labels).sort()) {
    const value = String(labels[key]);
    out[key] = key === 'workspace' ? normalizeWorkspaceLabel(value) : value;
  }
  return out;
}

function labelsKey(labels: LabelSet): string {
  return JSON.stringify(normalizeLabels(labels));
}

function formatLabels(labels: LabelSet): string {
  const keys = Object.keys(labels);
  if (keys.length === 0) return '';
  const pairs = keys
    .sort()
    .map((k) => `${k}="${String(labels[k]).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);
  return `{${pairs.join(',')}}`;
}

function createCounter(help: string): CounterMetric {
  return { help, samples: new Map() };
}

function createGauge(help: string): GaugeMetric {
  return { help, samples: new Map() };
}

function createHistogram(help: string, buckets: number[]): HistogramMetric {
  return { help, buckets, samples: new Map() };
}

const counters = {
  briefing_generated_total: createCounter('Total number of briefing generation requests by status and workspace.'),
  sync_failures_total: createCounter('Total number of profile sync failures by workspace/mode/stage.'),
  briefing_cache_requests_total: createCounter('Total briefing cache lookup outcomes by workspace and result.'),
  http_requests_total: createCounter('Total HTTP requests by method, normalized route, and status code.'),
};

const gauges = {
  briefing_cache_hit_ratio: createGauge('Briefing cache hit ratio by workspace (hits / total requests).'),
  auth_degraded_mode: createGauge('Auth degraded mode status (1 when degraded, 0 when healthy).'),
};

const histograms = {
  briefing_latency_seconds: createHistogram('Latency for briefing generation in seconds.', histogramBuckets),
  sync_duration_seconds: createHistogram('Duration of profile sync requests in seconds.', histogramBuckets),
  http_request_duration_seconds: createHistogram(
    'HTTP request duration in seconds by method, normalized route, and status code.',
    histogramBuckets,
  ),
};

const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

function normalizeHttpMethod(method: string): string {
  const normalized = String(method || '').toUpperCase();
  return HTTP_METHODS.has(normalized) ? normalized : 'OTHER';
}

function normalizeHttpRoute(route: string): string {
  const raw = String(route || '').trim();
  if (!raw) return '__unmatched';
  if (!raw.startsWith('/')) return `/${raw}`;
  return raw;
}

function incCounter(metric: CounterMetric, labels: LabelSet, value = 1) {
  const normalized = normalizeLabels(labels);
  const key = labelsKey(normalized);
  const current = metric.samples.get(key);
  if (!current) {
    metric.samples.set(key, { labels: normalized, value });
    return;
  }
  current.value += value;
}

function setGauge(metric: GaugeMetric, labels: LabelSet, value: number) {
  const normalized = normalizeLabels(labels);
  const key = labelsKey(normalized);
  metric.samples.set(key, { labels: normalized, value });
}

function observeHistogram(metric: HistogramMetric, labels: LabelSet, value: number) {
  const normalized = normalizeLabels(labels);
  const key = labelsKey(normalized);
  let sample = metric.samples.get(key);
  if (!sample) {
    sample = {
      labels: normalized,
      buckets: metric.buckets,
      bucketCounts: metric.buckets.map(() => 0),
      sum: 0,
      count: 0,
    };
    metric.samples.set(key, sample);
  }

  sample.sum += value;
  sample.count += 1;
  for (let i = 0; i < sample.buckets.length; i += 1) {
    if (value <= sample.buckets[i]) {
      sample.bucketCounts[i] += 1;
      break;
    }
  }
}

function updateCacheHitRatio(workspace: string) {
  const hit = counters.briefing_cache_requests_total.samples.get(labelsKey({ result: 'hit', workspace }))?.value || 0;
  const miss = counters.briefing_cache_requests_total.samples.get(labelsKey({ result: 'miss', workspace }))?.value || 0;
  const total = hit + miss;
  const ratio = total > 0 ? hit / total : 0;
  setGauge(gauges.briefing_cache_hit_ratio, { workspace }, ratio);
}

export function incBriefingGenerated(workspace: string, status: 'ok' | 'degraded' | 'error') {
  incCounter(counters.briefing_generated_total, { workspace, status });
}

export function observeBriefingLatency(workspace: string, status: 'ok' | 'degraded' | 'error', seconds: number) {
  observeHistogram(histograms.briefing_latency_seconds, { workspace, status }, seconds);
}

export function trackBriefingCacheLookup(workspace: string, result: 'hit' | 'miss') {
  incCounter(counters.briefing_cache_requests_total, { workspace, result });
  updateCacheHitRatio(workspace);
}

export function incSyncFailures(workspace: string, mode: string, stage: 'sync_profile' | 'queue_enqueue' | 'worker') {
  incCounter(counters.sync_failures_total, { workspace, mode, stage });
}

export function observeSyncDuration(workspace: string, mode: string, status: 'success' | 'degraded' | 'error', seconds: number) {
  observeHistogram(histograms.sync_duration_seconds, { workspace, mode, status }, seconds);
}

export function observeHttpRequest(method: string, route: string, statusCode: number, seconds: number) {
  const labels = {
    method: normalizeHttpMethod(method),
    route: normalizeHttpRoute(route),
    status: String(statusCode || 0),
  };
  incCounter(counters.http_requests_total, labels);
  observeHistogram(histograms.http_request_duration_seconds, labels, seconds);
}

export function setAuthDegradedMode(isDegraded: boolean) {
  setGauge(gauges.auth_degraded_mode, {}, isDegraded ? 1 : 0);
}

setAuthDegradedMode(false);

export function metricsToPrometheusText() {
  const lines: string[] = [];

  for (const [name, metric] of Object.entries(counters)) {
    lines.push(`# HELP ${name} ${metric.help}`);
    lines.push(`# TYPE ${name} counter`);
    for (const sample of metric.samples.values()) {
      lines.push(`${name}${formatLabels(sample.labels)} ${sample.value}`);
    }
  }

  for (const [name, metric] of Object.entries(gauges)) {
    lines.push(`# HELP ${name} ${metric.help}`);
    lines.push(`# TYPE ${name} gauge`);
    for (const sample of metric.samples.values()) {
      lines.push(`${name}${formatLabels(sample.labels)} ${sample.value}`);
    }
  }

  for (const [name, metric] of Object.entries(histograms)) {
    lines.push(`# HELP ${name} ${metric.help}`);
    lines.push(`# TYPE ${name} histogram`);
    for (const sample of metric.samples.values()) {
      let cumulative = 0;
      for (let i = 0; i < sample.buckets.length; i += 1) {
        cumulative += sample.bucketCounts[i];
        lines.push(
          `${name}_bucket${formatLabels({ ...sample.labels, le: String(sample.buckets[i]) })} ${cumulative}`,
        );
      }
      lines.push(`${name}_bucket${formatLabels({ ...sample.labels, le: '+Inf' })} ${sample.count}`);
      lines.push(`${name}_sum${formatLabels(sample.labels)} ${sample.sum}`);
      lines.push(`${name}_count${formatLabels(sample.labels)} ${sample.count}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

export function resetMetricsForTests() {
  knownWorkspaceLabels.clear();
  Object.values(counters).forEach((m) => m.samples.clear());
  Object.values(gauges).forEach((m) => m.samples.clear());
  Object.values(histograms).forEach((m) => m.samples.clear());
  setAuthDegradedMode(false);
}
