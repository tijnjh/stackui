import {
  Angle,
  Animation,
  Button,
  ButtonStyle,
  Color,
  Component,
  Edge,
  Font,
  If,
  RoundedRectangle,
  Spacer,
  State,
  Text,
  TitleDisplayMode,
  Transition,
  VStack,
  withAnimation,
} from "stackui";

export default class AnimationPage extends Component {
  @State accessor isExpanded = false;
  @State accessor isShown = false;

  get body() {
    return VStack(
      { spacing: 24 },
      RoundedRectangle({ cornerRadius: 24 })
        .fill(() => (this.isExpanded ? Color.Pink : Color.Indigo))
        .frame(() => (this.isExpanded ? { width: 220, height: 220 } : { width: 120, height: 120 }))
        .rotationEffect(() => Angle.degrees(this.isExpanded ? 45 : 0))
        .frame({ height: 320 }),

      Button("Change with a spring", () =>
        withAnimation(Animation.Bouncy, () => (this.isExpanded = !this.isExpanded)),
      ).buttonStyle(ButtonStyle.BorderedProminent),
      Button(
        () => (this.isShown ? "Hide message" : "Show message"),
        () => withAnimation(() => (this.isShown = !this.isShown)),
      ),

      Spacer(),

      If(
        () => this.isShown,
        () =>
          Text("Moved in from the bottom")
            .font(Font.Headline)
            .padding()
            .background(Color.SecondaryBackground, { in: RoundedRectangle({ cornerRadius: 14 }) })
            .transition(Transition.move({ edge: Edge.Bottom }).combined({ with: Transition.Opacity })),
      ),
    )
      .padding()
      .navigationTitle("Animation")
      .navigationBarTitleDisplayMode(TitleDisplayMode.Inline);
  }
}
