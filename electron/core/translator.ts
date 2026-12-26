import { maskPlaceholders, unmaskPlaceholders } from './placeholders';
import type {
  GlossaryTerm,
  TranslateBatchProgress,
  TranslateBatchRequest,
  TranslationEntry,
} from './types';

// Built-in dictionary for instant offline Demo Mode preview
const DEMO_PHRASE_MAP: Array<[RegExp, string]> = [
  [/^New Game$/i, 'Novo Jogo'],
  [/^Continue$/i, 'Continuar'],
  [/^Options$/i, 'Opções'],
  [/^Settings$/i, 'Configurações'],
  [/^Save Game$/i, 'Salvar Jogo'],
  [/^Load Game$/i, 'Carregar Jogo'],
  [/^Exit$/i, 'Sair'],
  [/^Quit$/i, 'Sair'],
  [/^Back$/i, 'Voltar'],
  [/^Cancel$/i, 'Cancelar'],
  [/^Confirm$/i, 'Confirmar'],
  [/^Inventory$/i, 'Inventário'],
  [/^Equipment$/i, 'Equipamento'],
  [/^Skills$/i, 'Habilidades'],
  [/^Status$/i, 'Status'],
  [/^Attack$/i, 'Atacar'],
  [/^Defend$/i, 'Defender'],
  [/^Escape$/i, 'Fugir'],
  [/^Gold$/i, 'Ouro'],
  [/^Start Adventure$/i, 'Iniciar Aventura'],
  [/^Yes$/i, 'Sim'],
  [/^No$/i, 'Não'],
];

const DEMO_WORD_MAP: Record<string, string> = {
  Welcome: 'Bem-vindo',
  welcome: 'bem-vindo',
  to: 'a',
  the: 'o',
  village: 'vila',
  town: 'cidade',
  sword: 'espada',
  shield: 'escudo',
  potion: 'poção',
  magic: 'magia',
  hero: 'herói',
  king: 'rei',
  queen: 'rainha',
  dragon: 'dragão',
  forest: 'floresta',
  castle: 'castelo',
  dangerous: 'perigoso',
  quest: 'missão',
  adventure: 'aventura',
  journey: 'jornada',
  friend: 'amigo',
  enemy: 'inimigo',
  world: 'mundo',
  save: 'salvar',
  rest: 'descansar',
  night: 'noite',
  morning: 'manhã',
  help: 'ajudar',
  please: 'por favor',
  thank: 'obrigado',
  you: 'você',
  your: 'seu',
  we: 'nós',
  must: 'devemos',
  need: 'precisamos',
  find: 'encontrar',
  ancient: 'antigo',
  artifact: 'artefato',
  crystal: 'cristal',
  dark: 'sombrio',
  light: 'luz',
  health: 'vida',
  mana: 'mana',
  press: 'pressione',
  start: 'iniciar',
  chapter: 'capítulo',
  north: 'norte',
  south: 'sul',
  east: 'leste',
  west: 'oeste',
};

function demoTranslateSingle(text: string, glossary: GlossaryTerm[]): string {
  const { masked, tokens } = maskPlaceholders(text);
  let out = masked;

  for (const [pattern, replacement] of DEMO_PHRASE_MAP) {
    if (pattern.test(out.trim())) {
      out = out.trim().replace(pattern, replacement);
      return unmaskPlaceholders(out, tokens);
    }
  }

  for (const term of glossary) {
    if (term.source && term.target) {
      const escaped = term.source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), term.target);
    }
  }

  out = out.replace(/\b[A-Za-z]+\b/g, (word) => DEMO_WORD_MAP[word] ?? word);
  return unmaskPlaceholders(out, tokens);
}

async function translateBatchWithGemini(
  batch: TranslationEntry[],
  req: TranslateBatchRequest
): Promise<Map<string, string>> {
  const { geminiApiKey, geminiModel } = req.settings;
  if (!geminiApiKey.trim()) {
    throw new Error('Configure sua chave da API Gemini em Configurações ou use o Modo Demonstração.');
  }

  const protectedBatch = batch.map((entry) => {
    const p = maskPlaceholders(entry.source);
    return {
      id: entry.id,
      speaker: entry.speaker || undefined,
      context: entry.context || undefined,
      text: p.masked,
      tokens: p.tokens,
    };
  });

  const glossaryBlock =
    req.glossary.length > 0
      ? req.glossary.map((g) => `- "${g.source}" => "${g.target}" (${g.category})`).join('\n')
      : 'Nenhum termo cadastrado.';

  const systemPrompt = [
    `Você é um tradutor profissional especializado em localização de jogos/RPGs para ${req.targetLang} (Português do Brasil).`,
    `Traduza cada item de ${req.sourceLang} para ${req.targetLang} de forma natural, fluida e imersiva.`,
    `Tom/Diretriz: ${req.toneInstruction || 'Natural, imersivo e fiel ao personagem.'}`,
    'REGRAS OBRIGATÓRIAS:',
    '1. PRESERVE exatamente qualquer marcador __TAG_0__, __TAG_1__, etc. Não altere nem remova.',
    '2. Nunca trunque ou abrevie frases; traduza o sentido completo.',
    '3. Mantenha concordância perfeita de gênero e número em PT-BR.',
    '4. Evite traduções literais robóticas. Exemplos de bom PT-BR gamer:',
    '   - "Where is this?" -> "Que lugar é esse?" ou "Onde eu estou?"',
    '   - "These altars appear to be dedicated to armaments." -> "Esses altares parecem dedicados a armamentos."',
    '   - "What in the...? I can sense a strange presence here." -> "Mas o que...? Sinto uma presença estranha aqui."',
    '5. Respeite o glossário abaixo com rigor:',
    glossaryBlock,
    '6. Responda SOMENTE com um array JSON válido no formato: [{"id":"...","translation":"..."}].',
  ].join('\n');

  const payload = {
    system_instruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: JSON.stringify(
              protectedBatch.map(({ id, speaker, context, text }) => ({
                id,
                speaker,
                context,
                text,
              }))
            ),
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.25,
      responseMimeType: 'application/json',
    },
  };

  const model = geminiModel.trim() || 'gemini-3.6-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(geminiApiKey.trim())}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Erro na API Gemini (${response.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
  const parsed = JSON.parse(rawText) as Array<{ id: string; translation: string }>;

  const tokenLookup = new Map(protectedBatch.map((b) => [b.id, b.tokens]));
  const resultMap = new Map<string, string>();

  for (const item of parsed) {
    if (!item?.id || typeof item.translation !== 'string') continue;
    const tokens = tokenLookup.get(item.id) ?? new Map<string, string>();
    resultMap.set(item.id, unmaskPlaceholders(item.translation, tokens));
  }

  return resultMap;
}

async function translateBatchWithOllama(
  batch: TranslationEntry[],
  req: TranslateBatchRequest
): Promise<Map<string, string>> {
  const baseUrl = (req.settings.ollamaUrl || 'http://localhost:11434').replace(/\/+$/, '');
  const model = req.settings.ollamaModel.trim() || 'llama3.2';

  const protectedBatch = batch.map((entry) => {
    const p = maskPlaceholders(entry.source);
    return {
      id: entry.id,
      speaker: entry.speaker || undefined,
      context: entry.context || undefined,
      text: p.masked,
      tokens: p.tokens,
    };
  });

  const glossaryBlock =
    req.glossary.length > 0
      ? req.glossary.map((g) => `- "${g.source}" => "${g.target}"`).join('\n')
      : 'Nenhum.';

  const systemPrompt = [
    `Você é um tradutor profissional de RPGs e jogos para Português do Brasil (${req.targetLang}).`,
    `Traduza o campo "text" de cada item de ${req.sourceLang} para PT-BR natural, com concordância perfeita de gênero e número.`,
    `Tom: ${req.toneInstruction || 'Natural e imersivo para jogos.'}`,
    'REGRAS:',
    '1. PRESERVE exatamente todos os marcadores __TAG_0__, __TAG_1__, etc.',
    '2. Nunca trunque, corte ou omita partes da frase nem o sujeito.',
    '3. Evite traduções literais. Exemplos:',
    '   - "Where is this?" -> "Que lugar é esse?"',
    '   - "These altars appear to be dedicated to armaments." -> "Esses altares parecem dedicados a armamentos."',
    '   - "What in the...? I can sense a strange presence here." -> "Mas o que...? Sinto uma presença estranha aqui."',
    '4. Respeite o glossário abaixo SOMENTE quando a palavra for usada como nome próprio/personagem/local (se aparecer em minúsculo como substantivo comum, traduza normalmente — ex.: "Rain" personagem permanece "Rain", mas "heavy rain" vira "chuva forte"):',
    glossaryBlock,
    '5. Responda SOMENTE com um objeto JSON no formato exato: {"items":[{"id":"<mesmo id>","translation":"<texto em pt-BR>"}]}.',
  ].join('\n');

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: 'json',
        keep_alive: '30m',
        options: { temperature: 0.2 },
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: JSON.stringify({
              items: protectedBatch.map(({ id, speaker, context, text }) => ({
                id,
                speaker,
                context,
                text,
              })),
            }),
          },
        ],
      }),
    });
  } catch {
    throw new Error(
      `Não foi possível conectar ao Ollama em ${baseUrl}. Abra o aplicativo Ollama no Windows e tente novamente.`
    );
  }

  if (!response.ok) {
    throw new Error(`Erro no Ollama (${response.status}). Verifique se o Ollama está aberto em ${baseUrl}.`);
  }

  const data = (await response.json()) as { message?: { content?: string } };
  const raw = data.message?.content || '{}';
  const parsedObj = JSON.parse(raw) as any;

  const extractItemText = (obj: Record<string, any>): string | undefined => {
    const val =
      obj.translation ??
      obj.translated ??
      obj.pt_br ??
      obj.ptBR ??
      obj.traducao ??
      obj.tradução ??
      obj.texto ??
      obj.text ??
      obj.target;
    return typeof val === 'string' ? val : undefined;
  };

  let items: Array<Record<string, any>> = [];
  if (Array.isArray(parsedObj)) {
    items = parsedObj;
  } else if (parsedObj && typeof parsedObj === 'object') {
    const arr =
      parsedObj.items ||
      parsedObj.translations ||
      parsedObj.results ||
      parsedObj.data ||
      Object.values(parsedObj).find((v) => Array.isArray(v));
    if (Array.isArray(arr)) {
      items = arr;
    } else if (typeof parsedObj.id === 'string' || extractItemText(parsedObj)) {
      items = [parsedObj];
    }
  }

  const tokenLookup = new Map(protectedBatch.map((b) => [b.id, b.tokens]));
  const resultMap = new Map<string, string>();
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const text = extractItemText(item);
    if (!text) continue;
    const id = typeof item.id === 'string' ? item.id : batch.length === 1 ? batch[0].id : undefined;
    if (!id) continue;
    const tokens = tokenLookup.get(id) ?? new Map<string, string>();
    resultMap.set(id, unmaskPlaceholders(text, tokens));
  }

  // Fallback for single-item object with arbitrary key name
  if (resultMap.size === 0 && batch.length === 1 && parsedObj && typeof parsedObj === 'object') {
    const candidate = Object.entries(parsedObj).find(
      ([k, v]) => k !== 'id' && typeof v === 'string' && v.trim().length > 0
    );
    if (candidate) {
      const tokens = tokenLookup.get(batch[0].id) ?? new Map<string, string>();
      resultMap.set(batch[0].id, unmaskPlaceholders(candidate[1] as string, tokens));
    }
  }

  return resultMap;
}

async function translateBatchWithDeepL(
  batch: TranslationEntry[],
  req: TranslateBatchRequest
): Promise<Map<string, string>> {
  const apiKey = req.settings.deeplApiKey?.trim();
  if (!apiKey) {
    throw new Error('Configure sua chave da API DeepL em Configurações.');
  }

  const protectedBatch = batch.map((entry) => {
    const p = maskPlaceholders(entry.source);
    return { id: entry.id, text: p.masked, tokens: p.tokens };
  });

  const endpoint = req.settings.deeplFreeTier
    ? 'https://api-free.deepl.com/v2/translate'
    : 'https://api.deepl.com/v2/translate';

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: protectedBatch.map((b) => b.text),
      target_lang: 'PT-BR',
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Erro na API DeepL (${response.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as {
    translations?: Array<{ text?: string }>;
  };

  const resultMap = new Map<string, string>();
  protectedBatch.forEach((b, idx) => {
    const tr = data.translations?.[idx]?.text;
    if (tr) {
      resultMap.set(b.id, unmaskPlaceholders(tr, b.tokens));
    }
  });
  return resultMap;
}

export async function translateEntries(
  req: TranslateBatchRequest,
  onProgress?: (progress: TranslateBatchProgress) => void,
  translationMemory?: Record<string, string>,
  shouldCancel?: () => boolean
): Promise<Array<{ id: string; target: string; fromTm?: boolean }>> {
  const idSet = new Set(req.entryIds);
  const targets = req.entries.filter((e) => idSet.has(e.id));
  const results: Array<{ id: string; target: string; fromTm?: boolean }> = [];
  const pendingForAi: TranslationEntry[] = [];

  // Apply Translation Memory (TM) exact matches first
  if (req.settings.useTranslationMemory && translationMemory) {
    for (const entry of targets) {
      const mem = translationMemory[entry.source.trim()];
      if (mem && mem.trim()) {
        results.push({ id: entry.id, target: mem, fromTm: true });
      } else {
        pendingForAi.push(entry);
      }
    }
  } else {
    pendingForAi.push(...targets);
  }

  const batchSize = Math.max(1, Math.min(50, req.settings.batchSize || 15));
  const totalBatches = Math.ceil(pendingForAi.length / batchSize);

  for (let b = 0; b < totalBatches; b++) {
    if (shouldCancel?.()) {
      onProgress?.({
        done: results.length,
        total: targets.length,
        batchIndex: b,
        totalBatches,
        message: `Tradução pausada (${results.length} concluída(s)).`,
      });
      return results;
    }
    const batch = pendingForAi.slice(b * batchSize, (b + 1) * batchSize);
    const providerLabel =
      req.settings.provider === 'demo'
        ? 'Modo Demo'
        : req.settings.provider === 'ollama'
        ? `Ollama (${req.settings.ollamaModel})`
        : req.settings.provider === 'deepl'
        ? 'DeepL'
        : req.settings.geminiModel;

    onProgress?.({
      done: results.length,
      total: targets.length,
      batchIndex: b + 1,
      totalBatches,
      message: `Traduzindo lote ${b + 1}/${totalBatches} com ${providerLabel}...`,
    });

    if (req.settings.provider === 'demo') {
      await new Promise((resolve) => setTimeout(resolve, 200));
      for (const entry of batch) {
        results.push({
          id: entry.id,
          target: demoTranslateSingle(entry.source, req.glossary),
        });
      }
    } else if (req.settings.provider === 'ollama') {
      const map = await translateBatchWithOllama(batch, req);
      for (const entry of batch) {
        const translated = map.get(entry.id);
        if (translated) results.push({ id: entry.id, target: translated });
      }
    } else if (req.settings.provider === 'deepl') {
      const map = await translateBatchWithDeepL(batch, req);
      for (const entry of batch) {
        const translated = map.get(entry.id);
        if (translated) results.push({ id: entry.id, target: translated });
      }
    } else {
      const translatedMap = await translateBatchWithGemini(batch, req);
      for (const entry of batch) {
        const translated = translatedMap.get(entry.id);
        if (translated) {
          results.push({ id: entry.id, target: translated });
        }
      }
    }
  }

  onProgress?.({
    done: results.length,
    total: targets.length,
    batchIndex: totalBatches,
    totalBatches,
    message: `Tradução concluída! ${results.length} linha(s) atualizada(s).`,
  });

  return results;
}
