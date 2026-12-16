



#!/usr/bin/env bash
set -euo pipefail

REPO_NAME="bot-instagram"
VISIBILITY="--private" # Mude para --public se preferir repositório público

echo "==> Verificando ferramentas necessárias (git e gh)..."
command -v git >/dev/null 2>&1 || { echo "Erro: 'git' não está instalado. Instale com: sudo apt install -y git"; exit 1; }
command -v gh  >/dev/null 2>&1 || { echo "Erro: 'gh' (GitHub CLI) não está instalado. Veja: https://cli.github.com/"; exit 1; }

echo "==> Verificando autenticação no GitHub CLI..."
if ! gh auth status >/dev/null 2>&1; then
  echo "Você ainda não está autenticado no 'gh'. Execute: gh auth login"
  exit 1
fi

echo "==> Verificando e atualizando .gitignore..."
touch .gitignore
for entry in "node_modules/" ".env" "*.log"; do
  if ! grep -qxF "$entry" .gitignore; then
    echo "$entry" >> .gitignore
    echo "Adicionado '$entry' ao .gitignore"
  fi
done

# Garante que .env nunca fique rastreado caso já tenha sido adicionado antes
git rm --cached .env 2>/dev/null || true

echo "==> Criando README.md..."
cat << 'EOF' > README.md
# bot-instagram

Projeto base em **Node.js** (`v20.19.2`) configurado na VM Debian (`insta-vm`) com `dotenv` para gerenciamento de variáveis de ambiente.

## Estrutura atual

- `package.json` — configuração do projeto e dependências (`dotenv`)
- `.gitignore` — proteção contra envio de `node_modules/`, `.env` e logs
- `README.md` — documentação inicial do repositório

## Próximos passos

1. Criar o arquivo `.env` na raiz com as variáveis necessárias (`PORT`, tokens e webhooks) sem versioná-lo.
2. Estruturar o ponto de entrada da aplicação (`index.js`) e os módulos de automação/webhook.
3. Configurar execução contínua na VM (ex.: `systemd` ou `PM2`).
