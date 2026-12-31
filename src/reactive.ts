import { Signal, batch, computed, effect as signalEffect, untracked, type ReadonlySignal } from "@preact/signals-core";

export { batch, untracked };

/** A two-way connection to a value that something else owns, like `Binding` in SwiftUI. */
export interface Binding<T> {
  value: T;
  /** A binding to one property of the value, like `$user.name`. */
  binding<K extends keyof T>(name: K): Binding<T[K]>;
}

/** The argument of a view or modifier: a fixed value, or a function that follows state. */
export type Value<T> = T | (() => T);

abstract class Bindable<T> implements Binding<T> {
  abstract value: T;

  binding<K extends keyof T>(name: K): Binding<T[K]> {
    return new ComputedBinding(
      () => this.value[name],
      (next) => (this.value = { ...untracked(() => this.value), [name]: next }),
    );
  }
}

export class ComputedBinding<T> extends Bindable<T> {
  readonly #get: () => T;
  readonly #set: (value: T) => void;

  constructor(get: () => T, set: (value: T) => void) {
    super();
    this.#get = get;
    this.#set = set;
  }

  get value(): T {
    return this.#get();
  }

  set value(next: T) {
    this.#set(next);
  }
}

export class PropertyBinding<T extends object, K extends keyof T> extends ComputedBinding<T[K]> {
  constructor(target: T, name: K) {
    super(
      () => target[name],
      (next) => (target[name] = next),
    );
  }
}

/** Holds one piece of state. Effects that read `value` run again when it changes. */
export class Cell<T> extends ComputedBinding<T> {
  constructor(initial: T) {
    const signal = new Signal(initial);
    super(
      () => signal.value,
      (next) => (signal.value = next),
    );
  }
}

/** A cached value that is computed from other state. */
export function derived<T>(compute: () => T): ReadonlySignal<T> {
  return computed(compute);
}

export function isReactive(value: unknown): value is () => unknown {
  return typeof value === "function";
}

export function resolve<T>(value: Value<T>): T {
  return isReactive(value) ? (value() as T) : value;
}

/** Owns the effects and environment values of a part of the view tree. */
export class Scope {
  static current: Scope | null = null;

  readonly #environment = new Map<object, unknown>();
  readonly #cleanups = new Set<() => void>();
  readonly parent: Scope | null;
  disposed = false;

  constructor(parent: Scope | null = Scope.current) {
    this.parent = parent;
    if (parent) parent.#cleanups.add(this.dispose);
  }

  run<T>(body: () => T): T {
    const previous = Scope.current;
    Scope.current = this;
    try {
      return body();
    } finally {
      Scope.current = previous;
    }
  }

  provide(key: object, value: unknown): void {
    this.#environment.set(key, value);
  }

  lookup(key: object): unknown {
    for (let scope: Scope | null = this; scope; scope = scope.parent) {
      if (scope.#environment.has(key)) return scope.#environment.get(key);
    }
    return undefined;
  }

  onDispose(cleanup: () => void): void {
    this.#cleanups.add(cleanup);
  }

  dispose = (): void => {
    if (this.disposed) return;
    this.disposed = true;
    if (this.parent) this.parent.#cleanups.delete(this.dispose);
    for (const cleanup of this.#cleanups) cleanup();
    this.#cleanups.clear();
  };
}

/** Run `body` now, and again when state that it reads changes. Stops when the owning view goes away. */
export function effect(body: () => void | (() => void)): () => void {
  const owner = Scope.current;
  const dispose = signalEffect(() => (owner ? owner.run(body) : body()));
  owner?.onDispose(dispose);
  return dispose;
}

/** Apply a value now, and again on each change if it is reactive. */
export function bind<T>(value: Value<T>, apply: (value: T) => void): void {
  if (!isReactive(value)) {
    apply(value as T);
    return;
  }
  effect(() => {
    const next = resolve(value as Value<T>);
    untracked(() => apply(next));
  });
}

export class EnvironmentKey<T> {
  readonly defaultValue: T;

  constructor(defaultValue: T) {
    this.defaultValue = defaultValue;
  }
}

/** Declare a value that parent views can pass down with `.environment(key, value)`. */
export function environmentKey<T>(defaultValue: T): EnvironmentKey<T> {
  return new EnvironmentKey(defaultValue);
}

/** The value from the closest view that provides it. Only works while a view is being built. */
export function environment<T>(key: EnvironmentKey<T>): T {
  const value = Scope.current?.lookup(key);
  return value === undefined ? key.defaultValue : (value as T);
}
