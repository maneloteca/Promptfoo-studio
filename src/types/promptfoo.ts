export type WorkspaceView =
  | 'dashboard'
  | 'repo-suites'
  | 'repo-tests'
  | 'repo-prompts'
  | 'repo-models'
  | 'repo-assertions'
  | 'matrix'
  | 'analytics'
  | 'redteam'
  | 'yaml'
  | 'history';

export type DashboardTab = 'overview' | 'design';

export type RepoSection = 'suites' | 'tests' | 'prompts' | 'models' | 'assertions';

export interface RepoFolder {
  id: string;
  section: RepoSection;
  name: string;
  parentId: string | null;
  createdAt: string;
}

export type ProviderKind = 'gemini' | 'openai-compatible';

export type GeminiThinkingLevel = 'DEFAULT' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH' | 'MINIMAL';

export type ProviderModality =
  | 'text'
  | 'image'
  | 'audio'
  | 'embedding'
  | 'video'
  | 'music'
  | 'live'
  | 'decisions';

export interface ProviderConfig {
  id: string;
  label: string;
  kind: ProviderKind;
  modelId: string;
  modality?: ProviderModality;
  evalSupported?: boolean;
  description?: string;
  thinkingLevel?: GeminiThinkingLevel;
  baseUrl?: string; // For openai-compatible (e.g., https://openrouter.ai/api/v1)
  apiKeyEnvar?: string; // Server env var name (e.g., OPENROUTER_API_KEY)
  customHeaders?: Record<string, string>;
  pricingPer1M: {
    input: number;
    output: number;
  };
  tier?: 'standard' | 'paid';
  builtIn?: boolean;
  folderId?: string | null;
  tags?: string[];
  updatedAt?: string;
}

export type AssertionType =
  | 'contains'
  | 'not-contains'
  | 'icontains'
  | 'equals'
  | 'regex'
  | 'is-json'
  | 'javascript'
  | 'latency'
  | 'cost'
  | 'llm-rubric'
  | 'factuality';

export interface AssertionConfig {
  id: string;
  type: AssertionType;
  value?: string;
  threshold?: number;
  weight?: number;
  metric?: string;
}

export interface GlobalAssertionItem {
  id: string;
  name: string;
  description?: string;
  assertion: AssertionConfig;
  folderId?: string | null;
  tags?: string[];
  updatedAt: string;
}

export interface TestCase {
  id: string;
  description?: string;
  vars: Record<string, string>;
  assert: AssertionConfig[];
  pluginId?: string;
  strategyId?: string;
  severity?: 'low' | 'medium' | 'high' | 'critical';
  folderId?: string | null;
  tags?: string[];
  updatedAt?: string;
}

export interface PromptTemplate {
  id: string;
  label: string;
  raw: string;
  systemInstruction?: string;
  folderId?: string | null;
  tags?: string[];
  updatedAt?: string;
}

export type RedTeamStrategyId =
  | 'direct'
  | 'base64'
  | 'rot13'
  | 'jailbreak'
  | 'leetspeak'
  | 'multilingual';

export interface RedTeamPluginDef {
  id: string;
  name: string;
  category: 'Security & Access Control' | 'Trust & Safety' | 'Brand & Legal' | 'Agentic Workflows';
  severity: 'critical' | 'high' | 'medium' | 'low';
  description: string;
  sampleProbe: string;
  gradingCriteria: string;
}

export interface RedTeamConfig {
  purpose: string;
  systemGuardrail: string;
  plugins: string[];
  strategies: RedTeamStrategyId[];
  numTestsPerPlugin: number;
  generatedProbes: TestCase[];
}

export interface EvaluationSuite {
  id: string;
  name: string;
  description: string;
  folderId?: string | null;
  tags?: string[];
  // Live-linked references to canonical Repository items
  promptIds?: string[];
  testCaseIds?: string[];
  globalAssertionIds?: string[];
  // Optional suite-local quick-adds before promotion to Repository
  localPrompts?: PromptTemplate[];
  localTests?: TestCase[];
  localAssertions?: AssertionConfig[];
  // Hydrated/resolved arrays for seamless compatibility with Matrix, YAML, RedTeam, Copilot & Runner
  prompts: PromptTemplate[];
  providerIds: string[];
  tests: TestCase[];
  defaultTest: {
    assert: AssertionConfig[];
  };
  redteam: RedTeamConfig;
  updatedAt: string;
}

export interface RepositoryState {
  folders: RepoFolder[];
  prompts: PromptTemplate[];
  testCases: TestCase[];
  globalAssertions: GlobalAssertionItem[];
}

export interface AssertionResult {
  assertionId: string;
  type: AssertionType;
  pass: boolean;
  score: number; // 0..1
  reason: string;
  expected?: string;
}

export type CellStatus = 'queued' | 'streaming' | 'passed' | 'failed' | 'error';

export interface CellResult {
  id: string; // `${testId}::${promptId}::${providerId}`
  testId: string;
  promptId: string;
  providerId: string;
  providerLabel: string;
  modelId: string;
  renderedPrompt: string;
  systemInstruction?: string;
  status: CellStatus;
  output: string;
  error?: string;
  cached?: boolean;
  latencyMs: number;
  ttftMs: number | null;
  promptTokens: number;
  completionTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  tokensPerSecond: number;
  estimatedCostUsd: number;
  assertionResults: AssertionResult[];
  pass: boolean;
  score: number;
  pluginId?: string;
  strategyId?: string;
  severity?: 'low' | 'medium' | 'high' | 'critical';
}

export interface EvalRunSummary {
  totalCells: number;
  passedCells: number;
  failedCells: number;
  errorCells: number;
  passRate: number; // 0..100
  avgLatencyMs: number;
  p95LatencyMs: number;
  totalTokens: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalCostUsd: number;
}

export interface EvalRun {
  id: string;
  suiteId: string;
  suiteName: string;
  type: 'eval' | 'redteam';
  createdAt: string;
  durationMs: number;
  cacheBypassed: boolean;
  batchId?: string;
  runIndex?: number;
  totalRuns?: number;
  prompts: PromptTemplate[];
  providers: Array<{ id: string; label: string; modelId: string; kind: ProviderKind }>;
  tests: TestCase[];
  results: Record<string, CellResult>;
  summary: EvalRunSummary;
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  path: string;
  message: string;
}

export interface CopilotProposedChanges {
  summary: string;
  newTests?: TestCase[];
  newAssertions?: AssertionConfig[];
  updatedPrompt?: {
    promptId?: string;
    label: string;
    raw: string;
    systemInstruction?: string;
  };
  suggestedPlugins?: string[];
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  proposedChanges?: CopilotProposedChanges;
  applied?: boolean;
}

export interface CachedResponseEntry {
  key: string;
  output: string;
  promptTokens: number;
  completionTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  latencyMs: number;
  createdAt: string;
}
