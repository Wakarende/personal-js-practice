# Joy's JS Practice App — Project Context

## What this app is

A JavaScript practice tool built specifically for Joy, a frontend developer at Usiku Games (Nairobi, Kenya) who is relearning JavaScript fundamentals from scratch with the goal of being able to build projects without AI assistance and eventually pass JavaScript/frontend interviews.

This is not a generic coding platform. Every decision in this app is made around one specific person's needs.

---

## The core problem this app solves

Joy avoids problems the moment they get hard. The escape route has always been opening AI and asking for the answer. This kills the learning loop entirely — she gets the answer but builds no tolerance for struggle, no confidence, and no actual skill.

The app exists to:
1. Create structured daily sessions with external pressure (the tool is watching, data is being logged)
2. Force struggle before help — hints are available but logged, and each one costs something visible
3. Give automated feedback so Joy never has to judge her own work (she can't trust herself to do that fairly)
4. Generate shareable reports Joy can paste to Claude in a separate chat for analysis and guidance

---

## Who Joy is (relevant to product decisions)

- 28 years old, based in Nairobi
- MSc in Software Development, Queen's University Belfast
- Has shipped real products (rhythm game, 600+ daily users) but relies heavily on AI to do so
- Currently relearning JavaScript from fundamentals — cannot write a tic-tac-toe game without AI help
- Motivated by external pressure and deadlines, not internal drive
- No motivation most mornings — app must have near-zero friction to open and start
- Avoids things that get hard — app must not let her avoid, but must not shame her either
- In therapy, possibly ADHD — short feedback loops and visible progress are essential
- Confidence is the real metric, not just skill

---

## Curriculum path (in order)

### Stage 1: JavaScript Fundamentals
Variables, data types, functions, conditionals, loops, strings, arrays, objects, basic error handling

### Stage 2: JavaScript Problem Solving
Using Stage 1 knowledge to solve progressively harder logic problems. No new syntax — just thinking harder.

### Stage 3: DOM Manipulation
Selecting elements, events, forms, updating the UI with JS

### Stage 4: Frontend JavaScript
Fetch, async/await, Promises, working with APIs, JSON

### Stage 5: React Fundamentals
Components, props, state, hooks, useEffect

Do NOT skip stages or mix them. Joy needs to fully consolidate each stage before moving.

---

## Progression rules (when to move to next stage)

A problem is considered **mastered** when:
- Solved with zero hints
- All automated tests pass
- Discussion question answered at 90%+ quality (assessed by Claude via API — see Discussion Mode below)

A stage is considered **complete** when:
- 10 consecutive problems mastered across that stage
- No more than 1 hint used in the last 5 sessions
- Discussion scores averaging 85%+ across last 10 sessions

These are not soft suggestions. The app enforces them. Joy cannot unlock Stage 2 problems until Stage 1 is complete.

---

## Core features

### 1. Daily Session
- One problem per session (can do more but one is the minimum)
- Problem is selected based on Joy's weak areas, not just "next in list"
- Timer runs the entire session
- Session cannot be abandoned without being logged

### 2. Code Editor
- Monaco Editor (VS Code engine) embedded in the app
- JavaScript only for now
- Run button: executes code, shows console.log output
- Submit button: runs automated tests, shows exactly which passed and which failed with expected vs actual values

### 3. Hint System
- Multiple hints per problem, revealed one at a time (not all at once)
- Each hint is more specific than the last (hint 1: concept direction, hint 2: method to use, hint 3: near-solution)
- Every hint logged with: timestamp, how many seconds into the session it was requested, which hint number
- Hint count is always visible on screen — Joy should feel the cost of each one

### 4. Automated Testing
- Every built-in problem has automated tests
- Tests show: description, pass/fail, expected value, actual value received
- If code throws an error, show the exact error message
- Custom problems can have manual marking (Joy marks herself) OR Joy can add test cases

### 5. Discussion Mode
- After submitting a solution, Joy clicks "Discuss" to open an in-app chat
- The chat opens with Claude already knowing: the problem, her submitted code, her test results
- Claude asks the opening discussion question from the database as a conversation starter
- Claude then follows up based on what Joy actually says — probing, challenging, filling gaps
- This is a real conversation, not a form. Claude should ask follow-up questions, not just validate answers.
- Discussion is optional per session but whether it was attempted is logged
- Score (0-100) is assessed by Claude at the end of the conversation based on overall understanding shown

### 6. Problem Bank
- Problems are stored in Supabase
- Seeded from a JSON file in the codebase (`/data/problems.json`)
- New problem batches are generated by Claude (in a separate chat) and added to that JSON file, then re-seeded
- Problems have: id, title, body, difficulty (1-5), stage (1-5), starter code, hints (array, ordered), tests (array), discussion questions (array), tags (e.g. "arrays", "loops", "closures")

### 7. Session Report (shareable)
- "Generate Report" button on the history/stats page
- Produces a structured text block Joy can copy and paste to Claude for analysis
- Report includes:
  - Total sessions, date range
  - Problems attempted and passed
  - Hints used per session (trend over time)
  - Which tags/concepts keep triggering hints
  - Discussion scores over time
  - Current stage and progression status
  - Raw session log (last 10 sessions)

### 8. In-app Claude Chat (Phase 2 — build after core is working)
- A chat interface inside the app connected to Claude API
- System prompt includes: CONTEXT.md contents + Joy's current stats from Supabase
- Joy can ask: "why do I keep struggling with loops?", "what should I work on next?", "explain closures to me"
- Claude responds with full context of her actual progress
- This closes the feedback loop without needing to paste reports manually

---

## Database schema (Supabase)

### `problems`
| column | type | notes |
|--------|------|-------|
| id | uuid | primary key |
| title | text | |
| body | text | full problem description |
| difficulty | int | 1-5 |
| stage | int | 1-5 (matches curriculum stages) |
| starter_code | text | |
| hints | jsonb | array of strings, ordered easiest to most specific |
| tests | jsonb | array of {description, input, expected, fn_name} |
| discussion_questions | jsonb | array of {question, model_answer} |
| tags | text[] | e.g. ['arrays', 'loops'] |
| created_at | timestamp | |

### `sessions`
| column | type | notes |
|--------|------|-------|
| id | uuid | primary key |
| problem_id | uuid | foreign key → problems |
| started_at | timestamp | |
| ended_at | timestamp | |
| seconds_elapsed | int | |
| hints_used | int | total hints used this session |
| first_hint_at_seconds | int | how far in before first hint |
| all_tests_passed | boolean | |
| test_results | jsonb | array of {description, passed, expected, got} |
| discussion_attempted | boolean | |
| discussion_score | int | 0-100, null if skipped |
| discussion_feedback | text | Claude's feedback text |
| code_submitted | text | the actual code Joy submitted |
| date | date | for streak calculations |

### `hints_log`
| column | type | notes |
|--------|------|-------|
| id | uuid | primary key |
| session_id | uuid | foreign key → sessions |
| problem_id | uuid | foreign key → problems |
| hint_index | int | which hint (0 = first, 1 = second etc) |
| requested_at_seconds | int | seconds into session when requested |
| created_at | timestamp | |

---

## Key product decisions (don't change these without reason)

1. **No login/auth** — Joy is the only user. Skip it entirely.
2. **No gamification beyond streaks** — no badges, no points, no leaderboards. They become the goal instead of the skill.
3. **Zero friction to start** — home screen has one primary button. Session starts immediately.
4. **Never shame, always data** — feedback is always framed as information, not judgment. "You used 3 hints" not "you needed 3 hints again."
5. **Hints are logged but never blocked** — Joy can always get a hint. The cost is visibility, not prevention.
6. **Discussion mode assesses understanding, not memory** — Claude should reward clear explanations even if they use different words than the model answer.

---

## How to add new problems

1. Open a new Claude chat (claude.ai)
2. Paste this prompt:

```
I'm building a JavaScript practice app. I need you to generate [N] new problems for Stage [X] ([stage name]).

Current tags that need more coverage: [paste from report]

Each problem must follow this exact JSON format:
{
  "title": "",
  "body": "",
  "difficulty": 1-5,
  "stage": 1-5,
  "starter_code": "",
  "hints": ["broad concept hint", "specific method hint", "near-solution hint"],
  "tests": [
    { "description": "functionName(input) should return expected", "fn_name": "functionName", "args": [], "expected": "" }
  ],
  "discussion_questions": [
    { "question": "", "model_answer": "" }
  ],
  "tags": []
}

Generate [N] problems as a valid JSON array. Nothing else.
```

3. Paste the output into `/data/problems.json`
4. Run `npm run seed` to push to Supabase

---

## How to generate a report for Claude analysis

1. Go to the /report page in the app
2. Click "Generate Report"
3. Copy the text block
4. Open a new Claude chat
5. Paste: "Here is my practice report. Analyse it and tell me what to work on next: [paste report]"

---

## Current status

App is being built from scratch. Stack: Next.js, Supabase, Tailwind CSS, Monaco Editor, Claude API.

Start with the core session loop first:
- Home screen with stats
- Session screen with Monaco editor, problem display, run/submit, hints
- Automated test runner
- Session saved to Supabase on submit

Then add:
- History/log screen
- Discussion mode with Claude API scoring
- Report generator
- Problem management
- In-app Claude chat (Phase 2)
