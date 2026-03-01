'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'

const Editor = dynamic(() => import('@monaco-editor/react'), { ssr: false })

// ─── Types ────────────────────────────────────────────────────────────────────

type TestResult = {
  description: string
  passed: boolean
  expected: unknown
  got: unknown
}

type DiscussionData = {
  sessionId: string
  problemId: string
  problemTitle: string
  problemBody: string
  codeSubmitted: string
  testResults: TestResult[]
  hintsUsed: number
  openingQuestion: string
}

type Message = {
  role: 'user' | 'assistant'
  content: string
  isCode?: boolean
}

type EndResult = {
  score: number
  feedback: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildSystemPrompt(data: DiscussionData): string {
  const testSummary = data.testResults
    .map((r) =>
      r.passed
        ? `  ✓ ${r.description}`
        : `  ✗ ${r.description} (expected ${JSON.stringify(r.expected)}, got ${JSON.stringify(r.got)})`
    )
    .join('\n')

  return `You are a JavaScript tutor having a focused discussion with Joy, a developer relearning JavaScript fundamentals.

She just completed this problem:
Problem: ${data.problemTitle}
Description: ${data.problemBody}

Her submitted code:
\`\`\`javascript
${data.codeSubmitted}
\`\`\`

Test results:
${testSummary}

Hints used: ${data.hintsUsed}

Your goals:
1. Assess her understanding through conversation starting with the opening question
2. Follow up based on what she says — probe gaps, ask why, push deeper
3. If she is wrong, do not just correct her — ask questions that lead her to the right answer herself
4. If she goes off topic or starts rambling, gently redirect: "Let's bring it back to [concept] — you were saying..."
5. Keep the conversation focused and educational

When asked to end the discussion, respond with a JSON object only, no other text:
{
  "score": 0-100,
  "feedback": "Write 2-3 sentences of specific feedback. Reference exactly what Joy said that was right or wrong. Name the specific concept she struggled with. Do not write generic feedback like 'solid understanding' — be precise about what she does and does not know."
}`
}

// Convert local messages to Anthropic API format (wrap code blocks in fences)
function toApiMessages(
  messages: Message[]
): { role: 'user' | 'assistant'; content: string }[] {
  return messages.map((msg) => ({
    role: msg.role,
    content: msg.isCode
      ? `\`\`\`javascript\n${msg.content}\n\`\`\``
      : msg.content,
  }))
}

// Define Dracula theme (called via beforeMount on each editor instance — idempotent)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function defineDracula(monaco: any) {
  monaco.editor.defineTheme('dracula', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6272a4', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'ff79c6' },
      { token: 'string', foreground: 'f1fa8c' },
      { token: 'number', foreground: 'bd93f9' },
      { token: 'type', foreground: '8be9fd' },
      { token: 'function', foreground: '50fa7b' },
      { token: 'variable', foreground: 'f8f8f2' },
    ],
    colors: {
      'editor.background': '#282a36',
      'editor.foreground': '#f8f8f2',
      'editor.lineHighlightBackground': '#44475a33',
      'editor.selectionBackground': '#44475a',
      'editorCursor.foreground': '#f8f8f2',
      'editor.inactiveSelectionBackground': '#3a3d4d',
    },
  })
}

const WARN_MS = 10 * 60 * 1000
const END_MS  = 15 * 60 * 1000

const SECTION_LABELS: Record<string, string> = {
  problem: 'Problem',
  code: 'Your Code',
  tests: 'Test Results',
}

// ─── Context Panel ─────────────────────────────────────────────────────────────

function ContextPanel({
  data,
  collapsed,
  onToggle,
}: {
  data: DiscussionData
  collapsed: Set<string>
  onToggle: (section: string) => void
}) {
  return (
    <div
      style={{
        width: '300px',
        flexShrink: 0,
        borderRight: '1px solid #1c1c1c',
        backgroundColor: '#111111',
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Panel header */}
      <div
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid #1c1c1c',
          flexShrink: 0,
        }}
      >
        <p
          style={{
            fontFamily: 'var(--font-space-mono), monospace',
            fontSize: '9px',
            color: '#3a3a3a',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
          }}
        >
          Session Context
        </p>
      </div>

      {/* Problem section */}
      <ContextSection
        id="problem"
        label={SECTION_LABELS.problem}
        collapsed={collapsed.has('problem')}
        onToggle={onToggle}
      >
        <p
          style={{
            fontFamily: 'var(--font-geist-sans), sans-serif',
            fontSize: '13px',
            fontWeight: 500,
            color: '#d0d0d0',
            marginBottom: '8px',
            lineHeight: 1.4,
          }}
        >
          {data.problemTitle}
        </p>
        <p
          style={{
            fontFamily: 'var(--font-geist-sans), sans-serif',
            fontSize: '12px',
            color: '#666',
            lineHeight: 1.7,
            whiteSpace: 'pre-wrap',
          }}
        >
          {data.problemBody}
        </p>
      </ContextSection>

      {/* Your Code section */}
      <ContextSection
        id="code"
        label={SECTION_LABELS.code}
        collapsed={collapsed.has('code')}
        onToggle={onToggle}
      >
        <div style={{ borderRadius: '4px', overflow: 'hidden', border: '1px solid #2a2a2a' }}>
          <Editor
            height="200px"
            defaultLanguage="javascript"
            value={data.codeSubmitted}
            beforeMount={defineDracula}
            theme="dracula"
            options={{
              readOnly: true,
              domReadOnly: true,
              fontSize: 12,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              lineNumbers: 'off',
              folding: false,
              renderLineHighlight: 'none',
              overviewRulerLanes: 0,
              wordWrap: 'on',
              scrollbar: { vertical: 'auto', horizontal: 'hidden' },
            }}
          />
        </div>
      </ContextSection>

      {/* Test Results section */}
      <ContextSection
        id="tests"
        label={SECTION_LABELS.tests}
        collapsed={collapsed.has('tests')}
        onToggle={onToggle}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {data.testResults.length === 0 ? (
            <p style={{ fontSize: '11px', color: '#3a3a3a' }}>No test results.</p>
          ) : (
            data.testResults.map((r, i) => (
              <div
                key={i}
                style={{
                  padding: '7px 10px',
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
                  <p style={{ fontFamily: 'monospace', fontSize: '10px', color: '#555' }}>
                    expected {JSON.stringify(r.expected)} · got {JSON.stringify(r.got)}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </ContextSection>
    </div>
  )
}

function ContextSection({
  id,
  label,
  collapsed,
  onToggle,
  children,
}: {
  id: string
  label: string
  collapsed: boolean
  onToggle: (id: string) => void
  children: React.ReactNode
}) {
  return (
    <div style={{ borderBottom: '1px solid #181818', flexShrink: 0 }}>
      <button
        onClick={() => onToggle(id)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '10px 16px',
          backgroundColor: 'transparent',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span
          style={{
            fontSize: '8px',
            color: '#333',
            display: 'inline-block',
            transform: collapsed ? 'none' : 'rotate(90deg)',
            transition: 'transform 0.15s',
          }}
        >
          ▶
        </span>
        <span
          style={{
            fontFamily: 'var(--font-space-mono), monospace',
            fontSize: '10px',
            color: '#555',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
          }}
        >
          {label}
        </span>
      </button>
      {!collapsed && (
        <div style={{ padding: '0 16px 14px' }}>{children}</div>
      )}
    </div>
  )
}

// ─── Code height helper (for chat message rendering) ──────────────────────────

function codeDisplayHeight(code: string): number {
  const lines = code.split('\n').length
  return Math.min(Math.max(lines * 19 + 24, 60), 300)
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function DiscussionPage() {
  const [sessionData, setSessionData]         = useState<DiscussionData | null>(null)
  const [messages, setMessages]               = useState<Message[]>([])
  const [input, setInput]                     = useState('')
  const [loading, setLoading]                 = useState(false)
  const [phase, setPhase]                     = useState<'chat' | 'ending' | 'ended'>('chat')
  const [endResult, setEndResult]             = useState<EndResult | null>(null)
  const [showWarning, setShowWarning]         = useState(false)
  const [saveError, setSaveError]             = useState(false)
  // Feature 1: context panel
  const [showContext, setShowContext]         = useState(false)
  const [collapsed, setCollapsed]             = useState<Set<string>>(new Set())
  // Feature 2: code mode input
  const [codeMode, setCodeMode]               = useState(false)

  const systemPromptRef  = useRef('')
  const lastActivityRef  = useRef(Date.now())
  const endTriggeredRef  = useRef(false)
  const handleEndRef     = useRef<() => void>(() => {})
  const handleSendRef    = useRef<() => void>(() => {})
  const chatBottomRef    = useRef<HTMLDivElement>(null)
  const textareaRef      = useRef<HTMLTextAreaElement>(null)

  // ── Load session data ──────────────────────────────────────────────────────

  useEffect(() => {
    const raw = sessionStorage.getItem('discussionData')
    if (!raw) return
    try {
      const data = JSON.parse(raw) as DiscussionData
      setSessionData(data)
      systemPromptRef.current = buildSystemPrompt(data)
      setMessages([{ role: 'assistant', content: data.openingQuestion }])
    } catch {
      // malformed
    }
  }, [])

  // ── Auto-scroll ────────────────────────────────────────────────────────────

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  // ── Keep refs current ──────────────────────────────────────────────────────

  useEffect(() => { handleEndRef.current  = handleEnd  })
  useEffect(() => { handleSendRef.current = handleSend })

  // ── Inactivity timer ──────────────────────────────────────────────────────

  useEffect(() => {
    const id = setInterval(() => {
      if (endTriggeredRef.current) return
      const elapsed = Date.now() - lastActivityRef.current
      if (elapsed >= END_MS) {
        endTriggeredRef.current = true
        handleEndRef.current()
      } else {
        setShowWarning(elapsed >= WARN_MS)
      }
    }, 30_000)
    return () => clearInterval(id)
  }, [])

  // ── Send message ───────────────────────────────────────────────────────────

  async function handleSend() {
    const text = input.trim()
    if (!text || loading || phase !== 'chat') return

    lastActivityRef.current = Date.now()
    setShowWarning(false)

    const userMsg: Message = { role: 'user', content: text, isCode: codeMode || undefined }
    const nextMessages = [...messages, userMsg]
    setMessages(nextMessages)
    setInput('')
    setLoading(true)

    try {
      const res = await fetch('/api/discuss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: toApiMessages(nextMessages),
          systemPrompt: systemPromptRef.current,
        }),
      })
      const json = await res.json() as { text?: string; error?: string }
      if (json.error || !json.text) throw new Error(json.error ?? 'empty response')
      setMessages([...nextMessages, { role: 'assistant', content: json.text }])
    } catch {
      setMessages([
        ...nextMessages,
        { role: 'assistant', content: '(Error getting response — please try again.)' },
      ])
    } finally {
      setLoading(false)
    }
  }

  // ── End discussion ────────────────────────────────────────────────────────

  async function handleEnd() {
    if (phase !== 'chat' || !sessionData) return
    setPhase('ending')

    const endTrigger: Message = {
      role: 'user',
      content: 'Please end the discussion now and provide your final assessment.',
    }
    const finalMessages = [...messages, endTrigger]

    let score = 0
    let feedback = 'Unable to generate feedback.'

    try {
      const res = await fetch('/api/discuss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: toApiMessages(finalMessages),
          systemPrompt: systemPromptRef.current,
        }),
      })
      const json = await res.json() as { text?: string; error?: string }
      if (json.text) {
        const cleaned = json.text.replace(/```json\n?|\n?```/g, '').trim()
        const parsed = JSON.parse(cleaned) as { score: number; feedback: string }
        score    = parsed.score
        feedback = parsed.feedback
      }
    } catch {
      // keep defaults
    }

    const { error } = await supabase
      .from('sessions')
      .update({
        discussion_attempted: true,
        discussion_score: score,
        discussion_feedback: feedback,
      })
      .eq('id', sessionData.sessionId)

    if (error) setSaveError(true)

    setEndResult({ score, feedback })
    setPhase('ended')
  }

  // ── Textarea keyboard handler ─────────────────────────────────────────────

  function handleTextareaKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  // ── Code editor mount: override Enter to submit ───────────────────────────

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function handleCodeEditorMount(editor: any, monaco: any) {
    editor.addCommand(monaco.KeyCode.Enter, () => handleSendRef.current())
  }

  // ── Context section toggle ────────────────────────────────────────────────

  function toggleSection(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // ── No data fallback ──────────────────────────────────────────────────────

  if (!sessionData) {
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
        <p style={{ fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: '16px', color: '#555' }}>
          No discussion data found.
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

  // ── Score colour ──────────────────────────────────────────────────────────

  const scoreColor =
    !endResult           ? '#e8ff47'
    : endResult.score >= 80 ? '#47ffb2'
    : endResult.score >= 50 ? '#e8ff47'
    : '#ff6b6b'

  const canSend = !!input.trim() && !loading

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        backgroundColor: '#0a0a0a',
        fontFamily: 'var(--font-space-mono), monospace',
        overflow: 'hidden',
      }}
    >
      {/* ── Top bar ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '12px 20px',
          borderBottom: '1px solid #1c1c1c',
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: '10px', color: '#7eb8ff', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
          ● Discussion Mode
        </span>
        <span style={{ fontSize: '12px', color: '#3a3a3a' }}>·</span>
        <span
          style={{
            fontSize: '13px',
            color: '#555',
            flex: 1,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontFamily: 'var(--font-geist-sans), sans-serif',
          }}
        >
          {sessionData.problemTitle}
        </span>

        {/* Show / Hide Context button */}
        <button
          onClick={() => setShowContext((v) => !v)}
          style={{
            padding: '6px 13px',
            backgroundColor: showContext ? '#1a2030' : 'transparent',
            border: `1px solid ${showContext ? '#2a3a5a' : '#222'}`,
            borderRadius: '5px',
            color: showContext ? '#7eb8ff' : '#444',
            fontSize: '10px',
            letterSpacing: '0.06em',
            cursor: 'pointer',
            fontFamily: 'var(--font-space-mono), monospace',
            flexShrink: 0,
          }}
        >
          {showContext ? 'Hide Context' : 'Show Context'}
        </button>

        {phase === 'chat' && (
          <button
            onClick={() => { endTriggeredRef.current = true; handleEnd() }}
            style={{
              padding: '7px 16px',
              backgroundColor: 'transparent',
              border: '1px solid #2a2a2a',
              borderRadius: '5px',
              color: '#555',
              fontSize: '11px',
              letterSpacing: '0.06em',
              cursor: 'pointer',
              fontFamily: 'var(--font-space-mono), monospace',
              flexShrink: 0,
            }}
          >
            End Discussion
          </button>
        )}
      </div>

      {/* ── Inactivity warning banner ── */}
      {showWarning && phase === 'chat' && (
        <div
          style={{
            backgroundColor: '#1a1500',
            borderBottom: '1px solid #3a3000',
            padding: '10px 20px',
            flexShrink: 0,
          }}
        >
          <p style={{ fontSize: '11px', color: '#e8ff47', letterSpacing: '0.06em' }}>
            Still there? Discussion will auto-end in 5 minutes.
          </p>
        </div>
      )}

      {/* ── Body: context panel + chat column ── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {/* Context panel */}
        {showContext && sessionData && (
          <ContextPanel
            data={sessionData}
            collapsed={collapsed}
            onToggle={toggleSection}
          />
        )}

        {/* Chat column */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

          {/* Chat area */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '24px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            {messages.map((msg, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
                }}
              >
                {msg.isCode && msg.role === 'user' ? (
                  /* Code message: render with Monaco */
                  <div
                    style={{
                      maxWidth: '70%',
                      borderRadius: '8px',
                      overflow: 'hidden',
                      border: '1px solid #3a3c4e',
                    }}
                  >
                    <div
                      style={{
                        padding: '5px 12px',
                        backgroundColor: '#21222c',
                        borderBottom: '1px solid #3a3c4e',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: 'var(--font-space-mono), monospace',
                          fontSize: '9px',
                          color: '#6272a4',
                          letterSpacing: '0.1em',
                          textTransform: 'uppercase',
                        }}
                      >
                        javascript
                      </span>
                    </div>
                    <Editor
                      height={`${codeDisplayHeight(msg.content)}px`}
                      defaultLanguage="javascript"
                      value={msg.content}
                      beforeMount={defineDracula}
                      theme="dracula"
                      options={{
                        readOnly: true,
                        domReadOnly: true,
                        fontSize: 12,
                        minimap: { enabled: false },
                        scrollBeyondLastLine: false,
                        lineNumbers: 'off',
                        folding: false,
                        renderLineHighlight: 'none',
                        overviewRulerLanes: 0,
                        wordWrap: 'on',
                        scrollbar: { vertical: 'hidden', horizontal: 'hidden' },
                      }}
                    />
                  </div>
                ) : (
                  /* Text message */
                  <div
                    style={{
                      maxWidth: '70%',
                      padding: '12px 16px',
                      borderRadius: '8px',
                      backgroundColor: msg.role === 'user' ? '#222222' : '#1a1a1a',
                      border: `1px solid ${msg.role === 'user' ? '#2e2e2e' : '#242424'}`,
                    }}
                  >
                    <p
                      style={{
                        fontSize: '13px',
                        color: msg.role === 'user' ? '#c0c0c0' : '#a0a0a0',
                        lineHeight: 1.7,
                        whiteSpace: 'pre-wrap',
                        fontFamily: 'var(--font-geist-sans), sans-serif',
                        margin: 0,
                      }}
                    >
                      {msg.content}
                    </p>
                  </div>
                )}
              </div>
            ))}

            {/* Loading indicator */}
            {loading && (
              <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: '8px',
                    backgroundColor: '#1a1a1a',
                    border: '1px solid #242424',
                  }}
                >
                  <p style={{ fontSize: '13px', color: '#333', margin: 0 }}>···</p>
                </div>
              </div>
            )}

            {/* Ending state */}
            {phase === 'ending' && (
              <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: '8px',
                    backgroundColor: '#1a1a1a',
                    border: '1px solid #242424',
                  }}
                >
                  <p style={{ fontSize: '11px', color: '#3a3a3a', letterSpacing: '0.06em', margin: 0 }}>
                    Generating your score…
                  </p>
                </div>
              </div>
            )}

            {/* End result card */}
            {phase === 'ended' && endResult && (
              <div
                style={{
                  marginTop: '16px',
                  padding: '24px',
                  backgroundColor: '#0f0f0f',
                  border: '1px solid #1c1c1c',
                  borderRadius: '10px',
                }}
              >
                <p
                  style={{
                    fontSize: '10px',
                    color: '#3a3a3a',
                    letterSpacing: '0.14em',
                    textTransform: 'uppercase',
                    marginBottom: '12px',
                  }}
                >
                  Discussion Score
                </p>
                <p
                  style={{
                    fontSize: '48px',
                    fontWeight: 700,
                    color: scoreColor,
                    lineHeight: 1,
                    marginBottom: '20px',
                  }}
                >
                  {endResult.score}
                  <span style={{ fontSize: '20px', color: '#3a3a3a' }}>/100</span>
                </p>
                <p
                  style={{
                    fontSize: '14px',
                    color: '#777',
                    lineHeight: 1.7,
                    fontFamily: 'var(--font-geist-sans), sans-serif',
                    marginBottom: '28px',
                  }}
                >
                  {endResult.feedback}
                </p>
                {saveError && (
                  <p style={{ fontSize: '11px', color: '#ff6b6b', marginBottom: '16px', letterSpacing: '0.04em' }}>
                    Score could not be saved to your history. Session data is intact.
                  </p>
                )}
                <div style={{ display: 'flex', gap: '10px' }}>
                  <Link
                    href="/"
                    style={{
                      flex: 1,
                      display: 'block',
                      textAlign: 'center',
                      textDecoration: 'none',
                      backgroundColor: '#e8ff47',
                      color: '#0a0a0a',
                      borderRadius: '6px',
                      padding: '13px 20px',
                      fontSize: '11px',
                      fontWeight: 700,
                      fontFamily: 'var(--font-space-mono), monospace',
                      letterSpacing: '0.06em',
                    }}
                  >
                    Back to Home
                  </Link>
                  <Link
                    href="/history"
                    style={{
                      flex: 1,
                      display: 'block',
                      textAlign: 'center',
                      textDecoration: 'none',
                      backgroundColor: 'transparent',
                      color: '#444',
                      border: '1px solid #1c1c1c',
                      borderRadius: '6px',
                      padding: '13px 20px',
                      fontSize: '11px',
                      fontFamily: 'var(--font-space-mono), monospace',
                      letterSpacing: '0.08em',
                    }}
                  >
                    View History
                  </Link>
                </div>
              </div>
            )}

            <div ref={chatBottomRef} />
          </div>

          {/* ── Input area ── */}
          {phase === 'chat' && (
            <div
              style={{
                borderTop: '1px solid #1c1c1c',
                padding: '14px 20px',
                flexShrink: 0,
                display: 'flex',
                gap: '8px',
                alignItems: 'flex-end',
              }}
            >
              {/* Text or code input */}
              <div style={{ flex: 1 }}>
                {codeMode ? (
                  <div style={{ borderRadius: '6px', overflow: 'hidden', border: '1px solid #1c1c1c' }}>
                    <Editor
                      height="150px"
                      language="javascript"
                      value={input}
                      onChange={(val) => setInput(val ?? '')}
                      beforeMount={defineDracula}
                      onMount={handleCodeEditorMount}
                      theme="dracula"
                      options={{
                        fontSize: 13,
                        minimap: { enabled: false },
                        scrollBeyondLastLine: false,
                        lineNumbers: 'off',
                        folding: false,
                        renderLineHighlight: 'none',
                        overviewRulerLanes: 0,
                        wordWrap: 'on',
                        scrollbar: { vertical: 'auto', horizontal: 'hidden' },
                      }}
                    />
                  </div>
                ) : (
                  <textarea
                    ref={textareaRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleTextareaKeyDown}
                    placeholder="Type your answer… (Enter to send, Shift+Enter for newline)"
                    rows={3}
                    style={{
                      width: '100%',
                      backgroundColor: '#111',
                      border: '1px solid #1c1c1c',
                      borderRadius: '6px',
                      padding: '10px 14px',
                      fontSize: '13px',
                      color: '#c0c0c0',
                      fontFamily: 'var(--font-geist-sans), sans-serif',
                      lineHeight: 1.6,
                      resize: 'none',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                )}
              </div>

              {/* Code mode toggle */}
              <button
                onClick={() => setCodeMode((v) => !v)}
                title={codeMode ? 'Switch to text input' : 'Switch to code input'}
                style={{
                  padding: '8px 12px',
                  backgroundColor: codeMode ? '#e8ff47' : 'transparent',
                  border: `1px solid ${codeMode ? '#e8ff47' : '#222'}`,
                  borderRadius: '6px',
                  color: codeMode ? '#0a0a0a' : '#555',
                  fontSize: '12px',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-space-mono), monospace',
                  flexShrink: 0,
                  alignSelf: 'flex-end',
                  height: '40px',
                }}
              >
                {'<>'}
              </button>

              {/* Send */}
              <button
                onClick={handleSend}
                disabled={!canSend}
                style={{
                  padding: '10px 20px',
                  backgroundColor: canSend ? '#7eb8ff' : '#1a1a1a',
                  color: canSend ? '#0a0a0a' : '#333',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  cursor: canSend ? 'pointer' : 'default',
                  fontFamily: 'var(--font-space-mono), monospace',
                  flexShrink: 0,
                  alignSelf: 'flex-end',
                  height: '40px',
                }}
              >
                Send
              </button>
            </div>
          )}

        </div>{/* end chat column */}
      </div>{/* end body */}
    </div>
  )
}
