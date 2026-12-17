const fs = require('fs');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '.env') });

const geminiApiKey = process.env.GEMINI_API_KEY;
const geminiApiKeyBackup = process.env.GEMINI_API_KEY_BACKUP;
const igUserId = process.env.IG_USER_ID;
const igAccessToken = process.env.IG_ACCESS_TOKEN;
const publishToInstagram = process.env.PUBLISH_TO_INSTAGRAM === 'true';
const graphApiVersion = process.env.IG_GRAPH_VERSION || 'v21.0';
const manualImageUrl = process.env.POST_IMAGE_URL;
const manualTema = process.env.POST_TEMA;
const manualMediaType = (process.env.POST_MEDIA_TYPE || 'FEED').toUpperCase();

const OFICINA_CONFIG_FILE = path.join(__dirname, 'config', 'oficina.json');
const DATA_POSTS_FILE = path.join(__dirname, 'data', 'posts.json');
const LEGACY_POSTS_FILE = path.join(__dirname, 'posts.json');
const STATE_FILE = process.env.STATE_FILE
  ? path.resolve(process.env.STATE_FILE)
  : path.join(__dirname, 'bot-state.json');
const GEMINI_MODEL = 'models/gemini-3.5-flash-lite';
const FETCH_TIMEOUT_MS = 30000;

function log(mensagem) {
  const agora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  console.log(`[${agora}] ${mensagem}`);
}

function carregarConfigOficina() {
  if (!fs.existsSync(OFICINA_CONFIG_FILE)) {
    throw new Error(`Arquivo de configuração obrigatório não encontrado: ${OFICINA_CONFIG_FILE}`);
  }

  let dados;
  try {
    dados = JSON.parse(fs.readFileSync(OFICINA_CONFIG_FILE, 'utf8'));
  } catch (err) {
    throw new Error(`Falha ao interpretar JSON em ${OFICINA_CONFIG_FILE}: ${err.message}`);
  }

  const camposObrigatorios = ['marca', 'tom_de_voz', 'endereco', 'grade', 'valores', 'cta_principal'];
  for (const campo of camposObrigatorios) {
    if (!dados || !dados[campo]) {
      throw new Error(`Campo obrigatório "${campo}" ausente em ${OFICINA_CONFIG_FILE}.`);
    }
  }

  return dados;
}

function formatarContextoOficina(oficina) {
  const linhasGrade = (Array.isArray(oficina.grade) ? oficina.grade : []).map((bloco) => {
    const horarios = (Array.isArray(bloco.horarios) ? bloco.horarios : [])
      .map((h) => `${h.hora} (${h.turma})`)
      .join(', ');
    return `- ${bloco.dias} (${bloco.professor}): ${horarios} — WhatsApp ${bloco.whatsapp}.`;
  });

  const pacotes = (Array.isArray(oficina.valores?.pacote_mensal) ? oficina.valores.pacote_mensal : [])
    .map((p) => `${p.frequencia} ${p.valor}`)
    .join(' | ');

  return [
    `Marca: ${oficina.marca}${oficina.parceria ? ` (em parceria com ${oficina.parceria})` : ''}.`,
    `Tom de voz: ${oficina.tom_de_voz}.`,
    oficina.foco ? `Foco: ${oficina.foco}.` : '',
    `Local: ${oficina.endereco}.`,
    'Grade de aulas:',
    ...linhasGrade,
    'Valores vigentes:',
    pacotes ? `- Pacote Mensal: ${pacotes}.` : '',
    oficina.valores?.aulas_particulares
      ? `- Aulas Particulares: ${oficina.valores.aulas_particulares}.`
      : '',
    `Chamada para ação principal: ${oficina.cta_principal}.`
  ]
    .filter(Boolean)
    .join('\n');
}

function limparMarkdown(texto) {
  return texto
    .replace(/\*\*(.*?)\*\*/gs, '$1')
    .replace(/__(.*?)__/gs, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?]|$)/gm, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .trim();
}

function carregarEstado() {
  if (!fs.existsSync(STATE_FILE)) {
    return { publicados: [] };
  }
  const conteudo = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  return {
    publicados: Array.isArray(conteudo.publicados) ? conteudo.publicados : []
  };
}

function salvarEstado(estado) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  const tmpFile = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(estado, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpFile, STATE_FILE);
}

function resolverArquivoFila() {
  if (fs.existsSync(DATA_POSTS_FILE)) {
    return DATA_POSTS_FILE;
  }
  if (fs.existsSync(LEGACY_POSTS_FILE)) {
    return LEGACY_POSTS_FILE;
  }
  return null;
}

function selecionarProximoPost(estado) {
  if (manualImageUrl && !manualImageUrl.includes('link-publico-da-imagem')) {
    return {
      origem: 'manual',
      arquivoFila: null,
      item: {
        id: null,
        media_type: manualMediaType,
        tema:
          manualTema ||
          'Aulas de dança a dois, ritmos variados, grade de horários e pacotes mensais',
        image_url: manualImageUrl
      }
    };
  }

  const arquivoFila = resolverArquivoFila();
  if (!arquivoFila) {
    return { origem: 'fila', arquivoFila: null, item: null };
  }

  const fila = JSON.parse(fs.readFileSync(arquivoFila, 'utf8'));
  const idsPublicados = new Set(estado.publicados.map((p) => p.id));

  const proximo = fila.find(
    (post) =>
      post &&
      post.ativo === true &&
      post.id &&
      !idsPublicados.has(post.id) &&
      typeof post.image_url === 'string' &&
      post.image_url.startsWith('https://') &&
      !post.image_url.includes('SUBSTITUA_')
  );

  return { origem: 'fila', arquivoFila, item: proximo || null };
}

function deveUsarBackupGemini(status) {
  return status === 402 || status === 429 || (status >= 500 && status <= 599);
}

async function chamarGemini(apiKey, prompt) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    }
  );

  const data = await response.json();
  return { response, data };
}

async function gerarLegenda(tema, contextoOficina) {
  if (!geminiApiKey) {
    throw new Error('Variável GEMINI_API_KEY não definida no .env.');
  }

  const prompt = [
    'Escreve uma legenda pronta para o Instagram em português (com emojis moderados e hashtags relevantes).',
    'Usa estritamente as informações abaixo, sem inventar preços ou horários diferentes.',
    'Não uses formatação Markdown (sem asteriscos como **negrito** ou *itálico*), porque o Instagram exibe esses símbolos literalmente.',
    'Revisa a ortografia das hashtags (ex.: #TerceiraIdade, não #TerçaIdade).',
    'Mantém o texto envolvente, claro e direto, terminando com o CTA oficial.',
    '',
    contextoOficina,
    '',
    `Tema do post: ${tema}`
  ].join('\n');

  let { response, data } = await chamarGemini(geminiApiKey, prompt);

  if (!response.ok && deveUsarBackupGemini(response.status) && geminiApiKeyBackup) {
    log(`Gemini retornou HTTP ${response.status}; tentando GEMINI_API_KEY_BACKUP...`);
    ({ response, data } = await chamarGemini(geminiApiKeyBackup, prompt));
  }

  if (!response.ok) {
    throw new Error(`Falha na Gemini API (${response.status}): ${JSON.stringify(data)}`);
  }

  const textoBruto = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!textoBruto) {
    throw new Error('A Gemini API não retornou texto na resposta.');
  }

  return limparMarkdown(textoBruto);
}

async function aguardarContainerPronto(containerId, maxTentativas = 10, intervaloMs = 3000) {
  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    const statusRes = await fetch(
      `https://graph.facebook.com/${graphApiVersion}/${encodeURIComponent(containerId)}?fields=status_code,status`,
      {
        headers: { Authorization: `Bearer ${igAccessToken}` },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      }
    );
    const statusData = await statusRes.json();

    if (!statusRes.ok) {
      throw new Error(
        `Falha ao consultar status do contêiner (${statusRes.status}): ${JSON.stringify(statusData)}`
      );
    }

    if (statusData.status_code === 'FINISHED') {
      return;
    }
    if (statusData.status_code === 'ERROR' || statusData.status_code === 'EXPIRED') {
      throw new Error(`Contêiner com erro no processamento: ${JSON.stringify(statusData)}`);
    }

    await new Promise((resolve) => setTimeout(resolve, intervaloMs));
  }

  throw new Error('Tempo limite aguardando o processamento do contêiner de mídia na Meta.');
}

async function publicarNoInstagram(imageUrl, caption, mediaType) {
  if (!igUserId || !igAccessToken) {
    throw new Error('Variáveis IG_USER_ID e IG_ACCESS_TOKEN são obrigatórias no .env.');
  }
  if (!imageUrl) {
    throw new Error('URL da imagem não definida.');
  }

  const containerParams = new URLSearchParams({
    image_url: imageUrl,
    access_token: igAccessToken
  });

  if (mediaType === 'STORIES') {
    containerParams.set('media_type', 'STORIES');
  } else if (caption) {
    containerParams.set('caption', caption);
  }

  const containerRes = await fetch(
    `https://graph.facebook.com/${graphApiVersion}/${encodeURIComponent(igUserId)}/media`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      body: containerParams
    }
  );
  const containerData = await containerRes.json();

  if (!containerRes.ok || !containerData.id) {
    throw new Error(
      `Falha ao criar contêiner de mídia (${containerRes.status}): ${JSON.stringify(containerData)}`
    );
  }

  await aguardarContainerPronto(containerData.id);

  const publishParams = new URLSearchParams({
    creation_id: containerData.id,
    access_token: igAccessToken
  });

  const publishRes = await fetch(
    `https://graph.facebook.com/${graphApiVersion}/${encodeURIComponent(igUserId)}/media_publish`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      body: publishParams
    }
  );
  const publishData = await publishRes.json();

  if (!publishRes.ok || !publishData.id) {
    throw new Error(
      `Falha ao publicar mídia no Instagram (${publishRes.status}): ${JSON.stringify(publishData)}`
    );
  }

  return {
    containerId: containerData.id,
    mediaId: publishData.id
  };
}

async function iniciar() {
  log('Iniciando bot-instagram...');

  try {
    const oficina = carregarConfigOficina();
    const contextoOficina = formatarContextoOficina(oficina);
    const estado = carregarEstado();
    const { origem, arquivoFila, item } = selecionarProximoPost(estado);

    if (!item) {
      log(
        `Nenhum post ativo/pendente na fila (${arquivoFila ? path.relative(__dirname, arquivoFila) : 'sem arquivo de fila'}). Encerrando sem chamadas externas.`
      );
      return;
    }

    const mediaType = (item.media_type || 'FEED').toUpperCase();
    log(`Modo: ${origem} | ID: ${item.id || 'manual'} | Tipo: ${mediaType}`);
    log(`Imagem: ${item.image_url}`);

    let legenda = '';
    if (mediaType === 'STORIES') {
      log('Tipo STORIES: geração de legenda via Gemini ignorada (Stories não exibe legenda via API).');
    } else if (item.legenda_fixa) {
      legenda = limparMarkdown(item.legenda_fixa);
      log('Usando legenda_fixa definida no post.');
    } else {
      legenda = await gerarLegenda(item.tema, contextoOficina);
      console.log('\n--- Legenda gerada pelo Gemini ---\n');
      console.log(legenda);
      console.log('\n----------------------------------\n');
    }

    if (!publishToInstagram) {
      log('Publicação desativada (PUBLISH_TO_INSTAGRAM != "true"). Estado não foi alterado.');
      return;
    }

    const resultado = await publicarNoInstagram(item.image_url, legenda, mediaType);
    log(`Publicado com sucesso no Instagram: ${JSON.stringify(resultado)}`);

    if (item.id) {
      estado.publicados.push({
        id: item.id,
        mediaId: resultado.mediaId,
        publicadoEm: new Date().toISOString()
      });
      salvarEstado(estado);
      log(`Estado atualizado em bot-state.json para o post "${item.id}".`);
    }
  } catch (err) {
    log(`Erro na execução do bot: ${err.message}`);
    process.exitCode = 1;
  }
}

iniciar();

process.on('SIGINT', () => {
  log('Encerrando bot-instagram (SIGINT)...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  log('Encerrando bot-instagram (SIGTERM)...');
  process.exit(0);
});
