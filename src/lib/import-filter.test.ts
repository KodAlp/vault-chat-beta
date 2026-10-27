import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skipReasonFor, isJunkName, extOf, projectFileSkips, MAX_SCAN_DEPTH } from './import-filter';
import { MAX_UPLOAD_BYTES } from './import-extensions';

test('importable documents and code pass', () => {
	assert.equal(skipReasonFor('a.pdf', 10), null);
	assert.equal(skipReasonFor('sub/dir/Notes.DOCX', 10), null);
	assert.equal(skipReasonFor('src\\main.rs', 10), null);
});

test('junk segments skip the whole subtree', () => {
	assert.equal(skipReasonFor('.git/config.json', 1), 'junk');
	assert.equal(skipReasonFor('x/__MACOSX/a.pdf', 1), 'junk');
	assert.equal(skipReasonFor('.hidden.pdf', 1), 'junk');
	assert.equal(skipReasonFor('desktop.ini', 1), 'junk');
	assert.equal(skipReasonFor('Thumbs.db', 1), 'junk');
	assert.equal(skipReasonFor('.obsidian/a.md', 1), 'junk');
});

test('size and extension limits', () => {
	assert.equal(skipReasonFor('a.pdf', MAX_UPLOAD_BYTES + 1), 'tooLarge');
	assert.equal(skipReasonFor('a.pdf', MAX_UPLOAD_BYTES), null);
	assert.equal(skipReasonFor('a.exe', 1), 'unsupported');
	assert.equal(skipReasonFor('noext', 1), 'unsupported');
});

test('depth cap', () => {
	const ok = Array.from({ length: MAX_SCAN_DEPTH }, () => 'd').join('/') + '/a.pdf';
	const deep = Array.from({ length: MAX_SCAN_DEPTH + 1 }, () => 'd').join('/') + '/a.pdf';
	assert.equal(skipReasonFor(ok, 1), null);
	assert.equal(skipReasonFor(deep, 1), 'tooDeep');
});

test('empty path is junk; helpers', () => {
	assert.equal(skipReasonFor('', 1), 'junk');
	assert.equal(isJunkName('notes'), false);
	assert.equal(extOf('A.TeX'), '.tex');
	assert.equal(extOf('x'), '');
});

const skipped = (paths: string[]) => [...projectFileSkips(paths)].sort();

test('projectFileSkips: boilerplate documents are skipped anywhere, real books are not', () => {
	const hits = ['LICENSE.md', 'a/CHANGELOG.md', 'NOTICE.html', 'license-code.md', 'LICENSE-CONTENT.md', 'code-of-conduct.md', 'CODE_OF_CONDUCT.md', 'docs/Contributing.htm'];
	const kept = ['Security.pdf', 'Notice.docx', 'license.txt', 'lessons.md'];
	assert.deepEqual(skipped([...hits, ...kept]), [...hits].sort());
});

test('projectFileSkips: project config files, minified assets, source maps and 404 pages', () => {
	const hits = ['package.json', 'x/package-lock.json', 'jsconfig.json', 'composer.json', 'deno.json', 'tsconfig.json', 'tsconfig.app.json', 'vite.config.ts', 'babel.config.json', 'a.config.mjs', 'static/css/bootstrap.min.css', 'js/app.min.js', 'app.js.map', '404.html', 'site/404.htm'];
	assert.deepEqual(skipped(hits), [...hits].sort());
	assert.deepEqual(skipped(['vocab/words.json', 'tsconfigs.json', 'config.json', 'notes/404.md']), []);
});

test('projectFileSkips: vendored directories are skipped at any depth', () => {
	const hits = ['node_modules/x/readme.md', 'a/Node_Modules/y.pdf', 'bower_components/z/a.md', 'lib/__pycache__/m.pdf', 'env/lib/site-packages/p/doc.md', 'VENV/notes.md'];
	assert.deepEqual(skipped(hits), [...hits].sort());
});

test('projectFileSkips: README and code are content outside a software project', () => {
	assert.deepEqual(skipped(['README.md', 'LICENSE', 'docs/guide.md']), []);
	assert.deepEqual(skipped(['lessons/example.py', 'lessons/Readme.md', 'notes/page.html']), []);
});

test('projectFileSkips: README and code are skipped inside a project, data and documents are not', () => {
	const paths = ['README.md', 'package.json', 'src/app.ts', 'src/style.css', 'src/App.svelte', 'data/words.json', 'docs/readme.html', 'README.de.md', 'book.pdf', 'notes.md'];
	assert.deepEqual(skipped(paths), ['README.de.md', 'README.md', 'docs/readme.html', 'package.json', 'src/App.svelte', 'src/app.ts', 'src/style.css'].sort());
});

test('projectFileSkips: a project marker only covers its own directory and below', () => {
	const paths = ['app/requirements.txt', 'app/src/main.py', 'app/README.md', 'app/data/words.json', 'other/README.md', 'other/tool.py', 'lessons/example.py'];
	assert.deepEqual(skipped(paths), ['app/README.md', 'app/src/main.py']);
	assert.deepEqual(skipped(['sibling/README.md', 'proj/Makefile', 'proj/README.md']), ['proj/README.md']);
});

test('projectFileSkips: html templates are skipped only inside a project', () => {
	assert.deepEqual(skipped(['repo/package.json', 'repo/templates/page.html', 'repo/docs/lesson.html', 'repo/public/index.htm']), ['repo/package.json', 'repo/public/index.htm', 'repo/templates/page.html']);
	assert.deepEqual(skipped(['notes/page.html', 'templates/page.html']), []);
	// Only directories below the project root count as template folders.
	assert.deepEqual(skipped(['static/Makefile', 'static/page.html']), []);
});

test('projectFileSkips: backslash separators, case-insensitive names, original strings returned', () => {
	const paths = ['App\\package.json', 'App\\SRC\\Main.PY', 'LICENSE.MD', 'MAKEFILE', 'ReadMe.md', 'Node_Modules\\x\\a.md', 'lessons\\notes.pdf'];
	const out = projectFileSkips(paths);
	assert.deepEqual([...out].sort(), ['App\\SRC\\Main.PY', 'App\\package.json', 'LICENSE.MD', 'Node_Modules\\x\\a.md', 'ReadMe.md']);
	for (const p of out) assert.ok(paths.includes(p));
});

test('projectFileSkips: a license marks a cloned repository: code and templates go, the README stays', () => {
	const paths = ['awesome/README.md', 'awesome/LICENSE', 'awesome/scripts/build.py', 'awesome/templates/card.html', 'awesome/data/words.json'];
	assert.deepEqual(skipped(paths), ['awesome/scripts/build.py', 'awesome/templates/card.html']);
	assert.deepEqual(skipped(['repo/COPYING.txt', 'repo/tool.js', 'repo/README.md']), ['repo/tool.js']);
	// A course folder without a license keeps its examples.
	assert.deepEqual(skipped(['course/week1/example.py', 'course/README.md']), []);
});

test('projectFileSkips: license variants and site verification pages', () => {
	assert.deepEqual(skipped(['a/LICENSES.md', 'b/licence.html', 'c/google51d3739b324aad5f.html', 'd/google-search.html']), [
		'a/LICENSES.md',
		'b/licence.html',
		'c/google51d3739b324aad5f.html'
	]);
});
