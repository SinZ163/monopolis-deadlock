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
        const root = document.querySelector("#stage [data-id=BottomBar]")?.parentElement;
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
        const flow = {};
        const markOf = (el) => {
            let inStrip = false;
            let inGold = false;
            let node = el;
            while (node) {
                const id = node.getAttribute && node.getAttribute("data-id");
                if (id && id.startsWith("TradePropertyContainer_")) inStrip = true;
                if (node.classList && node.classList.contains("GoldContainer")) inGold = true;
                node = node.parentElement;
            }
            return {
                leaving: el.classList.contains("Leaving"),
                arriving: el.classList.contains("Arriving"),
                inStrip, inGold,
            };
        };
        for (const el of document.querySelectorAll("#stage [data-id^='TradeProperty_'], #stage [data-id^='JailKeycard_']")) {
            flow[el.getAttribute("data-id")] = markOf(el);
        }
        const market = document.querySelector("#stage [data-id=HousingMarket]");
        const housingMarket = shown(market);
        const confirmRoot = document.querySelector("#stage [data-id=TradeConfirmation]");
        const blockEl = document.querySelector("#stage [data-id=TradeConfirmBlock]");
        const confirm = {
            shown: shown(confirmRoot),
            blocked: !!(blockEl && shown(blockEl) && blockEl.classList.contains("Blocked")),
            blockText: (blockEl?.textContent ?? "").replace(/\u2060/g, ""),
            progress: (document.querySelector("#stage [data-id=TradeConfirmProgressLabel]")?.textContent ?? "").replace(/\u2060/g, ""),
            acceptDisabled: document.querySelector("#stage [data-id=TradeAcceptButton]")?.classList.contains("disabled") === true,
        };
        const clockEl = document.querySelector("#stage [data-id=MatchClock]");
        const clockRect = clockEl?.getBoundingClientRect();
        const clockHit = clockRect && clockRect.width > 0 && clockRect.height > 0
            ? document.elementFromPoint(clockRect.left + clockRect.width / 2, clockRect.top + clockRect.height / 2)
            : null;
        const clockOnTop = !!(clockEl && shown(clockEl) && clockHit && (clockHit === clockEl || clockEl.contains(clockHit)));
        return { classes: root ? [...root.classList] : [], buttons, text, slots, locks, cells, flow, confirm, housingMarket, clockOnTop };
    }, BUTTONS);
}

/** `{}` in a toast expectation is the giver's name. */
function toastShown(expected, text) {
    const body = expected.split("{}").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+");
    return new RegExp(body).test(text.replace(/\u2060/g, ""));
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
    if (ui.housingMarket !== undefined && hud.housingMarket !== ui.housingMarket) {
        out.push(`HousingMarket shown=${hud.housingMarket}, expected ${ui.housingMarket}`);
    }
    if (ui.clockOnTop !== undefined && hud.clockOnTop !== ui.clockOnTop) {
        out.push(`MatchClock on top=${hud.clockOnTop}, expected ${ui.clockOnTop}`);
    }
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
    if (ui.tradeFlow) {
        for (const id of ui.tradeFlow.leaving ?? []) {
            const info = hud.flow?.[id];
            if (!info?.leaving) out.push(`${id} missing Leaving`);
            if (info?.arriving) out.push(`${id} also Arriving`);
        }
        for (const id of ui.tradeFlow.arriving ?? []) {
            const info = hud.flow?.[id];
            if (!info?.arriving) out.push(`${id} missing Arriving`);
            if (info?.leaving) out.push(`${id} also Leaving`);
        }
        for (const id of ui.tradeFlow.unmarked ?? []) {
            const info = hud.flow?.[id];
            if (!info) out.push(`${id} missing`);
            else if (info.leaving || info.arriving) out.push(`${id} marked leaving=${info.leaving} arriving=${info.arriving}`);
        }
        for (const id of ui.tradeFlow.absent ?? []) {
            if (hud.flow?.[id]) out.push(`${id} still present`);
        }
        for (const id of ui.tradeFlow.stripJail ?? []) {
            const info = hud.flow?.[id];
            if (info?.inStrip) out.push(`${id} is on the property strip`);
            if (!info?.inGold) out.push(`${id} is not next to the money`);
        }
    }
    if (ui.confirm) {
        const c = hud.confirm;
        if (!c) out.push("confirm screen not read");
        else {
            if (ui.confirm.shown !== undefined && c.shown !== ui.confirm.shown) out.push(`confirm shown=${c.shown}, expected ${ui.confirm.shown}`);
            if (ui.confirm.blocked !== undefined && c.blocked !== ui.confirm.blocked) out.push(`confirm blocked=${c.blocked}, expected ${ui.confirm.blocked}`);
            if (ui.confirm.acceptDisabled !== undefined && c.acceptDisabled !== ui.confirm.acceptDisabled) {
                out.push(`Accept ${c.acceptDisabled ? "disabled" : "enabled"}, expected ${ui.confirm.acceptDisabled ? "disabled" : "enabled"}`);
            }
            if (ui.confirm.progress && !String(c.progress).includes(ui.confirm.progress)) out.push(`progress ${JSON.stringify(c.progress)} missing ${JSON.stringify(ui.confirm.progress)}`);
            for (const part of ui.confirm.block ?? []) {
                if (!String(c.blockText).includes(part)) out.push(`confirm block missing ${JSON.stringify(part)}; text=${JSON.stringify(c.blockText).slice(0, 300)}`);
            }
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
    await page.waitForSelector("#stage [data-id=LobbyCard]", { state: "attached", timeout: 30000 }); // pregame shows lobby.xml, not the HUD
    await sleep(3000); // bots join
    await page.locator("#stage").screenshot({ path: path.join(SHOTS, "lobby.png") });
    if (only === "lobby") {
        const lobbyProblems = await page.evaluate(() => {
            const text = document.querySelector("#stage")?.innerText ?? "";
            const problems = [];
            if (!document.querySelector("#stage [data-id=CuriosityShop]")) problems.push("Curiosity Shop missing");
            if (!document.querySelector("#stage [data-id=ActiveRuleList]")) problems.push("Active House Rules missing");
            if (!text.includes("ACTIVE HOUSE RULES") && !text.includes("Active House Rules")) problems.push("active rules heading missing");
            if (text.includes("STARTING CASH") || text.includes("Starting Cash")) problems.push("starting cash still shown");
            if (/\bBOTS\b/.test(text) || text.includes("COUNTDOWN")) problems.push("bots or countdown still shown");
            if (text.includes("hl_monopolis")) problems.push("map name leaked into the lobby");
            if (!text.includes("Free Parking Jackpot")) problems.push("Free Parking Jackpot tile missing");
            if (!text.includes("Trade Must Cover Debt")) problems.push("Trade Must Cover Debt tile missing");
            if (!text.includes("Auction Only")) problems.push("Auction Only tile missing");
            if (!text.includes("No Rent in Jail")) problems.push("No Rent in Jail tile missing");
            if (!text.includes("Short Timer")) problems.push("Short Timer tile missing");
            if (!text.includes("Sudden Death")) problems.push("Sudden Death tile missing");
            if (text.includes("Random Ownership")) problems.push("Random Ownership still listed");
            if (text.includes("Opening Auction")) problems.push("Opening Auction still listed");
            if (text.includes("Last-Building Auctions")) problems.push("Last-Building Auctions still listed");
            if (!text.includes("SPECTATE")) problems.push("SPECTATE button missing");
            if (text.includes("UNSPECTATE")) problems.push("UNSPECTATE showed while seated");
            return problems;
        });
        const pageErrorText = pageErrors.join(" | ");
        if (pageErrorText) lobbyProblems.push(`page errors: ${pageErrorText}`);
        if (lobbyProblems.length) {
            const lobbyText = await page.evaluate(() => (document.querySelector("#stage")?.innerText ?? "").slice(0, 800));
            lobbyProblems.push(`text=${JSON.stringify(lobbyText)}`);
        }
        if (lobbyProblems.length) {
            console.log(`FAIL lobby: ${lobbyProblems.join("; ")}`);
            failed.push("lobby");
        } else {
            console.log("PASS lobby");
            passed++;
        }
        await page.locator("#stage [data-id=TabEconomy]").click({ force: true });
        await sleep(500);
        await page.locator("#stage").screenshot({ path: path.join(SHOTS, "lobby-economy.png") });
        const catProblems = await page.evaluate(() => {
            const cat = document.querySelector("#stage [data-id=CategoryView]");
            const text = cat?.innerText ?? "";
            const problems = [];
            if (!cat || cat.classList.contains("Hidden")) problems.push("Economy catalog stayed hidden");
            if (!text.includes("HOUSE ECONOMY")) problems.push("Economy masthead missing");
            if (!text.includes("TIER 4")) problems.push("Experts Only tier missing");
            return problems;
        });
        if (catProblems.length) {
            console.log(`FAIL lobby-economy: ${catProblems.join("; ")}`);
            failed.push("lobby-economy");
        } else {
            console.log("PASS lobby-economy");
            passed++;
        }
        await browser.close();
        await dev.stop();
        console.log(`ui: ${passed} passed, ${failed.length} failed`);
        process.exit(failed.length ? 1 : 0);
    }
    dev.send("/monopolis_ready");
    const live = await until(async () => mismatches({ turn: "start" }, await snapshot()), 30000);
    if (live.length) throw new Error(`match did not start: ${live.join("; ")}`);
    await page.waitForSelector("#stage [data-id=BottomBar]", { state: "attached", timeout: 30000 });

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
                else if (step.ui.breakdown) {
                    const parts = step.ui.breakdown;
                    const tip = await until(async () => {
                        await page.locator("#stage [data-id=TradeSidebarNote]").hover();
                        await sleep(200);
                        const text = await page.evaluate(() => (document.body.innerText ?? "").replace(/\u2060/g, ""));
                        return parts.filter((part) => !text.includes(part)).map((part) => `breakdown missing ${JSON.stringify(part)}; text=${JSON.stringify(text).slice(0, 500)}`);
                    }, UI_WITHIN);
                    if (tip.length) problem = `${label} (breakdown): ${tip.join("; ")}`;
                    else await page.mouse.move(1, 1);
                }
                if (!problem && step.ui.confirm?.blocked) {
                    await page.locator("#stage").screenshot({ path: path.join(SHOTS, `${scenario.name}-blocked.png`) }).catch(() => {});
                }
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
    if (!only || only.includes("context")) {
        const errorsBefore = pageErrors.length;
        try {
            await runContextMenuTest(page, dev);
            if (pageErrors.length > errorsBefore) throw new Error(`page errors: ${pageErrors.slice(errorsBefore).join(" | ")}`);
            console.log("PASS context-menu-send");
            passed++;
        } catch (e) {
            await page.locator("#stage").screenshot({ path: path.join(SHOTS, "context-menu-send.png") }).catch(() => {});
            console.log(`FAIL context-menu-send: ${e.message}`);
            failed.push("context-menu-send");
        }
    }
    if (!only || only.includes("offer-chips")) {
        const errorsBefore = pageErrors.length;
        try {
            await runOfferChipsTest(page, dev);
            if (pageErrors.length > errorsBefore) throw new Error(`page errors: ${pageErrors.slice(errorsBefore).join(" | ")}`);
            console.log("PASS offer-chips");
            passed++;
        } catch (e) {
            await page.locator("#stage").screenshot({ path: path.join(SHOTS, "offer-chips.png") }).catch(() => {});
            console.log(`FAIL offer-chips: ${e.message}`);
            failed.push("offer-chips");
        }
    }
    if (!only || only.includes("confirm-screen")) {
        const errorsBefore = pageErrors.length;
        try {
            await runConfirmScreenTest(page, dev);
            if (pageErrors.length > errorsBefore) throw new Error(`page errors: ${pageErrors.slice(errorsBefore).join(" | ")}`);
            console.log("PASS confirm-screen");
            passed++;
        } catch (e) {
            await page.locator("#stage").screenshot({ path: path.join(SHOTS, "confirm-screen.png") }).catch(() => {});
            console.log(`FAIL confirm-screen: ${e.message}`);
            failed.push("confirm-screen");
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

/**
 * Right-click Send-to menus, and dragging the souls pill.
 * The preview skips contextmenu on a number field, so a souls menu opened from the entry
 * dispatches the event on the NumberEntry panel itself. The pill is a plain panel: a real
 * right-click on it opens the same menu, and dragging it onto another card sends the entry's amount.
 */
async function runContextMenuTest(page, dev) {
    const waitSnap = async (expect, ms = 8000) => {
        const problems = await until(async () => mismatches(expect, await snapshot()), ms);
        if (problems.length) throw new Error(problems.join("; "));
    };
    const menuText = () => page.evaluate(() => (document.querySelector('[data-id="TradeSendMenu"]')?.textContent ?? "").replace(/\u2060/g, ""));
    const waitMenu = async (parts) => {
        const problems = await until(async () => {
            const text = await menuText();
            if (!text) return ["menu not open"];
            return parts.filter((part) => !text.includes(part)).map((part) => `menu missing ${JSON.stringify(part)}; text=${JSON.stringify(text).slice(0, 600)}`);
        }, 4000);
        if (problems.length) throw new Error(problems.join("; "));
    };
    const waitClosed = async () => {
        const problems = await until(async () => {
            const n = await page.evaluate(() => document.querySelectorAll('[data-id="TradeSendMenu"]').length);
            return n === 0 ? [] : [`menu still open (${n})`];
        }, 3000);
        if (problems.length) throw new Error(problems.join("; "));
    };
    const clickMenu = async (id) => {
        const loc = page.locator(`[data-id="${id}"]`);
        await loc.waitFor({ state: "visible", timeout: 5000 });
        await loc.click();
    };
    const rightClick = async (selector) => {
        const loc = page.locator(selector);
        await loc.waitFor({ state: "visible", timeout: 8000 });
        await loc.click({ button: "right" });
    };
    const rowText = (id) => page.evaluate((rowId) => (document.querySelector(`[data-id="${rowId}"]`)?.textContent ?? "").replace(/\u2060/g, ""), id);
    const openMoneyMenu = (amount) => page.evaluate((value) => {
        const el = document.querySelector('[data-id="TradePlayerSlot_1"] [data-id="TransferMoney"]');
        if (!el || !el.panel) throw new Error("missing player 1 money entry");
        el.panel.value = value;
        el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }));
    }, amount);
    const setMoney = (amount) => page.evaluate((value) => {
        const el = document.querySelector('[data-id="TradePlayerSlot_1"] [data-id="TransferMoney"]');
        if (!el || !el.panel) throw new Error("missing player 1 money entry");
        el.panel.value = value;
        el.querySelector("input")?.dispatchEvent(new Event("input", { bubbles: true }));
    }, amount);
    const dragOnto = async (fromSelector, toSelector, mid) => {
        const from = page.locator(fromSelector);
        const to = page.locator(toSelector);
        await from.waitFor({ state: "visible", timeout: 8000 });
        await to.waitFor({ state: "visible", timeout: 8000 });
        const a = await from.boundingBox();
        const b = await to.boundingBox();
        if (!a || !b) throw new Error(`drag box missing for ${fromSelector} -> ${toSelector}`);
        await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
        await page.mouse.down();
        await page.mouse.move(b.x + Math.min(90, b.width / 3), b.y + 36, { steps: 8 });
        try {
            if (mid) await mid();
        } finally {
            await page.mouse.up();
        }
    };
    // The server snapshot can land before the trade route reaches the HUD. The menu reads that route.
    const waitClientTrade = async (part) => {
        const problems = await until(async () => {
            const raw = await page.evaluate(() => {
                let node = document.querySelector('#stage [data-id="BottomBar"]');
                while (node) {
                    const panel = node.panel;
                    if (panel && typeof panel.GetAttributeString === "function") {
                        const value = panel.GetAttributeString("modlock_route_trade", "");
                        if (value) return value;
                    }
                    node = node.parentElement;
                }
                return "";
            });
            return raw.includes(part) ? [] : [`client trade missing ${JSON.stringify(part)}: ${raw.slice(0, 240)}`];
        }, 5000);
        if (problems.length) throw new Error(problems.join("; "));
    };
    const waitMark = async (id, className, present) => {
        const problems = await until(async () => {
            const state = await page.evaluate((q) => {
                const el = document.querySelector(`[data-id="${q.id}"]`);
                if (!el) return "missing";
                return el.classList.contains(q.className) ? "has" : "without";
            }, { id, className });
            if (present) return state === "has" ? [] : [`${id} is ${state}, expected .${className}`];
            if (state === "has") return [`${id} still has .${className}`];
            if (state === "missing" && !id.startsWith("JailKeycard_arrive")) return [`${id} missing`];
            return [];
        }, 3000);
        if (problems.length) throw new Error(problems.join("; "));
    };

    dev.send("/monopolis_debug reset 0");
    await waitSnap({ turn: "start", pID: 0, ui: "n/a", money: { 0: 1500 } }, 12000);
    dev.send("/monopolis_debug draw chance fuckjail");
    await waitSnap({ turn: "card_result" });
    dev.send("/monopolis_debug money 0 0");
    dev.send("/monopolis_debug money 1 200");
    dev.send("/monopolis_debug owe 0 1 2 brown1");
    await waitSnap({ turn: "landed", pID: 0, owner: { brown1: 1 }, money: { 0: 0, 1: 200 } });
    dev.send("/monopolis_requesttrade");
    await waitSnap({ ui: "trade", trade: { offers: [], status: 0 } });
    const owned = await until(async () => {
        const ok = await page.evaluate(() => document.querySelector('[data-id="TradeProperty_1_brown1"]')?.classList.contains("Owner") === true);
        return ok ? [] : ["player 1's brown1 tile is not Owner"];
    }, 5000);
    if (owned.length) throw new Error(owned.join("; "));
    const held = await until(async () => {
        const place = await page.evaluate(() => {
            const card = document.querySelector('[data-id="JailKeycard_trade_0_chance"]');
            const slot = document.querySelector('[data-id="TradePlayerSlot_0"]');
            const gold = slot?.querySelector(".GoldContainer");
            const strip = document.querySelector('[data-id="TradePropertyContainer_0"]');
            if (!card || !gold || !gold.contains(card)) return "not next to the money";
            if (strip && strip.contains(card)) return "still on the property strip";
            const jail = card.parentElement;
            if (!jail || jail.getAttribute("data-id") !== "JailCards") return "not in JailCards";
            return "";
        });
        return place ? [`player 0's Chance jail card is ${place}`] : [];
    }, 5000);
    if (held.length) throw new Error(held.join("; "));

    await rightClick('[data-id="TradeProperty_0_brown1"]');
    await sleep(400);
    if (await menuText()) throw new Error("menu opened for a tile this player does not own");

    await rightClick('[data-id="TradeProperty_1_brown1"]');
    await waitMenu(["Mediterranean Avenue", "Price 60", "Mortgage 30", "Send property to"]);
    if ((await menuText()).includes("Add to trade")) throw new Error("property menu still has an Add to trade tag");
    if ((await menuText()).includes("Esc to close") || (await menuText()).includes("drag still works")) {
        throw new Error("menu still has the drag/escape footer");
    }
    const propertyRows = await page.evaluate(() => [...document.querySelectorAll('[data-id^="TradeSendTo_"]')].map((el) => el.dataset.id).sort());
    if (propertyRows.join() !== "TradeSendTo_0,TradeSendTo_2,TradeSendTo_3") {
        throw new Error(`property menu rows: ${propertyRows.join(", ")}`);
    }
    await page.locator("#stage").screenshot({ path: path.join(SHOTS, "context-menu-property.png") });
    await page.keyboard.press("Escape");
    await waitClosed();

    await rightClick('[data-id="TradeProperty_1_brown1"]');
    await waitMenu(["Send property to"]);
    await clickMenu("TradeSendTo_2");
    await waitClosed();
    await waitSnap({ trade: { offers: [{ type: "property", from: 1, to: 2, property: "brown1" }] } });
    await waitClientTrade('"property":"brown1"');
    await waitMark("TradeProperty_1_brown1", "Leaving", true);
    await waitMark("TradeProperty_2_brown1", "Arriving", true);

    await rightClick('[data-id="TradeProperty_1_brown1"]');
    await waitMenu(["Return to owner", "Remove from the trade", "Offered"]);
    const offeredRow = await page.evaluate(() => {
        const current = document.querySelector('[data-id="TradeSendTo_2"]');
        const other = document.querySelector('[data-id="TradeSendTo_0"]');
        return {
            current: current ? current.className : "",
            currentText: current ? current.textContent : "",
            other: other ? other.className : "",
        };
    });
    if (!offeredRow.current.includes("Offered") || !offeredRow.currentText.includes("Offered")) {
        throw new Error(`offered row: ${offeredRow.current} ${offeredRow.currentText}`);
    }
    if (!offeredRow.other.includes("Taken") || offeredRow.other.includes("Offered")) {
        throw new Error(`other row should be inactive: ${offeredRow.other}`);
    }
    await page.locator("#stage").screenshot({ path: path.join(SHOTS, "context-menu-offered.png") });
    await page.evaluate(() => document.querySelector('[data-id="TradeSendTo_0"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await sleep(400);
    if (!(await menuText())) throw new Error("clicking another player closed the menu");
    await waitSnap({ trade: { offers: [{ type: "property", from: 1, to: 2, property: "brown1" }] } });
    await clickMenu("TradeSendReturn");
    await waitClosed();
    await waitSnap({ trade: { offers: [] } });
    await waitClientTrade('"offers":[]');
    await waitMark("TradeProperty_1_brown1", "Leaving", false);
    await waitMark("TradeProperty_2_brown1", "Arriving", false);

    const pillBits = await page.evaluate(() => {
        const slot = document.querySelector('[data-id="TradePlayerSlot_1"]');
        const entry = slot?.querySelector('[data-id="TransferMoney"]');
        const pill = slot?.querySelector('[data-id="TradeMoneyPill"]');
        return {
            entryDrag: entry?.panel?.IsDraggable?.() === true,
            pillDrag: pill?.panel?.IsDraggable?.() === true,
            dots: pill?.querySelectorAll(".TradeMoneyDot").length ?? 0,
        };
    });
    if (pillBits.entryDrag) throw new Error("souls entry is still draggable");
    if (!pillBits.pillDrag) throw new Error("money pill is not draggable");
    if (pillBits.dots !== 6) throw new Error(`money pill grip dots: ${pillBits.dots}`);

    const field = page.locator('[data-id="TradePlayerSlot_1"] [data-id="TransferMoney"] input');
    await field.fill("500");
    const over = await page.evaluate(() => {
        const slot = document.querySelector('[data-id="TradePlayerSlot_1"]');
        const row = slot?.querySelector('[data-id="TradeMoney"]');
        const pill = slot?.querySelector('[data-id="TradeMoneyPill"]');
        return {
            poor: row?.classList.contains("Poor") === true,
            drag: pill?.panel?.IsDraggable?.() === true,
        };
    });
    if (!over.poor) throw new Error("unaffordable money pill is not .Poor");
    if (over.drag) throw new Error("unaffordable money pill is still draggable");
    await dragOnto(
        '[data-id="TradePlayerSlot_1"] [data-id="TradeMoneyPill"]',
        '[data-id="TradePlayerSlot_0"]',
    );
    await sleep(300);
    await waitSnap({ trade: { offers: [] } });

    await field.fill("40");
    await rightClick('[data-id="TradePlayerSlot_1"] [data-id="TradeMoneyPill"]');
    await waitMenu(["Send souls to", "Send 40"]);
    await page.keyboard.press("Escape");
    await waitClosed();

    await dragOnto(
        '[data-id="TradePlayerSlot_1"] [data-id="TradeMoneyPill"]',
        '[data-id="TradePlayerSlot_0"]',
        async () => {
            const mid = await page.evaluate(() => ({
                dragging: document.querySelector('[data-id="TradePlayerSlot_1"] [data-id="TradeMoneyPill"]')?.classList.contains("Dragging") === true,
                ghost: document.querySelector('[data-id="TradeDragMoney"]')?.textContent ?? "",
            }));
            if (!mid.dragging) throw new Error("source pill is not dashed (Dragging) while dragging");
            if (!mid.ghost.includes("40")) throw new Error(`drag ghost missing amount: ${JSON.stringify(mid.ghost)}`);
        },
    );
    await waitSnap({ trade: { offers: [{ type: "money", from: 1, to: 0, money: 40 }] } });
    await waitClientTrade('"money":40');
    const afterDrag = await page.evaluate(() => ({
        dragging: document.querySelector('[data-id="TradePlayerSlot_1"] [data-id="TradeMoneyPill"]')?.classList.contains("Dragging") === true,
        ghost: !!document.querySelector('[data-id="TradeDragMoney"]'),
    }));
    if (afterDrag.dragging || afterDrag.ghost) throw new Error(`drag chrome left behind: ${JSON.stringify(afterDrag)}`);

    await setMoney(15);
    await dragOnto(
        '[data-id="TradePlayerSlot_1"] [data-id="TransferMoney"] input',
        '[data-id="TradePlayerSlot_2"]',
    );
    await sleep(400);
    await waitSnap({ trade: { offers: [{ type: "money", from: 1, to: 0, money: 40 }] } });

    const removeSouls = page.locator('[data-id="TradeOfferChip_gives_1_money_0"] .TradeOfferRemove');
    await removeSouls.waitFor({ state: "visible", timeout: 5000 });
    await removeSouls.click();
    await waitSnap({ trade: { offers: [] } });
    await waitClientTrade('"offers":[]');

    await openMoneyMenu(500);
    await waitMenu(["Send 500"]);
    const poor = await page.evaluate(() => document.querySelector('[data-id="TradeSendTo_0"] [data-id="TradeSendDetail"]')?.className ?? "");
    if (!poor.includes("poor")) throw new Error(`over-budget row is not .poor: ${poor}`);
    await clickMenu("TradeSendTo_0");
    await sleep(400);
    if (!(await menuText())) throw new Error("over-budget send closed the menu");
    await page.keyboard.press("Escape");
    await waitClosed();
    await waitSnap({ trade: { offers: [] } });

    await openMoneyMenu(100);
    await waitMenu(["Souls", "Send souls to", "Send 100", " has "]);
    const gold = await page.evaluate(() => document.querySelector('[data-id="TradeSendItemMeta"]')?.innerHTML ?? "");
    const rowGold = await page.evaluate(() => document.querySelector('[data-id="TradeSendTo_0"] [data-id="TradeSendDetail"]')?.innerHTML ?? "");
    if (!gold.includes("inlinegold")) throw new Error(`souls header missing inlinegold: ${gold}`);
    if (!rowGold.includes("inlinegold")) throw new Error(`souls row missing inlinegold: ${rowGold}`);
    const stale = await page.evaluate(() => !!document.querySelector('[data-id="TradeSendAmount"], [data-id="TradeSendPlus10"], [data-id="TradeSendMax"]'));
    if (stale || (await menuText()).includes("Add to trade")) {
        throw new Error("money menu still has the amount editor or an Add to trade tag");
    }
    await clickMenu("TradeSendTo_0");
    await waitClosed();
    await waitSnap({ trade: { offers: [{ type: "money", from: 1, to: 0, money: 100 }] } });
    await waitClientTrade('"money":100');

    await openMoneyMenu(100);
    await waitMenu(["Send additional 100", "totalling 200", "Send 100"]);
    const mergeRow = await rowText("TradeSendTo_0");
    const freshRow = await rowText("TradeSendTo_2");
    if (!mergeRow.includes("Send additional 100") || !mergeRow.includes("totalling 200")) throw new Error(`merge row: ${JSON.stringify(mergeRow)}`);
    if (!freshRow.includes("Send 100")) throw new Error(`fresh row: ${JSON.stringify(freshRow)}`);
    await page.locator("#stage").screenshot({ path: path.join(SHOTS, "context-menu-money.png") });
    await clickMenu("TradeSendTo_0");
    await waitClosed();
    await waitSnap({ trade: { offers: [{ type: "money", from: 1, to: 0, money: 200 }] } });
    await waitClientTrade('"money":200');
    const spent = await page.evaluate(() => {
        const slot = document.querySelector('[data-id="TradePlayerSlot_1"]');
        const row = slot?.querySelector('[data-id="TradeMoney"]');
        const pill = slot?.querySelector('[data-id="TradeMoneyPill"]');
        return {
            poor: row?.classList.contains("Poor") === true,
            drag: pill?.panel?.IsDraggable?.() === true,
        };
    });
    if (!spent.poor || spent.drag) throw new Error(`pill should be poor once their cash is already offered: ${JSON.stringify(spent)}`);

    await rightClick('[data-id="JailKeycard_trade_0_chance"]');
    await waitMenu(["Get Out of Jail Free", "Chance card", "Send jail card to"]);
    await page.locator("#stage").screenshot({ path: path.join(SHOTS, "context-menu-jail.png") });
    await clickMenu("TradeSendTo_3");
    await waitClosed();
    await waitSnap({ trade: { offers: [{ type: "money", from: 1, to: 0, money: 200 }, { type: "jailcard", from: 0, to: 3, deck: "chance" }] } });
    await waitClientTrade('"deck":"chance"');
    await waitMark("JailKeycard_trade_0_chance", "Leaving", true);
    await waitMark("JailKeycard_arrive_3_chance", "Arriving", true);

    await rightClick('[data-id="JailKeycard_trade_0_chance"]');
    await waitMenu(["Return to owner", "Remove from the trade"]);
    await clickMenu("TradeSendReturn");
    await waitClosed();
    await waitSnap({ trade: { offers: [{ type: "money", from: 1, to: 0, money: 200 }] } });
    await waitClientTrade('"offers":[{"type":"money"');
    await waitMark("JailKeycard_trade_0_chance", "Leaving", false);
    await waitMark("JailKeycard_arrive_3_chance", "Arriving", false);
}

/**
 * Offer sidebar: one section per player, Gives and Gets chips, and the x on a chip removes that offer.
 * Each section also prices that side (gives, gets, net) and the souls balance after the money lines.
 */
async function runOfferChipsTest(page, dev) {
    const waitSnap = async (expect, ms = 8000) => {
        const problems = await until(async () => mismatches(expect, await snapshot()), ms);
        if (problems.length) throw new Error(problems.join("; "));
    };
    const tradeCmd = (event) => dev.send("/monopolis_trade " + JSON.stringify(event));
    const readOffer = (pID) => page.evaluate((id) => {
        const section = document.querySelector(`[data-id="TradeOfferPlayer_${id}"]`);
        if (!section) return null;
        const lane = (laneId, chipsId) => {
            const row = section.querySelector(`[data-id="${laneId}"]`);
            const chipsRoot = section.querySelector(`[data-id="${chipsId}"]`);
            const chips = [...(chipsRoot ? chipsRoot.children : [])].filter((el) => (el.getAttribute("data-id") ?? "").startsWith("TradeOfferChip_")).map((el) => {
                const swatch = el.querySelector(".TradeOfferSwatch");
                const jail = el.querySelector(".TradeOfferJail");
                const soul = el.querySelector(".TradeOfferSoul");
                const icon = el.querySelector(".p-Image");
                return {
                    id: el.getAttribute("data-id"),
                    classes: [...el.classList],
                    text: (el.textContent ?? "").replace(/\u2060/g, "").replace(/\s+/g, " ").trim(),
                    swatch: swatch ? [...swatch.classList] : [],
                    swatchBg: swatch ? getComputedStyle(swatch).backgroundColor : "",
                    jail: jail ? [...jail.classList] : [],
                    jailBg: jail ? getComputedStyle(jail).backgroundColor : "",
                    soul: !!soul,
                    slash: !!el.querySelector(".TradeOfferSlash"),
                    remove: !!el.querySelector(".TradeOfferRemove"),
                    icon: icon ? (icon.style.backgroundImage || "") : "",
                };
            });
            return {
                label: (row?.querySelector(".TradeOfferLaneLabel")?.textContent ?? "").replace(/\s+/g, " ").trim(),
                nothing: (chipsRoot?.textContent ?? "").includes("Nothing"),
                chips,
            };
        };
        const slotName = (document.querySelector(`[data-id="TradePlayerSlot_${id}"] [data-id="PlayerName"]`)?.textContent ?? "").trim();
        const name = (section.querySelector('[data-id="TradeOfferName"]')?.textContent ?? "").trim();
        const figure = (figureId) => (section.querySelector(`[data-id="${figureId}"]`)?.textContent ?? "").replace(/\s+/g, " ").trim();
        const netPanel = section.querySelector('[data-id="TradeOfferNet"]');
        const netFigure = section.querySelector('[data-id="TradeOfferNetFigure"]');
        return {
            name,
            slotName,
            gives: lane("TradeOfferGives", "TradeOfferGivesChips"),
            gets: lane("TradeOfferGets", "TradeOfferGetsChips"),
            givesValue: figure("TradeOfferGivesFigure"),
            getsValue: figure("TradeOfferGetsFigure"),
            net: figure("TradeOfferNetFigure"),
            netClasses: netPanel ? [...netPanel.classList] : [],
            feeStar: (() => {
                const star = netPanel?.querySelector(".TradeOfferFeeStar");
                if (!star) return false;
                const style = getComputedStyle(star);
                return style.visibility !== "collapse" && style.display !== "none";
            })(),
            netColor: netFigure ? getComputedStyle(netFigure).color.replace(/\s+/g, "") : "",
            balanceNow: figure("TradeOfferBalanceNow"),
            balanceAfter: figure("TradeOfferBalanceAfter"),
            arrow: (section.querySelector(".TradeOfferBalanceArrow")?.textContent ?? "").trim(),
            valueSouls: section.querySelectorAll("[data-id=TradeOfferValue] .TradeValueSoul").length,
        };
    }, pID);
    const readHeader = () => page.evaluate(() => {
        const root = document.querySelector("#stage [data-id=TradeValue]");
        const legend = document.querySelector("#stage [data-id=TradeValueLegend]");
        const note = document.querySelector("#stage [data-id=TradeSidebarNote]");
        return {
            label: (root?.querySelector("[data-id=TradeValueLabel]")?.textContent ?? "").replace(/\s+/g, " ").trim(),
            figure: (root?.querySelector("[data-id=TradeValueFigure]")?.textContent ?? "").replace(/\s+/g, " ").trim(),
            legend: (legend?.textContent ?? "").replace(/\s+/g, " ").trim(),
            note: (note?.textContent ?? "").replace(/\u2060/g, ""),
        };
    });
    const expectSide = (row, id, want) => {
        const problems = [];
        if (!row) return [`player ${id} section missing`];
        if (row.givesValue !== want.gives) problems.push(`p${id} gives value ${JSON.stringify(row.givesValue)} != ${want.gives}`);
        if (row.getsValue !== want.gets) problems.push(`p${id} gets value ${JSON.stringify(row.getsValue)} != ${want.gets}`);
        if (row.net !== want.net) problems.push(`p${id} net ${JSON.stringify(row.net)} != ${want.net}`);
        if (!row.netClasses.includes(want.sign)) problems.push(`p${id} net class ${row.netClasses.join(" ")} missing ${want.sign}`);
        if (row.balanceNow !== want.now) problems.push(`p${id} balance now ${JSON.stringify(row.balanceNow)} != ${want.now}`);
        if (row.balanceAfter !== want.after) problems.push(`p${id} balance after ${JSON.stringify(row.balanceAfter)} != ${want.after}`);
        if (row.arrow !== "\u2192") problems.push(`p${id} balance arrow ${JSON.stringify(row.arrow)}`);
        if (row.valueSouls !== 3) problems.push(`p${id} value row has ${row.valueSouls} soul icons`);
        if (want.color && !row.netColor.includes(want.color)) problems.push(`p${id} net color ${row.netColor}`);
        return problems;
    };
    const chip = (offer, id) => {
        const found = [...offer.gives.chips, ...offer.gets.chips].find((row) => row.id === id);
        if (!found) throw new Error(`missing ${id} in ${JSON.stringify(offer)}`);
        return found;
    };
    const rgb = (color) => color.replace(/\s+/g, "");

    dev.send("/monopolis_debug reset 0");
    await waitSnap({ turn: "start", pID: 0, ui: "n/a", money: { 0: 1500 } }, 12000);
    dev.send("/monopolis_debug draw chance fuckjail");
    await waitSnap({ turn: "card_result" });
    dev.send("/monopolis_acknowledgecard");
    await waitSnap({ turn: "endturn" });
    dev.send("/monopolis_debug draw communitychest fuckjail");
    await waitSnap({ turn: "card_result" });
    dev.send("/monopolis_acknowledgecard");
    await waitSnap({ turn: "endturn" });
    dev.send("/monopolis_debug own 1 brown1");
    dev.send("/monopolis_debug own 1 railroad1");
    dev.send("/monopolis_debug own 2 teal1 mortgaged");
    dev.send("/monopolis_debug money 1 500");
    dev.send("/monopolis_requesttrade");
    await waitSnap({ ui: "trade", trade: { offers: [], status: 0 } });

    tradeCmd({ type: "add_property", property: "brown1", from: 1, to: 2 });
    tradeCmd({ type: "add_property", property: "railroad1", from: 1, to: 0 });
    tradeCmd({ type: "add_property", property: "teal1", from: 2, to: 1 });
    tradeCmd({ type: "add_money", money: 120, from: 1, to: 0 });
    tradeCmd({ type: "add_jailcard", deck: "chance", from: 0, to: 3 });
    tradeCmd({ type: "add_jailcard", deck: "communitychest", from: 0, to: 1 });
    const offers = [
        { type: "property", from: 1, to: 2, property: "brown1" },
        { type: "property", from: 1, to: 0, property: "railroad1" },
        { type: "property", from: 2, to: 1, property: "teal1" },
        { type: "money", from: 1, to: 0, money: 120 },
        { type: "jailcard", from: 0, to: 3, deck: "chance" },
        { type: "jailcard", from: 0, to: 1, deck: "communitychest" },
    ];
    await waitSnap({ trade: { offers } });

    const shown = await until(async () => {
        const problems = [];
        const want = [
            "TradeOfferChip_gives_1_property_brown1",
            "TradeOfferChip_gives_1_property_railroad1",
            "TradeOfferChip_gives_1_money_0",
            "TradeOfferChip_gives_2_property_teal1",
            "TradeOfferChip_gives_0_jail_chance",
            "TradeOfferChip_gives_0_jail_communitychest",
            "TradeOfferChip_gets_3_jail_chance",
            "TradeOfferChip_gets_1_jail_communitychest",
        ];
        const ids = await page.evaluate(() => [...document.querySelectorAll("#stage [data-id^='TradeOfferChip_']")].map((el) => el.getAttribute("data-id")));
        for (const id of want) if (!ids.includes(id)) problems.push(`missing ${id}`);
        for (const id of [0, 1, 2, 3]) {
            const section = await readOffer(id);
            if (!section) problems.push(`TradeOfferPlayer_${id} missing`);
        }
        const stray = await page.evaluate(() => !!document.querySelector('[data-id="TradeOfferPlayer_4"], [data-id="TradeOfferPlayer_5"]'));
        if (stray) problems.push("a seat outside the trade has a section");
        const hook = await readHeader();
        if (hook.label !== "Trade value") problems.push(`#TradeValue label: ${JSON.stringify(hook.label)}`);
        // brown 60 + railroad 200 + mortgaged teal 50 + 120 souls + two jail cards at 50.
        if (hook.figure !== "530") problems.push(`trade value ${JSON.stringify(hook.figure)} != 530`);
        if (!hook.legend.includes("purchase price") || !hook.legend.includes("mortgage value") || !hook.legend.includes("Jail cards count as 50")) {
            problems.push(`value legend: ${JSON.stringify(hook.legend)}`);
        }
        if (!hook.note.includes("Everyone in the trade must accept")) problems.push(`sidebar note: ${JSON.stringify(hook.note)}`);
        return problems;
    }, 5000);
    if (shown.length) throw new Error(shown.join("; "));

    const seat = {};
    for (const id of [0, 1, 2, 3]) seat[id] = await readOffer(id);
    for (const id of [0, 1, 2, 3]) {
        if (!seat[id].gives.label.includes("Gives") || !seat[id].gets.label.includes("Gets")) {
            throw new Error(`player ${id} lanes: gives=${JSON.stringify(seat[id].gives.label)} gets=${JSON.stringify(seat[id].gets.label)}`);
        }
        if (!seat[id].name || seat[id].name !== seat[id].slotName) {
            throw new Error(`player ${id} name ${JSON.stringify(seat[id].name)} != slot ${JSON.stringify(seat[id].slotName)}`);
        }
    }

    const brown = chip(seat[1], "TradeOfferChip_gives_1_property_brown1");
    const brownGot = chip(seat[2], "TradeOfferChip_gets_2_property_brown1");
    for (const row of [brown, brownGot]) {
        if (!row.classes.includes("property") || !row.classes.includes("brown")) throw new Error(`brown classes: ${row.classes.join(" ")}`);
        if (!row.swatch.includes("brown")) throw new Error(`brown swatch: ${row.swatch.join(" ")}`);
        if (!rgb(row.swatchBg).includes("rgb(168,97,58)")) throw new Error(`brown tint: ${row.swatchBg}`);
        if (!row.text.includes("Mediterranean") || row.text.includes("Mediterranean Avenue") || !row.text.includes("60") || !row.remove) {
            throw new Error(`brown chip: ${row.text}`);
        }
    }
    if (!brown.text.includes("\u2192") || !brown.text.includes(seat[2].name)) throw new Error(`brown gives who: ${brown.text}`);
    if (!brownGot.text.includes("\u2190") || !brownGot.text.includes(seat[1].name)) throw new Error(`brown gets who: ${brownGot.text}`);
    const rail = chip(seat[1], "TradeOfferChip_gives_1_property_railroad1");
    if (!rail.classes.includes("railroad") || !rgb(rail.swatchBg).includes("rgb(135,150,166)")) {
        throw new Error(`railroad chip: ${rail.classes.join(" ")} ${rail.swatchBg}`);
    }
    if (!rail.text.includes("Reading RR") || !rail.text.includes("200") || !rail.text.includes(seat[0].name)) {
        throw new Error(`railroad name: ${rail.text}`);
    }
    const teal = chip(seat[2], "TradeOfferChip_gives_2_property_teal1");
    if (!teal.classes.includes("Mortgaged") || !teal.slash || !teal.swatch.includes("Mortgaged") || !teal.swatch.includes("teal")) {
        throw new Error(`mortgaged teal: slash=${teal.slash} classes=${teal.classes.join(" ")} swatch=${teal.swatch.join(" ")}`);
    }
    if (!rgb(teal.swatchBg).includes("rgb(48,96,100)") || !teal.text.includes("Oriental") || !teal.text.includes("50")) {
        throw new Error(`teal chip: ${teal.swatchBg} ${teal.text}`);
    }

    const souls = chip(seat[1], "TradeOfferChip_gives_1_money_0");
    const soulsGot = chip(seat[0], "TradeOfferChip_gets_0_money_1");
    for (const row of [souls, soulsGot]) {
        if (!row.classes.includes("souls") || !row.soul || !row.text.includes("120") || !row.remove) {
            throw new Error(`souls chip: ${JSON.stringify(row)}`);
        }
    }
    if (seat[1].gives.chips.filter((row) => row.classes.includes("souls")).length !== 1) {
        throw new Error("player 1 should have one souls chip toward player 0");
    }
    if (!souls.text.includes("\u2192") || !souls.text.includes(seat[0].name)) throw new Error(`souls gives who: ${souls.text}`);
    if (!soulsGot.text.includes("\u2190") || !soulsGot.text.includes(seat[1].name)) throw new Error(`souls gets who: ${soulsGot.text}`);

    const chance = chip(seat[0], "TradeOfferChip_gives_0_jail_chance");
    const chanceGot = chip(seat[3], "TradeOfferChip_gets_3_jail_chance");
    for (const row of [chance, chanceGot]) {
        if (!row.classes.includes("jailcard") || !row.classes.includes("chance") || !row.jail.includes("chance")) {
            throw new Error(`chance classes: ${row.classes.join(" ")} ${row.jail.join(" ")}`);
        }
        if (!rgb(row.jailBg).includes("rgb(232,135,46)")) throw new Error(`chance tint: ${row.jailBg}`);
        if (!row.text.includes("Get Out of Jail Free") || !row.text.includes("50") || !row.icon.includes("icon_info")) throw new Error(`chance chip: ${row.text} ${row.icon}`);
    }
    if (!chance.text.includes("\u2192") || !chance.text.includes(seat[3].name)) throw new Error(`chance who: ${chance.text}`);
    const chest = chip(seat[0], "TradeOfferChip_gives_0_jail_communitychest");
    if (!chest.jail.includes("communitychest") || !rgb(chest.jailBg).includes("rgb(61,124,196)")) {
        throw new Error(`community chest tint: ${chest.jailBg} ${chest.jail.join(" ")}`);
    }
    if (!chest.text.includes("Get Out of Jail Free") || !chest.text.includes("50") || !chest.icon.includes("icon_treasure") || !chest.text.includes(seat[1].name)) {
        throw new Error(`community chest chip: ${chest.text} ${chest.icon}`);
    }
    if (seat[3].gives.chips.length !== 0 || !seat[3].gives.nothing) {
        throw new Error(`player 3 Gives should say Nothing: ${JSON.stringify(seat[3].gives)}`);
    }

    // Player 0 gives only jail cards, 50 each. Player 1 pays 120 souls. Teal is mortgaged, so it counts at 50.
    const priced = [
        ...expectSide(seat[0], 0, { gives: "100", gets: "320", net: "+220", sign: "Pos", now: "1500", after: "1620", color: "rgb(112,248,193)" }),
        ...expectSide(seat[1], 1, { gives: "380", gets: "100", net: "\u2212285", sign: "Neg", now: "500", after: "380", color: "rgb(255,138,115)" }),
        ...expectSide(seat[2], 2, { gives: "50", gets: "60", net: "+10", sign: "Pos", now: "1500", after: "1500", color: "rgb(112,248,193)" }),
        ...expectSide(seat[3], 3, { gives: "0", gets: "50", net: "+50", sign: "Pos", now: "1500", after: "1500", color: "rgb(112,248,193)" }),
    ];
    if (priced.length) throw new Error(priced.join("; "));
    if (!seat[1].netClasses.includes("Fee") || !seat[1].feeStar) throw new Error("player 1 net does not mark the keep fee");
    if (seat[0].feeStar || seat[2].feeStar || seat[3].feeStar) throw new Error("a player who is not taking a mortgage has a fee star");
    await page.locator('[data-id="TradeOfferPlayer_1"] [data-id="TradeOfferNet"]').hover();
    await sleep(200);
    const offerNetTip = await page.evaluate(() => (document.body.innerText ?? "").replace(/\u2060/g, ""));
    if (!offerNetTip.includes("paid to the bank")) throw new Error(`sidebar net tooltip missing the keep fee: ${JSON.stringify(offerNetTip).slice(0, 400)}`);
    await page.locator('[data-id="TradeOfferChip_gives_1_property_brown1"]').hover();
    await sleep(200);
    const offerPropTip = await page.evaluate(() => (document.body.innerText ?? "").replace(/\u2060/g, ""));
    if (!offerPropTip.includes("Mediterranean Avenue") || !offerPropTip.includes("Mortgage Value")) {
        throw new Error(`offer chip did not open the property tooltip: ${JSON.stringify(offerPropTip).slice(0, 400)}`);
    }

    const clickRemove = async (id) => {
        const loc = page.locator(`[data-id="${id}"] .TradeOfferRemove`);
        await loc.waitFor({ state: "visible", timeout: 5000 });
        const box = await loc.boundingBox();
        if (!box || box.width < 8 || box.height < 8) throw new Error(`${id} remove button has no size`);
        await loc.click();
    };

    await clickRemove("TradeOfferChip_gives_1_property_brown1");
    await waitSnap({
        trade: {
            offers: [
                { type: "property", from: 1, to: 0, property: "railroad1" },
                { type: "property", from: 2, to: 1, property: "teal1" },
                { type: "money", from: 1, to: 0, money: 120 },
                { type: "jailcard", from: 0, to: 3, deck: "chance" },
                { type: "jailcard", from: 0, to: 1, deck: "communitychest" },
            ],
        },
    });
    const brownGone = await until(async () => {
        const left = await page.evaluate(() => document.querySelectorAll('[data-id="TradeOfferChip_gives_1_property_brown1"], [data-id="TradeOfferChip_gets_2_property_brown1"]').length);
        return left === 0 ? [] : [`brown chips still shown (${left})`];
    }, 5000);
    if (brownGone.length) throw new Error(brownGone.join("; "));

    await clickRemove("TradeOfferChip_gets_0_money_1");
    await waitSnap({
        trade: {
            offers: [
                { type: "property", from: 1, to: 0, property: "railroad1" },
                { type: "property", from: 2, to: 1, property: "teal1" },
                { type: "jailcard", from: 0, to: 3, deck: "chance" },
                { type: "jailcard", from: 0, to: 1, deck: "communitychest" },
            ],
        },
    });

    await clickRemove("TradeOfferChip_gets_3_jail_chance");
    await waitSnap({
        trade: {
            offers: [
                { type: "property", from: 1, to: 0, property: "railroad1" },
                { type: "property", from: 2, to: 1, property: "teal1" },
                { type: "jailcard", from: 0, to: 1, deck: "communitychest" },
            ],
        },
    });
    const kept = await readOffer(1);
    if (!kept.gives.chips.some((row) => row.id === "TradeOfferChip_gives_1_property_railroad1")) {
        throw new Error("removing other chips also dropped the railroad");
    }
    if (kept.gives.chips.some((row) => row.classes.includes("souls"))) throw new Error("souls chip still in player 1 Gives");
    // Railroad 200 remains, mortgaged teal is 50, and the leftover jail card is 50.
    // The server snapshot can land a frame before the sidebar repaints.
    const afterRemovals = await until(async () => {
        const header = await readHeader();
        return header.figure === "300" ? [] : [`trade value after removals ${JSON.stringify(header.figure)} != 300`];
    }, 5000);
    if (afterRemovals.length) throw new Error(afterRemovals.join("; "));
    const repriced = [
        ...expectSide(await readOffer(0), 0, { gives: "50", gets: "200", net: "+150", sign: "Pos", now: "1500", after: "1500", color: "rgb(112,248,193)" }),
        ...expectSide(kept, 1, { gives: "200", gets: "100", net: "\u2212105", sign: "Neg", now: "500", after: "500", color: "rgb(255,138,115)" }),
        ...expectSide(await readOffer(2), 2, { gives: "50", gets: "0", net: "\u221250", sign: "Neg", now: "1500", after: "1500", color: "rgb(255,138,115)" }),
    ];
    if (repriced.length) throw new Error(repriced.join("; "));
    await page.locator("#stage").screenshot({ path: path.join(SHOTS, "offer-chips.png") });
}

/**
 * Confirm overlay: a column per player, souls after the money lines, Gives / Gets,
 * the keep-fee note, and Accept / Reject. A keep fee the receiver cannot pay does not
 * disable Accept; that stays the debt breakdown's job.
 */
async function runConfirmScreenTest(page, dev) {
    const waitSnap = async (expect, ms = 8000) => {
        const problems = await until(async () => mismatches(expect, await snapshot()), ms);
        if (problems.length) throw new Error(problems.join("; "));
    };
    const textOf = (selector) => page.evaluate((q) => (document.querySelector(q)?.textContent ?? "").replace(/\u2060/g, ""), selector);
    const column = (pID) => page.evaluate((id) => {
        const root = document.querySelector(`[data-id="TradeConfirmPlayer_${id}"]`);
        if (!root) return null;
        const lane = (name) => (root.querySelector(`[data-id="${name}"]`)?.textContent ?? "").replace(/\u2060/g, "");
        const fee = root.querySelector('[data-id="TradeConfirmFee"]');
        const you = root.querySelector('[data-id="TradeConfirmYou"]');
        const feeShown = !!fee && !fee.classList.contains("Hidden") && getComputedStyle(fee).display !== "none";
        return {
            you: root.classList.contains("You"),
            youShown: !!you && !you.classList.contains("Hidden"),
            pill: (root.querySelector('[data-id="TradeConfirmPill"]')?.textContent ?? "").replace(/\u2060/g, ""),
            gives: lane("TradeConfirmGives"),
            gets: lane("TradeConfirmGets"),
            text: (root.textContent ?? "").replace(/\u2060/g, ""),
            fee: (fee?.textContent ?? "").replace(/\u2060/g, ""),
            feeShown,
            feeShort: fee?.classList.contains("Short") === true,
            feeCovers: fee?.classList.contains("Covers") === true,
            netValue: (root.querySelector('[data-id="TradeConfirmNetValueAmount"]')?.textContent ?? "").replace(/\u2060/g, "").trim(),
            netSouls: (root.querySelector('[data-id="TradeConfirmNetSoulsAmount"]')?.textContent ?? "").replace(/\u2060/g, "").trim(),
            feeMarked: root.querySelector('[data-id="TradeConfirmNetValue"]')?.classList.contains("Fee") === true
                && root.querySelector('[data-id="TradeConfirmNetSouls"]')?.classList.contains("Fee") === true,
            starShown: ["TradeConfirmNetValue", "TradeConfirmNetSouls"].every((id) => {
                const star = root.querySelector(`[data-id="${id}"] .TradeConfirmFeeStar`);
                if (!star) return false;
                const style = getComputedStyle(star);
                return style.visibility !== "collapse" && style.display !== "none";
            }),
        };
    }, pID);
    const waitColumn = async (pID, check) => {
        const problems = await until(async () => {
            const info = await column(pID);
            if (!info) return [`column ${pID} missing`];
            return check(info);
        }, 5000);
        if (problems.length) throw new Error(problems.join("; "));
        return column(pID);
    };
    const acceptDisabled = () => page.evaluate(() => document.querySelector('[data-id="TradeAcceptButton"]')?.classList.contains("disabled") === true);
    const blockShown = () => page.evaluate(() => {
        const el = document.querySelector('[data-id="TradeConfirmBlock"]');
        if (!el || el.classList.contains("Hidden")) return false;
        return getComputedStyle(el).display !== "none";
    });

    dev.send("/monopolis_debug reset 0");
    await waitSnap({ turn: "start", pID: 0, ui: "n/a", money: { 0: 1500 } }, 12000);
    dev.send("/monopolis_debug draw chance fuckjail");
    await waitSnap({ turn: "card_result" });
    dev.send("/monopolis_acknowledgecard");
    await waitSnap({ turn: "endturn", debt: null });
    dev.send("/monopolis_debug own 1 brown1 mortgaged");
    dev.send("/monopolis_debug money 0 2");
    dev.send("/monopolis_requesttrade");
    await waitSnap({ ui: "trade", trade: { status: 0 } });
    dev.send('/monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":0}');
    dev.send('/monopolis_trade {"type":"add_jailcard","deck":"chance","from":0,"to":1}');
    dev.send('/monopolis_trade {"type":"confirm"}');
    await waitSnap({
        trade: {
            status: 1,
            confirmations: {},
            offers: [
                { type: "property", from: 1, to: 0, property: "brown1" },
                { type: "jailcard", from: 0, to: 1, deck: "chance" },
            ],
        },
    });

    const progress = await until(async () => {
        const text = await textOf('[data-id="TradeConfirmProgressLabel"]');
        return text.includes("0 of 2 accepted") ? [] : [`progress ${JSON.stringify(text)}`];
    }, 5000);
    if (progress.length) throw new Error(progress.join("; "));
    if (await blockShown()) throw new Error("shortfall banner is up when nobody is in debt");
    if (await acceptDisabled()) throw new Error("Accept is disabled for a keep fee nobody owes as debt");

    const mine = await waitColumn(0, (info) => {
        const problems = [];
        if (!info.you) problems.push("local column is not marked You");
        if (info.pill !== "Your call") problems.push(`pill ${JSON.stringify(info.pill)}, expected Your call`);
        if (!info.gives.includes("Get Out of Jail Free") || !info.gives.includes("Chance card")) problems.push(`gives ${JSON.stringify(info.gives)}`);
        if (info.gives.includes("Mediterranean")) problems.push("jail lane also lists the title");
        if (!info.gets.includes("Mediterranean") || !info.gets.includes("30") || info.gets.includes("MTG")) problems.push(`gets ${JSON.stringify(info.gets)}`);
        if (!info.gets.includes("\u2190")) problems.push("gets line has no back arrow");
        if (!info.gives.includes("\u2192")) problems.push("gives line has no forward arrow");
        if (info.netValue !== "-23" || info.netSouls !== "-3" || !info.feeMarked || !info.starShown) problems.push(`nets ${info.netValue} / ${info.netSouls}, fee marked ${info.feeMarked}, star ${info.starShown}`);
        if (!info.feeShown || !info.feeShort) problems.push("keep-fee note is not short");
        if (!info.fee.includes("keep the mortgage") || !info.fee.includes("unmortgage it") || !info.fee.includes("short of the")) problems.push(`fee ${JSON.stringify(info.fee)}`);
        return problems;
    });
    await waitColumn(1, (info) => {
        const problems = [];
        if (info.you) problems.push("other column is marked You");
        if (info.pill !== "Waiting") problems.push(`pill ${JSON.stringify(info.pill)}, expected Waiting`);
        if (!info.gives.includes("Mediterranean")) problems.push(`gives ${JSON.stringify(info.gives)}`);
        if (!info.gets.includes("Get Out of Jail Free")) problems.push(`gets ${JSON.stringify(info.gets)}`);
        if (info.netValue !== "+20" || info.netSouls !== "0" || info.feeMarked || info.starShown) problems.push(`giver nets ${info.netValue} / ${info.netSouls}, fee marked ${info.feeMarked}, star ${info.starShown}`);
        if (info.feeShown) problems.push("giver has a keep-fee note");
        return problems;
    });
    await page.locator('[data-id="TradeConfirmPlayer_0"] [data-id="TradeConfirmFee"]').hover();
    await sleep(200);
    const feeTip = await page.evaluate(() => (document.body.innerText ?? "").replace(/\u2060/g, ""));
    if (!feeTip.includes("Mediterranean Avenue")) throw new Error(`keep-fee breakdown missing the title: ${JSON.stringify(feeTip).slice(0, 400)}`);
    const singleFee = await page.evaluate(() => {
        const shown = (el) => {
            for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
                const style = getComputedStyle(node);
                if (style.display === "none" || style.visibility === "collapse" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
            }
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
        };
        const boxes = [...document.querySelectorAll(".DebtBreakdown")].filter(shown);
        const box = boxes[0];
        const heading = box?.querySelector(".DebtBreakdownHeading");
        const style = heading ? getComputedStyle(heading) : null;
        const text = (box?.innerText ?? "").replace(/\u2060/g, "");
        return {
            count: boxes.length,
            single: box?.classList.contains("Single") === true,
            headingHidden: !!style && (style.visibility === "collapse" || style.display === "none"),
            owes: /\bOwes\b/.test(text) || text.includes("Rent"),
            title: text.includes("Mediterranean Avenue"),
        };
    });
    if (singleFee.count !== 1 || !singleFee.single || !singleFee.headingHidden || singleFee.owes || !singleFee.title) {
        throw new Error(`one-row tooltip still shows the total: ${JSON.stringify(singleFee)}`);
    }
    await page.locator('[data-id="TradeConfirmLine_gets_0_property_brown1"]').hover();
    await sleep(200);
    const propTip = await page.evaluate(() => (document.body.innerText ?? "").replace(/\u2060/g, ""));
    if (!propTip.includes("Mediterranean Avenue") || !propTip.includes("Mortgage Value")) {
        throw new Error(`property row did not open the property tooltip: ${JSON.stringify(propTip).slice(0, 400)}`);
    }
    await page.locator('[data-id="TradeConfirmPlayer_0"] [data-id="TradeConfirmNetValue"]').hover();
    await sleep(200);
    const netTip = await page.evaluate(() => (document.body.innerText ?? "").replace(/\u2060/g, ""));
    if (!netTip.includes("paid to the bank")) throw new Error(`net tooltip missing the keep fee: ${JSON.stringify(netTip).slice(0, 400)}`);
    const giverName = await page.evaluate(() => {
        const name = document.querySelector('[data-id="TradeConfirmPlayer_1"] [data-id="PlayerName"]');
        return (name?.textContent ?? "").trim();
    });
    if (!giverName || !mine.gets.includes(giverName)) throw new Error(`gets line does not name ${JSON.stringify(giverName)}`);
    const moved = await textOf('[data-id="TradeConfirmMovedAmount"]');
    if (moved.trim() !== "80") throw new Error(`total value moved ${JSON.stringify(moved)}, expected 80`);
    await page.locator("#stage").screenshot({ path: path.join(SHOTS, "confirm-short.png") });

    await page.locator('[data-id="TradeAcceptButton"]').click();
    await waitSnap({ trade: { status: 1, confirmations: { 0: true } } });
    await waitColumn(0, (info) => info.pill === "Accepted" ? [] : [`pill ${JSON.stringify(info.pill)}, expected Accepted`]);
    const mid = await until(async () => {
        const text = await textOf('[data-id="TradeConfirmProgressLabel"]');
        const message = await textOf('[data-id="TradeConfirmMessage"]');
        const problems = [];
        if (!text.includes("1 of 2 accepted")) problems.push(`progress ${JSON.stringify(text)}`);
        if (!message.includes("accepted") || !message.includes("Waiting")) problems.push(`message ${JSON.stringify(message)}`);
        return problems;
    }, 5000);
    if (mid.length) throw new Error(mid.join("; "));

    await page.locator('[data-id="TradeRejectButton"]').click();
    await waitColumn(0, (info) => info.pill === "Rejected" ? [] : [`pill ${JSON.stringify(info.pill)}, expected Rejected`]);
    const acceptOff = await until(async () => await acceptDisabled() ? [] : ["Accept still enabled after reject"], 3000);
    if (acceptOff.length) throw new Error(acceptOff.join("; "));
    // The close is already scheduled. Accept must not record, and the trade still exits.
    dev.send('/monopolis_trade {"type":"accept"}');
    await waitSnap({ ui: "trade", trade: { status: 1, confirmations: { 0: false } } });
    await waitSnap({ ui: "n/a", trade: null }, 8000);

    dev.send("/monopolis_debug money 0 100");
    dev.send("/monopolis_requesttrade");
    await waitSnap({ ui: "trade", trade: { status: 0 } });
    dev.send('/monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":0}');
    dev.send('/monopolis_trade {"type":"add_jailcard","deck":"chance","from":0,"to":1}');
    dev.send('/monopolis_trade {"type":"confirm"}');
    await waitSnap({ trade: { status: 1, confirmations: {} } });
    await waitColumn(0, (info) => {
        const problems = [];
        if (!info.feeShown || !info.feeCovers || info.feeShort) problems.push("keep-fee note is not the covers state");
        if (!info.fee.includes("covers the fee")) problems.push(`fee ${JSON.stringify(info.fee)}`);
        if (info.netValue !== "-23" || info.netSouls !== "-3" || !info.feeMarked) problems.push(`covered nets ${info.netValue} / ${info.netSouls}`);
        if (info.pill !== "Your call") problems.push(`pill ${JSON.stringify(info.pill)}`);
        return problems;
    });
    if (await acceptDisabled()) throw new Error("Accept is disabled when the keep fee is covered");
    if (await blockShown()) throw new Error("shortfall banner is up when the keep fee is covered");
    await page.locator("#stage").screenshot({ path: path.join(SHOTS, "confirm-covered.png") });
    // Right-click Accept sends confirm. With tradeAutoConfirm that accepts for every participant.
    await page.locator('[data-id="TradeAcceptButton"]').click({ button: "right" });
    await waitSnap({ trade: { status: 2, confirmations: { 0: true, 1: true } } });
    await waitSnap({ ui: "n/a", trade: null, owner: { brown1: 0 } }, 8000);
}
