# bot-instagram

Projeto base em **Node.js** (`v20.19.2`) configurado na VM Debian (`insta-vm`) com `dotenv` para gerenciamento de variáveis de ambiente.

## Estrutura atual

- `package.json` — configuração do projeto e dependências (`dotenv`)
- `package-lock.json` — árvore exata de dependências instaladas
- `.gitignore` — proteção contra envio de `node_modules/`, `.env` e logs
- `README.md` — documentação do repositório

## Próximos passos

1. Criar o arquivo `.env` na raiz com as variáveis necessárias (`PORT`, tokens e webhooks) sem versioná-lo.
2. Estruturar o ponto de entrada da aplicação (`index.js`) e os módulos de automação/webhook.
3. Configurar execução contínua na VM (ex.: `systemd` ou `PM2`).

## Operação, agendamento e logs (`insta-vm`)

- **Agendamento:** executado via `cron` chamando `run-bot.sh` (terças e quintas às 11:00, fuso `America/Sao_Paulo`).
- **Execução leve:** sem daemon Node 24h; `run-bot.sh` usa `flock` contra sobreposição e `--max-old-space-size=256`.
- **Logs:** gravados em `bot.log` (ignorado pelo Git) com rotação simples ao ultrapassar 5 MB (`tail -n 50 ~/bot-instagram/bot.log`).
- **Fila de posts:** gerenciada em `posts.json` (itens com `"ativo": true` e `"media_type": "FEED"` ou `"STORIES"`). O histórico publicado fica em `bot-state.json` (ignorado pelo Git).

## Validação e renovação do token da Meta

O bot usa um token de usuário do sistema (`SYSTEM_USER`, conta `hopdanca`, ID `61597702051068`) da app `Manage messaging & content on` (`1599938562347282`), sem expiração automática (`expires_at: 0`). Mesmo assim, ele pode ser invalidado em caso de revogação manual ou alteração de permissões no portfólio.

- **Verificar validade atual:** dentro de `~/bot-instagram`, carregue o ambiente com `set -a && source .env && set +a` e rode `curl -s "https://graph.facebook.com/v21.0/debug_token?input_token=$IG_ACCESS_TOKEN&access_token=$IG_ACCESS_TOKEN" ; echo`.
- **Gerar novo token se necessário:**
  1. Acesse **Meta Business Suite → Definições → Utilizadores → Utilizadores do sistema → `hopdanca`**.
  2. Confirme acesso total à app `1599938562347282` e à conta `@hopdanca` (`17841475170283145`).
  3. Clique em **Gerar token**, marque `instagram_basic` e `instagram_content_publish` (expiração `Nunca`, se disponível).
  4. Atualize `IG_ACCESS_TOKEN` em `~/bot-instagram/.env` e mantenha `chmod 600 ~/bot-instagram/.env`.
