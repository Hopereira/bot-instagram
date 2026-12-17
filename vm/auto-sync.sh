#!/usr/bin/env bash
set -euo pipefail

export PATH="/usr/local/bin:/usr/bin:/bin"
export TZ="America/Sao_Paulo"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PROJECT_DIR="${BOT_DIR:-$DEFAULT_DIR}"
LOG_FILE="$PROJECT_DIR/bot-sync.log"
LOCK_FILE="/tmp/bot-instagram-sync.lock"
MAX_LOG_BYTES=5242880 # 5 MB

cd "$PROJECT_DIR"

if [[ -f "$LOG_FILE" ]] && [[ "$(wc -c < "$LOG_FILE")" -gt "$MAX_LOG_BYTES" ]]; then
  tail -n 1000 "$LOG_FILE" > "$LOG_FILE.tmp" && mv "$LOG_FILE.tmp" "$LOG_FILE"
fi

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "[$(date -Iseconds)] Sync ignorado: outra instância já está rodando." >> "$LOG_FILE"
  exit 0
fi

{
  echo "[$(date -Iseconds)] Verificando atualizações em origin/main..."
  git fetch origin main

  LOCAL_REV="$(git rev-parse HEAD)"
  REMOTE_REV="$(git rev-parse origin/main)"

  if [[ "$LOCAL_REV" == "$REMOTE_REV" ]]; then
    echo "[$(date -Iseconds)] Nenhuma atualização pendente ($LOCAL_REV)."
    exit 0
  fi

  if [[ -n "$(git status --porcelain)" ]]; then
    echo "[$(date -Iseconds)] ERRO: working tree suja na VM; abortando git pull."
    exit 1
  fi

  CHANGED_FILES="$(git diff --name-only "$LOCAL_REV" "$REMOTE_REV")"
  git checkout main
  git pull --ff-only origin main

  if echo "$CHANGED_FILES" | grep -qE '^(package\.json|package-lock\.json)$'; then
    echo "[$(date -Iseconds)] Atualizando dependências Node (npm ci --omit=dev)..."
    npm ci --omit=dev
  fi

  if [[ "${VM_USE_DOCKER:-false}" == "true" ]] && echo "$CHANGED_FILES" | grep -qE '^(Dockerfile|docker-compose\.yml|package\.json|package-lock\.json|index\.js)$'; then
    echo "[$(date -Iseconds)] Reconstruindo imagem Docker local..."
    docker compose build --pull=false
  fi

  echo "[$(date -Iseconds)] Sync concluído: $LOCAL_REV -> $REMOTE_REV"
} >> "$LOG_FILE" 2>&1
