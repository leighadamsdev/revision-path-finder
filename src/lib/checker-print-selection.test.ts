import { expect, it } from "vitest";
import { checkerPrintSelection } from "./checker-print-selection";

it("prints only the selected checker from a library with several checkers", () => {
  const library = [{ id: "old" }, { id: "just-saved" }, { id: "other" }];
  expect(checkerPrintSelection(library[1])).toEqual([{ id: "just-saved" }]);
});

it("prints nothing until a checker is selected", () => {
  expect(checkerPrintSelection(undefined)).toEqual([]);
});