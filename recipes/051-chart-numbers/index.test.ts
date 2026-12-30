import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { checkChart, parseChart, PROMPT, readChart } from "./index.js";

const chart = readFileSync(new URL("./fixtures/chart.png", import.meta.url));
const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const goodChart = {
  title: "Library visits by quarter",
  xAxis: "Quarter",
  yAxis: "Visits (thousands)",
  barCount: 4,
  bars: [
    { label: "Q1", value: 8 },
    { label: "Q2", value: 15 },
    { label: "Q3", value: 11 },
    { label: "Q4", value: 4 },
  ],
};

describe("051 chart numbers", () => {
  it("sends the chart as a base64 PNG block, followed by the instruction", async () => {
    const client = fakeClient([fixture("good")]);
    await readChart(client, chart);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: { type: "base64", media_type: "image/png", data: chart.toString("base64") },
              },
              { type: "text", text: PROMPT },
            ],
          },
        ],
      },
    ]);
  });

  it("returns the series when every check passes", async () => {
    const result = await readChart(fakeClient([fixture("good")]), chart);

    expect(result).toEqual({ ok: true, chart: goodChart });
  });

  it("reports a value that is not a number, even inside a code fence", async () => {
    const result = await readChart(fakeClient([fixture("value-as-text")]), chart);

    expect(result).toEqual({
      ok: false,
      problems: ['bars[1].value: expected a number, got "about 15"'],
    });
  });

  it("reports a label used by two bars", async () => {
    const result = await readChart(fakeClient([fixture("duplicate-labels")]), chart);

    expect(result).toEqual({
      ok: false,
      problems: ['bars[3].label: "Q3" is used by an earlier bar'],
    });
  });

  it("reports when the bars listed do not match the count Claude gave", () => {
    const result = checkChart({ ...goodChart, barCount: 5 });

    expect(result).toEqual({
      ok: false,
      problems: ["barCount: Claude counted 5 bars but listed 4"],
    });
  });

  it("collects every problem instead of stopping at the first", () => {
    const result = checkChart({
      title: "T",
      yAxis: "Y",
      barCount: 2,
      bars: [{ label: "A", value: null }, { value: 3 }],
    });

    expect(result).toEqual({
      ok: false,
      problems: [
        "xAxis: expected text, got nothing",
        "bars[0].value: expected a number, got null",
        "bars[1].label: expected text, got nothing",
      ],
    });
    expect(checkChart({ ...goodChart, bars: [] })).toEqual({
      ok: false,
      problems: ["bars: expected a non-empty array, got []"],
    });
    expect(parseChart("I cannot read this chart.")).toEqual({
      ok: false,
      problems: ["answer: not JSON: I cannot read this chart."],
    });
  });

  it("rejects a file that is not a JPEG or PNG before any request", async () => {
    const client = fakeClient([fixture("good")]);

    await expect(readChart(client, Buffer.from("not an image"))).rejects.toThrow(
      "Unsupported image",
    );
    expect(client.requests).toEqual([]);
  });

  it("says the answer was cut off when stop_reason is max_tokens", async () => {
    const cut = { ...fixture("good"), stop_reason: "max_tokens" as const };

    await expect(readChart(fakeClient([cut]), chart)).rejects.toThrow("cut off");
  });
});
