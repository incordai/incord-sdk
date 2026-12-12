"""SHA-256 verified binary resolver and atomic installer for closed-source Incord engines."""

from __future__ import annotations

import errno
import hashlib
import os
import platform
import shutil
import tarfile
import tempfile
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping, Optional

from .errors import IncordBinaryError

TARGETS: dict[tuple[str, str], str] = {
    ("Linux", "x86_64"): "x86_64-unknown-linux-gnu",
    ("Linux", "aarch64"): "aarch64-unknown-linux-gnu",
    ("Darwin", "x86_64"): "x86_64-apple-darwin",
    ("Darwin", "arm64"): "aarch64-apple-darwin",
    ("Windows", "AMD64"): "x86_64-pc-windows-msvc",
}

_NO_HARD_LINKS = frozenset({errno.EPERM, errno.ENOSYS, errno.ENOTSUP, errno.EOPNOTSUPP})


@dataclass(frozen=True)
class BinarySpec:
    product: str  # "insi" | "inmem" | "incode" | "inveda" | "inagent" | "inbrowse" | "incu" | "insbx" | "watchman"
    version: str
    release_repo: str
    checksums: Optional[Mapping[str, str]] = None
    download_base: Optional[str] = None
    cache_dir: Optional[Path] = None
    binary_path: Optional[Path] = None


def rust_target(system: Optional[str] = None, machine: Optional[str] = None) -> Optional[str]:
    return TARGETS.get((system or platform.system(), machine or platform.machine()))


def archive_name(product: str, version: str, target: str) -> str:
    return f"{product}-v{version}-{target}.tar.gz"


def executable_name(product: str, system: Optional[str] = None) -> str:
    return f"{product}.exe" if (system or platform.system()) == "Windows" else product


def default_cache_dir(env: Mapping[str, str] = os.environ) -> Path:
    if env.get("INCORD_CACHE_DIR"):
        return Path(env["INCORD_CACHE_DIR"])
    if platform.system() == "Windows" and env.get("LOCALAPPDATA"):
        return Path(env["LOCALAPPDATA"]) / "incord" / "bin"
    return Path(env.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "incord" / "bin"


def expected_sha256(checksums: Optional[Mapping[str, str]], file_name: str) -> str:
    want = checksums.get(file_name) if checksums else None
    if not isinstance(want, str) or len(want) != 64 or any(c not in "0123456789abcdef" for c in want):
        raise IncordBinaryError(
            f"No pinned SHA-256 checksum for {file_name}; refusing unverified download."
        )
    return want


def _bundle_aliases(product: str) -> tuple[str, ...]:
    if product == "inbrowse":
        return ("inbrowse", "web-reader")
    if product == "inmem":
        return ("inmem", "incord-memory-service")
    return (product,)


def watchman_bundle_candidates(
    product: str,
    *,
    system: Optional[str] = None,
    env: Mapping[str, str] = os.environ,
) -> list[Path]:
    """Standard Watchman Desktop and ~/.incord/bin sidecar locations across macOS, Windows, and Linux."""
    sys_name = system or platform.system()
    exes = [executable_name(name, sys_name) for name in _bundle_aliases(product)]
    home = Path(env.get("HOME") or env.get("USERPROFILE") or str(Path.home()))
    dirs: list[Path] = [home / ".incord" / "bin"]

    if sys_name == "Darwin":
        dirs.extend(
            [
                Path("/Applications/Watchman.app/Contents/MacOS"),
                home / "Applications" / "Watchman.app" / "Contents" / "MacOS",
            ]
        )
    elif sys_name == "Windows":
        if env.get("LOCALAPPDATA"):
            local_app = Path(env["LOCALAPPDATA"])
            dirs.extend([local_app / "Watchman", local_app / "Programs" / "Watchman"])
        if env.get("ProgramFiles"):
            dirs.append(Path(env["ProgramFiles"]) / "Watchman")
        if env.get("ProgramFiles(x86)"):
            dirs.append(Path(env["ProgramFiles(x86)"]) / "Watchman")
    else:
        dirs.extend([home / ".local" / "bin", Path("/usr/local/bin"), Path("/usr/bin")])

    return [d / exe for d in dirs for exe in exes]


def find_local_binary(
    product: str,
    *,
    binary_path: Optional[Path] = None,
    env: Mapping[str, str] = os.environ,
) -> Optional[Path]:
    upper = product.upper()
    candidates = [
        str(binary_path) if binary_path else None,
        env.get(f"INCORD_{upper}_BIN"),
        env.get(f"{upper}_BIN"),
    ]
    for raw in candidates:
        if raw and raw.strip():
            p = Path(raw)
            if p.is_file():
                return p

    for alias in _bundle_aliases(product):
        on_path = shutil.which(executable_name(alias), path=env.get("PATH"))
        if on_path:
            return Path(on_path)

    if env.get("INCORD_DISABLE_WATCHMAN_DISCOVERY") != "1":
        for bundled in watchman_bundle_candidates(product, env=env):
            if bundled.is_file():
                return bundled

    return None


def _read_archive(base: str, name: str, version: str) -> bytes:
    if base.startswith("https://"):
        req = urllib.request.Request(
            f"{base.rstrip('/')}/{name}",
            headers={"User-Agent": f"incord-sdk-py/{version}"},
        )
        with urllib.request.urlopen(req, timeout=120) as resp:
            return resp.read()
    if "://" in base:
        raise IncordBinaryError(f"Only https:// URLs or a local directory are permitted: {base}")
    archive_file = Path(base) / name
    if not archive_file.is_file():
        raise IncordBinaryError(f"Archive not found in local mirror: {archive_file}")
    return archive_file.read_bytes()


def ensure_binary(spec: BinarySpec, *, env: Mapping[str, str] = os.environ) -> Path:
    """Resolve local binary or download, SHA-256 verify, and atomically cache it."""
    existing = find_local_binary(spec.product, binary_path=spec.binary_path, env=env)
    if existing:
        return existing

    tgt = rust_target()
    if not tgt:
        raise IncordBinaryError(
            f"Unsupported platform {platform.system()}-{platform.machine()} for {spec.product}."
        )

    exe = executable_name(spec.product)
    root = spec.cache_dir or default_cache_dir(env)
    dest = root / spec.product / spec.version / tgt / exe
    if dest.is_file():
        return dest

    name = archive_name(spec.product, spec.version, tgt)
    want = expected_sha256(spec.checksums, name)
    base = (
        spec.download_base
        or env.get(f"INCORD_{spec.product.upper()}_DOWNLOAD_BASE")
        or env.get("INCORD_DOWNLOAD_BASE")
        or f"https://github.com/{spec.release_repo}/releases/download/v{spec.version}"
    )

    data = _read_archive(base, name, spec.version)
    got = hashlib.sha256(data).hexdigest()
    if got != want:
        raise IncordBinaryError(
            f"{name}: SHA-256 mismatch (got {got}, expected {want}); refusing to install."
        )

    with tempfile.TemporaryDirectory(prefix=f"incord-{spec.product}-") as work:
        archive = Path(work) / name
        archive.write_bytes(data)
        with tarfile.open(archive, "r:gz") as tar:
            members = tar.getmembers()
            if len(members) != 1 or members[0].name != exe or not members[0].isfile():
                raise IncordBinaryError(
                    f"{name} must contain only a single regular {exe} binary"
                )
            extracted = tar.extractfile(members[0])
            if extracted is None:
                raise IncordBinaryError(f"{name} holds no binary payload")
            payload = extracted.read()

        dest.parent.mkdir(parents=True, exist_ok=True)
        fd, staged_name = tempfile.mkstemp(prefix=f".{spec.product}-", suffix=".part", dir=dest.parent)
        staged = Path(staged_name)
        try:
            with os.fdopen(fd, "wb") as out:
                out.write(payload)
            staged.chmod(0o755)
            try:
                if os.name == "nt":
                    os.rename(staged, dest)
                else:
                    try:
                        os.link(staged, dest)
                    except OSError as exc:
                        if exc.errno not in _NO_HARD_LINKS:
                            raise
                        if os.path.lexists(dest):
                            raise FileExistsError(errno.EEXIST, "binary already published", str(dest))
                        os.replace(staged, dest)
            except FileExistsError:
                if not dest.is_file():
                    raise
        finally:
            staged.unlink(missing_ok=True)
    return dest
