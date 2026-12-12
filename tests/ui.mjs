// HUD test: drives the sandbox through the shared scenarios (modlock/tests/scenarios.ts) and checks the
// Panorama HUD in the UI preview with playwright-core (Edge, headless). One line per scenario; a failure
// saves one screenshot to tests/.artifacts/ui/. Build the Panorama scripts first (npm run test:ui does).
//   node tests/ui.mjs [name-filter]
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ARTIFACTS, startDev } from "./lib/modlock.mjs";
import { BUTTONS, mismatches, RESET, scenarios } from "../modlock/tests/scenarios.ts";

const only = process.argv[2];
const SHOTS = path.join(ARTIFACTS, "ui");
fs.rmSync(SHOTS, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });
const UI_WITHIN = 3000;

const dev = startDev("ui", ["tools", "tradeAutoConfirm", "bots=3", "heroNotRequired", "readyCountdown=0"], {
    previewPort: Number(process.env.MONOPOLIS_PREVIEW_PORT ?? 4329),
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let nonce = 0;
/** The server's DebugSnapshot, via `monopolis_debug snapshot <n>`. */
async function snapshot(ms = 2000) {
    const n = ++nonce;
    const wait = dev.waitFor(new RegExp(`SNAPSHOT ${n} (\\{.*\\})$`), ms);
    dev.send(`/monopolis_debug snapshot ${n}`);
    return JSON.parse((await wait)[1]);
}

/** Root classes, visible buttons and their disabled state, read from the preview's #stage. */
function readHud(page) {
    return page.evaluate((ids) => {
        const visible = (e) => {
            const r = e.getBoundingClientRect();
            const s = getComputedStyle(e);
            return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
        };
        const buttons = {};
        for (const id of ids) {
            const el = [...document.querySelectorAll(`#stage [data-id="${id}"]`)].find(visible);
            if (el) buttons[id] = { disabled: el.classList.contains("disabled") };
        }
        const root = document.querySelector("#stage [data-id=MonopolisHud]")?.parentElement;
        const text = document.querySelector("#stage")?.innerText ?? "";
        const slots = {};
        for (let p = 0; p < 6; p++) {
            const el = document.querySelector(`#stage [data-id="TradePlayerSlot_${p}"]`);
            if (el) slots[p] = el.classList.contains("InTrade");
        }
        const shown = (el) => {
            if (!el) return false;
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
        };
        const locks = {};
        for (const el of document.querySelectorAll("#stage [data-id^='TradePlayerSlot_']")) {
            const id = el.getAttribute("data-id");
            if (!id || id.split("_").length < 3) continue;
            const mark = el.querySelector("[data-id^='TradeGroupLock']");
            locks[id] = { locked: el.classList.contains("GroupLocked"), lockVisible: shown(mark) };
        }
        const cells = {};
        for (const el of document.querySelectorAll("#stage [data-id^='TradeProperty_']")) {
            cells[el.getAttribute("data-id")] = el.classList.contains("GroupLocked");
        }
        return { classes: root ? [...root.classList] : [], buttons, text, slots, locks, cells };
    }, BUTTONS);
}

/** `{}` in a toast expectation is the giver's name. */
function toastShown(expected, text) {
    const body = expected.split("{}").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+");
    return new RegExp(body).test(text);
}

function uiMismatches(ui, hud) {
    const out = [];
    for (const c of ui.classes ?? []) if (!hud.classes.includes(c)) out.push(`root missing .${c}`);
    for (const c of ui.notClasses ?? []) if (hud.classes.includes(c)) out.push(`root has .${c}`);
    const shown = Object.keys(hud.buttons).sort();
    if (ui.buttons) {
        const want = [...ui.buttons].sort();
        if (want.join() !== shown.join()) out.push(`buttons: expected [${want.join(", ")}], got [${shown.join(", ")}]`);
    }
    // A toast-only check does not say which buttons are enabled. During a trade the pay button is disabled.
    if (ui.buttons || ui.disabled || !ui.toast) {
        const wantDisabled = new Set(ui.disabled ?? []);
        for (const id of shown) {
            if (hud.buttons[id].disabled !== wantDisabled.has(id)) out.push(`${id} ${hud.buttons[id].disabled ? "disabled" : "enabled"}, expected ${wantDisabled.has(id) ? "disabled" : "enabled"}`);
        }
    }
    if (ui.toast && !toastShown(ui.toast, hud.text)) out.push(`toast missing: ${ui.toast}`);
    if (ui.tradeIn) {
        const want = new Set(ui.tradeIn);
        for (let p = 0; p < 6; p++) {
            if (hud.slots?.[p] === undefined) continue;
            if (hud.slots[p] !== want.has(p)) out.push(`TradePlayerSlot_${p} InTrade=${hud.slots[p]}, expected ${want.has(p)}`);
        }
    }
    if (ui.tradeLock) {
        for (const id of ui.tradeLock.locked ?? []) {
            const info = hud.locks?.[id];
            if (!info?.locked) out.push(`${id} missing GroupLocked`);
            if (!info?.lockVisible) out.push(`${id} lock mark not visible`);
        }
        for (const id of ui.tradeLock.unlocked ?? []) {
            if (hud.locks?.[id]?.locked) out.push(`${id} unexpectedly GroupLocked`);
        }
        for (const id of ui.tradeLock.cells ?? []) {
            if (!hud.cells?.[id]) out.push(`${id} missing GroupLocked`);
        }
        for (const id of ui.tradeLock.freeCells ?? []) {
            if (hud.cells?.[id]) out.push(`${id} unexpectedly GroupLocked`);
        }
    }
    return out;
}

/** Poll `fn` (returning a list of problems) until it is empty or `ms` passes. Returns the last problems. */
async function until(fn, ms) {
    const end = Date.now() + ms;
    for (;;) {
        let problems;
        try { problems = await fn(); } catch (e) { problems = [e.message]; }
        if (problems.length === 0 || Date.now() > end) return problems;
        await sleep(250);
    }
}

let browser;
let passed = 0;
const failed = [];
try {
    const ready = await dev.waitFor(/preview\s+(http:\/\/\S+)/, 120000);
    const url = ready[1];
    await dev.waitFor(/started/, 120000);
    browser = await chromium.launch({ channel: process.env.MONOPOLIS_BROWSER_CHANNEL ?? "msedge", headless: true });
    const page = await browser.newPage({ viewport: { width: 1920, height: 1116 } });
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await page.goto(url);
    await page.waitForSelector("#stage [data-id=MonopolisHud]", { state: "attached", timeout: 30000 }); // hidden until the match starts
    await sleep(3000); // bots join
    dev.send("/monopolis_ready");
    const live = await until(async () => mismatches({ turn: "start" }, await snapshot()), 30000);
    if (live.length) throw new Error(`match did not start: ${live.join("; ")}`);

    for (const scenario of scenarios) {
        if (only && !scenario.name.includes(only)) continue;
        const errorsBefore = pageErrors.length;
        if (scenario.freshMatch) {
            for (const f of scenario.flags ?? []) dev.send("/flag " + f); // before the new match boots
            const wait = dev.waitFor(/FRESHMATCH (clean|fail)[^\n]*/, 90000);
            dev.send("/monopolis_test_freshmatch");
            const m = await wait;
            if (m[1] !== "clean") {
                console.log(`FAIL ${scenario.name}: ${m[0].trim()}`);
                failed.push(scenario.name);
                continue;
            }
            console.log(`FRESH ${scenario.name}:${m[0].slice(m[0].indexOf("FRESHMATCH") + "FRESHMATCH".length)}`);
        }
        const prefix = scenario.noReset ? [] : RESET;
        const steps = [...prefix, ...scenario.steps];
        let problem;
        for (let i = 0; i < steps.length && !problem; i++) {
            const step = steps[i];
            if (typeof step === "string") { dev.send("/" + step); continue; }
            const label = i < prefix.length ? "reset" : `step ${i - prefix.length + 1}`;
            if (step.expect) { // a HUD-only step has no expect: monopolis_debug needs tools, which it may have off
                const logic = await until(async () => mismatches(step.expect, await snapshot()), (step.within ?? 3) * 1000);
                if (logic.length) { problem = `${label}: ${logic.join("; ")}`; break; }
            }
            if (step.ui) {
                const ui = await until(async () => uiMismatches(step.ui, await readHud(page)), UI_WITHIN);
                if (ui.length) problem = `${label} (HUD): ${ui.join("; ")}`;
            }
        }
        // Back to the runner baseline: the scenario's flags off, tools on (a failed step may have left it off).
        for (const f of scenario.flags ?? []) dev.send("/flag no-" + f.split("=")[0]);
        dev.send("/flag tools");
        if (!problem && pageErrors.length > errorsBefore) problem = `page errors: ${pageErrors.slice(errorsBefore).join(" | ")}`;
        if (problem) {
            const shot = path.join(SHOTS, `${scenario.name}.png`);
            await page.locator("#stage").screenshot({ path: shot }).catch(() => {});
            console.log(`FAIL ${scenario.name}: ${problem}`);
            failed.push(scenario.name);
        } else {
            console.log(`PASS ${scenario.name}`);
            passed++;
        }
    }
} catch (e) {
    console.log(`FAIL ui run: ${e.message}`);
    console.log(dev.tail());
    failed.push("(run)");
} finally {
    await browser?.close().catch(() => {});
    await dev.stop();
}
console.log(`ui: ${passed} passed, ${failed.length} failed${failed.length ? ` (screenshots: ${SHOTS})` : ""}; log: ${dev.logPath}`);
process.exit(failed.length ? 1 : 0);
