// A video, as the agents, the scripts and Resolve share it: everything is a file in
// projects/<name>/, so any step can be read, changed by hand, or done again on its own.
//
//   project.yaml        where the footage is, its roles, the Resolve project, music, titles
//   analysis/           what the analyzer found: voice, transcript, silences, a first guess, contact sheets
//   plan.yaml           the first cut, as the planner decided it
//   tmp/                build.json and the timeline template the builder gives Resolve
// The footage itself stays where it was dropped (project.yaml's `source`): Resolve links to it there.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { durationOf, type Camera, type Probe } from "./lib/media.ts";
import type { Word } from "./types.ts";

/** The video: full HD, at the A-roll's frame rate. */
export const W = 1920;
export const H = 1080;
export const VIDEO = /\.(mp4|mkv|mov|webm|avi|m4v|mts)$/i;
export const IMAGE = /\.(png|jpe?g|webp|gif)$/i;
export const MUSIC = /\.(mp3|wav|m4a|aac|flac|aif|aiff)$/i;
/** A camera's colour group in the Resolve project (made from the Kampiapina template). */
export const GROUPS: Record<Camera, string> = { Lumix: "Lumix", DJI: "DJI", GoPro: "GoPro" };
/** The brand titles in the template's Brand/Titles bin: the main title (a timeline), the overlays and the end title (Fusion compositions). */
export const TITLES = { main: "Main title 2026 (merged)", social: "Social links", musicBy: "Music by Kampiapina", end: "End title", text: "Basic title" };
/** A text title (the template's "Basic title", a Kampiapina title macro with a Title and a Subheading) runs this long: two of them need this much room on their track. */
export const TEXT_TITLE_S = 6.5;
/**
 * The main title, as it's always cut: the talk stops after the intro says what the video is
 * about, the title's picture plays (its drawn part, seconds of the title's own timeline;
 * the plain colour it ends on is left out), and the talk goes on from the same frame. Its
 * jingle is the whole title, starting before the picture, under the intro. The music
 * starts a little before the picture too.
 */
export const MAIN_TITLE = { pictureFrom: 4.75, pictureTo: 9.5, jingleDb: -10.5, musicLead: 2.6 };
/** The overlays follow the main title: Social links this long after its picture ends, Music by Kampiapina this long after Social links ends. */
export const TITLE_AFTER = { social: 16, musicBy: 5 };
/** The end title starts over the sign-off and runs past the last word: this long before the talk's end when the plan doesn't say where. */
export const END_OVERLAP = 8;
export const MUSIC_DB = -18;
/** The punch-in on a POV shot; a wide talking-head shot takes 1.24 (the planner chooses). */
export const PUNCH = 1.18;
/**
 * The rotation a clip needs on the timeline so it shows the right way up. Resolve turns a
 * file tagged 180° itself (a chest cam worn upside down), but shows one tagged ±90° (held
 * upright) as stored: that one is turned the other way, to stand.
 */
export function rotationFor(s: { rotation?: number }): number {
  const r = s.rotation ?? 0;
  return Math.abs(r) === 90 ? -r : 0;
}
/** The beep over a bleeped word (assets/beep.wav: 1 kHz, 3 s, -12 dBFS). */
export const BEEP = path.resolve("assets", "beep.wav");
/** A punch-in past this is soft from 4K on full HD. */
const MAX_ZOOM = 1.6;
/** An insert zoomed to a detail (a screen recording) past this shows pixels. */
const MAX_INSERT_ZOOM = 3;
/**
 * A 16:9 picture turned ±90° stands as a pillar in a 16:9 frame; this zoom (the frame's aspect)
 * makes its width fill the frame, the middle of the tall picture showing.
 */
export const FILL_ZOOM = Math.round((16 / 9) * 1000) / 1000;
/**
 * The zoom that makes a 16:9 picture, turned `rotation` degrees, fill a `frame` (Resolve fits
 * the picture inside the frame first, then turns it): 1 as shot on a 16:9 frame, 1.778 turned
 * ±90° on it; on a 9:16 frame (a short) 3.16 as shot, 1.778 turned ±90°, the middle of the
 * picture showing. Times `zoom`, the punch-in.
 */
export function zoomFor(rotation: number, zoom = 1, frame: { w: number; h: number } = { w: W, h: H }, src: { w: number; h: number } = { w: 16, h: 9 }): number {
  const s = Math.min(frame.w / src.w, frame.h / src.h);
  const [fw, fh] = rotation % 180 === 90 ? [src.h * s, src.w * s] : [src.w * s, src.h * s];
  return Math.round(zoom * Math.max(frame.w / fw, frame.h / fh) * 1000) / 1000;
}
/** A short's frame: 9:16, 1080×1920. */
export const SHORT = { w: 1080, h: 1920 };

/**
 * The tool's registry of a video is `projects/<name>/project.yaml` (settings); everything
 * made about the video (analysis, transcripts, findings, plans, build files) lives with the
 * footage, in an `editor/` folder of its source folder, so it travels with the footage and
 * outlives this checkout. Only the heavy, remakeable voice WAVs stay out of the footage
 * folder (a cloud-synced one), in `projects/<name>/cache/`. Until `init` has run (no
 * project.yaml yet), everything is under `projects/<name>/`.
 */
export function paths(name: string) {
  const reg = path.resolve("projects", name);
  const settings = path.join(reg, "project.yaml");
  let dir = reg;
  if (existsSync(settings)) {
    const s = YAML.parse(readFileSync(settings, "utf8")) as Settings | null;
    if (s?.source) dir = path.join(s.source, "editor");
  }
  const cache = path.join(reg, "cache");
  const a = (f: string) => path.join(dir, "analysis", f);
  return {
    name,
    dir,
    settings,
    /** A copy of the settings beside the analysis, so the editor folder is complete on its own. */
    settingsCopy: path.join(dir, "project.yaml"),
    cache,
    analysis: path.join(dir, "analysis"),
    summary: a("summary.json"),
    sheets: a("sheets"),
    frames: a("frames"),
    findings: a("findings.md"),
    /** Per A-roll file (by its stem): the mastered voice, its transcript, silences and the first guess. */
    voice: (stem: string) => path.join(cache, `${stem}.voice.wav`),
    transcript: (stem: string) => a(`${stem}.transcript.json`),
    transcriptText: (stem: string) => a(`${stem}.transcript.txt`),
    silences: (stem: string) => a(`${stem}.silences.json`),
    cuts: (stem: string) => a(`${stem}.cuts.json`),
    plan: path.join(dir, "plan.yaml"),
    tmp: path.join(dir, "tmp"),
    build: path.join(dir, "tmp", "build.json"),
    fcpxml: path.join(dir, "tmp", "timeline.fcpxml"),
  };
}
export type Paths = ReturnType<typeof paths>;

export type Role = "aroll" | "broll" | "skip";
/** Seconds, as 83.4 or "1:23.4". */
export type Time = number | string;

export type Settings = {
  /** The kind of video, which rules file the agents follow: talk (a talking head on a tripod, clear b-roll: talk.md) or ride (a ride talked to an action cam, a second camera: ride.md). */
  kind?: "talk" | "ride";
  /** The folder the footage was dropped in: its videos, or a footage/ folder in it, and the music. */
  source: string;
  resolve?: { project?: string; timeline?: string };
  language?: string;
  /** A track under the voice: a file in `source`, or any path. */
  music?: string;
  /** Its level, dB (default -18). */
  musicDb?: number;
  /** Resolve's AI voice isolation on every voice clip (the A-roll's sound), 0–100; off when absent. */
  voiceIsolation?: number;
  /** The brand titles: another composition's name than the template's, or false to leave one out. Where they go is the plan's and the rules'. */
  titles?: Partial<Record<keyof typeof TITLES, string | false>>;
  /** What each dropped file is, by name. */
  roles?: Record<string, Role>;
  /**
   * Cameras whose clock is off (`npm run video -- sync` finds the offset): `match` is tested
   * against the file's name, its `WxH`, fps, role and camera; `offset` is what that clock
   * shows minus real time ("+14:23:00", "-0:02:00" or seconds). Real time orders the clips.
   */
  clocks?: { match: string; offset: Time }[];
};

/** `shotAt`: by the camera's clock; `realAt`: with the clock's offset taken off (ISO, local). */
export type Source = Probe & { file: string; key: string; role: "aroll" | "broll"; group?: string; shotAt?: string; realAt?: string };
export type Summary = {
  /** The timeline's frame rate: the A-roll's. */
  fps: number;
  width: number;
  height: number;
  aroll: Record<string, Source>;
  broll: Record<string, Source>;
  inputs: Record<string, string>;
};

export type Insert = {
  /** The b-roll's file name, as in summary.json. */
  file: string;
  /** Seconds of the A-roll file: while what's said there, the insert is seen. */
  at: Time;
  until: Time;
  /** Seconds into the insert's own file. Default 0. */
  from?: Time;
  /**
   * The stretch of the b-roll shot at the same moment as the talk at `at` (the cameras' clocks
   * aligned by project.yaml's `clocks`): `from` is worked out, not given. A screen recording
   * made beside the talk.
   */
  sync?: boolean;
  /** Degrees to turn the picture on the timeline (180 when this stretch is upside down). */
  rotation?: number;
  /** Zoom the picture to a detail (1 as shot, up to 3): a screen recording's window or a corner. No animation. */
  zoom?: number;
  /** The point of the picture (the file's own pixels, as `frame <file> <s>` shows it) the zoom centres on; kept where the picture still fills the frame. */
  focus?: [number, number];
  /** Or the crop's move by hand: timeline pixels, right / up. */
  pan?: number;
  tilt?: number;
  /**
   * A whole shot (a fly-by: the user rides into the frame and out of it, or back to the camera):
   * used from its first frame to its last, however long; `until` may run past the segment's end,
   * the insert then goes on over the following pieces for (until − at) seconds of the cut.
   */
  whole?: boolean;
  why?: string;
};
/** A text title over the talk: a domain or a name as it is first said. Seconds of the A-roll file, inside a kept segment. */
export type TextTitle = {
  file?: string;
  at: Time;
  /** The title's words (the macro's Title), and the small line under it (Subheading), if any. */
  title: string;
  subheading?: string;
  why?: string;
};
export type PlanSegment = {
  /** The A-roll file, when there's more than one. */
  file?: string;
  from: Time;
  to: Time;
  why?: string;
  /** A punch-in: 1 as shot, 1.18 closer. Hides a jump cut at the join before it. */
  zoom?: number;
  /**
   * Degrees to turn this piece on the timeline, on top of what the file's tag needs: 180 when
   * the camera was held the other way up for this stretch (a chest cam worn upside down, taken
   * in the hand and turned to the face: the file's 180° tag then turns the face upside down).
   */
  rotation?: number;
  /** Timeline pixels to move the picture right/up, when the fill crop of a short should show another part of it. */
  pan?: number;
  tilt?: number;
  inserts?: Insert[];
};
/** A word to bleep: the voice goes silent there and a beep plays. Seconds of the A-roll file. */
export type Beep = { file?: string; from: Time; to: Time; why?: string };
export type Plan = {
  /** `vertical`: a short, 1080×1920, every picture zoomed to fill the frame. Default: the video's 1920×1080. */
  format?: "vertical";
  /** The timeline's name in Resolve; default: the project's (project.yaml `resolve.timeline`, or the name). A short names its own. */
  timeline?: string;
  beeps?: Beep[];
  /** Text titles (the template's "Basic title") over the talk, on video track 4. */
  texts?: TextTitle[];
  segments: PlanSegment[];
  /**
   * Where the titles go, seconds of the A-roll (of the segment the time falls in): `main` the
   * pause after the intro has said what the video is about (the talk stops there for the
   * title); `end` where the sign-off starts (the end title plays over it).
   */
  titles?: { main?: TitleAt; end?: TitleAt };
};
/** A moment of the talk: seconds of the only A-roll, or `{ file, at }` when there are several (the first segment of that file holding it). */
export type TitleAt = Time | { file: string; at: Time };
export const titleMs = (t: TitleAt) => msOf(typeof t === "object" ? t.at : t);
export const titleFile = (t: TitleAt) => (typeof t === "object" ? t.file : undefined);

/** The footage: every video in `source` (and `source`/footage/), with its role from project.yaml. */
export function footageFiles(settings: Settings): { file: string; key: string; role?: Role }[] {
  const dirs = [settings.source, path.join(settings.source, "footage")].filter((d) => existsSync(d));
  const out: { file: string; key: string; role?: Role }[] = [];
  for (const d of dirs) {
    for (const f of readdirSync(d).filter((f) => VIDEO.test(f)).sort()) {
      const file = path.join(d, f);
      out.push({ file, key: f, role: settings.roles?.[f] });
    }
  }
  return out;
}

export function musicFile(settings: Settings): string | undefined {
  if (!settings.music) return undefined;
  const candidates = [settings.music, path.join(settings.source, settings.music)];
  return candidates.find((f) => existsSync(f)) ?? settings.music;
}

export const stemOf = (key: string) => key.replace(/\.[^.]+$/, "");
export const readJson = async <T>(file: string): Promise<T> => JSON.parse(await readFile(file, "utf8")) as T;
export const readYaml = async <T>(file: string): Promise<T> => YAML.parse(await readFile(file, "utf8")) as T;

export function seconds(t: Time): number {
  if (typeof t === "number") return t;
  const m = String(t).trim().match(/^(-?)(?:(\d+):)?(\d+(?:[.,]\d+)?)$/);
  if (!m) throw new Error(`Not a time: "${t}" (use 83.4 or "1:23.4")`);
  return (m[1] ? -1 : 1) * (Number(m[2] ?? 0) * 60 + Number(m[3].replace(",", ".")));
}
export const msOf = (t: Time) => Math.round(seconds(t) * 1000);

/** A clock offset as ms: "+14:23:00", "-0:02:00", "1:23.4" or seconds. */
export function offsetMs(t: Time): number {
  if (typeof t === "number") return Math.round(t * 1000);
  const m = String(t).trim().match(/^([+-]?)(?:(\d+):)?(?:(\d+):)?(\d+(?:[.,]\d+)?)$/);
  if (!m) throw new Error(`Not a clock offset: "${t}" (use +14:23:00, -0:02:00 or seconds)`);
  const parts = [m[2], m[3], m[4]].filter((x) => x !== undefined).map((x) => Number(x!.replace(",", ".")));
  const s = parts.reduce((n, x) => n * 60 + x, 0);
  return (m[1] === "-" ? -1 : 1) * Math.round(s * 1000);
}

/** The ms a file's clock is ahead of real time, by project.yaml's `clocks`. */
export function clockOffsetMs(settings: Settings, s: { key: string; width: number; height: number; fps: number; role?: string; camera?: string }): number {
  const tags = [s.key, `${s.width}x${s.height}`, `${s.width}x${s.height}@${Math.round(s.fps * 1000) / 1000}`, String(Math.round(s.fps * 1000) / 1000), s.role ?? "", s.camera ?? ""];
  for (const c of settings.clocks ?? []) if (tags.some((t) => t === c.match || t.includes(c.match))) return offsetMs(c.offset);
  return 0;
}

/** A moment as the camera clocks and the real time of a source, as ISO local strings (no zone). */
export function localIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const ms = d.getMilliseconds();
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${ms ? `.${String(ms).padStart(3, "0")}` : ""}`;
}

export const clock = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};

/** The A-roll a segment is of: its only one, or the one named. */
export function arollOf(seg: PlanSegment, summary: Summary): Source | undefined {
  const keys = Object.keys(summary.aroll);
  if (seg.file) return summary.aroll[seg.file];
  return keys.length === 1 ? summary.aroll[keys[0]] : undefined;
}

/** A text title's moment as a TitleAt. */
export const textAt = (t: TextTitle): TitleAt => (t.file ? { file: t.file, at: t.at } : t.at);

/**
 * Where an insert starts in its own file, ms: `from`, or, synced, the moment of the b-roll
 * shot at the same real time as the talk at `atMs` (both files' `realAt` from summary.json).
 */
export function insertFromMs(x: Insert, src: Source, main: Source, atMs: number): number {
  if (!x.sync) return msOf(x.from ?? 0);
  if (x.from != null) throw new Error("sync and from together: a synced insert's from is worked out from the files' times");
  if (!main.realAt || !src.realAt) throw new Error(`sync needs both files' times, and ${[main, src].filter((s) => !s.realAt).map((s) => s.key).join(" and ")} has none (a time stamp in the name or a creation_time tag; project.yaml's clocks align the cameras)`);
  return new Date(main.realAt).getTime() + atMs - new Date(src.realAt).getTime();
}

/**
 * The pan and tilt (timeline pixels, right / up) that bring a point of a picture (its own
 * pixels) to the middle of the frame once the picture is fitted to the frame and zoomed, held
 * back where the picture would otherwise leave an edge of the frame bare.
 */
export function panTiltFor(focus: [number, number], src: { width: number; height: number }, zoom: number, frame: { w: number; h: number } = { w: W, h: H }): { pan: number; tilt: number; clamped: boolean } {
  const s = Math.min(frame.w / src.width, frame.h / src.height);
  const pan = (src.width / 2 - focus[0]) * s * zoom;
  const tilt = (focus[1] - src.height / 2) * s * zoom;
  const maxPan = Math.max(0, (src.width * s * zoom - frame.w) / 2);
  const maxTilt = Math.max(0, (src.height * s * zoom - frame.h) / 2);
  const cp = Math.max(-maxPan, Math.min(maxPan, pan));
  const ct = Math.max(-maxTilt, Math.min(maxTilt, tilt));
  return { pan: Math.round(cp), tilt: Math.round(ct), clamped: Math.abs(cp - pan) > 1 || Math.abs(ct - tilt) > 1 };
}

/** The segment a moment of the A-roll falls in (the first one that holds it), or nothing. */
export function segmentAt(plan: Plan, summary: Summary, t: TitleAt): { i: number; seg: PlanSegment; main: Source; ms: number } | undefined {
  const ms = titleMs(t);
  const file = titleFile(t);
  for (const [i, seg] of plan.segments.entries()) {
    const main = arollOf(seg, summary);
    if (!main || (file && main.key !== file)) continue;
    try {
      if (msOf(seg.from) - 50 <= ms && ms <= msOf(seg.to) + 50) return { i, seg, main, ms };
    } catch {}
  }
  return undefined;
}

// --- checks ------------------------------------------------------------------------------

export type Problem = { level: "error" | "warning"; where: string; what: string };

/** At a cut, the voice this loud or more is heard being cut (speech is about -20 dBFS, quiet under -45). */
export const LOUD_AT_CUT_DB = -38;

/** What's wrong with a plan, before it's built in Resolve. */
/** A usable stretch of a b-roll file, as the analyzer lists them (analysis/broll-sections*.json); `whole`: a fly-by, used from its first frame to its last. */
export type Section = { file: string; from: number; to: number; rotation?: number; what?: string; talk?: boolean; whole?: boolean };

export function checkPlan(plan: Plan, summary: Summary, words: Record<string, Word[]>, level?: Record<string, (ms: number) => number>, sections?: Section[]): Problem[] {
  const out: Problem[] = [];
  const err = (where: string, what: string) => out.push({ level: "error", where, what });
  const warn = (where: string, what: string) => out.push({ level: "warning", where, what });
  if (!plan?.segments?.length) {
    err("plan", "no segments");
    return out;
  }
  const kept: { key: string; from: number; to: number }[] = [];
  const usedBroll: { key: string; from: number; to: number; where: string }[] = [];
  // The video is chronological: each insert shot after the one before it (by the files' real times, or within a file).
  let lastIns: { key: string; realEnd: number; where: string } | undefined;
  const realMs = (s: Source, ms: number) => (s.realAt ? new Date(s.realAt).getTime() : s.key === lastIns?.key ? 0 : NaN) + ms;
  let lengthMs = 0;
  let prev: { key: string; to: number; zoom: number; coveredEnd: boolean } | undefined;
  // An insert that runs past its segment's end (a whole fly-by): how much of it is left, in ms of the cut, and where it came from.
  let spill: { ms: number; where: string } | undefined;
  plan.segments.forEach((s, i) => {
    const where = `segment ${i + 1}`;
    const main = arollOf(s, summary);
    if (!main) {
      err(where, s.file ? `no A-roll ${s.file} (there are: ${Object.keys(summary.aroll).join(", ")})` : `which A-roll? give file: one of ${Object.keys(summary.aroll).join(", ")}`);
      return;
    }
    let from: number, to: number;
    try {
      from = msOf(s.from);
      to = msOf(s.to);
    } catch (e) {
      err(where, (e as Error).message);
      return;
    }
    if (to <= from) err(where, `ends (${clock(to)}) before it starts (${clock(from)})`);
    if (from < 0 || to > main.durationMs + 50) err(where, `outside ${main.key} (0:00.0–${clock(main.durationMs)})`);
    if (to - from < 400) warn(where, `only ${to - from} ms long`);
    const ws = words[main.key] ?? [];
    const lv = level?.[main.key];
    for (const [edge, label] of [[from, "starts"], [to, "ends"]] as const) {
      const w = ws.find((w) => w.startMs + 40 < edge && w.endMs - 40 > edge);
      if (lv) {
        const db = lv(edge);
        if (db > LOUD_AT_CUT_DB) warn(where, `${label} where the voice is loud (${Math.round(db)} dB at ${(edge / 1000).toFixed(2)})${w ? `, in "${w.text}"` : ""}: move it to quiet (npm run video -- level)`);
      } else if (w) warn(where, `${label} in the middle of "${w.text}"`);
    }
    for (const k of kept) if (k.key === main.key && from < k.to - 100 && to > k.from + 100) warn(where, `repeats ${clock(Math.max(k.from, from))}–${clock(Math.min(k.to, to))}, also in an earlier segment`);
    kept.push({ key: main.key, from, to });
    if (s.rotation != null && ![0, 90, 180, 270, -90].includes(s.rotation)) err(where, `rotation ${s.rotation}: 0, 90, 180 or -90`);
    const zoom = s.zoom ?? 1;
    if (zoom < 1 || zoom > MAX_ZOOM) err(where, `zoom ${zoom}: 1 (as shot) to ${MAX_ZOOM}`);
    else if (zoom !== 1 && (zoom < 1.08 || zoom > 1.3)) warn(where, `zoom ${zoom}: a punch-in reads as a second camera at about 1.15–1.25`);

    const ins = [...(s.inserts ?? [])].sort((a, b) => msOf(a.at) - msOf(b.at));
    let coversStart = false;
    let coversEnd = false;
    if (spill && spill.ms > 0) {
      coversStart = true;
      if (spill.ms >= to - from - 50) coversEnd = true;
      const mainAt = plan.titles?.main != null ? segmentAt(plan, summary, plan.titles.main) : undefined;
      if (mainAt && mainAt.i === i && mainAt.ms - from < spill.ms - 50) err(where, `the insert that runs on from ${spill.where} covers the main title (${clock(mainAt.ms)}): the talk stops there, shorten it`);
      spill = { ms: spill.ms - (to - from), where: spill.where };
    }
    for (const [k, x] of ins.entries()) {
      const iw = `${where}, insert ${k + 1}`;
      const src = summary.broll[x.file];
      if (!src) {
        err(iw, `no ${x.file} in the b-roll (there is: ${Object.keys(summary.broll).join(", ") || "none"})`);
        continue;
      }
      let at: number, until: number, inFrom: number;
      try {
        at = msOf(x.at);
        until = msOf(x.until);
        inFrom = insertFromMs(x, src, main, at);
      } catch (e) {
        err(iw, (e as Error).message);
        continue;
      }
      if (at < from - 50 || at > to - 50 || until <= at) err(iw, `must start inside its segment (${clock(from)}–${clock(to)}) and end after it starts`);
      else if (until > to + 50 && !x.whole) err(iw, `runs past its segment's end (${clock(to)}): only a whole shot (whole: true) goes on over the next pieces`);
      if (until - at < 1000) warn(iw, `${until - at} ms: a flash`);
      if (until - at > 10_000 && !x.sync && !x.whole) warn(iw, `${clock(until - at)} of b-roll: long for one insert over a talk`);
      if (spill && spill.ms > 0 && at - from < spill.ms - 50) err(iw, `starts under the insert that runs on from ${spill.where} (another ${clock(spill.ms - (at - from))} of it)`);
      const sec = sections?.filter((c) => c.file === x.file) ?? [];
      if (sections && !x.sync) {
        const inToS = (inFrom + (until - at)) / 1000;
        const inFromS = inFrom / 1000;
        const within = sec.find((c) => inFromS >= c.from - 0.5 && inToS <= c.to + 0.5);
        const w = sec.find((c) => c.whole && inFromS < c.to && inToS > c.from);
        if (w && (inFromS > w.from + 0.5 || inToS < w.to - 0.5)) err(iw, `${x.file} ${clock(w.from * 1000)}–${clock(w.to * 1000)} is a whole shot (${w.what ?? "a fly-by"}): use all of it, from: ${w.from} until: at + ${(w.to - w.from).toFixed(2)} with whole: true`);
        else if (!within && !w) warn(iw, `${x.file} ${clock(inFrom)}–${clock(inFrom + (until - at))} is not among the analyzer's usable sections${sec.length ? ` (${sec.map((c) => `${c.from}–${c.to}`).join(", ")})` : " (none listed for it)"}`);
      }
      if (inFrom < 0 || inFrom + (until - at) > src.durationMs + 50) err(iw, `${x.file} is ${clock(src.durationMs)} long: ${x.sync ? `synced, it starts at ${clock(inFrom)} of it (the b-roll wasn't rolling then)` : `from ${clock(inFrom)}`} for ${clock(until - at)}: runs past it`);
      const izoom = x.zoom ?? 1;
      if (izoom < 1 || izoom > MAX_INSERT_ZOOM) err(iw, `zoom ${izoom}: 1 (as shot) to ${MAX_INSERT_ZOOM}`);
      if (x.focus) {
        if (!Array.isArray(x.focus) || x.focus.length !== 2 || x.focus.some((v) => typeof v !== "number")) err(iw, "focus: [x, y], pixels of the file's picture");
        else if (x.focus[0] < 0 || x.focus[0] > src.width || x.focus[1] < 0 || x.focus[1] > src.height) err(iw, `focus ${x.focus.join(",")} is outside the picture (${src.width}×${src.height})`);
        else if (x.rotation || rotationFor(src)) err(iw, "focus on a turned picture: give pan/tilt instead");
        else if (izoom === 1) warn(iw, "focus without zoom: the whole picture shows, the focus does nothing");
        else if (panTiltFor(x.focus, src, zoomFor(0, izoom, plan.format === "vertical" ? SHORT : { w: W, h: H })).clamped) warn(iw, `focus ${x.focus.join(",")} is too near an edge for zoom ${izoom}: the picture is moved only as far as it still fills the frame`);
        if (x.pan != null || x.tilt != null) err(iw, "focus and pan/tilt together: one or the other");
      }
      if (k > 0 && at < msOf(ins[k - 1].until)) err(where, `inserts overlap at ${clock(at)}`);
      const inTo = inFrom + (until - at);
      const again = usedBroll.find((u) => u.key === x.file && inFrom < u.to - 100 && inTo > u.from + 100);
      if (again) err(iw, `${x.file} ${clock(Math.max(inFrom, again.from))}–${clock(Math.min(inTo, again.to))} is already used (${again.where}): never the same stretch of b-roll twice`);
      usedBroll.push({ key: x.file, from: inFrom, to: inTo, where: iw });
      const r0 = realMs(src, inFrom);
      if (lastIns && !Number.isNaN(r0) && (src.realAt || src.key === lastIns.key) && r0 < lastIns.realEnd - 500) err(iw, `${x.file} ${clock(inFrom)} was shot before ${lastIns.where}: the video is chronological, b-roll in ride order`);
      if (!Number.isNaN(realMs(src, inTo)) && (!lastIns || realMs(src, inTo) > lastIns.realEnd)) lastIns = { key: x.file, realEnd: realMs(src, inTo), where: lastIns && !src.realAt && src.key !== lastIns.key ? lastIns.where : iw };
      if (at <= from + 50) coversStart = true;
      if (until >= to - 50) coversEnd = true;
      if (until > to + 50) spill = { ms: until - to, where: iw };
      const mainAt = plan.titles?.main != null ? segmentAt(plan, summary, plan.titles.main) : undefined;
      if (mainAt && mainAt.i === i && at < mainAt.ms - 50 && until > mainAt.ms + 50) err(iw, `runs across the main title (${clock(mainAt.ms)}): the talk stops there`);
    }
    // A join of two pieces of the same shot jumps unless b-roll covers it or one side is punched in.
    if (prev && prev.key === main.key && !prev.coveredEnd && !coversStart && prev.zoom === zoom)
      warn(where, `jump cut at its start (${clock(lengthMs)} of the cut): punch in (zoom: ${PUNCH}) on this or the piece before, or cover the join with b-roll`);
    prev = { key: main.key, to, zoom, coveredEnd: coversEnd };
    lengthMs += to - from;
  });

  // The titles: the main title in the intro's pause, the end title over the sign-off.
  const t = plan.titles ?? {};
  const cutMs = (hit: NonNullable<ReturnType<typeof segmentAt>>) => plan.segments.slice(0, hit.i).reduce((n, s) => n + msOf(s.to) - msOf(s.from), 0) + hit.ms - msOf(hit.seg.from);
  for (const k of ["main", "end"] as const) {
    const v = t[k];
    if (v != null && !titleFile(v) && Object.keys(summary.aroll).length > 1) warn(`titles.${k}`, `several A-roll files: say which, as { file: <A-roll file>, at: <seconds> }`);
  }
  if (t.main == null) {
    if (plan.format !== "vertical") warn("titles", "no main: the main title goes in the pause after the intro has said what the video is about (titles: { main: <A-roll seconds> })");
  } else {
    const hit = segmentAt(plan, summary, t.main);
    if (!hit) err("titles.main", `${clock(titleMs(t.main))} is in no segment: it must be a moment of the talk that's kept`);
    else {
      const at = cutMs(hit);
      if (at < 3000 || at > 30_000) warn("titles.main", `${clock(at)} into the cut: the title comes after the greeting and one sentence on what the video is about, usually 5–15 s in`);
      const lv = level?.[hit.main.key];
      const w = (words[hit.main.key] ?? []).find((w) => w.startMs + 40 < hit.ms && w.endMs - 40 > hit.ms);
      if (lv && lv(hit.ms) > LOUD_AT_CUT_DB) warn("titles.main", `the voice is loud there (${Math.round(lv(hit.ms))} dB)${w ? `, in "${w.text}"` : ""}: the talk stops for the title, so put it in the quiet after the sentence`);
      else if (!lv && w) warn("titles.main", `in the middle of "${w.text}"`);
    }
  }
  if (t.end == null) {
    if (plan.format !== "vertical") warn("titles", `no end: the end title starts where the sign-off starts and plays over it (titles: { end: <A-roll seconds> }); without it, ${END_OVERLAP} s before the last word`);
  } else {
    const hit = segmentAt(plan, summary, t.end);
    if (!hit) err("titles.end", `${clock(titleMs(t.end))} is in no segment`);
    else {
      const left = lengthMs - cutMs(hit);
      if (hit.i !== plan.segments.length - 1) warn("titles.end", `in segment ${hit.i + 1}, not the last: the end title covers everything after it`);
      if (left > 11_000) warn("titles.end", `${clock(left)} of talk after it: the end title is 12 s, the talk would outlast it`);
      if (left < 3000) warn("titles.end", `only ${clock(left)} of talk after it: the end title starts as the sign-off starts, over it`);
    }
  }
  // Text titles: each at a moment of the talk that's kept, far enough from the one before (they share a track).
  const textCutAts: number[] = [];
  (plan.texts ?? []).forEach((x, k) => {
    const where = `texts ${k + 1}${x.title ? ` ("${x.title}")` : ""}`;
    if (!x.title?.trim()) err(where, "no title: the words to show");
    let hit: ReturnType<typeof segmentAt>;
    try {
      hit = segmentAt(plan, summary, textAt(x));
    } catch (e) {
      err(where, (e as Error).message);
      return;
    }
    if (!x.file && Object.keys(summary.aroll).length > 1) warn(where, `several A-roll files: say which, as file:`);
    if (!hit) {
      err(where, `${clock(msOf(x.at))} is in no segment: a text title goes over a moment of the talk that's kept`);
      return;
    }
    const at = cutMs(hit);
    const near = textCutAts.find((a) => Math.abs(a - at) < TEXT_TITLE_S * 1000);
    if (near != null) err(where, `${clock(at)} of the cut, within ${TEXT_TITLE_S} s of the text title at ${clock(near)}: they share a track, one would not be placed`);
    textCutAts.push(at);
    const mainHit = t.main != null ? segmentAt(plan, summary, t.main) : undefined;
    if (mainHit && mainHit.i === hit.i && Math.abs(mainHit.ms - hit.ms) < TEXT_TITLE_S * 1000) warn(where, `within ${TEXT_TITLE_S} s of the main title: they would overlap`);
  });
  return out;
}

// --- plan → build.json -------------------------------------------------------------------

export type Build = {
  project: string;
  timeline: string;
  fps: number;
  width: number;
  height: number;
  /** An empty timeline at the right frame rate, for Resolve to import: the API can't set a fractional rate itself. */
  fcpxml: string;
  /** Every file the cut uses, and the colour group its camera's clips go in. */
  media: { key: string; path: string; group?: string }[];
  /** Timeline frames from its start; source frames of the file (`outF` exclusive). */
  /** `rotation`: degrees to turn the clip on the timeline (Resolve's Rotation Angle), when the file is stored sideways. */
  /** `db`: the voice's volume when not as recorded (-100 silences a bleeped word); `pan`/`tilt` in timeline pixels. */
  aroll: { key: string; inF: number; outF: number; atF: number; lenF: number; zoom: number; rotation?: number; db?: number; pan?: number; tilt?: number; why?: string }[];
  /** `zoom`: the fill of the frame when the picture needs one (turned ±90°, or any picture on a short), times the insert's own zoom to a detail; `pan`/`tilt` in timeline pixels. */
  broll: { key: string; inF: number; outF: number; atF: number; rotation?: number; zoom?: number; pan?: number; tilt?: number; why?: string }[];
  /** Text titles (the template's "Basic title" macro) on video track 4: its Title and Subheading set to these words. */
  texts: { name: string; track: number; atF: number; title: string; subheading?: string }[];
  /** Beeps over bleeped words: `sound` is the beep file, placed on audio track 3 at `atF` for `lenF` frames. */
  beeps?: { sound: string; items: { atF: number; lenF: number }[] };
  /**
   * The main title (a timeline in the template's bin): its picture on track 3 at `atF`, in a gap
   * of the talk, `from`–`to` seconds of the title's own timeline; the whole of it as sound
   * on audio track 3 at `jingleAtF` (its `jingleFromS` cut off when it would start before 0).
   */
  main?: { name: string; atF: number; from: number; to: number; jingleAtF: number; jingleFromS: number; jingleDb: number };
  /**
   * The other brand titles, on track 3, in order: at `atF`, or `afterF` frames after the one
   * before ends. The end title overlaps the talk's end and may run past it.
   */
  titles: ({ name: string; track: number; end?: true } & ({ atF: number } | { afterF: number }))[];
  /** The music, from `atF` to the end of everything. */
  music?: { path: string; durationMs: number; db: number; atF: number; fadeInF: number; fadeOutF: number };
  /** Voice isolation on every A-roll voice item, 0–100 (Resolve's AI; absent: off). */
  voiceIsolation?: number;
  /** The cut's length: the talk, with the main title's gap. The end title may run past it. */
  lengthF: number;
};

export function buildOf(o: { plan: Plan; summary: Summary; settings: Settings; p: Paths; planFile?: string }): Build {
  const { plan, summary, settings, p } = o;
  const fps = summary.fps;
  const frame = plan.format === "vertical" ? SHORT : { w: W, h: H };
  const short = plan.format === "vertical";
  const planBase = o.planFile ? path.basename(o.planFile).replace(/\.ya?ml$/, "") : "plan";
  const isMain = planBase === "plan";
  const fr = (ms: number) => Math.round((ms / 1000) * fps);
  const media = new Map<string, Build["media"][number]>();
  const use = (s: Source) => {
    if (!media.has(s.key)) media.set(s.key, { key: s.key, path: s.file, ...(s.group ? { group: s.group } : {}) });
  };
  const on = (k: keyof typeof TITLES) => settings.titles?.[k] !== false;
  const nameOf = (k: keyof typeof TITLES) => {
    const v = settings.titles?.[k];
    return typeof v === "string" ? v : TITLES[k];
  };
  const music = musicFile(settings);
  const hasMusic = !!music && existsSync(music);

  // The talk in pieces: the segments, the one the main title falls in split there, since the talk stops for the title.
  type Piece = { seg: number; main: Source; fromMs: number; toMs: number; zoom: number; rotation: number; inserts: Insert[]; why?: string; db?: number; pan?: number; tilt?: number };
  const mainHit = on("main") && plan.titles?.main != null ? segmentAt(plan, summary, plan.titles.main) : undefined;
  const endHit = on("end") && plan.titles?.end != null ? segmentAt(plan, summary, plan.titles.end) : undefined;
  const pieces: Piece[] = [];
  let titleBefore: number | undefined;
  plan.segments.forEach((s, i) => {
    const main = arollOf(s, summary)!;
    const piece: Piece = { seg: i, main, fromMs: msOf(s.from), toMs: msOf(s.to), zoom: s.zoom ?? 1, rotation: s.rotation ?? 0, inserts: s.inserts ?? [], ...(s.why ? { why: s.why } : {}), ...(s.pan ? { pan: s.pan } : {}), ...(s.tilt ? { tilt: s.tilt } : {}) };
    if (mainHit?.i !== i) {
      pieces.push(...bleeped(piece));
      return;
    }
    const t = Math.min(Math.max(mainHit.ms, piece.fromMs), piece.toMs);
    // A sliver under 0.3 s on either side of the title (the segment ends just after the title point) is dropped, not left as a flash.
    if (t - piece.fromMs >= 300) pieces.push({ ...piece, toMs: t, inserts: piece.inserts.filter((x) => msOf(x.at) < t) });
    titleBefore = pieces.length;
    if (piece.toMs - t >= 300) pieces.push({ ...piece, fromMs: t, inserts: piece.inserts.filter((x) => msOf(x.at) >= t) });
  });

  // A bleeped word: the piece is split around it, the word's slice silent (the frames run on: no jump), a beep over it.
  function bleeped(piece: Piece): Piece[] {
    const hits = (plan.beeps ?? [])
      .filter((b) => (b.file ?? piece.main.key) === piece.main.key)
      .map((b) => ({ from: Math.max(msOf(b.from), piece.fromMs), to: Math.min(msOf(b.to), piece.toMs) }))
      .filter((b) => b.to > b.from)
      .sort((a, b) => a.from - b.from);
    if (!hits.length) return [piece];
    const out: Piece[] = [];
    let at = piece.fromMs;
    for (const h of hits) {
      if (h.from > at) out.push({ ...piece, fromMs: at, toMs: h.from, inserts: piece.inserts.filter((x) => msOf(x.at) >= at && msOf(x.at) < h.from) });
      out.push({ ...piece, fromMs: Math.max(at, h.from), toMs: h.to, db: -100, inserts: [] });
      at = h.to;
    }
    if (piece.toMs > at) out.push({ ...piece, fromMs: at, toMs: piece.toMs, inserts: piece.inserts.filter((x) => msOf(x.at) >= at) });
    return out;
  }
  const gapF = fr((MAIN_TITLE.pictureTo - MAIN_TITLE.pictureFrom) * 1000);
  const aroll: Build["aroll"] = [];
  const beeps: { atF: number; lenF: number }[] = [];
  const broll: Build["broll"] = [];
  const texts: Build["texts"] = [];
  const textHits = on("text") ? (plan.texts ?? []).map((t) => ({ t, hit: segmentAt(plan, summary, textAt(t)), placed: false })) : [];
  let at = 0;
  let mainAtF: number | undefined;
  let endAtF: number | undefined;
  for (const [i, s] of pieces.entries()) {
    if (titleBefore === i) {
      mainAtF = at;
      at += gapF;
    }
    use(s.main);
    // The file's own frames in and out; the piece's length on the timeline in the timeline's frames (another camera may run at another rate).
    const inF = Math.round((s.fromMs / 1000) * s.main.fps);
    const outF = Math.round((s.toMs / 1000) * s.main.fps);
    const len = fr(s.toMs - s.fromMs);
    if (outF - inF <= 0 || len <= 0) continue;
    const rot = (((rotationFor(s.main) + s.rotation) % 360) + 360) % 360;
    aroll.push({ key: s.main.key, inF, outF, atF: at, lenF: len, zoom: zoomFor(rot, s.zoom, frame), ...(rot ? { rotation: rot } : {}), ...(s.db != null ? { db: s.db } : {}), ...(s.pan ? { pan: s.pan } : {}), ...(s.tilt ? { tilt: s.tilt } : {}), ...(s.why ? { why: s.why } : {}) });
    if (s.db != null && s.db <= -100) beeps.push({ atF: at, lenF: len });
    if (endHit && endHit.i === s.seg && endHit.ms >= s.fromMs - 50 && endHit.ms <= s.toMs + 50) endAtF = at + fr(Math.min(Math.max(endHit.ms, s.fromMs), s.toMs) - s.fromMs);
    for (const th of textHits) {
      if (th.placed || !th.hit || th.hit.i !== s.seg || th.hit.ms < s.fromMs - 50 || th.hit.ms > s.toMs + 50) continue;
      th.placed = true;
      texts.push({ name: nameOf("text"), track: 4, atF: at + fr(Math.min(Math.max(th.hit.ms, s.fromMs), s.toMs) - s.fromMs), title: th.t.title, ...(th.t.subheading ? { subheading: th.t.subheading } : {}) });
    }
    for (const x of s.inserts) {
      const src = summary.broll[x.file];
      use(src);
      const atF = at + fr(msOf(x.at) - s.fromMs);
      // A whole shot runs past its piece over the following ones; anything else ends with its piece.
      const endF = x.whole ? atF + fr(msOf(x.until) - msOf(x.at)) : Math.min(at + len, at + fr(msOf(x.until) - s.fromMs));
      const a = Math.round((insertFromMs(x, src, s.main, msOf(x.at)) / 1000) * src.fps);
      const n = endF - atF;
      if (n <= 0) continue;
      // The b-roll's own frames: as many as the timeline shows, at its own rate.
      const srcN = Math.round((n / fps) * src.fps);
      const brot = (((rotationFor(src) + (x.rotation ?? 0)) % 360) + 360) % 360;
      const bzoom = zoomFor(brot, x.zoom ?? 1, frame);
      const pt = x.focus && !brot ? panTiltFor(x.focus, src, bzoom, frame) : { pan: x.pan ?? 0, tilt: x.tilt ?? 0 };
      broll.push({ key: x.file, inF: a, outF: a + srcN, atF, ...(brot ? { rotation: brot } : {}), ...(bzoom !== 1 ? { zoom: bzoom } : {}), ...(pt.pan ? { pan: pt.pan } : {}), ...(pt.tilt ? { tilt: pt.tilt } : {}), ...(x.why ? { why: x.why } : {}) });
    }
    at += len;
  }
  if (titleBefore === pieces.length) {
    mainAtF = at;
    at += gapF;
  }
  // A whole shot that runs past the end of the cut (or into the main title's gap) is trimmed there.
  for (const b of broll) {
    const stop = mainAtF != null && b.atF < mainAtF && b.atF + (b.outF - b.inF) * (fps / summary.broll[b.key].fps) > mainAtF ? mainAtF : at;
    const maxN = Math.max(0, stop - b.atF);
    const n = Math.round((b.outF - b.inF) * (fps / summary.broll[b.key].fps));
    if (n > maxN) b.outF = b.inF + Math.round((maxN / fps) * summary.broll[b.key].fps);
  }

  // The titles, in their order: main, social, music by; the end title over the sign-off.
  const main: Build["main"] | undefined =
    mainAtF == null
      ? undefined
      : {
          name: nameOf("main"), atF: mainAtF, from: MAIN_TITLE.pictureFrom, to: MAIN_TITLE.pictureTo,
          jingleAtF: Math.max(0, mainAtF - fr(MAIN_TITLE.pictureFrom * 1000)),
          jingleFromS: Math.max(0, MAIN_TITLE.pictureFrom - mainAtF / fps),
          jingleDb: MAIN_TITLE.jingleDb,
        };
  const afterMainF = mainAtF == null ? 0 : mainAtF + gapF;
  const titles: Build["titles"] = [];
  if (on("social")) titles.push({ name: nameOf("social"), track: 3, atF: Math.min(afterMainF + fr(TITLE_AFTER.social * 1000), Math.max(0, at - fr(8000))) });
  if (on("musicBy") && hasMusic) titles.push({ name: nameOf("musicBy"), track: 3, afterF: fr(TITLE_AFTER.musicBy * 1000) });
  if (on("end")) titles.push({ name: nameOf("end"), track: 3, atF: endAtF ?? Math.max(0, at - fr(END_OVERLAP * 1000)), end: true });
  return {
    project: settings.resolve?.project ?? p.name,
    timeline: plan.timeline ?? (isMain ? settings.resolve?.timeline ?? p.name : planBase),
    fps, width: frame.w, height: frame.h, fcpxml: isMain ? p.fcpxml : path.join(p.tmp, `${planBase}.fcpxml`),
    media: [...media.values()],
    aroll, broll: broll.sort((a, b) => a.atF - b.atF),
    ...(beeps.length ? { beeps: { sound: BEEP, items: beeps } } : {}),
    ...(main && !short ? { main } : {}),
    titles: short ? [] : titles,
    texts: short ? [] : texts.sort((a, b) => a.atF - b.atF),
    ...(settings.voiceIsolation ? { voiceIsolation: Math.max(0, Math.min(100, Math.round(settings.voiceIsolation))) } : {}),
    ...(hasMusic
      ? { music: { path: music, durationMs: durationOf(music), db: settings.musicDb ?? MUSIC_DB, atF: mainAtF == null ? 0 : Math.max(0, mainAtF - fr(MAIN_TITLE.musicLead * 1000)), fadeInF: fr(1000), fadeOutF: fr(3000) } }
      : {}),
    lengthF: at,
  };
}

/** An empty FCPXML sequence at `fps` and `w`×`h`: Resolve makes a timeline of it with that rate. */
export function emptyFcpxml(name: string, fps: number, w: number, h: number): string {
  const [num, den] = Math.abs(fps - Math.round(fps)) < 0.01 ? [1, Math.round(fps)] : [1001, Math.round(fps * 1001)];
  const frame = `${num}/${den}s`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.8">
  <resources>
    <format id="r1" name="FFVideoFormat${h}p${String(fps).replace(".", "")}" frameDuration="${frame}" width="${w}" height="${h}"/>
  </resources>
  <library>
    <event name="${name}">
      <project name="${name}">
        <sequence format="r1" duration="${frame}" tcStart="3600s" tcFormat="NDF">
          <spine>
            <gap name="Gap" offset="3600s" start="3600s" duration="${frame}"/>
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`;
}

// --- transcript --------------------------------------------------------------------------

/** The transcript as lines a person (or an agent) reads: a phrase each, with its times. */
export function transcriptText(words: Word[]): string {
  const lines: string[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) lines.push(`[${(cur[0].startMs / 1000).toFixed(2)}–${(cur.at(-1)!.endMs / 1000).toFixed(2)}] ${cur.map((w) => w.text).join(" ")}`);
    cur = [];
  };
  for (const w of words) {
    if (cur.length && w.startMs - cur.at(-1)!.endMs > 700) flush();
    cur.push(w);
    if (/[.!?]$/.test(w.text) || cur.length >= 18) flush();
  }
  flush();
  return `${lines.join("\n")}\n`;
}
