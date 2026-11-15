import { createRuntimeRpcClient } from "@core/rpc";
import type { backgroundRoutes } from "@pages/background/routes";

import { readNormalizedPageText } from "./tab-search-page-actions";

const callRuntimeRpc = createRuntimeRpcClient<typeof backgroundRoutes>();

/**
 * 閉じた後も検索できるように保存する本文の上限。開いているタブの検索より小さくして、
 * 閉じたタブが積み上がったときの保存量を抑える。
 */
const ARCHIVED_TEXT_LENGTH = 50_000;

/**
 * このタブの本文を、閉じた後のタブ横断検索のために background へ保存させる。
 *
 * タブが閉じられた後では本文を読めないので、開いているうちに送っておく。
 * 送るのは読み込み後と、タブから離れた時。表示中に内容が伸びるページも、
 * 離れるたびに最新の状態が残る。閉じる直前 (pagehide) の送信は届く保証がないため、
 * 届けば保存内容が新しくなる程度の補助である。
 */
export function initTabArchiveCapture(): void {
  let lastSent: { url: string; title: string; text: string } | undefined;

  const sendSnapshot = () => {
    const page = {
      url: location.href,
      title: document.title,
      text: readNormalizedPageText(ARCHIVED_TEXT_LENGTH),
    };
    if (
      lastSent &&
      lastSent.url === page.url &&
      lastSent.title === page.title &&
      lastSent.text === page.text
    ) {
      return;
    }
    lastSent = page;
    void callRuntimeRpc({ name: "tabArchive.save", ...page }).catch(
      () => undefined
    );
  };

  sendSnapshot();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") sendSnapshot();
  });
  window.addEventListener("pagehide", sendSnapshot);
}
