'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

// ─── Types ────────────────────────────────────────────────────────────────────

type TestResult = {
  description: string
  passed: boolean
  expected: unknown
  got: unknown
}

type SessionResult = {
  allPassed: boolean
  results: TestResult[]
  secondsElapsed: number
  hintsUsed: number
  firstHintAt: number | null
  problemDifficulty: number
  problemId: string
  problemTitle: string
  sessionId: string
  problemBody: string
  discussionQuestion: string
  codeSubmitted: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(s: number): string {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const DIFF_LABEL: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }

function getNote(allPassed: boolean, hintsUsed: number): string {
  if (allPassed && hintsUsed === 0) {
    return "You solved it without any hints. That's the muscle you're building."
  }
  if (allPassed && hintsUsed > 0) {
    return `Solved it with ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'}. Watch that number go down over time.`
  }
  if (!allPassed && hintsUsed === 0) {
    return "Tests didn't all pass but you didn't ask for help. Read the failures above."
  }
  return `Not all tests passed and you used ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'}. That's today's data point, not a verdict.`
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ResultsPage() {
  const router = useRouter()
  const [data, setData] = useState<SessionResult | null>(null)

  useEffect(() => {
    async function init() {
      const raw = sessionStorage.getItem('sessionResult')
      if (!raw) return
      try {
        setData(JSON.parse(raw) as SessionResult)
      } catch {
        // malformed data — leave as null
      }
    }
    init()
  }, [])

  // ── No data fallback ────────────────────────────────────────────────────────

  if (!data) {
    return (
      <main
        style={{
          minHeight: '100vh',
          backgroundColor: '#0a0a0a',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '16px',
        }}
      >
        <p
          style={{
            fontFamily: 'var(--font-geist-sans), sans-serif',
            fontSize: '16px',
            color: '#555',
          }}
        >
          No session data found.
        </p>
        <Link
          href="/"
          style={{
            fontFamily: 'var(--font-space-mono), monospace',
            fontSize: '11px',
            color: '#444',
            textDecoration: 'none',
            letterSpacing: '0.06em',
          }}
        >
          Back to Home
        </Link>
      </main>
    )
  }

  function handleDiscuss() {
    if (!data) return
    sessionStorage.setItem(
      'discussionData',
      JSON.stringify({
        sessionId: data.sessionId,
        problemId: data.problemId,
        problemTitle: data.problemTitle,
        problemBody: data.problemBody,
        codeSubmitted: data.codeSubmitted,
        testResults: data.results,
        hintsUsed: data.hintsUsed,
        openingQuestion: data.discussionQuestion,
      })
    )
    router.push('/session/discussion')
  }

  const metrics = [
    { label: 'Time', value: formatTime(data.secondsElapsed) },
    { label: 'Hints', value: String(data.hintsUsed) },
    {
      label: 'First Hint',
      value: data.firstHintAt !== null ? formatTime(data.firstHintAt) : '—',
    },
    { label: 'Difficulty', value: DIFF_LABEL[data.problemDifficulty] ?? 'Unknown' },
  ]

  const note = getNote(data.allPassed, data.hintsUsed)

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <main style={{ minHeight: '100vh', backgroundColor: '#0a0a0a' }}>
      <div style={{ maxWidth: '600px', margin: '0 auto', padding: '56px 24px 80px' }}>

        {/* ── Heading ── */}
        <div style={{ marginBottom: '48px' }}>
          <p
            style={{
              fontFamily: 'var(--font-space-mono), monospace',
              fontSize: '10px',
              color: '#3a3a3a',
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              marginBottom: '10px',
            }}
          >
            {data.problemTitle}
          </p>
          <h1
            style={{
              fontFamily: 'var(--font-geist-sans), sans-serif',
              fontSize: '30px',
              fontWeight: 400,
              letterSpacing: '-0.02em',
              color: data.allPassed ? '#47ffb2' : '#f0f0f0',
            }}
          >
            {data.allPassed ? 'Solved. ✓' : 'Session Done.'}
          </h1>
        </div>

        {/* ── Metric cards ── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '10px',
            marginBottom: '40px',
          }}
        >
          {metrics.map(({ label, value }) => (
            <div
              key={label}
              style={{
                backgroundColor: '#0f0f0f',
                border: '1px solid #1c1c1c',
                borderRadius: '8px',
                padding: '16px 14px',
              }}
            >
              <p
                style={{
                  fontFamily: 'var(--font-space-mono), monospace',
                  fontSize: '20px',
                  fontWeight: 700,
                  color: '#e8ff47',
                  marginBottom: '6px',
                  lineHeight: 1,
                }}
              >
                {value}
              </p>
              <p
                style={{
                  fontFamily: 'var(--font-space-mono), monospace',
                  fontSize: '10px',
                  color: '#3a3a3a',
                  textTransform: 'uppercase',
                  letterSpacing: '0.12em',
                }}
              >
                {label}
              </p>
            </div>
          ))}
        </div>

        {/* ── Test breakdown ── */}
        <div style={{ marginBottom: '40px' }}>
          <p
            style={{
              fontFamily: 'var(--font-space-mono), monospace',
              fontSize: '10px',
              color: '#3a3a3a',
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              marginBottom: '12px',
            }}
          >
            Test Results
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {data.results.map((r, i) => (
              <div
                key={i}
                style={{
                  padding: '10px 12px',
                  backgroundColor: r.passed ? '#0a1a0f' : '#1a0a0a',
                  border: `1px solid ${r.passed ? '#1a3020' : '#301a1a'}`,
                  borderRadius: '6px',
                }}
              >
                <p
                  style={{
                    fontFamily: 'var(--font-space-mono), monospace',
                    fontSize: '12px',
                    color: r.passed ? '#47ffb2' : '#ff6b6b',
                    marginBottom: r.passed ? 0 : '4px',
                  }}
                >
                  {r.passed ? '✓' : '✗'} {r.description}
                </p>
                {!r.passed && (
                  <p
                    style={{
                      fontFamily: 'monospace',
                      fontSize: '11px',
                      color: '#555',
                    }}
                  >
                    expected {JSON.stringify(r.expected)} · got {JSON.stringify(r.got)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* ── Performance note ── */}
        <p
          style={{
            fontFamily: 'var(--font-geist-sans), sans-serif',
            fontSize: '14px',
            color: '#444',
            lineHeight: 1.7,
            marginBottom: '48px',
          }}
        >
          {note}
        </p>

        {/* ── Action buttons ── */}
        {data.discussionQuestion && (
          <button
            onClick={handleDiscuss}
            style={{
              width: '100%',
              display: 'block',
              textAlign: 'center',
              backgroundColor: '#7eb8ff',
              color: '#0a0a0a',
              border: 'none',
              borderRadius: '8px',
              padding: '17px 24px',
              fontSize: '13px',
              fontWeight: 700,
              fontFamily: 'var(--font-space-mono), monospace',
              letterSpacing: '0.06em',
              marginBottom: '10px',
              cursor: 'pointer',
            }}
          >
            Discuss This Problem
          </button>
        )}
        <Link
          href="/"
          style={{
            width: '100%',
            display: 'block',
            textAlign: 'center',
            textDecoration: 'none',
            backgroundColor: '#e8ff47',
            color: '#0a0a0a',
            borderRadius: '8px',
            padding: '17px 24px',
            fontSize: '13px',
            fontWeight: 700,
            fontFamily: 'var(--font-space-mono), monospace',
            letterSpacing: '0.06em',
            marginBottom: '10px',
          }}
        >
          Back to Home
        </Link>
        <Link
          href={`/session?problemId=${data.problemId}`}
          style={{
            width: '100%',
            display: 'block',
            textAlign: 'center',
            textDecoration: 'none',
            backgroundColor: 'transparent',
            color: '#444',
            border: '1px solid #1c1c1c',
            borderRadius: '8px',
            padding: '14px 24px',
            fontSize: '11px',
            fontFamily: 'var(--font-space-mono), monospace',
            letterSpacing: '0.08em',
          }}
        >
          Retry This Problem
        </Link>

      </div>
    </main>
  )
}
