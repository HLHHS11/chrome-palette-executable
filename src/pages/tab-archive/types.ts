import type { MemoColor } from "@pages/memo";

/**
 * タブの本文を、閉じた後も検索できるように保存したもの。1 つのタブにつき最新の 1 件だけを持つ。
 *
 * tabId は再起動で振り直されるので、同一性は `id` が担う。タブとの結びつきは
 * 開いている間だけ `openTabId` として持ち、閉じたら外して `closedAt` を刻む。
 */
export type PageSnapshot = {
  id: string;
  openTabId?: number;
  url: string;
  title: string;
  text: string;
  /** 最後に保存した時刻 (ms epoch)。 */
  capturedAt: number;
  /** 閉じた時刻 (ms epoch)。開いている間は undefined。 */
  closedAt?: number;
};

/** content script から届く、保存したいページの中身。 */
export type CapturedPage = Pick<PageSnapshot, "url" | "title" | "text">;

/** タブから外れたメモ。閉じたタブに貼られていたメモを見つけるための手がかり。 */
export type DetachedMemo = {
  url: string;
  text: string;
  color: MemoColor;
  detachedAt: number;
};

/** 検索の対象にする閉じたタブ。閉じた時点で貼られていたメモがあれば添える。 */
export type ClosedTab = Pick<PageSnapshot, "url" | "title" | "text"> & {
  closedAt: number;
  memo?: { text: string; color: MemoColor };
};
