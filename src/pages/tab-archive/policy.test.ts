import assert from "node:assert/strict";
import { describe, it } from "vitest";

import { selectExpiredSnapshotIds, selectSearchableClosedTabs } from "./policy";
import type { DetachedMemo, PageSnapshot } from "./types";

const HOUR_MS = 60 * 60 * 1000;
const NOW = 1_000 * HOUR_MS;

function snapshot(overrides: Partial<PageSnapshot>): PageSnapshot {
  return {
    id: "id",
    url: "https://example.com/",
    title: "Example",
    text: "",
    capturedAt: NOW - HOUR_MS,
    ...overrides,
  };
}

function memo(overrides: Partial<DetachedMemo>): DetachedMemo {
  return {
    url: "https://example.com/",
    text: "memo",
    color: "yellow",
    detachedAt: NOW - HOUR_MS,
    ...overrides,
  };
}

describe("selectExpiredSnapshotIds", () => {
  it("閉じてから 24 時間を過ぎたものだけを消す", () => {
    const ids = selectExpiredSnapshotIds(
      [
        snapshot({ id: "fresh", closedAt: NOW - 23 * HOUR_MS }),
        snapshot({ id: "stale", closedAt: NOW - 25 * HOUR_MS }),
      ],
      NOW
    );
    assert.deepEqual(ids, ["stale"]);
  });

  it("開いているタブのものは古くても消さない", () => {
    const ids = selectExpiredSnapshotIds(
      [snapshot({ id: "open", openTabId: 1, capturedAt: NOW - 48 * HOUR_MS })],
      NOW
    );
    assert.deepEqual(ids, []);
  });

  it("200 件を超えた分は、古く閉じたものから消す", () => {
    const snapshots = Array.from({ length: 201 }, (_, i) =>
      snapshot({ id: `closed-${i}`, closedAt: NOW - i * 1000 })
    );
    assert.deepEqual(selectExpiredSnapshotIds(snapshots, NOW), ["closed-200"]);
  });
});

describe("selectSearchableClosedTabs", () => {
  it("今開いているタブと同じ URL のものは出さない", () => {
    const tabs = selectSearchableClosedTabs(
      [
        snapshot({ url: "https://a.example/", closedAt: NOW - HOUR_MS }),
        snapshot({ url: "https://b.example/", closedAt: NOW - HOUR_MS }),
      ],
      new Set(["https://a.example/"]),
      [],
      NOW
    );
    assert.deepEqual(
      tabs.map((tab) => tab.url),
      ["https://b.example/"]
    );
  });

  it("同じ URL を何度も閉じていれば、最後に閉じたものだけを出す", () => {
    const tabs = selectSearchableClosedTabs(
      [
        snapshot({ title: "old", closedAt: NOW - 2 * HOUR_MS }),
        snapshot({ title: "new", closedAt: NOW - HOUR_MS }),
      ],
      new Set(),
      [],
      NOW
    );
    assert.deepEqual(
      tabs.map((tab) => tab.title),
      ["new"]
    );
  });

  it("開いているもの・閉じてから 24 時間を過ぎたものは出さない", () => {
    const tabs = selectSearchableClosedTabs(
      [
        snapshot({ url: "https://open.example/", openTabId: 1 }),
        snapshot({
          url: "https://stale.example/",
          closedAt: NOW - 25 * HOUR_MS,
        }),
      ],
      new Set(),
      [],
      NOW
    );
    assert.deepEqual(tabs, []);
  });

  it("URL が同じで、閉じた時刻とほぼ同時に外れたメモを添える", () => {
    const closedAt = NOW - HOUR_MS;
    const [tab] = selectSearchableClosedTabs(
      [snapshot({ closedAt })],
      new Set(),
      [
        memo({ text: "far", detachedAt: closedAt - 10 * 60 * 1000 }),
        memo({ text: "near", color: "blue", detachedAt: closedAt + 200 }),
        memo({
          text: "other page",
          url: "https://other.example/",
          detachedAt: closedAt,
        }),
      ],
      NOW
    );
    assert.deepEqual(tab.memo, { text: "near", color: "blue" });
  });

  it("閉じた時刻から離れて外れたメモは、別の機会に閉じたものとみなして添えない", () => {
    const closedAt = NOW - HOUR_MS;
    const [tab] = selectSearchableClosedTabs(
      [snapshot({ closedAt })],
      new Set(),
      [memo({ detachedAt: closedAt - 10 * 60 * 1000 })],
      NOW
    );
    assert.equal(tab.memo, undefined);
  });
});
