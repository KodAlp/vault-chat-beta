import { ALLOWED_EXTENSIONS, CODE_EXTENSIONS, MAX_UPLOAD_BYTES } from './import-extensions';

/**
 * The ONE place that decides whether a file found in a picked folder is worth
 * importing. Used by BatchImport (browser folder picks, where the file
 * list comes from webkitRelativePath) and by the server folder scan
 * (folder-scan.ts, the Linux desktop picker), so the two cannot drift apart.
 * Pure and isomorphic on purpose: no fs, no #lib alias (the test runner cannot
 * resolve it).
 *
 * The server still re-checks everything when it imports a file; this is the
 * preview / pre-filter, never the security boundary.
 */

/** Directory levels below the picked root that are still looked at. */
export const MAX_SCAN_DEPTH = 20;
/** Most entries one folder scan may return. */
export const MAX_SCAN_ENTRIES = 10_000;

export type SkipReason = 'junk' | 'tooLarge' | 'unsupported' | 'tooDeep' | 'projectFile';

const IMPORTABLE_EXTENSIONS = new Set([...ALLOWED_EXTENSIONS, ...CODE_EXTENSIONS]);

export function extOf(name: string): string {
	const i = name.lastIndexOf('.');
	return i === -1 ? '' : name.slice(i).toLowerCase();
}

/** Hidden names (a leading dot: .git, .obsidian, .DS_Store), macOS zip junk
 * (__MACOSX) and Windows shell files. Applies to every path segment, so a
 * junk folder anywhere in a picked tree is skipped as a whole. */
export function isJunkName(name: string): boolean {
	const lower = name.toLowerCase();
	return name.startsWith('.') || lower === '__macosx' || lower === 'desktop.ini' || lower === 'thumbs.db';
}

export function isImportableExtension(ext: string): boolean {
	return IMPORTABLE_EXTENSIONS.has(ext.toLowerCase());
}

/** `relPath` is relative to the picked root (the root folder name itself is
 * not part of it), with / or \ separators. Returns why the file is skipped,
 * or null when it should be imported. */
export function skipReasonFor(relPath: string, size: number): SkipReason | null {
	const segments = relPath.split(/[\\/]+/).filter(Boolean);
	if (segments.length === 0) return 'junk';
	if (segments.length - 1 > MAX_SCAN_DEPTH) return 'tooDeep';
	if (segments.some(isJunkName)) return 'junk';
	if (size > MAX_UPLOAD_BYTES) return 'tooLarge';
	if (!isImportableExtension(extOf(segments[segments.length - 1]))) return 'unsupported';
	return null;
}

/* ---- Software-repository boilerplate (folder picks only) ---- */

const BOILERPLATE_STEMS = new Set([
	'license', 'licence', 'copying', 'notice', 'changelog', 'contributing', 'code_of_conduct', 'codeowners',
	'security', 'pull_request_template', 'issue_template', 'authors', 'contributors', 'funding'
]);
const DOC_EXTENSIONS = new Set(['.md', '.html', '.htm']);
const CONFIG_FILES = new Set([
	'package.json', 'package-lock.json', 'jsconfig.json', 'composer.json', 'deno.json', 'tsconfig.json'
]);
const VENDOR_DIRS = new Set(['node_modules', 'bower_components', '__pycache__', 'site-packages', 'venv']);
const PROJECT_MARKERS = new Set([
	'package.json', 'pyproject.toml', 'setup.py', 'setup.cfg', 'requirements.txt', 'pipfile', 'cargo.toml', 'go.mod',
	'pom.xml', 'build.gradle', 'build.gradle.kts', 'cmakelists.txt', 'makefile', 'tsconfig.json', 'composer.json',
	'gemfile', 'deno.json', 'pubspec.yaml'
]);
const TEMPLATE_DIRS = new Set([
	'templates', 'template', '_layouts', '_includes', 'partials', 'layouts', 'assets', 'asset', 'static', 'public', 'mustache'
]);

/** Folder picks only. Given EVERY file path found under the picked root (relative, / or \ separators, including
 * files the per-file filter rejects as unsupported), returns the paths that are software-repository boilerplate
 * and must be skipped as 'projectFile'. The Set holds the original input strings. README files and source code
 * only count inside a software project (a directory holding a package.json, Makefile, ...): an "awesome list"
 * repository's README or a course folder's loose .py examples are the content and stay. */
export function projectFileSkips(relPaths: string[]): Set<string> {
	const parsed = relPaths.map((p) => {
		const segs = p.split(/[\\/]+/).filter(Boolean).map((s) => s.toLowerCase());
		const base = segs[segs.length - 1] ?? '';
		return { p, dirs: segs.slice(0, -1), base };
	});
	// Software project roots (package.json, Makefile, ...) drop README, code and templates below them.
	// Repository roots (a LICENSE/COPYING file in any format) drop code and templates only: a license alone
	// marks a cloned repository, but its README may be the whole content (an "awesome list").
	const roots = new Set<string>();
	const repoRoots = new Set<string>();
	for (const f of parsed) {
		if (PROJECT_MARKERS.has(f.base)) roots.add(f.dirs.join('/'));
		if (/^(licen[sc]e|copying)([._-]|$)/.test(f.base)) repoRoots.add(f.dirs.join('/'));
	}

	const out = new Set<string>();
	for (const { p, dirs, base } of parsed) {
		const ext = extOf(base);
		const stem = base.split('.')[0];
		if (dirs.some((d) => VENDOR_DIRS.has(d))) {
			out.add(p);
			continue;
		}
		if (DOC_EXTENSIONS.has(ext) && (BOILERPLATE_STEMS.has(stem) || /^(licen[sc]e|code-of-conduct$)/.test(stem))) {
			out.add(p);
			continue;
		}
		if (
			CONFIG_FILES.has(base) ||
			/^tsconfig\..+\.json$/.test(base) ||
			/\.config\.(js|ts|mjs|cjs|json)$/.test(base) ||
			base.endsWith('.min.js') ||
			base.endsWith('.min.css') ||
			ext === '.map' ||
			base === '404.html' ||
			base === '404.htm' ||
			/^google[0-9a-f]{8,}\.html?$/.test(base) // site ownership verification page
		) {
			out.add(p);
			continue;
		}

		// Shallowest project (or repository) root at or above this file; depth 0 is the picked root itself.
		let rootDepth = -1;
		let software = false;
		for (let n = 0; n <= dirs.length; n++) {
			const d = dirs.slice(0, n).join('/');
			if (roots.has(d) || repoRoots.has(d)) {
				if (rootDepth === -1) rootDepth = n;
				if (roots.has(d)) software = true;
			}
		}
		if (rootDepth === -1) continue;
		if (stem === 'readme' && DOC_EXTENSIONS.has(ext)) {
			if (software) out.add(p);
		} else if (CODE_EXTENSIONS.has(ext) && ext !== '.json') out.add(p);
		else if ((ext === '.html' || ext === '.htm') && dirs.slice(rootDepth).some((d) => TEMPLATE_DIRS.has(d))) out.add(p);
	}
	return out;
}
