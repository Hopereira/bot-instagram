# Skill: Hostinger PHP Guard (`hostinger-php-guard.md`)

Checklist obrigatório de segurança para arquivos PHP 8.1+ em `hostinger-pwa/` (hospedagem compartilhada hPanel, sem Docker):

1. **Configuração sensível fora do `public_html`:**
   - Priorizar carregamento de `hopdanca_config.php` fora da raiz pública (`dirname(__DIR__, 1)` ou `dirname(__DIR__, 2)`).
   - Fallback opcional local (`__DIR__ . '/config.php'`) deve estar estritamente bloqueado por `.htaccess` (`Require all denied` / `Deny from all`).
   - Nunca versionar `config.php` ou `hopdanca_config.php`; versionar apenas `config.example.php` com placeholders.
2. **Transporte e listagem:**
   - `.htaccess` na raiz de `hostinger-pwa/` deve forçar HTTPS (`RewriteCond %{HTTPS} !=on`) e desativar listagem de diretórios (`Options -Indexes`).
3. **Sessão e CSRF:**
   - Cookies de sessão com `httponly => true`, `samesite => 'Strict'`, `secure => true` (quando HTTPS ativo) e `use_strict_mode = 1`.
   - Toda ação mutável autenticada por sessão (`logout`, `caption`, `publish`) deve validar token CSRF via header (`X-CSRF-Token`) com `hash_equals`.
   - Comparação de senha com `hash_equals` / `password_verify` (nunca `==`).
4. **Upload e arquivos temporários (`tmp/`):**
   - Validar tamanho máximo de `8 MB` (`8 * 1024 * 1024` bytes) e tipo MIME real via `finfo` (`image/jpeg` apenas).
   - `tmp/.htaccess` deve desativar listagem e bloquear execução de scripts (`php`, `phtml`, `phar`, `sh`, `pl`, `py`, `cgi`).
   - Remover o arquivo temporário em bloco `finally` após a tentativa de publicação na Meta.
   - Executar limpeza automática de arquivos residuais em `tmp/` com mais de `2 horas` (`7200s`).
5. **Autenticação de automação (`vm-upload` / `vm-delete`):**
   - Validar header `X-VM-Upload-Token` com `hash_equals` contra `vm_upload_token` da configuração; nunca aceitar upload sem token válido.
6. **Lint obrigatório:**
   - Todo arquivo `.php` deve passar em `php -l` sem erros ou warnings de sintaxe.
