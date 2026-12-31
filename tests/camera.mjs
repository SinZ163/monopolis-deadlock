// Pose checks for the in-match managed camera. No game required.
//   node tests/camera.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { ROOT } from "./lib/modlock.mjs";

const source = fs.readFileSync(path.join(ROOT, "modlock/managedCameraPose.ts"), "utf8");
const script = stripTypeScriptTypes(source, { mode: "transform" }).replace(/^export /gm, "");
const context = vm.createContext({ console, Math });
vm.runInContext(`${script}
this.api = { boardFrame, followPose, landingPose, jailPose, parkingPose, goLiftPose, smoothPose, isOutsideBoard, looksInward, distance, CAMERA_FOV, CAMERA_HEIGHT, HERO_LOOK_HEIGHT, LANDING_HEIGHT, CORNER_LIFT, aimAt, add, flatten, sub, normalize, angleDelta };
`, context, { filename: "managedCameraPose.ts" });
const {
    boardFrame, followPose, landingPose, jailPose, parkingPose, goLiftPose, smoothPose,
    isOutsideBoard, looksInward, distance, CAMERA_FOV, CAMERA_HEIGHT, HERO_LOOK_HEIGHT,
    LANDING_HEIGHT, CORNER_LIFT, aimAt, add, flatten, sub, normalize, angleDelta,
} = context.api;

// Square board, 1400 on a side, tiles along each edge.
const tiles = [];
for (let i = 0; i < 10; i++) tiles.push({ x: 700, y: -700 + i * 140, z: 0 });
for (let i = 0; i < 10; i++) tiles.push({ x: 700 - i * 140, y: 700, z: 0 });
for (let i = 0; i < 10; i++) tiles.push({ x: -700, y: 700 - i * 140, z: 0 });
for (let i = 0; i < 10; i++) tiles.push({ x: -700 + i * 140, y: -700, z: 0 });
const board = boardFrame(tiles);

let failed = 0;
let total = 0;
function check(name, ok, detail) {
    total++;
    if (ok) console.log(`PASS ${name}`);
    else { failed++; console.log(`FAIL ${name}: ${detail}`); }
}

const midTravel = { x: tiles[5].x - tiles[4].x, y: tiles[5].y - tiles[4].y, z: 0 };
const mid = followPose(board, tiles[4], undefined, midTravel);
const mid2 = followPose(board, tiles[6], undefined, midTravel);
check("follow camera sits outside the board", isOutsideBoard(board, mid.pose.position, tiles[4]), JSON.stringify(mid.pose.position));
check("follow camera looks inward toward the centre", looksInward(board, mid.pose), JSON.stringify(mid.pose.facing));
check("follow camera is above the hero", mid.pose.position.z > tiles[4].z + 160, `z=${mid.pose.position.z}`);
check("follow camera sits lower than the old 400 height", mid.pose.position.z === tiles[4].z + CAMERA_HEIGHT && CAMERA_HEIGHT < 400, `z=${mid.pose.position.z} height=${CAMERA_HEIGHT}`);
const midHero = add(tiles[4], { x: 0, y: 0, z: HERO_LOOK_HEIGHT });
const midAim = aimAt(mid.pose.position, midHero);
check(
    "follow camera keeps the hero centred",
    Math.abs(mid.pose.facing.yaw - midAim.yaw) < 0.01 && Math.abs(mid.pose.facing.pitch - midAim.pitch) < 0.01,
    `facing ${JSON.stringify(mid.pose.facing)} aim ${JSON.stringify(midAim)}`,
);
const midBehind = flatten(sub(tiles[4], mid.pose.position));
const midTravelDir = normalize(midTravel);
check(
    "follow camera sits behind the hero along travel",
    midBehind.x * midTravelDir.x + midBehind.y * midTravelDir.y > 40,
    `behind ${JSON.stringify(midBehind)} travel ${JSON.stringify(midTravelDir)}`,
);
check(
    "same board side keeps a fixed follow angle",
    angleDelta(mid.pose.facing.yaw, mid2.pose.facing.yaw) < 1 && Math.abs(mid.pose.facing.pitch - mid2.pose.facing.pitch) < 1,
    `${JSON.stringify(mid.pose.facing)} vs ${JSON.stringify(mid2.pose.facing)}`,
);

const farTravel = { x: tiles[25].x - tiles[24].x, y: tiles[25].y - tiles[24].y, z: 0 };
const far = followPose(board, tiles[24], undefined, farTravel);
const opposite = Math.sign(far.pose.position.x) !== Math.sign(mid.pose.position.x)
    || Math.sign(far.pose.position.y) !== Math.sign(mid.pose.position.y);
check("opposite side puts the camera on the opposite side", opposite, `${JSON.stringify(mid.pose.position)} vs ${JSON.stringify(far.pose.position)}`);
check("opposite camera still looks inward", looksInward(board, far.pose), JSON.stringify(far.pose.facing));
check(
    "different sides use different follow angles",
    angleDelta(mid.pose.facing.yaw, far.pose.facing.yaw) > 45,
    `${mid.pose.facing.yaw} vs ${far.pose.facing.yaw}`,
);

const cornerTravel = { x: tiles[11].x - tiles[10].x, y: tiles[11].y - tiles[10].y, z: 0 };
const corner = followPose(board, tiles[10], undefined, cornerTravel);
check("corner camera stays outside", isOutsideBoard(board, corner.pose.position, tiles[10]), JSON.stringify(corner.pose.position));
check("corner camera looks inward", looksInward(board, corner.pose), JSON.stringify(corner.pose.facing));
check(
    "corner camera pulls up from the side follow",
    corner.pose.position.z >= tiles[10].z + CAMERA_HEIGHT + CORNER_LIFT * 0.8,
    `z=${corner.pose.position.z}`,
);

const landed = landingPose(board, tiles[4], undefined, midTravel);
check(
    "landing shot is closer and lower than follow",
    distance(landed.pose.position, tiles[4]) < distance(mid.pose.position, tiles[4])
        && landed.pose.position.z < mid.pose.position.z
        && landed.pose.position.z === tiles[4].z + LANDING_HEIGHT,
    `landing ${JSON.stringify(landed.pose.position)} follow ${JSON.stringify(mid.pose.position)}`,
);
const landHero = add(tiles[4], { x: 0, y: 0, z: HERO_LOOK_HEIGHT });
const landAim = aimAt(landed.pose.position, landHero);
check(
    "landing shot keeps the hero centred",
    Math.abs(landed.pose.facing.yaw - landAim.yaw) < 0.01 && Math.abs(landed.pose.facing.pitch - landAim.pitch) < 0.01,
    `facing ${JSON.stringify(landed.pose.facing)} aim ${JSON.stringify(landAim)}`,
);

const jail = jailPose(board, tiles[10]);
check("jail shot stays outside and looks inward", isOutsideBoard(board, jail.pose.position, tiles[10]) && looksInward(board, jail.pose), JSON.stringify(jail.pose));
const parking = parkingPose(board, tiles[20]);
check("free parking shot stays outside", isOutsideBoard(board, parking.pose.position, tiles[20]), JSON.stringify(parking.pose.position));
const lifted = goLiftPose(board, tiles[1], undefined, { x: tiles[2].x - tiles[1].x, y: tiles[2].y - tiles[1].y, z: 0 });
const goFollow = followPose(board, tiles[1], undefined, { x: tiles[2].x - tiles[1].x, y: tiles[2].y - tiles[1].y, z: 0 });
check("GO lift sits higher than the follow shot", lifted.pose.position.z > goFollow.pose.position.z, `lift ${lifted.pose.position.z} follow ${goFollow.pose.position.z}`);

let pose = mid.pose;
for (let i = 0; i < 24; i++) pose = smoothPose(pose, far.pose, 1 / 12, 0.55);
check(
    "turn change eases toward the new pose",
    distance(pose.position, far.pose.position) < distance(mid.pose.position, far.pose.position) * 0.35,
    `remaining ${distance(pose.position, far.pose.position)}`,
);
check("smoothed pose still looks inward", looksInward(board, pose), JSON.stringify(pose.facing));

let around = mid.pose;
let outward = mid.outward;
let travel = mid.travel;
let walkOk = true;
let walkDetail = "";
for (let i = 4; i < 16; i++) {
    const tile = tiles[i];
    const step = { x: tiles[i + 1].x - tile.x, y: tiles[i + 1].y - tile.y, z: 0 };
    const next = followPose(board, tile, outward, step);
    outward = next.outward;
    travel = next.travel;
    around = smoothPose(around, next.pose, 1 / 12, 0.28);
    const hero = add(tile, { x: 0, y: 0, z: HERO_LOOK_HEIGHT });
    const aim = aimAt(next.pose.position, hero);
    const centred = Math.abs(next.pose.facing.yaw - aim.yaw) < 0.01 && Math.abs(next.pose.facing.pitch - aim.pitch) < 0.01;
    if (!isOutsideBoard(board, around.position, tile) || !looksInward(board, around) || !centred) {
        walkOk = false;
        walkDetail = `tile ${JSON.stringify(tile)} pose ${JSON.stringify(around)} travel ${JSON.stringify(travel)}`;
        break;
    }
}
check("walking a corner keeps the camera outside and inward", walkOk, walkDetail);
check("match camera uses a narrower fov than the default 90", CAMERA_FOV < 90 && CAMERA_FOV >= 60, `fov=${CAMERA_FOV}`);

console.log(`camera: ${total - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
