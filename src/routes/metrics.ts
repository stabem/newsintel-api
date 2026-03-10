import { FastifyInstance } from 'fastify';
import { metricsToPrometheusText } from '../lib/metrics';

export async function metricsRoutes(app: FastifyInstance) {
  app.get('/metrics', async (_, reply) => {
    const payload = metricsToPrometheusText();
    reply.header('content-type', 'text/plain; version=0.0.4; charset=utf-8');
    return reply.send(payload);
  });
}
