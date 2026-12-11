import {
  DEFAULT_POST_NOTE_CONFIG,
  type LearnedPostExample,
  type PostNoteConfig,
  type PostNoteDraftInput,
  SEED_POST_EXAMPLE,
  addLearnedPostExample,
  buildDeepSeekMessages,
} from '../utils/postNoteModel';

const CONFIG_STORAGE_KEY = 'bereasnap_post_config_v1';
const EXAMPLES_STORAGE_KEY = 'bereasnap_post_examples_v1';
const DEEPSEEK_API_URL = 'https://api.deepseek.com/chat/completions';

export function loadPostNoteConfig(): PostNoteConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_POST_NOTE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<PostNoteConfig>;
    return {
      ...DEFAULT_POST_NOTE_CONFIG,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_POST_NOTE_CONFIG };
  }
}

export function savePostNoteConfig(config: PostNoteConfig): void {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLearnedPostExamples(): LearnedPostExample[] {
  try {
    const raw = localStorage.getItem(EXAMPLES_STORAGE_KEY);
    if (!raw) return [SEED_POST_EXAMPLE];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [SEED_POST_EXAMPLE];
    return parsed;
  } catch {
    return [SEED_POST_EXAMPLE];
  }
}

export function saveLearnedPostNote(eventTitle: string, finalText: string): LearnedPostExample[] {
  const current = loadLearnedPostExamples();
  const updated = addLearnedPostExample(current, eventTitle, finalText);
  try {
    localStorage.setItem(EXAMPLES_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export async function generatePostNoteWithDeepSeek(
  apiKey: string,
  input: PostNoteDraftInput,
  examples: LearnedPostExample[]
): Promise<string> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Ingresa tu API Key de DeepSeek en Ajustes de estilo.');
  }

  const response = await fetch(DEEPSEEK_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cleanKey}`,
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: buildDeepSeekMessages(input, examples),
      temperature: 0.7,
      max_tokens: 450,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    if (response.status === 401) {
      throw new Error('API Key de DeepSeek inválida o expirada.');
    }
    if (response.status === 402) {
      throw new Error('Sin saldo en tu cuenta DeepSeek. Usa "Plantilla rápida" offline.');
    }
    throw new Error(`Error DeepSeek (${response.status}): ${errText.slice(0, 120) || 'intenta de nuevo'}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('DeepSeek devolvió una respuesta vacía.');
  }
  return content;
}
