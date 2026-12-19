# Yu Han (Harry)

A personal academic website built with [al-folio](https://github.com/alshedivat/al-folio) v1 and Jekyll. It retains al-folio’s academic reading order, an approximately 930px text column, a right-hand portrait, and English content covering research, projects, publications, a CV, and personal writing.

Selected projects presents all featured entries, with a lead robotics study, three supporting projects, and a pair of software studies on desktop. Each group uses descending `sort_year`, then descending `sort_priority` within a year; priority is an editorial tie-break, not an inferred date. Quick look opens the original image and contribution in a native dialog, with keyboard and touch navigation. Supported browsers animate the visible image between the project list and its case study. The quadruped demo is playable directly from the homepage. Personal project videos load only after an explicit play action.

The homepage places the profile, projects, experience, and writing on one continuous reading surface. Interior pages retain the 930px document column. Main navigation stays in normal document flow; a compact homepage section navigator remains available while scrolling. Home is explicit in desktop and mobile navigation. Interior pages provide a Home breadcrumb and a footer return link; About links to `/about/`. Project breadcrumbs retain the collection's filter context.

A quiet layer of details sits on top of that structure. The homepage shows the current time in Guangzhou, pointer coordinates at the edge of the portrait, section headings with data-derived dates and counts, and spec readouts over project images drawn from each project's measured `highlights`. Experience opens with a timeline built from the dated entries in `_data/profile.yml`; the About page repeats it above Education. Hovering an appointment highlights its bar, and the pointer reads dates off the axis. Search doubles as a command palette (copy the email or page link, download the CV, switch theme or wallpaper, open GitHub or RSS), and keyboard shortcuts cover search (⌘K or /), navigation (G then a letter), theme (T) and a shortcut list (?). The footer carries a site map, contact links, the local time and a build date. Long pages show a reading-progress line, prose headings offer copyable section links, posts list their reading time, and the 404 page has a small three-link arm that reaches for the pointer. See [motion design](docs/MOTION-DESIGN.md#details-layer--november-19-2026).

Projects opens with a year-by-year index of every project and what its picture shows, then a sticky toolbar with All / Robotics / Software, local keyword filtering, and Cards / List layouts over year sections; topic chips search the archive in place. `area`, `q`, and `view` URL parameters make the selection shareable and preserve it through project details, continuation links, and return navigation. Project pages offer an image viewer with keyboard navigation, captions, original-size inspection, and ordinary original-image links without JavaScript. Longer descriptions receive a section outline that stays beside the text on wide screens and marks the current section. Each case study ends with related-project cards and the previous and next projects. Compare projects places two cases side by side with their covers and a swap control, and shares their design choices, contributions, and evidence through the URL.

The Research page opens with five research interests. Hover over a heading or focus it with the keyboard to preview its illustration on desktop. On phones each heading has a thumbnail. Select a topic to read its context, find relevant project and demo links, and get a shareable address. Topics that cite the same work link to each other. Two personal project demonstrations, separately credited PAIRS Lab demonstrations and the publication list follow. The lab hosts its own videos. See `_data/lab_demos.yml` for the sources. Native video controls remain available without JavaScript.

On November 16, 2026, the owner requested muted automatic looping for these two lab demos, replacing their earlier explicit-play-only behavior. With JavaScript, each starts when at least 10% visible and the page is visible, and both may play together. They pause offscreen or when the page is hidden; a visitor's explicit pause persists until manual playback. Reduced motion disables automatic playback, and a Play demo button remains available if the browser blocks autoplay. See [content maintenance](docs/CONTENT.md#research-page-and-lab-demonstrations).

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
bundle exec al-folio upgrade overrides audit
```

Generated files are written to `_site/` and should not be committed. Gemfile and Gemfile.lock pin the dependencies; editing content does not require reinstalling them.

The project comparison, research topics, CV, and their no-JavaScript fallbacks have a focused check in `node scripts/check_portfolio_flows.cjs`. Both browser checks support the same runtime overrides.

Optional browser regression checks require a locally installed Playwright package and browser. With the preview running, use `SITE_URL=http://127.0.0.1:4000 node scripts/check_browser.cjs`. `PLAYWRIGHT_MODULE` and `BROWSER_EXECUTABLE` can select an existing installation; `AUDIT_OUTPUT` controls screenshots and reports (default `test-results/browser`). The script checks both themes, mobile layout, wallpaper settings, search, menu, filters, video, no-JavaScript navigation, and print/accessibility modes.

## Files to edit

| File or directory | Purpose |
| --- | --- |
| `_data/profile.yml` | About biography, shared research experience, contact details, education, awards, and research interests |
| `_pages/home.html` | Homepage introduction, presentation, affiliation links, and section structure |
| `_data/cv.yml` | Structured CV rendered by the al-folio CV plugin |
| `_cv/main.tex` | Approved editable LaTeX CV; see `_cv/README.md` for provenance and compilation |
| `assets/pdf/yu-han-cv.pdf` | Downloadable PDF compiled from the approved LaTeX CV |
| `_projects/*.md` | Project pages, descriptions, tags, and ordering |
| `_posts/*.md` | Research notes, reading notes, and personal writing |
| `_bibliography/papers.bib` | Verified publication entries in BibTeX |
| `assets/img/` | Portrait, project source photographs, AI-assisted covers, screenshots, retained conceptual illustrations, and original Big Sur wallpaper frames |
| `assets/css/studio.css` | System type, color, spacing, surface and motion variables, common controls and dialogs |
| `assets/css/portfolio.css` | Document frame, lighting, navigation and image dialog transitions |
| `assets/css/home-work.css`, `assets/js/home-preview.js` | Profile, selected projects, Quick look and touch gestures |
| `assets/css/profile-pages.css`, `assets/css/writing.css` | About, CV, blog and post typography |
| `assets/css/project-notes.css` | Project archive, comparison and case studies |
| `assets/js/studio.js` | Theme (with its expanding reveal), background preference, search and commands, and other controls |
| `assets/css/craft.css`, `assets/js/craft.js` | First-visit intro, local clock, footer, toast, shortcuts, reading progress, spec readouts and section links |
| `_includes/trajectory.liquid`, `assets/css/trajectory.css` | Timeline on the homepage and About page, drawn from `_data/profile.yml` |
| `_includes/project-hud.liquid` | Hover spec readout for project images |
| `assets/js/reach.js` | The 404 page's inverse-kinematics arm |
| `assets/js/light.js` | Sun position from Apple's solar metadata, pointer response for reflections and the glass edge |
| `assets/js/project-viewer.js`, `assets/css/project-viewer.css` | Detail-page image viewing and long-description outlines |
| `assets/css/research.css` | Research-page demonstration and interests layout |
| `_includes/research-figure.liquid` | Project images and original concept illustrations for each topic |
| `assets/js/research-map.js` | Research previews, shared work, selection and browser history |
| `assets/js/wallpaper.js` | Visitor-local clock schedule, wallpaper loading, and frame changes |
| `assets/js/liquid-glass.js` | Historical lens implementation; not loaded by the site |
| `assets/js/glass-wallpaper.js` | Historical WebGL adapter; not loaded by the site |
| `assets/js/glass-controls.js` | Compact navigation and input lenses, adapted from the liquid-glass-web skill |
| `assets/vendor/gentpan-liquidglass.js` | Unmodified, locally served SVG refraction engine |
| `assets/vendor/gentpan-liquidglass.LICENSE.txt` | MIT license for the refraction engine |
| `_pages/`, `_layouts/`, `_includes/` | Pages, layouts, and shared components |
| `_config.yml` | Site metadata, URLs, and plugin configuration |

See the [content guide](docs/CONTENT.md), [architecture notes](docs/AL-FOLIO-ARCHITECTURE.md), and [maintenance boundaries](docs/AL-FOLIO-BOUNDARIES.md).

The homepage retains the owner-approved introduction in `_pages/home.html`; the About page renders its biography from `profile.bio`. Both pages render appointments from `profile.research_experience`. Keep these fields, the structured CV, and the approved LaTeX CV aligned when updating personal information. The web CV is available at `/cv/`; the downloadable version is served at `/assets/pdf/yu-han-cv.pdf`. The CV intentionally omits a separate skills section; verified legacy tool and project details remain in their source data.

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

New visitors see the original Big Sur landscape behind a light/dark document theme. Following Apple's motion and materials guidance, the photograph holds still and only its light moves. `assets/js/light.js` places one sun from the frames' own solar metadata (`assets/img/big-sur/apple-solar.json`) at the wallpaper time: sunrise light enters from the land on the right, sunset light from the ocean on the left, and midday light is diffuse. That sun lights the sky over the photograph, a soft pool and a glossy sheen inside each reading surface, and the specular edge of the glass toolbar and section navigator. Each layer drifts and breathes on its own long period, phased from the clock so the light continues from page to page; a mouse or pen nudges the reflections and the toolbar edge. On the first page of a visit the scenery settles into place, then stays still. Dragging the wallpaper time moves the sun live. The wallpaper panel includes an **Animate light** switch and remembers the choice across pages. The toolbar also supports a solid background and manual time previews. Photography stays behind near-opaque reading surfaces, so the theme and text contrast remain consistent. The header and pinned navigation use a light backdrop blur. The footer has a solid background. The settings panel previews the current wallpaper using the image already loaded by the page. Reduced transparency replaces the material with a solid surface.

`assets/js/wallpaper.js` loads only the selected frame, using a 960px WebP on mobile or 1600px on desktop. It is deferred and requests decorative images at low priority. There is no next-scene prefetch. The minute timer pauses while hidden, in solid mode, or during a manual time selection. CSS owns the short crossfade; reduced motion disables it. Reduced transparency or increased contrast makes every reading surface opaque.

The original photographs and licenses remain documented in [the asset notes](assets/img/WALLPAPER.md). The earlier optical implementation is retained as historical source in `assets/js/liquid-glass.js`, `glass-wallpaper.js`, `glass-controls.js` and the vendored engine; it is not included by the layout. `scripts/check_glass.cjs` and the historical carousel checks exercise that retained code, not current rendering performance.

All selected projects are visible in a static list. Quick look supports the previous and next buttons, arrow keys and horizontal touch gestures. A vertical swipe scrolls the description. Personal project videos start only after **Play preview**. The two PAIRS Lab demos use `preload="none"` and defer video requests until they become visible; their automatic loops respect page visibility and reduced motion. Responsive portrait images and smaller thumbnail derivatives preserve the source media; regenerate them with `scripts/optimize_media.py` using Pillow. See [the audit](docs/SITE-AUDIT-2026-11-04.md) for measured before/after results and remaining content work.

## Content and upstream

The four robotics project histories, portrait, two posts, and verified background facts come from the previous personal site. Hyadex and PaperNAS descriptions and interface images come from the public repositories supplied by the owner on October 28, 2026. The About biography, education dates, three research and industry appointments, five research interests, and awards are synchronized with the owner-approved LaTeX CV in `_cv/main.tex`. The CV's [source notes](_cv/README.md) record the owner's updates and award wording. The old Astro article is marked as a historical implementation record. No publications or personal details are added without a verified source.

The homepage fits project previews to the lead case, hardware row and software pair. The prosthetic hand and robotic fish thumbnails use AI-assisted wide covers derived from photographs supplied by the site owner on October 15, 2026. The edits were requested to expand the surrounding backgrounds; the unchanged source photographs remain on the project detail pages. The monocular hand screenshot and quadruped video use their authentic source media, fitted within the same frame without AI processing. The quadruped preview is a silent loop from the owner's real Bilibili demo, with a still frame as its fallback. The earlier hand and fish SVGs remain stored as conceptual illustrations and are no longer used for project previews. Media sources and cover preparation are recorded in `assets/img/PROJECT-MEDIA.md` and `assets/video/README.md`. When replacing media, update the alternative text and captions too.

The site uses `al_folio_core 1.0.15`, `al_folio_cv 1.0.2`, and `al_folio_upgrade 1.0.3`. BibTeX publications and the structured CV retain al-folio’s academic content model. Review the architecture notes and local overrides before upgrading the upstream runtime.
