import {
  App, Button, Component, Edge, ForEach, HStack, HorizontalAlignment, If, LazyHStack, Label, LazyVStack, List, NavigationLink, NavigationStack,
  Observable, ScrollView, Section, State, Symbol, Text, TextField, VStack, Axis, type View, withAnimation,
} from "../../src/index.ts";
import type { Platform } from "../../src/platform.ts";

export interface Post {
  id: number;
  /** Lines of text, so rows have different heights. */
  lines: number;
}

/** The same heights each time, and not in a pattern that an average would get right. */
export const makePosts = (count: number, from = 0): Post[] =>
  Array.from({ length: count }, (_, index) => ({ id: from + index, lines: 1 + ((from + index) * 7919) % 6 }));

export class Feed extends Observable {
  @State accessor posts: Post[] = [];
  @State accessor query = "";
  @State accessor isExtraShown = false;
  refreshed = 0;
  readonly appeared: number[] = [];
  readonly disappeared: number[] = [];

  get matching(): Post[] {
    return this.query ? this.posts.filter(({ id }) => String(id).includes(this.query)) : this.posts;
  }

  remove(id: number): void {
    this.posts = this.posts.filter((post) => post.id !== id);
  }
}

class Likes extends Component {
  @State accessor count = 0;

  get body() {
    return Button(() => `Likes ${this.count}`, () => this.count++);
  }
}

class PostRow extends Component {
  @State accessor isOpen = false;
  @State accessor note = "";

  constructor(readonly feed: Feed, readonly post: Post) {
    super();
  }

  get body() {
    const { id, lines } = this.post;
    return VStack(
      { alignment: HorizontalAlignment.Leading },
      Text(`Post ${id}`),
      Text(Array(lines).fill("line").join("\n")).element((el) => (el.style.whiteSpace = "pre")),
      HStack(
        // made in body, so they are not part of what the ForEach made
        new Likes(),
        Button("Open", () => (this.isOpen = !this.isOpen)),
      ),
      If(() => this.isOpen, () => VStack(Text("Details"), new Likes())),
      TextField("Note", { text: this.$.note }),
    )
      .onAppear(() => this.feed.appeared.push(id))
      .onDisappear(() => this.feed.disappeared.push(id));
  }
}

const rows = (feed: Feed) =>
  ForEach(
    () => feed.matching,
    (post) =>
      new PostRow(feed, post)
        .element((el) => (el.dataset.post = String(post.id)))
        .swipeActions(Button("Delete", () => feed.remove(post.id)))
        .swipeActions({ edge: Edge.Leading }, Button("Pin", () => {})),
  );

export const views: Record<string, (feed: Feed) => View> = {
  list: (feed) => List(rows(feed)),
  form: (feed) => List(Section("Posts", rows(feed)), Section("About", Text("The end"))),
  sections: (feed) =>
    List(
      ForEach(
        () => Array.from({ length: 20 }, (_, index) => index),
        { id: (index) => index },
        (index) => Section(`Section ${index}`, ForEach(() => feed.matching.filter(({ id }) => id % 20 === index), ({ id }) => Text(`Post ${id}`))),
      ),
    ),
  labels: (feed) =>
    List(
      Text("Before"),
      ForEach(() => feed.matching, ({ id, lines }) => (lines % 2 ? NavigationLink(Label(`Post ${id}`, { systemImage: Symbol.List }), { value: "/" }) : Text(`Post ${id}`))),
      Text("After"),
    ),
  stack: (feed) => ScrollView(VStack(Text("Header"), LazyVStack({ spacing: 12 }, rows(feed)).padding())),
  horizontal: (feed) =>
    ScrollView(
      Axis.Horizontal,
      LazyHStack(
        { spacing: 10 },
        ForEach(() => feed.matching, ({ id, lines }) => Text(`Post ${id}`).frame({ width: 60 + lines * 20, height: 80 })),
      ),
    ),
  endless: (feed) =>
    List(
      ForEach(
        () => feed.posts,
        (post) =>
          Text(`Post ${post.id}`).onAppear(() => {
            if (post === feed.posts.at(-1)) feed.posts = [...feed.posts, ...makePosts(20, post.id + 1)];
          }),
      ),
    ),
  app: (feed) =>
    NavigationStack(
      List(rows(feed))
        .navigationTitle("Feed")
        .searchable({ text: feed.$.query })
        .refreshable(async () => void feed.refreshed++),
    ),
};

export function mount(name: string, posts: Post[], platform: Platform = "mobile"): { feed: Feed; unmount: () => void } {
  const feed = new Feed();
  feed.posts = posts;
  return { feed, unmount: App(views[name]!(feed), { platform }).mount("#app") };
}

export { withAnimation };
