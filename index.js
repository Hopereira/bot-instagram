const fs = require('fs');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '.env') });

const geminiApiKey = process.env.GEMINI_API_KEY;
const igUserId = process.env.IG_USER_ID;
const igAccessToken = process.env.IG_ACCESS_TOKEN;
const publishToInstagram = process.env.PUBLISH_TO_INSTAGRAM === 'true';
const graphApiVersion = process.env.IG_GRAPH_VERSION || 'v21.0';
const manualImageUrl = process.env.POST_IMAGE_URL;
const manualTema = process.env.POST_TEMA;
const manualMediaType = (process.env.POST_MEDIA_TYPE || 'FEED').toUpperCase();

const POSTS_FILE = path.join(__dirname, 'posts.json');
const STATE_FILE = path.join(__dirname, 'bot-state.json');
const FETCH_TIMEOUT_MS = 30000;

const CONTEXTO_OFICINA = `
Marca: Oficina Virtual de Dança by Hebert Pereira (em parceria com A2 Studio de Dança / Studio Leandro Marques).
Tom de voz: acolhedor, informal, direto, cultural e próximo, sem formalidade excessiva.
Foco: dança a dois, ritmos variados (dança de salão, danças latinas, danças brasileiras e turma da 3ª idade).
Local: Rua do Imperador, 797, Sobrado — Centro, Petrópolis - RJ.
Grade de aulas:
- Terça e Quinta (Prof. Hebert Pereira): 17:00 (3ª Idade), 18:00 (Dança de Salão), 19:00 (Danças Latinas), 20:00 (Danças Brasileiras) — WhatsApp (24) 99828-5751.
- Segunda e Quarta (Prof. Leandro Marques): Dança de Salão às 18h, 19h e 20h — WhatsApp (24) 98833-6602.
Valores vigentes:
- Pacote Mensal: 1x semanal R$ 110,00 | 2x semanal R$ 170,00 | 3x semanal R$ 240,00 | 4x semanal R$ 300,00.
- Aulas Particulares: a partir de R$ 100,00 (pacotes a combinar).
Chamada para ação principal: convidar a chamar no WhatsApp (24) 99828-5751.
`.trim();

function log(mensagem) {
  const agora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  console.log(`[${agora}] ${mensagem}`);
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
  const tmpFile = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(estado, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpFile, STATE_FILE);
}

function selecionarProximoPost(estado) {
  if (manualImageUrl && !manualImageUrl.includes('link-publico-da-imagem')) {
    return {
      origem: 'manual',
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

  if (!fs.existsSync(POSTS_FILE)) {
    return { origem: 'fila', item: null };
  }

  const fila = JSON.parse(fs.readFileSync(POSTS_FILE, 'utf8'));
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

  return { origem: 'fila', item: proximo || null };
}

async function gerarLegenda(tema) {
  if (!geminiApiKey) {
    throw new Error('Variável GEMINI_API_KEY não definida no .env.');
  }

  const prompt = [
    'Escreve uma legenda pronta para o Instagram em português (com emojis moderados e hashtags relevantes).',
    'Usa estritamente as informações abaixo, sem inventar preços ou horários diferentes.',
    'Não uses formatação Markdown (sem asteriscos como **negrito** ou *itálico*), porque o Instagram exibe esses símbolos literalmente.',
    'Revisa a ortografia das hashtags (ex.: #TerceiraIdade, não #TerçaIdade).',
    'Mantém o texto envolvente, claro e direto, terminando com convite para o WhatsApp (24) 99828-5751.',
    '',
    CONTEXTO_OFICINA,
    '',
    `Tema do post: ${tema}`
  ].join('\n');

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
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
  if (!response.ok) {
    throw new Error(`Falha na Gemini API (${response.status}): ${JSON.stringify(data)}`);
  }

  const texto = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!texto) {
    throw new Error('A Gemini API não retornou texto na resposta.');
  }

  return texto;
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
    const estado = carregarEstado();
    const { origem, item } = selecionarProximoPost(estado);

    if (!item) {
      log('Nenhum post ativo/pendente na fila (posts.json). Encerrando sem chamadas externas.');
      return;
    }

    const mediaType = (item.media_type || 'FEED').toUpperCase();
    log(`Modo: ${origem} | ID: ${item.id || 'manual'} | Tipo: ${mediaType}`);
    log(`Imagem: ${item.image_url}`);

    let legenda = '';
    if (mediaType === 'STORIES') {
      log('Tipo STORIES: geração de legenda via Gemini ignorada.');
    } else if (item.legenda_fixa) {
      legenda = item.legenda_fixa.trim();
      log('Usando legenda_fixa definida no post.');
    } else {
      legenda = await gerarLegenda(item.tema);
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
