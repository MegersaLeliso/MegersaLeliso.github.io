---
title: StudyHourglass
category: Software Engineering
order: 4
summary: "A Mac study timer that floats above everything, then won't be ignored when time is up."
role: Solo developer
timeline: November 2026
stack: [Swift, SwiftUI, AppKit]
cover: ../../assets/projects/studyhourglass/scene-desktop.png
coverAlt: A macOS desktop with the StudyHourglass pill at 18:42 floating top right with its hover controls (play, reset, duration), and the menu bar popover open with Start and Reset, duration presets, a custom minutes field, an Alarm sound toggle and widget size controls
links:
  - label: Code
    href: https://github.com/MegersaLeliso/StudyHourglass
brief:
  metrics:
    - { value: "~1,000", label: "lines of Swift in use" }
    - { value: "200 ms", label: "display refresh" }
    - { value: "2.5×", label: "largest size, still sharp" }
    - { value: "24 h", label: "longest session" }
  pipeline:
    - { stage: "Set", detail: "Preset or typed length", exit: "Invalid input is rejected" }
    - { stage: "Run", detail: "Stores a start time, not ticks" }
    - { stage: "Float", detail: "Above full-screen apps" }
    - { stage: "Finish", detail: "Card, chime and banner" }
    - { stage: "Respond", detail: "Dismiss or restart", exit: "No response: it keeps chiming" }
  decisions:
    - { label: Hard part, text: "Staying on top without stealing focus from your editor." }
    - { label: Key decision, text: "Work out the time from the clock instead of counting ticks." }
    - { label: Trade-off, text: "Mac only, in exchange for floating over full-screen apps." }
  coverCaption: "The timer and its menu bar panel, rendered from the app's own views on a placeholder desktop."
---

### Failure modes

Each drawer is one way this could go wrong, and what stops it.

<details>
<summary>The Mac is too busy to tick</summary>

**Risk:** a timer that counts ticks falls behind.

**Guard:** remaining time is always calculated from the start time. A late refresh still shows the right number.

**Code:** [`StudyHourglass/TimerModel.swift`](https://github.com/MegersaLeliso/StudyHourglass/blob/main/StudyHourglass/TimerModel.swift)

</details>

<details>
<summary>Clicking the timer interrupts your typing</summary>

**Risk:** the app takes focus away from the editor.

**Guard:** the timer is a non-activating panel. It takes keyboard focus only for the custom-minutes field.

**Code:** [`StudyHourglass/FloatingPanel.swift`](https://github.com/MegersaLeliso/StudyHourglass/blob/main/StudyHourglass/FloatingPanel.swift)

</details>

<details>
<summary>A monitor is unplugged</summary>

**Risk:** the timer is stranded off screen.

**Guard:** if its position isn't visible on any display, the timer docks to a visible edge.

**Code:** [`StudyHourglass/FloatingPanel.swift`](https://github.com/MegersaLeliso/StudyHourglass/blob/main/StudyHourglass/FloatingPanel.swift)

</details>

<details>
<summary>Someone types 1:75</summary>

**Risk:** a nonsense length starts a wrong session.

**Guard:** only valid lengths up to 24 hours are accepted.

**Code:** [`StudyHourglass/TimerModel.swift`](https://github.com/MegersaLeliso/StudyHourglass/blob/main/StudyHourglass/TimerModel.swift)

</details>

### Known gaps

- No automated tests yet. The timer logic takes a date as input, so it can be tested without waiting.
- An older hourglass drawing is still in the repo but unused.

### Timer states

![Four states of the timer pill: paused at 18:42; the same pill with hover controls; a long session showing 01:06:55; and 00:00 glowing red and amber while the alarm is active](../../assets/projects/studyhourglass/states.png)
