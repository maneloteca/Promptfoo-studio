import * as yaml from 'js-yaml';
import type {
  AssertionConfig,
  AssertionType,
  EvaluationSuite,
  PromptTemplate,
  ProviderConfig,
  RedTeamStrategyId,
  TestCase,
  ValidationIssue,
} from '../types/promptfoo';

const VALID_ASSERTION_TYPES: AssertionType[] = [
  'contains',
  'not-contains',
  'icontains',
  'equals',
  'regex',
  'is-json',
  'javascript',
  'latency',
  'cost',
  'llm-rubric',
  'factuality',
];

export function extractVariables(text: string): string[] {
  const vars = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    vars.add(match[1]);
  }
  return Array.from(vars);
}

export function extractTemplateVariables(prompts: PromptTemplate[]): string[] {
  const vars = new Set<string>();
  for (const p of prompts) {
    for (const v of extractVariables(p.raw)) vars.add(v);
    if (p.systemInstruction) {
      for (const v of extractVariables(p.systemInstruction)) vars.add(v);
    }
  }
  return Array.from(vars);
}

export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
    return key in vars ? String(vars[key]) : `{{${key}}}`;
  });
}

function serializeAssertion(a: AssertionConfig): Record<string, unknown> {
  const obj: Record<string, unknown> = { type: a.type };
  if (a.value !== undefined && a.value !== '') obj.value = a.value;
  if (a.threshold !== undefined) obj.threshold = a.threshold;
  if (a.weight !== undefined && a.weight !== 1) obj.weight = a.weight;
  if (a.metric) obj.metric = a.metric;
  return obj;
}

export function suiteToYaml(suite: EvaluationSuite, providers: ProviderConfig[]): string {
  const activeProviders = suite.providerIds
    .map((id) => providers.find((p) => p.id === id))
    .filter((p): p is ProviderConfig => Boolean(p));

  const doc: Record<string, unknown> = {
    description: suite.description || suite.name,
    prompts: suite.prompts.map((p) =>
      p.systemInstruction
        ? {
            id: p.id,
            label: p.label,
            raw: p.raw,
            config: { systemInstruction: p.systemInstruction },
          }
        : {
            id: p.id,
            label: p.label,
            raw: p.raw,
          }
    ),
    providers: activeProviders.map((p) => {
      if (p.kind === 'gemini') {
        if (p.thinkingLevel && p.thinkingLevel !== 'DEFAULT') {
          return {
            id: `google:${p.modelId}`,
            label: p.label,
            config: {
              thinkingLevel: p.thinkingLevel,
            },
          };
        }
        return `google:${p.modelId}`;
      }
      return {
        id: `openai:chat:${p.modelId}`,
        label: p.label,
        config: {
          apiBaseUrl: p.baseUrl || '',
          ...(p.apiKeyEnvar ? { apiKeyEnvar: p.apiKeyEnvar } : {}),
          ...(p.customHeaders && Object.keys(p.customHeaders).length > 0
            ? { headers: p.customHeaders }
            : {}),
        },
      };
    }),
  };

  if (suite.defaultTest.assert.length > 0) {
    doc.defaultTest = {
      assert: suite.defaultTest.assert.map(serializeAssertion),
    };
  }

  doc.tests = suite.tests.map((t) => {
    const testObj: Record<string, unknown> = {};
    if (t.description) testObj.description = t.description;
    testObj.vars = t.vars;
    if (t.assert.length > 0) {
      testObj.assert = t.assert.map(serializeAssertion);
    }
    return testObj;
  });

  if (suite.redteam && suite.redteam.plugins.length > 0) {
    doc.redteam = {
      purpose: suite.redteam.purpose,
      numTests: suite.redteam.numTestsPerPlugin,
      plugins: suite.redteam.plugins,
      strategies: suite.redteam.strategies,
    };
  }

  return yaml.dump(doc, {
    lineWidth: 100,
    noRefs: true,
  });
}

export function validatePromptfooYaml(yamlText: string): {
  valid: boolean;
  parsed: Record<string, unknown> | null;
  issues: ValidationIssue[];
} {
  const issues: ValidationIssue[] = [];
  let parsed: unknown;

  try {
    parsed = yaml.load(yamlText);
  } catch (err) {
    issues.push({
      level: 'error',
      path: 'yaml',
      message: err instanceof Error ? err.message : 'Invalid YAML syntax',
    });
    return { valid: false, parsed: null, issues };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    issues.push({
      level: 'error',
      path: 'root',
      message: 'Root YAML document must be a key-value mapping object.',
    });
    return { valid: false, parsed: null, issues };
  }

  const doc = parsed as Record<string, unknown>;

  if (!Array.isArray(doc.prompts) || doc.prompts.length === 0) {
    issues.push({
      level: 'error',
      path: 'prompts',
      message: 'At least one prompt template is required under "prompts".',
    });
  }

  if (!Array.isArray(doc.providers) || doc.providers.length === 0) {
    issues.push({
      level: 'error',
      path: 'providers',
      message: 'At least one target provider is required under "providers".',
    });
  }

  if (!Array.isArray(doc.tests) || doc.tests.length === 0) {
    issues.push({
      level: 'warning',
      path: 'tests',
      message: 'No test cases defined under "tests". Add vars or generate tests with AI.',
    });
  } else {
    doc.tests.forEach((t, idx) => {
      if (!t || typeof t !== 'object') {
        issues.push({
          level: 'error',
          path: `tests[${idx}]`,
          message: 'Each test entry must be an object with vars and optional assert rules.',
        });
        return;
      }
      const testRec = t as Record<string, unknown>;
      if (Array.isArray(testRec.assert)) {
        testRec.assert.forEach((a, aIdx) => {
          const aRec = a as Record<string, unknown>;
          if (!aRec?.type || !VALID_ASSERTION_TYPES.includes(String(aRec.type) as AssertionType)) {
            issues.push({
              level: 'error',
              path: `tests[${idx}].assert[${aIdx}]`,
              message: `Unsupported assertion type "${String(aRec?.type ?? '')}". Valid types: ${VALID_ASSERTION_TYPES.join(', ')}`,
            });
          }
          if (aRec?.type === 'regex' && typeof aRec.value === 'string') {
            try {
              new RegExp(aRec.value);
            } catch {
              issues.push({
                level: 'error',
                path: `tests[${idx}].assert[${aIdx}].value`,
                message: `Invalid regular expression "${aRec.value}".`,
              });
            }
          }
        });
      }
    });
  }

  const defaultTest = doc.defaultTest as Record<string, unknown> | undefined;
  if (defaultTest && Array.isArray(defaultTest.assert)) {
    defaultTest.assert.forEach((a, aIdx) => {
      const aRec = a as Record<string, unknown>;
      if (!aRec?.type || !VALID_ASSERTION_TYPES.includes(String(aRec.type) as AssertionType)) {
        issues.push({
          level: 'error',
          path: `defaultTest.assert[${aIdx}]`,
          message: `Unsupported default assertion type "${String(aRec?.type ?? '')}".`,
        });
      }
    });
  }

  const hasErrors = issues.some((i) => i.level === 'error');
  return { valid: !hasErrors, parsed: doc, issues };
}

export function yamlToSuite(
  yamlText: string,
  baseSuite: EvaluationSuite,
  existingProviders: ProviderConfig[]
): {
  suite: EvaluationSuite | null;
  newProviders: ProviderConfig[];
  issues: ValidationIssue[];
} {
  const { valid, parsed, issues } = validatePromptfooYaml(yamlText);
  if (!valid || !parsed) {
    return { suite: null, newProviders: [], issues };
  }

  const prompts: PromptTemplate[] = (parsed.prompts as unknown[]).map((item, idx) => {
    if (typeof item === 'string') {
      return {
        id: `prompt-${idx + 1}`,
        label: `Prompt ${idx + 1}`,
        raw: item,
      };
    }
    const obj = item as Record<string, unknown>;
    const cfg = (obj.config as Record<string, unknown> | undefined) || {};
    return {
      id: typeof obj.id === 'string' && obj.id ? obj.id : `prompt-${idx + 1}`,
      label: typeof obj.label === 'string' && obj.label ? obj.label : `Prompt ${idx + 1}`,
      raw: typeof obj.raw === 'string' ? obj.raw : String(obj.prompt ?? ''),
      systemInstruction:
        typeof cfg.systemInstruction === 'string'
          ? cfg.systemInstruction
          : typeof obj.systemInstruction === 'string'
            ? obj.systemInstruction
            : undefined,
    };
  });

  const providerIds: string[] = [];
  const newProviders: ProviderConfig[] = [];

  for (const item of parsed.providers as unknown[]) {
    const rawId =
      typeof item === 'string'
        ? item
        : typeof (item as Record<string, unknown>).id === 'string'
          ? String((item as Record<string, unknown>).id)
          : '';
    if (!rawId) continue;

    const cfg =
      typeof item === 'object' && item
        ? ((item as Record<string, unknown>).config as Record<string, unknown> | undefined) || {}
        : {};
    const label =
      typeof item === 'object' && item && typeof (item as Record<string, unknown>).label === 'string'
        ? String((item as Record<string, unknown>).label)
        : undefined;

    if (rawId.startsWith('google:')) {
      const modelId = rawId.replace(/^google:/, '');
      const existing = existingProviders.find(
        (p) => p.kind === 'gemini' && (p.id === rawId || p.modelId === modelId)
      );
      if (existing) {
        providerIds.push(existing.id);
      } else {
        const created: ProviderConfig = {
          id: rawId,
          label: label || modelId,
          kind: 'gemini',
          modelId,
          pricingPer1M: { input: 0.5, output: 2.0 },
        };
        newProviders.push(created);
        providerIds.push(created.id);
      }
    } else {
      const modelId = rawId.replace(/^openai:(chat:)?/, '');
      const existing = existingProviders.find(
        (p) => p.id === rawId || (p.kind === 'openai-compatible' && p.modelId === modelId)
      );
      if (existing) {
        providerIds.push(existing.id);
      } else {
        const created: ProviderConfig = {
          id: rawId,
          label: label || modelId,
          kind: 'openai-compatible',
          modelId,
          baseUrl:
            typeof cfg.apiBaseUrl === 'string'
              ? cfg.apiBaseUrl
              : 'https://api.openai.com/v1',
          apiKeyEnvar: typeof cfg.apiKeyEnvar === 'string' ? cfg.apiKeyEnvar : 'OPENAI_API_KEY',
          customHeaders:
            cfg.headers && typeof cfg.headers === 'object'
              ? (cfg.headers as Record<string, string>)
              : undefined,
          pricingPer1M: { input: 0.5, output: 1.5 },
        };
        newProviders.push(created);
        providerIds.push(created.id);
      }
    }
  }

  const mapAssertion = (a: unknown, prefix: string, idx: number): AssertionConfig => {
    const rec = (a || {}) as Record<string, unknown>;
    return {
      id: `${prefix}-${idx + 1}-${Date.now().toString(36)}`,
      type: (VALID_ASSERTION_TYPES.includes(String(rec.type) as AssertionType)
        ? String(rec.type)
        : 'contains') as AssertionType,
      value: rec.value !== undefined ? String(rec.value) : undefined,
      threshold: typeof rec.threshold === 'number' ? rec.threshold : undefined,
      weight: typeof rec.weight === 'number' ? rec.weight : undefined,
      metric: typeof rec.metric === 'string' ? rec.metric : undefined,
    };
  };

  const tests: TestCase[] = Array.isArray(parsed.tests)
    ? (parsed.tests as unknown[]).map((t, idx) => {
        const rec = (t || {}) as Record<string, unknown>;
        const rawVars = (rec.vars || {}) as Record<string, unknown>;
        const vars: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawVars)) {
          vars[k] = v === null || v === undefined ? '' : String(v);
        }
        return {
          id: `test-${idx + 1}-${Date.now().toString(36)}`,
          description: typeof rec.description === 'string' ? rec.description : undefined,
          vars,
          assert: Array.isArray(rec.assert)
            ? rec.assert.map((a, aIdx) => mapAssertion(a, `a-${idx}`, aIdx))
            : [],
        };
      })
    : [];

  const defaultTestRaw = (parsed.defaultTest as Record<string, unknown> | undefined) || {};
  const defaultAsserts = Array.isArray(defaultTestRaw.assert)
    ? defaultTestRaw.assert.map((a, idx) => mapAssertion(a, 'def', idx))
    : [];

  const redteamRaw = (parsed.redteam as Record<string, unknown> | undefined) || null;
  const redteam = redteamRaw
    ? {
        ...baseSuite.redteam,
        purpose:
          typeof redteamRaw.purpose === 'string'
            ? redteamRaw.purpose
            : baseSuite.redteam.purpose,
        numTestsPerPlugin:
          typeof redteamRaw.numTests === 'number'
            ? redteamRaw.numTests
            : baseSuite.redteam.numTestsPerPlugin,
        plugins: Array.isArray(redteamRaw.plugins)
          ? redteamRaw.plugins.map((p) => (typeof p === 'string' ? p : String((p as Record<string, unknown>).id ?? '')))
          : baseSuite.redteam.plugins,
        strategies: Array.isArray(redteamRaw.strategies)
          ? (redteamRaw.strategies.map((s) =>
              typeof s === 'string' ? s : String((s as Record<string, unknown>).id ?? 'direct')
            ) as RedTeamStrategyId[])
          : baseSuite.redteam.strategies,
      }
    : baseSuite.redteam;

  return {
    suite: {
      ...baseSuite,
      description:
        typeof parsed.description === 'string' ? parsed.description : baseSuite.description,
      prompts,
      providerIds: providerIds.length > 0 ? Array.from(new Set(providerIds)) : baseSuite.providerIds,
      tests,
      defaultTest: { assert: defaultAsserts },
      redteam,
      updatedAt: new Date().toISOString(),
    },
    newProviders,
    issues,
  };
}

export function buildCliCommand(
  mode: 'eval' | 'redteam' | 'validate' | 'view' | 'cache-clear' | 'init',
  options?: { noCache?: boolean; maxConcurrency?: number; configFile?: string }
): string {
  const cfg = options?.configFile || 'promptfooconfig.yaml';
  switch (mode) {
    case 'init':
      return 'npx promptfoo@latest init';
    case 'validate':
      return `npx promptfoo@latest validate config -c ${cfg}`;
    case 'view':
      return 'npx promptfoo@latest view';
    case 'cache-clear':
      return 'npx promptfoo@latest cache clear';
    case 'redteam':
      return `npx promptfoo@latest redteam run -c ${cfg}`;
    case 'eval': {
      const flags = [`-c ${cfg}`];
      if (options?.noCache) flags.push('--no-cache');
      if (options?.maxConcurrency && options.maxConcurrency !== 4) {
        flags.push(`-j ${options.maxConcurrency}`);
      }
      return `npx promptfoo@latest eval ${flags.join(' ')}`;
    }
  }
}
