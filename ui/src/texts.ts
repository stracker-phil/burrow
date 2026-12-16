/** A component's texts: the app's where it passes them, the English defaults elsewhere. Read on every
 *  render, so texts that follow a language switch (getters) stay current. */
export function textsOf<T extends object>(defaults: T, given: Partial<T> | undefined): T {
  return given ? { ...defaults, ...given } : defaults;
}

export const capitalize = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);
