import { FastifyInstance } from 'fastify';

export async function openapiRoutes(app: FastifyInstance) {
  app.get('/openapi.json', async () => {
    return {
      openapi: '3.0.3',
      info: {
        title: 'NewsIntel API',
        version: '1.0.0',
        description:
          'Free-first personalized news briefing API. Multi-workspace via header x-workspace-id.',
      },
      servers: [{ url: '/' }],
      paths: {
        '/healthz': { get: { summary: 'Liveness health check' } },
        '/readyz': { get: { summary: 'Readiness check for db/redis/queue dependencies' } },
        '/profile': { get: { summary: 'Get normalized user profile' } },
        '/profile/sync': {
          get: { summary: 'List recent profile sync jobs for current user' },
          post: {
            summary: 'Sync profile (manual/x-browser) and enqueue refresh job',
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      mode: { type: 'string', enum: ['manual', 'x-browser', 'x-api'] },
                      x_username: { type: 'string' },
                      free_text: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
        '/profile/sync/{syncJobId}': {
          get: {
            summary: 'Get one profile sync job status',
            parameters: [{ name: 'syncJobId', in: 'path', required: true, schema: { type: 'string' } }],
          },
        },
        '/sources': {
          get: {
            summary: 'List current source registry',
            responses: {
              '200': {
                description: 'Source registry payload',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['success', 'count', 'sources'],
                      properties: {
                        success: { type: 'boolean', enum: [true] },
                        count: { type: 'number' },
                        sources: {
                          type: 'array',
                          items: {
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
                              tags: {
                                type: 'array',
                                items: { type: 'string' },
                              },
                            },
                            additionalProperties: true,
                          },
                        },
                      },
                      additionalProperties: true,
                    },
                  },
                },
              },
            },
          },
        },
        '/news/search': {
          get: {
            summary: 'Search news with filters',
            responses: {
              '200': {
                description: 'Search payload for dashboard cards',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['success', 'count', 'total_sources_queried', 'items'],
                      properties: {
                        success: { type: 'boolean', enum: [true] },
                        count: { type: 'number' },
                        total_sources_queried: { type: 'number' },
                        items: {
                          type: 'array',
                          items: { $ref: '#/components/schemas/NewsItemCard' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        '/briefing': {
          get: {
            summary: 'Generate briefing payload/digest',
            description:
              'Applies source-quality gate (reliability_score >= BRIEFING_SOURCE_MIN_RELIABILITY) and bias-diversity gate for configured BRIEFING_BIAS_TARGETS (default: left/center/right). In strict mode (BRIEFING_BIAS_STRICT=true), unmet targets return degraded payload with explicit meta.stale_reason/meta.note and gate diagnostics in meta.gates.',
            parameters: [
              { name: 'country', in: 'query', schema: { type: 'string' } },
              { name: 'topics', in: 'query', schema: { type: 'string' } },
              { name: 'bias', in: 'query', schema: { type: 'string' } },
              { name: 'since_hours', in: 'query', schema: { type: 'number' } },
              { name: 'limit', in: 'query', schema: { type: 'number' } },
              { name: 'lang', in: 'query', schema: { type: 'string' } },
              { name: 'for_agent', in: 'query', schema: { type: 'string', enum: ['1'] } },
              { name: 'format', in: 'query', schema: { type: 'string', enum: ['json', 'digest'] } },
            ],
            responses: {
              '200': {
                description: 'Briefing payload',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['success', 'schema_version', 'status', 'generated_at', 'cache_hit', 'meta', 'sections'],
                      properties: {
                        success: { type: 'boolean', enum: [true] },
                        schema_version: { type: 'string' },
                        status: { type: 'string', enum: ['ok', 'degraded', 'stale'] },
                        generated_at: { type: 'string', format: 'date-time' },
                        cache_hit: { type: 'boolean' },
                        digest_markdown: { type: 'string' },
                        agent_contract: { type: 'object', additionalProperties: true },
                        meta: { type: 'object', additionalProperties: true },
                        sections: {
                          type: 'object',
                          required: ['breaking', 'local', 'world', 'topics'],
                          properties: {
                            breaking: { type: 'array', items: { $ref: '#/components/schemas/NewsItemCard' } },
                            local: { type: 'array', items: { $ref: '#/components/schemas/NewsItemCard' } },
                            world: { type: 'array', items: { $ref: '#/components/schemas/NewsItemCard' } },
                            topics: { type: 'array', items: { $ref: '#/components/schemas/NewsItemCard' } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        '/briefing/agent': {
          get: {
            summary: 'Agent-optimized digest (Secretaria contract)',
            description:
              'Uses the same quality/diversity briefing gates as /briefing and exposes gate diagnostics in meta.gates/meta.note.',
            responses: {
              '200': {
                description: 'Agent-ready briefing payload',
                content: {
                  'application/json': {
                    schema: {
                      allOf: [
                        {
                          type: 'object',
                          properties: {
                            sections: {
                              type: 'object',
                              properties: {
                                breaking: { type: 'array', items: { $ref: '#/components/schemas/NewsItemCard' } },
                                local: { type: 'array', items: { $ref: '#/components/schemas/NewsItemCard' } },
                                world: { type: 'array', items: { $ref: '#/components/schemas/NewsItemCard' } },
                                topics: { type: 'array', items: { $ref: '#/components/schemas/NewsItemCard' } },
                              },
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
        },
        '/briefing/feedback': {
          post: {
            summary: 'Store user feedback for ranking loop',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['item_id', 'signal'],
                    additionalProperties: false,
                    properties: {
                      item_id: { type: 'string', minLength: 1 },
                      signal: { type: 'string', enum: ['like', 'skip', 'save', 'irrelevant'] },
                    },
                  },
                },
              },
            },
            responses: {
              '200': {
                description: 'Feedback persisted',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['success', 'accepted'],
                      properties: {
                        success: { type: 'boolean', enum: [true] },
                        accepted: { type: 'boolean', enum: [true] },
                      },
                    },
                  },
                },
              },
              '202': {
                description: 'Accepted with degraded async path',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['success', 'accepted', 'note'],
                      properties: {
                        success: { type: 'boolean', enum: [true] },
                        accepted: { type: 'boolean', enum: [false] },
                        note: { type: 'string', enum: ['db_unavailable'] },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        '/ops/status': { get: { summary: 'Operational status of db/redis/queue/providers' } },
        '/keys': {
          post: {
            summary: 'Provision a new dynamic API key (plaintext shown only once)',
            requestBody: {
              required: false,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      name: { type: 'string', maxLength: 120 },
                    },
                  },
                },
              },
            },
            responses: {
              '201': { description: 'Key provisioned' },
              '401': { description: 'Missing/invalid bearer token' },
            },
          },
          get: {
            summary: 'List dynamic API key metadata for authenticated workspace/user',
            responses: {
              '200': { description: 'Metadata list (no plaintext secrets)' },
              '401': { description: 'Missing/invalid bearer token' },
            },
          },
        },
        '/keys/{id}/revoke': {
          post: {
            summary: 'Revoke one dynamic API key',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
            responses: {
              '200': { description: 'Key revoked' },
              '400': { description: 'Invalid id' },
              '401': { description: 'Missing/invalid bearer token' },
              '404': { description: 'Key not found' },
            },
          },
        },
        '/metrics': {
          get: {
            summary: 'Prometheus metrics exposition for briefing and sync observability',
            description:
              'Open scrape endpoint exposing text/plain metrics in Prometheus format (version 0.0.4). Intended for internal/VPC scraping via network controls. Workspace label cardinality is bounded and over-limit values are collapsed to __overflow.',
            responses: {
              '200': {
                description: 'Prometheus text exposition',
                content: {
                  'text/plain': {
                    schema: { type: 'string' },
                  },
                },
              },
            },
          },
        },
        '/hooks/trigger-sync': {
          post: {
            summary: 'Trigger on-demand profile sync via async queue',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['mode'],
                    additionalProperties: false,
                    properties: {
                      mode: { type: 'string', enum: ['manual', 'x-browser', 'x-api'] },
                      force: { type: 'boolean' },
                      reason: { type: 'string', minLength: 1, maxLength: 500 },
                    },
                  },
                },
              },
            },
            responses: {
              '202': {
                description: 'Accepted for async processing',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['success', 'accepted', 'workspace_id', 'sync_job_id', 'status'],
                      properties: {
                        success: { type: 'boolean', enum: [true] },
                        accepted: { type: 'boolean', enum: [true] },
                        workspace_id: { type: 'string' },
                        sync_job_id: { type: 'string' },
                        job_id: { type: 'string', nullable: true },
                        status: { type: 'string', enum: ['queued'] },
                        note: {
                          type: 'string',
                          nullable: true,
                          enum: ['queue_disabled_test_mode', 'queue_unavailable'],
                        },
                      },
                    },
                  },
                },
              },
              '400': { description: 'Invalid payload' },
              '401': { description: 'Missing/invalid bearer token' },
            },
          },
        },
        '/oauth/x/start': {
          post: {
            summary: 'Public self-serve start for X OAuth2 PKCE (no bearer bootstrap required)',
            requestBody: {
              required: false,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      redirect_uri: { type: 'string' },
                      workspace_id: { type: 'string' },
                    },
                  },
                },
              },
            },
            responses: {
              '200': { description: 'OAuth flow started' },
              '400': { description: 'Missing redirect URI' },
              '429': { description: 'Rate limited' },
              '503': { description: 'OAuth client not configured' },
            },
          },
        },
        '/oauth/x/callback': {
          get: {
            summary: 'Handle X callback, derive stable identity, rotate/provision API key and show plaintext once in success page',
            parameters: [
              { name: 'state', in: 'query', required: true, schema: { type: 'string' } },
              { name: 'code', in: 'query', required: true, schema: { type: 'string' } },
            ],
            responses: {
              '200': { description: 'HTML success page with plaintext key (shown once)' },
              '400': { description: 'Missing/invalid/expired/replayed state or missing code' },
              '429': { description: 'Rate limited' },
              '502': { description: 'Provider exchange/userinfo failure' },
            },
          },
        },
      },
      components: {
        schemas: {
          NewsItemCard: {
            type: 'object',
            required: [
              'id',
              'title',
              'summary',
              'url',
              'source_id',
              'source_name',
              'country_code',
              'bias_label',
              'reliability_score',
              'topics',
              'section',
              'published_at',
              'fetched_at',
              'relevance_score',
              'image_url',
              'thumbnail_url',
              'focus_score',
            ],
            properties: {
              id: { type: 'string' },
              title: { type: 'string' },
              summary: { type: 'string' },
              url: { type: 'string' },
              source_id: { type: 'string' },
              source_name: { type: 'string' },
              country_code: { type: 'string' },
              bias_label: { type: 'string', enum: ['left', 'center', 'right', 'unknown'] },
              reliability_score: { type: 'number' },
              topics: { type: 'array', items: { type: 'string' } },
              section: { type: 'string', enum: ['breaking', 'local', 'world', 'topic'] },
              published_at: { type: 'string', format: 'date-time' },
              fetched_at: { type: 'string', format: 'date-time' },
              relevance_score: { type: 'number' },
              image_url: { type: 'string', nullable: true },
              thumbnail_url: { type: 'string', nullable: true },
              focus_score: { type: 'number', minimum: 0, maximum: 1 },
              language: { type: 'string' },
            },
          },
        },
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'API key',
          },
        },
        parameters: {
          workspaceId: {
            name: 'x-workspace-id',
            in: 'header',
            required: false,
            schema: { type: 'string' },
            description: 'Workspace/Tenant identifier (ex.: secretaria)',
          },
        },
      },
    };
  });
}
