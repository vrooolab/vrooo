#!/usr/bin/env python3
"""Validasi contoh kontrak VROOO terhadap JSON Schema, plus uji negatif.

Membutuhkan paket `jsonschema` (tidak dipasang di proyek; pakai venv sementara):
    python -m venv .venv && .venv/Scripts/python -m pip install jsonschema
    .venv/Scripts/python tools/validate_schema.py

Uji negatif memastikan skema benar-benar menolak masukan yang salah.
Pemeriksaan semantik dan angka ada di check_examples.py.
"""
import copy
import json
import sys
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


schema = load(ROOT / "vrooo.contract.schema.json")
Draft202012Validator.check_schema(schema)


def validator(def_name):
    return Draft202012Validator({"$ref": f"#/$defs/{def_name}", "$defs": schema["$defs"]})


def errors(def_name, instance):
    return [f"{'/'.join(map(str, e.absolute_path)) or '<root>'}: {e.message}" for e in validator(def_name).iter_errors(instance)]


failed = []


def expect_valid(label, def_name, instance):
    errs = errors(def_name, instance)
    if errs:
        failed.append(f"[harus valid] {label}")
        for e in errs[:5]:
            print("   ", e)
    else:
        print(f"ok   valid   : {label}")


def expect_invalid(label, def_name, instance):
    if errors(def_name, instance):
        print(f"ok   ditolak : {label}")
    else:
        failed.append(f"[harus ditolak] {label}")


req = load(ROOT / "examples" / "step-request.example.json")
res = load(ROOT / "examples" / "step-response.example.json")

# Positif: contoh
expect_valid("step-request.example", "StepRequest", req)
expect_valid("step-response.example", "StepResponse", res)
expect_valid("config (dari request)", "Config", req["config"])
expect_valid("observation (dari request)", "Observation", req["observation"])
expect_valid("signal (dari request)", "Signal", req["signal"])
expect_valid("plan (dari response)", "Plan", res["plan"])
expect_valid("state (dari response)", "State", res["state"])
expect_valid("diagnostics (dari response)", "Diagnostics", res["diagnostics"])

# Positif: penolakan dan request dengan state terisi
rejected = {
    "status": "rejected",
    "contractVersion": "1.0.0",
    "engineVersion": "0.0.0-example",
    "error": {"code": "CONFIG_INFEASIBLE", "message": "contoh", "path": "config.phases[2].greenMaxMs"},
    "safeAction": "useBasePlan",
}
expect_valid("StepRejected", "StepResponse", rejected)
warm = copy.deepcopy(req)
warm["state"] = res["state"]
expect_valid("request dengan state terisi (warm start)", "StepRequest", warm)

# Positif: golden vectors (keluaran engine referensi)
golden_dir = ROOT / "golden"
golden_requests = sorted(golden_dir.glob("*.request.json")) if golden_dir.exists() else []
for rp in golden_requests:
    name = rp.name.replace(".request.json", "")
    expect_valid(f"golden {name} (request)", "StepRequest", load(rp))
    expect_valid(f"golden {name} (response)", "StepResponse", load(golden_dir / f"{name}.response.json"))

# Negatif
c = copy.deepcopy(req)
c["config"]["unknownField"] = 1
expect_invalid("bidang tak dikenal di Config", "StepRequest", c)

c = copy.deepcopy(req)
c["contractVersion"] = "2.0.0"
expect_invalid("mayor versi 2", "StepRequest", c)

c = copy.deepcopy(req)
c["config"]["cycleMs"] = 120000.5
expect_invalid("durasi pecahan", "StepRequest", c)

c = copy.deepcopy(req)
c["config"]["phases"][0]["greenMaxMs"] = -1
expect_invalid("durasi negatif", "StepRequest", c)

c = copy.deepcopy(req)
c["config"]["groups"][0]["id"] = "1N"
expect_invalid("id diawali angka", "StepRequest", c)

c = copy.deepcopy(req)
del c["observation"]["groups"][0]["valid"]
expect_invalid("observation tanpa valid", "StepRequest", c)

c = copy.deepcopy(req)
c["observation"]["groups"][0]["queue"]["car"] = 2.5
expect_invalid("hitungan kendaraan pecahan", "StepRequest", c)

c = copy.deepcopy(req)
c["observation"]["groups"][0]["queue"]["car"] = -1
expect_invalid("hitungan kendaraan negatif", "StepRequest", c)

c = copy.deepcopy(req)
c["signal"]["stage"] = "blinking"
expect_invalid("stage tak dikenal", "StepRequest", c)

c = copy.deepcopy(req)
del c["state"]
expect_invalid("request tanpa bidang state", "StepRequest", c)

c = copy.deepcopy(req)
c["config"]["demand"]["model"] = "magic"
expect_invalid("model demand tak dikenal", "StepRequest", c)

c = copy.deepcopy(req)
c["config"]["classes"][0]["weight"] = 0
expect_invalid("bobot kelas nol", "StepRequest", c)

c = copy.deepcopy(res)
del c["plan"]
expect_invalid("response ok tanpa plan", "StepResponse", c)

c = copy.deepcopy(rejected)
c["safeAction"] = "ignore"
expect_invalid("safeAction tak dikenal", "StepResponse", c)

c = copy.deepcopy(rejected)
c["error"]["code"] = "OOPS"
expect_invalid("kode kesalahan tak dikenal", "StepResponse", c)

if failed:
    print("\nGAGAL:")
    for f in failed:
        print("  -", f)
    sys.exit(1)
print("\nSemua pemeriksaan skema lulus.")
