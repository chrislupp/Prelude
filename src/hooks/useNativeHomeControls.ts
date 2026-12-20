/*
    Prelude: An augmented N2 diagram editor for multidisciplinary design
    optimization

    SPDX-License-Identifier: Apache-2.0
    Copyright 2026 Christopher Lupp

    Licensed under the Apache License, Version 2.0 (the "License");
    you may not use this file except in compliance with the License.
    You may obtain a copy of the License at

        http://www.apache.org/licenses/LICENSE-2.0

    Unless required by applicable law or agreed to in writing, software
    distributed under the License is distributed on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
    See the License for the specific language governing permissions and
    limitations under the License.

    Distribution A: This work has been cleared for public release, distribution
    unlimited, case number: AFRL-2026-2487.

    The views expressed are those of the authors and do not reflect the
    official guidance or position of the United States Government, the
    Department of Defense or of the United States Air Force.

    Statement from DoD: The Appearance of external hyperlinks does not
    constitute endorsement by the United States Department of Defense (DoD) of
    the linked websites, of the information, products, or services contained
    therein. The DoD does not exercise any editorial, security, or other
    control over the information you may find at these locations.
*/

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  canMountHomeControls,
  mountHomeControls,
  type HomeControlCommand,
  type NativeHomeControlsSession,
  type NativeHomeControlsState,
  type NativeHomePresentation,
} from "../utils/desktop";

const fallback: NativeHomePresentation = {
  active: false,
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
};

/**
 * Owns one Home visit, including an acquisition that outlives that visit.
 *
 * `onSettled` is called once, when the host has answered whether it presents
 * Home itself: true once it has taken a session (which may still say it is
 * inactive, and turn active with a later event), false where it refused or
 * cannot, at once on a host that never does. Something Home starts by itself
 * waits for false, so it never begins on a page the system draws.
 */
export function useNativeHomeControls(
  state: NativeHomeControlsState,
  onCommand: (command: HomeControlCommand) => void,
  onSettled?: (presents: boolean) => void,
): NativeHomePresentation {
  const [presentation, setPresentation] = useState(fallback);
  const latest = useRef({ state, onCommand });
  const settledRef = useRef(onSettled);
  useLayoutEffect(() => { settledRef.current = onSettled; });
  const sync = useRef<(() => void) | null>(null);
  // Callbacks and state can change without retiring native ownership. Keep the
  // committed values available even while acquisition or an update is pending.
  useLayoutEffect(() => { latest.current = { state, onCommand }; });
  const stateKey = JSON.stringify([state.appearance, state.enabled]);

  useEffect(() => {
    if (!canMountHomeControls()) {
      settledRef.current?.(false);
      return;
    }
    let answered = false;
    const settle = (presents: boolean) => {
      if (answered) return;
      answered = true;
      settledRef.current?.(presents);
    };
    let live = true;
    let session: NativeHomeControlsSession | null = null;
    let acknowledged = false;
    let current = fallback;
    let eventVersion = 0;
    let updateVersion = 0;
    let sentKey = JSON.stringify([latest.current.state.appearance, latest.current.state.enabled]);
    let disposed = false;

    const dispose = () => {
      if (!session || disposed) return;
      disposed = true;
      // A cleanup error cannot keep this retired owner rendering native UI.
      try { void session.dispose().catch(() => {}); }
      catch { /* Retired even if a host throws synchronously. */ }
    };
    const publish = (value: NativeHomePresentation) => {
      current = value;
      if (live && acknowledged) setPresentation(value);
    };
    const fail = () => {
      if (!live) return;
      live = false;
      setPresentation(fallback);
      settle(false);
      dispose();
    };
    const update = () => {
      if (!live || !session) return;
      const next = latest.current.state;
      const nextKey = JSON.stringify([next.appearance, next.enabled]);
      if (nextKey === sentKey) return;
      sentKey = nextKey;
      const version = ++updateVersion;
      const eventsBefore = eventVersion;
      void (async () => {
        try {
          const value = await session.update(next);
          // Events can arrive ahead of the promise continuation. They describe
          // newer layout; the initial session snapshot never changes either.
          if (live && version === updateVersion && eventsBefore === eventVersion) publish(value);
        } catch { fail(); }
      })();
    };
    sync.current = update;
    setPresentation(fallback);
    void (async () => {
      try {
        session = await mountHomeControls(latest.current.state, {
          onCommand: (command) => {
            if (live && acknowledged && current.active) latest.current.onCommand(command);
          },
          onPresentation: (value) => {
            if (!live) return;
            eventVersion++;
            publish(value);
          },
        });
        if (!live) { dispose(); return; }
        if (!session) { fail(); return; }
        acknowledged = true;
        publish(eventVersion ? current : session.presentation);
        settle(true);
        update();
      } catch { fail(); }
    })();
    return () => {
      live = false;
      sync.current = null;
      dispose();
    };
  }, []);

  useEffect(() => { sync.current?.(); }, [stateKey]);
  return presentation;
}
