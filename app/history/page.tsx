'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

const Editor = dynamic(() => import('@monaco-editor/react'), { ssr: false })

// ─── Types ────────────────────────────────────────────────────────────────────

type TestResult = {
  description: string
  passed: boolean
  expected: unknown
  got: unknown
}

type SessionRow = {
  id: string
  problem_id: string
  started_at: string | null
  ended_at: string | null
  seconds_elapsed: number | null
  hints_used: number
  all_tests_passed: boolean
  test_results: TestResult[]
  code_submitted: string | null
  date: string
}

type ProblemMeta = {
  id: string
  title: string
  difficulty: number
  body: string
  discussion_questions: { question: string }[]
}

type ProblemGroup = {
  problem: ProblemMeta
  attempts: SessionRow[]
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(s: number): string {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

function toDateStr(d: Date): string {
  return d.toISOString().split('T')[0]
}

function calculateStreak(dates: Set<string>): number {
  const today = new Date()
  const todayStr = toDateStr(today)
  const cursor = new Date(today)
  if (!dates.has(todayStr)) {
    cursor.setDate(cursor.getDate() - 1)
    if (!dates.has(toDateStr(cursor))) return 0
  }
  let streak = 0
  while (dates.has(toDateStr(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Nairobi',
  })
}

const DIFF_LABEL: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }
const DIFF_COLOR: Record<number, string> = { 1: '#47ffb2', 2: '#e8ff47', 3: '#ff6b6b' }

// ─── Component ────────────────────────────────────────────────────────────────

export default function HistoryPage() {
  const router = useRouter()
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [problemMap, setProblemMap] = useState<Map<string, ProblemMeta>>(new Map())
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [visibleCode, setVisibleCode] = useState<Set<string>>(new Set())
  const [copied, setCopied] = useState<string | null>(null)

  // ── Data fetch ─────────────────────────────────────────────────────────────

  useEffect(() => {
    async function load() {
      const [{ data: sessionData }, { data: problemData }] = await Promise.all([
        supabase.from('sessions').select('*').order('ended_at', { ascending: false }),
        supabase.from('problems').select('id, title, difficulty, body, discussion_questions'),
      ])

      const map = new Map<string, ProblemMeta>()
      for (const p of problemData ?? []) {
        map.set(p.id, p as ProblemMeta)
      }

      setSessions((sessionData ?? []) as SessionRow[])
      setProblemMap(map)
      setLoading(false)
    }
    load()
  }, [])

  // ── Derived data ───────────────────────────────────────────────────────────

  // Group sessions by problem — insertion order gives newest-first grouping
  // since sessions are fetched newest-first
  const groups: ProblemGroup[] = (() => {
    const byProblem = new Map<string, SessionRow[]>()
    for (const s of sessions) {
      const existing = byProblem.get(s.problem_id) ?? []
      byProblem.set(s.problem_id, [...existing, s])
    }
    return Array.from(byProblem.entries()).map(([problemId, attempts]) => ({
      problem: problemMap.get(problemId) ?? { id: problemId, title: 'Unknown Problem', difficulty: 1, body: '', discussion_questions: [] },
      attempts,
    }))
  })()

  const total = sessions.length
  const passedCount = sessions.filter((s) => s.all_tests_passed).length
  const passRate = total > 0 ? Math.round((passedCount / total) * 100) : 0
  const avgHints =
    total > 0
      ? Math.round(
          (sessions.reduce((sum, s) => sum + (s.hints_used ?? 0), 0) / total) * 10
        ) / 10
      : 0
  const sessionDates = new Set(sessions.map((s) => s.date))
  const streak = calculateStreak(sessionDates)

  // ── Handlers ───────────────────────────────────────────────────────────────

  function toggleExpand(problemId: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(problemId)) next.delete(problemId)
      else next.add(problemId)
      return next
    })
  }

  function toggleCode(sessionId: string) {
    setVisibleCode((prev) => {
      const next = new Set(prev)
      if (next.has(sessionId)) next.delete(sessionId)
      else next.add(sessionId)
      return next
    })
  }

  async function copyCode(sessionId: string, code: string) {
    await navigator.clipboard.writeText(code)
    setCopied(sessionId)
    setTimeout(() => setCopied((c) => (c === sessionId ? null : c)), 2000)
  }

  function handleDiscuss(attempt: SessionRow, problem: ProblemMeta) {
    sessionStorage.setItem(
      'discussionData',
      JSON.stringify({
        sessionId: attempt.id,
        problemId: problem.id,
        problemTitle: problem.title,
        problemBody: problem.body,
        codeSubmitted: attempt.code_submitted ?? '',
        testResults: attempt.test_results ?? [],
        hintsUsed: attempt.hints_used ?? 0,
        openingQuestion: problem.discussion_questions[0]?.question ?? '',
      })
    )
    router.push('/session/discussion')
  }

  // ── Loading ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <main
        style={{
          minHeight: '100vh',
          backgroundColor: '#0a0a0a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <p
          style={{
            fontFamily: 'var(--font-space-mono), monospace',
            fontSize: '13px',
            color: '#3a3a3a',
          }}
        >
          Loading…
        </p>
      </main>
    )
  }

  // ── Empty state ─────────────────────────────────────────────────────────────

  if (total === 0) {
    return (
      <main
        style={{
          minHeight: '100vh',
          backgroundColor: '#0a0a0a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <p
            style={{
              fontFamily: 'var(--font-geist-sans), sans-serif',
              fontSize: '15px',
              color: '#555',
              marginBottom: '20px',
              lineHeight: 1.6,
            }}
          >
            No sessions yet.
            <br />
            Complete your first session to see your history here.
          </p>
          <Link
            href="/session"
            style={{
              fontFamily: 'var(--font-space-mono), monospace',
              fontSize: '11px',
              color: '#e8ff47',
              textDecoration: 'none',
              letterSpacing: '0.06em',
            }}
          >
            Start a session →
          </Link>
        </div>
      </main>
    )
  }

  const stats = [
    { label: 'Sessions', value: String(total) },
    { label: 'Streak', value: String(streak) },
    { label: 'Avg Hints', value: String(avgHints) },
    { label: 'Pass Rate', value: `${passRate}%` },
  ]

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <main style={{ minHeight: '100vh', backgroundColor: '#0a0a0a' }}>
      <div style={{ maxWidth: '720px', margin: '0 auto', padding: '56px 24px 80px' }}>

        {/* ── Page header ── */}
        <div style={{ marginBottom: '40px' }}>
          <Link
            href="/"
            style={{
              fontFamily: 'var(--font-space-mono), monospace',
              fontSize: '10px',
              color: '#3a3a3a',
              letterSpacing: '0.12em',
              textDecoration: 'none',
              textTransform: 'uppercase',
              display: 'block',
              marginBottom: '12px',
            }}
          >
            ← Home
          </Link>
          <h1
            style={{
              fontFamily: 'var(--font-geist-sans), sans-serif',
              fontSize: '28px',
              fontWeight: 400,
              color: '#f0f0f0',
              letterSpacing: '-0.02em',
            }}
          >
            History
          </h1>
        </div>

        {/* ── Stats ── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '10px',
            marginBottom: '40px',
          }}
        >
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
              <p
                style={{
                  fontFamily: 'var(--font-space-mono), monospace',
                  fontSize: '26px',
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

        {/* ── Problem cards ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {groups.map(({ problem, attempts }) => {
            const isExpanded = expanded.has(problem.id)
            const bestPassed = attempts.some((a) => a.all_tests_passed)
            const mostRecent = attempts[0]?.ended_at ?? null
            const diffColor = DIFF_COLOR[problem.difficulty] ?? '#888'
            const diffLabel = DIFF_LABEL[problem.difficulty] ?? 'Unknown'

            return (
              <div
                key={problem.id}
                style={{
                  backgroundColor: '#0f0f0f',
                  border: '1px solid #1c1c1c',
                  borderRadius: '8px',
                  overflow: 'hidden',
                }}
              >
                {/* ── Card header ── */}
                <button
                  onClick={() => toggleExpand(problem.id)}
                  style={{
                    width: '100%',
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    backgroundColor: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontFamily: 'var(--font-space-mono), monospace',
                  }}
                >
                  {/* Chevron */}
                  <span
                    style={{
                      fontSize: '9px',
                      color: '#333',
                      flexShrink: 0,
                      display: 'inline-block',
                      transform: isExpanded ? 'rotate(90deg)' : 'none',
                      transition: 'transform 0.15s',
                    }}
                  >
                    ▶
                  </span>

                  {/* Title */}
                  <span
                    style={{
                      fontFamily: 'var(--font-geist-sans), sans-serif',
                      fontSize: '14px',
                      color: '#e0e0e0',
                      flex: 1,
                    }}
                  >
                    {problem.title}
                  </span>

                  {/* Difficulty */}
                  <span
                    style={{
                      fontSize: '10px',
                      color: diffColor,
                      border: `1px solid ${diffColor}`,
                      borderRadius: '3px',
                      padding: '2px 6px',
                      letterSpacing: '0.06em',
                      flexShrink: 0,
                    }}
                  >
                    {diffLabel}
                  </span>

                  {/* Attempts count */}
                  <span style={{ fontSize: '10px', color: '#3a3a3a', flexShrink: 0 }}>
                    {attempts.length} attempt{attempts.length !== 1 ? 's' : ''}
                  </span>

                  {/* Best result */}
                  <span
                    style={{
                      fontSize: '10px',
                      color: bestPassed ? '#47ffb2' : '#555',
                      flexShrink: 0,
                      letterSpacing: '0.04em',
                    }}
                  >
                    {bestPassed ? '✓ Passed' : '✗ Failed'}
                  </span>

                  {/* Most recent date */}
                  <span style={{ fontSize: '10px', color: '#2a2a2a', flexShrink: 0 }}>
                    {mostRecent ? formatDateTime(mostRecent) : '—'}
                  </span>
                </button>

                {/* ── Expanded content ── */}
                {isExpanded && (
                  <div style={{ borderTop: '1px solid #181818' }}>
                    {attempts.map((attempt, index) => {
                      const attemptNum = attempts.length - index
                      const showCode = visibleCode.has(attempt.id)
                      const isCopied = copied === attempt.id
                      const testResults: TestResult[] = attempt.test_results ?? []
                      const isLast = index === attempts.length - 1

                      return (
                        <div
                          key={attempt.id}
                          style={{
                            padding: '16px',
                            borderBottom: isLast ? 'none' : '1px solid #141414',
                          }}
                        >
                          {/* ── Attempt header row ── */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              marginBottom: '12px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <span
                              style={{
                                fontFamily: 'var(--font-space-mono), monospace',
                                fontSize: '10px',
                                color: '#3a3a3a',
                                letterSpacing: '0.1em',
                                textTransform: 'uppercase',
                              }}
                            >
                              Attempt {attemptNum}
                            </span>
                            <span
                              style={{
                                fontFamily: 'var(--font-space-mono), monospace',
                                fontSize: '10px',
                                color: '#2a2a2a',
                              }}
                            >
                              ·
                            </span>
                            <span
                              style={{
                                fontFamily: 'var(--font-space-mono), monospace',
                                fontSize: '11px',
                                color: '#555',
                              }}
                            >
                              {attempt.ended_at ? formatDateTime(attempt.ended_at) : attempt.date}
                            </span>
                            <span
                              style={{
                                fontFamily: 'var(--font-space-mono), monospace',
                                fontSize: '10px',
                                color: '#2a2a2a',
                              }}
                            >
                              ·
                            </span>
                            <span
                              style={{
                                fontFamily: 'var(--font-space-mono), monospace',
                                fontSize: '11px',
                                color: '#555',
                              }}
                            >
                              {attempt.seconds_elapsed != null
                                ? formatTime(attempt.seconds_elapsed)
                                : '—'}
                            </span>
                            <span
                              style={{
                                fontFamily: 'var(--font-space-mono), monospace',
                                fontSize: '10px',
                                color: attempt.hints_used === 0 ? '#47ffb2' : '#ff6b6b',
                                marginLeft: '2px',
                              }}
                            >
                              {attempt.hints_used} hint{attempt.hints_used !== 1 ? 's' : ''}
                            </span>
                            <span
                              style={{
                                fontFamily: 'var(--font-space-mono), monospace',
                                fontSize: '10px',
                                color: attempt.all_tests_passed ? '#47ffb2' : '#ff6b6b',
                                letterSpacing: '0.04em',
                                marginLeft: '2px',
                              }}
                            >
                              {attempt.all_tests_passed ? '✓ Passed' : '✗ Failed'}
                            </span>
                          </div>

                          {/* ── Test breakdown ── */}
                          {testResults.length > 0 && (
                            <div
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '4px',
                                marginBottom: '12px',
                              }}
                            >
                              {testResults.map((r, j) => (
                                <div
                                  key={j}
                                  style={{
                                    padding: '6px 10px',
                                    backgroundColor: r.passed ? '#0a1a0f' : '#1a0a0a',
                                    border: `1px solid ${r.passed ? '#1a3020' : '#301a1a'}`,
                                    borderRadius: '4px',
                                  }}
                                >
                                  <p
                                    style={{
                                      fontFamily: 'var(--font-space-mono), monospace',
                                      fontSize: '11px',
                                      color: r.passed ? '#47ffb2' : '#ff6b6b',
                                      marginBottom: r.passed ? 0 : '2px',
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
                                      expected {JSON.stringify(r.expected)} · got{' '}
                                      {JSON.stringify(r.got)}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {/* ── Action row ── */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <button
                              onClick={() => toggleCode(attempt.id)}
                              style={{
                                padding: '5px 10px',
                                backgroundColor: 'transparent',
                                border: '1px solid #222',
                                borderRadius: '4px',
                                color: showCode ? '#e0e0e0' : '#444',
                                fontSize: '10px',
                                letterSpacing: '0.06em',
                                cursor: 'pointer',
                                fontFamily: 'var(--font-space-mono), monospace',
                              }}
                            >
                              {showCode ? 'Hide Code' : 'View Code'}
                            </button>

                            {attempt.code_submitted && (
                              <button
                                onClick={() => copyCode(attempt.id, attempt.code_submitted!)}
                                style={{
                                  padding: '5px 10px',
                                  backgroundColor: 'transparent',
                                  border: '1px solid #222',
                                  borderRadius: '4px',
                                  color: isCopied ? '#47ffb2' : '#444',
                                  fontSize: '10px',
                                  letterSpacing: '0.06em',
                                  cursor: 'pointer',
                                  fontFamily: 'var(--font-space-mono), monospace',
                                }}
                              >
                                {isCopied ? 'Copied!' : 'Copy Code'}
                              </button>
                            )}

                            <div style={{ flex: 1 }} />

                            {problem.discussion_questions.length > 0 && attempt.code_submitted && (
                              <button
                                onClick={() => handleDiscuss(attempt, problem)}
                                style={{
                                  padding: '5px 10px',
                                  backgroundColor: 'transparent',
                                  border: '1px solid #2a3a4a',
                                  borderRadius: '4px',
                                  color: '#7eb8ff',
                                  fontSize: '10px',
                                  letterSpacing: '0.06em',
                                  cursor: 'pointer',
                                  fontFamily: 'var(--font-space-mono), monospace',
                                }}
                              >
                                Discuss
                              </button>
                            )}
                            <Link
                              href={`/session?problemId=${problem.id}`}
                              style={{
                                padding: '5px 10px',
                                backgroundColor: 'transparent',
                                border: '1px solid #1c1c1c',
                                borderRadius: '4px',
                                color: '#444',
                                fontSize: '10px',
                                letterSpacing: '0.06em',
                                textDecoration: 'none',
                                fontFamily: 'var(--font-space-mono), monospace',
                              }}
                            >
                              Retry →
                            </Link>
                          </div>

                          {/* ── Code viewer (Monaco, read-only) ── */}
                          {showCode && attempt.code_submitted && (
                            <div
                              style={{
                                marginTop: '10px',
                                borderRadius: '6px',
                                overflow: 'hidden',
                                border: '1px solid #1a1a1a',
                              }}
                            >
                              <Editor
                                height="200px"
                                defaultLanguage="javascript"
                                value={attempt.code_submitted}
                                theme="vs-dark"
                                options={{
                                  readOnly: true,
                                  fontSize: 12,
                                  minimap: { enabled: false },
                                  scrollBeyondLastLine: false,
                                  wordWrap: 'on',
                                  lineNumbers: 'off',
                                  folding: false,
                                  renderLineHighlight: 'none',
                                  overviewRulerLanes: 0,
                                  domReadOnly: true,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </main>
  )
}
