import { Component, type LayoutContext, NavigationStack, Symbol, Tab, TabView } from "stackui";
import { todos } from "../todos.ts";

export default class Layout extends Component {
  constructor(readonly context: LayoutContext) {
    super();
  }

  get body() {
    return TabView(
      NavigationStack(this.context.content),
      Tab("Todos", Symbol.CheckmarkCircle, "/").badge(() => todos.open.length),
      Tab("Components", Symbol.Grid, "/components"),
      Tab("Settings", Symbol.Gear, "/settings"),
    );
  }
}
