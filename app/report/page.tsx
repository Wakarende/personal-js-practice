'use client'

import Link from 'next/link'
import { useState } from 'react'
import { supabase } from '@/lib/supabase'

// ─── Types ────────────────────────────────────────────────────────────────────

type SessionFull = {
  id: string
  problem_id: string
  ended_at: string | null
  seconds_elapsed: number | null
  hints_used: number
  all_tests_passed: boolean
  discussion_attempted: boolean
  discussion_score: number | null
  discussion_feedback: string | null
  date: string
}

type ProblemMeta = {
  id: string
  title: string
  difficulty: number
  tags: string[]
}

type HintLogRow = {
  problem_id: string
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
  const [
    { data: sessionData },
    { data: problemData },
    { data: hintData },
  ] = await Promise.all([
    supabase
      .from('sessions')
      .select(
        'id, problem_id, ended_at, seconds_elapsed, hints_used, all_tests_passed, discussion_attempted, discussion_score, discussion_feedback, date'
      )
      .order('ended_at', { ascending: false }),
    supabase.from('problems').select('id, title, difficulty, tags'),
    supabase.from('hints_log').select('problem_id'),
  ])

  const sessions: SessionFull[] = (sessionData ?? []) as SessionFull[]
  const problems: ProblemMeta[] = (problemData ?? []) as ProblemMeta[]
  const hints: HintLogRow[] = (hintData ?? []) as HintLogRow[]

  const problemMap = new Map<string, ProblemMeta>(problems.map((p) => [p.id, p]))

  // ── Overview ────────────────────────────────────────────────────────────────

  const total = sessions.length
  const passedCount = sessions.filter((s) => s.all_tests_passed).length
  const passRate = total > 0 ? Math.round((passedCount / total) * 100) : 0
  const avgHints =
    total > 0
      ? (sessions.reduce((sum, s) => sum + (s.hints_used ?? 0), 0) / total).toFixed(1)
      : '0'

  const sessionDates = new Set<string>(sessions.map((s) => s.date).filter(Boolean))
  const daysPracticed = sessionDates.size
  const streak = calculateStreak(sessionDates)

  // ── Progression ─────────────────────────────────────────────────────────────

  const passedProblemIds = new Set<string>(
    sessions.filter((s) => s.all_tests_passed).map((s) => s.problem_id)
  )
  const attemptedProblemIds = new Set<string>(sessions.map((s) => s.problem_id))

  const completedCount = problems.filter((p) => passedProblemIds.has(p.id)).length
  const attemptedNotPassed = problems.filter(
    (p) => attemptedProblemIds.has(p.id) && !passedProblemIds.has(p.id)
  ).length
  const notStarted = problems.filter((p) => !attemptedProblemIds.has(p.id)).length

  // ── Hints trend (last 10 sessions) ──────────────────────────────────────────

  const last10 = sessions.slice(0, 10)

  const hintsTrendLines =
    last10.length === 0
      ? ['  No sessions yet.']
      : last10.map((s) => {
          const title = problemMap.get(s.problem_id)?.title ?? 'Unknown'
          const outcome = s.all_tests_passed ? 'PASSED' : 'FAILED'
          return `  ${s.date}  ${title}  hints: ${s.hints_used}  ${outcome}`
        })

  // ── Weak areas ───────────────────────────────────────────────────────────────

  const tagHintCount = new Map<string, number>()
  for (const h of hints) {
    const problem = problemMap.get(h.problem_id)
    if (!problem) continue
    for (const tag of problem.tags ?? []) {
      tagHintCount.set(tag, (tagHintCount.get(tag) ?? 0) + 1)
    }
  }

  const topTags = Array.from(tagHintCount.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)

  const weakAreasLines =
    topTags.length === 0
      ? ['  No hints used yet.']
      : topTags.map(([tag, count]) => `  ${tag}: ${count} hint${count === 1 ? '' : 's'} used`)

  // ── Last 10 sessions ─────────────────────────────────────────────────────────

  const last10Lines =
    last10.length === 0
      ? ['  No sessions yet.']
      : last10.map((s, i) => {
          const problem = problemMap.get(s.problem_id)
          const title = problem?.title ?? 'Unknown'
          const diff = problem ? (DIFF_LABEL[problem.difficulty] ?? '?') : '?'
          const time = formatTime(s.seconds_elapsed)
          const outcome = s.all_tests_passed ? 'PASSED' : 'FAILED'
          return [
            `  ${i + 1}. ${s.date} — ${title}`,
            `     Difficulty: ${diff}  |  Time: ${time}  |  Hints: ${s.hints_used}  |  ${outcome}`,
          ].join('\n')
        })

  // ── Discussion insights ───────────────────────────────────────────────────────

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

  const recentFeedback = scoredSessions.slice(0, 5)

  const discussionInsightLines: string[] = [
    `Discussions completed: ${discussionAttempted}`,
    `Discussions skipped: ${discussionSkipped}`,
    `Average discussion score: ${avgDiscussionScore !== null ? `${avgDiscussionScore}%` : 'N/A'}`,
    '',
    'Recent discussion feedback:',
    ...(recentFeedback.length === 0
      ? ['  No discussion feedback yet.']
      : recentFeedback.flatMap((s) => {
          const title = problemMap.get(s.problem_id)?.title ?? 'Unknown'
          return [
            `  - ${title}`,
            `    Score: ${s.discussion_score}/100`,
            `    ${s.discussion_feedback ?? '(no feedback)'}`,
          ]
        })),
  ]

  // ── Generated timestamp ──────────────────────────────────────────────────────

  const now = new Date().toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Nairobi',
  })

  // ── Assemble ─────────────────────────────────────────────────────────────────

  return [
    "=== JOY'S PRACTICE REPORT ===",
    `Generated: ${now}`,
    '',
    '--- OVERVIEW ---',
    `Total sessions: ${total}`,
    `Days practiced: ${daysPracticed}`,
    `Current streak: ${streak} days`,
    `Overall pass rate: ${passRate}%`,
    `Average hints per session: ${avgHints}`,
    '',
    '--- PROGRESSION ---',
    'Current stage: Stage 1 — JavaScript Fundamentals',
    `Problems completed (passed at least once): ${completedCount} / ${problems.length}`,
    `Problems attempted but not yet passed: ${attemptedNotPassed}`,
    `Problems not started: ${notStarted}`,
    '',
    '--- HINTS TREND (last 10 sessions) ---',
    ...hintsTrendLines,
    '',
    '--- WEAK AREAS ---',
    'Tags where hints were used most:',
    ...weakAreasLines,
    '',
    '--- DISCUSSION INSIGHTS ---',
    ...discussionInsightLines,
    '',
    '--- LAST 10 SESSIONS ---',
    ...last10Lines,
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
