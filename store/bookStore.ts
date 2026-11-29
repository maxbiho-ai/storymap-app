import { create } from "zustand";
import type { BookSpec } from "@/lib/book";

interface BookState {
  /** The open book (null = closed) */
  spec: BookSpec | null;
  /** 0-based page (one photo per spread) */
  page: number;
  pickerOpen: boolean;
  openBook: (spec: BookSpec, page?: number) => void;
  closeBook: () => void;
  setPage: (page: number) => void;
  setPicker: (open: boolean) => void;
}

export const useBookStore = create<BookState>((set) => ({
  spec: null,
  page: 0,
  pickerOpen: false,
  openBook: (spec, page = 0) => set({ spec, page, pickerOpen: false }),
  closeBook: () => set({ spec: null, page: 0 }),
  setPage: (page) => set({ page }),
  setPicker: (pickerOpen) => set({ pickerOpen }),
}));
