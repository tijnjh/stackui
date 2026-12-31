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
        Button("Destructive", ButtonRole.Destructive, () => {}),
      ),

      Section(
        "Text fields",
        TextField("Name", this.$.name),
        SecureField("Password", this.$.password),
        Text(() => `Hello, ${this.name || "stranger"}`).foregroundStyle(Color.Secondary),
      ),

      Section(
        "Values",
        Toggle("Notifications", this.$.isOn),
        Slider(this.$.volume).accessibilityLabel("Volume"),
        ProgressView(() => this.volume),
        Stepper(() => `Guests: ${this.guests}`, this.$.guests, { in: [1, 8] }),
        DatePicker("Date", this.$.date),
        ColorPicker("Color", this.$.color),
        Picker(
          "Size",
          this.$.size,
          ["S", "M", "L"].map((value) => Text(value).tag(value)),
        ),
        Picker(
          "Size",
          this.$.size,
          ["S", "M", "L"].map((value) => Text(value).tag(value)),
        ).pickerStyle(PickerStyle.Segmented),
        HStack(ProgressView(), Text("Loading").foregroundStyle(Color.Secondary)),
      ),

      Section(
        "Device",
        ShareLink("Share this page", new URL(location.href), { subject: "StackUI" }),
        PhotosPicker("Choose a photo", this.$.photo, { matching: PHPickerFilter.Images }),
        If(
          () => this.photo,
          () => Image(() => this.photo!, "The photo that you chose").resizable().scaledToFit().frame({ height: 200 }),
        ),
      ),
    )
      .navigationTitle("Controls")
      .alert("Delete this file?", this.$.isAlertShown, {
        message: "You cannot get it back.",
        actions: () => [Button("Cancel", ButtonRole.Cancel), Button("Delete", ButtonRole.Destructive)],
      });
  }
}
