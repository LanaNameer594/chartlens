/// <reference types="chrome" />

import { useState } from "react";
import {
  extractSvgBarCharts,
  type ExtractedChart
} from "./chartExtractor";
import ChartAudit from "./ChartAudit";

export default function App() {
  const [charts, setCharts] =
    useState<ExtractedChart[]>([]);

  const [status, setStatus] =
    useState("Ready to scan");

  const [scanning, setScanning] =
    useState(false);

  async function scanPage() {
    setScanning(true);
    setStatus("Analyzing charts...");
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
        func: extractSvgBarCharts
      });

      const detected = results[0]?.result ?? [];

      setCharts(detected);

      setStatus(
        detected.length === 0
          ? "No supported charts found."
          : `${detected.length} charts successfully extracted.`
      );

    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Scan failed."
      );
    } finally {
      setScanning(false);
    }
  }

  return (
    <main>
      <h1>ChartLens</h1>
      <p>Understand what the data is really showing.</p>

      <button onClick={scanPage} disabled={scanning}>
        {scanning ? "Analyzing..." : "Scan this page"}
      </button>

      <p role="status">{status}</p>

      {charts.map((chart, index) => (
        <section key={index}>
          <h3>{chart.title}</h3>

          <p>
            Chart type: {chart.type}
          </p>

          <p>
            Axis range: {chart.axisMin} – {chart.axisMax}
          </p>

          <table>
            <thead>
              <tr>
                <th>Category</th>
                <th>Recovered value</th>
              </tr>
            </thead>

            <tbody>
              {chart.data.map((point, i) => (
                <tr key={i}>
                  <td>{point.label}</td>
                  <td>{point.value}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p>Values estimated from chart geometry.</p>
          <ChartAudit chart={chart} />
        </section>
      ))}
    </main>
  );
}