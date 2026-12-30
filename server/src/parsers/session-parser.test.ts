import { describe, test, expect } from 'bun:test';
import { parseJsonlLine, parseJsonlLines, toolNameToActivity, extractFileFromToolUse, parseUsage, parseTaskNotification, SKILL_BODY_PREFIX, classifyToolError, type ToolErrorKind } from './session-parser';

describe('parseUsage', () => {
  test('keeps cache read and cache write (creation) in separate buckets', () => {
    expect(parseUsage({ input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 20, cache_creation_input_tokens: 5 }))
      .toEqual({ input: 100, output: 50, cacheRead: 20, cacheWrite: 5 });
  });
  test('returns undefined for missing/empty/garbage usage', () => {
    expect(parseUsage(undefined)).toBeUndefined();
    expect(parseUsage(null)).toBeUndefined();
    expect(parseUsage({})).toBeUndefined();
    expect(parseUsage({ input_tokens: 0, output_tokens: 0 })).toBeUndefined();
    expect(parseUsage('nope')).toBeUndefined();
  });
  test('counts a cache-write-only message (no read, no input/output)', () => {
    expect(parseUsage({ input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 7 }))
      .toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 7 });
  });
  test('ignores negative/NaN values', () => {
    expect(parseUsage({ input_tokens: -5, output_tokens: 10 })).toEqual({ input: 0, output: 10, cacheRead: 0, cacheWrite: 0 });
  });
});

describe('toolNameToActivity', () => {
  test('Read/Grep/Glob map to reading', () => {
    expect(toolNameToActivity('Read')).toBe('reading');
    expect(toolNameToActivity('Grep')).toBe('reading');
    expect(toolNameToActivity('Glob')).toBe('reading');
  });

  test('Edit/Write map to editing', () => {
    expect(toolNameToActivity('Edit')).toBe('editing');
    expect(toolNameToActivity('Write')).toBe('editing');
  });

  test('Bash maps to bash', () => {
    expect(toolNameToActivity('Bash')).toBe('bash');
  });

  test('unknown tool maps to thinking', () => {
    expect(toolNameToActivity('SomeUnknownTool')).toBe('thinking');
  });

  test('Agent maps to delegating', () => {
    expect(toolNameToActivity('Agent')).toBe('delegating');
  });

  test('web tools and remote MCP servers map to external', () => {
    expect(toolNameToActivity('WebFetch')).toBe('external');
    expect(toolNameToActivity('WebSearch')).toBe('external');
    expect(toolNameToActivity('mcp__atlassian__getJiraIssue')).toBe('external');
    expect(toolNameToActivity('mcp__plugin_postman_postman__getCollection')).toBe('external');
    expect(toolNameToActivity('mcp__claude_ai_Claude_Docs__read')).toBe('external');
  });

  test('local MCP servers map to the tool they stand in for', () => {
    expect(toolNameToActivity('mcp__filestash__read_file')).toBe('reading');
    expect(toolNameToActivity('mcp__cachebro__read')).toBe('reading');
    expect(toolNameToActivity('mcp__cachebro-sqlite__read')).toBe('reading');
    expect(toolNameToActivity('mcp__code-review-graph__query_graph_tool')).toBe('reading');
    expect(toolNameToActivity('mcp__graphify__query')).toBe('reading');
    expect(toolNameToActivity('mcp__ide__getDiagnostics')).toBe('reading');
    expect(toolNameToActivity('mcp__idea__search')).toBe('reading');
    expect(toolNameToActivity('mcp__plugin_context-mode_context-mode__ctx_search')).toBe('reading');
    expect(toolNameToActivity('mcp__plugin_context-mode_context-mode__ctx_execute')).toBe('bash');
    expect(toolNameToActivity('mcp__plugin_context-mode_context-mode__ctx_execute_file')).toBe('bash');
    expect(toolNameToActivity('mcp__plugin_context-mode_context-mode__ctx_batch_execute')).toBe('bash');
  });

  test('local MCP tools that write go to editing, those that run code to bash', () => {
    expect(toolNameToActivity('mcp__filestash__write_file')).toBe('editing');
    expect(toolNameToActivity('mcp__filestash__edit_file')).toBe('editing');
    expect(toolNameToActivity('mcp__code-review-graph__apply_refactor_tool')).toBe('editing');
    expect(toolNameToActivity('mcp__ide__executeCode')).toBe('bash');
    expect(toolNameToActivity('mcp__idea__execute_sql_query')).toBe('bash');
    expect(toolNameToActivity('mcp__filestash__stash_status')).toBe('reading');
  });

  test('internal tools with no building stay at the castle', () => {
    for (const tool of ['ToolSearch', 'Skill', 'TaskCreate', 'SendMessage', 'Monitor', 'ScheduleWakeup']) {
      expect(toolNameToActivity(tool)).toBe('thinking');
    }
  });
});

describe('Bash command activity', () => {
  const activityOf = (command: string) => parseJsonlLine(JSON.stringify({
    type: 'assistant',
    uuid: 'bash',
    timestamp: '2026-04-15T17:30:00.000Z',
    sessionId: 'sess-1',
    message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { command } }] },
  }))!.activity;

  test('test runners are testing', () => {
    for (const command of [
      'bun test',
      'cd server && bun test 2>&1 | tail -3',
      'pnpm test 2>&1',
      'npm run test',
      'yarn test --watch=false',
      'go test ./...',
      'cargo test',
      'dotnet test App.Tests/App.UnitTests.csproj',
      './gradlew :modules:api:test --tests "*Payments*"',
      'APP_URL=/tmp/x ./gradlew clean test --rerun-tasks -q',
      'gradle check',
      'mvn -q test',
      './mvnw verify',
      'npx vitest run',
      'pnpm exec jest',
      'pytest -q tests/',
      'uv run pytest',
      'python3 -m pytest -x',
      'npx playwright test',
      'npm --prefix client test',
      'npm -w server test',
      'pnpm -r test',
      'pnpm --filter client test',
      'yarn workspace client test',
      'bun --cwd client test',
      'for i in 1 2; do pnpm test; done',
      'caffeinate -i bun test',
      'just test',
      'tox -e py312',
      './gradlew check -x test',
      'rtk proxy "./gradlew :modules:rpo:test --console=plain"',
      "bash -lc 'sh gradlew :modules:rpo:test'",
      'env APP_URL=/tmp/x ./gradlew test',
      'APP_URL=$(cd ../legacy && pwd) ./gradlew :modules:api:test',
    ]) expect(activityOf(command), command).toBe('testing');
  });

  test('commands that only mention tests stay bash', () => {
    for (const command of [
      'grep -v test',
      'find modules/rpo/src/test -name "*.java"',
      "rg -n foo -g '!**/test/**'",
      'cat jest.config.js',
      'ls vitest.config.ts pytest.ini',
      'bash hooks/test-hooks.sh',
      './gradlew build -x test',
      'echo pytest',
      'grep -r pytest .',
      'mvn test-compile',
      'echo "run bun test later"',
      'java -cp gradle/wrapper/gradle-wrapper.jar org.example.Main',
    ]) expect(activityOf(command), command).toBe('bash');
  });

  test('git wins over a test runner in the same command', () => {
    expect(activityOf('bun test && git commit -m "x"')).toBe('git');
  });
});

describe('extractFileFromToolUse', () => {
  test('extracts file_path from Read input', () => {
    expect(extractFileFromToolUse('Read', { file_path: '/src/foo.ts' })).toBe('/src/foo.ts');
  });

  test('extracts command from Bash input', () => {
    expect(extractFileFromToolUse('Bash', { command: 'npm test', description: 'run tests' })).toBe('npm test');
  });

  test('extracts file_path from Edit input', () => {
    expect(extractFileFromToolUse('Edit', { file_path: '/src/bar.ts', old_string: 'a', new_string: 'b' })).toBe('/src/bar.ts');
  });

  test('returns undefined for unknown input', () => {
    expect(extractFileFromToolUse('Skill', { skill: 'foo' })).toBeUndefined();
  });
});

describe('parseJsonlLine', () => {
  test('extracts tool_use from assistant message', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'abc-123',
      parentUuid: null,
      timestamp: '2026-04-15T17:25:51.132Z',
      sessionId: 'sess-1',
      cwd: '/project',
      slug: 'bubbly-waddling-cat',
      message: {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 'tool-1', name: 'Read', input: { file_path: '/src/foo.ts' } },
        ],
      },
    });

    const result = parseJsonlLine(line);
    expect(result).not.toBeNull();
    expect(result!.toolCalls).toHaveLength(1);
    expect(result!.toolCalls[0]!.name).toBe('Read');
    expect(result!.activity).toBe('reading');
    expect(result!.file).toBe('/src/foo.ts');
  });

  test('detects git activity from Bash command', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'abc-456',
      parentUuid: null,
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      slug: 'bubbly-waddling-cat',
      message: {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 'tool-2', name: 'Bash', input: { command: 'git commit -m "feat: something"' } },
        ],
      },
    });

    const result = parseJsonlLine(line);
    expect(result!.activity).toBe('git');
  });

  test('detects git activity when git command is chained after add', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'git-chained',
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 't', name: 'Bash', input: { command: 'git add . && git commit -m "x"' } },
        ],
      },
    });
    expect(parseJsonlLine(line)!.activity).toBe('git');
  });

  test('detects git activity when command is prefixed with cd', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'git-cd',
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 't', name: 'Bash', input: { command: 'cd /tmp/repo && git push origin main' } },
        ],
      },
    });
    expect(parseJsonlLine(line)!.activity).toBe('git');
  });

  test('read-only git commands stay as bash, not git', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'git-status',
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 't', name: 'Bash', input: { command: 'git status && git log --oneline' } },
        ],
      },
    });
    expect(parseJsonlLine(line)!.activity).toBe('bash');
  });

  test('Agent tool_use maps to delegating activity', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'agent-tool',
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: {
        role: 'assistant',
        content: [
          { type: 'tool_use', id: 't', name: 'Agent', input: { description: 'review the code', subagent_type: 'code-reviewer' } },
        ],
      },
    });
    expect(parseJsonlLine(line)!.activity).toBe('delegating');
  });

  test('parses user-role string prompt as a task event', () => {
    const line = JSON.stringify({
      type: 'user',
      uuid: 'u-prompt',
      parentUuid: null,
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      cwd: '/proj',
      slug: 'bubbly-waddling-cat',
      message: { role: 'user', content: 'please refactor this module' },
    });

    const result = parseJsonlLine(line);
    expect(result).not.toBeNull();
    expect(result!.kind).toBe('task');
    expect(result!.currentTask).toBe('please refactor this module');
    expect(result!.activity).toBe('thinking');
    expect(result!.sessionId).toBe('sess-1');
    expect(result!.cwd).toBe('/proj');
    expect(result!.timestamp).toBe(new Date('2026-04-15T17:30:00.000Z').getTime());
  });

  test.each(['[Request interrupted by user]', '[Request interrupted by user for tool use]'])('%s ends the turn and is not a prompt', (text) => {
    const line = JSON.stringify({
      type: 'user',
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: { role: 'user', content: [{ type: 'text', text }] },
    });
    const result = parseJsonlLine(line)!;
    expect(result.isTurnEnd).toBe(true);
    expect(result.kind).toBe('tool');
    expect(result.currentTask).toBeUndefined();
  });

  test('a prompt that only quotes the interruption stays a prompt', () => {
    const line = JSON.stringify({
      type: 'user',
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: { role: 'user', content: 'why do I see [Request interrupted by user]?' },
    });
    expect(parseJsonlLine(line)!.kind).toBe('task');
  });

  test('user-role string with isMeta=true returns null', () => {
    const line = JSON.stringify({
      type: 'user',
      uuid: 'u-meta',
      parentUuid: null,
      isMeta: true,
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: { role: 'user', content: 'some system-generated note' },
    });
    expect(parseJsonlLine(line)).toBeNull();
  });

  test('user-role string with slash-command artefact returns null', () => {
    const commandName = JSON.stringify({
      type: 'user',
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: { role: 'user', content: '<command-name>/effort</command-name>\n<command-args>max</command-args>' },
    });
    const stdout = JSON.stringify({
      type: 'user',
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: { role: 'user', content: '<local-command-stdout>ok</local-command-stdout>' },
    });
    const caveat = JSON.stringify({
      type: 'user',
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: { role: 'user', content: '<local-command-caveat>Caveat…</local-command-caveat>' },
    });

    expect(parseJsonlLine(commandName)).toBeNull();
    expect(parseJsonlLine(stdout)).toBeNull();
    expect(parseJsonlLine(caveat)).toBeNull();
  });

  test('user-role string with empty content returns null', () => {
    const line = JSON.stringify({
      type: 'user',
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: { role: 'user', content: '' },
    });
    expect(parseJsonlLine(line)).toBeNull();
  });

  test('returns null for system-type lines', () => {
    const line = JSON.stringify({
      type: 'system',
      uuid: 'sys-1',
      timestamp: '2026-04-15T17:25:00.000Z',
      sessionId: 'sess-1',
      message: { role: 'system', content: 'system notice' },
    });
    expect(parseJsonlLine(line)).toBeNull();
  });

  test('detects thinking from text-only assistant messages', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'abc-text',
      parentUuid: null,
      timestamp: '2026-04-15T17:25:00.000Z',
      sessionId: 'sess-1',
      slug: 'bubbly-waddling-cat',
      message: {
        role: 'assistant',
        content: [{ type: 'text', text: 'Let me analyze this carefully...' }],
      },
    });

    const result = parseJsonlLine(line);
    expect(result).not.toBeNull();
    expect(result!.activity).toBe('thinking');
    expect(result!.toolCalls).toHaveLength(0);
  });

  test('handles malformed JSON gracefully', () => {
    const result = parseJsonlLine('not valid json {{{');
    expect(result).toBeNull();
  });

  test('marks isTurnEnd when assistant message has only text (no tool_use)', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'turn-end',
      parentUuid: null,
      timestamp: '2026-04-15T17:25:00.000Z',
      sessionId: 'sess-1',
      slug: 'bubbly-waddling-cat',
      message: {
        role: 'assistant',
        content: [{ type: 'text', text: 'Done. Anything else?' }],
      },
    });

    const result = parseJsonlLine(line);
    expect(result!.isTurnEnd).toBe(true);
  });

  test('extracts model from assistant message.model', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'model-1',
      parentUuid: null,
      timestamp: '2026-04-15T17:25:00.000Z',
      sessionId: 'sess-1',
      slug: 'bubbly-waddling-cat',
      message: {
        role: 'assistant',
        model: 'claude-opus-4-6',
        content: [{ type: 'text', text: 'hi' }],
      },
    });

    const result = parseJsonlLine(line);
    expect(result!.model).toBe('claude-opus-4-6');
  });

  test('leaves model undefined when message.model is missing', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'model-2',
      parentUuid: null,
      timestamp: '2026-04-15T17:25:00.000Z',
      sessionId: 'sess-1',
      slug: 'bubbly-waddling-cat',
      message: {
        role: 'assistant',
        content: [{ type: 'text', text: 'hi' }],
      },
    });

    const result = parseJsonlLine(line);
    expect(result!.model).toBeUndefined();
  });

  test('does NOT mark isTurnEnd for a text block whose message continues with a tool_use', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'narration',
      parentUuid: null,
      timestamp: '2026-04-15T17:25:00.000Z',
      sessionId: 'sess-1',
      message: { role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'text', text: 'Let me check.' }] },
    });
    expect(parseJsonlLine(line)!.isTurnEnd).toBe(false);
  });

  test('marks isTurnEnd when Claude asks the user a question', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'ask',
      parentUuid: null,
      timestamp: '2026-04-15T17:25:00.000Z',
      sessionId: 'sess-1',
      message: {
        role: 'assistant',
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 'tu-ask', name: 'AskUserQuestion', input: { questions: [] } }],
      },
    });
    expect(parseJsonlLine(line)!.isTurnEnd).toBe(true);
  });

  test('text with a missing stop_reason still ends the turn; pause_turn does not', () => {
    const line = (stop?: string) => JSON.stringify({
      type: 'assistant', uuid: 'x', parentUuid: null, timestamp: '2026-04-15T17:25:00.000Z', sessionId: 'sess-1',
      message: { role: 'assistant', ...(stop !== undefined ? { stop_reason: stop } : {}), content: [{ type: 'text', text: 'Hi' }] },
    });
    expect(parseJsonlLine(line())!.isTurnEnd).toBe(true);
    expect(parseJsonlLine(line('end_turn'))!.isTurnEnd).toBe(true);
    expect(parseJsonlLine(line('pause_turn'))!.isTurnEnd).toBe(false);
  });

  test('a question to the user becomes the last message', () => {
    const line = JSON.stringify({
      type: 'assistant', uuid: 'ask-2', parentUuid: null, timestamp: '2026-04-15T17:25:00.000Z', sessionId: 'sess-1',
      message: {
        role: 'assistant',
        content: [{ type: 'tool_use', id: 'tu-ask', name: 'AskUserQuestion', input: { questions: [{ question: 'Commit now?' }] } }],
      },
    });
    expect(parseJsonlLine(line)!.lastMessage).toBe('Commit now?');
  });

  test('ExitPlanMode waits for the user', () => {
    const line = JSON.stringify({
      type: 'assistant', uuid: 'plan', parentUuid: null, timestamp: '2026-04-15T17:25:00.000Z', sessionId: 'sess-1',
      message: { role: 'assistant', content: [{ type: 'tool_use', id: 'tu-plan', name: 'ExitPlanMode', input: {} }] },
    });
    expect(parseJsonlLine(line)!.isTurnEnd).toBe(true);
  });

  test('does NOT mark isTurnEnd when assistant message includes tool_use', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'mixed',
      parentUuid: null,
      timestamp: '2026-04-15T17:25:00.000Z',
      sessionId: 'sess-1',
      slug: 'bubbly-waddling-cat',
      message: {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Reading file...' },
          { type: 'tool_use', id: 'tu-1', name: 'Read', input: { file_path: '/x.ts' } },
        ],
      },
    });

    const result = parseJsonlLine(line);
    expect(result!.isTurnEnd).toBe(false);
  });

  test('parses user-role tool_result with is_error:true into a toolError event', () => {
    const line = JSON.stringify({
      type: 'user',
      uuid: 'err-1',
      parentUuid: null,
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'tu-1', is_error: true, content: 'ENOENT' },
        ],
      },
    });

    const result = parseJsonlLine(line);
    expect(result).not.toBeNull();
    expect(result!.toolError).toBe('minor');
    expect(result!.kind).toBe('tool');
  });

  test('user-role tool_result without errors is telemetry only (no activity, no error flag)', () => {
    const line = JSON.stringify({
      type: 'user',
      uuid: 'ok-1',
      parentUuid: null,
      timestamp: '2026-04-15T17:30:00.000Z',
      sessionId: 'sess-1',
      message: {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'tu-1', content: 'ok' }],
      },
    });

    const ev = parseJsonlLine(line);
    expect(ev).not.toBeNull();
    expect(ev!.kind).toBe('telemetry');
    expect(ev!.toolError).toBeUndefined();
    expect(ev!.toolCalls).toEqual([]);
  });

  test('last-prompt line is flagged as resume hint with sentinel timestamp', () => {
    const line = JSON.stringify({
      type: 'last-prompt',
      lastPrompt: 'procedi',
      sessionId: 'sess-resume',
    });
    const result = parseJsonlLine(line);
    expect(result).not.toBeNull();
    expect(result!.isResumeHint).toBe(true);
    expect(result!.timestamp).toBe(0);
    expect(result!.currentTask).toBe('procedi');
    expect(result!.kind).toBe('task');
  });

  test('last-prompt with empty lastPrompt returns null', () => {
    const line = JSON.stringify({
      type: 'last-prompt',
      lastPrompt: '',
      sessionId: 'sess-resume',
    });
    expect(parseJsonlLine(line)).toBeNull();
  });

  test('extracts lastMessage from assistant text blocks', () => {
    const line = JSON.stringify({
      type: 'assistant',
      uuid: 'abc-msg',
      parentUuid: null,
      timestamp: '2026-04-15T17:25:00.000Z',
      sessionId: 'sess-1',
      slug: 'bubbly-waddling-cat',
      message: {
        role: 'assistant',
        content: [
          { type: 'text', text: 'I have completed the implementation. All tests pass.' },
          { type: 'tool_use', id: 'tool-1', name: 'Bash', input: { command: 'bun test' } },
        ],
      },
    });

    const result = parseJsonlLine(line);
    expect(result!.lastMessage).toBe('I have completed the implementation. All tests pass.');
  });
});

describe('parseJsonlLine telemetry', () => {
  const base = { uuid: 'u1', parentUuid: null, timestamp: '2026-10-15T07:14:36.687Z', sessionId: 'sess-1', cwd: '/project' };

  test('carries skill/plugin attribution, skill invocations and plugin calls from an assistant line', () => {
    const line = JSON.stringify({
      ...base, type: 'assistant', attributionSkill: 'superpowers:brainstorming', attributionPlugin: 'superpowers',
      message: {
        role: 'assistant', id: 'msg-1',
        content: [
          { type: 'tool_use', id: 'tu-skill', name: 'Skill', input: { skill: 'superpowers:brainstorming' } },
          { type: 'tool_use', id: 'tu-mcp', name: 'mcp__plugin_chrome-devtools-mcp_chrome-devtools__take_screenshot', input: {} },
        ],
      },
    });
    const ev = parseJsonlLine(line)!;
    expect(ev.kind).toBe('tool');
    expect(ev.attribution).toEqual({ skill: 'superpowers:brainstorming', plugin: 'superpowers' });
    expect(ev.skillInvocations).toEqual(['superpowers:brainstorming']);
    expect(ev.pluginCalls).toEqual([{ name: 'chrome-devtools-mcp', kind: 'plugin', toolUseId: 'tu-mcp' }]);
  });

  test('assistant lines without attribution or plugins leave the fields undefined', () => {
    const line = JSON.stringify({
      ...base, type: 'assistant',
      message: { role: 'assistant', id: 'msg-2', content: [{ type: 'tool_use', id: 'tu-1', name: 'Read', input: { file_path: '/a.ts' } }] },
    });
    const ev = parseJsonlLine(line)!;
    expect(ev.attribution).toBeUndefined();
    expect(ev.skillInvocations).toBeUndefined();
    expect(ev.pluginCalls).toBeUndefined();
  });

  test('successful tool_result lines become telemetry events carrying result sizes (text blocks only)', () => {
    const line = JSON.stringify({
      ...base, type: 'user',
      message: {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'tu-1', content: 'abcdefgh' },
          { type: 'tool_result', tool_use_id: 'tu-2', content: [{ type: 'text', text: 'abcd' }, { type: 'image', source: {} }, { type: 'text', text: 'ef' }] },
        ],
      },
    });
    const ev = parseJsonlLine(line)!;
    expect(ev.kind).toBe('telemetry');
    expect(ev.toolResults).toEqual([{ toolUseId: 'tu-1', chars: 8 }, { toolUseId: 'tu-2', chars: 6 }]);
    expect(ev.toolCalls).toEqual([]);
    expect(ev.toolError).toBeUndefined();
  });

  test('a background Agent launch acknowledgement is flagged as such', () => {
    const ack = 'Async agent launched successfully. (This tool result is internal metadata)\nagentId: a0123456789abcdef';
    const line = JSON.stringify({
      ...base, type: 'user',
      message: { role: 'user', content: [{ tool_use_id: 'tu-1', type: 'tool_result', content: [{ type: 'text', text: ack }] }] },
    });
    expect(parseJsonlLine(line)!.toolResults).toEqual([{ toolUseId: 'tu-1', chars: ack.length, launchAck: true }]);
  });

  test('a foreground Agent report is not an acknowledgement, even with leading whitespace', () => {
    const line = JSON.stringify({
      ...base, type: 'user',
      message: { role: 'user', content: [{ tool_use_id: 'tu-1', type: 'tool_result', content: [{ type: 'text', text: '\n  Found 3 issues.' }] }] },
    });
    expect(parseJsonlLine(line)!.toolResults).toEqual([{ toolUseId: 'tu-1', chars: 18 }]);
  });

  test('an acknowledgement with leading whitespace is still flagged', () => {
    const line = JSON.stringify({
      ...base, type: 'user',
      message: { role: 'user', content: [{ tool_use_id: 'tu-1', type: 'tool_result', content: [{ type: 'text', text: '\nAsync agent launched successfully.' }] }] },
    });
    expect(parseJsonlLine(line)!.toolResults?.[0]?.launchAck).toBe(true);
  });

  test('error tool_result lines stay debugging events and still report result sizes', () => {
    const line = JSON.stringify({
      ...base, type: 'user',
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-1', content: 'boom', is_error: true }] },
    });
    const ev = parseJsonlLine(line)!;
    expect(ev.kind).toBe('tool');
    expect(ev.activity).toBe('debugging');
    expect(ev.toolError).toBe('minor');
    expect(ev.toolResults).toEqual([{ toolUseId: 'tu-1', chars: 4, isError: true }]);
  });

  test('a skill body injected as a meta user message becomes a skillLoad telemetry event', () => {
    const path = '/Users/x/.claude/plugins/cache/mkt/superpowers/6.4.1/skills/brainstorming';
    const body = `${SKILL_BODY_PREFIX}${path}\n\n# Brainstorming\nlots of text`;
    const line = JSON.stringify({
      ...base, type: 'user', isMeta: true,
      message: { role: 'user', content: [{ type: 'text', text: body }] },
    });
    const ev = parseJsonlLine(line)!;
    expect(ev.kind).toBe('telemetry');
    expect(ev.skillLoad).toEqual({ path, chars: body.length });
    expect(ev.currentTask).toBeUndefined();
  });

  test('other meta user messages are still ignored', () => {
    const str = JSON.stringify({ ...base, type: 'user', isMeta: true, message: { role: 'user', content: 'hello' } });
    expect(parseJsonlLine(str)).toBeNull();
    const arr = JSON.stringify({ ...base, type: 'user', isMeta: true, message: { role: 'user', content: [{ type: 'text', text: 'plain reminder' }] } });
    expect(parseJsonlLine(arr)).toBeNull();
  });

  test('a background subagent task-notification is telemetry, not a prompt', () => {
    const text = '<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>toolu_01X</tool-use-id>\n<status>completed</status>\n<result>Found 16 issues</result>\n</task-notification>';
    const line = JSON.stringify({ ...base, type: 'user', message: { role: 'user', content: text } });
    const ev = parseJsonlLine(line)!;
    expect(ev.kind).toBe('telemetry');
    expect(ev.taskNotification).toEqual({ toolUseId: 'toolu_01X', resultChars: 'Found 16 issues'.length });
    expect(ev.currentTask).toBeUndefined();
  });

  test('a task-notification enqueued as a queue-operation line is telemetry; other queue operations are ignored', () => {
    const content = '<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>toolu_01Q</tool-use-id>\n<status>completed</status>\n<result>Report</result>\n</task-notification>';
    const queued = { type: 'queue-operation', timestamp: base.timestamp, sessionId: base.sessionId, content };
    const ev = parseJsonlLine(JSON.stringify({ ...queued, operation: 'enqueue' }))!;
    expect(ev.kind).toBe('telemetry');
    expect(ev.taskNotification).toEqual({ toolUseId: 'toolu_01Q', resultChars: 'Report'.length });
    expect(parseJsonlLine(JSON.stringify({ ...queued, operation: 'remove' }))).toBeNull();
    expect(parseJsonlLine(JSON.stringify({ ...queued, operation: 'enqueue', content: 'next prompt' }))).toBeNull();
  });

  test('a SubagentHandback call ends the subagent turn', () => {
    const line = JSON.stringify({
      ...base, type: 'assistant',
      message: { role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'toolu_H', name: 'SubagentHandback', input: {} }] },
    });
    expect(parseJsonlLine(line)!.isTurnEnd).toBe(true);
    const mixed = JSON.stringify({
      ...base, type: 'assistant',
      message: { role: 'assistant', stop_reason: 'tool_use', content: [
        { type: 'tool_use', id: 'toolu_R', name: 'Read', input: { file_path: '/a.ts' } },
        { type: 'tool_use', id: 'toolu_H2', name: 'SubagentHandback', input: {} },
      ] },
    });
    expect(parseJsonlLine(mixed)!.isTurnEnd).toBe(true);
  });

  test('parseTaskNotification rejects ordinary prompts and notifications without a tool-use id', () => {
    expect(parseTaskNotification('fix the bug')).toBeNull();
    expect(parseTaskNotification('<task-notification><task-id>a</task-id></task-notification>')).toBeNull();
    expect(parseTaskNotification('<task-notification><tool-use-id>t</tool-use-id></task-notification>'))
      .toEqual({ toolUseId: 't', resultChars: 0 });
  });

  test('compaction markers become telemetry events', () => {
    const sys = JSON.stringify({ ...base, type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted' });
    const ev = parseJsonlLine(sys)!;
    expect(ev.kind).toBe('telemetry');
    expect(ev.isCompaction).toBe(true);
    const summary = JSON.stringify({ ...base, type: 'user', isCompactSummary: true, message: { role: 'user', content: 'This session is being continued from a previous conversation…' } });
    const ev2 = parseJsonlLine(summary)!;
    expect(ev2.kind).toBe('telemetry');
    expect(ev2.isCompaction).toBe(true);
    expect(ev2.currentTask).toBeUndefined();
  });

  test('other system lines stay ignored', () => {
    const sys = JSON.stringify({ ...base, type: 'system', subtype: 'turn_duration', durationMs: 1000 });
    expect(parseJsonlLine(sys)).toBeNull();
  });
});

describe('session title and branch', () => {
  const asst = (gitBranch: string) => JSON.stringify({
    type: 'assistant', uuid: 'u', parentUuid: null, timestamp: '2026-12-24T10:00:00.000Z', sessionId: 's', cwd: '/p', gitBranch,
    message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Read', input: { file_path: '/p/a.ts' } }] },
  });

  test('an ai-title line becomes a telemetry event with the title and no timestamp', () => {
    const e = parseJsonlLine(JSON.stringify({ type: 'ai-title', aiTitle: 'Etapa 5', sessionId: 's' }));
    expect(e!.kind).toBe('telemetry');
    expect(e!.title).toBe('Etapa 5');
    expect(e!.timestamp).toBe(0);
  });

  test('an empty ai-title is ignored', () => {
    expect(parseJsonlLine(JSON.stringify({ type: 'ai-title', aiTitle: '', sessionId: 's' }))).toBeNull();
  });

  test('an agent-setting line becomes a telemetry event with the agent name', () => {
    const e = parseJsonlLine(JSON.stringify({ type: 'agent-setting', agentSetting: 'tester', sessionId: 's' }));
    expect(e!.kind).toBe('telemetry');
    expect(e!.sessionId).toBe('s');
    expect(e!.agentSetting).toBe('tester');
    expect(e!.timestamp).toBe(0);
  });

  test('an empty agent-setting is kept so the session drops its agent', () => {
    const e = parseJsonlLine(JSON.stringify({ type: 'agent-setting', agentSetting: '', sessionId: 's' }));
    expect(e!.agentSetting).toBe('');
  });

  test('message lines carry their branch, except HEAD', () => {
    expect(parseJsonlLine(asst('feature/x'))!.gitBranch).toBe('feature/x');
    expect(parseJsonlLine(asst('HEAD'))!.gitBranch).toBeUndefined();
  });
});

describe('tool error classification', () => {
  test.each([
    ["The user doesn't want to proceed with this tool use.", 'user'],
    ['PreToolUse:Bash hook error: permission denied by policy', 'hook'],
    ['Permission for this action was denied by the auto mode classifier', 'denied'],
    ['Exit code 1', 'minor'],
    ['Exit code 1\ncat: x: Permission denied', 'minor'],
    ['Permission denied (publickey).', 'minor'],
    ['Permission to use Bash has been denied.', 'denied'],
    ['Permission to use Bash with command set -e\nls x has been denied.', 'denied'],
  ])('%s -> %s', (text, kind) => {
    expect(classifyToolError(text)).toBe(kind as ToolErrorKind);
  });

  test('reads text blocks and keeps the worst error of the line', () => {
    const line = JSON.stringify({
      type: 'user', uuid: 'e', parentUuid: null, timestamp: '2026-04-15T17:30:00.000Z', sessionId: 's',
      message: { role: 'user', content: [
        { type: 'tool_result', tool_use_id: 'a', is_error: true, content: 'Exit code 1' },
        { type: 'tool_result', tool_use_id: 'b', is_error: true, content: [{ type: 'text', text: 'Permission to use Bash has been denied.' }] },
      ] },
    });
    const ev = parseJsonlLine(line)!;
    expect(ev.toolError).toBe('denied');
    expect(ev.errorText).toBe('Permission to use Bash has been denied.');
    expect(ev.toolSuccesses).toBe(0);
  });

  test('counts the successful results that share the line', () => {
    const line = JSON.stringify({
      type: 'user', uuid: 'e', parentUuid: null, timestamp: '2026-04-15T17:30:00.000Z', sessionId: 's',
      message: { role: 'user', content: [
        { type: 'tool_result', tool_use_id: 'a', is_error: true, content: 'Exit code 2\nmore' },
        { type: 'tool_result', tool_use_id: 'b', content: 'ok' },
      ] },
    });
    const ev = parseJsonlLine(line)!;
    expect(ev.toolSuccesses).toBe(1);
    expect(ev.errorText).toBe('Exit code 2');
  });

  test('flags the synthetic API error line', () => {
    const line = JSON.stringify({
      type: 'assistant', uuid: 'x', parentUuid: null, timestamp: '2026-04-15T17:30:00.000Z', sessionId: 's',
      isApiErrorMessage: true,
      message: { role: 'assistant', model: '<synthetic>', stop_reason: 'stop_sequence', content: [{ type: 'text', text: 'Not logged in' }] },
    });
    const ev = parseJsonlLine(line)!;
    expect(ev.apiError).toBe(true);
    expect(ev.isTurnEnd).toBe(true);
  });
});

describe('git writes', () => {
  const activity = (command: string) => parseJsonlLine(JSON.stringify({
    type: 'assistant', sessionId: 's', timestamp: '2026-12-25T10:00:00.000Z',
    message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { command } }] },
  }))!.activity;

  test('global options before the subcommand still count', () => {
    expect(activity('git -C /repo commit -m x')).toBe('git');
    expect(activity('git -C "/my repo" -c user.name=x push')).toBe('git');
    expect(activity('git --no-pager merge main')).toBe('git');
  });

  test('longer names and read-only commands do not', () => {
    expect(activity('git merge-base main HEAD')).toBe('bash');
    expect(activity('git -C /repo log')).toBe('bash');
  });
});

describe('malformed lines', () => {
  test('JSON that is not an object is skipped instead of breaking the batch', () => {
    const good = JSON.stringify({ type: 'user', sessionId: 's', timestamp: '2026-12-25T10:00:00.000Z', message: { role: 'user', content: 'hi' } });
    expect(parseJsonlLines(['null', '42', '{broken', good].join('\n')).map((e) => e.currentTask)).toEqual(['hi']);
  });

  test('a tool call without input keeps its line', () => {
    const line = JSON.stringify({
      type: 'assistant', sessionId: 's', timestamp: '2026-12-25T10:00:00.000Z',
      message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Read' }] },
    });
    expect(parseJsonlLine(line)).toMatchObject({ activity: 'reading', toolCalls: [{ name: 'Read', input: {} }] });
  });
});

describe('prompts and context the log writes in other shapes', () => {
  const parse = (line: Record<string, unknown>) => parseJsonlLine(JSON.stringify({ timestamp: '2026-12-30T10:00:00Z', sessionId: 's', cwd: '/p', ...line }));
  const prompt = (content: string) => parse({ type: 'user', message: { role: 'user', content } });

  test('a prompt sent mid-turn is the current task; messages from agents are not', () => {
    const queued = (kind: string, text: unknown) => parse({ type: 'attachment', attachment: { type: 'queued_command', prompt: text, origin: { kind } } });
    expect(queued('human', 'also fix this')).toMatchObject({ kind: 'task', currentTask: 'also fix this' });
    expect(queued('human', [{ type: 'image' }, { type: 'text', text: 'like this' }])).toMatchObject({ currentTask: 'like this' });
    expect(queued('peer', '<agent-message from="x">done</agent-message>')).toBeNull();
    expect(queued('task-notification', '<task-notification></task-notification>')).toBeNull();
    expect(parse({ type: 'attachment', attachment: { type: 'hook_success' } })).toBeNull();
  });

  test('a task-notification without a tool_use id is not a prompt', () => {
    expect(prompt('<task-notification>\n<task-id>a</task-id>\n<status>completed</status>\n</task-notification>')).toBeNull();
  });

  test('the task leaves out paste tags and image marks', () => {
    const paste = '<pasted_content id="1">\nlog line\n</pasted_content id="1">';
    expect(prompt(`look at this ${paste}`)!.currentTask).toBe('look at this');
    expect(prompt(paste)!.currentTask).toBe('log line');
    expect(prompt('[Image #5] make it blue')!.currentTask).toBe('make it blue');
    expect(prompt('[Image #5]')!.currentTask).toBe('[Image #5]');
  });

  test('the compaction boundary carries the tokens left', () => {
    expect(parse({ type: 'system', subtype: 'compact_boundary', compactMetadata: { preTokens: 275_000, postTokens: 27_000 } })).toMatchObject({ isCompaction: true, compactedTo: 27_000 });
    expect(parse({ type: 'system', subtype: 'compact_boundary' })!.compactedTo).toBeUndefined();
  });

  test('with an advisor in the middle, the context is the last pass of the model', () => {
    const pass = (type: string, cache: number) => ({ type, input_tokens: 2, output_tokens: 100, cache_read_input_tokens: cache, cache_creation_input_tokens: 0 });
    const assistant = (iterations: unknown[]) => parse({
      type: 'assistant', message: { role: 'assistant', id: 'm', content: [{ type: 'text', text: 'ok' }], usage: { ...pass('message', 509_000), iterations } },
    })!.contextTokens;
    expect(assistant([pass('message', 254_000), pass('advisor_message', 90_000), pass('message', 255_000)])).toBe(255_102);
    expect(assistant([pass('message', 254_000), pass('advisor_message', 90_000)])).toBe(254_102);
    expect(assistant([pass('message', 509_000)])).toBeUndefined();
  });
});
