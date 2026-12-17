---
title: Hiko
category: Software Engineering
order: 0
summary: A local, human-in-the-loop pipeline that finds Summer 2027 software internships from four sources, rejects the ones I'm not eligible for, builds a verified one-page résumé for each application, fills forms from one structured profile, and stops to ask me instead of guessing. Python, Playwright, SQLite, FastAPI.
role: Solo developer (design, engineering, testing)
timeline: November 2026 – Present
stack: [Python 3.12, Playwright, SQLite, FastAPI, htmx, Jinja2, httpx, python-docx, pypdf, Gemini API, JavaScript]
cover: ../../assets/projects/hiko/dashboard-needs-me.png
coverAlt: Hiko's dashboard on the Needs Me tab, with blocker filter chips (Visa / Auth, Submit unconfirmed, Questions, Sign-in / CAPTCHA, Résumé fit) and rows that each quote the exact question or problem that stopped the application
links:
  - label: Source on GitHub
    href: https://github.com/MegersaLeliso/hiko
---

*The Needs Me queue: every application waiting on me, grouped by what it's waiting for. The data is a seeded demo with fictional employers (see [how these screenshots were made](#how-these-screenshots-were-made)).*

## Overview

**Hiko** (*Find · Apply · Grow*) is a pipeline I run on my own laptop. It pulls new internship listings from four sources, reads each job description and rejects roles I'm not eligible for, quoting the sentence that disqualified it. For each role that's left, it builds a **one-page résumé tailored to that job** from verified content, opens the employer's applicant-tracking system in Playwright, answers every field from one profile, verifies the page, and submits only after it sees a confirmation page. Then it reads my email to track what happened.

The core rule: **Hiko never invents an answer.** Every value it types comes from my profile, a rule I approved, a small set of guarded predictions, or an optional AI helper that may only restate facts already in my profile and must cite them. If a required question isn't covered, the job stops *before anything is typed* and goes to the **Needs Me** queue with the exact question. I answer it once, save the answer as a rule, and press Retry.

- **~10,300 lines of Python**, plus a 371-line in-page form scanner in JavaScript
- **4 listing sources**, deduplicated against each other and ranked
- **22 ATS URL patterns** recognized; dedicated handling for Greenhouse, Lever, Ashby, Workday, iCIMS, UKG, Oracle and SuccessFactors, plus a generic multi-page wizard
- **10 job statuses**, each one a row update in SQLite, so any run can stop and resume
- **18 test files (~2,700 lines)** that run offline: no network, no real mailbox, no real database. The filter suite alone covers 44 eligibility edge cases.

There is no hosted demo. Hiko is local by design: it drives a real browser profile, reads passwords from the macOS Keychain, and the dashboard listens only on `127.0.0.1`. It's MIT-licensed.

## The problem, and why I built it

Applying for software engineering internships as a first-year student means volume: dozens of postings, each behind a different portal, each asking for the **same information again**. Name, email, school, graduation year, links, start date, "How did you hear about us?", and "Have you worked here before?" come up on every portal, in a slightly different widget each time.

I was spending hours re-typing my own details instead of learning and building. So I treated it as an engineering problem: if the answers are always the same, they should live in one place and be entered by software. **The hard part isn't typing. It's knowing *for certain* what each field is asking, and refusing to answer when you don't know.**

Three constraints shaped the design:

1. **Correctness over coverage.** A wrong answer on a real application is worse than no application. Anything uncertain has to stop and ask.
2. **Auditability.** For every job I need to see *why* it was skipped, filtered, or submitted, *what* was typed, and *where* each answer came from.
3. **Resumability.** Portals time out, CAPTCHAs appear, and sessions expire, so a crash mid-run can't lose state or double-submit.

## System architecture

![Hiko system architecture: four sources (intern-list, SimplifyJobs, Underclassmen Opportunities, Shelf) feed pipeline.py (scout, run_filter, run_applier_passes, tailored résumé via tailor.plan_for and resume_render.render, sync_email_status); the applier routes into ats/core.py fill_form (scan, resolve with profile rules, approved answers, guarded prediction and the optional ai_answers helper, fill, verify, confirm); every stage writes to data/jobs.db, which the FastAPI dashboard reads; digest.py, dashboard.py and mail_check.py run in the background](../../assets/projects/hiko/architecture.svg)

`pipeline.py` runs its stages in order. Each one reads jobs in one status and writes them into the next:

1. **Scout.** Four sources, each switchable in `config.SOURCES`:
   - `scraper.scout()` reads intern-list.com's category views over `httpx` and keeps the last 14 days.
   - `simplify_source.scout()` and `underclassmen_source.scout()` ingest the public SimplifyJobs Summer 2027 and Underclassmen Opportunities lists (`listings.json`, ETag-cached, so an unchanged list costs one `304`).
   - `shelf_source.scout()` reads the Shelf company registry and polls each company's **public** Greenhouse, Lever, Ashby or SmartRecruiters board.

   A role found by two sources gets one row. Hiko dedupes on the cleaned apply URL, then the ATS's own posting id (so the same job matches across custom career domains), then company and title. What's left is ranked, and only the top of the list has its description read each run.
2. **Resolve.** `resolve_urls()` follows each aggregator link in headless Chrome to the employer's real apply page.
3. **Filter.** `run_filter()` loads the full job description and runs `check_text()`, a sentence-level rule engine (covered [below](#rules-that-read-sentences-not-keywords)).
4. **Apply.** `run_applier_passes()` calls `detect_ats()` on the URL, builds and verifies the tailored résumé, then hands the page to the form engine. Greenhouse, Lever and Ashby use a single-page flow; everything else goes to `ats/wizard.py`, which signs in (Google SSO, a Keychain-backed portal account, or an emailed code) and fills one page at a time.
5. **Track.** `email_tracker.sync()` reads application emails and classifies each thread as *waiting*, *assessment*, *interview* or *rejected*.

All state lives in **`data/jobs.db`** (SQLite in WAL mode, so the dashboard can read while a run writes). Each listing's lifecycle is explicit:

![Job status lifecycle: NEW to RESOLVED to ELIGIBLE to APPLIED, with DRY_RUN_READY, FILTERED_OUT, DUPLICATE, NEEDS_YOU, MANUALLY_APPLIED and DISMISSED as side states, and dashboard actions Retry, Override, Mark applied and Dismiss](../../assets/projects/hiko/lifecycle.svg)

`db.update_job()` raises on any status outside `db.STATUSES`, so a typo can't create a state the dashboard doesn't know about. Because a job only advances when its row is written, killing a run halfway is safe: the next run picks up whatever is still `ELIGIBLE`.

## Key features & walkthrough

### 1 · One profile, any form

![Three panels of the same internship application: an empty form scanned by formscan.js, the form filled and verified in dry-run mode with Submit outlined in red, and the same form with one extra required Rust question escalated to Needs Me with nothing typed](../../assets/projects/hiko/autofill-triptych.png)

*Hiko's real `fill_form()` engine running against a local mock application form. Center: all 16 fields answered and verified. Right: add one question my profile can't answer, and the whole page is left untouched.*

On every page, `fill_form()` scans the DOM, resolves an answer for **every** field, and only then starts typing. Each answer records where it came from, and that record becomes the job's `run_log`:

| Field | Answer | Source |
|---|---|---|
| First Name, Email, Phone, LinkedIn, GitHub | typed | profile rules |
| Resume/CV | `master_resume.pdf` uploaded (this demo ran with tailoring off) | résumé step: the page must show the file name |
| School · Degree · Expected Graduation Year | Vassar College · Bachelor's · 2030 | profile rules, matched against the dropdown's options |
| What is your strongest programming language? | Java | **approved answer** (a regex rule I saved earlier) |
| Have you previously worked for Northwind Labs…? | No | profile rules |
| When can you start? | June 1, 2027 | profile rules, in the format the field asks for |
| Why are you interested in this role at Northwind Labs? | 3 sentences | **generated from profile** template, with company and role filled in |
| Privacy-notice acknowledgement | checked | consent rule (marketing, SMS and arbitration wording excluded) |
| *Rust in production experience?* (required) | — | **blocked** → Needs Me |

### 2 · A résumé tailored to each job, and checked before upload

`tailor.plan_for()` builds a plan from `data/candidate.json`, my verified skills, projects and **pre-approved bullets**. It splits the job description into required and preferred sections, matches skills, and then only **selects and reorders**. It never writes new text. Ties are broken by the order in `candidate.json`, never by set or hash order, and a test runs the planner under four different `PYTHONHASHSEED` values to prove the same job always gets the same résumé.

`resume_render.render()` prints the plan to PDF with Chrome and writes a matching DOCX. It shrinks spacing, then trims non-metric bullets, until the résumé fits **exactly one page**. Before anything is uploaded, it's verified:

- **Truth check:** every skill, bullet and date must match `candidate.json` exactly, so invented skills or edited bullets fail.
- **Text extraction:** pypdf, pdfminer and (if installed) poppler's `pdftotext` must each find every bullet and date intact, with no hidden characters. This is what an ATS parser will see.
- **Links and fonts:** header and project links must be clickable, and only the intended font may be embedded.

If the description is too thin to tailor from, or I'm missing a hard requirement, the job escalates to Needs Me instead (*"Required skills you don't have (Kubernetes, Go)… review before applying"*). With `TAILOR_MODE = "on"` there is **no silent fallback** to my master résumé. Choosing the master is an explicit, per-job action on the dashboard.

### 3 · Needs Me, sorted by what each job is waiting for

The cover screenshot is the queue I actually work from. Every row is a job that stopped, with a reason precise enough to act on. The server sorts each reason into a group: **Visa / Auth** and **Submit unconfirmed** come first, flagged as risky, then **Questions**, **AI helper**, **Sign-in / CAPTCHA**, timeouts, stalled wizards and **Résumé fit**. The chip counts always cover the whole queue, and filtering happens before the row limit, so a group can't silently hide jobs. **Retry** sends a job back to `ELIGIBLE`; **✓ Applied** records that I finished it by hand. Anything that might already have been submitted ("No confirmation after Submit") is excluded from bulk re-runs, so the dashboard can't cause a duplicate application.

![Hiko on a phone: dark header with the Dry-run / Live switch, daily progress toward the cap of 50, the Needs Me and Applied tabs, wrapped filter chips, and Needs Me rows rendered as cards](../../assets/projects/hiko/mobile.png)

*On a phone, the queue renders as cards, so I can triage from anywhere.*

### 4 · An eligibility filter that shows its evidence

![Filtered out tab listing rejected internships from fictional employers, each with a reason that quotes the job description, such as Requires Junior/Senior standing, Requires 1+ years of prior experience, Requires Security Clearance and Requires US Citizenship, with an Override button per row](../../assets/projects/hiko/dashboard-filtered.png)

*Every rejection quotes the sentence that caused it (these reasons were produced by the real `check_text()`). When the filter is wrong, **Override** sends the job straight to the applier.*

### 5 · Closing the loop: outcomes from email, and a 6 AM digest

![Applied tab with outcome filter chips (Interviews 3, Assessments 5, Waiting 31, Rejected 7), the time of the last email check, an interview email that matched no tracked application flagged as "Interview from others", and submitted rows with outcome selectors, the matching email subject, the ATS, submission time and résumé upload status](../../assets/projects/hiko/dashboard-applied.png)

*Submitted applications sorted interviews-first. An interview email that matches no application still shows up (top row), so it can't be missed.*

`email_tracker.classify()` turns application emails into outcomes. A manual change from the dropdown sticks until a newer email about that job arrives. Email checks run in their own Chrome profile under a lock (`mail_check.py`), so I can check mid-run without waiting for the application browser. Every morning, `digest.py` emails me a summary: new interviews, assessments and rejections since the last digest, plus totals.

### Guardrails I built in

- **Live submits are opt-in per site type.** A new portal family runs in dry-run first (filled, Submit outlined, screenshot saved), and live mode only unlocks after I approve it from that screenshot.
- **`APPLIED` only after a confirmation page** matches `CONFIRM_RX`. A CAPTCHA *after* Submit is recorded as "not confirmed — do not resubmit".
- **CAPTCHAs are never solved**, LinkedIn Easy Apply is deliberately not automated, there's a hard `DAILY_LIVE_CAP` of 50 (New York time), and Shelf polling is bounded (150 boards per run at most, none re-polled within 12 hours, 3 requests in flight per ATS).
- **Duplicate-role detection:** `role_key()` normalizes "Bandwidth Inc. – Software Engineer Intern - Summer 2027" to `bandwidth|software engineer intern`, so the same role from two listings is applied to once.
- **Secrets stay out of files:** portal and SMTP passwords come from the macOS Keychain, and `.gitignore` is an allowlist, so the profile, résumés, sessions, screenshots and the database can't be committed by accident.

## Under the hood

### Finding the question a field is asking

The hardest problem in Hiko is **labeling**, not filling. ATS forms label inputs in very different ways: `<label for>`, `aria-labelledby`, a wrapping `<label>`, a sibling `<label>` with no `for`, a container `<div>`, a web component's host attribute inside a shadow root, or a placeholder like "Please select an option" with the real question one row above. `ats/formscan.js` runs inside the page, tags every control with a `data-bot-id`, and works down a fallback chain from most to least reliable:

```js
const labelFor = (el) => {
  const by = el.getAttribute("aria-labelledby");
  if (by) {
    const t = by.split(/\s+/).map((id) => rootOf(el).querySelector(`[id="${CSS.escape(id)}"]`) || document.getElementById(id)).filter(Boolean).map((x) => x.innerText).join(" ");
    if (clean(t)) return clean(t);
  }
  if (el.labels && el.labels.length && clean(el.labels[0].innerText)) return clean(el.labels[0].innerText);
  if (el.getAttribute("aria-label") && !junkLabel(el.getAttribute("aria-label"))) return clean(el.getAttribute("aria-label"));
  const wrap = el.closest("label");
  if (wrap && clean(wrap.innerText)) return clean(wrap.innerText);
  const anc = ancestorForLabel(el);   // label[for] pointing at a wrapper (Ashby date pickers)
  if (anc) return anc;
  const sib = siblingLabel(el);       // id-less <label> beside the input's branch
  if (sib) return sib;
  const cl = containerLabel(el);      // nearest question container, up to 3 levels
  if (cl) return cl;
  // inside a web component: the host element usually carries the label (<sdf-input label="Email Address">)
  const host = el.getRootNode() && el.getRootNode().host;
  if (host) { /* … host label / aria-label / label[for=host.id] … */ }
  return clean(el.getAttribute("placeholder")) || clean(el.name);
};
```

Most fallbacks carry a comment naming the portal that needed them (Ashby, Oracle, UKG, Workday). The scanner also skips honeypot inputs ("leave this blank" anti-bot fields), groups radio and checkbox sets into a single question with options, and records each field's **section heading**, so the employer `City` under "Previous Employment" isn't confused with my home address `City`.

### Plan first, then touch the page

A half-filled application that's wrong is the worst outcome, so `fill_form()` works in two phases. First it resolves **all** fields. If any required field is blocked, it raises before a single keystroke:

```python
fields = await scan(page)
plan, blockers = [], []
for f in fields:
    ans = resolve(f, profile)
    if ans.action == "block" and f.get("value") and f["kind"] in ("text", "textarea", "combobox"):
        log.append(f"keep  [{f['kind']}] {f['label'][:70]} = {f['value'][:40]} (already filled; no rule)")
        continue
    if ans.action == "block":
        blockers.append(ans.value)
    elif ans.action != "skip":
        plan.append((f, ans))
    # … optional fields with no answer are logged as skipped
if blockers:
    raise Blocked(" | ".join(dict.fromkeys(blockers)))  # stop before touching anything
```

After filling, it **re-scans up to three times**, because answering one question can reveal another (for example, "If yes, which visa type?"). Then it verifies the page before Submit is even considered. Required fields must be non-empty, the address must match my profile (address autocompletes sometimes pick a neighboring ZIP), and no answer may have changed since it was picked:

```python
# an answer we chose must not have been changed by a later click (e.g. a stray dropdown option)
now = {f["bid"]: f["value"] for f in final}
changed = [f"“{lab}” is “{now[b]}” (expected “{want}”)" for b, (lab, want) in chosen.items()
           if b in now and now[b] and now[b].strip() != want.strip()]
if changed:
    raise Blocked("Answer changed after filling — not submitting: " + "; ".join(changed[:3]))
```

The comment names the failure it guards against: a later click landing on a dropdown option that's still open and silently changing an earlier answer.

### Guessing is opt-in, and narrow

`answers.resolve()` returns a typed `Answer` (`text`, `choice`, `upload`, `check`, `skip` or `block`). Profile rules come first, then user-approved regex rules from `profile.json` (optionally scoped to one employer, or applied only when a matching option exists). A small **prediction layer** runs next, and only for *required* fields. It never touches anything on its deny-list:

```python
_PRED_RISKY = re.compile(
    r"convict|felony|criminal|arrest|misdemeanor|disab|medical|drug|clearance|citizen|national of|passport|asylum|refugee|"
    r"export|itar|ofac|sanction|salary|compensation|pay (rate|range|expectation)|gpa|grade point|sat\b|act score|"
    r"\bexplain|\bdescribe|tell us|\bwhy\b|what (is|are|was) your|how (do|did|would|many|much)|\bshare\b|\blink\b|\burl\b|upload|"
    # …schedules that may not fit, verification codes, signatures…
    , re.I)

def _predict(f, p, label, L, kind, choice):
    def ans(text, prefs, why):
        if choice:
            opts = f.get("options") or []
            if opts and not pick_option(opts, prefs):
                return None
            return Answer("choice", prefs, query=text, note=f"predicted from profile: {why}")
        return Answer("text", text, note=f"predicted from profile: {why}") if kind in ("text",) and len(text) < 40 else None
    if kind in ("textarea", "file") or len(L) > 400 or _PRED_RISKY.search(L):
        return None
    # … a handful of routine questions: prior relationship with this employer, class standing, graduation date …
```

For a choice field, a prediction is used only if one of the form's options actually matches it. Every predicted answer carries a `note` that ends up in the run log, so I can audit exactly which answers were inferred rather than stated.

### An AI helper that has to show its sources

Some required questions are routine but phrased in ways no regex anticipates (for example, "Which university are you currently enrolled at, and in what year?"). For those, `answers.resolve()` has one last step before Needs Me: `ai_answers.suggest()`, which calls Gemini by default (Claude and a `mock` provider are drop-in alternatives; the tests always use `mock`). The guardrails are enforced in code, not only in the prompt:

- **Before the call:** the model gets a *whitelisted* set of profile facts (school, class standing, skills, projects, availability), never my email, phone, date of birth, EEO, visa or work-authorization data, GPA, salary or legal answers. Visa, legal, medical, salary and essay questions never reach it.
- **The output is structured:** `answer`, `confidence`, `grounded_in_profile`, `needs_human`, `facts_used`, `reason`.
- **After the call,** `validate()` rejects anything it can't prove:

```python
if needs_human:
    s.escalate = f"AI helper: needs you ({s.reason or 'fact not in profile'})"
elif not grounded:
    s.escalate = "AI helper: answer not grounded in your profile"
elif s.confidence < config.AI_ANSWERS_MIN_CONFIDENCE:
    s.escalate = f"AI helper: low confidence ({s.confidence:.2f})"
elif not s.answer or "\n" in s.answer or len(s.answer) > config.AI_ANSWERS_MAX_CHARS:
    s.escalate = "AI helper: answer empty or too long for a profile fact"
elif not s.facts_used or any(k not in facts for k in s.facts_used):
    s.escalate = "AI helper: did not cite known profile facts"
elif options and s.answer.casefold() not in {o.strip().casefold() for o in options}:
    s.escalate = "AI helper: answer is not one of the form's options"
elif HARD_ESCALATE_RX.search(s.answer):
    s.escalate = "AI helper: answer touches work authorization"
else:
    hay = _haystack(label, options, facts, s.facts_used)
    for tok in re.findall(r"[A-Za-z][A-Za-z0-9+#.'\-]*|\d+", s.answer):
        if (tok.isdigit() and len(tok) >= 2 and tok not in hay) or \
                (tok[0].isupper() and tok.lower() not in _STOP and tok.lower().rstrip(".") not in hay):
            s.escalate = f"AI helper: “{tok}” is not in the cited profile facts"
            break
```

The last check is the one I like most. Every capitalized word and every number in the answer has to appear in the facts the model *said* it used, so a made-up employer name or date can't slip through even with high confidence. The threshold is 0.85. Accepted answers are logged with the keys they cited, like `AI from profile (education.university, education.class_standing; confidence 0.93)`, and cached in `ai_answer_cache`, keyed by the question, the field's shape and a digest of the profile facts, so editing my profile invalidates old answers automatically.

### Exactly one digest a day, even with three schedulers

The 6:00 AM digest can be started by a LaunchAgent calendar event, a 5-minute LaunchAgent tick (to catch a Mac that slept through 6:00), and the dashboard as a backup. Three triggers must still produce **one** email. Each day gets one `digest_runs` row, and a run has to claim it first:

```python
c.execute("BEGIN IMMEDIATE")          # serialise claimers across processes
if c.execute("INSERT OR IGNORE INTO digest_runs (day, status, claimed_at, pid) VALUES (?, 'sending', ?, ?)",
             (day, now, pid)).rowcount:
    c.commit()
    return True
row = c.execute("SELECT status, claimed_at, pid FROM digest_runs WHERE day=?", (day,)).fetchone()
st, at, holder = row[0], row[1], row[2]
age_min = (datetime.now(timezone.utc) - datetime.fromisoformat(at)).total_seconds() / 60 if at else 1e9
take = (st == "failed" and age_min >= retry_failed_min) or \
       (st == "sending" and (not pid_alive(holder) or age_min >= stale_min) and holder != pid)
ok = take and bool(c.execute("UPDATE digest_runs SET status='sending', claimed_at=?, pid=?, note=NULL "
                             "WHERE day=? AND status=? AND claimed_at IS ?", (now, pid, day, st, at)).rowcount)
```

The first claimer wins with an `INSERT OR IGNORE`. A crashed holder (dead PID or stale heartbeat) can be taken over, but only by a compare-and-swap on the exact row it saw, so two processes can't both win the takeover. A crash *between* sending and recording is covered too: before sending through Gmail, the digest checks the Sent folder for a digest already sent today.

### Rules that read sentences, not keywords

A keyword filter would reject a posting for "U.S. citizens" that appears in EEO boilerplate, or for "senior" in "work with senior engineers". `filter.check_text()` splits the description into sentences (after normalizing abbreviations like `U.S.` and `Ph.D.` so they don't end a sentence), then applies **phrase-in-context** rules. These rules check for preference words ("a plus", "preferred"), negation ("is not required") and exemptions ("coursework or personal projects count"). Some cases from `tests/test_filter.py`:

| Sentence | Result |
|---|---|
| "Applicants are considered without regard to race, U.S. citizenship status…" | ✅ kept: EEO boilerplate |
| "Work closely with senior engineers and junior developers." | ✅ kept: not class standing |
| "1+ years of experience with Java through coursework or personal projects." | ✅ kept: exempt |
| "Prior internship experience is not required." | ✅ kept: negated |
| "Expected graduation in 2029 or later." | ✅ kept: "or later" |
| "Candidates must be rising juniors or seniors in college." | ❌ Requires Junior/Senior standing |
| "Must be authorized to work in the US without sponsorship now or in the future." | ❌ No visa sponsorship |
| "Course work in Computer Science or related field and 1 - 5 years work experience." | ❌ Requires 1+ years (lower bound of the range) |


## Challenges

- **Headless detection.** Workday and several career sites served a "Security Check" page to headless Chrome. The cause was the `HeadlessChrome` token in the user agent. `browser._desktop_user_agent()` now reads the installed Chrome's own UA and strips that token, so forms render headless and no windows steal focus.
- **Wizards that never advance.** Some multi-page portals reveal new fields on the *same URL* after "Continue", while others really are stuck on a validation error. `wizard._fingerprint()` builds a signature from the URL, visible headings and the *identity* of visible controls (not their values) to tell progress from a loop. When it is stuck, `_stuck_details()` collects the page's own error text, the unticked required boxes, and a screenshot for the Needs Me entry.
- **Widgets that lie about their state.** Workday multiselects show a choice as a "pill" rather than an input value, React dropdowns briefly say "No options" or "Loading…" while options load (`MENU_PLACEHOLDER_RX`), and saved portal drafts can come back pre-filled with stale answers (`override_prefill`). Each needed its own verification path.
- **A restart that killed live applications.** Runs started from the dashboard were in the dashboard's process group, and launchd kills a job's whole process group when it restarts the job. Restarting the dashboard therefore killed a live application mid-form. Runs now start with `start_new_session=True`, and a test pins that behavior.
- **My own emails looked like interview invites.** The daily digest mentions "interview", so the email tracker started classifying Hiko's own digests (and emails I sent myself) as new invites. It now skips mail from my own address and digest subjects, and links each outcome to its Gmail thread so I can open the source email from the dashboard.
- **One browser profile, many processes.** Google SSO sessions live in one persistent Chrome profile, so the applier, the digest and the resolver can't run at once. Email checks moved to a *second* profile with their own lock (`mail_check.py`), so checking for interview emails never waits on an application run.

## Next steps

- **Fixture-based tests for the form engine.** The mock forms I built for these screenshots already run the real `fill_form()` headless. Turning them into a regression suite, with one fixture per portal quirk, would protect `formscan.js` the way `test_filter.py` protects the filter.
- **Move the last personal answers into the profile.** Form preferences now live in `profile.json`, but a few answers in `answers.py` still hard-code my own wording. Moving them out would make Hiko usable by another student without touching code (today it serves one student per checkout).
- **Make "is a run active?" exact.** `running()` uses `pgrep` for this project's script names, so a same-named script elsewhere on the machine counts as a run. A lock file in `data/`, like the one `mail_check.py` already uses, would be exact.
- **Make the test suite self-contained.** One tailoring test reads `data/candidate.json`, which is git-ignored, so it fails on a fresh clone until that file exists. Pointing it at `candidate.example.json` would fix that.

## How these screenshots were made

The real dashboard holds my actual application history, so everything on this page comes from a separate demo copy. I cloned the public repository and seeded a fresh SQLite database with **208 listings from fictional employers** (no real companies, people or emails). I then served Hiko's real `dashboard.py` and templates against it, with the background scheduler and every subprocess (runs, email checks, the digest) disabled. The filter reasons were produced by the real `check_text()`, and the blocker messages use the exact wording the applier writes. The form panels in section 1 show the real `fill_form()` engine filling a local mock application form in dry-run mode, so nothing was submitted anywhere. Desktop captures are 1440×900 at 2×, and the phone capture is 390×844 at 2×.
