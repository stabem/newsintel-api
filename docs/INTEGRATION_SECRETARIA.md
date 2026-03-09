# Integração NewsIntel API ↔ Secretaria Subagent

## Objetivo
Permitir que a Secretaria consuma briefing diário com mínimo acoplamento.

## Endpoint principal
`GET /briefing?format=digest&for_agent=1`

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

## Já disponível na v1
- `POST /profile/sync` com `mode=manual|x-browser` para atualizar interesses do usuário
- `POST /briefing/feedback` para feedback (`signal`: like|skip|save|irrelevant)

## Futuro
- endpoint `/briefing/actions` para Secretaria mandar ações em lote.
