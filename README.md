# StackUI

A UI framework for TypeScript that works like SwiftUI. Components are classes and modifiers are chained methods. The same browser app adapts to iPhone, iPhone Duo, iPad and Mac layouts in light and dark mode. Try the demo at [stackui.tijn.dev](https://stackui.tijn.dev).

```ts
import { Button, ButtonStyle, Color, Component, Font, State, Text, VStack } from "@tijnjh/stackui";

export default class Counter extends Component {
  @State accessor count = 0;

  get body() {
    return VStack(
      { spacing: 12 },
      Text(() => `Count: ${this.count}`).font(Font.Title).foregroundStyle(Color.Blue),
      Button("Add", () => this.count++).buttonStyle(ButtonStyle.BorderedProminent),
    )
      .padding()
      .navigationTitle("Counter");
  }
}
```

There is one way to do each thing: a component is a class, state is a decorated property, and a value that changes is a function.

## Install

```sh
npm install @tijnjh/stackui
```

## Run the demo

```sh
pnpm install
pnpm dev
```

Other commands: `pnpm test`, `pnpm typecheck`, `pnpm build` (the package, in `dist`) and `pnpm build:demo`.

## Set up an app

```ts
// vite.config.ts
import { stackui } from "@tijnjh/stackui/vite";
export default { plugins: [stackui()] };

// src/main.ts
import { App } from "@tijnjh/stackui";
import routes from "virtual:stackui/routes";
App(routes).mount("#app");
```

For an app without routes, pass a component: `App(new Counter()).mount("#app")`.

The decorators are standard JavaScript decorators. Do not turn on `experimentalDecorators` in `tsconfig.json`.

## Automatic platform adaptation

Use the same `App(routes).mount("#app")` or `App(new Counter()).mount("#app")` on every device. The framework chooses the layout at mount and listens for window and input-device changes. It updates the chrome around the existing views. Your components keep their state, bindings, selected tabs and route. Scroll containers stay mounted. The browser can clamp their offsets when the content becomes shorter.

| Input and viewport in CSS pixels | Automatic layout |
| --- | --- |
| iPad, including one reporting a Mac platform with multitouch, at least 600 px wide | iPadOS. A narrower iPad window uses phone tabs. |
| A reported fold or two viewport segments, or a coarse pointer with a recognized Duo display or Safari viewport | iPhone Duo |
| Under 466 px wide, or a coarse pointer under 500 px high, such as a conventional phone in landscape | Mobile |
| 466 to 743 px wide | iPhone Duo |
| 744 to 1023 px wide | iPadOS |
| 1024 px or wider, with a fine pointer and hover available | Desktop |
| 1024 px or wider with touch only | iPadOS |

These are framework defaults, evaluated in order. The first two rows recognize a device. The others apply to every window, so resizing a desktop browser steps through all four layouts. To pin one mount for tests or previews, pass an optional second argument.

```ts
App(routes, { platform: "ipad" }).mount("#app");
// Other values are "duo", "mobile" and "desktop".
```

Omit the option for live detection. The platform is scoped to the mounted `.sui-app`. Tint, font and color scheme modifiers and reduced motion preferences apply across layouts.

### iPadOS 27

`TabView` uses a floating bar of labels near the top, in one row with the toolbar buttons. At 680 px and above the leading button converts the same tabs into a floating sidebar with symbols, labels and live badges. A landscape window of 1024 px or wider starts with the sidebar. Tap the button again to return to tabs. The app remembers your choice while mounted, including after a compact window hides the sidebar. A navigation push keeps the selected tab. Large titles are below that row, forms keep touch-size rows, and sheets open in the center. A connected keyboard supports Command/Control + 1–9, Command/Control + Option/Alt + S and directional focus within the bar.

This follows Apple's [iPad tab bar and sidebar examples](https://developer.apple.com/design/human-interface-guidelines/tab-bars). StackUI makes the sidebar option available automatically when space permits. You can use the existing routed and selection-bound forms of `TabView`.

### iPhone Duo and iOS 27.1

The [Duo interface guidelines](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo) place controls on the physical right on the outer display and in open landscape. Back and toolbar actions go above a vertical, scrubbable tab bar. Tab names remain accessible. Text actions and crowded trailing groups open from More actions. Open portrait uses horizontal bars. A sheet reaches the bottom edge and keeps its drag handle and detents.

The detector checks [WebKit's Safari viewport ranges](https://webkit.org/blog/18486/) and full display sizes. Try touch viewports of 466 × 678, 951 × 669 and 669 × 951 in sequence to preview folding and rotation. An open, flat device can look like any other touch viewport. Detection is a heuristic when browser zoom, split windows or hidden display metrics obscure the device. A fixed `"duo"` preview still responds to orientation.

When the browser reports two side-by-side viewport segments, grouped lists made up of multiple sections can put whole sections on either side. Sheets and alerts stay in a usable segment and confirmations follow their source when segment coordinates are available. Safari 27.1 exposes posture and segments behind feature flags. Without them the app uses the continuous viewport. A single navigation stack remains a single stack. Arbitrary custom content can still cross a physical fold. The browser and OS own the status bar, camera area and window controls.

### Desktop and macOS 27

The desktop layout follows [macOS 27 Golden Gate](https://www.apple.com/os/macos/). Its sidebar reaches the window edges, uses the app tint for icons in the active window and emphasizes the selected item with bold text. When content scrolls under the title, a uniform translucent toolbar and a thin dividing line keep it legible. These are the [sidebar and scroll-edge conventions Apple demonstrated at WWDC26](https://developer.apple.com/videos/play/wwdc2026/289/). The grouped rows, compact switches, circular picker controls and alerts follow [Apple's 27 design resources](https://developer.apple.com/design/resources/) and [Mac alert example](https://developer.apple.com/design/human-interface-guidelines/alerts).

Windows narrower than 1024 px use the iPad, Duo or mobile layout. Collapse the sidebar to icons, or expand it, with the sidebar button. A mount pinned to `"desktop"` starts with the icon sidebar below 720 px. Drag its inside edge to resize it, double-click to reset the width, or focus the divider and use Left, Right, Home and End. The split keeps your preferred width while mounted.

| Existing API | Desktop behavior |
| --- | --- |
| `TabView`, with routes or a selection binding | Source list with icons, live badges, selection and a detail pane. Selecting the current item still returns to the root or scrolls to the top. |
| `NavigationStack`, `NavigationLink`, `.toolbar()` | A single inline toolbar title, including for large-title pages. Routed stacks show Back and Forward when there is a page to go to. A push replaces the detail without a phone slide. |
| `List`, `Form`, `Section` | A `Form` has groups, at most 704 px wide. A `List` has rows with lines between them, unless its style is inset grouped. Both have dense rows, compact headers and keyboard focus. |
| Buttons, fields, toggles, pickers, steppers, sliders and progress indicators | Desktop sizing and focus rings. A stepper has vertical arrows. Return submits a single-line field and keeps it focused if it stays open. |
| `.sheet()` | A centered, content-sized panel with its actions at the bottom. The mobile drag handle and height detents apply again on mobile. |
| `.alert()` and `.confirmationDialog()` | Centered modal prompts. A confirmation shows the supplied Cancel action or provides one. The title visibility setting still applies. |
| Context menus | Right-click a sidebar item or navigation link, or use Shift-F10. The available commands depend on the target and browser capabilities. |

| Keyboard shortcut | Action |
| --- | --- |
| Command/Control + 1–9 | Select a sidebar item |
| Command/Control + `[` or `]`, or Alt + Left or Right | Go back or forward |
| Command/Control + Option/Alt + S | Toggle the sidebar |
| Escape or Command/Control + period | Cancel a dialog |
| Up and Down in a sidebar or navigation list, Left and Right in a toolbar | Move focus |
| Return | Activate a focused link or button, or submit a single-line field |

Browser-reserved shortcuts can take priority, and text editing keeps its usual shortcuts.

This is a browser interface. The browser owns window buttons, the menu bar, file and date dialogs, color selection and sharing. CSS approximates the glass material within the page. A site cannot sample your wallpaper or read the system glass tint slider. Select menus use the desktop material where the browser supports customizable selects. Elsewhere they open the native menu. Desktop Forward only knows StackUI history observed since mount. Following a direct URL still uses the router's existing parent fallback. Platform detection uses the capabilities the browser reports, which can differ on hybrid devices.

To reproduce the browser checks, run the demo on a free port, then run `node test/desktop.mjs http://127.0.0.1:54179` with that port. Set `CHROMIUM` to use another Chromium than the one of Playwright. The script uses Playwright Chromium and writes PNGs to `evidence/` or to a directory supplied as its second argument. `node test/list-layout.mjs` and `node test/lazy-lists.mjs` check the lists, and start their own server.

## Components

```ts
class NewTodo extends Component {
  @State accessor title = "";
  @Environment(DismissKey) accessor dismiss!: () => void;

  constructor(readonly onSave: (title: string) => void) {
    super();
  }

  get body() {
    return Form(
      TextField("Title", { text: this.$.title }),
      Button("Add", () => this.save()).disabled(() => !this.title),
    );
  }

  private save() {
    this.onSave(this.title);
    this.dismiss();
  }
}
```

- Data comes in through the constructor.
- `body` runs **once**. Pass a function for each value that has to follow state: `Text(() => this.title)` updates, `Text(this.title)` does not.
- Call methods in a function, `() => this.save()`. A bare `this.save` loses its `this`.
- Make a new instance for each place: `ForEach(() => this.todos, (todo) => new TodoRow(todo))`.
- A property cannot have the name of a modifier, such as `font` or `opacity`. TypeScript reports this.

| SwiftUI | StackUI |
| --- | --- |
| `struct Row: View` | `class Row extends Component` |
| `@State var name = ""` | `@State accessor name = ""` |
| `$name` | `this.$.name` |
| `$user.name` | `this.$.user.binding("name")` |
| `@Binding var name: String` | `constructor(readonly name: Binding<string>)`, then `this.name.value` |
| `Binding(get:set:)` | a getter and setter `name`, then `this.$.name` |
| computed property | a getter |
| `@AppStorage("key") var name = ""` | `@AppStorage("key") accessor name = ""` |
| `@Environment(\.dismiss) var dismiss` | `@Environment(DismissKey) accessor dismiss!: () => void` |
| `@Observable class Store` | `class Store extends Observable`, with `@State` properties |
| `struct Card: ViewModifier` | `class Card extends ViewModifier` |

Replace objects and arrays, do not change them in place: `this.todos = [...this.todos, todo]`.

State with `@State` cannot be `private`, because `this.$` only knows public properties.

## Arguments

Arguments have names where they have names in SwiftUI. These go together in one object:

```ts
Toggle("Wi-Fi", { isOn: this.$.isOn })
Stepper("Guests", { value: this.$.guests, in: [1, 8] })
```

- A parameter that SwiftUI declares with `_` has no name here either: `.padding(Edge.Top, 8)`, `.font(Font.Title)`.
- What you write in braces after a call in Swift comes last, without a name. This is the action of a button, the content of a stack or sheet, or the buttons of an alert. The second pair of braces has a name in Swift, so it has one here: `message`, `header` and `footer`.

| SwiftUI | StackUI |
| --- | --- |
| `VStack(spacing: 12) { ... }` | `VStack({ spacing: 12 }, ...)` |
| `Button("Delete", role: .destructive) { delete() }` | `Button("Delete", { role: ButtonRole.Destructive }, () => this.delete())` |
| `Image(systemName: "star")` | `Image({ systemName: Symbol.Star })` |
| `Label("Star", systemImage: "star")` | `Label("Star", { systemImage: Symbol.Star })` |
| `NavigationLink("Settings", value: route)` | `NavigationLink("Settings", { value: "/settings" })` |
| `ScrollView(.horizontal, showsIndicators: false) { ... }` | `ScrollView(Axis.Horizontal, { showsIndicators: false }, ...)` |
| `Section { ... } header: { Text("A") } footer: { Text("B") }` | `Section({ header: "A", footer: "B" }, ...)` |
| `.background(.red, in: Capsule())` | `.background(Color.Red, { in: Capsule() })` |
| `.overlay(alignment: .top) { ... }` | `.overlay({ alignment: Alignment.Top }, ...)` |
| `.onChange(of: name) { old, new in ... }` | `.onChange({ of: () => this.name }, (old, next) => ...)` |
| `.sheet(isPresented: $isShown) { NewTodo() }` | `.sheet({ isPresented: this.$.isShown }, () => new NewTodo())` |
| `.presentationDetents([.medium, .height(200)])` | `.presentationDetents([PresentationDetent.Medium, PresentationDetent.height(200)])` |
| `.alert("Sure?", isPresented: $isShown) { ... } message: { Text("A") }` | `.alert("Sure?", { isPresented: this.$.isShown, message: "A" }, () => [...])` |

## Conditions and lists

```ts
If(() => this.isLoggedIn, () => new Home()).else(() => new Login())

If(() => this.error, () => new ErrorMessage())
  .elseIf(() => this.isLoading, () => ProgressView())
  .else(() => new Results())

ForEach(() => this.todos, (todo) => Text(todo.title))

// with a binding to each item, like ForEach($todos) { $todo in ... }
ForEach(this.$.todos, (todo) => TextField("Title", { text: todo.binding("title") }))

// items without an `id`, like ForEach(names, id: \.self) { name in ... }
ForEach(() => this.names, { id: (name) => name }, (name) => Text(name))
```

### Long lists

A `List`, `Form` or `Section` only makes the rows of a `ForEach` that are near the screen, so it can have thousands of them. In a `ScrollView`, `LazyVStack` and `LazyHStack` do the same. `VStack` and `HStack` make everything at once.

```ts
List(
  ForEach(() => this.posts, (post) =>
    new PostRow(post).onAppear(() => {
      if (post === this.posts.at(-1)) this.loadMore();
    }),
  ),
)

ScrollView(
  new Header(),
  LazyVStack({ spacing: 12 }, ForEach(() => this.posts, (post) => new PostRow(post))),
)
```

- A row that is away from the screen has no elements. Its `@State` stays, also that of the components in it, until its id leaves the list.
- `.onAppear()` runs when a row comes near the screen, up to one screen before it shows. `.onDisappear()` runs when it is further away, and `.task()` stops then.
- Rows can have any height. A row that was not on the screen yet gets the average height of the others, so the scroll bar can move a little when you get there. What is on the screen stays in place, also when rows above it come, go or change.
- Only a `ForEach` directly in the list, a section or the lazy stack is lazy, also in an `If`. The sections of a `ForEach` all exist, but their rows are lazy.
- A row with the focus stays, also far from the screen.
- Find in page and print only see the rows that exist.
- Without a `ResizeObserver`, such as in jsdom, all rows exist.

## Swipe, refresh and search

```ts
List(
  ForEach(() => this.matching(this.mails), (mail) =>
    Text(mail.subject)
      .swipeActions(
        Button(Label("Delete", { systemImage: Symbol.Trash }), { role: ButtonRole.Destructive }, () => this.delete(mail)),
        Button(Label("Flag", { systemImage: Symbol.Flag }), () => this.flag(mail)).tint(Color.Orange),
      )
      .swipeActions(
        { edge: Edge.Leading },
        Button(Label("Read", { systemImage: Symbol.Mail }), () => this.read(mail)),
      ),
  ),
)
  .searchable({ text: this.$.query, prompt: "Search mail" })
  .refreshable(() => this.load())
```

- `.swipeActions()` goes on a row of a `List`. The first button is closest to the edge, and a swipe across the whole row runs it. Turn that off with `{ allowsFullSwipe: false }`. It also works with a mouse, and with the Tab key.
- `.refreshable()` goes on a `List` or `ScrollView`. The spinner stays until the promise is done. Someone with only a keyboard cannot pull, so give them a button too.
- `.searchable()` needs a `NavigationStack`. You filter the content yourself. The field floats at the bottom of the screen, or is below the title when there is a tab bar. `.onSubmit()` runs with the search key.

## Sharing and photos

```ts
ShareLink("Share", { item: new URL("https://example.com"), subject: "Example", message: "Look at this" })

// @State accessor photo: File | null = null
PhotosPicker("Choose a photo", { selection: this.$.photo, matching: PHPickerFilter.Images })
If(() => this.photo, () => Image(() => this.photo!).resizable().scaledToFit())

// @State accessor photos: File[] = []
PhotosPicker("Choose photos", { selection: this.$.photos, maxSelectionCount: 5 })
```

- `ShareLink` opens the share sheet of the device. The item is a `URL`, a text or a `File`. In a browser without a share sheet, it copies the link or text. Both need HTTPS or `localhost`, and without it the button is disabled.
- `PhotosPicker` gives a `File`, which you can upload. On an iPhone, Safari first shows a menu with the photo library, the camera and files. Safari does not know the maximum, so photos above it are left out after you pick them.

## Modifiers

The order matters, as in SwiftUI: `.padding().background(Color.Red)` colors the padding, `.background(Color.Red).padding()` does not.

```ts
class Card extends ViewModifier {
  body(content: View) {
    return content.padding().background(Color.SecondaryBackground).cornerRadius(12);
  }
}

Text("Hello").modifier(new Card());
```

`.element((el) => ...)` gives the DOM element, for what StackUI does not cover.

## Enums

Where SwiftUI writes `.leading`, StackUI writes `HorizontalAlignment.Leading`. `Color`, `Font`, `Animation`, `Transition`, `Angle` and `PresentationDetent` are structs in SwiftUI and classes here, so they chain too: `Color.Blue.opacity(0.5)`, `Font.Title.bold()`. Their functions work like in Swift: `new Color({ red: 1, green: 0.5, blue: 0 })`, `Angle.degrees(45)`, `Animation.easeIn({ duration: 0.3 })`.

## Routes

Each file in `src/routes` is a page, with a component as its default export.

| File | Path |
| --- | --- |
| `index.ts` | `/` |
| `todos/index.ts` | `/todos` |
| `todos/[id].ts` | `/todos/:id` |
| `docs/[...path].ts` | `/docs/` and everything below |
| `(auth)/login.ts` | `/login`, the group is not in the path |
| `_layout.ts` | wraps all pages in its directory |
| `_404.ts` | not found, only at the top |
| `_anything.ts` | ignored |

```ts
// src/routes/_layout.ts
export default class Layout extends Component {
  constructor(readonly context: LayoutContext) {
    super();
  }

  get body() {
    return TabView(
      NavigationStack(this.context.content),
      Tab("Home", { systemImage: Symbol.House, value: "/" }),
      Tab("Settings", { systemImage: Symbol.Gear, value: "/settings" }),
    );
  }
}

// src/routes/todos/[id].ts
export default class TodoPage extends Component {
  constructor(readonly context: RouteContext<"id">) {
    super();
  }

  get body() {
    return Text(this.context.params.id).navigationTitle("Todo");
  }
}
```

Go to a page with `NavigationLink("Settings", { value: "/settings" })`, `router.push(path)`, `router.replace(path)` or `router.back()`. The Vite plugin generates `src/stackui-env.d.ts`, so a path that does not exist is a type error.

Pages below the current one stay alive. Going back restores their state and scroll position.

Each tab of a `TabView` keeps its own pages, so it opens where you left it. A tap on the selected tab goes back to its first page, and then to the top.

Without routes, each tab has content. To read or change the open tab, bind the selection to the `value` of the tabs:

```ts
TabView(
  { selection: this.$.page },
  Tab("Home", { systemImage: Symbol.House, value: Page.Home }, () => new Home()),
  Tab("Settings", { systemImage: Symbol.Gear, value: Page.Settings }, () => new Settings()),
)
```

## Home screen

The Vite plugin makes each app ready for the home screen, without settings. It adds the manifest, the icon, launch images, the `<meta>` tags and, in a build, a service worker. So `index.html` only needs a title, which is also the name of the app:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Todos</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

- **Icon**: put a square PNG of 1024 by 1024 pixels, without transparency, at `src/icon.png`. Keep the drawing in the middle, because iOS rounds the corners and Android can cut a circle. iOS makes its own dark version, and a light drawing on a colored background is the safest for that.
- **Status bar**: on iOS 27.3 and later, the app continues behind the status bar, so the blur of the navigation bar reaches the top of the screen. Older versions have bugs there, so they give the status bar the color of the page. iOS decides this when you add the app, so add it again after a change. Apple calls this mode deprecated. To turn it off, put `<meta name="apple-mobile-web-app-status-bar-style" content="default" />` in `index.html`.
- **Launch screen**: it has the background color of a list. If the first page of the app has another color, set `stackui({ launchBackground: { light: "#ffffff", dark: "#000000" } })`.
- **Manifest**: `stackui({ manifest: { short_name: "Todos" } })` changes or adds members.
- **Offline**: an app on the home screen starts from a cache, so it also opens without a connection. An update downloads while the app is open, and shows the next time that it starts. In a browser tab the app always comes from the network. Data that the app loads itself, and files in `public`, are not saved.

iOS reads the icon, the name and the launch images when someone adds the app. After a change to these, remove the app from the home screen and add it again. The service worker needs HTTPS.

## Animation

```ts
withAnimation(Animation.Bouncy, () => (this.isExpanded = !this.isExpanded));

If(() => this.isShown, () => new Banner().transition(Transition.move({ edge: Edge.Bottom })));
```

`Animation.EaseIn` has the default duration, and `Animation.easeIn({ duration: 0.3 })` has its own. The other curves and springs have both forms too, such as `Animation.bouncy({ duration: 0.4, extraBounce: 0.1 })`.

`.animation(Animation.Smooth)` animates every change inside a view. With reduced motion turned on, movement becomes a fade.

On mobile, a `.confirmationDialog()` is a popover that points at its view, so put it on the button that opens it. Like in SwiftUI, it hides the title unless you pass `titleVisibility: Visibility.Visible`, and it has no cancel button. A tap outside cancels, and runs the action with `ButtonRole.Cancel` if there is one.

The presets and the defaults of `Animation.spring()` have the same values as in SwiftUI. Mobile pages, sheets and alerts use the springs of iOS.

On mobile, a page that you open in a `NavigationStack` gets a back button. Like on iOS 26, it shows only an arrow. When you scroll, the bar gets the even blur and thin line of iOS 27. Screen readers also read the title of the previous page.

## Look

The floating bars and dialogs share a few CSS variables, which you can change in your own stylesheet:

```css
:root {
  --sui-glass: rgb(245 245 247 / 0.55);
  --sui-glass-filter: saturate(2.2) blur(16px);
}
```

Like an iOS app, the page does not zoom with two fingers or a double tap. The zoom of a desktop browser still works. On an iPhone or iPad, the text follows the text size in the settings of the device, except for a font with a size in points: `Font.system({ size: 20 })`.

On an iPhone or iPad, Safari draws `Toggle`, `Slider` and `ColorPicker` itself, with the look of the installed iOS version. `Picker`, `DatePicker` and `ColorPicker` open the menu, calendar and color picker of the device. Other mobile browsers show copies of the iOS controls.

## Differences from SwiftUI

- `Image({ systemName })` uses [Lucide](https://lucide.dev) icons through the `Symbol` enum, because SF Symbols is only licensed for Apple platforms.
- Apple devices show San Francisco. Apple does not allow it elsewhere, so other systems show [Pretendard](https://github.com/orioncactus/pretendard), with the letter spacing, capital height and line height of San Francisco. The package includes the font (292 kB, SIL Open Font License), and an Apple device does not download it. Set `--sui-font` to use another font.
- Built-in views are functions, `Text("a")`, and your own components need `new`. JavaScript cannot call a class without it.
- Not included: grids, your own gestures, general-purpose popovers and server rendering.

## License

MIT. The bundled Pretendard font is under the SIL Open Font License, see `src/fonts/LICENSE.txt`.
