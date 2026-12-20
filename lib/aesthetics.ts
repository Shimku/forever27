export type AestheticId = "a1" | "a2" | "a3" | "a4" | "a5" | "a6" | "a7" | "a8";

export type Aesthetic = {
  id: AestheticId;
  name: string;
  short: string;
  accent: string;
  keywords: string[];
  directive: string;
};

export const AESTHETICS: Aesthetic[] = [
  {
    id: "a1",
    name: "Liquid Glass",
    short: "Liquid Glass",
    accent: "#38bdf8",
    keywords: ["liquid", "glass", "frosted", "ios", "crystal", "prism", "lens", "water", "orb", "refract"],
    directive:
      "Liquid Glass (Apple iOS 26 aesthetic). Deep luminous ambient mesh gradient background (rich sapphire/cyan/violet or warm twilight), layered translucent frosted glass surfaces (rgba(255,255,255,0.14) with backdrop-filter: blur(16px)), crisp 1px specular rim highlights (inset 0 1px 0 rgba(255,255,255,0.55)), soft internal caustic glow that responds to pointer movement or taps, clean system sans typography with crisp white ink and tabular numerals.",
  },
  {
    id: "a2",
    name: "Minimalism",
    short: "Minimalism",
    accent: "#ff5a1f",
    keywords: ["minimal", "braun", "rams", "swiss", "clean", "calm", "zen", "clock", "metronome", "audio", "drum"],
    directive:
      "Minimalism (Braun / Dieter Rams / Swiss International style). Crisp off-white (#f4f3ef) or matte obsidian (#111113) surface, hairline 1px structural rules (#d8d6cf or #26262a), generous breathing room, ultra-clean geometric sans + tabular numerals, and exactly ONE functional orange-red accent (#ff5a1f). Zero visual clutter, razor-sharp alignment, tactile micro-interactions.",
  },
  {
    id: "a3",
    name: "Pixel Craft",
    short: "Pixel Craft",
    accent: "#22c55e",
    keywords: ["pixel", "8bit", "8-bit", "retro", "arcade", "gameboy", "sprite", "tamagotchi", "snake", "shooter", "cat"],
    directive:
      "Pixel Craft (hand-crafted arcade / Merry Shipmas pixel art level). Crisp pixel rendering with image-rendering: pixelated on canvas and SVG, chunky 2px stepped bevel borders (bright top/left highlight, dark bottom/right shadow), intentional rich palette (deep indigo/forest/cream with vibrant emerald, coral, gold accents), genuine pixel-grid sprites and crisp bitmap/monospace numerals. Zero blurry scaling.",
  },
  {
    id: "a4",
    name: "Voxel 3D",
    short: "Voxel 3D",
    accent: "#6366f1",
    keywords: ["voxel", "3d", "isometric", "cube", "block", "tower", "stack", "minecraft", "campfire", "banana"],
    directive:
      "Voxel 3D (crisp isometric 3D voxel objects). Render genuine isometric 3D cubes on a clean <canvas> (scaled by devicePixelRatio) or crisp SVG projection with 3 distinct lit faces per voxel (bright top face, medium left face, shaded right face), soft ground shadow, clean studio backdrop (#eef2f8 or #121521), and playful click/drag physics (stacking, rotating, lighting, or bouncing voxels).",
  },
  {
    id: "a5",
    name: "Skeuomorphism",
    short: "Skeuomorphism",
    accent: "#f59e0b",
    keywords: ["skeuo", "hardware", "keycap", "switch", "brass", "knob", "dial", "tactile", "aluminum", "metal", "mechanical", "tuner"],
    directive:
      "Skeuomorphism (tactile physical materials). Brushed aluminum, matte warm ABS plastic (#ebe8e0), or knurled dark anodized metal (#1f2125) with realistic recessed wells, 3D beveled keycaps or rotary knobs with physical press travel (3-4px translateY on active), real multi-layered inner and outer drop shadows, and a glowing 7px hardware LED indicator.",
  },
  {
    id: "a6",
    name: "Metro UI",
    short: "Metro UI",
    accent: "#0078d7",
    keywords: ["metro", "live tile", "windows", "zune", "mosaic", "flat", "world clock", "bold", "ramen"],
    directive:
      "Metro UI (Windows Phone / Zune Live Tiles). Vibrant flat solid color blocks (#0078d7 cobalt, #e81123 crimson, #107c10 emerald, #ff8c00 amber, #744da9 plum), sharp 0-2px corners, bold crisp geometric sans-serif (Segoe UI / Helvetica Neue / system-ui), signature bottom-left title, huge ultra-clean live numeral or sliding/flipping live-tile pane transitions.",
  },
  {
    id: "a7",
    name: "Nothing Dot-Matrix",
    short: "Nothing",
    accent: "#d71921",
    keywords: ["nothing", "dot matrix", "dot-matrix", "led", "monochrome", "pomodoro", "oath", "countdown", "terminal"],
    directive:
      "Nothing Dot-Matrix (London industrial monochrome). Pure matte black (#0b0b0c) or crisp chalk (#f5f5f7) field, high-contrast dot-matrix LED numerals/glyphs drawn cleanly on canvas or SVG dot grids, hairline 1px framing (#232326), uppercase monospace micro-labels with wide letter-spacing, and a single crisp red (#d71921) or amber LED status dot.",
  },
  {
    id: "a8",
    name: "Risograph Print",
    short: "Risograph",
    accent: "#ff48b0",
    keywords: ["riso", "risograph", "print", "poster", "stamp", "paper", "tarot", "fortune", "candle", "wish", "ink"],
    directive:
      "Risograph Print (tactile editorial printmaking). Warm uncoated paper stock (#f6f1e7), bold overprinted riso ink layers (fluorescent pink #ff48b0, cobalt #1d4ed8, forest #15803d, marigold #eab308) using mix-blend-mode: multiply with subtle 1-2px print registration offset, fine paper grain texture, editorial serif/display typography, and a satisfying ink-stamp or card-pull interaction.",
  },
];

export function aestheticById(id: string) {
  if (id === "custom") {
    return {
      id: "a2" as AestheticId,
      name: "Custom Style",
      short: "Custom",
      accent: "#ec5e26",
      keywords: [],
      directive: "",
    };
  }
  return AESTHETICS.find((a) => a.id === id) ?? AESTHETICS[0];
}

function hashSeed(seed: string | number) {
  if (typeof seed === "number") return Math.abs(seed);
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function pickAesthetic(
  prompt: string,
  seed: string | number = 0,
  requested?: string | null,
  neighbors: string[] = [],
): Aesthetic {
  if (requested && requested !== "auto") {
    const found = AESTHETICS.find((a) => a.id === requested);
    if (found) return found;
  }
  const lower = prompt.toLowerCase();
  for (const a of AESTHETICS) {
    if (a.keywords.some((k) => lower.includes(k))) return a;
  }
  const pool = AESTHETICS.filter((a) => !neighbors.includes(a.id));
  const list = pool.length ? pool : AESTHETICS;
  return list[hashSeed(seed) % list.length];
}
