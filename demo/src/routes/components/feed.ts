import {
  Button,
  ButtonStyle,
  Color,
  Component,
  Font,
  ForEach,
  HorizontalAlignment,
  Label,
  List,
  State,
  Symbol,
  Text,
  VStack,
} from "stackui";

interface Post {
  id: number;
  body: string;
}

const sentences = [
  "Only the rows near the screen exist.",
  "The others are a gap with their height, or an estimate of it.",
  "A row that comes back still has its state, so a like stays.",
  "The next posts load before you reach the end.",
];

/** Stands in for a server. */
const load = (from: number): Post[] =>
  Array.from({ length: 50 }, (_, index) => {
    const id = from + index;
    return { id, body: sentences.slice(0, 1 + ((id * 7) % sentences.length)).join(" ") };
  });

export default class FeedPage extends Component {
  @State accessor posts = load(1);

  private loadAfter(post: Post) {
    if (post === this.posts.at(-1)) this.posts = [...this.posts, ...load(post.id + 1)];
  }

  get body() {
    return List(
      ForEach(
        () => this.posts,
        (post) => new PostRow(post).onAppear(() => this.loadAfter(post)),
      ),
    ).navigationTitle("Endless feed");
  }
}

class PostRow extends Component {
  @State accessor isLiked = false;

  constructor(readonly post: Post) {
    super();
  }

  get body() {
    return VStack(
      { alignment: HorizontalAlignment.Leading, spacing: 6 },
      Text(`Post ${this.post.id}`).font(Font.Headline),
      Text(this.post.body).foregroundStyle(Color.Secondary),
      Button(
        Label(() => (this.isLiked ? "Liked" : "Like"), { systemImage: Symbol.Heart }),
        () => (this.isLiked = !this.isLiked),
      )
        .buttonStyle(ButtonStyle.Borderless)
        .tint(() => (this.isLiked ? Color.Pink : Color.Gray)),
    );
  }
}
