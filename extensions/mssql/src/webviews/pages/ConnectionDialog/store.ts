/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useRef, useSyncExternalStore } from "react";

/**
 * A minimal local store. Components read slices of it with {@link useStoreSelector} and render
 * again only when their slice changes.
 */
export interface Store<T> {
    getState(): T;
    /** Merges the update into the state and notifies subscribers. */
    setState(update: Partial<T> | ((state: T) => Partial<T>)): void;
    subscribe(listener: () => void): () => void;
}

export function createStore<T extends object>(initialState: T): Store<T> {
    let state = initialState;
    const listeners = new Set<() => void>();

    return {
        getState: () => state,
        setState: (update) => {
            const partial = typeof update === "function" ? update(state) : update;
            state = { ...state, ...partial };
            listeners.forEach((listener) => listener());
        },
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

/** Reads a slice of the store. The slice must not be a new object on each call unless `equals` says so. */
export function useStoreSelector<T, U>(
    store: Store<T>,
    selector: (state: T) => U,
    equals: (a: U, b: U) => boolean = Object.is,
): U {
    const cache = useRef<{ state: T; selector: (state: T) => U; value: U } | undefined>(undefined);

    const getSnapshot = () => {
        const state = store.getState();
        const cached = cache.current;
        if (cached && cached.state === state && cached.selector === selector) {
            return cached.value;
        }

        const next = selector(state);
        const value = cached && equals(cached.value, next) ? cached.value : next;
        cache.current = { state, selector, value };
        return value;
    };

    return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}

/** Shallow equality for arrays and plain objects. */
export function shallowEqual<U>(a: U, b: U): boolean {
    if (Object.is(a, b)) {
        return true;
    }
    if (typeof a !== "object" || typeof b !== "object" || !a || !b) {
        return false;
    }
    const aKeys = Object.keys(a);
    if (aKeys.length !== Object.keys(b).length) {
        return false;
    }
    return aKeys.every((key) =>
        Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    );
}
