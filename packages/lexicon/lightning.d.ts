import type { LogLevel, SanitizePolicies } from '@openfn/logger';
import { LegacyJob, State } from './core';
import { Channel } from './portability';

export const API_VERSION: number;

type StepId = string;

type TimeInMicroSeconds = string;

/**
 * Type definitions for Lightning and Worker interfaces
 *
 * This is the lightning-worker contract
 *
 * It is helpful to have these in the lexicon to avoid a circular dependency between lightning and the worker
 * It's also kinda nice that the contract isn't in the worker itself, it's on neutral ground
 */

/**
 * The Lightning Plan is the data structure sent by lightning in response
 * to the fetch:plan event. It represents a single Run, or an execution
 * of a workflow given some input dataclip.
 *
 * This structure is converted by the Worker into a runtime ExecutionPlan (as found in Core)
 */
export type LightningPlan = {
  /** The Lightning UUID for this Run (not the same as the workflow id/UUID) */
  id: string;

  /** The human readable name of the workflow. Not currently sent by Lightning. */
  name?: string;

  /** The id of the project which owns this plan */
  project_id?: string;

  dataclip_id: string;
  starting_node_id: string;

  triggers: LightningTrigger[];
  jobs: LightningJob[];
  edges: LightningEdge[];

  options?: LightningPlanOptions;

  globals?: string;

  meta?: LightningPlanMeta;
};

export type LightningPlanMeta = {
  work_order_id?: string;
  workflow_id?: string;
  project_id?: string;
};

/**
 * These are options that can be sent to the worker with an execution plan
 * They broadly map to the Workflow Options that are fed straight into the runtime
 * and saved to the plan itself
 * (although at the time of writing timeout is handled by the worker, not the runtime)
 */
export type LightningPlanOptions = {
  run_timeout_ms?: number;
  sanitize?: SanitizePolicies;
  start?: StepId;
  output_dataclips?: boolean;

  run_memory_limit_mb?: number;
  state_limit_mb?: number;
  payload_limit_mb?: number;
  log_payload_limit_mb?: number;
  job_log_level?: LogLevel;
};

/**
 * This is a Job or Trigger node in a Lightning plan,
 * AKA a Step.
 *
 * Sticking with the Node/Edge semantics to help distinguish the
 * Lightning and runtime typings
 */
export interface LightningNode {
  id: string;
  name?: string;
  body?: string;
  adaptor?: string;
  credential?: any;
  credential_id?: string;
  state?: State;
}

export interface LightningTrigger extends LightningNode {
  type: 'webhook' | 'cron';
}

export interface LightningJob extends LightningNode {
  adaptor: string;
}

/**
 * This is a Path (or link) between two Jobs in a Plan.
 *
 * Sticking with the Node/Edge semantics to help distinguish the
 * Lightning and runtime typings
 */
export interface LightningEdge {
  id: string;
  source_job_id?: string;
  source_trigger_id?: string;
  target_job_id: string;
  condition?: 'always' | 'on_job_success' | 'on_job_failure' | string;
  name?: string;
  error_path?: boolean;
  errors?: any;
  enabled?: boolean;
}

export type DataClip = Record<string, any>;

export type Credential = Record<string, any>;

// TODO export reason strings from this repo
// and explain what each reason means
export type ExitReasonStrings =
  | 'success'
  | 'fail'
  | 'crash'
  | 'kill'
  | 'cancel'
  | 'exception';

export type CONNECT = 'socket:connect';

// client left or joined a channel
export type CHANNEL_JOIN = 'socket:channel-join';
export type CHANNEL_LEAVE = 'socket:channel-leave';

// Queue Channel

// This is the event name
export type CLAIM = 'claim';

// This is the payload in the message sent to lightning
export type ClaimPayload = {
  demand?: number;
  worker_name: string | null;
  queues?: string[];
};

// This is the response from lightning
export type ClaimReply = { runs: Array<ClaimRun> };
export type ClaimRun = { id: string; token: string };

// Run channel

export type GET_PLAN = 'fetch:plan';
export type GET_CREDENTIAL = 'fetch:credential';
export type GET_DATACLIP = 'fetch:dataclip';
export type RUN_START = 'run:start';
export type RUN_COMPLETE = 'run:complete';
export type RUN_LOG = 'run:log';
export type STEP_START = 'step:start';
export type STEP_COMPLETE = 'step:complete';

export type ExitReason = {
  reason: ExitReasonStrings;
  error_message: string | null;
  error_type: string | null;
};

export type GetPlanPayload = void; // no payload
export type GetPlanReply = LightningPlan;

export type GetCredentialPayload = { id: string };
// credential in-line, no wrapper, arbitrary data
export type GetCredentialReply = {};

export type GetDataclipPayload = { id: string };
export type GetDataClipReply = Uint8Array; // represents a json string Run

export type RunStartPayload = {
  timestamp: TimeInMicroSeconds;
}; // no payload
export type RunStartReply = {}; // no payload

export type RunCompletePayload = ExitReason & {
  timestamp: TimeInMicroSeconds;
  final_dataclip_id?: string; // Single-leaf: reuse the step's output dataclip
  final_state?: any; // Multi-leaf: aggregated final state keyed by step id
};
export type RunCompleteReply = undefined;

export type RunLogLine = {
  message: Array<string | object>;
  timestamp: TimeInMicroSeconds;
  level?: string;
  source?: string; // namespace
  step_id?: string;
};

export type RunLogPayload = {
  run_id: string;
  logs: RunLogLine[];
};

export type LegacyRunLogPayload = {
  run_id: string;
} & RunLogLine;

export type RunLogReply = void;

export type StepStartPayload = {
  job_id: string;
  step_id: string;
  run_id?: string;
  input_dataclip_id?: string;
  timestamp: TimeInMicroSeconds;
};
export type StepStartReply = void;

export type WebhookResponse = {
  status?: number;
  body?: Record<string, any> | any[];
};

export type StepCompletePayload = ExitReason & {
  run_id?: string;
  job_id: string;
  step_id: string;
  dataclip_size_mb?: string;
  output_dataclip?: string;
  output_dataclip_id?: string;
  output_dataclip_error?: 'DATACLIP_TOO_LARGE';
  thread_id?: string;
  mem: {
    job: number;
    system: number;
  };
  duration: number;
  timestamp: TimeInMicroSeconds;
  webhook_response?: WebhookResponse;
};
export type StepCompleteReply = void;

// This needs to describe the data structures coming out of lightning
// they've been copied out of deploy but they don't seem accurate
export namespace Provisioner {
  export type Project = Project_v1;

  export interface Project_v1 {
    id: string;
    name: string;
    description: string | null;

    workflows: Record<string, Workflow>;
    concurrency?: any; // TODO

    project_credentials: Array<{ id: string; name: string; owner: string }>;

    // this is clearly wrong?
    //collections: Record<string | symbol, Collection>;
    // should be an array of something?
    collections: any[];

    channels?: Channel[];

    // serverside metadata
    inserted_at?: string;
    updated_at?: string;
    scheduled_deletion: string | null;

    // app options
    allow_support_access?: boolean;
    requires_mfa?: boolean;
    retention_policy?: string;
    history_retention_period: string | null;
    dataclip_retention_period: string | null;

    env?: string;
    color?: string;
    parent_id?: string;
  }

  export interface Workflow {
    id: string;
    name: string;
    jobs: Record<string, Job>;
    triggers: Record<string, Trigger>;
    edges: Record<string, Edge>;
    delete?: boolean;
    project_id?: string;

    version_history?: string[];

    concurrency?: null; // TODO
    lock_version?: number;
    inserted_at?: string;
    updated_at?: string;
    deleted_at: string | null;

    positions?: Record<string, { x: number; y: number }>;
  }

  export type Collection = {
    id: string;
    name: string;
    delete?: boolean;
  };

  export type Credential = {
    id: string;
    name: string;
    owner: string;
  };

  export type Job = {
    id: string;
    name: string;
    adaptor: string;
    body: string;
    project_credential_id: string | null;
    // Absent when unknown: older Lightning versions don't return it
    keychain_credential_id?: string | null;
    delete?: boolean;
  };

  export type WebhookResponseConfig = {
    error_code: number | null;
    success_code: number | null;
  };

  export type Trigger = {
    id: string;
    type: string;
    custom_path?: string | null;
    cron_expression?: string;
    cron_cursor_job_id?: string | null;
    webhook_reply?: 'before_start' | 'after_completion';
    webhook_response_config?: WebhookResponseConfig | null;
    delete?: boolean;
    enabled?: boolean;
    kafka_configuration?: KafkaConfiguration;
  };

  export type Edge = {
    id: string;
    condition_type: string;
    condition_expression?: string | null;
    condition_label?: string | null;
    source_job_id?: string | null;
    source_trigger_id: string | null;
    target_job_id: string;
    enabled?: boolean;
    delete?: boolean;
  };

  export type KafkaConfiguration = {
    hosts: [string, string];
    topics: string[];
    initial_offset_reset_policy: string;
    connect_timeout: number;
  };
}
