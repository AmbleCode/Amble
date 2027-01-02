import { dotsRepository } from "../device-store";
import { latestBotChatRoute } from "./latest-chat";

/** For the keyboard shortcut: reads the device's Bots, then goes to the newest chat. */
export function openLatestBotChat(push: (route: string) => void): void {
  void dotsRepository.load().then(() => {
    push(latestBotChatRoute(dotsRepository.getSnapshot().data));
    return undefined;
  });
}
