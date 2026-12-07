export class FileSystemError extends Error {
	constructor(
		message: string | undefined,
		public readonly path: string,
		public readonly code: string,
	) {
		super(code + ': ' + message + ', ' + path);
	}

	static FileNotFound(path: string): FileSystemError {
		return new this('No such file or directory', path, 'ENOENT');
	}

	static FileExists(path: string): FileSystemError {
		return new this('File already exists', path, 'EEXIST');
	}

	static FileNotADirectory(path: string): FileSystemError {
		return new this('Path is not a directory', path, 'ENOTDIR');
	}

	static FileIsADirectory(path: string): FileSystemError {
		return new this('Path is a directory', path, 'EISDIR');
	}
}
