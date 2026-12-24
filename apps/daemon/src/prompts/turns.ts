/**
 * What a session that has already read its ticket is told next — the reminders of `prompt.py`.
 *
 * Never the whole prompt again: the session has the ticket and the brief already, and sending
 * them back would cost on every turn what they cost once. Only what it cannot know is said:
 * that time has passed, that its files were not taken back with its conversation, that its
 * report is missing or that the CI is red.
 */

/** The next message of a thread. */
export const FOLLOW_UP = `\
A new message in the same thread, on the same ticket. Same rules: you are talking, not working — answer it, change nothing, stay in its language, keep it to a comment.
{language}
{message}
`

/** The credit is back. */
export const CARRY_ON = `\
The credit ran out while you were working on this ticket, and it is back. Same ticket, same rules, same working directory: carry on from where you stopped.

Look at what you had already done before writing anything — \`git status\` and \`git log\`, or the files you were editing — so that nothing is written twice. Then finish the ticket and end on the RESULT line the first message asked for.
{language}`

/** The conversation was taken back to one of its steps; the files were not. */
export const FORK = `\
The person following this ticket took the conversation back to this point: what you did after it is gone from it, and you start again from here. Same ticket, same rules, same working directory.

{message}

The files were not taken back with the conversation: the worktree and the ticket's branch are as the earlier attempt left them, and may hold changes it made after this point. Read \`git status\`, \`git log\` and the diff before writing anything, and undo what does not fit. Then finish the ticket and end on the RESULT line the first message asked for.
{language}`

/** What the person asked for in doing so. */
export const FORK_MESSAGE = `\
What they ask you to do this time:

{message}`

/** They asked for nothing. */
export const FORK_SILENT = `\
They added nothing: take another road than the one that was taken back.`

/** A session that stopped without its report writes it, and does no more work. */
export const WRITE_UP = `\
You stopped without writing your report, and the ticket cannot be closed without one. Do no more work on it: no new action, no new change. From what you already did in this session, {what} If you could not finish, say what is missing instead.

Then end on the RESULT line the first message asked for.
{language}`

/** Where that report goes on a ticket whose deliverable is a file. */
export const WRITE_UP_DOCUMENT = `\
write \`ANSWER.md\` in {path}: what you did, in order — where, what changed, and what came of it — or the deliverable itself, when the ticket asked for one.`

/** And on a code ticket. */
export const WRITE_UP_CODE = `\
write your report as your answer: what you did and where — in the repository, or outside it, in a service, a dashboard, a board — and what came of it; above it, between a line \`<result>\` and a line \`</result>\`, the ticket's result: what changed and why, in plain words.`

/** The project's CI went red on this machine, before the push. */
export const LOCAL_CI = `\
Before your branch is pushed, the project's CI was run on this machine with \`{command}\`, and it failed (attempt {attempt} of {attempts}). The end of its output:

\`\`\`
{output}
\`\`\`

Fix what makes it fail, in this same worktree, and commit the fix. Do not weaken, skip or delete a test or a check to make it pass: fix the code, or the test when the test itself is wrong. If the failure has nothing to do with this ticket and cannot be fixed from here, say so. The CI is run again once you are done.

Then end on the RESULT line the first message asked for.
{language}`

/** The self-review, read by a stranger: told what counts as blocking, or it finds style. */
export const REVIEW = `\
You are reviewing a branch before its pull request is opened. Another session wrote it, for the ticket below, in the worktree you are in; you only read. Change nothing, commit nothing, run nothing that writes.

# The ticket

{title}

{body}

# The project's instructions

{instructions}

# The branch's diff, against \`{base}\`

\`\`\`diff
{diff}
\`\`\`
{cut}
# The project's CI, run on this machine

{ci}

# The session's screenshots

{captures}

# What to look for

Only what would make the person reviewing this pull request send it back:

- the done criterion of the ticket (its « Critère de fin », « Done when », « Definition of done »…) not met, or met only in words;
- something the ticket asks for that the diff does not do;
- tests the ticket or the project's instructions ask for, missing;
- a generated file, a translation, a lockfile or a second copy the project's instructions say goes with this change, not updated;
- a mistake that will plainly break: a wrong name, a missing import, a case that cannot work;
- a red CI above, unless its output plainly has nothing to do with this branch.

Not style, not naming, not what you would have done otherwise, not what is out of the ticket's scope. Read the files of the worktree when the diff alone does not tell you. When in doubt, it is not blocking.

# Your answer

When nothing is blocking, end with this line alone:

REVIEW: ok

Otherwise end with this line, then one line per blocking point — at most {most}, the most serious first — each naming the file and the reason:

REVIEW: blocking
- path/to/file.ext: what is wrong, in one sentence
`

/** What the review found, handed back once to the ticket's own session. */
export const REVIEW_FIX = `\
Before your branch is pushed, a review read your diff against the ticket and found what follows blocking:

{points}

Deal with each point in this same worktree, and commit. A point you think is wrong, or outside the ticket, you may leave — say why. You will not be asked again: the pull request opens once you are done.

Before your RESULT line, write one line per point, in the order above:

FIXED: path/to/file.ext — what you changed
LEFT: path/to/file.ext — why you left it

Then end on the RESULT line the first message asked for.
{language}`
