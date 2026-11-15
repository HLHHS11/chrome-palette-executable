import type { ClosedTab, DetachedMemo, PageSnapshot } from "./types";

const HOUR_MS = 60 * 60 * 1000;

const TAB_ARCHIVE_POLICY = {
  /** 閉じてからこの時間を過ぎたものは検索に出さず、保存からも消す。 */
  closedRetentionMs: 24 * HOUR_MS,
  /** 閉じたタブを新しい順にこの件数まで残す。たくさん閉じた日に保存量が膨らまないようにする。 */
  closedLimit: 200,
  /**
   * メモの切り離しとタブの閉鎖は同じタブ削除イベントで別々に記録されるので、
   * 時刻はわずかにずれる。この幅に収まれば同じタブを閉じたときのメモとみなす。
   */
  memoMatchToleranceMs: 30 * 1000,
};

type ClosedSnapshot = PageSnapshot & { closedAt: number };

function isClosed(snapshot: PageSnapshot): snapshot is ClosedSnapshot {
  return snapshot.closedAt !== undefined;
}

/** 保存から消すべき閉じたタブ。保持期間を過ぎたものと、件数の上限からあふれたもの。 */
export function selectExpiredSnapshotIds(
  snapshots: readonly PageSnapshot[],
  now: number
): string[] {
  const newestFirst = snapshots
    .filter(isClosed)
    .sort((a, b) => b.closedAt - a.closedAt);
  return newestFirst
    .filter(
      (snapshot, i) =>
        now - snapshot.closedAt > TAB_ARCHIVE_POLICY.closedRetentionMs ||
        i >= TAB_ARCHIVE_POLICY.closedLimit
    )
    .map((snapshot) => snapshot.id);
}

/**
 * 閉じたタブのうち、検索に出すもの。
 *
 * 今開いているタブと同じ URL のものは、開いている方を見れば足りるので出さない。
 * 同じ URL を何度も閉じていれば、最後に閉じたものだけを出す。
 */
export function selectSearchableClosedTabs(
  snapshots: readonly PageSnapshot[],
  openUrls: ReadonlySet<string>,
  detachedMemos: readonly DetachedMemo[],
  now: number
): ClosedTab[] {
  const latestByUrl = new Map<string, ClosedSnapshot>();
  for (const snapshot of snapshots.filter(isClosed)) {
    if (now - snapshot.closedAt > TAB_ARCHIVE_POLICY.closedRetentionMs)
      continue;
    if (openUrls.has(snapshot.url)) continue;
    const current = latestByUrl.get(snapshot.url);
    if (!current || current.closedAt < snapshot.closedAt) {
      latestByUrl.set(snapshot.url, snapshot);
    }
  }

  return [...latestByUrl.values()]
    .sort((a, b) => b.closedAt - a.closedAt)
    .map(({ url, title, text, closedAt }) => {
      const memo = detachedMemos
        .filter(
          (candidate) =>
            candidate.url === url &&
            Math.abs(candidate.detachedAt - closedAt) <=
              TAB_ARCHIVE_POLICY.memoMatchToleranceMs
        )
        .sort(
          (a, b) =>
            Math.abs(a.detachedAt - closedAt) -
            Math.abs(b.detachedAt - closedAt)
        )[0];
      return {
        url,
        title,
        text,
        closedAt,
        memo: memo ? { text: memo.text, color: memo.color } : undefined,
      };
    });
}
