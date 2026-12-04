import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ClipboardPaste, Gamepad2, Pencil, Plus, Search, Sparkles, Trash2, X } from 'lucide-react'
import { groupWords as wordsApi } from '../../lib/api'
import { notifyError, notifySuccess } from '../../lib/toast'
import type { Group, GroupWord, SmartWord } from '../../lib/types'
import { Button, Card, EmptyState, Input, Spinner } from '../ui'
import { WordsImportModal, WordsPromptModal } from './SmartWordsModals'

/**
 * The group's own word list: the words its students practise first in the Mini App's games
 * (Kunlik 5, Takrorlash, Juftini top), ahead of the level's built-in pack. Filled from an AI's
 * answer, one by one, or from the group's SMART word games.
 */
export function WordsTab({ group }: { group: Group }) {
  const queryClient = useQueryClient()
  const list = useQuery({ queryKey: ['group-words', group.id], queryFn: () => wordsApi.list(group.id) })
  const [modal, setModal] = useState<'prompt' | 'import' | null>(null)
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState<SmartWord>({ word: '', translation: '' })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['group-words', group.id] })

  const add = useMutation({
    mutationFn: (words: SmartWord[]) => wordsApi.add(group.id, words),
    onSuccess: ({ added, skipped }) => {
      notifySuccess(skipped > 0 ? `${added} ta soʻz qoʻshildi, ${skipped} tasi roʻyxatda bor edi` : `${added} ta soʻz qoʻshildi`)
      refresh()
    },
    onError: (err) => notifyError(err, 'Soʻzlarni qoʻshib boʻlmadi'),
  })

  const remove = useMutation({
    mutationFn: (ids: string[]) => wordsApi.remove(group.id, ids),
    onSuccess: refresh,
    onError: (err) => notifyError(err, 'Oʻchirib boʻlmadi'),
  })

  const words = useMemo(() => list.data?.words ?? [], [list.data])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? words.filter((w) => w.word.toLowerCase().includes(q) || w.translation.toLowerCase().includes(q)) : words
  }, [words, query])
  const fromSmart = list.data?.fromSmart ?? []

  async function importWords(imported: SmartWord[], mode: 'append' | 'replace') {
    if (mode === 'replace' && words.length > 0) {
      if (!window.confirm(`Roʻyxatdagi ${words.length} ta soʻz oʻchirilib, import qilinganlari bilan almashtirilsinmi?`)) return
      try {
        await wordsApi.remove(
          group.id,
          words.map((w) => w.id),
        )
      } catch (err) {
        return notifyError(err, 'Eski soʻzlarni oʻchirib boʻlmadi')
      }
    }
    setModal(null)
    add.mutate(imported)
  }

  function addOne(e: React.FormEvent) {
    e.preventDefault()
    if (!draft.word.trim() || !draft.translation.trim()) return
    add.mutate([draft], { onSuccess: () => setDraft({ word: '', translation: '' }) })
  }

  if (list.isLoading) return <Spinner />
  if (list.error) return <EmptyState title="Soʻzlarni yuklab boʻlmadi" />

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Guruh soʻzlari ({words.length})</h2>
            <p className="mt-1 max-w-xl text-xs text-slate-500 dark:text-slate-400">
              Oʻquvchilar bu soʻzlarni Mini Ilovadagi oʻyinlarda — Kunlik 5, Takrorlash va Juftini top — birinchi navbatda mashq qiladi. Soʻzlar kam boʻlsa,
              daraja uchun tayyor soʻzlar qoʻshiladi. Ball berilmaydi.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setModal('prompt')}>
              <Sparkles className="h-4 w-4" /> AI uchun prompt
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => setModal('import')}>
              <ClipboardPaste className="h-4 w-4" /> Matndan import qilish
            </Button>
          </div>
        </div>

        {fromSmart.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 dark:border-brand-500/30 dark:bg-brand-500/10">
            <p className="text-sm text-brand-800 dark:text-brand-200">
              <Gamepad2 className="mr-1.5 inline h-4 w-4" />
              Guruhning SMART oʻyinlarida roʻyxatda yoʻq <b>{fromSmart.length}</b> ta soʻz bor.
            </p>
            <Button type="button" size="sm" loading={add.isPending} onClick={() => add.mutate(fromSmart)}>
              <Plus className="h-4 w-4" /> Hammasini qoʻshish
            </Button>
          </div>
        )}

        <form onSubmit={addOne} className="mt-4 flex flex-wrap items-center gap-2">
          <Input
            value={draft.word}
            onChange={(e) => setDraft({ ...draft, word: e.target.value })}
            placeholder="apple"
            aria-label="Soʻz"
            className="min-w-40 flex-1"
          />
          <span className="text-slate-400">—</span>
          <Input
            value={draft.translation}
            onChange={(e) => setDraft({ ...draft, translation: e.target.value })}
            placeholder="olma"
            aria-label="Tarjimasi"
            className="min-w-40 flex-1"
          />
          <Button type="submit" disabled={!draft.word.trim() || !draft.translation.trim()} loading={add.isPending}>
            <Plus className="h-4 w-4" /> Qoʻshish
          </Button>
        </form>
      </Card>

      {words.length === 0 ? (
        <EmptyState
          title="Hozircha soʻz yoʻq"
          description="“AI uchun prompt” bilan roʻyxat tuzdiring va “Matndan import qilish” orqali bir yoʻla qoʻshing."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Qidirish…" className="pl-9" aria-label="Qidirish" />
            </div>
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={remove.isPending}
              onClick={() => {
                if (window.confirm(`Guruhning barcha ${words.length} ta soʻzi oʻchirilsinmi?`)) remove.mutate(words.map((w) => w.id))
              }}
            >
              <Trash2 className="h-4 w-4" /> Hammasini oʻchirish
            </Button>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {shown.map((w) => (
              <WordRow key={w.id} word={w} onDelete={() => remove.mutate([w.id])} onSaved={refresh} />
            ))}
            {shown.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">“{query}” topilmadi</li>}
          </ul>
        </Card>
      )}

      {modal === 'prompt' && <WordsPromptModal level={group.level?.name} onClose={() => setModal(null)} />}
      {modal === 'import' && <WordsImportModal onImport={importWords} onClose={() => setModal(null)} />}
    </div>
  )
}

function WordRow({ word, onDelete, onSaved }: { word: GroupWord; onDelete: () => void; onSaved: () => void }) {
  const [editing, setEditing] = useState<SmartWord | null>(null)
  const save = useMutation({
    mutationFn: (next: SmartWord) => wordsApi.update(word.id, next),
    onSuccess: () => {
      setEditing(null)
      onSaved()
    },
    onError: (err) => notifyError(err, 'Saqlab boʻlmadi'),
  })

  if (editing) {
    return (
      <li className="flex flex-wrap items-center gap-2 px-4 py-2">
        <Input value={editing.word} onChange={(e) => setEditing({ ...editing, word: e.target.value })} aria-label="Soʻz" className="min-w-32 flex-1" autoFocus />
        <span className="text-slate-400">—</span>
        <Input
          value={editing.translation}
          onChange={(e) => setEditing({ ...editing, translation: e.target.value })}
          aria-label="Tarjimasi"
          className="min-w-32 flex-1"
        />
        <Button type="button" size="sm" loading={save.isPending} onClick={() => save.mutate(editing)} title="Saqlash">
          <Check className="h-4 w-4" />
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)} title="Bekor qilish">
          <X className="h-4 w-4" />
        </Button>
      </li>
    )
  }

  return (
    <li className="group flex items-center gap-3 px-4 py-2.5 text-sm">
      <span className="min-w-0 flex-1 truncate font-medium text-slate-900 dark:text-slate-100">{word.word}</span>
      <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">{word.translation}</span>
      <button
        type="button"
        title="Tahrirlash"
        onClick={() => setEditing({ word: word.word, translation: word.translation })}
        className="text-slate-400 hover:text-brand-600 dark:text-slate-500 dark:hover:text-brand-400"
      >
        <Pencil className="h-4 w-4" />
      </button>
      <button type="button" title="Oʻchirish" onClick={onDelete} className="text-slate-400 hover:text-red-600 dark:text-slate-500 dark:hover:text-red-400">
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  )
}
