'use client'

import Link from 'next/link'
import { useState } from 'react'
import { supabase } from '@/lib/supabase'

// ─── Types ────────────────────────────────────────────────────────────────────

type TestResult = {
  description: string
  passed: boolean
  expected: unknown
  got: unknown
}

type Session = {
  id: string
  problem_id: string
  ended_at: string | null
  seconds_elapsed: number | null
  hints_used: number
  all_tests_passed: boolean
  discussion_attempted: boolean
  discussion_score: number | null
  discussion_feedback: string | null
  test_results: TestResult[]
  code_submitted: string | null
  date: string
}

type Problem = {
  id: string
  title: string
  difficulty: number
}

type ProblemFlag = {
  problem: Problem
  status: 'never_passed' | 'understanding_gap' | 'many_attempts'
  attempts: number
  lastAttempted: string
  bestScore: number | null
  bestFeedback: string | null
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

function formatTime(s: number | null): string {
  if (s === null) return '--:--'
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const DIFF_LABEL: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }

// ─── Report builder ───────────────────────────────────────────────────────────

async function buildReport(): Promise<string> {
  const [{ data: sessionData }, { data: problemData }] = await Promise.all([
    supabase
      .from('sessions')
      .select(
        'id, problem_id, ended_at, seconds_elapsed, hints_used, all_tests_passed, discussion_attempted, discussion_score, discussion_feedback, test_results, code_submitted, date'
      )
      .order('ended_at', { ascending: false }),
    supabase.from('problems').select('id, title, difficulty'),
  ])

  const sessions: Session[] = (sessionData ?? []) as Session[]
  const problems: Problem[] = (problemData ?? []) as Problem[]
  const problemMap = new Map<string, Problem>(problems.map((p) => [p.id, p]))

  // Group sessions by problem (already ordered desc by ended_at)
  const sessionsByProblem = new Map<string, Session[]>()
  for (const s of sessions) {
    if (!sessionsByProblem.has(s.problem_id)) sessionsByProblem.set(s.problem_id, [])
    sessionsByProblem.get(s.problem_id)!.push(s)
  }

  const total = sessions.length

  // ── SECTION 2: SUMMARY ───────────────────────────────────────────────────────

  const sessionDates = new Set<string>(sessions.map((s) => s.date).filter(Boolean))
  const daysPracticed = sessionDates.size
  const streak = calculateStreak(sessionDates)

  const passedProblemIds = new Set<string>(
    sessions.filter((s) => s.all_tests_passed).map((s) => s.problem_id)
  )
  const completedCount = passedProblemIds.size
  const passRate =
    total > 0 ? Math.round((sessions.filter((s) => s.all_tests_passed).length / total) * 100) : 0
  const avgHints =
    total > 0
      ? (sessions.reduce((sum, s) => sum + (s.hints_used ?? 0), 0) / total).toFixed(1)
      : '0'

  // Hints trend: last 7 days vs prior 7 days
  const nowMs = Date.now()
  const oneWeekAgo = new Date(nowMs - 7 * 24 * 60 * 60 * 1000)
  const twoWeeksAgo = new Date(nowMs - 14 * 24 * 60 * 60 * 1000)
  const lastWeekSessions = sessions.filter(
    (s) => s.ended_at && new Date(s.ended_at) >= oneWeekAgo
  )
  const prevWeekSessions = sessions.filter(
    (s) =>
      s.ended_at &&
      new Date(s.ended_at) >= twoWeeksAgo &&
      new Date(s.ended_at) < oneWeekAgo
  )
  const lastWeekAvg =
    lastWeekSessions.length > 0
      ? lastWeekSessions.reduce((sum, s) => sum + (s.hints_used ?? 0), 0) /
        lastWeekSessions.length
      : null
  const prevWeekAvg =
    prevWeekSessions.length > 0
      ? prevWeekSessions.reduce((sum, s) => sum + (s.hints_used ?? 0), 0) /
        prevWeekSessions.length
      : null
  let hintTrend = 'stable'
  if (lastWeekAvg !== null && prevWeekAvg !== null) {
    if (lastWeekAvg > prevWeekAvg + 0.5) hintTrend = 'up'
    else if (lastWeekAvg < prevWeekAvg - 0.5) hintTrend = 'down'
  }

  const summaryLines = [
    `Current stage: Stage 1 — JavaScript Fundamentals`,
    `Days practiced: ${daysPracticed}`,
    `Current streak: ${streak} days`,
    `Problems mastered: ${completedCount} / ${problems.length}`,
    `Overall pass rate: ${passRate}%`,
    `Average hints per session: ${avgHints} (trending ${hintTrend} vs last week)`,
  ]

  // ── SECTION 3: NEEDS ATTENTION ───────────────────────────────────────────────

  const needsAttention: ProblemFlag[] = []
  const masteredProblems: Problem[] = []

  for (const problem of problems) {
    const problemSessions = sessionsByProblem.get(problem.id) ?? []
    if (problemSessions.length === 0) continue // never attempted

    const passed = problemSessions.some((s) => s.all_tests_passed)
    const attempts = problemSessions.length
    const lastAttempted = problemSessions[0].date

    const discussedSessions = problemSessions.filter(
      (s) => s.discussion_attempted && s.discussion_score !== null
    )
    const bestScore =
      discussedSessions.length > 0
        ? Math.max(...discussedSessions.map((s) => s.discussion_score!))
        : null
    const bestFeedbackSession = discussedSessions.find((s) => s.discussion_score === bestScore)
    const bestFeedback = bestFeedbackSession?.discussion_feedback ?? null

    // Mastered: passed AND discussion score ≥ 70 — excluded from all other sections
    if (passed && bestScore !== null && bestScore >= 70) {
      masteredProblems.push(problem)
      continue
    }

    if (!passed) {
      needsAttention.push({ problem, status: 'never_passed', attempts, lastAttempted, bestScore, bestFeedback })
    } else if (bestScore !== null && bestScore < 70) {
      needsAttention.push({ problem, status: 'understanding_gap', attempts, lastAttempted, bestScore, bestFeedback })
    } else if (attempts > 4) {
      needsAttention.push({ problem, status: 'many_attempts', attempts, lastAttempted, bestScore, bestFeedback })
    }
  }

  const needsAttentionLines: string[] =
    needsAttention.length === 0
      ? ['No gaps detected. Keep going.']
      : needsAttention.flatMap((item) => {
          const diff = DIFF_LABEL[item.problem.difficulty] ?? '?'
          const statusLabel =
            item.status === 'never_passed'
              ? 'Never passed'
              : item.status === 'understanding_gap'
              ? 'Passed but understanding gap'
              : `Took ${item.attempts} attempts to pass`

          const lines: string[] = [
            `  ${item.problem.title} [${diff}]`,
            `  Status: ${statusLabel}`,
          ]
          if (item.bestScore !== null) lines.push(`  Discussion score: ${item.bestScore}/100`)
          if (item.bestFeedback) lines.push(`  Feedback: ${item.bestFeedback}`)
          lines.push(`  Attempts: ${item.attempts}  |  Last attempted: ${item.lastAttempted}`)
          lines.push('')
          return lines
        })

  // ── SECTION 4: RECENT SESSIONS (last 5) ──────────────────────────────────────

  const last5 = sessions.slice(0, 5)

  const recentLines: string[] =
    last5.length === 0
      ? ['No sessions yet.']
      : last5.flatMap((s, i) => {
          const problem = problemMap.get(s.problem_id)
          const title = problem?.title ?? 'Unknown'
          const diff = problem ? (DIFF_LABEL[problem.difficulty] ?? '?') : '?'
          const outcome = s.all_tests_passed ? 'PASSED' : 'FAILED'

          const lines: string[] = [
            `  ${i + 1}. ${s.date} — ${title} [${diff}]`,
            `     Time: ${formatTime(s.seconds_elapsed)}  |  Hints: ${s.hints_used}  |  ${outcome}`,
          ]

          // Failed tests with descriptions
          const testResults = (s.test_results ?? []) as TestResult[]
          const failedTests = testResults.filter((r) => !r.passed)
          if (failedTests.length > 0) {
            lines.push('     Failed tests:')
            for (const t of failedTests) {
              lines.push(`       ✗ ${t.description}`)
              lines.push(
                `         expected ${JSON.stringify(t.expected)} · got ${JSON.stringify(t.got)}`
              )
            }
          }

          // Code submitted
          if (s.code_submitted) {
            lines.push('     Code submitted:')
            lines.push('     ```')
            for (const codeLine of s.code_submitted.split('\n')) {
              lines.push(`     ${codeLine}`)
            }
            lines.push('     ```')
          }

          // Discussion
          if (s.discussion_attempted && s.discussion_score !== null) {
            lines.push(`     Discussion score: ${s.discussion_score}/100`)
            if (s.discussion_feedback) {
              lines.push(`     Discussion feedback: ${s.discussion_feedback}`)
            }
          }

          lines.push('')
          return lines
        })

  // ── SECTION 5: MASTERED ───────────────────────────────────────────────────────

  const masteredLine =
    masteredProblems.length === 0
      ? 'None yet.'
      : masteredProblems.map((p) => `✓ ${p.title}`).join(', ')

  // ── SECTION 6: DISCUSSION HEALTH ─────────────────────────────────────────────

  const discussionAttempted = sessions.filter((s) => s.discussion_attempted).length
  const discussionSkipped = total - discussionAttempted
  const scoredSessions = sessions.filter(
    (s) => s.discussion_attempted && s.discussion_score !== null
  )
  const avgDiscussionScore =
    scoredSessions.length > 0
      ? Math.round(
          scoredSessions.reduce((sum, s) => sum + (s.discussion_score ?? 0), 0) /
            scoredSessions.length
        )
      : null

  const discussionLines: string[] = [
    `Discussions completed: ${discussionAttempted}`,
    `Discussions skipped: ${discussionSkipped}`,
    `Average discussion score: ${avgDiscussionScore !== null ? `${avgDiscussionScore}%` : 'N/A'}`,
    ...(avgDiscussionScore !== null && avgDiscussionScore < 70
      ? [
          '',
          'Discussion scores suggest understanding gaps even on passed problems. Focus on discussion mode.',
        ]
      : []),
  ]

  // ── Timestamp ─────────────────────────────────────────────────────────────────

  const timestamp = new Date().toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Nairobi',
  })

  // ── Assemble ──────────────────────────────────────────────────────────────────

  return [
    "=== JOY'S PRACTICE REPORT ===",
    `Generated: ${timestamp}`,
    '',
    '--- SUMMARY ---',
    ...summaryLines,
    '',
    '--- NEEDS ATTENTION ---',
    ...needsAttentionLines,
    '',
    '--- RECENT SESSIONS ---',
    ...recentLines,
    '--- MASTERED ---',
    masteredLine,
    '',
    '--- DISCUSSION HEALTH ---',
    ...discussionLines,
    '',
    '=== END REPORT ===',
  ].join('\n')
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ReportPage() {
  const [report, setReport] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [copied, setCopied] = useState(false)

  async function handleGenerate() {
    setGenerating(true)
    try {
      const text = await buildReport()
      setReport(text)
    } finally {
      setGenerating(false)
    }
  }

  function handleCopy() {
    if (!report) return
    navigator.clipboard.writeText(report)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const lineCount = report ? report.split('\n').length : 0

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
            Progress Report
          </h1>
          <p
            style={{
              fontFamily: 'var(--font-space-mono), monospace',
              fontSize: '11px',
              color: '#3a3a3a',
              marginTop: '10px',
              lineHeight: 1.6,
            }}
          >
            Generate a report and paste it to Claude for analysis and guidance.
          </p>
        </div>

        {/* ── Generate button (initial state) ── */}
        {!report && (
          <button
            onClick={handleGenerate}
            disabled={generating}
            style={{
              padding: '15px 32px',
              backgroundColor: generating ? '#1a1a1a' : '#e8ff47',
              color: generating ? '#444' : '#0a0a0a',
              border: 'none',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              fontFamily: 'var(--font-space-mono), monospace',
              letterSpacing: '0.06em',
              cursor: generating ? 'default' : 'pointer',
            }}
          >
            {generating ? 'Generating…' : 'Generate Report'}
          </button>
        )}

        {/* ── Report output ── */}
        {report && (
          <div>
            {/* Action bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '12px',
              }}
            >
              <button
                onClick={handleGenerate}
                disabled={generating}
                style={{
                  padding: '8px 16px',
                  backgroundColor: 'transparent',
                  color: generating ? '#333' : '#555',
                  border: '1px solid #222',
                  borderRadius: '6px',
                  fontSize: '10px',
                  fontFamily: 'var(--font-space-mono), monospace',
                  letterSpacing: '0.08em',
                  cursor: generating ? 'default' : 'pointer',
                }}
              >
                {generating ? 'Refreshing…' : '↺ Refresh'}
              </button>

              <button
                onClick={handleCopy}
                style={{
                  padding: '10px 24px',
                  backgroundColor: copied ? '#47ffb2' : '#e8ff47',
                  color: '#0a0a0a',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontWeight: 700,
                  fontFamily: 'var(--font-space-mono), monospace',
                  letterSpacing: '0.06em',
                  cursor: 'pointer',
                  transition: 'background-color 0.15s',
                }}
              >
                {copied ? 'Copied!' : 'Copy Report'}
              </button>
            </div>

            {/* Report textarea */}
            <textarea
              readOnly
              value={report}
              rows={lineCount + 2}
              style={{
                width: '100%',
                backgroundColor: '#0f0f0f',
                border: '1px solid #1c1c1c',
                borderRadius: '8px',
                padding: '20px',
                fontFamily: 'var(--font-space-mono), monospace',
                fontSize: '12px',
                color: '#c0c0c0',
                lineHeight: '1.7',
                resize: 'none',
                boxSizing: 'border-box',
                outline: 'none',
              }}
            />
          </div>
        )}

      </div>
    </main>
  )
}
