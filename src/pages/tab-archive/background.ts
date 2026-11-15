import type {
  RpcHandlerContext,
  RpcResponse,
  RpcVoidResponseBody,
} from "@core/rpc";

import { PageSnapshotRepository } from "./repository";
import type { CapturedPage } from "./types";

const repository = new PageSnapshotRepository();

function reportFailure(phase: string, error: unknown): void {
  console.error(`Tab archive ${phase} failed. Details:`, error);
}

export function bindTabArchive(): void {
  chrome.runtime.onStartup.addListener(() => {
    // service worker はブラウザの起動とともに立ち上がるので、それより前の保存は前回のセッションのもの。
    // 復元されたタブはこの後に新しい tabId で保存し直される。
    const sessionStartedAt = performance.timeOrigin;
    void repository
      .closeOpenCapturedBefore(sessionStartedAt)
      .then(() => repository.deleteExpired(Date.now()))
      .catch((error) => reportFailure("session close", error));
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    const now = Date.now();
    void repository
      .markClosed(tabId, now)
      .then(() => repository.deleteExpired(now))
      .catch((error) => reportFailure("close", error));
  });
}

/**
 * 送り主のタブの本文を保存する。シークレットウィンドウのタブは、本文をディスクに残さないため保存しない。
 */
export async function saveTabArchiveSnapshot(
  params: CapturedPage,
  context: RpcHandlerContext
): Promise<RpcResponse<RpcVoidResponseBody>> {
  const tab = context.sender?.tab;
  if (tab?.id === undefined)
    return { ok: false, error: "Not sent from a tab." };
  if (tab.incognito) {
    return { ok: true, info: "Tabs in incognito windows are not archived." };
  }
  await repository.saveOpen(
    tab.id,
    { url: params.url, title: params.title, text: params.text },
    Date.now()
  );
  return { ok: true, data: {} };
}
