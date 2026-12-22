import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup, configure } from "@testing-library/react";
import { installDomStubs, resetWindowState } from "./testing";

configure({ asyncUtilTimeout: 3000, reactStrictMode: true });

afterEach(() => {
  cleanup();
  resetWindowState();
});

installDomStubs();
