import fs from 'node:fs/promises';
import path from 'node:path';
import { logger } from './logger';

export type SourceEntry = {
  id: string;
  name: string;
  homepage_url?: string;
  rss_url?: string;
  country_code?: string;
  language?: string;
  bias_label: 'left' | 'center' | 'right' | 'unknown';
  reliability_score: number;
  enabled: boolean;
  tags: string[];
};

const fallbackSources: SourceEntry[] = [
  {
    id: 'reuters-world',
    name: 'Reuters World',
    homepage_url: 'https://www.reuters.com',
    rss_url: 'https://feeds.reuters.com/reuters/worldNews',
    country_code: 'GB',
    language: 'en',
    bias_label: 'center',
    reliability_score: 0.97,
    enabled: true,
    tags: ['world', 'breaking', 'macro'],
  },
  {
    id: 'folha-brasil',
    name: 'Folha Brasil',
    homepage_url: 'https://www.folha.uol.com.br',
    rss_url: 'https://feeds.folha.uol.com.br/emcimadahora/rss091.xml',
    country_code: 'BR',
    language: 'pt',
    bias_label: 'center',
    reliability_score: 0.84,
    enabled: true,
    tags: ['brazil', 'breaking', 'politics'],
  },
];

export async function loadSourceRegistry(): Promise<SourceEntry[]> {
  const candidates = [
    path.join(process.cwd(), 'src', 'config', 'sources.json'),
    path.join(process.cwd(), 'dist', 'config', 'sources.json'),
    path.join(process.cwd(), 'config', 'sources.json'),
  ];

  for (const filePath of candidates) {
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw) as SourceEntry[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch (err) {
      logger.warn({ err, component: 'sourceRegistry', filePath }, 'loadSourceRegistry failed to read file');
    }
  }

  return fallbackSources;
}
