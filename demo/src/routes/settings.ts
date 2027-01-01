import { ColorScheme, Component, Form, Picker, PickerStyle, Section, Text, Toggle } from "stackui";
import { Accent, settings } from "../settings.ts";

export default class SettingsPage extends Component {
  get body() {
    return Form(
      Section(
        "Appearance",
        Picker(
          "Color scheme",
          { selection: settings.$.colorScheme },
          Text("System").tag(null),
          Text("Light").tag(ColorScheme.Light),
          Text("Dark").tag(ColorScheme.Dark),
        ).pickerStyle(PickerStyle.Segmented),
        Picker(
          "Accent color",
          { selection: settings.$.accent },
          Text("Blue").tag(Accent.Blue),
          Text("Purple").tag(Accent.Purple),
          Text("Orange").tag(Accent.Orange),
        ),
      ),
      Section(
        { header: "Todos", footer: "Settings stay on this device." },
        Toggle("Show completed todos", { isOn: settings.$.showsCompleted }),
      ),
    ).navigationTitle("Settings");
  }
}
