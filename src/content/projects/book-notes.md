---
title: Book Notes
category: Software Engineering
order: 2
summary: A reading log in the style of Derek Sivers' book notes. A full-stack CRUD app on Express, PostgreSQL and EJS that verifies every book against the Open Library API and keeps working, with clear messages, when the database or the API is down.
role: Solo developer (course capstone)
timeline: December 2026
stack: [Node.js, Express 5, PostgreSQL (pg), EJS, Axios, Open Library API]
cover: ../../assets/projects/book-notes/home.png
coverAlt: Book Notes home page sorted by Newest, showing Guns, Germs, and Steel and Designing Data-Intensive Applications with Open Library covers, date read, a 1–10 recommendation bar, ISBN and one-idea-per-line notes
links:
  - label: Source on GitHub
    href: https://github.com/MegersaLeliso/book-notes-capstone
---

*The library sorted by Newest. Covers, titles and authors come from Open Library; the ratings and notes are sample data (see [how these screenshots were made](#how-these-screenshots-were-made)).*

## Overview

Book Notes is the capstone project for an online full-stack web development course: a personal reading log inspired by [Derek Sivers' book notes](https://sive.rs/book). Each entry stores the book, when I finished it, how strongly I recommend it (1–10), and my notes, one idea per line. The list sorts by **Newest**, **Best** or **Title**.

The course brief asked for CRUD, PostgreSQL and a public API. I used the project to practice the parts a tutorial usually skips: **validating input twice** (in the app and in the database), treating third-party data as untrusted, and making every failure produce a specific status code and a useful message instead of a stack trace.

- **One Express server** (`index.js`, ~750 lines), 7 routes, 4 EJS views plus 5 partials
- **Constraints in the schema**, not just the form: `CHECK`s on rating, ISBN, Open Library ID and blank titles
- **Works without JavaScript.** The script adds the Look up button and the cover fallback, but every form still posts without it.

## How a request flows

![Book Notes request flow: EJS pages and HTML forms post to Express; the SORT_OPTIONS whitelist picks the ORDER BY clause; prepareBook validates input and calls lookupOpenLibrary, which never throws; pool.query runs parameterized SQL against the PostgreSQL books table with CHECK constraints and one index per sort order; describeDbError maps database errors to 400, 503 or 500](../../assets/projects/book-notes/architecture.svg)

HTML forms can only send GET and POST, so updates and deletes are `POST /books/:id/edit` and `POST /books/:id/delete`. Every write follows the same path. `prepareBook()` trims and validates the form, then verifies the ISBN or Open Library ID against Open Library and fills in anything I left blank. A **parameterized** query (`$1 … $8`) does the write, and the app redirects with a success notice or a warning.

## Key features & walkthrough

### 1 · Look up a book instead of typing it

![Add a book form after pressing Look up with ISBN 9781449373320: the Open Library ID, title and author are filled in, a small cover is shown, and a green message reads Found: Designing Data-Intensive Applications by Martin Kleppmann (2017)](../../assets/projects/book-notes/lookup.png)

*Type an ISBN or Open Library ID and press **Look up**. The title, author, ID and cover come back from `GET /api/lookup`.*

If JavaScript is off, or I skip the button, the same lookup runs on save and fills in a blank title or author. Either way, every saved identifier is checked against Open Library. An unknown one is still saved, with a yellow warning that the cover may be missing.

### 2 · Validation that keeps what you typed

![The Add a book form returned with a red banner, Please fix the highlighted fields, and the ISBN field 12345 outlined in red with the message That isn't a valid ISBN-10 or ISBN-13 (check for a typo in the digits); the title Deep Work, author Cal Newport and rating 8 are still filled in](../../assets/projects/book-notes/validation.png)

*A bad ISBN returns **422** with the message next to the field, and nothing typed is lost.*

`isValidIsbn()` checks the **check digit**, not just the length, so a single mistyped digit is caught before Open Library is ever called. The ISBN-10 digits are weighted 10 down to 1 and must sum to a multiple of 11; ISBN-13 alternates weights 1 and 3 and must sum to a multiple of 10. The same rules exist as `CHECK` constraints in `schema.sql`, so even a direct `INSERT` can't store a malformed ISBN or a rating of 11.

### 3 · Graceful degradation

![Book Notes home page while PostgreSQL is stopped: the header and intro still render, and a red banner reads Your books couldn't be loaded because the database isn't reachable. Check that PostgreSQL is running and your .env settings are correct, then refresh.](../../assets/projects/book-notes/db-down.png)

*I stopped PostgreSQL and reloaded the page: **503**, a clear message, and the server keeps running. When the database comes back, the next request works without a restart.*

| Situation | What happens |
|---|---|
| Invalid form input | 422; each field shows its own message, and everything typed is kept |
| ISBN / Open Library ID not found | The book is saved, with a warning that the cover may be missing |
| Open Library slow or down | The book is still saved (keeping its old cover when editing); `/api/lookup` returns a friendly 502 |
| PostgreSQL down | The list shows a 503 message; the forms show a 503 message *and keep your input* |
| A value breaks a database rule | 400 with a message naming the field to fix |
| Unknown page or book id | 404 page |
| Anything unexpected | 500 page; the full stack trace goes to the server log only |

![Book Notes on a phone: the header wraps above the Newest, Best and Title sort buttons, and each book stacks its cover above the title, date read, recommendation bar, ISBN and notes](../../assets/projects/book-notes/mobile.png)

*The layout is responsive down to a phone, with no horizontal scrolling.*

## Under the hood

### A whitelist for the one thing SQL parameters can't do

`ORDER BY` can't be passed as a `$1` parameter, which is where tutorials often fall back to string-building with user input. Here, the query string is only ever used as a **key** into an object the server owns:

```js
const SORT_OPTIONS = {
  recency: { label: "Newest", orderBy: "date_read DESC, LOWER(title) ASC, id DESC" },
  rating: { label: "Best", orderBy: "rating DESC, date_read DESC, LOWER(title) ASC" },
  title: { label: "Title", orderBy: "LOWER(title) ASC, date_read DESC, id DESC" },
};
```

```js
const requested = typeof req.query.sort === "string" ? req.query.sort : "";
const sort = Object.hasOwn(SORT_OPTIONS, requested) ? requested : DEFAULT_SORT;
```

`Object.hasOwn` matters. A plain `SORT_OPTIONS[requested]` would also accept inherited keys like `?sort=constructor`. Each sort order has a matching index in `schema.sql` (`(rating DESC, date_read DESC)`, `(date_read DESC)`, `(LOWER(title))`), and every order ends in a tie-breaker, so equal ratings always come back in the same order.

### Third-party data is untrusted data

`lookupOpenLibrary()` never throws. It returns one of `found`, `not-found`, `unavailable` or `skipped`, so the route decides what each case means for the user. It also type-checks every field of the response before using it:

```js
// Don't trust the shape of third-party data: check every field.
const docs = response.data && Array.isArray(response.data.docs) ? response.data.docs : null;
if (!docs) {
  console.warn(`[openlibrary] lookup ${query}: unexpected response shape`);
  return { status: "unavailable" };
}
if (docs.length === 0) return { status: "not-found" };
```

The shared Axios instance has a **5-second timeout** and a descriptive `User-Agent`, as Open Library asks of API clients. A slow API can never hang a request. Covers are loaded by the browser straight from `covers.openlibrary.org`, preferring `/b/id/<cover_id>` URLs, which aren't rate-limited. If an image fails, `main.js` swaps in a styled fallback cover.

### Telling "your mistake" from "our outage"

A failed query can mean the input broke a constraint (the user can fix it) or the database is unreachable (they can't). `describeDbError()` separates the two by PostgreSQL error code:

```js
const userFixable = {
  23514: "One of the values breaks a database rule (check the rating, ISBN and Open Library ID).",
  22001: "One of the values is too long.",
  22007: "The date read isn't valid.",
  22008: "The date read is out of range.",
};
```

Connection errors (`08…`, `28…`, `3D…`, `57P…`, `ECONNREFUSED`, a missing `books` table) become a 503 that keeps the form's input. Everything else is a 500 that logs the full stack. The pool has `connectionTimeoutMillis: 5000`, so a stopped database fails fast instead of hanging. A `pool.on("error")` listener keeps a dropped idle connection from crashing the process. On startup, the server prints either the book count or a specific hint ("PostgreSQL isn't running, or PG_HOST / PG_PORT in .env are wrong").

## Challenges

- **The off-by-one-day date.** `pg` turns a `DATE` column into a JavaScript `Date` at local midnight, which can render as the previous day after a time-zone conversion. `types.setTypeParser(1082, (value) => value)` (1082 is PostgreSQL's `DATE` type id) keeps dates as `'YYYY-MM-DD'` strings end to end, and they're formatted for display without ever becoming a `Date`. "December 5" stays December 5, and `2026-02-31` is rejected as not a real date.
- **ISBN vs. Open Library ID.** Covers, editions and works are separate concepts on Open Library. The app accepts an ISBN, an edition ID (`OL…M`), a work ID (`OL…W`) or a pasted Open Library URL, and normalizes each one before validating it.
- **Re-runnable setup.** `schema.sql` uses `CREATE TABLE IF NOT EXISTS` and seeds sample books only when the table is empty, so running it twice is harmless. `npm run db:setup` applies it using the same `.env` settings as the app.

## Next steps

- **Tests.** The `npm test` script only syntax-checks `index.js`. Route tests with a throwaway database (the same kind I used for these screenshots) would cover the 422 / 503 paths.
- **Several notes per book and tags.** The README already sketches the normalized design: `book_notes` (one-to-many) and `tags` through a `book_tags` join table.
- **Deploy it.** A hosted PostgreSQL instance plus the existing `.env` settings would make a public demo possible.

## How these screenshots were made

I ran the app from a fresh clone against a **throwaway PostgreSQL cluster** created just for these screenshots, seeded with the four sample books from `schema.sql`. I added three more through the app's own Add form, so the Look up button and Open Library verification ran for real. The ratings, dates and notes are sample data. For the outage screenshot, I stopped that cluster, reloaded the page, then started it again. Desktop captures are 1440×900 at 2×, and the phone capture is 390×844 at 2×.
