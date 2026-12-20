import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { onlineManager, type Query, type QueryClient } from "@tanstack/react-query";
import {
  removeOldestQuery,
  type PersistedClient,
  type PersistQueryClientOptions,
} from "@tanstack/react-query-persist-client";
import * as Application from "expo-application";
import { useSyncExternalStore } from "react";

import { isWeb } from "./platform";

// Using the app with no signal (a basement club, the U-Bahn home): what the
// app last loaded is kept on the phone and shown at once on the next launch,
// then refreshed once there's a connection. React Query pauses requests while
// offline and refetches when the phone reconnects; NetInfo tells it which.
// Web stays online-only: a tab reloads fresh, and there's no build number to
// throw an old cache away with when a deploy changes a response's shape.

// React Query only knows about the browser's online events; on a phone,
// NetInfo says when the connection comes and goes. A connection with no
// internet behind it (club wifi with a sign-in page) counts as offline.
if (!isWeb) {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => setOnline(!!state.isConnected && state.isInternetReachable !== false)),
  );
}

const subscribeOnline = (onChange: () => void) => onlineManager.subscribe(onChange);
const getOnline = () => onlineManager.isOnline();
// The web build renders pages on the server, which has no connection to
// speak of: it counts as online, so no offline banner is baked into a page.
const getServerOnline = () => true;

/** Whether the device has a connection, as React Query sees it. */
export function useIsOnline() {
  return useSyncExternalStore(subscribeOnline, getOnline, getServerOnline);
}

/** Requests can't reach the API right now: no connection, or a request
 * failed before getting an answer (fetch's TypeError: "Network request
 * failed" on native, "Failed to fetch" / "Load failed" in browsers). */
export function isOfflineError(err: unknown) {
  if (!onlineManager.isOnline()) return true;
  return err instanceof TypeError && /network|fetch|load failed/i.test(err.message);
}

// How long the kept copy is worth showing: past this, the app opens to
// loading screens rather than week-old nights.
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** How long an unused query stays in memory (and so in the kept copy):
 * long enough that a night opened this evening is still there offline. */
export const QUERY_GC_TIME_MS = 24 * 60 * 60 * 1000;

// Bump when a response's shape changes in a way an older kept copy would
// break a screen on (a field the app now relies on being there). A new
// build throws the copy away anyway.
const CACHE_VERSION = 1;

// The second part of a key that marks a lookup typed into a search box, a
// one-off check, or something that mustn't be stored: none worth keeping.
const SKIPPED_SUBKEYS = new Set([
  "search",
  "spotify-search",
  "places-search",
  "username-check",
  "resolve",
  "match",
  "areas",
  "list", // ["events", "list", q]: the event picker's search
]);

// What's kept: what someone reads (the feed, nights, profiles, DJ, event,
// venue and list pages, their notifications and drafts, Discover). Not
// searches, the location, or a venue's Google photos and map, which
// Google's terms don't let us store.
export function shouldKeep(query: Pick<Query, "queryKey" | "state">) {
  if (query.state.status !== "success") return false;
  const [root, sub, third] = query.queryKey;
  if (typeof sub === "string" && SKIPPED_SUBKEYS.has(sub) && !(root === "notifications" && sub === "list")) {
    return false;
  }
  if (root === "venues" && (third === "photos" || third === "map")) return false;
  return !["app-version", "location", "tags", "tracks"].includes(String(root));
}

type InfiniteData = { pages: unknown[]; pageParams: unknown[] };

function isInfiniteData(data: unknown): data is InfiniteData {
  return (
    typeof data === "object" &&
    data !== null &&
    Array.isArray((data as InfiniteData).pages) &&
    Array.isArray((data as InfiniteData).pageParams)
  );
}

// The kept copy is one value in AsyncStorage, which Android can't read back
// past about 2MB: a scrolled-down feed keeps only its first page.
export const serializeClient = (client: PersistedClient) =>
  JSON.stringify({
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.map((q) =>
        isInfiniteData(q.state.data)
          ? {
              ...q,
              state: {
                ...q.state,
                data: { pages: q.state.data.pages.slice(0, 1), pageParams: q.state.data.pageParams.slice(0, 1) },
              },
            }
          : q,
      ),
    },
  });

const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: "query-cache",
  throttleTime: 2000,
  serialize: serializeClient,
  // Too big to save: drop the oldest query and try again.
  retry: removeOldestQuery,
});

/** The options for PersistQueryClientProvider; undefined on web. */
export const persistOptions: Omit<PersistQueryClientOptions, "queryClient"> | undefined = isWeb
  ? undefined
  : {
      persister,
      maxAge: MAX_AGE_MS,
      buster: `${CACHE_VERSION}:${Application.nativeApplicationVersion}:${Application.nativeBuildVersion}`,
      dehydrateOptions: { shouldDehydrateQuery: shouldKeep },
    };

/** Forgets everything loaded, in memory and on the phone: on sign-out, so
 * the next account never sees the last one's feed. */
export async function clearQueryCache(queryClient: QueryClient) {
  queryClient.clear();
  await persister.removeClient();
}
