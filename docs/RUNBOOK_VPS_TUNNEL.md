# Runbook — Deploy VPS + Cloudflare Tunnel (`newsintelapi.com`)

## Escopo
Subir `newsintel-api` (API + portal `/portal`) em Docker Compose na VPS e expor via Cloudflare Tunnel com HTTPS.

## Pré-requisitos
- VPS com Docker + Docker Compose plugin
- `cloudflared` autenticado (`~/.cloudflared/cert.pem` + tunnel já criado)
- Domínio gerenciado no Cloudflare DNS (zona correta)
- `.env` local preenchido (NÃO commitar segredos)

## 1) Runtime persistente (API + portal)
No diretório do projeto:

```bash
cd /home/deploy/clawd/projects/newsintel-api
cp -n .env.example .env
# editar .env com segredos reais

docker compose up --build -d
```

Validação local:

```bash
curl -sS http://127.0.0.1:8090/healthz
curl -sS -o /tmp/portal.html -w '%{http_code}\n' http://127.0.0.1:8090/portal
```

Esperado:
- `/healthz` → `{"success":true,...}`
- `/portal` → HTTP `200`

Persistência:
- serviços no `docker-compose.yml` usam `restart: unless-stopped`
- após reboot do host + Docker daemon, containers sobem automaticamente

## 2) Tunnel (cloudflared)
Arquivo de ingress local (fora do repo): `~/.cloudflared/config.yml`

Trecho necessário:

```yaml
ingress:
  - hostname: newsintelapi.com
    service: http://127.0.0.1:8090
  - hostname: www.newsintelapi.com
    service: http://127.0.0.1:8090
  - service: http_status:404
```

Reiniciar tunnel (container existente):

```bash
docker restart bybit-agents-cloudflared
```

Logs do tunnel:

```bash
docker logs -f --tail 100 bybit-agents-cloudflared
```

## 3) DNS/Domain mapping (Cloudflare)
Criar/validar registros DNS na zona do domínio:

- `newsintelapi.com` → CNAME para `<TUNNEL_ID>.cfargotunnel.com` (proxied)
- `www.newsintelapi.com` → CNAME para `<TUNNEL_ID>.cfargotunnel.com` (proxied)

`<TUNNEL_ID>` atual:
- `6d94990c-a932-48cb-91ef-d099710f8b22`

Exemplo alvo:
- `6d94990c-a932-48cb-91ef-d099710f8b22.cfargotunnel.com`

## 4) Verificação pública
Após propagação DNS:

```bash
curl -i https://newsintelapi.com/healthz
curl -i https://newsintelapi.com/portal
```

Critério de aceite:
- `https://newsintelapi.com/healthz` retorna HTTP 200 e payload JSON de health
- `https://newsintelapi.com/portal` retorna HTTP 200 e HTML do portal
- certificado TLS válido no domínio

## 5) Operação
### Start
```bash
cd /home/deploy/clawd/projects/newsintel-api
docker compose up -d
```

### Stop
```bash
cd /home/deploy/clawd/projects/newsintel-api
docker compose down
```

### Restart
```bash
cd /home/deploy/clawd/projects/newsintel-api
docker compose up -d --build
```

### Logs
```bash
cd /home/deploy/clawd/projects/newsintel-api
docker compose logs -f --tail 200 newsintel-api
```

## Rollback rápido
Rollback para imagem anterior (sem alterar banco):

1. Identificar imagem anterior do serviço
```bash
docker images | grep newsintel-api-newsintel-api
```
2. Fixar tag digest anterior em `docker-compose.yml` (temporário) **ou** retaggear imagem anterior para `latest`
3. Recriar serviço
```bash
docker compose up -d --no-deps newsintel-api
```

Se rollback exigir schema antigo, aplicar processo reverso de migração somente com backup validado.

## Evidências desta execução (VPS)
- `docker compose up --build -d` executado com sucesso
- `curl http://127.0.0.1:8090/healthz` → sucesso
- `curl http://127.0.0.1:8090/portal` → HTTP 200
- `docker restart bybit-agents-cloudflared` + logs com conexões do tunnel registradas
