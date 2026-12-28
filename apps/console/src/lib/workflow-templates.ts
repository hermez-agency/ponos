import type { WorkflowColor, WorkflowIcon, WorkflowNode } from "./types"

/* What a new workflow may start from, beside a blank one.
 *
 * Each is launched as it stands once its project is chosen, which is why a first step says what to do in both
 * cases: with what a ticket or a schedule hands it, and with nothing — launched by hand, it looks for its work in
 * the project. Every ticket is born with its type, for none to stop on that question, and every output leads
 * somewhere. Nothing here sends or publishes: a model is tried before it is read, and that is not a step to try.
 *
 * Written in English, as the rest of the console, and in French in `workflow-templates-french.ts`: a workflow
 * made from one is somebody's own text, in the language they were reading, and is translated no more. */

export interface WorkflowTemplate {
  /** In the address of the page it is opened on. */
  id: string
  name: string
  description: string
  icon: WorkflowIcon
  color: WorkflowColor
  nodes: WorkflowNode[]
  edges: { id: string; source: string; target: string; output: string }[]
}

const link = (source: string, target: string, output = "next") => ({ id: `${source}-${target}`, source, target, output })

export const WORKFLOW_TEMPLATES: readonly WorkflowTemplate[] = [
  {
    id: "review",
    name: "Write, then review",
    description: "A first draft, then a second look that corrects it and gives the final text.",
    icon: "pen-line",
    color: "blue",
    nodes: [
      {
        id: "write",
        type: "prompt",
        kind: "writing",
        icon: "pen-line",
        color: "blue",
        title: "Write the draft",
        text: `Write the text that is asked for in what this ticket was handed: keep to its subject, its readers and its length.

If nothing was handed, write a progress report on this project for somebody who does not follow it every day: what changed over the last two weeks, why it matters, and what comes next. Take the facts from the repository, its changelog and its finished tickets, and make none up.

Give the whole text, ready to be read, with nothing around it.`,
      },
      {
        id: "correct",
        type: "prompt",
        kind: "writing",
        icon: "spell-check",
        color: "green",
        title: "Review and correct",
        text: `Read the draft of the step before as a demanding editor who discovers it. Check that every fact is backed, that what matters comes first, and that each sentence is clear, correct and needed.

Give the whole corrected text, ready to use. Under it, say the three changes that matter most, and what a person should still check.`,
      },
    ],
    edges: [link("write", "correct")],
  },
  {
    id: "diagnose",
    name: "Diagnose, then fix",
    description: "Looks for the cause of a problem, fixes it when it is found, and says what is missing when it is not.",
    icon: "stethoscope",
    color: "red",
    nodes: [
      {
        id: "find",
        type: "prompt",
        kind: "diagnostic",
        icon: "stethoscope",
        color: "blue",
        title: "Find the cause",
        text: `Find the cause of the problem described in what this ticket was handed. If nothing was handed, take the most serious problem this project shows today: a red CI on its main branch, a test that fails, an error that comes back in its logs, a bug report nobody answered.

Reproduce it, follow it back to the line or the setting that causes it, and prove it with the command, the log or the test that shows it. Change nothing.

End with the problem, its cause, the proof, the fix you recommend, and how sure you are. If the cause is not proven, or if there is no problem, say so plainly.`,
      },
      {
        id: "found",
        type: "if",
        icon: "circle-help",
        text: "Was the cause found and proven, and can it be fixed in this project's code?",
      },
      {
        id: "fix",
        type: "prompt",
        kind: "code",
        icon: "wrench",
        color: "green",
        title: "Fix the cause",
        text: `Fix the cause found by the diagnosis, and nothing else. First write a test that fails because of it, then make it pass, and run the project's checks before you finish.

Say what was wrong, what you changed, and how to check it.`,
      },
      {
        id: "missing",
        type: "prompt",
        kind: "writing",
        icon: "clipboard-list",
        color: "yellow",
        title: "Say what is missing",
        text: `The cause was not proven, or it is not in this project's code. From the diagnosis, write a short note for the person who will decide: what was checked and ruled out, the likeliest leads in order, and exactly what is needed to go further (an access, a log, a way to reproduce it).

If there was no problem to begin with, say only that.`,
      },
    ],
    edges: [link("find", "found"), link("found", "fix", "yes"), link("found", "missing", "no")],
  },
  {
    id: "sort",
    name: "Sort a request",
    description: "Reads a request and sends it where it belongs: a fix, a specification, an answer or a question back.",
    icon: "inbox",
    color: "purple",
    nodes: [
      {
        id: "read",
        type: "prompt",
        kind: "writing",
        icon: "inbox",
        color: "purple",
        title: "Read the request",
        text: `Read the request this ticket was handed. If nothing was handed, take the oldest open issue of the project's repository that nobody has answered; if there is none, say so.

Sum it up in a few lines, without judging it: who asks, what they want, what they already tried, how urgent it is, and what is missing to act on it. Quote their own words where the meaning depends on them.`,
      },
      {
        id: "kind",
        type: "switch",
        icon: "split",
        text: "What does this request need?",
        outputs: [
          { id: "bug", label: "Something broken to fix" },
          { id: "change", label: "Something to add or change" },
          { id: "question", label: "A question to answer" },
        ],
      },
      {
        id: "repair",
        type: "prompt",
        kind: "code",
        icon: "bug",
        color: "red",
        title: "Fix the bug",
        text: `Fix the bug the request describes. Reproduce it first with a test that fails, correct its cause, then run the project's checks.

If you cannot reproduce it, change nothing: say what you tried, and what you would need.`,
      },
      {
        id: "specify",
        type: "prompt",
        kind: "writing",
        icon: "lightbulb",
        color: "yellow",
        title: "Specify the change",
        text: `Turn the request into a specification somebody can build from: the need, what is expected, what is out of scope, how to know it is done, and the parts of the project it touches.

Read the code to keep it realistic, and say how big the work is. Leave the code as it is.`,
      },
      {
        id: "answer",
        type: "prompt",
        kind: "writing",
        icon: "message-square-text",
        color: "blue",
        title: "Write the answer",
        text: `Answer the question, in the language and the tone of whoever asked it. Take the answer from the project's documentation and its code, give the exact steps or the exact setting, and say plainly what you could not check.

Only write the answer: sending it is left to a person.`,
      },
      {
        id: "ask",
        type: "prompt",
        kind: "writing",
        icon: "circle-help",
        color: "gray",
        title: "Ask for what is missing",
        text: `The request is not clear enough to act on, or there was none to sort. Write the short message that would settle it: what was understood, then three precise questions at most.

Only write it: sending it is left to a person.`,
      },
    ],
    edges: [
      link("read", "kind"),
      link("kind", "repair", "bug"),
      link("kind", "specify", "change"),
      link("kind", "answer", "question"),
      link("kind", "ask", "default"),
    ],
  },
  {
    id: "build",
    name: "Plan, build, document",
    description: "Takes an idea to a finished change: a plan first, then the code, then its documentation.",
    icon: "rocket",
    color: "orange",
    nodes: [
      {
        id: "plan",
        type: "prompt",
        kind: "writing",
        icon: "list-checks",
        color: "blue",
        title: "Plan the change",
        text: `Prepare the change described in what this ticket was handed. If nothing was handed, choose the small improvement that would help this project's users most, from its open issues, its notes or its code.

Write a plan that fits in one pull request: the goal, what is out of scope, the files to touch, the steps in order, and how each is checked. Point out what could break. Leave the code as it is.`,
      },
      {
        id: "make",
        type: "prompt",
        kind: "code",
        icon: "code",
        color: "orange",
        title: "Build it",
        text: `Carry out the plan of the step before, in its order and no further. Follow the conventions of the repository, cover the change with tests, and run the project's checks.

If a part of the plan proves wrong, do what is right, and say what you changed in it and why.`,
      },
      {
        id: "document",
        type: "prompt",
        kind: "code",
        icon: "book-open",
        color: "green",
        title: "Document it",
        text: `Bring the documentation up to date with what the step before built: the README or the guide, the changelog if the project keeps one, and any example that is no longer true. Add the missing section when the change is described nowhere.

Write for the people who use it: what they can do now, and how. Change nothing but the documentation.`,
      },
    ],
    edges: [link("plan", "make"), link("make", "document")],
  },
]

/** One in the language of the page, as the form of a new workflow opens on it. */
export function begunFrom({ id: _id, ...template }: WorkflowTemplate, t: (text: string) => string): Omit<WorkflowTemplate, "id"> {
  return {
    ...template,
    name: t(template.name),
    description: t(template.description),
    nodes: template.nodes.map((node) => ({
      ...node,
      text: t(node.text),
      ...(node.title && { title: t(node.title) }),
      ...(node.outputs && { outputs: node.outputs.map((output) => ({ ...output, label: t(output.label) })) }),
    })),
  }
}
