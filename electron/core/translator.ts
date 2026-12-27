import { maskPlaceholders, unmaskPlaceholders, validatePlaceholders } from './placeholders';
import type {
  GlossaryTerm,
  TranslateBatchProgress,
  TranslateBatchRequest,
  TranslationEntry,
} from './types';

function safeJsonParse(raw: string): any {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const startObj = cleaned.indexOf('{');
    const endObj = cleaned.lastIndexOf('}');
    if (startObj >= 0 && endObj > startObj) {
      return JSON.parse(cleaned.slice(startObj, endObj + 1));
    }
    const startArr = cleaned.indexOf('[');
    const endArr = cleaned.lastIndexOf(']');
    if (startArr >= 0 && endArr > startArr) {
      return JSON.parse(cleaned.slice(startArr, endArr + 1));
    }
    throw new Error('Resposta da IA não retornou JSON válido.');
  }
}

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

// Mask target text using the EXACT same __TAG_N__ keys generated for source,
// so paired tags (e.g. <text style="italic">...</>) never swap IDs during review.
function maskWithTokenMap(text: string, sourceTokens: Map<string, string>): string {
  if (!text || sourceTokens.size === 0) return text;
  const pairs = Array.from(sourceTokens.entries()).sort((a, b) => b[1].length - a[1].length);
  let out = text;
  const remaining = new Map<string, string>(sourceTokens);
  for (const [key, raw] of pairs) {
    const idx = out.indexOf(raw);
    if (idx !== -1) {
      out = out.slice(0, idx) + key + out.slice(idx + raw.length);
      remaining.delete(key);
    }
  }
  return out;
}

async function translateBatchWithGemini(
  batch: TranslationEntry[],
  req: TranslateBatchRequest,
  extraRule?: string
): Promise<Map<string, string>> {
  const { geminiApiKey, geminiModel } = req.settings;
  if (!geminiApiKey.trim()) {
    throw new Error('Configure sua chave da API Gemini em Configurações ou use o Modo Demonstração.');
  }

  const isReview = req.mode === 'review';
  const protectedBatch = batch.map((entry) => {
    const p = maskPlaceholders(entry.source);
    const currentTarget = isReview && entry.target.trim()
      ? maskWithTokenMap(entry.target, p.tokens)
      : undefined;
    const requiredTags = Array.from(p.tokens.keys());
    return {
      id: entry.id,
      speaker: entry.speaker || undefined,
      context: entry.context || undefined,
      text: p.masked,
      current_ptbr: currentTarget,
      required_tags: requiredTags.length > 0 ? requiredTags : undefined,
      tokens: p.tokens,
    };
  });

  const glossaryBlock =
    req.glossary.length > 0
      ? req.glossary.map((g) => `- "${g.source}" => "${g.target}" (${g.category})`).join('\n')
      : 'Nenhum termo cadastrado.';

  const batchHasTags = protectedBatch.some((b) => b.required_tags && b.required_tags.length > 0);
  const systemPrompt = isReview
    ? [
        `Você é um REVISOR SÊNIOR de localização de jogos/RPGs para Português do Brasil (${req.targetLang}).`,
        'Sua tarefa é revisar cada tradução em "current_ptbr" comparando com o original em "text".',
        'CORRIJA: concordância de gênero/número, sujeito omitido, traduções literais robóticas, frases cortadas/truncadas e erros gramaticais.',
        'Se "current_ptbr" já estiver natural e fiel, mantenha igual. NÃO repita nem adicione uma segunda versão da frase.',
        batchHasTags
          ? 'REGRA CRÍTICA DE TAGS: Se o item tiver "required_tags", sua resposta DEVE conter EXATAMENTE todos esses marcadores, sem apagar, duplicar ou alterar nenhum. Quando um par envolver uma palavra, mantenha as duas tags abraçando a palavra correspondente em PT-BR.'
          : 'NÃO adicione tags, colchetes extras nem marcadores internos na tradução.',
        extraRule ? `CORREÇÃO OBRIGATÓRIA NESTA TENTATIVA: ${extraRule}` : '',
        `Glossário (use apenas quando for nome próprio):\n${glossaryBlock}`,
        'Responda SOMENTE com um array JSON válido: [{"id":"...","translation":"..."}].',
      ].filter(Boolean).join('\n')
    : [
        `Você é um tradutor profissional especializado em localização de jogos/RPGs para ${req.targetLang} (Português do Brasil).`,
        `Traduza cada item de ${req.sourceLang} para ${req.targetLang} de forma natural, fluida e imersiva.`,
        `Tom/Diretriz: ${req.toneInstruction || 'Natural, imersivo e fiel ao personagem.'}`,
        'REGRAS OBRIGATÓRIAS:',
        batchHasTags
          ? '1. Se o item tiver "required_tags", PRESERVE exatamente todos os marcadores sem alterar, duplicar nem remover nenhum (mantendo pares abraçando a palavra traduzida).'
          : '1. NÃO adicione tags, colchetes extras nem marcadores internos na tradução.',
        '2. Nunca trunque ou abrevie frases; traduza o sentido completo apenas uma vez.',
        '3. Mantenha concordância perfeita de gênero e número em PT-BR.',
        '4. Evite traduções literais robóticas. Exemplos de bom PT-BR gamer:',
        '   - "Where is this?" -> "Que lugar é esse?" ou "Onde eu estou?"',
        '   - "These altars appear to be dedicated to armaments." -> "Esses altares parecem dedicados a armamentos."',
        '   - "What in the...? I can sense a strange presence here." -> "Mas o que...? Sinto uma presença estranha aqui."',
        extraRule ? `5. CORREÇÃO OBRIGATÓRIA NESTA TENTATIVA: ${extraRule}` : '',
        'Respeite o glossário abaixo com rigor:',
        glossaryBlock,
        'Responda SOMENTE com um array JSON válido no formato: [{"id":"...","translation":"..."}].',
      ].filter(Boolean).join('\n');

  const model = geminiModel.trim() || 'gemini-3.6-flash';
  const isGemma = /^gemma-/i.test(model);
  const itemsPayload = JSON.stringify(
    protectedBatch.map(({ id, speaker, context, text, current_ptbr, required_tags }) => ({
      id,
      speaker,
      context,
      text,
      ...(required_tags ? { required_tags } : {}),
      ...(isReview ? { current_ptbr } : {}),
    }))
  );

  // Gemma endpoints don't always support system_instruction/responseMimeType, so inline prompt safely
  const payload = isGemma
    ? {
        contents: [
          {
            role: 'user',
            parts: [{ text: `${systemPrompt}\n\nITENS JSON:\n${itemsPayload}` }],
          },
        ],
        generationConfig: {
          temperature: 0.25,
        },
      }
    : {
        system_instruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: itemsPayload }],
          },
        ],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json',
        },
      };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(geminiApiKey.trim())}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    const msg = (err as Error)?.name === 'TimeoutError'
      ? `Timeout (45s) aguardando resposta de ${model}.`
      : `Falha de rede ao chamar ${model}: ${(err as Error).message}`;
    throw new Error(msg);
  }

  if (!response.ok) {
    const errText = await response.text();
    const shortErr = errText.replace(/\s+/g, ' ').slice(0, 260);
    if (response.status === 429) {
      const isDaily = /PerDay|daily|RPD|limit.*day/i.test(errText);
      const err = new Error(
        isDaily
          ? `Cota diária (429) esgotada no modelo "${model}". Troque para gemma-4-31b-it (14.4K/dia grátis) em Configurações.`
          : `Limite por minuto (429) no modelo "${model}": ${shortErr}`
      );
      (err as any).status = 429;
      (err as any).isDailyQuota = isDaily;
      throw err;
    }
    const err = new Error(`Erro na API Gemini/Gemma (${response.status}) [${model}]: ${shortErr}`);
    (err as any).status = response.status;
    throw err;
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
  const parsed = safeJsonParse(rawText) as any;
  const parsedArr: Array<{ id: string; translation: string }> = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.items)
    ? parsed.items
    : [];

  const tokenLookup = new Map(protectedBatch.map((b) => [b.id, b.tokens]));
  const resultMap = new Map<string, string>();

  for (const item of parsedArr) {
    if (!item?.id || typeof item.translation !== 'string') continue;
    const tokens = tokenLookup.get(item.id) ?? new Map<string, string>();
    resultMap.set(item.id, unmaskPlaceholders(item.translation, tokens));
  }

  return resultMap;
}

async function translateBatchWithOllama(
  batch: TranslationEntry[],
  req: TranslateBatchRequest,
  extraRule?: string
): Promise<Map<string, string>> {
  const baseUrl = (req.settings.ollamaUrl || 'http://localhost:11434').replace(/\/+$/, '');
  const model = req.settings.ollamaModel.trim() || 'llama3.2';

  const isReview = req.mode === 'review';
  const protectedBatch = batch.map((entry) => {
    const p = maskPlaceholders(entry.source);
    const currentTarget = isReview && entry.target.trim()
      ? maskWithTokenMap(entry.target, p.tokens)
      : undefined;
    const requiredTags = Array.from(p.tokens.keys());
    return {
      id: entry.id,
      speaker: entry.speaker || undefined,
      context: entry.context || undefined,
      text: p.masked,
      current_ptbr: currentTarget,
      required_tags: requiredTags.length > 0 ? requiredTags : undefined,
      tokens: p.tokens,
    };
  });

  const glossaryBlock =
    req.glossary.length > 0
      ? req.glossary.map((g) => `- "${g.source}" => "${g.target}"`).join('\n')
      : 'Nenhum.';

  const batchHasTags = protectedBatch.some((b) => b.required_tags && b.required_tags.length > 0);
  const systemPrompt = isReview
    ? [
        `Você é um REVISOR SÊNIOR de localização de RPGs para Português do Brasil (${req.targetLang}).`,
        'Compare "text" (original) com "current_ptbr" (tradução atual) e melhore concordância de gênero/número, naturalidade, sujeito omitido e frases truncadas.',
        'Retorne SOMENTE a frase final revisada, sem repetir nem adicionar uma segunda versão.',
        batchHasTags
          ? 'REGRA DE TAGS: Se o item tiver "required_tags", mantenha exatamente todos os marcadores sem apagar, duplicar ou deixar par sem fechar.'
          : 'NÃO invente nem adicione marcadores, tags ou colchetes extras na tradução.',
        extraRule ? `CORREÇÃO OBRIGATÓRIA: ${extraRule}` : '',
        'Respeite o glossário abaixo apenas quando usado como nome próprio:',
        glossaryBlock,
        'Responda SOMENTE com JSON válido: {"items":[{"id":"<mesmo id>","translation":"<texto revisado em pt-BR>"}]}.',
      ].filter(Boolean).join('\n')
    : [
        `Você é um tradutor profissional de RPGs e jogos para Português do Brasil (${req.targetLang}).`,
        `Traduza o campo "text" de cada item de ${req.sourceLang} para PT-BR natural, com concordância perfeita de gênero e número.`,
        `Tom: ${req.toneInstruction || 'Natural e imersivo para jogos.'}`,
        'REGRAS:',
        batchHasTags
          ? '1. Se o item tiver "required_tags", PRESERVE exatamente todos os marcadores (inclusive mantendo pares abraçando a palavra traduzida).'
          : '1. NÃO invente nem adicione marcadores, tags ou colchetes extras na tradução.',
        '2. Nunca trunque, corte ou omita partes da frase nem o sujeito, e traduza apenas uma vez.',
        '3. Evite traduções literais. Exemplos:',
        '   - "Where is this?" -> "Que lugar é esse?"',
        '   - "These altars appear to be dedicated to armaments." -> "Esses altares parecem dedicados a armamentos."',
        '   - "What in the...? I can sense a strange presence here." -> "Mas o que...? Sinto uma presença estranha aqui."',
        '4. Respeite o glossário abaixo SOMENTE quando a palavra for usada como nome próprio/personagem/local (se aparecer em minúsculo como substantivo comum, traduza normalmente — ex.: "Rain" personagem permanece "Rain", mas "heavy rain" vira "chuva forte"):',
        glossaryBlock,
        extraRule ? `5. CORREÇÃO OBRIGATÓRIA: ${extraRule}` : '',
        'Responda SOMENTE com um objeto JSON no formato exato: {"items":[{"id":"<mesmo id>","translation":"<texto em pt-BR>"}]}.',
      ].filter(Boolean).join('\n');

  const approxChars = batch.reduce(
    (sum, e) => sum + e.source.length + (isReview ? e.target.length : 0),
    0
  );
  const numCtx = approxChars > 2500 ? 16384 : approxChars > 1000 ? 12288 : 8192;
  const numPredict = approxChars > 2500 ? 8192 : approxChars > 1000 ? 6144 : 4096;

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(180000),
      body: JSON.stringify({
        model,
        stream: false,
        format: 'json',
        keep_alive: '30m',
        options: {
          temperature: 0.2,
          num_ctx: numCtx,
          num_predict: numPredict,
        },
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: JSON.stringify({
              items: protectedBatch.map(({ id, speaker, context, text, current_ptbr, required_tags }) => ({
                id,
                speaker,
                context,
                text,
                ...(required_tags ? { required_tags } : {}),
                ...(isReview ? { current_ptbr } : {}),
              })),
            }),
          },
        ],
      }),
    });
  } catch (err) {
    if ((err as Error)?.name === 'TimeoutError') {
      throw new Error(`Timeout (180s) aguardando resposta do Ollama (${model}).`);
    }
    throw new Error(
      `Não foi possível conectar ao Ollama em ${baseUrl}. Abra o aplicativo Ollama no Windows e tente novamente.`
    );
  }

  if (!response.ok) {
    throw new Error(`Erro no Ollama (${response.status}). Verifique se o Ollama está aberto em ${baseUrl}.`);
  }

  const data = (await response.json()) as { message?: { content?: string } };
  const raw = data.message?.content || '{}';
  const parsedObj = safeJsonParse(raw) as any;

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

async function runSingleBatch(
  batch: TranslationEntry[],
  req: TranslateBatchRequest,
  extraRule?: string
): Promise<Array<{ id: string; target: string }>> {
  const out: Array<{ id: string; target: string }> = [];
  if (req.settings.provider === 'demo') {
    await new Promise((resolve) => setTimeout(resolve, 150));
    for (const entry of batch) {
      out.push({ id: entry.id, target: demoTranslateSingle(entry.source, req.glossary) });
    }
    return out;
  }
  const map =
    req.settings.provider === 'ollama'
      ? await translateBatchWithOllama(batch, req, extraRule)
      : req.settings.provider === 'deepl'
      ? await translateBatchWithDeepL(batch, req)
      : await translateBatchWithGemini(batch, req, extraRule);
  for (const entry of batch) {
    const translated = map.get(entry.id);
    if (translated && translated.trim()) {
      out.push({ id: entry.id, target: translated });
    }
  }
  return out;
}

export async function translateEntries(
  req: TranslateBatchRequest,
  onProgress?: (progress: TranslateBatchProgress) => void,
  translationMemory?: Record<string, string>,
  shouldCancel?: () => boolean,
  onBatchComplete?: (items: Array<{ id: string; target: string; fromTm?: boolean }>) => void
): Promise<Array<{ id: string; target: string; fromTm?: boolean }>> {
  const idSet = new Set(req.entryIds);
  const targets = req.entries.filter((e) => idSet.has(e.id));
  const results: Array<{ id: string; target: string; fromTm?: boolean }> = [];
  const pendingForAi: TranslationEntry[] = [];

  // Apply Translation Memory (TM) exact matches first & emit immediately (skip TM on AI review!)
  if (req.mode !== 'review' && req.settings.useTranslationMemory && translationMemory) {
    const tmHits: Array<{ id: string; target: string; fromTm?: boolean }> = [];
    for (const entry of targets) {
      const mem = translationMemory[entry.source.trim()];
      if (mem && mem.trim()) {
        const hit = { id: entry.id, target: mem, fromTm: true };
        results.push(hit);
        tmHits.push(hit);
      } else {
        pendingForAi.push(entry);
      }
    }
    if (tmHits.length > 0) {
      onBatchComplete?.(tmHits);
    }
  } else {
    pendingForAi.push(...targets);
  }

  // Cap local Ollama batch size to 6 lines and Gemma 4 to 10 lines (16K TPM free tier).
  // For Ollama, also isolate very long multi-paragraph entries (>400 chars) into their own batch
  // so huge summaries like ST_MainSummary never truncate JSON or block adjacent short lines.
  const requestedSize = req.settings.batchSize || 15;
  const isGemmaModel = req.settings.provider === 'gemini' && /^gemma-/i.test(req.settings.geminiModel || '');
  const batchSize =
    req.settings.provider === 'ollama'
      ? Math.max(1, Math.min(6, requestedSize))
      : isGemmaModel
      ? Math.max(1, Math.min(10, requestedSize))
      : Math.max(1, Math.min(50, requestedSize));

  const batches: TranslationEntry[][] = [];
  if (req.settings.provider === 'ollama') {
    let cur: TranslationEntry[] = [];
    for (const entry of pendingForAi) {
      if (entry.source.length > 400 || (req.mode === 'review' && entry.target.length > 400)) {
        if (cur.length > 0) {
          batches.push(cur);
          cur = [];
        }
        batches.push([entry]);
      } else {
        cur.push(entry);
        if (cur.length >= batchSize) {
          batches.push(cur);
          cur = [];
        }
      }
    }
    if (cur.length > 0) batches.push(cur);
  } else {
    for (let i = 0; i < pendingForAi.length; i += batchSize) {
      batches.push(pendingForAi.slice(i, i + batchSize));
    }
  }

  const totalBatches = batches.length;
  let failedBatches = 0;

  for (let b = 0; b < totalBatches; b++) {
    if (shouldCancel?.()) {
      onProgress?.({
        done: results.length,
        total: targets.length,
        batchIndex: b,
        totalBatches,
        message: `Tradução pausada — ${results.length} linha(s) já salva(s)!`,
      });
      return results;
    }

    const batch = batches[b];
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
      message: `${req.mode === 'review' ? 'Revisando' : 'Traduzindo'} lote ${b + 1}/${totalBatches} com ${providerLabel}... (${results.length} salva(s))`,
    });

    let batchOut: Array<{ id: string; target: string }> = [];
    let succeeded = false;

    // Attempt 1 + Retry 1 (with smart backoff on temporary 429 RPM/TPM limits)
    let lastErrorMsg = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        batchOut = await runSingleBatch(batch, req);
        succeeded = true;
        break;
      } catch (err) {
        const e = err as Error & { status?: number; isDailyQuota?: boolean };
        lastErrorMsg = e.message || String(err);

        // Fail fast on offline Ollama, invalid key/model (400/401/403/404), or exhausted daily quota
        if (
          /Não foi possível conectar ao Ollama/i.test(lastErrorMsg) ||
          e.status === 401 ||
          e.status === 403 ||
          e.status === 404 ||
          e.isDailyQuota
        ) {
          throw err;
        }

        if ((e.status === 429 || e.status === 503) && attempt < 2) {
          const waitSec = e.status === 503 ? (attempt === 0 ? 12 : 25) : (attempt === 0 ? 15 : 30);
          const label = e.status === 503 ? 'Servidor sobrecarregado (503)' : 'Limite por minuto (429)';
          onProgress?.({
            done: results.length,
            total: targets.length,
            batchIndex: b + 1,
            totalBatches,
            message: `${label} — aguardando ${waitSec}s para continuar lote ${b + 1}/${totalBatches}... (${results.length} salva(s))`,
          });
          await new Promise((r) => setTimeout(r, waitSec * 1000));
          continue;
        }

        if (attempt === 0) {
          onProgress?.({
            done: results.length,
            total: targets.length,
            batchIndex: b + 1,
            totalBatches,
            message: `Erro temporário no lote ${b + 1} (${lastErrorMsg.slice(0, 80)}). Tentando novamente...`,
          });
          await new Promise((r) => setTimeout(r, 800));
        } else if (attempt >= 1) {
          // Single-line fallback so 1 weird dialogue line NEVER stops or loses the whole batch
          if (batch.length > 1) {
            onProgress?.({
              done: results.length,
              total: targets.length,
              batchIndex: b + 1,
              totalBatches,
              message: `Fallback linha a linha no lote ${b + 1}/${totalBatches}: ${lastErrorMsg.slice(0, 70)}`,
            });
            for (const single of batch) {
              if (shouldCancel?.()) break;
              try {
                const one = await runSingleBatch([single], req);
                batchOut.push(...one);
              } catch (singleErr) {
                const se = singleErr as Error & { status?: number; isDailyQuota?: boolean };
                if (se.status === 401 || se.status === 403 || se.status === 404 || se.isDailyQuota) {
                  throw singleErr;
                }
              }
            }
            succeeded = batchOut.length > 0;
          }
          break;
        }
      }
    }

    if (batchOut.length > 0) {
      // Tag-integrity guard: retry once if AI dropped/broke tags; in review mode, never replace valid tags with broken ones.
      if (req.settings.provider === 'gemini' || req.settings.provider === 'ollama') {
        const entryById = new Map(batch.map((e) => [e.id, e]));
        const verifiedOut: Array<{ id: string; target: string }> = [];
        for (const item of batchOut) {
          const entry = entryById.get(item.id);
          if (!entry) {
            verifiedOut.push(item);
            continue;
          }

          // Block/strip hallucinated internal __TAG_N__ leaks (e.g. Ollama qwen2.5:7b inventing __TAG_0__...__TAG_1__)
          const hasLeakedInternalTag = /__TAG_\d+__/i.test(item.target);
          const looksDuplicatedInReview =
            req.mode === 'review' &&
            entry.target.trim().length > 15 &&
            item.target.length > entry.target.length * 1.65 + 30;

          if (req.mode === 'review' && (hasLeakedInternalTag || looksDuplicatedInReview)) {
            verifiedOut.push({ id: entry.id, target: entry.target });
            continue;
          }

          const cleanedTarget = hasLeakedInternalTag
            ? item.target.replace(/__TAG_\d+__/gi, '').replace(/\s{2,}/g, ' ').trim()
            : item.target;

          const check = validatePlaceholders(entry.source, cleanedTarget);
          if (check.valid) {
            verifiedOut.push({ id: item.id, target: cleanedTarget });
            continue;
          }
          let repaired = cleanedTarget;
          if (!shouldCancel?.()) {
            try {
              const p = maskPlaceholders(entry.source);
              const requiredKeys = Array.from(p.tokens.keys()).join(', ');
              const retryOne = await runSingleBatch(
                [{ ...entry, target: item.target }],
                { ...req, mode: req.mode === 'review' ? 'review' : 'translate' },
                `A resposta anterior QUEBROU tags (faltando: ${check.missing.join(', ') || 'nenhuma'}; extras: ${check.extra.join(', ') || 'nenhuma'}). Use EXATAMENTE todos os marcadores: ${requiredKeys}.`
              );
              const candidate = retryOne[0]?.target;
              if (candidate && validatePlaceholders(entry.source, candidate).valid) {
                repaired = candidate;
              }
            } catch {
              // Fall through to protection check below
            }
          }
          if (
            req.mode === 'review' &&
            !validatePlaceholders(entry.source, repaired).valid &&
            entry.target.trim() &&
            validatePlaceholders(entry.source, entry.target).valid
          ) {
            // Keep previous valid translation instead of corrupting its tags during review
            verifiedOut.push({ id: entry.id, target: entry.target });
          } else {
            verifiedOut.push({ id: item.id, target: repaired });
          }
        }
        batchOut = verifiedOut;
      }

      results.push(...batchOut);
      // Emit immediately so UI & autosave persist every single completed batch LIVE!
      onBatchComplete?.(batchOut);
    }
    if (!succeeded) {
      failedBatches++;
    }
  }

  onProgress?.({
    done: results.length,
    total: targets.length,
    batchIndex: totalBatches,
    totalBatches,
    message:
      failedBatches > 0
        ? `Concluído: ${results.length} salva(s) (${failedBatches} lote(s) pulado(s) por erro da IA).`
        : `Tradução concluída! ${results.length} linha(s) salva(s).`,
  });

  return results;
}
