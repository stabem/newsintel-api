import type { FastifyReply } from 'fastify';

export function apiError(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.code(status).send({ success: false, error: { code, message } });
}
