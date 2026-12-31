import { AppStorage, Observable } from "stackui";

export enum Priority {
  Low = "Low",
  Medium = "Medium",
  High = "High",
}

export interface Todo {
  id: string;
  title: string;
  notes: string;
  priority: Priority;
  isDone: boolean;
}

const examples: Todo[] = [
  { id: "1", title: "Read the README", notes: "", priority: Priority.High, isDone: true },
  {
    id: "2",
    title: "Open a todo to see its page",
    notes: "The address changes too.",
    priority: Priority.Medium,
    isDone: false,
  },
  { id: "3", title: "Add a todo with the plus button", notes: "", priority: Priority.Low, isDone: false },
];

class TodoStore extends Observable {
  @AppStorage("todos") accessor all = examples;

  get open(): Todo[] {
    return this.all.filter((todo) => !todo.isDone);
  }

  get done(): Todo[] {
    return this.all.filter((todo) => todo.isDone);
  }

  find(id: string): Todo | undefined {
    return this.all.find((todo) => todo.id === id);
  }

  add(title: string, priority: Priority): void {
    this.all = [...this.all, { id: crypto.randomUUID(), title, notes: "", priority, isDone: false }];
  }

  save(changed: Todo): void {
    this.all = this.all.map((todo) => (todo.id === changed.id ? changed : todo));
  }

  remove(id: string): void {
    this.all = this.all.filter((todo) => todo.id !== id);
  }
}

export const todos = new TodoStore();
