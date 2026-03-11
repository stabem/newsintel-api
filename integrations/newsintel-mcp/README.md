# NewsIntel MCP Server

MCP server para integrações dinâmicas com NewsIntel usando **token do próprio usuário** (`apiToken`) em cada chamada.

## Objetivo

Padronizar integração para IA/assistentes (ex.: secretaria) sem acoplamento por usuário no backend do MCP.

## Ferramentas expostas

1. `newsintel_sync_profile`
   - Sincroniza perfil (`manual`, `x-browser`, `x-api`)
   - Aceita `topics`, `free_text`, `x_username`

2. `newsintel_get_profile`
   - Busca perfil/interesses atuais do usuário

3. `newsintel_get_news_briefing`
   - Busca feed personalizado com filtros opcionais (`topics`, `country`, `lang`, `limit`)

## Configuração

Variáveis:

- `NEWSINTEL_API_BASE` (opcional)
  - default: `https://newsintelapi.com`

## Execução

```bash
cd integrations/newsintel-mcp
npm install
npm start
```

## Exemplo de uso (tool args)

```json
{
  "apiToken": "ni_live_xxx...",
  "topics": ["spfc", "crypto", "macro"],
  "country": "BR",
  "lang": ["pt", "en"],
  "limit": 20
}
```

## Nota de segurança

- O `apiToken` é por usuário final e deve ser tratado como segredo.
- Não faça log de tokens em texto puro.
