'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

// ─── Types ────────────────────────────────────────────────────────────────────

type Problem = {
  id: string
  title: string
  difficulty: number
  stage: number
  tags: string[]
}

type SessionMin = {
  problem_id: string
  all_tests_passed: boolean
  hints_used: number
}

type ProblemStatus = 'completed' | 'attempted' | 'not-started'

type DiffFilter = 'all' | 1 | 2 | 3
type StatusFilter = 'all' | 'completed' | 'not-started'

// ─── Constants ────────────────────────────────────────────────────────────────

const DIFF_LABEL: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }
const DIFF_COLOR: Record<number, string> = { 1: '#47ffb2', 2: '#e8ff47', 3: '#ff6b6b' }

const DIFF_OPTIONS: { value: DiffFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 1, label: 'Easy' },
  { value: 2, label: 'Medium' },
  { value: 3, label: 'Hard' },
]

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'completed', label: 'Completed' },
  { value: 'not-started', label: 'Not Started' },
]

// ─── Sub-components ───────────────────────────────────────────────────────────

function FilterBtn({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '5px 12px',
        backgroundColor: 'transparent',
        border: `1px solid ${active ? '#e8ff47' : '#222'}`,
        borderRadius: '4px',
        color: active ? '#e8ff47' : '#444',
        fontSize: '10px',
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        cursor: 'pointer',
        fontFamily: 'var(--font-space-mono), monospace',
      }}
    >
      {children}
    </button>
  )
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ProblemsPage() {
  const [problems, setProblems] = useState<Problem[]>([])
  const [sessions, setSessions] = useState<SessionMin[]>([])
  const [loading, setLoading] = useState(true)
  const [diffFilter, setDiffFilter] = useState<DiffFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [page, setPage] = useState(1)

  // ── Data fetch ─────────────────────────────────────────────────────────────

  useEffect(() => {
    async function load() {
      const [{ data: problemData }, { data: sessionData }] = await Promise.all([
        supabase
          .from('problems')
          .select('id, title, difficulty, stage, tags')
          .order('difficulty', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase.from('sessions').select('problem_id, all_tests_passed, hints_used'),
      ])
      setProblems((problemData ?? []) as Problem[])
      setSessions((sessionData ?? []) as SessionMin[])
      setLoading(false)
    }
    load()
  }, [])

  // ── Derive status per problem ──────────────────────────────────────────────

  const statusMap = (() => {
    const map = new Map<string, { anyPassed: boolean; minHints: number }>()
    for (const s of sessions) {
      const existing = map.get(s.problem_id)
      if (!existing) {
        map.set(s.problem_id, {
          anyPassed: s.all_tests_passed,
          minHints: s.hints_used ?? 0,
        })
      } else {
        existing.anyPassed = existing.anyPassed || s.all_tests_passed
        existing.minHints = Math.min(existing.minHints, s.hints_used ?? 0)
      }
    }
    return map
  })()

  function getStatus(problemId: string): { status: ProblemStatus; bestHints: number | null } {
    const info = statusMap.get(problemId)
    if (!info) return { status: 'not-started', bestHints: null }
    return {
      status: info.anyPassed ? 'completed' : 'attempted',
      bestHints: info.minHints,
    }
  }

  // ── Filter ─────────────────────────────────────────────────────────────────

  const filtered = problems.filter((p) => {
    if (diffFilter !== 'all' && p.difficulty !== diffFilter) return false
    const { status } = getStatus(p.id)
    if (statusFilter === 'completed' && status !== 'completed') return false
    if (statusFilter === 'not-started' && status !== 'not-started') return false
    return true
  })

  // ── Pagination ─────────────────────────────────────────────────────────────

  const PAGE_SIZE = 10
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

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

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <main style={{ minHeight: '100vh', backgroundColor: '#0a0a0a' }}>
      <div style={{ maxWidth: '720px', margin: '0 auto', padding: '56px 24px 80px' }}>

        {/* ── Page header ── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            marginBottom: '40px',
          }}
        >
          <div>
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
              All Problems
            </h1>
          </div>
          <p
            style={{
              fontFamily: 'var(--font-space-mono), monospace',
              fontSize: '11px',
              color: '#3a3a3a',
              marginTop: '36px',
            }}
          >
            {filtered.length} / {problems.length}
          </p>
        </div>

        {/* ── Filter bar ── */}
        <div style={{ marginBottom: '32px' }}>
          {/* Difficulty */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              marginBottom: '10px',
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
                marginRight: '4px',
              }}
            >
              Difficulty
            </span>
            {DIFF_OPTIONS.map(({ value, label }) => (
              <FilterBtn
                key={String(value)}
                active={diffFilter === value}
                onClick={() => { setDiffFilter(value); setPage(1) }}
              >
                {label}
              </FilterBtn>
            ))}
          </div>

          {/* Status */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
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
                marginRight: '4px',
              }}
            >
              Status
            </span>
            {STATUS_OPTIONS.map(({ value, label }) => (
              <FilterBtn
                key={value}
                active={statusFilter === value}
                onClick={() => { setStatusFilter(value); setPage(1) }}
              >
                {label}
              </FilterBtn>
            ))}
          </div>
        </div>

        {/* ── Problem list ── */}
        {filtered.length === 0 ? (
          <p
            style={{
              fontFamily: 'var(--font-geist-sans), sans-serif',
              fontSize: '14px',
              color: '#444',
              paddingTop: '20px',
            }}
          >
            No problems match your filters.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {paginated.map((problem) => {
              const { status, bestHints } = getStatus(problem.id)
              const diffColor = DIFF_COLOR[problem.difficulty] ?? '#888'
              const diffLabel = DIFF_LABEL[problem.difficulty] ?? 'Unknown'

              const statusColor =
                status === 'completed'
                  ? '#47ffb2'
                  : status === 'attempted'
                  ? '#ff6b6b'
                  : '#2a2a2a'
              const statusText =
                status === 'completed'
                  ? '✓ Completed'
                  : status === 'attempted'
                  ? '✗ Attempted'
                  : 'Not started'

              return (
                <div
                  key={problem.id}
                  style={{
                    backgroundColor: '#0f0f0f',
                    border: '1px solid #1c1c1c',
                    borderRadius: '8px',
                    padding: '14px 16px',
                  }}
                >
                  {/* Top row: title + difficulty + start */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      marginBottom: '8px',
                    }}
                  >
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
                    <span
                      style={{
                        fontSize: '10px',
                        color: diffColor,
                        border: `1px solid ${diffColor}`,
                        borderRadius: '3px',
                        padding: '2px 6px',
                        letterSpacing: '0.06em',
                        flexShrink: 0,
                        fontFamily: 'var(--font-space-mono), monospace',
                      }}
                    >
                      {diffLabel}
                    </span>
                    <Link
                      href={`/session?problemId=${problem.id}`}
                      style={{
                        padding: '6px 14px',
                        backgroundColor: '#e8ff47',
                        color: '#0a0a0a',
                        borderRadius: '5px',
                        fontSize: '10px',
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        textDecoration: 'none',
                        fontFamily: 'var(--font-space-mono), monospace',
                        flexShrink: 0,
                      }}
                    >
                      Start →
                    </Link>
                  </div>

                  {/* Tags row */}
                  {problem.tags && problem.tags.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        gap: '6px',
                        flexWrap: 'wrap',
                        marginBottom: '10px',
                      }}
                    >
                      {problem.tags.map((tag) => (
                        <span
                          key={tag}
                          style={{
                            fontFamily: 'var(--font-space-mono), monospace',
                            fontSize: '9px',
                            color: '#333',
                            backgroundColor: '#141414',
                            border: '1px solid #1e1e1e',
                            borderRadius: '3px',
                            padding: '2px 6px',
                            letterSpacing: '0.06em',
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Bottom row: status + best hints */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span
                      style={{
                        fontFamily: 'var(--font-space-mono), monospace',
                        fontSize: '10px',
                        color: statusColor,
                        letterSpacing: '0.06em',
                      }}
                    >
                      {statusText}
                    </span>
                    {bestHints !== null && (
                      <span
                        style={{
                          fontFamily: 'var(--font-space-mono), monospace',
                          fontSize: '10px',
                          color: '#3a3a3a',
                        }}
                      >
                        Best: {bestHints} hint{bestHints !== 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* ── Pagination controls ── */}
        {totalPages > 1 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '16px',
              marginTop: '32px',
            }}
          >
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              style={{
                padding: '6px 14px',
                backgroundColor: 'transparent',
                border: '1px solid #222',
                borderRadius: '4px',
                color: safePage === 1 ? '#222' : '#555',
                fontSize: '10px',
                letterSpacing: '0.08em',
                cursor: safePage === 1 ? 'default' : 'pointer',
                fontFamily: 'var(--font-space-mono), monospace',
              }}
            >
              ← Prev
            </button>

            <span
              style={{
                fontFamily: 'var(--font-space-mono), monospace',
                fontSize: '11px',
                color: '#e8ff47',
                letterSpacing: '0.06em',
              }}
            >
              Page {safePage} of {totalPages}
            </span>

            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              style={{
                padding: '6px 14px',
                backgroundColor: 'transparent',
                border: '1px solid #222',
                borderRadius: '4px',
                color: safePage === totalPages ? '#222' : '#555',
                fontSize: '10px',
                letterSpacing: '0.08em',
                cursor: safePage === totalPages ? 'default' : 'pointer',
                fontFamily: 'var(--font-space-mono), monospace',
              }}
            >
              Next →
            </button>
          </div>
        )}

      </div>
    </main>
  )
}
