import {
  ButtonBorderShape,
  ButtonStyle,
  ControlSize,
  KeyboardType,
  ListStyle,
  PickerStyle,
  SymbolVariant,
  TextFieldStyle,
  TitleDisplayMode,
  type SubmitLabel,
  type TextContentType,
} from "./enums.ts";
import { type Value, environmentKey, Cell } from "./reactive.ts";
import type { LazyViewport } from "./lazy.ts";
import type { PresentationDetent } from "./presentation.ts";
import type { SearchModel } from "./search.ts";
import type { View } from "./view.ts";

/** What the views on a screen tell the navigation bar. */
export class ScreenModel {
  readonly title = new Cell("");
  readonly displayMode = new Cell(TitleDisplayMode.Automatic);
  readonly toolbar = new Cell<View[]>([]);
  readonly search = new Cell<SearchModel | null>(null);
}

export const ScreenKey = environmentKey<ScreenModel | null>(null);
/** What the content of a sheet tells the sheet. */
export const SheetKey = environmentKey<{ detents: readonly PresentationDetent[] } | null>(null);
export const InNavigationKey = environmentKey(false);
export const InListKey = environmentKey(false);
export const InTabsKey = environmentKey(false);

export const DisabledKey = environmentKey<() => boolean>(() => false);
export const LineLimitKey = environmentKey<Value<number | null>>(null);
export const SymbolVariantKey = environmentKey<Value<SymbolVariant>>(SymbolVariant.None);
export const ButtonStyleKey = environmentKey(ButtonStyle.Automatic);
export const ButtonBorderShapeKey = environmentKey(ButtonBorderShape.Automatic);
export const ControlSizeKey = environmentKey(ControlSize.Regular);
export const TextFieldStyleKey = environmentKey(TextFieldStyle.Automatic);
export const PickerStyleKey = environmentKey(PickerStyle.Automatic);
export const ListStyleKey = environmentKey(ListStyle.Automatic);
export const LabelsHiddenKey = environmentKey(false);
export const KeyboardTypeKey = environmentKey(KeyboardType.Default);
export const AutocompleteKey = environmentKey<TextContentType | null>(null);
export const SubmitLabelKey = environmentKey<SubmitLabel | null>(null);
/** The scroll view around a lazy stack, for each direction. */
export const VerticalViewportKey = environmentKey<LazyViewport | null>(null);
export const HorizontalViewportKey = environmentKey<LazyViewport | null>(null);
/** What the views in a lazy row keep while the row is away from the screen. */
export const KeptKey = environmentKey<WeakMap<object, unknown> | null>(null);
export const RefreshKey = environmentKey<(() => Promise<unknown>) | null>(null);
/** Runs the action of a button. */
export const ActionRunnerKey = environmentKey<(action: () => void) => void>((action) => action());
export const SubmitActionKey = environmentKey<(() => void) | null>(null);

/** Closes the sheet that contains the view, or goes back on a page. */
export const DismissKey = environmentKey<() => void>(() => history.back());
