"""Turns tools/out/*.json + handdata.py into screen/packs/<id>.js (compact, lazy-loaded by the screen and by main.js).
Value codes per trait: N n ? m y Y (No, probably no, unknown, mixed, probably yes, Yes), two traits per base-36 char."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import handdata as H
HERE = os.path.dirname(__file__); OUT = os.path.join(HERE, "out"); DEST = os.path.join(HERE, "..", "screen", "packs")
os.makedirs(DEST, exist_ok=True)
CODES = "Nn?myY"; B36 = "0123456789abcdefghijklmnopqrstuvwxyz"
ROOT = [("root.real", "Is it real (not made up)?"), ("root.person", "Is it a person?"), ("root.living", "Is it a living thing (person, animal or plant)?"),
        ("root.animal", "Is it an animal?"), ("root.place", "Is it a place?"), ("root.eat", "Is it something you eat or drink?"),
        ("root.object", "Is it a man-made object?"), ("sh.female", "Is it female?"), ("sh.human", "Is it human?")]
META = {
 "people": ("Famous People", "person", "Real public figures"),
 "fictional": ("Fictional Characters", "character", "Books, film, TV, games, anime, cartoons, myths"),
 "animals": ("Animals", "animal", "Pets, wild animals, sea life, bugs, dinosaurs"),
 "objects": ("Objects & Foods", "thing", "Things around you and things you eat or drink"),
 "places": ("Places", "place", "Countries, cities, landmarks and natural wonders"),
}
def encode(vals):
    if len(vals) % 2: vals = vals + ["N"]
    return "".join(B36[CODES.index(vals[i]) * 6 + CODES.index(vals[i + 1])] for i in range(0, len(vals), 2))

def root_for(pid, v):
    r = {}
    if pid == "people": r = dict(real="Y", person="Y", living="Y", animal="N", place="N", eat="N", object="N")
    elif pid == "fictional":
        hum = v.get("f.human") == "Y"; ani = v.get("f.animal") == "Y"
        r = dict(real="N", person="Y" if hum else ("n" if ani else "m"), living="y" if (hum or ani) else "m", animal="y" if ani else "N", place="N", eat="N", object="N")
    elif pid == "animals": r = dict(real="N" if v.get("a.extinct") == "Y" else "Y", person="N", living="Y", animal="Y", place="N", eat="n" if v.get("a.eaten") == "Y" else "N", object="N")
    elif pid == "objects":
        fd = v.get("o.food") in "Yy" or v.get("o.drink") in "Yy"
        r = dict(real="Y", person="N", living="Y" if v.get("_name") == "Tree" else "N", animal="N", place="N", eat="Y" if fd else "N", object="N" if fd or v.get("_name") in ("Tree", "Rock") else "Y")
    elif pid == "places": r = dict(real="Y", person="N", living="N", animal="N", place="Y", eat="N", object="m" if v.get("pl.built") == "Y" else "N")
    out = {"root." + k: x for k, x in r.items()}
    out.setdefault("sh.female", v.get("sh.female", "N")); out.setdefault("sh.human", v.get("sh.human", "N"))
    if pid == "animals": out["sh.female"] = "m"
    return out

def hand(pid, traits, block, prefix):
    ents = []
    rows = H.parse(block)
    for i, (name, ts) in enumerate(rows):
        v = {t: "N" for t, _ in traits}
        for x in ts:
            v[prefix + x.lstrip("~")] = "y" if x.startswith("~") else "Y"
        if pid == "animals" and v.get("a.pet") == "N" and v.get("a.farm") == "N" and v.get("a.extinct") == "N": v["a.wild"] = v.get("a.wild") if v.get("a.wild") != "N" else "Y"
        v["_name"] = name
        ents.append({"n": name, "k": name.lower().replace(" ", "-"), "w": max(10, 200 - i), "v": v})
    return {"id": pid, "traits": traits, "ents": ents}

def write(pack):
    pid = pack["id"]
    traits = ROOT + [t for t in pack["traits"] if not t[0].startswith(("root.", "sh."))]
    ids = [t for t, _ in traits]
    ents = []
    for e in pack["ents"]:
        v = dict(e["v"]); v.update(root_for(pid, v))
        vals = [v.get(t, "N") if v.get(t, "N") in CODES else "?" for t in ids]
        ents.append([e["n"], e["k"], round(math.log(max(e["w"], 2)), 2), encode(vals)] + ([e["sub"]] if e.get("sub") else []))
    title, noun, blurb = META[pid]
    obj = {"id": pid, "title": title, "noun": noun, "blurb": blurb,
           "source": "Wikidata (CC0) via QLever, built by tools/build_wikidata.py" if pid in ("people", "fictional", "places") else "Original hand-written trait table (tools/handdata.py)",
           "licence": "CC0 1.0 (Wikidata facts); trait questions and encoding original" if pid in ("people", "fictional", "places") else "Original work",
           "traits": traits, "ents": ents}
    js = "/* Milo the Mind Reader pack: %s. %s. Licence: %s */\n(globalThis.GW_PACKS=globalThis.GW_PACKS||{})[%s]=%s;\n" % (title, obj["source"], obj["licence"], json.dumps(pid), json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
    open(os.path.join(DEST, pid + ".js"), "w", encoding="utf-8").write(js)
    print(pid, len(ents), "ents", len(traits), "traits", len(js.encode()), "bytes")

for pid in ("people", "fictional", "places"):
    write(json.load(open(os.path.join(OUT, pid + ".json"))))
write(hand("animals", H.ANIMAL_TRAITS, H.ANIMALS, "a."))
write(hand("objects", H.OBJ_TRAITS, H.OBJECTS, "o."))
