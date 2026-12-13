---
name: edit-video
description: Make the first cut of a Kampiapina full-length talking-head video in DaVinci Resolve - the footage sorted and analyzed, the talk cut tight (pauses, retakes, fillers out), b-roll cut in, jump cuts hidden with punch-ins, clips in their camera's colour group, brand titles and music placed - for the user to finish in Resolve. Use when the user wants a video's first cut, a re-edit of it, or its analysis, e.g. "/edit-video voitelu" or "cut the voitelu video".
---

# Edit a video

The user gives a project name (registered in `projects/<name>/project.yaml`; the analysis
and plans live with the footage in `<source>/editor/`), maybe the folder the footage is in, and
maybe wishes: what it's about, what to keep, what to show. Read [reference.md](reference.md)
once: it has the files, commands, the phases and the shared editing rules; then the file
for the video's kind (`project.yaml`'s `kind`): [talk.md](talk.md) for a talking head with
clear b-roll, [ride.md](ride.md) for a ride with action cams. You run the agents and
talk to the user; the agents do the work. Work from the folder `kampiapina-videos/`. Pass
each agent the project name, its kind and the user's wishes that concern it. Resolve must be
running with the video's project (made from the Kampiapina template) open, or at least in
the project list.

Find where the project is first: no `project.yaml` → 1; no `analysis/findings.md` → 2; no
`plan.yaml` → 3; a plan → ask whether to re-edit, or what to do. If the user named a step, do that.

## 1. The project

No `projects/<name>/`: ask for the folder the footage is in (the videos, or a `footage/`
folder in it, and the music), the Resolve project's name if it isn't `<name>`, and the kind
unless it's plain from the footage (a tripod camera, Lumix, a screen recording: `talk`;
action cams, dozens of DJI or GoPro clips: `ride`). Run
`npm run -s video -- init <name> <folder> --kind talk|ride [--project <Resolve project>]`.
A project without `kind` in `project.yaml`: ask, and add it.

## 2. Analyze

Run the **video-analyzer** agent. It sorts the files (and asks, through you, if it can't tell
which is the A-roll), ingests them into Resolve, has Resolve transcribe the talk, analyzes it
all and returns the findings between `=== analysis/findings.md ===` and `=== end ===`: save
that text, exactly, to `projects/<name>/analysis/findings.md`. Tell the user in a line how
the files were sorted and which camera each is from, so a wrong guess is caught early.

## 3. First cut

Run the **video-planner**, told that the user reviews the inserts. It writes `plan.yaml`,
checks it, makes the insert sheets (`inserts`), looks them over and stops. Show the user the
sheets (`analysis/sheets/inserts-N.jpg`, the list in `inserts.txt`) and ask what goes: they
know their footage, the sheets can't tell a shot from the camera being set down. Have the
planner drop what they name (and use a fly-by whole where they say so), then build (`build`,
its Python through the MCP), `dump` and stills. Then tell the user, briefly: the segments
(what's said, length), what was taken out and why, the inserts and punch-ins, the titles and
music, the length; and that the timeline `<name>` is in the Resolve project. **Stop: the
user finishes it in Resolve.**

## Long footage (a ride: many A-roll files, two cameras)

Over about 30 min of A-roll (a ride talked to a chest cam, dozens of clips): do steps 0–3
of the analyzer yourself (sort by the Resolve bins or the file names, `mcp ingest --all`,
`analyze`, `sync` for the cameras' clock offset and the b-roll clips with talk, the
offset into `project.yaml`'s `clocks`, `analyze` again for `chronology.txt`), write
`analysis/README-parts.md` with the cameras, the offset and the split (ride.md,
"The footage", "Long rides: parts"), then run one analyzer
per chronological part in parallel, save their findings as `analysis/findings.md` (a
header with what holds for every part, then the parts), and one planner per part writing
`plan.partN.yaml`. Then `merge`, `check`, `inserts` yourself; show the user the sheets and
have the planners drop what they name; then `build`, `dump` and stills, and report as in step 3.

## A b-roll pass on an edited timeline (a ride)

When the user has cut the A-roll by hand and wants (more) b-roll ("the b-roll is missing",
"place the rest of the b-roll"): never rebuild. Run `npm run -s video -- mcp <name> dump`
through the Resolve MCP (the timeline as it is now), then the **video-analyzer** in its
b-roll-sections mode, one agent per 10–15 b-roll files in parallel, each writing
`analysis/broll-sections.partN.json` (every usable section with the rotation it needs; the
ride cam's angles are deliberate, see ride.md). Then `npm run -s video -- broll <name>`
(the placement on V2 by real time, listed), `npm run -s video -- mcp <name> broll` through
the MCP (each insert one clip, its sound on A2 at the minimum volume, never
dropped), and a `dump` again to confirm the count, that V1 is unchanged and that no stretch
of a file is on the timeline twice and V2 is in ride order (`broll` reports both from the dump). Tell the user
how many inserts went where (per ten minutes), how many are turned, and what to look at.

## Shorts

"Make three vertical shorts from this": read the findings (and the transcripts for word
times), pick the moments (a running gag of the ride, a strong claim, a rule of the channel;
see reference.md's Shorts), write one `short-<slug>.yaml` per short with `format: vertical`,
`timeline:` and, for swearing, `beeps`; `check --plan`, `build --plan`, then `mcp build
--plan` through the Resolve MCP for each, one after another (the build opens its timeline
and gives the user's back at the end), and `mcp dump --timeline <name>` to confirm the frame
(1080×1920), the zooms, the silenced words and the beeps. Never touch the main timeline.
Tell the user each short's idea, length and the moments in it, and that the chest cam's
1080p is soft at the 9:16 crop.

## Re-edits

A change before the user has touched the timeline ("keep the second take", "move that
insert"): back to the planner, which changes the plan and builds again with `--force` (the
old timeline is renamed aside). Once they've edited in Resolve, never rebuild unless they
ask, knowing their edits stay only in the renamed timeline.

## Doing part of it

"Just analyze", "check the plan", "a frame at 1:20": run only what that takes. Every step
reads its inputs from the project's files.
