---
title: Hiko
category: Software Engineering
order: 0
summary: Applies to internships for me, and stops when it can't back up an answer.
role: Solo developer (design, engineering, testing)
timeline: November 2026 – Present
stack: [Python, Playwright, FastAPI, SQLite, htmx]
cover: ../../assets/projects/hiko/dashboard-needs-me.png
coverAlt: Hiko's Needs Me queue, with blocker filter chips (Visa / Auth, Submit unconfirmed, Questions, Sign-in / CAPTCHA, Résumé fit) and rows that each quote the exact question or problem that stopped the application
links:
  - label: Code
    href: https://github.com/MegersaLeliso/hiko
  - label: Tests
    href: https://github.com/MegersaLeliso/hiko/actions/workflows/tests.yml
brief:
  metrics:
    - { value: "4", label: job sources }
    - { value: "8", label: portals handled }
    - { value: "69", label: eligibility cases }
    - { value: "19", label: offline test suites }
  pipeline:
    - { stage: Find, detail: "4 sources, deduped and ranked" }
    - { stage: Filter, detail: "Reads the job description", exit: "Rejected, with the sentence quoted" }
    - { stage: Plan, detail: "Answers every field first", exit: "Needs Me: a person answers" }
    - { stage: Fill, detail: "Types, rescans, verifies", exit: "Needs Me: nothing submitted" }
    - { stage: Applied, detail: "Only after a confirmation page" }
  decisions:
    - { label: Hard part, text: "Working out what each form field is really asking." }
    - { label: Key decision, text: "Plan every answer on a page before typing any of them." }
    - { label: Trade-off, text: "Fewer applications, but every filled field is logged for review." }
  coverCaption: "The Needs Me queue. Demo data with fictional employers."
---

### What the filter decides

Real output from the rule engine. It reads sentences, not keywords.

| Job post says | Hiko decides |
| :-- | :-- |
| "Candidates must be rising juniors or seniors in college." | **Rejected:** requires Junior/Senior standing |
| "Must be a U.S. citizen." | **Rejected:** requires US citizenship |
| "Priority given to rising seniors." | **Kept:** a preference, not a requirement |
| "…without regard to race, U.S. citizenship status, or national origin." | **Kept:** an equal-opportunity statement |

### Failure modes

Each drawer is one way this could go wrong, and what stops it.

<details>
<summary>A form asks something the profile can't answer</summary>

**Risk:** a wrong answer on a real application, or a half-filled form.

**Guard:** every field on the page is resolved before the first keystroke. One blocked required field stops the job and sends the exact question to Needs Me.

**Code:** [`fill_form()` in `ats/core.py`](https://github.com/MegersaLeliso/hiko/blob/main/ats/core.py)

</details>

<details>
<summary>An answer changes after it's filled</summary>

**Risk:** a later click lands on an open dropdown and silently changes an earlier choice.

**Guard:** the page is scanned again before Submit. If a chosen option no longer matches, Hiko refuses to submit.

**Code:** [`ats/core.py`](https://github.com/MegersaLeliso/hiko/blob/main/ats/core.py)

</details>

<details>
<summary>The AI helper invents a fact</summary>

**Risk:** a confident answer containing a made-up employer, date or number.

**Guard:** the model must cite the profile facts it used. Every capitalized word and multi-digit number is checked against those facts, and anything unmatched goes to Needs Me. Visa, legal and salary questions never reach the model.

**Code:** [`ai_answers.py`](https://github.com/MegersaLeliso/hiko/blob/main/ai_answers.py) · **Test:** [`test_ai_answers.py`](https://github.com/MegersaLeliso/hiko/blob/main/tests/test_ai_answers.py)

</details>

<details>
<summary>Three schedulers fire at once</summary>

**Risk:** three copies of the same daily digest.

**Guard:** each run must claim that day's database row first. If the holder crashes, another run can take over, but only one can win.

**Code:** [`digest.py`](https://github.com/MegersaLeliso/hiko/blob/main/digest.py) · **Test:** [`test_digest.py`](https://github.com/MegersaLeliso/hiko/blob/main/tests/test_digest.py)

</details>

<details>
<summary>A run dies halfway</summary>

**Risk:** lost work, or the same job applied to twice.

**Guard:** each job is one SQLite row in one of 10 states and advances only when that row is written. The next run picks up whatever is still eligible.

**Code:** [`db.py`](https://github.com/MegersaLeliso/hiko/blob/main/db.py)

</details>

### Job states

![Job status lifecycle: NEW to RESOLVED to ELIGIBLE to APPLIED, with DRY_RUN_READY, FILTERED_OUT, DUPLICATE, NEEDS_YOU, MANUALLY_APPLIED and DISMISSED as side states, and dashboard actions Retry, Override, Mark applied and Dismiss](../../assets/projects/hiko/lifecycle.svg)
