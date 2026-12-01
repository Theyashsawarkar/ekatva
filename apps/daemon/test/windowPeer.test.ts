import type { Socket } from "node:net";
import { describe, expect, it } from "vitest";
import { type PeerDeps, parseSs, untrustedWindow } from "../src/services/windowPeer.js";

const SS = [
  'u_str ESTAB 0      0      /run/user/1000/ekatva-root.sock 1001 * 2002 users:(("ekatva-daemon",pid=10,fd=33))',
  'u_str ESTAB 0      0      * 2002 * 1001 users:(("python3",pid=77,fd=5))',
].join("\n");

const deps = (over: Partial<PeerDeps> & { cmdline?: string; ppidOf?: number } = {}): PeerDeps => ({
  ourInode: () => "1001",
  ss: () => SS,
  readProc: (_pid, file) =>
    file === "status"
      ? `Name:\tpython3\nPPid:\t${over.ppidOf ?? 500}\n`
      : (over.cmdline ?? "/usr/bin/python3\0-I\0/usr/local/lib/dvarapala/dialog.py\0/run/x\0"),
  readlink: () => "/usr/bin/python3.14",
  realpath: (p) => (p === "/usr/bin/python3" ? "/usr/bin/python3.14" : p),
  stat: () => ({ uid: 0, mode: 0o100755 }),
  ppid: 500,
  ptraceScope: () => 1,
  ...over,
});
const sock = {} as Socket;

describe("windowPeer: who gets the laptop's password", () => {
  it("reads the kernel's socket table", () => {
    expect(parseSs(SS).get("1001")).toEqual({ peer: "2002", pid: 10 });
    expect(parseSs(SS).get("2002")).toEqual({ peer: "1001", pid: 77 });
  });

  it("trusts dvarapala's (and pramana's) root-owned window started by your systemd", () => {
    expect(untrustedWindow(sock, deps())).toBeNull();
    expect(
      untrustedWindow(
        sock,
        deps({ cmdline: "/usr/bin/python3\0-I\0/usr/local/lib/pramana/agent.py\0" }),
      ),
    ).toBeNull();
  });

  it("refuses an agent's own process, a script elsewhere, or one started by the asker", () => {
    expect(untrustedWindow(sock, deps({ cmdline: "node\0/tmp/fake-window.js\0" }))).toMatch(
      /isn't/,
    );
    expect(
      untrustedWindow(
        sock,
        deps({ cmdline: "/usr/bin/python3\0/usr/local/lib/dvarapala/dialog.py\0" }),
      ),
    ).toMatch(/isn't/);
    expect(untrustedWindow(sock, deps({ ppidOf: 4242 }))).toMatch(/systemd/);
  });

  it("refuses a copy that you could change, or a process not running what it names", () => {
    expect(untrustedWindow(sock, deps({ stat: () => ({ uid: 1000, mode: 0o100755 }) }))).toMatch(
      /root's/,
    );
    expect(untrustedWindow(sock, deps({ stat: () => ({ uid: 0, mode: 0o100777 }) }))).toMatch(
      /root's/,
    );
    expect(untrustedWindow(sock, deps({ readlink: () => "/home/u/evil" }))).toMatch(/interpreter/);
  });

  it("refuses when any program could read the window's memory, or the peer is unknown", () => {
    expect(untrustedWindow(sock, deps({ ptraceScope: () => 0 }))).toMatch(/ptrace/);
    expect(untrustedWindow(sock, deps({ ourInode: () => null }))).toMatch(/can't tell/);
    expect(untrustedWindow(sock, deps({ ss: () => "" }))).toMatch(/can't tell/);
  });
});
