"""Tiny Wikidata helper for the Milo the Mind Reader pack builder.
Queries the free public QLever Wikidata SPARQL endpoint (https://qlever.dev/api/wikidata).
Wikidata data is CC0 (public domain dedication). Results are cached on disk so re-runs are fast."""
import re, csv, hashlib, io, json, os, time, urllib.parse, urllib.request

CACHE = os.environ.get("GW_CACHE", "/workspace/app-review/gw-cache")
EP = "https://qlever.dev/api/wikidata"
UA = "KinGuessesWhoBuilder/2.0 (fan game data build; uses CC0 Wikidata)"
PFX = ("PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wd: <http://www.wikidata.org/entity/> "
       "PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> ")

def q(sparql):
    os.makedirs(CACHE, exist_ok=True)
    key = hashlib.sha1(sparql.encode()).hexdigest()
    path = os.path.join(CACHE, key + ".csv")
    if os.path.exists(path):
        text = open(path, encoding="utf-8").read()
    else:
        url = EP + "?" + urllib.parse.urlencode({"query": PFX + sparql})
        for attempt in range(4):
            try:
                req = urllib.request.Request(url, headers={"Accept": "text/csv", "User-Agent": UA})
                text = urllib.request.urlopen(req, timeout=180).read().decode("utf-8")
                break
            except Exception as e:  # noqa
                if attempt == 3: raise
                time.sleep(3 + attempt * 5)
        open(path, "w", encoding="utf-8").write(text)
    rows = list(csv.DictReader(io.StringIO(text)))
    for r in rows:
        for k, v in list(r.items()):
            if isinstance(v, str) and v.startswith("http://www.wikidata.org/entity/"):
                r[k] = v.rsplit("/", 1)[1]
    return rows

def chunks(xs, n):
    for i in range(0, len(xs), n):
        yield xs[i:i + n]

def labels(qids):
    out = {}
    for part in chunks(sorted(set(x for x in qids if re.fullmatch(r'Q\d+', str(x)))), 250):
        vals = " ".join("wd:" + x for x in part)
        for r in q(f'SELECT ?item ?l WHERE {{ VALUES ?item {{ {vals} }} ?item rdfs:label ?l . FILTER(LANG(?l) = "en") }}'):
            out[r["item"]] = r["l"]
    return out

def props(qids, plist):
    """{qid: {P: [value,...]}}; values are QIDs or literal strings."""
    qids = [x for x in dict.fromkeys(qids) if re.fullmatch(r"Q\d+", str(x))]
    out = {x: {} for x in qids}
    ps = " ".join("wdt:" + p for p in plist)
    for part in chunks(list(qids), 150):
        vals = " ".join("wd:" + x for x in part)
        for r in q(f"SELECT ?item ?p ?v WHERE {{ VALUES ?item {{ {vals} }} VALUES ?p {{ {ps} }} ?item ?p ?v . }}"):
            p = r["p"].rsplit("/", 1)[1]
            out.setdefault(r["item"], {}).setdefault(p, []).append(r["v"])
    return out

def top(where, limit):
    rows = q(f"SELECT ?item (MAX(?s) AS ?sl) WHERE {{ {where} ?item wikibase:sitelinks ?s . }} GROUP BY ?item ORDER BY DESC(?sl) LIMIT {limit}")
    return [(r["item"], int(float(r["sl"]))) for r in rows if r["item"].startswith("Q")]

def year(v):
    """Year from a Wikidata date literal like 1952-03-11T00:00:00Z or -0100-..."""
    if not v: return None
    s = v.strip('"')
    neg = s.startswith("-")
    s = s.lstrip("-+")
    try:
        y = int(s.split("-")[0])
    except ValueError:
        return None
    return -y if neg else y

def num(v):
    try: return float(str(v).split("^^")[0].strip('"'))
    except ValueError: return None

def lat(v):
    try:
        inside = v[v.index("(") + 1:v.index(")")].split()
        return float(inside[1])
    except Exception:
        return None
