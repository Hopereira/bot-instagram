require('dotenv').config();

const port = process.env.PORT || 3000;
const geminiApiKey = process.env.GEMINI_API_KEY;
const postTema =
  process.env.POST_TEMA ||
  'Aulas de dança a dois, ritmos variados, grade de horários e pacotes mensais';
const igUserId = process.env.IG_USER_ID;
const igAccessToken = process.env.IG_ACCESS_TOKEN;
const postImageUrl = process.env.POST_IMAGE_URL;
const publishToInstagram = process.env.PUBLISH_TO_INSTAGRAM === 'true';
const graphApiVersion = process.env.IG_GRAPH_VERSION || 'v21.0';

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
        headers: { Authorization: `Bearer ${igAccessToken}` }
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

async function publicarNoInstagram(imageUrl, caption) {
  if (!igUserId || !igAccessToken) {
    throw new Error('Variáveis IG_USER_ID e IG_ACCESS_TOKEN são obrigatórias no .env.');
  }
  if (!imageUrl) {
    throw new Error('Variável POST_IMAGE_URL não definida no .env.');
  }

  const containerParams = new URLSearchParams({
    image_url: imageUrl,
    caption,
    access_token: igAccessToken
  });

  const containerRes = await fetch(
    `https://graph.facebook.com/${graphApiVersion}/${encodeURIComponent(igUserId)}/media`,
    {
      method: 'POST',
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
  console.log('Iniciando bot-instagram...');
  console.log(`Porta configurada: ${port}`);

  try {
    const legenda = await gerarLegenda(postTema);
    console.log('\n--- Legenda gerada pelo Gemini ---\n');
    console.log(legenda);
    console.log('\n----------------------------------\n');

    if (!publishToInstagram) {
      console.log(
        'Publicação no Instagram desativada (PUBLISH_TO_INSTAGRAM != "true"). Fluxo encerrado após gerar legenda.'
      );
      return;
    }

    const resultado = await publicarNoInstagram(postImageUrl, legenda);
    console.log('Publicado com sucesso no Instagram:', resultado);
  } catch (err) {
    console.error('Erro na execução do bot:', err.message);
    process.exitCode = 1;
  }
}

iniciar();

process.on('SIGINT', () => {
  console.log('\nEncerrando bot-instagram (SIGINT)...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\nEncerrando bot-instagram (SIGTERM)...');
  process.exit(0);
});
