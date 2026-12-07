import type { WritableFileSystem, WriteOptions } from '../';
import { FileType, type FileStat } from '../polyfill';
import fs from 'fs/promises';

export class NodeSystem implements WritableFileSystem {
	async readFile(path: string): Promise<Uint8Array> {
		const file = await fs.readFile(path);
		return new Uint8Array(file);
	}

	async readDirectory(path: string): Promise<[string, FileType][]> {
		const dirItems = await fs.readdir(path, {
			withFileTypes: true,
			recursive: false,
		});
		const out = new Array<[string, FileType]>(dirItems.length);

		for (let i = 0; i < out.length; i++) {
			const entry = dirItems[i];

			let type: FileType;
			if (entry.isFile()) type = FileType.File;
			else if (entry.isDirectory()) type = FileType.Directory;
			else if (entry.isSymbolicLink()) type = FileType.SymbolicLink;
			else type = FileType.Unknown;

			out[i] = [entry.name, type];
		}

		return out;
	}

	async stat(path: string): Promise<FileStat> {
		const f = await fs.stat(path);
		return {
			mtime: f.mtimeMs,
			ctime: f.ctimeMs,
			size: f.size,
			type: f.isFile() ? FileType.File : FileType.Directory,
		};
	}

	async exists(path: string): Promise<boolean> {
		try {
			await fs.stat(path);
			return true;
		} catch {
			return false;
		}
	}

	async writeFile(
		path: string,
		contents: Uint8Array,
		options: WriteOptions,
	): Promise<void> {
		await fs.writeFile(path, contents, {
			mode:
				(options.create == false ? 0 : fs.constants.O_CREAT) |
				(options.overwrite == false ? fs.constants.O_EXCL : 0),
		});
	}

	async delete(
		path: string,
		options: { readonly recursive: boolean },
	): Promise<void> {
		await fs.rm(path, options);
	}

	async rename(
		from: string,
		to: string,
		options: { readonly overwrite: boolean },
	): Promise<void> {
		// TODO: is this necessary?
		// if (options.overwrite && from !== to) await rm(to, { force: true });
		await fs.rename(from, to);
	}

	async copy(
		source: string,
		destination: string,
		options: { readonly overwrite: boolean },
	): Promise<void> {
		await fs.copyFile(
			source,
			destination,
			fs.constants.COPYFILE_FICLONE |
				(options.overwrite == false ? fs.constants.COPYFILE_EXCL : 0),
		);
	}
}
