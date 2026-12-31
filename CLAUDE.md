# Daily Mind Challenge

A daily thinking challenge for one user: 1 puzzle a day, 5–15 minutes, no pressure.
Puzzles are generated and independently vetted ahead of time (`/restock`), then served instantly.
**3-tier intelligence pipeline:**
- **Tier 1 (Web App `docs/`, GitHub Pages):** serves puzzles & hints with code, Gemini API grades immediately, answers `/ask`, runs quick Socratic debrief, and logs `/discuss` via the GitHub API.
- **Tier 2 (Gemini App — Skill `/dmc-judge`):** optional 1-click full handoff export from the web app to a reusable Gemini Skill (`SKILL.md`, which replaced Gems in late 2026) for deeper independent critique & Socratic tutoring, with JSON import back into `state/archive/*.json` (`skill_review`).
- **Tier 3 (Weekly Antigravity synthesizer — `commands/weekly.md`):** runs on **Claude Opus 5.5 (`High` effort)** (fallback if running in a Gemini-only session: **Gemini Carbon / Neon (`High`/`Extra`)**, **Sonnet ↔ Gemini Helium (`High`/`Extra`)** [fallback Hydrogen], **Haiku ↔ Gemini Helium (`Low`/`Medium`)**). Synthesizes both Tier 1 and Tier 2 reviews, resolves disagreements, updates `state/lessons.md`, answers `state/inbox.md`, syncs Notion, and restocks vetted puzzles.
The chat commands below still work in an agent session as a fallback.
When the user types a command, read its spec in `commands/` and run exactly that command, nothing extra.

## Commands
| Command | Spec | What it does |
|---|---|---|
| `/daily` | `commands/daily.md` | Serve today's puzzle from the pool |
| `/hint` | `commands/hint.md` | Reveal the next of 3 hints |
| `/submit` | `commands/submit.md` | Grade the user's answer, give feedback, log the result |
| `/ask` | `commands/ask.md` | Clarify how to read the open puzzle; may decline if it would leak the solution |
| `/discuss` | `commands/discuss.md` | Discuss a suggestion about the system; may decline with reasons |
| `/weekly` | `commands/weekly.md` | The weekly Tier 3 synthesis run (**Claude Opus 5.5 High**): reflect, inbox, Notion, restock |
| `/restock [n]` | `commands/restock.md` | Generate n puzzles, blind-solve and review each with a fresh subagent, add the good ones to the pool |

## Rules
- "Today" is the calendar date in Asia/Ho_Chi_Minh (UTC+7); the day resets at 00:00 Vietnam time.
- Never reveal an answer before `/submit`. Never say "quiz", "test" or "exam"; say "challenge" or "puzzle".
- Feedback is specific and non-judgmental; no raw scores like "6/10".
- Every number, quote and name in a puzzle is real and verified, or stated in the puzzle as an explicit assumption.
- Talk to the user in Vietnamese.
- When serving a puzzle, output only the puzzle (see `commands/daily.md`). Keep system findings for `/discuss`.
- State changes go through `engine/dmc.py` / `engine/roll.py`, then `git commit` and `git push -u origin main`.

## Files
- `state/current.json`: today's puzzle (answer and rubric base64-encoded). `state/history.jsonl`: one line per day.
- `state/archive/`: each served puzzle with the user's answer and grading. `state/brief.md`: latest reflect brief for the puzzle writer.
- `state/lessons.md`: lessons for the puzzle writer and the learner profile. Read before `/restock` and `/submit`.
- Notion "Daily Mind Challenge — Sổ bài học": the learner's own record of lessons, written at each `/submit`.
- `docs/`: the web app (`index.html`, `style.css`, `app.js`, `journey.js`, `labs.js` — mirrors `engine/` pick/hint/close, adds Thinking Map & Notebook, Socratic Debrief, and Interactive Simulators; keep formats in sync). `state/inbox.md`: /discuss notes from the web, answered weekly.
- `skills/dmc-judge/SKILL.md`: canonical Tier 2 Gemini Skill definition (kept byte-for-byte in sync with `docs/app.js`).
- `pool/`: vetted puzzles waiting to be served. `logs/review.jsonl`: every vetting outcome.
- `engine/roll.py`: base level and the daily roll. `engine/dmc.py`: pool and challenge state. `engine/metrics.py`: health.
- `test_smoke.py`, `test_web.mjs`: automated Python engine, JS web app, and cross-language parity test suites.

## Domains (no domain on 2 consecutive days)
1. Logic & ngụy biện
2. Xác suất & thống kê đời thường
3. Kinh tế vi mô đời sống
4. Tâm lý học nhận thức
5. Khoa học & phương pháp luận
6. Ngôn ngữ & ý nghĩa
7. Đạo đức & quyết định
8. Toán trong đời
9. Lịch sử như bài học quyết định
10. Nghệ thuật & thiết kế
11. Cross-cultural reasoning
12. Media & information literacy

## Tags
- 🧠 Reason (~80%): fully self-contained; no lookup needed.
- 📖 Lookup (~15%): needs 1 specific lookup, then reasoning on top of it. The fact is verified when the puzzle is written.
- 🔍 Explore (~5%): open-ended; graded on synthesis quality, not right/wrong.

## Levels
| Level | Name | What it asks |
|---|---|---|
| 1 | Novice | One reasoning step; every premise stated; at most one obvious trap. ~5 min. |
| 2 | Developing | 2–3 steps around one key idea, with one plausible trap (e.g. relative vs absolute risk). |
| 3 | Intermediate | Several steps combining two ideas; the solver must check their own result or an edge case. |
| 4 | Advanced | Build a small model from a description; interacting constraints; a counterintuitive result. |
| 5 | Expert | Solve a model with cases or an equilibrium, interpret it, and compare variants (e.g. a lemons market). ~15 min. |

The base level moves with the last 5 graded days (avg ≥ 0.8 → up, < 0.4 → down). Daily roll: 70% base,
20% base+1, 10% base+2. Skills the user missed come back 2+ days later in a different domain.
