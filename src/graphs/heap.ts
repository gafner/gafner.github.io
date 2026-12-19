// Binary min-heap of (priority, item) pairs in two parallel arrays.
export type Heap = {
	size: () => number;
	push: (priority: number, item: number) => void;
	// Removes and returns the item with the smallest priority.
	pop: () => number;
};

export const createHeap = (): Heap => {
	const priorities: number[] = [];
	const items: number[] = [];

	const swap = (first: number, second: number): void => {
		const priority = priorities[first] ?? 0;
		const item = items[first] ?? 0;
		priorities[first] = priorities[second] ?? 0;
		items[first] = items[second] ?? 0;
		priorities[second] = priority;
		items[second] = item;
	};

	const before = (first: number, second: number): boolean =>
		(priorities[first] ?? 0) < (priorities[second] ?? 0);

	const push = (priority: number, item: number): void => {
		priorities.push(priority);
		items.push(item);
		let child = items.length - 1;
		while (child > 0) {
			const parent = (child - 1) >> 1;
			if (!before(child, parent)) return;
			swap(child, parent);
			child = parent;
		}
	};

	const pop = (): number => {
		const top = items[0] ?? -1;
		const last = items.length - 1;
		swap(0, last);
		priorities.pop();
		items.pop();
		let parent = 0;
		while (true) {
			const left = parent * 2 + 1;
			const right = left + 1;
			let smallest = parent;
			if (left < last && before(left, smallest)) smallest = left;
			if (right < last && before(right, smallest)) smallest = right;
			if (smallest === parent) return top;
			swap(parent, smallest);
			parent = smallest;
		}
	};

	return { size: () => items.length, push, pop };
};
