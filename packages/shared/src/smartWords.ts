/**
 * A SMART vocabulary game's word list, as a teacher pastes it -- shared by the server (which
 * builds questions from it) and the admin panel (which reads a pasted list, and writes the AI
 * prompt that asks for one).
 */

export type SmartWord = { word: string; translation: string }

/** "apple - olma" lines -- also "apple — olma", "apple: olma", "apple = olma", numbered or bulleted. */
const WORD_LINE_RE = /^\s*(?:\d{1,3}[.)]\s*|[-•*]\s+)?(.+?)\s*(?:\s[-–—=]\s|:\s|\t)\s*(.+?)\s*$/

/** A pasted word list, one pair per line; the numbers of lines that don't read as a pair come back too. */
export function parseWordList(text: string): { words: SmartWord[]; errors: number[] } {
  const words: SmartWord[] = []
  const errors: number[] = []
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return
    const match = line.replace(/\*\*/g, '').match(WORD_LINE_RE)
    if (match && match[1].trim() && match[2].trim()) words.push({ word: match[1].trim(), translation: match[2].trim() })
    else errors.push(i + 1)
  })
  return { words, errors }
}

/** A ready-to-paste prompt for ChatGPT/Claude/Gemini whose answer `parseWordList` reads back. */
export function buildWordsPrompt({ count, level, topic }: { count: number; level?: string; topic: string }): string {
  const audience = level ? `${level} level students` : 'students'
  return `Give ${count} English words for ${audience}, with their Uzbek translation.
Topic: ${topic.trim() || '(any)'}
Use EXACTLY this format, one word per line, with no introduction, no numbering, no explanations, no markdown:

apple - olma
house - uy

Rules:
- One word (or a short phrase) and its translation per line, separated by " - ".
- Every translation is different from the others.`
}
