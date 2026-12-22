---
title: Book Notes
category: Software Engineering
order: 2
summary: "A reading log that looks books up in Open Library, and still works when Open Library doesn't."
role: Solo developer (course capstone)
timeline: December 2026
stack: [Node.js, Express 5, PostgreSQL, EJS, Axios]
cover: ../../assets/projects/book-notes/home.png
coverAlt: Book Notes home page sorted by Newest, showing Guns, Germs, and Steel and Designing Data-Intensive Applications with Open Library covers, date read, a 1–10 recommendation bar, ISBN and one-idea-per-line notes
links:
  - label: Code
    href: https://github.com/MegersaLeliso/book-notes-capstone
brief:
  metrics:
    - { value: "7", label: "routes" }
    - { value: "6", label: "database checks" }
    - { value: "3", label: "indexed sort orders" }
    - { value: "5 s", label: "API timeout" }
  pipeline:
    - { stage: "Form", detail: "Works without JavaScript" }
    - { stage: "Validate", detail: "Checks the ISBN's check digit", exit: "422: your input is kept" }
    - { stage: "Verify", detail: "By ISBN or Open Library ID", exit: "API down: saves with a warning" }
    - { stage: "Write", detail: "Parameterized SQL", exit: "Database down: 503, input kept" }
    - { stage: "Done", detail: "Redirects with a notice" }
  decisions:
    - { label: Hard part, text: "Telling a user's mistake apart from an outage." }
    - { label: Key decision, text: "Validate twice: once in the app, once in the database." }
    - { label: Trade-off, text: "An unverified book is saved with a warning instead of being blocked." }
  coverCaption: "The library sorted by Newest. Ratings and notes are sample data."
---

### What happens when something breaks

| Situation | Result |
| :-- | :-- |
| Invalid form input | **422**, with a message on each field and nothing lost |
| Open Library is slow or down | **Saved**, with a warning |
| PostgreSQL is down | **503**, and the form keeps your input |
| A value breaks a database rule | **400**, naming the field to fix |

### Failure modes

Each drawer is one way this could go wrong, and what stops it.

<details>
<summary>Someone tampers with the sort option</summary>

**Risk:** `ORDER BY` can't be a SQL parameter, so user input could end up in the query.

**Guard:** the sort value is only a key into a fixed list on the server. Unknown keys, including inherited ones like `constructor`, fall back to the default.

**Code:** [`index.js`](https://github.com/MegersaLeliso/book-notes-capstone/blob/main/index.js)

</details>

<details>
<summary>Open Library returns something unexpected</summary>

**Risk:** a slow or malformed response breaks the save.

**Guard:** `lookupOpenLibrary()` never throws. It times out after 5 seconds, checks the shape of the response, and returns one of four known outcomes.

**Code:** [`index.js`](https://github.com/MegersaLeliso/book-notes-capstone/blob/main/index.js)

</details>

<details>
<summary>A date shifts by one day</summary>

**Risk:** the driver turns a date into local midnight, which can display as the day before.

**Guard:** dates stay as plain `YYYY-MM-DD` text from the database to the page.

**Code:** [`index.js`](https://github.com/MegersaLeliso/book-notes-capstone/blob/main/index.js)

</details>

<details>
<summary>Bad data skips the form</summary>

**Risk:** a direct insert stores a rating of 11 or a malformed ISBN.

**Guard:** the table itself has checks on the title, author, ISBN, Open Library ID, cover and rating.

**Code:** [`schema.sql`](https://github.com/MegersaLeliso/book-notes-capstone/blob/main/schema.sql)

</details>

### Known gaps

- No route tests yet. `npm test` only checks that the server file parses.
- There is no hosted demo.

### Request flow

![Book Notes request flow: forms post to Express, input is validated and checked against Open Library, then written to PostgreSQL with parameterized SQL; database errors map to 400, 503 or 500](../../assets/projects/book-notes/architecture.svg)
