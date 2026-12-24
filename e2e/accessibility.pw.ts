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

/* =========================================
   Chrome API mock
   ========================================= */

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

/* =========================================
   Accessibility validation
   ========================================= */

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
                name: "Scan page",
                exact: true
            }).click();
        }

        /* Idle state */

        if (mode === "idle") {
            await expect(
                page.getByRole("heading", {
                    name: "Scan the current webpage",
                    exact: true
                })
            ).toBeVisible();

            await expect(
                page.getByRole("heading", {
                    name: "Inspect a captured image",
                    exact: true
                })
            ).toBeVisible();

            await expect(
                page.getByRole("button", {
                    name: "Scan page",
                    exact: true
                })
            ).toBeVisible();

            await expect(
                page.getByRole("button", {
                    name: "Inspect",
                    exact: true
                })
            ).toBeVisible();

            await expect(
                page.getByText("OR", {
                    exact: true
                })
            ).toBeVisible();

            await expect(
                page.getByRole("button", {
                    name: "Back to main menu"
                })
            ).toHaveCount(0);
        }

        /* Loading state */

        if (mode === "loading") {
            await expect(
                page.getByRole("heading", {
                    name: "Analyzing charts…",
                    exact: true
                })
            ).toBeVisible();

            await expect(
                page.locator("#scan-results")
            ).toHaveAttribute("aria-busy", "true");

            await expect(
                page.locator(".scan-spinner")
            ).toHaveCSS("animation-name", "none");
        }

        /* Success state */

        if (mode === "success") {
            await expect(
                page.getByText("2 charts found", {
                    exact: true
                })
            ).toBeVisible();
        }

        /* Empty state */

        if (mode === "empty") {
            await expect(
                page.getByRole("heading", {
                    name: "No supported charts found."
                })
            ).toBeVisible();
        }

        /* Error state */

        if (mode === "error") {
            await expect(
                page.getByRole("heading", {
                    name: "Unable to scan."
                })
            ).toBeVisible();
        }

        /* Active workflow navigation */

        if (mode !== "idle") {
            await expect(
                page.getByRole("button", {
                    name: "Back to main menu"
                })
            ).toBeVisible();

            await expect(
                page.getByRole("button", {
                    name: "Scan page",
                    exact: true
                })
            ).toHaveCount(0);

            await expect(
                page.getByText("OR", {
                    exact: true
                })
            ).toHaveCount(0);
        }

        /* Hide alternative inspection during active
           and successful scans. */

        if (
            mode === "loading" ||
            mode === "success"
        ) {
            await expect(
                page.getByRole("button", {
                    name: "Inspect",
                    exact: true
                })
            ).toHaveCount(0);
        }

        /* Offer image inspection when scanning
           produces an empty result or an error. */

        if (
            mode === "empty" ||
            mode === "error"
        ) {
            await expect(
                page.getByRole("button", {
                    name: "Inspect",
                    exact: true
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
        name: "Scan page",
        exact: true
    });

    const inspectButton = page.getByRole("button", {
        name: "Inspect",
        exact: true
    });

    const backButton = page.getByRole("button", {
        name: "Back to main menu"
    });

    // Navigate to Scan page.
    await page.keyboard.press("Tab");

    await expect(scanButton).toBeFocused();

    // Navigate to Inspect.
    await page.keyboard.press("Tab");

    await expect(inspectButton).toBeFocused();

    // Return to Scan page.
    await page.keyboard.press("Shift+Tab");

    await expect(scanButton).toBeFocused();

    // Start the scan.
    await page.keyboard.press("Enter");

    await expect(
        page.getByText("2 charts found", {
            exact: true
        })
    ).toBeVisible();

    // Focus moves to Back when Scan page is removed.
    await expect(backButton).toBeFocused();

    // Navigate to the reconstruction control.
    await page.keyboard.press("Tab");

    await expect(
        page.getByRole("button", {
            name: "View zero-baseline chart"
        })
    ).toBeFocused();

    // Navigate to the recovered values disclosure.
    await page.keyboard.press("Tab");

    const disclosure = page.locator(
        ".recovered-details summary"
    );

    await expect(disclosure).toBeFocused();

    // Expand the disclosure.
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

    const getOverflow = () =>
        page.evaluate(() => {
            return (
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth
            );
        });

    await expect(
        page.getByRole("heading", {
            name: "Scan the current webpage",
            exact: true
        })
    ).toBeVisible();

    await expect(
        page.getByRole("heading", {
            name: "Inspect a captured image",
            exact: true
        })
    ).toBeVisible();

    await expect(
        page.getByRole("button", {
            name: "Inspect",
            exact: true
        })
    ).toBeVisible();

    // Verify the initial inspection layout.
    expect(await getOverflow()).toBeLessThanOrEqual(1);

    await page.getByRole("button", {
        name: "Scan page",
        exact: true
    }).click();

    await expect(
        page.getByText("2 charts found", {
            exact: true
        })
    ).toBeVisible();

    // Verify the completed audit layout.
    expect(await getOverflow()).toBeLessThanOrEqual(1);
});

/* =========================================
   Zero-baseline reconstruction
   ========================================= */

test(
    "opens and closes a zero-baseline reconstruction",
    async ({ page }) => {
        await mockChrome(page, "success");

        await page.goto("/");

        await page.getByRole("button", {
            name: "Scan page",
            exact: true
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

/* =========================================
   Return to the main inspection screen
   ========================================= */

test("returns to the main inspection screen", async ({ page }) => {
    await mockChrome(page, "success");

    await page.goto("/");

    await page.getByRole("button", {
        name: "Scan page",
        exact: true
    }).click();

    await expect(
        page.getByText("2 charts found", {
            exact: true
        })
    ).toBeVisible();

    // Return to the main screen.
    await page.getByRole("button", {
        name: "Back to main menu"
    }).click();

    // Verify that keyboard focus is restored.
    await expect(
        page.getByRole("button", {
            name: "Scan page",
            exact: true
        })
    ).toBeFocused();

    // Verify that the alternative option is restored.
    await expect(
        page.getByRole("button", {
            name: "Inspect",
            exact: true
        })
    ).toBeVisible();

    await expect(
        page.getByText("OR", {
            exact: true
        })
    ).toBeVisible();

    // Verify that previous results are cleared.
    await expect(
        page.getByText("2 charts found", {
            exact: true
        })
    ).toHaveCount(0);

    // Verify that Back is no longer displayed.
    await expect(
        page.getByRole("button", {
            name: "Back to main menu"
        })
    ).toHaveCount(0);

    await checkAccessibility(page);
});