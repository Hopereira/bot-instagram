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
