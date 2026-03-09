import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { loadSourceRegistry } from '../lib/sourceRegistry';

export async function sourceRoutes(app: FastifyInstance) {
  app.get('/sources', { preHandler: bearerAuth }, async () => {
    const sources = await loadSourceRegistry();
    return {
      success: true,
      count: sources.length,
      sources,
    };
  });
}
