import { createRuntimeRpcClient } from "@core/rpc";
import type { backgroundRoutes } from "@pages/background/routes";
import {
  type DetachedMemo,
  PageSnapshotRepository,
  selectSearchableClosedTabs,
} from "@pages/tab-archive";

import { faviconURL } from "../../Entry";
import type { ClosedTabSnapshot } from "./types";
import { splitUrl } from "./url-parts";

const callBackgroundRpc = createRuntimeRpcClient<typeof backgroundRoutes>();

/** メモが取れなくても閉じたタブの検索は続けたいので、空に落とす。 */
async function loadDetachedMemos(): Promise<DetachedMemo[]> {
  const response = await callBackgroundRpc({ name: "memo.listDetached" }).catch(
    () => undefined
  );
  if (!response?.ok || !("data" in response)) return [];
  return response.data.memos;
}

/** 保存しておいた閉じたタブのうち、検索に出すものを集める。 */
export async function collectClosedTabs(): Promise<ClosedTabSnapshot[]> {
  const [snapshots, openTabs, detachedMemos] = await Promise.all([
    new PageSnapshotRepository().listClosed(),
    chrome.tabs.query({}),
    loadDetachedMemos(),
  ]);
  const openUrls = new Set(
    openTabs.flatMap((tab) => (tab.url ? [tab.url] : []))
  );

  return selectSearchableClosedTabs(
    snapshots,
    openUrls,
    detachedMemos,
    Date.now()
  ).map((tab) => ({
    title: tab.title || "Untitled",
    url: tab.url,
    ...splitUrl(tab.url),
    text: tab.text,
    favicon: faviconURL(tab.url),
    memo: tab.memo?.text,
    memoColor: tab.memo?.color,
    closedAt: tab.closedAt,
  }));
}
