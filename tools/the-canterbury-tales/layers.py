"""Editor's sources for the map, notes and who's who of The Canterbury Tales (written by Claude, AI).

Writes places.json, notes.json, people.json. Run from the repo root, then tools/liber-layers.py.
"""
import json
from pathlib import Path

HERE = Path(__file__).parent
BY = "Written by Claude (AI) for the Liber edition. Not yet reviewed by a person."
HEAD = {"by": BY, "ai": True, "licence": "CC-BY-4.0"}

# id, modern name, lat, lon, names in the text, about, approx
PLACES = [
    ("southwark", "Southwark (Southwerk)", 51.5035, -0.0893, ["Southwerk", "Tabard"], "The south end of London Bridge, full of inns. The pilgrims meet at the Tabard, a real inn on the High Street; Talbot Yard marks the spot today."),
    ("watering", "St Thomas-a-Watering", 51.4865, -0.0720, ["watering of seint Thomas"], "A brook where horses drank, about two miles down the road, near where the Old Kent Road meets Albany Road. Here the Host stops and the lots are drawn."),
    ("deptford", "Deptford (Depeford)", 51.4745, -0.0230, ["Depeford"], "The first village on the road. The Host points it out before the Reeve’s Tale: “half-way pryme,” about half past seven in the morning."),
    ("greenwich", "Greenwich (Grenewich)", 51.4810, -0.0050, ["Grenewich"], "Just off the road by the river. Chaucer himself probably lived here while he wrote the Tales, which makes the Host’s joke about its many “shrews” a private one."),
    ("dartford", "Dartford", 51.4460, 0.2170, [], "Fifteen miles out, and the usual first night for travelers to Canterbury. Chaucer does not name it."),
    ("rochester", "Rochester (Rouchestre)", 51.3890, 0.5040, ["Rouchestre"], "Cathedral city and castle at the Medway bridge, 30 miles out. The Host sees it coming before the Monk’s Tale."),
    ("sittingbourne", "Sittingbourne (Sidingborne)", 51.3400, 0.7350, ["Sidingborne"], "Forty miles out, a common stop for dinner. The Summoner promises to tell tales on friars before the company gets there."),
    ("ospringe", "Ospringe", 51.3130, 0.8740, [], "The usual last night on the road; the pilgrims’ hospital there, the Maison Dieu, still stands. Chaucer does not name it."),
    ("boughton", "Boughton under Blean", 51.2970, 0.9440, ["Boghton under Blee"], "Five miles short of Canterbury, below the forest of Blean. The Canon and his Yeoman gallop up to join the ride here."),
    ("harbledown", "Harbledown (Bob-up-and-doun)", 51.2840, 1.0480, ["Bob-up-and-doun"], "Usually taken to be Chaucer’s “litel toun” of Bob-up-and-doun: the last hill, with the first sight of the cathedral. The Cook falls off his horse near here."),
    ("canterbury", "Canterbury (Caunterbury)", 51.2798, 1.0830, ["Caunterbury"], "The goal: the shrine of Thomas Becket, murdered in the cathedral in 1170. Chaucer never shows the pilgrims arriving."),
]
SCENES = [(1, "In Southwerk at the Tabard as I lay", "southwark"), (1, "Un-to the watering of seint Thomas", "watering"), (4, "Lo, Depeford! and it is half-way pryme", "deptford"),
          (11, "Rouchestre stant heer faste by", "rochester"), (15, "Of freres er I come to Sidingborne", "sittingbourne"), (23, "At Boghton under Blee us gan atake", "boughton"),
          (24, "Which that y-cleped is Bob-up-and-doun", "harbledown")]
ROUTES = [(1, "Bifel that, in that seson on a day", ["southwark", "watering", "deptford", "dartford", "rochester", "sittingbourne", "ospringe", "boughton", "harbledown", "canterbury"], "The road to Canterbury, about 56 miles")]
MENTIONS = [(4, "Lo, Grenewich, ther many a shrewe is inne", "greenwich"), (1, "Of Engelond, to Caunterbury they wende", "canterbury")]

# chapter, exact words in one line of Skeat, note
NOTES = [
    (1, "Whan that Aprille with his shoures sote", "“When April with his sweet showers.” Read it aloud with every final e sounded where the beat wants it: shour-es so-te. Skeat’s spelling is a guide to the sound."),
    (1, "Hath in the Ram his halfe cours y-ronne", "The sun has run half its course through Aries, the Ram. In Chaucer’s calendar that puts us in early to mid April."),
    (1, "And palmers for to seken straunge strondes", "Palmers were professional pilgrims. A palm leaf was the badge of one who had been to the Holy Land."),
    (1, "The holy blisful martir for to seke", "Thomas Becket, archbishop of Canterbury, killed in his own cathedral in 1170 by four of Henry II’s knights and made a saint three years later."),
    (1, "Wel nyne and twenty in a companye", "Count them and you get more than 29. Chaucer’s sums are a famous puzzle, and one sign the book was left unfinished."),
    (1, "At Alisaundre he was, whan it was wonne", "Alexandria, taken by Peter of Cyprus in 1365. The Knight’s other campaigns run from Spain and Morocco to Lithuania and Turkey."),
    (1, "Hir gretteste ooth was but by s", "Saint Loy (Eligius) was a goldsmith and courtier, a fitting saint for a stylish Prioress."),
    (1, "After the scole of Stratford atte Bowe", "Her French is the kind taught at the convent at Bow, just east of London, and not the French of Paris."),
    (1, "Amor vincit omnia", "“Love conquers all,” from Virgil. Chaucer does not say which kind of love the Prioress has in mind."),
    (1, "That seith, that hunters been nat holy men", "The Monk waves away a text used against hunting clergy."),
    (1, "A limitour, a ful solempne man", "A friar licensed to beg within fixed limits."),
    (1, "For him was lever have at his beddes heed", "“He would rather have.” Twenty handwritten books, the number the Clerk dreams of, was a small fortune."),
    (1, "He knew the tavernes wel in every toun", "The Friar’s order was founded to serve the poor. His acquaintance runs the other way."),
    (1, "That often hadde been at the parvys", "The porch of Old St Paul’s, where lawyers met their clients."),
    (1, "For he was Epicurus owne sone", "Epicurus stood in popular memory for the pursuit of pleasure. The Franklin’s house “snowed” food and drink."),
    (1, "That on his shine a mormal hadde he", "A mormal is an open sore. Chaucer puts it one line away from the Cook’s best dish, a creamy chicken blancmange."),
    (1, "His barge y-cleped was the Maudelayne", "A ship called the Maudelayne did sail from Dartmouth in Chaucer’s time; as a customs officer he may have known it."),
    (1, "Housbondes at chirche-dore she hadde fyve", "Weddings were held at the church door, before the couple went in for mass."),
    (1, "And thryes hadde she been at Ierusalem", "Skeat prints I for J throughout, as the manuscripts do: Ierusalem, Iuge, Ioye."),
    (1, "That if gold ruste, what shal iren do", "If the priest goes bad, what hope for the people? The Parson is one of the few pilgrims described with no irony at all."),
    (1, "A baggepype wel coude he blowe and sowne", "The Miller pipes the company out of town. In the Ellesmere manuscript he is painted with his bagpipe."),
    (1, "That hadde a fyr-reed cherubinnes face", "Cherubim were painted with bright red faces. The Summoner’s color comes from a skin disease."),
    (1, "Questio quid iuris", "“The question is, what is the law?” A scrap of court Latin, all the Summoner knows."),
    (1, "Of Rouncival, his freend and his compeer", "The hospital of St Mary Rounceval at Charing Cross. Its pardoners were in trouble for keeping the money they raised."),
    (1, "I trowe he were a gelding or a mare", "Chaucer’s narrator guesses at the Pardoner’s sexuality and leaves it there."),
    (1, "For this ye knowen al-so wel as I", "Chaucer’s apology, half serious: a man who repeats another’s tale must repeat every word of it."),
    (1, "Shal have a soper at our aller cost", "The prize is a supper at the Tabard at everyone’s expense, which means the Host cannot lose."),
    (2, "Whylom, as olde stories tellen us", "The Knight’s Tale shortens Boccaccio’s long poem Teseida (about 1340)."),
    (2, "The grete theatre for a mile aboute", ""),
    (2, "What is this world? what asketh men to have", "Arcite’s dying question, among the most quoted lines in Chaucer."),
    (3, "Whylom ther was dwellinge at Oxenford", "The Miller answers the Knight’s courtly romance with a fabliau: a short, bawdy comic tale of townspeople. The 1912 translators cut its most famous scene, so the modern version here borrows it from J. U. Nicolson’s 1934 translation."),
    (3, "His Almageste and bokes grete and smale", "Ptolemy’s great book of astronomy. Nicholas also owns an astrolabe, an instrument Chaucer wrote a manual for."),
    (3, "He pleyeth Herodes on a scaffold hye", "In the town mystery plays Herod was the loudest part. The dainty Absolon is miscast."),
    (4, "At Trumpington, nat fer fro Cantebrigge", "Two miles south of Cambridge. The students, John and Aleyn, speak in a northern accent, one of the first dialect jokes in English literature."),
    (5, "Of this cokes tale", ""),
    (6, "For he hath told of loveres up and doun", "The Man of Law grumbles that Chaucer has already used up all the good stories, in bad rhyme."),
    (8, "O yonge Hugh of Lincoln, slayn also", "Hugh of Lincoln died in 1255, and Jews were falsely accused and executed. The tale repeats a medieval lie that led to murders; England had expelled its Jews in 1290."),
    (9, "Listeth, lordes, in good entent", "Chaucer gives himself the worst tale: a parody of the jingling popular romances of his day. The Host can stand only so much."),
    (10, "Thy drasty ryming is nat worth a tord", "The Host’s verdict on Chaucer’s verse. The 1912 translation tidies up his language."),
    (11, "Tragedie is to seyn a certeyn storie", "The first definition of tragedy in English: a fall from high place into misery."),
    (12, "Ther was no man, for Pertelote and alle his wyves", ""),
    (12, "Mulier est hominis confusio", "“Woman is man’s ruin.” Chauntecleer translates it for his wife as “Womman is mannes Ioye and al his blis.”"),
    (12, "Certes, he Iakke Straw, and his meynee", "Jack Straw was a leader of the Peasants’ Revolt of 1381, when rebels killed Flemish weavers in London. It is Chaucer’s only direct mention of the rising."),
    (14, "Radix malorum est Cupiditas: Ad", "“The love of money is the root of evil” (1 Timothy 6:10): the Pardoner’s one text, and a fair description of himself."),
    (15, "Experience, though noon auctoritee", "“Experience, even if there were no authority in this world, is enough for me.” The Wife of Bath’s first words are her whole argument."),
    (15, "Who peyntede the leoun, tel me who", "In the fable a lion, shown a picture of a man killing a lion, asks who painted it. If women had written the books, says the Wife, the stories would differ."),
    (15, "My lige lady, generally", ""),
    (18, "Fraunceys Petrark, the laureat poete", "Petrarch, who died in 1374, put the story of Griselda into Latin from Boccaccio. Chaucer may have met him in Italy."),
    (18, "O noble wyves, ful of heigh prudence", "Having praised patient Griselda for a thousand lines, Chaucer tells real wives not to copy her."),
    (20, "At Sarray, in the land of Tartarye", "Sarai, on the lower Volga, capital of the Golden Horde. Cambinskan is probably Genghis Khan or his grandson."),
    (20, "Of Theseus the Greek", ""),
    (21, "Thise olde gentil Britons in hir dayes", "Breton lays were short verse romances of love and magic. The Franklin’s real source is Boccaccio."),
    (23, "But al thing which that shyneth as the gold", "An early form of “all that glitters is not gold.”"),
    (25, "I can nat geste", "Alliterative verse, “rum, ram, ruf,” was the style of the north and west. The Parson, a southerner, will have none of it, nor of rhyme."),
    (25, "and many a lecherous lay", "In these last lines, known as the Retraction, Chaucer takes back the Tales themselves, along with most of the work he is loved for."),
]
F = [("road", "On the road", "", ["host", "chaucer"]), ("gentle", "Gentlefolk", "", ["knight", "squire", "yeoman", "franklin"]), ("church", "Church people", "", ["prioress", "secondnun", "nunspriest", "monk", "friar", "parson", "clerk", "summoner", "pardoner"]),
     ("town", "Town and trades", "", ["merchant", "manoflaw", "physician", "wife", "shipman", "cook", "manciple"]), ("country", "Country people", "", ["plowman", "miller", "reeve"]), ("late", "Latecomers", "", ["canon", "canonsyeoman"])]
PEOPLE = [
    ("host", "Harry Bailly, the Host", "road", ["Our Hoste", "our Hoste", "Our Host", "our host"], "Keeper of the Tabard. The tale-telling is his idea, and he runs it: loud, shrewd, quick to praise and to take offense. A real innkeeper of the name lived in Southwark."),
    ("chaucer", "Chaucer the pilgrim", "road", ["Chaucer"], "The narrator: plump, shy, and easily impressed. He tells two tales, one so bad that the Host stops him."),
    ("knight", "The Knight", "gentle", ["A Knight"], "Back from the wars and still in his rust-stained tunic. Tells the first tale, of two cousins who love the same woman."),
    ("squire", "The Squire", "gentle", ["yong Squyer"], "The Knight’s son, about 20: a singer, dancer and lover who sleeps no more than a nightingale. His tale of a magic brass horse is never finished."),
    ("yeoman", "The Yeoman", "gentle", ["A Yeman"], "The Knight’s one servant, a forester in green with a mighty bow. He has no tale."),
    ("franklin", "The Franklin", "gentle", ["A Frankeleyn"], "A white-bearded country landowner who lives to eat well and feed others. Tells of a rash promise and three generous men."),
    ("prioress", "The Prioress, Madame Eglentyne", "church", ["madame Eglentyne"], "Dainty in manners, tender to mice and lapdogs, elegant in her brooch. Tells a miracle story full of the hatred of Jews common in her time."),
    ("secondnun", "The Second Nun", "church", ["Another Nonne"], "The Prioress’s secretary. Tells the life of Saint Cecilia."),
    ("nunspriest", "The Nun’s Priest, Sir John", "church", ["sir Iohn"], "Barely mentioned in the Prologue, he then tells one of the best tales of all: the cock, the hen and the fox."),
    ("monk", "The Monk", "church", ["A Monk"], "A big, bald, well-dressed hunting man who keeps greyhounds. Recites tragedy after tragedy until the Knight begs him to stop."),
    ("friar", "The Friar, Huberd", "church", ["Huberd"], "A charming beggar who hears confession sweetly, for a gift. At war with the Summoner."),
    ("parson", "The Parson", "church", ["povre Persoun"], "A poor village priest who practices what he preaches. Ends the book with a long sermon on penitence."),
    ("clerk", "The Clerk of Oxford", "church", ["A Clerk"], "A thin scholar on a thin horse who spends all he has on books. Tells the story of patient Griselda."),
    ("summoner", "The Summoner", "church", ["A Somnour"], "He calls sinners before the church court and takes bribes to look away. His face frightens children."),
    ("pardoner", "The Pardoner", "church", ["gentil Pardoner"], "A seller of pardons and pigs’ bones. He explains his tricks to the company, preaches a brilliant sermon against greed, then tries to sell to them anyway."),
    ("merchant", "The Merchant", "town", ["A Marchant"], "Forked beard, Flemish hat, and debts nobody knows about. Married two months, and sorry."),
    ("manoflaw", "The Man of Law", "town", ["Sergeant of the Lawe"], "A senior lawyer who “seemed busier than he was.” Tells of Constance, cast adrift for her faith."),
    ("physician", "The Doctor of Physic", "town", ["Doctour of Phisyk"], "Knows astrology, the old authorities and the apothecaries, with whom he shares the profits. Loves gold."),
    ("wife", "The Wife of Bath, Alison", "town", ["good Wyf was ther"], "Cloth maker, traveler, five times married. Her prologue, a defense of marriage and of women, is longer than her tale."),
    ("shipman", "The Shipman", "town", ["A Shipman"], "A sunburned Dartmouth captain who steals wine and drowns his prisoners."),
    ("cook", "The Cook, Roger of Ware", "town", ["Hogge of Ware", "gentil Roger", "quod Roger"], "Brought along by the guildsmen. His tale breaks off after a few lines; later he is too drunk to ride."),
    ("manciple", "The Manciple", "town", ["gentil Maunciple"], "Buys food for a house of lawyers and outwits them all. Tells why the crow is black."),
    ("plowman", "The Plowman", "country", ["a Plowman"], "The Parson’s brother, honest and hardworking. He has no tale."),
    ("miller", "The Miller, Robin", "country", ["Robin, my leve brother"], "A red-bearded wrestler with a bagpipe, drunk before the second tale, which he insists on telling."),
    ("reeve", "The Reeve, Oswald", "country", ["Osewold"], "A thin, sharp estate manager, once a carpenter. He takes the Miller’s joke about a carpenter personally."),
    ("canon", "The Canon", "late", ["this chanoun", "This chanoun"], "An alchemist who rides up in a sweat, and flees when his servant starts to talk."),
    ("canonsyeoman", "The Canon’s Yeoman", "late", ["His yeman"], "His face is discolored from blowing the furnace. Tells the company exactly how the gold-making swindle works."),
]


def write(name, data):
    (HERE / name).write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


write("places.json", {"id": "places", "title": "Pilgrims’ map", "description": "The road from Southwark to Canterbury, with the places the pilgrims name on the way.",
    **HEAD, "by": "Places, positions and notes chosen by Claude (AI) for the Liber edition. Not yet reviewed by a person. Positions come from general reference, not from OpenStreetMap.",
    "author": "Chaucer", "start": "southwark", "view": {"center": [0.5, 51.4], "zoom": 8.6, "minZoom": 3, "maxBounds": None, "placeZoom": 10, "overviewZoom": 8.6},
    "basemap": {"pmtiles": "/tiles/world.pmtiles", "detail": [{"pmtiles": "/tiles/england.pmtiles", "bounds": [-6.0, 49.8, 2.0, 55.3]}, {"pmtiles": "/tiles/london.pmtiles", "bounds": [-0.5, 51.33, 0.3, 51.65]}],
                "note": "Self-hosted extracts: the world (zoom 0–7), England (zoom 0–10) and Greater London (zoom 0–13). Data © OpenStreetMap contributors, ODbL."},
    "today": "world",
    "period": {"id": "weye", "label": "Pilgrims’ map", "image": "map/period-weye.webp", "bounds": [-0.46, 51.03, 1.51, 51.713], "levels": [["s", 0, 7.6], ["m", 7.6, 9.2], ["", 9.2, 24]], "maxZoom": 12.5,
               "first": True, "title": "The Weye to Caunterbury, a new map in the old style", "credit": "Drawn by Claude (AI) for the Liber edition. CC BY 4.0. Riders from the Ellesmere manuscript, public domain.",
               "source": "illustrations.html", "short": "Map: Liber edition (AI)", "scan": "drawn for this edition"},
    "groups": [["road", "The road to Canterbury", ["The pilgrims’ road"]]],
    "places": [{"id": i, "name": n, "lat": la, "lon": lo, "region": "The pilgrims’ road", "names": nm or [n], "about": a, "major": i in ("southwark", "rochester", "canterbury", "sittingbourne"),
                **({"approx": True} if i in ("watering", "harbledown") else {})} for i, n, la, lo, nm, a in PLACES],
    "scenes": SCENES, "routes": ROUTES, "mentions": MENTIONS})
write("notes.json", {"id": "notes", "title": "Notes", "description": "Tap a dotted phrase for a short note.", **HEAD, "notes": [n for n in NOTES if n[2]]})
write("people.json", {"id": "people", "title": "The pilgrims", "description": "Tap a name to see who they are.", **HEAD, "lede": "Everyone on the road to Canterbury, by rank and trade. Tap a name to read where that pilgrim first appears.",
    "families": [{"id": i, "title": t, "place": p, "parents": [], "children": c} for i, t, p, c in F], "marriages": [],
    "people": [{"id": i, "name": n, "family": f, "names": nm, "about": a} for i, n, f, nm, a in PEOPLE]})
