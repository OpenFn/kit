# lexicon

## 2.4.8

### Patch Changes

- f093faa: Fix deploying a project removing the keychain credential from every step

## 2.4.7

### Patch Changes

- 8f459f1: Remove trigger.enabled from project spec representations
- dd7832e: Manage project channels locally through a new resources.yaml file

## 2.4.6

### Patch Changes

- 60a22f3: Remove unused production dependencies

## 2.4.5

### Patch Changes

- 02ed700: Project credentials can optionally have a UUID
- ea8b213: Recognize delete key in provisioner state

## 2.4.4

### Patch Changes

- 8157adf: Add collections to project meta in openfn.yaml

## 2.4.3

### Patch Changes

- b5cf7b5: Add `custom_path` to the trigger types

## 2.4.2

### Patch Changes

- 7398d41: Support dataclipSize

## 2.4.1

### Patch Changes

- e3ddfef: Support metadata on the run object

## 2.4.0

### Minor Changes

- ac44559: Improve `openfn compile` for unit-testing job code

  - Add `--exports-only` to strip adaptor operation calls, keeping only exported declarations
  - Compile whole projects (or a single workflow by name) to `dist/` as `.mjs` files
  - Add `--clean` to remove the output folder before compiling
  - Add `--workspace` support (as in `openfn execute` and `openfn project`)
  - Support a `dirs.compiled` key in the workspace config (openfn.yaml) to set the output folder
  - Watch mode now respects the configured workflows and output directories

## 2.3.0

### Minor Changes

- 8ebc086: Add support for state memory limit via worker

## 2.2.1

### Patch Changes

- 25e01c9: Allow project.alias to be null

## 2.2.0

### Minor Changes

- 757f009: Add support for channels
- 757f009: Support `cron_cursor_job_id`, `webhook_reply` and `webhook_response_config` in Provisioner types

## 2.1.0

### Minor Changes

- e453f6a: Support webhook_response in step:complete event when data available in results

## 2.0.0

### Major Changes

- 728e6cb: Introduce a formal Portabilty schema

## 1.5.0

### Minor Changes

- Accept project id on workflow (for use with collections)

## 1.4.2

### Patch Changes

- 5981876: Security updates

## 1.4.1

### Patch Changes

- Add `enabled` flag to Triggers

## 1.4.0

### Minor Changes

- e33e362: Update v1 provisioner project structure (workflows, jobs, edges and triggers as record, not array)

### Patch Changes

- ef06f98: Support sandboxy keys in serialized projects

## 1.3.0

### Minor Changes

- 5417e97: Accept log-payload-limit-mb (defaults to 1mb)

## 1.2.7

### Patch Changes

- 72f18b1: Add a new project.yaml structure, which is the default "v2 state" used by each project. For now, this mirrors the internal structure of the runtime, rather than Lightning's structure

## 1.2.6

### Patch Changes

- Update types for projects

## 1.2.5

### Patch Changes

- 09dd4b2: - Add `final_state` object to `workflow:complete` event
  - Remove unused `final_dataclip_id` from `workflow:complete` payload

## 1.2.4

### Patch Changes

- 1f8d65e: Clarify naming conventions for id/name

## 1.2.3

### Patch Changes

- Update dependencies

## 1.2.2

### Patch Changes

- Sync types

## 1.2.1

### Patch Changes

- On claim, rename pod_name to worker_name

## 1.2.0

### Minor Changes

- 1857b46: Allow configuration of job log level

## 1.1.0

### Minor Changes

- 44f7f57: Bump API_VERSION to 1.2 (timestamps on events)

## 1.0.2

### Patch Changes

- afcd041: Add type for SerializedErrors and deprecate ErrorReport

## 1.0.1

### Patch Changes

- 2216720: Update lightning plan options to use snake case

## 1.0.0

### Major Changes

First release of the lexicon
