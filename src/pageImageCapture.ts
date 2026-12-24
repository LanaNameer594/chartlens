interface ImageBounds {
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ViewportSnapshot {
  url: string;
  width: number;
  height: number;
  scrollX: number;
  scrollY: number;
  zoom: number;
  images: ImageBounds[];
}

export interface CapturedPageImage {
  id: number;
  label: string;
  width: number;
  height: number;
  dataUrl: string;
}

export interface PageImageCapture {
  images: CapturedPageImage[];
  total: number;
}

// Executed inside the active webpage.
function findVisibleImageBounds(): ViewportSnapshot {
  const images: ImageBounds[] = [];

  for (const image of Array.from(document.images)) {
    if (!image.complete || image.naturalWidth === 0) continue;

    const rect = image.getBoundingClientRect();
    const style = window.getComputedStyle(image);

    if (
      rect.width < 180 ||
      rect.height < 120 ||
      rect.left < 0 ||
      rect.top < 0 ||
      rect.right > document.documentElement.clientWidth ||
      rect.bottom > document.documentElement.clientHeight ||
      style.visibility === "hidden" ||
      style.opacity === "0"
    ) {
      continue;
    }

    // Skip images obscured at their center.
    const visibleElement = document.elementFromPoint(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2
    );

    if (visibleElement !== image) continue;

    images.push({
      label: image.alt.trim().slice(0, 100),
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
    });
  }

  images.sort((a, b) => a.y - b.y || a.x - b.x);

  return {
    url: window.location.href,
    width: window.innerWidth,
    height: window.innerHeight,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
    zoom: window.visualViewport?.scale ?? 1,
    images,
  };
}

// Convert CSS coordinates to screenshot pixel coordinates.
export function getPixelCrop(
  bounds: Pick<ImageBounds, "x" | "y" | "width" | "height">,
  viewportWidth: number,
  viewportHeight: number,
  screenshotWidth: number,
  screenshotHeight: number
) {
  const scaleX = screenshotWidth / viewportWidth;
  const scaleY = screenshotHeight / viewportHeight;

  const left = Math.max(0, Math.floor(bounds.x * scaleX));
  const top = Math.max(0, Math.floor(bounds.y * scaleY));

  const right = Math.min(
    screenshotWidth,
    Math.ceil((bounds.x + bounds.width) * scaleX)
  );

  const bottom = Math.min(
    screenshotHeight,
    Math.ceil((bounds.y + bounds.height) * scaleY)
  );

  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

export async function capturePageImages(): Promise<PageImageCapture> {
  if (
    typeof chrome === "undefined" ||
    !chrome.scripting ||
    !chrome.tabs?.captureVisibleTab
  ) {
    throw new Error("Open ChartLens from the Chrome extension toolbar.");
  }

  const [tab] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });

  if (
    typeof tab?.id !== "number" ||
    !/^https?:\/\//i.test(tab.url ?? "")
  ) {
    throw new Error("Image inspection requires a regular webpage.");
  }

  const tabId = tab.id;

  const readSnapshot = async (): Promise<ViewportSnapshot> => {
    const [response] = await chrome.scripting.executeScript({
      target: { tabId },
      func: findVisibleImageBounds,
    });

    const result = response?.result as ViewportSnapshot | undefined;

    if (!result) {
      throw new Error("Unable to inspect the current webpage.");
    }

    return result;
  };

  const before = await readSnapshot();

  if (before.images.length === 0) {
    return { images: [], total: 0 };
  }

  if (Math.abs(before.zoom - 1) > 0.01) {
    throw new Error("Reset pinch zoom before inspecting images.");
  }

  // Confirm that the original tab is still active.
  const [activeBefore] = await chrome.tabs.query({
    active: true,
    windowId: tab.windowId,
  });

  if (activeBefore?.id !== tabId) {
    throw new Error("The active tab changed. Please try again.");
  }

  const screenshotUrl = await chrome.tabs.captureVisibleTab(
    tab.windowId,
    { format: "png" }
  );

  const [activeAfter] = await chrome.tabs.query({
    active: true,
    windowId: tab.windowId,
  });

  if (activeAfter?.id !== tabId) {
    throw new Error("The active tab changed. Please try again.");
  }

  const after = await readSnapshot();

  if (JSON.stringify(before) !== JSON.stringify(after)) {
    throw new Error("The webpage changed during capture. Please try again.");
  }

  const screenshot = new Image();
  screenshot.src = screenshotUrl;
  await screenshot.decode();

  const scaleX = screenshot.naturalWidth / before.width;
  const scaleY = screenshot.naturalHeight / before.height;

  if (Math.abs(scaleX - scaleY) / Math.max(scaleX, scaleY) > 0.03) {
    throw new Error("The captured viewport dimensions did not match.");
  }

  const images: CapturedPageImage[] = [];

  // Limit processing and popup clutter.
  for (const bounds of before.images.slice(0, 8)) {
    const crop = getPixelCrop(
      bounds,
      before.width,
      before.height,
      screenshot.naturalWidth,
      screenshot.naturalHeight
    );

    if (
      crop.width === 0 ||
      crop.height === 0 ||
      crop.width * crop.height > 12_000_000
    ) {
      continue;
    }

    const canvas = document.createElement("canvas");
    canvas.width = crop.width;
    canvas.height = crop.height;

    const context = canvas.getContext("2d");

    if (!context) continue;

    context.drawImage(
      screenshot,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      crop.width,
      crop.height
    );

    images.push({
      id: images.length + 1,
      label: bounds.label || `Image ${images.length + 1}`,
      width: crop.width,
      height: crop.height,
      dataUrl: canvas.toDataURL("image/png"),
    });
  }

  return {
    images,
    total: before.images.length,
  };
}