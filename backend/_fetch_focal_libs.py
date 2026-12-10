"""One-off: fetch Ubuntu focal (20.04, glibc 2.31) builds of chromium's
shared libs and install their .so members into backend/vc_libs."""
import gzip
import io
import os
import re
import shutil
import subprocess
import urllib.request
from pathlib import Path

MIRROR = "https://mirrors.edge.kernel.org/ubuntu"
INDEXES = [
    "dists/focal-security/main/binary-amd64/Packages.gz",
    "dists/focal-updates/main/binary-amd64/Packages.gz",
    "dists/focal/main/binary-amd64/Packages.gz",
    "dists/focal-security/universe/binary-amd64/Packages.gz",
    "dists/focal-updates/universe/binary-amd64/Packages.gz",
    "dists/focal/universe/binary-amd64/Packages.gz",
]
PKGS = [
    "libcap2", "libblkid1", "libnspr4", "libnss3", "libdbus-1-3",
    "libglib2.0-0", "libatk1.0-0", "libatk-bridge2.0-0", "libatspi2.0-0",
    "libx11-6", "libx11-xcb1", "libxau6", "libxcomposite1", "libxdamage1",
    "libxdmcp6", "libxext6", "libxfixes3", "libxi6", "libxrandr2",
    "libxrender1", "libxcb1", "libgbm1", "libdrm2", "libexpat1",
    "libffi7", "libpcre2-8-0", "libpcre3", "libselinux1", "libsystemd0",
    "libudev1", "libmount1", "libxkbcommon0", "libasound2", "zlib1g",
    "libatomic1", "libuuid1", "libfreetype6", "libfontconfig1",
    "libpng16-16", "libbz2-1.0", "liblzma5", "libzstd1", "libgcrypt20",
    "libncurses6", "libtinfo6",
    "libwayland-server0", "libwayland-client0", "libwayland-egl1",
    "libwayland-cursor0", "libepoxy0", "libxcursor1", "libxinerama1",
    "libxtst6", "libbsd0", "libmd0", "libglvnd0", "libgl1", "libglx0",
]
HERE = Path(__file__).resolve().parent
VC_LIBS = HERE / "vc_libs"
WORK = Path("/tmp/focal-debs")


def fetch(url: str) -> bytes:
    import time as _t
    last = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "vc-build"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except Exception as e:
            last = e
            _t.sleep(2 * (attempt + 1))
    raise RuntimeError(f"fetch failed {url}: {last}")


def load_index(path: str) -> dict:
    try:
        raw = gzip.decompress(fetch(f"{MIRROR}/{path}"))
    except Exception as e:
        print(f"  index fail {path}: {e}")
        return {}
    out = {}
    for block in raw.decode("utf-8", "replace").split("\n\n"):
        m = re.search(r"^Package: (.+)$", block, re.M)
        f = re.search(r"^Filename: (.+)$", block, re.M)
        if m and f:
            out.setdefault(m.group(1).strip(), f.group(1).strip())
    return out


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    VC_LIBS.mkdir(exist_ok=True)  # additive: never wipe — retries must heal

    wanted = {}
    for idx in INDEXES:
        print(f"index {idx} ...")
        found = load_index(idx)
        for p in PKGS:
            if p in found and p not in wanted:
                wanted[p] = found[p]
    absent = [p for p in PKGS if p not in wanted]
    print("absent:", absent)

    so_count = 0
    for pkg, rel in sorted(wanted.items()):
        deb_path = WORK / Path(rel).name
        if not deb_path.exists():
            try:
                deb_path.write_bytes(fetch(f"{MIRROR}/{rel}"))
            except Exception as e:
                print(f"  dl fail {pkg}: {e}")
                continue
        ext = WORK / "x" / pkg
        if ext.exists():
            shutil.rmtree(ext)
        ext.mkdir(parents=True)
        subprocess.run(["dpkg-deb", "-x", str(deb_path), str(ext)],
                       check=True, capture_output=True)
        for sub in ("usr/lib/x86_64-linux-gnu", "lib/x86_64-linux-gnu",
                    "usr/lib", "lib"):
            libdir = ext / sub
            if not libdir.exists():
                continue
            for item in libdir.iterdir():
                if not item.name.endswith(".so") and ".so." not in item.name:
                    continue
                if item.is_dir():
                    continue
                dest = VC_LIBS / item.name
                # dereference symlinks: loader looks up the SONAME name
                shutil.copy2(item, dest, follow_symlinks=True)
                os.chmod(dest, 0o755)
                so_count += 1
    print(f"installed {so_count} .so entries -> {VC_LIBS}")
    total = sum(f.stat().st_size for f in VC_LIBS.iterdir())
    print(f"vc_libs total {total / 2**20:.1f} MB")

    # verify glibc requirements <= 2.31
    worst = {}
    for f in VC_LIBS.iterdir():
        try:
            t = subprocess.run(["objdump", "-T", str(f)],
                               capture_output=True, text=True).stdout
        except Exception:
            continue
        vers = re.findall(r"GLIBC_([0-9.]+)", t)
        if vers:
            mx = max(vers, key=lambda v: [int(x) for x in v.split(".")])
            worst[f.name] = mx
    bad = {k: v for k, v in worst.items()
           if [int(x) for x in v.split(".")] > [2, 31]}
    print("glibc>2.31 violators:", bad or "NONE")
    print("sample:", dict(list(sorted(worst.items()))[:8]))


if __name__ == "__main__":
    main()
