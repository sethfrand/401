import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(TEST_DIR, '..', '..');

function loadText(...relativePath: string[]): string {
  return readFileSync(path.join(WORKSPACE_ROOT, ...relativePath), 'utf-8');
}

function buildBundle(paths: string[][]): string {
  return paths
    .map((segments) => loadText(...segments))
    .join('\n\n');
}

describe('instruction bundle comparisons', () => {
  const codexWithRuflo = buildBundle([
    ['ruflo', 'AGENTS.md'],
  ]);

  const codexWithRufloAndMyTeam = buildBundle([
    ['AGENTS.md'],
    ['.myteam', 'ruflo-memory', 'skill.md'],
  ]);

  it('keeps Codex as the executor in both bundles', () => {
    expect(codexWithRuflo).toMatch(/Codex = EXECUTOR/i);
    expect(codexWithRuflo).toMatch(/YOU write the code \/ run the commands/i);

    expect(codexWithRufloAndMyTeam).toMatch(/Codex must still do the actual work/i);
    expect(codexWithRufloAndMyTeam).toMatch(/Do not treat Ruflo as the executor/i);
  });

  it('requires Ruflo memory usage in both bundles', () => {
    expect(codexWithRuflo).toMatch(/ALWAYS search memory BEFORE starting/i);
    expect(codexWithRuflo).toMatch(/ALWAYS store patterns AFTER success/i);

    expect(codexWithRufloAndMyTeam).toMatch(/use Ruflo memory search before implementation/i);
    expect(codexWithRufloAndMyTeam).toMatch(/use Ruflo memory store after successful completion/i);
    expect(codexWithRufloAndMyTeam).toMatch(/npx -y ruflo@latest memory search/i);
    expect(codexWithRufloAndMyTeam).toMatch(/npx -y ruflo@latest memory store/i);
  });

  it('adds MyTeam-specific role loading on top of the Ruflo workflow', () => {
    const myTeamOnlyRequirements = [
      /myteam get role/i,
      /Primary operating instructions come from `\.myteam\/`/i,
      /Treat loaded `myteam` role .* active system/i,
      /follow the loaded `myteam` role/i,
    ];

    for (const requirement of myTeamOnlyRequirements) {
      expect(codexWithRufloAndMyTeam).toMatch(requirement);
      expect(codexWithRuflo).not.toMatch(requirement);
    }
  });

  it('adds a stricter substantial-task workflow when MyTeam is present', () => {
    expect(codexWithRufloAndMyTeam).toMatch(/Expected workflow for substantial tasks:/i);
    expect(codexWithRufloAndMyTeam).toMatch(/1\.\s+Load the active `myteam` role\./i);
    expect(codexWithRufloAndMyTeam).toMatch(/2\.\s+If relevant, load the `ruflo-memory` skill\./i);
    expect(codexWithRufloAndMyTeam).toMatch(/3\.\s+Search Ruflo memory/i);
    expect(codexWithRufloAndMyTeam).toMatch(/6\.\s+Store a short reusable pattern in Ruflo memory/i);

    expect(codexWithRuflo).not.toMatch(/Load the active `myteam` role/i);
    expect(codexWithRuflo).not.toMatch(/load the `ruflo-memory` skill/i);
  });
});
