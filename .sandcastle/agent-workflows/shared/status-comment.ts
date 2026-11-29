// The Factory's status comments: the line each workflow posts on a Ticket
// as a run starts, fails or finishes ("Explore run **failed** — [logs](…)").
// Every one ends with the marker. The workflows write them
// (factory-*.yml, .github/actions/route-tickets); this file reads them.
export const STATUS_MARKER = "<!-- factory:status -->";

// A workflow run, in the repo it ran in.
export type RunLink = { repo: string; id: number };

const RUN_LINK = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/actions\/runs\/(\d+)/g;

// The runs a status comment links to, from its `[logs](…/actions/runs/<id>)`.
// None from a comment without the marker.
export const statusRuns = (body: string): RunLink[] =>
  body.includes(STATUS_MARKER)
    ? [...body.matchAll(RUN_LINK)].map(([, repo, id]) => ({ repo: repo!, id: Number(id) }))
    : [];
