import { beforeEach, vi } from "vitest";

let storage: Record<string, unknown> = {};

function readStorage(keys?: string | string[] | Record<string, unknown> | null) {
  if (typeof keys === "string") {
    return { [keys]: storage[keys] };
  }

  if (Array.isArray(keys)) {
    return Object.fromEntries(keys.map((key) => [key, storage[key]]));
  }

  if (keys && typeof keys === "object") {
    return Object.fromEntries(
      Object.entries(keys).map(([key, fallback]) => [
        key,
        storage[key] ?? fallback
      ])
    );
  }

  return { ...storage };
}

function installChromeMock() {
  globalThis.chrome = {
    storage: {
      local: {
        get: vi.fn(async (keys?: string | string[] | Record<string, unknown> | null) =>
          readStorage(keys)
        ),
        set: vi.fn(async (items: Record<string, unknown>) => {
          storage = { ...storage, ...items };
        }),
        remove: vi.fn(async (keys: string | string[]) => {
          for (const key of Array.isArray(keys) ? keys : [keys]) {
            delete storage[key];
          }
        }),
        clear: vi.fn(async () => {
          storage = {};
        })
      }
    },
    runtime: {
      getURL: vi.fn((path = "") => `chrome-extension://test-extension/${path}`),
      sendMessage: vi.fn(),
      onMessage: { addListener: vi.fn() },
      onInstalled: { addListener: vi.fn() },
      openOptionsPage: vi.fn()
    },
    contextMenus: {
      removeAll: vi.fn((callback?: () => void) => callback?.()),
      create: vi.fn(),
      onClicked: { addListener: vi.fn() }
    },
    tabs: {
      query: vi.fn(),
      sendMessage: vi.fn()
    }
  } as unknown as typeof chrome;
}

installChromeMock();

beforeEach(() => {
  storage = {};
  installChromeMock();
});
