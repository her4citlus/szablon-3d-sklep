"""Przykladowe produkty do szablonu sklepu z wydrukami 3D: modele GLB + "zdjecia" produktowe.

Kazdy produkt jest budowany proceduralnie (bpy/bmesh) w milimetrach, na koncu skalowany do metrow
(1 jednostka = 1 m), laczony w jeden obiekt z jednym materialem "filament" i eksportowany do GLB.
Potem material dostaje (tylko do renderu) bump z liniami warstw druku i powstaja zdjecia WebP:
    <slug>--<kolorId>-1.webp   ujecie 1 w kazdym kolorze produktu (kolory i heksy z dane/sklep.json)
    <slug>-1.webp              kopia ujecia 1 w kolorze domyslnym (pierwszy kolor produktu)
    <slug>-2.webp              ujecie 2, tylko w kolorze domyslnym
Kadr obejmuje obiekt i jego cien; przezroczystosc cienia wygasa w waskim pasie przy krawedziach.

Uruchomienie (z katalogu szablon-sklep-3d):
    blender --background --factory-startup --python narzedzia/modele_demo.py -- [slug ...] [opcje]

Opcje:
    --bez-renderu    tylko modele GLB
    --szybko         render probny 500 px / 16 probek do narzedzia/_robocze/szybko
    --tylko-arkusz   nic nie buduje, tylko sklada arkusze poglądowe z istniejacych zdjec
    --kolory=a,b     renderuje tylko te kolory (ujecie 2 tylko, gdy jest wsrod nich kolor domyslny)
    --tylko-domyslny renderuje tylko kolor domyslny kazdego produktu (oba ujecia)
    --ujecia=2       renderuje tylko wskazane ujecia (numery po przecinku)
Bez slugow przebudowuje wszystkie produkty.
"""
import bmesh
import bpy
import contextlib
import json
import math
import os
import random
import shutil
import sys
import time
import traceback

import numpy as np
from mathutils import Vector

# --------------------------------------------------------------------------- sciezki i stale
KATALOG = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KAT_MODELE = os.path.join(KATALOG, "assets", "modele")
KAT_ZDJECIA = os.path.join(KATALOG, "assets", "zdjecia")
KAT_ROBOCZE = os.path.join(KATALOG, "narzedzia", "_robocze")
PLIK_DANYCH = os.path.join(KATALOG, "dane", "sklep.json")

MM = 0.001                      # budujemy w mm, eksport w metrach
OKRES_WARSTW_MM = 0.30         # wysokosc warstwy FDM w bumpie
ROZDZIELCZOSC = 1000
PROBKI = 64
# Tla kafli ze zdjeciami w witrynie (token --kafel z docs/KIERUNEK.md), motyw jasny i nocny.
TLO_JASNE = "#E8E5DA"
TLO_CIEMNE = "#161B25"

# Kadr: obiekt + cien zajmuje najwyzej WYPELNIENIE_Z_CIENIEM kadru; zasieg cienia (alfa > PROG_CIENIA)
# mierzy probny render w szerokim kadrze. Reszta przezroczystosci (najslabszy ogon polcienia, szum
# lapacza) wygasa do zera w pasie PAS_ZANIKU przy krawedziach, wiec na kaflu nie widac granicy zdjecia.
WYPELNIENIE_Z_CIENIEM = 0.88
PROG_CIENIA = 0.06
PROBA_CIENIA_WYPELNIENIE = 0.30
PROBA_CIENIA_PX = 240
PAS_ZANIKU = 0.06
PODLOGA_ALFY = 0.04

# Swiatlo: docelowe natezenie (wzgledne) w srodku obiektu.
E_KLUCZ = 3.0
E_WYPELNIENIE = 0.75
E_KONTRA = 2.0
SWIAT = 0.22

TAU = 2.0 * math.pi


def log(*a):
    print("[modele_demo]", *a, flush=True)


# --------------------------------------------------------------------------- kolory
def hex_na_srgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def srgb_na_liniowe(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


# --------------------------------------------------------------------------- narzedzia siatki
def obiekt_z_bm(bm, nazwa):
    me = bpy.data.meshes.new(nazwa)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nazwa, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def zastosuj_modyfikatory(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    nowa = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    stara = ob.data
    ob.modifiers.clear()
    ob.data = nowa
    bpy.data.meshes.remove(stara)
    return ob


def fazuj(ob, szer, segm=3, kat=30.0):
    m = ob.modifiers.new("fazka", "BEVEL")
    m.width = szer
    m.segments = segm
    m.limit_method = "ANGLE"
    m.angle_limit = math.radians(kat)
    m.profile = 0.5
    m.use_clamp_overlap = True
    return zastosuj_modyfikatory(ob)


def pogrub(ob, grubosc):
    """Scianka do srodka (normalne musza patrzec na zewnatrz)."""
    m = ob.modifiers.new("scianka", "SOLIDIFY")
    m.thickness = grubosc
    m.offset = -1.0
    m.use_even_offset = True
    m.use_quality_normals = True
    m.use_rim = True
    return zastosuj_modyfikatory(ob)


def odejmij(ob, ciecie):
    m = ob.modifiers.new("ciecie", "BOOLEAN")
    m.operation = "DIFFERENCE"
    m.solver = "EXACT"
    m.object = ciecie
    zastosuj_modyfikatory(ob)
    bpy.data.objects.remove(ciecie)
    return ob


def na_zewnatrz(bm, srodek):
    """Dla siatek otwartych: odwraca wszystkie sciany, jesli wiekszosc patrzy do srodka."""
    bm.normal_update()
    s = sum(f.normal.dot(f.calc_center_median() - srodek) * f.calc_area() for f in bm.faces)
    if s < 0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))


def pierscienie(bm, ringi, zamkniete=True):
    """Quady miedzy kolejnymi pierscieniami punktow (rosnacy kat = CCW, kolejne = wyzej)."""
    vs = [[bm.verts.new(p) for p in r] for r in ringi]
    n = len(vs[0])
    for a, b in zip(vs[:-1], vs[1:]):
        for i in range(n if zamkniete else n - 1):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    return vs


def toczenie(profil, n, rot=0.0, petla=False, modul=None):
    """Bryla obrotowa. profil: lista (r, z); r == 0 to punkt na osi.
    petla=True laczy ostatni punkt z pierwszym (profil nie dotyka osi).
    modul(indeks_profilu, j) -> mnoznik promienia (radelkowanie)."""
    bm = bmesh.new()
    kol = []
    for ip, (r, z) in enumerate(profil):
        if r < 1e-9:
            v = bm.verts.new((0.0, 0.0, z))
            kol.append([v] * n)
            continue
        ring = []
        for j in range(n):
            th = rot + TAU * j / n
            rr = r * (modul(ip, j) if modul else 1.0)
            ring.append(bm.verts.new((rr * math.cos(th), rr * math.sin(th), z)))
        kol.append(ring)
    pary = list(zip(range(len(kol) - 1), range(1, len(kol))))
    if petla:
        pary.append((len(kol) - 1, 0))
    for a, b in pary:
        for j in range(n):
            k = (j + 1) % n
            quad = [kol[a][j], kol[a][k], kol[b][k], kol[b][j]]
            uniq = []
            for v in quad:
                if not uniq or uniq[-1] is not v:
                    uniq.append(v)
            if len(uniq) > 1 and uniq[0] is uniq[-1]:
                uniq.pop()
            if len(uniq) >= 3:
                bm.faces.new(uniq)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return bm


def wyciagnij(pts2d, a0, a1, mapuj):
    """Wyciaga zamkniety wielokat 2D wzdluz osi; mapuj(u, v, w) -> (x, y, z)."""
    bm = bmesh.new()
    va = [bm.verts.new(mapuj(u, v, a0)) for u, v in pts2d]
    vb = [bm.verts.new(mapuj(u, v, a1)) for u, v in pts2d]
    n = len(pts2d)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((va[i], va[j], vb[j], vb[i]))
    bm.faces.new(list(reversed(va)))
    bm.faces.new(vb)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return bm


def zaokr_prostokat(w, h, r, seg=5):
    r = max(0.01, min(r, w / 2 - 0.01, h / 2 - 0.01))
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90),
                       (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for k in range(seg + 1):
            a = math.radians(a0 + 90.0 * k / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def zaokraglij_wielokat(pts, promienie, seg=6):
    """Zaokragla kazdy naroznik wielokata 2D lukiem (dziala dla naroznikow wypuklych i wkleslych)."""
    out = []
    n = len(pts)
    for i in range(n):
        p = Vector(pts[i])
        a = Vector(pts[i - 1]) - p
        b = Vector(pts[(i + 1) % n]) - p
        la, lb = a.length, b.length
        a.normalize()
        b.normalize()
        kat = math.acos(max(-1.0, min(1.0, a.dot(b))))
        r = promienie[i]
        if r <= 0 or kat > math.pi - 1e-3:
            out.append(tuple(p))
            continue
        d = r / math.tan(kat / 2)
        dmax = 0.45 * min(la, lb)
        if d > dmax:
            d = dmax
            r = d * math.tan(kat / 2)
        t1 = p + a * d
        t2 = p + b * d
        dw = (a + b).normalized()
        c = p + dw * (r / math.sin(kat / 2))
        f1 = math.atan2(t1.y - c.y, t1.x - c.x)
        f2 = math.atan2(t2.y - c.y, t2.x - c.x)
        df = (f2 - f1 + math.pi) % TAU - math.pi
        for k in range(seg + 1):
            f = f1 + df * k / seg
            out.append((c.x + r * math.cos(f), c.y + r * math.sin(f)))
    return out


def zamiatanie(sciezka, boczny, profil_t, czapki=True):
    """Przekroj profil_t(t) -> [(u, v)] przesuwany wzdluz plaskiej sciezki; boczny = normalna plaszczyzny."""
    ringi = []
    n = len(sciezka)
    for i, p in enumerate(sciezka):
        t_ = (sciezka[min(i + 1, n - 1)] - sciezka[max(i - 1, 0)]).normalized()
        nn = boczny.cross(t_).normalized()
        s = t_.cross(nn)
        ringi.append([p + s * u + nn * v for u, v in profil_t(i / (n - 1))])
    bm = bmesh.new()
    vs = pierscienie(bm, ringi)
    if czapki:
        bm.faces.new(vs[0])
        bm.faces.new(list(reversed(vs[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return bm


def przesun_bm(bm, dx, dy, dz):
    bmesh.ops.translate(bm, vec=(dx, dy, dz), verts=list(bm.verts))
    return bm


def catmull(ctrl, t):
    ts = [c[0] for c in ctrl]
    vs = [c[1] for c in ctrl]
    i = max(0, min(len(ts) - 2, next((k for k in range(len(ts) - 1) if t <= ts[k + 1]), len(ts) - 2)))
    p0, p1, p2 = vs[max(i - 1, 0)], vs[i], vs[i + 1]
    p3 = vs[min(i + 2, len(vs) - 1)]
    u = (t - ts[i]) / (ts[i + 1] - ts[i])
    return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u
                  + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)


# --------------------------------------------------------------------------- produkty (mm)
def buduj_wazon():
    wys, n, nr, amp, platki = 180.0, 144, 50, 0.06, 12
    ctrl = [(0.0, 31.0), (0.12, 36.5), (0.38, 41.5), (0.62, 39.0), (0.84, 32.5), (1.0, 34.0)]
    ringi = []
    for k in range(nr):
        t = k / (nr - 1)
        prom = catmull(ctrl, t)
        skret = (math.pi / 2) * t
        ring = []
        for j in range(n):
            th = TAU * j / n
            r = prom * (1 + amp * math.cos(platki * th))
            ring.append(Vector((r * math.cos(th + skret), r * math.sin(th + skret), wys * t)))
        ringi.append(ring)
    bm = bmesh.new()
    vs = pierscienie(bm, ringi)
    c = bm.verts.new((0, 0, 0))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((vs[0][j], vs[0][i], c))
    na_zewnatrz(bm, Vector((0, 0, wys / 2)))
    ob = obiekt_z_bm(bm, "wazon")
    pogrub(ob, 2.0)
    fazuj(ob, 0.6, 3, 60)
    return [ob]


def buduj_doniczke():
    rnd = random.Random(7)
    zs = [0.0, 23.0, 48.0, 73.0, 95.0]
    rs = [44.0, 47.5, 51.0, 54.0, 55.0]
    n = 10
    ringi = []
    for k, (z, r) in enumerate(zip(zs, rs)):
        wew = 0 < k < len(zs) - 1
        ring = []
        for j in range(n):
            th = TAU * j / n + k * math.pi / n
            rr = r * (1 + (rnd.uniform(-0.035, 0.035) if wew else 0))
            zz = z + (rnd.uniform(-1.5, 1.5) if wew else 0)
            ring.append(bm_v(rr, th, zz))
        ringi.append(ring)
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in ringi]
    for a, b in zip(vs[:-1], vs[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[i]))
            bm.faces.new((b[i], a[j], b[j]))
    bm.faces.new(list(reversed(vs[0])))
    na_zewnatrz(bm, Vector((0, 0, 47)))
    ob = obiekt_z_bm(bm, "doniczka")
    pogrub(ob, 2.4)
    fazuj(ob, 0.6, 1, 65)
    return [ob]


def bm_v(r, th, z):
    return Vector((r * math.cos(th), r * math.sin(th), z))


def buduj_organizer():
    plaskie = 38.0                       # rozstaw scianek zewnetrznych komorki
    R = (plaskie / 2) / math.cos(math.pi / 6)
    rozstaw = plaskie - 1.0              # 1 mm zakladki: wspolna scianka 3 mm
    wysokosci = [110.0, 95.0, 80.0, 64.0, 60.0, 72.0, 88.0]
    srodki = [(0.0, 0.0)] + [(rozstaw * math.cos(k * math.pi / 3), rozstaw * math.sin(k * math.pi / 3))
                             for k in range(6)]
    obs = []
    for (cx, cy), h in zip(srodki, wysokosci):
        bm = bmesh.new()
        rot = math.pi / 6
        dol = [bm.verts.new((cx + R * math.cos(rot + k * math.pi / 3), cy + R * math.sin(rot + k * math.pi / 3), 0))
               for k in range(6)]
        gora = [bm.verts.new((v.co.x, v.co.y, h)) for v in dol]
        for k in range(6):
            j = (k + 1) % 6
            bm.faces.new((dol[k], dol[j], gora[j], gora[k]))
        bm.faces.new(list(reversed(dol)))
        na_zewnatrz(bm, Vector((cx, cy, h / 2)))
        ob = obiekt_z_bm(bm, "komorka")
        pogrub(ob, 2.0)
        fazuj(ob, 0.7, 3, 30)
        obs.append(ob)
    return obs


def buduj_stojak():
    # podstawa
    luk = [(56.5 + 3.5 * math.cos(math.radians(a)), 8.5 + 3.5 * math.sin(math.radians(a))) for a in range(0, 91, 15)]
    profil = [(0, 0), (58.5, 0), (60, 1.5)] + luk + [(0, 12)]
    podstawa = obiekt_z_bm(toczenie(profil, 128), "podstawa")

    # slupek: jeden lagodny luk do tylu (+Y), bez punktow przegiecia
    sciezka = []
    for i in range(90):
        t = i / 89
        sciezka.append(Vector((0.0, 24.0 * math.sin(math.pi * t), 8.0 + 224.0 * t)))

    def przekroj(t):
        s = 1 + 0.6 * max(0.0, 1 - t / 0.14) ** 2 + 0.3 * max(0.0, 1 - (1 - t) / 0.10) ** 2
        return zaokr_prostokat(34 * s, 15 * s, 6.5 * s, 5)

    slupek = obiekt_z_bm(zamiatanie(sciezka, Vector((1, 0, 0)), przekroj), "slupek")

    # siodlo: luk w plaszczyznie XZ, przekroj 52 (Y) x 11
    prom, zc = 85.0, 150.0
    fmax = math.asin(48.0 / prom)
    luk_s = [Vector((prom * math.sin(f), 0, zc + prom * math.cos(f)))
             for f in np.linspace(-fmax, fmax, 50)]
    siodlo = obiekt_z_bm(zamiatanie(luk_s, Vector((0, 1, 0)), lambda t: zaokr_prostokat(52, 11, 5, 5)), "siodlo")
    fazuj(siodlo, 2.8, 4, 40)
    return [podstawa, slupek, siodlo]


def buduj_podstawke():
    s65, c65 = math.sin(math.radians(65)), math.cos(math.radians(65))
    p4 = Vector((-22.0, 7.0))
    p5 = p4 + Vector((c65, s65)) * 95.0
    p6 = p5 + Vector((s65, -c65)) * 7.0
    t = (p6.y - 6.0) / s65
    p7 = p6 - Vector((c65, s65)) * t
    pts = [(-38, 0), (-38, 14), (-33, 14), (-33, 7), tuple(p4), tuple(p5), tuple(p6), tuple(p7), (40, 6), (40, 0)]
    prom = [2.0, 2.0, 1.5, 1.5, 3.0, 3.3, 3.3, 6.0, 2.5, 2.0]
    profil = zaokraglij_wielokat(pts, prom, 6)
    bm = wyciagnij(profil, -40.0, 40.0, lambda u, v, w: (w, u, v))
    ob = obiekt_z_bm(bm, "podstawka")
    fazuj(ob, 0.8, 3, 40)
    # wyciecie na kabel: korytko w polce i przelot przez prog
    u_ksztalt = [(-6.5, 40.0)] + [(6.5 * math.cos(a), 9.5 + 6.5 * math.sin(a))
                                  for a in np.linspace(math.pi, 2 * math.pi, 13)] + [(6.5, 40.0)]
    u_ksztalt = list(reversed(u_ksztalt))
    ciecie = obiekt_z_bm(wyciagnij(u_ksztalt, -45.0, -24.0, lambda u, v, w: (u, w, v)), "ciecie")
    odejmij(ob, ciecie)
    return [ob]


def buduj_brelok():
    R = 22.5
    plytka = obiekt_z_bm(toczenie([(0, 0), (R, 0), (R, 4), (0, 4)], 6, rot=math.pi / 2), "plytka")
    otwor = toczenie([(0, -2), (2.4, -2), (2.4, 7), (0, 7)], 40)
    przesun_bm(otwor, 0, 18.3, 0)
    odejmij(plytka, obiekt_z_bm(otwor, "otwor"))
    fazuj(plytka, 0.6, 3, 30)
    obs = [plytka]
    for rout, rin in ((13.8, 12.2), (9.4, 7.8), (5.0, 3.4)):
        bm = toczenie([(rin, 3.4), (rout, 3.4), (rout, 4.8), (rin, 4.8)], 6, rot=math.pi / 2, petla=True)
        ob = obiekt_z_bm(bm, "pierscien")
        fazuj(ob, 0.3, 3, 30)
        obs.append(ob)
    kropka = obiekt_z_bm(toczenie([(0, 3.4), (1.6, 3.4), (1.6, 4.8), (0, 4.8)], 6, rot=math.pi / 2), "kropka")
    fazuj(kropka, 0.3, 3, 30)
    obs.append(kropka)
    return obs


def podkladka_bm():
    """Jedna podkladka: plytka z rantem + wypukle plytki plastra miodu."""
    rot = math.pi / 6
    korpus = obiekt_z_bm(toczenie([(0, 2.4), (46, 2.4), (46, 4.0), (50, 4.0), (50, 0), (0, 0)], 6, rot=rot), "korpus")
    fazuj(korpus, 0.5, 3, 30)
    # plaster miodu
    p = 10.5
    r_kom = (9.0 / 2) / math.cos(math.pi / 6)
    granica = 46 * math.cos(math.pi / 6) - 1.6
    normalne = [Vector((math.cos(k * math.pi / 3), math.sin(k * math.pi / 3))) for k in range(6)]
    bm = bmesh.new()
    for i in range(-9, 10):
        for j in range(-9, 10):
            c = Vector((p * (i + j * 0.5), p * j * math.sqrt(3) / 2))
            wierz = [c + Vector((r_kom * math.cos(rot + k * math.pi / 3), r_kom * math.sin(rot + k * math.pi / 3)))
                     for k in range(6)]
            if any(w.dot(nn) > granica for w in wierz for nn in normalne):
                continue
            d = [bm.verts.new((w.x, w.y, 2.0)) for w in wierz]
            g = [bm.verts.new((w.x, w.y, 3.2)) for w in wierz]
            for k in range(6):
                m = (k + 1) % 6
                bm.faces.new((d[k], d[m], g[m], g[k]))
            bm.faces.new(g)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    na_zewnatrz(bm, Vector((0, 0, 0)))
    plaster = obiekt_z_bm(bm, "plaster")
    fazuj(plaster, 0.35, 1, 30)
    return [korpus, plaster]


def buduj_podkladki():
    baza = podkladka_bm()
    bm = bmesh.new()
    for ob in baza:
        bm.from_mesh(ob.data)
        bpy.data.objects.remove(ob)
    jedna = obiekt_z_bm(bm, "podkladka")
    obs = []
    uklad = [(0.0, 0.0, 0.0), (4.0, -3.0, 8.0), (7.0, -1.0, 17.0), (9.5, -5.0, 24.0)]
    for i, (dx, dy, kat) in enumerate(uklad):
        ob = bpy.data.objects.new("podkladka%d" % i, jedna.data.copy())
        bpy.context.scene.collection.objects.link(ob)
        ob.location = (dx, dy, i * 4.05)
        ob.rotation_euler = (0, 0, math.radians(kat))
        obs.append(ob)
    bpy.data.objects.remove(jedna)
    bpy.context.view_layer.update()
    return obs


def buduj_pudelko():
    korpus = [(0, 0), (32.3, 0), (34, 1.7), (34, 38.8), (33.2, 40), (31, 40), (31, 44.5), (0, 44.5)]
    ob_k = obiekt_z_bm(toczenie(korpus, 160), "korpus")
    pokrywka = [(0, 59.4), (26, 59.4), (26.6, 60), (33.8, 60), (35, 58.8), (35, 42.2), (34, 41),
                (32, 41), (32, 45.5), (0, 45.5)]
    ZEW = {4, 5}

    def radelko(ip, j):
        return 1 - 0.9 / 35.0 if (ip in ZEW and j % 4 in (2, 3)) else 1.0

    ob_p = obiekt_z_bm(toczenie(pokrywka, 192, modul=radelko), "pokrywka")
    return [ob_k, ob_p]


# Kolory produktow nie sa tu wpisane: zrodlem prawdy jest dane/sklep.json (patrz kolory_produktu).
PRODUKTY = {
    "wazon-spirala": dict(buduj=buduj_wazon, plaskie=False, kat=60,
                          ujecia=[(-35, 18, 0.70), (-10, 58, 0.74)]),
    "doniczka-lowpoly": dict(buduj=buduj_doniczke, plaskie=True, kat=0,
                             ujecia=[(-35, 20, 0.70), (-15, 55, 0.74)]),
    "organizer-plaster": dict(buduj=buduj_organizer, plaskie=False, kat=35,
                              ujecia=[(-35, 28, 0.70), (15, 62, 0.74)]),
    "stojak-sluchawki": dict(buduj=buduj_stojak, plaskie=False, kat=35,
                             ujecia=[(-38, 14, 0.70), (-65, 12, 0.74)]),
    "podstawka-telefon": dict(buduj=buduj_podstawke, plaskie=False, kat=35,
                              ujecia=[(-40, 18, 0.70), (-72, 14, 0.74)]),
    "brelok-hex": dict(buduj=buduj_brelok, plaskie=False, kat=35,
                       ujecia=[(-30, 38, 0.70), (-10, 72, 0.76)]),
    "podkladki-hex": dict(buduj=buduj_podkladki, plaskie=False, kat=35,
                          ujecia=[(-30, 32, 0.70), (20, 60, 0.74)]),
    "pudelko-zakrecane": dict(buduj=buduj_pudelko, plaskie=False, kat=35,
                              ujecia=[(-30, 20, 0.70), (-10, 6, 0.76)]),
}


def wczytaj_kolory():
    """{slug: [(kolorId, hex), ...]} z dane/sklep.json; pierwszy kolor produktu jest domyslny."""
    with open(PLIK_DANYCH, encoding="utf-8") as f:
        dane = json.load(f)
    heksy = {fil["id"]: fil["hex"] for fil in dane["filamenty"]}
    wynik = {}
    for p in dane["produkty"]:
        nieznane = [k for k in p["kolory"] if k not in heksy]
        if nieznane or not p["kolory"]:
            raise ValueError("dane/sklep.json: produkt %s ma zle kolory %s" % (p["slug"], nieznane or "[]"))
        wynik[p["slug"]] = [(k, heksy[k]) for k in p["kolory"]]
    brak = sorted(set(PRODUKTY) - set(wynik))
    if brak:
        raise ValueError("dane/sklep.json: brak produktow %s" % brak)
    return wynik


def plik_zdjecia(slug, nr, kolor_id=None):
    return "%s--%s-%d.webp" % (slug, kolor_id, nr) if kolor_id else "%s-%d.webp" % (slug, nr)


# --------------------------------------------------------------------------- scalanie, material, eksport
def scal(obiekty, nazwa, plaskie, kat):
    bm = bmesh.new()
    for ob in obiekty:
        me = ob.data.copy()
        me.transform(ob.matrix_world)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        bpy.data.objects.remove(ob)
    bmesh.ops.scale(bm, vec=(MM, MM, MM), verts=list(bm.verts))
    co = np.array([v.co[:] for v in bm.verts])
    mn, mx = co.min(0), co.max(0)
    przesun_bm(bm, -(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(nazwa)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nazwa, me)
    bpy.context.scene.collection.objects.link(ob)
    if plaskie:
        me.shade_flat()
    else:
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(kat))
        m = ob.modifiers.new("normalne", "WEIGHTED_NORMAL")
        m.mode = "FACE_AREA"
        m.weight = 50
        m.keep_sharp = True
        zastosuj_modyfikatory(ob)
    return ob


def material_filament(kolor_hex):
    mat = bpy.data.materials.new("filament")
    if mat.node_tree is None:           # starsze wersje Blendera
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        wyj = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None) or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], wyj.inputs["Surface"])
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.5
    ustaw_kolor(mat, kolor_hex)
    return mat


def ustaw_kolor(mat, kolor_hex):
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    lin = [srgb_na_liniowe(c) for c in hex_na_srgb(kolor_hex)]
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    mat.diffuse_color = (*lin, 1.0)


def eksport_glb(ob, sciezka):
    for o in bpy.context.scene.objects:
        o.select_set(o == ob)
    bpy.context.view_layer.objects.active = ob
    chce = dict(filepath=sciezka, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
                export_texcoords=False, export_normals=True, export_tangents=False, export_materials="EXPORT",
                export_cameras=False, export_lights=False, export_extras=False, export_animations=False,
                export_skins=False, export_morph=False)
    dostepne = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    bpy.ops.export_scene.gltf(**{k: v for k, v in chce.items() if k in dostepne})


def dodaj_warstwy(mat):
    """Bump z liniami warstw (tylko render). Zwraca wezel Bump, zeby stroic sile per ujecie."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = TAU / (OKRES_WARSTW_MM * MM)
    sin = nt.nodes.new("ShaderNodeMath")
    sin.operation = "SINE"
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Distance"].default_value = 0.18 * OKRES_WARSTW_MM * MM / TAU
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], mul.inputs[0])
    nt.links.new(mul.outputs["Value"], sin.inputs[0])
    nt.links.new(sin.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return bump


# --------------------------------------------------------------------------- scena renderu
def ustaw_render(szybko):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.device = "CPU"
    cy.samples = 16 if szybko else PROBKI
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.02
    cy.max_bounces = 6
    cy.diffuse_bounces = 3
    cy.glossy_bounces = 2
    cy.transmission_bounces = 0
    cy.volume_bounces = 0
    cy.transparent_max_bounces = 2
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    cy.use_denoising = True
    cy.denoiser = "OPENIMAGEDENOISE"
    if hasattr(cy, "denoising_use_gpu"):
        cy.denoising_use_gpu = False
    sc.render.threads_mode = "FIXED"
    sc.render.threads = max(1, (os.cpu_count() or 2) // 2)
    roz = 500 if szybko else ROZDZIELCZOSC
    sc.render.resolution_x = roz
    sc.render.resolution_y = roz
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"
    try:
        sc.view_settings.look = "None"
    except TypeError:
        pass
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    im = sc.render.image_settings
    im.file_format = "WEBP"
    im.color_mode = "RGBA"
    im.quality = 88

    swiat = bpy.data.worlds.new("swiat")
    sc.world = swiat
    try:
        swiat.use_nodes = True
    except (AttributeError, TypeError):
        pass
    tlo = next((n for n in swiat.node_tree.nodes if n.type == "BACKGROUND"), None)
    if tlo is None:
        tlo = swiat.node_tree.nodes.new("ShaderNodeBackground")
        wyj = next((n for n in swiat.node_tree.nodes if n.type == "OUTPUT_WORLD"), None) \
            or swiat.node_tree.nodes.new("ShaderNodeOutputWorld")
        swiat.node_tree.links.new(tlo.outputs["Background"], wyj.inputs["Surface"])
    tlo.inputs["Color"].default_value = (1, 1, 1, 1)
    tlo.inputs["Strength"].default_value = SWIAT


def dodaj_lapacz_cienia(rozmiar):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=rozmiar)
    ob = obiekt_z_bm(bm, "lapacz_cienia")
    ob.is_shadow_catcher = True
    return ob


def kierunek(az, el):
    az, el = math.radians(az), math.radians(el)
    return Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))


def swiatlo(nazwa, cel, az, el, odl, rozmiar, natezenie, cien=True):
    li = bpy.data.lights.new(nazwa, "AREA")
    li.shape = "DISK"
    li.size = rozmiar
    li.energy = natezenie * math.pi * odl * odl
    li.use_shadow = cien
    ob = bpy.data.objects.new(nazwa, li)
    bpy.context.scene.collection.objects.link(ob)
    k = kierunek(az, el)
    ob.location = cel + k * odl
    ob.rotation_euler = (-k).to_track_quat("-Z", "Y").to_euler()
    return ob


def zmierz_cien(kam, ob, coords, cel, prom, az, el):
    """Zasieg cienia na podlozu, zmierzony probnym renderem: szeroki kadr, maly obraz, obiekt niewidoczny
    dla kamery (cien rzuca dalej). Piksele z alfa > PROG_CIENIA zamienia na punkty na z = 0."""
    sc = bpy.context.scene
    zapis = (sc.render.resolution_x, sc.render.resolution_y, sc.cycles.samples)
    _, pol, _ = kadruj(kam, coords, np.empty((0, 3)), cel, prom, az, el, PROBA_CIENIA_WYPELNIENIE)
    sc.render.resolution_x = sc.render.resolution_y = PROBA_CIENIA_PX
    sc.cycles.samples = 16
    ob.visible_camera = False
    try:
        bpy.ops.render.render(write_still=False)
        alfa = rgba_renderu()[..., 3]                       # wiersz 0 = dol obrazu
    finally:
        ob.visible_camera = True
        sc.render.resolution_x, sc.render.resolution_y, sc.cycles.samples = zapis
    ys, xs = np.nonzero(alfa > PROG_CIENIA)
    if len(xs) == 0:
        return np.empty((0, 3))
    n = alfa.shape[0]
    if xs.min() == 0 or ys.min() == 0 or xs.max() == n - 1 or ys.max() == n - 1:
        log("  UWAGA: cien dotyka brzegu kadru probnego, zasieg moze byc niedoszacowany")
    u = (2 * kam.data.shift_x + ((xs + 0.5) / n - 0.5) * 2) * pol
    v = (2 * kam.data.shift_y + ((ys + 0.5) / n - 0.5) * 2) * pol
    rm = np.array(kam.rotation_euler.to_matrix())
    kier = np.stack([u, v, -np.ones_like(u)], axis=1) @ rm.T  # promienie w ukladzie swiata
    loc = np.array(kam.location[:])
    w_dol = kier[:, 2] < -1e-9
    t = -loc[2] / kier[w_dol, 2]
    return loc + kier[w_dol] * t[:, None]


def rzut_na_kadr(coords, loc, rm):
    pc = (coords - loc) @ rm
    zc = -pc[:, 2]
    return pc[:, 0] / zc, pc[:, 1] / zc


def odleglosc_kamery(coords, cel, k, rm, pol, wypelnienie, odl):
    """Odleglosc, przy ktorej `coords` zajmuja `wypelnienie` kadru (dluzszy bok)."""
    for _ in range(10):
        u, v = rzut_na_kadr(coords, np.array(cel + k * odl), rm)
        zakres = max(u.max() - u.min(), v.max() - v.min())
        odl *= zakres / (2 * pol * wypelnienie)
    return odl


def srodek_osi(obj_min, obj_max, cal_min, cal_max, granica):
    """Srodek kadru na osi: obiekt na srodku, chyba ze cien wyszedlby poza `granica` od srodka."""
    c = (obj_min + obj_max) / 2
    if cal_max > c + granica:
        c = cal_max - granica
    if cal_min < c - granica:
        c = cal_min + granica
    return c


def kadruj(kam, coords, cien, cel, prom, az, el, wypelnienie):
    """Ustawia kamere: obiekt zajmuje `wypelnienie` kadru i jest wysrodkowany (przesuniecie obiektywu),
    chyba ze obiekt z cieniem nie zmiescilby sie w WYPELNIENIE_Z_CIENIEM - wtedy kamera odsuwa sie
    i/lub kadr przesuwa sie tak, by cien zmiescil sie z marginesem."""
    dane = kam.data
    pol = (dane.sensor_width / 2) / dane.lens
    k = kierunek(az, el)
    q = (-k).to_track_quat("-Z", "Y")
    rm = np.array(q.to_matrix())
    calosc = np.vstack([coords, cien])
    odl_obiektu = odleglosc_kamery(coords, cel, k, rm, pol, wypelnienie, prom / (wypelnienie * pol))
    odl = max(odl_obiektu, odleglosc_kamery(calosc, cel, k, rm, pol, WYPELNIENIE_Z_CIENIEM, odl_obiektu))
    loc = np.array(cel + k * odl)
    u, v = rzut_na_kadr(coords, loc, rm)
    uc, vc = rzut_na_kadr(calosc, loc, rm)
    granica = pol * WYPELNIENIE_Z_CIENIEM
    dane.shift_x = srodek_osi(u.min(), u.max(), uc.min(), uc.max(), granica) / (2 * pol)
    dane.shift_y = srodek_osi(v.min(), v.max(), vc.min(), vc.max(), granica) / (2 * pol)
    kam.location = cel + k * odl
    kam.rotation_euler = q.to_euler()
    return odl, pol, odl_obiektu


def przytnij_alfe(alfa):
    """Zdejmuje z alfy lapacza staly 'welon' (zacienienie swiatla otoczenia przez ciemny obiekt, do ok. 3 %),
    ktory na kaflu tla dawal widoczny prostokat; obiekt (alfa 1) i rdzen cienia zostaja."""
    return np.clip((alfa - PODLOGA_ALFY) / (1.0 - PODLOGA_ALFY), 0.0, 1.0)


def maska_zaniku(h, w):
    """1 w srodku, gladko do 0 w pasie PAS_ZANIKU przy kazdej krawedzi."""
    def os_(n):
        i = np.arange(n) + 0.5
        t = np.clip(np.minimum(i, n - i) / (PAS_ZANIKU * n), 0.0, 1.0)
        return t * t * (3 - 2 * t)
    return np.minimum.outer(os_(h), os_(w)).astype(np.float32)


@contextlib.contextmanager
def obraz_renderu():
    """Wynik renderu jako obraz Blendera (PNG 8 bit RGBA przez plik tymczasowy, po przeksztalceniu widoku)."""
    sc = bpy.context.scene
    im = sc.render.image_settings
    tymczasowy = os.path.join(KAT_ROBOCZE, "_render_tymczasowy.png")
    os.makedirs(KAT_ROBOCZE, exist_ok=True)
    format_ = im.file_format
    im.file_format = "PNG"
    im.color_depth = "8"
    try:
        bpy.data.images["Render Result"].save_render(filepath=tymczasowy, scene=sc)
    finally:
        im.file_format = format_
    img = bpy.data.images.load(tymczasowy, check_existing=False)
    try:
        yield img
    finally:
        bpy.data.images.remove(img)
        os.remove(tymczasowy)


def piksele(img):
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)


def rgba_renderu():
    with obraz_renderu() as img:
        return piksele(img)


def zapisz_render(sciezka, prob=4):
    """Render -> wygaszenie alfy przy krawedziach -> WebP.
    Zapis WebP bywa zawodny (OIIO 'Failed to encode') - kilka prob, potem blad."""
    with obraz_renderu() as img:
        px = piksele(img)
        px[..., 3] = przytnij_alfe(px[..., 3]) * maska_zaniku(*px.shape[:2])
        img.pixels.foreach_set(px.ravel())
        img.file_format = "WEBP"
        for nr in range(1, prob + 1):
            if os.path.exists(sciezka):
                os.remove(sciezka)
            try:
                img.save(filepath=sciezka, quality=bpy.context.scene.render.image_settings.quality)
                if os.path.getsize(sciezka) > 1000:
                    return
            except (RuntimeError, OSError) as e:
                log("  zapis %s nieudany (proba %d): %s" % (os.path.basename(sciezka), nr, e))
            time.sleep(1.5)
        raise RuntimeError("nie udalo sie zapisac " + sciezka)


KLUCZ_AZ, KLUCZ_EL, KLUCZ_ROZMIAR = -50, 52, 0.6       # lampa kluczowa wzgledem kamery; rozmiar * odleglosc


def renderuj(slug, ob, mat, kolory, ujecia, szybko, wybrane=None, tylko_ujecia=None):
    """kolory: [(kolorId, hex)], pierwszy domyslny. Ujecie 1 w kazdym kolorze (z `wybrane`, jesli podane),
    ujecie 2 tylko w domyslnym. Swiatlo i kadr sa wspolne dla wszystkich kolorow danego ujecia."""
    sc = bpy.context.scene
    ustaw_render(szybko)
    coords = np.empty(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get("co", coords)
    coords = coords.reshape(-1, 3)
    prom = float(np.linalg.norm(coords - coords.mean(0), axis=1).max())
    dodaj_lapacz_cienia(prom * 30)
    cel = Vector(((coords.min(0) + coords.max(0)) / 2).tolist())
    r = float(np.linalg.norm(coords - np.array(cel), axis=1).max())
    domyslny = kolory[0]
    do_renderu = [kh for kh in kolory if wybrane is None or kh[0] in wybrane]
    bump = dodaj_warstwy(mat)
    kd = bpy.data.cameras.new("kamera")
    kd.lens = 70
    kd.sensor_width = 36
    kd.clip_start = 0.002
    kd.clip_end = 50
    kam = bpy.data.objects.new("kamera", kd)
    sc.collection.objects.link(kam)
    sc.camera = kam
    wyniki = []
    katalog = os.path.join(KAT_ROBOCZE, "szybko") if szybko else KAT_ZDJECIA
    os.makedirs(katalog, exist_ok=True)
    for nr, (az, el, wyp) in enumerate(ujecia, start=1):
        lista = do_renderu if nr == 1 else [kh for kh in do_renderu if kh == domyslny]
        if not lista or (tylko_ujecia and nr not in tylko_ujecia):
            continue
        for o in [o for o in sc.objects if o.type == "LIGHT"]:
            bpy.data.objects.remove(o)
        d = r * 6
        swiatlo("klucz", cel, az + KLUCZ_AZ, KLUCZ_EL, d, d * KLUCZ_ROZMIAR, E_KLUCZ)
        swiatlo("wypelnienie", cel, az + 65, 18, d, d * 1.2, E_WYPELNIENIE, cien=False)
        # kontra bez cienia: inaczej rzuca cien w strone widza
        swiatlo("kontra", cel, az + 160, 32, d, d * 0.5, E_KONTRA, cien=False)
        # Kolor obiektu wplywa na swiatlo odbite, a wiec i na alfe cienia: kadr mierzymy zawsze
        # w kolorze domyslnym, zeby byl ten sam niezaleznie od tego, ktore kolory renderujemy.
        ustaw_kolor(mat, domyslny[1])
        cien = zmierz_cien(kam, ob, coords, cel, r, az, el)
        odl, pol, odl_obiektu = kadruj(kam, coords, cien, cel, r, az, el, wyp)
        log("  ujecie %d: cien %d pkt, obiekt ok. %.2f kadru (zadane %.2f), przesuniecie %.3f %.3f" %
            (nr, len(cien), wyp * odl_obiektu / odl, wyp, kam.data.shift_x, kam.data.shift_y))
        # linie warstw: wygaszane, gdy okres wypada ponizej ~2 px (unikamy mory)
        px_mm = (2 * pol * odl / MM) / sc.render.resolution_x
        okres_px = OKRES_WARSTW_MM / px_mm
        sila = max(0.0, min(1.0, (okres_px - 1.6) / 2.4))
        bump.inputs["Strength"].default_value = sila
        for kolor_id, kolor_hex in lista:
            ustaw_kolor(mat, kolor_hex)
            sciezka = os.path.join(katalog, plik_zdjecia(slug, nr, kolor_id if nr == 1 else None))
            t0 = time.time()
            bpy.ops.render.render(write_still=False)
            zapisz_render(sciezka)
            log("  ujecie %d %s: %.1f s, piksel %.3f mm, warstwa %.1f px, bump %.2f, %.0f kB" %
                (nr, kolor_id, time.time() - t0, px_mm, okres_px, sila, os.path.getsize(sciezka) / 1024))
            wyniki.append(sciezka)
            if nr == 1 and kolor_id == domyslny[0]:
                kopia = os.path.join(katalog, plik_zdjecia(slug, 1))
                shutil.copyfile(sciezka, kopia)
                wyniki.append(kopia)
    ustaw_kolor(mat, domyslny[1])
    return wyniki


# --------------------------------------------------------------------------- przebieg jednego produktu
def przetworz(slug, kolory, render, szybko, wybrane=None, tylko_ujecia=None):
    cfg = PRODUKTY[slug]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t0 = time.time()
    czesci = cfg["buduj"]()
    ob = scal(czesci, slug, cfg["plaskie"], cfg["kat"])
    mat = material_filament(kolory[0][1])         # GLB w kolorze domyslnym
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    os.makedirs(KAT_MODELE, exist_ok=True)
    glb = os.path.join(KAT_MODELE, slug + ".glb")
    eksport_glb(ob, glb)
    wym = [round(d / MM, 1) for d in ob.dimensions]
    tri = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    log("%s: %s mm, %d trojkatow, GLB %.0f kB, budowa %.1f s" %
        (slug, " x ".join(str(w) for w in wym), tri, os.path.getsize(glb) / 1024, time.time() - t0))
    info = dict(wymiary_mm=wym, trojkaty=tri, glb_bajty=os.path.getsize(glb))
    if render:
        zdj = renderuj(slug, ob, mat, kolory, cfg["ujecia"], szybko, wybrane, tylko_ujecia)
        if not szybko:
            info["zdjecia_bajty"] = {os.path.basename(z): os.path.getsize(z) for z in zdj}
    return info


def sprawdz_glb(slug):
    """Wczytuje GLB do pustej sceny i sprawdza: 1 obiekt, 1 material 'filament', trojkaty, wymiary."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KAT_MODELE, slug + ".glb"))
    siatki = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    mats = sorted({m.name for o in siatki for m in o.data.materials if m})
    tri = sum(len(p.vertices) - 2 for o in siatki for p in o.data.polygons)
    wym = [round(d / MM, 1) for d in siatki[0].dimensions] if siatki else []
    zmin = min((o.matrix_world @ Vector(c)).z for o in siatki for c in o.bound_box) / MM if siatki else None
    return dict(obiekty=len(siatki), materialy=mats, trojkaty=tri, wymiary_mm=wym, z_min_mm=round(zmin, 3))


# --------------------------------------------------------------------------- arkusze poglądowe
def wczytaj_rgba(sciezka):
    img = bpy.data.images.load(sciezka, check_existing=False)
    w, h = img.size
    arr = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    return arr.reshape(h, w, 4)[::-1]          # gora obrazu na poczatku


def na_tlo(rgba, tlo):
    a = rgba[..., 3:4]
    return rgba[..., :3] * a + np.array(tlo, np.float32) * (1 - a)


def pomniejsz(arr, k):
    h, w, c = arr.shape
    return arr[:h - h % k, :w - w % k].reshape(h // k, k, w // k, k, c).mean((1, 3))


def zapisz_png(rgb, sciezka):
    h, w, _ = rgb.shape
    img = bpy.data.images.new("arkusz", w, h, alpha=False)
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(rgb[::-1], 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = sciezka
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def siatka(wiersze, tlo, kom, odstep=8):
    """Sklada wiersze kafli (rgba albo None) na jednolitym tle; kafle skalowane do ok. `kom` px."""
    kol = max(len(w) for w in wiersze)
    ark = np.empty((len(wiersze) * (kom + odstep) + odstep, kol * (kom + odstep) + odstep, 3), np.float32)
    ark[:] = tlo
    for i, wiersz in enumerate(wiersze):
        for j, rgba in enumerate(wiersz):
            if rgba is None:
                continue
            m = pomniejsz(na_tlo(rgba, tlo), -(-rgba.shape[0] // kom))      # kafel nie wiekszy niz kom
            y, x = odstep + i * (kom + odstep), odstep + j * (kom + odstep)
            ark[y:y + m.shape[0], x:x + m.shape[1]] = m
    return ark


def arkusze(kolory, katalog_zdjec=KAT_ZDJECIA, katalog_wyj=KAT_ROBOCZE):
    """arkusz_jasny|ciemny.png: wiersz na produkt (ujecie 1 w kazdym kolorze, potem ujecie 2) na tlach kafli
    witryny; podglad_<slug>.png: ten sam wiersz wiekszy, jasne tlo nad ciemnym (do ogladania detali)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    wiersze = {}
    for slug in PRODUKTY:
        nazwy = [plik_zdjecia(slug, 1, k) for k, _ in kolory[slug]] + [plik_zdjecia(slug, 2)]
        sciezki = [os.path.join(katalog_zdjec, n) for n in nazwy]
        wiersze[slug] = [wczytaj_rgba(s) if os.path.exists(s) else None for s in sciezki]
    for nazwa, tlo_hex in (("arkusz_jasny.png", TLO_JASNE), ("arkusz_ciemny.png", TLO_CIEMNE)):
        zapisz_png(siatka(list(wiersze.values()), hex_na_srgb(tlo_hex), 200), os.path.join(katalog_wyj, nazwa))
    for slug, wiersz in wiersze.items():
        if all(r is None for r in wiersz):
            continue
        czesci = [siatka([wiersz], hex_na_srgb(t), 334) for t in (TLO_JASNE, TLO_CIEMNE)]
        zapisz_png(np.concatenate(czesci, axis=0), os.path.join(katalog_wyj, "podglad_%s.png" % slug))
    log("arkusze zapisane w", katalog_wyj)


# --------------------------------------------------------------------------- main
def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    flagi = {a for a in argv if a.startswith("--")}
    slugi = [a for a in argv if not a.startswith("--")] or list(PRODUKTY)
    nieznane = [s for s in slugi if s not in PRODUKTY]
    if nieznane:
        log("nieznane slugi:", nieznane, "dostepne:", list(PRODUKTY))
        sys.exit(2)
    kolory = wczytaj_kolory()
    wybrane, tylko_ujecia = None, None
    for a in flagi:
        if a.startswith("--kolory="):
            wybrane = {k for k in a.split("=", 1)[1].split(",") if k}
        if a.startswith("--ujecia="):
            tylko_ujecia = {int(n) for n in a.split("=", 1)[1].split(",") if n}
    os.makedirs(KAT_ROBOCZE, exist_ok=True)
    raport_sciezka = os.path.join(KAT_ROBOCZE, "raport.json")
    raport = {}
    if os.path.exists(raport_sciezka):
        with open(raport_sciezka, encoding="utf-8") as f:
            raport = json.load(f)
    bledy = []
    szybko = "--szybko" in flagi
    if "--tylko-arkusz" not in flagi:
        for slug in slugi:
            try:
                wyb = {kolory[slug][0][0]} if "--tylko-domyslny" in flagi else wybrane
                info = przetworz(slug, kolory[slug], "--bez-renderu" not in flagi, szybko, wyb, tylko_ujecia)
                info["kontrola_glb"] = sprawdz_glb(slug)
                log("  kontrola GLB:", info["kontrola_glb"])
                raport[slug] = info
            except Exception:
                log("BLAD przy", slug)
                traceback.print_exc()
                bledy.append(slug)
        with open(raport_sciezka, "w", encoding="utf-8") as f:
            json.dump(raport, f, indent=2, ensure_ascii=False)
    if szybko:
        katalog = os.path.join(KAT_ROBOCZE, "szybko")
        arkusze(kolory, katalog, katalog)
    else:
        arkusze(kolory)
    if bledy:
        log("nieudane:", bledy)
        sys.exit(1)


main()
