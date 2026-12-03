import { create } from "zustand";

import {
  DEFAULT_FONT_PRESET,
  isFontPresetId,
  type FontPresetId,
} from "../lib/fonts";
import { readPref } from "../lib/prefs";
import type { Category, DocMeta, LineEnding, ScratchDoc } from "../lib/types";

/**
 * 只放元数据。文档正文永远不进这里（PROMPT §3.1）。
 */
export type ThemeMode =
  | "system"
  | "light"
  | "dark"
  | "green"
  | "sepia"
  | "mist"
  | "rose"
  | "charcoal"
  | "midnight";
export type TabKind = "temp" | "library";
export type DialogName =
  | "none"
  | "save"
  | "import"
  | "settings"
  | "versions"
  | "quickopen";
export type SettingsSection =
  | "general"
  | "ai"
  | "usage"
  | "editor"
  | "library"
  | "shortcuts"
  | "guide";

export interface TabMeta {
  id: string;
  kind: TabKind;
  title: string;
  dirty: boolean;
  /** 临时文档的来源文件名（含扩展名），用于语言识别与保存预填。 */
  filename?: string;
  /** 入库后的文档 id。 */
  docId?: string;
  encoding: string;
  hasBom: boolean;
  lineEnding: LineEnding;
  sizeBytes: number;
  /** 命中读取上限，只能按纯文本档打开。 */
  truncated: boolean;
  /** 从磁盘打开的临时文件：原始路径。 */
  path?: string;
  /** 临时文件来源：new = + 新建，file = 从磁盘打开。 */
  scratchSource?: "new" | "file";
  /** 打开/保存时记下的文件 mtime（毫秒），用于外部修改检测。 */
  diskMtime?: number;
  /** 磁盘上的文件已被外部修改，编辑器里是副本。 */
  external?: boolean;
  /** 磁盘上的文件已被删除，编辑器里是最后一份副本。 */
  missing?: boolean;
  /** "__plain" 或语言名；空表示自动识别。 */
  languageOverride?: string;
  languageLabel?: string;
  /** 超大文件只读打开：不建编辑器状态，正文由只读查看器按需读取。 */
  readOnlyFile?: boolean;
}

export const FONT_SIZES = Array.from({ length: 25 }, (_, index) => index + 8);

/** 编辑器基准字号；界面用 WebView 缩放跟随「字号」设置。 */
export const DEFAULT_FONT_SIZE = 13;

export interface TabInit {
  title: string;
  kind?: TabKind;
  filename?: string;
  docId?: string;
  encoding?: string;
  hasBom?: boolean;
  lineEnding?: LineEnding;
  sizeBytes?: number;
  truncated?: boolean;
  dirty?: boolean;
  path?: string;
  scratchSource?: "new" | "file";
  diskMtime?: number;
  missing?: boolean;
  readOnlyFile?: boolean;
}

let tabSeq = 0;

export function newTabId(): string {
  tabSeq += 1;
  return `tab-${Date.now().toString(36)}-${tabSeq}`;
}

interface AppState {
  tabs: TabMeta[];
  activeTabId: string | null;

  categories: Category[];
  docs: DocMeta[];
  /** 临时文件记录（落盘的 scratch 元数据），侧栏据此展示。 */
  scratchDocs: ScratchDoc[];
  collapsed: Record<string, boolean>;
  query: string;

  dialog: DialogName;
  settingsSection: SettingsSection;

  sidebarWidth: number;
  sidebarCollapsed: boolean;
  aiWidth: number;
  aiOpen: boolean;
  outlineWidth: number;
  /** 预览目录收起成窄轨，只留「目录」竖排标签。 */
  outlineCollapsed: boolean;

  themeMode: ThemeMode;
  fontPreset: FontPresetId;
  fontSize: number;
  lineHeight: number;
  /** "theme" 或 EDITOR_BACKGROUNDS 的 id，或 custom:#rrggbb。 */
  editorBackground: string;

  cursor: { line: number; col: number };
  docSize: number;
  /** Markdown 预览（只读渲染）；关闭即源码编辑模式。 */
  livePreview: boolean;
  /** 正文变更计数，预览靠它触发重渲染。 */
  docVersion: number;
  selectionChars: number;

  globalShortcut: string;
  closeToTray: boolean;
  aiSettingsVersion: number;

  addTab: (init: TabInit, activate?: boolean) => string;
  addRestoredTab: (id: string, init: TabInit) => void;
  updateTab: (id: string, patch: Partial<TabMeta>) => void;
  closeTab: (id: string) => void;
  setActiveTab: (id: string) => void;
  moveTab: (sourceId: string, targetId: string, position: "before" | "after") => void;
  cycleTab: (delta: number) => void;
  markDirty: (id: string, dirty?: boolean) => void;
  setLanguageOverride: (id: string, override: string | undefined) => void;
  setLineEnding: (id: string, lineEnding: LineEnding) => void;
  setLanguageLabel: (id: string, label: string) => void;

  setLibrary: (categories: Category[], docs: DocMeta[]) => void;
  setScratchDocs: (docs: ScratchDoc[]) => void;
  toggleCollapsed: (categoryId: string) => void;
  setQuery: (query: string) => void;
  openDialog: (dialog: DialogName) => void;

  setCursor: (line: number, col: number) => void;
  setDocSize: (size: number) => void;
  setSelectionChars: (chars: number) => void;
  toggleLivePreview: () => void;
  bumpDocVersion: () => void;
  setGlobalShortcut: (shortcut: string) => void;
  setCloseToTray: (enabled: boolean) => void;
  bumpAiSettings: () => void;
  setSettingsSection: (section: SettingsSection) => void;

  setSidebarWidth: (width: number) => void;
  toggleSidebar: () => void;
  setAiWidth: (width: number) => void;
  toggleAi: () => void;
  setOutlineWidth: (width: number) => void;
  toggleOutline: () => void;

  setThemeMode: (mode: ThemeMode) => void;
  setFontPreset: (preset: FontPresetId) => void;
  setFontSize: (size: number) => void;
  setLineHeight: (lineHeight: number) => void;
  setEditorBackground: (value: string) => void;
}

function makeTab(init: TabInit, id: string): TabMeta {
  return {
    id,
    kind: init.kind ?? "temp",
    title: init.title,
    dirty: init.dirty ?? false,
    filename: init.filename,
    docId: init.docId,
    encoding: init.encoding ?? "UTF-8",
    hasBom: init.hasBom ?? false,
    lineEnding: init.lineEnding ?? "LF",
    sizeBytes: init.sizeBytes ?? 0,
    truncated: init.truncated ?? false,
    path: init.path,
    scratchSource: init.scratchSource,
    diskMtime: init.diskMtime,
    missing: init.missing,
    readOnlyFile: init.readOnlyFile,
  };
}

export const useAppStore = create<AppState>((set, get) => ({
  tabs: [],
  activeTabId: null,

  categories: [],
  docs: [],
  scratchDocs: [],
  collapsed: {},
  query: "",

  dialog: "none",
  settingsSection: "general",

  sidebarWidth: clamp(readPref("sidebarWidth", 240), 190, 420),
  // V2：新默认改为收起；换 key 让旧版本存下的展开状态不覆盖新默认。
  sidebarCollapsed: readPref("sidebarCollapsedV2", true),
  aiWidth: clamp(readPref("aiWidth", 356), 300, 560),
  aiOpen: false,
  outlineWidth: clamp(readPref("outlineWidth", 260), 180, 420),
  outlineCollapsed: readPref("outlineCollapsed", false),

  themeMode: readPref<ThemeMode>("themeMode", "system"),
  fontPreset: (() => {
    const stored = readPref<string>("fontPreset", DEFAULT_FONT_PRESET);
    return isFontPresetId(stored) ? stored : DEFAULT_FONT_PRESET;
  })(),
  fontSize: clamp(readPref("fontSize", DEFAULT_FONT_SIZE), 8, 32),
  lineHeight: readPref("lineHeight", 1.7),
  editorBackground: readPref("editorBackground", "theme"),

  cursor: { line: 1, col: 1 },
  docSize: 0,
  livePreview: readPref("livePreview", true),
  docVersion: 0,
  selectionChars: 0,

  globalShortcut: readPref("globalShortcut", "Ctrl+Alt+N"),
  closeToTray: readPref("closeToTray", true),
  aiSettingsVersion: 0,

  addTab: (init, activate = true) => {
    const id = newTabId();
    const tab = makeTab(init, id);
    set((s) => ({ tabs: [...s.tabs, tab], activeTabId: activate ? id : s.activeTabId }));
    return id;
  },

  addRestoredTab: (id, init) => {
    set((s) => {
      if (s.tabs.some((tab) => tab.id === id)) return s;
      return {
        tabs: [...s.tabs, makeTab(init, id)],
        activeTabId: s.activeTabId ?? id,
      };
    });
  },

  updateTab: (id, patch) =>
    set((s) => ({ tabs: s.tabs.map((tab) => (tab.id === id ? { ...tab, ...patch } : tab)) })),

  closeTab: (id) => {
    set((s) => {
      const index = s.tabs.findIndex((t) => t.id === id);
      if (index === -1) return s;

      const tabs = s.tabs.filter((t) => t.id !== id);
      if (tabs.length === 0) {
        return {
          tabs: [],
          activeTabId: null,
          docSize: 0,
          cursor: { line: 1, col: 1 },
          selectionChars: 0,
        };
      }

      const activeTabId =
        s.activeTabId === id ? tabs[Math.min(index, tabs.length - 1)].id : s.activeTabId;
      return { tabs, activeTabId };
    });
  },

  setActiveTab: (id) => set({ activeTabId: id }),

  moveTab: (sourceId, targetId, position) =>
    set((s) => {
      const fromIndex = s.tabs.findIndex((tab) => tab.id === sourceId);
      if (fromIndex === -1 || sourceId === targetId) return s;
      const tabs = s.tabs.filter((tab) => tab.id !== sourceId);
      const targetIndex = tabs.findIndex((tab) => tab.id === targetId);
      if (targetIndex === -1) return s;
      tabs.splice(targetIndex + (position === "after" ? 1 : 0), 0, s.tabs[fromIndex]);
      return { tabs };
    }),

  cycleTab: (delta) => {
    const { tabs, activeTabId } = get();
    if (tabs.length < 2) return;
    const index = tabs.findIndex((tab) => tab.id === activeTabId);
    if (index === -1) return;
    const next = (index + delta + tabs.length) % tabs.length;
    set({ activeTabId: tabs[next].id });
  },

  markDirty: (id, dirty = true) => {
    set((s) => {
      const tab = s.tabs.find((t) => t.id === id);
      if (!tab || tab.dirty === dirty) return s;
      return { tabs: s.tabs.map((t) => (t.id === id ? { ...t, dirty } : t)) };
    });
  },

  setLanguageOverride: (id, override) =>
    set((s) => ({
      tabs: s.tabs.map((tab) => (tab.id === id ? { ...tab, languageOverride: override } : tab)),
    })),

  setLineEnding: (id, lineEnding) =>
    set((s) => ({
      tabs: s.tabs.map((tab) =>
        tab.id === id && tab.lineEnding !== lineEnding
          ? { ...tab, lineEnding, dirty: true }
          : tab,
      ),
    })),

  setLanguageLabel: (id, label) => {
    set((s) => {
      const tab = s.tabs.find((t) => t.id === id);
      if (!tab || tab.languageLabel === label) return s;
      return { tabs: s.tabs.map((t) => (t.id === id ? { ...t, languageLabel: label } : t)) };
    });
  },

  setLibrary: (categories, docs) => set({ categories, docs }),
  setScratchDocs: (scratchDocs) => set({ scratchDocs }),
  toggleCollapsed: (categoryId) =>
    set((s) => ({ collapsed: { ...s.collapsed, [categoryId]: !s.collapsed[categoryId] } })),
  setQuery: (query) => set({ query }),
  openDialog: (dialog) => set({ dialog }),

  setCursor: (line, col) => set({ cursor: { line, col } }),
  setDocSize: (docSize) => set({ docSize }),
  setSelectionChars: (selectionChars) => set({ selectionChars }),
  toggleLivePreview: () => set((s) => ({ livePreview: !s.livePreview })),
  bumpDocVersion: () => set((s) => ({ docVersion: s.docVersion + 1 })),
  setGlobalShortcut: (globalShortcut) => set({ globalShortcut }),
  setCloseToTray: (closeToTray) => set({ closeToTray }),
  bumpAiSettings: () => set((s) => ({ aiSettingsVersion: s.aiSettingsVersion + 1 })),
  setSettingsSection: (settingsSection) => set({ settingsSection }),

  setSidebarWidth: (width) => set({ sidebarWidth: clamp(width, 190, 420) }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setAiWidth: (width) => set({ aiWidth: clamp(width, 300, 560) }),

  toggleAi: () => set((s) => ({ aiOpen: !s.aiOpen })),

  setOutlineWidth: (width) => set({ outlineWidth: clamp(width, 180, 420) }),
  toggleOutline: () => set((s) => ({ outlineCollapsed: !s.outlineCollapsed })),

  setThemeMode: (themeMode) => set({ themeMode }),
  setFontPreset: (fontPreset) => set({ fontPreset }),
  setFontSize: (size) => set({ fontSize: clamp(size, 8, 32) }),
  setLineHeight: (lineHeight) =>
    set({ lineHeight: Math.max(1.2, Math.min(2.2, Math.round(lineHeight * 100) / 100)) }),
  setEditorBackground: (editorBackground) => set({ editorBackground }),
}));

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}
