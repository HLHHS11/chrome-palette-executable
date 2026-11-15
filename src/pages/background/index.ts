import { HotkeyLauncher } from "@core/hotkey";
import { registerRoutes } from "@core/rpc";
import { bindMemo } from "@pages/memo/background";
import { bindTabArchive } from "@pages/tab-archive/background";
import { bindTabRetention } from "@pages/tab-retention/background";
import { bindTimer } from "@pages/timer/background";

import { tabSearchHotkey } from "~/commands/tab-search/launch";

import { bindNotificationClickHandler } from "./notification";
import { backgroundRoutes } from "./routes";
import { bindTabNumberingAutoHide } from "./tab-numbering";

registerRoutes(backgroundRoutes);
bindNotificationClickHandler();
bindTabNumberingAutoHide();
bindTabRetention();
bindMemo();
bindTabArchive();
bindTimer();

const hotkeyLauncher = new HotkeyLauncher();
hotkeyLauncher.register(tabSearchHotkey);
hotkeyLauncher.start();
