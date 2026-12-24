/**
 * Foundry Canvas Wallpaper Catalog & Custom Media Storage
 * Reuses the curated local wallpaper library and supports subtle animated
 * presets plus local image/video uploads stored in IndexedDB.
 */

export interface WallpaperPreset {
  id: string;
  label: string;
  category: "nature" | "abstract" | "minimal" | "animated";
  kind: "image" | "animated";
  url?: string;
  thumbUrl?: string;
  gradient?: string;
}

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  {
    id: "henrik-donnestad",
    label: "Nordic Ridge",
    category: "nature",
    kind: "image",
    url: "/wallpapers/henrik-donnestad-t2Sai-AqIpI.webp",
    thumbUrl: "/wallpapers/thumbs/henrik-donnestad-t2Sai-AqIpI.webp",
  },
  {
    id: "daniel-olah",
    label: "Twilight Horizon",
    category: "nature",
    kind: "image",
    url: "/wallpapers/daniel-olah-VS_kFx4yF5g.webp",
    thumbUrl: "/wallpapers/thumbs/daniel-olah-VS_kFx4yF5g.webp",
  },
  {
    id: "adrien-olichon",
    label: "Architectural Slate",
    category: "minimal",
    kind: "image",
    url: "/wallpapers/adrien-olichon-lHIdM7BrquM.webp",
    thumbUrl: "/wallpapers/thumbs/adrien-olichon-lHIdM7BrquM.webp",
  },
  {
    id: "erol-ahmed",
    label: "Misty Pines",
    category: "nature",
    kind: "image",
    url: "/wallpapers/erol-ahmed-XsQ8nUKpAO4.webp",
    thumbUrl: "/wallpapers/thumbs/erol-ahmed-XsQ8nUKpAO4.webp",
  },
  {
    id: "george-tsapakis",
    label: "Alpine Dusk",
    category: "nature",
    kind: "image",
    url: "/wallpapers/george-tsapakis-sSuxFPPBLUk.webp",
    thumbUrl: "/wallpapers/thumbs/george-tsapakis-sSuxFPPBLUk.webp",
  },
  {
    id: "jakob-owens",
    label: "Coastal Fog",
    category: "nature",
    kind: "image",
    url: "/wallpapers/jakob-owens-Hj6_lgJHqC4.webp",
    thumbUrl: "/wallpapers/thumbs/jakob-owens-Hj6_lgJHqC4.webp",
  },
  {
    id: "joel-filipe",
    label: "Warm Prism",
    category: "abstract",
    kind: "image",
    url: "/wallpapers/joel-filipe-Wc8k-KryEPM.webp",
    thumbUrl: "/wallpapers/thumbs/joel-filipe-Wc8k-KryEPM.webp",
  },
  {
    id: "jon-tyson",
    label: "Calm Canopy",
    category: "nature",
    kind: "image",
    url: "/wallpapers/jon-tyson-gIVzDR6JRWc.webp",
    thumbUrl: "/wallpapers/thumbs/jon-tyson-gIVzDR6JRWc.webp",
  },
  {
    id: "pawel-czerwinski-1",
    label: "Obsidian Flow",
    category: "abstract",
    kind: "image",
    url: "/wallpapers/pawel-czerwinski-8uZPynIu-rQ.webp",
    thumbUrl: "/wallpapers/thumbs/pawel-czerwinski-8uZPynIu-rQ.webp",
  },
  {
    id: "pawel-czerwinski-2",
    label: "Soft Mineral",
    category: "abstract",
    kind: "image",
    url: "/wallpapers/pawel-czerwinski-EKGBAu6QL10.webp",
    thumbUrl: "/wallpapers/thumbs/pawel-czerwinski-EKGBAu6QL10.webp",
  },
  {
    id: "pawel-czerwinski-3",
    label: "Evening Mist",
    category: "abstract",
    kind: "image",
    url: "/wallpapers/pawel-czerwinski-hNrd99q5peI.webp",
    thumbUrl: "/wallpapers/thumbs/pawel-czerwinski-hNrd99q5peI.webp",
  },
  {
    id: "pawel-czerwinski-4",
    label: "Cobalt Drift",
    category: "abstract",
    kind: "image",
    url: "/wallpapers/pawel-czerwinski-ruJm3dBXCqw.webp",
    thumbUrl: "/wallpapers/thumbs/pawel-czerwinski-ruJm3dBXCqw.webp",
  },
  {
    id: "scott-webb",
    label: "Fern Shadow",
    category: "nature",
    kind: "image",
    url: "/wallpapers/scott-webb-aHhhdKUP77M.webp",
    thumbUrl: "/wallpapers/thumbs/scott-webb-aHhhdKUP77M.webp",
  },
  {
    id: "shapelined",
    label: "Silk Contour",
    category: "minimal",
    kind: "image",
    url: "/wallpapers/shapelined-_JBKdviweXI.webp",
    thumbUrl: "/wallpapers/thumbs/shapelined-_JBKdviweXI.webp",
  },
  {
    id: "sharon-mccutcheon",
    label: "Pastel Wash",
    category: "abstract",
    kind: "image",
    url: "/wallpapers/sharon-mccutcheon-NkQD-RHhbvY.webp",
    thumbUrl: "/wallpapers/thumbs/sharon-mccutcheon-NkQD-RHhbvY.webp",
  },
  {
    id: "cassi-josh",
    label: "Linen Grain",
    category: "minimal",
    kind: "image",
    url: "/wallpapers/cassi-josh-lhnOvu72BM8.webp",
    thumbUrl: "/wallpapers/thumbs/cassi-josh-lhnOvu72BM8.webp",
  },
  {
    id: "tobias-van-schneider",
    label: "Moonlit Peak",
    category: "nature",
    kind: "image",
    url: "/wallpapers/tobias-van-schneider-lHGeqh3XhRY.webp",
    thumbUrl: "/wallpapers/thumbs/tobias-van-schneider-lHGeqh3XhRY.webp",
  },
  {
    id: "vincent-burkhead",
    label: "Quiet Meadow",
    category: "nature",
    kind: "image",
    url: "/wallpapers/vincent-burkhead-LhlxYMfnTF0.webp",
    thumbUrl: "/wallpapers/thumbs/vincent-burkhead-LhlxYMfnTF0.webp",
  },
  {
    id: "vinicius-amano",
    label: "Oceanic Haze",
    category: "abstract",
    kind: "image",
    url: "/wallpapers/vinicius-amano-f9oQZOk9vnk.webp",
    thumbUrl: "/wallpapers/thumbs/vinicius-amano-f9oQZOk9vnk.webp",
  },
  {
    id: "ambient-slate-tide",
    label: "Ambient Slate Tide",
    category: "animated",
    kind: "animated",
    gradient:
      "radial-gradient(circle at 22% 28%, rgba(114, 165, 210, 0.34), transparent 52%), radial-gradient(circle at 78% 72%, rgba(76, 122, 138, 0.30), transparent 56%), linear-gradient(135deg, #0d1218 0%, #151c24 52%, #0e141a 100%)",
  },
  {
    id: "ambient-warm-dawn",
    label: "Ambient Warm Study",
    category: "animated",
    kind: "animated",
    gradient:
      "radial-gradient(circle at 26% 30%, rgba(196, 147, 75, 0.28), transparent 54%), radial-gradient(circle at 76% 68%, rgba(118, 138, 165, 0.26), transparent 56%), linear-gradient(135deg, #111317 0%, #1d1b1a 50%, #12151c 100%)",
  },
  {
    id: "ambient-forest-calm",
    label: "Ambient Forest Calm",
    category: "animated",
    kind: "animated",
    gradient:
      "radial-gradient(circle at 30% 25%, rgba(79, 138, 114, 0.28), transparent 55%), radial-gradient(circle at 72% 76%, rgba(85, 124, 123, 0.28), transparent 55%), linear-gradient(135deg, #0b1110 0%, #14201c 50%, #0d1214 100%)",
  },
];

export function findWallpaperPreset(id: string | undefined | null): WallpaperPreset {
  return WALLPAPER_PRESETS.find((w) => w.id === id) ?? WALLPAPER_PRESETS[0];
}

// IndexedDB persistence for user-uploaded custom wallpaper images & videos
const DB_NAME = "foundry_wallpaper_media_v1";
const STORE_NAME = "media";

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open wallpaper DB"));
  });
}

export async function saveCustomWallpaperFile(id: string, file: Blob): Promise<void> {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(file, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadCustomWallpaperUrl(id: string): Promise<string | null> {
  try {
    const db = await openMediaDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!blob) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function deleteCustomWallpaperFile(id: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup errors
  }
}
