import test from 'ava';
import { Project } from '../../src/Project';
import toAppState from '../../src/serialize/to-app-state';
import { generateProject } from '../../src/gen/generator';

import type { Provisioner } from '@openfn/lexicon/lightning';
import { cloneDeep } from 'lodash-es';

const state: Provisioner.Project = {
  id: 'e16c5f09-f0cb-4ba7-a4c2-73fcb2f29d00',
  name: 'aaa',
  description: 'a project',
  concurrency: null,
  inserted_at: '2025-04-23T11:15:59Z',
  collections: [],
  workflows: {
    wf1: {
      id: '72ca3eb0-042c-47a0-a2a1-a545ed4a8406',
      name: 'wf1',
      edges: {
        'trigger->transform-data': {
          enabled: true,
          id: 'a9a3adef-b394-4405-814d-3ac4323f4b4b',
          source_trigger_id: '4a06289c-15aa-4662-8dc6-f0aaacd8a058',
          condition_type: 'always',
          target_job_id: '66add020-e6eb-4eec-836b-20008afca816',
        },
      },
      concurrency: null,
      inserted_at: '2025-04-23T11:19:32Z',
      updated_at: '2025-04-23T11:19:32Z',
      jobs: {
        'transform-data': {
          id: '66add020-e6eb-4eec-836b-20008afca816',
          name: 'Transform data',
          body: 'fn(s => s)',
          adaptor: '@openfn/language-common@latest',
          project_credential_id: '<uuid:c1>',
          keychain_credential_id: null,
        },
      },
      triggers: {
        webhook: {
          enabled: true, // TODO enabled: false is a bit interesting
          id: '4a06289c-15aa-4662-8dc6-f0aaacd8a058',
          type: 'webhook',
        },
      },
      lock_version: 1,
      deleted_at: null,
    },
  },
  updated_at: '2025-04-23T11:15:59Z',
  project_credentials: [
    {
      id: '<uuid:c1>',
      name: 'my cred',
      owner: 'admin@openfn.org',
    },
  ],
  scheduled_deletion: null,
  allow_support_access: false,
  requires_mfa: false,
  retention_policy: 'retain_all',
  history_retention_period: null,
  dataclip_retention_period: null,
};

test('should set defaults for keys that Lightning needs', (t) => {
  // set up a very minimal project
  const data: any = {
    id: 'my-project',
    openfn: {
      uuid: '<uuid>',
    },
    workflows: [
      {
        id: 'wf',
        name: 'my workflow',
        openfn: {
          uuid: 0,
        },
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            enabled: true,
            next: {
              step: {
                openfn: {
                  uuid: '<trigger-step>',
                },
              },
            },
            openfn: {
              uuid: 1,
            },
          },
          {
            id: 'step',
            expression: '.',
            openfn: {
              uuid: 2,
            },
          },
        ],
      },
    ],
  };
  const project = new Project(data, {
    formats: {
      project: 'json',
    },
  });

  const defaultState = toAppState(project);
  t.deepEqual(defaultState, {
    id: '<uuid>',
    collections: [],
    project_credentials: [],
    workflows: {
      'my-workflow': {
        id: 0,
        name: 'my workflow',
        jobs: {
          step: {
            body: '.',
            id: 2,
            project_credential_id: null,
          },
        },
        triggers: { webhook: { type: 'webhook', id: 1, enabled: true } },
        edges: {
          ['trigger->step']: {
            id: '<trigger-step>',
            target_job_id: 2,
            enabled: true,
            source_trigger_id: 1,
          },
        },
        lock_version: null,
      },
    },
  });
});

test('should serialize workflow positions', (t) => {
  const data = {
    id: 'my-project',
    workflows: [
      {
        id: 'wf',
        name: 'wf',
        openfn: {
          positions: {
            step: {
              x: 1,
              y: 1,
            },
          },
        },
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            next: {
              step: {},
            },
          },
          {
            id: 'step',
            expression: '.',
          },
        ],
      },
    ],
  };
  const project = new Project(data, {
    formats: {
      project: 'json',
    },
  });

  const state = toAppState(project) as Provisioner.Project_v1;
  t.deepEqual(state.workflows['wf'].positions, {
    step: {
      x: 1,
      y: 1,
    },
  });
});

// This test just ensures that whatever we write to an openfn object
// gets written back to state
test('should write openfn keys to objects', (t) => {
  const openfn = { x: 1 };
  const data: any = {
    id: 'my-project',
    openfn,
    workflows: [
      {
        id: 'wf',
        name: 'wf',
        openfn,
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            next: {
              step: {
                openfn,
              },
            },
            openfn,
          },
          {
            id: 'step',
            expression: '.',
            openfn,
          },
        ],
      },
    ],
  };
  const project = new Project(data, {
    formats: {
      project: 'json',
    },
  });

  // Disable typing because we're doing wierd stuff
  const state = toAppState(project) as any;
  t.is(state.x, 1);
  t.is(state.workflows['wf'].x, 1);
  t.is(state.workflows['wf'].jobs.step.x, 1);
  t.is(state.workflows['wf'].triggers.webhook.x, 1);
  t.is(state.workflows['wf'].edges['trigger->step'].x, 1);
});

test('should handle credentials with existing UUIDs', (t) => {
  const data = {
    id: 'my-project',
    credentials: [
      {
        uuid: '123',
        name: 'cred',
        owner: 'admin@openfn.org',
      },
    ],
    workflows: [
      {
        id: 'wf',
        name: 'wf',
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            next: {
              step: {},
            },
          },
          {
            id: 'step',
            expression: '.',
            configuration: 'admin@openfn.org|cred',
            openfn: {
              keychain_credential_id: 'k',
            },
          },
        ],
      },
    ],
  };

  const state = toAppState(new Project(data), {
    format: 'json',
  }) as Provisioner.Project_v1;
  const { step } = state.workflows['wf'].jobs;
  t.is(step.project_credential_id, '123');
});

test('should mint ids for new channels and resolve credential names', (t) => {
  const data = {
    id: 'my-project',
    credentials: [{ uuid: '123', name: 'cred', owner: 'admin@openfn.org' }],
    channels: [
      {
        id: 'chan-1',
        name: 'existing',
        destination_url: 'https://a.example.com',
        enabled: true,
      },
      {
        key: 'new',
        name: 'new',
        destination_url: 'https://b.example.com',
        enabled: true,
        destination_credential_id: 'admin@openfn.org|cred',
      },
    ],
    workflows: [],
  };

  const state = toAppState(new Project(data), {
    format: 'json',
  }) as Provisioner.Project_v1;
  const [existing, created] = state.channels!;
  t.is(existing.id, 'chan-1');
  t.truthy(created.id);
  t.is(created.destination_credential_id, '123');
  // the local key is never sent to Lightning
  t.false('key' in created);
});

test('should send removed channels as deletes', (t) => {
  const project = new Project({
    id: 'my-project',
    channels: [],
    workflows: [],
  });
  project.removedChannels = [
    {
      id: 'chan-1',
      name: 'remove-me',
      destination_url: 'https://a.example.com',
      enabled: true,
    },
  ];

  const state = toAppState(project, {
    format: 'json',
  }) as Provisioner.Project_v1;
  t.deepEqual(state.channels, [
    {
      id: 'chan-1',
      name: 'remove-me',
      destination_url: 'https://a.example.com',
      enabled: true,
      delete: true,
    },
  ]);
});

test('should handle credentials without UUIDs (ie new credentials)', (t) => {
  const data = {
    id: 'my-project',
    credentials: [
      {
        name: 'cred',
        owner: 'admin@openfn.org',
      },
    ],
    workflows: [
      {
        id: 'wf',
        name: 'wf',
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            next: {
              step: {},
            },
          },
          {
            id: 'step',
            expression: '.',
            configuration: 'admin@openfn.org|cred',
            openfn: {
              keychain_credential_id: 'k',
            },
          },
        ],
      },
    ],
  };

  const state = toAppState(new Project(data), {
    format: 'json',
  }) as Provisioner.Project_v1;
  const { step } = state.workflows['wf'].jobs;

  // Should look like a UUID
  t.is(typeof step.project_credential_id, 'string');
  t.is(step.project_credential_id!.length, 36);
});

test('should force a UUID on project credentials', (t) => {
  const data = {
    id: 'my-project',
    credentials: [
      {
        name: 'cred',
        owner: 'admin@openfn.org',
      },
    ],
    workflows: [
      {
        id: 'wf',
        name: 'wf',
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            next: {
              step: {},
            },
          },
          {
            id: 'step',
            expression: '.',
            configuration: 'admin@openfn.org|cred',
            openfn: {
              keychain_credential_id: 'k',
            },
          },
        ],
      },
    ],
  };

  const state = toAppState(new Project(data), {
    format: 'json',
  }) as Provisioner.Project_v1;
  t.truthy(state.project_credentials[0].id);
});

test('should ignore forked_from', (t) => {
  const data = {
    id: 'my-project',
    workflows: [
      {
        id: 'wf',
        name: 'wf',
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            next: {
              step: {},
            },
          },
          {
            id: 'step',
            expression: '.',
            configuration: 'p',
            openfn: {
              keychain_credential_id: 'k',
            },
          },
        ],
      },
    ],
    cli: {
      forked_form: { wf: 'a' },
    },
  };
  const proj = new Project(data);
  const state = toAppState(proj, { format: 'json' });
  t.falsy((state as any).forked_form);
});

test('should ignore workflow start keys', (t) => {
  const data = {
    id: 'my-project',
    workflows: [
      {
        id: 'wf',
        name: 'wf',
        start: 'step',
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            next: {
              step: {},
            },
          },
          {
            id: 'step',
            expression: '.',
            configuration: 'p',
            openfn: {
              keychain_credential_id: 'k',
            },
          },
        ],
      },
    ],
  };

  const state = toAppState(new Project(data), {
    format: 'json',
  }) as any;
  t.falsy(state.workflows['wf'].start);
});

test('should map cron_cursor_job_id back to the step uuid', (t) => {
  const data = {
    id: 'my-project',
    workflows: [
      {
        id: 'wf',
        name: 'wf',
        steps: [
          {
            id: 'cron',
            type: 'cron',
            cron_expression: '0 0 * * *',
            cron_cursor_job_id: 'step',
            next: {
              step: {},
            },
          },
          {
            id: 'step',
            expression: '.',
            openfn: {
              uuid: '66add020-e6eb-4eec-836b-20008afca816',
            },
          },
        ],
      },
    ],
  };

  const state = toAppState(new Project(data), {
    format: 'json',
  }) as any;
  t.is(
    state.workflows['wf'].triggers.cron.cron_cursor_job_id,
    '66add020-e6eb-4eec-836b-20008afca816'
  );
});

test('should handle edge labels', (t) => {
  const data = {
    id: 'my-project',
    workflows: [
      {
        id: 'wf',
        name: 'wf',
        start: 'step',
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            next: {
              step: {
                label: 'hello',
              },
            },
          },
          {
            id: 'step',
            expression: '.',
            configuration: 'p',
            openfn: {
              keychain_credential_id: 'k',
            },
          },
        ],
      },
    ],
  };

  const state = toAppState(new Project(data), {
    format: 'json',
  }) as Provisioner.Project_v1;
  t.is(state.workflows.wf.edges['trigger->step'].condition_label, 'hello');
});

test('serialize steps and trigger in alphabetical order', (t) => {
  const wf = `@name wf
z-b
y-x
c-p
  `;
  const project = generateProject('proj', [wf], { uuidSeed: 1 });

  const state = toAppState(project, {
    format: 'json',
  }) as Provisioner.Project_v1;

  const jobs = Object.keys(state.workflows['wf'].jobs);
  // short be sorted by name
  t.deepEqual(jobs, ['b', 'c', 'p', 'x', 'y', 'z']);

  const edges = Object.keys(state.workflows['wf'].edges);
  // edges are sorted by uuid
  t.deepEqual(edges, ['z->b', 'y->x', 'c->p']);
});

test('should handle edge conditions', (t) => {
  const wf = `@name wf
a-(condition=always)-b
a-(condition="on_job_success")-c
a-(condition="on_job_failure")-d
a-(condition=never)-e
a-(condition=x)-f
  `;
  const project = generateProject('p', [wf], {
    uuidSeed: 1, // ensure predictable UUIDS
  });

  const state = toAppState(project, {
    format: 'json',
  }) as Provisioner.Project_v1;
  const {
    'a->b': a_b,
    'a->c': a_c,
    'a->d': a_d,
    'a->e': a_e,
    'a->f': a_f,
  } = state.workflows.wf.edges;

  t.is(a_b.condition_type, 'always');
  t.falsy(a_b.condition_expression);

  t.is(a_c.condition_type, 'on_job_success');
  t.falsy(a_c.condition_expression);

  t.is(a_d.condition_type, 'on_job_failure');
  t.falsy(a_d.condition_expression);

  t.is(a_e.condition_type, 'never');
  t.falsy(a_e.condition_expression);

  t.is(a_f.condition_type, 'js_expression');
  t.is(a_f.condition_expression, 'x');
});

const removableWorkflowData: any = {
  id: 'my-project',
  workflows: [
    {
      id: 'wf',
      name: 'wf',
      openfn: { uuid: 'wf-uuid' },
      steps: [
        {
          id: 'trigger',
          type: 'webhook',
          openfn: { uuid: 'trigger-uuid' },
          next: {
            step: { openfn: { uuid: 'edge-uuid' } },
          },
        },
        {
          id: 'step',
          name: 'step',
          expression: '.',
          adaptor: 'common',
          openfn: { uuid: 'step-uuid' },
        },
      ],
    },
  ],
};

test('a removed job becomes a minimal delete: true entry', (t) => {
  const project = new Project(cloneDeep(removableWorkflowData));
  project.getWorkflow('wf')!.remove('step');

  const state = toAppState(project, { format: 'json' }) as Provisioner.Project;

  t.deepEqual(state.workflows['wf'].jobs.step, {
    id: 'step-uuid',
    delete: true,
  });
});

test('a removed trigger becomes a minimal delete: true entry', (t) => {
  const project = new Project(cloneDeep(removableWorkflowData));
  project.getWorkflow('wf')!.remove('trigger');

  const state = toAppState(project, { format: 'json' }) as Provisioner.Project;

  t.deepEqual(state.workflows['wf'].triggers.webhook, {
    id: 'trigger-uuid',
    delete: true,
  });
});

test('a removed edge becomes a minimal delete: true entry', (t) => {
  const project = new Project(cloneDeep(removableWorkflowData));
  project.getWorkflow('wf')!.remove('trigger', 'step');

  const state = toAppState(project, { format: 'json' }) as Provisioner.Project;

  t.deepEqual(state.workflows['wf'].edges['trigger->step'], {
    id: 'edge-uuid',
    delete: true,
  });
});

test('removing a job/trigger/edge that was never synced drops it entirely', (t) => {
  // v2ProjectData's workflow has no openfn.uuid anywhere - nothing to tell
  // Lightning to delete, so removed items are just dropped rather than sent
  // with a made-up id
  const project = new Project(cloneDeep(v2ProjectData), {
    formats: { project: 'json' },
  });
  const wf = project.getWorkflow('my-workflow')!;
  wf.remove('transform-data');
  wf.remove('webhook', 'transform-data');

  const state = toAppState(project, { format: 'json' }) as Provisioner.Project;

  t.deepEqual(state.workflows['my-workflow'].jobs, {});
  t.deepEqual(state.workflows['my-workflow'].edges, {});
});

test("removing a step doesn't remove its edges automatically", (t) => {
  const project = new Project(cloneDeep(removableWorkflowData));
  project.getWorkflow('wf')!.remove('step');

  const state = toAppState(project, { format: 'json' }) as Provisioner.Project;

  // the edge is still serialized normally, since only the step was flagged -
  // removing connected edges is the caller's job, see Workflow.ts
  t.falsy(state.workflows['wf'].edges['trigger->step'].delete);
});

test('a removed workflow becomes a minimal delete: true entry', (t) => {
  const project = new Project(cloneDeep(removableWorkflowData));
  project.getWorkflow('wf')!.remove();

  const state = toAppState(project, { format: 'json' }) as Provisioner.Project;

  t.deepEqual(state.workflows['wf'], {
    id: 'wf-uuid',
    name: 'wf',
    delete: true,
    jobs: {},
    triggers: {},
    edges: {},
    lock_version: null,
  });
});

test('should serialize channels to app state', (t) => {
  const channels = [
    {
      id: 'chan-1',
      name: 'webhook-out',
      destination_url: 'https://example.com/hook',
      enabled: true,
      destination_credential_id: null,
    },
  ];
  const project = new Project(
    {
      id: 'p',
      // @ts-ignore - channels is opaque (any) on the Project type
      channels,
      workflows: [],
    },
    { formats: { project: 'json' } }
  );

  const state = toAppState(project, { format: 'json' }) as Provisioner.Project;

  t.deepEqual(state.channels, channels);
});

test('should omit channels from app state when not set', (t) => {
  const project = new Project(
    { id: 'p', workflows: [] },
    { formats: { project: 'json' } }
  );

  const state = toAppState(project, { format: 'json' }) as Provisioner.Project;

  t.false('channels' in state);
});

test('should convert a project back to app state in json', (t) => {
  // this is a serialized project file
  const data: any = {
    name: 'aaa',
    description: 'a project',
    credentials: [
      {
        uuid: '<uuid:c1>',
        name: 'my cred',
        owner: 'admin@openfn.org',
      },
    ],
    collections: [],
    openfn: {
      env: 'project',
      uuid: 'e16c5f09-f0cb-4ba7-a4c2-73fcb2f29d00',
      endpoint: 'http://localhost:4000',
      inserted_at: '2025-04-23T11:15:59Z',
      updated_at: '2025-04-23T11:15:59Z',
    },
    // TODO didn't we move fetched_at to openfn?
    meta: {
      fetched_at: 'abc',
    },
    // TODO need to ensure this is created on the other end
    options: {
      scheduled_deletion: null,
      allow_support_access: false,
      requires_mfa: false,
      retention_policy: 'retain_all',
      history_retention_period: null,
      dataclip_retention_period: null,
      concurrency: null,
    },
    workflows: [
      {
        name: 'wf1',
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            openfn: {
              enabled: true,
              uuid: '4a06289c-15aa-4662-8dc6-f0aaacd8a058',
            },
            next: {
              'transform-data': {
                disabled: false,
                condition: true,
                openfn: {
                  uuid: 'a9a3adef-b394-4405-814d-3ac4323f4b4b',
                },
              },
            },
          },
          {
            id: 'transform-data',
            name: 'Transform data',
            expression: 'fn(s => s)',
            adaptor: '@openfn/language-common@latest',
            configuration: 'admin@openfn.org|my cred',
            openfn: {
              uuid: '66add020-e6eb-4eec-836b-20008afca816',
            },
          },
        ],
        openfn: {
          uuid: '72ca3eb0-042c-47a0-a2a1-a545ed4a8406',
          inserted_at: '2025-04-23T11:19:32Z',
          updated_at: '2025-04-23T11:19:32Z',
          lock_version: 1,
          deleted_at: null,
          concurrency: null,
        },
      },
    ],
  };
  const project = new Project(data, {
    formats: {
      project: 'json',
    },
  });

  const newState = toAppState(project);
  // t.log(JSON.stringify(newState, null, 2));
  t.deepEqual(newState, state);
});

const v2ProjectData: any = {
  id: 'my-project',
  name: 'My Project',
  schema_version: '4.0',
  workflows: [
    {
      id: 'my-workflow',
      name: 'My Workflow',
      start: 'webhook',
      steps: [
        {
          id: 'webhook',
          type: 'webhook',
          enabled: true,
          next: { 'transform-data': {} },
        },
        {
          id: 'transform-data',
          name: 'Transform data',
          expression: 'fn(s => s)',
          adaptor: '@openfn/language-common@latest',
        },
      ],
    },
  ],
};

test.skip('should convert a project back to app state in yaml', (t) => {
  // this is a serialized project file
  const data: any = {
    name: 'aaa',
    description: 'a project',
    credentials: [],
    collections: [],
    openfn: {
      env: 'project',
      uuid: 'e16c5f09-f0cb-4ba7-a4c2-73fcb2f29d00',
      endpoint: 'http://localhost:4000',
      inserted_at: '2025-04-23T11:15:59Z',
      updated_at: '2025-04-23T11:15:59Z',
    },
    meta: {
      fetched_at: 'abc',
    },
    // TODO need to ensure this is created on the other end
    options: {
      scheduled_deletion: null,
      allow_support_access: false,
      requires_mfa: false,
      retention_policy: 'retain_all',
      history_retention_period: null,
      dataclip_retention_period: null,
      concurrency: null,
    },
    workflows: [
      {
        name: 'wf1',
        steps: [
          {
            id: 'trigger',
            type: 'webhook',
            openfn: {
              enabled: true,
              uuid: '4a06289c-15aa-4662-8dc6-f0aaacd8a058',
            },
            next: {
              'transform-data': {
                disabled: false,
                condition: true,
                openfn: {
                  uuid: 'a9a3adef-b394-4405-814d-3ac4323f4b4b',
                },
              },
            },
          },
          {
            id: 'transform-data',
            name: 'Transform data',
            expression: 'fn(s => s)',
            adaptor: '@openfn/language-common@latest',
            openfn: {
              uuid: '66add020-e6eb-4eec-836b-20008afca816',
              project_credential_id: null,
            },
          },
        ],
        openfn: {
          uuid: '72ca3eb0-042c-47a0-a2a1-a545ed4a8406',
          inserted_at: '2025-04-23T11:19:32Z',
          updated_at: '2025-04-23T11:19:32Z',
          lock_version: 1,
          deleted_at: null,
          concurrency: null,
        },
      },
    ],
  };
  const project = new Project(data, {
    formats: {
      project: 'yaml',
    },
  });

  const yaml = toAppState(project);
  t.deepEqual(
    yaml,
    `id: e16c5f09-f0cb-4ba7-a4c2-73fcb2f29d00
name: aaa
description: a project
project_credentials: []
collections: []
inserted_at: 2025-04-23T11:15:59Z
updated_at: 2025-04-23T11:15:59Z
scheduled_deletion: null
allow_support_access: false
requires_mfa: false
retention_policy: retain_all
history_retention_period: null
dataclip_retention_period: null
concurrency: null
workflows:
  - name: wf1
    id: 72ca3eb0-042c-47a0-a2a1-a545ed4a8406
    inserted_at: 2025-04-23T11:19:32Z
    updated_at: 2025-04-23T11:19:32Z
    lock_version: 1
    deleted_at: null
    concurrency: null
    jobs:
      - name: Transform data
        body: |
          // Check out the Job Writing Guide for help getting started:
          // https://docs.openfn.org/documentation/jobs/job-writing-guide
        adaptor: "@openfn/language-common@latest"
        id: 66add020-e6eb-4eec-836b-20008afca816
        project_credential_id: null
    triggers:
      - type: webhook
        enabled: true
        id: 4a06289c-15aa-4662-8dc6-f0aaacd8a058
    edges:
      - id: a9a3adef-b394-4405-814d-3ac4323f4b4b
        target_job_id: 66add020-e6eb-4eec-836b-20008afca816
        enabled: true
        source_trigger_id: 4a06289c-15aa-4662-8dc6-f0aaacd8a058
        condition_type: always
`
  );
});

// A step has one credential: a project credential or a keychain.
// See https://github.com/OpenFn/kit/issues/1615
const projectWithStep = (step: any, credentials: any[] = []) =>
  new Project({
    id: 'my-project',
    credentials,
    workflows: [
      {
        id: 'wf',
        name: 'wf',
        steps: [
          { id: 'trigger', type: 'webhook', next: { step: {} } },
          { id: 'step', expression: '.', ...step },
        ],
      },
    ],
  } as any);

const serializeStep = (step: any, credentials: any[] = []) => {
  const state = toAppState(projectWithStep(step, credentials), {
    format: 'json',
  }) as Provisioner.Project_v1;
  return state.workflows['wf'].jobs.step as Record<string, unknown>;
};

test('should not send a keychain for a step when none is known', (t) => {
  // Sending null would unbind a keychain that Lightning never told us about
  const step = serializeStep({ openfn: { uuid: 'a' } });

  t.false('keychain_credential_id' in step);
  t.is(step.project_credential_id, null);
});

test('should send the keychain Lightning told us about', (t) => {
  const step = serializeStep({
    openfn: { uuid: 'a', keychain_credential_id: 'k' },
  });

  t.is(step.keychain_credential_id, 'k');
  t.is(step.project_credential_id, null);
});

test('should send a null keychain if Lightning told us there is none', (t) => {
  const step = serializeStep({
    openfn: { uuid: 'a', keychain_credential_id: null },
  });

  t.true('keychain_credential_id' in step);
  t.is(step.keychain_credential_id, null);
});

test('should clear the keychain when a step is given a project credential', (t) => {
  const credentials = [
    { uuid: '123', name: 'cred', owner: 'admin@openfn.org' },
  ];

  // the keychain is known
  const known = serializeStep(
    {
      configuration: 'admin@openfn.org|cred',
      openfn: { uuid: 'a', keychain_credential_id: 'k' },
    },
    credentials
  );
  t.is(known.project_credential_id, '123');
  t.is(known.keychain_credential_id, null);

  // the keychain is not known: Lightning refuses a step with both set, so
  // null is the only thing we can send with a project credential
  const unknown = serializeStep(
    { configuration: 'admin@openfn.org|cred', openfn: { uuid: 'a' } },
    credentials
  );
  t.is(unknown.project_credential_id, '123');
  t.is(unknown.keychain_credential_id, null);
});

test('a project pulled without keychain info does not send a keychain back', async (t) => {
  // This is what Lightning returns for a job today: no keychain key at all
  const pulled = cloneDeep(state) as any;
  delete pulled.workflows.wf1.jobs['transform-data'].keychain_credential_id;
  pulled.workflows.wf1.jobs['transform-data'].project_credential_id = null;

  const project = await Project.from('state', pulled, {
    endpoint: 'http://localhost:4000',
  });
  const result = toAppState(project, { format: 'json' }) as any;
  const job = result.workflows['wf1'].jobs['transform-data'];

  t.false('keychain_credential_id' in job);
});

test('a keychain pulled from Lightning is sent back unchanged', async (t) => {
  const pulled = cloneDeep(state) as any;
  pulled.workflows.wf1.jobs['transform-data'].keychain_credential_id = 'k';
  pulled.workflows.wf1.jobs['transform-data'].project_credential_id = null;

  const project = await Project.from('state', pulled, {
    endpoint: 'http://localhost:4000',
  });
  const result = toAppState(project, { format: 'json' }) as any;
  const job = result.workflows['wf1'].jobs['transform-data'];

  t.is(job.keychain_credential_id, 'k');
  t.is(job.project_credential_id, null);
});
