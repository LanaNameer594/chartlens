/// <reference types="chrome" />

import { useState } from "react";

type ChartCandidate = {
  labels: string[];
  markCount: number;
};

export default function App() {
  const [charts, setCharts] = useState<ChartCandidate[]>([]);
  const [status, setStatus] = useState("Ready to scan");

  async function scanPage() {
    setStatus("Scanning...");
    setCharts([]);

    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true
      });

      if (!tab?.id) {
        throw new Error("No active tab found.");
      }

      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },

        func: () => {
          return Array.from(document.querySelectorAll("svg"))
            .map(svg => {
              const labels = Array.from(
                svg.querySelectorAll("text")
              )
                .map(node => node.textContent?.trim() || "")
                .filter(Boolean);

              const markCount = svg.querySelectorAll(
                "rect, line, circle, path, polygon"
              ).length;

              return { labels, markCount };
            })
            .filter(chart =>
              chart.labels.length >= 2 &&
              chart.markCount >= 2
            );
        }
      });

      const detected = results[0]?.result ?? [];

      setCharts(detected);
      setStatus(`${detected.length} potential charts detected`);

    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Scan failed."
      );
    }
  }

  return (
    <main>
      <h1>ChartLens</h1>
      <p>Understand what the data is really showing.</p>

      <button onClick={scanPage}>
        Scan this page
      </button>

      <p>{status}</p>

      {charts.map((chart, index) => (
        <section key={index}>
          <h3>Chart {index + 1}</h3>
          <p>Labels: {chart.labels.join(", ")}</p>
          <p>Graphical elements: {chart.markCount}</p>
        </section>
      ))}
    </main>
  );
}