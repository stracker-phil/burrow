// The door for an app's tests (`@burrow/ui/testing`): it imports Vitest, so app code never imports it.
export { createEventHub, type EventHub } from "./events";
export { mockApi, type MockedApi } from "./mockApi";
