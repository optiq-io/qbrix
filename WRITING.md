# Writing

How we write docs, READMEs, release notes, changelog lines, pull request text and
web pages. We build qbrix, so it should read that way: direct, specific and clear
about who does what.

## Voice

- Say who acts. Use the passive only when the actor doesn't matter.
- Call the reader "you". For what the product does, "qbrix" is the subject.
- Keep "we" for our own news and choices: the opening of release notes, a blog
  post, a mistake we own. Leave it out of guides and reference.
- Use the present tense. Write steps as instructions.
- Be exact: numbers, defaults, limits, error codes. State how sure you are.
- Claim only what we can show. No hype, no "simply" or "just", no exclamation marks.
- Keep sentences and paragraphs short.
- Use sentence case in headings. In guides, start each step with a verb.

## By page

| Page | Shape |
|---|---|
| Guide | Open with what the reader has at the end, then what they need. Number the steps. End with how to check it worked, and "Next steps". |
| Concept | Open with a one-line definition. Use a table to compare. |
| Reference | One line on what it does, then parameters, defaults and errors. |
| README | What this is in one line, install, a working example, where to go next. |
| Release notes | Open with what you can do now. One section for each change that matters, then what to do to upgrade. |
| Changelog line | "X is now available." "Y no longer does Z." "X replaces Y." |
| Breaking change | Say it first: what changes, what to do, and what stays the same. |
| Web page | Headings say what you can do. Each claim has a docs page behind it. |

## Web pages

- A heading says what the reader can do, or what qbrix does, in one plain sentence. No "X, not Y" and no two-beat slogans.
- Stop once the fact is said. No closing flourish.
- "User" is whoever the reader's product serves. A story or example keeps its own word, such as shopper or subscriber.
- Two brand lines stay as they are: "Ship every idea, let your product grow" and "Learn from every interaction".

| Instead of | Write |
|---|---|
| Building got fast. Deciding didn't. | Choosing a version takes longer than building it. |
| Engines, not settings. | Pick an engine by name. |
| Your app shows its own fallback. Nothing breaks. | Your app shows its own fallback. |

## Examples

| Instead of | Write |
|---|---|
| Late outcomes and retries are handled for you. | qbrix handles late outcomes and retries for you. |
| There are two supported ways to run it. | You can run qbrix with Docker Compose or Helm. |
| Every change to a loop is recorded in its history. | qbrix records every change to a loop in its history. |
| Links are no longer written to the log. | qbrix no longer writes these links to the log. |
