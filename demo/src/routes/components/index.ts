import { Component, Label, List, NavigationLink, Section, Symbol } from "stackui";

export default class ComponentsPage extends Component {
  get body() {
    return List(
      Section(
        NavigationLink(Label("Text and layout", { systemImage: Symbol.List }), { value: "/components/layout" }),
        NavigationLink(Label("Controls", { systemImage: Symbol.Filter }), { value: "/components/controls" }),
        NavigationLink(Label("Animation", { systemImage: Symbol.Sparkles }), { value: "/components/animation" }),
        NavigationLink(Label("Endless feed", { systemImage: Symbol.Heart }), { value: "/components/feed" }),
      ),
    ).navigationTitle("Components");
  }
}
