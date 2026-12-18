#!/usr/bin/env python3
"""Glossary layer for Lewis and Clark: unusual words, and the journals' spellings of them.

Writes books/lewis-and-clark/layers/glossary.json (kind "wiki": the reader underlines the
first use of each word on a page; tap it for the meaning). Every spelling listed must
occur in the book; the script adds the capitalized form when the book uses it, drops
spellings it can't find, and reports words with no hits at all.

    python3 tools/lewis-and-clark/glossary.py
"""
import glob, html, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BOOK = os.path.join(ROOT, "books", "lewis-and-clark")

# (headword, [spellings as they appear], meaning)
G = [
 # --- boats and the river
 ("Pirogue", ["pirogue", "perogue", "pearogue", "periogue", "peroge", "perogus", "perogues", "pearogues", "periogues"],
  "A big open boat, rowed or sailed, often a dugout. In 1804 the expedition had two, the red and the white, besides the keelboat. The journals spell it a dozen ways."),
 ("Barge, batteau", ["barge", "batteau", "batteaux"],
  "The expedition’s keelboat, about 55 feet long, with a sail and 22 oars. Batteau is French for boat. It went back down the Missouri from Fort Mandan in April 1805."),
 ("Tow rope", ["toe rope", "tow rope"],
  "The line the men hauled on from the bank, walking and wading, to drag the boats upstream against the current."),
 ("Setting pole", ["seting pole", "setting pole", "setting poles"],
  "A long pole pushed against the river bottom to shove a boat upstream in shallow water."),
 ("Dog poles", ["dog poles"],
  "Poles of a travois, the frame that Plains dogs (later horses) dragged to carry a family’s goods."),
 ("Sawyer", ["sawyer", "sawyers"],
  "A dead tree stuck in the riverbed whose top bobs up and down in the current, as if sawing. A danger to boats."),
 ("Riffle", ["riffle", "riffles"],
  "A shallow stretch where the water runs fast and broken over gravel or rocks."),
 ("Larboard", ["Lard", "Larboard", "larboard", "Labd", "Larbd", "Lbd"],
  "The left side of a boat, looking ahead; in the journals, the riverbank on their left as they traveled. Also written Lard. and L. S."),
 ("Starboard", ["Starboard", "Stard", "Stbd", "Starbd", "Std", "Stad"],
  "The right side of a boat, looking ahead; in the journals, the riverbank on their right. Also written S. S. or St. Sd."),
 ("Isd., Isld.", ["Isd", "Isld"], "Island."),
 ("Sd.", ["Sd"], "Side, as in St. Sd., the starboard side."),
 ("ms.", ["ms"], "Miles, in Clark’s courses and distances. In an editor’s square brackets, Ms. means the manuscript."),
 ("procd.", ["procd"], "Proceeded: Clark’s shorthand, usually “procd. on”, meaning went on."),
 ("opsd.", ["opsd"], "Opposite."),
 ("obsd.", ["obsd"], "Observed."),
 ("Portage", ["portage", "portages"],
  "Carrying the boats and baggage overland around falls or rapids. The portage around the Great Falls of the Missouri in June and July 1805 was about 18 miles and took almost a month."),
 ("Cache", ["cache", "cash", "carsh"],
  "A pit dug to hide supplies and pick them up later, its earth carried away and the top disguised. The expedition left several on the way west."),
 ("Packsaddle", ["packsaddles"], "A frame strapped on a horse’s back to carry loads instead of a rider."),
 # --- arms and tools
 ("Espontoon", ["espontoon"],
  "A short pike, a spear about six feet long, carried by infantry officers. Lewis used his as a walking stick, a gun rest and, more than once, against bears."),
 ("Fusee", ["fusee", "fusees"], "A light flintlock musket; the usual trade gun that Native nations bought from fur traders."),
 ("Blunderbuss", ["blunderbuss", "blunderbusses"], "A short gun with a flared muzzle that fires a spray of shot. The boats carried them on swivels."),
 ("Swivel", ["swivel"], "A small cannon on a pivot, mounted on the keelboat’s bow. Loaded with musket balls, it worked like a giant shotgun."),
 ("Air gun", ["air gun", "airgun"],
  "Lewis’s air rifle, which fired by compressed air from a reservoir in the stock, with no powder, smoke or loud bang. He showed it at councils, and many nations took it for powerful medicine."),
 ("Lead canisters", ["canisters", "canister"],
  "Lewis had gunpowder sealed in lead canisters: watertight, and once emptied, the lead was melted into bullets."),
 ("Tomahawk", ["tomahawk", "tomahawks", "tommahawk", "tommahawks", "tomehawk"],
  "A small axe for work or war. Traders sold pipe tomahawks, a pipe bowl and a blade on one handle."),
 ("Gig", ["gig", "gigs", "giged", "gigg"], "A pronged spear for fish. To gig is to spear them."),
 ("Seine", ["seine"], "A fishing net hung straight down in the water, with floats on top and weights below, and drawn in to the shore."),
 ("Deadfall", ["deadfalls"], "A trap that drops a heavy log or stone on an animal that takes the bait."),
 # --- dress, gifts and trade
 ("Moccasins", ["mockersons", "mockerson", "mockasons", "moccasons", "mockisons", "moccasins"],
  "Soft shoes of tanned hide. The men made and mended their own, sometimes several pairs a week; prickly pear spines went right through them."),
 ("Leggings", ["legings", "leggins", "legins", "leagins", "leging", "leggings"], "Leather coverings for the legs, from ankle to hip, tied to a belt."),
 ("Robe", ["roab", "roabe", "roabs", "roabes"], "A whole hide, usually a buffalo’s, tanned with the hair on and worn as a cloak or used as a blanket."),
 ("Tippet", ["tippet", "tippets"],
  "A cape over the shoulders. Shoshone men wore tippets of ermine skins; Cameahwait put one on Lewis in August 1805."),
 ("Wampum", ["wampum", "wampom", "wompom"], "Beads made from shells and strung together, given as gifts and used to seal agreements."),
 ("Gorget", ["gorget"], "An ornament worn hanging at the throat, often a crescent of shell or silver. Once a piece of armor."),
 ("Peace medal", ["medal", "medals", "meadel", "meadels", "meddel", "medel"],
  "Silver medals with President Jefferson’s head on one side and clasped hands on the other, given to chiefs as a sign of friendship and of United States authority."),
 ("Parole", ["parole", "Parole"], "A signed certificate given to a chief, recognizing him and promising the friendship of the United States."),
 ("Carrot of tobacco", ["carrot of tobacco", "Carrot of Tobacco"], "Tobacco leaves rolled tight into a long tapering bundle, shaped like a carrot. A standard gift."),
 ("Pipe of peace", ["pipe of peace"], "A ceremonial pipe smoked together at the start of a council, a sign of goodwill."),
 ("Blue beads", ["blue beads"], "Blue glass trade beads, the goods most wanted on the Columbia. The captains wished they had brought far more."),
 ("Vermilion", ["vermillion", "vermilion"], "A bright red paint made from cinnabar, given as a gift for face painting."),
 ("Awl", ["awls"], "A pointed tool for punching holes in leather before sewing. A useful, popular trade good."),
 ("Peltry", ["peltry"], "Furs and skins, as goods for trade."),
 ("Interpretress", ["interpretress"], "A woman interpreter: Sacagawea, who spoke Shoshone and Hidatsa."),
 ("Engagés", ["engages", "Engages", "voyageur"],
  "Boatmen hired on contract, mostly French Canadian, who rowed the red pirogue up the Missouri in 1804. Voyageur is the general word for such men."),
 ("Corps", ["corps", "Corps"],
  "The expedition as a military unit, officially the Corps of Volunteers for North Western Discovery. People now call it the Corps of Discovery."),
 ("Court martial", ["court martial", "Court martial"],
  "A military trial. On the expedition the court was usually a panel of the men themselves; in 1804 the punishment was lashes on the bare back."),
 ("Medicine", ["medicine", "Medicine"],
  "Usually a remedy. But in the speech of Plains nations, as the journals report it, medicine means sacred or wonder-working power, as when they called the air gun “great medicine”."),
 ("Squaw", ["squaw", "squaws", "Squar", "Squars"],
  "A word for a Native woman, from an Algonquian language, common in English in 1804. It is considered offensive today. The journals often spell it Squar."),
 ("Savages", ["savages", "Savages"],
  "The usual word of the time in white Americans’ writing for Native peoples. It carries the prejudice of the period and is offensive today."),
 # --- food
 ("Pemmican", ["pemitigon"], "Dried meat pounded fine and mixed with melted fat (and sometimes berries). It keeps for months."),
 ("Portable soup", ["portable soup"],
  "Broth boiled down to a hard, glue-like cake, to be dissolved in hot water. Lewis bought about 190 pounds in Philadelphia; it kept the men alive in the Bitterroot Mountains, though they hated it."),
 ("Parched meal", ["parched meal"], "Corn roasted and then ground; it needs no cooking. Food for the trail."),
 ("Lyed corn", ["lyed corn"], "Hominy: corn soaked in lye to loosen the hulls, then boiled."),
 ("Jerk", ["jerked", "jurked", "jirk", "jurk", "jurking"], "Meat cut in thin strips and dried in the sun or over a slow fire, so it will keep."),
 ("Tallow", ["tallow"], "Hard fat rendered from animals, for candles, soap and cooking."),
 ("Dram", ["dram"], "A small drink of liquor. The captains gave the men a dram after hard days and on holidays."),
 ("Gill", ["gill", "Gill"], "A quarter of a pint, about four ounces, the usual ration of whiskey."),
 ("Grog", ["grog"], "Liquor, usually rum or whiskey, mixed with water."),
 ("Boudin blanc", ["boudin blanc", "white pudding"],
  "Charbonneau’s buffalo sausage: meat and kidney suet stuffed in a length of buffalo gut, boiled and then fried. Lewis called it one of the greatest delicacies of the forest."),
 ("Wapato", ["wappato", "wappetoe", "wapatoe", "wapatoes", "wapto"],
  "The starchy tuber of a marsh plant (Sagittaria, arrowhead), dug by the women of the lower Columbia and traded widely. A staple at Fort Clatsop."),
 ("Camas", ["quamash", "quawmash", "commass", "camas"],
  "A blue-flowered lily whose bulb, baked in pits for days, turns sweet. The Nez Perce fed the starving men camas in September 1805, and it made many of them sick."),
 ("Cous", ["couse roots", "couse root", "Cous"],
  "A root of the parsley family, dug in spring, eaten raw or boiled or pounded into cakes."),
 ("Shappalell", ["Shappalell", "shappalell", "chapellel"],
  "Bread made of pounded roots, usually cous, dried in cakes for travel. Bought from the Columbia and Nez Perce peoples."),
 ("Sacacommis", ["sacacommis"],
  "Bearberry or kinnikinnick, a low evergreen shrub. Its leaves were dried and smoked, often mixed with tobacco; its red berries were eaten."),
 ("Licorice", ["Lickorish"], "The captains’ name for an edible root of the lower Columbia, probably the seashore lupine, roasted."),
 ("Filberts", ["filberds"], "Hazelnuts."),
 # --- animals
 ("Buffalo", ["buffaloe", "Buffaloe", "buffalow", "Buffalow", "buffelow", "Buffelow"],
  "The American bison. The journals spell it every way; on the plains the herds ran to thousands."),
 ("Pronghorn", ["cabre", "Cabre", "antilope", "antilopes", "antelope", "antelopes"],
  "The pronghorn, the fastest runner on the plains, which the journals call goat, antelope or cabre (French cabri, a kid). Not a true antelope."),
 ("Badger", ["brarow", "Brarow", "prarow"], "The American badger. Brarow is the boatmen’s French blaireau, badger."),
 ("Grizzly bear", ["white bear", "White bear", "grizly", "yellow bear"],
  "The grizzly, which the journals call white, yellow, brown or grizzly bear for its coat, pale to dark. Few were killed with one shot; the men learned to fear them."),
 ("Bighorn", ["Ibex", "ibex", "Argalia", "bighorned", "Mountain ram"],
  "The bighorn sheep, which the journals also call ibex, argalia or mountain ram. The Bighorn River is named for it."),
 ("Barking squirrel", ["barking squirrel", "barking squirrels"],
  "The prairie dog. In September 1804 the men poured barrels of water into a burrow to catch one; a live one went to Jefferson the next spring."),
 ("Kit fox", ["kit fox", "Kit fox"], "The swift fox of the plains, a small fox about the size of a house cat."),
 ("Polecat", ["polecat"], "The skunk."),
 ("Pekon", ["Pekon"], "The fisher, a large dark weasel (French pékan)."),
 ("Martain", ["Martain"], "The marten, a small weasel of the forests, valued for its fur."),
 ("Orter", ["orter", "Orter"], "Otter."),
 ("Mule deer", ["mule deer"], "A deer of the West, named by Lewis for its big, mule-like ears. It has a black-tipped tail, hence also black-tailed deer."),
 ("Cock of the plains", ["cock of the plains", "Prarie Cock"], "The greater sage-grouse, the largest grouse in North America, first described by the expedition."),
 ("Pheasant", ["pheasant", "phesant", "growse"], "The journals’ word for grouse (ruffed, spruce, sharp-tailed); there were no true pheasants in America then."),
 ("Brant", ["brant", "brants", "white brant"], "A small goose. The “white brant” is the snow goose."),
 ("Buzzard", ["Buzzard", "turkey buzzard"],
  "On the Columbia and the coast, the “large buzzard” is the California condor, its wings over nine feet across."),
 ("Goatsucker", ["goatsucker"], "The common nighthawk or a cousin; old folklore said these birds sucked goats’ milk."),
 ("Duckinmallard", ["duckinmallard", "Duckinmallard"], "The mallard (from “duck and mallard”, female and male)."),
 ("Canvasback", ["Canvis back", "canvis back"], "The canvasback, a diving duck prized for its taste."),
 ("Gang", ["gangue", "gangues"], "A gang: a herd of animals or a band of people."),
 ("Tushes", ["tushes"], "Tusks: here a bear’s long canine teeth."),
 ("Salmon trout", ["salmon trout"], "Probably the steelhead, a rainbow trout that goes to sea and returns like a salmon."),
 # --- plants and land
 ("Cottonwood", ["cottonwood", "Cottonwood", "cotton wood", "Cotton wood"],
  "The big poplar of the Missouri and Plains rivers, named for its cottony seeds. Its trunks made the expedition’s dugout canoes."),
 ("Box alder", ["box alder", "Box alder"], "The boxelder, a small maple with leaves like an ash’s."),
 ("Lynn", ["Lynn"], "The linden or basswood tree."),
 ("Red willow", ["red willow"], "Red-osier dogwood, a shrub with red stems. Its inner bark was smoked, mixed with tobacco."),
 ("Service berry", ["service berry", "Service berry", "servis", "servicebury"], "The serviceberry, a shrub with sweet purple berries, eaten fresh or dried."),
 ("Bear grass", ["bear grass", "beargrass"], "A tall plant of the mountains with tough grass-like leaves, woven into baskets and hats."),
 ("Prickly pear", ["prickley pear", "prickley pears", "prickly pear"],
  "The flat-padded cactus of the plains. Its spines went through moccasins; on the portage around the Great Falls it tormented the men."),
 ("Sand rush", ["Sand rush"], "Scouring rush or horsetail, a jointed reed with a gritty stem."),
 ("Bottoms", ["bottoms", "bottom land"], "Low, flat land beside a river, often wooded, flooded at high water."),
 ("Clifts", ["clifts"], "Cliffs; also bluffs, steep riverbanks."),
 # --- finding the way
 ("Sextant, octant", ["sextant", "octant"],
  "Instruments that measure the angle of the sun or a star above the horizon, from which you work out latitude."),
 ("Chronometer", ["chronometer"], "A very accurate clock, needed to work out longitude. Lewis’s cost $250; it stopped more than once when he forgot to wind it."),
 ("Meridian altitude", ["meridian altitude"], "The sun’s height at noon, when it is highest. It gives the latitude."),
 ("Equal altitudes", ["equal altitudes"], "Sightings of the sun at the same height before and after noon, used to find the exact time of noon and set the chronometer."),
 ("Lattd., Longtd.", ["Lattd", "Longtd"], "Latitude and longitude."),
 ("Sergt.", ["Sergt", "Sgt"], "Sergeant. The expedition had three: Ordway, Pryor and Gass (who replaced Floyd)."),
 # --- medicine
 ("Rush’s pills", ["Rushes pills", "Rush's Pills", "Rush's pills"],
  "Dr. Benjamin Rush’s “bilious pills” of calomel (mercury) and jalap, a violent purge; the men called them thunderclappers."),
 ("Glauber salts", ["Glauber"], "Sodium sulfate, a laxative; Glauber was the German chemist who made it."),
 ("Laudanum", ["laudanum", "laudinum"], "Opium dissolved in alcohol, for pain and sleep."),
 ("Imposthume", ["imposthume"], "An abscess."),
 ("Basilicon", ["basilicon"], "An ointment of resin, wax and fat, for wounds and sores."),
 ("Eye water", ["eyewater", "eye water"],
  "The captains’ eyewash, white vitriol (zinc sulfate) and sugar of lead dissolved in water. On the way home it was so wanted that they traded doctoring for food."),
 ("Niter", ["niter", "Niter", "nitre"], "Saltpeter (potassium nitrate), given to bring on sweating and lower a fever."),
 ("Cholic", ["cholic"], "Colic: cramping pain in the belly."),
 ("Ague", ["ague"], "A fever with fits of shaking chills, usually malaria."),
 ("Disentary", ["disentary"], "Dysentery: an infection of the gut, with bloody diarrhea."),
 ("Tumor", ["tumor"], "Any swelling, such as a boil; not necessarily a cancer."),
 # --- odd words and spellings
 ("Nooned", ["nooned"], "Stopped at midday to rest and eat."),
 ("Forenoon", ["forenoon"], "The morning."),
 ("Illy", ["illy"], "Badly."),
 ("Shewed", ["shewed"], "Showed."),
 ("Burthen", ["burthen"], "Burden; a load. “Dogs of burthen” carry packs."),
 ("Uce", ["uce"], "Use."),
 ("Enofe", ["enofe"], "Enough."),
]

def corpus():
    T = []
    for f in sorted(glob.glob(os.path.join(BOOK, "ch-*.html"))):
        s = open(f, encoding="utf-8").read()
        for p in re.findall(r'<p id="[^"]+"[^>]*>(.*?)</p>', s, re.S):
            T.append(re.sub(r"\s+", " ", html.unescape(re.sub("<[^>]+>", "", p))))
    return "\n".join(T)

def rx(n):  # the same pattern the reader builds (books/read/liber.js applyWiki)
    return re.compile(r"\b" + re.escape(n).replace(r"\ ", r"\s+") + r"\b")

def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")

def main():
    text = corpus()
    items, missing = [], []
    for name, spells, about in G:
        names = []
        for s in spells:
            for v in (s, s[0].upper() + s[1:]):
                if v not in names and rx(v).search(text):
                    names.append(v)
        if not names:
            missing.append(name); continue
        n = sum(len(rx(v).findall(text)) for v in names)
        print(f"{name:22} {n:5}  {', '.join(names)}")
        items.append({"id": slug(name), "name": name, "names": names, "about": about})
    if missing:
        print("No hits, left out:", ", ".join(missing), file=sys.stderr)
    out = {
        "liber-layer": "0.1",
        "kind": "wiki",
        "id": "glossary",
        "title": "Glossary",
        "description": "Unusual words in the story and the journals: boats, guns, trade goods, food, animals, plants, medicine, and the journals’ own spellings.",
        "by": "Glossary written by Claude (AI) for Sideways. Not yet reviewed by a person.",
        "ai": True,
        "licence": "CC-BY-4.0",
        "items": items,
    }
    path = os.path.join(BOOK, "layers", "glossary.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1); f.write("\n")
    print(f"{len(items)} words -> {os.path.relpath(path, ROOT)}")

if __name__ == "__main__":
    main()
