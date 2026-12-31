import { Component, Label, List, NavigationLink, Section, Symbol } from "stackui";

export default class ComponentsPage extends Component {
  get body() {
    return List(
      Section(
        NavigationLink(Label("Text and layout", Symbol.List), "/components/layout"),
        NavigationLink(Label("Controls", Symbol.Filter), "/components/controls"),
        NavigationLink(Label("Animation", Symbol.Sparkles), "/components/animation"),
        NavigationLink(Label("Endless feed", Symbol.Heart), "/components/feed"),
      ),
    ).navigationTitle("Components");
  }
}
