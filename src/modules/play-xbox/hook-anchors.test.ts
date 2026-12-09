import { describe, expect, test } from "bun:test";
import { anchorReport, loadSnapshot, SNAPSHOT_DIR } from "../../../scripts/snapshot/snapshot";
import { HOOK_ANCHORS } from "./hook-anchors";

const snapshot = await loadSnapshot(SNAPSHOT_DIR);
const report = snapshot ? anchorReport(HOOK_ANCHORS, snapshot) : [];

if (snapshot) {
    console.log(`Anchor health against play.xbox.com ${snapshot.version} (commit ${snapshot.commit})`);
    for (const { hook, matched, unmatched } of report) {
        console.log(`  ${unmatched.length ? 'UNMATCHED' : 'matched  '} ${hook}: ${matched.length}/${matched.length + unmatched.length}${unmatched.length ? `, missing ${unmatched.join(' | ')}` : ''}`);
    }
} else {
    console.log(`No site snapshot in ${SNAPSHOT_DIR}; run \`bun run snapshot\` to check hook anchors.`);
}

describe.skipIf(!snapshot)(`hook anchors match the site snapshot ${snapshot?.version}`, () => {
    test.each(report)("$hook", ({ unmatched }) => {
        expect(unmatched).toEqual([]);
    });
});
