#!/usr/bin/env bash
set -euo pipefail

export PATH="/usr/local/bin:/usr/bin:/bin"
export TZ="America/Sao_Paulo"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PROJECT_DIR="${BOT_DIR:-$DEFAULT_DIR}"
LOG_FILE="$PROJECT_DIR/bot.log"
LOCK_FILE="/tmp/bot-instagram.lock"
NODE_BIN="$(command -v node || echo /usr/bin/node)"
MAX_LOG_BYTES=5242880 # 5 MB

cd "$PROJECT_DIR"

if [[ -f "$LOG_FILE" ]] && [[ "$(wc -c < "$LOG_FILE")" -gt "$MAX_LOG_BYTES" ]]; then
  tail -n 1000 "$LOG_FILE" > "$LOG_FILE.tmp" && mv "$LOG_FILE.tmp" "$LOG_FILE"
fi

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "[$(date -Iseconds)] Execução ignorada: outra instância já está rodando." >> "$LOG_FILE"
  exit 0
fi

EXIT_CODE=0
{
  echo "[$(date -Iseconds)] --- Início da execução ---"
  "$NODE_BIN" --max-old-space-size=256 "$PROJECT_DIR/index.js" || EXIT_CODE=$?
  echo "[$(date -Iseconds)] --- Fim da execução (exit=$EXIT_CODE) ---"
} >> "$LOG_FILE" 2>&1

exit "$EXIT_CODE"
