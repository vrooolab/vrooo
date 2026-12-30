#!/usr/bin/env bash
# Pemeriksaan kesiapan Raspberry Pi VROOO. HANYA MEMBACA, tidak mengubah apa pun, tanpa root.
# Dari laptop:   ssh <pengguna>@<host>.local 'bash -s' < scripts/pi/check.sh
# Atau di Pi:    bash check.sh
# Kode keluar 0 bila tidak ada [GAGAL]. [PERINGATAN] dan [INFO] tidak menggagalkan.
set -u
export PATH="$HOME/.local/opt/node/bin:$PATH"
FAIL=0
ok()   { printf '[OK]         %s\n' "$*"; }
warn() { printf '[PERINGATAN] %s\n' "$*"; }
info() { printf '[INFO]       %s\n' "$*"; }
bad()  { printf '[GAGAL]      %s\n' "$*"; FAIL=1; }

ARCH="$(uname -m)"; [ "$ARCH" = aarch64 ] && ok "arsitektur $ARCH (64-bit)" || bad "arsitektur $ARCH, butuh aarch64 (OS 64-bit)"
. /etc/os-release 2>/dev/null; [ "${VERSION_ID:-}" = 13 ] && ok "OS ${PRETTY_NAME:-?}" || warn "OS ${PRETTY_NAME:-?} (diuji di Debian 13)"
ok "nama host: $(hostname)"

if command -v node >/dev/null; then
  V="$(node -v)"; [ "${V#v}" ] && [ "$(echo "${V#v}" | cut -d. -f1)" -ge 24 ] && ok "Node $V" || bad "Node $V, butuh 24 atau lebih baru"
else bad "Node tidak ditemukan di PATH (jalankan install-node.sh)"; fi
command -v git >/dev/null && ok "git $(git --version | cut -d' ' -f3)" || bad "git belum terpasang (sudo apt install -y git)"
command -v ffmpeg >/dev/null && ok "ffmpeg ada" || info "ffmpeg belum ada (dipasang otomatis oleh installer agent kamera)"
python3 -c 'import venv, ensurepip' 2>/dev/null && ok "python3 $(python3 -V | cut -d' ' -f2) + venv" || info "python3-venv belum ada (dibutuhkan detektor: sudo apt install -y python3-venv)"

AV="$(df -m --output=avail / | tail -1 | tr -d ' ')"; [ "$AV" -ge 2000 ] && ok "ruang disk bebas ${AV} MB" || warn "ruang disk bebas hanya ${AV} MB"
if command -v timedatectl >/dev/null; then
  [ "$(timedatectl show -p NTPSynchronized --value 2>/dev/null)" = yes ] && ok "jam tersinkron (NTP)" || warn "jam belum tersinkron: Pi tanpa RTC kehilangan jam saat daya mati dan tanpa internet/NTP jamnya melenceng"
  info "waktu perangkat: $(date '+%F %T %Z')"
fi

# /dev/video10..31 adalah node internal SoC (codec/ISP), bukan kamera USB. Kamera USB muncul di /dev/v4l/by-id.
if ls /dev/v4l/by-id/*-index0 >/dev/null 2>&1; then ok "kamera USB: $(ls /dev/v4l/by-id/*-index0 | xargs -n1 basename | sed 's/-video-index0//' | tr '\n' ' ')"
else info "kamera USB tidak terdeteksi (belum terpasang atau tidak dikenali; cek lsusb)"; fi
id -nG | tr ' ' '\n' | grep -qx video && ok "pengguna ada di grup video" || warn "pengguna tidak ada di grup video"

if command -v vcgencmd >/dev/null; then
  info "suhu: $(vcgencmd measure_temp | cut -d= -f2)"
  T="$(vcgencmd get_throttled | cut -d= -f2)"; N=$((T))
  if [ $((N & 0xF)) -ne 0 ]; then bad "throttling/under-voltage AKTIF sekarang ($T): periksa adaptor dan kabel daya"
  elif [ $((N & 0xF0000)) -ne 0 ]; then warn "pernah under-voltage/throttling sejak boot ($T): adaptor atau kabel daya mungkin kurang kuat"
  else ok "daya dan suhu normal sejak boot ($T)"; fi
fi

for s in vrooo-cam-agent vrooo-detector; do
  if systemctl cat "$s" >/dev/null 2>&1; then
    [ "$(systemctl is-active "$s")" = active ] && ok "layanan $s aktif" || bad "layanan $s terpasang tetapi tidak aktif"
  else info "layanan $s belum dipasang"; fi
done
[ -d "$HOME/vrooo/.git" ] && ok "repo VROOO ada di ~/vrooo ($(git -C "$HOME/vrooo" log --oneline -1 | cut -c1-60))" || info "repo VROOO belum ada di ~/vrooo"

echo; [ "$FAIL" = 0 ] && echo "HASIL: siap (tanpa [GAGAL])." || echo "HASIL: ada [GAGAL], perbaiki dulu."
exit "$FAIL"
