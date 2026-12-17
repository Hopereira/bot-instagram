# bot-instagram (`@hopdanca`)

Automação e publicador móvel da **Oficina Virtual de Dança by Hebert Pereira** (em parceria com **A2 Studio de Dança / Studio Leandro Marques**).

## Estrutura do Projeto

- `AGENTS.md` — regras de governança, segurança e padrões do projeto.
- `config/oficina.json` — fonte única de verdade com grade, valores, endereço e tom de voz.
- `config/.env.example` — modelo de variáveis de ambiente (sem segredos).
- `data/posts.json` — fila oficial de postagens (`"ativo": false` por padrão).
- `index.js` — executor Node.js efêmero (Gemini `models/gemini-3.5-flash-lite` + Meta Graph API `v21.0`).
- `hostinger-pwa/` — PWA mobile em PHP 8.1+ para recorte (`4:5`, `1:1`, `9:16`), legenda e publicação imediata na Hostinger.
- `vm/` — scripts operacionais (`vm/run-bot.sh`, `vm/auto-sync.sh`) para a `insta-vm` (`e2-micro`, Debian 13).
- `Dockerfile` e `docker-compose.yml` — execução enxuta em container não-root (`node:20-slim`, limite de memória).
- `.github/workflows/` — `ci.yml` (validações + dry-run + scanner de segredos) e `deploy.yml` (Hostinger FTPS + VM SSH com travas).
- `docs/` — [architecture.md](docs/architecture.md) e [runbook.md](docs/runbook.md).

## Validação Local Rápida (Modo Seguro)

```bash
npm ci
node --check index.js
PUBLISH_TO_INSTAGRAM=false node index.js
```

## Operação, Agendamento e Token Meta

Consulte o passo a passo completo de Secrets, Hostinger, swap na `e2-micro`, cron, Docker, renovação de token (`SYSTEM_USER` `hopdanca`, app `1599938562347282`) e rollback em [docs/runbook.md](docs/runbook.md).
