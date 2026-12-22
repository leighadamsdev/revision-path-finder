import { describe, expect, it } from "vitest";

import { boardsFor, topicList } from "./board-topics";
import { GCSE_SUBJECTS } from "./gcse-subjects";

describe("board topic lists", () => {
  it("has a list for every subject and board offered", () => {
    for (const { name } of GCSE_SUBJECTS) {
      expect(boardsFor(name), name).not.toHaveLength(0);
      for (const board of boardsFor(name)) {
        expect(topicList(name, board)?.units.length, `${name} ${board}`).toBeGreaterThan(0);
      }
    }
  });
});
