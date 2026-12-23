# Guest drafting tools

Guest documents remain in React memory. No browser storage, account, or upload is required.

## Source editing and reopening

The source editors keep spaces, blank lines, and the presence or absence of a final newline as you type. Local Markdown opening and pasting, downloads, checkpoints, replacement undo, and recovery retain that source; CRLF and CR line endings normalize to LF. Downloaded LF source can be reopened without losing trailing whitespace. The 128 KiB source limit includes trailing whitespace. Guided field edits and document-type conversion deliberately regenerate the affected Markdown; keep a checkpoint before those changes if you need the original formatting.

## Paste an agent's reply

**Paste a complete Markdown draft** accepts the whole reply from an assistant. When the file is inside a code block, the editor opens that block and says that text outside it was left out. A byte order mark or blank lines before the frontmatter are ignored. If the end of the block is not clear, for example because the document holds its own unlabelled code block, nothing opens and the message asks for the file alone. **Open local .md** follows the same rules.

## Start from the example

**Load example** opens a finished profile or resume of a fictional person, in the document type you have selected. It asks before it replaces your own work, and **Session recovery** keeps the replaced draft for one undo.

## Download other formats

The **Download** panel also makes two files from the current draft. Both are created in the browser, need a draft without validation errors, and leave the reload warning on, because the `.md` file is still the source to keep.

- **Web page** is one HTML file with its own light, dark, and print styles. Its content security policy blocks scripts and network requests. Raw HTML is removed, and remote images are replaced by their description. A private document asks search engines not to index it. Contact channels appear only when `contact.disclosure` is `public`.
- **JSON Resume** follows the [JSON Resume schema](https://jsonresume.org/schema). Roles, education, skills, languages, location, and disclosed contact channels are mapped. Dates move to `startDate` and `endDate` only when the text is a clear range such as `2022 to present` or `Mar 2022 to Jun 2024`; other text stays in the summary of the role. After the download, the panel lists each section or block that the format cannot hold.

For a PDF, choose **Print preview**, then **Print document**, then **Save as PDF** in the browser's print window.

## Recovery files

Open **Session recovery** in either editing mode to download the current source and up to five named checkpoints as a local JSON file. Invalid work in progress can be backed up without passing the Markdown download gate. Each source is limited to 128 KiB. This file contains your document text, so keep it privately. Downloading it does not validate a document, publish it, clear the reload warning, or save anything automatically.

To reopen it, choose the recovery JSON file, inspect its document type and checkpoint names, then confirm replacement. Parsing and all bounds succeed before any draft state changes. Unsupported versions, duplicate checkpoint names, invalid UTF-8, and oversized sources fail without replacing your work. If the draft changes during review, reopen the file before restoring. Restoration replaces the complete checkpoint set; only line endings normalize to LF in the active source.

## Undo a replacement

After importing, resetting, changing document kind, or restoring a checkpoint, **Session recovery** offers one previous draft for undo, limited to 128 KiB. Undo replaces subsequent edits after confirmation, restores source and kind only, and detaches any saved-server association. Checkpoints remain unchanged. This previous source disappears on reload or account-boundary reset. Forget it deliberately when no longer needed; a previous source that differs from its reusable starter keeps the reload warning active.

## Checkpoint names

Use **Rename** beside a checkpoint to update its name while retaining its exact source, type, order, and comparison selection. Names must remain distinct (case-insensitively), with 1 to 60 characters. Cancellation and validation errors preserve the old name.

Use **Download source** beside a checkpoint to keep its exact captured Markdown without restoring it or changing the current draft. A checkpoint may contain invalid work in progress; this action is a source backup, not the validated document export. It does not mark the current draft as downloaded.

## Find and replace

Markdown mode offers literal search with optional case, whole-word, and body-only filters. Previous/Next select exact text in the plain editor. Review one replacement or all replacements, then apply or cancel. A 128 KiB source limit, 256-character query limit, 1,000-match cap, and precomputed output-size bound prevent partial or oversized bulk edits. Applied replacements retain one previous source in Session recovery; keep checkpoints for multiple revisions.

## Name an export

The Download panel accepts an optional local filename and shows the sanitized `.md` name before downloading. This never changes frontmatter identifiers. Names use portable lowercase ASCII characters, with an 80-character stem and protection against reserved Windows device names. A failed browser download request leaves the source and the prior download receipt intact, with copy/recovery alternatives.

## Act on review findings

Line links in Validation, Sharing review, and Writing review open the same draft in Markdown Mode, select the corresponding source line, and focus the plain-text editor. Validation links point at the frontmatter key of a failing field, the line a YAML error names, the first unknown field, the first malformed heading, a wrong or extra level-one heading, a duplicated or out-of-order required heading, or the first unsafe HTML tag. Missing fields and flow-style frontmatter have no single line, so those issues carry no link. The request stays in memory; document text is never put into URLs. Review checks remain advisory and do not redact, approve, or block source content.

## Focus the workspace

In Markdown Mode, choose **Source only**, **Preview and checks**, or **Split view**. Source and preview always derive from the same draft. Layout and code/plain-editor preferences survive Guided/Markdown navigation within the page session; reload and account resets clear them. Following a review line returns to split view and focuses the plain editor so the requested source cannot remain hidden.

## Compare an updated export

After a Markdown download, **Changes since last Markdown download** compares the current bytes with the exact source used for that download request, including changes of document kind. Separate edits appear as separate hunks, each headed with its previous and current line numbers and showing three unchanged lines of context; removed and added lines carry -/+ markers and screen-reader labels, so colour is never the only signal. The display is bounded to 200 lines and 12,000 characters. Drafts with more than 1,000 separate line changes fall back to the earlier changed-region view, which says so and may include unchanged lines between edits. Only another Markdown download updates this baseline. Clipboard copies, checkpoint downloads, and recovery/review files do not move it. The app cannot verify that the browser actually saved a file on disk.

Search can optionally ignore case or require whole words. Word boundaries include Unicode letters, marks, numbers, and underscores. Literal punctuation remains literal.

Choose **Body only** to exclude opening YAML frontmatter from matching and replacement. An unclosed frontmatter block yields no body matches; fix the delimiter before replacing.

Replacement actions first open a bounded review that lists every changed place as its own hunk, so a replace-all whose matches are hundreds of lines apart shows each replacement before you apply it. Apply the reviewed result or cancel without changes. Edits to the source or search settings disable an old review until it is regenerated.

Applied search replacements now keep the prior source in **Session recovery**, using the same single-step undo as imports. Undo preserves checkpoints but replaces later edits; keep named checkpoints for multiple versions.

In **Document outline and length**, enter a source line and choose **Go to line**. This selects the exact line, including frontmatter or blank lines, in the plain-text editor. Out-of-range requests preserve your selection and explain the error.

Filter headings by case-insensitive text to reach sections beyond the first 60 displayed entries. The outline follows the preview’s top-level ATX (`#`) and Setext (underlined) headings. A space in the filter matches a line break in a heading. Selecting a heading highlights its full Markdown source, including a Setext underline. Counts reflect all matching headings, and clearing the filter restores the full outline without editing the draft.

Writing review now flags skipped heading levels and repeated heading labels, with source-line navigation. Fenced examples and frontmatter do not create outline findings. These are suggestions, not schema errors.

Writing review inspects inline links and reference-style links (`[text][label]`, `[label][]`, and `[label]: destination` definitions) for empty destinations, unsupported schemes, and relative/local addresses. A `#fragment` link is reported only when no heading in the document creates that anchor; anchors follow GitHub's rule (lowercase, punctuation removed, spaces as hyphens, repeats suffixed -1, -2). References to undefined labels and definitions nothing uses are reported too. Links inside fences and inline code are ignored. In the preview, a fragment link moves focus to its heading within the same preview and never changes the address bar or history, so document text stays out of URLs. No address is fetched. Nested link syntax, autolinks, headings inside lists or block quotes, and destination availability still require manual review, and other Markdown readers may create anchors differently.

Filter the outline by heading text or level. For more than 60 matches, use **Next headings** and **Previous headings** to reach every match.

Choose **Review excerpt** beside an outline heading to inspect and download that section. Clear **Include child sections** to stop at the first child heading. Page through long excerpts to read the complete text before saving. Excerpts exclude frontmatter and neighboring sections, retain normalized Markdown, and use an `excerpt-` filename. They are not complete validated documents. Draft edits disable a stale excerpt download until you select it again; excerpts do not update the full-document download receipt or clear reload warnings.

**Download unfinished source** in Session recovery saves the exact current source as a clearly named `-unfinished.md` file even when validation fails. It is bounded to 128 KiB and excludes checkpoints. Paste it directly into the source editor to resume, because validated import can reject unfinished files. This backup does not clear validation errors, change the validated download receipt, or dismiss reload protection.

Excerpt export fails closed when an opening frontmatter block is unclosed, so ambiguous metadata cannot be mistaken for a body section.

### Compare a role brief locally

In Markdown Mode, open **Compare a role brief with this draft**. Enter one
requirement per line; use `?` for a preference and `|` for alternate phrases
(e.g. `SQL | structured query language`). Run the review, select a section or
isolate missing mentions, and open a result to jump to its actual source line.
The literal matcher ignores case and folds Unicode compatibility forms. It
skips YAML, ATX heading lines, and fenced/indented code. It is a text review,
not a semantic or hiring score; Markdown link destinations can contain phrases.
Required and preferred coverage are reported separately. Changing the draft
or brief invalidates the review. Only an explicit download writes a local
JSON evidence index; it includes requirement text, counts and up to eight
line citations per item, not source excerpts. No account, upload, storage or
model inference is involved. Clear the brief to discard the local review.

### Build and resume a role case (case format v2)

Open **Compare a role brief with this draft** in Markdown Mode. Enter the
requirements, choose **Open role case workspace**, name the case and freeze
the current source and brief. The frozen copy lets you compare later edits.
Select a requirement, attach up to four body lines, and record an assessment
and rationale. Use contextual evidence even when the draft uses different
words from the brief. A supported row needs a citation. For an evidence gap,
record a follow-up, then mark it complete once you have acted on it. A waiver
records the reason the reviewer accepted a requirement without evidence.

When the draft changes, **Review affected citations** shows which earlier
attributions need a decision. The preview lists the earlier location and up
to four exact matches in the revised body. Unique, identical text can carry
forward only when its full ATX heading path stays the same and every heading
on that path occurs once beneath its parent in both versions. A changed
ancestor, repeated heading, repeated excerpt or lost body line leaves the
citation unresolved. Frontmatter, fenced code and indented code are excluded.
The parser tracks Markdown headings beginning with one to six hash marks.
Prose changes around a quote can still change its meaning. Read the line diff
and reassess every requirement after adoption.

After adopting the revision, **Review unresolved citation** offers matching
lines or lets you enter another current body line. Inspect the line and its
heading, then give a reason to reattach it or dismiss it. Duplicate attachments
to a requirement are refused. Either decision clears the assessment and
enters the requirement's private history. Closing requires a fresh assessment
and resolution of every outstanding citation. The private backup retains a
pending citation's last known revision, line, excerpt and heading label,
including across subsequent revisions. Historical heading labels are limited
to 96 characters. A saved unresolved citation from an older editor can lack a
prior location. The current editor identifies that gap. Opening and saving a
new backup in an earlier editor can discard the added location. Decision
summaries keep their existing minimized fields. Review all closeout blockers,
record a reason and close the case. Reopen with a reason to amend it. The
history records opening, revisions, closure and reopening. This local record
can be edited outside the application and does not authenticate a reviewer.

Switch between Guided and Markdown Mode in the same tab to retain your active
case, selected requirement and in-progress review fields. **Resume role case**
in Guided Mode returns to the review. Back and forward navigation between the
two editors works the same way. Leaving the guest editors for another site
route, a full reload, closing the tab or changing account context clears this
memory. A role case does not use browser storage or change a live account.

Download the **private case** before leaving the guest editors or reloading.
The browser requests confirmation on a full page exit with unbacked case
changes or unsubmitted review fields, subject to its own settings. In-app
navigation outside the guest editors clears the case. Save changes with the
assessment and follow-up controls before requesting a download. An export
request marks the recorded case as backed up; verify the file on your device.
The backup excludes unfinished form inputs and temporary comparison files.
It contains the entire frozen source, citations, requirements, private notes and retained requirement history.
To resume, preview the backup and select **Restore reviewed case**. Restore keeps the editor draft intact by default. If the frozen source differs, you can download
it separately or compare and adopt the current editor draft. The closed
decision summary binds the exact UTF-8 source and brief with SHA-256 hashes and includes requirement positions, priorities, assessments,
line numbers and follow-up completion. Pair it with the matching revision
of the role brief if the recipient needs to identify those positions.

Existing v1 evidence indices remain readable as standalone reports. They
lack source and reviewer decisions. Start a v2 case from the original brief
and draft. The case format is independent of the repository source version.


### Compare a prior closeout

Select a closed v2 private backup under **Compare a prior closeout**.
The frozen brief must match the current brief exactly, including whitespace.
The reference may come from a different case that used the same brief. The
comparison identifies source differences and changes to assessments, cited
lines, heading context, rationale, and follow-ups by requirement position. A
repeated heading path across different sources is reported as uncertain even
when the quote and line number match. It does not establish
common case history. Clear the comparison or leave Markdown Mode to forget the
reference. Comparing a backup does not restore it or change either case.


### Review and recover a private backup

**Preview private case backup** validates UTF-8, the 2 MiB file limit, the
frozen brief, citation anchors, lifecycle and review history. Current
downloads include a SHA-256 checksum of the JSON payload. Object key order
and JSON formatting may change without invalidating the checksum. It detects
accidental changes. Anyone able to edit a file can regenerate its checksum.
A decision summary, v1 evidence index, corrupt archive or partly missing
integrity metadata cannot restore a case.

Raw v2 backups created by the previous editor have neither a checksum nor a
requirement journal. These display **Legacy backup without a checksum**.
Preview the name, revision, requirements count and whether its frozen source
matches the editor. **Compare backup source** shows the differences when
the current buffer fits the comparison limit. A new private download adds
the checksum and records the older history as unknown. Older v2 readers can
open the current case fields and may drop the extensions if they resave it.

Confirm replacement of an existing case, including pending fields. An editor
change or change to the current review after inspection disables the previous
restore. **Review backup again** compares against the new state and clears the
prior selections. Restore defaults to keeping the editor text. **Also restore
the frozen source to the editor** is available for an LF-canonical backup and
a current editor buffer of at most 128 KiB. That choice replaces the single
undo slot with the previous editor text. Use **Session recovery → Undo draft
replacement** to bring it back independently of the restored case.

**Requirement history** shows the selected row's citation changes, assessments
and rationale, follow-ups, and source revision changes. The newest 100 events
are retained across the entire case. The history displays an omission count
after that limit and identifies unavailable pre-upgrade edits. Private backups
include these notes. The minimized decision summary contains only its existing
assessment, citation, follow-up and fingerprint fields.

### Verify a received decision

In Markdown Mode, expand **Compare a role brief with this draft**, open the
role case workspace, then choose **Verify a decision summary**. A recipient
can start with an empty workspace. Select the version 2 decision JSON, choose
the comparison files, and press **Check selected files**.

- **Frozen requirements and Markdown** checks the SHA-256 fingerprints of the
  exact UTF-8 files. It also checks the number and priority of requirements
  and whether each cited line is eligible body text. Owners can download both
  original files from any open or closed case. Line endings, byte-order marks
  and trailing whitespace affect the hashes. A matching reference can still
  accompany an edited assessment or an unrelated eligible line.
- **Closed private case backup** reads the selected archive locally, verifies
  its checksum when present, and regenerates the minimized decision. It
  compares both hashes, the source revision, every row, its priority,
  assessment, ordered line numbers, and follow-up completion. Earlier raw
  version 2 archives remain readable and display their missing-checksum
  status. A changed current archive or an open case cannot establish a match.

The chosen files define the reference. Matching results do not identify the
author, establish the origin of a backup, or judge the quality of the evidence.
A private archive includes the entire frozen source and review notes. Owners
can perform the complete check themselves without sharing that archive.
Results show field names and row positions. The verifier keeps selections
in this view, performs no network requests or browser-storage writes, and
leaves the active editor and case alone. Changing an input clears the previous
result. **Clear selected files** releases the selected files and result.

The decision JSON is limited to 24 KiB, frozen requirements to 6,000 characters,
frozen Markdown to 128 KiB and private archives to 2 MiB.

### Amend a closed role case

Enter a reopening reason and choose **Reopen case** to keep the previous
closeout alongside the working case. The source revision counts changes to
the frozen Markdown. Two different closeouts can have the same source revision.

**Proposed amendment** shows which recorded fields would change in a minimized
decision, including requirement positions, ordered citations, the source
fingerprint and the source revision. Rationale-only changes can leave the
decision summary identical. Expand **Review amendment changes** for assessment,
citation, rationale and follow-up differences. Save pending fields before
relying on this comparison or downloading recovery.

**Close reviewed case** accepts the amendment once all existing checks pass.
**Return to previous closeout** asks for confirmation before discarding the
working changes and pending fields. Cancel keeps the working state. Confirming
restores the previous frozen source, decisions, lifecycle and journal. The
editable Markdown stays as it was. A new reopening starts from the most
recently accepted closeout. Save **Download previous closeout** to retain an
older baseline beyond acceptance.

**Download amendment recovery** saves both ordinary checksummed v2 backups
in one private file. In a fresh guest workspace, select it under **Preview
private case backup**, review the incoming working case and confirm **Restore
reviewed case**. The usual preview, replacement and draft-undo controls still
apply. The recovery file includes complete private sources and notes from
both cases. Each embedded backup is limited to 2 MiB and the container to
9 MiB, including escaping. The importer checks both case structures, their
checksums and ordered pairing, compatible lifecycle history, and overlapping
retained review entries. Checksums detect accidental changes and can be
regenerated by anyone holding the file. Acceptance and rollback are owner
decisions.

**Download private case** continues to save one ordinary v2 case. An older
open backup has no retained prior closeout. The workspace never reconstructs
one from journal entries or an equal source fingerprint. Earlier editors
can read the individual backups. Keep the recovery file private and use the
existing minimized decision for a recipient. A reload or account-boundary
change drops in-memory amendment work.

### Reconcile two amendments

Restore one **amendment recovery** file and expand **Reconcile another
amendment** under **Proposed amendment**. Select the other recovery file.
The workspace compares the complete validated previous closeouts, including
private reasons, review history and any previous reconciliation receipt.
Matching source fingerprints or identical minimized decisions alone are
insufficient. Both working amendments need the same frozen Markdown and
source revision. Resolve outstanding citations in their original amendments
first. Different source versions can still be restored and reviewed separately.

Each requirement is compared to its common closeout. Current-only edits and
identical edits on both sides stay in place. Incoming-only edits are initially
selected for adoption. You may decline them. A conflict requires a choice of
one complete row and a private reason. Expand **Compare private details** to
inspect the assessment, rationale, ordered citation lines and follow-up.
Taking an entire row preserves the relationship between the cited evidence and
the judgment. To combine details within one row, choose a starting row and
review it in the normal editor after applying.

Selection is a preview. **Apply reconciliation** records all choices together
and leaves the case open for review. **Cancel reconciliation** drops the
preview. Save or discard pending fields before applying. If the active case or
editor changes after comparison, review again and reselect the affected rows.
The incoming file and the editable Markdown stay intact.

The ordinary private case and paired recovery now retain an optional **Last
private reconciliation** receipt. It identifies both reviewed branches and
their common closeout by canonical SHA-256, records the selected row sources
and conflict reasons, and binds the resulting row contents. These fingerprints
compare file contents. They cannot establish authorship, the order of events
between branches, or which judgment to accept. Only the current branch’s
lifecycle and journal continue, with an entry for each recorded choice. Keep
the original files for independent histories.

Selecting the same incoming file again detects already-recorded row contents.
When earlier choices still differ, **Reconsider row choices** opens a fresh
review. A later reconciliation replaces the single private receipt. Existing
journal limits still apply. **Download amendment recovery** keeps the original
rollback point, and **Return to previous closeout** still restores it exactly.

Version 2 files without a receipt remain supported. Earlier readers can open
new private cases and may omit the receipt on re-export. Minimized decisions
retain their existing schema and exclude private reasons, branch fingerprints
and receipts. The comparison uses local files and needs no account.

### Audit a saved reconciliation

In the local role case workspace, open **Audit a private reconciliation
receipt**. Select the result (a private case or amendment recovery) and
the two original amendment recovery files in their original current and
incoming positions. An open or closed result works. The check works in an
empty workspace and can also run while another case has unsaved edits.
Closing the audit or choosing **Clear audit files** releases the selections.

**Audit selected files** checks each backup, binds both original branches to
the private closeout and recomputes every selected row. It checks that the
recorded choices cover the original conflicts and incoming-only changes,
that the resulting row fingerprints agree, and that any overlapping private
review events agree. The result names the row positions, their original
classification and the selected side. It also shows how many choice events
the bounded history still retains. Once the journal counter saturates, its
remaining entries cannot be aligned with the originals.

Read the selected result separately from the original choices. A new
private rationale can make one row differ even when the shared decision
has identical bytes. A source refresh can change several rows. The audit
reports the revision and compares the actual frozen text as separate facts.
Differences do not establish when or why a file changed. Anyone holding the
inputs can generate new checksums. The audit cannot establish authorship or
the merits of a judgment.

Use the original private files that you already hold. Earlier cases without
a reconciliation receipt and minimized decisions lack the inputs for this
check. An audit alone leaves your active case and shared decision intact.

### Recover selected rows after an audit

When a result differs at the original frozen source revision, open
**Recover selected requirement rows**. Inspect the private values for each
requirement and choose the complete recorded rows to recover. Each selected
row takes its assessment, rationale, ordered citations and follow-up from
the verified original branch. Unselected rows retain all their later edits.
Enter a private recovery reason, select **Prepare private recovery copy**,
review the positions, then select **Download recovered private copy**.
Changing a selection, reason or input file clears the prepared copy.

A closed result becomes an open amendment whose previous closeout is the
audited closed case. An existing amendment retains its previous closeout.
An ordinary open case produces an ordinary private backup. The private
journal records each recovered row and reason using the existing v2 format.
Earlier v2 readers can restore the files. Use the usual backup preview to
review a downloaded copy before installing it in a workspace.

Keep the original and recovered files private. To check the result, audit
the new copy against the same two originals. A later source revision needs
a fresh evidence review, including when its text has returned to the same
bytes. The owner decides which later edits to keep.

### Keep an intentional difference

After a private audit, open **Review differences to keep**. Inspect the
recorded and current values. Select each difference you deliberately want
to keep, give a private reason for that row, then choose **Record retention
choices**. The review lists the retained positions and the differences
still awaiting a decision. The audit above it continues to show all
factual differences. The case, its lifecycle, and the minimized decision
are unaffected.

Use **Download private retention record** to keep this review across
sessions. In a fresh workspace, audit the same result and original
amendments, select the file under **Private retention record to review**,
inspect the positions and reasons, then choose **Use reviewed retention
record** to replace the entire review. To carry over just one choice,
compare the current and incoming reasons and choose **Use incoming reason
for requirement N**. The other rows keep their current choices, including
any conflicting reason you leave alone. **Compare this record again** lets
you choose another row from the same checked file. Choose **Record retention
choices** and download the ordinary private record to save your changes.
Canceling a preview keeps the review as it was when that preview opened.
To withdraw a choice, uncheck
it, record the revised choices, and download the revised file. Clearing all
choices records all differences as unreviewed. Closing the review or
changing the audited files clears the in-memory choices.

The record binds the complete result case and its rollback case when
present, both original working cases, the common closeout, and the complete
recorded and result values of each retained row. A private-only edit, a
source revision, or switching between an ordinary result and a paired
recovery requires a separate review. Keep the retention file private.
It contains the reasons entered by its owner. Actual case files retain
their existing formats and open in earlier readers.

The v1 retention file is a UTF-8 JSON array limited to 64 KiB. In order
it contains the format string `connect.md/private-retention`, version
`1`, a five-element array of result, rollback (or null), base, current
and incoming SHA-256 values, retained rows sorted by position, and a
checksum. Each row contains its one-based position, recorded row digest,
result row digest and reason. The checksum is the lowercase SHA-256 of
the UTF-8 compact JSON serialization of the first four elements together.
Someone holding the files can generate new choices and checksums. The
record does not prove authorship or determine which of several records
is the most recent.
