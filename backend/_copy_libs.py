"""One-off: copy chromium's shared-library deps (except core libc family)
into backend/vc_libs so the Vercel runtime can launch headless shell."""
import glob
import os
import shutil
import subprocess
from pathlib import Path

CANDIDATES = glob.glob(
    "/tmp/pw-browsers/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell")
if not CANDIDATES:
    raise SystemExit("no local shell binary found")
BIN = CANDIDATES[0]

CORE = {
    "linux-vdso.so.1", "libc.so.6", "libm.so.6", "libpthread.so.0",
    "libdl.so.2", "librt.so.1", "ld-linux-x86-64.so.2",
    "libgcc_s.so.1", "libstdc++.so.6",
}

out = Path(__file__).resolve().parent / "vc_libs"
out.mkdir(exist_ok=True)

copied, missing = [], []
res = subprocess.run(["ldd", BIN], capture_output=True, text=True)
for line in res.stdout.splitlines():
    line = line.strip()
    if "=>" not in line:
        continue
    soname = line.split("=>")[0].strip().split()[0]
    if soname in CORE:
        continue
    if "not found" in line:
        missing.append(soname)
        continue
    path = line.split("=>")[1].strip().split(" ")[0]
    if not path.startswith("/") or not os.path.exists(path):
        missing.append(soname)
        continue
    dest = out / soname
    if not dest.exists():
        shutil.copy2(path, dest, follow_symlinks=True)
        os.chmod(dest, 0o755)
    copied.append(soname)

print(f"copied {len(copied)} libs")
print("missing:", missing)
total = sum(f.stat().st_size for f in out.iterdir() if f.is_file())
print(f"vc_libs total: {total / 2**20:.1f} MB")
print(sorted(p.name for p in out.iterdir()))
