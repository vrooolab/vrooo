#!/usr/bin/env bash
# Memasang Node.js dari tarball resmi nodejs.org ke ~/.local/opt/node, tanpa root. Idempotent: aman dijalankan ulang.
# Node 24 atau lebih baru tidak tersedia di apt Debian 13, jadi tarball resmi dipakai dan SHA256-nya diverifikasi.
#
# Jalankan di Pi sebagai pengguna biasa:   bash install-node.sh
# Variabel: NODE_VERSION (bawaan v24.24.0), NODE_PREFIX (bawaan ~/.local/opt/node).
# Opsi: --dry-run  hanya menampilkan apa yang akan dilakukan.
set -euo pipefail

NODE_VERSION="${NODE_VERSION:-v24.24.0}"
PREFIX="${NODE_PREFIX:-$HOME/.local/opt/node}"
DRY=0; [ "${1:-}" = "--dry-run" ] && DRY=1
[ "$EUID" -ne 0 ] || { echo "Jalankan sebagai pengguna biasa, bukan root (Node dipasang di direktori pengguna)." >&2; exit 1; }

case "$(uname -m)" in
  aarch64) ARCH=arm64 ;;
  x86_64)  ARCH=x64 ;;
  *) echo "Arsitektur $(uname -m) tidak didukung skrip ini." >&2; exit 1 ;;
esac
run() { if [ "$DRY" = 1 ]; then echo "[dry-run] $*"; else "$@"; fi; }

# PATH untuk shell login (.profile) dan shell non-interaktif seperti `ssh host perintah` (.bashrc, harus di baris atas
# karena Debian menghentikan .bashrc lebih awal untuk shell non-interaktif).
LINE='export PATH=$HOME/.local/opt/node/bin:$PATH'
ensure_path() {
  if [ "$PREFIX" != "$HOME/.local/opt/node" ]; then echo "NODE_PREFIX khusus: tambahkan $PREFIX/bin ke PATH sendiri."; return; fi
  grep -qxF "$LINE" "$HOME/.profile" 2>/dev/null || { echo ">> Menambah PATH ke ~/.profile"; run sh -c "echo '$LINE' >> \"$HOME/.profile\""; }
  grep -qxF "$LINE" "$HOME/.bashrc" 2>/dev/null || { echo ">> Menambah PATH ke ~/.bashrc"; run sh -c "{ echo '$LINE'; cat \"$HOME/.bashrc\" 2>/dev/null; } > \"$HOME/.bashrc.new\" && mv \"$HOME/.bashrc.new\" \"$HOME/.bashrc\""; }
}

if [ -x "$PREFIX/bin/node" ] && [ "$("$PREFIX/bin/node" -v)" = "$NODE_VERSION" ]; then
  echo "Node $NODE_VERSION sudah terpasang di $PREFIX, dilewati."
  ensure_path; exit 0
fi

NAME="node-$NODE_VERSION-linux-$ARCH"
BASE="https://nodejs.org/dist/$NODE_VERSION"
echo ">> Memasang Node $NODE_VERSION ($ARCH) ke $PREFIX"
if [ "$DRY" = 1 ]; then
  echo "[dry-run] unduh $BASE/$NAME.tar.xz dan $BASE/SHASUMS256.txt, verifikasi SHA256, ekstrak ke $PREFIX"
  ensure_path; exit 0
fi

# /tmp di Raspberry Pi adalah tmpfs (kecil), jadi unduh ke disk.
WORK="$(mktemp -d -p "$HOME" .node-install.XXXXXX)"; trap 'rm -rf "$WORK"' EXIT
curl -fsSL --retry 3 -o "$WORK/$NAME.tar.xz" "$BASE/$NAME.tar.xz"
curl -fsSL --retry 3 -o "$WORK/SHASUMS256.txt" "$BASE/SHASUMS256.txt"
( cd "$WORK" && grep " $NAME.tar.xz\$" SHASUMS256.txt | sha256sum -c - ) || { echo "SHA256 TIDAK COCOK, dibatalkan." >&2; exit 1; }

mkdir -p "$WORK/x" "$(dirname "$PREFIX")"
tar -xJf "$WORK/$NAME.tar.xz" -C "$WORK/x" --strip-components=1
rm -rf "$PREFIX.old"; [ -d "$PREFIX" ] && mv "$PREFIX" "$PREFIX.old"
mv "$WORK/x" "$PREFIX"; rm -rf "$PREFIX.old"
ensure_path
echo "Selesai: $("$PREFIX/bin/node" -v), npm $("$PREFIX/bin/npm" -v). Buka sesi shell baru agar PATH aktif."
