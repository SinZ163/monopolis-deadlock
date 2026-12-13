/**
 * Addon content paths. Precache expands `{addon}` once per map load; hot
 * reloads get a new addon id, so spawn/particles must keep using the first
 * resolved names (stored in handoff).
 */
export type AddonResources = {
  tileCard125: string;
  tileCard200: string;
  destRing: string;
  goSquare: string;
};

const TEMPLATES: AddonResources = {
  tileCard125: "models/{addon}/tile_card_125x200.vmdl",
  tileCard200: "models/{addon}/tile_card_200x200.vmdl",
  destRing: "particles/{addon}/dest-ring.vpcf",
  goSquare: "particles/{addon}/go-square.vpcf",
};

let current: AddonResources = { ...TEMPLATES };

export function addonResources(): AddonResources {
  return current;
}

export function addonResourcesUnresolved(): boolean {
  return current.tileCard125.includes("{addon}");
}

/** Restore paths captured on the first map load (handoff). */
export function loadAddonResources(saved: Partial<AddonResources> | undefined): boolean {
  if (!saved?.tileCard125 || saved.tileCard125.includes("{addon}")) return false;
  const addon = addonFromPath(saved.tileCard125) ?? "{addon}";
  current = {
    tileCard125: saved.tileCard125,
    tileCard200: saved.tileCard200 ?? TEMPLATES.tileCard200.replace("{addon}", addon),
    destRing: saved.destRing ?? TEMPLATES.destRing.replace("{addon}", addon),
    goSquare: saved.goSquare ?? TEMPLATES.goSquare.replace("{addon}", addon),
  };
  return !addonResourcesUnresolved();
}

/** Derive every addon path from a resolved models/…, particles/…, or layout/… path. */
export function rememberAddonFromPath(path: string): boolean {
  const addon = addonFromPath(path);
  if (!addon) return false;
  current = {
    tileCard125: `models/${addon}/tile_card_125x200.vmdl`,
    tileCard200: `models/${addon}/tile_card_200x200.vmdl`,
    destRing: `particles/${addon}/dest-ring.vpcf`,
    goSquare: `particles/${addon}/go-square.vpcf`,
  };
  return true;
}

function addonFromPath(path: string): string | undefined {
  const m = path.match(/(?:^|\/)(?:models|particles|layout)\/([^/]+)\//);
  return m?.[1];
}
