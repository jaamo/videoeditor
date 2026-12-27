# Talking-head videos (`kind: talk`)

The rules for a video talked to a camera on a tripod, indoors or in one place, with clear
b-roll beside it: close-ups of the thing talked about, a screen recording, shots made for the
video. Read [reference.md](reference.md) first: its rules hold, these add to them.

Learned on `voitelu` (a Lumix on the face, close-ups of the chain) and `reittien-suunnittelu`
(a Lumix on the face, OBS recording the screen).

## The footage

- **A-roll**: usually one file, sometimes a few takes (a Lumix stops at 30 min). Quiet room,
  the voice clear: `silences.json` has real quiet, and every cut goes in it (`check`'s "voice
  is loud" warnings are to be fixed, not accepted).
- **B-roll**: shots of what is talked about, made for the video: the product, the tool, the
  hands doing the thing, the screen. Each file is usually one shot, framed on purpose; use
  its steady middle, not the start and end where the camera is being started or stopped.
- **No punch-ins** unless the user asks (reference.md, "Joins stay plain cuts"); asked
  for: ×1.24 on the wide talking-head shot (from 4K on full HD, 1.3–1.4 is still sharp).

## Inserts

- **By topic**: an insert goes where the words are about what it shows, while it's talked
  about, 2–8 s each; a screen recording as long as the screen is talked about. Talk about an
  idea with nothing to show stays on the face, with plain cuts at the joins.
- **The order**: the b-roll may be shot before or after the talk, in any order; still never
  the same stretch twice. (`check` holds inserts to the files' real times when they have
  them: a b-roll shot for the video after the talk comes in the order it was shot.)
- **Text titles**: a domain or a service named for the first time gets a `texts` entry at
  the word's start, over the talk or the screen, on V4. One at a time (6.5 s apart).

## A screen recording beside the talk

- **Roles**: the camera is A-roll, the screen recordings b-roll. OBS's recordings carry no
  sound (silent track) and no creation_time: the time in their name
  ("2026-11-28 12-30-44", local) is their clock. A Lumix's creation_time is written as UTC
  and read in local time, and the camera's own clock may be off too: the `clocks` offset
  takes in both (3 h 03 min there).
- **Sync by the flash**: the user taps a tap-tempo app at the start of each take; the tap
  darkens the screen for a few frames and the face, lit by the monitor, dims the same
  moment. Find both with ffmpeg's `signalstats` (frame brightness `YAVG` over the first
  minute or two of each file, downscaled; look for the sharpest step), pair them, and put
  one `clocks` entry **per camera file** (`match` on the file's name: the files' stamps are
  whole seconds, so one offset for all would be off by up to a second). `analyze` then
  writes `realAt` for every file.
- **The cut**: the face runs on V1 as the A-roll; the screen goes on V2 as `sync: true`
  inserts wherever the talk is about what's on the screen, as long as it is talked about
  (the "long for one insert" warning is off for synced inserts), split per segment. The
  face stays under it, so the user slides the insert's edges to tune where the face shows.
  Zoom the screen to the thing talked about (`zoom` 1.5–2.5 with `focus` on it, read off
  `frame <file> <s>`), not the whole desktop. When the camera stopped (a Lumix at 30 min)
  while OBS went on, only the talk the camera has is cut.
