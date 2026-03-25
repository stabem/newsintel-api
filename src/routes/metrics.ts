import type { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { metricsToPrometheusText } from '../lib/metrics';
import { opsAdminAuth } from './ops';

export async function metricsRoutes(app: FastifyInstance) {
  app.get('/metrics', { preHandler: [bearerAuth, opsAdminAuth] }, async (_, reply) => {
    const payload = metricsToPrometheusText();
    reply.header('content-type', 'text/plain; version=0.0.4; charset=utf-8');
    return reply.send(payload);
  });
}
