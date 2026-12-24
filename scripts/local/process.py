"""Validate the launch token and signal only the process pinned by a Linux pidfd."""

import os
import select
import signal
import sys
from contextlib import suppress
from pathlib import Path

action, pid_text, token, port = sys.argv[1:]
if not pid_text.isascii() or not pid_text.isdecimal() or len(pid_text) > 10 or not token:
    sys.exit(1)
pid = int(pid_text)
if not 1 < pid < 2**31:
    sys.exit(1)

proc = Path("/proc") / pid_text
try:
    fd = os.pidfd_open(pid)
    poll = select.poll()
    poll.register(fd, select.POLLIN)
    marker = b"HEXP_LOCAL_RUN=" + token.encode()
    if marker not in (proc / "environ").read_bytes().split(b"\0") or poll.poll(0):
        sys.exit(1)

    if action == "stop":
        signal.pidfd_send_signal(fd, signal.SIGTERM)
        sys.exit(2 if not poll.poll(5000) else 0)

    if action == "listening":
        sockets = set()
        for entry in (proc / "fd").iterdir():
            with suppress(FileNotFoundError):
                sockets.add(os.readlink(entry))
        address = f"0100007F:{int(port):04X}"
        for line in (proc / "net/tcp").read_text().splitlines()[1:]:
            fields = line.split()
            if fields[1] == address and fields[3] == "0A" and f"socket:[{fields[9]}]" in sockets:
                sys.exit(0)
        sys.exit(1)
except (FileNotFoundError, ProcessLookupError):
    sys.exit(1)
except PermissionError:
    sys.exit(3)
