/** Where a group of page commands applies: a view, a panel or one of the app's windows. */
export interface PageScope {
  id: string;
  /** The scope this one lies in; it must be registered first. Without one the scope lies in the window. */
  parent?: string;
  /** The group heading in Settings → Shortcuts and a shortcuts overview; the app passes it in its language. */
  label: string;
  /** Whether the view, panel or window shows now. A scope counts as active only while its parents are too. */
  isActive: () => boolean;
}

const scopes = new Map<string, PageScope>();

/** The scopes around `id`, nearest first. */
function ancestors(id: string): string[] {
  const chain: string[] = [];
  for (let parent = scopes.get(id)?.parent; parent !== undefined; parent = scopes.get(parent)?.parent) chain.push(parent);
  return chain;
}

/** Adds a scope commands can name, replacing one with the same id; throws on a parent that is not registered,
 *  which catches a typo when the app starts. Returns the function that takes it out again unless another
 *  registration replaced it since; commands and scopes inside a removed scope stay inactive until it is back. */
export function registerPageScope(scope: PageScope): () => void {
  if (scope.parent !== undefined) {
    if (!scopes.has(scope.parent)) throw new Error(`Scope "${scope.id}" has unknown parent "${scope.parent}"`);
    if (scope.parent === scope.id || ancestors(scope.parent).includes(scope.id)) throw new Error(`Scope "${scope.id}" would lie in itself`);
  }
  scopes.set(scope.id, scope);
  return () => {
    if (scopes.get(scope.id) === scope) scopes.delete(scope.id);
  };
}

/** A registered scope, for its label on a Shortcuts page. */
export const getPageScope = (id: string): PageScope | undefined => scopes.get(id);

/** Whether commands of `scope` apply now; a command without a scope applies in the whole window. */
export function isScopeActive(scope: string | undefined): boolean {
  if (scope === undefined) return true;
  return [scope, ...ancestors(scope)].every((id) => scopes.get(id)?.isActive() === true);
}

/** The ids of the scopes that apply now, in the order they were registered; a shortcuts overview shows the
 *  keys of these. */
export const activePageScopes = (): string[] => [...scopes.keys()].filter(isScopeActive);

/** How deep a scope lies: the inner scope's command wins a key two active commands share. */
export const scopeDepth = (scope: string | undefined): number => (scope === undefined ? 0 : ancestors(scope).length + 1);

/** Whether commands of the two scopes can apply at the same time: the same scope, or one lies in the other. */
export function scopesOverlap(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined || a === b) return true;
  return ancestors(a).includes(b) || ancestors(b).includes(a);
}

export function clearScopes() {
  scopes.clear();
}
