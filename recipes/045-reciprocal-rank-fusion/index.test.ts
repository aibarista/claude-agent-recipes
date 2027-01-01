import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { answerWithFusion, fuseRankings } from "./index.js";

const hours = { id: "hours", text: "The desk closes at 6 pm." };
const pickup = { id: "pickup", text: "Collect holds at the front desk." };
const parking = { id: "parking", text: "Parking is free on Sundays." };
const lists = [
  [hours, pickup],
  [parking, { ...pickup }],
];

describe("045 reciprocal rank fusion", () => {
  it("adds scores by id and breaks ties by first appearance", () => {
    expect(fuseRankings(lists)).toEqual([
      { ...pickup, score: 2 / 62 },
      { ...hours, score: 1 / 61 },
      { ...parking, score: 1 / 61 },
    ]);
  });

  it("keeps the nonempty ranking when either side is empty", () => {
    const ranked = [hours, pickup];
    const expected = [
      { ...hours, score: 1 / 11 },
      { ...pickup, score: 1 / 12 },
    ];
    expect(fuseRankings([[], ranked], 10)).toEqual(expected);
    expect(fuseRankings([ranked, []], 10)).toEqual(expected);
    expect(fuseRankings([[], []])).toEqual([]);
  });

  it("sends only the top two chunks in fused order and returns the answer text", async () => {
    const client = fakeClient([loadFixture(new URL("./fixtures/answer.json", import.meta.url))]);
    const question = "Where can I collect my hold?";
    const answer = await answerWithFusion(client, question, lists, 2);

    expect(answer).toBe("Collect your hold at the front desk.");
    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]?.model).toBe(MODEL);
    expect(client.requests[0]?.messages).toEqual([
      { role: "user", content: `[pickup] ${pickup.text}\n[hours] ${hours.text}\n\n${question}` },
    ]);
  });
});
