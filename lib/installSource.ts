import * as Application from "expo-application";
import { useEffect, useState } from "react";

import { isIos } from "@/lib/platform";

export type InstallSource = "testflight" | "app_store";

// Where an iPhone's copy came from: TestFlight ("sandbox", which App Review's
// phones are too) or the App Store ("production"). The build number can't
// tell once a build is approved, since testers and App Store users then run
// the same one. Undefined anywhere else: web, Android, a development build.
export const installSourceReady: Promise<InstallSource | undefined> = isIos
  ? Application.getAppleStoreEnvironmentAsync()
      .then((env) => (env === "sandbox" ? "testflight" : env === "production" ? "app_store" : undefined))
      .catch(() => undefined)
  : Promise.resolve(undefined);

let known: { source: InstallSource | undefined } | undefined;
void installSourceReady.then((source) => {
  known = { source };
});

/** The install source, and whether it's been read yet (it's async on iOS). */
export function useInstallSource() {
  const [state, setState] = useState(known);
  useEffect(() => {
    if (state) return;
    let live = true;
    void installSourceReady.then((source) => live && setState({ source }));
    return () => {
      live = false;
    };
  }, [state]);
  return { source: state?.source, loaded: !!state };
}
