import {
  Alignment,
  Axis,
  Capsule,
  Circle,
  Color,
  Component,
  Divider,
  Edge,
  Font,
  HStack,
  HorizontalAlignment,
  LinearGradient,
  RoundedRectangle,
  ScrollView,
  Spacer,
  Text,
  TitleDisplayMode,
  UnitPoint,
  VStack,
  type View,
  ViewModifier,
  ZStack,
} from "stackui";

class Card extends ViewModifier {
  body(content: View) {
    return content
      .padding()
      .frame({ maxWidth: Infinity, alignment: Alignment.Leading })
      .background(Color.SecondaryBackground)
      .cornerRadius(12);
  }
}

export default class LayoutPage extends Component {
  get body() {
    return ScrollView(
      VStack(
        { alignment: HorizontalAlignment.Leading, spacing: 20 },

        VStack(
          { alignment: HorizontalAlignment.Leading, spacing: 4 },
          Text("Large title").font(Font.LargeTitle).bold(),
          Text("Title").font(Font.Title),
          Text("Headline").font(Font.Headline),
          Text("Body with ", Text("bold").bold(), " and ", Text("colored").foregroundStyle(Color.Pink), " parts"),
          Text("Footnote").font(Font.Footnote).foregroundStyle(Color.Secondary),
        ).modifier(new Card()),

        HStack(Text("Leading"), Spacer(), Text("Trailing").foregroundStyle(Color.Secondary)).modifier(new Card()),

        HStack(
          { spacing: 12 },
          Text("Equal")
            .padding()
            .frame({ maxWidth: Infinity })
            .background(Color.Teal.opacity(0.2), { in: RoundedRectangle({ cornerRadius: 10 }) }),
          Divider(),
          Text("width")
            .padding()
            .frame({ maxWidth: Infinity })
            .background(Color.Indigo.opacity(0.2), { in: RoundedRectangle({ cornerRadius: 10 }) }),
        ),

        // the order matters: each modifier wraps the view before it
        HStack(
          { spacing: 16 },
          Text("Padding first").padding(10).background(Color.Orange.opacity(0.3)),
          Text("Background first").background(Color.Orange.opacity(0.3)).padding(10),
        ),

        ZStack(
          { alignment: Alignment.BottomLeading },
          RoundedRectangle({ cornerRadius: 16 }).fill(
            new LinearGradient({ colors: [Color.Purple, Color.Pink], endPoint: UnitPoint.BottomTrailing }),
          ),
          Text("ZStack").font(Font.Title2).bold().foregroundStyle(Color.White).padding(),
        )
          .frame({ height: 140 })
          .shadow({ radius: 8, y: 4 }),

        ScrollView(
          Axis.Horizontal,
          { showsIndicators: false },
          HStack(
            { spacing: 12 },
            [Color.Red, Color.Orange, Color.Yellow, Color.Green, Color.Mint, Color.Blue, Color.Purple].map((color) =>
              Circle().fill(color).frame({ width: 64, height: 64 }),
            ),
          ),
        ),

        Text("New")
          .font(Font.Caption.bold())
          .foregroundStyle(Color.White)
          .padding(Edge.Horizontal, 10)
          .padding(Edge.Vertical, 4)
          .background(Color.Red, { in: Capsule() }),
      ).padding(),
    )
      .navigationTitle("Text and layout")
      .navigationBarTitleDisplayMode(TitleDisplayMode.Inline);
  }
}
