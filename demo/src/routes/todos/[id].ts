import {
  Axis,
  Button,
  ButtonRole,
  Component,
  Form,
  Picker,
  type RouteContext,
  Section,
  ShareLink,
  State,
  Text,
  TextField,
  TitleDisplayMode,
  Toggle,
  ToolbarItem,
  ToolbarItemPlacement,
  Visibility,
  router,
} from "stackui";
import { Priority, type Todo, todos } from "../../todos.ts";

export default class TodoPage extends Component {
  constructor(readonly context: RouteContext<"id">) {
    super();
  }

  get body() {
    const todo = todos.find(this.context.params.id);
    return todo ? new TodoForm(todo) : Text("This todo does not exist").navigationTitle("Not found");
  }
}

class TodoForm extends Component {
  @State accessor isConfirming = false;

  constructor(readonly initial: Todo) {
    super();
  }

  // the page stays on the screen for a moment after the todo is removed
  get todo(): Todo {
    return todos.find(this.initial.id) ?? this.initial;
  }

  set todo(changed: Todo) {
    todos.save(changed);
  }

  get body() {
    const { todo } = this.$;

    return Form(
      Section(
        TextField("Title", { text: todo.binding("title") }),
        TextField("Notes", { text: todo.binding("notes"), axis: Axis.Vertical }),
      ),
      Section(
        Toggle("Done", { isOn: todo.binding("isDone") }),
        Picker(
          "Priority",
          { selection: todo.binding("priority") },
          Object.values(Priority).map((value) => Text(value).tag(value)),
        ),
      ),
      Section(
        Button("Delete todo", { role: ButtonRole.Destructive }, () => (this.isConfirming = true)).confirmationDialog(
          "Delete this todo?",
          {
            isPresented: this.$.isConfirming,
            titleVisibility: Visibility.Visible,
            message: "This cannot be undone.",
          },
          () => [Button("Delete todo", { role: ButtonRole.Destructive }, () => this.delete())],
        ),
      ),
    )
      .navigationTitle(() => this.todo.title || "Untitled")
      .navigationBarTitleDisplayMode(TitleDisplayMode.Inline)
      .toolbar(
        ToolbarItem(
          { placement: ToolbarItemPlacement.TopBarTrailing },
          ShareLink("Share", { item: () => this.todo.title }),
        ),
      );
  }

  private delete(): void {
    todos.remove(this.initial.id);
    router.back();
  }
}
