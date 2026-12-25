# Yu Han (Harry)

A personal academic website built with [al-folio](https://github.com/alshedivat/al-folio) v1 and Jekyll. It retains al-folio’s academic reading order, an approximately 930px text column, a right-hand portrait, and English content covering research, projects, publications, a CV, and personal writing.

The homepage stays short. Its first screen is the sky with a name, one sentence about the work, two affiliations and three links: Research, Download CV and Email. Below it one question, “When should a robot let go?”, leads to the research vision. Experience, writing and contact details follow. The main navigation goes from Home to Research, Publications, Projects, About and Blog, on desktop and in the mobile menu, and stays in normal document flow. Interior pages retain the 930px document column, a Home breadcrumb and a footer return link. Project breadcrumbs retain the collection's filter context.

A quiet layer of details sits on top of that structure. The homepage shows the current time in Guangzhou and pointer coordinates at the edge of the portrait. Hovering over a project image in Projects reveals the measured `highlights`. Experience opens with a timeline built from the dated entries in `_data/profile.yml`; the About page repeats it above Education. Hovering an appointment highlights its bar, and the pointer reads dates off the axis. Search doubles as a command palette (copy the email or page link, download the CV, switch theme or wallpaper, open GitHub or RSS), and keyboard shortcuts cover search (⌘K or /), navigation (G then a letter), theme (T) and a shortcut list (?). The footer carries a site map, contact links, the local time and a build date. Long pages show a reading-progress line, prose headings offer copyable section links, posts list their reading time, and the 404 page has a small three-link arm that reaches for the pointer. See [motion design](docs/MOTION-DESIGN.md#details-layer--november-19-2026).

Projects puts the year index and comparison controls beside the breadcrumb. Both expand on demand. The toolbar offers All / Robotics / Software, local keyword filtering, and Cards / List views. Topic chips search the archive in place. `area`, `q`, and `view` URL parameters make the selection shareable and preserve it through project details, continuation links, and return navigation. Project pages offer an image viewer with keyboard navigation, captions, original-size inspection, and ordinary original-image links without JavaScript. Longer descriptions receive a section outline that stays beside the text on wide screens and marks the current section. Each case study ends with related-project cards and the previous and next projects. Compare projects places two cases side by side with their covers and a swap control, and shares their design choices, contributions, and evidence through the URL.

The Research page is about interests and vision only. It opens with the three directions, which share one stage. Their names stand in a row above it, and a press on a name or an arrow, a swipe or the arrow keys bring up the next direction together with what it shows. For dexterous and fine manipulation, a robot arm puts a peg in a hole, live, with a policy trained for this page. A closer look opens a view of the last millimetres and the learning curve, on which visitors run the arm after more or less practice. For human manipulation data, a camera and a wristband read a person's hand. What they find runs across to a robot's hand, which repeats the gesture. For agentic robot systems, a visitor picks an instruction and sees the matching part of the owner's film of the real quadruped. Browsers without WebGL2 or a graphics card get still pictures and the same curve. Without JavaScript, and on paper, the directions stand below each other, with an ordinary video.

The research vision is something to find. A cup stands on the edge of the footer of the Research page. Whoever takes it sees it fly into a robot's hand, in a room that covers the page, and can take it from there: the robot lets go once it feels the weight go. `/research/#vision` opens the room directly.

Publications is a page of its own. It lists the papers under review, and published papers above them once the bibliography has any. Addresses of sections that used to be on it, and `/papers/`, lead to where those sections are now.

Projects holds eight pieces of the owner's work. Two of them, a wristband and block stacking, were made at PAIRS Lab, which hosts their films. See `_data/lab_demos.yml` for the sources. Native video controls remain available without JavaScript.

On November 16, 2026, the owner requested muted automatic looping for these two lab demos, replacing their earlier explicit-play-only behavior. With JavaScript, each starts when at least 10% visible and the page is visible, and both may play together. They pause offscreen or when the page is hidden; a visitor's explicit pause persists until manual playback. Reduced motion disables automatic playback, and a Play preview button remains available if the browser blocks autoplay. See [content maintenance](docs/CONTENT.md#demonstrations-on-film).

Website: [ezoihy.com](https://ezoihy.com), hosted on GitHub Pages. Development branches, including `codex/academic-homepage`, are for preview and review; pushing those branches does not deploy the public site.

## Local preview

On the current computer, a separate Ruby environment is already configured. Run `./scripts/preview.sh` to start the preview with file polling enabled.

For another machine, install Ruby 3.4 and Bundler. Confirm that `ruby --version` reports 3.4.x rather than the older Ruby bundled with macOS, then run:

```bash
gem install bundler
bundle config set --local path vendor/bundle
bundle install
bundle exec jekyll serve --host 127.0.0.1 --port 4000
```

Open [the local preview](http://127.0.0.1:4000). Stop the foreground server with `Ctrl+C`. To run it in the background, add `--detach` and record the PID printed by Jekyll so it can be stopped later.

Content edits trigger regeneration. Restart the server after changing `_config.yml` or Gemfile. Build the production site with:

```bash
JEKYLL_ENV=production bundle exec jekyll build
python3 scripts/check_site.py
node scripts/check_wallpaper.cjs
node scripts/check_light.cjs
node scripts/check_handover.mjs
node scripts/check_insertion.mjs
node scripts/check_hands.mjs
bundle exec al-folio upgrade overrides audit
```

Generated files are written to `_site/` and should not be committed. Gemfile and Gemfile.lock pin the dependencies; editing content does not require reinstalling them.

The project comparison, the Research and Publications pages, the films among the projects, addresses from earlier versions, the joined About and CV page, and their no-JavaScript fallbacks have a focused check in `node scripts/check_portfolio_flows.cjs`. Both browser checks support the same runtime overrides.

Optional browser regression checks require a locally installed Playwright package and browser. With the preview running, use `SITE_URL=http://127.0.0.1:4000 node scripts/check_browser.cjs`. `PLAYWRIGHT_MODULE` and `BROWSER_EXECUTABLE` can select an existing installation; `AUDIT_OUTPUT` controls screenshots and reports (default `test-results/browser`). The script checks both themes, mobile layout, wallpaper settings, search, menu, filters, video, no-JavaScript navigation, and print/accessibility modes.

## Files to edit

| File or directory | Purpose |
| --- | --- |
| `_data/profile.yml` | About biography, shared research experience, contact details, education, awards, papers under review, and the three research directions |
| `_pages/home.html` | Homepage introduction, presentation, affiliation links, and section structure |
| `_data/cv.yml` | Structured CV in the plugin's format. No page renders it since the CV became part of About. |
| `_data/insertion.json` | Learning curves of the robot arm, written by `scripts/insertion/pack.py` |
| `_cv/main.tex` | Approved editable LaTeX CV; see `_cv/README.md` for provenance and compilation |
| `assets/pdf/yu-han-cv.pdf` | Downloadable PDF compiled from the approved LaTeX CV |
| `_projects/*.md` | Project pages, descriptions, tags, and ordering |
| `_posts/*.md` | Research notes, reading notes, and personal writing |
| `_bibliography/papers.bib` | Verified publication entries in BibTeX |
| `assets/img/` | Portrait, project source photographs, AI-assisted covers, screenshots, retained conceptual illustrations, and original Big Sur wallpaper frames |
| `assets/fonts/` | Geist, served with the site under the SIL Open Font License, with its source and the way back to the system font |
| `assets/css/studio.css` | Typeface, type scale, color, spacing and motion variables, common controls and dialogs |
| `assets/css/portfolio.css` | Page frame, sky and lighting, navigation and image dialog transitions |
| `_pages/home.html`, `assets/css/home-work.css` | The homepage: the first screen, the question, experience, writing and contact |
| `_pages/research.html`, `assets/css/research.css` | The Research page: the directions and their columns |
| `_includes/handover.liquid`, `assets/js/cup.js`, `assets/css/handover.css` | The cup at the end of the Research page and the room behind it, with the research vision |
| `assets/js/handover.js`, `assets/js/handover/` | The robot that hands over the cup in that room: its forces, its water and the drawing |
| `_includes/direction-copy.liquid`, `_includes/direction-notes.liquid`, `assets/css/directions.css` | The words, the notes below the stage and the look of the research directions |
| `assets/js/switcher.js` | How visitors move between the directions: names, arrows, keys, trackpad, wheel, finger and addresses |
| `assets/js/directions.js`, `assets/js/stage.js`, `assets/js/loop.js` | What the live directions share: when they load, when they rest, how they adapt to slow devices |
| `_includes/insertion.liquid`, `_includes/insertion-more.liquid`, `assets/js/insertion/` | Dexterous and fine manipulation: the robot arm, its simulation, policies, drawing, and the closer look with its learning curve |
| `_includes/direction-hands.liquid`, `assets/js/hands/` | Human manipulation data: the two hands and what the sensors read, drawn by the renderer of the handover |
| `_includes/direction-film.liquid`, `assets/js/instruct.js` | Agentic robot systems: the film of the real quadruped, by instruction |
| `assets/models/handover/`, `assets/models/insertion/` | The packed hands, and the packed arm with its policies, each with source and license |
| `scripts/handover/`, `scripts/insertion/`, `scripts/hands/`, `scripts/meshtools.py`, `scripts/webp.cjs` | How those models, grasps, policies and still pictures were made |
| `assets/js/project-preview.js` | Quick look and touch gestures in the filtered project archive |
| `_pages/publications.html`, `_includes/submissions.liquid` | The Publications page and the papers under review, which About shows too |
| `assets/css/profile-pages.css`, `assets/css/writing.css` | About, Publications, blog and post typography |
| `_includes/lab-demo.liquid`, `assets/js/project-media.js` | The two films hosted by PAIRS Lab, as project cards |
| `assets/css/project-notes.css` | Project archive, comparison and case studies |
| `assets/js/studio.js` | Theme (with its expanding reveal), background preference, search and commands, and other controls |
| `assets/css/craft.css`, `assets/js/craft.js` | First-visit intro, local clock, footer, toast, shortcuts, reading progress, spec readouts and section links |
| `_includes/trajectory.liquid`, `assets/css/trajectory.css` | Timeline on the homepage and About page, drawn from `_data/profile.yml` |
| `_includes/project-hud.liquid` | Hover spec readout for project images |
| `assets/js/reach.js` | The 404 page's inverse-kinematics arm |
| `assets/js/light.js` | Sun position from Apple's solar metadata, pointer response for reflections and the glass edge |
| `assets/js/project-viewer.js`, `assets/css/project-viewer.css` | Detail-page image viewing and long-description outlines |
| `assets/js/wallpaper.js` | Visitor-local clock schedule, wallpaper loading, and frame changes |
| `assets/js/liquid-glass.js` | Historical lens implementation; not loaded by the site |
| `assets/js/glass-wallpaper.js` | Historical WebGL adapter; not loaded by the site |
| `assets/js/glass-controls.js` | Compact navigation and input lenses, adapted from the liquid-glass-web skill |
| `assets/vendor/gentpan-liquidglass.js` | Unmodified, locally served SVG refraction engine |
| `assets/vendor/gentpan-liquidglass.LICENSE.txt` | MIT license for the refraction engine |
| `_pages/`, `_layouts/`, `_includes/` | Pages, layouts, and shared components |
| `_config.yml` | Site metadata, URLs, and plugin configuration |

See the [content guide](docs/CONTENT.md), [architecture notes](docs/AL-FOLIO-ARCHITECTURE.md), and [maintenance boundaries](docs/AL-FOLIO-BOUNDARIES.md).

The homepage renders `profile.home_intro` and the statement of `profile.research_vision` from `_data/profile.yml`. Research renders the directions from `profile.research_interests`, and the statement with its example behind the cup. About renders its biography from `profile.bio`. The homepage and About render appointments from `profile.research_experience`. Papers under review come from `profile.submissions` and appear on Publications and About. Keep these fields and the approved LaTeX CV aligned when updating personal information. The web CV is part of `/about/`; `/cv/` leads there. The downloadable version is served at `/assets/pdf/yu-han-cv.pdf`. The CV intentionally omits a separate skills section; verified legacy tool and project details remain in their source data.

## GitHub Pages deployment

1. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
2. Make changes on a development branch, build locally, and inspect the preview.
3. Review the PR and merge into `main`, or `master` if that is the repository’s production branch.
4. `.github/workflows/deploy.yml` builds and publishes the site. Check the deployment result in Actions.

Deployment is limited to `main` and `master`, including manually dispatched runs. `codex/academic-homepage` is a review branch.

The canonical URL is `https://ezoihy.com` with an empty `baseurl`. Existing paths, including `/posts/*`, `/projects/`, `/about/`, and `/papers/`, stay unchanged.

### Custom domain and DNS

In the repository's **Settings → Pages → Custom domain**, save `ezoihy.com` before directing DNS to GitHub Pages. This repository publishes through a custom GitHub Actions workflow, so a `CNAME` file is not required and does not configure the domain.

In GoDaddy, open **DNS → DNS Records** for `ezoihy.com` and configure:

| Type | Name | Value |
| --- | --- | --- |
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| CNAME | `www` | `ezoihy.github.io` |

Replace any existing apex parking A records and any conflicting `www` record. Preserve unrelated records, including email MX and TXT records. Use the default TTL; GoDaddy nameservers can remain in place. After GitHub's DNS check passes and the certificate is available, enable **Enforce HTTPS** in Pages settings. GitHub Pages redirects `www.ezoihy.com` to the configured apex domain when both DNS records are correctly configured. DNS changes may take up to 24 hours to propagate.

For account-level ownership verification, use **GitHub Settings → Pages → Add a domain** and add the exact TXT record GitHub supplies. Keep that verification record after verification succeeds.

See GitHub's [custom domain documentation](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) and [domain verification instructions](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages).

## Appearance and performance

The site is set in one typeface, Geist, served from `assets/fonts/`. Headings are medium weight and tightly set, so the hierarchy comes from size, tone and space. Interface color is limited to links and the timeline. Grouped content sits on a soft gray plate instead of inside a border. Every page opens under the Big Sur sky, which dissolves into plain paper before the reading starts. See [visual design](docs/MOTION-DESIGN.md#visual-design--december-24-2026).

New visitors see the original Big Sur landscape behind a light/dark document theme. Following Apple's motion and materials guidance, the photograph holds still and only its light moves. `assets/js/light.js` places one sun from the frames' own solar metadata (`assets/img/big-sur/apple-solar.json`) at the wallpaper time: sunrise light enters from the land on the right, sunset light from the ocean on the left, and midday light is diffuse. That sun lights the sky over the photograph, a soft pool and a glossy sheen inside each reading surface, and the specular edge of the glass toolbar. Each layer drifts and breathes on its own long period, phased from the clock so the light continues from page to page; a mouse or pen nudges the reflections and the toolbar edge. On the first page of a visit the scenery settles into place, then stays still. Dragging the wallpaper time moves the sun live. The wallpaper panel includes an **Animate light** switch and remembers the choice across pages. The toolbar also supports a solid background and manual time previews. The photograph gives way to opaque paper below each page heading; on the homepage it fills the first screen. The browser checks measure the text above that line at eight times of day. The header sits directly on the sky; the Projects toolbar and the mobile menu use a backdrop blur. The footer has a solid background. The settings panel previews the current wallpaper using the image already loaded by the page. Reduced transparency replaces the material with a solid surface.

`assets/js/wallpaper.js` loads only the selected frame, using a 960px WebP on mobile or 1600px on desktop. It is deferred and requests decorative images at low priority. There is no next-scene prefetch. The minute timer pauses while hidden, in solid mode, or during a manual time selection. CSS owns the short crossfade; reduced motion disables it. Reduced transparency or increased contrast makes every reading surface opaque.

The original photographs and licenses remain documented in [the asset notes](assets/img/WALLPAPER.md). The earlier optical implementation is retained as historical source in `assets/js/liquid-glass.js`, `glass-wallpaper.js`, `glass-controls.js` and the vendored engine; it is not included by the layout. `scripts/check_glass.cjs` and the historical carousel checks exercise that retained code, not current rendering performance.

The Projects archive lists all projects without JavaScript. Quick look follows the current selection and supports the previous and next buttons, arrow keys and horizontal touch gestures. A vertical swipe scrolls the description. Personal project videos start only after **Play preview**. The two demos hosted by PAIRS Lab use `preload="none"` and defer video requests until the page has loaded and they become visible; their automatic loops respect page visibility and reduced motion. Responsive portrait images and smaller thumbnail derivatives preserve the source media; regenerate them with `scripts/optimize_media.py` using Pillow. See [the audit](docs/SITE-AUDIT-2026-11-04.md) for measured before/after results and remaining content work.

## Content and upstream

The four robotics project histories, portrait, two posts, and verified background facts come from the previous personal site. Hyadex and PaperNAS descriptions and interface images come from the public repositories supplied by the owner on October 28, 2026. The About biography, education dates, three research and industry appointments, and awards are synchronized with the owner-approved LaTeX CV in `_cv/main.tex`. On December 24, 2026 the owner added fine manipulation and the papers under review. On December 25 the owner set the three research directions the website names, which take in the earlier interests: dexterous and fine manipulation, human manipulation data, and agentic robot systems. The PDF still has the earlier five and no papers under review. The owner also asked for a separate Publications page, a Research page about interests and vision only, and a simpler homepage. Since later that day the Research page opens with the directions, each with its demonstration, and the handover is something to find. On the same day the owner stated that the two demonstrations hosted by PAIRS Lab are the owner's own work. The CV's [source notes](_cv/README.md) record the owner's updates and award wording. The old Astro article is marked as a historical implementation record. No publications or personal details are added without a verified source.

The prosthetic hand and robotic fish thumbnails use AI-assisted wide covers derived from photographs supplied by the site owner on October 15, 2026. The edits were requested to expand the surrounding backgrounds; the unchanged source photographs remain on the project detail pages. The scenes on the Research page are drawn live by original code. The hand and the arm are derived from open robot models, as recorded in `assets/models/handover/README.md` and `assets/models/insertion/README.md`. Quick look, the Projects archive and the case study show the original SAPIEN demonstration. The quadruped preview is a silent loop from the owner's real Bilibili demo, with a still frame as its fallback. The earlier hand and fish SVGs remain stored as conceptual illustrations and are no longer used for project previews. Media sources and cover preparation are recorded in `assets/img/PROJECT-MEDIA.md` and `assets/video/README.md`. When replacing media, update the alternative text and captions too.

The site uses `al_folio_core 1.0.15`, `al_folio_cv 1.0.2`, and `al_folio_upgrade 1.0.3`. BibTeX publications retain al-folio’s academic content model. Review the architecture notes and local overrides before upgrading the upstream runtime.
