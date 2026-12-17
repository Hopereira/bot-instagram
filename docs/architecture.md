# Arquitetura Híbrida (`bot-instagram`)

## Fluxo de Desenvolvimento e Entrega

```text
Máquina Local (branch feat/*)
        |
        v  Pull Request
GitHub Actions CI (ci.yml)
  - Node syntax + JSON parse
  - bash -n + php -l
  - Dry-run seguro (PUBLISH_TO_INSTAGRAM=false)
  - Scanner de segredos + docker build
        |
        v  Merge em main + CI success
GitHub Actions Deploy (deploy.yml)
  ├── [Hostinger hPanel] FTPS (hostinger-pwa/ + oficina.json)
  └── [insta-vm] SSH (git pull --ff-only + npm ci ou docker build)
        └── (Alternativa IP efêmero: vm/auto-sync.sh via cron)
```

## Por que Docker no Local/VM e não na Hostinger?

- **Hostinger (hospedagem compartilhada hPanel):** oferece Apache + PHP 8.1+ gerenciado e HTTPS automático, mas não permite executar daemon Docker. Por isso, `hostinger-pwa/` usa PHP 8.1+ puro, `.htaccess` restritivo e `hopdanca_config.php` fora do `public_html`.
- **insta-vm (`e2-micro`, Debian 13, 1 GB RAM) e máquina local:** suportam Node.js 20 e Docker. O `Dockerfile` (`node:20-slim`, usuário não-root `node`, `--max-old-space-size=256`) permite execução efêmera e previsível sem manter servidor HTTP 24h consumindo RAM.

## Componentes Principais

- `config/oficina.json`: fonte única de verdade de negócio (marca, tom de voz, endereço, grade, valores e CTA).
- `data/posts.json`: fila oficial de postagens agendadas (`"ativo": false` por padrão).
- `index.js`: executor Node.js efêmero (lê `config/oficina.json`, gera legenda via `models/gemini-3.5-flash-lite` com fallback opcional `GEMINI_API_KEY_BACKUP`, e publica na Meta Graph API `v21.0` apenas se `PUBLISH_TO_INSTAGRAM=true`).
- `hostinger-pwa/`: PWA mobile para captura/recorte (`4:5`, `1:1`, `9:16`), geração de legenda, publicação imediata e endpoint autenticado (`vm-upload` / `vm-delete`) para mídia temporária da VM.
