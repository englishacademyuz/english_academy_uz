import { useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { MiniApiError, chooseStudent, miniApi, whenAccountUnavailable } from './api'
import { initData, startParam, startScreen, webApp } from './telegram'
import { BookIcon, GameIcon, HomeIcon, TrophyIcon, UserIcon } from './components/art'
import { Loading } from './components/kit'
import { HomePage } from './pages/HomePage'
import { LessonsPage } from './pages/LessonsPage'
import { LessonDetailPage } from './pages/LessonDetailPage'
import { HomeworkPage } from './pages/HomeworkPage'
import { HomeworkSubmitPage } from './pages/HomeworkSubmitPage'
import { DiaryPage } from './pages/DiaryPage'
import { ProfilePage } from './pages/ProfilePage'
import { QuizzesPage } from './pages/QuizzesPage'
import { QuizPage } from './pages/QuizPage'
import { SmartPlayPage } from './pages/SmartPlayPage'
import { DailyPage, MatchPage, ReviewPage } from './pages/PracticePage'
import { GamesPage, SmartGamesPage } from './pages/GamesPage'
import { ChatPage } from './pages/ChatPage'
import { NewsDetailPage, NewsPage } from './pages/NewsPage'
import { AccountPickerPage } from './pages/AccountPickerPage'
import { RatingPage } from './pages/RatingPage'
import { InboxPage } from './pages/InboxPage'
import './student.css'

const NAV = [
  { to: '/student', label: 'Asosiy', icon: HomeIcon, end: true },
  // Darslar holds three screens, switched from its top: lessons, homework, diary.
  { to: '/student/lessons', label: 'Darslar', icon: BookIcon, also: ['/student/homework', '/student/diary'] },
  // Tests, and the Oʻyinlar lobby: SMART and the practice games.
  { to: '/student/quizzes', label: 'Mashq', icon: GameIcon },
  { to: '/student/rating', label: 'Reyting', icon: TrophyIcon },
  { to: '/student/profile', label: 'Men', icon: UserIcon },
]

// Screens reached from another screen (not from the bottom bar) get Telegram's own back button.
const TOP_LEVEL = new Set(NAV.flatMap((n) => [n.to, ...(n.also ?? [])]))

const CREAM = '#FFF8EE'

/**
 * The design is a single bright, warm theme (made for children), so the Mini
 * App stays light even when Telegram is dark -- and paints Telegram's own
 * header and background cream to match.
 */
function useTelegramTheme() {
  useEffect(() => {
    const app = webApp()
    document.documentElement.classList.remove('dark')
    document.body.style.backgroundColor = CREAM
    app?.setHeaderColor?.(CREAM)
    app?.setBackgroundColor?.(CREAM)
    app?.setBottomBarColor?.('#FFFFFF')
    app?.ready()
    app?.expand()
  }, [])
}

/** Opened from a link in a group's Telegram chat: go once to the screen it names (a test, a game, a piece of news). */
let startHandled = false
function StartScreen() {
  const navigate = useNavigate()
  useEffect(() => {
    if (startHandled) return
    startHandled = true
    const to = startScreen(startParam())
    if (to) navigate(to, { replace: true })
  }, [navigate])
  return null
}

function useTelegramBackButton() {
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    const back = webApp()?.BackButton
    if (!back) return
    const onBack = () => navigate(-1)
    if (TOP_LEVEL.has(location.pathname.replace(/\/+$/, ''))) {
      back.hide()
    } else {
      back.show()
      back.onClick(onBack)
    }
    return () => back.offClick(onBack)
  }, [location.pathname, navigate])
}

function FullScreenMessage({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-tg-cream px-8 text-center font-tg-body text-tg-ink">
      <p className="flex h-24 w-24 items-center justify-center rounded-[28px] bg-tg-sun text-5xl" aria-hidden>
        {icon}
      </p>
      <h1 className="mt-5 font-tg-display text-[26px] font-semibold leading-tight">{title}</h1>
      <p className="mt-2 text-[15px] font-bold leading-relaxed text-tg-muted">{text}</p>
      {webApp() && (
        <button
          onClick={() => webApp()?.close()}
          className="mt-6 min-h-12 rounded-[18px] bg-tg-blue px-6 text-base font-extrabold text-white"
        >
          Botga qaytish
        </button>
      )}
    </div>
  )
}

/** The bottom bar -- left off the chat screen (its composer sits there) and the games (full screen). */
function BottomNav() {
  const { pathname } = useLocation()
  if (/^\/student\/(chat|games(\/smart)?|smart\/[^/]+|practice\/[^/]+)\/?$/.test(pathname)) return null
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-tg-line bg-white pb-[max(12px,env(safe-area-inset-bottom))] pt-2">
      <div className="mx-auto grid max-w-lg grid-cols-5 px-1">
        {NAV.map(({ to, label, icon: Icon, end, also }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold ${
                isActive || also?.some((p) => pathname.startsWith(p)) ? 'text-tg-blue' : 'text-tg-muted'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`flex rounded-2xl px-3 py-1.5 ${isActive || also?.some((p) => pathname.startsWith(p)) ? 'bg-tg-blue text-white' : ''}`}
                >
                  <Icon size={24} />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

export function StudentApp() {
  useTelegramTheme()
  useTelegramBackButton()
  const hasInitData = initData() !== ''

  // The "who am I" check: whether this Telegram account is linked, and to whom -- siblings
  // sharing a phone each have an account, and the app asks whose to open before anything renders.
  // (Kept apart from the ['mini', …] data, which is dropped when the account changes.)
  const gate = useQuery({ queryKey: ['mini-accounts'], queryFn: miniApi.accounts, enabled: hasInitData })
  const queryClient = useQueryClient()
  const [chosen, setChosen] = useState<string | null>(null)
  const refetchGate = gate.refetch

  function choose(id: string | null) {
    chooseStudent(id)
    queryClient.removeQueries({ queryKey: ['mini'] })
    setChosen(id)
    // The bot then takes this phone's homework and messages for them too.
    if (id) miniApi.chooseAccount(id).catch(() => {})
  }

  // Untied while the app was open: back to the question.
  useEffect(() => {
    whenAccountUnavailable(() => {
      chooseStudent(null)
      setChosen(null)
      refetchGate()
    })
    return () => whenAccountUnavailable(null)
  }, [refetchGate])

  if (!hasInitData) {
    return (
      <FullScreenMessage
        icon="📱"
        title="Ilovani Telegram orqali oching"
        text="Bu sahifa Umid Edu botining ichida ishlaydi. Botni oching va «Ilova» tugmasini bosing."
      />
    )
  }
  if (gate.error instanceof MiniApiError && gate.error.notLinked) {
    return (
      <FullScreenMessage
        icon="🔑"
        title="Hisobingiz hali ulanmagan"
        text="Botga administrator bergan oʻquvchi kodini yuboring. Kod qabul qilingach, ilova ochiladi."
      />
    )
  }
  if (gate.error instanceof MiniApiError && gate.error.statusCode === 401) {
    return (
      <FullScreenMessage
        icon="⏳"
        title="Sessiya eskirgan"
        text="Ilovani yoping va bot orqali qaytadan oching."
      />
    )
  }
  if (gate.isLoading) return <Loading />
  const accounts = gate.data?.accounts ?? []
  if (accounts.length > 1 && !(chosen && accounts.some((a) => a.id === chosen))) {
    return <AccountPickerPage accounts={accounts} onChoose={choose} />
  }

  return (
    <div className="mx-auto min-h-screen max-w-lg bg-tg-cream pb-28 font-tg-body text-tg-ink">
      <StartScreen />
      <Routes>
        <Route index element={<HomePage />} />
        <Route path="lessons" element={<LessonsPage />} />
        <Route path="lessons/:id" element={<LessonDetailPage />} />
        <Route path="homework" element={<HomeworkPage />} />
        <Route path="homework/:id" element={<HomeworkSubmitPage />} />
        <Route path="diary" element={<DiaryPage />} />
        {/* Older links (bot messages) pointed at the separate progress/attendance screens Kundalik replaced. */}
        <Route path="progress" element={<Navigate to="/student/diary" replace />} />
        <Route path="attendance" element={<Navigate to="/student/diary" replace />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="rating" element={<RatingPage />} />
        <Route path="inbox" element={<InboxPage />} />
        <Route path="quizzes" element={<QuizzesPage />} />
        <Route path="quizzes/:id" element={<QuizPage />} />
        <Route path="games" element={<GamesPage />} />
        <Route path="games/smart" element={<SmartGamesPage />} />
        <Route path="smart/:id" element={<SmartPlayPage />} />
        <Route path="practice/daily" element={<DailyPage />} />
        <Route path="practice/review" element={<ReviewPage />} />
        <Route path="practice/match" element={<MatchPage />} />
        <Route path="chat" element={<ChatPage />} />
        <Route path="news" element={<NewsPage />} />
        <Route path="news/:id" element={<NewsDetailPage />} />
        <Route path="*" element={<Navigate to="/student" replace />} />
      </Routes>

      <BottomNav />
    </div>
  )
}
