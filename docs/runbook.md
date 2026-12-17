# Runbook Operacional (`bot-instagram`)

## 1. GitHub Secrets e Variables (Deploy Automático)

Por padrão, os jobs de deploy ficam desligados até você habilitar as variáveis abaixo em **Settings -> Secrets and variables -> Actions**.

### Variables
- `ENABLE_HOSTINGER_DEPLOY`: defina `true` para ativar o deploy FTPS na Hostinger.
- `ENABLE_VM_DEPLOY`: defina `true` para ativar o deploy SSH na `insta-vm`.
- `VM_PORT`: porta SSH da VM (padrão `22`).
- `VM_USE_DOCKER`: `true` para rodar `docker compose build --pull=false` na VM, ou `false` para `npm ci --omit=dev`.

### Secrets (Hostinger)
- `HOSTINGER_FTP_HOST`: host FTP/FTPS da Hostinger.
- `HOSTINGER_FTP_USER`: usuário FTP.
- `HOSTINGER_FTP_PASS`: senha FTP (recomendado **não** conter vírgula `,`, pois o `lftp -u user,pass` usa vírgula como separador).
- `HOSTINGER_REMOTE_DIR`: diretório remoto do subdomínio (ex.: `/public_html/hopdanca`).

### Secrets (insta-vm)
- `VM_HOST`: IP ou hostname da `insta-vm`.
- `VM_USER`: usuário SSH (ex.: `tecnologiacloudmmc`).
- `VM_SSH_KEY`: chave privada SSH dedicada para deploy.
- `VM_KNOWN_HOSTS`: saída de `ssh-keyscan -H <VM_HOST>` para `StrictHostKeyChecking=yes`.
- `VM_APP_DIR`: caminho do projeto na VM (ex.: `/home/tecnologiacloudmmc/bot-instagram`).

> **Dica (IPv4 efêmero na GCP):** se a `insta-vm` não tiver IP fixo, mantenha `ENABLE_VM_DEPLOY=false` e agende `vm/auto-sync.sh` no `cron` da VM (pull seguro a partir de `origin/main`).

---

## 2. Configuração da Hostinger (`hostinger-pwa/`)

1. Copie `hostinger-pwa/config.example.php` para **fora do `public_html`** com o nome `hopdanca_config.php` (um ou dois níveis acima de `api.php`) e preencha os valores reais.
2. Nunca versione `config.php` ou `hopdanca_config.php` no Git.
3. Garanta que `hostinger-pwa/.htaccess` e `hostinger-pwa/tmp/.htaccess` estejam ativos no servidor Apache.

---

## 3. Configuração da `insta-vm` (`e2-micro`, Debian 13, 1 GB RAM)

### Swap de 1–2 GB (recomendado para evitar OOM)
```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### Fuso horário e `.env`
```bash
sudo timedatectl set-timezone America/Sao_Paulo
cp config/.env.example .env
chmod 600 .env
```

### Docker na VM (opcional)
O `docker-compose.yml` monta `./state:/app/state` (com `STATE_FILE=/app/state/bot-state.json`) e `./data/posts.json:/app/data/posts.json:ro`:
```bash
mkdir -p state
docker compose build
docker compose run --rm bot
```

### Compatibilidade de `crontab` e Migração
- O `run-bot.sh` e o `posts.json` na **raiz** foram preservados para não quebrar o `crontab` atual da `insta-vm`.
- O `index.js` lê `data/posts.json` por padrão e faz fallback para `./posts.json` caso `data/posts.json` não exista.
- Quando quiser migrar o `crontab` para `vm/run-bot.sh`:
  ```cron
  0 11 * * 2,4 /home/tecnologiacloudmmc/bot-instagram/vm/run-bot.sh
  */15 * * * * /home/tecnologiacloudmmc/bot-instagram/vm/auto-sync.sh
  ```
- Para testar/reiniciar o cron: `sudo systemctl restart cron && crontab -l`.

---

## 4. Renovação do Token da Meta (`@hopdanca`)

- **App Meta:** `Manage messaging & content on` (`1599938562347282`)
- **System User:** `hopdanca` (`61597702051068`)
- **Conta Instagram:** `@hopdanca` (`17841475170283145`)

1. Verifique a validade atual na VM (sem imprimir o token em logs):
   ```bash
   set -a && source .env && set +a
   curl -s "https://graph.facebook.com/v21.0/debug_token?input_token=$IG_ACCESS_TOKEN&access_token=$IG_ACCESS_TOKEN" ; echo
   ```
2. Se precisar gerar novo token:
   - Acesse **Meta Business Suite -> Definições -> Utilizadores -> Utilizadores do sistema -> `hopdanca`**.
   - Confirme acesso à app `1599938562347282` e à conta `@hopdanca` (`17841475170283145`).
   - Gere token com `instagram_basic` e `instagram_content_publish`.
   - Atualize `IG_ACCESS_TOKEN` em `.env` (VM) e em `hopdanca_config.php` (Hostinger).

---

## 5. Rollback Rápido

- **Via GitHub (recomendado):**
  ```bash
  git revert <commit_problematico>
  git push origin main
  ```
- **Emergência na `insta-vm`:**
  ```bash
  cd /home/tecnologiacloudmmc/bot-instagram
  git log -n 5 --oneline
  git checkout <commit_anterior_estavel>
  ```
