import {
  Button,
  ButtonRole,
  Color,
  Component,
  Edge,
  Font,
  ForEach,
  HStack,
  HorizontalAlignment,
  If,
  Image,
  Label,
  List,
  NavigationLink,
  Section,
  Spacer,
  State,
  Symbol,
  Text,
  VStack,
  withAnimation,
} from "stackui";
import { NewTodo } from "../new-todo.ts";
import { settings } from "../settings.ts";
import { Priority, type Todo, todos } from "../todos.ts";

export default class Todos extends Component {
  @State accessor isAdding = false;
  @State accessor query = "";

  private matching(list: Todo[]): Todo[] {
    const query = this.query.trim().toLowerCase();
    return list.filter((todo) => todo.title.toLowerCase().includes(query));
  }

  get body() {
    return List(
      Section(
        "To do",
        If(
          () => this.matching(todos.open).length > 0,
          () =>
            ForEach(
              () => this.matching(todos.open),
              (todo) => new TodoRow(todo),
            ),
        ).else(() =>
          Text(() => (this.query ? "No results" : "Nothing left to do")).foregroundStyle(Color.Secondary),
        ),
      ),

      If(
        () => settings.showsCompleted && this.matching(todos.done).length > 0,
        () =>
          Section(
            "Completed",
            ForEach(
              () => this.matching(todos.done),
              (todo) => new TodoRow(todo),
            ),
          ),
      ),
    )
      .navigationTitle("Todos")
      .searchable({ text: this.$.query })
      // a real app loads its data here
      .refreshable(() => new Promise((done) => setTimeout(done, 1500)))
      .toolbar(
        Button(
          Image({ systemName: Symbol.Plus }),
          () => (this.isAdding = true),
        ).accessibilityLabel("Add todo"),
      )
      .sheet({ isPresented: this.$.isAdding }, () => new NewTodo());
  }
}

const priorityColors = {
  [Priority.Low]: Color.Gray,
  [Priority.Medium]: Color.Orange,
  [Priority.High]: Color.Red,
};

class TodoRow extends Component {
  constructor(readonly todo: Todo) {
    super();
  }

  get body() {
    const { id, title, priority, isDone } = this.todo;

    return HStack(
      { spacing: 12 },
      Button(
        Image({
          systemName: isDone ? Symbol.CheckmarkCircle : Symbol.Circle,
        }).font(Font.Title3),
        () => this.toggle(),
      ).accessibilityLabel(isDone ? "Mark as not done" : "Mark as done"),

      NavigationLink(
        HStack(
          VStack(
            { alignment: HorizontalAlignment.Leading, spacing: 2 },
            Text(title)
              .strikethrough(isDone)
              .foregroundStyle(isDone ? Color.Secondary : Color.Primary),
            Text(priority)
              .font(Font.Footnote)
              .foregroundStyle(priorityColors[priority]),
          ),
          Spacer(),
          Image({ systemName: Symbol.ChevronRight })
            .font(Font.Footnote)
            .foregroundStyle(Color.Tertiary),
        ),
        { value: `/todos/${id}` },
      ),
    )
      .swipeActions(
        Button(
          Label("Delete", { systemImage: Symbol.Trash }),
          { role: ButtonRole.Destructive },
          () => todos.remove(id),
        ),
      )
      .swipeActions(
        { edge: Edge.Leading },
        Button(
          Label(isDone ? "Not done" : "Done", {
            systemImage: Symbol.Checkmark,
          }),
          () => this.toggle(),
        ).tint(Color.Green),
      );
  }

  private toggle(): void {
    withAnimation(() =>
      todos.save({ ...this.todo, isDone: !this.todo.isDone }),
    );
  }
}
