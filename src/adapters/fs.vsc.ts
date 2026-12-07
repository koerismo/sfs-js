import type { WritableFileSystem, WriteOptions } from '../';
import { FileType, type FileStat } from '../polyfill';
import { workspace, Uri } from 'vscode';

export class VSCodeSystem implements WritableFileSystem {
	async readFile(path: string): Promise<Uint8Array> {
		return new Uint8Array(await workspace.fs.readFile(Uri.file(path)));
	}

	async readDirectory(
		path: string,
	): Promise<[string, FileType][]> {
		return await workspace.fs.readDirectory(Uri.file(path));
	}

	async stat(path: string): Promise<FileStat> {
		return await workspace.fs.stat(Uri.file(path));
	}

	async exists(path: string): Promise<boolean> {
		try {
			await workspace.fs.stat(Uri.file(path));
			return true;
		} catch {
			return false;
		}
	}

	async writeFile(path: string, contents: Uint8Array, options: WriteOptions): Promise<void> {
		await workspace.fs.writeFile(Uri.file(path), contents);
	}

	async delete(path: string, options: { readonly recursive: boolean; }): Promise<void> {
		await workspace.fs.delete(Uri.file(path), options);
	}

	async rename(from: string, to: string, options: { readonly overwrite: boolean; }): Promise<void> {
		await workspace.fs.rename(Uri.file(from), Uri.file(to), options);
	}

	async copy(source: string, destination: string, options: { readonly overwrite: boolean; }): Promise<void> {
		await workspace.fs.copy(Uri.file(source), Uri.file(destination), options);
	}
}
