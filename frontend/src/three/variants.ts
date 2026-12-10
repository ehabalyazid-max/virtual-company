/**
 * Swappable 3D character variants — shared between the R3F scene and the DOM UI
 * (no three.js imports here so the console page can bundle this list cheaply).
 * "soldier" loads the GLB rig at public/models/*.glb; every other id renders a
 * distinct procedural humanoid — drop a new GLB in public/models and register
 * it here to reskin the workforce without touching app logic.
 */
export const CHAR_VARIANTS = [
  { id: "soldier", label: "GLB Rig", hint: "Animated Soldier.glb" },
  { id: "executive", label: "Executive", hint: "Dark suit + tie" },
  { id: "engineer", label: "Engineer", hint: "Hoodie + headphones" },
  { id: "casual", label: "Casual", hint: "T-shirt + jeans" },
  { id: "formal", label: "Formal", hint: "Shirt + tie" },
  { id: "creative", label: "Creative", hint: "Color-block jacket" },
] as const;

export type CharVariantId = (typeof CHAR_VARIANTS)[number]["id"];

export const DEFAULT_VARIANT: CharVariantId = "soldier";
