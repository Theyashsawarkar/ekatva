import type { Socket } from "node:net";
import { describe, expect, it } from "vitest";
import { execArgv, type PeerDeps, untrustedWindow } from "../src/services/windowPeer.js";

const DIALOG_START =
  "{ path=/usr/bin/env ; argv[]=/usr/bin/env -i WAYLAND_DISPLAY=wayland-1 XDG_RUNTIME_DIR=/run/user/1000 HOME=/home/u LANG=C.UTF-8 XDG_CONFIG_HOME=/usr/local/lib/dvarapala/config XDG_DATA_HOME=/usr/local/lib/dvarapala/data XDG_DATA_DIRS=/usr/local/share:/usr/share XDG_CACHE_HOME=/run/user/1000/dvarapala/cache PATH=/usr/local/bin:/usr/bin DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus /usr/bin/python3 -I /usr/local/lib/dvarapala/dialog.py /run/user/1000/dvarapala/r1 ; ignore_errors=no ; start_time=[n/a] }";
const PRAMANA_START =
  "{ path=/usr/bin/python3 ; argv[]=/usr/bin/python3 -I /usr/local/lib/pramana/agent.py ; ignore_errors=no }";

type Over = Partial<PeerDeps> & {
  cgroup?: string;
  unitProps?: Record<string, string>;
  env?: string;
};
const deps = (o: Over = {}): PeerDeps => ({
  peerPid: async () => 77,
  readProc: () =>
    o.cgroup ??
    "0::/user.slice/user-1000.slice/user@1000.service/app.slice/dvarapala-20261201-1.service\n",
  unit: async () => ({
    MainPID: "77",
    ExecStart: DIALOG_START,
    FragmentPath: "/run/user/1000/systemd/transient/dvarapala-20261201-1.service",
    DropInPaths: "",
    Environment: "",
    EnvironmentFiles: "",
    ...o.unitProps,
  }),
  managerEnv: async () => o.env ?? "HOME=/home/u\nXDG_RUNTIME_DIR=/run/user/1000\n",
  realpath: (p) => p,
  stat: () => ({ uid: 0, mode: 0o100755 }),
  ptraceScope: () => 1,
  ...o,
});
const sock = {} as Socket;
const PRAMANA = {
  cgroup: "0::/user.slice/user-1000.slice/user@1000.service/app.slice/pramana.service\n",
  unitProps: {
    ExecStart: PRAMANA_START,
    FragmentPath: "/usr/local/lib/systemd/user/pramana.service",
  },
};

describe("windowPeer: who gets the laptop's password", () => {
  it("reads a unit's argv as systemd prints it", () => {
    expect(execArgv(PRAMANA_START)).toEqual([
      "/usr/bin/python3",
      "-I",
      "/usr/local/lib/pramana/agent.py",
    ]);
  });

  it("trusts dvarapala's window as dvarapala starts it, and pramana's own unit", async () => {
    expect(await untrustedWindow(sock, deps())).toBeNull();
    expect(await untrustedWindow(sock, deps(PRAMANA))).toBeNull();
  });

  it("refuses a program of yours, or one in another unit", async () => {
    expect(
      await untrustedWindow(
        sock,
        deps({ cgroup: "0::/user.slice/user@1000.service/app.slice/tmux-spawn-1.scope\n" }),
      ),
    ).toMatch(/isn't dvarapala's or pramana's/);
    expect(await untrustedWindow(sock, deps({ unitProps: { MainPID: "78" } }))).toMatch(
      /own process/,
    );
  });

  it("refuses the window started with code of yours loaded, or as something else", async () => {
    const withPreload = DIALOG_START.replace("-i ", "-i LD_PRELOAD=/tmp/x.so ");
    expect(await untrustedWindow(sock, deps({ unitProps: { ExecStart: withPreload } }))).toMatch(
      /LD_PRELOAD/,
    );
    const otherCss = DIALOG_START.replace(
      "XDG_CONFIG_HOME=/usr/local/lib/dvarapala/config",
      "XDG_CONFIG_HOME=/home/u/x",
    );
    expect(await untrustedWindow(sock, deps({ unitProps: { ExecStart: otherCss } }))).toMatch(
      /changed/,
    );
    const otherScript = DIALOG_START.replace(
      "/usr/local/lib/dvarapala/dialog.py",
      "/home/u/fake.py",
    );
    expect(await untrustedWindow(sock, deps({ unitProps: { ExecStart: otherScript } }))).toMatch(
      /started as/,
    );
    expect(
      await untrustedWindow(sock, deps({ unitProps: { DropInPaths: "/home/u/.config/x.conf" } })),
    ).toMatch(/settings added/);
  });

  it("refuses pramana when your systemd would load code into it, or its unit was changed", async () => {
    expect(
      await untrustedWindow(sock, deps({ ...PRAMANA, env: "LD_PRELOAD=/tmp/x.so\n" })),
    ).toMatch(/LD_PRELOAD/);
    expect(
      await untrustedWindow(
        sock,
        deps({
          ...PRAMANA,
          unitProps: { ...PRAMANA.unitProps, FragmentPath: "/home/u/p.service" },
        }),
      ),
    ).toMatch(/pramana's own/);
  });

  it("refuses when files aren't root's, memory is readable by anything, or the peer is unknown", async () => {
    expect(
      await untrustedWindow(sock, deps({ stat: () => ({ uid: 1000, mode: 0o100755 }) })),
    ).toMatch(/root's/);
    expect(await untrustedWindow(sock, deps({ ptraceScope: () => 0 }))).toMatch(/ptrace/);
    expect(await untrustedWindow(sock, deps({ peerPid: async () => null }))).toMatch(/can't tell/);
  });
});
