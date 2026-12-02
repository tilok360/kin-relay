"""Builds the Wikidata-derived category packs (people, fictional, places) for Milo the Mind Reader.
Run: python3 tools/build_wikidata.py   (writes tools/out/<cat>.json; then tools/pack.py makes screen/packs/*.js)
Source: Wikidata via the free QLever SPARQL endpoint. Wikidata is CC0."""
import json, math, os, re, sys
sys.path.insert(0, os.path.dirname(__file__))
import wd

OUT = os.path.join(os.path.dirname(__file__), "out")
os.makedirs(OUT, exist_ok=True)
N_PEOPLE = int(os.environ.get("GW_N_PEOPLE", 960))
N_FICTION = int(os.environ.get("GW_N_FICTION", 600))

def lab(L, xs): return [L.get(x, "") for x in xs]
def anyre(strings, pat): return any(re.search(pat, s or "", re.I) for s in strings)

CONT = {"Q46": "eu", "Q48": "as", "Q15": "af", "Q49": "na", "Q18": "sa", "Q55643": "oc", "Q538": "oc", "Q3960": "oc", "Q51": "an"}
CONT_Q = {"eu": "Europe", "as": "Asia", "af": "Africa", "na": "North America (incl. Central America & Caribbean)", "sa": "South America", "oc": "Australia or Oceania"}

def country_continents(cids):
    P = wd.props(list(set(cids)), ["P30"])
    L = wd.labels(cids)
    out = {}
    for c in cids:
        cs = {CONT.get(x) for x in P.get(c, {}).get("P30", [])} - {None}
        name = L.get(c, "")
        if not cs:  # historical states without a continent statement
            if re.search(r"Rome|Roman|Greece|Athens|Sparta|Prussia|Bavaria|Holy Roman|Austria|Hungary|Kingdom of (England|Scotland|France|Italy|Spain|Portugal|Sardinia|Naples|Poland)|Venice|Florence|Florentine|Dutch|Habsburg|Soviet|Russian Empire|Saxony|Württemberg|Ottoman|Byzantine|Macedon|Yugoslavia|Czechoslovakia|Weimar|Nazi|German|Ireland|Britain", name): cs = {"eu"}
            elif re.search(r"China|Qing|Ming|Han dynasty|Tang|Song dynasty|Japan|Edo|Korea|India|Mughal|Persia|Iran|Mongol|Babylon|Assyria|Israel|Judea|Ottoman", name): cs = {"as"}
            elif re.search(r"Egypt|Carthage|Ethiopia|Mali", name): cs = {"af"}
            elif re.search(r"United States|Confederate|Thirteen Colonies|Mexico|Aztec", name): cs = {"na"}
        out[c] = cs
    return out, L

def wanted_country(name):
    keys = {"us": r"United States", "uk": r"United Kingdom|Great Britain|Kingdom of England|Kingdom of Scotland|England|Scotland|Wales",
            "fr": r"France|French", "de": r"German|Prussia|Bavaria|Holy Roman|Saxony|Weimar|Nazi", "it": r"Italy|Ital|Rome|Roman|Venice|Florence|Florentine|Papal|Naples|Sardinia|Tuscany",
            "ru": r"Russia|Soviet", "cn": r"China|Qing|Ming|Chinese|Taiwan|Hong Kong", "jp": r"Japan|Edo", "in": r"India|Mughal|British Raj",
            "es": r"Spain|Spanish|Castile|Aragon", "ca": r"Canada", "br": r"Brazil", "gr": r"Greece|Greek|Athens|Sparta|Macedon", "kr": r"Korea"}
    return {k for k, p in keys.items() if re.search(p, name or "")}

# ---------------------------------------------------------------- people
PEOPLE_TRAITS = [
 ("p.alive", "Is this person alive today?"),
 ("p.bc", "Was this person born before the year 1 AD (in ancient times)?"),
 ("p.b1500", "Was this person born before 1500?"),
 ("p.b1800", "Was this person born before 1800?"),
 ("p.b1900", "Was this person born before 1900?"),
 ("p.a1950", "Was this person born after 1950?"),
 ("p.a1970", "Was this person born after 1970?"),
 ("p.a1990", "Was this person born after 1990?"),
 ("p.young", "Did this person die young (before 50)?"),
 ("p.actor", "Is this person an actor or actress?"),
 ("p.music", "Is this person a singer, rapper or pop/rock musician?"),
 ("p.classical", "Is this person a composer of classical music?"),
 ("p.sport", "Is this person known for a sport?"),
 ("p.politics", "Is this person known for politics?"),
 ("p.leader", "Has this person led a country (president, prime minister, chancellor)?"),
 ("p.royal", "Is this person royalty (a king, queen, emperor, prince or princess)?"),
 ("p.military", "Is this person known as a military leader or soldier?"),
 ("p.science", "Is this person a scientist or mathematician?"),
 ("p.inventor", "Is this person an inventor or engineer?"),
 ("p.writer", "Is this person mainly known as a writer?"),
 ("p.poet", "Is this person a poet?"),
 ("p.philo", "Is this person a philosopher?"),
 ("p.religion", "Is this person a religious figure or leader?"),
 ("p.artist", "Is this person a painter or sculptor?"),
 ("p.director", "Is this person a film director or producer?"),
 ("p.business", "Is this person known for business or as an entrepreneur?"),
 ("p.tv", "Is this person a TV host or presenter?"),
 ("p.comedy", "Is this person a comedian?"),
 ("p.model", "Has this person worked as a fashion model?"),
 ("p.online", "Is this person famous online (YouTube, streaming, social media)?"),
 ("p.explorer", "Is this person an explorer or astronaut?"),
 ("p.activist", "Is this person known as an activist or revolutionary?"),
 ("p.crime", "Is this person known for crimes?"),
 ("p.soccer", "Does this person play (or did they play) soccer / association football?"),
 ("p.basket", "Is this person a basketball player?"),
 ("p.amfoot", "Is this person an American football player?"),
 ("p.tennis", "Is this person a tennis player?"),
 ("p.baseball", "Is this person a baseball player?"),
 ("p.fight", "Is this person a boxer, wrestler or martial artist?"),
 ("p.racing", "Is this person a racing driver?"),
 ("p.athletics", "Is this person a runner or track-and-field athlete?"),
 ("p.icehockey", "Is this person an ice hockey player?"),
 ("p.cricket", "Is this person a cricketer?"),
 ("p.golf", "Is this person a golfer?"),
 ("p.swim", "Is this person a swimmer?"),
 ("p.eu", "Is this person from Europe?"),
 ("p.na", "Is this person from North America?"),
 ("p.sa", "Is this person from South America?"),
 ("p.as", "Is this person from Asia?"),
 ("p.af", "Is this person from Africa?"),
 ("p.oc", "Is this person from Australia or Oceania?"),
 ("p.us", "Is this person American?"),
 ("p.uk", "Is this person British?"),
 ("p.fr", "Is this person French?"),
 ("p.de", "Is this person German?"),
 ("p.it", "Is this person Italian (or ancient Roman)?"),
 ("p.ru", "Is this person Russian or Soviet?"),
 ("p.cn", "Is this person Chinese?"),
 ("p.jp", "Is this person Japanese?"),
 ("p.in", "Is this person Indian?"),
 ("p.es", "Is this person Spanish?"),
 ("p.ca", "Is this person Canadian?"),
 ("p.br", "Is this person Brazilian?"),
 ("p.gr", "Is this person Greek (including ancient Greek)?"),
 ("p.kr", "Is this person Korean?"),
 ("p.nobel", "Has this person won a Nobel Prize?"),
 ("p.oscar", "Has this person won an Academy Award (Oscar)?"),
 ("p.grammy", "Has this person won a Grammy?"),
 ("p.olympic", "Has this person won an Olympic medal?"),
 ("p.emmy", "Has this person won an Emmy?"),
 ("p.kids", "Does this person have children?"),
 ("p.married", "Has this person been married?"),
]
OCC = {
 "p.actor": r"\bact(or|ress)\b", "p.music": r"singer|rapper|musician|guitarist|drummer|bassist|songwriter|recording artist|disc jockey|DJ\b",
 "p.classical": r"composer|pianist|conductor|violinist|organist", "p.politics": r"politician|statesperson|diplomat|president|governor|senator|minister",
 "p.military": r"military|soldier|general|admiral|officer|commander|warlord", "p.science": r"physicist|chemist|mathematician|biologist|astronomer|scientist|naturalist|geologist|botanist|zoologist|physiologist|psychologist|neurologist|geneticist|economist",
 "p.inventor": r"inventor|engineer", "p.writer": r"writer|novelist|author|playwright|essayist|journalist", "p.poet": r"\bpoet", "p.philo": r"philosopher",
 "p.religion": r"priest|pope|theologian|preacher|prophet|bishop|rabbi|imam|monk|nun|cleric|religious|missionary|saint",
 "p.artist": r"painter|sculptor", "p.director": r"film director|film producer|director\b|filmmaker", "p.business": r"businessperson|entrepreneur|business executive|investor|chief executive|industrialist",
 "p.tv": r"television presenter|talk show host|presenter|television host", "p.comedy": r"comedian", "p.model": r"\bmodel\b", "p.online": r"youtuber|streamer|influencer|vlogger|internet personality|podcaster",
 "p.explorer": r"explorer|astronaut|cosmonaut|navigator|aviator", "p.activist": r"activist|revolutionary|human rights", "p.crime": r"criminal|murderer|serial killer|gangster|terrorist|outlaw|drug lord|fraudster|bank robber",
 "p.royal": r"monarch|\bking\b|\bqueen\b|emperor|empress|pharaoh|sovereign|\bprince|aristocrat|royal|sultan|tsar",
}
SPORT = {"p.soccer": r"association football", "p.basket": r"basketball", "p.amfoot": r"american football", "p.tennis": r"^tennis", "p.baseball": r"^baseball",
         "p.fight": r"boxing|wrestling|martial|mixed martial|judo|karate", "p.racing": r"formula one|motor|auto racing|racing|motorsport|rally", "p.athletics": r"athletics|sprint|marathon|running",
         "p.icehockey": r"ice hockey", "p.cricket": r"cricket", "p.golf": r"^golf", "p.swim": r"swimming"}
# Wikidata occupations/awards whose holders are kept out of the people pack (App Library content rule).
SKIP_OCC = {"Q488111", "Q66382950", "Q17456089", "Q17456111", "Q135004949", "Q728711", "Q1141526", "Q107199096", "Q6742936", "Q137630491", "Q1027930"}
# Mainstream stars with a stray or minor Wikidata claim of that kind; nothing about it is asked.
KEEP_MAINSTREAM = {"Marilyn Monroe", "Madonna", "Kim Kardashian", "Bryan Adams", "Hilary Duff", "Sydney Sweeney"}
SKIP_AWARD = r"AVN Award|XBIZ|XRCO|Hot d'Or|Venus Award|Pornhub Award|Urban X"
AWARD = {"p.nobel": r"Nobel", "p.oscar": r"Academy Award for", "p.grammy": r"Grammy", "p.olympic": r"Olympic", "p.emmy": r"Emmy"}

BASE_SET = set(); MAIN_ALL = set()
SKIPPED = []
def build_people():
    sel = {}
    def add(rows, cap):
        n = 0
        for q, sl in rows:
            if q not in sel and n < cap:
                sel[q] = sl; n += 1
    base = "?item wdt:P31 wd:Q5 . "
    basetop = wd.top(base, 1100); add(basetop, int(N_PEOPLE * 0.60))
    global BASE_SET; BASE_SET = {x for x, _ in basetop}; 
    groups = [
        ("VALUES ?o { wd:Q33999 wd:Q10800557 wd:Q10798782 } ?item wdt:P106 ?o . ?item wdt:P569 ?b . FILTER(YEAR(?b) > 1925) ", 0.12),
        ("VALUES ?o { wd:Q177220 wd:Q639669 wd:Q2252262 wd:Q488205 } ?item wdt:P106 ?o . ?item wdt:P569 ?b . FILTER(YEAR(?b) > 1935) ", 0.12),
        ("?item wdt:P641 ?sp . ?item wdt:P31 wd:Q5 . ?item wdt:P569 ?b . FILTER(YEAR(?b) > 1940) ", 0.14),
        ("VALUES ?o { wd:Q17125263 wd:Q947873 wd:Q245068 wd:Q43845 wd:Q131524 wd:Q4610556 } ?item wdt:P106 ?o . ?item wdt:P569 ?b . FILTER(YEAR(?b) > 1940) ", 0.08),
        ("?item wdt:P106 wd:Q82955 . ?item wdt:P569 ?b . FILTER(YEAR(?b) > 1930) ", 0.06),
    ]
    for gi, (where, frac) in enumerate(groups):
        rows = wd.top(base + where, 600)
        MAIN_ALL.update(x for x, _ in rows)
        add(rows, int(N_PEOPLE * frac))
    ids = list(sel)
    P = wd.props(ids, ["P21", "P27", "P106", "P569", "P570", "P166", "P39", "P641", "P26", "P40", "P97"])
    vals = set()
    for d in P.values():
        for p in ("P106", "P166", "P39", "P641", "P97"): vals.update(d.get(p, []))
    L = wd.labels(ids + list(vals))
    ctry = sorted({c for d in P.values() for c in d.get("P27", [])})
    CC, CL = country_continents(ctry)
    ents = []
    for q in ids:
        d = P.get(q, {}); name = L.get(q)
        if not name: continue
        v = {}
        g = d.get("P21", [])
        v["sh.female"] = "Y" if "Q6581072" in g or "Q1052281" in g else ("N" if g else "?")
        v["sh.human"] = "Y"
        b = min([y for y in map(wd.year, d.get("P569", [])) if y is not None] or [None]) if d.get("P569") else None
        dd = d.get("P570", [])
        de = max([y for y in map(wd.year, dd) if y is not None] or [None]) if dd else None
        alive = not dd and (b is None or b > 1915)
        v["p.alive"] = "Y" if alive else "N"
        def yr(pred): return "?" if b is None else ("Y" if pred(b) else "N")
        v["p.bc"] = yr(lambda y: y < 1); v["p.b1500"] = yr(lambda y: y < 1500); v["p.b1800"] = yr(lambda y: y < 1800); v["p.b1900"] = yr(lambda y: y < 1900)
        v["p.a1950"] = yr(lambda y: y > 1950); v["p.a1970"] = yr(lambda y: y > 1970); v["p.a1990"] = yr(lambda y: y > 1990)
        v["p.young"] = "N" if alive else ("?" if (b is None or de is None) else ("Y" if de - b < 50 else "N"))
        occ = lab(L, d.get("P106", [])) + lab(L, d.get("P97", []))
        for t, pat in OCC.items(): v[t] = "Y" if anyre(occ, pat) else "N"
        pos = lab(L, d.get("P39", []))
        if anyre(pos, r"monarch|King of|Queen of|Emperor|Empress|Pharaoh|Tsar|Sultan|Prince of Wales"): v["p.royal"] = "Y"
        v["p.leader"] = "Y" if anyre(pos, r"President of (the )?(United States|France|Russia|Brazil|Argentina|Mexico|Turkey|Egypt|Indonesia|South Africa|Ukraine|China|the People|Germany|Italy|Finland|Venezuela|Chile|Colombia|Peru|Philippines|South Korea|Iran|Israel|Syria|Cuba)|Prime Minister|Chancellor of (Germany|Austria)|President of the Republic|Premier of|General Secretary|Chairman of the Communist|Supreme Leader|Head of State|Taoiseach|Führer|Leader of the Soviet|President of the Soviet") else "N"
        if v["p.leader"] == "Y" or v["p.royal"] == "Y" or anyre(pos, r"member of|Senator|minister|Secretary|Governor|Mayor"): v["p.politics"] = "Y"
        sp = lab(L, d.get("P641", []))
        v["p.sport"] = "Y" if sp or anyre(occ, r"player|athlete|boxer|wrestler|swimmer|cyclist|racing driver|sprinter|skier|gymnast|tennis|golfer|footballer|cricketer|skater") else "N"
        for t, pat in SPORT.items(): v[t] = "Y" if anyre(sp, pat) or anyre(occ, pat.replace("^", "")) else "N"
        aw = lab(L, d.get("P166", []))
        if set(d.get("P106", [])) & SKIP_OCC or anyre(aw, SKIP_AWARD) or anyre(occ, r"pornographic|erotic|glamour model|nude model|stripper|camgirl|webcam"):
            if name not in KEEP_MAINSTREAM or anyre(aw, SKIP_AWARD): SKIPPED.append(name); continue
        for t, pat in AWARD.items(): v[t] = "Y" if anyre(aw, pat) else "N"
        conts = set(); keys = set()
        for c in d.get("P27", []):
            conts |= CC.get(c, set()); keys |= wanted_country(CL.get(c, ""))
        for c in ("eu", "na", "sa", "as", "af", "oc"): v["p." + c] = ("Y" if c in conts else "N") if (conts or keys) else "?"
        for k in ("us", "uk", "fr", "de", "it", "ru", "cn", "jp", "in", "es", "ca", "br", "gr", "kr"): v["p." + k] = ("Y" if k in keys else "N") if (conts or keys) else "?"
        v["p.kids"] = "Y" if d.get("P40") else "n"
        v["p.married"] = "Y" if d.get("P26") else "n"
        ents.append({"n": name, "k": q, "w": sel[q], "v": v})
    return {"id": "people", "traits": PEOPLE_TRAITS, "ents": ents}

# ---------------------------------------------------------------- fictional
FIC_TRAITS = [
 ("f.human", "Is this character a human being?"),
 ("f.animal", "Is this character an animal (or animal-like)?"),
 ("f.nonhuman", "Is this character a monster, alien, robot or magical creature?"),
 ("f.robot", "Is this character a robot, android or cyborg?"),
 ("f.alien", "Is this character an alien?"),
 ("f.magic", "Does this character use magic or wizardry?"),
 ("f.powers", "Does this character have superpowers?"),
 ("f.hero", "Is this character a superhero?"),
 ("f.villain", "Is this character a villain?"),
 ("f.child", "Is this character a child or teenager?"),
 ("f.royal", "Is this character royalty or nobility?"),
 ("f.detective", "Is this character a detective?"),
 ("f.myth", "Does this character come from myth, legend or folklore?"),
 ("f.book", "Does this character come from a book or novel?"),
 ("f.film", "Has this character appeared in films?"),
 ("f.tv", "Is this character from a TV series?"),
 ("f.cartoon", "Is this character from a cartoon or animated work?"),
 ("f.comic", "Is this character from comics?"),
 ("f.game", "Is this character from a video game?"),
 ("f.anime", "Is this character from anime or manga?"),
 ("f.japan", "Was this character created in Japan?"),
 ("f.uk", "Was this character created in Britain?"),
 ("f.usa", "Was this character created in the United States?"),
 ("f.fantasy", "Is this character from a fantasy world?"),
 ("f.scifi", "Is this character from science fiction or space adventures?"),
 ("f.superuniv", "Is this character from a big superhero comic universe?"),
 ("f.space", "Is this character from a big space-saga film series?"),
 ("f.wizard", "Is this character from a story about a school for wizards?"),
 ("f.ring", "Is this character from a world of hobbits, elves and a dark lord?"),
 ("f.family", "Is this character from an animated family sitcom?"),
 ("f.old", "Was this character created before 1950?"),
 ("f.new", "Was this character created after 1990?"),
 ("f.team", "Is this character part of a team or group?"),
 ("f.grownup", "Is this character from an animated comedy show for grown-ups (like a prime-time sitcom)?"),
]
# Characters kept out of the fictional pack (App Library content rule): from romance/erotica works.
SKIP_CHARS = {"Emmanuelle", "Fanny Hill", "Lady Chatterley", "Constance Chatterley", "Christian Grey", "Anastasia Steele", "Barbarella", "Vampirella"}
SKIP_GENRE = r"erotic|pornograph|hentai|sexploitation|softcore"
def build_fiction():
    t = wd.top("?item wdt:P31/wdt:P279* wd:Q95074 . MINUS { ?item wdt:P31 wd:Q5 }", int(N_FICTION * 1.4))
    have = {x for x, _ in t}
    ids = [x for x, _ in t]; W = dict(t)
    P = wd.props(ids, ["P31", "P21", "P1441", "P1080", "P106", "P2563", "P463", "P97", "P495", "P571", "P4584"])
    works = sorted({w for d in P.values() for w in d.get("P1441", [])})
    WP = wd.props(works, ["P31", "P495", "P136", "P577", "P580"])
    vals = set()
    for d in list(P.values()) + list(WP.values()):
        for p in ("P31", "P1080", "P106", "P2563", "P463", "P97", "P495", "P136"): vals.update(d.get(p, []))
    L = wd.labels(ids + works + list(vals))
    ents = []
    for q in ids:
        if len(ents) >= N_FICTION: continue
        d = P.get(q, {}); name = L.get(q)
        if not name or re.fullmatch(r"Q\d+", name): continue
        kinds = lab(L, d.get("P31", []))
        wl = [L.get(w, "") for w in d.get("P1441", [])]
        wk = []; wc = []; wg = []; wy = []
        for w in d.get("P1441", []):
            x = WP.get(w, {})
            wk += lab(L, x.get("P31", [])); wc += lab(L, x.get("P495", [])); wg += lab(L, x.get("P136", []))
            wy += [y for y in map(wd.year, x.get("P577", []) + x.get("P580", [])) if y]
        uni = lab(L, d.get("P1080", []))
        many = len(d.get("P1441", [])) > 3
        allk = kinds + ([] if many else wk)
        wsoft = lambda pat: "Y" if anyre(kinds, pat) else ("y" if anyre(wk, pat) and many else ("Y" if anyre(wk, pat) else "n"))
        if many: wc = []; wg = []
        v = {}
        g = d.get("P21", [])
        v["sh.female"] = "Y" if any(x in g for x in ("Q6581072", "Q1052281", "Q43445")) else ("N" if g else "n")
        human = anyre(kinds, r"human|wizard|witch|Hobbit|elf|man\b|student|child|detective|pureblood|half-blood|mutant|metahuman|Jedi|Sith") and not anyre(kinds, r"anthropomorphic|animal|robot|android|extraterrestrial|alien|monster|cat\b|dog\b|duck|mouse|rabbit|bear")
        animal = anyre(kinds + [name], r"anthropomorphic|animal|\bcat\b|\bdog\b|duck|mouse|rabbit|bear|pig|fox|lion|wolf|horse|bird|frog|hedgehog|Pokémon|dinosaur|kitty|lizard|monkey|ape\b|kong|turtle|fish|bee\b|bunny|penguin|owl|dragon")
        robot = anyre(kinds, r"robot|android|cyborg|artificial|droid")
        alien = anyre(kinds + uni, r"extraterrestrial|alien|Kryptonian|Time Lord|Saiyan|Vulcan|Klingon")
        v["f.human"] = "Y" if human and not (animal or robot or alien) else ("N" if (animal or robot or alien) else "?")
        v["sh.human"] = v["f.human"]
        v["f.animal"] = "Y" if animal else "N"
        v["f.robot"] = "Y" if robot else "N"
        v["f.alien"] = "Y" if alien else "N"
        v["f.nonhuman"] = "Y" if (robot or alien or anyre(kinds, r"monster|demon|vampire|ghost|creature|yōkai|dragon|giant|troll|orc|cryptid|undead|zombie|werewolf|kaiju|mythical")) else ("n" if not animal else "?")
        v["f.magic"] = "Y" if anyre(kinds + lab(L, d.get("P106", [])), r"wizard|witch|sorcer|mage|magician|animagus|Valar|Maia|Istari|warlock") else "n"
        v["f.powers"] = "Y" if d.get("P2563") or anyre(kinds, r"mutant|metahuman|mutate|superhero|super hero|Kryptonian|vigilante") else "n"
        v["f.hero"] = "Y" if anyre(kinds, r"superhero|super hero|vigilante") else ("y" if anyre(kinds, r"mutant|metahuman") else "N")
        v["f.villain"] = "Y" if anyre(kinds + lab(L, d.get("P106", [])), r"villain|antagonist|Sith|Dark Lord|criminal|demon") else "?"
        v["f.child"] = "Y" if anyre(kinds, r"child|student|teen|boy\b|girl\b") else "n"
        v["f.royal"] = "Y" if d.get("P97") or anyre(kinds + [name], r"princess|prince\b|king\b|queen\b|royal|monarch|emperor") else "n"
        v["f.detective"] = "Y" if anyre(kinds + lab(L, d.get("P106", [])), r"detective|investigator") else "N"
        v["f.myth"] = "Y" if anyre(kinds, r"myth|legend|folklore|cryptid|fairy tale|Christmas gift|personification|Greek character") else "N"
        v["f.book"] = wsoft(r"literary|novel|book|short story|poem|fairy tale|play\b")
        v["f.film"] = wsoft(r"film")
        v["f.tv"] = wsoft(r"television")
        v["f.cartoon"] = wsoft(r"animat|cartoon|Looney|Disney|CGI")
        v["f.comic"] = wsoft(r"comic|manga|superhero")
        v["f.game"] = "Y" if anyre(kinds + uni, r"video game|game character|Pokémon|Mario|Sonic|Zelda") else ("y" if anyre(wk, r"video game") and not many else "N")
        v["f.anime"] = "Y" if anyre(allk + uni, r"anime|manga|Naruto|Dragon Ball|One Piece|Sailor") else "N"
        jp = anyre(wc + allk + uni, r"Japan|anime|manga|Pokémon|Mario|Naruto|Dragon Ball|One Piece|Zelda|Sonic")
        uk = anyre(wc + uni, r"United Kingdom|England|Scotland|Britain|Harry Potter|Tolkien|Whoniverse|Sherlock|Narnia|Agatha")
        us = anyre(wc + uni, r"United States|Earth-616|DC Universe|Star Wars|Simpsons|Star Trek|Looney|Mickey|Donald|Family Guy|SpongeBob|South Park|Scooby|Pirates of the Caribbean")
        known = bool(wc or uni)
        v["f.japan"] = "Y" if jp else ("N" if known else "?")
        v["f.uk"] = "Y" if uk else ("N" if known else "?")
        v["f.usa"] = "Y" if us else ("N" if known else "?")
        v["f.fantasy"] = "Y" if anyre(wg + uni + kinds, r"fantasy|Harry Potter|Tolkien|Narnia|Ice and Fire|wizard|elf|Hobbit|fairy") else "n"
        v["f.scifi"] = "Y" if anyre(wg + uni + kinds, r"science fiction|Star Wars|Star Trek|Whoniverse|space|extraterrestrial|robot|cyborg") else "n"
        v["f.superuniv"] = "Y" if anyre(uni + kinds, r"Earth-616|DC Universe|Marvel|superhero|mutant|metahuman") else "N"
        v["f.space"] = "Y" if anyre(uni + kinds, r"Star Wars") else "N"
        v["f.wizard"] = "Y" if anyre(uni + kinds, r"Harry Potter|Gryffindor|Slytherin|Ravenclaw|Hufflepuff|pureblood|half-blood|animagus") else "N"
        v["f.ring"] = "Y" if anyre(uni + kinds, r"Tolkien|Middle-earth|Hobbit|Valar") else "N"
        v["f.family"] = "Y" if anyre(uni, r"Simpsons|Family Guy|South Park|Bob's Burgers|King of the Hill|American Dad") else "N"
        if v["f.hero"] == "N" and v["f.superuniv"] == "Y" and v["f.powers"] == "Y" and v["f.villain"] != "Y": v["f.hero"] = "y"
        y = min(wy) if wy else None
        incep = [x for x in map(wd.year, d.get("P571", [])) if x]
        if incep: y = min(incep + ([y] if y else []))
        v["f.old"] = "?" if y is None else ("Y" if y < 1950 else "N")
        v["f.new"] = "?" if y is None else ("Y" if y > 1990 else "N")
        if v["f.myth"] == "Y": v["f.old"] = "Y"; v["f.new"] = "N"
        v["f.team"] = "Y" if d.get("P463") else "n"
        allg = []
        for w in d.get("P1441", []): allg += lab(L, WP.get(w, {}).get("P136", []))
        if name in SKIP_CHARS or anyre(allg + kinds, SKIP_GENRE): continue
        v["f.grownup"] = "Y" if anyre(allg + wk + uni, r"adult animat|Simpsons|Family Guy|South Park|Futurama|Rick and Morty|BoJack|American Dad|King of the Hill|Archer|Bob's Burgers|Beavis") else "N"
        ents.append({"n": name, "k": q, "w": W[q], "v": v})
    return {"id": "fictional", "traits": FIC_TRAITS, "ents": ents}

# ---------------------------------------------------------------- places
PL_TRAITS = [
 ("pl.country", "Is it a country?"), ("pl.city", "Is it a city?"), ("pl.built", "Is it a building, monument or other structure people built?"),
 ("pl.nature", "Is it a natural place (mountain, river, lake, island, desert...)?"), ("pl.water", "Is it a body of water (river, lake, sea, waterfall)?"),
 ("pl.mountain", "Is it a mountain or volcano?"), ("pl.island", "Is it an island (or an island country)?"),
 ("pl.religious", "Is it a church, temple, mosque or other religious building?"), ("pl.castle", "Is it a castle or palace?"), ("pl.tower", "Is it a tower or skyscraper?"),
 ("pl.bridge", "Is it a bridge?"), ("pl.museum", "Is it a museum?"), ("pl.ancient", "Is it more than 1,000 years old (as a built place or founded city)?"),
 ("pl.unesco", "Is it a UNESCO World Heritage Site?"),
 ("pl.eu", "Is it in Europe?"), ("pl.as", "Is it in Asia?"), ("pl.af", "Is it in Africa?"), ("pl.na", "Is it in North America (incl. Central America & Caribbean)?"),
 ("pl.sa", "Is it in South America?"), ("pl.oc", "Is it in Australia or Oceania?"), ("pl.south", "Is it in the southern hemisphere?"), ("pl.tropics", "Is it in the tropics?"),
 ("pl.capital", "Is it a capital city?"), ("pl.bigpop", "Do more than 50 million people live there?"), ("pl.mpop", "Do more than 5 million people live there?"),
 ("pl.huge", "Is it very large in area (over 1 million km²)?"), ("pl.landlocked", "Is it landlocked (no coastline)?"), ("pl.coast", "Is it on the sea or ocean coast?"),
 ("pl.river", "Is it on a river?"), ("pl.monarchy", "Does it have a king, queen or emperor?"), ("pl.eurozone", "Does it use the euro?"), ("pl.eunion", "Is it in the European Union?"),
 ("pl.english", "Is English an official language there?"), ("pl.spanish", "Is Spanish an official language there?"), ("pl.french", "Is French an official language there?"),
 ("pl.arabic", "Is Arabic an official language there?"), ("pl.left", "Do they drive on the left there?"), ("pl.high", "Is it high up (over 1,500 m above sea level)?"),
 ("pl.us", "Is it in the United States?"), ("pl.cn", "Is it in China?"), ("pl.uk", "Is it in the United Kingdom?"), ("pl.fr", "Is it in France?"), ("pl.it", "Is it in Italy?"),
 ("pl.in", "Is it in India?"), ("pl.jp", "Is it in Japan?"), ("pl.de", "Is it in Germany?"), ("pl.ru", "Is it in Russia?"), ("pl.es", "Is it in Spain?"),
]
LM_CLASSES = {"Q570116": "built", "Q4989906": "built", "Q12518": "tower", "Q11303": "tower", "Q12280": "bridge", "Q23413": "castle", "Q16560": "castle", "Q2977": "religious",
 "Q16970": "religious", "Q44539": "religious", "Q32815": "religious", "Q33506": "museum", "Q483110": "built", "Q179700": "built", "Q839954": "built", "Q12516": "built",
 "Q8502": "mountain", "Q8072": "mountain", "Q4022": "water", "Q23397": "water", "Q34038": "water", "Q8514": "nature", "Q23442": "island", "Q165": "water",
 "Q150784": "nature", "Q46169": "nature", "Q9430": "water", "Q1437299": "water", "Q12323": "built", "Q24354": "built", "Q194195": "built", "Q35509": "nature", "Q190429": "nature"}
def build_places():
    countries = wd.top("?item wdt:P31 wd:Q3624078 . MINUS { ?item wdt:P576 ?end } ", 210)
    cities = wd.top("?item wdt:P31/wdt:P279* wd:Q515 . MINUS { ?item wdt:P31 wd:Q3624078 } MINUS { ?item wdt:P576 ?end } ", 260)
    vals = " ".join("wd:" + c for c in LM_CLASSES)
    lms = wd.top(f"VALUES ?c {{ {vals} }} ?item wdt:P31 ?c . MINUS {{ ?item wdt:P31 wd:Q3624078 }} MINUS {{ ?item wdt:P31 wd:Q515 }} ", 260)
    kind = {}
    for q, _ in countries: kind[q] = "country"
    for q, _ in cities[:200]: kind.setdefault(q, "city")
    n = 0
    for q, _ in lms:
        if q not in kind and n < 170: kind[q] = "lm"; n += 1
    W = dict(countries + cities + lms)
    ids = list(kind)
    P = wd.props(ids, ["P31", "P17", "P30", "P625", "P1082", "P2046", "P2044", "P571", "P1435", "P37", "P38", "P122", "P463", "P1622", "P206", "P1376", "P36"])
    cs = sorted({c for d in P.values() for c in d.get("P17", [])} | {q for q in ids if kind[q] == "country"})
    CC, CL = country_continents(cs)
    CP = wd.props(cs, ["P37", "P1622", "P38", "P463", "P122"])
    vals2 = set()
    for d in list(P.values()) + list(CP.values()):
        for p in ("P31", "P37", "P122", "P206", "P1376", "P1622"): vals2.update(d.get(p, []))
    L = wd.labels(ids + list(vals2) + cs)
    capitals = set()
    for q in ids:
        if kind[q] == "country": capitals.update(P[q].get("P36", []))
    ents = []
    for q in ids:
        d = P.get(q, {}); name = L.get(q)
        if not name or re.fullmatch(r"Q\d+", name): continue
        k = kind[q]; kinds = lab(L, d.get("P31", []))
        lmk = {LM_CLASSES[c] for c in d.get("P31", []) if c in LM_CLASSES}
        v = {}
        v["pl.country"] = "Y" if k == "country" else "N"; v["pl.city"] = "Y" if k == "city" else "N"
        natural = bool(lmk & {"mountain", "water", "nature", "island"}) and k == "lm"
        v["pl.built"] = "Y" if k == "lm" and not natural else "N"
        v["pl.nature"] = "Y" if natural else "N"
        v["pl.water"] = "Y" if k == "lm" and "water" in lmk else "N"
        v["pl.mountain"] = "Y" if k == "lm" and "mountain" in lmk else "N"
        v["pl.island"] = "Y" if ("island" in lmk and k == "lm") or (k == "country" and anyre(kinds, r"island")) else "N"
        for kk in ("religious", "castle", "tower", "bridge", "museum"): v["pl." + kk] = "Y" if k == "lm" and kk in lmk else "N"
        inc = [y for y in map(wd.year, d.get("P571", [])) if y is not None]
        v["pl.ancient"] = "Y" if natural or (inc and min(inc) < 1026) else ("N" if inc else ("n" if k != "country" else "N"))
        v["pl.unesco"] = "Y" if "Q9259" in d.get("P1435", []) else "n"
        home = [q] if k == "country" else d.get("P17", [])
        conts = set(CC.get(q, set())) if k == "country" else set()
        for c in home: conts |= CC.get(c, set())
        conts |= {CONT[c] for c in d.get("P30", []) if c in CONT}
        for c in ("eu", "as", "af", "na", "sa", "oc"): v["pl." + c] = ("Y" if c in conts else "N") if conts else "?"
        la = [x for x in map(wd.lat, d.get("P625", [])) if x is not None]
        v["pl.south"] = "?" if not la else ("Y" if la[0] < 0 else "N")
        v["pl.tropics"] = "?" if not la else ("Y" if abs(la[0]) < 23.44 else "N")
        v["pl.capital"] = "Y" if (q in capitals) else "N"
        pop = max([x for x in map(wd.num, d.get("P1082", [])) if x] or [0])
        v["pl.bigpop"] = ("Y" if pop > 5e7 else "N") if (pop or k == "lm") else "?"
        v["pl.mpop"] = ("Y" if pop > 5e6 else "N") if (pop or k == "lm") else "?"
        area = max([x for x in map(wd.num, d.get("P2046", [])) if x] or [0])
        v["pl.huge"] = "Y" if area > 1e6 else ("N" if (area or k != "country") else "?")
        v["pl.landlocked"] = "Y" if (k == "country" and anyre(kinds, r"landlocked")) else ("n" if k != "country" else "N")
        wat = lab(L, d.get("P206", []))
        v["pl.coast"] = "Y" if anyre(wat, r"Sea|Ocean|Bay|Gulf|Strait|Channel|Atlantic|Pacific|Mediterranean|Harbour|Harbor") else ("N" if v["pl.landlocked"] == "Y" else "?")
        if k == "country" and v["pl.landlocked"] == "N": v["pl.coast"] = "Y"
        v["pl.river"] = "Y" if anyre(wat, r"River|\bRiver\b|Rhine|Danube|Seine|Thames|Nile|Tiber|Volga|Neva|Spree|Vltava|Ganges|Yangtze|Hudson|Mississippi") else ("?" if k == "city" else "n")
        src = d if k == "country" else {}
        cp = {}
        for c in home: cp = CP.get(c, {}); break
        langs = lab(L, (src or cp).get("P37", [])) if (k == "country" or k == "city") else []
        gov = lab(L, (src or cp).get("P122", []))
        cur = (src or cp).get("P38", []); mem = (src or cp).get("P463", [])
        if k == "lm":
            v["pl.monarchy"] = "N"; v["pl.eurozone"] = "n"; v["pl.eunion"] = "n"
            for lg in ("english", "spanish", "french", "arabic"): v["pl." + lg] = "?"
            v["pl.left"] = "?"
        else:
            v["pl.monarchy"] = "Y" if anyre(gov, r"monarchy|emirate|sultanate") else ("N" if gov else "?")
            v["pl.eurozone"] = "Y" if "Q4916" in cur else "N"
            v["pl.eunion"] = "Y" if "Q458" in mem else "N"
            for lg, pat in (("english", r"^English"), ("spanish", r"^Spanish"), ("french", r"^French"), ("arabic", r"Arabic")): v["pl." + lg] = ("Y" if anyre(langs, pat) else "N") if langs else "?"
            ds = lab(L, (src or cp).get("P1622", []))
            v["pl.left"] = ("Y" if anyre(ds, r"left") else "N") if ds else "?"
        el = max([x for x in map(wd.num, d.get("P2044", [])) if x] or [0])
        v["pl.high"] = "Y" if el > 1500 else ("N" if el or k != "lm" else "?")
        if v["pl.mountain"] == "Y": v["pl.high"] = "Y" if (el == 0 or el > 1500) else "N"
        names = " ".join(CL.get(c, "") for c in home)
        for key, pat in (("us", r"United States"), ("cn", r"People's Republic of China"), ("uk", r"United Kingdom"), ("fr", r"^France$|\bFrance\b"), ("it", r"Italy"), ("in", r"\bIndia\b"),
                         ("jp", r"Japan"), ("de", r"Germany"), ("ru", r"Russia"), ("es", r"Spain")):
            v["pl." + key] = "N" if k == "country" else (("Y" if re.search(pat, names) else "N") if names else "?")
        ents.append({"n": name, "k": q, "w": W.get(q, 30), "v": v, "sub": k})
    return {"id": "places", "traits": PL_TRAITS, "ents": ents}

if __name__ == "__main__":
    which = sys.argv[1:] or ["people", "fictional", "places"]
    for w in which:
        pack = {"people": build_people, "fictional": build_fiction, "places": build_places}[w]()
        json.dump(pack, open(os.path.join(OUT, w + ".json"), "w"), ensure_ascii=False)
        print(w, len(pack["ents"]), "entities", len(pack["traits"]), "traits")
    if SKIPPED: json.dump(SKIPPED, open(os.path.join(OUT, "people-skipped.json"), "w"), ensure_ascii=False)
