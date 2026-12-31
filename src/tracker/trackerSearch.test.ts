import { expect, test } from "vitest";
import { trackerDestination, trackerSearch } from "./trackerSearch";

test("bare and invalid tracker links open Wanted", () => {
  expect(trackerSearch({})).toEqual({});
  expect(trackerSearch({ collection: "other", view: "alphabetical" })).toEqual({});
  expect(trackerSearch({ collection: ["books", "tapes"] })).toEqual({});
});

test("only magazines and tapes support alphabetical links", () => {
  for (const collection of ["magazines", "tapes"]) {
    const search = { collection, view: "alphabetical" };
    expect(trackerSearch(search)).toEqual(search);
    expect(trackerSearch({ collection, view: "other" })).toEqual({ collection });
  }
  expect(trackerSearch({ collection: "books", view: "alphabetical" })).toEqual({
    collection: "books",
  });
});

test("Wanted and books preserve inactive choices only in browser history", () => {
  const tapes = { collection: "tapes", view: "alphabetical" } as const;
  const wanted = trackerDestination(undefined, tapes.view, tapes.collection);
  expect(wanted.search).toEqual({});
  expect(wanted.state.trackerReturn).toEqual(tapes);

  const books = trackerDestination("books", tapes.view);
  expect(books.search).toEqual({ collection: "books" });
  expect(trackerDestination("magazines", books.state.trackerReturn?.view).search).toEqual({
    collection: "magazines",
    view: "alphabetical",
  });
});
