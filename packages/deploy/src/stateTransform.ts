import crypto from 'crypto';
import { deepClone } from 'fast-json-patch';
import {
  CredentialState,
  ProjectPayload,
  ProjectSpec,
  ProjectState,
  SpecEdge,
  SpecJobBody,
  StateEdge,
  StateKafkaHost,
  WorkflowSpec,
  WorkflowState,
} from './types';
import {
  isEmpty,
  pickKeys,
  splitZip,
  hyphenate,
  reduceByKey,
  assignIfTruthy,
} from './utils';
import { DeployError } from './deployError';

function stringifyJobBody(body: SpecJobBody): string {
  if (typeof body === 'object') {
    return body.content;
  } else {
    return body;
  }
}

function transformSpecKafkaHost(hosts: string[] = []): StateKafkaHost[] {
  function isValidHost(value: string): boolean {
    const regex = /^[^:]+:\d+$/;
    return regex.test(value);
  }

  return hosts.map((host) => {
    if (!isValidHost(host)) {
      throw new DeployError(
        `Kafka host must be specified in the format host:port, found: ${host}`,
        'VALIDATION_ERROR'
      );
    }
    const [hostname, port] = host.split(':');
    return [hostname, port];
  });
}

function getStateJobCredential(
  specJobCredential: string,
  stateCredentials: ProjectState['project_credentials']
): string {
  if (!stateCredentials[specJobCredential]) {
    throw new DeployError(
      `Could not find a credential with name: ${specJobCredential}`,
      'VALIDATION_ERROR'
    );
  }

  return stateCredentials[specJobCredential].id;
}

function getStateJob(
  specJob: string,
  stateJobs: WorkflowState['jobs']
): string {
  if (!stateJobs[specJob]) {
    throw new DeployError(
      `Could not find a job with key: ${specJob}`,
      'VALIDATION_ERROR'
    );
  }

  return stateJobs[specJob].id;
}

function mergeJobs(
  credentials: ProjectState['project_credentials'],
  stateJobs: WorkflowState['jobs'],
  specJobs: WorkflowSpec['jobs']
): WorkflowState['jobs'] {
  return Object.fromEntries(
    splitZip(stateJobs, specJobs || {}).map(([jobKey, stateJob, specJob]) => {
      if (specJob && !stateJob) {
        return [
          jobKey,
          {
            id: crypto.randomUUID(),
            name: specJob.name,
            adaptor: specJob.adaptor,
            body: stringifyJobBody(specJob.body),
            project_credential_id:
              specJob.credential &&
              getStateJobCredential(specJob.credential, credentials),
          },
        ];
      }

      if (!specJob && stateJob) {
        return [jobKey, { id: stateJob.id, delete: true }];
      }

      if (specJob && stateJob) {
        return [
          jobKey,
          {
            id: stateJob.id,
            name: specJob.name,
            adaptor: specJob.adaptor,
            body: stringifyJobBody(specJob.body),
            project_credential_id:
              specJob.credential &&
              getStateJobCredential(specJob.credential, credentials),
          },
        ];
      }

      throw new DeployError(
        `Invalid job spec or corrupted state for job with key: ${String(
          jobKey
        )}`,
        'VALIDATION_ERROR'
      );
    })
  );
}

// Given two objects, find the value of a key in the first object, or the second
// object, falling back to a default value.
function pickValue(
  first: Record<string, any>,
  second: Record<string, any>,
  key: string,
  defaultValue: any
): any {
  if (key in first) {
    return first[key];
  }

  if (key in second) {
    return second[key];
  }

  return defaultValue;
}

function mergeTriggers(
  jobs: WorkflowState['jobs'],
  stateTriggers: WorkflowState['triggers'],
  specTriggers: WorkflowSpec['triggers']
): WorkflowState['triggers'] {
  return Object.fromEntries(
    splitZip(stateTriggers, specTriggers!).map(
      ([triggerKey, stateTrigger, specTrigger]) => {
        if (specTrigger && !stateTrigger) {
          const trigger: any = {
            id: crypto.randomUUID(),
            ...pickKeys(specTrigger, ['type', 'enabled']),
          };

          // `type` is optional in a spec and defaults to webhook, so the
          // resolved type is what decides, not what the spec wrote.
          const specType = specTrigger.type ?? 'webhook';

          if (specType === 'webhook' && specTrigger.custom_path !== undefined) {
            trigger.custom_path = specTrigger.custom_path;
          }

          if (specTrigger.type === 'webhook' && specTrigger.webhook_reply) {
            trigger.webhook_reply = specTrigger.webhook_reply;
          }
          if (
            specTrigger.type === 'webhook' &&
            specTrigger.webhook_response_config
          ) {
            trigger.webhook_response_config =
              specTrigger.webhook_response_config;
          }

          if (specTrigger.type === 'cron') {
            trigger.cron_expression = specTrigger.cron_expression;

            if (specTrigger.cron_cursor_job) {
              trigger.cron_cursor_job_id = getStateJob(
                specTrigger.cron_cursor_job,
                jobs
              );
            }
          }

          if (specTrigger.type === 'kafka') {
            trigger.kafka_configuration = {
              ...specTrigger.kafka_configuration,
              hosts: transformSpecKafkaHost(
                specTrigger.kafka_configuration?.hosts
              ),
            };
          }

          return [triggerKey, trigger];
        }

        if (!specTrigger && stateTrigger) {
          return [triggerKey, { id: stateTrigger!.id, delete: true }];
        }

        // prefer spec, but use state if spec is missing, or default
        const trigger: any = {
          id: stateTrigger!.id,
          type: pickValue(specTrigger!, stateTrigger!, 'type', 'webhook'),
          enabled: pickValue(specTrigger!, stateTrigger!, 'enabled', true),
        };

        // Only when the spec says something. An absent key means "leave it
        // alone", so deploying a spec written before custom paths existed does
        // not wipe a path set through the app. A blank one clears it.
        if (
          trigger.type === 'webhook' &&
          specTrigger &&
          specTrigger.custom_path !== undefined
        ) {
          trigger.custom_path = specTrigger.custom_path;
        }

        if (specTrigger!.type === 'webhook' && specTrigger!.webhook_reply) {
          trigger.webhook_reply = specTrigger!.webhook_reply;
        }
        if (
          specTrigger!.type === 'webhook' &&
          specTrigger!.webhook_response_config
        ) {
          trigger.webhook_response_config =
            specTrigger!.webhook_response_config;
        }

        if (specTrigger!.type === 'cron') {
          trigger.cron_expression = specTrigger!.cron_expression;

          if (specTrigger!.cron_cursor_job) {
            trigger.cron_cursor_job_id = getStateJob(
              specTrigger!.cron_cursor_job,
              jobs
            );
          }
        }

        if (specTrigger!.type === 'kafka') {
          trigger.kafka_configuration = {
            ...specTrigger!.kafka_configuration,
            hosts: transformSpecKafkaHost(
              specTrigger!.kafka_configuration?.hosts ?? []
            ),
          };
        }

        return [triggerKey, trigger];
      }
    )
  );
}

function mergeEdges(
  { jobs, triggers }: Pick<WorkflowState, 'jobs' | 'triggers'>,
  stateEdges: WorkflowState['edges'],
  specEdges: WorkflowSpec['edges']
): WorkflowState['edges'] {
  return Object.fromEntries(
    splitZip(stateEdges, specEdges || {}).map(
      ([edgeKey, stateEdge, specEdge]) => {
        // build a 'new edge', based off the spec and existing jobs and triggers
        function convertToStateEdge(
          jobs: WorkflowState['jobs'],
          triggers: WorkflowState['triggers'],
          specEdge: SpecEdge,
          id: string
        ): StateEdge {
          const edge: StateEdge = assignIfTruthy(
            {
              id,
              condition_type: specEdge.condition_type ?? null,
              target_job_id: jobs[specEdge.target_job ?? -1]?.id ?? '',
              enabled: pickValue(specEdge, stateEdge || {}, 'enabled', true),
            },
            {
              condition_type: specEdge.condition_type,
              condition_expression: specEdge.condition_expression,
              condition_label: specEdge.condition_label,
              source_job_id: jobs[specEdge.source_job ?? -1]?.id,
              source_trigger_id: triggers[specEdge.source_trigger ?? -1]?.id,
            }
          );

          return edge;
        }

        if (specEdge && !stateEdge) {
          return [
            edgeKey,
            convertToStateEdge(jobs, triggers, specEdge, crypto.randomUUID()),
          ];
        }

        if (!specEdge && stateEdge) {
          return [edgeKey, { id: stateEdge.id, delete: true }];
        }

        return [
          edgeKey,
          convertToStateEdge(jobs, triggers, specEdge!, stateEdge!.id),
        ];
      }
    )
  );
}

// Prepare the next state, based on the current state and the spec.
export function mergeSpecIntoState(
  oldState: ProjectState,
  spec: ProjectSpec
): ProjectState {
  const nextCredentials = Object.fromEntries(
    splitZip(oldState.project_credentials || {}, spec.credentials || {}).map(
      ([credentialKey, stateCredential, specCredential]) => {
        if (specCredential && !stateCredential) {
          return [
            credentialKey,
            {
              id: crypto.randomUUID(),
              name: specCredential.name,
              owner: specCredential.owner,
            },
          ];
        }

        if (specCredential && stateCredential) {
          return [
            credentialKey,
            {
              id: stateCredential.id,
              name: specCredential.name,
              owner: specCredential.owner,
            },
          ];
        }

        throw new DeployError(
          `Invalid credential spec or corrupted state for credential: ${
            stateCredential?.name || specCredential?.name
          } (${stateCredential?.owner || specCredential?.owner})`,
          'VALIDATION_ERROR'
        );
      }
    )
  );

  const nextCollections = Object.fromEntries(
    splitZip(oldState.collections || {}, spec.collections || {}).map(
      ([collectionKey, stateCollection, specCollection]) => {
        if (specCollection && !stateCollection) {
          return [
            collectionKey,
            {
              id: crypto.randomUUID(),
              name: specCollection.name,
            },
          ];
        }

        if (specCollection && stateCollection) {
          return [
            collectionKey,
            {
              id: stateCollection.id,
              name: specCollection.name,
            },
          ];
        }

        if (!specCollection && stateCollection) {
          return [collectionKey, { id: stateCollection.id, delete: true }];
        }

        throw new DeployError(
          `Invalid collection spec or corrupted state for collection: ${
            stateCollection?.name || specCollection?.name
          }`,
          'VALIDATION_ERROR'
        );
      }
    )
  );
  const nextChannels = Object.fromEntries(
    splitZip(oldState.channels || {}, spec.channels || {}).map(
      ([channelKey, stateChannel, specChannel]) => {
        if (specChannel && !stateChannel) {
          return [
            channelKey,
            {
              id: crypto.randomUUID(),
              name: specChannel.name,
              destination_url: specChannel.destination_url,
              enabled: specChannel.enabled,
              destination_credential_id:
                specChannel.destination_credential &&
                getStateJobCredential(
                  specChannel.destination_credential,
                  nextCredentials
                ),
            },
          ];
        }

        if (specChannel && stateChannel) {
          return [
            channelKey,
            {
              id: stateChannel.id,
              name: specChannel.name,
              destination_url: specChannel.destination_url,
              enabled: specChannel.enabled,
              destination_credential_id:
                specChannel.destination_credential &&
                getStateJobCredential(
                  specChannel.destination_credential,
                  nextCredentials
                ),
            },
          ];
        }

        if (!specChannel && stateChannel) {
          return [channelKey, { id: stateChannel.id, delete: true }];
        }

        throw new DeployError(
          `Invalid channel spec or corrupted state for channel: ${
            stateChannel?.name || specChannel?.name
          }`,
          'VALIDATION_ERROR'
        );
      }
    )
  );

  const nextWorkflows = Object.fromEntries(
    splitZip(oldState.workflows, spec.workflows).map(
      ([workflowKey, stateWorkflow, specWorkflow]) => {
        const nextJobs = mergeJobs(
          nextCredentials,
          stateWorkflow?.jobs || {},
          specWorkflow?.jobs || {}
        );

        const nextTriggers = mergeTriggers(
          nextJobs,
          stateWorkflow?.triggers || {},
          specWorkflow?.triggers || {}
        );

        const nextEdges = mergeEdges(
          deepClone({ jobs: nextJobs, triggers: nextTriggers }),
          stateWorkflow?.edges || {},
          specWorkflow?.edges || {}
        );

        if (specWorkflow && isEmpty(stateWorkflow || {})) {
          return [
            workflowKey,
            {
              id: crypto.randomUUID(),
              name: specWorkflow.name,
              jobs: nextJobs,
              triggers: nextTriggers,
              edges: nextEdges,
            },
          ];
        }

        if (!specWorkflow && !isEmpty(stateWorkflow || {})) {
          return [workflowKey, { id: stateWorkflow!.id, delete: true }];
        }

        return [
          workflowKey,
          {
            ...stateWorkflow,
            id: stateWorkflow!.id,
            name: specWorkflow!.name,
            jobs: nextJobs,
            triggers: nextTriggers,
            edges: nextEdges,
          },
        ];
      }
    )
  );

  const projectState: Partial<ProjectState> = {
    ...oldState,
    id: oldState.id || crypto.randomUUID(),
    name: spec.name,
    workflows: nextWorkflows,
    project_credentials: nextCredentials,
    collections: nextCollections,
    channels: nextChannels,
  };

  if (spec.description) projectState.description = spec.description;

  return projectState as ProjectState;
}

export function getStateFromProjectPayload(
  project: ProjectPayload
): ProjectState {
  const workflows = reduceByKey('name', project.workflows, (wf) => {
    const { triggers, jobs, edges, ...workflowData } = wf;
    const stateWorkflow = {
      ...workflowData,
    } as Partial<WorkflowState>;

    stateWorkflow.triggers = reduceByKey('type', wf.triggers!);
    stateWorkflow.jobs = reduceByKey('name', wf.jobs);
    stateWorkflow.edges = wf.edges.reduce((obj, edge) => {
      let sourceName;
      if (edge.source_trigger_id) {
        const t = wf.triggers.find((t) => t.id === edge.source_trigger_id)!;
        sourceName = t.type;
      } else {
        const job = wf.jobs.find((e) => e.id === edge.source_job_id)!;
        sourceName = job.name;
      }
      const target = wf.jobs.find((j) => j.id === edge.target_job_id)!;

      const name = hyphenate(`${sourceName}->${hyphenate(target.name)}`);
      obj[name] = edge;
      return obj;
    }, {} as Record<string, StateEdge>);

    return stateWorkflow as WorkflowState;
  });

  const project_credentials = (project.project_credentials || []).reduce(
    (acc, credential) => {
      const key = hyphenate(`${credential.owner} ${credential.name}`);
      acc[key] = credential;
      return acc;
    },
    {} as Record<string, CredentialState>
  );

  const collections = reduceByKey('name', project.collections || []);

  const channels = reduceByKey('name', project.channels || []);

  return {
    ...project,
    collections,
    channels,
    project_credentials,
    workflows,
  };
}

// Maps the server response to the state, merging the two together.
// The state object is keyed by strings, while the server response is a
// list of objects.
export function mergeProjectPayloadIntoState(
  state: ProjectState,
  project: ProjectPayload
): ProjectState {
  // TODO: should be raise an error if either the state or the server response
  // doesn't match? and/or when the server response is missing an item?

  const nextWorkflows = Object.fromEntries(
    idKeyPairs(project.workflows, state.workflows).map(
      ([key, nextWorkflow, _state]) => {
        const { id, name } = nextWorkflow;

        const jobs = Object.fromEntries(
          idKeyPairs(nextWorkflow.jobs, state.workflows[key].jobs).map(
            ([key, nextJob, _state]) => [key, nextJob]
          )
        );
        const triggers = Object.fromEntries(
          idKeyPairs(nextWorkflow.triggers, state.workflows[key].triggers).map(
            ([key, nextTrigger, _state]) => [key, nextTrigger]
          )
        );
        const edges = Object.fromEntries(
          idKeyPairs(nextWorkflow.edges, state.workflows[key].edges).map(
            ([key, nextEdge, _state]) => [key, nextEdge]
          )
        );

        return [
          key,
          {
            ...nextWorkflow,
            id,
            name,
            jobs,
            triggers,
            edges,
          },
        ];
      }
    )
  );

  const nextCredentials = Object.fromEntries(
    idKeyPairs(
      project.project_credentials || {},
      state.project_credentials || {}
    ).map(([key, nextCredential, _state]) => {
      return [key, nextCredential];
    })
  );

  const nextCollections = Object.fromEntries(
    idKeyPairs(project.collections || [], state.collections || {}).map(
      ([key, nextCollection, _state]) => {
        return [key, nextCollection];
      }
    )
  );

  const nextChannels = Object.fromEntries(
    idKeyPairs(project.channels || [], state.channels || {}).map(
      ([key, nextChannel, _state]) => {
        return [key, nextChannel];
      }
    )
  );

  return {
    ...project,
    collections: nextCollections,
    channels: nextChannels,
    project_credentials: nextCredentials,
    workflows: nextWorkflows,
  };
}

function idKeyPairs<P extends { id: string }, S extends { id: string }>(
  projectItems: P[],
  stateItems: Record<keyof S, S>
): [key: string, projectItem: P, stateItem: S][] {
  let pairs: [string, P, S][] = [];
  for (let i = 0; i < projectItems.length; i++) {
    const projectItem = projectItems[i];
    for (const [key, stateItem] of Object.entries(stateItems)) {
      if (projectItem.id === stateItem.id) {
        pairs.push([key, projectItem, stateItem]);
      }
    }
  }

  return pairs;
}

/**
 * Hide the trigger fields the payload does not carry, so a diff against the
 * server shows what will change and nothing else.
 *
 * Absence means "leave this alone", so a field held on the server and never
 * named in the spec is not a removal. Without this, `deploy` reports one for
 * every such field and stops saying "No changes to deploy".
 */
export function maskUnsentTriggerFields(
  current: ProjectPayload | null,
  next: ProjectPayload
): ProjectPayload | null {
  if (!current) return current;

  const sentTriggers = new Map<string, Record<string, unknown>>();

  for (const workflow of next.workflows ?? []) {
    for (const trigger of workflow.triggers ?? []) {
      if (trigger.id) {
        sentTriggers.set(trigger.id, trigger as Record<string, unknown>);
      }
    }
  }

  return {
    ...current,
    workflows: (current.workflows ?? []).map((workflow) => ({
      ...workflow,
      triggers: (workflow.triggers ?? []).map((trigger) => {
        const sent = sentTriggers.get(trigger.id);

        // A trigger on its way out, where the diff is the only place the user
        // sees what goes with it.
        if (!sent || sent.delete) return trigger;

        // The server clears fields by resolved type, so once the type or the
        // reply mode is changing, an absent key no longer means "leave alone".
        // Switching a webhook to cron retires its path whether the payload
        // mentions it or not, and the diff has to say so.
        const retypes =
          ('type' in sent && sent.type !== trigger.type) ||
          ('webhook_reply' in sent &&
            sent.webhook_reply !== trigger.webhook_reply);

        if (retypes) return trigger;

        return Object.fromEntries(
          Object.entries(trigger).filter(([key]) => key in sent)
        ) as typeof trigger;
      }),
    })),
  };
}

export function toProjectPayload(state: ProjectState): ProjectPayload {
  // convert the state into a payload that can be sent to the server
  // the server expects lists of jobs, triggers, and edges, so we need to
  // convert the keyed objects into lists.

  // A removed workflow must still be sent, as `{ id, delete: true }`:
  // Lightning raises if a document omits a workflow the project has.
  const workflows: ProjectPayload['workflows'] = Object.values(
    state.workflows
  ).map((workflow) => {
    if (workflow.delete) {
      return { id: workflow.id, delete: true } as any;
    }
    return {
      ...workflow,
      jobs: Object.values(workflow.jobs),
      triggers: Object.values(workflow.triggers),
      edges: Object.values(workflow.edges),
    };
  });

  const project_credentials: ProjectPayload['project_credentials'] =
    Object.values(state.project_credentials);

  const collections: ProjectPayload['collections'] = Object.values(
    state.collections
  );

  const channels: ProjectPayload['channels'] = Object.values(
    state.channels || {}
  );

  const { collections: _, channels: __, ...stateWithoutOptionals } = state;

  return {
    ...stateWithoutOptionals,
    project_credentials,
    workflows,
    ...(collections.length > 0 && { collections }),
    ...(channels.length > 0 && { channels }),
  };
}
