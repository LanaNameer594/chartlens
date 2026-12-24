import {
  test,
  expect,
  type Page
} from "@playwright/test";

import AxeBuilder from "@axe-core/playwright";

import type {
  ExtractedChart
} from "../src/chartExtractor";

type Mode =
  | "idle"
  | "loading"
  | "success"
  | "empty"
  | "error";

const charts: ExtractedChart[] = [
  {
    title: "Revenue — Truncated Axis",
    type: "bar",
    axisMin: 95,
    axisMax: 105,
    scale: 0.0625,

    data: [
      {
        label: "2025",
        value: 100,
        pixelHeight: 80
      },
      {
        label: "2026",
        value: 105,
        pixelHeight: 160
      }
    ]
  },
  {
    title: "Revenue — Zero Baseline",
    type: "bar",
    axisMin: 0,
    axisMax: 150,
    scale: 1,

    data: [
      {
        label: "2025",
        value: 100,
        pixelHeight: 100
      },
      {
        label: "2026",
        value: 105,
        pixelHeight: 105
      }
    ]
  }
];

async function mockChrome(
  page: Page,
  mode: Mode
) {
  await page.addInitScript(
    ({ mode, charts }) => {
      const host = window as unknown as {
        chrome?: Record<string, unknown>
      };

      const api = host.chrome ?? {};

      Object.assign(api, {
        tabs: {
          query: async () => [
            {
              id: 1,
              url: "https://example.com"
            }
          ]
        },

        scripting: {
          executeScript: async () => {
            if (mode === "error") {
              throw new Error("Test scan error");
            }

            if (mode === "loading") {
              return new Promise<never>(() => {
                // Keep scanning active for testing.
              });
            }

            return [{
              result: mode === "empty"
                ? []
                : charts
            }];
          }
        }
      });

      if (!host.chrome) {
        host.chrome = api;
      }
    },
    { mode, charts }
  );
}

async function checkAccessibility(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags([
      "wcag2a",
      "wcag2aa",
      "wcag21a",
      "wcag21aa",
      "wcag22aa"
    ])
    .analyze();

  expect(results.violations).toEqual([]);
}

/* =========================================
   Interface state accessibility tests
   ========================================= */

const scenarios: Mode[] = [
  "idle",
  "loading",
  "success",
  "empty",
  "error"
];

for (const mode of scenarios) {
  test(`${mode} state accessibility`, async ({ page }) => {
    await mockChrome(page, mode);

    if (mode === "loading") {
      await page.emulateMedia({
        reducedMotion: "reduce"
      });
    }

    await page.goto("/");

    if (mode !== "idle") {
      await page.getByRole("button", {
        name: "Scan page"
      }).click();
    }

    if (mode === "idle") {
      await expect(
        page.getByRole("heading", {
          name: "Ready to inspect."
        })
      ).toBeVisible();
    }

    if (mode === "loading") {
      await expect(
        page.getByRole("button", {
          name: "Scanning…"
        })
      ).toHaveAttribute("aria-disabled", "true");

      await expect(
        page.locator(".scan-spinner")
      ).toHaveCSS("animation-name", "none");
    }

    if (mode === "success") {
      await expect(
        page.getByText("2 charts found", {
          exact: true
        })
      ).toBeVisible();
    }

    if (mode === "empty") {
      await expect(
        page.getByRole("heading", {
          name: "No supported charts found."
        })
      ).toBeVisible();
    }

    if (mode === "error") {
      await expect(
        page.getByRole("heading", {
          name: "Unable to scan."
        })
      ).toBeVisible();
    }

    await checkAccessibility(page);
  });
}

/* =========================================
   Keyboard navigation
   ========================================= */

test("supports keyboard-only navigation", async ({ page }) => {
    await mockChrome(page, "success");

    await page.goto("/");

    const scanButton = page.getByRole("button", {
        name: "Scan page"
    });

    await page.keyboard.press("Tab");

    await expect(scanButton).toBeFocused();

    await page.keyboard.press("Enter");

    await expect(
        page.getByText("2 charts found", {
        exact: true
        })
    ).toBeVisible();

    await expect(scanButton).toBeFocused();

    await page.keyboard.press("Tab");

    await expect(
        page.getByRole("button", {
            name: "View zero-baseline chart"
        })
    ).toBeFocused();

    await page.keyboard.press("Tab");

    const disclosure = page.locator(
        ".recovered-details summary"
    );

    await expect(disclosure).toBeFocused();

    await page.keyboard.press("Space");

    await expect(
        page.getByRole("table", {
        name: "Recovered values (estimated)"
        })
    ).toBeVisible();
});

/* =========================================
   Responsive layout
   ========================================= */

test("reflows at a 320px viewport", async ({ page }) => {
    await page.setViewportSize({
        width: 320,
        height: 700
    });

    await mockChrome(page, "success");

    await page.goto("/");

    await page.getByRole("button", {
        name: "Scan page"
    }).click();

    await expect(
        page.getByText("2 charts found", {
        exact: true
        })
    ).toBeVisible();

    const overflow = await page.evaluate(() => {
        return (
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth
        );
    });

    expect(overflow).toBeLessThanOrEqual(1);
});

test("opens and closes a zero-baseline reconstruction",
    async ({ page }) => {

        await mockChrome(page, "success");

        await page.goto("/");

        await page.getByRole("button", {
            name: "Scan page"
        }).click();

        const viewButton = page.getByRole("button", {
            name: "View zero-baseline chart"
        });

        await expect(viewButton).toHaveCount(1);

        await viewButton.click();

        const reconstruction = page.getByRole("img", {
            name: /Zero-baseline reconstruction/
        });

        await expect(reconstruction).toBeVisible();

        await expect(
            page.getByText("Vertical axis: 0–105", {
                exact: true
            })
        ).toBeVisible();

        await checkAccessibility(page);

        await page.getByRole("button", {
            name: "Hide zero-baseline chart"
        }).click();

        await expect(reconstruction).not.toBeVisible();
    }
);