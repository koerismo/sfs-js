import { Awaitable, type WritableFileSystem, WriteOptions, __console__ as console } from './index.js';
import { FileType, type FileStat } from './polyfill';

import Path from 'path/posix';

/** A simple folder-specific filesystem that works within the provided filesystem. */
export class FolderSystem implements WritableFileSystem {
	public readonly kind = 'dir';
	public readonly fs: WritableFileSystem;
	public readonly root: string;

	constructor(fs: WritableFileSystem, root: string) {
		this.fs = fs;
		this.root = root;
	}

	dispose() {}

	async validate() {
		try {
			return (await this.fs.stat(this.root)) !== undefined;
		} catch {
			return false;
		}
	}

	getPath(path: string): string {
		return Path.join(this.root, path);
	}

	async readFile(path: string): Promise<Uint8Array> {
		return await this.fs.readFile(Path.join(this.root, path));
	}

	async readDirectory(
		path: string,
	): Promise<[string, FileType][]> {
		return await this.fs.readDirectory(Path.join(this.root, path));
	}

	async stat(path: string): Promise<FileStat> {
		return await this.fs.stat(Path.join(this.root, path));
	}

	async exists(path: string): Promise<boolean> {
		try {
			await this.stat(path);
			return true;
		} catch {
			return false;
		}
	}

	async writeFile(path: string, data: Uint8Array, options: WriteOptions): Promise<void> {
		await this.fs.writeFile(Path.join(this.root, path), data, options);
	}

	async delete(path: string, options: { readonly recursive: boolean; }): Promise<void> {
		await this.fs.delete(path, options);
	}

	async rename(from: string, to: string, options: { readonly overwrite: boolean; }): Promise<void> {
		await this.fs.rename(from, to, options);
	}

	async copy(source: string, destination: string, options: { readonly overwrite: boolean; }): Promise<void> {
		await this.fs.copy(source, destination, options);
	}

	toString() {
		return `FolderSystem(path="${this.root}")`;
	}
}
