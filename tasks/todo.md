# NewsIntel API — Active Tasks

## Phase: Planning

### Sprint 0 — Foundation do Projeto
- [x] Ler PRD inicial e extrair requisitos-base
- [x] Definir restrições (free-first + integração Secretaria)
- [x] Definir arquitetura por adaptadores para perfil X (manual/x-browser/x-api)
- [ ] Especificar schema de dados v1 (UserProfile, NewsItem, BriefingEnvelope)
- [ ] Definir source registry inicial (lista + score + bias)
- [ ] Criar OpenAPI v1 dos endpoints principais
- [ ] Definir plano de deploy (dev/staging/prod) com docker-compose

### Sprint 1 — Execution Packet P1
- [x] Scaffold Fastify + TypeScript + lint/test + docker
- [x] Migrações iniciais Postgres
- [x] Redis cache + pg-boss jobs (skeleton)
- [x] Auth API key
- [x] `/healthz` + `/profile` stub + `/briefing` stub
- [x] `/sources` endpoint + source registry inicial

### Sprint 2 — Ingestion + Briefing Engine v1
- [x] Providers free-first (RSS + GDELT + Guardian opcional)
- [x] Endpoint `/news/search` com filtros principais
- [x] Briefing real com dedup + score + fallback anti-vazio
- [x] Modo `format=digest` para integração de agente
- [x] Persistência de artigos ingeridos (tabela `news_items`)
- [x] OpenAPI v1 inicial

### Verification Gates
- [x] Build local passa
- [x] Containers sobem
- [x] Migrações aplicam
- [x] Endpoints mínimos funcionam
- [x] `/news/search` retornando itens reais
- [x] `/briefing?format=digest` retornando digest real

## Notes
- Seguir estritamente Software Factory (INVESTIGATE -> PLAN -> EXECUTE -> VERIFY -> PR)
- Manter integração com Secretaria simples (`/briefing?format=digest&for_agent=1`)
