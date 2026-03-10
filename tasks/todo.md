# NewsIntel API — Active Tasks

## Phase: Execution

### Sprint 0 — Foundation do Projeto
- [x] Ler PRD inicial e extrair requisitos-base
- [x] Definir restrições (free-first + integração Secretaria)
- [x] Definir arquitetura por adaptadores para perfil X (manual/x-browser/x-api)
- [x] Especificar schema de dados v1 (UserProfile, NewsItem, BriefingEnvelope)
- [x] Definir source registry inicial (lista + score + bias)
- [x] Criar OpenAPI v1 dos endpoints principais
- [x] Definir plano de deploy (dev/staging/prod) com docker-compose

### Sprint 1 — Execution Packet P1
- [x] Scaffold Fastify + TypeScript + lint/test + docker
- [x] Migrações iniciais Postgres
- [x] Redis cache + pg-boss jobs (worker ativo para `profile.sync`)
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

### Sprint 3 — Profile Intelligence + Secretaria Contract
- [x] `POST /profile/sync` com `mode=manual|x-browser`
- [x] Inferência de tópicos por sinais de texto
- [x] Persistência de sinais (`user_profile_signals`)
- [x] Scheduler diário inicial
- [x] Contrato agente pronto em `/briefing/agent`
- [x] Feedback endpoint (`/briefing/feedback`) para loop de ranking
- [x] Personalização por feedback (boost de fonte/tópico)

### Sprint 4 — Job Tracking + Hardening
- [x] Persistência e consulta de jobs de profile sync (`profile_sync_jobs`)
- [x] Feedback scoring com recência (decay) e pesos mais fortes
- [x] Retry/timeout de providers remotos (GDELT/Guardian)
- [x] Rate limit global de API
- [x] Endpoint operacional `/ops/status`

### Verification Gates
- [x] Build local passa
- [x] Containers sobem
- [x] Migrações aplicam
- [x] Endpoints mínimos funcionam
- [x] `/news/search` retornando itens reais
- [x] `/briefing?format=digest` retornando digest real
- [x] `/briefing/agent` retornando `digest_markdown` + `agent_contract`
- [x] `/profile/sync` retornando `sync_job_id` + consulta de status
- [x] `/ops/status` retornando health de db/redis/queue/providers

### Sprint 5 — OSS Audit (Issue #100)
- [ ] INVESTIGATE: mapear riscos de encoding (RSS utf8/latin1/cp1252) com casos reais BR
- [ ] INVESTIGATE: varredura de UI copy/style drift (portal + oauth + estados de erro)
- [ ] INVESTIGATE: validar inexistência de mock/debug leakage em produção e fallback
- [ ] PLAN: classificar findings por severidade (critical/high/medium) com owner + PR target
- [ ] EXECUTE: corrigir findings críticos primeiro com PRs pequenos e verificáveis
- [ ] VERIFY: rerun CI + smoke de `/portal`, `/news/search`, `/oauth/x/callback` e `/healthz`
- [ ] REVIEW: publicar resumo OSS readiness com evidências (checks/logs/risco residual)

## Notes
- Seguir estritamente Software Factory (INVESTIGATE -> PLAN -> EXECUTE -> VERIFY -> PR)
- Integração da Secretaria deve preferir `/briefing/agent` (equivalente a `for_agent=1`)
