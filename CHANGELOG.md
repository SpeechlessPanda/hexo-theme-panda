# Changelog

All notable changes to [hexo-theme-panda](https://github.com/SpeechlessPanda/hexo-theme-panda) are documented here.

## [1.3.0] - 2026-12-28

### Added

- Opt-in inline annotations on posts and series chapters, with a count above the comments, full-range highlights for long selections, deep links, and a separate Giscus discussion per selection. Existing article comments and memos keep their original mapping.

### Fixed

- A lightbox library that fails to load (`lightbox: fancybox` / `medium_zoom` ships from a CDN) no longer aborts page initialisation. `loadLightbox` dereferenced `Fancybox` unguarded, so a blocked or offline CDN threw during init; on the shuoshuo page the caught error replaced the whole rendered list with an error icon. Images now degrade to plain `<img>` and the rest of the page finishes rendering.

## [1.2.1] - 2026-11-20

Patch release. No configuration you already wrote changes meaning, and no documented key was removed. Discovery outputs keep the 1.2.0 defaults.

### Added

- `hexo new post` now scaffolds `ai_readable: true` and `markdown: true` next to `updated: false` and `sticky: false`, so the per-post discovery switches are visible instead of only documented. Existing keys are never duplicated, and an existing opt-out (`ai_readable: false`) is left untouched.

### Fixed

- Fresh installs use a packaged favicon. Standalone `home` layouts keep authored content when the optional about source is missing.
- Discovery uses Hexo's parsed overrides, preserves authored robots/sitemap files, checks page-level `noindex`, and links to mirrors and supported resources that actually exist. Rights pages reflect the configured license and AI preference, and render Markdown policy notes.
- Native dialogs make mobile navigation and full-screen code keyboard operable. PJAX clears reading-mode controls, scroll progress uses the current document, link attributes are preserved, and Chinese translation preserves code and editable text.
- Search treats index text and URL attributes as data, keeps legitimate highlights, and handles long Unicode queries without stalling.
- Per-post booleans written as quoted YAML strings (`ai_readable: "false"`) now behave like their bare forms. `!== false` read the string as "on", so a quoted opt-out silently kept the post in llms.txt, the Markdown mirrors and the `/ai/` portal; the config layer already accepted both spellings.
- Sites under a sub-path (`root: /blog/`) emit the home page's `WebSite` JSON-LD; the guard used to compare the root-relative URL with `/`, so it never matched. A post without an explicit `updated:` reports its publish date as `dateModified` instead of the checkout mtime.

### Changed

- JSON-LD structured data ships on by default; set `structured_data.enable: false` to stop emitting it.
- Build work no longer scans the complete mirror table for every page or classifies the complete post model during every series chapter render. Temporary test sites no longer depend on the maintainer's blog checkout.
- `ai_readable` and `markdown` still mean "on" when absent, so posts that predate these switches stay discoverable; the scaffold only makes the default explicit in new files.

## [1.2.0] - 2026-11-20

AI-readable release with the surfaces **on by default**. A site that upgrades gets `robots.txt`, `sitemap.xml`, `llms.txt`, Markdown mirrors, `/ai/` and `/rights/` without configuring anything, all derived from its own posts and config. Also restores the social icon row to the author card, under the Follow Me button.

### Changed

- `ai_readable.enable` now defaults to `true`, and `site_discovery.robots.provider` / `sitemap.provider` default to `panda`. The 1.1.10 release shipped all of them off; the outputs need no user input, so requiring configuration only hid them.
- The AI reading entry moved back into the author card's social row, directly under the Follow Me button (`layout/includes/widget/card_author.pug`). 1.1.10 put a second row at the bottom of the home about content, which pushed the icons thousands of pixels down the page and left the card's row empty. `layout/includes/panda/follow-row.pug` and `scripts/helpers/home_follow.js` are gone; `layout/includes/header/social.pug` keeps a `slot` argument so the decorative hero row still omits the robot. `portal.social_icon.show_on_home` and `portal.social_icon.row_title` were removed with the row they configured.
- A generator conflict is no longer always fatal. `scripts/panda/lib/explicit-config.js` reads `_config.panda.yml` itself (Hexo merges that file into `theme.config` before any filter runs, so the object cannot tell user values from defaults): an explicit `provider: panda` next to a plugin keeps the loud, named error, while an inherited default steps aside and warns once. An upgrade therefore never breaks a build that already runs `hexo-generator-sitemap` or `hexo-generator-robotstxt`.
- `hexo panda verify-ai` checks the robot icon in the author card, on the page the site actually serves at its root, instead of the old home-only row.

### Removed

- `portal.social_icon.show_on_home`, `portal.social_icon.row_title`, and the `ai_readable.portal.follow_title` translation key (all only configured the removed home row).

### Docs

- `README.md` / `README_CN.md`: defaults updated, the 1.1.9 → 1.1.10 migration section replaced with 1.1.10 → 1.2.0, including the plugin-conflict policy, how to opt back out, and an explicit answer on automatic regeneration.

## [1.1.10] - 2026-11-19

AI-readable release: optional `robots.txt` / `sitemap.xml` generators, `llms.txt`, Markdown mirrors, an `/ai/` reading guide and a `/rights/` policy page, plus `hexo panda verify-ai`. Every feature is off by default.

### Added

- `scripts/panda/discovery.js`: one generator (`panda-discovery`) emits every new route. Content is collected once per build by `scripts/panda/lib/content-collect.js` and cached in `scripts/panda/lib/discovery-state.js`, so llms.txt, the sitemap, the mirrors and the portal never rescan the models or re-read files. State resets in `generateBefore`, so `hexo server` picks up edits instead of serving the first build's content.
- `scripts/panda/lib/robots.js`: `robots.txt` generator with `balanced` / `permissive` / `custom` policies. Distinguishes search crawlers (allowed), user-triggered agents (`ChatGPT-User`, `Google-Agent` — configurable and documented as outside robots' reach) and model training (`GPTBot`, `ClaudeBot` denied; `Google-Extended` opt-out; `__usage_ai-training` per the AIPREF Internet-Draft, explicitly labelled as a draft rather than an RFC). Emits an absolute `Sitemap:` URL and refuses to register when another plugin already claimed the path.
- `scripts/panda/lib/sitemap.js`: built-in `sitemap.xml`. Absolute HTTPS URLs, `lastmod` only from a real content date, no `changefreq`/`priority`. In `external` mode the theme still marks noindex/excluded content as `sitemap: false` so `hexo-generator-sitemap` honours the same rules instead of silently listing drafts.
- `scripts/panda/lib/llms-txt.js`: llms.txt v2 output (H1, blockquote summary, background, H2 sections) with `recent_posts` as a hard cap, user-defined extra sections, and links that prefer the Markdown mirror.
- `scripts/panda/lib/markdown-mirror.js`: Markdown mirrors converted from the raw front-matter-stripped source, not from rendered HTML. Converts `note`/`tabs`/`hideToggle`/`hideBlock`/`hideInline`/`timeline`/`gallery`/`series`/`asset_img`/`flink`/`label`/`btn` to semantic Markdown, keeps unknown tags' content and reports the tag name once per build, strips front matter into a metadata block, and absolutizes relative links and images against the page URL (code fences and inline code untouched).
- `<head>` discovery links via `layout/includes/head/discovery.pug` + the `ai_discovery_links` helper: `rel="alternate" type="text/markdown"` only for pages that actually got a mirror, and `rel="describedby"` for llms.txt.
- `layout/ai-portal.pug` + `source/css/_panda/ai-readable.styl`: `/ai/` reading guide (intro, topics, featured/recent posts, series, projects, resource links) reusing the theme's cards, gradients, dark mode and mobile layout. `layout/rights.pug`: `/rights/` policy page built from `post_copyright` (`license: inherit`) with a separate AI-usage preference.
- `layout/includes/panda/follow-row.pug` + `scripts/helpers/home_follow.js`: the home about area owns the social row when `home_about` is active, appending the AI link **after** the existing icons; `card_author` omits its AI icon on that page so the icon never renders twice. Adds `title`, `aria-label` and keyboard focus. `layout/includes/header/social.pug` is now the single implementation for all three call sites (hero, author card, home row).
- `scripts/panda/lib/verify.js` + `scripts/panda/verify-ai.js`: `hexo panda verify-ai` reads the generated `public/` directory (so a stale or partly-deleted deploy is caught, not re-rendered and approved) and checks robots groups and absolute Sitemap URL, llms.txt structure and resolvable mirror links, sitemap URLs that map to generated pages with no excluded/noindex entries, mirror coverage and leaked front matter/HTML/Hexo tags, `alternate`/`describedby` correctness, the portal and rights pages, the home icon's position/order/`aria-label`/`title`, and excluded-source leakage. Exits non-zero on failure.
- `site_discovery` and `ai_readable` config blocks, mirrored in `_config.yml` and `scripts/common/default_config.js`, with per-key validation in `scripts/panda/lib/discovery-config.js`. Invalid values fall back to the documented default and are reported once, with the exact key.
- Front-matter switches shared by every output: `noindex`, `robots: noindex`, `sitemap: false`, `ai_readable: false`, `markdown: false`.
- Six-language strings for all new UI text (`default`, `en`, `zh-CN`, `zh-TW`, `zh-HK`, `ja`, `ko`).
- `.github/workflows/ci.yml`: matrix over Node 22/24 and Hexo 5.3.0 (declared minimum) / latest, `npm test`, plus a job that installs the minimum supported Hexo and runs the real build + `verify-ai`.

### Changed

- `README.md` / `README_CN.md`: the Node.js badge and the requirements section said `>= 18` while `package.json` declares `>= 22`; both now say 22. Added a full AI-discovery section and a 1.1.9 → 1.1.10 upgrade guide (provider table, conflict detection, enabling the icon, CI snippet, a recommended personal-blog config).
- `markdown-mirror` link rewriting masks code spans and fences before rewriting `[text](target)`, so a documentation snippet containing Markdown syntax is never altered.

### Fixed

- `scripts/panda/highlight-languages.js` called `hexo.extend.highlight.query()`, which only exists from Hexo 6.0. On the declared minimum (5.3.0) the `after_init` filter threw `Cannot read properties of undefined (reading 'query')` and **every build failed**, so the `engines` range was untrue. The filter now returns early when the registry is absent; the fish/typst grammar registration still works on both versions. Verified against a real Hexo 5.3.0 install: `npm test` 167/167 and the build suite 17/17.
- The external-sitemap filter assigned `sitemap: false` to the objects `Model#toArray()` returns. Those are fresh `Document` clones, so the assignment was discarded before the sitemap plugin ever read the record: noindex pages and series `index.md` sources stayed in an external `hexo-generator-sitemap` output. The flag now goes through `updateById`, and the build test asserts the persisted value.
- A locale file missing one of the 171 theme keys fell back to English silently. A test now asserts every locale defines exactly `default.yml`'s key set, so a forgotten translation fails the suite instead of shipping a half-localized UI.
- A test that throws inside `describe` was counted as zero cases rather than a failure, so a broken suite could look green. The affected suite is fixed and the run is now checked by case count.
- The built-in sitemap listed every tag and category term even when no taxonomy generator was installed, so those URLs 404'd. Entries now require the corresponding `tag`/`category` generator to be registered (a stable signal, unlike route presence, which depends on generator order), with a one-per-build hint naming `hexo-generator-tag`/`-category`.
- Site-wide `robots.allow` paths were emitted bare (`/public/`) instead of `Allow: /public/`, producing an unparsable robots.txt group. Both the wildcard and the search-crawler group now prefix the directive.
- `encodePath` double-encoded already-encoded paths and left `?`/`#`/`%` raw, so a post whose file name contains them produced a truncated or invalid URL. Characters are now decoded once, encoded once, and reserved ones escaped for a path.
- `convertUnknown` looped forever on the first tag: `paired` lacked the `/g` flag, so `RegExp#exec` returned the same match at index 0 and the `m.index >= out.length` guard never fired. Any post with an unsupported tag hung the build. It now scans with `/g` and ignores `{% endfoo %}` closers when collecting tag names.
- `ai_readable: false` posts were still listed in llms.txt and could be selected as featured posts; entry selection now filters on the flag (the sitemap keeps them, as documented).
- Series index mirrors linked chapters with root-relative URLs; chapter links are now absolute, since an agent may read the mirror from a cache or a repository.
- Sitemap and llms.txt advertised `…/index.html`; generated routes are normalized to the directory form readers and agents actually request.

### Tests

- `test/discovery.test.js`: 76 cases over config normalization (invalid provider/path/path_style reported, `site_discovery.enable: false` forcing `external`), URL math (sub-path, CJK encoding once, mirror path styles, relative-link resolution), content collection (`noindex`/`sitemap:false`/`ai_readable:false` independence, exclude globs with `**` and `?`, series chapter ordering, series-index exclusion, shuoshuo/404 pages, explicit vs. publish `updated`, description truncation), sitemap XML escaping/dedup/no-invented-fields, llms.txt selection and rendering, Markdown conversion (theme tags, unknown tags kept + reported, link absolutization, code fences untouched, series chapter list) and every verify check, including the negative cases (missing mirror, noindex in sitemap, front matter leak, relative Sitemap line, robot icon not last, leaked source path).
- `test/discovery-build.test.js`: real Hexo builds, nine of them in throwaway sites (21 cases). The main site covers a sub-path `root: /blog/`, a series folder, a CJK title, a noindex post, a config-excluded post, a `shuoshuo` page and a `layout: home` about page; it asserts the generated `robots.txt`, `sitemap.xml`, tag/category inclusion, `llms.txt`, mirrors, `<head>` links, portal/rights pages, the home Follow Me row ordering, that the AI icon renders exactly once, and that `hexo panda verify-ai` passes on `public/` — plus a second run with a deleted mirror and a broken Sitemap line that must set `process.exitCode = 1`. Separate builds prove: shipped defaults emit no discovery route at all; `provider: disabled` writes neither file and does not touch the models; memo pages and `<post>/u/<hash>/` feed stubs are never indexed; a CJK permalink under a sub-path root keeps one encoding across sitemap, llms.txt, the mirror route and the head links (with `#` percent-encoded so the URL is not truncated); a registered `sitemap` generator aborts a `panda`-mode build with the plugin named; external sitemap mode persists `sitemap: false` on noindex posts and series indexes without writing its own files. Every test skips with a clear message when no Hexo installation with the renderers is reachable.
- `scripts/common/default_config.js` mirrors `_config.yml` key for key (asserted by a test comparing the normalized key set); `npm test` covers 174 cases, all passing.


### Added

- Heading anchors are now a theme feature instead of per-site code. An `after_post_render` filter (`scripts/filters/post_anchor.js` + `scripts/panda/lib/anchor.js`) gives every `h1-h6` in posts and pages a stable, document-unique `id` and an `a.headerlink` permalink. Existing ids are preserved so published deep links keep working; duplicates get `-2`/`-3` in document order; missing ids are slugized from the heading text (CJK preserved) and fall back to `section-N`. This also fixes real collisions: a markdown renderer assigns ids per render call, so the same heading inside a `{% hideToggle %}`/`{% tabs %}` block and in the body received the same id and the second one was unreachable from the TOC and from any permalink.
- `source/js/anchor.js`: reveals a fragment target that sits inside a closed `<details>`, an unopened hide-block/hide-inline or an inactive tab before alignment (the browser otherwise sets the hash and never scrolls), re-aligns for layout drift from webfonts/lazy images inside a 1.2s window that stops on first reader input, and copies the absolute URL when `#` is clicked. Every heading target reserves the fixed nav height via CSS `scroll-margin-top` (`--panda-anchor-offset`, refined at runtime from the real nav height), so deep links work with JS disabled.
- Config: `anchor.enable` (default `true`), `anchor.copy_link` (default `true`). `anchor.click_to_scroll` now works as documented — clicking anywhere on a heading copies its permalink and jumps to it.
- `source/js/anchor.js` reads the theme config through the bare `GLOBAL_CONFIG` binding rather than `window.GLOBAL_CONFIG`. `head/config.pug` emits `const GLOBAL_CONFIG = {...}` in an inline classic script, which is a script-scope lexical binding and never a `window` property, so the `window.` form silently produced `undefined`: `anchor.copy_link: false` and `anchor.click_to_scroll: true` were dead config, and the copy snackbar never appeared. The rest of the theme already used the bare identifier.
- `scripts/filters/post_anchor.js` drops the renderer's empty `<a class="markdownIt-Anchor"></a>` placeholder (0×0, invisible, and it leaked a leading space into TOC text) and keeps a renderer anchor that carries a visible custom symbol, pointed at the final id.

### Removed

- Dead `anchor.click_to_scroll` CSS. Its selector (`a.headerlink`) never matched under `hexo-renderer-markdown-it-plus` (which emits `markdownIt-Anchor`) and the block only ever moved the renderer's empty anchor over the heading.

### Tests

- `test/heading-anchor.test.js`: slug/permalink generation, CJK slugs, duplicate suffixing, the renderer-collision regression (a generated id must never steal an existing id declared later), id preservation, empty-anchor removal, custom-symbol retention, label escaping, idempotence, non-string/no-heading input.
- `test/anchor-client-config.test.js`: runs the real `source/js/anchor.js` in a fresh `vm` realm that reproduces `head/config.pug`'s `const GLOBAL_CONFIG` (visible to later scripts, absent from `globalThis`); asserts `click_to_scroll: true` copies the absolute permalink, `click_to_scroll: false` stays inert, and `copy_link: false` suppresses the copy. Reverting to `window.GLOBAL_CONFIG` makes the first case fail.
- `test/_smoke_anchor.js`: real Hexo build in a throwaway site; asserts unique heading ids, every permalink and TOC link resolving, CJK label, `scroll-margin-top` in the compiled CSS, and `js/anchor.js?v=<version>`.

## [1.1.9] - 2026-11-01

### Fixed

- Memo comment areas stayed collapsed after a refresh when the only activity on that memo's Giscus discussion was an emoji reaction. Build-time counting read `comments.totalCount` and ignored `reactions.totalCount`, so an emoji-only discussion was stored as `commentCount: 0` and the page treated it as having no comments. The count is now comments plus discussion reactions: a written comment still expands, an emoji-only discussion expands the same way, and a discussion with neither stays collapsed. The page still expands only when `commentCount > 0`.

### Tests

- `test/memo-comment-count.test.js`: written comment, emoji-only, both, neither, missing fields, and title indexing.

## [1.1.7] - 2026-10-19

### Fixed

- `updated:` front-matter written with YAML quotes was read as a real revision date. `explicitUpdated()` compared the raw scalar against `false|null|~`, so `updated: "false"`, `updated: 'null'`, `updated: "~"` and `updated: ""` all counted as an explicit revision — every subscriber got an "old post revised" notification for a post that was never revised. Values are now unquoted (one layer, then trimmed) before the falsey check; quoted real dates still count.
- Duplicate front-matter keys when a space precedes the colon. YAML allows `sticky : true`, but the presence checks in `ensurePostDefaults()` required the colon to hug the key name, so a second `sticky: false` was appended beside the existing one. YAML resolves duplicate keys with last-one-wins, silently discarding the author's own value. Presence detection now lives in `HAS_UPDATED_RE` / `HAS_STICKY_RE` and accepts both spellings.
- Repository line endings. The project had no `.gitattributes`, so a Windows checkout with `core.autocrlf=true` produced CRLF for all 219 source files against LF in the index. Three files ended up with *mixed* endings (`w/mixed`), because autocrlf treats a missing final newline differently — `source/js/utils.js` (365 CRLF + 2 LF), `source/css/index.styl` (14 CRLF and no trailing newline) and `layout/includes/third-party/chat/index.pug` (5 CRLF + 4 LF). These are consumed directly by the browser and the Stylus pipeline, so this was a real correctness risk, not just diff noise. Added `.gitattributes` pinning LF for templates/scripts/styles/config, marked `source/img` bitmaps `binary`, normalised the three files and gave `index.styl` its missing trailing newline. Verified via a fresh clone: zero CR bytes.

### Tests

- `test/post-updated.test.js` was reporting 2 failures and 7 cancellations while every assertion actually passed. The parent tests were declared as `t => {...}` and never awaited their subtests; `t.test()` returns a Promise, so the parent returned synchronously and was judged complete, cancelling every subtest that had not drained. The symptom — first subtest passes, the rest report `test did not finish before its parent and was cancelled` — reads like a code defect and is not. Parents are now `async` with each subtest awaited. Confirmed beforehand that the module under test was correct by executing every assertion standalone. The other four files use `describe`/`it` (synchronous in `node:test`) and were unaffected; left untouched.
- Suite: **49/49** (was 37 pass / 2 fail / 7 cancelled), plus 4 new regression cases covering quoted falsey `updated` values, quoted real dates, and space-before-colon keys.

### Release audit

| Check | Result |
|-------|--------|
| Dependency / security | No dependency change. New code: one string helper (`unquoteYamlScalar`) and two regex constants. No network surface. |
| Tests | `node --test test/*.test.js` **49/49**, 0 fail, 0 cancelled. |
| Packaging | Version bump is load-bearing: local asset URLs read `package.json`, so 1.1.7 is also the cache-bust. `.gitattributes` is not published (not in npm `files`). |
| Runtime smoke | Real site (`D:/project/blog`, Hexo 8.1.2) rebuilt against the working tree: 30 files generated, `verify-feed` 58 entries with unique `link`/`id`, 38 memo path-style ids. |
| Content / assets | No user-visible feature change; the two fixes only affect posts that use quoted or space-before-colon front-matter spellings. |
| Deferred | npm publish is manual (`npm publish` after this GitHub release). Edited memos still don't resurface in the feed (no `updated` concept in `shuoshuo.yml`). |


## [1.1.6] - 2026-09-28

### Added

- Built-in sample memo: while `source/_data/shuoshuo.yml` is missing/empty, the theme injects one sample entry ("Hello, it's my blog!") into the Data model at `generateBefore` (removed at `generateAfter`, never persisted to `db.json`), so a fresh site shows the timeline, latest-memo card, standalone page and feed entry working end to end. The first real entry replaces it everywhere.
- `hexo new` posts now scaffold `updated: false` (scripts/panda/updated-scaffold.js, `hexo.on('new')` — site scaffolds always win over theme-side scaffold defaults, so the post-creation rewrite is the reliable seam). `false`/`null`/empty `updated:` values mean "never revised" and never trigger a re-push; flipping to a real date re-pushes once, and every subsequent edit re-pushes exactly once more (smoke phases 6-7: second revision gets a fresh hash id, an unchanged rebuild does not move it). Update-identity logic extracted to `scripts/panda/lib/post-updated.js` with unit tests (`test/post-updated.test.js`, 12 cases).
- New posts also scaffold `sticky: false` (same `hexo.on('new')` hook; added independently of `updated:`, either missing key is inserted after `date:`). Series chapters are covered too — they are ordinary posts under `_posts/<series>/`, and smoke phase 8 pins that an explicit `updated:` on a chapter produces the hash-stub re-push entry (`/S8SERIES/ch1/u/<hash>/`) with an on-disk stub page, while the series `index.md` never enters the feed.

### Fixed

- RSS false re-push on CI: post update-notification ids derived from `post.updated`, which under Hexo's default `updated_option: mtime` is the file mtime — checkout time on CI (GitHub Actions, Netlify, ...). Any rebuild (e.g. adding a memo) re-pushed every old post with a fresh `<post>/u/<timestamp>/` id; readers surfaced the newest one, i.e. "adding a 碎碎念 re-pushes the latest blog post". Re-push now requires an explicit front-matter `updated:` holding a real date (`false`/`null`/empty don't count; mtime is ignored), and the stub id is a content hash of the raw file instead of a timestamp: same content → same id on every machine, any edit → exactly one fresh notification. Sites that relied on mtime-based re-push should add `updated:` to the post's front-matter when revising it. Upgrading reverts mtime-stubbed posts to their permalink id once (a one-time, bounded reader notification).
- Memos with dates in ISO `T` form (`2026-08-12T08:15`) or date-only were silently dropped from the feed (`parseMemoDate` accepted only `YYYY-MM-DD HH:mm[:ss]`). Both forms now parse, and a memo that still fails is skipped with a build warning naming the bad value instead of vanishing silently.

### Tests

- New `test/_smoke_feed.js`: three-phase CI simulation (fresh-checkout mtimes per build, `db.json` deleted) asserts post/memo entry ids stay stable across builds, a newly added memo appears, ISO-`T` memo dates enter the feed, and an explicit `updated:` post gets a hash stub id plus an on-disk stub page. Red before the fix (`post id unstable across CI builds`), green after. Full suite `node --test test/*.test.js` 33/33; real site (`D:/project/blog`, Hexo 8.1.2) rebuilt against the working tree: all 33 memo entries intact, all post ids stable permalinks, zero mtime stubs; installed 1.1.5 package restored afterwards.
- Sample memo: smoke phase 5 asserts it appears in the feed, on the `/memos/` timeline page and as a standalone page when the data file is absent. The first locals-based injection attempt went red here — Hexo rebuilds `locals.data` from the Data model on every generate — the shipped implementation injects at the Data-model seam (`generateBefore`/`generateAfter`).

### Release audit

| Check | Result |
|-------|--------|
| Dependency / security | No dependency change. New code is local-only: front-matter regex parsing, sha1 of raw file bytes (Node built-in `crypto`), one Data-model insert/remove per generate, one `hexo.on('new')` file rewrite. No network surface. |
| Tests | `node --test test/*.test.js` **46/46** (12 new post-updated cases). Smokes green: feed (8 phases: CI-mtime stability, new memo, ISO-`T` date, explicit-updated stub, sample memo, repeated-revision, no-change stability, series chapter), series, nav band, hideToggle, blog header. |
| Packaging | New files live under `scripts/` (already in npm `files`). Version bump is load-bearing: the local `?v=` reads `package.json`, so 1.1.6 is also the cache-bust. |
| Runtime smoke | Real site (`D:/project/blog`, Hexo 8.1.2) via `pnpm patch`: clean rebuild 136 files, `verify-feed` 53 entries unique link/id, 33 memo path ids, zero mtime stubs; `hexo new` and `hexo new --series` chapters both scaffold `updated: false` + `sticky: false`, series `index.md` untouched. |
| Performance | One sha1 over each post's raw bytes per build (≤20 posts by `post_limit` for the id, regex on front-matter head only); one model insert/remove per generate. No render-path or runtime JS change. |
| Docs | README EN/CN (feed identity, scaffold keys, sample memo, memo date formats), `_config.yml` comments, this changelog. |
| Content / assets | Sample memo is plain text, no new fonts/CDN/images. |
| Deferred | npm publish is manual (`npm publish` after the GitHub release). Edited memos still don't resurface in the feed (no `updated` concept in `shuoshuo.yml`). Update-stub pages of superseded hashes 404 on CI builds (pre-existing, same as timestamp stubs). |


## [1.1.5] - 2026-09-23

### Fixed

- Scrolled nav band no longer zooms into the middle of the background photo. `background-size: cover` on the 60px `#nav` box sized the image against that bar, so the window showed a random mid-slice instead of the top of `#web_bg`. The band now paints a viewport-sized `#nav::before` (`100vw×100vh`, `cover`, `center`, clipped to 60px). Rest-state `#nav` stays transparent. iOS still drops the image layer and keeps the scrim + blur.

### Changed

- Upgrading docs: note that a registry mirror which has not caught up yet makes `npm update` report "Already up to date" while a newer release exists on npm — pin the version instead (`npm install hexo-theme-panda@latest`).

### Release audit

| Check | Result |
|-------|--------|
| Dependency / security | No dependency change. CSS-only: one extra pseudo-element on the scrolled nav, no network, no filesystem writes. |
| Tests | `node --test test/*.test.js` **33/33**. `test/_smoke_nav_band.js` single / array / color. Smoke now pins `::before`, `100vw`/`100vh`, `clip-path`, and forbids `background-attachment: fixed` on the 60px box. Existing smokes (blog header, series, hideToggle) pass. |
| Packaging | Same `files` as 1.1.4. Version bump is load-bearing — the local `?v=` reads `package.json`, so 1.1.5 is also the cache-bust. |
| Runtime smoke | Isolated nav-band generate smoke: single / array / color. Real site (`D:/project/blog`, Hexo 8.1.2) rebuilt against the working tree: start banner `1.1.5`, closing line `[panda] theme 1.1.5 · Hexo 8.1.2 · 145 files generated`, footer `Panda 1.1.5`, assets `?v=1.1.5`. Restored the installed 1.1.4 package afterwards. |
| Performance | One extra composited layer on the 60px bar while scrolled. No extra JS listeners. |
| Docs | README EN/CN "Website background & nav band", `_config.yml` comments, this changelog. NOTICE unchanged (behavior, not a new feature). |
| Content / assets | No new fonts, no CDN. |
| Deferred | npm publish is manual (`npm publish` after the GitHub release). |

## [1.1.4] - 2026-09-22

### Added

- `hexo generate` now closes with `[panda] theme X.Y.Z · Hexo A.B.C · N files generated`. Hexo's own summary line counts files but never names the theme that wrote them, so after an upgrade there was no place to check which version actually produced a build — the footer and the `?v=` cache-bust only describe output that is already in front of you. On a CI-built site the log line is the only witness, and it now names the theme, the Hexo version and the file count.
- `🔄 Upgrading` section in README / README_CN: the two commands that make an upgrade real (`npm update` + `hexo clean && hexo generate`), why each half matters, the CI case (commit `package.json` and the lockfile, or the deployed site keeps rendering the pinned version), and a four-row table for confirming the bump landed.

### Release audit

| Check | Result |
|-------|--------|
| Dependency / security | No dependency change. New file is one `generateAfter` listener that reads `package.json` and logs; no network, no filesystem writes. |
| Tests | `node --test test/*.test.js` 33/33. `test/generate-report.test.js` covers the emitted line (theme version must match `package.json` exactly, hexo version, file count), the zero-route case, and a hexo instance with no router. |
| Packaging | `scripts/events/generate-report.js` ships inside the existing `scripts` entry of `files`; nothing new to include. Version bump is load-bearing as before — the local `?v=` reads `package.json`, so 1.1.4 is also the cache-bust. |
| Runtime smoke | Real site (`D:/project/blog`, Hexo 8.1.2) rebuilt against the working tree: start banner `1.1.4`, closing line `[panda] theme 1.1.4 · Hexo 8.1.2 · 58 files generated`, footer `Panda 1.1.4`, assets `?v=1.1.4`. Restored the installed theme and rebuilt, footer back to `Panda 1.1.3`. |
| Performance | One string interpolation on `generateAfter`, outside every render path. |
| Docs | README EN/CN install stub now points at the new `🔄 Upgrading` section instead of repeating a one-line command; `_config.yml` untouched; this changelog. |
| Content / assets | No new fonts, no CDN, NOTICE unchanged. |
| Deferred | None. |

## [1.1.3] - 2026-09-21

### Changed

- npm install is now a single command: `npm install hexo-theme-panda`. The renderers Panda needs (`hexo-renderer-pug`, `hexo-renderer-stylus`, `hexo-util`, `moment-timezone`) are already declared in the theme's own `dependencies`, so every package manager installs them automatically — the README's extra renderer flags were redundant. Git clone is now documented as the "hacking on the theme" path, not the default.

### Added

- The build warns when Panda loads from a vendored `themes/` copy. Hexo resolves `themes/<theme>` **before** `node_modules/hexo-theme-<theme>` (`hexo/lib/hexo/load_config.js`), so a leftover clone silently shadows the npm package and `npm update hexo-theme-panda` appears to do nothing while the old theme keeps rendering. The warning names the directory it loaded from and tells you which of the two modes you are in.

### Release audit

| Check | Result |
|-------|--------|
| Dependency / security | No dependency changes — the four renderers were already declared. Only the README instructions and one `hexo.log.warn` are new. No network surface. |
| Tests | `node --test test/*.test.js` 30/30. Generate smokes (blog header, series ×8, hideToggle, nav band) unchanged and passing. |
| Packaging | Same `files` as 1.1.2. Version bump is load-bearing: the local CDN `?v=` reads `package.json`, so 1.1.3 is also the cache-bust for the new warning and the doc-only changes. |
| Runtime smoke | Temp site with the theme installed from `node_modules`: banner + version render, `theme_dir` resolves to `node_modules/hexo-theme-panda`, no warning. Same site with a `themes/panda` clone present: warning fires and names that directory. |
| Performance | One string compare on `ready`. No render-path change. |
| Docs | README EN/CN installation section (single-command install, `themes/` precedence warning, upgrade command), `_config.yml` untouched, this changelog. |
| Content / assets | No new fonts or CDN. NOTICE unchanged (no upstream delta). |
| Deferred | None. |

## [1.1.2] - 2026-09-21

### Added

- Website background image drives the fixed nav bar. When Butterfly's `background` is an image, `#page-header.nav-fixed #nav` paints the **top band of that same image**, locked to the viewport (`background-attachment: fixed` + `cover` + `center` — the exact geometry `#web_bg` already uses), so the 60px nav window shows the top strip of the rendered page background: same pixels, no seam, nothing scrolls away, and no flat gradient bar pasted on top.
- Legibility by mode: a scrim (`gradient.nav_band_mask_light/dark`) under white / `#eaf4ff` nav text. Measured on a mid-tone 1727×910 photo: 5.0:1 (light) and 5.2:1 (dark). Both the scrims and the text colors are configurable, because a very light or very dark image can need a different tone.
- Config keys: `nav.background_band` (default on), `nav.band_text_light`, `nav.band_text_dark`, `gradient.nav_band_mask_light`, `gradient.nav_band_mask_dark`.
- Random-array `background` keeps the nav on the image `#web_bg` actually picked: the existing random-pick script now also sets `--panda-nav-bg-image` and toggles the `panda-nav-band` class (PJAX send/complete included). A color or CSS-gradient pick falls back to the normal gradient nav.
- iOS Safari fallback: `background-attachment: fixed` degrades to `scroll` there, which would zoom the image into the 60px bar, so `.apple` drops the image and keeps the scrim + blur.
- The band rules live in their own partial emitted after the gradient partial, so they also apply with `gradient.enable: false`.

### Fixed

- Series chapter prev/next could silently fall back to the global date chain. `wrapPostGenerator` wrapped the `post` generator once at script-load time, but `scripts/filters/random_cover.js` also registers `post` and theme script load order is not guaranteed — when it loaded after the wrapper, it replaced it and the series rewiring never ran (chapter pages linked to unrelated posts). The wrapper now tracks what it registered and re-wraps the current generator at `after_init`, so the rewiring survives either load order. Reproduced on ~50% of builds before the fix; `test/_smoke_series.js` now passes 8/8 consecutive runs.

### Release audit

| Check | Result |
|-------|--------|
| Dependency / security | No new dependencies. One build-time helper (`bgImageUrl`, same classification as `getBgPath`), one new pug partial, one extra runtime property write for array backgrounds. No network surface. |
| Tests | `node --test test/*.test.js` 30/30. New generate smoke `test/_smoke_nav_band.js`: single image (`<html>` carries `panda-nav-band`; band rule present with fixed/center/cover; compound `[data-theme='dark'].panda-nav-band` / `.apple.panda-nav-band` gates; every selector inside the band block gated; band emitted after `gradient.nav_light`), array background (no baked class, `var(--panda-nav-bg-image, none)`, script syncs url + `null` for non-images), color background (no band at all). Existing smokes (blog header, series, hideToggle) pass; series smoke re-run 8× to confirm the load-order fix; hideToggle smoke now reads the version from `package.json` instead of pinning `?v=1.1.1`. |
| Packaging | Same `files` as 1.1.1. Version bump is load-bearing: the local CDN `?v=` reads `package.json`. |
| Runtime smoke | Temp site with a real background image, `nav.fixed: true`, scrolled: nav computed `background-attachment: fixed, fixed` / `background-position: 50% 50%` / `background-size: cover` — identical geometry to `#web_bg`. Sampled nav text row: light (109,113,94) → 5.0:1 vs `#ffffff`; dark (104,103,73) → 5.2:1 vs `#eaf4ff`. `.apple` + dark: image layer gone, `backdrop-filter: saturate(1.2) blur(6px)` restored. |
| Performance | One extra background-image on the nav while scrolled; `backdrop-filter` is switched off in the band state (it only blurred content that the band now covers). No extra JS listeners. |
| Docs | README EN/CN feature table + "Website background & nav band" section, `_config.yml` comments, `default_config.js` mirror, NOTICE, this changelog. |
| Content / assets | No new fonts or CDN. Apache-2.0 NOTICE updated. |
| Deferred | None. |

## [1.1.1] - 2026-09-18

### Added

- `{% hideToggle %}`: expanded blocks show a bottom collapse bar that closes the section and scrolls back to its header — long sections no longer need scrolling to the top. Centered ghost style (grey text, hover uses the theme color), not a second grey title bar. i18n: zh-CN/zh-HK 收起, zh-TW 收合, en Collapse, ja 閉じる, ko 접기.

### Fixed

- Theme asset URLs include `?v=<package version>`. Shipping the hideToggle JS/CSS without bumping the version left returning visitors on cached 1.1.0 `main.js` / `index.css` (button with no handler, no styles). 1.1.1 is the cache-bust.

### Release audit

| Check | Result |
|-------|--------|
| Dependency / security | No new dependencies. Collapse handler is a click on existing article markup; no network surface. |
| Tests | `node --test test/*.test.js` (hideToggle HTML / i18n fallback / hideInline+hideBlock unchanged, plus existing series / page-type). Generate smoke: `test/_smoke_hide_toggle.js` (`{% hideToggle %}` emits `.toggle-collapse` + zh-CN 「收起」, asset URLs `?v=1.1.1`). |
| Packaging | Same `files` as 1.1.0. Version bump is load-bearing: local CDN `?v=` reads `package.json`. |
| Runtime smoke | Temp site generate of a post with hideToggle: details.toggle + bottom button + i18n label. Live demo already shipped the same markup via the vendored blog copy. |
| Performance | One extra `<button>` per hideToggle; click handler is the existing article-level listener (no extra querySelectorAll gate). |
| Docs | README EN/CN feature table + usage note, NOTICE, this changelog. |
| Content / assets | No new fonts or CDN. Apache-2.0 NOTICE updated. |
| Deferred | None. |

## [1.1.0] - 2026-09-18

### Added

- Blog series: a one-level folder under `source/_posts` with a required `index.md` (`title` + `description`, no `date`) becomes one card on the post stream. Sibling markdown files are chapters: listed on `/series/<folder>/`, hidden from the stream, still RSS entries.
- Mixed listing: independent posts and series cards share one newest-first stream. A series card's date is its latest chapter. Empty series (index only) are omitted.
- In-series prev/next only walks sibling chapters. Independent posts keep their own neighbor chain.
- CLI: `hexo new series "<folder>"` writes `_posts/<folder>/index.md`; `hexo new --series "<folder>" "<title>"` writes a chapter (creates `index.md` if missing). Folder names are not slugized.
- Folder-only regroup: drag existing posts into the series folder — no extra front-matter — and they leave the stream on the next generate.
- Distinct from Butterfly's `{% series %}` tag (`series.enable` stays off). Config key: `blog_series` (default on).

### Fixed

- Relocated post stream (`index_generator.path` other than `/`) uses the inner-page header (short banner + `page.articles` title) instead of the homepage full-screen typewriter.
- Terminal welcome banner rules and version sit at PANDA letter width.

### Release audit

| Check | Result |
|-------|--------|
| Dependency / security | Theme deps: `hexo-renderer-pug`, `hexo-renderer-stylus`, `hexo-util`, `moment-timezone`. No new network-facing surface; series is local filesystem + Hexo generators. `hexo-util` added so git-clone installs resolve `url_for` without relying on a site transitive. |
| Tests | `node --test test/*.test.js` (classify / mix / paginate / CLI path / rewrite / page-type). Generate smokes: `test/_smoke_series.js`, `test/_smoke_blog_header.js` (`/` full_page + typewriter; `/blog/` `not-home-page` + `page.articles`). |
| Packaging | npm `files` includes layouts, scripts, languages, source, `_config.yml`, LICENSE, NOTICE, READMEs, CHANGELOG. Tests and `docs/superpowers/` stay out of the tarball. |
| Runtime smoke | Temp site generate: index mixes series card + independents by latest-chapter date; series landing lists chapters newest-first; Atom feed includes chapters not the unpublished index; chapter pages show series badge and in-series pagination only. `hexo new series` / `hexo new --series` paths verified. Relocated listing (`index_generator.path: /blog`) uses inner-page header; `/` with `layout: home` keeps the full-screen hero. |
| Performance | Series classification is one pass over `Post` at generate; listing pagination reuses the index generator contract. Page-type check is O(1) per render. No extra runtime JS. |
| Docs | README EN/CN, `_config.yml` comments, i18n (`blog_series.*`), NOTICE, this changelog. |
| Content / assets | No new third-party fonts or CDN. Apache-2.0 NOTICE updated. |
| Deferred | Not converting the demo blog's existing standalone posts into a series. Butterfly `{% series %}` tag remains unused. Nested folders deeper than one level under `_posts` stay ignored. |

## [1.0.0] - 2026-09-17

Initial public release. Fork of hexo-theme-butterfly 5.7.0 with memos, Atom feed, OG images, home-as-about, and gradient visuals.

[1.2.1]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.2.0...1.2.1
[1.2.0]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.1.10...1.2.0
[1.1.10]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.1.9...1.1.10
[1.1.9]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.1.7...1.1.9
[1.1.7]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.1.6...1.1.7
[1.1.6]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.1.5...1.1.6
[1.1.5]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.1.4...1.1.5
[1.1.4]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.1.3...1.1.4
[1.1.3]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.1.2...1.1.3
[1.1.2]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.1.1...1.1.2
[1.1.1]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.1.0...1.1.1
[1.1.0]: https://github.com/SpeechlessPanda/hexo-theme-panda/compare/1.0.0...1.1.0
[1.0.0]: https://github.com/SpeechlessPanda/hexo-theme-panda/releases/tag/1.0.0
