# @openfn/project

## 0.24.1

### Patch Changes

- f093faa: Fix deploying a project removing the keychain credential from every step
- Updated dependencies [f093faa]
  - @openfn/lexicon@2.4.8

## 0.24.0

### Minor Changes

- 82a0cae: Workflow, step and channel ids now keep non-ASCII letters and punctuation from their names, matching Lightning. Names with these characters get new ids, so their folders and resources.yaml keys change on the next pull.

### Patch Changes

- 82a0cae: Channels are now tracked by their Lightning id, so changing a channel's key in resources.yaml no longer deletes and recreates it on deploy.

## 0.23.2

### Patch Changes

- f1e8d71: Fix deploying to a different project failing once that project has collections

## 0.23.1

### Patch Changes

- 5f265bb: Track workflow uuids in the checkout file, and load them onto workflows
- acb7b26: Deploying a workspace to a different project now makes that project match it
- 5f265bb: Fix deploying an edit to a renamed workflow deleting it from Lightning
- 5f265bb: Show a renamed workflow as changed, not added and removed, in project diffs
- d52a52c: Fix workflow discovery for project directories containing square brackets.
- 5f265bb: Match workflows by uuid, then id, then name when merging projects
- 5f265bb: Workflow ids in workflow.yaml files are now ignored on load: the file name is used instead

## 0.23.0

### Minor Changes

- 760a984: Add `findWorkflow()` for fuzzy workflow lookups and make `getWorkflow()` match by id only.

  To migrate, replace `getWorkflow(nameOrUuid)` with `findWorkflow(nameOrUuid)`, which throws if more than one workflow matches.

- 760a984: Support workflow aliases: rename a workflow's folder to use it as a shorter name

## 0.22.1

### Patch Changes

- ec1ce26: Export loadCheckoutFile util

## 0.22.0

### Minor Changes

- d3f1a1a: Restructure `openfn.yaml` to make it safer for merging on github.

  Any checkout state (basically anything under the project key) have been moved into a new `.openfn` folder, which should not be tracked.

  `openfn.yaml` now just contains workspace-wide configuration.

### Patch Changes

- e90bfde: Handle multiple local copies of the same project without reporting id conflicts
- d3f1a1a: Track collections in resources.yaml

## 0.21.0

### Minor Changes

- dd7832e: Manage project channels locally through a new resources.yaml file

### Patch Changes

- 8f459f1: Remove trigger.enabled from project spec representations
- dd7832e: Project diff now returns { workflows, resources } and includes channel changes
- Updated dependencies [8f459f1]
- Updated dependencies [dd7832e]
  - @openfn/lexicon@2.4.7

## 0.20.4

### Patch Changes

- c3464ed: deploy v2: Fix an issue where a cron trigger's `cron_cursor_job_id` is sent as a step id instead of a UUID, so Lightning rejects the deploy

## 0.20.3

### Patch Changes

- 865afc2: Fix an issue where a cron trigger's cursor job reference wasn't mapped to the correct step
- 4800227: Fix an issue where edges aren't properly removed

## 0.20.2

### Patch Changes

- 27ecb7b: Fix an issue where a step's credential reference or edges could be silently dropped or left stale during a project merge
- 02ed700: Fix an issue where serializing a project without credential uuids to app state causes credentials on job bodies to be lost
- 02ed700: Enable projects loaded from state files to be stateless
- ea8b213: - Fix an issue where removing a workflow triggers an error on merge
  - Allow Workflows to track deleted entities internally via the `removed` index
  - Recognise `delete` state on workflows, steps and edges when parsing from/to app state
- 02ed700: Fix an issue where --name doesn't apply to a project loaded from file
- Updated dependencies [02ed700]
- Updated dependencies [ea8b213]
  - @openfn/lexicon@2.4.5

## 0.20.1

### Patch Changes

- f1942eb: deploy v2: Fix an issue where collections are not synced when deploying to another project

## 0.20.0

### Minor Changes

- 89324cc: Support project collections as first-class, mergeable project data.

### Patch Changes

- Updated dependencies [8157adf]
  - @openfn/lexicon@2.4.4

## 0.19.0

### Minor Changes

- b5cf7b5: Include a webhook's custom path in the workflow version hash

## 0.18.1

### Patch Changes

- d3213e6: Fix an issue where new workflows do not get assigned a UUID

## 0.18.0

### Minor Changes

- ac44559: Improve `openfn compile` for unit-testing job code

  - Add `--exports-only` to strip adaptor operation calls, keeping only exported declarations
  - Compile whole projects (or a single workflow by name) to `dist/` as `.mjs` files
  - Add `--clean` to remove the output folder before compiling
  - Add `--workspace` support (as in `openfn execute` and `openfn project`)
  - Support a `dirs.compiled` key in the workspace config (openfn.yaml) to set the output folder
  - Watch mode now respects the configured workflows and output directories

### Patch Changes

- Updated dependencies [ac44559]
  - @openfn/lexicon@2.4.0

## 0.17.2

### Patch Changes

- 9837e9b: Export detectVersion utility

## 0.17.1

### Patch Changes

- 25e01c9: Set the correct alias on the checked out project
- Updated dependencies [25e01c9]
  - @openfn/lexicon@2.2.1

## 0.17.0

### Minor Changes

- 757f009: Add support for channels

### Patch Changes

- 757f009: Support more trigger keys
- Updated dependencies [757f009]
- Updated dependencies [757f009]
  - @openfn/lexicon@2.2.0

## 0.16.0

### Minor Changes

- aade583: Add support for channels

### Patch Changes

- d43bab9: Support more trigger keys
- Updated dependencies [aade583]
- Updated dependencies [d43bab9]
  - @openfn/lexicon@2.2.0

## 0.15.2

### Patch Changes

- Include version number in serialized project files

## 0.15.1

### Patch Changes

- Update type interfaces to match new portability spec.
- Updated dependencies [728e6cb]
  - @openfn/lexicon@2.0.0

## 0.15.0

### Minor Changes

- 5b5d016: Add workflow-diff function

## 0.14.5

### Patch Changes

- b2e7b98: Include `webhook_reply` and `cron_cursor_job_id` in workflow version hashes.

## 0.14.4

### Patch Changes

- 5981876: Security updates
- Updated dependencies [5981876]
  - @openfn/lexicon@1.4.2
  - @openfn/logger@1.1.2

## 0.14.3

### Patch Changes

- Fix an issue where new credentials are not properly merged into sandboxes or projects

## 0.14.2

### Patch Changes

- cbe2800: Suppress error message when generating app state without a credentials.yaml

## 0.14.1

### Patch Changes

- 58a9919: Fix an issue where added and removed workflows are ignored by merge

## 0.14.0

### Minor Changes

- 1bbc8c4: Update credentials to use credential id, not UUID. This enables credentials to sync better with app projects.

  WARNING: existing credential maps will break after pulling after this change. Update your credential maps to index on the new id values rather than the UUIDs.

## 0.13.1

### Patch Changes

- 92c0b49: Allow project name to be overriden when loading from fs

## 0.13.0

- Add `onlyUpdated` flag to project merge
- Promote trigger `enabled` state
- Ensure edge labels are properly serialized to app state
- Fixes for workflow versions, bringing into line with Lightning
- 5771665: Support forked_from metadata key in openfn.yaml

## 0.12.1

### Patch Changes

- 090fbf3: Workspace: add getters for project and workflow paths
- a23e4e7: Fix an issue where workflow history is dropped during merge
- 8c55995: When checking out new projects, only delete the files necessary

## 0.12.0

### Minor Changes

- e33e362: Update v1 provisioner project structure (workflows, jobs, edges and triggers as record, not array)

### Patch Changes

- 1b5e837: Include project name in openfn.yaml
- Updated dependencies [e33e362]
- Updated dependencies [ef06f98]
  - @openfn/lexicon@1.4.0

## 0.11.0

### Minor Changes

- d1a0e7c: Allow workflows to be run directly through a project

## 0.10.1

### Patch Changes

- f089f8d: Map edge conditions so that they are compatible with CLI

## 0.10.0

### Minor Changes

- 4cc799b: Add support for aliases (replaces env)

### Patch Changes

- 3e63c08: Map project_credential_id to configuration
- 4cc799b: Project: remove `getIdentifier()` in favour of `qname` (qualified name)

## 0.9.3

### Patch Changes

- Updated dependencies [c70369b]
  - @openfn/logger@1.1.1

## 0.9.2

### Patch Changes

- 6766d96: Fixed an issue where credentials can get dropped in `deploy --beta`

## 0.9.1

### Patch Changes

- 72f18b1: Add a new project.yaml structure, which is the default "v2 state" used by each project. For now, this mirrors the internal structure of the runtime, rather than Lightning's structure
- Updated dependencies [72f18b1]
- Updated dependencies [2cc28a6]
  - @openfn/lexicon@1.2.7
  - @openfn/logger@1.1.0

## 0.9.0

### Minor Changes

- e93ec75: When generating props, write unexpected stuff to the .openfn object

### Patch Changes

- 5630eca: Fix an issue serialising keychain_credential_id to statefiles

## 0.8.1

### Patch Changes

- 2ebd35e: In the project generator, allow node properties to include underscores and dashes
- 27fdc42: Ensure that serialized state files have sorted arrays (enables better diffs)

## 0.8.0

### Minor Changes

- e427771: New additions to project generator:

  - Support edge properties `x-(enabled=false)-y`
  - Parse property values as boolean and unsigned int
  - Support chained attributes on workflows, like `@options.concurrency=2`

## 0.7.2

### Patch Changes

- 88f7f80: Read project files from JSON
- 435d55c: Allow project generator to generate uuids for project and workflow
- 64b6d4a: Ensure config.dirs is properly respected
- Updated dependencies
  - @openfn/lexicon@1.2.6

## 0.7.1

### Patch Changes

- 8632629: Internal refactor for clarity

## 0.7.0

### Minor Changes

- 16da2ef: Warn when merging two projects might result in lost work

### Patch Changes

- 16da2ef: Internal refactoring for clarity and cleaner APIs

## 0.6.1

### Patch Changes

- f955548: On merge, warn when projects may have diverged
- edfc759: Refactor project.repo to project.config
- 329d29d: Include `source_trigger_id` in generated workflows (for lightning compatibility)

## 0.6.0

### Minor Changes

- Add version hashes for workflows

## 0.5.1

### Patch Changes

- 81b97c3: Allow projects to be loaded directly from a file
- 43be979: Fix an issue loading the ohm grammer
- 25c7a2b: Allow a UUID map to be passed to the project generator
- 04a89e2: Add support for dirs in config
- 7d16875: When merging, allow the source project to specified as a path to a project file
- Updated dependencies [1f8d65e]
  - @openfn/lexicon@1.2.4

## 0.5.0

### Minor Changes

- 49caf75: Add project and workflow generator utility

## 0.4.1

### Patch Changes

- add getProjectPath

## 0.4.0

### Minor Changes

- 14b0b58: Export project generator

## 0.3.1

### Patch Changes

- ca3d6ca: Fix an issue pulling projects with pull --beta

## 0.3.0

### Minor Changes

- 7ae519b: Add Workspace class for Repo management

## 0.2.0

### Minor Changes

- Add support for merging projects

## 0.1.1

### Patch Changes

- Update dependencies
- Updated dependencies
  - @openfn/lexicon@1.2.3
  - @openfn/logger@1.0.6

## 0.1.0

- Initial release of project, with basic capability to sync fs and app state
