// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useSyncExternalStore } from "react";
import { hardwareKeyboardSeen, lastPointerIsTouch, onInputKindChange } from "../utils/inputKind";

/**
 * Whether a hardware keyboard has been used this session, as state: a bar
 * that prints its shortcuts starts printing them the moment one is pressed.
 */
export function useHardwareKeyboard(): boolean {
  return useSyncExternalStore(onInputKindChange, hardwareKeyboardSeen, () => true);
}

/** Whether the last pointer to do anything was a finger, as state. */
export function useTouchPointer(): boolean {
  return useSyncExternalStore(onInputKindChange, lastPointerIsTouch, () => false);
}
