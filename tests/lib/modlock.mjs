// Starts `modlock dev` in the sandbox for the test runners and gives line-level access to its log.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const ARTIFACTS = path.join(ROOT, "tests", ".artifacts");

/**
 * The modlock CLI: $MODLOCK_BIN, else whichever installed copy was written most recently.
 * That includes the VS Code extension's copy (its folder name can lag the binary; `modlock update`
 * replaces the binary in place) and `modlock` on PATH, which may be a newer build than the extension.
 */
export function findModlock() {
    if (process.env.MODLOCK_BIN) return process.env.MODLOCK_BIN;
    const appData = process.env.APPDATA;
    const found = [];
    const seen = new Set();
    const add = (exe) => {
        if (!exe || seen.has(exe) || !fs.existsSync(exe)) return;
        seen.add(exe);
        found.push({ exe, mtime: fs.statSync(exe).mtimeMs });
    };
    for (const editor of ["Code - Insiders", "Code"]) {
        const dir = appData && path.join(appData, editor, "User", "globalStorage", "modlock.modlock");
        if (!dir || !fs.existsSync(dir)) continue;
        for (const version of fs.readdirSync(dir)) {
            add(path.join(dir, version, process.platform === "win32" ? "modlock.exe" : "modlock"));
        }
    }
    const pathName = process.platform === "win32" ? "modlock.exe" : "modlock";
    for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
        if (dir) add(path.join(dir, pathName));
    }
    found.sort((a, b) => b.mtime - a.mtime);
    return found[0]?.exe ?? "modlock";
}

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

/**
 * Run `modlock dev --sandbox` on the mod with the given args after `--`. The whole log goes to
 * tests/.artifacts/<name>.log; callers print only what they need.
 */
export function startDev(name, modArgs, { previewPort = 0 } = {}) {
    fs.mkdirSync(ARTIFACTS, { recursive: true });
    const logPath = path.join(ARTIFACTS, `${name}.log`);
    const log = fs.createWriteStream(logPath);
    const bin = findModlock();
    log.write(`modlock bin: ${bin}\n`);
    const args = ["dev", "--sandbox", "--no-game", "--watch=false", "--preview-port", String(previewPort), "modlock", "--", ...modArgs];
    const proc = spawn(bin, args, {
        cwd: ROOT,
        env: { ...process.env, MODLOCK_NO_UPDATE_CHECK: "1" },
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
    });
    const listeners = new Set();
    const lines = [];
    let exited = false;
    let buffer = "";
    const onData = (chunk) => {
        buffer += chunk.toString("utf8");
        let nl;
        while ((nl = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, nl).replace(/\r$/, "").replace(ANSI, "");
            buffer = buffer.slice(nl + 1);
            log.write(line + "\n");
            lines.push(line);
            if (lines.length > 400) lines.shift();
            for (const fn of listeners) fn(line);
        }
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    const exit = new Promise((resolve) => proc.on("exit", (code) => { exited = true; resolve(code); }));
    proc.on("error", (e) => { log.write(`spawn error: ${e.message}\n`); exited = true; });

    const dev = {
        bin, logPath, proc,
        get exited() { return exited; },
        /** Last lines of the log, for a failure message. */
        tail: (n = 15) => lines.slice(-n).join("\n"),
        onLine(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        /** Resolve with the first line matching `re` (from now on), or reject after `ms`. */
        waitFor(re, ms) {
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => { off(); reject(new Error(`timed out after ${ms}ms waiting for ${re}`)); }, ms);
                const off = dev.onLine((line) => {
                    const m = line.match(re);
                    if (m) { clearTimeout(timer); off(); resolve(m); }
                });
                exit.then(() => { clearTimeout(timer); off(); reject(new Error(`modlock exited while waiting for ${re}`)); });
            });
        },
        /** Type a line into the sandbox, as the stand-in player (e.g. "/monopolis_ready"). */
        send(line) { proc.stdin.write(line + "\n"); },
        async stop() {
            if (!exited) {
                try { proc.stdin.end(); } catch {}
                proc.kill();
                await Promise.race([exit, new Promise((r) => setTimeout(r, 3000))]);
            }
            log.end();
        },
        exit,
    };
    return dev;
}
