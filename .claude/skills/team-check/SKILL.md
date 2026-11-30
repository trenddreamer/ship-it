---
name: team-check
description: Check the Team and the Measurements now - the Measurements workflow, today's Flags, and each bot's Team log notes since 05:00.
disable-model-invocation: true
---

# Team check

The Owner's on-demand check that the Measurements (#118) and the Team are running: the workflow ran, its Flags, and each bot noting its runs on the Team log. Terms are in `GLOSSARY.md`; the note's format is in `docs/team/README.md`, "The Team log"; the thresholds are in `measurements/thresholds.ts`. Times are SAST.

Read; never write to GitHub or the repo. A problem goes in the report, with who can fix it.

## Steps

1. **The workflow.** `gh run list --workflow measurements.yml --limit 10 --json databaseId,event,conclusion,createdAt`. Done when you can say: did today's scheduled `measure` run (05:00 SAST, 03:00 UTC) succeed, and did this week's `team-log` run (Monday 00:00 SAST, Sunday 22:00 UTC) open the log? For a failure, read `gh run view <id> --log-failed` and name the step.

2. **Today's Measurements.** `gh api 'repos/trenddreamer/ship-it/contents/measurements.md?ref=measurements' --jq .content | base64 -d`. Done when you have: its first line's time (stale if before today's 05:00), and every Flag, verbatim with its links. This is what Chief reads for the 06:30 digest.

3. **The Team's runs since 05:00**, by the Measurements' own rule:

   ```sh
   git fetch -q origin
   git show origin/main:docs/team/schedule.yml | python3 -c 'import json,sys,yaml; json.dump(yaml.safe_load(sys.stdin), sys.stdout)' > /tmp/team-check-schedule.json
   GH_TOKEN=$(gh auth token) node measurements/check-team-log.ts /tmp/team-check-schedule.json trenddreamer/ship-it
   ```

   Done when every missed run and every note that matched nothing has a cause. Diagnose from the "Notes" list, against the rule (the bot's own signature, a `Run:` first line naming its run exactly as in `schedule.yml`, posted on its week's log within the threshold after the run was due):
   - **no note at all:** the bot didn't run, or ran without noting: the bot maker or the routine;
   - **signed by no one, or by another bot:** the signature line;
   - **run not named, or named differently:** the routine's prompt;
   - **posted late, or on another week's log:** the routine's time, or a hard-coded issue number.

4. **Chief's digest** goes to the group chat, out of reach here. Ask the Owner whether today's opened with `Flags:`.

## Report

Lead with a verdict: **all well**, or the number of problems. Then, short:

- **Workflow:** today's run, and this week's Team log (link).
- **Flags:** from step 2, verbatim, and any new ones from step 3.
- **Bots:** step 3's table.
- **Problems:** each with its cause and who fixes it. When the bot maker is, draft the message for the Owner to send.
