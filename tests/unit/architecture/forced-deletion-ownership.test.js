import fs from 'fs';
import path from 'path';

// Foundry v14 deprecates { '-=key': null } and v16 removes it. Reading such keys from
// incoming changes is fine; writing them belongs to the shared helper alone.
describe('forced deletion ownership', () => {
  const root = path.resolve(__dirname, '../../..');
  const owner = path.join(root, 'scripts/utils/forced-deletion.js');

  function getScriptFiles(directory) {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return getScriptFiles(entryPath);
      return entry.name.endsWith('.js') ? [entryPath] : [];
    });
  }

  test('only the shared helper writes legacy -= deletion keys', () => {
    const offenders = getScriptFiles(path.join(root, 'scripts'))
      .filter((filePath) => filePath !== owner)
      .flatMap((filePath) =>
        fs.readFileSync(filePath, 'utf8').split('\n').flatMap((line, index) =>
          /-=.*[=:]\s*null/.test(line) ? [`${path.relative(root, filePath)}:${index + 1}`] : [],
        ),
      );

    expect(offenders).toEqual([]);
  });
});
