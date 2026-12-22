"""Write plates.json: the 23 Ellesmere portraits, the decorated pages that open the tales, and
Walter Appleton Clark's six paintings of 1904, each set beside the Ellesmere picture of the same pilgrim.

Run from the repo root: python3 tools/the-canterbury-tales/plates.py, then tools/liber-layers.py.
"""
import html
import json
import re
from pathlib import Path

HERE = Path(__file__).parent
EL = "Ellesmere Chaucer, about 1400–1410 (The Huntington Library, San Marino, California, mssEL 26 C 9, folio {}). Public domain."
CL = "Left: " + EL[:-16] + " Right: Walter Appleton Clark, 1904. Both public domain."
FOLIO = {"opening": "1r", "knight": "10r", "miller": "34v", "reeve": "42r", "cook": "47r", "manoflaw": "50v", "wife": "72r",
         "friar": "76v", "summoner": "81r", "clerk": "88r", "merchant": "102v", "squire": "115v", "franklin": "123v",
         "physician": "133r", "pardoner": "138r", "shipman": "143v", "prioress": "148v", "chaucer": "153v", "monk": "169r",
         "nunspriest": "179r", "secondnun": "187r", "canonsyeoman": "194r", "manciple": "203r", "parson": "206v"}
# General Prologue: each pilgrim beside Chaucer's description
PORTRAITS = [
    (1, "A Knight ther was, and that a worthy man", "knight", "The Knight, in the Ellesmere manuscript"),
    (1, "With him ther was his sone, a yong Squyer", "squire", "The Squire, his horse rearing, in a gown with long wide sleeves"),
    (1, "Ther was also a Nonne, a Prioresse", "prioress", "The Prioress, riding sidesaddle"),
    (1, "Another Nonne with hir hadde she", "secondnun", "The Second Nun, one of the Prioress’s companions"),
    (1, "A Monk ther was, a fair for the maistrye", "monk", "The Monk, with two of his greyhounds"),
    (1, "A Marchant was ther with a forked berd", "merchant", "The Merchant, in his Flemish beaver hat"),
    (1, "A Clerk ther was of Oxenford also", "clerk", "The Clerk of Oxford, a book in his hand"),
    (1, "A Sergeant of the Lawe, war and wys", "manoflaw", "The Man of Law. A second horse shows faintly beneath his own."),
    (1, "A Frankeleyn was in his companye", "franklin", "The Franklin"),
    (1, "A Cook they hadde with hem for the nones", "cook", "The Cook, with his meat hook and a sore on his shin"),
    (1, "A Shipman was ther, woning fer by weste", "shipman", "The Shipman"),
    (1, "With us ther was a Doctour of Phisyk", "physician", "The Doctor of Physic, holding up a flask"),
    (1, "A good Wyf was ther of bisyde Bathe", "wife", "The Wife of Bath, whip in hand, in her broad hat"),
    (1, "And was a povre Persoun of a toun", "parson", "The Parson, his arms crossed"),
    (1, "A gentil Maunciple was ther of a temple", "manciple", "The Manciple"),
    (1, "The Reve was a sclendre colerik man", "reeve", "The Reeve, thin and close shaven, on his dappled horse"),
    (1, "A Somnour was ther with us in that place", "summoner", "The Summoner, with a garland on his head and a summons in his hand"),
    (1, "With him ther rood a gentil Pardoner", "pardoner", "The Pardoner, yellow hair on his shoulders, a cross in his hand"),
]
PAIRS = [
    (1, "Whan that Aprille with his shoures sote", "ride", "opening", "Five centuries apart: the first page of the Ellesmere manuscript, and Clark’s “Forth we rode when day began to spring”"),
    (1, "A Frere ther was, a wantown and a merye", "friar", "friar", "The Friar twice: in the Ellesmere manuscript, and in Clark’s “So much of Dalliance and fair Speech”"),
    (1, "The Miller was a stout carl, for the nones", "miller", "miller", "The Miller and his bagpipe twice: in the Ellesmere manuscript, and in Clark’s “Therewith he brought us out of Town”"),
]
# The decorated page that opens each tale
TALES = [(2, "knight", "The Knight’s Tale"), (3, "miller", "The Miller’s Tale"), (4, "reeve", "The Reeve’s Tale"), (5, "cook", "The Cook’s Tale"),
         (6, "manoflaw", "The Man of Law’s Tale"), (7, "shipman", "The Shipman’s Tale"), (8, "prioress", "The Prioress’s Tale"),
         (10, "chaucer", "Chaucer’s Tale of Melibeus, with the poet himself in the margin"), (11, "monk", "The Monk’s Tale"),
         (12, "nunspriest", "The Nun’s Priest’s Tale"), (13, "physician", "The Physician’s Tale"), (14, "pardoner", "The Pardoner’s Tale"),
         (15, "wife", "The Wife of Bath’s Tale"), (16, "friar", "The Friar’s Tale"), (17, "summoner", "The Summoner’s Tale"),
         (18, "clerk", "The Clerk’s Tale"), (19, "merchant", "The Merchant’s Tale"), (20, "squire", "The Squire’s Tale"),
         (21, "franklin", "The Franklin’s Tale"), (22, "secondnun", "The Second Nun’s Tale"), (23, "canonsyeoman", "The Canon’s Yeoman’s Tale"),
         (24, "manciple", "The Manciple’s Tale"), (25, "parson", "The Parson’s Tale")]
LATER = [
    (2, "In goon the speres ful sadly in arest", "knight", "knight", "The teller and his tale: the Ellesmere Knight, and Clark’s “Palamon desireth to slay his foe Arcite”"),
    (14, "And we wol sleen this false traytour Deeth", "pardoner", "pardoner", "The teller and his tale: the Ellesmere Pardoner, and Clark’s “The three Rogues search in the woods for Death”"),
    (20, "In at the halle-dore al sodeynly", "squire", "squire", "The teller and his tale: the Ellesmere Squire, and Clark’s “There came a Knight upon a Steed of Brass”"),
]
EXTRA = [(9, "what man artow", "chaucer", "Chaucer himself, as the Ellesmere artist drew him"),
         (12, "Com neer, thou preest", "nunspriest", "The Nun’s Priest"),
         (23, "His yeman eek was ful of curteisye", "canonsyeoman", "The Canon’s Yeoman, who joins the ride at Boughton under Blean")]


def words(page):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", page)))


def main():
    rows = [[c, p, f"pair-{s}.jpg", f"pair-{s}", cap, CL.format(FOLIO[f])] for c, p, s, f, cap in PAIRS + LATER]
    rows += [[c, p, f"portrait-{s}.jpg", f"portrait-{s}", cap, EL.format(FOLIO[s])] for c, p, s, cap in PORTRAITS + EXTRA]
    rows += [[c, None, f"page-{s}.jpg", f"page-{s}", f"The page that opens {t[0].lower() + t[1:] if t.startswith('The') else t}", EL.format(FOLIO[s])] for c, s, t in TALES]
    rows.insert(0, [1, "Bifel that, in that seson on a day", "weye-to-caunterbury.jpg", "weye-to-caunterbury", "The Weye to Caunterbury: the pilgrims’ road from the Tabard to Canterbury, a new map in the old style",
                    "Drawn by Claude (AI) for this edition. Real coast, rivers, and road; the riders are from the Ellesmere manuscript. CC BY 4.0."])
    # In reading order: the facing page shows the pictures one after another, so one out of turn holds up the rest.
    pages = {c: words((HERE.parents[1] / "books" / HERE.name / f"ch-{c:03d}.html").read_text(encoding="utf-8")) for c in {r[0] for r in rows}}
    for r in rows:
        assert r[1] is None or r[1] in pages[r[0]], r[1]
    rows.sort(key=lambda r: (r[0], -1 if r[1] is None else pages[r[0]].index(r[1])))
    data = {"by": "The Ellesmere artists, about 1400–1410 (The Huntington Library, mssEL 26 C 9), and Walter Appleton Clark (1876–1906), from The Canterbury Tales retold by Percy MacKaye (Fox, Duffield, 1904). Pictures cropped and paired for this edition.",
            "ai": False, "licence": "public-domain", "plates": rows}
    (HERE / "plates.json").write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
