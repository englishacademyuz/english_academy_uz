import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ExternalLink, Link2Off, Loader2, Send } from 'lucide-react'
import { groups as groupsApi } from '../../lib/api'
import { notifyError, notifySuccess } from '../../lib/toast'
import type { Group } from '../../lib/types'
import { Button } from '../ui'

/**
 * "Telegram guruh" in the group form: the group's own Telegram group chat, where the bot posts the
 * group's news (new tests and games, announcements, lesson moves). Linking opens Telegram with an
 * "add the bot to a group" link; Telegram asks which group and makes the bot an admin there, and
 * the bot links the chat it lands in -- nobody types an id. Until then the field checks back.
 */
export function TelegramChatField({ group }: { group?: Group }) {
  const queryClient = useQueryClient()
  const [link, setLink] = useState<string | null>(null)

  const chatQuery = useQuery({
    queryKey: ['group', group?.id],
    queryFn: () => groupsApi.get(group!.id),
    enabled: !!group,
    initialData: group,
    // Waiting for the bot to be added: check every few seconds.
    refetchInterval: (query) => (link && !query.state.data?.telegramChatId ? 3000 : false),
  })
  const current = chatQuery.data
  const linked = !!current?.telegramChatId

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['group', group?.id] })
    queryClient.invalidateQueries({ queryKey: ['groups'] })
  }

  const linkMutation = useMutation({
    mutationFn: () => groupsApi.telegramChatLink(group!.id),
    onSuccess: ({ url }) => {
      setLink(url)
      window.open(url, '_blank', 'noopener')
    },
    onError: (err) => notifyError(err, 'Havola yaratib boʻlmadi'),
  })
  const unlinkMutation = useMutation({
    mutationFn: () => groupsApi.unlinkTelegramChat(group!.id),
    onSuccess: () => {
      notifySuccess('Telegram guruh uzildi')
      setLink(null)
      refresh()
    },
    onError: (err) => notifyError(err, 'Telegram guruhni uzib boʻlmadi'),
  })

  // Just linked while waiting: say so once, and stop waiting.
  useEffect(() => {
    if (!link || !linked) return
    setLink(null)
    notifySuccess('Telegram guruh ulandi')
    queryClient.invalidateQueries({ queryKey: ['groups'] })
  }, [link, linked, queryClient])

  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <span className="flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-slate-200">
        <Send className="h-4 w-4 text-sky-500" /> Telegram guruh
      </span>

      {!group ? (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Guruh yaratilgach, uni «Tahrirlash» orqali oʻz Telegram guruhiga ulash mumkin.
        </p>
      ) : linked ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-emerald-50 px-3 py-2 dark:bg-emerald-500/10">
          <span className="flex min-w-0 items-center gap-2 text-sm">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate font-medium text-emerald-800 dark:text-emerald-300">{current?.telegramChatTitle || 'Telegram guruh'}</span>
            <span className="shrink-0 text-xs text-emerald-700/80 dark:text-emerald-400/80">ulangan</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            loading={unlinkMutation.isPending}
            onClick={() => {
              if (window.confirm('Telegram guruh uzilsinmi? Bot u yerdan chiqib ketadi va xabar yubormaydi.')) unlinkMutation.mutate()
            }}
          >
            <Link2Off className="h-3.5 w-3.5" /> Uzish
          </Button>
        </div>
      ) : link ? (
        <div className="mt-2 space-y-2 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:bg-sky-500/10 dark:text-sky-200">
          <p className="flex items-center gap-2 font-medium">
            <Loader2 className="h-4 w-4 animate-spin" /> Telegramda guruhni tanlang…
          </p>
          <p className="text-xs">Telegram ochiladi: guruhni tanlang va botni admin qilib qoʻshing. Ulangach, bu yerda koʻrinadi.</p>
          <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline dark:text-sky-300">
            <ExternalLink className="h-3.5 w-3.5" /> Telegramni qayta ochish
          </a>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" size="sm" loading={linkMutation.isPending} onClick={() => linkMutation.mutate()}>
            <Send className="h-3.5 w-3.5" /> Telegram guruhni ulash
          </Button>
          <span className="text-xs text-slate-500 dark:text-slate-400">Ulanmagan</span>
        </div>
      )}

      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        Guruh chatiga yangi testlar, SMART oʻyinlar, eʼlonlar va dars oʻzgarishlari yuboriladi. Toʻlov, davomat va baholar faqat shaxsiy chatlarga boradi.
      </p>
    </div>
  )
}
