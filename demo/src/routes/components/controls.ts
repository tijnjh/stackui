import {
  Button,
  ButtonBorderShape,
  ButtonRole,
  ButtonStyle,
  Color,
  ColorPicker,
  Component,
  ControlSize,
  DatePicker,
  DatePickerComponents,
  Form,
  HStack,
  If,
  Image,
  PHPickerFilter,
  PhotosPicker,
  Picker,
  PickerStyle,
  ProgressView,
  Section,
  SecureField,
  ShareLink,
  Slider,
  State,
  Stepper,
  Text,
  TextField,
  Toggle,
  VStack,
} from "stackui";

export default class ControlsPage extends Component {
  @State accessor name = "";
  @State accessor password = "";
  @State accessor isOn = true;
  @State accessor volume = 0.4;
  @State accessor guests = 2;
  @State accessor date = new Date();
  @State accessor color = Color.Blue;
  @State accessor size = "M";
  @State accessor photo: File | null = null;
  @State accessor isAlertShown = false;

  get body() {
    return Form(
      Section(
        "Buttons",
        HStack(
          { spacing: 10 },
          Button("Prominent", () => (this.isAlertShown = true)).buttonStyle(ButtonStyle.BorderedProminent),
          Button("Bordered", () => {}).buttonStyle(ButtonStyle.Bordered),
          Button("Plain", () => {}),
        ),
        VStack(
          Button(Text("Large").frame({ maxWidth: Infinity }), () => {}).buttonStyle(ButtonStyle.BorderedProminent),
          Button(Text("Disabled").frame({ maxWidth: Infinity }), () => {})
            .buttonStyle(ButtonStyle.BorderedProminent)
            .disabled(),
        )
          .controlSize(ControlSize.Large)
          .buttonBorderShape(ButtonBorderShape.Capsule),
        Button("Destructive", { role: ButtonRole.Destructive }, () => {}),
      ),

      Section(
        "Text fields",
        TextField("Name", { text: this.$.name }),
        SecureField("Password", { text: this.$.password }),
        Text(() => `Hello, ${this.name || "stranger"}`).foregroundStyle(Color.Secondary),
      ),

      Section(
        "Values",
        Toggle("Notifications", { isOn: this.$.isOn }),
        Slider({ value: this.$.volume }).accessibilityLabel("Volume"),
        ProgressView({ value: () => this.volume }),
        Stepper(() => `Guests: ${this.guests}`, { value: this.$.guests, in: [1, 8] }),
        DatePicker("Date", { selection: this.$.date, displayedComponents: DatePickerComponents.Date }),
        ColorPicker("Color", { selection: this.$.color }),
        Picker(
          "Size",
          { selection: this.$.size },
          ["S", "M", "L"].map((value) => Text(value).tag(value)),
        ),
        Picker(
          "Size",
          { selection: this.$.size },
          ["S", "M", "L"].map((value) => Text(value).tag(value)),
        ).pickerStyle(PickerStyle.Segmented),
        HStack(ProgressView(), Text("Loading").foregroundStyle(Color.Secondary)),
      ),

      Section(
        "Device",
        ShareLink("Share this page", { item: new URL(location.href), subject: "StackUI" }),
        PhotosPicker("Choose a photo", { selection: this.$.photo, matching: PHPickerFilter.Images }),
        If(
          () => this.photo,
          () =>
            Image(() => this.photo!, { label: "The photo that you chose" })
              .resizable()
              .scaledToFit()
              .frame({ height: 200 }),
        ),
      ),
    )
      .navigationTitle("Controls")
      .alert("Delete this file?", { isPresented: this.$.isAlertShown, message: "You cannot get it back." }, () => [
        Button("Cancel", { role: ButtonRole.Cancel }),
        Button("Delete", { role: ButtonRole.Destructive }),
      ]);
  }
}
