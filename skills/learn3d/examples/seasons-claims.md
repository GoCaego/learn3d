---
lesson: "0001"
title: "Why Summer Isn't About Distance"
checked_by: "independent pass 2026-10-30 (fresh subagent; 29 fetches)"
checked_on: "2026-10-30"
---

# Fact check · Lesson 01 — Why Summer Isn't About Distance

Every factual claim the lesson makes, in words **or in geometry**, with the source
that backs it. Status is one of `verified`, `corrected`, `cut`, `simplified`.
`L3 facts 01 --check` fails on any row still `FILL` or `unverified`.

## Claims in the text, the part key and the narration

| # | Claim (as the lesson states it) | Where | Source (URL + what it says) | Status |
|---|---|---|---|---|
| 1 | Seasons are caused by the axial tilt, not Earth's distance from the Sun | One idea, pretest, narration | https://www.weather.gov/lmk/seasons — the tilt is what causes the seasons; https://starchild.gsfc.nasa.gov/docs/StarChild/questions/question53.html — at aphelion in July the northern half is tilted toward the Sun (source replaced: lmk alone does not dismiss distance) | corrected |
| 2 | Earth's axis is tilted about 23.4° | One idea, part key "axis", tour step 1, narration | https://science.nasa.gov/earth/facts/ — tilted 23.4 degrees (replaces the Helio page, which says "about 23") | corrected |
| 3 | Earth is closest to the Sun in early January, about 147 million km | Pretest pre2, part key "orbit", narration | https://science.nasa.gov/image-article/apod-2025-january-4-welcome-to-perihelion — perihelion 4 January, about 147 million km (old APOD URL redirects) | corrected |
| 4 | Earth is farthest in early July, about 152 million km | Pretest pre2, part key "orbit", narration | Same page as row 3 — aphelion 3 July, some 152 million km | verified |
| 5 | The distance gap is only about 3% | Pretest pre2, One idea, narration | Arithmetic from rows 3–4: (152.1 − 147.1) / 149.6 ≈ 3.3% (https://science.nasa.gov/earth/facts/) | verified |
| 6 | Sunlight reaching Earth in January is only about 7% stronger than in July | Part key "sun" | https://starchild.gsfc.nasa.gov/docs/StarChild/questions/question53.html — about 7% more intense than in July | verified |
| 7 | The axis keeps pointing the same way all year, toward Polaris | Part key "axis", tour step 5, narration | https://spaceplace.nasa.gov/seasons/ — the tilted axis always points in the same direction; https://en.wikipedia.org/wiki/Polaris — Polaris is the North Star, near the north celestial pole | corrected |
| 8 | Around the equinoxes the noon Sun is overhead at the equator | Part key "equator" | https://www.weather.gov/twc/Astronomical_Seasons — the sun is directly overhead at noon on the two equinoxes | verified |
| 9 | At the equinoxes day and night are close to 12 hours across almost all of Earth | Part key "sep", narration | https://www.weather.gov/twc/Astronomical_Seasons — 12 h 6.5 min at the equator to 12 h 16 min at 60° (was "everywhere": softened, the poles differ) | corrected |
| 10 | Solstice and equinox dates: ~20 March, ~20–21 June, ~22–23 September, ~21–22 December | Part key jun/sep/dec/mar | https://www.weather.gov/twc/Astronomical_Seasons — 2026: 20 Mar, 21 Jun, 22 Sep, 21 Dec; ranges cover other years and time zones | verified |
| 11 | The North Pole stays in sunlight all day around the June solstice | Tour step 3, narration | https://oceanexplorer.noaa.gov/explorations/05arctic/logs/july22/july22.html — the sun is always above the horizon at the North Pole in summer | corrected |
| 12 | The tilted half also gets longer days (June solstice = longest day in the north, December = shortest) | Recall r1, Explain ex1, part keys jun/dec, narration | https://en.wikipedia.org/wiki/June_solstice — the day with the longest period of daylight in the Northern Hemisphere | corrected |
| 13 | The real Sun is about 109 times wider than Earth | Explore screen note | https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html — Sun/Earth radius ratio 109.2 (the NASA Sun facts page cited before says "about 100": source replaced) | corrected |
| 14 | Earth is about 11,700 Earth-widths from the Sun | Explore screen note | Arithmetic: 150 million km / 12,756 km ≈ 11,760 (https://science.nasa.gov/earth/facts/) | verified |
| 15 | Madrid and Philadelphia are at about 40°N | Part key "you" | https://en.wikipedia.org/wiki/Madrid — 40.4169°N; https://en.wikipedia.org/wiki/Philadelphia — 39.9528°N | verified |
| 16 | A low Sun's light also passes through more air, which weakens it a little more | Change it note | https://en.wikipedia.org/wiki/Effect_of_Sun_angle_on_climate — low-angle light travels farther through the atmosphere | corrected |
| 17 | Earth's orbit is almost a circle | Part key "orbit" | https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html — orbital eccentricity 0.0167 | verified |
| 18 | The Sun is about 150 million km away | Check q1 | https://science.nasa.gov/earth/facts/ — about 150 million kilometers | verified |
| 19 | With no tilt the seasons would almost vanish | Check q2 | https://spaceplace.nasa.gov/seasons/ — seasons happen because of the tilt; remaining distance change is ~3% (row 5) | verified |
| 20 | March equinox: spring starts in the north, autumn in the south | Part key "mar" | https://www.weather.gov/twc/Astronomical_Seasons — the March equinox begins astronomical spring in the Northern Hemisphere | verified |
| 21 | Earth spins once a day | Part key "earth" | https://science.nasa.gov/earth/facts/ — rotation 23.9 h; the solar day is 24 h (fine as worded) | simplified |
| 22 | "A question many people get wrong" | Narration opening | Was "almost everyone": softened per independent pass | corrected |

## What the 3D models assert

| # | Model fact | View | Source | Status |
|---|---|---|---|---|
| 1 | Axis drawn at 23.4°, same direction at every orbit position | explore, tour, build | Rows 2 + 7; code checked by the independent pass (rotation.z on the tilt group, identical Earths) | verified |
| 2 | Earth travels counter-clockwise seen from above the North Pole (June → September → December → March) | build arrows, explore animation, tour | https://en.wikipedia.org/wiki/Earth%27s_orbit — counterclockwise viewed from above the Northern Hemisphere; tour now always moves forward in time, even on Back | corrected |
| 3 | June solstice = north end leans toward the Sun; December = leans away; equinoxes 90° between | tour, build slots | https://www.weather.gov/twc/Astronomical_Seasons | verified |
| 4 | Earth spins counter-clockwise seen from above the North Pole (west to east) | explore animation | https://en.wikipedia.org/wiki/Earth%27s_orbit — rotates counterclockwise seen from above the north | corrected |
| 5 | Lit area = beam width / sin(Sun height); light per m² = sin(Sun height) of overhead | change readout | https://www.pveducation.org/pvcdrom/properties-of-sunlight/arbitrary-orientation-and-tilt — incident power follows the cosine of the angle to the surface normal (sin of elevation for flat ground); beam box lengthened so it meets the ground below 23° | verified |
| 6 | Noon Sun height at 40°N ≈ 73° in June and ≈ 27° in December | change buttons, narration | https://arxiv.org/pdf/1109.4957 — h_max = 90° − φ + δ; 90 − 40 ± 23.44 = 73.4° / 26.6° | corrected |
| 7 | "Less than half": sin 26.6° / sin 73.4° ≈ 0.47 | narration | Arithmetic from row 6 | verified |
| 8 | Sizes and distances are not to scale (said on the page) | explore, tour, build | Rows 13–14 | verified |

## Simplifications the learner is told about

| What is simplified | Why | Said where on the page |
|---|---|---|
| Sun and Earth sizes and distance not to scale | At true scale Earth would be invisible | Explore screen note |
| Atmosphere ignored in the sunlight-angle model | The lesson is about geometry; air only adds to the effect | Change it note |
| Earth's texture is a stylised globe, not a map | Continents don't carry the idea | Not stated: decorative only |
