#!/usr/bin/env python3
"""Uji LED lampu lalu lintas lewat GPIO Raspberry Pi (libgpiod v2, tanpa root; pengguna harus di grup gpio).

Pengawatan (header 40 pin, aktif-HIGH, resistor ±330 ohm seri dengan tiap LED, katoda ke GND):
  pin 9 = GND, pin 11 = GPIO17 merah, pin 13 = GPIO27 kuning, pin 15 = GPIO22 hijau.

Dari laptop, lewat SSH (tidak perlu menyalin berkas):
  ssh <user>@<host>.local 'python3 - cycle' < scripts/pi/led-test.py
  ssh <user>@<host>.local 'python3 - on red' < scripts/pi/led-test.py
  ssh <user>@<host>.local 'python3 - off'   < scripts/pi/led-test.py

Perintah:
  cycle [N]     tiap LED menyala 1 dtk (uji kabel), lalu urutan hijau-kuning-merah sebanyak N putaran (bawaan 2)
  on <warna>    nyalakan satu LED (red|yellow|green) selama --hold detik (bawaan 5), lalu padam
  all           nyalakan ketiganya bersamaan selama --hold detik (uji kabel; BUKAN keadaan lalu lintas yang sah)
  off           pastikan semuanya padam
Catatan: LED hanya menyala selama proses ini berjalan. Saat proses berhenti (juga Ctrl+C), pin dikembalikan
dan semua LED padam. Itu perilaku yang diharapkan, bukan galat.
"""
import argparse
import signal
import sys
import time

import gpiod
from gpiod.line import Direction, Value

PINS = {"red": 17, "yellow": 27, "green": 22}


def main():
    ap = argparse.ArgumentParser(description="Uji LED GPIO")
    ap.add_argument("cmd", choices=["cycle", "on", "all", "off"])
    ap.add_argument("arg", nargs="?", help="cycle: jumlah putaran; on: red|yellow|green")
    ap.add_argument("--chip", default="/dev/gpiochip0")
    ap.add_argument("--red", type=int, default=PINS["red"])
    ap.add_argument("--yellow", type=int, default=PINS["yellow"])
    ap.add_argument("--green", type=int, default=PINS["green"])
    ap.add_argument("--hold", type=float, default=5.0, help="detik menyala untuk 'on' dan 'all'")
    a = ap.parse_args()
    pins = {"red": a.red, "yellow": a.yellow, "green": a.green}

    settings = gpiod.LineSettings(direction=Direction.OUTPUT, output_value=Value.INACTIVE)
    req = gpiod.request_lines(a.chip, consumer="vrooo-led-test", config={p: settings for p in pins.values()})

    def set_state(**on):
        req.set_values({pins[c]: (Value.ACTIVE if on.get(c) else Value.INACTIVE) for c in pins})
        shown = " ".join(c for c in pins if on.get(c)) or "(padam)"
        print(f"  LED: {shown}", flush=True)

    def stop(*_):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGHUP, stop)
    try:
        if a.cmd == "off":
            set_state()
        elif a.cmd == "on":
            if a.arg not in pins:
                sys.exit("Pakai: on red|yellow|green")
            set_state(**{a.arg: True})
            time.sleep(a.hold)
        elif a.cmd == "all":
            set_state(red=True, yellow=True, green=True)
            time.sleep(a.hold)
        elif a.cmd == "cycle":
            rounds = int(a.arg) if a.arg else 2
            for c in pins:  # uji kabel: satu per satu
                print(f"uji {c} (GPIO{pins[c]})")
                set_state(**{c: True}); time.sleep(1.0)
            set_state(); time.sleep(0.5)
            for i in range(rounds):  # urutan lalu lintas biasa
                print(f"putaran {i + 1}/{rounds}")
                for st, dur in (("green", 2.0), ("yellow", 1.0), ("red", 2.0)):
                    set_state(**{st: True}); time.sleep(dur)
    except KeyboardInterrupt:
        print("dihentikan")
    finally:
        try:
            req.set_values({p: Value.INACTIVE for p in pins.values()})
        finally:
            req.release()
        print("selesai, semua LED padam")


if __name__ == "__main__":
    main()
