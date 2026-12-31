export enum Edge {
  Top = "top",
  Bottom = "bottom",
  Leading = "leading",
  Trailing = "trailing",
  Horizontal = "horizontal",
  Vertical = "vertical",
  All = "all",
}

export enum Axis {
  Horizontal = "horizontal",
  Vertical = "vertical",
}

export enum HorizontalAlignment {
  Leading = "flex-start",
  Center = "center",
  Trailing = "flex-end",
}

export enum VerticalAlignment {
  Top = "flex-start",
  Center = "center",
  Bottom = "flex-end",
  FirstTextBaseline = "first baseline",
  LastTextBaseline = "last baseline",
}

export enum Alignment {
  TopLeading = "flex-start flex-start",
  Top = "flex-start center",
  TopTrailing = "flex-start flex-end",
  Leading = "center flex-start",
  Center = "center center",
  Trailing = "center flex-end",
  BottomLeading = "flex-end flex-start",
  Bottom = "flex-end center",
  BottomTrailing = "flex-end flex-end",
}

export enum TextAlignment {
  Leading = "start",
  Center = "center",
  Trailing = "end",
}

export enum TextCase {
  Uppercase = "uppercase",
  Lowercase = "lowercase",
}

export enum FontWeight {
  UltraLight = 100,
  Thin = 200,
  Light = 300,
  Regular = 400,
  Medium = 500,
  Semibold = 600,
  Bold = 700,
  Heavy = 800,
  Black = 900,
}

export enum FontDesign {
  Default = "default",
  Rounded = "rounded",
  Serif = "serif",
  Monospaced = "monospaced",
}

export enum ContentMode {
  Fit = "contain",
  Fill = "cover",
}

export enum ColorScheme {
  Light = "light",
  Dark = "dark",
}

export enum Material {
  UltraThin = "ultra-thin",
  Thin = "thin",
  Regular = "regular",
  Thick = "thick",
}

export enum ButtonRole {
  Destructive = "destructive",
  Cancel = "cancel",
}

export enum ButtonStyle {
  Automatic = "automatic",
  Plain = "plain",
  Borderless = "borderless",
  Bordered = "bordered",
  BorderedProminent = "bordered-prominent",
}

export enum ButtonBorderShape {
  /** a capsule */
  Automatic = "automatic",
  RoundedRectangle = "rounded-rectangle",
  Capsule = "capsule",
  Circle = "circle",
}

export enum ControlSize {
  Mini = "mini",
  Small = "small",
  Regular = "regular",
  Large = "large",
}

export enum TextFieldStyle {
  Automatic = "automatic",
  Plain = "plain",
  RoundedBorder = "rounded-border",
}

export enum PickerStyle {
  Automatic = "automatic",
  Menu = "menu",
  Segmented = "segmented",
}

export enum ListStyle {
  Automatic = "automatic",
  InsetGrouped = "inset-grouped",
  Plain = "plain",
}

export enum DatePickerComponents {
  Date = "date",
  HourAndMinute = "time",
  DateAndTime = "datetime-local",
}

/** What a `PhotosPicker` shows. */
export enum PHPickerFilter {
  Images = "image/*",
  Videos = "video/*",
}

export enum KeyboardType {
  Default = "text",
  NumberPad = "numeric",
  DecimalPad = "decimal",
  PhonePad = "tel",
  EmailAddress = "email",
  URL = "url",
}

export enum SubmitLabel {
  Done = "done",
  Go = "go",
  Next = "next",
  Return = "enter",
  Search = "search",
  Send = "send",
}

export enum TextContentType {
  Name = "name",
  EmailAddress = "email",
  Username = "username",
  Password = "current-password",
  NewPassword = "new-password",
  OneTimeCode = "one-time-code",
  TelephoneNumber = "tel",
  PostalCode = "postal-code",
}

export enum TitleDisplayMode {
  Automatic = "automatic",
  Inline = "inline",
  Large = "large",
}

export enum ToolbarItemPlacement {
  Automatic = "trailing",
  TopBarLeading = "leading",
  TopBarTrailing = "trailing",
  Principal = "principal",
  CancellationAction = "cancellation",
  ConfirmationAction = "confirmation",
}

export enum PresentationDetent {
  Medium = "medium",
  Large = "large",
}

export enum Visibility {
  Automatic = "automatic",
  Visible = "visible",
  Hidden = "hidden",
}

export enum SymbolVariant {
  None = "none",
  Fill = "fill",
}

export enum AccessibilityTraits {
  IsButton = "button",
  IsHeader = "heading",
  IsImage = "img",
  IsLink = "link",
}
