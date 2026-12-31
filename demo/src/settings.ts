import { AppStorage, Color, type ColorScheme, Observable } from "stackui";

export enum Accent {
  Blue = "blue",
  Purple = "purple",
  Orange = "orange",
}

const colors = {
  [Accent.Blue]: Color.Blue,
  [Accent.Purple]: Color.Purple,
  [Accent.Orange]: Color.Orange,
};

class Settings extends Observable {
  @AppStorage("accent") accessor accent = Accent.Blue;
  @AppStorage("color-scheme") accessor colorScheme: ColorScheme | null = null;
  @AppStorage("shows-completed") accessor showsCompleted = true;

  get tint(): Color {
    return colors[this.accent];
  }
}

export const settings = new Settings();
