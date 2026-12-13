# Ride videos (`kind: ride`)

The rules for a ride talked to one camera (a chest cam, or an action cam in the hand or on the
bars) with a second camera, or the same one set down, shooting the ride. Read
[reference.md](reference.md) first: its rules hold, these add to them.

Learned on `tekoaly-ja-politiikka` (a chest cam + a hand-held ride cam, 97 clips, 2 h 50 min)
and `espoon-eramaisin-piste` (two DJI action cams, 39 clips, a winter coffee ride).

## The footage

- **Roles**: many short clips. A clip in which the user talks to a camera (words no other
  clip has) is A-roll, whichever camera shot it, placed at its real time among the others;
  the rest is b-roll. Find them by transcribing everything (`mcp <name> ingest --all`) and
  reading the word counts; `sync` tells a second angle of the same talk (b-roll) from talk
  only that clip has (A-roll). With transcripts in hand, `sort` (slow on 4K) can be skipped:
  give the roles with `sort <name> <file>=<role> …` straight away.
- **The day's first clips** are usually a test or the user looking for a spot: `skip` them
  unless they show the ride.
- **Clocks**: the cameras' clocks can disagree (a chest cam ran 14 h 23 min ahead). `sync`
  finds the offset from the sound; confirm it with a sentence both cameras caught or a frame
  of each at the same moment, put it in `project.yaml` (`clocks: [{ match: "1920x1080",
  offset: "+14:23:00" }]`), and `analyze` writes every clip in real time to
  `analysis/chronology.txt` (also `shotAt`/`realAt` in summary.json). Two cameras of the same
  make and size look like one camera to `sync`: check their clocks by hand (the time in the
  file name against creation_time).
- **Wind**: on a bike the voice track never goes quiet, so `silences.json` is sparse and
  `check` warns "voice is loud" at most cuts: cut by the word times and accept those
  warnings; the face stretches (camera near the mouth) and the stops do have real quiet.
  The transcript is rough there too: talk it can't read is still talk (reference.md, "Keep
  the talk").
- **Punch-ins**: ×1.18 on POV, chest-cam and hand-held face shots; ×1.24 on a camera set
  down for a wide shot.

## Rotation

- Resolve applies a file's 180° tag (a chest cam worn upside down shows its POV upright)
  but not a ±90° one (`rotationFor()` turns those). Inside a 180°-tagged file the stretches
  where the camera is taken in the hand and turned to the face come out upside down or
  sideways: each such segment gets `rotation: 180` (or 90 / -90, by which way the head
  points in a `frame`).
- **The ride cam's angles are deliberate.** The user clamps the camera under the handlebar
  or holds it low and lets it run: the road rolling under the bike with a leg in frame, the
  bottle and bags from below, the sky and treetops through the frame, the bike in the grass.
  These are shots, not accidents, and they come out upside down or sideways: judge them
  after the rotation they need (`frame`, then look at it turned) and name it; the planner
  sets `rotation: 180` (or 90 / -90) on the insert. Only a lens covered by a glove, a blur
  or a swing is unusable.
- **Vertical shots.** Some clips are shot with the camera held upright: the whole file is a
  vertical video stored as a 16:9 frame lying on its side (the horizon runs up the frame,
  the road from side to side; the top of the scene points left or right in every tile).
  Identify these per file, not per stretch: every section of such a file gets the same
  `rotation` (90 or -90), none stays 0. Turned up, the picture would stand as a pillar, so
  the tool zooms it to fill the frame (1.778, the frame's aspect, on top of any punch-in):
  the middle of the tall picture is what shows, judge the shot by its middle. From a 4K file
  the fill is sharp; from 1080p a little soft, still better than a pillar.

## Inserts

- **In ride order**: the video is chronological, the b-roll too: an insert is never from
  before the insert before it (by the files' real times), whatever the words would want;
  `check` rejects an insert out of ride order, `broll` keeps order around what is on V2
  already and skips a section that has no room in order.
- **Generous, where it shows something**: POV talk is one picture for an hour, so about one
  insert every 20–30 s of talk where there is footage that shows what is said or the ride at
  that point, the same stretch of the ride first. Talk with nothing to show for it (the
  intro's idea, a story) stays on punch-ins: a missing insert costs a punch-in, a wrong one
  costs the user a clean-up.
- **Placed-camera shots and fly-bys.** The user puts the camera on the snow or a post and
  rides or walks past it, then comes back for it. Such a clip has three parts, and only the
  middle one is a shot: the camera being carried, aimed and set down (and the user walking
  away from it), **the shot** from the moment the user enters the frame (or the scene is
  settled and empty) to the moment they leave it or slow down and turn back toward the
  camera, and the walk back and the pick-up. The first and last parts are never b-roll,
  nor is a clip that is only the user looking for a spot, a test, or the camera in the hand
  on the way somewhere. A fly-by (the user rides or pushes past the camera, toward it or
  away from it) is used **whole**: from entering the frame to leaving it or turning back,
  however long, never a slice of it; the analyzer marks such a section `whole: true`, the
  planner sets `whole: true` on the insert and lets `until` run past the segment's end (the
  insert goes on over the following pieces, hiding their joins), and `check` rejects a whole
  shot used in part. The place for it is where the words fit its length; if nothing fits,
  leave it for the b-roll pass rather than cut it short.

## Long rides: parts

Over about 30 min of A-roll, split the files into chronological parts of 25–40 min and run
one analyzer and one planner per part in parallel (`analysis/README-parts.md` names the
cameras, the clocks and the split). Each analyzer writes its part's
`broll-sections.partN.json`; each planner writes `plan.partN.yaml` (every segment with
`file:`), checks it with `check --plan` and `inserts --plan`, and does not build; the first
part sets `titles.main`, the last `titles.end`, both as `{ file, at }`. Then `merge`, `check`,
`inserts` (the user reviews), `build` once, `dump`, stills.

## A b-roll pass later

Once the user has cut the A-roll by hand, b-roll is added without touching V1: `mcp dump`
(the timeline as it is), the analyzer lists every usable section of the b-roll with its
rotation (`broll-sections.json`, in parts for many files), then `broll` places them on V2 by
real time (a ±90° section with the fill zoom) and `mcp broll` appends them. Run it again
after more sections are found: what's in the cut already, on any video track, is skipped, so
no stretch is ever used twice, and every section lands after the V2 items shot before it and
before those shot after, so the ride stays in order (a section with no room there is
skipped).

## Shorts from a ride

The chest cam's 1080p is soft at the 9:16 crop; the 4K ride cam is sharp, and its vertical
shots fill the frame exactly. Ideas: a route story (lost, a bog, pushing), a visual run of
the ride cam's angles, a running gag of the day.
