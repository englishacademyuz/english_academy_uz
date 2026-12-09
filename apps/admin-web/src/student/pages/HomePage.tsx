import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { dayKeyOf } from '../../lib/schedule'
import { toDateInputValue } from '../../lib/format'
import { miniApi } from '../api'
import { richTextToPlain } from '../../lib/richText'
import { ChampionSpotlight } from '../components/champion'
import { GrowthChart } from '../components/growth'
import { BellIcon, ClockIcon, CupTile, GradeFace, HomeworkTile, TrophyIcon, isPodium } from '../components/art'
import { homeworkPreviewText } from '../components/HomeworkImages'
import { NewChatMessageCard, PaymentCard, inboxCount } from '../components/notices'
import { deadlineLabel, homeworkDeadline, timeLeft, urgencyOf, useNow, type HomeworkDeadline } from '../deadline'
import { ErrorState, Loading, Screen } from '../components/kit'
import { nextLesson, relativeDay } from '../components/schedule'
import { GRADE, MONTHS, averageOf, capitalize, firstName, formatDateTime, gradeOf, weekdayDate } from '../format'
import { currentMonthName } from './RatingPage'
import type { GroupSummary, MiniGroupRanking, MiniHome, MiniScheduleChange } from '../types'

/**
 * Bosh sahifa answers one question -- "what do I need to do today?": at most one pressing notice,
 * the next lesson, today's tasks, how this month is going, and the growth chart. News, payment and the rest wait
 * behind the bell; points and the group table have their own Reyting tab.
 */
export function HomePage() {
  const home = useQuery({ queryKey: ['mini', 'home'], queryFn: miniApi.home })
  const now = useNow()

  if (home.isLoading) return <Loading />
  if (home.error || !home.data) {
    return (
      <Screen title="Bosh sahifa">
        <ErrorState error={home.error} onRetry={() => home.refetch()} />
      </Screen>
    )
  }

  const { student, group, scheduleChanges, lastLesson, latestHomework, openQuizzes, monthProgress, monthPoints, groupRanking, champions, payment, unreadChat } =
    home.data

  // A homework task due within a day and not handed in is the most pressing thing after a late payment.
  const deadline = latestHomework
    ? homeworkDeadline(latestHomework.dueDate, latestHomework.images, now, latestHomework.handedIn)
    : null
  const urgency = deadline ? urgencyOf(deadline.at, now) : null
  const hurry = !!latestHomework && !!deadline && (urgency === 'soon' || urgency === 'hot')

  // The one "important" slot -- everything else is counted on the bell.
  const late = payment && (payment.stage === 'overdue' || payment.stage === 'debtor')
  let important: ReactNode = null
  let homeworkInImportant = false
  if (late) important = <PaymentCard payment={payment} />
  else if (hurry) {
    important = <UrgentHomeworkCard homework={latestHomework} deadline={deadline} now={now} />
    homeworkInImportant = true
  } else if (payment?.stage === 'due') important = <PaymentCard payment={payment} />
  else if (unreadChat > 0) important = <NewChatMessageCard count={unreadChat} />

  return (
    <div className="flex flex-col gap-5 px-[18px] pb-8 pt-5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[13px] font-bold text-tg-muted">Umid Edu</span>
          <h1 className="truncate font-tg-display text-[30px] font-semibold leading-[1.1]">Salom, {student.firstName}!</h1>
        </div>
        <BellButton count={inboxCount(home.data)} />
      </header>

      <PointsStrip points={monthPoints} ranking={groupRanking} />

      {important}

      {group && <NextLesson group={group} changes={scheduleChanges} lastLesson={lastLesson} />}

      <TodayTasks
        homework={homeworkInImportant ? null : latestHomework}
        deadline={deadline}
        quizzes={openQuizzes}
        now={now}
      />

      <MonthSummary progress={monthProgress} />

      <GrowthChart />

      {/* Only the once-a-month celebration plays here; the champion card itself lives on Reyting. */}
      <ChampionSpotlight champions={champions} studentKey={`${student.firstName}-${student.lastName}`} showCard={false} />
    </div>
  )
}

function BellButton({ count }: { count: number }) {
  return (
    <Link
      to="/student/inbox"
      aria-label={count > 0 ? `Bildirishnomalar: ${count} ta yangi` : 'Bildirishnomalar'}
      className="relative flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border-2 border-tg-line bg-white text-tg-ink active:scale-95"
    >
      <BellIcon size={26} />
      {count > 0 && (
        <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-tg-cherry px-1.5 text-[13px] font-extrabold text-white">
          {count}
        </span>
      )}
    </Link>
  )
}

/** One slim row: this month's points and my place -- the whole table is a tap away on Reyting. */
function PointsStrip({ points, ranking }: { points: number; ranking: MiniGroupRanking | null }) {
  const place = ranking?.myPlace ?? null
  const cup = ranking && points > 0 && isPodium(place) ? place : null
  return (
    <Link
      to="/student/rating"
      className="flex items-center gap-3 rounded-[22px] border-2 border-tg-line bg-white p-2.5 pr-4 active:scale-[0.99]"
    >
      {cup ? (
        <CupTile place={cup} size={48} />
      ) : (
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-tg-sun text-tg-ink">
          <TrophyIcon size={28} cupFill="#FFF3BF" />
        </span>
      )}
      <span className="flex min-w-0 grow flex-col">
        <span className="font-tg-display text-xl font-semibold leading-tight tabular-nums">{points} ball</span>
        <span className="truncate text-[13px] font-bold text-tg-muted">
          {capitalize(currentMonthName())} · {place != null ? `guruhda ${place}-oʻrin` : 'reyting'}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-tg-faint" strokeWidth={2.5} />
    </Link>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "2 kun 05 soat" -- the two largest units that fit. */
function countdownText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  if (days > 0) return `${days} kun ${pad(hours)} soat`
  if (hours > 0) return `${hours} soat ${pad(minutes)} daqiqa`
  return `${minutes} daqiqa ${pad(s % 60)} soniya`
}

function NextLesson({ group, changes, lastLesson }: { group: GroupSummary; changes: MiniScheduleChange[]; lastLesson: MiniHome['lastLesson'] }) {
  // Ticks once a second -- the countdown shows seconds in its last minutes.
  const now = useNow(1000)
  const next = nextLesson(group, changes, now)
  if (!next) return null

  const started = next.start <= now
  // The teacher opens the day's lesson (and its topic) around lesson time.
  const topic = lastLesson && dayKeyOf(lastLesson.date) === toDateInputValue(next.start) ? lastLesson.topic : null

  return (
    <section className="flex flex-col gap-2 rounded-[24px] bg-tg-ink px-[18px] py-4 text-white">
      <div className="flex items-center gap-2 text-tg-sun">
        <ClockIcon size={20} />
        <span className="text-[15px] font-extrabold">{started ? 'Dars boshlandi!' : 'Keyingi dars'}</span>
        {next.moved && (
          <span className="ml-auto rounded-full bg-tg-orange px-2.5 py-0.5 text-xs font-extrabold text-white">Vaqti oʻzgardi</span>
        )}
      </div>
      {!started && (
        <span className="font-tg-display text-[34px] font-bold leading-none tabular-nums text-tg-sun" aria-live="off">
          {countdownText(next.start.getTime() - now.getTime())}
        </span>
      )}
      <span className="text-[15px] font-bold text-tg-mist">
        {relativeDay(next.start, now)}, {next.time} · {firstName(group.teacher)} ustoz · {group.name}
      </span>
      {topic && <span className="text-[15px] font-bold">Mavzu: {topic}</span>}
    </section>
  )
}

type HomeHomework = NonNullable<MiniHome['latestHomework']>

/**
 * Less than a day left and not handed in: a red card in the important slot with a pulsing dot
 * and the time left, so it can't be missed.
 */
function UrgentHomeworkCard({ homework, deadline, now }: { homework: HomeHomework; deadline: HomeworkDeadline; now: Date }) {
  const hot = urgencyOf(deadline.at, now) === 'hot'
  return (
    <Link
      to={`/student/lessons/${homework.lessonId}`}
      className={`flex flex-col gap-3 rounded-[28px] bg-tg-cherry p-[18px] text-white active:scale-[0.99] ${hot ? 'ring-4 ring-tg-cherry-soft' : ''}`}
    >
      <div className="flex items-center gap-2">
        <span className="relative flex h-3 w-3 shrink-0">
          <span className="absolute inset-0 animate-ping rounded-full bg-white/70" />
          <span className="relative h-3 w-3 rounded-full bg-white" />
        </span>
        <span className="text-sm font-extrabold text-tg-cherry-soft">{hot ? 'Vaqt tugayapti!' : 'Vazifa muddati yaqin'}</span>
      </div>
      <span className="line-clamp-2 font-tg-display text-[22px] font-semibold leading-[1.15]">
        {deadline.task ?? homeworkPreviewText(richTextToPlain(homework.instructions), homework.images)}
      </span>
      <span className="flex items-center gap-2 text-[15px] font-extrabold">
        <ClockIcon size={20} strokeWidth={2.6} />
        <span className="font-tg-display text-xl font-bold tabular-nums">{timeLeft(deadline.at, now)}</span> qoldi
      </span>
      <span className="rounded-2xl bg-white p-3 text-center text-[17px] font-extrabold text-tg-cherry">Hozir bajarish</span>
    </Link>
  )
}

/**
 * Bugungi vazifalar: a short checklist -- the homework and any open tests. Word games and
 * other practice will join this list from the Mashq tab.
 */
function TodayTasks({
  homework,
  deadline,
  quizzes,
  now,
}: {
  homework: HomeHomework | null
  deadline: HomeworkDeadline | null
  quizzes: MiniHome['openQuizzes']
  now: Date
}) {
  const empty = !homework && quizzes.length === 0
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="font-tg-display text-[22px] font-semibold leading-tight">Bugungi vazifalar</h2>
      {empty ? (
        <Link
          to="/student/quizzes"
          className="flex items-center gap-3 rounded-[22px] border-2 border-tg-line bg-white p-3.5 active:scale-[0.99]"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-tg-leaf-soft text-2xl" aria-hidden>
            🎉
          </span>
          <span className="flex min-w-0 grow flex-col">
            <span className="text-base font-extrabold">Hammasi bajarilgan!</span>
            <span className="text-[13px] font-bold text-tg-muted">Mashq qilib, yana ball yigʻ</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-tg-faint" strokeWidth={2.5} />
        </Link>
      ) : (
        <>
          {homework && (
            <TaskRow
              to={`/student/lessons/${homework.lessonId}`}
              icon={<HomeworkTile size={48} />}
              label="Uyga vazifa"
              title={homeworkPreviewText(richTextToPlain(homework.instructions), homework.images)}
              hint={deadline ? deadlineLabel(deadline.at, now) : `${weekdayDate(new Date(homework.date))} darsidan`}
            />
          )}
          {quizzes.map((quiz) => (
            <TaskRow
              key={quiz.id}
              to={`/student/quizzes/${quiz.id}`}
              icon={
                <span className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-tg-blue-soft text-2xl" aria-hidden>
                  🧠
                </span>
              }
              label={quiz.attempt ? 'Testni davom ettiring' : 'Yangi test'}
              title={quiz.title}
              hint={`${quiz.questionCount} ta savol · ${quiz.maxPoints} ball${quiz.deadline ? ` · ${formatDateTime(quiz.deadline)} gacha` : ''}`}
            />
          ))}
        </>
      )}
    </section>
  )
}

function TaskRow({ to, icon, label, title, hint }: { to: string; icon: ReactNode; label: string; title: string; hint: string }) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-[22px] border-2 border-tg-line bg-white p-3.5 active:scale-[0.99]">
      <span className="shrink-0">{icon}</span>
      <span className="flex min-w-0 grow flex-col gap-0.5">
        <span className="text-[13px] font-extrabold text-tg-muted">{label}</span>
        <span className="line-clamp-2 text-base font-extrabold leading-snug">{title}</span>
        <span className="text-[13px] font-bold text-tg-body">{hint}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-tg-faint" strokeWidth={2.5} />
    </Link>
  )
}

/** The month in three faces -- attendance, grades, tests. The whole card opens Kundalik. */
function MonthSummary({ progress }: { progress: MiniHome['monthProgress'] }) {
  const month = MONTHS[new Date().getMonth()]
  const tiles = [
    { label: 'Darsga kelish', percent: progress.attendanceRate },
    { label: 'Baholar', percent: averageOf(Object.values(progress.academicByCategory)) },
    { label: 'Testlar', percent: progress.quizAverage },
  ]
  return (
    <Link to="/student/diary" className="flex flex-col gap-3 rounded-[24px] border-2 border-tg-line bg-white p-4 active:scale-[0.99]">
      <span className="flex items-center justify-between gap-2">
        <span className="font-tg-display text-xl font-semibold leading-tight">{capitalize(month)}da qanday oʻqidim?</span>
        <ChevronRight className="h-5 w-5 shrink-0 text-tg-faint" strokeWidth={2.5} />
      </span>
      <span className="grid grid-cols-3 gap-2">
        {tiles.map(({ label, percent }) => {
          const grade = gradeOf(percent)
          const look = grade ? GRADE[grade] : null
          return (
            <span key={label} className="flex flex-col items-center gap-1 text-center">
              <GradeFace grade={grade} size={44} />
              <span className="text-[15px] font-extrabold leading-tight" style={{ color: look?.dark ?? '#5C6680' }}>
                {look?.word ?? 'Hali yoʻq'}
              </span>
              <span className="text-xs font-bold text-tg-muted">{label}</span>
            </span>
          )
        })}
      </span>
    </Link>
  )
}
