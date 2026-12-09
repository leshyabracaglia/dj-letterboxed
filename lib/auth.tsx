import { useAuth } from "@clerk/expo";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, type ReactNode } from "react";

import { ApiError, errorMessage, useApi, unwrap } from "./api/client";
import { queryKeys } from "./api/queryKeys";
import type { UpdateProfileInput, User } from "./api/types";

type AuthContextValue = {
  /** The signed-in user's local `users` row; undefined while signed out or still loading. */
  me: User | undefined;
  isSignedIn: boolean;
  /** Clerk has finished restoring the session. */
  isLoaded: boolean;
  /** Signed in, but `/users/me` hasn't resolved yet. */
  isLoadingMe: boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

// Fetches /users/me once for the whole app. Must sit inside ClerkProvider and
// QueryClientProvider. Writes to queryKeys.users.me() (e.g. setQueryData after
// a profile edit) flow through here, since this is the query that owns that key.
export function AuthProvider({ children }: { children: ReactNode }) {
  const { isSignedIn, isLoaded } = useAuth();
  const api = useApi();
  const signedIn = !!isSignedIn;

  const { data, isPending } = useQuery({
    queryKey: queryKeys.users.me(),
    queryFn: () => unwrap(api.GET("/api/users/me")),
    enabled: signedIn,
  });

  return (
    <AuthContext.Provider
      value={{
        // Gate on isSignedIn so a previous session's cached user never leaks
        // past sign-out.
        me: signedIn ? data : undefined,
        isSignedIn: signedIn,
        isLoaded,
        isLoadingMe: signedIn && isPending,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useCurrentUser(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useCurrentUser must be used inside <AuthProvider>");
  return ctx;
}

// PATCH /users/me. On success the response is written straight into the
// current-user cache before the caller's onSuccess runs. Components reading
// `me` still see it a tick later (React Query notifies asynchronously), so
// don't navigate on the assumption that they already have: onboarding waits
// for `me` to show the new username instead.
export function useUpdateProfile({
  onSuccess,
  onError,
}: {
  onSuccess?: (user: User) => void;
  onError?: (message: string) => void;
} = {}) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProfileInput) => unwrap(api.PATCH("/api/users/me", { body: input })),
    onSuccess: (updated) => {
      const before = queryClient.getQueryData<User>(queryKeys.users.me());
      queryClient.setQueryData(queryKeys.users.me(), updated);
      // A profile page (/user/<username>) carries its own copy of the user,
      // under the old username and, if it changed, the new one.
      for (const username of new Set([before?.username, updated.username])) {
        if (username)
          void queryClient.invalidateQueries({ queryKey: queryKeys.users.byUsername(username), exact: true });
      }
      onSuccess?.(updated);
    },
    onError: (err) => {
      onError?.(
        err instanceof ApiError && err.code === "USERNAME_TAKEN"
          ? "That username is already taken."
          : errorMessage(err, "Could not save your profile."),
      );
    },
  });
}
