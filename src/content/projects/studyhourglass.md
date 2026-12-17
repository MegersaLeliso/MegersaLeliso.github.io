---
title: StudyHourglass
category: Software Engineering
order: 4
summary: A native macOS menu bar app in Swift and SwiftUI. A compact countdown pill floats above every app and full-screen window, then interrupts you clearly when the session ends, with a looping chime and an alert card that stay until you respond.
role: Solo developer
timeline: November 2026
stack: [Swift, SwiftUI, AppKit (NSPanel), Observation, UserNotifications]
cover: ../../assets/projects/studyhourglass/scene-desktop.png
coverAlt: A macOS desktop with the StudyHourglass pill at 18:42 floating top right with its hover controls (play, reset, duration), and the menu bar popover open with Start and Reset, duration presets, a custom minutes field, an Alarm sound toggle and widget size controls
links:
  - label: Source on GitHub
    href: https://github.com/MegersaLeliso/StudyHourglass
---

*The floating pill with its hover controls, and the menu bar popover. Composed from the app's own SwiftUI views on a placeholder desktop (see [how these images were made](#how-these-images-were-made)).*

## Overview

When I study with a phone timer, I either check it constantly or miss it entirely. **StudyHourglass** is the timer I wanted instead: a small, numbers-only pill that sits on top of whatever I'm working in, including full-screen apps, and stays out of the way until time is up. Then it is deliberately hard to ignore.

- **Always-on-top pill** showing `MM:SS`, or `HH:MM:SS` for sessions of an hour or more
- **Drag it anywhere, resize it from 0.6× to 2.5×** (corner grip, trackpad pinch or ⌘-scroll); position and size are remembered
- **Hover controls** under the pill: Play/Pause, Reset, and a duration menu (1, 25, 30, 60 minutes, or custom as `90` or `1:30`)
- **A "Time's Up!" alarm that waits for you:** a centered card on the screen your pointer is on, a chime every 2 seconds, a flashing pill and a Notification Center banner, all until you dismiss or restart
- **Menu bar app** with no Dock icon; the menu bar shows the live countdown

It's about 1,000 lines of Swift across five files that the app actually uses (`HourglassView.swift`, an earlier animated-hourglass renderer, is kept in the repo but not used by the current UI).

## Walkthrough

![Four states of the timer pill: paused at 18:42; the same pill with hover controls for play, reset and duration; a 1 hour 30 minute session showing 01:06:55 in HH:MM:SS; and 00:00 glowing red and amber while the alarm is active](../../assets/projects/studyhourglass/states.png)

*The pill's states, rendered from `ContentView` at 220% size. Long sessions keep the `HH:MM:SS` layout for the whole countdown, so the pill never changes width halfway through.*

![The Time's Up alert: a dark card centered over the desktop with an amber alarm clock icon, the heading Time's Up!, the line Your 25-minute study session is complete, and Restart and Dismiss buttons, while the pill in the corner glows red and amber at 00:00](../../assets/projects/studyhourglass/scene-alarm.png)

*At 00:00, the card appears above every other window. Return or Esc dismisses it, and R restarts the same session.*

## Under the hood

### A window that floats but never steals focus

The pill is a borderless `NSPanel`, configured so it behaves like part of the desktop rather than an app window:

```swift
styleMask: [.borderless, .nonactivatingPanel],
...
level = .floating
isFloatingPanel = true
collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
backgroundColor = .clear
isOpaque = false
hasShadow = false   // the pill draws its own edge; the rest of the window is clear
isMovableByWindowBackground = true
hidesOnDeactivate = false
becomesKeyOnlyIfNeeded = true   // only becomes key for the custom-minutes text field
```

`.nonactivatingPanel` means clicking Play doesn't pull focus away from the editor I'm typing in. `.canJoinAllSpaces` and `.fullScreenAuxiliary` keep it visible on every desktop and over full-screen apps. The panel only becomes key for the one place that needs typing, the custom-duration field. Everything outside the pill and its controls is transparent and click-through. The alarm card uses a separate panel at `.modalPanel` level, placed on the screen that contains the mouse pointer.

### Time from the clock, not from ticks

`TimerModel` (an `@Observable` class) never counts down by subtracting one per tick. It stores the time accumulated before the last pause plus the `Date` the current run started, and derives everything from the wall clock:

```swift
func elapsed(at date: Date = .now) -> TimeInterval {
    var total = accumulated
    if let runStart { total += date.timeIntervalSince(runStart) }
    return min(max(total, 0), duration)
}
```

A 200 ms task only *refreshes* the display. If the Mac is busy, or the app is briefly suspended, the countdown can't drift: the next refresh simply reads the correct time. Pause folds the running interval into `accumulated`, and Resume starts a new interval.

### Crisp at every size

Resizing never uses `scaleEffect`, which would scale a bitmap and blur the digits. A `WidgetLayout` object derives every dimension (font size, corner radius, button size, window size) from one `scale` value, so SwiftUI re-lays out real text at each size. The pill's width is computed from the monospaced digit width, about 0.62 em per character, for `MM:SS` or `HH:MM:SS`. The resize grip, pinch (`magnify(with:)`) and ⌘-scroll all funnel into one `setScale(_:anchor:)`, which keeps the pill's top-left corner or its center fixed on screen, depending on the gesture.

### Small details that make it trustworthy

- **Input parsing:** `TimerModel.parseMinutes()` accepts `45`, `12.5`, `90 min` or `1:05`, rejects `1:5` and `1:75`, and caps sessions at 24 hours.
- **Remembered, but safe:** position and size are saved in `UserDefaults`. On launch, if the saved position isn't visible on any connected screen (for example, after unplugging a monitor), the pill docks itself to the right edge instead of opening off-screen.
- **Respectful sound:** the chime uses the built-in **Glass** sound with **Hero** as a fallback. Turning off "Alarm sound" silences an alarm that's already ringing.

## Next steps

- **Tests for `TimerModel`.** Its parsing and formatting are pure functions, and `elapsed(at:)` takes a date, so the timer logic can be unit-tested without waiting in real time.
- **Session history.** Recording finished sessions would show study time per day, which is the natural next feature for a study timer.
- **Remove the unused renderer.** `HourglassView.swift` is no longer used by the UI and could move to a branch.

## How these images were made

No Mac desktop was captured. I compiled the app's own SwiftUI views (`ContentView`, `AlarmView` and the menu bar popover) with `swiftc` into a small offscreen render harness, which set the timer to fixed demo states such as paused at 18:42 or finished at 00:00. The harness exposed those state properties and spelled `@State` without its macro, because the command-line toolchain lacks SwiftUI's macro plugin. The rendering code itself was unchanged. The resulting 2× renders were placed on a plain gradient "desktop" with an abstract placeholder window. StudyHourglass is a macOS-only app, so there is no phone view.
