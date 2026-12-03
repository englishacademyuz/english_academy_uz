import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { miniApi } from '../api'
import { AnnouncementCard } from '../components/announcement'
import { Empty, ErrorState, LinkRow, Loading, Screen, Section } from '../components/kit'
import { NewChatMessageCard, PaymentCard, markInboxSeen } from '../components/notices'
import { ScheduleChanges } from '../components/schedule'

const BACK = { to: '/student', label: 'Bosh sahifa' }

/** Behind the bell: everything the center and the teacher have to say, in one list. */
export function InboxPage() {
  const home = useQuery({ queryKey: ['mini', 'home'], queryFn: miniApi.home })

  useEffect(() => {
    if (home.data) markInboxSeen(home.data)
  }, [home.data])

  if (home.isLoading) return <Loading />
  if (home.error || !home.data) {
    return (
      <Screen back={BACK} title="Bildirishnomalar">
        <ErrorState error={home.error} onRetry={() => home.refetch()} />
      </Screen>
    )
  }

  const { payment, unreadChat, scheduleChanges, announcements } = home.data
  const nothing = !payment && unreadChat === 0 && scheduleChanges.length === 0 && announcements.length === 0

  return (
    <Screen back={BACK} title="Bildirishnomalar">
      {nothing && <Empty icon={<span className="text-4xl">📭</span>} title="Yangi bildirishnoma yoʻq" hint="Hammasi joyida!" />}

      {unreadChat > 0 && <NewChatMessageCard count={unreadChat} />}
      {payment && <PaymentCard payment={payment} />}

      {scheduleChanges.length > 0 && (
        <Section title="Dars vaqti">
          <ScheduleChanges changes={scheduleChanges} />
        </Section>
      )}

      {announcements.length > 0 && (
        <Section title="Eʼlonlar">
          {announcements.map((a) => (
            <AnnouncementCard key={a.id} announcement={a} />
          ))}
        </Section>
      )}

      <div className="flex flex-col gap-2.5">
        <LinkRow to="/student/news">Barcha eʼlonlar</LinkRow>
        {unreadChat === 0 && <LinkRow to="/student/chat">Oʻqituvchi bilan muloqot</LinkRow>}
      </div>
    </Screen>
  )
}
