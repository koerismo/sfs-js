export interface DisposableLike {
	dispose(): any;
}

export type Event<T> = (fn: (value: T) => any) => DisposableLike;

export class EventEmitter<T> {
	#callables = new Set<(value: T) => void>();

	fire(value: T): void {
		for (const fn of this.#callables) fn(value);
	}

	event(fn: (value: T) => any): DisposableLike {
		this.#callables.add(fn);
		return { dispose: () => this.#callables.delete(fn) };
	}

	dispose(): void {
		this.#callables.clear();
	}
}
