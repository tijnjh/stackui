import { moveTransition } from "./animation.ts";
import { h } from "./dom.ts";
import { keep } from "./lazy.ts";
import { type Binding, Cell, type EnvironmentKey, PropertyBinding, Scope, environment } from "./reactive.ts";
import { View, setFill } from "./view.ts";

/** Two-way bindings to the properties of an object. */
export type Bindings<T> = { readonly [K in keyof T]: Binding<T[K]> };

function bindingsTo<T extends object>(target: T): Bindings<T> {
  return new Proxy({} as Bindings<T>, {
    get: (_, name) => new PropertyBinding(target, name as keyof T),
  });
}

/** Shared data, like an `@Observable` class in SwiftUI. Its properties use `@State` or `@AppStorage`. */
export abstract class Observable {
  /** `store.$.name` is a binding to `store.name`. */
  get $(): Bindings<this> {
    return bindingsTo(this);
  }
}

/** What a component does when it is placed in the view tree. */
const placementTasks = new WeakMap<object, (() => void)[]>();
const placed = new WeakSet<object>();

/** The base of all your own views. Pass data through the constructor, and describe the view in `body`. */
export abstract class Component extends View {
  /** Runs once, when the component is placed in the view tree. */
  abstract get body(): View;

  /** `this.$.name` is a binding to `this.name`, like `$name` in SwiftUI. */
  get $(): Bindings<this> {
    return bindingsTo(this);
  }

  protected build(): HTMLElement {
    if (placed.has(this)) {
      throw new Error(`This ${this.constructor.name} is already on the screen. Make a new one for each place.`);
    }
    placed.add(this);
    Scope.current!.onDispose(() => placed.delete(this));

    for (const task of placementTasks.get(this) ?? []) task();
    const body: View = keep(this, () => body) ?? this.body;
    return body.render();
  }

  // modifiers wrap a component instead of copying it, because a copy does not have its private members
  protected override with(changes: object): this {
    return new ModifiedComponent(this).with(changes) as unknown as this;
  }
}

class ModifiedComponent extends View {
  readonly component: Component;

  constructor(component: Component) {
    super();
    this.component = component;
  }

  override with(changes: object): this {
    return super.with(changes);
  }

  protected build(): HTMLElement {
    // an element of its own, so that outer modifiers do not replace the ones in the body
    const inner = this.component.render();
    const outer = h("div", "sui-box", {}, inner);
    moveTransition(inner, outer);
    setFill(outer, {});
    return outer;
  }
}

/** A reusable set of modifiers, for `.modifier(new Card())`. */
export abstract class ViewModifier {
  abstract body(content: View): View;
}

// Decorators
//
// The hidden storage of an accessor holds a cell instead of the value itself.

type Target<This, T> = ClassAccessorDecoratorTarget<This, T>;
type Context<This, T> = ClassAccessorDecoratorContext<This, T>;
type Result<This, T> = ClassAccessorDecoratorResult<This, T>;

function cellAccessor<This extends Component | Observable, T>(
  target: Target<This, T>,
  makeCell: (initial: T) => Cell<T>,
  onSet?: (value: T) => void,
): Result<This, T> {
  const cellOf = (owner: This) => target.get.call(owner) as unknown as Cell<T>;
  return {
    init: (initial) => makeCell(initial) as unknown as T,
    get() {
      return cellOf(this).value;
    },
    set(value) {
      cellOf(this).value = value;
      onSet?.(value);
    },
  };
}

/** Views that read this property update when it changes. */
export function State<This extends Component | Observable, T>(
  target: Target<This, T>,
  _context: Context<This, T>,
): Result<This, T> {
  return cellAccessor(target, (initial) => new Cell(initial));
}

const storedCells = new Map<string, Cell<unknown>>();

/** Like `@State`, but kept in localStorage as JSON. All properties with the same key share one value. */
export function AppStorage(key: string) {
  return <This extends Component | Observable, T>(
    target: Target<This, T>,
    _context: Context<This, T>,
  ): Result<This, T> =>
    cellAccessor(
      target,
      (initial) => {
        const cell = storedCells.get(key) ?? new Cell<unknown>(readStorage(key, initial));
        storedCells.set(key, cell);
        return cell as Cell<T>;
      },
      (value) => {
        try {
          localStorage.setItem(key, JSON.stringify(value));
        } catch {
          // storage can be blocked or full, the value then lives in memory only
        }
      },
    );
}

function readStorage<T>(key: string, initial: T): T {
  try {
    const json = localStorage.getItem(key);
    return json === null ? initial : (JSON.parse(json) as T);
  } catch {
    return initial;
  }
}

/** A value from the views around this component. It is available from the moment that `body` runs. */
export function Environment<T>(key: EnvironmentKey<T>) {
  return <This extends Component>(target: Target<This, T>, context: Context<This, T>): Result<This, T> => {
    const values = new WeakMap<This, { value: T }>();
    return {
      init(initial) {
        const tasks = placementTasks.get(this) ?? [];
        // event handlers run outside the view tree, so the value is looked up in advance
        tasks.push(() => values.set(this, { value: environment(key) }));
        placementTasks.set(this, tasks);
        return initial;
      },
      get() {
        const found = values.get(this);
        if (!found) throw new Error(`${String(context.name)} is not available before body runs`);
        return found.value;
      },
      set() {
        throw new Error(`${String(context.name)} comes from the environment. Change it with .environment()`);
      },
    };
  };
}
