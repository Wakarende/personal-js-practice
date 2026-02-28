import Link from 'next/link'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

// ─── helpers ─────────────────────────────────────────────────

function toDateStr(date: Date): string {
  return date.toISOString().split('T')[0]
}

function calculateStreak(sessionDates: Set<string>): number {
  const today = new Date()
  const todayStr = toDateStr(today)

  const cursor = new Date(today)
  if (!sessionDates.has(todayStr)) {
    cursor.setDate(cursor.getDate() - 1)
    if (!sessionDates.has(toDateStr(cursor))) return 0
  }

  let streak = 0
  while (sessionDates.has(toDateStr(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

function getLast14Days(sessionDates: Set<string>): { date: string; hasSession: boolean }[] {
  const today = new Date()
  return Array.from({ length: 14 }, (_, i) => {
    const d = new Date(today)
    d.setDate(d.getDate() - (13 - i))
    const date = toDateStr(d)
    return { date, hasSession: sessionDates.has(date) }
  })
}

// ─── page ─────────────────────────────────────────────────────

export default async function Home() {
  const { data: sessions } = await supabase
    .from('sessions')
    .select('date, hints_used, all_tests_passed')

  const rows = sessions ?? []
  const total = rows.length
  const passed = rows.filter((s) => s.all_tests_passed).length
  const passRate = total > 0 ? Math.round((passed / total) * 100) : 0
  const avgHints =
    total > 0
      ? Math.round((rows.reduce((sum, s) => sum + (s.hints_used ?? 0), 0) / total) * 10) / 10
      : 0

  const sessionDates = new Set<string>(rows.map((s) => s.date))
  const streak = calculateStreak(sessionDates)
  const last14 = getLast14Days(sessionDates)

  // Nairobi is UTC+3
  const hour = (new Date().getUTCHours() + 3) % 24
  const greeting = hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening'
  const dateLabel = new Date().toLocaleDateString('en-GB', {
    timeZone: 'Africa/Nairobi',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  const stats = [
    { label: 'Sessions', value: String(total) },
    { label: 'Streak', value: String(streak) },
    { label: 'Avg Hints', value: String(avgHints) },
    { label: 'Pass Rate', value: `${passRate}%` },
  ]

  return (
    <main style={{ minHeight: '100vh', backgroundColor: '#0a0a0a' }}>
      <div style={{ maxWidth: '600px', margin: '0 auto', padding: '56px 24px 80px' }}>

        {/* ── Header ── */}
        <div style={{ marginBottom: '48px' }}>
          <p style={{
            fontFamily: 'var(--font-space-mono), monospace',
            fontSize: '11px',
            color: '#3a3a3a',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            marginBottom: '10px',
          }}>
            {dateLabel}
          </p>
          <h1 style={{
            fontFamily: 'var(--font-geist-sans), sans-serif',
            fontSize: '30px',
            fontWeight: 400,
            color: '#f0f0f0',
            letterSpacing: '-0.02em',
          }}>
            {greeting}, Joy.
          </h1>
        </div>

        {/* ── 14-day streak bar ── */}
        <div style={{ marginBottom: '40px' }}>
          <p style={{
            fontFamily: 'var(--font-space-mono), monospace',
            fontSize: '10px',
            color: '#3a3a3a',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            marginBottom: '10px',
          }}>
            Last 14 days
          </p>
          <div style={{ display: 'flex', gap: '4px' }}>
            {last14.map(({ date, hasSession }) => (
              <div
                key={date}
                title={date}
                style={{
                  flex: 1,
                  height: '22px',
                  borderRadius: '3px',
                  backgroundColor: hasSession ? '#e8ff47' : '#141414',
                  border: `1px solid ${hasSession ? '#e8ff47' : '#222'}`,
                }}
              />
            ))}
          </div>
        </div>

        {/* ── Stat cards ── */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '10px',
          marginBottom: '48px',
        }}>
          {stats.map(({ label, value }) => (
            <div
              key={label}
              style={{
                backgroundColor: '#0f0f0f',
                border: '1px solid #1c1c1c',
                borderRadius: '8px',
                padding: '16px 14px',
              }}
            >
              <p style={{
                fontFamily: 'var(--font-space-mono), monospace',
                fontSize: '26px',
                fontWeight: 700,
                color: '#e8ff47',
                marginBottom: '6px',
                lineHeight: 1,
              }}>
                {value}
              </p>
              <p style={{
                fontFamily: 'var(--font-space-mono), monospace',
                fontSize: '10px',
                color: '#3a3a3a',
                textTransform: 'uppercase',
                letterSpacing: '0.12em',
              }}>
                {label}
              </p>
            </div>
          ))}
        </div>

        {/* ── Primary button ── */}
        <Link
          href="/session"
          style={{
            width: '100%',
            backgroundColor: '#e8ff47',
            color: '#0a0a0a',
            border: 'none',
            borderRadius: '8px',
            padding: '17px 24px',
            fontSize: '13px',
            fontWeight: 700,
            fontFamily: 'var(--font-space-mono), monospace',
            letterSpacing: '0.06em',
            cursor: 'pointer',
            marginBottom: '10px',
            display: 'block',
            textAlign: 'center',
            textDecoration: 'none',
          }}
        >
          Start Today&apos;s Session
        </Link>

        {/* ── Secondary buttons ── */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          {([['All Problems', '/problems'], ['History', '/history']] as const).map(([label, href]) => (
            <Link
              key={label}
              href={href}
              style={{
                backgroundColor: 'transparent',
                color: '#444',
                border: '1px solid #1c1c1c',
                borderRadius: '8px',
                padding: '14px 20px',
                fontSize: '11px',
                fontFamily: 'var(--font-space-mono), monospace',
                letterSpacing: '0.08em',
                cursor: 'pointer',
                textAlign: 'center',
                textDecoration: 'none',
                display: 'block',
              }}
            >
              {label}
            </Link>
          ))}
        </div>

        {/* ── Report link ── */}
        <div style={{ textAlign: 'center', marginTop: '28px' }}>
          <Link
            href="/report"
            style={{
              fontFamily: 'var(--font-space-mono), monospace',
              fontSize: '10px',
              color: '#2e2e2e',
              letterSpacing: '0.1em',
              textDecoration: 'none',
            }}
          >
            Generate Progress Report →
          </Link>
        </div>

      </div>
    </main>
  )
}
