'use client'

import dynamic from 'next/dynamic'
import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'

const Editor = dynamic(() => import('@monaco-editor/react'), { ssr: false })

// ─── Types ────────────────────────────────────────────────────────────────────

type Test = {
  description: string
  fn_name: string
  args: unknown[]
  expected: unknown
}

type Problem = {
  id: string
  title: string
  body: string
  difficulty: number
  stage: number
  starter_code: string
  hints: string[]
  tests: Test[]
  discussion_questions: { question: string }[]
  tags: string[]
}

export type TestResult = {
  description: string
  passed: boolean
  expected: unknown
  got: unknown
}

type OutputLine =
  | { kind: 'log'; text: string }
  | { kind: 'warn'; text: string }
  | { kind: 'error'; text: string }

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(s: number): string {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

function execCode(code: string): { logs: string[]; error: string | null } {
  const logs: string[] = []
  const orig = console.log
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(console as any).log = (...args: unknown[]) => {
    logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '))
  }
  try {
    new Function(code)()
    return { logs, error: null }
  } catch (e: unknown) {
    return { logs, error: (e as Error).message }
  } finally {
    console.log = orig
  }
}

function execTests(code: string, tests: Test[]): TestResult[] {
  return tests.map((test) => {
    try {
      const fn = new Function(
        `${code}\nreturn typeof ${test.fn_name} !== 'undefined' ? ${test.fn_name} : undefined`
      )() as ((...args: unknown[]) => unknown) | undefined
      if (typeof fn !== 'function') {
        return {
          description: test.description,
          passed: false,
          expected: test.expected,
          got: `${test.fn_name} is not defined`,
        }
      }
      const got = fn(...(test.args as unknown[]))
      const passed = JSON.stringify(got) === JSON.stringify(test.expected)
      return { description: test.description, passed, expected: test.expected, got }
    } catch (e: unknown) {
      return {
        description: test.description,
        passed: false,
        expected: test.expected,
        got: `Error: ${(e as Error).message}`,
      }
    }
  })
}

const DIFF_COLOR: Record<number, string> = { 1: '#47ffb2', 2: '#e8ff47', 3: '#ff6b6b' }
const DIFF_LABEL: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }

// ─── Loading screen (used as Suspense fallback) ────────────────────────────────

function LoadingScreen() {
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

// ─── Session content (needs useSearchParams → must be inside Suspense) ────────

function SessionContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const problemIdParam = searchParams.get('problemId')

  const [problem, setProblem] = useState<Problem | null>(null)
  const [loading, setLoading] = useState(true)
  const [code, setCode] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [hintsRevealed, setHintsRevealed] = useState(-1) // -1 = none
  const [outputLines, setOutputLines] = useState<OutputLine[]>([])
  const [lastTestResults, setLastTestResults] = useState<TestResult[] | null>(null)
  const [firstHintAt, setFirstHintAt] = useState<number | null>(null)
  const [pendingHints, setPendingHints] = useState<
    { problem_id: string; hint_index: number; requested_at_seconds: number }[]
  >([])
  const [sessionSaved, setSessionSaved] = useState(false)
  const [hasRun, setHasRun] = useState(false)
  const startedAt = useRef<Date>(new Date())
  const initialCodeRef = useRef<string>('')

  // ── Fetch problem ────────────────────────────────────────────────────────

  useEffect(() => {
    async function load() {
      let p: Problem | null = null

      if (problemIdParam) {
        // Retry mode: load a specific problem by ID
        const { data } = await supabase
          .from('problems')
          .select('*')
          .eq('id', problemIdParam)
          .single()
        p = (data ?? null) as Problem | null

        // Pre-load previous session's code if available
        if (p) {
          const { data: prevSession } = await supabase
            .from('sessions')
            .select('code_submitted')
            .eq('problem_id', problemIdParam)
            .order('ended_at', { ascending: false })
            .limit(1)
            .single()
          initialCodeRef.current = prevSession?.code_submitted ?? p.starter_code
        }
      } else {
        // Normal mode: first unsolved problem
        const { data: done } = await supabase
          .from('sessions')
          .select('problem_id')
          .eq('all_tests_passed', true)

        const doneIds = (done ?? []).map((r) => r.problem_id as string)

        let q = supabase
          .from('problems')
          .select('*')
          .order('difficulty', { ascending: true })
          .order('created_at', { ascending: true })
          .limit(1)

        if (doneIds.length > 0) {
          q = q.not('id', 'in', `(${doneIds.join(',')})`)
        }

        const { data } = await q
        p = (data?.[0] ?? null) as Problem | null

        if (p) {
          initialCodeRef.current = p.starter_code
        }
      }

      if (p) {
        setProblem(p)
        setCode(initialCodeRef.current)
        startedAt.current = new Date()
      }
      setLoading(false)
    }
    load()
  }, [problemIdParam])

  // ── Timer ─────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!problem || sessionSaved) return
    const id = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [problem, sessionSaved])

  // ── Handlers ──────────────────────────────────────────────────────────────

  function handleRun() {
    if (!problem) return
    setHasRun(true)
    const { logs, error } = execCode(code)
    const lines: OutputLine[] = logs.map((text) => ({ kind: 'log' as const, text }))
    if (error) lines.push({ kind: 'error', text: error })
    setOutputLines(lines)
    setLastTestResults(execTests(code, problem.tests))
  }

  async function handleSubmit() {
    if (!hasRun) {
      setOutputLines([{ kind: 'warn', text: 'Run your code first before submitting.' }])
      return
    }
    if (!problem || sessionSaved) return
    setSessionSaved(true)

    const results = lastTestResults ?? execTests(code, problem.tests)
    const allPassed = results.every((r) => r.passed)
    const now = new Date()

    const { data: session, error: sessionErr } = await supabase
      .from('sessions')
      .insert({
        problem_id: problem.id,
        started_at: startedAt.current.toISOString(),
        ended_at: now.toISOString(),
        seconds_elapsed: seconds,
        hints_used: hintsRevealed + 1,
        first_hint_at_seconds: firstHintAt,
        all_tests_passed: allPassed,
        test_results: results,
        discussion_attempted: false,
        code_submitted: code,
        date: now.toISOString().split('T')[0],
      })
      .select('id')
      .single()

    if (sessionErr || !session) {
      setSessionSaved(false)
      setOutputLines([
        { kind: 'error', text: `Save failed: ${sessionErr?.message ?? 'unknown'}` },
      ])
      return
    }

    if (pendingHints.length > 0) {
      await supabase
        .from('hints_log')
        .insert(pendingHints.map((h) => ({ ...h, session_id: session.id })))
    }

    // Pass data to results page via sessionStorage then redirect
    sessionStorage.setItem(
      'sessionResult',
      JSON.stringify({
        allPassed,
        results,
        secondsElapsed: seconds,
        hintsUsed: hintsRevealed + 1,
        firstHintAt,
        problemDifficulty: problem.difficulty,
        problemId: problem.id,
        problemTitle: problem.title,
        sessionId: session.id,
        problemBody: problem.body,
        discussionQuestion: problem.discussion_questions[0]?.question ?? '',
        codeSubmitted: code,
      })
    )
    router.push('/session/results')
  }

  function handleHint() {
    if (!problem || sessionSaved) return
    const next = hintsRevealed + 1
    if (next >= problem.hints.length) return
    if (firstHintAt === null) setFirstHintAt(seconds)
    setHintsRevealed(next)
    setPendingHints((prev) => [
      ...prev,
      { problem_id: problem.id, hint_index: next, requested_at_seconds: seconds },
    ])
  }

  // ── Loading / empty states ─────────────────────────────────────────────────

  if (loading) return <LoadingScreen />

  if (!problem) {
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
            fontFamily: 'var(--font-geist-sans), sans-serif',
            fontSize: '18px',
            color: '#f0f0f0',
          }}
        >
          All problems solved!
        </p>
      </main>
    )
  }

  const hintsUsed = hintsRevealed + 1
  const hintsRemaining = problem.hints.length - hintsUsed
  const diffColor = DIFF_COLOR[problem.difficulty] ?? '#888'
  const diffLabel = DIFF_LABEL[problem.difficulty] ?? 'Unknown'

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      style={{
        display: 'flex',
        height: '100vh',
        overflow: 'hidden',
        backgroundColor: '#0a0a0a',
        fontFamily: 'var(--font-space-mono), monospace',
      }}
    >
      {/* ── LEFT PANEL ── */}
      <div
        style={{
          width: '400px',
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          borderRight: '1px solid #1c1c1c',
          overflow: 'hidden',
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: '1px solid #1c1c1c',
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontSize: '10px',
              color: '#47ffb2',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
            }}
          >
            ● Problem Mode
          </span>
          <span
            style={{
              fontSize: '13px',
              color: '#f0f0f0',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatTime(seconds)}
          </span>
        </div>

        {/* Scrollable problem content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 16px' }}>
          {/* Meta row */}
          <div
            style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}
          >
            <span style={{ fontSize: '10px', color: '#3a3a3a', letterSpacing: '0.1em' }}>
              STAGE {problem.stage}
            </span>
            <span
              style={{
                fontSize: '10px',
                color: diffColor,
                border: `1px solid ${diffColor}`,
                borderRadius: '3px',
                padding: '2px 6px',
                letterSpacing: '0.08em',
              }}
            >
              {diffLabel}
            </span>
          </div>

          {/* Title */}
          <h1
            style={{
              fontFamily: 'var(--font-geist-sans), sans-serif',
              fontSize: '18px',
              fontWeight: 400,
              color: '#f0f0f0',
              marginBottom: '16px',
              lineHeight: 1.4,
              letterSpacing: '-0.01em',
            }}
          >
            {problem.title}
          </h1>

          {/* Body */}
          <p style={{ fontSize: '13px', color: '#888', lineHeight: 1.8, whiteSpace: 'pre-wrap' }}>
            {problem.body}
          </p>

          {/* Revealed hints */}
          {hintsRevealed >= 0 && (
            <div
              style={{ marginTop: '24px', display: 'flex', flexDirection: 'column', gap: '8px' }}
            >
              {problem.hints.slice(0, hintsRevealed + 1).map((hint, i) => (
                <div
                  key={i}
                  style={{
                    padding: '10px 12px',
                    backgroundColor: '#0d0d0d',
                    border: '1px solid #1e1e1e',
                    borderRadius: '6px',
                  }}
                >
                  <p
                    style={{
                      fontSize: '10px',
                      color: '#2a2a2a',
                      letterSpacing: '0.1em',
                      marginBottom: '4px',
                    }}
                  >
                    HINT {i + 1}
                  </p>
                  <p style={{ fontSize: '12px', color: '#777', lineHeight: 1.6 }}>{hint}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bottom bar: hint button */}
        <div style={{ padding: '12px 16px', borderTop: '1px solid #1c1c1c', flexShrink: 0 }}>
          <p
            style={{
              fontSize: '10px',
              color: '#3a3a3a',
              letterSpacing: '0.1em',
              marginBottom: '8px',
            }}
          >
            HINTS USED:{' '}
            <span style={{ color: hintsUsed > 0 ? '#e8ff47' : '#3a3a3a' }}>{hintsUsed}</span>
          </p>
          <button
            onClick={handleHint}
            disabled={hintsRemaining === 0 || sessionSaved}
            style={{
              width: '100%',
              padding: '10px 14px',
              backgroundColor: 'transparent',
              border: '1px solid #1c1c1c',
              borderRadius: '6px',
              color: hintsRemaining === 0 || sessionSaved ? '#2a2a2a' : '#555',
              fontSize: '11px',
              letterSpacing: '0.06em',
              cursor: hintsRemaining === 0 || sessionSaved ? 'default' : 'pointer',
              fontFamily: 'var(--font-space-mono), monospace',
            }}
          >
            {hintsRemaining === 0 ? 'No more hints' : "I'm stuck — show a hint"}
          </button>
        </div>
      </div>

      {/* ── RIGHT PANEL ── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Top bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: '1px solid #1c1c1c',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: '11px', color: '#2a2a2a', letterSpacing: '0.06em' }}>
            solution.js
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={handleRun}
              style={{
                padding: '7px 18px',
                backgroundColor: '#47ffb2',
                color: '#0a0a0a',
                border: 'none',
                borderRadius: '5px',
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.06em',
                cursor: 'pointer',
                fontFamily: 'var(--font-space-mono), monospace',
              }}
            >
              Run
            </button>
            <button
              onClick={handleSubmit}
              disabled={sessionSaved}
              style={{
                padding: '7px 18px',
                backgroundColor: sessionSaved ? '#1a1a1a' : '#e8ff47',
                color: sessionSaved ? '#333' : '#0a0a0a',
                border: 'none',
                borderRadius: '5px',
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.06em',
                cursor: sessionSaved ? 'default' : 'pointer',
                fontFamily: 'var(--font-space-mono), monospace',
              }}
            >
              Submit
            </button>
          </div>
        </div>

        {/* Monaco Editor */}
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <Editor
            height="100%"
            defaultLanguage="javascript"
            defaultValue={initialCodeRef.current}
            onChange={(val) => setCode(val ?? '')}
            theme="vs-dark"
            options={{
              fontSize: 13,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              lineNumbers: 'on',
              wordWrap: 'on',
              tabSize: 2,
              fontFamily: '"Fira Code", "Cascadia Code", monospace',
              renderLineHighlight: 'none',
              overviewRulerLanes: 0,
            }}
          />
        </div>

        {/* Output panel */}
        <div
          style={{
            height: '260px',
            flexShrink: 0,
            borderTop: '1px solid #1c1c1c',
            backgroundColor: '#111',
            overflowY: 'auto',
            padding: '12px 16px',
          }}
        >
          {!hasRun ? (
            <p style={{ fontSize: '11px', color: '#2a2a2a', letterSpacing: '0.04em' }}>
              Run your code to see output here.
            </p>
          ) : (
            <>
              {/* CONSOLE section */}
              <p
                style={{
                  fontSize: '9px',
                  color: '#333',
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  marginBottom: '8px',
                }}
              >
                Console
              </p>
              {outputLines.length === 0 ? (
                <p
                  style={{
                    fontSize: '11px',
                    color: '#2a2a2a',
                    fontFamily: 'monospace',
                    marginBottom: '16px',
                  }}
                >
                  (no output)
                </p>
              ) : (
                <div style={{ marginBottom: '16px' }}>
                  {outputLines.map((line, i) => {
                    if (line.kind === 'log') {
                      return (
                        <p
                          key={i}
                          style={{
                            fontSize: '12px',
                            color: '#888',
                            marginBottom: '2px',
                            fontFamily: 'monospace',
                          }}
                        >
                          {line.text}
                        </p>
                      )
                    }
                    if (line.kind === 'warn') {
                      return (
                        <p
                          key={i}
                          style={{
                            fontSize: '12px',
                            color: '#e8ff47',
                            marginBottom: '2px',
                            fontFamily: 'monospace',
                          }}
                        >
                          {line.text}
                        </p>
                      )
                    }
                    if (line.kind === 'error') {
                      return (
                        <p
                          key={i}
                          style={{
                            fontSize: '12px',
                            color: '#ff6b6b',
                            marginBottom: '2px',
                            fontFamily: 'monospace',
                          }}
                        >
                          Error: {line.text}
                        </p>
                      )
                    }
                    return null
                  })}
                </div>
              )}

              {/* TESTS section */}
              <p
                style={{
                  fontSize: '9px',
                  color: '#333',
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  marginBottom: '8px',
                }}
              >
                Tests
              </p>
              {lastTestResults === null ? (
                <p style={{ fontSize: '11px', color: '#2a2a2a', fontFamily: 'monospace' }}>
                  (no tests run)
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {lastTestResults.map((r, i) => (
                    <div
                      key={i}
                      style={{
                        padding: '8px 10px',
                        backgroundColor: r.passed ? '#0a1a0f' : '#1a0a0a',
                        border: `1px solid ${r.passed ? '#1a3020' : '#301a1a'}`,
                        borderRadius: '4px',
                      }}
                    >
                      <p
                        style={{
                          fontSize: '11px',
                          color: r.passed ? '#47ffb2' : '#ff6b6b',
                          marginBottom: r.passed ? 0 : '3px',
                        }}
                      >
                        {r.passed ? '✓' : '✗'} {r.description}
                      </p>
                      {!r.passed && (
                        <p style={{ fontSize: '11px', color: '#555', fontFamily: 'monospace' }}>
                          expected {JSON.stringify(r.expected)} · got {JSON.stringify(r.got)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Page export (Suspense wrapper required for useSearchParams) ───────────────

export default function SessionPage() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <SessionContent />
    </Suspense>
  )
}
