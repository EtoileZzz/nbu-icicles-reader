import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');

test('snapshot script indexes all courses, channels, majors, and remote-first asset manifest', () => {
  execFileSync(process.execPath, [path.join(clientRoot, 'scripts', 'build-snapshot.mjs')], {
    cwd: clientRoot,
    stdio: 'pipe',
  });

  const snapshotPath = path.join(clientRoot, 'src', 'generated', 'snapshot.json');
  assert.ok(fs.existsSync(snapshotPath), 'snapshot.json should be generated');

  const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
  assert.equal(snapshot.upstream.owner, 'NBUComputerRepairClub');
  assert.equal(snapshot.upstream.repo, 'nbu-icicles');
  assert.ok(snapshot.majors.CS && snapshot.majors.ECE && snapshot.majors.EI && snapshot.majors.EE);

  const courses = snapshot.documents.filter((d) => d.isCourse);
  assert.ok(courses.length >= 50, `expected at least 50 courses, got ${courses.length}`);

  const dbCourse = courses.find((d) => d.title === '数据库');
  assert.ok(dbCourse, '数据库 course should exist');
  assert.equal(dbCourse.category, '专业课程');
  assert.ok(dbCourse.offerings.some((o) => o.major === 'CS' && o.semester === '大三上'));

  const channels = new Set(snapshot.documents.map((d) => d.channel));
  assert.ok(channels.has('新生专区'));
  assert.ok(channels.has('竞赛指南'));
  assert.ok(channels.has('课外拓展'));

  assert.ok(snapshot.assets.length > 0, 'asset manifest should be indexed');
  const modules = new Set(snapshot.assets.map((a) => a.module));
  assert.ok(modules.has('course-assets'), 'should classify course-assets module');
  assert.ok(modules.has('extra-images'), 'should classify extra-images module');
  assert.ok(snapshot.assets.every((a) => typeof a.size === 'number' && a.size > 0));
});
