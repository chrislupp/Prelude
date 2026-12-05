// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useSyncExternalStore } from "react";
import { cloudAccounts, refreshCloudAccounts, subscribeCloudAccounts } from "../utils/cloudAccounts";
import type { CloudAccounts } from "../utils/cloudAccounts";

/**
 * Where each cloud's account stands, kept current while the component is
 * mounted. It asks again whenever the window comes back to the front, because
 * a system account is signed in and out in the Settings app, behind it.
 */
export function useCloudAccounts(): CloudAccounts {
  const accounts = useSyncExternalStore(subscribeCloudAccounts, cloudAccounts);
  useEffect(() => {
    void refreshCloudAccounts();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshCloudAccounts();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  return accounts;
}
