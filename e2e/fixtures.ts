import { expect, test as base } from "@playwright/test";

type TestFixtures = { allowExpectedClientError: () => void };

export const test = base.extend<TestFixtures>({
  allowExpectedClientError: async ({ page }, use) => {
    let remaining = 0;
    const unexpected: string[] = [];
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      if (message.text().includes("Failed to load resource") && remaining > 0) { remaining -= 1; return; }
      unexpected.push(`console: ${message.text()}`);
    });
    page.on("pageerror", (error) => unexpected.push(`page error: ${error.message}`));
    page.on("response", (response) => {
      if (response.status() >= 500) unexpected.push(`HTTP ${response.status()}: ${response.url()}`);
    });
    await use(() => { remaining += 1; });
    expect(unexpected, "Unexpected browser console errors, uncaught exceptions, or 5xx responses").toEqual([]);
    expect(remaining, "An expected client error was not observed").toBe(0);
  },
  page: async ({ page }, use) => { await use(page); },
});

export { expect };
