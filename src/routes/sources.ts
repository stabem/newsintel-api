import type { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { loadSourceRegistry } from '../lib/sourceRegistry';

const sourceItemSchema = {
  type: 'object',
  required: ['id', 'name', 'bias_label', 'reliability_score', 'enabled', 'tags'],
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    homepage_url: { type: 'string' },
    rss_url: { type: 'string' },
    country_code: { type: 'string' },
    language: { type: 'string' },
    bias_label: { type: 'string', enum: ['left', 'center', 'right', 'unknown'] },
    reliability_score: { type: 'number' },
    enabled: { type: 'boolean' },
    tags: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: true,
} as const;

const sourcesResponseSchema = {
  response: {
    200: {
      type: 'object',
      required: ['success', 'count', 'sources'],
      properties: {
        success: { type: 'boolean', const: true },
        count: { type: 'number' },
        sources: {
          type: 'array',
          items: sourceItemSchema,
        },
      },
      additionalProperties: true,
    },
  },
} as const;

export async function sourceRoutes(app: FastifyInstance) {
  app.get('/sources', { preHandler: bearerAuth, schema: sourcesResponseSchema }, async () => {
    const sources = await loadSourceRegistry();
    return {
      success: true,
      count: sources.length,
      sources,
    };
  });
}
