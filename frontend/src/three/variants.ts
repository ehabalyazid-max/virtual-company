/**
 * Swappable 3D character variants — shared between the R3F scene and the DOM UI
 * (no three.js imports here so the console page can bundle this list cheaply).
 * "soldier" loads the GLB rig at public/models/*.glb; every other id renders a
 * distinct procedural humanoid — drop a new GLB in public/models and register
 * it here to reskin the workforce without touching app logic.
 */
export const CHAR_VARIANTS = [
  { id: "soldier", label: "رسمي", hint: "هيكل GLB متحرك — Soldier.glb" },
  { id: "executive", label: "مدير", hint: "بدلة داكنة + ربطة عنق" },
  { id: "engineer", label: "مهندس", hint: "هودي + سماعات" },
  { id: "casual", label: "عملي", hint: "تيشيرت + جينز" },
  { id: "formal", label: "كلاسيكي", hint: "قميص + ربطة عنق" },
  { id: "creative", label: "إبداعي", hint: "جاكيت بألوان جريئة" },
] as const;

export type CharVariantId = (typeof CHAR_VARIANTS)[number]["id"];

export const DEFAULT_VARIANT: CharVariantId = "soldier";
