import {
  Button,
  ButtonRole,
  Component,
  DismissKey,
  Environment,
  Form,
  NavigationStack,
  Picker,
  PickerStyle,
  Section,
  State,
  SubmitLabel,
  Text,
  TextField,
  TitleDisplayMode,
  ToolbarItem,
  ToolbarItemPlacement,
  withAnimation,
} from "stackui";
import { Priority, todos } from "./todos.ts";

export class NewTodo extends Component {
  @State accessor title = "";
  @State accessor priority = Priority.Medium;
  @State accessor isFocused = true;
  @Environment(DismissKey) accessor dismiss!: () => void;

  get body() {
    return NavigationStack(
      Form(
        Section(
          TextField("Title", { text: this.$.title })
            .focused(this.$.isFocused)
            .submitLabel(SubmitLabel.Done)
            .onSubmit(() => this.save()),
        ),
        Section(
          "Priority",
          Picker(
            "Priority",
            { selection: this.$.priority },
            Object.values(Priority).map((value) => Text(value).tag(value)),
          ).pickerStyle(PickerStyle.Segmented),
        ),
      )
        .navigationTitle("New todo")
        .navigationBarTitleDisplayMode(TitleDisplayMode.Inline)
        .toolbar(
          ToolbarItem(
            { placement: ToolbarItemPlacement.CancellationAction },
            Button("Cancel", { role: ButtonRole.Cancel }, () => this.dismiss()),
          ),
          ToolbarItem(
            { placement: ToolbarItemPlacement.ConfirmationAction },
            Button("Add", () => this.save())
              .bold()
              .disabled(() => !this.title.trim()),
          ),
        ),
    );
  }

  private save(): void {
    const title = this.title.trim();
    if (!title) return;
    withAnimation(() => todos.add(title, this.priority));
    this.dismiss();
  }
}
