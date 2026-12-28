/**
 * What a node of a workflow may be recognised by: an icon and a colour, both chosen by a person.
 *
 * **A name, not a drawing.** The graph is kept for as long as its executions are, and read by the
 * console, by the API and by whatever draws it next: it holds the word `rocket`, and the page
 * draws it. So the names are a list, and a name out of it is refused where the graph is written,
 * rather than drawn as nothing later. An emoji draws itself, and any one is taken.
 *
 * The drawings, their themes and the words they are found by are the console's
 * (`workflow-icon-set.ts`, `workflow-icon-words.ts`), whose types hold them to this list.
 */

/** Lucide's names for them. */
export const WORKFLOW_ICONS = [
  "file-text", "pen-line", "notebook-pen", "book-open", "newspaper", "quote", "languages", "spell-check",
  "clipboard-list", "sticky-note", "signature", "paperclip", "folder",
  "code", "terminal", "bug", "git-branch", "git-merge", "git-pull-request", "database", "server", "cloud", "cpu",
  "package", "wrench", "test-tube", "webhook", "plug", "bot",
  "message-square-text", "messages-square", "mail", "send", "megaphone", "phone", "bell", "at-sign", "share-2", "rss",
  "inbox", "globe",
  "user", "users", "user-plus", "handshake", "graduation-cap", "heart", "smile", "thumbs-up", "hand", "stethoscope",
  "euro", "credit-card", "receipt", "wallet", "piggy-bank", "shopping-cart", "store", "tag", "percent", "gift",
  "truck", "briefcase",
  "search", "chart-column", "chart-line", "chart-pie", "trending-up", "table", "calculator", "filter", "gauge",
  "scale", "microscope", "binoculars",
  "image", "camera", "video", "mic", "music", "palette", "brush", "shapes", "layout-template", "wand-sparkles",
  "sparkles", "lightbulb",
  "calendar", "clock", "timer", "hourglass", "repeat", "target", "flag", "list-checks", "kanban", "map", "archive",
  "split", "circle-help", "circle-check", "triangle-alert", "siren", "shield-check", "lock", "key-round", "eye",
  "gavel", "trash-2",
  "house", "building-2", "factory", "map-pin", "plane", "car", "rocket", "trophy", "star", "zap", "flame", "leaf",
  "sun", "coffee", "utensils", "puzzle",
] as const
export type WorkflowIcon = (typeof WORKFLOW_ICONS)[number]

/** By name rather than by value: the theme says what each is, in light and in dark. */
export const WORKFLOW_COLORS = ["orange", "yellow", "green", "blue", "purple", "red", "gray"] as const
export type WorkflowColor = (typeof WORKFLOW_COLORS)[number]

/** One emoji and nothing else, whatever it is made of: a flag, a family, a skin tone. */
export const isEmoji = (text: string): boolean => /^\p{RGI_Emoji}$/v.test(text)

export const isWorkflowIcon = (text: string): boolean => WORKFLOW_ICONS.some((name) => name === text) || isEmoji(text)

export const isWorkflowColor = (text: string): text is WorkflowColor => WORKFLOW_COLORS.some((name) => name === text)
