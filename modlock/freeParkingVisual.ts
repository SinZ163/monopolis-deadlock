import { after, createEntity, createModel, createParticle, emitSound, entityPosition, findEntitiesByName, playModelAnimation, removeEntity, Vector, vector, WorldObject } from "modlock";
import { CDynamicProp, CPointClientUIWorldTextPanel } from "modlock/entities";

const print = console.log;

/**
 * Deadlock's dropped unsecured-soul pile, without the pickup.
 * `powerup_idol.vmdl` is the soul-orb cluster (one mesh, origin at a corner, about 194 units across).
 * Its animgraph idle plays `spin_anim`. The drop effect's control point 60 is a 0–255 colour
 * (the viewer leaves it at red 200,50,50; in game it is shardColor #99FFD6). `ability_apply`
 * sits on the model origin. `item_xp` is the native pickup and is never spawned.
 */
const IDOL = "models/props_gameplay/powerup_idol/powerup_idol.vmdl";
const DROP = "particles/environment/breakable_item_drop.vpcf";
/** Native gold-pickup collect: burst, glow, and beam flare. Tinted on control point 60. */
const GAINED = "particles/generic/powerup_spawner_gained.vpcf";
/** Idol, drop beam, and collect burst. Precached from main.ts. */
export const FREE_PARKING_RESOURCES = [IDOL, DROP, GAINED] as const;
/** shardColor from citadel_base_styles, as 0xRRGGBBAA. Written to control point 60. */
const SHARD = 0x99FFD6FF;
const LAYOUT = "file://{resources}/layout/{addon}/free_parking_pot.xml";
const IDOL_SCALE = 0.35;
/**
 * Corner card local space is 0..200 from the entity pivot. The shield is (100, 100).
 * In game, FREE is toward local (−X, +Y) and PARKING toward (+X, −Y).
 * The gap above PARKING is ~68 units from the shield: local (148, 52).
 */
const PILE_LOCAL = { x: 148, y: 52, z: 2 };
/** Same tile spot as the orbs. Panel height is 12, so the bottom sits at z 28, above the cluster. */
const LABEL_Z = 34;
/** Seconds the collect burst stays before its entity is removed. */
const BURST = 2;

function localToWorld(origin: Vector, yawDeg: number, local: Vector): Vector {
    const r = (yawDeg * Math.PI) / 180;
    const c = Math.cos(r), s = Math.sin(r);
    return {
        x: origin.x + local.x * c - local.y * s,
        y: origin.y + local.x * s + local.y * c,
        z: origin.z + local.z,
    };
}

/** Soul pile, drop effect, collect burst, and amount pill on the Free Parking tile. */
export class FreeParkingVisual {
    private fx: WorldObject | undefined;
    private gained: WorldObject | undefined;
    private idol: WorldObject | undefined;
    private label: number | undefined;
    private labelAmount: number | undefined;

    /** True while the drop effect is in the world. */
    get shown(): boolean {
        return this.fx !== undefined;
    }
    /** Amount on the pill, or null when the pill is down. */
    get labelValue(): number | null {
        return this.labelAmount ?? null;
    }
    /** True when the pile or the pill does not match a pot of `amount`. */
    stale(amount: number): boolean {
        const want = amount > 0;
        if (want !== this.shown) return true;
        return want && this.labelAmount !== amount;
    }
    /** Show the pile and pill for `amount`, or hide them when the pot is empty. */
    sync(amount: number): void {
        if (!(amount > 0)) {
            this.hide(false);
            return;
        }
        const place = this.place();
        if (!place) return;
        const pile = localToWorld(place.position, place.yaw, vector.at(PILE_LOCAL.x, PILE_LOCAL.y, PILE_LOCAL.z));
        const labelAt = localToWorld(place.position, place.yaw, vector.at(PILE_LOCAL.x, PILE_LOCAL.y, LABEL_Z));
        if (!this.idol) {
            const model = createModel({
                resource: IDOL,
                position: pile,
                facing: { pitch: 0, yaw: place.yaw, roll: 0 },
                scale: IDOL_SCALE,
            });
            if (model) {
                this.idol = model;
                const prop = model.entity();
                if (prop !== undefined) {
                    // The graph's only state is Idle, and that clip is the spin.
                    new CDynamicProp(prop).m_bUseAnimGraph = true;
                    if (!playModelAnimation(model, "spin_anim", "loop")) print("Free Parking idol spin did not start");
                }
            } else print("Free Parking idol failed to spawn");
        }
        if (!this.fx) {
            const idol = this.idol?.entity();
            this.fx = createParticle({
                resource: DROP,
                position: pile,
                parent: idol,
                color: SHARD,
                tintPoint: 60,
            });
            if (!this.fx) print("Free Parking drop effect failed to start");
        }
        this.setLabel(amount, labelAt);
    }
    /** Native soul-pickup burst. Call while the pile is still up, then sync the empty pot. */
    collect(): void {
        const place = this.place();
        if (!place) return;
        const at = localToWorld(place.position, place.yaw, vector.at(PILE_LOCAL.x, PILE_LOCAL.y, PILE_LOCAL.z));
        const idol = this.idol?.entity();
        if (idol !== undefined) emitSound(idol, "Powerup.Pickup.Souls");
        this.gained?.remove();
        this.gained = createParticle({
            resource: GAINED,
            position: at,
            color: SHARD,
            tintPoint: 60,
        });
        if (!this.gained) print("Free Parking collect burst failed to start");
    }
    /** Drop every Free Parking entity, including a collect burst still playing. */
    clear(): void {
        this.hide(true);
    }
    private hide(immediate: boolean): void {
        if (this.label !== undefined) {
            removeEntity(this.label);
            this.label = undefined;
        }
        this.labelAmount = undefined;
        this.fx?.remove();
        this.fx = undefined;
        this.idol?.remove();
        this.idol = undefined;
        if (immediate) {
            this.gained?.remove();
            this.gained = undefined;
            return;
        }
        // The collect burst is not parented to the idol, so the pile can go while the burst plays.
        const gained = this.gained;
        if (!gained) return;
        after(BURST, () => {
            if (this.gained !== gained) return;
            gained.remove();
            this.gained = undefined;
        });
    }
    /** Free Parking card pivot and yaw, so offsets stay in the tile's own axes. */
    private place(): { position: Vector; yaw: number } | undefined {
        const tile = findEntitiesByName("freeparking")[0];
        const place = tile !== undefined ? entityPosition(tile) : undefined;
        if (!place) {
            print("Free Parking tile is not on the map");
            return undefined;
        }
        return { position: place.position, yaw: place.facing.yaw };
    }
    /**
     * The floating pill: Deadlock's soul glyph plus the pot. A world-text panel, not item_xp,
     * so it has no pickup collision. `text_label` is the dialog variable that panel's message sets.
     */
    private setLabel(amount: number, at: Vector): void {
        if (this.label === undefined) {
            const handle = createEntity({
                designerName: "point_clientui_world_text_panel",
                subclass: "",
                team: 0,
                position: at,
                facing: { pitch: 0, yaw: 0, roll: 0 },
                transmitAlways: true,
                keyValues: [
                    { key: "dialog_layout_name", value: { text: LAYOUT } },
                    // width×dpi by height×dpi is the texture and the trace quad (22×12 = 264, 12×12 = 144).
                    // Tight on the glyph and four digits, so the beam is not hitting spare width.
                    { key: "width", value: { number: 22 } },
                    { key: "height", value: { number: 12 } },
                    { key: "panel_dpi", value: { number: 12 } },
                    { key: "disable_mip_gen", value: { boolean: true } },
                    { key: "ignore_input", value: { boolean: true } },
                    { key: "interact_distance", value: { number: 0 } },
                    { key: "orientation", value: { integer: 1 } },
                    { key: "horizontal_align", value: { integer: 1 } },
                    { key: "vertical_align", value: { integer: 1 } },
                    // Default world-panel material writes no depth, so the clear corners
                    // of the capsule do not cut the beam. ignore_depth uses the other
                    // material and still leaves those corners in the quad.
                    { key: "opaque", value: { boolean: false } },
                    { key: "solid", value: { integer: 0 } },
                    { key: "enabled", value: { boolean: true } },
                ],
            });
            if (handle === undefined) {
                print("Free Parking label failed to spawn");
                return;
            }
            // Spawn keyvalues already expand {addon}. Writing m_DialogXMLName after
            // spawn recreates every client entity and blanks the other panels.
            this.label = handle;
        }
        new CPointClientUIWorldTextPanel(this.label).inputSetMessage(String(amount));
        this.labelAmount = amount;
    }
}
