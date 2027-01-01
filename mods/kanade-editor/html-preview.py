"""Serve one saved HTML page and its web assets to a local browser.
Adapted from Anthodev/herdr-kumi's kumi-file-editor/html-preview.py,
a Herdr Power Tools file-editor clone (Apache-2.0). Kanade supplies the
project root and restricts file access for local and remote previews.
"""

import contextlib
import http.server
import inspect
import mimetypes
import os
import re
import secrets
import subprocess
import sys
import threading
import time
from pathlib import PurePosixPath
from typing import cast
from urllib.parse import quote, unquote

# Herdr caps exec stdout at 8 MiB. Keep one byte for overflow detection.
MAX_ASSET = 8 * 1024 * 1024 - 1
IDLE = 15 * 60
ASSETS = {
    ".css", ".js", ".mjs", ".wasm", ".woff", ".woff2", ".ttf", ".otf",
    ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".avif", ".ico",
    ".mp3", ".wav", ".ogg", ".mp4", ".webm", ".vtt",
}
PRIVATE = re.compile(
    r"(?:^|[._-])(?:env|(?:client)?secrets?|credentials?|passwords?|private|(?:api)?keys?|service[._-]?accounts?)(?:[._-]|$)",
    re.IGNORECASE,
)
SETTINGS = re.compile(r"(?:^|[._-])(?:config|(?:access|refresh)?tokens?)(?:[._-]|$)", re.IGNORECASE)


def web_asset(parts, suffix):
    # JSON is project data only under assets/, not general repository metadata.
    if suffix not in ASSETS and not (suffix == ".json" and parts[0] == "assets"):
        return False
    if any(map(PRIVATE.search, parts)):
        return False
    # Config and tokens are common stylesheet names, but risky scripts or data.
    return suffix not in (".js", ".mjs", ".json") or not any(map(SETTINGS.search, parts))


def read_file(path, limit):
    """Walk without following links, including when a directory is replaced mid-read."""
    import os
    import stat

    folders = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    directory = os.open("/", folders)
    try:
        *parents, name = path[1:].split("/")
        for part in parents:
            child = os.open(part, folders, dir_fd=directory)
            os.close(directory)
            directory = child
        if not stat.S_ISREG(os.stat(name, dir_fd=directory, follow_symlinks=False).st_mode):
            raise FileNotFoundError
        fd = os.open(name, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW | os.O_NOCTTY, dir_fd=directory)
    finally:
        os.close(directory)
    with os.fdopen(fd, "rb") as stream:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > limit:
            raise FileNotFoundError
        return stream.read(limit + 1)


# Run the same reader there; neither filenames nor machine names are shell code.
REMOTE = inspect.getsource(read_file) + """
import sys
sys.stdout.buffer.write(read_file(sys.argv[1], int(sys.argv[2])))
"""


class Project:
    def __init__(self, path, machine, root):
        file = PurePosixPath(path)
        # The editor supplies lib/repo.js's topOf on the file's machine.
        self.root = PurePosixPath(root) if root else file.parent
        self.machine = machine
        if not file.is_absolute() or file.suffix.lower() not in (".html", ".htm"):
            raise ValueError
        # The chosen page may be under a hidden directory, but not a dotfile.
        # Reject traversal even above the project root.
        if self.root == self.root.parent or ".." in file.parts or file.name.startswith("."):
            raise ValueError
        if machine.startswith("-") or (machine and not machine.strip()):
            raise ValueError
        self.page = file.relative_to(self.root).as_posix()
        self.read(self.page)  # Don't launch the browser for a missing or inaccessible file.

    def read(self, relative):
        if "\\" in relative or not relative.isprintable():
            raise FileNotFoundError
        file = self.root / relative
        if relative != self.page:
            parts = relative.split("/")
            if any(not p or p.startswith(".") for p in parts):
                raise FileNotFoundError
            if not web_asset(parts, file.suffix.lower()):
                raise FileNotFoundError
        if self.machine:
            data = subprocess.check_output(
                ["hc", "exec", "--on", self.machine, "--timeout", "6", "--",
                 "python3", "-I", "-c", REMOTE, str(file), str(MAX_ASSET)],
                stderr=subprocess.DEVNULL, timeout=8,
            )
        else:
            data = read_file(str(file), MAX_ASSET)
        if len(data) > MAX_ASSET:
            raise FileNotFoundError
        return data


class Server(http.server.ThreadingHTTPServer):
    def __init__(self, project):
        super().__init__(("127.0.0.1", 0), Request)
        self.project = project
        self.host = f"127.0.0.1:{self.server_port}"
        self.token = secrets.token_urlsafe(24)
        self.cookie = f"herdr_html_{self.server_port}={self.token}"
        self.url = f"http://{self.host}/{quote(project.page)}?__herdr_preview={self.token}"
        self.last = time.monotonic()
        self.readers = threading.BoundedSemaphore(6)


class Request(http.server.BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, format: str, *args: object) -> None:
        pass

    def do_GET(self):
        server = cast(Server, self.server)
        path, _, query = self.path.partition("?")
        ticket = query == f"__herdr_preview={server.token}"
        cookies = (c.strip() for c in self.headers.get("Cookie", "").split(";"))
        if (self.headers.get_all("Host") != [server.host] or not path.startswith("/")
                or self.headers.get("Sec-Fetch-Site") not in (None, "none", "same-origin")
                or self.headers.get("Origin", f"http://{server.host}") != f"http://{server.host}"
                or not (ticket or server.cookie in cookies)):
            self.send_error(404)
            return
        try:
            relative = unquote(path[1:], errors="strict")
            with server.readers:
                data = server.project.read(relative)
        except (OSError, ValueError, subprocess.SubprocessError):
            self.send_error(404)
            return
        server.last = time.monotonic()
        # Guess by extension only: a filename can itself look like a data: URL.
        mime = mimetypes.guess_type("asset" + PurePosixPath(relative).suffix.lower())[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "worker-src 'none'; frame-ancestors 'none'")
        if ticket:
            self.send_header("Set-Cookie", f"{server.cookie}; Path=/; HttpOnly; SameSite=Strict")
        self.end_headers()
        with contextlib.suppress(BrokenPipeError, ConnectionResetError):
            self.wfile.write(data)


def serve(path, machine, root=""):
    with Server(Project(path, machine, root)) as server:
        print(server.url, flush=True)
        sys.stdout.close()
        server.timeout = min(15, IDLE)
        while time.monotonic() - server.last < IDLE:
            server.handle_request()


def browser(path, machine, root=""):
    with subprocess.Popen(
        [sys.executable, "-I", __file__, "serve", path, machine, root],
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        start_new_session=True, text=True,
    ) as process:
        if process.stdout is None:
            raise RuntimeError
        url = process.stdout.readline().strip()
        if not url:
            raise RuntimeError
        print(url, flush=True)
        # Leave the server alive for reloads; Popen.__exit__ would wait for it.
        os._exit(0)


if __name__ == "__main__":
    try:
        if len(sys.argv) not in (4, 5) or sys.argv[1] not in ("browser", "serve"):
            raise ValueError
        {"browser": browser, "serve": serve}[sys.argv[1]](*sys.argv[2:])
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError):
        sys.exit("Could not start the HTML preview server.")
