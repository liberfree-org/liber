#!/usr/bin/env python3
"""Write books/write/samples/the-lamp-room.docx: the Liber Studio sample manuscript as a Word file,
using Word's built-in styles (Title, Subtitle, Heading 1, Quote, List Bullet) and real footnotes.
Usage: python3 tools/studio/make-sample-docx.py   (Python 3 standard library only). Licence: MIT."""
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

OUT = Path(__file__).resolve().parents[2] / "books" / "write" / "samples" / "the-lamp-room.docx"
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

def run(t, i=False, b=False):
    pr = ("<w:rPr>" + ("<w:b/>" if b else "") + ("<w:i/>" if i else "") + "</w:rPr>") if (i or b) else ""
    return f'<w:r>{pr}<w:t xml:space="preserve">{escape(t)}</w:t></w:r>'
def fn(n):
    return f'<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="{n}"/></w:r>'
def p(*runs, style=None, center=False, num=False):
    pr = ""
    if style or center or num:
        pr = "<w:pPr>" + (f'<w:pStyle w:val="{style}"/>' if style else "") + ('<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' if num else "") + ('<w:jc w:val="center"/>' if center else "") + "</w:pPr>"
    return f"<w:p>{pr}{''.join(runs)}</w:p>"

body = [
    p(run("The Lamp Room"), style="Title"),
    p(run("A very short story to try Liber Studio with"), style="Subtitle"),
    p(run("The Keeper"), style="Heading1"),
    p(run("Mara had kept the light on Gull Rock for eleven winters, and in all that time she had never once let it go out.")),
    p(run("She wrote everything down. The wind, the weather, the ships that passed, the ones that didn’t. Her notebook was the only book on the island, and she read it the way other people read novels: slowly, and more than once."), fn(1)),
    p(run("Tonight", i=True), run(", she wrote, "), run("the sea is the colour of slate, and the gulls have gone quiet.", i=True)),
    p(run("* * *"), center=True),
    p(run("At midnight she climbed the hundred and four steps to the lamp room, as she always did, and found a letter waiting on the brass rail.")),
    p(run("The Letter"), style="Heading1"),
    p(run("The envelope was dry, though it had rained all evening. Her name was written on it in a hand she didn’t know.")),
    p(run("Keeper, the light you tend is seen farther than you think. Somewhere a reader is following it home."), style="Quote"),
    p(run("There were three things in the envelope:")),
    p(run("the letter,"), num=True), p(run("a pressed sea-pink,"), num=True), p(run("and a key that fitted no lock on the island."), num=True),
    p(run("She put the key in her pocket and went on with the night’s work."), fn(2)),
    p(run("The Key"), style="Heading1"),
    p(run("In the spring a boat came with supplies and a young man who said he was the new assistant keeper. He had read about Gull Rock, he said, in "), run("a book anyone could open", b=True), run(".")),
    p(run("Mara showed him the steps, the oil, the wicks, the brass. Then she gave him the notebook, and the key.")),
    p(run("“What does it open?” he asked.")),
    p(run("“Whatever you write next,” she said.")),
]
notes = {1: "Lighthouse keepers really did keep logbooks: weather, visibility, passing ships and the hours the lamp was lit. Many survive in archives today.",
         2: "Notes like this one come from the manuscript’s footnotes. In a Liber book they become a Notes layer: tap the underlined words to read them."}
styles = "".join(f'<w:style w:type="paragraph" w:styleId="{i}"><w:name w:val="{n}"/></w:style>' for i, n in
                 [("Normal", "Normal"), ("Title", "Title"), ("Subtitle", "Subtitle"), ("Heading1", "heading 1"), ("Quote", "Quote"), ("ListBullet", "List Bullet"), ("FootnoteText", "footnote text")])
files = {
    "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
    "docProps/core.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>The Lamp Room</dc:title><dc:creator>The Liber contributors</dc:creator><dc:language>en</dc:language></cp:coreProperties>',
    "word/_rels/document.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/></Relationships>',
    "word/styles.xml": f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles {W}>{styles}</w:styles>',
    "word/numbering.xml": f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering {W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>',
    "word/footnotes.xml": f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes {W}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>'
        + "".join(f'<w:footnote w:id="{n}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:footnoteRef/></w:r>{run(" " + t)}</w:p></w:footnote>' for n, t in notes.items()) + "</w:footnotes>",
    "word/document.xml": f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {W}><w:body>{"".join(body)}<w:sectPr/></w:body></w:document>',
}
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for name, data in files.items():
        zi = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)); zi.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(zi, data)
print(OUT)
