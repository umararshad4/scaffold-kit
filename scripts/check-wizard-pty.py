"""Exercise the actual Node CLI in a Unix terminal. Run: python3 scripts/check-wizard-pty.py"""
import errno
import fcntl
import json
import os
from pathlib import Path
import pty
import re
import select
import shutil
import signal
import struct
import subprocess
import tempfile
import termios
import time

CLI = Path(__file__).resolve().parents[1] / "cli.mjs"
NODE = shutil.which("node")
CSI = re.compile(rb"\x1b\[[0-?]*[ -/]*[@-~]")
ENTER, UP, DOWN, LEFT, SHIFT_TAB = b"\r", b"\x1b[A", b"\x1b[B", b"\x1b[D", b"\x1b[Z"


class Session:
    def __init__(self, directory, *args, term="xterm-256color"):
        self.master, self.slave = pty.openpty()
        self.original = termios.tcgetattr(self.slave)
        self.resize(96, 25)
        env = {**os.environ, "TERM": term, "SCAFFOLD_KIT_CONFIG_DIR": str(Path(directory) / ".test-settings")}
        self.proc = subprocess.Popen([NODE, CLI, *args], cwd=directory, env=env, start_new_session=True,
                                     stdin=self.slave, stdout=self.slave, stderr=self.slave)
        self.transcript = bytearray()
        self.marker = 0

    def resize(self, columns, rows):
        fcntl.ioctl(self.slave, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))
        if hasattr(self, "proc"):
            os.kill(self.proc.pid, signal.SIGWINCH)

    def wait(self, needle):
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            plain = CSI.sub(b"", self.transcript[self.marker:]).decode(errors="replace")
            if needle in plain:
                self.marker = len(self.transcript)
                return plain
            if select.select([self.master], [], [], 0.15)[0]:
                try:
                    self.transcript.extend(os.read(self.master, 65536))
                except OSError as err:
                    if err.errno != errno.EIO:
                        raise
                    break
        raise AssertionError(f"Expected {needle!r} in terminal output:\n{plain[-3500:]}")

    def send(self, keys, expected):
        os.write(self.master, keys)
        return self.wait(expected)

    def finish(self, status):
        # A real terminal consumes the last redraw as the process exits. Long search strings
        # can otherwise fill the PTY buffer and make the child wait for its final write.
        deadline = time.monotonic() + 5
        while self.proc.poll() is None and time.monotonic() < deadline:
            if select.select([self.master], [], [], 0.05)[0]:
                self.transcript.extend(os.read(self.master, 65536))
        assert self.proc.wait(timeout=5) == status, self.proc.returncode
        # The parent still owns a slave descriptor, so terminal attributes remain inspectable after exit.
        restored = termios.tcgetattr(self.slave)
        assert (restored[3] & (termios.ECHO | termios.ICANON)) == (self.original[3] & (termios.ECHO | termios.ICANON))

    def __enter__(self):
        return self

    def __exit__(self, *_):
        if self.proc.poll() is None:
            self.proc.kill()
            self.proc.wait()
        os.close(self.master)
        os.close(self.slave)


def check(directory):
    with Session(directory) as ui:
        ui.wait("Start a project")
        ui.send(b"/no-matching-starter", "No matches")
        ui.send(b"\x1b", "Build a custom stack")
        ui.send(b"Browse the catalog" + ENTER, "Browse by category")
        ui.send(b"/shadcn" + ENTER, "Vite frontends  (--frontend)")
        ui.send(LEFT, "Browse by category")
        ui.send(LEFT, "Start a project")
        ui.send(b"/Build a custom stack" + ENTER, "Name your project")
        ui.send(b"INVALID" + ENTER, "lowercase")
        ui.send(b"\x15service" + ENTER, "Project type")
        ui.send(b"/API" + ENTER, "Backend framework")
        ui.send(b"FastAPI" + ENTER, "Choose add-ons")
        ui.send(b"SQLite ", "☑ SQLite")
        ui.send(ENTER, "Review project")
        assert not (directory / "service").exists()
        ui.send(DOWN + DOWN + ENTER, "Generated files")
        ui.send(b"/pyproject.toml" + ENTER, "Files / service")
        ui.send(LEFT, "Generated files")
        ui.send(SHIFT_TAB, "Review / service")
        ui.resize(38, 12)
        ui.wait("Review project")
        ui.send(b"\x1b[H" + ENTER, "Created ")
        ui.finish(0)
        assert b"\x1b[?1049h" in ui.transcript and b"\x1b[?1049l" in ui.transcript

    root = directory / "service"
    stack = json.loads((root / "stackkit.json").read_text())
    assert (stack["mode"], stack["backend"], stack["database"]) == ("backend", "fastapi", "sqlite"), stack
    assert "pm" not in stack and not (root / ".venv").exists()

    with Session(directory, "create", "typed-app", "--wizard") as ui:
        ui.wait("Start a project")
        ui.send(ENTER, "Project type")
        ui.send(ENTER, "Frontend framework")
        ui.send(ENTER, "Backend framework")
        ui.send(b"/Hono" + ENTER, "API runtime")
        ui.send(b"/Bun" + ENTER, "JS package manager")
        ui.send(LEFT, "API runtime")
        ui.send(ENTER, "JS package manager")
        ui.send(b"/pnpm" + ENTER, "Router")
        ui.send(b"/TanStack" + ENTER, "UI components")
        ui.send(b"shadcn/ui (Radix)" + ENTER, "Choose add-ons")
        ui.send(b"Drizzle", "Drizzle needs")
        ui.send(b"\x1b", "Tailwind")
        ui.send(b"PostgreSQL ", "☑ PostgreSQL")
        ui.send(b"Drizzle ", "☑ Drizzle")
        ui.send(b"Docker ", "☑ Docker")
        ui.send(b"Biome ", "☑ Biome")
        ui.send(b"Vitest ", "☑ Vitest")
        ui.send(b"CI ", "☑ GitHub Actions")
        ui.send(b"tags ", "☑ Tagged GitHub Releases")
        ui.send(ENTER, "Review project")
        ui.send(ENTER, "Created ")
        ui.finish(0)
    typed = json.loads((directory / "typed-app" / "stackkit.json").read_text())
    assert (typed["frontend"], typed["backend"], typed["runtime"], typed["pm"]) == ("react", "hono", "bun", "pnpm")
    assert (typed["ui"], typed["router"], typed["language"], typed["style"]) == ("shadcn-radix", "tanstack-router", "typescript", "tailwind")

    assert (typed["lint"], typed["testing"]) == ("biome", "vitest")
    assert (typed["database"], typed["orm"], typed["deploy"], typed["ci"], typed["release"]) == ("postgres", "drizzle", "docker", True, "tags")

    for framework, generator in [("Next.js", "create-next-app"), ("Astro", "create-astro"), ("NestJS", "@nestjs/cli"),
                                 ("Nuxt", "create-nuxt"), ("TanStack Start", "@tanstack/cli")]:
        with Session(directory, "plan", "native-demo", "--wizard") as ui:
            ui.wait("Start a project")
            ui.send(b"/official" + ENTER, "Choose a framework")
            if framework == "TanStack Start":
                ui.send(b"/TanStack Start" + ENTER, "UI components")
                ui.send(DOWN + ENTER, "Package manager")
            else:
                ui.send(b"/" + framework.encode() + ENTER, "Package manager")
            ui.send(ENTER, "Review official starter")
            ui.send(ENTER, generator)
            ui.finish(0)
        assert not (directory / "native-demo").exists()

    with Session(directory, "create", "interrupted", "--wizard") as ui:
        ui.wait("Start a project")
        ui.send(b"/preset" + ENTER, "Choose a preset")
        ui.send(ENTER, "Review project")
        ui.send(b"\x03", "Cancelled.")
        ui.finish(130)
    assert not (directory / "interrupted").exists()

    with Session(directory, "create", "escape", "--wizard") as ui:
        ui.wait("Start a project")
        ui.send(b"\x1b", "Cancelled.")
        ui.finish(130)
    assert not (directory / "escape").exists()

    with Session(directory, "plan", "dry", "--wizard", term="dumb") as ui:
        ui.wait("Choice [1]")
        ui.send(b"2" + ENTER, "Choose a preset")
        ui.send(b"web" + ENTER, "Review project")
        ui.send(b"edit" + ENTER, "Customize your stack")
        ui.send(b"addons" + ENTER, "Choose add-ons")
        ui.send(b"Drizzle" + ENTER, "Drizzle needs")
        ui.send(b"Tailwind CSS" + ENTER, "[x] Tailwind CSS")
        ui.send(ENTER, "Customize your stack")
        ui.send(b"review" + ENTER, "Review project")
        ui.send(ENTER, "Install: ")
        ui.finish(0)
        assert b"\x1b[" not in ui.transcript
    assert not (directory / "dry").exists()


def check_workspace(directory):
    root = directory / "portal"
    subprocess.run([NODE, CLI, "create", root, "--preset", "web"], check=True, stdout=subprocess.DEVNULL)
    guide = root / "README.md"
    guide.write_text("# Team notes\n\n" + guide.read_text())
    with Session(root) as ui:
        ui.wait("Manage this project")
        ui.send(b"/Inspect recipe" + ENTER, "modified  README.md")
        ui.send(ENTER, "Manage this project")
        ui.send(b"/Check environment" + ENTER, "Environment checks")
        ui.send(LEFT, "Manage this project")
        ui.send(b"/Tailwind" + ENTER, "Review file changes")
        ui.send(b"/package.json" + ENTER, "diff --git")
        ui.send(LEFT, "Review file changes")
        ui.send(b"/Apply changes" + ENTER, "Write the reviewed changes?")
        ui.send(ENTER, "Review file changes")
        assert json.loads((root / "stackkit.json").read_text())["style"] == "css"
        styles = root / "src/styles.css"
        styles.write_text(styles.read_text() + "\n.customer { color: teal; }\n")
        ui.send(b"/Apply changes" + ENTER, "Write the reviewed changes?")
        ui.send(DOWN + ENTER, "changed since your preview")
        assert json.loads((root / "stackkit.json").read_text())["style"] == "css"
        ui.send(ENTER, "Manage this project")
        ui.send(b"/Tailwind" + ENTER, "Review file changes")
        ui.send(b"/Apply changes" + ENTER, "Write the reviewed changes?")
        ui.send(DOWN + ENTER, "Changes applied")
        ui.send(ENTER, "Manage this project")
        ui.send(b"/Tailwind" + ENTER, "Already up to date")
        ui.send(ENTER, "Manage this project")
        os.write(ui.master, b"/Close workspace" + ENTER)
        ui.finish(0)
    assert json.loads((root / "stackkit.json").read_text())["style"] == "tailwind"
    assert guide.read_text().startswith("# Team notes")
    assert ".customer { color: teal; }" in styles.read_text()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="scaffold-kit-pty-") as temporary:
        check(Path(temporary))
        check_workspace(Path(temporary))
    print("PASS · categorized browsing, guided React/Hono/Bun and Python stacks, all five official starters, presets, validation, editing, file preview, resize, creation, cancellation, plain read-only planning, and workspace review/apply")
