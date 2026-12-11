export interface PostNoteConfig {
  congregation: string;
  hashtags: string;
  defaultQuoteAuthor: string;
  defaultQuoteLocation: string;
  deepseekApiKey: string;
}

export interface LearnedPostExample {
  id: string;
  eventTitle: string;
  text: string;
  savedAt: string;
}

export interface PostNoteDraftInput {
  eventTitle: string;
  dateLabel: string;
  congregation: string;
  contextNote?: string;
  quoteText?: string;
  quoteAuthor?: string;
  quoteLocation?: string;
  hashtags: string;
}

export const DEFAULT_POST_NOTE_CONFIG: PostNoteConfig = {
  congregation: 'La Luz del Mundo, Vistas de la Cantera, Tepic',
  hashtags: '#LLDM | #CentenarioLLDM | #SiempreUnidos',
  defaultQuoteAuthor: 'Apóstol de Jesucristo Naasón Joaquín García',
  defaultQuoteLocation: 'Nueva York, Nueva York',
  deepseekApiKey: '',
};

export const SEED_POST_EXAMPLE: LearnedPostExample = {
  id: 'seed-default',
  eventTitle: 'Escuela Dominical',
  savedAt: '2026-09-20T12:00:00.000Z',
  text: `Escuela Dominical (Domingo 20 de Septiembre 2026 - La Luz del Mundo, Vistas de la Cantera, Tepic)

Con presteza los hermanos de este lugar acudieron a escuchar la recordacion de la Carta Apostolica enviada dias atras.

“Cuando observamos una dificultad únicamente desde la capacidad humana, llegamos rápidamente a la conclusión de que no existe salida, pero cuando permitimos que Dios intervenga, aparecen caminos que antes no estaban en nuestros cálculos.”

Apóstol de Jesucristo Naasón Joaquín García
Nueva York, Nueva York

#LLDM | #CentenarioLLDM | #SiempreUnidos`,
};

const MAX_LEARNED_EXAMPLES = 8;

const EVENT_BODY_TEMPLATES: Array<{ match: RegExp; lines: string[] }> = [
  {
    match: /escuela\s+dominical/i,
    lines: [
      'Con presteza y alegría, los hermanos de este lugar acudieron a la Escuela Dominical para ser edificados con la enseñanza espiritual.',
      'Reunidos en unidad, los hermanos de este lugar participaron con reverencia y gozo en la Escuela Dominical de este día.',
    ],
  },
  {
    match: /oraci[oó]n/i,
    lines: [
      'Con fervor espiritual, la iglesia de este lugar se reunió para elevar sus oraciones y alabanzas delante de Dios.',
      'Con presteza y fe, los hermanos acudieron al tiempo de oración, fortaleciendo su comunión espiritual.',
    ],
  },
  {
    match: /j[oó]venes/i,
    lines: [
      'Con entusiasmo y reverencia, la juventud de este lugar se reunió para ser instruida y fortalecida en la fe.',
    ],
  },
  {
    match: /aniversario|especial|santa\s+cena/i,
    lines: [
      'Con gran gozo y gratitud a Dios, la iglesia de este lugar celebró este servicio especial en un ambiente de unidad y bendición.',
    ],
  },
];

export function buildOfflinePostNote(input: PostNoteDraftInput, variantIndex = 0): string {
  const event = input.eventTitle.trim() || 'Servicio Espiritual';
  const datePart = input.dateLabel.trim();
  const cong = input.congregation.trim();
  const headerMeta = [datePart, cong].filter(Boolean).join(' - ');
  const header = headerMeta ? `${event} (${headerMeta})` : event;

  const context = input.contextNote?.trim();
  let body = '';
  if (context) {
    body = `Con presteza los hermanos de este lugar acudieron a este servicio de ${event}, donde ${context.charAt(0).toLowerCase()}${context.slice(1)}${/[.!?]$/.test(context) ? '' : '.'}`;
  } else {
    const matched = EVENT_BODY_TEMPLATES.find((t) => t.match.test(event));
    const options = matched?.lines ?? [
      `Con presteza y reverencia, los hermanos de este lugar se reunieron para participar en ${event}.`,
    ];
    body = options[Math.abs(variantIndex) % options.length];
  }

  const parts: string[] = [header, body];

  const quote = input.quoteText?.trim();
  if (quote) {
    const cleanQuote = quote.replace(/^[“"]|[”"]$/g, '').trim();
    parts.push(`“${cleanQuote}”`);
    const attribution = [input.quoteAuthor?.trim(), input.quoteLocation?.trim()]
      .filter(Boolean)
      .join('\n');
    if (attribution) {
      parts.push(attribution);
    }
  }

  const hashtags = input.hashtags.trim();
  if (hashtags) {
    parts.push(hashtags);
  }

  return parts.join('\n\n');
}

export function addLearnedPostExample(
  existing: LearnedPostExample[],
  eventTitle: string,
  finalText: string
): LearnedPostExample[] {
  const normalized = finalText.trim();
  if (normalized.length < 24) return existing;

  const deduped = existing.filter((item) => item.text.trim() !== normalized);
  const next: LearnedPostExample = {
    id: `note-${Date.now()}`,
    eventTitle: eventTitle.trim() || 'Servicio',
    text: normalized,
    savedAt: new Date().toISOString(),
  };

  return [next, ...deduped].slice(0, MAX_LEARNED_EXAMPLES);
}

export function buildDeepSeekMessages(
  input: PostNoteDraftInput,
  examples: LearnedPostExample[]
): Array<{ role: 'system' | 'user'; content: string }> {
  const activeExamples = (examples.length > 0 ? examples : [SEED_POST_EXAMPLE]).slice(0, 4);
  const examplesBlock = activeExamples
    .map((ex, idx) => `--- EJEMPLO ${idx + 1} (${ex.eventTitle}) ---\n${ex.text}`)
    .join('\n\n');

  const systemPrompt = [
    'Eres el asistente de redacción para publicaciones de Facebook de una congregación de La Luz del Mundo.',
    'Tu tarea es redactar una nota cálida, respetuosa, natural y fiel al estilo exacto de los ejemplos del usuario.',
    'Reglas estrictas:',
    '1. Respeta la estructura exacta: Encabezado en la primera línea, luego párrafo breve de crónica (1 a 3 oraciones), luego cita textual entre comillas “...” y su atribución SOLO si el usuario proporcionó una cita, y al final la línea de hashtags.',
    '2. No inventes citas bíblicas ni frases apostólicas si el usuario no escribió ninguna cita.',
    '3. Usa un español natural, cercano y reverente (como "con presteza", "los hermanos de este lugar"), sin sonar robótico ni exagerado.',
    '4. Devuelve únicamente el texto final listo para copiar y pegar, sin explicaciones ni saludos.',
  ].join('\n');

  const userLines = [
    'Ejemplos reales de publicaciones anteriores del usuario (imita este estilo):',
    examplesBlock,
    '',
    'Datos para la nueva publicación:',
    `- Evento: ${input.eventTitle.trim() || 'Servicio Espiritual'}`,
    `- Fecha: ${input.dateLabel.trim() || 'Hoy'}`,
    `- Congregación: ${input.congregation.trim()}`,
    `- Detalles o tema del servicio: ${input.contextNote?.trim() || 'Servicio ordinario con buena asistencia y reverencia'}`,
    input.quoteText?.trim()
      ? `- Cita textual a incluir: ${input.quoteText.trim()}\n- Autor: ${input.quoteAuthor?.trim() || ''}\n- Lugar: ${input.quoteLocation?.trim() || ''}`
      : '- Cita textual: (ninguna, omitir bloque de cita)',
    `- Hashtags finales: ${input.hashtags.trim()}`,
  ];

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userLines.join('\n') },
  ];
}
