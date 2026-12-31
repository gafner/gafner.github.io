// What a scene shows, as two flat arrays the renderer uploads as they are.
//
// One visual grammar for every scene:
//   hue    = which set an element belongs to (negative = no set yet, drawn grey)
//   level  = resting brightness
//   event  = scene time the element was last touched; it flashes, then settles
// An edge also sends a pulse from its source end to its target end when touched.

export const NODE_STRIDE = 6; // x, y, size, hue, level, event
export const EDGE_STRIDE = 8; // sourceX, sourceY, targetX, targetY, hue, level, event, width

export const NO_HUE = -1;
const NEVER = -1000;

// The world every scene draws into, in a 16:9 box centred on the origin.
export const WORLD_HALF_WIDTH = 1.6;
export const WORLD_HALF_HEIGHT = 0.9;

export type Store = {
	nodes: Float32Array;
	nodeCount: number;
	edges: Float32Array;
	edgeCount: number;
	// Slots given back by freeNode and freeEdge, reused before new ones. A
	// scene that never ends recycles what has shrunk out of sight this way, so
	// a slot keeps its place in the arrays for as long as it is in use.
	freeNodes: number[];
	freeEdges: number[];
};

export const createStore = (
	nodeCapacity: number,
	edgeCapacity: number,
): Store => ({
	nodes: new Float32Array(nodeCapacity * NODE_STRIDE),
	nodeCount: 0,
	edges: new Float32Array(edgeCapacity * EDGE_STRIDE),
	edgeCount: 0,
	freeNodes: [],
	freeEdges: [],
});

// Returns the node's slot, or -1 when the store is full.
export const addNode = (
	store: Store,
	positionX: number,
	positionY: number,
	size: number,
	hue: number,
	level: number,
): number => {
	const index = store.freeNodes.pop() ?? store.nodeCount;
	if ((index + 1) * NODE_STRIDE > store.nodes.length) return -1;
	store.nodes.set(
		[positionX, positionY, size, hue, level, NEVER],
		index * NODE_STRIDE,
	);
	store.nodeCount = Math.max(store.nodeCount, index + 1);
	return index;
};

// Blanks a node and offers its slot for reuse. A node of no size is not drawn.
export const freeNode = (store: Store, index: number): void => {
	if (index < 0) return;
	store.nodes.fill(0, index * NODE_STRIDE, (index + 1) * NODE_STRIDE);
	store.freeNodes.push(index);
};

export const nodeX = (store: Store, index: number): number =>
	store.nodes[index * NODE_STRIDE] ?? 0;

export const nodeY = (store: Store, index: number): number =>
	store.nodes[index * NODE_STRIDE + 1] ?? 0;

export const moveNode = (
	store: Store,
	index: number,
	positionX: number,
	positionY: number,
): void => {
	store.nodes[index * NODE_STRIDE] = positionX;
	store.nodes[index * NODE_STRIDE + 1] = positionY;
};

export const sizeNode = (store: Store, index: number, size: number): void => {
	store.nodes[index * NODE_STRIDE + 2] = size;
};

// Sets hue and resting level without a flash.
export const paintNode = (
	store: Store,
	index: number,
	hue: number,
	level: number,
): void => {
	store.nodes[index * NODE_STRIDE + 3] = hue;
	store.nodes[index * NODE_STRIDE + 4] = level;
};

export const touchNode = (
	store: Store,
	index: number,
	hue: number,
	level: number,
	now: number,
): void => {
	paintNode(store, index, hue, level);
	store.nodes[index * NODE_STRIDE + 5] = now;
};

// Adds an edge drawn from one node to another. The pulse runs source to target.
// Returns the edge's slot, or -1 when the store is full.
export const addEdge = (
	store: Store,
	source: number,
	target: number,
	hue: number,
	level: number,
	width: number,
): number => {
	const index = store.freeEdges.pop() ?? store.edgeCount;
	if ((index + 1) * EDGE_STRIDE > store.edges.length) return -1;
	store.edges.set(
		[
			nodeX(store, source),
			nodeY(store, source),
			nodeX(store, target),
			nodeY(store, target),
			hue,
			level,
			NEVER,
			width,
		],
		index * EDGE_STRIDE,
	);
	store.edgeCount = Math.max(store.edgeCount, index + 1);
	return index;
};

// Blanks an edge and offers its slot for reuse. An edge with no level and no
// recent event is drawn as nothing.
export const freeEdge = (store: Store, index: number): void => {
	if (index < 0) return;
	store.edges.fill(0, index * EDGE_STRIDE, (index + 1) * EDGE_STRIDE);
	store.edges[index * EDGE_STRIDE + 6] = NEVER;
	store.freeEdges.push(index);
};

export const placeEdge = (
	store: Store,
	index: number,
	source: number,
	target: number,
): void => {
	if (index < 0) return;
	store.edges.set(
		[
			nodeX(store, source),
			nodeY(store, source),
			nodeX(store, target),
			nodeY(store, target),
		],
		index * EDGE_STRIDE,
	);
};

export const paintEdge = (
	store: Store,
	index: number,
	hue: number,
	level: number,
): void => {
	store.edges[index * EDGE_STRIDE + 4] = hue;
	store.edges[index * EDGE_STRIDE + 5] = level;
};

export const touchEdge = (
	store: Store,
	index: number,
	hue: number,
	level: number,
	now: number,
): void => {
	paintEdge(store, index, hue, level);
	store.edges[index * EDGE_STRIDE + 6] = now;
};

export const edgeEvent = (store: Store, index: number): number =>
	store.edges[index * EDGE_STRIDE + 6] ?? NEVER;

export const setEdgeEvent = (
	store: Store,
	index: number,
	event: number,
): void => {
	store.edges[index * EDGE_STRIDE + 6] = event;
};

export const widenEdge = (store: Store, index: number, width: number): void => {
	store.edges[index * EDGE_STRIDE + 7] = width;
};
