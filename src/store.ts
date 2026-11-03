import { create } from "zustand";
type Filter = "all" | "messenger" | "zalo";
interface UIState {
  selected: string | null;
  filter: Filter;
  query: string;
  select: (id: string | null) => void;
  setFilter: (filter: Filter) => void;
  setQuery: (query: string) => void;
}
export const useUI = create<UIState>((set) => ({
  selected: null,
  filter: "all",
  query: "",
  select: (selected) => set({ selected }),
  setFilter: (filter) => set({ filter }),
  setQuery: (query) => set({ query }),
}));
