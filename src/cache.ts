import { EventEmitter, type Event } from './polyfill/index.js';

export type IndexedCallback<T> = (index: T) => void;
export type CacheKey = number | string;

export interface CacheTracker<T> {
	onExpired: Event<T>;
	activity: IndexedCallback<T>;
	dispose: () => void;
}

export interface ExpoCacheConfig {
	/**
	 * The minimum value before a key is considered inactive.
	 * @default 0.5
	 */
	threshold: number;
	/**
	 * The check interval, in minutes.
	 * @default 0.5
	 */
	interval: number;
	/**
	 * Decay to this amount of the original value each interval.
	 * @default 0.4
	 */
	decay: number;
	/**
	 * The maximum value that any given entry can reach.
	 * Each instance of activity adds 1.0 to the entry value.
	 * @default 100.0
	 */
	maximum: number;
}

/**
 * Creates an exponential lifetime decay cache.
 */
export const makeExponentialCache = function (
	config: Partial<ExpoCacheConfig> = {},
): CacheTracker<CacheKey> {
	const maximum = config.maximum ?? 100.0;
	const threshold = config.threshold ?? 0.5;
	const interval = config.interval ?? 0.5; // Minutes
	const decay = (config.decay ?? 0.4) ** interval;

	const _onExpired = new EventEmitter<CacheKey>();
	const activityMap: Record<CacheKey, number> = {};

	const timer = setInterval(() => {
		for (const idx in activityMap) {
			const v = activityMap[idx] * decay;
			if (v < threshold) {
				delete activityMap[idx];
				_onExpired.fire(idx);
			} else {
				activityMap[idx] = v;
			}
		}
	}, 60_000 * interval);

	// For node: Allow the main process to quit even if
	// this loop is still running.
	if (typeof timer === 'object' && 'unref' in timer) timer.unref();

	return {
		onExpired: _onExpired.event.bind(_onExpired),
		activity(key) {
			activityMap[key] = Math.min((activityMap[key] ?? 0) + 1.0, maximum);
		},
		dispose() {
			_onExpired.dispose();
			clearInterval(timer);
			if (typeof timer === 'object' && 'close' in timer) timer.close();
		},
	};
};
