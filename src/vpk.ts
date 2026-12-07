import { type ReadableFileSystem, InitState, __console__ as console } from './index.js';
import { makeExponentialCache, type CacheKey, type CacheTracker, type ExpoCacheConfig } from './cache.js';
import { FileType, type FileStat } from './polyfill/index.js';
import { FileSystemError } from './errors.js';
import Path from 'path/posix';

export interface VpkFileInfo {
	type: FileType.File;
	crc: number;
	preloadBytes: Uint8Array;
	archiveIndex: number;
	offset: number;
	length: number;
}

export interface VpkFolderInfo {
	type: FileType.Directory;
}

const SIGNATURE = 0x55aa1234;
const INDEX_INLINE = 0x7fff;

const RE_SLASH = /[/\\]+/g;
const SLASH = '/';
const LE = true;

const FOLDER_ENTRY: Readonly<VpkFolderInfo> = Object.freeze({
	type: FileType.Directory
});

/**
 * The ideal path for a VPK is one which:
 * - Always starts with a `/`
 * - Never trails with a `/`
 * - Is lowercase
 */
export function normVpkPath(path: string) {
	path = path.replace(RE_SLASH, SLASH);
	if (path.length > 1 && path.at(-1) === '/') path = path.slice(0, -1);
	if (path.startsWith('./')) path = path.slice(1);
	else if (path.at(0) !== '/') path = '/' + path;
	return path.toLowerCase();
}

// TODO: Be more efficient with file reads & memory when accessing dir-inlined files!

export interface VpkSystemConfig {
	/**
	 * When enabled, VPK files will be kept in-memory as requested to avoid file re-reads.
	 * A {@link CacheTracker} is used to calculate the lifetimes of each file based on a file activity heuristic.
	 */
	cache: boolean;
	/**
	 * The configuration for the file cache tracker.
	 */
	cacheConfig?: ExpoCacheConfig;
}

function parseVpkSystemConfig(options?: Partial<VpkSystemConfig>) {
	options ??= {};
	options.cache ??= true;
	return options as VpkSystemConfig;
}

export class VpkSystem implements ReadableFileSystem {
	public readonly kind = 'vpk';
	public readonly fs: ReadableFileSystem;
	public readonly name: string; // XYZ
	public readonly path: string; // ABC/XYZ_dir.vpk
	public readonly root: string; // ABC/

	public state = InitState.Unknown;
	public version = 2;

	config: VpkSystemConfig;
	protected files:  Record<string, VpkFileInfo | VpkFolderInfo> = { '/': FOLDER_ENTRY };
	protected cache?: Record<CacheKey, Uint8Array>;
	protected cacheTracker?: CacheTracker<CacheKey>;

	protected treeSize: number = 0;
	public readonly single: boolean;

	constructor(fs: ReadableFileSystem, path: string, config?: Partial<VpkSystemConfig>) {
		// TODO: What do we do if it ends with .VPK (capitalized)?
		if (!path.endsWith('.vpk')) path += '.vpk';

		this.fs = fs;
		this.single = !path.endsWith('_dir.vpk');
		this.config = parseVpkSystemConfig(config);
		
		if (this.config.cache) {
			this.cache = {};
			this.cacheTracker = makeExponentialCache(this.config.cacheConfig);
			this.cacheTracker.onExpired(value => this.#onVpkInactive(+value));
		}

		// Setup paths
		this.path = path;
		this.root = Path.dirname(path);
		this.name = Path.basename(path).slice(0, this.single ? -4 : -8);
	}

	dispose() {
		this.cacheTracker?.dispose();
	}

	protected async parse(): Promise<void> {
		const startTime = performance.now();

		// In case an error is thrown, leave us on invalid.
		this.state = InitState.Invalid;

		const bytes = await this.fs.readFile(this.path);
		const view = new DataView(bytes.buffer);

		// The following was adapted from the pseudocode present on the VDC page.
		// https://developer.valvesoftware.com/wiki/VPK_(file_format)

		if (view.byteLength < 12)
			throw Error('File is <8 bytes large. Cannot parse as vpk!');

		if (view.getUint32(0, LE) !== SIGNATURE)
			throw Error('Invalid vpk signature!');
		
		const version = view.getUint32(4, LE);
		this.version = version;

		if (version < 1 || version > 2)
			throw Error(`Invalid vpk version! (${version})`);

		const headerSize = version === 2 ? 28 : 12;
		const treeSize = view.getUint32(8, LE);
		if (bytes.length < headerSize + treeSize)
			throw Error('Invalid vpk treeSize!');

		// V2 checksum stuff. Not used at the moment.
		// if (version === 2) {
		// 	const fileDataSize = view.getUint32(12, LE);
		// 	const archiveMD5Size = view.getUint32(16, LE);
		// 	const otherMD5Size = view.getUint32(20, LE);
		// 	const signatureSectionSize = view.getUint32(24, LE);
		// }

		let i = headerSize;
		const decoder = new TextDecoder();

		const readString = () => {
			const start = i;
			i = bytes.indexOf(0x0, i);
			if (i === -1) throw Error('Attempted to read past boundary!');
			return decoder.decode(bytes.subarray(start, i++));
		};

		const readFileInfo = (): VpkFileInfo => {
			const crc = view.getUint32(i, LE);
			const preloadLength = view.getUint16(i + 4, LE);
			const archiveIndex = view.getUint16(i + 6, LE);
			const entryOffset = view.getUint32(i + 8, LE);
			const entryLength = view.getUint32(i + 12, LE);
			// + 0xff 0xff : terminator
			i += 16 + 2;

			const preloadBytes = bytes.slice(i, i + preloadLength);
			i += preloadLength;

			return {
				type: FileType.File,
				crc,
				preloadBytes: preloadBytes,
				archiveIndex,
				offset: entryOffset,
				length: entryLength,
			};
		}

		// Read tree
		while (true) {
			let extension = readString();
			if (!extension.length) break;
			
			if (extension === ' ') {
				extension = '';
			} else {
				extension = '.' + extension;
			}

			while (true) {
				let path = readString();
				if (!path.length) break;

				if (path === ' ') {
					path = '';
				} else {
					
					if (path.length > 1 && path.at(-1) === '/') path = path.slice(0, -1);
					if (path[0] !== '/') path = '/' + path;
				}


				// Add all subdirectories.
				// TODO: Is this performant at all?
				this.files[path] = FOLDER_ENTRY;

				let p = path.length;
				while ((p = path.lastIndexOf('/', p - 1)) > 0) {
					const subPath = path.slice(0, p);
					if (subPath in this.files) break;
					this.files[subPath] = FOLDER_ENTRY;
				}

				while (true) {
					let filename = readString();
					if (!filename.length) break;
					if (filename === ' ') filename = '';

					const fullpath = path + '/' + filename + extension;
					this.files[fullpath] = readFileInfo();
				}
			}
		}

		this.state = InitState.Ready;

		const endTime = performance.now();
		console.log(`Parsed ${Object.keys(this.files).length} entries from ${this.name} in ${(endTime - startTime).toFixed(3)}ms`);
	}

	async validate(reload = false): Promise<void> {
		if (this.state == InitState.Ready)
			return;
		if (!reload && this.state === InitState.Invalid)
			throw Error('Refusing to reload invalid vpk!');
		await this.parse();
	}

	getPath(path: string): string {
		return Path.join(this.path, path);
	}

	#getArchivePath(index: number): string {
		if (index === INDEX_INLINE) return this.path;
		const idx_string = (index + '').padStart(3, '0');
		return Path.join(this.root, `${this.name}_${idx_string}.vpk`);
	}

	cleanCache() {
		if (this.cache)
			this.cache = {};
	}

	#onVpkInactive(index: number) {
		if (!this.cache || !(index in this.cache)) return;
		delete this.cache[index];
	}

	async #getArchiveData(index: number): Promise<Uint8Array> {
		this.cacheTracker?.activity(index);

		const cached_data = this.cache?.[index];
		if (cached_data) return cached_data;

		const archive_path = this.#getArchivePath(index);
		const archive_data = await this.fs.readFile(archive_path);
		if (!(archive_data instanceof Uint8Array))
			throw Error(`Expected Uint8Array return from readFile!`);

		if (this.cache) this.cache[index] = archive_data;
		return archive_data;
	}

	async getFileInfo(path: string): Promise<VpkFileInfo | VpkFolderInfo | undefined> {
		await this.validate();
		path = normVpkPath(path);
		return this.files[path];
	}

	async readFile(path: string): Promise<Uint8Array> {
		await this.validate();

		const info = await this.getFileInfo(path);
		if (!info || info.type !== FileType.File)
			throw FileSystemError.FileNotFound(path);

		// Entire file is stored in preloadBytes
		if (!info.length) {
			return info.preloadBytes.slice();
		}

		let offset = info.offset;
		if (info.archiveIndex === INDEX_INLINE) {
			offset += this.treeSize;
		}

		// Make a sub-array without cloning the buffer to avoid an unnecessary copy
		const archive_data = await this.#getArchiveData(info.archiveIndex);
		const archive_window = archive_data.subarray(offset, offset + info.length);

		// Combine preloadBytes and body data in new buffer
		const out_data = new Uint8Array(info.length + info.preloadBytes.length);
		out_data.set(info.preloadBytes, 0);
		out_data.set(archive_window, info.preloadBytes.length);

		return out_data;
	}

	async readDirectory(path: string): Promise<[string, FileType][]> {
		await this.validate();
		path = normVpkPath(path);

		if (path !== '/')
			path += '/';

		const out: [string, FileType][] = [];

		for (const entryPath in this.files) {
			if (entryPath === path) continue;
			if (!entryPath.startsWith(path)) continue;

			const slash_pos = entryPath.indexOf(SLASH, path.length);
			if (slash_pos !== -1) continue;

			out.push([Path.basename(entryPath), this.files[entryPath].type]);
		}

		return out;
	}

	async stat(path: string): Promise<FileStat> {
		const file = await this.getFileInfo(path);
		if (!file) throw FileSystemError.FileNotFound(path);

		return file && { 
			ctime: 0,
			mtime: 0,
			size: file.type === FileType.File ? file.length : 0,
			type: file.type,
		};
	}

	async exists(path: string): Promise<boolean> {
		return (await this.getFileInfo(path)) !== undefined;
	}

	toString() {
		return `VpkSystem(path="${this.path}")`;
	}
}
