# AGENTS.md — Governança Global (`bot-instagram`)

## 1. Contexto do Projeto
- **Marca:** Oficina Virtual de Dança by Hebert Pereira (em parceria com A2 Studio de Dança / Studio Leandro Marques).
- **Conta alvo:** `@hopdanca` (IG User ID público: `17841475170283145`).
- **App Meta:** `Manage messaging & content on` (App ID público: `1599938562347282`).
- **Usuário do sistema Meta:** `hopdanca` (ID público: `61597702051068`).
- **Local:** Rua do Imperador, 797, Sobrado — Centro, Petrópolis - RJ.

## 2. Arquitetura Híbrida
- **GitHub (`Hopereira/bot-instagram`):** código-fonte, governança, documentação, workflows de CI/CD e `assets/` oficiais. Nunca versionar uploads temporários, `.env`, `config.php`, `hopdanca_config.php`, logs ou `bot-state.json`.
- **Hostinger (`hostinger-pwa/`):** hospedagem compartilhada com PHP 8.1+, HTTPS forçado via `.htaccess`, **sem Docker**. Recebe deploy via FTPS apenas dos arquivos de `hostinger-pwa/` e cópia de `config/oficina.json`.
- **insta-vm (Google Cloud `e2-micro`, Debian 13, 1 GB RAM):** fuso `America/Sao_Paulo`, Node.js 20 (ou Docker enxuto opcional), execução sob demanda via `cron` + `flock` + `--max-old-space-size=256` (sem servidor HTTP 24h).

## 3. Fonte Única de Verdade e APIs
- **Dados de negócio:** `config/oficina.json` é a fonte única de verdade (horários, professores, valores, endereço, WhatsApp, tom de voz). Nunca duplicar dados hardcoded de grade/preços em múltiplos arquivos quando puder ler de `config/oficina.json`.
- **Gemini API:** modelo padrão `models/gemini-3.5-flash-lite`, com fallback opcional para `GEMINI_API_KEY_BACKUP` em erros HTTP `402`, `429` e `5xx`.
- **Meta Graph API:** versão `v21.0`. Fluxo obrigatório:
  1. `POST /{IG_USER_ID}/media`
  2. `GET /{container_id}?fields=status_code,status` (aguardar `FINISHED`)
  3. `POST /{IG_USER_ID}/media_publish`

## 4. Regras de Segurança (Invioláveis)
1. **Nunca** ler, imprimir em logs, expor no frontend ou commitar `.env`, `config.php`, `hopdanca_config.php`, tokens, senhas ou chaves privadas.
2. **Nunca** executar `PUBLISH_TO_INSTAGRAM=true` em testes locais, CI ou validações automatizadas.
3. **1 tarefa por branch:** nunca fazer push direto em `main`; trabalhar em branch dedicada e abrir PR para revisão.
4. **Preservar `assets/`:** não remover, renomear ou alterar imagens existentes em `assets/` (ex.: `assets/pilotp1-1.jpeg`).
5. **Compatibilidade na VM:** manter `index.js` e `run-bot.sh` compatíveis com o `cron` atual da `insta-vm` até migração documentada em `docs/runbook.md`.

## 5. Critério de Entrega
Toda entrega deve incluir:
1. Execução das validações obrigatórias (`node --check`, `JSON.parse`, `bash -n`, `php -l`, dry-run `PUBLISH_TO_INSTAGRAM=false node index.js` e checagem Docker quando aplicável).
2. `git status` limpo de arquivos não rastreados indevidos e `git diff --stat`.
3. Resumo objetivo do que foi alterado, validado e quaisquer pendências explícitas.
