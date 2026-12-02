import test from 'ava';
import jp from 'jsonpath';
import {
  getStateFromProjectPayload,
  maskUnsentTriggerFields,
  mergeProjectPayloadIntoState,
  mergeSpecIntoState,
  toProjectPayload,
} from '../src/stateTransform';
import { ProjectPayload } from '../src/types';
import {
  fullExampleSpec,
  fullExampleState,
  lightningProjectPayload,
  lightningProjectState,
} from './fixtures';

test('toNextState adding a job', (t) => {
  const spec = {
    name: 'project-name',
    description: 'my test project',
    workflows: {
      'workflow-one': {
        name: 'workflow one',
        jobs: {
          'new-job': {
            name: 'new job',
            adaptor: '@openfn/language-adaptor',
            body: 'foo()',
          },
        },
        triggers: {
          'trigger-one': {
            type: 'cron',
            cron_expression: '0 0 1 1 *',
            enabled: false,
          },
        },
        edges: {},
      },
    },
  };

  const state = {
    workflows: {
      'workflow-one': {
        name: 'workflow one',
        jobs: {},
        triggers: {
          'trigger-one': {
            id: '57912d4a-13e5-4857-8e1b-473be3816fd8',
            enabled: true,
          },
        },
        edges: {},
        id: 'f6f61f17-060f-4549-b549-4e8e1b5c026a',
      },
    },
    id: 'ecb683d1-5e5a-4c4f-9165-e143e2eeeb48',
    name: 'project-name',
    description: 'my test project',
  };

  let result = mergeSpecIntoState(state, spec);

  t.deepEqual(result, {
    workflows: {
      'workflow-one': {
        name: 'workflow one',
        jobs: {
          'new-job': {
            id: getItem(result, 'jobs', 'new-job').id,
            name: 'new job',
            adaptor: '@openfn/language-adaptor',
            body: 'foo()',
            project_credential_id: undefined,
          },
        },
        triggers: {
          'trigger-one': {
            id: '57912d4a-13e5-4857-8e1b-473be3816fd8',
            type: 'cron',
            cron_expression: '0 0 1 1 *',
            enabled: false,
          },
        },
        edges: {},
        id: 'f6f61f17-060f-4549-b549-4e8e1b5c026a',
      },
    },
    id: 'ecb683d1-5e5a-4c4f-9165-e143e2eeeb48',
    name: 'project-name',
    description: 'my test project',
    project_credentials: {},
    collections: {},
    channels: {},
  });
});

test('toNextState deleting a credential', (t) => {
  const spec = {
    name: 'project-name',
    description: 'my test project',
    collections: {},
    workflows: {},
  };

  const state = {
    workflows: {},
    project_credentials: {},
    collections: {
      'test-collection': {
        id: 'f8e1c1e1-5c5a-4d9b-8e9f-4b2f6b1c2f4e',
        name: 'test-collection',
      },
    },
    id: 'ecb683d1-5e5a-4c4f-9165-e143e2eeeb48',
    name: 'project-name',
    description: 'my test project',
  };

  let result = mergeSpecIntoState(state, spec);

  t.deepEqual(result, {
    workflows: {},
    id: 'ecb683d1-5e5a-4c4f-9165-e143e2eeeb48',
    name: 'project-name',
    description: 'my test project',
    project_credentials: {},
    collections: {
      'test-collection': {
        id: 'f8e1c1e1-5c5a-4d9b-8e9f-4b2f6b1c2f4e',
        delete: true,
      },
    },
    channels: {},
  });
});

function getItem(result: {}, itemType: string, key: string) {
  const items = jp.query(result, `$..workflows[*].${itemType}["${key}"]`);

  if (items.length === 0) {
    throw new Error(`No ${itemType} found for key: ${key}`);
  }

  if (items.length > 1) {
    throw new Error(`Multiple items found for key: ${key}`);
  }

  return items[0];
}

test('toNextState with empty state', (t) => {
  const state = { workflows: {} };
  const spec = fullExampleSpec();
  let result = mergeSpecIntoState(state, spec);

  const expected = {
    id: result.id,
    name: 'my project',
    description: 'some helpful description',
    project_credentials: {},
    collections: {},
    channels: {},
    workflows: {
      'workflow-one': {
        id: jp.query(result, '$..workflows["workflow-one"].id')[0],
        name: 'workflow one',
        jobs: {
          'job-a': {
            id: getItem(result, 'jobs', 'job-a').id,
            adaptor: '@openfn/language-common@latest',
            name: 'job a',
            body: '',
            project_credential_id: null,
          },
          'job-b': {
            id: getItem(result, 'jobs', 'job-b').id,
            adaptor: '@openfn/language-common@latest',
            name: 'job b',
            body: '',
            project_credential_id: null,
          },
        },
        triggers: {
          'trigger-one': {
            id: getItem(result, 'triggers', 'trigger-one').id,
            type: 'cron',
            cron_expression: '0 0 1 1 *',
            enabled: true,
          },
        },
        edges: {
          'trigger-one->job-a': {
            id: getItem(result, 'edges', 'trigger-one->job-a').id,
            condition_type: 'always',
            source_trigger_id: getItem(result, 'triggers', 'trigger-one').id,
            target_job_id: getItem(result, 'jobs', 'job-a').id,
            enabled: true,
          },
          'job-a->job-b': {
            id: getItem(result, 'edges', 'job-a->job-b').id,
            condition_type: 'js_expression',
            condition_expression: 'state.data > 18',
            condition_label: 'not-minor',
            source_job_id: getItem(result, 'jobs', 'job-a').id,
            target_job_id: getItem(result, 'jobs', 'job-b').id,
            enabled: true,
          },
        },
      },
    },
  };

  t.deepEqual(result, expected);
});

test('toNextState with no changes', (t) => {
  const state = {
    id: 'be156ab1-8426-4151-9a18-4045142f9ec0',
    name: 'my project',
    description: 'for the humans',
    project_credentials: {},
    collections: {},
    channels: {},
    workflows: {
      'workflow-one': {
        id: '8124e88c-566f-472f-be38-363e588af55a',
        name: 'workflow one',
        jobs: {
          'new-job': {
            id: '68e172b8-1cca-4085-aadf-8534761ef7c2',
            name: 'new job',
            adaptor: '@openfn/language-adaptor',
            body: 'foo()',
            project_credential_id: undefined,
          },
        },
        triggers: {
          'trigger-one': {
            id: '71f0cbf1-4d8e-443e-afca-8a479ec281a1',
            type: 'cron',
            cron_expression: '0 0 1 1 *',
            enabled: true,
          },
        },
        edges: {},
      },
    },
  };

  const spec = {
    name: 'my project',
    description: 'for the humans',
    workflows: {
      'workflow-one': {
        name: 'workflow one',
        jobs: {
          'new-job': {
            name: 'new job',
            adaptor: '@openfn/language-adaptor',
            body: 'foo()',
          },
        },
        triggers: {
          'trigger-one': {
            type: 'cron',
            cron_expression: '0 0 1 1 *',
            enabled: true,
          },
        },
        edges: {},
      },
    },
  };

  let result = mergeSpecIntoState(state, spec);

  t.deepEqual(result, state);
});

test('toNextState with a new job', (t) => {
  const state = {
    id: 'be156ab1-8426-4151-9a18-4045142f9ec0',
    name: 'my project',
    description: 'for the humans',
    workflows: {
      'workflow-one': {
        id: '8124e88c-566f-472f-be38-363e588af55a',
        name: 'workflow one',
        jobs: {
          'job-a': {
            id: '68e172b8-1cca-4085-aadf-8534761ef7c2',
            name: 'job a',
          },
        },
        triggers: {
          'trigger-one': {
            id: '71f0cbf1-4d8e-443e-afca-8a479ec281a1',
            type: 'webhook',
          },
        },
        edges: {},
      },
    },
  };

  const spec = {
    name: 'my project',
    description: 'some other description',
    workflows: {
      'workflow-one': {
        name: 'workflow one',
        jobs: {
          'job-a': {
            name: 'job a',
            enabled: false,
            body: 'foo()',
            adaptor: '@openfn/language-adaptor',
          },
          'job-b': {
            name: 'job b',
          },
        },
        triggers: {
          'trigger-one': {
            type: 'webhook',
          },
        },
        edges: {},
      },
    },
  };
  let result = mergeSpecIntoState(state, spec);

  t.deepEqual(result, {
    id: 'be156ab1-8426-4151-9a18-4045142f9ec0',
    name: 'my project',
    description: 'some other description',
    project_credentials: {},
    collections: {},
    channels: {},
    workflows: {
      'workflow-one': {
        id: '8124e88c-566f-472f-be38-363e588af55a',
        name: 'workflow one',
        jobs: {
          'job-a': {
            id: '68e172b8-1cca-4085-aadf-8534761ef7c2',
            name: 'job a',
            body: 'foo()',
            adaptor: '@openfn/language-adaptor',
            project_credential_id: undefined,
          },
          'job-b': {
            id: getItem(result, 'jobs', 'job-b').id,
            name: 'job b',
            adaptor: undefined,
            body: undefined,
            project_credential_id: undefined,
          },
        },
        triggers: {
          'trigger-one': {
            id: '71f0cbf1-4d8e-443e-afca-8a479ec281a1',
            type: 'webhook',
            enabled: true,
          },
        },
        edges: {},
      },
    },
  });
});

test('toNextState removing a job and edge', (t) => {
  let existingState = fullExampleState();
  let spec = fullExampleSpec();

  delete spec.workflows['workflow-one'].jobs['job-b'];
  delete spec.workflows['workflow-one'].edges['job-a->job-b'];

  let result = mergeSpecIntoState(existingState, spec);

  jp.apply(
    existingState,
    '$.workflows["workflow-one"].jobs["job-b"]',
    (value) => {
      return { id: value.id, delete: true };
    }
  );

  jp.apply(
    existingState,
    '$.workflows["workflow-one"].edges["job-a->job-b"]',
    (value) => {
      return { id: value.id, delete: true };
    }
  );

  t.deepEqual(result, existingState);
});

test('toNextState deleting a whole workflow', (t) => {
  let existingState = fullExampleState();
  let spec = fullExampleSpec();

  delete spec.workflows['workflow-one'];

  let result = mergeSpecIntoState(existingState, spec);

  jp.apply(existingState, '$.workflows["workflow-one"]', (value) => ({
    id: value.id,
    delete: true,
  }));

  t.deepEqual(result, existingState);
});

test('toProjectPayload sends a deleted workflow as { id, delete: true }', (t) => {
  const existingState = fullExampleState();
  const spec = fullExampleSpec();
  const deletedId = existingState.workflows['workflow-one'].id;

  delete spec.workflows['workflow-one'];

  const payload = toProjectPayload(mergeSpecIntoState(existingState, spec));

  t.deepEqual(
    payload.workflows.find((w) => w.id === deletedId),
    { id: deletedId, delete: true }
  );
  t.is(payload.workflows.length, Object.keys(existingState.workflows).length);
});

test('toNextState with for kafka trigger', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    description: 'for the humans',
    workflows: {
      dummyWorkflow: {
        name: 'workflow one',
        jobs: {
          'new-job': {
            name: 'new job',
            adaptor: '@openfn/language-adaptor',
            body: 'foo()',
          },
        },
        triggers: {
          kafka: {
            type: 'kafka',
            enabled: true,
            kafka_configuration: {
              hosts: ['localhost:9092'],
              topics: ['test'],
              connect_timeout: 30,
              initial_offset_reset_policy: 'earliest',
            },
          },
        },
        edges: {},
      },
    },
  };

  let result = mergeSpecIntoState(state, spec);

  let expectedHosts = [['localhost', '9092']];

  t.deepEqual(
    result.workflows.dummyWorkflow.triggers.kafka.kafka_configuration.hosts,
    expectedHosts
  );

  // deploy error is raised when host is incorrect
  const badHosts = ['localhost', 'http://localhost:9092'];
  badHosts.forEach((badHost) => {
    const badSpec = {
      name: 'my project',
      description: 'for the humans',
      workflows: {
        dummyWorkflow: {
          name: 'workflow one',
          jobs: {},
          edges: {},
          triggers: {
            kafka: {
              type: 'kafka',
              enabled: true,
              kafka_configuration: {
                hosts: [badHost],
                topics: ['test'],
                connect_timeout: 30,
                initial_offset_reset_policy: 'earliest',
              },
            },
          },
        },
      },
    };

    t.throws(
      () => {
        mergeSpecIntoState({ workflows: {} }, badSpec);
      },
      {
        message: `Kafka host must be specified in the format host:port, found: ${badHost}`,
      }
    );
  });
});

test('toNextState sets webhook_reply when specified', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { type: 'webhook', webhook_reply: 'before_start' },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.is(result.workflows.w.triggers.t.webhook_reply, 'before_start');
});

test('toNextState omits webhook_reply when not specified', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { type: 'webhook' },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.false('webhook_reply' in result.workflows.w.triggers.t);
});

test('toNextState sets custom_path on a new webhook trigger', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { type: 'webhook', custom_path: 'et-emr-facility-001' },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.is(result.workflows.w.triggers.t.custom_path, 'et-emr-facility-001');
});

test('toNextState omits custom_path when the spec does not mention it', (t) => {
  // An absent key means "leave whatever the server has", so deploying a spec
  // written before custom paths existed does not wipe one set in the app.
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: { t: { type: 'webhook' } },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.false('custom_path' in result.workflows.w.triggers.t);
});

test('toNextState sets custom_path on an existing webhook trigger', (t) => {
  const triggerId = 'aaa-bbb-ccc';
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {},
        triggers: {
          t: {
            id: triggerId,
            type: 'webhook',
            enabled: true,
            custom_path: 'old-name',
          },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: { t: { type: 'webhook', custom_path: 'new-name' } },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.is(result.workflows.w.triggers.t.id, triggerId);
  t.is(result.workflows.w.triggers.t.custom_path, 'new-name');
});

test('toNextState leaves an existing custom_path alone when unmentioned', (t) => {
  const triggerId = 'aaa-bbb-ccc';
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {},
        triggers: {
          t: {
            id: triggerId,
            type: 'webhook',
            enabled: true,
            custom_path: 'keep-me',
          },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: { t: { type: 'webhook' } },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);

  t.false('custom_path' in result.workflows.w.triggers.t);
});

test('toNextState clears a custom_path with an empty string', (t) => {
  const triggerId = 'aaa-bbb-ccc';
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {},
        triggers: {
          t: {
            id: triggerId,
            type: 'webhook',
            enabled: true,
            custom_path: 'drop-me',
          },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: { t: { type: 'webhook', custom_path: '' } },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.is(result.workflows.w.triggers.t.custom_path, '');
});

test('toNextState sets custom_path on a new trigger with no explicit type', (t) => {
  // `type` is optional in a spec and defaults to webhook.
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: { t: { custom_path: 'facility-001' } },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.is(result.workflows.w.triggers.t.custom_path, 'facility-001');
});

test('toNextState sets custom_path on an existing trigger with no explicit type', (t) => {
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { id: 'aaa-bbb-ccc', type: 'webhook', enabled: true },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: { t: { custom_path: 'facility-001' } },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.is(result.workflows.w.triggers.t.custom_path, 'facility-001');
});

test('toNextState clears a custom_path with a bare key', (t) => {
  // YAML reads `custom_path:` with no value as null, which the server also
  // takes as a clear.
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {},
        triggers: {
          t: {
            id: 'aaa-bbb-ccc',
            type: 'webhook',
            enabled: true,
            custom_path: 'drop-me',
          },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: { t: { type: 'webhook', custom_path: null } },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.is(result.workflows.w.triggers.t.custom_path, null);
});

test('toNextState ignores custom_path on an existing cron trigger', (t) => {
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {},
        triggers: {
          t: {
            id: 'aaa-bbb-ccc',
            type: 'cron',
            enabled: true,
            cron_expression: '0 0 * * *',
          },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: {
            type: 'cron',
            cron_expression: '0 0 * * *',
            custom_path: 'meaningless-here',
          },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.false('custom_path' in result.workflows.w.triggers.t);
});

test('toNextState ignores custom_path on a cron trigger', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: {
            type: 'cron',
            cron_expression: '0 0 * * *',
            custom_path: 'meaningless-here',
          },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.false('custom_path' in result.workflows.w.triggers.t);
});

test('toNextState sets cron_cursor_job_id when specified', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {
          'job-a': {
            name: 'job a',
            adaptor: '@openfn/language-http',
            body: 'fn()',
          },
        },
        triggers: {
          t: {
            type: 'cron',
            cron_expression: '0 * * * *',
            cron_cursor_job: 'job-a',
          },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  const jobId = result.workflows.w.jobs['job-a'].id;
  t.is(result.workflows.w.triggers.t.cron_cursor_job_id, jobId);
});

test('toNextState omits cron_cursor_job_id when not specified', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {
          'job-a': {
            name: 'job a',
            adaptor: '@openfn/language-http',
            body: 'fn()',
          },
        },
        triggers: {
          t: { type: 'cron', cron_expression: '0 * * * *' },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.false('cron_cursor_job_id' in result.workflows.w.triggers.t);
});

test('toNextState sets webhook_reply on existing trigger', (t) => {
  const triggerId = 'aaa-bbb-ccc';
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { id: triggerId, type: 'webhook', enabled: true },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { type: 'webhook', webhook_reply: 'after_completion' },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.is(result.workflows.w.triggers.t.id, triggerId);
  t.is(result.workflows.w.triggers.t.webhook_reply, 'after_completion');
});

test('toNextState omits webhook_reply on existing trigger when not specified', (t) => {
  const triggerId = 'aaa-bbb-ccc';
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { id: triggerId, type: 'webhook', enabled: true },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { type: 'webhook' },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.false('webhook_reply' in result.workflows.w.triggers.t);
});

test('toNextState sets webhook_response_config when specified', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: {
            type: 'webhook',
            webhook_response_config: { success_code: 200, error_code: 400 },
          },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.deepEqual(result.workflows.w.triggers.t.webhook_response_config, {
    success_code: 200,
    error_code: 400,
  });
});

test('toNextState omits webhook_response_config when not specified', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { type: 'webhook' },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.false('webhook_response_config' in result.workflows.w.triggers.t);
});

test('toNextState sets webhook_response_config on existing trigger', (t) => {
  const triggerId = 'aaa-bbb-ccc';
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { id: triggerId, type: 'webhook', enabled: true },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: {
            type: 'webhook',
            webhook_response_config: { success_code: 201, error_code: 500 },
          },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.is(result.workflows.w.triggers.t.id, triggerId);
  t.deepEqual(result.workflows.w.triggers.t.webhook_response_config, {
    success_code: 201,
    error_code: 500,
  });
});

test('toNextState omits webhook_response_config on existing trigger when not specified', (t) => {
  const triggerId = 'aaa-bbb-ccc';
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { id: triggerId, type: 'webhook', enabled: true },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {},
        triggers: {
          t: { type: 'webhook' },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.false('webhook_response_config' in result.workflows.w.triggers.t);
});

test('toNextState sets cron_cursor_job_id on existing trigger', (t) => {
  const triggerId = 'aaa-bbb-ccc';
  const jobId = 'job-uuid-111';
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {
          'job-a': { id: jobId, name: 'job a' },
        },
        triggers: {
          t: { id: triggerId, type: 'cron', enabled: true },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {
          'job-a': {
            name: 'job a',
            adaptor: '@openfn/language-http',
            body: 'fn()',
          },
        },
        triggers: {
          t: {
            type: 'cron',
            cron_expression: '0 * * * *',
            cron_cursor_job: 'job-a',
          },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.is(result.workflows.w.triggers.t.id, triggerId);
  t.is(result.workflows.w.triggers.t.cron_cursor_job_id, jobId);
});

test('toNextState omits cron_cursor_job_id on existing trigger when not specified', (t) => {
  const triggerId = 'aaa-bbb-ccc';
  const jobId = 'job-uuid-111';
  const state = {
    workflows: {
      w: {
        id: 'wf-1',
        name: 'workflow',
        jobs: {
          'job-a': { id: jobId, name: 'job a' },
        },
        triggers: {
          t: { id: triggerId, type: 'cron', enabled: true },
        },
        edges: {},
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {
      w: {
        name: 'workflow',
        jobs: {
          'job-a': {
            name: 'job a',
            adaptor: '@openfn/language-http',
            body: 'fn()',
          },
        },
        triggers: {
          t: { type: 'cron', cron_expression: '0 * * * *' },
        },
        edges: {},
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);
  t.false('cron_cursor_job_id' in result.workflows.w.triggers.t);
});

test('mergeProjectIntoState with no changes', (t) => {
  let existingState = fullExampleState();
  const workflowOne = existingState.workflows['workflow-one'];
  let projectPayload: ProjectPayload = {
    id: existingState.id,
    name: 'my project',
    description: 'some helpful description',
    workflows: [
      {
        id: workflowOne.id,
        name: workflowOne.name,
        jobs: [
          getItem(existingState, 'jobs', 'job-a'),
          getItem(existingState, 'jobs', 'job-b'),
        ],
        triggers: [getItem(existingState, 'triggers', 'trigger-one')],
        edges: [
          getItem(existingState, 'edges', 'trigger-one->job-a'),
          getItem(existingState, 'edges', 'job-a->job-b'),
        ],
      },
    ],
  };

  let result = mergeProjectPayloadIntoState(existingState, projectPayload);

  t.deepEqual(result, existingState);
});

test('mergeProjectIntoState with deletions', (t) => {
  let existingState = fullExampleState();

  jp.apply(existingState, '$.workflows["workflow-one"].jobs', (value) => {
    return Object.fromEntries(
      Object.entries(value).filter(([key, _value]) => key !== 'job-b')
    );
  });

  jp.apply(existingState, '$.workflows["workflow-one"].edges', (value) => {
    return Object.fromEntries(
      Object.entries(value).filter(([key, _value]) => key !== 'job-a->job-b')
    );
  });

  const workflowOne = existingState.workflows['workflow-one'];
  let projectPayload: ProjectPayload = {
    id: existingState.id,
    name: 'my project',
    description: 'some helpful description',
    workflows: [
      {
        id: workflowOne.id,
        name: workflowOne.name,
        jobs: [getItem(existingState, 'jobs', 'job-a')],
        triggers: [getItem(existingState, 'triggers', 'trigger-one')],
        edges: [getItem(existingState, 'edges', 'trigger-one->job-a')],
      },
    ],
  };

  let result = mergeProjectPayloadIntoState(existingState, projectPayload);

  t.deepEqual(result, existingState);
});

test('getStateFromProjectPayload with minimal project', (t) => {
  // project payload from lightning sever
  const project = {
    id: 'xyz',
    name: 'project',
    workflows: [
      {
        id: 'wf-a',
        name: 'a',
        project_id: 'xyz',
        triggers: [
          {
            id: 't1',
            type: 'webhook',
          },
        ],
        jobs: [
          {
            id: 'job-1',
            name: 'My job',
            body: 'fn(state => state);',
            adaptor: '@openfn/language-common@latest',
          },
        ],
        edges: [
          {
            id: 't1-job-1',
            target_job_id: 'job-1',
            condition_type: 'on_job_failure',
            source_trigger_id: 't1',
            enabled: true,
          },
        ],
      },
    ],
  };

  const state = getStateFromProjectPayload(project);
  t.deepEqual(state, {
    id: 'xyz',
    name: 'project',
    project_credentials: {},
    collections: {},
    channels: {},
    workflows: {
      a: {
        id: 'wf-a',
        name: 'a',
        project_id: 'xyz',
        triggers: {
          webhook: {
            id: 't1',
            type: 'webhook',
          },
        },
        jobs: {
          'My-job': {
            id: 'job-1',
            name: 'My job',
            body: 'fn(state => state);',
            adaptor: '@openfn/language-common@latest',
          },
        },
        edges: {
          'webhook->My-job': {
            id: 't1-job-1',
            target_job_id: 'job-1',
            condition_type: 'on_job_failure',
            source_trigger_id: 't1',
            enabled: true,
          },
        },
      },
    },
  });
});

test('getStateFromProjectPayload with full lightning project', (t) => {
  const expectedState = lightningProjectState;

  const project = lightningProjectPayload;

  const state = getStateFromProjectPayload(project);

  t.deepEqual(state, expectedState);
});

test('toProjectPayload drops empty collections key', (t) => {
  const { collections: _, ...projectState } = lightningProjectState;
  projectState.collections = {};
  const { collections: _c, ...expectedPayload } = lightningProjectPayload;

  const payload = toProjectPayload(projectState);

  t.deepEqual(payload, expectedPayload);
});

test('toNextState adding a channel', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {},
    channels: {
      'webhook-out': {
        name: 'webhook-out',
        destination_url: 'https://example.com/hook',
        enabled: true,
        destination_credential: null,
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);

  const channel = result.channels['webhook-out'];
  t.truthy(channel.id);
  t.is(channel.name, 'webhook-out');
  t.is(channel.destination_url, 'https://example.com/hook');
  t.is(channel.enabled, true);
  t.is(channel.destination_credential_id, null);
});

test('toNextState updating a channel preserves id', (t) => {
  const channelId = 'aaa-bbb-ccc';
  const state = {
    workflows: {},
    channels: {
      'webhook-out': {
        id: channelId,
        name: 'webhook-out',
        destination_url: 'https://old.example.com/hook',
        enabled: true,
        destination_credential_id: null,
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {},
    channels: {
      'webhook-out': {
        name: 'webhook-out',
        destination_url: 'https://new.example.com/hook',
        enabled: false,
        destination_credential: null,
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);

  t.is(result.channels['webhook-out'].id, channelId);
  t.is(
    result.channels['webhook-out'].destination_url,
    'https://new.example.com/hook'
  );
  t.is(result.channels['webhook-out'].enabled, false);
});

test('toNextState deleting a channel', (t) => {
  const channelId = 'aaa-bbb-ccc';
  const state = {
    workflows: {},
    channels: {
      'webhook-out': {
        id: channelId,
        name: 'webhook-out',
        destination_url: 'https://example.com/hook',
        enabled: true,
        destination_credential_id: null,
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {},
    channels: {},
  };

  const result = mergeSpecIntoState(state, spec);

  t.deepEqual(result.channels['webhook-out'], {
    id: channelId,
    delete: true,
  });
});

test('toNextState resolves channel destination_credential to id', (t) => {
  const state = {
    workflows: {},
    project_credentials: {
      'me-auth': {
        id: 'cred-id-123',
        name: 'auth',
        owner: 'me',
      },
    },
  };
  const spec = {
    name: 'my project',
    workflows: {},
    credentials: {
      'me-auth': { name: 'auth', owner: 'me' },
    },
    channels: {
      'webhook-out': {
        name: 'webhook-out',
        destination_url: 'https://example.com/hook',
        enabled: true,
        destination_credential: 'me-auth',
      },
    },
  };

  const result = mergeSpecIntoState(state, spec);

  t.is(result.channels['webhook-out'].destination_credential_id, 'cred-id-123');
});

test('toNextState throws when channel references unknown credential', (t) => {
  const state = { workflows: {} };
  const spec = {
    name: 'my project',
    workflows: {},
    channels: {
      'webhook-out': {
        name: 'webhook-out',
        destination_url: 'https://example.com/hook',
        enabled: true,
        destination_credential: 'missing',
      },
    },
  };

  t.throws(() => mergeSpecIntoState(state, spec), {
    message: 'Could not find a credential with name: missing',
  });
});

test('getStateFromProjectPayload reads channels', (t) => {
  const project = {
    id: 'xyz',
    name: 'project',
    workflows: [],
    project_credentials: [],
    channels: [
      {
        id: 'chan-1',
        name: 'webhook-out',
        destination_url: 'https://example.com/hook',
        enabled: true,
        destination_credential_id: null,
      },
    ],
  };

  const state = getStateFromProjectPayload(project);

  t.deepEqual(state.channels, {
    'webhook-out': {
      id: 'chan-1',
      name: 'webhook-out',
      destination_url: 'https://example.com/hook',
      enabled: true,
      destination_credential_id: null,
    },
  });
});

test('toProjectPayload drops empty channels key', (t) => {
  const projectState = {
    ...lightningProjectState,
    channels: {},
  };

  const payload = toProjectPayload(projectState);

  t.false('channels' in payload);
});

test('toProjectPayload includes channels when non-empty', (t) => {
  const projectState = {
    ...lightningProjectState,
    channels: {
      'webhook-out': {
        id: 'chan-1',
        name: 'webhook-out',
        destination_url: 'https://example.com/hook',
        enabled: true,
        destination_credential_id: null,
      },
    },
  };

  const payload = toProjectPayload(projectState);

  t.deepEqual(payload.channels, [
    {
      id: 'chan-1',
      name: 'webhook-out',
      destination_url: 'https://example.com/hook',
      enabled: true,
      destination_credential_id: null,
    },
  ]);
});

test('mergeProjectIntoState preserves channels from payload', (t) => {
  const state = {
    id: 'p-1',
    name: 'p',
    description: '',
    workflows: {},
    project_credentials: {},
    collections: {},
    channels: {
      'webhook-out': {
        id: 'chan-1',
        name: 'webhook-out',
        destination_url: 'https://example.com/hook',
        enabled: true,
        destination_credential_id: null,
      },
    },
  };
  const payload: ProjectPayload = {
    id: 'p-1',
    name: 'p',
    description: '',
    workflows: [],
    project_credentials: [],
    channels: [
      {
        id: 'chan-1',
        name: 'webhook-out',
        destination_url: 'https://updated.example.com/hook',
        enabled: false,
        destination_credential_id: null,
      },
    ],
  };

  const result = mergeProjectPayloadIntoState(state, payload);

  t.deepEqual(result.channels, {
    'webhook-out': {
      id: 'chan-1',
      name: 'webhook-out',
      destination_url: 'https://updated.example.com/hook',
      enabled: false,
      destination_credential_id: null,
    },
  });
});

const payloadWith = (trigger: any) =>
  ({
    id: 'p1',
    name: 'my project',
    workflows: [
      {
        id: 'wf-1',
        name: 'workflow',
        jobs: [],
        triggers: [trigger],
        edges: [],
      },
    ],
  } as unknown as ProjectPayload);

test('maskUnsentTriggerFields hides a field the payload does not carry', (t) => {
  const current = payloadWith({
    id: 't1',
    type: 'webhook',
    custom_path: 'set-in-app',
  });
  const next = payloadWith({ id: 't1', type: 'webhook' });

  const masked = maskUnsentTriggerFields(current, next);

  t.false('custom_path' in masked.workflows[0].triggers[0]);
  t.is(masked.workflows[0].triggers[0].type, 'webhook');
});

test('maskUnsentTriggerFields keeps a field the payload does carry', (t) => {
  const current = payloadWith({
    id: 't1',
    type: 'webhook',
    custom_path: 'old',
  });
  const next = payloadWith({ id: 't1', type: 'webhook', custom_path: 'new' });

  const masked = maskUnsentTriggerFields(current, next);

  t.is(masked.workflows[0].triggers[0].custom_path, 'old');
});

test('maskUnsentTriggerFields leaves a trigger the payload does not mention', (t) => {
  const current = payloadWith({
    id: 't1',
    type: 'webhook',
    custom_path: 'set-in-app',
  });
  const next = payloadWith({ id: 'other', type: 'webhook' });

  const masked = maskUnsentTriggerFields(current, next);

  t.is(masked.workflows[0].triggers[0].custom_path, 'set-in-app');
});

test('maskUnsentTriggerFields shows everything when the type changes', (t) => {
  // The server clears a path when a webhook becomes a cron, whether or not the
  // payload mentions it, so the diff has to say so.
  const current = payloadWith({
    id: 't1',
    type: 'webhook',
    custom_path: 'orders',
  });
  const next = payloadWith({
    id: 't1',
    type: 'cron',
    cron_expression: '0 0 * * *',
  });

  const masked = maskUnsentTriggerFields(current, next);

  t.is(masked.workflows[0].triggers[0].custom_path, 'orders');
});

test('maskUnsentTriggerFields shows everything when the reply mode changes', (t) => {
  const current = payloadWith({
    id: 't1',
    type: 'webhook',
    webhook_reply: 'after_completion',
    webhook_response_config: { success_code: 202 },
  });
  const next = payloadWith({
    id: 't1',
    type: 'webhook',
    webhook_reply: 'before_start',
  });

  const masked = maskUnsentTriggerFields(current, next);

  t.truthy(masked.workflows[0].triggers[0].webhook_response_config);
});

test('maskUnsentTriggerFields leaves a trigger being deleted intact', (t) => {
  const current = payloadWith({
    id: 't1',
    type: 'webhook',
    custom_path: 'orders',
  });
  const next = payloadWith({ id: 't1', delete: true });

  const masked = maskUnsentTriggerFields(current, next);

  t.is(masked.workflows[0].triggers[0].custom_path, 'orders');
});
