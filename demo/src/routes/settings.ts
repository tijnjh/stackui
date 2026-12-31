import { ColorScheme, Component, Form, Picker, PickerStyle, Section, Text, Toggle } from "stackui";
import { Accent, settings } from "../settings.ts";

export default class SettingsPage extends Component {
  get body() {
    return Form(
      Section(
        "Appearance",
        Picker(
          "Color scheme",
          settings.$.colorScheme,
          Text("System").tag(null),
          Text("Light").tag(ColorScheme.Light),
          Text("Dark").tag(ColorScheme.Dark),
        ).pickerStyle(PickerStyle.Segmented),
        Picker(
          "Accent color",
          settings.$.accent,
          Text("Blue").tag(Accent.Blue),
          Text("Purple").tag(Accent.Purple),
          Text("Orange").tag(Accent.Orange),
        ),
      ),
      Section("Todos", Toggle("Show completed todos", settings.$.showsCompleted)).footer(
        "Settings stay on this device.",
      ),
    ).navigationTitle("Settings");
  }
}
