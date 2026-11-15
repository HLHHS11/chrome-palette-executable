import { selectExpiredSnapshotIds } from "./policy";
import type { CapturedPage, PageSnapshot } from "./types";

const DB_NAME = "tab-archive";
const DB_VERSION = 1;
const STORE = "snapshots";
const BY_OPEN_TAB_ID = "byOpenTabId";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: "id" });
      // openTabId を持たない (閉じた) レコードは索引に載らないので、一意制約は開いているタブの間でだけ効く。
      store.createIndex(BY_OPEN_TAB_ID, "openTabId", { unique: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function resultOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function completionOf(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function closedFrom(snapshot: PageSnapshot, closedAt: number): PageSnapshot {
  const { openTabId: _closed, ...rest } = snapshot;
  return { ...rest, closedAt };
}

/**
 * ページスナップショットの保存先 (IndexedDB)。
 *
 * background が書き込み、popup が閉じたタブを読み出す。どちらも拡張機能の同じオリジンなので
 * 同じデータベースを開ける。
 */
export class PageSnapshotRepository {
  private database: Promise<IDBDatabase> | undefined;

  private async transaction(mode: IDBTransactionMode): Promise<IDBTransaction> {
    this.database ??= openDatabase();
    return (await this.database).transaction(STORE, mode);
  }

  /** 開いているタブの内容を保存する。そのタブのスナップショットがあれば上書きする。 */
  async saveOpen(
    tabId: number,
    page: CapturedPage,
    now: number
  ): Promise<void> {
    const tx = await this.transaction("readwrite");
    const store = tx.objectStore(STORE);
    const current: PageSnapshot | undefined = await resultOf(
      store.index(BY_OPEN_TAB_ID).get(tabId)
    );
    store.put({
      id: current?.id ?? crypto.randomUUID(),
      openTabId: tabId,
      ...page,
      capturedAt: now,
    } satisfies PageSnapshot);
    await completionOf(tx);
  }

  /** タブが閉じられたら、そのスナップショットを閉じたタブとして残す。 */
  async markClosed(tabId: number, now: number): Promise<void> {
    const tx = await this.transaction("readwrite");
    const store = tx.objectStore(STORE);
    const current: PageSnapshot | undefined = await resultOf(
      store.index(BY_OPEN_TAB_ID).get(tabId)
    );
    if (current) store.put(closedFrom(current, now));
    await completionOf(tx);
  }

  /**
   * `time` より前に保存され、まだ開いている扱いのものを閉じたタブにする。閉じた時刻には最終保存時刻を使う。
   *
   * ブラウザを終了するときはタブ削除のイベントが届かないので、前回のセッションで開いていたタブは
   * 開いている扱いのまま残る。再起動後の起点の時刻を渡して、それらをまとめて閉じる。
   */
  async closeOpenCapturedBefore(time: number): Promise<void> {
    const tx = await this.transaction("readwrite");
    const store = tx.objectStore(STORE);
    const all: PageSnapshot[] = await resultOf(store.getAll());
    for (const snapshot of all) {
      if (snapshot.openTabId === undefined || snapshot.capturedAt >= time) {
        continue;
      }
      store.put(closedFrom(snapshot, snapshot.capturedAt));
    }
    await completionOf(tx);
  }

  async listClosed(): Promise<PageSnapshot[]> {
    const tx = await this.transaction("readonly");
    const all: PageSnapshot[] = await resultOf(tx.objectStore(STORE).getAll());
    return all.filter((snapshot) => snapshot.closedAt !== undefined);
  }

  /** 保持期間や件数の上限を超えた閉じたタブを消す。 */
  async deleteExpired(now: number): Promise<void> {
    const tx = await this.transaction("readwrite");
    const store = tx.objectStore(STORE);
    const all: PageSnapshot[] = await resultOf(store.getAll());
    for (const id of selectExpiredSnapshotIds(all, now)) store.delete(id);
    await completionOf(tx);
  }
}
