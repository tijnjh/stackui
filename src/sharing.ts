import { Button } from "./controls.ts";
import { h } from "./dom.ts";
import { PHPickerFilter } from "./enums.ts";
import { type Binding, type Value, resolve, untracked } from "./reactive.ts";
import { Symbol } from "./symbols.ts";
import { Label, type LabelContent } from "./text.ts";
import { View } from "./view.ts";

interface ShareOptions {
  /** The subject of an email. */
  subject?: string;
  /** A text to send with the item. */
  message?: string;
}

type ShareItem = string | URL | File;

class ShareLinkView extends View {
  readonly label: LabelContent;
  readonly item: Value<ShareItem>;
  readonly options: ShareOptions;

  constructor(label: LabelContent, item: Value<ShareItem>, options: ShareOptions) {
    super();
    this.label = label;
    this.item = item;
    this.options = options;
  }

  protected build(): HTMLElement {
    const label = this.label instanceof View ? this.label : Label(this.label, Symbol.Share);
    // TypeScript expects these everywhere, but they are missing in some browsers, and without HTTPS
    const { share, clipboard } = navigator as Partial<Navigator>;
    if (share) {
      return Button(label, () => void this.share())
        .disabled(() => !navigator.canShare(this.data()))
        .render();
    }

    const el = Button(label, () => void this.copy(el))
      .disabled(() => !clipboard || resolve(this.item) instanceof File)
      .render();
    const copied = Label("Copied", Symbol.Checkmark).render();
    copied.classList.add("sui-copied");
    el.append(copied);
    return el;
  }

  private data(): ShareData {
    const { subject: title, message: text } = this.options;
    const item = resolve(this.item);
    const data: ShareData = {};
    if (title) data.title = title;
    if (text) data.text = text;
    if (item instanceof File) data.files = [item];
    else if (item instanceof URL) data.url = item.href;
    else data.text = text ? `${text}\n${item}` : item;
    return data;
  }

  private async share(): Promise<void> {
    try {
      await navigator.share(this.data());
    } catch (error) {
      // the user closed the share sheet
      if ((error as Error).name !== "AbortError") throw error;
    }
  }

  private async copy(el: HTMLElement): Promise<void> {
    await navigator.clipboard.writeText(String(resolve(this.item)));
    el.classList.add("sui-has-copied");
    setTimeout(() => el.classList.remove("sui-has-copied"), 2000);
  }
}

/** Opens the share sheet with a link, a text or a file. Browsers without a share sheet copy the item. */
export function ShareLink(label: LabelContent, item: Value<ShareItem>, options: ShareOptions = {}): View {
  return new ShareLinkView(label, item, options);
}

interface PhotosPickerOptions {
  /** Photos and videos by default. */
  matching?: PHPickerFilter;
  /** Only for a list. More photos than this are left out. */
  maxSelectionCount?: number;
}

class PhotosPickerView extends View {
  readonly label: LabelContent;
  readonly selection: Binding<File | null> | Binding<File[]>;
  readonly options: PhotosPickerOptions;

  constructor(label: LabelContent, selection: Binding<File | null> | Binding<File[]>, options: PhotosPickerOptions) {
    super();
    this.label = label;
    this.selection = selection;
    this.options = options;
  }

  protected build(): HTMLElement {
    const { matching = "image/*,video/*", maxSelectionCount = Infinity } = this.options;
    const multiple = Array.isArray(untracked(() => this.selection.value));
    const input = h("input", "sui-file", { type: "file", accept: matching, multiple, tabindex: -1, "aria-hidden": "true" });
    input.addEventListener("change", () => {
      const files = [...input.files!];
      // the same photo can be picked again
      input.value = "";
      if (multiple) (this.selection as Binding<File[]>).value = files.slice(0, maxSelectionCount);
      else (this.selection as Binding<File | null>).value = files[0] ?? null;
    });
    // the click on the input must not click the button again
    input.addEventListener("click", (event) => event.stopPropagation());

    const el = Button(this.label, () => input.click()).render();
    // an iPhone opens its menu at the position of the input
    el.append(input);
    return el;
  }
}

/** Opens the photo library. Show a picked photo with `Image(file)`. */
export function PhotosPicker(label: LabelContent, selection: Binding<File | null>, options?: PhotosPickerOptions): View;
export function PhotosPicker(label: LabelContent, selection: Binding<File[]>, options?: PhotosPickerOptions): View;
export function PhotosPicker(
  label: LabelContent,
  selection: Binding<File | null> | Binding<File[]>,
  options: PhotosPickerOptions = {},
): View {
  return new PhotosPickerView(label, selection, options);
}
