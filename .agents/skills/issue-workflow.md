# Skill: Issue Workflow (`issue-workflow.md`)

Fluxo obrigatório para executar 1 issue/tarefa por vez neste repositório:

1. **Sincronizar e criar branch:**
   - Garantir working tree limpa em `main` atualizada (`git fetch origin && git status`).
   - Criar branch dedicada (`feat/...`, `fix/...`, `docs/...`). Nunca commitar direto em `main`.
2. **Escopo mínimo:**
   - Alterar apenas os arquivos estritamente necessários para a tarefa.
   - Não tocar em `assets/` existentes nem quebrar caminhos esperados pelo `cron` da `insta-vm`.
3. **Validação local obrigatória:**
   - `node --check index.js`
   - `JSON.parse` em todos os `.json` alterados (`config/oficina.json`, `data/posts.json`, `hostinger-pwa/manifest.json`, `package.json`).
   - `bash -n` em todos os `.sh` (`setup-git.sh`, `run-bot.sh`, `vm/run-bot.sh`, `vm/auto-sync.sh`).
   - `php -l` em `hostinger-pwa/api.php` e `hostinger-pwa/config.example.php`.
   - Dry-run seguro: `PUBLISH_TO_INSTAGRAM=false node index.js` (deve encerrar com exit code `0` e sem chamadas externas).
4. **Scanner de segredos:**
   - Conferir `git status` e `git diff --stat`.
   - Garantir que `.env`, `config.php`, `hopdanca_config.php`, `*.key`, `*.pem`, `bot-state.json` e padrões de chaves (`AIza...`, `EAA...`) não estejam rastreados.
5. **PR, revisão e fechamento:**
   - Fazer push da branch para `origin`.
   - Abrir Pull Request via `gh pr create` com resumo objetivo, resultados reais das validações e eventuais passos manuais pós-merge.
   - Fechar a issue associada somente após o merge do PR em `main`.
