// Logic probe: runs the mod's built-in probe (modlock/tests) in the sandbox and reports one line per scenario.
//   node tests/probe.mjs [name-filter]
import { startDev } from "./lib/modlock.mjs";

const only = process.argv[2];
const dev = startDev("probe", ["probe", ...(only ? [`only=${only}`] : [])], {
    previewPort: Number(process.env.MONOPOLIS_PREVIEW_PORT ?? 0),
});
let failed = 0;
let passed = 0;
dev.onLine((line) => {
    const m = line.match(/PROBE (PASS|FAIL) (.*)$/);
    if (m) {
        console.log(`${m[1]} ${m[2]}`);
        if (m[1] === "PASS") passed++; else failed++;
    }
});
let verdict;
try {
    const m = await dev.waitFor(/Monopolis probe (PASS|FAIL)/, 15 * 60 * 1000);
    verdict = m[1];
} catch (e) {
    console.log(`FAIL probe run: ${e.message}`);
    console.log(dev.tail());
    verdict = "FAIL";
}
await dev.stop();
if (passed + failed === 0 && verdict === "FAIL") failed = 1;
console.log(`probe: ${passed} passed, ${failed} failed (${verdict}); log: ${dev.logPath}`);
process.exit(verdict === "PASS" && failed === 0 ? 0 : 1);
