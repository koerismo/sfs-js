import { FileType, type FileStat } from './polyfill/index.js';
import { GameSystem, SteamCache, findSteamCache } from './game.js';
import { VpkSystem } from './vpk.js';

export function setLogTarget(target: typeof __console__) {
	if (!target) throw Error('Attempted to set console to undefined!');
	__console__ = target;
}

export let __console__: {
	log(...data: any[]): void;
	warn(...data: any[]): void;
	error(...data: any[]): void;
} = console;

export {
	GameSystem,
	VpkSystem,
	SteamCache,
	findSteamCache,
	FileType,
	FileStat,
};

export type Awaitable<T> = Promise<T> | T;

/** Implements a subset of the VSC FileSystem interface. */
export interface ReadableFileSystem {
	readFile(path: string): Awaitable<Uint8Array>;
	readDirectory(path: string): Awaitable<[string, FileType][]>;
	stat(path: string): Awaitable<FileStat>;
	exists(path: string): Awaitable<boolean>;
}

export interface WriteOptions {
	readonly create: boolean;
	readonly overwrite: boolean;
}

export interface WritableFileSystem extends ReadableFileSystem {
	writeFile(path: string, data: Uint8Array, options: WriteOptions): Awaitable<void>;
	delete(path: string, options: { readonly recursive: boolean }): Awaitable<void>;
	rename(from: string, to: string, options: { readonly overwrite: boolean }): Awaitable<void>;
	copy(source: string, destination: string, options: { readonly overwrite: boolean }): Awaitable<void>;
}

export const enum InitState {
	Unknown = 0,
	Invalid,
	Ready,
}
