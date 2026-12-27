# Video project reference

Everything the video agents share, whatever the kind of video. A project is registered as `projects/<name>/project.yaml`
(its settings); everything made about it (analysis, transcripts, findings, plans, build files)
lives with the footage, in `<source>/editor/`, so it travels with the footage; every step
reads and writes files there, so any of them can be read, fixed by hand, or done again on
its own. The footage itself stays where it was dropped (`project.yaml`'s `source`): Resolve
links to it there. Only the remakeable voice WAVs stay in `projects/<name>/cache/`.

## The video

A full-length video for Kampiapina, a talk to the camera (at a desk or on a ride), 1920×1080 at the A-roll's frame rate, cut
in DaVinci Resolve. The agents make the first cut; the user finishes it in Resolve
(grade, sound, render). No captions, no markers.

- **A-roll**: the talking head, the recording the cut follows. Usually one file.
- **B-roll**: other footage, cut in over the A-roll while the words are about what it shows.
- **Rough cut**: the A-roll in its recorded order, with pauses, retakes, false starts and
  fillers taken out; everything else said stays (the user decides content).
- **Jump cuts**: two pieces of the same shot joined jump. The user leaves them as plain
  cuts (or b-roll happens to cover them). **No zoom unless the user asks for it**: no
  punch-ins (a piece zoomed in like a second, closer camera), no zoom to a detail; every
  picture as shot. The only zoom the tool sets on its own is the fill of a shot turned ±90°
  and the 9:16 frame of a short, which crop rather than zoom in.
- **Colour groups**: every clip goes into its camera's group of the Resolve project
  (Lumix, DJI, GoPro), read from the file's metadata; the groups carry the colour
  transform. The project is made from the Kampiapina template, which has them.
- **Titles**: from the template's Brand/Titles bin, always cut the same way (see the rules):
  the **main title** ("Main title 2026", a timeline with its jingle) after the intro, then
  "Social links", then "Music by Kampiapina" (though the music is already playing), and the
  **end title** over the sign-off. `plan.yaml`'s `titles` says where the main and end
  titles go; `project.yaml`'s `titles` names other compositions or drops one. **Text
  titles** (`plan.yaml`'s `texts`: the template's "Basic title", a lower third with a Title
  and an optional Subheading) name a domain or a thing as it is first said.
- **Music**: the file in `project.yaml`'s `music`, under it all at `musicDb` (-18 dB),
  faded in and out, from just before the main title to the end of the end title.

## The kind of video

`project.yaml`'s `kind` says which rules add to these, and every agent reads that file too:

- **`talk`**: a talking head on a tripod with clear b-roll beside it (close-ups of the thing,
  a screen recording): [talk.md](talk.md).
- **`ride`**: a ride talked to an action cam or chest cam, with a second camera (or the same
  one set down) shooting the ride: many clips, wind, two clocks, b-roll in ride order,
  fly-bys: [ride.md](ride.md).

A rule in the other kind's file does not apply. No `kind` in `project.yaml`: ask the user
which it is (one camera on a tripod, or a ride with action cams) and set it.

## The phases

1. **First cut, by the agents**: sort, ingest into Resolve (footage, music, the A-roll
   transcribed by Resolve), analyze, plan (`plan.yaml`), build the timeline.
2. **The user, in Resolve**: everything after. The timeline is the truth then.

A re-edit before the user has touched the timeline (they say "move that insert", not "I
edited it"): change `plan.yaml`, build again with `--force` (the old timeline is renamed
"<name> (old N)", not deleted). Once they've edited in Resolve, don't rebuild unless they
ask, knowing what that does.

## Commands

All from the folder `kampiapina-videos/`, `npm run -s video -- <command> <name> …`:

| Command | Does |
|---|---|
| `init <name> <source folder> --kind talk\|ride [--project <Resolve project>]` | `project.yaml`: the kind of video, where the footage is (the folder, or a `footage/` folder in it), the music found there, the Resolve project (default: the name) |
| `sort <name> [<file>=aroll\|broll\|skip …]` | without roles: each video not yet given one, with size, length, sound, camera and a contact sheet (`analysis/sort/`). With a role for every one: writes them to `project.yaml` |
| `analyze <name> [--force]` | per A-roll file: the mastered voice, silences, the transcript as text, a first guess at the cut; contact sheets of every file; `summary.json`. Skips what's done. Needs the transcript from `mcp ingest` for the text and the guess |
| `frame <name> <file> <seconds> [x,y,w,h]` | one frame of a footage file (`file` as in summary.json), at its own size, with the box drawn |
| `level <name> <from> <to> [file]` | the voice's loudness (dBFS) every 50 ms, at most 30 s: where a word really starts and ends. Speech is about -20, quiet under -45; a cut where it's over -38 is heard |
| `sync <name> [<b-roll file> …] [--at <offset>] [--any]` | two cameras: the clock offset between them from the sound (each b-roll clip against the other camera's A-roll, looked for within 90 min of the two cameras' first files, `--any`: anywhere; `--at`: score a given offset too). Prints the candidate offsets with their evidence (which clip pairs correlate); confirm the best one with a sentence both cameras caught or a frame of each at the same moment, then put it in `project.yaml`'s `clocks` and `analyze` again. With `clocks` set, says per b-roll clip whether the A-roll was rolling then (a second angle) or not (talk only it has: sort it `aroll`) |
| `merge <name>` | `plan.part1.yaml` … `plan.partN.yaml` (a long video planned in parts) into `plan.yaml`, titles from the first and last part |
| `check <name> [--plan <file>]` | the plan's errors and warnings, and what each segment says (`--plan`: a part of it, or a short's plan). With the analyzer's `broll-sections*.json` there, every insert is checked against them: a stretch outside the listed sections is a warning, a whole shot (a fly-by) used in part is an error |
| `inserts <name> [--plan <file>]` | every insert of the plan on sheets (`analysis/sheets/inserts-N.jpg`; with `--plan`, `inserts-<plan>-N.jpg`; 12 a sheet: its first and last frame, numbered, with its place in the cut, file, stretch, why; turned shots shown upright) and the same list as `inserts.txt`. The review before the build: the user knows their footage, the sheets can't tell a shot from the camera being handled |
| `build <name> [--force] [--plan <file>]` | the plan as `tmp/build.json` (and the timeline template), and prints the Resolve script to run. `--plan short-x.yaml`: that plan's own `tmp/short-x.build.json` and timeline |
| `broll <name> [--max-len 10] [--gap 4] [--shift 240] [--talk]` | a b-roll pass on the timeline as it is (after `mcp dump`): the usable sections of the second camera (`analysis/broll-sections.json`, or `broll-sections.partN.json` merged) placed on V2 by real time, each where the A-roll shot at the same moment sits in the cut, in the first free slot, in ride order; writes `tmp/broll.json` and lists it. Stretches already in the cut (on any video track), the first 3 s, the main title's gap and the end are left alone; ride order is kept around what's on V2, doubles and items out of order already there are reported; sections over `--max-len` s are cut to it; `--talk` keeps sections where the user talks to the camera |
| `mcp <name> <ingest [--all]\|build\|dump\|still\|broll> …` | prints the Python for the Resolve MCP (below); `ingest --all` transcribes the b-roll too, to find talk in it; `build --plan <file>` and `dump --timeline <name>` for a short |

## Resolve, through the MCP

What the API does and doesn't do (frame rates, frames, transcription, rotation tags, the
MCP's timeout) is in [resolve.md](resolve.md): read it before changing a script.

The scripts in `src/resolve/` run inside Resolve: `npm run -s video -- mcp <name> <script>`
prints a few lines of Python, which go to the `mcp__DaVinci_Resolve__run_script_unsafe`
tool as they are (timeout 60). Resolve must be running; the script opens the project
named in `project.yaml` if another is open.

| Script | Does |
|---|---|
| `ingest` | imports the footage into the Footage bin and the music into Music, sets the transcription language, transcribes each A-roll file and writes `analysis/<stem>.transcript.json` (words in ms of the file). Transcribing a long clip outlasts the MCP's timeout: Resolve goes on in the background, so **run it again** after a minute until `written` lists every A-roll file and `pending` is empty |
| `build` | the timeline from `tmp/build.json` (after `build <name>`). Refuses to replace a timeline of that name without `force` |
| `dump` | the timeline as it is now, to `tmp/timeline.json` (every item: where, which frames of which file, group, zoom, volume); `--timeline <name>` another timeline of the project, to `tmp/<name>.timeline.json` |
| `still <seconds>` | a frame of the cut as Resolve shows it, to `analysis/frames/cut-<s>.png` |
| `broll` | appends `tmp/broll.json` (from `broll <name>`) on video track 2, turned as planned, in the camera's colour group, each as one clip, picture and sound together (its sound on **A2 B-roll** at the minimum volume, -100 dB; on an older timeline with the music on A2, the sound on A4, linked); nothing else is touched. Writes `tmp/broll.result.json` as it goes |

## Time

`analysis/`, `plan.yaml`, `frame` and `level` are in **seconds of the A-roll file**. An
insert's `from` and `frame <b-roll file>` are in seconds of that file. `check`'s listing,
`still` and the dump are in **seconds of the cut**.

## Files

```
projects/<name>/
  project.yaml          kind (talk | ride), source, resolve {project, timeline}, language, music, musicDb, voiceIsolation (Resolve's AI voice isolation on every voice clip, 0–100), titles, roles, clocks
  cache/<stem>.voice.wav   the A-roll's voice, mastered (analysis only: Resolve plays the camera's sound); remakeable, kept out of the synced footage folder
<source>/editor/        with the footage (project.yaml is copied here too)
  analysis/
    summary.json        the timeline's fps, every A-roll and b-roll file (size, fps, length, camera, group, shotAt/realAt)
    chronology.txt      every clip in real time (the cameras' clocks corrected by project.yaml's clocks), with length and words
    <stem>.transcript.json   every word: { text, startMs, endMs } (from Resolve, via mcp ingest)
    <stem>.transcript.txt    the same as phrases: [start–end] text, in seconds
    <stem>.silences.json     where the voice is quiet: exact places to cut
    <stem>.cuts.json         a first guess, by loudness and repeated phrases: keep ranges, and removed ones with why
    sheets/             contact sheets of every file; index.txt gives each tile's time
    frames/             frames from the frame command, and cut-<s>.png from still
    findings.md         the analyzer's notes (it returns them, the skill saves them)
    broll-sections.json / broll-sections.partN.json   every usable section of the b-roll, written by the analyzer for the first cut and for a b-roll pass: [{ file, from, to, rotation, what, talk?, whole? }] in seconds of the file; rotation 0 / 90 / -90 / 180 is what the picture needs to stand upright; talk marks the user talking to that camera; whole marks a fly-by (used from its first frame to its last)
    sheets/inserts-N.jpg, inserts.txt   the plan's inserts, first and last frame each (the inserts command)
  plan.yaml             the first cut
  short-<slug>.yaml     a short's plan (format: vertical), one per short
  tmp/                  build.json, timeline.fcpxml, timeline.json; <plan>.build.json, <plan>.fcpxml, <name>.timeline.json for a short
```

The beep over a bleeped word is `assets/beep.wav` in the tool (1 kHz, 3 s), imported into a Sound bin.

## plan.yaml

```yaml
# Seconds of the A-roll file, as 83.4 or "1:23.4".
segments:                 # played in this order, one after another
  - from: 12.30
    to: 16.85
    why: the opening
    file: P1004769.MOV    # only when there's more than one A-roll file
    zoom: 1.18            # a punch-in, only when the user asks for one; 1 (default) as shot
    rotation: 180         # when this stretch is upside down (a chest cam's file tagged 180°, taken in the hand and turned to the face); inserts take it too
    inserts:
      - file: P1004770.MOV   # a b-roll file, as in summary.json
        at: 13.0          # A-roll seconds: seen while this is said
        until: 16.5
        from: 4.2         # seconds into the b-roll's own file (default 0)
        why: the chain he's talking about
      - file: 2026-11-28 12-30-44.mp4   # a screen recording made beside the talk:
        at: 40.0
        until: 71.5
        sync: true        # the stretch of it shot at the same moment as the talk (no from: the files' real times give it)
        zoom: 2           # zoomed to a detail (1 as shot, up to 3), no animation …
        focus: [480, 300] # … centred on this point of the recording's picture (its pixels, read off `frame`); or pan/tilt by hand
        why: the route's elevation profile, bottom left
      - file: DJI_20261213084720_0005_D.MP4   # a fly-by, used whole: from entering the frame to leaving it
        at: 118.0
        until: 136.5          # past the segment's end: the insert runs on over the next pieces for (until − at) s of the cut
        from: 78.0
        whole: true
        why: rides past the camera on the white field
    pan: 0                # timeline pixels to move the picture right / up, when a short's crop should show another part of it
    tilt: 0
titles:                   # seconds of the A-roll, inside a segment
  main: 20.94             # the pause after the intro has said what the video is about: the talk stops here for the main title
  end: 941.60             # where the sign-off starts: the end title plays over it
  # with several A-roll files, say which:  end: { file: P1004771.MOV, at: 941.60 }
texts:                    # text titles (the template's "Basic title", a lower third) on video 4: a domain or a name as it is first said
  - { file: P1004769.MOV, at: 95.2, title: komoot.com, why: first named }
  - { at: 240.0, title: ridewithgps.com, subheading: Reittisuunnittelu }   # the small tag over the title, when wanted
# A short (its own file, short-<slug>.yaml):
format: vertical          # 1080×1920; every picture zoomed to fill the frame (3.16 on a 16:9 shot, 1.78 on one turned ±90°), no titles, no music
timeline: short-eksyksissa   # the timeline's name in Resolve (default: the plan file's name)
beeps:                    # words to bleep: the voice is silent there (-100 dB), a beep plays on audio 3; the segment is split around the word, no jump
  - { file: P1004769.MOV, from: 130.62, to: 131.7, why: helvetti }
```

## Editing rules

- **Order as recorded.** It's a talk: no reordering, no hook moved to the front. Cut
  out, don't rearrange.
- **Keep the talk, cut only retakes.** The user decides what content goes; the first cut
  keeps everything said. The only talk that leaves is a **retake**: a line said again
  (keep the last good take) and the false start before it. Asides, rants, ride chatter, a
  story told before, mutterings far from the camera, and above all **talk the transcript
  can't read** (Resolve's Finnish turns wind-blown speech into junk: the mouth moves, it
  is talk) all stay; flag the unreadable stretches in the report for the user to listen to.
  Never cut a stretch because its words are unclear, off-topic or long.
- **Tight within it**: pauses over ~0.3 s out, lone fillers (öö, ää, niinku on its own,
  "niin sanotusti"), restart words and stumbles, the clap or slate at the start, mic checks,
  wordless stretches (the camera at the handlebars, packing, eating) out. A breath between
  sentences stays. This tightness is always wanted, whatever the wish about keeping talk.
- **Cut in the quiet**: find each cut from the words' times (`transcript.json`), then put it
  in the quiet before the first sound and after the last, by the voice itself
  (`silences.json`, or `level` around the edge). Leave ~0.05 s before the sound and ~0.15 s
  after. `check` warns about every cut where the voice is loud: none should be left.
- **Joins stay plain cuts**: where two A-roll pieces meet with no b-roll over the join, it
  is a jump cut, and that is fine. Never punch in (zoom a piece) to hide it, and never put
  an insert in just to cover a join. Zoom only when the user asks for it, and only where
  they ask (×1.18 on POV, chest-cam or hand-held, ×1.24 on a wide talking-head shot).
- **Inserts**: where the words are about something the b-roll shows, while it's talked
  about, 2–8 s each (a synced screen recording: as long as the screen is talked about; a
  fly-by on a ride: whole, see ride.md); and they hide the joins they happen to fall on. Pick the stretch of the b-roll that
  shows the thing (contact sheets, `frame <file> <s>`). An insert keeps its sound, on A2, one clip with its picture,
  turned down to the minimum, never dropped: the user raises it where it's wanted. Not over the first 3 s: the viewer
  sees the speaker first. **Never use the same stretch of b-roll twice**, nor a stretch that
  is already in the cut on another track (a ride clip with talk on V1 shows its picture
  there): the viewer notices footage they have seen. `check` rejects an insert that repeats
  another's stretch; `broll` skips what is on any video track. **The video is chronological**,
  the b-roll too: an insert is never from before the insert before it (by the files' real
  times, where the files have them), whatever the words would want; `check` rejects an insert out of order, `broll`
  keeps order around what is on V2 already and skips a section that has no room in order.
  Only footage that shows what is said: a missing insert costs nothing, a wrong one costs
  the user a clean-up. How much b-roll, and how it is placed, is the kind's (talk.md,
  ride.md). The analyzer lists every usable section in `broll-sections*.json`; an insert
  outside them is a warning from `check`.
- **The review before the build.** `inserts <name>` makes sheets of every insert's first and
  last frame; the planner looks at them (anything that shows the camera being handled, a
  walk to or from the camera, a swing, goes) and the user is shown them before the build.
  Their call on what goes is final: they know what the footage was for.
- **The intro and the main title**: the talk opens with "Morjesta pöytään" and one or two
  sentences on what the video is about; then the main title (`titles.main`): the talk
  stops in the quiet after that sentence, the title plays (4.75 s, its jingle already
  running under the intro), and the talk goes on from the same frame. Usually 5–15 s into
  the cut. Keep the intro as one piece (no insert across the title point).
- **The other titles** need no planning: Social links comes 16 s after the main title,
  Music by Kampiapina 5 s after it (in that order, always, even though the music started
  before the main title).
- **The end title** (`titles.end`) starts where the sign-off starts ("kiitos ku katsoit",
  "moro", "nähdään ensi videolla"…), plays over it, and runs 12 s, past the last word. So
  the sign-off should be 4–10 s of talk. Without `titles.end`, it starts 8 s before the
  end.

## Shorts

A short is a separate timeline from the same footage: 9:16 (1080×1920), 30–70 s, one
thought or one running gag, cut tight, no brand titles, no music. Its plan is a
`short-<slug>.yaml` with `format: vertical` and `timeline:`; `check`, `build` and `mcp build`
take it with `--plan`, and the user's open timeline comes back when the build is done. The
rules of the long cut hold (tight, no punch-ins, b-roll in ride order, never twice):

- **The frame**: every picture is zoomed to fill 9:16, so a 16:9 shot shows its middle
  third (the road ahead, the face in the hand-held stretches); a shot turned ±90° fills it
  exactly, so vertical shots are made for this. `pan`/`tilt` move the crop when the middle
  is the wrong part. 1080p is soft at this crop; 4K is sharp.
- **The hook first**: open on the line that names the thing (the swear word, the claim),
  end on the punchline; a montage (the day's lost moments) stays in the day's order.
- **Bleeps**: swearing in a short is bleeped with `beeps` (the word's own times from
  `transcript.json`, a few hundredths either side), the picture runs on.
- **Ideas** come from the findings: one strong claim of the talk (an existential crisis, a
  rule the channel keeps), a story, a visual run (ride.md has a ride's). Offer three, say
  what each is in a line, let the user swap.

## The Resolve timeline

**Picture and sound stay one clip.** Every clip on the timeline that has sound (an A-roll piece and
its voice, an insert and its sound) is one linked clip, never a picture and a sound placed or moved
apart: the user wants to select, move and trim them together. The build and the b-roll pass append
them together (no `mediaType`) and link any that come in apart; the dump lists each item's `linked`
tracks: every V1 and V2 item must have its sound there. Never split a clip into picture and sound to
place or retime it.

Tracks: **V1 A-roll** (each piece with its voice linked on **A1 Voice**, at Zoom 1, as shot; a gap where the main title plays), **V2 B-roll**
(each insert one clip, its sound on **A2 B-roll**, at the minimum volume, -100 dB: the
user brings a shot's sound up where it adds something, so it is never left out), **V3 Titles** (the main title's picture in the gap, Social links, Music by
Kampiapina, and the end title over the last piece), **V4 Text** (the plan's `texts`, each a "Basic title" with its Title and Subheading set; only when there are any), **A4 Music** (the track at `musicDb`,
with fades), **A3 Jingle** (the main title's sound, whole, at -10.5 dB, starting 4.75 s
before its picture). Every clip is in its camera's colour group (Color page). The
timeline has its own frame rate (the A-roll's) and 1920×1080, whatever the project's.
