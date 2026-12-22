---
title: Who's Right?
category: Software Engineering
order: 4.5
summary: "Settles arguments with dice you can check are fair."
role: Solo developer
timeline: April 2026 – November 2026
stack: [JavaScript, HTML, CSS, Node test runner]
cover: ../../assets/projects/who-is-right/match.png
coverAlt: "Who's Right? showing the question Who does the dishes tonight, two players with a pair of 3D dice each, a best-of-5 scoreboard, and a history panel with a tie followed by a roll-off"
links:
  - label: Live demo
    href: https://megersaleliso.github.io/Who-is-right-/
  - label: Code
    href: https://github.com/MegersaLeliso/Who-is-right-
  - label: Tests
    href: https://github.com/MegersaLeliso/Who-is-right-/actions/workflows/ci.yml
brief:
  metrics:
    - { value: "0", label: "dependencies" }
    - { value: "13", label: "engine tests" }
    - { value: "60,000", label: "rolls in the fairness test" }
    - { value: "2–4", label: "players" }
  pipeline:
    - { stage: "Set up", detail: "Players, dice, match length" }
    - { stage: "Roll", detail: "Browser's secure random source" }
    - { stage: "Score", detail: "Highest total wins", exit: "Tie: only the tied players reroll" }
    - { stage: "Save", detail: "Survives a page reload", exit: "Corrupted save: starts fresh" }
    - { stage: "Win", detail: "First to the target" }
  decisions:
    - { label: Hard part, text: "Random numbers don't divide evenly by six, which favors low faces." }
    - { label: Key decision, text: "Keep all the rules in one module that never touches the page." }
    - { label: Trade-off, text: "A strict fairness check also flags about 1 in 20 fair samples." }
  coverCaption: "A best-of-5 match after a roll-off."
---

### What the tests cover

The suite runs on Node 20 and 22 for every push to `main`.

| Area | Check |
| :-- | :-- |
| Fairness | 60,000 rolls pass a chi-square test, and loaded dice are flagged |
| Rules | Points, summed dice, roll-offs and match endings, using rigged dice |
| Input | Bad settings are corrected, and names are cleaned up |
| Saved games | Real matches load, and corrupted ones are rejected |

### Failure modes

Each drawer is one way this could go wrong, and what stops it.

<details>
<summary>The dice favor low numbers</summary>

**Risk:** taking a 32-bit random number modulo 6 makes some faces slightly more likely.

**Guard:** values from the uneven top of the range are thrown away and redrawn.

**Code:** [`js/game.js`](https://github.com/MegersaLeliso/Who-is-right-/blob/main/js/game.js)

</details>

<details>
<summary>A saved match is corrupted</summary>

**Risk:** the app loads broken data and crashes.

**Guard:** saved matches are validated on load. A bad one is replaced with a new match.

**Code:** [`js/game.js`](https://github.com/MegersaLeliso/Who-is-right-/blob/main/js/game.js) · **Test:** [`tests/game.test.js`](https://github.com/MegersaLeliso/Who-is-right-/blob/main/tests/game.test.js)

</details>

<details>
<summary>Three players roll and two tie</summary>

**Risk:** rerolling everyone gives the loser a second chance.

**Guard:** only the tied players roll again.

**Code:** [`js/game.js`](https://github.com/MegersaLeliso/Who-is-right-/blob/main/js/game.js) · **Test:** [`tests/game.test.js`](https://github.com/MegersaLeliso/Who-is-right-/blob/main/tests/game.test.js)

</details>

### Known gaps

- Tests cover the rules, not the interface or animations.
- Everyone plays on one device. There is no online mode.
