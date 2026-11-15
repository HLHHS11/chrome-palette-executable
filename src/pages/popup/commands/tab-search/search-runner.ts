import {
  type DuplicateHighlightColor,
  type PaletteRow,
  assignDuplicateHighlightColors,
} from "@core/command";
import type { HighlightSpec } from "@core/search";

import { faviconURL } from "../../Entry";
import {
  type CachedClosedHit,
  type CachedHit,
  type CachedResults,
  ResultCacheStore,
} from "./result-cache";
import { tabContentSearcher } from "./tab-content-searcher";
import type { ClosedTabSnapshot, TabSnapshot } from "./types";

/** 閉じたタブは数百件ありうるので、開いているタブの結果を埋もれさせないよう上位だけを出す。 */
const CLOSED_HIT_LIMIT = 10;

function makeTabRow(
  snap: Pick<
    TabSnapshot,
    | "tabId"
    | "windowId"
    | "title"
    | "host"
    | "path"
    | "favicon"
    | "memo"
    | "memoColor"
    | "lastAccessed"
  >,
  highlights: HighlightSpec | undefined,
  duplicateHighlightColor: DuplicateHighlightColor | undefined
): PaletteRow {
  // `url` をセットしない理由:
  // - Command.url があると runCommand が `chrome.tabs.create({url})` で新規タブを開いてしまう
  //   (意図は既存タブにフォーカスするだけ)
  // - 表示上も subtitle と URL 行で同じ URL が二重に出てしまう
  return {
    title: snap.title,
    subtitle: snap.host + snap.path,
    icon: snap.favicon,
    memo: snap.memo,
    memoColor: snap.memoColor,
    // lastAccessed を相対時刻 (「◯分前」) 表示に流用する。Entry が lastVisitTime を twas で描画する。
    lastVisitTime: snap.lastAccessed,
    highlights,
    duplicateHighlightColor,
    handler: () => {
      chrome.tabs.update(snap.tabId, { active: true });
      chrome.windows.update(snap.windowId, { focused: true });
      window.close();
    },
  };
}

/**
 * 閉じたタブを開き直す。ブラウザの「最近閉じたタブ」に残っていれば、戻る履歴やスクロール位置ごと復元する。
 *
 * ウィンドウごと閉じたものは対象にしない。復元するとウィンドウ全体が開き直されてしまうからである。
 */
async function reopenClosedTab(url: string): Promise<void> {
  const recentlyClosed = await chrome.sessions.getRecentlyClosed();
  const sessionId = recentlyClosed.find((session) => session.tab?.url === url)
    ?.tab?.sessionId;
  if (sessionId !== undefined) {
    const restored = await chrome.sessions
      .restore(sessionId)
      .then(() => true)
      .catch(() => false);
    if (restored) return;
  }
  await chrome.tabs.create({ url });
}

function makeClosedTabRow(
  snap: Pick<
    ClosedTabSnapshot,
    | "title"
    | "url"
    | "host"
    | "path"
    | "favicon"
    | "memo"
    | "memoColor"
    | "closedAt"
  >,
  highlights: HighlightSpec | undefined
): PaletteRow {
  // makeTabRow と同じ理由で `url` はセットしない。
  return {
    title: snap.title,
    subtitle: snap.host + snap.path,
    icon: snap.favicon,
    memo: snap.memo,
    memoColor: snap.memoColor,
    lastVisitTime: snap.closedAt,
    highlights,
    tone: "muted",
    handler: () => {
      void reopenClosedTab(snap.url)
        .catch((e) => {
          console.error(`エラーが発生しました。詳細: ${e}`);
        })
        .finally(() => window.close());
    },
  };
}

function rowsOf(results: Omit<CachedResults, "query">): PaletteRow[] {
  const colorByUrl = assignDuplicateHighlightColors(
    results.hits.map((h) => h.url)
  );
  return [
    ...results.hits.map((h) =>
      makeTabRow(h, h.highlights, colorByUrl.get(h.url))
    ),
    ...results.closedHits.map((h) => makeClosedTabRow(h, h.highlights)),
  ];
}

type Deps = {
  ofSource: () => readonly TabSnapshot[];
  /** 読み込み中は undefined。 */
  ofClosedSource: () => readonly ClosedTabSnapshot[] | undefined;
  cacheStore: ResultCacheStore;
};

/**
 * クエリと snapshots から検索結果 Command[] を返すランナー。
 * 開いているタブの結果の後ろに、閉じたタブの結果をまとめて並べる。
 * 同一クエリの再計算を避ける in-memory メモは instance 内に閉じる。
 * snapshots 取得元は外部から関数で注入するため、Solid / その他フレームワークに依存しない。
 */
export class TabSearchRunner {
  private cached: CachedResults | null = null;
  private readonly snapshots: () => readonly TabSnapshot[];
  private readonly closedSnapshots: () =>
    | readonly ClosedTabSnapshot[]
    | undefined;
  private readonly cache: ResultCacheStore;

  constructor({ ofSource, ofClosedSource, cacheStore }: Deps) {
    this.snapshots = ofSource;
    this.closedSnapshots = ofClosedSource;
    this.cache = cacheStore;
  }

  primeFromCache(results: CachedResults): void {
    this.cached = results;
  }

  run(query: string): PaletteRow[] {
    const trimmed = query.trim();
    if (trimmed.length === 0) return [];

    if (this.cached?.query === trimmed) return rowsOf(this.cached);

    const snaps = this.snapshots();
    // 開いているタブの読み込みを待つ間に、閉じたタブの読み込みも始めさせる。
    const closedSnaps = this.closedSnapshots();
    if (snaps.length === 0) {
      const loadingRow: PaletteRow = {
        title: "Searching across tabs…",
        subtitle: "タブ本文を収集中",
        icon: faviconURL("about:blank"),
        handler: () => {
          // DO NOTHING
        },
      };
      return [loadingRow];
    }

    const hits: CachedHit[] = tabContentSearcher
      .run(trimmed, snaps)
      .map(({ item, score, highlights }) => ({
        tabId: item.tabId,
        windowId: item.windowId,
        title: item.title,
        url: item.url,
        host: item.host,
        path: item.path,
        favicon: item.favicon,
        memo: item.memo,
        memoColor: item.memoColor,
        lastAccessed: item.lastAccessed,
        score,
        highlights,
      }));

    const closedHits: CachedClosedHit[] = tabContentSearcher
      .run(trimmed, closedSnaps ?? [])
      .slice(0, CLOSED_HIT_LIMIT)
      .map(({ item, score, highlights }) => ({
        title: item.title,
        url: item.url,
        host: item.host,
        path: item.path,
        favicon: item.favicon,
        memo: item.memo,
        memoColor: item.memoColor,
        closedAt: item.closedAt,
        score,
        highlights,
      }));

    const results: CachedResults = { query: trimmed, hits, closedHits };
    // 閉じたタブがまだ読み込み中なら、揃ってから計算し直せるようにメモしない。
    if (closedSnaps !== undefined) {
      this.cached = results;
      this.cache.save(results);
    }
    return rowsOf(results);
  }
}
