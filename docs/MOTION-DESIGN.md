# Interaction motion

The site uses the system font and shared motion settings in `assets/css/studio.css`. The first implementation was reviewed on November 16, 2026. Navigation and interaction details below reflect the December 19 revision.

## References and decisions

- [DesignBookmark Motion](https://designbookmark.com/motion): the Navigation examples, including Tab pill and Smooth tab, informed the continuous selection surface. The existing text navigation remains visible and keeps its original labels.
- The [Bencho Tab bar](https://bencho.dev/blocks/tab-bar) inspired the shared selection indicator. Desktop navigation uses a sliding underline. Project filters use a filled segment.
- [Motion animation guide](https://motion.dev/docs/react-animation): entrance, exit, and interrupted transitions informed the panel lifecycle. Implementation uses native browser animations rather than adding React or an animation dependency to Jekyll.

These are design references. The implementation is original site code; no component source, fonts, or external runtime was copied or loaded.

## Behavior

| Interaction | Response |
| --- | --- |
| Desktop navigation | A thin underline follows the pointer or keyboard focus, then returns to the current page. |
| Project filters | On Projects a pill slides to the selected segment of the filter control; the blog's category filter keeps its underline, including wrapped rows. Visible cards move from their previous positions; newly visible cards fade in over a 6px displacement. |
| Search and wallpaper dialogs | A 240ms entrance and 140ms exit, with small translation and scale. Native dialog focus containment and Escape remain supported. |
| Mobile navigation | The menu opens below its button with a small scale and vertical offset. It leaves the document in place. Escape closes it immediately and restores focus. |
| Theme button | Sun and moon exchange through opacity, rotation, and scale. |
| Buttons | Brief uniform press scaling, with hover treatments restricted to a fine pointer. |

The motion tokens in `assets/css/studio.css` are `--motion-fast: 140ms`, `--motion-standard: 240ms`, and `--motion-ease: cubic-bezier(.22, 1, .36, 1)`. Keep duration tokens in milliseconds because `studio.js` reads the numeric standard duration.

`assets/js/studio.js` owns interruptible Web Animations API transitions. It measures the current visual position before redirecting a running transition, cancels stale callbacks, and applies the final semantic state independently of decorative motion. Filter results and their live status update immediately. Offscreen cards do not animate.

Reduced motion disables CSS transitions and press transforms, skips new browser animations, and settles any running browser animations when the preference changes. Browsers without `Element.animate` apply states immediately. Content is never hidden behind a scroll reveal, and video previews still require an explicit Play action.

## Validation

- Jekyll build and the site checker: 16 HTML pages, 14 required routes, local links/fragments, and search indexes.
- al-folio override audit: all three layout overrides remain acknowledged; no gems or layout files changed in this revision.
- Existing wallpaper unit suite: all 13 checks passed.
- Ego Chromium browser checks: desktop 1440px and mobile 390px, light/dark screenshots, navigation highlight alignment, search and keyboard focus return, wallpaper controls, theme switching, mobile menu, all six project filters, and repeated rapid selection.
- Edge cases: interrupted dialog close/reopen, native close followed by immediate reopen, repeated menu toggles, reduced motion at load and while an animation is running, and filter underline alignment at 320px with wrapped buttons.

Browser checks are local Chromium observations, not cross-browser or production performance measurements. The 930px reading area, content, routes, media framing, and static page navigation remain unchanged.

## Details layer — November 19, 2026

A second pass adds personality without decoration for its own sake. The language is a quiet instrument readout: monospace annotations, hairlines, a reticle and a kinematic arm, all drawn from the owner's work in sensing and manipulation. Everything is original site code with no new dependency, font or CDN.

| Interaction | Response |
| --- | --- |
| First page of a visit | The introduction and portrait arrive together over 420ms. The research vision follows 70ms later. `harry-intro` in session storage limits this to the first page. The scenery settles separately, and the intro attribute clears after 900ms. |
| Theme toggle | The new palette expands from the button over 240ms when View Transitions are available. A keyboard shortcut or reduced motion applies the new theme immediately. |
| Portrait (pointer only) | Two marks move along the image edges. A small label gives the normalized pointer coordinates. |
| Project imagery | On Projects, hovering over a picture reveals measured project facts. Hovering over Quick look enlarges its background over 140 ms. The 44px target stays fixed. Reduced motion disables the transform. |
| Quick look | The dialog follows the current project filters. Buttons advance the images and arrow keys change the selection immediately. Horizontal drags follow the finger. A 100ms velocity projection determines whether to advance or return. The critically damped spring starts from the release velocity and can be interrupted. Vertical scrolling and pinch zoom stay native. Reduced motion preserves swipes with an immediate change on release. |
| Section headings | Supporting dates and counts share the heading baseline on wide screens. No separate entry effect runs on the heading. |
| Timeline | Lines draw from left to right once in view, then labels fade in. Hovering an appointment (or focusing a link inside it) highlights its bar and dims the rest; the pointer shows a date scrubber over the axis, which scrolling clears. |
| Homepage section navigator | A single pill follows the section in view. The material appears when the links pin above other content. |
| Long pages | A 2px reading-progress line follows the scroll position (CSS `scroll()` timeline, or a passive listener where unsupported or with reduced motion). |
| Feedback | Copy actions show a toast in the top layer (manual popover) and announce the message through a separate polite live region. |
| 404 page | A planar three-link arm solves inverse kinematics (FABRIK) toward the pointer and reports its joint angles. After 2.6s without input its target drifts along a slow figure eight; out-of-reach targets turn amber. The loop stops while the stage is off screen or the tab is hidden. |

Reduced motion skips the introduction, reveals, theme transition, idle drift and easing. Navigation, timeline labels and all controls stay available.

### Validation

- Jekyll build and `scripts/check_site.py`: 16 HTML pages, 14 required routes, all local links and search indexes.
- Existing unit suites: wallpaper 13/13, glass 13/13, carousel 11/11. `scripts/check_portfolio_flows.cjs`: 7/7.
- `scripts/check_browser.cjs`: the search check now expects navigation links followed by commands, and the theme check waits one frame for the View Transition.
- Scripted Chromium checks: command ranking and keyboard movement across links and buttons, copy with clipboard and toast, `?` and Escape, `T`, shortcuts ignored while typing, `G` then `P`, reading progress at half scroll, section anchors, the 404 arm in and out of reach, the first-visit sequence and its single play per session, reduced motion, no JavaScript, and touch emulation (no tracker, readout, scrubber, lit surface or shortcut hints).

## Light — November 19, 2026

The background light was rebuilt around Apple's published guidance: [Human Interface Guidelines: Motion](https://developer.apple.com/design/human-interface-guidelines/motion), [Materials](https://developer.apple.com/design/human-interface-guidelines/materials) (Liquid Glass) and the [Liquid Glass announcement](https://www.apple.com/newsroom/2025/06/apple-introduces-a-delightful-and-elegant-new-software-design/) of June 2025. The guidance is paraphrased below; the implementation is original site code.

| Guidance | Applied here |
| --- | --- |
| Motion should support the experience, not overshadow it. | Only light moves. The reading panels carry a soft pool and one glossy sheen; reading pages use 72% strength, and the sheen is strongest only when a low sun would rake the glass. |
| Give people a stationary frame of reference; avoid motion at the edges of the view. | The photograph no longer pans or zooms. The margins change only in luminance. |
| Avoid sustained oscillation, especially around 0.2 Hz. | The 8–15s back-and-forth sweeps are gone. Each layer breathes and drifts on its own 30–75s period per axis (full cycles of 30–150s), with amplitudes of at most 2.4%. Every cycle divides one hour, so the composite repeats at most hourly and the clock phase stays continuous across its hourly wrap. |
| Motion should be realistic and follow expectations. | One sun, interpolated from Apple's own solar samples for these frames (`apple-solar.json`), lights everything. The camera looks up the coast, so sunrise light enters from the land on the right and sunset light from the ocean on the left; midday light is diffuse. Previewing a time moves the sun with a 1.4s glide. |
| Liquid Glass belongs to the control layer, reflects its surroundings, shows specular highlights that react to movement, and should be used sparingly. | The header, pinned section navigator and project toolbar share a specular edge. It reflects the sky's hue, has sun-tinted light just beneath it, and leans toward a nearby mouse or pen. Content panels keep a standard material with a still 1px top highlight. |
| Make motion optional. | The wallpaper switch is now **Animate light**. Reduced motion keeps the light visible and completely still, with no pointer response. Reduced transparency, increased contrast and forced colors remove the light layers. |

Two further details follow Apple's habits rather than a specific rule. The inline head script sets `--ambient-t` from the clock and every light animation uses it as a negative delay, so the light continues across navigation instead of restarting (measured phase error 0.04s between Home and About). And like macOS Sonoma's aerial wallpaper, which moves on the lock screen and comes to rest on the desktop, the scenery settles into place once, on the first page of a visit, then holds still while you read.

`light.js` writes the sun's custom properties only when they change, refreshes every five minutes in automatic mode and immediately when the previewed time changes, never installs a scroll listener, and runs a frame loop only while the pointer response settles. CSS registers the sun properties with `@property` so changes glide; the first values apply without a transition.

### Validation

- `scripts/check_light.cjs` (7 tests): sun direction at sunrise, sunset, midday, dawn and night; westward motion through the day; instant first values; previews override the clock and unchanged values are not rewritten; one slow timer only in automatic mode, cancelled while hidden; the specular edge on the sun's side; pointer response only with a fine pointer and motion allowed.
- `scripts/check_browser.cjs` now expects the photograph to stay still while the sky light and both reflection layers move; every still mode (motion off, reduced motion, high contrast, solid background, hidden tab) keeps all four layers still. 43/43 checks pass.
- Captures at 06:00, 12:00, 18:00 and 22:00 in both themes on the homepage, Projects, a post and a 390px phone; reduced motion shows the light with no running animation.

## Research interests and typography

The desktop layout pairs a list of interests with one illustration at a fixed position in the right column. The overview previews images on pointer entry or keyboard focus without changing the address. Selecting the title or its question opens the details and changes the URL fragment. A second activation or All topics restores the overview. Related links move focus to the destination heading. The figure stays aligned as the length of the text changes.

Only deliberate changes of illustration crossfade, over 220 ms. Heading positions and descriptions settle over 240 ms. New input interrupts those movements. On phones each summary has a thumbnail and the selected topic displays its larger figure above the text. Reduced motion makes changes immediate. The initial render, browser history and links still work without animation.

The typography takes cues from the [Mac overview](https://www.apple.com/mac/) and [Apple Machine Learning Research](https://machinelearning.apple.com/). The site uses locally available system faces with optical sizing. The display scale, body text and labels are defined in `assets/css/studio.css`. The homepage name has its own size in `assets/css/home-work.css`. Body text uses 17 px type with approximately 25 px line spacing at the default browser font size.

## Review pass — November 19, 2026

A full review of this revision fixed the following: the timeline axis and prelude are derived from the data (a 2028 date or build no longer overflows the chart); light periods now divide one hour so the clock phase survives its hourly wrap; inactive research cards no longer dim their text below WCAG AA; reading-time text no longer uses reduced opacity (now at least 4.5:1); the toolbar edge reads layout once per frame instead of forcing it; switching motion off returns reflections and the edge to rest; keyboard focus keeps its timeline highlight when the pointer passes; the 404 arm's idle drift actually starts and pauses off screen; the tracking readout hides on portraits too narrow to hold it. CI now runs the wallpaper, light, glass and carousel unit suites before deploying.

## Projects archive — November 21, 2026

The Projects page and case studies were reorganised around the archive's own structure: years, what each picture shows, and how the projects relate.

| Element | Behavior |
| --- | --- |
| Index | Index expands beside the breadcrumb on desktop and mobile. It lists each project by year with a cover thumbnail and media type or Ongoing. A filter dims the rows it hides, and a year whose rows are all hidden dims its label. |
| Toolbar | A translucent bar holds filters, search, result count and layout. Separate indicators follow the area and view choices. Visible pictures move to their new positions when the view changes. The toolbar stays 10px below the top of the window on wide screens and scrolls with the page on phones. |
| Year sections | Each year has a heading and a live count. A year with no match is hidden in the same pass that moves the cards, so the reflow animates once. |
| Cards | A kicker with year, category and Ongoing; an evidence label on the image; topic chips that search in place and bring the toolbar into view when it is off screen; the case-study arrow nudges 3px on hover. |
| Comparison | Compare opens in the same place as Index. Covers and years head the columns, and a swap control exchanges them. Changing the pair fades the table from 35% over 260 ms without moving it. |
| Case-study outline | At 1100px and wider the outline sits in the left column of the engineering-notes grid, stays in view while the text scrolls, and marks the section whose heading has passed the upper third of the window, or the last section at the end of the page (the same rule as the homepage navigator, using one passive scroll listener that reads layout once per frame). |
| Continuation | Related projects appear as thumbnail cards with descriptions; previous and next follow the archive order and skip a neighbour already shown as related. Thumbnails lean in on hover and the pager arrows nudge toward their direction. |
| Page transitions | The image morph now also starts from an index thumbnail or a related-project thumbnail, and a case study reached from another case study names its own hero. The picture that was pressed or focused wins; otherwise index thumbnails yield to the larger card images. |

With reduced motion there is no pill slide, card reflow, table fade, hover lean, arrow nudge or image morph; every state still applies at once. Reduced transparency and increased contrast give the toolbar and evidence labels solid surfaces, and forced colors outline the selected filter and layout instead of drawing the pill. Print hides the index, toolbar, comparison and evidence labels.

A section-link mark (`#`) that wrapped some case-study headings onto an empty second line now sits outside the text flow.

### Validation

- `scripts/check_site.py`: 16 HTML pages, 14 required routes, 1643 local links and fragments, 16 search indexes.
- Unit suites: wallpaper 13/13, light 8/8, glass 13/13, carousel 11/11.
- `scripts/check_portfolio_flows.cjs` 7/7 (comparison links, Back/Forward, closing the comparison, no-JS); `scripts/check_browser.cjs` 43/43, including project filtering, the manual video preview and 320px overflow on every project page.
- Scripted Chromium checks: the Software filter hides 2025 and 2024 and dims four index rows; a YOLOv8 chip searches in place and scrolls the toolbar into view; the toolbar sticks at 10px; swapping the comparison updates the URL, headings and covers and keeps the table inside its panel; the Hyadex outline marks no section at the top, the third section mid-page and the last at the end; without JavaScript all six cards and three years show and the controls stay hidden.
- Captures at 1440px and 390px in both themes, in cards and list layouts, with the comparison open, and on long and short case studies.

