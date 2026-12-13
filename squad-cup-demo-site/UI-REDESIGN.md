# Demo site redesign: "Elite" theme

Demo site only (`squad-cup-demo-site/`). Local, not deployed. The live site and `prototype/` / `demo/` are unchanged.

## Reference
Behance: "Esports Analytics and Statistic Website" (RAGEBITE / StatsEdge). From it we took the layout ideas only; no artwork or logos:
- a top navigation bar;
- slanted uppercase headings with a small accent bar;
- dense match rows grouped by date;
- a featured "next match" strip with a big start time;
- a match page header with a stats strip;
- a partner logo row;
- tall bar charts.

## Analysis (before)
**Player view**
- Navigation was a narrow icon rail inside a framed window. Labels showed only on hover, and the content scrolled inside the frame.
- Many accent colours: violet buttons, one colour per menu icon, coloured team chips, coloured badges and flying embers.
- Match lists were cards in a grid. You had to read every card to find the next match; there was no time order or date grouping.
- Sponsors were visible only before the tournament started.
- The match page was just a title and a table, with no summary.

**Admin view**
- The dashboard is functional: KPI cards, alerts, timeline, group progress and results.
- There were no analytics: nothing showed how the stage is going (top teams, kills trend).
- The look was the same multi-colour violet style.

## What changed
- `elite.css` (new; loaded after `app.css`):
  - **Palette (13 Dec, changed from gold):** cyan main colour in shades (`#22c3ee`, light `#7fe3f8`, deep `#0e8fb5`), and light green `#a6e36b` for decoration (heading bars, dots, date markers), success badges and leaders (first place, totals). Red is kept only for LIVE and errors.
  - **Background:** near-black blue-charcoal with large soft diagonal smoky bands, a fine hex mesh (9 px cells) that is strongest at the top-right and fades out to the left and bottom, and dark edges (after the RAGEBITE reference).
  - **Glass:** every card, panel and the hero use the same frosted-glass surface.
  - **Page and navigation:** the page is full width, with a fixed top bar holding text links. On phones this becomes a bottom tab bar.
  - **Headings:** slanted uppercase with a gold bar.
  - **Tables and buttons:** dense table rows with a gold hover edge, and gold primary buttons with hairline ghost buttons.
  - **Single colour:** team emblems, letter badges and team-style chips are all in the one gold tone.
  - **Ads:** the ad banner uses the full page width.
- `app.js`:
  - `nextStrip()`: the featured next (or live) match, with the start time and "Starts in …".
  - `matchRows()`: matches grouped by date. Each row shows stage and group, match number, teams (or the Booyah winner), map, status and a link.
  - **Overview:** the live and upcoming lists use the strip and the rows. A **Partners** logo row (`sponsorStrip()`) is always shown when sponsors are active.
  - **Matches page:** Upcoming / Finished / All switch, breadcrumb and the next-match strip.
  - **Match page:** a header with the Booyah team and a stats strip (teams played, total kills, top fragger or most kills, kills per team).
  - **Admin dashboard:** a new analytics block (`dashAnalytics()`) with bars for the top 6 teams in the current stage, kills per finished match, average kills, best match and no-shows.
- `index.html`: loads `elite.css`; asset version bumped.

## To undo
Remove the `elite.css` line from `index.html`. The app.js additions still work with the old theme.

## Later changes (13 Dec)
- Group rows: no slanted double stripes; team logos have no square frame.
- Table hover effects follow the team name with no lines (rain drops, sparkles, pixels, sparks instead of streaks, sweeps, grids and claws). Theme tags (Shadow, Venom …) are hidden; only the team name shows.
- Full team names everywhere (wrap instead of "…"); table text 13 px desktop / 12 px phone.
- Phone (375 px): compact header and stat boxes; every player table fits without a sideways swipe; match result note shortened to "Not recorded"; only the Booyah row is highlighted in match results; admin menu is a slim strip, number cards and analytics fit.
- Not checked on phone: admin Teams, Wild Cards and Edit team (they need a staff login on the online demo). The admin dashboard's results table (9 columns, with UID and Check) still scrolls sideways on phones, on purpose.
