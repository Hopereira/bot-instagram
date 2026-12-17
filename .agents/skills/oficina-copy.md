# Skill: Oficina Copy (`oficina-copy.md`)

Regras editoriais para geração e revisão de legendas da **Oficina Virtual de Dança by Hebert Pereira** (`@hopdanca`):

1. **Fonte única de verdade:**
   - Ler sempre `config/oficina.json` para marca, tom de voz, endereço, grade de horários, professores, telefones/WhatsApp e valores vigentes.
   - **Nunca** inventar preços, promoções, horários ou unidades fora do que está em `config/oficina.json`.
2. **Tom de voz e formatação:**
   - Acolhedor, informal, direto, cultural e próximo, sem formalidade excessiva.
   - **Sem Markdown:** nunca usar `**negrito**`, `*itálico*`, crases ou títulos `#`, pois o Instagram exibe esses caracteres literalmente. Remover quaisquer resquícios antes de publicar.
   - Usar emojis com moderação e terminar com CTA convidando para chamar no WhatsApp `(24) 99828-5751`.
3. **Ortografia e hashtags:**
   - Revisar ortografia em português e nas hashtags (ex.: usar `#TerceiraIdade`, nunca `#TerçaIdade`).
4. **Regras por `media_type`:**
   - `FEED`: envia `caption` normalmente (gerada pelo Gemini ou via `legenda_fixa`).
   - `STORIES`: a Meta Graph API **não exibe legenda** em Stories. Não gerar legenda via Gemini nem enviar `caption` para `STORIES`; alertar o operador na UI/logs quando `STORIES` for selecionado.
5. **Campanhas com `legenda_fixa`:**
   - Quando o item da fila definir `legenda_fixa` (ex.: campanhas como *Dança Mais 2027*), preservar o texto fixo informado (apenas limpando eventual Markdown acidental) sem sobrescrever via Gemini.
