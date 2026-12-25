# Content maintenance guide

Personal information, projects, posts, and publications are stored as YAML, Markdown, and BibTeX. Routine content updates do not require changing layouts or effects.

Keep titles, body text, tags, captions, alternative text, and category names in English so pages, search, and RSS use the same language.

## Personal information

Edit `_data/profile.yml`:

| Field | Used for |
| --- | --- |
| `name`, `role` | Name and role on the About page |
| `avatar` | Portrait path, currently `/assets/img/portrait.webp` |
| `home_intro` | Short research introduction below the name |
| `research_vision` | The question behind [the cup](#the-cup) on the Research page, and the everyday example beside it. The question alone stands on the homepage and in the search, and leads there. |
| `bio` | About-page paragraphs, rendered as Markdown |
| `research_interests` | The three research directions in the order of the Research page: `title`, one line on what it is about in `description`, what the owner did about it in `context`, optional verified `links`, and in `covers` the addresses of earlier interests that are part of a direction now |
| `submissions` | Papers under review, one entry for each venue: `venue`, `name`, `papers` (how many), `status`, `note`. Shown on Publications and About |
| `education`, `awards` | Education and awards on the About page; dated entries also appear on the timeline (one diamond per dated award) |
| `research_experience` | Institutional research and internship appointments on the homepage and About page; `start_date` and `end_date` (a year, a year-month such as `"2026-07"`, or `present`) place each one on the timeline |
| `institution_marks` | The mark beside each institution in Experience, Education and the timeline, found by the entry's `institution_short`. `size` is its width in pixels. An institution without a mark shows its name alone. |
| `background` | Verified earlier background (informatics, 2016–2022) shown as the timeline's compressed prelude |
| `experiences` | Retained project summaries; institutional appointments belong in `research_experience` |
| `toolkit` | Retained verified background data; not displayed as a separate skills section |
| `email`, `github` | Contact details and links |

The homepage template in `_pages/home.html` pairs the portrait with the introduction and SCUT and PAIRS Lab role links. The right-hand portrait uses the image variants from `_data/profile.yml` and links to About. The About page renders the full `profile.bio`; both pages use `profile.research_experience`. Keep names, dates, and contributions aligned with the approved records. The marks come from `_includes/institution-mark.liquid`; they are decorative, so the name always stands beside them. Their sources, and how each theme shows them, are recorded in `assets/img/affiliations/README.md`.

The location line adds the current time in Guangzhou (the site `timezone`) once the script runs; its tooltip and the footer give the offset from the visitor. The location sits above the name. The Experience and Writing headings link to About and the full archive. Experience opens with `_includes/trajectory.liquid`, which also appears above Education on About. It reads `background`, `education`, `research_experience` and `awards`. The compressed prelude covers the `background` years; the main axis runs from the first study or appointment year to the latest dated end or the build year, so new dates extend the chart instead of overflowing it. Year-only dates span whole years with soft edges, the internship is drawn by month, an appointment that ended this year stops at Now, and Now is the build date. Keep the structured dates in step with `period`. The chart is decorative (`aria-hidden`); the lists remain the accessible record.

The homepage is short on purpose, and stays that way. The first screen is all sky, with the name, the introduction and the way on, and it is as tall as the window (`--hero` in `assets/css/home-work.css`). Below it stand one question, then Experience, Writing and Contact. The vision with its demonstration, the papers and the projects have their places on other pages; do not bring them back here. The Research button goes to `/research/`. The question goes to `/research/#vision`, where [what is behind the cup](#the-cup) is open already. Email uses the profile address.

Main navigation is configured in `_data/navigation.yml`; Home points to `/` and About points to `/about/`. The brand also links home. Every interior page has a visible Home breadcrumb and a Back to home footer link. Project and post breadcrumbs link to their parent collection and restore the project filters or blog category that led to the detail page.

Use spaces, not tabs, for YAML indentation. Quote year-only values, for example `year: "2026"`. Leave unknown dates empty instead of guessing.

`personal.interests`, `personal.reading`, and `personal.gallery` are empty arrays reserved for verified details. They do not currently generate a reading list or gallery. Publish personal writing as posts using the instructions below.

Site titles, sharing descriptions, URLs, and the global email are configured in `_config.yml`. Restart Jekyll after editing that file.

## Search and sharing

Search indexes titles, descriptions, tags, categories, and body text from published projects/posts and pages with `searchable: true`. `_includes/search-data.liquid` removes template markup and adds the profile data, the vision, the directions, the papers under review and the demonstrations on film to the pages that show them. Search ranks title matches above description, keyword, and body matches; terms can match across these fields. Keep technical terms in the actual project body or tags so searches such as `Qwen`, `HaMeR`, and `YOLOv8` continue to find the relevant work. Search opens with the main navigation links. The scope controls narrow results to projects, research, posts, or pages. Research directions, the question of the research vision, the demonstrations on film, profile sections, the CV PDF, and project comparison have direct entries. Navigation aliases are configured in `_data/navigation.yml`. The index stays local and is built into the page; no search service receives queries.

The same dialog runs commands: copy the email address or the page's canonical link, download the CV, switch theme, toggle the wallpaper, open GitHub, subscribe via RSS, and show keyboard shortcuts. A command whose title contains the typed phrase leads the results; other matching commands follow the content. The empty state lists the main navigation, then the commands. Keyboard shortcuts: ⌘K/Ctrl K or `/` for search, `G` then the first letter of a navigation item, or its `key` in `_data/navigation.yml` where two begin with the same one (`U` for Publications), `T` for theme, `?` for the list. They pause while typing and while another dialog is open; touch devices do not show shortcut hints.

Sharing metadata uses the page's source `image`, falling back to the profile portrait. Optional `social_image` and `social_image_alt` override that pair for a dedicated share asset. Use verified media and matching alternative text. `canonical_url` can point compatibility pages to their main page; `/papers/` uses `/publications/` while retaining a working fallback link without JavaScript.

## CV

The web CV and the About page are one page since December 24, 2026: `/about/`, rendered by `_pages/about.html` from `_data/profile.yml`. `/cv/` leads there and keeps the section in the address, so old links such as `/cv/#experience` still work. The approved PDF source is [`_cv/main.tex`](../_cv/main.tex), with compilation and provenance notes in [`_cv/README.md`](../_cv/README.md). Its compiled PDF is published at `/assets/pdf/yu-han-cv.pdf`; the Download CV buttons on Home and About serve it. Keep the LaTeX source and `_data/profile.yml` aligned when changing affiliations, dates, experience, research interests, awards, or contact information. Compile and inspect the LaTeX CV before replacing the downloadable PDF. No separate skills section is displayed. Omit unknown dates, and do not add unverified language proficiency, positions, or references.

`_data/cv.yml` holds the same facts in the format of `al_folio_cv`. No page renders it any more. It is kept for a return to the plugin.

### Papers under review

`submissions` in `_data/profile.yml` lists what is under review: the venue, the number of papers and the status, nothing else. Titles and topics stay out while reviews are anonymous. The list stands on the [Publications page](#publications) and is a quiet part of About. Keep it that way. When a paper is accepted, add it to `_bibliography/papers.bib` and lower the number here, or remove the entry.

## Projects

Each project is a Markdown file in `_projects/`. The frontmatter between the initial `---` lines configures its summary and detail page. An existing project provides this example:

```yaml
---
layout: project
title: Pulley-free tendon-driven underactuated prosthetic hand
description: A lightweight, adaptive prosthetic hand using a single actuator and a compact tendon mechanism.
category: Mechanism Design
year: "2024–2025"
sort_year: 2024
sort_priority: 10
permalink: /projects/underactuated-hand/
featured: true
image: /assets/img/underactuated-hand-photo.webp
image_alt: A white prosthetic hand prototype grasping a clear plastic bottle
image_caption: "Project hardware: the prosthetic hand grasping a plastic bottle."
image_width: 1280
image_height: 1280
cover: /assets/img/underactuated-hand-cover.webp
cover_width: 1672
cover_height: 941
tags: [Underactuated Mechanisms, Tendon Transmission, Adaptive Grasping]
---
```

When copying an entry, change its title, path, sort fields, image, and body. Do not retain results or metrics belonging to another project.

- `sort_year` is the documented project year (the start year for a range). Projects sorts by descending year and uses descending `sort_priority` as an editorial tie-break within a year.
- Use `listing_title` for a short, plain-English headline and `listing_summary` for a brief description of the work. Projects uses these fields when available and falls back to `title` and `description`. The detail page keeps the full title. Search includes both forms.
- The Projects archive lists all projects, including those without `featured: true`. It is readable without JavaScript. An existing `video` enables the Play preview control.
- `code_url` is an optional verified public repository URL. It provides a code link in the collection and near the detail title; `video_source` provides a full-demo link. Omit either when no public source is available.
- `category` supplies the technical label. `Software` projects belong to the Software filter; other current projects belong to Robotics. Keep category names consistent and revisit this mapping if a different broad area is introduced.
- `image` and its dimensions, alternative text, and caption describe the source image on the project detail page. Optional `cover`, `cover_width`, and `cover_height` select a separate thumbnail image for the project grid.
- Quick look in Projects presents the source image, caption and `contribution` (or `description`). It follows the visible projects in order. The case study link retains the current filters, layout and comparison.
- `contribution`, `design_choice`, and `evidence` provide the three engineering notes in each case study. `highlights` pairs each measured value with its label; the first two also form the spec readout shown over the project image on hover (`_includes/project-hud.liquid`). Cards without highlights omit the readout. `short_title` identifies the project in the comparison table. Keep these fields traceable to the project body or its sources.
- `media_label` names what the project's picture actually shows: `Hardware` (photographs or footage of the real build), `Simulation`, or `Interface` (software screenshots). It appears as a small label on the Projects card image and in the Projects index. Choose it from the image and its caption, never from the project's ambitions. A `year` containing `present` highlights the date on cards and marks the project Ongoing in the index and in related-project cards; no separate field is needed.
- `related_projects` lists verified local project permalinks in reading order. They appear as thumbnail cards with each project's description at the end of the case study. A pair of projects with comparison data also receives a direct comparison link.
- `permalink` defines a stable URL. Preserve it after publication to avoid breaking shared links.

Write Markdown after the second `---`. Describe the question, your contributions, actual results, and any public code or videos. Omit a code link when no public repository exists.

Index and Compare are grouped native disclosures beside the Projects breadcrumb on desktop and mobile. Index lists each project by `sort_year`, with a cover thumbnail and its `media_label` or Ongoing. The toolbar includes All / Robotics / Software filters, keyword search using the local search index, a live result count, and Cards / List views. On phones the result count becomes visible when a filter or search is active. On wider screens the toolbar stays in view while scrolling.

Cards are grouped into year sections with a live count; a year without a match steps aside, and the index dims the projects a filter hides. Within each year an odd number of entries opens with one full-width feature, and the last year's feature mirrors the first. Topic chips on a card search the archive for that topic in place (they are ordinary `?q=` links without JavaScript). The URL carries `area=robotics|software`, optional `q` (up to 200 characters), and optional `view=list`. Filtering and keyword search combine; Clear filters keeps the chosen layout. Project detail and continuation links, including the index, carry these parameters so All projects returns to the selected collection. Compare shows each project's cover and year above its column and offers a swap control. It uses the `compare` query parameter for two project slugs in column order; its link can be copied and reopened. Without JavaScript the index, the full collection by year and the comparison notes remain readable.

`project-viewer.js` enhances only non-video detail hero links and `.project-screenshot > a` image links. Use links to the actual original asset, not an optimized thumbnail. The native dialog retains captions and source links, supports previous/next images, arrow keys, Escape, Fit/Actual size, and Open original. Videos keep their existing player. Without JavaScript the image links work normally. Descriptions with at least three `h2` elements with IDs receive an On this page outline; use ordinary Markdown headings. On screens at least 1100px wide the outline stays beside the text, on the same columns as the engineering notes, and marks the section being read; narrower screens keep it as a disclosure above the text. The detail footer provides the collection return link and Email, thumbnail cards for the projects chosen in `related_projects`, and the previous and next projects in archive order. A neighbour that already appears as a related project is not repeated, so a side of that pager can be empty.

The prosthetic hand and robotic fish detail pages show the owner-supplied source photographs: the hand gripping a bottle and the fish in a water tank, provided as attachments on October 15, 2026. Those photographs were converted to WebP without cropping or retouching and remain as each project's `image`. Separate AI-assisted covers, `underactuated-hand-cover.webp` and `robotic-fish-cover.webp`, are used for thumbnails. The built-in image generator was asked to expand the surrounding backgrounds for a wider composition. The source photographs remain available on the detail pages. Prompt summaries and source records are in [`assets/img/PROJECT-MEDIA.md`](../assets/img/PROJECT-MEDIA.md), with the exact prompts in [`project-cover-prompts.md`](../assets/img/project-cover-prompts.md).

Project cards, case-study images, screenshots and Quick look share `--media-ratio` (16:9) in `assets/css/studio.css`. The Research page has frames of its own, described [below](#research-page). Main previews share `--media-columns` and `--media-gap`. At the 930px document width each preview is 447px wide. At viewport widths up to 760px the previews span one column. On wide screens the timeline and the writing cards on the homepage, the stage on the Research page and the one behind the cup reach up to 96px past the text column (`--bleed`); running text never does. Images and videos in these frames use `object-fit: contain` to preserve the entire source. Home and About share a separate portrait width. Quick look shows the original `image` with its own caption, even if the card has a separate `cover`. The comparison headers show the complete covers in 16:9 frames. The Projects index and related-project cards use small cropped thumbnails (`object-fit: cover`) for navigation. The generated covers are 1672 × 941 and fit within that frame. The monocular hand screenshot and quadruped footage remain authentic source media without AI processing, and fit these frames without cropping. Detail figures retain their source image proportions. The legacy `image_preserve_ratio` flag no longer controls thumbnails. The earlier `hand.svg` and `fish.svg` remain stored as conceptual illustrations and are no longer used for project previews.

The handover behind [the cup](#the-cup) illustrates the research vision, so change that text and the scene together. What the robot says is in `WORDS` at the top of `assets/js/handover/story.js`; each line has to fit one row on a phone. The two sentences, the picture's `alt` text and the caption in `_includes/handover.liquid` are what visitors get without the scene: in browsers without JavaScript, WebGL2 or a graphics card, on devices too slow for it, on paper, and until it has loaded. The scene is transparent, like those of the directions: it stands on the page's own plate, with one set of lamps for each theme. Its stage is as wide and as tall as theirs on a wide screen, 1122 by 580 pixels, has the shape of every other picture on a tablet, and is a little taller than wide on a phone. In a low window it is less tall, so that nothing has to be scrolled, and what it shows moves away from the words: `slide` in `handover.js` for the scene, `--middle` in `handover.css` for its picture and for the place of the cup. Change both together. The rule by which the robot lets go is `RULE` in `physics.js`, the light and materials are in `shaders.js`, and the camera is in `render` in `handover.js`. After a change to any of those, take the first-frame pictures again as described in [`scripts/handover/README.md`](../scripts/handover/README.md). The caption calls it a concept. Keep it that way: no robot did this.

The cup is full on purpose, 10 mm below its rim, so a visitor who shakes it sees it spill. How far below is `BELOW` in `water.js`. The scene itself never spills: neither the opening nor a button moves the cup faster than the water allows, and `scripts/check_handover.mjs` checks that. If you fill the cup higher or let a script move faster, run it again.

When replacing media, update `image`, `image_alt`, and the English `image_caption`, or the separate `cover` fields when only the thumbnail changes, and review the shared notice at the bottom of `_pages/projects.html`. Use WebP, SVG, or compressed JPEG files stored in `assets/img/`. Set image and cover dimensions to the actual asset dimensions; the shared thumbnail frame supplies the display ratio. For screenshots, set `image_source` to the original source and record provenance in `assets/img/PROJECT-MEDIA.md`. Record owner-supplied photographs there with their provision date; do not infer a capture date, camera, or test result from a photograph. Record AI-assisted derivatives separately from unchanged sources, including the tool, prompt, output dimensions, and intended edit. For an animated preview, add a local H.264 MP4 path in `video`, keep a real poster in `image`, and link the full recording with `video_source`. The project grid and detail page share `_includes/project-media.liquid`; `project-media.js` starts the muted preview only after an explicit Play action and pauses when hidden or out of view. It never autoplays on page load. The video source and excerpt times belong in `assets/video/README.md`. For software screenshot galleries, set `wide_media: true` to use the full document width for the hero, and use `<figure class="project-screenshot">` blocks for additional images. Include dimensions, lazy loading, descriptive alt text, a full-size image link, and an English caption with repository provenance. Preserve any demonstration-data notice. Body images can be inserted with:

```md
![Describe what the photograph actually shows](/assets/img/your-project-photo.webp)
```

### Demonstrations on film

The two demonstrations made at PAIRS Lab are configured in `_data/lab_demos.yml`: wrist-worn muscle-activity sensing and sequential block stacking. On December 25, 2026, the owner stated that both are the owner's own work. They therefore stand among the projects of their `sort_year`, right after the first one, on the same card and with descriptions in the first person. They count in the filters, search and the year index like the others. They have no page of their own, so the card leads to the whole film, and Quick look and Compare leave them out. The note below the archive names the lab. The period is that of the owner's appointment there. If others had a part in one, say so in its description. Neither is a publication. Their posters, video URLs and source anchors were checked against [PAIRS Lab Research](https://pairslab.github.io/research/) on November 16, 2026. On December 19, 2026, both poster URLs were refreshed from that page. PAIRS Lab hosts the videos and posters. If a poster fails to load, the playback control and the link to the whole film remain available.

On November 16, 2026, the owner explicitly requested automatic looping for these two lab demonstrations. This replaces the previous explicit-play-only rule for these two. Personal project previews, including the quadruped, still require an explicit Play preview action.

`_includes/lab-demo.liquid` provides muted, looping videos with `preload="none"`, an accessible title and description, and an always-visible source link. `width` and `height` in the data are those of the video. Its frame has the shape of the other cards, and `focus` is the part of the picture that stays in sight there; the linked page shows all of it. The poster is an image that loads when it is near, and neither it nor the film is asked for before the page itself has loaded, because both come from another site. A `poster` attribute would be fetched as soon as the page opens, and hold it up when that site is slow. With JavaScript, `project-media.js` replaces native video controls with the same persistent bottom-right Play/Pause preview button used by personal project videos. The browser's own controls never show with JavaScript, not even while the page loads. Keyboard focus stays on that button during playback. A lab video starts only when at least 10% of it is visible and the page is visible, deferring video requests until then. Both lab demos may play at the same time. They pause offscreen or when the page is hidden and can resume when visible again; an explicit visitor pause persists until the visitor starts playback manually.

Reduced motion disables automatic playback. Enabling it during a visit stops automatic loops; disabling it allows automatic playback again for videos the visitor has not explicitly paused. Explicit manual playback remains available with reduced motion enabled. If the browser blocks autoplay, the poster and Play preview button provide a manual fallback. A failed media request reveals a source fallback message and Retry preview. Without JavaScript, the native lab controls remain available for manual playback.

Personal previews and lab demos expose a Cancel loading button while a play request is pending that a visitor made. A film that starts by itself says Play preview until it runs. Requests that remain pending for 20 seconds show an English error and a retry action. Lab errors retain the external source link. Cancelling a lab load preserves the visitor's pause intent across scrolling and preference changes; only an explicit play action resumes it.

When adding a demonstration, verify its exact source, status and media URLs, and what the owner did. Do not infer participation from lab membership: a demonstration belongs here once the owner has stated their part in it. Check external URLs when updating the data because source-hosted assets can move. The original media rights remain with their creators and are separate from this site's code license.

## Research page

`_pages/research.html` serves `/research/`. The owner set what it is about on December 25, 2026: the interests and the vision, nothing else. It opens with the directions, from `research_interests` in `_data/profile.yml`, and each has something to look at and to try. On a computer the title, the names and the whole stage are on the first screen; on a phone the first line about a direction and its picture are. The vision is something to find at the end of the page: [the cup](#the-cup). Papers are on Publications and the owner's work is on Projects.

Until then one page at `/publications/` held all of this. Its addresses still work: a few lines of script in `_pages/publications.html` send `#vision`, `#research-interests`, `#fine-manipulation`, `#closer-look` and `#interest-…` on to `/research/`, and `#demos`, `#research-projects`, `#lab-demos`, `#wrist-sensing` and `#block-stacking` to `/projects/`. The homepage does the same for `#vision`, and `/papers/` passes on whatever it was asked for. Preserve all of them, and the `#interest-…` addresses made from the titles of the directions; search and other pages link to them. The addresses in `covers` lead to the direction that took an earlier interest in. `scripts/check_portfolio_flows.cjs` follows every one of them.

The page keeps to two columns from top to bottom, `.split` in `assets/css/studio.css`, and Publications uses the same two. Headings stand in the first. The introduction and the notes below the stage begin in the second, and so do the words behind the cup. `scripts/check_browser.cjs` measures this at ten widths (`AUDIT_CHECKS=layout`).

### Research directions

The three directions share one stage. Their names stand in a row above it, in the order of the data, and visitors move from one to the next with the names, the arrows beside them, the arrow keys, a trackpad, a mouse wheel turned sideways, or a finger. What a direction shows moves along with its words. The address follows, so a link to `#interest-human-manipulation-data` opens the stage there, and so does the way back from another page. On phones the names run off the screen and there are no arrows, because a swipe does the same. `assets/js/switcher.js` moves the stage and `assets/css/directions.css` lays it out. Without JavaScript, in browsers that do not know `@media (scripting)`, and on paper, the directions stand below each other and the names are links.

The owner set the three directions on December 25, 2026. Every one has a name, a line that says what it is about, two or three sentences about the owner's own work, links to it, one thing to look at, and a note below the stage. No two of them say or show the same. On the stage the name is only in the row above, so the line takes the place of a heading. What a direction shows depends on its title, in `_pages/research.html`:

| Direction | What it shows | What a visitor can do |
| --- | --- | --- |
| Dexterous and fine manipulation | The robot arm, described below. | See below |
| Human manipulation data | A camera and a wristband read a person's hand. The camera finds 21 landmarks, and with them the name of the gesture. The wristband has eight muscle signals and the motion of the wrist. All of it runs across on lines, and once it has arrived a robot's hand makes the same gesture. | Bend a finger or close the hand by pointing at it. Switch either sensor off and on again. Without both, the robot's hand rests. |
| Agentic robot systems | The owner's film of the real Unitree Go1. | Pick an instruction. The film plays the part in which the robot does that, and stops. |

To add a direction, add it to the data and give it something to show in `_pages/research.html`; a title that is not in `shown` there is left out. The names have to fit next to the arrows on a 930px column; where they do not, on tablets and phones, the row scrolls and fades at its edge. Keep the sentences to what the owner did. What a scene shows is an illustration, and the notes in `_includes/direction-notes.liquid` say so where it could be taken for more: the arm learned in simulation, the signals of the hand are simulated and not measured, and the film's instructions are paraphrased. Keep all three, in the order of the directions.

The hands are those of the handover behind the cup, drawn by the same code (`assets/js/handover/scene.js`) from the same file, which is fetched once for both. `poses.js` in `assets/js/hands/` holds the gestures, `acts.js` what the hands do and how a gesture gets its name, `sensors.js` the shapes of the camera and the wristband, `signals.js` what the two record, and `ink.js` the drawing of landmarks and lines. What is read reaches the robot after `TRAVEL` seconds, in `signals.js`; the lines and the robot's hand both go by it. `scripts/check_hands.mjs` checks that both hands can make every gesture, that the names are right, that both sensors read the hand together, and that the robot follows at that moment and rests without them. The seconds of the film belong to its buttons in `_includes/direction-film.liquid`; change them together with the video.

Everything here works like the arm: pictures first, a scene once its direction is shown or about to be, none without WebGL2 or a graphics card, and on slow devices the pictures again. A scene is put together only once the stage rests, and one that has been out of sight for four seconds gives its memory back. With reduced motion or Save-Data a scene starts when somebody presses one of its buttons.

The pictures stand exactly where the scene will be, so nobody sees one turn into the other. `directions.css` places them with the same proportions as the scene, from a stage of 1122 by 580 pixels. After a change to the hands, the light, the camera or the size of the stage, take them again. This needs `cwebp` (`brew install webp`), which makes them a quarter smaller than the browser does:

```bash
SITE_URL=http://127.0.0.1:4000 BROWSER_EXECUTABLE=/path/to/full/chrome node scripts/hands/render_posters.cjs
```

### The robot arm

`_includes/insertion.liquid` holds the words and the arm on the stage. `_includes/insertion-more.liquid` is a closer look at it, with two plates and a note. The button in the arm's note opens it, a link to `#closer-look` as well, and it folds away while another direction is shown. Without JavaScript and on paper it is open. `assets/js/insertion/` simulates and draws the arm. Three plates belong together:

| Plate | What it shows | What a visitor can do |
| --- | --- | --- |
| On the stage | A Franka arm puts a steel peg into one of three holes. | Choose the hole, drag the block, pull on the arm. Two buttons do the same without dragging. |
| The last millimetres | A cut through the hole: where the camera believes it is, where the peg stands, what presses against it. | Watch |
| Learning by trial and error | Success after more or less practice, with and without touch. | Drag the marker, and the arm runs the policy it had then. Switch touch off. |

The policies are real: they were trained for this page with the scripts in `scripts/insertion/`, and `scripts/check_insertion.mjs` compares what they do on the page with what the curve says. The curve in the page comes from `_data/insertion.json`; never edit it by hand. All of it is a simulation and no result from a paper. The words beside the arm and its note say that it learned in simulation. Keep that, and keep the owner's own research apart from it: the sentence about using reinforcement learning with a Franka arm is the owner's, the arm on the page is an illustration.

Without JavaScript, WebGL2 or a graphics card, on devices too slow for the scene, and on paper, the pictures, the curve and its table remain. With reduced motion or Save-Data the scene loads when a visitor presses one of its buttons. After a change to the camera, the light or the shapes, take the pictures again as described in [`scripts/insertion/README.md`](../scripts/insertion/README.md).

### The cup

The research vision was at the top of the page at first. Since December 25, 2026 it is something to find. A small cup stands on the edge of the footer, on the right. Whoever takes it sees it fly into the hand of a robot, in a room that covers the page: the question, the example beside it, and [the handover](#projects) to try. The cross, Esc, a press beside the stage and Back put the cup back where it was.

- `_includes/handover.liquid` holds the cup and the room, `assets/css/handover.css` lays them out, and `assets/js/cup.js` opens, closes and carries the cup. It is one cup, so it is never in two places at once.
- The address of the room is `/research/#vision`. Older links to the vision lead there, and so do the question on the homepage and the entry in the search. Keep it working. To hide the cup better, let the question on the homepage lead to `/research/`; to show it to everybody, link to the address in more places.
- Nothing of the scene is fetched before somebody reaches for the cup or opens the address. While the room is open, everything below it rests.
- Keep the cup small and quiet. It rocks once when it comes into view and lifts under the pointer, and that is all it does to be noticed.
- The cup is a picture of the one in the scene, `assets/img/handover/cup-light.webp` and `cup-dark.webp`. `scripts/handover/render_posters.cjs` takes it together with the other pictures and prints where the cup is, which `.handover-seat` in `handover.css` has to match, or the cup lands beside the robot's fingers.
- With reduced motion the room fades in and nothing flies. Without JavaScript the cup leads to the picture and the words at the end of the page. On paper there is neither.

### Links

Each direction may have `links` with a `title` and local `url`. Only associate work supported by its existing description: the prosthetic hand and block stacking with dexterous and fine manipulation, hand retargeting and wrist sensing with human manipulation data, the quadruped with agentic robot systems. The mechanical force distribution of the prosthetic hand is no force-aware learning, so do not call it that. Links to demonstrations target their cards on the Projects page (`/projects/#wrist-sensing`, `/projects/#block-stacking`).

## Research notes, reading, and personal writing

Create a file named `YYYY-MM-DD-slug.md` in `_posts/`, for example `2026-10-13-reading-note.md`:

```yaml
---
layout: post
title: Replace with the title of your post
description: A one-sentence summary of the post.
date: 2026-10-13
categories: [Reading]
tags: [Book Notes]
permalink: /posts/reading-note/
published: false
---
```

Write the body after the second `---`. To publish, remove `published: false` or change it to `published: true`.

Reading times on the homepage, the archive and each post are estimated at 200 words per minute, with a one-minute minimum. Headings in posts and case studies get a `#` link that also copies the section address.

Use categories such as `Research`, `Build Log`, `Reading`, `Life`, and `Essays`. The blog generates filters from actual post categories, and posts can appear under multiple categories. Tags provide additional topics. The archive shares its selected category through `?category=`. Following a filtered post preserves its category in the article’s return links. Articles with at least two level-two headings have a section outline, collapsed by default on small screens.

Drafts can stay in `_posts/` with `published: false`. Future-dated posts are excluded from normal builds. The site timezone is `Asia/Shanghai`.

The migrated posts retain `/posts/hello-world/` and `/posts/how-this-blog-works/`. “Why I started this blog” introduces the intended writing topics without implying a completed collection of research notes. “How this blog worked” documents the original Astro implementation and is marked as a historical record, not the current maintenance procedure. Both retain their original dates.

## Publications

`_pages/publications.html` serves `/publications/`, a page of its own between Research and Projects since December 25, 2026. It is a list and stays quiet: a heading in the first column, the papers in the second. Papers [under review](#papers-under-review) come from `submissions` in `_data/profile.yml`.

Add verified BibTeX records to `_bibliography/papers.bib`; Jekyll Scholar generates the publication list. It appears above the papers under review, with the heading Published. No public publications have been entered yet, so the file remains empty and that heading stays away.

**The following illustrates syntax only. It is not a real publication and has not been added to the bibliography. Replace it with verified bibliographic information before using it.**

```bibtex
@article{example_only_not_a_real_publication,
  title   = {Example title — replace with a verified publication},
  author  = {Example, Author},
  journal = {Example journal},
  year    = {2026},
  abstract = {Replace with the real abstract.}
}
```

Conference papers normally use `@inproceedings` with `booktitle`; journal papers use `@article` with `journal`. Separate authors with `and`, and give each record a unique key.

Additional supported fields:

- `doi`: the DOI identifier, without the `https://doi.org/` prefix.
- `pdf`: an existing local file path such as `/assets/pdf/your-paper.pdf`.
- `code`: the real public repository for that publication.
- `abstract`: text displayed in an expandable abstract.

Keep reading notes and work in progress in posts or projects rather than presenting them as published papers.

## Content provenance and validation

The site retains the four robotics project histories, two posts, and verified background facts from the original site. Hyadex and PaperNAS were added from the owner-supplied public repositories on October 28, 2026; their project pages link to those repositories and their image provenance is recorded in `assets/img/PROJECT-MEDIA.md`. The homepage introduction and About biography were edited for clarity during the November 2026 site review, preserving the existing biographical and project facts. Personal information follows the approved `_cv/main.tex`, including education in 2023–2027 (expected), three research and industry appointments, five of the research interests, and the updated awards. Fine manipulation and the papers under review were added by the owner on December 24, 2026. The three research directions, and the statement that the two demonstrations hosted by PAIRS Lab are the owner's own work, date from December 25, 2026. See `_cv/README.md` for owner-provided updates and award wording. Preserve verified legacy facts in the source data and add further dates or claims only when supported.

Preview the affected pages and check titles, dates, images, links, and mobile layout, then run:

```bash
bundle exec jekyll build
python3 scripts/check_site.py
node scripts/check_wallpaper.cjs
node scripts/check_light.cjs
node scripts/check_glass.cjs
node scripts/check_project_carousel.cjs
node scripts/check_handover.mjs
node scripts/check_insertion.mjs
node scripts/check_hands.mjs
bundle exec al-folio upgrade overrides audit
```

Commit the update to a review branch after validation. Deployment instructions are in the root `README.md`.

## Appearance and media

Keep the 930px document reading area, one typeface, ordinary headings, and native links and inputs. Geist is served from `assets/fonts/`, never from a font service; [its notes](../assets/fonts/README.md) record the source, license and the two-line way back to the system font. Use the type, color and spacing tokens at the top of `assets/css/studio.css` rather than new values. Text placed above the paper, on the photograph, uses `--on-sky` (or `--on-sky-large` from 24px up). The landscape wallpaper remains the default, with solid mode available in settings. The wallpaper uses responsive WebP derivatives of the original Big Sur scenes, with the visitor's saved local-time or manual selection. `assets/js/wallpaper.js` loads only the selected image; `studio.js` owns settings, theme, menu, search, and filters.

The light model is split between `assets/js/light.js` and the light block in `assets/css/portfolio.css`. The script maps the wallpaper time (local or previewed) to a sun position interpolated from Apple's solar samples in `assets/img/big-sur/apple-solar.json`, each placed at the middle of its wallpaper period, and writes `--sun-x`, `--sun-y`, `--sun-side`, `--sun-glow`, `--horizon-glow` and `--night-glow` on the root only when they change. Colors per period live in the CSS. The shared `_includes/coastal-field.liquid` places one decorative canvas inside each document or homepage; it follows the viewport as the page scrolls and carries the sun's pool and sheen, softer on project details and posts. The toolbar and the Projects toolbar carry a specular edge (`--rim-x`). The photograph itself does not move after the first page's settle. The inline head script sets `--ambient-t` from the clock so drift keeps its phase across pages. The wallpaper settings store the visitor’s animation preference in `harry-wallpaper-motion` (labelled Animate light). Background tabs pause these animations. Reduced motion keeps the light still and disables the pointer response; reduced transparency, increased contrast and forced colors remove the light layers; solid backgrounds show no scenery.

The footer holds the name and affiliations, the local time, a site map generated from `_data/navigation.yml`, Email/GitHub/RSS/CV links, the build date, Back to home (interior pages), Back to top, and a shortcuts button for pointer devices. The 404 page keeps its recovery links below a decorative inverse-kinematics arm (`assets/js/reach.js`), hidden without JavaScript.

The page background fades from the wallpaper into an opaque reading area. The header sits on the sky without a material of its own; the Projects toolbar and the mobile menu keep a backdrop blur. The footer is opaque. Do not reconnect the historical WebGL, fixed-photo copies, or optical control modules without measuring browser scrolling and transfer cost. Their source and licenses remain retained; [UPSTREAM.md](../UPSTREAM.md) marks their documentation as historical.

Use responsive portrait sources and thumbnail derivatives instead of shipping the full source to small previews. Original project images and provenance remain intact. `scripts/optimize_media.py` generates resized WebP copies with Pillow as an optional authoring dependency, not a Jekyll build dependency. Update dimensions with the actual output sizes. No generated derivative changes a project's evidence or image captions.

After appearance changes, check desktop/mobile, both themes, wallpaper and solid modes, search, menu, filters, keyboard navigation, reduced motion, print, and no-JavaScript rendering. Run the build, `python3 scripts/check_site.py`, `node scripts/check_wallpaper.cjs`, `node scripts/check_light.cjs`, `node scripts/check_handover.mjs`, and `node scripts/check_browser.cjs` against a local server. `AUDIT_CHECKS=switching` limits the last one to the stage of the research directions, `insertion` or `directions` to what they show, and `cup` or `handover` to the cup and to what is behind it; run those five with a browser that has a graphics card too (`BROWSER_EXECUTABLE`). `AUDIT_CHECKS=contrast` limits the last one to the text over the sky, which is the check most likely to notice a new color or a lighter photograph. See [the audit](SITE-AUDIT-2026-11-04.md) for the current measurement method and remaining content work.
