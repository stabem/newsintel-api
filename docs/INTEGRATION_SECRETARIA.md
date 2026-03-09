# Integração NewsIntel API ↔ Secretaria Subagent

## Objetivo
Permitir que a Secretaria consuma briefing diário com mínimo acoplamento.

## Endpoint principal
`GET /briefing/agent`

(atalho equivalente: `GET /briefing?format=digest&for_agent=1`)

Headers recomendados:
- `Authorization: Bearer <API_KEY>`
- `x-workspace-id: secretaria` (ou outro tenant/workspace)

## Contrato de resposta (v1)
```json
{
  "schema_version": "1.0",
  "status": "ok|degraded|stale",
  "generated_at": "ISO-8601",
  "cache_hit": true,
  "digest_markdown": "...",
  "meta": {
    "items": 15,
    "diversity_score": 0.74,
    "stale_reason": null
  },
  "sections": {
    "breaking": [],
    "local": [],
    "world": [],
    "topics": []
  },
  "agent_contract": {
    "name": "secretaria.newsintel",
    "version": "1.0",
    "ready": true
  }
}
```

## Regras de consumo pela Secretaria
1. Se `status=ok`, usar `digest_markdown` direto.
2. Se `status=degraded|stale`, incluir aviso no topo da mensagem.
3. Se erro HTTP, fallback para `/briefing?date=yesterday&format=digest&for_agent=1`.

## Filtros suportados
- `country=BR`
- `topics=ai,crypto,macro`
- `bias=center,left,right`
- `since_hours=24`
- `limit=15`
- `lang=pt,en`

## Exemplos rápidos
```bash
# briefing pronto para agente
curl -H "Authorization: Bearer $API_KEY" \
  "http://HOST:8090/briefing/agent?country=BR&topics=ai,macro&limit=12"

# atualizar perfil com sinais de preferência do X (x-browser mode)
curl -X POST -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \
  -d '{"mode":"x-browser","x_username":"gabriel_stl","free_text":"ai crypto macro markets"}' \
  "http://HOST:8090/profile/sync"
```

## Já disponível na v1
- `POST /profile/sync` com `mode=manual|x-browser` para atualizar interesses do usuário
- `GET /profile/sync` para listar jobs recentes de sync do usuário
- `GET /profile/sync/{syncJobId}` para consultar status do job
- `POST /briefing/feedback` para feedback (`item_id` não vazio; `signal`: `like|skip|save|irrelevant`)
- `GET /readyz` para readiness operacional (db/redis/queue; 200 pronto, 503 não pronto)
- `GET /ops/status` para status operacional detalhado (db/redis/queue/providers)

## Futuro
- endpoint `/briefing/actions` para Secretaria mandar ações em lote.
