# A b-roll pass on the timeline as it is: appends tmp/broll.json's items on video track 2 (turned as
# planned, in their camera's colour group), each as one clip with its sound on audio track 2 at the
# minimum volume, for the user to bring up where wanted. (An older timeline with the music on audio 2:
# the sound goes on audio 4 and is linked to the picture.) Nothing else is touched. The result goes
# to tmp/broll.result.json too (a long list outlasts the MCP's timeout). ARGS: project, timeline, items (path)
import json, os
BROLL_AUDIO_TRACK = 2  # audio 1 voice, 2 b-roll, 3 jingle, 4 music (older timelines: 2 music, 4 b-roll)
MIN_DB = -100.0
pm = resolve.GetProjectManager()
project = load_project(pm, ARGS["project"])
mp = project.GetMediaPool()
root = mp.GetRootFolder()
tl = timeline_named(project, ARGS["timeline"])
if not tl:
    raise RuntimeError(f'No timeline "{ARGS["timeline"]}" in {project.GetName()}')
with open(ARGS["items"], encoding="utf-8") as f:
    B = json.load(f)
was_open = project.GetCurrentTimeline()
if not was_open or was_open.GetName() != tl.GetName():
    project.SetCurrentTimeline(tl)  # AppendToTimeline works on the open timeline
fps = float(tl.GetSetting("timelineFrameRate")); start = tl.GetStartFrame()
while tl.GetTrackCount("video") < 2:
    tl.AddTrack("video")
while tl.GetTrackCount("audio") < BROLL_AUDIO_TRACK:
    tl.AddTrack("audio")
old_layout = tl.GetTrackName("audio", 2) == "Music" and bool(tl.GetItemListInTrack("audio", 2))
if old_layout:
    BROLL_AUDIO_TRACK = 4
    while tl.GetTrackCount("audio") < 4:
        tl.AddTrack("audio")
tl.SetTrackName("audio", BROLL_AUDIO_TRACK, "B-roll")
have = clips_under(bin_named(mp, root, "Footage"))
groups = {g.GetName(): g for g in project.GetColorGroupsList()}
status = os.path.join(os.path.dirname(ARGS["items"]), "broll.result.json")
placed, failed = [], []
def save(busy):
    with open(status, "w", encoding="utf-8") as f:
        json.dump({"busy": busy, "placed": placed, "failed": failed}, f, indent=1)
for i, x in enumerate(B["items"]):
    clip = have.get(x["key"])
    if not clip:
        failed.append({"key": x["key"], "atS": x["atS"], "why": "not in the Footage bin"}); continue
    one = {"mediaPoolItem": clip, "startFrame": x["inF"], "endFrame": x["outF"], "trackIndex": 2, "recordFrame": start + x["atF"]}
    got = [g for g in (mp.AppendToTimeline([dict(one, mediaType=1) if old_layout else one]) or []) if g.GetTrackTypeAndIndex()[0] == "video"]
    if not got:
        failed.append({"key": x["key"], "atS": x["atS"], "why": "not placed (something there?)"}); continue
    it = got[0]
    if x.get("rotation"):
        it.SetProperty("RotationAngle", x["rotation"])
    if x.get("zoom", 1) != 1:
        it.SetProperties({"ZoomX": x["zoom"], "ZoomY": x["zoom"]})
    g = x.get("group")
    if g and g in groups:
        it.AssignToColorGroup(groups[g])
    # Its sound, silent: part of the same clip, or (old layout) appended on audio 4 and linked.
    if old_layout:
        snd = mp.AppendToTimeline([dict(one, trackIndex=BROLL_AUDIO_TRACK, mediaType=2)]) or []
        if snd:
            tl.SetClipsLinked([it, snd[0]], True)
    else:
        snd = [s for s in (it.GetLinkedItems() or []) if s.GetTrackTypeAndIndex()[0] == "audio"]
    for s in snd:
        s.SetProperties({"AudioVolume": MIN_DB})
    placed.append({"key": x["key"], "atS": x["atS"], "endS": round((it.GetEnd() - start) / fps, 2), "rotation": x.get("rotation", 0), "sound": bool(snd)})
    if i % 10 == 0:
        save(True)
save(False)
if was_open and was_open.GetName() != tl.GetName():
    project.SetCurrentTimeline(was_open)
result = {"placed": len(placed), "failed": failed, "v2": len(tl.GetItemListInTrack("video", 2) or []), "noSound": sum(1 for p in placed if not p["sound"])}
