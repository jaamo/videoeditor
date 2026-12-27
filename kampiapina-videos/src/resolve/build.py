# The plan (tmp/build.json) as a timeline in Resolve: the A-roll pieces with their voice on
# tracks 1, b-roll over them on 2, the brand titles on 3 (the main title in a gap of the talk,
# its jingle on audio 3, the end title over the sign-off), music under it all, each clip in
# its camera's colour group, punch-ins as zooms.
# ARGS: build (path of build.json), force (replace a timeline of that name: the old one is renamed aside)
import json, os
with open(ARGS["build"], encoding="utf-8") as f:
    B = json.load(f)
pm = resolve.GetProjectManager()
project = load_project(pm, B["project"])
mp = project.GetMediaPool()
root = mp.GetRootFolder()
warnings = []

# The media: in the Footage bin (imported if it isn't there yet), the music in Music.
footage = bin_named(mp, root, "Footage")
mp.SetCurrentFolder(footage)
have = clips_under(footage)
todo = [m["path"] for m in B["media"] if m["key"] not in have]
if todo:
    mp.ImportMedia(todo)
    have = clips_under(footage)
items = {}
for m in B["media"]:
    if m["key"] not in have:
        raise RuntimeError(f'{m["key"]} is not in the Footage bin and could not be imported from {m["path"]}')
    items[m["key"]] = have[m["key"]]
music_item = None
if B.get("music"):
    mbin = bin_named(mp, root, "Music")
    mp.SetCurrentFolder(mbin)
    key = os.path.basename(B["music"]["path"])
    if key not in clips_in(mbin):
        mp.ImportMedia([B["music"]["path"]])
    music_item = clips_in(mbin).get(key)
    if not music_item:
        warnings.append(f"music {key} could not be imported: no music")
titles = {}
for t in B["titles"]:
    c = find_clip(root, t["name"])
    if not c:
        warnings.append(f'no title "{t["name"]}" in the media pool (the template has it in Brand/Titles): left out')
    titles[t["name"]] = c
groups = {g.GetName(): g for g in project.GetColorGroupsList()}

# The timeline: imported empty at the plan's frame rate (the API can't set a fractional rate).
name = B["timeline"]
old = timeline_named(project, name)
if old:
    if not ARGS.get("force"):
        raise RuntimeError(f'Timeline "{name}" exists in {project.GetName()}. It may hold edits made by hand: build with --force to put it aside (renamed "{name} (old N)") and make it again')
    n = 1
    while timeline_named(project, f"{name} (old {n})"):
        n += 1
    old.SetName(f"{name} (old {n})")
    warnings.append(f'the timeline before is now "{name} (old {n})"')
was_open = project.GetCurrentTimeline()
mp.SetCurrentFolder(root)
tl = mp.ImportTimelineFromFile(B["fcpxml"], {"timelineName": name, "importSourceClips": False})
if not tl:
    raise RuntimeError(f'Resolve did not make a timeline from {B["fcpxml"]}')
project.SetCurrentTimeline(tl)
tl.SetSetting("useCustomSettings", "1")
tl.SetSetting("timelineResolutionWidth", str(B["width"]))
tl.SetSetting("timelineResolutionHeight", str(B["height"]))
fps = float(tl.GetSetting("timelineFrameRate"))
if abs(fps - B["fps"]) > 0.01:
    warnings.append(f"the timeline is {fps} fps, the plan {B['fps']}")
for it in tl.GetItemListInTrack("video", 1) or []:
    tl.DeleteClips([it])
while tl.GetTrackCount("video") < (4 if B.get("texts") else 3):
    tl.AddTrack("video")
while tl.GetTrackCount("audio") < 3:
    tl.AddTrack("audio")
while tl.GetTrackCount("audio") < 4:
    tl.AddTrack("audio")
for i, n in ((1, "A-roll"), (2, "B-roll"), (3, "Titles")) + (((4, "Text"),) if B.get("texts") else ()):
    tl.SetTrackName("video", i, n)
for i, n in ((1, "Voice"), (2, "B-roll"), (3, "Beeps" if B.get("beeps") else "Jingle"), (4, "Music")):
    tl.SetTrackName("audio", i, n)
start = tl.GetStartFrame()

# A-roll with its voice, one piece at a time: a clip at another frame rate than the timeline's
# may come out a frame longer or shorter than planned, so each piece goes where the one
# before really ended, and everything planned after it moves by the same amount (`shifts`).
shifts = []  # (planned atF, shift in frames) after each piece
def shift_at(atF):
    s = 0
    for a, d in shifts:
        if a <= atF:
            s = d
    return s
placed, shift, missed = [], 0, 0
for a in B["aroll"]:
    got = mp.AppendToTimeline([{"mediaPoolItem": items[a["key"]], "startFrame": a["inF"], "endFrame": a["outF"], "trackIndex": 1, "recordFrame": start + a["atF"] + shift}]) or []
    if not got:
        missed += 1
        placed.append(None)
        continue
    placed.append(got[0])
    actual_end = int(got[0].GetEnd()) - start
    shift += actual_end - (a["atF"] + shift + a["lenF"])
    shifts.append((a["atF"], shift))
if missed:
    warnings.append(f"{len(B['aroll']) - missed} of {len(B['aroll'])} A-roll pieces placed")
if shift:
    warnings.append(f"the pieces drifted {shift} frames from the plan by the end (clips at another frame rate): inserts and titles moved with them")
# Picture and voice of each piece are one linked clip (appended without mediaType, Resolve links them
# itself). A piece whose sound came in on its own is linked to it here; a piece without sound is reported.
voice = {(int(x.GetStart()), int(x.GetEnd())): x for x in (tl.GetItemListInTrack("audio", 1) or [])}
relinked, soundless = 0, 0
for item in placed:
    if item is None or any(x.GetTrackTypeAndIndex()[0] == "audio" for x in (item.GetLinkedItems() or [])):
        continue
    snd = voice.get((int(item.GetStart()), int(item.GetEnd())))
    if snd and tl.SetClipsLinked([item, snd], True):
        relinked += 1
    else:
        soundless += 1
if relinked:
    warnings.append(f"{relinked} A-roll pieces came in with their sound unlinked: linked now")
if soundless:
    warnings.append(f"{soundless} A-roll pieces have no linked sound on audio 1")
groupless = set()
voice_iso_missed = []
def grade(item, key):
    g = next((m.get("group") for m in B["media"] if m["key"] == key), None)
    if not g:
        groupless.add(key)
        return
    if g not in groups:
        groups[g] = project.AddColorGroup(g)
        warnings.append(f'made the colour group "{g}": the project had none')
    item.AssignToColorGroup(groups[g])
for a, item in zip(B["aroll"], placed):
    if item is None:
        continue
    grade(item, a["key"])
    if a.get("zoom", 1) != 1:
        item.SetProperties({"ZoomX": a["zoom"], "ZoomY": a["zoom"]})
    if a.get("rotation"):
        item.SetProperty("RotationAngle", a["rotation"])
    if a.get("pan") or a.get("tilt"):
        item.SetProperties({"Pan": float(a.get("pan", 0)), "Tilt": float(a.get("tilt", 0))})
    if a.get("db") is not None:
        # The voice is linked to the picture: the volume goes on the sound item.
        for linked in [item] + (item.GetLinkedItems() or []):
            try:
                linked.SetProperties({"AudioVolume": float(a["db"])})
            except Exception:
                pass
    if B.get("voiceIsolation"):
        # Resolve's AI voice isolation, on the sound item (reached through the picture's links).
        for linked in item.GetLinkedItems() or []:
            try:
                if linked.GetVoiceIsolationState() is not None and not linked.SetVoiceIsolationState({"isEnabled": True, "amount": int(B["voiceIsolation"])}):
                    voice_iso_missed.append(a["atF"])
            except Exception:
                pass

# B-roll: each insert as one clip, picture on video 2 and its sound on audio 2 (the same index), at the minimum volume (the user brings it up where wanted).
if B["broll"]:
    infos = [{"mediaPoolItem": items[b["key"]], "startFrame": b["inF"], "endFrame": b["outF"], "trackIndex": 2, "recordFrame": start + b["atF"] + shift_at(b["atF"])} for b in B["broll"]]
    placed_b = mp.AppendToTimeline(infos) or []
    if len(placed_b) != len(infos):
        warnings.append(f"{len(placed_b)} of {len(infos)} inserts placed")
    placed_b = [it for it in placed_b if it.GetTrackTypeAndIndex()[0] == "video"]
    for b, item in zip(B["broll"], placed_b):
        grade(item, b["key"])
        if b.get("rotation"):
            item.SetProperty("RotationAngle", b["rotation"])
        if b.get("zoom", 1) != 1:
            item.SetProperties({"ZoomX": b["zoom"], "ZoomY": b["zoom"]})
        if b.get("pan") or b.get("tilt"):
            item.SetProperties({"Pan": float(b.get("pan", 0)), "Tilt": float(b.get("tilt", 0))})
        snd = [x for x in (item.GetLinkedItems() or []) if x.GetTrackTypeAndIndex()[0] == "audio"]
        if snd:
            for x in snd:
                x.SetProperties({"AudioVolume": -100.0})
        else:
            warnings.append(f"no sound with the insert at {round((item.GetStart() - start) / fps, 1)} s")

# Beeps over the bleeped words: the beep file (imported into a Sound bin) on audio 3, as long as the silenced slice.
if B.get("beeps"):
    sbin = bin_named(mp, root, "Sound")
    mp.SetCurrentFolder(sbin)
    bkey = os.path.basename(B["beeps"]["sound"])
    beep = clips_in(sbin).get(bkey)
    if not beep:
        mp.ImportMedia([B["beeps"]["sound"]])
        beep = clips_in(sbin).get(bkey)
    mp.SetCurrentFolder(root)
    if not beep:
        warnings.append(f"the beep {bkey} could not be imported: the bleeped words are silent, no beep")
    else:
        bfps = float(beep.GetClipProperty("FPS") or fps)
        for x in B["beeps"]["items"]:
            got = mp.AppendToTimeline([{"mediaPoolItem": beep, "startFrame": 0, "endFrame": max(1, round(x["lenF"] / fps * bfps)), "trackIndex": 3, "recordFrame": start + x["atF"] + shift_at(x["atF"]), "mediaType": 2}]) or []
            if not got:
                warnings.append(f"a beep at {round(x['atF'] / fps, 1)} s was not placed")

# The main title: its picture in the gap left for it on track 3, its jingle whole on audio 3, under the intro.
main_end = 0
if B.get("main"):
    m = B["main"]
    c = find_clip(root, m["name"])
    if not c:
        warnings.append(f'no main title "{m["name"]}" in the media pool (the template has it in Brand/Titles): left out, the gap for it is there')
    else:
        cfps = float(c.GetClipProperty("FPS") or fps)
        got = mp.AppendToTimeline([{"mediaPoolItem": c, "startFrame": round(m["from"] * cfps), "endFrame": round(m["to"] * cfps), "trackIndex": 3, "recordFrame": start + m["atF"] + shift_at(m["atF"]), "mediaType": 1}]) or []
        if got:
            main_end = int(got[0].GetEnd()) - start
        else:
            warnings.append("the main title's picture was not placed")
        jingle = {"mediaPoolItem": c, "trackIndex": 3, "recordFrame": start + m["jingleAtF"] + shift_at(m["atF"]), "mediaType": 2}
        if m["jingleFromS"] > 0:
            jingle.update({"startFrame": round(m["jingleFromS"] * cfps), "endFrame": int(c.GetClipProperty("Frames"))})
        got = mp.AppendToTimeline([jingle]) or []
        if got:
            got[0].SetProperties({"AudioVolume": m["jingleDb"]})
        else:
            warnings.append("the main title's jingle was not placed")

# The other titles on track 3, in order: Social links after the main title, Music by Kampiapina after it; the end title over the sign-off.
prev_end = main_end
end_at, end_frames = B["lengthF"], 0
for t in B["titles"]:
    c = titles.get(t["name"])
    if not c:
        continue
    at = t["atF"] + shift_at(t["atF"]) if "atF" in t else prev_end + t["afterF"]
    got = mp.AppendToTimeline([{"mediaPoolItem": c, "trackIndex": t["track"], "recordFrame": start + at}]) or []
    if not got:
        warnings.append(f'"{t["name"]}" was not placed')
        continue
    prev_end = int(got[0].GetEnd()) - start
    if t.get("end"):
        end_at, end_frames = at, int(got[0].GetDuration())

# Text titles (the template's "Basic title": a Kampiapina title macro with a Title and a Subheading) on video 4, each with its words set.
text_comps = {}
for t in B.get("texts") or []:
    if t["name"] not in text_comps:
        text_comps[t["name"]] = find_clip(root, t["name"])
    c = text_comps[t["name"]]
    if not c:
        warnings.append(f'no text title "{t["name"]}" in the media pool (the template has it in Brand/Titles): "{t["title"]}" left out')
        continue
    got = mp.AppendToTimeline([{"mediaPoolItem": c, "trackIndex": t["track"], "recordFrame": start + t["atF"] + shift_at(t["atF"])}]) or []
    if not got:
        warnings.append(f'the text title "{t["title"]}" at {round(t["atF"] / fps, 1)} s was not placed')
        continue
    if not set_title_text(got[0], t["title"], t.get("subheading")):
        warnings.append(f'the text title at {round(t["atF"] / fps, 1)} s still says what the template says: "{t["title"]}" could not be set on it')

# Music from before the main title to the end of the end title, faded.
if music_item and B.get("music"):
    m = B["music"]
    total = max(B["lengthF"] + shift, end_at + end_frames)
    need = total - m["atF"]
    have_frames = round(m["durationMs"] / 1000 * fps)
    if have_frames < need:
        warnings.append(f"the music is {round(m['durationMs'] / 1000)} s, the video {round(total / fps)} s: it ends early")
    # An audio clip's own frames count at its rate (the project's, for a music file), not the timeline's.
    mfps = float(music_item.GetClipProperty("FPS") or fps)
    got = mp.AppendToTimeline([{"mediaPoolItem": music_item, "startFrame": 0, "endFrame": round(min(need, have_frames) / fps * mfps), "trackIndex": 4, "recordFrame": start + m["atF"], "mediaType": 2}]) or []
    if got:
        got[0].SetProperties({"AudioVolume": m["db"]})
        got[0].SetFades({"FadeIn": m["fadeInF"], "FadeOut": m["fadeOutF"]})
    else:
        warnings.append("the music was not placed")

if groupless:
    warnings.append(f"no colour group for {', '.join(sorted(groupless))}: the camera is unknown")
if voice_iso_missed:
    warnings.append(f"voice isolation could not be set on {len(voice_iso_missed)} voice clips (first at {round(voice_iso_missed[0] / fps, 1)} s)")
d = timeline_dump(tl)
# The timeline the user had open before comes back.
if was_open and was_open.GetName() != name:
    project.SetCurrentTimeline(was_open)
result = {"timeline": name, "fps": fps, "lengthS": d["lengthS"], "items": {k: len(v) for k, v in d["tracks"].items()}, "warnings": warnings}
# A long build outlasts the MCP's timeout: the result is written next to build.json too (tmp/build.result.json).
with open(os.path.join(os.path.dirname(ARGS["build"]), "build.result.json"), "w", encoding="utf-8") as f:
    json.dump(result, f, indent=1)
