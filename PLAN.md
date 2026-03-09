# NewsIntel API — Plano de Implantação (Software Factory)

## Status
- Fase atual: **PLAN**
- Base: PRD inicial enviado pelo Gabriel (`newsintel_prd...docx`)
- Objetivo: API de briefing de notícias personalizada por perfil do X, com foco **free-first** e integração simples com subagent Secretaria.

## 1) Problem Statement
Hoje não existe uma API própria, estável e orientada a agente para entregar briefing diário personalizado (local + global + multi-perspectiva) com filtros e schema consistente.

## 2) Restrições e decisões de produto
1. **Custo**: prioridade total para stack e fontes gratuitas.
2. **Integração com Secretaria**: endpoint pronto para consumo por agente (`/briefing?format=digest`) + schema simples.
3. **Qualidade**: gate de fonte confiável e diversidade mínima de viés.
4. **Autonomia operacional**: scheduler diário + cache + fallback.

## 3) Decisão crítica (X.com, modo free)
Como o acesso oficial do X API pode exigir plano pago/limitado, o projeto terá arquitetura por adaptadores:

- `profile-provider=x-browser` (MVP free): extração de sinais via sessão autenticada no browser relay (seguindo política/limites).
- `profile-provider=manual` (fallback): usuário informa handles/interesses/país.
- `profile-provider=x-api` (opcional futuro): quando houver chave/limite viável.

Assim o produto não fica bloqueado por preço da API do X.

## 4) Arquitetura v1 (MVP)
- Runtime: Node.js 22 + TypeScript + Fastify
- DB: PostgreSQL
- Cache: Redis
- Queue/Scheduler: pg-boss + cron
- Fontes de notícia (free-first):
  - RSS de fontes curadas
  - GDELT DOC API (sem chave)
  - Guardian Open Platform (free non-commercial)

## 5) Endpoints v1
- `GET /healthz`
- `GET /profile`
- `POST /profile/sync`
- `GET /briefing`
  - filtros: `country`, `topics`, `bias`, `since_hours`, `limit`, `lang`
  - `format=digest` para consumo direto por agente
- `GET /news/search`
- `POST /briefing/feedback`

## 6) Integração com Secretaria (design contract)
- Resposta estável com envelope:
  - `status`, `generated_at`, `cache_hit`, `sections`, `meta`
- Modo agente:
  - `GET /briefing?format=digest&for_agent=1`
  - retorna markdown pronto + metadados de confiança/diversidade.
- Garantia de compatibilidade:
  - versionamento de payload via `schema_version`.

## 7) Roadmap de execução (fases)
### P1 — Foundation
- Scaffold projeto, auth por API key, Postgres/Redis/pg-boss, source registry.
- DoD: app sobe em docker, health ok, migrações ok.

### P2 — Ingestion + Ranking
- Coleta RSS/GDELT/Guardian, dedup URL+semântico, score (recência/relevância/qualidade).
- DoD: `/news/search` retorna dados deduplicados com score.

### P3 — Profile Intelligence
- Implementar providers (`manual`, `x-browser`) e normalização de perfil (país/tópicos/língua).
- DoD: `/profile` funcional + sync diário.

### P4 — Briefing Engine
- Montagem de briefing por seções + gates (qualidade/diversidade) + digest markdown.
- DoD: `/briefing` e `/briefing?format=digest` prontos para Secretaria.

### P5 — Observabilidade + Hardening
- métricas, logs estruturados, alertas de stale data, retries/rate-limits.
- DoD: runbook e SLO mínimo operacional.

## 8) Métricas de sucesso (DoD global)
- p95 briefing cache hit < 300ms
- briefing cache miss < 5s
- >= 90% dos briefings com diversidade de viés mínima
- >= 99% jobs diários sem falha crítica

## 9) Rollout
1. Shadow mode (sem consumo externo)
2. Secretaria em modo read-only (consome, não age)
3. Produção diária 07:00 com fallback para briefing anterior

## 10) Riscos principais
- Dependência de sinais do X no modo free
- Qualidade heterogênea de RSS
- Limites de rate em fontes públicas

Mitigação: provider fallback, cache agressivo, registry curado, gating de confiabilidade.
