// Runs before every unit test file.

// Clerk's native SDK opens a MessageChannel as soon as it's imported, which
// keeps Jest from exiting. Unit tests never sign anyone in, but they import
// modules that reach it (anything using lib/api/client), so stand it in.
jest.mock("@clerk/expo", () => ({
  ClerkProvider: ({ children }: { children: unknown }) => children,
  isClerkAPIResponseError: () => false,
  useAuth: () => ({ isLoaded: true, isSignedIn: false, getToken: async () => null }),
  useSignIn: () => ({}),
  useSignUp: () => ({}),
  useUser: () => ({ isLoaded: true, user: null }),
}));
