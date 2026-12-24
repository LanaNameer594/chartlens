import { describe, expect, it } from "vitest";
import { detectBarCandidates } from "./imageBarDetector";
import type { PixelImage } from "./imageBarDetector";

function createImage(
  width = 160,
  height = 120
): PixelImage {
  return {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4).fill(255),
  };
}

function paintRectangle(
  image: PixelImage,
  x: number,
  y: number,
  width: number,
  height: number,
  color: [number, number, number] = [35, 44, 51]
) {
  for (let row = y; row < y + height; row++) {
    for (let col = x; col < x + width; col++) {
      const index = (row * image.width + col) * 4;

      image.data.set([...color, 255], index);
    }
  }
}

describe("detectBarCandidates", () => {
  it("detects two differently colored bars", () => {
    const image = createImage();

    paintRectangle(image, 40, 50, 24, 40, [148, 163, 184]);
    paintRectangle(image, 90, 30, 24, 60, [15, 118, 110]);

    const bars = detectBarCandidates(image);

    expect(bars).toHaveLength(2);
    expect(bars.map((bar) => bar.width)).toEqual([24, 24]);
    expect(bars.map((bar) => bar.height)).toEqual([40, 60]);
    expect(bars.map((bar) => bar.bottomY)).toEqual([90, 90]);
  });

  it("suppresses thin horizontal and vertical axes", () => {
    const image = createImage();

    paintRectangle(image, 40, 50, 24, 40);
    paintRectangle(image, 90, 30, 24, 60);

    paintRectangle(image, 15, 90, 130, 1);
    paintRectangle(image, 15, 10, 1, 81);

    const bars = detectBarCandidates(image);

    expect(bars).toHaveLength(2);
    expect(bars.map((bar) => bar.width)).toEqual([24, 24]);
  });

  it("rejects an isolated rectangle", () => {
    const image = createImage();

    paintRectangle(image, 40, 30, 24, 60);

    expect(detectBarCandidates(image)).toEqual([]);
  });

  it("rejects rectangles with different baselines", () => {
    const image = createImage();

    paintRectangle(image, 40, 50, 24, 40);
    paintRectangle(image, 90, 20, 24, 40);

    expect(detectBarCandidates(image)).toEqual([]);
  });

  it("returns no bars for a blank image", () => {
    const image = createImage();

    expect(detectBarCandidates(image)).toEqual([]);
  });
    it("separates differently colored bars connected by a thick baseline", () => {
        const image = createImage();

        // Gridline behind the bars.
        paintRectangle(
            image,
            15,
            65,
            130,
            3,
            [180, 180, 180]
        );

        // Red bar.
        paintRectangle(
            image,
            40,
            50,
            24,
            40,
            [239, 68, 68]
        );

        // Blue bar.
        paintRectangle(
            image,
            90,
            30,
            24,
            60,
            [37, 99, 235]
        );

        // Thick baseline connecting both bars.
        paintRectangle(
            image,
            15,
            90,
            130,
            3,
            [35, 44, 51]
        );

        const bars = detectBarCandidates(image);

        expect(bars).toHaveLength(2);

        expect(
            bars.map((bar) => bar.width)
        ).toEqual([24, 24]);

        expect(
            bars.map((bar) => bar.height)
        ).toEqual([40, 60]);

        expect(
            bars.map((bar) => bar.bottomY)
        ).toEqual([90, 90]);
    });
});