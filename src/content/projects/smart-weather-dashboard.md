---
title: Smart Weather Dashboard
category: Software Engineering
order: 1
summary: "Themes itself to the sky over the city you search, not the clock on your wall."
role: Solo developer
timeline: July 2026 – Present
stack: [Node.js, Express, EJS, PostgreSQL, Three.js, MapLibre GL JS]
cover: ../../assets/projects/smart-weather-dashboard/themes-triptych.png
coverAlt: The dashboard in its day, sunset and night themes for Tokyo, Addis Ababa and New York
links:
  - label: Live demo
    href: https://smart-weather-app-2ktj.onrender.com
  - label: Code
    href: https://github.com/MegersaLeliso/Smart-weather-app
brief:
  metrics:
    - { value: "3", label: "sky themes" }
    - { value: "20 min", label: "forecast cache" }
    - { value: "12 h", label: "look-ahead for sudden shifts" }
    - { value: "4", label: "optional database tables" }
  pipeline:
    - { stage: "Search", detail: "City name or coordinates" }
    - { stage: "Geocode", detail: "Picks the right Springfield", exit: "Not found: asks you to check the spelling" }
    - { stage: "Forecast", detail: "Cache first, then Open-Meteo", exit: "API down: a message, not a crash" }
    - { stage: "Theme", detail: "Uses the city's own sunrise and sunset" }
    - { stage: "Render", detail: "Server-side HTML", exit: "No database: saved sections hide" }
  decisions:
    - { label: Hard part, text: "Knowing whether it's day, sunset or night somewhere else." }
    - { label: Key decision, text: "The database is optional. Weather still loads without it." }
    - { label: Trade-off, text: "Saved cities are shared by everyone, because there are no accounts yet." }
  coverCaption: "The same app at one moment: Tokyo at midday, Addis Ababa after sunrise, New York at night."
---

### How the theme is chosen

Every time is compared in the searched city's own time zone.

| In the searched city | Theme |
| :-- | :-- |
| The sun is down, per Open-Meteo | **Night** |
| Less than 1 hour after sunrise | **Sunset** |
| Less than 1.5 hours before sunset | **Sunset** |
| Any other daylight hour | **Day** |

### Failure modes

Each drawer is one way this could go wrong, and what stops it.

<details>
<summary>PostgreSQL goes down</summary>

**Risk:** a missing cache or history table takes the whole page with it.

**Guard:** every database call made while loading a page goes through `safeDb()`, which logs the error and returns a fallback. The template hides the sections it has no data for.

**Code:** [`routes/weather.js`](https://github.com/MegersaLeliso/Smart-weather-app/blob/main/routes/weather.js)

</details>

<details>
<summary>Two people search the same city</summary>

**Risk:** slightly different coordinates cause duplicate API calls.

**Guard:** cache keys are rounded to two decimals, about 1 km, so nearby searches share one row for 20 minutes.

**Code:** [`models/weatherCache.js`](https://github.com/MegersaLeliso/Smart-weather-app/blob/main/models/weatherCache.js)

</details>

<details>
<summary>A form redirect points at another site</summary>

**Risk:** an open redirect that sends a visitor somewhere hostile.

**Guard:** `safeReturnTo()` only accepts local paths. Anything else goes to the home page.

**Code:** [`routes/weather.js`](https://github.com/MegersaLeliso/Smart-weather-app/blob/main/routes/weather.js)

</details>

### Known gaps

- No automated tests yet. The theme, shift and suitability rules are the first candidates.
- The demo runs on free hosting, so the first request after a quiet spell can take 30 to 60 seconds.

### Request flow

![Request flow from the browser through Express to Open-Meteo and PostgreSQL](../../assets/projects/smart-weather-dashboard/architecture.svg)
