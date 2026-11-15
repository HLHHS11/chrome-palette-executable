import { registerKeybindListener } from "@core/command";
import { registerRoutes } from "@core/rpc";

import { listRpcCommands } from "../rpc-command";
import { startChatGptNotifier } from "./chatgpt-notifier";
import { startGeminiNotifier } from "./gemini-notifier";
import { initGmailLatestHashNavigation } from "./gmail-latest-hash";
import { initMemoOverlay } from "./memo-overlay";
import { routes } from "./routes";
import { startRovoNotifier } from "./rovo-notifier";
import { initTabArchiveCapture } from "./tab-archive-capture";
import { initTabNumberingHints } from "./tab-numbering";
import { initTimerOverlay } from "./timer-overlay";
import { initYouTubeStartTimeGuard } from "./youtube-start-time-guard";

// NOTE: 下記は公式なバージョン表記ではなく、開発中に正しく変更が正しくロードされたかチェックするためのもの
console.log("[chrome-palette] content initialized: v0.0.15");
registerRoutes(routes);

registerKeybindListener({
  getCommands: () =>
    listRpcCommands(new URL(location.href)).filter((command) => {
      const hasKeybind = typeof command.keybind !== "undefined";
      return hasKeybind;
    }),
});

startChatGptNotifier();
startGeminiNotifier();
startRovoNotifier();
initGmailLatestHashNavigation();
initTabNumberingHints();
initTabArchiveCapture();
initYouTubeStartTimeGuard();
void initMemoOverlay();
void initTimerOverlay();
