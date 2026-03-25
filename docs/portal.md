# Web Portal

NewsIntel API ships a self-serve web portal with X-style dark UI.

## Endpoints

- `GET /portal` — portal HTML
- `GET /portal.js` — client script

## Self-Serve Flow

1. **Connect with X** (public, no bearer token required)
2. Authorize on X
3. Receive API key on callback success page (**shown once**)
4. Open **Dashboard** and load cards from `/briefing` (fallback to `/news/search`)

## Dashboard Features

- Dark modern shell with functional left menu: **Connect**, **Dashboard**, **API Key**, **Settings**
- Header with quick service status (`/healthz`) and manual **Refresh**
- Data-weighted, treemap-like card grid sorted by `focus_score` (highest first)
- Supports `image_url`/`thumbnail_url` when present, with graceful visual fallback
- Responsive behavior for desktop/tablet/mobile
- Local API key cache in browser localStorage (`newsintel_api_key`)

## Security Notes

- OAuth `state` is anti-CSRF, TTL-bound, and single-use (replay blocked)
- Callback failures return safe generic errors (no token/key leakage)
- Plaintext dynamic key is never stored in DB and is only visible in callback success HTML
- Self-serve endpoints have route-level rate limits
