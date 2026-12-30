import { expect, test } from "vitest";
import { bookColumns } from "./bookColumns";

function book(name: string) {
  return { id: "Base.Book" + name, quantity: 1, found: false, note: "" };
}

test("keeps a single series in one column in volume order", () => {
  const books = [5, 1, 4, 2, 3].map((level) => book("Cooking" + level));
  expect(bookColumns(books, true)).toEqual([
    [1, 2, 3, 4, 5].map((level) => book("Cooking" + level)),
  ]);
});

test("balances an odd number of books without breaking a series", () => {
  const cooking = [book("Cooking1"), book("Cooking3")];
  const tailoring = [book("Tailoring2"), book("Tailoring3")];
  const trapping = book("Trapping5");
  const books = [trapping, ...tailoring, ...cooking];
  expect(bookColumns(books, true)).toEqual([cooking, [...tailoring, trapping]]);
  expect(bookColumns(books, false)).toEqual([[...cooking, ...tailoring, trapping]]);
});
