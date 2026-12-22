# Certification Assessments roadmap: release by Jan 29, 2027

> **Plan as of 2026-12-22.** Decisions, scenarios and technical details live in each Jira story. Points marked *(p)* are proposed, not estimated by the team.

| Item | Detail |
|---|---|
| **Epic** | [CERT-272](https://edfi.atlassian.net/browse/CERT-272) Certification Automation Platform (MVP) |
| **Target** | Merged into `main` and released, with release notes, by **Jan 30, 2027**. Jan 30 is a Saturday, so the last working day is **Fri Jan 29** |
| **Scope** | Every open child without `stretch-goal`, plus everything in Sprint 75. Assessments from start to approval, for the vendor and the reviewer |
| **Team** | David Jiménez, Jorge Alvarado, Joseph Campos (developers); Jesus Pardo (QA) |
| **Velocity** | 38 SP per sprint (team average); worst case 28.5 SP (× 0.75) |
| **Sprints** | S75 Dec 9–23 · S76 Dec 23–Jan 6 · S77 Jan 6–20 and S78 Jan 20–Feb 3 (not in Jira yet) |
| **Jira read** | 2026-12-22 |

## 1. Summary

| Milestone | Planned | Worst case |
|---|---|---|
| Sprint 75 finished | Wed Dec 23 | Wed Dec 23 |
| Vendor flow: landing page, upload, validation | Thu Jan 7 | Mon Jan 11 |
| API checks and results (AC-668, AC-669) | Wed Jan 13 | Fri Jan 15 |
| Send to review and the reviewer's review: **all stories finished** | **Fri Jan 15** | **Wed Jan 20** |
| Code freeze | Fri Jan 22 | Fri Jan 22 |
| Release regression | Mon Jan 25 – Wed Jan 27 | Mon Jan 25 – Wed Jan 27 |
| **Released** | **Thu Jan 28** | **Fri Jan 29** |

**Everything fits**, with 5 working days of slack before the freeze, or 2 in the worst case. The plan assumes the developers share each Assessments story, Joseph is back on Jan 11, and nobody else is off after Jan 8.

## 2. Scope and capacity

| Group | SP | Stories |
|---|---|---|
| Sprint 75, still open | 15 | AC-654, AC-664, AC-702, AC-720, AC-733, CERT-295 |
| Certification 2.2 release | 1 *(p)* | CERT-285 (not in a sprint; AC-733 needs it) |
| Assessments, vendor | 30 | AC-705, AC-667, AC-740, AC-668, AC-669, AC-670 |
| Assessments, reviewer | 5 | AC-741 |
| Release | 6 *(p)* | Regression (3), Admin App release notes (3). No tickets yet |
| **Must-haves** | **57** | |
| Out | – | AC-703 What changed since the last review (`stretch-goal`, no sprint) |
| Stretch, not committed | – | Spike: compress the files stored in the database. No ticket yet |

**Capacity, Dec 23 to the Jan 22 freeze:** 45 developer-days, which is 57.0 SP planned and 42.7 SP in the worst case. The Assessments stories (35 SP) use **61%**, or **82%** in the worst case. QA and release work aren't in these numbers.

## 3. Timeline

```mermaid
gantt
  title Certification final release - Jan 29, 2027
  dateFormat YYYY-MM-DD
  axisFormat %b %d
  excludes weekends, 2026-12-24, 2026-12-25, 2027-01-01
  section Milestones
  Sprint 75 finished :milestone, m0, 2026-12-23, 0d
  All stories finished :milestone, m1, 2027-01-15, 0d
  Code freeze :milestone, m2, 2027-01-22, 0d
  Released (planned) :milestone, m3, 2027-01-28, 0d
  Target :milestone, m4, 2027-01-29, 0d
  section Sprint 75
  AC-720 :AC_720, 2026-12-22, 2026-12-24
  AC-702 :AC_702, 2026-12-22, 2026-12-24
  AC-654 :AC_654, 2026-12-22, 2026-12-24
  AC-733 :AC_733, 2026-12-22, 2026-12-24
  CERT-285 :CERT_285, 2026-12-22, 2026-12-24
  CERT-295 :CERT_295, 2026-12-22, 2026-12-24
  AC-664 :AC_664, 2026-12-22, 2026-12-24
  section Assessments, vendor
  AC-705 :crit, AC_705, 2026-12-23, 2026-12-29
  AC-667 :crit, AC_667, 2026-12-29, 2027-01-05
  AC-740 :crit, AC_740, 2027-01-05, 2027-01-08
  AC-668 :crit, AC_668, 2027-01-08, 2027-01-13
  AC-669 :AC_669, 2027-01-12, 2027-01-14
  AC-670 :crit, AC_670, 2027-01-13, 2027-01-14
  section Assessments, reviewer
  AC-741 :crit, AC_741, 2027-01-14, 2027-01-16
  section Stabilization
  QA fixes and slack :BUFFER, 2027-01-18, 2027-01-23
  section Release
  Regression :crit, REGRESSION, 2027-01-25, 2027-01-28
  Release notes :REL_NOTES, 2027-01-25, 2027-01-28
  Publish :crit, PUBLISH, 2027-01-28, 2027-01-29
```

- **Red** is the critical chain.
- **Bar length:** points × 0.789 working days (30 developer-days ÷ 38 SP), shared by the developers available.
- **QA fixes and slack** (Jan 18–22): bugs from each story's QA, or a slip of AC-668. In the worst case, the stories use most of it.

## 4. File statuses (Assessments)

How each file of an Assessments run moves between statuses (AC-667, AC-740):

```mermaid
stateDiagram-v2
  direction LR
  state "Pending validation" as Pending
  state "Not Ready" as NotReady
  [*] --> Missing
  Missing --> Pending: Upload
  Pending --> Pending: Replace
  Pending --> Ready: Validate Files, no errors
  Pending --> NotReady: Validate Files, errors
  Ready --> Pending: Replace any file, after confirming
  NotReady --> Pending: Replace any file, after confirming
```

- **Mapping workbook:** "Missing" until it's uploaded. After "Validate Files" it's "Ready" only when every sample data file is "Ready".
- **Sample data:** one row per assessment in the workbook. The rows appear, as "Missing", when the workbook is uploaded.
- **Errors:** a field that isn't a column of the sample data, or a value that doesn't match its data type. Warnings don't count.
- **Send to Review** (AC-670) is enabled only when every file is "Ready".

## 5. Stories

### Sprint 75 (must-have)

| Jira | Story | Status | SP | Owner |
|---|---|---|---|---|
| [AC-720](https://edfi.atlassian.net/browse/AC-720) | Spike: validate the Assessments workflow | 🟡 In Progress | 3 | David |
| [AC-702](https://edfi.atlassian.net/browse/AC-702) | Step log on the steps page | 🟣 In Review | 3 | David |
| [AC-654](https://edfi.atlassian.net/browse/AC-654) | Record the scenario version; tell connection and login errors apart | 🔵 Open | 2 | Jorge |
| [AC-733](https://edfi.atlassian.net/browse/AC-733) | Update Admin App to the latest MTSS release | 🔵 Open | 2 | – |
| [CERT-285](https://edfi.atlassian.net/browse/CERT-285) | Certification 2.2 release and release notes | 🔵 Open, Tools Refinement | 1 *(p)* | – |
| [CERT-295](https://edfi.atlassian.net/browse/CERT-295) | Configure the Azure environment | 🔵 Open | 2 | – |
| [AC-664](https://edfi.atlassian.net/browse/AC-664) | Regression test, SIS and MTSS | 🔵 Open | 3 | Jesus *(suggested)* |

Done since Dec 17: AC-722, AC-732, CERT-294. AC-733 needs CERT-285 first.

### Assessments

| Jira | Story | SP | Sprint in Jira | Planned | Worst case |
|---|---|---|---|---|---|
| [AC-705](https://edfi.atlassian.net/browse/AC-705) | Vendor starts an Assessments run and sees the required files | 3 | S76 | Dec 28 | Dec 29 |
| [AC-667](https://edfi.atlassian.net/browse/AC-667) | Vendor uploads the mapping workbook and the sample data | 5 | S76 | Jan 4 | Jan 5 |
| [AC-740](https://edfi.atlassian.net/browse/AC-740) | Vendor validates the sample data against the mapping workbook | 8 | S76 | Jan 7 | Jan 11 |
| [AC-668](https://edfi.atlassian.net/browse/AC-668) | Call the ODS API and compare | 3 in Jira; **8 *(p)*, high risk** | S76 | Jan 12 | Jan 14 |
| [AC-669](https://edfi.atlassian.net/browse/AC-669) | Show the API results | 3 | S76 | Jan 13 | Jan 15 |
| [AC-670](https://edfi.atlassian.net/browse/AC-670) | Vendor sends an Assessments run to review | 3 | S76 | Jan 13 | Jan 18 |
| [AC-741](https://edfi.atlassian.net/browse/AC-741) | Reviewer reviews an Assessments run | 5 | none | Jan 15 | Jan 20 |

- **Sprint 76 holds 30 SP** against about 10 SP of developer-days over the holidays. Suggested: move AC-668, AC-669 and AC-670 to S77, and put AC-741 there too, once S77 exists.
- **AC-670 and AC-741 don't wait for AC-668:** sending to review only needs the files to be "Ready". AC-669 adds the API results to the review page when it's done.
- **AC-668 and AC-669 still have their Nov 4 text in Jira.** AC-668 is analyzed next.
- Mockups of every Assessments screen: [assessments-mockups.html](assessments-mockups.html). The PO's prototype: [certification-prototype.html](../../../prototypes/certification-prototype.html).

### Release (no tickets yet)

| Work | SP | Owner | When |
|---|---|---|---|
| Release regression: Assessments (vendor and reviewer), SIS and MTSS, on the final build | 3 *(p)* | Jesus | Jan 25–27 |
| Admin App release notes | 3 *(p)* | Joseph | Jan 25–27 |
| Publish the release | 1 day, 2 in the worst case | Joseph | Jan 28 |

## 6. Dependencies

```mermaid
flowchart LR
  subgraph SM["Sprint 75"]
    CERT285["CERT-285 Certification 2.2"] --> AC733["AC-733 Use the new release"]
    AC733 -.-> AC664["AC-664 Regression, SIS and MTSS"]
    CERT295["CERT-295 Azure environment"] -.-> AC664
    AC720["AC-720 Spike"]
  end
  subgraph VE["Assessments, vendor"]
    AC705["AC-705 Landing page"] --> AC667["AC-667 Upload"]
    AC667 --> AC740["AC-740 Validation"]
    AC740 --> AC668["AC-668 API checks"]
    AC668 --> AC669["AC-669 Results"]
    AC740 --> AC670["AC-670 Send to review"]
  end
  subgraph RV["Assessments, reviewer"]
    AC741["AC-741 Reviewer reviews"]
  end
  AC720 --> AC705
  AC670 --> AC741
  AC741 --> REG["Release regression"]
  AC669 --> REG
  AC664 --> REG
  REG --> REL["Release"]
  classDef crit stroke-width:4px;
  class AC705,AC667,AC740,AC668,AC670,AC741,REG,REL crit;
```

**Jira links to remove by hand** (the connection can't delete links): AC-702 blocks AC-654, AC-670 blocks AC-662 (Done), AC-667 blocks AC-668.

## 7. Capacity

| Person | Days off | Days, Dec 23 to the Jan 22 freeze |
|---|---|---|
| David | Dec 28–Jan 1 | 16 |
| Jorge | Dec 31 | 19 |
| Joseph | Dec 21–Jan 8 *(to confirm)* | 10 |
| **Developers** | | **45** |
| Jesus (QA) | Dec 31 | 19 |

Dec 24, Dec 25 and Jan 1 are team holidays. Velocity of the last six sprints: 43, 40, 39, 30, 44 and 28 SP (mean 37.3). The plan uses 38.

## 8. Risks

| Risk | Impact | What to do |
|---|---|---|
| **AC-668 isn't analyzed and is complex** (8 SP *(p)*, maybe 5) | The API checks could take longer than planned. They're on the critical chain | Analyze it next. Even in the worst case, the slack absorbs about 6 SP more |
| Days off after Jan 8 aren't known | The slack shrinks | Confirm the team's January plans. Jan 11 is a public holiday in Colombia |
| Sprint 76 holds 30 SP over the holidays | The sprint looks failed | Move AC-668, AC-669 and AC-670 to S77 |
| Jorge has no code reviewer Dec 28–30 | His pull requests wait until Jan 4 | Agree on a reviewer, or stack the pull requests for David |
| Assessments isn't finished by the freeze | Users would see an Assessments option that leads nowhere: [AC-724](https://edfi.atlassian.net/browse/AC-724) removed the feature flags | Take Assessments out of `SUPPORTED_CERT_MODELS` before the release |
| CERT-285 and CERT-295 have no owner | AC-733 and the Azure regression wait | Name owners in the Dec 23 planning |
| Amplify's files don't fit the validation | Only i-Ready can be certified at first | The stories are built and demonstrated with i-Ready; Amplify is a follow-up (AC-740) |
