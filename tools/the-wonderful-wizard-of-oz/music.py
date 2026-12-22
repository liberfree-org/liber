#!/usr/bin/env python3
"""Play five songs from the 1902 stage Wizard of Oz on sampled instruments.

    python3 tools/the-wonderful-wizard-of-oz/music.py --vsco <VSCO-2-CE folder> --out <folder> [song ...]
    python3 tools/the-wonderful-wizard-of-oz/music.py --check

The notes were read by Claude from the 1902 M. Witmark & Sons sheet music (words by
L. Frank Baum, music by Paul Tietjens; scans from the Gaylord Music Library,
Washington University, on archive.org, ids below). The piano plays the printed piano
part; a flute or violin plays the singer's line. Samples: VSCO 2 Community Edition (CC0).

Notation: bars are split by "|". A note is a letter, ABC style (C = middle C, c = the
octave above, C, = below, c' = higher) or with an octave number (C2, C4). ^ sharp,
_ flat, = natural; the key signature applies where no sign is given, and signs do NOT
carry through the bar. [..] is a chord, r a rest, ":n" sets the length in quarter notes
for this and the next notes, and a trailing ~ ties into the next note. "M" is the tune,
"R" the pianist's right hand, "L" the left.
"""
import argparse, glob, os, re, subprocess, sys

SONGS = {
 "simple-girl": dict(scan="b1010933x", bpm=116, beats=4, key="A", lead="violin", pickup=1,
  M="""E:1 |
    c:.5 c B A E:1 F:.5 G | F:2 E:1 c:.5 d | e:.5 e e f e:1 d:.5 c | B:2 e:1 E |
    c:.5 c B A E:1 F:.5 G | F:2 E:1 c:.5 d | e:.5 e e f e:1 c:.5 B | A:3 E:1 |
    c:.5 c B A E:1 E:.5 F | G:2 G:1 G:.5 A | B:.5 c B A G:1 F:.5 F | E:3 r:1 |
    E:2 F | E:.5 F A c B c B G | E:2 F | E:.5 F A c e:2 | e:.5 e e e d:1 d | d:.5 f d c B:1 F | G:.5 A B c e c B E | A:3 r:1 |
    E:2 F | E:.5 F A c B c B G | E:2 F | E:.5 F A c e:2 | e:.5 e e e d:1 d | d:.5 f d c B:1 F | G:.5 A B c e c B E | A:3 r:1""",
  R="""r:1 |
    r:4 | r:1 [A,C] [CE] r | A:1 A ^A:2 | [=AB]:2 [Ge]:1 r |
    r:4 | r:1 [A,C] [CE] r | [Ac]:1 [Gd] A [EG] | [EA]:1 [EAce] [Acea] r |
    r:4 | r:1 [B,E] E r | G:1 E ^D [A,^D] | [G,E]:1 [Begb] [egbe'] r |
    r:1 [Ace] r [Acf] | r:4 | r:1 [Ace] r [Acf] | r:3 [EAc]:1 | [=Gc]:.5 [Gc] [Gc] [Gc] [FB]:1 [FB] | F:2 r | E:1 E E D | [CA]:1 [EAce] [Acea] r |
    r:1 [Ace] r [Acf] | r:4 | r:1 [Ace] r [Acf] | r:3 [EAc]:1 | [=Gc]:.5 [Gc] [Gc] [Gc] [FB]:1 [FB] | F:2 r | E:1 E E D | [CA]:1 [EAce] [Acea] r""",
  L="""r:1 |
    A2:1 [E3A3C4] C3 [E3A3C4] | A2:.5 B2 C3 E3 A3:1 r | [E3C4]:1 [E3C4] [F3C4]:2 | [B3^D4]:2 [E3=D4]:1 r |
    A2:1 [E3A3C4] C3 [E3A3C4] | A2:.5 B2 C3 E3 A3:1 r | [A2A3]:1 [B2B3] [C3C4] [E3D4] | [A3C4]:1 [E2E3] [A1A2] r |
    A2:1 [E3A3C4] C3 [E3A3C4] | B2:.5 C3 E3 G3 B3:1 r | [B2E3]:1 [B2G3] [B2B3] [B1B2] | [E2B2]:1 [E3G3] [E2E3] r |
    A2:1 [E3A3C4] E2 [E3A3C4] | A2:1 [E3A3C4] E2 [E3G3B3D4] | A2:1 [E3A3C4] E2 [E3A3C4] | A2:1 [E3A3C4] [A3C4E4] A2 | ^A2:1 [=G3C4E4] B2 [F3B3D4] | B2:.5 C3 D3 F3 B3:1 D4 | D4:.5 C4 B3 A3 G3:1 [E3G3] | [A2E3A3]:1 [E2E3] [A1A2] r |
    A2:1 [E3A3C4] E2 [E3A3C4] | A2:1 [E3A3C4] E2 [E3G3B3D4] | A2:1 [E3A3C4] E2 [E3A3C4] | A2:1 [E3A3C4] [A3C4E4] A2 | ^A2:1 [=G3C4E4] B2 [F3B3D4] | B2:.5 C3 D3 F3 B3:1 D4 | D4:.5 C4 B3 A3 G3:1 [E3G3] | [A2E3A3]:1 [E2E3] [A1A2] r"""),

 "scarecrow": dict(scan="b10109353", bpm=138, beats=4, key="C", lead="flute", pickup=.5,
  M="""G:.5 | E:1 G c:1.5 _B:.5 | A:1 ^c d c | B:.5 c d e f:1 ^f | g:1 r:2.5 G:.5 |
    c:3 G:.5 E | C:3 E:.5 G | B:.5 c B ^A B c B A | B:3 r:.5 G | B:3 A:.5 F | B,:3 A:.5 B | A:.5 B A B A B A ^G | G:3 r:.5 G |
    A:.5 _B A G F E D E | F:.5 G F E D:1 r:.5 C | B,:.5 C D E F G A B | A:2 G:1 r:.5 G | c:3 G:.5 E | C:2 r:1 c |
    d:.5 e d ^c d e d ^c | d:2.5 r:.5 e d | c:.5 G E F G:1 e:.5 d | c:.5 G E F G:1 A:.5 B | c:1 G:.5 G d:1 e | d:2 c:1 r:.5 g |
    c':3 g:.5 e | c:3 e:.5 g | b:.5 c' b ^a b c' b ^a | b:3 g:1 | b:3 a:.5 f | B:3 a:.5 b | a:.5 b a b a b a ^g | g:3 g:1 |
    a:.5 _b a g f e d e | f:.5 g f e d:1.5 c:.5 | B:.5 c d e f g a b | c':1 g c' r""",
  R="""r:.5 | r:4 | r:1 [GA] [FA] r | r:1 G G [Ad] | [Gd]:1 r [Bfgb] r |
    r:1 [CEGc] [CEGc] [CEGc] | r:1 [CEGc] [CEGc] [CEGc] | r:1 [B,FGB] r [B,FGB] | r:1 [B,FGB] [B,FGB] [B,FGB] | r:1 [B,FGB] [B,FGB] [B,FGB] | r:1 [B,FGB] [B,FGB] [B,FGB] | r:4 | E:3 r:1 |
    r:1 [A,EG] [A,EG] [A,EG] | r:1 [A,DF] [A,DF] [A,DF] | r:1 [B,DF] [B,DF] [B,DF] | r:1 [CEA] [CEG] [CEG] | r:4 | r:4 |
    ^F:2 F | [GB]:2.5 r:1.5 | E:1 r:3 | E:1 r:3 | E:1 E [FG] [FG] | [FGB]:2 [EG]:1 r |
    r:1 [eg]:.5 [eg] [eg]:1 r | r:1 [EG]:.5 [EG] [EG]:1 r | f:2 f | r:1 [fg]:.5 [fg] [fg]:1 G | r:1 [fg]:.5 [fg] [fg]:1 r | r:1 [FG]:.5 [FG] [FG]:1 r | e:2 e | r:1 [ce]:.5 [ce] [ce]:1 r |
    r:4 | r:4 | r:4 | r:1 [Bf] [ceg] r""",
  L="""r:.5 | [C2C3]:1 [E3G3C4] [G3C4E4] r | [F2F3]:1 [E2E3] [D2D3] r | [G2G3]:1 [F2F3] [D2D3] [C2C3] | [B1B2]:1 r [G1G2] r |
    [C2C3]:4 | [C2C3]:4 | [D2D3]:1 r [G2G3] r | [G1G2]:4 | [G1G2]:4 | [G1G2]:4 | [C2C3]:1 [E3G3C4] [E3G3C4] [E3G3C4] | [C2C3]:1 [E3G3C4] [E3G3C4] [E3G3C4] |
    [^C2^C3]:4 | [D2D3]:4 | [G2G3]:4 | [C2C3]:4 | [C2C3]:1 [E3G3C4] [E3G3C4] [E3G3C4] | [C2C3]:1 [E3G3C4] [E3G3C4] [E3G3C4] |
    [A1A2]:1 [D3^F3C4] [D2D3] [D3^F3C4] | [G1G2]:1 [D3G3B3] [G3B3D4] [G3B3F4] | [C2C3]:1 [E3G3C4] [E3G3C4] [E3G3C4] | [C2C3]:1 [E3G3C4] [E3G3C4] [E3G3C4] | [G1G2]:1 [G3C4] [G1G2] [G3B3] | r:1 [G1G2] [C2C3] r |
    [C2C3]:1 [G3C4E4] [G3C4E4] r | [C2C3]:1 [G3C4] [G3C4] r | [D2D3]:1 [G3B3F4] [G1G2] [G3B3F4] | [D2D3]:1 [G3B3F4] [G3B3F4] r | [G1G2]:1 [G3B3F4] [G3B3F4] r | [G1G2]:1 [G3B3] [G3B3] r | [C2C3]:1 [G3C4E4] [G1G2] [G3C4E4] | [C2C3]:1 [G3C4E4] [G3C4E4] r |
    [^C2^C3]:1 [A3E4G4] [A3E4G4] [A3E4G4] | [D2D3]:1 [A3D4F4] [A3D4F4] [A3D4F4] | [G2G3]:1 [G3B3D4F4] [G3B3D4F4] [G3B3D4F4] | [C4E4]:1 [G2G3] [C2C3] r"""),

 "when-you-love": dict(scan="b10109304", bpm=88, beats=4, key="F", lead="violin", pickup=0,
  M="""r:4 | r:3 F:.5 A |
    c:1 c c:.75 =B:.25 c:.75 =B:.25 | B:1 D:2 D:.5 G | B:1 B B:.75 c:.25 B:.75 ^G:.25 | A:.75 F:.25 C:2 C:.75 F:.25 | A:.75 A:.25 B:.75 A:.25 A:1 G:.75 D:.25 | G:.75 G:.25 A:.75 G:.25 G:1 F:.75 A:.25 | c:.75 =B:.25 c:.75 d:.25 c:.75 =B:.25 B:.75 C:.25 | A:1 G F f:.5 a |
    c':1 c' c':.75 =b:.25 c':.75 =b:.25 | b:1 d:2 d:.5 g | b:1 b b:.75 c':.25 b:.75 ^g:.25 | a:.75 f:.25 c:2 c:.75 f:.25 | a:.75 a:.25 b:.75 a:.25 a:1 g:.75 d:.25 | g:.75 g:.25 a:.75 g:.25 g:1 f:.75 a:.25 | c':.75 =b:.25 c':.75 d':.25 c':.75 =b:.25 b:.75 c:.25 | a:1 g f r""",
  R="""r:.5 f f' f f' f f' f | f':3 r:1 |
    [Ec]:.75 [^D=B]:.25 [Ec]:.75 [^D=B]:.25 [Ec]:.75 [^D=B]:.25 [Ec]:.75 [^D=B]:.25 | [DB]:1 D:2 r:1 | [DB]:.75 [^CA]:.25 [DB]:.75 [^CA]:.25 [DB]:.75 [Ec]:.25 [DB]:.75 ^G:.25 | [CFA]:.75 F:.25 C:2 r:1 | ^C:2 [=C^FA]:1 [=B,G]:.75 D:.25 | B,:2 A, | E:2 E | [CEA]:1 [B,EG] [A,CF] r |
    [Ec]:.75 [^D=B]:.25 [Ec]:.75 [^D=B]:.25 [Ec]:.75 [^D=B]:.25 [Ec]:.75 [^D=B]:.25 | [DB]:1 D:2 D:.5 G | [DB]:.75 [^CA]:.25 [DB]:.75 [^CA]:.25 [DB]:.75 [Ec]:.25 [DB]:.75 ^G:.25 | [CFA]:.75 F:.25 C:2 C:.75 F:.25 | [^CA]:.75 A:.25 B:.75 A:.25 [C^FA]:1 [=B,G]:.75 D:.25 | [B,G]:.75 G:.25 A:.75 G:.25 [A,G]:1 F:.75 A:.25 | [Ec]:.75 =B:.25 c:.75 d:.25 [Ec]:.75 =B:.25 B:.75 C:.25 | [CEA]:1 [B,EG] [A,CF] r""",
  L="""[F4B4_d5]:2 [F4A4c5]:1 [F4^G4=B4] | [F4A4c5]:1 F3 F2 r |
    [C2C3]:1 [C3G3B3] [C2C3] [C3G3B3] | [G1G2]:1 [B2D3G3] [D3G3B3] [B2D3G3] | [G1G2]:1 [B2D3G3] [B1B2] [B2D3G3] | [F2F3]:1 [C3F3A3] [F3A3C4] [C3F3A3] | [A1A2]:1 [^C3E3A3] [D2D3] [D3G3] | [C2C3]:1 [C3E3G3] [F2F3] [C3F3A3] | [C2C3]:1 [C3G3B3] [C2C3] [C3G3B3] | [C2C3]:1 [C2C3] [F2F3] r |
    [C2C3]:1 [C3G3B3] [C2C3] [C3G3B3] | [G1G2]:1 [B2D3G3] [D3G3B3] [B2D3G3] | [G1G2]:1 [B2D3G3] [B1B2] [B2D3G3] | [F2F3]:1 [C3F3A3] [F3A3C4] [C3F3A3] | [A1A2]:1 [^C3E3A3] [D2D3] [D3G3] | [C2C3]:1 [C3E3G3] [F2F3] [C3F3A3] | [C2C3]:1 [C3G3B3] [C2C3] [C3G3B3] | [C2C3]:1 [C2C3] [F2F3] r"""),

 "poppy-song": dict(scan="b1028204x", bpm=126, beats=3, key="C", lead="flute", pickup=1, twice=True,
  M="""E:.5 G | c:1 c B | A:.5 B A E G B | A:1 A _A | G:2 E:.5 G | A:.5 G E G A c | e:1 d:2 | A:.5 B d c B A | c:1 G E:.5 G |
    c:1 c B | A:.5 G E G A c | e:1 e d | A:2 A:.5 B | d:.5 c G E G:1 | G:1.5 A:.5 B c | d:1 d e | c:2 B:.5 c | d:1 d e | c:2 B:.5 c | d:1 d g:1.6 | c:2""",
  R="""r:1 | [ce]:1 [ce] [Be] | e:3 | [Ae]:1 [Ae] [_Ae] | [Ge]:2 r:1 | r:3 | ^F:1 F:2 | F:3 | E:1 E r |
    [ce]:1 [ce] [Be] | e:3 | ^F:1 F F | ^F:2 =F:1 | E:3 | D:3 | [FGB]:1 [FGB] [FGB] | [EG]:2 r:1 | [FGB]:1 [FGB] [FGB] | [EG]:2 r:1 | [FGB]:1 [FGB] [FGBd]:1.6 | [EG]:2""",
  L="""r:1 | [C2C3]:1 [E3G3C4] [G3C4E4] | G2:1 [E3G3C4] [G3C4E4] | C3:1 [A3C4E4] [_A3C4E4] | [G2C3]:.5 E4 C4 G3 [E3G3C4]:1 | C3:1 [E3G3C4] [G3C4E4] | [D2D3]:.5 ^F3 A3 B3 C4 ^C4 | [D3D4]:1 B3 G2 | C2:1 [E3G3C4] [E3G3C4] |
    C3:1 [E3G3C4] [E3G3C4] | G2:1 [E3G3C4] [G3C4E4] | A2:.5 B2 C3 ^C3 D3 A2 | D3:1 A2 F2 | G2:1 C3 [E3G3] | B2:1 [F3G3B3] G2 | B2:1 [F3G3B3] G2 | C3:1 [E3G3C4] G2 | B2:1 [F3G3B3] G2 | C3:1 [E3G3C4] G2 | B2:1 [F3G3B3] [G2G3]:1.6 | [C3C4]:2"""),

 "guardian-of-the-gate": dict(scan="b10109365", bpm=108, beats=4, key="C", lead="flute", pickup=0,
  M="""r:4 | r:4 | r:4 | r:3.5 G:.5 | e:.5 e e e e d c e | a:1 e e:2~ | e:.5 d c e d c A e | d:1 A d:2~ | d:.5 A B c d B c d | e:.5 c e a g:2~ | g:.5 c' b a g c d e | d:1 r c:2 |
    c':1.5 c':.5 b:1.5 b:.5 | a:1 e a r:.5 a | b:1 ^f b a | g:2.5 r:.5 g:1 | a:.5 a a a a _b a g | f:.5 f f f f g f e | d:.5 g g g g d d ^d | e:.5 d c A G:1 r:.5 g |
    c':1.5 c':.5 b:1.5 b:.5 | a:1 e a r:.5 a | _b:1 _b a:1.5 g:.5 | f:3 r:.5 e | f:1 d g:1.5 d:.5 | e:1 g c':2.2 c:.5 | e:1 g d:.5 G:1 G:.5 | c:3 r:1 |
    e:.75 a:.25 g:.75 a:.25 e:.75 a:.25 g:.75 a:.25 | e:1 d d:1.5 G:.5 | c:.75 d:.25 e:.75 g:.25 a:.75 g:.25 e:.75 c:.25 | d:.75 e:.25 d:.75 c:.25 B:.75 A:.25 G:.5 r:.25 G:.25 |
    e:.75 a:.25 g:.75 a:.25 e:.75 a:.25 g:.75 a:.25 | e:1 d d:1.5 G:.5 | c:.75 d:.25 e:.75 g:.25 a:.75 g:.25 e:.75 c:.25 | d:1 c c:2""",
  R="""[Gce]:.125 E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E [Gce] E | [EGce]:1 r:3 |
    [Ace]:.125 E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E [Ace] E | [EAce]:1 r:3 | r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | r:1 [FG] E C |
    c':.5 e g c' b e g b | a:.5 c e b a c e a | b:.5 ^f ^d ^f b ^c' [b^d'] a | [ge']:.5 a g ^f e ^d e g | ^c:4 | d:3 r:1 | b:4 | c':3 r:1 |
    c':.5 e g c' b e g b | a:.5 c e b a c e a | _b:.5 a _b g [a^c'] _b a [g^c'] | [fd']:.5 a d' f' a':1 r | [Bf]:.5 d [Be] f B:2 | e:.5 c e g [c^dc']:2.7 | r:1 [EG] [DFGB]:2 | [CEG]:1 [ce]:.5 g [ec']:1 G |
    r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | r:4 | [FB]:1 [EG] [EG]:2""",
  L="""[C2C3]:4 | [C2C3]:1 [C3A3] [C3G3] [C3E3] | [C2C3]:4 | [C2C3]:1 [C3A3] [C3G3] [C3E3] | [C2C3]:1 [C3A3] [C3G3] [C3E3] | [C2C3]:1 [C3A3] [C3G3] [C3E3] | [C2C3]:1 [C3A3] [C3G3] [C3E3] | [D2D3]:1 [D3^F3D4] [D3^F3C4] [D3^F3A3] | [G2G3]:1 [G3E4F4] [G3D4F4] [G3B3F4] | [C3C4]:1 [C4A4] [C4G4] [C4E4] | [C2C3]:1 [C3A3] [C3G3] [C3E3] | [G1G2]:1 [D3F3G3B3] [C2C3] [E3G3] |
    C3:1 [G3C4E4] G2 [G3C4E4] | C3:1 [G3C4E4] G2 [G3C4E4] | ^F2:1 [^F3A3B3^D4] B2 [^F3A3B3^D4] | [E2E3]:1 [G3B3E4] [G3B3E4] [G3B3E4] | [A2A3]:1 [G3A3^C4] [G3A3^C4] [G3A3^C4] | [D2D3]:1 [F3A3D4] [F3A3D4] [F3A3D4] | G2:1 [F3G3B3] [F3G3B3] [F3G3B3] | [C2C3]:1 [E3G3C4] [C2C3] [E3G3C4] |
    C3:1 [G3C4E4] G2 [G3C4E4] | C3:1 [G3C4E4] G2 [G3C4E4] | ^C3:1 [G3A3E4] A2 [G3A3E4] | [D2D3]:1 [F3A3D4] [F3A3D4] r | [G2D3G3]:1 [G2D3G3] [G2D3G3]:2 | [C3G3]:1 [C3G3] [A2^F3]:2.7 | [G2G3]:2 [G1G2] | [C2C3]:1 [G3C4E4] [G3C4E4] r |
    [C4A4]:1 [C4G4] [C4A4] [C4G4] | [G3B3D4F4]:1 [G3B3D4F4] [G3B3D4F4] [G3B3D4F4] | [C4E4]:1 [C4G4] [C4A4] [C4G4] | [A3C4D4^F4]:1 [A3C4D4^F4] [G3B3D4G4]:1.5 r:.5 |
    [C4A4]:1 [C4G4] [C4A4] [C4G4] | [G3B3D4F4]:1 [G3B3D4F4] [G3B3D4F4] [G3B3D4F4] | [C4E4]:1 [C4G4] [C4A4] [C4G4] | [G2G3]:1 [C3C4] [C3C4]:2"""),
}
KEYS = {"C": {}, "F": {"B": -1}, "A": {"F": 1, "C": 1, "G": 1}}
SEMI = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
NOTE = re.compile(r"([_^=]?)([A-Ga-g])(\d|[,']*)")


def pitch(m, key):
    acc, letter, octv = m.groups()
    up = letter.upper()
    if octv.isdigit():
        o = int(octv)
    else:
        o = (5 if letter.islower() else 4) + octv.count("'") - octv.count(",")
    if octv.isdigit() and letter.islower():
        o = int(octv)
    a = {"^": 1, "_": -1, "=": 0}.get(acc, KEYS[key].get(up, 0))
    return 12 * (o + 1) + SEMI[up] + a


def parse(text, key):
    """-> list of bars, each a list of (start, length, [pitches], tied)"""
    bars, dur = [], 1.0
    for bar in text.split("|"):
        t, notes = 0.0, []
        for tok in re.findall(r"\[[^\]]*\](?::[\d.]+)?~?|[^\s\[]+", bar):
            tie = tok.endswith("~")
            body, _, d = tok.rstrip("~").partition(":")
            if d:
                dur = float(d)
            ps = [] if body == "r" else [pitch(m, key) for m in NOTE.finditer(body)]
            if body != "r" and not ps:
                sys.exit(f"cannot read {tok!r}")
            if ps:
                notes.append((t, dur, ps, tie))
            t += dur
        bars.append((round(t, 3), notes))
    return bars


def score(name):
    s = SONGS[name]
    parts = {p: parse(s[p], s["key"]) for p in "MRL"}
    n = {p: len(b) for p, b in parts.items()}
    if len(set(n.values())) != 1:
        sys.exit(f"{name}: bars differ {n}")
    out, t0, starts = {p: [] for p in "MRL"}, 0.0, []
    passes = [0, 1] if s.get("twice") else [0]
    for ps in passes:
        for i in range(n["M"]):
            lens = {p: parts[p][i][0] for p in "MRL"}
            if len(set(lens.values())) != 1:
                sys.exit(f"{name}: bar {i}: lengths differ {lens}")
            L = lens["M"]
            want = s["pickup"] if (i == 0 and s["pickup"]) else s["beats"]
            if abs(L - want) > .01:
                last = i == n["M"] - 1
                if not (L > want and L - want < 1 or last):   # a held note, or a short last bar
                    sys.exit(f"{name}: bar {i} is {L} beats, not {want}")
            starts.append((t0, want == s["beats"], ps))
            for p in "MRL":
                for a, d, ns, tie in parts[p][i][1]:
                    o = out[p]
                    if o and o[-1][3] and o[-1][2] == ns:
                        o[-1] = (o[-1][0], o[-1][1] + d, ns, tie, ps)
                    else:
                        o.append((t0 + a, d, ns, tie, ps))
            t0 += L
    return out, starts, t0


def render(name, vsco, outdir):
    import numpy as np, soundfile as sf
    from scipy.signal import resample_poly, fftconvolve, butter, sosfilt
    SR, rng, s = 44100, np.random.RandomState(7), SONGS[name]
    parts, starts, total = score(name)

    def load(p):
        x, sr = sf.read(p)
        x = x.mean(1) if x.ndim > 1 else x
        if sr != SR:
            x = resample_poly(x, SR, sr)
        i = int(np.argmax(np.abs(x) > .02 * np.abs(x).max()))
        return x[max(0, i - 100):]
    raw = {}

    def tone(files, midi):
        root = min(files, key=lambda r: abs(r - midi))
        k = (files[root], midi)
        if k not in raw:
            y = load(files[root])[:SR * 7]
            raw[k] = resample_poly(y, 1000, int(round(1000 * 2 ** ((midi - root) / 12))))
        return raw[k]
    piano = {d: {21 + 2 * int(p[-7:-4]): p for p in glob.glob(f"{vsco}/Keys/Upright Piano/Player_dyn{d}_rr1_*.wav")} for d in (1, 2, 3)}
    nn = lambda q: 12 * (int(q[1]) + 1) + SEMI[q[0]]
    if s["lead"] == "flute":     # the flute files are named an octave low
        lead = {nn(re.search(r"susNV_([A-G]\d)", p).group(1)) + 12: p for p in glob.glob(f"{vsco}/Woodwinds/Flute/susNV/*_v1_1.wav")}
    else:
        lead = {nn(re.search(r"ArcoVib_([A-G]\d)", p).group(1)): p for p in glob.glob(f"{vsco}/Strings/Solo Violin/Arco Vib/*_p.wav")}
    beat = 60 / s["bpm"]
    end = total
    when = lambda q: q * beat + (max(0, q - (end - s["beats"])) ** 2) * beat * .05   # ease into the last bar
    size = int((when(end) + 4) * SR)
    bus = {"p": np.zeros(size), "m": np.zeros(size)}

    def put(b, x, t):
        i = int(max(0, t) * SR)
        n = min(len(x), size - i)
        b[i:i + n] += x[:n]
    down = {round(a, 3) for a, full, _ in starts if full}
    for part, gain in (("R", .50), ("L", .62), ("M", .34)):       # the piano also doubles the tune, softly
        for a, d, ns, _, ps in parts[part]:
            t = when(a) + rng.normal(0, .004)
            g = gain * (1.12 if round(a, 3) in down else .94) * (1 + rng.normal(0, .04)) / max(1, len(ns)) ** .35
            hold = max(.18, (when(a + d) - when(a)) * (.80 if part != "M" else .95))
            for k, midi in enumerate(ns):
                x = tone(piano[2], midi)[:int((hold + .25) * SR)].copy()
                r = min(len(x), int(.25 * SR))
                x[-r:] *= np.linspace(1, 0, r) ** 1.5
                peak = np.abs(tone(piano[2], midi)[:SR]).max()
                put(bus["p"], x / peak * g, t + k * .003)
    for a, d, ns, _, ps in parts["M"]:
        t = when(a) + rng.normal(0, .005)
        dur = (when(a + d) - when(a)) * .97
        x = tone(lead, ns[0])
        x = x[int(.02 * SR):int((.02 + dur + .06) * SR)].copy()
        ref = np.sqrt((tone(lead, ns[0])[int(.1 * SR):int(.8 * SR)] ** 2).mean()) + 1e-9
        k = min(len(x), int((.025 if s["lead"] == "flute" else .035) * SR))
        x[:k] *= np.linspace(0, 1, k)
        r = min(len(x), int(.07 * SR))
        x[-r:] *= np.linspace(1, 0, r)
        put(bus["m"], x / ref * .13 * (1.05 if round(a, 3) in down else .95), t)
    mix = bus["p"] + bus["m"] * .9
    ir = rng.randn(int(1.2 * SR)) * np.exp(-np.linspace(0, 7, int(1.2 * SR)))
    ir = sosfilt(butter(2, 3800, "low", fs=SR, output="sos"), ir)
    wet = fftconvolve(mix, ir)[:size]
    wet *= .22 * np.abs(mix).max() / np.abs(wet).max()
    left = mix + wet + .12 * bus["p"] - .06 * bus["m"]
    right = mix + np.roll(wet, 400) - .10 * bus["p"] + .08 * bus["m"]
    st = np.stack([left, right], 1)
    st *= .85 / np.abs(st).max()
    last = np.where(np.abs(st[:, 0]) > 6e-4)[0][-1]
    st = st[:last + SR // 4]
    f = SR
    st[-f:] *= np.linspace(1, 0, f)[:, None]
    os.makedirs(outdir, exist_ok=True)
    wav = f"{outdir}/{name}.wav"
    sf.write(wav, st, SR)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-af", "loudnorm=I=-18:TP=-1.5", "-ar", "44100", "-b:a", "160k",
                    "-metadata", f"title={name}", f"{outdir}/{name}.mp3"], check=True)
    print(name, round(len(st) / SR, 1), "s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("songs", nargs="*")
    ap.add_argument("--vsco")
    ap.add_argument("--out", default="music-out")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    for n in a.songs or SONGS:
        if a.check or not a.vsco:
            _, st, tot = score(n)
            print(n, len(st), "bars,", round(tot * 60 / SONGS[n]["bpm"]), "s")
        else:
            render(n, a.vsco, a.out)
