# Interaction motion

Shared motion settings live in `assets/css/studio.css`. The first implementation was reviewed on November 16, 2026. Navigation and interaction details below reflect the December 24 revision, whose look is described under [Visual design](#visual-design--december-24-2026).

## References and decisions

- [DesignBookmark Motion](https://designbookmark.com/motion): the Navigation examples, including Tab pill and Smooth tab, informed the continuous selection surface. The existing text navigation remains visible and keeps its original labels.
- The [Bencho Tab bar](https://bencho.dev/blocks/tab-bar) inspired the shared selection indicator. Desktop navigation and project filters use a filled segment; the blog filter uses an underline.
- [Motion animation guide](https://motion.dev/docs/react-animation): entrance, exit, and interrupted transitions informed the panel lifecycle. Implementation uses native browser animations rather than adding React or an animation dependency to Jekyll.

These are design references. The implementation is original site code; no component source, fonts, or external runtime was copied or loaded.

## Behavior

| Interaction | Response |
| --- | --- |
| Desktop navigation | A soft pill follows the pointer or keyboard focus, then returns to the current page. |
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
| First page of a visit | The introduction and portrait arrive together over 640ms. `harry-intro` in session storage limits this to the first page. The scenery settles separately, and the intro attribute clears after 900ms. |
| Theme toggle | The new palette expands from the button over 240ms when View Transitions are available. A keyboard shortcut or reduced motion applies the new theme immediately. |
| Portrait (pointer only) | Two marks move along the image edges. A small label gives the normalized pointer coordinates. |
| Project imagery | On Projects, hovering over a picture reveals measured project facts. Hovering over Quick look enlarges its background over 140 ms. The 44px target stays fixed. Reduced motion disables the transform. |
| Quick look | The dialog follows the current project filters. Buttons advance the images and arrow keys change the selection immediately. Horizontal drags follow the finger. A 100ms velocity projection determines whether to advance or return. The critically damped spring starts from the release velocity and can be interrupted. Vertical scrolling and pinch zoom stay native. Reduced motion preserves swipes with an immediate change on release. |
| Section headings | A link to the full record shares the heading baseline. No separate entry effect runs on the heading. |
| Timeline | Lines draw from left to right once in view, then labels fade in. Hovering an appointment (or focusing a link inside it) highlights its bar and dims the rest; the pointer shows a date scrubber over the axis, which scrolling clears. |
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
| Liquid Glass belongs to the control layer, reflects its surroundings, shows specular highlights that react to movement, and should be used sparingly. | The header and the project toolbar share a specular edge. It reflects the sky's hue, has sun-tinted light just beneath it, and leans toward a nearby mouse or pen. Content panels keep a standard material with a still 1px top highlight. |
| Make motion optional. | The wallpaper switch is now **Animate light**. Reduced motion keeps the light visible and completely still, with no pointer response. Reduced transparency, increased contrast and forced colors remove the light layers. |

Two further details follow Apple's habits rather than a specific rule. The inline head script sets `--ambient-t` from the clock and every light animation uses it as a negative delay, so the light continues across navigation instead of restarting (measured phase error 0.04s between Home and About). And like macOS Sonoma's aerial wallpaper, which moves on the lock screen and comes to rest on the desktop, the scenery settles into place once, on the first page of a visit, then holds still while you read.

`light.js` writes the sun's custom properties only when they change, refreshes every five minutes in automatic mode and immediately when the previewed time changes, never installs a scroll listener, and runs a frame loop only while the pointer response settles. CSS registers the sun properties with `@property` so changes glide; the first values apply without a transition.

### Validation

- `scripts/check_light.cjs` (7 tests): sun direction at sunrise, sunset, midday, dawn and night; westward motion through the day; instant first values; previews override the clock and unchanged values are not rewritten; one slow timer only in automatic mode, cancelled while hidden; the specular edge on the sun's side; pointer response only with a fine pointer and motion allowed.
- `scripts/check_browser.cjs` now expects the photograph to stay still while the sky light and both reflection layers move; every still mode (motion off, reduced motion, high contrast, solid background, hidden tab) keeps all four layers still. 43/43 checks pass.
- Captures at 06:00, 12:00, 18:00 and 22:00 in both themes on the homepage, Projects, a post and a 390px phone; reduced motion shows the light with no running animation.

## Research interests and typography

The interests became [research directions](#research-directions--december-24-2026) on December 24, 2026, four at first and three a day later.

The first typography took cues from the [Mac overview](https://www.apple.com/mac/) and [Apple Machine Learning Research](https://machinelearning.apple.com/) and used the system faces; since December 24 the site is set in Geist. The display scale, body text and labels are defined in `assets/css/studio.css`. The homepage name has its own size in `assets/css/home-work.css`. Body text uses 17 px type with 26 px line spacing at the default browser font size.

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
| Case-study outline | At 1100px and wider the outline sits in the left column of the engineering-notes grid, stays in view while the text scrolls, and marks the section whose heading has passed the upper third of the window, or the last section at the end of the page (one passive scroll listener reads the layout once per frame). |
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

## Visual design — December 24, 2026

This version aims for a more refined, premium look, with Apple's and OpenAI's sites as references. From both come large medium-weight headings, one typeface, pills with a single dark primary action, gray plates in place of outlined boxes, and very little color. Content, routes and the 930px text column are unchanged. The implementation is original site code; the typeface is the only addition.

| Element | Treatment |
| --- | --- |
| Type | Geist sets headings, text and controls. It is one 28 KB variable file served from `assets/fonts/` with its license. Tracking follows size, from about −.04em on display text to −.006em on labels, and no pair of letters touches. Two resized Arial faces hold the layout while the font loads. |
| Color | One ink, one gray and one link blue. The timeline is the only other interface color. |
| Sky | Every page opens under the Big Sur photograph, which dissolves into plain paper through an eased gradient before the reading starts. On the light theme the darker hours are exposed like a high-key print; on the dark theme the paper is black. |
| Text on the sky | Secondary text uses `--on-sky` and `--on-sky-large`, which keep 4.5:1 (3:1 from 24px up) against the photograph at every hour. |
| Plates | The timeline, writing cards, engineering notes, related projects and footer sit on `--plate`. A picture inside a plate uses a smaller, concentric corner. |
| Width | Text keeps to 930px. On wide screens the stages of the Research page, the timeline and the writing cards reach up to 96px past it (`--bleed`). |
| Research vision | The question is set as a heading, with its example beside it in the size of an introduction. Since December 25 both are [behind a cup](#the-cup--december-25-2026). |
| Page load | Safari styles a page once before its stylesheets apply, so links, buttons and timeline bars used to fade in from the browser's defaults. The inline head script marks the page `data-loading`, which holds transitions until two frames after the document is ready. |
| Controls | Buttons, filters and tags are pills. One dark button leads a group; the others are light. The Projects toolbar and the mobile menu are the only glass. |

### Validation

- `scripts/check_browser.cjs` 54/54. It gained a check of the text over the sky (`AUDIT_CHECKS=contrast`): with the glyphs hidden, it reads the pixels behind every line near the top of eight page types, at eight times of day, in both themes and at 1440px and 390px. The lowest readings are 4.52:1 for small text and 3.16:1 for large text and breadcrumb separators.
- `scripts/check_portfolio_flows.cjs` 9/9. Unit suites: wallpaper 13/13, light 8/8, glass 13/13 (its last test now measures the text colors on paper and on plates), carousel 11/11. `scripts/check_site.py`: 16 HTML pages, 14 required routes, 1830 local links and fragments, 16 search indexes. The three layout overrides are acknowledged.
- Letter spacing: for all text from 20px up at 1440px, the smallest gap between two neighbouring letters is .008em.
- Safari's engine: fifteen views of the homepage, Projects, About, Research, CV, a post and a case study, rendered with the system WebKit in both themes, with no script errors or horizontal overflow. Backdrop blur does not appear in those captures, so it was judged in Chromium. Firefox was not tested.
- Load, as the median of five local runs on an emulated 10 Mbit/s link with 60ms latency: largest contentful paint 372ms on a 2x desktop (636ms before) and 276ms on a 3x phone (272ms before), without layout shift. Transfer grew from 649 to 709 KB and from 454 to 480 KB: the font, and on the desktop a larger portrait.
- Captures at 1440px, 820px and 390px in both themes, every dialog and panel, print from the dark theme, and a build dated May 2027 for the timeline.

## Handover — December 24, 2026

The owner found the generated picture under the research vision less refined than the rest of the page and asked for something visitors can use. The scene now acts out the text above it: take a cup from a robot's hand. Original code draws it live with WebGL2, without a library. [`scripts/handover/README.md`](../scripts/handover/README.md) explains how the hands, the grasps and the rule for letting go were made.

A second round on the same day made it more realistic. The owner had noticed that the water could not leave the cup: its surface was a flat disc that tilted by 11° at most and never reached the rim.

A third round took the glow out. The person's hand had been a cloud of blue points, with rings of light under every fingertip, which looked more like a toy than like a real scene. The hand is now a plain unglazed cast in the same studio light as the cup and the robot, and it fades out towards the elbow. Nothing in the picture gives off light any more.

A fourth round took the backdrop away. The scene had been a dark box in both themes, while the robot arm on the Research page stood on the page itself. The handover is transparent now too, and stands on the same gray plate. It has two sets of lamps: a bright room, reflected by the robot and the water, on the light theme, and the soft lamps in the dark from before on the dark one. A change of theme changes the light within half a second.

The scene stood on the homepage at first. On December 25 it moved to the Research page, where it opened the vision, and the person's hand was made anew. See [pages and hands](#pages-and-hands--december-25-2026). Later that day it became something to find, [behind a cup](#the-cup--december-25-2026) at the end of the page.

| Situation | Response |
| --- | --- |
| Lift the cup | The load on the robot's fingertips falls, and its grip with it. Once almost none of the weight is left, the hand opens. |
| Pull it sideways | The load rises, so the grip tightens. The robot never lets go. |
| Hand it back | The fingers close and take over as the weight returns. Until then the cup stays wherever it was left. |
| Drag | The pointer pulls the cup by its rim through a spring, so it gives a little before it comes free. Every drag starts from where things are. A tap or a quick flick is over before the hand can follow, so it is carried out as it was meant. |
| Buttons | They take the cup, hand it back and tug at it, for keyboards and screen readers too. The words are announced from the visitor's first action on. |
| Water | The surface is made of the 16 standing waves that fit a round cup, driven by how the cup moves. Where a crest rises above the rim, water runs over in threads and drops. That much less is left, so the level sinks and both hands feel a lighter cup. Carried at a person's pace the cup stays full. A few quick shakes spill about a quarter of it. |
| Refill | Once the robot has the cup to itself again, a thread of water fills it up and the grip tightens with the load. The person's hand makes room first, so the thread passes it. |
| Drops on the robot | Water that hits the robot's hand sits on it as beads. Heavy ones run down and drip from the lowest point; the others are dry within 15 s. |
| Pointer nearby | The person's hand comes closer and the view leans a few degrees. A drag beside the cup looks around; on a touch screen a vertical swipe there scrolls the page. |
| Opening | Once, when most of the scene is in view, the person takes the cup and hands it back. Any action stops that. |
| Wrist | The person's elbow follows the cup later and less far than the hand does, so the wrist bends. |
| Color | The picture itself is neutral. Blue and orange mark only the words: what the robot sees and what it feels, and in the chart who carries the cup. |
| At rest | The scene draws about 30 frames a second while nobody touches it, and none out of view or in a hidden tab. After 25 s without any action its time slows to a stop, until a pointer or a finger comes back. Four seconds after it has left the window it gives its memory back. |
| Reduced motion | No opening, drift or lean, and the water stays level and in the cup. Only the visitor's own actions move anything. |
| Slow devices | Sharpness drops in steps when frames take too long. If they still take over 70 ms, the picture and its two sentences come back. |
| Without the scene | The picture and the two sentences stand alone, without buttons. With Save-Data on, the first press of a button loads the scene. |

### Validation

- `scripts/check_handover.mjs` 14/14: the packed hands, a lift and a pull compared with the same two runs in MuJoCo, the buttons, drags, taps and flicks, 260 random gestures, and the way of the person's hand to the rim, clear of the cup and the robot. Five tests cover the water. The opening and the buttons spill nothing at 30, 60 and 120 frames a second. Swayed slowly the cup stays full, shaken it spills, and its weight and level follow. The refill keeps clear of the person's hand. With reduced motion the surface stays level. Beads on the robot run down, let go and dry. CI runs all of it before deploying.
- `scripts/check_browser.cjs` 55/55. The new check (`AUDIT_CHECKS=handover`) plays with the scene where the browser has a graphics card and looks at the picture where it has none. It also shakes the cup with the mouse until it spills, hands it back and waits until it is full. It was run both ways. `scripts/check_portfolio_flows.cjs` 9/9. `scripts/check_site.py`: 16 HTML pages, 14 required routes, 1847 local links and fragments, 16 search indexes. The three layout overrides are acknowledged.
- Water, in the same model as the page: 8 cm in half a second spills nothing, in a quarter of a second about 3 ml, and shaking by ±4 cm three times a second for 2.5 s about 120 of the 424 ml.
- Frame pace in Chromium on the development Mac: 60 frames a second, with a 99th percentile of 16.8 ms, at 2244 × 1262 pixels on a 2x desktop and at phone size, at rest and while the cup is shaken and spills.
- Frame cost there, on the graphics card and the processor together: 2.8 ms at rest and 3.2 ms with 690 drops in the air on the desktop, 1.2 and 1.4 ms at phone size. The processor's share is at most .16 ms. Before the second round it was about 7 and 5 ms: dots of the hand that are out of sight were drawn at the edge of the picture, on top of each other.
- Load: the scene's scripts (46 KB compressed) and hands (254 KB; 267 KB since open edges are held in place while the model is reduced) start after the page's own load event. On a processor slowed six times the scene is live after .9 to 1.5 s, and none of its tasks reaches 60 ms. Measured as in the section above, the largest contentful paint is 504 ms on a 2x desktop and 304 ms on a 3x phone, against 592 and 296 ms for the site before both revisions, without layout shift. Without the scene the page transfers 742 KB on the desktop and 459 KB on the phone, with uncompressed text (709 and 480 KB with the generated picture).
- Slow devices, imitated by delaying frames: at a steady 10, 3 and half a frame a second the picture returned after 7, 4 and 21 seconds. A display held at 30 frames a second keeps the full sharpness, and one pause of four seconds changes nothing.
- Fallbacks: no JavaScript, no WebGL2, no graphics card, Save-Data, print, and a window that has no size for a moment.
- Safari's engine: the scene runs at 60 frames a second at desktop and phone size, the buttons work, and the water spills and fills up again. Firefox and real phones were not tested.
- Captures from 320px to 1920px in both themes and on a phone held sideways: held, taken, spilling and filling up.
- After the third round: the same checks, with and without a graphics card. A frame costs 2.8 ms on the desktop and 1.1 ms at phone size, as before. The scene's scripts are 42 KB instead of 46, and its still pictures weigh 57, 20 and 23 KB instead of 162, 45 and 54.
- After the fourth round: the same checks again. A frame costs 2.5 ms on the desktop and 1.1 ms at phone size, against 2.8 and 1.1 ms in the same run for the version before. Its four still pictures weigh 20 to 41 KB, and a visitor gets one of them.

## Robot arm — December 24, 2026

A Franka arm does fine manipulation on the Research page. It replaces a draft from the same day, a dark stage with glowing hands that showed dexterous hands only and looked more like a toy than like research. The arm stands on the page's own gray plate in both themes, like a product in a studio: no glow, no lines for decoration, one accent color.

What it does is real in the sense that matters here. A small policy was trained with PPO in a simulator written for this page, and that policy moves the arm in the browser. [`scripts/insertion/README.md`](../scripts/insertion/README.md) describes the task, the training and its results.

| Situation | Response |
| --- | --- |
| By itself | A planner carries the peg above a hole, as far as a camera can tell where that is. The policy takes over 9 mm above it, touches down, slides and lets the peg drop in. Then the next hole follows. |
| Choose a gap | With the buttons, or by clicking a hole. The arm stays with that hole from then on. |
| Drag the block | It follows the pointer and resists at the edges of the table. If the arm loses the hole it looks again; a peg that is already in is carried along. |
| Pull on the arm | A line shows the pull. The arm gives way like the spring it is controlled as, and comes back. |
| Two buttons | They move the block and push the arm, for everyone who does not drag. |
| Close-up | A cut through the hole that turns with the camera's error, so the wrong place and the right one both lie in it. A dot and a line show where the peg is pressed and how hard. Three numbers are read ten times a second. |
| Learning curve | Its marker chooses how much practice the arm has had, and the arm runs that policy at once. It starts at 33 hours, where touch already works every time and the camera alone in one of four attempts. |
| Pause | One button stops the simulation. |
| At rest | After 45 s without any action the arm stays where the peg is in a hole, and nothing is drawn. The same out of view and in a hidden tab. |
| Reduced motion, Save-Data | Pictures. Any of the buttons starts the scene. |
| Slow devices | Less sharpness first, then the pictures. |
| Without the scene | The pictures, the curve and its table. Without JavaScript too. |

Papers under review are a short list in the size of any other entry, on Publications and on About.

### Validation

- `scripts/check_insertion.mjs` 6/6: the packed arm and policies, the browser's simulator against the C one it learned in (ten nanometres apart at most over 480 steps), the joints of the arm over the whole table, and twelve simulated minutes of the flow visitors see. The trained policies do there what the curve says: 129 of 129 attempts with touch and 123 of 123 without. The untrained one never gets the peg in. While the block is moved and the arm pushed at random for five minutes, 29 of 31 attempts still succeed. CI runs it before deploying.
- `scripts/check_browser.cjs` with the new check (`AUDIT_CHECKS=insertion`): choosing gaps, dragging the block, pulling the arm, a click on a hole, the marker by pointer, finger and keyboard, switching touch off, both buttons, pausing, reduced motion, Save-Data and no graphics card. It was run with a graphics card and without. It also checks from 320px to 1340px that no words reach the edge of a plate. `scripts/check_portfolio_flows.cjs` 9/9. `scripts/check_site.py`: 16 HTML pages, 14 required routes, 1751 local links and fragments, 16 search indexes. The three layout overrides are acknowledged.
- Frame cost on the development Mac, on the graphics card and the processor together: 1.2 ms for both pictures at 2x on a 1440px desktop, .3 to .6 ms at phone size. The processor's share is at most .2 ms. Frame pace: 60 frames a second, 99% of them within 16.8 ms, with the main thread busy 5 to 9% of the time. Scrolled past, the scene stands still.
- Transfer on a first visit: 715 KB on the desktop, against 833 KB with the draft before. The arm is 168 KB of it, the policies 45 KB and the scripts 36 KB. A phone transfers 355 KB, against 672 KB, and another 280 KB once it is scrolled to the arm.
- Load, as the median of five local runs on an emulated 10 Mbit/s link: largest contentful paint 520 ms on a 2x desktop and 448 ms on a 3x phone with its processor slowed four times, without layout shift. The largest paint is the photograph of the prosthetic hand, which now loads first. While the arm starts, no task on that slowed phone reaches 50 ms.
- Unusual situations, one by one: a graphics card that goes away while the scene runs, a steady eight and thirty frames a second, 47 seconds without a visitor, a change of theme, forced colors, text at 140% and 200%, and a phone held sideways.
- Safari's engine: 61 frames a second at desktop and phone size, without errors. Firefox and real phones were not tested.
- Captures from 320px to 1440px in both themes.

## Research directions — December 24, 2026

Projects, a robot arm, six interests, papers and lab videos stood below each other on the Research page, without an order that a visitor could follow. The page then went from research directions to publications to demos, before the last two got [pages of their own](#pages-and-hands--december-25-2026). Two of the six interests overlapped others, so there were four directions at first. Force-aware robot learning became part of fine manipulation, where touch decides, and multimodal sensing part of human sensing. Each direction got a name, a line about it, a few words about the owner's own work and one thing to look at.

A second round on December 25 put the four on one stage. Visitors switch between them from side to side, and the demonstration changes with the words. Below each other they had taken several screens. The same round brought the camera and the wristband together: visitors had to choose one of them before, and now both read the same hand at the same time.

A third round the same day made three directions of the four, as the owner set them: dexterous and fine manipulation, the collection of human manipulation data for robots, and agentic robot systems. The two scenes with hands had each told one half of the same story, so they became one. Sensors read a person's hand, and a robot's hand does what arrives. Every direction has one statement, a few sentences about the owner's own work and links to the projects behind it. The two demonstrations made at PAIRS Lab stand among the owner's other work, in the same kind of card.

The page also got one grid. From its top to its end, headings and names stand in the left third, and everything else begins on one line in the right two thirds. Cards next to each other, now on Projects, share their rows, so their titles, texts and links line up.

| Direction | Response |
| --- | --- |
| Dexterous and fine manipulation | The [robot arm](#robot-arm--december-24-2026) puts pegs into holes. Its close-up and its learning curve open below the stage with a button, and fold away while another direction is shown. |
| Human manipulation data | A small camera and a wristband read a person's hand together. The camera finds 21 landmarks, and the page works out the gesture's name from them. The wristband has eight muscle sensors and one for motion. What both find runs along lines to a robot's hand, which makes the same gesture .9 s later. The signals are generated from how the fingers move, and the page says so. Visitors bend a finger by pointing at it, close the hand with a pointer on the palm, and take either sensor away or bring it back. Without any sensor the robot's hand rests. |
| Agentic robot systems | The film of the real quadruped. An instruction travels along three stations, then the film plays the part in which the robot does it, and stops at its last frame. |

| On the stage | Response |
| --- | --- |
| Names and arrows | The stage glides there like a spring that does not overshoot: half way after .16 s, nine tenths of the way after a third of a second. Another press on the way redirects it from where it is, with the speed it has. |
| Finger or trackpad | The browser scrolls the stage itself, one direction at a time. The surface behind the names follows it, so it lies between two names while the stage lies between two directions. A swipe up or down stays with the page. |
| Mouse wheel | A browser that snaps after every notch never gets to the next direction. One turn sideways therefore counts like a press on an arrow. |
| Keyboard, screen reader | The names are tabs. Arrow keys, Home and End move between them, and only the direction that is shown can be reached. |
| Address | It names the direction that is shown. A link, a reload and the way back open the same one. The old addresses of the six interests lead to where they went. |
| Phones | The names run off the screen, and a swipe takes the place of the arrows. All directions are as tall as the tallest one, so the stage keeps its height. |
| By itself | The stage never moves on by itself. The hands go through their gestures until somebody points at them. After 45 s without a visitor they come to rest. |
| Closer look | A button in the note about the arm opens it. The close-up is not drawn before that, which saves two fifths of the arm's frame cost. |
| Notes | One short note below the stage belongs to the direction that is shown. It says where the shapes and numbers come from, and what is simulated. |
| Out of view | Nothing is drawn. A scene that is more than a tenth of a screen away for four seconds gives its memory back, and its still picture stands in until it returns. |
| Loading | A direction loads once it is shown or about to be; a pointer that rests on its name is enough. Its scene is put together when the stage has come to rest, and what only flies past stays a picture. |
| From picture to scene | Both show the same moment in the same place, and one fades into the other without a flicker. |
| Reduced motion | The next direction fades in where it is. Scenes are pictures until somebody presses one of their buttons, and with Save-Data as well. |
| Slow devices | Less sharpness first, then the pictures. |
| Without the scene | Pictures without buttons. Without JavaScript and on paper the directions stand below each other, the names are links and the film is an ordinary video. |

The hands are those of the handover, drawn by the same code, so whoever has seen one of the two has most of what the other needs. `assets/js/switcher.js` moves the stage. `assets/js/loop.js` keeps all live directions going, and slows them down, by the same rules.

### Validation

- `scripts/check_hands.mjs` 15/15: every gesture within the reach of both hands' joints, one finger at a time, the names of the gestures from their landmarks, the robot following once a gesture has arrived and not before, resting without a sensor, the muscle signals at rest and in motion, lines that carry how far each finger is bent, both sensors at once and either of them taken away and brought back, and random choices in which nothing jumps. CI runs it before deploying.
- `scripts/check_browser.cjs`, all groups. `AUDIT_CHECKS=directions`: fingers bent by pointer and by touch, the camera and the wristband together and alone, pausing, memory given back and taken again, the film with its stations, reduced motion and no graphics card. `AUDIT_CHECKS=switching`: names, arrows, keys, wheel and finger, two quick presses, a change of mind on the way, old and new addresses, the way back from another page, the notes, the closer look and its address, five widths, a window that changes while the stage glides, pictures of the whole page, paper, and that nothing is fetched for a direction nobody looked at. `AUDIT_CHECKS=layout` also holds the page to its grid: the columns begin on one line, and cards in a row line up. The four live checks were run with a graphics card and without. `scripts/check_portfolio_flows.cjs` 9/9, now with the old addresses of all earlier interests, and with nothing asked of the lab's website before one of its films is near. `scripts/check_site.py`: 16 HTML pages, 14 required routes, 1709 local links and fragments, 16 search indexes. The three layout overrides are acknowledged.
- Widths from 320px to 1460px in steps of 20px, for each of the three, and for the hands with every finger straight: no words at the edge of a plate or behind a hand, and no finger outside its picture. On phones the open hand used to touch the edge, which is fixed.
- Frame cost on the development Mac, on the graphics card and the processor together: .5 ms for the arm, .8 ms with its closer look open and 2.2 ms for the two hands with both sensors at 2x on a 1440px desktop, and .3, .4 and 1.0 ms at phone size. The version before drew the close-up all the time, .8 ms with the arm. Frame pace: 60 frames a second, 99% of them within 16.8 ms. The main thread is busy 2% of the time with the arm, 15% with its closer look and 7% with the hands.
- Switching there: 60 frames a second, and one of 995 frames took longer than 16.8 ms. The hands take over from their picture 20 to 60 ms after the stage comes to rest, also with a processor slowed four times, and none of their tasks reaches 50 ms there.
- Transfer on a first visit, before scrolling: 828 KB on the desktop, against 796 KB with the published page at the same hour, because the picture of the hands shows more. A phone transfers 544 KB against 565. Read to the end it is 968 KB against 937, and 751 against 772 on the phone. Whoever looks at everything, the closer look included, has 1273 KB against 1306, and 1055 against 1076.
- Load, as the median of five local runs on an emulated 10 Mbit/s link: largest contentful paint 408 ms on a 2x desktop (376 before) and 444 ms on a 3x phone with its processor slowed four times (464 before), without layout shift.
- Unusual situations on the stage, one by one: a graphics card that goes away, a steady eight and thirty frames a second, 47 seconds without a visitor, a change of theme, text at 140% and 200%, forced colors, a phone held sideways, Save-Data, no JavaScript, and print.
- Safari's engine: switching, addresses, the closer look, the film and all scenes work without errors at desktop and phone size, at 60 frames a second with 95% of them within 19 ms. Firefox and real phones were not tested.

## Pages and hands — December 25, 2026

The person's hand in both scenes did not look like a hand, and one page had to carry interests, papers and demos at once. This round gives the site a simpler order: a calm homepage, a Research page about interests and vision only, publications on a page of their own, and the demos among the projects. What it says about the handover at the top of the Research page held until later that day: see [the cup](#the-cup--december-25-2026).

| Element | Treatment |
| --- | --- |
| Homepage | The first screen is all sky and as tall as the window, between 600 and 1080px. It holds a name, one sentence, two affiliations and three links. One question below it leads to Research. Experience, writing and contact follow. The floating section navigator is gone, because so short a page needs none. |
| Research | The question comes first, with the handover as its example, then the three directions. Both stages have the same size on a desktop, and both stand on the page's grid. |
| Publications | Papers under review are a short, quiet list. Published papers will stand above them. |
| Projects | The two films made at PAIRS Lab are cards among the others: search, filters, the index and the list view include them. They ask the lab's website for nothing before the page itself has loaded and their card is 1000px away. |
| Earlier addresses | A link to a section that moved leads to where it is now, and keeps the rest of the address. |
| The person's hand | One smooth skin with 9,267 points in the proportions of an adult hand. Fingers taper, knuckles come out when they bend, and the thumb rests on the fingers it closes over. Lines, wrinkles and nails lie on it as a picture. The strap of the wristband follows the shape of the wrist. |
| Closer look | The directions are the end of the page now, so the page only gets long enough while the closer look opens. It moves along with it, picture by picture. Whoever scrolls, presses or types takes over at once. |
| Memory | The handover and the directions share a page. Whatever has been a tenth of a screen out of view for four seconds gives its memory back, so a scene that nobody can see holds none. |
| Filters, clock | Their place is kept from the start, so nothing below them moves when the script brings them to life. |

### Validation

- Unit suites: hands 16/16, handover 14/14, insertion 6/6, wallpaper 13/13, light 8/8, glass 13/13, carousel 11/11. `scripts/check_site.py`: 17 HTML pages, 15 required routes, 1832 local links and fragments, 17 search indexes. The three layout overrides are acknowledged.
- `scripts/check_browser.cjs`, all groups, and the four live ones with a graphics card and without. New are the first screen of the homepage, the way from its question to the demonstration, the layout of Publications, equal stages, and a handover that gives its memory back and goes on where it was. The check of the text over the sky now covers the whole first screen of the homepage. `scripts/check_portfolio_flows.cjs` 13/13, with the films among the projects and thirteen addresses from earlier versions.
- Widths from 320px to 1920px for the homepage in three window heights, Research, Publications and Projects in both views, and from 320px to 1460px for each direction: nothing wider than the window, no words at an edge or on top of each other, and no finger on the words.
- Frame cost of the handover on the development Mac: 2.4 ms at 2x on a 1440px desktop and 1.3 ms at phone size, against 2.5 and 1.1 ms before. All scenes run at 60 frames a second, 99% of them within 16.8 ms, with the main thread busy 7 to 18% of the time. Coming back to a scene that had given its memory back drops no frame.
- Transfer on a first visit, against the version before at the same hour. The homepage: 472 KB instead of 807 on the desktop, 243 instead of 567 on a phone. Research before scrolling: 804 KB against 716, and 629 against 536 on a phone, as it opens with the handover now. Read to the end: 1049 against 856, and 874 against 743. Whoever looks at everything has 1099 KB against 1226, and 924 against 1047.
- Load, as the median of five local runs on an emulated slow line, against the version before in the same runs. Largest contentful paint on a 2x desktop: homepage 376 ms (380), Research 528 (536), Projects 464 (508). On a 3x phone with its processor slowed four times: 284 (292), 444 (480) and 464 (448).
- Layout shift: none on the homepage, Publications and Projects, where the filters used to push the first year down by up to 152px. On Research it is none on a phone and .0014 on a desktop, where the words on the stage change. In a browser without a graphics card it is up to .02, because the buttons of the handover disappear.
- Safari's engine: the handover, all directions, switching and the closer look work without errors at desktop and phone size, at 60 frames a second. Firefox and real phones were not tested.

## The cup — December 25, 2026

The handover stood at the top of the Research page, so visitors met a cup before they met any research. The page opens with the directions now, each with its own demonstration, and the handover has become something to find.

| Element | Treatment |
| --- | --- |
| First screen | The title with one sentence, the names of the directions, and the whole stage below them at 1440 by 900 pixels. On a phone the first line about a direction, its picture and its controls come before the longer text, so every demonstration is on the first screen there too. |
| The cup | A picture of the cup from the scene, 44px wide, stands on the edge of the footer as on a table. It rocks once when it comes into view and lifts under the pointer. Nothing else points at it. |
| Taking it | The page gives way to a room with the question, its example and the handover. The cup flies from the footer into the robot's hand, up first and then across, on springs that do not overshoot. The hands appear around it once it has arrived, and the live scene takes over from the picture without a jump. |
| Putting it back | The cross, Esc, a press beside the stage and Back close the room. The cup flies back from wherever it was in the scene at that moment, in 620 ms against 760 on the way in. The scene lets go of it in the same picture, so there is never a second cup. |
| Turning round | Both ways can be turned round while they last, and go on from where things are. |
| Address | `/research/#vision` opens the room at once. The way there and back is one step in the history of the browser. |
| Low windows | The room fits without scrolling from 600px of height on: the stage gets less tall, and what it shows moves away from the words. |
| Below the room | Everything on the page rests while the room covers it, and gives its memory back after four seconds. The directions wake up before the cup sets off for the footer, so this costs its flight no picture. |
| Reduced motion | The room fades in and out. Nothing flies, rocks or lifts. |

### Validation

- `scripts/check_browser.cjs`, all groups, and the five live ones with a graphics card and without. New is `AUDIT_CHECKS=cup`: every way into the room and out of it with mouse, finger, keyboard, search and history, turning round on both ways, focus, memory, and reduced motion. The layout check compares the room with the page below it at ten widths, and makes sure that it needs no scrolling at 1920 × 940, 1440 × 789, 1366 × 657, 1280 × 720 and 1280 × 600 pixels. `scripts/check_portfolio_flows.cjs`, `scripts/check_site.py` and the unit suites pass, and the three layout overrides are acknowledged.
- The picture of the cup against the live one: 0 pixels apart where it lands, at every size measured.
- Frame pace on the development Mac at 2x on a 1440px desktop and 3x at phone size: 60 frames a second while the room opens, comes to life, stays open, closes and opens again. Two of about 1,700 frames were late, and no task took longer than 50 ms.
- Opening the Research page, as the median of five local runs on an emulated 20 Mbit/s line, against the version before in the same runs: 762 KB instead of 882 on the desktop and 543 instead of 650 on a phone. Largest contentful paint 276 ms (284) and 276 (268). The first live scene runs after 797 ms (862) and 714 (766). Layout shift is none on both; it was .0015 on the desktop.
- Paper: the Research page takes two sheets and starts on the first. A page printed right after it had loaded came out pale, because its entrance was still going on. Entrances are for screens only now.
- Safari's engine: opening, closing and turning round work without errors at desktop and phone size, in both themes. Firefox and real phones were not tested.
