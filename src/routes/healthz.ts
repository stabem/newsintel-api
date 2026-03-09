import { FastifyInstance } from 'fastify';

export async function healthzRoutes(app: FastifyInstance) {
  app.get('/healthz', async () => {
    return {
      success: true,
      data: {
        status: 'ok',
        service: 'newsintel-api',
        now: new Date().toISOString(),
      },
    };
  });
}
