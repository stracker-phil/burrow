export const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/** Spread on a part that moves its window: Tauri drags from anywhere inside it but its controls. */
export const DRAG_REGION = { "data-tauri-drag-region": "deep" } as const;
