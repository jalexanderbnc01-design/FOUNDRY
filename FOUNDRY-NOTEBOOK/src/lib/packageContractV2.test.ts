import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validatePackageDocument, type PackageValidationReport } from './packageContractV2';
import { PACKAGE_LIMITS, checkResourceUrl } from './packageSecurity';

const fixtureDir = join(process.cwd(), 'src', 'lib', 'fixtures');
const v2Path = join(fixtureDir, 'computer-architecture-lesson-package-v2.json');
const v1Path = join(fixtureDir, 'computer-architecture-lesson-package.json');

function loadV2(): any {
  return JSON.parse(readFileSync(v2Path, 'utf8'));
}
function loadV1(): any {
  return JSON.parse(readFileSync(v1Path, 'utf8'));
}
function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}
function codes(report: PackageValidationReport): string[] {
  return report.issues.map((i) => i.code);
}
function has(report: PackageValidationReport, code: string): boolean {
  return report.issues.some((i) => i.code === code && i.severity === 'error');
}

describe('educational package contract v2', () => {
  it('T01: valid v2 fixture passes', () => {
    const report = validatePackageDocument(loadV2());
    expect(report.ok).toBe(true);
    expect(report.contract).toBe('v2');
    expect(report.counts).toMatchObject({ courses: 1, modules: 1, chapters: 2, lessons: 3, objectives: 4, components: 9, resources: 6 });
  });

  it('T02: duplicate component id is rejected', () => {
    const doc = loadV2();
    doc.components[1].id = doc.components[0].id;
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_DUPLICATE_ID')).toBe(true);
  });

  it('T03: lesson referencing a missing component is rejected', () => {
    const doc = loadV2();
    doc.lessons[0].componentRefs = ['does-not-exist'];
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_REF_NOT_FOUND')).toBe(true);
    expect(report.issues.some((i) => i.code === 'PKG_REF_NOT_FOUND' && i.path.includes('componentRefs'))).toBe(true);
  });

  it('T04: unknown top-level fields are rejected', () => {
    for (const key of ['coursesX', 'studySchedule', 'simulations', 'notebookPages']) {
      const doc = loadV2();
      doc[key] = [{ id: 'x' }];
      const report = validatePackageDocument(doc);
      expect(report.ok, key).toBe(false);
      expect(has(report, 'PKG_UNKNOWN_KEY'), key).toBe(true);
    }
  });

  it('T05: unsupported schema version and negative revision are rejected', () => {
    const badVersion = loadV2();
    badVersion.schemaVersion = '9.9.9';
    const vReport = validatePackageDocument(badVersion);
    expect(vReport.ok).toBe(false);
    expect(vReport.contract).toBe('unknown');
    expect(has(vReport, 'PKG_SCHEMA_VERSION_UNSUPPORTED')).toBe(true);

    const badRev = loadV2();
    badRev.revision = -3;
    const rReport = validatePackageDocument(badRev);
    expect(rReport.ok).toBe(false);
    expect(has(rReport, 'PKG_REVISION')).toBe(true);
  });

  it('T06: unknown component type is rejected', () => {
    const doc = loadV2();
    doc.components[0].type = 'hologram';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(report.issues.some((i) => i.code.startsWith('PKG_COMPONENT_'))).toBe(true);
  });

  it('T07: component claiming availability with unavailable dependency fails structurally', () => {
    const doc = loadV2();
    // ca-simulation-01 is an unsupported 'timeline' activity; claiming it available must fail.
    const sim = doc.components.find((c: any) => c.id === 'ca-simulation-01');
    sim.availability = 'available';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_COMPONENT_DEPENDENCY_UNAVAILABLE')).toBe(true);
  });

  it('T08: lesson listing itself as prerequisite is rejected', () => {
    const doc = loadV2();
    doc.lessons[1].prerequisiteLessonRefs = ['lesson-ca-02'];
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_PREREQUISITE_SELF')).toBe(true);
  });

  it('T09: prerequisite referencing a nonexistent lesson is rejected', () => {
    const doc = loadV2();
    doc.lessons[1].prerequisiteLessonRefs = ['lesson-ghost'];
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_PREREQUISITE_MISSING')).toBe(true);
  });

  it('T10: lesson packageId/packageRevision mismatch is rejected', () => {
    const doc = loadV2();
    doc.lessons[0].packageId = 'other-package';
    doc.lessons[0].packageRevision = 99;
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_PACKAGE_ID_MISMATCH')).toBe(true);
    expect(has(report, 'PKG_PACKAGE_REVISION_MISMATCH')).toBe(true);
  });

  it('T11: markup in IDs and unsafe markup in text are rejected', () => {
    const doc = loadV2();
    doc.lessons[0].id = '<script>alert(1)</script>';
    doc.lessons[0].title = '<img src=x onerror=alert(1)>';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_ID_INVALID')).toBe(true);
    expect(has(report, 'PKG_TEXT_POLICY')).toBe(true);
    // Errors must not echo the payload back unsanitized.
    const serialized = JSON.stringify(report.issues);
    expect(serialized).not.toContain('onerror=alert(1)');
  });

  it('T12: __proto__/prototype/constructor keys are rejected without pollution', () => {
    const raw = readFileSync(v2Path, 'utf8');
    const polluted = JSON.parse(
      raw.replace('"schemaVersion": "2.0.0"', '"__proto__": {"polluted": true}, "prototype": {"x": 1}, "constructor": {"y": 2}, "schemaVersion": "2.0.0"'),
    );
    const report = validatePackageDocument(polluted);
    expect(report.ok).toBe(false);
    expect(report.issues.filter((i) => i.code === 'PKG_DANGEROUS_KEY').length).toBeGreaterThanOrEqual(3);
    // No prototype pollution occurred.
    expect(({} as any).polluted).toBeUndefined();
    expect(({} as any).x).toBeUndefined();
    expect(({} as any).y).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call({}, 'polluted')).toBe(false);
  });

  it('T13: 2.5 MB inline resource content is rejected without echoing payload', () => {
    const doc = loadV2();
    const big = 'x'.repeat(2.5 * 1024 * 1024);
    doc.resources[0].content = big;
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_RESOURCE_TOO_LARGE')).toBe(true);
    const issue = report.issues.find((i) => i.code === 'PKG_RESOURCE_TOO_LARGE');
    expect(issue).toBeDefined();
    expect(JSON.stringify(issue).length).toBeLessThan(2000);
    expect(JSON.stringify(issue)).not.toContain(big.slice(0, 100));
  });

  it('T14: file: and link-local URLs are rejected', () => {
    const doc = loadV2();
    doc.resources[0].sourceRef = 'file:///etc/passwd';
    doc.resources[1].storageRef = 'https://169.254.169.254/latest/meta-data';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    const urlIssues = report.issues.filter((i) => i.code === 'PKG_URL_POLICY');
    expect(urlIssues.length).toBeGreaterThanOrEqual(2);
    expect(urlIssues.some((i) => i.actual === 'FILE_SCHEME')).toBe(true);
    expect(urlIssues.some((i) => i.actual === 'PRIVATE_OR_LOOPBACK_URL')).toBe(true);
  });
});

describe('educational package contract v2 — additional cases', () => {
  it('duplicate lesson ids are rejected', () => {
    const doc = loadV2();
    doc.lessons[1].id = doc.lessons[0].id;
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_DUPLICATE_ID')).toBe(true);
  });

  it('duplicate resource ids are rejected', () => {
    const doc = loadV2();
    doc.resources[1].id = doc.resources[0].id;
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_DUPLICATE_ID')).toBe(true);
  });

  it('duplicate objective ids are rejected', () => {
    const doc = loadV2();
    doc.objectives[1].id = doc.objectives[0].id;
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_DUPLICATE_ID')).toBe(true);
  });

  it('cross-package reference mismatch is rejected (resource packageId)', () => {
    const doc = loadV2();
    doc.resources[0].packageId = 'foreign-package';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_PACKAGE_ID_MISMATCH')).toBe(true);
  });

  it('cyclic prerequisites across several lessons are rejected', () => {
    const doc = loadV2();
    doc.lessons[0].prerequisiteLessonRefs = ['lesson-ca-03'];
    doc.lessons[1].prerequisiteLessonRefs = ['lesson-ca-01'];
    doc.lessons[2].prerequisiteLessonRefs = ['lesson-ca-02'];
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_PREREQUISITE_CYCLE')).toBe(true);
  });

  it('excessive nesting depth is rejected', () => {
    let deep: any = {};
    for (let i = 0; i < PACKAGE_LIMITS.maxDepth + 10; i++) deep = { a: deep };
    const doc = loadV2();
    doc.extensions = { simulations: [{ id: 'sim-1', schemaVersion: '2.0.0', payload: deep }] };
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_JSON_TOO_DEEP')).toBe(true);
  });

  it('entity count limits are enforced via options', () => {
    const doc = loadV2();
    const report = validatePackageDocument(doc, { maxLessons: 2 });
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_LIMIT_EXCEEDED')).toBe(true);
  });

  it('error order is deterministic across runs', () => {
    const doc = loadV2();
    doc.lessons[0].componentRefs = ['missing-a'];
    doc.lessons[1].componentRefs = ['missing-b'];
    doc.components[0].id = doc.components[1].id;
    const a = validatePackageDocument(clone(doc));
    const b = validatePackageDocument(clone(doc));
    expect(JSON.stringify(a.issues)).toBe(JSON.stringify(b.issues));
    const paths = a.issues.map((i) => i.path);
    expect(paths).toEqual([...paths].sort((x, y) => x.localeCompare(y)));
  });

  it('valid legacy v1 package routes to v1-legacy and passes', () => {
    const report = validatePackageDocument(loadV1());
    expect(report.contract).toBe('v1-legacy');
    expect(report.ok).toBe(true);
    expect(report.issues).toHaveLength(0);
  });

  it('unknown schema versions are rejected', () => {
    const doc = loadV2();
    doc.schemaVersion = '3.0.0';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(report.contract).toBe('unknown');
    expect(has(report, 'PKG_SCHEMA_VERSION_UNSUPPORTED')).toBe(true);
  });

  it('lesson must be placed in the chapter that lists it (bidirectional)', () => {
    const doc = loadV2();
    // Move lesson-ca-03 into chapter-ca-01's lessonIds while keeping its own chapterId.
    const ch1 = doc.courses[0].modules[0].chapters[0];
    const ch2 = doc.courses[0].modules[0].chapters[1];
    ch1.lessonIds.push('lesson-ca-03');
    ch2.lessonIds = ch2.lessonIds.filter((id: string) => id !== 'lesson-ca-03');
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(report.issues.some((i) => i.code === 'PKG_REF_MISMATCH' || i.code === 'PKG_REF_NOT_FOUND')).toBe(true);
  });

  it('component reading resourceRef must resolve to an available resource', () => {
    const doc = loadV2();
    doc.components.find((c: any) => c.id === 'ca-reading-01').configuration.resourceRef = 'resource-ca-missing';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_COMPONENT_DEPENDENCY_UNAVAILABLE')).toBe(true);
  });

  it('unsupported URL schemes are rejected', () => {
    const doc = loadV2();
    doc.resources[0].sourceRef = 'javascript:alert(1)';
    doc.resources[0].storageRef = 'ftp://example.com/x';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(report.issues.filter((i) => i.code === 'PKG_URL_POLICY').length).toBeGreaterThanOrEqual(2);
  });

  it('private URLs are rejected by default and allowed only via explicit option', () => {
    const doc = loadV2();
    doc.resources[0].sourceRef = 'http://localhost:8080/local-file';
    const strict = validatePackageDocument(clone(doc));
    expect(strict.ok).toBe(false);
    expect(has(strict, 'PKG_URL_POLICY')).toBe(true);
    const dev = validatePackageDocument(clone(doc), { allowPrivateUrls: true });
    expect(has(dev, 'PKG_URL_POLICY')).toBe(false);
  });
});

describe('Phase 1 corrections — F1 multi-chapter placement', () => {
  it('rejects a lesson listed by two different chapters', () => {
    const doc = loadV2();
    const ch1 = doc.courses[0].modules[0].chapters[0];
    const ch2 = doc.courses[0].modules[0].chapters[1];
    ch1.lessonIds.push('lesson-ca-03'); // also still in ch2
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    const multi = report.issues.filter((i) => i.code === 'PKG_LESSON_MULTI_PLACEMENT');
    expect(multi.length).toBe(2); // every listing is flagged
    expect(multi.every((i) => i.entityId === 'lesson-ca-03')).toBe(true);
    expect(multi.map((i) => i.path).sort()).toEqual([
      'courses[0].modules[0].chapters[0].lessonIds',
      'courses[0].modules[0].chapters[1].lessonIds',
    ]);
  });

  it('rejects a lesson listed twice inside one chapter', () => {
    const doc = loadV2();
    const ch1 = doc.courses[0].modules[0].chapters[0];
    ch1.lessonIds.push('lesson-ca-01');
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_DUPLICATE_REF')).toBe(true);
  });

  it('rejects a lesson claiming a chapter that does not list it', () => {
    const doc = loadV2();
    doc.lessons[2].chapterId = 'chapter-ca-01'; // claims ch1, which does not list it
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(report.issues.some((i) => i.code === 'PKG_REF_MISMATCH' || i.code === 'PKG_LESSON_MULTI_PLACEMENT')).toBe(true);
  });

  it('rejects a chapter listing a lesson that claims another chapter', () => {
    const doc = loadV2();
    // ch2 additionally lists lesson-ca-01 which claims ch1; ch1 still lists it too.
    const ch2 = doc.courses[0].modules[0].chapters[1];
    ch2.lessonIds.push('lesson-ca-01');
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(report.issues.some((i) => i.code === 'PKG_LESSON_MULTI_PLACEMENT' || i.code === 'PKG_REF_MISMATCH')).toBe(true);
  });

  it('validation result is independent of array ordering', () => {
    const docA = loadV2();
    docA.courses[0].modules[0].chapters[0].lessonIds.push('lesson-ca-03');
    const docB = loadV2();
    // Same logical mutation, different ordering: prepend instead of append,
    // and reorder the lessons array.
    docB.courses[0].modules[0].chapters[0].lessonIds.unshift('lesson-ca-03');
    docB.lessons.reverse();
    const a = validatePackageDocument(docA);
    const b = validatePackageDocument(docB);
    const sig = (r: PackageValidationReport) =>
      r.issues.map((i) => `${i.severity}|${i.code}|${i.path}|${i.entityId ?? ''}`).sort();
    expect(a.ok).toBe(false);
    expect(b.ok).toBe(false);
    expect(sig(a)).toEqual(sig(b));
  });
});

describe('Phase 1 corrections — F2 global entity ceilings', () => {
  const emptyModule = (id: string) => ({ id, schemaVersion: '2.0.0', title: id, chapters: [] });
  const emptyChapter = (id: string) => ({ id, schemaVersion: '2.0.0', title: id, lessonIds: [] });

  it('module ceiling: limit-1, exact, limit+1', () => {
    // Fixture has exactly 1 module.
    expect(validatePackageDocument(loadV2(), { maxModules: 1 }).ok).toBe(true); // exact
    const under = loadV2();
    expect(validatePackageDocument(under, { maxModules: 2 }).ok).toBe(true); // limit-1 headroom
    const over = loadV2();
    over.courses[0].modules.push(emptyModule('module-extra-1'));
    const r = validatePackageDocument(over, { maxModules: 1 });
    expect(r.ok).toBe(false);
    expect(has(r, 'PKG_LIMIT_EXCEEDED')).toBe(true);
    expect(r.issues.find((i) => i.code === 'PKG_LIMIT_EXCEEDED')?.actual).toBe('2');
  });

  it('chapter ceiling is package-wide across courses', () => {
    // Fixture has 2 chapters in 1 course. Two courses × 2 chapters = 4 > limit 3.
    const doc = loadV2();
    doc.courses.push({
      id: 'course-second', schemaVersion: '2.0.0', title: 'Second',
      modules: [{ id: 'module-second', schemaVersion: '2.0.0', title: 'M', chapters: [emptyChapter('chapter-x1'), emptyChapter('chapter-x2')] }],
    });
    const r = validatePackageDocument(doc, { maxChapters: 3 });
    expect(r.ok).toBe(false);
    const limitIssue = r.issues.find((i) => i.code === 'PKG_LIMIT_EXCEEDED' && i.actual === '4');
    expect(limitIssue).toBeDefined();
    expect(limitIssue?.message).toContain('chapter');
  });

  it('combined module totals across several courses exceed the limit', () => {
    const doc = loadV2();
    for (const n of [1, 2]) {
      doc.courses.push({
        id: `course-extra-${n}`, schemaVersion: '2.0.0', title: `Extra ${n}`,
        modules: [emptyModule(`module-extra-${n}`)],
      });
    }
    const r = validatePackageDocument(doc, { maxModules: 2 }); // fixture 1 + 2 extra = 3
    expect(r.ok).toBe(false);
    expect(r.issues.some((i) => i.code === 'PKG_LIMIT_EXCEEDED' && i.actual === '3')).toBe(true);
  });
});

describe('Phase 1 corrections — F3 URL hostname normalization', () => {
  const rejected = [
    'http://localhost./x',
    'http://foo.localhost./x',
    'http://LOCALHOST/x',
    'http://LocalHost.:8080/x',
    'http://[::1]/x',
    'http://[::]/x',
    'http://[fe80::1]/x',
    'http://[febf::abcd]/x',
    'http://[fc00::1]/x',
    'http://[fdff::1]/x',
    'http://[::ffff:127.0.0.1]/x',
    'http://[::ffff:10.0.0.1]/x',
    'https://169.254.169.254/latest/meta-data',
    'http://127.0.0.1/x',
    'http://192.168.1.1/x',
  ];
  for (const url of rejected) {
    it(`rejects ${url}`, () => {
      const r = checkResourceUrl(url);
      expect(r.ok, url).toBe(false);
      expect(r.reason).toBe('PRIVATE_OR_LOOPBACK_URL');
    });
  }
  const allowed = [
    'https://example.com/x',
    'https://example.com./x', // trailing dot on public name still resolves publicly
    'http://[2606:4700:4700::1111]/x', // public IPv6
    'http://[::ffff:8.8.8.8]/x', // IPv4-mapped public address
  ];
  for (const url of allowed) {
    it(`allows ${url}`, () => {
      expect(checkResourceUrl(url).ok, url).toBe(true);
    });
  }
  it('package-level: IPv6 link-local resource URL is rejected', () => {
    const doc = loadV2();
    doc.resources[0].sourceRef = 'http://[fe80::1]/x';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_URL_POLICY')).toBe(true);
  });
  it('allow-private-urls never permits unsafe schemes, credentials, or file access', () => {
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'https://user:pass@example.com/x']) {
      const r = checkResourceUrl(url, true);
      expect(r.ok, url).toBe(false);
    }
    // ...but does allow private dev hosts.
    expect(checkResourceUrl('http://localhost./x', true).ok).toBe(true);
    expect(checkResourceUrl('http://[::1]/x', true).ok).toBe(true);
  });
});

describe('Phase 1 corrections — F6 direct API NUL/control safety', () => {
  it('rejects NUL inside an extension payload via the direct API', () => {
    const doc = loadV2();
    doc.extensions.simulations = [{ id: 'sim-1', schemaVersion: '2.0.0', payload: 'bad\u0000value' }];
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_UNSAFE_STRING')).toBe(true);
    expect(report.issues.some((i) => i.code === 'PKG_UNSAFE_STRING' && i.path.includes('simulations'))).toBe(true);
  });

  it('rejects control characters in nested article table cells', () => {
    const doc = loadV2();
    const content = doc.resources[0].content;
    content[0].table.rows[0][0] = 'bad\u0007cell';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(report.issues.some((i) => i.code === 'PKG_UNSAFE_STRING' || i.code === 'PKG_TEXT_POLICY')).toBe(true);
  });

  it('permits tab/LF/CR in text content (documented policy)', () => {
    const doc = loadV2();
    doc.resources[1].content = '# Title\n\nLine one.\r\nLine two.\tTabbed.';
    const report = validatePackageDocument(doc);
    expect(has(report, 'PKG_UNSAFE_STRING')).toBe(false);
    expect(report.ok).toBe(true);
  });
});

describe('Phase 1 corrections — F7 article table keys', () => {
  it('rejects unknown keys inside table', () => {
    const doc = loadV2();
    doc.resources[0].content[0].table.extra = 'nope';
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_UNKNOWN_KEY')).toBe(true);
    expect(report.issues.some((i) => i.path.includes('table.extra'))).toBe(true);
  });

  it('rejects non-array rows and non-string cells', () => {
    const doc = loadV2();
    doc.resources[0].content[0].table.rows = [{ Stage: 'Fetch' }];
    const r1 = validatePackageDocument(doc);
    expect(r1.ok).toBe(false);
    expect(has(r1, 'PKG_ARRAY_REQUIRED')).toBe(true);

    const doc2 = loadV2();
    doc2.resources[0].content[0].table.rows = [[{ cell: 'object' }]];
    const r2 = validatePackageDocument(doc2);
    expect(r2.ok).toBe(false);
    expect(r2.issues.some((i) => i.code === 'PKG_TEXT_POLICY' || i.code === 'PKG_UNSAFE_STRING')).toBe(true);
  });

  it('accepts the valid table shape used by the fixture', () => {
    const doc = loadV2();
    expect(validatePackageDocument(doc).ok).toBe(true);
  });

  it('rejects dangerous keys nested inside table', () => {
    const doc = loadV2();
    const table = doc.resources[0].content[0].table;
    Object.defineProperty(table, '__proto__', { value: { polluted: true }, enumerable: true, configurable: true, writable: true });
    const report = validatePackageDocument(doc);
    expect(report.ok).toBe(false);
    expect(has(report, 'PKG_DANGEROUS_KEY')).toBe(true);
    expect(({} as any).polluted).toBeUndefined();
  });
});

describe('foundry-code package validate CLI', () => {
  const cli = join(__dirname, '..', '..', 'scripts', 'foundry-code.mjs');
  const run = (file: string, extra: string[] = []) => {
    try {
      const stdout = execFileSync(process.execPath, ['--experimental-strip-types', cli, 'package', 'validate', file, ...extra], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { code: 0, stdout };
    } catch (e: any) {
      return { code: e.status ?? -1, stdout: String(e.stdout ?? '') };
    }
  };
  const tmp = mkdtempSync(join(tmpdir(), 'pkgval-'));
  const writeTmp = (name: string, content: string) => {
    const p = join(tmp, name);
    writeFileSync(p, content);
    return p;
  };
  const cliV2Path = join(fixtureDir, 'computer-architecture-lesson-package-v2.json');
  const cliV1Path = join(fixtureDir, 'computer-architecture-lesson-package.json');

  it('exit 0 for valid v2 and v1 packages', () => {
    expect(run(cliV2Path).code).toBe(0);
    expect(run(cliV1Path).code).toBe(0);
  });

  it('exit 1 for a validation failure', () => {
    const doc = loadV2();
    doc.components[1].id = doc.components[0].id;
    const p = writeTmp('dup.json', JSON.stringify(doc));
    const res = run(p);
    expect(res.code).toBe(1);
    expect(JSON.parse(res.stdout).ok).toBe(false);
  });

  it('exit 2 for missing file and invalid JSON', () => {
    expect(run(join(tmp, 'nope.json')).code).toBe(2);
    const bad = writeTmp('bad.json', '{not json');
    expect(run(bad).code).toBe(2);
  });

  it('exit 1 for deeply nested JSON', () => {
    let deep = '{}';
    for (let i = 0; i < 20000; i++) deep = `{"a":${deep}}`;
    const p = writeTmp('deep.json', deep);
    const res = run(p);
    expect([1, 2]).toContain(res.code);
    expect(res.code).not.toBe(0);
  });

  it('--json output is deterministic across runs', () => {
    const doc = loadV2();
    doc.lessons[0].componentRefs = ['missing-a'];
    const p = writeTmp('det.json', JSON.stringify(doc));
    const a = run(p, ['--json']);
    const b = run(p, ['--json']);
    expect(a.code).toBe(1);
    expect(a.stdout).toBe(b.stdout);
    const parsed = JSON.parse(a.stdout);
    expect(parsed.ok).toBe(false);
    expect(Array.isArray(parsed.issues)).toBe(true);
  });

  it('F4: rejects unknown CLI flags with exit 2 and deterministic usage error', () => {
    const res = run(cliV2Path, ['--bogus']);
    expect(res.code).toBe(2);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toBe('USAGE');
    expect(typeof parsed.usage).toBe('string');
    // Deterministic: identical output across runs.
    expect(run(cliV2Path, ['--bogus']).stdout).toBe(res.stdout);
  });

  it('F4: rejects duplicate positional arguments with exit 2', () => {
    const res = run(cliV2Path, [cliV1Path]);
    expect(res.code).toBe(2);
    expect(JSON.parse(res.stdout).error).toBe('USAGE');
  });

  it('F4: accepts documented flags in any order', () => {
    expect(run(cliV2Path, ['--json', '--allow-private-urls']).code).toBe(0);
    expect(run(cliV2Path, ['--allow-private-urls']).code).toBe(0);
  });

  it('F5: raw NUL-containing file exits 2 as unsafe precondition', () => {
    const p = writeTmp('nul-raw.json', '{"schemaVersion":"2.0.0","packageId":"x' + String.fromCharCode(0) + 'y"}');
    const res = run(p);
    expect(res.code).toBe(2);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.ok).toBe(false);
    expect(parsed.issues[0].code).toBe('PKG_FILE_UNSAFE');
    expect(res.stdout).not.toContain(String.fromCharCode(0));
  });

  it('F6: escaped NUL inside JSON string is rejected by the API path (exit 1)', () => {
    // Valid JSON — the NUL arrives escaped; the direct-API safety pass must catch it.
    const p = writeTmp('nul-escaped.json', '{"schemaVersion":"2.0.0","packageId":"pkg-x","revision":1,"courses":[],"objectives":[],"lessons":[],"components":[],"extensions":{"simulations":[{"id":"s1","schemaVersion":"2.0.0","payload":"bad\\u0000value"}]}}');
    const res = run(p);
    expect(res.code).toBe(1);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.ok).toBe(false);
    expect(parsed.issues.some((i: any) => i.code === 'PKG_UNSAFE_STRING')).toBe(true);
  });
});
