import { FastifyInstance } from 'fastify';

export async function openapiRoutes(app: FastifyInstance) {
  app.get('/openapi.json', async () => {
    return {
      openapi: '3.0.3',
      info: {
        title: 'NewsIntel API',
        version: '1.0.0',
        description: 'Free-first personalized news briefing API',
      },
      servers: [{ url: '/' }],
      paths: {
        '/healthz': { get: { summary: 'Health check' } },
        '/profile': { get: { summary: 'Get normalized user profile' } },
        '/profile/sync': { post: { summary: 'Enqueue profile sync' } },
        '/sources': { get: { summary: 'List current source registry' } },
        '/news/search': { get: { summary: 'Search news with filters' } },
        '/briefing': { get: { summary: 'Generate briefing payload/digest' } },
        '/briefing/feedback': { post: { summary: 'Store user feedback for ranking loop' } },
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'API key',
          },
        },
      },
    };
  });
}
