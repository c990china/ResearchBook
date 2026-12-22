import assert from "node:assert/strict";
import test from "node:test";
import { createFolderUpdates } from "../src/components/sources/folderUpdates.ts";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

test("folder writes run in order and only the last response updates the cache", async () => {
  const first = deferred();
  const calls = [];
  const applied = [];
  const stored = new Map();
  const update = createFolderUpdates(async (sourceId, folderIds) => {
    calls.push([...folderIds]);
    if (calls.length === 1) await first.promise;
    stored.set(sourceId, folderIds);
    return folderIds;
  }, (folders) => applied.push(folders), assert.fail);

  const earlier = update("source", ["one"]);
  const later = update("source", ["one", "two"]);
  await Promise.resolve();
  assert.deepEqual(calls, [["one"]]);
  first.resolve();
  await Promise.all([earlier, later]);
  assert.deepEqual(calls, [["one"], ["one", "two"]]);
  assert.deepEqual(stored.get("source"), ["one", "two"]);
  assert.deepEqual(applied, [["one", "two"]]);
});

test("an earlier source response cannot overwrite a pending change for another source", async () => {
  const first = deferred();
  const applied = [];
  const calls = [];
  const update = createFolderUpdates(async (sourceId) => {
    calls.push(sourceId);
    if (sourceId === "first") return first.promise;
    return ["both changes"];
  }, (folders) => applied.push(folders), assert.fail);

  const earlier = update("first", ["one"]);
  const later = update("second", ["two"]);
  await Promise.resolve();
  assert.deepEqual(calls, ["first"]);
  first.resolve(["first change"]);
  await Promise.all([earlier, later]);
  assert.deepEqual(applied, [["both changes"]]);
});

test("a failed earlier request leaves newer changes queued and does not roll them back", async () => {
  const first = deferred();
  const errors = [];
  const applied = [];
  let count = 0;
  const update = createFolderUpdates(async () => {
    if (++count === 1) return first.promise;
    return ["latest"];
  }, (folders) => applied.push(folders), (error) => errors.push(error));

  const earlier = update("source", ["one"]);
  const later = update("source", ["one", "two"]);
  first.reject(new Error("earlier failed"));
  await Promise.all([earlier, later]);
  assert.deepEqual(errors, []);
  assert.deepEqual(applied, [["latest"]]);
});

test("the latest failure reports an error and the next update can succeed", async () => {
  const failure = new Error("cannot save");
  const errors = [];
  const applied = [];
  let count = 0;
  const update = createFolderUpdates(async () => {
    if (++count === 1) throw failure;
    return ["saved"];
  }, (folders) => applied.push(folders), (error) => errors.push(error));

  await update("source", ["one"]);
  assert.deepEqual(errors, [failure]);
  await update("source", ["two"]);
  assert.deepEqual(applied, [["saved"]]);
});
