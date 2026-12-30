#!/usr/bin/env python3
"""Pemeriksaan contoh kontrak VROOO dengan pustaka standar saja.

Yang diperiksa:
  - Sintaks JSON skema dan contoh.
  - Aturan semantik konfigurasi (SR-xx) dan keterkaitan Observation/Signal dengan Config.
  - Invarian rencana (PL-xx).
  - Hitung ulang alokasi hijau (ODV 6.3) sebagai pemeriksaan angka contoh.

Yang TIDAK diperiksa: kepatuhan struktur terhadap JSON Schema. Itu butuh validator
(mis. paket `jsonschema` atau `ajv`). Skrip ini bukan engine. Golden test vector
yang resmi harus dihasilkan oleh engine referensi.

Pemakaian: python check_examples.py
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
problems = []


def bad(code, msg):
    problems.append(f"{code}: {msg}")


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def ceil_to(x, q):
    return int(math.ceil(x / q - 1e-12) * q)


def round_largest_remainder(g, lo, hi, total, q):
    """ODV 6.3 langkah 6. Seri diputus berdasarkan indeks (urutan `order`)."""
    n = len(g)
    fl = [int(math.floor((x + 1e-6) / q)) * q for x in g]
    units = int(round((total - sum(fl)) / q))
    order = sorted(range(n), key=lambda i: (-(g[i] - fl[i]), i))
    for i in order:
        if units <= 0:
            break
        if fl[i] + q <= hi[i]:
            fl[i] += q
            units -= 1
    return fl


def alloc_proportional(lo, hi, req, total, q):
    """ODV 6.3, aturan proportionalToNeed. Jalur 'tanpa informasi pembeda' (langkah 2) tidak dihitung."""
    n = len(lo)
    if all(req[i] <= lo[i] for i in range(n)):
        raise NotImplementedError("langkah 2 (pakai baseline) tidak dihitung di skrip ini")
    r = [max(x, 1.0) for x in req]

    def f(s):
        return sum(min(max(s * r[i], lo[i]), hi[i]) for i in range(n))

    pts = sorted({0.0} | {lo[i] / r[i] for i in range(n)} | {hi[i] / r[i] for i in range(n)})
    prev, fprev = 0.0, f(0.0)
    s = None
    for b in pts[1:]:
        fb = f(b)
        if fb >= total:
            s = b if fb == fprev else prev + (total - fprev) * (b - prev) / (fb - fprev)
            break
        prev, fprev = b, fb
    if s is None:
        raise ValueError("tidak ada pengali s yang memenuhi anggaran")
    g = [min(max(s * r[i], lo[i]), hi[i]) for i in range(n)]
    return round_largest_remainder(g, lo, hi, total, q), s


def alloc_excess(lo, hi, req, total, q):
    """Aturan pembanding excessOverMinimum (water-filling atas kelebihan di atas minimum)."""
    n = len(lo)
    g = [None] * n
    free = list(range(n))
    budget = total
    while free:
        s = budget - sum(lo[i] for i in free)
        e = {i: max(0.0, req[i] - lo[i]) for i in free}
        se = sum(e.values())
        if se <= 0:
            raise NotImplementedError("jalur sum(e) = 0 tidak dihitung di skrip ini")
        cand = {i: lo[i] + s * e[i] / se for i in free}
        over = [i for i in free if cand[i] > hi[i] + 1e-9]
        if not over:
            for i in free:
                g[i] = cand[i]
            break
        for i in over:
            g[i] = hi[i]
            budget -= hi[i]
            free.remove(i)
    return round_largest_remainder(g, lo, hi, total, q), None


def main():
    load(ROOT / "vrooo.contract.schema.json")  # cek sintaks
    req = load(ROOT / "examples" / "step-request.example.json")
    res = load(ROOT / "examples" / "step-response.example.json")

    cfg, obs, sig = req["config"], req["observation"], req["signal"]
    plan, state, diag = res["plan"], res["state"], res["diagnostics"]

    C, q = cfg["cycleMs"], cfg["quantumMs"]
    phases = {p["id"]: p for p in cfg["phases"]}
    groups = {g["id"]: g for g in cfg["groups"]}
    classes = {c["id"]: c["weight"] for c in cfg["classes"]}

    # SR-01 id unik
    for name, items in (("classes", cfg["classes"]), ("groups", cfg["groups"]), ("phases", cfg["phases"])):
        ids = [i["id"] for i in items]
        if len(ids) != len(set(ids)):
            bad("SR-01", f"id ganda pada {name}")
    for g in cfg["groups"]:
        ids = [l["id"] for l in g["lanes"]]
        if len(ids) != len(set(ids)):
            bad("SR-01", f"id lajur ganda pada grup {g['id']}")

    # SR-02 fase dan grup
    served = {}
    for p in cfg["phases"]:
        for gid in p["groups"]:
            if gid not in groups:
                bad("SR-02", f"fase {p['id']} merujuk grup tak dikenal {gid}")
            served.setdefault(gid, []).append(p["id"])
    for gid in groups:
        n = len(served.get(gid, []))
        if n != 1:
            bad("SR-02", f"v1 mensyaratkan tiap grup dilayani tepat satu fase; {gid} dilayani {n}")

    # SR-03 order
    if sorted(cfg["order"]) != sorted(phases):
        bad("SR-03", "order bukan permutasi dari seluruh id fase")

    # SR-04 anggaran
    trans = sum(p["yellowMs"] + p["allRedMs"] for p in cfg["phases"])
    total = C - trans
    if total <= 0:
        bad("SR-04", "kuning dan all-red melebihi siklus")
    if C % q:
        bad("SR-04", "cycleMs bukan kelipatan quantumMs")

    # SR-05 batas per fase, kelipatan quantum
    for p in cfg["phases"]:
        lo, hi, base = p["greenMinMs"], p["greenMaxMs"], p["baseGreenMs"]
        if not lo <= base <= hi:
            bad("SR-05", f"{p['id']}: baseGreenMs di luar [min, max]")
        if p.get("pedestrianGreenMinMs", 0) > base:
            bad("SR-05", f"{p['id']}: pedestrianGreenMinMs melebihi baseGreenMs")
        if p["yellowMs"] == 0:
            bad("SR-05", f"{p['id']}: yellowMs tidak boleh 0")
        for k in ("greenMinMs", "greenMaxMs", "baseGreenMs"):
            if p[k] % q:
                bad("SR-05", f"{p['id']}.{k} bukan kelipatan quantumMs")
        if "greenMinDensityMs" in p and "greenMaxDensityMs" in p and p["greenMinDensityMs"] > p["greenMaxDensityMs"]:
            bad("SR-05", f"{p['id']}: min kepadatan > max kepadatan")

    # SR-06 kelayakan jumlah batas
    def sums(kmin, kmax):
        smin = sum(p.get(kmin, p["greenMinMs"]) for p in cfg["phases"])
        smax = sum(p.get(kmax, p["greenMaxMs"]) for p in cfg["phases"])
        return smin, smax
    for label, (kmin, kmax) in (("normal", ("greenMinMs", "greenMaxMs")), ("kepadatan", ("greenMinDensityMs", "greenMaxDensityMs"))):
        smin, smax = sums(kmin, kmax)
        if not smin <= total <= smax:
            bad("SR-06", f"mode {label}: jumlah min={smin}, anggaran={total}, jumlah max={smax}")

    # SR-07 jumlah baseline = anggaran
    if sum(p["baseGreenMs"] for p in cfg["phases"]) != total:
        bad("SR-07", "jumlah baseGreenMs bukan G_total")

    # SR-08 hysteresis kepadatan
    if not cfg["density"]["enterEkv"] > cfg["density"]["exitEkv"]:
        bad("SR-08", "enterEkv harus lebih besar dari exitEkv")

    # SR-09 rhoMax
    if cfg["demand"]["model"] == "queueArrivalV2" and "rhoMax" not in cfg["demand"]:
        bad("SR-09", "model V2 membutuhkan rhoMax")

    # SR-10 kelayakan batas bawah efektif (fairness)
    kappa = cfg["fairness"]["kappa"]
    frac = cfg["fairness"].get("minGreenFraction", 0)
    lo_eff, hi_eff = {}, {}
    for p in cfg["phases"]:
        r_base = C - p["baseGreenMs"] - p["yellowMs"]
        r_max = kappa * r_base
        cand = [p["greenMinMs"], C - p["yellowMs"] - r_max, ceil_to(frac * p["baseGreenMs"], q), p.get("pedestrianGreenMinMs", 0)]
        lo_eff[p["id"]] = ceil_to(max(cand), q)
        hi_eff[p["id"]] = p["greenMaxMs"]
        if lo_eff[p["id"]] > hi_eff[p["id"]]:
            bad("SR-10", f"{p['id']}: batas bawah efektif {lo_eff[p['id']]} > greenMax")
    if sum(lo_eff.values()) > total:
        bad("SR-10", "jumlah batas bawah efektif melebihi G_total")

    # SR-11 observation terhadap config
    if {g["groupId"] for g in obs["groups"]} != set(groups):
        bad("SR-11", "daftar grup observation tidak sama dengan config")
    for g in obs["groups"]:
        for key in list(g["queue"]) + list(g["arrivals"]["counts"]):
            if key not in classes:
                bad("SR-11", f"kelas tak dikenal {key} pada grup {g['groupId']}")
        if g["arrivals"]["toMs"] <= g["arrivals"]["fromMs"]:
            bad("SR-11", f"arrivals toMs <= fromMs pada grup {g['groupId']}")
        if g["arrivals"]["toMs"] > obs["timeMs"]:
            bad("SR-11", f"arrivals toMs melewati timeMs pada grup {g['groupId']}")

    # SR-12 signal
    if sig["activePhaseId"] not in phases:
        bad("SR-12", "activePhaseId tak dikenal")
    for k in sig["completedGreensMs"]:
        if k not in phases:
            bad("SR-12", f"completedGreensMs memuat fase tak dikenal {k}")

    # PL-xx invarian rencana
    order = cfg["order"]
    if [p["phaseId"] for p in plan["phases"]] != order:
        bad("PL-01", "urutan fase pada plan tidak sama dengan config.order")
    if sum(p["greenMs"] + p["yellowMs"] + p["allRedMs"] for p in plan["phases"]) != C:
        bad("PL-02", "jumlah green+yellow+allRed bukan cycleMs")
    offset = 0
    for p in plan["phases"]:
        if p["startOffsetMs"] != offset:
            bad("PL-03", f"startOffsetMs {p['phaseId']} seharusnya {offset}, ada {p['startOffsetMs']}")
        offset += p["greenMs"] + p["yellowMs"] + p["allRedMs"]
        cp = phases[p["phaseId"]]
        if not lo_eff[p["phaseId"]] <= p["greenMs"] <= cp["greenMaxMs"]:
            bad("PL-04", f"{p['phaseId']}: greenMs di luar batas efektif")
        if p["greenMs"] % q:
            bad("PL-05", f"{p['phaseId']}: greenMs bukan kelipatan quantumMs")
        if p["deltaFromBaseMs"] != p["greenMs"] - cp["baseGreenMs"]:
            bad("PL-06", f"{p['phaseId']}: deltaFromBaseMs salah")
        if p["yellowMs"] != cp["yellowMs"] or p["allRedMs"] != cp["allRedMs"]:
            bad("PL-07", f"{p['phaseId']}: kuning atau all-red tidak sama dengan config")
    if sum(p["deltaFromBaseMs"] for p in plan["phases"]) != 0:
        bad("PL-08", "jumlah deltaFromBaseMs bukan nol")
    for pid, p in phases.items():
        for gid in p["groups"]:
            g = next(x for x in plan["phases"] if x["phaseId"] == pid)["greenMs"]
            if plan["groupRedMs"].get(gid) != C - g - p["yellowMs"]:
                bad("PL-09", f"groupRedMs {gid} tidak sama dengan C - g - Y")

    # Hitung ulang: ekv, kebutuhan hijau (model V1, lambda_hat = 0), alokasi
    qekv = {}
    for g in obs["groups"]:
        qekv[g["groupId"]] = sum(classes[c] * n for c, n in g["queue"].items())
    h, ls = cfg["saturation"]["headwayMs"], cfg["saturation"]["startLostMs"]
    req_ms = {pid: ls + h * max(qekv[gid] for gid in p["groups"]) for pid, p in phases.items()}
    names = list(order)
    rule = cfg["demand"]["allocationRule"]
    alloc = alloc_proportional if rule == "proportionalToNeed" else alloc_excess
    g_calc, s_calc = alloc([lo_eff[n] for n in names], [hi_eff[n] for n in names], [req_ms[n] for n in names], total, q)
    for n, gc in zip(names, g_calc):
        got = next(x for x in plan["phases"] if x["phaseId"] == n)["greenMs"]
        if gc != got:
            bad("CALC-01", f"{n}: hitung ulang {gc} ms, contoh {got} ms (aturan {rule})")
    if sum(g_calc) != total:
        bad("CALC-05", "jumlah hasil pembulatan bukan G_total")
    for d in diag["phases"]:
        n = d["phaseId"]
        if abs(d["requiredGreenMs"] - req_ms[n]) > 1e-6:
            bad("CALC-02", f"{n}: requiredGreenMs contoh {d['requiredGreenMs']}, hitung {req_ms[n]}")
        if d["lowerBoundMs"] != lo_eff[n] or d["upperBoundMs"] != hi_eff[n]:
            bad("CALC-03", f"{n}: batas pada diagnostics tidak sama dengan hitungan")
    for d in diag["groups"]:
        if abs(d["queueEkv"] - qekv[d["groupId"]]) > 1e-9:
            bad("CALC-04", f"{d['groupId']}: queueEkv contoh {d['queueEkv']}, hitung {qekv[d['groupId']]}")

    # state selaras dengan plan
    for pid, gms in state["lastGreensMs"].items():
        if gms != next(x for x in plan["phases"] if x["phaseId"] == pid)["greenMs"]:
            bad("ST-01", f"lastGreensMs {pid} tidak sama dengan plan")

    if problems:
        print("GAGAL:")
        for p in problems:
            print("  -", p)
        sys.exit(1)
    print("OK: contoh konsisten dengan aturan semantik, invarian rencana, dan hitung ulang alokasi.")
    print("Catatan: struktur terhadap JSON Schema diperiksa terpisah oleh validate_schema.py (butuh jsonschema).")


if __name__ == "__main__":
    main()
