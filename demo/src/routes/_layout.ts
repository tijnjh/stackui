import { Component, type LayoutContext, NavigationStack, Symbol, Tab, TabView } from "stackui";
import { todos } from "../todos.ts";

export default class Layout extends Component {
  constructor(readonly context: LayoutContext) {
    super();
  }

  get body() {
    return TabView(
      NavigationStack(this.context.content),
      Tab("Todos", { systemImage: Symbol.CheckmarkCircle, value: "/" }).badge(() => todos.open.length),
      Tab("Components", { systemImage: Symbol.Grid, value: "/components" }),
      Tab("Settings", { systemImage: Symbol.Gear, value: "/settings" }),
    );
  }
}
