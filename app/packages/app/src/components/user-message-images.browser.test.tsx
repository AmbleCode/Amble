import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n as testI18n } from "@/i18n/i18next";
import { UserMessage } from "@/components/message";
import type { ToastApi } from "@/components/toast-host";
import { ToastApiProvider } from "@/contexts/toast-api-context";
import { createUserMessageExpansion } from "@/components/user-message/expansion";
import { UserMessageExpansionContext } from "@/components/user-message/expansion-context";
import { reduceStreamUpdate, type UserMessageItem } from "@/types/stream";

void testI18n;

const expansion = createUserMessageExpansion();
const toastApi = {
  show: vi.fn(),
  copied: vi.fn(),
  error: vi.fn(),
  dismiss: vi.fn(),
} as unknown as ToastApi;

// A 2x2 PNG.
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==";

let root: Root;
let container: HTMLDivElement;
let queryClient: QueryClient;

beforeEach(() => {
  // App sources compile against the classic JSX runtime, which expects React on the global.
  vi.stubGlobal("React", React);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRegistriesRoot(container);
  queryClient = new QueryClient();
});

afterEach(() => {
  act(() => root.unmount());
  queryClient.clear();
  container.remove();
});

it("shows the pictures of a message sent from another device", async () => {
  const image = { data: PNG, mimeType: "image/png" };
  // What a device that did not send the message gets from the host: pictures and no local files.
  const [item] = reduceStreamUpdate(
    [],
    {
      type: "timeline",
      provider: "claude",
      item: {
        type: "user_message",
        text: "",
        clientMessageId: "from-phone",
        images: [image, image],
      },
    },
    new Date(0),
  );
  const message = item as UserMessageItem;

  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <ToastApiProvider api={toastApi}>
          <UserMessageExpansionContext.Provider value={expansion}>
            <UserMessage
              itemId={message.id}
              message={message.text}
              images={message.images}
              inlineImages={message.inlineImages}
              timestamp={0}
            />
          </UserMessageExpansionContext.Provider>
        </ToastApiProvider>
      </QueryClientProvider>,
    ),
  );

  await vi.waitFor(() =>
    expect(container.querySelectorAll(`img[src="data:image/png;base64,${PNG}"]`)).toHaveLength(2),
  );
});
