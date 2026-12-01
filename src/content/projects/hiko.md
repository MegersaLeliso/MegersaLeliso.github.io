---
title: Hiko
category: Software Engineering
order: 0
summary: A local, human-in-the-loop pipeline that finds Summer 2027 software internships, rejects the ones I'm not eligible for, fills applications from one structured profile, and stops to ask me instead of guessing. Python, Playwright, SQLite, FastAPI.
role: Solo developer (design, engineering, testing)
timeline: November 2026 – Present
stack: [Python 3.12, Playwright, SQLite, FastAPI, htmx, Jinja2, httpx, JavaScript]
cover: ../../assets/projects/hiko/dashboard-needs-me.png
coverAlt: Hiko's review dashboard showing 199 listings scouted, 146 filtered out, 40 auto-applied and 5 in the Needs Me queue, each with the exact reason it stopped
links:
  - label: Source on GitHub
    href: https://github.com/MegersaLeliso/hiko
---

*The review dashboard: every listing Hiko has seen, with the exact reason each one stopped. The data is a seeded demo with fictional employers (see [how these screenshots were made](#how-these-screenshots-were-made)).*

## Overview

**Hiko** (*Stateful Application & Routing Engine*) is a pipeline I run on my own laptop. It scouts new internship listings, reads each job description and rejects roles I'm not eligible for, quoting the sentence that disqualified it. It then opens the employer's applicant-tracking system in Playwright, answers every field from one `profile.json`, verifies the page, and submits only after it sees a confirmation page.

The core rule: **Hiko never guesses.** If a required question isn't covered by my profile or an answer I've already approved, the job stops *before anything is typed* and goes to a "Needs Me" queue with the exact question. I answer it once, save the answer as a rule, and press Retry.

- **~5,800 lines of Python**, plus a 350-line in-page form scanner in JavaScript
- **22 ATS URL patterns** recognized; dedicated handling for Greenhouse, Lever, Ashby, Workday, iCIMS and Oracle, plus a generic multi-page wizard
- **10 job statuses**, each one a row update in SQLite, so any run can stop and resume
- **44 eligibility edge cases** under test (25 that must pass, 19 that must be rejected)

There is no hosted demo. Hiko is local by design: it drives a real browser profile and reads passwords from the macOS Keychain.

## The problem, and why I built it

Applying for software engineering internships as a first-year student means volume: dozens of postings, each behind a different portal, each asking for the **same information again**. Name, email, school, graduation year, links, start date, "How did you hear about us?", and "Have you worked here before?" come up on every portal, in a slightly different widget each time.

I was spending hours re-typing my own details instead of learning and building. So I treated it as an engineering problem: if the answers are always the same, they should live in one place and be entered by software. **The hard part isn't typing. It's knowing *for certain* what each field is asking, and refusing to answer when you don't know.**

Three constraints shaped the design:

1. **Correctness over coverage.** A wrong answer on a real application is worse than no application. Anything uncertain has to stop and ask.
2. **Auditability.** For every job I need to see *why* it was skipped, filtered, or submitted, and *what* was typed.
3. **Resumability.** Portals time out, CAPTCHAs appear, and sessions expire, so a crash mid-run can't lose state or double-submit.

## System architecture

![Hiko system architecture: sources feed pipeline.py stages (scout, resolve, filter, apply, email sync); the apply stage routes into the ats/core.py form engine (scan, resolve, fill, verify, confirm), which reads profile.json, the macOS Keychain and a persistent Chrome profile; every stage writes to data/jobs.db, which the FastAPI dashboard reads](../../assets/projects/hiko/architecture.svg)

`pipeline.py` runs five stages in order. Each one reads jobs in one status and writes them into the next:

1. **Scout.** `scraper.scout()` pulls listings from intern-list.com's shared Airtable views over `httpx`, keeps the last 14 days, and dedupes on `source_url` (a `UNIQUE` column).
2. **Resolve.** `resolve_urls()` follows each aggregator link in headless Chrome to the employer's real apply page.
3. **Filter.** `run_filter()` loads the full job description and runs `check_text()`, a sentence-level rule engine (covered [below](#rules-that-read-sentences-not-keywords)).
4. **Apply.** `run_applier_passes()` calls `detect_ats()` on the URL. Greenhouse, Lever and Ashby go to a single-page flow; everything else goes to `ats/wizard.py`, which signs in (Google SSO, a Keychain-backed portal account, or an emailed code read from a Gmail tab), then fills one page at a time.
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
| Resume/CV | `master_resume.pdf` uploaded | profile rules (file field) |
| School · Degree · Expected Graduation Year | Vassar College · Bachelor's · 2030 | profile rules, matched against the dropdown's options |
| What is your strongest programming language? | Java | **approved answer** (a regex rule I saved earlier) |
| Have you previously worked for Northwind Labs…? | No | profile rules |
| When can you start? | June 1, 2027 | profile rules, in the format the field asks for |
| Why are you interested in this role at Northwind Labs? | 3 sentences | **generated from profile** template, with company and role filled in |
| Privacy-notice acknowledgement | checked | consent rule (marketing, SMS and arbitration wording excluded) |
| *Rust in production experience?* (required) | — | **blocked** → Needs Me |

### 2 · Needs Me instead of guesses

The cover screenshot is the queue I actually work from. Every row is a job that stopped, with a reason precise enough to act on: the exact unanswered question, a missing Keychain password, a CAPTCHA, an online assessment, or a required cover letter. **Retry** sends it back to `ELIGIBLE`. **Mark as Applied** records that I finished it by hand. Anything that might already have been submitted ("No confirmation after Submit — do not resubmit") is excluded from bulk re-runs by a regex guard, so the dashboard can't cause a duplicate application.

### 3 · An eligibility filter that shows its evidence

![Filtered Out tab listing rejected internships, each with a reason that quotes the job description, such as Requires US Citizenship, Requires Class of 2027/2028, Requires Junior/Senior standing and No visa sponsorship, with an Override button per row](../../assets/projects/hiko/dashboard-filtered.png)

*Every rejection quotes the sentence that caused it. When the filter is wrong, **Override** sends the job straight to the applier.*

### 4 · Closing the loop: outcomes from email

![Auto-Applied tab with outcome filter pills (Interviews, Assessments, Waiting, Rejected) and rows showing outcome badges with the matching email subject line, status, ATS and submission time](../../assets/projects/hiko/dashboard-applied.png)

*Submitted applications sorted interviews-first. Outcomes come from `email_tracker.classify()`; a manual change from the dropdown sticks until a newer email about that job arrives.*

### Guardrails I built in

- **Live submits are opt-in per site type.** A new portal family runs in dry-run first (filled, Submit outlined, screenshot saved), and live mode only unlocks after I approve it from that screenshot (`POST /approve`).
- **`APPLIED` only after a confirmation page** matches `CONFIRM_RX`. A CAPTCHA *after* Submit is recorded as "not confirmed — do not resubmit".
- **CAPTCHAs are never solved**, LinkedIn Easy Apply is deliberately not automated, and there's a hard `DAILY_LIVE_CAP` of 50 (New York time).
- **Duplicate-role detection:** `role_key()` normalizes "Bandwidth Inc. – Software Engineer Intern - Summer 2027" to `bandwidth|software engineer intern` so the same role from two listings is applied to once.
- **Secrets stay out of files:** portal passwords come from the macOS Keychain via `secrets_store.portal_password()`, and `.gitignore` is an allowlist, so personal data, sessions, screenshots and the database can't be committed by accident.

![Hiko dashboard on a phone: header with daily submission count, Dry-Run/Live toggle and Run Now button above the four stat tiles](../../assets/projects/hiko/mobile.png)

*On a phone, the header and stats work fine. The job tables are desktop-first (see next steps).*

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

`answers.resolve()` returns a typed `Answer` (`text`, `choice`, `upload`, `check`, `skip` or `block`). Profile rules come first, then user-approved regex rules from `profile.json` (optionally scoped to one employer, or applied only when a matching option exists). A small **prediction layer** runs last, and only for *required* fields. It never touches anything on its deny-list:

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
                return None                      # only answer if a matching option actually exists
            return Answer("choice", prefs, query=text, note=f"predicted from profile: {why}")
        return Answer("text", text, note=f"predicted from profile: {why}") if kind in ("text",) and len(text) < 40 else None
    if kind in ("textarea", "file") or len(L) > 400 or _PRED_RISKY.search(L):
        return None
    # … a handful of routine questions: prior relationship with this employer, class standing, graduation date …
```

Every predicted answer carries a `note` that ends up in the run log, so I can audit exactly which answers were inferred rather than stated.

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
- **One browser profile, many processes.** Google SSO and Gmail sessions live in a single persistent Chrome profile, so the dashboard's scheduler refuses to start a run while any other Hiko process is active.

## Next steps

- **Fixture-based tests for the form engine.** The mock forms I built for these screenshots already run the real `fill_form()` headless. Turning them into a regression suite, with one fixture per portal quirk, would protect `formscan.js` the way `test_filter.py` protects the filter.
- **Move the remaining personal rules into the profile.** A few rules in `answers.py` still encode my own answers directly. Reading them from `profile.json` would make Hiko usable by someone else without touching code.
- **Scope the "is a run active?" check to this project.** `running()` uses a system-wide `pgrep`, so any process named `filter.py` on the machine counts as a run. Checking a lock file in `data/` would be exact.
- **A mobile layout for the queues.** Rendering Needs Me rows as cards on small screens would make it practical to triage from my phone.

## How these screenshots were made

The real dashboard holds my actual application history, so everything on this page comes from a separate demo copy. I ran Hiko's dashboard against a seeded SQLite database with **fictional employers** and a demo profile (the phone number is a placeholder). The filter reasons in the screenshots were produced by the real `check_text()`, and the form panels show the real `fill_form()` engine filling a local mock application form in dry-run mode, so nothing was submitted anywhere.
