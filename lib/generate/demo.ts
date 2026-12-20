import { AESTHETICS, type Aesthetic } from "../aesthetics";
import { SEEDS } from "../seeds";

export function demoWidget(prompt: string, aesthetic: Aesthetic) {
  const seed = SEEDS.find((s) => s.aesthetic === aesthetic.id) ?? SEEDS[0];
  const html = seed.html;
  return {
    html,
    title: prompt.trim().slice(0, 32) || seed.title,
    demo: true,
  };
}

export function closestAesthetic(id: string) {
  return AESTHETICS.find((a) => a.id === id) ?? AESTHETICS[0];
}
