# insta-vm (`e2-micro`, Debian 13, 1 GB RAM)

Papel da VM no ecossistema `@hopdanca`:
- Executar o agendador (`cron`) no fuso `America/Sao_Paulo` sem manter servidor HTTP 24h.
- Rodar `index.js` (via Node.js 20 nativo ou container Docker enxuto) com limite de memória (`--max-old-space-size=256` / `mem_limit: 320m`).
- Manter o histórico local em `bot-state.json` e credenciais em `.env` (`chmod 600`), ambos fora do Git.

## Scripts
- `run-bot.sh` (raiz): mantido para compatibilidade imediata com o `crontab` existente.
- `vm/run-bot.sh`: wrapper equivalente padronizado dentro de `vm/`.
- `vm/auto-sync.sh`: alternativa *pull-based* com `flock` para sincronizar `origin/main` caso a VM utilize IPv4 efêmero (sem SSH fixo no GitHub Actions).
