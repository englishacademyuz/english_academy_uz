import { useMemo, useRef, useState } from 'react'
import { Copy } from 'lucide-react'
import { buildWordsPrompt, parseWordList, type SmartWord } from '@tashkurgan/shared'
import { notifyError, notifySuccess } from '../../lib/toast'
import { Button, Field, Input, Modal, Textarea } from '../ui'

/**
 * The vocabulary game's version of the test section's two AI buttons: a ready prompt that asks
 * ChatGPT/Claude/Gemini for a word list, and a box that reads the answer back.
 */

export function WordsPromptModal({ level, onClose }: { level?: string; onClose: () => void }) {
  const [topic, setTopic] = useState('')
  const [count, setCount] = useState('15')
  const previewRef = useRef<HTMLTextAreaElement>(null)
  const prompt = buildWordsPrompt({ count: Math.max(4, Number(count) || 15), level, topic })

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
    } catch {
      // The Clipboard API needs a secure context; fall back to the selection.
      previewRef.current?.select()
      if (!document.execCommand('copy')) return notifyError(null, 'Nusxa olib boʻlmadi — matnni qoʻlda belgilang')
    }
    notifySuccess('Nusxa olindi')
  }

  return (
    <Modal title="AI uchun prompt — soʻzlar" onClose={onClose} size="lg">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
          <Field label="Mavzu">
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Animals" autoFocus />
          </Field>
          <Field label="Soʻzlar soni">
            <Input type="number" min={4} max={60} step={1} value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
        </div>
        <Field label="Prompt">
          <Textarea ref={previewRef} readOnly value={prompt} rows={11} className="font-mono text-xs" />
        </Field>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Promptni ChatGPT, Claude yoki Gemini'ga yuboring, javobini esa “Matndan import qilish” orqali shu yerga qoʻying.
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Yopish
          </Button>
          <Button type="button" onClick={copy}>
            <Copy className="h-4 w-4" /> Nusxa olish
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** Pasted words → pairs, previewed live; nothing is saved until the teacher presses "Saqlash". */
export function WordsImportModal({
  onImport,
  onClose,
}: {
  onImport: (words: SmartWord[], mode: 'append' | 'replace') => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const result = useMemo(() => parseWordList(text), [text])
  const canImport = result.words.length > 0

  return (
    <Modal title="Soʻzlarni matndan import qilish" onClose={onClose} size="lg">
      <div className="space-y-4">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'apple - olma\nhouse - uy\ncat - mushuk'}
          rows={12}
          autoFocus
          className="font-mono text-xs"
        />

        {text.trim() && (
          <div className="rounded-lg border border-slate-200 px-4 py-3 text-sm dark:border-slate-700">
            <p className="font-medium text-slate-900 dark:text-slate-100">
              {result.words.length} ta soʻz topildi
              {result.errors.length > 0 && (
                <span className="text-red-600 dark:text-red-400">
                  , {result.errors.length} ta qator oʻqilmadi ({result.errors.join(', ')}-qator)
                </span>
              )}
            </p>
            {result.errors.length > 0 && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Har bir qator “soʻz - tarjima” koʻrinishida boʻlsin.</p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="button" variant="secondary" disabled={!canImport} onClick={() => onImport(result.words, 'replace')}>
            Almashtirish
          </Button>
          <Button type="button" disabled={!canImport} onClick={() => onImport(result.words, 'append')}>
            Qoʻshish
          </Button>
        </div>
      </div>
    </Modal>
  )
}
