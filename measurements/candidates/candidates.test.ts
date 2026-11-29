import { describe, expect, it } from "vitest";
import type { Comment, Commit, Pull } from "../data.ts";
import { HOME, MARKETPLACE, fixture, measureAt, repo } from "../test-data.ts";

// Recorded from GitHub, 24–29 Nov 2026.
// Comments on the Home repo's Tickets: the Owner's unsigned ones, his
// Claude Code session's, the Team's, and the Factory's (some posted from the
// Owner's account before the Factory had an App of its own).
const HOME_COMMENTS = fixture<Comment[]>("candidates/fixtures/home-comments.json");
// The Factory's verdicts on Marketplace PRs #1, #6 and #12, and its note on
// #2 when a review wrote none.
const VERDICTS = fixture<Comment[]>("candidates/fixtures/verdicts.json");
// The Team's and the Owner's comments on Marketplace PRs #2 and #4 to #8.
const PULL_COMMENTS = fixture<Comment[]>("candidates/fixtures/pull-comments.json");
// Every Marketplace PR, #1 to #12.
const PULLS = fixture<Pull[]>("candidates/fixtures/pulls.json");
// The commits to docs/team/ from 28 to 29 Nov.
const CHARTER_COMMITS = fixture<Commit[]>("candidates/fixtures/commits.json");

// Monday 30 Nov 2026, 05:30 SAST: Chief's weekly report is due, so the
// candidates cover the whole week before, from Monday 23 Nov.
const MONDAY_MORNING = "2026-11-30T03:30:00Z";

const comment = (url: string): Comment => {
  const found = [...HOME_COMMENTS, ...VERDICTS, ...PULL_COMMENTS].find((each) =>
    each.html_url.endsWith(url),
  );
  if (!found) throw new Error(`No recorded comment ${url}`);
  return found;
};

const atMondayMorning = () =>
  measureAt(MONDAY_MORNING, {
    home: repo(HOME, { comments: HOME_COMMENTS, charterCommits: CHARTER_COMMITS }),
    marketplace: repo(MARKETPLACE, {
      comments: [...VERDICTS, ...PULL_COMMENTS],
      pulls: PULLS,
    }),
  }).candidates;

describe("the Owner's corrections", () => {
  it("are his unsigned comments, and never a comment a Team bot signed", () => {
    const urls = atMondayMorning().ownerCorrections.map(({ url }) => url);

    // Unsigned, from trenddreamer: the Owner's.
    expect(urls).toContain(comment("issues/56#issuecomment-7239281095").html_url);
    expect(urls).toContain(comment("issues/54#issuecomment-7238866125").html_url);
    // Signed by Chief, Inspector and Lead: the Team's, from the same account.
    expect(urls).not.toContain(comment("issues/84#issuecomment-7242484254").html_url);
    expect(urls).not.toContain(comment("issues/71#issuecomment-7244064653").html_url);
    expect(urls).not.toContain(comment("pull/6#issuecomment-7250828265").html_url);
  });

  it("leave out the Factory's comments, posted from his account before it had an App", () => {
    // 24 Nov: an implement run's status comment, unsigned, from trenddreamer.
    const status = comment("issues/1#issuecomment-7135710855");
    // Made up: a verdict as the Factory posted them from his account then.
    const verdict = { ...comment("pull/12#issuecomment-7257962634"), user: status.user };

    const corrections = measureAt(MONDAY_MORNING, {
      home: repo(HOME, { comments: [status] }),
      marketplace: repo(MARKETPLACE, { comments: [verdict] }),
    }).candidates.ownerCorrections;

    expect(corrections).toEqual([]);
  });

  it("leave out an unsigned comment from anyone but the Owner", () => {
    // Made up: the Owner's comment on #56, as if Vercel's bot had posted it.
    const owners = comment("issues/56#issuecomment-7239281095");
    const vercel = { ...owners, user: { login: "vercel[bot]", type: "Bot" } };

    const corrections = measureAt(MONDAY_MORNING, {
      home: repo(HOME, { comments: [vercel] }),
    }).candidates.ownerCorrections;

    expect(corrections).toEqual([]);
  });

  it("are the comments his Claude Code session signed", () => {
    const claudeCode = atMondayMorning().ownerCorrections.filter(
      ({ text }) => text === "Signed — Claude Code",
    );

    expect(claudeCode).toEqual([
      {
        where: `${HOME}#69`,
        text: "Signed — Claude Code",
        url: comment("issues/69#issuecomment-7239609460").html_url,
        at: "2026-11-28T12:59:31Z",
      },
      {
        where: `${MARKETPLACE}#8`,
        text: "Signed — Claude Code",
        url: comment("pull/8#issuecomment-7253376654").html_url,
        at: "2026-11-29T08:51:26Z",
      },
    ]);
  });

  it("are the merges in an Enrolled repo with no comment from Inspector on the PR", () => {
    const merges = atMondayMorning().ownerCorrections.filter(
      ({ text }) => text === "Merged with no Inspector comment",
    );

    // Inspector commented on #2, #4 and #6 before merging them.
    expect(merges.map(({ where }) => where)).toEqual(
      [1, 3, 10, 11, 8, 9, 12].map((number) => `${MARKETPLACE}#${number}`),
    );
    expect(merges[0]).toEqual({
      where: `${MARKETPLACE}#1`,
      text: "Merged with no Inspector comment",
      url: "https://github.com/trenddreamer/ship-it-marketplace/pull/1",
      at: "2026-11-28T12:17:12Z",
    });
  });

  it("leave out the Home repo's own merges, which Inspector never inspects", () => {
    // Made up: Marketplace PR #12, as if merged in the Home repo.
    const merged = PULLS.find(({ number }) => number === 12);

    const corrections = measureAt(MONDAY_MORNING, {
      home: repo(HOME, { pulls: merged && [merged] }),
    }).candidates.ownerCorrections;

    expect(corrections).toEqual([]);
  });

  it("are the commits to the Team's charters, by their subject line", () => {
    const commits = atMondayMorning().ownerCorrections.filter(({ where }) =>
      where.startsWith(`${HOME}@`),
    );

    expect(commits).toHaveLength(14);
    expect(commits.at(-1)).toEqual({
      where: `${HOME}@c6b1112`,
      text: "The Team starts Factory work in slots that fit the Owner's Claude windows (#117)",
      url: "https://github.com/trenddreamer/ship-it/commit/c6b11125ead52bcc3a6ac9e6b05c7106a9b20160",
      at: "2026-11-29T10:49:42Z",
    });
  });

  it("are listed oldest first", () => {
    const times = atMondayMorning().ownerCorrections.map(({ at }) => at);

    expect(times).toEqual(times.toSorted());
    expect(times[0]).toBe("2026-11-28T11:54:55Z");
  });
});

describe("the rounds", () => {
  it("are Inspector's send-backs and the Factory's PRs closed unmerged, by Ticket", () => {
    expect(atMondayMorning().rounds).toEqual([
      {
        ticket: `${HOME}#84`,
        candidates: [
          {
            where: `${HOME}#84`,
            text: "Inspector: send back",
            url: comment("issues/84#issuecomment-7250831258").html_url,
            at: "2026-11-29T04:44:13Z",
          },
          {
            where: `${MARKETPLACE}#7`,
            text: "Inspector: send back",
            url: comment("pull/7#issuecomment-7250831564").html_url,
            at: "2026-11-29T04:44:15Z",
          },
          {
            where: `${MARKETPLACE}#7`,
            text: "Closed unmerged",
            url: "https://github.com/trenddreamer/ship-it-marketplace/pull/7",
            at: "2026-11-29T04:44:16Z",
          },
        ],
      },
      {
        ticket: `${HOME}#90`,
        candidates: [
          {
            where: `${HOME}#90`,
            text: "Inspector: send back",
            url: comment("issues/90#issuecomment-7250854932").html_url,
            at: "2026-11-29T04:46:36Z",
          },
          {
            where: `${MARKETPLACE}#5`,
            text: "Inspector: send back",
            url: comment("pull/5#issuecomment-7250855276").html_url,
            at: "2026-11-29T04:46:38Z",
          },
          {
            where: `${MARKETPLACE}#5`,
            text: "Closed unmerged",
            url: "https://github.com/trenddreamer/ship-it-marketplace/pull/5",
            at: "2026-11-29T04:46:39Z",
          },
        ],
      },
    ]);
  });

  it("leave out a PR closed unmerged that the Factory didn't open", () => {
    // Made up: the Owner's DESIGN.md PR #4, as if closed unmerged.
    const design = PULLS.find(({ number }) => number === 4);
    const closed = design ? [{ ...design, merged_at: null }] : [];

    const rounds = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { pulls: closed }),
    }).candidates.rounds;

    expect(closed).toHaveLength(1);
    expect(rounds).toEqual([]);
  });

  it("leave out what Inspector decided but didn't send back, and a send-back nobody signed", () => {
    // Inspector's "merged One-way door" on #4, "merged" on #2, "merge" on #6.
    const decisions = PULL_COMMENTS.filter(
      ({ body }) => body.includes("Inspector: ") && !body.includes("send back"),
    );
    // Made up: Inspector's send-back on #84, with its signature cut off.
    const sendBack = comment("issues/84#issuecomment-7250831258");
    const unsigned = { ...sendBack, body: sendBack.body.replace("— Inspector", "") };

    const rounds = measureAt(MONDAY_MORNING, {
      home: repo(HOME, { comments: [unsigned] }),
      marketplace: repo(MARKETPLACE, {
        comments: decisions,
        pulls: PULLS.filter(({ merged_at }) => merged_at !== null),
      }),
    }).candidates.rounds;

    expect(decisions).toHaveLength(3);
    expect(rounds).toEqual([]);
  });

  it("put a send-back on a PR the data doesn't hold under no Ticket", () => {
    const rounds = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { comments: [comment("pull/7#issuecomment-7250831564")] }),
    }).candidates.rounds;

    expect(rounds).toEqual([
      { ticket: null, candidates: [expect.objectContaining({ where: `${MARKETPLACE}#7` })] },
    ]);
  });
});

describe("the reviews against a Decision", () => {
  it("are each finding a verdict left, with its axis and the PR it is on", () => {
    const left = atMondayMorning().leftFindings;

    expect(left.map(({ where, text }) => `${where} ${text}`)).toEqual([
      `${MARKETPLACE}#1 Spec: Agent workflows and actions remain in .github/, at \`docs/agents/home-repo.md:7\``,
      `${MARKETPLACE}#1 Spec: ci.yml still cites the deleted ADR-0003 and the factory, at \`docs/agents/home-repo.md:8\``,
      `${MARKETPLACE}#1 Spec: Users still see 'the Factory' after giving Feedback, at \`GLOSSARY.md:20\``,
      `${MARKETPLACE}#6 Standards: makeAddressPreTowns copied between two modules' test helpers, at \`app/modules/deliveries/tests/database.ts:105\``,
      `${MARKETPLACE}#6 Spec: Saving overwrites the old typed city with the Town, at \`app/modules/accounts/lib/delivery-address.ts:54\``,
      `${MARKETPLACE}#12 Spec: Only the module guard is tested, not the route's 403, at \`app/routes/feedback.ts:23\``,
    ]);
    expect(left[0]).toEqual({
      where: `${MARKETPLACE}#1`,
      text: "Spec: Agent workflows and actions remain in .github/, at `docs/agents/home-repo.md:7`",
      url: comment("pull/1#issuecomment-7238970162").html_url,
      at: "2026-11-28T12:04:05Z",
    });
  });

  it("leave out a Left list in a comment that isn't a verdict", () => {
    // Made up: someone quoting the Spec section of PR #12's verdict, with
    // its Left list, in a comment of their own.
    const verdict = comment("pull/12#issuecomment-7257962634");
    const quoted = { ...verdict, body: verdict.body.slice(verdict.body.indexOf("## Spec:")) };

    const left = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { comments: [quoted] }),
    }).candidates.leftFindings;

    expect(left).toEqual([]);
  });
});

describe("the findings that keep coming back", () => {
  it("are each rule a verdict wanted and could not find, with the PR it came from", () => {
    const wanted = atMondayMorning().wantedRules;

    // Three on #1, three on #6 and two on #12. The review on #2 wrote none.
    expect(wanted.map(({ where }) => where)).toEqual(
      [1, 1, 1, 6, 6, 6, 12, 12].map((number) => `${MARKETPLACE}#${number}`),
    );
    expect(wanted.at(-1)).toEqual({
      where: `${MARKETPLACE}#12`,
      text:
        "**No rule picks one refusal idiom per module.** The demo module now has two shapes for " +
        '"refuse or go on": `demoRefusal(demo): Response | null` and ' +
        "`refuseFeedbackWhenOff(demo, give)`. No standard says which a module should use.",
      url: comment("pull/12#issuecomment-7257962634").html_url,
      at: "2026-11-29T15:16:45Z",
    });
  });

  it("leave out a list of rules in a comment that isn't a verdict", () => {
    // Made up: someone quoting PR #12's wanted rules in a comment of their own.
    const verdict = comment("pull/12#issuecomment-7257962634");
    const quoted = { ...verdict, body: verdict.body.slice(verdict.body.indexOf("## Rules")) };

    const wanted = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { comments: [quoted] }),
    }).candidates.wantedRules;

    expect(wanted).toEqual([]);
  });
});

describe("the candidates' period", () => {
  it("is the week so far after Monday, so last week's candidates are gone", () => {
    // Tuesday 1 Dec 2026, 05:30 SAST.
    const later = measureAt("2026-12-01T03:30:00Z", {
      home: repo(HOME, { comments: HOME_COMMENTS, charterCommits: CHARTER_COMMITS }),
      marketplace: repo(MARKETPLACE, { comments: [...VERDICTS, ...PULL_COMMENTS], pulls: PULLS }),
    }).candidates;

    expect(later).toEqual({ rounds: [], leftFindings: [], wantedRules: [], ownerCorrections: [] });
  });
});
