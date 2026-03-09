import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { generateBriefing } from '../services/briefingEngine';

export async function briefingRoutes(app: FastifyInstance) {
  app.get('/briefing', { preHandler: bearerAuth }, async (request) => {
    const query = request.query as Record<string, string | undefined>;
    return generateBriefing(query);
  });
}
