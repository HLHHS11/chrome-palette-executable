import type { HighlightSpec } from "@core/search";

/**
 * 1 件の検索結果のうち、キャッシュに乗せる最小データ。
 * Command の `handler` はシリアライズできないため、復元時に `tabId`/`windowId` から再構築する。
 */
export type CachedHit = {
  tabId: number;
  windowId: number;
  title: string;
  url: string;
  host: string;
  path: string;
  favicon?: string;
  memo?: string;
  memoColor?: string;
  lastAccessed?: number;
  score: number;
  highlights?: HighlightSpec;
};

/** 閉じたタブの検索結果。復元時は `url` から開き直しの操作を組み立て直す。 */
export type CachedClosedHit = Omit<
  CachedHit,
  "tabId" | "windowId" | "lastAccessed"
> & {
  closedAt: number;
};

export type CachedResults = {
  query: string;
  hits: CachedHit[];
  closedHits: CachedClosedHit[];
};

type CachedState = CachedResults & {
  computedAt: number;
};

const KEY = "tab-search:state";
const TTL_MS = 60_000;

export class ResultCacheStore {
  private isAvailable(): boolean {
    return (
      typeof chrome !== "undefined" &&
      !!chrome.storage &&
      !!chrome.storage.session
    );
  }

  async loadFresh(): Promise<CachedResults | null> {
    if (!this.isAvailable()) return null;
    try {
      const obj = await chrome.storage.session.get(KEY);
      const v = obj[KEY] as CachedState | undefined;
      if (!v) return null;
      if (Date.now() - v.computedAt > TTL_MS) return null;
      // 閉じたタブの検索を入れる前に保存されたキャッシュには closedHits が無い。
      return { query: v.query, hits: v.hits, closedHits: v.closedHits ?? [] };
    } catch {
      return null;
    }
  }

  save(results: CachedResults): void {
    if (!this.isAvailable()) return;
    const value: CachedState = { ...results, computedAt: Date.now() };
    void chrome.storage.session.set({ [KEY]: value });
  }

  clear(): void {
    if (!this.isAvailable()) return;
    void chrome.storage.session.remove(KEY);
  }
}
