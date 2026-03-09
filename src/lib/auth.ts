import { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config';

export async function bearerAuth(request: FastifyRequest, reply: FastifyReply) {
  const auth = request.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';

  if (!token || !config.apiKeys.includes(token)) {
    return reply.code(401).send({ success: false, error: 'unauthorized' });
  }
}
